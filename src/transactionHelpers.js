import { addDays, fmtDate, isDateStr, isValidCalendarDate, localDateStr } from './util.js';
import {
  getFinanceCategoryIcon,
  getTransactionTitle,
  normalizeFinanceCategoryLabel
} from './financeAnalytics.js';

export const MAX_TRANSACTION_AMOUNT = 100000000;
export const TRANSFER_CATEGORY = 'โอนระหว่างบัญชี';

export const TRANSACTION_TYPE_META = Object.freeze({
  expense: { key: 'expense', label: 'รายจ่าย', shortLabel: 'จ่าย', sign: '-' },
  income: { key: 'income', label: 'รายรับ', shortLabel: 'รับ', sign: '+' },
  transfer: { key: 'transfer', label: 'โอนเงิน', shortLabel: 'โอน', sign: '↔ ' }
});

export const TRANSACTION_SOURCE_LABELS = Object.freeze({
  manual: 'จดเอง',
  slip_ocr: 'สลิป',
  statement: 'Statement',
  recurring: 'รายการประจำ'
});

const round2 = value => Math.round((Number(value) || 0) * 100) / 100;

export function normalizeTransactionType(type) {
  if (type === 'income') return 'income';
  if (type === 'transfer') return 'transfer';
  return 'expense';
}

export function getTransactionTypeMeta(type) {
  return TRANSACTION_TYPE_META[normalizeTransactionType(type)];
}

export function getTransactionSourceLabel(source) {
  return TRANSACTION_SOURCE_LABELS[source] || TRANSACTION_SOURCE_LABELS.manual;
}

/**
 * Reads an account/wallet label ONLY if present on existing/legacy records.
 * Does not introduce a new persisted schema field in expense_records v1.
 */
export function getTransactionAccountLabel(tx) {
  if (!tx || typeof tx !== 'object') return '';
  const candidate = tx.account || tx.accountName || tx.legacyFields?.account || tx.legacyFields?.accountName || '';
  return typeof candidate === 'string' ? candidate.trim() : '';
}

export function collectAvailableAccounts(records = []) {
  const seen = new Set();
  for (const row of Array.isArray(records) ? records : []) {
    const label = getTransactionAccountLabel(row);
    if (label) seen.add(label);
  }
  return [...seen].sort((a, b) => a.localeCompare(b, 'th'));
}

export function validateTransactionForm({
  type = 'expense',
  amountRaw = '',
  date = '',
  time = '',
  category = '',
  merchant = '',
  note = ''
} = {}) {
  const normalizedType = normalizeTransactionType(type);
  const errors = {};
  const trimmedAmount = String(amountRaw ?? '').trim();
  const parsedAmount = Number(trimmedAmount);

  if (!trimmedAmount) {
    errors.amount = 'กรุณากรอกจำนวนเงิน';
  } else if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    errors.amount = 'จำนวนเงินต้องมากกว่า 0 บาท';
  } else if (parsedAmount > MAX_TRANSACTION_AMOUNT) {
    errors.amount = 'จำนวนเงินต้องไม่เกิน 100,000,000 บาท';
  }

  const cleanDate = String(date || '').trim();
  if (!cleanDate) {
    errors.date = 'กรุณาเลือกวันที่ทำรายการ';
  } else if (!isValidCalendarDate(cleanDate)) {
    errors.date = 'วันที่ไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง';
  }

  const cleanTime = String(time || '').trim();
  if (cleanTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(cleanTime)) {
    errors.time = 'เวลาต้องอยู่ในรูปแบบ HH:MM (เช่น 12:30)';
  }

  const cleanMerchant = String(merchant || '').trim();
  if (cleanMerchant.length > 120) {
    errors.merchant = 'ชื่อรายการ/ร้านค้ายาวเกิน 120 ตัวอักษร';
  }

  const cleanNote = String(note || '').trim();
  if (cleanNote.length > 200) {
    errors.note = 'หมายเหตุยาวเกิน 200 ตัวอักษร';
  }

  const rawCategory = normalizedType === 'transfer'
    ? TRANSFER_CATEGORY
    : String(category || 'อื่น ๆ').trim();
  const cleanCategory = rawCategory.slice(0, 60) || 'อื่น ๆ';

  const valid = Object.keys(errors).length === 0;
  return {
    valid,
    errors,
    sanitized: valid ? {
      type: normalizedType,
      amount: round2(parsedAmount),
      category: cleanCategory,
      date: cleanDate,
      time: cleanTime,
      merchant: cleanMerchant.slice(0, 120),
      note: cleanNote.slice(0, 200)
    } : null
  };
}

/**
 * Builds a minimal update patch for editing an existing transaction without
 * clobbering unrelated fields such as source, createdAt, or legacyFields.
 */
