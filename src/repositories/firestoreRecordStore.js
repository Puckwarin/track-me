import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  writeBatch
} from 'firebase/firestore';
import { db } from '../firestore.js';
import { buildRuntimeErrorPayloads } from '../runtimeErrorMonitor.js';

/**
 * Firestore adapter for the V1 repository.
 * All document references are derived from the explicit UID argument.
 */
export function createFirestoreRecordStore(database = db) {
  const recordRef = (uid, collectionName, id) => doc(database, 'users', uid, collectionName, id);
  const collectionRef = (uid, collectionName) => collection(database, 'users', uid, collectionName);

  return Object.freeze({
    async list(uid, collectionName, options = {}) {
      const ref = collectionRef(uid, collectionName);
      const filters = [];
      if (typeof options.date === 'string' && options.date) filters.push(where('date', '==', options.date));
      if (typeof options.from === 'string' && options.from) filters.push(where('date', '>=', options.from));
      if (typeof options.to === 'string' && options.to) filters.push(where('date', '<=', options.to));
      const snapshot = await getDocs(filters.length ? query(ref, ...filters) : ref);
      return snapshot.docs.map(item => ({ ...item.data(), id: item.id }));
    },

    async get(uid, collectionName, id) {
      const snapshot = await getDoc(recordRef(uid, collectionName, id));
      return snapshot.exists() ? { ...snapshot.data(), id: snapshot.id } : null;
    },

    async create(uid, collectionName, record) {
      const ref = recordRef(uid, collectionName, record.id);
      await runTransaction(database, async transaction => {
        const existing = await transaction.get(ref);
        if (existing.exists()) {
          const error = new Error('record_already_exists');
          error.code = 'record_already_exists';
          throw error;
        }
        transaction.set(ref, record);
      });
      return record;
    },

    async createMany(uid, collectionName, records) {
      if (!Array.isArray(records) || records.length > 450) throw new Error('invalid_record_batch');
      if (new Set(records.map(record => record.id)).size !== records.length) throw new Error('duplicate_record_id');
      const refs = records.map(record => recordRef(uid, collectionName, record.id));
      return runTransaction(database, async transaction => {
        const snapshots = await Promise.all(refs.map(ref => transaction.get(ref)));
        if (snapshots.some(snapshot => snapshot.exists())) {
          const error = new Error('record_already_exists');
          error.code = 'record_already_exists';
          throw error;
        }
        records.forEach((record, index) => transaction.set(refs[index], record));
        return records;
      });
    },

    async mutateMany(uid, operations) {
      if (!Array.isArray(operations) || !operations.length || operations.length > 450) throw new Error('invalid_record_batch');
      const refs = operations.map(operation => recordRef(uid, operation.collection, operation.id));
      const keys = operations.map(operation => `${operation.collection}/${operation.id}`);
      if (new Set(keys).size !== keys.length) throw new Error('duplicate_record_id');
      return runTransaction(database, async transaction => {
        const reads = operations.map((operation, index) => ({ operation, index }))
          .filter(({ operation }) => operation.type !== 'replace');
        const snapshots = await Promise.all(reads.map(({ index }) => transaction.get(refs[index])));
        const byIndex = new Map(reads.map(({ index }, readIndex) => [index, snapshots[readIndex]]));
        const nextRecords = operations.map((operation, index) => {
          const snapshot = byIndex.get(index);
          if (operation.type === 'create') {
            if (snapshot.exists()) {
              const error = new Error('record_already_exists');
              error.code = error.message;
              throw error;
            }
            return operation.record;
          }
          if (operation.type === 'replace') return operation.record;
          if (!snapshot?.exists()) {
            const error = new Error('record_not_found');
            error.code = error.message;
            throw error;
          }
          return operation.type === 'update'
            ? operation.transform({ ...snapshot.data(), id: snapshot.id })
            : null;
        });
        operations.forEach((operation, index) => {
          if (operation.type === 'delete') transaction.delete(refs[index]);
          else transaction.set(refs[index], nextRecords[index]);
        });
        return nextRecords;
      });
    },

    async replace(uid, collectionName, record) {
      await setDoc(recordRef(uid, collectionName, record.id), record);
      return record;
    },

    async upsert(uid, collectionName, id, transform) {
      const ref = recordRef(uid, collectionName, id);
      return runTransaction(database, async transaction => {
        const snapshot = await transaction.get(ref);
        const current = snapshot.exists() ? { ...snapshot.data(), id: snapshot.id } : null;
        const next = transform(current);
        transaction.set(ref, next);
        return next;
      });
    },

    async update(uid, collectionName, id, transform) {
      const ref = recordRef(uid, collectionName, id);
      return runTransaction(database, async transaction => {
        const snapshot = await transaction.get(ref);
        if (!snapshot.exists()) {
          const error = new Error('record_not_found');
          error.code = 'record_not_found';
          throw error;
        }
        const current = { ...snapshot.data(), id: snapshot.id };
        const next = transform(current);
        transaction.set(ref, next);
        return next;
      });
    },

    async set(uid, collectionName, id, record) {
      await setDoc(recordRef(uid, collectionName, id), record);
    },

    async delete(uid, collectionName, id) {
      const ref = recordRef(uid, collectionName, id);
      return runTransaction(database, async transaction => {
        const snapshot = await transaction.get(ref);
        if (!snapshot.exists()) return false;
        transaction.delete(ref);
        return true;
      });
    },

    async createRuntimeErrorLogs(uid, reports) {
      if (typeof uid !== 'string' || !uid) throw new Error('invalid_uid');
      if (!Array.isArray(reports) || !reports.length || reports.length > 450) {
        throw new Error('invalid_record_batch');
      }
      const payloads = buildRuntimeErrorPayloads(reports, () => serverTimestamp());
      if (!payloads.length) return 0;
      const colRef = collectionRef(uid, 'runtime_error_logs');
      const batch = writeBatch(database);
      payloads.forEach(payload => {
        batch.set(doc(colRef), payload);
      });
      await batch.commit();
      return payloads.length;
    }
  });
}

export const firestoreRecordStore = createFirestoreRecordStore();
