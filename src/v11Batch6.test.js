import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

function createMemoryStorage() {
  const map = new Map();
  return {
    get length() { return map.size; },
    key: i => [...map.keys()][i] ?? null,
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(String(k), String(v)); },
    removeItem: k => { map.delete(k); },
    clear: () => map.clear()
  };
}

function readSrc(relPath) {
  return readFileSync(resolve(process.cwd(), relPath), 'utf8');
}

describe('V1.1 Batch 6 — Notification Reliability & Final Integration', () => {
  let local;
  let shownNotifications;
  let requestPermissionMock;

  beforeEach(() => {
    vi.resetModules();
    local = createMemoryStorage();
    shownNotifications = [];
    requestPermissionMock = vi.fn(async () => 'granted');
    vi.stubGlobal('localStorage', local);
    vi.stubGlobal('navigator', {
      onLine: true,
      userAgent: 'Vitest',
      serviceWorker: {
        getRegistration: async () => ({
          showNotification: async (title, opts) => {
            shownNotifications.push({ title, opts });
          }
        })
      }
    });
    const NotifMock = function Notification(title, opts) {
      shownNotifications.push({ title, opts });
    };
    NotifMock.permission = 'default';
    NotifMock.requestPermission = requestPermissionMock;
    vi.stubGlobal('Notification', NotifMock);
    vi.stubGlobal('window', {
      Notification: NotifMock,
      PushManager: function PushManager() {},
      dispatchEvent: vi.fn(),
      addEventListener: vi.fn(),
      matchMedia: () => ({ matches: false })
    });
  });

  it('1-5. handles permission states (default, granted, denied, unsupported) and never auto-prompts on startup/test', async () => {
    const push = await import('./push.js');

    // default (not requested yet)
    const defMeta = push.getNotificationPermissionState({ Notification: { permission: 'default' }, PushManager: {} });
    expect(defMeta).toMatchObject({ permission: 'default', canRequest: true, tone: 'warn' });

    // granted
    const okMeta = push.getNotificationPermissionState({ Notification: { permission: 'granted' }, PushManager: {} });
    expect(okMeta).toMatchObject({ permission: 'granted', canRequest: false, tone: 'ok' });

    // denied includes Browser Settings recovery guidance
    const deniedMeta = push.getNotificationPermissionState({ Notification: { permission: 'denied' }, PushManager: {} });
    expect(deniedMeta).toMatchObject({ permission: 'denied', canRequest: false, tone: 'err' });
    expect(deniedMeta.hint).toContain('การตั้งค่าเว็บไซต์ของเบราว์เซอร์');

    // unsupported degrades gracefully
    const unsupMeta = push.getNotificationPermissionState({});
    expect(unsupMeta).toMatchObject({ permission: 'unsupported', supported: false, canRequest: false });

    // sendTestLocalNotification MUST NOT call requestPermission when default or denied
    await expect(push.sendTestLocalNotification()).rejects.toThrow('ยังไม่ได้อนุญาต');
    expect(requestPermissionMock).not.toHaveBeenCalled();

    globalThis.Notification.permission = 'denied';
    await expect(push.sendTestLocalNotification()).rejects.toThrow('ถูกบล็อก');
    expect(requestPermissionMock).not.toHaveBeenCalled();

    // explicit permission helper calls requestPermission only when user triggers it
    globalThis.Notification.permission = 'default';
    const perm = await push.requestBrowserNotificationPermission();
    expect(perm).toBe('granted');
    expect(requestPermissionMock).toHaveBeenCalledTimes(1);

    // granted test notification fires without creating any reminder
    globalThis.Notification.permission = 'granted';
    await push.sendTestLocalNotification();
    expect(shownNotifications).toHaveLength(1);
    expect(shownNotifications[0].opts.tag).toBe('trackme-test');
    expect(shownNotifications[0].opts.body).toContain('ไม่สร้างรายการแจ้งเตือนจริง');
  });

  it('6-8. evaluates timed reminders, untimed reminders using preferredTime without mutating dueTime, and excludes completed/paused/dismissed/disabled categories', async () => {
    const { evaluateDueReminders } = await import('./push.js');
    const prefs = {
      inAppEnabled: true,
      browserEnabled: true,
      preferredTime: '09:00',
      categories: { reminders: true, period: false, inventory: true, bills: true, workouts: true }
    };
    const items = [
      { uidKey: 'r1', col: 'replacement_records', date: '2026-12-29', dueTime: '08:30', label: 'กินยาเช้า' },
      { uidKey: 'r2', col: 'replacement_records', date: '2026-12-29', dueTime: '14:00', label: 'นัดหมอบ่าย' },
      { uidKey: 'r3', col: 'pet_care_records', date: '2026-12-29', dueTime: '', label: 'เปลี่ยนน้ำแมว' },
      { uidKey: 'r4', col: 'replacement_records', date: '2026-12-29', dueTime: '07:00', done: true, label: 'เสร็จแล้ว' },
      { uidKey: 'r5', col: 'replacement_records', date: '2026-12-29', dueTime: '07:00', paused: true, label: 'หยุดพัก' },
      { uidKey: 'r6', col: 'replacement_records', date: '2026-12-29', dueTime: '07:00', dismissedFor: '2026-12-29', label: 'ปิดรอบนี้' },
      { uidKey: 'p1', col: 'period', date: '2026-12-29', dueTime: '', label: 'รอบเดือน' }
    ];

    // Before preferredTime (08:45): only timed 08:30 is due; untimed waits until 09:00
    const early = evaluateDueReminders({ items, now: new Date(2026, 11, 29, 8, 45), prefs });
    expect(early.dueNow.map(x => x.uidKey)).toEqual(['r1']);
    expect(early.missed).toEqual([]);

    // At 09:00: timed 08:30 + untimed r3 due; r2 (14:00), completed, paused, dismissed, disabled period excluded
    const atNine = evaluateDueReminders({ items, now: new Date(2026, 11, 29, 9, 0), prefs });
    expect(atNine.dueNow.map(x => x.uidKey)).toEqual(['r1', 'r3']);
    expect(items[2].dueTime).toBe(''); // never mutated
  });

  it('9-11. dedupes across close/reopen via UID-scoped ledger, handles recurring nextDate keys, and collapses missed reminders into 1 digest without flood', async () => {
    const { state } = await import('./state.js');
    const push = await import('./push.js');

    state.uid = 'user-test-b6';
    state.pushSettings = {
      id: 'push',
      hideDetails: true,
      preferences: { inAppEnabled: true, browserEnabled: true, preferredTime: '09:00' }
    };
    globalThis.Notification.permission = 'granted';

    const overdueItems = [
      { uidKey: 'rep:1', col: 'replacement_records', date: '2026-12-27', label: 'เปลี่ยนไส้กรอง' },
      { uidKey: 'rep:2', col: 'replacement_records', date: '2026-12-28', label: 'จ่ายค่าเน็ต' },
      { uidKey: 'rep:3', col: 'pet_care_records', date: '2026-12-29', dueTime: '08:00', label: 'ฉีดวัคซีน' }
    ];

    const now = new Date(2026, 11, 29, 10, 0);
    const firstRun = await push.checkAndDispatchForegroundReminders({ items: overdueItems, now });
    expect(firstRun).toMatchObject({ dispatched: 1, dueCount: 3, missedCount: 2, collapsed: true });
    expect(shownNotifications).toHaveLength(1);
    expect(shownNotifications[0].opts.tag).toBe('trackme-missed-digest-2026-12-29');

    // Re-running with same items (simulating app close & reopen) MUST NOT re-send
    const secondRun = await push.checkAndDispatchForegroundReminders({ items: overdueItems, now });
    expect(secondRun.dispatched).toBe(0);
    expect(shownNotifications).toHaveLength(1);

    // Ledger persisted under UID-scoped key
    const ledger = JSON.parse(local.getItem('trackme_notif_ledger_v1:user-test-b6') || '[]');
    expect(ledger).toHaveLength(3);

    // Recurring item advancing to a new nextDate produces a distinct key and notifies cleanly
    const recurringNext = [{ uidKey: 'rep:1', col: 'replacement_records', date: '2026-12-30', dueTime: '08:00', label: 'เปลี่ยนไส้กรอง' }];
    const nextDayRun = await push.checkAndDispatchForegroundReminders({ items: recurringNext, now: new Date(2026, 11, 30, 8, 5) });
    expect(nextDayRun.dispatched).toBe(1);
    expect(shownNotifications).toHaveLength(2);
    expect(shownNotifications[1].opts.body).toContain('1 รายการแจ้งเตือน'); // hideDetails respected

    // Scheduler status tracks diagnostics
    const status = push.getNotificationSchedulerStatus();
    expect(status.status).toBe('active');
    expect(status.lastCheckedAt).toBeTruthy();
    expect(status.error).toBeNull();
  });

  it('12. aligns Home calendar fallback weekday mapping with Monday=0..Sunday=6 and distinguishes untimed reminders with ทั้งวัน tag', async () => {
    const { state } = await import('./state.js');
    const home = await import('./home.js');

    // 2026-12-28 is Monday -> planner dow must be 0 (not JS getDay()=1)
    // 2026-12-27 is Sunday -> planner dow must be 6 (not JS getDay()=0)
    state.workouts = [];
    state.petCare = [];
    state.replacements = [
      { id: 'u1', name: 'ซักผ้าปูที่นอน', category: 'เปลี่ยนของ', nextDate: '2026-12-28', dueTime: '', done: false }
    ];
    state.planner = {
      doneMap: {},
      routines: [
        { id: 'mon', title: 'วางแผนวันจันทร์', days: [0], time: '08:00' },
        { id: 'sun', title: 'พักผ่อนวันอาทิตย์', days: [6], time: '10:00' }
      ]
    };

    const monday = home.buildHomeDayEntries('2026-12-28');
    expect(monday.entries.some(e => e.title === 'วางแผนวันจันทร์')).toBe(true);
    expect(monday.entries.some(e => e.title === 'พักผ่อนวันอาทิตย์')).toBe(false);

    const sunday = home.buildHomeDayEntries('2026-12-27');
    expect(sunday.entries.some(e => e.title === 'พักผ่อนวันอาทิตย์')).toBe(true);
    expect(sunday.entries.some(e => e.title === 'วางแผนวันจันทร์')).toBe(false);

    const homeSrc = readSrc('src/home.js');
    expect(homeSrc).toContain('(parseIsoDay(dateStr).getDay() + 6) % 7');
    expect(homeSrc).toContain("const isReminder = item.source === 'reminder';");
    expect(homeSrc).toContain('(isReminder ? `<span class="hx-task-tag">ทั้งวัน</span>` : \'\')');
    expect(homeSrc).toContain('<span class="hx-task-tag is-reminder">แจ้งเตือน</span>');
  });

  it('13. reports กำลังเชื่อมต่อ... before first server sync and switches to ซิงค์แล้ว once confirmed', async () => {
    const nodes = {
      '#sync-dot': { className: '' },
      '#sync-text': { textContent: '' },
      '#sum-sync': { textContent: '' }
    };
    vi.stubGlobal('document', { querySelector: sel => nodes[sel] || null });

    const { syncState, renderSyncStatus } = await import('./sync.js');
    syncState.lastSync = 0;
    syncState.pending = {};
    syncState.error = null;
    renderSyncStatus();
    expect(nodes['#sync-text'].textContent).toBe('กำลังเชื่อมต่อ...');
    expect(nodes['#sync-dot'].className).toContain('bg-amber-400');

    syncState.lastSync = Date.now();
    renderSyncStatus();
    expect(nodes['#sync-text'].textContent).toBe('ซิงค์แล้ว');
    expect(nodes['#sync-dot'].className).toContain('bg-green-400');
  });

  it('14. handles local timezone midnight boundary accurately', async () => {
    const { localDateStr } = await import('./util.js');
    const { localTimeStr } = await import('./push.js');
    const lateNight = new Date(2026, 11, 29, 23, 59, 0);
    const earlyMorning = new Date(2026, 11, 30, 0, 1, 0);
    expect(localDateStr(lateNight)).toBe('2026-12-29');
    expect(localTimeStr(lateNight)).toBe('23:59');
    expect(localDateStr(earlyMorning)).toBe('2026-12-30');
    expect(localTimeStr(earlyMorning)).toBe('00:01');
  });

  it('15. keeps Settings as single notification/period/push-device config entry without duplicate Reminders sections, wires diagnostics and visibility/focus refresh', () => {
    const remSrc = readSrc('src/reminders.js');
    expect(remSrc).not.toContain('await Notification.requestPermission()');
    expect(remSrc).not.toContain('id="nt-notif-perm"');
    expect(remSrc).not.toContain('data-page-go="settings"');
    expect(remSrc).not.toContain('id="nt-period-days"');
    expect(remSrc).not.toContain('id="nt-period-dismiss"');
    expect(remSrc).not.toContain('id="nt-device-clear-card"');
    expect(remSrc).toContain('export async function acknowledgeAllPendingReminders');
    expect(remSrc).toContain('runForegroundReminderCheck');

    const settingsSrc = readSrc('src/settings.js');
    expect(settingsSrc).toContain('id="st-notif-perm-box"');
    expect(settingsSrc).toContain('id="st-notif-prefs"');
    expect(settingsSrc).toContain('id="st-period-days"');
    expect(settingsSrc).toContain('id="st-notif-diag"');
    expect(settingsSrc).toContain('id="st-device-clear-card"');
    expect(settingsSrc).toContain('id="st-clear-device-notifs"');
    expect(settingsSrc).toContain('id="st-ack-all-due"');
    expect(settingsSrc).toContain('id="st-push-devices-wrap"');
    expect(settingsSrc).toContain('acknowledgeAllPendingReminders');
    expect(settingsSrc).toContain("document.addEventListener('visibilitychange', refreshPermOnReturn)");
    expect(settingsSrc).toContain("window.addEventListener('focus', refreshPermOnReturn)");
    expect(settingsSrc).toContain('testBtn.disabled = true');

    const appSrc = readSrc('src/app.js');
    expect(appSrc).toContain('runForegroundReminderCheck');
    expect(appSrc).not.toContain('requestPermission');
  });

  it('16. marks reminders distinctly, exposes month calendar helper, unifies Food/Workout week nav headers, and docks bottom nav without More slot', async () => {
    const { state } = await import('./state.js');
    const home = await import('./home.js');
    expect(home.buildHomeDayMarks({ pending: [{ source: 'reminder' }], completed: [] })).toEqual({
      hasPendingReminder: true,
      hasPendingTask: false,
      hasDoneOnly: false
    });
    expect(home.buildHomeDayMarks({ pending: [{ source: 'reminder' }, { source: 'routine' }], completed: [] })).toEqual({
      hasPendingReminder: true,
      hasPendingTask: true,
      hasDoneOnly: false
    });
    expect(home.buildHomeDayMarks({ pending: [], completed: [{ source: 'workout' }] })).toEqual({
      hasPendingReminder: false,
      hasPendingTask: false,
      hasDoneOnly: true
    });

    state.petProfiles = [{ id: 'p-cal', name: 'โมจิ' }];
    state.petCare = [{ id: 'pc-cal', petId: 'p-cal', type: 'วัคซีน', nextDate: '2026-12-15', done: false }];
    state.workouts = [{ id: 'wk-cal', date: '2026-12-15', title: 'วิ่ง', status: 'planned' }];
    const monthData = home.buildHomeCalendarMonth(2026, 11, '2026-12-10');
    expect(monthData.days).toHaveLength(31);
    const day15 = monthData.days.find(d => d.date === '2026-12-15');
    expect(day15.marks).toEqual({ hasPendingReminder: true, hasPendingTask: true, hasDoneOnly: false });
    expect(monthData.pendingReminders).toBeGreaterThanOrEqual(1);
    expect(monthData.pendingTasks).toBeGreaterThanOrEqual(1);

    const homeSrc = readSrc('src/home.js');
    expect(homeSrc).toContain('id="home-day-cal-btn" data-home-cal-open="1"');
    expect(homeSrc).toContain('class="hx-cal-legend"');
    expect(homeSrc).toContain('export function openHomeCalendarModal');

    const foodSrc = readSrc('src/food.js');
    expect(foodSrc).toContain('<div class="hx-cal-header">');
    expect(foodSrc).toContain('id="f-date-subtitle"');
    expect(foodSrc).toContain("wkNowBtn.classList.toggle('hidden', isCurrent);");

    const workoutSrc = readSrc('src/workout.js');
    expect(workoutSrc).toContain('id="w-plan-wk-prev"');
    expect(workoutSrc).toContain('id="w-plan-wk-next"');
    expect(workoutSrc).toContain('id="w-plan-date-label"');
    expect(workoutSrc).toContain('id="w-wk-range-label"');
    expect(workoutSrc).toContain("wkNowBtn.classList.toggle('hidden', isTodaySel);");

    const cssSrc = readSrc('src/style.css');
    expect(cssSrc).toContain('.bottom-nav { position: fixed; left: 0; right: 0; bottom: 0; z-index: 45; padding: 0;');
    expect(cssSrc).toContain('border-radius: 0; box-shadow: none;');

    const appSrc = readSrc('src/app.js');
    expect(appSrc).not.toContain("data-more-open=\"1\"");
    expect(appSrc).toContain('const totalCols = Math.min(5, Math.max(2, items.length + 1));');

    const navSettingsSrc = readSrc('src/navigationSettings.js');
    expect(navSettingsSrc).not.toContain('const moreHtml =');
    expect(navSettingsSrc).toContain('const totalCols = Math.min(5, Math.max(2, items.length + 1));');
  });
});
