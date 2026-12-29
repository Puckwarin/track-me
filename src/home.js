// หน้า Home: Weekly Planner และ Daily Overview
import { state, getAuthEpoch, isAuthEpochCurrent, registerAccountResetHook } from './state.js';
import { isPreviewMode } from './preview.js';
import { $, esc, localDateStr, addDays, toast } from './util.js';
import { getTargets, getMeals } from './profile.js';
import { buildMealDonutParts } from './donutChart.js';
import { buildMealCaloriePieData, getMealPiePalette } from './foodCalculations.js';
import { CATEGORIES } from './categories.js';
import { reportRuntimeError } from './runtimeErrorMonitor.js';
import { iconSvg } from './icons.js';
import { getHomeShortcuts, readNavigationPreferences } from './navigation.js';
import { animateNumberTicker, bindChartInspector } from './ui.js';
import { createSubmitLock } from './batch.js';
import { createRecordRepository } from './repositories/recordRepository.js';
import { guardPreviewWrite } from './preview.js';

export const HOME_WIDGET_IDS = ['shortcuts', 'daily-overview', 'planner', 'summary'];
export const HOME_WIDGET_DEFS = [
  { id: 'shortcuts', label: 'ทางลัดที่ปักหมุด' },
  { id: 'daily-overview', label: 'สรุปภาพรวมวันนี้' },
  { id: 'planner', label: 'Weekly Planner' },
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
let plannerMountPromise = null;
let plannerExpanded = true;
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
  const dow = (parseIsoDay(dateStr).getDay() + 6) % 7;
  const matched = routines
    .filter(r => r && r.id && Array.isArray(r.days) && r.days.includes(dow))
    .map(r => ({
      kind: 'routine',
      id: r.id,
      title: r.title || 'กิจกรรม',
      done: doneSet.has(r.id),
      time: r.time || '',
      icon: r.icon || '✓',
      sub: 'กิจวัตรประจำวัน'
    }));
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
      iconKey: r.iconKey || 'notifications'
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
      iconKey: p.kind === 'workout' ? 'workout' : 'planner'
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
  plannerExpanded = true;
  const today = localDateStr();
  selectedHomeDate = today;
  calendarWindowStart = addDays(today, -2);
  homeTaskLock.clear();
  const slot = typeof document !== 'undefined' ? $('#home-planner') : null;
  if (slot) {
    delete slot.dataset.plMounted;
    if (!state.uid) slot.innerHTML = '';
  }
}

registerAccountResetHook(resetHomePlannerState);

export function ensureHomePlannerLoaded() {
  plannerExpanded = true;
  const container = $('#home-planner');
  if (!container) return Promise.resolve();
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!plannerMountPromise) {
    renderPlannerLoading(container);
    plannerMountPromise = import('./planner.js')
      .then(module => {
        plannerFeature = module;
        if (!isAuthEpochCurrent(epoch, uid)) return;
        if (plannerExpanded && container.isConnected) {
          module.mountPlanner(container, go);
          container.dataset.plMounted = '1';
        }
      })
      .catch(error => {
        plannerMountPromise = null;
        plannerExpanded = false;
        reportRuntimeError(error, { category: 'chunk', source: 'feature-load' });
        if (!isAuthEpochCurrent(epoch, uid)) return;
        toast('เปิด Planner ไม่สำเร็จ: ' + (error?.message || 'โหลดโมดูลไม่ได้'), 'err');
        renderHome();
      });
  } else if (plannerFeature) {
    if (container.dataset.plMounted !== '1') {
      plannerFeature.mountPlanner(container, go);
      container.dataset.plMounted = '1';
    } else {
      plannerFeature.renderPlanner();
    }
  }
  return plannerMountPromise;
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

function renderPlannerLoading(host) {
  if (!host) return;
  host.innerHTML = `
    <section class="hx-plan-compact" aria-label="Weekly Planner">
      <div class="hx-plan-compact-main">
        <span class="hx-plan-compact-ico" aria-hidden="true">${iconSvg('planner', { size: 18 })}</span>
        <div class="min-w-0">
          <p class="hx-plan-compact-title">Weekly Planner</p>
          <p class="hx-plan-compact-sub">กำลังโหลดแผนประจำสัปดาห์...</p>
        </div>
      </div>
      <span class="hx-plan-compact-spin" aria-hidden="true">${iconSvg('fa-spinner fa-spin', { size: 16 })}</span>
    </section>`;
}

