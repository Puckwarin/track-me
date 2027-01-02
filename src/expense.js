// บันทึกรายรับ-รายจ่าย + สแกนสลิปอัตโนมัติ (OCR ในเครื่องเท่านั้น ไม่เก็บรูปภาพลง Firebase)
import { createRecordRepository } from './repositories/recordRepository.js';
import { firestoreRecordStore } from './repositories/firestoreRecordStore.js';
import { state, getAuthEpoch, isAuthEpochCurrent, registerAccountResetHook } from './state.js';
import { $, esc, fmtDate, isValidCalendarDate, localDateStr, shiftMonth, toCsv, downloadFile, toast, openModal, confirmDialog } from './util.js';
import { iconSvg } from './icons.js';
import { bindSwipeRows, detailsToggleHtml, emptyState, errorState, loadingState, renderScanProgressStatus } from './ui.js';
import { guardPreviewWrite, isPreviewMode } from './preview.js';
import { parseStatementText } from './statementParser.js';
import {
  advanceRecurringDate, buildExpenseMonthCsvRows, detectRecurringExpenses,
  estimateMonthlyRecurringTotal, expenseSettingDocId, normalizeExpenseKeyword, suggestExpenseCategory
} from './expenseLogic.js';
import { getFrequentExpenses, readQuickDefaults, saveQuickDefaults } from './quickCapture.js';
import {
  createSubmitLock,
  isSessionTransitionError,
  planSafeImportWrites,
  SessionTransitionError
} from './batch.js';
import { syncState } from './sync.js';
import {
  buildFinanceDashboardData,
  formatMoneyTh,
  getFinanceCategoryIcon,
  getTransactionTitle,
  normalizeFinanceCategoryLabel
} from './financeAnalytics.js';
import { buildFinanceDashboardHtml, hydrateFinanceDashboard } from './financeDashboard.js';
import { buildFinanceReportsHtml, hydrateFinanceReports } from './financeReports.js';
import { resolveReportPeriod } from './financeReportsAnalytics.js';
import { analyzeFinancialIntelligence, buildFinancialContext } from './financeIntelligence.js';
import {
  GOAL_ENTRY_TYPES,
  OVERALL_BUDGET_KEY,
  appendGoalEntry,
  buildCopyPreviousMonthBudgetOps,
  buildMonthlyBudgetHistory,
  buildMonthlyBudgetPayload,
  buildSavingsGoalPayload,
  calculateMonthlyBudgetTracker,
  computeGoalProgress,
  editGoalDetailsPreservingHistory,
  extractSavingsGoals,
  formatMonthLabelTh,
  monthlyBudgetDocId,
  removeGoalEntry,
  resolveMonthBudgets,
  summarizeGoals,
  validateBudgetInput,
  validateGoalEntryInput,
  validateGoalInput
} from './budgetGoalsLogic.js';
import { buildBudgetPlannerHtml, renderGoalHistoryRowsHtml } from './budgetGoalsView.js';
import {
  TRANSFER_CATEGORY,
  buildTransactionUpdatePatch,
  collectAvailableAccounts,
  filterTransactions,
  getActiveFilterChips,
  getTransactionSourceLabel,
  getTransactionTypeMeta,
  groupTransactionsByDate,
  normalizeTransactionType,
  summarizeTransactions,
  validateTransactionForm
} from './transactionHelpers.js';

export const EXPENSE_CATEGORIES = [
  'อาหาร',
  'เครื่องดื่ม/คาเฟ่',
  'ช้อปปิ้ง',
  'เดินทาง',
  'รถยนต์/ภาษี',
  'ค่าโทรศัพท์',
  'บิล/ค่าใช้จ่ายประจำ',
  'สุขภาพ',
  'สัตว์เลี้ยง',
  'ของใช้ในบ้าน',
  'อื่น ๆ'
];

export const INCOME_CATEGORIES = [
  'เงินเดือน',
  'รายได้เสริม',
  'โอนเข้า/คืนเงิน',
  'ลงทุน/ดอกเบี้ย',
  'อื่น ๆ'
];

const CAT_ICONS = {
  'อาหาร': '🍜',
  'เครื่องดื่ม/คาเฟ่': '☕',
  'ช้อปปิ้ง': '🛍️',
  'เดินทาง': '🚆',
  'บิล/ค่าใช้จ่ายประจำ': '🧾',
  'สุขภาพ': '💊',
  'สัตว์เลี้ยง': '🐾',
  'ของใช้ในบ้าน': '🧺',
  'เงินเดือน': '💼',
  'รายได้เสริม': '✨',
  'โอนเข้า/คืนเงิน': '🔄',
  'ลงทุน/ดอกเบี้ย': '📈',
  'อื่น ๆ': '💸'
};

let root;
let activeExpenseTab = 'log';
let txType = 'expense';
let editing = null; // { id, oldMonth } | null
let selectedMonth = localDateStr().slice(0, 7);
let pendingStatement = [];
let expenseRules = [];
let recurringExpenses = [];
let analyzedRecurringCandidates = [];
let frequentExpensePresets = [];
let manualCategoryTouched = false;
let dashboardPeriod = 'month';
let dashboardChartMode = 'compare';
let dashboardCustomStart = localDateStr().slice(0, 7) + '-01';
let dashboardCustomEnd = localDateStr();
let reportPeriod = 'this_month';
let reportChartMode = 'compare';
let reportCategoryMode = 'expense';
let reportCustomStart = localDateStr().slice(0, 7) + '-01';
let reportCustomEnd = localDateStr();
let budgetPlannerSubTab = 'budget'; // 'budget' | 'goals'
let budgetPlannerMonth = localDateStr().slice(0, 7);
let goalFilter = 'active'; // 'active' | 'archived'
let historyRangeFilter = null; // { start, end, label, categoryLabel, rawCategories } | null
let historyDateStart = '';
let historyDateEnd = '';
let historyAccountFilter = '';
let savedHistoryFilters = null;
const expenseSubmitLock = createSubmitLock();
const recordRepository = createRecordRepository(firestoreRecordStore);

function settingMutation(id, data) {
  return { type: 'replace', collection: 'settings', record: { ...data, id, schemaVersion: '1.0' } };
}

export function resetExpenseState() {
  activeExpenseTab = 'log';
  txType = 'expense';
  editing = null;
  selectedMonth = localDateStr().slice(0, 7);
  pendingStatement = [];
  expenseRules = [];
  recurringExpenses = [];
  analyzedRecurringCandidates = [];
  frequentExpensePresets = [];
  manualCategoryTouched = false;
  dashboardPeriod = 'month';
  dashboardChartMode = 'compare';
  dashboardCustomStart = localDateStr().slice(0, 7) + '-01';
  dashboardCustomEnd = localDateStr();
  reportPeriod = 'this_month';
  reportChartMode = 'compare';
  reportCategoryMode = 'expense';
  reportCustomStart = localDateStr().slice(0, 7) + '-01';
  reportCustomEnd = localDateStr();
  budgetPlannerSubTab = 'budget';
  budgetPlannerMonth = localDateStr().slice(0, 7);
  goalFilter = 'active';
  historyRangeFilter = null;
  historyDateStart = '';
  historyDateEnd = '';
  historyAccountFilter = '';
  savedHistoryFilters = null;
  shareHandlingStarted = false;
  expenseSubmitLock.clear();
  if (root?.isConnected) {
    resetForm();
    setExpenseTab('log');
    updateTypeUi();
    const stmtInput = $r('#ex-statement-text');
    if (stmtInput) stmtInput.value = '';
    const stmtStatus = $r('#ex-statement-status');
    if (stmtStatus) stmtStatus.textContent = '';
    const monthEl = $r('#ex-month');
    if (monthEl) monthEl.value = selectedMonth;
    const searchEl = $r('#ex-search');
    if (searchEl) searchEl.value = '';
    const typeEl = $r('#ex-filter-type');
    if (typeEl) typeEl.value = 'all';
    const catEl = $r('#ex-filter-cat');
    if (catEl) catEl.value = '';
    const accEl = $r('#ex-filter-account');
    if (accEl) accEl.value = '';
    const startEl = $r('#ex-filter-start');
    if (startEl) startEl.value = '';
    const endEl = $r('#ex-filter-end');
    if (endEl) endEl.value = '';
    renderPendingStatement();
    const dashHost = $r('#ex-finance-dashboard');
    if (dashHost && !state.uid && !isPreviewMode()) dashHost.innerHTML = '';
    const repHost = $r('#ex-finance-reports');
    if (repHost && !state.uid && !isPreviewMode()) repHost.innerHTML = '';
    const bpHost = $r('#ex-budget-planner');
    if (bpHost && !state.uid && !isPreviewMode()) bpHost.innerHTML = '';
    const drillBanner = $r('#ex-drill-banner');
    if (drillBanner) {
      drillBanner.innerHTML = '';
      drillBanner.classList.add('hidden');
    }
    const activeFiltersEl = $r('#ex-active-filters');
    if (activeFiltersEl) {
      activeFiltersEl.innerHTML = '';
      activeFiltersEl.classList.add('hidden');
    }
  }
}

registerAccountResetHook(() => {
  resetExpenseState();
});

function setExpenseTab(tab) {
  if (!root) return;
  activeExpenseTab = ['log', 'summary', 'reports', 'budgets', 'history'].includes(tab) ? tab : 'log';
  const group = (activeExpenseTab === 'log' || activeExpenseTab === 'history')
    ? 'log'
    : (activeExpenseTab === 'summary' || activeExpenseTab === 'reports')
      ? 'summary'
      : 'budgets';
  const groupPanelMap = {
    log: activeExpenseTab === 'history' ? 'ex-panel-history' : 'ex-panel-log',
    summary: activeExpenseTab === 'reports' ? 'ex-panel-reports' : 'ex-panel-summary',
    budgets: 'ex-panel-budgets'
  };
  root.querySelectorAll('[data-ex-group]').forEach(btn => {
    const on = btn.dataset.exGroup === group;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
    btn.setAttribute('tabindex', on ? '0' : '-1');
    const panelId = groupPanelMap[btn.dataset.exGroup];
    if (panelId) btn.setAttribute('aria-controls', panelId);
  });
  root.querySelectorAll('[data-ex-tab]').forEach(btn => {
    const target = btn.dataset.exTab;
    const isTop = Boolean(btn.dataset?.exGroup);
    if (isTop) return;
    const on = target === activeExpenseTab;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
    btn.setAttribute('tabindex', on ? '0' : '-1');
  });
  $('#ex-subbar-log', root)?.classList.toggle('hidden', group !== 'log');
  $('#ex-subbar-summary', root)?.classList.toggle('hidden', group !== 'summary');
  $('#ex-panel-log', root)?.classList.toggle('hidden', activeExpenseTab !== 'log');
  $('#ex-panel-summary', root)?.classList.toggle('hidden', activeExpenseTab !== 'summary');
  $('#ex-panel-reports', root)?.classList.toggle('hidden', activeExpenseTab !== 'reports');
  $('#ex-panel-budgets', root)?.classList.toggle('hidden', activeExpenseTab !== 'budgets');
  $('#ex-panel-history', root)?.classList.toggle('hidden', activeExpenseTab !== 'history');
}

function captureHistoryFilters() {
  if (savedHistoryFilters) return;
  savedHistoryFilters = {
    start: historyDateStart,
    end: historyDateEnd,
    account: historyAccountFilter,
    type: $r('#ex-filter-type')?.value || 'all',
    cat: $r('#ex-filter-cat')?.value || '',
    search: $r('#ex-search')?.value || ''
  };
}

function restoreHistoryFilters() {
  if (!savedHistoryFilters) return false;
  const prev = savedHistoryFilters;
  savedHistoryFilters = null;
  historyDateStart = prev.start;
  historyDateEnd = prev.end;
  historyAccountFilter = prev.account;
  if ($r('#ex-filter-start')) $r('#ex-filter-start').value = prev.start;
  if ($r('#ex-filter-end')) $r('#ex-filter-end').value = prev.end;
  if ($r('#ex-filter-account')) $r('#ex-filter-account').value = prev.account;
  if ($r('#ex-filter-type')) $r('#ex-filter-type').value = prev.type;
  if ($r('#ex-filter-cat')) $r('#ex-filter-cat').value = prev.cat;
  if ($r('#ex-search')) $r('#ex-search').value = prev.search;
  return true;
}

function enterHistoryDrillDown({ rangeFilter = null, typeVal = 'all', catVal = '' }) {
  if (rangeFilter) captureHistoryFilters();
  else savedHistoryFilters = null;
  historyRangeFilter = rangeFilter;
  historyDateStart = '';
  historyDateEnd = '';
  historyAccountFilter = '';
  if ($r('#ex-filter-start')) $r('#ex-filter-start').value = '';
  if ($r('#ex-filter-end')) $r('#ex-filter-end').value = '';
  if ($r('#ex-filter-account')) $r('#ex-filter-account').value = '';
  if ($r('#ex-filter-type')) $r('#ex-filter-type').value = typeVal;
  if ($r('#ex-filter-cat')) $r('#ex-filter-cat').value = catVal;
  if ($r('#ex-search')) $r('#ex-search').value = '';
  setExpenseTab('history');
  renderExpense();
}

const $r = s => $(s, root);
const fmtMoney = n => (Number(n) || 0).toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

function nowTimeStr() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function syncExpenseSettings() {
  const settings = Array.isArray(state.expenseSettings) ? state.expenseSettings : [];
  const legacyRules = settings.find(item => item.id === 'expense_rules')?.rules || [];
  expenseRules = [
    ...legacyRules,
    ...settings.filter(item => item.kind === 'expense_rule' && typeof item.keyword === 'string' && typeof item.category === 'string')
      .map(({ keyword, category }) => ({ keyword, category }))
  ];
  recurringExpenses = settings
    .filter(item => item.kind === 'expense_recurring' && /^[\w-]{1,80}$/.test(item.planId || '')
      && typeof item.merchant === 'string' && item.merchant.trim() && EXPENSE_CATEGORIES.includes(item.category)
      && Number.isFinite(Number(item.amount)) && Number(item.amount) > 0 && Number(item.amount) <= 100000000
      && ['monthly', 'yearly'].includes(item.frequency) && isValidExpenseDate(item.nextDate)
      && Number.isInteger(item.dayOfMonth) && item.dayOfMonth >= 1 && item.dayOfMonth <= 31)
    .sort((a, b) => a.nextDate.localeCompare(b.nextDate));
}

function updateExpenseSetting(id, data) {
  const settings = Array.isArray(state.expenseSettings) ? [...state.expenseSettings] : [];
  const index = settings.findIndex(item => item.id === id);
  const updated = { id, ...data };
  if (index >= 0) settings[index] = updated;
  else settings.push(updated);
  state.expenseSettings = settings;
  syncExpenseSettings();
}

function removeExpenseSetting(id) {
  state.expenseSettings = (state.expenseSettings || []).filter(item => item.id !== id);
  syncExpenseSettings();
}

async function rememberExpenseRules(rules, { uid = state.uid, epoch = getAuthEpoch() } = {}) {
  if (!uid || isPreviewMode() || !isAuthEpochCurrent(epoch, uid)) return;
  const latest = new Map();
  rules.forEach(rule => {
    const keyword = normalizeExpenseKeyword(rule.keyword);
    if (keyword && rule.category && (EXPENSE_CATEGORIES.includes(rule.category) || INCOME_CATEGORIES.includes(rule.category))) {
      latest.set(keyword, { keyword, category: rule.category });
    }
  });
  if (!latest.size) return;
  const entries = [...latest.values()].map(rule => {
    const id = expenseSettingDocId('expense_rule', rule.keyword);
    const data = buildExpenseRulePayload(rule);
    return { id, data };
  });
  const ops = entries.map(({ id, data }) => settingMutation(id, data));
  try {
    if (isAuthEpochCurrent(epoch, uid) && !isPreviewMode()) await recordRepository.mutateMany(uid, ops);
    if (isAuthEpochCurrent(epoch, uid)) {
      for (const { id, data } of entries) {
        updateExpenseSetting(id, data);
      }
    }
  } catch (err) {
    if (isSessionTransitionError(err)) return;
    toast(`บันทึกกฎหมวดหมู่ไม่สำเร็จ: ${err.message || 'เกิดข้อผิดพลาด'}`, 'err');
  }
}

export function buildExpenseRulePayload(rule, nowIso = new Date().toISOString()) {
  return { kind: 'expense_rule', keyword: rule.keyword, category: rule.category, updatedAt: nowIso };
}

export function buildExpenseBudgetPayload(category, amount, nowIso = new Date().toISOString()) {
  return { kind: 'expense_budget', category, amount, updatedAt: nowIso };
}

export function buildExpenseRecurringPayload({
  planId,
  merchant,
  amount,
  category,
  frequency,
  nextDate,
  dayOfMonth,
  lastConfirmedDate = null,
  note = '',
  createdAt = new Date().toISOString(),
  updatedAt = new Date().toISOString()
}) {
  return {
    kind: 'expense_recurring',
    planId,
    merchant: String(merchant || '').trim().slice(0, 120),
    amount: Math.round(Number(amount) * 100) / 100,
    category,
    frequency,
    nextDate,
    dayOfMonth,
    ...(lastConfirmedDate && { lastConfirmedDate }),
    note: String(note || '').trim().slice(0, 200),
    createdAt,
    updatedAt
  };
}

export function buildExpensePayload(record) {
  return {
    type: ['income', 'transfer'].includes(record.type) ? record.type : 'expense',
    amount: Math.round((Number(record.amount) || 0) * 100) / 100,
    category: String(record.category || 'อื่น ๆ').slice(0, 60),
    date: record.date,
    ...(record.time && { time: String(record.time).slice(0, 5) }),
    merchant: String(record.merchant || '').slice(0, 120),
    note: String(record.note || '').slice(0, 200),
    source: ['slip_ocr', 'statement', 'recurring'].includes(record.source) ? record.source : 'manual',
    createdAt: record.createdAt || new Date().toISOString()
  };
}

function explainExpenseWriteError(err) {
  const msg = String(err?.code || err?.message || '');
  if (/permission-denied/i.test(msg)) {
    return 'ยังไม่ได้เผยแพร่ Firestore Rules สำหรับ expense_records/settings — กรุณาอัปเดต Rules ตาม docs/SETUP.md';
  }
  return err?.message || 'ไม่สามารถบันทึกข้อมูลได้';
}

async function saveTransactionRecord(record, prevEdit = null, { uid = state.uid, epoch = getAuthEpoch() } = {}) {
  if (!uid) throw new Error('กรุณาเข้าสู่ระบบก่อน');
  if (guardPreviewWrite('การบันทึกรายรับ-รายจ่าย')) return false;
  if (!isAuthEpochCurrent(epoch, uid)) return false;
  if (prevEdit?.ownerUid && prevEdit.ownerUid !== uid) {
    throw new Error('ไม่สามารถแก้ไขรายการของบัญชีอื่นได้');
  }
  const targetMonth = record.date.slice(0, 7);
  const docId = prevEdit?.id || record.id;
  try {
    if (prevEdit) {
      const patch = buildTransactionUpdatePatch(record, prevEdit.original || null);
      await recordRepository.update(uid, 'expense_records', docId, patch);
    } else {
      const payload = { ...buildExpensePayload(record), id: docId, schemaVersion: '1.0' };
      await recordRepository.create(uid, 'expense_records', payload);
    }
  } catch (err) {
    throw new Error(explainExpenseWriteError(err));
  }
  if (!isAuthEpochCurrent(epoch, uid)) return false;
  selectedMonth = targetMonth;
  return true;
}

function normalizeImportExpenseRecord(record) {
  return {
    type: ['income', 'transfer'].includes(record?.type) ? record.type : 'expense',
    amount: Math.round((Number(record?.amount) || 0) * 100) / 100,
    category: String(record?.category || 'อื่น ๆ').trim().slice(0, 60),
    date: String(record?.date || '').trim(),
    time: String(record?.time || '').trim().slice(0, 5),
    merchant: String(record?.merchant || '').trim().replace(/\s+/g, ' ').slice(0, 120),
    note: String(record?.note || '').trim().replace(/\s+/g, ' ').slice(0, 200),
    source: ['slip_ocr', 'statement', 'recurring'].includes(record?.source) ? record.source : 'manual'
  };
}

async function saveBatchExpenseRecords(records, { uid = state.uid, epoch = getAuthEpoch() } = {}) {
  if (!uid) throw new Error('กรุณาเข้าสู่ระบบก่อน');
  if (guardPreviewWrite('การบันทึกรายการจำนวนมาก')) return false;
  if (!records?.length) return false;
  try {
    for (let index = 0; index < records.length; index += 450) {
      if (!isAuthEpochCurrent(epoch, uid) || isPreviewMode()) throw new SessionTransitionError();
      await recordRepository.createMany(uid, 'expense_records', records.slice(index, index + 450).map(record => ({
        ...buildExpensePayload(record), id: record.id, schemaVersion: '1.0'
      })));
    }
    return true;
  } catch (err) {
    throw new Error(explainExpenseWriteError(err));
  }
}

async function deleteTransactionRecord(id, dateStr, { uid = state.uid, epoch = getAuthEpoch() } = {}) {
  if (!uid || !isAuthEpochCurrent(epoch, uid)) throw new Error('กรุณาเข้าสู่ระบบก่อน');
  if (guardPreviewWrite('การลบรายรับ-รายจ่าย')) return false;
  try {
    await recordRepository.delete(uid, 'expense_records', id);
  } catch (err) {
    throw new Error(explainExpenseWriteError(err));
  }
  if (!isAuthEpochCurrent(epoch, uid)) return false;
  // หากรายการนี้ยังค้างอยู่ในเอกสารเก่า settings/exp_YYYY-MM ให้เอาออกด้วยเพื่อกันเด้งกลับ
  const m = (dateStr || localDateStr()).slice(0, 7);
  const legacyDoc = (state.legacyExpenseDocs || []).find(d => !d.migratedAt && (d.id === `exp_${m}` || d.month === m));
  if (legacyDoc && Array.isArray(legacyDoc.items) && legacyDoc.items.some(x => x.id === id)) {
    const remaining = legacyDoc.items.filter(x => x.id !== id);
    try {
      await recordRepository.replace(uid, 'settings', {
        id: legacyDoc.id, schemaVersion: '1.0',
        kind: 'expense_month',
        month: m,
        items: remaining,
        updatedAt: new Date()
      }, { merge: true });
    } catch (err) {
      throw new Error(explainExpenseWriteError(err));
    }
  }
  return isAuthEpochCurrent(epoch, uid);
}

