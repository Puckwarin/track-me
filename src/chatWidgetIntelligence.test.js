import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const VOID_TAGS = new Set(['input', 'img', 'br', 'hr', 'meta', 'link']);

function decodeEntities(str) {
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function parseAttrs(str) {
  const attrs = {};
  const re = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let m;
  while ((m = re.exec(str)) !== null) {
    attrs[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? '');
  }
  return attrs;
}

class MiniEl {
  constructor(tag = 'div', ownerDoc = null) {
    this.tagName = tag.toUpperCase();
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
    this._text = '';
    this.isConnected = true;
    this.scrollTop = 0;
    this.scrollHeight = 100;
    this.style = { height: '', setProperty: () => {}, removeProperty: () => {} };
    this.classList = {
      add: (...ns) => ns.forEach(n => n && this._classes.add(n)),
      remove: (...ns) => ns.forEach(n => this._classes.delete(n)),
      toggle: (n, force) => {
        const on = force === undefined ? !this._classes.has(n) : Boolean(force);
        if (on) this._classes.add(n); else this._classes.delete(n);
        return on;
      },
      contains: n => this._classes.has(n)
    };
  }
  get id() { return this.attrs.id || ''; }
  set id(v) { this.attrs.id = String(v); }
  get className() { return [...this._classes].join(' '); }
  set className(v) { this._classes = new Set(String(v || '').split(/\s+/).filter(Boolean)); }
  get value() { return this._value; }
  set value(v) { this._value = String(v ?? ''); }
  get checked() { return this._checked; }
  set checked(v) { this._checked = Boolean(v); }
  get disabled() { return this._disabled; }
  set disabled(v) { this._disabled = Boolean(v); }
  get textContent() { return this._text + this.children.map(c => c.textContent).join(''); }
  set textContent(v) { this.children = []; this._text = String(v ?? ''); }
  get innerHTML() { return this._text + this.children.map(c => c.outerHTML).join(''); }
  get outerHTML() {
    const tag = this.tagName.toLowerCase();
    const attrs = Object.entries(this.attrs).map(([k, v]) => `${k}="${v}"`).join(' ');
    const cls = this.className ? ` class="${this.className}"` : '';
    const open = `<${tag}${cls}${attrs ? ' ' + attrs : ''}>`;
    return VOID_TAGS.has(tag) ? open : `${open}${this.innerHTML}</${tag}>`;
  }
  set innerHTML(html) {
    this.children = [];
    this._text = '';
    const tokens = String(html || '').match(/<!--[\s\S]*?-->|<\/?[a-zA-Z][^>]*>|[^<]+/g) || [];
    const stack = [this];
    for (const token of tokens) {
      if (token.startsWith('<!--')) continue;
      if (token.startsWith('</')) { if (stack.length > 1) stack.pop(); continue; }
      if (token.startsWith('<')) {
        const selfClose = token.endsWith('/>');
        const m = /^<([a-zA-Z0-9-]+)([\s\S]*?)\/?>$/.exec(token);
        if (!m) continue;
        const el = new MiniEl(m[1], this.ownerDocument);
        const parsed = parseAttrs(m[2]);
        for (const [k, v] of Object.entries(parsed)) {
          if (k === 'class') el.className = v;
          else if (k === 'value') el._value = v;
          el.setAttribute(k, v);
        }
        el.parentNode = stack[stack.length - 1];
        stack[stack.length - 1].children.push(el);
        if (!selfClose && !VOID_TAGS.has(m[1].toLowerCase())) stack.push(el);
      } else {
        stack[stack.length - 1]._text += decodeEntities(token);
      }
    }
  }
  setAttribute(k, v) {
    const key = k.toLowerCase();
    this.attrs[key] = String(v);
    if (key.startsWith('data-')) {
      const camel = key.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
      this.dataset[camel] = String(v);
    }
  }
  getAttribute(k) { return this.attrs[k.toLowerCase()] ?? null; }
  appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
  remove() {
    if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(c => c !== this);
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  removeEventListener(type, fn) {
    const list = this.listeners.get(type);
    if (list) this.listeners.set(type, list.filter(f => f !== fn));
  }
  dispatchEvent(ev) {
    const event = { ...ev, target: ev.target || this, preventDefault: () => {}, stopPropagation: () => {} };
    let cur = this;
    while (cur) {
      for (const fn of cur.listeners.get(event.type) || []) fn(event);
      cur = cur.parentNode;
    }
  }
  click() { this.dispatchEvent({ type: 'click', target: this }); }
  focus() {}
  matches(sel) {
    return String(sel).split(',').map(s => s.trim()).filter(Boolean).some(p => {
      if (p.startsWith('#')) return this.id === p.slice(1);
      if (p.startsWith('.')) return this.classList.contains(p.slice(1));
      const am = /^\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(p);
      if (am) {
        const val = this.getAttribute(am[1]);
        return am[2] === undefined ? val !== null : val === am[2];
      }
      return this.tagName === p.toUpperCase();
    });
  }
  closest(sel) {
    let cur = this;
    while (cur) { if (cur.matches?.(sel)) return cur; cur = cur.parentNode; }
    return null;
  }
  querySelectorAll(sel) {
    const out = [];
    const walk = node => {
      for (const ch of node.children) {
        if (ch.matches?.(sel)) out.push(ch);
        walk(ch);
      }
    };
    walk(this);
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}

const flush = () => new Promise(r => setTimeout(r, 0));

describe('Chat Widget — per-account isolation, timeout retry, and openChatWithPrompt', () => {
  let store;
  let stateMod;
  let chatMod;
  let runTurnMock;

  beforeEach(async () => {
    vi.resetModules();
    store = new Map();
    const doc = {
      documentElement: new MiniEl('html'),
      body: new MiniEl('body'),
      activeElement: null,
      createElement: tag => new MiniEl(tag, doc),
      querySelector: sel => doc.body.querySelector(sel),
      querySelectorAll: sel => doc.body.querySelectorAll(sel),
      getElementById: id => doc.body.querySelector(`#${id}`),
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    globalThis.HTMLElement = MiniEl;
    globalThis.Element = MiniEl;
    globalThis.document = doc;
    globalThis.matchMedia = () => ({ matches: false });
    globalThis.localStorage = {
      getItem: k => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k),
      clear: () => store.clear()
    };
    globalThis.window = {
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => true,
      location: { origin: 'https://localhost', href: 'https://localhost/' }
    };

    runTurnMock = vi.fn();
    vi.doMock('./repositories/firestoreRecordStore.js', () => ({ firestoreRecordStore: {} }));
    vi.doMock('./repositories/recordRepository.js', () => ({
      createRecordRepository: () => ({
        create: vi.fn(async () => ({})),
        update: vi.fn(async () => ({})),
        delete: vi.fn(async () => ({})),
        replace: vi.fn(async () => ({}))
      })
    }));
    vi.doMock('./nutrition.js', () => ({
      getGeminiKey: () => 'fake-key',
      getGroqKey: () => '',
      getOpenRouterKey: () => '',
      explainGeminiError: err => err?.message || 'provider error'
    }));
    vi.doMock('./services/aiAssistant.js', () => ({
      runAssistantTurn: runTurnMock,
      executeConfirmedAction: vi.fn(),
      undoAssistantAction: vi.fn()
    }));
    vi.doMock('./services/localAssistant.js', () => ({
      runLocalAssistantCommand: vi.fn(async () => ({ handled: false }))
    }));

    stateMod = await import('./state.js');
    stateMod.state.uid = 'acct-a';
    chatMod = await import('./chatWidget.js');
    chatMod.mountChatWidget(() => {});
  });

  afterEach(() => {
    delete globalThis.HTMLElement;
    delete globalThis.Element;
    delete globalThis.document;
    delete globalThis.matchMedia;
    delete globalThis.localStorage;
    delete globalThis.window;
  });

  it('handles provider timeout gracefully with retry button and recovers on retry', async () => {
    runTurnMock
      .mockRejectedValueOnce(Object.assign(new Error('timeout'), { timeoutError: true }))
      .mockResolvedValueOnce({
        text: '**ข้อเท็จจริงจากข้อมูล**\n- รายจ่ายเดือนนี้ 1,200 บาท',
        sourceLabel: 'ข้อมูลจริง · เม.ย. 2569',
        provider: 'Gemini',
        model: 'mock'
      });

    chatMod.openChatWithPrompt('วิเคราะห์การเงินเดือนนี้ให้หน่อย', { autoSend: true });
    await flush();
    await flush();

    const msgBox = document.querySelector('#ai-chat-messages');
    expect(msgBox.innerHTML).toContain('ใช้เวลานานเกินกำหนด');
    expect(msgBox.innerHTML).toContain('ข้อมูลของคุณปลอดภัย');
    const retryBtn = msgBox.querySelector('[data-ai-retry]');
    expect(retryBtn).not.toBeNull();

    retryBtn.click();
    await flush();
    await flush();

    expect(msgBox.innerHTML).toContain('1,200 บาท');
    expect(msgBox.innerHTML).toContain('ข้อมูลจริง · เม.ย. 2569');
    expect(msgBox.querySelector('[data-ai-retry]')).toBeNull();
  });

  it('isolates chat history strictly across Account A -> logout -> Account B', async () => {
    runTurnMock.mockResolvedValueOnce({
      text: 'ความลับบัญชี A: 99,999 บาท',
      provider: 'Gemini',
      model: 'mock'
    });

    chatMod.openChatWithPrompt('สรุปบัญชี A', { autoSend: true });
    await flush();
    await flush();

    expect(document.querySelector('#ai-chat-messages').innerHTML).toContain('ความลับบัญชี A');
    expect(localStorage.getItem('trackme_ai_chat_history:acct-a')).toContain('ความลับบัญชี A');
    expect(localStorage.getItem('trackme_ai_chat_history')).toBeNull();

    // Simulate draft text and open role panel before account switch
    const inputEl = document.querySelector('#ai-chat-input');
    inputEl.value = 'ข้อความค้างจากบัญชี A';
    document.querySelector('#ai-chat-role-panel')?.classList.remove('hidden');

    // Switch to Account B via reset hooks
    stateMod.state.uid = 'acct-b';
    stateMod.runAccountResetHooks?.();
    chatMod.openChatWidget();

    const bHtml = document.querySelector('#ai-chat-messages').innerHTML;
    expect(bHtml).not.toContain('ความลับบัญชี A');
    expect(bHtml).not.toContain('99,999');
    expect(document.querySelector('#ai-chat-input').value).toBe('');
    expect(document.querySelector('#ai-chat-role-panel').classList.contains('hidden')).toBe(true);
  });
});
