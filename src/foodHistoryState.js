import { addDays, localDateStr } from './util.js';
import { buildFoodHistoryDateSummary } from './foodCalculations.js';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isIsoDate(value) {
  return ISO_DATE_RE.test(String(value || ''));
}

function dayEntriesFingerprint(entries) {
  const sorted = entries
    .map(r => [String(r?.id || ''), r])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  try {
    return JSON.stringify(sorted, (_k, v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : v));
  } catch {
    return null;
  }
}

export function mergeDateRanges(ranges = []) {
  const valid = ranges
    .filter(r => r && isIsoDate(r.from) && isIsoDate(r.to) && r.from <= r.to)
    .map(r => ({ from: r.from, to: r.to }))
    .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : (a.to < b.to ? -1 : a.to > b.to ? 1 : 0)));
  const merged = [];
  for (const seg of valid) {
    const last = merged[merged.length - 1];
    if (!last || addDays(last.to, 1) < seg.from) {
      merged.push({ ...seg });
    } else if (seg.to > last.to) {
      last.to = seg.to;
    }
  }
  return merged;
}

export function rangesCover(ranges = [], from = '', to = '') {
  if (!isIsoDate(from) || !isIsoDate(to) || from > to) return false;
  const merged = mergeDateRanges(ranges);
  return merged.some(seg => seg.from <= from && seg.to >= to);
}

export function findMissingDateRanges(ranges = [], from = '', to = '') {
  if (!isIsoDate(from) || !isIsoDate(to) || from > to) return [];
  const merged = mergeDateRanges(ranges);
  const missing = [];
  let cursor = from;
  for (const seg of merged) {
    if (seg.to < cursor) continue;
    if (seg.from > to) break;
    if (seg.from > cursor) {
      const gapEnd = addDays(seg.from, -1);
      if (cursor <= gapEnd) missing.push({ from: cursor, to: gapEnd < to ? gapEnd : to });
    }
    const nextCursor = addDays(seg.to, 1);
    if (nextCursor > cursor) cursor = nextCursor;
    if (cursor > to) break;
  }
  if (cursor <= to) missing.push({ from: cursor, to });
  return missing;
}

/**
 * Race-safe Food History range cache & request coordinator (WP2).
 * - Separates in-flight requests by session + range so pending A does not block B.
 * - Uses monotonically increasing sequence + forceFloorSeq so stale responses
 *   never overwrite newer forced refreshes or cross account/auth-epoch boundaries.
 * - Tracks merged coverage ranges to support overlapping date windows without refetching.
 */
