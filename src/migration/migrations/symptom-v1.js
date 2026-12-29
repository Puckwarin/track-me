import { calendarDate, fail, finiteNumber, withLegacyFields } from './legacyUtils.js';

const KNOWN = ['id','date','symptoms','mood','stress','note','updatedAt'];

export const LEGACY_TO_V1_SYMPTOM = {
  collection: 'symptom_records', sourceVersion: 'legacy', targetVersion: '1.0',
  transform(record) {
    if (!calendarDate(record.date)) fail('invalid_calendar_date');
    if (record.symptoms != null && (typeof record.symptoms !== 'object' || Array.isArray(record.symptoms))) fail('invalid_symptoms');
    for (const field of ['mood','stress']) if (Object.hasOwn(record, field) && record[field] != null && !finiteNumber(record[field])) fail(`invalid_field_type:${field}`);
    const output = { id: record.id, date: record.date, schemaVersion: '1.0' };
    if (record.symptoms != null) output.symptoms = record.symptoms;
    for (const field of ['mood','stress','note','updatedAt']) if (Object.hasOwn(record, field)) output[field] = record[field];
    if (!Object.hasOwn(record, 'updatedAt') && Object.hasOwn(record, 'timestamp')) output.updatedAt = record.timestamp;
    return withLegacyFields(output, record, KNOWN);
  }
};
