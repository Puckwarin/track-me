import {
  collection,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  setDoc
} from 'firebase/firestore';
import { db } from '../firestore.js';

/**
 * Firestore adapter for the V1 repository.
 * All document references are derived from the explicit UID argument.
 */
export function createFirestoreRecordStore(database = db) {
  const recordRef = (uid, collectionName, id) => doc(database, 'users', uid, collectionName, id);
  const collectionRef = (uid, collectionName) => collection(database, 'users', uid, collectionName);

  return Object.freeze({
    async list(uid, collectionName) {
      const snapshot = await getDocs(collectionRef(uid, collectionName));
      return snapshot.docs.map(item => ({ id: item.id, ...item.data() }));
    },

    async get(uid, collectionName, id) {
      const snapshot = await getDoc(recordRef(uid, collectionName, id));
      return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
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

    async update(uid, collectionName, id, transform) {
      const ref = recordRef(uid, collectionName, id);
      return runTransaction(database, async transaction => {
        const snapshot = await transaction.get(ref);
        if (!snapshot.exists()) {
          const error = new Error('record_not_found');
          error.code = 'record_not_found';
          throw error;
        }
        const current = { id: snapshot.id, ...snapshot.data() };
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
    }
  });
}

export const firestoreRecordStore = createFirestoreRecordStore();
