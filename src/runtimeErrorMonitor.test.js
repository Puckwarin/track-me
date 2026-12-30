import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { COLLECTIONS } from './collections.js';
import { BACKUP_APP, BACKUP_VERSION, buildBackupPayload, buildRestorePlan, collectBackupData } from './backup.js';
import { COLLECTION_LABELS, SANITIZERS } from './schema.js';
import {
  buildRuntimeErrorPayloads,
  createRuntimeErrorMonitor,
  createRuntimeErrorSink,
  normalizeRuntimeErrorSource,
  sanitizeRuntimeErrorCode
} from './runtimeErrorMonitor.js';

describe('runtime error monitor', () => {
  let monitor;

  afterEach(() => {
    monitor?.dispose();
    monitor = null;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('deduplicates reports and sends only the privacy-safe metadata in batches', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-10T12:00:00Z'));
    const sink = vi.fn().mockResolvedValue(undefined);
    monitor = createRuntimeErrorMonitor({ sink, isOnline: () => true });
    monitor.setUser('user-1');

    const error = Object.assign(new Error('private health details'), { stack: 'sensitive stack' });
    expect(monitor.report(error, { category: 'api', source: 'food-search' })).toBe(true);
    expect(monitor.report(error, { category: 'api', source: 'food-search' })).toBe(false);
    await expect(monitor.flush()).resolves.toBe(true);

    expect(sink).toHaveBeenCalledOnce();
    expect(sink.mock.calls[0][0]).toBe('user-1');
    expect(sink.mock.calls[0][1]).toEqual([{
      category: 'api',
      code: 'Error',
      source: 'food-search',
      occurredAt: new Date('2026-04-10T12:00:00Z')
    }]);
  });

  it('normalizes onboarding-load to allowlisted feature-load and rejects unknown sources', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-10T12:00:00Z'));
    expect(normalizeRuntimeErrorSource('onboarding-load')).toBe('feature-load');
    expect(normalizeRuntimeErrorSource('invalid-source')).toBe('invalid-source');

    const sink = vi.fn().mockResolvedValue(undefined);
    monitor = createRuntimeErrorMonitor({ sink, isOnline: () => true });
    monitor.setUser('user-1');

    expect(monitor.report({ name: 'ChunkLoadError' }, { category: 'chunk', source: 'onboarding-load' })).toBe(true);
    expect(monitor.report({ name: 'BadSource' }, { category: 'chunk', source: 'invalid-source' })).toBe(false);
    await expect(monitor.flush()).resolves.toBe(true);

    expect(sink).toHaveBeenCalledOnce();
    expect(sink.mock.calls[0][1]).toEqual([{
      category: 'chunk',
      code: 'ChunkLoadError',
      source: 'feature-load',
      occurredAt: new Date('2026-04-10T12:00:00Z')
    }]);

    const normalizedPayloads = buildRuntimeErrorPayloads([
      { category: 'chunk', code: 'ChunkLoadError', source: 'onboarding-load', occurredAt: new Date('2026-04-10T12:00:00Z') },
      { category: 'chunk', code: 'DropMe', source: 'invalid-source', occurredAt: new Date('2026-04-10T12:00:00Z') }
    ]);
    expect(normalizedPayloads).toHaveLength(1);
    expect(normalizedPayloads[0].source).toBe('feature-load');
  });

  it('sanitizes secret-looking error codes and restricts payloads to the 5 schema keys', () => {
    expect(sanitizeRuntimeErrorCode('permission-denied')).toBe('permission-denied');
    expect(sanitizeRuntimeErrorCode('AIzaSyFakeSecretToken1234567890')).toBe('Error');
    expect(sanitizeRuntimeErrorCode('sk-live-secret-12345')).toBe('Error');
    expect(sanitizeRuntimeErrorCode('bad spaces in message')).toBe('Error');

    const sentinel = { __serverTimestamp: true };
    const payloads = buildRuntimeErrorPayloads([
      {
        id: 'runtime_error_should_strip',
        kind: 'runtime_error',
        schemaVersion: '1.0',
        message: 'sensitive user text',
        stack: 'Error at line 1',
        category: 'firebase',
        code: 'AIzaSyLeak',
        source: 'sync',
        occurredAt: new Date('2026-04-10T12:00:00Z')
      },
      {
        category: 'invalid-cat',
        code: 'E1',
        source: 'sync',
        occurredAt: new Date('2026-04-10T12:00:00Z')
      }
    ], () => sentinel);

    expect(payloads).toHaveLength(1);
    expect(Object.keys(payloads[0]).sort()).toEqual([
      'category',
      'code',
      'occurredAt',
      'receivedAt',
      'source'
    ]);
    expect(payloads[0]).toEqual({
      category: 'firebase',
      code: 'Error',
      source: 'sync',
      occurredAt: new Date('2026-04-10T12:00:00Z'),
      receivedAt: sentinel
    });
  });

  it('limits reports per minute and ignores invalid metadata or unauthenticated sessions', () => {
    vi.useFakeTimers();
    monitor = createRuntimeErrorMonitor({ sink: vi.fn(), isOnline: () => true });
    expect(monitor.report(new Error(), { category: 'api', source: 'food-search' })).toBe(false);

    monitor.setUser('user-1');
    expect(monitor.report(new Error(), { category: 'unknown', source: 'window' })).toBe(false);
    for (let i = 0; i < 5; i++) {
      expect(monitor.report({ code: `E${i}` }, { category: 'firebase', source: 'sync' })).toBe(true);
    }
    expect(monitor.report({ code: 'E6' }, { category: 'firebase', source: 'sync' })).toBe(false);
  });

  it('buffers while offline and flushes a bounded batch when online', async () => {
    vi.useFakeTimers();
    let online = false;
    const sink = vi.fn().mockResolvedValue(undefined);
    monitor = createRuntimeErrorMonitor({ sink, isOnline: () => online });
    monitor.setUser('user-1');
    for (let i = 0; i < 5; i++) {
      expect(monitor.report({ code: `E${i}` }, { category: 'firebase', source: 'sync' })).toBe(true);
    }

    await expect(monitor.flush()).resolves.toBe(false);
    expect(sink).not.toHaveBeenCalled();
    online = true;
    await expect(monitor.flush()).resolves.toBe(true);
    expect(sink).toHaveBeenCalledOnce();
    expect(sink.mock.calls[0][1]).toHaveLength(5);
  });

  it('requeues failed batches up to the bounded retry cap without dropping or repeating after exhaustion', async () => {
    vi.useFakeTimers();
    const failure = new Error('transport failed');
    const onSinkError = vi.fn();
    const sink = vi
      .fn()
      .mockRejectedValueOnce(failure)
      .mockRejectedValueOnce(failure)
      .mockResolvedValueOnce(undefined);

    monitor = createRuntimeErrorMonitor({
      sink,
      isOnline: () => true,
      onSinkError,
      maxRetryAttempts: 3
    });
    monitor.setUser('user-1');
    monitor.report({ code: 'permission-denied' }, { category: 'firebase', source: 'sync' });

    await expect(monitor.flush()).resolves.toBe(false);
    expect(onSinkError).toHaveBeenCalledTimes(1);
    expect(onSinkError).toHaveBeenCalledWith(failure);

    // Scheduled retry 1 runs and fails -> requeues
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sink).toHaveBeenCalledTimes(2);
    // Scheduled retry 2 (exponential backoff 2x) succeeds
    await vi.advanceTimersByTimeAsync(20_000);
    expect(sink).toHaveBeenCalledTimes(3);
    expect(sink.mock.calls[2][1].map(r => r.code)).toEqual(['permission-denied']);

    // Nothing left in queue after eventual success
    await expect(monitor.flush()).resolves.toBe(false);
    expect(sink).toHaveBeenCalledTimes(3);

    // Retry cap exhaustion drops permanently after 1 initial + 2 retries when maxRetryAttempts=2
    const alwaysFailSink = vi.fn().mockRejectedValue(failure);
    const bounded = createRuntimeErrorMonitor({
      sink: alwaysFailSink,
      isOnline: () => true,
      onSinkError,
      maxRetryAttempts: 2
    });
    bounded.setUser('user-1');
    bounded.report({ code: 'persistent-fail' }, { category: 'api', source: 'food-search' });

    await expect(bounded.flush()).resolves.toBe(false); // initial try -> attempt 1 requeued
    await expect(bounded.flush()).resolves.toBe(false); // retry 1 -> attempt 2 requeued
    await expect(bounded.flush()).resolves.toBe(false); // retry 2 -> dropped (> maxRetryAttempts)
    await expect(bounded.flush()).resolves.toBe(false); // queue is now empty, sink not called again
    expect(alwaysFailSink).toHaveBeenCalledTimes(3);
    bounded.dispose();
  });

  it('requeues only failed subset on partial batch failure and prevents duplicate writes in sink', async () => {
    vi.useFakeTimers();
    const written = [];
    let failSecondOnce = true;
    const writeLogs = vi.fn(async (_uid, payloads) => {
      if (failSecondOnce && payloads.length === 2) {
        failSecondOnce = false;
        written.push(payloads[0]);
        return { committedCount: 1, failedIndices: [1] };
      }
      written.push(...payloads);
      return payloads.length;
    });

    const sink = createRuntimeErrorSink({ writeLogs });
    monitor = createRuntimeErrorMonitor({ sink, isOnline: () => true });
    monitor.setUser('alice');
    monitor.report({ code: 'E_FIRST' }, { category: 'api', source: 'food-search' });
    monitor.report({ code: 'E_SECOND' }, { category: 'api', source: 'ai-service' });

    // First flush commits item 0 and returns partial failure for item 1 -> only item 1 requeued
    await expect(monitor.flush()).resolves.toBe(false);
    // Second flush retries ONLY item 1 -> no duplicate of E_FIRST
    await expect(monitor.flush()).resolves.toBe(true);
    expect(written.map(x => x.code)).toEqual(['E_FIRST', 'E_SECOND']);

    // Direct re-invocation of sink with already-committed report object is skipped safely
    const committedRef = sink.length ? { category: 'api', code: 'DUP', source: 'food-search', occurredAt: new Date() } : null;
    await sink('alice', [committedRef]);
    await sink('alice', [committedRef]);
    expect(writeLogs).toHaveBeenCalledTimes(3);
  });

  it('never leaks failed batches across user switches and absorbs synchronous sink/callback throws', async () => {
    vi.useFakeTimers();
    let rejectFlush;
    const pendingSink = vi.fn(() => new Promise((_resolve, reject) => { rejectFlush = reject; }));
    monitor = createRuntimeErrorMonitor({ sink: pendingSink, isOnline: () => true });
    monitor.setUser('alice');
    monitor.report({ code: 'ALICE_ERR' }, { category: 'firebase', source: 'sync' });

    const inflight = monitor.flush();
    await Promise.resolve();
    monitor.setUser('bob');
    rejectFlush(new Error('network abort'));
    await expect(inflight).resolves.toBe(false);

    // Bob's queue remains completely empty
    await expect(monitor.flush()).resolves.toBe(false);
    expect(pendingSink).toHaveBeenCalledTimes(1);

    // Synchronous throw in sink and onSinkError must not crash caller
    const syncBomb = createRuntimeErrorMonitor({
      sink: () => { throw new Error('sync crash'); },
      onSinkError: () => { throw new Error('logger crash'); },
      isOnline: () => true
    });
    syncBomb.setUser('bob');
    syncBomb.report({ code: 'SYNC_THROW' }, { category: 'global', source: 'window' });
    await expect(syncBomb.flush()).resolves.toBe(false);
    syncBomb.dispose();
  });

  it('guards telemetry sink writes against preview mode, stale epochs, and user switches', async () => {
    let preview = true;
    let activeEpoch = 1;
    const writeLogs = vi.fn().mockResolvedValue(1);
    const sink = createRuntimeErrorSink({
      writeLogs,
      getEpoch: () => activeEpoch,
      isEpochCurrent: (epoch, uid) => epoch === 1 && uid === 'alice',
      isPreview: () => preview
    });

    await sink('alice', [{ category: 'api', code: 'E1', source: 'ai-service', occurredAt: new Date() }]);
    expect(writeLogs).not.toHaveBeenCalled();

    preview = false;
    activeEpoch = 2;
    await sink('alice', [{ category: 'api', code: 'E1', source: 'ai-service', occurredAt: new Date() }]);
    expect(writeLogs).not.toHaveBeenCalled();

    activeEpoch = 1;
    await sink('bob', [{ category: 'api', code: 'E1', source: 'ai-service', occurredAt: new Date() }]);
    expect(writeLogs).not.toHaveBeenCalled();

    await sink('alice', [{ category: 'api', code: 'E1', source: 'ai-service', occurredAt: new Date(), id: 'extra' }]);
    expect(writeLogs).toHaveBeenCalledOnce();
    expect(Object.keys(writeLogs.mock.calls[0][1][0]).sort()).toEqual([
      'category',
      'code',
      'occurredAt',
      'receivedAt',
      'source'
    ]);
  });

  it('routes app telemetry to runtime_error_logs and keeps runtime_error_logs out of backup collections', async () => {
    expect(COLLECTIONS).not.toContain('runtime_error_logs');
    expect(Object.keys(SANITIZERS)).not.toContain('runtime_error_logs');
    expect(Object.keys(COLLECTION_LABELS)).not.toContain('runtime_error_logs');

    const fetchedCols = [];
    const collected = await collectBackupData('alice', Object.keys(SANITIZERS), async colName => {
      fetchedCols.push(colName);
      return { docs: [] };
    });
    expect(fetchedCols).not.toContain('runtime_error_logs');
    const backupPayload = buildBackupPayload(collected, '2026-12-25');
    expect(Object.keys(backupPayload.data)).not.toContain('runtime_error_logs');
    expect(backupPayload.backupScope.collections).not.toContain('runtime_error_logs');
    const restore = buildRestorePlan(JSON.stringify({
      app: BACKUP_APP,
      version: BACKUP_VERSION,
      data: { runtime_error_logs: [{ id: 'e1', category: 'firebase', code: 'LEAK' }] }
    }));
    expect(Object.keys(restore.plan)).not.toContain('runtime_error_logs');

    const appSource = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
    expect(appSource).toContain('createRuntimeErrorSink');
    expect(appSource).toContain('firestoreRecordStore.createRuntimeErrorLogs');
    expect(appSource).not.toContain("kind: 'runtime_error'");

    vi.resetModules();
    const batchSets = [];
    const commitMock = vi.fn().mockResolvedValue(undefined);
    const docMock = vi.fn((colRef) => ({ path: `${colRef.path}/auto_1` }));
    const collectionMock = vi.fn((_db, ...segments) => ({ path: segments.join('/') }));
    const serverTimestampMock = vi.fn(() => ({ __type: 'serverTimestamp' }));

    vi.doMock('firebase/firestore', () => ({
      collection: collectionMock,
      doc: docMock,
      getDoc: vi.fn(),
      getDocs: vi.fn(),
      query: vi.fn(),
      runTransaction: vi.fn(),
      serverTimestamp: serverTimestampMock,
      setDoc: vi.fn(),
      where: vi.fn(),
      writeBatch: vi.fn(() => ({
        set: (ref, data) => batchSets.push({ ref, data }),
        commit: commitMock
      }))
    }));
    vi.doMock('./firestore.js', () => ({ db: { name: 'mock-db' } }));

    const { createFirestoreRecordStore } = await import('./repositories/firestoreRecordStore.js');
    const store = createFirestoreRecordStore({ name: 'mock-db' });
    const count = await store.createRuntimeErrorLogs('alice', [
      {
        category: 'chunk',
        code: 'ChunkLoadError',
        source: 'onboarding-load',
        occurredAt: new Date('2026-04-10T12:00:00Z'),
        id: 'must-strip',
        kind: 'runtime_error',
        schemaVersion: '1.0'
      }
    ]);

    expect(count).toBe(1);
    expect(collectionMock).toHaveBeenCalledWith({ name: 'mock-db' }, 'users', 'alice', 'runtime_error_logs');
    expect(batchSets).toHaveLength(1);
    expect(batchSets[0].ref.path).toBe('users/alice/runtime_error_logs/auto_1');
    expect(batchSets[0].data.source).toBe('feature-load');
    expect(Object.keys(batchSets[0].data).sort()).toEqual([
      'category',
      'code',
      'occurredAt',
      'receivedAt',
      'source'
    ]);
    expect(batchSets[0].data.receivedAt).toEqual({ __type: 'serverTimestamp' });
    expect(commitMock).toHaveBeenCalledOnce();
    vi.doUnmock('firebase/firestore');
    vi.doUnmock('./firestore.js');
  });

  it('keeps dedupe/rate state for same UID and same epoch, and starts a clean session when auth epoch changes', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-10T12:00:00Z'));
    const sink = vi.fn().mockResolvedValue(undefined);
    monitor = createRuntimeErrorMonitor({ sink, isOnline: () => true });

    // Same UID / same epoch -> dedupe & rate state persist
    monitor.setUser('alice', 1);
    expect(monitor.report({ code: 'SAME_ERR' }, { category: 'firebase', source: 'sync' })).toBe(true);
    monitor.setUser('alice', 1);
    expect(monitor.report({ code: 'SAME_ERR' }, { category: 'firebase', source: 'sync' })).toBe(false);
    for (let i = 0; i < 4; i++) {
      expect(monitor.report({ code: `RATE_${i}` }, { category: 'firebase', source: 'sync' })).toBe(true);
    }
    expect(monitor.report({ code: 'RATE_OVER' }, { category: 'firebase', source: 'sync' })).toBe(false);

    // Same UID / NEW epoch -> fresh session; old queue MUST NOT flush under epoch 2
    monitor.setUser('alice', 2);
    await expect(monitor.flush()).resolves.toBe(false);
    expect(sink).not.toHaveBeenCalled();

    // Old dedupe and rate-limit state are cleared in epoch 2
    expect(monitor.report({ code: 'SAME_ERR' }, { category: 'firebase', source: 'sync' })).toBe(true);
    await expect(monitor.flush()).resolves.toBe(true);
    expect(sink).toHaveBeenCalledOnce();
    expect(sink.mock.calls[0][0]).toBe('alice');
    expect(sink.mock.calls[0][1].map(item => item.code)).toEqual(['SAME_ERR']);
  });

  it('isolates in-flight batches across same-UID epoch change, different UID change, and logout/re-login', async () => {
    vi.useFakeTimers();
    let rejectOld;
    const sink = vi.fn()
      .mockImplementationOnce(() => new Promise((_res, rej) => { rejectOld = rej; }))
      .mockResolvedValue(undefined);
    monitor = createRuntimeErrorMonitor({ sink, isOnline: () => true });

    // Same UID, epoch 10 -> in-flight batch rejects after epoch moves to 11
    monitor.setUser('alice', 10);
    monitor.report({ code: 'EPOCH_10_ERR' }, { category: 'api', source: 'food-search' });
    const inflight = monitor.flush();
    await Promise.resolve();
    monitor.setUser('alice', 11);
    rejectOld(new Error('stale abort'));
    await expect(inflight).resolves.toBe(false);
    await expect(monitor.flush()).resolves.toBe(false);
    expect(sink).toHaveBeenCalledTimes(1);

    // Different UID / new epoch clears prior queued error
    monitor.report({ code: 'ALICE_11' }, { category: 'firebase', source: 'sync' });
    monitor.setUser('bob', 12);
    await expect(monitor.flush()).resolves.toBe(false);
    expect(sink).toHaveBeenCalledTimes(1);

    // Logout then re-login same UID resets queue and dedupe
    monitor.report({ code: 'BOB_12' }, { category: 'firebase', source: 'sync' });
    monitor.setUser(null, 13);
    monitor.setUser('bob', 14);
    await expect(monitor.flush()).resolves.toBe(false);
    expect(monitor.report({ code: 'BOB_12' }, { category: 'firebase', source: 'sync' })).toBe(true);
    await expect(monitor.flush()).resolves.toBe(true);
    expect(sink).toHaveBeenCalledTimes(2);
    expect(sink.mock.calls[1][0]).toBe('bob');
    expect(sink.mock.calls[1][1]).toEqual([
      expect.objectContaining({ category: 'firebase', code: 'BOB_12', source: 'sync' })
    ]);
  });

  it('normalizes food_decode and food_history aliases to allowlisted sync source', () => {
    expect(normalizeRuntimeErrorSource('food_decode')).toBe('sync');
    expect(normalizeRuntimeErrorSource('food_history')).toBe('sync');
  });
});
