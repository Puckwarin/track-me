import { describe, expect, it, vi } from 'vitest';
import {
  buildFoodCalendarMonth,
  createFoodDayGuard,
  createFoodHistoryController,
  findMissingDateRanges,
  formatFoodCalendarJumpLabel,
  mergeDateRanges,
  rangesCover
} from './foodHistoryState.js';

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeSnap(rows) {
  return { docs: rows.map(r => ({ id: r.id, data: () => ({ ...r }) })) };
}

describe('WP1 — Food Monthly Calendar helpers', () => {
  it('handles leap years, 28/29/30/31-day months, year rollover, and monthly stats', () => {
    const summary = new Map([
      ['2024-02-01', { count: 2, calories: 850 }],
      ['2024-02-29', { count: 3, calories: 1550 }]
    ]);
    const leapFeb = buildFoodCalendarMonth(2024, 1, summary, '2024-02-29');
    expect(leapFeb.daysInMonth).toBe(29);
    expect(leapFeb.loggedDays).toBe(2);
    expect(leapFeb.totalItems).toBe(5);
    expect(leapFeb.totalCalories).toBe(2400);
    expect(leapFeb.avgCalories).toBe(1200);
    expect(leapFeb.days[28]).toMatchObject({ date: '2024-02-29', isToday: true, hasData: true, count: 3 });
    expect(leapFeb.days[1]).toMatchObject({ date: '2024-02-02', isToday: false, hasData: false, count: 0 });

    const nonLeapFeb = buildFoodCalendarMonth(2026, 1, new Map(), '2026-02-15');
    expect(nonLeapFeb.daysInMonth).toBe(28);
    expect(nonLeapFeb.loggedDays).toBe(0);
    expect(nonLeapFeb.avgCalories).toBe(0);

    // Month overflow rolls over year cleanly (month 12 -> Jan next year; month -1 -> Dec prev year)
    const nextJan = buildFoodCalendarMonth(2026, 12, new Map(), '2026-12-30');
    expect(nextJan.year).toBe(2027);
    expect(nextJan.month).toBe(0);
    expect(nextJan.from).toBe('2027-01-01');
    expect(nextJan.to).toBe('2027-01-31');

    const prevDec = buildFoodCalendarMonth(2026, -1, new Map(), '2026-01-05');
    expect(prevDec.year).toBe(2025);
    expect(prevDec.month).toBe(11);
    expect(prevDec.from).toBe('2025-12-01');
    expect(prevDec.to).toBe('2025-12-31');
  });

  it('aligns jump button label with previewDate vs today', () => {
    expect(formatFoodCalendarJumpLabel('2026-12-30', '2026-12-30')).toBe('ดูวันนี้');
    expect(formatFoodCalendarJumpLabel('2026-12-29', '2026-12-30')).toBe('ดูวันที่นี้');
    expect(formatFoodCalendarJumpLabel('2027-01-02', '2026-12-30')).toBe('ดูวันที่นี้');
  });
});

