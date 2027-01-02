// หน้า Home: ภาพรวมประจำวัน (รวมแผนงาน/กิจวัตร), สรุปพลังงาน และ Snapshot
import { state, getAuthEpoch, isAuthEpochCurrent, registerAccountResetHook } from './state.js';
import { isPreviewMode, guardPreviewWrite } from './preview.js';
import { $, esc, localDateStr, addDays, mondayOf, toast } from './util.js';
import { getTargets, getMeals } from './profile.js';
import { buildMealDonutParts } from './donutChart.js';
import { buildMealCaloriePieData, getMealPiePalette } from './foodCalculations.js';
import { CATEGORIES } from './categories.js';
import { reportRuntimeError } from './runtimeErrorMonitor.js';
import { iconSvg } from './icons.js';
import { getHomeShortcuts, readNavigationPreferences } from './navigation.js';
import { animateNumberTicker, bindChartInspector, openModal } from './ui.js';
import { createSubmitLock } from './batch.js';
import { createRecordRepository } from './repositories/recordRepository.js';

export const HOME_WIDGET_IDS = ['day-calendar', 'shortcuts', 'daily-overview', 'summary'];
export const HOME_WIDGET_DEFS = [
  { id: 'day-calendar', label: 'ปฏิทินและงานประจำวัน' },
  { id: 'shortcuts', label: 'ทางลัดที่ปักหมุด' },
  { id: 'daily-overview', label: 'สรุปภาพรวมวันนี้' },
  { id: 'summary', label: 'Health Snapshot · ภาพรวมสุขภาพ' }
];

const WIDGET_STORAGE_KEY = 'trackme_home_widgets:v1:';

export const DAILY_ENCOURAGEMENTS = [
  'ค่อย ๆ ไปตามจังหวะของตัวเองก็พอ',
  'ใส่ใจตัวเองวันละนิดก็เก่งมากแล้ว',
  'ทุกก้าวเล็ก ๆ วันนี้มีความหมายเสมอ',
  'ขอบคุณตัวเองที่คอยดูแลสุขภาพนะ',
  'เริ่มต้นวันอย่างสบายใจ ไม่ต้องรีบร้อน',
  'แค่ได้สังเกตตัวเองวันนี้ก็ดีมากแล้ว',
  'ดูแลใจและกายให้พอดีกับวันนี้',
  'จังหวะที่สม่ำเสมอดีกว่าความสมบูรณ์แบบ',
  'ให้กำลังใจตัวเองในทุกเรื่องเล็ก ๆ วันนี้',
  'พักเมื่อเหนื่อย แล้วค่อยเดินต่อนะ',
  'สุขภาพที่ดีเริ่มจากความใส่ใจในวันนี้',
  'ทำเท่าที่ไหว วันนี้คุณทำดีแล้ว',
  'บันทึกเล็ก ๆ วันนี้คือของขวัญให้ตัวเองในวันหน้า',
  'วันนี้ใจดีกับตัวเองอีกนิดนะ',
  'เลือกสิ่งดี ๆ ให้ร่างกายทีละมื้อก็พอ',
  'ไม่ว่าจะมากหรือน้อย แค่เริ่มดูแลตัวเองก็เก่งแล้ว',
  'อย่าลืมดื่มน้ำและพักสายตาระหว่างวันนะ',
  'ทุกวันที่ใส่ใจตัวเองคือกำไรของสุขภาพ',
  'ความคืบหน้าเล็กน้อยทุกวันรวมกันเป็นผลลัพธ์ใหญ่',
  'ฟังเสียงร่างกายของตัวเองให้มากขึ้นอีกนิดนะ',
  'ขอให้วันนี้เป็นอีกวันที่เบาสบายและลงตัว',
  'ไม่จำเป็นต้องเป๊ะทุกวัน แค่กลับมาดูแลตัวเองก็พอ',
  'พลังบวกเล็ก ๆ สร้างวันดี ๆ ได้เสมอ',
  'วันใหม่คือโอกาสดีที่จะดูแลตัวเองอีกครั้ง',
  'ยิ้มให้ตัวเองหน่อย วันนี้คุณกำลังทำได้ดี',
  'ก้าวไปข้างหน้าอย่างอ่อนโยนกับตัวเองนะ',
  'ร่างกายแข็งแรงขึ้นจากความสม่ำเสมอของคุณเอง',
  'วันนี้ดูแลตัวเองได้ดีนะ'
];

let go = () => {};
let plannerFeature = null;
let plannerLoadPromise = null;
let plannerSyncBound = false;
let remindersFeature = null;
let remindersLoadPromise = null;
let selectedHomeDate = localDateStr();
let calendarWindowStart = addDays(localDateStr(), -2);
const homeTaskLock = createSubmitLock();
let homeRepoPromise = null;
function loadHomeRepo() {
  if (!homeRepoPromise) {
    homeRepoPromise = import('./repositories/firestoreRecordStore.js')
      .then(({ firestoreRecordStore }) => createRecordRepository(firestoreRecordStore))
      .catch(error => {
        homeRepoPromise = null;
        throw error;
      });
  }
  return homeRepoPromise;
}

export function buildHomePlannerFallbackPayload(nextPlannerRaw, now = new Date()) {
  const payload = { ...nextPlannerRaw, updatedAt: now };
  if (typeof payload.altAnchor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(payload.altAnchor)) {
    delete payload.altAnchor;
  }
  return payload;
}

export async function persistHomePlannerState({
  uid,
  epoch,
  prevPlanner,
  nextPlannerRaw,
  curPlanner,
  plMod = null,
  loadRepo = loadHomeRepo,
  isCurrentEpoch = isAuthEpochCurrent,
  onApplied = () => {},
  onRollback = () => {}
}) {
  state.planner = nextPlannerRaw;
  onApplied();
  try {
    const payload = plMod?.buildPlannerPayload
      ? plMod.buildPlannerPayload(nextPlannerRaw, curPlanner)
      : buildHomePlannerFallbackPayload(nextPlannerRaw);
    const homeRepo = await loadRepo();
    if (!isCurrentEpoch(epoch, uid)) return { ok: false, stale: true };
    await homeRepo.upsert(uid, 'settings', 'planner', payload);
    if (!isCurrentEpoch(epoch, uid)) return { ok: false, stale: true };
    return { ok: true, payload };
  } catch (err) {
    if (isCurrentEpoch(epoch, uid)) {
      state.planner = prevPlanner;
      onRollback(err);
    }
    return { ok: false, error: err };
  }
}
const HOME_CAL_DAYS = 14;
const TH_SHORT_DOW = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];

function parseIsoDay(dateStr) {
  const [y, m, d] = String(dateStr || '').split('-').map(Number);
  if (!y || !m || !d) return new Date();
  return new Date(y, m - 1, d);
}

export function getHomeSelectedDate() {
  return selectedHomeDate;
}

export function setHomeSelectedDate(dateStr, { shiftWindow = true } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return;
  selectedHomeDate = dateStr;
  if (shiftWindow) {
    const end = addDays(calendarWindowStart, HOME_CAL_DAYS - 1);
    if (dateStr < calendarWindowStart || dateStr > end) {
      calendarWindowStart = addDays(dateStr, -2);
    }
  }
}

export function getHomeCalendarDays(startDate = calendarWindowStart, count = HOME_CAL_DAYS) {
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const date = addDays(startDate, i);
    const dt = parseIsoDay(date);
    out.push({
      date,
      dowLabel: TH_SHORT_DOW[dt.getDay()],
      dayNum: dt.getDate(),
      monthShort: dt.toLocaleDateString('th-TH', { month: 'short' })
    });
  }
  return out;
}

