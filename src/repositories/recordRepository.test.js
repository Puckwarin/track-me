import { describe, expect, it, vi } from 'vitest';
import { createRecordRepository, RecordRepositoryError } from './recordRepository.js';

function makeStore(seed = []) {
  const data = new Map(seed.map(record => [record.id, structuredClone(record)]));
  return {
    list: vi.fn(async () => [...data.values()].map(value => structuredClone(value))),
    get: vi.fn(async (_uid, _collection, id) => data.has(id) ? structuredClone(data.get(id)) : null),
    set: vi.fn(async (_uid, _collection, id, value) => data.set(id, structuredClone(value))),
    create: vi.fn(async (_uid, _collection, value) => {
      if (data.has(value.id)) {
        const error = new Error('record_already_exists');
        error.code = 'record_already_exists';
        throw error;
      }
      data.set(value.id, structuredClone(value));
    }),
    replace: vi.fn(async (_uid, _collection, value) => data.set(value.id, structuredClone(value))),
    update: vi.fn(async (_uid, _collection, id, transform) => {
      if (!data.has(id)) {
        const error = new Error('record_not_found');
        error.code = 'record_not_found';
        throw error;
      }
      const next = transform(structuredClone(data.get(id)));
      data.set(id, structuredClone(next));
      return next;
    }),
    delete: vi.fn(async (_uid, _collection, id) => data.delete(id)),
    data
  };
}

const food = (id = 'food-1') => ({
  id, date: '2026-12-22', name: 'Synthetic meal', calories: 120, schemaVersion: '1.0'
});

describe('V1 record repository', () => {
  it('requires an authenticated UID and supported V1 collection', async () => {
    const repository = createRecordRepository(makeStore());
    await expect(repository.list('', 'food_records')).rejects.toMatchObject({ code: 'auth_required' });
    await expect(repository.list('uid-1', 'unknown')).rejects.toMatchObject({ code: 'unsupported_collection' });
  });

  it('validates records before create and scopes the store call by UID', async () => {
    const store = makeStore();
    const repository = createRecordRepository(store);
    await repository.create('uid-1', 'food_records', food());
    expect(store.create).toHaveBeenCalledWith('uid-1', 'food_records', food());
    await expect(repository.create('uid-1', 'food_records', { ...food('bad'), date: '2026-02-30' }))
      .rejects.toBeInstanceOf(RecordRepositoryError);
  });

  it('rejects duplicate IDs through the adapter create contract', async () => {
    const store = makeStore([food()]);
    const repository = createRecordRepository(store);
    await expect(repository.create('uid-1', 'food_records', food())).rejects.toMatchObject({ code: 'record_already_exists' });
  });

  it('rejects adapters that cannot guarantee atomic mutations', () => {
    const store = makeStore();
    delete store.create;
    expect(() => createRecordRepository(store)).toThrowError(RecordRepositoryError);
  });

  it('validates before replacing a deterministic record ID', async () => {
    const store = makeStore();
    const repository = createRecordRepository(store);
    const record = { id: '2026-12-22', date: '2026-12-22', symptoms: { cramps: 1 }, schemaVersion: '1.0' };
    await expect(repository.replace('uid-1', 'symptom_records', record)).resolves.toEqual(record);
    expect(store.replace).toHaveBeenCalledWith('uid-1', 'symptom_records', record);
    await expect(repository.replace('uid-1', 'symptom_records', { ...record, date: 'bad-date' }))
      .rejects.toMatchObject({ code: 'invalid_calendar_date:date' });
  });

  it('allows only one concurrent create for the same document ID', async () => {
    const store = makeStore();
    const repository = createRecordRepository(store);
    const results = await Promise.allSettled([
      repository.create('uid-1', 'food_records', food()),
      repository.create('uid-1', 'food_records', food())
    ]);
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter(result => result.status === 'rejected')).toHaveLength(1);
    expect(results.find(result => result.status === 'rejected').reason.code).toBe('record_already_exists');
  });

  it('updates through a validated merge and keeps record identity immutable', async () => {
    const store = makeStore([food()]);
    const repository = createRecordRepository(store);
    const updated = await repository.update('uid-1', 'food_records', 'food-1', { calories: 150 });
    expect(updated.calories).toBe(150);
    expect(store.update).toHaveBeenCalledOnce();
    await expect(repository.update('uid-1', 'food_records', 'food-1', { id: 'food-2' }))
      .rejects.toMatchObject({ code: 'record_id_immutable' });
  });

  it('returns null for missing reads and false for missing deletes', async () => {
    const store = makeStore();
    const repository = createRecordRepository(store);
    await expect(repository.get('uid-1', 'food_records', 'missing')).resolves.toBeNull();
    await expect(repository.delete('uid-1', 'food_records', 'missing')).resolves.toBe(false);
    await repository.create('uid-1', 'food_records', food());
    await expect(repository.delete('uid-1', 'food_records', 'food-1')).resolves.toBe(true);
    expect(store.delete).toHaveBeenCalledTimes(2);
  });

  it('validates records returned by the persistence adapter', async () => {
    const store = makeStore();
    store.list.mockResolvedValue([{ ...food(), date: 'invalid' }]);
    const repository = createRecordRepository(store);
    await expect(repository.list('uid-1', 'food_records')).rejects.toMatchObject({ code: 'invalid_calendar_date:date' });
  });
});
