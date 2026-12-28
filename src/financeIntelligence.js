import { isValidCalendarDate, localDateStr, monthEndDate, shiftMonth } from './util.js';
import {
  formatMoneyTh,
  getFinanceCategoryIcon,
  normalizeFinanceCategoryLabel
} from './financeAnalytics.js';
import {
  detectRecurringExpenses,
  estimateMonthlyRecurringTotal
} from './expenseLogic.js';
import {
  calculateMonthlyBudgetTracker,
  formatMonthLabelTh,
  isValidMonthStr,
  summarizeGoals
} from './budgetGoalsLogic.js';

const round2 = v => Math.round((Number(v) || 0) * 100) / 100;
const round1 = v => Math.round((Number(v) || 0) * 10) / 10;

export const FINANCE_SUGGESTED_QUESTIONS = [
  'เดือนนี้ฉันใช้เงินไปเท่าไหร่?',
  'หมวดไหนมีค่าใช้จ่ายสูงที่สุด?',
  'เดือนนี้ใช้เงินมากกว่าเดือนที่แล้วหรือไม่?',
  'มีหมวดไหนใกล้เกินงบบ้าง?',
  'ค่าใช้จ่ายอะไรเพิ่มขึ้นผิดปกติ?',
  'ถ้าต้องการลดรายจ่าย ควรเริ่มจากหมวดไหน?',
  'เป้าหมายการออมของฉันคืบหน้าไปเท่าไหร่?',
  'เดือนนี้ฉันมีเงินเหลือหลังหักรายจ่ายเท่าไหร่?'
];