function fallbackRemindersForDate(dateStr) {
  const rows = [];
  const petName = id => (state.petProfiles || []).find(p => p.id === id)?.name || 'สัตว์เลี้ยง';
  for (const x of state.petCare || []) {
    if (x.recordKind === 'symptom' || x.paused) continue;
    const dueDate = x.nextDate || (x.done && x.dismissedFor === dateStr ? dateStr : null);
    if (dueDate !== dateStr) continue;
    rows.push({
      uidKey: `pet_care_records:${x.id}`,
      col: 'pet_care_records',
      id: x.id,
      date: dateStr,
      dueTime: x.dueTime || '',
      done: Boolean(x.done),
      isRecurring: Boolean((x.rule && x.rule.kind && x.rule.kind !== 'once') || Number(x.intervalDays) > 0 || Number(x.repeatMonths) > 0),
      iconKey: 'care',
      label: `${x.type || 'นัดสัตว์เลี้ยง'} · ${petName(x.petId)}`,
      detail: x.note || 'ตารางนัดและดูแล',
      canToggle: true
    });
  }
  for (const x of state.replacements || []) {
    if (x.paused) continue;
    const dueDate = x.nextDate || (x.done && x.dismissedFor === dateStr ? dateStr : null);
    if (dueDate !== dateStr) continue;
    rows.push({
      uidKey: `replacement_records:${x.id}`,
      col: 'replacement_records',
      id: x.id,
      date: dateStr,
      dueTime: x.dueTime || '',
      done: Boolean(x.done),
      isRecurring: Boolean((x.rule && x.rule.kind && x.rule.kind !== 'once') || Number(x.intervalDays) > 0 || Number(x.repeatMonths) > 0),
      iconKey: 'cycle',
      label: `${x.name || 'รายการเตือน'} · ${x.category || 'เปลี่ยนของ'}`,
      detail: x.note || 'บันทึกแจ้งเตือน',
      canToggle: true
    });
  }
  return rows;
}

function fallbackWeekCodeForDate(dateStr, altAnchor = '2026-01-05') {
  const anchorMon = mondayOf(/^\d{4}-\d{2}-\d{2}$/.test(String(altAnchor || '')) ? altAnchor : '2026-01-05');
  const targetMon = mondayOf(dateStr);
  const [ay, am, ad] = anchorMon.split('-').map(Number);
  const [ty, tm, td] = targetMon.split('-').map(Number);
  const diffDays = Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(ay, am - 1, ad)) / 86400000);
  const diffWeeks = Math.floor(diffDays / 7);
  return ((diffWeeks % 2) + 2) % 2 === 0 ? 'A' : 'B';
}

function fallbackRoutineAppliesToDate(r, dateStr, altAnchor, dow) {
  if (!r) return false;
  if (r.weekPattern === 'once') return r.date === dateStr;
  if (!Array.isArray(r.days) || !r.days.includes(dow)) return false;
  if (typeof r.weekStart === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.weekStart)) {
    return mondayOf(dateStr) === mondayOf(r.weekStart);
  }
  if (!r.weekPattern || r.weekPattern === 'every') return true;
  return r.weekPattern === fallbackWeekCodeForDate(dateStr, altAnchor);
}

function fallbackPlannerItemsForDate(dateStr) {
  const workouts = (state.workouts || [])
    .filter(w => w.date === dateStr)
    .map(w => ({
      kind: 'workout',
      id: w.id,
      title: w.title || w.type || 'ออกกำลังกาย',
      done: w.status !== 'planned',
      time: '',
      icon: '🏃‍♀️',
      sub: w.duration ? `${w.duration} นาที` : 'แผนออกกำลังกาย'
    }));
  const planner = state.planner || {};
  const doneSet = new Set(Array.isArray(planner.doneMap?.[dateStr]) ? planner.doneMap[dateStr] : []);
  const routines = Array.isArray(planner.routines) ? planner.routines : [];
  const moves = Array.isArray(planner.moves) ? planner.moves : [];
  const skips = Array.isArray(planner.skips) ? planner.skips : [];
  const skipSet = new Set(skips.filter(s => s?.date === dateStr).map(s => s.routineId));
  const movedAwaySet = new Set(moves.filter(m => m?.from === dateStr).map(m => m.routineId));
  const movedInMap = new Map(moves.filter(m => m?.to === dateStr).map(m => [m.routineId, m.from]));
  const dow = (parseIsoDay(dateStr).getDay() + 6) % 7;
  const matched = [];
  const seen = new Set();
  for (const r of routines) {
    if (!r?.id || seen.has(r.id) || skipSet.has(r.id)) continue;
    const movedFrom = movedInMap.get(r.id) || '';
    const nativeHere = fallbackRoutineAppliesToDate(r, dateStr, planner.altAnchor, dow) && !movedAwaySet.has(r.id);
    if (!nativeHere && !movedFrom) continue;
    seen.add(r.id);
    matched.push({
      kind: 'routine',
      id: r.id,
      title: r.title || 'กิจกรรม',
      done: doneSet.has(r.id),
      time: r.time || '',
      icon: r.icon || '✨',
      sub: movedFrom
        ? 'ย้ายวันมา'
        : r.weekPattern === 'once'
          ? 'เฉพาะวันนี้'
          : r.weekStart
            ? 'สัปดาห์นี้'
            : r.weekPattern === 'A'
              ? 'สลับสัปดาห์ (รอบ A)'
              : r.weekPattern === 'B'
                ? 'สลับสัปดาห์ (รอบ B)'
                : 'ประจำสัปดาห์'
    });
  }
  return [...workouts, ...matched];
}

export function buildHomeDayEntries(dateStr, { reminders = null, plannerItems = null } = {}) {
  const remList = reminders !== null
    ? reminders
    : (remindersFeature?.dailyItemsForDate ? remindersFeature.dailyItemsForDate(dateStr) : fallbackRemindersForDate(dateStr));
  const plList = plannerItems !== null
    ? plannerItems
    : (plannerFeature?.itemsForDate ? plannerFeature.itemsForDate(dateStr) : fallbackPlannerItemsForDate(dateStr));

  const entries = [];
  for (const r of remList || []) {
    entries.push({
      key: r.uidKey || `rem:${r.col}:${r.id}`,
      source: 'reminder',
      col: r.col,
      id: r.id,
      date: dateStr,
      title: r.label || r.title || 'แจ้งเตือน',
      subtitle: r.detail || '',
      dueTime: r.dueTime || '',
      done: Boolean(r.done),
      isRecurring: Boolean(r.isRecurring),
      canToggle: r.canToggle !== false && r.col !== 'period' && r.col !== 'tracked_products',
      iconKey: r.iconKey || 'notifications',
      icon: ''
    });
  }
  for (const p of plList || []) {
    entries.push({
      key: `${p.kind}:${p.id}`,
      source: p.kind,
      col: p.kind === 'workout' ? 'workout_records' : 'planner',
      id: p.id,
      date: dateStr,
      title: p.title || (p.kind === 'workout' ? 'ออกกำลังกาย' : 'กิจกรรม'),
      subtitle: p.sub || (p.kind === 'workout' ? 'แผนออกกำลังกาย' : 'กิจวัตรประจำวัน'),
      dueTime: p.time || '',
      done: Boolean(p.done),
      isRecurring: false,
      canToggle: true,
      iconKey: p.kind === 'workout' ? 'workout' : 'planner',
      icon: p.icon || ''
    });
  }

  entries.sort((a, b) => {
    const tA = a.dueTime || '99:99';
    const tB = b.dueTime || '99:99';
    return tA.localeCompare(tB) || String(a.title).localeCompare(String(b.title), 'th');
  });

  const pending = entries.filter(e => !e.done);
  const completed = entries.filter(e => e.done);
  return { entries, pending, completed };
}

function ensureHomeRemindersLoaded() {
  if (remindersFeature) return Promise.resolve(remindersFeature);
  if (!remindersLoadPromise) {
    const uid = state.uid;
    const epoch = getAuthEpoch();
    remindersLoadPromise = import('./reminders.js')
      .then(mod => {
        remindersFeature = mod;
        if (isAuthEpochCurrent(epoch, uid) && $('#home-day-section')) renderHomeDayOverview();
        return mod;
      })
      .catch(() => {
        remindersLoadPromise = null;
        return null;
      });
  }
  return remindersLoadPromise;
}

export function getHomeWidgetConfig() {
  let raw = null;
  if (state.uid && typeof localStorage !== 'undefined') {
    try {
      const stored = localStorage.getItem(WIDGET_STORAGE_KEY + state.uid);
      if (stored) raw = JSON.parse(stored);
    } catch { raw = null; }
  }
  raw ||= state.homeWidgets || state.profile?.homeWidgets || null;
  const hiddenSet = new Set(Array.isArray(raw?.hidden) ? raw.hidden.filter(id => HOME_WIDGET_IDS.includes(id)) : []);
  const requestedOrder = Array.isArray(raw?.order) ? [...new Set(raw.order.filter(id => HOME_WIDGET_IDS.includes(id)))] : [];
  const order = [...requestedOrder, ...HOME_WIDGET_IDS.filter(id => !requestedOrder.includes(id))];
  const validShortcuts = new Set(CATEGORIES.flatMap(category => [category.key, category.tab]));
  const pinnedShortcuts = Array.isArray(raw?.pinnedShortcuts)
    ? [...new Set(raw.pinnedShortcuts.filter(item => validShortcuts.has(item)))]
    : [];
  return { order, hidden: hiddenSet, pinnedShortcuts };
}