export function createFoodHistoryController({
  fetchRange,
  getSession,
  isSessionCurrent,
  onChange = () => {},
  onError = () => {}
} = {}) {
  let activeUid = null;
  let activeEpoch = null;
  let recordsById = new Map();
  let recordSeqById = new Map();
  let coverage = [];
  let summary = new Map();
  let seq = 0;
  let forceFloorSeq = 0;
  let lastError = '';
  const inFlight = new Map();

  function clearInternal() {
    recordsById = new Map();
    recordSeqById = new Map();
    coverage = [];
    summary = new Map();
    inFlight.clear();
    lastError = '';
    forceFloorSeq = seq;
  }

  function syncSessionBoundary() {
    const sess = getSession?.() || {};
    const uid = sess.uid || null;
    const epoch = sess.epoch ?? null;
    if (uid !== activeUid || epoch !== activeEpoch) {
      activeUid = uid;
      activeEpoch = epoch;
      clearInternal();
    }
    return { uid, epoch };
  }

  function rebuildDerived() {
    const rows = [...recordsById.values()];
    summary = buildFoodHistoryDateSummary(rows);
    return rows;
  }

  function commitRows(rows, from, to, reqSeq, { replaceRange = false } = {}) {
    if (replaceRange) {
      for (const [id, rec] of recordsById.entries()) {
        const recDate = String(rec?.date || '');
        if (recDate >= from && recDate <= to && (recordSeqById.get(id) || 0) <= reqSeq) {
          recordsById.delete(id);
          recordSeqById.delete(id);
        }
      }
    }
    for (const row of rows || []) {
      const id = row?.id || `${row?.date || ''}:${row?.name || ''}:${Math.random().toString(36).slice(2, 8)}`;
      const prevSeq = recordSeqById.get(id) || 0;
      if (prevSeq <= reqSeq) {
        recordsById.set(id, { ...row, id });
        recordSeqById.set(id, reqSeq);
      }
    }
    coverage = mergeDateRanges([...coverage, { from, to }]);
    lastError = '';
    rebuildDerived();
  }

  function findCoveringInFlight(uid, epoch, from, to) {
    for (const entry of inFlight.values()) {
      if (entry.uid === uid && entry.epoch === epoch && entry.from <= from && entry.to >= to && entry.seq >= forceFloorSeq) {
        return entry;
      }
    }
    return null;
  }

  async function ensureRange(from, to, { force = false } = {}) {
    const { uid, epoch } = syncSessionBoundary();
    if (!uid || !isIsoDate(from) || !isIsoDate(to) || from > to) {
      return { status: 'skipped', rows: getRecords() };
    }

    if (!force && rangesCover(coverage, from, to)) {
      return { status: 'cached', rows: getRecords() };
    }

    if (!force) {
      const covering = findCoveringInFlight(uid, epoch, from, to);
      if (covering) return covering.promise;
    }

    const reqSeq = ++seq;
    const reqKey = `${uid}|${epoch}|${from}|${to}|${force ? `force:${reqSeq}` : 'std'}`;
    if (force) {
      // Any earlier non-force request returning after this force refresh is stale.
      forceFloorSeq = reqSeq;
    }

    const fetchFrom = from;
    const fetchTo = to;
    const targetRanges = force ? [{ from: fetchFrom, to: fetchTo }] : findMissingDateRanges(coverage, fetchFrom, fetchTo);
    const runRanges = targetRanges.length ? targetRanges : [{ from: fetchFrom, to: fetchTo }];

    // If a single contiguous missing gap exists, fetch just that gap; otherwise fetch the full requested span
    const reqFrom = runRanges.length === 1 ? runRanges[0].from : fetchFrom;
    const reqTo = runRanges.length === 1 ? runRanges[0].to : fetchTo;
    const mergedKey = `${uid}|${epoch}|${reqFrom}|${reqTo}|${force ? `force:${reqSeq}` : 'std'}`;
    if (!force && inFlight.has(mergedKey)) {
      return inFlight.get(mergedKey).promise;
    }

    let fetchPromise;
    try {
      fetchPromise = Promise.resolve(fetchRange(uid, reqFrom, reqTo));
    } catch (syncErr) {
      fetchPromise = Promise.reject(syncErr);
    }

    const promise = fetchPromise
      .then(snap => {
        if (!isSessionCurrent?.(epoch, uid)) return { status: 'stale-session', rows: [] };
        if (uid !== activeUid || epoch !== activeEpoch) return { status: 'stale-session', rows: [] };
        if (reqSeq < forceFloorSeq) return { status: 'stale-request', rows: getRecords() };
        const rows = (snap?.docs || []).map(d => ({
          id: d.id,
          ...(typeof d.data === 'function' ? d.data() : d)
        }));
        commitRows(rows, reqFrom, reqTo, reqSeq, { replaceRange: force });
        onChange({ rows: getRecords(), summary, from: reqFrom, to: reqTo });
        return { status: 'loaded', from: reqFrom, to: reqTo, rows: getRecords() };
      })
      .catch(err => {
        if (isSessionCurrent?.(epoch, uid) && uid === activeUid && epoch === activeEpoch && reqSeq >= forceFloorSeq) {
          lastError = err?.message || 'load_failed';
          onError(err, { from: reqFrom, to: reqTo });
        }
        return { status: 'error', error: err, rows: getRecords() };
      })
      .finally(() => {
        const entry = inFlight.get(mergedKey);
        if (entry?.promise === promise) inFlight.delete(mergedKey);
      });

    inFlight.set(mergedKey, { promise, seq: reqSeq, uid, epoch, from: reqFrom, to: reqTo, force });
    if (reqKey !== mergedKey) {
      // Nothing extra stored under reqKey so concurrent narrower queries re-check cleanly
    }
    return promise;
  }

  function applyDaySnapshot(date, list, { uid, epoch, notify = true } = {}) {
    if (!isIsoDate(date)) return false;
    if (uid !== undefined && epoch !== undefined && !isSessionCurrent?.(epoch, uid)) return false;
    syncSessionBoundary();
    if (uid && uid !== activeUid) return false;
    const prevDayRows = [];
    for (const rec of recordsById.values()) {
      if (rec?.date === date) prevDayRows.push(rec);
    }
    const prevSum = summary.get(date) || null;
    const prevFp = dayEntriesFingerprint(prevDayRows);

    const snapSeq = ++seq;
    // Remove previous records for this exact day that are not newer than snapSeq
    for (const [id, rec] of recordsById.entries()) {
      if (rec?.date === date && (recordSeqById.get(id) || 0) <= snapSeq) {
        recordsById.delete(id);
        recordSeqById.delete(id);
      }
    }
    for (const row of list || []) {
      const id = row?.id;
      if (!id) continue;
      recordsById.set(id, { ...row, id, date: row.date || date });
      recordSeqById.set(id, snapSeq);
    }
    const nextDayRows = [];
    for (const rec of recordsById.values()) {
      if (rec?.date === date) nextDayRows.push(rec);
    }
    const nextSum = buildFoodHistoryDateSummary(list || []).get(date) || null;
    if (nextSum) summary.set(date, nextSum);
    else summary.delete(date);

    const nextFp = dayEntriesFingerprint(nextDayRows);
    const sumChanged = JSON.stringify(prevSum) !== JSON.stringify(nextSum);
    const changed = prevFp === null || nextFp === null || prevFp !== nextFp || sumChanged;
    if (changed && notify) {
      onChange({ rows: getRecords(), summary, from: date, to: date, source: 'day-snapshot' });
    }
    return changed;
  }

  function invalidate({ date = '' } = {}) {
    if (date && isIsoDate(date)) {
      coverage = coverage.flatMap(seg => {
        if (date < seg.from || date > seg.to) return [seg];
        const parts = [];
        const before = addDays(date, -1);
        const after = addDays(date, 1);
        if (seg.from <= before) parts.push({ from: seg.from, to: before });
        if (after <= seg.to) parts.push({ from: after, to: seg.to });
        return parts;
      });
      return;
    }
    coverage = [];
    forceFloorSeq = ++seq;
  }

  function reset() {
    activeUid = null;
    activeEpoch = null;
    seq += 1;
    clearInternal();
  }

  function getRecords() {
    return [...recordsById.values()];
  }

  function getSummaryMap() {
    return summary;
  }

  function isLoading(from = '', to = '') {
    if (!inFlight.size) return false;
    if (!from || !to) return true;
    for (const entry of inFlight.values()) {
      if (entry.to >= from && entry.from <= to) return true;
    }
    return false;
  }

  return {
    ensureRange,
    applyDaySnapshot,
    invalidate,
    reset,
    getRecords,
    getSummaryMap,
    getCoverage: () => coverage.map(r => ({ ...r })),
    getLastError: () => lastError,
    isLoading
  };
}

