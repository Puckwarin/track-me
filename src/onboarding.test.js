import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  upsert: vi.fn(),
  testGeminiConnection: vi.fn(),
  getGeminiKey: vi.fn(() => ''),
  setGeminiKey: vi.fn(),
  testGroqConnection: vi.fn(),
  getGroqKey: vi.fn(() => ''),
  setGroqKey: vi.fn(),
  testOpenRouterConnection: vi.fn(),
  getOpenRouterKey: vi.fn(() => ''),
  setOpenRouterKey: vi.fn(),
  enablePushNotifications: vi.fn(),
  refreshProfile: vi.fn(),
  previewMode: false
}));

vi.mock('./repositories/firestoreRecordStore.js', () => ({
  firestoreRecordStore: {
    list: vi.fn(),
    get: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    upsert: (...args) => mocks.upsert(...args)
  }
}));

vi.mock('./nutrition.js', () => ({
  getGeminiKey: (...args) => mocks.getGeminiKey(...args),
  setGeminiKey: (...args) => mocks.setGeminiKey(...args),
  testGeminiConnection: (...args) => mocks.testGeminiConnection(...args),
  getGroqKey: (...args) => mocks.getGroqKey(...args),
  setGroqKey: (...args) => mocks.setGroqKey(...args),
  testGroqConnection: (...args) => mocks.testGroqConnection(...args),
  getOpenRouterKey: (...args) => mocks.getOpenRouterKey(...args),
  setOpenRouterKey: (...args) => mocks.setOpenRouterKey(...args),
  testOpenRouterConnection: (...args) => mocks.testOpenRouterConnection(...args)
}));

vi.mock('./push.js', () => ({
  enablePushNotifications: (...args) => mocks.enablePushNotifications(...args)
}));

vi.mock('./profile.js', () => ({
  ACTIVITY: [
    ['sedentary', 'นั่งทำงานเป็นหลัก'],
    ['light', 'ออกกำลังกายเบา 1–3 วัน/สัปดาห์'],
    ['moderate', 'ออกกำลังกายปานกลาง']
  ],
  GOAL_PRESETS: [
    ['-500', 'ลดน้ำหนัก'],
    ['0', 'คงน้ำหนัก'],
    ['300', 'เพิ่มน้ำหนัก']
  ],
  refreshProfile: (...args) => mocks.refreshProfile(...args)
}));

vi.mock('./preview.js', () => ({
  isPreviewMode: () => mocks.previewMode
}));

const VOID_TAGS = new Set(['input', 'img', 'br', 'hr', 'meta', 'link']);

function decodeHtml(str) {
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
    attrs[match[1].toLowerCase()] = decodeHtml(match[2] ?? match[3] ?? match[4] ?? '');
  }
  return attrs;
}

class FakeElement {
  constructor(tagName = 'div', ownerDocument = null) {
    this.tagName = tagName.toUpperCase();
    this.ownerDocument = ownerDocument;
    this.parentNode = null;
    this.children = [];
    this.attrs = {};
    this.dataset = {};
    this.listeners = new Map();
    this._classes = new Set();
    this._value = '';
    this._disabled = false;
    this._selected = false;
    this._text = '';
    this.isConnected = false;
    this.style = { setProperty: () => {}, removeProperty: () => {} };
    this.classList = {
      add: (...names) => names.forEach(n => n && this._classes.add(n)),
      remove: (...names) => names.forEach(n => this._classes.delete(n)),
      contains: name => this._classes.has(name)
    };
  }

  get id() { return this.attrs.id || ''; }
  set id(val) { this.attrs.id = String(val); }

  get className() { return [...this._classes].join(' '); }
  set className(val) {
    this._classes = new Set(String(val || '').split(/\s+/).filter(Boolean));
  }

  get disabled() { return this._disabled; }
  set disabled(val) { this._disabled = Boolean(val); }

