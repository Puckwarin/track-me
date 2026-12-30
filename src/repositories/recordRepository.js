import { SCHEMA_V1 } from '../migration/schema/v1.js';
import { validateRecordOutput } from '../migration/migrationValidator.js';
import { migrationRegistry } from '../migration/migrationRegistry.js';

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

function applyOptionalNullClears(base, normalizedPatch, collection) {
  const entity = SCHEMA_V1.entities[collection];
  const merged = { ...base, ...normalizedPatch };
  if (!entity) return merged;
  for (const [field, value] of Object.entries(normalizedPatch)) {
    if (value !== null) continue;
    const isRequired = entity.required?.includes(field);
    const schemaType = entity.fields?.[field];
    // On full-document transactional writes (transaction.set), null for an optional
    // non-nullable field in an update patch represents clearing/deleting that field.
    if (!isRequired && typeof schemaType === 'string' && !schemaType.split('|').includes('null')) {
      delete merged[field];
    }
  }
  return merged;
}

function normalizePersistenceValues(value) {
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value.toDate === 'function') return value.toDate().toISOString();
  if (Array.isArray(value)) return value.map(normalizePersistenceValues);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalizePersistenceValues(item)]));
  }
  return value;
}

function toV1Record(record, collection) {
  const normalized = normalizePersistenceValues(record);
  if (normalized?.schemaVersion === SCHEMA_V1.version) return assertValidRecord(normalized, collection);
  if (normalized?.schemaVersion) throw new RecordRepositoryError('invalid_output_schema');
  const migration = migrationRegistry.get(collection, 'legacy', SCHEMA_V1.version);
  if (!migration) throw new RecordRepositoryError('migration_not_registered');
  try {
    return assertValidRecord(migration.transform(normalized), collection);
  } catch (error) {
    if (error instanceof RecordRepositoryError) throw error;
    throw new RecordRepositoryError('invalid_legacy_record');
  }
}

/**
 * V1 repository. The injected store must scope every operation to the supplied
 * UID. Firestore adapters should implement create() transactionally.
 */
