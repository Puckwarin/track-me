import { doc } from 'firebase/firestore';
import { userCol } from './firestore.js';
import { createRecordRepository } from './repositories/recordRepository.js';
import { firestoreRecordStore } from './repositories/firestoreRecordStore.js';
import { state, getAuthEpoch, isAuthEpochCurrent, registerAccountResetHook } from './state.js';
import { $, esc, fmtDate, isValidCalendarDate, localDateStr, daysBetween, addDays, openModal, toast, confirmDialog } from './util.js';
import { iconSvg } from './icons.js';
import { guardPreviewWrite } from './preview.js';
import { bindSwipeRows } from './ui.js';
import { periodStats, predictPeriodEndDate, REMIND_OPTIONS, remindLabel, getPeriodRemindDays, setPeriodRemindDays } from './periodStats.js';
import { createSubmitLock } from './batch.js';
import {
  getScopedPeriodDismissed,
  getScopedPeriodNotified,
  setScopedPeriodDismissed,
  setScopedPeriodNotified
} from './storageIsolation.js';
import { getNotificationPreferences } from './push.js';

export { periodStats, predictPeriodEndDate, REMIND_OPTIONS, remindLabel, getPeriodRemindDays, setPeriodRemindDays };

const recordRepository = createRecordRepository(firestoreRecordStore);
const periodSubmitLock = createSubmitLock();

export function buildPeriodCreatePayload(record, now = new Date()) {
  return { ...record, createdAt: now };
}

export function buildPeriodEndPatch(end, now = new Date()) {
  return { end, updatedAt: now };
}

export function buildPeriodUpdatePatch(record, now = new Date()) {
  return {
    start: record.start,
    end: record.end || null,
    flow: record.flow || '',
    note: record.note || '',
    updatedAt: now
  };
}

export function checkPeriodOverlap(records, candidate, excludeId = null) {
  const cStart = typeof candidate?.start === 'string' ? candidate.start.trim() : '';
  const cEnd = candidate?.end ? String(candidate.end).trim() : cStart;
  if (!isValidCalendarDate(cStart) || !isValidCalendarDate(cEnd) || cEnd < cStart) {
    return { overlap: false, type: null, conflict: null };
  }
  for (const p of records || []) {
    if (!p || (excludeId !== null && p.id === excludeId)) continue;
    const pStart = typeof p.start === 'string' ? p.start.trim() : '';
    if (!isValidCalendarDate(pStart)) continue;
    if (pStart === cStart) {
      return { overlap: true, type: 'duplicate_start', conflict: p };
    }
    const pEnd = p.end && isValidCalendarDate(p.end) && p.end >= pStart ? p.end : pStart;
    if (cStart <= pEnd && pStart <= cEnd) {
      return { overlap: true, type: 'overlap', conflict: p };
    }
  }
  return { overlap: false, type: null, conflict: null };
}

export const VALID_PERIOD_FLOWS = new Set(['', 'น้อย', 'ปานกลาง', 'มาก', 'light', 'medium', 'heavy', 'spotting']);

export function validatePeriodInput({ start, end = null, flow = '', note = '' } = {}) {
  const startDate = typeof start === 'string' ? start.trim() : '';
  if (!isValidCalendarDate(startDate)) {
    return { valid: false, error: 'กรุณาเลือกวันแรกที่ประจำเดือนมาให้ถูกต้อง' };
  }
  const endDate = end == null ? '' : (typeof end === 'string' ? end.trim() : '__invalid__');
  if (endDate === '__invalid__' || (endDate && !isValidCalendarDate(endDate))) {
    return { valid: false, error: 'กรุณาเลือกวันสุดท้ายให้ถูกต้อง' };
  }
  if (endDate && endDate < startDate) {
    return { valid: false, error: 'วันสุดท้ายต้องไม่ก่อนวันแรก' };
  }
  if (flow != null && typeof flow !== 'string') {
    return { valid: false, error: 'ปริมาณประจำเดือนไม่ถูกต้อง' };
  }
  const cleanFlow = String(flow || '').trim();
  if (!VALID_PERIOD_FLOWS.has(cleanFlow)) {
    return { valid: false, error: 'ปริมาณประจำเดือนไม่ถูกต้อง' };
  }
  const cleanNote = typeof note === 'string' ? note.trim().slice(0, 200) : '';
  return {
    valid: true,
    record: {
      start: startDate,
      end: endDate || null,
      flow: cleanFlow,
      note: cleanNote
    }
  };
}

export function validatePeriodEndUpdate(record, endDate) {
  const startDate = typeof record?.start === 'string' ? record.start.trim() : '';
  if (!isValidCalendarDate(startDate)) {
    return { valid: false, error: 'ไม่พบวันเริ่มต้นที่ถูกต้องของรอบเดือนนี้' };
  }
  const cleanEnd = typeof endDate === 'string' ? endDate.trim() : '';
  if (!isValidCalendarDate(cleanEnd)) {
    return { valid: false, error: 'กรุณาเลือกวันสุดท้ายให้ถูกต้อง' };
  }
  if (cleanEnd < startDate) {
    return { valid: false, error: 'วันสุดท้ายต้องไม่ก่อนวันแรก' };
  }
  return { valid: true, end: cleanEnd };
}

let root, activePeriodTab = 'main', selectedCalDate = '', cal = (() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; })();

