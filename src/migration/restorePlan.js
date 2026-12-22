import { SCHEMA_V1 } from './schema/v1.js';
import { previewBackupRestore } from './backupRestore.js';
import { validateRecordDetailed } from './migrationValidator.js';

const approvedPlans = new WeakMap();
const executionStates = new WeakMap();
const privilegedFields = new Set(['uid', 'ownerUid', 'ownerId', 'userId', 'documentPath', 'collection', 'path']);

function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

function canonicalData(collection, record) {
  const entity = SCHEMA_V1.entities[collection];
  if (!entity) return null;
  const output = {};
  for (const field of Object.keys(entity.fields)) {
    if (Object.hasOwn(record, field) && field !== 'id' && field !== 'schemaVersion' && !privilegedFields.has(field)) output[field] = sanitizeValue(deepClone(record[field]));
  }
  for (const field of privilegedFields) if (Object.hasOwn(output, field)) delete output[field];
  return output;
}

function sanitizeValue(value) {
  if (Array.isArray(value)) return value.map(sanitizeValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).filter(([key]) => !privilegedFields.has(key)).map(([key, nested]) => [key, sanitizeValue(nested)]));
  }
  return value;
}

export function createApprovedRestorePlan(preview, { uid, epoch, selectedCollections, mode, payload, existingByCollection }) {
  if (typeof uid !== 'string' || !uid.trim()) return { ok: false, reason: 'invalid_session_uid' };
  if (!preview || !payload) return { ok: false, reason: 'preview_payload_missing' };
  let snapshot;
  try { snapshot = deepClone(payload); } catch { return { ok: false, reason: 'payload_not_cloneable' }; }
  const authoritative = previewBackupRestore(snapshot, { existingByCollection });
  if (!authoritative.backupValid) return { ok: false, reason: 'backup_invalid' };
  if (!preview?.backupValid) return { ok: false, reason: 'preview_backup_invalid' };
  const previewFingerprint = JSON.stringify({
    backupValid: preview.backupValid,
    compatible: preview.compatible,
    errors: preview.errors,
    collections: preview.collections && Object.fromEntries(Object.entries(preview.collections).map(([name, summary]) => [name, {
      eligible: summary.eligible, recordCount: summary.recordCount,
      records: summary.records
    }])),
    conflicts: preview.conflicts
  });
  const authoritativeFingerprint = JSON.stringify({
    backupValid: authoritative.backupValid,
    compatible: authoritative.compatible,
    errors: authoritative.errors,
    collections: authoritative.collections && Object.fromEntries(Object.entries(authoritative.collections).map(([name, summary]) => [name, {
      eligible: summary.eligible, recordCount: summary.recordCount,
      records: summary.records
    }])),
    conflicts: authoritative.conflicts
  });
  if (previewFingerprint !== authoritativeFingerprint) return { ok: false, reason: 'preview_payload_mismatch' };
  if (!['skip', 'overwrite'].includes(mode)) return { ok: false, reason: 'invalid_mode' };
  if (!Array.isArray(selectedCollections) || selectedCollections.length === 0) return { ok: false, reason: 'no_collections_selected' };
  if (new Set(selectedCollections).size !== selectedCollections.length) return { ok: false, reason: 'duplicate_collection_selection' };

  const existingIds = new Map();
  preview.conflicts.forEach(conflict => {
    if (conflict.reason === 'existing_record_conflict') {
      if (!existingIds.has(conflict.collection)) existingIds.set(conflict.collection, new Set());
      existingIds.get(conflict.collection).add(conflict.id);
    }
  });

  const rows = [];
  for (const collection of selectedCollections) {
    const summary = preview.collections?.[collection];
    if (!summary?.eligible || summary.unsupported || summary.malformed) return { ok: false, reason: `collection_not_eligible:${collection}` };
    for (const record of summary.records) {
      if (!record || typeof record.id !== 'string' || !/^[\w-]{1,80}$/.test(record.id)) return { ok: false, reason: `invalid_record_id:${collection}` };
      const validation = validateRecordDetailed(record, collection, false, snapshot.schemaVersion);
      if (validation.length) return { ok: false, reason: `record_validation_failed:${collection}` };
      const conflicts = existingIds.get(collection)?.has(record.id);
      if (mode === 'skip' && conflicts) continue;
      const data = canonicalData(collection, record);
      if (!data) return { ok: false, reason: `unsupported_collection:${collection}` };
      rows.push({ collection, id: record.id, data });
    }
  }

  const plan = deepFreeze({
    kind: 'approved-trackme-restore-plan',
    uid,
    epoch,
    mode,
    selectedCollections: [...selectedCollections].sort(),
    rows: rows.map(row => ({ collection: row.collection, id: row.id, data: deepClone(row.data) }))
  });
  approvedPlans.set(plan, {
    integrity: JSON.stringify({ uid, epoch, mode, selectedCollections: plan.selectedCollections, rows: plan.rows }),
    uid,
    epoch,
    payload: deepClone(payload),
    existingConflictIds: JSON.stringify([...existingIds.entries()].map(([collection, ids]) => [collection, [...ids].sort()] ).sort())
  });
  return { ok: true, plan };
}

