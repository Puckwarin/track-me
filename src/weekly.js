import { state, getAuthEpoch, isAuthEpochCurrent, registerAccountResetHook } from './state.js';
import { getFoodRecordsInRange } from './foodService.js';
import { isPreviewMode } from './preview.js';
import { $, esc, fmtDate, localDateStr, addDays, daysBetween, round1, addMonthsLocal, mondayOf, shiftMonth, monthEndDate } from './util.js';
import { getTargets } from './profile.js';
import { TYPES } from './workoutConstants.js';
import { collectReminders, trackedSources } from './reminders.js';
import { iconSvg } from './icons.js';
import { emptyState, loadingState } from './ui.js';
import { aggregateDailyComparison, summarizeFinanceRange, summarizePeriodMetrics } from './overviewLogic.js';
import { getChartPalette } from './chartPrimitives.js';
import { bindOverviewHub, buildMultiCategoryComparisonHtml, saveLastOverviewRange } from './overviewCharts.js';

let root;
let weekStart = mondayOf(localDateStr());
let selectedMonth = localDateStr().slice(0, 7);
let summaryMode = 'weekly';
let seq = 0;
let lastRenderedPayload = null;

export function resetWeeklyState() {
  seq += 1;
  lastRenderedPayload = null;
  const today = localDateStr();
  weekStart = mondayOf(today);
  selectedMonth = today.slice(0, 7);
  summaryMode = 'weekly';
  const body = root ? $('#wk-body', root) : null;
  if (body && !state.uid) body.innerHTML = '';
}

registerAccountResetHook(resetWeeklyState);

const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);
const fmtMoney = n => Math.round(n || 0).toLocaleString();
const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

function renderLoadingSkeleton(message) {
  const body = $('#wk-body', root);
  if (!body) return;
  body.innerHTML = `<div class="card lg:col-span-3" role="status" aria-live="polite">${loadingState({ label: message })}</div>`;
}

export function inventoryAndReminderSummary(today = localDateStr()) {
  const products = state.trackedProducts || [];
  const lowCount = products.filter(p => p.quantity != null && p.lowAt != null && Number(p.quantity) <= Number(p.lowAt)).length;
  const expiringCount = products.filter(p => {
    const exp = p.expiryDate || (p.openedDate && p.paoMonths ? addMonthsLocal(p.openedDate, Number(p.paoMonths)) : p.paoExpiry);
    return exp && daysBetween(today, exp) <= 30;
  }).length;
  const active = collectReminders();
  const overdueCount = active.filter(r => r.date && r.date < today).length;
  return { total: products.length, lowCount, expiringCount, activeCount: active.length, overdueCount, scheduledTotal: trackedSources().length };
}