registerAccountResetHook(() => {
  selectedCalDate = '';
  activePeriodTab = 'main';
  const banner = $('#reminder-banner');
  if (banner && !state.uid) {
    banner.classList.add('hidden');
    banner.innerHTML = '';
  }
  if (root?.isConnected) {
    if (!state.uid) root.innerHTML = '';
    else {
      ['p-start', 'p-end', 'p-note'].forEach(id => {
        const input = $('#' + id, root);
        if (input) input.value = '';
      });
      const flow = $('#p-flow', root);
      if (flow) flow.value = '';
      render();
    }
  }
});

function setPeriodTab(tab) {
  if (!root) return;
  activePeriodTab = tab === 'stats' ? 'stats' : 'main';
  root.querySelectorAll('[data-period-tab]').forEach(btn => {
    const on = btn.dataset.periodTab === activePeriodTab;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  $('#p-panel-main', root)?.classList.toggle('hidden', activePeriodTab !== 'main');
  $('#p-panel-stats', root)?.classList.toggle('hidden', activePeriodTab !== 'stats');
}

// REMIND_OPTIONS, remindLabel, getPeriodRemindDays, setPeriodRemindDays, periodStats re-exported from ./periodStats.js

export function mountPeriod(el) {
  root = el;
  activePeriodTab = 'main';
  root.innerHTML = `
  <div class="lg:col-span-3">
    <div class="tm-seg tm-seg--2 max-w-md" role="tablist" aria-label="หมวดบันทึกรอบเดือน">
      <button type="button" role="tab" data-period-tab="main" aria-selected="true" class="tm-seg-btn is-active">บันทึก & ปฏิทิน</button>
      <button type="button" role="tab" data-period-tab="stats" aria-selected="false" class="tm-seg-btn">สถิติ & ประวัติ</button>
    </div>
  </div>

  <div id="p-panel-main" class="lg:col-span-3 grid grid-cols-1 lg:grid-cols-3 gap-6">
    <div class="card space-y-4 lg:col-span-2">
      <h2 class="text-lg font-bold text-slate-800 inline-flex items-center gap-2">${iconSvg('period', { size: 19, className: 'text-pink-500' })}<span>บันทึกรอบเดือน</span></h2>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div><label class="lbl" for="p-start">วันแรกที่มา *</label><input type="date" id="p-start" class="input"></div>
        <div><label class="lbl" for="p-end">วันสุดท้าย (เว้นว่างได้ถ้ายังไม่หมด)</label><input type="date" id="p-end" class="input"></div>
        <div><label class="lbl" for="p-flow">ปริมาณ</label><select id="p-flow" class="input"><option value="">ไม่ระบุ</option><option>น้อย</option><option>ปานกลาง</option><option>มาก</option></select></div>
        <div><label class="lbl" for="p-note">หมายเหตุ</label><input id="p-note" class="input" placeholder="เช่น มาช้ากว่าปกติ"></div>
      </div>
      <div class="flex justify-end"><button id="p-save" class="btn btn-pink">${iconSvg('check', { size: 15 })} บันทึกรอบเดือน</button></div>
    </div>

    <div class="card space-y-3 lg:col-span-1">
      <div class="flex items-center justify-between gap-2">
        <button id="c-prev" class="btn btn-ghost !px-3 min-w-[44px] min-h-[44px]" aria-label="เดือนก่อน">${iconSvg('chevron-left', { size: 16 })}</button>
        <h3 id="c-title" class="font-bold text-slate-800 text-center"></h3>
        <button id="c-next" class="btn btn-ghost !px-3 min-w-[44px] min-h-[44px]" aria-label="เดือนถัดไป">${iconSvg('chevron-right', { size: 16 })}</button>
      </div>
      <div class="grid grid-cols-7 gap-1 text-center text-xs period-weekdays font-medium">${['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'].map(d => `<div>${d}</div>`).join('')}</div>
      <div id="c-grid" class="grid grid-cols-7 gap-1 tabular-nums"></div>
      <div class="flex flex-wrap gap-3 text-xs text-slate-600">
        <span class="inline-flex items-center gap-1.5"><span class="inline-block w-3 h-3 rounded period-legend-period"></span> มีประจำเดือน</span>
        <span class="inline-flex items-center gap-1.5"><span class="inline-block w-3 h-3 rounded period-legend-pred"></span> คาดการณ์ (ค่าประมาณ)</span>
        <span class="inline-flex items-center gap-1.5"><span class="inline-block w-2 h-2 rounded-full period-legend-dot"></span> มีบันทึกอาการ</span>
      </div>
      <div id="c-selected-bar" class="hidden rounded-2xl border period-selected-bar p-3 flex flex-wrap items-center justify-between gap-2"></div>
      <p id="c-tap-hint" class="text-[11px] text-slate-500">แตะวันที่บนปฏิทินเพื่อดูหรือบันทึกอาการ &amp; ผิวของวันนั้น</p>
    </div>
  </div>

  <div id="p-panel-stats" class="hidden lg:col-span-3 grid grid-cols-1 lg:grid-cols-3 gap-6">
    <div class="card space-y-3 lg:col-span-1">
      <h3 class="font-bold text-slate-800 inline-flex items-center gap-2">${iconSvg('overview', { size: 17, className: 'text-pink-500' })}<span>สถิติรอบเดือน</span></h3>
      <div id="p-stats" class="space-y-2 text-sm text-slate-700 tabular-nums"></div>
      <p class="text-xs text-slate-500">* วันที่คาดการณ์เป็นการประมาณจากค่าเฉลี่ยเท่านั้น ไม่ใช่การวินิจฉัยทางการแพทย์ หากรอบเดือนผิดปกติควรปรึกษาแพทย์</p>
    </div>

    <div class="card space-y-3 lg:col-span-2">
      <h3 class="font-bold text-slate-800 inline-flex items-center gap-2">${iconSvg('list', { size: 17, className: 'text-pink-500' })}<span>ประวัติประจำเดือน</span></h3>
      <div id="p-history-wrap">
        <p id="p-swipe-hint" class="tm-swipe-hint hidden">แตะ ⋯ หรือปัดซ้ายที่รายการเพื่อแก้ไขหรือลบ</p>
        <div id="p-mobile-list" class="lg:hidden tm-swipe-list tm-swipe-list--cards tabular-nums"></div>
        <div class="hidden lg:block overflow-x-auto"><table class="w-full text-left text-sm">
          <thead class="period-table-head"><tr><th class="p-3">เริ่ม</th><th class="p-3">สิ้นสุด</th><th class="p-3 text-right">มา (วัน)</th><th class="p-3 text-right">รอบ (วัน)</th><th class="p-3">หมายเหตุ</th><th class="p-3 text-center">จัดการ</th></tr></thead>
          <tbody id="p-body" class="divide-y divide-slate-100 tabular-nums"></tbody></table></div>
      </div>
    </div>
  </div>`;
  $('#p-start', root).value = localDateStr();
  root.addEventListener('click', e => {
    const tabBtn = e.target.closest('[data-period-tab]');
    if (tabBtn) setPeriodTab(tabBtn.dataset.periodTab);
  });
  window.addEventListener('trackme:focus', e => {
    if (!root?.isConnected || e.detail?.tab !== 'period') return;
    const fid = String(e.detail?.focusId || '');
    setPeriodTab(fid === 'p-stats' || fid === 'p-body' ? 'stats' : 'main');
  });
  $('#p-save', root).addEventListener('click', save);
  $('#c-prev', root).addEventListener('click', () => shiftMonth(-1));
  $('#c-next', root).addEventListener('click', () => shiftMonth(1));
  const cGrid = $('#c-grid', root);
  let calSwipe = null;
  cGrid.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    calSwipe = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
  });
  cGrid.addEventListener('pointerup', e => {
    if (!calSwipe || e.pointerId !== calSwipe.pointerId) return;
    const dx = e.clientX - calSwipe.x;
    const dy = e.clientY - calSwipe.y;
    calSwipe = null;
    if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.35) {
      shiftMonth(dx < 0 ? 1 : -1);
    }
  });
  cGrid.addEventListener('pointercancel', () => { calSwipe = null; });
  window.addEventListener('trackme:symptom-date-change', e => {
    if (!root?.isConnected) return;
    selectedCalDate = e.detail?.date || '';
    renderCalendar();
    renderSelectedBar();
  });
  cGrid.addEventListener('click', e => {
    const d = e.target.closest('[data-d]');
    if (d && d.dataset.d <= localDateStr()) {
      const ds = d.dataset.d;
      selectedCalDate = ds;
      renderCalendar();
      renderSelectedBar();
      void import('./symptoms.js').then(m => m.setDateOnly?.(ds));
      toast(`เลือกวันที่ ${fmtDate(ds)}`);
    }
  });
  $('#c-selected-bar', root)?.addEventListener('click', e => {
    if (e.target.closest('[data-c-go-symptoms]') && selectedCalDate) {
      window.dispatchEvent(new CustomEvent('trackme:show-symptoms', { detail: { date: selectedCalDate } }));
      return;
    }
    if (e.target.closest('[data-c-clear-sel]')) {
      selectedCalDate = '';
      void import('./symptoms.js').then(m => m.resetSymptomsToToday?.());
      renderCalendar();
      renderSelectedBar();
    }
  });
  $('#p-history-wrap', root).addEventListener('click', async e => {
    const edit = e.target.closest('[data-edit]');
    const end = e.target.closest('[data-end]'), del = e.target.closest('[data-del]');
    if (edit) {
      const p = state.period.find(i => i.id === edit.dataset.edit);
      if (!p) return toast('ไม่พบบันทึกรอบเดือนที่ต้องการแก้ไข', 'err');
      openPeriodEditModal(p);
      return;
    }
    if (end) {
      if (guardPreviewWrite('การอัปเดตวันสิ้นสุดรอบเดือน')) return;
      const p = state.period.find(i => i.id === end.dataset.end); if (!p) return;
      const d = localDateStr();
      const uid = state.uid;
      const epoch = getAuthEpoch();
      if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
      const candidateEnd = isValidCalendarDate(p.start) && d < p.start ? p.start : d;
      const checked = validatePeriodEndUpdate(p, candidateEnd);
      if (!checked.valid) return toast(checked.error, 'err');
      await periodSubmitLock.run(`period-end:${p.id}`, async () => {
        end.disabled = true;
        try {
          await recordRepository.update(uid, 'period_records', p.id, buildPeriodEndPatch(checked.end));
          if (!isAuthEpochCurrent(epoch, uid)) return;
          toast('อัปเดตวันสิ้นสุดแล้ว');
        } catch (err) {
          if (isAuthEpochCurrent(epoch, uid)) toast(err?.message || 'อัปเดตไม่สำเร็จ', 'err');
        } finally {
          if (end.isConnected) end.disabled = false;
        }
      });
    }
    if (del) {
      if (guardPreviewWrite('การลบบันทึกรอบเดือน')) return;
      const delId = del.dataset.del;
      const uid = state.uid;
      const epoch = getAuthEpoch();
      if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
      const ok = await confirmDialog({
        title: 'ลบบันทึกประจำเดือน?',
        message: 'ต้องการลบบันทึกประจำเดือนนี้ใช่หรือไม่?',
        confirmText: 'ลบบันทึก',
        cancelText: 'ยกเลิก',
        danger: true
      });
      if (!ok || !isAuthEpochCurrent(epoch, uid)) return;
      await periodSubmitLock.run(`period-del:${delId}`, async () => {
        del.disabled = true;
        try {
          await recordRepository.delete(uid, 'period_records', delId);
        } catch (err) {
          if (isAuthEpochCurrent(epoch, uid)) toast(err?.message || 'ลบไม่สำเร็จ', 'err');
        } finally {
          if (del.isConnected) del.disabled = false;
        }
      });
    }
  });
  setPeriodTab('main');
  render();
}

