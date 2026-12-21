import { SCHEMA_V1 } from './schema/v1.js';
import { calendarDate } from './migrations/legacyUtils.js';

export function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function validateInput(records, collection) {
  if (!Array.isArray(records)) return { valid: false, error: 'records_must_be_array' };
  const entity = SCHEMA_V1.entities[collection];
  if (!entity) return { valid: false, error: 'unsupported_collection' };
  return { valid: true, entity };
}

export function validateRecordInput(record, collection) {
  if (!isRecord(record)) return { valid: false, error: 'record_must_be_object' };
  const entity = SCHEMA_V1.entities[collection];
  if (!entity) return { valid: false, error: 'unsupported_collection' };
  for (const field of entity.required ?? []) {
    if (!Object.hasOwn(record, field) || record[field] === null || record[field] === '') {
      return { valid: false, error: `missing_required_field:${field}` };
    }
  }
  if (Object.hasOwn(record, 'date') && !calendarDate(record.date)) return { valid: false, error: 'invalid_calendar_date' };
  if (Object.hasOwn(record, 'start') && !calendarDate(record.start)) return { valid: false, error: 'invalid_calendar_date' };
  return { valid: true };
}

export function validateRecordOutput(record, collection) {
  if (!isRecord(record) || typeof record.id !== 'string' || !record.id.trim()) {
    return { valid: false, error: 'missing_output_id' };
  }
  const entity = SCHEMA_V1.entities[collection];
  if (!entity || record.schemaVersion !== SCHEMA_V1.version) {
    return { valid: false, error: 'invalid_output_schema' };
  }
  for (const field of entity.required ?? []) {
    if (!Object.hasOwn(record, field) || record[field] === null || record[field] === '') {
      return { valid: false, error: `missing_required_field:${field}` };
    }
  }
  if (Object.hasOwn(record, 'date') && !calendarDate(record.date)) return { valid: false, error: 'invalid_calendar_date' };
  if (Object.hasOwn(record, 'start') && !calendarDate(record.start)) return { valid: false, error: 'invalid_calendar_date' };
  return { valid: true };
}
