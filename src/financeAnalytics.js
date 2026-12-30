import { addDays, daysBetween, fmtDate, isDateStr, localDateStr, mondayOf, monthEndDate, parseLocal, shiftMonth } from './util.js';
import { resolveExpenseDetail } from './expenseLogic.js';

export const FINANCE_PERIODS = [
  { key: 'today', label: 'วันนี้' },
  { key: 'week', label: 'สัปดาห์นี้' },
  { key: 'month', label: 'เดือนนี้' },
  { key: 'prev_month', label: 'เดือนก่อน' },
  { key: 'custom', label: 'กำหนดเอง' }
];

const DEMO_CATEGORY_LABELS = {
  food: 'อาหาร',
  drink: 'เครื่องดื่ม/คาเฟ่',
  cafe: 'เครื่องดื่ม/คาเฟ่',
  coffee: 'เครื่องดื่ม/คาเฟ่',
  shopping: 'ช้อปปิ้ง',
  transport: 'เดินทาง',
  bills: 'บิล/ค่าใช้จ่ายประจำ',
  health: 'สุขภาพ',
  pet: 'สัตว์เลี้ยง',
  household: 'ของใช้ในบ้าน',
  entertainment: 'บันเทิง',
  salary: 'เงินเดือน',
  freelance: 'รายได้เสริม',
  refund: 'โอนเข้า/คืนเงิน',
  investment: 'ลงทุน/ดอกเบี้ย',
  other: 'อื่น ๆ'
};

export const FINANCE_CAT_ICONS = {
  'อาหาร': '🍜',
  'เครื่องดื่ม/คาเฟ่': '☕',
  'ช้อปปิ้ง': '🛍️',
  'เดินทาง': '🚆',
  'รถยนต์/ภาษี': '🚗',
  'ค่าโทรศัพท์': '📱',
  'บิล/ค่าใช้จ่ายประจำ': '🧾',
  'สุขภาพ': '💊',
  'สัตว์เลี้ยง': '🐾',
  'ของใช้ในบ้าน': '🧺',
  'บันเทิง': '🎬',
  'เงินเดือน': '💼',
  'รายได้เสริม': '✨',
  'โอนเข้า/คืนเงิน': '🔄',
  'ลงทุน/ดอกเบี้ย': '📈',
  'โอนระหว่างบัญชี': '↔️',
  'อื่น ๆ': '💸'
};

const round2 = value => Math.round((Number(value) || 0) * 100) / 100;
const round1 = value => Math.round((Number(value) || 0) * 10) / 10;

function safeAmount(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return round2(n);
}

export function normalizeFinanceCategoryLabel(raw, type = 'expense') {
  if (type === 'transfer') return 'โอนระหว่างบัญชี';
  const trimmed = String(raw || '').trim();
  if (!trimmed) return 'อื่น ๆ';
  const lower = trimmed.toLowerCase();
  if (Object.hasOwn(DEMO_CATEGORY_LABELS, lower)) return DEMO_CATEGORY_LABELS[lower];
  return trimmed;
}

export function getFinanceCategoryIcon(category) {
  const label = normalizeFinanceCategoryLabel(category);
  return FINANCE_CAT_ICONS[label] || '💸';
}

export function getTransactionTitle(tx) {
  const detail = resolveExpenseDetail({
    merchant: tx?.merchant,
    payee: tx?.payee,
    title: tx?.title,
    note: tx?.note
  });
  if (detail) return detail;
  return normalizeFinanceCategoryLabel(tx?.category, tx?.type);
}

