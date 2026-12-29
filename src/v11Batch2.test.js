import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_BOTTOM_NAV_TABS,
  DEFAULT_MORE_MENU_ORDER,
  MAX_BOTTOM_NAV_TABS,
  defaultNavigationPreferences,
  getBottomNavItems,
  getHomeShortcuts,
  getMoreMenuItems,
  isChatEntryVisible,
  isModuleHidden,
  readNavigationPreferences,
  saveNavigationPreferences
} from './navigation.js';
import {
  buildHomeDayEntries,
  getHomeCalendarDays,
  getHomeSelectedDate,
  setHomeSelectedDate
} from './home.js';
import { dailyItemsForDate } from './reminders.js';
import { state } from './state.js';

const readSrc = rel => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

const store = new Map();
function installStorage() {
  vi.stubGlobal('localStorage', {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key)
  });
}

afterEach(() => {
  store.clear();
  state.uid = null;
  state.petProfiles = [];
  state.petCare = [];
  state.replacements = [];
  state.trackedProducts = [];
  state.period = [];
  state.workouts = [];
  state.planner = null;
  vi.unstubAllGlobals();
});

describe('V1.1 Batch 2 — WP2.1 Home Dashboard Calendar, Tasks & Header Cleanup', () => {
  it('generates calendar days and supports switching selected dates cleanly', () => {
    const days = getHomeCalendarDays('2026-12-26', 7);
    expect(days).toHaveLength(7);
    expect(days[0].date).toBe('2026-12-26');
    expect(days[6].date).toBe('2027-01-01');

    setHomeSelectedDate('2026-12-30');
    expect(getHomeSelectedDate()).toBe('2026-12-30');
    setHomeSelectedDate('invalid-date');
    expect(getHomeSelectedDate()).toBe('2026-12-30');
  });

  it('merges timed/untimed reminders, workouts, and routines while separating pending vs completed', () => {
    const date = '2026-12-28';
    const result = buildHomeDayEntries(date, {
      reminders: [
        { uidKey: 'replacement_records:r1', col: 'replacement_records', id: 'r1', label: 'เปลี่ยนไส้กรอง', detail: 'บ้าน', dueTime: '18:00', done: false, canToggle: true },
        { uidKey: 'pet_care_records:p1', col: 'pet_care_records', id: 'p1', label: 'หยอดเห็บ · โมจิ', detail: 'สัตว์เลี้ยง', dueTime: '09:00', done: true, canToggle: true }
      ],
      plannerItems: [
        { kind: 'workout', id: 'w1', title: 'วิ่งเช้า', sub: '30 นาที', time: '07:00', done: false },
        { kind: 'routine', id: 'rt1', title: 'รดน้ำต้นไม้', sub: 'กิจวัตร', time: '', done: false }
      ]
    });

    expect(result.entries.map(item => item.title)).toEqual([
      'วิ่งเช้า',
      'หยอดเห็บ · โมจิ',
      'เปลี่ยนไส้กรอง',
      'รดน้ำต้นไม้'
    ]);
    expect(result.pending.map(item => item.id)).toEqual(['w1', 'r1', 'rt1']);
    expect(result.completed.map(item => item.id)).toEqual(['p1']);
  });

  it('dailyItemsForDate returns both pending and completed reminders for selected date', () => {
    installStorage();
    state.petProfiles = [{ id: 'pet-1', name: 'โมจิ' }];
    state.petCare = [
      { id: 'c1', petId: 'pet-1', type: 'วัคซีน', nextDate: '2026-12-28', dueTime: '10:30', done: false },
      { id: 'c2', petId: 'pet-1', type: 'ตัดเล็บ', nextDate: '2026-12-28', dueTime: '14:00', done: true, dismissedFor: '2026-12-28' },
      { id: 'c3', petId: 'pet-1', type: 'อาบน้ำ', nextDate: '2026-12-29', done: false }
    ];
    state.replacements = [
      { id: 'rp1', name: 'เปลี่ยนแปรงสีฟัน', category: 'เปลี่ยนของ', nextDate: '2026-12-28', done: false }
    ];

    const rows = dailyItemsForDate('2026-12-28');
    expect(rows).toHaveLength(3);
    expect(rows.filter(r => r.done)).toHaveLength(1);
    expect(rows.filter(r => !r.done)).toHaveLength(2);
    expect(rows.map(r => r.id)).toEqual(['c1', 'c2', 'rp1']);
  });

  it('removes Home push button footer and hides header Synced pill during normal synced state', () => {
    const homeSrc = readSrc('src/home.js');
    expect(homeSrc).not.toContain('id="home-push-slot"');
    expect(homeSrc).not.toContain('id="home-push-btn"');

    const indexHtml = readSrc('index.html');
    expect(indexHtml).toContain('class="sync-pill hidden"');
    expect(indexHtml).toContain('id="more-sheet"');

    const syncSrc = readSrc('src/sync.js');
    expect(syncSrc).toContain("dot.closest?.('.sync-pill')?.classList?.toggle('hidden', !showHeaderPill);");
  });
});