export function buildTransactionUpdatePatch(sanitized, existingRecord = null) {
  const preservedSource = ['slip_ocr', 'statement', 'recurring'].includes(existingRecord?.source)
    ? existingRecord.source
    : 'manual';
  const patch = {
    type: normalizeTransactionType(sanitized.type),
    amount: round2(sanitized.amount),
    category: String(sanitized.category || (sanitized.type === 'transfer' ? TRANSFER_CATEGORY : 'อื่น ๆ')).slice(0, 60),
    date: sanitized.date,
    time: String(sanitized.time || '').slice(0, 5),
    merchant: String(sanitized.merchant || '').slice(0, 120),
    note: String(sanitized.note || '').slice(0, 200),
    source: preservedSource
  };
  if (existingRecord?.createdAt) {
    patch.createdAt = existingRecord.createdAt;
  }
  return patch;
}

export function validateDateRangeFilter(start = '', end = '') {
  const s = String(start || '').trim();
  const e = String(end || '').trim();
  if (!s && !e) return { valid: true, active: false, start: '', end: '', error: '' };
  if (s && !isValidCalendarDate(s)) {
    return { valid: false, active: true, start: s, end: e, error: 'วันที่เริ่มต้นไม่ถูกต้อง' };
  }
  if (e && !isValidCalendarDate(e)) {
    return { valid: false, active: true, start: s, end: e, error: 'วันที่สิ้นสุดไม่ถูกต้อง' };
  }
  if (s && e && s > e) {
    return { valid: false, active: true, start: s, end: e, error: 'วันที่เริ่มต้นต้องไม่มากกว่าวันที่สิ้นสุด' };
  }
  return { valid: true, active: true, start: s, end: e, error: '' };
}

