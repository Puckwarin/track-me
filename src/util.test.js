import { afterEach, describe, expect, it, vi } from 'vitest';
import { state, bumpAuthEpoch, runAccountResetHooks } from './state.js';
import {
  addDays,
  addMonthsLocal,
  csvCell,
  confirmDialog,
  daysBetween,
  isValidCalendarDate,
  localDateStr,
  mondayOf,
  monthEndDate,
  openModal,
  shiftMonth,
  toCsv
} from './util.js';

describe('CSV export safety', () => {
  it('neutralizes formula-like text and preserves numeric negatives', () => {
    expect(csvCell('=HYPERLINK("https://example.test")')).toContain("'=HYPERLINK(");
    expect(csvCell('=HYPERLINK("https://example.test")')).toContain('""https://example.test""');
    expect(csvCell('\t+SUM(1,2)')).toContain("'\t+SUM(1,2)");
    expect(csvCell(-12.5)).toBe('-12.5');
    expect(csvCell(0)).toBe('0');
    expect(toCsv([['amount', 'note'], [-12.5, '@cmd']])).toContain("-12.5,'@cmd");
  });
});

function stubModalDom() {
  class FakeElement {
    constructor() {
      this.isConnected = false;
      this.listeners = new Map();
      this.children = [];
      this.className = '';
    }

    set innerHTML(value) {
      this._innerHTML = value;
      this.firstElementChild = new FakeElement();
    }

    get innerHTML() { return this._innerHTML; }
    querySelector() { return null; }
    querySelectorAll() { return []; }
    setAttribute() {}
    addEventListener(type, fn) { this.listeners.set(type, fn); }
    removeEventListener(type) { this.listeners.delete(type); }
    focus() {}
    contains() { return false; }
    getClientRects() { return []; }
    remove() { this.isConnected = false; }
  }

  const body = new FakeElement();
  body.appendChild = el => {
    el.isConnected = true;
    body.children.push(el);
    return el;
  };
  const doc = {
    body,
    activeElement: null,
    createElement: () => new FakeElement(),
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {}
  };
  vi.stubGlobal('HTMLElement', FakeElement);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('requestAnimationFrame', () => 0);
}

afterEach(() => {
  state.uid = null;
  bumpAuthEpoch();
  runAccountResetHooks();
  vi.unstubAllGlobals();
});

describe('local date and calendar utilities', () => {
  it('formats localDateStr from local calendar components without UTC day shift', () => {
    const earlyMorning = new Date(2026, 10, 16, 0, 30, 0);
    expect(localDateStr(earlyMorning)).toBe('2026-11-16');

    const newYearsMorning = new Date(2026, 0, 1, 0, 5, 0);
    expect(localDateStr(newYearsMorning)).toBe('2026-01-01');
  });

  it('adds days and calculates day deltas across month, year, and leap year boundaries', () => {
    expect(addDays('2025-12-31', 1)).toBe('2026-01-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2024-02-29', 1)).toBe('2024-03-01');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');

    expect(daysBetween('2024-02-28', '2024-03-01')).toBe(2);
    expect(daysBetween('2026-02-28', '2026-03-01')).toBe(1);
    expect(daysBetween('2025-12-31', '2026-01-01')).toBe(1);
    expect(daysBetween('2026-03-08', '2026-03-09')).toBe(1);
  });

  it('validates real calendar dates including leap years', () => {
    expect(isValidCalendarDate('2024-02-29')).toBe(true);
    expect(isValidCalendarDate('2026-02-29')).toBe(false);
    expect(isValidCalendarDate('2026-02-30')).toBe(false);
    expect(isValidCalendarDate('2026-04-31')).toBe(false);
    expect(isValidCalendarDate('2026-12-31')).toBe(true);
    expect(isValidCalendarDate('2026/01/01')).toBe(false);
  });

  it('adds months cleanly with month-end clamping, leap years, and year transitions', () => {
    expect(addMonthsLocal('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonthsLocal('2024-01-31', 1)).toBe('2024-02-29');
    expect(addMonthsLocal('2026-03-31', -1)).toBe('2026-02-28');
    expect(addMonthsLocal('2024-03-31', -1)).toBe('2024-02-29');
    expect(addMonthsLocal('2026-05-31', 1)).toBe('2026-06-30');
    expect(addMonthsLocal('2026-12-15', 1)).toBe('2027-01-15');
    expect(addMonthsLocal('2026-01-15', -1)).toBe('2025-12-15');
  });

  it('computes Monday-based week start accurately across Sundays and year boundaries', () => {
    expect(mondayOf('2026-11-16')).toBe('2026-11-16'); // Monday
    expect(mondayOf('2026-11-15')).toBe('2026-11-09'); // Sunday
    expect(mondayOf('2026-01-01')).toBe('2025-12-29'); // Thursday crossing year start
    expect(mondayOf('2025-12-31')).toBe('2025-12-29');
    expect(mondayOf('2024-02-29')).toBe('2024-02-26');
    expect(mondayOf('2024-03-03')).toBe('2024-02-26');
  });

  it('shifts months and computes month end dates accurately without UTC off-by-one', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-03', -1)).toBe('2026-02');
    expect(shiftMonth('2026-01', 14)).toBe('2027-03');

    expect(monthEndDate('2026-02')).toBe('2026-02-28');
    expect(monthEndDate('2024-02')).toBe('2024-02-29');
    expect(monthEndDate('2026-04')).toBe('2026-04-30');
    expect(monthEndDate('2026-12')).toBe('2026-12-31');
  });
});

describe('account-bound modal lifecycle', () => {
  it('closes open modals when the account session resets and marks them stale', () => {
    stubModalDom();
    state.uid = 'account-A';
    const epochA = bumpAuthEpoch();
    const modal = openModal('<p>Account A</p>');

    state.uid = 'account-B';
    bumpAuthEpoch();
    runAccountResetHooks();

    expect(modal.el.isConnected).toBe(false);
    expect(modal.isSessionCurrent()).toBe(false);
    expect(modal.epoch).toBe(epochA);
  });

  it('blocks stale modal interactions even before reset hooks close the modal', () => {
    stubModalDom();
    state.uid = 'account-A';
    const modal = openModal('<p>Account A</p>');
    const preventDefault = vi.fn();
    const stopImmediatePropagation = vi.fn();
    state.uid = 'account-B';
    bumpAuthEpoch();

    modal.el.listeners.get('click')({ preventDefault, stopImmediatePropagation });

    expect(preventDefault).toHaveBeenCalledOnce();
    expect(stopImmediatePropagation).toHaveBeenCalledOnce();
    expect(modal.el.isConnected).toBe(false);
  });

  it('resolves pending confirmation as cancelled when its session ends', async () => {
    stubModalDom();
    state.uid = 'account-A';
    bumpAuthEpoch();
    const pending = confirmDialog({ message: 'Confirm account A action' });

    state.uid = null;
    bumpAuthEpoch();
    runAccountResetHooks();

    await expect(pending).resolves.toBe(false);
  });
});
