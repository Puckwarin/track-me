import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockFirestore } = vi.hoisted(() => ({
  mockFirestore: {
    getDocs: vi.fn(async () => ({ docs: [] })),
    getDoc: vi.fn(async () => ({ exists: () => false, data: () => ({}) })),
    setDoc: vi.fn(async () => {}),
    addDoc: vi.fn(async () => ({ id: 'doc-1' })),
    updateDoc: vi.fn(async () => {}),
    deleteDoc: vi.fn(async () => {}),
    writeBatch: vi.fn(() => ({ set: vi.fn(), update: vi.fn(), delete: vi.fn(), commit: vi.fn(async () => {}) })),
    doc: vi.fn((...args) => args.join('/')),
    query: vi.fn((...args) => args),
    where: vi.fn((...args) => args),
    orderBy: vi.fn((...args) => args),
    limit: vi.fn((...args) => args),
    serverTimestamp: vi.fn(() => 'SERVER_TS'),
    onSnapshot: vi.fn(() => () => {})
  }
}));

vi.mock('firebase/firestore', () => mockFirestore);
vi.mock('firebase/auth', () => ({
  GoogleAuthProvider: vi.fn(),
  onAuthStateChanged: vi.fn(() => () => {}),
  signInWithPopup: vi.fn(),
  reauthenticateWithPopup: vi.fn(),
  signInWithRedirect: vi.fn(),
  getRedirectResult: vi.fn(async () => null),
  signOut: vi.fn(async () => {})
}));
vi.mock('./firebase.js', () => ({
  auth: { currentUser: null },
  db: {},
  provider: {},
  userCol: vi.fn((uid, col) => `users/${uid}/${col}`),
  userDoc: vi.fn((uid, col, id) => `users/${uid}/${col}/${id}`)
}));
vi.mock('./firestore.js', () => ({
  db: {},
  userCol: vi.fn((uid, col) => `users/${uid}/${col}`),
  userDoc: vi.fn((uid, col, id) => `users/${uid}/${col}/${id}`)
}));
vi.mock('./sync.js', () => ({
  watch: vi.fn(),
  stopAll: vi.fn(),
  syncLineText: vi.fn(() => 'ซิงค์ล่าสุดแล้ว'),
  renderSyncStatus: vi.fn()
}));
vi.mock('./push.js', () => ({
  syncPeriodRemindToPush: vi.fn(),
  getPushStatus: vi.fn(async () => ({ supported: false, needsIosInstall: false })),
  getPushHideDetails: vi.fn(() => true),
  setPushHideDetails: vi.fn(),
  enablePushNotifications: vi.fn(),
  disablePushForThisDevice: vi.fn(),
  sendTestLocalNotification: vi.fn(),
  hasEnvVapidKey: vi.fn(() => false),
  getVapidPublicKey: vi.fn(() => ''),
  setVapidPublicKey: vi.fn(),
  isIosDevice: vi.fn(() => false),
  isStandalonePwa: vi.fn(() => false),
  getNotificationPermissionState: vi.fn(() => ({ permission: 'default', supported: false, label: 'ยังไม่ได้ขออนุญาต', hint: '', canRequest: true, tone: 'warn' })),
  getNotificationPreferences: vi.fn(() => ({ inAppEnabled: true, browserEnabled: false, preferredTime: '09:00', categories: { reminders: true, period: true, inventory: true, bills: true, workouts: true } })),
  saveNotificationPreferences: vi.fn(async patch => patch),
  getNotificationSchedulerStatus: vi.fn(() => ({ lastCheckedAt: null, status: 'idle', error: null, missedCount: 0, dueCount: 0, lastDispatchCount: 0 })),
  checkAndDispatchForegroundReminders: vi.fn(async () => ({ dispatched: 0, dueCount: 0, missedCount: 0, collapsed: false }))
}));

import {
  state,
  bumpAuthEpoch,
  getAuthEpoch,
  isAuthEpochCurrent,
  registerAccountResetHook,
  runAccountResetHooks,
  resetCoreState
} from './state.js';
import { clearSummaryCache, renderSummary } from './summary.js';
import { PREVIEW_UID, PREVIEW_USER, isPreviewMode } from './preview.js';
import { enterPreviewMode, exitPreviewMode } from './auth.js';
import { getLastOverviewRange, saveLastOverviewRange } from './overviewCharts.js';
import { commitChunkedOperations, SessionTransitionError } from './batch.js';
import './dashboard.js';
import './reports.js';
import './backup.js';
import './migrate.js';
import './profile.js';
import './weekly.js';
import './period.js';
import './expense.js';
import './inventory.js';
import './care.js';
import './lab.js';
import './food.js';
import './reminders.js';
import './remindLog.js';
import './home.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    get length() { return map.size; },
    key: i => [...map.keys()][i] ?? null,
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(String(k), String(v)); },
    removeItem: k => { map.delete(k); },
    clear: () => map.clear()
  };
}

