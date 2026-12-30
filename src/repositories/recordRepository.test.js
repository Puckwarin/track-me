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
    createMany: vi.fn(async (_uid, _collection, records) => {
      if (records.some(record => data.has(record.id))) {
        const error = new Error('record_already_exists');
        error.code = 'record_already_exists';
        throw error;
      }
      records.forEach(record => data.set(record.id, structuredClone(record)));
    }),
    mutateMany: vi.fn(async (_uid, operations) => {
      const nextData = new Map([...data].map(([id, record]) => [id, structuredClone(record)]));
      const results = [];
      for (const operation of operations) {
        const current = nextData.get(operation.id);
        if (operation.type === 'create' && current) {
          const error = new Error('record_already_exists');
          error.code = error.message;
          throw error;
        }
        if (operation.type !== 'create' && operation.type !== 'replace' && !current) {
          const error = new Error('record_not_found');
          error.code = error.message;
          throw error;
        }
        if (operation.type === 'delete') { nextData.delete(operation.id); results.push(null); }
        else if (operation.type === 'update') {
          const next = operation.transform(structuredClone(current));
          nextData.set(operation.id, structuredClone(next));
          results.push(next);
        } else {
          nextData.set(operation.id, structuredClone(operation.record));
          results.push(operation.record);
        }
      }
      data.clear();
      nextData.forEach((record, id) => data.set(id, record));
      return results;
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
    upsert: vi.fn(async (_uid, _collection, id, transform) => {
      const next = transform(data.has(id) ? structuredClone(data.get(id)) : null);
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

  it('normalizes Date values to V1 UTC timestamps before create persistence', async () => {
    const store = makeStore();
    const repository = createRecordRepository(store);
    const record = { ...food('food-timestamp'), createdAt: new Date('2026-12-22T10:00:00Z') };
    await repository.create('uid-1', 'food_records', record);
    expect(store.data.get(record.id).createdAt).toBe('2026-12-22T10:00:00.000Z');
  });

  it('validates and creates a batch atomically through the store contract', async () => {
    const store = makeStore();
    const repository = createRecordRepository(store);
    await repository.createMany('uid-1', 'food_records', [food('food-a'), food('food-b')]);
    expect(store.data.has('food-a')).toBe(true);
    expect(store.data.has('food-b')).toBe(true);
    await expect(repository.createMany('uid-1', 'food_records', [food('food-c'), food('food-a')]))
      .rejects.toMatchObject({ code: 'record_already_exists' });
    expect(store.data.has('food-c')).toBe(false);
  });

  it('validates a combined mutation before atomically applying create, update and delete operations', async () => {
    const store = makeStore([food('food-old'), food('food-delete')]);
    const repository = createRecordRepository(store);
    await repository.mutateMany('uid-1', [
      { type: 'create', collection: 'food_records', record: food('food-new') },
      { type: 'update', collection: 'food_records', id: 'food-old', patch: { calories: 200 } },
      { type: 'delete', collection: 'food_records', id: 'food-delete' }
    ]);
    expect(store.data.get('food-old').calories).toBe(200);
    expect(store.data.has('food-new')).toBe(true);
    expect(store.data.has('food-delete')).toBe(false);

    await expect(repository.mutateMany('uid-1', [
      { type: 'create', collection: 'food_records', record: food('food-atomic') },
      { type: 'update', collection: 'food_records', id: 'missing', patch: { calories: 50 } }
    ])).rejects.toMatchObject({ code: 'record_not_found' });
    expect(store.data.has('food-atomic')).toBe(false);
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

  it('atomically upserts validated fields while preserving an existing legacy record', async () => {
    const store = makeStore([{ id: 'zepp_2026-12-22', date: '2026-12-22', weight: 55, note: 'keep' }]);
    const repository = createRecordRepository(store);
    const updated = await repository.upsert('uid-1', 'body_records', 'zepp_2026-12-22', {
      steps: 8200, sleepHours: 7.5, schemaVersion: '1.0'
    });
    expect(updated).toMatchObject({ id: 'zepp_2026-12-22', schemaVersion: '1.0', weight: 55, note: 'keep', steps: 8200 });

    const created = await repository.upsert('uid-1', 'body_records', 'zepp_2026-12-23', {
      date: '2026-12-23', steps: 9000
    });
    expect(created).toMatchObject({ id: 'zepp_2026-12-23', schemaVersion: '1.0', date: '2026-12-23', steps: 9000 });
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

  it('deletes optional non-nullable fields when cleared with null in update/mutateMany patches while preserving strict required and nullable checks', async () => {
    const workout = {
      id: 'w-1',
      schemaVersion: '1.0',
      date: '2026-12-28',
      type: 'strength',
      status: 'done',
      completionStatus: 'complete',
      effortLevel: 'moderate',
      sessionRpe: 6,
      postSymptom: 'normal',
      nextDayRecovery: 'good',
      nextDayRecoveryDate: '2026-12-29'
    };
    const care = {
      id: 'c-1',
      schemaVersion: '1.0',
      date: '2026-12-28',
      type: 'วัคซีน',
      dismissedFor: '2026-12-28'
    };
    const period = {
      id: 'p-1',
      schemaVersion: '1.0',
      start: '2026-12-20',
      end: '2026-12-25'
    };
    const store = makeStore([workout, care, period]);
    const repository = createRecordRepository(store);

    const updatedWorkout = await repository.update('uid-1', 'workout_records', 'w-1', {
      status: 'planned',
      completionStatus: null,
      effortLevel: null,
      sessionRpe: null,
      postSymptom: null,
      nextDayRecovery: null,
      nextDayRecoveryDate: null
    });
    expect(updatedWorkout.status).toBe('planned');
    expect(updatedWorkout).not.toHaveProperty('nextDayRecovery');
    expect(updatedWorkout).not.toHaveProperty('nextDayRecoveryDate');
    expect(updatedWorkout).not.toHaveProperty('completionStatus');
    expect(updatedWorkout).not.toHaveProperty('effortLevel');
    expect(updatedWorkout).not.toHaveProperty('sessionRpe');
    expect(updatedWorkout).not.toHaveProperty('postSymptom');
    expect(store.data.get('w-1')).not.toHaveProperty('nextDayRecovery');

    await repository.mutateMany('uid-1', [
      { type: 'update', collection: 'pet_care_records', id: 'c-1', patch: { dismissedFor: null, remindDays: 7 } }
    ]);
    expect(store.data.get('c-1')).not.toHaveProperty('dismissedFor');
    expect(store.data.get('c-1').remindDays).toBe(7);

    // Nullable optional field keeps explicit null
    const updatedPeriod = await repository.update('uid-1', 'period_records', 'p-1', { end: null });
    expect(updatedPeriod.end).toBeNull();

    // Required field still rejects explicit null
    await expect(repository.update('uid-1', 'workout_records', 'w-1', { date: null }))
      .rejects.toMatchObject({ code: 'explicit_null_required_field:date' });
  });
});

