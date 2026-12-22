import { calendarDate, fail, withLegacyFields } from './legacyUtils.js';

const EXPENSE = ['id','date','amount','category','type','time','merchant','note','source','createdAt'];
export const LEGACY_TO_V1_EXPENSE = {
  collection: 'expense_records', sourceVersion: 'legacy', targetVersion: '1.0',
  transform(record) {
    if (!calendarDate(record.date)) fail('invalid_calendar_date');
    if (typeof record.amount !== 'number' || !Number.isFinite(record.amount) || record.amount < 0) fail('invalid_field:amount');
    const output = { id: record.id, date: record.date, amount: record.amount, schemaVersion: '1.0' };
    for (const field of EXPENSE.slice(3)) if (Object.hasOwn(record, field)) output[field] = record[field];
    return withLegacyFields(output, record, EXPENSE);
  }
};

const WORKOUT = ['id','date','type','title','muscleGroup','typeLabel','status','durationMin','intensity','estKcal','sections','performedSets','completedSetCount','volumeKg','feeling','sessionRpe','completionStatus','effortLevel','postSymptom','nextDayRecovery','nextDayRecoveryDate','reflectionNote','exerciseFeedback','note','createdAt','updatedAt'];
export const LEGACY_TO_V1_WORKOUT = {
  collection: 'workout_records', sourceVersion: 'legacy', targetVersion: '1.0',
  transform(record) {
    if (!calendarDate(record.date)) fail('invalid_calendar_date');
    if (typeof record.type !== 'string' || !record.type.trim()) fail('missing_required_field:type');
    for (const field of ['sections','performedSets','exerciseFeedback']) {
      if (Object.hasOwn(record, field) && record[field] != null) {
        const expected = field === 'sections' ? (typeof record[field] === 'object' && !Array.isArray(record[field])) : Array.isArray(record[field]);
        if (!expected) fail(`invalid_field:${field}`);
      }
    }
    if (record.nextDayRecoveryDate != null && !calendarDate(record.nextDayRecoveryDate)) fail('invalid_field:nextDayRecoveryDate');
    const output = { id: record.id, date: record.date, type: record.type, schemaVersion: '1.0' };
    for (const field of WORKOUT.slice(3)) if (Object.hasOwn(record, field)) output[field] = record[field];
    return withLegacyFields(output, record, WORKOUT);
  }
};

const TEMPLATE = ['id','name','muscleGroup','durationMin','type','sections','createdAt','updatedAt'];
export const LEGACY_TO_V1_WORKOUT_TEMPLATE = {
  collection: 'workout_templates', sourceVersion: 'legacy', targetVersion: '1.0',
  transform(record) {
    if (typeof record.name !== 'string' || !record.name.trim()) fail('missing_required_field:name');
    if (typeof record.type !== 'string' || !record.type.trim()) fail('missing_required_field:type');
    if (Object.hasOwn(record, 'sections') && record.sections != null && (typeof record.sections !== 'object' || Array.isArray(record.sections))) fail('invalid_field:sections');
    const output = { id: record.id, name: record.name, type: record.type, schemaVersion: '1.0' };
    for (const field of TEMPLATE.slice(2)) if (Object.hasOwn(record, field)) output[field] = record[field];
    return withLegacyFields(output, record, TEMPLATE);
  }
};