function sanitizeLabel(value, maxLen = 48) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\[\/?DATA_(?:START|END)\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function safeRecordType(record) {
  if (!record || typeof record !== 'object') return 'expense';
  if (record.type === 'transfer') return 'transfer';
  if (record.type === 'income') return 'income';
  return 'expense';
}

function aggregateMonthRecords(records, ym) {
  let income = 0;
  let expense = 0;
  let transferTotal = 0;
  let incomeCount = 0;
  let expenseCount = 0;
  let transferCount = 0;
  const byCategory = new Map();
  const countByCategory = new Map();
  const rawCatsByCategory = new Map();
  const expenseItems = [];

  for (const r of Array.isArray(records) ? records : []) {
    if (!r || !isValidCalendarDate(r.date)) continue;
    if (r.date.slice(0, 7) !== ym) continue;
    const amt = Number(r.amount);
    if (!Number.isFinite(amt) || amt <= 0) continue;

    const type = safeRecordType(r);
    if (type === 'transfer') {
      transferTotal += amt;
      transferCount += 1;
      continue;
    }
    if (type === 'income') {
      income += amt;
      incomeCount += 1;
      continue;
    }

    expense += amt;
    expenseCount += 1;
    const rawCat = String(r.category || 'อื่น ๆ').trim() || 'อื่น ๆ';
    const label = normalizeFinanceCategoryLabel(rawCat, 'expense');
    byCategory.set(label, round2((byCategory.get(label) || 0) + amt));
    countByCategory.set(label, (countByCategory.get(label) || 0) + 1);
    if (!rawCatsByCategory.has(label)) rawCatsByCategory.set(label, new Set());
    rawCatsByCategory.get(label).add(rawCat);
    expenseItems.push({
      date: r.date,
      category: label,
      rawCategory: rawCat,
      title: sanitizeLabel(r.merchant || r.note || label, 40),
      amount: round2(amt)
    });
  }

  return {
    income: round2(income),
    expense: round2(expense),
    net: round2(income - expense),
    transferTotal: round2(transferTotal),
    incomeCount,
    expenseCount,
    transferCount,
    byCategory,
    countByCategory,
    rawCatsByCategory,
    expenseItems
  };
}

function estimateGoalObservedMonthlyPace(goal, today) {
  const entries = Array.isArray(goal?.entries) ? goal.entries : [];
  if (!entries.length) return { observedMonthlyPace: null, activeMonths: 0, projectedMonths: null };
  const dated = entries.filter(e => isValidCalendarDate(e.date)).sort((a, b) => a.date.localeCompare(b.date));
  if (!dated.length) return { observedMonthlyPace: null, activeMonths: 0, projectedMonths: null };

  const earliest = dated[0].date;
  const end = isValidCalendarDate(today) && today >= earliest ? today : dated[dated.length - 1].date;
  const startParts = earliest.split('-').map(Number);
  const endParts = end.split('-').map(Number);
  const dayDiff = Math.max(0, Math.round(
    (Date.UTC(endParts[0], endParts[1] - 1, endParts[2]) - Date.UTC(startParts[0], startParts[1] - 1, startParts[2])) / 86_400_000
  ));
  // Require at least 2 entries spanning >= 20 days before estimating pace reliably
  if (dated.length < 2 || dayDiff < 20) {
    return { observedMonthlyPace: null, activeMonths: Math.max(1, round1(dayDiff / 30.44)), projectedMonths: null };
  }
  const activeMonths = Math.max(1, dayDiff / 30.44);
  const pace = round2(goal.savedAmount / activeMonths);
  const projectedMonths = pace > 0 && goal.remainingAmount > 0 ? round1(goal.remainingAmount / pace) : null;
  return {
    observedMonthlyPace: pace,
    activeMonths: round1(activeMonths),
    projectedMonths
  };
}

/**
 * WP5.1 — Pure, privacy-safe AI Financial Context Builder.
 * Reuses existing analytics and budget/goal modules without duplicating math or exposing PII.
 */
export function buildFinancialContext({
  records = [],
  settings = [],
  month = '',
  today = localDateStr(),
  allowedCategories = []
} = {}) {
  const safeToday = isValidCalendarDate(today) ? today : localDateStr();
  const safeMonth = isValidMonthStr(month) ? month : safeToday.slice(0, 7);
  const prevMonth = shiftMonth(safeMonth, -1);
  const monthStart = `${safeMonth}-01`;
  const monthEnd = monthEndDate(safeMonth);
  const isCurrentCalendarMonth = safeMonth === safeToday.slice(0, 7);
  const elapsedDays = isCurrentCalendarMonth
    ? Math.max(1, Math.min(Number(monthEnd.slice(8, 10)), Number(safeToday.slice(8, 10))))
    : Math.max(1, Number(monthEnd.slice(8, 10)));

  const safeRecords = Array.isArray(records) ? records : [];
  const safeSettings = Array.isArray(settings) ? settings : [];

  const curAgg = aggregateMonthRecords(safeRecords, safeMonth);
  const prevAgg = aggregateMonthRecords(safeRecords, prevMonth);

  const savingsRatePct = curAgg.income > 0
    ? round1(((curAgg.income - curAgg.expense) / curAgg.income) * 100)
    : null;
  const expenseToIncomeRatioPct = curAgg.income > 0
    ? round1((curAgg.expense / curAgg.income) * 100)
    : null;
  const avgDailyExpense = curAgg.expense > 0 ? round2(curAgg.expense / elapsedDays) : 0;

  const expenseDelta = round2(curAgg.expense - prevAgg.expense);
  const expenseDeltaPct = prevAgg.expense > 0 ? round1((expenseDelta / prevAgg.expense) * 100) : null;
  const incomeDelta = round2(curAgg.income - prevAgg.income);
  const incomeDeltaPct = prevAgg.income > 0 ? round1((incomeDelta / prevAgg.income) * 100) : null;

  // Normalized expense categories compared against previous month
  const allCatKeys = new Set([...curAgg.byCategory.keys(), ...prevAgg.byCategory.keys()]);
  const topExpenseCategories = [...allCatKeys]
    .map(category => {
      const amount = curAgg.byCategory.get(category) || 0;
      const previousAmount = prevAgg.byCategory.get(category) || 0;
      const delta = round2(amount - previousAmount);
      const deltaPct = previousAmount > 0 ? round1((delta / previousAmount) * 100) : null;
      const sharePct = curAgg.expense > 0 ? round1((amount / curAgg.expense) * 100) : 0;
      return {
        category,
        icon: getFinanceCategoryIcon(category),
        amount,
        previousAmount,
        delta,
        deltaPct,
        sharePct,
        count: curAgg.countByCategory.get(category) || 0,
        rawCategories: [...(curAgg.rawCatsByCategory.get(category) || new Set([category]))]
      };
    })
    .filter(c => c.amount > 0)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 8);

  // Recent 6-month trend (cashflow + budget vs actual)
  const recentTrends = [];
  for (let i = 5; i >= 0; i--) {
    const ym = shiftMonth(safeMonth, -i);
    const agg = i === 0 ? curAgg : i === 1 ? prevAgg : aggregateMonthRecords(safeRecords, ym);
    const tr = calculateMonthlyBudgetTracker(safeRecords, safeSettings, ym, allowedCategories);
    if (agg.income > 0 || agg.expense > 0 || tr.hasAnyBudget) {
      recentTrends.push({
        month: ym,
        label: formatMonthLabelTh(ym, { long: false }),
        income: agg.income,
        expense: agg.expense,
        net: agg.net,
        transferTotal: agg.transferTotal,
        budget: tr.effectiveTotalBudget,
        actualForBudget: tr.effectiveTotalSpent,
        budgetStatus: tr.overallStatus
      });
    }
  }

  // Monthly budget tracker for selected month
  const tracker = calculateMonthlyBudgetTracker(safeRecords, safeSettings, safeMonth, allowedCategories);
  const budgets = {
    month: safeMonth,
    hasAnyBudget: tracker.hasAnyBudget,
    isMonthSpecific: tracker.isMonthSpecific,
    isUsingDefaults: tracker.isUsingDefaults,
    overallBudget: tracker.overallBudget,
    effectiveTotalBudget: tracker.effectiveTotalBudget,
    effectiveTotalSpent: tracker.effectiveTotalSpent,
    totalRemaining: tracker.totalRemaining,
    totalOverAmount: tracker.totalOverAmount,
    totalUsedPct: tracker.totalUsedPct,
    overallStatus: tracker.overallStatus,
    overallStatusLabel: tracker.overallStatusLabel,
    overCount: tracker.overCount,
    nearCount: tracker.nearCount,
    withinCount: tracker.withinCount,
    overCategories: tracker.items.filter(i => i.status === 'over').map(i => ({
      category: i.category,
      budget: i.budget,
      spent: i.spent,
      overAmount: i.overAmount,
      usedPct: i.usedPct,
      rawCategories: i.rawCategories
    })),
    nearCategories: tracker.items.filter(i => i.status === 'near').map(i => ({
      category: i.category,
      budget: i.budget,
      spent: i.spent,
      remaining: i.remaining,
      usedPct: i.usedPct,
      rawCategories: i.rawCategories
    })),
    unbudgetedTop: tracker.unbudgeted.slice(0, 5).map(u => ({
      category: u.category,
      spent: u.spent,
      count: u.count,
      rawCategories: u.rawCategories
    })),
    items: tracker.items.map(i => ({
      category: i.category,
      budget: i.budget,
      spent: i.spent,
      remaining: i.remaining,
      overAmount: i.overAmount,
      usedPct: i.usedPct,
      status: i.status,
      statusLabel: i.statusLabel,
      rawCategories: i.rawCategories
    }))
  };

  // Savings goals summary + observed pace
  const goalsSummary = summarizeGoals(safeSettings, { today: safeToday });
  const goals = {
    activeCount: goalsSummary.activeCount,
    archivedCount: goalsSummary.archivedCount,
    completedCount: goalsSummary.completedCount,
    totalTargetActive: goalsSummary.totalTargetActive,
    totalSavedActive: goalsSummary.totalSavedActive,
    totalRemainingActive: goalsSummary.totalRemainingActive,
    overallPct: goalsSummary.overallPct,
    ledgerNote: 'ยอดออมคำนวณจากสมุดบันทึกด้วยตนเองเท่านั้น ไม่ใช่ยอดเงินในบัญชีธนาคารจริง',
    activeGoals: goalsSummary.active.slice(0, 6).map(g => {
      const pace = estimateGoalObservedMonthlyPace(g, safeToday);
      const monthsUntilDue = g.daysRemaining !== null && g.daysRemaining > 0
        ? round1(g.daysRemaining / 30.44)
        : null;
      const atRisk = Boolean(
        !g.isCompleted
        && !g.isOverdue
        && monthsUntilDue !== null
        && pace.observedMonthlyPace !== null
        && g.suggestedPerMonth !== null
        && pace.observedMonthlyPace < g.suggestedPerMonth * 0.85
      );
      return {
        planId: g.planId,
        name: sanitizeLabel(g.name, 60),
        targetAmount: g.targetAmount,
        savedAmount: g.savedAmount,
        remainingAmount: g.remainingAmount,
        progressPct: g.progressPct,
        rawPct: g.rawPct,
        isCompleted: g.isCompleted,
        isOverdue: g.isOverdue,
        nextDate: g.nextDate || '',
        daysRemaining: g.daysRemaining,
        suggestedPerMonth: g.suggestedPerMonth,
        observedMonthlyPace: pace.observedMonthlyPace,
        projectedMonths: pace.projectedMonths,
        atRisk,
        entryCount: g.entryCount
      };
    })
  };

  // Recurring expenses (planned + detected candidates)
  const plannedRecurring = safeSettings.filter(item =>
    item && item.kind === 'expense_recurring' && Number.isFinite(Number(item.amount)) && Number(item.amount) > 0
  );
  let recurring = { count: plannedRecurring.length, plannedMonthly: 0, detectedMonthly: 0, totalMonthly: 0, items: [] };
  try {
    const candidates = detectRecurringExpenses(safeRecords, plannedRecurring);
    const est = estimateMonthlyRecurringTotal(plannedRecurring, candidates);
    recurring = {
      count: plannedRecurring.length,
      detectedCount: candidates.length,
      plannedMonthly: round2(est.plannedMonthly),
      detectedMonthly: round2(est.detectedMonthly),
      totalMonthly: round2(est.totalMonthly),
      items: plannedRecurring.slice(0, 5).map(p => ({
        title: sanitizeLabel(p.merchant || p.category, 40),
        category: normalizeFinanceCategoryLabel(p.category || 'อื่น ๆ', 'expense'),
        amount: round2(Number(p.amount) || 0),
        frequency: p.frequency === 'yearly' ? 'yearly' : 'monthly'
      }))
    };
  } catch {
    // Non-fatal fallback if legacy recurring format exists
  }

  // Unusually large single expense items (relative to month's average item)
  const largeExpenses = [];
  if (curAgg.expenseItems.length >= 3) {
    const avgItem = curAgg.expense / curAgg.expenseItems.length;
    const threshold = Math.max(500, avgItem * 2.2);
    for (const item of curAgg.expenseItems) {
      if (item.amount >= threshold) {
        largeExpenses.push(item);
      }
    }
    largeExpenses.sort((a, b) => b.amount - a.amount);
  }

  // Category spikes vs previous month (>= +25% and >= +200 THB)
  const risingCategories = topExpenseCategories
    .filter(c => c.previousAmount > 0 && c.delta >= 200 && c.deltaPct !== null && c.deltaPct >= 25)
    .sort((a, b) => b.delta - a.delta)
    .slice(0, 4);

  const hasAnyData = curAgg.incomeCount > 0 || curAgg.expenseCount > 0 || curAgg.transferCount > 0;
  const hasPreviousMonthData = prevAgg.incomeCount > 0 || prevAgg.expenseCount > 0;
  const dataLimits = [];
  if (!hasAnyData) dataLimits.push(`ยังไม่มีรายการรายรับ-รายจ่ายใน${formatMonthLabelTh(safeMonth, { long: true })}`);
  if (hasAnyData && curAgg.incomeCount === 0) dataLimits.push('ยังไม่มีข้อมูลรายรับในเดือนนี้ จึงยังไม่สามารถคำนวณยอดเงินคงเหลือสุทธิหรืออัตราการออมได้');
  if (!hasPreviousMonthData) dataLimits.push(`ไม่มีข้อมูลใน${formatMonthLabelTh(prevMonth, { long: true })} สำหรับเปรียบเทียบเดือนต่อเดือน`);
  if (!budgets.hasAnyBudget) dataLimits.push('ยังไม่ได้ตั้งงบประมาณในเดือนนี้');
  if (goals.activeCount === 0) dataLimits.push('ยังไม่ได้สร้างเป้าหมายการออม');

  return {
    meta: {
      month: safeMonth,
      monthLabel: formatMonthLabelTh(safeMonth, { long: true }),
      monthShortLabel: formatMonthLabelTh(safeMonth, { long: false }),
      previousMonth: prevMonth,
      previousMonthLabel: formatMonthLabelTh(prevMonth, { long: true }),
      startDate: monthStart,
      endDate: monthEnd,
      today: safeToday,
      elapsedDays,
      isCurrentCalendarMonth,
      totalRecordsInMonth: curAgg.incomeCount + curAgg.expenseCount + curAgg.transferCount,
      hasAnyData,
      hasPreviousMonthData,
      hasBudgets: budgets.hasAnyBudget,
      hasGoals: goals.activeCount > 0,
      dataLimits
    },
    cashflow: {
      income: curAgg.income,
      expense: curAgg.expense,
      net: curAgg.net,
      transferTotal: curAgg.transferTotal,
      incomeCount: curAgg.incomeCount,
      expenseCount: curAgg.expenseCount,
      transferCount: curAgg.transferCount,
      savingsRatePct,
      expenseToIncomeRatioPct,
      avgDailyExpense
    },
    previousMonth: {
      month: prevMonth,
      label: formatMonthLabelTh(prevMonth, { long: true }),
      income: prevAgg.income,
      expense: prevAgg.expense,
      net: prevAgg.net,
      expenseDelta,
      expenseDeltaPct,
      incomeDelta,
      incomeDeltaPct
    },
    topExpenseCategories,
    risingCategories,
    largeExpenses: largeExpenses.slice(0, 4),
    recentTrends,
    budgets,
    goals,
    recurring
  };
}

