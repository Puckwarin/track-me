import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const VOID_TAGS = new Set(['input', 'img', 'br', 'hr', 'meta', 'link', 'area', 'base', 'col', 'embed', 'param', 'source', 'track', 'wbr']);

function decodeHtmlEntities(str) {
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function parseAttributes(attrStr) {
  const attrs = {};
  const re = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let match;
  while ((match = re.exec(attrStr)) !== null) {
    const key = match[1].toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[key] = decodeHtmlEntities(val);
  }
  return attrs;
}

function toCamelCase(str) {
  return str.replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
}

class FakeElement {
  constructor(tagName = 'div', ownerDoc = null) {
    this.tagName = tagName.toUpperCase();
    this.ownerDocument = ownerDoc;
    this.parentNode = null;
    this.children = [];
    this.attrs = {};
    this.dataset = {};
    this.listeners = new Map();
    this._classes = new Set();
    this._value = '';
    this._checked = false;
    this._disabled = false;
    this._selected = false;
    this._open = false;
    this._text = '';
    this.isConnected = false;
    this.files = [];
    this.style = { setProperty: () => {}, removeProperty: () => {} };
    this.classList = {
      add: (...names) => names.forEach(n => n && this._classes.add(n)),
      remove: (...names) => names.forEach(n => this._classes.delete(n)),
      toggle: (name, force) => {
        if (force === undefined) {
          if (this._classes.has(name)) { this._classes.delete(name); return false; }
          this._classes.add(name); return true;
        }
        if (force) { this._classes.add(name); return true; }
        this._classes.delete(name); return false;
      },
      contains: name => this._classes.has(name)
    };
  }

  get id() { return this.attrs.id || ''; }
  set id(v) { this.attrs.id = String(v); }

  get className() { return [...this._classes].join(' '); }
  set className(v) {
    this._classes = new Set(String(v || '').split(/\s+/).filter(Boolean));
  }

  get open() { return this._open; }
  set open(v) { this._open = Boolean(v); }

  get disabled() { return this._disabled; }
  set disabled(v) { this._disabled = Boolean(v); }

  get checked() { return this._checked; }
  set checked(v) { this._checked = Boolean(v); }

  get selected() { return this._selected; }
  set selected(v) { this._selected = Boolean(v); }

  get value() {
    if (this.tagName === 'SELECT') {
      const opts = this.querySelectorAll('option');
      const sel = opts.find(o => o.selected) || opts[0];
      return sel ? (sel.attrs.value ?? sel.textContent) : this._value;
    }
    return this._value;
  }

  set value(v) {
    const str = String(v ?? '');
    this._value = str;
    if (this.tagName === 'SELECT') {
      const opts = this.querySelectorAll('option');
      opts.forEach(o => {
        const ov = o.attrs.value ?? o.textContent;
        o.selected = ov === str;
      });
    }
  }

  get options() {
    return this.querySelectorAll('option');
  }

  get selectedOptions() {
    if (this.tagName !== 'SELECT') return [];
    const opts = this.querySelectorAll('option');
    const sel = opts.find(o => o.selected) || opts[0];
    return sel ? [sel] : [];
  }

  get textContent() {
    if (this.children.length === 0) return this._text;
    return this._text + this.children.map(c => c.textContent).join('');
  }

  set textContent(v) {
    this.children = [];
    this._text = String(v ?? '');
  }

  get innerHTML() {
    return this._rawHtml ?? this.textContent;
  }

  set innerHTML(html) {
    this._rawHtml = String(html ?? '');
    this._text = '';
    this.children = [];
    parseHtmlInto(this, this._rawHtml, this.ownerDocument);
  }

  setAttribute(k, v) {
    const key = String(k).toLowerCase();
    const val = String(v ?? '');
    this.attrs[key] = val;
    if (key === 'class') this.className = val;
    if (key === 'value') this._value = val;
    if (key === 'checked') this._checked = true;
    if (key === 'disabled') this._disabled = true;
    if (key === 'selected') this._selected = true;
    if (key === 'open') this._open = true;
    if (key.startsWith('data-')) {
      this.dataset[toCamelCase(key.slice(5))] = val;
    }
  }

  getAttribute(k) {
    const key = String(k).toLowerCase();
    return Object.hasOwn(this.attrs, key) ? this.attrs[key] : null;
  }

  hasAttribute(k) {
    return Object.hasOwn(this.attrs, String(k).toLowerCase());
  }

  removeAttribute(k) {
    const key = String(k).toLowerCase();
    delete this.attrs[key];
    if (key === 'class') this.className = '';
    if (key === 'value') this._value = '';
    if (key === 'checked') this._checked = false;
    if (key === 'disabled') this._disabled = false;
    if (key === 'selected') this._selected = false;
    if (key === 'open') this._open = false;
    if (key.startsWith('data-')) {
      delete this.dataset[toCamelCase(key.slice(5))];
    }
  }

  appendChild(child) {
    child.parentNode = this;
    propagateConnected(child, this.isConnected);
    this.children.push(child);
    return child;
  }

  contains(node) {
    if (node === this) return true;
    return this.children.some(c => c.contains(node));
  }

  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }

  removeEventListener(type, fn) {
    const list = this.listeners.get(type);
    if (!list) return;
    const idx = list.indexOf(fn);
    if (idx >= 0) list.splice(idx, 1);
  }

  async dispatchEvent(ev) {
    const event = {
      type: ev?.type || 'click',
      target: ev?.target || this,
      currentTarget: this,
      defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() {},
      ...ev
    };
    let cur = this;
    while (cur) {
      event.currentTarget = cur;
      const fns = [...(cur.listeners.get(event.type) || [])];
      for (const fn of fns) {
        await fn(event);
      }
      if (event.type === 'click' && typeof cur.onclick === 'function') {
        await cur.onclick(event);
      }
      if (event.type === 'change' && typeof cur.onchange === 'function') {
        await cur.onchange(event);
      }
      cur = cur.parentNode;
    }
  }

  click() {
    return this.dispatchEvent({ type: 'click', target: this });
  }

  focus() {}
  scrollIntoView() {}
  getBoundingClientRect() { return { top: 0, left: 0, width: 100, height: 44 }; }

  matches(selector) {
    return String(selector)
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
      .some(part => matchSimpleSelector(this, part));
  }

  closest(selector) {
    let cur = this;
    while (cur) {
      if (cur.matches && cur.matches(selector)) return cur;
      cur = cur.parentNode;
    }
    return null;
  }

  querySelectorAll(selector) {
    const out = [];
    const parts = String(selector).split(',').map(s => s.trim()).filter(Boolean);
    const walk = node => {
      for (const child of node.children) {
        if (parts.some(p => matchDescendantSelector(child, p, node === this ? null : this))) {
          out.push(child);
        }
        walk(child);
      }
    };
    walk(this);
    return out;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
}

function matchDescendantSelector(el, selector) {
  const tokens = selector.trim().split(/\s+/);
  if (tokens.length === 1) return matchSimpleSelector(el, tokens[0]);
  if (!matchSimpleSelector(el, tokens[tokens.length - 1])) return false;
  let cur = el.parentNode;
  for (let i = tokens.length - 2; i >= 0; i -= 1) {
    while (cur && !matchSimpleSelector(cur, tokens[i])) {
      cur = cur.parentNode;
    }
    if (!cur) return false;
    cur = cur.parentNode;
  }
  return true;
}

function matchSimpleSelector(el, sel) {
  let remaining = sel.trim();
  if (!remaining) return false;
  const tagMatch = remaining.match(/^[a-zA-Z][a-zA-Z0-9-]*/);
  if (tagMatch) {
    if (el.tagName.toLowerCase() !== tagMatch[0].toLowerCase()) return false;
    remaining = remaining.slice(tagMatch[0].length);
  }
  const attrRegex = /\[([^\]=]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/g;
  remaining = remaining.replace(attrRegex, (_, attrName, d1, d2, d3) => {
    const k = attrName.trim().toLowerCase();
    const expected = d1 ?? d2 ?? d3;
    if (expected === undefined) {
      if (!el.hasAttribute(k)) return '__FAIL__';
    } else if (el.getAttribute(k) !== expected) {
      return '__FAIL__';
    }
    return '';
  });
  if (remaining.includes('__FAIL__')) return false;
  remaining = remaining.replace(/:not\([^)]+\)/g, '').replace(/:[a-zA-Z-]+/g, '');
  const idMatches = remaining.match(/#[a-zA-Z0-9_-]+/g) || [];
  for (const idTok of idMatches) {
    if (el.id !== idTok.slice(1)) return false;
  }
  const classMatches = remaining.match(/\.[a-zA-Z0-9_-]+/g) || [];
  for (const clsTok of classMatches) {
    if (!el.classList.contains(clsTok.slice(1))) return false;
  }
  return true;
}

function propagateConnected(el, connected) {
  el.isConnected = connected;
  for (const c of el.children) propagateConnected(c, connected);
}

function parseHtmlInto(root, html, ownerDoc) {
  const stack = [root];
  let idx = 0;
  while (idx < html.length) {
    const lt = html.indexOf('<', idx);
    if (lt < 0) {
      const txt = decodeHtmlEntities(html.slice(idx));
      if (txt && stack[stack.length - 1].children.length === 0) {
        stack[stack.length - 1]._text += txt;
      }
      break;
    }
    if (lt > idx) {
      const txt = decodeHtmlEntities(html.slice(idx, lt));
      const parent = stack[stack.length - 1];
      if (txt && parent.children.length === 0) {
        parent._text += txt;
      }
    }
    if (html.startsWith('<!--', lt)) {
      const endComment = html.indexOf('-->', lt + 4);
      idx = endComment >= 0 ? endComment + 3 : html.length;
      continue;
    }
    const gt = html.indexOf('>', lt + 1);
    if (gt < 0) break;
    const rawTag = html.slice(lt + 1, gt).trim();
    idx = gt + 1;
    if (!rawTag) continue;
    if (rawTag.startsWith('/')) {
      const closeName = rawTag.slice(1).trim().toLowerCase();
      while (stack.length > 1) {
        const popped = stack.pop();
        if (popped.tagName.toLowerCase() === closeName) break;
      }
      continue;
    }
    const selfClosing = rawTag.endsWith('/');
    const cleanTag = selfClosing ? rawTag.slice(0, -1).trim() : rawTag;
    const spaceIdx = cleanTag.search(/\s/);
    const tagName = (spaceIdx < 0 ? cleanTag : cleanTag.slice(0, spaceIdx)).toLowerCase();
    const attrStr = spaceIdx < 0 ? '' : cleanTag.slice(spaceIdx + 1);
    const el = new FakeElement(tagName, ownerDoc);
    const attrs = parseAttributes(attrStr);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, v);
    }
    stack[stack.length - 1].appendChild(el);
    if (!selfClosing && !VOID_TAGS.has(tagName)) {
      stack.push(el);
    }
  }
}

