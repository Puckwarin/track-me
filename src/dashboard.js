import { getDocs, query, where } from 'firebase/firestore';
import { userCol } from './firebase.js';
import { state } from './state.js';
import { getPreviewRecordsInRange, isPreviewMode } from './preview.js';
import { $, daysBetween, esc, localDateStr, monthEndDate, shiftMonth } from './util.js';
import { iconSvg } from './icons.js';
import { getTargets } from './profile.js';
import { bindChartInspector, detailsToggleHtml, emptyState, errorState, loadingState } from './ui.js';
import {
  aggregateMonthlyOverview,
  buildMonthKeys,
  summarizeFinanceRange,
  summarizeFoodDays,
  summarizePeriodMetrics
} from './overviewLogic.js';
import { buildFoodInsights, buildUnifiedOverviewHtml, inventoryAndReminderSummary } from './weekly.js';
import { barChartSvg, getChartPalette, lineChartSvg } from './chartPrimitives.js';

let root, dashboardData = null, dashboardDirty = true, loading = false, activeScope = 'weekly', activeMonthCount = 1;

const LONGTERM_RANGES = [3, 6, 12];
const isLongTermScope = scope => LONGTERM_RANGES.includes(Number(scope));

function formatMonthRangeCaption(monthCount) {
  const keys = buildMonthKeys(monthCount, localDateStr());
  const fmtMonth = ym => {
    const [y, m] = ym.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString('th-TH', { month: 'short', year: 'numeric' });
  };
  return `${fmtMonth(keys[0])} – ${fmtMonth(keys[keys.length - 1])}`;
}

function syncScopeUI() {
  if (!root) return;
  const page = $('.db-page', root);
  const longTerm = isLongTermScope(activeScope);
  const monthlyActive = activeScope === 'monthly' || longTerm;
  if (page) page.dataset.scope = String(activeScope);

  const states = [
    ['#sum-week', activeScope === 'weekly'],
    ['#sum-month', monthlyActive]
  ];
  for (const [sel, on] of states) {
    const b = $(sel, root);
    if (!b) continue;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-selected', String(on));
  }

  const spanSelect = $('#db-month-span', root);
  if (spanSelect) {
    spanSelect.classList.toggle('hidden', !monthlyActive);
    const val = longTerm ? String(activeMonthCount) : '1';
    if (spanSelect.value !== val) spanSelect.value = val;
  }

  $('#db-period-nav', root)?.classList.toggle('hidden', longTerm);
  $('#db-longterm-meta', root)?.classList.toggle('hidden', !longTerm);
  $('#db-weekly', root)?.classList.toggle('hidden', longTerm);
  $('#db-content', root)?.classList.toggle('hidden', !longTerm);

  if (longTerm) {
    const spanEl = $('#db-longterm-span', root);
    if (spanEl) spanEl.textContent = formatMonthRangeCaption(activeMonthCount);
  }
}

export function setOverviewScope(scope) {
  const numeric = Number(scope);
  const normalized = scope === 'weekly'
    ? 'weekly'
    : (LONGTERM_RANGES.includes(numeric) ? numeric : 'monthly');
  activeScope = normalized;
  activeMonthCount = isLongTermScope(normalized) ? numeric : 1;
  if (!root) return;
  syncScopeUI();
  if (isLongTermScope(activeScope)) {
    if (dashboardDirty || !dashboardData || dashboardData._monthsCount !== activeMonthCount) {
      void loadAndRender(activeMonthCount);
    }
  } else {
    window.dispatchEvent(new CustomEvent('trackme:weekly-mode', { detail: { mode: activeScope } }));
  }
}

