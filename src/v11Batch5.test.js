import { describe, expect, it, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseSlipText } from './slipOcr.js';
import { suggestExpenseCategory } from './expenseLogic.js';
import {
  validatePetWeight,
  getNormalizedPetWeightHistory,
  upsertPetWeightEntry,
  removePetWeightEntry
} from './care.js';
import { periodStats, predictPeriodEndDate } from './periodStats.js';
import { computeBodyRowDeltas } from './bodyStats.js';
import { validateStockQuantity } from './inventory.js';
import {
  defaultNavigationPreferences,
  readNavigationPreferences,
  saveNavigationPreferences,
  isModuleHidden
} from './navigation.js';

const EXPENSE_CATS = [
  'สัตว์เลี้ยง',
  'เครื่องดื่ม/คาเฟ่',
  'อาหาร',
  'รถยนต์/ภาษี',
  'ค่าโทรศัพท์',
  'เดินทาง',
  'บิล/ค่าใช้จ่ายประจำ',
  'สุขภาพ',
  'ของใช้ในบ้าน',
  'ช้อปปิ้ง',
  'อื่น ๆ'
];

const INCOME_CATS = [
  'เงินเดือน',
  'โบนัส',
  'ดอกเบี้ย/ปันผล',
  'ฟรีแลนซ์/รายได้เสริม',
  'โอนเข้า/คืนเงิน'
];

const readSrc = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');

describe('V1.1 Batch 5 — WP5.1 Finance Slip OCR', () => {
  it('parses Thai BE, ISO YYYY-MM-DD, and dot DD.MM.YYYY dates and rejects invalid calendar dates', () => {
    const th = parseSlipText('โอนเงินสำเร็จ\n14 พ.ย. 2569 10:25\nจำนวนเงิน 125.50 บาท');
    expect(th.date).toBe('2026-11-14');
    expect(th.time).toBe('10:25');
    expect(th.detectedDate).toBe(true);
    expect(th.detectedTime).toBe(true);

    const iso = parseSlipText('Receipt\n2026-08-05 09:15\nTotal 240.00 THB');
    expect(iso.date).toBe('2026-08-05');
    expect(iso.detectedDate).toBe(true);

    const dot = parseSlipText('Payment\n03.09.2026 18:40\nAmount 350.00 THB');
    expect(dot.date).toBe('2026-09-03');
    expect(dot.detectedDate).toBe(true);

    const invalid = parseSlipText('โอนเงิน\n31 ก.พ. 2569\nจำนวนเงิน 99.00 บาท');
    expect(invalid.detectedDate).toBe(false);
    expect(invalid.confidence.date).toBe('none');
    expect(invalid.warnings.some(w => w.includes('ไม่พบวันที่'))).toBe(true);
  });

  it('parses glued currency and spaced decimals while ignoring fee/ref/tax-id lines', () => {
    const glued = parseSlipText([
      'Tax ID 0105559999999',
      'ค่าธรรมเนียม 0.00 บาท',
      'สาขาที่ 00001',
      'ยอดชำระ ฿1,250.00'
    ].join('\n'));
    expect(glued.amount).toBe(1250);
    expect(glued.confidence.amount).toBe('high');

    const spaced = parseSlipText([
      'ชำระเงินสำเร็จ',
      'จำนวนเงิน 120 . 50 บาท',
      '10 Nov 2026 12:30'
    ].join('\n'));
    expect(spaced.amount).toBe(120.5);
    expect(spaced.detectedDate).toBe(true);
  });

  it('flags ambiguous amounts as low confidence and never guesses missing amounts', () => {
    const ambiguous = parseSlipText([
      'รายการสินค้า',
      'ยอดเงิน 150.00 บาท',
      'รวมทั้งสิ้น 180.00 บาท'
    ].join('\n'));
    expect(ambiguous.confidence.amount).toBe('low');
    expect(ambiguous.amountCandidates.length).toBeGreaterThanOrEqual(2);
    expect(ambiguous.warnings.some(w => w.includes('ตรวจสอบยอดเงิน'))).toBe(true);

    const missing = parseSlipText('สลิปไม่ชัด ไม่มีตัวเลขยอด');
    expect(missing.amount).toBeNull();
    expect(missing.confidence.amount).toBe('none');
    expect(missing.confidence.overall).toBe('none');
    expect(missing.warnings.some(w => w.includes('ไม่พบยอดเงิน'))).toBe(true);
  });

  it('guards single slip confirmation save with expenseSubmitLock in src/expense.js', () => {
    const src = readSrc('./expense.js');
    expect(src).toContain("expenseSubmitLock.run('slip-single'");
    expect(src).toContain('ยังไม่พบบนสลิป');
  });
});

