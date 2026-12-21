import { LEGACY_TO_V1_FOOD } from './migrations/legacy-to-v1.js';

export function createMigrationRegistry() {
  const migrations = new Map();
  return {
    register(migration) {
      if (!migration?.sourceVersion || !migration?.targetVersion || !migration?.collection || typeof migration.transform !== 'function') {
        throw new Error('invalid_migration_definition');
      }
      const key = `${migration.collection}:${migration.sourceVersion}:${migration.targetVersion}`;
      migrations.set(key, Object.freeze({ ...migration }));
      return this;
    },
    get(collection, sourceVersion, targetVersion) {
      return migrations.get(`${collection}:${sourceVersion}:${targetVersion}`);
    },
    all() {
      return [...migrations.values()];
    }
  };
}

export const migrationRegistry = createMigrationRegistry();

migrationRegistry.register(LEGACY_TO_V1_FOOD);
