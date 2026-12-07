import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('firebase/firestore', () => ({
  writeBatch: vi.fn(),
  doc: vi.fn((...args) => args.join('/'))
}));

import {
  MAX_BATCH_OPS,
  SessionTransitionError,
  isSessionTransitionError,
  createSubmitLock,
  chunkBatchOperations,
  commitChunkedOperations,
  canonicalImportValue,
  buildDeterministicImportId,
  assignDeterministicImportIds,
  planSafeImportWrites
} from './batch.js';

describe('T-P1-01 submit locks and serialization', () => {
  it('prevents duplicate concurrent submissions under the same lock key and releases on error', async () => {
    const lock = createSubmitLock();
    let releaseFirst;
    const firstGate = new Promise(resolveGate => { releaseFirst = resolveGate; });
    const execOrder = [];

    const first = lock.run('save-form', async () => {
      execOrder.push('first:start');
      await firstGate;
      execOrder.push('first:end');
      return 'ok-1';
    });

    const duplicate = lock.run('save-form', async () => {
      execOrder.push('duplicate:should-not-run');
      return 'dup';
    });

    const otherKey = lock.run('other-form', async () => {
      execOrder.push('other:ran');
      return 'ok-other';
    });

    expect(lock.isLocked('save-form')).toBe(true);
    const dupRes = await duplicate;
    expect(dupRes).toEqual({ locked: true, skipped: true, value: undefined });

    const otherRes = await otherKey;
    expect(otherRes).toEqual({ locked: false, skipped: false, value: 'ok-other' });

    releaseFirst();
    const firstRes = await first;
    expect(firstRes).toEqual({ locked: false, skipped: false, value: 'ok-1' });
    expect(lock.isLocked('save-form')).toBe(false);
    expect(execOrder).toEqual(['first:start', 'other:ran', 'first:end']);

    await expect(
      lock.run('failing-op', async () => {
        throw new Error('network failed');
      })
    ).rejects.toThrow('network failed');
    expect(lock.isLocked('failing-op')).toBe(false);

    const retryRes = await lock.run('failing-op', async () => 'recovered');
    expect(retryRes).toEqual({ locked: false, skipped: false, value: 'recovered' });
  });

  it('does not let a stale finally release a new session lock for the same key', async () => {
    const lock = createSubmitLock();
    let releaseFirst;
    let releaseSecond;
    const first = lock.run('save-form', () => new Promise(resolve => { releaseFirst = resolve; }));

    lock.clear();
    const second = lock.run('save-form', () => new Promise(resolve => { releaseSecond = resolve; }));
    expect(lock.isLocked('save-form')).toBe(true);

    releaseFirst('account-A');
    await first;
    expect(lock.isLocked('save-form')).toBe(true);

    releaseSecond('account-B');
    await second;
    expect(lock.isLocked('save-form')).toBe(false);
  });
});

