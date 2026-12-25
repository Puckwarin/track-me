import { state, registerAccountResetHook } from './state.js';
import { isPreviewMode } from './preview.js';
import { $, esc, fmtDate, localDateStr, addDays, daysBetween, round1, toast, openModal, mondayOf, monthEndDate } from './util.js';
import { periodStats } from './periodStats.js';
import { bodyLatest, resolvedSleepHours, sortBodyDesc } from './bodyStats.js';
import { syncLineText, renderSyncStatus } from './sync.js';
import { iconSvg, iconBubble } from './icons.js';
import { summarizeWorkoutCollection, formatIntensityBreakdown } from './workoutConstants.js';
import { summarizeFinanceRange } from './overviewLogic.js';
import { bindChartInspector } from './ui.js';
import { HEALTH_SNAPSHOT_RANGES, HEALTH_SNAPSHOT_CHART_MODES, buildHealthSnapshotModel, renderHealthSnapshotChartSvg } from './healthSnapshot.js';

let current = null;
let activeRangeDays = 14;
let activeChartMode = 'combo';
let prefsUid = null;
const visibleSeries = {
  weight: true,
  sleepHours: true,
  steps: true
};

const cacheKey = () => 'summary_cache_' + state.uid;
const chartModeKey = () => 'hs_chart_mode_' + state.uid;
const fmtMoney = n => Math.round(n || 0).toLocaleString();

function syncChartModePref() {
  const uid = state.uid || null;
  if (uid === prefsUid) return;
  prefsUid = uid;
  activeChartMode = 'combo';
  if (!uid || isPreviewMode() || typeof localStorage === 'undefined') return;
  try {
    const saved = localStorage.getItem(chartModeKey());
    if (HEALTH_SNAPSHOT_CHART_MODES.includes(saved)) activeChartMode = saved;
  } catch {}
}

export function clearSummaryCache(uid = state.uid) {
  current = null;
  activeChartMode = 'combo';
  prefsUid = null;
  if (uid && typeof localStorage !== 'undefined') {
    localStorage.removeItem('summary_cache_' + uid);
  }
}

registerAccountResetHook(() => {
  current = null;
  activeRangeDays = 14;
  activeChartMode = 'combo';
  prefsUid = null;
  visibleSeries.weight = true;
  visibleSeries.sleepHours = true;
  visibleSeries.steps = true;
  if (typeof document === 'undefined') return;
  const host = $('#health-snapshot') || $('#summary-grid');
  if (host && !state.uid) host.innerHTML = '';
});

function compactBodyForCache(items) {
  return sortBodyDesc(items)
    .filter(r => r?.date && (typeof r.weight === 'number' || resolvedSleepHours(r) !== null || typeof r.steps === 'number'))
    .slice(0, 65)
    .map(r => ({
      date: r.date,
      ...(typeof r.weight === 'number' ? { weight: r.weight } : {}),
      ...(typeof r.sleepHours === 'number' ? { sleepHours: r.sleepHours } : {}),
      ...(typeof r.sleepMinutes === 'number' ? { sleepMinutes: r.sleepMinutes } : {}),
      ...(typeof r.steps === 'number' ? { steps: r.steps } : {})
    }));
}

function buildLiveSummary() {
  const today = localDateStr();
  const ym = today.slice(0, 7);
  const wkStart = mondayOf(today);
  const wkEnd = addDays(wkStart, 6);

  const monthFin = summarizeFinanceRange(state.expenses, `${ym}-01`, monthEndDate(ym));
  const finance = { ym, income: monthFin.income, expense: monthFin.expense, net: monthFin.net, count: monthFin.count };

  const wkWorkouts = (state.workouts || []).filter(w => w.date >= wkStart && w.date <= wkEnd);
  const doneWorkouts = wkWorkouts.filter(w => w.status !== 'planned');
  const plannedWorkouts = wkWorkouts.filter(w => w.status === 'planned');
  const wSum = summarizeWorkoutCollection(doneWorkouts);
  const workouts = {
    doneCount: doneWorkouts.length,
    plannedCount: plannedWorkouts.length,
    minutes: Math.round(wSum.totalMinutes),
    kcal: wSum.totalKcal,
    intensitySummary: formatIntensityBreakdown(wSum.byIntensity),
    avgSessionRpe: wSum.avgSessionRpe
  };

  return {
    period: periodStats(state.period || []),
    body: bodyLatest(state.body || []),
    bodySeries: compactBodyForCache(state.body || []),
    finance,
    workouts
  };
}

