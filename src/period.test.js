import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  addDocMock: vi.fn(),
  updateDocMock: vi.fn(),
  deleteDocMock: vi.fn(),
  toastMock: vi.fn(),
  confirmDialogMock: vi.fn(),
  previewBlocked: false
}));

vi.mock('firebase/firestore', () => ({
  doc: () => ({ id: 'synthetic-period-id' })
}));

vi.mock('./repositories/recordRepository.js', () => ({
  createRecordRepository: () => ({
    create: (...args) => mocks.addDocMock(...args),
    update: (...args) => mocks.updateDocMock(...args),
    delete: (...args) => mocks.deleteDocMock(...args)
  })
}));
vi.mock('./repositories/firestoreRecordStore.js', () => ({ firestoreRecordStore: {} }));

vi.mock('./firestore.js', () => ({
  userCol: vi.fn((uid, col) => ({ kind: 'col', uid, col })),
  userDoc: vi.fn((uid, col, id) => ({ kind: 'doc', uid, col, id }))
}));

vi.mock('./preview.js', () => ({
  guardPreviewWrite: vi.fn(() => mocks.previewBlocked)
}));

vi.mock('./ui.js', () => ({
  bindSwipeRows: vi.fn()
}));

vi.mock('./util.js', async () => {
  const actual = await vi.importActual('./util.js');
  return {
    ...actual,
    toast: (...args) => mocks.toastMock(...args),
    confirmDialog: (...args) => mocks.confirmDialogMock(...args)
  };
});

class FakeElement {
  constructor(tagName = 'div', id = '') {
    this.tagName = tagName.toUpperCase();
    this.id = id;
    this.value = '';
    this.disabled = false;
    this.dataset = {};
    this.innerHTML = '';
    this.textContent = '';
    this.listeners = new Map();
    this.isConnected = true;
    const classes = new Set();
    this.classList = {
      add: (...list) => list.forEach(c => classes.add(c)),
      remove: (...list) => list.forEach(c => classes.delete(c)),
      toggle: (c, force) => {
        if (force === true) classes.add(c);
        else if (force === false) classes.delete(c);
        else if (classes.has(c)) classes.delete(c);
        else classes.add(c);
      },
      contains: c => classes.has(c)
    };
  }

  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }

  setAttribute() {}
  removeAttribute() {}

  async click(extraEvent = {}) {
    for (const fn of this.listeners.get('click') || []) {
      await fn({ target: this, currentTarget: this, ...extraEvent });
    }
  }
}

function buildPeriodHost() {
  const nodes = new Map();
  const reg = (sel, el) => { nodes.set(sel, el); return el; };
  const host = new FakeElement('div', 'page-period');
  const saveBtn = reg('#p-save', new FakeElement('button', 'p-save'));
  const startEl = reg('#p-start', new FakeElement('input', 'p-start'));
  const endEl = reg('#p-end', new FakeElement('input', 'p-end'));
  const flowEl = reg('#p-flow', new FakeElement('select', 'p-flow'));
  const noteEl = reg('#p-note', new FakeElement('input', 'p-note'));
  reg('#c-prev', new FakeElement('button', 'c-prev'));
  reg('#c-next', new FakeElement('button', 'c-next'));
  reg('#c-title', new FakeElement('h3', 'c-title'));
  reg('#c-grid', new FakeElement('div', 'c-grid'));
  reg('#c-selected-bar', new FakeElement('div', 'c-selected-bar'));
  reg('#c-tap-hint', new FakeElement('p', 'c-tap-hint'));
  reg('#p-body', new FakeElement('tbody', 'p-body'));
  reg('#p-mobile-list', new FakeElement('div', 'p-mobile-list'));
  reg('#p-swipe-hint', new FakeElement('p', 'p-swipe-hint'));
  reg('#p-stats', new FakeElement('div', 'p-stats'));
  const histWrap = reg('#p-history-wrap', new FakeElement('div', 'p-history-wrap'));
  reg('#p-panel-main', new FakeElement('div', 'p-panel-main'));
  reg('#p-panel-stats', new FakeElement('div', 'p-panel-stats'));

  host.querySelector = sel => nodes.get(sel) || null;
  host.querySelectorAll = () => [];
  return { host, saveBtn, startEl, endEl, flowEl, noteEl, histWrap };
}

async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
}