describe('T-P1-02 batch chunking (<= 400 ops), sequential commits, and deterministic import IDs', () => {
  it('enforces MAX_BATCH_OPS = 400 and splits 400 / 401 / 805 operations accurately', () => {
    expect(MAX_BATCH_OPS).toBe(400);

    const makeOps = count => Array.from({ length: count }, (_, idx) => batch => batch.set(`doc_${idx}`, { idx }));
    expect(chunkBatchOperations(makeOps(0))).toHaveLength(0);
    expect(chunkBatchOperations(makeOps(400)).map(c => c.opCount)).toEqual([400]);
    expect(chunkBatchOperations(makeOps(401)).map(c => c.opCount)).toEqual([400, 1]);
    expect(chunkBatchOperations(makeOps(805)).map(c => c.opCount)).toEqual([400, 400, 5]);
    expect(chunkBatchOperations(makeOps(805), 401).map(c => c.opCount)).toEqual([400, 400, 5]);
    expect(chunkBatchOperations(makeOps(805), 500).map(c => c.opCount)).toEqual([400, 400, 5]);
  });

  it('splits supported ops[] groups and rejects unsplittable oversized descriptors before creating a batch', async () => {
    const makeOps = count => Array.from({ length: count }, (_, idx) => batch => batch.set(`doc_${idx}`, { idx }));
    expect(chunkBatchOperations([{ ops: makeOps(805) }]).map(c => c.opCount)).toEqual([400, 400, 5]);
    expect(chunkBatchOperations([{
      apply: () => {},
      cost: 805,
      _subOps: makeOps(805)
    }]).map(c => c.opCount)).toEqual([400, 400, 5]);
    const executionOrder = [];
    const orderedOps = makeOps(805).map((op, idx) => batch => {
      executionOrder.push(idx);
      op(batch);
    });
    const orderedChunks = chunkBatchOperations([{ ops: orderedOps }]);
    orderedChunks.forEach(chunk => chunk.items.forEach(item => item.apply({ set: () => {} })));
    expect(executionOrder).toEqual(Array.from({ length: 805 }, (_, idx) => idx));

    const unsplittable = [
      { apply: () => {}, cost: 401 },
      { type: 'set', ref: 'col/doc', data: {}, cost: 401 }
    ];
    for (const operation of unsplittable) {
      const createBatch = vi.fn();
      await expect(commitChunkedOperations([operation], { createBatch }))
        .rejects.toThrow('exceeds the maximum of 400 and cannot be split');
      expect(createBatch).not.toHaveBeenCalled();
    }

    expect(() => chunkBatchOperations([{ ops: [batch => batch.set('doc/1'), null] }]))
      .toThrow('Batch operation group must contain only op functions');
  });

  it('commits chunks strictly sequentially and never exceeds 400 ops per Firestore batch', async () => {
    const events = [];
    const committedSizes = [];
    let inflightCommits = 0;

    const createBatch = () => {
      let ops = 0;
      return {
        set: () => { ops += 1; },
        commit: async () => {
          inflightCommits += 1;
          expect(inflightCommits).toBe(1);
          expect(ops).toBeLessThanOrEqual(400);
          events.push(`commit:start:${ops}`);
          await new Promise(r => setTimeout(r, 2));
          committedSizes.push(ops);
          events.push(`commit:done:${ops}`);
          inflightCommits -= 1;
        }
      };
    };

    const ops = Array.from({ length: 805 }, (_, i) => batch => batch.set(`row_${i}`));
    const result = await commitChunkedOperations(ops, { createBatch });

    expect(result).toEqual({ chunks: 3, totalOps: 805, committedOps: 805 });
    expect(committedSizes).toEqual([400, 400, 5]);
    expect(events).toEqual([
      'commit:start:400',
      'commit:done:400',
      'commit:start:400',
      'commit:done:400',
      'commit:start:5',
      'commit:done:5'
    ]);
  });

  it('attaches accurate batchMeta when a middle chunk fails and supports epoch abort between chunks', async () => {
    let chunkCall = 0;
    const createFailingBatch = () => {
      const myCall = chunkCall++;
      return {
        set: () => {},
        commit: async () => {
          if (myCall === 1) throw new Error('simulated chunk 2 failure');
        }
      };
    };

    const ops = Array.from({ length: 805 }, (_, i) => batch => batch.set(`item_${i}`));
    let caught = null;
    try {
      await commitChunkedOperations(ops, { createBatch: createFailingBatch });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeTruthy();
    expect(caught.message).toBe('simulated chunk 2 failure');
    expect(caught.batchMeta).toEqual({
      committedOps: 400,
      totalOps: 805,
      failedChunkIndex: 1,
      totalChunks: 3
    });

    // Abort mid-batch when session/account epoch changes
    let active = true;
    let commits = 0;
    const epochOps = Array.from({ length: 450 }, (_, i) => batch => batch.set(`ep_${i}`));
    await expect(
      commitChunkedOperations(epochOps, {
        createBatch: () => ({
          set: () => {},
          commit: async () => {
            commits += 1;
            active = false;
          }
        }),
        isCurrent: () => active
      })
    ).rejects.toThrow(SessionTransitionError);
    expect(commits).toBe(1);
    expect(isSessionTransitionError(new SessionTransitionError())).toBe(true);
  });

  it('generates deterministic, order-stable IDs and prevents duplicates on retry after partial failure', () => {
    const rowA = { date: '2026-11-10', category: ' อาหาร ', amount: 120.5, note: 'ก๋วยเตี๋ยว   ต้มยำ', createdAt: new Date('2026-11-10') };
    const rowB = { amount: 120.5, note: 'ก๋วยเตี๋ยว ต้มยำ', date: '2026-11-10', category: 'อาหาร', updatedAt: new Date('2026-11-11') };

    const id1 = buildDeterministicImportId({
      prefix: 'exs',
      sourceIdentity: 'csv',
      normalizedContent: canonicalImportValue(rowA, { omitKeys: ['createdAt', 'updatedAt'] }),
      occurrenceIndex: 1
    });
    const id2 = buildDeterministicImportId({
      prefix: 'exs',
      sourceIdentity: 'csv',
      normalizedContent: canonicalImportValue(rowB, { omitKeys: ['createdAt', 'updatedAt'] }),
      occurrenceIndex: 1
    });
    expect(id1).toBe(id2);
    expect(id1.startsWith('exs_')).toBe(true);

    // Duplicate identical rows in same file still get distinct occurrence IDs
    const assigned = assignDeterministicImportIds([rowA, rowB], { prefix: 'exs', sourceIdentity: 'csv' });
    expect(assigned[0].id).not.toBe(assigned[1].id);
    expect(assigned[0].occurrenceIndex).toBe(1);
    expect(assigned[1].occurrenceIndex).toBe(2);

    // Simulated retry: row 0 already persisted before chunk failure; row 1 collides differently; legacy doc matched
    const thirdRow = { date: '2026-11-12', category: 'เดินทาง', amount: 45, note: 'รถไฟฟ้า' };
    const fourthRow = { date: '2026-11-13', category: 'ของใช้', amount: 90, note: 'สบู่' };
    const plan = planSafeImportWrites([rowA, rowB, thirdRow, fourthRow], {
      prefix: 'exs',
      sourceIdentity: 'csv',
      existingDocs: [
        { id: assigned[0].id, ...rowA },
        { id: assigned[1].id, date: '2026-11-10', category: 'อื่นๆ', amount: 999, note: 'content mismatch' },
        { id: 'legacy-random-id', ...thirdRow }
      ],
      legacyMatcher: (rec, docs) => docs.find(d => d.id === 'legacy-random-id' && d.note === rec.note)
    });

    expect(plan.toSkipExisting).toHaveLength(1);
    expect(plan.collisions).toHaveLength(1);
    expect(plan.toSkipLegacy).toHaveLength(1);
    expect(plan.toWrite).toHaveLength(1);
    expect(plan.toWrite[0].record.note).toBe('สบู่');
  });

  it('has zero un-chunked direct writeBatch() calls remaining in non-test src/ files', () => {
    const srcDir = resolve(process.cwd(), 'src');
    const files = readdirSync(srcDir).filter(f => f.endsWith('.js') && !f.endsWith('.test.js'));
    const unchunkedBatchFiles = [];
    for (const file of files) {
      if (file === 'batch.js' || file === 'backup.js') continue;
      const content = readFileSync(resolve(srcDir, file), 'utf8');
      const lines = content.split(/\r?\n/);
      for (const line of lines) {
        if (/\bwriteBatch\s*\(/.test(line) && !/createBatch\s*:\s*/.test(line)) {
          unchunkedBatchFiles.push(`${file}:${line.trim()}`);
        }
      }
    }
    expect(unchunkedBatchFiles).toEqual([]);
  });

  it('executes declarative set, update, and delete operation descriptors cleanly', async () => {
    const calls = [];
    const createBatch = () => ({
      set: (ref, data, opts) => calls.push(['set', ref, data, opts]),
      update: (ref, data) => calls.push(['update', ref, data]),
      delete: ref => calls.push(['delete', ref]),
      commit: async () => {}
    });

    const res = await commitChunkedOperations(
      [
        { type: 'set', ref: 'col/1', data: { a: 1 } },
        { type: 'set', ref: 'col/2', data: { b: 2 }, options: { merge: true } },
        { type: 'update', ref: 'col/3', data: { c: 3 } },
        { type: 'delete', ref: 'col/4' }
      ],
      { createBatch }
    );

    expect(res).toEqual({ chunks: 1, totalOps: 4, committedOps: 4 });
    expect(calls).toEqual([
      ['set', 'col/1', { a: 1 }, undefined],
      ['set', 'col/2', { b: 2 }, { merge: true }],
      ['update', 'col/3', { c: 3 }],
      ['delete', 'col/4']
    ]);
  });
});
