import { auth } from './firebase.js';
import { createRecordRepository } from './repositories/recordRepository.js';
import { firestoreRecordStore } from './repositories/firestoreRecordStore.js';
import { state, getAuthEpoch, isAuthEpochCurrent, registerAccountResetHook } from './state.js';
import { getPreviewRecordsInRange, isPreviewMode } from './preview.js';
import { SessionTransitionError, isSessionTransitionError } from './batch.js';
import { $, esc, fmtDate, fmtDateTime, localDateStr, addDays, daysBetween, round1, toCsv, downloadFile, toast } from './util.js';
import { periodStats } from './periodStats.js';
import { resolvedSleepHours, sortBodyDesc } from './bodyStats.js';
import { weightChartSvg } from './body.js';
import { SYMPTOMS, SEVERITY, MOODS, STRESS } from './symptoms.js';
import { syncLineText } from './sync.js';
import { summarizeFinanceRange } from './overviewLogic.js';
import { getLastOverviewRange } from './overviewCharts.js';
import {
  TYPES,
  SECTIONS,
  repLabel,
  formatIntensityLabel,
  formatWorkoutEvaluationParts,
  countMainCompletedSets,
  computeWorkoutTotalMinutes,
  buildWorkoutNotesText,
  summarizeWorkoutCollection,
  formatIntensityBreakdown,
  buildWorkoutCsvRows
} from './workoutConstants.js';
import { labFlag, refText } from './lab.js';
import { iconSvg } from './icons.js';
import { errorState, loadingState } from './ui.js';
import { getMeals } from './profile.js';
import { resolveRecordMealName } from './foodCalculations.js';
import { resolveExpenseDetail } from './expenseLogic.js';

const recordRepository = createRecordRepository(firestoreRecordStore);

let root, data = null;
let isGenerating = false;
let isExportingCsv = false;
let genSeq = 0;
let csvSeq = 0;

export const resolveExpenseReportDetail = resolveExpenseDetail;

export function buildExpenseReportCsvRows(expenses = []) {
  const expExportRows = (expenses || [])
    .filter(x => x && x.type !== 'transfer')
    .slice()
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  return [
    ['วันที่', 'ประเภท', 'หมวดหมู่', 'รายละเอียด', 'จำนวนเงิน', 'หมายเหตุ'],
    ...expExportRows.map(x => [
      x.date || '',
      x.type === 'income' ? 'รายรับ' : 'รายจ่าย',
      x.category || 'อื่น ๆ',
      resolveExpenseReportDetail(x),
      Number(x.amount) || 0,
      x.note || ''
    ])
  ];
}

function setRangeControlsDisabled(disabled) {
  if (!root) return;
  const fromEl = $('#r-from', root);
  const toEl = $('#r-to', root);
  if (fromEl) fromEl.disabled = Boolean(disabled);
  if (toEl) toEl.disabled = Boolean(disabled);
  const presets = $('#r-presets', root);
  if (presets) {
    presets.classList.toggle('opacity-60', Boolean(disabled));
    presets.classList.toggle('pointer-events-none', Boolean(disabled));
    if (typeof presets.querySelectorAll === 'function') {
      presets.querySelectorAll('button').forEach(b => { b.disabled = Boolean(disabled); });
    }
  }
}

function syncRangeStaleNotice() {
  if (!root) return;
  const noteEl = $('#r-range-stale-note', root);
  if (!noteEl) return;
  const curFrom = $('#r-from', root)?.value || '';
  const curTo = $('#r-to', root)?.value || '';
  if (data && data.from && data.to && (curFrom !== data.from || curTo !== data.to)) {
    noteEl.textContent = `รายงานที่แสดงเป็นช่วง ${fmtDate(data.from)} – ${fmtDate(data.to)} — กด "สร้างรายงาน" เพื่ออัปเดตตามช่วงวันที่ใหม่`;
    noteEl.classList.remove('hidden');
  } else {
    noteEl.textContent = '';
    noteEl.classList.add('hidden');
  }
}

export function resetReportState() {
  data = null;
  isGenerating = false;
  isExportingCsv = false;
  genSeq += 1;
  csvSeq += 1;
  if (!root) return;
  setRangeControlsDisabled(false);
  const nameEl = $('#r-name', root);
  if (nameEl) {
    nameEl.value = isPreviewMode()
      ? 'ตัวอย่างผู้ใช้งาน (Preview)'
      : (state.uid ? (state.user?.displayName || auth?.currentUser?.displayName || '') : '');
  }
  const preview = $('#report-preview', root);
  if (preview) {
    preview.innerHTML = '<p class="text-sm text-slate-500">เลือกช่วงวันที่ (หรือกดปุ่มลัดด้านบน) แล้วกด "สร้างรายงาน"</p>';
  }
  const printBtn = $('#r-print', root);
  if (printBtn) printBtn.disabled = true;
  syncRangeStaleNotice();
  syncOverviewPresetBtn();
}

registerAccountResetHook(resetReportState);

