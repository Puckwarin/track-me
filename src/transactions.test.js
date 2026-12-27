import { describe, expect, it } from 'vitest';
import {
  TRANSFER_CATEGORY,
  buildTransactionUpdatePatch,
  collectAvailableAccounts,
  filterTransactions,
  getActiveFilterChips,
  groupTransactionsByDate,
  summarizeTransactions,
  validateDateRangeFilter,
  validateTransactionForm
} from './transactionHelpers.js';
import { buildFinanceDashboardData } from './financeAnalytics.js';
import { createRecordRepository } from './repositories/recordRepository.js';

function createInMemoryStore() {
  const buckets = new Map(); // uid -> Map(collection -> Map(id -> record))
  const ensure = (uid, col) => {
    if (!buckets.has(uid)) buckets.set(uid, new Map());
    const userMap = buckets.get(uid);
    if (!userMap.has(col)) userMap.set(col, new Map());
    return userMap.get(col);
  };
  return {
    async list(uid, col) {
      return [...ensure(uid, col).values()].map(r => structuredClone(r));
    },
    async get(uid, col, id) {
      const hit = ensure(uid, col).get(id);
      return hit ? structuredClone(hit) : null;
    },
    async create(uid, col, record) {
      const map = ensure(uid, col);
      if (map.has(record.id)) {
        const err = new Error('record_already_exists');
        err.code = 'record_already_exists';
        throw err;
      }
      map.set(record.id, structuredClone(record));
      return structuredClone(record);
    },
    async update(uid, col, id, transform) {
      const map = ensure(uid, col);
      if (!map.has(id)) {
        const err = new Error('record_not_found');
        err.code = 'record_not_found';
        throw err;
      }
      const next = transform(structuredClone(map.get(id)));
      map.set(id, structuredClone(next));
      return structuredClone(next);
    },
    async delete(uid, col, id) {
      return ensure(uid, col).delete(id);
    }
  };
}

