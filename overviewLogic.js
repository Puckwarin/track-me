import { addDays, fmtDate, isDateStr, localDateStr, parseLocal, round1, shiftMonth } from './util.js';
import { resolvedSleepHours } from './bodyStats.js';
import {
  computeWorkoutTotalMinutes,
  effortLevelToSessionRpe,
  formatIntensityBreakdown,
  summarizeWorkoutCollection
} from './workoutConstants.js';

const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : (Number.isFinite(Number(v)) ? Number(v) : 0));
const avgNums = arr => (arr.length ? arr.reduce((sum, x) => sum + x, 0) / arr.length : null);

export function buildMonthKeys(monthsCount = 6, today = localDateStr()) {
  const count = [3, 6, 12].includes(Number(monthsCount)) ? Number(monthsCount) : 6;
  const currentYm = String(today || localDateStr()).slice(0, 7);
  const out = [];
  for (let i = count - 1; i >= 0; i--) {
    out.push(shiftMonth(currentYm, -i));
  }
  return out;
}

export function formatShortMonthTh(ym) {
  try {
    return parseLocal(`${ym}-01`).toLocaleDateString('th-TH', { month: 'short', year: '2-digit' });
  } catch {
    return ym;
  }
}

export function aggregateMonthlyOverview({
  monthsCount = 6,
  today = localDateStr(),
  food = [],
  workouts = [],
  body = [],
  expenses = []
} = {}) {
  const monthKeys = buildMonthKeys(monthsCount, today);
  const buckets = Object.fromEntries(monthKeys.map(ym => [ym, {
    ym,
    label: formatShortMonthTh(ym),
    weights: [],
    sleepVals: [],
    stepsVals: [],
    waist: [],
    hip: [],
    bust: [],
    arm: [],
    thigh: [],
    foodByDay: new Map(),
    workoutCount: 0,
    workoutMinutes: 0,
    workoutKcal: 0,
    workoutRpe: [],
    workoutIntensity: { light: 0, moderate: 0, vigorous: 0 },
    expenseTotal: 0,
    incomeTotal: 0,
    expenseCount: 0
  }]));

  const BODY_CIRC_KEYS = ['waist', 'hip', 'bust', 'arm', 'thigh'];

  for (const row of body || []) {
    const date = String(row?.date || '');
    const ym = date.slice(0, 7);
    const b = buckets[ym];
    if (!b) continue;
    if (typeof row?.weight === 'number' && Number.isFinite(row.weight)) {
      b.weights.push({ date, weight: row.weight });
    }
    const sh = resolvedSleepHours(row);
    if (typeof sh === 'number' && Number.isFinite(sh) && sh >= 0) {
      b.sleepVals.push(sh);
    }
    if (typeof row?.steps === 'number' && Number.isFinite(row.steps) && row.steps >= 0) {
      b.stepsVals.push(Math.round(row.steps));
    }
    for (const k of BODY_CIRC_KEYS) {
      if (typeof row?.[k] === 'number' && Number.isFinite(row[k]) && row[k] > 0) {
        b[k].push({ date, val: row[k] });
      }
    }
  }

  for (const row of food || []) {
    const date = String(row?.date || '');
    const ym = date.slice(0, 7);
    const b = buckets[ym];
    if (!b || !date) continue;
    const prev = b.foodByDay.get(date) || { cal: 0, protein: 0 };
    prev.cal += num(row.calories);
    prev.protein += num(row.protein);
    b.foodByDay.set(date, prev);
  }

  for (const row of workouts || []) {
    const ym = String(row?.date || '').slice(0, 7);
    const b = buckets[ym];
    if (!b || row?.status === 'planned') continue;
    b.workoutCount += 1;
    b.workoutMinutes += Math.max(0, Math.round(computeWorkoutTotalMinutes(row)));
    b.workoutKcal += Math.max(0, Math.round(num(row.estKcal ?? row.caloriesBurn)));
    if (row?.intensity && Object.hasOwn(b.workoutIntensity, row.intensity)) {
      b.workoutIntensity[row.intensity] += 1;
    }
    const rpe = row?.sessionRpe != null ? Number(row.sessionRpe) : effortLevelToSessionRpe(row?.effortLevel);
    if (Number.isFinite(rpe) && rpe >= 1 && rpe <= 10) b.workoutRpe.push(rpe);
  }

  for (const row of expenses || []) {
    const ym = String(row?.date || '').slice(0, 7);
    const b = buckets[ym];
    if (!b) continue;
    if (row?.type === 'transfer') continue;
    const amount = Math.max(0, num(row.amount));
    if (row.type === 'income') {
      b.incomeTotal += amount;
    } else {
      b.expenseTotal += amount;
    }
    b.expenseCount += 1;
  }

  const latestSortedVal = list => {
    if (!list.length) return null;
    const sorted = list.slice().sort((a, c) => a.date.localeCompare(c.date));
    return round1(sorted[sorted.length - 1].val);
  };

  const months = monthKeys.map(ym => {
    const b = buckets[ym];
    const sortedWeights = b.weights.slice().sort((a, c) => a.date.localeCompare(c.date));
    const weightAvg = sortedWeights.length
      ? round1(sortedWeights.reduce((sum, x) => sum + x.weight, 0) / sortedWeights.length)
      : null;
    const weightLatest = sortedWeights.length ? round1(sortedWeights[sortedWeights.length - 1].weight) : null;

    const sleepDays = b.sleepVals.length;
    const sleepAvg = sleepDays ? round1(b.sleepVals.reduce((s, x) => s + x, 0) / sleepDays) : null;
    const stepsDays = b.stepsVals.length;
    const stepsTotal = stepsDays ? Math.round(b.stepsVals.reduce((s, x) => s + x, 0)) : 0;
    const stepsAvg = stepsDays ? Math.round(stepsTotal / stepsDays) : null;

    const foodDaysList = [...b.foodByDay.values()];
    const foodDays = foodDaysList.length;
    const calAvgPerLoggedDay = foodDays
      ? Math.round(foodDaysList.reduce((sum, d) => sum + d.cal, 0) / foodDays)
      : null;
    const proteinAvgPerLoggedDay = foodDays
      ? round1(foodDaysList.reduce((sum, d) => sum + d.protein, 0) / foodDays)
      : null;

    const expenseTotal = Math.round(b.expenseTotal);
    const incomeTotal = Math.round(b.incomeTotal);
    const workoutRpeSum = b.workoutRpe.reduce((a, x) => a + x, 0);
    const workoutRpeCount = b.workoutRpe.length;
    const workoutAvgRpe = workoutRpeCount ? round1(workoutRpeSum / workoutRpeCount) : null;

    return {
      ym,
      month: ym,
      label: b.label,
      weightAvg,
      weightLatest,
      weight: weightLatest,
      weightCount: sortedWeights.length,
      sleepAvg,
      sleepDays,
      stepsAvg,
      stepsTotal,
      stepsDays,
      waist: latestSortedVal(b.waist),
      hip: latestSortedVal(b.hip),
      bust: latestSortedVal(b.bust),
      arm: latestSortedVal(b.arm),
      thigh: latestSortedVal(b.thigh),
      foodDays,
      calAvgPerLoggedDay,
      avgKcal: calAvgPerLoggedDay,
      proteinAvgPerLoggedDay,
      workoutCount: b.workoutCount,
      workoutMinutes: b.workoutMinutes,
      workoutMin: b.workoutMinutes,
      workoutKcal: b.workoutKcal,
      workoutRpeSum,
      workoutRpeCount,
      workoutAvgRpe,
      workoutIntensity: b.workoutIntensity,
      workoutIntensityText: formatIntensityBreakdown(b.workoutIntensity),
      expenseTotal,
      incomeTotal,
      netTotal: incomeTotal - expenseTotal,
      net: incomeTotal - expenseTotal,
      expenseCount: b.expenseCount
    };
  });

  const weightMonths = months.filter(m => m.weightLatest !== null);
  const firstWeight = weightMonths[0]?.weightLatest ?? null;
  const latestWeight = weightMonths[weightMonths.length - 1]?.weightLatest ?? null;
  const weightChange = firstWeight !== null && latestWeight !== null && weightMonths.length >= 2
    ? round1(latestWeight - firstWeight)
    : null;

  const calMonths = months.filter(m => m.calAvgPerLoggedDay !== null);
  const totalLoggedDays = months.reduce((s, m) => s + m.foodDays, 0);
  const weightedCalSum = months.reduce((s, m) => s + (m.calAvgPerLoggedDay || 0) * m.foodDays, 0);
  const weightedProteinSum = months.reduce((s, m) => s + (m.proteinAvgPerLoggedDay || 0) * m.foodDays, 0);
  const avgCalPerDay = totalLoggedDays ? Math.round(weightedCalSum / totalLoggedDays) : null;
  const avgProteinPerDay = totalLoggedDays ? round1(weightedProteinSum / totalLoggedDays) : null;

  const totalSleepDays = months.reduce((s, m) => s + m.sleepDays, 0);
  const weightedSleepSum = months.reduce((s, m) => s + (m.sleepAvg || 0) * m.sleepDays, 0);
  const avgSleepHours = totalSleepDays ? round1(weightedSleepSum / totalSleepDays) : null;

  const totalStepsDays = months.reduce((s, m) => s + m.stepsDays, 0);
  const totalSteps = months.reduce((s, m) => s + m.stepsTotal, 0);
  const avgSteps = totalStepsDays ? Math.round(totalSteps / totalStepsDays) : null;

  const latestOf = key => {
    for (let i = months.length - 1; i >= 0; i -= 1) {
      if (months[i][key] != null) return months[i][key];
    }
    return null;
  };

  return {
    months,
    summary: {
      startYm: monthKeys[0],
      endYm: monthKeys[monthKeys.length - 1],
      latestWeight,
      weightChange,
      avgCalPerDay,
      avgProteinPerDay,
      avgSleepHours,
      avgSteps,
      latestWaist: latestOf('waist'),
      latestHip: latestOf('hip'),
      latestBust: latestOf('bust'),
      foodMonthCount: calMonths.length,
      totalLoggedDays,
      totalWorkouts: months.reduce((s, m) => s + m.workoutCount, 0),
      totalWorkoutMinutes: months.reduce((s, m) => s + m.workoutMinutes, 0),
      totalExpense: months.reduce((s, m) => s + m.expenseTotal, 0),
      totalIncome: months.reduce((s, m) => s + m.incomeTotal, 0)
    }
  };
}