  get selected() { return this._selected; }
  set selected(val) { this._selected = Boolean(val); }

  get value() {
    if (this.tagName === 'SELECT') {
      const opts = this.querySelectorAll('option');
      const sel = opts.find(o => o.selected) || opts[0];
      return sel ? (sel.attrs.value ?? sel.textContent) : this._value;
    }
    return this._value;
  }

  set value(val) {
    const str = String(val ?? '');
    this._value = str;
    if (this.tagName === 'SELECT') {
      this.querySelectorAll('option').forEach(o => {
        const ov = o.attrs.value ?? o.textContent;
        o.selected = ov === str;
      });
    }
  }

  get textContent() {
    if (!this.children.length) return this._text;
    return this._text + this.children.map(c => c.textContent).join('');
  }

  set textContent(val) {
    propagateConnected(this.children, false);
    this.children = [];
    this._text = String(val ?? '');
  }

  get innerHTML() {
    return this._rawHtml ?? this.textContent;
  }

  set innerHTML(html) {
    propagateConnected(this.children, false);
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
    if (key === 'disabled') this._disabled = true;
    if (key === 'selected') this._selected = true;
    if (key.startsWith('data-')) {
      this.dataset[key.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase())] = val;
    }
  }

  getAttribute(k) {
    const key = String(k).toLowerCase();
    return Object.hasOwn(this.attrs, key) ? this.attrs[key] : null;
  }

  hasAttribute(k) {
    return Object.hasOwn(this.attrs, String(k).toLowerCase());
  }

  appendChild(child) {
    child.parentNode = this;
    setSubtreeConnected(child, this.isConnected);
    this.children.push(child);
    return child;
  }

  replaceChildren(...nodes) {
    propagateConnected(this.children, false);
    this.children = [];
    this._text = '';
    for (const node of nodes) this.appendChild(node);
  }

  remove() {
    if (!this.parentNode) return;
    const idx = this.parentNode.children.indexOf(this);
    if (idx >= 0) this.parentNode.children.splice(idx, 1);
    this.parentNode = null;
    setSubtreeConnected(this, false);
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
      preventDefault() {},
      stopPropagation() {},
      ...ev
    };
    const list = [...(this.listeners.get(event.type) || [])];
    for (const fn of list) {
      await fn(event);
    }
  }

  click() {
    return this.dispatchEvent({ type: 'click', target: this });
  }

  focus() {
    if (this.ownerDocument) this.ownerDocument.activeElement = this;
  }

  getClientRects() {
    return this.isConnected ? [{ width: 100, height: 40 }] : [];
  }

  getBoundingClientRect() {
    return { top: 0, left: 0, width: 100, height: 44 };
  }

  querySelectorAll(selector) {
    const out = [];
    const parts = String(selector).split(',').map(s => s.trim()).filter(Boolean);
    const walk = node => {
      for (const child of node.children) {
        if (parts.some(p => matchSimple(child, p))) out.push(child);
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

function setSubtreeConnected(node, connected) {
  node.isConnected = connected;
  for (const child of node.children) setSubtreeConnected(child, connected);
}

function propagateConnected(nodes, connected) {
  for (const node of nodes) {
    node.parentNode = null;
    setSubtreeConnected(node, connected);
  }
}

function matchSimple(el, sel) {
  const token = sel.trim().split(/\s+/).pop().replace(/:not\([^)]+\)/g, '').replace(/:[a-zA-Z-]+/g, '');
  let remaining = token;
  const attrRegex = /\[([^\]=]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/g;
  remaining = remaining.replace(attrRegex, (_, attrName, d1, d2, d3) => {
    const key = attrName.trim().toLowerCase();
    const expected = d1 ?? d2 ?? d3;
    if (expected === undefined ? !el.hasAttribute(key) : el.getAttribute(key) !== expected) {
      return '__FAIL__';
    }
    return '';
  });
  if (remaining.includes('__FAIL__')) return false;
  const tagMatch = remaining.match(/^[a-zA-Z][a-zA-Z0-9-]*/);
  if (tagMatch) {
    if (el.tagName.toLowerCase() !== tagMatch[0].toLowerCase()) return false;
    remaining = remaining.slice(tagMatch[0].length);
  }
  const ids = remaining.match(/#[a-zA-Z0-9_-]+/g) || [];
  for (const idTok of ids) {
    if (el.id !== idTok.slice(1)) return false;
  }
  const classes = remaining.match(/\.[a-zA-Z0-9_-]+/g) || [];
  for (const clsTok of classes) {
    if (!el.classList.contains(clsTok.slice(1))) return false;
  }
  return true;
}

function parseHtmlInto(root, html, ownerDocument) {
  const stack = [root];
  let idx = 0;
  while (idx < html.length) {
    const lt = html.indexOf('<', idx);
    if (lt < 0) {
      const text = decodeHtml(html.slice(idx));
      if (text && !stack[stack.length - 1].children.length) stack[stack.length - 1]._text += text;
      break;
    }
    if (lt > idx) {
      const text = decodeHtml(html.slice(idx, lt));
      const parent = stack[stack.length - 1];
      if (text && !parent.children.length) parent._text += text;
    }
    if (html[lt + 1] === '/') {
      const gt = html.indexOf('>', lt + 2);
      if (gt < 0) break;
      const closeTag = html.slice(lt + 2, gt).trim().toLowerCase();
      while (stack.length > 1) {
        const popped = stack.pop();
        if (popped.tagName.toLowerCase() === closeTag) break;
      }
      idx = gt + 1;
      continue;
    }
    const gt = html.indexOf('>', lt + 1);
    if (gt < 0) break;
    const rawInside = html.slice(lt + 1, gt);
    const selfClosing = rawInside.endsWith('/');
    const cleanInside = selfClosing ? rawInside.slice(0, -1).trim() : rawInside.trim();
    const spaceIdx = cleanInside.search(/\s/);
    const tagName = (spaceIdx < 0 ? cleanInside : cleanInside.slice(0, spaceIdx)).toLowerCase();
    const attrStr = spaceIdx < 0 ? '' : cleanInside.slice(spaceIdx + 1);
    const el = new FakeElement(tagName, ownerDocument);
    const attrs = parseAttributes(attrStr);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    stack[stack.length - 1].appendChild(el);
    if (!selfClosing && !VOID_TAGS.has(tagName)) stack.push(el);
    idx = gt + 1;
  }
}

function createFakeDom() {
  const docListeners = new Map();
  const doc = {
    activeElement: null,
    body: null,
    createElement(tag) {
      return new FakeElement(tag, doc);
    },
    querySelector(sel) {
      return doc.body.querySelector(sel);
    },
    querySelectorAll(sel) {
      return doc.body.querySelectorAll(sel);
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = docListeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    async dispatchEvent(ev) {
      const event = { preventDefault() {}, stopImmediatePropagation() {}, ...ev };
      for (const fn of [...(docListeners.get(ev.type) || [])]) {
        await fn(event);
      }
    }
  };
  doc.body = new FakeElement('body', doc);
  doc.body.isConnected = true;
  const onboardingRoot = new FakeElement('div', doc);
  onboardingRoot.id = 'onboarding-root';
  onboardingRoot.className = 'hidden';
  doc.body.appendChild(onboardingRoot);
  return { doc, onboardingRoot };
}

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: key => map.delete(key),
    clear: () => map.clear()
  };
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

const flushMicrotasks = async (rounds = 6) => {
  for (let i = 0; i < rounds; i += 1) {
    await Promise.resolve();
  }
};

const NEW_USER_META = {
  creationTime: '2026-04-01T10:00:00.000Z',
  lastSignInTime: '2026-04-01T10:01:00.000Z'
};

describe('onboarding UI & async session safety', () => {
  let fakeDom;
  let origDoc;
  let origStorage;
  let origHtmlElement;
  let origRaf;
  let stateModule;
  let onboardingModule;

  beforeEach(async () => {
    vi.resetAllMocks();
    mocks.getGeminiKey.mockReturnValue('');
    mocks.getGroqKey.mockReturnValue('');
    mocks.getOpenRouterKey.mockReturnValue('');
    mocks.previewMode = false;
    origDoc = globalThis.document;
    origStorage = globalThis.localStorage;
    origHtmlElement = globalThis.HTMLElement;
    origRaf = globalThis.requestAnimationFrame;

    fakeDom = createFakeDom();
    globalThis.document = fakeDom.doc;
    globalThis.localStorage = createMemoryStorage();
    globalThis.HTMLElement = FakeElement;
    globalThis.requestAnimationFrame = cb => cb();

    vi.resetModules();
    stateModule = await import('./state.js');
    onboardingModule = await import('./onboarding.js');

    stateModule.resetCoreState();
    stateModule.state.uid = 'alice';
    stateModule.state.user = { uid: 'alice', metadata: NEW_USER_META };
  });

  afterEach(() => {
    onboardingModule?.unmountOnboarding();
    globalThis.document = origDoc;
    globalThis.localStorage = origStorage;
    globalThis.HTMLElement = origHtmlElement;
    globalThis.requestAnimationFrame = origRaf;
  });

  it('wires onboarding chunk failures via onboarding-load and normalizes them to feature-load telemetry', async () => {
    const appSource = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
    expect(appSource).toContain("reportRuntimeError(err, { category: 'chunk', source: 'onboarding-load' })");

    const { createRuntimeErrorMonitor } = await import('./runtimeErrorMonitor.js');
    const sink = vi.fn().mockResolvedValue(undefined);
    const monitor = createRuntimeErrorMonitor({ sink, isOnline: () => true });
    monitor.setUser('alice');

    expect(monitor.report(new Error('chunk timeout'), { category: 'chunk', source: 'onboarding-load' })).toBe(true);
    await expect(monitor.flush()).resolves.toBe(true);
    expect(sink).toHaveBeenCalledOnce();
    expect(sink.mock.calls[0][1][0].source).toBe('feature-load');
    monitor.dispose();
  });

  it('ignores mid-flight AI connection test resolve/reject after Account A switches to Account B', async () => {
    const resolveCase = async outcome => {
      const uidA = `alice-ai-${outcome}`;
      const uidB = `bob-ai-${outcome}`;
      const pendingAi = deferred();
      mocks.testGeminiConnection.mockReturnValueOnce(pendingAi.promise);

      stateModule.bumpAuthEpoch();
      stateModule.state.uid = uidA;
      stateModule.state.user = { uid: uidA, metadata: NEW_USER_META };
      onboardingModule.mountOnboarding(stateModule.state.user, null);

      // Step 1 -> 2 -> 3
      await fakeDom.onboardingRoot.querySelector('#onb-next').click();
      await fakeDom.onboardingRoot.querySelector('#onb-next').click();

      const aliceStatus = fakeDom.onboardingRoot.querySelector('#onb-ai-status');
      const aliceTestBtn = fakeDom.onboardingRoot.querySelector('#onb-ai-test');
      const aliceKeyInput = fakeDom.onboardingRoot.querySelector('#onb-ai-key');
      aliceKeyInput.value = 'test-key-alice';

      const clickPromise = aliceTestBtn.click();
      await flushMicrotasks();
      expect(aliceTestBtn.disabled).toBe(true);
      expect(aliceStatus.textContent).toContain('กำลังทดสอบ Gemini');

      // Account transition A -> B while AI test is still pending
      stateModule.bumpAuthEpoch();
      stateModule.state.uid = uidB;
      stateModule.state.user = { uid: uidB, metadata: NEW_USER_META };
      stateModule.resetCoreState();
      stateModule.runAccountResetHooks({ nextUid: uidB });

      expect(aliceStatus.isConnected).toBe(false);

      // Mount Bob and jump to step 3 as well
      onboardingModule.mountOnboarding(stateModule.state.user, null);
      await fakeDom.onboardingRoot.querySelector('#onb-next').click();
      await fakeDom.onboardingRoot.querySelector('#onb-next').click();
      const bobStatus = fakeDom.onboardingRoot.querySelector('#onb-ai-status');
      const bobTestBtn = fakeDom.onboardingRoot.querySelector('#onb-ai-test');
      expect(bobStatus.textContent).toBe('');
      expect(bobTestBtn.disabled).toBe(false);

      if (outcome === 'resolve') pendingAi.resolve({ model: 'gemini-2.5-flash' });
      else pendingAi.reject(new Error('quota exceeded'));
      await clickPromise;
      await flushMicrotasks();

      // Neither Alice's stale detached status nor Bob's active UI may be overwritten
      expect(aliceStatus.textContent).toBe('กำลังทดสอบ Gemini...');
      expect(aliceTestBtn.disabled).toBe(true);
      expect(bobStatus.textContent).toBe('');
      expect(bobTestBtn.disabled).toBe(false);
    };

    await resolveCase('resolve');
    await resolveCase('reject');
  });

  it('ignores mid-flight Web Push notification setup resolve/failure after Account A switches to Account B', async () => {
    for (const outcome of ['resolve', 'reject']) {
      const uidA = `alice-push-${outcome}`;
      const uidB = `bob-push-${outcome}`;
      const pendingPush = deferred();
      mocks.enablePushNotifications.mockReturnValueOnce(pendingPush.promise);

      stateModule.bumpAuthEpoch();
      stateModule.state.uid = uidA;
      stateModule.state.user = { uid: uidA, metadata: NEW_USER_META };
      onboardingModule.mountOnboarding(stateModule.state.user, null);

      // Step 1 -> 2 -> 3 -> 4
      await fakeDom.onboardingRoot.querySelector('#onb-next').click();
      await fakeDom.onboardingRoot.querySelector('#onb-next').click();
      await fakeDom.onboardingRoot.querySelector('#onb-next').click();

      const aliceStatus = fakeDom.onboardingRoot.querySelector('#onb-push-status');
      const alicePushBtn = fakeDom.onboardingRoot.querySelector('#onb-push-enable');
      const clickPromise = alicePushBtn.click();
      await flushMicrotasks();
      expect(alicePushBtn.disabled).toBe(true);
      expect(aliceStatus.textContent).toBe('กำลังตั้งค่าการแจ้งเตือน...');

      // Switch Alice -> Bob mid-flight and mount Bob up to step 4
      stateModule.bumpAuthEpoch();
      stateModule.state.uid = uidB;
      stateModule.state.user = { uid: uidB, metadata: NEW_USER_META };
      stateModule.resetCoreState();
      stateModule.runAccountResetHooks({ nextUid: uidB });

      onboardingModule.mountOnboarding(stateModule.state.user, null);
      await fakeDom.onboardingRoot.querySelector('#onb-next').click();
      await fakeDom.onboardingRoot.querySelector('#onb-next').click();
      await fakeDom.onboardingRoot.querySelector('#onb-next').click();
      const bobStatus = fakeDom.onboardingRoot.querySelector('#onb-push-status');
      const bobPushBtn = fakeDom.onboardingRoot.querySelector('#onb-push-enable');

      if (outcome === 'resolve') pendingPush.resolve({ endpoint: 'https://push.example/1' });
      else pendingPush.reject(new Error('permission denied'));
      await clickPromise;
      await flushMicrotasks();

      expect(aliceStatus.textContent).toBe('กำลังตั้งค่าการแจ้งเตือน...');
      expect(alicePushBtn.disabled).toBe(true);
      expect(bobStatus.textContent).toBe('');
      expect(bobPushBtn.disabled).toBe(false);
    }
  });

  it('suppresses stale profile save error toast after A -> B switch while preserving same-session error feedback', async () => {
    // Case 1: Account A saves profile, then switches to Account B before upsert rejects -> NO error toast on Bob
    const staleUpsert = deferred();
    mocks.upsert.mockReturnValueOnce(staleUpsert.promise);

    stateModule.bumpAuthEpoch();
    stateModule.state.uid = 'alice';
    stateModule.state.user = { uid: 'alice', metadata: NEW_USER_META };
    onboardingModule.mountOnboarding(stateModule.state.user, null);

    await fakeDom.onboardingRoot.querySelector('#onb-next').click();
    fakeDom.onboardingRoot.querySelector('#onb-sex').value = 'female';
    fakeDom.onboardingRoot.querySelector('#onb-birth').value = '1995';
    fakeDom.onboardingRoot.querySelector('#onb-height').value = '165';
    fakeDom.onboardingRoot.querySelector('#onb-weight').value = '60';
    const aliceSaveClick = fakeDom.onboardingRoot.querySelector('#onb-next').click();
    await flushMicrotasks();

    expect(mocks.upsert).toHaveBeenCalledOnce();
    expect(mocks.upsert.mock.calls[0][0]).toBe('alice');
    expect(mocks.upsert.mock.calls[0][1]).toBe('settings');
    expect(mocks.upsert.mock.calls[0][2]).toBe('profile');

    stateModule.bumpAuthEpoch();
    stateModule.state.uid = 'bob';
    stateModule.state.user = { uid: 'bob', metadata: NEW_USER_META };
    stateModule.resetCoreState();
    stateModule.runAccountResetHooks({ nextUid: 'bob' });

    staleUpsert.reject(new Error('permission-denied'));
    await aliceSaveClick;
    await flushMicrotasks();
    expect(fakeDom.doc.body.querySelectorAll('[data-tm-toast]')).toHaveLength(0);

    // Case 2: Same-session upsert rejection on Bob DOES show error toast and stays on Step 2
    const sameSessionUpsert = deferred();
    mocks.upsert.mockReturnValueOnce(sameSessionUpsert.promise);
    onboardingModule.mountOnboarding(stateModule.state.user, null);
    await fakeDom.onboardingRoot.querySelector('#onb-next').click();
    fakeDom.onboardingRoot.querySelector('#onb-sex').value = 'male';
    fakeDom.onboardingRoot.querySelector('#onb-birth').value = '1994';
    fakeDom.onboardingRoot.querySelector('#onb-height').value = '175';
    fakeDom.onboardingRoot.querySelector('#onb-weight').value = '70';
    const bobSaveClick = fakeDom.onboardingRoot.querySelector('#onb-next').click();
    await flushMicrotasks();

    sameSessionUpsert.reject(new Error('network-offline'));
    await bobSaveClick;
    await flushMicrotasks();
    const toasts = fakeDom.doc.body.querySelectorAll('[data-tm-toast]');
    expect(toasts).toHaveLength(1);
    expect(toasts[0].textContent).toContain('บันทึกโปรไฟล์ไม่สำเร็จ: network-offline');
    expect(fakeDom.onboardingRoot.querySelector('#onb-sex')).toBeTruthy();
  });

  it('aborts pending async UI updates if the user skips/escapes or unmounts mid-flight', async () => {
    const pendingAi = deferred();
    mocks.testGeminiConnection.mockReturnValueOnce(pendingAi.promise);

    stateModule.bumpAuthEpoch();
    stateModule.state.uid = 'alice';
    stateModule.state.user = { uid: 'alice', metadata: NEW_USER_META };
    onboardingModule.mountOnboarding(stateModule.state.user, null);

    await fakeDom.onboardingRoot.querySelector('#onb-next').click();
    await fakeDom.onboardingRoot.querySelector('#onb-next').click();
    fakeDom.onboardingRoot.querySelector('#onb-ai-key').value = 'test-key-alice';
    const status = fakeDom.onboardingRoot.querySelector('#onb-ai-status');
    const btn = fakeDom.onboardingRoot.querySelector('#onb-ai-test');

    const testPromise = btn.click();
    await flushMicrotasks();

    // Press Escape to advance to Step 4 while AI test is still running (detaches Step 3 DOM)
    await fakeDom.doc.dispatchEvent({ type: 'keydown', key: 'Escape' });
    expect(fakeDom.onboardingRoot.querySelector('#onb-push-enable')).toBeTruthy();

    pendingAi.resolve({ model: 'gemini-2.5-flash' });
    await testPromise;
    await flushMicrotasks();
    expect(status.isConnected).toBe(false);
    expect(status.textContent).toBe('กำลังทดสอบ Gemini...');
  });

  it('preserves pre-existing quickDefaults and profile fields when saving step 2 onboarding profile', async () => {
    mocks.upsert.mockResolvedValueOnce(undefined);

    stateModule.bumpAuthEpoch();
    stateModule.state.uid = 'alice';
    stateModule.state.user = { uid: 'alice', metadata: NEW_USER_META };
    const existingProfile = {
      id: 'profile',
      schemaVersion: '1.0',
      meals: [{ id: 'breakfast', name: 'มื้อเช้า' }],
      kcalOverride: 1650,
      proteinPerKg: 1.6,
      fatPct: 25,
      quickDefaults: { expenseType: 'expense', foodMealId: 'breakfast', workoutType: 'walk' }
    };
    stateModule.state.profile = existingProfile;
    globalThis.localStorage.setItem('trackme:onboarding:v1:alice', JSON.stringify({
      version: 1,
      status: 'in_progress',
      step: 1
    }));

    onboardingModule.mountOnboarding(stateModule.state.user, existingProfile);
    await fakeDom.onboardingRoot.querySelector('#onb-next').click();
    fakeDom.onboardingRoot.querySelector('#onb-sex').value = 'female';
    fakeDom.onboardingRoot.querySelector('#onb-birth').value = '1995';
    fakeDom.onboardingRoot.querySelector('#onb-height').value = '165';
    fakeDom.onboardingRoot.querySelector('#onb-weight').value = '58';
    await fakeDom.onboardingRoot.querySelector('#onb-next').click();

    expect(mocks.upsert).toHaveBeenCalledOnce();
    const [uid, col, id, transform] = mocks.upsert.mock.calls[0];
    expect([uid, col, id]).toEqual(['alice', 'settings', 'profile']);
    const payload = transform(null);
    expect(payload.id).toBe('profile');
    expect(payload.schemaVersion).toBe('1.0');
    expect(payload.profile).toMatchObject({
      sex: 'female',
      birthYear: 1995,
      heightCm: 165,
      weightKg: 58,
      meals: [{ id: 'breakfast', name: 'มื้อเช้า' }],
      kcalOverride: 1650,
      proteinPerKg: 1.6,
      fatPct: 25,
      quickDefaults: { expenseType: 'expense', foodMealId: 'breakfast', workoutType: 'walk' }
    });
    expect(payload.profile).not.toHaveProperty('id');
    expect(payload.profile).not.toHaveProperty('schemaVersion');
    expect(payload.profile.quickDefaults).not.toBe(existingProfile.quickDefaults);
    expect(payload.updatedAt).toBe(payload.profile.updatedAt);
  });

  it('waits for profile upsert before advancing, rolls back on reject without persisting step 3, supports retry, and prevents duplicate submission', async () => {
    const initialProfile = {
      heightCm: 160,
      weightKg: 55,
      kcalOverride: 1500
    };
    stateModule.bumpAuthEpoch();
    stateModule.state.uid = 'alice';
    stateModule.state.user = { uid: 'alice', metadata: NEW_USER_META };
    stateModule.state.profile = initialProfile;
    globalThis.localStorage.setItem('trackme:onboarding:v1:alice', JSON.stringify({
      version: 1,
      status: 'in_progress',
      step: 1
    }));

    onboardingModule.mountOnboarding(stateModule.state.user, initialProfile);
    await fakeDom.onboardingRoot.querySelector('#onb-next').click();

    fakeDom.onboardingRoot.querySelector('#onb-sex').value = 'female';
    fakeDom.onboardingRoot.querySelector('#onb-birth').value = '1995';
    fakeDom.onboardingRoot.querySelector('#onb-height').value = '168';
    fakeDom.onboardingRoot.querySelector('#onb-weight').value = '62';

    // 1) Pending write blocks advancement, does not mutate state.profile, and blocks duplicate Next clicks
    const firstAttempt = deferred();
    mocks.upsert.mockReturnValueOnce(firstAttempt.promise);

    const nextBtn = fakeDom.onboardingRoot.querySelector('#onb-next');
    const firstClick = nextBtn.click();
    const duplicateClick = nextBtn.click();
    await flushMicrotasks();

    expect(mocks.upsert).toHaveBeenCalledTimes(1);
    expect(nextBtn.disabled).toBe(true);
    expect(fakeDom.onboardingRoot.querySelector('#onb-ai-provider')).toBeNull();
    expect(fakeDom.onboardingRoot.querySelector('#onb-sex')).toBeTruthy();
    expect(stateModule.state.profile).toBe(initialProfile);
    expect(mocks.refreshProfile).not.toHaveBeenCalled();
    expect(JSON.parse(globalThis.localStorage.getItem('trackme:onboarding:v1:alice')).step).toBe(2);

    // 2) Write reject stays on Step 2, keeps progress at Step 2, rolls back profile state, and re-enables retry
    firstAttempt.reject(new Error('offline-write'));
    await Promise.all([firstClick, duplicateClick]);
    await flushMicrotasks();

    expect(fakeDom.onboardingRoot.querySelector('#onb-sex')).toBeTruthy();
    expect(fakeDom.onboardingRoot.querySelector('#onb-ai-provider')).toBeNull();
    expect(JSON.parse(globalThis.localStorage.getItem('trackme:onboarding:v1:alice')).step).toBe(2);
    expect(stateModule.state.profile).toBe(initialProfile);
    expect(stateModule.state.profile.weightKg).toBe(55);
    expect(mocks.refreshProfile).not.toHaveBeenCalled();
    expect(fakeDom.onboardingRoot.querySelector('#onb-profile-status').textContent).toContain('บันทึกโปรไฟล์ไม่สำเร็จ: offline-write');
    expect(fakeDom.onboardingRoot.querySelector('#onb-next').disabled).toBe(false);

    // 3) Retry after reject without reload succeeds, commits profile, persists Step 3, and advances
    const retryAttempt = deferred();
    mocks.upsert.mockReturnValueOnce(retryAttempt.promise);

    const retryClick = fakeDom.onboardingRoot.querySelector('#onb-next').click();
    await flushMicrotasks();
    expect(mocks.upsert).toHaveBeenCalledTimes(2);
    expect(stateModule.state.profile).toBe(initialProfile);

    retryAttempt.resolve(undefined);
    await retryClick;
    await flushMicrotasks();

    expect(fakeDom.onboardingRoot.querySelector('#onb-ai-provider')).toBeTruthy();
    expect(JSON.parse(globalThis.localStorage.getItem('trackme:onboarding:v1:alice')).step).toBe(3);
    expect(stateModule.state.profile).toMatchObject({
      sex: 'female',
      birthYear: 1995,
      heightCm: 168,
      weightKg: 62,
      kcalOverride: 1500
    });
    expect(mocks.refreshProfile).toHaveBeenCalledTimes(1);
  });
});