export function buildFoodInsights({ foodError, loggedCount, totalDays, periodLabel, avgP, targetProtein, over, under, periodMetrics, compareEnd, today, weightCompareLabel }) {
  const tips = [];
  if (foodError) tips.push('ไม่สามารถดึงข้อมูลอาหารจากเซิร์ฟเวอร์ได้ในขณะนี้ (แสดงเฉพาะข้อมูลส่วนอื่นในเครื่อง)');
  else if (!loggedCount) tips.push(`${periodLabel}ยังไม่มีบันทึกอาหาร`);
  else {
    const minLoggedThreshold = Math.max(3, Math.round(totalDays * 0.65));
    if (loggedCount < minLoggedThreshold && compareEnd < today) {
      tips.push(`บันทึกอาหาร ${loggedCount}/${totalDays} วัน — ยิ่งบันทึกครบ สรุปยิ่งแม่น`);
    }
    if (avgP !== null && avgP < targetProtein * 0.8) {
      tips.push(`โปรตีนเฉลี่ย ${Math.round(avgP)} g ต่ำกว่าเป้า ${targetProtein} g`);
    }
    if (over >= Math.max(3, Math.round(totalDays * 0.35))) {
      tips.push(`เกินเป้าแคลอรี่ ${over} วัน — ลองวางแผนมื้อล่วงหน้า`);
    }
    if (under >= Math.max(3, Math.round(totalDays * 0.35))) {
      tips.push(`ต่ำกว่าเป้ามาก ${under} วัน — กินน้อยเกินไปต่อเนื่องอาจเหนื่อยง่าย`);
    }
  }

  const wSum = periodMetrics.workouts.summary;
  const ws = periodMetrics.workouts.list;
  if (ws.length === 0 && compareEnd < today) tips.push(`${periodLabel}ไม่ได้ออกกำลังกายตามที่บันทึก`);
  if (ws.length >= (totalDays > 45 ? 16 : totalDays > 10 ? 8 : 3)) tips.push(`ออกกำลังกาย ${ws.length} ครั้ง เยี่ยมมาก`);
  if ((wSum.avgSessionRpe != null && wSum.avgSessionRpe >= 8.5) || ws.some(w => w.feeling === 'exhausted' || w.effortLevel === 'very_hard' || w.nextDayRecovery === 'sore_multi')) {
    tips.push('ความเหนื่อยสะสมจากการออกกำลังกายค่อนข้างสูง ลองจัดวันพักฟื้นหรือลดความหนักสลับกัน');
  }

  const wDelta = periodMetrics.weight.delta;
  const wLabel = periodMetrics.weight.deltaKind === 'within_period' ? 'ต้นถึงปลายช่วง' : weightCompareLabel;
  if (wDelta !== null && Math.abs(wDelta) >= 1) {
    tips.push(`น้ำหนักเฉลี่ย${wDelta > 0 ? 'เพิ่ม' : 'ลด'} ${Math.abs(wDelta)} กก. (${wLabel})`);
  }
  if (periodMetrics.sleep.avg !== null && periodMetrics.sleep.avg < 6) {
    tips.push(`${periodLabel}นอนเฉลี่ย ${periodMetrics.sleep.avg} ชม./คืน — ลองพักผ่อนให้ใกล้เคียง 7–8 ชม. จะช่วยการฟื้นตัวและความอยากอาหารได้`);
  }
  return tips;
}

function drillLinkHtml(page, label = 'ดูรายการ') {
  return `<button type="button" data-page-go="${esc(page)}" class="ov-card-link">${esc(label)} <span aria-hidden="true">→</span></button>`;
}

