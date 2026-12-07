export const MAX_BATCH_OPS = 400;

export class SessionTransitionError extends Error {
  constructor(message = 'Session changed while saving data') {
    super(message);
    this.name = 'AbortError';
    this.code = 'auth/session-transition';
  }
}

export function isSessionTransitionError(err) {
  return Boolean(
    err &&
    (err.name === 'AbortError' || err.code === 'auth/session-transition')
  );
}

export function createSubmitLock() {
  const active = new Map();
  return {
    isLocked: key => active.has(String(key)),
    run: (key, fn) => runWithSubmitLock(active, key, fn),
    clear: () => active.clear()
  };
}

export async function runWithSubmitLock(lockMap, key, fn) {
  const lockKey = String(key);
  if (lockMap.has(lockKey)) {
    return { locked: true, skipped: true, value: undefined };
  }
  const token = {};
  lockMap.set(lockKey, token);
  try {
    const value = await fn();
    return { locked: false, skipped: false, value };
  } finally {
    if (lockMap.get(lockKey) === token) lockMap.delete(lockKey);
  }
}

function normalizeOpEntry(entry) {
  if (typeof entry === 'function') {
    return [{ cost: 1, apply: entry }];
  }
  if (!entry || typeof entry !== 'object') {
    throw new TypeError('Batch operation entry must be a function or operation descriptor');
  }
  if (Array.isArray(entry.ops) && entry.ops.length > 0) {
    if (entry.ops.some(fn => typeof fn !== 'function')) {
      throw new TypeError('Batch operation group must contain only op functions');
    }
    const ops = entry.ops;
    return [{
      cost: ops.length,
      apply: batch => {
        for (const op of ops) op(batch);
      },
      _subOps: ops
    }];
  }
  if (typeof entry.apply === 'function') {
    const rawCost = Number(entry.cost);
    const cost = Number.isInteger(rawCost) && rawCost > 0 ? rawCost : 1;
    const subOps = Array.isArray(entry._subOps) ? entry._subOps : null;
    if (subOps && (subOps.length !== cost || subOps.some(op => typeof op !== 'function'))) {
      throw new TypeError('Batch operation _subOps must contain one op function per operation cost');
    }
    return [{ cost, apply: entry.apply, ...(subOps ? { _subOps: subOps } : {}) }];
  }
  if (entry.type && entry.ref) {
    const rawCost = Number(entry.cost);
    const cost = Number.isInteger(rawCost) && rawCost > 0 ? rawCost : 1;
    if (entry.type === 'set') {
      return [{
        cost,
        apply: batch => (entry.options ? batch.set(entry.ref, entry.data, entry.options) : batch.set(entry.ref, entry.data))
      }];
    }
    if (entry.type === 'update') {
      return [{
        cost,
        apply: batch => batch.update(entry.ref, entry.data)
      }];
    }
    if (entry.type === 'delete') {
      return [{
        cost,
        apply: batch => batch.delete(entry.ref)
      }];
    }
  }
  throw new TypeError('Batch operation descriptor requires apply(), ops[], or valid { type, ref }');
}

export function chunkBatchOperations(operations = [], maxOps = MAX_BATCH_OPS) {
  const safeMaxOps = Math.max(1, Math.min(MAX_BATCH_OPS, Math.floor(Number(maxOps) || MAX_BATCH_OPS)));
  const normalized = [];
  for (const raw of operations) {
    const entries = normalizeOpEntry(raw);
    for (const item of entries) {
      if (item.cost > safeMaxOps && Array.isArray(item._subOps)) {
        for (const subOp of item._subOps) {
          normalized.push({ cost: 1, apply: subOp });
        }
      } else if (item.cost > safeMaxOps) {
        throw new RangeError(`Batch operation cost ${item.cost} exceeds the maximum of ${safeMaxOps} and cannot be split`);
      } else {
        normalized.push({ cost: item.cost, apply: item.apply });
      }
    }
  }

  const chunks = [];
  let currentItems = [];
  let currentOps = 0;

  for (const item of normalized) {
    if (currentOps > 0 && currentOps + item.cost > safeMaxOps) {
      chunks.push({ items: currentItems, opCount: currentOps });
      currentItems = [];
      currentOps = 0;
    }
    currentItems.push(item);
    currentOps += item.cost;
  }

  if (currentItems.length > 0) {
    chunks.push({ items: currentItems, opCount: currentOps });
  }

  return chunks;
}

function attachBatchMeta(err, meta) {
  if (err && typeof err === 'object') {
    try {
      err.batchMeta = meta;
    } catch {}
  }
  return err;
}

