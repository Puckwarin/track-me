import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  buildFinanceDashboardData,
  getTransactionTitle,
  normalizeFinanceCategoryLabel,
  resolveFinancePeriod
} from './financeAnalytics.js';
import { buildFinanceDashboardHtml } from './financeDashboard.js';
import { state, bumpAuthEpoch, resetCoreState, runAccountResetHooks } from './state.js';
import { getPreviewCollection, initPreviewStore, resetPreviewStore } from './preview.js';
import { mountExpense, renderExpense, resetExpenseState } from './expense.js';
import { syncState } from './sync.js';

function makeFakeDom() {
  const listeners = new Map();
  class FakeEl {
    constructor(tag = 'div') {
      this.tagName = tag.toUpperCase();
      this.children = [];
      this.parentNode = null;
      this.dataset = {};
      this.attributes = new Map();
      this.style = {};
      this.value = '';
      this.open = false;
      this.disabled = false;
      this.checked = false;
      this.isConnected = true;
      this._innerHTML = '';
      this._textContent = '';
      this.classList = {
        _set: new Set(),
        add: (...c) => c.forEach(x => x && this.classList._set.add(x)),
        remove: (...c) => c.forEach(x => this.classList._set.delete(x)),
        contains: x => this.classList._set.has(x),
        toggle: (x, force) => {
          const next = force !== undefined ? Boolean(force) : !this.classList._set.has(x);
          if (next) this.classList._set.add(x);
          else this.classList._set.delete(x);
          return next;
        }
      };
      this.id = '';
    }
    set className(v) {
      this.classList._set = new Set(String(v || '').split(/\s+/).filter(Boolean));
    }
    get className() { return [...this.classList._set].join(' '); }
    set innerHTML(v) {
      this._innerHTML = String(v || '');
      this._textContent = this._innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    }
    get innerHTML() { return this._innerHTML; }
    set textContent(v) { this._textContent = String(v ?? ''); }
    get textContent() { return this._textContent; }
    setAttribute(k, v) { this.attributes.set(k, String(v)); }
    getAttribute(k) { return this.attributes.get(k) ?? null; }
    addEventListener(type, fn) {
      const list = listeners.get(type) || [];
      list.push(fn);
      listeners.set(type, list);
    }
    dispatchEvent() {}
    querySelector(sel) {
      if (sel.startsWith('#')) {
        const targetId = sel.slice(1);
        const match = this._innerHTML.includes(`id="${targetId}"`);
        return match ? makeElementStub(targetId) : null;
      }
      return null;
    }
    querySelectorAll() { return []; }
    scrollIntoView() {}
    focus() {}
    closest() { return null; }
  }

  const stubCache = new Map();
  function makeElementStub(id) {
    if (!stubCache.has(id)) {
      const el = new FakeEl('div');
      el.id = id;
      stubCache.set(id, el);
    }
    return stubCache.get(id);
  }

  return { FakeEl, stubCache, listeners };
}

describe('financeAnalytics — period resolution', () => {
  it('resolves today, week, month, prev_month, and custom ranges consistently', () => {
    const today = '2026-12-15'; // Tuesday

    const pToday = resolveFinancePeriod('today', { today });
    expect(pToday).toMatchObject({ valid: true, start: '2026-12-15', end: '2026-12-15', compareStart: '2026-12-14', compareEnd: '2026-12-14', days: 1 });

    const pWeek = resolveFinancePeriod('week', { today });
    expect(pWeek).toMatchObject({ valid: true, start: '2026-12-14', end: '2026-12-20', compareStart: '2026-12-07', compareEnd: '2026-12-08', days: 2 });

    const pMonth = resolveFinancePeriod('month', { today, selectedMonth: '2026-12' });
    expect(pMonth).toMatchObject({ valid: true, start: '2026-12-01', end: '2026-12-31', compareStart: '2026-11-01', compareEnd: '2026-11-15', days: 15, budgetMonth: '2026-12' });

    const pPrev = resolveFinancePeriod('prev_month', { today, selectedMonth: '2026-12' });
    expect(pPrev).toMatchObject({ valid: true, start: '2026-11-01', end: '2026-11-30', compareStart: '2026-10-01', compareEnd: '2026-10-31', days: 30, budgetMonth: '2026-11' });

    const pCustom = resolveFinancePeriod('custom', { today, customStart: '2026-12-01', customEnd: '2026-12-10' });
    expect(pCustom).toMatchObject({ valid: true, start: '2026-12-01', end: '2026-12-10', compareStart: '2026-11-21', compareEnd: '2026-11-30', days: 10, granularity: 'daily' });

    const pLong = resolveFinancePeriod('custom', { today, customStart: '2026-01-01', customEnd: '2026-06-30' });
    expect(pLong).toMatchObject({ valid: true, granularity: 'monthly' });
  });

  it('rejects invalid, empty, reversed, or oversized custom date ranges', () => {
    expect(resolveFinancePeriod('custom', { customStart: '', customEnd: '2026-12-10' }).valid).toBe(false);
    expect(resolveFinancePeriod('custom', { customStart: '2026-12-20', customEnd: '2026-12-10' }).valid).toBe(false);
    expect(resolveFinancePeriod('custom', { customStart: '2023-01-01', customEnd: '2026-12-10' }).valid).toBe(false);
  });
});

