const CATEGORIES = new Set(['global', 'unhandled_rejection', 'api', 'ai', 'firebase', 'chunk']);
const SOURCES = new Set(['window', 'sync', 'auth', 'ai-service', 'food-search', 'exercise-media', 'chunk-recovery', 'feature-load']);
const SOURCE_ALIASES = new Map([
  ['onboarding-load', 'feature-load'],
  ['food_decode', 'sync'],
  ['food_history', 'sync']
]);
const DEDUPE_WINDOW_MS = 10 * 60 * 1000;
const RATE_WINDOW_MS = 60 * 1000;
const MAX_REPORTS_PER_WINDOW = 5;
const MAX_BUFFERED_REPORTS = 20;
const MAX_BATCH_SIZE = 10;
const MAX_RETRY_ATTEMPTS = 3;
const MAX_RETRY_DELAY_MS = 60_000;

const SECRET_CODE_PATTERN = /^(AIza|sk-[A-Za-z0-9]|gsk_|xox[baprs]-|ya29\.|ghp_|gho_|AKIA|eyJ[A-Za-z0-9_-]{10,})/i;

export function normalizeRuntimeErrorSource(source) {
  if (typeof source !== 'string') return '';
  return SOURCE_ALIASES.get(source) ?? source;
}

export function sanitizeRuntimeErrorCode(rawCode, fallback = 'Error') {
  if (typeof rawCode !== 'string') return fallback;
  if (!/^[A-Za-z0-9_./-]{1,64}$/.test(rawCode)) return fallback;
  if (SECRET_CODE_PATTERN.test(rawCode)) return fallback;
  return rawCode;
}

export function buildRuntimeErrorPayloads(reports, createReceivedAt = () => new Date()) {
  if (!Array.isArray(reports) || !reports.length) return [];
  const payloads = [];
  for (const item of reports) {
    const source = normalizeRuntimeErrorSource(item?.source);
    if (!item || !CATEGORIES.has(item.category) || !SOURCES.has(source)) continue;
    const rawOccurredAt = item.occurredAt instanceof Date
      ? item.occurredAt
      : new Date(item.occurredAt ?? Date.now());
    const occurredAt = Number.isNaN(rawOccurredAt.getTime()) ? new Date() : rawOccurredAt;
    const receivedAt = typeof createReceivedAt === 'function' ? createReceivedAt() : createReceivedAt;
    payloads.push({
      category: item.category,
      code: sanitizeRuntimeErrorCode(item.code),
      source,
      occurredAt,
      receivedAt
    });
  }
  return payloads;
}

export function createRuntimeErrorSink({
  writeLogs,
  getEpoch = () => 0,
  isEpochCurrent = () => true,
  isPreview = () => false
} = {}) {
  const committedReports = new WeakSet();
  return async (uid, reports) => {
    if (typeof uid !== 'string' || !uid || isPreview() || !Array.isArray(reports) || !reports.length) return;
    const epoch = getEpoch();
    if (!isEpochCurrent(epoch, uid)) return;
    const pendingReports = [];
    const payloads = [];
    for (const item of reports) {
      if (!item || typeof item !== 'object' || committedReports.has(item)) continue;
      const built = buildRuntimeErrorPayloads([item]);
      if (!built.length) continue;
      pendingReports.push(item);
      payloads.push(built[0]);
    }
    if (!payloads.length || typeof writeLogs !== 'function') return 0;
    const result = await writeLogs(uid, payloads);
    if (result && typeof result === 'object') {
      const failedSet = extractFailedBatchReportSet(pendingReports, result);
      pendingReports.forEach(item => {
        if (!failedSet.has(item)) committedReports.add(item);
      });
      if (failedSet.size) {
        return { failedReports: pendingReports.filter(item => failedSet.has(item)) };
      }
      return result;
    }
    pendingReports.forEach(item => committedReports.add(item));
    return result;
  };
}

function extractFailedBatchReportSet(batch, outcome) {
  const failed = new Set();
  if (!Array.isArray(batch) || !batch.length || !outcome || typeof outcome !== 'object') return failed;
  if (Array.isArray(outcome.failedReports)) {
    const rawFailed = new Set(outcome.failedReports);
    batch.forEach(item => {
      if (rawFailed.has(item)) failed.add(item);
    });
    return failed;
  }
  if (Array.isArray(outcome.failedIndices)) {
    const failedIdx = new Set(outcome.failedIndices);
    batch.forEach((item, index) => {
      if (failedIdx.has(index)) failed.add(item);
    });
    return failed;
  }
  if (Array.isArray(outcome.succeededIndices)) {
    const okIdx = new Set(outcome.succeededIndices);
    batch.forEach((item, index) => {
      if (!okIdx.has(index)) failed.add(item);
    });
    return failed;
  }
  if (Number.isInteger(outcome.committedCount) && outcome.committedCount > 0 && outcome.committedCount < batch.length) {
    batch.slice(outcome.committedCount).forEach(item => failed.add(item));
  }
  return failed;
}