function readCachedSummary() {
  if (!state.uid || isPreviewMode() || typeof localStorage === 'undefined') return null;
  try {
    return JSON.parse(localStorage.getItem(cacheKey()) || 'null');
  } catch {
    return null;
  }
}

function seriesSwatchSvg(key, chartMode = 'combo') {
  if (chartMode === 'bar') {
    if (key === 'steps') {
      return `<svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true"><rect x="2" y="4" width="4" height="7" rx="1.2" fill="currentColor" opacity="0.55"/><rect x="8.5" y="1.5" width="4.5" height="9.5" rx="1.2" fill="currentColor" opacity="0.85"/></svg>`;
    }
    return `<svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true"><rect x="2" y="4" width="4" height="7" rx="1.2" fill="currentColor" opacity="0.72"/><rect x="8.5" y="1.5" width="4.5" height="9.5" rx="1.2" fill="currentColor"/></svg>`;
  }
  if (key === 'weight') {
    return `<svg width="20" height="12" viewBox="0 0 20 12" aria-hidden="true"><line x1="1" y1="6" x2="19" y2="6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="10" cy="6" r="3" fill="currentColor"/></svg>`;
  }
  if (key === 'sleepHours') {
    return `<svg width="20" height="12" viewBox="0 0 20 12" aria-hidden="true"><line x1="1" y1="6" x2="19" y2="6" stroke="currentColor" stroke-width="2" stroke-dasharray="4 2.5" stroke-linecap="round"/><circle cx="10" cy="6" r="3" fill="#FFFFFF" stroke="currentColor" stroke-width="1.8"/></svg>`;
  }
  if (chartMode === 'line') {
    return `<svg width="20" height="12" viewBox="0 0 20 12" aria-hidden="true"><line x1="1" y1="6" x2="19" y2="6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="10" cy="6" r="2.8" fill="currentColor"/></svg>`;
  }
  return `<svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true"><rect x="2" y="4" width="4" height="7" rx="1.2" fill="currentColor" opacity="0.65"/><rect x="8.5" y="1.5" width="4.5" height="9.5" rx="1.2" fill="currentColor"/></svg>`;
}

function renderLoadingSkeletonHtml() {
  return `
    <div class="hs-skeleton space-y-3" aria-busy="true" aria-label="กำลังโหลดข้อมูลภาพรวมสุขภาพ">
      <div class="hs-metrics">
        <div class="hs-stat"><span class="hs-skel-line w-14 h-3"></span><span class="hs-skel-line w-20 h-5 mt-1.5"></span></div>
        <div class="hs-stat"><span class="hs-skel-line w-14 h-3"></span><span class="hs-skel-line w-20 h-5 mt-1.5"></span></div>
        <div class="hs-stat"><span class="hs-skel-line w-14 h-3"></span><span class="hs-skel-line w-20 h-5 mt-1.5"></span></div>
      </div>
      <div class="hs-skel-box h-48 rounded-2xl"></div>
    </div>`;
}