/**
 * WP5.3 — Deterministic Financial Intelligence & Smart Insights engine.
 * Strictly separates computed factual insights from AI-generated prose (`origin: 'computed'`).
 */
export function analyzeFinancialIntelligence(context) {
  const ctx = context || buildFinancialContext();
  const { meta, cashflow, previousMonth, topExpenseCategories, risingCategories, largeExpenses, budgets, goals, recurring, recentTrends } = ctx;

  const spendingPatterns = [];
  const budgetAlerts = [];
  const goalInsights = [];
  const recommendations = [];

  // A. Spending Pattern Analysis
  if (meta.hasAnyData && cashflow.expense > 0) {
    const top = topExpenseCategories[0];
    if (top && top.sharePct >= 30) {
      spendingPatterns.push({
        id: 'top_category_share',
        origin: 'computed',
        category: 'spending',
        severity: top.sharePct >= 50 ? 'warn' : 'info',
        title: `หมวด “${top.category}” เป็นรายจ่ายหลัก`,
        metric: `฿${formatMoneyTh(top.amount)} (${top.sharePct}%)`,
        detail: `คิดเป็น ${top.sharePct}% ของรายจ่ายรวมใน${meta.monthLabel} (${top.count} รายการ)`,
        action: { type: 'open_history', txType: 'expense', cat: top.category, rawCategories: top.rawCategories, start: meta.startDate, end: meta.endDate, label: meta.monthLabel }
      });
    }

    if (meta.hasPreviousMonthData && previousMonth.expense > 0) {
      const up = previousMonth.expenseDelta > 0;
      if (Math.abs(previousMonth.expenseDeltaPct ?? 0) >= 15 && Math.abs(previousMonth.expenseDelta) >= 200) {
        spendingPatterns.push({
          id: 'mom_expense_change',
          origin: 'computed',
          category: 'spending',
          severity: up ? 'warn' : 'good',
          title: up ? `รายจ่ายเพิ่มขึ้นเทียบ${previousMonth.label}` : `รายจ่ายลดลงเทียบ${previousMonth.label}`,
          metric: `${up ? '+' : '-'}${Math.abs(previousMonth.expenseDeltaPct)}%`,
          detail: `ใช้จ่าย ฿${formatMoneyTh(cashflow.expense)} เทียบกับ ฿${formatMoneyTh(previousMonth.expense)} ใน${previousMonth.label} (${up ? '+' : '-'}฿${formatMoneyTh(Math.abs(previousMonth.expenseDelta))})`,
          action: { type: 'open_reports' }
        });
      }
    }

    for (const rc of risingCategories.slice(0, 2)) {
      spendingPatterns.push({
        id: `rising_${rc.category}`,
        origin: 'computed',
        category: 'spending',
        severity: 'warn',
        title: `หมวด “${rc.category}” เพิ่มขึ้นเด่นชัด`,
        metric: `+฿${formatMoneyTh(rc.delta)} (+${rc.deltaPct}%)`,
        detail: `เพิ่มจาก ฿${formatMoneyTh(rc.previousAmount)} เป็น ฿${formatMoneyTh(rc.amount)} ใน${meta.monthLabel}`,
        action: { type: 'open_history', txType: 'expense', cat: rc.category, rawCategories: rc.rawCategories, start: meta.startDate, end: meta.endDate, label: meta.monthLabel }
      });
    }

    if (largeExpenses.length > 0) {
      const biggest = largeExpenses[0];
      spendingPatterns.push({
        id: 'large_single_expense',
        origin: 'computed',
        category: 'spending',
        severity: 'info',
        title: `พบรายการมูลค่าสูงกว่าค่าเฉลี่ยในเดือนนี้`,
        metric: `฿${formatMoneyTh(biggest.amount)}`,
        detail: `“${biggest.title}” หมวด${biggest.category} วันที่ ${biggest.date}${largeExpenses.length > 1 ? ` (และอีก ${largeExpenses.length - 1} รายการ)` : ''}`,
        action: { type: 'open_history', txType: 'expense', cat: biggest.category, rawCategories: [biggest.rawCategory], start: meta.startDate, end: meta.endDate, label: meta.monthLabel }
      });
    }

    if (recurring.totalMonthly >= 500) {
      spendingPatterns.push({
        id: 'recurring_load',
        origin: 'computed',
        category: 'spending',
        severity: 'info',
        title: 'ภาระรายจ่ายซ้ำต่อเดือน',
        metric: `~฿${formatMoneyTh(recurring.totalMonthly)}/ด.`,
        detail: `จากรายการประจำ ${recurring.count} รายการ${recurring.detectedCount ? ` และรายการที่ตรวจพบซ้ำ ${recurring.detectedCount} รายการ` : ''}`,
        action: { type: 'open_reports' }
      });
    }
  }

  // B. Budget Intelligence (Never modifies budgets automatically)
  if (budgets.hasAnyBudget) {
    if (budgets.overallBudget !== null && budgets.overallStatus === 'over') {
      budgetAlerts.push({
        id: 'budget_overall_over',
        origin: 'computed',
        category: 'budget',
        severity: 'over',
        title: `รายจ่ายรวมเกินงบ${meta.monthLabel}`,
        metric: `เกิน ฿${formatMoneyTh(budgets.totalOverAmount)}`,
        detail: `ใช้ไป ฿${formatMoneyTh(budgets.effectiveTotalSpent)} จากงบรวม ฿${formatMoneyTh(budgets.overallBudget)} (${budgets.totalUsedPct}%)`,
        action: { type: 'open_budget', month: meta.month }
      });
    }

    for (const oc of budgets.overCategories.slice(0, 3)) {
      budgetAlerts.push({
        id: `budget_over_${oc.category}`,
        origin: 'computed',
        category: 'budget',
        severity: 'over',
        title: `งบหมวด “${oc.category}” เกินแล้ว`,
        metric: `เกิน ฿${formatMoneyTh(oc.overAmount)} (${oc.usedPct}%)`,
        detail: `ใช้จริง ฿${formatMoneyTh(oc.spent)} จากงบ ฿${formatMoneyTh(oc.budget)}`,
        action: { type: 'open_budget', month: meta.month }
      });
    }

    for (const nc of budgets.nearCategories.slice(0, 3)) {
      budgetAlerts.push({
        id: `budget_near_${nc.category}`,
        origin: 'computed',
        category: 'budget',
        severity: 'warn',
        title: `งบหมวด “${nc.category}” ใกล้เต็มแล้ว`,
        metric: `ใช้ไป ${nc.usedPct}%`,
        detail: `ใช้จริง ฿${formatMoneyTh(nc.spent)} / ฿${formatMoneyTh(nc.budget)} (เหลือ ฿${formatMoneyTh(nc.remaining)})`,
        action: { type: 'open_budget', month: meta.month }
      });
    }

    // Check persistently misaligned budget using recent trend
    const overMonths = recentTrends.filter(t => t.budget > 0 && t.budgetStatus === 'over').length;
    if (overMonths >= 2) {
      recommendations.push({
        id: 'rec_review_recurring_over_budget',
        origin: 'computed',
        category: 'budget',
        priority: 1,
        title: 'พิจารณาทบทวนวงเงินงบประมาณรายเดือน',
        reason: `รายจ่ายจริงเกินงบติดต่อกัน ${overMonths} เดือนจาก ${recentTrends.filter(t => t.budget > 0).length} เดือนที่มีงบ`,
        suggestion: 'ลองปรับงบหมวดที่เกินบ่อยให้สอดคล้องกับรายจ่ายจริง หรือลดรายจ่ายหมวดฟุ่มเฟือยก่อน (ระบบจะไม่แก้งบให้อัตโนมัติ)',
        action: { type: 'open_budget', month: meta.month }
      });
    }

    if (budgets.unbudgetedTop.length > 0 && budgets.unbudgetedTop[0].spent >= 500) {
      const ub = budgets.unbudgetedTop[0];
      recommendations.push({
        id: `rec_budget_unbudgeted_${ub.category}`,
        origin: 'computed',
        category: 'budget',
        priority: 2,
        title: `ตั้งงบให้หมวด “${ub.category}”`,
        reason: `หมวดนี้มีรายจ่าย ฿${formatMoneyTh(ub.spent)} (${ub.count} รายการ) ใน${meta.monthLabel} แต่ยังไม่ได้ตั้งวงเงิน`,
        suggestion: `พิจารณาตั้งงบเริ่มต้นประมาณ ฿${formatMoneyTh(Math.ceil(ub.spent / 100) * 100)} เพื่อควบคุมการใช้จ่ายเดือนถัดไป`,
        action: { type: 'open_budget', month: meta.month }
      });
    }
  } else if (cashflow.expense > 0) {
    recommendations.push({
      id: 'rec_create_first_budget',
      origin: 'computed',
      category: 'budget',
      priority: 2,
      title: `เริ่มตั้งงบประมาณสำหรับ${meta.monthLabel}`,
      reason: `เดือนนี้มีรายจ่ายแล้ว ฿${formatMoneyTh(cashflow.expense)} แต่ยังไม่ได้ตั้งงบประมาณเพื่อติดตาม`,
      suggestion: topExpenseCategories[0]
        ? `เริ่มจากหมวด “${topExpenseCategories[0].category}” ซึ่งใช้ไปแล้ว ฿${formatMoneyTh(topExpenseCategories[0].amount)}`
        : 'เริ่มจากตั้งงบรวมทั้งเดือนหรือหมวดที่ใช้บ่อย',
      action: { type: 'open_budget', month: meta.month }
    });
  }

  // C. Savings Intelligence (Always distinguishes manual ledger from bank balance)
  if (goals.activeCount > 0) {
    for (const g of goals.activeGoals) {
      if (g.isCompleted) {
        goalInsights.push({
          id: `goal_done_${g.planId}`,
          origin: 'computed',
          category: 'goal',
          severity: 'good',
          title: `เป้าหมาย “${g.name}” บรรลุแล้ว`,
          metric: `฿${formatMoneyTh(g.savedAmount)} / ฿${formatMoneyTh(g.targetAmount)}`,
          detail: 'บันทึกครบตามเป้าหมายที่ตั้งไว้แล้ว (จากสมุดบันทึกด้วยตนเอง)',
          action: { type: 'open_goals' }
        });
      } else if (g.isOverdue) {
        goalInsights.push({
          id: `goal_overdue_${g.planId}`,
          origin: 'computed',
          category: 'goal',
          severity: 'over',
          title: `เป้าหมาย “${g.name}” เลยกำหนดเวลา`,
          metric: `ขาดอีก ฿${formatMoneyTh(g.remainingAmount)}`,
          detail: `เลยกำหนด ${Math.abs(g.daysRemaining)} วัน · คืบหน้า ${g.rawPct}%`,
          action: { type: 'open_goals' }
        });
      } else if (g.atRisk) {
        goalInsights.push({
          id: `goal_risk_${g.planId}`,
          origin: 'computed',
          category: 'goal',
          severity: 'warn',
          title: `เป้าหมาย “${g.name}” อาจไม่ทันกำหนด`,
          metric: `ขาดอีก ฿${formatMoneyTh(g.remainingAmount)}`,
          detail: `อัตราออมเฉลี่ย ~฿${formatMoneyTh(g.observedMonthlyPace)}/ด. ต่ำกว่าที่ควรออม ~฿${formatMoneyTh(g.suggestedPerMonth)}/ด.`,
          action: { type: 'open_goals' }
        });
        recommendations.push({
          id: `rec_goal_pace_${g.planId}`,
          origin: 'computed',
          category: 'goal',
          priority: 2,
          title: `เพิ่มอัตราออมสำหรับ “${g.name}”`,
          reason: `ต้องออมเฉลี่ย ~฿${formatMoneyTh(g.suggestedPerMonth)}/ด. แต่สถิติที่ผ่านมาอยู่ที่ ~฿${formatMoneyTh(g.observedMonthlyPace)}/ด.`,
          suggestion: `เพิ่มยอดออมประมาณ ฿${formatMoneyTh(Math.max(100, round2(g.suggestedPerMonth - g.observedMonthlyPace)))}/ด. หรือปรับวันเป้าหมายให้เหมาะกับกระแสเงินสด`,
          action: { type: 'open_goals' }
        });
      }
    }
  }

  // D. Actionable Spending Recommendations
  if (risingCategories.length > 0) {
    const topRise = risingCategories[0];
    recommendations.push({
      id: `rec_cut_rising_${topRise.category}`,
      origin: 'computed',
      category: 'spending',
      priority: 1,
      title: `ลดรายจ่ายหมวด “${topRise.category}”`,
      reason: `เพิ่มขึ้น ฿${formatMoneyTh(topRise.delta)} (+${topRise.deltaPct}%) จากเดือนก่อน (฿${formatMoneyTh(topRise.previousAmount)} → ฿${formatMoneyTh(topRise.amount)})`,
      suggestion: `หากดึงยอดกลับไปใกล้เคียงเดือนก่อน จะประหยัดได้ราว ฿${formatMoneyTh(topRise.delta)}/เดือน`,
      action: { type: 'open_history', txType: 'expense', cat: topRise.category, rawCategories: topRise.rawCategories, start: meta.startDate, end: meta.endDate, label: meta.monthLabel }
    });
  } else if (topExpenseCategories.length > 0 && cashflow.expense >= 1000) {
    const biggest = topExpenseCategories[0];
    const save10 = round2(biggest.amount * 0.1);
    recommendations.push({
      id: `rec_trim_top_${biggest.category}`,
      origin: 'computed',
      category: 'spending',
      priority: 3,
      title: `เริ่มทบทวนรายจ่ายหมวด “${biggest.category}”`,
      reason: `เป็นหมวดสูงสุดใน${meta.monthLabel} ที่ ฿${formatMoneyTh(biggest.amount)} (${biggest.sharePct}% ของรายจ่ายรวม)`,
      suggestion: `หากลดลงได้ 10% จะเหลือเงินเพิ่มประมาณ ฿${formatMoneyTh(save10)} ในเดือนนี้`,
      action: { type: 'open_history', txType: 'expense', cat: biggest.category, rawCategories: biggest.rawCategories, start: meta.startDate, end: meta.endDate, label: meta.monthLabel }
    });
  }

  if (cashflow.income > 0 && cashflow.net < 0) {
    recommendations.push({
      id: 'rec_negative_cashflow',
      origin: 'computed',
      category: 'spending',
      priority: 1,
      title: 'รายจ่ายสูงกว่ารายรับในเดือนนี้',
      reason: `ยอดสุทธิติดลบ ฿${formatMoneyTh(Math.abs(cashflow.net))} (รายรับ ฿${formatMoneyTh(cashflow.income)} · รายจ่าย ฿${formatMoneyTh(cashflow.expense)})`,
      suggestion: 'ตรวจสอบรายการมูลค่าสูงและหมวดที่เกินงบก่อนวางแผนใช้จ่ายเพิ่มเติม',
      action: { type: 'open_reports' }
    });
  }

  recommendations.sort((a, b) => a.priority - b.priority);
  const insights = [...budgetAlerts, ...spendingPatterns, ...goalInsights];

  return {
    origin: 'computed',
    sourceLabel: `คำนวณจากข้อมูลจริง · ${meta.monthLabel}`,
    month: meta.month,
    monthLabel: meta.monthLabel,
    insights,
    spendingPatterns,
    budgetAlerts,
    goalInsights,
    recommendations: recommendations.slice(0, 5),
    dataWarnings: meta.dataLimits
  };
}