export function saveHomeWidgetConfig(config) {
  if (!state.uid || typeof localStorage === 'undefined') return false;
  const requestedOrder = Array.isArray(config?.order) ? [...new Set(config.order.filter(id => HOME_WIDGET_IDS.includes(id)))] : [];
  const validShortcuts = new Set(CATEGORIES.flatMap(category => [category.key, category.tab]));
  const safe = {
    order: [...requestedOrder, ...HOME_WIDGET_IDS.filter(id => !requestedOrder.includes(id))],
    hidden: [...new Set(Array.isArray(config?.hidden) ? config.hidden.filter(id => HOME_WIDGET_IDS.includes(id)) : [])],
    pinnedShortcuts: Array.isArray(config?.pinnedShortcuts)
      ? [...new Set(config.pinnedShortcuts.filter(item => validShortcuts.has(item)))]
      : []
  };
  try {
    localStorage.setItem(WIDGET_STORAGE_KEY + state.uid, JSON.stringify(safe));
  } catch {
    return false;
  }
  state.homeWidgets = safe;
  if (typeof document !== 'undefined') renderHome();
  return true;
}

export function resetHomePlannerToToday() {
  const today = localDateStr();
  selectedHomeDate = today;
  calendarWindowStart = addDays(today, -2);
  plannerFeature?.resetPlannerToToday?.();
}

export function resetHomePlannerState() {
  const today = localDateStr();
  selectedHomeDate = today;
  calendarWindowStart = addDays(today, -2);
  homeTaskLock.clear();
}

registerAccountResetHook(resetHomePlannerState);

export function ensureHomePlannerLoaded() {
  if (plannerFeature) {
    plannerFeature.setPlannerGo?.(go);
    plannerFeature.setPlannerSelectedDate?.(selectedHomeDate);
    return Promise.resolve(plannerFeature);
  }
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!plannerLoadPromise) {
    plannerLoadPromise = import('./planner.js')
      .then(module => {
        plannerFeature = module;
        module.setPlannerGo?.(go);
        module.setPlannerSelectedDate?.(selectedHomeDate);
        if (isAuthEpochCurrent(epoch, uid) && $('#home-day-section')) renderHomeDayOverview();
        return module;
      })
      .catch(error => {
        plannerLoadPromise = null;
        reportRuntimeError(error, { category: 'chunk', source: 'feature-load' });
        return null;
      });
  }
  return plannerLoadPromise;
}

const num = v => (Number.isFinite(+v) ? +v : 0);
const hasNum = v => v !== null && v !== undefined && v !== '' && Number.isFinite(+v);

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return 'ราตรีสวัสดิ์';
  if (h < 12) return 'อรุณสวัสดิ์';
  if (h < 17) return 'สวัสดีตอนบ่าย';
  if (h < 20) return 'สวัสดีตอนเย็น';
  return 'ราตรีสวัสดิ์';
}

export function dailyEncouragementForDate(dateStr) {
  const s = String(dateStr || '');
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return DAILY_ENCOURAGEMENTS[(h >>> 0) % DAILY_ENCOURAGEMENTS.length];
}

function dailyOverviewSubtitle(pct, hasFood, goal) {
  if (!hasFood) return 'จดมื้อแรกของวัน แล้วค่อย ๆ ดูแลตัวเองไปด้วยกัน';
  if (!goal) return 'ตั้งเป้าหมายพลังงานเพิ่มได้ในหน้าตั้งค่า เพื่อให้สรุปตรงกับคุณมากขึ้น';
  if (pct < 40) return 'ค่อย ๆ จดมื้ออาหารให้ครบตามจังหวะของวันนะ';
  if (pct <= 100) return 'พลังงานอยู่ในช่วงเป้าหมายที่ตั้งไว้';
  return 'พลังงานวันนี้สูงกว่าเป้าหมายที่ตั้งไว้เล็กน้อย ใช้ดูเป็นข้อมูลภาพรวมได้';
}

function buildDailyOverviewHtml(today, foods, targets) {
  const foodLoaded = !!state.loaded?.todayFood;
  const isFoodLoading = !foodLoaded && foods.length === 0;
  const sum = k => foods.reduce((a, i) => a + num(i[k]), 0);
  const kcal = Math.round(sum('calories'));
  const goal = num(targets.kcal) || 0;
  const pct = goal ? Math.round((kcal / goal) * 100) : 0;
  const left = goal - kcal;
  const title = dailyEncouragementForDate(today);
  const subtitle = isFoodLoading
    ? 'กำลังโหลดข้อมูลมื้ออาหารของวันนี้...'
    : dailyOverviewSubtitle(pct, foods.length > 0, goal);

  const pie = buildMealCaloriePieData(foods, getMeals(), getMealPiePalette());
  const donut = buildMealDonutParts({
    slices: pie.slices,
    totalKcal: pie.totalKcal,
    targetKcal: goal,
    hasData: !isFoodLoading && foods.length > 0 && pie.totalKcal > 0,
    isLoading: isFoodLoading
  });

  const macroTile = (tone, label, v, g, unit = 'g', warnOver = false) => {
    const hasGoal = hasNum(g) && num(g) > 0;
    const goalNum = num(g);
    const p = hasGoal ? Math.min(100, Math.round((v / goalNum) * 100)) : 0;
    const isOver = warnOver && hasGoal && v > goalNum;
    const formattedVal = unit === 'mg' ? Math.round(v).toLocaleString() : Number(v.toFixed(1));
    const formattedGoal = unit === 'mg' ? goalNum.toLocaleString() : goalNum;
    return `
      <div class="hx-macro ${tone}${isOver ? ' is-over' : ''}">
        <div class="hx-macro-head">
          <span class="hx-macro-label">${label}</span>
          <span class="hx-macro-value tabular-nums">${foods.length ? formattedVal : '—'}<small>${hasGoal ? ` / ${formattedGoal} ${unit}` : ''}</small></span>
        </div>
        <span class="hx-macro-bar" aria-hidden="true"><span style="width:${p}%"></span></span>
      </div>`;
  };

  const sugarVal = Number(sum('sugar').toFixed(1));
  const sodiumVal = Math.round(sum('sodium')).toLocaleString();
  const sugarSodiumOver = foods.length > 0 && (sum('sugar') > 36 || sum('sodium') > 2300);

  return `
    <section class="hx-hero" aria-label="สรุปประจำวัน">
      <div class="hx-hero-grid">
        <div class="hx-hero-copy">
          <h2 class="hx-hero-title">${esc(title)}</h2>
          <p class="hx-hero-sub">${esc(subtitle)}</p>
          <button type="button" data-go="food" class="hx-hero-kcal tabular-nums">
            ${isFoodLoading
              ? '<span>กำลังโหลด...</span>'
              : `<b id="home-kcal-ticker">${kcal.toLocaleString()}</b><span>${goal ? ` / ${goal.toLocaleString()} kcal` : (foods.length ? ' kcal' : ' kcal · ยังไม่มีรายการวันนี้')}</span>`}
          </button>
          ${goal
            ? (isFoodLoading
              ? `<p class="hx-hero-left tabular-nums">เป้าหมายวันนี้ ${goal.toLocaleString()} kcal</p>`
              : `<p class="hx-hero-left tabular-nums ${left < 0 ? 'is-over' : ''}">${left >= 0 ? `เหลืออีก ${Math.round(left).toLocaleString()} kcal` : `เกินเป้า ${Math.round(-left).toLocaleString()} kcal`}</p>`)
            : `<button type="button" data-go="settings" class="hx-hero-left is-link">ยังไม่ได้ตั้งเป้าหมายพลังงาน · แตะเพื่อตั้งค่า</button>`}
        </div>
        <div class="hx-hero-ring">
          ${donut.ringHtml}
        </div>
        <div class="hx-macros">
          ${macroTile('is-protein', 'โปรตีน', sum('protein'), targets.protein)}
          ${macroTile('is-carb', 'คาร์บ', sum('carbs'), targets.carbs)}
          ${macroTile('is-fat', 'ไขมัน', sum('fat'), targets.fat)}
          <div class="hx-macro is-sugar-sodium${sugarSodiumOver ? ' is-over' : ''}" title="เกณฑ์แนะนำ: น้ำตาล ≤ 36g · โซเดียม ≤ 2,300mg">
            <div class="hx-macro-head">
              <span class="hx-macro-label">น้ำตาล · โซเดียม</span>
              <span class="hx-macro-value tabular-nums">${foods.length ? `${sugarVal}g · ${sodiumVal}mg` : '—'}</span>
            </div>
            <span class="hx-macro-note">เฉพาะรายการที่ระบุ</span>
          </div>
        </div>
      </div>
      ${!isFoodLoading && foods.length > 0 && pie.totalKcal > 0 && donut.legendHtml ? `<div class="hx-hero-legend">${donut.legendHtml}</div>` : ''}
    </section>`;
}