function createFakeDocument() {
  const body = new FakeElement('body');
  body.isConnected = true;
  const doc = {
    body,
    createElement: tag => new FakeElement(tag, doc),
    querySelector: sel => body.querySelector(sel),
    querySelectorAll: sel => body.querySelectorAll(sel),
    addEventListener: () => {},
    removeEventListener: () => {}
  };
  body.ownerDocument = doc;
  return doc;
}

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

const {
  batchControl,
  firestoreMocks,
  authState,
  toastCalls,
  modalTracker,
  nutritionMocks,
  foodServiceMocks
} = vi.hoisted(() => {
  const batchControl = {
    commitDelayMs: 0,
    shouldFail: false,
    failErrorMessage: 'Simulated network offline failure',
    commitCalls: 0,
    inflight: 0,
    maxInflight: 0,
    pendingGate: null,
    releaseGate: null,
    setCalls: [],
    updateCalls: [],
    deleteCalls: []
  };

  const firestoreMocks = {
    collection: vi.fn((_db, ...segments) => segments.join('/')),
    doc: vi.fn((...args) => args.join('/')),
    query: vi.fn((colRef, ...rest) => ({ colRef, rest })),
    where: vi.fn((field, op, val) => ({ field, op, val })),
    orderBy: vi.fn((...args) => args),
    limit: vi.fn((...args) => args),
    getDocs: vi.fn(async () => ({ docs: [] })),
    getDoc: vi.fn(async () => ({ exists: () => false, data: () => ({}) })),
    setDoc: vi.fn(async () => {}),
    addDoc: vi.fn(async () => ({ id: 'doc-1' })),
    updateDoc: vi.fn(async () => {}),
    deleteDoc: vi.fn(async () => {}),
    onSnapshot: vi.fn(() => () => {}),
    serverTimestamp: vi.fn(() => 'SERVER_TS'),
    writeBatch: vi.fn(() => ({
      set: (...args) => batchControl.setCalls.push(args),
      update: (...args) => batchControl.updateCalls.push(args),
      delete: (...args) => batchControl.deleteCalls.push(args),
      commit: async () => {
        batchControl.commitCalls += 1;
        batchControl.inflight += 1;
        batchControl.maxInflight = Math.max(batchControl.maxInflight, batchControl.inflight);
        try {
          if (batchControl.pendingGate) {
            await batchControl.pendingGate;
          }
          if (batchControl.shouldFail) {
            throw new Error(batchControl.failErrorMessage);
          }
        } finally {
          batchControl.inflight -= 1;
        }
      }
    }))
  };

  return {
    batchControl,
    firestoreMocks,
    authState: { currentUser: null },
    toastCalls: [],
    modalTracker: { current: null, closeCalls: 0 },
    nutritionMocks: {
      estimateStockFromPhotos: vi.fn(),
      readPetFoodLabel: vi.fn(),
      readLabReportFromPhoto: vi.fn(),
      readNutritionLabel: vi.fn(),
      runImageBatch: vi.fn(),
      explainGeminiError: vi.fn(err => err?.message || 'AI error'),
      formatImageProgress: vi.fn(() => 'กำลังอ่านภาพ...')
    },
    foodServiceMocks: {
      watchFoodRecords: vi.fn(),
      getFoodRecordsInRange: vi.fn(async () => ({ docs: [] })),
      addFoodRecord: vi.fn(async () => {}),
      updateFoodRecord: vi.fn(async () => {}),
      deleteFoodRecord: vi.fn(async () => {}),
      addCustomFood: vi.fn(async () => {}),
      updateCustomFood: vi.fn(async () => {}),
      deleteCustomFood: vi.fn(async () => {})
    }
  };
});