export function filterTransactions(records = [], {
  search = '',
  type = 'all',
  category = '',
  account = '',
  selectedMonth = '',
  dateStart = '',
  dateEnd = '',
  drill = null
} = {}) {
  const list = Array.isArray(records) ? records.filter(Boolean) : [];
  const customRange = validateDateRangeFilter(dateStart, dateEnd);
  if (!customRange.valid) {
    return {
      valid: false,
      error: customRange.error,
      scopeItems: [],
      items: [],
      scopeLabel: ''
    };
  }

  let scopeItems;
  let scopeLabel = '';

  if (customRange.active) {
    scopeItems = list.filter(x => {
      if (!isDateStr(x.date)) return false;
      if (customRange.start && x.date < customRange.start) return false;
      if (customRange.end && x.date > customRange.end) return false;
      return true;
    });
    if (customRange.start && customRange.end) {
      scopeLabel = customRange.start === customRange.end
        ? fmtDate(customRange.start)
        : `${fmtDate(customRange.start)} – ${fmtDate(customRange.end)}`;
    } else if (customRange.start) {
      scopeLabel = `ตั้งแต่ ${fmtDate(customRange.start)}`;
    } else {
      scopeLabel = `ถึง ${fmtDate(customRange.end)}`;
    }
  } else if (drill?.start && drill?.end) {
    scopeItems = list.filter(x => x.date >= drill.start && x.date <= drill.end);
    scopeLabel = drill.label || `${fmtDate(drill.start)} – ${fmtDate(drill.end)}`;
  } else if (/^\d{4}-\d{2}$/.test(selectedMonth || '')) {
    scopeItems = list.filter(x => String(x.date || '').slice(0, 7) === selectedMonth);
    scopeLabel = selectedMonth;
  } else {
    scopeItems = list;
    scopeLabel = 'ทั้งหมด';
  }

  const q = String(search || '').trim().toLowerCase();
  const fType = ['expense', 'income', 'transfer'].includes(type) ? type : 'all';
  const fCat = String(category || '').trim();
  const fAcc = String(account || '').trim();

  const items = scopeItems.filter(item => {
    const normalizedType = normalizeTransactionType(item.type);
    const catLabel = normalizeFinanceCategoryLabel(item.category, normalizedType);
    const title = getTransactionTitle(item);
    const accountLabel = getTransactionAccountLabel(item);
    const sourceLabel = getTransactionSourceLabel(item.source);

    if (drill?.categoryLabel) {
      const rawList = Array.isArray(drill.rawCategories) ? drill.rawCategories : [];
      const matchesDrillCat = catLabel === drill.categoryLabel || rawList.includes(item.category);
      if (!matchesDrillCat) return false;
    }
    if (fType !== 'all' && normalizedType !== fType) return false;
    if (fCat && item.category !== fCat && catLabel !== fCat) return false;
    if (fAcc && accountLabel !== fAcc) return false;
    if (q) {
      const haystack = [
        title,
        item.merchant || '',
        item.payee || '',
        item.note || '',
        item.category || '',
        catLabel,
        accountLabel,
        sourceLabel,
        item.source || '',
        TRANSACTION_TYPE_META[normalizedType].label
      ].join(' ').toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  return {
    valid: true,
    error: '',
    scopeItems,
    items,
    scopeLabel
  };
}

export function summarizeTransactions(records = []) {
  let income = 0;
  let expense = 0;
  let transferTotal = 0;
  let incomeCount = 0;
  let expenseCount = 0;
  let transferCount = 0;

  for (const row of Array.isArray(records) ? records : []) {
    if (!row) continue;
    const amt = Number(row.amount);
    const safeAmt = Number.isFinite(amt) && amt > 0 ? amt : 0;
    const type = normalizeTransactionType(row.type);
    if (type === 'income') {
      income += safeAmt;
      incomeCount += 1;
    } else if (type === 'transfer') {
      transferTotal += safeAmt;
      transferCount += 1;
    } else {
      expense += safeAmt;
      expenseCount += 1;
    }
  }
  income = round2(income);
  expense = round2(expense);
  transferTotal = round2(transferTotal);
  return {
    income,
    expense,
    net: round2(income - expense),
    transferTotal,
    incomeCount,
    expenseCount,
    transferCount,
    totalCount: incomeCount + expenseCount + transferCount
  };
}

export function formatTransactionDayLabel(dateStr, today = localDateStr()) {
  if (!isDateStr(dateStr)) return 'ไม่ระบุวันที่';
  const safeToday = isDateStr(today) ? today : localDateStr();
  if (dateStr === safeToday) return `วันนี้ · ${fmtDate(dateStr)}`;
  if (dateStr === addDays(safeToday, -1)) return `เมื่อวาน · ${fmtDate(dateStr)}`;
  return fmtDate(dateStr);
}

export function sortTransactionsNewestFirst(records = []) {
  return (Array.isArray(records) ? records.slice() : []).sort((a, b) => {
    const dateCmp = String(b?.date || '').localeCompare(String(a?.date || ''));
    if (dateCmp !== 0) return dateCmp;
    const timeCmp = String(b?.time || '').localeCompare(String(a?.time || ''));
    if (timeCmp !== 0) return timeCmp;
    return String(b?.createdAt || '').localeCompare(String(a?.createdAt || ''));
  });
}

export function groupTransactionsByDate(records = [], { today = localDateStr() } = {}) {
  const sorted = sortTransactionsNewestFirst(records);
  const groups = [];
  const byDate = new Map();

  for (const row of sorted) {
    const key = isDateStr(row?.date) ? row.date : '__unknown__';
    let group = byDate.get(key);
    if (!group) {
      group = {
        date: key === '__unknown__' ? '' : key,
        label: formatTransactionDayLabel(key === '__unknown__' ? '' : key, today),
        items: [],
        summary: null
      };
      byDate.set(key, group);
      groups.push(group);
    }
    const normalizedType = normalizeTransactionType(row?.type);
    const categoryLabel = normalizeFinanceCategoryLabel(row?.category, normalizedType);
    group.items.push({
      ...row,
      type: normalizedType,
      title: getTransactionTitle(row),
      categoryLabel,
      icon: getFinanceCategoryIcon(categoryLabel),
      accountLabel: getTransactionAccountLabel(row),
      sourceLabel: getTransactionSourceLabel(row?.source)
    });
  }

  for (const group of groups) {
    group.summary = summarizeTransactions(group.items);
  }
  return groups;
}

export function getActiveFilterChips({
  search = '',
  type = 'all',
  category = '',
  account = '',
  dateStart = '',
  dateEnd = '',
  drill = null
} = {}) {
  const chips = [];
  const cleanSearch = String(search || '').trim();
  if (cleanSearch) {
    chips.push({ key: 'search', label: `ค้นหา: “${cleanSearch}”` });
  }
  if (['expense', 'income', 'transfer'].includes(type)) {
    chips.push({ key: 'type', label: `ประเภท: ${TRANSACTION_TYPE_META[type].label}` });
  }
  if (String(category || '').trim()) {
    chips.push({ key: 'category', label: `หมวด: ${String(category).trim()}` });
  }
  if (String(account || '').trim()) {
    chips.push({ key: 'account', label: `บัญชี: ${String(account).trim()}` });
  }
  if (dateStart || dateEnd) {
    const rangeText = dateStart && dateEnd
      ? `${fmtDate(dateStart)} – ${fmtDate(dateEnd)}`
      : dateStart
        ? `ตั้งแต่ ${fmtDate(dateStart)}`
        : `ถึง ${fmtDate(dateEnd)}`;
    chips.push({ key: 'range', label: `ช่วงวันที่: ${rangeText}` });
  }
  if (drill?.start && drill?.end && !(dateStart || dateEnd)) {
    const label = drill.label || `${fmtDate(drill.start)} – ${fmtDate(drill.end)}`;
    chips.push({
      key: 'drill',
      label: drill.categoryLabel ? `จากภาพรวม: ${label} · ${drill.categoryLabel}` : `จากภาพรวม: ${label}`
    });
  } else if (drill?.categoryLabel) {
    chips.push({ key: 'drill-cat', label: `หมวดภาพรวม: ${drill.categoryLabel}` });
  }
  return chips;
}
