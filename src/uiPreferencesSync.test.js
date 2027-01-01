import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockReplace = vi.fn(() => Promise.resolve());
const mockDelete = vi.fn(() => Promise.resolve());

vi.mock('./repositories/firestoreRecordStore.js', () => ({
  firestoreRecordStore: {
    list: vi.fn(() => Promise.resolve([])),
    get: vi.fn(() => Promise.resolve(null)),
    create: vi.fn(() => Promise.resolve({ id: 'mock' })),
    replace: (...args) => mockReplace(...args),
    update: vi.fn(() => Promise.resolve()),
    delete: (...args) => mockDelete(...args)
  }
}));

const mockReportRuntimeError = vi.fn();
vi.mock('./runtimeErrorMonitor.js', () => ({
  reportRuntimeError: (...args) => mockReportRuntimeError(...args)
}));

import { state, bumpAuthEpoch, runAccountResetHooks } from './state.js';
import { readNavigationPreferences, saveNavigationPreferences } from './navigation.js';
import {
  applyCloudHomeWidgetConfig,
  applyCloudNavigationPreferences,
  resetHomeWidgetConfigInCloud,
  resetNavigationPreferencesInCloud,
  syncHomeWidgetConfigToCloud,
  syncNavigationPreferencesToCloud
} from './uiPreferencesSync.js';
import { SANITIZERS, docIdFor } from './schema.js';

const UID = 'user-sync-test';
const HW_KEY = `trackme_home_widgets:v1:${UID}`;

const store = new Map();
const winTarget = new EventTarget();