export function createRecordRepository(store) {
  for (const method of ['list', 'get', 'create', 'update', 'delete']) {
    if (typeof store?.[method] !== 'function') throw new RecordRepositoryError('invalid_store_adapter');
  }

  return Object.freeze({
    decode(uid, collection, record) {
      assertScope(uid, collection);
      return toV1Record(record, collection);
    },

    async list(uid, collection, options) {
      assertScope(uid, collection);
      const records = await store.list(uid, collection, options);
      if (!Array.isArray(records)) throw new RecordRepositoryError('invalid_store_response');
      return records.map(record => toV1Record(record, collection));
    },

    async get(uid, collection, id) {
      assertScope(uid, collection);
      if (typeof id !== 'string' || !id.trim()) throw new RecordRepositoryError('invalid_record_id');
      const record = await store.get(uid, collection, id);
      return record == null ? null : toV1Record(record, collection);
    },

    async create(uid, collection, record) {
      assertScope(uid, collection);
      const normalized = normalizePersistenceValues(record);
      assertValidRecord(normalized, collection);
      try {
        await store.create(uid, collection, normalized);
      } catch (error) {
        if (error?.code === 'record_already_exists') throw new RecordRepositoryError('record_already_exists');
        throw error;
      }
      return normalized;
    },

    async createMany(uid, collection, records) {
      assertScope(uid, collection);
      if (typeof store.createMany !== 'function') throw new RecordRepositoryError('atomic_create_many_unavailable');
      if (!Array.isArray(records) || records.length > 450) throw new RecordRepositoryError('invalid_record_batch');
      const normalized = records.map(record => {
        const next = normalizePersistenceValues(record);
        assertValidRecord(next, collection);
        return next;
      });
      const ids = normalized.map(record => record.id);
      if (new Set(ids).size !== ids.length) throw new RecordRepositoryError('duplicate_record_id');
      try {
        await store.createMany(uid, collection, normalized);
      } catch (error) {
        if (error?.code === 'record_already_exists') throw new RecordRepositoryError('record_already_exists');
        throw error;
      }
      return normalized;
    },

    async mutateMany(uid, operations) {
      if (typeof store.mutateMany !== 'function') throw new RecordRepositoryError('atomic_mutate_many_unavailable');
      if (!Array.isArray(operations) || !operations.length || operations.length > 450) {
        throw new RecordRepositoryError('invalid_record_batch');
      }
      const ids = new Set();
      const prepared = operations.map(operation => {
        const collection = operation?.collection;
        assertScope(uid, collection);
        const type = operation?.type;
        if (!['create', 'replace', 'update', 'delete'].includes(type)) throw new RecordRepositoryError('invalid_mutation_type');
        const record = type === 'create' || type === 'replace' ? normalizePersistenceValues(operation.record) : null;
        const id = type === 'create' || type === 'replace' ? record?.id : operation?.id;
        if (typeof id !== 'string' || !id.trim()) throw new RecordRepositoryError('invalid_record_id');
        const key = `${collection}/${id}`;
        if (ids.has(key)) throw new RecordRepositoryError('duplicate_record_id');
        ids.add(key);
        if (type === 'create' || type === 'replace') assertValidRecord(record, collection);
        if (type === 'update') {
          const patch = operation.patch;
          if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new RecordRepositoryError('invalid_patch');
          if (Object.hasOwn(patch, 'id') && patch.id !== id) throw new RecordRepositoryError('record_id_immutable');
          if (Object.hasOwn(patch, 'schemaVersion') && patch.schemaVersion !== SCHEMA_V1.version) {
            throw new RecordRepositoryError('schema_version_immutable');
          }
          const normalizedPatch = normalizePersistenceValues(patch);
          return {
            type, collection, id,
            transform: current => assertValidRecord({
              ...applyOptionalNullClears(toV1Record(current, collection), normalizedPatch, collection),
              id,
              schemaVersion: SCHEMA_V1.version
            }, collection)
          };
        }
        return type === 'delete' ? { type, collection, id } : { type, collection, id, record };
      });
      try {
        return await store.mutateMany(uid, prepared);
      } catch (error) {
        if (error?.code === 'record_already_exists' || error?.code === 'record_not_found') {
          throw new RecordRepositoryError(error.code);
        }
        throw error;
      }
    },

    async replace(uid, collection, record) {
      assertScope(uid, collection);
      if (typeof store.replace !== 'function') throw new RecordRepositoryError('atomic_replace_unavailable');
      const normalized = normalizePersistenceValues(record);
      assertValidRecord(normalized, collection);
      await store.replace(uid, collection, normalized);
      return normalized;
    },

    async upsert(uid, collection, id, patch) {
      assertScope(uid, collection);
      if (typeof store.upsert !== 'function') throw new RecordRepositoryError('atomic_upsert_unavailable');
      if (typeof id !== 'string' || !id.trim()) throw new RecordRepositoryError('invalid_record_id');
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new RecordRepositoryError('invalid_patch');
      if (Object.hasOwn(patch, 'id') && patch.id !== id) throw new RecordRepositoryError('record_id_immutable');
      if (Object.hasOwn(patch, 'schemaVersion') && patch.schemaVersion !== SCHEMA_V1.version) {
        throw new RecordRepositoryError('schema_version_immutable');
      }
      const normalizedPatch = normalizePersistenceValues(patch);
      return store.upsert(uid, collection, id, current => {
        const base = current == null
          ? { id, schemaVersion: SCHEMA_V1.version }
          : toV1Record(current, collection);
        return assertValidRecord({
          ...applyOptionalNullClears(base, normalizedPatch, collection),
          id,
          schemaVersion: SCHEMA_V1.version
        }, collection);
      });
    },

    async update(uid, collection, id, patch) {
      assertScope(uid, collection);
      if (typeof id !== 'string' || !id.trim()) throw new RecordRepositoryError('invalid_record_id');
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new RecordRepositoryError('invalid_patch');
      if (Object.hasOwn(patch, 'id') && patch.id !== id) throw new RecordRepositoryError('record_id_immutable');
      if (Object.hasOwn(patch, 'schemaVersion') && patch.schemaVersion !== SCHEMA_V1.version) {
        throw new RecordRepositoryError('schema_version_immutable');
      }
      const applyPatch = storedCurrent => {
        const current = toV1Record(storedCurrent, collection);
        return assertValidRecord(
          {
            ...applyOptionalNullClears(current, normalizePersistenceValues(patch), collection),
            id,
            schemaVersion: SCHEMA_V1.version
          },
          collection
        );
      };
      try {
        return await store.update(uid, collection, id, applyPatch);
      } catch (error) {
        if (error?.code === 'record_not_found') throw new RecordRepositoryError('record_not_found');
        throw error;
      }
    },

    async delete(uid, collection, id) {
      assertScope(uid, collection);
      if (typeof id !== 'string' || !id.trim()) throw new RecordRepositoryError('invalid_record_id');
      return store.delete(uid, collection, id);
    }
  });
}
