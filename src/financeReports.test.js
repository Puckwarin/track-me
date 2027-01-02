import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildCategoryComparison,
  buildFinancialReportData,
  buildPeriodComparisonMetric,
  resolveReportPeriod,
  summarizeReportTotals
} from './financeReportsAnalytics.js';
import { buildFinanceReportsHtml } from './financeReports.js';

describe('Reports Analytics — resolveReportPeriod', () => {
  it('resolves partial this_month with fair same-elapsed-days comparison', () => {
    const p = resolveReportPeriod('this_month', { today: '2026-04-15', selectedMonth: '2026-04' });
    expect(p.valid).toBe(true);
    expect(p.start).toBe('2026-04-01');
    expect(p.end).toBe('2026-04-15');
    expect(p.compareStart).toBe('2026-03-01');
    expect(p.compareEnd).toBe('2026-03-15');
    expect(p.days).toBe(15);
    expect(p.granularity).toBe('daily');
    expect(p.isPartial).toBe(true);
  });

  it('resolves last_month against two months prior', () => {
    const p = resolveReportPeriod('last_month', { today: '2026-04-15', selectedMonth: '2026-04' });
    expect(p.valid).toBe(true);
    expect(p.start).toBe('2026-03-01');
    expect(p.end).toBe('2026-03-31');
    expect(p.compareStart).toBe('2026-02-01');
    expect(p.compareEnd).toBe('2026-02-28');
    expect(p.granularity).toBe('daily');
  });

  it('resolves last_3_months with weekly buckets and prior 3-month comparison', () => {
    const p = resolveReportPeriod('last_3_months', { today: '2026-04-15', selectedMonth: '2026-04' });
    expect(p.valid).toBe(true);
    expect(p.start).toBe('2026-02-01');
    expect(p.end).toBe('2026-04-15');
    expect(p.compareStart).toBe('2025-11-01');
    expect(p.compareEnd).toBe('2026-01-15');
    expect(p.granularity).toBe('weekly');
  });

  it('resolves this_year with monthly buckets and clamps leap-day safely', () => {
    const p = resolveReportPeriod('this_year', { today: '2024-02-29', selectedMonth: '2024-02' });
    expect(p.valid).toBe(true);
    expect(p.start).toBe('2024-01-01');
    expect(p.end).toBe('2024-02-29');
    expect(p.compareStart).toBe('2023-01-01');
    expect(p.compareEnd).toBe('2023-02-28');
    expect(p.granularity).toBe('monthly');
  });

  it('validates custom ranges strictly (missing, non-calendar, reversed, >731 days)', () => {
    expect(resolveReportPeriod('custom', { customStart: '', customEnd: '2026-04-10' }).valid).toBe(false);
    expect(resolveReportPeriod('custom', { customStart: '2026-02-31', customEnd: '2026-03-05' }).valid).toBe(false);
    expect(resolveReportPeriod('custom', { customStart: '2026-04-10', customEnd: '2026-04-01' }).valid).toBe(false);
    expect(resolveReportPeriod('custom', { customStart: '2023-01-01', customEnd: '2026-01-01' }).valid).toBe(false);

    const ok = resolveReportPeriod('custom', { customStart: '2026-04-01', customEnd: '2026-04-10' });
    expect(ok.valid).toBe(true);
    expect(ok.days).toBe(10);
    expect(ok.compareStart).toBe('2026-03-22');
    expect(ok.compareEnd).toBe('2026-03-31');
    expect(ok.granularity).toBe('daily');
  });
});

describe('Reports Analytics — totals, transfers, and safe zero-denominator deltas', () => {
  it('excludes transfers from income, expense, net, and ratios while tracking them separately', () => {
    const rows = [
      { id: '1', type: 'income', amount: 30000, date: '2026-04-01', category: 'เงินเดือน' },
      { id: '2', type: 'expense', amount: 12000, date: '2026-04-05', category: 'อาหาร' },
      { id: '3', type: 'transfer', amount: 50000, date: '2026-04-06', category: 'โอนระหว่างบัญชี' },
      { id: '4', type: 'transfer', amount: 5000, date: '2026-04-07', category: 'โอนระหว่างบัญชี' }
    ];
    const s = summarizeReportTotals(rows, 10);
    expect(s.income).toBe(30000);
    expect(s.expense).toBe(12000);
    expect(s.net).toBe(18000);
    expect(s.transferTotal).toBe(55000);
    expect(s.transferCount).toBe(2);
    expect(s.expenseToIncomeRatioPct).toBe(40);
    expect(s.savingsRatePct).toBe(60);
    expect(s.avgDailyExpense).toBe(1200);
    expect(s.count).toBe(2);
    expect(s.totalRows).toBe(4);
  });

  it('never computes misleading percentage when previous denominator is zero', () => {
    const mZero = buildPeriodComparisonMetric(500, 0);
    expect(mZero.delta).toBe(500);
    expect(mZero.deltaPct).toBeNull();

    const mBothZero = buildPeriodComparisonMetric(0, 0);
    expect(mBothZero.delta).toBe(0);
    expect(mBothZero.deltaPct).toBeNull();

    const mValid = buildPeriodComparisonMetric(1200, 1000);
    expect(mValid.delta).toBe(200);
    expect(mValid.deltaPct).toBe(20);
  });
});

