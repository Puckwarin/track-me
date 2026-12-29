import {
  daysBetween,
  isValidCalendarDate,
  localDateStr,
  shiftMonth
} from './util.js';
import { normalizeExpenseKeyword } from './expenseLogic.js';
import {
  getFinanceCategoryIcon,
  normalizeFinanceCategoryLabel
} from './financeAnalytics.js';

export const OVERALL_BUDGET_KEY = '__overall__';
export const MAX_MONEY_AMOUNT = 100_000_000;
export const MAX_GOAL_ENTRIES = 500;

export const BUDGET_STATUS_META = {
  within: { key: 'within', label: 'ปกติ', tone: 'good' },
  near: { key: 'near', label: 'ใกล้เต็มงบ', tone: 'warn' },
  over: { key: 'over', label: 'เกินงบ', tone: 'over' },
  unset: { key: 'unset', label: 'ยังไม่ตั้งงบ', tone: 'neutral' }
};

export const GOAL_ENTRY_TYPES = {
  initial: { key: 'initial', label: 'ยอดเริ่มต้น', sign: 1 },
  contribution: { key: 'contribution', label: 'ออมเพิ่ม', sign: 1 },
  withdrawal: { key: 'withdrawal', label: 'ถอนออก', sign: -1 },
  correction_in: { key: 'correction_in', label: 'ปรับเพิ่ม', sign: 1 },
  correction_out: { key: 'correction_out', label: 'ปรับลด', sign: -1 }
};

const round2 = v => Math.round((Number(v) || 0) * 100) / 100;
const round1 = v => Math.round((Number(v) || 0) * 10) / 10;

export function isValidMonthStr(ym) {
  if (!/^\d{4}-\d{2}$/.test(String(ym || ''))) return false;
  const [, m] = String(ym).split('-').map(Number);
  return m >= 1 && m <= 12;
}

export function formatMonthLabelTh(ym, { long = false } = {}) {
  if (!isValidMonthStr(ym)) return String(ym || '');
  try {
    const [y, m] = ym.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString('th-TH', {
      month: long ? 'long' : 'short',
      year: long ? 'numeric' : '2-digit'
    });
  } catch {
    return ym;
  }
}

function stableHashPair(input) {
  const normalized = normalizeExpenseKeyword(input);
  let first = 2166136261;
  let second = 2654435761;
  for (const char of normalized) {
    first = Math.imul(first ^ char.charCodeAt(0), 16777619) >>> 0;
    second = Math.imul(second ^ char.charCodeAt(0), 2246822519) >>> 0;
  }
  return `${first.toString(36)}_${second.toString(36)}`;
}

export function monthlyBudgetDocId(month, category) {
  const safeMonth = isValidMonthStr(month) ? month.replace('-', '_') : '0000_00';
  if (category === OVERALL_BUDGET_KEY) {
    return `expense_budget_month_${safeMonth}_overall`;
  }
  return `expense_budget_month_${safeMonth}_${stableHashPair(category)}`;
}

export function goalDocId(planId) {
  const safe = String(planId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60);
  return `goal_${safe || Date.now().toString(36)}`;
}

/**
 * Validate a category or overall monthly budget input.
 */
export function validateBudgetInput({
  month,
  category,
  amount,
  allowedCategories = [],
  existingCategories = [],
  isEdit = false
} = {}) {
  const errors = {};
  if (!isValidMonthStr(month)) {
    errors.month = 'กรุณาเลือกเดือนที่ถูกต้อง (YYYY-MM)';
  }
  const cat = String(category || '').trim();
  const isOverall = cat === OVERALL_BUDGET_KEY;
  if (!cat) {
    errors.category = 'กรุณาเลือกหมวดหมู่';
  } else if (!isOverall && allowedCategories.length > 0 && !allowedCategories.includes(cat)) {
    errors.category = 'หมวดหมู่ที่เลือกไม่รองรับ';
  } else if (!isEdit && existingCategories.includes(cat)) {
    errors.category = isOverall
      ? 'มีงบรวมของเดือนนี้อยู่แล้ว กรุณาแก้ไขรายการเดิมแทน'
      : `มีงบหมวด “${cat}” ของเดือนนี้อยู่แล้ว กรุณาแก้ไขรายการเดิมแทน`;
  }
  const num = Number(amount);
  if (amount === '' || amount == null || !Number.isFinite(num)) {
    errors.amount = 'กรุณากรอกจำนวนเงินงบประมาณ';
  } else if (num <= 0) {
    errors.amount = 'จำนวนเงินงบประมาณต้องมากกว่า 0 บาท';
  } else if (num > MAX_MONEY_AMOUNT) {
    errors.amount = 'จำนวนเงินงบประมาณต้องไม่เกิน 100,000,000 บาท';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    data: {
      month: String(month || '').trim(),
      category: cat,
      amount: Number.isFinite(num) ? round2(num) : 0
    }
  };
}