function syncOverviewPresetBtn() {
  if (!root) return;
  const btn = $('#r-use-overview', root);
  if (!btn) return;
  const ov = getLastOverviewRange();
  if (ov?.from && ov?.to) {
    btn.classList.remove('hidden');
    btn.dataset.from = ov.from;
    btn.dataset.to = ov.to;
    btn.textContent = ov.label ? `ใช้ช่วงที่ดู (${ov.label})` : `ใช้ช่วงที่ดู (${fmtDate(ov.from)}–${fmtDate(ov.to)})`;
  } else {
    btn.classList.add('hidden');
  }
}

function applyPresetRange(from, to) {
  if (!root || !from || !to || isGenerating || isExportingCsv) return;
  const fromEl = $('#r-from', root);
  const toEl = $('#r-to', root);
  if (fromEl) fromEl.value = from;
  if (toEl) toEl.value = to;
  void generate();
}

export function mountReport(el) {
  root = el;
  root.innerHTML = `
  <div class="db-page space-y-5">
    <header class="db-header no-print">
      <div class="db-heading">
        <h2>ประวัติ &amp; รายงาน</h2>
        <p class="hidden sm:block">เปรียบเทียบหลายหมวดหมู่ ดูแนวโน้มรายสัปดาห์–รายปี และส่งออกรายงานในหน้าเดียว</p>
      </div>
      <div class="db-controls">
        <div class="tm-seg tm-seg--2" role="tablist" aria-label="สลับมุมมองประวัติและรายงาน">
          <button type="button" role="tab" data-page-go="overview" aria-pressed="false" aria-selected="false" class="tm-seg-btn">ภาพรวม &amp; สรุป</button>
          <button type="button" role="tab" data-page-go="report" aria-pressed="true" aria-selected="true" class="tm-seg-btn is-active">${iconSvg('report', { size: 14 })}<span>รายงาน (PDF / CSV)</span></button>
        </div>
      </div>
    </header>
    <div class="card space-y-4 no-print">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="text-lg font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('file-heart', { size: 19, className: 'text-brand' })}<span>รายงานสุขภาพ (Health Report)</span></h3>
        <div id="r-presets" class="flex flex-wrap items-center gap-1.5" role="group" aria-label="เลือกช่วงเวลาด่วน">
          <button type="button" data-r-preset="30" class="ov-cat-reset-btn">30 วัน</button>
          <button type="button" data-r-preset="90" class="ov-cat-reset-btn">90 วัน</button>
          <button type="button" data-r-preset="180" class="ov-cat-reset-btn">6 เดือน</button>
          <button type="button" data-r-preset="ytd" class="ov-cat-reset-btn">ปีนี้</button>
          <button type="button" id="r-use-overview" class="ov-cat-reset-btn hidden"></button>
        </div>
      </div>
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div><label class="lbl" for="r-from">ตั้งแต่วันที่</label><input type="date" id="r-from" class="input"></div>
        <div><label class="lbl" for="r-to">ถึงวันที่</label><input type="date" id="r-to" class="input"></div>
        <div class="col-span-2"><label class="lbl" for="r-name">ชื่อบนรายงาน</label><input id="r-name" class="input" placeholder="ไม่บังคับ"></div>
      </div>
      <div class="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 text-xs sm:text-sm" id="r-inc-group">
        <label class="inline-flex items-center gap-2 min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-sky-soft/40 cursor-pointer font-medium text-slate-700"><input type="checkbox" id="r-inc-period" class="accent-brand" checked> <span>ประจำเดือน</span></label>
        <label class="inline-flex items-center gap-2 min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-sky-soft/40 cursor-pointer font-medium text-slate-700"><input type="checkbox" id="r-inc-sym" class="accent-brand" checked> <span>อาการรายวัน</span></label>
        <label class="inline-flex items-center gap-2 min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-sky-soft/40 cursor-pointer font-medium text-slate-700"><input type="checkbox" id="r-inc-body" class="accent-brand" checked> <span>น้ำหนัก/สัดส่วน</span></label>
        <label class="inline-flex items-center gap-2 min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-sky-soft/40 cursor-pointer font-medium text-slate-700"><input type="checkbox" id="r-inc-sleep" class="accent-brand" checked> <span>การนอน &amp; ก้าวเดิน</span></label>
        <label class="inline-flex items-center gap-2 min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-sky-soft/40 cursor-pointer font-medium text-slate-700"><input type="checkbox" id="r-inc-food" class="accent-brand" checked> <span>อาหาร/สารอาหาร</span></label>
        <label class="inline-flex items-center gap-2 min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-sky-soft/40 cursor-pointer font-medium text-slate-700"><input type="checkbox" id="r-inc-workout" class="accent-brand" checked> <span>ออกกำลังกาย</span></label>
        <label class="inline-flex items-center gap-2 min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-sky-soft/40 cursor-pointer font-medium text-slate-700"><input type="checkbox" id="r-inc-expense" class="accent-brand" checked> <span>รายรับ-รายจ่าย</span></label>
        <label class="inline-flex items-center gap-2 min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-sky-soft/40 cursor-pointer font-medium text-slate-700"><input type="checkbox" id="r-inc-lab" class="accent-brand" checked> <span>ผลตรวจ</span></label>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <button id="r-gen" class="btn btn-primary">${iconSvg('report', { size: 15 })} สร้างรายงาน</button>
        <button id="r-print" class="btn btn-soft" disabled>${iconSvg('printer', { size: 15 })} พิมพ์ / บันทึกเป็น PDF</button>
        <div class="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:ml-auto">
          <select id="r-csv-kind" class="input flex-1 sm:flex-none sm:!w-auto" aria-label="หมวดข้อมูลส่งออก CSV">
            <option value="food">CSV: อาหาร</option>
            <option value="sleep">CSV: การนอน &amp; ก้าวเดิน</option>
            <option value="body">CSV: น้ำหนัก/สัดส่วน</option>
            <option value="workout">CSV: ออกกำลังกาย</option>
            <option value="expense">CSV: รายรับ-รายจ่าย</option>
            <option value="period">CSV: ประจำเดือน</option>
            <option value="symptoms">CSV: อาการ</option>
            <option value="lab">CSV: ผลตรวจ</option>
          </select>
          <button id="r-csv" class="btn btn-ghost shrink-0">${iconSvg('csv', { size: 15 })} ดาวน์โหลด CSV</button>
        </div>
      </div>
      <p class="text-xs text-slate-500">PDF: กด "สร้างรายงาน" แล้วเลือก "พิมพ์ / บันทึกเป็น PDF" · CSV ดึงข้อมูลตามช่วงวันที่ที่เลือกด้านบนและเปิดด้วย Excel ได้ทันที</p>
      <p id="r-range-stale-note" class="hidden text-xs rounded-xl border border-amber-200 bg-amber-50 text-amber-900 px-3 py-2" role="status"></p>
    </div>
    <div id="report-preview" class="card"><p class="text-sm text-slate-500">เลือกช่วงวันที่ (หรือกดปุ่มลัดด้านบน) แล้วกด "สร้างรายงาน"</p></div>
  </div>`;
  $('#r-from', root).value = addDays(localDateStr(), -90);
  $('#r-to', root).value = localDateStr();
  $('#r-name', root).value = isPreviewMode() ? 'ตัวอย่างผู้ใช้งาน (Preview)' : (auth.currentUser?.displayName || '');
  syncOverviewPresetBtn();

  $('#r-gen', root).addEventListener('click', generate);
  $('#r-print', root).addEventListener('click', () => window.print());
  $('#r-csv', root).addEventListener('click', csv);

  $('#r-presets', root).addEventListener('click', e => {
    const presetBtn = e.target.closest('[data-r-preset]');
    if (presetBtn) {
      const today = localDateStr();
      const val = presetBtn.dataset.rPreset;
      const from = val === 'ytd' ? `${today.slice(0, 4)}-01-01` : addDays(today, -Number(val));
      applyPresetRange(from, today);
      return;
    }
    const ovBtn = e.target.closest('#r-use-overview');
    if (ovBtn && ovBtn.dataset.from && ovBtn.dataset.to) {
      applyPresetRange(ovBtn.dataset.from, ovBtn.dataset.to);
    }
  });

  $('#r-from', root)?.addEventListener('change', syncRangeStaleNotice);
  $('#r-to', root)?.addEventListener('change', syncRangeStaleNotice);

  $('#r-inc-group', root).addEventListener('change', () => {
    const curFrom = $('#r-from', root)?.value;
    const curTo = $('#r-to', root)?.value;
    if (data && data.from === curFrom && data.to === curTo) {
      renderReportPreview(data);
    }
  });
}