export function resetPeriodToToday() {
  const now = new Date();
  const today = localDateStr(now);
  cal = { y: now.getFullYear(), m: now.getMonth() };
  const symDate = document.getElementById('s-date')?.value || '';
  selectedCalDate = symDate && symDate !== today ? symDate : '';
  if (!root) return;
  const startEl = $('#p-start', root);
  if (startEl) startEl.value = today;
  render();
}

function shiftMonth(n) { const d = new Date(cal.y, cal.m + n, 1); cal = { y: d.getFullYear(), m: d.getMonth() }; renderCalendar(); }

function periodDays() {
  const set = new Set(), today = localDateStr();
  state.period.forEach(p => {
    if (!p.start) return;
    if (p.end && p.end >= p.start) {
      for (let d = p.start; d <= p.end && set.size < 5000; d = addDays(d, 1)) set.add(d);
    } else {
      const pred = predictPeriodEndDate(p, state.period);
      const maxOpenEnd = pred.predictedEnd && pred.predictedEnd < today ? pred.predictedEnd : today;
      const cappedEnd = daysBetween(p.start, maxOpenEnd) > 9 ? addDays(p.start, 9) : maxOpenEnd;
      const actualUntil = cappedEnd < p.start ? p.start : cappedEnd;
      for (let d = p.start; d <= actualUntil && set.size < 5000; d = addDays(d, 1)) set.add(d);
    }
  });
  return set;
}
function predictedDays() {
  const s = periodStats(state.period), set = new Set();
  const actual = periodDays();
  // 1) คาดการณ์วันสิ้นสุดของรอบปัจจุบันที่ยังไม่ระบุวันสิ้นสุด (แยกจากวันจริงบนปฏิทิน)
  for (const p of state.period || []) {
    if (!p?.start || p.end) continue;
    const pred = predictPeriodEndDate(p, state.period);
    if (pred.predictedEnd && pred.predictedEnd >= p.start) {
      for (let d = p.start; d <= pred.predictedEnd && set.size < 5000; d = addDays(d, 1)) {
        if (!actual.has(d)) set.add(d);
      }
    }
  }
  // 2) คาดการณ์รอบเดือนถัดไป
  if (s?.next) for (let i = 0; i < (s.avgDur || 5); i++) set.add(addDays(s.next, i));
  return set;
}