describe('Reports Analytics — categories, normalization, trends, and insights', () => {
  it('ranks expense and income categories, normalizes demo English keys, and excludes transfers', () => {
    const current = [
      { type: 'expense', amount: 800, category: 'food', date: '2026-04-02' },
      { type: 'expense', amount: 200, category: 'อาหาร', date: '2026-04-03' },
      { type: 'expense', amount: 400, category: 'transport', date: '2026-04-04' },
      { type: 'income', amount: 25000, category: 'salary', date: '2026-04-01' },
      { type: 'transfer', amount: 9000, category: 'โอนระหว่างบัญชี', date: '2026-04-05' }
    ];
    const prev = [
      { type: 'expense', amount: 500, category: 'อาหาร', date: '2026-03-02' },
      { type: 'expense', amount: 300, category: 'สุขภาพ', date: '2026-03-03' }
    ];

    const exp = buildCategoryComparison(current, prev, { type: 'expense' });
    expect(exp.total).toBe(1400);
    expect(exp.previousTotal).toBe(800);
    expect(exp.items.map(i => i.category)).toEqual(['อาหาร', 'เดินทาง']);
    expect(exp.items[0].currentAmount).toBe(1000);
    expect(exp.items[0].previousAmount).toBe(500);
    expect(exp.items[0].delta).toBe(500);
    expect(exp.items[0].deltaPct).toBe(100);
    expect(exp.items[0].rawCategories).toContain('food');
    expect(exp.items[0].rawCategories).toContain('อาหาร');
    expect(exp.items[1].trend).toBe('new');
    expect(exp.items[1].deltaPct).toBeNull();
    expect(exp.goneCategories.map(g => g.category)).toEqual(['สุขภาพ']);

    const inc = buildCategoryComparison(current, prev, { type: 'income' });
    expect(inc.total).toBe(25000);
    expect(inc.items).toHaveLength(1);
    expect(inc.items[0].category).toBe('เงินเดือน');
    expect(inc.items[0].rawCategories).toContain('salary');
  });

  it('produces factual Thai insights and handles empty/insufficient data cleanly', () => {
    const empty = buildFinancialReportData([], { periodKey: 'this_month', today: '2026-04-15' });
    expect(empty.valid).toBe(true);
    expect(empty.hasAnyData).toBe(false);
    expect(empty.isInsufficientForTrend).toBe(true);
    expect(empty.insights).toEqual([]);

    const oneDay = buildFinancialReportData(
      [{ type: 'expense', amount: 250, category: 'อาหาร', date: '2026-04-10' }],
      { periodKey: 'this_month', today: '2026-04-15' }
    );
    expect(oneDay.hasAnyData).toBe(true);
    expect(oneDay.isInsufficientForTrend).toBe(true);
    expect(oneDay.insights.some(i => i.id === 'top_spending_category')).toBe(true);
    expect(oneDay.insights.some(i => i.id === 'no_prev_expense_baseline')).toBe(true);
    expect(oneDay.insights.some(i => i.id === 'missing_income')).toBe(true);

    const populated = buildFinancialReportData([
      { type: 'income', amount: 20000, category: 'เงินเดือน', date: '2026-04-01' },
      { type: 'expense', amount: 600, category: 'อาหาร', date: '2026-04-02' },
      { type: 'expense', amount: 1200, category: 'ช้อปปิ้ง', date: '2026-04-12' },
      { type: 'transfer', amount: 3000, category: 'โอนระหว่างบัญชี', date: '2026-04-05' },
      { type: 'expense', amount: 500, category: 'อาหาร', date: '2026-03-02' },
      { type: 'expense', amount: 400, category: 'ช้อปปิ้ง', date: '2026-03-10' }
    ], { periodKey: 'this_month', today: '2026-04-15' });

    expect(populated.isInsufficientForTrend).toBe(false);
    expect(populated.summary.transferCount).toBe(1);
    expect(populated.summary.transferTotal).toBe(3000);
    expect(populated.comparison.expense.delta).toBe(900);
    expect(populated.comparison.expense.deltaPct).toBe(100);
    expect(populated.insights.some(i => i.id === 'category_increase')).toBe(true);
    expect(populated.insights.some(i => i.id === 'total_expense_change')).toBe(true);
    // Ensure net comparison hides misleading % when previous net is negative
    expect(populated.comparison.net.deltaPct).toBeNull();
  });

  it('builds monthVsLastMonth highlight when viewing last_3_months', () => {
    const records = [
      { type: 'expense', amount: 1000, category: 'อาหาร', date: '2026-04-02' },
      { type: 'expense', amount: 800, category: 'อาหาร', date: '2026-03-02' },
      { type: 'income', amount: 10000, category: 'เงินเดือน', date: '2026-04-01' }
    ];
    const data = buildFinancialReportData(records, {
      periodKey: 'last_3_months',
      today: '2026-04-15',
      selectedMonth: '2026-04'
    });
    expect(data.monthVsLastMonth).not.toBeNull();
    expect(data.monthVsLastMonth.expense.current).toBe(1000);
    expect(data.monthVsLastMonth.expense.previous).toBe(800);
    expect(data.monthVsLastMonth.expense.deltaPct).toBe(25);
  });
});