export function aggregateDailyComparison({
  start,
  end,
  food = [],
  body = [],
  workouts = [],
  expenses = [],
  today = localDateStr()
} = {}) {
  if (!isDateStr(start) || !isDateStr(end) || start > end) return [];
  const rows = [];
  const byDate = new Map();
  let cur = start;
  let guard = 0;
  while (cur <= end && guard < 62) {
    let shortDate = cur;
    let dowLabel = '';
    try {
      const dt = parseLocal(cur);
      shortDate = dt.toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
      dowLabel = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'][dt.getDay()];
    } catch {}
    const entry = {
      date: cur,
      dayNum: Number(cur.slice(8, 10)),
      dowLabel,
      label: shortDate,
      shortDate,
      fullDate: fmtDate(cur),
      isFuture: cur > today,
      foodCount: 0,
      _calSum: 0,
      _pSum: 0,
      _cSum: 0,
      _fSum: 0,
      cal: null,
      avgKcal: null,
      protein: null,
      carbs: null,
      fat: null,
      _sleepVals: [],
      sleepHours: null,
      sleepAvg: null,
      steps: null,
      stepsAvg: null,
      weight: null,
      waist: null,
      hip: null,
      bust: null,
      arm: null,
      thigh: null,
      workoutCount: 0,
      workoutMinutes: 0,
      workoutKcal: 0,
      _rpeVals: [],
      workoutAvgRpe: null,
      workoutIntensity: { light: 0, moderate: 0, vigorous: 0 },
      workoutIntensityText: '',
      expenseTotal: 0,
      incomeTotal: 0,
      netTotal: 0,
      net: 0,
      financeCount: 0,
      hasAny: false
    };
    byDate.set(cur, entry);
    rows.push(entry);
    cur = addDays(cur, 1);
    guard += 1;
  }

  for (const r of Array.isArray(food) ? food : []) {
    const slot = byDate.get(String(r?.date || ''));
    if (!slot) continue;
    slot.foodCount += 1;
    slot._calSum += num(r.calories);
    slot._pSum += num(r.protein);
    slot._cSum += num(r.carbs);
    slot._fSum += num(r.fat);
  }

  for (const r of Array.isArray(body) ? body : []) {
    const slot = byDate.get(String(r?.date || ''));
    if (!slot) continue;
    for (const k of ['weight', 'waist', 'hip', 'bust', 'arm', 'thigh']) {
      if (typeof r?.[k] === 'number' && Number.isFinite(r[k]) && r[k] > 0) {
        slot[k] = round1(r[k]);
      }
    }
    const sh = resolvedSleepHours(r);
    if (typeof sh === 'number' && Number.isFinite(sh) && sh >= 0) {
      slot._sleepVals.push(sh);
    }
    if (typeof r?.steps === 'number' && Number.isFinite(r.steps) && r.steps >= 0) {
      slot.steps = Math.round(r.steps);
      slot.stepsAvg = slot.steps;
    }
  }

  for (const r of Array.isArray(workouts) ? workouts : []) {
    if (r?.status === 'planned') continue;
    const slot = byDate.get(String(r?.date || ''));
    if (!slot) continue;
    slot.workoutCount += 1;
    slot.workoutMinutes += Math.max(0, Math.round(computeWorkoutTotalMinutes(r)));
    slot.workoutKcal += Math.max(0, Math.round(num(r.estKcal ?? r.caloriesBurn)));
    if (r?.intensity && Object.hasOwn(slot.workoutIntensity, r.intensity)) {
      slot.workoutIntensity[r.intensity] += 1;
    }
    const rpe = r?.sessionRpe != null ? Number(r.sessionRpe) : effortLevelToSessionRpe(r?.effortLevel);
    if (Number.isFinite(rpe) && rpe >= 1 && rpe <= 10) slot._rpeVals.push(rpe);
  }

  for (const r of Array.isArray(expenses) ? expenses : []) {
    if (r?.type === 'transfer') continue;
    const slot = byDate.get(String(r?.date || ''));
    if (!slot) continue;
    const amount = Math.max(0, num(r.amount));
    if (r.type === 'income') slot.incomeTotal += amount;
    else slot.expenseTotal += amount;
    slot.financeCount += 1;
  }

  for (const slot of rows) {
    if (slot.foodCount > 0) {
      slot.cal = Math.round(slot._calSum);
      slot.avgKcal = slot.cal;
      slot.protein = round1(slot._pSum);
      slot.carbs = round1(slot._cSum);
      slot.fat = round1(slot._fSum);
    }
    if (slot._sleepVals.length) {
      slot.sleepHours = round1(slot._sleepVals.reduce((a, b) => a + b, 0) / slot._sleepVals.length);
      slot.sleepAvg = slot.sleepHours;
    }
    if (slot._rpeVals.length) {
      slot.workoutAvgRpe = round1(slot._rpeVals.reduce((a, b) => a + b, 0) / slot._rpeVals.length);
    }
    slot.workoutIntensityText = formatIntensityBreakdown(slot.workoutIntensity);
    slot.expenseTotal = Math.round(slot.expenseTotal);
    slot.incomeTotal = Math.round(slot.incomeTotal);
    slot.netTotal = slot.incomeTotal - slot.expenseTotal;
    slot.net = slot.netTotal;
    slot.hasAny = Boolean(
      slot.foodCount > 0 ||
      slot.sleepHours !== null ||
      slot.steps !== null ||
      slot.weight !== null ||
      slot.waist !== null ||
      slot.hip !== null ||
      slot.bust !== null ||
      slot.arm !== null ||
      slot.thigh !== null ||
      slot.workoutCount > 0 ||
      slot.financeCount > 0
    );
    delete slot._calSum;
    delete slot._pSum;
    delete slot._cSum;
    delete slot._fSum;
    delete slot._sleepVals;
    delete slot._rpeVals;
  }

  return rows;
}