export function mountExpense(el) {
  root = el;
  activeExpenseTab = 'log';
  txType = 'expense';
  editing = null;
  manualCategoryTouched = false;
  pendingStatement = [];
  const today = localDateStr();
  root.innerHTML = `
  <div class="lg:col-span-3 space-y-2.5">
    <div class="tm-seg tm-seg--3 w-full sm:max-w-xl" role="tablist" aria-label="หมวดรายรับ-รายจ่าย">
      <button type="button" id="ex-tab-log" role="tab" data-ex-group="log" data-ex-tab="log" aria-selected="true" aria-controls="ex-panel-log" tabindex="0" class="tm-seg-btn is-active">บันทึก</button>
      <button type="button" id="ex-tab-summary" role="tab" data-ex-group="summary" data-ex-tab="summary" aria-selected="false" aria-controls="ex-panel-summary" tabindex="-1" class="tm-seg-btn">ภาพรวม</button>
      <button type="button" id="ex-tab-budgets" role="tab" data-ex-group="budgets" data-ex-tab="budgets" aria-selected="false" aria-controls="ex-panel-budgets" tabindex="-1" class="tm-seg-btn">งบและเป้าหมาย</button>
    </div>
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div id="ex-subbar-log" class="flex flex-wrap items-center gap-2" role="tablist" aria-label="มุมมองการบันทึกและประวัติ">
        <button type="button" id="ex-subtab-log" role="tab" data-ex-tab="log" aria-selected="true" aria-controls="ex-panel-log" tabindex="0" class="chip min-h-[44px] bg-white border border-slate-200 text-slate-700 is-active">บันทึกใหม่</button>
        <button type="button" id="ex-subtab-history" role="tab" data-ex-tab="history" aria-selected="false" aria-controls="ex-panel-history" tabindex="-1" class="chip min-h-[44px] bg-white border border-slate-200 text-slate-700">ประวัติรายการ</button>
      </div>
      <div id="ex-subbar-summary" class="hidden flex flex-wrap items-center gap-2" role="tablist" aria-label="มุมมองภาพรวมและรายงาน">
        <button type="button" id="ex-subtab-summary" role="tab" data-ex-tab="summary" aria-selected="true" aria-controls="ex-panel-summary" tabindex="0" class="chip min-h-[44px] bg-white border border-slate-200 text-slate-700 is-active">สรุปภาพรวม</button>
        <button type="button" id="ex-subtab-reports" role="tab" data-ex-tab="reports" aria-selected="false" aria-controls="ex-panel-reports" tabindex="-1" class="chip min-h-[44px] bg-white border border-slate-200 text-slate-700">รายงานวิเคราะห์</button>
      </div>
      <div class="flex items-center gap-2 shrink-0 sm:ml-auto">
        <label class="text-xs text-slate-500" for="ex-month">เดือนที่ดู</label>
        <input id="ex-month" type="month" class="input !w-auto text-xs">
      </div>
    </div>
  </div>

  <div id="ex-panel-log" role="tabpanel" aria-labelledby="ex-subtab-log" tabindex="0" class="lg:col-span-3 grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
    <section class="card space-y-4 lg:col-span-3">
      <header class="space-y-1">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-lg font-bold text-slate-800 inline-flex items-center gap-2">${iconSvg('expense', { size: 19, className: 'text-brand' })}<span>รายรับ-รายจ่าย</span></h2>
          <span class="text-[11px] px-2 py-0.5 rounded-md bg-ok-soft text-green-800 font-medium">สลิปอ่านเฉพาะในเครื่อง</span>
        </div>
        <p class="text-xs text-slate-500">บันทึกรายการด้วยตนเอง หรือสแกนสลิป / วาง Statement จากฝั่งขวา</p>
      </header>

      <div id="ex-edit-banner" class="tx-edit-banner hidden" role="status" aria-live="polite"></div>

      <div class="tm-seg tm-seg--3" role="tablist" aria-label="ประเภทรายการ">
        <button type="button" role="tab" aria-selected="true" data-ex-type="expense" class="tm-seg-btn is-active">รายจ่าย</button>
        <button type="button" role="tab" aria-selected="false" data-ex-type="income" class="tm-seg-btn">รายรับ</button>
        <button type="button" role="tab" aria-selected="false" data-ex-type="transfer" class="tm-seg-btn">โอนเงิน</button>
      </div>

      <div class="space-y-3">
        <div id="ex-form-error" class="tx-form-alert hidden" role="alert" aria-live="assertive"></div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label class="lbl" for="ex-amount">จำนวนเงิน (บาท) *</label>
            <input id="ex-amount" type="number" step="0.01" min="0" inputmode="decimal" class="input font-semibold" placeholder="0.00" aria-describedby="ex-err-amount">
            <p id="ex-err-amount" class="tx-field-err hidden" role="alert"></p>
          </div>
          <div id="ex-category-wrap">
            <label class="lbl" for="ex-category">หมวดหมู่</label>
            <select id="ex-category" class="input"></select>
          </div>
        </div>
        <div id="ex-quick-chips-wrap" class="hidden space-y-1.5 min-w-0">
          <span class="block text-xs font-semibold text-slate-600">รายการที่ใช้บ่อย (แตะเพื่อกรอกเร็ว)</span>
          <div id="ex-quick-chips" class="tm-fav-strip" aria-label="เลือกรายการที่ใช้บ่อย"></div>
        </div>
        <div id="ex-transfer-note" class="tx-transfer-note hidden">
          ${iconSvg('swap', { size: 15, className: 'text-brand shrink-0 mt-0.5' })}
          <span>รายการโอนระหว่างบัญชีจะถูกแยกไว้ชัดเจน และไม่ถูกนำไปนับรวมในยอดรายรับ–รายจ่ายบนภาพรวม</span>
        </div>
        <div>
          <label class="lbl" for="ex-date">วันที่ *</label>
          <input id="ex-date" type="date" class="input" aria-describedby="ex-err-date">
          <p id="ex-err-date" class="tx-field-err hidden" role="alert"></p>
        </div>
        <p id="ex-date-month-hint" class="hidden text-[11px] text-blue-700 bg-sky-soft/70 rounded-lg px-2.5 py-1.5"></p>
        <details id="ex-more-details" class="tm-details rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-1">
          <summary class="tm-details-summary cursor-pointer text-sm font-semibold text-slate-700 select-none">
            <span class="min-w-0 flex-1">เพิ่มรายละเอียด</span>
            ${detailsToggleHtml({ compact: true })}
          </summary>
          <div class="space-y-2.5 pt-1 pb-2.5">
            <div>
              <label class="lbl" for="ex-time">เวลา</label>
              <input id="ex-time" type="time" class="input" aria-describedby="ex-err-time">
              <p id="ex-err-time" class="tx-field-err hidden" role="alert"></p>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label id="ex-merchant-lbl" class="lbl" for="ex-merchant">ร้านค้า / ผู้รับเงิน</label>
                <input id="ex-merchant" class="input" maxlength="120" placeholder="เช่น 7-Eleven, ค่าอาหาร, Grab" aria-describedby="ex-err-merchant">
                <p id="ex-err-merchant" class="tx-field-err hidden" role="alert"></p>
              </div>
              <div>
                <label class="lbl" for="ex-note">หมายเหตุ (ไม่บังคับ)</label>
                <input id="ex-note" class="input" maxlength="200" placeholder="รายละเอียดเพิ่มเติม" aria-describedby="ex-err-note">
                <p id="ex-err-note" class="tx-field-err hidden" role="alert"></p>
              </div>
            </div>
          </div>
        </details>
      </div>

      <div id="ex-sticky-save" class="tm-sticky-save flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <button type="button" id="ex-cancel" class="btn btn-ghost w-full sm:w-auto justify-center hidden">${iconSvg('close', { size: 15 })} ยกเลิก</button>
        <button type="button" id="ex-save" class="btn btn-primary w-full sm:w-auto justify-center">${iconSvg('check', { size: 15 })} บันทึกรายการ</button>
      </div>
    </section>

    <div class="lg:col-span-2 space-y-4">
      <section class="card space-y-3">
        <h3 class="text-sm font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('camera', { size: 16, className: 'text-brand' })}<span>สแกนสลิป &amp; นำเข้า Statement</span></h3>
        <div class="rounded-2xl border border-dashed border-brand/40 bg-lav-soft/40 p-3 space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <label class="btn btn-primary !px-3.5 text-xs cursor-pointer min-h-[44px]">
              ${iconSvg('camera', { size: 15 })} สแกนสลิป (เลือกได้หลายรูป)
              <input id="ex-slip-file" type="file" accept="image/*" multiple class="hidden">
            </label>
            <span class="text-[11px] text-slate-500">หรือกด แชร์ รูปจากแกลเลอรีเข้า Track Me</span>
          </div>
          <div id="ex-ocr-status" class="hidden" aria-live="polite"></div>
        </div>

        <details id="ex-statement-box" class="tm-details rounded-2xl border border-dashed border-sky-300 bg-sky-50/50 p-3">
          <summary class="tm-details-summary cursor-pointer text-sm font-semibold text-slate-800 select-none">
            <span class="min-w-0 flex-1">นำเข้า Statement (วางข้อความ) <span class="text-[11px] font-normal text-green-800 ml-1">ประมวลผลในเครื่อง</span></span>
            ${detailsToggleHtml({ compact: true })}
          </summary>
          <div class="mt-2.5 space-y-2">
            <p class="text-xs text-slate-500">คัดลอกข้อความหลายบรรทัดจาก PDF Statement แล้ววางที่นี่ ข้อมูลยอดคงเหลือและเลขบัญชีจะไม่ถูกนำไปบันทึก</p>
            <textarea id="ex-statement-text" rows="5" class="input w-full text-xs" aria-label="วางข้อความ Statement" placeholder="วางข้อความ Statement ที่นี่..."></textarea>
            <div class="flex flex-wrap items-center justify-between gap-2"><p id="ex-statement-status" class="text-xs text-slate-500" aria-live="polite"></p><button type="button" id="ex-statement-parse" class="btn btn-primary !px-3 text-xs min-h-[44px]">${iconSvg('list-checks', { size: 14 })} อ่าน Statement</button></div>
          </div>
        </details>
      </section>

      <section id="ex-pending-card" class="card space-y-3 hidden">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="font-bold text-slate-800">กล่องรอตรวจ Statement <span id="ex-pending-count" class="text-xs text-slate-500"></span></h3>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" id="ex-pending-clear" class="btn btn-ghost !px-3 text-xs text-rose-700 min-h-[44px]">${iconSvg('eraser', { size: 14 })} ล้างรายการ</button>
            <button type="button" id="ex-pending-import" class="btn btn-primary text-xs min-h-[44px]">${iconSvg('check', { size: 14 })} นำเข้าที่เลือก</button>
          </div>
        </div>
        <div id="ex-pending-list" class="space-y-2"></div>
      </section>
    </div>
  </div>

  <div id="ex-panel-summary" role="tabpanel" aria-labelledby="ex-subtab-summary" tabindex="0" class="hidden lg:col-span-3 space-y-4">
    <div id="ex-finance-dashboard" class="space-y-4"></div>

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
      <section class="card space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="font-bold text-slate-800 inline-flex items-center gap-2">${iconSvg('sliders', { size: 17, className: 'text-brand' })}<span>งบรายจ่ายตามหมวด</span></h3>
            <p class="text-xs text-slate-500">ติดตามงบประมาณรายเดือนตามช่วงเวลาที่เลือก</p>
          </div>
          <div class="flex items-center gap-2">
            <span data-ex-budget-month-badge class="tm-badge tm-badge-info"></span>
            <button type="button" id="ex-budget-edit" class="btn btn-soft !px-3 text-xs min-h-[44px]">${iconSvg('sliders', { size: 14 })} ตั้งงบ</button>
          </div>
        </div>
        <div id="ex-budget-list" class="space-y-2"></div>
      </section>

      <section class="card space-y-3">
        <div class="flex items-center justify-between gap-2">
          <div><h3 class="font-bold text-slate-800 inline-flex items-center gap-2">${iconSvg('repeat', { size: 17, className: 'text-brand' })}<span>รายจ่ายประจำ</span></h3><p class="text-xs text-slate-500">ถึงกำหนดแล้วจะรอให้คุณยืนยันก่อนบันทึก</p></div>
          <button type="button" id="ex-recurring-add" class="btn btn-primary !px-3 text-xs min-h-[44px]">${iconSvg('plus', { size: 14 })} เพิ่มรายการ</button>
        </div>
        <div id="ex-recurring-list" class="space-y-2"></div>
      </section>
    </div>
  </div>

  <div id="ex-panel-reports" role="tabpanel" aria-labelledby="ex-subtab-reports" tabindex="0" class="hidden lg:col-span-3 space-y-4">
    <div id="ex-finance-reports" class="space-y-4"></div>
  </div>

  <div id="ex-panel-budgets" role="tabpanel" aria-labelledby="ex-tab-budgets" tabindex="0" class="hidden lg:col-span-3 space-y-4">
    <div id="ex-budget-planner" class="space-y-4"></div>
  </div>

  <div id="ex-panel-history" role="tabpanel" aria-labelledby="ex-subtab-history" tabindex="0" class="hidden lg:col-span-3 space-y-4">
    <section class="card space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-2">
          <h3 class="font-bold text-slate-800 inline-flex items-center gap-2">${iconSvg('report', { size: 17, className: 'text-brand' })}<span>ประวัติรายรับ-รายจ่าย</span></h3>
          <span data-ex-month-badge class="tm-badge tm-badge-info"></span>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <span id="ex-count" class="text-xs text-slate-500 tabular-nums"></span>
          <button type="button" class="btn btn-soft !px-3 text-xs min-h-[44px]" data-ai-ask="อธิบายรูปแบบค่าใช้จ่ายเดือนนี้และหมวดที่เปลี่ยนแปลงเด่นชัด">${iconSvg('sparkles', { size: 14 })} วิเคราะห์ด้วย AI</button>
          <button type="button" data-fin-add="expense" class="btn btn-primary !px-3 text-xs min-h-[44px]">${iconSvg('plus', { size: 14 })} เพิ่มรายการ</button>
          <button type="button" id="ex-export-csv" class="btn btn-soft !px-3 text-xs min-h-[44px]">${iconSvg('csv', { size: 14 })} ส่งออก CSV</button>
        </div>
      </div>

      <div id="ex-history-sync-warn" class="fin-sync-warn hidden" role="status"></div>
      <div id="ex-drill-banner" class="hidden flex flex-wrap items-center gap-2"></div>

      <div class="tx-filter-panel" role="search" aria-label="ค้นหาและกรองรายการ">
        <div class="tx-search-wrap">
          <span class="tx-search-icon" aria-hidden="true">${iconSvg('search', { size: 15 })}</span>
          <input id="ex-search" type="search" class="input tx-search-input text-xs" aria-label="ค้นหาร้านค้า หมวดหมู่ หรือหมายเหตุ" placeholder="ค้นหาร้านค้า / ที่มา / หมวดหมู่ / หมายเหตุ">
          <button type="button" id="ex-search-clear" class="tx-search-clear hidden" aria-label="ล้างคำค้นหา">${iconSvg('close', { size: 14 })}</button>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <select id="ex-filter-type" class="input text-xs" aria-label="กรองตามประเภท">
            <option value="all">ทุกประเภท</option>
            <option value="expense">เฉพาะรายจ่าย</option>
            <option value="income">เฉพาะรายรับ</option>
            <option value="transfer">โอนระหว่างบัญชี</option>
          </select>
          <select id="ex-filter-cat" class="input text-xs" aria-label="กรองตามหมวดหมู่"><option value="">ทุกหมวดหมู่</option></select>
          <input id="ex-filter-start" type="date" class="input text-xs" aria-label="ตั้งแต่วันที่" title="ตั้งแต่วันที่">
          <input id="ex-filter-end" type="date" class="input text-xs" aria-label="ถึงวันที่" title="ถึงวันที่">
        </div>
        <div id="ex-filter-account-wrap" class="hidden">
          <label class="lbl !mb-0.5 text-[11px]" for="ex-filter-account">กรองตามบัญชี (ข้อมูลเดิม)</label>
          <select id="ex-filter-account" class="input text-xs" aria-label="กรองตามบัญชี"><option value="">ทุกบัญชี</option></select>
        </div>
      </div>

      <div id="ex-active-filters" class="tx-active-filters hidden" aria-label="ตัวกรองที่ใช้งานอยู่"></div>
      <div id="ex-scope-summary" class="tx-scope-summary hidden tabular-nums"></div>
      <p id="ex-swipe-hint" class="tm-swipe-hint hidden">แตะ ⋯ หรือปัดซ้ายที่รายการเพื่อแก้ไขหรือลบ</p>
      <div id="ex-list"></div>
    </section>
  </div>`;

  $r('#ex-date').value = today;
  $r('#ex-time').value = nowTimeStr();
  $r('#ex-month').value = selectedMonth;

  applyExpenseQuickDefaults();

  window.addEventListener('trackme:focus', e => {
    if (!root?.isConnected || e.detail?.tab !== 'expense') return;
    const fid = String(e.detail?.focusId || '');
    if (fid === 'ex-list' || fid === 'ex-history') setExpenseTab('history');
    else if (fid === 'ex-reports' || fid === 'ex-finance-reports') setExpenseTab('reports');
    else if (fid === 'ex-budgets' || fid === 'ex-budget-planner' || fid === 'ex-goals') {
      budgetPlannerSubTab = fid === 'ex-goals' ? 'goals' : 'budget';
      setExpenseTab('budgets');
      renderExpense();
    } else if (fid === 'ex-summary' || fid === 'ex-recurring-list') setExpenseTab('summary');
    else setExpenseTab('log');
  });

  root.addEventListener('click', async e => {
    const tabBtn = e.target.closest('[data-ex-tab]');
    if (tabBtn) {
      setExpenseTab(tabBtn.dataset.exTab);
      return;
    }
    const openBudgetTabBtn = e.target.closest('[data-open-budget-tab]');
    if (openBudgetTabBtn) {
      budgetPlannerSubTab = openBudgetTabBtn.dataset.openBudgetTab === 'goals' ? 'goals' : 'budget';
      const targetMonth = openBudgetTabBtn.dataset.openBudgetMonth || '';
      if (/^\d{4}-\d{2}$/.test(targetMonth)) {
        budgetPlannerMonth = targetMonth;
      }
      setExpenseTab('budgets');
      renderExpense();
      return;
    }
    const aiAskBtn = e.target.closest('[data-ai-ask]');
    if (aiAskBtn) {
      const prompt = String(aiAskBtn.dataset.aiAsk || '').trim();
      if (prompt) {
        import('./chatWidget.js')
          .then(mod => mod.openChatWithPrompt?.(prompt, { autoSend: true }))
          .catch(() => toast('ไม่สามารถเปิดผู้ช่วย AI ได้ในขณะนี้', 'err'));
      }
      return;
    }
    const intelActionBtn = e.target.closest('[data-intel-action]');
    if (intelActionBtn) {
      const actionType = intelActionBtn.dataset.intelAction;
      if (actionType === 'open_reports') {
        setExpenseTab('reports');
        renderExpense();
        return;
      }
      if (actionType === 'open_history') {
        const catLabel = intelActionBtn.dataset.intelCat || '';
        const rawCats = String(intelActionBtn.dataset.intelRaw || '').split('||').filter(Boolean);
        const start = intelActionBtn.dataset.intelStart || '';
        const end = intelActionBtn.dataset.intelEnd || '';
        const label = intelActionBtn.dataset.intelLabel || '';
        const sourceTab = ['summary', 'reports', 'budgets'].includes(activeExpenseTab) ? activeExpenseTab : null;
        const rangeFilter = (start && end)
          ? { start, end, label, categoryLabel: catLabel, rawCategories: rawCats, sourceTab }
          : null;
        enterHistoryDrillDown({
          rangeFilter,
          typeVal: 'expense',
          catVal: !(start && end) && catLabel && EXPENSE_CATEGORIES.includes(catLabel) ? catLabel : ''
        });
        return;
      }
    }
    const bpSubBtn = e.target.closest('[data-bp-subtab]');
    if (bpSubBtn) {
      budgetPlannerSubTab = bpSubBtn.dataset.bpSubtab === 'goals' ? 'goals' : 'budget';
      renderExpense();
      return;
    }
    const bpMonthShiftBtn = e.target.closest('[data-bp-month-shift]');
    if (bpMonthShiftBtn) {
      const delta = Number(bpMonthShiftBtn.dataset.bpMonthShift) || 0;
      if (delta !== 0) {
        budgetPlannerMonth = shiftMonth(budgetPlannerMonth, delta);
        selectedMonth = budgetPlannerMonth;
        if ($r('#ex-month')) $r('#ex-month').value = budgetPlannerMonth;
        historyRangeFilter = null;
        savedHistoryFilters = null;
        renderExpense();
      }
      return;
    }
    if (e.target.closest('[data-bp-add-budget]')) {
      openSingleBudgetModal({ month: budgetPlannerMonth });
      return;
    }
    if (e.target.closest('[data-bp-set-overall]')) {
      const resolved = resolveMonthBudgets(state.expenseSettings || [], budgetPlannerMonth, EXPENSE_CATEGORIES);
      openOverallBudgetModal({ month: budgetPlannerMonth, currentAmount: resolved.overall });
      return;
    }
    if (e.target.closest('[data-bp-del-overall]')) {
      await handleDeleteOverallBudget(budgetPlannerMonth);
      return;
    }
    if (e.target.closest('[data-bp-copy-prev]')) {
      await handleCopyPreviousMonthBudget(budgetPlannerMonth);
      return;
    }
    const bpQuickCatBtn = e.target.closest('[data-bp-quick-cat]');
    if (bpQuickCatBtn) {
      const cat = bpQuickCatBtn.dataset.bpQuickCat;
      const suggested = Math.ceil((Number(bpQuickCatBtn.dataset.bpQuickAmt) || 0) / 100) * 100;
      openSingleBudgetModal({ month: budgetPlannerMonth, category: cat, amount: suggested > 0 ? suggested : '' });
      return;
    }
    const bpEditCatBtn = e.target.closest('[data-bp-edit-cat]');
    if (bpEditCatBtn) {
      openSingleBudgetModal({
        month: budgetPlannerMonth,
        category: bpEditCatBtn.dataset.bpEditCat,
        amount: bpEditCatBtn.dataset.bpEditAmt,
        isEdit: true
      });
      return;
    }
    const bpDelCatBtn = e.target.closest('[data-bp-del-cat]');
    if (bpDelCatBtn) {
      await handleDeleteCategoryBudget(
        budgetPlannerMonth,
        bpDelCatBtn.dataset.bpDelCat,
        bpDelCatBtn.dataset.bpDelDefault === '1'
      );
      return;
    }
    const bpDrillCatBtn = e.target.closest('[data-bp-drill-cat]');
    if (bpDrillCatBtn) {
      enterHistoryDrillDown({
        rangeFilter: {
          start: bpDrillCatBtn.dataset.bpDrillStart,
          end: bpDrillCatBtn.dataset.bpDrillEnd,
          label: bpDrillCatBtn.dataset.bpDrillLabel || '',
          categoryLabel: bpDrillCatBtn.dataset.bpDrillCat || '',
          rawCategories: String(bpDrillCatBtn.dataset.bpDrillRaw || '').split('||').filter(Boolean),
          sourceTab: 'budgets'
        },
        typeVal: 'expense'
      });
      return;
    }
    const glFilterBtn = e.target.closest('[data-gl-filter]');
    if (glFilterBtn) {
      goalFilter = glFilterBtn.dataset.glFilter === 'archived' ? 'archived' : 'active';
      renderExpense();
      return;
    }
    if (e.target.closest('[data-gl-new]')) {
      openGoalModal(null);
      return;
    }
    const glEditBtn = e.target.closest('[data-gl-edit]');
    if (glEditBtn) {
      const hit = extractSavingsGoals(state.expenseSettings || []).find(g => g.planId === glEditBtn.dataset.glEdit);
      if (hit) openGoalModal(hit);
      return;
    }
    const glEntryBtn = e.target.closest('[data-gl-add-entry]');
    if (glEntryBtn) {
      const hit = extractSavingsGoals(state.expenseSettings || []).find(g => g.planId === glEntryBtn.dataset.glAddEntry);
      if (hit) openGoalEntryModal(hit, glEntryBtn.dataset.glEntryType === 'withdrawal' ? 'withdrawal' : 'contribution');
      return;
    }
    const glHistoryBtn = e.target.closest('[data-gl-history]');
    if (glHistoryBtn) {
      const hit = extractSavingsGoals(state.expenseSettings || []).find(g => g.planId === glHistoryBtn.dataset.glHistory);
      if (hit) openGoalHistoryModal(hit);
      return;
    }
    const glArchiveBtn = e.target.closest('[data-gl-toggle-archive]');
    if (glArchiveBtn) {
      const hit = extractSavingsGoals(state.expenseSettings || []).find(g => g.planId === glArchiveBtn.dataset.glToggleArchive);
      if (hit) await handleToggleArchiveGoal(hit);
      return;
    }
    const glDeleteBtn = e.target.closest('[data-gl-delete]');
    if (glDeleteBtn) {
      const hit = extractSavingsGoals(state.expenseSettings || []).find(g => g.planId === glDeleteBtn.dataset.glDelete);
      if (hit) await handleDeleteGoal(hit);
      return;
    }
    const finPeriodBtn = e.target.closest('[data-fin-period]');
    if (finPeriodBtn) {
      const nextPeriod = finPeriodBtn.dataset.finPeriod;
      if (nextPeriod === 'custom' && (!dashboardCustomStart || !dashboardCustomEnd)) {
        const nowStr = localDateStr();
        dashboardCustomStart = `${nowStr.slice(0, 7)}-01`;
        dashboardCustomEnd = nowStr;
      }
      dashboardPeriod = nextPeriod;
      renderExpense();
      return;
    }
    const finChartBtn = e.target.closest('[data-fin-chart]');
    if (finChartBtn) {
      dashboardChartMode = finChartBtn.dataset.finChart === 'net' ? 'net' : 'compare';
      renderExpense();
      return;
    }
    const repPeriodBtn = e.target.closest('[data-rep-period]');
    if (repPeriodBtn) {
      const nextPeriod = repPeriodBtn.dataset.repPeriod;
      if (nextPeriod === 'custom' && (!reportCustomStart || !reportCustomEnd)) {
        const nowStr = localDateStr();
        reportCustomStart = `${nowStr.slice(0, 7)}-01`;
        reportCustomEnd = nowStr;
      }
      reportPeriod = nextPeriod;
      renderExpense();
      return;
    }
    const repChartBtn = e.target.closest('[data-rep-chart]');
    if (repChartBtn) {
      const mode = repChartBtn.dataset.repChart;
      reportChartMode = ['compare', 'net', 'prev_expense'].includes(mode) ? mode : 'compare';
      renderExpense();
      return;
    }
    const repCatModeBtn = e.target.closest('[data-rep-cat-mode]');
    if (repCatModeBtn) {
      reportCategoryMode = repCatModeBtn.dataset.repCatMode === 'income' ? 'income' : 'expense';
      renderExpense();
      return;
    }
    const repDrillCat = e.target.closest('[data-rep-drill-cat]');
    if (repDrillCat) {
      enterHistoryDrillDown({
        rangeFilter: {
          start: repDrillCat.dataset.repDrillStart,
          end: repDrillCat.dataset.repDrillEnd,
          label: repDrillCat.dataset.repDrillLabel || '',
          categoryLabel: repDrillCat.dataset.repDrillCat || '',
          rawCategories: String(repDrillCat.dataset.repDrillRaw || '').split('||').filter(Boolean),
          sourceTab: 'reports'
        },
        typeVal: repDrillCat.dataset.repDrillType === 'income' ? 'income' : 'expense'
      });
      return;
    }
    const repViewAll = e.target.closest('[data-rep-view-all]');
    if (repViewAll) {
      enterHistoryDrillDown({
        rangeFilter: {
          start: repViewAll.dataset.repDrillStart,
          end: repViewAll.dataset.repDrillEnd,
          label: repViewAll.dataset.repDrillLabel || '',
          categoryLabel: '',
          rawCategories: [],
          sourceTab: 'reports'
        },
        typeVal: 'all'
      });
      return;
    }
    const finAddBtn = e.target.closest('[data-fin-add]');
    if (finAddBtn) {
      prefillExpenseForm({ type: finAddBtn.dataset.finAdd === 'income' ? 'income' : 'expense' });
      return;
    }
    const finEditBtn = e.target.closest('[data-fin-edit]');
    if (finEditBtn) {
      const hit = (state.expenses || []).find(x => x.id === finEditBtn.dataset.finEdit);
      if (hit) startEdit(hit);
      return;
    }
    const finDrillCat = e.target.closest('[data-fin-drill-cat]');
    if (finDrillCat) {
      enterHistoryDrillDown({
        rangeFilter: {
          start: finDrillCat.dataset.finDrillStart,
          end: finDrillCat.dataset.finDrillEnd,
          label: finDrillCat.dataset.finDrillLabel || '',
          categoryLabel: finDrillCat.dataset.finDrillCat || '',
          rawCategories: String(finDrillCat.dataset.finDrillRaw || '').split('||').filter(Boolean),
          sourceTab: 'summary'
        },
        typeVal: 'expense'
      });
      return;
    }
    const finViewAll = e.target.closest('[data-fin-view-all]');
    if (finViewAll) {
      enterHistoryDrillDown({
        rangeFilter: {
          start: finViewAll.dataset.finDrillStart,
          end: finViewAll.dataset.finDrillEnd,
          label: finViewAll.dataset.finDrillLabel || '',
          categoryLabel: '',
          rawCategories: [],
          sourceTab: 'summary'
        },
        typeVal: 'all'
      });
      return;
    }
    const drillBackBtn = e.target.closest('[data-ex-drill-back]');
    if (drillBackBtn) {
      const targetTab = drillBackBtn.dataset.exDrillBack;
      historyRangeFilter = null;
      restoreHistoryFilters();
      if (['summary', 'reports', 'budgets'].includes(targetTab)) {
        setExpenseTab(targetTab);
        renderExpense();
      }
      return;
    }
    if (e.target.closest('#ex-drill-clear')) {
      historyRangeFilter = null;
      if (!restoreHistoryFilters() && $r('#ex-filter-type')) {
        $r('#ex-filter-type').value = 'all';
      }
      renderExpense();
      return;
    }
    if (e.target.closest('#ex-search-clear')) {
      if ($r('#ex-search')) {
        $r('#ex-search').value = '';
        $r('#ex-search').focus();
      }
      renderExpense();
      return;
    }
    const removeChipBtn = e.target.closest('[data-ex-clear-filter]');
    if (removeChipBtn) {
      const key = removeChipBtn.dataset.exClearFilter;
      if (key === 'search' && $r('#ex-search')) $r('#ex-search').value = '';
      else if (key === 'type' && $r('#ex-filter-type')) $r('#ex-filter-type').value = 'all';
      else if (key === 'category' && $r('#ex-filter-cat')) $r('#ex-filter-cat').value = '';
      else if (key === 'account') {
        historyAccountFilter = '';
        if ($r('#ex-filter-account')) $r('#ex-filter-account').value = '';
      } else if (key === 'range') {
        historyDateStart = '';
        historyDateEnd = '';
        if ($r('#ex-filter-start')) $r('#ex-filter-start').value = '';
        if ($r('#ex-filter-end')) $r('#ex-filter-end').value = '';
      } else if (key === 'drill' || key === 'drill-cat') {
        historyRangeFilter = null;
      }
      renderExpense();
      return;
    }
    if (e.target.closest('#ex-filter-clear-all, [data-ex-clear-all]')) {
      clearHistoryFilters();
      renderExpense();
      return;
    }
    const quickChip = e.target.closest('[data-ex-quick]');
    if (quickChip) {
      const preset = frequentExpensePresets[Number(quickChip.dataset.exQuick)];
      if (preset) prefillExpenseForm(preset);
      return;
    }
    const typeBtn = e.target.closest('[data-ex-type]');
    if (typeBtn) {
      txType = normalizeTransactionType(typeBtn.dataset.exType);
      manualCategoryTouched = false;
      clearFormErrors();
      updateTypeUi(txType === 'transfer' ? TRANSFER_CATEGORY : readDefaultCategoryForType(txType));
      applyManualCategorySuggestion();
      return;
    }
    if (e.target.closest('#ex-budget-edit')) {
      openExpenseBudgetEditor();
      return;
    }
    if (e.target.closest('#ex-recurring-add')) {
      openRecurringEditor();
      return;
    }
    const recurringAdopt = e.target.closest('[data-recurring-adopt]');
    if (recurringAdopt) {
      const candidate = analyzedRecurringCandidates[Number(recurringAdopt.dataset.recurringAdopt)];
      if (candidate) {
        openRecurringEditor({
          merchant: candidate.merchant,
          amount: candidate.avgAmount,
          category: EXPENSE_CATEGORIES.includes(candidate.category) ? candidate.category : 'บิล/ค่าใช้จ่ายประจำ',
          frequency: 'monthly',
          nextDate: candidate.predictedNextDate,
          dayOfMonth: candidate.dayOfMonth,
          note: `วิเคราะห์จากประวัติ ${candidate.monthsCount} เดือน`
        }, { isEdit: false });
      }
      return;
    }
    const recurringEdit = e.target.closest('[data-recurring-edit]');
    if (recurringEdit) {
      const plan = recurringExpenses.find(item => item.planId === recurringEdit.dataset.recurringEdit);
      if (plan) openRecurringEditor(plan, { isEdit: true });
      return;
    }
    const recurringDelete = e.target.closest('[data-recurring-delete]');
    if (recurringDelete) {
      const plan = recurringExpenses.find(item => item.planId === recurringDelete.dataset.recurringDelete);
      if (plan) {
        const uid = state.uid;
        const epoch = getAuthEpoch();
        if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
        const ok = await confirmDialog({
          title: 'ลบรายการประจำ?',
          message: `ลบรายการประจำ “${plan.merchant}” หรือไม่? รายการที่บันทึกไปแล้วจะไม่ถูกลบ`,
          confirmText: 'ลบรายการประจำ',
          cancelText: 'ยกเลิก',
          danger: true
        });
        if (ok && isAuthEpochCurrent(epoch, uid)) await deleteRecurringPlan(plan, { uid, epoch });
      }
      return;
    }
    const recurringRecord = e.target.closest('[data-recurring-record]');
    if (recurringRecord) {
      if (guardPreviewWrite('การบันทึกรายจ่ายประจำ')) return;
      const plan = recurringExpenses.find(item => item.planId === recurringRecord.dataset.recurringRecord);
      if (plan) {
        const uid = state.uid;
        const epoch = getAuthEpoch();
        if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
        const ok = await confirmDialog({
          title: 'ยืนยันบันทึกรายจ่ายประจำ?',
          message: `ยืนยันบันทึกรายจ่าย “${plan.merchant}” จำนวน ${fmtMoney(plan.amount)} ฿ สำหรับวันที่ ${fmtDate(plan.nextDate)} หรือไม่?`,
          confirmText: 'บันทึกรายจ่าย',
          cancelText: 'ยกเลิก',
          danger: false
        });
        if (ok && isAuthEpochCurrent(epoch, uid)) recordRecurringExpense(plan, { uid, epoch });
      }
      return;
    }
    const pendingRemove = e.target.closest('[data-pending-remove]');
    if (pendingRemove) {
      const removeId = pendingRemove.dataset.pendingRemove;
      pendingStatement = pendingStatement.filter(x => x.id !== removeId);
      renderPendingStatement();
      if (!pendingStatement.length && $r('#ex-statement-status')) $r('#ex-statement-status').textContent = '';
      toast('ลบรายการออกจากกล่องรอตรวจแล้ว');
      return;
    }
    const editBtn = e.target.closest('[data-ex-edit]');
    if (editBtn) {
      const hit = (state.expenses || []).find(x => x.id === editBtn.dataset.exEdit);
      if (hit) startEdit(hit);
      return;
    }
    const delBtn = e.target.closest('[data-ex-del]');
    if (delBtn) {
      if (guardPreviewWrite('การลบรายรับ-รายจ่าย')) return;
      const id = delBtn.dataset.exDel;
      const hit = (state.expenses || []).find(x => x.id === id);
      if (!hit) return;
      const uid = state.uid;
      const epoch = getAuthEpoch();
      if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
      const typeMeta = getTransactionTypeMeta(hit.type);
      const catLabel = normalizeFinanceCategoryLabel(hit.category, hit.type);
      const titleLabel = getTransactionTitle(hit);
      const monthLabel = hit.date ? hit.date.slice(0, 7) : selectedMonth;
      const impactNotes = hit.type === 'transfer'
        ? [
            '• รายการนี้เป็นรายการโอนระหว่างบัญชี — การลบจะไม่กระทบยอดรายรับ–รายจ่ายรวมบนภาพรวม',
            '• ประวัติรายรับ-รายจ่ายและไฟล์ส่งออก CSV จะอัปเดตตาม'
          ].join('\n')
        : [
            `• ยอดสรุปภาพรวมเดือน ${monthLabel}${hit.type !== 'income' ? ` และงบประมาณหมวด “${catLabel}”` : ''} จะถูกคำนวณใหม่`,
            '• กราฟแนวโน้ม ข้อสังเกตทางการเงิน และไฟล์ส่งออก CSV จะอัปเดตตาม',
            ...(hit.source === 'recurring' ? ['• รายการนี้เกิดจาก “รายจ่ายประจำ” — การลบจะไม่ลบแผนรายจ่ายประจำรอบถัดไป'] : [])
          ].join('\n');
      const ok = await confirmDialog({
        title: `ลบรายการ${typeMeta.label}?`,
        message: `ลบรายการ “${titleLabel}” (${typeMeta.sign}${fmtMoney(hit.amount)} ฿ · ${fmtDate(hit.date)}) ?\n\nผลกระทบ:\n${impactNotes}`,
        confirmText: 'ลบรายการ',
        cancelText: 'ยกเลิก',
        danger: true
      });
      if (!ok || !isAuthEpochCurrent(epoch, uid)) return;
      await expenseSubmitLock.run(`delete:${hit.id}`, async () => {
        if (delBtn.isConnected) delBtn.disabled = true;
        try {
          if (!isAuthEpochCurrent(epoch, uid)) return;
          const currentHit = (state.expenses || []).find(x => x.id === hit.id);
          if (!currentHit) {
            toast('ไม่พบรายการนี้ในบัญชีปัจจุบันแล้ว', 'err');
            return;
          }
          const deleted = await deleteTransactionRecord(hit.id, hit.date, { uid, epoch });
          if (!deleted || !isAuthEpochCurrent(epoch, uid)) return;
          if (editing?.id === hit.id) resetForm();
          toast('ลบรายการแล้ว');
          renderExpense();
        } catch (err) {
          if (isAuthEpochCurrent(epoch, uid)) toast('ลบไม่สำเร็จ: ' + err.message, 'err');
        } finally {
          if (delBtn.isConnected) delBtn.disabled = false;
        }
      });
    }
  });

  $r('#ex-slip-file').addEventListener('change', async e => {
    const input = e.target;
    const files = [...(input.files || [])];
    input.value = '';
    if (!files.length) return;
    if (files.length === 1) await runSlipScan(files[0]);
    else await runMultiSlipScan(files);
  });

  $r('#ex-save').addEventListener('click', saveManualForm);
  $r('#ex-amount').addEventListener('input', () => { clearFieldError('amount'); syncStickySave(); });
  $r('#ex-date').addEventListener('input', () => { clearFieldError('date'); syncStickySave(); });
  $r('#ex-time').addEventListener('input', () => { clearFieldError('time'); syncStickySave(); });
  $r('#ex-category').addEventListener('change', () => { manualCategoryTouched = true; syncStickySave(); });
  $r('#ex-merchant').addEventListener('input', () => { clearFieldError('merchant'); applyManualCategorySuggestion(); syncStickySave(); });
  $r('#ex-note').addEventListener('input', () => { clearFieldError('note'); applyManualCategorySuggestion(); syncStickySave(); });
  $r('#ex-statement-parse').addEventListener('click', processStatementPaste);
  $r('#ex-pending-clear').addEventListener('click', clearPendingStatement);
  $r('#ex-pending-import').addEventListener('click', importSelectedStatementItems);
  $r('#ex-pending-list').addEventListener('change', e => {
    const row = e.target.closest('[data-pending-id]'); if (!row) return;
    const item = pendingStatement.find(x => x.id === row.dataset.pendingId); if (!item) return;
    if (e.target.matches('[data-pending-category]')) {
      item.category = e.target.value;
      item.categoryTouched = true;
    }
    if (e.target.matches('[data-pending-select]')) item.selected = e.target.checked;
  });
  $r('#ex-pending-list').addEventListener('input', e => {
    const row = e.target.closest('[data-pending-id]'); if (!row) return;
    const item = pendingStatement.find(x => x.id === row.dataset.pendingId); if (!item) return;
    if (e.target.matches('[data-pending-merchant]')) {
      item.merchant = e.target.value.slice(0, 120);
      if (!item.categoryTouched && item.type !== 'transfer') {
        const suggested = suggestStatementCategory(item, expenseRules);
        if (suggested) {
          item.category = suggested;
          const catSelect = row.querySelector('[data-pending-category]');
          if (catSelect && [...catSelect.options].some(opt => opt.value === suggested)) catSelect.value = suggested;
        }
      }
    }
    if (e.target.matches('[data-pending-note]')) {
      item.note = e.target.value.slice(0, 200);
    }
  });
  $r('#ex-cancel').addEventListener('click', resetForm);
  $r('#ex-export-csv').addEventListener('click', exportMonthCsv);
  $r('#ex-month').addEventListener('change', () => {
    selectedMonth = $r('#ex-month').value || localDateStr().slice(0, 7);
    budgetPlannerMonth = selectedMonth;
    historyRangeFilter = null;
    savedHistoryFilters = null;
    if (dashboardPeriod === 'prev_month' || dashboardPeriod === 'today' || dashboardPeriod === 'week') {
      dashboardPeriod = 'month';
    }
    renderExpense();
  });
  root.addEventListener('change', e => {
    if (e.target.id === 'fin-custom-start') {
      dashboardCustomStart = e.target.value;
      renderExpense();
    } else if (e.target.id === 'fin-custom-end') {
      dashboardCustomEnd = e.target.value;
      renderExpense();
    } else if (e.target.id === 'rep-custom-start') {
      reportCustomStart = e.target.value;
      renderExpense();
    } else if (e.target.id === 'rep-custom-end') {
      reportCustomEnd = e.target.value;
      renderExpense();
    } else if (e.target.id === 'ex-filter-start') {
      historyDateStart = e.target.value;
      if (historyDateStart) { historyRangeFilter = null; savedHistoryFilters = null; }
      renderExpense();
    } else if (e.target.id === 'ex-filter-end') {
      historyDateEnd = e.target.value;
      if (historyDateEnd) { historyRangeFilter = null; savedHistoryFilters = null; }
      renderExpense();
    } else if (e.target.id === 'ex-filter-account') {
      historyAccountFilter = e.target.value;
      renderExpense();
    }
  });
  root.addEventListener('keydown', e => {
    const tab = e.target.closest('[role="tab"]');
    if (!tab) return;
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const list = tab.closest('[role="tablist"]');
    if (!list) return;
    const tabs = [...list.querySelectorAll('[role="tab"]:not([disabled])')];
    const idx = tabs.indexOf(tab);
    if (idx < 0 || tabs.length < 2) return;
    e.preventDefault();
    let nextIdx = idx;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = tabs.length - 1;
    const nextTab = tabs[nextIdx];
    nextTab?.click();
    nextTab?.focus?.();
  });
  $r('#ex-date').addEventListener('change', renderExpense);
  ['ex-search', 'ex-filter-type', 'ex-filter-cat'].forEach(id => {
    $r('#' + id).addEventListener('input', renderExpense);
    $r('#' + id).addEventListener('change', renderExpense);
  });

  setExpenseTab('log');
  renderExpense();
}