function formatComparisonBadge(comparison, { unit = '', integer = false, toneMode = 'positive-up', days = 14 } = {}) {
  if (!comparison) return '';
  const { diff, direction, prevAvg, isToday } = comparison;
  const iconName = direction === 'up' ? 'arrow-up' : (direction === 'down' ? 'arrow-down' : 'minus');
  const fmtAbs = v => (integer ? Math.round(Math.abs(v)).toLocaleString() : round1(Math.abs(v)));
  const fmtPrev = integer ? Math.round(prevAvg).toLocaleString() : round1(prevAvg);
  const diffLabel = direction === 'flat'
    ? 'เท่าเดิม'
    : `${diff > 0 ? '+' : '-'}${fmtAbs(diff)}${unit ? ` ${unit}` : ''}`;

  let toneCls = 'is-flat';
  if (direction !== 'flat') {
    if (toneMode === 'neutral') toneCls = 'is-neutral';
    else toneCls = direction === 'up' ? 'is-positive' : 'is-negative';
  }

  const refPrefix = isToday ? 'วันนี้' : 'ล่าสุด';
  const dirWords = direction === 'up' ? 'เพิ่มขึ้น' : (direction === 'down' ? 'ลดลง' : 'เท่ากับ');
  const unitText = unit ? ` ${unit}` : '';
  const tipText = `${refPrefix}เทียบเฉลี่ย ${days} วันก่อนหน้า (${fmtPrev}${unitText})`;
  const ariaText = direction === 'flat'
    ? `${refPrefix}${dirWords}เฉลี่ย ${days} วันก่อนหน้า (${fmtPrev}${unitText})`
    : `${refPrefix}${dirWords} ${fmtAbs(diff)}${unitText} เทียบเฉลี่ย ${days} วันก่อนหน้า (${fmtPrev}${unitText})`;

  return `<span class="hs-stat-badge-row"><span class="hs-delta-badge ${toneCls} tabular-nums" title="${esc(tipText)}" aria-label="${esc(ariaText)}">${iconSvg(iconName, { size: 11 })}<span>${esc(diffLabel)}</span></span></span>`;
}

