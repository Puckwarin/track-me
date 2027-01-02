import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createMock: vi.fn(),
  updateMock: vi.fn(),
  replaceMock: vi.fn(),
  upsertMock: vi.fn(),
  deleteMock: vi.fn(),
  toastMock: vi.fn(),
  confirmDialogMock: vi.fn(),
  openModalMock: vi.fn(),
  modalCloseMock: vi.fn(),
  previewBlocked: false,
  lastModalHtml: '',
  lastModalBox: null
}));

vi.mock('firebase/firestore', () => ({
  doc: () => ({ id: 'new-generated-id' })
}));

vi.mock('./repositories/recordRepository.js', () => ({
  createRecordRepository: () => ({
    create: (...args) => mocks.createMock(...args),
    update: (...args) => mocks.updateMock(...args),
    replace: (...args) => mocks.replaceMock(...args),
    upsert: (...args) => mocks.upsertMock(...args),
    delete: (...args) => mocks.deleteMock(...args)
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
  bindSwipeRows: vi.fn(),
  bindChartInspector: vi.fn(),
  detailsToggleHtml: vi.fn(() => '')
}));

vi.mock('./util.js', async () => {
  const actual = await vi.importActual('./util.js');
  return {
    ...actual,
    toast: (...args) => mocks.toastMock(...args),
    confirmDialog: (...args) => mocks.confirmDialogMock(...args),
    openModal: (...args) => mocks.openModalMock(...args)
  };
});

const readSrc = p => readFileSync(resolve(process.cwd(), p), 'utf8');

class FakeClassList {
  constructor(initial = []) {
    this.set = new Set(initial);
  }
  add(...names) { names.forEach(n => this.set.add(n)); }
  remove(...names) { names.forEach(n => this.set.delete(n)); }
  toggle(name, force) {
    if (force === true) this.set.add(name);
    else if (force === false) this.set.delete(name);
    else if (this.set.has(name)) this.set.delete(name);
    else this.set.add(name);
  }
  contains(name) { return this.set.has(name); }
}

class FakeEl {
  constructor(tag = 'div', id = '') {
    this.tagName = tag.toUpperCase();
    this.id = id;
    this.value = '';
    this.min = '';
    this.max = '';
    this.disabled = false;
    this.dataset = {};
    this.innerHTML = '';
    this.textContent = '';
    this.isConnected = true;
    this.listeners = new Map();
    this.classList = new FakeClassList();
    this.childrenBySel = new Map();
  }
  register(sel, el) {
    this.childrenBySel.set(sel, el);
    return el;
  }
  querySelector(sel) {
    return this.childrenBySel.get(sel) || null;
  }
  querySelectorAll() {
    return [];
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  setAttribute() {}
  removeAttribute() {}
  scrollIntoView() {}
  async dispatch(type, ev = {}) {
    for (const fn of this.listeners.get(type) || []) {
      await fn({ target: this, currentTarget: this, ...ev });
    }
  }
}

function makeModalBox(ids = []) {
  const box = new FakeEl('div', 'modal-box');
  for (const id of ids) {
    box.register(`#${id}`, new FakeEl(id.includes('flow') ? 'select' : 'input', id));
  }
  box.register('[data-close]', new FakeEl('button', 'close-btn'));
  return box;
}

describe('V1.1 Batch 1 — WP1.1: Mobile input font-size & viewport stability', () => {
  it('keeps pinch-zoom enabled in index.html', () => {
    const html = readSrc('index.html');
    const viewport = html.match(/<meta\s+name="viewport"[^>]*>/i)?.[0] || '';
    expect(viewport).toContain('width=device-width');
    expect(viewport).toContain('initial-scale=1');
    expect(viewport).not.toMatch(/maximum-scale\s*=\s*1/i);
    expect(viewport).not.toMatch(/user-scalable\s*=\s*no/i);
  });

  it('uses central WP7 typography tokens (--text-control / --text-control-mobile) and >=44px mobile touch targets', () => {
    const css = readSrc('src/style.css');
    const mobileIdx = css.indexOf('@media (max-width: 767px), (hover: none) and (pointer: coarse)');
    expect(mobileIdx).toBeGreaterThan(-1);
    const mobileSection = css.slice(mobileIdx, css.indexOf('input::-webkit-date-and-time-value', mobileIdx));

    expect(mobileSection).toContain('font-size: var(--text-control-mobile, 0.875rem);');
    expect(mobileSection).toContain('min-height: var(--control-height-mobile, 2.75rem);');
    for (const sel of ['.input', '.tm-input', '.tm-select', '.db-month-select', '.ov-sub-select', '.wa-rest-select', '.tx-search-input', '.ai-chat-textarea', 'select', 'textarea', '[contenteditable="true"]']) {
      expect(mobileSection).toContain(sel);
    }

    const desktopIdx = css.indexOf('@media (min-width: 768px)', mobileIdx - 1200);
    const desktopSection = css.slice(desktopIdx, mobileIdx);
    expect(desktopSection).toContain('font-size: var(--text-control, 0.8125rem);');
    expect(desktopSection).toContain('height: var(--control-height-desktop, 2.5rem);');

    const tokens = readSrc('src/design-tokens.css');
    expect(tokens).toContain('--text-control: 0.8125rem;');
    expect(tokens).toContain('--text-control-mobile: 0.875rem;');
    const tokensMobileIdx = tokens.indexOf('@media (max-width: 767px), (hover: none) and (pointer: coarse)');
    const tokensMobile = tokens.slice(tokensMobileIdx);
    expect(tokensMobile).toContain('font-size: var(--text-control-mobile, 0.875rem);');
    expect(tokensMobile).toContain('min-height: var(--control-height-mobile, 2.75rem);');
  });
});

describe('V1.1 Batch 1 — WP1.2: Historical body measurement editing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.previewBlocked = false;
    mocks.lastModalHtml = '';
    mocks.lastModalBox = null;
    globalThis.window = globalThis.window || { addEventListener: vi.fn(), dispatchEvent: vi.fn() };
    if (!globalThis.window.addEventListener) globalThis.window.addEventListener = vi.fn();
    if (!globalThis.window.dispatchEvent) globalThis.window.dispatchEvent = vi.fn();
    if (!globalThis.CustomEvent) {
      globalThis.CustomEvent = class { constructor(type, opts = {}) { this.type = type; this.detail = opts.detail; } };
    }
    mocks.openModalMock.mockImplementation(html => {
      mocks.lastModalHtml = html;
      const box = makeModalBox(['bm-date', 'bm-weight', 'bm-bust', 'bm-waist', 'bm-hip', 'bm-arm', 'bm-thigh', 'bm-note', 'bm-error', 'bm-save']);
      const getVal = id => html.match(new RegExp(`id="${id}"[^>]*value="([^"]*)"`))?.[1] ?? '';
      for (const id of ['bm-date', 'bm-weight', 'bm-bust', 'bm-waist', 'bm-hip', 'bm-arm', 'bm-thigh', 'bm-note']) {
        box.querySelector(`#${id}`).value = getVal(id);
      }
      mocks.lastModalBox = box;
      return { box, close: mocks.modalCloseMock, isSessionCurrent: () => true };
    });
  });

  it('validates body measurements and builds update patch without clobbering createdAt or sleep/steps', async () => {
    const { validateBodyMeasurementInput, buildBodyMeasurementUpdatePatch } = await import('./body.js');

    expect(validateBodyMeasurementInput({ date: '2026-02-30', rec: { weight: 52 } }).valid).toBe(false);
    expect(validateBodyMeasurementInput({ date: '2026-12-10', rec: { weight: null } }).valid).toBe(false);
    expect(validateBodyMeasurementInput({ date: '2026-12-10', rec: { weight: 0 } }).valid).toBe(false);
    expect(validateBodyMeasurementInput({ date: '2026-12-10', rec: { waist: 450 } }).valid).toBe(false);
    expect(validateBodyMeasurementInput({ date: '2026-12-10', rec: { weight: null }, allowEmptyMeasurements: true }).valid).toBe(true);

    const ok = validateBodyMeasurementInput({ date: '2026-12-10', rec: { weight: 51.2, waist: 66 }, note: '  เช้าหลังตื่น  ' });
    expect(ok.valid).toBe(true);
    expect(ok.note).toBe('เช้าหลังตื่น');

    const now = new Date('2026-12-20T00:00:00.000Z');
    const patch = buildBodyMeasurementUpdatePatch({ date: ok.date, rec: ok.rec, note: ok.note, now });
    expect(patch).toMatchObject({ date: '2026-12-10', weight: 51.2, waist: 66, bust: null, hip: null, arm: null, thigh: null, note: 'เช้าหลังตื่น', updatedAt: now });
    expect(patch).not.toHaveProperty('createdAt');
    expect(patch).not.toHaveProperty('sleepHours');
    expect(patch).not.toHaveProperty('steps');
    expect(patch).not.toHaveProperty('id');
  });

  it('edits a historical merged body record via same ID, supports validation & cancel, and never duplicates', async () => {
    const { state } = await import('./state.js');
    const { mountBody } = await import('./body.js');

    state.uid = 'user-1';
    state.body = [
      {
        id: 'zepp_2026-12-01',
        date: '2026-12-01',
        weight: 54.5,
        waist: 68,
        sleepHours: 7.5,
        steps: 8500,
        note: 'บันทึกเดิม',
        createdAt: '2026-12-01T01:00:00.000Z'
      }
    ];

    const host = new FakeEl('div', 'page-body');
    const ids = [
      'b-snapshot', 'b-date', 'b-weight', 'b-bust', 'b-waist', 'b-hip', 'b-arm', 'b-thigh', 'b-note', 'b-save',
      'b-body', 'b-mobile-list', 'b-swipe-hint', 'b-history-wrap', 'b-chart-tabs', 'b-chart-meta', 'b-chart',
      'bz-date', 'bz-csv', 'bz-inline-form', 'bz-save', 'bz-list', 'bz-swipe-hint', 'bz-chart-tabs', 'bz-chart-meta', 'bz-chart'
    ];
    for (const id of ids) host.register(`#${id}`, new FakeEl('div', id));

    mountBody(host);

    const desktopHtml = host.querySelector('#b-body').innerHTML;
    const mobileHtml = host.querySelector('#b-mobile-list').innerHTML;
    expect(desktopHtml).toContain('data-b-edit="zepp_2026-12-01"');
    expect(mobileHtml).toContain('data-b-edit="zepp_2026-12-01"');
    expect(mobileHtml).not.toContain('tm-swipe-actions--single');

    // Missing ID guard
    await host.querySelector('#b-history-wrap').dispatch('click', {
      target: { closest: sel => (sel === '[data-b-edit]' ? { dataset: { bEdit: 'missing-id' } } : null) }
    });
    expect(mocks.openModalMock).not.toHaveBeenCalled();
    expect(mocks.toastMock).toHaveBeenCalledWith('ไม่พบบันทึกที่ต้องการแก้ไข', 'err');

    // Open modal with pre-filled values + merged sleep/steps hint
    await host.querySelector('#b-history-wrap').dispatch('click', {
      target: { closest: sel => (sel === '[data-b-edit]' ? { dataset: { bEdit: 'zepp_2026-12-01' } } : null) }
    });
    expect(mocks.openModalMock).toHaveBeenCalledTimes(1);
    expect(mocks.lastModalHtml).toContain('ข้อมูลการนอนหรือก้าวเดินอยู่ด้วย');
    expect(mocks.lastModalBox.querySelector('#bm-date').value).toBe('2026-12-01');
    expect(mocks.lastModalBox.querySelector('#bm-weight').value).toBe('54.5');
    expect(mocks.lastModalBox.querySelector('#bm-waist').value).toBe('68');
    expect(mocks.lastModalBox.querySelector('#bm-note').value).toBe('บันทึกเดิม');

    // Invalid weight rejected without update
    mocks.lastModalBox.querySelector('#bm-weight').value = '-2';
    await mocks.lastModalBox.querySelector('#bm-save').dispatch('click');
    expect(mocks.updateMock).not.toHaveBeenCalled();
    expect(mocks.modalCloseMock).not.toHaveBeenCalled();

    // Valid edit saves using update on the exact same ID (never create)
    mocks.updateMock.mockResolvedValueOnce({ id: 'zepp_2026-12-01' });
    mocks.lastModalBox.querySelector('#bm-weight').value = '53.8';
    mocks.lastModalBox.querySelector('#bm-waist').value = '67';
    mocks.lastModalBox.querySelector('#bm-note').value = 'แก้ไขแล้ว';
    await mocks.lastModalBox.querySelector('#bm-save').dispatch('click');

    expect(mocks.createMock).not.toHaveBeenCalled();
    expect(mocks.updateMock).toHaveBeenCalledTimes(1);
    expect(mocks.updateMock).toHaveBeenCalledWith(
      'user-1',
      'body_records',
      'zepp_2026-12-01',
      expect.objectContaining({ date: '2026-12-01', weight: 53.8, waist: 67, note: 'แก้ไขแล้ว' })
    );
    const patchArg = mocks.updateMock.mock.calls[0][3];
    expect(patchArg).not.toHaveProperty('sleepHours');
    expect(patchArg).not.toHaveProperty('steps');
    expect(patchArg).not.toHaveProperty('createdAt');
    expect(mocks.modalCloseMock).toHaveBeenCalledTimes(1);
  });
});