function getSelectedCalendarDate() {
  const today = localDateStr();
  const symDate = document.getElementById('s-date')?.value || '';
  return selectedCalDate || (symDate && symDate !== today ? symDate : '');
}

function renderSelectedBar() {
  if (!root) return;
  const bar = $('#c-selected-bar', root);
  const tapHint = $('#c-tap-hint', root);
  if (!bar) return;
  const sel = getSelectedCalendarDate();
  if (tapHint) tapHint.classList.toggle('hidden', Boolean(sel));
  if (!sel) {
    bar.classList.add('hidden');
    bar.innerHTML = '';
    return;
  }
  const hasSx = (state.symptoms || []).some(s => s.id === sel);
  const hasSkin = (state.skinRecords || []).some(s => s.id === sel);
  const statusText = hasSx || hasSkin
    ? [hasSx ? 'มีบันทึกอาการ' : '', hasSkin ? 'มีบันทึกผิว' : ''].filter(Boolean).join(' · ')
    : 'ยังไม่มีบันทึกอาการ/ผิววันนี้';
  bar.classList.remove('hidden');
  bar.innerHTML = `
    <div class="min-w-0 flex-1 space-y-0.5">
      <p class="text-xs font-bold text-slate-800">${esc(fmtDate(sel))}</p>
      <p class="text-[11px] text-slate-600">${esc(statusText)}</p>
    </div>
    <div class="flex items-center gap-1.5 shrink-0">
      <button type="button" data-c-go-symptoms class="btn btn-pink btn-sm min-h-[44px]">
        ${iconSvg('symptoms', { size: 14 })}
        <span>${hasSx || hasSkin ? 'ดู / แก้อาการ' : 'บันทึกอาการ'}</span>
        ${iconSvg('chevron-right', { size: 14 })}
      </button>
      <button type="button" data-c-clear-sel class="tm-modal-close shrink-0" aria-label="ล้างวันที่เลือก" title="ล้างวันที่เลือก">
        ${iconSvg('close', { size: 16 })}
      </button>
    </div>`;
}