export function summarizeFoodDays(food = [], { start = '', end = '', targetKcal = 1800 } = {}) {
  const byDay = new Map();
  for (const row of Array.isArray(food) ? food : []) {
    const d = String(row?.date || '');
    if (!d || (start && d < start) || (end && d > end)) continue;
    const prev = byDay.get(d) || { cal: 0, p: 0, n: 0 };
    prev.cal += num(row.calories);
    prev.p += num(row.protein);
    prev.n += 1;
    byDay.set(d, prev);
  }
  const days = [...byDay.values()].filter(x => x.n > 0);
  const loggedCount = days.length;
  const avgCal = loggedCount ? days.reduce((a, x) => a + x.cal, 0) / loggedCount : null;
  const avgP = loggedCount ? days.reduce((a, x) => a + x.p, 0) / loggedCount : null;
  const over = days.filter(x => x.cal > targetKcal * 1.1).length;
  const under = days.filter(x => x.cal < targetKcal * 0.8).length;
  return { byDay, loggedCount, avgCal, avgP, over, under };
}

export function summarizeFinanceRange(expenses = [], start, end) {
  const rows = (Array.isArray(expenses) ? expenses : []).filter(
    x => x && x.date >= start && x.date <= end && x.type !== 'transfer'
  );
  const income = rows.filter(x => x.type === 'income').reduce((a, x) => a + Math.max(0, num(x.amount)), 0);
  const expense = rows.filter(x => x.type !== 'income').reduce((a, x) => a + Math.max(0, num(x.amount)), 0);
  const cats = {};
  rows.filter(x => x.type !== 'income').forEach(x => {
    const cat = x.category || 'อื่น ๆ';
    cats[cat] = (cats[cat] || 0) + Math.max(0, num(x.amount));
  });
  const topCats = Object.entries(cats).sort((a, b) => b[1] - a[1]).slice(0, 3);
  return { count: rows.length, income, expense, net: income - expense, topCats };
}

