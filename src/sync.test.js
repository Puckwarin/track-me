import { beforeEach, describe, expect, it, vi } from 'vitest';

const listeners = new Map();
const unsubMocks = [];

vi.mock('firebase/firestore', () => ({
  onSnapshot: vi.fn((q, _opts, onNext, onError) => {
    const unsub = vi.fn();
    unsubMocks.push(unsub);
    listeners.set(q, { onNext, onError, unsub });
    return unsub;
  })
}));

vi.mock('./runtimeErrorMonitor.js', () => ({
  reportRuntimeError: vi.fn()
}));

function installDomAndStorageMocks({ online = true } = {}) {
  const store = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: k => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k),
      clear: () => store.clear()
    }
  });
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { onLine: online }
  });
  const nodes = {
    '#sync-dot': { className: '' },
    '#sync-text': { textContent: '' },
    '#sum-sync': { textContent: '' }
  };
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      querySelector: sel => nodes[sel] || null
    }
  });
  return { store, nodes };
}

describe('sync watch, snapshot metadata, and offline status indicator', () => {
  beforeEach(() => {
    vi.resetModules();
    listeners.clear();
    unsubMocks.length = 0;
  });

  it('replaces existing listener on same key, maps docs, and updates lastSync only on confirmed server snapshots', async () => {
    const { store, nodes } = installDomAndStorageMocks({ online: true });
    const { watch, stopAll, syncState } = await import('./sync.js');

    const cb = vi.fn();
    const q1 = { name: 'food-day-1' };
    const q2 = { name: 'food-day-2' };

    watch('food', q1, cb);
    await vi.waitFor(() => expect(unsubMocks).toHaveLength(1));

    // Cache-only or pending snapshots must not mark lastSync as server-synced
    listeners.get(q1).onNext({
      metadata: { fromCache: false, hasPendingWrites: true },
      docs: [{ id: 'd1', data: () => ({ name: 'ข้าวต้ม' }) }]
    });
    expect(cb).toHaveBeenCalledWith([{ id: 'd1', name: 'ข้าวต้ม' }]);
    expect(syncState.pending.food).toBe(true);
    expect(syncState.lastSync).toBe(0);
    expect(nodes['#sync-text'].textContent).toBe('กำลังซิงค์...');

    // Replacing query on same key must unsubscribe the old listener first
    watch('food', q2, cb);
    await vi.waitFor(() => expect(unsubMocks).toHaveLength(2));
    expect(unsubMocks[0]).toHaveBeenCalledTimes(1);

    // Server-confirmed snapshot (!fromCache && !hasPendingWrites) updates lastSync & storage
    listeners.get(q2).onNext({
      metadata: { fromCache: false, hasPendingWrites: false },
      docs: []
    });
    expect(syncState.pending.food).toBe(false);
    expect(syncState.lastSync).toBeGreaterThan(0);
    expect(Number(store.get('last_sync'))).toBe(syncState.lastSync);
    expect(nodes['#sync-text'].textContent).toBe('ซิงค์แล้ว');

    stopAll();
    expect(unsubMocks[1]).toHaveBeenCalledTimes(1);
    expect(syncState.pending).toEqual({});
  });

  it('records and reports sync errors cleanly and renders offline/pending status text', async () => {
    const { nodes } = installDomAndStorageMocks({ online: false });
    const { reportRuntimeError } = await import('./runtimeErrorMonitor.js');
    const { watch, syncState, syncLineText, renderSyncStatus } = await import('./sync.js');

    syncState.lastSync = 0;
    syncState.pending = { expense_records: true };
    syncState.error = null;
    renderSyncStatus();

    expect(nodes['#sync-text'].textContent).toBe('ออฟไลน์ · รอซิงค์');
    expect(syncLineText()).toContain('ยังไม่เคยซิงค์กับเซิร์ฟเวอร์');
    expect(syncLineText()).toContain('ออฟไลน์ (แสดงข้อมูลที่จำไว้ในเครื่อง)');
    expect(syncLineText()).toContain('มีข้อมูลที่ยังรอซิงค์');
    expect(nodes['#sum-sync'].textContent).toContain('🔄 ');

    const q = { name: 'err-query' };
    watch('body', q, () => {});
    await vi.waitFor(() => expect(listeners.has(q)).toBe(true));
    const err = Object.assign(new Error('denied'), { code: 'permission-denied' });
    listeners.get(q).onError(err);

    expect(reportRuntimeError).toHaveBeenCalledWith(err, { category: 'firebase', source: 'sync' });
    expect(syncState.error).toBe('permission-denied');
    expect(nodes['#sync-text'].textContent).toBe('เชื่อมต่อไม่ได้ (permission-denied)');
    expect(nodes['#sync-dot'].className).toContain('bg-rose-400');
  });


  it('ignores a queued Firestore snapshot after the authenticated account changes', async () => {
    installDomAndStorageMocks({ online: true });
    const { state, bumpAuthEpoch } = await import('./state.js');
    state.uid = 'user-A';
    bumpAuthEpoch();
    const { watch, syncState } = await import('./sync.js');
    const cb = vi.fn();
    const q = { name: 'account-A-query' };

    watch('food', q, cb);
    await vi.waitFor(() => expect(listeners.has(q)).toBe(true));

    state.uid = 'user-B';
    bumpAuthEpoch();
    listeners.get(q).onNext({
      metadata: { fromCache: false, hasPendingWrites: false },
      docs: [{ id: 'private-A', data: () => ({ name: 'Account A data' }) }]
    });

    expect(cb).not.toHaveBeenCalled();
    expect(unsubMocks[0]).toHaveBeenCalledTimes(1);
    expect(syncState.pending.food).toBeUndefined();

    // Delayed error from Account A listener must not pollute Account B syncState.error or runtime error monitor
    const { reportRuntimeError } = await import('./runtimeErrorMonitor.js');
    reportRuntimeError.mockClear();
    listeners.get(q).onError(Object.assign(new Error('stale denied'), { code: 'permission-denied' }));
    expect(syncState.error).toBeNull();
    expect(reportRuntimeError).not.toHaveBeenCalled();

    // Active error is cleared cleanly when stopAll runs on logout/switch
    const { stopAll } = await import('./sync.js');
    syncState.error = 'unavailable';
    stopAll();
    expect(syncState.error).toBeNull();
  });

  it('logs successful/pending-flushed/failed sync attempts to localStorage, builds diagnostic reports, and clears cleanly', async () => {
    const { store } = installDomAndStorageMocks({ online: true });
    const {
      watch,
      getSyncLogs,
      clearSyncLogs,
      getSyncDiagnostics,
      formatSyncLogsReport
    } = await import('./sync.js');

    const q = { name: 'expense-q' };
    watch('expense_records', q, () => {});
    await vi.waitFor(() => expect(listeners.has(q)).toBe(true));

    // Pending local write followed by server confirmation logs a pending-flushed success entry
    listeners.get(q).onNext({
      metadata: { fromCache: false, hasPendingWrites: true },
      docs: [{ id: 'e1', data: () => ({ amount: 300 }) }]
    });
    expect(getSyncLogs()).toHaveLength(0);

    listeners.get(q).onNext({
      metadata: { fromCache: false, hasPendingWrites: false },
      docs: [{ id: 'e1', data: () => ({ amount: 300 }) }]
    });
    let logs = getSyncLogs();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      status: 'success',
      key: 'expense_records',
      label: 'รายรับ-รายจ่าย',
      code: 'pending-flushed',
      count: 1
    });

    // Sync failure records sanitized code & Thai diagnostic guidance, and dedupes immediate identical error
    const err = Object.assign(new Error('service unavailable'), { code: 'unavailable' });
    listeners.get(q).onError(err);
    listeners.get(q).onError(err);
    logs = getSyncLogs();
    expect(logs).toHaveLength(2);
    expect(logs[0]).toMatchObject({
      status: 'error',
      key: 'expense_records',
      code: 'unavailable'
    });
    expect(logs[0].detail).toContain('ติดต่อเซิร์ฟเวอร์ไม่ได้ชั่วคราว');
    expect(JSON.parse(store.get('trackme_sync_logs'))).toHaveLength(2);

    const diag = getSyncDiagnostics();
    expect(diag.activeListeners).toBe(1);
    expect(diag.error).toBe('unavailable');

    const report = formatSyncLogsReport(logs, diag);
    expect(report).toContain('Track Me Sync Diagnostic Report');
    expect(report).toContain('[ERROR] รายรับ-รายจ่าย (unavailable)');
    expect(report).toContain('[SUCCESS] รายรับ-รายจ่าย (pending-flushed)');

    clearSyncLogs();
    expect(getSyncLogs()).toEqual([]);
    expect(store.get('trackme_sync_logs')).toBeUndefined();
  });

  it('wires #st-sync-log-card with filters, copy, and clear controls inside Settings', async () => {
    const { readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const settingsSrc = readFileSync(resolve(process.cwd(), 'src/settings.js'), 'utf8');
    expect(settingsSrc).toContain('id="st-sync-log-card"');
    expect(settingsSrc).toContain('data-st-collapse="sync-log"');
    expect(settingsSrc).toContain('data-sync-filter="all"');
    expect(settingsSrc).toContain('data-sync-filter="success"');
    expect(settingsSrc).toContain('data-sync-filter="error"');
    expect(settingsSrc).toContain('id="st-sync-copy"');
    expect(settingsSrc).toContain('id="st-sync-clear"');
  });

  it('keeps active errors per key so an unrelated snapshot does not mask permission-denied', async () => {
    installDomAndStorageMocks({ online: true });
    const { watch, stopAll, syncState } = await import('./sync.js');
    const qFood = { name: 'food' };
    const qExp = { name: 'expense_records' };
    watch('food', qFood, () => {});
    watch('expense_records', qExp, () => {});
    await new Promise(resolve => setTimeout(resolve, 0));

    listeners.get(qExp).onError({ code: 'permission-denied' });
    expect(syncState.error).toBe('permission-denied');

    // Unrelated cached snapshot on another key must NOT hide expense_records error
    listeners.get(qFood).onNext({
      docs: [],
      metadata: { fromCache: true, hasPendingWrites: false }
    });
    expect(syncState.error).toBe('permission-denied');

    // Only when the failing key itself recovers should its error clear
    listeners.get(qExp).onNext({
      docs: [],
      metadata: { fromCache: false, hasPendingWrites: false }
    });
    expect(syncState.error).toBeNull();
    stopAll();
  });

  it('clears only transient network errors on reconnect and updates pending metadata even if callback throws', async () => {
    installDomAndStorageMocks({ online: true });
    const winTarget = new EventTarget();
    vi.stubGlobal('window', {
      addEventListener: winTarget.addEventListener.bind(winTarget),
      removeEventListener: winTarget.removeEventListener.bind(winTarget),
      dispatchEvent: winTarget.dispatchEvent.bind(winTarget)
    });
    const { watch, stopAll, syncState } = await import('./sync.js');
    const qExp = { name: 'expense_records' };
    const qFood = { name: 'food' };
    watch('expense_records', qExp, () => {});
    watch('food', qFood, () => { throw new Error('ui-boom'); });
    await new Promise(resolve => setTimeout(resolve, 0));

    // permission-denied must survive online event
    listeners.get(qExp).onError({ code: 'permission-denied' });
    listeners.get(qFood).onError({ code: 'unavailable' });
    winTarget.dispatchEvent(new Event('online'));
    expect(syncState.error).toBe('permission-denied');

    // Even if callback throws, reportSnapshot still runs in finally and updates pending state
    expect(() => listeners.get(qFood).onNext({
      docs: [],
      metadata: { fromCache: false, hasPendingWrites: true }
    })).toThrow('ui-boom');
    expect(syncState.pending.food).toBe(true);
    expect(syncState.error).toBe('permission-denied');
    stopAll();
    vi.unstubAllGlobals();
  });
});