export function createRuntimeErrorMonitor({
  sink,
  now = Date.now,
  isOnline = () => true,
  onSinkError = () => {},
  flushDelayMs = 10_000,
  maxRetryAttempts = MAX_RETRY_ATTEMPTS
} = {}) {
  const queue = [];
  const recent = [];
  const seen = new Map();
  const retryAttempts = new WeakMap();
  const retryLimit = Number.isInteger(maxRetryAttempts) && maxRetryAttempts >= 0
    ? maxRetryAttempts
    : MAX_RETRY_ATTEMPTS;
  let userId = null;
  let authEpoch = null;
  let sessionEpoch = 0;
  let timer = null;
  let flushPromise = null;

  const clearTimer = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };

  const nextScheduleDelay = () => {
    let highestRetry = 0;
    for (const item of queue) {
      const attempts = retryAttempts.get(item) || 0;
      if (attempts > highestRetry) highestRetry = attempts;
    }
    if (!highestRetry) return flushDelayMs;
    return Math.min(flushDelayMs * (2 ** (highestRetry - 1)), MAX_RETRY_DELAY_MS);
  };

  const scheduleFlush = () => {
    if (!userId || !sink || timer !== null || !isOnline()) return;
    timer = setTimeout(() => {
      timer = null;
      void flush();
    }, nextScheduleDelay());
  };

  const setSink = nextSink => {
    sink = typeof nextSink === 'function' ? nextSink : undefined;
    if (queue.length) scheduleFlush();
  };

  const setUser = (nextUserId, nextAuthEpoch = null) => {
    const next = typeof nextUserId === 'string' && nextUserId ? nextUserId : null;
    const nextEpoch = next === null ? null : nextAuthEpoch;
    if (next !== userId || nextEpoch !== authEpoch) {
      sessionEpoch += 1;
      clearTimer();
      queue.length = 0;
      recent.length = 0;
      seen.clear();
      userId = next;
      authEpoch = nextEpoch;
    }
    if (queue.length) scheduleFlush();
  };

  const requeueFailedBatch = failedItems => {
    const retryable = [];
    for (const item of failedItems) {
      if (!item || typeof item !== 'object') continue;
      const nextAttempts = (retryAttempts.get(item) || 0) + 1;
      if (nextAttempts <= retryLimit) {
        retryAttempts.set(item, nextAttempts);
        retryable.push(item);
      }
    }
    if (!retryable.length) return 0;
    const merged = [...retryable, ...queue];
    queue.length = 0;
    queue.push(...merged.slice(0, MAX_BUFFERED_REPORTS));
    return retryable.length;
  };

  const report = (error, { category, source } = {}) => {
    const normalizedSource = normalizeRuntimeErrorSource(source);
    if (!userId || !CATEGORIES.has(category) || !SOURCES.has(normalizedSource)) return false;

    const timestamp = now();
    for (const [key, seenAt] of seen) {
      if (timestamp - seenAt >= DEDUPE_WINDOW_MS) seen.delete(key);
    }
    while (recent.length && timestamp - recent[0] >= RATE_WINDOW_MS) recent.shift();
    if (recent.length >= MAX_REPORTS_PER_WINDOW) return false;

    let rawCode;
    try {
      rawCode = typeof error?.code === 'string' ? error.code
        : typeof error?.name === 'string' ? error.name
          : 'Error';
    } catch {
      rawCode = 'Error';
    }
    const code = sanitizeRuntimeErrorCode(rawCode);
    const key = `${category}:${normalizedSource}:${code}`;
    if (seen.has(key)) return false;

    seen.set(key, timestamp);
    recent.push(timestamp);
    queue.push({ category, code, source: normalizedSource, occurredAt: new Date(timestamp) });
    if (queue.length > MAX_BUFFERED_REPORTS) queue.shift();
    scheduleFlush();
    return true;
  };

  const flush = () => {
    if (!userId || !sink || !queue.length || !isOnline()) return Promise.resolve(false);
    if (flushPromise) return flushPromise;

    const batch = queue.splice(0, MAX_BATCH_SIZE);
    const batchUserId = userId;
    const batchAuthEpoch = authEpoch;
    const batchEpoch = sessionEpoch;
    flushPromise = Promise.resolve()
      .then(() => sink(batchUserId, batch))
      .then(outcome => {
        const failedSet = extractFailedBatchReportSet(batch, outcome);
        if (failedSet.size) {
          if (userId === batchUserId && authEpoch === batchAuthEpoch && sessionEpoch === batchEpoch) {
            requeueFailedBatch(batch.filter(item => failedSet.has(item)));
          }
          return false;
        }
        return true;
      })
      .catch(error => {
        try {
          onSinkError(error);
        } catch {
          // Monitoring failures must never affect application behavior.
        }
        if (userId === batchUserId && authEpoch === batchAuthEpoch && sessionEpoch === batchEpoch) {
          const failedSet = extractFailedBatchReportSet(batch, error);
          const toRequeue = failedSet.size ? batch.filter(item => failedSet.has(item)) : batch;
          requeueFailedBatch(toRequeue);
        }
        return false;
      })
      .finally(() => {
        flushPromise = null;
        if (queue.length) scheduleFlush();
      });
    return flushPromise;
  };

  const dispose = () => {
    sessionEpoch += 1;
    clearTimer();
    queue.length = 0;
    recent.length = 0;
    seen.clear();
    userId = null;
    authEpoch = null;
  };

  return { report, setSink, setUser, flush, dispose };
}

const monitor = createRuntimeErrorMonitor({
  isOnline: () => typeof navigator === 'undefined' || navigator.onLine,
  onSinkError: error => {
    const code = sanitizeRuntimeErrorCode(error?.code || error?.name || 'unknown', 'unknown');
    console.warn('Runtime error report could not be sent:', code);
  }
});

export const reportRuntimeError = (error, metadata) => monitor.report(error, metadata);
export const setRuntimeErrorSink = sink => monitor.setSink(sink);
export const setRuntimeErrorUser = (userId, authEpoch) => monitor.setUser(userId, authEpoch);

let initialized = false;
export function initRuntimeErrorMonitoring() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  window.addEventListener('error', event => {
    reportRuntimeError(event.error, { category: 'global', source: 'window' });
  });
  window.addEventListener('unhandledrejection', event => {
    reportRuntimeError(event.reason, { category: 'unhandled_rejection', source: 'window' });
  });
  window.addEventListener('online', () => { void monitor.flush(); });
  window.addEventListener('pagehide', () => { void monitor.flush(); });
}
