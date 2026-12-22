import { LEGACY_TO_V1_FOOD } from './migrations/legacy-to-v1.js';
import { LEGACY_TO_V1_BODY } from './migrations/body-v1.js';
import { LEGACY_TO_V1_PERIOD } from './migrations/period-v1.js';
import { LEGACY_TO_V1_SYMPTOM } from './migrations/symptom-v1.js';
import { LEGACY_TO_V1_SKINCARE_PRODUCT, LEGACY_TO_V1_SKIN_RECORD } from './migrations/skincare-v1.js';
import { LEGACY_TO_V1_PET_PROFILE, LEGACY_TO_V1_PET_CARE, LEGACY_TO_V1_PET_FOOD } from './migrations/pet-v1.js';
import { LEGACY_TO_V1_EXPENSE, LEGACY_TO_V1_WORKOUT, LEGACY_TO_V1_WORKOUT_TEMPLATE } from './migrations/activity-v1.js';
import { LEGACY_TO_V1_CUSTOM_FOOD, LEGACY_TO_V1_INGREDIENT_BLACKLIST, LEGACY_TO_V1_TRACKED_PRODUCT, LEGACY_TO_V1_REPLACEMENT, LEGACY_TO_V1_LAB, LEGACY_TO_V1_SETTINGS } from './migrations/extended-v1.js';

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
for (const migration of [
  LEGACY_TO_V1_BODY,
  LEGACY_TO_V1_PERIOD,
  LEGACY_TO_V1_SYMPTOM,
  LEGACY_TO_V1_SKINCARE_PRODUCT,
  LEGACY_TO_V1_SKIN_RECORD,
  LEGACY_TO_V1_PET_PROFILE,
  LEGACY_TO_V1_PET_CARE,
  LEGACY_TO_V1_PET_FOOD,
  LEGACY_TO_V1_CUSTOM_FOOD,
  LEGACY_TO_V1_INGREDIENT_BLACKLIST,
  LEGACY_TO_V1_TRACKED_PRODUCT,
  LEGACY_TO_V1_REPLACEMENT,
  LEGACY_TO_V1_LAB,
  LEGACY_TO_V1_SETTINGS,
  LEGACY_TO_V1_EXPENSE,
  LEGACY_TO_V1_WORKOUT,
  LEGACY_TO_V1_WORKOUT_TEMPLATE
]) migrationRegistry.register(migration);