describe('financeAnalytics — calculations, breakdown, recent transactions, insights', () => {
  const sampleRecords = [
    // Current month (Dec 2026, elapsed through Dec 15)
    { id: 't1', date: '2026-12-01', time: '09:00', type: 'income', amount: 30000, category: 'เงินเดือน', merchant: 'บริษัท เอ' },
    { id: 't2', date: '2026-12-02', time: '12:15', type: 'expense', amount: 120.5, category: 'อาหาร', merchant: 'ข้าวมันไก่' },
    { id: 't3', date: '2026-12-05', time: '08:30', type: 'expense', amount: 45.25, category: 'food', payee: 'ร้านข้าวแกง' },
    { id: 't4', date: '2026-12-06', time: '10:00', type: 'transfer', amount: 5000, category: 'โอนระหว่างบัญชี', merchant: 'บัญชีออมทรัพย์' },
    { id: 't5', date: '2026-12-12', time: '18:00', type: 'expense', amount: 800, category: 'เดินทาง', merchant: 'เติมน้ำมัน' },
    { id: 't6', date: '2026-12-14', time: '15:00', type: 'expense', amount: 234.25, category: 'เครื่องดื่ม/คาเฟ่', merchant: 'Cafe' },
    // Same elapsed range in previous month (Nov 1 - Nov 15)
    { id: 'p1', date: '2026-11-01', type: 'income', amount: 30000, category: 'เงินเดือน', merchant: 'บริษัท เอ' },
    { id: 'p2', date: '2026-11-05', type: 'expense', amount: 1000, category: 'เดินทาง', merchant: 'BTS' },
    // Out-of-range record in Nov 28 (must NOT enter comparison for partial Dec 1–15)
    { id: 'p3', date: '2026-11-28', type: 'expense', amount: 9000, category: 'ช้อปปิ้ง', merchant: 'Shopee' }
  ];

  it('computes exact totals, excludes transfers, normalizes demo categories, and sorts breakdown descending', () => {
    const data = buildFinanceDashboardData(sampleRecords, {
      periodKey: 'month',
      today: '2026-12-15',
      selectedMonth: '2026-12'
    });

    expect(data.valid).toBe(true);
    expect(data.summary.income).toBe(30000);
    expect(data.summary.expense).toBe(1200);
    expect(data.summary.net).toBe(28800);
    expect(data.summary.transferCount).toBe(1);
    expect(data.summary.count).toBe(5);
    expect(data.summary.expenseToIncomeRatioPct).toBe(4);
    expect(data.summary.savingsRatePct).toBe(96);

    // Fair elapsed-day comparison: Nov 1–15 only (1000, NOT 10000)
    expect(data.previous.expense).toBe(1000);
    expect(data.previous.expenseDelta).toBe(200);
    expect(data.previous.expenseDeltaPct).toBe(20);

    // Spending breakdown merges Thai 'อาหาร' + demo English 'food'
    expect(data.spendingBreakdown).toEqual([
      expect.objectContaining({ category: 'เดินทาง', amount: 800, count: 1, sharePct: 66.7 }),
      expect.objectContaining({ category: 'เครื่องดื่ม/คาเฟ่', amount: 234.25, count: 1, sharePct: 19.5 }),
      expect.objectContaining({ category: 'อาหาร', amount: 165.75, count: 2, sharePct: 13.8 })
    ]);

    // Recent transactions sorted newest first
    expect(data.recentTransactions.map(t => t.id)).toEqual(['t6', 't5', 't4', 't3', 't2', 't1']);
    expect(data.recentTransactions[3].title).toBe('ร้านข้าวแกง');
    expect(data.recentTransactions[3].categoryLabel).toBe('อาหาร');
  });

  it('generates real-data insights only and omits ratio/comparison when baseline is zero', () => {
    const onlyExpense = [
      { id: 'x1', date: '2026-12-10', type: 'expense', amount: 500, category: 'อาหาร', merchant: 'ร้าน ก' }
    ];
    const data = buildFinanceDashboardData(onlyExpense, {
      periodKey: 'month',
      today: '2026-12-15',
      selectedMonth: '2026-12'
    });
    expect(data.summary.expenseToIncomeRatioPct).toBeNull();
    expect(data.previous.expenseDeltaPct).toBeNull();
    expect(data.insights.map(i => i.id)).toEqual(['top_category', 'missing_income']);
    expect(data.insights[0].detail).toContain('฿500');
    expect(data.insights[0].detail).toContain('100%');
  });

  it('handles empty record lists gracefully without fabricating numbers', () => {
    const data = buildFinanceDashboardData([], { periodKey: 'week', today: '2026-12-15' });
    expect(data.valid).toBe(true);
    expect(data.hasAnyData).toBe(false);
    expect(data.summary.income).toBe(0);
    expect(data.summary.expense).toBe(0);
    expect(data.summary.net).toBe(0);
    expect(data.spendingBreakdown).toEqual([]);
    expect(data.recentTransactions).toEqual([]);
    expect(data.insights).toEqual([]);
  });

  it('builds readable Thai category labels and titles for both live and demo shapes', () => {
    expect(normalizeFinanceCategoryLabel('transport', 'expense')).toBe('เดินทาง');
    expect(normalizeFinanceCategoryLabel('salary', 'income')).toBe('เงินเดือน');
    expect(normalizeFinanceCategoryLabel('custom', 'transfer')).toBe('โอนระหว่างบัญชี');
    expect(getTransactionTitle({ payee: 'BTS', category: 'transport', type: 'expense' })).toBe('BTS');
    expect(getTransactionTitle({ merchant: '   ', payee: 'ร้านข้าวแกง', title: 'Old', note: 'เที่ยง', category: 'food', type: 'expense' })).toBe('ร้านข้าวแกง');
    expect(getTransactionTitle({ merchant: '7-Eleven', payee: 'ignored', category: 'อาหาร', type: 'expense' })).toBe('7-Eleven');
    expect(getTransactionTitle({ merchant: '', payee: '', title: 'ค่าเน็ตบ้าน', note: 'รายเดือน', category: 'bills', type: 'expense' })).toBe('ค่าเน็ตบ้าน');
    expect(getTransactionTitle({ merchant: '', payee: '', title: '', note: 'จ่ายค่าจอดรถ', category: 'transport', type: 'expense' })).toBe('จ่ายค่าจอดรถ');
    expect(getTransactionTitle({ category: 'transport', type: 'expense' })).toBe('เดินทาง');
    expect(getTransactionTitle({ merchant: '=1+1', type: 'expense' })).toBe('=1+1');

    const escapedHtml = buildFinanceDashboardHtml({
      records: [
        { id: 'xss', date: '2026-12-10', type: 'expense', amount: 100, category: 'อาหาร', payee: '<script>alert(1)</script>' }
      ],
      periodKey: 'month',
      today: '2026-12-15',
      selectedMonth: '2026-12'
    });
    expect(escapedHtml).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(escapedHtml).not.toContain('<script>alert(1)</script>');
  });
});