function clearHistoryFilters() {
  historyRangeFilter = null;
  savedHistoryFilters = null;
  historyDateStart = '';
  historyDateEnd = '';
  historyAccountFilter = '';
  if ($r('#ex-search')) $r('#ex-search').value = '';
  if ($r('#ex-filter-type')) $r('#ex-filter-type').value = 'all';
  if ($r('#ex-filter-cat')) $r('#ex-filter-cat').value = '';
  if ($r('#ex-filter-account')) $r('#ex-filter-account').value = '';
  if ($r('#ex-filter-start')) $r('#ex-filter-start').value = '';
  if ($r('#ex-filter-end')) $r('#ex-filter-end').value = '';
}

function clearFieldError(field) {
  if (!root) return;
  const map = {
    amount: ['#ex-amount', '#ex-err-amount'],
    date: ['#ex-date', '#ex-err-date'],
    time: ['#ex-time', '#ex-err-time'],
    merchant: ['#ex-merchant', '#ex-err-merchant'],
    note: ['#ex-note', '#ex-err-note']
  };
  const pair = map[field];
  if (!pair) return;
  const inp = $r(pair[0]);
  const errEl = $r(pair[1]);
  if (inp) {
    inp.classList.remove('tx-invalid-input');
    if (typeof inp.removeAttribute === 'function') inp.removeAttribute('aria-invalid');
    else if (inp.attrs) delete inp.attrs['aria-invalid'];
  }
  if (errEl) {
    errEl.textContent = '';
    errEl.classList.add('hidden');
  }
}

function clearFormErrors() {
  ['amount', 'date', 'time', 'merchant', 'note'].forEach(clearFieldError);
  const banner = root ? $r('#ex-form-error') : null;
  if (banner) {
    banner.innerHTML = '';
    banner.classList.add('hidden');
  }
}

function showFormValidationErrors(errors = {}) {
  clearFormErrors();
  const fieldIds = {
    amount: ['#ex-amount', '#ex-err-amount'],
    date: ['#ex-date', '#ex-err-date'],
    time: ['#ex-time', '#ex-err-time'],
    merchant: ['#ex-merchant', '#ex-err-merchant'],
    note: ['#ex-note', '#ex-err-note']
  };
  let firstInput = null;
  for (const [key, msg] of Object.entries(errors)) {
    const pair = fieldIds[key];
    if (!pair || !msg) continue;
    const inp = $r(pair[0]);
    const errEl = $r(pair[1]);
    if (inp) {
      inp.classList.add('tx-invalid-input');
      inp.setAttribute?.('aria-invalid', 'true');
      if (!firstInput) firstInput = inp;
    }
    if (errEl) {
      errEl.textContent = msg;
      errEl.classList.remove('hidden');
    }
  }
  firstInput?.focus?.({ preventScroll: false });
}

function showFormAlert(message) {
  const banner = root ? $r('#ex-form-error') : null;
  if (!banner) return;
  banner.innerHTML = `${iconSvg('alert', { size: 15, className: 'shrink-0 mt-0.5' })}<span>${esc(message)}</span>`;
  banner.classList.remove('hidden');
}

function readDefaultCategoryForType(type) {
  if (type === 'transfer') return TRANSFER_CATEGORY;
  const defaults = readQuickDefaults(state.uid);
  const cats = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const preferred = type === 'income' ? defaults.incomeCategory : defaults.expenseCategory;
  return preferred && cats.includes(preferred) ? preferred : cats[0];
}

function applyExpenseQuickDefaults() {
  if (!root || editing) return;
  const defaults = readQuickDefaults(state.uid);
  txType = defaults.expenseType === 'income' ? 'income' : 'expense';
  manualCategoryTouched = false;
  updateTypeUi(readDefaultCategoryForType(txType));
}