describe('V1.1 Batch 1 — WP1.3: Historical period editing & overlap validation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.previewBlocked = false;
    mocks.lastModalHtml = '';
    mocks.lastModalBox = null;
    globalThis.document = globalThis.document || { getElementById: () => null };
    globalThis.window = globalThis.window || { addEventListener: vi.fn(), dispatchEvent: vi.fn() };
    if (!globalThis.window.addEventListener) globalThis.window.addEventListener = vi.fn();
    if (!globalThis.window.dispatchEvent) globalThis.window.dispatchEvent = vi.fn();
    if (!globalThis.CustomEvent) {
      globalThis.CustomEvent = class { constructor(type, opts = {}) { this.type = type; this.detail = opts.detail; } };
    }
    mocks.openModalMock.mockImplementation(html => {
      mocks.lastModalHtml = html;
      const box = makeModalBox(['pm-start', 'pm-end', 'pm-flow', 'pm-note', 'pm-duration-preview', 'pm-clear-end', 'pm-error', 'pm-save']);
      const getVal = id => html.match(new RegExp(`id="${id}"[^>]*value="([^"]*)"`))?.[1] ?? '';
      box.querySelector('#pm-start').value = getVal('pm-start');
      box.querySelector('#pm-end').value = getVal('pm-end');
      box.querySelector('#pm-note').value = getVal('pm-note');
      const selectedFlow = html.match(/<option value="([^"]*)" selected>/)?.[1] ?? '';
      box.querySelector('#pm-flow').value = selectedFlow;
      mocks.lastModalBox = box;
      return { box, close: mocks.modalCloseMock, isSessionCurrent: () => true };
    });
  });

  it('detects overlaps & duplicate starts accurately while excluding self ID', async () => {
    const { checkPeriodOverlap, buildPeriodUpdatePatch } = await import('./period.js');
    const records = [
      { id: 'p1', start: '2026-10-01', end: '2026-10-07', flow: 'ปานกลาง' },
      { id: 'p2', start: '2026-10-29', end: '2026-11-02', flow: 'น้อย' },
      { id: 'p3', start: '2026-11-26', end: null, flow: 'มาก' }
    ];

    expect(checkPeriodOverlap(records, { start: '2026-10-01', end: '2026-10-05' }, 'p1').overlap).toBe(false);
    expect(checkPeriodOverlap(records, { start: '2026-10-01', end: '2026-10-10' }, 'p1').overlap).toBe(false);
    expect(checkPeriodOverlap(records, { start: '2026-10-29', end: '2026-11-01' }, 'p1')).toMatchObject({ overlap: true, type: 'duplicate_start' });
    expect(checkPeriodOverlap(records, { start: '2026-10-25', end: '2026-10-30' }, 'p1')).toMatchObject({ overlap: true, type: 'overlap' });
    expect(checkPeriodOverlap(records, { start: '2026-11-20', end: '2026-11-26' }, 'p2')).toMatchObject({ overlap: true, type: 'overlap' });
    expect(checkPeriodOverlap(records, { start: '2026-11-26', end: '2026-12-01' }, 'p3').overlap).toBe(false);

    const patch = buildPeriodUpdatePatch({ start: '2026-11-26', end: null, flow: 'มาก', note: 'test' }, new Date('2026-12-01T00:00:00Z'));
    expect(patch).toMatchObject({ start: '2026-11-26', end: null, flow: 'มาก', note: 'test' });
    expect(patch).not.toHaveProperty('createdAt');
    expect(patch).not.toHaveProperty('id');
  });

  it('edits missing end date, duration, rejects overlap/invalid order, preserves Record ID, and recalculates stats', async () => {
    const { state } = await import('./state.js');
    const { mountPeriod, periodStats } = await import('./period.js');

    state.uid = 'user-1';
    state.symptoms = [];
    state.period = [
      { id: 'p1', start: '2026-10-01', end: '2026-10-07', flow: 'ปานกลาง', note: 'รอบแรก', createdAt: '2026-10-01T00:00:00Z' },
      { id: 'p2', start: '2026-10-29', end: null, flow: 'medium', note: 'ยังไม่ระบุวันหมด', createdAt: '2026-10-29T00:00:00Z' }
    ];

    const host = new FakeEl('div', 'page-period');
    const ids = ['p-start', 'p-end', 'p-flow', 'p-note', 'p-save', 'c-prev', 'c-next', 'c-title', 'c-grid', 'c-selected-bar', 'c-tap-hint', 'p-body', 'p-mobile-list', 'p-swipe-hint', 'p-stats', 'p-history-wrap', 'p-panel-main', 'p-panel-stats'];
    for (const id of ids) host.register(`#${id}`, new FakeEl('div', id));

    mountPeriod(host);

    const desktopHtml = host.querySelector('#p-body').innerHTML;
    const mobileHtml = host.querySelector('#p-mobile-list').innerHTML;
    expect(desktopHtml).toContain('data-edit="p2"');
    expect(desktopHtml).toContain('data-end="p2"');
    expect(mobileHtml).toContain('data-edit="p2"');
    expect(mobileHtml).toContain('data-end="p2"');

    // Open edit modal for ongoing record with legacy flow value
    await host.querySelector('#p-history-wrap').dispatch('click', {
      target: { closest: sel => (sel === '[data-edit]' ? { dataset: { edit: 'p2' } } : null) }
    });
    expect(mocks.openModalMock).toHaveBeenCalledTimes(1);
    expect(mocks.lastModalHtml).toContain('<option value="medium" selected>medium</option>');
    expect(mocks.lastModalBox.querySelector('#pm-end').value).toBe('');

    // Reject invalid end < start
    mocks.lastModalBox.querySelector('#pm-end').value = '2026-10-20';
    await mocks.lastModalBox.querySelector('#pm-save').dispatch('click');
    expect(mocks.updateMock).not.toHaveBeenCalled();

    // Reject overlap with p1
    mocks.lastModalBox.querySelector('#pm-start').value = '2026-10-05';
    mocks.lastModalBox.querySelector('#pm-end').value = '2026-10-10';
    await mocks.lastModalBox.querySelector('#pm-save').dispatch('click');
    expect(mocks.updateMock).not.toHaveBeenCalled();

    // Fill missing end date cleanly on same ID
    mocks.updateMock.mockResolvedValueOnce({ id: 'p2' });
    mocks.lastModalBox.querySelector('#pm-start').value = '2026-10-29';
    mocks.lastModalBox.querySelector('#pm-end').value = '2026-11-02';
    mocks.lastModalBox.querySelector('#pm-flow').value = 'น้อย';
    mocks.lastModalBox.querySelector('#pm-note').value = 'เติมวันหมดแล้ว';
    await mocks.lastModalBox.querySelector('#pm-save').dispatch('click');

    expect(mocks.createMock).not.toHaveBeenCalled();
    expect(mocks.updateMock).toHaveBeenCalledTimes(1);
    expect(mocks.updateMock).toHaveBeenCalledWith(
      'user-1',
      'period_records',
      'p2',
      expect.objectContaining({ start: '2026-10-29', end: '2026-11-02', flow: 'น้อย', note: 'เติมวันหมดแล้ว' })
    );
    expect(mocks.modalCloseMock).toHaveBeenCalledTimes(1);

    // Verify stats recompute when duration changes 7 -> 5 days
    const updatedStats = periodStats([
      { id: 'p1', start: '2026-10-01', end: '2026-10-05' },
      { id: 'p2', start: '2026-10-29', end: '2026-11-02' }
    ]);
    expect(updatedStats.avgCycle).toBe(28);
    expect(updatedStats.avgDur).toBe(5);
    expect(updatedStats.next).toBe('2026-11-26');
  });
});

