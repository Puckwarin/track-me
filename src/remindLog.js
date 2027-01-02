import { doc } from 'firebase/firestore';
import { userCol } from './firestore.js';
import { createRecordRepository } from './repositories/recordRepository.js';
import { firestoreRecordStore } from './repositories/firestoreRecordStore.js';
import { state, getAuthEpoch, isAuthEpochCurrent, registerAccountResetHook } from './state.js';
import { $, esc, fmtDate, isValidCalendarDate, localDateStr, addDays, daysBetween, toast, confirmDialog, noticeDialog } from './util.js';
import { REMIND_OPTIONS, remindLabel } from './periodStats.js';
import {
  addMonthsSafe,
  classifyScheduleStatus,
  matchesScheduleFilter,
  nextDayOfMonth,
  parseSmartReminder,
  resolveRuleNextDate,
  summarizeScheduleItems
} from './reminderParser.js';
import { readQuickDefaults, saveQuickDefaults } from './quickCapture.js';
import { iconSvg } from './icons.js';
import { guardPreviewWrite } from './preview.js';
import { bindSwipeRows, detailsToggleHtml } from './ui.js';
import { createSubmitLock, isSessionTransitionError } from './batch.js';

const KINDS = [
  ['สัตว์เลี้ยง', 'สัตว์เลี้ยง'],
  ['เปลี่ยนของ', 'เปลี่ยนของใช้'],
  ['เอกสาร/ประกัน/ภาษี', 'เอกสาร/ภาษี/ประกัน'],
  ['นัดหมาย/อื่น ๆ', 'นัดหมาย & อื่น ๆ']
];

const SMART_EXAMPLES = [
  'นัดอาบน้ำน้องหมา ทุกวันเสาร์ที่สามของเดือน แจ้งเตือนก่อนสามวัน',
  'ขูดหินปูนน้องหมาปีหน้าแจ้งเตือนก่อนถึงเวลาสองสัปดาห์',
  'เปลี่ยนผ้าปูวันเดียวกับที่อาบน้ำน้องหมา',
  'ซักผ้าห่มทุกวันเสาร์ที่ไม่ได้พาน้องหมาไปอาบน้ำ'
];

const REMINDER_PATTERN_CHIPS = [
  ['+ ทุก 7 วัน', 'ทุก 7 วัน'],
  ['+ ทุกเดือน', 'ทุกเดือน'],
  ['+ ทุก 3 เดือน', 'ทุก 3 เดือน'],
  ['+ ทุกวันเสาร์ที่ 3 ของเดือน', 'ทุกวันเสาร์ที่สามของเดือน'],
  ['+ วันเดียวกับ...', 'วันเดียวกับ'],
  ['+ เตือนก่อน 3 วัน', 'แจ้งเตือนก่อนสามวัน'],
  ['+ เตือนก่อน 2 สัปดาห์', 'แจ้งเตือนก่อนสองสัปดาห์'],
  ['+ เวลา 09:00', 'เวลา 09:00']
];

let root;
let editing = null; // { col, id } | null
let currentDraft = null;
let manualOverrides = {};
let statusFilter = 'all';
const selectedKeys = new Set();
const remindSubmitLock = createSubmitLock();
const recordRepository = createRecordRepository(firestoreRecordStore);

export function resetRemindLogState() {
  editing = null;
  currentDraft = null;
  manualOverrides = {};
  statusFilter = 'all';
  selectedKeys.clear();
  remindSubmitLock.clear();
  if (root?.isConnected) {
    resetForm();
    renderRemind();
  }
}

registerAccountResetHook(resetRemindLogState);

const $r = s => $(s, root);

function rawItems() {
  const petName = id => (state.petProfiles || []).find(p => p.id === id)?.name || '';
  const fromPet = (state.petCare || []).filter(x => x.recordKind !== 'symptom').map(x => ({
    ...x,
    col: 'pet_care_records',
    uidKey: `pet_care_records:${x.id}`,
    title: x.type || 'ดูแลสัตว์เลี้ยง',
    kind: x.category || 'สัตว์เลี้ยง',
    sub: petName(x.petId),
    remindDays: x.remindDays !== undefined && x.remindDays !== null ? Number(x.remindDays) : 7
  }));
  const fromRep = (state.replacements || []).map(x => ({
    ...x,
    col: 'replacement_records',
    uidKey: `replacement_records:${x.id}`,
    title: x.name || 'รายการเตือน',
    kind: x.category || 'เปลี่ยนของ',
    sub: '',
    remindDays: x.remindDays !== undefined && x.remindDays !== null ? Number(x.remindDays) : 7
  }));
  return [...fromPet, ...fromRep];
}

function allItems() {
  const base = rawItems();
  const today = localDateStr();
  return base.map(item => {
    if (!item.done && item.rule && ['same_as', 'weekly_except_linked'].includes(item.rule.kind)) {
      const resolved = resolveRuleNextDate(item.rule, base, today, true);
      if (resolved) return { ...item, nextDate: resolved };
    }
    return item;
  }).sort((a, b) => {
    if (Boolean(a.done) !== Boolean(b.done)) return a.done ? 1 : -1;
    const da = a.nextDate || a.date || '9999-12-31';
    const db_ = b.nextDate || b.date || '9999-12-31';
    return da.localeCompare(db_);
  });
}

export function findDependentReminders(targetItem, items = []) {
  if (!targetItem) return [];
  const targetTitle = String(targetItem.title || targetItem.type || targetItem.name || '').trim().toLowerCase();
  const targetId = targetItem.id || '';
  const targetUidKey = targetItem.uidKey || (targetItem.col && targetId ? `${targetItem.col}:${targetId}` : '');

  return (items || []).filter(item => {
    if (!item || item.done) return false;
    const itemUidKey = item.uidKey || (item.col && item.id ? `${item.col}:${item.id}` : '');
    if (targetUidKey && itemUidKey && itemUidKey === targetUidKey) return false;
    if (!targetUidKey && targetId && item.id === targetId) return false;

    const kind = item.rule?.kind;
    if (kind !== 'same_as' && kind !== 'weekly_except_linked') return false;

    const linkedId = item.rule?.linkedId || '';
    if (linkedId && ((targetId && linkedId === targetId) || (targetUidKey && linkedId === targetUidKey))) {
      return true;
    }
    const linkedTitle = String(item.rule?.linkedQuery || item.rule?.linkedTitle || '').trim().toLowerCase();
    return Boolean(targetTitle && linkedTitle && linkedTitle === targetTitle);
  });
}

function computeNextForItem(item, fromDate) {
  if (item.rule && item.rule.kind && item.rule.kind !== 'once') {
    const base = rawItems().filter(x => x.uidKey !== item.uidKey);
    const resolved = resolveRuleNextDate(item.rule, base, fromDate, false);
    if (resolved) return resolved;
  }
  if (item.intervalDays && Number(item.intervalDays) > 0) return addDays(fromDate, Number(item.intervalDays));
  if (item.repeatMonths && Number(item.repeatMonths) > 0) return addMonthsSafe(fromDate, Number(item.repeatMonths));
  return null;
}

function repeatText(item) {
  if (item.rule?.summary && item.rule.kind !== 'once') return item.rule.summary;
  if (item.repeatMonths) return item.repeatMonths === 12 ? 'ทุก 1 ปี' : `ทุก ${item.repeatMonths} เดือน`;
  if (item.intervalDays) return `ทุก ${item.intervalDays} วัน`;
  return '';
}

