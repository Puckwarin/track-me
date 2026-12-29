import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, setDoc, where } from 'firebase/firestore';
import {
  MAX_BATCH_OPS,
  commitChunkedOperations,
  planSafeImportWrites
} from './batch.js';
import { planLegacyRoomMigration } from './migrate.js';
import { createRecordRepository } from './repositories/recordRepository.js';
import { createFirestoreRecordStore } from './repositories/firestoreRecordStore.js';
import { SANITIZERS } from './schema.js';

const emulatorAvailable = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
if (process.env.REQUIRE_FIRESTORE_EMULATOR === '1' && !emulatorAvailable) {
  throw new Error('Firestore Emulator is required, but FIRESTORE_EMULATOR_HOST is not set.');
}
const emuTest = describe.skipIf(!emulatorAvailable);

let productionEnv;
let migrationEnv;

function normalizeExpenseForImport(rec) {
  return {
    type: String(rec?.type || 'expense'),
    amount: Math.round((Number(rec?.amount) || 0) * 100) / 100,
    date: String(rec?.date || ''),
    time: String(rec?.time || ''),
    merchant: String(rec?.merchant || '').trim().toLowerCase(),
    category: String(rec?.category || '').trim()
  };
}

emuTest('Phase 1 Firestore Emulator Persistence Integration (QA-P1-01-05-EMU, QA-P1-02-05/06/08/09/10, RT-12)', () => {
  beforeAll(async () => {
    productionEnv = await initializeTestEnvironment({
      projectId: 'track-me-rules-test',
      firestore: {
        rules: await readFile(new URL('../firestore.rules', import.meta.url), 'utf8')
      }
    });
  });

  beforeEach(async () => {
    await productionEnv.clearFirestore();
  });

  it('uses atomic V1 repository CRUD and isolates account paths', async () => {
    const db = productionEnv.authenticatedContext('alice').firestore();
    const repository = createRecordRepository(createFirestoreRecordStore(db));
    const record = {
      id: 'v1-food-atomic', schemaVersion: '1.0', date: '2026-12-22', name: 'Synthetic meal',
      calories: 100, protein: 8, carbs: 12, fat: 3, createdAt: '2026-12-22T10:00:00.000Z'
    };

    await repository.create('alice', 'food_records', record);
    const listed = await repository.list('alice', 'food_records', { from: '2026-12-22', to: '2026-12-22' });
    expect(listed).toEqual([record]);

    const concurrentUpdates = await Promise.allSettled([
      repository.update('alice', 'food_records', record.id, { calories: 150 }),
      repository.update('alice', 'food_records', record.id, { protein: 12 })
    ]);
    expect(concurrentUpdates).toEqual([
      { status: 'fulfilled', value: expect.any(Object) },
      { status: 'fulfilled', value: expect.any(Object) }
    ]);
    await expect(repository.create('alice', 'food_records', record)).rejects.toMatchObject({ code: 'record_already_exists' });
    await expect(repository.get('alice', 'food_records', record.id)).resolves.toMatchObject({ calories: 150, protein: 12 });
    await expect(repository.get('bob', 'food_records', record.id)).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(repository.delete('alice', 'food_records', record.id)).resolves.toBe(true);
    await expect(repository.delete('alice', 'food_records', record.id)).resolves.toBe(false);

    const symptoms = { id: '2026-12-22', schemaVersion: '1.0', date: '2026-12-22', symptoms: { cramps: 1 }, mood: 3 };
    await repository.replace('alice', 'symptom_records', symptoms);
    await expect(repository.get('alice', 'symptom_records', symptoms.id)).resolves.toEqual(symptoms);

    const period = {
      id: 'v1-period', schemaVersion: '1.0', start: '2026-12-01', end: null,
      flow: 'light', note: '', createdAt: new Date('2026-12-01T09:00:00Z')
    };
    await repository.create('alice', 'period_records', period);
    await repository.update('alice', 'period_records', period.id, { end: '2026-12-05' });
    await expect(repository.get('alice', 'period_records', period.id)).resolves.toMatchObject({
      end: '2026-12-05', createdAt: '2026-12-01T09:00:00.000Z'
    });
    await expect(repository.delete('alice', 'period_records', period.id)).resolves.toBe(true);

    await repository.upsert('alice', 'body_records', 'zepp_2026-12-22', {
      date: '2026-12-22', steps: 8200, schemaVersion: '1.0'
    });
    await repository.upsert('alice', 'body_records', 'zepp_2026-12-22', { sleepHours: 7.5 });
    await expect(repository.get('alice', 'body_records', 'zepp_2026-12-22')).resolves.toMatchObject({
      date: '2026-12-22', steps: 8200, sleepHours: 7.5
    });

    await repository.createMany('alice', 'lab_records', [
      { id: 'lab-batch-a', schemaVersion: '1.0', date: '2026-12-22', name: 'Synthetic A', value: 1 },
      { id: 'lab-batch-b', schemaVersion: '1.0', date: '2026-12-22', name: 'Synthetic B', value: 2 }
    ]);
    await expect(repository.createMany('alice', 'lab_records', [
      { id: 'lab-batch-c', schemaVersion: '1.0', date: '2026-12-22', name: 'Synthetic C', value: 3 },
      { id: 'lab-batch-a', schemaVersion: '1.0', date: '2026-12-22', name: 'Duplicate', value: 4 }
    ])).rejects.toMatchObject({ code: 'record_already_exists' });
    await expect(repository.get('alice', 'lab_records', 'lab-batch-c')).resolves.toBeNull();

    const workout = {
      id: 'v1-workout', schemaVersion: '1.0', date: '2026-12-22', type: 'walk',
      title: 'Synthetic walk', status: 'planned', durationMin: 30, sections: {}
    };
    await repository.create('alice', 'workout_records', workout);
    await repository.update('alice', 'workout_records', workout.id, { status: 'done' });
    await expect(repository.get('alice', 'workout_records', workout.id)).resolves.toMatchObject({ status: 'done' });
    await expect(repository.delete('alice', 'workout_records', workout.id)).resolves.toBe(true);

    await repository.create('alice', 'pet_profiles', {
      id: 'pet-v1', schemaVersion: '1.0', name: 'Synthetic pet', weightKg: 4.2, weightHistory: []
    });
    await repository.update('alice', 'pet_profiles', 'pet-v1', { weightKg: 4.3 });
    await expect(repository.get('alice', 'pet_profiles', 'pet-v1')).resolves.toMatchObject({ weightKg: 4.3 });
    await repository.create('alice', 'pet_food_records', {
      id: 'pet-food-v1', schemaVersion: '1.0', petId: 'pet-v1', date: '2026-12-22', name: 'Synthetic food', grams: 80
    });
    await repository.create('alice', 'pet_care_records', {
      id: 'pet-care-v1', schemaVersion: '1.0', petId: 'pet-v1', date: '2026-12-22', type: 'checkup'
    });
    await expect(repository.delete('alice', 'pet_food_records', 'pet-food-v1')).resolves.toBe(true);
    await expect(repository.delete('alice', 'pet_care_records', 'pet-care-v1')).resolves.toBe(true);
    await repository.replace('alice', 'settings', {
      id: 'planner', schemaVersion: '1.0', routines: [], doneMap: {}, moves: [], skips: [],
      recentDone: [], altAnchor: '2026-12-22', updatedAt: new Date('2026-12-22T00:00:00Z')
    });
    await expect(repository.get('alice', 'settings', 'planner')).resolves.toMatchObject({
      altAnchor: '2026-12-22', updatedAt: '2026-12-22T00:00:00.000Z'
    });
    await repository.upsert('alice', 'settings', 'push', {
      enabled: true, hideDetails: true, periodRemindDays: -1, subscriptions: []
    });
    await expect(repository.get('alice', 'settings', 'push')).resolves.toMatchObject({
      id: 'push', enabled: true, hideDetails: true, periodRemindDays: -1, subscriptions: []
    });
    await repository.mutateMany('alice', [
      { type: 'create', collection: 'expense_records', record: {
        id: 'combined-expense', schemaVersion: '1.0', date: '2026-12-22', amount: 10, type: 'expense'
      } },
      { type: 'update', collection: 'settings', id: 'push', patch: { hideDetails: false } }
    ]);
    await expect(repository.get('alice', 'expense_records', 'combined-expense')).resolves.toMatchObject({ amount: 10 });
    await expect(repository.get('alice', 'settings', 'push')).resolves.toMatchObject({ hideDetails: false });
    await repository.create('alice', 'settings', {
      id: 'note_synthetic', schemaVersion: '1.0', kind: 'assistant_note', name: 'Synthetic note',
      category: 'ทั่วไป', note: 'Synthetic content', date: '2026-12-22', source: 'manual',
      createdAt: '2026-12-22T10:00:00.000Z', updatedAt: '2026-12-22T10:00:00.000Z'
    });
    await repository.create('alice', 'settings', {
      id: 'feedback_synthetic', schemaVersion: '1.0', kind: 'user_feedback', category: 'other',
      note: 'Synthetic feedback', type: 'emulator', value: 5, date: '2026-12-22', status: 'new',
      source: 'manual', createdAt: '2026-12-22T10:00:00.000Z', updatedAt: '2026-12-22T10:00:00.000Z'
    });
    await expect(repository.delete('alice', 'settings', 'note_synthetic')).resolves.toBe(true);
    await expect(repository.delete('alice', 'settings', 'feedback_synthetic')).resolves.toBe(true);
    await expect(repository.mutateMany('alice', [
      { type: 'create', collection: 'expense_records', record: {
        id: 'combined-rollback', schemaVersion: '1.0', date: '2026-12-22', amount: 20
      } },
      { type: 'update', collection: 'settings', id: 'settings-missing', patch: { hideDetails: true } }
    ])).rejects.toMatchObject({ code: 'record_not_found' });
    await expect(repository.get('alice', 'expense_records', 'combined-rollback')).resolves.toBeNull();
  });

  it('enforces the 450-operation transaction limit and supports safe chunk recovery', async () => {
    const db = productionEnv.authenticatedContext('alice').firestore();
    const repository = createRecordRepository(createFirestoreRecordStore(db));
    const target = Array.from({ length: 451 }, (_, index) => ({
      type: 'create', collection: 'settings',
      record: { id: `bulk-${String(index).padStart(3, '0')}`, schemaVersion: '1.0' }
    }));
    await repository.create('alice', 'settings', {
      id: 'bulk-450', schemaVersion: '1.0', kind: 'preexisting_synthetic'
    });

    await expect(repository.mutateMany('alice', target)).rejects.toMatchObject({ code: 'invalid_record_batch' });
    await repository.mutateMany('alice', target.slice(0, 450));
    await expect(repository.mutateMany('alice', target.slice(450))).rejects.toMatchObject({ code: 'record_already_exists' });

    const existing = new Set((await repository.list('alice', 'settings')).map(record => record.id));
    const pending = target.filter(operation => !existing.has(operation.record.id));
    expect(pending).toEqual([]);
    await expect(repository.list('alice', 'settings')).resolves.toHaveLength(451);
  });

  it('persists runtime error logs exclusively to users/{uid}/runtime_error_logs with rules validation', async () => {
    const db = productionEnv.authenticatedContext('alice').firestore();
    const store = createFirestoreRecordStore(db);

    const written = await store.createRuntimeErrorLogs('alice', [
      {
        category: 'firebase',
        code: 'permission-denied',
        source: 'sync',
        occurredAt: new Date('2026-12-22T10:00:00Z'),
        id: 'should-be-stripped',
        kind: 'runtime_error',
        schemaVersion: '1.0'
      },
      {
        category: 'chunk',
        code: 'ChunkLoadError',
        source: 'onboarding-load',
        occurredAt: new Date('2026-12-22T10:01:00Z')
      }
    ]);
    expect(written).toBe(2);

    await expect(getDocs(collection(db, 'users/alice/runtime_error_logs'))).rejects.toMatchObject({
      code: 'permission-denied'
    });
    await expect(store.createRuntimeErrorLogs('bob', [
      { category: 'api', code: 'E_BOB', source: 'ai-service', occurredAt: new Date('2026-12-22T10:00:00Z') }
    ])).rejects.toMatchObject({ code: 'permission-denied' });

    let adminLogs = [];
    await productionEnv.withSecurityRulesDisabled(async context => {
      const snap = await getDocs(collection(context.firestore(), 'users/alice/runtime_error_logs'));
      adminLogs = snap.docs.map(item => item.data());
    });
    expect(adminLogs).toHaveLength(2);
    expect(adminLogs.map(item => item.source).sort()).toEqual(['feature-load', 'sync']);
    expect(Object.keys(adminLogs[0]).sort()).toEqual([
      'category',
      'code',
      'occurredAt',
      'receivedAt',
      'source'
    ]);
    await expect(getDocs(collection(db, 'users/alice/settings'))).resolves.toMatchObject({ docs: [] });
  });

  afterAll(async () => {
    await productionEnv?.cleanup();
  });

  it('QA-P1-01-05-EMU & QA-P1-02-05: persists deterministic import records and skips re-imports & reordered rows with zero duplicates', async () => {
    const db = productionEnv.authenticatedContext('alice').firestore();
    const colRef = collection(db, 'users/alice/expense_records');

    const rows = [
      { type: 'expense', amount: 120.5, category: 'อาหาร', date: '2026-11-10', time: '08:30', merchant: 'ร้านข้าวแกง', note: 'มื้อเช้า', source: 'statement' },
      { type: 'expense', amount: 45, category: 'เดินทาง', date: '2026-11-10', time: '09:00', merchant: 'BTS', note: '', source: 'statement' },
      { type: 'expense', amount: 45, category: 'เดินทาง', date: '2026-11-10', time: '09:00', merchant: 'BTS', note: '', source: 'statement' }
    ];

    const initialPlan = planSafeImportWrites(rows, {
      prefix: 'exs',
      sourceIdentity: 'statement_emu',
      normalizeRecord: normalizeExpenseForImport,
      existingDocs: []
    });
    expect(initialPlan.toWrite).toHaveLength(3);

    const ops = initialPlan.toWrite.map(entry => ({
      cost: 1,
      type: 'set',
      ref: doc(db, 'users/alice/expense_records', entry.id),
      data: entry.record
    }));

    const firstRes = await commitChunkedOperations(ops, { dbInstance: db });
    expect(firstRes).toEqual({ chunks: 1, totalOps: 3, committedOps: 3 });

    const snap1 = await assertSucceeds(getDocs(colRef));
    expect(snap1.docs).toHaveLength(3);
    const existingDocs1 = snap1.docs.map(d => ({ id: d.id, ...d.data() }));

    // Re-import exact same rows in reverse order
    const reorderedPlan = planSafeImportWrites([...rows].reverse(), {
      prefix: 'exs',
      sourceIdentity: 'statement_emu',
      normalizeRecord: normalizeExpenseForImport,
      existingDocs: existingDocs1
    });

    expect(reorderedPlan.toWrite).toHaveLength(0);
    expect(reorderedPlan.collisions).toHaveLength(0);
    expect(reorderedPlan.toSkipExisting).toHaveLength(3);

    const snap2 = await assertSucceeds(getDocs(colRef));
    expect(snap2.docs).toHaveLength(3);
  });

  it('QA-P1-02-06 & QA-P1-02-09: preserves chunk 1 persisted docs on chunk 2 failure and completes retry without duplicates', async () => {
    const db = productionEnv.authenticatedContext('alice').firestore();
    const colRef = collection(db, 'users/alice/expense_records');

    const total = MAX_BATCH_OPS + 5; // 405 docs -> chunk 0 (400), chunk 1 (5)
    const rows = Array.from({ length: total }, (_, idx) => ({
      type: 'expense',
      amount: 10 + idx,
      category: 'อาหาร',
      date: '2026-11-11',
      time: '12:00',
      merchant: `Merchant ${idx}`,
      note: `row-${idx}`,
      source: 'statement'
    }));

    const firstPlan = planSafeImportWrites(rows, {
      prefix: 'exs',
      sourceIdentity: 'chunk_retry_emu',
      normalizeRecord: normalizeExpenseForImport,
      existingDocs: []
    });
    expect(firstPlan.toWrite).toHaveLength(total);

    // Inject a malformed document in chunk 1 (uid mismatch rejected by firestore.rules)
    const failingOps = firstPlan.toWrite.map((entry, idx) => ({
      cost: 1,
      type: 'set',
      ref: doc(db, 'users/alice/expense_records', entry.id),
      data: idx === MAX_BATCH_OPS ? { ...entry.record, uid: 'bob' } : entry.record
    }));

    let caught = null;
    try {
      await commitChunkedOperations(failingOps, { dbInstance: db });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeTruthy();
    expect(caught.batchMeta).toEqual({
      committedOps: MAX_BATCH_OPS,
      totalOps: total,
      failedChunkIndex: 1,
      totalChunks: 2
    });

    // Verify chunk 0 really persisted 400 documents and chunk 1 rolled back atomically (0 of 5)
    const afterFailureSnap = await assertSucceeds(getDocs(colRef));
    expect(afterFailureSnap.docs).toHaveLength(MAX_BATCH_OPS);

    // Retry full import list against persisted Emulator state using planSafeImportWrites
    const persistedDocs = afterFailureSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const retryPlan = planSafeImportWrites(rows, {
      prefix: 'exs',
      sourceIdentity: 'chunk_retry_emu',
      normalizeRecord: normalizeExpenseForImport,
      existingDocs: persistedDocs
    });

    expect(retryPlan.toSkipExisting).toHaveLength(MAX_BATCH_OPS);
    expect(retryPlan.collisions).toHaveLength(0);
    expect(retryPlan.toWrite).toHaveLength(5);

    const retryOps = retryPlan.toWrite.map(entry => ({
      cost: 1,
      type: 'set',
      ref: doc(db, 'users/alice/expense_records', entry.id),
      data: entry.record
    }));

    const retryRes = await commitChunkedOperations(retryOps, { dbInstance: db });
    expect(retryRes).toEqual({ chunks: 1, totalOps: 5, committedOps: 5 });

    const finalSnap = await assertSucceeds(getDocs(colRef));
    expect(finalSnap.docs).toHaveLength(total);
  });

  it('QA-P1-02-08 (production rules): skips legacy-matched docs and prevents silent overwrite on colliding deterministic ID', async () => {
    const db = productionEnv.authenticatedContext('alice').firestore();
    const colRef = collection(db, 'users/alice/expense_records');

    const rows = [
      { type: 'expense', amount: 250, category: 'ของใช้', date: '2026-11-12', time: '10:00', merchant: 'Boots', note: 'legacy match', source: 'statement' },
      { type: 'expense', amount: 300, category: 'อาหาร', date: '2026-11-12', time: '11:00', merchant: 'MK', note: 'incoming row', source: 'statement' },
      { type: 'expense', amount: 85, category: 'เดินทาง', date: '2026-11-12', time: '12:00', merchant: 'Grab', note: 'brand new', source: 'statement' }
    ];

    const previewPlan = planSafeImportWrites(rows, {
      prefix: 'exs',
      sourceIdentity: 'legacy_collision_emu',
      normalizeRecord: normalizeExpenseForImport,
      existingDocs: []
    });

    // Seed legacy-random-id matching row 0 and a colliding doc at row 1's deterministic ID with different content
    await assertSucceeds(setDoc(doc(db, 'users/alice/expense_records', 'legacy-random-exp-1'), rows[0]));
    await assertSucceeds(setDoc(doc(db, 'users/alice/expense_records', previewPlan.toWrite[1].id), {
      type: 'expense',
      amount: 999,
      category: 'ช้อปปิ้ง',
      date: '2026-11-12',
      time: '11:00',
      merchant: 'Existing Modified Value',
      note: 'must not be overwritten',
      source: 'manual'
    }));

    const existingDocs = (await assertSucceeds(getDocs(colRef))).docs.map(d => ({ id: d.id, ...d.data() }));
    const safePlan = planSafeImportWrites(rows, {
      prefix: 'exs',
      sourceIdentity: 'legacy_collision_emu',
      normalizeRecord: normalizeExpenseForImport,
      existingDocs,
      legacyMatcher: (rec, docs) => docs.find(d => d.id.startsWith('legacy-') && d.merchant === rec.merchant && d.amount === rec.amount)
    });

    expect(safePlan.toSkipLegacy).toHaveLength(1);
    expect(safePlan.collisions).toHaveLength(1);
    expect(safePlan.toWrite).toHaveLength(1);
    expect(safePlan.toWrite[0].record.merchant).toBe('Grab');

    const safeOps = safePlan.toWrite.map(entry => ({
      cost: 1,
      type: 'set',
      ref: doc(db, 'users/alice/expense_records', entry.id),
      data: entry.record
    }));
    await commitChunkedOperations(safeOps, { dbInstance: db });

    // Colliding doc preserved intact; legacy doc preserved intact; new doc created
    const collidedSnap = await assertSucceeds(getDoc(doc(db, 'users/alice/expense_records', previewPlan.toWrite[1].id)));
    expect(collidedSnap.data().amount).toBe(999);
    expect(collidedSnap.data().merchant).toBe('Existing Modified Value');

    const finalSnap = await assertSucceeds(getDocs(colRef));
    expect(finalSnap.docs).toHaveLength(3);
  });

  it('QA-P1-02-10: validates deterministic import records across expense, inventory, care, lab, and food collections against production rules', async () => {
    const db = productionEnv.authenticatedContext('alice').firestore();
    const specs = [
      {
        collectionName: 'expense_records',
        prefix: 'exs',
        record: { type: 'expense', amount: 150, category: 'อาหาร', date: '2026-11-15', time: '12:30', merchant: 'Cafe', note: '', source: 'statement' }
      },
      {
        collectionName: 'tracked_products',
        prefix: 'inv',
        record: { name: 'วิตามินซี', category: 'อาหารเสริม', quantity: 2, unit: 'ขวด', expiryDate: '2027-01-01', remindDays: 30 }
      },
      {
        collectionName: 'pet_food_records',
        prefix: 'pfs',
        record: { petId: 'pet-1', date: '2026-11-15', name: 'อาหารเม็ด', grams: 60, kcalPer100: 360, allergy: 'unknown', note: '' }
      },
      {
        collectionName: 'lab_records',
        prefix: 'lab',
        record: { date: '2026-11-15', name: 'BUN', value: 18, unit: 'mg/dL', refLow: 7, refHigh: 27, note: 'Annual check' }
      },
      {
        collectionName: 'food_records',
        prefix: 'fd',
        record: { date: '2026-11-15', meal: 'กลางวัน', name: 'สลัดอกไก่', calories: 320, protein: 30, carbs: 18, fat: 12 }
      }
    ];

    for (const spec of specs) {
      const plan = planSafeImportWrites([spec.record], {
        prefix: spec.prefix,
        sourceIdentity: `compat_${spec.collectionName}`,
        existingDocs: []
      });
      expect(plan.toWrite).toHaveLength(1);
      const entry = plan.toWrite[0];
      await commitChunkedOperations([
        { type: 'set', ref: doc(db, `users/alice/${spec.collectionName}`, entry.id), data: entry.record }
      ], { dbInstance: db });

      const saved = await assertSucceeds(getDoc(doc(db, `users/alice/${spec.collectionName}`, entry.id)));
      expect(saved.exists()).toBe(true);
      expect(saved.data().name || saved.data().merchant).toBeTruthy();
    }
  });

  it('QA-P2-01-04 (RT-09): persists Workout planned->done, reschedule, active reflection/recovery, and Planner nested state round-trip', async () => {
    const db = productionEnv.authenticatedContext('alice').firestore();
    const { updateDoc } = await import('firebase/firestore');

    const workoutRef = doc(db, 'users/alice/workout_records/wo-p2-1');
    const plannedPayload = {
      date: '2026-11-18',
      title: 'Upper Body A',
      muscleGroup: 'อกและหลัง',
      type: 'upper',
      typeLabel: 'Upper body',
      status: 'planned',
      durationMin: 40,
      intensity: 'moderate',
      estKcal: 210,
      sections: {
        warmup: [{ name: 'Arm Circles', imageUrl: '', weightKg: null, perSide: false, sets: 1, reps: 45, repUnit: 'sec', note: '' }],
        main: [{ name: 'Dumbbell Row', imageUrl: '', weightKg: 10, perSide: true, sets: 3, reps: 12, repUnit: 'reps', note: 'คุมจังหวะ' }],
        cooldown: [{ name: 'Child Pose', imageUrl: '', weightKg: null, perSide: false, sets: 1, reps: 60, repUnit: 'sec', note: '' }]
      },
      note: 'แผนเช้า',
      createdAt: new Date('2026-11-17T08:00:00Z')
    };

    const plannerRef = doc(db, 'users/alice/settings/planner');
    const plannerPayload = {
      routines: [
        { id: 'r1', title: 'ยืดเหยียดเช้า', icon: '🧘‍♀️', days: [1, 3, 5], weekPattern: 'A', time: '07:00' },
        { id: 'r2', title: 'ทำความสะอาด', icon: '🧹', days: [6], weekPattern: 'once', date: '2026-11-21' }
      ],
      altAnchor: '2026-11-02',
      doneMap: { '2026-11-18': [] },
      extras: { '2026-11-18': [{ id: 'ex1', title: 'ดื่มน้ำ 2 ลิตร', done: false }] },
      moves: [{ routineId: 'r1', from: '2026-11-18', to: '2026-11-19' }],
      skips: [{ routineId: 'r1', date: '2026-11-20' }],
      recentDone: [],
      updatedAt: new Date('2026-11-17T08:00:00Z')
    };

    await assertSucceeds(setDoc(workoutRef, plannedPayload));
    await assertSucceeds(setDoc(plannerRef, plannerPayload));

    // Reschedule planned workout and complete with active workout + exercise feedback + next-day recovery
    await assertSucceeds(updateDoc(workoutRef, {
      date: '2026-11-19',
      status: 'done',
      performedSets: [
        { name: 'Dumbbell Row', section: 'main', set: 1, weightKg: 10, reps: 12, repUnit: 'reps', completed: true },
        { name: 'Child Pose', section: 'cooldown', set: 1, weightKg: null, reps: 60, repUnit: 'sec', completed: true }
      ],
      completedSetCount: 1,
      volumeKg: 120,
      completionStatus: 'complete',
      effortLevel: 'moderate',
      sessionRpe: 6,
      postSymptom: 'normal',
      exerciseFeedback: [
        { name: 'Dumbbell Row', section: 'main', rpe: 7, rir: 2, nextAction: 'maintain', nextLabel: 'คงน้ำหนักและเซตเดิม' }
      ],
      nextDayRecovery: 'good',
      nextDayRecoveryDate: '2026-11-20',
      updatedAt: new Date('2026-11-20T07:00:00Z')
    }));

    await assertSucceeds(updateDoc(plannerRef, {
      doneMap: { '2026-11-18': ['r1'], '2026-11-19': ['r1'] },
      recentDone: [{ id: 'r1', title: 'ยืดเหยียดเช้า', icon: '🧘‍♀️', date: '2026-11-19' }],
      updatedAt: new Date('2026-11-19T07:30:00Z')
    }));

    const workoutSnap = await assertSucceeds(getDoc(workoutRef));
    const plannerSnap = await assertSucceeds(getDoc(plannerRef));

    const workoutRaw = workoutSnap.data();
    const workoutNormalized = {
      ...workoutRaw,
      createdAt: workoutRaw.createdAt.toDate(),
      updatedAt: workoutRaw.updatedAt.toDate()
    };
    const workoutSanitized = SANITIZERS.workout_records(workoutNormalized);
    expect(workoutSanitized).toMatchObject({
      date: '2026-11-19',
      status: 'done',
      completedSetCount: 1,
      volumeKg: 120,
      completionStatus: 'complete',
      effortLevel: 'moderate',
      sessionRpe: 6,
      postSymptom: 'normal',
      nextDayRecovery: 'good',
      nextDayRecoveryDate: '2026-11-20'
    });
    expect(workoutSanitized.performedSets).toHaveLength(2);
    expect(workoutSanitized.performedSets[1].repUnit).toBe('sec');
    expect(workoutSanitized.exerciseFeedback).toHaveLength(1);
    expect(workoutSanitized.sections.main[0].perSide).toBe(true);

    const plannerRaw = plannerSnap.data();
    const plannerSanitized = SANITIZERS.settings({
      id: 'planner',
      ...plannerRaw,
      updatedAt: plannerRaw.updatedAt.toDate()
    });
    expect(plannerSanitized.routines[0].icon).toBe('🧘‍♀️');
    expect(plannerSanitized.doneMap['2026-11-19']).toEqual(['r1']);
    expect(plannerSanitized.moves).toEqual([{ routineId: 'r1', from: '2026-11-18', to: '2026-11-19' }]);
    expect(plannerSanitized.skips).toEqual([{ routineId: 'r1', date: '2026-11-20' }]);
    expect(plannerSanitized.recentDone).toEqual([{ id: 'r1', title: 'ยืดเหยียดเช้า', icon: '🧘‍♀️', date: '2026-11-19' }]);
  });
});

emuTest('Legacy Room Migration Collision Planning (admin-seeded source; client source access disabled)', () => {
  beforeAll(async () => {
    migrationEnv = await initializeTestEnvironment({
      projectId: 'track-me-rules-migration-test',
      firestore: {
        rules: await readFile(new URL('../firestore.rules.migration', import.meta.url), 'utf8')
      }
    });
  });

  beforeEach(async () => {
    await migrationEnv.clearFirestore();
  });

  afterAll(async () => {
    await migrationEnv?.cleanup();
  });

  it('skips identical destination records and protects colliding destination records during persisted room migration', async () => {
    // Seed legacy top-level food_records for room ROOM-EMU and existing user destination docs
    await migrationEnv.withSecurityRulesDisabled(async context => {
      const adminDb = context.firestore();
      await setDoc(doc(adminDb, 'food_records/leg-same'), {
        room: 'ROOM-EMU', date: '2026-04-01', meal: 'เช้า', name: 'โจ๊กหมู', calories: 250
      });
      await setDoc(doc(adminDb, 'food_records/leg-collide'), {
        room: 'ROOM-EMU', date: '2026-04-01', meal: 'เย็น', name: 'สลัดเก่า', calories: 180
      });
      await setDoc(doc(adminDb, 'food_records/leg-new'), {
        room: 'ROOM-EMU', date: '2026-04-01', meal: 'กลางวัน', name: 'ก๋วยเตี๋ยว', calories: 380
      });

      // Destination under users/alice/food_records
      await setDoc(doc(adminDb, 'users/alice/food_records/leg-same'), {
        date: '2026-04-01', meal: 'เช้า', name: 'โจ๊กหมู', calories: 250
      });
      await setDoc(doc(adminDb, 'users/alice/food_records/leg-collide'), {
        date: '2026-04-02', meal: 'เย็น', name: 'สเต็กใหม่ในบัญชี', calories: 640
      });
    });

    const aliceDb = migrationEnv.authenticatedContext('alice').firestore();
    // Legacy source is read only by the Emulator admin context: client rules intentionally deny it.
    let legacySnap;
    await migrationEnv.withSecurityRulesDisabled(async context => {
      legacySnap = await getDocs(query(collection(context.firestore(), 'food_records'), where('room', '==', 'ROOM-EMU')));
    });
    const destSnap = await assertSucceeds(getDocs(collection(aliceDb, 'users/alice/food_records')));

    const rows = legacySnap.docs.map(d => ({
      c: 'food_records',
      id: d.id,
      data: SANITIZERS.food_records(d.data())
    }));
    const existingByKey = new Map(destSnap.docs.map(d => [`food_records/${d.id}`, d.data()]));

    const plan = planLegacyRoomMigration(rows, existingByKey);
    expect(plan.toSkipExisting.map(r => r.id)).toEqual(['leg-same']);
    expect(plan.collisions.map(r => r.id)).toEqual(['leg-collide']);
    expect(plan.toWrite.map(r => r.id)).toEqual(['leg-new']);

    const ops = plan.toWrite.map(r => ({
      cost: 1,
      type: 'set',
      ref: doc(aliceDb, `users/alice/${r.c}`, r.id),
      data: r.data
    }));
    await commitChunkedOperations(ops, { dbInstance: aliceDb });

    const collidedDest = await assertSucceeds(getDoc(doc(aliceDb, 'users/alice/food_records/leg-collide')));
    expect(collidedDest.data().name).toBe('สเต็กใหม่ในบัญชี');
    expect(collidedDest.data().calories).toBe(640);

    const newDest = await assertSucceeds(getDoc(doc(aliceDb, 'users/alice/food_records/leg-new')));
    expect(newDest.exists()).toBe(true);
    expect(newDest.data().name).toBe('ก๋วยเตี๋ยว');
  });
});