describe('Reports UI HTML rendering states', () => {
  it('renders loading, sync-error, sync-warning, invalid range, and empty states cleanly', () => {
    const loadingHtml = buildFinanceReportsHtml({ isLoading: true });
    expect(loadingHtml).toContain('กำลังคำนวณรายงาน');

    const errHtml = buildFinanceReportsHtml({ syncError: 'network-down', records: [] });
    expect(errHtml).toContain('โหลดข้อมูลรายงานไม่สำเร็จ');
    expect(errHtml).toContain('network-down');

    const warnHtml = buildFinanceReportsHtml({
      syncError: 'offline',
      today: '2026-04-15',
      records: [{ type: 'expense', amount: 300, category: 'อาหาร', date: '2026-04-02' }]
    });
    expect(warnHtml).toContain('fin-sync-warn');
    expect(warnHtml).toContain('offline');

    const invalidHtml = buildFinanceReportsHtml({
      periodKey: 'custom',
      customStart: '2026-04-20',
      customEnd: '2026-04-10',
      today: '2026-04-15'
    });
    expect(invalidHtml).toContain('วันที่เริ่มต้นต้องไม่มากกว่าวันที่สิ้นสุด');

    const emptyHtml = buildFinanceReportsHtml({ records: [], today: '2026-04-15' });
    expect(emptyHtml).toContain('ยังไม่มีข้อมูลในเดือนนี้');
  });

  it('renders populated reports with chart modes, income category view, and transfer exclusion note', () => {
    const records = [
      { type: 'income', amount: 25000, category: 'เงินเดือน', date: '2026-04-01' },
      { type: 'expense', amount: 1200, category: 'อาหาร', date: '2026-04-02' },
      { type: 'expense', amount: 900, category: 'เดินทาง', date: '2026-04-10' },
      { type: 'transfer', amount: 4000, category: 'โอนระหว่างบัญชี', date: '2026-04-03' }
    ];

    const compareHtml = buildFinanceReportsHtml({ records, chartMode: 'compare', today: '2026-04-15' });
    expect(compareHtml).toContain('โอนระหว่างบัญชี (แยก)');
    expect(compareHtml).toContain('4,000');
    expect(compareHtml).toContain('ไม่นับรายการโอน');
    expect(compareHtml).toContain('กราฟแนวโน้มรายรับและรายจ่าย');
    expect(compareHtml).toContain('ตารางเปรียบเทียบช่วงเวลา');
    expect(compareHtml).toContain('ข้อเท็จจริงจากตัวเลขในช่วงนี้');
    expect(compareHtml).toContain('ไม่มีข้อมูลช่วงก่อน');

    const netHtml = buildFinanceReportsHtml({ records, chartMode: 'net', today: '2026-04-15' });
    expect(netHtml).toContain('กราฟแนวโน้มกระแสเงินสดสุทธิ');

    const prevExpHtml = buildFinanceReportsHtml({ records, chartMode: 'prev_expense', today: '2026-04-15' });
    expect(prevExpHtml).toContain('กราฟเปรียบเทียบรายจ่ายกับช่วงก่อนหน้า');

    const incCatHtml = buildFinanceReportsHtml({ records, categoryMode: 'income', today: '2026-04-15' });
    expect(incCatHtml).toContain('เงินเดือน');
    expect(incCatHtml).toContain('data-rep-drill-type="income"');
  });
});

// ---- Minimal DOM integration for Reports tab, drill-down & Account A/B isolation ----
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

