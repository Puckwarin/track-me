import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { moveIdByDirection, reorderIdList } from './dragReorder.js';
import { state, bumpAuthEpoch, getAuthEpoch } from './state.js';
import {
  clearCurrentDeviceNotifications,
  clearPushDeviceRegistration,
  getRegisteredPushDevices
} from './push.js';

const upsertMock = vi.fn(async () => {});

vi.mock('./repositories/recordRepository.js', () => ({
  createRecordRepository: () => ({
    upsert: (...args) => upsertMock(...args),
    mutateMany: vi.fn(async () => {}),
    update: vi.fn(async () => {})
  })
}));

vi.mock('./repositories/firestoreRecordStore.js', () => ({
  firestoreRecordStore: {}
}));

const readSrc = rel => readFileSync(resolve(process.cwd(), rel), 'utf8');

describe('WP7–WP11 Refinements: dragReorder, Settings, Push clearing & Quick Menu', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.uid = 'u-test-1';
    state.pushSettings = null;
    bumpAuthEpoch();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    state.uid = null;
    state.pushSettings = null;
  });

  it('reorders lists deterministically and respects fixed slots in dragReorder.js', () => {
    expect(reorderIdList(['home', 'food', 'expense'], 'expense', 'food')).toEqual(['home', 'expense', 'food']);
    expect(reorderIdList(['home', 'food', 'expense'], 'expense', 'home', { fixedIds: new Set(['home']) })).toEqual(['home', 'food', 'expense']);
    expect(moveIdByDirection(['home', 'food', 'expense'], 'expense', -1)).toEqual(['home', 'expense', 'food']);
    expect(moveIdByDirection(['home', 'food', 'expense'], 'home', -1, { fixedIds: new Set(['home']) })).toEqual(['home', 'food', 'expense']);
  });

  it('lists registered Push devices, clears current-device SW notifications + UID ledger, and scopes Push removal safely', async () => {
    const store = new Map([
      ['trackme_notif_ledger_v1:u-test-1', JSON.stringify(['rem1:2026-12-01'])],
      ['trackme_notif_ledger_v1:other-uid', JSON.stringify(['rem2:2026-12-01'])]
    ]);
    vi.stubGlobal('localStorage', {
      getItem: k => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k)
    });

    const closeA = vi.fn();
    const closeB = vi.fn();
    const unsubMock = vi.fn(async () => true);
    const currentEndpoint = 'https://push.example/sub/dev-current-12345678';
    const otherEndpoint = 'https://push.example/sub/dev-other-87654321';

    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/120.0',
      serviceWorker: {
        getRegistration: async () => ({
          getNotifications: async () => [{ close: closeA }, { close: closeB }],
          pushManager: {
            getSubscription: async () => ({
              endpoint: currentEndpoint,
              unsubscribe: unsubMock
            })
          }
        })
      }
    });
    vi.stubGlobal('PushManager', function PushManager() {});
    vi.stubGlobal('Notification', { permission: 'granted' });
    vi.stubGlobal('window', {
      Notification: { permission: 'granted' },
      PushManager: globalThis.PushManager,
      dispatchEvent: vi.fn()
    });

    state.pushSettings = {
      id: 'push',
      enabled: true,
      subscriptions: [
        { endpoint: currentEndpoint, userAgent: 'Chrome Mobile', updatedAt: '2026-12-01T10:00:00Z' },
        { endpoint: otherEndpoint, userAgent: 'iPhone Safari', updatedAt: '2026-12-02T10:00:00Z' }
      ]
    };

    const devs = getRegisteredPushDevices(currentEndpoint);
    expect(devs).toHaveLength(2);
    expect(devs[0].isCurrentDevice).toBe(true);
    expect(devs[1].isCurrentDevice).toBe(false);

    const localRes = await clearCurrentDeviceNotifications();
    expect(localRes).toEqual({ closedCount: 2, clearedLedger: true });
    expect(closeA).toHaveBeenCalledTimes(1);
    expect(closeB).toHaveBeenCalledTimes(1);
    expect(store.has('trackme_notif_ledger_v1:u-test-1')).toBe(false);
    // Strict account isolation: never touch another UID's ledger
    expect(store.has('trackme_notif_ledger_v1:other-uid')).toBe(true);

    // Selected removal checks exact ownership and preserves remaining device
    const selectedRes = await clearPushDeviceRegistration({
      scope: 'selected',
      endpoints: [otherEndpoint, 'https://evil.example/unowned']
    });
    expect(selectedRes.removedCount).toBe(1);
    expect(selectedRes.remainingCount).toBe(1);
    expect(upsertMock).toHaveBeenLastCalledWith(
      'u-test-1',
      'settings',
      'push',
      expect.objectContaining({
        enabled: true,
        subscriptions: [expect.objectContaining({ endpoint: currentEndpoint })]
      })
    );
    expect(unsubMock).not.toHaveBeenCalled();

    // Current removal unsubscribes browser and marks enabled: false when empty
    const currentRes = await clearPushDeviceRegistration({ scope: 'current' });
    expect(currentRes.removedCount).toBe(1);
    expect(currentRes.remainingCount).toBe(0);
    expect(unsubMock).toHaveBeenCalledTimes(1);
    expect(upsertMock).toHaveBeenLastCalledWith(
      'u-test-1',
      'settings',
      'push',
      expect.objectContaining({
        enabled: false,
        subscriptions: []
      })
    );
    expect(getAuthEpoch()).toBeGreaterThan(0);
  });

  it('enforces structural contracts for Settings accordions, Navigation cleanup, Quick + sheet, and Reminders UI', () => {
    const settingsSrc = readSrc('src/settings.js');
    expect(settingsSrc).toContain('aria-expanded="false"');
    expect(settingsSrc).toContain('id="st-profile-summary"');
    expect(settingsSrc).toContain('id="st-home-nav-summary"');
    expect(settingsSrc).toContain('id="st-push-summary"');
    expect(settingsSrc).toContain('id="st-nav-bottom-preview"');
    expect(settingsSrc).toContain('id="st-nav-save"');
    expect(settingsSrc).toContain('id="st-nav-discard"');
    expect(settingsSrc).toContain("window.addEventListener('trackme:focus'");

    const navSetSrc = readSrc('src/navigationSettings.js');
    expect(navSetSrc).toContain("from './dragReorder.js'");
    expect(navSetSrc).toContain("'#st-nav-bottom-preview'");
    expect(navSetSrc).toContain("'#st-nav-save'");
    expect(navSetSrc).toContain("'#st-nav-discard'");
    // Verify submenu rows do not render duplicate module visibility checkboxes
    const subIdx = navSetSrc.indexOf("const subHost = $('#st-nav-submenus', root);");
    expect(subIdx).toBeGreaterThan(-1);
    const subSection = navSetSrc.slice(subIdx, navSetSrc.indexOf('renderSaveBar(root, hasPending);', subIdx));
    expect(subSection).not.toContain('data-nav-module-visible');
    expect(subSection).not.toContain('data-nav-visible');

    const homeSetSrc = readSrc('src/homeWidgetSettings.js');
    expect(homeSetSrc).toContain("from './dragReorder.js'");
    expect(homeSetSrc).toContain('data-drag-handle="1"');

    const html = readSrc('index.html');
    const quickIdx = html.indexOf('id="quick-sheet"');
    const quickEnd = html.indexOf('id="more-sheet"', quickIdx);
    const quickBlock = html.slice(quickIdx, quickEnd);
    expect(quickBlock).not.toContain('data-quick="overview"');

    const appSrc = readSrc('src/app.js');
    expect(appSrc).toContain("if (group === 'more')");
    expect(appSrc).toContain('getQuickAddItems(preferences)');
  });
});