export function prefillExpenseForm(preset = {}) {
  if (!root) return;
  setExpenseTab('log');
  editing = null;
  clearFormErrors();
  txType = normalizeTransactionType(preset.type);
  manualCategoryTouched = Boolean(preset.category) || txType === 'transfer';
  const cats = txType === 'income' ? INCOME_CATEGORIES : txType === 'transfer' ? [TRANSFER_CATEGORY] : EXPENSE_CATEGORIES;
  const preferredCat = txType === 'transfer'
    ? TRANSFER_CATEGORY
    : (cats.includes(preset.category) ? preset.category : readDefaultCategoryForType(txType));
  updateTypeUi(preferredCat);
  if ($r('#ex-amount')) $r('#ex-amount').value = preset.amount > 0 ? String(preset.amount) : '';
  if ($r('#ex-date')) $r('#ex-date').value = preset.date || localDateStr();
  if ($r('#ex-time')) $r('#ex-time').value = preset.time || nowTimeStr();
  if ($r('#ex-merchant')) $r('#ex-merchant').value = preset.merchant || preset.payee || '';
  if ($r('#ex-note')) $r('#ex-note').value = preset.note || '';
  if ($r('#ex-edit-banner')) {
    $r('#ex-edit-banner').innerHTML = '';
    $r('#ex-edit-banner').classList.add('hidden');
  }
  $r('#ex-save').innerHTML = `${iconSvg('check', { size: 15 })} บันทึกรายการ`;
  $r('#ex-cancel').classList.add('hidden');
  renderExpense();
  $r('#ex-amount')?.focus({ preventScroll: true });
}

function renderFrequentExpenseChips() {
  if (!root) return;
  const wrap = $r('#ex-quick-chips-wrap');
  const strip = $r('#ex-quick-chips');
  if (!wrap || !strip) return;
  frequentExpensePresets = getFrequentExpenses(state.expenses || [], 6);
  wrap.classList.toggle('hidden', !frequentExpensePresets.length);
  if (!frequentExpensePresets.length) {
    strip.innerHTML = '';
    return;
  }
  strip.innerHTML = frequentExpensePresets.map((item, idx) => {
    const sign = item.type === 'income' ? '+' : '-';
    return `<button type="button" data-ex-quick="${idx}" class="tm-fav-chip tabular-nums" title="${esc(`${item.label} (${item.category})`)}">
      <span aria-hidden="true">${CAT_ICONS[item.category] || '💸'}</span>
      <span class="tm-fav-chip-label">${esc(item.label)}</span>
      <span class="text-[11px] font-bold ${item.type === 'income' ? 'text-green-800' : 'text-brand-dark'} shrink-0">${sign}${fmtMoney(item.amount)}฿</span>
    </button>`;
  }).join('');
}

function updateTypeUi(preferredCategory = null) {
  if (!root) return;
  root.querySelectorAll('[data-ex-type]').forEach(b => {
    const active = b.dataset.exType === txType;
    b.className = `tm-seg-btn${active ? ' is-active' : ''}`;
    b.setAttribute('aria-selected', String(active));
  });
  const isTransfer = txType === 'transfer';
  const catWrap = $r('#ex-category-wrap');
  const transferNote = $r('#ex-transfer-note');
  const merchantLbl = $r('#ex-merchant-lbl');
  const merchantInp = $r('#ex-merchant');
  const catSel = $r('#ex-category');

  if (catWrap) catWrap.classList.toggle('hidden', isTransfer);
  if (transferNote) transferNote.classList.toggle('hidden', !isTransfer);
  if (merchantLbl) {
    merchantLbl.textContent = isTransfer
      ? 'รายละเอียดการโอน (จาก/ไปบัญชี)'
      : txType === 'income'
        ? 'ที่มาของรายรับ / ผู้จ่าย'
        : 'ร้านค้า / ผู้รับเงิน';
  }
  if (merchantInp) {
    merchantInp.placeholder = isTransfer
      ? 'เช่น โอนจากกสิกรไปบัญชีออม'
      : txType === 'income'
        ? 'เช่น เงินเดือน, ฟรีแลนซ์, คืนเงิน'
        : 'เช่น 7-Eleven, ค่าอาหาร, Grab';
  }

  if (catSel) {
    if (isTransfer) {
      catSel.innerHTML = `<option value="${esc(TRANSFER_CATEGORY)}">↔️ ${esc(TRANSFER_CATEGORY)}</option>`;
      catSel.value = TRANSFER_CATEGORY;
    } else {
      const cats = txType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
      const cur = preferredCategory && cats.includes(preferredCategory) ? preferredCategory : catSel.value;
      const extraOpt = preferredCategory && !cats.includes(preferredCategory) ? preferredCategory : '';
      const opts = extraOpt ? [...cats, extraOpt] : cats;
      catSel.innerHTML = opts.map(c => `<option value="${esc(c)}">${CAT_ICONS[c] || getFinanceCategoryIcon(c)} ${esc(c)}</option>`).join('');
      if (opts.includes(cur)) catSel.value = cur;
      else if (extraOpt) catSel.value = extraOpt;
    }
  }
}

function applyManualCategorySuggestion() {
  if (txType === 'transfer') return;
  const category = $r('#ex-category');
  const merchant = $r('#ex-merchant')?.value.trim();
  const note = $r('#ex-note')?.value.trim();
  if (!category || manualCategoryTouched || (!merchant && !note)) return;
  const suggestion = suggestExpenseCategory({ type: txType, merchant, note }, expenseRules, EXPENSE_CATEGORIES, INCOME_CATEGORIES, state.expenses || []);
  if (suggestion && [...category.options].some(option => option.value === suggestion)) category.value = suggestion;
}

function clearOcrStatus() {
  const statusEl = root ? $r('#ex-ocr-status') : null;
  if (statusEl) renderScanProgressStatus(statusEl, { status: 'idle' });
}

export function resetExpenseToToday() {
  if (!root) return;
  const today = localDateStr();
  selectedMonth = today.slice(0, 7);
  if ($r('#ex-month')) $r('#ex-month').value = selectedMonth;
  if (!editing) {
    if ($r('#ex-date')) $r('#ex-date').value = today;
    if ($r('#ex-time')) $r('#ex-time').value = nowTimeStr();
    applyExpenseQuickDefaults();
  }
}

function syncStickySave() {
  const bar = $r('#ex-sticky-save');
  if (!bar) return;
  const dirty = Boolean(
    editing
    || String($r('#ex-amount')?.value || '').trim()
    || String($r('#ex-merchant')?.value || '').trim()
    || String($r('#ex-note')?.value || '').trim()
  );
  bar.classList.toggle('is-sticky-active', dirty);
}

function resetForm() {
  editing = null;
  manualCategoryTouched = false;
  clearFormErrors();
  applyExpenseQuickDefaults();
  if ($r('#ex-amount')) $r('#ex-amount').value = '';
  if ($r('#ex-date')) $r('#ex-date').value = localDateStr();
  if ($r('#ex-time')) $r('#ex-time').value = nowTimeStr();
  if ($r('#ex-merchant')) $r('#ex-merchant').value = '';
  if ($r('#ex-note')) $r('#ex-note').value = '';
  if ($r('#ex-more-details')) $r('#ex-more-details').open = false;
  if ($r('#ex-edit-banner')) {
    $r('#ex-edit-banner').innerHTML = '';
    $r('#ex-edit-banner').classList.add('hidden');
  }
  if ($r('#ex-save')) {
    $r('#ex-save').disabled = false;
    $r('#ex-save').innerHTML = `${iconSvg('check', { size: 15 })} บันทึกรายการ`;
  }
  if ($r('#ex-cancel')) $r('#ex-cancel').classList.add('hidden');
  syncStickySave();
  clearOcrStatus();
}

function startEdit(item) {
  if (!item || !root) return;
  setExpenseTab('log');
  clearFormErrors();
  editing = {
    id: item.id,
    oldMonth: (item.date || localDateStr()).slice(0, 7),
    ownerUid: state.uid || null,
    original: { ...item }
  };
  txType = normalizeTransactionType(item.type);
  manualCategoryTouched = true;
  const normalizedCat = normalizeFinanceCategoryLabel(item.category, txType);
  const preferredCat = txType === 'transfer'
    ? TRANSFER_CATEGORY
    : (item.category && (EXPENSE_CATEGORIES.includes(item.category) || INCOME_CATEGORIES.includes(item.category))
        ? item.category
        : normalizedCat);
  updateTypeUi(preferredCat);
  $r('#ex-amount').value = item.amount ?? '';
  if (txType !== 'transfer') $r('#ex-category').value = preferredCat;
  $r('#ex-date').value = item.date || localDateStr();
  $r('#ex-time').value = item.time || '';
  $r('#ex-merchant').value = item.merchant || item.payee || '';
  $r('#ex-note').value = item.note || '';
  if ($r('#ex-more-details')) {
    $r('#ex-more-details').open = Boolean(item.merchant || item.payee || item.note || item.time);
  }
  const banner = $r('#ex-edit-banner');
  if (banner) {
    const typeMeta = getTransactionTypeMeta(txType);
    const sourceLabel = getTransactionSourceLabel(item.source);
    const title = getTransactionTitle(item);
    banner.innerHTML = `
      <div class="flex flex-wrap items-center gap-1.5 min-w-0">
        <span class="tx-type-badge is-${typeMeta.key}">${esc(typeMeta.label)}</span>
        <span class="font-semibold truncate">กำลังแก้ไข: ${esc(title)}</span>
        <span class="text-[11px] opacity-80">(${esc(fmtDate(item.date))}${item.source && item.source !== 'manual' ? ` · ${esc(sourceLabel)}` : ''})</span>
      </div>`;
    banner.classList.remove('hidden');
  }
  $r('#ex-save').innerHTML = `${iconSvg('save', { size: 15 })} บันทึกการแก้ไข`;
  $r('#ex-cancel').classList.remove('hidden');
  syncStickySave();
  root.scrollIntoView({ behavior: 'smooth', block: 'start' });
  $r('#ex-amount')?.focus({ preventScroll: true });
}

async function saveManualForm() {
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
  if (guardPreviewWrite('การบันทึกรายรับ-รายจ่าย')) return;

  const prevEdit = editing;
  if (prevEdit?.ownerUid && prevEdit.ownerUid !== uid) {
    resetForm();
    showFormAlert('ไม่สามารถแก้ไขรายการของบัญชีอื่นได้ ระบบล้างฟอร์มเพื่อความปลอดภัยแล้ว');
    toast('ไม่สามารถแก้ไขรายการของบัญชีอื่นได้', 'err');
    return;
  }

  const validation = validateTransactionForm({
    type: txType,
    amountRaw: $r('#ex-amount')?.value ?? '',
    date: $r('#ex-date')?.value ?? '',
    time: $r('#ex-time')?.value ?? '',
    category: $r('#ex-category')?.value || 'อื่น ๆ',
    merchant: $r('#ex-merchant')?.value ?? '',
    note: $r('#ex-note')?.value ?? ''
  });

  if (!validation.valid) {
    showFormValidationErrors(validation.errors);
    const firstMsg = Object.values(validation.errors)[0] || 'กรุณาตรวจสอบข้อมูลให้ถูกต้อง';
    toast(firstMsg, 'err');
    return;
  }

  clearFormErrors();
  const clean = validation.sanitized;
  const preservedSource = prevEdit?.original?.source && ['slip_ocr', 'statement', 'recurring'].includes(prevEdit.original.source)
    ? prevEdit.original.source
    : 'manual';
  const record = {
    id: prevEdit ? prevEdit.id : 'ex' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    type: clean.type,
    amount: clean.amount,
    category: clean.category,
    date: clean.date,
    ...(clean.time && { time: clean.time }),
    merchant: clean.merchant,
    note: clean.note,
    source: preservedSource,
    createdAt: prevEdit?.original?.createdAt || new Date().toISOString()
  };

  const saveBtn = $r('#ex-save');
  await expenseSubmitLock.run('manual-save', async () => {
    const idleHtml = prevEdit
      ? `${iconSvg('save', { size: 15 })} บันทึกการแก้ไข`
      : `${iconSvg('check', { size: 15 })} บันทึกรายการ`;
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = prevEdit ? 'กำลังอัปเดต…' : 'กำลังบันทึก…';
    }
    try {
      const saved = await saveTransactionRecord(record, prevEdit, { uid, epoch });
      if (!saved || !isAuthEpochCurrent(epoch, uid)) return;
      if (record.type !== 'transfer') {
        saveQuickDefaults(uid, {
          expenseType: record.type,
          [record.type === 'income' ? 'incomeCategory' : 'expenseCategory']: record.category
        });
      }
      if (record.type === 'expense' && record.merchant) {
        await rememberExpenseRules([{ keyword: record.merchant, category: record.category }], { uid, epoch });
      }
      if (!isAuthEpochCurrent(epoch, uid)) return;
      const doneMsg = prevEdit
        ? 'อัปเดตรายการแล้ว'
        : record.type === 'income'
          ? 'บันทึกรายรับแล้ว 💰'
          : record.type === 'transfer'
            ? 'บันทึกรายการโอนเงินแล้ว ↔️'
            : 'บันทึกรายจ่ายแล้ว 💸';
      toast(doneMsg);
      resetForm();
      if ($r('#ex-month')) $r('#ex-month').value = selectedMonth;
      renderExpense();
    } catch (err) {
      if (isAuthEpochCurrent(epoch, uid)) {
        const msg = err?.message || 'เกิดข้อผิดพลาดระหว่างบันทึกข้อมูล';
        showFormAlert(`บันทึกไม่สำเร็จ: ${msg} — ข้อมูลในฟอร์มยังอยู่ครบ กรุณาลองใหม่อีกครั้ง`);
        toast('บันทึกไม่สำเร็จ: ' + msg, 'err');
      }
    } finally {
      if (saveBtn?.isConnected) {
        saveBtn.disabled = false;
        saveBtn.innerHTML = editing
          ? `${iconSvg('save', { size: 15 })} บันทึกการแก้ไข`
          : (prevEdit && !editing ? `${iconSvg('check', { size: 15 })} บันทึกรายการ` : idleHtml);
      }
    }
  });
}

function resolveSlipCategory(parsed) {
  syncExpenseSettings();
  const suggested = suggestExpenseCategory(
    { type: 'expense', merchant: parsed?.merchant || '', note: parsed?.note || '' },
    expenseRules,
    EXPENSE_CATEGORIES,
    INCOME_CATEGORIES,
    state.expenses || []
  );
  if (suggested && suggested !== 'อื่น ๆ') return suggested;
  return EXPENSE_CATEGORIES.includes(parsed?.category) ? parsed.category : 'อื่น ๆ';
}

function collectLearnedRulesFromRecord(record) {
  if (!record || record.type !== 'expense' || !record.category || record.category === 'อื่น ๆ') return [];
  const rules = [];
  const cleanNote = String(record.note || '').trim().slice(0, 80);
  const cleanMerchant = String(record.merchant || '').trim().slice(0, 80);
  if (cleanNote.length >= 2) rules.push({ keyword: cleanNote, category: record.category });
  // เรียนรู้ชื่อร้านอัตโนมัติเมื่อไม่มีหมายเหตุกำกับ (กันกรณีโอนให้บุคคลเดิมแต่ระบุคนละเรื่องในหมายเหตุ)
  if (!cleanNote && cleanMerchant.length >= 2) rules.push({ keyword: cleanMerchant, category: record.category });
  return rules;
}

async function runSlipScan(file) {
  const uid = state.uid;
  const epoch = getAuthEpoch();
  const isCurrentSession = () => Boolean(uid) && isAuthEpochCurrent(epoch, uid);
  if (!isCurrentSession()) return;
  const statusEl = root ? $r('#ex-ocr-status') : null;
  if (statusEl) {
    renderScanProgressStatus(statusEl, {
      status: 'busy',
      text: 'กำลังเริ่มสแกนสลิปในเครื่อง…',
      current: 1,
      total: 1,
      percent: 0
    });
  }
  try {
    const { ocrSlipInBrowser } = await import('./slipOcr.js');
    if (!isCurrentSession()) return;
    const { parsed } = await ocrSlipInBrowser(file, (msg, meta) => {
      if (isCurrentSession() && statusEl && statusEl.isConnected) {
        renderScanProgressStatus(statusEl, {
          status: meta?.status || 'busy',
          text: msg,
          current: meta?.current ?? 1,
          total: meta?.total ?? 1,
          percent: meta?.percent ?? 15
        });
      }
    });
    if (!isCurrentSession()) return;
    parsed.category = resolveSlipCategory(parsed);
    if (statusEl && statusEl.isConnected) {
      renderScanProgressStatus(statusEl, {
        status: 'ok',
        text: `✓ อ่านสลิปเสร็จแล้ว${parsed.amount ? ` (${fmtMoney(parsed.amount)} ฿)` : ''} — กรุณาตรวจสอบก่อนบันทึก`,
        current: 1,
        total: 1,
        percent: 100
      });
    }
    openSlipConfirmModal(parsed);
  } catch (err) {
    if (!isCurrentSession()) return;
    const msg = 'อ่านสลิปไม่สำเร็จ: ' + (err.message || 'กรุณาลองใหม่อีกครั้ง');
    if (statusEl && statusEl.isConnected) {
      renderScanProgressStatus(statusEl, { status: 'err', text: msg });
    }
    toast(msg, 'err');
  }
}

async function runMultiSlipScan(files) {
  const uid = state.uid;
  const epoch = getAuthEpoch();
  const isCurrentSession = () => Boolean(uid) && isAuthEpochCurrent(epoch, uid);
  if (!isCurrentSession()) return;
  const statusEl = root ? $r('#ex-ocr-status') : null;
  if (statusEl) {
    renderScanProgressStatus(statusEl, {
      status: 'busy',
      text: `อัปโหลด ${files.length} รูป · กำลังเตรียมอ่านสลิป 1/${files.length} (0%)…`,
      current: 1,
      total: files.length,
      percent: 0
    });
  }
  try {
    const { ocrMultipleSlipsInBrowser } = await import('./slipOcr.js');
    if (!isCurrentSession()) return;
    const results = await ocrMultipleSlipsInBrowser(files, (msg, meta) => {
      if (isCurrentSession() && statusEl && statusEl.isConnected) {
        renderScanProgressStatus(statusEl, {
          status: meta?.status || 'busy',
          text: msg,
          current: meta?.current ?? 1,
          total: meta?.total ?? files.length,
          percent: meta?.percent ?? 0
        });
      }
    });
    if (!isCurrentSession()) return;
    results.forEach(item => {
      if (item?.parsed) item.parsed.category = resolveSlipCategory(item.parsed);
    });
    const okCount = results.filter(x => x.parsed).length;
    if (statusEl && statusEl.isConnected) {
      renderScanProgressStatus(statusEl, {
        status: okCount ? 'ok' : 'err',
        text: okCount
          ? `✓ ประมวลผลครบ ${files.length}/${files.length} รูป (อ่านได้ ${okCount} ใบ) — ตรวจสอบและยืนยัน`
          : 'ไม่สามารถอ่านข้อมูลจากสลิปที่เลือกได้',
        current: files.length,
        total: files.length,
        percent: okCount ? 100 : null
      });
    }
    if (okCount) openBatchSlipsConfirmModal(results);
    else toast('อ่านสลิปไม่สำเร็จ กรุณาลองภาพที่ชัดขึ้น', 'err');
  } catch (err) {
    if (!isCurrentSession()) return;
    const msg = 'อ่านสลิปไม่สำเร็จ: ' + (err.message || 'กรุณาลองใหม่อีกครั้ง');
    if (statusEl && statusEl.isConnected) {
      renderScanProgressStatus(statusEl, { status: 'err', text: msg });
    }
    toast(msg, 'err');
  }
}

function renderSlipMetaBadges(parsed) {
  if (!parsed) return '';
  const items = [];
  if (parsed.bank) items.push(`<span class="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700">${esc(parsed.bank)}</span>`);
  if (parsed.sender) {
    const senderText = parsed.senderBank && parsed.senderBank !== parsed.bank ? `${parsed.sender} (${parsed.senderBank})` : parsed.sender;
    items.push(`<span class="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700">จาก ${esc(senderText)}</span>`);
  }
  if (typeof parsed.fee === 'number') {
    items.push(`<span class="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-600">ค่าธรรมเนียม ${fmtMoney(parsed.fee)} ฿</span>`);
  }
  if (parsed.transactionRef) {
    items.push(`<span class="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-600 font-mono">Ref ${esc(parsed.transactionRef)}</span>`);
  }
  if (parsed.qrMatched) {
    items.push('<span class="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">✓ ยอดตรงกับ QR</span>');
  } else if (parsed.qrMismatch && parsed.qrAmount != null && Number.isFinite(Number(parsed.qrAmount))) {
    items.push(`<span class="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-800 font-semibold">! ยอดไม่ตรง QR (${fmtMoney(parsed.qrAmount)} ฿)</span>`);
  } else if (parsed.qrAmount != null && Number.isFinite(Number(parsed.qrAmount))) {
    items.push(`<span class="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 font-semibold">QR ${fmtMoney(parsed.qrAmount)} ฿</span>`);
  }
  if (parsed.qrRefMismatch) {
    items.push('<span class="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-800 font-semibold">! Ref ไม่ตรง QR</span>');
  }
  if (parsed.needsReview) {
    items.push('<span class="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-300 text-amber-900 font-semibold">ต้องตรวจสอบก่อนบันทึก</span>');
  }
  return items.length ? `<div class="flex flex-wrap gap-1.5 text-[11px] mb-2">${items.join('')}</div>` : '';
}

