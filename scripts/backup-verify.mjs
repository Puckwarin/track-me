#!/usr/bin/env node

/**
 * Read-only verifier for Track Me JSON backups.
 *
 * This tool never connects to Firebase and never modifies the backup file.
 * It writes an aggregate manifest beside the backup; no document values or IDs
 * are copied into that manifest.
 */

import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COLLECTIONS } from '../src/collections.js';

export const BACKUP_APP = 'Track Me';
export const EXPECTED_COLLECTIONS = Object.freeze([...COLLECTIONS]);

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function validExportDate(value) {
  if (typeof value !== 'string' || !value) return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year
      && date.getUTCMonth() === month - 1
      && date.getUTCDate() === day;
  }
  return /^\d{4}-\d{2}-\d{2}T/.test(value) && !Number.isNaN(Date.parse(value));
}

function normalizeScope(payload) {
  const raw = payload.backupScope ?? payload.scope ?? payload.metadata?.backupScope ?? payload.metadata?.scope;
  if (raw == null) return { kind: 'legacy', declared: false };

  const scope = typeof raw === 'string' ? { type: raw } : raw;
  if (!isRecord(scope)) return { kind: 'invalid', declared: true };

  const type = scope.type ?? scope.kind;
  if (type === 'full') {
    const collections = scope.collections ?? scope.collectionNames;
    if (collections != null && (
      !Array.isArray(collections)
      || collections.length !== EXPECTED_COLLECTIONS.length
      || collections.some(collection => typeof collection !== 'string' || !EXPECTED_COLLECTIONS.includes(collection))
      || new Set(collections).size !== collections.length
    )) {
      return { kind: 'invalid', declared: true };
    }
    return { kind: 'full', declared: true };
  }
  if (type !== 'partial') return { kind: 'invalid', declared: true };

  const collections = scope.collections ?? scope.collectionNames;
  if (!Array.isArray(collections) || collections.length === 0
    || collections.some(collection => typeof collection !== 'string' || !EXPECTED_COLLECTIONS.includes(collection))
    || new Set(collections).size !== collections.length) {
    return { kind: 'invalid', declared: true };
  }
  return { kind: 'partial', declared: true, collections: [...collections] };
}

export function parseBackupText(rawText) {
  let payload;
  try {
    payload = JSON.parse(rawText);
  } catch {
    throw new Error('ไฟล์ไม่ใช่ JSON ที่ถูกต้อง');
  }

  if (!isRecord(payload) || payload.app !== BACKUP_APP || !isRecord(payload.data)) {
    throw new Error('รูปแบบไฟล์ไม่ใช่ Backup ของ Track Me');
  }

  return payload;
}