export function buildMonthlyBudgetPayload(month, category, amount, nowIso = new Date().toISOString()) {
  const id = monthlyBudgetDocId(month, category);
  return {
    id,
    schemaVersion: '1.0',
    kind: 'expense_budget_month',
    month,
    category,
    amount: round2(amount),
    updatedAt: nowIso
  };
}

/**
 * Extract legacy default category budgets from settings list (ignores month-specific docs).
 */
export function extractDefaultBudgets(settings = [], allowedCategories = []) {
  const map = {};
  for (const item of Array.isArray(settings) ? settings : []) {
    if (!item || item.kind !== 'expense_budget' || item.month) continue;
    const cat = String(item.category || '').trim();
    const amount = Number(item.amount);
    if (!cat || !Number.isFinite(amount) || amount <= 0 || amount > MAX_MONEY_AMOUNT) continue;
    if (allowedCategories.length > 0 && !allowedCategories.includes(cat)) continue;
    map[cat] = round2(amount);
  }
  return map;
}

/**
 * Resolve effective budgets for a given month:
 * - Prefers month-specific `expense_budget_month` documents.
 * - Falls back to legacy global `expense_budget` defaults if the month has no overrides yet.
 */
export function resolveMonthBudgets(settings = [], month, allowedCategories = []) {
  const safeSettings = Array.isArray(settings) ? settings : [];
  const defaultBudgets = extractDefaultBudgets(safeSettings, allowedCategories);
  const monthDocs = safeSettings.filter(item =>
    item && item.kind === 'expense_budget_month' && item.month === month
  );

  if (monthDocs.length > 0) {
    const categories = {};
    const docIds = {};
    let overall = null;
    let overallDocId = null;
    for (const doc of monthDocs) {
      const amount = Number(doc.amount);
      if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_MONEY_AMOUNT) continue;
      if (doc.category === OVERALL_BUDGET_KEY) {
        overall = round2(amount);
        overallDocId = doc.id;
      } else {
        const cat = String(doc.category || '').trim();
        if (!cat) continue;
        if (allowedCategories.length > 0 && !allowedCategories.includes(cat)) continue;
        categories[cat] = round2(amount);
        docIds[cat] = doc.id;
      }
    }
    return {
      month,
      categories,
      docIds,
      overall,
      overallDocId,
      isMonthSpecific: true,
      isUsingDefaults: false,
      hasAnyBudget: overall !== null || Object.keys(categories).length > 0
    };
  }

  const hasDefaults = Object.keys(defaultBudgets).length > 0;
  return {
    month,
    categories: { ...defaultBudgets },
    docIds: {},
    overall: null,
    overallDocId: null,
    isMonthSpecific: false,
    isUsingDefaults: hasDefaults,
    hasAnyBudget: hasDefaults
  };
}

/**
 * Build atomic operations to copy previous month's effective budgets into `targetMonth`.
 */
export function buildCopyPreviousMonthBudgetOps(settings = [], targetMonth, allowedCategories = [], nowIso = new Date().toISOString()) {
  if (!isValidMonthStr(targetMonth)) {
    return { valid: false, error: 'เดือนปลายทางไม่ถูกต้อง', ops: [], count: 0, sourceMonth: '' };
  }
  const sourceMonth = shiftMonth(targetMonth, -1);
  const source = resolveMonthBudgets(settings, sourceMonth, allowedCategories);
  if (!source.hasAnyBudget) {
    return {
      valid: false,
      error: `ไม่พบงบประมาณใน${formatMonthLabelTh(sourceMonth, { long: true })}สำหรับคัดลอก`,
      ops: [],
      count: 0,
      sourceMonth
    };
  }

  const ops = [];
  if (source.overall !== null && source.overall > 0) {
    const record = buildMonthlyBudgetPayload(targetMonth, OVERALL_BUDGET_KEY, source.overall, nowIso);
    ops.push({ type: 'replace', collection: 'settings', record });
  }
  for (const [category, amount] of Object.entries(source.categories)) {
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const record = buildMonthlyBudgetPayload(targetMonth, category, amount, nowIso);
    ops.push({ type: 'replace', collection: 'settings', record });
  }

  return {
    valid: ops.length > 0,
    error: ops.length > 0 ? '' : 'ไม่มีรายการงบประมาณที่สามารถคัดลอกได้',
    ops,
    count: ops.length,
    sourceMonth,
    targetMonth,
    sourceOverall: source.overall,
    sourceCategoryCount: Object.keys(source.categories).length
  };
}

