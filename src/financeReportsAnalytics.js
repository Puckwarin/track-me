import {
  addDays,
  daysBetween,
  fmtDate,
  isDateStr,
  isValidCalendarDate,
  localDateStr,
  monthEndDate,
  parseLocal,
  shiftMonth
} from './util.js';
import {
  formatMoneyTh,
  getFinanceCategoryIcon,
  normalizeFinanceCategoryLabel
} from './financeAnalytics.js';

export const REPORT_PERIODS = [
  { key: 'this_month', label: 'เดือนนี้' },
  { key: 'last_month', label: 'เดือนก่อน' },
  { key: 'last_3_months', label: '3 เดือนล่าสุด' },
  { key: 'this_year', label: 'ปีนี้' },
  { key: 'custom', label: 'กำหนดเอง' }
];

export const REPORT_GRANULARITY_LABELS = {
  daily: 'รายวัน',
  weekly: 'รายสัปดาห์',
  monthly: 'รายเดือน'
};

const round2 = value => Math.round((Number(value) || 0) * 100) / 100;
const round1 = value => Math.round((Number(value) || 0) * 10) / 10;

function safeAmount(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return round2(n);
}

function formatShortDateTh(dateStr) {
  if (!isDateStr(dateStr)) return String(dateStr || '');
  try {
    return parseLocal(dateStr).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
  } catch {
    return dateStr;
  }
}

function formatShortDateYearTh(dateStr) {
  if (!isDateStr(dateStr)) return String(dateStr || '');
  try {
    return parseLocal(dateStr).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
  } catch {
    return dateStr;
  }
}

function formatMonthLongTh(ym) {
  if (!/^\d{4}-\d{2}$/.test(String(ym || ''))) return String(ym || '');
  try {
    const [y, m] = ym.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString('th-TH', { month: 'long', year: 'numeric' });
  } catch {
    return ym;
  }
}

function formatMonthShortTh(ym) {
  if (!/^\d{4}-\d{2}$/.test(String(ym || ''))) return String(ym || '');
  try {
    const [y, m] = ym.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString('th-TH', { month: 'short', year: '2-digit' });
  } catch {
    return ym;
  }
}

function formatThaiYear(yearNum) {
  return `ปี ${yearNum + 543}`;
}

function clampDateInMonth(ym, day) {
  const end = monthEndDate(ym);
  const maxDay = Number(end.slice(8, 10));
  const safeDay = Math.max(1, Math.min(maxDay, Number(day) || 1));
  return `${ym}-${String(safeDay).padStart(2, '0')}`;
}

/**
 * Resolve a reporting period and its fair equivalent previous comparison period.
 * Custom ranges strictly validate real calendar dates, ordering, and max span (731 days).
 */