export function inspectBackup(payload) {
  if (!isRecord(payload) || payload.app !== BACKUP_APP || !isRecord(payload.data)) {
    throw new Error('รูปแบบไฟล์ไม่ใช่ Backup ของ Track Me');
  }

  const expected = new Set(EXPECTED_COLLECTIONS);
  const present = Object.keys(payload.data);
  const scope = normalizeScope(payload);
  const scopedCollections = scope.kind === 'partial'
    ? scope.collections
    : scope.kind === 'full'
      ? EXPECTED_COLLECTIONS
      : EXPECTED_COLLECTIONS;
  const missingCollections = scopedCollections.filter(name => !Object.hasOwn(payload.data, name));
  const outOfScopeCollections = scope.kind === 'partial'
    ? present.filter(name => expected.has(name) && !scope.collections.includes(name))
    : [];
  const unknownCollections = present.filter(name => !expected.has(name));
  const invalidCollections = [];
  const duplicateIds = [];
  const missingIds = [];
  const sensitiveSettings = [];
  const counts = {};

  for (const collection of present) {
    if (scope.kind === 'partial' && !scope.collections.includes(collection)) continue;
    const rows = payload.data[collection];
    if (!Array.isArray(rows)) {
      invalidCollections.push(collection);
      counts[collection] = null;
      continue;
    }

    counts[collection] = rows.length;
    const seen = new Set();

    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index];
      if (!isRecord(row)) {
        missingIds.push({ collection, row: index + 1, reason: 'invalid_record' });
        continue;
      }

      if (typeof row.id !== 'string' || !row.id.trim()) {
        missingIds.push({ collection, row: index + 1, reason: 'missing_id' });
      } else if (seen.has(row.id)) {
        duplicateIds.push(collection);
      } else {
        seen.add(row.id);
      }

      if (collection === 'settings' && (
        row.id === 'push'
        || Object.hasOwn(row, 'endpoint')
        || Object.hasOwn(row, 'subscriptions')
      )) {
        sensitiveSettings.push(collection);
      }
    }
  }

  const warnings = [];
  if (scope.kind === 'invalid') warnings.push('backup_metadata_invalid');
  if (typeof payload.version !== 'string' || !payload.version.trim()) warnings.push('backup_metadata_invalid');
  if (payload.schemaVersion !== '1.0') warnings.push('schema_version_missing_or_incompatible');
  if (!validExportDate(payload.exportDate)) warnings.push('backup_metadata_invalid');
  if (scope.kind !== 'partial' && missingCollections.length) warnings.push('backup_incomplete_missing_collections');
  if (scope.kind === 'partial' && missingCollections.length) warnings.push('partial_scope_missing_collections');
  if (outOfScopeCollections.length) warnings.push('partial_scope_collections_outside_declared_scope');
  if (unknownCollections.length) warnings.push('unknown_collections_present');
  if (invalidCollections.length) warnings.push('collection_value_is_not_array');
  if (duplicateIds.length) warnings.push('duplicate_document_ids');
  if (missingIds.length) warnings.push('records_missing_valid_ids');
  if (sensitiveSettings.length) warnings.push('push_subscription_data_detected');

  const totalDocuments = Object.values(counts).reduce(
    (total, count) => total + (Number.isInteger(count) ? count : 0),
    0
  );

  return {
    app: BACKUP_APP,
    backupScope: scope.kind,
    declaredScopeCollections: scope.kind === 'partial' ? [...scope.collections] : null,
    backupVersion: typeof payload.version === 'string' ? payload.version : null,
    schemaVersion: typeof payload.schemaVersion === 'string' ? payload.schemaVersion : null,
    exportDate: typeof payload.exportDate === 'string' ? payload.exportDate : null,
    status: warnings.length ? 'REVIEW_REQUIRED' : 'STRUCTURE_VALID',
    completeForKnownCollections: scope.kind !== 'invalid'
      && missingCollections.length === 0
      && invalidCollections.length === 0
      && duplicateIds.length === 0
      && missingIds.length === 0
      && sensitiveSettings.length === 0
      && outOfScopeCollections.length === 0,
    expectedCollectionCount: EXPECTED_COLLECTIONS.length,
    presentCollectionCount: present.filter(name =>
      expected.has(name)
      && (scope.kind !== 'partial' || scope.collections.includes(name))
      && Array.isArray(payload.data[name])
    ).length,
    totalDocuments,
    collectionCounts: counts,
    missingCollections,
    outOfScopeCollections,
    unknownCollections,
    invalidCollections,
    duplicateIdCollections: [...new Set(duplicateIds)],
    recordsMissingIds: missingIds.length,
    pushSubscriptionDataDetected: sensitiveSettings.length > 0,
    warnings
  };
}

export function sha256Hex(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

export async function verifyBackupFile(inputPath, manifestPath = `${inputPath}.manifest.json`) {
  const absoluteInput = resolve(inputPath);
  const fileBuffer = await readFile(absoluteInput);
  const payload = parseBackupText(fileBuffer.toString('utf8'));
  const inspection = inspectBackup(payload);

  const manifest = {
    manifestVersion: 1,
    generatedAt: new Date().toISOString(),
    backupFile: basename(absoluteInput),
    backupFileSizeBytes: fileBuffer.byteLength,
    backupSha256: sha256Hex(fileBuffer),
    ...inspection,
    notes: [
      'ตรวจสอบเฉพาะโครงสร้างของไฟล์ Backup ไม่ได้เชื่อมต่อ Firebase',
      'รายงานนี้ไม่บรรจุ Document IDs หรือ Document Values',
      'runtime_error_logs ไม่อยู่ในชุด Backup JSON ของแอปปัจจุบัน',
      'STRUCTURE_VALID ไม่ได้ยืนยันว่า Backup สามารถ Restore ได้ครบถ้วนใน Production'
    ]
  };

  await writeFile(resolve(manifestPath), `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx' });
  return manifest;
}

async function main() {
  const [, , inputPath, manifestPath] = process.argv;
  if (!inputPath || inputPath === '--help' || inputPath === '-h') {
    process.stdout.write(
      'วิธีใช้: node scripts/backup-verify.mjs <backup.json> [manifest-output.json]\n'
      + 'สร้างรายงานตรวจสอบโครงสร้างและ SHA-256 โดยไม่แก้ไขไฟล์ Backup\n'
    );
    process.exitCode = inputPath ? 0 : 2;
    return;
  }

  const manifest = await verifyBackupFile(inputPath, manifestPath);
  process.stdout.write(JSON.stringify({
    status: manifest.status,
    completeForKnownCollections: manifest.completeForKnownCollections,
    totalDocuments: manifest.totalDocuments,
    presentCollectionCount: manifest.presentCollectionCount,
    expectedCollectionCount: manifest.expectedCollectionCount,
    backupSha256: manifest.backupSha256,
    manifestPath: resolve(manifestPath || `${inputPath}.manifest.json`),
    warnings: manifest.warnings
  }, null, 2) + '\n');

  if (manifest.status !== 'STRUCTURE_VALID') process.exitCode = 1;
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : '';
if (invokedPath && invokedPath === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    process.stderr.write(`ตรวจสอบ Backup ไม่สำเร็จ: ${error.message}\n`);
    process.exitCode = 1;
  });
}
