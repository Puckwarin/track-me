import { beforeEach, describe, expect, it, vi } from 'vitest';

const { store, stored, calls, syncWatch, previewState, previewAdd, reportRuntimeError } = vi.hoisted(() => {
  const stored = new Map();
  const calls = [];
  const store = {
    list: vi.fn(async (uid, collectionName, options = {}) => {
      calls.push(['list', uid, collectionName, options]);
      return [...stored.entries()].map(([id, record]) => ({ ...record, id }))
        .filter(record => (!options.from || record.date >= options.from) && (!options.to || record.date <= options.to));
    }),
    get: vi.fn(async (uid, collectionName, id) => {
      calls.push(['get', uid, collectionName, id]);
      return stored.get(id) ?? null;
    }),
    create: vi.fn(async (uid, collectionName, record) => {
      calls.push(['create', uid, collectionName, record]);
      if (stored.has(record.id)) {
        const error = new Error('record_already_exists');
        error.code = 'record_already_exists';
        throw error;
      }
      stored.set(record.id, structuredClone(record));
    }),
    update: vi.fn(async (uid, collectionName, id, transform) => {
      calls.push(['update', uid, collectionName, id]);
      if (!stored.has(id)) {
        const error = new Error('record_not_found');
        error.code = 'record_not_found';
        throw error;
      }
      const next = transform(structuredClone(stored.get(id)));
      stored.set(id, structuredClone(next));
      return next;
    }),
    delete: vi.fn(async (uid, collectionName, id) => {
      calls.push(['delete', uid, collectionName, id]);
      return stored.delete(id);
    })
  };
  return {
    store, stored, calls, syncWatch: vi.fn(), previewState: { enabled: false },
    previewAdd: vi.fn(async () => ({ id: 'preview-food-id' })),
    reportRuntimeError: vi.fn()
  };
});

vi.mock('firebase/firestore', () => ({
  doc: () => ({ id: 'synthetic-food-id' }),
  query: (...args) => ({ args }),
  where: (...args) => ({ where: args })
}));
vi.mock('./firestore.js', () => ({ userCol: (...args) => args, userDoc: (...args) => args }));
vi.mock('./repositories/firestoreRecordStore.js', () => ({ firestoreRecordStore: store }));
vi.mock('./sync.js', () => ({ watch: (...args) => syncWatch(...args) }));
vi.mock('./overviewLogic.js', () => ({ clearOverviewCacheForUid: vi.fn() }));
vi.mock('./runtimeErrorMonitor.js', () => ({ reportRuntimeError: (...args) => reportRuntimeError(...args) }));
vi.mock('./preview.js', () => ({
  getPreviewRecordsInRange: vi.fn(() => []),
  isPreviewMode: () => previewState.enabled,
  previewAddCustomFood: vi.fn(),
  previewAddFood: (...args) => previewAdd(...args),
  previewDeleteCustomFood: vi.fn(),
  previewDeleteFood: vi.fn(),
  previewUpdateCustomFood: vi.fn(),
  previewUpdateFood: vi.fn(),
  registerPreviewFoodWatcher: vi.fn()
}));

import {
  addCustomFood, addFoodRecord, deleteCustomFood, deleteFoodRecord, getFoodRecordsInRange,
  updateCustomFood, updateFoodRecord, watchFoodRecords
} from './foodService.js';