export function resolveReportPeriod(periodKey = 'this_month', {
  today = localDateStr(),
  selectedMonth = '',
  customStart = '',
  customEnd = ''
} = {}) {
  const safeToday = isValidCalendarDate(today) ? today : localDateStr();
  const key = REPORT_PERIODS.some(p => p.key === periodKey) ? periodKey : 'this_month';
  const anchorYm = /^\d{4}-\d{2}$/.test(selectedMonth) ? selectedMonth : safeToday.slice(0, 7);
  const todayYm = safeToday.slice(0, 7);

  if (key === 'last_month') {
    const ym = shiftMonth(anchorYm, -1);
    const prevYm = shiftMonth(ym, -1);
    const start = `${ym}-01`;
    const end = monthEndDate(ym);
    const compareStart = `${prevYm}-01`;
    const compareEnd = monthEndDate(prevYm);
    const days = Math.max(1, daysBetween(start, end) + 1);
    return {
      valid: true,
      key,
      label: 'เดือนก่อน',
      rangeLabel: formatMonthLongTh(ym),
      start,
      end,
      compareStart,
      compareEnd,
      compareLabel: formatMonthShortTh(prevYm),
      days,
      isPartial: false,
      granularity: 'daily',
      granularityLabel: REPORT_GRANULARITY_LABELS.daily
    };
  }

  if (key === 'last_3_months') {
    const startYm = shiftMonth(anchorYm, -2);
    const start = `${startYm}-01`;
    const isPartial = anchorYm === todayYm && safeToday < monthEndDate(anchorYm);
    const end = isPartial ? safeToday : monthEndDate(anchorYm);
    const prevStartYm = shiftMonth(startYm, -3);
    const prevEndYm = shiftMonth(anchorYm, -3);
    const compareStart = `${prevStartYm}-01`;
    const compareEnd = isPartial
      ? clampDateInMonth(prevEndYm, Number(safeToday.slice(8, 10)))
      : monthEndDate(prevEndYm);
    const days = Math.max(1, daysBetween(start, end) + 1);
    return {
      valid: true,
      key,
      label: '3 เดือนล่าสุด',
      rangeLabel: `${formatShortDateYearTh(start)} – ${formatShortDateYearTh(end)}`,
      start,
      end,
      compareStart,
      compareEnd,
      compareLabel: `3 เดือนก่อนหน้า (${formatShortDateYearTh(compareStart)}–${formatShortDateYearTh(compareEnd)})`,
      days,
      isPartial,
      granularity: 'weekly',
      granularityLabel: REPORT_GRANULARITY_LABELS.weekly
    };
  }

  if (key === 'this_year') {
    const yearNum = Number(anchorYm.slice(0, 4));
    const currentYearNum = Number(todayYm.slice(0, 4));
    const prevYearNum = yearNum - 1;
    const start = `${yearNum}-01-01`;
    const fullYearEnd = `${yearNum}-12-31`;
    const isPartial = yearNum === currentYearNum && safeToday < fullYearEnd;
    const end = isPartial ? safeToday : fullYearEnd;
    const compareStart = `${prevYearNum}-01-01`;
    const compareEnd = isPartial
      ? clampDateInMonth(`${prevYearNum}-${safeToday.slice(5, 7)}`, Number(safeToday.slice(8, 10)))
      : `${prevYearNum}-12-31`;
    const days = Math.max(1, daysBetween(start, end) + 1);
    return {
      valid: true,
      key,
      label: yearNum === currentYearNum ? 'ปีนี้' : formatThaiYear(yearNum),
      rangeLabel: isPartial
        ? `${formatThaiYear(yearNum)} (ถึง ${formatShortDateTh(end)})`
        : formatThaiYear(yearNum),
      start,
      end,
      compareStart,
      compareEnd,
      compareLabel: isPartial
        ? `ช่วงเดียวกัน${formatThaiYear(prevYearNum)} (ถึง ${formatShortDateTh(compareEnd)})`
        : formatThaiYear(prevYearNum),
      days,
      isPartial,
      granularity: 'monthly',
      granularityLabel: REPORT_GRANULARITY_LABELS.monthly
    };
  }

  if (key === 'custom') {
    if (!customStart || !customEnd) {
      return {
        valid: false,
        key,
        error: 'กรุณาเลือกวันที่เริ่มต้นและวันที่สิ้นสุดให้ครบถ้วน'
      };
    }
    if (!isValidCalendarDate(customStart) || !isValidCalendarDate(customEnd)) {
      return {
        valid: false,
        key,
        error: 'วันที่ที่ระบุไม่ถูกต้องตามปฏิทิน กรุณาตรวจสอบอีกครั้ง'
      };
    }
    if (customStart > customEnd) {
      return {
        valid: false,
        key,
        error: 'วันที่เริ่มต้นต้องไม่มากกว่าวันที่สิ้นสุด'
      };
    }
    const days = Math.max(1, daysBetween(customStart, customEnd) + 1);
    if (days > 731) {
      return {
        valid: false,
        key,
        error: 'เลือกช่วงเวลาได้สูงสุด 2 ปี (731 วัน) เพื่อให้กราฟอ่านง่าย'
      };
    }
    const compareEnd = addDays(customStart, -1);
    const compareStart = addDays(compareEnd, -(days - 1));
    const granularity = days <= 35 ? 'daily' : days <= 120 ? 'weekly' : 'monthly';
    return {
      valid: true,
      key,
      label: 'กำหนดเอง',
      rangeLabel: customStart === customEnd
        ? fmtDate(customStart)
        : `${formatShortDateYearTh(customStart)} – ${formatShortDateYearTh(customEnd)}`,
      start: customStart,
      end: customEnd,
      compareStart,
      compareEnd,
      compareLabel: customStart === customEnd
        ? formatShortDateYearTh(compareStart)
        : `ช่วงก่อนหน้า ${days} วัน (${formatShortDateYearTh(compareStart)}–${formatShortDateYearTh(compareEnd)})`,
      days,
      isPartial: false,
      granularity,
      granularityLabel: REPORT_GRANULARITY_LABELS[granularity]
    };
  }

  // Default: 'this_month'
  const ym = anchorYm;
  const prevYm = shiftMonth(ym, -1);
  const start = `${ym}-01`;
  const monthEnd = monthEndDate(ym);
  const isCurrentMonth = ym === todayYm;
  const isPartial = isCurrentMonth && safeToday < monthEnd;
  const end = isPartial ? safeToday : monthEnd;
  const days = Math.max(1, daysBetween(start, end) + 1);
  const compareStart = `${prevYm}-01`;
  const compareEnd = isPartial
    ? clampDateInMonth(prevYm, Number(safeToday.slice(8, 10)))
    : monthEndDate(prevYm);

  return {
    valid: true,
    key: 'this_month',
    label: isCurrentMonth ? 'เดือนนี้' : formatMonthShortTh(ym),
    rangeLabel: isPartial
      ? `${formatMonthLongTh(ym)} (ถึง ${formatShortDateTh(end)})`
      : formatMonthLongTh(ym),
    start,
    end,
    compareStart,
    compareEnd,
    compareLabel: isPartial
      ? `ช่วงเดียวกันเดือนก่อน (${formatShortDateTh(compareStart)}–${formatShortDateTh(compareEnd)})`
      : formatMonthShortTh(prevYm),
    days,
    isPartial,
    granularity: 'daily',
    granularityLabel: REPORT_GRANULARITY_LABELS.daily
  };
}