export function mountRemind(el) {
  root = el;
  root.innerHTML = `
  <div class="lg:col-span-2 grid grid-cols-1 lg:grid-cols-5 gap-6">
    <section class="card space-y-4 lg:col-span-2 self-start">
      <header>
        <h2 class="text-lg font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('wand', { size: 19, className: 'text-brand' })}<span>บันทึกแจ้งเตือนอัจฉริยะ</span></h2>
        <p class="text-xs text-slate-500 mt-1">พิมพ์ประโยคเดียวได้เลย ระบบจะแยกชื่อรายการ หมวดหมู่ วันที่ เวลา รอบทำซ้ำ เงื่อนไขเชื่อมโยง และวันเตือนล่วงหน้าให้ทันที</p>
      </header>

      <div class="space-y-2.5">
        <label for="rm-smart" class="lbl !mb-0">พิมพ์หรือวางข้อความแจ้งเตือน *</label>
        <textarea id="rm-smart" rows="3" class="input min-h-24 text-sm leading-relaxed" placeholder="เช่น นัดอาบน้ำน้องหมา ทุกวันเสาร์ที่สามของเดือน แจ้งเตือนก่อนสามวัน"></textarea>

        <details class="tm-details rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-1.5">
          <summary class="tm-details-summary cursor-pointer min-h-[44px] flex items-center justify-between gap-2 text-xs font-semibold text-slate-600 select-none">
            <span class="inline-flex items-center gap-1.5 min-w-0">${iconSvg('sparkles', { size: 14, className: 'text-brand shrink-0' })}<span>ตัวช่วยพิมพ์เร็ว &amp; ตัวอย่างประโยค</span></span>
            ${detailsToggleHtml({ compact: true })}
          </summary>
          <div class="space-y-2 pt-2 pb-1">
            <p class="text-[11px] text-slate-500">ตัวช่วยต่อท้ายแพตเทิร์น (เลื่อนซ้ายขวาได้):</p>
            <div class="flex gap-1.5 overflow-x-auto pb-1">
              ${REMINDER_PATTERN_CHIPS.map(([lbl, token]) => `<button type="button" data-rm-token="${esc(token)}" class="min-h-[44px] shrink-0 whitespace-nowrap text-[11px] rounded-xl border border-slate-200 bg-white hover:bg-lav-soft px-3 py-1 text-slate-700 transition">${esc(lbl)}</button>`).join('')}
            </div>
            <p class="text-[11px] text-slate-500">ตัวอย่างกดลองใช้ได้:</p>
            <div class="flex flex-col gap-1.5">
              ${SMART_EXAMPLES.map((ex, i) => `<button type="button" data-rm-ex="${i}" class="min-h-[44px] text-left text-[11px] rounded-xl bg-white border border-slate-200 hover:bg-lav-soft px-3 py-1.5 text-slate-700 transition">${esc(ex)}</button>`).join('')}
            </div>
          </div>
        </details>
      </div>

      <div id="rm-preview" class="hidden rounded-2xl border border-brand/25 bg-lav-soft/35 p-3 space-y-2 text-xs"></div>

      <details id="rm-adjust-box" class="tm-details rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-xs">
        <summary class="tm-details-summary cursor-pointer font-semibold text-slate-600"><span>ปรับค่าที่แปลงได้ด้วยตนเอง (ถ้าต้องการ)</span>${detailsToggleHtml({ compact: true })}</summary>
        <div class="grid grid-cols-2 gap-2.5 mt-2.5">
          <div class="col-span-2"><label class="lbl" for="rm-ov-title">ชื่อรายการ</label><input id="rm-ov-title" class="input text-xs" placeholder="อัตโนมัติจากข้อความ"></div>
          <div><label class="lbl" for="rm-ov-kind">หมวดหมู่</label><select id="rm-ov-kind" class="input text-xs"><option value="">อัตโนมัติ</option>${KINDS.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('')}</select></div>
          <div><label class="lbl" for="rm-ov-remind">เตือนล่วงหน้า</label><select id="rm-ov-remind" class="input text-xs"><option value="">อัตโนมัติ</option>${REMIND_OPTIONS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></div>
          <div><label class="lbl" for="rm-ov-next">วันครบกำหนดถัดไป</label><input id="rm-ov-next" type="date" class="input text-xs"></div>
          <div><label class="lbl" for="rm-ov-time">เวลา (ถ้ามี)</label><input id="rm-ov-time" type="time" class="input text-xs"></div>
          <div class="col-span-2"><label class="lbl" for="rm-ov-note">หมายเหตุเพิ่มเติม</label><input id="rm-ov-note" class="input text-xs" placeholder="คลินิก, รายละเอียด"></div>
        </div>
      </details>

      <div class="flex flex-wrap justify-end gap-2">
        <button id="rm-cancel" type="button" class="btn btn-ghost hidden">${iconSvg('close', { size: 15 })} ยกเลิกแก้ไข</button>
        <button id="rm-save" class="btn btn-primary w-full sm:w-auto justify-center">${iconSvg('check', { size: 15 })} บันทึกแจ้งเตือน</button>
      </div>
    </section>

    <section class="card space-y-4 lg:col-span-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('planner', { size: 17, className: 'text-brand' })}<span>รายการที่บันทึกไว้</span></h3>
        <div class="flex flex-wrap items-center gap-2">
          <label class="text-xs text-slate-600 flex items-center gap-1.5 cursor-pointer min-h-[44px]"><input id="rm-show-done" type="checkbox"> แสดงที่ทำเสร็จแล้ว</label>
          <button type="button" data-page-go="notifications" class="btn btn-soft btn-sm min-h-[44px] text-xs">${iconSvg('notifications', { size: 14 })}<span>ดูแจ้งเตือนถึงกำหนด</span></button>
        </div>
      </div>

      <div id="rm-summary-cards" class="grid grid-cols-2 sm:grid-cols-4 gap-2"></div>
      <div id="rm-status-tabs" class="tm-seg tm-seg--4 overflow-x-auto" role="tablist" aria-label="กรองรายการแจ้งเตือนตามสถานะ"></div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <input id="rm-search" class="input" aria-label="ค้นหารายการแจ้งเตือน" placeholder="ค้นหารายการ...">
        <select id="rm-filter" class="input" aria-label="กรองตามหมวดหมู่"><option value="">ทุกหมวดหมู่</option>${KINDS.map(([v]) => `<option value="${esc(v)}">${esc(v)}</option>`).join('')}</select>
      </div>
      <div class="space-y-1.5 text-xs">
        <span class="block text-slate-500">ช่วงวันครบกำหนด:</span>
        <div class="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:flex sm:flex-wrap items-center gap-2">
          <input id="rm-from" type="date" class="input w-full sm:!w-auto text-xs" aria-label="ตั้งแต่วันที่">
          <span class="text-slate-500 text-center">–</span>
          <input id="rm-to" type="date" class="input w-full sm:!w-auto text-xs" aria-label="ถึงวันที่">
          <button id="rm-clear-filter" type="button" class="chip min-h-[44px] col-span-3 sm:col-span-1 justify-center bg-slate-100 text-slate-700 hidden">ล้างตัวกรอง</button>
        </div>
      </div>
      <div id="rm-bulk" class="rounded-xl bg-slate-50 border border-slate-100 p-2.5 flex flex-wrap items-center gap-2 text-xs tabular-nums">
        <label class="flex items-center gap-1.5 cursor-pointer min-h-[44px]"><input id="rm-sel-all" type="checkbox"> เลือกทั้งหมด (<span id="rm-vis-count">0</span>)</label>
        <span class="text-slate-500">เลือกแล้ว <b id="rm-sel-count">0</b></span>
        <select id="rm-bulk-remind" aria-label="ระยะเวลาแจ้งเตือนล่วงหน้าแบบหลายรายการ" class="input !w-auto text-xs">${REMIND_OPTIONS.map(([v, t]) => `<option value="${v}" ${v === 7 ? 'selected' : ''}>${t}</option>`).join('')}</select>
        <button id="rm-bulk-apply" type="button" class="chip min-h-[44px] bg-sky-soft text-blue-700" disabled>ตั้งเตือนรายการที่เลือก</button>
      </div>
      <p id="rm-swipe-hint" class="tm-swipe-hint hidden">แตะ ⋯ หรือปัดซ้ายที่รายการเพื่อแก้ไขหรือลบ</p>
      <div id="rm-list" class="tm-swipe-list tm-swipe-list--cards"></div>
    </section>
  </div>`;


  $r('#rm-smart').addEventListener('input', () => {
    manualOverrides = {};
    updateSmartPreview();
  });
  root.addEventListener('click', e => {
    const exBtn = e.target.closest('[data-rm-ex]');
    if (exBtn) {
      $r('#rm-smart').value = SMART_EXAMPLES[Number(exBtn.dataset.rmEx)] || '';
      manualOverrides = {};
      updateSmartPreview();
      $r('#rm-smart').focus();
      return;
    }
    const tokBtn = e.target.closest('[data-rm-token]');
    if (tokBtn) {
      const inp = $r('#rm-smart');
      const token = tokBtn.dataset.rmToken || '';
      const cur = inp.value.trim();
      inp.value = cur ? `${cur} ${token}` : `รายการใหม่ ${token}`;
      manualOverrides = {};
      updateSmartPreview();
      inp.focus();
      return;
    }
    const multiBtn = e.target.closest('[data-rm-create-multi]');
    if (multiBtn) {
      void saveMultiDayReminders(multiBtn);
    }
  });
  ['rm-ov-title', 'rm-ov-kind', 'rm-ov-remind', 'rm-ov-next', 'rm-ov-time', 'rm-ov-note'].forEach(id => {
    $r('#' + id).addEventListener('input', () => {
      manualOverrides[id] = $r('#' + id).value;
      updateSmartPreview(false);
    });
    $r('#' + id).addEventListener('change', () => {
      manualOverrides[id] = $r('#' + id).value;
      updateSmartPreview(false);
    });
  });

  $r('#rm-save').addEventListener('click', saveForm);
  $r('#rm-cancel').addEventListener('click', resetForm);
  $r('#rm-search').addEventListener('input', renderRemind);
  $r('#rm-filter').addEventListener('change', renderRemind);
  $r('#rm-from').addEventListener('change', renderRemind);
  $r('#rm-to').addEventListener('change', renderRemind);
  $r('#rm-clear-filter').addEventListener('click', () => {
    $r('#rm-search').value = '';
    $r('#rm-filter').value = '';
    $r('#rm-from').value = '';
    $r('#rm-to').value = '';
    renderRemind();
  });
  statusFilter = 'all';
  $r('#rm-show-done').addEventListener('change', () => {
    if ($r('#rm-show-done').checked && statusFilter !== 'all' && statusFilter !== 'done') {
      statusFilter = 'all';
    }
    renderRemind();
  });
  root.addEventListener('click', e => {
    const statusBtn = e.target.closest('[data-rm-status]');
    if (statusBtn) {
      statusFilter = statusBtn.dataset.rmStatus || 'all';
      if (statusFilter === 'done') $r('#rm-show-done').checked = true;
      renderRemind();
    }
  });
  $r('#rm-sel-all').addEventListener('change', e => {
    filteredItems().forEach(x => { if (e.target.checked) selectedKeys.add(x.uidKey); else selectedKeys.delete(x.uidKey); });
    renderRemind();
  });
  $r('#rm-bulk-apply').addEventListener('click', applyBulkRemind);
  $r('#rm-list').addEventListener('change', onListChange);
  $r('#rm-list').addEventListener('click', onListClick);
  renderRemind();
}