describe('V1.1 Batch 5 — WP5.2 Finance Category Assignment', () => {
  it('classifies Thai & English cues accurately across food, drink, pet, health, transport, bills, income, and transfer', () => {
    expect(suggestExpenseCategory({ type: 'expense', merchant: '', note: 'กะเพราไก่ไข่ดาว' }, [], EXPENSE_CATS, INCOME_CATS)).toBe('อาหาร');
    expect(suggestExpenseCategory({ type: 'expense', merchant: '', note: 'ผัดไทยประตูผี' }, [], EXPENSE_CATS, INCOME_CATS)).toBe('อาหาร');
    expect(suggestExpenseCategory({ type: 'expense', merchant: 'Ramen Tei', note: '' }, [], EXPENSE_CATS, INCOME_CATS)).toBe('อาหาร');
    expect(suggestExpenseCategory({ type: 'expense', merchant: '', note: 'คาปูชิโน่เย็น' }, [], EXPENSE_CATS, INCOME_CATS)).toBe('เครื่องดื่ม/คาเฟ่');
    expect(suggestExpenseCategory({ type: 'expense', merchant: 'คลินิกสัตวแพทย์', note: '' }, [], EXPENSE_CATS, INCOME_CATS)).toBe('สัตว์เลี้ยง');
    expect(suggestExpenseCategory({ type: 'expense', merchant: 'Happy Vet Clinic', note: '' }, [], EXPENSE_CATS, INCOME_CATS)).toBe('สัตว์เลี้ยง');
    expect(suggestExpenseCategory({ type: 'expense', merchant: 'ร้านเภสัชหน้าซอย', note: '' }, [], EXPENSE_CATS, INCOME_CATS)).toBe('สุขภาพ');
    expect(suggestExpenseCategory({ type: 'expense', merchant: '', note: 'วินมอไซค์' }, [], EXPENSE_CATS, INCOME_CATS)).toBe('เดินทาง');
    expect(suggestExpenseCategory({ type: 'expense', merchant: 'BTS Rabbit', note: '' }, [], EXPENSE_CATS, INCOME_CATS)).toBe('เดินทาง');
    expect(suggestExpenseCategory({ type: 'expense', merchant: '', note: 'ค่าผ่อนบ้าน' }, [], EXPENSE_CATS, INCOME_CATS)).toBe('บิล/ค่าใช้จ่ายประจำ');
    expect(suggestExpenseCategory({ type: 'income', merchant: 'ABC Co.', note: 'โบนัสประจำปี' }, [], EXPENSE_CATS, INCOME_CATS)).toBe('โบนัส');
    expect(suggestExpenseCategory({ type: 'income', merchant: '', note: 'งานฟรีแลนซ์' }, [], EXPENSE_CATS, INCOME_CATS)).toBe('ฟรีแลนซ์/รายได้เสริม');
    expect(suggestExpenseCategory({ type: 'income', merchant: 'Shopee', note: 'refund' }, [], EXPENSE_CATS, INCOME_CATS)).toBe('โอนเข้า/คืนเงิน');
    expect(suggestExpenseCategory({ type: 'transfer', merchant: 'K+', note: 'ย้ายบัญชี' }, [], EXPENSE_CATS, INCOME_CATS)).toBeNull();
    expect(suggestExpenseCategory({ type: 'expense', merchant: '', note: '' }, [], EXPENSE_CATS, INCOME_CATS)).toBe('อื่น ๆ');
  });

  it('does not false-match unrelated merchants that only share generic prefixes', () => {
    const history = [
      { type: 'expense', merchant: 'นายสมชาย ใจดี', category: 'สุขภาพ', date: '2026-10-01' },
      { type: 'expense', merchant: 'ร้านเจ๊นิด', category: 'ของใช้ในบ้าน', date: '2026-10-02' }
    ];
    expect(suggestExpenseCategory(
      { type: 'expense', merchant: 'นายประวิทย์ รักเรียน', note: '' },
      [],
      EXPENSE_CATS,
      INCOME_CATS,
      history
    )).toBe('อื่น ๆ');
    expect(suggestExpenseCategory(
      { type: 'expense', merchant: 'ร้านป้าเล็ก', note: '' },
      [],
      EXPENSE_CATS,
      INCOME_CATS,
      history
    )).toBe('อื่น ๆ');
  });
});