/**
 * Strictly separates transfers from income/expense/net totals.
 */
export function summarizeReportTotals(rows = [], days = 1) {
  let income = 0;
  let expense = 0;
  let transferTotal = 0;
  let incomeCount = 0;
  let expenseCount = 0;
  let transferCount = 0;

  for (const row of rows) {
    if (!row) continue;
    const amt = safeAmount(row.amount);
    if (row.type === 'transfer') {
      transferTotal += amt;
      transferCount += 1;
      continue;
    }
    if (row.type === 'income') {
      income += amt;
      incomeCount += 1;
    } else {
      expense += amt;
      expenseCount += 1;
    }
  }

  income = round2(income);
  expense = round2(expense);
  transferTotal = round2(transferTotal);
  const net = round2(income - expense);
  const safeDays = Math.max(1, Number(days) || 1);
  const savingsRatePct = income > 0 ? round1(((income - expense) / income) * 100) : null;
  const expenseToIncomeRatioPct = income > 0 ? round1((expense / income) * 100) : null;

  return {
    income,
    expense,
    net,
    transferTotal,
    transferCount,
    incomeCount,
    expenseCount,
    count: incomeCount + expenseCount,
    totalRows: rows.length,
    avgDailyExpense: round2(expense / safeDays),
    avgDailyIncome: round2(income / safeDays),
    savingsRatePct,
    expenseToIncomeRatioPct
  };
}

/**
 * Safe percentage calculation: returns null when previous denominator <= 0.
 * Never produces Infinity, NaN, or misleading percentages from a zero baseline.
 */
