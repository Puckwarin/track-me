import { describe, expect, it } from 'vitest';
import { previewBackupRestore } from './backupRestore.js';
import { buildBackupPayload, collectBackupData } from '../backup.js';
import { COLLECTIONS } from '../collections.js';

const payload = (data = { food_records: [{ id: 'synthetic-food', date: '2026-12-21', name: 'Synthetic', schemaVersion: '1.0', unknownFutureField: 'kept in preview' }] }) => ({
  app: 'Track Me',
  version: '4.8.0',
  schemaVersion: '1.0',
  exportDate: '2026-12-21',
  backupScope: { type: 'partial', collections: ['food_records'] },
  data
});

describe('backup restore preview foundation', () => {
  it('accepts records from the actual backup pipeline without record-level schemaVersion', async () => {
    const data = await collectBackupData('synthetic-user', ['food_records'], async collection => ({
      docs: collection === 'food_records' ? [{
        id: 'pipeline-food',
        data: () => ({ date: '2026-12-21', name: 'Synthetic pipeline food', calories: 100 })
      }] : []
    }));
    const payload = buildBackupPayload(data, '2026-12-21');

    const result = previewBackupRestore(payload);
    expect(payload.backupScope).toEqual({ type: 'partial', collections: ['food_records'] });
    expect(payload.data.food_records[0]).not.toHaveProperty('schemaVersion');
    expect(result.canRestore).toBe(true);
  });

  it('accepts matching record-level schemaVersion and rejects incompatible present versions', () => {
    const matching = payload();
    matching.data.food_records[0].schemaVersion = '1.0';
    expect(previewBackupRestore(matching).canRestore).toBe(true);

    const incompatible = payload();
    incompatible.data.food_records[0].schemaVersion = '0.9';
    const result = previewBackupRestore(incompatible);
    expect(result.collections.food_records.recordErrors).toContainEqual(expect.objectContaining({ field: 'schemaVersion', reason: 'invalid_record_schema_version' }));
    expect(result.canRestore).toBe(false);
  });

  it('generates and previews an actual complete pipeline full backup', async () => {
    const data = await collectBackupData('synthetic-full', COLLECTIONS, async () => ({ docs: [] }));
    const fullPayload = buildBackupPayload(data, '2026-12-22');

    expect(fullPayload.backupScope.type).toBe('full');
    expect(fullPayload.backupScope.collections).toEqual(COLLECTIONS);
    expect(Object.keys(fullPayload.data).sort()).toEqual([...COLLECTIONS].sort());

    const preview = previewBackupRestore(fullPayload);
    expect(preview.compatible).toBe(true);
    expect(preview.canRestore).toBe(true);
  });

  it('rejects missing and incompatible backup envelope schema versions', () => {
    const missing = payload();
    delete missing.schemaVersion;
    expect(previewBackupRestore(missing).errors).toContain('missing_or_incompatible_schema_version');

    const incompatible = payload();
    incompatible.schemaVersion = '2.0';
    expect(previewBackupRestore(incompatible).errors).toContain('missing_or_incompatible_schema_version');
  });

  it('previews a valid partial synthetic backup without destructive operations', () => {
    const result = previewBackupRestore(payload());
    expect(result.compatible).toBe(true);
    expect(result.canRestore).toBe(true);
    expect(result.mode).toBe('preview');
    expect(result.destructive).toBe(false);
    expect(result.operations).toEqual([]);
    expect(result.collections.food_records.records[0]).not.toBe(payload().data.food_records[0]);
  });

  it('reports unknown fields and preserves them in preview records', () => {
    const result = previewBackupRestore(payload());
    expect(result.collections.food_records.unknownFieldCount).toBe(1);
    expect(result.collections.food_records.records[0].unknownFutureField).toBe('kept in preview');
  });

  it('detects duplicate and missing/incompatible backup records', () => {
    const duplicate = payload({ food_records: [
      { id: 'duplicate', date: '2026-12-21', name: 'Synthetic A', schemaVersion: '1.0' },
      { id: 'duplicate', date: '2026-12-22', name: 'Synthetic B', schemaVersion: '1.0' }
    ] });
    expect(previewBackupRestore(duplicate).compatible).toBe(false);

    const missing = payload({ food_records: [{ date: '2026-12-21', name: 'Synthetic', schemaVersion: '1.0' }] });
    expect(previewBackupRestore(missing).errors).toContain('invalid_records');

    const incompatible = { ...payload(), schemaVersion: '999.0' };
    expect(previewBackupRestore(incompatible).errors).toContain('missing_or_incompatible_schema_version');
  });

  it('detects conflicts with existing synthetic records', () => {
    const result = previewBackupRestore(payload(), {
      existingByCollection: { food_records: [{ id: 'synthetic-food' }] }
    });
    expect(result.conflicts).toContainEqual(expect.objectContaining({ collection: 'food_records', reason: 'existing_record_conflict' }));
    expect(result.canRestore).toBe(false);
  });

  it('round trips synthetic full payload data in preview', () => {
    const collections = [
      'food_records','period_records','body_records','symptom_records','custom_foods','skincare_products','skin_records','ingredient_blacklist','pet_profiles','pet_care_records','pet_food_records','tracked_products','replacement_records','workout_records','workout_templates','expense_records','settings','lab_records'
    ];
    const data = Object.fromEntries(collections.map(collection => [collection, []]));
    data.food_records = [{ id: 'round-trip', date: '2026-12-21', name: 'Synthetic', calories: 100, schemaVersion: '1.0' }];
    const source = payload(data);
    source.backupScope = { type: 'full', collections };
    source.data = data;
    const result = previewBackupRestore(source);
    expect(result.collections.food_records.records).toEqual(source.data.food_records);
    expect(result.canRestore).toBe(true);
  });

  it('rejects invalid envelope metadata and export dates', () => {
    expect(previewBackupRestore({ app: 'Track Me', version: '', schemaVersion: '1.0', exportDate: '2026-12-21', backupScope: { type: 'partial', collections: ['food_records'] }, data: {} }).errors).toContain('invalid_backup_version');
    expect(previewBackupRestore({ ...payload(), exportDate: '2026-02-30' }).errors).toContain('invalid_export_date');
  });

  it('rejects invalid full and partial scope declarations deterministically', () => {
    expect(previewBackupRestore({ ...payload(), backupScope: { type: 'full', collections: ['food_records'] } }).errors).toContain('invalid_full_scope');
    expect(previewBackupRestore({ ...payload(), backupScope: { type: 'partial', collections: [] } }).errors).toContain('invalid_partial_scope');
    expect(previewBackupRestore({ ...payload(), backupScope: { type: 'partial', collections: ['food_records', 'food_records'] } }).errors).toContain('duplicate_partial_scope');

    const partialData = payload();
    partialData.backupScope = { type: 'full', collections: ['food_records'] };
    expect(previewBackupRestore(partialData).errors).toContain('invalid_full_scope');

    const fullData = payload({ food_records: [], period_records: [] });
    fullData.data = Object.fromEntries(COLLECTIONS.map(name => [name, []]));
    fullData.backupScope = { type: 'partial', collections: COLLECTIONS };
    expect(previewBackupRestore(fullData).errors).toContain('full_payload_declared_partial');
  });

  it('detects undeclared payload collections and missing declared collections', () => {
    const undeclared = payload({ food_records: payload().data.food_records, settings: [] });
    undeclared.backupScope = { type: 'partial', collections: ['food_records'] };
    expect(previewBackupRestore(undeclared).errors).toContain('undeclared_payload_collection:settings');

    const missing = payload({ food_records: payload().data.food_records });
    missing.backupScope = { type: 'partial', collections: ['food_records', 'body_records'] };
    expect(previewBackupRestore(missing).errors).toContain('missing_declared_collection:body_records');
  });

  it('rejects malformed collection payloads and unsupported canonical collections', () => {
    const malformed = payload({ food_records: {} });
    malformed.backupScope = { type: 'partial', collections: ['food_records'] };
    expect(previewBackupRestore(malformed).errors).toContain('malformed_collection:food_records');

    const unsupported = payload({ custom_foods: [{ id: 'synthetic' }] });
    unsupported.backupScope = { type: 'partial', collections: ['custom_foods'] };
    const result = previewBackupRestore(unsupported);
    expect(result.errors).toContain('invalid_records');
    expect(result.collections.custom_foods.recordErrors).toContainEqual(expect.objectContaining({ field: 'name', reason: 'missing_required_field' }));
    expect(result.canRestore).toBe(false);
  });

  it('reports invalid fields, invalid dates and timestamps', () => {
    const cases = [
      [{ id: 'x', date: '2026-12-21', name: 'Synthetic', schemaVersion: '1.0', calories: 'many' }, 'calories', 'invalid_type:number'],
      [{ id: 'x', date: '2026-02-30', name: 'Synthetic', schemaVersion: '1.0' }, 'date', 'invalid_calendar_date'],
      [{ id: 'x', date: '2026-12-21', name: 'Synthetic', schemaVersion: '1.0', createdAt: '2026-12-21T00:00:00' }, 'createdAt', 'invalid_timestamp']
    ];
    for (const [record, field, reason] of cases) {
      const result = previewBackupRestore(payload({ food_records: [record] }));
      expect(result.collections.food_records.recordErrors).toContainEqual(expect.objectContaining({ field, reason }));
      expect(result.canRestore).toBe(false);
    }
  });

  it('distinguishes nullable and unknown fields deterministically', () => {
    const period = payload({ period_records: [{ id: 'p', start: '2026-12-21', end: null, schemaVersion: '1.0', futureField: 'preserved' }] });
    period.backupScope = { type: 'partial', collections: ['period_records'] };
    const first = previewBackupRestore(period);
    const second = previewBackupRestore(period);
    expect(first.recordErrors).toBeUndefined();
    expect(first.collections.period_records.records[0].futureField).toBe('preserved');
    expect(first).toEqual(second);

    const invalidNull = payload({ period_records: [{ id: 'p', start: '2026-12-21', flow: null, schemaVersion: '1.0' }] });
    invalidNull.backupScope = { type: 'partial', collections: ['period_records'] };
    expect(previewBackupRestore(invalidNull).collections.period_records.recordErrors).toContainEqual(expect.objectContaining({ field: 'flow', reason: 'explicit_null_optional_field' }));
  });

  it('handles empty collections across the complete supported V1 scope', () => {
    const allCollections = [
      'food_records','period_records','body_records','symptom_records','custom_foods','skincare_products','skin_records','ingredient_blacklist','pet_profiles','pet_care_records','pet_food_records','tracked_products','replacement_records','workout_records','workout_templates','expense_records','settings','lab_records'
    ];
    const data = Object.fromEntries(allCollections.map(name => [name, []]));
    const full = { app: 'Track Me', version: '4.8.0', schemaVersion: '1.0', exportDate: '2026-12-21', backupScope: { type: 'full', collections: allCollections }, data };
    const result = previewBackupRestore(full);
    expect(result.errors).toEqual([]);
    expect(result.canRestore).toBe(true);

    const emptyPartial = payload({ period_records: [] });
    emptyPartial.backupScope = { type: 'partial', collections: ['period_records'] };
    expect(previewBackupRestore(emptyPartial).collections.period_records.recordCount).toBe(0);
  });
});
