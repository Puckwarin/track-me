import { describe, expect, it } from 'vitest';
import { previewBackupRestore } from './backupRestore.js';
import { createApprovedRestorePlan, executeApprovedRestorePlan } from './restorePlan.js';

const payload = (records) => ({
  app: 'Track Me',
  version: '4.8.0',
  schemaVersion: '1.0',
  exportDate: '2026-12-22',
  backupScope: { type: 'partial', collections: ['food_records'] },
  data: { food_records: records }
});

describe('approved restore plans', () => {
  it('uses stable IDs for existing conflicts regardless of source order', async () => {
    const source = payload([
      { id: 'b', date: '2026-12-22', name: 'B' },
      { id: 'a', date: '2026-12-22', name: 'A' },
      { id: 'c', date: '2026-12-22', name: 'C' }
    ]);
    const preview = previewBackupRestore(source, { existingByCollection: { food_records: [{ id: 'unrelated' }, { id: 'a' }, { id: 'other' }] } });
    expect(preview.conflicts.filter(c => c.reason === 'existing_record_conflict')).toEqual([
      { collection: 'food_records', reason: 'existing_record_conflict', index: 1, id: 'a' }
    ]);

    const existingByCollection = { food_records: [{ id: 'unrelated' }, { id: 'a' }, { id: 'other' }] };
    const skip = createApprovedRestorePlan(preview, { uid: 'uid-1', epoch: 1, selectedCollections: ['food_records'], mode: 'skip', payload: source, existingByCollection });
    expect(skip.ok).toBe(true);
    expect(skip.plan.rows.map(row => row.id)).toEqual(['b', 'c']);

    const overwrite = createApprovedRestorePlan(preview, { uid: 'uid-1', epoch: 1, selectedCollections: ['food_records'], mode: 'overwrite', payload: source, existingByCollection });
    expect(overwrite.plan.rows.map(row => row.id)).toEqual(['b', 'a', 'c']);
  });

  it('does not change an approved plan after source payload or plan mutation attempts', async () => {
    const source = payload([{ id: 'safe', date: '2026-12-22', name: 'Safe' }]);
    const preview = previewBackupRestore(source);
    const result = createApprovedRestorePlan(preview, { uid: 'uid-1', epoch: 1, selectedCollections: ['food_records'], mode: 'skip', payload: source });
    source.data.food_records[0].name = 'Changed';
    expect(result.plan.rows[0].id).toBe('safe');
    expect(result.plan.rows[0].data.name).toBe('Safe');
    expect(() => { result.plan.rows[0].id = 'injected'; }).toThrow();
  });

  it('blocks invalid backup scope and unknown/unsupported collections', async () => {
    const invalid = payload([{ id: 'safe', date: '2026-12-22', name: 'Safe' }]);
    invalid.backupScope.collections = [];
    const preview = previewBackupRestore(invalid);
    expect(createApprovedRestorePlan(preview, { uid: 'uid-1', epoch: 1, selectedCollections: ['food_records'], mode: 'skip', payload: invalid }).reason).toBe('backup_invalid');

    const unknown = payload([{ id: 'safe', date: '2026-12-22', name: 'Safe' }]);
    unknown.data.mystery_collection = [{ id: 'x' }];
    unknown.backupScope.collections = ['food_records'];
    expect(previewBackupRestore(unknown).backupValid).toBe(false);
  });

  it('rejects stale existing state and stale sessions', async () => {
    const source = payload([{ id: 'a', date: '2026-12-22', name: 'A' }]);
    const preview = previewBackupRestore(source);
    const created = createApprovedRestorePlan(preview, { uid: 'uid-1', epoch: 1, selectedCollections: ['food_records'], mode: 'skip', payload: source });
    const stale = await executeApprovedRestorePlan(created.plan, {
      uid: 'uid-1',
      epoch: 1,
      isCurrent: () => true,
      fetchExisting: async () => [{ id: 'a' }]
    });
    expect(stale.status).toBe('stale_plan');

    const session = await executeApprovedRestorePlan(created.plan, {
      uid: 'uid-2',
      epoch: 1,
      isCurrent: () => true,
      fetchExisting: async () => []
    });
    expect(session.status).toBe('session_interruption');
  });

  it('reserves a plan synchronously so concurrent executions cannot both authorize', async () => {
    let resolveFetch;
    const fetchGate = new Promise(resolve => { resolveFetch = resolve; });
    const source = payload([{ id: 'a', date: '2026-12-22', name: 'A' }]);
    const preview = previewBackupRestore(source);
    const created = createApprovedRestorePlan(preview, { uid: 'uid-1', epoch: 1, selectedCollections: ['food_records'], mode: 'skip', payload: source });
    const context = { uid: 'uid-1', epoch: 1, isCurrent: () => true, fetchExisting: () => fetchGate };

    const first = executeApprovedRestorePlan(created.plan, context);
    const second = executeApprovedRestorePlan(created.plan, context);
    const secondResult = await second;
    expect(secondResult.status).toBe('duplicate_submission');
    resolveFetch([]);
    const firstResult = await first;
    expect(firstResult.ok).toBe(true);
  });
});