vi.mock('firebase/firestore', () => firestoreMocks);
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
  auth: authState,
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
vi.mock('./repositories/firestoreRecordStore.js', () => ({ firestoreRecordStore: {} }));
vi.mock('./repositories/recordRepository.js', () => ({
  createRecordRepository: () => ({
    create: async (uid, collection, record) => firestoreMocks.setDoc(`users/${uid}/${collection}/${record.id}`, record),
    update: async (uid, collection, id, patch) => firestoreMocks.updateDoc(`users/${uid}/${collection}/${id}`, patch),
    delete: async (uid, collection, id) => firestoreMocks.deleteDoc(`users/${uid}/${collection}/${id}`),
    replace: async (uid, collection, record) => firestoreMocks.setDoc(`users/${uid}/${collection}/${record.id}`, record),
    createMany: async (uid, collection, records) => {
      batchControl.commitCalls += 1;
      batchControl.inflight += 1;
      batchControl.maxInflight = Math.max(batchControl.maxInflight, batchControl.inflight);
      try {
        if (batchControl.pendingGate) await batchControl.pendingGate;
        if (batchControl.shouldFail) throw new Error(batchControl.failErrorMessage);
        records.forEach(record => batchControl.setCalls.push([`users/${uid}/${collection}/${record.id}`, record]));
      } finally {
        batchControl.inflight -= 1;
      }
    },
    mutateMany: async (_uid, operations) => {
      batchControl.commitCalls += 1;
      batchControl.inflight += 1;
      batchControl.maxInflight = Math.max(batchControl.maxInflight, batchControl.inflight);
      try {
        if (batchControl.pendingGate) await batchControl.pendingGate;
        if (batchControl.shouldFail) throw new Error(batchControl.failErrorMessage);
        operations.forEach(operation => {
          const target = `/${operation.collection}/${operation.id}`;
          if (operation.type === 'delete') batchControl.deleteCalls.push([target]);
          else if (operation.type === 'update') batchControl.updateCalls.push([target, operation.patch]);
          else batchControl.setCalls.push([target, operation.record]);
        });
      } finally {
        batchControl.inflight -= 1;
      }
    }
  })
}));
vi.mock('./sync.js', async importOriginal => {
  const actual = await importOriginal();
  return {
    ...actual,
    watch: vi.fn(),
    stopAll: vi.fn(),
    syncLineText: vi.fn(() => 'ซิงค์ล่าสุดแล้ว'),
    renderSyncStatus: vi.fn(),
    getSyncLogs: vi.fn(() => []),
    clearSyncLogs: vi.fn(),
    formatSyncLogsReport: vi.fn(() => '')
  };
});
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
  checkAndDispatchForegroundReminders: vi.fn(async () => ({ dispatched: 0, dueCount: 0, missedCount: 0, collapsed: false })),
  getRegisteredPushDevices: vi.fn(() => []),
  getCurrentBrowserSubscription: vi.fn(async () => null),
  clearCurrentDeviceNotifications: vi.fn(async () => ({ closedCount: 0, clearedLedger: true })),
  clearPushDeviceRegistration: vi.fn(async () => ({ removedCount: 0, remainingCount: 0 }))
}));
vi.mock('./nutrition.js', async importOriginal => {
  const actual = await importOriginal();
  return {
    ...actual,
    ...nutritionMocks
  };
});
vi.mock('./foodService.js', () => foodServiceMocks);
vi.mock('./util.js', async importOriginal => {
  const actual = await importOriginal();
  return {
    ...actual,
    toast: (msg, tone = 'ok') => toastCalls.push({ msg, tone }),
    confirmDialog: vi.fn(async () => true),
    openModal: (html, options = {}) => {
      const el = new FakeElement('div', globalThis.document);
      el.isConnected = true;
      el.innerHTML = html;
      globalThis.document.body.appendChild(el);
      modalTracker.closeCalls = 0;
      let closed = false;
      const uid = state.uid;
      const epoch = getAuthEpoch();
      const modalObj = {
        el,
        uid,
        epoch,
        isSessionCurrent: () => !closed && isAuthEpochCurrent(epoch, uid),
        close: vi.fn(() => {
          if (closed) return;
          closed = true;
          modalTracker.closeCalls += 1;
          el.isConnected = false;
          options.onClose?.();
        })
      };
      modalTracker.current = modalObj;
      return modalObj;
    }
  };
});

import { state, bumpAuthEpoch, getAuthEpoch, isAuthEpochCurrent, resetCoreState, runAccountResetHooks } from './state.js';
import { confirmDialog } from './util.js';
import { enterPreviewMode, exitPreviewMode } from './auth.js';
import { mountSettings, refreshAccount } from './settings.js';
import { mountReport } from './reports.js';
import { mountExpense } from './expense.js';
import { mountInventory } from './inventory.js';
import { mountCare } from './care.js';
import { mountRemind } from './remindLog.js';
import { mountReminders } from './reminders.js';
import { mountFood, watchDay } from './food.js';
import { mountLab } from './lab.js';
import { mountBody } from './body.js';
import { openHiwpintoSync } from './hiwpinto.js';
import { saveLastOverviewRange } from './overviewCharts.js';