export function buildUnifiedOverviewHtml({
  foodError = false,
  foodBadge = '',
  loggedCount = 0,
  totalDays = 7,
  avgCal = null,
  avgP = null,
  over = 0,
  under = 0,
  targets,
  compareHubHtml = '',
  chartHtml = '',
  metrics,
  fin,
  invRem,
  tips = [],
  weightCompareLabel = 'เทียบช่วงก่อน',
  periodNoun = 'ช่วงนี้',
  weightExtraHtml = '',
  workoutExtraHtml = '',
  financeExtraHtml = '',
  bottomExtraHtml = ''
}) {
  const palette = getChartPalette();
  const stat = (label, val, sub = '') => `
    <div class="ov-kpi-tile">
      <p class="text-xs text-slate-600">${label}</p>
      <p class="text-lg font-bold text-slate-800 tabular-nums">${val}</p>
      ${sub ? `<p class="text-[11px] text-slate-500 tabular-nums">${sub}</p>` : ''}
    </div>`;

  const { weight, measurements = {}, sleep, steps, workouts, symptomDays, periodCount } = metrics;
  const wSum = workouts.summary;

  const deltaCaption = weight.delta === null
    ? 'ไม่มีข้อมูลช่วงก่อนให้เทียบ'
    : weight.deltaKind === 'within_period'
      ? `ต้น→ปลายช่วง ${weight.delta > 0 ? '+' : ''}${weight.delta} กก.`
      : `${weightCompareLabel} ${weight.delta > 0 ? '+' : ''}${weight.delta} กก.`;

  const measList = [
    ['เอว', measurements.waist],
    ['สะโพก', measurements.hip],
    ['อก', measurements.bust],
    ['แขน', measurements.arm],
    ['ขา', measurements.thigh]
  ].filter(([, m]) => m && m.last !== null);

  const measSummaryHtml = measList.length
    ? `<div class="border-t border-slate-100 pt-2 text-xs text-slate-600 flex flex-wrap gap-x-3 gap-y-1 tabular-nums">
        ${measList.map(([lbl, m]) => {
          const dStr = m.delta !== null && m.delta !== 0 ? ` (${m.delta > 0 ? '+' : ''}${m.delta})` : '';
          return `<span>${lbl} <b>${m.last}</b> ซม.${dStr}</span>`;
        }).join('')}
      </div>`
    : '';

  return `
    ${compareHubHtml}

    <div class="card space-y-3 lg:col-span-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('food', { size: 17, className: 'text-brand' })}<span>อาหาร &amp; โภชนาการ</span></h3>
        <div class="flex flex-wrap items-center gap-2.5">
          ${foodBadge ? `<span class="text-xs font-medium text-slate-500 tabular-nums">${esc(foodBadge)}</span>` : ''}
          ${foodError ? '<span class="tm-badge tm-badge-warning">โหลดบันทึกอาหารไม่สำเร็จ</span>' : ''}
          ${drillLinkHtml('food', 'ดูมื้ออาหาร')}
        </div>
      </div>
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
        ${stat('วันที่บันทึกอาหาร', `${loggedCount}/${totalDays} วัน`)}
        ${stat('พลังงานเฉลี่ย/วัน', avgCal === null ? '—' : `${Math.round(avgCal).toLocaleString()} kcal`, `เป้า ${targets.kcal.toLocaleString()} kcal`)}
        ${stat('โปรตีนเฉลี่ย/วัน', avgP === null ? '—' : `${round1(avgP)} g`, `เป้า ${targets.protein} g`)}
        ${stat('เกิน / ต่ำกว่าเป้า', loggedCount ? `${over} / ${under} วัน` : '—', 'เกิน >110% · ต่ำ <80%')}
      </div>
      ${chartHtml}
    </div>

    <div class="lg:col-span-3 grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6">
      <div class="card space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <h3 class="font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('body', { size: 17, className: 'text-brand' })}<span>น้ำหนัก · การนอน · ก้าวเดิน</span></h3>
          ${drillLinkHtml('body', 'บันทึก & สัดส่วน')}
        </div>
        ${weight.avg === null
          ? `<p class="text-xs text-slate-500">ไม่มีการชั่งน้ำหนักใน${periodNoun}</p>`
          : `<div class="flex flex-wrap items-baseline justify-between gap-2">
               <p class="text-lg font-bold tabular-nums">${weight.avg} กก. <span class="text-xs font-normal text-slate-500">เฉลี่ย (${weight.count} ครั้ง)</span></p>
               <p class="text-xs font-medium tabular-nums ${weight.delta === null ? 'text-slate-500' : weight.delta > 0 ? 'text-rose-600' : 'text-emerald-700'}">${esc(deltaCaption)}</p>
             </div>
             ${weight.count > 1 ? `<p class="text-xs text-slate-600 tabular-nums">ต้นช่วง ${weight.first} → ปลาย ${weight.last} กก.</p>` : ''}`}
        ${(sleep.avg !== null || steps.avg !== null) ? `<div class="border-t border-slate-100 pt-2 text-xs text-slate-600 grid grid-cols-2 gap-2 tabular-nums">
          ${sleep.avg !== null ? `<div><span class="text-slate-500 block">นอนเฉลี่ย</span><b class="text-slate-800">${sleep.avg} ชม./คืน</b> <span class="text-[11px] text-slate-500">(${sleep.count} คืน)</span></div>` : ''}
          ${steps.avg !== null ? `<div><span class="text-slate-500 block">ก้าวเดินเฉลี่ย</span><b class="text-slate-800">${steps.avg.toLocaleString()} ก้าว</b> <span class="text-[11px] text-slate-500">(รวม ${steps.total.toLocaleString()})</span></div>` : ''}
        </div>` : ''}
        ${measSummaryHtml}
        ${weightExtraHtml}
      </div>

      <div class="card space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <h3 class="font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('workout', { size: 17, className: 'text-brand' })}<span>ออกกำลังกาย</span></h3>
          ${drillLinkHtml('workout', 'ดูประวัติฝึก')}
        </div>
        ${wSum.count
          ? `<p class="text-lg font-bold tabular-nums">${wSum.count} ครั้ง <span class="text-xs font-normal text-slate-500">${wSum.totalMinutes ? `· ${wSum.totalMinutes.toLocaleString()} นาที รวม` : ''}${wSum.totalKcal ? ` · ~${wSum.totalKcal.toLocaleString()} kcal` : ''}</span></p>
             <div class="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600 tabular-nums">
               ${Object.entries(wSum.byType).map(([t, n]) => `<span>${esc(TYPES[t] || t)}: <b>${n}</b> ครั้ง</span>`).join('')}
             </div>
             ${workouts.intensityText ? `<p class="text-xs text-slate-600 tabular-nums">ความหนัก: ${esc(workouts.intensityText)}</p>` : ''}
             ${workouts.evalText ? `<p class="text-xs text-brand-dark tabular-nums">${esc(workouts.evalText)}</p>` : ''}`
          : `<p class="text-xs text-slate-500">ยังไม่มีบันทึกออกกำลังกายใน${periodNoun}</p>`}
        ${workoutExtraHtml}
      </div>

      <div class="card space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <h3 class="font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('expense', { size: 17, className: 'text-brand' })}<span>การเงิน</span></h3>
          ${drillLinkHtml('expense', 'ดูรายรับ-จ่าย')}
        </div>
        ${fin.count
          ? `<div class="grid grid-cols-3 gap-2 text-xs tabular-nums">
               <div class="ov-kpi-tile !p-2.5"><span class="text-slate-500 block">รายรับ</span><b class="text-sm text-emerald-700">฿${fmtMoney(fin.income)}</b></div>
               <div class="ov-kpi-tile !p-2.5"><span class="text-slate-500 block">รายจ่าย</span><b class="text-sm text-rose-600">฿${fmtMoney(fin.expense)}</b></div>
               <div class="ov-kpi-tile !p-2.5"><span class="text-slate-500 block">สุทธิ (${fin.count})</span><b class="text-sm ${fin.net < 0 ? 'text-rose-600' : 'text-emerald-700'}">${fin.net >= 0 ? '+' : ''}฿${fmtMoney(fin.net)}</b></div>
             </div>
             ${fin.topCats.length ? `<p class="text-[11px] text-slate-500 tabular-nums">ใช้จ่ายหลัก: ${fin.topCats.map(([c, v]) => `${esc(c)} ฿${fmtMoney(v)}`).join(' · ')}</p>` : ''}`
          : `<p class="text-xs text-slate-500">ไม่มีรายการรายรับ-รายจ่ายใน${periodNoun}</p>`}
        ${financeExtraHtml}
      </div>

      <div class="card space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <h3 class="font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('period', { size: 17, className: 'text-pink-500' })}<span>ประจำเดือน &amp; อาการ</span></h3>
          <div class="flex items-center gap-2.5">
            ${drillLinkHtml('period', 'รอบเดือน')}
            ${drillLinkHtml('symptoms', 'อาการ')}
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2 text-xs text-slate-600 tabular-nums">
          <div class="ov-kpi-tile !p-2.5">
            <span class="text-slate-500 block">รอบประจำเดือน</span>
            <b class="text-base text-slate-800">${periodCount} รอบ</b>
          </div>
          <div class="ov-kpi-tile !p-2.5">
            <span class="text-slate-500 block">วันที่มีบันทึกอาการ</span>
            <b class="text-base text-slate-800">${symptomDays} วัน</b>
          </div>
        </div>
      </div>
    </div>

    <div class="card lg:col-span-3">
      <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
        <h3 class="font-bold text-slate-800">ข้อสังเกต</h3>
        ${drillLinkHtml('report', 'ส่งออกรายงาน PDF / CSV')}
      </div>
      ${tips.length
        ? `<ul class="list-disc pl-5 text-sm text-slate-700 space-y-1">${tips.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`
        : '<p class="text-sm text-slate-600">ทุกอย่างอยู่ในเกณฑ์ที่ตั้งไว้</p>'}
      <p class="text-[11px] text-slate-500 mt-2">สรุปจากข้อมูลที่บันทึกเท่านั้น ไม่ใช่คำแนะนำทางการแพทย์</p>
    </div>

    ${bottomExtraHtml}

    <section class="card lg:col-span-3 space-y-2 bg-slate-50/70" aria-label="สถานะสต๊อกและแจ้งเตือนปัจจุบัน">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2 min-w-0">
          <h3 class="font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('inventory', { size: 17, className: 'text-brand' })}<span>สต๊อก &amp; แจ้งเตือน</span></h3>
          <span class="tm-badge tm-badge-info">ณ ปัจจุบัน</span>
        </div>
        <div class="flex items-center gap-2.5">
          ${drillLinkHtml('inventory', 'จัดการสต๊อก')}
          ${drillLinkHtml('notifications', 'ดูแจ้งเตือน')}
        </div>
      </div>
      <div class="flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600 tabular-nums">
        <span>สต๊อกทั้งหมด <b>${invRem.total}</b> · ใกล้หมด <b>${invRem.lowCount}</b> · ใกล้หมดอายุ <b>${invRem.expiringCount}</b></span>
        <span>แจ้งเตือนถึงกำหนด <b>${invRem.activeCount}</b> รายการ${invRem.overdueCount ? ` (<span class="font-semibold" style="color:${palette.errorFg}">เลยกำหนด ${invRem.overdueCount}</span>)` : ''} · ทั้งหมด ${invRem.scheduledTotal} กำหนดการ</span>
      </div>
      <p class="text-[11px] text-slate-500">ส่วนนี้แสดงสถานะล่าสุดของวันนี้ แยกจากช่วงเวลาประวัติที่เลือกด้านบน</p>
    </section>`;
}

function renderPeriodFromCache(payload) {
  const body = $('#wk-body', root);
  if (!body || !payload) return;
  const targets = getTargets();
  const compareHubHtml = buildMultiCategoryComparisonHtml({
    rows: payload.dailyRows,
    granularity: 'daily',
    targets,
    periodLabel: payload.periodNoun
  });
  body.innerHTML = buildUnifiedOverviewHtml({
    ...payload.viewParams,
    targets,
    compareHubHtml
  });
  bindOverviewHub(body, () => renderPeriodFromCache(lastRenderedPayload));
}

let controlsHost;

function getControlsHost() {
  if (controlsHost?.isConnected) return controlsHost;
  controlsHost = root?.closest?.('.db-page') || root;
  return controlsHost;
}

function isWeeklyPaneHidden() {
  if (!root) return true;
  if (root.classList.contains('hidden')) return true;
  if (root.closest?.('.page')?.classList.contains('hidden')) return true;
  const scope = root.closest?.('.db-page')?.dataset?.scope;
  return scope === '3' || scope === '6' || scope === '12';
}

export function setSummaryMode(mode) {
  summaryMode = mode === 'monthly' ? 'monthly' : 'weekly';
  void renderWeekly();
}

export function mountWeekly(el) {
  root = el;
  const pageHost = el.closest?.('.db-page');
  controlsHost = pageHost || el;
  const hasUnifiedControls = Boolean(pageHost && $('#wk-prev', pageHost) && $('#wk-range', pageHost) && $('#wk-next', pageHost));

  root.innerHTML = hasUnifiedControls
    ? `<div id="wk-body" class="grid grid-cols-1 lg:grid-cols-3 gap-4 md:gap-6"></div>`
    : `
  <div class="space-y-4">
    <div class="card !py-2.5 !px-3.5 sm:!px-4 flex flex-wrap items-center justify-between gap-2.5">
      <div class="flex items-center gap-1.5 min-w-0">
        <button id="wk-prev" type="button" class="btn btn-ghost !px-2.5 min-w-[44px] min-h-[44px]" aria-label="ช่วงก่อน">${iconSvg('chevron-left', { size: 16 })}</button>
        <p id="wk-range" class="text-sm font-bold text-slate-800 tabular-nums px-1 truncate"></p>
        <button id="wk-next" type="button" class="btn btn-ghost !px-2.5 min-w-[44px] min-h-[44px]" aria-label="ช่วงถัดไป">${iconSvg('chevron-right', { size: 16 })}</button>
        <button id="wk-today" type="button" class="btn btn-soft btn-sm hidden shrink-0">ปัจจุบัน</button>
      </div>
      <div class="tm-seg tm-seg--2 shrink-0" role="tablist" aria-label="ช่วงสรุปข้อมูล">
        <button id="sum-week" type="button" role="tab" aria-selected="true" class="tm-seg-btn is-active">รายสัปดาห์</button>
        <button id="sum-month" type="button" role="tab" aria-selected="false" class="tm-seg-btn">รายเดือน</button>
      </div>
    </div>
    <div id="wk-body" class="grid grid-cols-1 lg:grid-cols-3 gap-4 md:gap-6"></div>
  </div>`;

  const host = getControlsHost();
  const prevBtn = $('#wk-prev', host);
  const nextBtn = $('#wk-next', host);
  const todayBtn = $('#wk-today', host);
  if (prevBtn) {
    prevBtn.onclick = () => {
      if (summaryMode === 'monthly') selectedMonth = shiftMonth(selectedMonth, -1);
      else weekStart = addDays(weekStart, -7);
      void renderWeekly();
    };
  }
  if (nextBtn) {
    nextBtn.onclick = () => {
      if (summaryMode === 'monthly') selectedMonth = shiftMonth(selectedMonth, 1);
      else weekStart = addDays(weekStart, 7);
      void renderWeekly();
    };
  }
  if (todayBtn) {
    todayBtn.onclick = () => {
      resetWeeklyToToday();
      void renderWeekly();
    };
  }
  if (!hasUnifiedControls) {
    const wBtn = $('#sum-week', host);
    const mBtn = $('#sum-month', host);
    if (wBtn) wBtn.onclick = () => setSummaryMode('weekly');
    if (mBtn) mBtn.onclick = () => setSummaryMode('monthly');
  }
  if (!window.__tmWeeklyListenersBound) {
    window.__tmWeeklyListenersBound = true;
    window.addEventListener('trackme:overview-refresh', () => {
      if (root?.isConnected && !isWeeklyPaneHidden()) void renderWeekly();
    });
    window.addEventListener('trackme:weekly-mode', e => {
      if (!root?.isConnected) return;
      const mode = e.detail?.mode;
      if (mode === 'weekly' || mode === 'monthly') setSummaryMode(mode);
    });
  }
  void renderWeekly();
}

export function resetWeeklyToToday() {
  const today = localDateStr();
  weekStart = mondayOf(today);
  selectedMonth = today.slice(0, 7);
}

export async function renderWeekly() {
  if (!root || (!state.uid && !isPreviewMode())) return;
  const host = getControlsHost();
  const pageScope = root.closest?.('.db-page')?.dataset?.scope;
  if (pageScope === 'weekly' || pageScope === 'monthly') summaryMode = pageScope;
  if (isWeeklyPaneHidden()) return;

  if (!root.closest?.('.db-page')) {
    const weekBtn = $('#sum-week', host);
    const monthBtn = $('#sum-month', host);
    if (weekBtn && monthBtn) {
      weekBtn.className = `tm-seg-btn ${summaryMode === 'weekly' ? 'is-active' : ''}`;
      monthBtn.className = `tm-seg-btn ${summaryMode === 'monthly' ? 'is-active' : ''}`;
      weekBtn.setAttribute('aria-selected', String(summaryMode === 'weekly'));
      monthBtn.setAttribute('aria-selected', String(summaryMode === 'monthly'));
    }
  }
  const prevBtn = $('#wk-prev', host);
  const nextBtn = $('#wk-next', host);
  if (prevBtn) prevBtn.setAttribute('aria-label', summaryMode === 'monthly' ? 'เดือนก่อน' : 'สัปดาห์ก่อน');
  if (nextBtn) nextBtn.setAttribute('aria-label', summaryMode === 'monthly' ? 'เดือนถัดไป' : 'สัปดาห์ถัดไป');
  if (summaryMode === 'monthly') return renderMonthly();

  const uid = state.uid;
  const epoch = getAuthEpoch();
  const my = ++seq;
  const end = addDays(weekStart, 6);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const today = localDateStr();
  const isCurrentWeek = weekStart >= mondayOf(today);
  const rangeLabel = `${fmtDate(weekStart)} – ${fmtDate(end)}`;
  const rangeEl = $('#wk-range', host);
  if (rangeEl) rangeEl.textContent = `${rangeLabel}${weekStart === mondayOf(today) ? ' (สัปดาห์นี้)' : ''}`;
  if (nextBtn) nextBtn.disabled = isCurrentWeek;
  const todayBtn = $('#wk-today', host);
  if (todayBtn) {
    todayBtn.textContent = 'สัปดาห์นี้';
    todayBtn.classList.toggle('hidden', isCurrentWeek);
  }
  saveLastOverviewRange({ from: weekStart, to: end, label: `สัปดาห์ ${rangeLabel}` });
  renderLoadingSkeleton('กำลังโหลดสรุปรายสัปดาห์...');

  let food = [];
  let foodError = false;
  try {
    food = (await getFoodRecordsInRange(uid, weekStart, end)).docs.map(d => d.data());
  } catch {
    foodError = true;
  }
  if (my !== seq || !isAuthEpochCurrent(epoch, uid)) return;

  const T = getTargets();
  const byDay = Object.fromEntries(days.map(d => [d, { cal: 0, p: 0, n: 0 }]));
  food.forEach(f => {
    const x = byDay[f.date];
    if (x) {
      x.cal += num(f.calories);
      x.p += num(f.protein);
      x.n += 1;
    }
  });
  const logged = days.filter(d => byDay[d].n > 0 && d <= today);
  const avgCal = avg(logged.map(d => byDay[d].cal));
  const avgP = avg(logged.map(d => byDay[d].p));
  const over = logged.filter(d => byDay[d].cal > T.kcal * 1.1).length;
  const under = logged.filter(d => byDay[d].cal < T.kcal * 0.8).length;

  const metrics = summarizePeriodMetrics({
    start: weekStart,
    end,
    prevStart: addDays(weekStart, -7),
    prevEnd: addDays(weekStart, -1),
    body: state.body,
    workouts: state.workouts,
    symptoms: state.symptoms,
    period: state.period
  });
  const fin = summarizeFinanceRange(state.expenses, weekStart, end);
  const invRem = inventoryAndReminderSummary(today);
  const tips = buildFoodInsights({
    foodError,
    loggedCount: logged.length,
    totalDays: 7,
    periodLabel: 'สัปดาห์นี้',
    avgP,
    targetProtein: T.protein,
    over,
    under,
    periodMetrics: metrics,
    compareEnd: end,
    today,
    weightCompareLabel: 'เทียบสัปดาห์ก่อน'
  });

  const dailyRows = aggregateDailyComparison({
    start: weekStart,
    end,
    food,
    body: state.body,
    workouts: state.workouts,
    expenses: state.expenses,
    today
  });

  lastRenderedPayload = {
    dailyRows,
    periodNoun: 'สัปดาห์นี้',
    viewParams: {
      foodError,
      loggedCount: logged.length,
      totalDays: 7,
      avgCal,
      avgP,
      over,
      under,
      metrics,
      fin,
      invRem,
      tips,
      weightCompareLabel: 'เทียบสัปดาห์ก่อน',
      periodNoun: 'สัปดาห์นี้',
      chartHtml: !logged.length && foodError
        ? emptyState({ icon: 'food', title: 'โหลดบันทึกอาหารไม่สำเร็จในขณะนี้', description: 'แสดงข้อมูลส่วนอื่นที่มีอยู่ในเครื่องให้ตามปกติ' })
        : ''
    }
  };
  renderPeriodFromCache(lastRenderedPayload);
}

async function renderMonthly() {
  const uid = state.uid;
  const epoch = getAuthEpoch();
  const my = ++seq;
  const [y, m] = selectedMonth.split('-').map(Number);
  const start = `${selectedMonth}-01`;
  const end = monthEndDate(selectedMonth);
  const prevYm = shiftMonth(selectedMonth, -1);
  const prevStart = `${prevYm}-01`;
  const prevEnd = monthEndDate(prevYm);
  const today = localDateStr();
  const host = getControlsHost();
  const isCurrentMonth = selectedMonth >= today.slice(0, 7);
  const monthCaption = new Date(y, m - 1, 1).toLocaleDateString('th-TH', { month: 'long', year: 'numeric' });
  const rangeEl = $('#wk-range', host);
  const nextBtn = $('#wk-next', host);
  const todayBtn = $('#wk-today', host);
  if (rangeEl) rangeEl.textContent = monthCaption;
  if (nextBtn) nextBtn.disabled = isCurrentMonth;
  if (todayBtn) {
    todayBtn.textContent = 'เดือนนี้';
    todayBtn.classList.toggle('hidden', isCurrentMonth);
  }
  saveLastOverviewRange({ from: start, to: end > today && isCurrentMonth ? today : end, label: `เดือน${monthCaption}` });
  renderLoadingSkeleton('กำลังโหลดสรุปรายเดือน...');

  let food = [];
  let foodError = false;
  try {
    food = (await getFoodRecordsInRange(uid, start, end)).docs.map(d => d.data());
  } catch {
    foodError = true;
  }
  if (my !== seq || !isAuthEpochCurrent(epoch, uid)) return;

  const T = getTargets();
  const daysInMonth = Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${selectedMonth}-${String(i + 1).padStart(2, '0')}`);
  const byDay = Object.fromEntries(daysInMonth.map(d => [d, { cal: 0, p: 0, n: 0 }]));
  food.forEach(f => {
    const x = byDay[f.date];
    if (x) {
      x.cal += num(f.calories);
      x.p += num(f.protein);
      x.n += 1;
    }
  });
  const logged = daysInMonth.filter(d => byDay[d].n > 0 && d <= today);
  const avgCal = avg(logged.map(d => byDay[d].cal));
  const avgP = avg(logged.map(d => byDay[d].p));
  const over = logged.filter(d => byDay[d].cal > T.kcal * 1.1).length;
  const under = logged.filter(d => byDay[d].cal < T.kcal * 0.8).length;

  const metrics = summarizePeriodMetrics({
    start,
    end,
    prevStart,
    prevEnd,
    body: state.body,
    workouts: state.workouts,
    symptoms: state.symptoms,
    period: state.period
  });
  const fin = summarizeFinanceRange(state.expenses, start, end);
  const invRem = inventoryAndReminderSummary(today);
  const tips = buildFoodInsights({
    foodError,
    loggedCount: logged.length,
    totalDays: daysInMonth.length,
    periodLabel: 'เดือนนี้',
    avgP,
    targetProtein: T.protein,
    over,
    under,
    periodMetrics: metrics,
    compareEnd: end,
    today,
    weightCompareLabel: 'เทียบเดือนก่อน'
  });

  const dailyRows = aggregateDailyComparison({
    start,
    end,
    food,
    body: state.body,
    workouts: state.workouts,
    expenses: state.expenses,
    today
  });

  lastRenderedPayload = {
    dailyRows,
    periodNoun: 'เดือนนี้',
    viewParams: {
      foodError,
      loggedCount: logged.length,
      totalDays: daysInMonth.length,
      avgCal,
      avgP,
      over,
      under,
      metrics,
      fin,
      invRem,
      tips,
      weightCompareLabel: 'เทียบเดือนก่อน',
      periodNoun: 'เดือนนี้',
      chartHtml: !logged.length && foodError
        ? emptyState({ icon: 'food', title: 'โหลดบันทึกอาหารเดือนนี้ไม่สำเร็จ', description: 'แสดงข้อมูลส่วนอื่นที่มีอยู่ในเครื่องให้ตามปกติ' })
        : ''
    }
  };
  renderPeriodFromCache(lastRenderedPayload);
}