function updateSmartPreview(reparse = true) {
  if (!root) return;
  const text = $r('#rm-smart').value.trim();
  const box = $r('#rm-preview');
  if (!text) {
    currentDraft = null;
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }
  const existing = rawItems().filter(x => !editing || x.id !== editing.id);
  const parsed = reparse || !currentDraft ? parseSmartReminder(text, existing, localDateStr()) : currentDraft;
  const defaults = !editing ? readQuickDefaults(state.uid) : {};
  const fallbackKind = parsed.kind || defaults.remindKind || 'นัดหมาย/อื่น ๆ';
  const fallbackRemind = parsed.remindDays ?? defaults.remindDays ?? 7;
  const effective = {
    ...parsed,
    title: (manualOverrides['rm-ov-title'] || '').trim() || parsed.title,
    kind: manualOverrides['rm-ov-kind'] || fallbackKind,
    nextDate: manualOverrides['rm-ov-next'] || parsed.nextDate,
    dueTime: manualOverrides['rm-ov-time'] !== undefined && manualOverrides['rm-ov-time'] !== '' ? manualOverrides['rm-ov-time'] : parsed.dueTime,
    remindDays: manualOverrides['rm-ov-remind'] !== undefined && manualOverrides['rm-ov-remind'] !== '' ? Number(manualOverrides['rm-ov-remind']) : fallbackRemind,
    note: manualOverrides['rm-ov-note'] !== undefined ? manualOverrides['rm-ov-note'].trim() : (parsed.note || '')
  };
  currentDraft = parsed;

  if (reparse) {
    $r('#rm-ov-title').value = manualOverrides['rm-ov-title'] || '';
    $r('#rm-ov-kind').value = manualOverrides['rm-ov-kind'] || '';
    $r('#rm-ov-remind').value = manualOverrides['rm-ov-remind'] || '';
    $r('#rm-ov-next').value = manualOverrides['rm-ov-next'] || '';
    $r('#rm-ov-time').value = manualOverrides['rm-ov-time'] || '';
  }

  const ruleText = effective.rule?.summary && effective.rule.kind !== 'once'
    ? effective.rule.summary
    : 'แจ้งเตือนครั้งเดียว';
  const unlinkedWarn = (effective.rule?.kind === 'same_as' || effective.rule?.kind === 'weekly_except_linked') && !effective.rule?.linkedId
    ? `<p class="text-[11px] text-amber-800">⚠️ ยังไม่พบรายการ "${esc(effective.rule.linkedQuery || '')}" ที่บันทึกไว้ — บันทึกได้ และระบบจะเชื่อมวันให้อัตโนมัติทันทีที่สร้างรายการนั้น</p>`
    : '';
  const multiWarn = !editing && Array.isArray(effective.warnings)
    ? effective.warnings.find(w => w.code === 'multi_day_of_month' && Array.isArray(w.days) && w.days.length >= 2)
    : null;
  const formatDayList = days => (days.length <= 2 ? days.join(' และ ') : `${days.slice(0, -1).join(', ')} และ ${days[days.length - 1]}`);
  const parserWarns = Array.isArray(effective.warnings) && effective.warnings.length
    ? effective.warnings.map(w => {
        if (w === multiWarn) {
          const dayLabel = formatDayList(w.days);
          return `<div class="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-900 space-y-2">
            <p>⚠️ ${esc(w.message)}</p>
            <button type="button" data-rm-create-multi="1" class="btn btn-primary btn-sm min-h-[44px] w-full sm:w-auto justify-center">${iconSvg('plus', { size: 14 })}<span>สร้าง ${w.days.length} รายการ (วันที่ ${esc(dayLabel)})</span></button>
          </div>`;
        }
        return `<p class="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">⚠️ ${esc(w.message)}</p>`;
      }).join('')
    : '';

  box.classList.remove('hidden');
  box.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-1">
      <span class="font-bold text-green-700 inline-flex items-center gap-1">${iconSvg('check-circle', { size: 14 })}<span>ระบบเข้าใจว่า:</span></span>
      <span class="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600">${esc(effective.kind)}</span>
    </div>
    <p class="text-sm font-bold text-slate-800">${esc(effective.title)}</p>
    <div class="flex flex-wrap gap-1.5 tabular-nums">
      <span class="rounded-lg bg-white px-2 py-1 text-slate-700 inline-flex items-center gap-1">${iconSvg('weekly', { size: 13, className: 'text-brand' })}<b>${esc(fmtDate(effective.nextDate))}</b></span>
      ${effective.dueTime ? `<span class="rounded-lg bg-white px-2 py-1 text-blue-700 inline-flex items-center gap-1">${iconSvg('clock', { size: 13 })}<b>${esc(effective.dueTime)} น.</b></span>` : ''}
      <span class="rounded-lg bg-white px-2 py-1 text-brand-dark inline-flex items-center gap-1">${iconSvg('repeat', { size: 13 })}${esc(ruleText)}</span>
      <span class="rounded-lg bg-white px-2 py-1 text-slate-700 inline-flex items-center gap-1">${iconSvg('notifications', { size: 13, className: 'text-brand' })}${esc(remindLabel(effective.remindDays))}</span>
    </div>
    ${parserWarns}
    ${unlinkedWarn}`;
}


function resetForm() {
  editing = null;
  currentDraft = null;
  manualOverrides = {};
  $r('#rm-smart').value = '';
  ['rm-ov-title', 'rm-ov-kind', 'rm-ov-remind', 'rm-ov-next', 'rm-ov-time', 'rm-ov-note'].forEach(id => { $r('#' + id).value = ''; });
  $r('#rm-adjust-box').open = false;
  $r('#rm-save').innerHTML = `${iconSvg('check', { size: 15 })} บันทึกแจ้งเตือน`;
  $r('#rm-cancel').classList.add('hidden');
  updateSmartPreview();
}

export function buildReminderRecordPayload({
  kind = 'นัดหมาย/อื่น ๆ',
  petId = '',
  title,
  today = localDateStr(),
  nextDate,
  dueTime = null,
  repeatMonths = null,
  intervalDays = null,
  remindDays = 7,
  rawText = '',
  rule = null,
  note = '',
  includeNullDismissed = true
}) {
  const isPet = kind === 'สัตว์เลี้ยง';
  const base = isPet
    ? {
        petId,
        type: String(title || '').slice(0, 80),
        category: 'สัตว์เลี้ยง',
        date: today,
        nextDate,
        ...(dueTime && { dueTime }),
        repeatMonths,
        intervalDays,
        remindDays,
        rawText: String(rawText || '').slice(0, 300),
        ...(rule && { rule }),
        note,
        done: false
      }
    : {
        name: String(title || '').slice(0, 120),
        category: kind,
        date: today,
        nextDate,
        ...(dueTime && { dueTime }),
        repeatMonths,
        intervalDays,
        remindDays,
        rawText: String(rawText || '').slice(0, 300),
        ...(rule && { rule }),
        note,
        done: false
      };
  return includeNullDismissed ? { ...base, dismissedFor: null } : base;
}

async function saveForm() {
  if (guardPreviewWrite('การบันทึกรายการแจ้งเตือน')) return;
  if (!state.uid) return toast('กรุณาเข้าสู่ระบบก่อน', 'err');
  const rawText = $r('#rm-smart').value.trim();
  if (!rawText) return toast('พิมพ์ข้อความแจ้งเตือนก่อนค่ะ', 'err');
  if (!currentDraft) updateSmartPreview(true);
  const d = currentDraft;
  if (Array.isArray(d?.warnings) && d.warnings.length && !editing) {
    const multiWarn = d.warnings.find(w => w.code === 'multi_day_of_month' && Array.isArray(w.days) && w.days.length >= 2);
    if (multiWarn) {
      const days = [...new Set(multiWarn.days.map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 31))].sort((a, b) => a - b);
      const dayLabel = days.length <= 2 ? days.join(' และ ') : `${days.slice(0, -1).join(', ')} และ ${days[days.length - 1]}`;
      const proceedMulti = await confirmDialog({
        title: `สร้าง ${days.length} รายการเลยไหม?`,
        message: `พบหลายวันที่ต่อเดือน (วันที่ ${dayLabel})\nกดยืนยันเพื่อสร้างครบทั้ง ${days.length} รายการแยกกัน หรือกดกลับไปแก้ไขหากต้องการระบุวันเดียว`,
        confirmText: `สร้าง ${days.length} รายการ`,
        cancelText: 'กลับไปแก้ไข'
      });
      if (proceedMulti) {
        await saveMultiDayReminders($r('#rm-save'));
      }
      return;
    }
    const warnText = d.warnings.map(w => w.message).join('\n');
    const proceed = await confirmDialog({
      title: 'ตรวจสอบก่อนบันทึก',
      message: `${warnText}\nต้องการบันทึกเฉพาะวันที่ระบบรองรับตอนนี้หรือไม่?`,
      confirmText: 'บันทึกเฉพาะวันแรก',
      cancelText: 'กลับไปแก้ไข'
    });
    if (!proceed) return;
  }
  const kind = manualOverrides['rm-ov-kind'] || d.kind || 'นัดหมาย/อื่น ๆ';
  const title = (manualOverrides['rm-ov-title'] || '').trim() || d.title || rawText.slice(0, 80);
  const today = localDateStr();
  const nextDate = manualOverrides['rm-ov-next'] || d.nextDate || today;
  if (!isValidCalendarDate(nextDate)) return toast('กรุณาระบุวันที่แจ้งเตือนให้ถูกต้อง', 'err');
  const dueTime = (manualOverrides['rm-ov-time'] || d.dueTime || '').trim() || null;
  if (dueTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(dueTime)) return toast('กรุณาระบุเวลาแจ้งเตือนในรูปแบบ HH:MM', 'err');
  const remindDays = (manualOverrides['rm-ov-remind'] !== undefined && manualOverrides['rm-ov-remind'] !== '')
    ? Number(manualOverrides['rm-ov-remind'])
    : (d.remindDays ?? 7);
  if (!Number.isFinite(remindDays) || remindDays < -1 || remindDays > 365) return toast('จำนวนวันแจ้งเตือนล่วงหน้าไม่ถูกต้อง', 'err');
  const note = (manualOverrides['rm-ov-note'] !== undefined ? manualOverrides['rm-ov-note'] : (d.note || '')).trim();

  const isPet = kind === 'สัตว์เลี้ยง';
  const targetCol = isPet ? 'pet_care_records' : 'replacement_records';
  const petId = (state.petProfiles || [])[0]?.id || '';
  const payload = buildReminderRecordPayload({
    kind,
    petId,
    title,
    today,
    nextDate,
    dueTime,
    repeatMonths: d.repeatMonths ?? null,
    intervalDays: d.intervalDays ?? null,
    remindDays,
    rawText,
    rule: d.rule,
    note,
    includeNullDismissed: true
  });

  const uid = state.uid;
  const epoch = getAuthEpoch();
  const saveBtn = $r('#rm-save');
  await remindSubmitLock.run('rm-save', async () => {
    if (saveBtn) saveBtn.disabled = true;
    try {
      const prevEdit = editing ? { ...editing } : null;
      const dependentsToSync = prevEdit
        ? findDependentReminders({
            id: prevEdit.id,
            col: prevEdit.col,
            uidKey: `${prevEdit.col}:${prevEdit.id}`,
            title: prevEdit.prevTitle || title
          }, allItems())
        : [];
      const targetRef = editing && editing.col === targetCol
        ? { id: editing.id, col: targetCol }
        : null;

      let successMsg = 'บันทึกแจ้งเตือนแล้ว ✓';
      let depSuccessMsg = '';

      if (editing && editing.col === targetCol) {
        await recordRepository.update(uid, targetCol, editing.id, { ...payload, updatedAt: new Date() });
        successMsg = 'อัปเดตรายการแล้ว';
      } else if (editing && editing.col !== targetCol) {
        const now = new Date();
        const newDocRef = doc(userCol(uid, targetCol));
        const moveOps = [{
          type: 'create', collection: targetCol,
          record: { ...payload, id: newDocRef.id, schemaVersion: '1.0', createdAt: now }
        }];
        dependentsToSync.forEach(dep => {
          const nextRule = {
            ...(dep.rule || {}),
            linkedId: newDocRef.id,
            linkedCol: targetCol,
            linkedQuery: title,
            ...(dep.rule?.summary && prevEdit?.prevTitle ? { summary: dep.rule.summary.replaceAll(prevEdit.prevTitle, title) } : {})
          };
          moveOps.push({ type: 'update', collection: dep.col, id: dep.id, patch: { rule: nextRule, updatedAt: now } });
        });
        moveOps.push({ type: 'delete', collection: editing.col, id: editing.id });
        await recordRepository.mutateMany(uid, moveOps);
        successMsg = dependentsToSync.length
          ? `ย้ายหมวดและอัปเดตเงื่อนไขเชื่อมโยงใน ${dependentsToSync.length} รายการแล้ว`
          : 'ย้ายหมวดและบันทึกแล้ว';
      } else {
        const id = doc(userCol(uid, targetCol)).id;
        await recordRepository.create(uid, targetCol, { ...payload, id, schemaVersion: '1.0', createdAt: new Date() });
      }

      if (!isAuthEpochCurrent(epoch, uid)) return;

      if (targetRef && dependentsToSync.length && prevEdit?.prevTitle && prevEdit.prevTitle !== title) {
        const now = new Date();
        const depOps = dependentsToSync.map(dep => {
          const nextRule = {
            ...(dep.rule || {}),
            linkedId: targetRef.id,
            linkedCol: targetRef.col,
            linkedQuery: title,
            ...(dep.rule?.summary ? { summary: dep.rule.summary.replaceAll(prevEdit.prevTitle, title) } : {})
          };
          return { type: 'update', collection: dep.col, id: dep.id, patch: { rule: nextRule, updatedAt: now } };
        });
        await recordRepository.mutateMany(uid, depOps);
        if (!isAuthEpochCurrent(epoch, uid)) return;
        depSuccessMsg = `อัปเดตเงื่อนไขเชื่อมโยงใน ${dependentsToSync.length} รายการที่ผูกไว้ด้วยแล้ว`;
      }

      toast(successMsg);
      if (depSuccessMsg) toast(depSuccessMsg);
      saveQuickDefaults(uid, { remindKind: kind, remindDays });
      resetForm();
    } catch (e) {
      if (isSessionTransitionError(e) || !isAuthEpochCurrent(epoch, uid)) return;
      toast('บันทึกไม่สำเร็จ: ' + e.message, 'err');
    } finally {
      if (saveBtn?.isConnected) saveBtn.disabled = false;
    }
  });
}

async function saveMultiDayReminders(triggerBtn = null) {
  if (guardPreviewWrite('การบันทึกรายการแจ้งเตือน')) return;
  if (!state.uid) return toast('กรุณาเข้าสู่ระบบก่อน', 'err');
  if (editing) return toast('กรุณายกเลิกโหมดแก้ไขก่อนสร้างหลายรายการพร้อมกัน', 'err');
  const rawText = $r('#rm-smart').value.trim();
  if (!rawText) return toast('พิมพ์ข้อความแจ้งเตือนก่อนค่ะ', 'err');
  if (!currentDraft) updateSmartPreview(true);
  const d = currentDraft;
  const multiWarn = Array.isArray(d?.warnings)
    ? d.warnings.find(w => w.code === 'multi_day_of_month' && Array.isArray(w.days) && w.days.length >= 2)
    : null;
  if (!multiWarn) return;

  const days = [...new Set(multiWarn.days.map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 31))].sort((a, b) => a - b);
  if (days.length < 2) return;

  const kind = manualOverrides['rm-ov-kind'] || d.kind || 'นัดหมาย/อื่น ๆ';
  const title = (manualOverrides['rm-ov-title'] || '').trim() || d.title || rawText.slice(0, 80);
  const today = localDateStr();
  const dueTime = (manualOverrides['rm-ov-time'] || d.dueTime || '').trim() || null;
  if (dueTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(dueTime)) return toast('กรุณาระบุเวลาแจ้งเตือนในรูปแบบ HH:MM', 'err');
  const remindDays = (manualOverrides['rm-ov-remind'] !== undefined && manualOverrides['rm-ov-remind'] !== '')
    ? Number(manualOverrides['rm-ov-remind'])
    : (d.remindDays ?? 7);
  if (!Number.isFinite(remindDays) || remindDays < -1 || remindDays > 365) return toast('จำนวนวันแจ้งเตือนล่วงหน้าไม่ถูกต้อง', 'err');
  const note = (manualOverrides['rm-ov-note'] !== undefined ? manualOverrides['rm-ov-note'] : (d.note || '')).trim();
  const repeatMonths = Number(d.repeatMonths) >= 1 ? Number(d.repeatMonths) : 1;

  const isPet = kind === 'สัตว์เลี้ยง';
  const targetCol = isPet ? 'pet_care_records' : 'replacement_records';
  const petId = (state.petProfiles || [])[0]?.id || '';
  const now = new Date();
  const ops = days.map(day => {
    const nextDate = nextDayOfMonth(today, day, repeatMonths, true);
    const rule = {
      kind: 'monthly',
      repeatMonths,
      dayOfMonth: day,
      summary: repeatMonths === 1 ? `ทุกเดือน วันที่ ${day}` : `ทุก ${repeatMonths} เดือน วันที่ ${day}`
    };
    const payload = buildReminderRecordPayload({
      kind,
      petId,
      title,
      today,
      nextDate,
      dueTime,
      repeatMonths,
      intervalDays: null,
      remindDays,
      rawText,
      rule,
      note,
      includeNullDismissed: true
    });
    const id = doc(userCol(state.uid, targetCol)).id;
    return {
      type: 'create',
      collection: targetCol,
      record: { ...payload, id, schemaVersion: '1.0', createdAt: now }
    };
  });

  const uid = state.uid;
  const epoch = getAuthEpoch();
  const saveBtn = $r('#rm-save');
  await remindSubmitLock.run('rm-save', async () => {
    if (triggerBtn) triggerBtn.disabled = true;
    if (saveBtn) saveBtn.disabled = true;
    try {
      await recordRepository.mutateMany(uid, ops);
      if (!isAuthEpochCurrent(epoch, uid)) return;
      const dayLabel = days.length <= 2 ? days.join(' และ ') : `${days.slice(0, -1).join(', ')} และ ${days[days.length - 1]}`;
      toast(`สร้างแจ้งเตือน ${days.length} รายการ (วันที่ ${dayLabel}) แล้ว ✓`);
      saveQuickDefaults(uid, { remindKind: kind, remindDays });
      resetForm();
    } catch (e) {
      if (isSessionTransitionError(e) || !isAuthEpochCurrent(epoch, uid)) return;
      toast('สร้างรายการไม่สำเร็จ: ' + e.message, 'err');
    } finally {
      if (triggerBtn?.isConnected) triggerBtn.disabled = false;
      if (saveBtn?.isConnected) saveBtn.disabled = false;
    }
  });
}

async function applyBulkRemind() {
  if (guardPreviewWrite('การตั้งค่าแจ้งเตือนหลายรายการ')) return;
  if (!state.uid) return toast('กรุณาเข้าสู่ระบบก่อน', 'err');
  const items = allItems().filter(x => selectedKeys.has(x.uidKey));
  if (!items.length) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  const remindDays = Number($r('#rm-bulk-remind').value);
  const applyBtn = $r('#rm-bulk-apply');
  await remindSubmitLock.run('rm-bulk-apply', async () => {
    if (applyBtn) applyBtn.disabled = true;
    try {
      const now = new Date();
      for (let start = 0; start < items.length; start += 450) {
        if (!isAuthEpochCurrent(epoch, uid)) return;
        await recordRepository.mutateMany(uid, items.slice(start, start + 450).map(item => ({
          type: 'update', collection: item.col, id: item.id,
          patch: { remindDays, dismissedFor: null, updatedAt: now }
        })));
      }
      if (!isAuthEpochCurrent(epoch, uid)) return;
      selectedKeys.clear();
      toast(`ตั้งเตือน ${items.length} รายการเป็น “${remindLabel(remindDays)}” แล้ว`);
      renderRemind();
    } catch (e) {
      if (isSessionTransitionError(e) || !isAuthEpochCurrent(epoch, uid)) return;
      toast('ตั้งเตือนไม่สำเร็จ: ' + e.message, 'err');
    } finally {
      if (applyBtn?.isConnected) applyBtn.disabled = false;
    }
  });
}

async function onListChange(e) {
  const sel = e.target.closest('[data-rm-sel]');
  if (sel) {
    if (sel.checked) selectedKeys.add(sel.dataset.rmSel);
    else selectedKeys.delete(sel.dataset.rmSel);
    renderRemind();
    return;
  }
  const rem = e.target.closest('[data-rm-remind]');
  if (rem) {
    if (guardPreviewWrite('การตั้งค่าแจ้งเตือนล่วงหน้า')) {
      renderRemind();
      return;
    }
    const uid = state.uid;
    const epoch = getAuthEpoch();
    if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
    const [col, id] = rem.dataset.rmRemind.split(':');
    const remindDays = Number(rem.value);
    const prevRemind = allItems().find(x => x.col === col && x.id === id)?.remindDays;
    await remindSubmitLock.run(`rm-remind:${col}:${id}`, async () => {
      rem.disabled = true;
      try {
        await recordRepository.update(uid, col, id, { remindDays, dismissedFor: null, updatedAt: new Date() });
        if (!isAuthEpochCurrent(epoch, uid)) return;
        toast(`ตั้งเตือนเป็น “${remindLabel(remindDays)}”`);
      } catch (err) {
        if (isAuthEpochCurrent(epoch, uid)) {
          if (rem?.isConnected && prevRemind !== undefined) rem.value = String(prevRemind);
          toast('อัปเดตไม่สำเร็จ: ' + err.message, 'err');
        }
      } finally {
        if (rem?.isConnected) rem.disabled = false;
      }
    });
  }
}

async function onListClick(e) {
  const btn = e.target.closest('button');
  if (!btn) return;
  const key = btn.dataset.done || btn.dataset.pause || btn.dataset.edit || btn.dataset.del;
  if (!key) return;
  const item = allItems().find(x => x.uidKey === key);
  if (!item) return;

  if (btn.dataset.edit) {
    editing = { col: item.col, id: item.id, prevTitle: item.title || '' };
    const fallbackRaw = [item.title, item.rule?.summary && item.rule.kind !== 'once' ? item.rule.summary : repeatText(item), item.nextDate || ''].filter(Boolean).join(' ');
    $r('#rm-smart').value = item.rawText || fallbackRaw;
    manualOverrides = {
      'rm-ov-title': item.title || '',
      'rm-ov-kind': KINDS.some(([v]) => v === item.kind) ? item.kind : 'นัดหมาย/อื่น ๆ',
      'rm-ov-next': item.nextDate || '',
      'rm-ov-time': item.dueTime || '',
      'rm-ov-remind': String(item.remindDays),
      'rm-ov-note': item.note || ''
    };
    $r('#rm-ov-title').value = manualOverrides['rm-ov-title'];
    $r('#rm-ov-kind').value = manualOverrides['rm-ov-kind'];
    $r('#rm-ov-next').value = manualOverrides['rm-ov-next'];
    $r('#rm-ov-time').value = manualOverrides['rm-ov-time'];
    $r('#rm-ov-remind').value = manualOverrides['rm-ov-remind'];
    $r('#rm-ov-note').value = manualOverrides['rm-ov-note'];
    currentDraft = item.rule ? { ...parseSmartReminder($r('#rm-smart').value, rawItems(), localDateStr()), rule: item.rule } : null;
    updateSmartPreview(!currentDraft);
    $r('#rm-save').innerHTML = `${iconSvg('save', { size: 15 })} บันทึกการแก้ไข`;
    $r('#rm-cancel').classList.remove('hidden');
    root.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }

  if (btn.dataset.pause) {
    if (guardPreviewWrite('การพักหรือเปิดรอบเตือน')) return;
    const uid = state.uid;
    const epoch = getAuthEpoch();
    if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
    const nextPaused = !item.paused;
    await remindSubmitLock.run(`rm-pause:${item.uidKey}`, async () => {
      btn.disabled = true;
      try {
        await recordRepository.update(uid, item.col, item.id, { paused: nextPaused, updatedAt: new Date() });
        if (!isAuthEpochCurrent(epoch, uid)) return;
        toast(nextPaused ? 'พักรอบแจ้งเตือนชั่วคราวแล้ว' : 'เปิดใช้งานรอบแจ้งเตือนต่อแล้ว');
      } catch (err) {
        if (isAuthEpochCurrent(epoch, uid)) toast('อัปเดตไม่สำเร็จ: ' + err.message, 'err');
      } finally {
        if (btn?.isConnected) btn.disabled = false;
      }
    });
    return;
  }

  if (btn.dataset.done) {
    if (guardPreviewWrite('การอัปเดตสถานะรายการเตือน')) return;
    const uid = state.uid;
    const epoch = getAuthEpoch();
    if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
    const today = localDateStr();
    const baseDate = item.nextDate && item.nextDate > today ? item.nextDate : today;
    const next = computeNextForItem(item, baseDate);
    const nowIso = new Date().toISOString();
    const nextCount = (Number(item.completedCount) || 0) + 1;
    await remindSubmitLock.run(`rm-done:${item.uidKey}`, async () => {
      btn.disabled = true;
      try {
        if (next) {
          await recordRepository.update(uid, item.col, item.id, {
            date: today,
            nextDate: next,
            done: false,
            dismissedFor: null,
            lastDoneAt: nowIso,
            completedCount: nextCount,
            updatedAt: new Date()
          });
          if (!isAuthEpochCurrent(epoch, uid)) return;
          toast(`บันทึกเรียบร้อย · เลื่อนรอบถัดไปเป็น ${fmtDate(next)}`);
        } else {
          const nextDone = !item.done;
          await recordRepository.update(uid, item.col, item.id, {
            done: nextDone,
            dismissedFor: item.nextDate || today,
            ...(nextDone && { lastDoneAt: nowIso, completedCount: nextCount }),
            updatedAt: new Date()
          });
          if (!isAuthEpochCurrent(epoch, uid)) return;
          toast(item.done ? 'เปิดรายการกลับมาอีกครั้งแล้ว' : 'ทำเครื่องหมายเสร็จสิ้นแล้ว');
        }
      } catch (err) {
        if (isAuthEpochCurrent(epoch, uid)) toast('อัปเดตไม่สำเร็จ: ' + err.message, 'err');
      } finally {
        if (btn?.isConnected) btn.disabled = false;
      }
    });
    return;
  }

  if (btn.dataset.del) {
    if (guardPreviewWrite('การลบรายการแจ้งเตือน')) return;
    const uid = state.uid;
    const epoch = getAuthEpoch();
    if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
    const dependents = findDependentReminders(item, allItems());
    if (dependents.length > 0) {
      const depLines = dependents
        .slice(0, 5)
        .map(d => `• ${d.title}${d.rule?.summary ? ` (${d.rule.summary})` : ''}`)
        .join('\n');
      const moreLine = dependents.length > 5 ? `\n• และอีก ${dependents.length - 5} รายการ` : '';
      await noticeDialog({
        title: `ไม่สามารถลบ “${item.title}” ได้`,
        message: `มีรายการแจ้งเตือนอื่นกำลังผูกเงื่อนไขวันครบกำหนดไว้กับรายการนี้อยู่ ${dependents.length} รายการ:\n${depLines}${moreLine}\n\nผลกระทบ: หากลบ รายการที่เชื่อมโยงไว้จะคำนวณวันครบกำหนดไม่ได้\nกรุณาแก้ไขหรือลบเงื่อนไขเชื่อมโยงในรายการดังกล่าวก่อน แล้วจึงกลับมาลบรายการนี้`,
        okText: 'เข้าใจแล้ว',
        tone: 'warn'
      });
      if (!isAuthEpochCurrent(epoch, uid)) return;
      return;
    }
    const ok = await confirmDialog({
      title: 'ลบรายการแจ้งเตือน?',
      message: `ลบรายการ “${item.title}”?\n\nหมายเหตุ: ระบบจะลบรอบแจ้งเตือนและประวัติการเตือนของรายการนี้ถาวร`,
      confirmText: 'ลบรายการ',
      cancelText: 'ยกเลิก',
      danger: true
    });
    if (!ok || !isAuthEpochCurrent(epoch, uid)) return;
    await remindSubmitLock.run(`rm-del:${item.uidKey}`, async () => {
      btn.disabled = true;
      try {
        await recordRepository.delete(uid, item.col, item.id);
        if (!isAuthEpochCurrent(epoch, uid)) return;
        selectedKeys.delete(item.uidKey);
        if (editing?.id === item.id) resetForm();
        toast('ลบรายการแล้ว');
      } catch (err) {
        if (isAuthEpochCurrent(epoch, uid)) toast('ลบไม่สำเร็จ: ' + err.message, 'err');
      } finally {
        if (btn?.isConnected) btn.disabled = false;
      }
    });
  }
}

function filteredItems() {
  if (!root) return [];
  const today = localDateStr();
  const q = ($r('#rm-search')?.value || '').trim().toLowerCase();
  const kind = $r('#rm-filter')?.value || '';
  const from = $r('#rm-from')?.value || '';
  const to = $r('#rm-to')?.value || '';
  const showDone = $r('#rm-show-done')?.checked;
  $r('#rm-clear-filter')?.classList.toggle('hidden', !q && !kind && !from && !to && statusFilter === 'all');
  return allItems().filter(x => {
    if (!matchesScheduleFilter(x, statusFilter, today, { includeDoneInAll: Boolean(showDone) })) return false;
    if (kind && x.kind !== kind) return false;
    const due = x.nextDate || x.date || '';
    if (from && (!due || due < from)) return false;
    if (to && (!due || due > to)) return false;
    if (q && !`${x.title} ${x.note || ''} ${x.kind} ${x.rawText || ''}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

export function renderRemind() {
  if (!root?.isConnected) return;
  const today = localDateStr();
  const allList = allItems();
  const stats = summarizeScheduleItems(allList, today);
  const rows = filteredItems();
  const existing = new Set(allList.map(x => x.uidKey));
  selectedKeys.forEach(k => { if (!existing.has(k)) selectedKeys.delete(k); });

  const sumHost = $r('#rm-summary-cards');
  if (sumHost) {
    const kpi = (key, title, count, sub) => {
      const on = statusFilter === key;
      return `<button type="button" data-rm-status="${key}" aria-pressed="${on ? 'true' : 'false'}" class="rounded-xl border p-2.5 text-left min-h-[44px] transition-colors tabular-nums ${on ? 'ring-2 ring-brand/45 border-brand bg-sky-soft/45' : 'bg-slate-50/70 border-slate-200 hover:bg-slate-50'}">
        <div class="flex items-center justify-between gap-1"><span class="text-[11px] font-semibold text-slate-600">${title}</span><b class="text-base text-slate-800">${count}</b></div>
        <span class="text-[10px] text-slate-500 block truncate">${sub}</span>
      </button>`;
    };
    sumHost.innerHTML = [
      kpi('all', 'ทั้งหมด', stats.all, `ทำซ้ำ ${stats.recurring} รายการ`),
      kpi('due_soon', 'ใกล้ถึง', stats.dueSoon, 'ช่วงเตือน / วันนี้'),
      kpi('overdue', 'เลยกำหนด', stats.overdue, stats.overdue ? 'รอจัดการ' : 'เรียบร้อยดี'),
      kpi('done', 'เสร็จแล้ว', stats.done, 'เสร็จ / บันทึกรอบ')
    ].join('');
  }

  const tabsHost = $r('#rm-status-tabs');
  if (tabsHost) {
    const tabs = [
      ['all', `ทั้งหมด (${stats.all})`],
      ['due_soon', `ใกล้ถึง (${stats.dueSoon})`],
      ['overdue', `เลยกำหนด (${stats.overdue})`],
      ['done', `เสร็จแล้ว (${stats.done})`]
    ];
    tabsHost.innerHTML = tabs.map(([k, lbl]) => `
      <button type="button" data-rm-status="${k}" role="tab" aria-selected="${statusFilter === k ? 'true' : 'false'}" class="tm-seg-btn min-h-[44px] whitespace-nowrap ${statusFilter === k ? 'is-active' : ''}">${lbl}</button>
    `).join('');
  }

  $r('#rm-vis-count').textContent = rows.length;
  $r('#rm-sel-count').textContent = selectedKeys.size;
  $r('#rm-sel-all').checked = rows.length > 0 && rows.every(x => selectedKeys.has(x.uidKey));
  $r('#rm-sel-all').disabled = rows.length === 0;
  $r('#rm-bulk-apply').disabled = selectedKeys.size === 0;

  const iconKeyOf = kind => kind === 'สัตว์เลี้ยง' ? 'care' : kind === 'เปลี่ยนของ' ? 'cycle' : kind === 'เอกสาร/ประกัน/ภาษี' ? 'report' : 'pin';
  const showDone = Boolean($r('#rm-show-done')?.checked);
  const emptyMsg = !allList.length
    ? 'ยังไม่มีบันทึกแจ้งเตือน — พิมพ์รายการใหม่ทางด้านซ้ายได้เลย'
    : statusFilter !== 'all'
      ? 'ยังไม่มีรายการในสถานะที่เลือก'
      : (!showDone && allList.every(x => x.done))
        ? 'ทุกรายการทำเสร็จแล้ว (ติ๊ก “แสดงที่ทำเสร็จแล้ว” เพื่อดูย้อนหลัง)'
        : 'ไม่พบบันทึกแจ้งเตือนที่ตรงกับเงื่อนไขการค้นหาหรือช่วงวันที่';

  const listEl = $r('#rm-list');
  $r('#rm-swipe-hint')?.classList.toggle('hidden', !rows.length);
  listEl.innerHTML = rows.length ? rows.map(x => {
    const meta = classifyScheduleStatus(x, today);
    const due = x.nextDate;
    const diff = due ? daysBetween(today, due) : null;
    const statusBadge = x.done
      ? '<span class="rounded-md bg-slate-100 text-slate-600 px-2 py-0.5 text-[11px]">เสร็จแล้ว</span>'
      : x.paused
        ? '<span class="rounded-md bg-slate-200 text-slate-700 px-2 py-0.5 text-[11px] font-medium">พักรอบไว้</span>'
      : diff === null ? ''
      : diff < 0 ? `<span class="rounded-md bg-rose-100 text-rose-700 px-2 py-0.5 text-[11px] font-semibold">เลยกำหนด ${-diff} วัน</span>`
      : diff === 0 ? '<span class="rounded-md bg-amber-100 text-amber-800 px-2 py-0.5 text-[11px] font-semibold">ครบกำหนดวันนี้</span>'
      : diff <= Math.max(0, x.remindDays) ? `<span class="rounded-md bg-sky-100 text-sky-800 px-2 py-0.5 text-[11px] font-medium">อีก ${diff} วัน</span>`
      : `<span class="text-[11px] text-slate-500">· อีก ${diff} วัน</span>`;
    const rep = repeatText(x);
    const toneCls = !x.done && !x.paused && diff !== null && diff < 0 ? 'is-rose' : !x.done && !x.paused && diff === 0 ? 'is-amber' : 'is-soft';
    return `<article class="tm-swipe-row ${toneCls} tabular-nums">
      <div class="tm-swipe-actions">
        <button type="button" data-edit="${esc(x.uidKey)}" class="tm-swipe-action-btn is-edit" aria-label="แก้ไข ${esc(x.title)}">${iconSvg('edit-square', { size: 15 })}<span>แก้ไข</span></button>
        <button type="button" data-del="${esc(x.uidKey)}" class="tm-swipe-action-btn is-del" aria-label="ลบ ${esc(x.title)}">${iconSvg('trash', { size: 15 })}<span>ลบ</span></button>
      </div>
      <div class="tm-swipe-card tm-swipe-card--stack !p-3 space-y-2">
        <div class="flex items-start justify-between gap-2">
          <label class="flex items-start gap-2.5 min-w-0 cursor-pointer flex-1">
            <input type="checkbox" class="mt-1 shrink-0" data-rm-sel="${esc(x.uidKey)}" ${selectedKeys.has(x.uidKey) ? 'checked' : ''}>
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="text-sm font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg(iconKeyOf(x.kind), { size: 15, className: 'text-brand shrink-0' })}<span>${esc(x.title)}</span></span>
                <span class="text-[11px] text-slate-500">· ${esc(x.kind)}</span>
                ${statusBadge}
              </div>
              <p class="text-xs text-slate-600 mt-0.5 inline-flex flex-wrap items-center gap-x-1"><span>ทำล่าสุด ${esc(fmtDate(meta.lastDoneDate || x.date))}</span>${meta.completedCount > 0 ? `<span class="text-emerald-700 font-medium">(${meta.completedCount} ครั้ง)</span>` : ''}${due ? `<span>· ครบกำหนด <b>${esc(fmtDate(due))}</b></span>` : ''}${x.dueTime ? `<span class="inline-flex items-center gap-0.5">· ${iconSvg('clock', { size: 12 })} <b>${esc(x.dueTime)} น.</b></span>` : ''}${rep ? `<span class="inline-flex items-center gap-0.5">· ${iconSvg('repeat', { size: 12 })} ${esc(rep)}</span>` : ''}</p>
              ${x.note ? `<p class="text-xs text-slate-500 mt-0.5">${esc(x.note)}</p>` : ''}
            </div>
          </label>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/60">
          <div class="flex items-center gap-1.5">
            <span class="text-[11px] text-slate-500">เตือน:</span>
            <select data-rm-remind="${esc(x.uidKey)}" aria-label="ระยะเวลาแจ้งเตือนล่วงหน้าสำหรับ ${esc(x.title)}" class="input !w-auto !px-2.5 text-xs">${REMIND_OPTIONS.map(([v, t]) => `<option value="${v}" ${x.remindDays === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            ${rep && !x.done ? `<button type="button" data-pause="${esc(x.uidKey)}" class="chip min-h-[44px] bg-white border border-slate-200 text-slate-600 text-xs">${x.paused ? 'เปิดใช้รอบซ้ำ' : 'พักรอบ'}</button>` : ''}
            <button data-done="${esc(x.uidKey)}" class="chip min-h-[44px] bg-ok-soft text-green-800">${rep ? 'ทำแล้ว → รอบถัดไป' : x.done ? 'เปิดอีกครั้ง' : 'ทำเสร็จแล้ว'}</button>
            <div class="tm-row-actions">
              <button type="button" data-edit="${esc(x.uidKey)}" class="tm-row-action-btn" aria-label="แก้ไข ${esc(x.title)}">${iconSvg('edit-square', { size: 15 })}<span>แก้ไข</span></button>
              <button type="button" data-del="${esc(x.uidKey)}" class="tm-row-action-btn is-del" aria-label="ลบ ${esc(x.title)}">${iconSvg('trash', { size: 15 })}<span>ลบ</span></button>
            </div>
          </div>
        </div>
      </div>
    </article>`;
  }).join('') : `<p class="text-sm text-slate-500 text-center py-6">${emptyMsg}</p>`;
  bindSwipeRows(listEl);
}