function classifyBudgetStatus(spent, limit) {
  if (!Number.isFinite(limit) || limit <= 0) return 'unset';
  const ratio = spent / limit;
  if (ratio >= 1) return 'over';
  if (ratio >= 0.8) return 'near';
  return 'within';
}

/**
 * WP4.2 — Spending Tracker: connects resolved monthly budgets to actual expense records.
 * Strictly excludes transfers and income; groups by normalized expense category; uses `record.date`.
 */
export function calculateMonthlyBudgetTracker(records = [], settings = [], month, allowedCategories = []) {
  const safeMonth = isValidMonthStr(month) ? month : localDateStr().slice(0, 7);
  const resolved = resolveMonthBudgets(settings, safeMonth, allowedCategories);

  // Sum actual expenses by normalized category for the selected month only (excluding income & transfer)
  const spentByCategory = new Map();
  const countByCategory = new Map();
  const rawCatsByCategory = new Map();
  let totalMonthExpense = 0;
  let monthExpenseCount = 0;
  let transferCountExcluded = 0;

  for (const record of Array.isArray(records) ? records : []) {
    if (!record || !isValidCalendarDate(record.date)) continue;
    if (record.date.slice(0, 7) !== safeMonth) continue;
    if (record.type === 'transfer') {
      transferCountExcluded += 1;
      continue;
    }
    if (record.type === 'income') continue;
    const amt = Number(record.amount);
    if (!Number.isFinite(amt) || amt <= 0) continue;

    const rawCat = String(record.category || 'อื่น ๆ').trim() || 'อื่น ๆ';
    const label = normalizeFinanceCategoryLabel(rawCat, 'expense');
    spentByCategory.set(label, round2((spentByCategory.get(label) || 0) + amt));
    countByCategory.set(label, (countByCategory.get(label) || 0) + 1);
    if (!rawCatsByCategory.has(label)) rawCatsByCategory.set(label, new Set());
    rawCatsByCategory.get(label).add(rawCat);
    totalMonthExpense += amt;
    monthExpenseCount += 1;
  }

  totalMonthExpense = round2(totalMonthExpense);

  const items = Object.entries(resolved.categories)
    .map(([category, rawBudget]) => {
      const budget = Number(rawBudget);
      if (!Number.isFinite(budget) || budget <= 0) return null;
      const spent = spentByCategory.get(category) || 0;
      const count = countByCategory.get(category) || 0;
      const rawCategories = [...(rawCatsByCategory.get(category) || new Set([category]))];
      const remaining = round2(Math.max(0, budget - spent));
      const overAmount = round2(Math.max(0, spent - budget));
      const usedPct = round1((spent / budget) * 100);
      const progressPct = Math.min(100, Math.max(0, usedPct));
      const status = classifyBudgetStatus(spent, budget);
      return {
        category,
        icon: getFinanceCategoryIcon(category),
        rawCategories,
        budget: round2(budget),
        spent,
        count,
        remaining,
        overAmount,
        variance: round2(budget - spent), // positive = under budget, negative = over budget
        usedPct,
        progressPct,
        status,
        statusLabel: BUDGET_STATUS_META[status].label,
        docId: resolved.docIds[category] || null,
        isDefault: resolved.isUsingDefaults
      };
    })
    .filter(Boolean)
    .sort((a, b) => {
      const rank = { over: 0, near: 1, within: 2 };
      const diff = (rank[a.status] ?? 3) - (rank[b.status] ?? 3);
      if (diff !== 0) return diff;
      if (b.usedPct !== a.usedPct) return b.usedPct - a.usedPct;
      return a.category.localeCompare(b.category, 'th');
    });

  // Categories with spending but no budget assigned yet
  const unbudgeted = [...spentByCategory.entries()]
    .filter(([cat]) => !Object.hasOwn(resolved.categories, cat))
    .map(([category, spent]) => ({
      category,
      icon: getFinanceCategoryIcon(category),
      rawCategories: [...(rawCatsByCategory.get(category) || new Set([category]))],
      spent: round2(spent),
      count: countByCategory.get(category) || 0
    }))
    .sort((a, b) => b.spent - a.spent);

  const sumCategoryBudgets = round2(items.reduce((s, item) => s + item.budget, 0));
  const spentInBudgeted = round2(items.reduce((s, item) => s + item.spent, 0));
  const effectiveTotalBudget = resolved.overall !== null
    ? resolved.overall
    : sumCategoryBudgets;
  const effectiveTotalSpent = resolved.overall !== null
    ? totalMonthExpense
    : spentInBudgeted;
  const totalRemaining = effectiveTotalBudget > 0
    ? round2(Math.max(0, effectiveTotalBudget - effectiveTotalSpent))
    : 0;
  const totalOverAmount = effectiveTotalBudget > 0
    ? round2(Math.max(0, effectiveTotalSpent - effectiveTotalBudget))
    : 0;
  const totalUsedPct = effectiveTotalBudget > 0
    ? round1((effectiveTotalSpent / effectiveTotalBudget) * 100)
    : 0;
  const totalProgressPct = Math.min(100, Math.max(0, totalUsedPct));
  const overallStatus = effectiveTotalBudget > 0
    ? classifyBudgetStatus(effectiveTotalSpent, effectiveTotalBudget)
    : 'unset';

  const overCount = items.filter(i => i.status === 'over').length;
  const nearCount = items.filter(i => i.status === 'near').length;
  const withinCount = items.filter(i => i.status === 'within').length;

  return {
    month: safeMonth,
    monthLabel: formatMonthLabelTh(safeMonth, { long: true }),
    isMonthSpecific: resolved.isMonthSpecific,
    isUsingDefaults: resolved.isUsingDefaults,
    hasAnyBudget: resolved.hasAnyBudget,
    overallBudget: resolved.overall,
    overallDocId: resolved.overallDocId,
    sumCategoryBudgets,
    effectiveTotalBudget,
    effectiveTotalSpent,
    totalMonthExpense,
    monthExpenseCount,
    spentInBudgeted,
    totalRemaining,
    totalOverAmount,
    totalVariance: effectiveTotalBudget > 0 ? round2(effectiveTotalBudget - effectiveTotalSpent) : 0,
    totalUsedPct,
    totalProgressPct,
    overallStatus,
    overallStatusLabel: BUDGET_STATUS_META[overallStatus].label,
    overCount,
    nearCount,
    withinCount,
    transferCountExcluded,
    items,
    unbudgeted
  };
}