function buildHealthSnapshotHtml(model) {
  const { weight, sleepHours, steps } = model.latest;

  const weightBadge = formatComparisonBadge(weight?.comparison, {
    unit: 'กก.',
    integer: false,
    toneMode: 'neutral',
    days: model.days
  });
  const sleepBadge = formatComparisonBadge(sleepHours?.comparison, {
    unit: 'ชม.',
    integer: false,
    toneMode: 'positive-up',
    days: model.days
  });
  const stepsBadge = formatComparisonBadge(steps?.comparison, {
    unit: '',
    integer: true,
    toneMode: 'positive-up',
    days: model.days
  });

  const weightSub = weight?.comparison
    ? `เฉลี่ยก่อนหน้า ${weight.comparison.prevAvg} กก.`
    : (weight
      ? (weight.delta !== null && weight.delta !== 0
        ? `${weight.delta > 0 ? '+' : ''}${weight.delta} กก. ใน ${model.days} วัน`
        : esc(fmtDate(weight.date)))
      : 'แตะเพื่อบันทึก');
  const weightSubTone = !weight?.comparison && weight?.delta != null && weight.delta !== 0
    ? (weight.delta < 0 ? 'text-emerald-700' : 'text-amber-700')
    : 'text-slate-500';

  const sleepSub = sleepHours?.comparison
    ? `เฉลี่ยก่อนหน้า ${sleepHours.comparison.prevAvg} ชม.`
    : (sleepHours
      ? (sleepHours.avg !== null ? `เฉลี่ย ${sleepHours.avg} ชม.` : esc(fmtDate(sleepHours.date)))
      : 'แตะเพื่อบันทึก');

  const stepsSub = steps?.comparison
    ? `เฉลี่ยก่อนหน้า ${steps.comparison.prevAvg.toLocaleString()}`
    : (steps
      ? (steps.avg !== null ? `เฉลี่ย ${steps.avg.toLocaleString()}` : esc(fmtDate(steps.date)))
      : 'แตะเพื่อบันทึก');

  const metricsHtml = `
    <div class="hs-metrics">
      <button type="button" data-page-go="body" class="hs-stat text-left" title="ไปหน้าบันทึกน้ำหนัก">
        <span class="hs-stat-label">${iconSvg('body', { size: 13 })}<span>น้ำหนักล่าสุด</span></span>
        <span class="hs-stat-value tabular-nums">${weight ? `${weight.value}<small> กก.</small>` : '<span class="hs-stat-empty">—</span>'}</span>
        ${weightBadge}
        <span class="hs-stat-sub tabular-nums ${weightSubTone}">${weightSub}</span>
      </button>
      <button type="button" data-page-go="body" class="hs-stat text-left" title="ไปหน้าบันทึกการนอน">
        <span class="hs-stat-label">${iconSvg('sleep', { size: 13 })}<span>การนอนล่าสุด</span></span>
        <span class="hs-stat-value tabular-nums">${sleepHours ? `${sleepHours.value}<small> ชม.</small>` : '<span class="hs-stat-empty">—</span>'}</span>
        ${sleepBadge}
        <span class="hs-stat-sub tabular-nums text-slate-500">${sleepSub}</span>
      </button>
      <button type="button" data-page-go="body" class="hs-stat text-left" title="ไปหน้าบันทึกก้าวเดิน">
        <span class="hs-stat-label">${iconSvg('steps', { size: 13 })}<span>ก้าวเดินล่าสุด</span></span>
        <span class="hs-stat-value tabular-nums">${steps ? `${steps.value.toLocaleString()}<small> ก้าว</small>` : '<span class="hs-stat-empty">—</span>'}</span>
        ${stepsBadge}
        <span class="hs-stat-sub tabular-nums text-slate-500">${stepsSub}</span>
      </button>
    </div>`;

  if (!model.hasAnyOverall) {
    return `
      ${metricsHtml}
      <div class="hs-empty rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-5 text-center space-y-2.5 mt-3">
        <div class="flex justify-center">${iconBubble('body')}</div>
        <p class="text-sm font-semibold text-slate-800">ยังไม่มีข้อมูลน้ำหนัก การนอน หรือก้าวเดิน</p>
        <p class="text-xs text-slate-500 leading-relaxed max-w-md mx-auto">บันทึกน้ำหนัก ชั่วโมงการนอน หรือนำเข้าก้าวเดิน เพื่อดูแนวโน้มทั้ง 3 อย่างรวมกันในกราฟเดียว</p>
        <div class="pt-1">
          <button type="button" data-page-go="body" class="btn btn-primary btn-sm">บันทึกข้อมูลร่างกายครั้งแรก</button>
        </div>
      </div>`;
  }

  const rangeBtnsHtml = HEALTH_SNAPSHOT_RANGES.map(days => {
    const isActive = model.days === days;
    return `<button type="button" data-hs-range="${days}" aria-pressed="${isActive ? 'true' : 'false'}" class="tm-seg-btn whitespace-nowrap ${isActive ? 'is-active' : ''}">${days} วัน</button>`;
  }).join('');

  const modeMeta = [
    { key: 'combo', label: 'ผสม', icon: 'sliders', title: 'กราฟผสม: น้ำหนัก/นอนแบบเส้น และก้าวเดินแบบแท่ง' },
    { key: 'line', label: 'เส้น', icon: 'health', title: 'แสดงทุกชุดข้อมูลเป็นกราฟเส้น' },
    { key: 'bar', label: 'แท่ง', icon: 'overview', title: 'แสดงทุกชุดข้อมูลเป็นกราฟแท่ง' }
  ];
  const modeBtnsHtml = modeMeta.map(m => {
    const isActive = activeChartMode === m.key;
    return `<button type="button" data-hs-mode="${m.key}" aria-pressed="${isActive ? 'true' : 'false'}" title="${esc(m.title)}" class="tm-seg-btn whitespace-nowrap ${isActive ? 'is-active' : ''}">${iconSvg(m.icon, { size: 13 })}<span>${esc(m.label)}</span></button>`;
  }).join('');

  const seriesMeta = [
    { key: 'weight', label: 'น้ำหนัก (กก.)', count: model.counts.weightCount, tone: 'is-weight' },
    { key: 'sleepHours', label: 'การนอน (ชม.)', count: model.counts.sleepCount, tone: 'is-sleep' },
    { key: 'steps', label: 'ก้าวเดิน', count: model.counts.stepsCount, tone: 'is-steps' }
  ];

  const seriesBtnsHtml = seriesMeta.map(item => {
    const hasData = item.count > 0;
    const isOn = visibleSeries[item.key] !== false && hasData;
    return `<button type="button" data-hs-series="${item.key}" aria-pressed="${isOn ? 'true' : 'false'}" ${hasData ? '' : 'disabled'} class="hs-series-btn ${item.tone}${isOn ? ' is-on' : ''}${hasData ? '' : ' is-empty'}" title="${hasData ? `สลับแสดง${item.label}` : `ยังไม่มีข้อมูล${item.label}ในช่วง ${model.days} วัน`}">
      <span class="hs-series-swatch">${seriesSwatchSvg(item.key, activeChartMode)}</span>
      <span>${esc(item.label)}</span>
    </button>`;
  }).join('');

  const windowNote = model.isHistoricalWindow
    ? `ช่วงข้อมูลล่าสุดถึง ${esc(fmtDate(model.endDate))}`
    : `${model.days} วันล่าสุด (${esc(fmtDate(model.startDate))} – ${esc(fmtDate(model.endDate))})`;

  const svgHtml = renderHealthSnapshotChartSvg(model, { visibleSeries, chartMode: activeChartMode });

  return `
    ${metricsHtml}
    <div class="hs-toolbar">
      <div class="hs-series-bar" role="group" aria-label="เลือกข้อมูลที่แสดงบนกราฟ">
        ${seriesBtnsHtml}
      </div>
      <div class="hs-view-controls">
        <div class="tm-seg tm-seg--3 hs-mode-seg" role="group" aria-label="เลือกรูปแบบกราฟ">
          ${modeBtnsHtml}
        </div>
        <div class="tm-seg tm-seg--3 hs-range-seg" role="group" aria-label="ช่วงเวลาของกราฟ">
          ${rangeBtnsHtml}
        </div>
      </div>
    </div>
    <p class="hs-window-note">${windowNote}</p>
    <div id="hs-chart-stage" class="hs-chart-stage">
      ${svgHtml}
    </div>`;
}

