import { describe, expect, it } from 'vitest';
import { GROUPS } from './categories.js';
import {
  advanceRecurringDate,
  buildExpenseMonthCsvRows,
  calculateExpenseBudgets,
  detectRecurringExpenses,
  estimateMonthlyRecurringTotal,
  resolveExpenseDetail,
  suggestExpenseCategory
} from './expenseLogic.js';
import { toCsv } from './util.js';

const expenseCategories = ['อาหาร', 'เครื่องดื่ม/คาเฟ่', 'เดินทาง', 'รถยนต์/ภาษี', 'บิล/ค่าใช้จ่ายประจำ', 'ค่าโทรศัพท์', 'อื่น ๆ'];
const incomeCategories = ['เงินเดือน', 'อื่น ๆ'];

describe('expense logic', () => {
  it('gives expense its own top-level navigation group separate from Care', () => {
    expect(GROUPS.expense).toEqual(['expense']);
    expect(GROUPS.care).not.toContain('expense');
  });

  it('uses the latest matching learned rule only when its category fits the transaction type', () => {
    const rules = [
      { keyword: 'cafe', category: 'อาหาร' },
      { keyword: 'Cafe', category: 'เดินทาง' }
    ];
    expect(suggestExpenseCategory({ type: 'expense', merchant: 'Cafe Amazon' }, rules, expenseCategories, incomeCategories)).toBe('เดินทาง');
    expect(suggestExpenseCategory({ type: 'income', merchant: 'Cafe refund' }, rules, expenseCategories, incomeCategories)).toBe('โอนเข้า/คืนเงิน');
    expect(suggestExpenseCategory({ type: 'transfer', merchant: 'Cafe' }, rules, expenseCategories, incomeCategories)).toBeNull();
  });

  it('suggests category automatically from historical expense records when no explicit rule exists', () => {
    const history = [
      { type: 'expense', merchant: 'ป้าแดงข้าวแกง', category: 'อาหาร', date: '2026-09-10' },
      { type: 'expense', merchant: 'ป้าแดงข้าวแกง', category: 'อาหาร', date: '2026-09-12' },
      { type: 'expense', merchant: 'ป้าแดงข้าวแกง', category: 'อื่น ๆ', date: '2026-09-15' }
    ];
    expect(suggestExpenseCategory({ type: 'expense', merchant: 'ป้าแดงข้าวแกง' }, [], expenseCategories, incomeCategories, history)).toBe('อาหาร');
  });

  it('calculates monthly budget usage from expenses only and marks near/over budgets', () => {
    const records = [
      { type: 'expense', category: 'อาหาร', date: '2026-04-02', amount: 80 },
      { type: 'income', category: 'อาหาร', date: '2026-04-03', amount: 100 },
      { type: 'expense', category: 'อาหาร', date: '2026-03-30', amount: 100 },
      { type: 'expense', category: 'เดินทาง', date: '2026-04-04', amount: 120 }
    ];
    expect(calculateExpenseBudgets(records, { 'อาหาร': 100, 'เดินทาง': 100 }, '2026-04')).toEqual([
      { category: 'เดินทาง', amount: 100, spent: 120, remaining: 0, status: 'over' },
      { category: 'อาหาร', amount: 100, spent: 80, remaining: 20, status: 'near' }
    ]);
  });

  it('advances monthly schedules across short months without losing the scheduled day', () => {
    expect(advanceRecurringDate('2026-01-31', 'monthly', 31)).toBe('2026-02-28');
    expect(advanceRecurringDate('2026-02-28', 'monthly', 31)).toBe('2026-03-31');
    expect(advanceRecurringDate('2024-02-29', 'yearly', 29)).toBe('2025-02-28');
    expect(advanceRecurringDate('2026-02-30', 'monthly', 31)).toBeNull();
  });

  it('detects monthly repeating expenses across >= 2 months while excluding planned items and noisy daily shops', () => {
    const records = [
      // Recurring fixed subscription across 3 months
      { type: 'expense', merchant: 'Netflix', category: 'บิล/ค่าใช้จ่ายประจำ', date: '2026-08-15', amount: 419 },
      { type: 'expense', merchant: 'Netflix', category: 'บิล/ค่าใช้จ่ายประจำ', date: '2026-09-15', amount: 419 },
      { type: 'expense', merchant: 'Netflix', category: 'บิล/ค่าใช้จ่ายประจำ', date: '2026-10-15', amount: 419 },
      // Variable monthly utility bill across 2 months
      { type: 'expense', merchant: 'การไฟฟ้านครหลวง', category: 'บิล/ค่าใช้จ่ายประจำ', date: '2026-09-20', amount: 900 },
      { type: 'expense', merchant: 'การไฟฟ้านครหลวง', category: 'บิล/ค่าใช้จ่ายประจำ', date: '2026-10-20', amount: 1100 },
      // Already configured recurring plan -> should be excluded
      { type: 'expense', merchant: 'ค่าเช่าห้อง', category: 'บิล/ค่าใช้จ่ายประจำ', date: '2026-09-01', amount: 6500 },
      { type: 'expense', merchant: 'ค่าเช่าห้อง', category: 'บิล/ค่าใช้จ่ายประจำ', date: '2026-10-01', amount: 6500 },
      // Frequent irregular convenience store purchases -> should be excluded
      { type: 'expense', merchant: '7-Eleven', category: 'อาหาร', date: '2026-09-02', amount: 45 },
      { type: 'expense', merchant: '7-Eleven', category: 'อาหาร', date: '2026-09-05', amount: 220 },
      { type: 'expense', merchant: '7-Eleven', category: 'อาหาร', date: '2026-09-10', amount: 65 },
      { type: 'expense', merchant: '7-Eleven', category: 'อาหาร', date: '2026-10-03', amount: 30 },
      { type: 'expense', merchant: '7-Eleven', category: 'อาหาร', date: '2026-10-11', amount: 480 }
    ];
    const existingPlans = [{ merchant: 'ค่าเช่าห้อง', amount: 6500, frequency: 'monthly' }];

    const detected = detectRecurringExpenses(records, existingPlans);
    expect(detected.map(d => d.merchant)).toEqual(['Netflix', 'การไฟฟ้านครหลวง']);
    expect(detected[0]).toMatchObject({
      merchant: 'Netflix',
      avgAmount: 419,
      monthsCount: 3,
      predictedNextDate: '2026-11-15',
      isVariable: false
    });
    expect(detected[1]).toMatchObject({
      merchant: 'การไฟฟ้านครหลวง',
      avgAmount: 1000,
      minAmount: 900,
      maxAmount: 1100,
      monthsCount: 2,
      isVariable: true
    });

    const summary = estimateMonthlyRecurringTotal(
      [{ amount: 6500, frequency: 'monthly' }, { amount: 12000, frequency: 'yearly' }],
      detected
    );
    expect(summary).toEqual({
      plannedMonthly: 7500,
      detectedMonthly: 1419,
      totalMonthly: 8919
    });
  });

  it('prioritizes slip note/memo over person/merchant and normalizes decomposed Thai sara am', () => {
    expect(suggestExpenseCategory({
      type: 'expense',
      merchant: 'MRS TUNNICHA MONG...',
      note: 'กิน'
    }, [], [...expenseCategories, 'สัตว์เลี้ยง'], incomeCategories)).toBe('อาหาร');

    expect(suggestExpenseCategory({
      type: 'expense',
      merchant: 'บจก. ชัยมงคลเจริญ68',
      note: 'หิ้วปิ่นโต'
    }, [], [...expenseCategories, 'สัตว์เลี้ยง'], incomeCategories)).toBe('อาหาร');

    // Note overrides an old merchant rule learned from a different transfer
    const rules = [
      { keyword: 'MRS TUNNICHA MONG...', category: 'อาหาร' },
      { keyword: 'อาหารแมว', category: 'สัตว์เลี้ยง' }
    ];
    expect(suggestExpenseCategory({
      type: 'expense',
      merchant: 'MRS TUNNICHA MONG...',
      note: 'อาหารแมว'
    }, rules, [...expenseCategories, 'สัตว์เลี้ยง'], incomeCategories)).toBe('สัตว์เลี้ยง');

    // Decomposed นํ้าไฟ (nikhahit + sara aa) matches น้ำ/ไฟ built-in rules
    expect(suggestExpenseCategory({
      type: 'expense',
      merchant: '',
      note: 'ค่านํ้าค่าไฟ'
    }, [], expenseCategories, incomeCategories)).toBe('บิล/ค่าใช้จ่ายประจำ');

    expect(suggestExpenseCategory({
      type: 'expense',
      merchant: 'โอนพร้อมเพย์',
      note: 'ค่าข้าวเที่ยง'
    }, [], expenseCategories, incomeCategories)).toBe('อาหาร');

    expect(suggestExpenseCategory({
      type: 'expense',
      merchant: 'Transfer',
      note: 'Iced Latte'
    }, [], expenseCategories, incomeCategories)).toBe('เครื่องดื่ม/คาเฟ่');
  });

  it('resolves legacy expense details in strict order merchant -> payee -> title -> note -> category without mutating source', () => {
    const merchantBlankPayeePresent = { merchant: '   ', payee: 'ร้านข้าวมันไก่', title: 'Legacy', note: 'เที่ยง', category: 'อาหาร' };
    expect(resolveExpenseDetail(merchantBlankPayeePresent)).toBe('ร้านข้าวมันไก่');
    expect(resolveExpenseDetail({ payee: 'BTS', category: 'เดินทาง' })).toBe('BTS');
    expect(resolveExpenseDetail({ merchant: '', payee: ' ', title: 'ค่าเน็ตบ้าน', note: 'รายเดือน', category: 'บิล' })).toBe('ค่าเน็ตบ้าน');
    expect(resolveExpenseDetail({ merchant: '', payee: '', title: '', note: 'จ่ายค่าจอดรถ', category: 'เดินทาง' })).toBe('จ่ายค่าจอดรถ');
    expect(resolveExpenseDetail({ merchant: '', payee: '', title: '', note: '', category: 'สุขภาพ' })).toBe('สุขภาพ');
    expect(resolveExpenseDetail({ merchant: '<b>ร้าน</b>' })).toBe('<b>ร้าน</b>');
    expect(merchantBlankPayeePresent.merchant).toBe('   ');
  });

  it('exports expense month CSV using shared fallback order, RFC-4180 escaping, and formula neutralization without altering source records', () => {
    const sourceRows = [
      { date: '2026-12-01', time: '09:00', type: 'expense', category: 'เดินทาง', merchant: '', payee: 'MRT, "สายสีน้ำเงิน"', amount: 42, source: 'manual', note: 'บรรทัด1\nบรรทัด2' },
      { date: '2026-12-02', time: '12:00', type: 'expense', category: 'อาหาร', title: '=SUM(A1:A2)', amount: 95, source: 'slip_ocr', note: '' },
      { date: '2026-12-03', time: '13:00', type: 'expense', category: 'สุขภาพ', merchant: '   ', payee: 'คลินิก ABC', amount: 350, source: 'statement', note: '@note' },
      { date: '2026-12-04', time: '18:00', type: 'expense', category: 'ของใช้ในบ้าน', note: 'ซื้อทิชชู่', amount: 65, source: 'manual' },
      { date: '2026-12-05', time: '20:00', type: 'income', category: 'เงินเดือน', amount: 25000, source: 'manual', note: '' }
    ];

    const csvRows = buildExpenseMonthCsvRows(sourceRows);
    expect(csvRows.slice(1).map(row => row[4])).toEqual([
      'MRT, "สายสีน้ำเงิน"',
      '=SUM(A1:A2)',
      'คลินิก ABC',
      'ซื้อทิชชู่',
      'เงินเดือน'
    ]);
    // Source records remain unmodified
    expect(sourceRows[1].title).toBe('=SUM(A1:A2)');
    expect(sourceRows[2].note).toBe('@note');

    const csv = toCsv(csvRows);
    expect(csv.startsWith('\ufeff')).toBe(true);
    expect(csv).toContain('"MRT, ""สายสีน้ำเงิน"""');
    expect(csv).toContain('"บรรทัด1\nบรรทัด2"');
    expect(csv).toContain(",'=SUM(A1:A2),95,");
    expect(csv).toContain(",'@note");
  });
});
