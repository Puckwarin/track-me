import { doc } from 'firebase/firestore';
import { userCol } from './firestore.js';
import { createRecordRepository } from './repositories/recordRepository.js';
import { firestoreRecordStore } from './repositories/firestoreRecordStore.js';
import { state, getAuthEpoch, isAuthEpochCurrent, registerAccountResetHook } from './state.js';
import { $, esc, fmtDate, isValidCalendarDate, localDateStr, toast, openModal, confirmDialog } from './util.js';
import { watch } from './sync.js';
import { readPetFoodLabel, explainGeminiError, runImageBatch, formatImageProgress } from './nutrition.js';
import { reportRuntimeError } from './runtimeErrorMonitor.js';
import { iconSvg } from './icons.js';
import { guardPreviewWrite, isPreviewMode } from './preview.js';
import { bindChartInspector, bindSwipeRows, detailsToggleHtml, renderScanProgressStatus } from './ui.js';
import { getChartPalette, lineChartSvg } from './chartPrimitives.js';
import { createSubmitLock, planSafeImportWrites } from './batch.js';

const PET_SYMPTOMS = [
  ['appetite', 'เบื่ออาหาร / กินน้อย'],
  ['energy', 'ซึม / อ่อนเพลีย'],
  ['stool', 'ท้องเสีย / ถ่ายเหลว'],
  ['vomit', 'อาเจียน / ขย้อน'],
  ['skin', 'คัน / เกา / ผื่น'],
  ['cough', 'ไอ / จาม / น้ำมูก']
];
const PET_SX_LEVELS = ['ปกติ', 'เล็กน้อย', 'ปานกลาง', 'มาก'];
const PET_SX_COLORS = ['bg-slate-100 text-slate-600', 'bg-amber-100 text-amber-800', 'bg-orange-100 text-orange-800', 'bg-rose-100 text-rose-700 font-semibold'];
const DAILY_PET_CARE = [
  { key: 'feeding', label: 'ให้อาหาร', icon: 'fa-bowl-food' },
  { key: 'teeth', label: 'แปรงฟัน', icon: 'fa-tooth' },
  { key: 'walk', label: 'พาเดินเล่น', icon: 'fa-person-walking' },
  { key: 'groom', label: 'แปรงขน', icon: 'fa-brush' }
];
const pendingPetCare = new Set();

let root, petFormDirty = false, editingSxId = null, activeCareTab = 'care';
let editingWeightDate = null, confirmDeleteWeightDate = null;
let labFeature = null, labMountPromise = null;
let petFoodScanModal = null;
let petSxDraft = Object.fromEntries(PET_SYMPTOMS.map(([k]) => [k, 0]));
const careSubmitLock = createSubmitLock();
const recordRepository = createRecordRepository(firestoreRecordStore);

async function createPetRecord(uid, collection, record) {
  const id = doc(userCol(uid, collection)).id;
  return recordRepository.create(uid, collection, { ...record, id, schemaVersion: '1.0' });
}
const $r = s => $(s, root);
const d = s => s ? new Date(`${s}T00:00:00`) : null;
const num = id => { const v = $r('#' + id).value; return v === '' ? null : Number(v); };
const petCarePendingKey = (uid, epoch, petId, taskKey, date) => `${uid}:${epoch}:${petId}:${taskKey}:${date}`;

export function resetCareState() {
  const modal = petFoodScanModal;
  petFoodScanModal = null;
  modal?.close();
  petFormDirty = false;
  editingSxId = null;
  editingWeightDate = null;
  confirmDeleteWeightDate = null;
  activeCareTab = 'care';
  pendingPetCare.clear();
  careSubmitLock.clear();
  petSxDraft = Object.fromEntries(PET_SYMPTOMS.map(([k]) => [k, 0]));
  if (root?.isConnected) {
    petFormDirty = false;
    resetPetWeightForm();
    resetPetSymptomForm();
    renderAll();
    ['#pet-food-name', '#pet-food-grams', '#pet-food-kcal', '#pet-food-notes']
      .forEach(sel => { const input = $r(sel); if (input) input.value = ''; });
    if ($r('#pet-food-allergy')) $r('#pet-food-allergy').value = 'unknown';
    renderPetFoodPresets();
  }
}

registerAccountResetHook(() => {
  resetCareState();
});

