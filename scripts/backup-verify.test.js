import { describe, expect, it } from 'vitest';
import { COLLECTIONS } from '../src/collections.js';
import {
  BACKUP_APP,
  inspectBackup,
  parseBackupText,
  sha256Hex
} from './backup-verify.mjs';

const completePayload = () => ({
  app: BACKUP_APP,
  version: '4.8.0',
  schemaVersion: '1.0',
  exportDate: '2026-12-21',
  data: Object.fromEntries(COLLECTIONS.map(collection => [collection, []]))
});

describe('read-only backup verifier', () => {
  it('accepts a structurally complete backup without exposing document data', () => {
    const payload = completePayload();
    payload.data.food_records.push({
      id: 'food-1',
      name: 'private food value',
      calories: 123
    });

    const result = inspectBackup(payload);

    expect(result.status).toBe('STRUCTURE_VALID');
    expect(result.completeForKnownCollections).toBe(true);
    expect(result.totalDocuments).toBe(1);
    expect(result.collectionCounts.food_records).toBe(1);
    expect(JSON.stringify(result)).not.toContain('private food value');
    expect(JSON.stringify(result)).not.toContain('food-1');
  });

  it('flags a partial backup instead of treating omitted collections as empty', () => {
    const payload = {
      app: BACKUP_APP,
      version: '4.8.0',
      schemaVersion: '1.0',
      exportDate: '2026-12-21',
      backupScope: { type: 'partial', collections: ['food_records'] },
      data: { food_records: [] }
    };

    const result = inspectBackup(payload);

    expect(result.status).toBe('STRUCTURE_VALID');
    expect(result.backupScope).toBe('partial');
    expect(result.completeForKnownCollections).toBe(true);
    expect(result.missingCollections).toEqual([]);
  });

  it('requires all collections for an explicit full backup', () => {
    const payload = completePayload();
    payload.backupScope = { type: 'full', collections: [...COLLECTIONS] };
    delete payload.data.settings;

    const result = inspectBackup(payload);

    expect(result.backupScope).toBe('full');
    expect(result.status).toBe('REVIEW_REQUIRED');
    expect(result.missingCollections).toContain('settings');
  });

  it('does not treat collections outside a declared partial scope as corruption', () => {
    const payload = completePayload();
    payload.backupScope = { type: 'partial', collections: ['food_records'] };
    payload.data = { food_records: [{ id: 'synthetic-food', name: 'synthetic', calories: 1 }] };

    expect(inspectBackup(payload).status).toBe('STRUCTURE_VALID');
  });

  it('rejects invalid backup metadata and partial scope declarations', () => {
    const payload = completePayload();
    payload.exportDate = '2026-02-30';
    payload.backupScope = { type: 'partial', collections: ['not_a_collection'] };

    const result = inspectBackup(payload);

    expect(result.status).toBe('REVIEW_REQUIRED');
    expect(result.warnings).toContain('backup_metadata_invalid');
  });

  it('flags duplicate IDs, malformed collection values, and records without IDs', () => {
    const payload = completePayload();
    payload.data.food_records = [
      { id: 'same-id', calories: 100 },
      { id: 'same-id', calories: 200 },
      { calories: 300 },
      null
    ];
    payload.data.settings = 'not-an-array';

    const result = inspectBackup(payload);

    expect(result.status).toBe('REVIEW_REQUIRED');
    expect(result.duplicateIdCollections).toContain('food_records');
    expect(result.recordsMissingIds).toBe(2);
    expect(result.invalidCollections).toContain('settings');
    expect(result.completeForKnownCollections).toBe(false);
  });

  it('detects push subscription data that should not be in an app backup', () => {
    const payload = completePayload();
    payload.data.settings = [{ id: 'push', endpoint: 'private-endpoint' }];

    const result = inspectBackup(payload);

    expect(result.pushSubscriptionDataDetected).toBe(true);
    expect(result.warnings).toContain('push_subscription_data_detected');
    expect(JSON.stringify(result)).not.toContain('private-endpoint');
  });

  it('reports unknown collections without silently counting them as known collections', () => {
    const payload = completePayload();
    payload.data.future_collection = [{ id: 'future-1' }];

    const result = inspectBackup(payload);

    expect(result.unknownCollections).toEqual(['future_collection']);
    expect(result.presentCollectionCount).toBe(COLLECTIONS.length);
    expect(result.warnings).toContain('unknown_collections_present');
  });

  it('rejects malformed JSON and non-Track Me backup envelopes', () => {
    expect(() => parseBackupText('{broken')).toThrow('ไฟล์ไม่ใช่ JSON ที่ถูกต้อง');
    expect(() => parseBackupText(JSON.stringify({ app: 'Other', data: {} })))
      .toThrow('รูปแบบไฟล์ไม่ใช่ Backup ของ Track Me');
    expect(() => parseBackupText(JSON.stringify({ app: BACKUP_APP, data: [] })))
      .toThrow('รูปแบบไฟล์ไม่ใช่ Backup ของ Track Me');
  });

  it('computes a stable SHA-256 digest for the exact backup bytes', () => {
    const first = sha256Hex(Buffer.from('Track Me'));
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(sha256Hex(Buffer.from('Track Me'))).toBe(first);
    expect(sha256Hex(Buffer.from('Track Me!'))).not.toBe(first);
  });
});