describe('Transactions Enhancement — validation & payloads', () => {
  it('validates required and invalid fields for expense, income, and transfer', () => {
    const emptyAmt = validateTransactionForm({ type: 'expense', amountRaw: '', date: '2026-12-20' });
    expect(emptyAmt.valid).toBe(false);
    expect(emptyAmt.errors.amount).toBeTruthy();

    const zeroAmt = validateTransactionForm({ type: 'income', amountRaw: '0', date: '2026-12-20' });
    expect(zeroAmt.valid).toBe(false);
    expect(zeroAmt.errors.amount).toMatch(/มากกว่า 0/);

    const negAmt = validateTransactionForm({ type: 'expense', amountRaw: '-50', date: '2026-12-20' });
    expect(negAmt.valid).toBe(false);
    expect(negAmt.errors.amount).toBeTruthy();

    const overMax = validateTransactionForm({ type: 'expense', amountRaw: '100000001', date: '2026-12-20' });
    expect(overMax.valid).toBe(false);
    expect(overMax.errors.amount).toMatch(/100,000,000/);

    const badDate = validateTransactionForm({ type: 'expense', amountRaw: '90', date: '2026-02-30' });
    expect(badDate.valid).toBe(false);
    expect(badDate.errors.date).toBeTruthy();

    const badTime = validateTransactionForm({ type: 'expense', amountRaw: '90', date: '2026-12-20', time: '25:99' });
    expect(badTime.valid).toBe(false);
    expect(badTime.errors.time).toBeTruthy();

    const longMerchant = validateTransactionForm({
      type: 'expense', amountRaw: '90', date: '2026-12-20', merchant: 'a'.repeat(121)
    });
    expect(longMerchant.valid).toBe(false);
    expect(longMerchant.errors.merchant).toBeTruthy();

    const longNote = validateTransactionForm({
      type: 'expense', amountRaw: '90', date: '2026-12-20', note: 'n'.repeat(201)
    });
    expect(longNote.valid).toBe(false);
    expect(longNote.errors.note).toBeTruthy();

    const validTransfer = validateTransactionForm({
      type: 'transfer',
      amountRaw: '1500.456',
      date: '2026-12-20',
      time: '09:15',
      category: 'อาหาร', // should normalize to โอนระหว่างบัญชี
      merchant: 'โอนไปบัญชีออม',
      note: 'เงินออม'
    });
    expect(validTransfer.valid).toBe(true);
    expect(validTransfer.sanitized).toEqual({
      type: 'transfer',
      amount: 1500.46,
      category: TRANSFER_CATEGORY,
      date: '2026-12-20',
      time: '09:15',
      merchant: 'โอนไปบัญชีออม',
      note: 'เงินออม'
    });
  });

  it('preserves unrelated fields (source, createdAt, legacyFields) when editing a transaction via repository', async () => {
    const repo = createRecordRepository(createInMemoryStore());
    const createdAt = '2026-12-01T08:00:00.000Z';
    const existing = {
      id: 'ex_slip_1',
      schemaVersion: '1.0',
      type: 'expense',
      amount: 220,
      category: 'อาหาร',
      date: '2026-12-01',
      time: '12:30',
      merchant: 'Cafe Amazon',
      note: 'กาแฟเช้า',
      source: 'slip_ocr',
      createdAt,
      legacyFields: { bankRef: 'REF-991', account: 'KBANK' }
    };
    await repo.create('uid_a', 'expense_records', existing);

    const validated = validateTransactionForm({
      type: 'expense',
      amountRaw: '240',
      date: '2026-12-02',
      time: '', // cleared time
      category: 'เครื่องดื่ม/คาเฟ่',
      merchant: 'Cafe Amazon',
      note: 'เพิ่มขนม'
    });
    expect(validated.valid).toBe(true);

    const patch = buildTransactionUpdatePatch(validated.sanitized, existing);
    await repo.update('uid_a', 'expense_records', 'ex_slip_1', patch);

    const after = await repo.get('uid_a', 'expense_records', 'ex_slip_1');
    expect(after).toMatchObject({
      id: 'ex_slip_1',
      type: 'expense',
      amount: 240,
      category: 'เครื่องดื่ม/คาเฟ่',
      date: '2026-12-02',
      time: '',
      merchant: 'Cafe Amazon',
      note: 'เพิ่มขนม',
      source: 'slip_ocr',
      createdAt,
      legacyFields: { bankRef: 'REF-991', account: 'KBANK' }
    });
  });

  it('preserves transfer type when editing an existing transfer record', () => {
    const existingTransfer = {
      id: 'tr_1',
      type: 'transfer',
      amount: 3000,
      category: TRANSFER_CATEGORY,
      date: '2026-12-10',
      merchant: 'โอนระหว่างบัญชี',
      note: 'จาก A ไป B',
      source: 'statement',
      createdAt: '2026-12-10T01:00:00.000Z'
    };
    const patch = buildTransactionUpdatePatch({
      type: 'transfer',
      amount: 3500,
      category: TRANSFER_CATEGORY,
      date: '2026-12-10',
      time: '10:00',
      merchant: 'โอนจาก A ไป C',
      note: 'ปรับยอด'
    }, existingTransfer);
    expect(patch.type).toBe('transfer');
    expect(patch.source).toBe('statement');
    expect(patch.createdAt).toBe('2026-12-10T01:00:00.000Z');
  });
});