/**
 * Multi-month budget vs actual comparison for Reports (only includes months with budgets or expenses).
 */
export function buildMonthlyBudgetHistory(records = [], settings = [], anchorMonth, monthsCount = 6, allowedCategories = []) {
  const safeAnchor = isValidMonthStr(anchorMonth) ? anchorMonth : localDateStr().slice(0, 7);
  const count = Math.max(1, Math.min(12, Number(monthsCount) || 6));
  const rows = [];
  for (let i = count - 1; i >= 0; i--) {
    const ym = shiftMonth(safeAnchor, -i);
    const tracker = calculateMonthlyBudgetTracker(records, settings, ym, allowedCategories);
    if (tracker.hasAnyBudget || tracker.totalMonthExpense > 0) {
      rows.push({
        month: ym,
        label: formatMonthLabelTh(ym, { long: false }),
        budget: tracker.effectiveTotalBudget,
        actual: tracker.effectiveTotalSpent,
        totalExpense: tracker.totalMonthExpense,
        variance: tracker.totalVariance,
        usedPct: tracker.effectiveTotalBudget > 0 ? tracker.totalUsedPct : null,
        status: tracker.overallStatus
      });
    }
  }
  return rows;
}

// ============================================================
// WP4.3 — Financial Goals (Savings Goals with Manual Ledger)
// ============================================================