describe('V1.1 Batch 2 — WP2.2 & WP2.3 Bottom Navigation & Fixed More Menu Order', () => {
  it('supports custom bottomNavTabs like food & workout only, enforces max count & deduplication, and keeps Settings reachable', () => {
    installStorage();
    const prefs = defaultNavigationPreferences();
    prefs.bottomNavTabs = ['food', 'workout', 'food', 'expense', 'body', 'care'];
    expect(saveNavigationPreferences('u1', prefs)).toBe(true);

    const saved = readNavigationPreferences('u1');
    expect(saved.bottomNavTabs).toEqual(['food', 'workout', 'expense', 'body']);
    expect(saved.bottomNavTabs).toHaveLength(MAX_BOTTOM_NAV_TABS);

    prefs.bottomNavTabs = ['food', 'workout'];
    expect(saveNavigationPreferences('u1', prefs)).toBe(true);
    const minimal = readNavigationPreferences('u1');
    expect(getBottomNavItems(minimal).map(item => item.tab)).toEqual(['food', 'workout']);
    expect(getMoreMenuItems(minimal).map(item => item.tab)).toContain('settings');
    expect(getMoreMenuItems(minimal).map(item => item.tab)).toContain('notifications');
  });

  it('keeps More Menu order completely independent of Bottom Nav and active page', () => {
    installStorage();
    const customOrder = ['inventory', 'care', 'workout', 'body', 'settings', ...DEFAULT_MORE_MENU_ORDER];
    expect(saveNavigationPreferences('u2', {
      bottomNavTabs: ['food', 'workout'],
      moreMenuOrder: customOrder
    })).toBe(true);

    const loaded = readNavigationPreferences('u2');
    expect(getBottomNavItems(loaded).map(item => item.tab)).toEqual(['food', 'workout']);
    expect(getMoreMenuItems(loaded).slice(0, 5).map(item => item.tab)).toEqual([
      'inventory',
      'care',
      'workout',
      'body',
      'settings'
    ]);

    // Verify app.js no longer flips care vs health order based on active page
    const appSrc = readSrc('src/app.js');
    expect(appSrc).not.toContain("[...getSubnavTabs('care', preferences, name), ...getSubnavTabs('health', preferences, name)]");
    expect(appSrc).not.toContain("[...getSubnavTabs('health', preferences, name), ...getSubnavTabs('care', preferences, name)]");
    expect(appSrc).toContain("getMoreMenuItems(preferences).filter(item => item.group === 'care' || item.group === 'health')");
  });

  it('falls back cleanly for legacy or corrupt saved navigation preferences', () => {
    installStorage();
    store.set('trackme-navigation-v1:legacy', JSON.stringify({
      favorites: ['food'],
      hiddenTabs: ['inventory']
    }));
    const legacy = readNavigationPreferences('legacy');
    expect(legacy.bottomNavTabs).toEqual(DEFAULT_BOTTOM_NAV_TABS);
    expect(legacy.hiddenModules).toEqual(['inventory']);
    expect(legacy.showChatEntry).toBe(true);

    store.set('trackme-navigation-v1:corrupt', '{bad json');
    const corrupt = readNavigationPreferences('corrupt');
    expect(corrupt.customized).toBe(false);
    expect(corrupt.bottomNavTabs).toEqual(DEFAULT_BOTTOM_NAV_TABS);
    expect(corrupt.showChatEntry).toBe(true);
  });
});