export function summarizePeriodMetrics({
  start,
  end,
  prevStart = '',
  prevEnd = '',
  body = [],
  workouts = [],
  symptoms = [],
  period = []
} = {}) {
  const safeBody = Array.isArray(body) ? body : [];
  const weightInRange = (a, b) => safeBody
    .filter(r => r && typeof r.weight === 'number' && Number.isFinite(r.weight) && r.date >= a && r.date <= b)
    .sort((p, q) => p.date.localeCompare(q.date));

  const weightRecords = weightInRange(start, end);
  const prevWeightRecords = prevStart && prevEnd ? weightInRange(prevStart, prevEnd) : [];
  const weightAvg = avgNums(weightRecords.map(r => r.weight));
  const prevWeightAvg = avgNums(prevWeightRecords.map(r => r.weight));
  const weightDelta = weightAvg !== null && prevWeightAvg !== null
    ? round1(weightAvg - prevWeightAvg)
    : (weightRecords.length > 1 ? round1(weightRecords[weightRecords.length - 1].weight - weightRecords[0].weight) : null);
  const weightDeltaKind = weightAvg !== null && prevWeightAvg !== null
    ? 'vs_prev'
    : (weightRecords.length > 1 ? 'within_period' : 'none');

  const rangeBody = safeBody
    .filter(r => r && r.date >= start && r.date <= end)
    .slice()
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  const sleepVals = rangeBody
    .map(r => resolvedSleepHours(r))
    .filter(v => v !== null && Number.isFinite(v));
  const stepVals = rangeBody
    .map(r => (typeof r.steps === 'number' ? r.steps : null))
    .filter(v => v !== null && Number.isFinite(v));

  const measurements = {};
  for (const key of ['waist', 'hip', 'bust', 'arm', 'thigh']) {
    const list = rangeBody
      .map(r => r[key])
      .filter(v => typeof v === 'number' && Number.isFinite(v) && v > 0);
    const first = list.length ? round1(list[0]) : null;
    const last = list.length ? round1(list[list.length - 1]) : null;
    measurements[key] = {
      count: list.length,
      first,
      last,
      avg: list.length ? round1(avgNums(list)) : null,
      delta: list.length >= 2 ? round1(last - first) : null
    };
  }

  const doneWorkouts = (Array.isArray(workouts) ? workouts : []).filter(
    w => w && w.date >= start && w.date <= end && w.status !== 'planned'
  );
  const workoutSummary = summarizeWorkoutCollection(doneWorkouts);
  const intensityText = formatIntensityBreakdown(workoutSummary.byIntensity);
  const effortText = Object.entries(workoutSummary.byEffort).map(([lbl, n]) => `${lbl} ${n}`).join(' · ');
  const feelingText = Object.entries(workoutSummary.byFeeling).map(([lbl, n]) => `${lbl} ${n}`).join(' · ');
  const recoveryText = Object.entries(workoutSummary.byRecovery).map(([lbl, n]) => `${lbl} ${n}`).join(' · ');
  const evalText = [
    workoutSummary.avgSessionRpe != null ? `RPE เฉลี่ย ${workoutSummary.avgSessionRpe}/10` : '',
    effortText || feelingText,
    recoveryText ? `ฟื้นตัว: ${recoveryText}` : ''
  ].filter(Boolean).join(' · ');

  const symptomDays = (Array.isArray(symptoms) ? symptoms : []).filter(
    s => s && s.date >= start && s.date <= end && Object.values(s.symptoms || {}).some(v => v > 0)
  ).length;

  const periodRecords = (Array.isArray(period) ? period : []).filter(
    p => p && p.start && p.start <= end && (p.end || p.start) >= start
  );

  return {
    weight: {
      records: weightRecords,
      count: weightRecords.length,
      avg: weightAvg !== null ? round1(weightAvg) : null,
      prevAvg: prevWeightAvg !== null ? round1(prevWeightAvg) : null,
      delta: weightDelta,
      deltaKind: weightDeltaKind,
      first: weightRecords[0]?.weight ?? null,
      last: weightRecords[weightRecords.length - 1]?.weight ?? null
    },
    measurements,
    sleep: {
      vals: sleepVals,
      count: sleepVals.length,
      avg: avgNums(sleepVals) !== null ? round1(avgNums(sleepVals)) : null
    },
    steps: {
      vals: stepVals,
      count: stepVals.length,
      avg: avgNums(stepVals) !== null ? Math.round(avgNums(stepVals)) : null,
      total: Math.round(stepVals.reduce((a, b) => a + b, 0))
    },
    workouts: {
      list: doneWorkouts,
      summary: workoutSummary,
      intensityText,
      evalText
    },
    symptomDays,
    periodCount: periodRecords.length
  };
}

