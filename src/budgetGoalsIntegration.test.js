import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  OVERALL_BUDGET_KEY,
  buildMonthlyBudgetHistory,
  buildMonthlyBudgetPayload,
  buildSavingsGoalPayload,
  calculateMonthlyBudgetTracker,
  summarizeGoals
} from './budgetGoalsLogic.js';
import { buildBudgetPlannerHtml } from './budgetGoalsView.js';
import { buildFinanceDashboardHtml } from './financeDashboard.js';
import { buildFinanceReportsHtml } from './financeReports.js';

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

class MiniElement {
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
    this._selected = false;
    this._text = '';
    this.isConnected = false;
    this.style = { setProperty: () => {}, removeProperty: () => {} };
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
  get value() {
    if (this.tagName === 'SELECT') {
      const opts = this.querySelectorAll('option');
      const sel = opts.find(o => o._selected) || opts[0];
      return sel ? (sel.attrs.value ?? sel.textContent) : this._value;
    }
    return this._value;
  }
  set value(v) {
    const s = String(v ?? '');
    this._value = s;
    if (this.tagName === 'SELECT') {
      this.querySelectorAll('option').forEach(o => { o._selected = (o.attrs.value ?? o.textContent) === s; });
    }
  }
  get options() { return this.querySelectorAll('option'); }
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
      if (token.startsWith('</')) {
        if (stack.length > 1) stack.pop();
        continue;
      }
      if (token.startsWith('<')) {
        const selfClose = token.endsWith('/>');
        const m = /^<([a-zA-Z0-9-]+)([\s\S]*?)\/?>$/.exec(token);
        if (!m) continue;
        const el = new MiniElement(m[1], this.ownerDocument);
        const parsed = parseAttrs(m[2]);
        for (const [k, v] of Object.entries(parsed)) {
          if (k === 'class') el.className = v;
          else if (k === 'value') el._value = v;
          else if (k === 'selected') el._selected = true;
          el.setAttribute(k, v);
        }
        el.isConnected = this.isConnected;
        const parent = stack[stack.length - 1];
        el.parentNode = parent;
        parent.children.push(el);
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
  removeAttribute(k) {
    const key = k.toLowerCase();
    delete this.attrs[key];
    if (key.startsWith('data-')) {
      const camel = key.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
      delete this.dataset[camel];
    }
  }
  appendChild(child) {
    if (!child) return child;
    child.parentNode = this;
    child.isConnected = this.isConnected;
    this.children.push(child);
    return child;
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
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
  matches(sel) {
    const parts = String(sel).split(',').map(s => s.trim()).filter(Boolean);
    return parts.some(p => {
      if (p.startsWith('#')) return this.id === p.slice(1);
      if (p.startsWith('.')) return this.classList.contains(p.slice(1));
      const attrM = /^\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(p);
      if (attrM) {
        const val = this.getAttribute(attrM[1]);
        if (attrM[2] === undefined) return val !== null;
        return val === attrM[2];
      }
      return this.tagName === p.toUpperCase();
    });
  }
  closest(sel) {
    let cur = this;
    while (cur) {
      if (cur.matches?.(sel)) return cur;
      cur = cur.parentNode;
    }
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
  focus() {}
}

describe('WP4.4 — View States & Dashboard / Reports Integration HTML', () => {
  it('renders loading, sync-error, sync-warning, and empty states for both Budget and Goals sub-tabs', () => {
    const emptyTracker = calculateMonthlyBudgetTracker([], [], '2026-04');
    const emptyGoals = summarizeGoals([], { today: '2026-04-15' });

    const budLoading = buildBudgetPlannerHtml({ subTab: 'budget', budgetMonth: '2026-04', tracker: emptyTracker, goalsSummary: emptyGoals, isLoading: true });
    expect(budLoading).toContain('กำลังโหลดข้อมูลงบประมาณ');

    const budErr = buildBudgetPlannerHtml({ subTab: 'budget', budgetMonth: '2026-04', tracker: emptyTracker, goalsSummary: emptyGoals, syncError: 'offline', hasCachedData: false });
    expect(budErr).toContain('โหลดข้อมูลงบประมาณไม่สำเร็จ');

    const budWarn = buildBudgetPlannerHtml({ subTab: 'budget', budgetMonth: '2026-04', tracker: emptyTracker, goalsSummary: emptyGoals, syncError: 'offline', hasCachedData: true });
    expect(budWarn).toContain('fin-sync-warn');
    expect(budWarn).toContain('ยังไม่ได้ตั้งงบประมาณ');

    const goalLoading = buildBudgetPlannerHtml({ subTab: 'goals', budgetMonth: '2026-04', tracker: emptyTracker, goalsSummary: emptyGoals, isLoading: true });
    expect(goalLoading).toContain('กำลังโหลดเป้าหมายการออม');

    const goalErr = buildBudgetPlannerHtml({ subTab: 'goals', budgetMonth: '2026-04', tracker: emptyTracker, goalsSummary: emptyGoals, syncError: 'perm-denied', hasCachedData: false });
    expect(goalErr).toContain('โหลดข้อมูลเป้าหมายไม่สำเร็จ');

    const goalEmpty = buildBudgetPlannerHtml({ subTab: 'goals', budgetMonth: '2026-04', tracker: emptyTracker, goalsSummary: emptyGoals });
    expect(goalEmpty).toContain('ยังไม่ได้สร้างเป้าหมายการออม');
    expect(goalEmpty).toContain('ไม่เชื่อมหรือแสดงแทนยอดเงินในบัญชีธนาคารจริง');
  });

  it('renders Dashboard budget summary with alert chips and active goals progress strip', () => {
    const settings = [
      buildMonthlyBudgetPayload('2026-04', 'อาหาร', 1000),
      buildMonthlyBudgetPayload('2026-04', 'เดินทาง', 1000),
      buildSavingsGoalPayload({
        planId: 'g1',
        name: 'เงินสำรองฉุกเฉิน',
        targetAmount: 50000,
        items: [{ id: 'ge1', type: 'contribution', amount: 15000, date: '2026-04-01' }]
      })
    ];
    const records = [
      { id: 'r1', type: 'expense', amount: 1200, category: 'อาหาร', date: '2026-04-05' },
      { id: 'r2', type: 'expense', amount: 850, category: 'เดินทาง', date: '2026-04-06' }
    ];
    const tracker = calculateMonthlyBudgetTracker(records, settings, '2026-04');
    const goalsSummary = summarizeGoals(settings, { today: '2026-04-15' });

    const html = buildFinanceDashboardHtml({
      records,
      periodKey: 'month',
      today: '2026-04-15',
      selectedMonth: '2026-04',
      budgetTracker: tracker,
      goalsSummary
    });

    expect(html).toContain('data-fin-budget-summary');
    expect(html).toContain('จัดการงบประมาณ');
    expect(html).toContain('อาหาร: เกิน ฿200');
    expect(html).toContain('เดินทาง: ใช้ไป 85%');
    expect(html).toContain('data-fin-goals-summary');
    expect(html).toContain('เงินสำรองฉุกเฉิน');
    expect(html).toContain('15,000');
    expect(html).toContain('50,000');
    expect(html).toContain('ยอดบันทึกด้วยตนเอง แยกจากยอดบัญชีจริง');
  });

  it('renders Reports budget vs actual variance table and multi-month dual-bar history', () => {
    const settings = [
      buildMonthlyBudgetPayload('2026-03', OVERALL_BUDGET_KEY, 10000),
      buildMonthlyBudgetPayload('2026-04', 'อาหาร', 3000)
    ];
    const records = [
      { id: 'r1', type: 'expense', amount: 9000, category: 'อาหาร', date: '2026-03-15' },
      { id: 'r2', type: 'expense', amount: 3500, category: 'อาหาร', date: '2026-04-10' },
      { id: 'r3', type: 'transfer', amount: 20000, category: 'โอนระหว่างบัญชี', date: '2026-04-11' }
    ];
    const tracker = calculateMonthlyBudgetTracker(records, settings, '2026-04');
    const monthlyHistory = buildMonthlyBudgetHistory(records, settings, '2026-04', 6);

    const html = buildFinanceReportsHtml({
      records,
      periodKey: 'this_month',
      today: '2026-04-15',
      selectedMonth: '2026-04',
      budgetReport: { tracker, monthlyHistory }
    });

    expect(html).toContain('data-rep-budget-section');
    expect(html).toContain('เปรียบเทียบงบประมาณ vs รายจ่ายจริง');
    expect(html).toContain('rep-budget-dual-bar');
    expect(html).toContain('เกินงบ');
    expect(html).toContain('ไม่นับรายรับและการโอนระหว่างบัญชี');
  });
});

describe('WP4.4 — Live DOM Integration: Budget/Goals Tabs, Transactions Sync, Drill-Down & Account Isolation', () => {
  let expenseMod;
  let stateMod;
  let root;
  const curMonth = new Date().toISOString().slice(0, 7);

  beforeEach(async () => {
    vi.resetModules();
    const doc = {
      documentElement: new MiniElement('html'),
      body: new MiniElement('body'),
      createElement: tag => new MiniElement(tag, doc),
      querySelector: sel => root?.querySelector(sel) || null,
      querySelectorAll: sel => root?.querySelectorAll(sel) || [],
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    doc.body.isConnected = true;
    globalThis.Element = MiniElement;
    globalThis.document = doc;
    globalThis.window = {
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => {},
      location: { search: '', pathname: '/', hash: '' },
      history: { replaceState: () => {} }
    };
    globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
    globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });

    stateMod = await import('./state.js');
    expenseMod = await import('./expense.js');
    stateMod.state.uid = 'user-a';
    stateMod.state.loaded = { expenses: true };
    stateMod.state.expenses = [
      { id: 'a1', type: 'expense', amount: 1800, category: 'อาหาร', date: `${curMonth}-02`, merchant: 'ร้าน A' },
      { id: 'a2', type: 'expense', amount: 450, category: 'ช้อปปิ้ง', date: `${curMonth}-04`, merchant: 'มอลล์ A' },
      { id: 'a3', type: 'transfer', amount: 5000, category: 'โอนระหว่างบัญชี', date: `${curMonth}-05`, merchant: 'โอน A' }
    ];
    stateMod.state.expenseSettings = [
      buildMonthlyBudgetPayload(curMonth, 'อาหาร', 2000),
      buildSavingsGoalPayload({
        planId: 'goal_a',
        name: 'เป้าหมายของ A',
        targetAmount: 30000,
        items: [{ id: 'ea1', type: 'contribution', amount: 6000, date: `${curMonth}-01` }]
      })
    ];
    root = new MiniElement('div', doc);
    root.isConnected = true;
    expenseMod.mountExpense(root);
  });

  afterEach(() => {
    expenseMod?.resetExpenseState?.();
    delete globalThis.Element;
    delete globalThis.document;
    delete globalThis.window;
    delete globalThis.localStorage;
    delete globalThis.getComputedStyle;
  });

  it('switches to งบ & เป้าหมาย tab, updates spending live when transactions change, drills down, and isolates Account B', () => {
    // Open Budget & Goals tab
    const tabBtn = root.querySelector('[data-ex-tab="budgets"]');
    expect(tabBtn).not.toBeNull();
    tabBtn.click();
    expect(root.querySelector('#ex-panel-budgets').classList.contains('hidden')).toBe(false);

    let html = root.querySelector('#ex-budget-planner').innerHTML;
    expect(html).toContain('อาหาร');
    expect(html).toContain('ใกล้เต็มงบ'); // 1800/2000 = 90%
    expect(html).toContain('ช้อปปิ้ง'); // unbudgeted category row
    expect(html).toContain('ตั้งงบ');

    // Add an expense transaction -> tracker must update immediately to เกินงบ
    stateMod.state.expenses.push({
      id: 'a4',
      type: 'expense',
      amount: 500,
      category: 'อาหาร',
      date: `${curMonth}-10`,
      merchant: 'ร้านเพิ่ม A'
    });
    expenseMod.renderExpense();
    html = root.querySelector('#ex-budget-planner').innerHTML;
    expect(html).toContain('2,300');
    expect(html).toContain('เกินงบ');

    // Switch sub-tab to Goals
    root.querySelector('[data-bp-subtab="goals"]').click();
    html = root.querySelector('#ex-budget-planner').innerHTML;
    expect(html).toContain('เป้าหมายของ A');
    expect(html).toContain('6,000');
    expect(html).toContain('30,000');

    // Switch back to Budget and drill down into History for อาหาร
    root.querySelector('[data-bp-subtab="budget"]').click();
    const drillBtn = root.querySelector('[data-bp-drill-cat="อาหาร"]');
    expect(drillBtn).not.toBeNull();
    drillBtn.click();
    expect(root.querySelector('#ex-panel-history').classList.contains('hidden')).toBe(false);
    expect(root.querySelector('#ex-filter-type').value).toBe('expense');
    expect(root.querySelector('#ex-list').innerHTML).toContain('ร้านเพิ่ม A');
    expect(root.querySelector('#ex-list').innerHTML).not.toContain('มอลล์ A');

    // Switch Account A -> Account B via resetExpenseState()
    stateMod.state.uid = 'user-b';
    stateMod.state.expenses = [
      { id: 'b1', type: 'expense', amount: 250, category: 'เดินทาง', date: `${curMonth}-03`, merchant: 'รถไฟฟ้า B' }
    ];
    stateMod.state.expenseSettings = [
      buildSavingsGoalPayload({
        planId: 'goal_b',
        name: 'เป้าหมายของ B',
        targetAmount: 10000,
        items: []
      })
    ];
    expenseMod.resetExpenseState();
    expenseMod.renderExpense();

    root.querySelector('[data-ex-tab="budgets"]').click();
    const budB = root.querySelector('#ex-budget-planner').innerHTML;
    expect(budB).not.toContain('2,300');
    expect(budB).not.toContain('เป้าหมายของ A');

    root.querySelector('[data-bp-subtab="goals"]').click();
    const goalB = root.querySelector('#ex-budget-planner').innerHTML;
    expect(goalB).toContain('เป้าหมายของ B');
    expect(goalB).not.toContain('เป้าหมายของ A');
  });

  it('navigates budget months with previous/next controls', () => {
    root.querySelector('[data-ex-tab="budgets"]').click();
    const initialTitle = root.querySelector('#ex-budget-planner').innerHTML;
    root.querySelector('[data-bp-month-shift="-1"]').click();
    const prevTitle = root.querySelector('#ex-budget-planner').innerHTML;
    expect(prevTitle).not.toBe(initialTitle);
    // Previous month has no month-specific override -> should show empty state
    expect(prevTitle).toContain('ยังไม่ได้ตั้งงบประมาณ');
  });
});