describe('financeDashboard HTML rendering & states', () => {
  it('renders loading, sync error, invalid custom range, and empty states clearly', () => {
    const loadingHtml = buildFinanceDashboardHtml({ isLoading: true });
    expect(loadingHtml).toContain('กำลังโหลดภาพรวมการเงิน');

    const errorHtml = buildFinanceDashboardHtml({ records: [], syncError: 'permission-denied' });
    expect(errorHtml).toContain('โหลดข้อมูลการเงินไม่สำเร็จ');
    expect(errorHtml).toContain('permission-denied');

    const invalidCustomHtml = buildFinanceDashboardHtml({
      records: [],
      periodKey: 'custom',
      customStart: '2026-12-20',
      customEnd: '2026-12-10'
    });
    expect(invalidCustomHtml).toContain('วันที่เริ่มต้นต้องไม่มากกว่าวันที่สิ้นสุด');

    const emptyHtml = buildFinanceDashboardHtml({
      records: [],
      periodKey: 'today',
      today: '2026-12-15'
    });
    expect(emptyHtml).toContain('ยังไม่มีรายการในวันนี้');
    expect(emptyHtml).toContain('data-fin-add="expense"');
    expect(emptyHtml).toContain('data-fin-add="income"');
  });

  it('renders KPI cards, chart toggle, clickable category breakdown, recent edit links, and insights', () => {
    const html = buildFinanceDashboardHtml({
      records: [
        { id: 'i1', date: '2026-12-01', time: '09:00', type: 'income', amount: 25000, category: 'เงินเดือน', merchant: 'บริษัท' },
        { id: 'e1', date: '2026-12-05', time: '12:00', type: 'expense', amount: 500, category: 'อาหาร', merchant: 'ร้านข้าว' },
        { id: 'e2', date: '2026-12-08', time: '18:00', type: 'expense', amount: 1500, category: 'เดินทาง', merchant: 'BTS' }
      ],
      periodKey: 'month',
      chartMode: 'compare',
      today: '2026-12-15',
      selectedMonth: '2026-12'
    });

    expect(html).toContain('id="ex-summary"');
    expect(html).toContain('id="ex-breakdown"');
    expect(html).toContain('data-fin-period="today"');
    expect(html).toContain('data-fin-period="week"');
    expect(html).toContain('data-fin-period="month"');
    expect(html).toContain('data-fin-period="prev_month"');
    expect(html).toContain('data-fin-period="custom"');
    expect(html).toContain('data-fin-chart="net"');
    expect(html).toContain('data-fin-drill-cat="เดินทาง"');
    expect(html).toContain('data-fin-edit="e2"');
    expect(html).toContain('data-fin-view-all');
    expect(html).toContain('หมวดใช้จ่ายสูงสุด: เดินทาง');
    expect(html).toContain('75%');
  });

  it('renders net trend SVG when chartMode is net', () => {
    const html = buildFinanceDashboardHtml({
      records: [
        { id: 'i1', date: '2026-12-01', type: 'income', amount: 1000, category: 'เงินเดือน' },
        { id: 'e1', date: '2026-12-02', type: 'expense', amount: 400, category: 'อาหาร' }
      ],
      periodKey: 'month',
      chartMode: 'net',
      today: '2026-12-15',
      selectedMonth: '2026-12'
    });
    expect(html).toContain('กราฟแนวโน้มยอดสุทธิ');
    expect(html).toContain('สุทธิเป็นบวก');
  });
});