export const OVERVIEW_CACHE_KEY = 'trackme_overview_cache_v1';
export const OVERVIEW_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const OVERVIEW_CACHE_MAX_ENTRIES = 6;

export function compactFoodForOverview(foodList = []) {
  return (Array.isArray(foodList) ? foodList : [])
    .filter(r => r && typeof r.date === 'string' && r.date)
    .map(r => ({
      date: r.date,
      calories: num(r.calories),
      ...(r.protein != null ? { protein: num(r.protein) } : {})
    }));
}

function readOverviewCacheStore() {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(OVERVIEW_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeOverviewCacheStore(store) {
  if (typeof localStorage === 'undefined') return;
  try {
    const keys = Object.keys(store).sort((a, b) => (store[a]?.updatedAt || 0) - (store[b]?.updatedAt || 0));
    keys.slice(0, Math.max(0, keys.length - OVERVIEW_CACHE_MAX_ENTRIES)).forEach(k => delete store[k]);
    localStorage.setItem(OVERVIEW_CACHE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function readOverviewCache(uid, monthsCount, {
  today = localDateStr(),
  now = Date.now(),
  ttlMs = OVERVIEW_CACHE_TTL_MS
} = {}) {
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  if (!cleanUid) return null;
  const count = [3, 6, 12].includes(Number(monthsCount)) ? Number(monthsCount) : 6;
  const monthKeys = buildMonthKeys(count, today);
  const startYm = monthKeys[0];
  const endYm = monthKeys[monthKeys.length - 1];
  const store = readOverviewCacheStore();
  const entry = store[`${cleanUid}:${count}`];
  if (!entry || entry.startYm !== startYm || entry.endYm !== endYm || !Array.isArray(entry.food)) {
    return null;
  }
  const updatedAt = Number(entry.updatedAt) || 0;
  const fresh = updatedAt > 0 && (now - updatedAt) < ttlMs;
  return {
    startYm: entry.startYm,
    endYm: entry.endYm,
    updatedAt,
    fresh,
    food: entry.food,
    overviewSummary: entry.overviewSummary || null
  };
}

export function writeOverviewCache(uid, monthsCount, {
  today = localDateStr(),
  food = [],
  overviewSummary = null,
  now = Date.now()
} = {}) {
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  if (!cleanUid) return null;
  const count = [3, 6, 12].includes(Number(monthsCount)) ? Number(monthsCount) : 6;
  const monthKeys = buildMonthKeys(count, today);
  const entry = {
    startYm: monthKeys[0],
    endYm: monthKeys[monthKeys.length - 1],
    updatedAt: now,
    food: compactFoodForOverview(food),
    ...(overviewSummary ? { overviewSummary } : {})
  };
  const store = readOverviewCacheStore();
  store[`${cleanUid}:${count}`] = entry;
  writeOverviewCacheStore(store);
  return entry;
}

export function clearOverviewCacheForUid(uid) {
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  if (!cleanUid) return;
  const store = readOverviewCacheStore();
  const prefix = `${cleanUid}:`;
  let changed = false;
  for (const k of Object.keys(store)) {
    if (k.startsWith(prefix)) {
      delete store[k];
      changed = true;
    }
  }
  if (changed) writeOverviewCacheStore(store);
}
