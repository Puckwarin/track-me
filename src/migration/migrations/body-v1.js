import { calendarDate, fail, finiteNumber, withLegacyFields } from './legacyUtils.js';

const KNOWN = ['id','date','weight','bust','waist','hip','arm','thigh','sleepHours','sleepMinutes','deepSleepMin','lightSleepMin','remSleepMin','bedTime','wakeTime','steps','distanceKm','activeKcal','source','note','createdAt','updatedAt','timestamp'];
const OPTIONAL_NUMBERS = ['weight','bust','waist','hip','arm','thigh','sleepHours','sleepMinutes','deepSleepMin','lightSleepMin','remSleepMin','steps','distanceKm','activeKcal'];

export const LEGACY_TO_V1_BODY = {
  collection: 'body_records', sourceVersion: 'legacy', targetVersion: '1.0',
  transform(record) {
    if (!calendarDate(record.date)) fail('invalid_calendar_date');
    if (!OPTIONAL_NUMBERS.some(field => Object.hasOwn(record, field) && record[field] !== null && record[field] !== '')) fail('missing_measurement');
    for (const field of OPTIONAL_NUMBERS) {
      if (Object.hasOwn(record, field) && record[field] !== null && record[field] !== '' && !finiteNumber(record[field])) fail(`invalid_field_type:${field}`);
    }
    const output = { id: record.id, date: record.date, schemaVersion: '1.0' };
    for (const field of OPTIONAL_NUMBERS) if (Object.hasOwn(record, field) && record[field] !== null && record[field] !== '') output[field] = record[field];
    for (const field of ['bedTime','wakeTime','source','note','createdAt','updatedAt']) if (Object.hasOwn(record, field)) output[field] = record[field];
    if (!record.timestamp || Object.hasOwn(record, 'createdAt')) {
      if (Object.hasOwn(record, 'createdAt')) output.createdAt = record.createdAt;
    } else {
      output.createdAt = record.timestamp;
    }
    return withLegacyFields(output, record, KNOWN);
  }
};
