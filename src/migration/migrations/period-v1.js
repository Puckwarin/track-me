import { calendarDate, fail, withLegacyFields } from './legacyUtils.js';

const KNOWN = ['id','start','end','flow','note','createdAt','updatedAt','timestamp'];

export const LEGACY_TO_V1_PERIOD = {
  collection: 'period_records', sourceVersion: 'legacy', targetVersion: '1.0',
  transform(record) {
    if (!calendarDate(record.start)) fail('invalid_calendar_date');
    if (record.end != null && record.end !== '' && (!calendarDate(record.end) || record.end < record.start)) fail('invalid_end_date');
    const output = { id: record.id, start: record.start, end: record.end == null || record.end === '' ? null : record.end, schemaVersion: '1.0' };
    for (const field of ['flow','note','createdAt','updatedAt']) if (Object.hasOwn(record, field)) output[field] = record[field];
    if (!Object.hasOwn(output, 'createdAt') && Object.hasOwn(record, 'timestamp')) output.createdAt = record.timestamp;
    return withLegacyFields(output, record, KNOWN);
  }
};
