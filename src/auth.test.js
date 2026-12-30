import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const hoisted = vi.hoisted(() => ({
  authStateCb: null,
  authErrorCb: null,
  authUnsub: vi.fn(),
  onAuthStateChanged: vi.fn(),
  signInWithPopup: vi.fn(),
  reauthenticateWithPopup: vi.fn(),
  getRedirectResult: vi.fn(),
  signOut: vi.fn(),
  confirmDialog: vi.fn(),
  toast: vi.fn(),
  reportRuntimeError: vi.fn(),
  setRuntimeErrorUser: vi.fn(),
  storeDelete: vi.fn(async () => {}),
  firebaseState: {
    auth: { currentUser: null },
    provider: { setCustomParameters: vi.fn() },
    firebaseConfigError: null
  },
  hasDevicePin: vi.fn(() => false),
  showDeviceLock: vi.fn(),
  removeDevicePin: vi.fn()
}));

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(() => hoisted.firebaseState.auth),
  GoogleAuthProvider: vi.fn(function GoogleAuthProvider() {
    this.setCustomParameters = vi.fn();
  }),
  onAuthStateChanged: (...args) => hoisted.onAuthStateChanged(...args),
  signInWithPopup: (...args) => hoisted.signInWithPopup(...args),
  reauthenticateWithPopup: (...args) => hoisted.reauthenticateWithPopup(...args),
  getRedirectResult: (...args) => hoisted.getRedirectResult(...args),
  signOut: (...args) => hoisted.signOut(...args)
}));

vi.mock('./firestore.js', () => ({
  db: {},
  userCol: vi.fn((uid, col) => `users/${uid}/${col}`),
  userDoc: vi.fn((uid, col, id) => `users/${uid}/${col}/${id}`)
}));

vi.mock('./repositories/firestoreRecordStore.js', () => ({
  firestoreRecordStore: {
    list: vi.fn(async () => []),
    get: vi.fn(async () => null),
    create: vi.fn(async () => {}),
    createMany: vi.fn(async () => {}),
    upsert: vi.fn(async () => {}),
    replace: vi.fn(async () => {}),
    update: vi.fn(async () => {}),
    delete: (...args) => hoisted.storeDelete(...args),
    runTransaction: vi.fn(),
    createRuntimeErrorLogs: vi.fn(async () => 0)
  }
}));

vi.mock('./firebase.js', () => ({
  get auth() { return hoisted.firebaseState.auth; },
  get provider() { return hoisted.firebaseState.provider; },
  get firebaseConfigError() { return hoisted.firebaseState.firebaseConfigError; }
}));

vi.mock('./util.js', async () => {
  const actual = await vi.importActual('./util.js');
  return {
    ...actual,
    confirmDialog: (...args) => hoisted.confirmDialog(...args),
    toast: (...args) => hoisted.toast(...args)
  };
});

vi.mock('./runtimeErrorMonitor.js', async () => {
  const actual = await vi.importActual('./runtimeErrorMonitor.js');
  return {
    ...actual,
    reportRuntimeError: (...args) => hoisted.reportRuntimeError(...args),
    setRuntimeErrorUser: (...args) => hoisted.setRuntimeErrorUser(...args)
  };
});

vi.mock('./local-lock.js', () => ({
  hasDevicePin: (...args) => hoisted.hasDevicePin(...args),
  showDeviceLock: (...args) => hoisted.showDeviceLock(...args),
  removeDevicePin: (...args) => hoisted.removeDevicePin(...args)
}));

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

function createClassList(initial = []) {
  const set = new Set(initial);
  return {
    add: (...names) => names.forEach(n => set.add(n)),
    remove: (...names) => names.forEach(n => set.delete(n)),
    toggle: (name, force) => {
      const next = force === undefined ? !set.has(name) : Boolean(force);
      if (next) set.add(name);
      else set.delete(name);
      return next;
    },
    contains: name => set.has(name)
  };
}

