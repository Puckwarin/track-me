import { calendarDate, fail, withLegacyFields } from './legacyUtils.js';

const CUSTOM_FOOD = ['id','name','brand','unit','gramsPerUnit','defaultQuantity','category','calories','protein','carbs','fat','sugar','sodium','favorite','hiwpinto','createdAt','updatedAt'];
export const LEGACY_TO_V1_CUSTOM_FOOD = {
  collection: 'custom_foods', sourceVersion: 'legacy', targetVersion: '1.0',
  transform(record) {
    if (typeof record.name !== 'string' || !record.name.trim()) fail('missing_required_field:name');
    const output = { id: record.id, name: record.name, schemaVersion: '1.0' };
    for (const field of CUSTOM_FOOD.slice(2)) if (Object.hasOwn(record, field)) output[field] = record[field];
    return withLegacyFields(output, record, CUSTOM_FOOD);
  }
};

const BLACKLIST = ['id','ingredients','updatedAt'];
export const LEGACY_TO_V1_INGREDIENT_BLACKLIST = {
  collection: 'ingredient_blacklist', sourceVersion: 'legacy', targetVersion: '1.0',
  transform(record) {
    if (typeof record.ingredients !== 'string') fail('invalid_field:ingredients');
    const output = { id: record.id, ingredients: record.ingredients, schemaVersion: '1.0' };
    if (Object.hasOwn(record, 'updatedAt')) output.updatedAt = record.updatedAt;
    return withLegacyFields(output, record, BLACKLIST);
  }
};

const TRACKED = ['id','name','category','quantity','unit','lowAt','expiryDate','openedDate','paoMonths','remindDays','ingredients','pros','cons','lowDismissed','createdAt','updatedAt'];
export const LEGACY_TO_V1_TRACKED_PRODUCT = {
  collection: 'tracked_products', sourceVersion: 'legacy', targetVersion: '1.0',
  transform(record) {
    if (typeof record.name !== 'string' || !record.name.trim()) fail('missing_required_field:name');
    if (typeof record.category !== 'string') fail('invalid_field:category');
    if (typeof record.quantity !== 'number' || !Number.isFinite(record.quantity)) fail('invalid_field:quantity');
    for (const field of ['expiryDate','openedDate']) if (record[field] != null && record[field] !== '' && !calendarDate(record[field])) fail(`invalid_field:${field}`);
    const output = { id: record.id, name: record.name, category: record.category, quantity: record.quantity, schemaVersion: '1.0' };
    for (const field of TRACKED.slice(4)) if (Object.hasOwn(record, field)) output[field] = record[field];
    return withLegacyFields(output, record, TRACKED);
  }
};

const REPLACEMENT = ['id','name','category','date','nextDate','dueTime','repeatMonths','intervalDays','remindDays','rawText','rule','note','done','dismissedFor','lastDoneAt','completedCount','paused','createdAt','updatedAt'];
export const LEGACY_TO_V1_REPLACEMENT = {
  collection: 'replacement_records', sourceVersion: 'legacy', targetVersion: '1.0',
  transform(record) {
    if (typeof record.name !== 'string' || !record.name.trim()) fail('missing_required_field:name');
    if (!calendarDate(record.date)) fail('invalid_calendar_date');
    for (const field of ['nextDate','dismissedFor']) if (record[field] != null && record[field] !== '' && !calendarDate(record[field])) fail(`invalid_field:${field}`);
    const output = { id: record.id, name: record.name, date: record.date, nextDate: record.nextDate == null || record.nextDate === '' ? null : record.nextDate, schemaVersion: '1.0' };
    for (const field of REPLACEMENT.slice(2)) if (Object.hasOwn(record, field)) output[field] = record[field];
    if (output.dismissedFor === '') output.dismissedFor = null;
    return withLegacyFields(output, record, REPLACEMENT);
  }
};

const LAB = ['id','date','name','value','unit','refLow','refHigh','note','createdAt','updatedAt'];
export const LEGACY_TO_V1_LAB = {
  collection: 'lab_records', sourceVersion: 'legacy', targetVersion: '1.0',
  transform(record) {
    if (!calendarDate(record.date)) fail('invalid_calendar_date');
    if (typeof record.name !== 'string' || !record.name.trim()) fail('missing_required_field:name');
    if (typeof record.value !== 'number' || !Number.isFinite(record.value)) fail('invalid_field:value');
    const output = { id: record.id, date: record.date, name: record.name, value: record.value, schemaVersion: '1.0' };
    for (const field of LAB.slice(4)) if (Object.hasOwn(record, field)) output[field] = record[field];
    return withLegacyFields(output, record, LAB);
  }
};

const PROFILE_SETTINGS = ['sex','birthYear','heightCm','weightKg','activity','adjust','kcalOverride','proteinPerKg','fatPct','meals'];
const SETTINGS = ['id','kind','profile','routines','doneMap','extras','moves','skips','recentDone','altAnchor','enabled','hideDetails','periodRemindDays','subscriptions','name','category','note','date','source','status','type','value','createdAt','updatedAt'];
export const LEGACY_TO_V1_SETTINGS = {
  collection: 'settings', sourceVersion: 'legacy', targetVersion: '1.0',
  transform(record) {
    const output = { id: record.id, schemaVersion: '1.0' };
    for (const field of SETTINGS.slice(1)) if (Object.hasOwn(record, field)) output[field] = record[field];
    const isProfile = record.id === 'profile' || record.kind === 'profile';
    if (isProfile) {
      const profile = record.profile && typeof record.profile === 'object' && !Array.isArray(record.profile)
        ? { ...record.profile }
        : {};
      for (const field of PROFILE_SETTINGS) if (Object.hasOwn(record, field)) profile[field] = record[field];
      if (Object.keys(profile).length) output.profile = profile;
    }
    const known = isProfile ? [...SETTINGS, ...PROFILE_SETTINGS] : SETTINGS;
    return withLegacyFields(output, record, known);
  }
};
