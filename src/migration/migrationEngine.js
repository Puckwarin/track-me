import { validateInput, validateRecordInput, validateRecordOutput } from './migrationValidator.js';

function detectDuplicates(records) {
  const seen = new Set();
  const duplicateIndexes = [];
  records.forEach((record, index) => {
    if (record && typeof record.id === 'string' && record.id) {
      if (seen.has(record.id)) duplicateIndexes.push(index);
      seen.add(record.id);
    }
  });
  return duplicateIndexes;
}

export function migrateCollection({
  collection,
  records,
  sourceVersion,
  targetVersion,
  registry
}) {
  const inputValidation = validateInput(records, collection);
  if (!inputValidation.valid) {
    return { records: [], failures: [{ index: null, reason: inputValidation.error }], duplicateIndexes: [], summary: null };
  }

  const migration = registry.get(collection, sourceVersion, targetVersion);
  if (!migration) {
    return {
      records: [],
      failures: [{ index: null, reason: 'migration_not_registered' }],
      duplicateIndexes: [],
      summary: null
    };
  }

  const failures = [];
  const migrated = [];
  records.forEach((record, index) => {
    const input = validateRecordInput(record, collection);
    if (!input.valid) {
      failures.push({ index, reason: input.error });
      return;
    }
    try {
      const output = migration.transform(record);
      const outputValidation = validateRecordOutput(output, collection);
      if (!outputValidation.valid) {
        failures.push({ index, reason: outputValidation.error });
        return;
      }
      migrated.push(output);
    } catch (error) {
      failures.push({ index, reason: error?.code || 'transformation_failed' });
    }
  });

  const duplicateIndexes = detectDuplicates(records);
  return {
    records: migrated,
    failures,
    duplicateIndexes,
    summary: {
      collection,
      sourceVersion,
      targetVersion,
      migratedCount: migrated.length,
      failedCount: failures.length,
      duplicateCount: duplicateIndexes.length
    }
  };
}