describe('food service V1 repository integration', () => {
  beforeEach(() => {
    stored.clear();
    calls.length = 0;
    previewState.enabled = false;
    vi.clearAllMocks();
  });

  it('creates, reads, updates and deletes through the UID-scoped repository', async () => {
    const created = await addFoodRecord('synthetic-user-a', {
      date: '2026-12-22', meal: 'Lunch', name: 'Synthetic rice', calories: 420,
      protein: 20, carbs: 60, fat: 8, createdAt: new Date('2026-12-22T10:00:00Z')
    });
    expect(created).toEqual({ id: 'synthetic-food-id' });
    expect(stored.get(created.id)).toMatchObject({
      id: created.id, schemaVersion: '1.0', date: '2026-12-22', name: 'Synthetic rice',
      createdAt: '2026-12-22T10:00:00.000Z'
    });

    const listed = await getFoodRecordsInRange('synthetic-user-a', '2026-12-22', '2026-12-22');
    expect(listed.docs.map(item => item.data().name)).toEqual(['Synthetic rice']);
    expect(calls[1]).toEqual(['list', 'synthetic-user-a', 'food_records', { from: '2026-12-22', to: '2026-12-22' }]);

    await updateFoodRecord('synthetic-user-a', created.id, { calories: 450, updatedAt: new Date('2026-12-22T11:00:00Z') });
    expect(stored.get(created.id)).toMatchObject({ calories: 450, updatedAt: '2026-12-22T11:00:00.000Z' });
    await expect(deleteFoodRecord('synthetic-user-a', created.id)).resolves.toBe(true);
    expect(calls.filter(call => ['create', 'update', 'delete'].includes(call[0])).map(call => call.slice(0, 3))).toEqual([
      ['create', 'synthetic-user-a', 'food_records'],
      ['update', 'synthetic-user-a', 'food_records'],
      ['delete', 'synthetic-user-a', 'food_records']
    ]);
  });

  it('converts legacy food records on read while preserving known nutrition and unknown fields', async () => {
    stored.set('legacy-food', {
      id: 'spoofed-id', date: '2026-12-21', name: 'Synthetic legacy food', calories: 100,
      sugar: 7, sodium: 30, timestamp: new Date('2026-12-21T08:00:00Z'), futureValue: 'preserve'
    });
    const result = await getFoodRecordsInRange('synthetic-user-b', '2026-12-21', '2026-12-21');
    expect(result.docs[0].id).toBe('legacy-food');
    expect(result.docs[0].data()).toMatchObject({
      id: 'legacy-food', schemaVersion: '1.0', calories: 100, sugar: 7, sodium: 30,
      createdAt: '2026-12-21T08:00:00.000Z', legacyFields: { futureValue: 'preserve' }
    });
    expect(calls[0][1]).toBe('synthetic-user-b');
  });

  it('validates and converts live snapshot records through the repository model', () => {
    const listener = vi.fn();
    const stop = vi.fn();
    syncWatch.mockReturnValue(stop);
    const unsubscribe = watchFoodRecords('synthetic-user-c', '2026-12-20', listener);
    expect(unsubscribe).toBe(stop);
    const snapshotCallback = syncWatch.mock.calls[0][2];
    snapshotCallback([{ id: 'live-food', date: '2026-12-20', name: 'Synthetic live meal', calories: 90 }]);
    expect(listener).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'live-food', schemaVersion: '1.0', name: 'Synthetic live meal' })
    ]);
  });

  it('decodes legacy and V1 food_records with null optional fields without dropping records', async () => {
    stored.set('legacy-nulls', {
      id: 'legacy-nulls', date: '2026-12-20', name: 'Legacy meal with nulls',
      meal: 'กลางวัน', mealId: null, gramsPerUnit: null, sugar: null, sodium: null,
      edibleFractionSource: null, calories: 320, protein: 20, carbs: 35, fat: 10
    });
    stored.set('v1-nulls', {
      id: 'v1-nulls', schemaVersion: '1.0', date: '2026-12-20', name: 'V1 meal with nulls',
      meal: 'เย็น', mealId: null, gramsPerUnit: null, sugar: null, sodium: null,
      edibleFractionSource: null, calories: 410, protein: 28, carbs: 40, fat: 14
    });

    const listed = await getFoodRecordsInRange('synthetic-user-c', '2026-12-20', '2026-12-20');
    expect(listed.docs.map(item => item.data().id)).toEqual(['legacy-nulls', 'v1-nulls']);
    expect(listed.docs[0].data()).not.toHaveProperty('mealId');
    expect(listed.docs[0].data()).not.toHaveProperty('gramsPerUnit');
    expect(listed.docs[1].data()).toMatchObject({ id: 'v1-nulls', mealId: null, gramsPerUnit: null });
  });

  it('still delivers valid snapshot records and reports error when one record fails decode', () => {
    const listener = vi.fn();
    syncWatch.mockReturnValue(vi.fn());
    watchFoodRecords('synthetic-user-c', '2026-12-20', listener);
    const snapshotCallback = syncWatch.mock.calls[0][2];
    snapshotCallback([
      { id: 'bad-food', date: 'not-a-date', name: 'Broken doc' },
      { id: 'good-food', schemaVersion: '1.0', date: '2026-12-20', name: 'Valid meal', calories: 250, mealId: null, gramsPerUnit: null }
    ]);
    expect(listener).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'good-food', name: 'Valid meal', calories: 250 })
    ]);
    expect(reportRuntimeError).toHaveBeenCalledTimes(1);
    expect(reportRuntimeError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ category: 'firebase', source: 'food_decode' })
    );
  });

  it('preserves valid food records in getFoodRecordsInRange when one legacy doc fails decode', async () => {
    stored.set('bad-range-food', { id: 'bad-range-food', date: '2026-12-20', name: '' });
    stored.set('good-range-food', {
      id: 'good-range-food', schemaVersion: '1.0', date: '2026-12-20', name: 'Valid ranged meal', calories: 310
    });
    const listed = await getFoodRecordsInRange('synthetic-user-c', '2026-12-01', '2026-12-31');
    expect(listed.docs.map(item => item.data().id)).toEqual(['good-range-food']);
    expect(reportRuntimeError).toHaveBeenCalledTimes(1);
    expect(reportRuntimeError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ category: 'firebase', source: 'food_decode' })
    );
  });

  it('routes custom food CRUD through the same V1 repository contract', async () => {
    const added = await addCustomFood('synthetic-user-d', {
      name: 'Synthetic yogurt', unit: 'cup', calories: 90, protein: 8, carbs: 10, fat: 2
    });
    expect(stored.get(added.id)).toMatchObject({ id: added.id, schemaVersion: '1.0', name: 'Synthetic yogurt' });
    await updateCustomFood('synthetic-user-d', added.id, { favorite: true });
    expect(stored.get(added.id).favorite).toBe(true);
    await expect(deleteCustomFood('synthetic-user-d', added.id)).resolves.toBe(true);
    expect(calls.filter(call => ['create', 'update', 'delete'].includes(call[0])).every(call => call[2] === 'custom_foods')).toBe(true);
  });

  it('keeps preview writes in the in-memory preview store', async () => {
    previewState.enabled = true;
    const record = { date: '2026-12-22', name: 'Preview meal', calories: 20 };
    await expect(addFoodRecord('preview-guest', record)).resolves.toEqual({ id: 'preview-food-id' });
    expect(previewAdd).toHaveBeenCalledWith(record);
    expect(store.create).not.toHaveBeenCalled();
  });
});