/**
 * Compact, privacy-safe text block summarizing financial context for AI providers.
 * Contains zero PII (no uid/email/account ids).
 */
export function formatFinancialContextForPrompt(context, intelligence = null) {
  const ctx = context || buildFinancialContext();
  const intel = intelligence || analyzeFinancialIntelligence(ctx);
  const { meta, cashflow, previousMonth, topExpenseCategories, budgets, goals, recurring } = ctx;

  const lines = [
    `ช่วงเวลาที่วิเคราะห์: ${meta.monthLabel} (${meta.startDate} ถึง ${meta.endDate}) · วันนี้ ${meta.today}`,
    `กระแสเงินสดเดือนนี้ (ไม่รวมรายการโอน): รายรับ ฿${formatMoneyTh(cashflow.income)} (${cashflow.incomeCount} รายการ) | รายจ่าย ฿${formatMoneyTh(cashflow.expense)} (${cashflow.expenseCount} รายการ) | สุทธิ ${cashflow.net >= 0 ? '+' : '-'}฿${formatMoneyTh(Math.abs(cashflow.net))}${cashflow.savingsRatePct !== null ? ` (อัตราออม ${cashflow.savingsRatePct}%)` : ''} | เฉลี่ยจ่าย ฿${formatMoneyTh(cashflow.avgDailyExpense)}/วัน`,
    `รายการโอนระหว่างบัญชี (แยกไม่นับรับ–จ่าย): ${cashflow.transferCount} รายการ รวม ฿${formatMoneyTh(cashflow.transferTotal)}`
  ];

  if (meta.hasPreviousMonthData) {
    lines.push(`เทียบเดือนก่อน (${previousMonth.label}): รายจ่าย ฿${formatMoneyTh(previousMonth.expense)} (${previousMonth.expenseDelta >= 0 ? '+' : '-'}฿${formatMoneyTh(Math.abs(previousMonth.expenseDelta))}${previousMonth.expenseDeltaPct !== null ? ` / ${previousMonth.expenseDeltaPct > 0 ? '+' : ''}${previousMonth.expenseDeltaPct}%` : ''})`);
  } else {
    lines.push(`เทียบเดือนก่อน (${previousMonth.label}): ไม่มีข้อมูลสำหรับเปรียบเทียบ`);
  }

  if (topExpenseCategories.length) {
    lines.push(`หมวดรายจ่ายสูงสุด: ${topExpenseCategories.slice(0, 6).map(c => `${c.category} ฿${formatMoneyTh(c.amount)} (${c.sharePct}%${c.deltaPct !== null ? `, เทียบเดือนก่อน ${c.deltaPct > 0 ? '+' : ''}${c.deltaPct}%` : ''})`).join(' · ')}`);
  }

  if (budgets.hasAnyBudget) {
    lines.push(`งบประมาณเดือนนี้${budgets.isUsingDefaults ? ' (ใช้ค่าตั้งต้นเดิม)' : ''}: งบรวม ฿${formatMoneyTh(budgets.effectiveTotalBudget)} | ใช้จริง ฿${formatMoneyTh(budgets.effectiveTotalSpent)} (${budgets.totalUsedPct}%) | สถานะ: ${budgets.overallStatusLabel}`);
    if (budgets.overCategories.length) lines.push(`หมวดเกินงบ: ${budgets.overCategories.map(c => `${c.category} เกิน ฿${formatMoneyTh(c.overAmount)} (${c.usedPct}%)`).join(', ')}`);
    if (budgets.nearCategories.length) lines.push(`หมวดใกล้เต็มงบ (≥80%): ${budgets.nearCategories.map(c => `${c.category} ${c.usedPct}%`).join(', ')}`);
  } else {
    lines.push('งบประมาณเดือนนี้: ยังไม่ได้ตั้งงบ');
  }

  if (goals.activeCount > 0) {
    lines.push(`เป้าหมายการออม (${goals.activeCount} รายการ — ยอดบันทึกด้วยตนเอง แยกจากยอดบัญชีธนาคารจริง): ${goals.activeGoals.map(g => `${g.name} ฿${formatMoneyTh(g.savedAmount)}/฿${formatMoneyTh(g.targetAmount)} (${g.rawPct}%${g.isOverdue ? ', เลยกำหนด' : g.atRisk ? ', อาจไม่ทันกำหนด' : ''})`).join(' · ')}`);
  } else {
    lines.push('เป้าหมายการออม: ยังไม่มีเป้าหมายที่กำลังทำ');
  }

  if (recurring.totalMonthly > 0) {
    lines.push(`รายจ่ายประจำ/ซ้ำโดยประมาณ: ~฿${formatMoneyTh(recurring.totalMonthly)}/เดือน (${recurring.count} รายการที่ตั้งไว้)`);
  }

  if (intel.dataWarnings.length) {
    lines.push(`ข้อจำกัดข้อมูล: ${intel.dataWarnings.join(' · ')}`);
  }

  return lines.join('\n');
}