describe('WP2 — Food History Request Race controller', () => {
  it('merges overlapping/contiguous ranges and detects missing coverage gaps accurately', () => {
    const merged = mergeDateRanges([
      { from: '2026-10-01', to: '2026-10-15' },
      { from: '2026-10-16', to: '2026-10-31' },
      { from: '2026-11-05', to: '2026-11-10' }
    ]);
    expect(merged).toEqual([
      { from: '2026-10-01', to: '2026-10-31' },
      { from: '2026-11-05', to: '2026-11-10' }
    ]);
    expect(rangesCover(merged, '2026-10-05', '2026-10-20')).toBe(true);
    expect(rangesCover(merged, '2026-10-25', '2026-11-06')).toBe(false);
    expect(findMissingDateRanges(merged, '2026-10-25', '2026-11-15')).toEqual([
      { from: '2026-11-01', to: '2026-11-04' },
      { from: '2026-11-11', to: '2026-11-15' }
    ]);
  });

  it('starts request B while request A is still pending (does not reuse A for a different range)', async () => {
    const calls = [];
    const reqA = deferred();
    const reqB = deferred();
    const fetchRange = vi.fn((uid, from, to) => {
      calls.push({ uid, from, to });
      return calls.length === 1 ? reqA.promise : reqB.promise;
    });
    const ctrl = createFoodHistoryController({
      fetchRange,
      getSession: () => ({ uid: 'u1', epoch: 1 }),
      isSessionCurrent: (e, u) => u === 'u1' && e === 1
    });

    const pA = ctrl.ensureRange('2026-12-01', '2026-12-10');
    const pB = ctrl.ensureRange('2026-11-01', '2026-11-10');
    expect(fetchRange).toHaveBeenCalledTimes(2);

    // B resolves before A
    reqB.resolve(makeSnap([{ id: 'b1', date: '2026-11-05', name: 'B', calories: 200 }]));
    const resB = await pB;
    expect(resB.status).toBe('loaded');
    expect(ctrl.getSummaryMap().get('2026-11-05')?.calories).toBe(200);

    // A resolves after B without overwriting B's range
    reqA.resolve(makeSnap([{ id: 'a1', date: '2026-12-05', name: 'A', calories: 350 }]));
    const resA = await pA;
    expect(resA.status).toBe('loaded');
    expect(ctrl.getSummaryMap().get('2026-11-05')?.calories).toBe(200);
    expect(ctrl.getSummaryMap().get('2026-12-05')?.calories).toBe(350);
  });

  it('ignores stale earlier request finishing after a force refresh', async () => {
    const reqOld = deferred();
    const reqForce = deferred();
    let idx = 0;
    const ctrl = createFoodHistoryController({
      fetchRange: () => (++idx === 1 ? reqOld.promise : reqForce.promise),
      getSession: () => ({ uid: 'u1', epoch: 1 }),
      isSessionCurrent: (e, u) => u === 'u1' && e === 1
    });

    const pOld = ctrl.ensureRange('2026-12-01', '2026-12-31');
    const pForce = ctrl.ensureRange('2026-12-01', '2026-12-31', { force: true });

    // Force refresh completes first with item deleted
    reqForce.resolve(makeSnap([{ id: 'keep', date: '2026-12-10', name: 'Fresh', calories: 400 }]));
    const resForce = await pForce;
    expect(resForce.status).toBe('loaded');
    expect(ctrl.getRecords().map(r => r.id)).toEqual(['keep']);

    // Earlier request finishes late containing deleted stale item -> MUST be ignored
    reqOld.resolve(makeSnap([
      { id: 'keep', date: '2026-12-10', name: 'Old', calories: 999 },
      { id: 'deleted', date: '2026-12-10', name: 'Stale', calories: 500 }
    ]));
    const resOld = await pOld;
    expect(resOld.status).toBe('stale-request');
    expect(ctrl.getRecords()).toEqual([{ id: 'keep', date: '2026-12-10', name: 'Fresh', calories: 400 }]);
  });

  it('handles rapid sequential range changes and partial cache gaps without losing coverage', async () => {
    const fetched = [];
    const ctrl = createFoodHistoryController({
      fetchRange: async (_uid, from, to) => {
        fetched.push(`${from}..${to}`);
        if (from === '2026-12-01' && to === '2026-12-10') {
          return makeSnap([{ id: 'd1', date: '2026-12-02', name: 'Rice', calories: 250 }]);
        }
        return makeSnap([{ id: 'd2', date: '2026-12-15', name: 'Soup', calories: 180 }]);
      },
      getSession: () => ({ uid: 'u1', epoch: 1 }),
      isSessionCurrent: (e, u) => u === 'u1' && e === 1
    });

    await ctrl.ensureRange('2026-12-01', '2026-12-10');
    // Cached subset should not refetch
    const cached = await ctrl.ensureRange('2026-12-02', '2026-12-08');
    expect(cached.status).toBe('cached');
    expect(fetched).toEqual(['2026-12-01..2026-12-10']);

    // Overlapping range extending beyond cache fetches ONLY missing gap 2026-12-11..2026-12-20
    await ctrl.ensureRange('2026-12-05', '2026-12-20');
    expect(fetched).toEqual(['2026-12-01..2026-12-10', '2026-12-11..2026-12-20']);
    expect(ctrl.getSummaryMap().get('2026-12-02')?.calories).toBe(250);
    expect(ctrl.getSummaryMap().get('2026-12-15')?.calories).toBe(180);
  });

  it('discards stale responses when account or auth epoch changes mid-request', async () => {
    let sess = { uid: 'u1', epoch: 1 };
    const req1 = deferred();
    const ctrl = createFoodHistoryController({
      fetchRange: () => req1.promise,
      getSession: () => sess,
      isSessionCurrent: (e, u) => sess.uid === u && sess.epoch === e
    });

    const p1 = ctrl.ensureRange('2026-12-01', '2026-12-31');
    // Reauth / switch account
    sess = { uid: 'u2', epoch: 2 };
    req1.resolve(makeSnap([{ id: 'secret-u1', date: '2026-12-05', name: 'U1 Food', calories: 500 }]));
    const res1 = await p1;
    expect(res1.status).toBe('stale-session');
    expect(ctrl.getRecords()).toEqual([]);
    expect(ctrl.getSummaryMap().size).toBe(0);
  });
});

