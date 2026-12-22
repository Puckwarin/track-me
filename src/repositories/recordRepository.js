import { SCHEMA_V1 } from '../migration/schema/v1.js';
import { validateRecordOutput } from '../migration/migrationValidator.js';

export class RecordRepositoryError extends Error {
  constructor(code) {
    super(code);
    this.name = 'RecordRepositoryError';
    this.code = code;
  }
}

function assertScope(uid, collection) {
  if (typeof uid !== 'string' || !uid.trim()) throw new RecordRepositoryError('auth_required');
  if (!Object.hasOwn(SCHEMA_V1.entities, collection)) throw new RecordRepositoryError('unsupported_collection');
}

function assertValidRecord(record, collection) {
  const result = validateRecordOutput(record, collection);
  if (!result.valid) throw new RecordRepositoryError(result.error);
  return record;
}

/**
 * V1 repository. The injected store must scope every operation to the supplied
 * UID. Firestore adapters should implement create() transactionally.
 */
export function createRecordRepository(store) {
  for (const method of ['list', 'get', 'set', 'delete']) {
    if (typeof store?.[method] !== 'function') throw new RecordRepositoryError('invalid_store_adapter');
  }

  return Object.freeze({
    async list(uid, collection) {
      assertScope(uid, collection);
      const records = await store.list(uid, collection);
      if (!Array.isArray(records)) throw new RecordRepositoryError('invalid_store_response');
      return records.map(record => assertValidRecord(record, collection));
    },

    async get(uid, collection, id) {
      assertScope(uid, collection);
      if (typeof id !== 'string' || !id.trim()) throw new RecordRepositoryError('invalid_record_id');
      const record = await store.get(uid, collection, id);
      return record == null ? null : assertValidRecord(record, collection);
    },

    async create(uid, collection, record) {
      assertScope(uid, collection);
      assertValidRecord(record, collection);
      try {
        if (typeof store.create === 'function') {
          await store.create(uid, collection, record);
        } else {
          if (await store.get(uid, collection, record.id)) throw new RecordRepositoryError('record_already_exists');
          await store.set(uid, collection, record.id, record);
        }
      } catch (error) {
        if (error?.code === 'record_already_exists') throw new RecordRepositoryError('record_already_exists');
        throw error;
      }
      return record;
    },

    async update(uid, collection, id, patch) {
      assertScope(uid, collection);
      if (typeof id !== 'string' || !id.trim()) throw new RecordRepositoryError('invalid_record_id');
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new RecordRepositoryError('invalid_patch');
      if (Object.hasOwn(patch, 'id') && patch.id !== id) throw new RecordRepositoryError('record_id_immutable');
      if (Object.hasOwn(patch, 'schemaVersion') && patch.schemaVersion !== SCHEMA_V1.version) {
        throw new RecordRepositoryError('schema_version_immutable');
      }
      const applyPatch = current => assertValidRecord(
        { ...current, ...patch, id, schemaVersion: SCHEMA_V1.version },
        collection
      );
      if (typeof store.update === 'function') {
        try {
          return await store.update(uid, collection, id, applyPatch);
        } catch (error) {
          if (error?.code === 'record_not_found') throw new RecordRepositoryError('record_not_found');
          throw error;
        }
      }
      const current = await store.get(uid, collection, id);
      if (current == null) throw new RecordRepositoryError('record_not_found');
      const next = applyPatch(current);
      await store.set(uid, collection, id, next);
      return next;
    },

    async delete(uid, collection, id) {
      assertScope(uid, collection);
      if (typeof id !== 'string' || !id.trim()) throw new RecordRepositoryError('invalid_record_id');
      const current = await store.get(uid, collection, id);
      if (current == null) return false;
      await store.delete(uid, collection, id);
      return true;
    }
  });
}