function openBatchSlipsConfirmModal(results) {
  const okItems = results.filter(r => r.parsed);
  const failedItems = results.filter(r => !r.parsed);
  const m = openModal(`
    <div class="flex justify-between items-center mb-2">
      <h3 class="font-bold text-lg text-slate-800 inline-flex items-center gap-2">${iconSvg('report', { size: 17, className: 'text-brand' })}<span>ตรวจสอบสลิปหลายใบ (${okItems.length} ใบ)</span></h3>
      <button data-close type="button" class="tm-modal-close shrink-0" aria-label="ปิด">${iconSvg('close', { size: 18 })}</button>
    </div>
    <p class="text-xs text-green-800 font-semibold bg-ok-soft rounded-xl px-3 py-2 mb-3">
      ประมวลผล OCR บนเครื่องเสร็จสิ้น ${okItems.length} ใบ และล้างรูปภาพออกจากหน่วยความจำแล้ว
    </p>
    ${failedItems.length ? `<div class="rounded-xl bg-rose-50 border border-rose-200 p-2 text-xs text-rose-700 mb-3">${failedItems.map(x => `<p>• ${esc(x.fileName)}: ${esc(x.error || 'อ่านไม่สำเร็จ')}</p>`).join('')}</div>` : ''}
    <div class="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
      ${okItems.map(({ fileName, parsed }, idx) => {
        const amtConf = parsed.confidence?.amount || (parsed.amount ? 'high' : 'none');
        const amtBadgeCls = amtConf === 'high' ? 'text-green-800' : 'text-amber-800 font-semibold';
        const amtBadgeText = parsed.amount
          ? `${fmtMoney(parsed.amount)} ฿${amtConf === 'high' ? '' : ' · ตรวจยอด'}`
          : 'กรุณากรอกยอดเงิน';
        const hasWarn = Array.isArray(parsed.warnings) && parsed.warnings.length > 0;
        return `
        <div class="rounded-2xl border ${hasWarn ? 'border-amber-200 bg-amber-50/40' : 'border-slate-200 bg-slate-50/70'} p-3 space-y-2" data-ms-row="${idx}">
          <label class="flex items-center justify-between gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
            <span class="flex items-center gap-2"><input type="checkbox" class="ms-chk" checked> สลิป ${idx + 1} (${esc(fileName)})</span>
            <span class="text-[11px] ${amtBadgeCls}">${amtBadgeText}</span>
          </label>
          ${renderSlipMetaBadges(parsed)}
          ${hasWarn ? `<p class="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1">${esc(parsed.warnings.join(' · '))}</p>` : ''}
          <div class="grid grid-cols-2 gap-2">
            <div><label class="lbl" for="ms-amt-${idx}">ยอดเงิน (บาท) *</label><input id="ms-amt-${idx}" type="number" step="0.01" min="0" inputmode="decimal" class="input ms-amt text-xs font-bold text-rose-700" value="${parsed.amount ?? ''}" placeholder="0.00"></div>
            <div><label class="lbl" for="ms-cat-${idx}">หมวดหมู่</label><select id="ms-cat-${idx}" class="input ms-cat text-xs">${EXPENSE_CATEGORIES.map(c => `<option value="${esc(c)}" ${c === parsed.category ? 'selected' : ''}>${CAT_ICONS[c] || '💸'} ${esc(c)}</option>`).join('')}</select></div>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <div><label class="lbl" for="ms-date-${idx}">วันที่โอน${parsed.detectedDate === false ? ' (ยังไม่แน่ใจ)' : ''}</label><input id="ms-date-${idx}" type="date" class="input ms-date text-xs" value="${esc(parsed.date || localDateStr())}"></div>
            <div><label class="lbl" for="ms-time-${idx}">เวลา${parsed.detectedTime === false ? ' (ยังไม่แน่ใจ)' : ''}</label><input id="ms-time-${idx}" type="time" class="input ms-time text-xs" value="${esc(parsed.time || nowTimeStr())}"></div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input class="input ms-merchant text-xs" aria-label="ผู้รับเงินหรือร้านค้า" value="${esc(parsed.merchant || '')}" placeholder="ผู้รับเงิน / ร้านค้า">
            <input class="input ms-note text-xs" aria-label="หมายเหตุ / บันทึกช่วยจำ" value="${esc(parsed.note || '')}" placeholder="หมายเหตุ / บันทึกช่วยจำ">
          </div>
          ${parsed.rawText ? `<details class="tm-details text-[11px] text-slate-500"><summary class="tm-details-summary cursor-pointer"><span>ดูข้อความ OCR</span>${detailsToggleHtml({ compact: true })}</summary><pre class="mt-1 whitespace-pre-wrap max-h-24 overflow-y-auto">${esc(parsed.rawText)}</pre></details>` : ''}
        </div>`;
      }).join('')}
    </div>
    <div class="flex justify-end gap-2 mt-4">
      <button type="button" data-close class="btn btn-ghost">ยกเลิก</button>
      <button type="button" id="ms-confirm" class="btn btn-primary">${iconSvg('check', { size: 15 })} ยืนยันบันทึกรายจ่ายทั้งหมด</button>
    </div>`, { wide: true });

  m.el.querySelectorAll('[data-ms-row]').forEach(row => {
    const catEl = row.querySelector('.ms-cat');
    const merchantEl = row.querySelector('.ms-merchant');
    const noteEl = row.querySelector('.ms-note');
    let touched = false;
    catEl?.addEventListener('change', () => { touched = true; });
    const resuggest = () => {
      if (touched || !catEl) return;
      const suggestion = resolveSlipCategory({
        merchant: merchantEl?.value.trim() || '',
        note: noteEl?.value.trim() || '',
        category: 'อื่น ๆ'
      });
      if (suggestion && [...catEl.options].some(o => o.value === suggestion)) catEl.value = suggestion;
    };
    merchantEl?.addEventListener('input', resuggest);
    noteEl?.addEventListener('input', resuggest);
  });

  $('#ms-confirm', m.el).addEventListener('click', () => {
    void expenseSubmitLock.run('slip-batch', async () => {
      if (!m.isSessionCurrent()) {
        m.close();
        return;
      }
      const rows = [...m.el.querySelectorAll('[data-ms-row]')];
      const rawRecords = [];
      for (const row of rows) {
        if (!row.querySelector('.ms-chk')?.checked) continue;
        const amount = Number(row.querySelector('.ms-amt').value);
        const date = row.querySelector('.ms-date').value;
        if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) return toast('ตรวจสอบยอดเงินในสลิปที่เลือกให้ถูกต้องก่อนบันทึก', 'err');
        if (!isValidCalendarDate(date)) return toast('ตรวจสอบวันที่ในสลิปที่เลือกให้ถูกต้องก่อนบันทึก', 'err');
        const time = row.querySelector('.ms-time').value;
        rawRecords.push({
          type: 'expense',
          amount: Math.round(amount * 100) / 100,
          category: row.querySelector('.ms-cat').value || 'อื่น ๆ',
          date,
          ...(time && { time }),
          merchant: row.querySelector('.ms-merchant').value.trim().slice(0, 120),
          note: row.querySelector('.ms-note').value.trim().slice(0, 200),
          source: 'slip_ocr',
          createdAt: new Date().toISOString()
        });
      }
      if (!rawRecords.length) return toast('เลือกอย่างน้อย 1 สลิปก่อนบันทึก', 'err');
      if (guardPreviewWrite('การบันทึกสลิปหลายรายการ')) return;

      const plan = planSafeImportWrites(rawRecords, {
        prefix: 'exs',
        sourceIdentity: 'slip_ocr',
        normalizeRecord: normalizeImportExpenseRecord,
        existingDocs: state.expenses || []
      });
      if (plan.collisions.length) {
        return toast('พบข้อมูลเดิมที่อาจชนกับรายการที่กำลังบันทึก กรุณาตรวจสอบรายการซ้ำก่อนบันทึก', 'err');
      }
      const records = plan.toWrite.map(entry => ({ ...entry.record, id: entry.id }));
      if (!records.length) {
        toast(`รายการที่เลือกถูกบันทึกไว้แล้วทั้งหมด (${plan.summary.skippedExistingCount} รายการ)`, 'info');
        return;
      }

      const uid = state.uid;
      const epoch = getAuthEpoch();
      const btn = $('#ms-confirm', m.el);
      btn.disabled = true;
      btn.textContent = 'กำลังบันทึก…';
      try {
        const saved = await saveBatchExpenseRecords(records, { uid, epoch });
        if (!saved || !isAuthEpochCurrent(epoch, uid)) return;
        const learnedRules = records.flatMap(collectLearnedRulesFromRecord);
        if (learnedRules.length && uid) await rememberExpenseRules(learnedRules, { uid, epoch });
        if (!isAuthEpochCurrent(epoch, uid)) return;
        selectedMonth = records[0].date.slice(0, 7);
        if ($r('#ex-month')) $r('#ex-month').value = selectedMonth;
        const totalAmt = records.reduce((s, x) => s + x.amount, 0);
        const skippedNote = plan.summary.skippedExistingCount
          ? ` (ข้ามซ้ำ ${plan.summary.skippedExistingCount} รายการ)`
          : '';
        toast(`บันทึกรายจ่าย ${records.length} สลิป (${fmtMoney(totalAmt)} บาท)${skippedNote}`);
        clearOcrStatus();
        m.close();
      } catch (err) {
        btn.disabled = false;
        btn.innerHTML = `${iconSvg('check', { size: 15 })} ยืนยันบันทึกรายจ่ายทั้งหมด`;
        if (!isSessionTransitionError(err)) {
          toast('บันทึกไม่สำเร็จ: ' + err.message, 'err');
        }
      }
    });
  });
}

export function openSlipConfirmModal(rawParsed) {
  const parsed = {
    ...(rawParsed || {}),
    category: resolveSlipCategory(rawParsed)
  };
  const m = openModal(`
    <div class="flex justify-between items-center mb-2">
      <h3 class="font-bold text-lg text-slate-800 inline-flex items-center gap-2">${iconSvg('report', { size: 17, className: 'text-brand' })}<span>ตรวจสอบสลิปก่อนบันทึก</span></h3>
      <button data-close type="button" class="tm-modal-close shrink-0" aria-label="ปิด">${iconSvg('close', { size: 18 })}</button>
    </div>
    <p class="text-xs text-green-800 bg-ok-soft rounded-xl px-3 py-2 mb-3">
      ประมวลผล OCR บนเครื่องของคุณเท่านั้น และล้างรูปภาพออกจากหน่วยความจำแล้ว — บันทึกเฉพาะข้อความ/ตัวเลขเป็น <b>รายจ่าย (Expense)</b>
    </p>
    ${renderSlipMetaBadges(parsed)}
    ${(parsed.needsReview || (Array.isArray(parsed.warnings) && parsed.warnings.length)) ? `<div class="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 mb-3 text-xs text-amber-950 space-y-0.5" role="alert">
      <p class="font-semibold">${parsed.qrMismatch || parsed.qrRefMismatch ? 'พบข้อมูลขัดแย้งระหว่างข้อความกับ QR — กรุณาตรวจสอบก่อนบันทึก:' : 'จุดที่ควรตรวจสอบก่อนบันทึก:'}</p>
      ${Array.isArray(parsed.warnings) && parsed.warnings.length
        ? parsed.warnings.map(w => `<p>• ${esc(w)}</p>`).join('')
        : '<p>• ความมั่นใจของข้อมูลบางช่องต่ำ กรุณาตรวจสอบก่อนกดยืนยัน</p>'}
    </div>` : ''}
    <div class="space-y-3">
      <div class="grid grid-cols-2 gap-2.5">
        <div>
          <div class="flex items-center justify-between gap-1">
            <label class="lbl" for="sl-amount">ยอดเงินที่อ่านได้ (บาท) *</label>
            <span class="text-[11px] font-semibold ${parsed.confidence?.amount === 'high' ? 'text-emerald-700' : 'text-amber-700'}">${parsed.confidence?.amount === 'high' ? 'มั่นใจสูง' : (parsed.amount != null ? 'ควรตรวจ' : 'ต้องกรอก')}</span>
          </div>
          <input id="sl-amount" type="number" step="0.01" min="0" inputmode="decimal" class="input font-bold text-rose-700" value="${parsed.amount ?? ''}" placeholder="0.00">
        </div>
        <div>
          <div class="flex items-center justify-between gap-1">
            <label class="lbl" for="sl-category">หมวดหมู่รายจ่าย</label>
            <span class="text-[11px] ${parsed.category && parsed.category !== 'อื่น ๆ' ? 'text-emerald-700' : 'text-slate-500'}">${parsed.category && parsed.category !== 'อื่น ๆ' ? 'แนะนำอัตโนมัติ' : 'ยังไม่แน่ใจ'}</span>
          </div>
          <select id="sl-category" class="input">${EXPENSE_CATEGORIES.map(c => `<option value="${esc(c)}" ${c === parsed.category ? 'selected' : ''}>${CAT_ICONS[c] || '💸'} ${esc(c)}</option>`).join('')}</select>
        </div>
      </div>
      <div class="grid grid-cols-2 gap-2.5">
        <div><label class="lbl" for="sl-date">วันที่โอน${parsed.detectedDate === false ? ' (ยังไม่พบบนสลิป)' : ''}</label><input id="sl-date" type="date" class="input" value="${esc(parsed.date || localDateStr())}"></div>
        <div><label class="lbl" for="sl-time">เวลา${parsed.detectedTime === false ? ' (ยังไม่พบบนสลิป)' : ''}</label><input id="sl-time" type="time" class="input" value="${esc(parsed.time || nowTimeStr())}"></div>
      </div>
      <div>
        <label class="lbl" for="sl-merchant">ผู้รับเงิน / ร้านค้า${parsed.merchant ? '' : ' (ไม่พบในสลิป)'}</label>
        <input id="sl-merchant" class="input" value="${esc(parsed.merchant || '')}" placeholder="ระบุชื่อร้านค้าหรือผู้รับเงิน">
      </div>
      <div>
        <div class="flex flex-wrap items-center justify-between gap-1">
          <label class="lbl !mb-0.5" for="sl-note">หมายเหตุ / บันทึกช่วยจำ</label>
          <span class="text-[11px] ${parsed.note ? 'text-brand-dark font-medium' : 'text-slate-400'}">${parsed.note ? 'อ่านจากสลิปและช่วยจัดหมวดหมู่แล้ว' : 'ไม่พบข้อความบนสลิป — พิมพ์เพิ่มได้'}</span>
        </div>
        <input id="sl-note" class="input" value="${esc(parsed.note || '')}" placeholder="รายละเอียดเพิ่มเติม (ไม่บังคับ)">
      </div>
      ${parsed.rawText ? `<details class="tm-details rounded-xl bg-slate-50 border border-slate-200 p-2 text-xs">
        <summary class="tm-details-summary cursor-pointer text-slate-600 font-medium"><span>ดูข้อความที่อ่านได้จากสลิป (OCR)</span>${detailsToggleHtml({ compact: true })}</summary>
        <pre class="mt-2 whitespace-pre-wrap text-[11px] text-slate-500 max-h-32 overflow-y-auto">${esc(parsed.rawText)}</pre>
      </details>` : ''}
      <div class="flex justify-end gap-2 pt-1">
        <button type="button" data-close class="btn btn-ghost">ยกเลิก</button>
        <button type="button" id="sl-confirm" class="btn btn-primary">${iconSvg('check', { size: 15 })} ยืนยันบันทึกรายจ่าย</button>
      </div>
    </div>`, { wide: true });

  const amountInp = $('#sl-amount', m.el);
  if (!parsed.amount) amountInp.focus();
  const catSel = $('#sl-category', m.el);
  const merchantInp = $('#sl-merchant', m.el);
  const noteInp = $('#sl-note', m.el);
  let slipCategoryTouched = false;
  catSel?.addEventListener('change', () => { slipCategoryTouched = true; });
  const resuggestSingle = () => {
    if (slipCategoryTouched || !catSel) return;
    const suggestion = resolveSlipCategory({
      merchant: merchantInp?.value.trim() || '',
      note: noteInp?.value.trim() || '',
      category: 'อื่น ๆ'
    });
    if (suggestion && [...catSel.options].some(o => o.value === suggestion)) catSel.value = suggestion;
  };
  merchantInp?.addEventListener('input', resuggestSingle);
  noteInp?.addEventListener('input', resuggestSingle);

  $('#sl-confirm', m.el).addEventListener('click', () => {
    void expenseSubmitLock.run('slip-single', async () => {
      const uid = state.uid;
      const epoch = getAuthEpoch();
      if (!uid || !m.isSessionCurrent()) {
        m.close();
        return;
      }
      const amount = Number($('#sl-amount', m.el).value);
      const date = $('#sl-date', m.el).value;
      if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) return toast('กรุณากรอกยอดเงินที่ถูกต้อง (ไม่เกิน 100,000,000 บาท)', 'err');
      if (!isValidCalendarDate(date)) return toast('กรุณาเลือกวันที่ให้ถูกต้อง', 'err');

      const record = {
        id: 'ex' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
        type: 'expense',
        amount: Math.round(amount * 100) / 100,
        category: $('#sl-category', m.el).value || 'อื่น ๆ',
        date,
        ...($('#sl-time', m.el).value && { time: $('#sl-time', m.el).value }),
        merchant: $('#sl-merchant', m.el).value.trim().slice(0, 120),
        note: $('#sl-note', m.el).value.trim().slice(0, 200),
        source: 'slip_ocr',
        createdAt: new Date().toISOString()
      };

      if (guardPreviewWrite('การบันทึกสลิป')) return;
      const btn = $('#sl-confirm', m.el);
      if (btn) btn.disabled = true;
      try {
        const saved = await saveTransactionRecord(record, null, { uid, epoch });
        if (!saved || !isAuthEpochCurrent(epoch, uid)) return;
        const learnedRules = collectLearnedRulesFromRecord(record);
        if (learnedRules.length) {
          await rememberExpenseRules(learnedRules, { uid, epoch });
        }
        if (!isAuthEpochCurrent(epoch, uid)) return;
        if ($r('#ex-month')) $r('#ex-month').value = selectedMonth;
        toast(`บันทึกรายจ่าย ${fmtMoney(record.amount)} บาท แล้ว 💸`);
        clearOcrStatus();
        m.close();
      } catch (err) {
        if (isAuthEpochCurrent(epoch, uid)) toast('บันทึกไม่สำเร็จ: ' + err.message, 'err');
      } finally {
        if (btn?.isConnected) btn.disabled = false;
      }
    });
  });
}

let shareHandlingStarted = false;
export async function handleSharedSlipLaunch(showTabFn) {
  if (shareHandlingStarted) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  const isCurrentSession = () => Boolean(uid) && isAuthEpochCurrent(epoch, uid);
  if (!isCurrentSession()) return;
  const params = new URLSearchParams(window.location.search);
  if (!params.has('shared-slip')) return;
  shareHandlingStarted = true;

  // ลบ query string ออกจาก URL ทันทีเพื่อไม่ให้ทำงานซ้ำเมื่อรีเฟรช
  try {
    const cleanUrl = window.location.pathname + window.location.hash;
    window.history.replaceState({}, '', cleanUrl);
  } catch (e) {}

  const { consumePendingSharedSlip } = await import('./slipOcr.js');
  if (!isCurrentSession()) return;
  const file = await consumePendingSharedSlip();
  if (!isCurrentSession()) return;
  if (!file) return;
  if (typeof showTabFn === 'function') showTabFn('expense');
  toast('กำลังอ่านสลิปที่แชร์เข้ามาในเครื่อง…');
  await runSlipScan(file);
}


function loadExpenseRules() {
  syncExpenseSettings();
  return expenseRules;
}

function suggestStatementCategory(item, rules) {
  return suggestExpenseCategory(item, rules, EXPENSE_CATEGORIES, INCOME_CATEGORIES, state.expenses || [])
    || (item.type === 'transfer' ? 'โอนระหว่างบัญชี' : 'อื่น ๆ');
}

function statementDuplicate(item) {
  const target = new Date(item.date + 'T' + (item.time || '00:00') + ':00').getTime();
  return (state.expenses || []).some(old => {
    if (Number(old.amount) !== Number(item.amount) || old.type !== item.type) return false;
    const dayDiff = Math.abs(new Date(old.date + 'T00:00:00').getTime() - new Date(item.date + 'T00:00:00').getTime());
    if (dayDiff > 86400000) return false;
    if (!old.time) return false;
    return Math.abs(new Date(old.date + 'T' + old.time + ':00').getTime() - target) <= 15 * 60000;
  });
}

function clearPendingStatement() {
  pendingStatement = [];
  renderPendingStatement();
  if ($r('#ex-statement-status')) $r('#ex-statement-status').textContent = '';
  toast('ล้างกล่องรอตรวจ Statement แล้ว');
}

async function processStatementPaste() {
  const input = $r('#ex-statement-text'), status = $r('#ex-statement-status');
  if (!input.value.trim()) return toast('กรุณาวางข้อความ Statement ก่อนค่ะ', 'err');
  const { items, errors } = parseStatementText(input.value);
  input.value = ''; // discard raw statement immediately; only sanitized fields remain in the review queue
  if (!items.length) { status.textContent = 'อ่านไม่พบรายการที่รองรับ (' + errors.length + ' บรรทัด)'; return; }
  const rules = loadExpenseRules();
  pendingStatement = items.map((item, index) => {
    const next = {
      ...item,
      id: 'st' + Date.now().toString(36) + index.toString(36),
      selected: true,
      note: item.note || '',
      categoryTouched: false
    };
    next.category = suggestStatementCategory(next, rules);
    next.duplicate = statementDuplicate(next);
    return next;
  });
  status.textContent = 'อ่านได้ ' + items.length + ' รายการ · ข้าม/อ่านไม่ได้ ' + errors.length + ' บรรทัด';
  setExpenseTab('log');
  renderPendingStatement();
}

function renderPendingStatement() {
  const card = $r('#ex-pending-card'); if (!card) return;
  card.classList.toggle('hidden', !pendingStatement.length);
  $r('#ex-pending-count').textContent = pendingStatement.length ? '(' + pendingStatement.length + ' รายการ)' : '';
  $r('#ex-pending-list').innerHTML = pendingStatement.map(item => {
    const cats = item.type === 'income' ? INCOME_CATEGORIES : item.type === 'transfer' ? ['โอนระหว่างบัญชี'] : EXPENSE_CATEGORIES;
    return '<article data-pending-id="' + esc(item.id) + '" class="rounded-xl border border-slate-200 p-3 space-y-2">' +
      '<div class="flex items-start justify-between gap-2">' +
        '<div class="flex items-start gap-2 min-w-0 flex-1">' +
          '<input type="checkbox" data-pending-select aria-label="เลือกรายการนี้" ' + (item.selected ? 'checked' : '') + ' class="mt-1">' +
          '<div class="min-w-0 flex-1 space-y-1">' +
            '<p class="text-xs text-slate-500">' + esc(fmtDate(item.date)) + (item.time ? ' · ' + esc(item.time) + ' น.' : '') + ' · <b class="text-slate-800">' + fmtMoney(item.amount) + ' ฿</b> (' + (item.type === 'income' ? 'รายรับ' : item.type === 'transfer' ? 'โอนเงิน' : 'รายจ่าย') + ')</p>' +
            (item.duplicate ? '<p class="text-xs font-semibold text-amber-700">⚠️ อาจซ้ำกับรายการเดิม</p>' : '') +
          '</div>' +
        '</div>' +
        '<button type="button" data-pending-remove="' + esc(item.id) + '" class="tm-row-action-btn is-del shrink-0" aria-label="ลบรายการนี้ออกจากกล่องรอตรวจ">' + iconSvg('close', { size: 15 }) + '</button>' +
      '</div>' +
      '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2">' +
        '<div><label class="lbl !mb-0.5 text-[11px]" for="pending-merchant-' + esc(item.id) + '">ผู้รับเงิน / ร้านค้า / ที่มา</label><input id="pending-merchant-' + esc(item.id) + '" type="text" data-pending-merchant maxlength="120" class="input text-xs font-semibold" value="' + esc(item.merchant || '') + '" placeholder="แก้ชื่อร้านค้า/ที่มาให้จำง่าย"></div>' +
        '<div><label class="lbl !mb-0.5 text-[11px]" for="pending-cat-' + esc(item.id) + '">หมวดหมู่</label><select id="pending-cat-' + esc(item.id) + '" data-pending-category class="input text-xs">' +
          cats.map(c => '<option value="' + esc(c) + '"' + (c === item.category ? ' selected' : '') + '>' + esc(c) + '</option>').join('') +
        '</select></div>' +
      '</div>' +
      '<div><input type="text" data-pending-note aria-label="หมายเหตุเพิ่มเติม" maxlength="200" class="input text-xs" value="' + esc(item.note || '') + '" placeholder="หมายเหตุเพิ่มเติม (ไม่บังคับ)"></div>' +
    '</article>';
  }).join('');
}

