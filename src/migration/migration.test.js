import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrateCollection } from './migrationEngine.js';
import { migrationRegistry } from './migrationRegistry.js';
import { buildMigrationReport, summarizeFailures } from './migrationReporter.js';
import { SCHEMA_V1 } from './schema/v1.js';
import { validateRecordOutput } from './migrationValidator.js';

const migrateFood = records => migrateCollection({
  collection: 'food_records',
  records,
  sourceVersion: 'legacy',
  targetVersion: '1.0',
  registry: migrationRegistry
});

describe('migration foundation', () => {
  it('uses the registered versioned food migration deterministically', () => {
    const source = [{ id: 'synthetic-1', date: '2026-12-21', name: 'Synthetic meal', calories: 100, unsupportedFutureField: { safe: true } }];

    const first = migrateFood(source);
    const second = migrateFood(source);

    expect(first.records).toEqual(second.records);
    expect(first.records[0]).toMatchObject({ id: 'synthetic-1', schemaVersion: '1.0' });
    expect(first.records[0].legacyFields).toEqual({ unsupportedFutureField: { safe: true } });
    expect(source[0]).not.toHaveProperty('legacyFields');
  });

  it('reports invalid records and output failures without record values or IDs', () => {
    const result = migrateFood([
      { id: 'synthetic-valid', date: '2026-12-21', name: 'Synthetic' },
      { id: 'synthetic-invalid', date: '', name: 'Synthetic' }
    ]);

    expect(result.records).toHaveLength(1);
    expect(result.failures).toEqual([{ index: 1, reason: 'invalid_calendar_date:date' }]);
    expect(JSON.stringify(summarizeFailures(result.failures))).not.toContain('synthetic');
  });

  it('detects duplicate IDs and builds a privacy-safe summary', () => {
    const result = migrateFood([
      { id: 'duplicate', date: '2026-12-21', name: 'Synthetic A' },
      { id: 'duplicate', date: '2026-12-21', name: 'Synthetic B' }
    ]);
    const report = buildMigrationReport(result.summary);

    expect(result.duplicateIndexes).toEqual([1]);
    expect(report.status).toBe('duplicates_detected');
    expect(JSON.stringify(report)).not.toContain('synthetic');
  });

  it('defines a versioned initial schema', () => {
    expect(SCHEMA_V1.version).toBe('1.0');
    expect(SCHEMA_V1.entities.food_records.required).toEqual(['id', 'date', 'name']);
    expect(SCHEMA_V1.ownership).toContain('UID');
  });

  const migrate = (collection, records) => migrateCollection({
    collection,
    records,
    sourceVersion: 'legacy',
    targetVersion: '1.0',
    registry: migrationRegistry
  });

  it('migrates body, period, and symptom records with mappings and unknown-field preservation', () => {
    const bodySource = [{ id: 'body-1', date: '2026-12-21', weight: 55, futureBodyField: 'preserved' }];
    const bodySnapshot = structuredClone(bodySource);
    const body = migrate('body_records', bodySource);
    expect(body.records[0]).toMatchObject({ id: 'body-1', date: '2026-12-21', weight: 55, schemaVersion: '1.0' });
    expect(body.records[0].legacyFields).toEqual({ futureBodyField: 'preserved' });
    expect(bodySource).toEqual(bodySnapshot);

    const period = migrate('period_records', [{ id: 'period-1', start: '2026-12-01', end: '2026-12-05', flow: 'light', timestamp: '2026-12-01T00:00:00Z' }]);
    expect(period.records[0]).toMatchObject({ id: 'period-1', start: '2026-12-01', end: '2026-12-05', createdAt: '2026-12-01T00:00:00Z' });

    const symptom = migrate('symptom_records', [{ id: 'symptom-1', date: '2026-12-21', symptoms: { cramps: 1 }, mood: 3 }]);
    expect(symptom.records[0]).toMatchObject({ id: 'symptom-1', symptoms: { cramps: 1 }, mood: 3 });
  });

  it('supports skincare product and skin-record structures', () => {
    const product = migrate('skincare_products', [{ id: 'product-1', name: 'Synthetic product', paoMonths: 6, unknownProductField: 42 }]);
    expect(product.records[0]).toMatchObject({ id: 'product-1', name: 'Synthetic product', paoMonths: 6 });
    expect(product.records[0].legacyFields).toEqual({ unknownProductField: 42 });

    const skin = migrate('skin_records', [{ id: 'skin-1', date: '2026-12-21', symptoms: { rash: 1 }, result: 'synthetic result' }]);
    expect(skin.records[0]).toMatchObject({ id: 'skin-1', date: '2026-12-21', symptoms: { rash: 1 } });
  });

  it('supports pet profiles, care records, and pet food records', () => {
    const profile = migrate('pet_profiles', [{ id: 'pet-1', name: 'Synthetic pet', weightKg: 8, lifeStage: 'neutered' }]);
    expect(profile.records[0]).toMatchObject({ id: 'pet-1', name: 'Synthetic pet', weightKg: 8 });

    const care = migrate('pet_care_records', [{ id: 'care-1', petId: 'pet-1', date: '2026-12-21', type: 'Synthetic care', timestamp: '2026-12-21T00:00:00Z' }]);
    expect(care.records[0]).toMatchObject({ id: 'care-1', type: 'Synthetic care', createdAt: '2026-12-21T00:00:00Z' });

    const food = migrate('pet_food_records', [{ id: 'pet-food-1', petId: 'pet-1', date: '2026-12-21', name: 'Synthetic food', grams: 100 }]);
    expect(food.records[0]).toMatchObject({ id: 'pet-food-1', name: 'Synthetic food', grams: 100 });
  });

  it('reports malformed records safely and does not mutate source fixtures', () => {
    const source = [
      { id: 'body-valid', date: '2026-12-21', weight: 55 },
      { id: 'body-invalid-date', date: '2026-02-30', weight: 55 },
      { id: 'body-invalid-number', date: '2026-12-21', weight: 'heavy' },
      { id: 'body-empty', date: '2026-12-21' }
    ];
    const snapshot = structuredClone(source);
    const result = migrate('body_records', source);

    expect(result.records).toHaveLength(1);
    expect(result.failures.map(failure => failure.reason)).toEqual([
      'invalid_calendar_date:date',
      'invalid_type:weight:number|null',
      'missing_measurement'
    ]);
    expect(source).toEqual(snapshot);
    expect(JSON.stringify(result.failures)).not.toContain('heavy');
  });

  it('is deterministic and reports duplicate IDs without arbitrary deduplication', () => {
    const source = [
      { id: 'duplicate', date: '2026-12-21', weight: 55 },
      { id: 'duplicate', date: '2026-12-22', weight: 56 }
    ];
    const first = migrate('body_records', source);
    const second = migrate('body_records', source);

    expect(first.records).toEqual(second.records);
    expect(first.records).toHaveLength(2);
    expect(first.duplicateIndexes).toEqual([1]);
  });

  it('reports missing required fields across supported collections without values or IDs', () => {
    const cases = [
      ['food_records', { date: '2026-12-21', name: 'Synthetic' }],
      ['body_records', { date: '2026-12-21' }],
      ['period_records', { id: 'synthetic-period' }],
      ['symptom_records', { date: '2026-12-21' }],
      ['skincare_products', { name: 'Synthetic' }],
      ['skin_records', { date: '2026-12-21' }],
      ['pet_profiles', { name: 'Synthetic', weightKg: 8 }],
      ['pet_care_records', { date: '2026-12-21', type: 'Synthetic' }],
      ['pet_food_records', { date: '2026-12-21', name: 'Synthetic', grams: 100 }]
    ];
    for (const [collection, record] of cases) {
      const result = migrate(collection, [record]);
      expect(result.failures[0].reason).toMatch(/missing_required_field/);
    }
  });

  it('rejects invalid types, nested objects, arrays, dates and timestamps', () => {
    expect(migrate('body_records', [{ id: 'b', date: '2026-12-21', weight: 'heavy' }]).failures[0].reason).toContain('invalid_type');
    expect(migrate('symptom_records', [{ id: 's', date: '2026-12-21', symptoms: [] }]).failures[0].reason).toContain('invalid_type');
    expect(migrate('pet_profiles', [{ id: 'p', name: 'Synthetic', weightKg: 8, weightHistory: {} }]).failures[0].reason).toContain('invalid_type');
    expect(migrate('period_records', [{ id: 'p', start: '2026-02-30' }]).failures[0].reason).toContain('invalid_calendar_date');
    expect(migrate('body_records', [{ id: 'b', date: '2026-12-21', weight: 55, createdAt: 'not-a-timestamp' }]).failures[0].reason).toContain('invalid_timestamp');
  });

  it('distinguishes explicit null optional fields and preserves unexpected fields', () => {
    const nullable = migrate('period_records', [{ id: 'period-null', start: '2026-12-21', end: null }]);
    expect(nullable.records).toHaveLength(1);

    const explicit = migrate('period_records', [{ id: 'period-explicit', start: '2026-12-21', flow: null }]);
    expect(explicit.records).toHaveLength(0);
    expect(explicit.failures[0].reason).toContain('explicit_null_optional_field');

    const unexpected = migrate('body_records', [{ id: 'body-unexpected', date: '2026-12-21', weight: 55, future: { safe: true } }]);
    expect(unexpected.records[0].legacyFields).toEqual({ future: { safe: true } });

    const legacyFoodNulls = migrateFood([{
      id: 'food-legacy-null', date: '2026-12-21', name: 'Synthetic meal',
      meal: 'กลางวัน', mealId: null, gramsPerUnit: null, sugar: null, sodium: null, edibleFractionSource: null
    }]);
    expect(legacyFoodNulls.failures).toEqual([]);
    expect(legacyFoodNulls.records).toHaveLength(1);
    expect(legacyFoodNulls.records[0]).not.toHaveProperty('mealId');
    expect(legacyFoodNulls.records[0]).not.toHaveProperty('gramsPerUnit');

    const v1FoodNulls = validateRecordOutput({
      id: 'food-v1-null', schemaVersion: '1.0', date: '2026-12-21', name: 'Synthetic meal',
      mealId: null, gramsPerUnit: null, sugar: null, sodium: null, edibleFractionSource: null
    }, 'food_records');
    expect(v1FoodNulls).toEqual({ valid: true });
  });

  it('validates output shape and privacy-safe report contents', () => {
    const invalidOutput = validateRecordOutput({ id: 'synthetic-output', date: '2026-12-21', name: 'Synthetic', schemaVersion: '1.0' }, 'food_records');
    expect(invalidOutput.valid).toBe(true);

    const report = buildMigrationReport({ collection: 'body_records', sourceVersion: 'legacy', targetVersion: '1.0', migratedCount: 0, failedCount: 1, duplicateCount: 0 });
    expect(JSON.stringify(report)).not.toContain('synthetic');
  });

  it('maps legacy timestamp only when canonical timestamp is absent and preserves both sources otherwise', () => {
    const mapped = migrate('body_records', [{ id: 'body-ts', date: '2026-12-21', weight: 55, timestamp: '2026-12-21T00:00:00.000Z' }]);
    expect(mapped.records[0].createdAt).toBe('2026-12-21T00:00:00.000Z');
    expect(mapped.records[0].legacyFields.timestamp).toBe('2026-12-21T00:00:00.000Z');

    const both = migrate('body_records', [{ id: 'body-both', date: '2026-12-21', weight: 55, createdAt: '2026-12-20T00:00:00.000Z', timestamp: '2026-12-21T00:00:00.000Z' }]);
    expect(both.records[0].createdAt).toBe('2026-12-20T00:00:00.000Z');
    expect(both.records[0].legacyFields.timestamp).toBe('2026-12-21T00:00:00.000Z');
  });

  it('strictly validates UTC ISO timestamps and rejects timezone-less or impossible values', () => {
    for (const value of [
      '2026-12-21T00:00:00',
      '2026-12-21T00:00:00+07:00',
      '2026-02-30T00:00:00Z',
      '2026-12-21T24:00:00Z',
      '2026-12-21T00:60:00Z',
      '2026-12-21T00:00:60Z'
    ]) {
      expect(migrate('body_records', [{ id: 'body-ts', date: '2026-12-21', weight: 55, createdAt: value }]).failures[0].reason).toContain('invalid_timestamp');
    }
    const valid = migrate('body_records', [{ id: 'body-ts', date: '2026-12-21', weight: 55, createdAt: '2026-12-21T00:00:00.123Z' }]);
    expect(valid.records).toHaveLength(1);
    expect(valid.records[0].createdAt).toBe('2026-12-21T00:00:00.123Z');
  });

  it('applies timestamp mapping consistently across period, symptom, skin and pet migrations', () => {
    const period = migrate('period_records', [{ id: 'period-ts', start: '2026-12-21', timestamp: '2026-12-21T00:00:00Z' }]);
    expect(period.records[0].createdAt).toBe('2026-12-21T00:00:00Z');

    const symptom = migrate('symptom_records', [{ id: 'symptom-ts', date: '2026-12-21', timestamp: '2026-12-21T00:00:00Z' }]);
    expect(symptom.records[0].updatedAt).toBe('2026-12-21T00:00:00Z');

    const skin = migrate('skin_records', [{ id: 'skin-ts', date: '2026-12-21', timestamp: '2026-12-21T00:00:00Z' }]);
    expect(skin.records[0].updatedAt).toBe('2026-12-21T00:00:00Z');

    const care = migrate('pet_care_records', [{ id: 'care-ts', date: '2026-12-21', type: 'Synthetic', timestamp: '2026-12-21T00:00:00Z' }]);
    expect(care.records[0].createdAt).toBe('2026-12-21T00:00:00Z');
  });

  it('handles low years and leap years without Date.UTC normalization', async () => {
    const { timestamp, calendarDate } = await import('./migrations/legacyUtils.js');
    expect(timestamp('0096-02-29T00:00:00Z')).toBe(true);
    expect(timestamp('0099-02-29T00:00:00Z')).toBe(false);
    expect(timestamp('0000-02-29T00:00:00Z')).toBe(true);
    expect(timestamp('2000-02-29T23:59:59.123Z')).toBe(true);
    expect(timestamp('1900-02-29T00:00:00Z')).toBe(false);
    expect(calendarDate('0096-02-29')).toBe(true);
    expect(calendarDate('0099-02-29')).toBe(false);
  });

  it('covers every application collection with a V1 entity schema', async () => {
    const { COLLECTIONS } = await import('../collections.js');
    expect(Object.keys(SCHEMA_V1.entities).sort()).toEqual([...COLLECTIONS].sort());
  });

  it('migrates the remaining legacy collections and preserves unknown fields', () => {
    const cases = [
      ['custom_foods', { id: 'cf-1', name: 'Synthetic food', calories: 120, protein: 4, carbs: 20, fat: 2, future: 'kept' }, { name: 'Synthetic food', calories: 120 }],
      ['ingredient_blacklist', { id: 'list', ingredients: 'synthetic ingredient', future: true }, { ingredients: 'synthetic ingredient' }],
      ['tracked_products', { id: 'stock-1', name: 'Synthetic item', category: 'home', quantity: 2, future: 'kept' }, { name: 'Synthetic item', quantity: 2 }],
      ['replacement_records', { id: 'replace-1', name: 'Synthetic replacement', date: '2026-12-21', nextDate: '2027-01-21', done: false, future: 'kept' }, { name: 'Synthetic replacement', nextDate: '2027-01-21' }],
      ['lab_records', { id: 'lab-1', date: '2026-12-21', name: 'Synthetic marker', value: 4.2, future: 'kept' }, { name: 'Synthetic marker', value: 4.2 }],
      ['settings', { id: 'profile', kind: 'profile', profile: { height: 160 }, futureSetting: { kept: true } }, { kind: 'profile', profile: { height: 160 } }],
      ['expense_records', { id: 'expense-1', date: '2026-12-21', amount: 120, type: 'expense', category: 'food' }, { date: '2026-12-21', amount: 120 }],
      ['workout_records', { id: 'workout-1', date: '2026-12-21', type: 'strength', sections: {}, performedSets: [] }, { date: '2026-12-21', type: 'strength' }],
      ['workout_templates', { id: 'template-1', name: 'Synthetic plan', type: 'strength', sections: {} }, { name: 'Synthetic plan', type: 'strength' }]
    ];

    for (const [collection, source, expected] of cases) {
      const result = migrate(collection, [source]);
      expect(result.failures, collection).toEqual([]);
      expect(result.records[0], collection).toMatchObject({ id: source.id, schemaVersion: '1.0', ...expected });
      if (Object.hasOwn(source, 'future')) {
        expect(result.records[0].legacyFields, collection).toMatchObject({
          future: collection === 'ingredient_blacklist' ? true : 'kept'
        });
      }
      if (Object.hasOwn(source, 'futureSetting')) {
        expect(result.records[0].legacyFields, collection).toMatchObject({ futureSetting: { kept: true } });
      }
    }
  });

  it('covers representative legacy fixtures for every V1 collection', async () => {
    const fixtures = [
      ['food_records', { id: 'legacy-food', date: '2026-12-21', name: 'Synthetic meal', meal_type: 'มื้อเช้า', calories: 120, timestamp: '2026-12-21T01:00:00Z', unmappedLegacyField: { retained: true } }, { name: 'Synthetic meal', calories: 120, meal_type: 'มื้อเช้า' }],
      ['period_records', { id: 'legacy-period', start: '2026-12-01', end: null, flow: 'light', timestamp: '2026-12-01T01:00:00Z', unmappedLegacyField: { retained: true } }, { start: '2026-12-01', end: null, flow: 'light' }],
      ['body_records', { id: 'legacy-body', date: '2026-12-21', weight: 55, steps: 3000, timestamp: '2026-12-21T01:00:00Z', unmappedLegacyField: { retained: true } }, { date: '2026-12-21', weight: 55, steps: 3000 }],
      ['symptom_records', { id: 'legacy-symptom', date: '2026-12-21', symptoms: { cramps: 1 }, mood: 3, timestamp: '2026-12-21T01:00:00Z', unmappedLegacyField: { retained: true } }, { date: '2026-12-21', symptoms: { cramps: 1 }, mood: 3 }],
      ['custom_foods', { id: 'legacy-custom-food', name: 'Synthetic snack', brand: '', calories: 90, protein: 2, carbs: 12, fat: 3, unmappedLegacyField: { retained: true } }, { name: 'Synthetic snack', brand: '', calories: 90 }],
      ['skincare_products', { id: 'legacy-skincare', name: 'Synthetic cream', openedDate: '2026-12-01', paoMonths: 6, ingredients: 'water', unmappedLegacyField: { retained: true } }, { name: 'Synthetic cream', openedDate: '2026-12-01', paoMonths: 6 }],
      ['skin_records', { id: 'legacy-skin', date: '2026-12-21', symptoms: { redness: 1 }, result: '', timestamp: '2026-12-21T01:00:00Z', unmappedLegacyField: { retained: true } }, { date: '2026-12-21', symptoms: { redness: 1 }, result: '' }],
      ['ingredient_blacklist', { id: 'legacy-blacklist', ingredients: 'fragrance, alcohol', updatedAt: '2026-12-21T01:00:00Z', unmappedLegacyField: { retained: true } }, { ingredients: 'fragrance, alcohol' }],
      ['pet_profiles', { id: 'legacy-pet', name: 'Synthetic cat', weightKg: 4.2, weightHistory: [], timestamp: '2026-12-21T01:00:00Z', unmappedLegacyField: { retained: true } }, { name: 'Synthetic cat', weightKg: 4.2, weightHistory: [] }],
      ['pet_care_records', { id: 'legacy-pet-care', petId: 'legacy-pet', date: '2026-12-21', type: 'vaccine', dueTime: '', timestamp: '2026-12-21T01:00:00Z', unmappedLegacyField: { retained: true } }, { petId: 'legacy-pet', date: '2026-12-21', type: 'vaccine' }],
      ['pet_food_records', { id: 'legacy-pet-food', petId: 'legacy-pet', date: '2026-12-21', name: 'Synthetic food', grams: 100, unmappedLegacyField: { retained: true } }, { petId: 'legacy-pet', name: 'Synthetic food', grams: 100 }],
      ['tracked_products', { id: 'legacy-product', name: 'Synthetic shampoo', category: 'skincare', quantity: 1, expiryDate: null, openedDate: null, unmappedLegacyField: { retained: true } }, { name: 'Synthetic shampoo', category: 'skincare', quantity: 1 }],
      ['replacement_records', { id: 'legacy-replacement', name: 'Filter', date: '2026-12-21', nextDate: null, done: false, unmappedLegacyField: { retained: true } }, { name: 'Filter', date: '2026-12-21', nextDate: null, done: false }],
      ['workout_records', { id: 'legacy-workout', date: '2026-12-21', type: 'strength', sections: {}, performedSets: [], unmappedLegacyField: { retained: true } }, { date: '2026-12-21', type: 'strength', sections: {}, performedSets: [] }],
      ['workout_templates', { id: 'legacy-template', name: 'Synthetic plan', type: 'strength', sections: {}, unmappedLegacyField: { retained: true } }, { name: 'Synthetic plan', type: 'strength', sections: {} }],
      ['expense_records', { id: 'legacy-expense', date: '2026-12-21', amount: 120, category: 'food', type: 'expense', unmappedLegacyField: { retained: true } }, { date: '2026-12-21', amount: 120, category: 'food' }],
      ['settings', { id: 'profile', sex: 'female', birthYear: 1990, heightCm: 165, weightKg: 60, activity: 'light', adjust: 0, meals: [{ id: 'breakfast', name: 'เช้า' }], updatedAt: '2026-12-21T01:00:00Z', unmappedLegacyField: { retained: true } }, { profile: { sex: 'female', birthYear: 1990, heightCm: 165, weightKg: 60, activity: 'light', adjust: 0, meals: [{ id: 'breakfast', name: 'เช้า' }] } }],
      ['lab_records', { id: 'legacy-lab', date: '2026-12-21', name: 'Synthetic marker', value: 4.2, unit: '', unmappedLegacyField: { retained: true } }, { date: '2026-12-21', name: 'Synthetic marker', value: 4.2 }]
    ];
    const { COLLECTIONS } = await import('../collections.js');
    expect(fixtures.map(([collection]) => collection).sort()).toEqual([...COLLECTIONS].sort());

    for (const [collection, fixture, preserved] of fixtures) {
      const first = migrate(collection, [fixture]);
      const repeat = migrate(collection, [fixture]);
      expect(first.failures, `${collection} fixture should migrate`).toEqual([]);
      expect(first.records, `${collection} fixture should be deterministic`).toEqual(repeat.records);
      expect(validateRecordOutput(first.records[0], collection), `${collection} output schema`).toMatchObject({ valid: true });
      expect(first.records[0], `${collection} known data should be preserved`).toMatchObject({ id: fixture.id, schemaVersion: '1.0', ...preserved });
      expect(first.records[0].legacyFields?.unmappedLegacyField, `${collection} unknown data should be preserved`).toEqual({ retained: true });

      const malformed = migrate(collection, [{ ...fixture, id: '' }]);
      expect(malformed.records, `${collection} malformed ID should not migrate`).toEqual([]);
      expect(malformed.failures, `${collection} malformed ID should be reported`).toHaveLength(1);

      const duplicate = migrate(collection, [fixture, fixture]);
      expect(duplicate.duplicateIndexes, `${collection} duplicate IDs should be reported`).toEqual([1]);
    }
  });

  it('keeps the archived Room Code migration UI unreachable from application modules', () => {
    const sourceRoot = fileURLToPath(new URL('../', import.meta.url));
    const applicationFiles = [];
    const visit = directory => {
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const path = join(directory, entry.name);
        if (entry.isDirectory()) visit(path);
        else if (entry.isFile() && entry.name.endsWith('.js') && !entry.name.endsWith('.test.js') && !path.endsWith('/migrate.js')) applicationFiles.push(path);
      }
    };
    visit(sourceRoot);
    for (const path of applicationFiles) {
      const source = readFileSync(path, 'utf8');
      expect(source, `${path} must not load the archived migration UI`).not.toMatch(/(?:import\s*\(|from\s*)['"][^'"]*migrate\.js['"]|\bmountMigrate\s*\(/);
    }
  });

  it('rejects invalid values in extended legacy migrations without leaking payload values', () => {
    expect(migrate('tracked_products', [{ id: 'stock-bad', name: 'x', category: 'home', quantity: 'many' }]).failures[0].reason)
      .toContain('invalid_type:quantity:number');
    expect(migrate('replacement_records', [{ id: 'replace-bad', name: 'x', date: '2026-02-30' }]).failures[0].reason)
      .toContain('invalid_calendar_date');
    expect(migrate('lab_records', [{ id: 'lab-bad', date: '2026-12-21', name: 'x', value: 'high' }]).failures[0].reason)
      .toContain('invalid_type:value:number');
  });

});