export function renderCalendar() {
  if (!root) return;
  const first = new Date(cal.y, cal.m, 1);
  $('#c-title', root).textContent = first.toLocaleDateString('th-TH', { month: 'long', year: 'numeric' });
  const pd = periodDays(), pr = predictedDays(), today = localDateStr();
  const sym = new Set(state.symptoms.map(s => s.id));
  const sel = getSelectedCalendarDate();
  const days = new Date(cal.y, cal.m + 1, 0).getDate();
  let html = '<div></div>'.repeat(first.getDay());
  for (let d = 1; d <= days; d++) {
    const ds = localDateStr(new Date(cal.y, cal.m, d));
    const isPeriod = pd.has(ds);
    const isPred = pr.has(ds);
    const cls = ['cal-day', isPeriod ? 'cal-period' : isPred ? 'cal-pred' : '', ds === today ? 'cal-today' : '', ds === sel ? 'cal-sel' : ''].join(' ');
    const stateLabel = isPeriod ? ' มีประจำเดือน' : isPred ? ' คาดการณ์' : '';
    const disabledAttr = ds > today ? ' disabled aria-disabled="true"' : '';
    html += `<button type="button" class="${cls}" data-d="${ds}" aria-label="${esc(fmtDate(ds))}${stateLabel}"${disabledAttr}>${d}${sym.has(ds) ? '<span class="cal-dot"></span>' : ''}</button>`;
  }
  $('#c-grid', root).innerHTML = html;
  renderSelectedBar();
}

export function render() {
  if (!root) return;
  const desc = state.period.slice().sort((a, b) => b.start.localeCompare(a.start));
  $('#p-body', root).innerHTML = desc.length ? desc.map((p, i) => {
    const older = desc[i + 1];
    const pred = !p.end ? predictPeriodEndDate(p, state.period) : null;
    const endCell = p.end
      ? `<span class="text-slate-800">${esc(fmtDate(p.end))}</span>`
      : `<div class="space-y-1"><div class="flex flex-wrap items-center gap-1.5"><button type="button" data-end="${esc(p.id)}" class="chip period-end-chip min-h-[44px]">หมดวันนี้</button>${pred?.predictedEnd ? `<span class="text-[11px] text-pink-700 font-medium">คาดการณ์ ~${esc(fmtDate(pred.predictedEnd))}</span>` : ''}</div></div>`;
    return `<tr class="period-table-row"><td class="p-3 font-medium whitespace-nowrap">${esc(fmtDate(p.start))}</td><td class="p-3 text-slate-600 whitespace-nowrap">${endCell}</td>
      <td class="p-3 text-right text-slate-600">${p.end ? daysBetween(p.start, p.end) + 1 : (pred?.predictedDurationDays ? `<span class="text-pink-700 text-xs">~${pred.predictedDurationDays}</span>` : '—')}</td><td class="p-3 text-right text-slate-600">${older ? daysBetween(older.start, p.start) : '—'}</td>
      <td class="p-3 text-xs text-slate-500">${esc([p.flow, p.note].filter(Boolean).join(' · '))}</td>
      <td class="p-3 text-center whitespace-nowrap"><div class="inline-flex items-center justify-center gap-1"><button type="button" data-edit="${esc(p.id)}" class="tm-row-action-btn" aria-label="แก้ไขบันทึกประจำเดือน ${esc(fmtDate(p.start))}">${iconSvg('edit-square', { size: 15 })}<span>แก้ไข</span></button><button type="button" data-del="${esc(p.id)}" class="tm-row-action-btn is-del" aria-label="ลบบันทึกประจำเดือน ${esc(fmtDate(p.start))}">${iconSvg('trash', { size: 15 })}<span>ลบ</span></button></div></td></tr>`;
  }).join('') : '<tr><td colspan="6" class="p-5 text-center text-slate-500 text-xs">ยังไม่มีข้อมูลประจำเดือน — เพิ่มวันแรกที่มาด้านบนได้เลย</td></tr>';

  const mobileList = $('#p-mobile-list', root);
  $('#p-swipe-hint', root)?.classList.toggle('hidden', !desc.length);
  if (mobileList) {
    mobileList.innerHTML = desc.length ? desc.map((p, i) => {
      const older = desc[i + 1];
      const pred = !p.end ? predictPeriodEndDate(p, state.period) : null;
      const dur = p.end
        ? `${daysBetween(p.start, p.end) + 1} วัน`
        : (pred?.predictedEnd ? `ยังไม่สิ้นสุด (คาดการณ์หมด ~${fmtDate(pred.predictedEnd)} · ${pred.predictedDurationDays} วัน)` : 'ยังไม่สิ้นสุด');
      const cycle = older ? `รอบ ${daysBetween(older.start, p.start)} วัน` : '';
      const meta = [p.flow ? `ปริมาณ ${p.flow}` : '', p.note].filter(Boolean).join(' · ');
      return `
        <div class="tm-swipe-row is-soft text-xs">
          <div class="tm-swipe-actions">
            <button type="button" data-edit="${esc(p.id)}" class="tm-swipe-action-btn is-edit" aria-label="แก้ไขบันทึกประจำเดือน ${esc(fmtDate(p.start))}">${iconSvg('edit-square', { size: 15 })}<span>แก้ไข</span></button>
            <button type="button" data-del="${esc(p.id)}" class="tm-swipe-action-btn is-del" aria-label="ลบบันทึกประจำเดือน ${esc(fmtDate(p.start))}">${iconSvg('trash', { size: 15 })}<span>ลบ</span></button>
          </div>
          <div class="tm-swipe-card !flex-row items-center justify-between gap-2 !p-2.5">
            <div class="min-w-0 flex-1 space-y-0.5">
              <div class="flex flex-wrap items-center gap-1.5">
                <b class="text-sm text-slate-800">${esc(fmtDate(p.start))}</b>
                <span class="text-slate-500">– ${p.end ? esc(fmtDate(p.end)) : (pred?.predictedEnd ? `<span class="text-pink-700">คาดการณ์ ~${esc(fmtDate(pred.predictedEnd))}</span>` : 'ปัจจุบัน')}</span>
              </div>
              <p class="text-[11px] text-slate-500">${esc([dur, cycle, meta].filter(Boolean).join(' · '))}</p>
            </div>
            ${!p.end ? `<button type="button" data-end="${esc(p.id)}" class="chip period-end-chip shrink-0 min-h-[44px]">หมดวันนี้</button>` : ''}
          </div>
        </div>`;
    }).join('') : '<p class="py-4 text-center text-slate-500 text-xs">ยังไม่มีข้อมูลประจำเดือน — เพิ่มวันแรกที่มาด้านบนได้เลย</p>';
    bindSwipeRows(mobileList);
  }

  const s = periodStats(state.period), box = $('#p-stats', root);
  if (!s) box.innerHTML = '<p class="text-xs text-slate-500">บันทึกอย่างน้อย 2 รอบเพื่อดูสถิติ</p>';
  else {
    const latestRec = desc[0];
    const openPred = latestRec && !latestRec.end ? predictPeriodEndDate(latestRec, state.period) : null;
    const row = (a, b) => `<div class="flex justify-between gap-2"><span>${a}</span><b>${b}</b></div>`;
    box.innerHTML = row('ครั้งล่าสุด', esc(fmtDate(s.lastStart))) +
      (openPred?.predictedEnd ? row(`คาดว่าสิ้นสุด (${openPred.source === 'history' ? 'จากประวัติ' : 'ค่าเริ่มต้น'})`, `<span class="text-pink-700">~ ${esc(fmtDate(openPred.predictedEnd))} (${openPred.predictedDurationDays} วัน)</span>`) : '') +
      row('ผ่านมาแล้ว', daysBetween(s.lastStart, localDateStr()) + ' วัน') +
      row('รอบเฉลี่ย', s.avgCycle ? s.avgCycle + ' วัน' : '—') + row('มาเฉลี่ย', s.avgDur ? s.avgDur + ' วัน' : '—') +
      row('คาดว่ารอบหน้า', s.next ? '~ ' + esc(fmtDate(s.next)) : '—') + row('จำนวนรอบที่บันทึก', s.count);
  }
  renderCalendar();
}

