import { SCHEMA_V1 } from './schema/v1.js';
import { validateRecordDetailed } from './migrationValidator.js';
import { COLLECTIONS } from '../collections.js';
import { calendarDate } from './migrations/legacyUtils.js';

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const clone = value => JSON.parse(JSON.stringify(value));

function envelopeErrors(payload) {
  const errors = [];
  if (!isRecord(payload) || payload.app !== 'Track Me' || !isRecord(payload.data)) return ['invalid_backup_envelope'];
  if (typeof payload.version !== 'string' || !payload.version.trim()) errors.push('invalid_backup_version');
  if (payload.schemaVersion !== SCHEMA_V1.version) errors.push('missing_or_incompatible_schema_version');
  if (typeof payload.exportDate !== 'string' || !calendarDate(payload.exportDate)) errors.push('invalid_export_date');
  return errors;
}

export function previewBackupRestore(payload, options = {}) {
  const envelope = envelopeErrors(payload);
  if (envelope.length) return previewResult(envelope, {}, [], payload?.data ?? {});

  const errors = [...envelope];
  const scope = payload.backupScope;
  const payloadCollections = Object.keys(payload.data);
  const undeclared = payloadCollections.filter(name => !COLLECTIONS.includes(name));

  if (!isRecord(scope) || !['full', 'partial'].includes(scope.type)) {
    errors.push('missing_or_invalid_backup_scope');
  } else if (scope.type === 'full') {
    const declared = scope.collections;
    if (!Array.isArray(declared) || declared.length !== COLLECTIONS.length
      || new Set(declared).size !== COLLECTIONS.length
      || COLLECTIONS.some(name => !declared.includes(name))
      || declared.some(name => !COLLECTIONS.includes(name))) errors.push('invalid_full_scope');
    for (const name of COLLECTIONS) if (!Object.hasOwn(payload.data, name)) errors.push(`missing_full_collection:${name}`);
    if (payloadCollections.length !== COLLECTIONS.length
      || payloadCollections.some(name => !COLLECTIONS.includes(name))
      || COLLECTIONS.some(name => !Object.hasOwn(payload.data, name))) errors.push('invalid_full_payload_scope');
  } else {
    const declared = scope.collections;
    if (!Array.isArray(declared) || declared.length === 0) errors.push('invalid_partial_scope');
    else if (new Set(declared).size !== declared.length) errors.push('duplicate_partial_scope');
    else if (declared.some(name => !COLLECTIONS.includes(name))) errors.push('invalid_partial_scope_collection');
    if (Array.isArray(declared)) {
      for (const name of declared) if (!Object.hasOwn(payload.data, name)) errors.push(`missing_declared_collection:${name}`);
      for (const name of payloadCollections) if (COLLECTIONS.includes(name) && !declared.includes(name)) errors.push(`undeclared_payload_collection:${name}`);
      if (payloadCollections.length > 0 && payloadCollections.length === COLLECTIONS.length
        && COLLECTIONS.every(name => Object.hasOwn(payload.data, name))) errors.push('full_payload_declared_partial');
    }
  }
  undeclared.forEach(name => errors.push(`undeclared_payload_collection:${name}`));

  const collections = {};
  const conflicts = [];
  for (const [collectionName, rows] of Object.entries(payload.data)) {
    const entity = SCHEMA_V1.entities[collectionName];
    if (!COLLECTIONS.includes(collectionName)) {
      collections[collectionName] = unsupportedSummary(rows, 'undeclared_collection');
      continue;
    }
    if (!entity) {
      collections[collectionName] = unsupportedSummary(rows, 'unsupported_canonical_entity');
      errors.push(`unsupported_collection:${collectionName}`);
      continue;
    }
    if (!Array.isArray(rows)) {
      errors.push(`malformed_collection:${collectionName}`);
      collections[collectionName] = { recordCount: 0, duplicateCount: 0, unknownFieldCount: 0, invalidRecordCount: 0, records: [], recordErrors: [], malformed: true };
      continue;
    }

    const seen = new Set();
    const records = [];
    const recordErrors = [];
    let duplicateCount = 0;
    let unknownFieldCount = 0;
    let invalidRecordCount = 0;
    rows.forEach((row, index) => {
      if (!isRecord(row)) {
        invalidRecordCount += 1;
        recordErrors.push({ collection: collectionName, index, field: null, reason: 'record_must_be_object' });
        return;
      }
      const details = validateRecordDetailed(row, collectionName, false, payload.schemaVersion);
      if (details.length) {
        invalidRecordCount += 1;
        details.forEach(detail => recordErrors.push({ collection: collectionName, index, field: detail.field, reason: detail.reason }));
      }
      if (typeof row.id === 'string' && row.id) {
        if (seen.has(row.id)) {
          duplicateCount += 1;
          conflicts.push({ collection: collectionName, reason: 'duplicate_id', index });
          recordErrors.push({ collection: collectionName, index, field: 'id', reason: 'duplicate_id' });
        }
        seen.add(row.id);
      }
      const unknownFields = Object.keys(row).filter(field =>
        field !== 'schemaVersion' && !Object.hasOwn(entity.fields, field) && field !== 'id');
      unknownFieldCount += unknownFields.length;
      unknownFields.forEach(field => recordErrors.push({ collection: collectionName, index, field, reason: 'unknown_field_preserved' }));
      records.push(clone(row));
    });
    recordErrors.sort(errorSort);
    collections[collectionName] = {
      recordCount: records.length,
      duplicateCount,
      unknownFieldCount,
      invalidRecordCount,
      records,
      recordErrors,
      eligible: invalidRecordCount === 0 && duplicateCount === 0 && !isMalformedCollection(rows)
    };
  }

  for (const name of COLLECTIONS) {
    if (!Object.hasOwn(SCHEMA_V1.entities, name) && Object.hasOwn(payload.data, name)) errors.push(`unsupported_collection:${name}`);
  }

  const existing = options.existingByCollection;
  if (isRecord(existing)) {
    for (const [name, rows] of Object.entries(existing)) {
      if (!Array.isArray(rows)) continue;
      const existingIds = new Set(rows.filter(isRecord).map(record => record.id).filter(Boolean));
      (collections[name]?.records ?? []).forEach((record, incomingIndex) => {
        if (record && existingIds.has(record.id)) {
          conflicts.push({ collection: name, reason: 'existing_record_conflict', index: incomingIndex, id: record.id });
        }
      });
    }
  }

  if (Object.values(collections).some(summary => summary.duplicateCount > 0)) errors.push('duplicate_records');
  if (Object.values(collections).some(summary => summary.invalidRecordCount > 0 || summary.malformed)) errors.push('invalid_records');
  if (Object.keys(collections).some(name => !Object.hasOwn(SCHEMA_V1.entities, name))) errors.push('unsupported_collections_present');

  return previewResult(errors, collections, conflicts, payload.data);
}