async function importSelectedStatementItems() {
  return expenseSubmitLock.run('statement-import', async () => {
    const selected = pendingStatement.filter(x => x.selected);
    if (!selected.length) return toast('กรุณาเลือกรายการที่ต้องการนำเข้าก่อนค่ะ', 'err');
    const rawRecords = selected.map(item => ({
      type: item.type,
      amount: item.amount,
      category: item.category,
      date: item.date,
      time: item.time,
      merchant: String(item.merchant || '').trim().slice(0, 120),
      note: String(item.note || '').trim().slice(0, 200),
      source: 'statement',
      createdAt: new Date().toISOString()
    }));
    if (guardPreviewWrite('การนำเข้า Statement')) return;

    const plan = planSafeImportWrites(rawRecords, {
      prefix: 'exs',
      sourceIdentity: 'statement',
      normalizeRecord: normalizeImportExpenseRecord,
      existingDocs: state.expenses || []
    });
    if (plan.collisions.length) {
      return toast('พบรายการที่มีรหัสตรงกับข้อมูลเดิมแต่เนื้อหาต่างกัน จึงหยุดเพื่อป้องกันการเขียนทับข้อมูล', 'err');
    }
    const records = plan.toWrite.map(entry => ({ ...entry.record, id: entry.id }));
    if (!records.length) {
      pendingStatement = pendingStatement.filter(x => !x.selected);
      renderPendingStatement();
      if (!pendingStatement.length && $r('#ex-statement-status')) $r('#ex-statement-status').textContent = '';
      return toast(`ข้าม ${plan.summary.skippedExistingCount} รายการที่มีอยู่แล้วในระบบ`, 'info');
    }

    const rulesToSave = records
      .filter(x => x.type === 'expense' && x.merchant && EXPENSE_CATEGORIES.includes(x.category) && x.category !== 'อื่น ๆ')
      .map(x => ({ keyword: x.merchant.slice(0, 80), category: x.category }));
    const uid = state.uid;
    const epoch = getAuthEpoch();
    const btn = $r('#ex-pending-import');
    if (btn) btn.disabled = true;
    try {
      const saved = await saveBatchExpenseRecords(records, { uid, epoch });
      if (!saved || !isAuthEpochCurrent(epoch, uid)) return;
      if (rulesToSave.length && uid) {
        await rememberExpenseRules(rulesToSave, { uid, epoch });
      }
      if (!isAuthEpochCurrent(epoch, uid)) return;
      pendingStatement = pendingStatement.filter(x => !x.selected);
      renderPendingStatement();
      if (!pendingStatement.length && $r('#ex-statement-status')) $r('#ex-statement-status').textContent = '';
      if ($r('#ex-month')) $r('#ex-month').value = selectedMonth;
      const skippedNote = plan.summary.skippedExistingCount
        ? ` (ข้ามซ้ำ ${plan.summary.skippedExistingCount} รายการ)`
        : '';
      toast('นำเข้า ' + records.length + ' รายการแล้ว' + skippedNote);
    } catch (err) {
      if (!isSessionTransitionError(err)) toast('นำเข้าไม่สำเร็จ: ' + err.message, 'err');
    } finally {
      if (btn?.isConnected) btn.disabled = false;
    }
  });
}

function renderExpenseBudgets(month) {
  const tracker = calculateMonthlyBudgetTracker(state.expenses || [], state.expenseSettings || [], month, EXPENSE_CATEGORIES);
  const targetEl = $r('#ex-budget-list');
  if (!targetEl) return;
  targetEl.innerHTML = tracker.items.length ? tracker.items.map(item => {
    const over = item.status === 'over';
    const near = item.status === 'near';
    const tone = over ? 'text-rose-700 bg-rose-500' : near ? 'text-amber-700 bg-amber-500' : 'text-slate-600 bg-brand';
    const message = over ? `เกินงบ ${fmtMoney(item.overAmount)} ฿`
      : near ? `ใกล้ถึงงบ · เหลือ ${fmtMoney(item.remaining)} ฿`
        : `ใช้ไป ${fmtMoney(item.spent)} / ${fmtMoney(item.budget)} ฿`;
    return `<div class="space-y-1 tabular-nums">
      <div class="flex justify-between gap-2 text-xs"><b class="text-slate-700">${CAT_ICONS[item.category] || '💸'} ${esc(item.category)}</b><span class="${tone.split(' ')[0]}">${esc(message)}</span></div>
      <div class="h-1.5 rounded-full bg-slate-100 overflow-hidden"><div class="h-full ${tone.split(' ')[1]}" style="width:${Math.min(100, item.progressPct)}%"></div></div>
    </div>`;
  }).join('') : '<p class="text-xs text-slate-500">ยังไม่ได้ตั้งงบรายหมวดสำหรับเดือนนี้</p>';
}

function openExpenseBudgetEditor(targetMonth = budgetPlannerMonth || selectedMonth) {
  const resolved = resolveMonthBudgets(state.expenseSettings || [], targetMonth, EXPENSE_CATEGORIES);
  const fields = EXPENSE_CATEGORIES.map((category, index) => `
    <div><label class="lbl" for="ex-budget-${index}">${CAT_ICONS[category] || '💸'} ${esc(category)}</label>
      <input id="ex-budget-${index}" type="number" min="0" max="100000000" step="0.01" inputmode="decimal" class="input" value="${resolved.categories[category] ?? ''}" placeholder="ไม่ตั้งงบ"></div>`).join('');
  const modal = openModal(`
    <div class="flex justify-between items-center mb-3"><h3 class="font-bold text-lg">ตั้งงบรายเดือน (${esc(formatMonthLabelTh(targetMonth, { long: true }))})</h3><button data-close type="button" class="tm-modal-close shrink-0" aria-label="ปิด">${iconSvg('close', { size: 18 })}</button></div>
    <p class="text-xs text-slate-500 mb-3">บันทึกเป็นงบเฉพาะเดือนที่เลือก และจะแจ้งเตือนเมื่อใช้ถึง 80% หรือเกินงบ</p>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">${fields}</div>
    <div class="flex justify-end gap-2 mt-4"><button data-close type="button" class="btn btn-ghost">${iconSvg('close', { size: 15 })} ยกเลิก</button><button id="ex-budget-save" type="button" class="btn btn-primary">${iconSvg('save', { size: 15 })} บันทึกงบ</button></div>`, { wide: true });

  $('#ex-budget-save', modal.el).addEventListener('click', () => {
    void expenseSubmitLock.run('budget-save', async () => {
      if (!modal.isSessionCurrent()) {
        modal.close();
        return;
      }
      if (!state.uid) return toast('กรุณาเข้าสู่ระบบก่อน', 'err');
      if (guardPreviewWrite('การบันทึกงบประมาณรายเดือน')) return;
      const next = {};
      for (const [index, category] of EXPENSE_CATEGORIES.entries()) {
        const raw = $(`#ex-budget-${index}`, modal.el).value.trim();
        if (!raw) continue;
        const amount = Number(raw);
        if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) return toast(`กรุณาตรวจสอบงบของหมวด ${category}`, 'err');
        next[category] = Math.round(amount * 100) / 100;
      }

      const uid = state.uid;
      const epoch = getAuthEpoch();
      const ops = [];
      for (const category of EXPENSE_CATEGORIES) {
        const id = monthlyBudgetDocId(targetMonth, category);
        const existingMonthDocId = resolved.docIds[category] || null;
        if (next[category]) {
          const record = buildMonthlyBudgetPayload(targetMonth, category, next[category]);
          ops.push({ type: 'replace', collection: 'settings', record });
        } else if (existingMonthDocId) {
          ops.push({ type: 'delete', collection: 'settings', id });
        }
      }

      const btn = $('#ex-budget-save', modal.el);
      if (btn) btn.disabled = true;
      try {
        if (ops.length) {
          await recordRepository.mutateMany(uid, ops);
        }
        if (!isAuthEpochCurrent(epoch, uid)) return;
        for (const op of ops) op.type === 'delete'
          ? removeExpenseSetting(op.id)
          : updateExpenseSetting(op.record.id, op.record);
        modal.close();
        renderExpense();
        toast('บันทึกงบรายเดือนแล้ว');
      } catch (err) {
        if (btn?.isConnected) btn.disabled = false;
        if (!isSessionTransitionError(err)) {
          toast(`บันทึกงบไม่สำเร็จ: ${explainExpenseWriteError(err)}`, 'err');
        }
      }
    });
  });
}

function openSingleBudgetModal({ month, category = '', amount = '', isEdit = false } = {}) {
  const resolved = resolveMonthBudgets(state.expenseSettings || [], month, EXPENSE_CATEGORIES);
  const existingCats = resolved.isMonthSpecific ? Object.keys(resolved.categories) : [];
  const availableCats = isEdit ? [category] : EXPENSE_CATEGORIES;
  const catOptions = availableCats.map(c =>
    `<option value="${esc(c)}"${c === category ? ' selected' : ''}>${CAT_ICONS[c] || '💸'} ${esc(c)}${!isEdit && existingCats.includes(c) ? ' (มีงบแล้ว)' : ''}</option>`
  ).join('');
  const modal = openModal(`
    <div class="flex justify-between items-center mb-3">
      <h3 class="font-bold text-lg">${isEdit ? `แก้ไขงบหมวด ${esc(category)}` : 'เพิ่มงบประมาณหมวดหมู่'}</h3>
      <button data-close type="button" class="tm-modal-close shrink-0" aria-label="ปิด">${iconSvg('close', { size: 18 })}</button>
    </div>
    <p class="text-xs text-slate-500 mb-3">เดือน: <b>${esc(formatMonthLabelTh(month, { long: true }))}</b></p>
    <div id="bp-modal-err" class="tx-form-alert hidden mb-3" role="alert"></div>
    <div class="space-y-3">
      <div>
        <label class="lbl" for="bp-cat-select">หมวดหมู่รายจ่าย *</label>
        <select id="bp-cat-select" class="input"${isEdit ? ' disabled' : ''}>${catOptions}</select>
      </div>
      <div>
        <label class="lbl" for="bp-cat-amount">วงเงินงบประมาณ (บาท) *</label>
        <input id="bp-cat-amount" type="number" step="0.01" min="0" max="100000000" inputmode="decimal" class="input font-semibold" value="${esc(amount)}" placeholder="เช่น 5000">
      </div>
    </div>
    <div class="flex justify-end gap-2 mt-4">
      <button data-close type="button" class="btn btn-ghost">ยกเลิก</button>
      <button id="bp-cat-save" type="button" class="btn btn-primary">${iconSvg('save', { size: 15 })} บันทึกงบ</button>
    </div>`);

  $('#bp-cat-save', modal.el).addEventListener('click', () => {
    void expenseSubmitLock.run(`bp-save:${month}`, async () => {
      if (!modal.isSessionCurrent()) { modal.close(); return; }
      if (!state.uid) return toast('กรุณาเข้าสู่ระบบก่อน', 'err');
      if (guardPreviewWrite('การบันทึกงบประมาณรายเดือน')) return;
      const chosenCat = isEdit ? category : $('#bp-cat-select', modal.el).value;
      const rawAmt = $('#bp-cat-amount', modal.el).value;
      const check = validateBudgetInput({
        month,
        category: chosenCat,
        amount: rawAmt,
        allowedCategories: EXPENSE_CATEGORIES,
        existingCategories: existingCats,
        isEdit
      });
      const errBox = $('#bp-modal-err', modal.el);
      if (!check.valid) {
        if (errBox) {
          errBox.textContent = Object.values(check.errors)[0];
          errBox.classList.remove('hidden');
        }
        return;
      }
      if (errBox) errBox.classList.add('hidden');
      const record = buildMonthlyBudgetPayload(check.data.month, check.data.category, check.data.amount);
      const btn = $('#bp-cat-save', modal.el);
      if (btn) btn.disabled = true;
      try {
        await recordRepository.replace(modal.uid, 'settings', record);
        if (!isAuthEpochCurrent(modal.epoch, modal.uid)) return;
        updateExpenseSetting(record.id, record);
        modal.close();
        renderExpense();
        toast(`${isEdit ? 'แก้ไข' : 'เพิ่ม'}งบหมวด “${check.data.category}” แล้ว`);
      } catch (err) {
        if (btn?.isConnected) btn.disabled = false;
        if (!isSessionTransitionError(err)) toast(`บันทึกงบไม่สำเร็จ: ${explainExpenseWriteError(err)}`, 'err');
      }
    });
  });
}

function openOverallBudgetModal({ month, currentAmount = null } = {}) {
  const modal = openModal(`
    <div class="flex justify-between items-center mb-3">
      <h3 class="font-bold text-lg">${currentAmount !== null ? 'แก้ไขงบรวมทั้งเดือน' : 'ตั้งงบรวมทั้งเดือน'}</h3>
      <button data-close type="button" class="tm-modal-close shrink-0" aria-label="ปิด">${iconSvg('close', { size: 18 })}</button>
    </div>
    <p class="text-xs text-slate-500 mb-3">งบรวมใช้เทียบกับรายจ่ายจริงทั้งหมดของเดือน <b>${esc(formatMonthLabelTh(month, { long: true }))}</b> (ไม่นับรายการโอนเงิน)</p>
    <div id="bp-overall-err" class="tx-form-alert hidden mb-3" role="alert"></div>
    <div>
      <label class="lbl" for="bp-overall-amount">งบประมาณรวมทั้งเดือน (บาท) *</label>
      <input id="bp-overall-amount" type="number" step="0.01" min="0" max="100000000" inputmode="decimal" class="input font-semibold" value="${currentAmount ?? ''}" placeholder="เช่น 20000">
    </div>
    <div class="flex justify-end gap-2 mt-4">
      <button data-close type="button" class="btn btn-ghost">ยกเลิก</button>
      <button id="bp-overall-save" type="button" class="btn btn-primary">${iconSvg('save', { size: 15 })} บันทึกงบรวม</button>
    </div>`);

  $('#bp-overall-save', modal.el).addEventListener('click', () => {
    void expenseSubmitLock.run(`bp-overall:${month}`, async () => {
      if (!modal.isSessionCurrent()) { modal.close(); return; }
      if (!state.uid) return toast('กรุณาเข้าสู่ระบบก่อน', 'err');
      if (guardPreviewWrite('การบันทึกงบรวมรายเดือน')) return;
      const check = validateBudgetInput({
        month,
        category: OVERALL_BUDGET_KEY,
        amount: $('#bp-overall-amount', modal.el).value,
        isEdit: true
      });
      const errBox = $('#bp-overall-err', modal.el);
      if (!check.valid) {
        if (errBox) {
          errBox.textContent = Object.values(check.errors)[0];
          errBox.classList.remove('hidden');
        }
        return;
      }
      const record = buildMonthlyBudgetPayload(month, OVERALL_BUDGET_KEY, check.data.amount);
      const btn = $('#bp-overall-save', modal.el);
      if (btn) btn.disabled = true;
      try {
        await recordRepository.replace(modal.uid, 'settings', record);
        if (!isAuthEpochCurrent(modal.epoch, modal.uid)) return;
        updateExpenseSetting(record.id, record);
        modal.close();
        renderExpense();
        toast('บันทึกงบรวมเดือนนี้แล้ว');
      } catch (err) {
        if (btn?.isConnected) btn.disabled = false;
        if (!isSessionTransitionError(err)) toast(`บันทึกงบรวมไม่สำเร็จ: ${explainExpenseWriteError(err)}`, 'err');
      }
    });
  });
}

async function handleDeleteCategoryBudget(month, category, isDefault) {
  if (guardPreviewWrite('การลบงบประมาณ')) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid || !isAuthEpochCurrent(epoch, uid)) return toast('กรุณาเข้าสู่ระบบก่อน', 'err');
  const note = isDefault
    ? `งบหมวด “${category}” เป็นงบตั้งต้นเดิม การลบจะลบค่าตั้งต้นนี้สำหรับทุกเดือนที่ยังไม่ได้ตั้งงบเฉพาะเดือน`
    : `ลบงบหมวด “${category}” ของเดือน ${formatMonthLabelTh(month, { long: true })} หรือไม่?`;
  const ok = await confirmDialog({
    title: 'ลบงบประมาณหมวดหมู่?',
    message: note,
    confirmText: 'ลบงบประมาณ',
    cancelText: 'ยกเลิก',
    danger: true
  });
  if (!ok || !isAuthEpochCurrent(epoch, uid)) return;
  const docId = isDefault
    ? expenseSettingDocId('expense_budget', category)
    : monthlyBudgetDocId(month, category);
  await expenseSubmitLock.run(`bp-del:${docId}`, async () => {
    try {
      await recordRepository.delete(uid, 'settings', docId);
      if (!isAuthEpochCurrent(epoch, uid)) return;
      removeExpenseSetting(docId);
      renderExpense();
      toast(`ลบงบหมวด “${category}” แล้ว`);
    } catch (err) {
      if (isAuthEpochCurrent(epoch, uid)) toast(`ลบงบไม่สำเร็จ: ${explainExpenseWriteError(err)}`, 'err');
    }
  });
}

async function handleDeleteOverallBudget(month) {
  if (guardPreviewWrite('การลบงบรวม')) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid || !isAuthEpochCurrent(epoch, uid)) return toast('กรุณาเข้าสู่ระบบก่อน', 'err');
  const ok = await confirmDialog({
    title: 'ลบงบรวมเดือนนี้?',
    message: `ลบงบรวมทั้งเดือนของ ${formatMonthLabelTh(month, { long: true })} หรือไม่? (งบแยกตามหมวดหมู่จะยังอยู่)`,
    confirmText: 'ลบงบรวม',
    cancelText: 'ยกเลิก',
    danger: true
  });
  if (!ok || !isAuthEpochCurrent(epoch, uid)) return;
  const docId = monthlyBudgetDocId(month, OVERALL_BUDGET_KEY);
  await expenseSubmitLock.run(`bp-del-overall:${month}`, async () => {
    try {
      await recordRepository.delete(uid, 'settings', docId);
      if (!isAuthEpochCurrent(epoch, uid)) return;
      removeExpenseSetting(docId);
      renderExpense();
      toast('ลบงบรวมเดือนนี้แล้ว');
    } catch (err) {
      if (isAuthEpochCurrent(epoch, uid)) toast(`ลบงบรวมไม่สำเร็จ: ${explainExpenseWriteError(err)}`, 'err');
    }
  });
}

async function handleCopyPreviousMonthBudget(targetMonth) {
  if (guardPreviewWrite('การคัดลอกงบประมาณ')) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid || !isAuthEpochCurrent(epoch, uid)) return toast('กรุณาเข้าสู่ระบบก่อน', 'err');
  const plan = buildCopyPreviousMonthBudgetOps(state.expenseSettings || [], targetMonth, EXPENSE_CATEGORIES);
  if (!plan.valid) return toast(plan.error, 'err');
  const existing = resolveMonthBudgets(state.expenseSettings || [], targetMonth, EXPENSE_CATEGORIES);
  const overwriteNote = existing.isMonthSpecific
    ? '\n\nหมายเหตุ: รายการหมวดที่ตรงกันในเดือนนี้จะถูกปรับทับด้วยงบจากเดือนก่อน'
    : '';
  const ok = await confirmDialog({
    title: 'คัดลอกงบจากเดือนก่อน?',
    message: `คัดลอกงบประมาณ ${plan.count} รายการจาก ${formatMonthLabelTh(plan.sourceMonth, { long: true })} มายัง ${formatMonthLabelTh(targetMonth, { long: true })} หรือไม่?${overwriteNote}`,
    confirmText: 'คัดลอกงบประมาณ',
    cancelText: 'ยกเลิก',
    danger: false
  });
  if (!ok || !isAuthEpochCurrent(epoch, uid)) return;
  await expenseSubmitLock.run(`bp-copy:${targetMonth}`, async () => {
    try {
      await recordRepository.mutateMany(uid, plan.ops);
      if (!isAuthEpochCurrent(epoch, uid)) return;
      for (const op of plan.ops) updateExpenseSetting(op.record.id, op.record);
      renderExpense();
      toast(`คัดลอกงบ ${plan.count} รายการจาก ${formatMonthLabelTh(plan.sourceMonth)} แล้ว`);
    } catch (err) {
      if (!isSessionTransitionError(err) && isAuthEpochCurrent(epoch, uid)) {
        toast(`คัดลอกงบไม่สำเร็จ: ${explainExpenseWriteError(err)}`, 'err');
      }
    }
  });
}

function openGoalModal(existingGoal = null) {
  const isEdit = Boolean(existingGoal);
  const modal = openModal(`
    <div class="flex justify-between items-center mb-3">
      <h3 class="font-bold text-lg">${isEdit ? 'แก้ไขเป้าหมายการออม' : 'สร้างเป้าหมายการออมใหม่'}</h3>
      <button data-close type="button" class="tm-modal-close shrink-0" aria-label="ปิด">${iconSvg('close', { size: 18 })}</button>
    </div>
    <p class="text-xs text-slate-500 mb-3">${isEdit ? 'การแก้ไขรายละเอียดจะไม่กระทบประวัติการออมเดิม' : 'ยอดออมบันทึกด้วยตนเอง แยกจากยอดเงินในบัญชีธนาคารจริง'}</p>
    <div id="gl-modal-err" class="tx-form-alert hidden mb-3" role="alert"></div>
    <div class="space-y-3">
      <div>
        <label class="lbl" for="gl-name">ชื่อเป้าหมาย *</label>
        <input id="gl-name" class="input" maxlength="80" value="${esc(existingGoal?.name || '')}" placeholder="เช่น เงินสำรองฉุกเฉิน, ทริปญี่ปุ่น">
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label class="lbl" for="gl-target">ยอดเป้าหมาย (บาท) *</label>
          <input id="gl-target" type="number" step="0.01" min="0" max="100000000" inputmode="decimal" class="input font-semibold" value="${existingGoal?.amount ?? ''}" placeholder="50000">
        </div>
        <div>
          <label class="lbl" for="gl-date">วันที่เป้าหมาย (ไม่บังคับ)</label>
          <input id="gl-date" type="date" class="input" value="${esc(existingGoal?.nextDate || '')}">
        </div>
      </div>
      ${!isEdit ? `
        <div>
          <label class="lbl" for="gl-initial">ยอดออมเริ่มต้น (บาท, ไม่บังคับ)</label>
          <input id="gl-initial" type="number" step="0.01" min="0" max="100000000" inputmode="decimal" class="input" placeholder="0">
        </div>` : ''}
      <div>
        <label class="lbl" for="gl-note">หมายเหตุ (ไม่บังคับ)</label>
        <input id="gl-note" class="input" maxlength="200" value="${esc(existingGoal?.note || '')}" placeholder="รายละเอียดเพิ่มเติม">
      </div>
    </div>
    <div class="flex justify-end gap-2 mt-4">
      <button data-close type="button" class="btn btn-ghost">ยกเลิก</button>
      <button id="gl-save" type="button" class="btn btn-primary">${iconSvg('save', { size: 15 })} ${isEdit ? 'บันทึกการแก้ไข' : 'สร้างเป้าหมาย'}</button>
    </div>`);

  $('#gl-save', modal.el).addEventListener('click', () => {
    void expenseSubmitLock.run(`goal-save:${existingGoal?.planId || 'new'}`, async () => {
      if (!modal.isSessionCurrent()) { modal.close(); return; }
      if (!state.uid) return toast('กรุณาเข้าสู่ระบบก่อน', 'err');
      if (guardPreviewWrite('การบันทึกเป้าหมายการออม')) return;
      const check = validateGoalInput({
        name: $('#gl-name', modal.el).value,
        targetAmount: $('#gl-target', modal.el).value,
        targetDate: $('#gl-date', modal.el).value,
        initialSaved: isEdit ? '' : $('#gl-initial', modal.el)?.value,
        note: $('#gl-note', modal.el).value,
        isEdit
      });
      const errBox = $('#gl-modal-err', modal.el);
      if (!check.valid) {
        if (errBox) {
          errBox.textContent = Object.values(check.errors)[0];
          errBox.classList.remove('hidden');
        }
        return;
      }
      const nowIso = new Date().toISOString();
      let payload;
      if (isEdit) {
        const latestGoal = extractSavingsGoals(state.expenseSettings || []).find(g => g.planId === existingGoal.planId) || existingGoal;
        payload = editGoalDetailsPreservingHistory(latestGoal, check.data, nowIso);
      } else {
        const initItems = check.data.initialSaved > 0
          ? [{
              id: `ge_init_${Date.now().toString(36)}`,
              type: 'initial',
              amount: check.data.initialSaved,
              date: localDateStr(),
              note: 'ยอดออมเริ่มต้น',
              createdAt: nowIso
            }]
          : [];
        payload = buildSavingsGoalPayload({
          name: check.data.name,
          targetAmount: check.data.targetAmount,
          targetDate: check.data.targetDate,
          note: check.data.note,
          items: initItems,
          createdAt: nowIso,
          updatedAt: nowIso
        });
      }
      const btn = $('#gl-save', modal.el);
      if (btn) btn.disabled = true;
      try {
        await recordRepository.replace(modal.uid, 'settings', payload);
        if (!isAuthEpochCurrent(modal.epoch, modal.uid)) return;
        updateExpenseSetting(payload.id, payload);
        modal.close();
        renderExpense();
        toast(isEdit ? 'อัปเดตเป้าหมายแล้ว' : 'สร้างเป้าหมายการออมแล้ว');
      } catch (err) {
        if (btn?.isConnected) btn.disabled = false;
        if (!isSessionTransitionError(err)) toast(`บันทึกเป้าหมายไม่สำเร็จ: ${explainExpenseWriteError(err)}`, 'err');
      }
    });
  });
}

