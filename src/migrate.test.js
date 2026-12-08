import { beforeEach, describe, expect, it, vi } from 'vitest';

const { firestoreMocks, toastMock, batchSetSpy, batchDeleteSpy, batchCommitSpy } = vi.hoisted(() => {
  const batchSetSpy = vi.fn();
  const batchDeleteSpy = vi.fn();
  const batchCommitSpy = vi.fn(async () => {});
  return {
    batchSetSpy,
    batchDeleteSpy,
    batchCommitSpy,
    toastMock: vi.fn(),
    firestoreMocks: {
      collection: vi.fn((_db, ...segments) => segments.join('/')),
      doc: vi.fn((...args) => args.join('/')),
      query: vi.fn((colRef, ...rest) => ({ colRef, rest })),
      where: vi.fn((field, op, val) => ({ field, op, val })),
      getDocs: vi.fn(),
      getDoc: vi.fn(),
      writeBatch: vi.fn(() => ({
        set: batchSetSpy,
        update: vi.fn(),
        delete: batchDeleteSpy,
        commit: batchCommitSpy
      }))
    }
  };
});

vi.mock('firebase/firestore', () => firestoreMocks);
vi.mock('./firestore.js', () => ({
  db: {},
  userCol: vi.fn((uid, col) => `users/${uid}/${col}`),
  userDoc: vi.fn((uid, col, id) => `users/${uid}/${col}/${id}`)
}));
vi.mock('./preview.js', () => ({
  guardPreviewWrite: vi.fn(() => false)
}));
vi.mock('./util.js', async importOriginal => {
  const actual = await importOriginal();
  return {
    ...actual,
    $: (sel, root) => (root && root._find ? root._find(sel) : null),
    toast: toastMock,
    confirmDialog: vi.fn(async () => true)
  };
});

import { state, bumpAuthEpoch } from './state.js';
import { planLegacyRoomMigration, mountMigrate, resetMigrateState } from './migrate.js';