export function resetReportToToday() {
  if (!root) return;
  const today = localDateStr();
  if ($('#r-from', root)) $('#r-from', root).value = addDays(today, -90);
  if ($('#r-to', root)) $('#r-to', root).value = today;
  syncRangeStaleNotice();
  syncOverviewPresetBtn();
}

async function load({ uid = state.uid, epoch = getAuthEpoch() } = {}) {
  const from = $('#r-from', root).value, to = $('#r-to', root).value;
  if (!from || !to || from > to) throw new Error('ช่วงวันที่ไม่ถูกต้อง');
  const range = name => isPreviewMode()
    ? Promise.resolve(getPreviewRecordsInRange(name, from, to))
    : recordRepository.list(uid, name, { from, to });
  const [food, symptoms, workouts] = isPreviewMode()
    ? [
      state.demoFoodRecords?.length
        ? state.demoFoodRecords.filter(item => item.date >= from && item.date <= to)
        : getPreviewRecordsInRange('food_records', from, to),
      state.symptoms.filter(item => item.date >= from && item.date <= to),
      state.workouts.filter(item => item.date >= from && item.date <= to)
    ]
    : await Promise.all([range('food_records'), range('symptom_records'), range('workout_records')]);
  if (!isAuthEpochCurrent(epoch, uid)) throw new SessionTransitionError();
  const period = state.period.filter(p => p.start <= to && (p.end || p.start) >= from).sort((a, b) => a.start.localeCompare(b.start));
  const body = state.body.filter(b => b.date >= from && b.date <= to);
  const expenses = (state.expenses || []).filter(e => (e.date || '') >= from && (e.date || '') <= to);
  return { from, to, food, symptoms, workouts, period, body, expenses };
}