function openGoalEntryModal(goal, defaultType = 'contribution') {
  const progress = computeGoalProgress(goal);
  const modal = openModal(`
    <div class="flex justify-between items-center mb-3">
      <h3 class="font-bold text-lg">บันทึกรายการเป้าหมาย “${esc(goal.name)}”</h3>
      <button data-close type="button" class="tm-modal-close shrink-0" aria-label="ปิด">${iconSvg('close', { size: 18 })}</button>
    </div>
    <p class="text-xs text-slate-500 mb-3">ยอดที่บันทึกไว้ปัจจุบัน: <b class="text-brand-dark">฿${formatMoneyTh(progress.savedAmount)}</b> / ฿${formatMoneyTh(progress.targetAmount)}</p>
    <div id="gl-entry-err" class="tx-form-alert hidden mb-3" role="alert"></div>
    <div class="space-y-3">
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label class="lbl" for="gl-entry-type">ประเภทรายการ</label>
          <select id="gl-entry-type" class="input">
            <option value="contribution"${defaultType === 'contribution' ? ' selected' : ''}>ออมเพิ่ม (+)</option>
            <option value="withdrawal"${defaultType === 'withdrawal' ? ' selected' : ''}>ถอนออก (−)</option>
            <option value="correction_in">ปรับเพิ่มยอด (+)</option>
            <option value="correction_out">ปรับลดยอด (−)</option>
          </select>
        </div>
        <div>
          <label class="lbl" for="gl-entry-amount">จำนวนเงิน (บาท) *</label>
          <input id="gl-entry-amount" type="number" step="0.01" min="0" max="100000000" inputmode="decimal" class="input font-semibold" placeholder="0.00">
        </div>
      </div>
      <div>
        <label class="lbl" for="gl-entry-date">วันที่ *</label>
        <input id="gl-entry-date" type="date" class="input" value="${esc(localDateStr())}">
      </div>
      <div>
        <label class="lbl" for="gl-entry-note">หมายเหตุ (ไม่บังคับ)</label>
        <input id="gl-entry-note" class="input" maxlength="200" placeholder="เช่น โอนเข้าบัญชีออม, ปรับยอดให้ตรง">
      </div>
    </div>
    <div class="flex justify-end gap-2 mt-4">
      <button data-close type="button" class="btn btn-ghost">ยกเลิก</button>
      <button id="gl-entry-save" type="button" class="btn btn-primary">${iconSvg('check', { size: 15 })} บันทึกรายการ</button>
    </div>`);

  $('#gl-entry-save', modal.el).addEventListener('click', () => {
    void expenseSubmitLock.run(`goal-entry:${goal.planId}`, async () => {
      if (!modal.isSessionCurrent()) { modal.close(); return; }
      if (!state.uid) return toast('กรุณาเข้าสู่ระบบก่อน', 'err');
      if (guardPreviewWrite('การบันทึกยอดออมเป้าหมาย')) return;
      const latestGoal = extractSavingsGoals(state.expenseSettings || []).find(g => g.planId === goal.planId) || goal;
      const latestProgress = computeGoalProgress(latestGoal);
      const check = validateGoalEntryInput({
        type: $('#gl-entry-type', modal.el).value,
        amount: $('#gl-entry-amount', modal.el).value,
        date: $('#gl-entry-date', modal.el).value,
        note: $('#gl-entry-note', modal.el).value,
        currentSaved: latestProgress.savedAmount
      });
      const errBox = $('#gl-entry-err', modal.el);
      if (!check.valid) {
        if (errBox) {
          errBox.textContent = Object.values(check.errors)[0];
          errBox.classList.remove('hidden');
        }
        return;
      }
      const nextPayload = appendGoalEntry(latestGoal, check.data);
      const btn = $('#gl-entry-save', modal.el);
      if (btn) btn.disabled = true;
      try {
        await recordRepository.replace(modal.uid, 'settings', nextPayload);
        if (!isAuthEpochCurrent(modal.epoch, modal.uid)) return;
        updateExpenseSetting(nextPayload.id, nextPayload);
        modal.close();
        renderExpense();
        toast(`บันทึก${GOAL_ENTRY_TYPES[check.data.type]?.label || 'รายการ'} ฿${formatMoneyTh(check.data.amount)} แล้ว`);
      } catch (err) {
        if (btn?.isConnected) btn.disabled = false;
        if (!isSessionTransitionError(err)) toast(`บันทึกไม่สำเร็จ: ${explainExpenseWriteError(err)}`, 'err');
      }
    });
  });
}

function openGoalHistoryModal(goal) {
  const progress = computeGoalProgress(goal);
  const modal = openModal(`
    <div class="flex justify-between items-center mb-2">
      <h3 class="font-bold text-lg">ประวัติการออม: ${esc(progress.name)}</h3>
      <button data-close type="button" class="tm-modal-close shrink-0" aria-label="ปิด">${iconSvg('close', { size: 18 })}</button>
    </div>
    <p class="text-xs text-slate-500 mb-3 tabular-nums">บันทึกออมสะสมสุทธิ <b class="text-brand-dark">฿${formatMoneyTh(progress.savedAmount)}</b> (เพิ่มรวม ฿${formatMoneyTh(progress.totalAdded)} · ถอน/ปรับลด ฿${formatMoneyTh(progress.totalWithdrawn)})</p>
    <div id="gl-history-list" class="space-y-2 max-h-[50vh] overflow-y-auto pr-1">${renderGoalHistoryRowsHtml(progress)}</div>
    <div class="flex justify-end gap-2 mt-4">
      <button data-close type="button" class="btn btn-soft">ปิด</button>
    </div>`, { wide: true });

  modal.el.addEventListener('click', async e => {
    const delBtn = e.target.closest('[data-gl-entry-del]');
    if (!delBtn) return;
    if (!modal.isSessionCurrent()) { modal.close(); return; }
    if (guardPreviewWrite('การลบประวัติการออม')) return;
    const entryId = delBtn.dataset.glEntryDel;
    const ok = await confirmDialog({
      title: 'ลบรายการประวัติการออม?',
      message: 'ต้องการลบรายการนี้ออกจากประวัติเป้าหมายหรือไม่? ยอดออมสะสมจะถูกคำนวณใหม่ทันที',
      confirmText: 'ลบรายการ',
      cancelText: 'ยกเลิก',
      danger: true
    });
    if (!ok || !modal.isSessionCurrent()) return;
    await expenseSubmitLock.run(`goal-entry-del:${entryId}`, async () => {
      const latestGoal = extractSavingsGoals(state.expenseSettings || []).find(g => g.planId === goal.planId);
      if (!latestGoal) return;
      const nextPayload = removeGoalEntry(latestGoal, entryId);
      try {
        await recordRepository.replace(modal.uid, 'settings', nextPayload);
        if (!isAuthEpochCurrent(modal.epoch, modal.uid)) return;
        updateExpenseSetting(nextPayload.id, nextPayload);
        const refreshed = computeGoalProgress(nextPayload);
        const listBox = $('#gl-history-list', modal.el);
        if (listBox) listBox.innerHTML = renderGoalHistoryRowsHtml(refreshed);
        renderExpense();
        toast('ลบรายการออกจากประวัติแล้ว');
      } catch (err) {
        if (!isSessionTransitionError(err)) toast(`ลบไม่สำเร็จ: ${explainExpenseWriteError(err)}`, 'err');
      }
    });
  });
}

async function handleToggleArchiveGoal(goal) {
  if (guardPreviewWrite('การเปลี่ยนสถานะเป้าหมาย')) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid || !isAuthEpochCurrent(epoch, uid)) return toast('กรุณาเข้าสู่ระบบก่อน', 'err');
  const nextStatus = goal.status === 'archived' ? 'active' : 'archived';
  const payload = editGoalDetailsPreservingHistory(goal, { status: nextStatus });
  await expenseSubmitLock.run(`goal-archive:${goal.planId}`, async () => {
    try {
      await recordRepository.replace(uid, 'settings', payload);
      if (!isAuthEpochCurrent(epoch, uid)) return;
      updateExpenseSetting(payload.id, payload);
      renderExpense();
      toast(nextStatus === 'archived' ? 'เก็บถาวรเป้าหมายแล้ว' : 'กู้คืนเป้าหมายกลับมาใช้งานแล้ว');
    } catch (err) {
      if (isAuthEpochCurrent(epoch, uid)) toast(`อัปเดตสถานะไม่สำเร็จ: ${explainExpenseWriteError(err)}`, 'err');
    }
  });
}

async function handleDeleteGoal(goal) {
  if (guardPreviewWrite('การลบเป้าหมายการออม')) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid || !isAuthEpochCurrent(epoch, uid)) return toast('กรุณาเข้าสู่ระบบก่อน', 'err');
  const ok = await confirmDialog({
    title: 'ลบเป้าหมายการออม?',
    message: `ลบเป้าหมาย “${goal.name}” พร้อมประวัติการออม ${goal.items?.length || 0} รายการหรือไม่? การลบไม่สามารถย้อนกลับได้ (หากต้องการเก็บประวัติไว้ ให้เลือก “เก็บถาวร”)`,
    confirmText: 'ลบเป้าหมาย',
    cancelText: 'ยกเลิก',
    danger: true
  });
  if (!ok || !isAuthEpochCurrent(epoch, uid)) return;
  await expenseSubmitLock.run(`goal-del:${goal.planId}`, async () => {
    try {
      await recordRepository.delete(uid, 'settings', goal.id);
      if (!isAuthEpochCurrent(epoch, uid)) return;
      removeExpenseSetting(goal.id);
      renderExpense();
      toast(`ลบเป้าหมาย “${goal.name}” แล้ว`);
    } catch (err) {
      if (isAuthEpochCurrent(epoch, uid)) toast(`ลบเป้าหมายไม่สำเร็จ: ${explainExpenseWriteError(err)}`, 'err');
    }
  });
}

function isValidExpenseDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return false;
  const [year, month, day] = date.split('-').map(Number);
  const parsed = new Date(`${date}T00:00:00Z`);
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}