// การ์ด Health Snapshot บนหน้าแรก (น้ำหนัก · การนอน · ก้าวเดิน ในกราฟเดียว + คัดลอกสรุป)
export function renderSummary() {
  const host = $('#health-snapshot') || $('#summary-grid');
  if (!host) return;
  syncChartModePref();

  const liveAll = Boolean(state.loaded.period && state.loaded.body);
  const liveBody = Boolean(state.loaded.body);
  let cached = null;
  let s = null;

  if (liveAll) {
    s = buildLiveSummary();
    if (state.uid && !isPreviewMode() && typeof localStorage !== 'undefined') {
      try { localStorage.setItem(cacheKey(), JSON.stringify(s)); } catch {}
    }
  } else {
    cached = readCachedSummary();
    s = liveBody ? buildLiveSummary() : cached;
  }
  current = s;

  if (!liveBody && !cached?.bodySeries && !state.body?.length) {
    host.innerHTML = renderLoadingSkeletonHtml();
    renderSyncStatus();
    return;
  }

  const recordsForChart = liveBody || state.body?.length
    ? state.body
    : (Array.isArray(cached?.bodySeries) ? cached.bodySeries : []);

  const model = buildHealthSnapshotModel(recordsForChart, { days: activeRangeDays });
  host.innerHTML = buildHealthSnapshotHtml(model);

  const chartStage = $('#hs-chart-stage', host);
  if (chartStage) {
    bindChartInspector(chartStage, {
      hint: 'แตะหรือชี้บนกราฟเพื่อดูค่าน้ำหนัก การนอน และก้าวเดินรายวัน'
    });
  }

  if (!host.dataset.hsBound) {
    host.dataset.hsBound = '1';
    host.addEventListener('click', e => {
      const modeBtn = e.target.closest('[data-hs-mode]');
      if (modeBtn) {
        const nextMode = modeBtn.dataset.hsMode;
        if (HEALTH_SNAPSHOT_CHART_MODES.includes(nextMode) && nextMode !== activeChartMode) {
          activeChartMode = nextMode;
          if (state.uid && !isPreviewMode() && typeof localStorage !== 'undefined') {
            try { localStorage.setItem(chartModeKey(), nextMode); } catch {}
          }
          renderSummary();
        }
        return;
      }

      const rangeBtn = e.target.closest('[data-hs-range]');
      if (rangeBtn) {
        const nextDays = Number(rangeBtn.dataset.hsRange);
        if (HEALTH_SNAPSHOT_RANGES.includes(nextDays) && nextDays !== activeRangeDays) {
          activeRangeDays = nextDays;
          renderSummary();
        }
        return;
      }

      const seriesBtn = e.target.closest('[data-hs-series]');
      if (seriesBtn && !seriesBtn.disabled) {
        const key = seriesBtn.dataset.hsSeries;
        if (!(key in visibleSeries)) return;
        const nextVal = !visibleSeries[key];
        if (!nextVal) {
          const otherActive = Object.keys(visibleSeries).some(k => {
            if (k === key || !visibleSeries[k]) return false;
            const liveRecords = state.loaded.body || state.body?.length ? state.body : (readCachedSummary()?.bodySeries || []);
            const m = buildHealthSnapshotModel(liveRecords, { days: activeRangeDays });
            const countMap = { weight: m.counts.weightCount, sleepHours: m.counts.sleepCount, steps: m.counts.stepsCount };
            return countMap[k] > 0;
          });
          if (!otherActive) {
            toast('เปิดแสดงข้อมูลอย่างน้อย 1 รายการบนกราฟ');
            return;
          }
        }
        visibleSeries[key] = nextVal;
        renderSummary();
      }
    });
  }

  renderSyncStatus();
}

