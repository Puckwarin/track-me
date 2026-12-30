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

  get options() { return this.querySelectorAll('option'); }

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

  get innerHTML() { return this._rawHtml ?? this.textContent; }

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
    if (key.startsWith('data-')) this.dataset[toCamelCase(key.slice(5))] = val;
  }

  getAttribute(k) {
    const key = String(k).toLowerCase();
    return Object.hasOwn(this.attrs, key) ? this.attrs[key] : null;
  }

  hasAttribute(k) { return Object.hasOwn(this.attrs, String(k).toLowerCase()); }

  removeAttribute(k) {
    const key = String(k).toLowerCase();
    delete this.attrs[key];
    if (key === 'class') this.className = '';
    if (key === 'value') this._value = '';
    if (key === 'checked') this._checked = false;
    if (key === 'disabled') this._disabled = false;
    if (key === 'selected') this._selected = false;
    if (key === 'open') this._open = false;
    if (key.startsWith('data-')) delete this.dataset[toCamelCase(key.slice(5))];
  }

  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    propagateConnected(child, this.isConnected);
    return child;
  }

  remove() {
    if (this.parentNode) {
      this.parentNode.children = this.parentNode.children.filter(c => c !== this);
      this.parentNode = null;
    }
    propagateConnected(this, false);
  }

  focus() {}
  scrollIntoView() {}
  scrollTo() {}
  getBoundingClientRect() { return { left: 0, right: 100, top: 0, bottom: 40, width: 100, height: 40 }; }

  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }

  removeEventListener(type, fn) {
    if (!this.listeners.has(type)) return;
    this.listeners.set(type, this.listeners.get(type).filter(f => f !== fn));
  }

  async dispatchEvent(event) {
    const evt = {
      type: event.type,
      target: event.target || this,
      currentTarget: this,
      key: event.key || '',
      pointerId: event.pointerId ?? 1,
      clientX: event.clientX ?? 0,
      clientY: event.clientY ?? 0,
      defaultPrevented: false,
      propagationStopped: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() { this.propagationStopped = true; }
    };
    let cur = this;
    while (cur) {
      evt.currentTarget = cur;
      const propHandler = cur[`on${evt.type}`];
      if (typeof propHandler === 'function') {
        await propHandler.call(cur, evt);
      }
      const fns = cur.listeners.get(evt.type) || [];
      for (const fn of [...fns]) {
        await fn.call(cur, evt);
      }
      if (evt.propagationStopped) break;
      cur = cur.parentNode;
    }
    return !evt.defaultPrevented;
  }

  click() {
    if (this.disabled) return Promise.resolve();
    return this.dispatchEvent({ type: 'click', target: this });
  }

  closest(selector) {
    const parts = selector.split(',').map(s => s.trim()).filter(Boolean);
    let cur = this;
    while (cur) {
      if (parts.some(p => matchSimpleSelector(cur, p))) return cur;
      cur = cur.parentNode;
    }
    return null;
  }

  querySelectorAll(selector) {
    const parts = selector.split(',').map(s => s.trim()).filter(Boolean);
    const out = [];
    const walk = node => {
      for (const child of node.children) {
        if (parts.some(p => matchDescendantSelector(child, p))) out.push(child);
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
    while (cur && !matchSimpleSelector(cur, tokens[i])) cur = cur.parentNode;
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
      if (txt && stack[stack.length - 1].children.length === 0) stack[stack.length - 1]._text += txt;
      break;
    }
    if (lt > idx) {
      const txt = decodeHtmlEntities(html.slice(idx, lt));
      const parent = stack[stack.length - 1];
      if (txt && parent.children.length === 0) parent._text += txt;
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
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    stack[stack.length - 1].appendChild(el);
    if (!selfClosing && !VOID_TAGS.has(tagName)) stack.push(el);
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
  firestoreMocks,
  authState,
  toastCalls,
  modalTracker,
  foodServiceMocks
} = vi.hoisted(() => {
  const firestoreMocks = {
    collection: vi.fn((_db, ...segments) => segments.join('/')),
    doc: vi.fn((...args) => args.length === 1 ? { id: 'doc-1', path: args[0] } : args.join('/')),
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
      set: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      commit: vi.fn(async () => {})
    }))
  };

  return {
    firestoreMocks,
    authState: { currentUser: null },
    toastCalls: [],
    modalTracker: { current: null, closeCalls: 0 },
    foodServiceMocks: {
      watchFoodRecords: vi.fn(),
      addFoodRecord: vi.fn(async () => ({ id: 'food-rec-1' })),
      updateFoodRecord: vi.fn(async () => {}),
      deleteFoodRecord: vi.fn(async () => {}),
      addCustomFood: vi.fn(async () => ({ id: 'custom-food-1' })),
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
vi.mock('./repositories/recordRepository.js', () => ({
  createRecordRepository: () => ({
    create: (uid, collectionName, record) => firestoreMocks.setDoc(`users/${uid}/${collectionName}/${record.id}`, record),
    replace: (uid, collectionName, record) => firestoreMocks.setDoc(`users/${uid}/${collectionName}/${record.id}`, record),
    upsert: (uid, collectionName, id, patch) => firestoreMocks.setDoc(`users/${uid}/${collectionName}/${id}`, patch, { merge: true }),
    update: (uid, collectionName, id, patch) => firestoreMocks.updateDoc(`users/${uid}/${collectionName}/${id}`, patch),
    delete: (uid, collectionName, id) => firestoreMocks.deleteDoc(`users/${uid}/${collectionName}/${id}`)
  })
}));
vi.mock('./repositories/firestoreRecordStore.js', () => ({ firestoreRecordStore: {} }));
vi.mock('./sync.js', async importOriginal => {
  const actual = await importOriginal();
  return {
    ...actual,
    watch: vi.fn(),
    stopAll: vi.fn()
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
import { exitPreviewMode } from './auth.js';
import { mountExpense } from './expense.js';
import { mountCare } from './care.js';
import { mountInventory } from './inventory.js';
import { mountLab } from './lab.js';
import { mountReminders } from './reminders.js';
import { mountRemind } from './remindLog.js';
import { mountSymptoms } from './symptoms.js';
import { mountWorkout } from './workout.js';
import { mountBody } from './body.js';
import { mountFood } from './food.js';
import { openFoodEditor } from './foodEditor.js';
import { localDateStr } from './util.js';

function flushAsync(ticks = 6) {
  return Array.from({ length: ticks }).reduce(p => p.then(() => Promise.resolve()), Promise.resolve());
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('Phase 2 F-08 Write Reliability, Submit Locks, Rollback & Epoch Isolation', () => {
  let doc;

  beforeEach(() => {
    vi.clearAllMocks();
    toastCalls.length = 0;
    modalTracker.current = null;
    modalTracker.closeCalls = 0;
    doc = createFakeDocument();
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', {
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => {},
      scrollTo: () => {}
    });
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('requestAnimationFrame', () => 0);
    vi.stubGlobal('localStorage', createMemoryStorage());
    vi.stubGlobal('sessionStorage', createMemoryStorage());
    authState.currentUser = null;
    exitPreviewMode();
    resetCoreState();
    runAccountResetHooks();
    state.uid = 'user-p2';
    authState.currentUser = { uid: 'user-p2' };
    bumpAuthEpoch();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('expense.js: prevents duplicate manual save, keeps form on failure with no false ok toast, and clears only on retry success', async () => {
    const root = doc.createElement('section');
    doc.body.appendChild(root);
    mountExpense(root);

    root.querySelector('#ex-amount').value = '185';
    root.querySelector('#ex-merchant').value = 'Cafe Amazon';
    const saveBtn = root.querySelector('#ex-save');

    const gate = deferred();
    firestoreMocks.setDoc.mockImplementationOnce(() => gate.promise);

    const p1 = saveBtn.click();
    const p2 = saveBtn.click();
    expect(saveBtn.disabled).toBe(true);
    expect(firestoreMocks.setDoc).toHaveBeenCalledTimes(1);

    gate.reject(new Error('network error'));
    await p1;
    await p2;
    await flushAsync();

    expect(saveBtn.disabled).toBe(false);
    expect(root.querySelector('#ex-amount').value).toBe('185');
    expect(root.querySelector('#ex-merchant').value).toBe('Cafe Amazon');
    expect(toastCalls.some(t => t.tone === 'ok')).toBe(false);
    expect(toastCalls.some(t => t.tone === 'err')).toBe(true);

    toastCalls.length = 0;
    firestoreMocks.setDoc.mockResolvedValueOnce();
    await saveBtn.click();
    await flushAsync();

    expect(root.querySelector('#ex-amount').value).toBe('');
    expect(toastCalls.some(t => t.tone === 'ok')).toBe(true);
  });

  it('care.js: retains pet symptom form on failure and awaits repository create before clearing/toasting', async () => {
    state.petProfiles = [{ id: 'pet-1', name: 'Mochi', species: 'cat' }];
    const root = doc.createElement('section');
    doc.body.appendChild(root);
    mountCare(root);

    root.querySelector('#pet-sx-note').value = 'ไอแห้งช่วงเช้า';
    const btn = root.querySelector('#pet-sx-save');

    const gate = deferred();
    firestoreMocks.setDoc.mockImplementationOnce(() => gate.promise);

    const p1 = btn.click();
    const p2 = btn.click();
    expect(btn.disabled).toBe(true);
    expect(firestoreMocks.setDoc).toHaveBeenCalledTimes(1);

    gate.reject(new Error('offline fail'));
    await p1;
    await p2;
    await flushAsync();

    expect(btn.disabled).toBe(false);
    expect(root.querySelector('#pet-sx-note').value).toBe('ไอแห้งช่วงเช้า');
    expect(toastCalls.some(t => t.tone === 'ok')).toBe(false);
    expect(toastCalls.some(t => t.tone === 'err')).toBe(true);

    toastCalls.length = 0;
    firestoreMocks.addDoc.mockResolvedValueOnce({ id: 'sx-1' });
    await btn.click();
    await flushAsync();

    expect(root.querySelector('#pet-sx-note').value).toBe('');
    expect(toastCalls.some(t => t.tone === 'ok')).toBe(true);
  });

  it('inventory.js: locks duplicate saveProduct clicks, retains form + rolls back step qty on failure, and succeeds on retry', async () => {
    state.trackedProducts = [{
      id: 'prod-1',
      name: 'Cat Litter',
      quantity: 3,
      unit: 'ถุง',
      category: 'ความงาม/ดูแลผิว',
      createdAt: new Date('2026-11-01')
    }];
    const root = doc.createElement('section');
    doc.body.appendChild(root);
    mountInventory(root);

    // 1) stepProduct rollback & no false ok toast on error
    const plusBtn = root.querySelector('[data-step-product="prod-1"][data-delta="1"]');
    expect(plusBtn).toBeTruthy();

    const stepGate = deferred();
    firestoreMocks.updateDoc.mockImplementationOnce(() => stepGate.promise);
    const stepP = plusBtn.dispatchEvent({ type: 'click', target: plusBtn });
    stepGate.reject(new Error('qty save failed'));
    await stepP;
    await flushAsync();

    expect(toastCalls.some(t => t.tone === 'ok')).toBe(false);
    expect(toastCalls.some(t => t.tone === 'err')).toBe(true);

    // 2) saveProduct duplicate click lock + retain inputs on failure + clear on retry
    toastCalls.length = 0;
    root.querySelector('#inv-name').value = 'Sunscreen SPF50';
    root.querySelector('#inv-qty').value = '2';
    const saveBtn = root.querySelector('#inv-save');
    const saveGate = deferred();
    firestoreMocks.setDoc.mockImplementationOnce(() => saveGate.promise);

    const p1 = saveBtn.click();
    const p2 = saveBtn.click();
    expect(saveBtn.disabled).toBe(true);
    expect(firestoreMocks.setDoc).toHaveBeenCalledTimes(1);

    saveGate.reject(new Error('inv add failed'));
    await p1;
    await p2;
    await flushAsync();

    expect(saveBtn.disabled).toBe(false);
    expect(root.querySelector('#inv-name').value).toBe('Sunscreen SPF50');
    expect(toastCalls.some(t => t.tone === 'ok')).toBe(false);
    expect(toastCalls.some(t => t.tone === 'err')).toBe(true);

    toastCalls.length = 0;
    firestoreMocks.setDoc.mockResolvedValueOnce({ id: 'prod-2' });
    await saveBtn.click();
    await flushAsync();
    expect(root.querySelector('#inv-name').value).toBe('');
    expect(toastCalls.some(t => t.tone === 'ok')).toBe(true);
  });

  it('lab.js: locks duplicate save, retains result values on failure, and clears after retry success', async () => {
    const root = doc.createElement('section');
    doc.body.appendChild(root);
    mountLab(root);

    root.querySelector('#lb-name').value = 'HbA1c';
    root.querySelector('#lb-value').value = '5.4';
    const saveBtn = root.querySelector('#lb-save');

    const gate = deferred();
    firestoreMocks.setDoc.mockImplementationOnce(() => gate.promise);

    const p1 = saveBtn.click();
    const p2 = saveBtn.click();
    expect(saveBtn.disabled).toBe(true);
    expect(firestoreMocks.setDoc).toHaveBeenCalledTimes(1);

    gate.reject(new Error('lab write failed'));
    await p1;
    await p2;
    await flushAsync();

    expect(saveBtn.disabled).toBe(false);
    expect(root.querySelector('#lb-name').value).toBe('HbA1c');
    expect(root.querySelector('#lb-value').value).toBe('5.4');
    expect(toastCalls.some(t => t.tone === 'ok')).toBe(false);
    expect(toastCalls.some(t => t.tone === 'err')).toBe(true);

    toastCalls.length = 0;
    firestoreMocks.setDoc.mockResolvedValueOnce({ id: 'lab-1' });
    await saveBtn.click();
    await flushAsync();

    expect(root.querySelector('#lb-name').value).toBe('');
    expect(root.querySelector('#lb-value').value).toBe('');
    expect(toastCalls.some(t => t.tone === 'ok')).toBe(true);
  });

  it('reminders.js: prevents false ok toast on complete failure and locks duplicate complete click', async () => {
    const today = localDateStr();
    state.replacements = [{
      id: 'rem-1',
      name: 'ตรวจแอร์',
      nextDate: today,
      date: today,
      intervalDays: 90,
      remindDays: 0,
      repeat: true,
      done: false
    }];
    const root = doc.createElement('section');
    doc.body.appendChild(root);
    mountReminders(root);

    const completeBtn = root.querySelector('[data-nt-complete="replacement_records:rem-1"]');
    expect(completeBtn).toBeTruthy();

    const gate = deferred();
    firestoreMocks.updateDoc.mockImplementationOnce(() => gate.promise);

    const p1 = completeBtn.dispatchEvent({ type: 'click', target: completeBtn });
    const p2 = completeBtn.dispatchEvent({ type: 'click', target: completeBtn });
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);

    gate.reject(new Error('update failed'));
    await p1;
    await p2;
    await flushAsync();

    expect(toastCalls.some(t => t.tone === 'ok')).toBe(false);
    expect(toastCalls.some(t => t.tone === 'err')).toBe(true);

    toastCalls.length = 0;
    firestoreMocks.updateDoc.mockResolvedValueOnce();
    const retryBtn = root.querySelector('[data-nt-complete="replacement_records:rem-1"]');
    await retryBtn.dispatchEvent({ type: 'click', target: retryBtn });
    await flushAsync();
    expect(toastCalls.some(t => t.tone === 'ok')).toBe(true);
  });

  it('remindLog.js: rolls back [data-rm-remind] selection on failure and cleans up only on retry success', async () => {
    const today = localDateStr();
    state.replacements = [{
      id: 'rem-2',
      name: 'เปลี่ยนไส้กรอง',
      nextDate: today,
      date: today,
      intervalDays: 90,
      remindDays: 0,
      repeat: true,
      done: false
    }];
    const root = doc.createElement('section');
    doc.body.appendChild(root);
    mountRemind(root);

    const sel = root.querySelector('[data-rm-remind="replacement_records:rem-2"]');
    expect(sel).toBeTruthy();
    sel.value = '7';

    const gate = deferred();
    firestoreMocks.updateDoc.mockImplementationOnce(() => gate.promise);

    const changePromise = sel.dispatchEvent({ type: 'change', target: sel });
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);

    gate.reject(new Error('snooze error'));
    await changePromise;
    await flushAsync();

    expect(sel.value).toBe('0');
    expect(toastCalls.some(t => t.tone === 'ok')).toBe(false);
    expect(toastCalls.some(t => t.tone === 'err')).toBe(true);
  });

  it('symptoms.js: locks duplicate save, retains symptom text on failure, and suppresses stale epoch toast', async () => {
    const root = doc.createElement('section');
    doc.body.appendChild(root);
    mountSymptoms(root);

    root.querySelector('#s-note').value = 'ปวดหลังล่าง';
    const saveBtn = root.querySelector('#s-save');

    const gate = deferred();
    firestoreMocks.setDoc.mockImplementationOnce(() => gate.promise);

    const p1 = saveBtn.click();
    const p2 = saveBtn.click();
    expect(saveBtn.disabled).toBe(true);
    expect(firestoreMocks.setDoc).toHaveBeenCalledTimes(1);

    gate.reject(new Error('symptom write failed'));
    await p1;
    await p2;
    await flushAsync();

    expect(saveBtn.disabled).toBe(false);
    expect(root.querySelector('#s-note').value).toBe('ปวดหลังล่าง');
    expect(toastCalls.some(t => t.tone === 'ok')).toBe(false);
    expect(toastCalls.some(t => t.tone === 'err')).toBe(true);

    // Epoch switch mid-flight suppresses stale UI clear/toast
    toastCalls.length = 0;
    const gateEpoch = deferred();
    firestoreMocks.setDoc.mockImplementationOnce(() => gateEpoch.promise);
    const p3 = saveBtn.click();
    state.uid = 'other-user';
    bumpAuthEpoch();
    gateEpoch.resolve();
    await p3;
    await flushAsync();

    expect(toastCalls.some(t => t.tone === 'ok')).toBe(false);
  });

  it('workout.js: prevents duplicate save & false ok toast, retains form on failure, and clears after retry success', async () => {
    const root = doc.createElement('section');
    doc.body.appendChild(root);
    mountWorkout(root);

    root.querySelector('#w-date').value = localDateStr();
    root.querySelector('#w-dur').value = '35';
    root.querySelector('#w-title').value = 'Morning Walk';
    const saveBtn = root.querySelector('#w-save');

    const gate = deferred();
    firestoreMocks.setDoc.mockImplementationOnce(() => gate.promise);

    const p1 = saveBtn.click();
    const p2 = saveBtn.click();
    expect(saveBtn.disabled).toBe(true);
    expect(firestoreMocks.setDoc).toHaveBeenCalledTimes(1);

    gate.reject(new Error('workout fail'));
    await p1;
    await p2;
    await flushAsync();

    expect(saveBtn.disabled).toBe(false);
    expect(root.querySelector('#w-title').value).toBe('Morning Walk');
    expect(root.querySelector('#w-dur').value).toBe('35');
    expect(toastCalls.some(t => t.tone === 'ok')).toBe(false);
    expect(toastCalls.some(t => t.tone === 'err')).toBe(true);

    toastCalls.length = 0;
    firestoreMocks.setDoc.mockResolvedValueOnce({ id: 'w-new' });
    await saveBtn.click();
    await flushAsync();

    expect(root.querySelector('#w-title').value).toBe('');
    expect(toastCalls.some(t => t.tone === 'ok')).toBe(true);
  });

  it('body.js: awaits both measurement and sleep/steps deletes, locks duplicate clicks, and reports failure/retry correctly', async () => {
    const today = localDateStr();
    state.body = [{
      id: 'body-1',
      date: today,
      weight: 47.2,
      waist: 25,
      hip: 35.5,
      sleepHours: 7.5,
      steps: 5000
    }];
    const root = doc.createElement('section');
    doc.body.appendChild(root);
    mountBody(root);

    const measurementBtn = root.querySelector('[data-del="body-1"]');
    const sleepStepsBtn = root.querySelector('[data-ss-del="body-1"]');
    expect(measurementBtn).toBeTruthy();
    expect(sleepStepsBtn).toBeTruthy();

    const measurementGate = deferred();
    firestoreMocks.deleteDoc.mockImplementationOnce(() => measurementGate.promise);
    const m1 = measurementBtn.click();
    const m2 = measurementBtn.click();
    await flushAsync(2);
    expect(measurementBtn.disabled).toBe(true);
    expect(firestoreMocks.deleteDoc).toHaveBeenCalledTimes(1);

    measurementGate.reject(new Error('body delete failed'));
    await m1;
    await m2;
    await flushAsync();
    expect(measurementBtn.disabled).toBe(false);
    expect(toastCalls.some(t => t.tone === 'err')).toBe(true);
    expect(toastCalls.some(t => t.msg === 'ลบข้อมูลน้ำหนักและสัดส่วนแล้ว')).toBe(false);

    toastCalls.length = 0;
    firestoreMocks.deleteDoc.mockResolvedValueOnce();
    await measurementBtn.click();
    await flushAsync();
    expect(toastCalls.some(t => t.msg === 'ลบข้อมูลน้ำหนักและสัดส่วนแล้ว')).toBe(true);

    toastCalls.length = 0;
    const sleepGate = deferred();
    firestoreMocks.deleteDoc.mockImplementationOnce(() => sleepGate.promise);
    const s1 = sleepStepsBtn.click();
    const s2 = sleepStepsBtn.click();
    await flushAsync(2);
    expect(sleepStepsBtn.disabled).toBe(true);
    expect(firestoreMocks.deleteDoc).toHaveBeenCalledTimes(3);

    sleepGate.reject(new Error('sleep delete failed'));
    await s1;
    await s2;
    await flushAsync();
    expect(sleepStepsBtn.disabled).toBe(false);
    expect(toastCalls.some(t => t.tone === 'err')).toBe(true);
    expect(toastCalls.some(t => t.msg === 'ลบข้อมูลการนอน/ก้าวเดินแล้ว')).toBe(false);

    toastCalls.length = 0;
    firestoreMocks.deleteDoc.mockResolvedValueOnce();
    await sleepStepsBtn.click();
    await flushAsync();
    expect(toastCalls.some(t => t.msg === 'ลบข้อมูลการนอน/ก้าวเดินแล้ว')).toBe(true);
  });

  it('food.js + foodEditor.js: keeps foodEditor modal open on failure, locks #e-save, and awaits retry before closing', async () => {
    const root = doc.createElement('section');
    doc.body.appendChild(root);
    mountFood(root);

    const onSaved = vi.fn();
    openFoodEditor({ onSaved });
    const modal = modalTracker.current;
    modal.el.querySelector('#e-name').value = 'อกไก่นึ่ง';
    modal.el.querySelector('#e-unit').value = '100 กรัม';
    modal.el.querySelector('#e-calories').value = '165';

    const saveBtn = modal.el.querySelector('#e-save');
    const gate = deferred();
    foodServiceMocks.addCustomFood.mockImplementationOnce(() => gate.promise);

    const p1 = saveBtn.click();
    const p2 = saveBtn.click();
    expect(saveBtn.disabled).toBe(true);
    expect(foodServiceMocks.addCustomFood).toHaveBeenCalledTimes(1);

    gate.reject(new Error('custom food write fail'));
    await p1;
    await p2;
    await flushAsync();

    expect(saveBtn.disabled).toBe(false);
    expect(modal.close).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
    expect(toastCalls.some(t => t.tone === 'ok')).toBe(false);
    expect(toastCalls.some(t => t.tone === 'err')).toBe(true);

    toastCalls.length = 0;
    foodServiceMocks.addCustomFood.mockResolvedValueOnce({ id: 'cf-1' });
    await saveBtn.click();
    await flushAsync();

    expect(modal.close).toHaveBeenCalledTimes(1);
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(toastCalls.some(t => t.tone === 'ok')).toBe(true);
  });
});
