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
});