export function validateGoalInput({
  name,
  targetAmount,
  targetDate = '',
  initialSaved = '',
  note = '',
  isEdit = false
} = {}) {
  const errors = {};
  const trimmedName = String(name || '').trim();
  if (!trimmedName) {
    errors.name = 'กรุณาระบุชื่อเป้าหมายการออม';
  } else if (trimmedName.length > 80) {
    errors.name = 'ชื่อเป้าหมายยาวเกิน 80 ตัวอักษร';
  }

  const targetNum = Number(targetAmount);
  if (targetAmount === '' || targetAmount == null || !Number.isFinite(targetNum)) {
    errors.targetAmount = 'กรุณากรอกยอดเป้าหมาย';
  } else if (targetNum <= 0) {
    errors.targetAmount = 'ยอดเป้าหมายต้องมากกว่า 0 บาท';
  } else if (targetNum > MAX_MONEY_AMOUNT) {
    errors.targetAmount = 'ยอดเป้าหมายต้องไม่เกิน 100,000,000 บาท';
  }

  const cleanDate = String(targetDate || '').trim();
  if (cleanDate && !isValidCalendarDate(cleanDate)) {
    errors.targetDate = 'วันที่เป้าหมายไม่ถูกต้องตามปฏิทิน';
  }

  let initialNum = 0;
  if (!isEdit && initialSaved !== '' && initialSaved != null) {
    const parsed = Number(initialSaved);
    if (!Number.isFinite(parsed) || parsed < 0) {
      errors.initialSaved = 'ยอดออมเริ่มต้นต้องไม่ติดลบ';
    } else if (parsed > MAX_MONEY_AMOUNT) {
      errors.initialSaved = 'ยอดออมเริ่มต้นต้องไม่เกิน 100,000,000 บาท';
    } else {
      initialNum = round2(parsed);
    }
  }

  const cleanNote = String(note || '').trim();
  if (cleanNote.length > 200) {
    errors.note = 'หมายเหตุยาวเกิน 200 ตัวอักษร';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    data: {
      name: trimmedName,
      targetAmount: Number.isFinite(targetNum) ? round2(targetNum) : 0,
      targetDate: cleanDate,
      initialSaved: initialNum,
      note: cleanNote
    }
  };
}

export function validateGoalEntryInput({
  type = 'contribution',
  amount,
  date,
  note = '',
  currentSaved = 0
} = {}) {
  const errors = {};
  if (!Object.hasOwn(GOAL_ENTRY_TYPES, type) || type === 'initial') {
    errors.type = 'ประเภทรายการไม่ถูกต้อง';
  }
  const num = Number(amount);
  if (amount === '' || amount == null || !Number.isFinite(num)) {
    errors.amount = 'กรุณากรอกจำนวนเงิน';
  } else if (num <= 0) {
    errors.amount = 'จำนวนเงินต้องมากกว่า 0 บาท';
  } else if (num > MAX_MONEY_AMOUNT) {
    errors.amount = 'จำนวนเงินต้องไม่เกิน 100,000,000 บาท';
  } else if (GOAL_ENTRY_TYPES[type]?.sign === -1 && num > currentSaved + 0.004) {
    errors.amount = `ไม่สามารถถอน/ปรับลดเกินยอดที่บันทึกไว้ (${currentSaved.toLocaleString('th-TH')} บาท)`;
  }

  const cleanDate = String(date || '').trim();
  if (!isValidCalendarDate(cleanDate)) {
    errors.date = 'กรุณาเลือกวันที่ให้ถูกต้อง';
  }

  const cleanNote = String(note || '').trim();
  if (cleanNote.length > 200) {
    errors.note = 'หมายเหตุยาวเกิน 200 ตัวอักษร';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    data: {
      type,
      amount: Number.isFinite(num) ? round2(num) : 0,
      date: cleanDate,
      note: cleanNote
    }
  };
}

