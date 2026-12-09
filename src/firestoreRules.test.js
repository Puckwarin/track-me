import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { COLLECTIONS } from './collections.js';

const emulatorAvailable = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
if (process.env.REQUIRE_FIRESTORE_EMULATOR === '1' && !emulatorAvailable) {
  throw new Error('Firestore Emulator is required, but FIRESTORE_EMULATOR_HOST is not set.');
}
const rulesTest = describe.skipIf(!emulatorAvailable);
let productionEnv;
let migrationEnv;

function buildSizedObject(totalKeys, base = {}) {
  const out = { ...base };
  let idx = 0;
  while (Object.keys(out).length < totalKeys) {
    out[`k${idx++}`] = idx;
  }
  return out;
}

rulesTest('production Firestore rules', () => {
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

  afterAll(async () => {
    await productionEnv?.cleanup();
  });

  it('QA-P2-03-01: allows an owner to read, create, update, and delete across all 18 known collections', async () => {
    const db = productionEnv.authenticatedContext('alice').firestore();
    for (const col of COLLECTIONS) {
      const record = doc(db, `users/alice/${col}/doc-1`);
      await assertSucceeds(setDoc(record, {
        date: '2026-03-01',
        name: `Sample ${col}`,
        createdAt: new Date()
      }));
      await assertSucceeds(getDoc(record));
      await assertSucceeds(updateDoc(record, { note: 'updated', updatedAt: new Date() }));
      await assertSucceeds(deleteDoc(record));
    }
  });

  it('denies unauthenticated, cross-user, and unknown collection access', async () => {
    const aliceDb = productionEnv.authenticatedContext('alice').firestore();
    const bobDb = productionEnv.authenticatedContext('bob').firestore();
    const anonymousDb = productionEnv.unauthenticatedContext().firestore();
    const aliceRecord = doc(aliceDb, 'users/alice/body_records/today');

    await assertSucceeds(setDoc(aliceRecord, { date: '2026-03-01', weight: 55 }));
    await assertFails(getDoc(doc(anonymousDb, 'users/alice/body_records/today')));
    await assertFails(setDoc(doc(anonymousDb, 'users/alice/body_records/anon'), { date: '2026-03-01', weight: 55 }));
    await assertFails(updateDoc(doc(anonymousDb, 'users/alice/body_records/today'), { weight: 56 }));
    await assertFails(deleteDoc(doc(anonymousDb, 'users/alice/body_records/today')));
    await assertFails(getDoc(doc(bobDb, 'users/alice/body_records/today')));
    await assertFails(setDoc(doc(bobDb, 'users/alice/body_records/other'), { date: '2026-03-01' }));
    await assertFails(updateDoc(doc(bobDb, 'users/alice/body_records/today'), { weight: 60 }));
    await assertFails(deleteDoc(doc(bobDb, 'users/alice/body_records/today')));
    await assertFails(setDoc(doc(bobDb, 'users/alice/expense_records/ex-1'), { date: '2026-03-01', amount: 50 }));
    await assertFails(getDoc(doc(bobDb, 'users/alice/settings/profile')));
    await assertFails(setDoc(doc(aliceDb, 'users/alice/private_records/x'), { value: 1 }));
    await assertFails(getDoc(doc(aliceDb, 'users/alice/private_records/x')));
    await assertFails(updateDoc(doc(aliceDb, 'users/alice/private_records/x'), { value: 2 }));
    await assertFails(deleteDoc(doc(aliceDb, 'users/alice/private_records/x')));
  });

  it('QA-P2-02-02: enforces exact 30-key ALLOW vs 31-key DENY policy on create and update', async () => {
    const db = productionEnv.authenticatedContext('alice').firestore();

    for (const col of ['food_records', 'workout_records', 'settings']) {
      // Create boundary: 30 keys succeed, 31 keys fail
      const doc30 = doc(db, `users/alice/${col}/cap-30`);
      await assertSucceeds(setDoc(doc30, buildSizedObject(30, { date: '2026-11-18', name: 'Cap30' })));

      const doc31 = doc(db, `users/alice/${col}/cap-31`);
      await assertFails(setDoc(doc31, buildSizedObject(31, { date: '2026-11-18', name: 'Cap31' })));

      // Update boundary: start with 28 keys, grow to 30 (succeed), then grow to 31 (fail)
      const docUpd = doc(db, `users/alice/${col}/cap-upd`);
      await assertSucceeds(setDoc(docUpd, buildSizedObject(28, { date: '2026-11-18', name: 'CapUpd' })));
      await assertSucceeds(updateDoc(docUpd, { extra28: 1, extra29: 2 }));
      await assertFails(updateDoc(docUpd, { extra30: 3 }));
    }
  });

  it('QA-P2-01-03: enforces period_records Rules authorization and field-type boundaries on create and update', async () => {
    const aliceDb = productionEnv.authenticatedContext('alice').firestore();
    const bobDb = productionEnv.authenticatedContext('bob').firestore();
    const anonymousDb = productionEnv.unauthenticatedContext().firestore();

    const alicePeriod = doc(aliceDb, 'users/alice/period_records/p1');
    await assertSucceeds(setDoc(alicePeriod, {
      start: '2026-11-10',
      end: null,
      flow: 'ปานกลาง',
      note: '',
      createdAt: new Date()
    }));
    await assertSucceeds(updateDoc(alicePeriod, { end: '2026-11-14', note: 'จบปกติ' }));

    // Cross-user and anonymous denial
    await assertFails(setDoc(doc(bobDb, 'users/alice/period_records/p2'), { start: '2026-11-10', createdAt: new Date() }));
    await assertFails(updateDoc(doc(bobDb, 'users/alice/period_records/p1'), { end: '2026-11-15' }));
    await assertFails(setDoc(doc(anonymousDb, 'users/alice/period_records/p3'), { start: '2026-11-10', createdAt: new Date() }));

    // Malformed field types rejected by validCommonFieldTypes (calendar/ordering bounds enforced client-side by QA-P2-01-02)
    await assertFails(setDoc(doc(aliceDb, 'users/alice/period_records/bad-start'), { start: 20261110, createdAt: new Date() }));
    await assertFails(updateDoc(alicePeriod, { end: 20261115 }));
    await assertFails(setDoc(doc(aliceDb, 'users/alice/period_records/bad-uid'), { uid: 'bob', start: '2026-11-10', createdAt: new Date() }));
    await assertFails(setDoc(doc(aliceDb, 'users/alice/period_records/bad-note'), { start: '2026-11-10', note: 123, createdAt: new Date() }));
  });

  it('QA-P2-03-01: rejects malformed validCommonFieldTypes and supports legacy compatibility shapes', async () => {
    const db = productionEnv.authenticatedContext('alice').firestore();

    const invalidCases = [
      { uid: 'bob', date: '2026-03-01' },
      { date: 20260301 },
      { start: 20260301 },
      { end: 20260305 },
      { nextDate: 20260401 },
      { createdAt: 1700000000 },
      { updatedAt: 1700000000 },
      { name: 123 },
      { category: true },
      { type: 99 },
      { note: ['bad'] },
      { source: 1 },
      { status: false },
      { dueTime: 930 },
      { amount: '100' },
      { calories: '250' },
      { value: '5.4' },
      { weight: '55' },
      { done: 'yes' },
      { symptoms: ['cramps'] }
    ];

    for (let i = 0; i < invalidCases.length; i++) {
      await assertFails(setDoc(doc(db, `users/alice/food_records/invalid-${i}`), invalidCases[i]));
    }

    // Legacy compatibility: string createdAt on expense_records, legacy meal_type on food_records, Zepp CSV, legacy skincare, push settings
    await assertSucceeds(setDoc(doc(db, 'users/alice/expense_records/ex-legacy'), {
      type: 'expense',
      amount: 120,
      category: 'อาหาร',
      date: '2026-03-01',
      source: 'manual',
      createdAt: '2026-03-01T08:00:00.000Z'
    }));
    await assertSucceeds(setDoc(doc(db, 'users/alice/food_records/fd-legacy'), {
      date: '2026-03-01',
      meal_type: 'เช้า',
      name: 'โจ๊กหมู',
      calories: 250,
      createdAt: '2026-03-01T01:00:00.000Z'
    }));
    await assertSucceeds(setDoc(doc(db, 'users/alice/skincare_products/skin-legacy'), {
      name: 'Legacy Cleanser',
      createdAt: new Date()
    }));
    await assertSucceeds(getDoc(doc(db, 'users/alice/skincare_products/skin-legacy')));
    await assertSucceeds(deleteDoc(doc(db, 'users/alice/skincare_products/skin-legacy')));
    await assertSucceeds(setDoc(doc(db, 'users/alice/settings/push'), {
      enabled: true,
      hideDetails: true,
      subscriptions: [{ endpoint: 'https://push.example/1' }]
    }));
  });

  it('QA-P2-03-01: allows only minimal owner-created runtime errors and denies read, update, delete, and disallowed fields', async () => {
    const db = productionEnv.authenticatedContext('alice').firestore();
    const bobDb = productionEnv.authenticatedContext('bob').firestore();
    const anonymousDb = productionEnv.unauthenticatedContext().firestore();
    const record = doc(db, 'users/alice/runtime_error_logs/error-1');
    const safeReport = {
      category: 'firebase',
      code: 'permission-denied',
      source: 'sync',
      occurredAt: new Date('2026-04-10T12:00:00Z'),
      receivedAt: serverTimestamp()
    };

    await assertSucceeds(setDoc(record, safeReport));
    await assertFails(setDoc(doc(bobDb, 'users/alice/runtime_error_logs/cross-user'), safeReport));
    await assertFails(setDoc(doc(anonymousDb, 'users/alice/runtime_error_logs/anonymous'), safeReport));
    await assertFails(getDoc(record));
    await assertFails(updateDoc(record, { code: 'unavailable' }));
    await assertFails(deleteDoc(record));
    await assertFails(setDoc(doc(db, 'users/alice/runtime_error_logs/extra'), {
      ...safeReport,
      message: 'must not be stored'
    }));
    await assertFails(setDoc(doc(db, 'users/alice/runtime_error_logs/invalid-cat'), {
      ...safeReport,
      category: 'health-data'
    }));
    await assertFails(setDoc(doc(db, 'users/alice/runtime_error_logs/invalid-code'), {
      ...safeReport,
      code: 'bad space code!'
    }));
    await assertFails(setDoc(doc(db, 'users/alice/runtime_error_logs/spoof-time'), {
      ...safeReport,
      receivedAt: new Date('2026-04-10T12:00:00Z')
    }));
  });
});

