export function buildMigrationReport({ collection, sourceVersion, targetVersion, migratedCount, failedCount, duplicateCount }) {
  return {
    collection,
    sourceVersion,
    targetVersion,
    migratedCount,
    failedCount,
    duplicateCount,
    status: failedCount > 0 ? 'review_required' : duplicateCount > 0 ? 'duplicates_detected' : 'complete'
  };
}

export function summarizeFailures(failures) {
  return failures.map(failure => ({ index: failure.index, reason: failure.reason }));
}