export function buildPeriodComparisonMetric(current, previous) {
  const cur = Number.isFinite(Number(current)) ? round2(Number(current)) : 0;
  const prev = Number.isFinite(Number(previous)) ? round2(Number(previous)) : 0;
  const delta = round2(cur - prev);
  const deltaPct = prev > 0 ? round1(((cur - prev) / prev) * 100) : null;
  return {
    current: cur,
    previous: prev,
    delta,
    deltaPct
  };
}

function buildNetComparisonMetric(currentNet, prevNet) {
  const cur = Number.isFinite(Number(currentNet)) ? round2(Number(currentNet)) : 0;
  const prev = Number.isFinite(Number(prevNet)) ? round2(Number(prevNet)) : 0;
  const delta = round2(cur - prev);
  // Only compute % change when previous net is strictly positive to avoid sign-inverted misleading percentages
  const deltaPct = prev > 0 ? round1(((cur - prev) / prev) * 100) : null;
  return {
    current: cur,
    previous: prev,
    delta,
    deltaPct
  };
}

function filterRowsInRange(records, start, end) {
  if (!Array.isArray(records) || !start || !end) return [];
  return records.filter(r => r && isDateStr(r.date) && r.date >= start && r.date <= end);
}

function aggregateByCategory(rows, type) {
  const map = new Map();
  let total = 0;

  for (const r of rows) {
    if (!r || r.type === 'transfer') continue;
    const isIncome = r.type === 'income';
    if (type === 'income' ? !isIncome : isIncome) continue;
    const amt = safeAmount(r.amount);
    if (amt <= 0) continue;

    const rawCat = String(r.category || 'อื่น ๆ').trim() || 'อื่น ๆ';
    const label = normalizeFinanceCategoryLabel(rawCat, type);
    const entry = map.get(label) || {
      category: label,
      rawCategories: new Set(),
      icon: getFinanceCategoryIcon(label),
      amount: 0,
      count: 0
    };
    entry.rawCategories.add(rawCat);
    entry.amount += amt;
    entry.count += 1;
    total += amt;
    map.set(label, entry);
  }

  return { map, total: round2(total) };
}

/**
 * Category breakdown & previous-period comparison for either 'expense' or 'income'.
 * Strictly excludes transfers. Uses deltaPct = null when previousAmount <= 0.
 */
export function buildCategoryComparison(currentRows = [], prevRows = [], { type = 'expense' } = {}) {
  const targetType = type === 'income' ? 'income' : 'expense';
  const cur = aggregateByCategory(currentRows, targetType);
  const prev = aggregateByCategory(prevRows, targetType);

  const items = [...cur.map.values()]
    .map(entry => {
      const currentAmount = round2(entry.amount);
      const prevEntry = prev.map.get(entry.category);
      const previousAmount = prevEntry ? round2(prevEntry.amount) : 0;
      const previousCount = prevEntry ? prevEntry.count : 0;
      const rawCategories = new Set([
        ...entry.rawCategories,
        ...(prevEntry ? prevEntry.rawCategories : [])
      ]);
      const delta = round2(currentAmount - previousAmount);
      const deltaPct = previousAmount > 0 ? round1(((currentAmount - previousAmount) / previousAmount) * 100) : null;
      let trend = 'flat';
      if (previousAmount <= 0) trend = 'new';
      else if (Math.abs(deltaPct) < 0.5) trend = 'flat';
      else trend = delta > 0 ? 'up' : 'down';

      return {
        category: entry.category,
        rawCategories: [...rawCategories],
        icon: entry.icon,
        currentAmount,
        currentCount: entry.count,
        sharePct: cur.total > 0 ? round1((currentAmount / cur.total) * 100) : 0,
        previousAmount,
        previousCount,
        delta,
        deltaPct,
        trend
      };
    })
    .sort((a, b) => b.currentAmount - a.currentAmount || b.currentCount - a.currentCount || a.category.localeCompare(b.category, 'th'));

  // Categories that appeared in previous period but dropped to zero in current period
  const goneCategories = [...prev.map.values()]
    .filter(p => !cur.map.has(p.category) && p.amount > 0)
    .map(p => ({
      category: p.category,
      rawCategories: [...p.rawCategories],
      icon: p.icon,
      currentAmount: 0,
      currentCount: 0,
      sharePct: 0,
      previousAmount: round2(p.amount),
      previousCount: p.count,
      delta: round2(-p.amount),
      deltaPct: -100,
      trend: 'gone'
    }))
    .sort((a, b) => b.previousAmount - a.previousAmount);

  return {
    type: targetType,
    total: cur.total,
    previousTotal: prev.total,
    items,
    goneCategories
  };
}