function renderHomeDayTaskRow(item) {
  const checked = item.done;
  const isReminder = item.source === 'reminder';
  const timeBadge = item.dueTime
    ? `<span class="hx-task-time tabular-nums">${esc(item.dueTime)}</span>`
    : (isReminder ? `<span class="hx-task-tag">ทั้งวัน</span>` : '');
  const sourceBadge = isReminder
    ? `<span class="hx-task-tag is-reminder">แจ้งเตือน</span>`
    : '';
  const recurBadge = item.isRecurring
    ? `<span class="hx-task-tag">ทำซ้ำ</span>`
    : '';
  const iconLead = item.icon ? `<span class="hx-task-emoji" aria-hidden="true">${esc(item.icon)}</span> ` : '';
  const reminderLead = isReminder
    ? `<span class="hx-task-dot is-reminder" aria-hidden="true" title="แจ้งเตือน">${iconSvg(item.iconKey || 'notifications', { size: 14 })}</span>`
    : '';
  const taskActionKey = `${item.source}:${item.date}:${item.id}`;
  const rowActions = item.source === 'routine'
    ? `<div class="hx-task-actions">
        <button type="button" class="hx-task-menu-btn" data-home-task-menu-btn="${esc(taskActionKey)}" aria-haspopup="menu" aria-expanded="false" aria-label="ตัวเลือกสำหรับ ${esc(item.title)}"><span class="text-lg leading-none font-bold" aria-hidden="true">⋯</span></button>
        <div class="hx-task-menu hidden" role="menu" aria-label="ตัวเลือกงาน">
          <button type="button" role="menuitem" class="hx-task-act-btn" data-home-task-edit="${esc(taskActionKey)}">${iconSvg('edit-square', { size: 15 })}<span>แก้ไข</span></button>
          <button type="button" role="menuitem" class="hx-task-act-btn" data-home-task-move="${esc(taskActionKey)}">${iconSvg('swap', { size: 15 })}<span>ย้ายวัน</span></button>
          <button type="button" role="menuitem" class="hx-task-act-btn is-del" data-home-task-del="${esc(taskActionKey)}">${iconSvg('trash', { size: 15 })}<span>ลบ</span></button>
        </div>
      </div>`
    : item.source === 'workout'
      ? `<div class="hx-task-actions">
          <button type="button" class="hx-task-menu-btn" data-home-task-menu-btn="${esc(taskActionKey)}" aria-haspopup="menu" aria-expanded="false" aria-label="ตัวเลือกสำหรับ ${esc(item.title)}"><span class="text-lg leading-none font-bold" aria-hidden="true">⋯</span></button>
          <div class="hx-task-menu hidden" role="menu" aria-label="ตัวเลือกการฝึก">
            <button type="button" role="menuitem" class="hx-task-act-btn" data-home-task-edit="${esc(taskActionKey)}">${iconSvg('edit-square', { size: 15 })}<span>แก้ไข</span></button>
            <button type="button" role="menuitem" class="hx-task-act-btn" data-home-task-move="${esc(taskActionKey)}">${iconSvg('swap', { size: 15 })}<span>ย้ายวัน</span></button>
          </div>
        </div>`
      : '';

  if (!item.canToggle) {
    return `<li class="hx-task-row is-readonly${isReminder ? ' is-reminder' : ''}">
      <span class="hx-task-dot${isReminder ? ' is-reminder' : ''}" aria-hidden="true">${iconSvg(item.iconKey || 'notifications', { size: 15 })}</span>
      <div class="hx-task-body">
        <div class="hx-task-title-line">
          <span class="hx-task-title">${iconLead}${esc(item.title)}</span>
          ${sourceBadge}${timeBadge}${recurBadge}
        </div>
        ${item.subtitle ? `<p class="hx-task-sub">${esc(item.subtitle)}</p>` : ''}
      </div>
    </li>`;
  }
  return `<li class="hx-task-row${checked ? ' is-done' : ''}${isReminder && !checked ? ' is-reminder' : ''}">
    <label class="hx-task-check-wrap">
      <input
        type="checkbox"
        class="hx-task-check"
        data-home-task-toggle="${esc(item.key)}"
        data-home-task-source="${esc(item.source)}"
        data-home-task-col="${esc(item.col)}"
        data-home-task-id="${esc(item.id)}"
        data-home-task-date="${esc(item.date)}"
        ${checked ? 'checked' : ''}
        aria-label="${checked ? 'ยกเลิกทำเสร็จ' : 'ทำเครื่องหมายเสร็จ'}: ${esc(item.title)}"
      >
    </label>
    ${reminderLead}
    <div class="hx-task-body">
      <div class="hx-task-title-line">
        <span class="hx-task-title">${iconLead}${esc(item.title)}</span>
        ${sourceBadge}${timeBadge}${recurBadge}
      </div>
      ${item.subtitle ? `<p class="hx-task-sub">${esc(item.subtitle)}</p>` : ''}
    </div>
    ${rowActions}
  </li>`;
}

export function buildHomeDayMarks(info) {
  const pending = info?.pending || [];
  const completed = info?.completed || [];
  const hasPendingReminder = pending.some(e => e.source === 'reminder');
  const hasPendingTask = pending.some(e => e.source !== 'reminder');
  const hasDoneOnly = pending.length === 0 && completed.length > 0;
  return { hasPendingReminder, hasPendingTask, hasDoneOnly };
}

function hasRecordedPeriodOnDate(dateStr, periodRecords = state.period) {
  if (!dateStr || !Array.isArray(periodRecords)) return false;
  return periodRecords.some(p => {
    if (!p?.start) return false;
    const end = p.end && p.end >= p.start ? p.end : p.start;
    return dateStr >= p.start && dateStr <= end;
  });
}

export function buildHomeDayCategoryMarks(info, dateStr = '', periodRecords = state.period) {
  const pending = info?.pending || [];
  const completed = info?.completed || [];
  const entries = info?.entries || [...pending, ...completed];
  const isRem = e => e.source === 'reminder' && e.col !== 'period';
  const isWorkout = e => e.source === 'workout';
  const isPeriodEntry = e => e.col === 'period';
  const isTask = e => !isRem(e) && !isWorkout(e) && !isPeriodEntry(e);

  const hasPendingReminder = pending.some(isRem);
  const hasDoneReminder = completed.some(isRem);
  const hasPendingTask = pending.some(isTask);
  const hasDoneTask = completed.some(isTask);
  const hasPendingWorkout = pending.some(isWorkout);
  const hasDoneWorkout = completed.some(isWorkout);

  const hasReminder = hasPendingReminder;
  const hasTask = hasPendingTask;
  const hasWorkout = hasPendingWorkout;
  const hasPeriod = entries.some(isPeriodEntry) || (Boolean(dateStr) && hasRecordedPeriodOnDate(dateStr, periodRecords));
  const isAllDone = pending.length === 0 && completed.length > 0;

  const reminderState = hasPendingReminder ? 'pending' : (hasDoneReminder ? 'done' : null);
  const taskState = hasPendingTask ? 'pending' : (hasDoneTask ? 'done' : null);
  const workoutState = hasPendingWorkout ? 'pending' : (hasDoneWorkout ? 'done' : null);

  return {
    hasReminder,
    hasTask,
    hasWorkout,
    hasPeriod,
    isAllDone,
    reminderState,
    taskState,
    workoutState
  };
}

function entryDotClass(item) {
  if (item?.done) return 'is-done is-solid';
  if (item?.col === 'period') return 'is-period is-solid';
  if (item?.source === 'reminder') return 'is-reminder is-pending-ring';
  if (item?.source === 'workout') return 'is-workout is-pending-ring';
  return 'is-task is-pending-ring';
}