describe('T-P1-03 cross-account & preview isolation', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    vi.stubGlobal('sessionStorage', createMemoryStorage());
    const classToggle = { add: () => {}, remove: () => {} };
    vi.stubGlobal('document', {
      querySelector: () => ({ classList: classToggle, textContent: '' }),
      querySelectorAll: () => []
    });
    resetCoreState();
    runAccountResetHooks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('tracks auth epochs cleanly and invalidates stale Account A async callbacks after Account B login', async () => {
    state.uid = 'user-A';
    state.user = { uid: 'user-A', email: 'a@example.com' };
    const epochA = bumpAuthEpoch();
    expect(isAuthEpochCurrent(epochA, 'user-A')).toBe(true);

    // Account A saves overview range & summary cache in storage
    saveLastOverviewRange({ from: '2026-10-01', to: '2026-10-07', label: 'A Range' });
    localStorage.setItem('summary_cache_user-A', JSON.stringify({ text: 'Account A secret weight' }));

    // Account A kicks off a chunked async write that spans beyond account switch
    let deferredCommit;
    const commitGate = new Promise(resolve => { deferredCommit = resolve; });
    const ops = Array.from({ length: 450 }, (_, i) => batch => batch.set(`a_${i}`));
    const staleWritePromise = commitChunkedOperations(ops, {
      createBatch: () => ({
        set: () => {},
        commit: () => commitGate
      }),
      isCurrent: () => isAuthEpochCurrent(epochA, 'user-A')
    });

    // Sign out / switch to Account B while Account A write is still inflight
    const prevUid = state.uid;
    state.uid = 'user-B';
    state.user = { uid: 'user-B', email: 'b@example.com' };
    bumpAuthEpoch();
    clearSummaryCache(prevUid);
    resetCoreState({ preserveUser: true });
    runAccountResetHooks();

    deferredCommit();
    await expect(staleWritePromise).rejects.toThrow(SessionTransitionError);

    expect(isAuthEpochCurrent(epochA, 'user-A')).toBe(false);
    expect(localStorage.getItem('summary_cache_user-A')).toBeNull();
    expect(getLastOverviewRange()).toBeNull();
  });

  it('isolates state and clears summary cache + preview storage across Account A -> Logout -> Account B and Preview transitions', () => {
    // Sign in Account A
    state.uid = 'user-A';
    state.user = { uid: 'user-A', email: 'a@example.com' };
    bumpAuthEpoch();
    state.todayFood = [{ id: 'fA', name: 'อาหารของ A' }];
    state.customFoods = [{ id: 'cfA', name: 'เมนูของ A' }];
    state.expenses = [{ id: 'exA', amount: 500 }];
    state.loaded.todayFood = true;
    localStorage.setItem('summary_cache_user-A', JSON.stringify({ text: 'A private summary' }));
    saveLastOverviewRange({ from: '2026-11-01', to: '2026-11-07', label: 'Week A' });

    // Logout Account A (mirrors auth.js transition)
    const prevUid = state.uid;
    state.uid = null;
    state.user = null;
    bumpAuthEpoch();
    clearSummaryCache(prevUid);
    resetCoreState();
    runAccountResetHooks();

    expect(state.uid).toBeNull();
    expect(state.todayFood).toEqual([]);
    expect(state.customFoods).toEqual([]);
    expect(state.expenses).toEqual([]);
    expect(state.loaded.todayFood).toBe(false);
    expect(localStorage.getItem('summary_cache_user-A')).toBeNull();

    // Enter Preview Mode via real auth.js helper and verify Preview keys populate only preview-guest, then clear on exit
    const prevBeforePreview = getAuthEpoch();
    enterPreviewMode();
    expect(getAuthEpoch()).toBeGreaterThan(prevBeforePreview);
    expect(isPreviewMode()).toBe(true);
    expect(state.uid).toBe(PREVIEW_UID);
    expect(state.user).toBe(PREVIEW_USER);
    localStorage.setItem(`summary_cache_${PREVIEW_UID}`, JSON.stringify({ text: 'Preview summary' }));
    localStorage.setItem(`trackme_quick_defaults:v1:${PREVIEW_UID}`, JSON.stringify({ meal: 'm1' }));
    sessionStorage.setItem(`trackme_last_overview_range:${PREVIEW_UID}`, JSON.stringify({ from: '2026-11-01', to: '2026-11-07' }));

    // Exit Preview -> Login Account B
    const epochInPreview = getAuthEpoch();
    exitPreviewMode();
    runAccountResetHooks();

    expect(isPreviewMode()).toBe(false);
    expect(getAuthEpoch()).toBeGreaterThan(epochInPreview);
    expect(localStorage.getItem(`summary_cache_${PREVIEW_UID}`)).toBeNull();
    expect(localStorage.getItem(`trackme_quick_defaults:v1:${PREVIEW_UID}`)).toBeNull();
    expect(sessionStorage.getItem(`trackme_last_overview_range:${PREVIEW_UID}`)).toBeNull();

    // Sign in Account B — verify empty clean state with zero Account A leakage
    state.uid = 'user-B';
    state.user = { uid: 'user-B', email: 'b@example.com' };
    bumpAuthEpoch();
    expect(getLastOverviewRange()).toBeNull();
    expect(state.todayFood).toEqual([]);
    expect(state.customFoods).toEqual([]);
    expect(state.expenses).toEqual([]);
  });

  it('invokes custom registered reset hooks cleanly on account transition', () => {
    let customResetCalls = 0;
    const unregister = registerAccountResetHook(() => {
      customResetCalls += 1;
    });
    runAccountResetHooks();
    expect(customResetCalls).toBe(1);
    unregister();
    runAccountResetHooks();
    expect(customResetCalls).toBe(1);

    vi.stubGlobal('document', { querySelector: () => null, querySelectorAll: () => [] });
    expect(() => renderSummary()).not.toThrow();
  });
});