function openPeriodEditModal(record) {
  if (!record?.id) {
    toast('ไม่พบรหัสบันทึกรอบเดือนที่ต้องการแก้ไข', 'err');
    return;
  }
  const initStart = isValidCalendarDate(record.start) ? record.start : '';
  const initEnd = record.end && isValidCalendarDate(record.end) ? record.end : '';
  const baseFlows = ['', 'น้อย', 'ปานกลาง', 'มาก'];
  const currentFlow = typeof record.flow === 'string' ? record.flow.trim() : '';
  const extraFlowOpt = currentFlow && !baseFlows.includes(currentFlow) && VALID_PERIOD_FLOWS.has(currentFlow)
    ? `<option value="${esc(currentFlow)}" selected>${esc(currentFlow)}</option>`
    : '';
  const initDurText = initStart && initEnd && initEnd >= initStart
    ? `ระยะเวลารอบนี้: ${daysBetween(initStart, initEnd) + 1} วัน`
    : 'ยังไม่ระบุวันสิ้นสุด';

  const modal = openModal(`
    <div id="pm-edit-box" class="space-y-4">
      <div class="flex items-center justify-between gap-2">
        <h3 class="font-bold text-slate-800 inline-flex items-center gap-2">${iconSvg('period', { size: 18, className: 'text-pink-500' })}<span>แก้ไขประวัติรอบเดือน</span></h3>
        <button type="button" data-close class="tm-modal-close shrink-0" aria-label="ปิด">${iconSvg('close', { size: 18 })}</button>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div><label class="lbl" for="pm-start">วันแรกที่มา *</label><input type="date" id="pm-start" class="input" value="${esc(initStart)}"></div>
        <div><label class="lbl" for="pm-end">วันสุดท้าย (เว้นว่างได้ถ้ายังไม่หมด)</label><input type="date" id="pm-end" class="input" value="${esc(initEnd)}"></div>
        <div>
          <label class="lbl" for="pm-flow">ปริมาณ</label>
          <select id="pm-flow" class="input">
            <option value=""${currentFlow === '' ? ' selected' : ''}>ไม่ระบุ</option>
            <option value="น้อย"${currentFlow === 'น้อย' ? ' selected' : ''}>น้อย</option>
            <option value="ปานกลาง"${currentFlow === 'ปานกลาง' ? ' selected' : ''}>ปานกลาง</option>
            <option value="มาก"${currentFlow === 'มาก' ? ' selected' : ''}>มาก</option>
            ${extraFlowOpt}
          </select>
        </div>
        <div><label class="lbl" for="pm-note">หมายเหตุ</label><input id="pm-note" class="input" placeholder="เช่น มาช้ากว่าปกติ" value="${esc(record.note || '')}"></div>
      </div>
      <div class="space-y-1.5">
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="text-[11px] text-slate-500">เลือกระยะเวลาเร็ว:</span>
          ${[5, 7, 10].map(d => `<button type="button" data-pm-dur="${d}" class="chip bg-slate-100 hover:bg-pink-50 text-slate-700 text-[11px] min-h-[36px] px-2.5">${d} วัน</button>`).join('')}
        </div>
        <p id="pm-duration-preview" class="text-xs text-slate-600 tabular-nums">${esc(initDurText)}</p>
      </div>
      <p id="pm-error" class="hidden text-xs text-rose-700 font-medium"></p>
      <div class="flex flex-wrap justify-between gap-2 pt-1">
        <button type="button" id="pm-clear-end" class="btn btn-ghost text-xs${initEnd ? '' : ' hidden'}">ล้างวันสิ้นสุด</button>
        <div class="flex gap-2 ml-auto">
          <button type="button" data-close class="btn btn-ghost text-xs">ยกเลิก</button>
          <button type="button" id="pm-save" class="btn btn-pink text-xs">${iconSvg('check', { size: 15 })} บันทึกการแก้ไข</button>
        </div>
      </div>
    </div>
  `);

  const box = modal?.box || document.getElementById('pm-edit-box');
  if (!box) return;
  const startEl = $('#pm-start', box);
  const endEl = $('#pm-end', box);
  const flowEl = $('#pm-flow', box);
  const noteEl = $('#pm-note', box);
  const previewEl = $('#pm-duration-preview', box);
  const clearEndBtn = $('#pm-clear-end', box);
  const errEl = $('#pm-error', box);

  const showError = msg => {
    if (errEl) {
      errEl.textContent = msg;
      errEl.classList.remove('hidden');
    }
    toast(msg, 'err');
  };

  const syncPreview = () => {
    const s = startEl?.value || '';
    const e = endEl?.value || '';
    clearEndBtn?.classList.toggle('hidden', !e);
    if (!previewEl) return;
    if (isValidCalendarDate(s) && isValidCalendarDate(e)) {
      if (e < s) previewEl.textContent = 'วันสุดท้ายต้องไม่ก่อนวันแรก';
      else previewEl.textContent = `ระยะเวลารอบนี้ (วันจริง): ${daysBetween(s, e) + 1} วัน`;
    } else if (isValidCalendarDate(s) && !e) {
      const pred = predictPeriodEndDate({ id: record.id, start: s, end: null }, state.period);
      previewEl.textContent = pred.predictedEnd
        ? `ยังไม่ระบุวันสิ้นสุดจริง · คาดการณ์ ~${fmtDate(pred.predictedEnd)} (${pred.predictedDurationDays} วัน${pred.source === 'history' ? ' จากประวัติ' : ' ค่าเริ่มต้น'})`
        : 'ยังไม่ระบุวันสิ้นสุด';
    } else {
      previewEl.textContent = 'กรุณาเลือกวันแรกที่ประจำเดือนมาให้ถูกต้อง';
    }
  };

  startEl?.addEventListener('change', syncPreview);
  endEl?.addEventListener('change', syncPreview);
  box.querySelectorAll('[data-pm-dur]').forEach(btn => {
    btn.addEventListener('click', () => {
      const s = startEl?.value || '';
      const dur = Number(btn.dataset.pmDur);
      if (!isValidCalendarDate(s) || !Number.isInteger(dur) || dur < 1) {
        return showError('กรุณาเลือกวันแรกที่ประจำเดือนมาก่อน');
      }
      if (endEl) endEl.value = addDays(s, dur - 1);
      syncPreview();
    });
  });
  clearEndBtn?.addEventListener('click', () => {
    if (endEl) endEl.value = '';
    syncPreview();
  });

  $('#pm-save', box)?.addEventListener('click', async () => {
    if (guardPreviewWrite('การแก้ไขรอบเดือน')) return;
    if (!modal?.isSessionCurrent?.()) {
      modal?.close?.();
      return;
    }
    const uid = state.uid;
    const epoch = getAuthEpoch();
    if (!uid || !isAuthEpochCurrent(epoch, uid)) {
      modal?.close?.();
      return;
    }
    const checked = validatePeriodInput({
      start: startEl?.value || '',
      end: endEl?.value || '',
      flow: flowEl?.value || '',
      note: noteEl?.value || ''
    });
    if (!checked.valid) {
      showError(checked.error);
      return;
    }
    const overlapCheck = checkPeriodOverlap(state.period, checked.record, record.id);
    if (overlapCheck.overlap) {
      const c = overlapCheck.conflict;
      const rangeText = c.end ? `${fmtDate(c.start)} – ${fmtDate(c.end)}` : fmtDate(c.start);
      const msg = overlapCheck.type === 'duplicate_start'
        ? `มีบันทึกที่เริ่มวันเดียวกันอยู่แล้ว (${rangeText})`
        : `ช่วงวันที่ทับซ้อนกับรอบเดือนที่บันทึกไว้ (${rangeText})`;
      showError(msg);
      return;
    }
    if (errEl) errEl.classList.add('hidden');

    const saveBtn = $('#pm-save', box);
    await periodSubmitLock.run(`period-edit:${record.id}`, async () => {
      if (saveBtn) saveBtn.disabled = true;
      try {
        await recordRepository.update(uid, 'period_records', record.id, buildPeriodUpdatePatch(checked.record));
        if (!isAuthEpochCurrent(epoch, uid)) {
          modal?.close?.();
          return;
        }
        modal?.close?.();
        toast('แก้ไขบันทึกรอบเดือนแล้ว');
      } catch (err) {
        if (isAuthEpochCurrent(epoch, uid)) {
          showError('แก้ไขไม่สำเร็จ: ' + (err?.message || 'เกิดข้อผิดพลาด'));
        }
      } finally {
        if (saveBtn?.isConnected) saveBtn.disabled = false;
      }
    });
  });
}