function buildBuckets(start, end, granularity) {
  const buckets = [];
  if (granularity === 'monthly') {
    const startYm = start.slice(0, 7);
    const endYm = end.slice(0, 7);
    let curYm = startYm;
    let guard = 0;
    while (curYm <= endYm && guard < 36) {
      const mStart = curYm === startYm ? start : `${curYm}-01`;
      const mEndRaw = monthEndDate(curYm);
      const mEnd = curYm === endYm ? end : mEndRaw;
      buckets.push({
        key: curYm,
        start: mStart,
        end: mEnd,
        label: formatMonthShortTh(curYm),
        fullLabel: formatMonthLongTh(curYm)
      });
      curYm = shiftMonth(curYm, 1);
      guard += 1;
    }
    return buckets;
  }

  if (granularity === 'weekly') {
    let cur = start;
    let idx = 1;
    while (cur <= end && idx <= 26) {
      const wEndCandidate = addDays(cur, 6);
      const wEnd = wEndCandidate <= end ? wEndCandidate : end;
      buckets.push({
        key: `w${idx}-${cur}`,
        start: cur,
        end: wEnd,
        label: formatShortDateTh(cur),
        fullLabel: cur === wEnd
          ? fmtDate(cur)
          : `${formatShortDateTh(cur)} – ${formatShortDateTh(wEnd)}`
      });
      cur = addDays(wEnd, 1);
      idx += 1;
    }
    return buckets;
  }

  // Daily
  const totalDays = Math.max(1, daysBetween(start, end) + 1);
  let cur = start;
  let guard = 0;
  while (cur <= end && guard < 62) {
    let dow = '';
    try {
      dow = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'][parseLocal(cur).getDay()];
    } catch {}
    buckets.push({
      key: cur,
      start: cur,
      end: cur,
      label: totalDays <= 7 ? dow : String(Number(cur.slice(8, 10))),
      fullLabel: fmtDate(cur)
    });
    cur = addDays(cur, 1);
    guard += 1;
  }
  return buckets;
}

function sumRowsIntoBucket(rows, bucket) {
  let income = 0;
  let expense = 0;
  let transferTotal = 0;
  let count = 0;

  for (const r of rows) {
    if (!r || !isDateStr(r.date) || r.date < bucket.start || r.date > bucket.end) continue;
    const amt = safeAmount(r.amount);
    if (r.type === 'transfer') {
      transferTotal += amt;
      continue;
    }
    if (r.type === 'income') income += amt;
    else expense += amt;
    count += 1;
  }

  income = round2(income);
  expense = round2(expense);
  return {
    income,
    expense,
    net: round2(income - expense),
    transferTotal: round2(transferTotal),
    count
  };
}

/**
 * Aggregates current and previous equivalent periods into aligned buckets for charts.
 */
export function buildReportTrendSeries(currentRows = [], prevRows = [], period) {
  if (!period?.valid) return [];
  const curBuckets = buildBuckets(period.start, period.end, period.granularity);
  const prevBuckets = buildBuckets(period.compareStart, period.compareEnd, period.granularity);

  return curBuckets.map((bucket, idx) => {
    const curTotals = sumRowsIntoBucket(currentRows, bucket);
    const prevBucket = prevBuckets[idx] || null;
    const prevTotals = prevBucket
      ? sumRowsIntoBucket(prevRows, prevBucket)
      : { income: 0, expense: 0, net: 0, transferTotal: 0, count: 0 };

    return {
      key: bucket.key,
      start: bucket.start,
      end: bucket.end,
      label: bucket.label,
      fullLabel: bucket.fullLabel,
      compareFullLabel: prevBucket ? prevBucket.fullLabel : '',
      income: curTotals.income,
      expense: curTotals.expense,
      net: curTotals.net,
      transferTotal: curTotals.transferTotal,
      count: curTotals.count,
      prevIncome: prevTotals.income,
      prevExpense: prevTotals.expense,
      prevNet: prevTotals.net
    };
  });
}