describe('V1.1 Batch 1 — WP1.4: Symptoms & skin history display reliability', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.previewBlocked = false;
    globalThis.window = globalThis.window || { addEventListener: vi.fn(), dispatchEvent: vi.fn() };
    if (!globalThis.window.addEventListener) globalThis.window.addEventListener = vi.fn();
    if (!globalThis.window.dispatchEvent) globalThis.window.dispatchEvent = vi.fn();
    if (!globalThis.CustomEvent) {
      globalThis.CustomEvent = class { constructor(type, opts = {}) { this.type = type; this.detail = opts.detail; } };
    }
  });

  it('renders both symptoms and skin histories immediately on mount and resetSymptomsToToday, including legacy non-date IDs', async () => {
    const { state } = await import('./state.js');
    const { mountSymptoms, resetSymptomsToToday } = await import('./symptoms.js');

    state.uid = 'user-1';
    state.symptoms = [
      { id: 'legacy-sx-1', date: '2026-12-20', symptoms: { cramps: 2 }, mood: 3, stress: 2, note: 'ปวดท้องเล็กน้อย' },
      { id: '2026-12-22', date: '2026-12-22', symptoms: { headache: 1 }, mood: 4, note: '' }
    ];
    state.skinRecords = [
      { id: 'legacy-skin-1', date: '2026-12-21', symptoms: ['dryness'], result: 'ผิวแห้งช่วงเช้า' },
      { id: '2026-12-23', date: '2026-12-23', symptoms: { redness: 2 }, result: 'รอยแดงลดลง' }
    ];

    const host = new FakeEl('div', 'page-symptoms');
    const ids = [
      's-date', 's-cramps', 's-backache', 's-headache', 's-acne', 's-fatigue', 's-bloating',
      's-mood', 's-stress', 's-note', 's-save', 's-del', 's-list', 's-swipe-hint',
      'skin-rash', 'skin-itch', 'skin-burning', 'skin-redness', 'skin-peeling', 'skin-dryness',
      'skin-result', 'skin-save', 'skin-del', 'skin-list', 'skin-swipe-hint',
      'sx-panel-symptoms', 'sx-panel-skin'
    ];
    for (const id of ids) host.register(`#${id}`, new FakeEl('div', id));

    // Simulate lazy mount AFTER Firestore snapshot already filled state
    mountSymptoms(host);

    const sHtml = host.querySelector('#s-list').innerHTML;
    const skinHtml = host.querySelector('#skin-list').innerHTML;
    expect(sHtml).toContain('data-d="2026-12-22"');
    expect(sHtml).toContain('data-d="2026-12-20"');
    expect(sHtml).toContain('data-del-sx="legacy-sx-1"');
    expect(sHtml.indexOf('2026-12-22')).toBeLessThan(sHtml.indexOf('2026-12-20'));

    expect(skinHtml).toContain('data-skin-d="2026-12-23"');
    expect(skinHtml).toContain('data-skin-d="2026-12-21"');
    expect(skinHtml).toContain('data-del-skin="legacy-skin-1"');
    expect(skinHtml).toContain('ผิวแห้งช่วงเช้า');
    expect(skinHtml.indexOf('2026-12-23')).toBeLessThan(skinHtml.indexOf('2026-12-21'));

    // Switching back via resetSymptomsToToday also re-renders updated state & empty state cleanly
    state.symptoms = [];
    state.skinRecords = [];
    resetSymptomsToToday();
    expect(host.querySelector('#s-list').innerHTML).toContain('ยังไม่มีบันทึกอาการ');
    expect(host.querySelector('#skin-list').innerHTML).toContain('ยังไม่มีบันทึกผิว');
  });
});