function unsupportedSummary(rows, reason) {
  return {
    recordCount: Array.isArray(rows) ? rows.length : 0,
    duplicateCount: 0,
    unknownFieldCount: 0,
    invalidRecordCount: 0,
    records: Array.isArray(rows) ? rows.map(clone) : [],
    unsupported: true,
    unsupportedReason: reason
  };
}

function previewResult(errors, collections, conflicts, data) {
  errors = [...new Set(errors)].sort();
  const unsupported = Object.values(collections).some(summary => summary.unsupported);
  const structuralErrors = new Set([
    'invalid_backup_envelope', 'invalid_backup_version', 'missing_or_incompatible_schema_version',
    'invalid_export_date', 'missing_or_invalid_backup_scope', 'invalid_full_scope',
    'full_payload_declared_partial', 'invalid_full_payload_scope', 'invalid_partial_scope',
    'duplicate_partial_scope',     'invalid_partial_scope_collection'
  ]);
  const backupValid = !errors.some(error =>
    structuralErrors.has(error)
    || error === 'full_payload_declared_partial'
    || error.startsWith('missing_full_collection:')
    || error.startsWith('missing_declared_collection:')
    || error.startsWith('undeclared_payload_collection:')
    || error.startsWith('malformed_collection:')
    || error.startsWith('invalid_collection_type:')
  ) && !payloadCollectionsAreUnknown(collections);
  const compatible = errors.length === 0 && !unsupported;
  return {
    mode: 'preview',
    destructive: false,
    compatible,
    backupValid,
    canRestore: compatible && backupValid && conflicts.length === 0,
    errors,
    collections,
    conflicts: [...conflicts].sort((a, b) => `${a.collection}:${a.reason}:${a.id ?? ''}:${a.index ?? ''}`.localeCompare(`${b.collection}:${b.reason}:${b.id ?? ''}:${b.index ?? ''}`)),
    operations: [],
    safety: 'Restore execution is disabled; preview is non-destructive.',
    sourceCollectionCount: data && typeof data === 'object' ? Object.keys(data).length : 0
  };
}

function errorSort(a, b) {
  return `${a.collection}:${a.index}:${a.field ?? ''}:${a.reason}`.localeCompare(`${b.collection}:${b.index}:${b.field ?? ''}:${b.reason}`);
}

function isMalformedCollection(rows) {
  return !Array.isArray(rows);
}

function payloadCollectionsAreUnknown(collections) {
  return Object.keys(collections).some(name => !COLLECTIONS.includes(name));
}