function setCareTab(tab) {
  if (!root) return;
  activeCareTab = ['care', 'symptoms', 'lab'].includes(tab) ? tab : 'care';
  root.querySelectorAll('[data-care-tab]').forEach(btn => {
    const on = btn.dataset.careTab === activeCareTab;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  $('#care-panel-care', root)?.classList.toggle('hidden', activeCareTab !== 'care');
  $('#care-panel-symptoms', root)?.classList.toggle('hidden', activeCareTab !== 'symptoms');
  $('#care-panel-lab', root)?.classList.toggle('hidden', activeCareTab !== 'lab');
  if (activeCareTab === 'lab') void ensureLabMounted();
}

export function mountCare(el) {
  root = el;
  activeCareTab = 'care';
  root.innerHTML = `
  <section class="card space-y-3 lg:col-span-2">
    <header class="flex flex-wrap items-start justify-between gap-2">
      <div><h2 class="text-lg font-bold text-slate-800 inline-flex items-center gap-2">${iconSvg('care', { size: 18, className: 'text-brand shrink-0' })}<span>สุขภาพและการดูแลสัตว์เลี้ยง</span></h2><p class="text-xs text-slate-500">ข้อมูลสุขภาพ น้ำหนัก อาหาร การแพ้ และผลเลือดของน้อง</p></div>
      <span class="inline-flex items-center gap-1.5 text-xs text-slate-600 bg-sky-soft/80 border border-slate-200 px-2.5 py-1 rounded-lg">${iconSvg('remind', { size: 14, className: 'text-brand shrink-0' })}<span>ตารางนัดและวัคซีนอยู่ที่เมนู <b>บันทึกเตือน</b></span></span>
    </header>
    <div id="pet-profile" class="rounded-xl bg-sky-soft/50 border border-slate-200 p-3 text-sm tabular-nums text-slate-800"></div>
    <div class="tm-seg tm-seg--3" role="tablist" aria-label="หมวดดูแลสัตว์เลี้ยง">
      <button type="button" role="tab" data-care-tab="care" aria-selected="true" class="tm-seg-btn is-active">ดูแล & อาหาร</button>
      <button type="button" role="tab" data-care-tab="symptoms" aria-selected="false" class="tm-seg-btn">อาการน้อง</button>
      <button type="button" role="tab" data-care-tab="lab" aria-selected="false" class="tm-seg-btn">ผลตรวจ / ผลเลือด</button>
    </div>
  </section>

  <div id="care-panel-care" class="lg:col-span-2 grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
    <section class="card space-y-4">
      <details id="pet-profile-edit" class="tm-details rounded-2xl border border-slate-200 bg-slate-50/70 p-3" open>
        <summary class="tm-details-summary cursor-pointer text-xs font-semibold text-slate-700 select-none"><span>ข้อมูลพื้นฐานน้อง</span>${detailsToggleHtml({ compact: true })}</summary>
        <div class="mt-3 space-y-3">
          <div class="grid sm:grid-cols-2 gap-3">
            <div><label class="lbl" for="pet-name">ชื่อน้อง *</label><input id="pet-name" class="input" placeholder="ชื่อน้อง"></div>
            <div><label class="lbl" for="pet-kind">พันธุ์ / ชนิด</label><input id="pet-kind" class="input" placeholder="เช่น ชิวาวา, แมวส้ม"></div>
            <div><label class="lbl" for="pet-birth">วันเกิด</label><input id="pet-birth" type="date" class="input"></div>
            <div><label class="lbl" for="pet-life">ช่วงวัยและกิจกรรม</label><select id="pet-life" class="input"><option value="neutered">โตเต็มวัย ทำหมัน</option><option value="intact">โตเต็มวัย ยังไม่ทำหมัน</option><option value="inactive">กิจกรรมน้อย/น้ำหนักขึ้นง่าย</option><option value="puppy-young">ลูกสุนัขอายุต่ำกว่า 4 เดือน</option><option value="puppy-old">ลูกสุนัข 4 เดือนขึ้นไป</option></select></div>
          </div>
          <p id="pet-profile-weight-hint" class="text-[11px] text-slate-500">การแก้ไขข้อมูลพื้นฐานจะไม่กระทบประวัติน้ำหนักที่บันทึกไว้</p>
          <button id="pet-save" class="btn btn-primary">${iconSvg('save', { size: 15 })} บันทึกข้อมูลพื้นฐาน</button>
        </div>
      </details>

      <div id="pet-weight-card" class="rounded-xl border border-slate-200 p-3 space-y-3">
        <div>
          <h3 class="font-semibold text-slate-800">น้ำหนักและประวัติย้อนหลัง</h3>
          <p class="text-xs text-slate-500">เพิ่มหรือแก้ไขน้ำหนักย้อนหลังได้ตามวันที่ โดยแสดงผลเปรียบเทียบจากครั้งก่อนหน้าอัตโนมัติ</p>
        </div>
        <div class="grid sm:grid-cols-[1fr_1fr_auto] gap-2 items-end">
          <div><label class="lbl" for="pet-weight-date">วันที่ชั่ง</label><input id="pet-weight-date" type="date" class="input"></div>
          <div><label class="lbl" for="pet-weight">น้ำหนัก (kg) *</label><input id="pet-weight" type="number" min="0.1" step="0.1" inputmode="decimal" class="input" placeholder="เช่น 4.5"></div>
          <div class="flex flex-wrap gap-1.5">
            <button type="button" id="pet-weight-cancel" class="btn btn-ghost btn-sm hidden">ยกเลิก</button>
            <button type="button" id="pet-weight-save" class="btn btn-primary btn-sm">${iconSvg('check', { size: 14 })} บันทึกน้ำหนัก</button>
          </div>
        </div>
        <div id="pet-weight-chart" class="overflow-x-auto tabular-nums"></div>
        <div id="pet-weight-list" class="space-y-1.5 text-sm"></div>
      </div>
    </section>

    <section class="card space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="font-semibold text-slate-800">อาหารและแคลอรี</h3>
        <label class="chip bg-lav-soft text-brand-dark cursor-pointer min-h-[44px]">
          <input id="pet-food-scan" type="file" accept="image/*" multiple class="hidden">
          ${iconSvg('camera', { size: 14 })} สแกนซองอาหาร (เลือกได้หลายรูป)
        </label>
      </div>
      <div id="pet-food-scan-status" class="hidden" aria-live="polite"></div>
      <p id="pet-calorie-estimate" class="text-xs text-slate-600 tabular-nums"></p>
      <div id="pet-food-presets" class="hidden space-y-1"></div>
      <div class="grid sm:grid-cols-3 gap-2.5">
        <div><label class="lbl" for="pet-food-name">อาหาร / ขนม *</label><input id="pet-food-name" class="input" placeholder="เช่น อาหารเม็ดสูตรปลา"></div>
        <div><label class="lbl" for="pet-food-grams">ปริมาณ (g) *</label><input id="pet-food-grams" type="number" min="0" step="1" class="input" placeholder="เช่น 80"></div>
        <div><label class="lbl" for="pet-food-kcal">kcal ต่อ 100g</label><input id="pet-food-kcal" type="number" min="0" step="1" class="input" placeholder="ถ้าทราบ"></div>
      </div>
      <div class="grid sm:grid-cols-2 gap-2.5">
        <div><label class="lbl" for="pet-food-allergy">สถานะการแพ้</label><select id="pet-food-allergy" class="input"><option value="unknown">ยังไม่ทราบ</option><option value="no">ไม่พบอาการแพ้</option><option value="yes">สงสัยว่าแพ้</option></select></div>
        <div><label class="lbl" for="pet-food-notes">อาการ / รายละเอียด</label><input id="pet-food-notes" class="input" placeholder="เช่น คราบน้ำตา, โปรตีน 28%"></div>
      </div>
      <button id="pet-food-save" class="btn btn-primary">${iconSvg('check', { size: 15 })} บันทึก</button>
      <p id="pet-food-swipe-hint" class="tm-swipe-hint hidden">แตะ ⋯ หรือปัดซ้ายที่รายการเพื่อลบ</p>
      <div id="pet-food-list" class="tm-swipe-list tm-swipe-list--cards text-sm"></div>
      <p class="text-xs text-slate-500">ค่าพลังงานเป็นเพียงจุดเริ่มต้นโดยประมาณ ควรปรับตามสภาพร่างกายและคำแนะนำสัตวแพทย์</p>
    </section>
  </div>

  <div id="care-panel-symptoms" class="hidden lg:col-span-2 grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
    <section id="pet-sx-card" class="card space-y-4 lg:col-span-3">
      <header class="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 class="text-base sm:text-lg font-bold text-slate-800 flex items-center gap-2">${iconSvg('care', { size: 18, className: 'text-brand shrink-0' })}<span>บันทึกอาการน้อง</span></h3>
          <p class="text-xs text-slate-500">ติดตามความผิดปกติรายวัน เช่น กินอาหาร การขับถ่าย ซึม คัน อาเจียน และอุณหภูมิ</p>
        </div>
      </header>
      <div class="grid sm:grid-cols-2 gap-3">
        <div><label class="lbl" for="pet-sx-date">วันที่</label><input id="pet-sx-date" type="date" class="input"></div>
        <div><label class="lbl" for="pet-sx-temp">อุณหภูมิร่างกาย °C (ไม่บังคับ)</label><input id="pet-sx-temp" type="number" min="34" max="43" step="0.1" inputmode="decimal" class="input" placeholder="เช่น 38.5 (ปกติ ~38–39 °C)"></div>
      </div>
      <div id="pet-sx-grid" class="grid sm:grid-cols-2 gap-2.5"></div>
      <div><label class="lbl" for="pet-sx-note">รายละเอียดเพิ่มเติม</label><input id="pet-sx-note" class="input" placeholder="เช่น ถ่ายเหลว 2 รอบ, กินยาแล้วดีขึ้น, คันบริเวณหู"></div>
      <div class="flex flex-wrap justify-end gap-2">
        <button type="button" id="pet-sx-cancel" class="btn btn-ghost hidden">${iconSvg('close', { size: 15 })} ยกเลิก</button>
        <button type="button" id="pet-sx-save" class="btn btn-primary">${iconSvg('check', { size: 15 })} บันทึกอาการ</button>
      </div>
    </section>
    <section class="card space-y-2.5 lg:col-span-2">
      <h4 class="font-semibold text-sm text-slate-700">ประวัติอาการล่าสุด</h4>
      <p id="pet-sx-swipe-hint" class="tm-swipe-hint hidden">แตะ ⋯ หรือปัดซ้ายที่รายการเพื่อแก้ไขหรือลบ</p>
      <div id="pet-sx-list" class="tm-swipe-list tm-swipe-list--cards text-sm"></div>
    </section>
  </div>

  <div id="care-panel-lab" class="hidden lg:col-span-2">
    <div id="care-lab" class="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <section id="care-lab-teaser" class="card lg:col-span-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 class="text-base sm:text-lg font-bold text-slate-800 flex items-center gap-2">${iconSvg('stethoscope', { size: 18, className: 'text-brand shrink-0' })}<span>บันทึกผลตรวจ / ผลเลือด</span></h3>
          <p id="care-lab-summary" class="text-xs text-slate-500">กดเพื่อโหลดฟอร์มบันทึก เทมเพลตผลเลือด และตัวสแกนใบผลตรวจ</p>
        </div>
        <button type="button" id="care-lab-open" class="btn btn-soft text-xs">${iconSvg('folder', { size: 14 })} เปิดผลตรวจ</button>
      </section>
    </div>
  </div>`;

  root.addEventListener('click', e => {
    const tabBtn = e.target.closest('[data-care-tab]');
    if (tabBtn) setCareTab(tabBtn.dataset.careTab);
  });
  window.addEventListener('trackme:focus', e => {
    if (!root?.isConnected || e.detail?.tab !== 'care') return;
    const fid = String(e.detail?.focusId || '');
    if (fid.startsWith('lb-') || fid.startsWith('care-lab')) setCareTab('lab');
    else if (fid.startsWith('pet-sx')) setCareTab('symptoms');
    else setCareTab('care');
  });
  $r('#pet-save').onclick = savePet;
  $r('#pet-weight-date').value = localDateStr();
  $r('#pet-weight-save').addEventListener('click', savePetWeightEntry);
  $r('#pet-weight-cancel').addEventListener('click', resetPetWeightForm);
  $r('#pet-weight-list').addEventListener('click', onPetWeightListClick);
  $r('#pet-food-save').onclick = savePetFood;
  $r('#pet-food-scan').addEventListener('change', onScanPetFood);
  $r('#pet-food-presets').addEventListener('click', e => {
    const btn = e.target.closest('[data-pf-preset]');
    if (!btn) return;
    const nameKey = btn.dataset.pfPreset;
    const hit = (state.petFoods || [])
      .slice()
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
      .find(x => String(x.name || '').trim().toLowerCase() === nameKey);
    if (!hit) return;
    $r('#pet-food-name').value = hit.name || '';
    $r('#pet-food-kcal').value = hit.kcalPer100 != null ? String(hit.kcalPer100) : '';
    $r('#pet-food-allergy').value = hit.allergy || 'unknown';
    $r('#pet-food-notes').value = hit.note || '';
    if (!$r('#pet-food-grams').value && hit.grams != null) $r('#pet-food-grams').value = String(hit.grams);
    renderPetEstimate();
    $r('#pet-food-grams').focus();
  });
  ['#pet-name', '#pet-kind', '#pet-birth', '#pet-life'].forEach(sel => $r(sel).addEventListener('input', () => { petFormDirty = true; renderPetEstimate(); }));
  $r('#pet-weight').addEventListener('input', renderPetEstimate);
  $r('#pet-food-kcal').addEventListener('input', renderPetEstimate);
  $r('#pet-sx-date').value = localDateStr();
  $r('#pet-sx-save').addEventListener('click', savePetSymptom);
  $r('#pet-sx-cancel').addEventListener('click', resetPetSymptomForm);
  $r('#pet-sx-grid').addEventListener('click', e => {
    const btn = e.target.closest('[data-psx-key]');
    if (!btn) return;
    petSxDraft[btn.dataset.psxKey] = Number(btn.dataset.psxLv) || 0;
    renderPetSymptomGrid();
  });
  $r('#pet-sx-list').addEventListener('click', onPetSymptomListClick);
  $r('#care-lab-open')?.addEventListener('click', () => { void ensureLabMounted(); });
  setCareTab('care');
  renderAll();
}

export function ensureLabMounted() {
  if (!root?.isConnected) return Promise.resolve();
  if (!labMountPromise) {
    const openBtn = $r('#care-lab-open');
    if (openBtn) {
      openBtn.disabled = true;
      openBtn.innerHTML = `${iconSvg('fa-spinner fa-spin', { size: 14 })} กำลังโหลด...`;
    }
    labMountPromise = import('./lab.js')
      .then(module => {
        labFeature = module;
        const container = $r('#care-lab');
        if (container) {
          module.mountLab(container);
          module.render?.();
        }
      })
      .catch(error => {
        labMountPromise = null;
        if (openBtn?.isConnected) {
          openBtn.disabled = false;
          openBtn.innerHTML = `${iconSvg('folder', { size: 14 })} เปิดผลตรวจ`;
        }
        reportRuntimeError(error, { category: 'chunk', source: 'feature-load' });
        toast('เปิดบันทึกผลตรวจไม่สำเร็จ: ' + (error?.message || 'โหลดโมดูลไม่ได้'), 'err');
      });
  }
  return labMountPromise;
}

export function resetCareToToday() {
  if (root && $r('#pet-sx-date') && !editingSxId) {
    $r('#pet-sx-date').value = localDateStr();
  }
  if (root && $r('#pet-weight-date') && !editingWeightDate) {
    $r('#pet-weight-date').value = localDateStr();
  }
  labFeature?.resetLabToToday?.();
}

export function watchCare(uid) {
  for (const [key, col] of [['petProfiles', 'pet_profiles'], ['petCare', 'pet_care_records'], ['petFoods', 'pet_food_records']]) {
    watch(`care:${col}`, userCol(uid, col), records => { state[key] = records; renderAll(); window.dispatchEvent(new Event('trackme:data-change')); });
  }
}

export function renderCare() { renderAll(); }

export function onLabsUpdated() {
  if (!root?.isConnected) return;
  if (labFeature) {
    labFeature.render?.();
    return;
  }
  const summaryEl = $r('#care-lab-summary');
  if (summaryEl) {
    const count = (state.labs || []).length;
    summaryEl.textContent = count
      ? `มีบันทึกผลตรวจ ${count} รายการ · กดเปิดเพื่อดูผลตรวจ เทมเพลต และสแกนใบผลเลือด`
      : 'กดเพื่อโหลดฟอร์มบันทึก เทมเพลตผลเลือด และตัวสแกนใบผลตรวจ';
  }
}

function renderAll() {
  if (!root?.isConnected) return;
  renderPet(); renderPetWeight(); renderPetFoods(); renderPetSymptomGrid(); renderPetSymptomsList();
  onLabsUpdated();
}

function openPetFoodScanModal(results, errors) {
  const pet = (state.petProfiles || [])[0];
  const petId = pet?.id;
  const modalUid = state.uid;
  const modalEpoch = getAuthEpoch();
  const isSessionCurrent = () => Boolean(modalUid) && isAuthEpochCurrent(modalEpoch, modalUid);
  let m;
  const prepared = results.map(r => {
    const res = r.data || {};
    const fullName = [res.brand, res.name].filter(Boolean).join(' · ') || 'อาหารสัตว์เลี้ยง';
    const info = [];
    if (res.proteinPct != null) info.push(`โปรตีน ${res.proteinPct}%`);
    if (res.fatPct != null) info.push(`ไขมัน ${res.fatPct}%`);
    if (res.fiberPct != null) info.push(`ไฟเบอร์ ${res.fiberPct}%`);
    if (res.moisturePct != null) info.push(`ความชื้น ${res.moisturePct}%`);
    if (res.notes) info.push(res.notes);
    return {
      fileName: r.fileName,
      name: fullName,
      kcalPer100: res.kcalPer100g != null ? Math.round(res.kcalPer100g) : '',
      notes: info.join(' · ')
    };
  });

  m = openModal(`
    <div class="flex justify-between items-center mb-2">
      <h3 class="font-bold text-lg text-slate-800 flex items-center gap-2">${iconSvg('care', { size: 18, className: 'text-brand shrink-0' })}<span>ตรวจสอบผลสแกนซองอาหาร (${prepared.length} รูป)</span></h3>
      <button type="button" data-close class="tm-modal-close shrink-0" aria-label="ปิด">${iconSvg('close', { size: 18 })}</button>
    </div>
    <p class="text-xs text-green-800 font-semibold bg-ok-soft rounded-xl px-3 py-2 mb-3">
      ✓ ประมวลผลครบ ${prepared.length} รูป${errors.length ? ` · ไม่สำเร็จ ${errors.length} รูป` : ''} (ไม่เก็บรูปภาพลงระบบ)
    </p>
    ${!pet ? '<p class="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 mb-3">⚠️ ยังไม่มีโปรไฟล์น้อง: กรุณาบันทึกข้อมูลน้องก่อน หรือกด “นำรายการแรกใส่ฟอร์ม”</p>' : ''}
    ${errors.length ? `<div class="rounded-xl bg-rose-50 border border-rose-200 p-2 text-xs text-rose-700 mb-3">${errors.map(x => `<p>• ${esc(x.fileName)}: ${esc(x.message)}</p>`).join('')}</div>` : ''}
    <div class="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
      ${prepared.map((item, i) => `
        <div class="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-2" data-pfs-row="${i}">
          <label class="flex items-center justify-between gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
            <span class="flex items-center gap-2"><input type="checkbox" class="pfs-chk" checked> รายการที่ ${i + 1} (${esc(item.fileName)})</span>
          </label>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div class="sm:col-span-2"><label class="lbl" for="pfs-name-${i}">ชื่ออาหาร/ขนม *</label><input id="pfs-name-${i}" class="input pfs-name text-xs" value="${esc(item.name)}"></div>
            <div><label class="lbl" for="pfs-kcal-${i}">kcal / 100g</label><input id="pfs-kcal-${i}" type="number" min="0" step="1" class="input pfs-kcal text-xs" value="${esc(item.kcalPer100)}" placeholder="ถ้ามี"></div>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <div><label class="lbl" for="pfs-grams-${i}">ปริมาณที่กิน (g) *</label><input id="pfs-grams-${i}" type="number" min="0" step="1" class="input pfs-grams text-xs" placeholder="เช่น 50"></div>
            <div><label class="lbl" for="pfs-allergy-${i}">สถานะการแพ้</label><select id="pfs-allergy-${i}" class="input pfs-allergy text-xs"><option value="unknown">ยังไม่ทราบ</option><option value="no">ไม่พบอาการแพ้</option><option value="yes">สงสัยว่าแพ้</option></select></div>
          </div>
          <div><label class="lbl" for="pfs-notes-${i}">สารอาหาร / หมายเหตุ</label><input id="pfs-notes-${i}" class="input pfs-notes text-xs" value="${esc(item.notes)}" placeholder="โปรตีน ไขมัน ไฟเบอร์..."></div>
        </div>`).join('')}
    </div>
    <div class="flex flex-wrap justify-end gap-2 mt-4">
      <button type="button" data-close class="btn btn-ghost">ยกเลิก</button>
      <button type="button" id="pfs-fill" class="btn btn-soft btn-sm min-h-[44px]">ใส่ฟอร์ม</button>
      <button type="button" id="pfs-save" class="btn btn-primary btn-sm min-h-[44px]">${iconSvg('check', { size: 14 })} บันทึกที่เลือก</button>
    </div>`, {
    wide: true,
    onClose: () => {
      if (petFoodScanModal === m) petFoodScanModal = null;
    }
  });
  petFoodScanModal = m;
  const isModalCurrent = () => petFoodScanModal === m && Boolean(m.el?.isConnected) && isSessionCurrent();

  $('#pfs-fill', m.el).addEventListener('click', () => {
    if (!isModalCurrent()) {
      m.close();
      return;
    }
    const firstRow = m.el.querySelector('[data-pfs-row]');
    if (!firstRow) return;
    $r('#pet-food-name').value = firstRow.querySelector('.pfs-name').value.trim();
    $r('#pet-food-grams').value = firstRow.querySelector('.pfs-grams').value;
    $r('#pet-food-kcal').value = firstRow.querySelector('.pfs-kcal').value;
    $r('#pet-food-allergy').value = firstRow.querySelector('.pfs-allergy').value;
    $r('#pet-food-notes').value = firstRow.querySelector('.pfs-notes').value.trim();
    renderPetEstimate();
    const st = $r('#pet-food-scan-status');
    renderScanProgressStatus(st, { status: 'idle' });
    m.close();
    toast('นำข้อมูลใส่ฟอร์มแล้ว — กรอกปริมาณและกดบันทึกอาหารได้เลย');
  });

  $('#pfs-save', m.el).addEventListener('click', () => {
    if (!isModalCurrent()) {
      m.close();
      return;
    }
    const lockKey = `${modalUid}:${modalEpoch}:pet-food-scan`;
    void careSubmitLock.run(lockKey, async () => {
      if (!isModalCurrent()) {
        m.close();
        return;
      }
      const currentPet = (state.petProfiles || []).find(profile => profile.id === petId);
      if (!currentPet) return toast('กรุณาบันทึกโปรไฟล์น้องด้านบนก่อนบันทึกอาหารค่ะ', 'err');
      const rows = [...m.el.querySelectorAll('[data-pfs-row]')];
      const itemsToSave = [];
      for (const row of rows) {
        if (!row.querySelector('.pfs-chk')?.checked) continue;
        const name = row.querySelector('.pfs-name').value.trim();
        const gramsRaw = row.querySelector('.pfs-grams').value;
        const grams = gramsRaw === '' ? null : Number(gramsRaw);
        const kcalRaw = row.querySelector('.pfs-kcal').value;
        const kcalPer100 = kcalRaw === '' ? null : Number(kcalRaw);
        if (!name || grams === null || !Number.isFinite(grams) || grams < 0) {
          return toast('กรุณากรอกชื่ออาหารและปริมาณ (g) ในรายการที่เลือกก่อนบันทึก', 'err');
        }
        itemsToSave.push({
          petId: currentPet.id,
          date: localDateStr(),
          name: name.slice(0, 120),
          grams,
          kcalPer100: Number.isFinite(kcalPer100) ? kcalPer100 : null,
          allergy: row.querySelector('.pfs-allergy').value,
          note: row.querySelector('.pfs-notes').value.trim().slice(0, 2000),
          createdAt: new Date()
        });
      }
      if (!itemsToSave.length) return toast('เลือกอย่างน้อย 1 รายการก่อนบันทึก', 'err');
      if (guardPreviewWrite('การบันทึกอาหารสัตว์เลี้ยงจากภาพ')) return;

      const plan = planSafeImportWrites(itemsToSave, {
        prefix: 'pfs',
        sourceIdentity: 'pet_food_scan',
        normalizeRecord: rec => ({
          petId: String(rec?.petId || ''),
          date: String(rec?.date || ''),
          name: String(rec?.name || '').trim().toLowerCase(),
          grams: Number(rec?.grams) || 0,
          kcalPer100: rec?.kcalPer100 != null ? Number(rec.kcalPer100) : '',
          allergy: String(rec?.allergy || 'unknown')
        }),
        existingDocs: state.petFoods || []
      });
      if (plan.collisions.length) {
        return toast('พบรายการที่รหัสซ้ำกับข้อมูลเดิมแต่รายละเอียดต่างกัน กรุณาตรวจสอบก่อนบันทึก', 'err');
      }
      if (!plan.toWrite.length) {
        toast(`รายการอาหารสัตว์เลี้ยงทั้งหมดมีอยู่ในวันนี้แล้ว (${plan.summary.skippedExistingCount} รายการ)`, 'info');
        return;
      }

      const btn = $('#pfs-save', m.el);
      btn.disabled = true;
      btn.textContent = 'กำลังบันทึก…';
      try {
        for (let index = 0; index < plan.toWrite.length; index += 450) {
          if (!isSessionCurrent() || isPreviewMode()) { m.close(); return; }
          await recordRepository.createMany(modalUid, 'pet_food_records', plan.toWrite.slice(index, index + 450)
            .map(entry => ({ ...entry.record, schemaVersion: '1.0' })));
        }
        if (!isSessionCurrent() || isPreviewMode()) {
          m.close();
          return;
        }
        const st = $r('#pet-food-scan-status');
        renderScanProgressStatus(st, { status: 'idle' });
        m.close();
        toast(`บันทึกอาหารน้อง ${plan.toWrite.length} รายการแล้ว 🐾`);
      } catch (err) {
        if (!isSessionCurrent() || isPreviewMode()) {
          m.close();
          return;
        }
        if (btn.isConnected) {
          btn.disabled = false;
          btn.innerHTML = `${iconSvg('check', { size: 14 })} บันทึกที่เลือก`;
        }
        toast('บันทึกไม่สำเร็จ: ' + err.message, 'err');
      }
    });
  });
}

async function onScanPetFood(e) {
  const uid = state.uid;
  const epoch = getAuthEpoch();
  const isCurrentSession = () => isAuthEpochCurrent(epoch, uid);
  const files = [...(e.target.files || [])];
  e.target.value = '';
  if (!files.length) return;
  const st = $r('#pet-food-scan-status');
  const initText = formatImageProgress('กำลังอ่านซองอาหาร', { total: files.length, activeIndex: 1, completed: 0, percent: 0 })
    || `อัปโหลด ${files.length} รูป · กำลังอ่านซองอาหาร 1/${files.length} (0%)…`;
  renderScanProgressStatus(st, { status: 'busy', text: initText, current: 1, total: files.length, percent: 0 });
  try {
    const { results, errors } = await runImageBatch(
      files,
      (file, _idx, opts) => readPetFoodLabel(file, opts),
      info => {
        if (!st?.isConnected || !isCurrentSession()) return;
        const msg = info.stageText
          ? `อัปโหลด ${info.total} รูป · ${info.stageText} ${info.activeIndex}/${info.total} (${info.percent}%)…`
          : (formatImageProgress('กำลังอ่านซองอาหาร', info) || `อัปโหลด ${info.total} รูป · กำลังอ่านซองอาหาร ${info.activeIndex}/${info.total} (${info.percent}%)…`);
        renderScanProgressStatus(st, {
          status: 'busy',
          text: msg,
          current: info.activeIndex,
          total: info.total,
          percent: info.percent
        });
      },
      { concurrency: 2 }
    );
    if (!isCurrentSession()) return;
    if (!results.length && errors.length) {
      renderScanProgressStatus(st, { status: 'err', text: errors[0].message });
      toast(errors[0].message, 'err');
      return;
    }
    renderScanProgressStatus(st, {
      status: 'ok',
      text: `✓ ประมวลผลครบ ${files.length}/${files.length} รูป (สำเร็จ ${results.length}) — ตรวจสอบและยืนยัน`,
      current: files.length,
      total: files.length,
      percent: 100
    });
    openPetFoodScanModal(results, errors);
  } catch (err) {
    if (!isCurrentSession()) return;
    const msg = explainGeminiError(err);
    renderScanProgressStatus(st, { status: 'err', text: msg });
    toast(msg, 'err');
  }
}

export function validatePetWeight(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0 || n >= 1000) return null;
  return Math.round(n * 100) / 100;
}

export function getNormalizedPetWeightHistory(profile) {
  const real = (Array.isArray(profile?.weightHistory) ? profile.weightHistory : [])
    .filter(x => x && typeof x.date === 'string' && isValidCalendarDate(x.date) && validatePetWeight(x.weightKg) !== null)
    .map(x => ({ date: x.date, weightKg: validatePetWeight(x.weightKg) }));
  if (real.length) {
    const byDate = new Map();
    for (const item of real) byDate.set(item.date, item);
    return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  }
  const legacyWeight = validatePetWeight(profile?.weightKg);
  if (legacyWeight !== null) {
    const stamp = profile?.updatedAt?.toDate?.() || profile?.updatedAt;
    const date = stamp instanceof Date && !Number.isNaN(stamp.getTime()) ? localDateStr(stamp) : localDateStr();
    return [{ date, weightKg: legacyWeight, synthetic: true }];
  }
  return [];
}

export function upsertPetWeightEntry(history, date, weightKg) {
  const cleanWeight = validatePetWeight(weightKg);
  if (!isValidCalendarDate(date) || cleanWeight === null) return Array.isArray(history) ? [...history] : [];
  const byDate = new Map();
  for (const x of (Array.isArray(history) ? history : [])) {
    if (x && !x.synthetic && typeof x.date === 'string' && isValidCalendarDate(x.date)) {
      const w = validatePetWeight(x.weightKg);
      if (w !== null) byDate.set(x.date, { date: x.date, weightKg: w });
    }
  }
  byDate.set(date, { date, weightKg: cleanWeight });
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-365);
}