/**
 * Stale-state guard for Food daily watchDay() subscriptions (WP3).
 */
export function createFoodDayGuard() {
  let seq = 0;
  let activeUid = null;
  let activeEpoch = null;
  let activeDate = '';
  let loading = false;
  let error = '';
  let unsub = null;

  function begin({ uid, epoch, date }) {
    const changedTarget = uid !== activeUid || epoch !== activeEpoch || date !== activeDate;
    seq += 1;
    const currentSeq = seq;
    if (typeof unsub === 'function') {
      try { unsub(); } catch { /* ignore unsubscribe errors */ }
      unsub = null;
    }
    activeUid = uid || null;
    activeEpoch = epoch ?? null;
    activeDate = date || '';
    if (changedTarget) {
      loading = true;
      error = '';
    } else {
      error = '';
    }
    return {
      seq: currentSeq,
      changedTarget,
      setUnsub(fn) {
        if (seq === currentSeq) {
          unsub = typeof fn === 'function' ? fn : null;
        } else if (typeof fn === 'function') {
          try { fn(); } catch { /* ignore stale unsub */ }
        }
      },
      isCurrent(checkEpoch, checkUid) {
        return seq === currentSeq
          && activeDate === date
          && activeUid === (checkUid ?? uid)
          && activeEpoch === (checkEpoch ?? epoch);
      },
      resolveSnapshot() {
        if (seq !== currentSeq) return false;
        loading = false;
        error = '';
        return true;
      },
      resolveError(message) {
        if (seq !== currentSeq) return false;
        loading = false;
        error = String(message || 'ไม่สามารถโหลดรายการอาหารได้');
        return true;
      }
    };
  }

  function reset() {
    seq += 1;
    if (typeof unsub === 'function') {
      try { unsub(); } catch { /* ignore */ }
      unsub = null;
    }
    activeUid = null;
    activeEpoch = null;
    activeDate = '';
    loading = false;
    error = '';
  }

  return {
    begin,
    reset,
    getActiveDate: () => activeDate,
    getSeq: () => seq,
    isLoading: () => loading,
    getError: () => error,
    canMutate: () => !loading && !error && Boolean(activeDate)
  };
}