function resetBatchTracker() {
  batchControl.shouldFail = false;
  batchControl.commitCalls = 0;
  batchControl.inflight = 0;
  batchControl.maxInflight = 0;
  batchControl.pendingGate = null;
  batchControl.releaseGate = null;
  batchControl.setCalls = [];
  batchControl.updateCalls = [];
  batchControl.deleteCalls = [];
}

function flushAsync(ticks = 6) {
  return Array.from({ length: ticks }).reduce(p => p.then(() => Promise.resolve()), Promise.resolve());
}

async function openPetFoodScanModalForTest(root, uid = 'user-A', petId = 'pet-A') {
  state.uid = uid;
  state.petProfiles = [{ id: petId, name: 'Mochi', species: 'cat' }];
  bumpAuthEpoch();
  mountCare(root);
  nutritionMocks.runImageBatch.mockResolvedValueOnce({
    results: [{ fileName: 'bag.jpg', data: { brand: 'Royal', productName: 'Hairball', kcalPer100: 380 } }],
    errors: []
  });
  const scanInput = root.querySelector('#pet-food-scan');
  scanInput.files = [{ name: 'bag.jpg' }];
  await scanInput.dispatchEvent({ type: 'change', target: scanInput });
  await flushAsync();
  return modalTracker.current;
}