function formatShortDateTh(dateStr) {
  if (!isDateStr(dateStr)) return String(dateStr || '');
  try {
    return parseLocal(dateStr).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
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

export function formatMoneyTh(value, { forceDecimals = false } = {}) {
  const n = Number(value) || 0;
  const hasCents = forceDecimals || Math.abs(n % 1) > 0.004;
  return n.toLocaleString('th-TH', {
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2
  });
}

/**
 * Resolve a standardized finance period and its fair comparison period.
 * Returns `{ valid: false, error }` when custom dates are missing/invalid/reversed.
 */
export function resolveFinancePeriod(periodKey = 'month', {
  today = localDateStr(),
  selectedMonth = '',
  customStart = '',
  customEnd = ''
} = {}) {
  const safeToday = isDateStr(today) ? today : localDateStr();
  const key = FINANCE_PERIODS.some(p => p.key === periodKey) ? periodKey : 'month';

  if (key === 'today') {
    const prevDate = addDays(safeToday, -1);
    return {
      valid: true,
      key,
      label: 'วันนี้',
      rangeLabel: fmtDate(safeToday),
      start: safeToday,
      end: safeToday,
      compareStart: prevDate,
      compareEnd: prevDate,
      compareLabel: 'เมื่อวาน',
      days: 1,
      budgetMonth: safeToday.slice(0, 7),
      granularity: 'day_slots'
    };
  }

  if (key === 'week') {
    const start = mondayOf(safeToday);
    const end = addDays(start, 6);
    const elapsedDays = Math.min(7, Math.max(1, daysBetween(start, safeToday) + 1));
    const prevStart = addDays(start, -7);
    const prevCompareEnd = addDays(prevStart, elapsedDays - 1);
    const isFullWeek = elapsedDays === 7;
    return {
      valid: true,
      key,
      label: 'สัปดาห์นี้',
      rangeLabel: `${formatShortDateTh(start)} – ${formatShortDateTh(end)}`,
      start,
      end,
      compareStart: prevStart,
      compareEnd: isFullWeek ? addDays(prevStart, 6) : prevCompareEnd,
      compareLabel: isFullWeek
        ? 'สัปดาห์ก่อน'
        : `ช่วงเดียวกันสัปดาห์ก่อน (${formatShortDateTh(prevStart)}–${formatShortDateTh(prevCompareEnd)})`,
      days: elapsedDays,
      budgetMonth: safeToday.slice(0, 7),
      granularity: 'daily'
    };
  }

  if (key === 'prev_month') {
    const baseYm = /^\d{4}-\d{2}$/.test(selectedMonth) ? selectedMonth : safeToday.slice(0, 7);
    const ym = shiftMonth(baseYm, -1);
    const prevYm = shiftMonth(ym, -1);
    const start = `${ym}-01`;
    const end = monthEndDate(ym);
    const compareStart = `${prevYm}-01`;
    const compareEnd = monthEndDate(prevYm);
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
      days: Math.max(1, daysBetween(start, end) + 1),
      budgetMonth: ym,
      granularity: 'daily'
    };
  }

  if (key === 'custom') {
    if (!isDateStr(customStart) || !isDateStr(customEnd)) {
      return {
        valid: false,
        key,
        error: 'กรุณาเลือกวันที่เริ่มต้นและวันที่สิ้นสุดให้ครบถ้วน'
      };
    }
    if (customStart > customEnd) {
      return {
        valid: false,
        key,
        error: 'วันที่เริ่มต้นต้องไม่มากกว่าวันที่สิ้นสุด'
      };
    }
    const totalDays = Math.max(1, daysBetween(customStart, customEnd) + 1);
    if (totalDays > 731) {
      return {
        valid: false,
        key,
        error: 'เลือกช่วงเวลาได้สูงสุด 2 ปี (731 วัน) เพื่อให้กราฟอ่านง่าย'
      };
    }
    const compareEnd = addDays(customStart, -1);
    const compareStart = addDays(compareEnd, -(totalDays - 1));
    const isSameDay = customStart === customEnd;
    return {
      valid: true,
      key,
      label: 'กำหนดเอง',
      rangeLabel: isSameDay
        ? fmtDate(customStart)
        : `${formatShortDateTh(customStart)} – ${formatShortDateTh(customEnd)}`,
      start: customStart,
      end: customEnd,
      compareStart,
      compareEnd,
      compareLabel: isSameDay
        ? formatShortDateTh(compareStart)
        : `ช่วงก่อนหน้า ${totalDays} วัน (${formatShortDateTh(compareStart)}–${formatShortDateTh(compareEnd)})`,
      days: totalDays,
      budgetMonth: customEnd.slice(0, 7),
      granularity: totalDays === 1 ? 'day_slots' : totalDays <= 62 ? 'daily' : 'monthly'
    };
  }

  // Default: 'month'
  const ym = /^\d{4}-\d{2}$/.test(selectedMonth) ? selectedMonth : safeToday.slice(0, 7);
  const prevYm = shiftMonth(ym, -1);
  const start = `${ym}-01`;
  const end = monthEndDate(ym);
  const totalDaysInMonth = Math.max(1, daysBetween(start, end) + 1);
  const isCurrentMonth = ym === safeToday.slice(0, 7);
  const elapsedDays = isCurrentMonth
    ? Math.min(totalDaysInMonth, Math.max(1, daysBetween(start, safeToday) + 1))
    : totalDaysInMonth;
  const prevStart = `${prevYm}-01`;
  const prevEndFull = monthEndDate(prevYm);
  const prevDaysCount = Math.max(1, daysBetween(prevStart, prevEndFull) + 1);
  const compareEnd = isCurrentMonth && elapsedDays < totalDaysInMonth
    ? addDays(prevStart, Math.min(elapsedDays, prevDaysCount) - 1)
    : prevEndFull;
  const isPartialComparison = isCurrentMonth && elapsedDays < totalDaysInMonth;

  return {
    valid: true,
    key: 'month',
    label: isCurrentMonth ? 'เดือนนี้' : formatMonthShortTh(ym),
    rangeLabel: formatMonthLongTh(ym),
    start,
    end,
    compareStart: prevStart,
    compareEnd,
    compareLabel: isPartialComparison
      ? `ช่วงเดียวกันเดือนก่อน (${formatShortDateTh(prevStart)}–${formatShortDateTh(compareEnd)})`
      : formatMonthShortTh(prevYm),
    days: elapsedDays,
    budgetMonth: ym,
    granularity: 'daily'
  };
}

function summarizeRawTotals(rows) {
  let income = 0;
  let expense = 0;
  let incomeCount = 0;
  let expenseCount = 0;
  let transferCount = 0;

  for (const row of rows) {
    if (!row) continue;
    const amt = safeAmount(row.amount);
    if (row.type === 'transfer') {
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
  const net = round2(income - expense);
  return {
    income,
    expense,
    net,
    count: incomeCount + expenseCount,
    totalRows: rows.length,
    incomeCount,
    expenseCount,
    transferCount
  };
}

function calcDeltaPct(current, previous) {
  if (!Number.isFinite(previous) || previous <= 0) return null;
  return round1(((current - previous) / previous) * 100);
}

function buildTrendSeries(rows, period) {
  if (period.granularity === 'day_slots') {
    const slotDefs = [
      { key: '00-04', label: '00–04', startH: 0, endH: 3 },
      { key: '04-08', label: '04–08', startH: 4, endH: 7 },
      { key: '08-12', label: '08–12', startH: 8, endH: 11 },
      { key: '12-16', label: '12–16', startH: 12, endH: 15 },
      { key: '16-20', label: '16–20', startH: 16, endH: 19 },
      { key: '20-24', label: '20–24', startH: 20, endH: 23 }
    ];
    const hasTimes = rows.some(r => r && r.type !== 'transfer' && /^\d{2}:\d{2}/.test(String(r.time || '')));
    if (!hasTimes) {
      const totals = summarizeRawTotals(rows);
      return [{
        key: period.start,
        label: period.label,
        fullLabel: period.rangeLabel,
        income: totals.income,
        expense: totals.expense,
        net: totals.net,
        count: totals.count
      }];
    }
    const slots = slotDefs.map(def => ({
      key: def.key,
      label: def.label,
      fullLabel: `${period.rangeLabel} · ${def.label} น.`,
      income: 0,
      expense: 0,
      net: 0,
      count: 0,
      _startH: def.startH,
      _endH: def.endH
    }));
    const untimed = {
      key: 'untimed',
      label: 'ไม่ระบุ',
      fullLabel: `${period.rangeLabel} · ไม่ระบุเวลา`,
      income: 0,
      expense: 0,
      net: 0,
      count: 0
    };
    for (const r of rows) {
      if (!r || r.type === 'transfer') continue;
      const amt = safeAmount(r.amount);
      const match = /^(\d{2}):\d{2}/.exec(String(r.time || ''));
      const hour = match ? Number(match[1]) : -1;
      const target = hour >= 0 && hour <= 23
        ? slots.find(s => hour >= s._startH && hour <= s._endH) || untimed
        : untimed;
      if (r.type === 'income') target.income += amt;
      else target.expense += amt;
      target.count += 1;
    }
    const combined = untimed.count > 0 ? [...slots, untimed] : slots;
    return combined.map(s => {
      const income = round2(s.income);
      const expense = round2(s.expense);
      return {
        key: s.key,
        label: s.label,
        fullLabel: s.fullLabel,
        income,
        expense,
        net: round2(income - expense),
        count: s.count
      };
    });
  }

  if (period.granularity === 'monthly') {
    const startYm = period.start.slice(0, 7);
    const endYm = period.end.slice(0, 7);
    const buckets = [];
    const byYm = new Map();
    let curYm = startYm;
    let guard = 0;
    while (curYm <= endYm && guard < 36) {
      const entry = {
        key: curYm,
        label: formatMonthShortTh(curYm),
        fullLabel: formatMonthLongTh(curYm),
        income: 0,
        expense: 0,
        net: 0,
        count: 0
      };
      byYm.set(curYm, entry);
      buckets.push(entry);
      curYm = shiftMonth(curYm, 1);
      guard += 1;
    }
    for (const r of rows) {
      if (!r || r.type === 'transfer') continue;
      const slot = byYm.get(String(r.date || '').slice(0, 7));
      if (!slot) continue;
      const amt = safeAmount(r.amount);
      if (r.type === 'income') slot.income += amt;
      else slot.expense += amt;
      slot.count += 1;
    }
    return buckets.map(b => {
      const income = round2(b.income);
      const expense = round2(b.expense);
      return { ...b, income, expense, net: round2(income - expense) };
    });
  }

  // Daily granularity (<= 62 days)
  const buckets = [];
  const byDate = new Map();
  const totalDays = Math.max(1, daysBetween(period.start, period.end) + 1);
  let cur = period.start;
  let guard = 0;
  while (cur <= period.end && guard < 62) {
    let dow = '';
    try {
      dow = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'][parseLocal(cur).getDay()];
    } catch {}
    const entry = {
      key: cur,
      label: totalDays <= 7 ? dow : String(Number(cur.slice(8, 10))),
      fullLabel: fmtDate(cur),
      income: 0,
      expense: 0,
      net: 0,
      count: 0
    };
    byDate.set(cur, entry);
    buckets.push(entry);
    cur = addDays(cur, 1);
    guard += 1;
  }
  for (const r of rows) {
    if (!r || r.type === 'transfer') continue;
    const slot = byDate.get(String(r.date || ''));
    if (!slot) continue;
    const amt = safeAmount(r.amount);
    if (r.type === 'income') slot.income += amt;
    else slot.expense += amt;
    slot.count += 1;
  }
  return buckets.map(b => {
    const income = round2(b.income);
    const expense = round2(b.expense);
    return { ...b, income, expense, net: round2(income - expense) };
  });
}

function buildSpendingBreakdown(rows, totalExpense) {
  const byLabel = new Map();
  for (const r of rows) {
    if (!r || r.type === 'income' || r.type === 'transfer') continue;
    const amt = safeAmount(r.amount);
    if (amt <= 0) continue;
    const rawCat = String(r.category || 'อื่น ๆ').trim() || 'อื่น ๆ';
    const label = normalizeFinanceCategoryLabel(rawCat, 'expense');
    const prev = byLabel.get(label) || {
      category: label,
      rawCategories: new Set(),
      icon: getFinanceCategoryIcon(label),
      amount: 0,
      count: 0
    };
    prev.rawCategories.add(rawCat);
    prev.amount += amt;
    prev.count += 1;
    byLabel.set(label, prev);
  }
  return [...byLabel.values()]
    .map(item => {
      const amount = round2(item.amount);
      return {
        category: item.category,
        rawCategories: [...item.rawCategories],
        icon: item.icon,
        amount,
        count: item.count,
        sharePct: totalExpense > 0 ? round1((amount / totalExpense) * 100) : 0
      };
    })
    .sort((a, b) => b.amount - a.amount || b.count - a.count || a.category.localeCompare(b.category, 'th'));
}

function sortTransactionsDesc(rows) {
  return rows.slice().sort((a, b) => {
    const dateCmp = String(b?.date || '').localeCompare(String(a?.date || ''));
    if (dateCmp !== 0) return dateCmp;
    const timeCmp = String(b?.time || '').localeCompare(String(a?.time || ''));
    if (timeCmp !== 0) return timeCmp;
    return String(b?.createdAt || '').localeCompare(String(a?.createdAt || ''));
  });
}

function buildFinancialInsights({ period, summary, previous, breakdown, series }) {
  const insights = [];

  if (summary.count === 0) {
    return insights;
  }

  // 1. Top spending category
  if (summary.expense > 0 && breakdown.length > 0) {
    const top = breakdown[0];
    insights.push({
      id: 'top_category',
      tone: top.sharePct >= 50 ? 'warning' : 'info',
      title: `หมวดใช้จ่ายสูงสุด: ${top.category}`,
      detail: `ใช้ไป ฿${formatMoneyTh(top.amount)} จาก ${top.count} รายการ คิดเป็น ${top.sharePct}% ของรายจ่าย${period.label}`,
      metric: `${top.sharePct}%`
    });
  }

  // 2. Period-over-period expense comparison (only when previous period has data)
  if (previous.expense > 0) {
    const diff = round2(summary.expense - previous.expense);
    const pct = calcDeltaPct(summary.expense, previous.expense);
    if (summary.expense === 0) {
      insights.push({
        id: 'compare_prev',
        tone: 'positive',
        title: `ยังไม่มีรายจ่ายเทียบ${period.compareLabel}`,
        detail: `ช่วงก่อนมีรายจ่าย ฿${formatMoneyTh(previous.expense)} ใน${period.compareLabel}`,
        metric: '-100%'
      });
    } else if (Math.abs(pct) < 1) {
      insights.push({
        id: 'compare_prev',
        tone: 'neutral',
        title: `รายจ่ายใกล้เคียง${period.compareLabel}`,
        detail: `฿${formatMoneyTh(summary.expense)} เทียบกับ ฿${formatMoneyTh(previous.expense)}`,
        metric: '≈0%'
      });
    } else if (diff > 0) {
      insights.push({
        id: 'compare_prev',
        tone: pct >= 20 ? 'warning' : 'info',
        title: `รายจ่ายเพิ่มขึ้น ${pct}% เทียบ${period.compareLabel}`,
        detail: `เพิ่ม ฿${formatMoneyTh(diff)} (฿${formatMoneyTh(previous.expense)} → ฿${formatMoneyTh(summary.expense)})`,
        metric: `+${pct}%`
      });
    } else {
      insights.push({
        id: 'compare_prev',
        tone: 'positive',
        title: `รายจ่ายลดลง ${Math.abs(pct)}% เทียบ${period.compareLabel}`,
        detail: `ประหยัดลง ฿${formatMoneyTh(Math.abs(diff))} (฿${formatMoneyTh(previous.expense)} → ฿${formatMoneyTh(summary.expense)})`,
        metric: `${pct}%`
      });
    }
  }

  // 3. Expense-to-income ratio (only when income > 0)
  if (summary.income > 0) {
    const ratio = round1((summary.expense / summary.income) * 100);
    if (summary.expense > summary.income) {
      insights.push({
        id: 'income_ratio',
        tone: 'warning',
        title: `รายจ่ายสูงกว่ารายรับ (${ratio}%)`,
        detail: `เกินรายรับ ฿${formatMoneyTh(round2(summary.expense - summary.income))} ควรทบทวนหมวดที่ใช้จ่ายสูง`,
        metric: `${ratio}%`
      });
    } else {
      const savedPct = round1(100 - ratio);
      insights.push({
        id: 'income_ratio',
        tone: savedPct >= 20 ? 'positive' : 'info',
        title: `ใช้จ่ายไป ${ratio}% ของรายรับ`,
        detail: `คงเหลือสุทธิ ฿${formatMoneyTh(summary.net)} (${savedPct}% ของรายรับในช่วงนี้)`,
        metric: `${ratio}%`
      });
    }
  } else if (summary.expense > 0) {
    insights.push({
      id: 'missing_income',
      tone: 'neutral',
      title: `ยังไม่มีรายรับบันทึกใน${period.label}`,
      detail: 'บันทึกรายรับเพื่อดูสัดส่วนรายจ่ายต่อรายรับและยอดคงเหลือที่แม่นยำขึ้น',
      metric: null
    });
  }

  // 4. Half-period spending trend (only when >= 2 active buckets in a multi-bucket series)
  const activeBuckets = series.filter(b => b.expense > 0);
  if (series.length >= 4 && activeBuckets.length >= 2) {
    const mid = Math.floor(series.length / 2);
    const firstHalf = round2(series.slice(0, mid).reduce((s, b) => s + b.expense, 0));
    const secondHalf = round2(series.slice(mid).reduce((s, b) => s + b.expense, 0));
    if (firstHalf > 0 && secondHalf > 0) {
      const trendPct = calcDeltaPct(secondHalf, firstHalf);
      if (trendPct !== null && Math.abs(trendPct) >= 15) {
        const rising = trendPct > 0;
        insights.push({
          id: 'spending_trend',
          tone: rising ? 'warning' : 'positive',
          title: rising ? 'แนวโน้มรายจ่ายช่วงหลังสูงขึ้น' : 'แนวโน้มรายจ่ายช่วงหลังชะลอลง',
          detail: `ครึ่งแรก ฿${formatMoneyTh(firstHalf)} เทียบครึ่งหลัง ฿${formatMoneyTh(secondHalf)} (${rising ? '+' : ''}${trendPct}%)`,
          metric: `${rising ? '+' : ''}${trendPct}%`
        });
      }
    }
  }

  // 5. Concentration observation / actionable aid
  if (breakdown.length >= 2 && summary.expense > 0) {
    const top2Sum = round2(breakdown[0].amount + breakdown[1].amount);
    const top2Pct = round1((top2Sum / summary.expense) * 100);
    if (top2Pct >= 70 && breakdown[0].sharePct < 50) {
      insights.push({
        id: 'concentration',
        tone: 'info',
        title: 'รายจ่ายกระจุกใน 2 หมวดหลัก',
        detail: `${breakdown[0].category} และ ${breakdown[1].category} รวมกัน ฿${formatMoneyTh(top2Sum)} (${top2Pct}%)`,
        metric: `${top2Pct}%`
      });
    }
  }

  return insights.slice(0, 5);
}

/**
 * Pure analytics builder for the Personal Finance Dashboard.
 * Callers must pass only the active account's records.
 */
export function buildFinanceDashboardData(records = [], {
  periodKey = 'month',
  today = localDateStr(),
  selectedMonth = '',
  customStart = '',
  customEnd = '',
  recentLimit = 6
} = {}) {
  const period = resolveFinancePeriod(periodKey, { today, selectedMonth, customStart, customEnd });
  if (!period.valid) {
    return {
      valid: false,
      period,
      error: period.error
    };
  }

  const safeRecords = Array.isArray(records) ? records : [];
  const inPeriod = safeRecords.filter(r => r && isDateStr(r.date) && r.date >= period.start && r.date <= period.end);
  const inPrevPeriod = safeRecords.filter(
    r => r && isDateStr(r.date) && r.date >= period.compareStart && r.date <= period.compareEnd
  );

  const rawSummary = summarizeRawTotals(inPeriod);
  const rawPrev = summarizeRawTotals(inPrevPeriod);

  const savingsRatePct = rawSummary.income > 0
    ? round1(((rawSummary.income - rawSummary.expense) / rawSummary.income) * 100)
    : null;
  const expenseToIncomeRatioPct = rawSummary.income > 0
    ? round1((rawSummary.expense / rawSummary.income) * 100)
    : null;
  const avgDailyExpense = period.days > 0
    ? round2(rawSummary.expense / period.days)
    : 0;

  const summary = {
    ...rawSummary,
    savingsRatePct,
    expenseToIncomeRatioPct,
    avgDailyExpense,
    daysInScope: period.days
  };

  const previous = {
    ...rawPrev,
    label: period.compareLabel,
    incomeDelta: round2(rawSummary.income - rawPrev.income),
    incomeDeltaPct: calcDeltaPct(rawSummary.income, rawPrev.income),
    expenseDelta: round2(rawSummary.expense - rawPrev.expense),
    expenseDeltaPct: calcDeltaPct(rawSummary.expense, rawPrev.expense),
    netDelta: round2(rawSummary.net - rawPrev.net)
  };

  const series = buildTrendSeries(inPeriod, period);
  const spendingBreakdown = buildSpendingBreakdown(inPeriod, rawSummary.expense);
  const sortedPeriod = sortTransactionsDesc(inPeriod);
  const recentTransactions = sortedPeriod.slice(0, Math.max(1, recentLimit)).map(tx => {
    const categoryLabel = normalizeFinanceCategoryLabel(tx.category, tx.type);
    return {
      ...tx,
      title: getTransactionTitle(tx),
      categoryLabel,
      icon: getFinanceCategoryIcon(categoryLabel)
    };
  });

  const insights = buildFinancialInsights({
    period,
    summary,
    previous,
    breakdown: spendingBreakdown,
    series
  });

  return {
    valid: true,
    period,
    summary,
    previous,
    series,
    spendingBreakdown,
    recentTransactions,
    totalInPeriod: sortedPeriod.length,
    insights,
    hasAnyData: rawSummary.totalRows > 0
  };
}