export function mountDashboard(el) {
  root = el;
  activeScope = 'weekly';
  activeMonthCount = 1;
  dashboardDirty = true;
  root.innerHTML = `
  <div class="db-page lg:col-span-3" data-scope="weekly">
    <header class="db-header">
      <div class="db-heading">
        <h2>ประวัติ &amp; รายงาน</h2>
        <p class="hidden sm:block">สรุปรายสัปดาห์ รายเดือน แนวโน้มระยะยาว และส่งออกรายงานในหน้าเดียว</p>
      </div>
      <div class="db-controls">
        <div class="tm-seg tm-seg--2" role="tablist" aria-label="สลับมุมมองประวัติและรายงาน">
          <button type="button" role="tab" id="db-view-overview" data-page-go="overview" aria-pressed="true" aria-selected="true" class="tm-seg-btn is-active">ภาพรวม &amp; สรุป</button>
          <button type="button" role="tab" id="db-view-report" data-page-go="report" aria-pressed="false" aria-selected="false" class="tm-seg-btn">${iconSvg('report', { size: 14 })}<span>รายงาน (PDF / CSV)</span></button>
        </div>
      </div>
    </header>

    <section class="db-toolbar" aria-label="เลือกช่วงเวลาดูประวัติสุขภาพ">
      <div class="tm-seg tm-seg--2 db-scope-seg" role="tablist" aria-label="ช่วงเวลาสรุปและแนวโน้ม">
        <button type="button" id="sum-week" role="tab" aria-selected="true" aria-pressed="true" class="tm-seg-btn is-active">รายสัปดาห์</button>
        <button type="button" id="sum-month" role="tab" aria-selected="false" aria-pressed="false" class="tm-seg-btn">รายเดือน</button>
      </div>
      <div class="db-period-bar">
        <select id="db-month-span" class="input db-month-select hidden shrink-0" aria-label="เลือกระยะเวลารายเดือน">
          <option value="1">เดือนเดียว</option>
          <option value="3">ย้อนหลัง 3 เดือน</option>
          <option value="6">ย้อนหลัง 6 เดือน</option>
          <option value="12">ย้อนหลัง 12 เดือน</option>
        </select>
        <div id="db-period-nav" class="db-period-nav">
          <button id="wk-prev" type="button" class="btn btn-ghost !px-2.5 min-w-[44px] min-h-[44px]" aria-label="ช่วงก่อน">${iconSvg('chevron-left', { size: 16 })}</button>
          <p id="wk-range" class="text-sm font-bold text-slate-800 tabular-nums px-1 truncate flex-1"></p>
          <button id="wk-next" type="button" class="btn btn-ghost !px-2.5 min-w-[44px] min-h-[44px]" aria-label="ช่วงถัดไป">${iconSvg('chevron-right', { size: 16 })}</button>
          <button id="wk-today" type="button" class="btn btn-soft btn-sm hidden shrink-0">ปัจจุบัน</button>
        </div>
        <div id="db-longterm-meta" class="db-longterm-meta hidden">
          <span id="db-longterm-span" class="text-sm font-bold text-slate-800 tabular-nums"></span>
          <span class="text-xs text-slate-500">แตะกราฟเพื่อดูค่าแต่ละเดือน</span>
        </div>
      </div>
    </section>

    <div id="db-weekly" class="space-y-4" aria-live="polite"></div>
    <div id="db-content" class="db-content hidden" aria-live="polite">${loadingState({ label: 'กำลังรวบรวมข้อมูล…' })}</div>
  </div>`;

  $('#sum-week', root).addEventListener('click', () => setOverviewScope('weekly'));
  $('#sum-month', root).addEventListener('click', () => {
    setOverviewScope(activeMonthCount > 1 ? activeMonthCount : 'monthly');
  });
  $('#db-month-span', root).addEventListener('change', e => {
    const val = Number(e.target.value);
    setOverviewScope(LONGTERM_RANGES.includes(val) ? val : 'monthly');
  });

  window.addEventListener('trackme:theme', () => {
    if (root?.isConnected && dashboardData && isLongTermScope(activeScope)) render(activeMonthCount);
  });

  syncScopeUI();
}

export function resetDashboardToToday() {
  activeMonthCount = 1;
  dashboardDirty = true;
  if (activeScope !== 'weekly' && activeScope !== 'monthly') activeScope = 'monthly';
  if (root) {
    syncScopeUI();
    if (isLongTermScope(activeScope)) void loadAndRender(activeMonthCount);
  }
}

