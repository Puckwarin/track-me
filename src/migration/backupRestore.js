import { SCHEMA_V1 } from './schema/v1.js';
import { COLLECTIONS } from '../collections.js';

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const clone = value => JSON.parse(JSON.stringify(value));

export function previewBackupRestore(payload, options = {}) {
  const errors = [];
  if (!isRecord(payload) || payload.app !== 'Track Me' || !isRecord(payload.data)) {
    return { mode: 'preview', destructive: false, compatible: false, canRestore: false, errors: ['invalid_backup_envelope'], collections: {}, conflicts: [], operations: [] };
  }
  if (payload.schemaVersion !== SCHEMA_V1.version) errors.push('missing_or_incompatible_schema_version');

  const scope = payload.backupScope;
  if (!isRecord(scope) || !['full', 'partial'].includes(scope.type)) errors.push('missing_or_invalid_backup_scope');
  if (isRecord(scope) && scope.type === 'partial' && (!Array.isArray(scope.collections) || scope.collections.length === 0)) errors.push('invalid_partial_scope');
  if (isRecord(scope) && scope.type === 'full') {
    const declared = scope.collections;
    if (!Array.isArray(declared) || declared.length !== COLLECTIONS.length
      || new Set(declared).size !== COLLECTIONS.length
      || COLLECTIONS.some(collection => !declared.includes(collection))) errors.push('invalid_full_scope');
    for (const collection of COLLECTIONS) if (!Object.hasOwn(payload.data, collection)) errors.push(`missing_full_collection:${collection}`);
  }
  if (isRecord(scope) && scope.type === 'partial') {
    for (const collection of scope.collections) if (!Object.hasOwn(payload.data, collection)) errors.push(`missing_partial_collection:${collection}`);
  }

  const collections = {};
  const conflicts = [];
  for (const [collectionName, rows] of Object.entries(payload.data)) {
    const entity = SCHEMA_V1.entities[collectionName];
    if (!entity) {
      collections[collectionName] = { recordCount: Array.isArray(rows) ? rows.length : 0, duplicateCount: 0, unknownFieldCount: 0, invalidRecordCount: 0, records: Array.isArray(rows) ? rows.map(clone) : [], unsupportedCanonicalEntity: true };
      continue;
    }
    if (!Array.isArray(rows)) {
      errors.push(`invalid_collection_type:${collectionName}`);
      continue;
    }
    const seen = new Set();
    const records = [];
    let duplicateCount = 0;
    let unknownFieldCount = 0;
    let invalidRecordCount = 0;
    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index];
      if (!isRecord(row) || typeof row.id !== 'string' || !row.id.trim()) {
        invalidRecordCount += 1;
        continue;
      }
      if (seen.has(row.id)) {
        duplicateCount += 1;
        conflicts.push({ collection: collectionName, reason: 'duplicate_id' });
      }
      seen.add(row.id);
      const unknownFields = Object.keys(row).filter(field => field !== 'schemaVersion' && !Object.hasOwn(entity.fields, field) && field !== 'id');
      unknownFieldCount += unknownFields.length;
      records.push(clone(row));
    }
    collections[collectionName] = { recordCount: records.length, duplicateCount, unknownFieldCount, invalidRecordCount, records };
  }

  const existing = options.existingByCollection;
  if (isRecord(existing)) {
    for (const [collectionName, rows] of Object.entries(existing)) {
      if (!Array.isArray(rows)) continue;
      const incoming = collections[collectionName]?.records ?? [];
      const incomingIds = new Set(incoming.map(record => record.id));
      for (const row of rows) {
        if (isRecord(row) && incomingIds.has(row.id)) conflicts.push({ collection: collectionName, reason: 'existing_record_conflict' });
      }
    }
  }

  if (duplicateCountTotal(collections) > 0) errors.push('duplicate_records');
  if (Object.values(collections).some(summary => summary.invalidRecordCount > 0)) errors.push('invalid_records');

  return {
    mode: 'preview',
    destructive: false,
    compatible: errors.length === 0,
    canRestore: errors.length === 0 && conflicts.length === 0,
    errors,
    collections,
    conflicts,
    operations: [],
    safety: 'Restore execution is disabled; preview is non-destructive.'
  };
}

function duplicateCountTotal(collections) {
  return Object.values(collections).reduce((total, collection) => total + collection.duplicateCount, 0);
}