export function removePetWeightEntry(history, date) {
  return (Array.isArray(history) ? history : [])
    .filter(x => x && !x.synthetic && typeof x.date === 'string' && isValidCalendarDate(x.date) && x.date !== date && validatePetWeight(x.weightKg) !== null)
    .map(x => ({ date: x.date, weightKg: validatePetWeight(x.weightKg) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

function resetPetWeightForm() {
  editingWeightDate = null;
  confirmDeleteWeightDate = null;
  const dateEl = $r('#pet-weight-date');
  const weightEl = $r('#pet-weight');
  const saveEl = $r('#pet-weight-save');
  const cancelEl = $r('#pet-weight-cancel');
  if (dateEl) dateEl.value = localDateStr();
  if (weightEl) weightEl.value = '';
  if (saveEl) saveEl.innerHTML = `${iconSvg('check', { size: 14 })} บันทึกน้ำหนัก`;
  if (cancelEl) cancelEl.classList.add('hidden');
  renderPetEstimate();
}

export function buildPetProfilePayload({ name, kind = '', birthDate = null, weightKg, weightHistory = [], lifeStage = 'neutered', isCreate = false, now = new Date() }) {
  const data = {
    name,
    kind: String(kind || '').trim(),
    birthDate,
    weightKg,
    weightHistory: weightHistory.slice(-365),
    lifeStage,
    updatedAt: now
  };
  return isCreate ? { ...data, createdAt: now } : data;
}

async function savePet() {
  if (guardPreviewWrite('การบันทึกข้อมูลสัตว์เลี้ยง')) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
  const name = $r('#pet-name').value.trim();
  const birthDate = $r('#pet-birth').value || null;
  if (!name) return toast('กรอกชื่อน้องก่อนค่ะ', 'err');
  if (birthDate && !isValidCalendarDate(birthDate)) return toast('กรุณาระบุวันเกิดให้ถูกต้อง', 'err');
  const old = (state.petProfiles || [])[0];
  let weightKg = validatePetWeight(old?.weightKg);
  let history = getNormalizedPetWeightHistory(old).filter(x => !x.synthetic);
  if (!old) {
    const initialWeight = validatePetWeight($r('#pet-weight').value);
    if (initialWeight === null) {
      $r('#pet-weight')?.focus();
      return toast('กรอกน้ำหนักเริ่มต้นของน้อง (มากกว่า 0 กก.) ก่อนสร้างโปรไฟล์ค่ะ', 'err');
    }
    const rawDate = $r('#pet-weight-date').value || localDateStr();
    if (!isValidCalendarDate(rawDate)) return toast('กรุณาระบุวันที่ชั่งให้ถูกต้อง', 'err');
    if (rawDate > localDateStr()) return toast('ไม่สามารถบันทึกน้ำหนักในอนาคตได้', 'err');
    weightKg = initialWeight;
    history = upsertPetWeightEntry([], rawDate, initialWeight);
  } else if (weightKg === null) {
    const latest = history[history.length - 1];
    weightKg = latest ? latest.weightKg : validatePetWeight($r('#pet-weight').value);
    if (weightKg === null) {
      $r('#pet-weight')?.focus();
      return toast('กรอกน้ำหนัก (มากกว่า 0 กก.) ให้ถูกต้องก่อนค่ะ', 'err');
    }
  }
  const payload = buildPetProfilePayload({
    name,
    kind: $r('#pet-kind').value,
    birthDate,
    weightKg,
    weightHistory: history,
    lifeStage: $r('#pet-life').value,
    isCreate: !old
  });
  const saveBtn = $r('#pet-save');
  await careSubmitLock.run('save-pet', async () => {
    if (saveBtn) saveBtn.disabled = true;
    try {
      if (old) await recordRepository.update(uid, 'pet_profiles', old.id, payload);
      else await createPetRecord(uid, 'pet_profiles', payload);
      if (!isAuthEpochCurrent(epoch, uid)) return;
      petFormDirty = false;
      toast(old ? 'บันทึกข้อมูลพื้นฐานน้องแล้ว' : 'สร้างโปรไฟล์และบันทึกน้ำหนักเริ่มต้นแล้ว');
    } catch (e) {
      if (isAuthEpochCurrent(epoch, uid)) toast('บันทึกไม่สำเร็จ: ' + e.message, 'err');
    } finally {
      if (saveBtn?.isConnected) saveBtn.disabled = false;
    }
  });
}

async function savePetWeightEntry() {
  if (guardPreviewWrite('การบันทึกน้ำหนักสัตว์เลี้ยง')) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
  const old = (state.petProfiles || [])[0];
  if (!old) {
    $r('#pet-name')?.focus();
    return toast('กรุณาบันทึกข้อมูลพื้นฐานน้องก่อนเพิ่มประวัติน้ำหนักค่ะ', 'err');
  }
  const date = $r('#pet-weight-date').value;
  if (!isValidCalendarDate(date)) return toast('กรุณาเลือกวันที่ชั่งให้ถูกต้อง', 'err');
  if (date > localDateStr()) return toast('ไม่สามารถบันทึกน้ำหนักในอนาคตได้', 'err');
  const weight = validatePetWeight($r('#pet-weight').value);
  if (weight === null) return toast('กรอกน้ำหนัก (มากกว่า 0 กก.) ให้ถูกต้องก่อนค่ะ', 'err');

  const existingReal = getNormalizedPetWeightHistory(old).filter(x => !x.synthetic);
  if (editingWeightDate && editingWeightDate !== date && existingReal.some(x => x.date === date)) {
    return toast(`มีประวัติน้ำหนักวันที่ ${fmtDate(date)} อยู่แล้ว กรุณาแก้ไขรายการนั้นแทน`, 'err');
  }
  const baseHistory = editingWeightDate && editingWeightDate !== date
    ? removePetWeightEntry(existingReal, editingWeightDate)
    : existingReal;
  const nextHistory = upsertPetWeightEntry(baseHistory, date, weight);
  const latestWeight = nextHistory[nextHistory.length - 1]?.weightKg ?? weight;
  const payload = {
    weightKg: latestWeight,
    weightHistory: nextHistory,
    updatedAt: new Date()
  };
  const saveBtn = $r('#pet-weight-save');
  await careSubmitLock.run('save-pet-weight', async () => {
    if (saveBtn) saveBtn.disabled = true;
    try {
      await recordRepository.update(uid, 'pet_profiles', old.id, payload);
      if (!isAuthEpochCurrent(epoch, uid)) return;
      const wasEdit = Boolean(editingWeightDate);
      resetPetWeightForm();
      toast(wasEdit ? 'แก้ไขประวัติน้ำหนักแล้ว' : 'บันทึกน้ำหนักแล้ว');
    } catch (e) {
      if (isAuthEpochCurrent(epoch, uid)) toast('บันทึกไม่สำเร็จ: ' + e.message, 'err');
    } finally {
      if (saveBtn?.isConnected) saveBtn.disabled = false;
    }
  });
}

async function onPetWeightListClick(e) {
  const editBtn = e.target.closest('[data-pw-edit]');
  if (editBtn) {
    const targetDate = editBtn.dataset.pwEdit;
    const p = (state.petProfiles || [])[0];
    const row = getNormalizedPetWeightHistory(p).find(x => x.date === targetDate && !x.synthetic);
    if (!row) return;
    editingWeightDate = row.date;
    confirmDeleteWeightDate = null;
    $r('#pet-weight-date').value = row.date;
    $r('#pet-weight').value = String(row.weightKg);
    $r('#pet-weight-save').innerHTML = `${iconSvg('save', { size: 14 })} บันทึกการแก้ไข`;
    $r('#pet-weight-cancel').classList.remove('hidden');
    $r('#pet-weight').focus();
    renderPetWeight();
    return;
  }
  const delBtn = e.target.closest('[data-pw-del]');
  if (delBtn) {
    confirmDeleteWeightDate = delBtn.dataset.pwDel;
    renderPetWeight();
    return;
  }
  const cancelBtn = e.target.closest('[data-pw-del-cancel]');
  if (cancelBtn) {
    confirmDeleteWeightDate = null;
    renderPetWeight();
    return;
  }
  const confirmBtn = e.target.closest('[data-pw-del-confirm]');
  if (confirmBtn) {
    if (guardPreviewWrite('การลบประวัติน้ำหนักสัตว์เลี้ยง')) return;
    const uid = state.uid;
    const epoch = getAuthEpoch();
    if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
    const old = (state.petProfiles || [])[0];
    if (!old) return;
    const targetDate = confirmBtn.dataset.pwDelConfirm;
    const existingReal = getNormalizedPetWeightHistory(old).filter(x => !x.synthetic);
    if (existingReal.length <= 1) {
      confirmDeleteWeightDate = null;
      renderPetWeight();
      return toast('ต้องเหลือประวัติน้ำหนักอย่างน้อย 1 รายการ (สามารถกดแก้ไขเพื่อปรับค่าแทนได้)', 'err');
    }
    const nextHistory = removePetWeightEntry(existingReal, targetDate);
    if (!nextHistory.length) return;
    const latestWeight = nextHistory[nextHistory.length - 1].weightKg;
    await careSubmitLock.run(`del-pet-weight:${targetDate}`, async () => {
      confirmBtn.disabled = true;
      try {
        await recordRepository.update(uid, 'pet_profiles', old.id, {
          weightKg: latestWeight,
          weightHistory: nextHistory,
          updatedAt: new Date()
        });
        if (!isAuthEpochCurrent(epoch, uid)) return;
        if (editingWeightDate === targetDate) resetPetWeightForm();
        confirmDeleteWeightDate = null;
        toast('ลบประวัติน้ำหนักแล้ว');
      } catch (err) {
        if (isAuthEpochCurrent(epoch, uid)) toast('ลบไม่สำเร็จ: ' + err.message, 'err');
      } finally {
        if (confirmBtn?.isConnected) confirmBtn.disabled = false;
      }
    });
  }
}

const ageText=birthDate=>{if(!birthDate)return 'ไม่ระบุวันเกิด';const b=d(birthDate),now=d(localDateStr());if(b>now)return 'วันเกิดอยู่ในอนาคต';let years=now.getFullYear()-b.getFullYear(),months=now.getMonth()-b.getMonth();if(now.getDate()<b.getDate())months--;if(months<0){years--;months+=12;}return years?`${years} ปี ${months} เดือน`:`${Math.max(0,months)} เดือน`;};
function renderPet() {
  const p = (state.petProfiles || [])[0];
  const editBox = $r('#pet-profile-edit');
  if (p && !petFormDirty) {
    $r('#pet-name').value = p.name || '';
    $r('#pet-kind').value = p.kind || '';
    $r('#pet-birth').value = p.birthDate || '';
    $r('#pet-life').value = p.lifeStage || 'neutered';
  }
  const hint = $r('#pet-profile-weight-hint');
  if (hint) {
    hint.textContent = p
      ? 'การแก้ไขข้อมูลพื้นฐานจะไม่กระทบประวัติน้ำหนักที่บันทึกไว้'
      : 'กรอกน้ำหนักเริ่มต้นในกล่อง “น้ำหนักและประวัติย้อนหลัง” ด้านล่างก่อนกดบันทึก';
  }
  const saveBtn = $r('#pet-save');
  if (saveBtn) {
    saveBtn.innerHTML = p
      ? `${iconSvg('save', { size: 15 })} บันทึกข้อมูลพื้นฐาน`
      : `${iconSvg('save', { size: 15 })} สร้างโปรไฟล์น้อง`;
  }
  if (editBox && !petFormDirty) editBox.open = !p;
  renderPetEstimate();
}
function renderPetWeight() {
  const p = (state.petProfiles || [])[0];
  const chart = $r('#pet-weight-chart');
  const list = $r('#pet-weight-list');
  if (!p) {
    chart.innerHTML = '<p class="text-xs text-slate-500">เพิ่มข้อมูลน้องก่อนเพื่อเริ่มบันทึกน้ำหนัก</p>';
    if (list) list.innerHTML = '';
    return;
  }
  const rows = getNormalizedPetWeightHistory(p);
  if (!rows.length) {
    chart.innerHTML = '<p class="text-xs text-slate-500">ยังไม่มีข้อมูลน้ำหนัก</p>';
    if (list) list.innerHTML = '';
    return;
  }
  const palette = getChartPalette();
  const w = Math.max(360, rows.length * 74);
  const svg = lineChartSvg({
    data: rows,
    labelKey: 'date',
    valueKey: 'weightKg',
    color: palette.brandDark,
    unit: 'กก.',
    decimals: 1,
    width: w,
    height: 190,
    pad: 40,
    dotRadius: 4.2,
    strokeWidth: 3,
    minPoints: 1,
    ariaLabel: `กราฟแนวโน้มน้ำหนัก ${p.name || 'สัตว์เลี้ยง'}`,
    xLabelFormatter: r => r.date.slice(5),
    tipFormatter: r => `${fmtDate(r.date)}: ${r.weightKg} กก.`,
    subFormatter: () => p.name || 'สัตว์เลี้ยง'
  });
  chart.innerHTML = `<div class="overflow-x-auto"><div class="max-w-3xl">${svg}</div></div>`;
  bindChartInspector(chart, { hint: 'แตะจุดบนกราฟเพื่อดูวันที่และน้ำหนัก' });

  if (!list) return;
  const isLegacyOnly = rows.length === 1 && rows[0].synthetic;
  if (isLegacyOnly) {
    list.innerHTML = `<div class="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900">
      น้ำหนักปัจจุบันจากโปรไฟล์เดิม: <b class="tabular-nums">${esc(rows[0].weightKg)} กก.</b> (บันทึกน้ำหนักด้านบนเพื่อเริ่มเก็บประวัติรายวัน)
    </div>`;
    return;
  }
  const desc = rows.slice().reverse();
  list.innerHTML = desc.map((r, i) => {
    const prev = desc[i + 1];
    const delta = prev ? Math.round((r.weightKg - prev.weightKg) * 100) / 100 : null;
    const deltaHtml = delta === null
      ? ''
      : delta === 0
        ? '<span class="text-[11px] text-slate-500 tabular-nums">คงที่</span>'
        : `<span class="text-[11px] tabular-nums ${delta > 0 ? 'text-amber-700' : 'text-emerald-700'}">${delta > 0 ? '+' : ''}${delta} กก.</span>`;
    const isEditing = editingWeightDate === r.date;
    const isConfirmDel = confirmDeleteWeightDate === r.date;
    return `<div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border ${isEditing ? 'border-brand bg-sky-soft/40' : 'border-slate-200 bg-slate-50/60'} px-2.5 py-2">
      <div class="flex items-center gap-2 min-w-0 tabular-nums">
        <span class="font-medium text-slate-700 text-xs">${esc(fmtDate(r.date))}</span>
        <b class="text-slate-900 text-sm">${esc(r.weightKg)} กก.</b>
        ${deltaHtml}
      </div>
      <div class="flex items-center gap-1.5">
        ${isConfirmDel ? `
          <span class="text-[11px] text-rose-700">ยืนยันลบ?</span>
          <button type="button" data-pw-del-confirm="${esc(r.date)}" class="btn btn-danger btn-sm !py-1 !px-2 text-[11px]">ลบ</button>
          <button type="button" data-pw-del-cancel class="btn btn-ghost btn-sm !py-1 !px-2 text-[11px]">ยกเลิก</button>
        ` : `
          <button type="button" data-pw-edit="${esc(r.date)}" class="tm-row-action-btn" aria-label="แก้ไขน้ำหนัก ${esc(fmtDate(r.date))}">${iconSvg('edit-square', { size: 14 })}<span>แก้ไข</span></button>
          <button type="button" data-pw-del="${esc(r.date)}" class="tm-row-action-btn is-del" aria-label="ลบน้ำหนัก ${esc(fmtDate(r.date))}">${iconSvg('trash', { size: 14 })}<span>ลบ</span></button>
        `}
      </div>
    </div>`;
  }).join('');
}
function renderPetEstimate(){const p=(state.petProfiles||[])[0],weight=num('pet-weight')??p?.weightKg;if(!weight){$r('#pet-profile').textContent='เพิ่มข้อมูลน้องและน้ำหนักเพื่อประเมินพลังงานต่อวัน';$r('#pet-calorie-estimate').textContent='';return;}const name=$r('#pet-name').value.trim()||p?.name||'น้อง',kind=$r('#pet-kind').value.trim()||p?.kind||'ไม่ระบุพันธุ์',birth=$r('#pet-birth').value||p?.birthDate||null;const factors={neutered:1.5,intact:1.7,inactive:1.1,'puppy-young':3,'puppy-old':2};const factor=factors[$r('#pet-life').value]||1.5,rer=70*Math.pow(weight,.75),min=Math.round(rer*factor*.9),max=Math.round(rer*factor*1.1),kcal100=num('pet-food-kcal');const grams=kcal100>0?` · เมื่ออาหารนี้ให้ ${kcal100} kcal/100g: ประมาณ ${Math.round(min*100/kcal100)}–${Math.round(max*100/kcal100)} g/วัน`:'';$r('#pet-profile').textContent=`${name} · ${kind} · วันเกิด ${birth||'ไม่ระบุ'} (${ageText(birth)}) · ${weight} kg`;$r('#pet-calorie-estimate').textContent=`พลังงานเริ่มต้นประเมิน ${min}–${max} kcal/วัน (RER ${Math.round(rer)} × ปัจัย ${factor}; ปรับตามคำแนะนำสัตวแพทย์)${grams}`;}
export function buildPetFoodPayload({ petId, date = localDateStr(), name, grams, kcalPer100 = null, allergy = 'unknown', note = '', now = new Date() }) {
  return { petId, date, name, grams, kcalPer100, allergy, note: String(note || '').trim(), createdAt: now };
}

async function savePetFood() {
  if (guardPreviewWrite('การบันทึกอาหารสัตว์เลี้ยง')) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
  const p = (state.petProfiles || [])[0];
  const name = $r('#pet-food-name').value.trim();
  const grams = num('pet-food-grams');
  const kcal = num('pet-food-kcal');
  if (!p || !name || grams === null || !Number.isFinite(grams) || grams <= 0 || grams >= 100000) {
    return toast('กรอกข้อมูลน้อง ชื่ออาหาร และปริมาณ (มากกว่า 0 กรัม) ให้ถูกต้องก่อนค่ะ', 'err');
  }
  if (kcal !== null && (!Number.isFinite(kcal) || kcal < 0 || kcal >= 100000)) {
    return toast('กรอกพลังงานต่อ 100g ให้ถูกต้อง (ตั้งแต่ 0 ขึ้นไป)', 'err');
  }
  const payload = buildPetFoodPayload({
    petId: p.id,
    date: localDateStr(),
    name,
    grams,
    kcalPer100: kcal,
    allergy: $r('#pet-food-allergy').value,
    note: $r('#pet-food-notes').value
  });
  const saveBtn = $r('#pet-food-save');
  await careSubmitLock.run('save-pet-food', async () => {
    if (saveBtn) saveBtn.disabled = true;
    try {
      await createPetRecord(uid, 'pet_food_records', payload);
      if (!isAuthEpochCurrent(epoch, uid)) return;
      ['#pet-food-name', '#pet-food-grams', '#pet-food-kcal', '#pet-food-notes'].forEach(sel => { if ($r(sel)) $r(sel).value = ''; });
      if ($r('#pet-food-allergy')) $r('#pet-food-allergy').value = 'unknown';
      renderScanProgressStatus($r('#pet-food-scan-status'), { status: 'idle' });
      renderPetEstimate();
      toast('บันทึกอาหารน้องแล้ว');
    } catch (e) {
      if (isAuthEpochCurrent(epoch, uid)) toast('บันทึกไม่สำเร็จ: ' + e.message, 'err');
    } finally {
      if (saveBtn?.isConnected) saveBtn.disabled = false;
    }
  });
}
function renderPetFoodPresets() {
  const box = $r('#pet-food-presets');
  if (!box) return;
  const sorted = (state.petFoods || []).slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const unique = [];
  const seen = new Set();
  for (const x of sorted) {
    const rawName = String(x.name || '').trim();
    if (!rawName) continue;
    const k = rawName.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    unique.push(x);
    if (unique.length >= 8) break;
  }
  if (!unique.length) {
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }
  box.classList.remove('hidden');
  box.innerHTML = `
    <p class="text-[11px] text-slate-500">อาหารที่เคยบันทึก (0 โทเค็น · กดเพื่อกรอกซ้ำ):</p>
    <div class="flex flex-wrap gap-1.5">
      ${unique.map(x => `<button type="button" data-pf-preset="${esc(String(x.name || '').trim().toLowerCase())}" class="chip bg-slate-100 hover:bg-lav-soft text-slate-700 text-[11px]">🐾 ${esc(x.name)}${x.kcalPer100 != null ? ` (${x.kcalPer100} kcal/100g)` : ''}</button>`).join('')}
    </div>
  `;
}

export function buildPetDailyCarePayload({ petId, type, date = localDateStr(), now = new Date() }) {
  return { petId, category: 'สัตว์เลี้ยง', type, date, nextDate: null, done: true, createdAt: now };
}

export async function savePetDailyCare(task) {
  if (guardPreviewWrite('การบันทึกกิจวัตรดูแลสัตว์เลี้ยง')) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  const isCurrentSession = () => Boolean(uid) && !isPreviewMode() && isAuthEpochCurrent(epoch, uid);
  if (!isCurrentSession()) return;
  const pet = (state.petProfiles || [])[0];
  if (!pet) return toast('บันทึกโปรไฟล์น้องก่อนเริ่มบันทึกกิจวัตรค่ะ', 'err');
  const today = localDateStr();
  const pendingKey = petCarePendingKey(uid, epoch, pet.id, task.key, today);
  if (pendingPetCare.has(pendingKey)) return;
  const existing = (state.petCare || []).find(record => record.petId === pet.id && record.date === today && record.type === task.label && record.recordKind !== 'symptom');
  if (existing?.done) return toast(`บันทึก${task.label}วันนี้แล้ว`);

  const prevPetCare = Array.isArray(state.petCare) ? [...state.petCare] : [];
  const optimisticNow = new Date();
  const tempId = existing ? existing.id : `optimistic:${pendingKey}:${Date.now()}`;
  const newRecord = existing
    ? null
    : buildPetDailyCarePayload({ petId: pet.id, type: task.label, date: today, now: optimisticNow });

  pendingPetCare.add(pendingKey);
  if (existing) {
    state.petCare = prevPetCare.map(record => record.id === existing.id
      ? { ...record, done: true, dismissedFor: null, updatedAt: optimisticNow }
      : record);
  } else {
    state.petCare = [...prevPetCare, { ...newRecord, id: tempId }];
  }
  renderPetDailyCare();
  toast(`บันทึก${task.label}แล้ว`);

  try {
    if (!isCurrentSession()) return;
    if (existing) {
      await recordRepository.update(uid, 'pet_care_records', existing.id, { done: true, dismissedFor: null, updatedAt: optimisticNow });
    } else {
      const saved = await createPetRecord(uid, 'pet_care_records', newRecord);
      if (!isCurrentSession()) return;
      const current = state.petCare || [];
      const hasSaved = current.some(record => record.id === saved.id);
      state.petCare = hasSaved
        ? current.filter(record => record.id !== tempId)
        : current.map(record => (record.id === tempId ? { ...record, id: saved.id } : record));
    }
  } catch (error) {
    if (isCurrentSession()) {
      state.petCare = prevPetCare;
      toast('บันทึกไม่สำเร็จ: ' + error.message, 'err');
    }
  } finally {
    if (isCurrentSession()) {
      pendingPetCare.delete(pendingKey);
      renderPetDailyCare();
    }
  }
}

function renderPetDailyCare() {
  const actions = $r('#pet-care-actions');
  if (!actions) return;
  const pet = (state.petProfiles || [])[0];
  const today = localDateStr();
  const doneCount = DAILY_PET_CARE.filter(task => (state.petCare || []).some(record => record.petId === pet?.id && record.date === today && record.type === task.label && record.done)).length;
  $r('#pet-care-done-count').textContent = `${doneCount}/${DAILY_PET_CARE.length} แล้ว`;
  actions.innerHTML = DAILY_PET_CARE.map(task => {
    const key = petCarePendingKey(state.uid || '', getAuthEpoch(), pet?.id || '', task.key, today);
    const done = (state.petCare || []).some(record => record.petId === pet?.id && record.date === today && record.type === task.label && record.done);
    const pending = pendingPetCare.has(key);
    return `<button type="button" data-pet-care-action="${task.key}" ${!pet || done || pending ? 'disabled' : ''} aria-label="${done ? `บันทึก${task.label}แล้ววันนี้` : `${task.label}วันนี้`}" class="min-h-16 rounded-xl border px-2.5 py-2 text-left transition ${done ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-white text-slate-700 hover:border-amber-300'} disabled:cursor-default">
      <span class="flex items-center justify-between gap-1">${iconSvg(task.icon, { size: 16, className: 'text-brand' })}<span class="text-[11px] font-semibold ${done ? 'text-emerald-700' : pending ? 'text-amber-700' : 'text-slate-500'}">${done ? '✓ เสร็จ' : pending ? 'บันทึก…' : 'รอทำ'}</span></span>
      <span class="mt-1 block text-xs font-semibold">${task.label}</span>
    </button>`;
  }).join('');
  const timeline = $r('#pet-care-timeline');
  if (!timeline) return;
  if (!pet) {
    timeline.innerHTML = '<p class="text-xs text-slate-500">บันทึกโปรไฟล์น้องเพื่อเริ่มใช้ปุ่มดูแลประจำวัน</p>';
    return;
  }
  const rows = (state.petCare || []).filter(record => record.petId === pet.id && record.recordKind !== 'symptom').slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, 4);
  timeline.innerHTML = rows.length ? `<ol class="space-y-1.5" aria-label="กิจกรรมดูแลล่าสุด">${rows.map(record => `<li class="flex items-center gap-2 rounded-xl bg-white/80 px-2.5 py-2 text-xs"><span class="h-2 w-2 shrink-0 rounded-full ${record.done ? 'bg-emerald-500' : 'bg-amber-400'}"></span><span class="font-medium text-slate-700">${esc(record.type || 'ดูแลสัตว์เลี้ยง')}</span><span class="ml-auto whitespace-nowrap text-slate-500 tabular-nums">${esc(fmtDate(record.date))}</span><span class="text-[11px] font-medium ${record.done ? 'text-emerald-700' : 'text-amber-800'}">${record.done ? 'เสร็จแล้ว' : 'รอดำเนินการ'}</span></li>`).join('')}</ol>` : '<p class="text-xs text-slate-500">กิจกรรมที่บันทึกจะแสดงที่นี่</p>';
}

function renderPetFoods() {
  renderPetFoodPresets();
  const rows = (state.petFoods || []).slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, 10);
  $r('#pet-food-swipe-hint')?.classList.toggle('hidden', !rows.length);
  const foodListEl = $r('#pet-food-list');
  foodListEl.innerHTML = rows.map(record => `<article class="tm-swipe-row is-soft">
    <div class="tm-swipe-actions tm-swipe-actions--single">
      <button type="button" data-del-pet-food="${esc(record.id)}" class="tm-swipe-action-btn is-del" aria-label="ลบบันทึกอาหาร ${esc(record.name)}">${iconSvg('trash', { size: 15 })}<span>ลบ</span></button>
    </div>
    <div class="tm-swipe-card !flex-row items-center justify-between gap-2.5 !p-2.5">
      <div class="flex items-start gap-2.5 min-w-0 flex-1">
        <time datetime="${esc(record.date)}" class="flex w-12 shrink-0 flex-col items-center rounded-lg bg-white border border-slate-100 px-1 py-1.5 text-center tabular-nums"><span class="text-[10px] text-slate-500">ด.${esc(record.date.slice(5, 7))}</span><b class="text-sm text-slate-700">${esc(record.date.slice(8, 10))}</b></time>
        <div class="min-w-0 flex-1 space-y-1"><div class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5"><b class="text-sm text-slate-800">${esc(record.name)}</b><span class="text-xs font-semibold tabular-nums text-amber-800">${esc(record.grams)} g</span>${record.kcalPer100 != null ? `<span class="text-xs tabular-nums text-slate-600">· ${Math.round(record.kcalPer100 * record.grams / 100)} kcal</span>` : ''}</div><p class="text-[11px] ${record.allergy === 'yes' ? 'text-rose-700 font-semibold' : record.allergy === 'no' ? 'text-emerald-700' : 'text-slate-500'}">${record.allergy === 'yes' ? '⚠️ สงสัยแพ้' : record.allergy === 'no' ? 'ไม่พบอาการแพ้' : 'ยังไม่ทราบการแพ้'}${record.note ? ` · ${esc(record.note)}` : ''}</p></div>
      </div>
      <div class="tm-row-actions">
        <button type="button" data-del-pet-food="${esc(record.id)}" class="tm-row-action-btn is-del" aria-label="ลบบันทึกอาหาร ${esc(record.name)}">${iconSvg('trash', { size: 15 })}<span>ลบ</span></button>
      </div>
    </div>
  </article>`).join('') || '<p class="text-xs text-slate-500">ยังไม่มีบันทึกอาหาร</p>';
  bindSwipeRows(foodListEl);
  foodListEl.onclick = async event => {
    const button = event.target.closest('[data-del-pet-food]');
    if (!button) return;
    if (guardPreviewWrite('การลบบันทึกอาหารสัตว์เลี้ยง')) return;
    const uid = state.uid;
    const epoch = getAuthEpoch();
    if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
    const delId = button.dataset.delPetFood;
    const ok = await confirmDialog({
      title: 'ลบบันทึกอาหารสัตว์เลี้ยง?',
      message: 'ลบบันทึกอาหารน้องนี้?',
      confirmText: 'ลบบันทึก',
      cancelText: 'ยกเลิก',
      danger: true
    });
    if (!ok || !isAuthEpochCurrent(epoch, uid)) return;
    await careSubmitLock.run(`del-pet-food:${delId}`, async () => {
      button.disabled = true;
      try {
        await recordRepository.delete(uid, 'pet_food_records', delId);
        if (isAuthEpochCurrent(epoch, uid)) toast('ลบบันทึกอาหารน้องแล้ว');
      } catch (error) {
        if (isAuthEpochCurrent(epoch, uid)) toast('ลบไม่สำเร็จ: ' + error.message, 'err');
      } finally {
        if (button?.isConnected) button.disabled = false;
      }
    });
  };
}

function renderPetSymptomGrid() {
  const grid = $r('#pet-sx-grid');
  if (!grid) return;
  grid.innerHTML = PET_SYMPTOMS.map(([key, label]) => {
    const cur = petSxDraft[key] ?? 0;
    return `
      <div class="rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 space-y-1.5">
        <p class="text-xs font-semibold text-slate-700">${esc(label)}</p>
        <div class="grid grid-cols-4 gap-1">
          ${PET_SX_LEVELS.map((lvText, lv) => `
            <button type="button" data-psx-key="${key}" data-psx-lv="${lv}" class="min-h-[44px] py-1.5 px-1 rounded-lg text-[11px] border transition ${cur === lv ? `${PET_SX_COLORS[lv]} border-slate-300 shadow-xs` : 'bg-white border-slate-200 text-slate-600'}">${lvText}</button>
          `).join('')}
        </div>
      </div>`;
  }).join('');
}

function resetPetSymptomForm() {
  editingSxId = null;
  petSxDraft = Object.fromEntries(PET_SYMPTOMS.map(([k]) => [k, 0]));
  $r('#pet-sx-date').value = localDateStr();
  $r('#pet-sx-temp').value = '';
  $r('#pet-sx-note').value = '';
  $r('#pet-sx-save').innerHTML = `${iconSvg('check', { size: 15 })} บันทึกอาการ`;
  $r('#pet-sx-cancel').classList.add('hidden');
  renderPetSymptomGrid();
}

export function buildPetSymptomPayload({ petId = '', date, symptoms, tempC = null, note = '', isCreate = false, now = new Date() }) {
  const base = {
    petId,
    recordKind: 'symptom',
    type: 'บันทึกอาการน้องหมา',
    category: 'อาการน้องหมา',
    date,
    nextDate: null,
    done: true,
    symptoms: { ...symptoms },
    ...(tempC !== null && { value: Math.round(tempC * 10) / 10 }),
    note: String(note || '').trim().slice(0, 2000),
    updatedAt: now
  };
  return isCreate ? { ...base, createdAt: now } : base;
}

async function savePetSymptom() {
  if (guardPreviewWrite('การบันทึกอาการสัตว์เลี้ยง')) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
  const date = $r('#pet-sx-date').value;
  if (!isValidCalendarDate(date)) return toast('กรุณาเลือกวันที่ให้ถูกต้อง', 'err');
  const tempRaw = $r('#pet-sx-temp').value;
  const tempC = tempRaw === '' ? null : Number(tempRaw);
  if (tempC !== null && (!Number.isFinite(tempC) || tempC < 34 || tempC > 43)) {
    return toast('อุณหภูมิควรอยู่ระหว่าง 34.0 – 43.0 °C', 'err');
  }
  const note = $r('#pet-sx-note').value.trim().slice(0, 2000);
  const pet = (state.petProfiles || [])[0];
  const editId = editingSxId;
  const payload = buildPetSymptomPayload({
    petId: pet?.id || '',
    date,
    symptoms: petSxDraft,
    tempC,
    note,
    isCreate: !editId
  });
  const saveBtn = $r('#pet-sx-save');
  await careSubmitLock.run('save-pet-sx', async () => {
    if (saveBtn) saveBtn.disabled = true;
    try {
      if (editId) {
        await recordRepository.update(uid, 'pet_care_records', editId, payload);
      } else {
        await createPetRecord(uid, 'pet_care_records', payload);
      }
      if (!isAuthEpochCurrent(epoch, uid)) return;
      toast(editId ? 'อัปเดตบันทึกอาการน้องหมาแล้ว' : 'บันทึกอาการน้องหมาแล้ว 🐶');
      resetPetSymptomForm();
    } catch (e) {
      if (isAuthEpochCurrent(epoch, uid)) toast((editId ? 'แก้ไขไม่สำเร็จ: ' : 'บันทึกไม่สำเร็จ: ') + e.message, 'err');
    } finally {
      if (saveBtn?.isConnected) saveBtn.disabled = false;
    }
  });
}

async function onPetSymptomListClick(e) {
  const editBtn = e.target.closest('[data-edit-pet-sx]');
  if (editBtn) {
    const rec = (state.petCare || []).find(x => x.id === editBtn.dataset.editPetSx && x.recordKind === 'symptom');
    if (!rec) return;
    setCareTab('symptoms');
    editingSxId = rec.id;
    petSxDraft = Object.fromEntries(PET_SYMPTOMS.map(([k]) => [k, Number(rec.symptoms?.[k]) || 0]));
    $r('#pet-sx-date').value = rec.date || localDateStr();
    $r('#pet-sx-temp').value = rec.value != null ? String(rec.value) : '';
    $r('#pet-sx-note').value = rec.note || '';
    $r('#pet-sx-save').innerHTML = `${iconSvg('save', { size: 15 })} บันทึกการแก้ไข`;
    $r('#pet-sx-cancel').classList.remove('hidden');
    renderPetSymptomGrid();
    $r('#pet-sx-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  const delBtn = e.target.closest('[data-del-pet-sx]');
  if (delBtn) {
    if (guardPreviewWrite('การลบบันทึกอาการสัตว์เลี้ยง')) return;
    const uid = state.uid;
    const epoch = getAuthEpoch();
    if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
    const delId = delBtn.dataset.delPetSx;
    const ok = await confirmDialog({
      title: 'ลบบันทึกอาการน้องหมา?',
      message: 'ลบบันทึกอาการน้องหมานี้?',
      confirmText: 'ลบบันทึก',
      cancelText: 'ยกเลิก',
      danger: true
    });
    if (!ok || !isAuthEpochCurrent(epoch, uid)) return;
    await careSubmitLock.run(`del-pet-sx:${delId}`, async () => {
      delBtn.disabled = true;
      try {
        await recordRepository.delete(uid, 'pet_care_records', delId);
        if (!isAuthEpochCurrent(epoch, uid)) return;
        if (editingSxId === delId) resetPetSymptomForm();
        toast('ลบบันทึกอาการน้องหมาแล้ว');
      } catch (err) {
        if (isAuthEpochCurrent(epoch, uid)) toast('ลบไม่สำเร็จ: ' + err.message, 'err');
      } finally {
        if (delBtn?.isConnected) delBtn.disabled = false;
      }
    });
  }
}

function renderPetSymptomsList() {
  const box = $r('#pet-sx-list');
  if (!box) return;
  const rows = (state.petCare || [])
    .filter(x => x.recordKind === 'symptom')
    .slice()
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  $r('#pet-sx-swipe-hint')?.classList.toggle('hidden', !rows.length);
  if (!rows.length) {
    box.innerHTML = '<p class="text-xs text-slate-500">ยังไม่มีบันทึกอาการน้องหมา</p>';
    return;
  }
  box.innerHTML = rows.slice(0, 20).map(r => {
    const badges = PET_SYMPTOMS
      .map(([k, lbl]) => [lbl, Number(r.symptoms?.[k]) || 0])
      .filter(([, lv]) => lv > 0)
      .map(([lbl, lv]) => `<span class="rounded-md px-2 py-0.5 text-[11px] ${PET_SX_COLORS[lv]}">${esc(lbl.split(' / ')[0])}: ${PET_SX_LEVELS[lv]}</span>`)
      .join('');
    return `
      <div class="tm-swipe-row is-soft">
        <div class="tm-swipe-actions">
          <button type="button" data-edit-pet-sx="${esc(r.id)}" class="tm-swipe-action-btn is-edit" aria-label="แก้ไขอาการ ${esc(fmtDate(r.date))}">${iconSvg('edit-square', { size: 15 })}<span>แก้ไข</span></button>
          <button type="button" data-del-pet-sx="${esc(r.id)}" class="tm-swipe-action-btn is-del" aria-label="ลบอาการ ${esc(fmtDate(r.date))}">${iconSvg('trash', { size: 15 })}<span>ลบ</span></button>
        </div>
        <div class="tm-swipe-card tm-swipe-card--stack !p-2.5">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0 flex-1 space-y-1">
              <div class="flex flex-wrap items-center gap-1.5 tabular-nums">
                <span class="font-semibold text-slate-800">${esc(fmtDate(r.date))}</span>
                ${r.value != null ? `<span class="rounded-md bg-sky-soft text-blue-800 px-2 py-0.5 text-[11px]">🌡️ ${r.value} °C</span>` : ''}
                ${badges || '<span class="rounded-md bg-ok-soft text-green-800 px-2 py-0.5 text-[11px]">ปกติทุกด้าน ✓</span>'}
              </div>
              ${r.note ? `<p class="text-xs text-slate-600">${esc(r.note)}</p>` : ''}
            </div>
            <div class="tm-row-actions">
              <button type="button" data-edit-pet-sx="${esc(r.id)}" class="tm-row-action-btn" aria-label="แก้ไขอาการ ${esc(fmtDate(r.date))}">${iconSvg('edit-square', { size: 15 })}<span>แก้ไข</span></button>
              <button type="button" data-del-pet-sx="${esc(r.id)}" class="tm-row-action-btn is-del" aria-label="ลบอาการ ${esc(fmtDate(r.date))}">${iconSvg('trash', { size: 15 })}<span>ลบ</span></button>
            </div>
          </div>
        </div>
      </div>`;
  }).join('');
  bindSwipeRows(box);
}