describe('account isolation in expense dashboard state', () => {
  const prevUid = state.uid;
  const prevExpenses = state.expenses;
  const prevLoaded = state.loaded;
  const prevSyncErr = syncState.error;

  beforeEach(() => {
    resetCoreState();
    syncState.error = null;
  });

  afterEach(() => {
    resetPreviewStore();
    state.isPreview = false;
    state.uid = prevUid;
    state.expenses = prevExpenses;
    state.loaded = prevLoaded;
    syncState.error = prevSyncErr;
    resetExpenseState();
  });

  it('clears dashboard data and prevents Account A records from appearing under Account B', () => {
    const { FakeEl } = makeFakeDom();
    const prevDoc = globalThis.document;
    globalThis.document = {
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => new FakeEl('div')
    };

    try {
      // Account A data
      state.uid = 'acct-a';
      bumpAuthEpoch();
      state.loaded.expenses = true;
      state.expenses = [
        { id: 'a1', date: '2026-12-10', type: 'expense', amount: 9999, category: 'ช้อปปิ้ง', merchant: 'ความลับบัญชี A' }
      ];

      const htmlA = buildFinanceDashboardHtml({ records: state.expenses, periodKey: 'month', today: '2026-12-15', selectedMonth: '2026-12' });
      expect(htmlA).toContain('ความลับบัญชี A');

      // Switch to Account B via reset hooks (mirrors real sign-out / switch flow)
      bumpAuthEpoch();
      resetCoreState();
      runAccountResetHooks();
      state.uid = 'acct-b';
      state.loaded.expenses = true;
      state.expenses = [
        { id: 'b1', date: '2026-12-11', type: 'expense', amount: 150, category: 'อาหาร', merchant: 'ก๋วยเตี๋ยวบัญชี B' }
      ];

      const htmlB = buildFinanceDashboardHtml({ records: state.expenses, periodKey: 'month', today: '2026-12-15', selectedMonth: '2026-12' });
      expect(htmlB).toContain('ก๋วยเตี๋ยวบัญชี B');
      expect(htmlB).not.toContain('ความลับบัญชี A');
      expect(htmlB).not.toContain('9,999');

      // Preview mode works cleanly without leaking Account B
      resetCoreState();
      runAccountResetHooks();
      state.isPreview = true;
      state.uid = '__preview__';
      initPreviewStore('2026-12-15');
      state.expenses = getPreviewCollection('expense_records');
      state.loaded.expenses = true;
      const htmlPreview = buildFinanceDashboardHtml({
        records: state.expenses,
        periodKey: 'month',
        today: '2026-12-15',
        selectedMonth: '2026-12'
      });
      expect(htmlPreview).not.toContain('ความลับบัญชี A');
      expect(htmlPreview).not.toContain('ก๋วยเตี๋ยวบัญชี B');
      expect(typeof mountExpense).toBe('function');
      expect(typeof renderExpense).toBe('function');
    } finally {
      globalThis.document = prevDoc;
    }
  });
});