export async function executeApprovedRestorePlan(plan, context) {
  if (!plan || typeof plan !== 'object' || !approvedPlans.has(plan)) {
    return { status: 'failure_before_write', reason: 'unapproved_plan', committedBatches: 0, committedRecords: 0 };
  }
  const state = executionStates.get(plan);
  if (state?.phase === 'inflight' || state?.phase === 'submitted') {
    return { status: 'duplicate_submission', reason: 'plan_already_submitted', committedBatches: 0, committedRecords: 0 };
  }
  const metadata = approvedPlans.get(plan);
  if (context.uid !== metadata.uid || context.epoch !== metadata.epoch || typeof context.isCurrent !== 'function' || !context.isCurrent()) {
    return { status: 'session_interruption', reason: 'stale_session', committedBatches: 0, committedRecords: 0 };
  }
  if (JSON.stringify({ uid: plan.uid, epoch: plan.epoch, mode: plan.mode, selectedCollections: plan.selectedCollections, rows: plan.rows }) !== metadata.integrity) {
    return { status: 'stale_plan', reason: 'plan_integrity_changed', committedBatches: 0, committedRecords: 0 };
  }
  if (typeof context.fetchExisting !== 'function') return { status: 'stale_plan', reason: 'missing_existing_state_check', committedBatches: 0, committedRecords: 0 };
  executionStates.set(plan, { phase: 'inflight' });
  let existingByCollection;
  try {
    existingByCollection = {};
    for (const collection of plan.selectedCollections) {
      existingByCollection[collection] = await context.fetchExisting(collection);
      if (typeof context.isCurrent !== 'function' || !context.isCurrent()) {
        executionStates.set(plan, { phase: 'rejected', reason: 'session_changed_during_preflight' });
        return { status: 'session_interruption', reason: 'session_changed_during_preflight', committedBatches: 0, committedRecords: 0 };
      }
    }
  } catch {
    executionStates.set(plan, { phase: 'rejected', reason: 'existing_state_fetch_failed' });
    return { status: 'failure_before_write', reason: 'existing_state_fetch_failed', committedBatches: 0, committedRecords: 0 };
  }
  const freshPreview = previewBackupRestore(metadata.payload, { existingByCollection });
  if (!freshPreview.backupValid) {
    executionStates.set(plan, { phase: 'rejected', reason: 'backup_no_longer_valid' });
    return { status: 'stale_plan', reason: 'backup_no_longer_valid', committedBatches: 0, committedRecords: 0 };
  }
  const freshConflicts = new Map();
  freshPreview.conflicts.forEach(conflict => {
    if (conflict.reason !== 'existing_record_conflict') return;
    if (!freshConflicts.has(conflict.collection)) freshConflicts.set(conflict.collection, new Set());
    freshConflicts.get(conflict.collection).add(conflict.id);
  });
  const freshConflictJson = JSON.stringify([...freshConflicts.entries()].map(([collection, ids]) => [collection, [...ids].sort()]).sort());
  if (freshConflictJson !== metadata.existingConflictIds) {
    executionStates.set(plan, { phase: 'rejected', reason: 'existing_state_changed' });
    return { status: 'stale_plan', reason: 'existing_state_changed', committedBatches: 0, committedRecords: 0 };
  }
  executionStates.set(plan, { phase: 'submitted' });
  return { ok: true, plan };
}

export function previewRowCount(preview, selectedCollections, mode) {
  const existingIds = new Map();
  for (const conflict of preview.conflicts || []) {
    if (conflict.reason === 'existing_record_conflict') {
      if (!existingIds.has(conflict.collection)) existingIds.set(conflict.collection, new Set());
      existingIds.get(conflict.collection).add(conflict.id);
    }
  }
  let newCount = 0, existingCount = 0;
  for (const collection of selectedCollections) {
    for (const record of preview.collections?.[collection]?.records || []) {
      if (existingIds.get(collection)?.has(record.id)) existingCount += 1;
      else newCount += 1;
    }
  }
  if (mode === 'skip') existingCount = 0;
  return { newCount, existingCount };
}