describe('WP3 — Stale Food Items day guard', () => {
  it('blocks mutations during date change A -> B -> C and rejects late snapshot A', () => {
    const guard = createFoodDayGuard();
    const unsubA = vi.fn();
    const unsubB = vi.fn();
    const unsubC = vi.fn();

    const tA = guard.begin({ uid: 'u1', epoch: 1, date: '2026-12-01' });
    tA.setUnsub(unsubA);
    expect(guard.isLoading()).toBe(true);
    expect(guard.canMutate()).toBe(false);

    // Rapid switch A -> B -> C before snapshots arrive
    const tB = guard.begin({ uid: 'u1', epoch: 1, date: '2026-12-02' });
    tB.setUnsub(unsubB);
    expect(unsubA).toHaveBeenCalledTimes(1);
    expect(guard.isLoading()).toBe(true);
    expect(guard.canMutate()).toBe(false);

    const tC = guard.begin({ uid: 'u1', epoch: 1, date: '2026-12-03' });
    tC.setUnsub(unsubC);
    expect(unsubB).toHaveBeenCalledTimes(1);
    expect(guard.getActiveDate()).toBe('2026-12-03');

    // Stale snapshot A arrives after C -> strictly rejected
    expect(tA.isCurrent(1, 'u1')).toBe(false);
    expect(tA.resolveSnapshot()).toBe(false);
    expect(guard.isLoading()).toBe(true);
    expect(guard.canMutate()).toBe(false);

    // Empty snapshot C arrives -> loading clears, mutations unlocked
    expect(tC.isCurrent(1, 'u1')).toBe(true);
    expect(tC.resolveSnapshot()).toBe(true);
    expect(guard.isLoading()).toBe(false);
    expect(guard.canMutate()).toBe(true);
    expect(guard.getError()).toBe('');
  });

  it('rejects snapshot when account/epoch changes and distinguishes error from empty state', () => {
    const guard = createFoodDayGuard();
    const t1 = guard.begin({ uid: 'u1', epoch: 1, date: '2026-12-10' });
    expect(t1.resolveError('เครือข่ายขัดข้อง')).toBe(true);
    expect(guard.isLoading()).toBe(false);
    expect(guard.getError()).toBe('เครือข่ายขัดข้อง');
    expect(guard.canMutate()).toBe(false);

    // Account switch resets active state and invalidates old ticket
    const t2 = guard.begin({ uid: 'u2', epoch: 2, date: '2026-12-10' });
    expect(t1.isCurrent(1, 'u1')).toBe(false);
    expect(t2.isCurrent(2, 'u2')).toBe(true);
    expect(guard.getError()).toBe('');
    expect(guard.isLoading()).toBe(true);
    expect(t2.resolveSnapshot()).toBe(true);
    expect(guard.canMutate()).toBe(true);
  });

  it('notifies onChange on real applyDaySnapshot updates without firing on identical snapshots', () => {
    const onChange = vi.fn();
    const ctrl = createFoodHistoryController({
      fetchRange: async () => makeSnap([]),
      getSession: () => ({ uid: 'u1', epoch: 1 }),
      isSessionCurrent: (e, u) => u === 'u1' && e === 1,
      onChange
    });

    // Initial add from another tab notifies listeners with source: 'day-snapshot'
    const changed1 = ctrl.applyDaySnapshot(
      '2026-12-15',
      [{ id: 'f1', date: '2026-12-15', name: 'ข้าวมันไก่', calories: 520 }],
      { uid: 'u1', epoch: 1 }
    );
    expect(changed1).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({
      from: '2026-12-15',
      to: '2026-12-15',
      source: 'day-snapshot'
    }));
    expect(ctrl.getSummaryMap().get('2026-12-15')?.calories).toBe(520);

    // Identical snapshot MUST NOT trigger redundant onChange
    const changed2 = ctrl.applyDaySnapshot(
      '2026-12-15',
      [{ id: 'f1', date: '2026-12-15', name: 'ข้าวมันไก่', calories: 520 }],
      { uid: 'u1', epoch: 1 }
    );
    expect(changed2).toBe(false);
    expect(onChange).toHaveBeenCalledTimes(1);

    // Cross-tab edit notifies listeners and updates summary
    const changed3 = ctrl.applyDaySnapshot(
      '2026-12-15',
      [{ id: 'f1', date: '2026-12-15', name: 'ข้าวมันไก่', calories: 600 }],
      { uid: 'u1', epoch: 1 }
    );
    expect(changed3).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(ctrl.getSummaryMap().get('2026-12-15')?.calories).toBe(600);

    // Deleting all items on that day notifies listeners and clears summary
    const changed4 = ctrl.applyDaySnapshot('2026-12-15', [], { uid: 'u1', epoch: 1 });
    expect(changed4).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(3);
    expect(ctrl.getSummaryMap().has('2026-12-15')).toBe(false);

    // Stale session/epoch is ignored
    const changedStale = ctrl.applyDaySnapshot(
      '2026-12-15',
      [{ id: 'bad', date: '2026-12-15', name: 'Leak', calories: 100 }],
      { uid: 'u2', epoch: 2 }
    );
    expect(changedStale).toBe(false);
    expect(onChange).toHaveBeenCalledTimes(3);
  });
});