export async function commitChunkedOperations(
  operations = [],
  {
    dbInstance = null,
    createBatch = null,
    maxOps = MAX_BATCH_OPS,
    isCurrent = null,
    onChunkCommitted = null
  } = {}
) {
  if (typeof isCurrent === 'function' && !isCurrent()) {
    throw new SessionTransitionError();
  }

  const chunks = chunkBatchOperations(operations, maxOps);
  const totalOps = chunks.reduce((sum, c) => sum + c.opCount, 0);
  if (chunks.length === 0) {
    return { chunks: 0, totalOps: 0, committedOps: 0 };
  }

  let firestoreWriteBatch = null;
  if (typeof createBatch !== 'function') {
    if (!dbInstance) {
      throw new Error('commitChunkedOperations requires dbInstance or createBatch');
    }
    ({ writeBatch: firestoreWriteBatch } = await import('firebase/firestore'));
  }

  const batchFactory = typeof createBatch === 'function'
    ? createBatch
    : () => firestoreWriteBatch(dbInstance);

  let committedOps = 0;
  for (let chunkIndex = 0; chunkIndex < chunks.length; chunkIndex++) {
    if (typeof isCurrent === 'function' && !isCurrent()) {
      throw attachBatchMeta(new SessionTransitionError(), {
        committedOps,
        totalOps,
        failedChunkIndex: chunkIndex,
        totalChunks: chunks.length
      });
    }

    const chunk = chunks[chunkIndex];
    const batch = batchFactory();
    for (const item of chunk.items) {
      item.apply(batch);
    }

    try {
      await batch.commit();
    } catch (err) {
      throw attachBatchMeta(err, {
        committedOps,
        totalOps,
        failedChunkIndex: chunkIndex,
        totalChunks: chunks.length
      });
    }

    committedOps += chunk.opCount;
    if (typeof onChunkCommitted === 'function') {
      await onChunkCommitted({
        chunkIndex,
        totalChunks: chunks.length,
        chunkOps: chunk.opCount,
        committedOps,
        totalOps
      });
    }
    if (typeof isCurrent === 'function' && !isCurrent() && chunkIndex + 1 < chunks.length) {
      throw attachBatchMeta(new SessionTransitionError(), {
        committedOps,
        totalOps,
        failedChunkIndex: chunkIndex + 1,
        totalChunks: chunks.length
      });
    }
  }

  return {
    chunks: chunks.length,
    totalOps,
    committedOps
  };
}

export function canonicalImportValue(value, { omitKeys = [] } = {}) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? Number(value.toFixed(4)) : 0;
  }
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    return value.trim().replace(/\s+/g, ' ');
  }
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.toISOString() : '';
  }
  if (Array.isArray(value)) {
    return value.map(item => canonicalImportValue(item, { omitKeys }));
  }
  if (typeof value === 'object') {
    const omit = new Set(omitKeys);
    const out = {};
    const keys = Object.keys(value).sort();
    for (const key of keys) {
      if (omit.has(key)) continue;
      const v = value[key];
      if (v === undefined) continue;
      out[key] = canonicalImportValue(v, { omitKeys });
    }
    return out;
  }
  return String(value);
}

export function stableHashPair(input) {
  const str = String(input ?? '');
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 = Math.imul(h2 ^ (code + i + 1), 0x85ebca6b);
    h2 ^= h2 >>> 13;
  }
  const p1 = (h1 >>> 0).toString(36).padStart(7, '0');
  const p2 = (h2 >>> 0).toString(36).padStart(7, '0');
  return `${p1}${p2}`;
}

export function buildDeterministicImportId({
  prefix = 'imp',
  sourceIdentity = 'import',
  normalizedContent = '',
  occurrenceIndex = 1
} = {}) {
  const safePrefix = String(prefix || 'imp')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 12) || 'imp';
  const safeSource = String(sourceIdentity || 'import').trim().toLowerCase() || 'import';
  const safeOcc = Math.max(1, Math.floor(Number(occurrenceIndex) || 1));
  const payload = JSON.stringify({
    s: safeSource,
    c: normalizedContent,
    n: safeOcc
  });
  return `${safePrefix}_${stableHashPair(payload)}`;
}

export function assignDeterministicImportIds(
  records = [],
  {
    prefix = 'imp',
    sourceIdentity = 'import',
    normalizeRecord = rec => canonicalImportValue(rec, { omitKeys: ['id', 'createdAt', 'updatedAt'] })
  } = {}
) {
  const contentOccurrences = new Map();
  return records.map(record => {
    const normalizedContent = normalizeRecord(record);
    const contentKey = JSON.stringify(normalizedContent);
    const occurrenceIndex = (contentOccurrences.get(contentKey) || 0) + 1;
    contentOccurrences.set(contentKey, occurrenceIndex);
    const id = buildDeterministicImportId({
      prefix,
      sourceIdentity,
      normalizedContent,
      occurrenceIndex
    });
    return {
      id,
      record,
      normalizedContent,
      contentKey,
      occurrenceIndex
    };
  });
}

export function planSafeImportWrites(
  records = [],
  {
    prefix = 'imp',
    sourceIdentity = 'import',
    normalizeRecord = rec => canonicalImportValue(rec, { omitKeys: ['id', 'createdAt', 'updatedAt'] }),
    existingDocs = [],
    legacyMatcher = null
  } = {}
) {
  const assigned = assignDeterministicImportIds(records, {
    prefix,
    sourceIdentity,
    normalizeRecord
  });

  const existingById = new Map();
  for (const doc of existingDocs || []) {
    if (doc?.id) existingById.set(String(doc.id), doc);
  }

  const toWrite = [];
  const toSkipExisting = [];
  const toSkipLegacy = [];
  const collisions = [];

  for (const entry of assigned) {
    const existing = existingById.get(entry.id);
    if (existing) {
      const existingContentKey = JSON.stringify(normalizeRecord(existing));
      if (existingContentKey === entry.contentKey) {
        toSkipExisting.push({
          ...entry,
          existingDoc: existing,
          reason: 'already-exists-same-content'
        });
      } else {
        collisions.push({
          ...entry,
          existingDoc: existing,
          reason: 'id-collision-different-content'
        });
      }
      continue;
    }

    if (typeof legacyMatcher === 'function') {
      const legacyMatch = legacyMatcher(entry.record, existingDocs || [], entry);
      if (legacyMatch) {
        toSkipLegacy.push({
          ...entry,
          matchedDoc: legacyMatch,
          reason: 'legacy-doc-match'
        });
        continue;
      }
    }

    toWrite.push(entry);
  }

  return {
    assigned,
    toWrite,
    toSkipExisting,
    toSkipLegacy,
    collisions,
    summary: {
      total: assigned.length,
      writeCount: toWrite.length,
      skippedExistingCount: toSkipExisting.length,
      skippedLegacyCount: toSkipLegacy.length,
      collisionCount: collisions.length
    }
  };
}