describe('Transactions Enhancement — CRUD isolation & dashboard consistency', () => {
  it('isolates add/edit/delete strictly by user account UID', async () => {
    const repo = createRecordRepository(createInMemoryStore());
    await repo.create('acct_a', 'expense_records', {
      id: 'tx_1',
      schemaVersion: '1.0',
      type: 'expense',
      amount: 120,
      category: 'อาหาร',
      date: '2026-12-15',
      merchant: 'ร้านก๋วยเตี๋ยว',
      note: '',
      source: 'manual',
      createdAt: '2026-12-15T05:00:00.000Z'
    });
    await repo.create('acct_b', 'expense_records', {
      id: 'tx_1',
      schemaVersion: '1.0',
      type: 'income',
      amount: 9999,
      category: 'เงินเดือน',
      date: '2026-12-15',
      merchant: 'Company B',
      note: '',
      source: 'manual',
      createdAt: '2026-12-15T06:00:00.000Z'
    });

    await repo.delete('acct_a', 'expense_records', 'tx_1');
    expect(await repo.list('acct_a', 'expense_records')).toEqual([]);
    const listB = await repo.list('acct_b', 'expense_records');
    expect(listB).toHaveLength(1);
    expect(listB[0].amount).toBe(9999);
    expect(listB[0].type).toBe('income');
  });

  it('keeps Dashboard KPIs, breakdown, and insights consistent after add, edit, and delete (excluding transfers)', async () => {
    const repo = createRecordRepository(createInMemoryStore());
    const uid = 'uid_dash';
    await repo.create(uid, 'expense_records', {
      id: 'inc1', schemaVersion: '1.0', type: 'income', amount: 10000, category: 'เงินเดือน',
      date: '2026-12-01', merchant: 'บริษัท', note: '', source: 'manual', createdAt: '2026-12-01T00:00:00.000Z'
    });
    await repo.create(uid, 'expense_records', {
      id: 'exp1', schemaVersion: '1.0', type: 'expense', amount: 2000, category: 'อาหาร',
      date: '2026-12-05', merchant: 'Supermarket', note: '', source: 'manual', createdAt: '2026-12-05T00:00:00.000Z'
    });
    await repo.create(uid, 'expense_records', {
      id: 'tr1', schemaVersion: '1.0', type: 'transfer', amount: 4000, category: TRANSFER_CATEGORY,
      date: '2026-12-06', merchant: 'โอนออม', note: '', source: 'manual', createdAt: '2026-12-06T00:00:00.000Z'
    });

    const dash1 = buildFinanceDashboardData(await repo.list(uid, 'expense_records'), {
      periodKey: 'month', today: '2026-12-20', selectedMonth: '2026-12'
    });
    expect(dash1.summary.income).toBe(10000);
    expect(dash1.summary.expense).toBe(2000);
    expect(dash1.summary.net).toBe(8000);
    expect(dash1.summary.transferCount).toBe(1);

    await repo.update(uid, 'expense_records', 'exp1', buildTransactionUpdatePatch({
      type: 'expense', amount: 3000, category: 'เดินทาง', date: '2026-12-05', time: '', merchant: 'Supermarket', note: 'แก้หมวด'
    }));
    const dash2 = buildFinanceDashboardData(await repo.list(uid, 'expense_records'), {
      periodKey: 'month', today: '2026-12-20', selectedMonth: '2026-12'
    });
    expect(dash2.summary.expense).toBe(3000);
    expect(dash2.summary.net).toBe(7000);
    expect(dash2.spendingBreakdown[0].category).toBe('เดินทาง');

    await repo.delete(uid, 'expense_records', 'exp1');
    const dash3 = buildFinanceDashboardData(await repo.list(uid, 'expense_records'), {
      periodKey: 'month', today: '2026-12-20', selectedMonth: '2026-12'
    });
    expect(dash3.summary.expense).toBe(0);
    expect(dash3.summary.net).toBe(10000);
    expect(dash3.spendingBreakdown).toEqual([]);
  });
});