export function sanitizeGoalEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const type = Object.hasOwn(GOAL_ENTRY_TYPES, raw.type) ? raw.type : null;
  const amount = Number(raw.amount);
  if (!type || !Number.isFinite(amount) || amount <= 0 || amount > MAX_MONEY_AMOUNT) return null;
  if (!isValidCalendarDate(raw.date)) return null;
  const id = typeof raw.id === 'string' && /^[\w-]{1,60}$/.test(raw.id)
    ? raw.id
    : `ge_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    type,
    amount: round2(amount),
    date: raw.date,
    note: String(raw.note || '').trim().slice(0, 200),
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt.slice(0, 40) : new Date().toISOString()
  };
}

export function extractSavingsGoals(settings = []) {
  return (Array.isArray(settings) ? settings : [])
    .filter(item => item && item.kind === 'savings_goal' && /^[\w-]{1,80}$/.test(String(item.planId || '')))
    .map(item => {
      const targetAmount = Number(item.amount);
      if (!String(item.name || '').trim() || !Number.isFinite(targetAmount) || targetAmount <= 0) return null;
      const entries = (Array.isArray(item.items) ? item.items : [])
        .map(sanitizeGoalEntry)
        .filter(Boolean)
        .slice(-MAX_GOAL_ENTRIES);
      return {
        id: item.id || goalDocId(item.planId),
        kind: 'savings_goal',
        planId: item.planId,
        name: String(item.name).trim().slice(0, 80),
        amount: round2(targetAmount),
        nextDate: isValidCalendarDate(item.nextDate) ? item.nextDate : '',
        status: item.status === 'archived' ? 'archived' : 'active',
        note: String(item.note || '').trim().slice(0, 200),
        items: entries,
        createdAt: item.createdAt || new Date().toISOString(),
        updatedAt: item.updatedAt || new Date().toISOString()
      };
    })
    .filter(Boolean);
}

export function buildSavingsGoalPayload({
  planId,
  name,
  targetAmount,
  targetDate = '',
  status = 'active',
  note = '',
  items = [],
  createdAt = new Date().toISOString(),
  updatedAt = new Date().toISOString()
}) {
  const safePlanId = String(planId || `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60);
  const safeItems = (Array.isArray(items) ? items : [])
    .map(sanitizeGoalEntry)
    .filter(Boolean)
    .slice(-MAX_GOAL_ENTRIES);
  const payload = {
    id: goalDocId(safePlanId),
    schemaVersion: '1.0',
    kind: 'savings_goal',
    planId: safePlanId,
    name: String(name || '').trim().slice(0, 80),
    amount: round2(targetAmount),
    status: status === 'archived' ? 'archived' : 'active',
    note: String(note || '').trim().slice(0, 200),
    items: safeItems,
    createdAt,
    updatedAt
  };
  if (isValidCalendarDate(targetDate)) {
    payload.nextDate = targetDate;
  }
  return payload;
}

/**
 * Edit goal details while strictly preserving all existing contribution history.
 */
export function editGoalDetailsPreservingHistory(existingGoal, updates, nowIso = new Date().toISOString()) {
  return buildSavingsGoalPayload({
    planId: existingGoal.planId,
    name: updates.name ?? existingGoal.name,
    targetAmount: updates.targetAmount ?? existingGoal.amount,
    targetDate: updates.targetDate !== undefined ? updates.targetDate : (existingGoal.nextDate || ''),
    status: updates.status ?? existingGoal.status,
    note: updates.note !== undefined ? updates.note : (existingGoal.note || ''),
    items: existingGoal.items || [],
    createdAt: existingGoal.createdAt || nowIso,
    updatedAt: nowIso
  });
}