function openRecurringEditor(plan = null, { isEdit = Boolean(plan?.planId) } = {}) {
  const planId = (isEdit && plan?.planId) || `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const categoryOptions = EXPENSE_CATEGORIES.map(category =>
    `<option value="${esc(category)}"${category === plan?.category ? ' selected' : ''}>${esc(category)}</option>`
  ).join('');
  const modal = openModal(`
    <div class="flex justify-between items-center mb-3"><h3 class="font-bold text-lg">${isEdit ? 'แก้ไขรายการประจำ' : 'เพิ่มรายการประจำ'}</h3><button data-close type="button" class="tm-modal-close shrink-0" aria-label="ปิด">${iconSvg('close', { size: 18 })}</button></div>
    <div class="space-y-3">
      <div><label class="lbl" for="ex-recurring-merchant">ร้านค้า / รายการ *</label><input id="ex-recurring-merchant" class="input" maxlength="120" value="${esc(plan?.merchant || '')}" placeholder="เช่น ค่าเช่าบ้าน"></div>
      <div class="grid grid-cols-2 gap-2"><div><label class="lbl" for="ex-recurring-amount">จำนวนเงิน (บาท) *</label><input id="ex-recurring-amount" type="number" min="0" max="100000000" step="0.01" class="input" value="${plan?.amount ?? ''}"></div>
      <div><label class="lbl" for="ex-recurring-category">หมวดหมู่</label><select id="ex-recurring-category" class="input">${categoryOptions}</select></div></div>
      <div class="grid grid-cols-2 gap-2"><div><label class="lbl" for="ex-recurring-frequency">รอบ</label><select id="ex-recurring-frequency" class="input"><option value="monthly"${plan?.frequency !== 'yearly' ? ' selected' : ''}>รายเดือน</option><option value="yearly"${plan?.frequency === 'yearly' ? ' selected' : ''}>รายปี</option></select></div>
      <div><label class="lbl" for="ex-recurring-date">วันครบกำหนดถัดไป</label><input id="ex-recurring-date" type="date" class="input" value="${esc(plan?.nextDate || localDateStr())}"></div></div>
      <div><label class="lbl" for="ex-recurring-note">หมายเหตุ (ไม่บังคับ)</label><input id="ex-recurring-note" maxlength="200" class="input" value="${esc(plan?.note || '')}"></div>
    </div>
    <div class="flex justify-end gap-2 mt-4"><button data-close type="button" class="btn btn-ghost">${iconSvg('close', { size: 15 })} ยกเลิก</button><button id="ex-recurring-save" type="button" class="btn btn-primary">${iconSvg('save', { size: 15 })} บันทึกรายการ</button></div>`);

  $('#ex-recurring-save', modal.el).addEventListener('click', async () => {
    if (!modal.isSessionCurrent()) {
      modal.close();
      return;
    }
    if (!state.uid) return toast('กรุณาเข้าสู่ระบบก่อน', 'err');
    if (guardPreviewWrite('การบันทึกรายการประจำ')) return;
    const merchant = $('#ex-recurring-merchant', modal.el).value.trim();
    const amount = Number($('#ex-recurring-amount', modal.el).value);
    const category = $('#ex-recurring-category', modal.el).value;
    const frequency = $('#ex-recurring-frequency', modal.el).value;
    const nextDate = $('#ex-recurring-date', modal.el).value;
    if (!merchant) return toast('กรุณากรอกชื่อร้านค้าหรือรายการ', 'err');
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) return toast('กรุณากรอกจำนวนเงินให้ถูกต้อง', 'err');
    if (!EXPENSE_CATEGORIES.includes(category) || !['monthly', 'yearly'].includes(frequency) || !isValidExpenseDate(nextDate)) {
      return toast('กรุณาตรวจสอบหมวดหมู่ รอบ และวันที่ครบกำหนด', 'err');
    }
    const dayOfMonth = plan?.nextDate === nextDate && Number.isInteger(plan.dayOfMonth)
      ? plan.dayOfMonth
      : Number(nextDate.slice(-2));
    const data = buildExpenseRecurringPayload({
      planId,
      merchant,
      amount,
      category,
      frequency,
      nextDate,
      dayOfMonth,
      lastConfirmedDate: isEdit ? plan?.lastConfirmedDate : null,
      note: $('#ex-recurring-note', modal.el).value,
      createdAt: (isEdit && plan?.createdAt) || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
    const id = expenseSettingDocId('expense_recurring', planId);
    const saveBtn = $('#ex-recurring-save', modal.el);
    await expenseSubmitLock.run(`recurring-edit:${planId}`, async () => {
      if (saveBtn) saveBtn.disabled = true;
      try {
        await recordRepository.replace(modal.uid, 'settings', { ...data, id, schemaVersion: '1.0' });
        if (!isAuthEpochCurrent(modal.epoch, modal.uid)) return;
        updateExpenseSetting(id, data);
        modal.close();
        renderExpense();
        toast(isEdit ? 'อัปเดตรายการประจำแล้ว' : 'เพิ่มรายการประจำแล้ว');
      } catch (err) {
        if (isAuthEpochCurrent(modal.epoch, modal.uid)) {
          toast(`บันทึกประจำไม่สำเร็จ: ${explainExpenseWriteError(err)}`, 'err');
        }
      } finally {
        if (modal.el?.isConnected && saveBtn?.isConnected) saveBtn.disabled = false;
      }
    });
  });
}

async function deleteRecurringPlan(plan, { uid = state.uid, epoch = getAuthEpoch() } = {}) {
  if (guardPreviewWrite('การลบรายการประจำ')) return;
  if (!uid || !isAuthEpochCurrent(epoch, uid)) return toast('กรุณาเข้าสู่ระบบก่อน', 'err');
  const id = expenseSettingDocId('expense_recurring', plan.planId);
  await expenseSubmitLock.run(`recurring-del:${plan.planId}`, async () => {
    try {
      await recordRepository.delete(uid, 'settings', id);
      if (!isAuthEpochCurrent(epoch, uid)) return;
      removeExpenseSetting(id);
      renderExpense();
      toast('ลบรายการประจำแล้ว');
    } catch (err) {
      if (isAuthEpochCurrent(epoch, uid)) {
        toast(`ลบรายการประจำไม่สำเร็จ: ${explainExpenseWriteError(err)}`, 'err');
      }
    }
  });
}

function recordRecurringExpense(plan, { uid = state.uid, epoch = getAuthEpoch() } = {}) {
  return expenseSubmitLock.run(`recurring:${plan?.planId || ''}`, async () => {
    if (guardPreviewWrite('การบันทึกรายจ่ายประจำ')) return;
    if (!uid || !isAuthEpochCurrent(epoch, uid)) return toast('กรุณาเข้าสู่ระบบก่อน', 'err');
    const today = localDateStr();
    if (plan.nextDate > today) return toast('รายการนี้ยังไม่ถึงกำหนด', 'err');
    let nextDate = advanceRecurringDate(plan.nextDate, plan.frequency, plan.dayOfMonth);
    let advances = 0;
    while (nextDate && nextDate <= today && advances < 1200) {
      nextDate = advanceRecurringDate(nextDate, plan.frequency, plan.dayOfMonth);
      advances++;
    }
    if (!nextDate || nextDate <= today) return toast('วันที่หรือรอบของรายการประจำไม่ถูกต้อง', 'err');
    const settingId = expenseSettingDocId('expense_recurring', plan.planId);
    const recordId = expenseSettingDocId('expense_recurring', `${plan.planId}_${plan.nextDate}`).replace('expense_recurring_', 'exr_');
    const record = {
      id: recordId, type: 'expense', amount: plan.amount, category: plan.category,
      date: plan.nextDate, merchant: plan.merchant, note: plan.note || '',
      source: 'recurring', createdAt: new Date().toISOString()
    };
    const updatedPlan = { ...plan, nextDate, lastConfirmedDate: today, updatedAt: new Date().toISOString() };
    const updatedPlanData = {
      kind: 'expense_recurring', planId: updatedPlan.planId, merchant: updatedPlan.merchant,
      amount: updatedPlan.amount, category: updatedPlan.category, frequency: updatedPlan.frequency,
      nextDate: updatedPlan.nextDate, dayOfMonth: updatedPlan.dayOfMonth, note: updatedPlan.note || '',
      lastConfirmedDate: today,
      createdAt: updatedPlan.createdAt, updatedAt: updatedPlan.updatedAt
    };
    try {
      await recordRepository.mutateMany(uid, [
        { type: 'create', collection: 'expense_records', record: { ...buildExpensePayload(record), id: recordId, schemaVersion: '1.0' } },
        settingMutation(settingId, updatedPlanData)
      ]);
      if (!isAuthEpochCurrent(epoch, uid)) return;
      updateExpenseSetting(settingId, updatedPlanData);
      renderExpense();
      toast(`ยืนยันและบันทึกรายจ่าย ${plan.merchant} แล้ว`);
    } catch (err) {
      if (!isSessionTransitionError(err) && isAuthEpochCurrent(epoch, uid)) {
        toast(`บันทึกรายจ่ายประจำไม่สำเร็จ: ${explainExpenseWriteError(err)}`, 'err');
      }
    }
  });
}

function getCurrentHistoryFilters(curMonth) {
  return {
    search: ($r('#ex-search')?.value || '').trim(),
    type: $r('#ex-filter-type')?.value || 'all',
    category: $r('#ex-filter-cat')?.value || '',
    account: historyAccountFilter || $r('#ex-filter-account')?.value || '',
    selectedMonth: curMonth,
    dateStart: historyDateStart || $r('#ex-filter-start')?.value || '',
    dateEnd: historyDateEnd || $r('#ex-filter-end')?.value || '',
    drill: historyRangeFilter
  };
}

function getFilteredMonthItems(curMonth) {
  const result = filterTransactions(state.expenses || [], getCurrentHistoryFilters(curMonth));
  return result.valid ? result.items : [];
}

function exportMonthCsv() {
  const curMonth = $r('#ex-month')?.value || selectedMonth;
  const rows = getFilteredMonthItems(curMonth);
  if (!rows.length) return toast('ไม่มีรายการในเดือน/ตัวกรองนี้สำหรับส่งออก', 'err');
  const csvRows = buildExpenseMonthCsvRows(rows);
  downloadFile(`trackme-expenses-${curMonth}.csv`, toCsv(csvRows), 'text/csv');
  toast(`ส่งออก CSV ${rows.length} รายการแล้ว`);
}

export function renderExpense() {
  if (!root?.isConnected) return;

  syncExpenseSettings();
  renderFrequentExpenseChips();
  applyManualCategorySuggestion();
  const curMonth = $r('#ex-month')?.value || selectedMonth;
  const formatMonthLabel = ym => {
    if (!/^\d{4}-\d{2}$/.test(ym || '')) return ym || '';
    const [yy, mm] = ym.split('-').map(Number);
    return new Date(yy, mm - 1, 1).toLocaleDateString('th-TH', { month: 'short', year: '2-digit' });
  };
  const monthLabel = formatMonthLabel(curMonth);
  root.querySelectorAll('[data-ex-month-badge]').forEach(el => { el.textContent = monthLabel ? `เดือน ${monthLabel}` : ''; });
  const dateHintEl = $r('#ex-date-month-hint');
  const formDate = $r('#ex-date')?.value || '';
  if (dateHintEl) {
    const formMonth = formDate.slice(0, 7);
    const mismatch = /^\d{4}-\d{2}$/.test(formMonth) && formMonth !== curMonth;
    dateHintEl.classList.toggle('hidden', !mismatch);
    dateHintEl.textContent = mismatch
      ? `รายการนี้จะบันทึกเข้าเดือน ${formatMonthLabel(formMonth)} และสลับตัวกรองด้านบนตามให้อัตโนมัติ`
      : '';
  }
  const today = localDateStr();
  const expensesLoaded = Boolean(state.loaded?.expenses || isPreviewMode() || (state.expenses?.length || 0) > 0);
  const syncErr = syncState?.error || null;
  const isDashboardLoading = Boolean(state.uid && !expensesLoaded && !syncErr);
  const dashData = buildFinanceDashboardData(state.expenses || [], {
    periodKey: dashboardPeriod,
    today,
    selectedMonth: curMonth,
    customStart: dashboardCustomStart,
    customEnd: dashboardCustomEnd,
    recentLimit: 6
  });
  const budgetMonth = dashData.valid ? dashData.period.budgetMonth : curMonth;
  const budgetMonthLabel = formatMonthLabel(budgetMonth);
  root.querySelectorAll('[data-ex-budget-month-badge]').forEach(el => { el.textContent = budgetMonthLabel ? `เดือน ${budgetMonthLabel}` : ''; });

  const budgetTrackerForDash = calculateMonthlyBudgetTracker(state.expenses || [], state.expenseSettings || [], budgetMonth, EXPENSE_CATEGORIES);
  const goalsSummary = summarizeGoals(state.expenseSettings || [], { today });
  const resolvedReportPeriod = resolveReportPeriod(reportPeriod, {
    today,
    selectedMonth: curMonth,
    customStart: reportCustomStart,
    customEnd: reportCustomEnd
  });
  const reportBudgetMonth = resolvedReportPeriod.valid && /^\d{4}-\d{2}/.test(resolvedReportPeriod.end || '')
    ? resolvedReportPeriod.end.slice(0, 7)
    : (/^\d{4}-\d{2}$/.test(curMonth) ? curMonth : today.slice(0, 7));
  const reportBudgetTracker = calculateMonthlyBudgetTracker(state.expenses || [], state.expenseSettings || [], reportBudgetMonth, EXPENSE_CATEGORIES);
  const reportBudgetHistory = buildMonthlyBudgetHistory(state.expenses || [], state.expenseSettings || [], reportBudgetMonth, 6, EXPENSE_CATEGORIES);

  const finIntelContext = buildFinancialContext({
    records: state.expenses || [],
    settings: state.expenseSettings || [],
    month: budgetMonth,
    today,
    allowedCategories: EXPENSE_CATEGORIES
  });
  const finIntelligence = analyzeFinancialIntelligence(finIntelContext);

  const bpIntelContext = budgetPlannerMonth === budgetMonth
    ? finIntelContext
    : buildFinancialContext({
        records: state.expenses || [],
        settings: state.expenseSettings || [],
        month: budgetPlannerMonth,
        today,
        allowedCategories: EXPENSE_CATEGORIES
      });
  const bpIntelligence = budgetPlannerMonth === budgetMonth
    ? finIntelligence
    : analyzeFinancialIntelligence(bpIntelContext);

  const dashHost = $r('#ex-finance-dashboard');
  if (dashHost) {
    dashHost.innerHTML = buildFinanceDashboardHtml({
      records: state.expenses || [],
      periodKey: dashboardPeriod,
      chartMode: dashboardChartMode,
      today,
      selectedMonth: curMonth,
      customStart: dashboardCustomStart,
      customEnd: dashboardCustomEnd,
      isLoading: isDashboardLoading,
      syncError: syncErr,
      budgetTracker: budgetTrackerForDash,
      goalsSummary,
      intelligence: finIntelligence
    });
    hydrateFinanceDashboard(dashHost, { summary: dashData.valid ? dashData.summary : null });
  }

  const repHost = $r('#ex-finance-reports');
  if (repHost) {
    repHost.innerHTML = buildFinanceReportsHtml({
      records: state.expenses || [],
      periodKey: reportPeriod,
      chartMode: reportChartMode,
      categoryMode: reportCategoryMode,
      today,
      selectedMonth: curMonth,
      customStart: reportCustomStart,
      customEnd: reportCustomEnd,
      isLoading: isDashboardLoading,
      syncError: syncErr,
      budgetReport: {
        tracker: reportBudgetTracker,
        monthlyHistory: reportBudgetHistory
      },
      intelligence: reportBudgetMonth === budgetMonth
        ? finIntelligence
        : analyzeFinancialIntelligence(buildFinancialContext({
            records: state.expenses || [],
            settings: state.expenseSettings || [],
            month: reportBudgetMonth,
            today,
            allowedCategories: EXPENSE_CATEGORIES
          }))
    });
    hydrateFinanceReports(repHost);
  }

  const bpHost = $r('#ex-budget-planner');
  if (bpHost) {
    const bpTracker = calculateMonthlyBudgetTracker(state.expenses || [], state.expenseSettings || [], budgetPlannerMonth, EXPENSE_CATEGORIES);
    bpHost.innerHTML = buildBudgetPlannerHtml({
      subTab: budgetPlannerSubTab,
      budgetMonth: budgetPlannerMonth,
      tracker: bpTracker,
      goalsSummary,
      goalFilter,
      isLoading: isDashboardLoading,
      syncError: syncErr,
      hasCachedData: Boolean((state.expenses?.length || 0) > 0 || (state.expenseSettings?.length || 0) > 0),
      intelligence: bpIntelligence
    });
  }

  renderExpenseBudgets(budgetMonth);
  analyzedRecurringCandidates = detectRecurringExpenses(state.expenses || [], recurringExpenses);
  const monthlyEstimate = estimateMonthlyRecurringTotal(recurringExpenses, analyzedRecurringCandidates);

  const estimateBanner = (recurringExpenses.length || analyzedRecurringCandidates.length)
    ? `<div class="rounded-xl bg-lav-soft/60 border border-brand/20 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
        <span class="font-semibold text-slate-700 inline-flex items-center gap-1.5">${iconSvg('pin', { size: 14, className: 'text-brand shrink-0' })}<span>ประมาณการรายจ่ายซ้ำต่อเดือน: <b class="text-brand-dark text-sm">${fmtMoney(monthlyEstimate.totalMonthly)} ฿/เดือน</b></span></span>
        <span class="text-slate-500">ตั้งไว้ ${fmtMoney(monthlyEstimate.plannedMonthly)} ฿${monthlyEstimate.detectedMonthly ? ` · วิเคราะห์เพิ่ม ~${fmtMoney(monthlyEstimate.detectedMonthly)} ฿` : ''}</span>
      </div>`
    : '';

  const plannedRowsHtml = recurringExpenses.map(plan => {
      const due = plan.nextDate <= today;
      return `<article class="tm-swipe-row ${due ? 'is-amber' : 'is-soft'} tabular-nums">
        <div class="tm-swipe-actions">
          <button type="button" data-recurring-edit="${esc(plan.planId)}" class="tm-swipe-action-btn is-edit" aria-label="แก้ไข ${esc(plan.merchant)}">${iconSvg('edit-square', { size: 15 })}<span>แก้ไข</span></button>
          <button type="button" data-recurring-delete="${esc(plan.planId)}" class="tm-swipe-action-btn is-del" aria-label="ลบ ${esc(plan.merchant)}">${iconSvg('trash', { size: 15 })}<span>ลบ</span></button>
        </div>
        <div class="tm-swipe-card tm-swipe-card--stack !p-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="min-w-0 flex-1"><b class="text-sm text-slate-800">${esc(plan.merchant)}</b>
              <p class="text-xs text-slate-500">${esc(plan.category)} · ${fmtMoney(plan.amount)} ฿ · ${plan.frequency === 'yearly' ? 'รายปี' : 'รายเดือน'} · ครบกำหนด ${esc(fmtDate(plan.nextDate))}${plan.lastConfirmedDate ? ` · ยืนยันล่าสุด ${esc(fmtDate(plan.lastConfirmedDate))}` : ''}</p>
              ${due ? '<p class="text-xs font-semibold text-amber-800">ถึงกำหนด — รอการยืนยัน</p>' : ''}
            </div>
            <div class="flex flex-wrap items-center gap-2 shrink-0">
              ${due ? `<button type="button" data-recurring-record="${esc(plan.planId)}" class="btn btn-primary !px-3 text-xs min-h-[44px]">${iconSvg('check', { size: 14 })} บันทึกรายจ่าย</button>` : ''}
              <div class="tm-row-actions">
                <button type="button" data-recurring-edit="${esc(plan.planId)}" class="tm-row-action-btn" aria-label="แก้ไข ${esc(plan.merchant)}">${iconSvg('edit-square', { size: 15 })}<span>แก้ไข</span></button>
                <button type="button" data-recurring-delete="${esc(plan.planId)}" class="tm-row-action-btn is-del" aria-label="ลบ ${esc(plan.merchant)}">${iconSvg('trash', { size: 15 })}<span>ลบ</span></button>
              </div>
            </div>
          </div>
        </div>
      </article>`;
  }).join('');
  const plannedHtml = plannedRowsHtml ? `<div class="tm-swipe-list tm-swipe-list--cards">${plannedRowsHtml}</div>` : '';

  const detectedHtml = analyzedRecurringCandidates.length
    ? `<div class="pt-2 border-t border-slate-100 space-y-2">
        <p class="text-xs font-semibold text-slate-600 inline-flex items-center gap-1.5">${iconSvg('search', { size: 14, className: 'text-brand shrink-0' })}<span>ระบบวิเคราะห์ยอดที่จ่ายซ้ำทุกเดือน (${analyzedRecurringCandidates.length} รายการ)</span></p>
        ${analyzedRecurringCandidates.map((cand, idx) => `
          <article class="rounded-xl border border-dashed border-sky-300 bg-sky-50/40 p-2.5 flex flex-wrap items-center justify-between gap-2 tabular-nums">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-1.5">
                <b class="text-xs sm:text-sm text-slate-800">${esc(cand.merchant)}</b>
                <span class="text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600">${esc(cand.category)}</span>
              </div>
              <p class="text-[11px] text-slate-500">เฉลี่ย ~<b>${fmtMoney(cand.avgAmount)} ฿/เดือน</b>${cand.isVariable ? ` (${fmtMoney(cand.minAmount)}–${fmtMoney(cand.maxAmount)} ฿)` : ''} · พบ ${cand.monthsCount} เดือน (${esc(cand.months.slice(-3).join(', '))}) · คาดรอบถัดไป ${esc(fmtDate(cand.predictedNextDate))}</p>
            </div>
            <button type="button" data-recurring-adopt="${idx}" class="btn btn-soft !px-3 text-xs min-h-[44px] shrink-0">${iconSvg('plus', { size: 14 })} ตั้งเป็นประจำ</button>
          </article>`).join('')}
      </div>`
    : (!recurringExpenses.length ? '<p class="text-xs text-slate-500">ยังไม่มีรายการประจำ (เมื่อมีรายจ่ายร้านเดิมซ้ำตั้งแต่ 2 เดือนขึ้นไป ระบบจะวิเคราะห์มาให้ที่นี่)</p>' : '');

  const recurringListEl = $r('#ex-recurring-list');
  recurringListEl.innerHTML = estimateBanner + plannedHtml + detectedHtml;
  bindSwipeRows(recurringListEl);

  // อัปเดตตัวเลือกหมวดหมู่ในตัวกรอง (รวมทุกหมวดที่ใช้งานจริงและโอนระหว่างบัญชี)
  const filterCatSel = $r('#ex-filter-cat');
  const prevCat = filterCatSel.value;
  const dynamicCats = (state.expenses || [])
    .map(x => normalizeFinanceCategoryLabel(x?.category, x?.type))
    .filter(Boolean);
  const allCats = [...new Set([...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES, TRANSFER_CATEGORY, ...dynamicCats])];
  filterCatSel.innerHTML = '<option value="">ทุกหมวดหมู่</option>' + allCats.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
  if (allCats.includes(prevCat)) filterCatSel.value = prevCat;

  // แสดงตัวกรองบัญชีเฉพาะเมื่อมีข้อมูลเดิมที่มีฟิลด์ account เท่านั้น (ไม่สร้าง schema ใหม่)
  const availableAccounts = collectAvailableAccounts(state.expenses || []);
  const accountWrap = $r('#ex-filter-account-wrap');
  const accountSel = $r('#ex-filter-account');
  if (accountWrap && accountSel) {
    accountWrap.classList.toggle('hidden', availableAccounts.length === 0);
    if (availableAccounts.length) {
      accountSel.innerHTML = '<option value="">ทุกบัญชี</option>' + availableAccounts.map(a => `<option value="${esc(a)}">${esc(a)}</option>`).join('');
      if (availableAccounts.includes(historyAccountFilter)) accountSel.value = historyAccountFilter;
      else {
        historyAccountFilter = '';
        accountSel.value = '';
      }
    } else {
      historyAccountFilter = '';
      accountSel.value = '';
    }
  }

  const historySyncWarn = $r('#ex-history-sync-warn');
  if (historySyncWarn) {
    const showWarn = Boolean(syncErr && (state.expenses?.length || 0) > 0);
    historySyncWarn.classList.toggle('hidden', !showWarn);
    historySyncWarn.innerHTML = showWarn
      ? `${iconSvg('alert', { size: 15, className: 'shrink-0' })}<span>เชื่อมต่อเซิร์ฟเวอร์ขัดข้อง (${esc(syncErr)}) — กำลังแสดงข้อมูลที่มีอยู่ในเครื่อง</span>`
      : '';
  }

  const drillBanner = $r('#ex-drill-banner');
  if (drillBanner) {
    if (historyRangeFilter?.start && historyRangeFilter?.end && !historyDateStart && !historyDateEnd) {
      drillBanner.classList.remove('hidden');
      const parts = [
        historyRangeFilter.label ? `ช่วง ${historyRangeFilter.label}` : `${fmtDate(historyRangeFilter.start)} – ${fmtDate(historyRangeFilter.end)}`,
        historyRangeFilter.categoryLabel ? `หมวด ${historyRangeFilter.categoryLabel}` : ''
      ].filter(Boolean).join(' · ');
      const backLabels = {
        summary: 'กลับไปภาพรวม',
        reports: 'กลับไปรายงาน',
        budgets: 'กลับไปงบ & เป้าหมาย'
      };
      const backTab = backLabels[historyRangeFilter.sourceTab] ? historyRangeFilter.sourceTab : '';
      const backBtnHtml = backTab
        ? `<button type="button" class="fin-drill-back-btn" data-ex-drill-back="${backTab}">${iconSvg('chevron-left', { size: 13 })}<span>${backLabels[backTab]}</span></button>`
        : '';
      drillBanner.innerHTML = `${backBtnHtml}<span class="fin-drill-chip">${iconSvg('sliders', { size: 13 })}<span>กำลังดู: ${esc(parts)}</span><button type="button" id="ex-drill-clear" class="ml-1 inline-flex items-center justify-center rounded-full p-0.5 hover:bg-white/70" aria-label="ล้างตัวกรองจากภาพรวม">${iconSvg('close', { size: 13 })}</button></span>`;
    } else {
      drillBanner.classList.add('hidden');
      drillBanner.innerHTML = '';
    }
  }

  const filters = getCurrentHistoryFilters(curMonth);
  const searchClearBtn = $r('#ex-search-clear');
  if (searchClearBtn) searchClearBtn.classList.toggle('hidden', !filters.search);

  const activeChips = getActiveFilterChips(filters);
  const activeFiltersEl = $r('#ex-active-filters');
  if (activeFiltersEl) {
    if (activeChips.length) {
      activeFiltersEl.classList.remove('hidden');
      activeFiltersEl.innerHTML = activeChips.map(chip => `
        <span class="tx-filter-chip">
          <span>${esc(chip.label)}</span>
          <button type="button" class="tx-filter-chip-btn" data-ex-clear-filter="${esc(chip.key)}" aria-label="ลบตัวกรอง ${esc(chip.label)}">${iconSvg('close', { size: 12 })}</button>
        </span>`).join('') + `<button type="button" id="ex-filter-clear-all" class="tx-clear-all-btn">${iconSvg('eraser', { size: 13 })}<span>ล้างทั้งหมด</span></button>`;
    } else {
      activeFiltersEl.classList.add('hidden');
      activeFiltersEl.innerHTML = '';
    }
  }

  const listEl = $r('#ex-list');
  const scopeSummaryEl = $r('#ex-scope-summary');

  if (isDashboardLoading) {
    $r('#ex-count').textContent = 'กำลังโหลด…';
    if (scopeSummaryEl) {
      scopeSummaryEl.innerHTML = '';
      scopeSummaryEl.classList.add('hidden');
    }
    $r('#ex-swipe-hint')?.classList.add('hidden');
    listEl.innerHTML = `<div role="status" aria-live="polite">${loadingState({ label: 'กำลังโหลดประวัติรายการของคุณ…' })}</div>`;
    return;
  }

  if (syncErr && (state.expenses?.length || 0) === 0) {
    $r('#ex-count').textContent = '0 รายการ';
    if (scopeSummaryEl) {
      scopeSummaryEl.innerHTML = '';
      scopeSummaryEl.classList.add('hidden');
    }
    $r('#ex-swipe-hint')?.classList.add('hidden');
    listEl.innerHTML = `<div role="alert">${errorState({ message: `โหลดประวัติรายการไม่สำเร็จ (${syncErr}) กรุณาตรวจสอบการเชื่อมต่อแล้วลองใหม่` })}</div>`;
    return;
  }

  const filterResult = filterTransactions(state.expenses || [], filters);
  if (!filterResult.valid) {
    $r('#ex-count').textContent = 'ช่วงวันที่ไม่ถูกต้อง';
    if (scopeSummaryEl) {
      scopeSummaryEl.innerHTML = '';
      scopeSummaryEl.classList.add('hidden');
    }
    $r('#ex-swipe-hint')?.classList.add('hidden');
    listEl.innerHTML = `<div role="alert">${errorState({ message: filterResult.error })}</div>`;
    return;
  }

  const filtered = filterResult.items;
  const hasScopeItems = filterResult.scopeItems.length > 0;
  $r('#ex-count').textContent = `${filtered.length} รายการ`;

  const totals = summarizeTransactions(filtered);
  if (scopeSummaryEl) {
    if (filtered.length) {
      scopeSummaryEl.classList.remove('hidden');
      scopeSummaryEl.innerHTML = `
        <div class="tx-summary-item is-income">
          <span class="tx-summary-label">รายรับ (${totals.incomeCount})</span>
          <span class="tx-summary-val text-emerald-800">+${formatMoneyTh(totals.income)} ฿</span>
        </div>
        <div class="tx-summary-item is-expense">
          <span class="tx-summary-label">รายจ่าย (${totals.expenseCount})</span>
          <span class="tx-summary-val text-rose-800">-${formatMoneyTh(totals.expense)} ฿</span>
        </div>
        <div class="tx-summary-item">
          <span class="tx-summary-label">ยอดสุทธิ</span>
          <span class="tx-summary-val ${totals.net >= 0 ? 'text-brand-dark' : 'text-rose-700'}">${totals.net >= 0 ? '+' : '-'}${formatMoneyTh(Math.abs(totals.net))} ฿</span>
        </div>
        <div class="tx-summary-item is-transfer">
          <span class="tx-summary-label">โอนเงิน (${totals.transferCount})</span>
          <span class="tx-summary-val text-slate-700">↔ ${formatMoneyTh(totals.transferTotal)} ฿</span>
        </div>`;
    } else {
      scopeSummaryEl.innerHTML = '';
      scopeSummaryEl.classList.add('hidden');
    }
  }

  const renderExpenseRow = x => {
    const typeMeta = getTransactionTypeMeta(x.type);
    const amountCls = typeMeta.key === 'income'
      ? 'text-emerald-800'
      : typeMeta.key === 'transfer'
        ? 'text-brand-dark'
        : 'text-rose-700';
    const sourceBadge = x.source === 'slip_ocr'
      ? '<span class="tx-meta-tag is-slip">สลิป</span>'
      : x.source === 'recurring'
        ? '<span class="tx-meta-tag is-recurring">ประจำ</span>'
        : x.source === 'statement'
          ? '<span class="tx-meta-tag is-statement">Statement</span>'
          : '';
    const detailParts = [
      x.categoryLabel,
      ...(x.accountLabel ? [`บัญชี ${x.accountLabel}`] : []),
      ...(x.time ? [`${x.time} น.`] : []),
      ...(x.note ? [x.note] : [])
    ];
    return `<article class="tm-swipe-row is-${typeMeta.key} tabular-nums" data-tx-type="${typeMeta.key}">
      <div class="tm-swipe-actions">
        <button type="button" data-ex-edit="${esc(x.id)}" class="tm-swipe-action-btn is-edit" aria-label="แก้ไข ${esc(x.title)}">${iconSvg('edit-square', { size: 15 })}<span>แก้ไข</span></button>
        <button type="button" data-ex-del="${esc(x.id)}" class="tm-swipe-action-btn is-del" aria-label="ลบ ${esc(x.title)}">${iconSvg('trash', { size: 15 })}<span>ลบ</span></button>
      </div>
      <div class="tm-swipe-card !flex-row items-center justify-between gap-2.5 !px-3 !py-2.5">
        <div class="flex items-center gap-2.5 min-w-0 flex-1">
          <span class="emoji-bubble emoji-sm shrink-0" aria-hidden="true">${CAT_ICONS[x.categoryLabel] || x.icon}</span>
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-1.5">
              <b class="text-sm text-slate-800 truncate">${esc(x.title)}</b>
              <span class="tx-type-badge is-${typeMeta.key}">${esc(typeMeta.label)}</span>
              ${sourceBadge}
            </div>
            <p class="text-[11px] text-slate-600 mt-0.5 truncate">${esc(detailParts.join(' · '))}</p>
          </div>
        </div>
        <div class="flex items-center gap-2.5 shrink-0">
          <div class="tx-amount-col">
            <p class="text-sm font-bold ${amountCls}">${typeMeta.sign}${formatMoneyTh(x.amount)} ฿</p>
            ${x.date ? `<span class="text-[10px] text-slate-500 sm:hidden">${esc(fmtDate(x.date))}</span>` : ''}
          </div>
          <div class="tm-row-actions">
            <button type="button" data-ex-edit="${esc(x.id)}" class="tm-row-action-btn" aria-label="แก้ไข ${esc(x.title)}">${iconSvg('edit-square', { size: 15 })}<span>แก้ไข</span></button>
            <button type="button" data-ex-del="${esc(x.id)}" class="tm-row-action-btn is-del" aria-label="ลบ ${esc(x.title)}">${iconSvg('trash', { size: 15 })}<span>ลบ</span></button>
          </div>
        </div>
      </div>
    </article>`;
  };

  const groups = groupTransactionsByDate(filtered, { today });
  $r('#ex-swipe-hint')?.classList.toggle('hidden', !groups.length);
  if (groups.length) {
    listEl.innerHTML = groups.map(group => {
      const dayParts = [];
      if (group.summary.income > 0) dayParts.push(`<span class="text-emerald-800">+${formatMoneyTh(group.summary.income)} ฿</span>`);
      if (group.summary.expense > 0) dayParts.push(`<span class="text-rose-700">-${formatMoneyTh(group.summary.expense)} ฿</span>`);
      if (group.summary.transferCount > 0) dayParts.push(`<span class="text-brand-dark">โอน ${group.summary.transferCount}</span>`);
      return `<div class="tx-day-group" data-tx-date-group="${esc(group.date)}">
        <div class="tx-day-head">
          <h4 class="tx-day-title">${esc(group.label)} <span class="text-[11px] font-normal text-slate-500">(${group.items.length})</span></h4>
          <div class="tx-day-totals tabular-nums">${dayParts.join('')}</div>
        </div>
        <div class="tm-swipe-list tm-swipe-list--cards">
          ${group.items.map(renderExpenseRow).join('')}
        </div>
      </div>`;
    }).join('');
    bindSwipeRows(listEl);
  } else {
    const emptyTitle = hasScopeItems
      ? 'ไม่พบรายการที่ตรงกับตัวกรอง'
      : (historyDateStart || historyDateEnd || historyRangeFilter)
        ? 'ยังไม่มีรายการในช่วงวันที่ที่เลือก'
        : 'ยังไม่มีรายการรับ-จ่ายในเดือนนี้';
    const emptyDesc = hasScopeItems
      ? 'ลองเปลี่ยนคำค้นหา ประเภท หรือหมวดหมู่ หรือล้างตัวกรองทั้งหมด'
      : 'เริ่มบันทึกรายรับ รายจ่าย หรือรายการโอนเงิน เพื่อติดตามประวัติการเงินของคุณ';
    listEl.innerHTML = `
      ${emptyState({ icon: 'expense', title: emptyTitle, description: emptyDesc })}
      <div class="flex flex-wrap justify-center gap-2 pb-2">
        ${activeChips.length ? `<button type="button" data-ex-clear-all class="btn btn-soft btn-sm min-h-[44px]">${iconSvg('eraser', { size: 14 })} ล้างตัวกรองทั้งหมด</button>` : ''}
        <button type="button" data-fin-add="expense" class="btn btn-primary btn-sm min-h-[44px]">${iconSvg('plus', { size: 14 })} เพิ่มรายการ</button>
      </div>`;
  }
}