function renderPlannerTeaser(host, today) {
  if (!host) return;
  const routines = Array.isArray(state.planner?.routines) ? state.planner.routines : [];
  const todayWorkouts = (state.workouts || []).filter(w => w.date === today);
  const doneMapToday = Array.isArray(state.planner?.doneMap?.[today]) ? state.planner.doneMap[today].length : 0;
  const desc = routines.length || todayWorkouts.length
    ? `กิจกรรม ${routines.length} รายการ${doneMapToday ? ` · ทำแล้ว ${doneMapToday}` : ''}${todayWorkouts.length ? ` · ออกกำลังกาย ${todayWorkouts.length}` : ''}`
    : 'วางแผนกิจกรรมและการออกกำลังกายประจำสัปดาห์';

  host.innerHTML = `
    <section class="hx-plan-compact" aria-labelledby="hx-plan-title">
      <div class="hx-plan-compact-main">
        <span class="hx-plan-compact-ico" aria-hidden="true">${iconSvg('planner', { size: 18 })}</span>
        <div class="min-w-0">
          <h2 id="hx-plan-title" class="hx-plan-compact-title">Weekly Planner</h2>
          <p class="hx-plan-compact-sub">${esc(desc)}</p>
        </div>
      </div>
      <button type="button" id="home-planner-open" class="pl-collapse-btn" aria-expanded="false" aria-label="กาง Weekly Planner" title="กาง">
        ${iconSvg('chevron-down', { size: 16 })}
      </button>
    </section>`;
}