export function copySummary() {
  const s = current || (state.uid ? buildLiveSummary() : null);
  if (!s) return toast('ยังไม่มีข้อมูลให้คัดลอก', 'err');
  const p = s.period, b = s.body || {}, fin = s.finance, wo = s.workouts;
  const L = [`📊 สรุปภาพรวม Track Me (ณ ${fmtDate(localDateStr())})`];
  if (p) {
    L.push(`🌸 ประจำเดือนล่าสุด (LMP): ${fmtDate(p.lastStart)} (${daysBetween(p.lastStart, localDateStr())} วันที่แล้ว)`);
    if (p.avgCycle) L.push(`   รอบเฉลี่ย: ${p.avgCycle} วัน${p.next ? ` · คาดรอบหน้า ~${fmtDate(p.next)}` : ''}`);
    if (p.avgDur) L.push(`   มาเฉลี่ย: ${p.avgDur} วัน`);
  }
  if (b.weight) L.push(`⚖️ น้ำหนักล่าสุด: ${b.weight.v} กก. (${fmtDate(b.weight.d)})`);
  const m = [['อก', b.bust], ['เอว', b.waist], ['สะโพก', b.hip], ['แขน', b.arm], ['ขา', b.thigh]].filter(x => x[1]).map(x => `${x[0]} ${x[1].v}`);
  if (m.length) L.push(`📏 สัดส่วน: ${m.join(' / ')} ซม.`);
  if (b.sleepHours) L.push(`😴 การนอนล่าสุด: ${round1(b.sleepHours.v)} ชม. (${fmtDate(b.sleepHours.d)})`);
  if (b.steps) L.push(`👣 ก้าวเดินล่าสุด: ${Math.round(b.steps.v).toLocaleString()} ก้าว (${fmtDate(b.steps.d)})`);
  if (fin && fin.count) L.push(`💰 การเงินเดือนนี้: รับ ${fmtMoney(fin.income)} · จ่าย ${fmtMoney(fin.expense)} · ยอดรวม ${fin.net >= 0 ? '+' : ''}${fmtMoney(fin.net)} บาท`);
  if (wo && (wo.doneCount || wo.plannedCount)) {
    const extraParts = [
      `${wo.minutes} นาที`,
      wo.kcal ? `~${wo.kcal} kcal` : '',
      wo.intensitySummary ? `ความหนัก: ${wo.intensitySummary}` : '',
      wo.avgSessionRpe != null ? `RPE เฉลี่ย ${wo.avgSessionRpe}/10` : '',
      wo.plannedCount ? `แผนค้าง ${wo.plannedCount}` : ''
    ].filter(Boolean).join(' · ');
    L.push(`💪 ออกกำลังกายสัปดาห์นี้: ${wo.doneCount} ครั้ง (${extraParts})`);
  }
  L.push(syncLineText());
  const text = L.join('\n');
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(() => toast('คัดลอกสรุปแล้ว')).catch(() => showCopyFallback(text));
  } else {
    showCopyFallback(text);
  }
}

function showCopyFallback(text) {
  openModal(`
    <div class="flex justify-between items-center mb-2"><h3 class="font-bold text-base">คัดลอกสรุป</h3><button data-close type="button" class="tm-modal-close shrink-0" aria-label="ปิด">${iconSvg('close', { size: 18 })}</button></div>
    <textarea class="input min-h-48 text-xs font-mono" aria-label="ข้อความสรุปสำหรับคัดลอก" readonly>${esc(text)}</textarea>
    <div class="flex justify-end mt-3"><button data-close class="btn btn-primary text-xs">ปิด</button></div>
  `);
}