/**
 * Strictly factual, data-supported Thai observations. No predictions or advice.
 */
export function buildReportInsights({
  period,
  summary,
  previousSummary,
  comparison,
  expenseCategories,
  trendSeries
}) {
  const insights = [];
  if (!summary || summary.count === 0) return insights;

  const expItems = expenseCategories?.items || [];

  // 1. Highest spending category
  if (summary.expense > 0 && expItems.length > 0) {
    const top = expItems[0];
    insights.push({
      id: 'top_spending_category',
      tone: top.sharePct >= 50 ? 'warning' : 'info',
      title: `หมวดใช้จ่ายสูงสุด: ${top.category}`,
      detail: `ใช้จ่าย ฿${formatMoneyTh(top.currentAmount)} (${top.currentCount} รายการ) คิดเป็น ${top.sharePct}% ของรายจ่ายรวมใน${period.label}`,
      metric: `${top.sharePct}%`
    });
  }

  // 2. Total spending change vs previous equivalent period (only when previous > 0)
  if (previousSummary && previousSummary.expense > 0 && comparison?.expense?.deltaPct !== null) {
    const expCmp = comparison.expense;
    if (Math.abs(expCmp.deltaPct) < 1) {
      insights.push({
        id: 'total_expense_change',
        tone: 'neutral',
        title: `รายจ่ายรวมใกล้เคียง${period.compareLabel}`,
        detail: `฿${formatMoneyTh(summary.expense)} เทียบกับ ฿${formatMoneyTh(previousSummary.expense)} (ต่าง ${expCmp.delta >= 0 ? '+' : '-'}฿${formatMoneyTh(Math.abs(expCmp.delta))})`,
        metric: '≈0%'
      });
    } else if (expCmp.delta > 0) {
      insights.push({
        id: 'total_expense_change',
        tone: expCmp.deltaPct >= 20 ? 'warning' : 'info',
        title: `รายจ่ายรวมเพิ่มขึ้น ${expCmp.deltaPct}%`,
        detail: `เพิ่ม ฿${formatMoneyTh(expCmp.delta)} เทียบ${period.compareLabel} (฿${formatMoneyTh(previousSummary.expense)} → ฿${formatMoneyTh(summary.expense)})`,
        metric: `+${expCmp.deltaPct}%`
      });
    } else {
      insights.push({
        id: 'total_expense_change',
        tone: 'positive',
        title: `รายจ่ายรวมลดลง ${Math.abs(expCmp.deltaPct)}%`,
        detail: `ลดลง ฿${formatMoneyTh(Math.abs(expCmp.delta))} เทียบ${period.compareLabel} (฿${formatMoneyTh(previousSummary.expense)} → ฿${formatMoneyTh(summary.expense)})`,
        metric: `${expCmp.deltaPct}%`
      });
    }
  } else if (summary.expense > 0 && previousSummary && previousSummary.expense === 0) {
    insights.push({
      id: 'no_prev_expense_baseline',
      tone: 'neutral',
      title: 'ยังไม่มีฐานรายจ่ายช่วงก่อนหน้าสำหรับเทียบ %',
      detail: `${period.compareLabel} ไม่มีรายจ่ายที่บันทึกไว้ จึงแสดงเฉพาะยอดจริงของ${period.label}`,
      metric: null
    });
  }

  // 3. Category with largest meaningful increase (requires valid previous baseline > 0)
  const risingCats = expItems
    .filter(c => c.previousAmount > 0 && c.delta >= 50 && c.deltaPct !== null && c.deltaPct >= 15)
    .sort((a, b) => b.delta - a.delta);
  if (risingCats.length > 0) {
    const topRise = risingCats[0];
    insights.push({
      id: 'category_increase',
      tone: 'warning',
      title: `หมวด${topRise.category}เพิ่มขึ้นสูงสุด`,
      detail: `เพิ่ม ฿${formatMoneyTh(topRise.delta)} (+${topRise.deltaPct}%) จาก ฿${formatMoneyTh(topRise.previousAmount)} เป็น ฿${formatMoneyTh(topRise.currentAmount)}`,
      metric: `+${topRise.deltaPct}%`
    });
  }

  // 4. Income vs expense balance
  if (summary.income > 0) {
    const ratio = summary.expenseToIncomeRatioPct;
    if (summary.expense > summary.income) {
      insights.push({
        id: 'income_vs_expense',
        tone: 'warning',
        title: `รายจ่ายสูงกว่ารายรับ (${ratio}%)`,
        detail: `รายรับ ฿${formatMoneyTh(summary.income)} · รายจ่าย ฿${formatMoneyTh(summary.expense)} (ติดลบ ฿${formatMoneyTh(Math.abs(summary.net))})`,
        metric: `${ratio}%`
      });
    } else {
      insights.push({
        id: 'income_vs_expense',
        tone: summary.savingsRatePct >= 20 ? 'positive' : 'info',
        title: `รายรับมากกว่ารายจ่าย (${summary.savingsRatePct}% คงเหลือ)`,
        detail: `รายรับ ฿${formatMoneyTh(summary.income)} · รายจ่าย ฿${formatMoneyTh(summary.expense)} · คงเหลือสุทธิ ฿${formatMoneyTh(summary.net)}`,
        metric: `+${summary.savingsRatePct}%`
      });
    }
  } else if (summary.expense > 0) {
    insights.push({
      id: 'missing_income',
      tone: 'neutral',
      title: `ไม่พบรายการรายรับใน${period.label}`,
      detail: 'ช่วงเวลานี้มีเฉพาะรายจ่าย จึงคำนวณสัดส่วนรายจ่ายต่อรายรับไม่ได้',
      metric: null
    });
  }

  // 5. Spending concentration in top 2 categories
  if (expItems.length >= 2 && summary.expense > 0) {
    const top2Sum = round2(expItems[0].currentAmount + expItems[1].currentAmount);
    const top2Pct = round1((top2Sum / summary.expense) * 100);
    if (top2Pct >= 70) {
      insights.push({
        id: 'spending_concentration',
        tone: 'info',
        title: 'รายจ่ายกระจุกตัวใน 2 หมวดแรก',
        detail: `${expItems[0].category} และ ${expItems[1].category} รวมกัน ฿${formatMoneyTh(top2Sum)} คิดเป็น ${top2Pct}% ของรายจ่ายรวม`,
        metric: `${top2Pct}%`
      });
    }
  }

  // 6. Half-period trend direction (only when enough buckets and active data)
  if (Array.isArray(trendSeries) && trendSeries.length >= 4) {
    const active = trendSeries.filter(b => b.expense > 0);
    if (active.length >= 2) {
      const mid = Math.floor(trendSeries.length / 2);
      const firstHalf = round2(trendSeries.slice(0, mid).reduce((s, b) => s + b.expense, 0));
      const secondHalf = round2(trendSeries.slice(mid).reduce((s, b) => s + b.expense, 0));
      if (firstHalf > 0 && secondHalf > 0) {
        const shiftPct = round1(((secondHalf - firstHalf) / firstHalf) * 100);
        if (Math.abs(shiftPct) >= 15) {
          const rising = shiftPct > 0;
          insights.push({
            id: 'period_half_trend',
            tone: rising ? 'warning' : 'positive',
            title: rising ? 'รายจ่ายช่วงครึ่งหลังสูงกว่าครึ่งแรก' : 'รายจ่ายช่วงครึ่งหลังต่ำกว่าครึ่งแรก',
            detail: `ครึ่งแรก ฿${formatMoneyTh(firstHalf)} เทียบครึ่งหลัง ฿${formatMoneyTh(secondHalf)} (${rising ? '+' : ''}${shiftPct}%)`,
            metric: `${rising ? '+' : ''}${shiftPct}%`
          });
        }
      }
    }
  }

  return insights.slice(0, 6);
}