/**
 * Build monthly calendar grid & stats for Food Monthly Calendar (WP1).
 * Handles varying month lengths (28/29/30/31) and leap years safely.
 */
export function buildFoodCalendarMonth(year, month, summaryMap = new Map(), today = localDateStr()) {
  const firstOfMonth = new Date(year, month, 1);
  const y = firstOfMonth.getFullYear();
  const m = firstOfMonth.getMonth();
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const firstWeekday = firstOfMonth.getDay();
  const pad2 = n => String(n).padStart(2, '0');
  const from = `${y}-${pad2(m + 1)}-01`;
  const to = `${y}-${pad2(m + 1)}-${pad2(daysInMonth)}`;

  let monthTitle = `${y}-${pad2(m + 1)}`;
  try {
    monthTitle = firstOfMonth.toLocaleDateString('th-TH', { month: 'long', year: 'numeric' });
  } catch { /* fallback above */ }

  let loggedDays = 0;
  let totalItems = 0;
  let totalCalories = 0;
  const days = [];

  for (let d = 1; d <= daysInMonth; d++) {
    const date = `${y}-${pad2(m + 1)}-${pad2(d)}`;
    const info = summaryMap?.get?.(date) || null;
    const count = info ? Number(info.count || 0) : 0;
    const calories = info ? Number(info.calories || 0) : 0;
    const hasData = count > 0;
    if (hasData) {
      loggedDays += 1;
      totalItems += count;
      totalCalories += calories;
    }
    days.push({
      date,
      dayNum: d,
      isToday: date === today,
      hasData,
      count,
      calories: Math.round(calories)
    });
  }

  return {
    year: y,
    month: m,
    from,
    to,
    firstWeekday,
    daysInMonth,
    monthTitle,
    loggedDays,
    totalItems,
    totalCalories: Math.round(totalCalories),
    avgCalories: loggedDays > 0 ? Math.round(totalCalories / loggedDays) : 0,
    days
  };
}

export function formatFoodCalendarJumpLabel(previewDate, today = localDateStr()) {
  return previewDate === today ? 'ดูวันนี้' : 'ดูวันที่นี้';
}
