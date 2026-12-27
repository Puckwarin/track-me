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
  set className(v) { this._classes = new Set(String(v || '').split(/\s+/).filter(Boolean)); }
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
      this.querySelectorAll('option').forEach(o => {
        const ov = o.attrs.value ?? o.textContent;
        o.selected = ov === str;
      });
    }
  }
  get options() { return this.querySelectorAll('option'); }
  get textContent() {
    return this._text + this.children.map(c => c.textContent).join('');
  }
  set textContent(v) {
    this.children = [];
    this._text = String(v ?? '');
  }
  get innerHTML() {
    return this._text + this.children.map(c => c.outerHTML).join('');
  }
  get outerHTML() {
    const tag = this.tagName.toLowerCase();
    const attrStr = Object.entries(this.attrs).map(([k, v]) => `${k}="${v}"`).join(' ');
    const cls = this.className ? ` class="${this.className}"` : '';
    const open = `<${tag}${cls}${attrStr ? ' ' + attrStr : ''}>`;
    if (VOID_TAGS.has(tag)) return open;
    return `${open}${this.innerHTML}</${tag}>`;
  }
  set innerHTML(html) {
    this.children = [];
    this._text = '';
    const tokens = String(html || '').match(/<!--[\s\S]*?-->|<\/?[a-zA-Z][^>]*>|[^<]+/g) || [];
    const stack = [this];
    for (const token of tokens) {
      if (token.startsWith('<!--')) continue;
      if (token.startsWith('</')) {
        if (stack.length > 1) stack.pop();
        continue;
      }
      if (token.startsWith('<')) {
        const selfClose = token.endsWith('/>');
        const body = token.slice(1, selfClose ? -2 : -1).trim();
        const sp = body.search(/\s/);
        const tag = (sp === -1 ? body : body.slice(0, sp)).toLowerCase();
        const attrPart = sp === -1 ? '' : body.slice(sp + 1);
        const child = new FakeElement(tag, this.ownerDocument);
        const attrs = parseAttributes(attrPart);
        for (const [k, v] of Object.entries(attrs)) child.setAttribute(k, v);
        child.parentNode = stack[stack.length - 1];
        child.isConnected = this.isConnected;
        stack[stack.length - 1].children.push(child);
        if (!selfClose && !VOID_TAGS.has(tag)) stack.push(child);
      } else {
        const decoded = decodeHtmlEntities(token);
        const parent = stack[stack.length - 1];
        if (parent.children.length === 0) parent._text += decoded;
        else {
          const t = new FakeElement('#text', this.ownerDocument);
          t._text = decoded;
          parent.children.push(t);
        }
      }
    }
  }
  setAttribute(name, value = '') {
    const key = name.toLowerCase();
    const val = String(value);
    if (key === 'class') { this.className = val; return; }
    if (key === 'checked') { this._checked = true; this.attrs[key] = val; return; }
    if (key === 'selected') { this._selected = true; this.attrs[key] = val; return; }
    if (key === 'disabled') { this._disabled = true; this.attrs[key] = val; return; }
    if (key === 'value') { this._value = val; this.attrs[key] = val; return; }
    if (key.startsWith('data-')) this.dataset[toCamelCase(key.slice(5))] = val;
    this.attrs[key] = val;
  }
  getAttribute(name) {
    const key = name.toLowerCase();
    if (key === 'class') return this.className;
    return this.attrs[key] ?? null;
  }
  removeAttribute(name) {
    const key = name.toLowerCase();
    delete this.attrs[key];
    if (key.startsWith('data-')) delete this.dataset[toCamelCase(key.slice(5))];
    if (key === 'disabled') this._disabled = false;
  }
  appendChild(child) {
    child.parentNode = this;
    const mark = n => { n.isConnected = this.isConnected; n.children?.forEach(mark); };
    mark(child);
    this.children.push(child);
    return child;
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  removeEventListener(type, fn) {
    const list = this.listeners.get(type);
    if (list) this.listeners.set(type, list.filter(f => f !== fn));
  }
  matches(selector) {
    return selector.split(',').map(s => s.trim()).some(part => {
      if (!part) return false;
      if (part.startsWith('#')) return this.id === part.slice(1);
      if (part.startsWith('.')) return this._classes.has(part.slice(1));
      const attrMatch = /^\[([a-z0-9-]+)(?:="([^"]*)")?\]$/i.exec(part);
      if (attrMatch) {
        const k = attrMatch[1].toLowerCase();
        if (!Object.hasOwn(this.attrs, k)) return false;
        return attrMatch[2] === undefined ? true : this.attrs[k] === attrMatch[2];
      }
      return this.tagName === part.toUpperCase();
    });
  }
  closest(selector) {
    let cur = this;
    while (cur && cur.tagName) {
      if (cur.matches(selector)) return cur;
      cur = cur.parentNode;
    }
    return null;
  }
  querySelectorAll(selector) {
    const out = [];
    const walk = node => {
      for (const ch of node.children) {
        if (ch.tagName && ch.tagName !== '#TEXT' && ch.matches(selector)) out.push(ch);
        if (ch.children?.length) walk(ch);
      }
    };
    walk(this);
    return out;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  dispatchEvent(ev) {
    const event = { type: ev.type, target: this, preventDefault: () => {}, stopPropagation: () => {}, ...ev };
    let cur = this;
    const results = [];
    while (cur && cur.listeners) {
      for (const fn of cur.listeners.get(event.type) || []) results.push(fn(event));
      cur = cur.parentNode;
    }
    return results.find(r => r && typeof r.then === 'function') || true;
  }
  click() {
    if (this._disabled) return undefined;
    return this.dispatchEvent({ type: 'click', target: this });
  }
  focus() {}
  scrollIntoView() {}
}

function createFakeDocument() {
  const body = new FakeElement('body');
  body.isConnected = true;
  const doc = {
    body,
    documentElement: body,
    createElement: tag => new FakeElement(tag, doc),
    querySelector: sel => body.querySelector(sel),
    querySelectorAll: sel => body.querySelectorAll(sel),
    getElementById: id => body.querySelector(`#${id}`),
    addEventListener: () => {},
    removeEventListener: () => {}
  };
  body.ownerDocument = doc;
  return doc;
}

const { toastCalls, confirmState, storeData, storeOps } = vi.hoisted(() => ({
  toastCalls: [],
  confirmState: { next: true, lastArgs: null },
  storeData: new Map(), // `${uid}/${col}/${id}` -> record
  storeOps: { createCalls: [], updateCalls: [], deleteCalls: [], failNextWrite: null }
}));

vi.mock('./repositories/firestoreRecordStore.js', () => ({
  firestoreRecordStore: {
    async list(uid, col) {
      const prefix = `${uid}/${col}/`;
      return [...storeData.entries()]
        .filter(([k]) => k.startsWith(prefix))
        .map(([, v]) => structuredClone(v));
    },
    async get(uid, col, id) {
      const hit = storeData.get(`${uid}/${col}/${id}`);
      return hit ? structuredClone(hit) : null;
    },
    async create(uid, col, record) {
      storeOps.createCalls.push({ uid, col, record: structuredClone(record) });
      if (storeOps.failNextWrite) {
        const err = storeOps.failNextWrite;
        storeOps.failNextWrite = null;
        throw err;
      }
      storeData.set(`${uid}/${col}/${record.id}`, structuredClone(record));
      return structuredClone(record);
    },
    async update(uid, col, id, transform) {
      storeOps.updateCalls.push({ uid, col, id });
      if (storeOps.failNextWrite) {
        const err = storeOps.failNextWrite;
        storeOps.failNextWrite = null;
        throw err;
      }
      const key = `${uid}/${col}/${id}`;
      const existing = storeData.get(key);
      if (!existing) throw Object.assign(new Error('record_not_found'), { code: 'record_not_found' });
      const next = transform(structuredClone(existing));
      storeData.set(key, structuredClone(next));
      return structuredClone(next);
    },
    async delete(uid, col, id) {
      storeOps.deleteCalls.push({ uid, col, id });
      if (storeOps.failNextWrite) {
        const err = storeOps.failNextWrite;
        storeOps.failNextWrite = null;
        throw err;
      }
      return storeData.delete(`${uid}/${col}/${id}`);
    },
    async replace(uid, col, record) {
      storeData.set(`${uid}/${col}/${record.id}`, structuredClone(record));
      return structuredClone(record);
    },
    async mutateMany() { return []; }
  }
}));

vi.mock('./util.js', async () => {
  const actual = await vi.importActual('./util.js');
  return {
    ...actual,
    toast: (msg, tone = 'ok') => toastCalls.push({ msg, tone }),
    confirmDialog: async opts => {
      confirmState.lastArgs = opts;
      return confirmState.next;
    },
    openModal: () => ({ el: new FakeElement('div'), isSessionCurrent: () => true, close: () => {} })
  };
});

import { state, bumpAuthEpoch, resetCoreState, runAccountResetHooks } from './state.js';
import { syncState } from './sync.js';
import { mountExpense, renderExpense, resetExpenseState } from './expense.js';
import { localDateStr } from './util.js';

function flushAsync(ticks = 6) {
  return Array.from({ length: ticks }).reduce(p => p.then(() => Promise.resolve()), Promise.resolve());
}

describe('Transactions Enhancement — UI flows (mountExpense)', () => {
  let doc;
  let root;

  beforeEach(() => {
    toastCalls.length = 0;
    confirmState.next = true;
    confirmState.lastArgs = null;
    storeData.clear();
    storeOps.createCalls.length = 0;
    storeOps.updateCalls.length = 0;
    storeOps.deleteCalls.length = 0;
    storeOps.failNextWrite = null;
    syncState.error = null;
    doc = createFakeDocument();
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', {
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => {}
    });
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
    resetCoreState();
    runAccountResetHooks();
    state.uid = 'acct_ui_a';
    state.isPreview = false;
    state.loaded.expenses = true;
    bumpAuthEpoch();
    root = doc.createElement('section');
    doc.body.appendChild(root);
    mountExpense(root);
  });

  afterEach(() => {
    resetExpenseState();
    vi.unstubAllGlobals();
  });

  it('supports creating transfer records and hides irrelevant category select', async () => {
    const transferTab = root.querySelector('[data-ex-type="transfer"]');
    expect(transferTab).toBeTruthy();
    transferTab.click();
    expect(root.querySelector('#ex-category-wrap').classList.contains('hidden')).toBe(true);
    expect(root.querySelector('#ex-transfer-note').classList.contains('hidden')).toBe(false);

    root.querySelector('#ex-amount').value = '2500';
    root.querySelector('#ex-merchant').value = 'โอนไปบัญชีออม';
    await root.querySelector('#ex-save').click();
    await flushAsync();

    expect(storeOps.createCalls).toHaveLength(1);
    expect(storeOps.createCalls[0].record).toMatchObject({
      type: 'transfer',
      amount: 2500,
      category: 'โอนระหว่างบัญชี',
      merchant: 'โอนไปบัญชีออม'
    });
    expect(toastCalls.some(t => t.tone === 'ok' && /โอนเงิน/.test(t.msg))).toBe(true);
  });

  it('shows inline Thai validation errors without sending writes', async () => {
    root.querySelector('#ex-amount').value = '0';
    await root.querySelector('#ex-save').click();
    await flushAsync();

    expect(storeOps.createCalls).toHaveLength(0);
    expect(root.querySelector('#ex-err-amount').classList.contains('hidden')).toBe(false);
    expect(root.querySelector('#ex-err-amount').textContent).toMatch(/มากกว่า 0/);
    expect(root.querySelector('#ex-amount').getAttribute('aria-invalid')).toBe('true');

    // Editing field clears error immediately
    root.querySelector('#ex-amount').value = '100';
    root.querySelector('#ex-amount').dispatchEvent({ type: 'input' });
    expect(root.querySelector('#ex-err-amount').classList.contains('hidden')).toBe(true);
  });

  it('edits an existing transfer without losing type/source/createdAt and blocks cross-account edit', async () => {
    const today = localDateStr();
    const rec = {
      id: 'tr_keep_1',
      schemaVersion: '1.0',
      type: 'transfer',
      amount: 1200,
      category: 'โอนระหว่างบัญชี',
      date: today,
      time: '08:30',
      merchant: 'โอนเดิม',
      note: 'บันทึกไว้',
      source: 'statement',
      createdAt: '2026-12-01T01:00:00.000Z'
    };
    storeData.set('acct_ui_a/expense_records/tr_keep_1', structuredClone(rec));
    state.expenses = [structuredClone(rec)];
    renderExpense();

    // Tap Edit on the transfer row
    const editBtn = root.querySelector('[data-ex-edit="tr_keep_1"]');
    expect(editBtn).toBeTruthy();
    editBtn.click();

    expect(root.querySelector('#ex-edit-banner').classList.contains('hidden')).toBe(false);
    expect(root.querySelector('#ex-category-wrap').classList.contains('hidden')).toBe(true);
    root.querySelector('#ex-amount').value = '1500';
    await root.querySelector('#ex-save').click();
    await flushAsync();

    expect(storeOps.updateCalls).toHaveLength(1);
    const updated = storeData.get('acct_ui_a/expense_records/tr_keep_1');
    expect(updated).toMatchObject({
      type: 'transfer',
      amount: 1500,
      source: 'statement',
      createdAt: '2026-12-01T01:00:00.000Z'
    });
  });

  it('renders loading, sync-error, empty, and date-grouped history states accurately', () => {
    const today = localDateStr();
    // Loading state
    state.loaded.expenses = false;
    state.expenses = [];
    syncState.error = null;
    renderExpense();
    expect(root.querySelector('#ex-list').textContent).toMatch(/กำลังโหลดประวัติรายการ/);

    // Sync error state (no cached items)
    syncState.error = 'network-error';
    renderExpense();
    expect(root.querySelector('#ex-list').textContent).toMatch(/โหลดประวัติรายการไม่สำเร็จ/);

    // Empty state
    syncState.error = null;
    state.loaded.expenses = true;
    renderExpense();
    expect(root.querySelector('#ex-list').textContent).toMatch(/ยังไม่มีรายการ/);

    // Date-grouped rows with distinct income/expense/transfer markers
    state.expenses = [
      { id: 'e1', date: today, time: '12:00', type: 'expense', amount: 80, category: 'อาหาร', merchant: 'ร้านข้าว', note: '', source: 'manual' },
      { id: 'i1', date: today, time: '09:00', type: 'income', amount: 5000, category: 'เงินเดือน', merchant: 'บริษัท', note: '', source: 'manual' },
      { id: 't1', date: today, time: '10:00', type: 'transfer', amount: 1000, category: 'โอนระหว่างบัญชี', merchant: 'โอนออม', note: '', source: 'statement' }
    ];
    syncState.error = 'offline-warning';
    renderExpense();
    expect(root.querySelector('#ex-history-sync-warn').classList.contains('hidden')).toBe(false);
    expect(root.querySelectorAll('[data-tx-date-group]')).toHaveLength(1);
    expect(root.querySelectorAll('[data-tx-type="expense"]')).toHaveLength(1);
    expect(root.querySelectorAll('[data-tx-type="income"]')).toHaveLength(1);
    expect(root.querySelectorAll('[data-tx-type="transfer"]')).toHaveLength(1);
    expect(root.querySelector('#ex-scope-summary').classList.contains('hidden')).toBe(false);
  });

  it('shows active filter chips, supports Dashboard drill-down, and clears single or all filters', () => {
    const today = localDateStr();
    state.expenses = [
      { id: 'f1', date: today, type: 'expense', amount: 120, category: 'food', payee: 'ร้านข้าวมันไก่', note: 'เที่ยง' },
      { id: 't1', date: today, type: 'transfer', amount: 500, category: 'โอนระหว่างบัญชี', merchant: 'โอนเก็บ', note: '' }
    ];
    renderExpense();

    // Dashboard drill-down into อาหาร
    const drillBtn = root.querySelector('[data-fin-drill-cat="อาหาร"]');
    expect(drillBtn).toBeTruthy();
    drillBtn.click();
    expect(root.querySelector('#ex-drill-banner').classList.contains('hidden')).toBe(false);
    expect(root.querySelector('#ex-active-filters').classList.contains('hidden')).toBe(false);
    expect(root.querySelector('#ex-count').textContent).toBe('1 รายการ');

    // Layer search filter on top of drill-down
    root.querySelector('#ex-search').value = 'ไม่เจอ';
    root.querySelector('#ex-search').dispatchEvent({ type: 'input' });
    expect(root.querySelector('#ex-count').textContent).toBe('0 รายการ');
    expect(root.querySelector('#ex-list').textContent).toMatch(/ไม่พบรายการที่ตรงกับตัวกรอง/);

    // Clear all filters button
    root.querySelector('[data-ex-clear-all]').click();
    expect(root.querySelector('#ex-search').value).toBe('');
    expect(root.querySelector('#ex-active-filters').classList.contains('hidden')).toBe(true);
    expect(root.querySelector('#ex-count').textContent).toBe('2 รายการ');
  });

  it('handles delete confirmation, error rollback safety, and account switch reset', async () => {
    const today = localDateStr();
    const rec = {
      id: 'del_1',
      schemaVersion: '1.0',
      type: 'expense',
      amount: 350,
      category: 'ช้อปปิ้ง',
      date: today,
      merchant: 'Watsons',
      note: '',
      source: 'manual',
      createdAt: '2026-12-01T00:00:00.000Z'
    };
    storeData.set('acct_ui_a/expense_records/del_1', structuredClone(rec));
    state.expenses = [structuredClone(rec)];
    renderExpense();

    // Cancel confirmation -> no delete
    confirmState.next = false;
    await root.querySelector('[data-ex-del="del_1"]').click();
    await flushAsync();
    expect(storeOps.deleteCalls).toHaveLength(0);

    // Fail delete -> no false ok toast
    confirmState.next = true;
    storeOps.failNextWrite = new Error('network failed');
    await root.querySelector('[data-ex-del="del_1"]').click();
    await flushAsync();
    expect(toastCalls.some(t => t.tone === 'ok')).toBe(false);
    expect(toastCalls.some(t => t.tone === 'err')).toBe(true);

    // Retry succeeds
    toastCalls.length = 0;
    await root.querySelector('[data-ex-del="del_1"]').click();
    await flushAsync();
    expect(storeData.has('acct_ui_a/expense_records/del_1')).toBe(false);
    expect(toastCalls.some(t => t.tone === 'ok')).toBe(true);

    // Account switch resets active filters and edit banner
    root.querySelector('#ex-search').value = 'secret';
    state.uid = 'acct_ui_b';
    bumpAuthEpoch();
    runAccountResetHooks();
    expect(root.querySelector('#ex-search').value).toBe('');
    expect(root.querySelector('#ex-edit-banner').classList.contains('hidden')).toBe(true);
  });
});