describe('V1.1 Batch 5 — WP5.3 Pet Weight History', () => {
  it('validates positive finite pet weights under 1000 kg', () => {
    expect(validatePetWeight('4.55')).toBe(4.55);
    expect(validatePetWeight(0.8)).toBe(0.8);
    expect(validatePetWeight('')).toBeNull();
    expect(validatePetWeight(null)).toBeNull();
    expect(validatePetWeight(0)).toBeNull();
    expect(validatePetWeight(-2)).toBeNull();
    expect(validatePetWeight(1000)).toBeNull();
    expect(validatePetWeight(NaN)).toBeNull();
  });

  it('handles legacy profiles without fabricating past weight entries', () => {
    const legacy = {
      weightKg: 5.2,
      weightHistory: [],
      updatedAt: new Date(2026, 9, 12, 8, 0, 0)
    };
    const rows = getNormalizedPetWeightHistory(legacy);
    expect(rows).toHaveLength(1);
    expect(rows[0].weightKg).toBe(5.2);
    expect(rows[0].synthetic).toBe(true);
    expect(rows[0].date).toBe('2026-10-12');
  });

  it('upserts backdated entries sorted ascending without duplicating same dates and removes cleanly', () => {
    const h1 = upsertPetWeightEntry([], '2026-10-10', 4.5);
    const h2 = upsertPetWeightEntry(h1, '2026-10-05', 4.3);
    const h3 = upsertPetWeightEntry(h2, '2026-10-10', 4.6);
    expect(h3).toEqual([
      { date: '2026-10-05', weightKg: 4.3 },
      { date: '2026-10-10', weightKg: 4.6 }
    ]);
    const h4 = removePetWeightEntry(h3, '2026-10-05');
    expect(h4).toEqual([{ date: '2026-10-10', weightKg: 4.6 }]);
  });

  it('separates #pet-weight-card from #pet-profile-edit and keeps #pet-weight-chart in src/care.js', () => {
    const src = readSrc('./care.js');
    expect(src).toContain('id="pet-profile-edit"');
    expect(src).toContain('id="pet-weight-card"');
    expect(src).toContain('id="pet-weight-chart"');
    expect(src).toContain('data-pw-del-confirm');
    expect(src).toContain('น้ำหนักปัจจุบันจากโปรไฟล์เดิม');
  });
});