describe('Period save, retry, duplicate-submit, and account isolation (F-02)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.previewBlocked = false;
    mocks.confirmDialogMock.mockResolvedValue(true);
    globalThis.window = globalThis.window || { addEventListener: () => {}, dispatchEvent: () => {} };
    globalThis.document = globalThis.document || { getElementById: () => null };
  });

  it('retains form inputs and shows error toast when persistence fails, then clears and toasts only after retry succeeds', async () => {
    const { state, bumpAuthEpoch } = await import('./state.js');
    const { mountPeriod } = await import('./period.js');

    state.uid = 'user-period-1';
    state.period = [];
    bumpAuthEpoch();

    const { host, saveBtn, startEl, endEl, flowEl, noteEl } = buildPeriodHost();
    mountPeriod(host);

    startEl.value = '2026-12-01';
    endEl.value = '2026-12-05';
    flowEl.value = 'ปานกลาง';
    noteEl.value = 'บันทึกทดสอบไม่ล้างก่อนสำเร็จ';

    mocks.addDocMock.mockRejectedValueOnce(new Error('network offline'));
    await saveBtn.click();

    expect(mocks.addDocMock).toHaveBeenCalledTimes(1);
    expect(mocks.toastMock).toHaveBeenCalledWith('บันทึกไม่สำเร็จ: network offline', 'err');
    expect(mocks.toastMock).not.toHaveBeenCalledWith('บันทึกรอบเดือนแล้ว');
    expect(startEl.value).toBe('2026-12-01');
    expect(endEl.value).toBe('2026-12-05');
    expect(flowEl.value).toBe('ปานกลาง');
    expect(noteEl.value).toBe('บันทึกทดสอบไม่ล้างก่อนสำเร็จ');
    expect(saveBtn.disabled).toBe(false);

    mocks.addDocMock.mockResolvedValueOnce({ id: 'p-new-1' });
    await saveBtn.click();

    expect(mocks.addDocMock).toHaveBeenCalledTimes(2);
    expect(mocks.toastMock).toHaveBeenCalledWith('บันทึกรอบเดือนแล้ว');
    expect(endEl.value).toBe('');
    expect(flowEl.value).toBe('');
    expect(noteEl.value).toBe('');
    expect(saveBtn.disabled).toBe(false);
  });

  it('blocks duplicate submission while save is in flight and suppresses stale toast on account transition', async () => {
    const { state, bumpAuthEpoch } = await import('./state.js');
    const { mountPeriod } = await import('./period.js');

    state.uid = 'user-A';
    state.period = [];
    bumpAuthEpoch();

    const { host, saveBtn, startEl, endEl, flowEl, noteEl } = buildPeriodHost();
    mountPeriod(host);

    startEl.value = '2026-12-02';
    endEl.value = '2026-12-04';
    flowEl.value = 'น้อย';
    noteEl.value = 'in-flight guard';

    let resolveWrite;
    mocks.addDocMock.mockImplementationOnce(() => new Promise(res => { resolveWrite = res; }));

    const firstAttempt = saveBtn.click();
    await flushMicrotasks();
    expect(saveBtn.disabled).toBe(true);

    const duplicateAttempt = saveBtn.click();
    await flushMicrotasks();
    expect(mocks.addDocMock).toHaveBeenCalledTimes(1);

    // Switch account before the pending write resolves
    state.uid = 'user-B';
    bumpAuthEpoch();
    resolveWrite({ id: 'p-a' });
    await firstAttempt;
    await duplicateAttempt;

    expect(mocks.toastMock).not.toHaveBeenCalledWith('บันทึกรอบเดือนแล้ว');
    expect(saveBtn.disabled).toBe(false);
  });

  it('awaits [data-end] update and reports failure without false success', async () => {
    const { state, bumpAuthEpoch } = await import('./state.js');
    const { mountPeriod } = await import('./period.js');

    state.uid = 'user-period-2';
    state.period = [{ id: 'rec-1', start: '2026-12-01', end: null, flow: 'ปานกลาง', note: '' }];
    bumpAuthEpoch();

    const { host, histWrap } = buildPeriodHost();
    mountPeriod(host);

    const endBtn = new FakeElement('button');
    endBtn.dataset.end = 'rec-1';
    endBtn.closest = sel => (sel === '[data-end]' ? endBtn : null);

    mocks.updateDocMock.mockRejectedValueOnce(new Error('permission denied'));
    for (const fn of histWrap.listeners.get('click') || []) {
      await fn({ target: endBtn });
    }
    expect(mocks.updateDocMock).toHaveBeenCalledTimes(1);
    expect(mocks.toastMock).toHaveBeenCalledWith('permission denied', 'err');
    expect(mocks.toastMock).not.toHaveBeenCalledWith('อัปเดตวันสิ้นสุดแล้ว');
    expect(endBtn.disabled).toBe(false);
  });
});
