import { describe, expect, it } from 'vitest';
import { previewBackupRestore } from './backupRestore.js';

const payload = (data = { food_records: [{ id: 'synthetic-food', date: '2026-12-21', name: 'Synthetic', unknownFutureField: 'kept in preview' }] }) => ({
  app: 'Track Me',
  version: '4.8.0',
  schemaVersion: '1.0',
  exportDate: '2026-12-21',
  backupScope: { type: 'partial', collections: ['food_records'] },
  data
});

describe('backup restore preview foundation', () => {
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
      { id: 'duplicate', date: '2026-12-21', name: 'Synthetic A' },
      { id: 'duplicate', date: '2026-12-22', name: 'Synthetic B' }
    ] });
    expect(previewBackupRestore(duplicate).compatible).toBe(false);

    const missing = payload({ food_records: [{ date: '2026-12-21', name: 'Synthetic' }] });
    expect(previewBackupRestore(missing).errors).toContain('invalid_records');

    const incompatible = { ...payload(), schemaVersion: '999.0' };
    expect(previewBackupRestore(incompatible).errors).toContain('missing_or_incompatible_schema_version');
  });

  it('detects conflicts with existing synthetic records', () => {
    const result = previewBackupRestore(payload(), {
      existingByCollection: { food_records: [{ id: 'synthetic-food' }] }
    });
    expect(result.conflicts).toContainEqual({ collection: 'food_records', reason: 'existing_record_conflict' });
    expect(result.canRestore).toBe(false);
  });

  it('round trips synthetic full payload data in preview', () => {
    const collections = [
      'food_records','period_records','body_records','symptom_records','custom_foods','skincare_products','skin_records','ingredient_blacklist','pet_profiles','pet_care_records','pet_food_records','tracked_products','replacement_records','workout_records','workout_templates','expense_records','settings','lab_records'
    ];
    const data = Object.fromEntries(collections.map(collection => [collection, []]));
    data.food_records = [{ id: 'round-trip', date: '2026-12-21', name: 'Synthetic', calories: 100 }];
    const source = payload(data);
    source.backupScope = { type: 'full', collections };
    source.data = data;
    const result = previewBackupRestore(source);
    expect(result.collections.food_records.records).toEqual(source.data.food_records);
  });
});