describe('uiPreferencesSync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    store.clear();
    vi.stubGlobal('localStorage', {
      getItem: key => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: key => store.delete(key),
      clear: () => store.clear()
    });
    vi.stubGlobal('window', {
      addEventListener: winTarget.addEventListener.bind(winTarget),
      removeEventListener: winTarget.removeEventListener.bind(winTarget),
      dispatchEvent: winTarget.dispatchEvent.bind(winTarget),
      location: { search: '' }
    });
    runAccountResetHooks();
    state.uid = UID;
    state.homeWidgets = null;
    bumpAuthEpoch();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('migrates local customized navigation preferences once when cloud doc is missing', async () => {
    saveNavigationPreferences(UID, {
      favorites: ['food', 'workout'],
      bottomNavTabs: ['home', 'food', 'expense', 'workout'],
      showChatEntry: false,
      landingPage: 'food'
    });

    expect(applyCloudNavigationPreferences(UID, null)).toBe(false);
    await Promise.resolve();
    await Promise.resolve();
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockReplace.mock.calls[0][1]).toBe('settings');
    expect(mockReplace.mock.calls[0][2]).toMatchObject({
      id: 'navigation',
      kind: 'navigation',
      favorites: ['food', 'workout'],
      showChatEntry: false,
      landingPage: 'food'
    });

    // Second null snapshot should not re-push
    expect(applyCloudNavigationPreferences(UID, null)).toBe(false);
    await Promise.resolve();
    expect(mockReplace).toHaveBeenCalledTimes(1);
  });

  it('applies cloud navigation preferences and suppresses duplicate echo', () => {
    const cloudDoc = {
      id: 'navigation',
      kind: 'navigation',
      favorites: ['care', 'expense'],
      hiddenTabs: ['pet'],
      hiddenModules: ['pet'],
      bottomNavTabs: ['home', 'food', 'expense', 'workout'],
      moreMenuOrder: ['settings'],
      showChatEntry: true,
      landingPage: 'weekly',
      subnavOrder: { health: ['food', 'workout'] }
    };

    expect(applyCloudNavigationPreferences(UID, cloudDoc)).toBe(true);
    const local = readNavigationPreferences(UID);
    expect(local.customized).toBe(true);
    expect(local.favorites).toEqual(['care', 'expense']);
    expect(local.landingPage).toBe('weekly');

    // Duplicate snapshot should be skipped
    expect(applyCloudNavigationPreferences(UID, cloudDoc)).toBe(false);
  });

  it('clears cached navigation fingerprint when cloud write fails', async () => {
    mockReplace.mockRejectedValueOnce(new Error('offline'));
    const onError = vi.fn();
    const ok = await syncNavigationPreferencesToCloud(UID, { favorites: ['home'], landingPage: 'food' }, { onError });
    expect(ok).toBe(false);
    expect(onError).toHaveBeenCalledTimes(1);

    // Since fingerprint was cleared on failure, incoming cloud doc with same payload is applied cleanly
    expect(applyCloudNavigationPreferences(UID, { favorites: ['home'], landingPage: 'food' })).toBe(true);
  });

  it('applies cloud home widgets, notifies listener, migrates once, and resets in cloud', async () => {
    const events = [];
    const onHw = () => events.push('hw');
    window.addEventListener('trackme:home-widgets-change', onHw);
    try {
      const cloudHw = {
        id: 'home_widgets',
        kind: 'home_widgets',
        order: ['tasks', 'day', 'summary', 'shortcuts'],
        hidden: ['summary'],
        pinnedShortcuts: ['food', 'expense']
      };
      expect(applyCloudHomeWidgetConfig(UID, cloudHw)).toBe(true);
      expect(state.homeWidgets).toMatchObject({
        hidden: ['summary'],
        pinnedShortcuts: ['food', 'expense']
      });
      expect(JSON.parse(localStorage.getItem(HW_KEY)).hidden).toEqual(['summary']);
      expect(events).toEqual(['hw']);

      // Echo suppression
      expect(applyCloudHomeWidgetConfig(UID, cloudHw)).toBe(false);
      expect(events).toEqual(['hw']);

      // Reset deletes remote doc
      expect(await resetHomeWidgetConfigInCloud(UID)).toBe(true);
      expect(mockDelete).toHaveBeenCalledWith(UID, 'settings', 'home_widgets');

      expect(await resetNavigationPreferencesInCloud(UID)).toBe(true);
      expect(mockDelete).toHaveBeenCalledWith(UID, 'settings', 'navigation');
    } finally {
      window.removeEventListener('trackme:home-widgets-change', onHw);
    }
  });

  it('migrates existing local home widgets once when cloud doc is null', async () => {
    localStorage.setItem(HW_KEY, JSON.stringify({
      order: ['day', 'tasks'],
      hidden: ['shortcuts'],
      pinnedShortcuts: ['food']
    }));

    expect(applyCloudHomeWidgetConfig(UID, null)).toBe(false);
    await Promise.resolve();
    await Promise.resolve();
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockReplace.mock.calls[0][2]).toMatchObject({
      id: 'home_widgets',
      kind: 'home_widgets',
      hidden: ['shortcuts'],
      pinnedShortcuts: ['food']
    });
  });

  it('skips cloud sync when write is queued for a different uid', async () => {
    expect(await syncHomeWidgetConfigToCloud('other-user', { hidden: ['summary'] })).toBe(false);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('sanitizes and assigns fixed docIds for navigation and home_widgets settings', () => {
    const nav = SANITIZERS.settings({
      id: 'navigation',
      kind: 'navigation',
      favorites: ['home', 'food'],
      showChatEntry: false,
      landingPage: 'food'
    });
    expect(nav.kind).toBe('navigation');
    expect(nav.showChatEntry).toBe(false);
    expect(docIdFor('settings', nav)).toBe('navigation');

    const hw = SANITIZERS.settings({
      id: 'home_widgets',
      kind: 'home_widgets',
      order: ['day', 'tasks'],
      hidden: ['summary'],
      pinnedShortcuts: ['food']
    });
    expect(hw.kind).toBe('home_widgets');
    expect(hw.hidden).toEqual(['summary']);
    expect(docIdFor('settings', hw)).toBe('home_widgets');
  });

  it('reports cloud migration failures to runtimeErrorMonitor when no onError callback is passed', async () => {
    const err = new Error('network-fail');
    mockReplace.mockRejectedValueOnce(err);
    await syncNavigationPreferencesToCloud(UID, { favorites: ['home'], landingPage: 'home' });
    expect(mockReportRuntimeError).toHaveBeenCalledWith(err, { category: 'firebase', source: 'sync' });
  });
});