/**
 * WP5.2 — Grounded 0-token local Thai Q&A responder for financial intelligence questions.
 * Separates facts from recommendations and honestly reports missing data.
 * Returns null if the question does not match a financial intelligence query.
 */
export function answerFinancialQuestionLocal(rawQuestion, context, intelligence = null) {
  const q = String(rawQuestion || '').trim().toLowerCase();
  if (!q) return null;

  const ctx = context || buildFinancialContext();
  const intel = intelligence || analyzeFinancialIntelligence(ctx);
  const { meta, cashflow, previousMonth, topExpenseCategories, risingCategories, largeExpenses, budgets, goals } = ctx;
  const sourceLabel = `ข้อมูลจริง · ${meta.monthLabel}`;

  // 1. Savings goals progress
  if (/(?:เป้าหมาย.*ออม|ออม.*คืบหน้า|แผนออม|เงินออม.*ถึงไหน|เป้าหมายการเงิน|เก็บเงิน.*ได้เท่าไหร่)/.test(q)) {
    if (!goals.activeCount) {
      return {
        sourceLabel,
        text: [
          `**ข้อเท็จจริงจากข้อมูล (${meta.monthLabel})**`,
          '- ยังไม่มีเป้าหมายการออมที่กำลังดำเนินการอยู่ในบัญชีนี้',
          '',
          '**ข้อเสนอแนะ**',
          '- ไปที่แท็บ **งบ & เป้าหมาย → เป้าหมายการออม** เพื่อสร้างเป้าหมายแรก เช่น เงินสำรองฉุกเฉิน แล้วบันทึกยอดออมด้วยตนเอง'
        ].join('\n')
      };
    }
    const goalLines = goals.activeGoals.map(g => {
      const status = g.isCompleted
        ? 'บรรลุเป้าหมายแล้ว'
        : g.isOverdue
          ? `เลยกำหนด ${Math.abs(g.daysRemaining)} วัน`
          : g.suggestedPerMonth
            ? `ควรออม ~฿${formatMoneyTh(g.suggestedPerMonth)}/เดือน`
            : `เหลืออีก ฿${formatMoneyTh(g.remainingAmount)}`;
      return `- **${g.name}**: ฿${formatMoneyTh(g.savedAmount)} / ฿${formatMoneyTh(g.targetAmount)} (${g.rawPct}%) · ${status}`;
    });
    const recs = intel.recommendations.filter(r => r.category === 'goal').slice(0, 2);
    return {
      sourceLabel,
      text: [
        `**ข้อเท็จจริงจากข้อมูล (สมุดบันทึกเป้าหมายการออม · ${goals.activeCount} รายการ)**`,
        `- ยอดออมสะสมรวม: **฿${formatMoneyTh(goals.totalSavedActive)} / ฿${formatMoneyTh(goals.totalTargetActive)}** (${goals.overallPct}%) · ขาดอีก ฿${formatMoneyTh(goals.totalRemainingActive)}`,
        ...goalLines,
        `- _หมายเหตุ: ${goals.ledgerNote}_`,
        ...(recs.length ? ['', '**ข้อเสนอแนะ**', ...recs.map(r => `- ${r.suggestion}`)] : [])
      ].join('\n')
    };
  }

  // 2. Budget near/over alerts
  if (/(?:ใกล้เกินงบ|ใกล้เต็มงบ|เกินงบ|สถานะงบ|งบประมาณ|งบเหลือ|เหลือ.*งบ|งบเดือนนี้)/.test(q)) {
    if (!budgets.hasAnyBudget) {
      return {
        sourceLabel,
        text: [
          `**ข้อเท็จจริงจากข้อมูล (${meta.monthLabel})**`,
          '- ยังไม่ได้ตั้งงบประมาณสำหรับเดือนนี้',
          cashflow.expense > 0 ? `- รายจ่ายจริงเดือนนี้อยู่ที่ **฿${formatMoneyTh(cashflow.expense)}** (${cashflow.expenseCount} รายการ · ไม่รวมโอนเงิน)` : '- ยังไม่มีรายการรายจ่ายในเดือนนี้',
          '',
          '**ข้อเสนอแนะ**',
          '- ตั้งงบประมาณรายหมวดหรือตั้งงบรวมในแท็บ **งบ & เป้าหมาย** เพื่อรับแจ้งเตือนเมื่อใช้ถึง 80% หรือเกินงบ'
        ].join('\n')
      };
    }
    const lines = [
      `**ข้อเท็จจริงจากข้อมูล (งบประมาณ · ${meta.monthLabel}${budgets.isUsingDefaults ? ' · ใช้ค่าตั้งต้นเดิม' : ''})**`,
      `- ภาพรวมงบ: ใช้จริง **฿${formatMoneyTh(budgets.effectiveTotalSpent)}** / งบ **฿${formatMoneyTh(budgets.effectiveTotalBudget)}** (${budgets.totalUsedPct}%) · สถานะ **${budgets.overallStatusLabel}**`
    ];
    if (budgets.overCategories.length) {
      lines.push(`- 🔴 **เกินงบ (${budgets.overCategories.length} หมวด):** ${budgets.overCategories.map(c => `${c.category} เกิน ฿${formatMoneyTh(c.overAmount)} (${c.usedPct}%)`).join(', ')}`);
    }
    if (budgets.nearCategories.length) {
      lines.push(`- 🟡 **ใกล้เต็มงบ ≥80% (${budgets.nearCategories.length} หมวด):** ${budgets.nearCategories.map(c => `${c.category} ${c.usedPct}% (เหลือ ฿${formatMoneyTh(c.remaining)})`).join(', ')}`);
    }
    if (!budgets.overCategories.length && !budgets.nearCategories.length) {
      lines.push('- ✅ ทุกหมวดที่ตั้งงบยังอยู่ในเกณฑ์ปกติ (ต่ำกว่า 80%)');
    }
    const recs = intel.recommendations.filter(r => r.category === 'budget').slice(0, 2);
    if (recs.length) {
      lines.push('', '**ข้อเสนอแนะ (ระบบไม่แก้งบให้อัตโนมัติ)**', ...recs.map(r => `- ${r.suggestion}`));
    }
    return { sourceLabel, text: lines.join('\n') };
  }

  // 3. Unusual increases / anomalies
  if (/(?:เพิ่มขึ้นผิดปกติ|ผิดปกติ|สูงผิดปกติ|พุ่ง|เด้ง|กระโดด|เพิ่มขึ้นมาก)/.test(q)) {
    if (!meta.hasAnyData || cashflow.expense === 0) {
      return {
        sourceLabel,
        text: `**ข้อเท็จจริงจากข้อมูล (${meta.monthLabel})**\n- ยังไม่มีรายการรายจ่ายเพียงพอสำหรับตรวจจับความผิดปกติในเดือนนี้ค่ะ`
      };
    }
    const lines = [`**ข้อเท็จจริงจากข้อมูล (${meta.monthLabel})**`];
    if (risingCategories.length) {
      risingCategories.forEach(c => {
        lines.push(`- หมวด **${c.category}** เพิ่มขึ้น **+฿${formatMoneyTh(c.delta)} (+${c.deltaPct}%)** จากเดือนก่อน (฿${formatMoneyTh(c.previousAmount)} → ฿${formatMoneyTh(c.amount)})`);
      });
    } else if (!meta.hasPreviousMonthData) {
      lines.push(`- ยังไม่มีข้อมูลของ${previousMonth.label} สำหรับเทียบหมวดที่เพิ่มขึ้นผิดปกติ`);
    } else {
      lines.push(`- ยังไม่พบหมวดใดที่เพิ่มขึ้นเกิน 25% (และเกิน ฿200) เมื่อเทียบกับ${previousMonth.label}`);
    }
    if (largeExpenses.length) {
      lines.push(`- รายการมูลค่าสูงกว่าค่าเฉลี่ยเดือนนี้: ${largeExpenses.slice(0, 3).map(x => `“${x.title}” ฿${formatMoneyTh(x.amount)} (${x.date})`).join(', ')}`);
    }
    if (risingCategories.length || largeExpenses.length) {
      lines.push('', '**ข้อเสนอแนะ**', '- แตะดูรายการในแท็บ **ประวัติรายการ** ตามหมวดข้างต้นเพื่อตรวจเช็กว่ามีรายการจำเป็นหรือรายการที่ลดได้ในเดือนถัดไป');
    }
    return { sourceLabel, text: lines.join('\n') };
  }

  // 4. Month-over-month comparison
  if (/(?:มากกว่าเดือนที่แล้ว|เทียบเดือนที่แล้ว|เทียบเดือนก่อน|น้อยกว่าเดือนที่แล้ว|ต่างจากเดือนก่อน|เปลี่ยนจากเดือนก่อน)/.test(q)) {
    if (!meta.hasAnyData) {
      return {
        sourceLabel,
        text: `**ข้อเท็จจริงจากข้อมูล (${meta.monthLabel})**\n- ยังไม่มีรายการรายรับ-รายจ่ายใน${meta.monthLabel} ค่ะ`
      };
    }
    if (!meta.hasPreviousMonthData) {
      return {
        sourceLabel,
        text: [
          `**ข้อเท็จจริงจากข้อมูล (${meta.monthLabel})**`,
          `- รายจ่ายเดือนนี้อยู่ที่ **฿${formatMoneyTh(cashflow.expense)}** (${cashflow.expenseCount} รายการ · ไม่รวมโอนเงิน)`,
          `- ยังไม่มีข้อมูลของ **${previousMonth.label}** จึงไม่สามารถเปรียบเทียบว่าเพิ่มขึ้นหรือลดลงได้ค่ะ`
        ].join('\n')
      };
    }
    const up = previousMonth.expenseDelta > 0;
    const flat = Math.abs(previousMonth.expenseDelta) < 1;
    const pctText = previousMonth.expenseDeltaPct !== null ? ` (${up ? '+' : ''}${previousMonth.expenseDeltaPct}%)` : '';
    const verdict = flat
      ? 'ใกล้เคียงเดิม'
      : up
        ? `ใช้เงิน**มากกว่า**${previousMonth.label} ฿${formatMoneyTh(previousMonth.expenseDelta)}${pctText}`
        : `ใช้เงิน**น้อยกว่า**${previousMonth.label} ฿${formatMoneyTh(Math.abs(previousMonth.expenseDelta))}${pctText}`;
    const lines = [
      `**ข้อเท็จจริงจากข้อมูล (${meta.monthLabel} เทียบ ${previousMonth.label})**`,
      `- ${verdict}`,
      `- ${meta.monthLabel}: รายจ่าย **฿${formatMoneyTh(cashflow.expense)}** · ${previousMonth.label}: **฿${formatMoneyTh(previousMonth.expense)}** (ไม่รวมโอนเงิน)`,
      ...(risingCategories[0] ? [`- หมวดที่เพิ่มขึ้นมากสุด: **${risingCategories[0].category}** (+฿${formatMoneyTh(risingCategories[0].delta)})`] : [])
    ];
    if (up && risingCategories[0]) {
      lines.push('', '**ข้อเสนอแนะ**', `- ลองเริ่มทบทวนรายการในหมวด **${risingCategories[0].category}** ก่อนเป็นอันดับแรก`);
    }
    return { sourceLabel, text: lines.join('\n') };
  }

  // 5. Highest spending category
  if (/(?:หมวดไหน.*สูง|หมวด.*แพงสุด|หมวด.*เยอะสุด|จ่าย.*หมวดไหน.*มาก|ใช้.*หมวดไหน.*มาก)/.test(q)) {
    if (!topExpenseCategories.length) {
      return {
        sourceLabel,
        text: `**ข้อเท็จจริงจากข้อมูล (${meta.monthLabel})**\n- ยังไม่มีรายการรายจ่ายใน${meta.monthLabel} ค่ะ`
      };
    }
    const lines = [
      `**ข้อเท็จจริงจากข้อมูล (${meta.monthLabel} · ไม่รวมโอนเงิน)**`,
      `- หมวดที่มีค่าใช้จ่ายสูงสุดคือ **${topExpenseCategories[0].category}** จำนวน **฿${formatMoneyTh(topExpenseCategories[0].amount)}** (${topExpenseCategories[0].sharePct}% จากทั้งหมด ฿${formatMoneyTh(cashflow.expense)})`,
      ...topExpenseCategories.slice(1, 4).map(c => `- อันดับรองลงมา: ${c.category} ฿${formatMoneyTh(c.amount)} (${c.sharePct}%)`)
    ];
    return { sourceLabel, text: lines.join('\n') };
  }

  // 6. Where to cut expenses / savings advice
  if (/(?:ลดรายจ่าย|ประหยัด|ควรเริ่มจากหมวดไหน|ตัดค่าใช้จ่าย|ลดค่าใช้จ่าย)/.test(q)) {
    if (!topExpenseCategories.length) {
      return {
        sourceLabel,
        text: `**ข้อเท็จจริงจากข้อมูล (${meta.monthLabel})**\n- ยังไม่มีรายการรายจ่ายเพียงพอสำหรับแนะนำการลดค่าใช้จ่ายในเดือนนี้ค่ะ`
      };
    }
    const targetCat = risingCategories[0] || topExpenseCategories[0];
    const save10 = round2(targetCat.amount * 0.1);
    const lines = [
      `**ข้อเท็จจริงจากข้อมูล (${meta.monthLabel})**`,
      `- รายจ่ายรวม: **฿${formatMoneyTh(cashflow.expense)}**`,
      `- หมวดหลักที่ควรพิจารณา: **${targetCat.category}** ฿${formatMoneyTh(targetCat.amount)} (${targetCat.sharePct}%)${targetCat.delta > 0 ? ` · เพิ่มขึ้น +฿${formatMoneyTh(targetCat.delta)} จากเดือนก่อน` : ''}`,
      '',
      '**ข้อเสนอแนะ**',
      `- เริ่มทบทวนหมวด **${targetCat.category}** ก่อน หากลดได้ 10% จะประหยัดประมาณ **฿${formatMoneyTh(save10)}** ในเดือนนี้`,
      ...(budgets.overCategories[0] ? [`- หมวด **${budgets.overCategories[0].category}** เกินงบแล้ว ฿${formatMoneyTh(budgets.overCategories[0].overAmount)} ควรชะลอรายการที่ไม่จำเป็น`] : [])
    ];
    return { sourceLabel, text: lines.join('\n') };
  }

  // 7. Net balance / money remaining after expenses
  if (/(?:เงินเหลือ|เหลือเงิน|หักรายจ่าย|กระแสเงินสด|ยอดสุทธิ|รายรับ.*รายจ่าย)/.test(q)) {
    if (!meta.hasAnyData) {
      return {
        sourceLabel,
        text: `**ข้อเท็จจริงจากข้อมูล (${meta.monthLabel})**\n- ยังไม่มีรายการรายรับหรือรายจ่ายใน${meta.monthLabel} ค่ะ`
      };
    }
    if (cashflow.incomeCount === 0) {
      return {
        sourceLabel,
        text: [
          `**ข้อเท็จจริงจากข้อมูล (${meta.monthLabel})**`,
          `- เดือนนี้มีรายจ่าย **฿${formatMoneyTh(cashflow.expense)}** (${cashflow.expenseCount} รายการ · ไม่รวมโอนเงิน)`,
          '- **ข้อจำกัดข้อมูล:** ยังไม่ได้บันทึกรายรับในเดือนนี้ จึงยังไม่สามารถคำนวณยอดเงินคงเหลือสุทธิได้จริง'
        ].join('\n')
      };
    }
    return {
      sourceLabel,
      text: [
        `**ข้อเท็จจริงจากข้อมูล (${meta.monthLabel} · ไม่รวมโอนเงิน)**`,
        `- ยอดคงเหลือสุทธิ: **${cashflow.net >= 0 ? '+' : '-'}฿${formatMoneyTh(Math.abs(cashflow.net))}**`,
        `- รายรับ **฿${formatMoneyTh(cashflow.income)}** (${cashflow.incomeCount} รายการ) − รายจ่าย **฿${formatMoneyTh(cashflow.expense)}** (${cashflow.expenseCount} รายการ)`,
        ...(cashflow.savingsRatePct !== null ? [`- อัตราการคงเหลือ/ออม: **${cashflow.savingsRatePct}%**`] : []),
        ...(cashflow.transferCount > 0 ? [`- หมายเหตุ: ไม่นับรายการโอนระหว่างบัญชี ${cashflow.transferCount} รายการ (฿${formatMoneyTh(cashflow.transferTotal)})`] : [])
      ].join('\n')
    };
  }

  // 8. Monthly total spending / explain spending pattern
  if (/(?:ใช้เงินไปเท่าไหร่|รูปแบบค่าใช้จ่าย|วิเคราะห์.*การเงิน|วิเคราะห์.*รายจ่าย|อธิบายแนวโน้ม|แนวโน้มรายรับ|พฤติกรรมการใช้เงิน)/.test(q)) {
    if (!meta.hasAnyData) {
      return {
        sourceLabel,
        text: `**ข้อเท็จจริงจากข้อมูล (${meta.monthLabel})**\n- ยังไม่มีรายการรายรับ-รายจ่ายใน${meta.monthLabel} สำหรับวิเคราะห์ค่ะ`
      };
    }
    const lines = [
      `**ข้อเท็จจริงจากข้อมูล (${meta.monthLabel} · ไม่รวมโอนเงิน)**`,
      `- รายจ่ายรวม: **฿${formatMoneyTh(cashflow.expense)}** (${cashflow.expenseCount} รายการ · เฉลี่ย ฿${formatMoneyTh(cashflow.avgDailyExpense)}/วัน)`,
      ...(cashflow.income > 0 ? [`- รายรับรวม: **฿${formatMoneyTh(cashflow.income)}** · สุทธิ **${cashflow.net >= 0 ? '+' : '-'}฿${formatMoneyTh(Math.abs(cashflow.net))}**`] : ['- ยังไม่มีข้อมูลรายรับในเดือนนี้']),
      ...(topExpenseCategories.length ? [`- หมวดสูงสุด: ${topExpenseCategories.slice(0, 3).map(c => `${c.category} ฿${formatMoneyTh(c.amount)} (${c.sharePct}%)`).join(' · ')}`] : []),
      ...(cashflow.transferCount > 0 ? [`- แยกรายการโอนระหว่างบัญชี: ${cashflow.transferCount} รายการ (฿${formatMoneyTh(cashflow.transferTotal)})`] : [])
    ];
    if (intel.recommendations.length) {
      lines.push('', '**ข้อเสนอแนะจากระบบ**', ...intel.recommendations.slice(0, 2).map(r => `- **${r.title}:** ${r.suggestion}`));
    }
    return { sourceLabel, text: lines.join('\n') };
  }

  return null;
}
