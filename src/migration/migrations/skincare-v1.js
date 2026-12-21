import { calendarDate, fail, withLegacyFields } from './legacyUtils.js';

const PRODUCT_KNOWN = ['id','name','openedDate','paoMonths','expiryDate','ingredients','pros','cons','createdAt','updatedAt'];

export const LEGACY_TO_V1_SKINCARE_PRODUCT = {
  collection: 'skincare_products', sourceVersion: 'legacy', targetVersion: '1.0',
  transform(record) {
    if (typeof record.name !== 'string' || !record.name.trim()) fail('missing_required_field:name');
    for (const field of ['openedDate','expiryDate']) {
      if (Object.hasOwn(record, field) && record[field] !== null && record[field] !== '' && !calendarDate(record[field])) fail(`invalid_field:${field}`);
    }
    if (Object.hasOwn(record, 'paoMonths') && record.paoMonths != null && (!Number.isInteger(record.paoMonths) || record.paoMonths < 1)) fail('invalid_field:paoMonths');
    const output = { id: record.id, name: record.name, schemaVersion: '1.0' };
    for (const field of ['openedDate','paoMonths','expiryDate','ingredients','pros','cons','createdAt','updatedAt']) if (Object.hasOwn(record, field)) output[field] = record[field];
    return withLegacyFields(output, record, PRODUCT_KNOWN);
  }
};

const SKIN_KNOWN = ['id','date','symptoms','result','updatedAt'];
export const LEGACY_TO_V1_SKIN_RECORD = {
  collection: 'skin_records', sourceVersion: 'legacy', targetVersion: '1.0',
  transform(record) {
    if (!calendarDate(record.date)) fail('invalid_calendar_date');
    if (record.symptoms != null && (typeof record.symptoms !== 'object' || Array.isArray(record.symptoms))) fail('invalid_symptoms');
    const output = { id: record.id, date: record.date, schemaVersion: '1.0' };
    if (record.symptoms != null) output.symptoms = record.symptoms;
    for (const field of ['result','updatedAt']) if (Object.hasOwn(record, field)) output[field] = record[field];
    if (!Object.hasOwn(record, 'updatedAt') && Object.hasOwn(record, 'timestamp')) output.updatedAt = record.timestamp;
    return withLegacyFields(output, record, SKIN_KNOWN);
  }
};
