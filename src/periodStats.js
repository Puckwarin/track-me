import { addDays, daysBetween } from './util.js';
import { state } from './state.js';
import { clearScopedPeriodDismissed } from './storageIsolation.js';

export const REMIND_OPTIONS = [
  [-1, 'ปิดแจ้งเตือน'],
  [0, 'วันครบกำหนด'],
  [1, 'ล่วงหน้า 1 วัน'],
  [2, 'ล่วงหน้า 2 วัน'],
  [3, 'ล่วงหน้า 3 วัน'],
  [7, 'ล่วงหน้า 1 สัปดาห์ (7 วัน)'],
  [14, 'ล่วงหน้า 2 สัปดาห์ (14 วัน)'],
  [30, 'ล่วงหน้า 1 เดือน'],
  [60, 'ล่วงหน้า 2 เดือน']
];

export const remindLabel = d => REMIND_OPTIONS.find(x => x[0] === Number(d))?.[1] || `ล่วงหน้า ${d} วัน`;

export function getPeriodRemindDays() {
  if (typeof localStorage === 'undefined') return -1;
  const v2 = localStorage.getItem('period_remind_days');
  if (v2 !== null) {
    const n = Number(v2);
    return Number.isFinite(n) ? n : -1;
  }
  const legacy = localStorage.getItem('remind_days');
  if (legacy === '1' || legacy === '2' || legacy === '3') return Number(legacy);
  return -1;
}

export function setPeriodRemindDays(val) {
  const n = Number(val);
  const safe = Number.isFinite(n) ? n : -1;
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('period_remind_days', String(safe));
    localStorage.setItem('remind_days', safe > 0 ? String(safe) : '0');
  }
  clearScopedPeriodDismissed(state.uid);
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new Event('trackme:reminders'));
  }
}

export function periodStats(items) {
  const asc = (items || []).filter(i => i?.start).slice().sort((a, b) => a.start.localeCompare(b.start));
  if (!asc.length) return null;
  const last = asc[asc.length - 1];
  const cycles = [];
  for (let i = 1; i < asc.length; i++) cycles.push(daysBetween(asc[i - 1].start, asc[i].start));
  const avg = a => Math.round(a.reduce((x, y) => x + y, 0) / a.length);
  const recent = cycles.slice(-6);
  const avgCycle = recent.length ? avg(recent) : null;
  const durs = asc.filter(i => i.end).map(i => daysBetween(i.start, i.end) + 1).slice(-6);
  const avgDur = durs.length ? avg(durs) : null;
  return {
    lastStart: last.start,
    lastEnd: last.end || null,
    avgCycle,
    avgDur,
    next: avgCycle ? addDays(last.start, avgCycle) : null,
    count: asc.length
  };
}

/**
 * Predicts an end date for an ongoing (open) period record using recent completed history
 * (up to last 6 valid cycles with duration 1–20 days), falling back to defaultDays (5).
 * Never mutates past records and clearly marks whether the value is actual, history, or default.
 */
export function predictPeriodEndDate(record, items = [], { defaultDays = 5 } = {}) {
  if (!record?.start) {
    return { actualEnd: null, predictedEnd: null, predictedDurationDays: null, source: 'none' };
  }
  if (record.end && record.end >= record.start) {
    return {
      actualEnd: record.end,
      predictedEnd: null,
      predictedDurationDays: daysBetween(record.start, record.end) + 1,
      source: 'actual'
    };
  }
  const completedDurs = (items || [])
    .filter(p => p && p.id !== record.id && p.start && p.end && p.end >= p.start)
    .sort((a, b) => a.start.localeCompare(b.start))
    .map(p => daysBetween(p.start, p.end) + 1)
    .filter(d => Number.isFinite(d) && d >= 1 && d <= 20)
    .slice(-6);
  const safeDefault = Number.isInteger(defaultDays) && defaultDays >= 1 && defaultDays <= 20 ? defaultDays : 5;
  const usedHistory = completedDurs.length > 0;
  const durationDays = usedHistory
    ? Math.round(completedDurs.reduce((a, b) => a + b, 0) / completedDurs.length)
    : safeDefault;
  return {
    actualEnd: null,
    predictedEnd: addDays(record.start, durationDays - 1),
    predictedDurationDays: durationDays,
    source: usedHistory ? 'history' : 'default'
  };
}