function makeElement(id = '') {
  const listeners = new Map();
  const classes = new Set();
  const children = [];
  const el = {
    id,
    value: '',
    disabled: false,
    isConnected: true,
    _html: '',
    classList: {
      add: c => classes.add(c),
      remove: c => classes.delete(c),
      contains: c => classes.has(c)
    },
    addEventListener: (ev, fn) => {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    click: async () => {
      for (const fn of listeners.get('click') || []) {
        await fn({ currentTarget: el, target: el });
      }
    },
    set innerHTML(val) {
      this._html = String(val ?? '');
    },
    get innerHTML() {
      return this._html;
    },
    set textContent(val) {
      this._html = String(val ?? '');
    },
    get textContent() {
      return this._html;
    },
    _children: children,
    _find: sel => {
      const targetId = sel.startsWith('#') ? sel.slice(1) : sel;
      return children.find(c => c.id === targetId) || null;
    }
  };
  return el;
}

function setupMigrateDom(roomCode = 'ROOM123') {
  const root = makeElement('mg-root');
  const roomInput = makeElement('mg-room');
  roomInput.value = roomCode;
  const scanBtn = makeElement('mg-scan');
  const outEl = makeElement('mg-out');
  const statusEl = makeElement('mg-status');
  const goBtn = makeElement('mg-go');
  const delBtn = makeElement('mg-del');
  delBtn.classList.add('hidden');
  root._children.push(roomInput, scanBtn, outEl);
  outEl._children.push(statusEl, goBtn, delBtn);
  return { root, scanBtn, statusEl, goBtn, delBtn };
}

describe('T-P1-02 legacy room migration collision and deletion safety', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMigrateState();
    state.uid = 'user-1';
    bumpAuthEpoch();
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('localStorage', { getItem: () => null });
    firestoreMocks.getDoc.mockResolvedValue({ exists: () => false });
  });

  it('skips identical existing destination docs in planLegacyRoomMigration()', () => {
    const rows = [
      {
        c: 'food_records',
        id: 'doc-same',
        data: { date: '2026-03-01', meal: 'กลางวัน', mealId: null, name: 'ข้าวมันไก่', calories: 580, protein: 24, carbs: 65, fat: 22, createdAt: new Date('2026-01-01T00:00:00Z') }
      },
      {
        c: 'food_records',
        id: 'doc-new',
        data: { date: '2026-03-01', meal: 'เช้า', mealId: null, name: 'ข้าวต้ม', calories: 250, protein: 10, carbs: 40, fat: 5, createdAt: new Date('2026-01-01T00:00:00Z') }
      }
    ];

    const existingByKey = new Map([
      [
        'food_records/doc-same',
        { date: '2026-03-01', meal: 'กลางวัน', mealId: null, name: 'ข้าวมันไก่', calories: 580, protein: 24, carbs: 65, fat: 22, createdAt: new Date('2026-02-01T00:00:00Z') }
      ]
    ]);

    const plan = planLegacyRoomMigration(rows, existingByKey);
    expect(plan.toSkipExisting.map(r => r.id)).toEqual(['doc-same']);
    expect(plan.toWrite.map(r => r.id)).toEqual(['doc-new']);
    expect(plan.collisions).toHaveLength(0);
  });

  it('flags matching IDs with different content as collisions and never puts them into toWrite', () => {
    const rows = [
      {
        c: 'body_records',
        id: 'doc-collide',
        data: { date: '2026-03-01', weight: 62.5, bust: null, waist: null, hip: null, arm: null, thigh: null, note: 'จากห้องเดิม', createdAt: new Date('2026-01-01T00:00:00Z') }
      }
    ];

    const existingByKey = new Map([
      [
        'body_records/doc-collide',
        { date: '2026-03-05', weight: 60.0, bust: null, waist: null, hip: null, arm: null, thigh: null, note: 'ข้อมูลใหม่ที่แก้แล้ว', createdAt: new Date('2026-02-01T00:00:00Z') }
      ]
    ]);

    const plan = planLegacyRoomMigration(rows, existingByKey);
    expect(plan.toWrite).toHaveLength(0);
    expect(plan.toSkipExisting).toHaveLength(0);
    expect(plan.collisions.map(r => r.id)).toEqual(['doc-collide']);
  });

  it('does not overwrite colliding destination docs and hides source delete button on collision', async () => {
    const { root, scanBtn, statusEl, goBtn, delBtn } = setupMigrateDom();

    firestoreMocks.getDocs.mockImplementation(async target => {
      if (typeof target === 'object' && target.colRef === 'food_records') {
        return {
          docs: [
            { id: 'f-new', data: () => ({ date: '2026-04-01', meal: 'เช้า', name: 'โจ๊ก', calories: 200 }) },
            { id: 'f-same', data: () => ({ date: '2026-04-01', meal: 'เที่ยง', name: 'ก๋วยเตี๋ยว', calories: 350 }) },
            { id: 'f-conflict', data: () => ({ date: '2026-04-01', meal: 'เย็น', name: 'สลัดห้องเดิม', calories: 180 }) }
          ]
        };
      }
      if (typeof target === 'object') return { docs: [] };
      if (target === 'users/user-1/food_records') {
        return {
          docs: [
            { id: 'f-same', data: () => ({ date: '2026-04-01', meal: 'เที่ยง', name: 'ก๋วยเตี๋ยว', calories: 350, createdAt: new Date('2026-05-01') }) },
            { id: 'f-conflict', data: () => ({ date: '2026-04-02', meal: 'เย็น', name: 'สเต็กในบัญชีปัจจุบัน', calories: 650 }) }
          ]
        };
      }
      return { docs: [] };
    });

    mountMigrate(root);
    await scanBtn.click();
    await goBtn.click();

    expect(batchSetSpy).toHaveBeenCalledTimes(1);
    expect(batchSetSpy.mock.calls[0][0]).toBe('users/user-1/food_records/f-new');
    expect(batchCommitSpy).toHaveBeenCalledTimes(1);
    expect(statusEl.innerHTML).toContain('food_records/f-conflict');
    expect(delBtn.classList.contains('hidden')).toBe(true);
    await delBtn.click();
    expect(batchDeleteSpy).not.toHaveBeenCalled();
  });

  it('keeps source delete button hidden and blocks source deletion when any invalid record is skipped', async () => {
    const { root, scanBtn, statusEl, goBtn, delBtn } = setupMigrateDom();

    firestoreMocks.getDocs.mockImplementation(async target => {
      if (typeof target === 'object' && target.colRef === 'food_records') {
        return {
          docs: [
            { id: 'f-valid', data: () => ({ date: '2026-04-01', meal: 'เช้า', name: 'ข้าวไข่เจียว', calories: 420 }) },
            { id: 'f-invalid', data: () => ({ date: 'not-a-date', name: '' }) }
          ]
        };
      }
      if (typeof target === 'object') return { docs: [] };
      return { docs: [] };
    });

    mountMigrate(root);
    await scanBtn.click();
    await goBtn.click();

    expect(batchSetSpy).toHaveBeenCalledTimes(1);
    expect(batchSetSpy.mock.calls[0][0]).toBe('users/user-1/food_records/f-valid');
    expect(delBtn.classList.contains('hidden')).toBe(true);
    expect(statusEl.innerHTML).toContain('ไม่สมบูรณ์');
    await delBtn.click();
    expect(batchDeleteSpy).not.toHaveBeenCalled();
  });

  it('reveals source delete button only when all source records are verified migrated or identical', async () => {
    const { root, scanBtn, goBtn, delBtn } = setupMigrateDom();

    firestoreMocks.getDocs.mockImplementation(async target => {
      if (typeof target === 'object' && target.colRef === 'food_records') {
        return {
          docs: [
            { id: 'f-1', data: () => ({ date: '2026-04-01', meal: 'เช้า', name: 'โจ๊ก', calories: 200 }) }
          ]
        };
      }
      if (typeof target === 'object') return { docs: [] };
      return { docs: [] };
    });

    mountMigrate(root);
    await scanBtn.click();
    await goBtn.click();

    expect(batchSetSpy).toHaveBeenCalledTimes(1);
    expect(delBtn.classList.contains('hidden')).toBe(false);
    await delBtn.click();
    expect(batchDeleteSpy).toHaveBeenCalledTimes(1);
  });
});