async function save() {
  if (guardPreviewWrite('การบันทึกรอบเดือน')) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
  await periodSubmitLock.run('period-save', async () => {
    if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
    const start = $('#p-start', root).value, end = $('#p-end', root).value;
    const flow = $('#p-flow', root).value, note = $('#p-note', root).value;
    const checked = validatePeriodInput({ start, end, flow, note });
    if (!checked.valid) return toast(checked.error, 'err');
    const { record } = checked;
    if (state.period.some(p => p.start === record.start)) {
      const ok = await confirmDialog({
        title: 'มีบันทึกที่เริ่มวันเดียวกันอยู่แล้ว',
        message: 'มีบันทึกที่เริ่มวันเดียวกันอยู่แล้ว ต้องการเพิ่มซ้ำหรือไม่?',
        confirmText: 'เพิ่มซ้ำ',
        cancelText: 'ยกเลิก',
        danger: false
      });
      if (!ok || !isAuthEpochCurrent(epoch, uid)) return;
    }
    const saveBtn = $('#p-save', root);
    if (saveBtn) saveBtn.disabled = true;
    try {
      const id = doc(userCol(uid, 'period_records')).id;
      await recordRepository.create(uid, 'period_records', { ...buildPeriodCreatePayload(record), id, schemaVersion: '1.0' });
      if (!isAuthEpochCurrent(epoch, uid) || !root?.isConnected) return;
      ['p-end', 'p-note'].forEach(id => { $('#' + id, root).value = ''; });
      $('#p-flow', root).value = '';
      $('#p-start', root).value = localDateStr();
      toast('บันทึกรอบเดือนแล้ว');
    } catch (e) {
      if (isAuthEpochCurrent(epoch, uid)) toast('บันทึกไม่สำเร็จ: ' + (e?.message || 'เกิดข้อผิดพลาด'), 'err');
    } finally {
      if (saveBtn?.isConnected) saveBtn.disabled = false;
    }
  });
}