describe('Phase 1 UI & DOM Integration: Account Transition & All 7 Modules Batch Safety', () => {
  let doc;

  beforeEach(() => {
    vi.clearAllMocks();
    toastCalls.length = 0;
    modalTracker.current = null;
    modalTracker.closeCalls = 0;
    resetBatchTracker();
    doc = createFakeDocument();
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', {
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => {},
      print: () => {}
    });
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('requestAnimationFrame', () => 0);
    vi.stubGlobal('localStorage', createMemoryStorage());
    vi.stubGlobal('sessionStorage', createMemoryStorage());
    authState.currentUser = null;
    exitPreviewMode();
    resetCoreState();
    runAccountResetHooks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('Item 1: clears and isolates real DOM across Account A -> Logout -> Preview -> Account B in settings & reports', () => {
    const settingsRoot = doc.createElement('section');
    const reportsRoot = doc.createElement('section');
    doc.body.appendChild(settingsRoot);
    doc.body.appendChild(reportsRoot);

    // Account A login
    authState.currentUser = { uid: 'user-A', displayName: 'Alice', email: 'alice@example.com' };
    state.uid = 'user-A';
    state.user = authState.currentUser;
    bumpAuthEpoch();

    mountSettings(settingsRoot);
    mountReport(reportsRoot);

    expect(settingsRoot.querySelector('#st-user').textContent).toContain('Alice');
    expect(settingsRoot.querySelector('#st-user').textContent).toContain('alice@example.com');
    expect(reportsRoot.querySelector('#r-name').value).toBe('Alice');

    // Populate dirty report preview + PIN draft + overview range for Account A
    settingsRoot.querySelector('#st-pin').value = '1234';
    settingsRoot.querySelector('#st-pin-confirm').value = '1234';
    reportsRoot.querySelector('#report-preview').innerHTML = '<div>ข้อมูลลับของ Alice</div>';
    reportsRoot.querySelector('#r-print').disabled = false;
    saveLastOverviewRange({ from: '2026-10-01', to: '2026-10-31', label: 'A Month' });
    localStorage.setItem('summary_cache_user-A', JSON.stringify({ text: 'A summary' }));
    sessionStorage.setItem('active_tab', 'reports');

    // Logout Account A
    authState.currentUser = null;
    state.uid = null;
    state.user = null;
    bumpAuthEpoch();
    localStorage.removeItem('summary_cache_user-A');
    sessionStorage.removeItem('active_tab');
    resetCoreState();
    runAccountResetHooks();
    refreshAccount();

    expect(settingsRoot.querySelector('#st-user').textContent).toBe('');
    expect(settingsRoot.querySelector('#st-pin').value).toBe('');
    expect(settingsRoot.querySelector('#st-pin-confirm').value).toBe('');
    expect(reportsRoot.querySelector('#r-name').value).toBe('');
    expect(reportsRoot.querySelector('#report-preview').innerHTML).not.toContain('Alice');
    expect(reportsRoot.querySelector('#r-print').disabled).toBe(true);
    expect(reportsRoot.querySelector('#r-use-overview').classList.contains('hidden')).toBe(true);

    // Preview mode
    enterPreviewMode();
    runAccountResetHooks();
    refreshAccount();

    expect(settingsRoot.querySelector('#st-user').textContent).toContain('โหมดดูตัวอย่าง');
    expect(settingsRoot.querySelector('#st-out').textContent).toContain('เข้าสู่ระบบ Google');
    expect(reportsRoot.querySelector('#r-name').value).toBe('ตัวอย่างผู้ใช้งาน (Preview)');

    // Exit Preview -> Login Account B
    exitPreviewMode();
    authState.currentUser = { uid: 'user-B', displayName: 'Bob', email: 'bob@example.com' };
    state.uid = 'user-B';
    state.user = authState.currentUser;
    bumpAuthEpoch();
    runAccountResetHooks();
    refreshAccount();

    expect(settingsRoot.querySelector('#st-user').textContent).toContain('Bob');
    expect(settingsRoot.querySelector('#st-user').textContent).not.toContain('Alice');
    expect(settingsRoot.querySelector('#st-out').textContent).toBe('ออกจากระบบ');
    expect(reportsRoot.querySelector('#r-name').value).toBe('Bob');
    expect(reportsRoot.querySelector('#report-preview').innerHTML).not.toContain('Alice');

    // Login -> Preview transition: Bob's dirty DOM must not leak into Preview
    reportsRoot.querySelector('#report-preview').innerHTML = '<div>ข้อมูลลับของ Bob</div>';
    settingsRoot.querySelector('#st-pin').value = '9999';
    enterPreviewMode();
    runAccountResetHooks();
    refreshAccount();
    expect(settingsRoot.querySelector('#st-user').textContent).toContain('โหมดดูตัวอย่าง');
    expect(settingsRoot.querySelector('#st-pin').value).toBe('');
    expect(reportsRoot.querySelector('#report-preview').innerHTML).not.toContain('Bob');
    expect(reportsRoot.querySelector('#r-name').value).toBe('ตัวอย่างผู้ใช้งาน (Preview)');
  });

  it('Item 2 (1/7 expense.js): blocks duplicate statement import clicks, retains pendingStatement draft on failure, and succeeds on retry', async () => {
    state.uid = 'user-1';
    bumpAuthEpoch();
    const root = doc.createElement('section');
    doc.body.appendChild(root);
    mountExpense(root);

    root.querySelector('#ex-statement-text').value = '15/08/67 09:30 ซื้อสินค้า 7-Eleven 120.50 5,000.00\n20/11/69 14:05 ค่ากาแฟ 65.00 4,935.00';
    await root.querySelector('#ex-statement-parse').click();
    await flushAsync();

    expect(root.querySelector('#ex-pending-card').classList.contains('hidden')).toBe(false);
    expect(root.querySelectorAll('[data-pending-id]')).toHaveLength(2);

    // Simulate offline/pending batch commit + double-click + failure
    globalThis.navigator.onLine = false;
    batchControl.pendingGate = new Promise(r => { batchControl.releaseGate = r; });
    batchControl.shouldFail = true;

    const importBtn = root.querySelector('#ex-pending-import');
    const click1 = importBtn.click();
    const click2 = importBtn.click();
    expect(importBtn.disabled).toBe(true);

    batchControl.releaseGate();
    await click1;
    await click2;
    await flushAsync();

    expect(batchControl.commitCalls).toBe(1);
    expect(batchControl.maxInflight).toBe(1);
    expect(toastCalls.some(t => t.tone === 'err')).toBe(true);
    expect(importBtn.disabled).toBe(false);
    expect(root.querySelector('#ex-pending-card').classList.contains('hidden')).toBe(false);
    expect(root.querySelectorAll('[data-pending-id]')).toHaveLength(2);

    // Reconnect & retry cleanly: importSelectedStatementItems commits expense_records + learned merchant rules
    globalThis.navigator.onLine = true;
    resetBatchTracker();
    await importBtn.click();
    await flushAsync();
    expect(batchControl.commitCalls).toBe(2);
    expect(batchControl.setCalls.some(c => String(c[0]).includes('/expense_records/'))).toBe(true);
    expect(batchControl.setCalls.some(c => String(c[0]).includes('/settings/'))).toBe(true);
    expect(root.querySelector('#ex-pending-card').classList.contains('hidden')).toBe(true);
  });

  it('Item 2 (2/7 inventory.js): locks duplicate submit, keeps scan modal & selections open on failure, and closes on retry', async () => {
    state.uid = 'user-1';
    bumpAuthEpoch();
    const root = doc.createElement('section');
    doc.body.appendChild(root);
    mountInventory(root);

    nutritionMocks.estimateStockFromPhotos.mockResolvedValue({
      results: [{ fileName: 'stock.jpg', name: 'วิตามินซี', remainingQuantity: 2, totalQuantity: 10, unit: 'ขวด' }],
      errors: []
    });

    const fileInput = root.querySelector('#inv-photo');
    fileInput.files = [{ name: 'stock.jpg' }];
    await fileInput.dispatchEvent({ type: 'change', target: fileInput });
    await flushAsync();

    const modal = modalTracker.current;
    expect(modal).toBeTruthy();
    const saveBtn = modal.el.querySelector('#bi-save');
    batchControl.pendingGate = new Promise(r => { batchControl.releaseGate = r; });
    batchControl.shouldFail = true;

    const p1 = saveBtn.click();
    const p2 = saveBtn.click();
    expect(saveBtn.disabled).toBe(true);

    batchControl.releaseGate();
    await p1;
    await p2;
    await flushAsync();

    expect(batchControl.commitCalls).toBe(1);
    expect(modalTracker.closeCalls).toBe(0);
    expect(modal.el.querySelector('.bi-chk').checked).toBe(true);
    expect(modal.el.querySelector('.bi-name').value).toBe('วิตามินซี');
    expect(saveBtn.disabled).toBe(false);
    expect(toastCalls.some(t => t.tone === 'err')).toBe(true);

    resetBatchTracker();
    await saveBtn.click();
    await flushAsync();
    expect(batchControl.commitCalls).toBe(1);
    expect(modalTracker.closeCalls).toBe(1);
  });

  it('Item 2 (3/7 care.js): locks duplicate pet-food scan save, retains modal & selections on failure, and closes on retry', async () => {
    state.uid = 'user-1';
    state.petProfiles = [{ id: 'pet-1', name: 'Momo', species: 'cat' }];
    bumpAuthEpoch();
    const root = doc.createElement('section');
    doc.body.appendChild(root);
    mountCare(root);

    nutritionMocks.runImageBatch.mockResolvedValue({
      results: [{ fileName: 'bag.jpg', data: { brand: 'Royal', productName: 'Hairball', kcalPer100: 380, suggestedGrams: 50, allergy: 'unknown', notes: 'สูตรแมว' } }],
      errors: []
    });

    const scanInput = root.querySelector('#pet-food-scan');
    scanInput.files = [{ name: 'bag.jpg' }];
    await scanInput.dispatchEvent({ type: 'change', target: scanInput });
    await flushAsync();

    const modal = modalTracker.current;
    expect(modal).toBeTruthy();
    modal.el.querySelector('.pfs-grams').value = '50';
    const saveBtn = modal.el.querySelector('#pfs-save');
    batchControl.pendingGate = new Promise(r => { batchControl.releaseGate = r; });
    batchControl.shouldFail = true;

    const p1 = saveBtn.click();
    const p2 = saveBtn.click();
    expect(saveBtn.disabled).toBe(true);

    batchControl.releaseGate();
    await p1;
    await p2;
    await flushAsync();

    expect(batchControl.commitCalls).toBe(1);
    expect(modalTracker.closeCalls).toBe(0);
    expect(modal.el.querySelector('.pfs-chk').checked).toBe(true);
    expect(modal.el.querySelector('.pfs-grams').value).toBe('50');
    expect(saveBtn.disabled).toBe(false);
    expect(toastCalls.some(t => t.tone === 'err')).toBe(true);

    resetBatchTracker();
    await saveBtn.click();
    await flushAsync();
    expect(batchControl.commitCalls).toBe(1);
    expect(modalTracker.closeCalls).toBe(1);
  });

  it('invalidates the pet-food scan modal before Account B can save or fill from Account A', async () => {
    const root = doc.createElement('section');
    doc.body.appendChild(root);
    const modal = await openPetFoodScanModalForTest(root);
    const saveBtn = modal.el.querySelector('#pfs-save');
    const fillBtn = modal.el.querySelector('#pfs-fill');

    state.uid = 'user-B';
    bumpAuthEpoch();
    resetCoreState();
    state.petProfiles = [{ id: 'pet-B', name: 'Milo' }];
    runAccountResetHooks();
    mountCare(root);
    root.querySelector('#pet-food-name').value = 'Account B draft';

    await saveBtn.click();
    await fillBtn.click();

    expect(modal.el.isConnected).toBe(false);
    expect(root.querySelector('#pet-food-name').value).toBe('Account B draft');
    expect(batchControl.commitCalls).toBe(0);
    expect(batchControl.setCalls).toHaveLength(0);
  });

  it('does not allow a pet-food scan modal opened by Account A to save after logout', async () => {
    const root = doc.createElement('section');
    doc.body.appendChild(root);
    const modal = await openPetFoodScanModalForTest(root);
    const saveBtn = modal.el.querySelector('#pfs-save');

    state.uid = null;
    bumpAuthEpoch();
    resetCoreState();
    runAccountResetHooks();
    await saveBtn.click();

    expect(modal.el.isConnected).toBe(false);
    expect(batchControl.commitCalls).toBe(0);
    expect(batchControl.setCalls).toHaveLength(0);
  });

  it('prevents a stale pet-food modal from filling Preview state after Account A transitions', async () => {
    const root = doc.createElement('section');
    doc.body.appendChild(root);
    const modal = await openPetFoodScanModalForTest(root);
    const fillBtn = modal.el.querySelector('#pfs-fill');
    const saveBtn = modal.el.querySelector('#pfs-save');

    enterPreviewMode();
    runAccountResetHooks();
    mountCare(root);
    root.querySelector('#pet-food-name').value = 'Preview draft';

    await fillBtn.click();
    await saveBtn.click();

    expect(root.querySelector('#pet-food-name').value).toBe('Preview draft');
    expect(modal.el.isConnected).toBe(false);
    expect(batchControl.commitCalls).toBe(0);
    expect(batchControl.setCalls).toHaveLength(0);
  });

  it('keeps current-session pet-food scan fill behavior and ignores scan results from a stale session', async () => {
    const root = doc.createElement('section');
    doc.body.appendChild(root);
    const modal = await openPetFoodScanModalForTest(root);
    const firstRow = modal.el.querySelector('[data-pfs-row]');
    firstRow.querySelector('.pfs-name').value = 'สูตรปลา';
    firstRow.querySelector('.pfs-grams').value = '55';
    await modal.el.querySelector('#pfs-fill').click();

    expect(root.querySelector('#pet-food-name').value).toBe('สูตรปลา');
    expect(root.querySelector('#pet-food-grams').value).toBe('55');
    expect(modal.el.isConnected).toBe(false);

    let resolveScan;
    const pendingScan = new Promise(resolve => { resolveScan = resolve; });
    nutritionMocks.runImageBatch.mockReturnValueOnce(pendingScan);
    const scanInput = root.querySelector('#pet-food-scan');
    scanInput.files = [{ name: 'late.jpg' }];
    const scanEvent = scanInput.dispatchEvent({ type: 'change', target: scanInput });

    state.uid = 'user-B';
    bumpAuthEpoch();
    resetCoreState();
    state.petProfiles = [{ id: 'pet-B', name: 'Milo' }];
    runAccountResetHooks();
    mountCare(root);
    resolveScan({
      results: [{ fileName: 'late.jpg', data: { name: 'stale result' } }],
      errors: []
    });
    await scanEvent;
    await flushAsync();

    expect(modalTracker.current).toBe(modal);
    expect(modalTracker.closeCalls).toBe(1);
  });

  it('does not let an Account A pet-food save completion update Account B UI or state', async () => {
    const root = doc.createElement('section');
    doc.body.appendChild(root);
    const modal = await openPetFoodScanModalForTest(root);
    modal.el.querySelector('.pfs-grams').value = '50';
    batchControl.pendingGate = new Promise(resolve => { batchControl.releaseGate = resolve; });
    const saveBtn = modal.el.querySelector('#pfs-save');
    const save = saveBtn.click();
    expect(saveBtn.disabled).toBe(true);
    await flushAsync();
    expect(batchControl.commitCalls).toBe(1);

    state.uid = 'user-B';
    bumpAuthEpoch();
    resetCoreState();
    const accountBFoods = [{ id: 'food-B', petId: 'pet-B', name: 'อาหาร B', date: '2026-12-07', grams: 20 }];
    state.petProfiles = [{ id: 'pet-B', name: 'Milo' }];
    state.petFoods = accountBFoods;
    runAccountResetHooks();
    mountCare(root);
    const status = root.querySelector('#pet-food-scan-status');
    status.innerHTML = 'Account B status';
    batchControl.releaseGate();
    await save;
    await flushAsync();

    expect(state.petFoods).toBe(accountBFoods);
    expect(status.innerHTML).toBe('Account B status');
    expect(modal.el.isConnected).toBe(false);
    expect(batchControl.commitCalls).toBe(1);
    expect(String(batchControl.setCalls[0][0])).toContain('users/user-A/pet_food_records/');
    expect(toastCalls.some(t => t.msg.includes('บันทึกอาหารน้อง'))).toBe(false);
  });

  it('Item 2 (4/7 remindLog.js): blocks concurrent bulk apply, retains checked items on failure, and clears after retry', async () => {
    state.uid = 'user-1';
    state.replacements = [
      { id: 'rep-1', name: 'ฟิลเตอร์น้ำ', nextDate: '2026-12-20', remindDays: 7 },
      { id: 'rep-2', name: 'ไส้กรองอากาศ', nextDate: '2026-12-22', remindDays: 7 }
    ];
    bumpAuthEpoch();
    const root = doc.createElement('section');
    doc.body.appendChild(root);
    mountRemind(root);

    const chk1 = root.querySelector('[data-rm-sel="replacement_records:rep-1"]');
    chk1.checked = true;
    await chk1.dispatchEvent({ type: 'change', target: chk1 });
    await flushAsync();

    const applyBtn = root.querySelector('#rm-bulk-apply');
    expect(applyBtn.disabled).toBe(false);

    batchControl.pendingGate = new Promise(r => { batchControl.releaseGate = r; });
    batchControl.shouldFail = true;
    const p1 = applyBtn.click();
    const p2 = applyBtn.click();
    expect(applyBtn.disabled).toBe(true);

    batchControl.releaseGate();
    await p1;
    await p2;
    await flushAsync();

    expect(batchControl.commitCalls).toBe(1);
    expect(root.querySelector('[data-rm-sel="replacement_records:rep-1"]').checked).toBe(true);
    expect(applyBtn.disabled).toBe(false);
    expect(toastCalls.some(t => t.tone === 'err')).toBe(true);

    resetBatchTracker();
    await applyBtn.click();
    await flushAsync();
    expect(batchControl.commitCalls).toBe(1);
    expect(root.querySelector('[data-rm-sel="replacement_records:rep-1"]').checked).toBe(false);
  });

  it('Item 2 (5/7 reminders.js): blocks concurrent #nt-bulk-apply clicks, retains selections on failure, and clears after retry', async () => {
    state.uid = 'user-1';
    state.replacements = [
      { id: 'rep-1', name: 'ฟิลเตอร์น้ำ', nextDate: '2026-12-20', remindDays: 7 }
    ];
    bumpAuthEpoch();
    const root = doc.createElement('section');
    doc.body.appendChild(root);
    mountReminders(root);

    const chk = root.querySelector('[data-nt-sel="replacement_records:rep-1"]');
    chk.checked = true;
    await chk.dispatchEvent({ type: 'change', target: chk });
    await flushAsync();

    const bulkBtn = root.querySelector('#nt-bulk-apply');
    expect(bulkBtn.disabled).toBe(false);

    batchControl.pendingGate = new Promise(r => { batchControl.releaseGate = r; });
    batchControl.shouldFail = true;
    const p1 = bulkBtn.click();
    const p2 = bulkBtn.click();
    expect(bulkBtn.disabled).toBe(true);

    batchControl.releaseGate();
    await p1;
    await p2;
    await flushAsync();

    expect(batchControl.commitCalls).toBe(1);
    expect(root.querySelector('[data-nt-sel="replacement_records:rep-1"]').checked).toBe(true);
    expect(root.querySelector('#nt-bulk-apply').disabled).toBe(false);
    expect(toastCalls.some(t => t.tone === 'err')).toBe(true);

    resetBatchTracker();
    await root.querySelector('#nt-bulk-apply').click();
    await flushAsync();
    expect(batchControl.commitCalls).toBe(1);
    expect(root.querySelector('[data-nt-sel="replacement_records:rep-1"]').checked).toBe(false);
  });

  it('Item 2 (6/7 food.js): locks #f-bulk-move concurrent clicks, keeps selectedFoodIds on failure, and clears on retry', async () => {
    state.uid = 'user-1';
    bumpAuthEpoch();
    foodServiceMocks.watchFoodRecords.mockImplementation((_uid, _date, onData) => {
      onData([
        { id: 'f-1', date: '2026-12-07', mealId: 'breakfast', meal: 'มื้อเช้า', name: 'ข้าวต้ม', calories: 250 },
        { id: 'f-2', date: '2026-12-07', mealId: 'breakfast', meal: 'มื้อเช้า', name: 'กาแฟดำ', calories: 15 }
      ]);
      return () => {};
    });

    const root = doc.createElement('section');
    doc.body.appendChild(root);
    mountFood(root);
    watchDay();
    await flushAsync();

    const selAll = root.querySelector('#f-sel-all');
    selAll.checked = true;
    await selAll.dispatchEvent({ type: 'change', target: selAll });
    await flushAsync();

    const moveBtn = root.querySelector('#f-bulk-move');
    expect(moveBtn.disabled).toBe(false);
    expect(root.querySelector('#f-sel-count').textContent).toBe('2');

    globalThis.navigator.onLine = false;
    batchControl.pendingGate = new Promise(r => { batchControl.releaseGate = r; });
    batchControl.shouldFail = true;
    const p1 = moveBtn.click();
    const p2 = moveBtn.click();
    expect(moveBtn.disabled).toBe(true);

    batchControl.releaseGate();
    await p1;
    await p2;
    await flushAsync();

    expect(batchControl.commitCalls).toBe(1);
    expect(root.querySelector('#f-sel-count').textContent).toBe('2');
    expect(moveBtn.disabled).toBe(false);
    expect(toastCalls.some(t => t.tone === 'err')).toBe(true);

    globalThis.navigator.onLine = true;
    resetBatchTracker();
    await moveBtn.click();
    await flushAsync();
    expect(batchControl.commitCalls).toBe(1);
    expect(root.querySelector('#f-sel-count').textContent).toBe('0');
  });

  it('Item 2 (7/7 lab.js): locks #lbb-save in batch modal, retains typed values & checks on failure, and closes on retry', async () => {
    state.uid = 'user-1';
    bumpAuthEpoch();
    const root = doc.createElement('section');
    doc.body.appendChild(root);
    mountLab(root);

    const panelBtn = root.querySelector('[data-lab-panel]');
    await panelBtn.click();
    await flushAsync();

    const modal = modalTracker.current;
    expect(modal).toBeTruthy();
    const valInput = modal.el.querySelector('[data-lbb-row] [data-f="value"]');
    valInput.value = '22.5';

    const saveBtn = modal.el.querySelector('#lbb-save');
    batchControl.pendingGate = new Promise(r => { batchControl.releaseGate = r; });
    batchControl.shouldFail = true;

    const p1 = saveBtn.click();
    const p2 = saveBtn.click();
    expect(saveBtn.disabled).toBe(true);

    batchControl.releaseGate();
    await p1;
    await p2;
    await flushAsync();

    expect(batchControl.commitCalls).toBe(1);
    expect(modalTracker.closeCalls).toBe(0);
    expect(modal.el.querySelector('[data-lbb-row] [data-f="value"]').value).toBe('22.5');
    expect(modal.el.querySelector('.lbb-check').checked).toBe(true);
    expect(saveBtn.disabled).toBe(false);
    expect(toastCalls.some(t => t.tone === 'err')).toBe(true);

    resetBatchTracker();
    await saveBtn.click();
    await flushAsync();
    expect(batchControl.commitCalls).toBe(1);
    expect(modalTracker.closeCalls).toBe(1);
  });

  it('blocks an Inventory delete confirmation started by Account A after switching to Account B', async () => {
    state.uid = 'user-A';
    state.trackedProducts = [{ id: 'inventory-A', name: 'A item', category: 'อื่น ๆ', quantity: 1, unit: 'ชิ้น', lowAt: 0 }];
    bumpAuthEpoch();
    const root = doc.createElement('section');
    doc.body.appendChild(root);
    mountInventory(root);

    let resolveConfirmation;
    confirmDialog.mockImplementationOnce(() => new Promise(resolve => { resolveConfirmation = resolve; }));
    const deleteButton = root.querySelector('[data-delete-product="inventory-A"]');
    const pendingClick = deleteButton.click();
    await flushAsync();

    expect(resolveConfirmation).toBeTypeOf('function');
    state.uid = 'user-B';
    bumpAuthEpoch();
    runAccountResetHooks();
    resolveConfirmation(true);
    await pendingClick;

    expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();
  });

  it('blocks a Lab delete confirmation started by Account A after switching to Account B', async () => {
    state.uid = 'user-A';
    state.labs = [{ id: 'lab-A', date: '2026-12-01', name: 'Glucose', value: 90, unit: 'mg/dL', refLow: 70, refHigh: 100, note: '' }];
    bumpAuthEpoch();
    const root = doc.createElement('section');
    doc.body.appendChild(root);
    mountLab(root);

    let resolveConfirmation;
    confirmDialog.mockImplementationOnce(() => new Promise(resolve => { resolveConfirmation = resolve; }));
    const deleteButton = root.querySelector('#lb-list [data-del="lab-A"]');
    const pendingClick = deleteButton.click();
    await flushAsync();

    expect(resolveConfirmation).toBeTypeOf('function');
    state.uid = 'user-B';
    bumpAuthEpoch();
    runAccountResetHooks();
    resolveConfirmation(true);
    await pendingClick;

    expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();
  });


  it('blocks a Body delete confirmation started by Account A after switching to Account B', async () => {
    state.uid = 'user-A';
    state.body = [{ id: 'body-A', date: '2026-12-01', weight: 47.4, waist: 25, hip: 35.5 }];
    bumpAuthEpoch();
    const root = doc.createElement('section');
    doc.body.appendChild(root);
    mountBody(root);

    let resolveConfirmation;
    confirmDialog.mockImplementationOnce(() => new Promise(resolve => { resolveConfirmation = resolve; }));
    const deleteButton = root.querySelector('#b-history-wrap [data-del="body-A"]');
    const pendingClick = deleteButton.click();
    await flushAsync();

    expect(resolveConfirmation).toBeTypeOf('function');
    state.uid = 'user-B';
    bumpAuthEpoch();
    runAccountResetHooks();
    resolveConfirmation(true);
    await pendingClick;

    expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();
  });


  it('blocks a Reminder Log delete confirmation started by Account A after switching to Account B', async () => {
    state.uid = 'user-A';
    state.replacements = [{ id: 'replacement-A', name: 'Air filter', category: 'เปลี่ยนของ', date: '2026-12-01', nextDate: '2026-12-08', remindDays: 7, done: false }];
    bumpAuthEpoch();
    const root = doc.createElement('section');
    doc.body.appendChild(root);
    mountRemind(root);

    let resolveConfirmation;
    confirmDialog.mockImplementationOnce(() => new Promise(resolve => { resolveConfirmation = resolve; }));
    const deleteButton = root.querySelector('#rm-list [data-del="replacement_records:replacement-A"]');
    const pendingClick = deleteButton.click();
    await flushAsync();

    expect(resolveConfirmation).toBeTypeOf('function');
    state.uid = 'user-B';
    bumpAuthEpoch();
    runAccountResetHooks();
    resolveConfirmation(true);
    await pendingClick;

    expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();
  });

  it('closes batch inventory modal cleanly and suppresses stale error toast when Account A switches to Account B mid-save', async () => {
    state.uid = 'user-A';
    state.trackedProducts = [];
    bumpAuthEpoch();
    const root = doc.createElement('section');
    doc.body.appendChild(root);
    mountInventory(root);

    nutritionMocks.estimateStockFromPhotos.mockResolvedValueOnce({
      results: [{ fileName: 'soap.jpg', name: 'สบู่อาบน้ำ', remainingQuantity: 2, totalQuantity: 2, unit: 'ขวด' }],
      errors: []
    });
    const photoInput = root.querySelector('#inv-photo');
    photoInput.files = [{ name: 'soap.jpg' }];
    await photoInput.dispatchEvent({ type: 'change', target: photoInput });
    await flushAsync();

    const modal = modalTracker.current;
    expect(modal).toBeTruthy();
    const saveBtn = modal.el.querySelector('#bi-save');

    let rejectGate;
    batchControl.shouldFail = true;
    batchControl.pendingGate = new Promise((_resolve, reject) => {
      rejectGate = reject;
    });
    const pendingSave = saveBtn.click();
    await flushAsync();

    // Simulate auth switch from user-A to user-B while createMany is still in flight
    state.uid = 'user-B';
    bumpAuthEpoch();
    runAccountResetHooks();
    toastCalls.length = 0;

    rejectGate(new Error('network error after sign-out'));
    await pendingSave.catch(() => {});
    await flushAsync();

    expect(modal.close).toHaveBeenCalled();
    expect(toastCalls).toEqual([]);
  });

  it('guards Inventory blacklist save against stale session transitions', async () => {
    state.uid = 'user-A';
    bumpAuthEpoch();
    const root = doc.createElement('section');
    doc.body.appendChild(root);
    mountInventory(root);

    const blInput = root.querySelector('#inv-blacklist');
    blInput.value = 'paraben';
    state.uid = 'user-B';
    bumpAuthEpoch();
    await root.querySelector('#inv-blacklist-save').click();
    await flushAsync();

    // Verify stale epoch suppresses toast when user switches mid-call
    firestoreMocks.setDoc.mockClear();
    const activeUid = 'user-B';
    let finishReplace;
    firestoreMocks.setDoc.mockImplementationOnce(() => new Promise(resolve => { finishReplace = resolve; }));
    const pending = root.querySelector('#inv-blacklist-save').click();
    await flushAsync();
    expect(state.uid).toBe(activeUid);
    state.uid = 'user-C';
    bumpAuthEpoch();
    toastCalls.length = 0;
    finishReplace();
    await pending;
    await flushAsync();
    expect(toastCalls).toEqual([]);
  });

  it('points Hiwpinto first-time setup guidance to docs/SETUP.md', () => {
    openHiwpintoSync();
    const modal = modalTracker.current;
    expect(modal.el.innerHTML).toContain('docs/SETUP.md');
    expect(modal.el.innerHTML).not.toMatch(/ใน\s+SETUP\.md/);
  });

});
