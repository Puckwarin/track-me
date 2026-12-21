import { calendarDate, fail, finiteNumber, withLegacyFields } from './legacyUtils.js';

const PROFILE_KNOWN = ['id','name','kind','birthDate','weightKg','weightHistory','lifeStage','createdAt','updatedAt'];
export const LEGACY_TO_V1_PET_PROFILE = {
  collection: 'pet_profiles', sourceVersion: 'legacy', targetVersion: '1.0',
  transform(record) {
    if (typeof record.name !== 'string' || !record.name.trim()) fail('missing_required_field:name');
    if (!finiteNumber(record.weightKg) || record.weightKg <= 0) fail('invalid_required_field:weightKg');
    if (Object.hasOwn(record, 'birthDate') && record.birthDate !== null && record.birthDate !== '' && !calendarDate(record.birthDate)) fail('invalid_field:birthDate');
    if (record.weightHistory != null && !Array.isArray(record.weightHistory)) fail('invalid_field:weightHistory');
    const output = { id: record.id, name: record.name, weightKg: record.weightKg, schemaVersion: '1.0' };
    for (const field of ['kind','birthDate','weightHistory','lifeStage','createdAt','updatedAt']) if (Object.hasOwn(record, field)) output[field] = record[field];
    if (!Object.hasOwn(record, 'createdAt') && Object.hasOwn(record, 'timestamp')) output.createdAt = record.timestamp;
    return withLegacyFields(output, record, PROFILE_KNOWN);
  }
};

const CARE_KNOWN = ['id','petId','category','type','date','nextDate','recordKind','symptoms','value','dueTime','repeatMonths','intervalDays','remindDays','rawText','rule','done','dismissedFor','lastDoneAt','completedCount','paused','note','createdAt','updatedAt'];
export const LEGACY_TO_V1_PET_CARE = {
  collection: 'pet_care_records', sourceVersion: 'legacy', targetVersion: '1.0',
  transform(record) {
    if (typeof record.type !== 'string' || !record.type.trim()) fail('missing_required_field:type');
    if (!calendarDate(record.date)) fail('invalid_calendar_date');
    const output = { id: record.id, date: record.date, type: record.type, schemaVersion: '1.0' };
    for (const field of CARE_KNOWN.filter(field => !['id','date','type'].includes(field))) if (Object.hasOwn(record, field)) output[field] = record[field];
    if (!Object.hasOwn(output, 'createdAt') && Object.hasOwn(record, 'timestamp')) output.createdAt = record.timestamp;
    return withLegacyFields(output, record, CARE_KNOWN);
  }
};

const FOOD_KNOWN = ['id','petId','date','name','grams','kcalPer100','allergy','note','createdAt','updatedAt'];
export const LEGACY_TO_V1_PET_FOOD = {
  collection: 'pet_food_records', sourceVersion: 'legacy', targetVersion: '1.0',
  transform(record) {
    if (!calendarDate(record.date)) fail('invalid_calendar_date');
    if (typeof record.name !== 'string' || !record.name.trim()) fail('missing_required_field:name');
    if (!finiteNumber(record.grams) || record.grams <= 0) fail('invalid_required_field:grams');
    const output = { id: record.id, date: record.date, name: record.name, grams: record.grams, schemaVersion: '1.0' };
    for (const field of ['petId','kcalPer100','allergy','note','createdAt','updatedAt']) if (Object.hasOwn(record, field)) output[field] = record[field];
    if (!Object.hasOwn(record, 'createdAt') && Object.hasOwn(record, 'timestamp')) output.createdAt = record.timestamp;
    return withLegacyFields(output, record, FOOD_KNOWN);
  }
};
