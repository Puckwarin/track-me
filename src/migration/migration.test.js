import { describe, expect, it } from 'vitest';
import { migrateCollection } from './migrationEngine.js';
import { migrationRegistry } from './migrationRegistry.js';
import { buildMigrationReport, summarizeFailures } from './migrationReporter.js';
import { SCHEMA_V1 } from './schema/v1.js';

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
    expect(result.failures).toEqual([{ index: 1, reason: 'missing_required_field:date' }]);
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
      'invalid_calendar_date',
      'invalid_field_type:weight',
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
});