function renderHomeCalendarLegend() {
  return `<div class="hx-cal-legend" aria-label="คำอธิบายสัญลักษณ์ปฏิทิน">
    <span class="hx-cal-legend-item"><span class="hx-cal-dot is-neutral is-pending-ring" aria-hidden="true"></span>ยังค้าง</span>
    <span aria-hidden="true">·</span>
    <span class="hx-cal-legend-item"><span class="hx-cal-dot is-neutral is-solid" aria-hidden="true"></span>เสร็จแล้ว</span>
  </div>`;
}

function renderHomeDayDots(info, dateStr = '') {
  const { taskState, workoutState, hasPeriod } = buildHomeDayCategoryMarks(info, dateStr);
  const dots = [];
  if (taskState) dots.push(`<span class="hx-cal-dot is-task ${taskState === 'pending' ? 'is-pending-ring' : 'is-solid'}" aria-hidden="true"></span>`);
  if (workoutState) dots.push(`<span class="hx-cal-dot is-workout ${workoutState === 'pending' ? 'is-pending-ring' : 'is-solid'}" aria-hidden="true"></span>`);
  if (hasPeriod) dots.push('<span class="hx-cal-dot is-period is-solid" aria-hidden="true"></span>');
  if (!dots.length) return '<span class="hx-cal-dots" aria-hidden="true"><span class="hx-cal-dot"></span></span>';
  return `<span class="hx-cal-dots" aria-hidden="true">${dots.join('')}</span>`;
}

export function buildHomeCalendarMonth(year, month, today = localDateStr()) {
  const first = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const days = [];
  let pendingReminders = 0;
  let pendingTasks = 0;
  let completedCount = 0;
  for (let d = 1; d <= daysInMonth; d += 1) {
    const date = localDateStr(new Date(year, month, d));
    const info = buildHomeDayEntries(date);
    const marks = buildHomeDayMarks(info);
    const remCount = info.pending.filter(e => e.source === 'reminder').length;
    const taskCount = info.pending.filter(e => e.source !== 'reminder').length;
    pendingReminders += remCount;
    pendingTasks += taskCount;
    completedCount += info.completed.length;
    days.push({
      date,
      dayNum: d,
      isToday: date === today,
      info,
      marks,
      pendingReminders: remCount,
      pendingTasks: taskCount
    });
  }
  return {
    year,
    month,
    firstWeekday: first.getDay(),
    monthTitle: first.toLocaleDateString('th-TH', { month: 'long', year: 'numeric' }),
    pendingReminders,
    pendingTasks,
    completedCount,
    days
  };
}

export function formatHomeCalendarJumpLabel(previewDate, today = localDateStr()) {
  return previewDate === today ? 'ดูวันนี้' : 'ดูวันที่นี้';
}