describe('V1.1 Batch 5 — WP5.4 Period Flexible End-Date Prediction', () => {
  it('returns actual end when set, history average when available, and default 5 days otherwise without mutating inputs', () => {
    const closed = { id: 'p1', start: '2026-09-01', end: '2026-09-07' };
    expect(predictPeriodEndDate(closed, [closed])).toEqual({
      actualEnd: '2026-09-07',
      predictedEnd: null,
      predictedDurationDays: 7,
      source: 'actual'
    });

    const history = [
      { id: 'h1', start: '2026-07-01', end: '2026-07-07' }, // 7 days
      { id: 'h2', start: '2026-08-01', end: '2026-08-07' }  // 7 days
    ];
    const open = { id: 'open1', start: '2026-10-01', end: null };
    const snapshot = JSON.stringify({ history, open });
    expect(predictPeriodEndDate(open, [...history, open])).toEqual({
      actualEnd: null,
      predictedEnd: '2026-10-07',
      predictedDurationDays: 7,
      source: 'history'
    });
    expect(JSON.stringify({ history, open })).toBe(snapshot);

    expect(predictPeriodEndDate(open, [open])).toEqual({
      actualEnd: null,
      predictedEnd: '2026-10-05',
      predictedDurationDays: 5,
      source: 'default'
    });

    // periodStats return shape stays unchanged
    const st = periodStats(history);
    expect(Object.keys(st).sort()).toEqual(['avgCycle', 'avgDur', 'count', 'lastEnd', 'lastStart', 'next']);
  });

  it('includes 5/7/10 day quick duration chips in src/period.js', () => {
    const src = readSrc('./period.js');
    expect(src).toContain('data-pm-dur=');
    expect(src).toContain('[5, 7, 10]');
  });
});

describe('V1.1 Batch 5 — WP5.5 Body Tracking Row Deltas', () => {
  it('computes deltas against previous real numeric record and distinguishes null from 0', () => {
    const descRows = [
      { date: '2026-10-10', weight: 58.5, waist: null, hip: 92, arm: 0, thigh: 51 },
      { date: '2026-10-05', weight: 59.0, waist: 70, hip: null, arm: 25, thigh: 52.5 },
      { date: '2026-10-01', weight: 59.5, waist: 71, hip: 93, arm: 26, thigh: null }
    ];
    const result = computeBodyRowDeltas(descRows);
    expect(result[0].deltas).toEqual({
      weight: -0.5,
      bust: null,
      waist: null,
      hip: -1,
      arm: -25,
      thigh: -1.5
    });
    expect(result[0].deltaVal).toBe(-0.5);
    expect(result[1].deltas.waist).toBe(-1);
    expect(result[1].deltas.hip).toBeNull();
    expect(result[2].deltas.weight).toBeNull();
  });
});

describe('V1.1 Batch 5 — WP5.6 Inventory Direct Quantity & Module Visibility', () => {
  const originalLocalStorage = globalThis.localStorage;

  afterEach(() => {
    if (originalLocalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalLocalStorage;
  });

  it('validates stock quantity including 0 and rejects invalid/out-of-range values', () => {
    expect(validateStockQuantity('0')).toEqual({ valid: true, quantity: 0 });
    expect(validateStockQuantity('3.46')).toEqual({ valid: true, quantity: 3.5 });
    expect(validateStockQuantity('').valid).toBe(false);
    expect(validateStockQuantity('-1').valid).toBe(false);
    expect(validateStockQuantity('abc').valid).toBe(false);
    expect(validateStockQuantity('100000').valid).toBe(false);
  });

  it('surfaces direct quantity trigger and empty-state CTAs in src/inventory.js', () => {
    const src = readSrc('./inventory.js');
    expect(src).toContain('data-set-qty=');
    expect(src).toContain('data-inv-go-form');
    expect(src).toContain('data-page-go="settings"');
  });

  it('round-trips hiding and restoring inventory module via navigation preferences', () => {
    const store = new Map();
    globalThis.localStorage = {
      getItem: k => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k)
    };
    const base = defaultNavigationPreferences();
    saveNavigationPreferences('u-test', { ...base, hiddenModules: ['inventory'] });
    const hidden = readNavigationPreferences('u-test');
    expect(isModuleHidden('inventory', hidden)).toBe(true);

    saveNavigationPreferences('u-test', { ...hidden, hiddenModules: [] });
    const restored = readNavigationPreferences('u-test');
    expect(isModuleHidden('inventory', restored)).toBe(false);
  });
});