export function appendGoalEntry(existingGoal, entryInput, nowIso = new Date().toISOString()) {
  const entry = sanitizeGoalEntry({
    id: entryInput.id || `ge_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    type: entryInput.type,
    amount: entryInput.amount,
    date: entryInput.date,
    note: entryInput.note || '',
    createdAt: nowIso
  });
  if (!entry) return null;
  const nextItems = [...(Array.isArray(existingGoal.items) ? existingGoal.items : []), entry].slice(-MAX_GOAL_ENTRIES);
  return buildSavingsGoalPayload({
    planId: existingGoal.planId,
    name: existingGoal.name,
    targetAmount: existingGoal.amount,
    targetDate: existingGoal.nextDate || '',
    status: existingGoal.status,
    note: existingGoal.note || '',
    items: nextItems,
    createdAt: existingGoal.createdAt || nowIso,
    updatedAt: nowIso
  });
}

export function removeGoalEntry(existingGoal, entryId, nowIso = new Date().toISOString()) {
  const nextItems = (Array.isArray(existingGoal.items) ? existingGoal.items : []).filter(item => item.id !== entryId);
  return buildSavingsGoalPayload({
    planId: existingGoal.planId,
    name: existingGoal.name,
    targetAmount: existingGoal.amount,
    targetDate: existingGoal.nextDate || '',
    status: existingGoal.status,
    note: existingGoal.note || '',
    items: nextItems,
    createdAt: existingGoal.createdAt || nowIso,
    updatedAt: nowIso
  });
}

export function computeGoalProgress(goal, { today = localDateStr() } = {}) {
  const targetAmount = round2(Math.max(0, Number(goal?.amount) || 0));
  const rawEntries = (Array.isArray(goal?.items) ? goal.items : []).map(sanitizeGoalEntry).filter(Boolean);
  const sortedEntries = rawEntries.slice().sort((a, b) =>
    String(b.date).localeCompare(String(a.date)) || String(b.createdAt).localeCompare(String(a.createdAt))
  );

  let totalAdded = 0;
  let totalWithdrawn = 0;
  for (const e of rawEntries) {
    const sign = GOAL_ENTRY_TYPES[e.type]?.sign ?? 1;
    if (sign >= 0) totalAdded += e.amount;
    else totalWithdrawn += e.amount;
  }

  const rawSaved = round2(totalAdded - totalWithdrawn);
  const savedAmount = Math.max(0, rawSaved);
  const remainingAmount = round2(Math.max(0, targetAmount - savedAmount));
  const rawPct = targetAmount > 0 ? round1((savedAmount / targetAmount) * 100) : 0;
  const progressPct = Math.min(100, Math.max(0, rawPct));
  const isCompleted = targetAmount > 0 && savedAmount >= targetAmount;
  const overSavedAmount = isCompleted ? round2(Math.max(0, savedAmount - targetAmount)) : 0;

  let daysRemaining = null;
  let isOverdue = false;
  let suggestedPerMonth = null;
  let timeStatusLabel = '';

  const safeToday = isValidCalendarDate(today) ? today : localDateStr();
  if (isValidCalendarDate(goal?.nextDate)) {
    daysRemaining = daysBetween(safeToday, goal.nextDate);
    if (isCompleted) {
      timeStatusLabel = 'บรรลุเป้าหมายแล้ว';
    } else if (daysRemaining < 0) {
      isOverdue = true;
      timeStatusLabel = `เลยกำหนด ${Math.abs(daysRemaining)} วัน`;
    } else if (daysRemaining === 0) {
      timeStatusLabel = 'ครบกำหนดวันนี้';
    } else {
      timeStatusLabel = `เหลือเวลา ${daysRemaining} วัน`;
      const approxMonths = Math.max(1, daysRemaining / 30.44);
      suggestedPerMonth = round2(remainingAmount / approxMonths);
    }
  }

  return {
    ...goal,
    targetAmount,
    savedAmount,
    totalAdded: round2(totalAdded),
    totalWithdrawn: round2(totalWithdrawn),
    remainingAmount,
    overSavedAmount,
    rawPct,
    progressPct,
    isCompleted,
    entryCount: rawEntries.length,
    entries: sortedEntries,
    daysRemaining,
    isOverdue,
    suggestedPerMonth,
    timeStatusLabel
  };
}

export function summarizeGoals(settings = [], { today = localDateStr() } = {}) {
  const all = extractSavingsGoals(settings).map(g => computeGoalProgress(g, { today }));
  const active = all.filter(g => g.status === 'active').sort((a, b) => {
    if (a.isCompleted !== b.isCompleted) return a.isCompleted ? 1 : -1;
    if (a.nextDate && b.nextDate) return a.nextDate.localeCompare(b.nextDate);
    if (a.nextDate) return -1;
    if (b.nextDate) return 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
  const archived = all.filter(g => g.status === 'archived').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const totalTargetActive = round2(active.reduce((s, g) => s + g.targetAmount, 0));
  const totalSavedActive = round2(active.reduce((s, g) => s + g.savedAmount, 0));
  const completedCount = active.filter(g => g.isCompleted).length;
  const overallPct = totalTargetActive > 0 ? Math.min(100, round1((totalSavedActive / totalTargetActive) * 100)) : 0;

  return {
    all,
    active,
    archived,
    activeCount: active.length,
    archivedCount: archived.length,
    completedCount,
    totalTargetActive,
    totalSavedActive,
    totalRemainingActive: round2(Math.max(0, totalTargetActive - totalSavedActive)),
    overallPct
  };
}