function renderReportPreview(d) {
  const inc = k => Boolean($('#r-inc-' + k, root)?.checked);
  const name = $('#r-name', root).value.trim();
  const sec = (title, body) => `<section class="report-section mt-6"><h3 class="font-bold text-slate-800 border-b border-slate-200 pb-1 mb-2">${title}</h3>${body}</section>`;
  const tbl = (head, rows) => `<div class="overflow-x-auto"><table class="w-full text-left text-sm"><thead class="bg-white border border-slate-100"><tr>${head.map(h => `<th class="p-2 whitespace-nowrap">${h}</th>`).join('')}</tr></thead><tbody class="divide-y divide-slate-100 tabular-nums">${rows.map(r => `<tr>${r.map(c => `<td class="p-2">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

  const sleepRows = d.body
    .map(r => ({
      date: r.date,
      sleepHours: resolvedSleepHours(r),
      steps: typeof r.steps === 'number' && Number.isFinite(r.steps) ? Math.round(r.steps) : null,
      distanceKm: typeof r.distanceKm === 'number' ? r.distanceKm : null,
      activeKcal: typeof r.activeKcal === 'number' ? Math.round(r.activeKcal) : null,
      bedTime: r.bedTime || '',
      wakeTime: r.wakeTime || '',
      note: r.note || ''
    }))
    .filter(r => r.sleepHours !== null || r.steps !== null)
    .sort((a, b) => a.date.localeCompare(b.date));

  const foodDaysCount = new Set(d.food.map(f => f.date).filter(Boolean)).size;
  const doneWorkouts = d.workouts.filter(w => w.status !== 'planned').slice().sort((a, b) => a.date.localeCompare(b.date));
  const labsInRange = state.labs.filter(l => l.date >= d.from && l.date <= d.to).sort((a, b) => a.name.localeCompare(b.name, 'th') || a.date.localeCompare(b.date));
  const fin = summarizeFinanceRange(d.expenses, d.from, d.to);

  const countsSummary = [
    inc('period') ? `ประจำเดือน ${d.period.length}` : '',
    inc('sym') ? `อาการ ${d.symptoms.length} วัน` : '',
    inc('body') ? `น้ำหนัก/สัดส่วน ${d.body.filter(b => typeof b.weight === 'number' || b.waist || b.hip || b.bust).length}` : '',
    inc('sleep') ? `นอน/ก้าว ${sleepRows.length} วัน` : '',
    inc('food') ? `อาหาร ${foodDaysCount} วัน` : '',
    inc('workout') ? `ออกกำลัง ${doneWorkouts.length} ครั้ง` : '',
    inc('expense') ? `การเงิน ${fin.count} รายการ` : '',
    inc('lab') ? `ผลตรวจ ${labsInRange.length}` : ''
  ].filter(Boolean).join(' · ');

  let h = `<div><div class="flex flex-wrap items-center justify-between gap-2"><h2 class="text-xl font-bold text-brand-dark">รายงานสุขภาพ Track Me</h2><span id="r-preview-range" class="text-xs font-semibold rounded-lg border border-sky-200 bg-sky-50 text-sky-900 px-2.5 py-1 tabular-nums">ช่วงข้อมูล: ${esc(fmtDate(d.from))} – ${esc(fmtDate(d.to))}</span></div>
    <p class="text-sm text-slate-600 tabular-nums mt-0.5">${name ? 'ชื่อ: ' + esc(name) + ' · ' : ''}ช่วงข้อมูล: ${esc(fmtDate(d.from))} – ${esc(fmtDate(d.to))}</p>
    <p class="text-xs text-slate-500 tabular-nums">ออกรายงานเมื่อ ${esc(fmtDateTime(Date.now()))} · ${esc(syncLineText())}</p>
    ${countsSummary ? `<p class="text-xs text-slate-600 mt-1.5 no-print tabular-nums"><b>ข้อมูลที่พบ:</b> ${esc(countsSummary)}</p>` : ''}</div>`;

  if (inc('period')) {
    const s = periodStats(state.period);
    const all = state.period.slice().sort((a, b) => a.start.localeCompare(b.start));
    h += sec('ประจำเดือน', (s ? `<p class="text-sm mb-2 tabular-nums"><b>ครั้งล่าสุด (LMP):</b> ${esc(fmtDate(s.lastStart))} (${daysBetween(s.lastStart, localDateStr())} วันที่แล้ว) · <b>รอบเฉลี่ย:</b> ${s.avgCycle ? s.avgCycle + ' วัน' : '—'} · <b>มาเฉลี่ย:</b> ${s.avgDur ? s.avgDur + ' วัน' : '—'}</p>` : '') +
      (d.period.length ? tbl(['เริ่ม', 'สิ้นสุด', 'มา (วัน)', 'รอบ (วัน)', 'ปริมาณ/หมายเหตุ'], d.period.map(p => {
        const i = all.findIndex(x => x.id === p.id);
        return [esc(fmtDate(p.start)), esc(fmtDate(p.end)), p.end ? daysBetween(p.start, p.end) + 1 : '—', i > 0 ? daysBetween(all[i - 1].start, p.start) : '—', esc([p.flow, p.note].filter(Boolean).join(' · '))];
      })) : '<p class="text-sm text-slate-500">ไม่มีข้อมูลในช่วงนี้</p>'));
  }
  if (inc('sym')) {
    const rows = d.symptoms.slice().sort((a, b) => a.date.localeCompare(b.date)).map(r => [esc(fmtDate(r.date)),
      esc(SYMPTOMS.filter(([k]) => r.symptoms?.[k] > 0).map(([k, t]) => `${t} (${SEVERITY[r.symptoms[k]]})`).join(', ') || '—'),
      esc(MOODS[r.mood] || '—'), esc(STRESS[r.stress] || '—'), esc(r.note || '')]);
    h += sec('อาการรายวัน', rows.length ? tbl(['วันที่', 'อาการ (ความรุนแรง)', 'อารมณ์', 'เครียด', 'หมายเหตุ'], rows) : '<p class="text-sm text-slate-500">ไม่มีข้อมูลในช่วงนี้</p>');
  }
  if (inc('body')) {
    const bodyDesc = sortBodyDesc(d.body).filter(r => typeof r.weight === 'number' || r.bust != null || r.waist != null || r.hip != null || r.arm != null || r.thigh != null);
    const c = v => (typeof v === 'number' ? v : '—');
    h += sec('น้ำหนักและสัดส่วน', (bodyDesc.length ? `<div class="max-w-md">${weightChartSvg(d.body)}</div>` + tbl(['วันที่', 'น้ำหนัก (กก.)', 'อก', 'เอว', 'สะโพก', 'แขน', 'ขา (ซม.)'], bodyDesc.map(r => [esc(fmtDate(r.date)), c(r.weight), c(r.bust), c(r.waist), c(r.hip), c(r.arm), c(r.thigh)])) : '<p class="text-sm text-slate-500">ไม่มีข้อมูลในช่วงนี้</p>'));
  }
  if (inc('sleep')) {
    const sVals = sleepRows.map(r => r.sleepHours).filter(v => v !== null);
    const stVals = sleepRows.map(r => r.steps).filter(v => v !== null);
    const avgSleep = sVals.length ? round1(sVals.reduce((a, b) => a + b, 0) / sVals.length) : null;
    const avgSteps = stVals.length ? Math.round(stVals.reduce((a, b) => a + b, 0) / stVals.length) : null;
    const totalSteps = stVals.length ? Math.round(stVals.reduce((a, b) => a + b, 0)) : 0;
    const headSum = [
      avgSleep !== null ? `นอนเฉลี่ย ${avgSleep} ชม./คืน (${sVals.length} คืน)` : '',
      avgSteps !== null ? `ก้าวเดินเฉลี่ย ${avgSteps.toLocaleString()} ก้าว/วัน (รวม ${totalSteps.toLocaleString()} ก้าว)` : ''
    ].filter(Boolean).join(' · ');
    h += sec('การนอนและก้าวเดิน', sleepRows.length
      ? `${headSum ? `<p class="text-sm mb-2 tabular-nums">${esc(headSum)}</p>` : ''}${tbl(
          ['วันที่', 'การนอน (ชม.)', 'เวลา', 'ก้าวเดิน', 'ระยะทาง', 'หมายเหตุ'],
          sleepRows.map(r => [
            esc(fmtDate(r.date)),
            r.sleepHours !== null ? round1(r.sleepHours) : '—',
            esc(r.bedTime || r.wakeTime ? `${r.bedTime || '?'}–${r.wakeTime || '?'}` : '—'),
            r.steps !== null ? r.steps.toLocaleString() : '—',
            r.distanceKm !== null ? `${r.distanceKm} กม.` : '—',
            esc(r.note || '—')
          ])
        )}`
      : '<p class="text-sm text-slate-500">ไม่มีข้อมูลในช่วงนี้</p>');
  }
  if (inc('food')) {
    const by = {};
    d.food.forEach(f => { const x = by[f.date] ||= { cal: 0, p: 0, c: 0, f: 0, n: 0 }; x.cal += f.calories || 0; x.p += f.protein || 0; x.c += f.carbs || 0; x.f += f.fat || 0; x.n++; });
    const days = Object.keys(by).sort(), n = days.length || 1, avg = k => round1(days.reduce((a, k2) => a + by[k2][k], 0) / n);
    h += sec('อาหารและสารอาหาร', days.length ? `<p class="text-sm mb-2 tabular-nums">บันทึก ${days.length} วัน · <b>เฉลี่ยต่อวัน:</b> ${Math.round(avg('cal')).toLocaleString()} kcal · โปรตีน ${avg('p')} g · คาร์บ ${avg('c')} g · ไขมัน ${avg('f')} g</p>` +
      tbl(['วันที่', 'รายการ', 'kcal', 'โปรตีน', 'คาร์บ', 'ไขมัน'], days.map(k => [esc(fmtDate(k)), by[k].n, Math.round(by[k].cal), round1(by[k].p), round1(by[k].c), round1(by[k].f)])) : '<p class="text-sm text-slate-500">ไม่มีข้อมูลในช่วงนี้</p>');
  }
  if (inc('workout')) {
    const ws = doneWorkouts;
    const wSum = summarizeWorkoutCollection(ws);
    const intensitySummary = formatIntensityBreakdown(wSum.byIntensity);
    const fmtCounts = obj => Object.entries(obj || {}).map(([lbl, cnt]) => `${lbl} ${cnt}`).join(' · ');
    const completionSummary = fmtCounts(wSum.byCompletion);
    const effortSummary = fmtCounts(wSum.byEffort);
    const feelingSummary = fmtCounts(wSum.byFeeling);
    const symptomSummary = fmtCounts(wSum.bySymptom);
    const recoverySummary = fmtCounts(wSum.byRecovery);
    const rowT = (r, fb = null) => {
      const base = `${esc(r.name)} — ${r.weightKg != null ? r.weightKg + ' kg' + (r.perSide ? '/ข้าง' : '') + ' · ' : ''}${r.sets || 1} × ${r.reps ?? '-'} ${repLabel(r.repUnit)}`;
      if (!fb) return base;
      const fbParts = [fb.rpe != null ? `RPE ${fb.rpe}` : '', fb.rir != null ? `เหลือ ${fb.rir}` : ''].filter(Boolean).join('/');
      return `${base}${fbParts ? ` (${esc(fbParts)})` : ''}${fb.nextLabel ? ` → ${esc(fb.nextLabel)}` : ''}`;
    };
    const workoutHeadSummary = [
      `${wSum.count} ครั้ง`,
      wSum.totalMinutes ? `${wSum.totalMinutes} นาที รวม` : '',
      wSum.totalMainSets ? `ทำจริง ${wSum.totalMainSets} เซต (ท่าหลัก)` : '',
      wSum.totalKcal ? `~${wSum.totalKcal} kcal` : '',
      intensitySummary ? `ความหนัก: ${intensitySummary}` : '',
      completionSummary,
      effortSummary ? `ความเหนื่อย: ${effortSummary}` : '',
      wSum.avgSessionRpe != null ? `RPE เฉลี่ย ${wSum.avgSessionRpe}/10` : '',
      feelingSummary,
      symptomSummary ? `อาการ: ${symptomSummary}` : '',
      recoverySummary ? `ฟื้นตัววันถัดไป: ${recoverySummary}` : ''
    ].filter(Boolean).join(' · ');
    h += sec('ออกกำลังกาย', ws.length ? `<p class="text-sm mb-2 tabular-nums">${esc(workoutHeadSummary)}</p>` +
      `<p class="text-xs text-slate-600 mb-2 tabular-nums">${Object.entries(wSum.byType).map(([t, n]) => `${esc(TYPES[t] || t)} ${n}`).join(' · ')}</p>` +
      tbl(['วันที่', 'กิจกรรม / ประเภท', 'เวลา & ความหนัก', 'ประเมินหลังฝึก', 'รายละเอียด'], ws.map(w => {
        const totalMin = computeWorkoutTotalMinutes(w);
        const intLabel = formatIntensityLabel(w.intensity);
        const mainSets = countMainCompletedSets(w);
        const kcalVal = Math.round(Number(w.estKcal ?? w.caloriesBurn) || 0);
        const evalParts = formatWorkoutEvaluationParts(w);
        const notesText = buildWorkoutNotesText(w);
        const fbList = Array.isArray(w.exerciseFeedback) ? w.exerciseFeedback : [];
        const fbByName = Object.fromEntries(
          fbList
            .filter(x => !x?.section || x.section === 'main')
            .map(x => [String(x.name || '').trim().toLowerCase(), x])
        );
        const typeText = TYPES[w.type] || w.typeLabel || w.type || '—';
        const activityCol = w.title
          ? `<b>${esc(w.title)}</b><div class="text-xs text-slate-500">${esc(typeText)}${w.muscleGroup ? ` · ${esc(w.muscleGroup)}` : ''}</div>`
          : `<b>${esc(typeText)}</b>${w.muscleGroup ? `<div class="text-xs text-slate-500">${esc(w.muscleGroup)}</div>` : ''}`;
        const metricsCol = [
          totalMin ? `<b>${totalMin} นาที รวม</b>` : '—',
          intLabel ? `ความหนัก: ${esc(intLabel)}` : '',
          kcalVal ? `~${kcalVal} kcal` : '',
          mainSets ? `ทำจริง ${mainSets} เซต` : ''
        ].filter(Boolean).join('<br>');
        const evalCol = [
          ...evalParts.map(p => esc(p)),
          notesText ? `<span class="text-xs text-slate-500">${esc(notesText)}</span>` : ''
        ].filter(Boolean).join('<br>') || '—';
        const sectionBlocks = SECTIONS.map(([k, t]) => {
          const items = w.sections?.[k];
          if (!items?.length) return '';
          const lines = items.map(r => {
            const fb = k === 'main' ? fbByName[String(r.name || '').trim().toLowerCase()] : null;
            return `<li class="leading-snug">${rowT(r, fb)}</li>`;
          }).join('');
          return `<div><div class="text-[11px] font-semibold text-slate-700">${esc(t.split(' ')[0])}</div><ul class="list-disc pl-4 space-y-0.5 text-xs">${lines}</ul></div>`;
        }).filter(Boolean).join('');
        const detailCol = sectionBlocks ? `<div class="space-y-1.5 min-w-[14rem]">${sectionBlocks}</div>` : '—';
        return [esc(fmtDate(w.date)), activityCol, metricsCol, evalCol, detailCol];
      })) : '<p class="text-sm text-slate-500">ไม่มีข้อมูลในช่วงนี้</p>');
  }
  if (inc('expense')) {
    const expRows = d.expenses.filter(x => x.type !== 'transfer').slice().sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
    const TYPE_TH = { income: 'รายรับ', expense: 'รายจ่าย' };
    h += sec('รายรับ-รายจ่าย', expRows.length
      ? `<p class="text-sm mb-2 tabular-nums"><b>รายรับ:</b> ฿${Math.round(fin.income).toLocaleString()} · <b>รายจ่าย:</b> ฿${Math.round(fin.expense).toLocaleString()} · <b>สุทธิ:</b> ${fin.net >= 0 ? '+' : ''}฿${Math.round(fin.net).toLocaleString()}${fin.topCats.length ? ` · ใช้จ่ายหลัก: ${fin.topCats.map(([c, v]) => `${esc(c)} ฿${Math.round(v).toLocaleString()}`).join(', ')}` : ''}</p>` +
        tbl(['วันที่', 'ประเภท', 'หมวดหมู่', 'รายละเอียด', 'จำนวน (บาท)'], expRows.map(x => [
          esc(fmtDate(x.date)),
          esc(TYPE_TH[x.type] || 'รายจ่าย'),
          esc(x.category || 'อื่น ๆ'),
          esc(resolveExpenseReportDetail(x) || '—'),
          `${x.type === 'income' ? '+' : '-'}฿${Math.round(Number(x.amount) || 0).toLocaleString()}`
        ]))
      : '<p class="text-sm text-slate-500">ไม่มีรายการรายรับ-รายจ่ายในช่วงนี้</p>');
  }
  if (inc('lab')) {
    const FL = { low: 'ต่ำกว่าเกณฑ์', high: 'สูงกว่าเกณฑ์', ok: 'ในเกณฑ์' };
    h += sec('ผลตรวจทางห้องปฏิบัติการ', labsInRange.length ? tbl(['วันที่', 'รายการ', 'ผล', 'ค่าอ้างอิง', 'เทียบเกณฑ์'], labsInRange.map(l => [esc(fmtDate(l.date)), esc(l.name), `<b>${esc(l.value)}</b> ${esc(l.unit)}`, esc(refText(l)), esc(FL[labFlag(l)] || '—')])) + '<p class="text-xs text-slate-500 mt-1">ค่าอ้างอิงตามที่ผู้ใช้กรอกจากใบผลตรวจ — ให้แพทย์เป็นผู้แปลผล</p>' : '<p class="text-sm text-slate-500">ไม่มีข้อมูลในช่วงนี้</p>');
  }
  h += `<p class="text-xs text-slate-500 mt-6">ข้อมูลนี้ผู้ใช้บันทึกเอง ค่าคาดการณ์เป็นการประมาณ ไม่ใช่การวินิจฉัยทางการแพทย์</p>`;
  $('#report-preview', root).innerHTML = h;
  $('#r-print', root).disabled = false;
}

async function generate() {
  if (!root || (!state.uid && !isPreviewMode())) return;
  if (isGenerating || isExportingCsv) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  const reqId = ++genSeq;
  isGenerating = true;
  const btn = $('#r-gen', root);
  const preview = $('#report-preview', root);
  const prevHtml = btn?.innerHTML;
  setRangeControlsDisabled(true);
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `${iconSvg('fa-spinner fa-spin', { size: 15 })} กำลังสร้างรายงาน...`;
  }
  if (preview) {
    preview.innerHTML = loadingState({ label: 'กำลังดึงข้อมูลและจัดเตรียมรายงาน...' });
  }
  try {
    const loaded = await load({ uid, epoch });
    if (reqId !== genSeq || !isAuthEpochCurrent(epoch, uid)) return;
    data = loaded;
    renderReportPreview(data);
    syncRangeStaleNotice();
  } catch (e) {
    if (reqId !== genSeq || isSessionTransitionError(e)) return;
    if (preview) preview.innerHTML = errorState({ message: `โหลดข้อมูลไม่สำเร็จ: ${e.message}` });
    toast(e.message, 'err');
    return;
  } finally {
    if (reqId === genSeq) {
      isGenerating = false;
      setRangeControlsDisabled(false);
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = prevHtml;
      }
    }
  }
}

async function csv() {
  if (!root || (!state.uid && !isPreviewMode())) return;
  if (isGenerating || isExportingCsv) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  const reqId = ++csvSeq;
  isExportingCsv = true;
  const btn = $('#r-csv', root);
  const genBtn = $('#r-gen', root);
  const prevHtml = btn?.innerHTML;
  setRangeControlsDisabled(true);
  if (genBtn) genBtn.disabled = true;
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `${iconSvg('fa-spinner fa-spin', { size: 15 })} กำลังเตรียม CSV...`;
  }
  let d;
  try {
    d = await load({ uid, epoch });
    if (reqId !== csvSeq || !isAuthEpochCurrent(epoch, uid)) return;
  } catch (e) {
    if (reqId !== csvSeq || isSessionTransitionError(e)) return;
    toast(e.message, 'err');
    return;
  } finally {
    if (reqId === csvSeq) {
      isExportingCsv = false;
      setRangeControlsDisabled(false);
      if (genBtn) genBtn.disabled = false;
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = prevHtml;
      }
    }
  }
  const kind = $('#r-csv-kind', root).value;
  const sleepExportRows = d.body
    .filter(r => resolvedSleepHours(r) !== null || typeof r.steps === 'number')
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));
  const bodyExportRows = d.body
    .filter(r => typeof r.weight === 'number' || r.bust != null || r.waist != null || r.hip != null || r.arm != null || r.thigh != null)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));
  const rows = {
    period: [['เริ่ม', 'สิ้นสุด', 'ปริมาณ', 'หมายเหตุ'], ...d.period.map(p => [p.start, p.end || '', p.flow || '', p.note || ''])],
    symptoms: [['วันที่', ...SYMPTOMS.map(s => s[1]), 'อารมณ์(1-5)', 'เครียด(1-5)', 'หมายเหตุ'], ...d.symptoms.sort((a, b) => a.date.localeCompare(b.date)).map(r => [r.date, ...SYMPTOMS.map(([k]) => r.symptoms?.[k] ?? 0), r.mood ?? '', r.stress ?? '', r.note || ''])],
    body: [['วันที่', 'น้ำหนัก(กก.)', 'อก(ซม.)', 'เอว(ซม.)', 'สะโพก(ซม.)', 'แขน(ซม.)', 'ขา(ซม.)', 'หมายเหตุ'], ...bodyExportRows.map(r => [r.date, r.weight ?? '', r.bust ?? '', r.waist ?? '', r.hip ?? '', r.arm ?? '', r.thigh ?? '', r.note || ''])],
    sleep: [['วันที่', 'ชั่วโมงนอน', 'นาทีนอน', 'หลับลึก(นาที)', 'หลับตื้น(นาที)', 'REM(นาที)', 'เข้านอน', 'ตื่นนอน', 'ก้าวเดิน', 'ระยะทาง(กม.)', 'kcalกิจกรรม', 'หมายเหตุ'], ...sleepExportRows.map(r => [r.date, resolvedSleepHours(r) ?? '', r.sleepMinutes ?? '', r.deepSleepMin ?? '', r.lightSleepMin ?? '', r.remSleepMin ?? '', r.bedTime || '', r.wakeTime || '', r.steps ?? '', r.distanceKm ?? '', r.activeKcal ?? '', r.note || ''])],
    expense: buildExpenseReportCsvRows(d.expenses),
    lab: [['วันที่', 'รายการ', 'ผล', 'หน่วย', 'อ้างอิงต่ำสุด', 'อ้างอิงสูงสุด', 'หมายเหตุ'], ...state.labs.filter(l => l.date >= d.from && l.date <= d.to).sort((a, b) => a.date.localeCompare(b.date)).map(l => [l.date, l.name, l.value, l.unit || '', l.refLow ?? '', l.refHigh ?? '', l.note || ''])],
    workout: buildWorkoutCsvRows(d.workouts),
    food: [['วันที่', 'มื้อ', 'เมนู', 'kcal', 'โปรตีน', 'คาร์บ', 'ไขมัน', 'น้ำตาล', 'โซเดียม(mg)'], ...d.food.sort((a, b) => a.date.localeCompare(b.date)).map(r => [r.date, resolveRecordMealName(r, getMeals()) || r.meal || '', r.name, r.calories, r.protein, r.carbs, r.fat, r.sugar ?? '', r.sodium ?? ''])]
  }[kind];

  if (!rows || rows.length <= 1) {
    toast('ไม่มีข้อมูลในหมวดและช่วงวันที่ที่เลือก', 'warn');
    return;
  }
  downloadFile(`trackme-${kind}-${d.from}_${d.to}.csv`, toCsv(rows), 'text/csv');
}