function createMockElement(initialClasses = []) {
  const listeners = new Map();
  return {
    textContent: '',
    innerHTML: '',
    value: '',
    disabled: false,
    dataset: {},
    classList: createClassList(initialClasses),
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener: (type, fn) => {
      const list = listeners.get(type) || [];
      listeners.set(type, list.filter(x => x !== fn));
    },
    click: () => {
      for (const fn of listeners.get('click') || []) fn();
    }
  };
}

function setupDom() {
  const nodes = {
    '#login-screen': createMockElement([]),
    '#app-shell': createMockElement(['hidden']),
    '#app-lock': createMockElement(['hidden']),
    '#login-error': createMockElement([]),
    '#btn-google': createMockElement([]),
    '#btn-preview': createMockElement([])
  };
  vi.stubGlobal('document', {
    querySelector: sel => nodes[sel] || null,
    querySelectorAll: () => []
  });
  return nodes;
}

describe('Google auth readiness & cross-account isolation', () => {
  let nodes;
  let authMod;
  let stateMod;
  let previewMod;

  beforeEach(async () => {
    vi.clearAllMocks();
    hoisted.authStateCb = null;
    hoisted.authErrorCb = null;
    hoisted.authUnsub = vi.fn();
    hoisted.firebaseState.auth = { currentUser: null };
    hoisted.firebaseState.provider = { setCustomParameters: vi.fn() };
    hoisted.firebaseState.firebaseConfigError = null;
    hoisted.onAuthStateChanged.mockImplementation((_auth, onNext, onErr) => {
      hoisted.authStateCb = onNext;
      hoisted.authErrorCb = onErr;
      return hoisted.authUnsub;
    });
    hoisted.getRedirectResult.mockResolvedValue(null);
    hoisted.signInWithPopup.mockResolvedValue({ user: { uid: 'user-A' } });
    hoisted.signOut.mockResolvedValue(undefined);
    hoisted.confirmDialog.mockResolvedValue(true);
    hoisted.hasDevicePin.mockReturnValue(false);
    hoisted.storeDelete.mockResolvedValue(undefined);

    vi.stubGlobal('localStorage', createMemoryStorage());
    vi.stubGlobal('sessionStorage', createMemoryStorage());
    nodes = setupDom();

    stateMod = await import('./state.js');
    previewMod = await import('./preview.js');
    authMod = await import('./auth.js');

    stateMod.state.isPreview = false;
    stateMod.state.user = null;
    stateMod.state.uid = null;
    stateMod.resetCoreState();
    previewMod.resetPreviewStore();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('initializes auth, restores existing session, handles sign-out state, and unsubscribes on re-init', () => {
    const authEvents = [];
    const off = stateMod.on('auth', u => authEvents.push(u?.uid ?? null));

    const cleanup1 = authMod.initAuth();
    expect(hoisted.onAuthStateChanged).toHaveBeenCalledTimes(1);

    const userA = { uid: 'user-A', displayName: 'Alice', email: 'alice@example.com' };
    hoisted.authStateCb(userA);
    expect(stateMod.state.uid).toBe('user-A');
    expect(nodes['#login-screen'].classList.contains('hidden')).toBe(true);
    expect(nodes['#app-shell'].classList.contains('hidden')).toBe(false);
    expect(hoisted.setRuntimeErrorUser).toHaveBeenLastCalledWith('user-A', stateMod.getAuthEpoch());
    expect(authEvents).toEqual(['user-A']);

    // Re-init cleans up prior listener cleanly
    const cleanup2 = authMod.initAuth();
    expect(hoisted.authUnsub).toHaveBeenCalledTimes(1);

    hoisted.authStateCb(null);
    expect(stateMod.state.uid).toBeNull();
    expect(nodes['#login-screen'].classList.contains('hidden')).toBe(false);
    expect(nodes['#app-shell'].classList.contains('hidden')).toBe(true);
    expect(hoisted.setRuntimeErrorUser).toHaveBeenLastCalledWith(null, stateMod.getAuthEpoch());
    expect(authEvents).toEqual(['user-A', null]);

    cleanup1();
    cleanup2();
    off();
  });

  it('handles Google sign-in success, duplicate clicks, cancellation, and configuration/network failures safely', async () => {
    authMod.initAuth();

    // Prevent concurrent duplicate popup calls
    let resolvePopup;
    hoisted.signInWithPopup.mockImplementationOnce(() => new Promise(resolve => { resolvePopup = resolve; }));
    const firstAttempt = authMod.signInWithGoogle();
    expect(nodes['#btn-google'].disabled).toBe(true);
    const duplicateAttempt = await authMod.signInWithGoogle();
    expect(duplicateAttempt).toBe(false);
    expect(hoisted.signInWithPopup).toHaveBeenCalledTimes(1);
    resolvePopup({ user: { uid: 'user-A' } });
    await expect(firstAttempt).resolves.toBe(true);
    expect(nodes['#btn-google'].disabled).toBe(false);

    // User cancellation codes remain silent and do not report runtime errors
    for (const code of ['auth/popup-closed-by-user', 'auth/cancelled-popup-request']) {
      hoisted.reportRuntimeError.mockClear();
      hoisted.signInWithPopup.mockRejectedValueOnce(Object.assign(new Error(code), { code }));
      await expect(authMod.signInWithGoogle()).resolves.toBe(false);
      expect(nodes['#login-error'].textContent).toBe('');
      expect(hoisted.reportRuntimeError).not.toHaveBeenCalled();
    }

    // Operational failures produce actionable messages and report sanitized metadata
    const cases = [
      ['auth/popup-blocked', 'pop-up'],
      ['auth/unauthorized-domain', 'Authorized domains'],
      ['auth/operation-not-allowed', 'Google Sign-in'],
      ['auth/configuration-not-found', 'Google Provider'],
      ['auth/network-request-failed', 'อินเทอร์เน็ต'],
      ['auth/invalid-api-key', 'API Key']
    ];
    for (const [code, snippet] of cases) {
      hoisted.reportRuntimeError.mockClear();
      hoisted.signInWithPopup.mockRejectedValueOnce(Object.assign(new Error('fail'), { code }));
      await expect(authMod.signInWithGoogle()).resolves.toBe(false);
      expect(nodes['#login-error'].textContent).toContain(snippet);
      expect(hoisted.reportRuntimeError).toHaveBeenCalledWith(expect.objectContaining({ code }), {
        category: 'firebase',
        source: 'auth'
      });
    }
  });

  it('fails gracefully without throwing when Firebase auth config is missing or invalid', async () => {
    hoisted.firebaseState.auth = null;
    hoisted.firebaseState.provider = null;
    hoisted.firebaseState.firebaseConfigError = {
      code: 'auth/invalid-config',
      message: 'ตั้งค่า Firebase Environment ไม่ครบ (ขาดค่า: VITE_FIREBASE_PROJECT_ID)'
    };

    const cleanup = authMod.initAuth();
    expect(nodes['#login-screen'].classList.contains('hidden')).toBe(false);
    expect(nodes['#app-shell'].classList.contains('hidden')).toBe(true);
    expect(nodes['#login-error'].textContent).toContain('VITE_FIREBASE_PROJECT_ID');

    await expect(authMod.signInWithGoogle()).resolves.toBe(false);
    expect(hoisted.signInWithPopup).not.toHaveBeenCalled();
    cleanup();
  });

  it('handles redirect errors safely only when still in the initial auth epoch', async () => {
    let rejectRedirect;
    hoisted.getRedirectResult.mockImplementationOnce(() => new Promise((_res, rej) => { rejectRedirect = rej; }));
    authMod.initAuth();

    // Switch session before delayed redirect rejection arrives -> must be ignored
    hoisted.authStateCb({ uid: 'user-B', email: 'b@example.com' });
    rejectRedirect(Object.assign(new Error('stale redirect'), { code: 'auth/unauthorized-domain' }));
    await Promise.resolve();
    await Promise.resolve();

    expect(nodes['#login-error'].textContent).toBe('');
    expect(hoisted.reportRuntimeError).not.toHaveBeenCalled();

    // Active-epoch redirect failure surfaces safely
    hoisted.authStateCb(null);
    hoisted.getRedirectResult.mockRejectedValueOnce(Object.assign(new Error('blocked'), { code: 'auth/operation-not-allowed' }));
    authMod.initAuth();
    await vi.waitFor(() => {
      expect(nodes['#login-error'].textContent).toContain('Google Sign-in');
    });
    expect(hoisted.reportRuntimeError).toHaveBeenCalledTimes(1);
  });

  it('guards sign-out confirmation, prevents concurrent sign-out, handles failures, and exits Preview cleanly', async () => {
    authMod.initAuth();
    hoisted.authStateCb({ uid: 'user-A', email: 'a@example.com' });
    localStorage.setItem('summary_cache_user-A', '{"text":"A"}');

    // Cancelled sign-out keeps session and cache intact
    hoisted.confirmDialog.mockResolvedValueOnce(false);
    await authMod.signOutUser();
    expect(hoisted.signOut).not.toHaveBeenCalled();
    expect(localStorage.getItem('summary_cache_user-A')).not.toBeNull();

    // Sign-out error reports and shows toast without crashing
    hoisted.signOut.mockRejectedValueOnce(new Error('offline signout'));
    await authMod.signOutUser();
    expect(hoisted.reportRuntimeError).toHaveBeenCalledWith(expect.any(Error), {
      category: 'firebase',
      source: 'auth'
    });
    expect(hoisted.toast).toHaveBeenCalledWith('offline signout', 'err');

    // Duplicate concurrent sign-out invokes confirmDialog only once
    let resolveConfirm;
    hoisted.confirmDialog.mockImplementationOnce(() => new Promise(resolve => { resolveConfirm = resolve; }));
    const p1 = authMod.signOutUser();
    const p2 = authMod.signOutUser();
    expect(hoisted.confirmDialog).toHaveBeenCalledTimes(3); // 1 cancelled + 1 error + 1 in-flight
    resolveConfirm(true);
    await Promise.all([p1, p2]);
    expect(hoisted.signOut).toHaveBeenCalledTimes(2);

    // In Preview mode, signOutUser exits Preview without touching Firebase signOut
    authMod.enterPreviewMode();
    hoisted.signOut.mockClear();
    await authMod.signOutUser();
    expect(previewMod.isPreviewMode()).toBe(false);
    expect(hoisted.signOut).not.toHaveBeenCalled();
  });

  it('isolates Account A -> Logout -> Account B, direct A -> B switch, delayed PIN unlock, and Preview mode from background auth events', async () => {
    authMod.initAuth();

    // Account A signs in with private cached data
    hoisted.authStateCb({ uid: 'user-A', displayName: 'Alice', email: 'a@example.com' });
    const epochA = stateMod.getAuthEpoch();
    stateMod.state.todayFood = [{ id: 'food-A', name: 'อาหาร A' }];
    stateMod.state.expenses = [{ id: 'exp-A', amount: 120 }];
    localStorage.setItem('summary_cache_user-A', '{"text":"secret A"}');

    // Direct switch Account A -> Account B clears A state, cache, and invalidates epoch A
    hoisted.authStateCb({ uid: 'user-B', displayName: 'Bob', email: 'b@example.com' });
    expect(stateMod.isAuthEpochCurrent(epochA, 'user-A')).toBe(false);
    expect(stateMod.state.uid).toBe('user-B');
    expect(stateMod.state.todayFood).toEqual([]);
    expect(stateMod.state.expenses).toEqual([]);
    expect(localStorage.getItem('summary_cache_user-A')).toBeNull();
    expect(hoisted.setRuntimeErrorUser).toHaveBeenLastCalledWith('user-B', stateMod.getAuthEpoch());

    // Account B enters Preview mode -> clears B state and calls background signOut when Firebase currentUser exists
    hoisted.firebaseState.auth.currentUser = { uid: 'user-B' };
    hoisted.signOut.mockClear();
    authMod.enterPreviewMode();
    expect(previewMod.isPreviewMode()).toBe(true);
    expect(stateMod.state.uid).toBe(previewMod.PREVIEW_UID);
    expect(hoisted.signOut).toHaveBeenCalledTimes(1);

    // While in Preview, real sign-in must be blocked and background auth events must be ignored
    await expect(authMod.signInWithGoogle()).resolves.toBe(false);
    expect(hoisted.signInWithPopup).not.toHaveBeenCalled();

    hoisted.authStateCb(null);
    expect(previewMod.isPreviewMode()).toBe(true);
    expect(stateMod.state.uid).toBe(previewMod.PREVIEW_UID);

    hoisted.authStateCb({ uid: 'user-A', email: 'a@example.com' });
    expect(previewMod.isPreviewMode()).toBe(true);
    expect(stateMod.state.uid).toBe(previewMod.PREVIEW_UID);

    // Exit Preview clears preview storage and resets cleanly to login screen
    localStorage.setItem(`summary_cache_${previewMod.PREVIEW_UID}`, '{"text":"preview"}');
    authMod.exitPreviewMode();
    expect(previewMod.isPreviewMode()).toBe(false);
    expect(stateMod.state.uid).toBeNull();
    expect(localStorage.getItem(`summary_cache_${previewMod.PREVIEW_UID}`)).toBeNull();

    // Delayed device PIN unlock from Account A cannot emit auth after Account B signs in
    let capturedUnlock;
    hoisted.hasDevicePin.mockImplementation(uid => uid === 'user-A');
    hoisted.showDeviceLock.mockImplementation((_uid, onUnlock) => { capturedUnlock = onUnlock; });
    const emitted = [];
    const off = stateMod.on('auth', u => emitted.push(u?.uid ?? null));

    hoisted.authStateCb({ uid: 'user-A', email: 'a@example.com' });
    expect(typeof capturedUnlock).toBe('function');
    hoisted.authStateCb({ uid: 'user-B', email: 'b@example.com' });
    emitted.length = 0;
    capturedUnlock();
    expect(emitted).toEqual([]);
    expect(stateMod.state.uid).toBe('user-B');
    off();
  });

  it('prevents Account A lagging auth.currentUser name from leaking in reports.js after sign-out', async () => {
    const reportsMod = await import('./reports.js');
    const nameInput = createMockElement();
    const previewEl = createMockElement();
    const printBtn = createMockElement();
    const overviewBtn = createMockElement(['hidden']);
    const fallbackEl = createMockElement();

    const lookup = sel => {
      if (sel === '#r-name') return nameInput;
      if (sel === '#report-preview') return previewEl;
      if (sel === '#r-print') return printBtn;
      if (sel === '#r-use-overview') return overviewBtn;
      return fallbackEl;
    };

    vi.stubGlobal('document', {
      querySelector: lookup,
      querySelectorAll: () => []
    });

    const reportRoot = {
      innerHTML: '',
      querySelector: lookup,
      querySelectorAll: () => []
    };
    hoisted.firebaseState.auth.currentUser = { uid: 'user-A', displayName: 'Alice Secret' };
    stateMod.state.uid = 'user-A';
    stateMod.state.user = { uid: 'user-A', displayName: 'Alice Secret' };
    reportsMod.mountReport(reportRoot);
    expect(nameInput.value).toBe('Alice Secret');

    // Simulate logout where state.uid is already null while Firebase currentUser lags briefly
    stateMod.state.uid = null;
    stateMod.state.user = null;
    reportsMod.resetReportState();
    expect(nameInput.value).toBe('');
  });

  it('prevents delayed Account A rollback callbacks in aiAssistant.js from overwriting Account B notes', async () => {
    hoisted.storeDelete.mockImplementationOnce(() => new Promise((_res, rej) => {
      setTimeout(() => rej(new Error('delayed A delete failure')), 5);
    }));

    vi.stubGlobal('window', { dispatchEvent: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() });
    const aiMod = await import('./services/aiAssistant.js');

    // Account A triggers undo of assistant_note which fails AFTER Account B logs in
    stateMod.state.uid = 'user-A';
    stateMod.bumpAuthEpoch();
    stateMod.state.assistantNotes = [{ id: 'note_A', name: 'Private Note A' }];

    const undoPromise = aiMod.undoAssistantAction({ kind: 'assistant_note', docId: 'note_A' });

    // Switch immediately to Account B with its own note
    stateMod.state.uid = 'user-B';
    stateMod.bumpAuthEpoch();
    stateMod.state.assistantNotes = [{ id: 'note_B', name: 'Note B' }];

    const outcome = await undoPromise;
    expect(outcome.status).toBe('failed');
    expect(stateMod.state.assistantNotes).toEqual([{ id: 'note_B', name: 'Note B' }]);
  });
});

describe('Firebase staging config resolution', () => {
  it('supports default fallback when unset, complete staging override without mixing, and fails closed on partial/placeholder/required env', async () => {
    vi.resetModules();
    const setCustomParameters = vi.fn();
    const initializeApp = vi.fn(cfg => ({ options: cfg }));
    const getAuth = vi.fn(() => ({ currentUser: null }));
    const GoogleAuthProvider = vi.fn(function GoogleAuthProviderMock() {
      this.setCustomParameters = setCustomParameters;
    });

    vi.doMock('firebase/app', () => ({ initializeApp }));
    vi.doMock('firebase/auth', () => ({ getAuth, GoogleAuthProvider }));
    vi.doUnmock('./firebase.js');

    const realFirebase = await import('./firebase.js');
    expect(setCustomParameters).toHaveBeenCalledWith({ prompt: 'select_account' });

    const defaultCfg = realFirebase.resolveFirebaseConfig({});
    expect(defaultCfg.isValid).toBe(true);
    expect(defaultCfg.isCustomEnv).toBe(false);
    expect(defaultCfg.config.projectId).toBe('trackme-2829');

    const stagingCfg = realFirebase.resolveFirebaseConfig({
      VITE_FIREBASE_API_KEY: 'staging-public-key',
      VITE_FIREBASE_AUTH_DOMAIN: 'trackme-staging.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'trackme-staging',
      VITE_FIREBASE_APP_ID: '1:999:web:staging'
    });
    expect(stagingCfg.isValid).toBe(true);
    expect(stagingCfg.isCustomEnv).toBe(true);
    expect(stagingCfg.config).toEqual({
      apiKey: 'staging-public-key',
      authDomain: 'trackme-staging.firebaseapp.com',
      projectId: 'trackme-staging',
      appId: '1:999:web:staging'
    });
    expect(stagingCfg.config.storageBucket).toBeUndefined();

    // Partial staging env must fail closed instead of mixing with default production project
    const partialCfg = realFirebase.resolveFirebaseConfig({
      VITE_FIREBASE_PROJECT_ID: 'trackme-staging'
    });
    expect(partialCfg.isValid).toBe(false);
    expect(partialCfg.config).toBeNull();
    expect(partialCfg.missingKeys).toEqual([
      'VITE_FIREBASE_API_KEY',
      'VITE_FIREBASE_AUTH_DOMAIN',
      'VITE_FIREBASE_APP_ID'
    ]);
    expect(partialCfg.error.code).toBe('auth/invalid-config');

    // Placeholder values must be rejected safely
    const placeholderCfg = realFirebase.resolveFirebaseConfig({
      VITE_FIREBASE_API_KEY: 'YOUR_STAGING_API_KEY',
      VITE_FIREBASE_AUTH_DOMAIN: 'trackme-staging.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: '<project-id>',
      VITE_FIREBASE_APP_ID: '1:999:web:staging'
    });
    expect(placeholderCfg.isValid).toBe(false);
    expect(placeholderCfg.invalidKeys).toEqual([
      'VITE_FIREBASE_API_KEY',
      'VITE_FIREBASE_PROJECT_ID'
    ]);

    // Required-env flag fails closed even when all values are blank
    const requiredMissing = realFirebase.resolveFirebaseConfig({
      VITE_FIREBASE_REQUIRE_ENV: 'true'
    });
    expect(requiredMissing.isValid).toBe(false);
    expect(requiredMissing.isRequiredEnv).toBe(true);
    expect(requiredMissing.config).toBeNull();
  });
});