// ---------- การแจ้งเตือนรอบเดือน (In-app / Browser Notification / optional GitHub Actions 12:15 น.) ----------
export function checkReminder() {
  const banner = $('#reminder-banner');
  if (!banner) return;
  banner.classList.add('hidden');
  if (!state.uid) return;
  const prefs = getNotificationPreferences();
  if (!prefs.categories.period) return;
  const days = getPeriodRemindDays();
  const s = periodStats(state.period);
  if (days < 0 || !s?.next) return;
  const until = daysBetween(localDateStr(), s.next);
  if (until < -7 || until > days) return;
  const text = until === 0 ? 'วันนี้ประจำเดือนน่าจะมา (ค่าประมาณ)' : until < 0 ? `เลยวันคาดการณ์ประจำเดือนมา ${-until} วัน (~${fmtDate(s.next)})` : `ประจำเดือนน่าจะมาในอีก ${until} วัน (~${fmtDate(s.next)}) · ค่าประมาณ`;
  if (prefs.inAppEnabled && getScopedPeriodDismissed(state.uid) !== s.next) {
    banner.innerHTML = `<div class="max-w-6xl mx-auto px-4 py-1.5 flex items-center justify-between gap-3 text-sm"><span class="inline-flex items-center gap-2 min-w-0">${iconSvg('period', { size: 16, className: 'text-pink-600 shrink-0' })}<span>${esc(text)}</span></span><button id="rem-x" type="button" class="text-pink-700 underline text-xs font-semibold min-h-[44px] px-2 shrink-0">ปิด</button></div>`;
    banner.classList.remove('hidden');
    $('#rem-x', banner).addEventListener('click', () => {
      setScopedPeriodDismissed(state.uid, s.next);
      banner.classList.add('hidden');
      window.dispatchEvent(new Event('trackme:reminders'));
    });
  }
  if (prefs.browserEnabled && 'Notification' in window && Notification.permission === 'granted' && getScopedPeriodNotified(state.uid) !== s.next) {
    setScopedPeriodNotified(state.uid, s.next);
    const title = 'Track Me';
    const opts = { body: text, icon: import.meta.env.BASE_URL + 'icon-192.png', tag: `trackme-period-${s.next}` };
    try {
      if (navigator.serviceWorker?.ready) {
        navigator.serviceWorker.ready.then(r => r.showNotification(title, opts)).catch(() => {});
      } else if (typeof Notification === 'function') {
        new Notification(title, opts);
      }
    } catch {
      // Ignore browser notification errors in restricted contexts
    }
  }
}