describe('Reports tab DOM integration, drill-down, and Account A/B isolation', () => {
  let expenseMod;
  let stateMod;
  let root;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-15T12:00:00Z'));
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
      { id: 'a1', type: 'income', amount: 20000, category: 'เงินเดือน', date: '2026-04-01', merchant: 'บริษัท A' },
      { id: 'a2', type: 'expense', amount: 1500, category: 'อาหาร', date: '2026-04-02', merchant: 'ร้านอาหาร A' },
      { id: 'a3', type: 'transfer', amount: 5000, category: 'โอนระหว่างบัญชี', date: '2026-04-03', merchant: 'โอน A' }
    ];
    stateMod.state.expenseSettings = [];
    root = new MiniElement('div', doc);
    root.isConnected = true;
    expenseMod.mountExpense(root);
  });

  afterEach(() => {
    expenseMod?.resetExpenseState?.();
    vi.useRealTimers();
    delete globalThis.Element;
    delete globalThis.document;
    delete globalThis.window;
    delete globalThis.localStorage;
    delete globalThis.getComputedStyle;
  });

  it('switches to Reports tab, renders data, drills down to History by category, and isolates Account B', () => {
    // Set manual History filters before drilling down from Reports
    root.querySelector('#ex-filter-type').value = 'income';
    root.querySelector('#ex-search').value = 'บริษัท';

    const repTab = root.querySelector('[data-ex-tab="reports"]');
    expect(repTab).not.toBeNull();
    repTab.click();
    expect(root.querySelector('#ex-panel-reports').getAttribute('role')).toBe('tabpanel');
    expect(root.querySelector('#ex-panel-reports').getAttribute('aria-labelledby')).toBe('ex-subtab-reports');
    expect(root.querySelector('#ex-tab-summary').getAttribute('aria-controls')).toBe('ex-panel-reports');
    expect(root.querySelector('#ex-panel-reports').classList.contains('hidden')).toBe(false);
    expect(root.querySelector('#ex-panel-history').classList.contains('hidden')).toBe(true);

    const repHtml = root.querySelector('#ex-finance-reports').innerHTML;
    expect(repHtml).toContain('1,500');
    expect(repHtml).toContain('5,000');
    expect(repHtml).toContain('อาหาร');

    // Switch chart mode to previous-period comparison
    root.querySelector('[data-rep-chart="prev_expense"]').click();
    expect(root.querySelector('#ex-finance-reports').innerHTML).toContain('เปรียบเทียบรายจ่ายกับช่วงก่อนหน้า');

    // Switch category mode to income and drill down
    root.querySelector('[data-rep-cat-mode="income"]').click();
    const incDrillBtn = root.querySelector('[data-rep-drill-cat="เงินเดือน"]');
    expect(incDrillBtn).not.toBeNull();
    expect(incDrillBtn.dataset.repDrillType).toBe('income');
    incDrillBtn.click();
    expect(root.querySelector('#ex-panel-history').classList.contains('hidden')).toBe(false);
    expect(root.querySelector('#ex-filter-type').value).toBe('income');
    expect(root.querySelector('#ex-list').innerHTML).toContain('บริษัท A');
    expect(root.querySelector('#ex-list').innerHTML).not.toContain('ร้านอาหาร A');

    // Chained drill down from expense category into History
    repTab.click();
    root.querySelector('[data-rep-cat-mode="expense"]').click();
    const drillBtn = root.querySelector('[data-rep-drill-cat="อาหาร"]');
    expect(drillBtn).not.toBeNull();
    drillBtn.click();
    expect(root.querySelector('#ex-panel-history').classList.contains('hidden')).toBe(false);
    expect(root.querySelector('#ex-filter-type').value).toBe('expense');
    expect(root.querySelector('#ex-list').innerHTML).toContain('ร้านอาหาร A');
    expect(root.querySelector('#ex-list').innerHTML).not.toContain('บริษัท A');

    // Return via drill-back: Reports chart mode and prior manual History filters are preserved
    const backBtn = root.querySelector('[data-ex-drill-back="reports"]');
    expect(backBtn).not.toBeNull();
    backBtn.click();
    expect(root.querySelector('#ex-panel-reports').classList.contains('hidden')).toBe(false);
    expect(root.querySelector('#ex-finance-reports').innerHTML).toContain('เปรียบเทียบรายจ่ายกับช่วงก่อนหน้า');
    expect(root.querySelector('#ex-filter-type').value).toBe('income');
    expect(root.querySelector('#ex-search').value).toBe('บริษัท');

    // Switch Account A -> Account B via resetExpenseState()
    stateMod.state.uid = 'user-b';
    stateMod.state.expenses = [
      { id: 'b1', type: 'expense', amount: 300, category: 'เดินทาง', date: '2026-04-02', merchant: 'รถไฟฟ้า B' }
    ];
    expenseMod.resetExpenseState();
    expenseMod.renderExpense();

    const afterHtml = root.querySelector('#ex-finance-reports').innerHTML;
    expect(afterHtml).toContain('เดินทาง');
    expect(afterHtml).not.toContain('1,500');
    expect(afterHtml).not.toContain('5,000');
  });
});