/**
 * Single pure entry point for Work Package 3 — Reports & Financial Analysis.
 * Callers must pass only the active account's records.
 */
export function buildFinancialReportData(records = [], {
  periodKey = 'this_month',
  today = localDateStr(),
  selectedMonth = '',
  customStart = '',
  customEnd = ''
} = {}) {
  const period = resolveReportPeriod(periodKey, { today, selectedMonth, customStart, customEnd });
  if (!period.valid) {
    return {
      valid: false,
      period,
      error: period.error
    };
  }

  const safeRecords = Array.isArray(records) ? records : [];
  const currentRows = filterRowsInRange(safeRecords, period.start, period.end);
  const prevRows = filterRowsInRange(safeRecords, period.compareStart, period.compareEnd);

  const summary = summarizeReportTotals(currentRows, period.days);
  const previousSummary = summarizeReportTotals(prevRows, period.days);

  const comparison = {
    income: buildPeriodComparisonMetric(summary.income, previousSummary.income),
    expense: buildPeriodComparisonMetric(summary.expense, previousSummary.expense),
    net: buildNetComparisonMetric(summary.net, previousSummary.net),
    avgDailyExpense: buildPeriodComparisonMetric(summary.avgDailyExpense, previousSummary.avgDailyExpense),
    transferTotal: buildPeriodComparisonMetric(summary.transferTotal, previousSummary.transferTotal)
  };

  const expenseCategories = buildCategoryComparison(currentRows, prevRows, { type: 'expense' });
  const incomeCategories = buildCategoryComparison(currentRows, prevRows, { type: 'income' });
  const trendSeries = buildReportTrendSeries(currentRows, prevRows, period);

  const activeBuckets = trendSeries.filter(b => b.income > 0 || b.expense > 0);
  const isInsufficientForTrend = activeBuckets.length < 2;

  const insights = buildReportInsights({
    period,
    summary,
    previousSummary,
    comparison,
    expenseCategories,
    incomeCategories,
    trendSeries
  });

  // Always compute explicit "this month vs last month" snapshot for quick cross-reference
  let monthVsLastMonth = null;
  if (period.key !== 'this_month') {
    const mPeriod = resolveReportPeriod('this_month', { today, selectedMonth });
    if (mPeriod.valid) {
      const mCurRows = filterRowsInRange(safeRecords, mPeriod.start, mPeriod.end);
      const mPrevRows = filterRowsInRange(safeRecords, mPeriod.compareStart, mPeriod.compareEnd);
      const mCur = summarizeReportTotals(mCurRows, mPeriod.days);
      const mPrev = summarizeReportTotals(mPrevRows, mPeriod.days);
      if (mCur.totalRows > 0 || mPrev.totalRows > 0) {
        monthVsLastMonth = {
          label: mPeriod.label,
          compareLabel: mPeriod.compareLabel,
          income: buildPeriodComparisonMetric(mCur.income, mPrev.income),
          expense: buildPeriodComparisonMetric(mCur.expense, mPrev.expense),
          net: buildNetComparisonMetric(mCur.net, mPrev.net)
        };
      }
    }
  }

  return {
    valid: true,
    period,
    summary,
    previousSummary,
    comparison,
    trendSeries,
    expenseCategories,
    incomeCategories,
    insights,
    monthVsLastMonth,
    hasAnyData: summary.totalRows > 0,
    hasPreviousData: previousSummary.totalRows > 0,
    totalRowsInPeriod: currentRows.length,
    isInsufficientForTrend
  };
}
