import { SCHEMA_V1 } from './schema/v1.js';
import { calendarDate, timestamp } from './migrations/legacyUtils.js';

export function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function typeError(field, schemaType) {
  const nullable = schemaType.endsWith('|null');
  const base = nullable ? schemaType.slice(0, -5) : schemaType;
  return nullable ? `invalid_type:${field}:${base}|null` : `invalid_type:${field}:${base}`;
}

function validateType(value, schemaType) {
  const nullable = schemaType.endsWith('|null');
  const base = nullable ? schemaType.slice(0, -5) : schemaType;
  if (value === null) return nullable ? { valid: true } : { valid: false, error: 'explicit_null' };

  switch (base) {
    case 'string':
      return typeof value === 'string' ? { valid: true } : { valid: false, error: 'invalid_type' };
    case 'non-empty-string':
      return typeof value === 'string' && value.trim().length > 0 ? { valid: true } : { valid: false, error: 'invalid_value' };
    case 'number':
      return typeof value === 'number' && Number.isFinite(value) ? { valid: true } : { valid: false, error: 'invalid_type' };
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value) ? { valid: true } : { valid: false, error: 'invalid_type' };
    case 'boolean':
      return typeof value === 'boolean' ? { valid: true } : { valid: false, error: 'invalid_type' };
    case 'object':
      return isRecord(value) ? { valid: true } : { valid: false, error: 'invalid_type' };
    case 'array':
      return Array.isArray(value) ? { valid: true } : { valid: false, error: 'invalid_type' };
    case 'calendar-date':
      return typeof value === 'string' ? (calendarDate(value) ? { valid: true } : { valid: false, error: 'invalid_calendar_date' }) : { valid: false, error: 'invalid_type' };
    case 'timestamp':
      return typeof value === 'string' ? (timestamp(value) ? { valid: true } : { valid: false, error: 'invalid_timestamp' }) : { valid: false, error: 'invalid_type' };
    default:
      return { valid: false, error: 'unknown_schema_type' };
  }
}

export function validateInput(records, collection) {
  if (!Array.isArray(records)) return { valid: false, error: 'records_must_be_array' };
  const entity = SCHEMA_V1.entities[collection];
  if (!entity) return { valid: false, error: 'unsupported_collection' };
  return { valid: true, entity };
}

export function validateRecord(record, collection, phase) {
  if (!isRecord(record)) return { valid: false, error: 'record_must_be_object' };
  const entity = SCHEMA_V1.entities[collection];
  if (!entity) return { valid: false, error: 'unsupported_collection' };

  for (const field of entity.required ?? []) {
    if (!Object.hasOwn(record, field)) return { valid: false, error: `missing_required_field:${field}` };
    if (record[field] === null) return { valid: false, error: `explicit_null_required_field:${field}` };
  }

  for (const [field, schemaType] of Object.entries(entity.fields)) {
    if (!Object.hasOwn(record, field)) continue;
    const result = validateType(record[field], schemaType);
    if (!result.valid) {
      if (result.error === 'explicit_null') return { valid: false, error: `explicit_null_optional_field:${field}` };
      if (result.error === 'invalid_type') return { valid: false, error: typeError(field, schemaType) };
      if (result.error === 'invalid_value') return { valid: false, error: `invalid_value:${field}` };
      return { valid: false, error: `${result.error}:${field}` };
    }
  }
  return { valid: true };
}

export function validateRecordDetailed(record, collection, requireRecordSchemaVersion = false, envelopeSchemaVersion = SCHEMA_V1.version) {
  if (!isRecord(record)) return [{ field: null, reason: 'record_must_be_object' }];
  const entity = SCHEMA_V1.entities[collection];
  if (!entity) return [{ field: null, reason: 'unsupported_collection' }];

  if (requireRecordSchemaVersion) {
    if (!Object.hasOwn(record, 'schemaVersion')) return [{ field: 'schemaVersion', reason: 'missing_record_schema_version' }];
    if (record.schemaVersion !== envelopeSchemaVersion) return [{ field: 'schemaVersion', reason: 'invalid_record_schema_version' }];
  }
  if (!requireRecordSchemaVersion && Object.hasOwn(record, 'schemaVersion') && record.schemaVersion !== envelopeSchemaVersion) {
    return [{ field: 'schemaVersion', reason: 'invalid_record_schema_version' }];
  }

  const errors = [];
  for (const field of entity.required ?? []) {
    if (!Object.hasOwn(record, field)) errors.push({ field, reason: 'missing_required_field' });
    else if (record[field] === null) errors.push({ field, reason: 'explicit_null_required_field' });
  }

  for (const [field, schemaType] of Object.entries(entity.fields)) {
    if (!Object.hasOwn(record, field)) continue;
    const result = validateType(record[field], schemaType);
    if (!result.valid) {
      if (result.error === 'explicit_null') errors.push({ field, reason: 'explicit_null_optional_field' });
      else if (result.error === 'invalid_type') errors.push({ field, reason: `invalid_type:${schemaType}` });
      else if (result.error === 'invalid_value') errors.push({ field, reason: 'invalid_value' });
      else errors.push({ field, reason: result.error });
    }
  }
  return errors;
}

export function validateRecordInput(record, collection) {
  return validateRecord(record, collection, 'input');
}

export function validateRecordOutput(record, collection) {
  if (!isRecord(record) || typeof record.id !== 'string' || !record.id.trim()) {
    return { valid: false, error: 'missing_output_id' };
  }
  const entity = SCHEMA_V1.entities[collection];
  if (!entity || record.schemaVersion !== SCHEMA_V1.version) return { valid: false, error: 'invalid_output_schema' };
  return validateRecord(record, collection, 'output');
}