describe('V1.1 Batch 2 — WP2.4 Module Visibility, Pet Daily Care Removal & WP2.5 Chat Entry Toggle', () => {
  it('hides non-protected modules without deleting data and guards essential modules', () => {
    installStorage();
    state.petProfiles = [{ id: 'p1', name: 'โมจิ' }];
    state.petCare = [{ id: 'pc1', petId: 'p1', type: 'วัคซีน', done: true }];

    saveNavigationPreferences('u3', {
      hiddenModules: ['care', 'home', 'settings', 'notifications'],
      favorites: ['care', 'food'],
      bottomNavTabs: ['home', 'care', 'food'],
      landingPage: 'care'
    });

    const prefs = readNavigationPreferences('u3');
    expect(isModuleHidden('care', prefs)).toBe(true);
    expect(isModuleHidden('home', prefs)).toBe(false);
    expect(isModuleHidden('settings', prefs)).toBe(false);
    expect(isModuleHidden('notifications', prefs)).toBe(false);
    expect(prefs.landingPage).toBe('home');
    expect(getMoreMenuItems(prefs).map(item => item.tab)).not.toContain('care');
    expect(getBottomNavItems(prefs).map(item => item.tab)).toEqual(['home', 'food']);
    expect(getHomeShortcuts(prefs).map(item => item.tab)).toEqual(['food']);

    // Data remains untouched even while module is hidden
    expect(state.petProfiles).toHaveLength(1);
    expect(state.petCare).toHaveLength(1);

    // Re-enabling restores menu access cleanly
    saveNavigationPreferences('u3', { ...prefs, hiddenModules: [] });
    const restored = readNavigationPreferences('u3');
    expect(getMoreMenuItems(restored).map(item => item.tab)).toContain('care');
    expect(getBottomNavItems(restored).map(item => item.tab)).toEqual(['home', 'care', 'food']);
  });

  it('removes Pet Daily Care checklist UI from Pet module while preserving historical helpers and core Pet features', () => {
    const careSrc = readSrc('src/care.js');
    expect(careSrc).not.toContain('id="pet-daily-care"');
    expect(careSrc).not.toContain('วันนี้ดูแลอะไรแล้วบ้าง');
    expect(careSrc).not.toContain("$r('#pet-daily-care')");
    expect(careSrc).toContain('id="pet-weight-chart"');
    expect(careSrc).toContain('id="pet-food-list"');
    expect(careSrc).toContain('id="pet-sx-list"');
    expect(careSrc).toContain('export function buildPetDailyCarePayload');
    expect(careSrc).toContain('export async function savePetDailyCare');
  });

  it('persists AI chat entry point visibility toggle without removing chat widget implementation', () => {
    installStorage();
    expect(isChatEntryVisible(readNavigationPreferences('u4'))).toBe(true);

    saveNavigationPreferences('u4', { showChatEntry: false });
    expect(isChatEntryVisible(readNavigationPreferences('u4'))).toBe(false);

    saveNavigationPreferences('u4', { showChatEntry: true });
    expect(isChatEntryVisible(readNavigationPreferences('u4'))).toBe(true);

    const appSrc = readSrc('src/app.js');
    expect(appSrc).toContain('function syncChatFabVisibility()');
    expect(appSrc).toContain("import('./chatWidget.js')");
  });

  it('passes actual trigger button elements from delegated bottom-nav click so Escape restores focus', () => {
    const appSrc = readSrc('src/app.js');
    expect(appSrc).toContain("const quickBtn = e.target.closest('#btn-quick-add');");
    expect(appSrc).toContain('if (quickBtn) { openQuick(e, quickBtn); return; }');
    expect(appSrc).toContain("const moreBtn = e.target.closest('[data-more-open]');");
    expect(appSrc).toContain('if (moreBtn) { openMoreMenu(e, moreBtn); return; }');
    expect(appSrc).toContain("candidate.matches('button, [tabindex], a[href]')");
  });
});