export function resetDashboardState() {
  dashboardData = null;
  dashboardDirty = true;
  activeScope = 'weekly';
  activeMonthCount = 1;
}

export function renderDashboard() {
  dashboardDirty = true;
  if (!root || loading || !isLongTermScope(activeScope)) return;
  if (root.closest?.('.page')?.classList.contains('hidden')) return;
  syncScopeUI();
  void loadAndRender(activeMonthCount);
}

async function loadAndRender(monthCount) {
  if (loading || (!state.uid && !isPreviewMode())) return;
  loading = true;
  $('#db-content', root).innerHTML = `<div class="card" role="status" aria-live="polite">${loadingState({ label: `กำลังรวบรวมข้อมูล ${monthCount} เดือน...` })}</div>`;
  try {
    const result = await loadData(monthCount);
    result._monthsCount = monthCount;
    dashboardData = result;
    dashboardDirty = false;
    render(monthCount);
  } catch (e) {
    $('#db-content', root).innerHTML = `<div class="card">${errorState({ message: `โหลดข้อมูลไม่สำเร็จ: ${e.message}` })}</div>`;
  } finally {
    loading = false;
  }
}

async function loadData(monthCount) {
  const today = localDateStr();
  const months = buildMonthKeys(monthCount, today);
  const from = `${months[0]}-01`;
  const to = today;

  let food = [];
  let foodError = false;
  try {
    food = isPreviewMode()
      ? getPreviewRecordsInRange('food_records', from, to)
      : (await getDocs(query(userCol(state.uid, 'food_records'), where('date', '>=', from), where('date', '<=', to)))).docs.map(d => ({ id: d.id, ...d.data() }));
  } catch {
    foodError = true;
  }

  let workouts = [];
  try {
    workouts = isPreviewMode()
      ? getPreviewRecordsInRange('workout_records', from, to)
      : (await getDocs(query(userCol(state.uid, 'workout_records'), where('date', '>=', from), where('date', '<=', to)))).docs.map(d => ({ id: d.id, ...d.data() }));
  } catch {
    workouts = (state.workouts || []).filter(w => (w.date || '') >= from && (w.date || '') <= to);
  }

  const body = (state.body || []).filter(b => b.date >= from && b.date <= to);
  const prevEnd = monthEndDate(shiftMonth(months[0], -1));
  const prevStart = `${shiftMonth(months[0], -monthCount)}-01`;
  const expenses = (state.expenses || []).filter(e => (e.date || '') >= from && (e.date || '') <= to);
  const targets = getTargets();

  const aggregated = aggregateMonthlyOverview({
    monthsCount: monthCount,
    today,
    food,
    workouts,
    body,
    expenses
  });

  return {
    ...aggregated,
    foodError,
    from,
    to,
    today,
    foodStats: summarizeFoodDays(food, { start: from, end: to, targetKcal: targets.kcal }),
    metrics: summarizePeriodMetrics({
      start: from,
      end: to,
      prevStart,
      prevEnd,
      body: state.body,
      workouts,
      symptoms: state.symptoms,
      period: state.period
    }),
    fin: summarizeFinanceRange(state.expenses, from, to)
  };
}