function renderHomeDayTaskRow(item) {
  const checked = item.done;
  const timeBadge = item.dueTime
    ? `<span class="hx-task-time tabular-nums">${esc(item.dueTime)}</span>`
    : (item.source === 'reminder' ? `<span class="hx-task-tag">ทั้งวัน</span>` : '');
  const recurBadge = item.isRecurring
    ? `<span class="hx-task-tag">ทำซ้ำ</span>`
    : '';
  if (!item.canToggle) {
    return `<li class="hx-task-row is-readonly">
      <span class="hx-task-dot" aria-hidden="true">${iconSvg(item.iconKey || 'notifications', { size: 15 })}</span>
      <div class="hx-task-body">
        <div class="hx-task-title-line">
          <span class="hx-task-title">${esc(item.title)}</span>
          ${timeBadge}
        </div>
        ${item.subtitle ? `<p class="hx-task-sub">${esc(item.subtitle)}</p>` : ''}
      </div>
    </li>`;
  }
  return `<li class="hx-task-row${checked ? ' is-done' : ''}">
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
    <div class="hx-task-body">
      <div class="hx-task-title-line">
        <span class="hx-task-title">${esc(item.title)}</span>
        ${timeBadge}${recurBadge}
      </div>
      ${item.subtitle ? `<p class="hx-task-sub">${esc(item.subtitle)}</p>` : ''}
    </div>
  </li>`;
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
    const hasPending = info.pending.length > 0;
    const hasDoneOnly = !hasPending && info.completed.length > 0;
    const isActive = day.date === selectedHomeDate;
    const isToday = day.date === today;
    const dotClass = hasPending ? 'is-pending' : (hasDoneOnly ? 'is-done' : '');
    return `<button
      type="button"
      class="tm-day-pill hx-cal-pill${isToday ? ' is-today' : ''}${isActive ? ' is-active' : ''}"
      data-home-cal-date="${day.date}"
      aria-pressed="${isActive ? 'true' : 'false'}"
      aria-label="${esc(day.dowLabel)} ${day.dayNum} ${esc(day.monthShort)}${info.entries.length ? ` (${info.pending.length} รอดำเนินการ, ${info.completed.length} เสร็จแล้ว)` : ''}"
    >
      <span class="tm-day-dow">${esc(day.dowLabel)}</span>
      <span class="tm-day-num tabular-nums">${day.dayNum}</span>
      <span class="hx-cal-dot${dotClass ? ` ${dotClass}` : ''}" aria-hidden="true"></span>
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
        <div>
          <p class="hx-day-empty-title">ไม่มีงานหรือนัดหมายในวันนี้</p>
          <p class="hx-day-empty-sub">เพิ่มแจ้งเตือนได้ที่หน้าแจ้งเตือน หรือวางแผนกิจกรรมใน Weekly Planner</p>
        </div>
      </div>`
    : '';

  el.innerHTML = `
    <div class="hx-day-card">
      <div class="hx-cal-header">
        <div class="min-w-0">
          <h2 class="hx-day-title">ภาพรวมประจำวัน</h2>
          <p class="hx-day-subtitle">${esc(activeLabel)}${entries.length ? ` · ค้าง ${pending.length} / เสร็จ ${completed.length}` : ''}</p>
        </div>
        <div class="hx-cal-nav">
          ${selectedHomeDate !== today ? `<button type="button" class="hx-cal-today" data-home-cal-today>วันนี้</button>` : ''}
          <button type="button" class="hx-cal-arrow" data-home-cal-shift="-7" aria-label="ย้อนกลับ 7 วัน">${iconSvg('chevron-left', { size: 15 })}</button>
          <button type="button" class="hx-cal-arrow" data-home-cal-shift="7" aria-label="ถัดไป 7 วัน">${iconSvg('chevron-right', { size: 15 })}</button>
        </div>
      </div>
      <div class="tm-week-strip hx-cal-strip" role="group" aria-label="ปฏิทินรายวัน">${dayPillsHtml}</div>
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

  if (guardPreviewWrite('การอัปเดตสถานะรายการ')) {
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
        const plMod = plannerFeature || await import('./planner.js').catch(() => null);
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
        const nextPlannerRaw = { ...curPlanner, doneMap: nextDoneMap };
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
          plannerFeature?.renderPlanner?.();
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
      <div id="home-planner"></div>
    </div>`;
  const widgetsWrap = $('#home-widgets', el);
  if (widgetsWrap && existingShortcuts) widgetsWrap.prepend(existingShortcuts);
  if (widgetsWrap && existingSummary) widgetsWrap.appendChild(existingSummary);

  el.addEventListener('change', e => {
    const taskCheck = e.target.closest('[data-home-task-toggle]');
    if (taskCheck) {
      void handleHomeTaskToggle(taskCheck);
    }
  });

  el.addEventListener('click', async e => {
    const calDateBtn = e.target.closest('[data-home-cal-date]');
    if (calDateBtn) {
      setHomeSelectedDate(calDateBtn.dataset.homeCalDate, { shiftWindow: false });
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
    if (e.target.closest('[data-home-cal-today]')) {
      const today = localDateStr();
      selectedHomeDate = today;
      calendarWindowStart = addDays(today, -2);
      renderHomeDayOverview();
      return;
    }
    const plannerBtn = e.target.closest('#home-planner-open');
    if (plannerBtn) {
      void ensureHomePlannerLoaded();
      return;
    }
    const collapseBtn = e.target.closest('[data-pl-collapse]');
    if (collapseBtn) {
      plannerExpanded = false;
      const slot = $('#home-planner', el);
      if (slot) delete slot.dataset.plMounted;
      renderPlannerTeaser(slot, localDateStr());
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

  const config = getHomeWidgetConfig();
  const foods = state.todayFood || [];
  const targets = getTargets();

  const slots = {
    shortcuts: $('#home-shortcuts'),
    planner: $('#home-planner', el),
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

  if (slots.planner && !config.hidden.has('planner')) {
    if (plannerExpanded && plannerFeature) {
      if (slots.planner.dataset.plMounted !== '1') {
        plannerFeature.mountPlanner(slots.planner, go);
        slots.planner.dataset.plMounted = '1';
      } else {
        plannerFeature.renderPlanner();
      }
    } else if (plannerExpanded) {
      if (!slots.planner.hasChildNodes()) renderPlannerLoading(slots.planner);
      void ensureHomePlannerLoaded();
    } else {
      delete slots.planner.dataset.plMounted;
      renderPlannerTeaser(slots.planner, today);
    }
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