export function openHomeCalendarModal(initialDate = selectedHomeDate) {
  const initObj = parseIsoDay(initialDate || localDateStr());
  let viewYear = initObj.getFullYear();
  let viewMonth = initObj.getMonth();
  let previewDate = /^\d{4}-\d{2}-\d{2}$/.test(String(initialDate || '')) ? initialDate : localDateStr();
  const today = localDateStr();

  const m = openModal(`
    <div class="space-y-3.5">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <h3 class="text-base font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('planner', { size: 18, className: 'text-brand' })}<span>ปฏิทินภาพรวม</span></h3>
          <p class="text-xs text-slate-500 mt-0.5">ดูแจ้งเตือน งาน กิจวัตร และแผนออกกำลังกายทั้งเดือน</p>
        </div>
        <button type="button" data-home-mcal-close class="tm-modal-close shrink-0" aria-label="ปิดปฏิทิน">${iconSvg('close', { size: 18 })}</button>
      </div>
      <div id="home-mcal-stats" class="flex flex-wrap items-center gap-1.5 text-xs tabular-nums"></div>
      <div class="hx-cal-header">
        <h4 id="home-mcal-title" class="font-bold text-slate-800 text-sm sm:text-base"></h4>
        <div class="hx-cal-nav">
          <button type="button" id="home-mcal-now" class="hx-cal-today">เดือนนี้</button>
          <button type="button" id="home-mcal-prev" class="hx-cal-arrow" aria-label="เดือนก่อน">${iconSvg('chevron-left', { size: 15 })}</button>
          <button type="button" id="home-mcal-next" class="hx-cal-arrow" aria-label="เดือนถัดไป">${iconSvg('chevron-right', { size: 15 })}</button>
        </div>
      </div>
      <div class="grid grid-cols-7 gap-1 text-center text-xs text-slate-500 font-medium">${['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'].map(d => `<div>${d}</div>`).join('')}</div>
      <div id="home-mcal-grid" class="grid grid-cols-7 gap-1 tabular-nums" role="grid" aria-label="ปฏิทินภาพรวมรายเดือน"></div>
      ${renderHomeCalendarLegend()}
      <div id="home-mcal-preview" class="rounded-2xl border border-slate-200 bg-slate-50/90 p-3 space-y-2"></div>
    </div>`, { size: 'md' });

  const renderModalMonth = () => {
    const data = buildHomeCalendarMonth(viewYear, viewMonth, today);
    const titleEl = $('#home-mcal-title', m.el);
    if (titleEl) titleEl.textContent = data.monthTitle;
    const nowBtn = $('#home-mcal-now', m.el);
    if (nowBtn) {
      const now = new Date();
      nowBtn.classList.toggle('hidden', data.year === now.getFullYear() && data.month === now.getMonth());
    }
    const statsEl = $('#home-mcal-stats', m.el);
    if (statsEl) {
      let pendingWorkouts = 0;
      let pendingPlainTasks = 0;
      let pendingPlainRem = 0;
      let periodDays = 0;
      for (const day of data.days) {
        pendingPlainRem += day.info.pending.filter(e => e.source === 'reminder' && e.col !== 'period').length;
        pendingPlainTasks += day.info.pending.filter(e => e.source !== 'reminder' && e.source !== 'workout' && e.col !== 'period').length;
        pendingWorkouts += day.info.pending.filter(e => e.source === 'workout').length;
        if (buildHomeDayCategoryMarks(day.info, day.date).hasPeriod) periodDays += 1;
      }
      const statChips = [
        `<span class="hx-mcal-stat is-reminder">แจ้งเตือน <b>${pendingPlainRem}</b></span>`,
        `<span class="hx-mcal-stat is-task">งาน <b>${pendingPlainTasks}</b></span>`,
        `<span class="hx-mcal-stat is-workout">ออกกำลัง <b>${pendingWorkouts}</b></span>`
      ];
      if (periodDays) statChips.push(`<span class="hx-mcal-stat is-period">ประจำเดือน <b>${periodDays} วัน</b></span>`);
      statChips.push(`<span class="hx-mcal-stat is-done">เสร็จแล้ว <b>${data.completedCount}</b></span>`);
      statsEl.innerHTML = statChips.join('');
    }
    const gridEl = $('#home-mcal-grid', m.el);
    if (gridEl) {
      const blanks = '<div></div>'.repeat(data.firstWeekday);
      const cells = data.days.map(day => {
        const isSel = day.date === previewDate;
        const catMarks = buildHomeDayCategoryMarks(day.info, day.date);
        const cls = ['hx-mcal-day', day.isToday ? 'is-today' : '', catMarks.isAllDone ? 'is-all-done' : '', isSel ? 'is-selected' : ''].filter(Boolean).join(' ');
        const descParts = [];
        if (catMarks.hasReminder) descParts.push(`แจ้งเตือน ${day.info.pending.filter(e => e.source === 'reminder' && e.col !== 'period').length}`);
        if (catMarks.hasTask) descParts.push(`งาน ${day.info.pending.filter(e => e.source !== 'reminder' && e.source !== 'workout' && e.col !== 'period').length}`);
        if (catMarks.hasWorkout) descParts.push(`ออกกำลัง ${day.info.pending.filter(e => e.source === 'workout').length}`);
        if (catMarks.hasPeriod) descParts.push('ประจำเดือน');
        if (day.info.completed.length) descParts.push(`เสร็จ ${day.info.completed.length}`);
        return `<button type="button" class="${cls}" data-home-mcal-day="${day.date}" aria-pressed="${isSel ? 'true' : 'false'}" aria-label="${esc(parseIsoDay(day.date).toLocaleDateString('th-TH', { day: 'numeric', month: 'long' }))}${descParts.length ? ` (${esc(descParts.join(', '))})` : ''}">
          ${catMarks.reminderState ? `<span class="hx-cal-corner-dot ${catMarks.reminderState === 'pending' ? 'is-pending-ring' : 'is-solid'}" aria-hidden="true"></span>` : ''}
          <span class="hx-mcal-num">${day.dayNum}</span>
          ${renderHomeDayDots(day.info, day.date)}
        </button>`;
      }).join('');
      gridEl.innerHTML = blanks + cells;
    }

    const previewEl = $('#home-mcal-preview', m.el);
    if (previewEl) {
      const dtLabel = previewDate === today
        ? `วันนี้ · ${parseIsoDay(previewDate).toLocaleDateString('th-TH', { day: 'numeric', month: 'long' })}`
        : parseIsoDay(previewDate).toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'long' });
      const info = buildHomeDayEntries(previewDate);
      const listHtml = info.entries.length
        ? `<ul class="space-y-1.5 max-h-44 overflow-y-auto">${info.entries.map(item => `
            <li class="flex items-center gap-2 text-xs rounded-xl bg-white border ${item.done ? 'border-emerald-200/80 opacity-80' : item.col === 'period' ? 'border-pink-200' : item.source === 'reminder' ? 'border-orange-200' : item.source === 'workout' ? 'border-teal-200' : 'border-slate-200/90'} px-2.5 py-2">
              <span class="hx-cal-dot shrink-0 ${entryDotClass(item)}" aria-hidden="true"></span>
              <span class="min-w-0 flex-1 truncate font-medium ${item.done ? 'line-through text-slate-500' : 'text-slate-800'}">${item.icon ? `${esc(item.icon)} ` : ''}${esc(item.title)}</span>
              ${item.source === 'reminder' && item.col !== 'period' ? '<span class="hx-task-tag is-reminder shrink-0">แจ้งเตือน</span>' : ''}
              ${item.dueTime ? `<span class="hx-task-time shrink-0 tabular-nums">${esc(item.dueTime)}</span>` : ''}
            </li>`).join('')}</ul>`
        : `<p class="text-xs text-slate-500">ไม่มีงานหรือแจ้งเตือนในวันนี้</p>`;
      previewEl.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="min-w-0">
            <p class="text-xs font-bold text-slate-800">${esc(dtLabel)}</p>
            <p class="text-[11px] text-slate-500 tabular-nums">${info.entries.length ? `ค้าง ${info.pending.length} · เสร็จ ${info.completed.length}` : 'ว่าง'}</p>
          </div>
          <button type="button" data-home-mcal-jump="${esc(previewDate)}" class="btn btn-primary btn-sm min-h-[44px]">${iconSvg('arrow-right', { size: 14 })}<span>${esc(formatHomeCalendarJumpLabel(previewDate, today))}</span></button>
        </div>
        ${listHtml}`;
    }
  };

  renderModalMonth();

  m.el.addEventListener('click', e => {
    if (e.target.closest('[data-home-mcal-close]')) {
      m.close();
      return;
    }
    if (e.target.closest('#home-mcal-prev')) {
      const d = new Date(viewYear, viewMonth - 1, 1);
      viewYear = d.getFullYear();
      viewMonth = d.getMonth();
      renderModalMonth();
      return;
    }
    if (e.target.closest('#home-mcal-next')) {
      const d = new Date(viewYear, viewMonth + 1, 1);
      viewYear = d.getFullYear();
      viewMonth = d.getMonth();
      renderModalMonth();
      return;
    }
    if (e.target.closest('#home-mcal-now')) {
      const now = new Date();
      viewYear = now.getFullYear();
      viewMonth = now.getMonth();
      previewDate = today;
      renderModalMonth();
      return;
    }
    const dayBtn = e.target.closest('[data-home-mcal-day]');
    if (dayBtn) {
      previewDate = dayBtn.dataset.homeMcalDay;
      renderModalMonth();
      return;
    }
    const jumpBtn = e.target.closest('[data-home-mcal-jump]');
    if (jumpBtn) {
      const target = jumpBtn.dataset.homeMcalJump;
      setHomeSelectedDate(target, { shiftWindow: true });
      plannerFeature?.setPlannerSelectedDate?.(target);
      renderHomeDayOverview();
      m.close();
    }
  });
}

export function renderHomeDayOverview() {
  const el = typeof document !== 'undefined' ? $('#home-day-section') : null;
  if (!el) return;
  const today = localDateStr();
  const days = getHomeCalendarDays(calendarWindowStart, HOME_CAL_DAYS);
  const activeDateObj = parseIsoDay(selectedHomeDate);
  const activeLabel = selectedHomeDate === today
    ? `วันนี้ · ${activeDateObj.toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })}`
    : activeDateObj.toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short' });

  const { pending, completed, entries } = buildHomeDayEntries(selectedHomeDate);
  const dayPillsHtml = days.map(day => {
    const info = buildHomeDayEntries(day.date);
    const catMarks = buildHomeDayCategoryMarks(info, day.date);
    const remCount = info.pending.filter(e => e.source === 'reminder' && e.col !== 'period').length;
    const taskCount = info.pending.filter(e => e.source !== 'reminder' && e.source !== 'workout' && e.col !== 'period').length;
    const workoutCount = info.pending.filter(e => e.source === 'workout').length;
    const isActive = day.date === selectedHomeDate;
    const isToday = day.date === today;
    const ariaParts = [];
    if (remCount) ariaParts.push(`แจ้งเตือน ${remCount}`);
    if (taskCount) ariaParts.push(`งาน ${taskCount}`);
    if (workoutCount) ariaParts.push(`ออกกำลัง ${workoutCount}`);
    if (catMarks.hasPeriod) ariaParts.push('ประจำเดือน');
    if (info.completed.length) ariaParts.push(`เสร็จ ${info.completed.length}`);
    return `<button
      type="button"
      class="tm-day-pill hx-cal-pill${isToday ? ' is-today' : ''}${catMarks.isAllDone ? ' is-all-done' : ''}${isActive ? ' is-active' : ''}"
      data-home-cal-date="${day.date}"
      aria-pressed="${isActive ? 'true' : 'false'}"
      aria-label="${esc(day.dowLabel)} ${day.dayNum} ${esc(day.monthShort)}${ariaParts.length ? ` (${esc(ariaParts.join(', '))})` : ''}"
    >
      ${catMarks.reminderState ? `<span class="hx-cal-corner-dot ${catMarks.reminderState === 'pending' ? 'is-pending-ring' : 'is-solid'}" aria-hidden="true"></span>` : ''}
      <span class="tm-day-dow">${esc(day.dowLabel)}</span>
      <span class="tm-day-num tabular-nums">${day.dayNum}</span>
      ${renderHomeDayDots(info, day.date)}
    </button>`;
  }).join('');

  const pendingHtml = pending.length
    ? `<div class="hx-task-group">
        <div class="hx-task-group-head">
          <span>รอดำเนินการ</span>
          <span class="hx-task-count tabular-nums">${pending.length}</span>
        </div>
        <ul class="hx-task-list" aria-label="รายการที่รอดำเนินการ">${pending.map(renderHomeDayTaskRow).join('')}</ul>
      </div>`
    : '';

  const completedHtml = completed.length
    ? `<div class="hx-task-group hx-task-group--done">
        <div class="hx-task-group-head">
          <span>เสร็จแล้ว</span>
          <span class="hx-task-count tabular-nums">${completed.length}</span>
        </div>
        <ul class="hx-task-list" aria-label="รายการที่เสร็จแล้ว">${completed.map(renderHomeDayTaskRow).join('')}</ul>
      </div>`
    : '';

  const emptyHtml = entries.length === 0
    ? `<div class="hx-day-empty">
        <span class="hx-day-empty-ico" aria-hidden="true">${iconSvg('check-circle', { size: 20 })}</span>
        <div class="min-w-0 flex-1">
          <p class="hx-day-empty-title">ไม่มีงานหรือนัดหมายในวันนี้</p>
          <p class="hx-day-empty-sub">เพิ่มงานหรือวางแผนกิจกรรมของวันนี้ได้ที่นี่</p>
        </div>
        <button type="button" data-home-task-add="${esc(selectedHomeDate)}" class="hx-day-empty-add bg-brand-fill text-white font-semibold hover:bg-brand-fill-hover shrink-0">${iconSvg('plus', { size: 14 })}<span>เพิ่มงาน</span></button>
      </div>`
    : '';

  const selectedMarks = buildHomeDayCategoryMarks({ pending, completed, entries }, selectedHomeDate);
  const catSummary = [];
  const remCnt = entries.filter(e => e.source === 'reminder' && e.col !== 'period').length;
  const taskCnt = entries.filter(e => e.source !== 'reminder' && e.source !== 'workout' && e.col !== 'period').length;
  const woCnt = entries.filter(e => e.source === 'workout').length;
  if (remCnt) catSummary.push(`แจ้งเตือน ${remCnt}`);
  if (taskCnt) catSummary.push(`งาน ${taskCnt}`);
  if (woCnt) catSummary.push(`ออกกำลัง ${woCnt}`);
  if (selectedMarks.hasPeriod) catSummary.push('ประจำเดือน');
  const subtitleText = [activeLabel, entries.length ? `ค้าง ${pending.length}/เสร็จ ${completed.length}` : '', ...catSummary].filter(Boolean).join(' · ');

  el.innerHTML = `
    <div class="hx-day-card">
      <div class="hx-cal-header">
        <div class="min-w-0 flex-1">
          <h2 class="hx-day-title">ภาพรวมประจำวัน</h2>
          <p class="hx-day-subtitle">${esc(subtitleText)}</p>
        </div>
        <div class="hx-cal-nav">
          <button type="button" class="hx-cal-arrow" data-home-cal-shift="-7" aria-label="ย้อนกลับ 7 วัน">${iconSvg('chevron-left', { size: 16 })}</button>
          ${selectedHomeDate !== today ? `<button type="button" class="hx-cal-today" data-home-cal-today>วันนี้</button>` : ''}
          <button type="button" class="hx-cal-arrow" data-home-cal-shift="7" aria-label="ถัดไป 7 วัน">${iconSvg('chevron-right', { size: 16 })}</button>
          <button type="button" id="home-day-cal-btn" data-home-cal-open="1" class="hx-cal-btn" aria-label="ดูปฏิทินภาพรวมรายเดือน">${iconSvg('planner', { size: 14 })}<span>ปฏิทิน</span></button>
          <button type="button" id="home-day-add-btn" data-home-task-add="${esc(selectedHomeDate)}" class="hx-cal-add bg-brand-fill text-white font-semibold hover:bg-brand-fill-hover">${iconSvg('plus', { size: 14 })}<span>เพิ่มงาน</span></button>
        </div>
      </div>
      <div class="hx-cal-strip-row">
        <div class="tm-week-strip hx-cal-strip" role="group" aria-label="ปฏิทินรายวัน">${dayPillsHtml}</div>
      </div>
      ${renderHomeCalendarLegend()}
      <div id="home-day-tasks" class="hx-day-tasks">
        ${pendingHtml}${completedHtml}${emptyHtml}
      </div>
    </div>`;
}

async function handleHomeTaskToggle(input) {
  const key = input.dataset.homeTaskToggle;
  const source = input.dataset.homeTaskSource;
  const col = input.dataset.homeTaskCol;
  const id = input.dataset.homeTaskId;
  const dateStr = input.dataset.homeTaskDate || selectedHomeDate;
  const nextDone = Boolean(input.checked);
  if (!key || !id) return;

  if (source === 'reminder' && guardPreviewWrite('การอัปเดตสถานะรายการ')) {
    input.checked = !nextDone;
    return;
  }
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid || !isAuthEpochCurrent(epoch, uid)) {
    input.checked = !nextDone;
    return;
  }

  await homeTaskLock.run(`home-task:${key}`, async () => {
    input.disabled = true;
    try {
      if (source === 'reminder') {
        const mod = await ensureHomeRemindersLoaded();
        if (!mod?.toggleReminderCompletionForHome) {
          input.checked = !nextDone;
          toast('ไม่สามารถอัปเดตแจ้งเตือนได้ในขณะนี้', 'err');
          return;
        }
        const ok = await mod.toggleReminderCompletionForHome(key, col, id, dateStr, nextDone);
        if (!ok && isAuthEpochCurrent(epoch, uid)) input.checked = !nextDone;
        if (isAuthEpochCurrent(epoch, uid)) renderHomeDayOverview();
        return;
      }

      if (source === 'workout') {
        const prev = (state.workouts || []).find(w => w.id === id);
        if (!prev) return;
        const prevStatus = prev.status;
        state.workouts = (state.workouts || []).map(w => (w.id === id ? { ...w, status: nextDone ? 'done' : 'planned' } : w));
        renderHomeDayOverview();
        if (isPreviewMode()) {
          window.dispatchEvent(new Event('trackme:data-change'));
          toast(nextDone ? 'บันทึกออกกำลังกายเสร็จแล้ว (โหมดดูตัวอย่าง)' : 'เปลี่ยนกลับเป็นวางแผนไว้ (โหมดดูตัวอย่าง)');
          return;
        }
        try {
          const homeRepo = await loadHomeRepo();
          if (!isAuthEpochCurrent(epoch, uid)) return;
          await homeRepo.update(uid, 'workout_records', id, { status: nextDone ? 'done' : 'planned', updatedAt: new Date() });
          if (!isAuthEpochCurrent(epoch, uid)) return;
          toast(nextDone ? 'บันทึกออกกำลังกายเสร็จแล้ว' : 'เปลี่ยนเป็นยังไม่เสร็จแล้ว');
        } catch (err) {
          if (isAuthEpochCurrent(epoch, uid)) {
            state.workouts = (state.workouts || []).map(w => (w.id === id ? { ...w, status: prevStatus } : w));
            renderHomeDayOverview();
            toast('อัปเดตไม่สำเร็จ: ' + err.message, 'err');
          }
        }
        return;
      }

      if (source === 'routine') {
        const plMod = await ensureHomePlannerLoaded();
        if (!isAuthEpochCurrent(epoch, uid)) return;
        const prevPlanner = state.planner;
        const curPlanner = prevPlanner || { routines: [], doneMap: {}, recentDone: [], altAnchor: '', moves: [], skips: [] };
        const prevDoneMap = { ...(curPlanner.doneMap || {}) };
        const curSet = new Set(Array.isArray(prevDoneMap[dateStr]) ? prevDoneMap[dateStr] : []);
        if (nextDone) curSet.add(id);
        else curSet.delete(id);
        const nextDoneMap = { ...prevDoneMap };
        if (curSet.size) nextDoneMap[dateStr] = [...curSet];
        else delete nextDoneMap[dateStr];

        let recentDone = [...(curPlanner.recentDone || [])];
        const matchedRoutine = (curPlanner.routines || []).find(r => r.id === id);
        if (nextDone && matchedRoutine?.title) {
          const cleanTitle = String(matchedRoutine.title || '').trim();
          const icon = plMod?.inferRoutineEmoji ? plMod.inferRoutineEmoji(cleanTitle, matchedRoutine.icon) : (matchedRoutine.icon || '✨');
          recentDone = [
            { id: matchedRoutine.id, title: cleanTitle, icon, date: dateStr },
            ...recentDone.filter(x => String(x?.title || '').trim().toLowerCase() !== cleanTitle.toLowerCase())
          ].slice(0, 40);
        } else if (!nextDone) {
          recentDone = recentDone.filter(x => !(x?.id === id && x?.date === dateStr));
        }
        const nextPlannerRaw = { ...curPlanner, doneMap: nextDoneMap, recentDone };
        if (isPreviewMode()) {
          const payload = plMod?.buildPlannerPayload
            ? plMod.buildPlannerPayload(nextPlannerRaw, curPlanner)
            : buildHomePlannerFallbackPayload(nextPlannerRaw);
          state.planner = { id: 'planner', ...payload };
          renderHomeDayOverview();
          window.dispatchEvent(new Event('trackme:data-change'));
          toast(nextDone ? 'ทำกิจวัตรเสร็จแล้ว (โหมดดูตัวอย่าง)' : 'เปิดกิจวัตรกลับมาอีกครั้งแล้ว (โหมดดูตัวอย่าง)');
          return;
        }
        const result = await persistHomePlannerState({
          uid,
          epoch,
          prevPlanner,
          nextPlannerRaw,
          curPlanner,
          plMod,
          onApplied: () => renderHomeDayOverview(),
          onRollback: err => {
            renderHomeDayOverview();
            toast('บันทึกไม่สำเร็จ: ' + err.message, 'err');
          }
        });
        if (result.ok) {
          toast(nextDone ? 'ทำกิจวัตรเสร็จแล้ว' : 'เปิดกิจวัตรกลับมาอีกครั้งแล้ว');
        }
      }
    } finally {
      if (input.isConnected) input.disabled = false;
    }
  });
}

export function mountHome(navigate) {
  go = navigate;
  const el = $('#home-today');
  const existingShortcuts = $('#home-shortcuts');
  const existingSummary = $('#summary-section');
  el.innerHTML = `
    <section id="home-head" class="hx-head"></section>
    <section id="home-day-section" class="hx-day-section" aria-label="ปฏิทินและงานประจำวัน"></section>
    <div id="home-widgets" class="hx-widgets">
      <div id="home-slot-daily-overview"></div>
    </div>`;
  const widgetsWrap = $('#home-widgets', el);
  if (widgetsWrap && existingShortcuts) widgetsWrap.prepend(existingShortcuts);
  if (widgetsWrap && existingSummary) widgetsWrap.appendChild(existingSummary);

  if (!plannerSyncBound && typeof window !== 'undefined') {
    plannerSyncBound = true;
    window.addEventListener('trackme:planner-change', e => {
      const nextSel = e?.detail?.selectedDate;
      if (e?.detail?.moved && nextSel) {
        setHomeSelectedDate(nextSel);
      }
      if (state.uid && $('#home-day-section')) renderHomeDayOverview();
    });
  }

  el.addEventListener('change', e => {
    const taskCheck = e.target.closest('[data-home-task-toggle]');
    if (taskCheck) {
      void handleHomeTaskToggle(taskCheck);
    }
  });

  const closeAllHomeTaskMenus = (restoreFocusBtn = null) => {
    el.querySelectorAll('.hx-task-menu:not(.hidden)').forEach(menu => menu.classList.add('hidden'));
    el.querySelectorAll('[data-home-task-menu-btn][aria-expanded="true"]').forEach(btn => btn.setAttribute('aria-expanded', 'false'));
    if (restoreFocusBtn?.isConnected) restoreFocusBtn.focus();
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('click', ev => {
      if (!ev.target.closest?.('.hx-task-actions')) closeAllHomeTaskMenus();
    });
    document.addEventListener('keydown', ev => {
      if (ev.key !== 'Escape') return;
      const openBtn = el.querySelector('[data-home-task-menu-btn][aria-expanded="true"]');
      if (openBtn) {
        ev.preventDefault();
        closeAllHomeTaskMenus(openBtn);
      }
    });
  }

  el.addEventListener('click', async e => {
    const menuBtn = e.target.closest('[data-home-task-menu-btn]');
    if (menuBtn) {
      const wrap = menuBtn.closest('.hx-task-actions');
      const menu = wrap?.querySelector('.hx-task-menu');
      const willOpen = menu?.classList.contains('hidden');
      closeAllHomeTaskMenus();
      if (willOpen && menu) {
        menu.classList.remove('hidden');
        menuBtn.setAttribute('aria-expanded', 'true');
      }
      return;
    }
    if (e.target.closest('.hx-task-menu [role="menuitem"]')) {
      closeAllHomeTaskMenus();
    }
    const calDateBtn = e.target.closest('[data-home-cal-date]');
    if (calDateBtn) {
      setHomeSelectedDate(calDateBtn.dataset.homeCalDate, { shiftWindow: false });
      plannerFeature?.setPlannerSelectedDate?.(selectedHomeDate);
      renderHomeDayOverview();
      return;
    }
    const calShiftBtn = e.target.closest('[data-home-cal-shift]');
    if (calShiftBtn) {
      const delta = Number(calShiftBtn.dataset.homeCalShift) || 0;
      calendarWindowStart = addDays(calendarWindowStart, delta);
      renderHomeDayOverview();
      return;
    }
    if (e.target.closest('[data-home-cal-open]')) {
      openHomeCalendarModal(selectedHomeDate);
      return;
    }
    if (e.target.closest('[data-home-cal-today]')) {
      const today = localDateStr();
      selectedHomeDate = today;
      calendarWindowStart = addDays(today, -2);
      plannerFeature?.setPlannerSelectedDate?.(today);
      renderHomeDayOverview();
      return;
    }
    const addBtn = e.target.closest('[data-home-task-add]');
    if (addBtn) {
      const targetDate = addBtn.dataset.homeTaskAdd || selectedHomeDate;
      const pl = await ensureHomePlannerLoaded();
      if (!pl?.openRoutinesModal) {
        toast('เปิดหน้าต่างเพิ่มงานไม่สำเร็จ โปรดลองอีกครั้ง', 'err');
        return;
      }
      pl.openRoutinesModal({ initialDate: targetDate, go });
      return;
    }
    const editBtn = e.target.closest('[data-home-task-edit]');
    if (editBtn) {
      const [kind, d, id] = String(editBtn.dataset.homeTaskEdit || '').split(':');
      if (kind === 'workout') {
        go('workout', 'w-date');
        return;
      }
      if (kind === 'routine') {
        const pl = await ensureHomePlannerLoaded();
        if (!pl?.openRoutinesModal) {
          toast('เปิดหน้าต่างแก้ไขไม่สำเร็จ โปรดลองอีกครั้ง', 'err');
          return;
        }
        pl.openRoutinesModal({ editId: id, initialDate: d || selectedHomeDate, go });
      }
      return;
    }
    const moveBtn = e.target.closest('[data-home-task-move]');
    if (moveBtn) {
      const [kind, d, id] = String(moveBtn.dataset.homeTaskMove || '').split(':');
      const pl = await ensureHomePlannerLoaded();
      if (!pl?.openRescheduleModal) {
        toast('เปิดหน้าต่างย้ายวันไม่สำเร็จ โปรดลองอีกครั้ง', 'err');
        return;
      }
      pl.openRescheduleModal(kind, d || selectedHomeDate, id, go);
      return;
    }
    const delBtn = e.target.closest('[data-home-task-del]');
    if (delBtn) {
      const [kind, d, id] = String(delBtn.dataset.homeTaskDel || '').split(':');
      if (kind !== 'routine' || !id) return;
      const dateStr = d || selectedHomeDate;
      await homeTaskLock.run(`home-del:${id}:${dateStr}`, async () => {
        delBtn.disabled = true;
        try {
          const pl = await ensureHomePlannerLoaded();
          if (!pl?.deleteOrSkipRoutineOccurrence) {
            toast('ไม่สามารถลบรายการได้ในขณะนี้', 'err');
            return;
          }
          await pl.deleteOrSkipRoutineOccurrence(id, dateStr);
          renderHomeDayOverview();
        } finally {
          if (delBtn.isConnected) delBtn.disabled = false;
        }
      });
      return;
    }
    const b = e.target.closest('[data-go]');
    if (b) go(b.dataset.go, b.dataset.focus || null);
  });
}

export function renderHome() {
  const el = $('#home-today');
  if (!el || !state.uid) return;
  const today = localDateStr();
  const name = (state.profile?.name || (isPreviewMode() ? '' : state.user?.displayName) || '').split(' ')[0];
  const dateText = new Date().toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long' });

  const head = $('#home-head', el);
  if (head) {
    head.innerHTML = `
      <div class="hx-head-copy">
        <p class="hx-date">${esc(dateText)}</p>
        <h1 class="hx-hello">${greeting()}${name ? `, ${esc(name)}` : ''}</h1>
      </div>`;
  }
  renderHomeDayOverview();
  void ensureHomeRemindersLoaded();
  void ensureHomePlannerLoaded();

  const config = getHomeWidgetConfig();
  const foods = state.todayFood || [];
  const targets = getTargets();

  const slots = {
    'day-calendar': $('#home-day-section', el),
    shortcuts: $('#home-shortcuts'),
    'daily-overview': $('#home-slot-daily-overview', el),
    summary: $('#summary-section')
  };

  const hasShortcuts = getHomeShortcuts(readNavigationPreferences(state.uid)).length > 0;
  const widgetsWrap = $('#home-widgets', el);
  if (widgetsWrap) {
    config.order.forEach(id => {
      const slot = slots[id];
      if (!slot) return;
      widgetsWrap.appendChild(slot);
      const isHidden = id === 'shortcuts'
        ? (config.hidden.has('shortcuts') || !hasShortcuts)
        : config.hidden.has(id);
      slot.classList.toggle('hidden', isHidden);
    });
  }

  if (slots['daily-overview'] && !config.hidden.has('daily-overview')) {
    slots['daily-overview'].innerHTML = buildDailyOverviewHtml(today, foods, targets);
    bindChartInspector(slots['daily-overview'], { showReadout: false });
    const tickerEl = $('#home-kcal-ticker', el);
    if (foods.length && tickerEl) {
      const totalKcal = Math.round(foods.reduce((a, i) => a + num(i.calories), 0));
      animateNumberTicker(tickerEl, totalKcal);
    }
  }
}