function render(monthCount) {
  if (!root || !dashboardData) return;
  const d = Array.isArray(dashboardData) ? dashboardData : (dashboardData.months || []);
  const { from, to, today, foodStats, metrics, fin, foodError } = dashboardData;
  const targets = getTargets();
  const totalDays = Math.max(1, daysBetween(from, to) + 1);

  const hasAnyData = d.some(r =>
    r.weight != null || r.avgKcal != null || r.workoutCount > 0 || r.expenseTotal > 0 || r.incomeTotal > 0
  ) || (metrics?.symptomDays || 0) > 0 || (metrics?.periodCount || 0) > 0;

  if (!hasAnyData) {
    $('#db-content', root).innerHTML = `<div class="card">${emptyState({
      icon: 'overview',
      title: `ยังไม่มีข้อมูลในช่วง ${monthCount} เดือนล่าสุด`,
      description: 'เริ่มบันทึกน้ำหนัก อาหาร ออกกำลังกาย หรือรายรับ-รายจ่าย เพื่อดูสรุปและกราฟแนวโน้มที่นี่'
    })}</div>`;
    return;
  }

  const palette = getChartPalette();
  const hasKcal = d.some(r => r.avgKcal != null);
  const foodChartHtml = hasKcal
    ? `<div id="db-food-trend" class="db-chart-slot">${barChartSvg({
        data: d.map(r => ({ ...r, chartVal: r.avgKcal ?? 0 })),
        labelKey: 'label',
        valueKey: 'chartVal',
        unit: 'kcal',
        width: 520,
        height: 170,
        padL: 30,
        padR: 16,
        padT: 14,
        padB: 26,
        showYAxis: false,
        targetValue: targets.kcal,
        targetLabel: `เป้า ${targets.kcal.toLocaleString()}`,
        ariaLabel: `กราฟแคลอรี่เฉลี่ยต่อวัน ${monthCount} เดือน`,
        barColorFn: (row, _i, pal) => (row.chartVal > targets.kcal * 1.1 ? pal.warning : pal.brandDark),
        tipFormatter: row => `${row.label}: ${row.avgKcal != null ? `${row.avgKcal.toLocaleString()} kcal/วัน` : 'ไม่มีบันทึก'}`,
        subFormatter: row => (row.foodDays ? `บันทึก ${row.foodDays} วัน` : 'ไม่มีบันทึก')
      })}</div>`
    : emptyState({
        icon: 'food',
        title: foodError ? 'โหลดบันทึกอาหารไม่สำเร็จในขณะนี้' : `ช่วง ${monthCount} เดือนนี้ยังไม่มีบันทึกอาหาร`,
        description: foodError ? 'แสดงข้อมูลส่วนอื่นที่มีอยู่ในเครื่องให้ตามปกติ' : ''
      });

  const hasWeight = d.some(r => r.weight != null);
  const weightExtraHtml = hasWeight
    ? `<div id="db-weight-trend" class="db-chart-slot pt-2 border-t border-slate-100">${lineChartSvg({
        data: d,
        labelKey: 'label',
        valueKey: 'weight',
        color: palette.brandDark,
        unit: 'กก.',
        decimals: 1,
        height: 130,
        ariaLabel: `กราฟแนวโน้มน้ำหนัก ${monthCount} เดือน`,
        emptyText: 'ยังไม่มีข้อมูลน้ำหนัก'
      })}</div>`
    : '';

  const hasWorkout = d.some(r => r.workoutCount > 0);
  const workoutExtraHtml = hasWorkout
    ? `<div id="db-workout-trend" class="db-chart-slot pt-2 border-t border-slate-100">${barChartSvg({
        data: d,
        labelKey: 'label',
        valueKey: 'workoutCount',
        color: palette.brandDark,
        unit: 'ครั้ง',
        decimals: 0,
        height: 120,
        ariaLabel: `กราฟจำนวนครั้งออกกำลังกาย ${monthCount} เดือน`,
        emptyText: 'ยังไม่มีบันทึกออกกำลังกาย'
      })}</div>`
    : '';

  const hasExpense = d.some(r => r.expenseTotal > 0);
  const financeExtraHtml = hasExpense
    ? `<div id="db-finance-trend" class="db-chart-slot pt-2 border-t border-slate-100">${barChartSvg({
        data: d,
        labelKey: 'label',
        valueKey: 'expenseTotal',
        color: palette.error,
        unit: 'บาท',
        decimals: 0,
        height: 120,
        ariaLabel: `กราฟรายจ่ายรายเดือน ${monthCount} เดือน`,
        emptyText: 'ยังไม่มีรายการรายจ่าย'
      })}</div>`
    : '';

  const comparisonTableHtml = `
    <details class="tm-details card space-y-3 lg:col-span-3" open>
      <summary class="tm-details-summary cursor-pointer list-none font-bold text-slate-800 text-sm">
        <span class="inline-flex items-center gap-2 min-w-0">${iconSvg('table', { size: 15, className: 'text-slate-600 shrink-0' })}<span>ตารางเปรียบเทียบรายเดือน (${monthCount} เดือน)</span></span>
        ${detailsToggleHtml()}
      </summary>
      <div class="overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="bg-white border border-slate-100">
            <tr>
              <th class="p-2">เดือน</th>
              <th class="p-2 text-right">น้ำหนัก</th>
              <th class="p-2 text-right">kcal/วัน</th>
              <th class="p-2 text-right">ออกกำลัง (ครั้ง)</th>
              <th class="p-2 text-right">ออกกำลัง (นาที)</th>
              <th class="p-2 text-right">ความหนัก / RPE</th>
              <th class="p-2 text-right">รายจ่าย</th>
              <th class="p-2 text-right">รายรับ</th>
              <th class="p-2 text-right">สุทธิ</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 tabular-nums">
            ${d.map(r => `<tr class="hover:bg-slate-50">
              <td class="p-2 font-medium">${esc(r.label)}</td>
              <td class="p-2 text-right">${r.weight != null ? r.weight + ' กก.' : '-'}</td>
              <td class="p-2 text-right">${r.avgKcal != null ? r.avgKcal.toLocaleString() + ' kcal' : '-'}</td>
              <td class="p-2 text-right">${r.workoutCount || '-'}</td>
              <td class="p-2 text-right">${r.workoutMin || r.workoutMinutes || '-'}</td>
              <td class="p-2 text-right">${esc([r.workoutIntensityText, r.workoutAvgRpe != null ? `RPE ${r.workoutAvgRpe}` : ''].filter(Boolean).join(' · ') || '-')}</td>
              <td class="p-2 text-right text-rose-600">${r.expenseTotal ? r.expenseTotal.toLocaleString() : '-'}</td>
              <td class="p-2 text-right text-emerald-700">${r.incomeTotal ? r.incomeTotal.toLocaleString() : '-'}</td>
              <td class="p-2 text-right font-semibold ${r.net >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${r.net !== 0 || r.expenseTotal || r.incomeTotal ? (r.net >= 0 ? '+' : '') + r.net.toLocaleString() : '-'}</td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </details>`;

  const invRem = inventoryAndReminderSummary(today);
  const tips = buildFoodInsights({
    foodError,
    loggedCount: foodStats.loggedCount,
    totalDays,
    periodLabel: `ช่วง ${monthCount} เดือนนี้`,
    avgP: foodStats.avgP,
    targetProtein: targets.protein,
    over: foodStats.over,
    under: foodStats.under,
    periodMetrics: metrics,
    compareEnd: to,
    today,
    weightCompareLabel: 'เทียบช่วงก่อน'
  });

  const contentEl = $('#db-content', root);
  contentEl.innerHTML = `<div class="grid grid-cols-1 lg:grid-cols-3 gap-4 md:gap-6">${buildUnifiedOverviewHtml({
    foodError,
    foodBadge: `เฉลี่ยรายเดือน (${monthCount} เดือน)`,
    loggedCount: foodStats.loggedCount,
    totalDays,
    avgCal: foodStats.avgCal,
    avgP: foodStats.avgP,
    over: foodStats.over,
    under: foodStats.under,
    targets,
    chartHtml: foodChartHtml,
    metrics,
    fin,
    invRem,
    tips,
    weightCompareLabel: 'เทียบช่วงก่อน',
    periodNoun: `ช่วง ${monthCount} เดือนนี้`,
    weightExtraHtml,
    workoutExtraHtml,
    financeExtraHtml,
    bottomExtraHtml: comparisonTableHtml
  })}</div>`;

  contentEl.querySelectorAll('.db-chart-slot').forEach(slot => {
    bindChartInspector(slot, { hint: 'แตะจุดหรือแท่งกราฟเพื่อดูข้อมูลรายเดือน' });
  });
}