describe('V8.0.0 Beta Regression Fix — Home Planner Persistence', () => {
  const createMemoryStore = () => {
    const db = new Map();
    const keyOf = (uid, col, id) => `${uid}/${col}/${id}`;
    return {
      db,
      async list(uid, col) {
        const prefix = `${uid}/${col}/`;
        return [...db.entries()].filter(([k]) => k.startsWith(prefix)).map(([, v]) => structuredClone(v));
      },
      async get(uid, col, id) {
        const v = db.get(keyOf(uid, col, id));
        return v ? structuredClone(v) : null;
      },
      async create(uid, col, record) {
        db.set(keyOf(uid, col, record.id), structuredClone(record));
        return structuredClone(record);
      },
      async upsert(uid, col, id, transform) {
        const current = db.get(keyOf(uid, col, id)) ?? null;
        const next = transform(current ? structuredClone(current) : null);
        db.set(keyOf(uid, col, id), structuredClone(next));
        return structuredClone(next);
      },
      async update(uid, col, id, transform) {
        const current = db.get(keyOf(uid, col, id));
        if (!current) throw Object.assign(new Error('not found'), { code: 'record_not_found' });
        const next = transform(structuredClone(current));
        db.set(keyOf(uid, col, id), structuredClone(next));
        return structuredClone(next);
      },
      async delete(uid, col, id) {
        db.delete(keyOf(uid, col, id));
      }
    };
  };

  it('never calls unsupported homeRepo.set() in src/home.js and persists planner via createRecordRepository.upsert()', async () => {
    const homeSrc = readSrc('src/home.js');
    expect(homeSrc).not.toMatch(/homeRepo\.set\s*\(/);
    expect(homeSrc).toContain('homeRepo.upsert(uid, \'settings\', \'planner\', payload)');

    const { createRecordRepository } = await import('./repositories/recordRepository.js');
    const { buildHomePlannerFallbackPayload, persistHomePlannerState } = await import('./home.js');

    const memStore = createMemoryStore();
    const repo = createRecordRepository(memStore);
    expect(typeof repo.set).toBe('undefined');

    const fallback = buildHomePlannerFallbackPayload({
      routines: [{ id: 'rt1', title: 'ดื่มน้ำ' }],
      doneMap: { '2026-12-28': ['rt1'] },
      recentDone: [],
      altAnchor: '',
      moves: [],
      skips: []
    }, new Date('2026-12-28T10:00:00.000Z'));
    expect('altAnchor' in fallback).toBe(false);

    const prevPlanner = {
      routines: [{ id: 'rt1', title: 'ดื่มน้ำ', days: [1], weekPattern: 'all' }],
      doneMap: {},
      recentDone: [],
      altAnchor: '2026-12-01',
      moves: [],
      skips: []
    };
    const nextPlannerRaw = {
      ...prevPlanner,
      doneMap: { '2026-12-28': ['rt1'] }
    };
    state.planner = prevPlanner;

    const result = await persistHomePlannerState({
      uid: 'user-a',
      epoch: 1,
      prevPlanner,
      nextPlannerRaw,
      curPlanner: prevPlanner,
      plMod: null,
      loadRepo: async () => repo,
      isCurrentEpoch: (e, u) => e === 1 && u === 'user-a'
    });

    expect(result.ok).toBe(true);
    const saved = await repo.get('user-a', 'settings', 'planner');
    expect(saved.id).toBe('planner');
    expect(saved.schemaVersion).toBe('1.0');
    expect(saved.doneMap).toEqual({ '2026-12-28': ['rt1'] });
    expect(saved.altAnchor).toBe('2026-12-01');
  });

  it('rolls back state.planner to original null when upsert fails and aborts on stale Auth Epoch', async () => {
    const { persistHomePlannerState } = await import('./home.js');

    // Rollback to null on repository error
    state.planner = null;
    const onRollback = vi.fn();
    const failed = await persistHomePlannerState({
      uid: 'user-a',
      epoch: 2,
      prevPlanner: null,
      nextPlannerRaw: { routines: [], doneMap: { '2026-12-28': ['rt1'] }, recentDone: [], altAnchor: '', moves: [], skips: [] },
      curPlanner: { routines: [], doneMap: {}, recentDone: [], altAnchor: '', moves: [], skips: [] },
      loadRepo: async () => ({
        upsert: async () => { throw new Error('network failed'); }
      }),
      isCurrentEpoch: (e, u) => e === 2 && u === 'user-a',
      onRollback
    });

    expect(failed.ok).toBe(false);
    expect(state.planner).toBeNull();
    expect(onRollback).toHaveBeenCalledTimes(1);

    // Block write when Auth Epoch changes before upsert
    const upsertSpy = vi.fn(async () => {});
    let currentEpoch = 3;
    const stale = await persistHomePlannerState({
      uid: 'user-a',
      epoch: 3,
      prevPlanner: null,
      nextPlannerRaw: { routines: [], doneMap: { '2026-12-28': ['rt2'] }, recentDone: [], altAnchor: '', moves: [], skips: [] },
      curPlanner: { routines: [], doneMap: {}, recentDone: [], altAnchor: '', moves: [], skips: [] },
      loadRepo: async () => {
        currentEpoch = 4;
        return { upsert: upsertSpy };
      },
      isCurrentEpoch: (e, u) => e === currentEpoch && u === 'user-a'
    });

    expect(stale).toEqual({ ok: false, stale: true });
    expect(upsertSpy).not.toHaveBeenCalled();
  });
});