rulesTest('archived Room Code migration rules (legacy top-level access denied)', () => {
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

  it('denies authenticated and anonymous legacy reads/deletes while preserving scoped user writes and runtime_error_logs create-only', async () => {
    await migrationEnv.withSecurityRulesDisabled(context =>
      setDoc(doc(context.firestore(), 'food_records/legacy'), { room: 'old-room' }));

    const authenticatedDb = migrationEnv.authenticatedContext('alice').firestore();
    const anonymousDb = migrationEnv.unauthenticatedContext().firestore();

    await assertFails(getDoc(doc(authenticatedDb, 'food_records/legacy')));
    await assertFails(deleteDoc(doc(authenticatedDb, 'food_records/legacy')));
    await assertFails(setDoc(doc(authenticatedDb, 'food_records/new-legacy'), { room: 'old-room' }));
    await assertFails(updateDoc(doc(authenticatedDb, 'food_records/legacy'), { room: 'hijack' }));
    await assertFails(getDoc(doc(authenticatedDb, 'expense_records/legacy')));
    await assertFails(getDoc(doc(anonymousDb, 'food_records/legacy')));
    await assertFails(deleteDoc(doc(anonymousDb, 'food_records/legacy')));

    await assertSucceeds(setDoc(doc(authenticatedDb, 'users/alice/food_records/scoped'), {
      date: '2026-04-10', name: 'Scoped record', calories: 100
    }));
    await assertFails(getDoc(doc(authenticatedDb, 'users/bob/food_records/scoped')));

    const errLog = doc(authenticatedDb, 'users/alice/runtime_error_logs/err-1');
    await assertSucceeds(setDoc(errLog, {
      category: 'firebase',
      code: 'permission-denied',
      source: 'sync',
      occurredAt: new Date('2026-04-10T12:00:00Z'),
      receivedAt: serverTimestamp()
    }));
    await assertFails(getDoc(errLog));
    await assertFails(updateDoc(errLog, { code: 'unavailable' }));
    await assertFails(deleteDoc(errLog));
  });
});