describe('Transactions Enhancement — search, filters, chips & date grouping', () => {
  const sample = [
    { id: '1', date: '2026-12-20', time: '12:00', type: 'expense', amount: 120, category: 'food', payee: 'ร้านข้าวมันไก่', note: 'กลางวัน', source: 'manual', legacyFields: { account: 'KBank' } },
    { id: '2', date: '2026-12-20', time: '09:00', type: 'transfer', amount: 500, category: TRANSFER_CATEGORY, merchant: 'โอนเก็บ', note: 'ออมทรัพย์', source: 'statement', legacyFields: { account: 'SCB' } },
    { id: '3', date: '2026-12-19', time: '18:30', type: 'expense', amount: 300, category: 'อาหาร', merchant: 'MK Restaurant', note: 'ดินเนอร์', source: 'slip_ocr', legacyFields: { account: 'KBank' } },
    { id: '4', date: '2026-12-15', time: '10:00', type: 'income', amount: 20000, category: 'salary', payee: 'บริษัท ABC', note: 'เงินเดือน', source: 'manual', legacyFields: { account: 'SCB' } },
    { id: '5', date: '2026-11-28', time: '14:00', type: 'expense', amount: 90, category: 'เดินทาง', merchant: 'BTS', note: '', source: 'manual' }
  ];

  it('supports combined search, type, category, account, date range, and Dashboard drill-down', () => {
    expect(collectAvailableAccounts(sample)).toEqual(['KBank', 'SCB']);

    // Search payee + combined type/category
    const foodSearch = filterTransactions(sample, {
      selectedMonth: '2026-12',
      search: 'ข้าวมันไก่',
      type: 'expense',
      category: 'อาหาร'
    });
    expect(foodSearch.valid).toBe(true);
    expect(foodSearch.items.map(x => x.id)).toEqual(['1']);

    // Filter transfer explicitly
    const transfers = filterTransactions(sample, { selectedMonth: '2026-12', type: 'transfer' });
    expect(transfers.items.map(x => x.id)).toEqual(['2']);

    // Filter legacy account + date range across months
    const accRange = filterTransactions(sample, {
      account: 'KBank',
      dateStart: '2026-12-19',
      dateEnd: '2026-12-20'
    });
    expect(accRange.items.map(x => x.id)).toEqual(['1', '3']);

    // Dashboard category drill-down coexists with search
    const drillSearch = filterTransactions(sample, {
      selectedMonth: '2026-12',
      drill: { start: '2026-12-01', end: '2026-12-31', label: 'ธันวาคม', categoryLabel: 'อาหาร', rawCategories: ['food', 'อาหาร'] },
      search: 'mk'
    });
    expect(drillSearch.items.map(x => x.id)).toEqual(['3']);

    // Invalid reversed range returns validation error safely
    const badRange = validateDateRangeFilter('2026-12-25', '2026-12-10');
    expect(badRange.valid).toBe(false);
    expect(badRange.error).toMatch(/ไม่มากกว่า/);
    const badFilter = filterTransactions(sample, { dateStart: '2026-12-25', dateEnd: '2026-12-10' });
    expect(badFilter.valid).toBe(false);
    expect(badFilter.items).toEqual([]);
  });

  it('builds removable active filter chips accurately', () => {
    const chips = getActiveFilterChips({
      search: 'กาแฟ',
      type: 'transfer',
      category: 'อาหาร',
      account: 'KBank',
      dateStart: '2026-12-01',
      dateEnd: '2026-12-20',
      drill: { start: '2026-12-01', end: '2026-12-31', label: 'ธันวาคม', categoryLabel: 'อาหาร' }
    });
    expect(chips.map(c => c.key)).toEqual(['search', 'type', 'category', 'account', 'range', 'drill-cat']);
  });

  it('groups transactions by date with today/yesterday labels and excludes transfers from day expense totals', () => {
    const decItems = sample.filter(x => x.date.startsWith('2026-12'));
    const groups = groupTransactionsByDate(decItems, { today: '2026-12-20' });
    expect(groups).toHaveLength(3);
    expect(groups[0].label).toMatch(/^วันนี้/);
    expect(groups[0].summary).toMatchObject({ income: 0, expense: 120, transferTotal: 500, transferCount: 1 });
    expect(groups[1].label).toMatch(/^เมื่อวาน/);
    expect(groups[1].summary).toMatchObject({ expense: 300, transferCount: 0 });
    expect(groups[2].date).toBe('2026-12-15');
    expect(groups[2].summary).toMatchObject({ income: 20000, expense: 0 });

    const overall = summarizeTransactions(decItems);
    expect(overall).toMatchObject({
      income: 20000,
      expense: 420,
      net: 19580,
      transferTotal: 500,
      transferCount: 1,
      totalCount: 4
    });
  });
});
