import { createRecordRepository } from './repositories/recordRepository.js';
import { firestoreRecordStore } from './repositories/firestoreRecordStore.js';
import { state, on, emit, getAuthEpoch, isAuthEpochCurrent, registerAccountResetHook } from './state.js';
import { $, addDays, esc, isValidCalendarDate, localDateStr, numField, round1, toast, openModal, toNum, confirmDialog } from './util.js';
import { iconSvg } from './icons.js';
import { animateNumberTicker, bindChartInspector, buildWeekStripRange, centerStripPill, renderScanProgressStatus } from './ui.js';
import { buildMealDonutParts } from './donutChart.js';
import { readNutritionLabel, explainGeminiError, runImageBatch, formatImageProgress } from './nutrition.js';
import { openFoodSearch, detectBarcode, barcodeOff } from './foodsearch.js';
import { openHiwpintoSync } from './hiwpinto.js';
import { autoMigrateMealRenameConflicts, getMeals, getTargets, openMealOrganizerModal } from './profile.js';
import { guessFoodCategory, parseBulkFoodText } from './foodParser.js';
import { DEFAULT_PRESETS, MEAL_ORDER, MEAL_ICONS, BUILTIN_FAV_KEY, HIDDEN_BUILTINS_KEY, builtinFavorites, categoryNames, getPresets, gramsInUnit, hiddenBuiltins, label } from './foodConstants.js';
import {
  buildCustomFoodDeleteImpact,
  buildFoodAdvice,
  calculateRiceAdjustment,
  buildMealCaloriePieData,
  canWeigh,
  defaultFoodInputMode,
  findSimilarFoods,
  foodLogName,
  foodLogPortion,
  foodLogQuantity,
  foodQuantityFromInput,
  fmtAmount,
  getMealPiePalette,
  hasFoodLibraryDefinitionChanged,
  inferFoodInputMode,
  resolveRecordMealName,
  riceProfileFromName,
  unitNutritionFor
} from './foodCalculations.js';
import { validateFoodLog } from './foodValidation.js';
import { addCustomFood, addFoodRecord, deleteCustomFood, deleteFoodRecord, getFoodRecordsInRange, updateCustomFood, updateFoodRecord, watchFoodRecords } from './foodService.js';
import { guardPreviewWrite, isPreviewMode } from './preview.js';
import { openFoodEditor, resolveDuplicateFoodDialog } from './foodEditor.js';
import { openFoodHistorySearch } from './foodHistory.js';
import { getFrequentFoods, readQuickDefaults, saveQuickDefaults, suggestDefaultMealId } from './quickCapture.js';
import {
  assignDeterministicImportIds,
  createSubmitLock,
  isSessionTransitionError,
  SessionTransitionError,
  planSafeImportWrites
} from './batch.js';
import { reportRuntimeError } from './runtimeErrorMonitor.js';
import { describeSyncError } from './sync.js';
import {
  buildFoodCalendarMonth,
  createFoodDayGuard,
  createFoodHistoryController,
  formatFoodCalendarJumpLabel
} from './foodHistoryState.js';
export { guessFoodCategory };
export { openFoodEditor, openFoodHistorySearch };
export { getPresets } from './foodConstants.js';
export { buildFoodCalendarMonth, formatFoodCalendarJumpLabel };

const recordRepository = createRecordRepository(firestoreRecordStore);
async function mutateFoodChunks(uid, operations, epoch) {
  for (let start = 0; start < operations.length; start += 450) {
    if (!isAuthEpochCurrent(epoch, uid)) throw new SessionTransitionError();
    await recordRepository.mutateMany(uid, operations.slice(start, start + 450));
  }
}

let root, items = [], base = null;   // base = ค่าต่อ 1 หน่วยของเมนูที่เลือกจากคลัง
let lastCustomFoodsSnapshot = new Map();
let lastTrackedUid = null;
let stripScrollMode = 'center';
let frequentFoodsList = [];
let manualMealTouched = false;
let lastScanDrafts = [];
const barcodeLookupCache = new Map();
const selectedFoodIds = new Set();
const collapsedMeals = new Set();
const foodSubmitLock = createSubmitLock();
const foodDayGuard = createFoodDayGuard();
let foodHistoryChangeListeners = new Set();

const foodHistoryController = createFoodHistoryController({
  fetchRange: (uid, from, to) => getFoodRecordsInRange(uid, from, to),
  getSession: () => ({ uid: state.uid, epoch: getAuthEpoch() }),
  isSessionCurrent: (epoch, uid) => isAuthEpochCurrent(epoch, uid),
  onChange: (info = {}) => {
    if (root?.isConnected && info.source !== 'day-snapshot') renderDay();
    foodHistoryChangeListeners.forEach(fn => { try { fn(); } catch { /* ignore listener errors */ } });
  },
  onError: err => {
    reportRuntimeError(err, { category: 'firebase', source: 'food_history' });
    foodHistoryChangeListeners.forEach(fn => { try { fn(); } catch { /* ignore listener errors */ } });
  }
});

const getFoodHistoryDateSummary = () => foodHistoryController.getSummaryMap();
const getFoodHistoryRecords = () => foodHistoryController.getRecords();
const num = v => (typeof v === 'number' ? v : 0);
const defaultQtyFor = preset => {
  if (!preset) return 1;
  const initialMode = defaultFoodInputMode(preset);
  return preset.defaultQuantity ?? (canWeigh(preset) && initialMode === 'grams' ? preset.gramsPerUnit : 1);
};

function invalidateFoodHistoryCache(date = '') {
  foodHistoryController.invalidate({ date });
}

function formatFoodMonthLabel(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return '';
  const [yy, mm] = dateStr.split('-').map(Number);
  try {
    return new Date(yy, mm - 1, 1).toLocaleDateString('th-TH', { month: 'short', year: 'numeric' });
  } catch {
    return `${mm}/${yy}`;
  }
}

async function ensureFoodHistoryLoaded(focusDate = localDateStr(), { force = false, from = '', to = '' } = {}) {
  const uid = state.uid;
  if (!uid) return { status: 'skipped', rows: [] };
  const today = localDateStr();
  const baseFrom = addDays(today, -90);
  const baseTo = addDays(today, 21);
  const wantFrom = /^\d{4}-\d{2}-\d{2}$/.test(from)
    ? from
    : (focusDate < baseFrom ? addDays(focusDate, -14) : baseFrom);
  const wantTo = /^\d{4}-\d{2}-\d{2}$/.test(to)
    ? to
    : (focusDate > baseTo ? addDays(focusDate, 14) : baseTo);
  return foodHistoryController.ensureRange(wantFrom, wantTo, { force });
}

export function resetFoodState() {
  items = [];
  base = null;
  lastCustomFoodsSnapshot.clear();
  lastTrackedUid = null;
  frequentFoodsList = [];
  manualMealTouched = false;
  foodDayGuard.reset();
  foodHistoryController.reset();
  foodHistoryChangeListeners.clear();
  lastScanDrafts = [];
  barcodeLookupCache.clear();
  selectedFoodIds.clear();
  collapsedMeals.clear();
  foodSubmitLock.clear();
  if (root?.isConnected) {
    ['#f-name', '#f-qty', '#f-edible', '#f-gross'].forEach(sel => {
      const input = $(sel, root);
      if (input) input.value = '';
    });
    const date = $('#f-date', root);
    if (date) date.value = localDateStr();
    manualMealTouched = false;
    fillMealSelect({ preferAutoDefault: true });
    closeFoodCombobox();
    renderDay();
  }
}

registerAccountResetHook(resetFoodState);

export function mountFood(el) {
  if (lastTrackedUid !== state.uid) collapsedMeals.clear();
  root = el;
  root.innerHTML = `
  <div class="md:col-span-2 space-y-4">
    <section class="space-y-3">
      <div class="hx-day-card">
        <div class="hx-cal-header">
          <div class="min-w-0 flex-1">
            <h2 class="hx-day-title">บันทึกอาหารรายวัน</h2>
            <p id="f-date-subtitle" class="hx-day-subtitle"></p>
          </div>
          <div class="hx-cal-nav">
            <input type="date" id="f-date" class="sr-only" tabindex="-1" aria-hidden="true">
            <span id="f-month-label" class="hidden" aria-hidden="true"></span>
            <button type="button" id="f-wk-now" class="hx-cal-today hidden" aria-label="กลับไปวันนี้">วันนี้</button>
            <button type="button" id="f-open-cal" class="hx-cal-btn" aria-label="ดูปฏิทินอาหารรายเดือน">${iconSvg('planner', { size: 14 })}<span>ปฏิทิน</span></button>
            <button type="button" id="f-day-add-btn" class="hx-cal-add bg-brand-fill text-white font-semibold hover:bg-brand-fill-hover">${iconSvg('plus', { size: 14 })}<span>เพิ่มอาหาร</span></button>
          </div>
        </div>
        <div class="hx-cal-strip-row">
          <button type="button" id="f-wk-prev" class="hx-cal-arrow hx-cal-strip-arrow" aria-label="ย้อนกลับ 7 วัน">${iconSvg('chevron-left', { size: 16 })}</button>
          <div id="f-week-strip" class="tm-week-strip hx-cal-strip tabular-nums" role="group" aria-label="ปฏิทินประวัติอาหารแบบเลื่อนซ้ายขวา"></div>
          <button type="button" id="f-wk-next" class="hx-cal-arrow hx-cal-strip-arrow" aria-label="ถัดไป 7 วัน">${iconSvg('chevron-right', { size: 16 })}</button>
        </div>
      </div>

      <section id="f-summary-hero" class="hx-hero" aria-label="สรุปโภชนาการประจำวัน">
        <div class="hx-hero-grid">
          <div class="hx-hero-copy">
            <span id="f-daylabel" class="hx-hero-sub font-semibold">แคลอรี่รวมวันนี้</span>
            <div id="f-total" class="hx-hero-kcal tabular-nums"><span>กำลังโหลด...</span></div>
            <p id="f-remain" class="hx-hero-left tabular-nums"></p>
            <p id="f-burn" class="hidden text-xs text-slate-500 mt-1 tabular-nums"></p>
            <button type="button" id="f-jump-list" class="hidden chip bg-sky-soft text-brand-dark font-semibold min-h-[44px] mt-1.5 self-start md:hidden">${iconSvg('list', { size: 14 })}<span>ดูรายการวันนี้</span></button>
          </div>
          <div id="f-meals-pie-ring" class="hx-hero-ring"></div>
          <div id="f-macro-strip" class="hx-macros"></div>
        </div>
        <div id="f-meals-legend" class="hx-hero-legend hidden"></div>
        <div id="f-pie-wrap" class="mt-4 pt-3.5 border-t border-[var(--hx-line)]">
          <div id="f-advice" class="p-3 sm:p-3.5 rounded-xl text-xs leading-relaxed" aria-label="คำแนะนำโภชนาการ"></div>
        </div>
      </section>
    </section>

    <section id="f-log-panel" aria-label="บันทึกมื้ออาหารและรายการของวัน">
      <div class="tm-food-log-grid">
        <div class="card space-y-4 min-w-0">
          <div class="flex flex-wrap justify-between items-center gap-2">
            <h2 class="text-lg font-bold text-slate-800 inline-flex items-center gap-2">${iconSvg('circle-plus', { size: 19, className: 'text-brand' })}<span>บันทึกมื้ออาหาร</span></h2>
            <details id="f-tools-menu" class="relative">
              <summary class="chip bg-slate-50 border border-slate-200 text-slate-700 min-h-[44px] px-3.5 whitespace-nowrap list-none cursor-pointer">${iconSvg('ellipsis', { size: 15 })} เครื่องมือเพิ่มเติม</summary>
              <div class="tm-tools-menu absolute right-0 top-full z-20 mt-2 flex min-w-56 flex-col gap-1.5 rounded-2xl border border-slate-200 bg-white p-2 shadow-lg">
                <button id="f-bulk-log" type="button" class="chip tm-tool-button justify-start min-h-[44px]">${iconSvg('zap', { size: 15 })} เพิ่มหลายเมนู</button>
                <button id="f-online" type="button" class="chip tm-tool-button justify-start min-h-[44px]">${iconSvg('globe', { size: 15 })} ค้นหาโภชนาการ</button>
                <button id="f-hiwpinto-sync" type="button" class="chip tm-tool-button justify-start min-h-[44px]">${iconSvg('cloud-download', { size: 15 })} Sync Hiwpinto</button>
                <button id="f-library" type="button" class="chip tm-tool-button justify-start min-h-[44px]">${iconSvg('book', { size: 15 })} คลังอาหาร</button>
                <button id="f-meal-organizer" type="button" class="chip tm-tool-button justify-start min-h-[44px]">${iconSvg('swap', { size: 15 })} ย้าย / จัดระเบียบมื้อ</button>
              </div>
            </details>
          </div>

          <div class="space-y-3 min-w-0">
            <div id="f-fav-wrap" class="hidden space-y-1.5 min-w-0">
              <span class="block text-xs font-semibold text-slate-600">รายการโปรด</span>
              <div id="f-fav-strip" class="tm-fav-strip" aria-label="เลือกรายการโปรดอย่างรวดเร็ว"></div>
            </div>
            <div id="f-recent-wrap" class="hidden space-y-1.5 min-w-0">
              <span class="block text-xs font-semibold text-slate-600">เมนูที่ใช้บ่อย / ล่าสุด</span>
              <div id="f-recent-strip" class="tm-fav-strip" aria-label="เลือกเมนูที่ใช้บ่อยอย่างรวดเร็ว"></div>
            </div>

            <div class="min-w-0">
              <label class="lbl" for="f-name">ชื่อเมนู (เลือกจากรายการแนะนำหรือคลังอาหาร)</label>
              <div class="tm-combobox">
                <input id="f-name" class="input min-h-[44px]" placeholder="เช่น อกไก่ต้ม, ข้าวสวย" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="f-name-listbox" autocomplete="off">
                <div id="f-name-listbox" role="listbox" class="tm-combobox-list hidden" aria-label="เมนูอาหารแนะนำ"></div>
              </div>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="lbl" for="f-meal">มื้อ</label>
              <select id="f-meal" class="input min-h-[44px]"></select>
            </div>
            <div id="f-qty-wrap">
              <label id="f-qty-label" class="lbl" for="f-qty">จำนวน (หน่วย)</label>
              <input id="f-qty" type="number" step="0.01" min="0" value="1" inputmode="decimal" class="input min-h-[44px]">
            </div>
          </div>

          <div id="f-gross-wrap" class="hidden grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label class="lbl" for="f-gross">น้ำหนักที่ชั่งรวม (g)</label><input id="f-gross" type="number" min="0" step="1" inputmode="decimal" class="input min-h-[44px]" placeholder="เช่น 180"></div>
            <div><label class="lbl" for="f-edible">สัดส่วนที่กินได้ (%)</label><input id="f-edible" type="number" min="1" max="100" step="1" inputmode="decimal" class="input min-h-[44px]"></div>
            <p id="f-edible-note" class="sm:col-span-2 text-xs text-slate-500"></p>
          </div>

          <p id="f-preview" class="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-xs text-slate-600 tabular-nums" aria-live="polite"></p>

          <div class="space-y-1.5">
            <div class="grid grid-cols-2 gap-2">
              <label class="btn btn-soft min-h-[44px] justify-center cursor-pointer text-xs">
                <input type="file" id="f-scan-barcode" accept="image/*" multiple class="hidden">
                ${iconSvg('scan', { size: 16 })}<span>อ่านบาร์โค้ด</span>
              </label>
              <label class="btn btn-soft min-h-[44px] justify-center cursor-pointer text-xs">
                <input type="file" id="f-scan-label" accept="image/*" multiple class="hidden">
                ${iconSvg('file-heart', { size: 16 })}<span>อ่านฉลาก</span>
              </label>
            </div>
            <div id="f-scan-status" class="hidden" aria-live="polite"></div>
          </div>

          <div class="pt-1">
            <button id="f-save" type="button" class="btn btn-primary w-full min-h-[44px] justify-center">${iconSvg('check', { size: 15 })} บันทึก</button>
          </div>
        </div>

        <div id="f-list-card" class="card space-y-3 min-w-0">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="font-bold text-slate-800 inline-flex items-center gap-2">${iconSvg('list', { size: 17, className: 'text-brand' })}<span>รายการอาหารของวัน</span></h3>
            <button id="f-hist-search" type="button" class="btn btn-ghost min-h-[44px] px-3.5 py-2 text-xs">${iconSvg('search', { size: 14 })} ประวัติอาหาร</button>
          </div>
          <div id="f-bulk-bar" class="hidden rounded-xl bg-slate-50 border border-slate-200 p-2.5 flex flex-wrap items-center gap-2 text-xs">
            <label class="inline-flex items-center gap-2 min-h-[44px] px-1 cursor-pointer font-medium text-slate-700"><input id="f-sel-all" type="checkbox" class="w-4 h-4 accent-brand"> เลือกทั้งหมด</label>
            <span class="text-slate-600 tabular-nums">เลือกแล้ว <b id="f-sel-count">0</b></span>
            <button id="f-sel-clear" type="button" class="btn btn-ghost min-h-[40px] px-2.5 py-1 text-xs" disabled>ล้างที่เลือก</button>
            <div class="flex flex-wrap items-center gap-1.5 ml-auto">
              <select id="f-bulk-meal" class="input !w-auto min-h-[44px] !px-2.5 text-xs" aria-label="มื้อปลายทาง"></select>
              <button id="f-bulk-move" type="button" class="btn btn-secondary !min-h-[34px] !px-2.5 !py-1 !text-xs !font-normal !gap-1" disabled>${iconSvg('swap', { size: 13 })} ย้ายไปมื้อนี้</button>
              <button id="f-bulk-del" type="button" class="btn btn-danger-soft !min-h-[34px] !px-2.5 !py-1 !text-xs !font-normal !gap-1" disabled>${iconSvg('trash', { size: 13 })} ลบที่เลือก</button>
            </div>
          </div>
          <div id="f-drag-targets" class="tm-drag-drop-bar hidden" aria-label="วางเพื่อย้ายไปมื้ออื่น"></div>
          <div id="f-unmatched-meal-alert" class="hidden rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
            <span id="f-unmatched-meal-text" class="leading-relaxed"></span>
            <button id="f-unmatched-meal-btn" type="button" class="btn btn-soft min-h-[44px] px-3 py-1.5 text-xs font-semibold shrink-0">${iconSvg('swap', { size: 14 })} ย้ายไปมื้อปัจจุบัน</button>
          </div>
          <p id="f-swipe-hint" class="tm-swipe-hint hidden">แตะ ⋯ หรือปัดซ้ายเพื่อแก้ไข/ลบ · ปัดขวาเพื่อบันทึกโปรด · ลากที่ไอคอน ⠿ เพื่อย้ายมื้อ</p>
          <div id="f-body" class="space-y-3"></div>
        </div>
      </div>
    </section>
  </div>`;

  $('#f-date', root).value = localDateStr();
  manualMealTouched = false;
  fillMealSelect({ preferAutoDefault: true });
  stripScrollMode = 'center';
  $('#f-date', root).addEventListener('change', () => {
    stripScrollMode = 'smooth';
    watchDay();
  });
  $('#f-meal', root)?.addEventListener('change', () => {
    manualMealTouched = true;
  });
  setupFoodCombobox();
  const shiftFoodDate = days => {
    const dateEl = $('#f-date', root);
    if (!dateEl) return;
    const baseDate = isValidCalendarDate(dateEl.value) ? dateEl.value : localDateStr();
    dateEl.value = addDays(baseDate, days);
    stripScrollMode = 'smooth';
    watchDay();
  };
  $('#f-wk-prev', root)?.addEventListener('click', () => shiftFoodDate(-7));
  $('#f-wk-next', root)?.addEventListener('click', () => shiftFoodDate(7));
  $('#f-wk-now', root)?.addEventListener('click', () => {
    const dateEl = $('#f-date', root);
    const t = localDateStr();
    stripScrollMode = 'smooth';
    if (dateEl && dateEl.value !== t) {
      dateEl.value = t;
      watchDay();
    } else {
      renderDay();
    }
  });
  $('#f-open-cal', root)?.addEventListener('click', () => {
    openFoodCalendarModal($('#f-date', root)?.value || localDateStr());
  });
  $('#f-day-add-btn', root)?.addEventListener('click', () => {
    const target = $('#f-log-panel', root);
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('#f-name', root)?.focus({ preventScroll: true });
  });
  $('#f-week-strip', root).addEventListener('click', e => {
    const b = e.target.closest('[data-strip-day]');
    if (!b) return;
    stripScrollMode = 'preserve';
    const target = b.dataset.stripDay;
    if (target && $('#f-date', root).value !== target) {
      $('#f-date', root).value = target;
      watchDay();
    }
  });
  $('#f-jump-list', root)?.addEventListener('click', () => {
    $('#f-list-card', root)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('#f-fav-strip', root).addEventListener('click', e => {
    const btn = e.target.closest('[data-fav-idx]');
    if (!btn) return;
    const favs = getPresets().filter(p => p.favorite).slice(0, 10);
    const picked = favs[Number(btn.dataset.favIdx)];
    if (picked) applyPreset(picked, true);
  });
  $('#f-recent-strip', root)?.addEventListener('click', e => {
    const btn = e.target.closest('[data-recent-idx]');
    if (!btn) return;
    const picked = frequentFoodsList[Number(btn.dataset.recentIdx)];
    if (picked) applyPreset(picked, true);
  });
  const qtyEl = $('#f-qty', root);
  qtyEl.addEventListener('input', updateFoodPreview);
  qtyEl.addEventListener('blur', () => {
    if (base?.edibleFraction && base?.gramsPerUnit > 0) return;
    if (!qtyEl.value.trim()) {
      qtyEl.value = defaultQtyFor(base);
      updateFoodPreview();
    }
  });
  const focusMealLogForm = mealName => {
    const mealSel = $('#f-meal', root);
    if (mealSel && mealName) {
      const opt = [...mealSel.options].find(o => o.value === mealName || o.textContent === mealName);
      if (opt) {
        mealSel.value = opt.value;
        manualMealTouched = true;
      }
    }
    const nameInput = $('#f-name', root);
    if (nameInput) {
      nameInput.focus();
      nameInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };
  $('#f-edible', root).addEventListener('input', updateEdibleEstimate);
  $('#f-gross', root).addEventListener('input', updateEdibleEstimate);
  $('#f-save', root).addEventListener('click', saveFood);
  window.addEventListener('trackme:ai-fallback', e => toast('โควตา/การเชื่อมต่อของ AI หลักใช้ไม่ได้ จึงสลับไปใช้ '+e.detail.provider));
  const toolsMenu = $('#f-tools-menu', root);
  if (toolsMenu) {
    toolsMenu.addEventListener('click', e => {
      if (e.target.closest('button')) toolsMenu.open = false;
    });
    document.addEventListener('click', e => {
      if (toolsMenu.open && !toolsMenu.contains(e.target)) toolsMenu.open = false;
    });
  }
  $('#f-bulk-log', root).addEventListener('click', () => openQuickBulkFoodLog());
  $('#f-online', root).addEventListener('click', () => openFoodSearchModal());
  $('#f-library', root).addEventListener('click', () => openLibrary(p => applyPreset(p)));
  $('#f-meal-organizer', root)?.addEventListener('click', () => { void openMealOrganizerModal(); });
  $('#f-unmatched-meal-btn', root)?.addEventListener('click', () => { void openMealOrganizerModal(); });
  $('#f-hist-search', root).addEventListener('click', openFoodHistorySearch);
  $('#f-hiwpinto-sync', root).addEventListener('click', () => openHiwpintoSync());
  $('#f-scan-barcode', root).addEventListener('change', e => onScanFiles(e, 'barcode'));
  $('#f-scan-label', root).addEventListener('change', e => onScanFiles(e, 'label'));
  $('#f-sel-all', root).addEventListener('change', e => {
    if (!foodDayGuard.canMutate()) { e.target.checked = false; return; }
    items.forEach(i => { if (e.target.checked) selectedFoodIds.add(i.id); else selectedFoodIds.delete(i.id); });
    renderDay();
  });
  $('#f-sel-clear', root)?.addEventListener('click', () => {
    selectedFoodIds.clear();
    renderDay();
  });
  $('#f-bulk-move', root).addEventListener('click', bulkMoveFoodMeal);
  $('#f-bulk-del', root)?.addEventListener('click', bulkDeleteFoodLogs);
  $('#f-body', root).addEventListener('change', e => {
    if (!foodDayGuard.canMutate()) return;
    const mealChk = e.target.closest('[data-meal-sel]');
    if (mealChk) {
      const mealName = mealChk.dataset.mealSel;
      const activeMeals = getMeals();
      items.filter(i => (resolveRecordMealName(i, activeMeals) || 'ไม่ระบุมื้อ') === mealName).forEach(i => {
        if (mealChk.checked) selectedFoodIds.add(i.id);
        else selectedFoodIds.delete(i.id);
      });
      renderDay();
      return;
    }
    const chk = e.target.closest('[data-food-sel]');
    if (!chk) return;
    if (chk.checked) selectedFoodIds.add(chk.dataset.foodSel);
    else selectedFoodIds.delete(chk.dataset.foodSel);
    renderDay();
  });
  $('#f-body', root).addEventListener('click', async e => {
    if (e.target.closest('#f-day-retry')) {
      watchDay();
      return;
    }
    const toggleMeal = e.target.closest('[data-meal-toggle]');
    if (toggleMeal) {
      const mealName = toggleMeal.dataset.mealToggle;
      if (collapsedMeals.has(mealName)) collapsedMeals.delete(mealName);
      else collapsedMeals.add(mealName);
      renderDay();
      return;
    }
    const addMeal = e.target.closest('[data-add-meal]');
    if (addMeal) {
      collapsedMeals.delete(addMeal.dataset.addMeal);
      return focusMealLogForm(addMeal.dataset.addMeal);
    }
    if (!foodDayGuard.canMutate()) return;
    const favBtn = e.target.closest('[data-fav-log]');
    if (favBtn) return void toggleFoodRecordFavorite(favBtn.dataset.favLog);
    const edit = e.target.closest('[data-edit-log]');
    if (edit) return editFoodQuantity(edit.dataset.editLog);
    const b = e.target.closest('[data-del]');
    if (b) {
      const uid = state.uid;
      const epoch = getAuthEpoch();
      const targetDate = foodDayGuard.getActiveDate();
      const reqSeq = foodDayGuard.getSeq();
      if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
      const delId = b.dataset.del;
      const ok = await confirmDialog({
        title: 'ลบรายการอาหาร?',
        message: 'ต้องการลบรายการนี้ใช่หรือไม่?',
        confirmText: 'ลบรายการ',
        cancelText: 'ยกเลิก',
        danger: true
      });
      if (!ok || !isAuthEpochCurrent(epoch, uid) || foodDayGuard.getSeq() !== reqSeq || !foodDayGuard.canMutate()) return;
      await foodSubmitLock.run(`del-food:${delId}`, async () => {
        b.disabled = true;
        try {
          await deleteFoodRecord(uid, delId);
          if (!isAuthEpochCurrent(epoch, uid)) return;
          selectedFoodIds.delete(delId);
          invalidateFoodHistoryCache(targetDate);
          void ensureFoodHistoryLoaded(targetDate || localDateStr(), { force: true });
          renderDay();
        } catch (err) {
          if (isAuthEpochCurrent(epoch, uid)) toast('ลบไม่สำเร็จ: ' + err.message, 'err');
        } finally {
          if (b.isConnected) b.disabled = false;
        }
      });
    }
  });
  $('#f-body', root).addEventListener('keydown', e => {
    const toggleRow = e.target.closest('[data-meal-toggle][role="button"]');
    if (!toggleRow || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    const mealName = toggleRow.dataset.mealToggle;
    if (collapsedMeals.has(mealName)) collapsedMeals.delete(mealName);
    else collapsedMeals.add(mealName);
    renderDay();
  });
  setupFoodBodyGestures();
  lastTrackedUid = state.uid;
  lastCustomFoodsSnapshot = new Map((state.customFoods || []).map(f => [f.id, { ...f }]));
  on('customFoods', handleCustomFoodsUpdate);
  on('profile', fillMealSelect);
  refreshDatalist();
  syncFoodWeightForm();
  renderDay();
  if (state.uid && !isPreviewMode()) {
    void autoMigrateMealRenameConflicts(state.uid).then(res => {
      if (res?.migratedCount > 0) renderDay();
    });
  }
}

// ---------- Hiwpinto / clean-food rice adjustment ----------
const HIWPINTO_SAMPLES = [
  { name: 'น้ำตกปลาดอลลี่ใส่เห็ดชิเมจิ (แยกเครื่อง) (กล้อง) (ข้าวไรซ์)', calories: 230, protein: 20, carbs: 27, fat: 3 },
  { name: 'บะหมี่หยกกับไก่ย่างเทอริยากิ (แยกน้ำราด)', calories: 290, protein: 28, carbs: 36, fat: 4 },
  { name: 'ห่อหมกปลากรายทะเลรวมกับน้ำพริกหอมแดง (ไรซ์) (ข้าวไรซ์)', calories: 280, protein: 22, carbs: 28, fat: 9 }
];
function riceFromName(name) {
  const last = name.match(/\(([^()]*)\)\s*$/)?.[1] || '';
  const mentionsRice = /ข้าว|rice|ไรซ์|กล้อง/i.test(last);
  return { included: mentionsRice, profile: riceProfileFromName(last) };
}

function openHiwpintoCalculator(saved = null) {
  const meta = saved?.hiwpinto || {};
  const initialName = saved?.name || '';
  const detected = riceFromName(initialName);
  const shop = saved ? {
    calories: Number.isFinite(meta.shopCalories) ? meta.shopCalories : '',
    protein: Number.isFinite(meta.shopProtein) ? meta.shopProtein : '',
    carbs: Number.isFinite(meta.shopCarbs) ? meta.shopCarbs : '',
    fat: Number.isFinite(meta.shopFat) ? meta.shopFat : ''
  } : {};
  const missingOriginalNutrition = Boolean(saved) && ['shopCalories', 'shopProtein', 'shopCarbs', 'shopFat']
    .some(key => !Number.isFinite(meta[key]));
  const m = openModal(`
    <div class="flex justify-between items-center mb-3"><h3 class="font-bold text-lg">คำนวณเมนู Hiwpinto / อาหารคลีน</h3><button data-close type="button" class="tm-modal-close shrink-0" aria-label="ปิด">${iconSvg('close', { size: 18 })}</button></div>
    <p class="text-xs text-slate-600 mb-3">คำนวณข้าวที่ต้องเพิ่มจากคาร์บของร้านและโปรไฟล์ข้าวที่เลือก ค่าประมาณอาจรวมคาร์บจากซอส ผัก หรือการหมักด้วย</p>
    ${missingOriginalNutrition ? '<p class="text-sm text-amber-900 bg-amber-50 rounded-lg p-2 mb-3">รายการเก่านี้ไม่มีโภชนาการจากร้านแยกครบ กรุณาตรวจสอบและกรอกค่าต้นฉบับจากร้านก่อนบันทึก เพื่อป้องกันการคำนวณซ้ำ</p>' : ''}
    ${!saved ? `<label class="lbl" for="hp-sample">ลองเติมตัวอย่างที่ให้มา</label><select id="hp-sample" class="input mb-3"><option value="">กรอกข้อมูลเอง</option>${HIWPINTO_SAMPLES.map((x, i) => `<option value="${i}">${esc(x.name)}</option>`).join('')}</select>` : ''}
    <div class="space-y-3">
      <div><label class="lbl" for="hp-name">ชื่อเมนู *</label><input id="hp-name" class="input" value="${esc(initialName)}" placeholder="ระบุชื่อเมนูและตัวเลือกในวงเล็บ"></div>
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
        ${[['calories','kcal'],['protein','P (g)'],['carbs','C (g)'],['fat','F (g)']].map(([k,t])=>`<div><label class="lbl" for="hp-shop-${k}">${t} จากร้าน *</label><input id="hp-shop-${k}" type="number" min="0" step="0.1" class="input" value="${shop[k] ?? ''}"></div>`).join('')}
      </div>
      <label class="flex items-start gap-2 rounded-lg bg-slate-50 p-2 text-sm"><input id="hp-has-rice" type="checkbox" class="mt-1" ${saved ? (meta.includedRice ? 'checked' : '') : (detected.included ? 'checked' : '')}> ค่าจากร้านรวมข้าวอยู่แล้ว (ตรวจวงเล็บท้ายสุดของชื่อเมนู)</label>
      <div class="grid grid-cols-2 gap-3">
        <div><label class="lbl" for="hp-rice-type">ชนิดข้าว</label><select id="hp-rice-type" class="input"><option value="white">ข้าวขาว/ข้าวไรซ์</option><option value="brown">ข้าวไรซ์/ข้าวกล้อง (โปรไฟล์เดิม)</option><option value="riceberry">ข้าวไรซ์เบอร์รี่ (ค่าอ้างอิงชั่วคราว)</option></select></div>
        <div><label class="lbl" for="hp-rice-g">ข้าวที่ต้องการคำนวณ</label><select id="hp-rice-g" class="input"><option value="180" ${saved ? (meta.riceGrams === 180 || !meta.riceGrams ? 'selected' : '') : 'selected'}>180 กรัม (มาตรฐาน)</option><option value="140" ${saved && meta.riceGrams === 140 ? 'selected' : ''}>140 กรัม</option></select></div>
      </div>
      <div id="hp-side-wrap"><label class="lbl" for="hp-side-carb">คาร์บจากกับข้าวที่ทราบ (ไม่บังคับ, g)</label><input id="hp-side-carb" type="number" min="0" step="0.5" class="input" value="${meta.sideCarbs ?? ''}" placeholder="ถ้าระบุ ระบบจะหักจากคาร์บที่ใช้ประมาณข้าว"><p class="text-xs text-slate-500 mt-1">ถ้าไม่ระบุ จะใช้คาร์บรวมจากร้านประมาณน้ำหนักข้าว และผลอาจคลาดเคลื่อนเพราะคาร์บอาจมาจากซอส ผัก หรือการหมักด้วย</p></div>
      <div id="hp-result" class="rounded-xl bg-slate-50 p-3 text-sm" aria-live="polite"></div>
      <div class="flex justify-end gap-2"><button data-close type="button" class="btn btn-ghost">ยกเลิก</button><button id="hp-save" type="button" class="btn btn-primary" disabled>${iconSvg('save', { size: 15 })} ${saved ? 'บันทึก' : 'บันทึกเมนู'}</button></div>
    </div>`, { wide: true });

  const $m = s => $(s, m.el);
  if (saved) {
    $m('#hp-rice-type').value = ['white', 'brown', 'riceberry'].includes(meta.riceProfile) ? meta.riceProfile : detected.profile;
    $m('#hp-rice-g').value = String(meta.riceGrams || 180);
  }
  else $m('#hp-rice-type').value = detected.profile;

  const calculate = () => {
    const included = $m('#hp-has-rice').checked;
    $m('#hp-side-wrap').classList.toggle('hidden', !included);
    $m('#hp-rice-type').disabled = !included; $m('#hp-rice-g').disabled = !included;
    const read = k => toNum($m(`#hp-shop-${k}`).value);
    const shopC = read('carbs'), shopCal = read('calories'), sideC = toNum($m('#hp-side-carb').value);
    const p = read('protein'), f = read('fat');
    const result = $m('#hp-result'); const save = $m('#hp-save');
    const bad = message => { result.innerHTML = `<p class="text-amber-900">⚠️ ${esc(message)}</p>`; save.disabled = true; return null; };
    if (!$m('#hp-name').value.trim() || [shopCal,p,shopC,f].some(v => v === null || v < 0)) return bad('กรอกชื่อเมนูและค่า kcal / P / C / F จากร้านให้ครบ โดยค่าต้องไม่ติดลบ');
    const kcalFromMacros = 4*p + 4*shopC + 9*f;
    const kcalGap = Math.abs(kcalFromMacros-shopCal);
    const kcalWarn = kcalGap > Math.max(30, shopCal*0.1)
      ? `⚠️ kcal จากร้าน ${round1(shopCal)} ไม่ค่อยสัมพันธ์กับ P/C/F (คำนวณได้ ${round1(kcalFromMacros)} kcal ต่าง ${round1(kcalGap)} kcal)`
      : `✓ kcal สัมพันธ์กับ P/C/F โดยประมาณ (${round1(kcalFromMacros)} kcal จากสูตร 4/4/9)`;
    const targetG = Number($m('#hp-rice-g').value);
    const adjustment = calculateRiceAdjustment({
      shopNutrition: { calories: shopCal, protein: p, carbs: shopC, fat: f },
      riceProfile: $m('#hp-rice-type').value,
      targetRiceGrams: targetG,
      sideCarbs: sideC,
      includedRice: included
    });
    if (!adjustment.valid) return bad(adjustment.error);
    const out = adjustment.nutrition;
    if (!included) {
      result.innerHTML = `<p class="font-semibold">โภชนาการจากร้าน: ${Math.round(out.calories)} kcal · P ${round1(out.protein)} · C ${round1(out.carbs)} · F ${round1(out.fat)}</p><p class="text-amber-800 mt-1">ไม่ได้ระบุว่าค่าร้านรวมข้าว จึงเก็บค่าร้านตามเดิมและไม่เพิ่มข้าว</p><p class="mt-1">${esc(kcalWarn)}</p>`;
      save.disabled = false;
      return { ...out, estimatedRiceGrams: null, additionalRiceGrams: 0, kcalWarn };
    }
    const outCal = Math.round(out.calories), outP=round1(out.protein), outC=round1(out.carbs), outF=round1(out.fat);
    const outMacroCal = 4*outP+4*outC+9*outF;
    const outGap = Math.abs(outMacroCal-outCal);
    const outWarn = outGap > Math.max(30,outCal*0.1) ? `ผลหลังปรับข้าว: kcal กับ P/C/F ยังต่างกัน ${round1(outGap)} kcal โปรดตรวจค่าจากร้าน` : `ผล kcal สัมพันธ์กับ P/C/F โดยประมาณ (${round1(outMacroCal)} kcal จากสูตร 4/4/9)`;
    const riceEstimate = adjustment.estimatedRiceGrams === null
      ? 'ไม่สามารถประมาณน้ำหนักข้าวจากคาร์บได้'
      : `ประมาณว่ามีข้าวเดิม ${round1(adjustment.estimatedRiceGrams)} g และเพิ่มอีก ${round1(adjustment.additionalRiceGrams)} g เพื่อให้ได้เป้าหมาย ${targetG} g`;
    const carbBasis = sideC === null
      ? `ใช้คาร์บรวมจากร้าน ${round1(shopC)} g`
      : `หักคาร์บกับข้าว ${round1(sideC)} g ตามที่ระบุ`;
    result.innerHTML = `<p class="font-semibold">ผลสำหรับข้าวเป้าหมาย ${targetG} g: ${outCal} kcal · P ${outP} g · C ${outC} g · F ${outF} g</p><p class="text-xs text-slate-600 mt-1">${esc(riceEstimate)} (${esc(carbBasis)})</p><p class="text-xs text-amber-800 mt-1">ค่าน้ำหนักเป็นการประมาณเท่านั้น คาร์บจากร้านอาจรวมซอส ผัก หรือส่วนผสมอื่น ไม่ได้ยืนยันว่าคาร์บทั้งหมดมาจากข้าว</p>${adjustment.warning ? `<p class="text-xs text-amber-800 mt-1">${esc(adjustment.warning)}</p>` : ''}<p class="text-xs mt-1">ค่าร้าน: ${esc(kcalWarn)}</p><p class="text-xs ${outGap > Math.max(30,outCal*0.1) ? 'text-amber-800' : 'text-green-800'}">${esc(outWarn)}</p>`;
    save.disabled = false;
    return { ...out, estimatedRiceGrams: adjustment.estimatedRiceGrams, additionalRiceGrams: adjustment.additionalRiceGrams, kcalWarn };
  };
  m.el.addEventListener('input', e => { if (e.target.id.startsWith('hp-')) calculate(); });
  m.el.addEventListener('change', e => { if (e.target.id.startsWith('hp-')) calculate(); });
  $m('#hp-name').addEventListener('change', () => {
    const tail = $m('#hp-name').value.match(/\(([^()]*)\)\s*$/);
    if (!tail) return;
    const detectedTail = riceFromName($m('#hp-name').value);
    $m('#hp-has-rice').checked = detectedTail.included;
    $m('#hp-rice-type').value = detectedTail.profile;
    calculate();
  });
  const sample = $m('#hp-sample');
  if (sample) sample.addEventListener('change', () => {
    if (!sample.value) return;
    const x = HIWPINTO_SAMPLES[Number(sample.value)]; if (!x) return;
    $m('#hp-name').value = x.name;
    ['calories','protein','carbs','fat'].forEach(k => { $m(`#hp-shop-${k}`).value = x[k]; });
    const detectedNow = riceFromName(x.name);
    $m('#hp-has-rice').checked = detectedNow.included; $m('#hp-rice-type').value = detectedNow.profile;
    calculate();
  });
  $m('#hp-save').addEventListener('click', async () => {
    if (guardPreviewWrite('การบันทึกเมนู Hiwpinto')) return;
    if (!m.isSessionCurrent()) { m.close(); return; }
    const values = calculate(); if (!values) return;
    const includedRice = $m('#hp-has-rice').checked;
    const name = $m('#hp-name').value.trim();
    const riceGrams = Number($m('#hp-rice-g').value);
    const suffix = includedRice ? ` · ข้าว ${riceGrams} g` : '';
    const rec = buildHiwpintoCustomFoodPayload({
      name,
      unit: `1 กล่อง${suffix}`,
      calories: Math.round(values.calories),
      protein: round1(values.protein),
      carbs: round1(values.carbs),
      fat: round1(values.fat),
      favorite: saved?.favorite === true,
      hiwpinto: { shopCalories: toNum($m('#hp-shop-calories').value), shopProtein: toNum($m('#hp-shop-protein').value), shopCarbs: toNum($m('#hp-shop-carbs').value), shopFat: toNum($m('#hp-shop-fat').value), sideCarbs: includedRice ? toNum($m('#hp-side-carb').value) : null, includedRice, riceProfile: $m('#hp-rice-type').value, riceGrams, kcalWarn: values.kcalWarn }
    });
    const saveBtn = $m('#hp-save');
    await foodSubmitLock.run(saved?.id ? `hp-save:${saved.id}` : 'hp-save:new', async () => {
      if (saveBtn) saveBtn.disabled = true;
      try {
        if (saved?.id) {
          await updateCustomFood(m.uid, saved.id, { ...rec, updatedAt: new Date() });
          if (!m.isSessionCurrent()) return;
          toast('ปรับปรุงเมนูไว้ใช้ซ้ำแล้ว');
        } else {
          await addCustomFood(m.uid, { ...rec, createdAt: new Date() });
          if (!m.isSessionCurrent()) return;
          toast('บันทึกเมนู Hiwpinto ไว้ใช้ซ้ำแล้ว');
        }
        m.close();
      } catch (e) {
        if (isAuthEpochCurrent(m.epoch, m.uid)) toast('บันทึกไม่สำเร็จ: ' + e.message, 'err');
      } finally {
        if (saveBtn?.isConnected && m.isSessionCurrent()) saveBtn.disabled = false;
      }
    });
  });
  calculate();
}

export function buildHiwpintoCustomFoodPayload({
  name,
  unit = '1 กล่อง',
  calories,
  protein = 0,
  carbs = 0,
  fat = 0,
  favorite = false,
  hiwpinto = {},
  now = null
}) {
  return {
    name,
    brand: 'Hiwpinto box',
    unit,
    gramsPerUnit: null,
    calories,
    protein,
    carbs,
    fat,
    favorite: Boolean(favorite),
    hiwpinto,
    ...(now ? { createdAt: now } : {})
  };
}

export function watchDay() {
  if (!state.uid || !root) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  const dateEl = $('#f-date', root);
  const rawDate = dateEl?.value || '';
  const date = isValidCalendarDate(rawDate) ? rawDate : localDateStr();
  if (dateEl && dateEl.value !== date) dateEl.value = date;

  const ticket = foodDayGuard.begin({ uid, epoch, date });
  if (ticket.changedTarget) {
    // Clear stale rows immediately so previous day's records never flash or get mutated under the new date
    items = [];
    selectedFoodIds.clear();
  }
  renderDay();
  void ensureFoodHistoryLoaded(date);

  const unsub = watchFoodRecords(
    uid,
    date,
    list => {
      if (!isAuthEpochCurrent(epoch, uid)) return;
      if (!ticket.isCurrent(epoch, uid)) return;
      if (!ticket.resolveSnapshot()) return;
      items = Array.isArray(list) ? list : [];
      foodHistoryController.applyDaySnapshot(date, items, { uid, epoch });
      renderDay();
    },
    err => {
      if (!isAuthEpochCurrent(epoch, uid)) return;
      if (!ticket.isCurrent(epoch, uid)) return;
      const { detail } = describeSyncError(err);
      if (!ticket.resolveError(detail)) return;
      items = [];
      selectedFoodIds.clear();
      renderDay();
    }
  );
  ticket.setUnsub(unsub);
}

export function openFoodCalendarModal(initialDate = ($('#f-date', root)?.value || localDateStr())) {
  const safeInit = isValidCalendarDate(initialDate) ? initialDate : localDateStr();
  const [iy, im] = safeInit.split('-').map(Number);
  let viewYear = iy;
  let viewMonth = im - 1;
  let previewDate = safeInit;
  const today = localDateStr();

  const m = openModal(`
    <div class="space-y-3.5">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <h3 class="text-base font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('planner', { size: 18, className: 'text-brand' })}<span>ปฏิทินอาหารรายเดือน</span></h3>
          <p class="text-xs text-slate-500 mt-0.5">เลือกวันที่เพื่อดูแคลอรี่และรายการอาหารย้อนหลังหรือล่วงหน้า</p>
        </div>
        <button type="button" data-food-mcal-close class="tm-modal-close shrink-0" aria-label="ปิดปฏิทิน">${iconSvg('close', { size: 18 })}</button>
      </div>
      <div id="f-mcal-stats" class="flex flex-wrap items-center gap-1.5 text-xs tabular-nums"></div>
      <div class="hx-cal-header">
        <h4 id="f-mcal-title" class="font-bold text-slate-800 text-sm sm:text-base"></h4>
        <div class="hx-cal-nav">
          <button type="button" id="f-mcal-today" class="hx-cal-today">วันนี้</button>
          <button type="button" id="f-mcal-prev" class="hx-cal-arrow" aria-label="เดือนก่อนหน้า">${iconSvg('chevron-left', { size: 15 })}</button>
          <button type="button" id="f-mcal-next" class="hx-cal-arrow" aria-label="เดือนถัดไป">${iconSvg('chevron-right', { size: 15 })}</button>
        </div>
      </div>
      <div class="grid grid-cols-7 gap-1 text-center text-xs text-slate-500 font-medium">${['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'].map(d => `<div>${d}</div>`).join('')}</div>
      <div id="f-mcal-grid" class="grid grid-cols-7 gap-1 tabular-nums" role="grid" aria-label="ปฏิทินอาหารรายเดือน"></div>
      <div class="hx-cal-legend">
        <span class="hx-cal-legend-item"><span class="hx-cal-dot is-task" aria-hidden="true"></span>มีบันทึกอาหาร</span>
        <span class="hx-cal-legend-item"><span class="inline-block w-3 h-3 rounded border border-[#287DBF]" aria-hidden="true"></span>วันนี้</span>
        <span class="hx-cal-legend-item"><span class="inline-block w-3 h-3 rounded bg-[#287DBF]" aria-hidden="true"></span>วันที่เลือก</span>
      </div>
      <div id="f-mcal-status" class="hidden text-xs rounded-xl border px-3 py-2"></div>
      <div id="f-mcal-preview" class="rounded-2xl border border-slate-200 bg-slate-50/90 p-3 space-y-2"></div>
    </div>`, { size: 'md' });

  let closed = false;
  let monthError = '';
  let monthLoading = false;
  let monthReqSeq = 0;

  const loadMonthCoverage = async (force = false) => {
    const uid = state.uid;
    const epoch = getAuthEpoch();
    if (!uid) {
      monthReqSeq += 1;
      monthLoading = false;
      monthError = '';
      renderModalMonth();
      return;
    }
    const reqId = ++monthReqSeq;
    const info = buildFoodCalendarMonth(viewYear, viewMonth, getFoodHistoryDateSummary(), today);
    monthLoading = true;
    monthError = '';
    renderModalMonth();
    const res = await ensureFoodHistoryLoaded(info.from, { force, from: info.from, to: info.to });
    if (closed || reqId !== monthReqSeq || res?.status === 'stale-session' || !isAuthEpochCurrent(epoch, uid)) return;
    monthLoading = false;
    if (res?.status === 'error') {
      monthError = describeSyncError(res.error).detail;
    }
    renderModalMonth();
  };

  const renderModalMonth = () => {
    if (closed || !m.el?.isConnected) return;
    const summaryMap = getFoodHistoryDateSummary();
    const data = buildFoodCalendarMonth(viewYear, viewMonth, summaryMap, today);
    const titleEl = $('#f-mcal-title', m.el);
    if (titleEl) titleEl.textContent = data.monthTitle;
    const todayBtn = $('#f-mcal-today', m.el);
    if (todayBtn) {
      const now = new Date();
      const onCurrentMonthAndDay = data.year === now.getFullYear() && data.month === now.getMonth() && previewDate === today;
      todayBtn.classList.toggle('hidden', onCurrentMonthAndDay);
    }
    const statsEl = $('#f-mcal-stats', m.el);
    if (statsEl) {
      statsEl.innerHTML = [
        `<span class="hx-mcal-stat is-task">บันทึกแล้ว <b>${data.loggedDays}</b> วัน</span>`,
        `<span class="hx-mcal-stat is-done">เฉลี่ย <b>${data.avgCalories.toLocaleString()}</b> kcal/วัน</span>`,
        `<span class="hx-mcal-stat is-reminder">รวม <b>${data.totalItems}</b> รายการ</span>`
      ].join('');
    }
    const statusEl = $('#f-mcal-status', m.el);
    if (statusEl) {
      if (monthError) {
        statusEl.className = 'text-xs rounded-xl border border-rose-200 bg-rose-50 text-rose-800 px-3 py-2 flex flex-wrap items-center justify-between gap-2';
        statusEl.innerHTML = `<span>${esc(monthError)}</span><button type="button" id="f-mcal-retry" class="btn btn-soft btn-sm min-h-[36px]">ลองใหม่</button>`;
      } else if (monthLoading) {
        statusEl.className = 'text-xs rounded-xl border border-sky-200 bg-sky-50 text-sky-900 px-3 py-2';
        statusEl.setAttribute('role', 'status');
        statusEl.textContent = 'กำลังโหลดข้อมูลอาหารของเดือนนี้…';
      } else {
        statusEl.className = 'hidden';
        statusEl.textContent = '';
      }
    }
    const gridEl = $('#f-mcal-grid', m.el);
    if (gridEl) {
      const blanks = '<div></div>'.repeat(data.firstWeekday);
      const cells = data.days.map(day => {
        const isSel = day.date === previewDate;
        const cls = ['hx-mcal-day', day.isToday ? 'is-today' : '', isSel ? 'is-selected' : '', day.hasData ? 'is-has-data' : ''].filter(Boolean).join(' ');
        const [yy, mm, dd] = day.date.split('-').map(Number);
        const ariaDate = new Date(yy, mm - 1, dd).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' });
        const desc = day.hasData ? ` (${day.count} รายการ, ${day.calories.toLocaleString()} kcal)` : ' (ไม่มีบันทึก)';
        return `<button type="button" class="${cls}" data-food-mcal-day="${day.date}" aria-pressed="${isSel ? 'true' : 'false'}" aria-label="${esc(ariaDate + desc)}">
          <span class="hx-mcal-num">${day.dayNum}</span>
          ${day.hasData ? `<span class="hx-cal-dots" aria-hidden="true"><span class="hx-cal-dot is-task"></span></span>` : '<span class="hx-cal-dots" aria-hidden="true"></span>'}
        </button>`;
      }).join('');
      gridEl.innerHTML = blanks + cells;
    }

    const previewEl = $('#f-mcal-preview', m.el);
    if (previewEl) {
      const [py, pm, pd] = previewDate.split('-').map(Number);
      const pDateObj = new Date(py, pm - 1, pd);
      const dtLabel = previewDate === today
        ? `วันนี้ · ${pDateObj.toLocaleDateString('th-TH', { day: 'numeric', month: 'long' })}`
        : pDateObj.toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
      const dayRows = getFoodHistoryRecords().filter(r => r.date === previewDate);
      const daySum = summaryMap.get(previewDate);
      const totalKcal = daySum ? Math.round(num(daySum.calories)) : Math.round(dayRows.reduce((s, r) => s + num(r.calories), 0));
      const count = daySum ? Number(daySum.count || 0) : dayRows.length;
      const listHtml = dayRows.length
        ? `<ul class="space-y-1.5 max-h-40 overflow-y-auto">${dayRows.slice(0, 12).map(row => `
            <li class="flex items-center justify-between gap-2 text-xs rounded-xl bg-white border border-slate-200/90 px-2.5 py-2">
              <span class="min-w-0 flex-1 truncate font-medium text-slate-800">${esc(foodLogName(row.name))}</span>
              <span class="text-slate-600 shrink-0 tabular-nums font-semibold">${Math.round(num(row.calories))} kcal</span>
            </li>`).join('')}${dayRows.length > 12 ? `<li class="text-[11px] text-slate-500 text-center">และอีก ${dayRows.length - 12} รายการ</li>` : ''}</ul>`
        : count > 0
          ? `<p class="text-xs text-slate-600">มี ${count} รายการ รวม ${totalKcal.toLocaleString()} kcal — กดปุ่มด้านขวาเพื่อเปิดดูรายละเอียด</p>`
          : `<p class="text-xs text-slate-500">${monthLoading ? 'กำลังตรวจสอบข้อมูลวันนี้…' : 'ยังไม่มีบันทึกอาหารในวันที่เลือก'}</p>`;
      previewEl.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="min-w-0">
            <p class="text-xs font-bold text-slate-800">${esc(dtLabel)}</p>
            <p class="text-[11px] text-slate-500 tabular-nums">${count > 0 ? `${count} รายการ · ${totalKcal.toLocaleString()} kcal` : 'ว่าง'}</p>
          </div>
          <button type="button" data-food-mcal-jump="${esc(previewDate)}" class="btn btn-primary btn-sm min-h-[44px]">${iconSvg('arrow-right', { size: 14 })}<span>${esc(formatFoodCalendarJumpLabel(previewDate, today))}</span></button>
        </div>
        ${listHtml}`;
    }
  };

  const onHistoryChange = () => renderModalMonth();
  foodHistoryChangeListeners.add(onHistoryChange);
  const origClose = m.close.bind(m);
  m.close = () => {
    closed = true;
    monthReqSeq += 1;
    foodHistoryChangeListeners.delete(onHistoryChange);
    origClose();
  };

  renderModalMonth();
  void loadMonthCoverage(false);

  m.el.addEventListener('click', e => {
    if (e.target.closest('[data-food-mcal-close]')) {
      m.close();
      return;
    }
    if (e.target.closest('#f-mcal-retry')) {
      void loadMonthCoverage(true);
      return;
    }
    if (e.target.closest('#f-mcal-prev')) {
      const d = new Date(viewYear, viewMonth - 1, 1);
      viewYear = d.getFullYear();
      viewMonth = d.getMonth();
      void loadMonthCoverage(false);
      return;
    }
    if (e.target.closest('#f-mcal-next')) {
      const d = new Date(viewYear, viewMonth + 1, 1);
      viewYear = d.getFullYear();
      viewMonth = d.getMonth();
      void loadMonthCoverage(false);
      return;
    }
    if (e.target.closest('#f-mcal-today')) {
      const nowObj = new Date();
      viewYear = nowObj.getFullYear();
      viewMonth = nowObj.getMonth();
      previewDate = localDateStr(nowObj);
      void loadMonthCoverage(false);
      return;
    }
    const dayBtn = e.target.closest('[data-food-mcal-day]');
    if (dayBtn) {
      previewDate = dayBtn.dataset.foodMcalDay;
      renderModalMonth();
      return;
    }
    const jumpBtn = e.target.closest('[data-food-mcal-jump]');
    if (jumpBtn) {
      const target = jumpBtn.dataset.foodMcalJump;
      m.close();
      if (target && isValidCalendarDate(target) && root?.isConnected) {
        const dateEl = $('#f-date', root);
        stripScrollMode = 'smooth';
        if (dateEl && dateEl.value !== target) {
          dateEl.value = target;
          watchDay();
        } else {
          renderDay();
        }
      }
    }
  });
}

export function resetFoodToToday() {
  if (!root) return;
  const dateEl = $('#f-date', root);
  const qtyEl = $('#f-qty', root);
  if (qtyEl && !qtyEl.value.trim()) {
    qtyEl.value = defaultQtyFor(base);
    updateFoodPreview();
  }
  if (!manualMealTouched) {
    fillMealSelect({ preferAutoDefault: true });
  }
  const today = localDateStr();
  stripScrollMode = 'center';
  if (dateEl && dateEl.value !== today) {
    dateEl.value = today;
    watchDay();
  } else {
    renderDay();
  }
}

function fillMealSelect({ preferAutoDefault = false } = {}) {
  if (!root) return;
  const meals = getMeals();
  const opts = meals.map(m => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('');
  const autoMealId = suggestDefaultMealId(meals, readQuickDefaults(state.uid));
  ['f-meal', 'f-bulk-meal'].forEach(id => {
    const sel = $('#' + id, root);
    if (!sel) return;
    const keep = sel.value;
    sel.innerHTML = opts;
    if (!preferAutoDefault && [...sel.options].some(o => o.value === keep)) {
      sel.value = keep;
    } else if (id === 'f-meal' && autoMealId && [...sel.options].some(o => o.value === autoMealId)) {
      sel.value = autoMealId;
    } else if ([...sel.options].some(o => o.value === keep)) {
      sel.value = keep;
    }
  });
}
let comboMatches = [];
let comboActiveIdx = -1;

function closeFoodCombobox() {
  if (!root) return;
  const list = $('#f-name-listbox', root);
  const inp = $('#f-name', root);
  if (list) list.classList.add('hidden');
  if (inp) inp.setAttribute('aria-expanded', 'false');
  comboActiveIdx = -1;
}

function renderFoodCombobox(queryText) {
  if (!root) return;
  const list = $('#f-name-listbox', root);
  const inp = $('#f-name', root);
  if (!list || !inp) return;
  const q = String(queryText || '').trim().toLowerCase();
  const presets = getPresets();
  comboMatches = (q
    ? presets.filter(p => label(p).toLowerCase().includes(q) || String(p.name || '').toLowerCase().includes(q))
    : presets.slice(0, 18)
  ).slice(0, 24);
  if (!comboMatches.length) {
    closeFoodCombobox();
    return;
  }
  comboActiveIdx = -1;
  list.innerHTML = comboMatches.map((p, idx) => `
    <button type="button" role="option" aria-selected="false" data-combo-idx="${idx}" class="tm-combobox-option">
      <span class="truncate">${p.favorite ? '★ ' : ''}${esc(label(p))}</span>
      <span class="tm-combobox-meta tabular-nums">${Math.round(p.calories || 0)} kcal · P${p.protein ?? '-'}</span>
    </button>`).join('');
  list.classList.remove('hidden');
  inp.setAttribute('aria-expanded', 'true');
}

function setupFoodCombobox() {
  const inp = $('#f-name', root);
  const list = $('#f-name-listbox', root);
  if (!inp || !list) return;

  const updateHighlight = () => {
    const opts = [...list.querySelectorAll('[data-combo-idx]')];
    opts.forEach((btn, idx) => {
      const on = idx === comboActiveIdx;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-selected', String(on));
      if (on) btn.scrollIntoView({ block: 'nearest' });
    });
  };

  inp.addEventListener('focus', () => renderFoodCombobox(inp.value));
  inp.addEventListener('input', e => {
    pickByLabel(e.target.value);
    renderFoodCombobox(e.target.value);
  });
  inp.addEventListener('keydown', e => {
    if (list.classList.contains('hidden')) {
      if (e.key === 'ArrowDown') { renderFoodCombobox(inp.value); }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      comboActiveIdx = (comboActiveIdx + 1) % comboMatches.length;
      updateHighlight();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      comboActiveIdx = (comboActiveIdx - 1 + comboMatches.length) % comboMatches.length;
      updateHighlight();
    } else if (e.key === 'Enter' && comboActiveIdx >= 0 && comboMatches[comboActiveIdx]) {
      e.preventDefault();
      applyPreset(comboMatches[comboActiveIdx], true);
      closeFoodCombobox();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeFoodCombobox();
    }
  });
  list.addEventListener('mousedown', e => e.preventDefault());
  list.addEventListener('click', e => {
    const opt = e.target.closest('[data-combo-idx]');
    if (!opt) return;
    const item = comboMatches[Number(opt.dataset.comboIdx)];
    if (item) applyPreset(item, true);
    closeFoodCombobox();
  });
  inp.addEventListener('blur', () => {
    setTimeout(() => {
      if (!root?.contains(document.activeElement)) return closeFoodCombobox();
      if (document.activeElement !== inp && !list.contains(document.activeElement)) closeFoodCombobox();
    }, 120);
  });
}

function handleCustomFoodsUpdate() {
  refreshDatalist();
  const current = state.customFoods || [];
  if (lastTrackedUid !== state.uid || (!lastCustomFoodsSnapshot.size && current.length)) {
    lastTrackedUid = state.uid;
    lastCustomFoodsSnapshot = new Map(current.map(f => [f.id, { ...f }]));
    return;
  }

  const changedPairs = [];
  for (const updated of current) {
    const prev = lastCustomFoodsSnapshot.get(updated.id);
    if (prev && hasFoodLibraryDefinitionChanged(prev, updated)) {
      changedPairs.push({ prev, updated: { ...updated, custom: true } });
    }
  }
  lastCustomFoodsSnapshot = new Map(current.map(f => [f.id, { ...f }]));
  renderDay();

  if (!changedPairs.length) return;

  // 1) อัปเดตเมนูที่เลือกค้างไว้ในฟอร์มบันทึกอาหาร (คงปริมาณ/น้ำหนักที่กรอกไว้)
  if (base?.id) {
    const activeMatch = changedPairs.find(pair => pair.updated.id === base.id);
    if (activeMatch) {
      applyPreset(activeMatch.updated, true, true);
    }
  }

  // 2) WP3.3: ไม่แก้ข้อมูลย้อนหลังของ Food Logs เดิมโดยอัตโนมัติเมื่อแก้ไขเมนูในคลัง
  // เพื่อป้องกันข้อมูลประวัติการกินเปลี่ยนโดยไม่ได้ตั้งใจ
}

function renderFavoriteStrip() {
  if (!root) return;
  const wrap = $('#f-fav-wrap', root);
  const strip = $('#f-fav-strip', root);
  if (!wrap || !strip) return;
  const favs = getPresets().filter(p => p.favorite).slice(0, 10);
  wrap.classList.toggle('hidden', !favs.length);
  if (!favs.length) {
    strip.innerHTML = '';
  } else {
    strip.innerHTML = favs.map((p, idx) => `
      <button type="button" data-fav-idx="${idx}" class="tm-fav-chip" title="${esc(label(p))}">
        <span class="text-amber-500 shrink-0" aria-hidden="true">${iconSvg('star', { size: 13 })}</span>
        <span class="tm-fav-chip-label">${esc(p.name)}</span>
      </button>`).join('');
  }
  renderRecentFoodStrip(new Set(favs.map(p => String(p.name || '').trim().toLocaleLowerCase('th'))));
}

function renderRecentFoodStrip(favNames = null) {
  if (!root) return;
  const wrap = $('#f-recent-wrap', root);
  const strip = $('#f-recent-strip', root);
  if (!wrap || !strip) return;
  const favPresets = getPresets().filter(p => p.favorite);
  const excludedIds = new Set(favPresets.map(p => p.id).filter(Boolean));
  const excludedNames = favNames || new Set(favPresets.map(p => String(p.name || '').trim().toLocaleLowerCase('th')));
  const pool = getFrequentFoods({
    historyFood: getFoodHistoryRecords(),
    todayFood: items.length ? items : state.todayFood,
    customFoods: state.customFoods,
    presets: getPresets(),
    excludeFavorites: true,
    excludedIds,
    excludedNames
  }, 6);
  frequentFoodsList = pool;
  wrap.classList.toggle('hidden', !frequentFoodsList.length);
  if (!frequentFoodsList.length) {
    strip.innerHTML = '';
    return;
  }
  strip.innerHTML = frequentFoodsList.map((p, idx) => `
    <button type="button" data-recent-idx="${idx}" class="tm-fav-chip tabular-nums" title="${esc(label(p))}${p.usageCount ? ` · ใช้ ${p.usageCount} ครั้ง` : ''}">
      <span class="text-brand shrink-0" aria-hidden="true">${iconSvg('clock', { size: 13 })}</span>
      <span class="tm-fav-chip-label">${esc(p.name)}</span>
      ${p.usageCount ? `<span class="text-[11px] font-semibold text-brand-dark shrink-0">×${p.usageCount}</span>` : `<span class="text-[11px] font-semibold text-slate-500 shrink-0">${Math.round(p.calories || 0)}</span>`}
    </button>`).join('');
}

export function prefillFoodPreset(preset) {
  if (!root || !preset) return;
  applyPreset(preset, true);
  $('#f-qty', root)?.focus({ preventScroll: true });
}

function refreshDatalist() {
  if (!root) return;
  renderFavoriteStrip();
  const list = $('#f-name-listbox', root);
  if (list && !list.classList.contains('hidden')) {
    renderFoodCombobox($('#f-name', root)?.value || '');
  }
}
function pickByLabel(v) {
  const p = getPresets().find(x => label(x) === v);
  if (p) applyPreset(p, false);
  else {
    base = null;
    const qtyEl = $('#f-qty', root);
    if (qtyEl && (!v.trim() || !qtyEl.value.trim())) qtyEl.value = 1;
    syncFoodWeightForm();
    updateFoodPreview();
  }
}

function applyPreset(p, setName = true, preserveEnteredAmount = false) {
  base = p;
  if (setName) $('#f-name', root).value = label(p);
  if (!preserveEnteredAmount || !$('#f-qty', root).value) {
    $('#f-qty', root).value = defaultQtyFor(p);
  }
  if (p.edibleFraction && p.gramsPerUnit > 0) {
    if (!preserveEnteredAmount || !$('#f-gross', root).value) {
      $('#f-gross', root).value = p.gramsPerUnit;
    }
    $('#f-edible', root).value = Math.round(p.edibleFraction * 100);
  }
  syncFoodWeightForm();
  updateFoodPreview();
}

function updateFoodPreview() {
  if (!root) return;
  const previewEl = $('#f-preview', root);
  if (!previewEl) return;
  if (!base || base.calories == null) {
    const typed = $('#f-name', root)?.value?.trim();
    previewEl.textContent = typed
      ? 'ยังไม่พบเมนูนี้ในคลัง — เลือกจากรายการแนะนำ, รายการโปรด, ค้นหาโภชนาการ หรือเพิ่มในคลังอาหาร'
      : 'เลือกเมนูจากช่องด้านบน รายการโปรด หรือคลังอาหาร เพื่อคำนวณแคลอรี่และสารอาหาร';
    return;
  }
  const rawQty = numField(root, 'f-qty');
  const qty = formQty() || 0;
  const calories = (Number(base.calories) || 0) * qty;
  const protein = (Number(base.protein) || 0) * qty;
  const carbs = (Number(base.carbs) || 0) * qty;
  const fat = (Number(base.fat) || 0) * qty;
  const sugar = base.sugar != null ? Number(base.sugar) * qty : null;
  const sodium = base.sodium != null ? Number(base.sodium) * qty : null;
  const perGram = base.unit === 'g' && base.gramsPerUnit === 1;
  const inferred = inferFoodInputMode(rawQty, base);
  const amountText = perGram ? `${fmtAmount(qty)} g`
    : base.gramsPerUnit > 0
      ? (inferred === 'grams' ? `${fmtAmount(qty * base.gramsPerUnit)} g` : `${fmtAmount(qty)} หน่วย ≈ ${fmtAmount(qty * base.gramsPerUnit)} g`)
    : base.unit && base.unit !== 'หน่วย' && !/^\d/.test(base.unit) ? `${fmtAmount(qty)} ${base.unit}`
    : `${fmtAmount(qty)} หน่วย`;
  previewEl.textContent = `${Math.round(calories)} kcal · P ${round1(protein)} · C ${round1(carbs)} · F ${round1(fat)}`
    + `${sugar !== null ? ` · น้ำตาล ${round1(sugar)}` : ''}${sodium !== null ? ` · Na ${Math.round(sodium)} mg` : ''} · ${amountText}`;
}

function clearFoodForm() {
  if (!root) return;
  ['f-name', 'f-gross', 'f-edible'].forEach(id => { const el = $('#' + id, root); if (el) el.value = ''; });
  setFoodScanStatus('', '');
  $('#f-qty', root).value = 1;
  base = null;
  manualMealTouched = false;
  syncFoodWeightForm();
  updateFoodPreview();
}

const formQty = () => foodQuantityFromInput(numField(root, 'f-qty'), base);

function syncFoodWeightForm() {
  if (!root) return;
  const grossMode = Boolean(base?.edibleFraction && base?.gramsPerUnit > 0);
  const gramMode = base?.unit === 'g' && base?.gramsPerUnit === 1;
  const weighable = canWeigh(base);
  const defaultGrams = gramMode || (weighable && defaultFoodInputMode(base) === 'grams');
  $('#f-qty-wrap', root).classList.toggle('hidden', grossMode);
  $('#f-qty-label', root).textContent = defaultGrams
    ? 'น้ำหนักที่กิน (กรัม)'
    : weighable
      ? `จำนวน (${base.unit} หรือกรัม)`
      : base?.unit ? `จำนวน (${base.unit})` : 'จำนวน (หน่วย)';
  $('#f-qty', root).step = defaultGrams ? '1' : '0.01';
  $('#f-gross-wrap', root).classList.toggle('hidden', !grossMode);
  if (grossMode) updateEdibleEstimate();
  else updateFoodPreview();
}

function updateEdibleEstimate() {
  if (!root || !base?.edibleFraction) return;
  const gross = toNum($('#f-gross', root).value) || 0;
  const percent = toNum($('#f-edible', root).value) || 0;
  const approx = Math.round(gross * percent / 100);
  const source = base.edibleFractionSource || 'สัดส่วนนี้เป็นค่าประมาณ ปรับได้ตามอาหารที่ชั่ง';
  $('#f-edible-note', root).textContent = `${source} · คาดว่าส่วนที่กินได้ประมาณ ${approx} g`;
}

export function buildFoodLogPayload({
  date,
  mealId = null,
  meal = '',
  name,
  base,
  quantity,
  grossMode = false,
  weighedGrams = null,
  ediblePercent = null,
  now = new Date()
}) {
  const cal = Number(base?.calories) || 0;
  const m = v => (v == null ? 0 : round1(Number(v) * quantity));
  const unitNutrition = {
    calories: cal,
    protein: Number(base?.protein) || 0,
    carbs: Number(base?.carbs) || 0,
    fat: Number(base?.fat) || 0,
    ...(base?.sugar != null && { sugar: base.sugar }),
    ...(base?.sodium != null && { sodium: base.sodium })
  };
  const rec = {
    date,
    mealId,
    meal,
    name: foodLogName(name),
    quantity,
    unitNutrition,
    calories: Math.round(unitNutrition.calories * quantity),
    protein: m(unitNutrition.protein),
    carbs: m(unitNutrition.carbs),
    fat: m(unitNutrition.fat),
    createdAt: now
  };
  if (!grossMode && base) {
    rec.portionUnit = base.unit || 'หน่วย';
    if (Number.isFinite(base.gramsPerUnit)) rec.gramsPerUnit = base.gramsPerUnit;
  }
  if (base?.custom && base?.id) {
    rec.customFoodId = base.id;
  }
  if (unitNutrition.sugar != null) rec.sugar = round1(unitNutrition.sugar * quantity);
  if (unitNutrition.sodium != null) rec.sodium = Math.round(unitNutrition.sodium * quantity);
  if (grossMode) {
    rec.weighedGrams = weighedGrams;
    rec.edibleFraction = ediblePercent / 100;
    rec.edibleGrams = weighedGrams * rec.edibleFraction;
    rec.edibleUnitGrams = base.gramsPerUnit;
    if (base.edibleFractionSource) rec.edibleFractionSource = base.edibleFractionSource;
  }
  return rec;
}

async function saveFood() {
  if (guardPreviewWrite('การบันทึกอาหาร')) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
  const name = $('#f-name', root).value.trim();
  if (!base || base.calories == null) {
    return toast('กรุณาเลือกเมนูจากรายการแนะนำ รายการโปรด ค้นหาโภชนาการ หรือคลังอาหารก่อนบันทึก', 'err');
  }
  const cal = Number(base.calories);
  const date = $('#f-date', root).value;
  const grossMode = Boolean(base?.edibleFraction && base?.gramsPerUnit > 0);
  const weighedGrams = grossMode ? numField(root, 'f-gross') : null;
  const ediblePercent = grossMode ? numField(root, 'f-edible') : null;
  const qty = grossMode ? weighedGrams * (ediblePercent / 100) / base.gramsPerUnit : formQty();
  const validationError = validateFoodLog({ name, calories: cal, grossMode, weighedGrams, ediblePercent, quantity: qty, date });
  if (validationError) return toast(validationError, 'err');
  const rec = buildFoodLogPayload({
    date,
    mealId: $('#f-meal', root).value,
    meal: $('#f-meal', root).selectedOptions[0]?.textContent || '',
    name,
    base,
    quantity: qty,
    grossMode,
    weighedGrams,
    ediblePercent
  });
  const saveBtn = $('#f-save', root);
  await foodSubmitLock.run('save-food', async () => {
    if (saveBtn) saveBtn.disabled = true;
    try {
      await addFoodRecord(uid, rec);
      if (!isAuthEpochCurrent(epoch, uid)) return;
      if (rec.mealId) saveQuickDefaults(uid, { foodMealId: rec.mealId });
      invalidateFoodHistoryCache(date);
      void ensureFoodHistoryLoaded(date, { force: true });
      clearFoodForm();
    } catch (e) {
      if (isAuthEpochCurrent(epoch, uid)) toast('บันทึกไม่สำเร็จ: ' + e.message, 'err');
    } finally {
      if (saveBtn?.isConnected) saveBtn.disabled = false;
    }
  });
}

const normFoodKey = v => foodLogName(String(v || '').trim()).toLocaleLowerCase('th').replace(/\s+/g, ' ');

function findMatchingLibraryFood(item) {
  if (!item) return null;
  const customList = state.customFoods || [];
  if (item.customFoodId) {
    const byId = customList.find(f => f.id === item.customFoodId);
    if (byId) return { kind: 'custom', item: byId };
  }
  const key = normFoodKey(item.name);
  const customByName = customList.find(f => normFoodKey(f.name) === key);
  if (customByName) return { kind: 'custom', item: customByName };
  const builtin = DEFAULT_PRESETS.find(f => normFoodKey(f.name) === key);
  if (builtin) return { kind: 'builtin', item: builtin };
  return null;
}

function isFoodRecordFavorite(item) {
  const match = findMatchingLibraryFood(item);
  if (!match) return false;
  if (match.kind === 'custom') return match.item.favorite === true;
  return builtinFavorites().has(match.item.id);
}

async function toggleFoodRecordFavorite(id) {
  if (!foodDayGuard.canMutate()) return;
  const item = items.find(row => row.id === id);
  if (!item) return;
  const match = findMatchingLibraryFood(item);
  if (match?.kind === 'custom') {
    if (guardPreviewWrite('การบันทึกรายการโปรด')) return;
    const uid = state.uid;
    const epoch = getAuthEpoch();
    if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
    const nextFav = !match.item.favorite;
    try {
      await updateCustomFood(uid, match.item.id, { favorite: nextFav });
      if (!isAuthEpochCurrent(epoch, uid)) return;
      toast(nextFav ? `บันทึก “${foodLogName(item.name)}” เป็นรายการโปรดแล้ว` : `นำ “${foodLogName(item.name)}” ออกจากรายการโปรดแล้ว`);
      renderDay();
    } catch (err) {
      if (isAuthEpochCurrent(epoch, uid)) toast('อัปเดตรายการโปรดไม่สำเร็จ: ' + err.message, 'err');
    }
    return;
  }
  if (match?.kind === 'builtin') {
    const favorites = builtinFavorites();
    const nextFav = !favorites.has(match.item.id);
    if (nextFav) favorites.add(match.item.id);
    else favorites.delete(match.item.id);
    localStorage.setItem(BUILTIN_FAV_KEY, JSON.stringify([...favorites]));
    refreshDatalist();
    emit('customFoods');
    toast(nextFav ? `บันทึก “${foodLogName(item.name)}” เป็นรายการโปรดแล้ว` : `นำ “${foodLogName(item.name)}” ออกจากรายการโปรดแล้ว`);
    renderDay();
    return;
  }
  if (guardPreviewWrite('การบันทึกรายการโปรด')) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
  const qty = foodLogQuantity(item);
  const u = unitNutritionFor(item, qty);
  try {
    const saved = await addCustomFood(uid, {
      name: foodLogName(item.name),
      brand: '',
      unit: item.portionUnit || 'หน่วย',
      gramsPerUnit: Number.isFinite(item.gramsPerUnit) ? item.gramsPerUnit : null,
      defaultQuantity: 1,
      category: guessFoodCategory(item.name),
      calories: Math.round(u.calories || 0),
      protein: round1(u.protein || 0),
      carbs: round1(u.carbs || 0),
      fat: round1(u.fat || 0),
      sugar: u.sugar ?? null,
      sodium: u.sodium ?? null,
      favorite: true,
      createdAt: new Date()
    });
    if (!isAuthEpochCurrent(epoch, uid)) return;
    let linkFailed = false;
    if (saved?.id && !item.customFoodId) {
      try {
        await updateFoodRecord(uid, item.id, { customFoodId: saved.id, updatedAt: new Date() });
      } catch (linkErr) {
        linkFailed = true;
        reportRuntimeError(linkErr, { category: 'firebase', source: 'sync' });
      }
    }
    if (!isAuthEpochCurrent(epoch, uid)) return;
    if (linkFailed) {
      toast(`บันทึก “${foodLogName(item.name)}” เข้าคลังแล้ว แต่เชื่อมกับรายการวันนี้ไม่สำเร็จ`, 'err');
    } else {
      toast(`บันทึก “${foodLogName(item.name)}” เข้าคลังและรายการโปรดแล้ว`);
    }
    renderDay();
  } catch (err) {
    if (isAuthEpochCurrent(epoch, uid)) toast('บันทึกรายการโปรดไม่สำเร็จ: ' + err.message, 'err');
  }
}

async function moveFoodItemToMeal(id, targetMealName) {
  if (guardPreviewWrite('การย้ายมื้ออาหาร')) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
  const item = items.find(row => row.id === id);
  const resolved = item ? (resolveRecordMealName(item, getMeals()) || 'ไม่ระบุมื้อ') : '';
  if (!item || !targetMealName || resolved === targetMealName) return;
  const mealObj = getMeals().find(m => m.name === targetMealName);
  const mealId = mealObj?.id || item.mealId || targetMealName;
  const patch = {
    mealId,
    meal: targetMealName,
    ...(Object.hasOwn(item, 'meal_type') && { meal_type: targetMealName }),
    updatedAt: new Date()
  };
  await foodSubmitLock.run(`move-food:${id}`, async () => {
    try {
      await updateFoodRecord(uid, id, patch);
      if (isAuthEpochCurrent(epoch, uid)) toast(`ย้าย “${foodLogName(item.name)}” ไป${targetMealName}แล้ว`);
    } catch (err) {
      if (isAuthEpochCurrent(epoch, uid)) toast('ย้ายมื้อไม่สำเร็จ: ' + err.message, 'err');
    }
  });
}

function setupFoodBodyGestures() {
  const body = $('#f-body', root);
  const dropBar = $('#f-drag-targets', root);
  if (!body) return;

  let draggingId = null;
  let pointerDrag = null;
  let swipe = null;

  const setDropBarOpen = open => {
    if (!dropBar) return;
    dropBar.classList.toggle('hidden', !open);
    dropBar.querySelectorAll('.tm-drag-over').forEach(el => el.classList.remove('tm-drag-over'));
    body.querySelectorAll('.tm-drag-over').forEach(el => el.classList.remove('tm-drag-over'));
  };

  const closeAllSwipes = (exceptRow = null) => {
    body.querySelectorAll('.tm-swipe-row').forEach(row => {
      if (row === exceptRow) return;
      row.classList.remove('is-open-left', 'is-swiping');
      row.removeAttribute('data-swipe-dir');
      row.style.setProperty('--swipe-x', '0px');
      row.querySelector('[data-swipe-reveal]')?.setAttribute('aria-expanded', 'false');
    });
  };

  const setSwipeX = (row, dx) => {
    row.style.setProperty('--swipe-x', `${dx}px`);
    if (dx < -4) row.setAttribute('data-swipe-dir', 'left');
    else if (dx > 4) row.setAttribute('data-swipe-dir', 'right');
    else row.removeAttribute('data-swipe-dir');
  };

  body.addEventListener('click', e => {
    const revealBtn = e.target.closest('[data-swipe-reveal]');
    if (!revealBtn) return;
    e.preventDefault();
    e.stopPropagation();
    const row = revealBtn.closest('.tm-swipe-row');
    if (!row) return;
    if (row.classList.contains('is-open-left')) {
      row.classList.remove('is-open-left', 'is-swiping');
      setSwipeX(row, 0);
      revealBtn.setAttribute('aria-expanded', 'false');
    } else {
      closeAllSwipes(row);
      row.classList.add('is-open-left');
      setSwipeX(row, -136);
      revealBtn.setAttribute('aria-expanded', 'true');
    }
  });

  // HTML5 Drag & Drop (เดสก์ท็อป) — ลากเฉพาะผ่านไอคอนจับลากเพื่อไม่ชนกับการปัดซ้าย-ขวา
  body.addEventListener('dragstart', e => {
    const handle = e.target.closest('[data-drag-handle]');
    const row = handle?.closest('.tm-swipe-row');
    if (!handle || !row || e.target.closest('.tm-swipe-actions, .tm-swipe-fav, [data-fav-log], [data-edit-log], [data-del], input, button, a')) {
      e.preventDefault();
      return;
    }
    draggingId = row.dataset.foodId;
    closeAllSwipes();
    row.classList.add('is-dragging');
    setDropBarOpen(true);
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', draggingId || '');
      e.dataTransfer.setDragImage?.(row, 24, 24);
    }
  });

  body.addEventListener('dragend', () => {
    draggingId = null;
    body.querySelectorAll('.is-dragging').forEach(el => el.classList.remove('is-dragging'));
    setDropBarOpen(false);
  });

  [body, dropBar].filter(Boolean).forEach(zone => {
    zone.addEventListener('dragover', e => {
      if (!draggingId) return;
      const target = e.target.closest('[data-meal-drop]');
      if (!target) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      zone.querySelectorAll('.tm-drag-over').forEach(el => { if (el !== target) el.classList.remove('tm-drag-over'); });
      target.classList.add('tm-drag-over');
    });
    zone.addEventListener('dragleave', e => {
      const target = e.target.closest('[data-meal-drop]');
      if (target && !target.contains(e.relatedTarget)) target.classList.remove('tm-drag-over');
    });
    zone.addEventListener('drop', e => {
      const target = e.target.closest('[data-meal-drop]');
      if (!target) return;
      e.preventDefault();
      const id = draggingId || e.dataTransfer?.getData('text/plain');
      const mealName = target.dataset.mealDrop;
      draggingId = null;
      body.querySelectorAll('.is-dragging').forEach(el => el.classList.remove('is-dragging'));
      setDropBarOpen(false);
      if (id && mealName) moveFoodItemToMeal(id, mealName);
    });
  });

  // Pointer Drag บนมือถือ/ทัชผ่านไอคอนจับลาก [data-drag-handle]
  body.addEventListener('pointerdown', e => {
    if (e.target.closest('.tm-swipe-actions, .tm-swipe-fav, [data-fav-log], [data-edit-log], [data-del]')) return;
    const handle = e.target.closest('[data-drag-handle]');
    if (handle) {
      if (e.pointerType === 'mouse') return; // เมาส์ใช้ HTML5 dragstart ได้ตรง ๆ
      const row = handle.closest('.tm-swipe-row');
      if (!row) return;
      e.preventDefault();
      closeAllSwipes();
      const item = items.find(x => x.id === row.dataset.foodId);
      const ghost = document.createElement('div');
      ghost.className = 'tm-drag-ghost';
      ghost.textContent = foodLogName(item?.name || 'ย้ายมื้อ');
      ghost.style.left = `${e.clientX}px`;
      ghost.style.top = `${e.clientY}px`;
      document.body.appendChild(ghost);
      row.classList.add('is-dragging');
      setDropBarOpen(true);
      pointerDrag = { id: row.dataset.foodId, row, ghost, pointerId: e.pointerId, targetMeal: null };
      handle.setPointerCapture?.(e.pointerId);
      return;
    }

    if (window.matchMedia?.('(min-width: 1024px)').matches) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target.closest('.tm-swipe-actions, input, button, a')) return;
    const row = e.target.closest('.tm-swipe-row');
    if (!row) {
      closeAllSwipes();
      return;
    }
    closeAllSwipes(row);
    const wasOpen = row.classList.contains('is-open-left');
    swipe = {
      row,
      id: row.dataset.foodId,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseX: wasOpen ? -136 : 0,
      dx: wasOpen ? -136 : 0,
      locked: false,
      aborted: false
    };
  });

  window.addEventListener('pointermove', e => {
    if (pointerDrag && e.pointerId === pointerDrag.pointerId) {
      pointerDrag.ghost.style.left = `${e.clientX}px`;
      pointerDrag.ghost.style.top = `${e.clientY}px`;
      const hit = document.elementsFromPoint(e.clientX, e.clientY).find(el => el.closest?.('[data-meal-drop]'))?.closest('[data-meal-drop]');
      document.querySelectorAll('#tab-food [data-meal-drop].tm-drag-over').forEach(el => { if (el !== hit) el.classList.remove('tm-drag-over'); });
      if (hit) hit.classList.add('tm-drag-over');
      pointerDrag.targetMeal = hit?.dataset.mealDrop || null;
      return;
    }
    if (!swipe || e.pointerId !== swipe.pointerId || swipe.aborted) return;
    const rawDx = e.clientX - swipe.startX;
    const rawDy = e.clientY - swipe.startY;
    if (!swipe.locked) {
      if (Math.abs(rawDy) > 12 && Math.abs(rawDy) > Math.abs(rawDx)) {
        swipe.aborted = true;
        return;
      }
      if (Math.abs(rawDx) > 10 && Math.abs(rawDx) > Math.abs(rawDy) * 1.15) {
        swipe.locked = true;
        swipe.row.classList.add('is-swiping');
      } else {
        return;
      }
    }
    const nextX = Math.max(-144, Math.min(116, swipe.baseX + rawDx));
    swipe.dx = nextX;
    setSwipeX(swipe.row, nextX);
  });

  const endPointer = e => {
    if (pointerDrag && e.pointerId === pointerDrag.pointerId) {
      const { id, row, ghost, targetMeal } = pointerDrag;
      ghost.remove();
      row.classList.remove('is-dragging');
      setDropBarOpen(false);
      pointerDrag = null;
      if (targetMeal) moveFoodItemToMeal(id, targetMeal);
      return;
    }
    if (!swipe || e.pointerId !== swipe.pointerId) return;
    const { row, id, dx, locked, baseX } = swipe;
    swipe = null;
    row.classList.remove('is-swiping');
    if (!locked) {
      if (baseX < 0) {
        row.classList.remove('is-open-left');
        setSwipeX(row, 0);
      }
      return;
    }
    if (dx <= -56) {
      row.classList.add('is-open-left');
      setSwipeX(row, -136);
    } else if (dx >= 68) {
      row.classList.remove('is-open-left');
      setSwipeX(row, 0);
      void toggleFoodRecordFavorite(id);
    } else {
      row.classList.remove('is-open-left');
      setSwipeX(row, 0);
    }
  };
  window.addEventListener('pointerup', endPointer);
  window.addEventListener('pointercancel', endPointer);
  document.addEventListener('click', e => {
    if (!body.contains(e.target)) closeAllSwipes();
  });
}

function editFoodQuantity(id) {
  if (!foodDayGuard.canMutate()) return;
  const item = items.find(row => row.id === id);
  if (!item) return;
  const isGross = Number.isFinite(item.weighedGrams) && Number.isFinite(item.edibleFraction) && item.edibleUnitGrams > 0;
  const isGrams = item.portionUnit === 'g' && item.gramsPerUnit === 1;
  const currentQuantity = foodLogQuantity(item);
  const inferredGrams = item.gramsPerUnit > 0 ? item.gramsPerUnit : (getPresets().find(p => p.name === foodLogName(item.name))?.gramsPerUnit || gramsInUnit(item.portionUnit));
  const unitG = !isGross && !isGrams && inferredGrams > 0 ? inferredGrams : 1;   // กรัมต่อหน่วย: ถ้ามี ให้แก้เป็นกรัมได้
  const mealList = getMeals();
  const currentMealName = resolveRecordMealName(item, mealList) || 'ไม่ระบุมื้อ';
  const currentMealObj = mealList.find(m => m.id === item.mealId || m.name === currentMealName);
  const mealOptions = currentMealObj
    ? mealList
    : [...mealList, { id: item.mealId || currentMealName, name: currentMealName }];
  const selectedMealVal = currentMealObj ? currentMealObj.id : (item.mealId || currentMealName);
  const m = openModal(`
    <div class="flex justify-between items-center mb-3"><h3 class="font-bold text-lg text-slate-800">แก้ไขรายการอาหาร</h3><button data-close type="button" class="tm-modal-close shrink-0" aria-label="ปิด">${iconSvg('close', { size: 18 })}</button></div>
    <p class="text-sm font-semibold text-slate-700 mb-3">${esc(foodLogName(item.name))}</p>
    <label class="lbl" for="fl-meal">มื้ออาหาร</label>
    <select id="fl-meal" class="input min-h-[44px] mb-3">${mealOptions.map(ml => `<option value="${esc(ml.id)}"${ml.id === selectedMealVal ? ' selected' : ''}>${esc(ml.name)}</option>`).join('')}</select>
    <label class="lbl" for="fl-amount">${isGross ? 'น้ำหนักที่ชั่งรวม (g)' : isGrams || unitG > 1 ? (unitG > 1 ? 'น้ำหนักที่กิน (กรัม)' : 'ปริมาณ (กรัม)') : 'จำนวน (หน่วยเดิม)'}</label>
    <input id="fl-amount" type="number" min="0.01" step="${isGross||isGrams||unitG > 1 ? '1' : '0.01'}" inputmode="decimal" class="input min-h-[44px]" value="${isGross ? item.weighedGrams : unitG > 1 ? round1(currentQuantity * unitG) : currentQuantity}">
    ${isGross ? `<label class="lbl mt-3" for="fl-edible">สัดส่วนที่กินได้โดยประมาณ (%)</label><input id="fl-edible" type="number" min="1" max="100" step="1" inputmode="decimal" class="input min-h-[44px]" value="${Math.round(item.edibleFraction * 100)}">` : ''}
    <p id="fl-estimate" class="mt-2 text-sm text-slate-600 tabular-nums" aria-live="polite"></p>
    <div class="flex justify-end gap-2 mt-4"><button data-close type="button" class="btn btn-ghost min-h-[44px]">ยกเลิก</button><button id="fl-save" type="button" class="btn btn-primary min-h-[44px]">${iconSvg('check', { size: 15 })} บันทึกการแก้ไข</button></div>`);
  const updateEstimate = () => {
    const grams = toNum($('#fl-amount', m.el).value) || 0;
    const percent = isGross ? (toNum($('#fl-edible', m.el).value) || 0) : null;
    const quantity = isGross ? grams * percent / 100 / item.edibleUnitGrams : grams / unitG;
    const nutrition=unitNutritionFor(item,currentQuantity);
    const amountText=isGross ? `กินได้ประมาณ ${fmtAmount(grams*percent/100)} g · ` : isGrams || unitG > 1 ? `${fmtAmount(grams)} g · ` : '';
    $('#fl-estimate', m.el).textContent = `${amountText}${Math.round(nutrition.calories*quantity)} kcal · P ${round1(nutrition.protein*quantity)} · C ${round1(nutrition.carbs*quantity)} · F ${round1(nutrition.fat*quantity)}`;
  };
  $('#fl-amount', m.el).addEventListener('input', updateEstimate);
  if (isGross) $('#fl-edible', m.el).addEventListener('input', updateEstimate);
  updateEstimate();
  $('#fl-save', m.el).addEventListener('click', async () => {
    if (guardPreviewWrite('การแก้ไขรายการอาหาร')) return;
    if (!m.isSessionCurrent()) { m.close(); return; }
    const amount = toNum($('#fl-amount', m.el).value);
    const percent = isGross ? toNum($('#fl-edible', m.el).value) : null;
    if (!amount || amount <= 0) return toast('จำนวนต้องมากกว่า 0', 'err');
    if (isGross && (!percent || percent <= 0 || percent > 100)) return toast('สัดส่วนที่กินได้ต้องอยู่ระหว่าง 1–100%', 'err');
    const edibleFraction = isGross ? percent / 100 : null;
    const quantity = isGross ? amount * edibleFraction / item.edibleUnitGrams : amount / unitG;
    const unitNutrition = unitNutritionFor(item, currentQuantity);
    const mealSel = $('#fl-meal', m.el);
    const nextMealId = mealSel?.value || item.mealId;
    const nextMealName = mealSel?.selectedOptions?.[0]?.textContent || item.meal;
    const updates = {
      name: foodLogName(item.name), quantity, unitNutrition,
      mealId: nextMealId, meal: nextMealName,
      ...(Object.hasOwn(item, 'meal_type') && { meal_type: nextMealName }),
      calories: Math.round(unitNutrition.calories * quantity),
      protein: round1(unitNutrition.protein * quantity), carbs: round1(unitNutrition.carbs * quantity), fat: round1(unitNutrition.fat * quantity),
      updatedAt: new Date()
    };
    if (unitNutrition.sugar !== null) updates.sugar = round1(unitNutrition.sugar * quantity);
    if (unitNutrition.sodium !== null) updates.sodium = Math.round(unitNutrition.sodium * quantity);
    if (isGross) {
      updates.weighedGrams = amount; updates.edibleFraction = edibleFraction;
      updates.edibleGrams = amount * edibleFraction; updates.edibleUnitGrams = item.edibleUnitGrams;
    }
    const saveBtn = $('#fl-save', m.el);
    await foodSubmitLock.run(`fl-save:${id}`, async () => {
      if (saveBtn) saveBtn.disabled = true;
      try {
        await updateFoodRecord(m.uid, id, updates);
        if (!m.isSessionCurrent()) return;
        toast('บันทึกการแก้ไขอาหารแล้ว');
        m.close();
      } catch (err) {
        if (isAuthEpochCurrent(m.epoch, m.uid)) toast('แก้รายการไม่สำเร็จ: ' + err.message, 'err');
      } finally {
        if (saveBtn?.isConnected) saveBtn.disabled = false;
      }
    });
  });
}

function renderDay() {
  if (!root) return;
  renderFavoriteStrip();
  const isDayLoading = foodDayGuard.isLoading();
  const dayError = foodDayGuard.getError();
  const validIds = new Set(items.map(i => i.id));
  selectedFoodIds.forEach(id => { if (!validIds.has(id)) selectedFoodIds.delete(id); });

  const bulkBar = $('#f-bulk-bar', root);
  if (bulkBar) {
    const showBulk = !isDayLoading && !dayError && items.length > 0;
    bulkBar.classList.toggle('hidden', !showBulk);
    $('#f-sel-all', root).checked = showBulk && items.every(i => selectedFoodIds.has(i.id));
    $('#f-sel-count', root).textContent = showBulk ? selectedFoodIds.size : 0;
    const hasSelection = showBulk && selectedFoodIds.size > 0;
    $('#f-bulk-move', root).disabled = !hasSelection;
    const bulkDelBtn = $('#f-bulk-del', root);
    if (bulkDelBtn) bulkDelBtn.disabled = !hasSelection;
    const selClearBtn = $('#f-sel-clear', root);
    if (selClearBtn) selClearBtn.disabled = !hasSelection;
  }

  const body = $('#f-body', root);
  const activeMealList = getMeals();
  const activeMealNames = new Set(activeMealList.map(m => m.name));
  const resolvedMeal = i => resolveRecordMealName(i, activeMealList) || 'ไม่ระบุมื้อ';
  const meals = [...activeMealList.map(m => m.name), ...MEAL_ORDER.filter(m => !activeMealNames.has(m)), ...new Set(items.map(resolvedMeal).filter(m => !activeMealNames.has(m) && !MEAL_ORDER.includes(m)))];
  const dropTargets = $('#f-drag-targets', root);
  if (dropTargets) {
    const targetNames = [...new Set([...activeMealList.map(m => m.name), ...items.map(resolvedMeal)])];
    dropTargets.innerHTML = targetNames.map(name => `<div data-meal-drop="${esc(name)}" class="tm-drag-target">วางลง ${esc(name)}</div>`).join('');
  }
  const unmatchedAlert = $('#f-unmatched-meal-alert', root);
  if (unmatchedAlert) {
    const unmatchedRows = !isDayLoading && !dayError ? items.filter(i => !activeMealNames.has(resolvedMeal(i))) : [];
    unmatchedAlert.classList.toggle('hidden', unmatchedRows.length === 0);
    if (unmatchedRows.length) {
      const unmatchedNames = [...new Set(unmatchedRows.map(resolvedMeal))];
      $('#f-unmatched-meal-text', root).innerHTML = `พบ <b>${unmatchedRows.length}</b> รายการในมื้อเก่า/มื้ออื่น ๆ (${esc(unmatchedNames.join(', '))}) ที่ไม่ตรงกับมื้อปัจจุบัน`;
    }
  }
  $('#f-swipe-hint', root)?.classList.toggle('hidden', isDayLoading || Boolean(dayError) || items.length === 0);

  const targets = getTargets();
  const presetsList = getPresets();
  if (isDayLoading) {
    body.setAttribute('aria-busy', 'true');
    body.innerHTML = `<div class="rounded-2xl border border-slate-200 bg-slate-50/80 p-6 text-center text-slate-600 text-xs space-y-1.5" role="status" aria-live="polite">
      <p class="font-semibold">กำลังโหลดรายการอาหารของวันที่เลือก…</p>
      <p class="text-[11px] text-slate-500">ระบบซ่อนรายการวันก่อนหน้าเพื่อป้องกันข้อมูลแสดงคลาดเคลื่อน</p>
    </div>`;
  } else if (dayError) {
    body.removeAttribute('aria-busy');
    body.innerHTML = `<div class="rounded-2xl border border-rose-200 bg-rose-50/90 p-5 text-center text-rose-900 text-xs space-y-2.5" role="alert">
      <p class="font-semibold">โหลดรายการอาหารไม่สำเร็จ</p>
      <p class="text-rose-800">${esc(dayError)}</p>
      <button type="button" id="f-day-retry" class="btn btn-soft btn-sm min-h-[44px]">ลองใหม่อีกครั้ง</button>
    </div>`;
  } else {
    body.removeAttribute('aria-busy');
  body.innerHTML = items.length ? meals.map(meal => {
    const rows = items.filter(i => resolvedMeal(i) === meal);
    if (!rows.length) return '';
    const mealIcon = MEAL_ICONS[meal] || 'food';
    const mealCalories = rows.reduce((sum, i) => sum + num(i.calories), 0);
    const mealProtein = rows.reduce((sum, i) => sum + num(i.protein), 0);
    const mealCarbs = rows.reduce((sum, i) => sum + num(i.carbs), 0);
    const mealFat = rows.reduce((sum, i) => sum + num(i.fat), 0);
    const allMealSelected = rows.every(i => selectedFoodIds.has(i.id));
    const isCollapsed = collapsedMeals.has(meal);
    return `
      <section class="tm-meal-group${isCollapsed ? ' is-collapsed' : ''}" data-meal-drop="${esc(meal)}">
        <header class="tm-meal-group-head">
          <div class="tm-meal-head-left">
            <input type="checkbox" data-meal-sel="${esc(meal)}" class="tm-meal-head-checkbox accent-brand w-4 h-4 shrink-0" aria-label="เลือกทั้งหมดใน${esc(meal)}" ${allMealSelected ? 'checked' : ''}>
            <div class="tm-meal-head-info" data-meal-toggle="${esc(meal)}" role="button" tabindex="0" aria-expanded="${!isCollapsed}" aria-label="${isCollapsed ? 'กาง' : 'หุบ'}รายการ${esc(meal)}">
              <div class="tm-meal-head-title-row">
                <span class="inline-flex items-center text-brand shrink-0">${iconSvg(mealIcon, { size: 16 })}</span>
                <span class="font-semibold text-sm text-slate-800 truncate">${esc(meal)}</span>
                <span class="text-xs text-slate-500 tabular-nums shrink-0">${rows.length} รายการ</span>
              </div>
              <p class="tm-meal-head-stats tabular-nums">
                <b class="text-slate-700">${Math.round(mealCalories)} kcal</b> · <span class="font-semibold text-slate-700">P ${round1(mealProtein)}g</span><span class="hidden sm:inline"> · C ${round1(mealCarbs)}g · F ${round1(mealFat)}g</span>
              </p>
            </div>
          </div>
          <div class="tm-meal-head-actions">
            <button type="button" data-add-meal="${esc(meal)}" class="tm-meal-add-btn" aria-label="เพิ่มอาหารใน${esc(meal)}">${iconSvg('plus', { size: 13 })}<span>เพิ่ม</span></button>
            <button type="button" data-meal-toggle="${esc(meal)}" class="pl-collapse-btn" aria-expanded="${!isCollapsed}" aria-label="${isCollapsed ? 'กาง' : 'หุบ'}รายการ${esc(meal)}" title="${isCollapsed ? 'กาง' : 'หุบ'}">${iconSvg(isCollapsed ? 'chevron-down' : 'chevron-up', { size: 16 })}</button>
          </div>
        </header>
        ${isCollapsed ? '' : `<div class="tm-swipe-list">
          ${rows.map(i => {
            const fav = isFoodRecordFavorite(i);
            const nameText = foodLogName(i.name);
            const portionText = foodLogPortion(i, presetsList) || '1 หน่วย';
            const macrosLine = `P ${round1(num(i.protein))}g · C ${round1(num(i.carbs))}g · F ${round1(num(i.fat))}g`
              + (i.sugar != null ? ` · น้ำตาล ${round1(num(i.sugar))}g` : '')
              + (i.sodium != null ? ` · Na ${Math.round(num(i.sodium))}mg` : '');
            return `
              <div class="tm-swipe-row has-swipe-reveal" data-food-id="${esc(i.id)}">
                <div class="tm-swipe-fav ${fav ? 'is-saved' : ''}" aria-hidden="true">
                  ${iconSvg('star', { size: 15 })}
                  <span>${fav ? 'นำออกจากโปรด' : 'บันทึกโปรด'}</span>
                </div>
                <div class="tm-swipe-actions">
                  <button type="button" data-edit-log="${esc(i.id)}" class="tm-swipe-action-btn is-edit" aria-label="แก้ไข ${esc(nameText)}">
                    ${iconSvg('edit-square', { size: 15 })}<span>แก้ไข</span>
                  </button>
                  <button type="button" data-del="${esc(i.id)}" class="tm-swipe-action-btn is-del" aria-label="ลบ ${esc(nameText)}">
                    ${iconSvg('trash', { size: 15 })}<span>ลบ</span>
                  </button>
                </div>
                <div class="tm-swipe-card">
                  <div class="tm-food-row-main">
                    <span data-drag-handle draggable="true" class="tm-drag-handle" title="ลากเพื่อย้ายมื้อ" aria-hidden="true">${iconSvg('drag', { size: 15 })}</span>
                    <input type="checkbox" data-food-sel="${esc(i.id)}" class="accent-brand w-4 h-4 shrink-0 mt-1 md:mt-0" aria-label="เลือก ${esc(nameText)}" ${selectedFoodIds.has(i.id) ? 'checked' : ''}>
                    <div class="min-w-0 flex-1">
                      <p class="text-sm font-semibold text-slate-800 truncate">${fav ? '<span class="text-amber-500 mr-1" aria-label="รายการโปรด">★</span>' : ''}${esc(nameText)}</p>
                      <p class="text-xs text-slate-500 truncate tabular-nums">${esc(portionText)} · <span class="hidden md:inline">${esc(macrosLine)}</span></p>
                    </div>
                    <p class="text-sm font-bold text-slate-800 leading-tight tabular-nums shrink-0 md:hidden">${esc(i.calories)} kcal</p>
                  </div>
                  <div class="tm-food-row-foot">
                    <div class="min-w-0 flex-1 md:text-right tabular-nums">
                      <p class="hidden md:block text-sm font-bold text-slate-800 leading-tight">${esc(i.calories)} kcal</p>
                      <p class="text-xs text-slate-500 md:hidden truncate">${esc(macrosLine)}</p>
                    </div>
                    <div class="tm-food-row-actions">
                      <button type="button" data-fav-log="${esc(i.id)}" class="tm-food-action-btn is-fav ${fav ? 'is-active' : ''}" aria-pressed="${fav}" aria-label="${fav ? 'นำออกจากโปรด' : 'บันทึกโปรด'} ${esc(nameText)}" title="${fav ? 'นำออกจากโปรด' : 'บันทึกโปรด'}">
                        ${iconSvg('star', { size: 15 })}
                      </button>
                      <button type="button" data-edit-log="${esc(i.id)}" class="tm-food-action-btn" aria-label="แก้ไข ${esc(nameText)}">
                        ${iconSvg('edit-square', { size: 15 })}<span>แก้ไข</span>
                      </button>
                      <button type="button" data-del="${esc(i.id)}" class="tm-food-action-btn is-del" aria-label="ลบ ${esc(nameText)}">
                        ${iconSvg('trash', { size: 15 })}<span>ลบ</span>
                      </button>
                    </div>
                  </div>
                  <button type="button" data-swipe-reveal class="tm-swipe-reveal-btn" aria-label="ตัวเลือกเพิ่มเติม ${esc(nameText)}" aria-expanded="false">${iconSvg('ellipsis', { size: 16 })}</button>
                </div>
              </div>`;
          }).join('')}
        </div>`}
      </section>`;
  }).join('')
    : '<div class="rounded-2xl border border-slate-200 bg-slate-50/70 p-6 text-center text-slate-500 text-xs">ยังไม่มีรายการอาหารในวันที่เลือก — เพิ่มจากฟอร์ม สแกนรูป หรือดึงจากคลังอาหารได้เลย</div>';
  }

  body.querySelectorAll('[data-meal-sel]').forEach(chk => {
    const mealName = chk.dataset.mealSel;
    const mealRows = items.filter(i => resolvedMeal(i) === mealName);
    const selCount = mealRows.filter(i => selectedFoodIds.has(i.id)).length;
    chk.indeterminate = selCount > 0 && selCount < mealRows.length;
  });

  const sum = k => items.reduce((a, i) => a + num(i[k]), 0);
  const t = { cal: sum('calories'), p: sum('protein'), c: sum('carbs'), f: sum('fat'), sugar: sum('sugar'), na: sum('sodium') };
  const hasItems = !isDayLoading && !dayError && items.length > 0;
  const jumpBtn = $('#f-jump-list', root);
  if (jumpBtn) {
    jumpBtn.classList.toggle('hidden', !hasItems);
    if (hasItems) jumpBtn.innerHTML = `${iconSvg('list', { size: 14 })}<span>ดูรายการวันนี้ (${items.length})</span>`;
  }
  const totalEl = $('#f-total', root);
  if (totalEl) {
    if (isDayLoading) {
      totalEl.innerHTML = `<span>กำลังโหลด...</span>`;
    } else if (dayError) {
      totalEl.innerHTML = `<span>โหลดไม่สำเร็จ</span>`;
    } else if (hasItems) {
      totalEl.innerHTML = `<b id="f-total-num">${Math.round(t.cal).toLocaleString()}</b><span> / ${targets.kcal.toLocaleString()} kcal</span>`;
      animateNumberTicker($('#f-total-num', root), Math.round(t.cal));
    } else {
      totalEl.innerHTML = `<b>0</b><span> / ${targets.kcal.toLocaleString()} kcal</span>`;
    }
  }
  const macroStripEl = $('#f-macro-strip', root);
  if (macroStripEl) {
    const macroTile = (tone, labelText, val, goal, unit = 'g', warnOver = false) => {
      const p = goal > 0 ? Math.min(100, Math.round((val / goal) * 100)) : 0;
      const isOver = warnOver && goal > 0 && val > goal;
      const formattedVal = unit === 'mg' ? Math.round(val).toLocaleString() : round1(val);
      const formattedGoal = unit === 'mg' ? goal.toLocaleString() : goal;
      return `
        <div class="hx-macro ${tone}${isOver ? ' is-over' : ''}">
          <div class="hx-macro-head">
            <span class="hx-macro-label">${labelText}</span>
            <span class="hx-macro-value tabular-nums">${hasItems ? formattedVal : '—'}<small>${goal ? ` / ${formattedGoal} ${unit}` : ''}</small></span>
          </div>
          <span class="hx-macro-bar" aria-hidden="true"><span style="width:${hasItems ? p : 0}%"></span></span>
        </div>`;
    };
    const sugarSodiumOver = hasItems && (t.sugar > 36 || t.na > 2300);
    macroStripEl.innerHTML =
      macroTile('is-protein', 'โปรตีน', t.p, targets.protein) +
      macroTile('is-carb', 'คาร์บ', t.c, targets.carbs) +
      macroTile('is-fat', 'ไขมัน', t.f, targets.fat) +
      `<div class="hx-macro is-sugar-sodium${sugarSodiumOver ? ' is-over' : ''}" title="เกณฑ์แนะนำ: น้ำตาล ≤ 36g · โซเดียม ≤ 2,300mg">
        <div class="hx-macro-head">
          <span class="hx-macro-label">น้ำตาล · โซเดียม</span>
          <span class="hx-macro-value tabular-nums">${hasItems ? `${round1(t.sugar)}g · ${Math.round(t.na).toLocaleString()}mg` : '—'}</span>
        </div>
        <span class="hx-macro-note">เฉพาะรายการที่ระบุ</span>
      </div>`;
  }
  const today = localDateStr(), date = $('#f-date', root).value, future = date > today;
  const monthLabelEl = $('#f-month-label', root);
  if (monthLabelEl) monthLabelEl.textContent = formatFoodMonthLabel(date);
  const dateSubEl = $('#f-date-subtitle', root);
  if (dateSubEl && date) {
    const [yy, mm, dd] = date.split('-').map(Number);
    const dtObj = yy && mm && dd ? new Date(yy, mm - 1, dd) : new Date();
    const label = date === today
      ? `วันนี้ · ${dtObj.toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })}`
      : dtObj.toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short' });
    dateSubEl.textContent = isDayLoading
      ? `${label} · กำลังโหลด…`
      : dayError
        ? `${label} · โหลดไม่สำเร็จ`
        : (items.length ? `${label} · ${items.length} รายการ` : label);
  }
  const wkNowBtn = $('#f-wk-now', root);
  if (wkNowBtn) {
    const isCurrent = date === today;
    wkNowBtn.classList.toggle('is-current', isCurrent);
    wkNowBtn.classList.toggle('hidden', isCurrent);
  }
  const stripEl = $('#f-week-strip', root);
  if (stripEl) {
    const prevScroll = stripEl.scrollLeft;
    const hadPills = stripEl.children.length > 0;
    const stripDays = buildWeekStripRange(today, date);
    const historySummaryMap = getFoodHistoryDateSummary();
    stripEl.innerHTML = stripDays.map(m => {
      const active = m.date === date;
      const summary = m.date === date && !isDayLoading && !dayError && items.length
        ? { count: items.length, calories: t.cal }
        : historySummaryMap.get(m.date);
      const hasData = Boolean(summary && summary.count > 0);
      const tipText = hasData
        ? `${m.date} · ${summary.count} รายการ · ${Math.round(summary.calories)} kcal`
        : `${m.date} · ยังไม่มีบันทึก`;
      return `<button type="button" data-strip-day="${m.date}" aria-pressed="${active}" aria-label="${esc(tipText)}" title="${esc(tipText)}" class="tm-day-pill ${active ? 'is-active' : ''} ${m.isToday ? 'is-today' : ''} ${hasData ? 'is-has-data' : ''}"><span class="tm-day-dow">${m.dow}</span><span class="tm-day-num">${m.dayNum}</span>${hasData ? '<span class="tm-day-dot" aria-hidden="true"></span>' : ''}</button>`;
    }).join('');
    if (!hadPills || stripScrollMode === 'center') {
      centerStripPill(stripEl, '.is-active', { behavior: 'auto' });
    } else if (stripScrollMode === 'smooth') {
      centerStripPill(stripEl, '.is-active', { behavior: 'smooth' });
    } else {
      stripEl.scrollLeft = prevScroll;
    }
    stripScrollMode = 'preserve';
  }

  $('#f-daylabel', root).textContent = future ? 'แคลอรี่ที่วางแผนไว้' : date === today ? 'แคลอรี่รวมวันนี้' : 'แคลอรี่รวมของวันที่เลือก';
  const left = targets.kcal - t.cal;
  const remainEl = $('#f-remain', root);
  remainEl.className = `hx-hero-left tabular-nums${hasItems && left < 0 ? ' is-over' : ''}`;
  remainEl.innerHTML = isDayLoading
    ? `เป้าหมาย ${targets.kcal.toLocaleString()} kcal · กำลังโหลดรายการ`
    : dayError
      ? `ไม่สามารถคำนวณยอดคงเหลือได้จนกว่าจะโหลดข้อมูลสำเร็จ`
      : !hasItems
        ? `เป้าหมาย ${targets.kcal.toLocaleString()} kcal · ยังไม่มีรายการ`
        : left >= 0
          ? `เหลืออีก ${Math.round(left).toLocaleString()} kcal`
          : `เกินเป้า ${Math.round(-left).toLocaleString()} kcal`;

  const burned = state.workouts.filter(w => w.date === date).reduce((a, w) => a + (w.estKcal || 0), 0);
  const burnEl = $('#f-burn', root);
  burnEl.classList.toggle('hidden', !burned);
  if (burned) burnEl.textContent = `ออกกำลังกายเผาผลาญเพิ่ม ~${burned.toLocaleString()} kcal`;

  const mealList = getMeals();
  const pie = buildMealCaloriePieData(items, mealList, getMealPiePalette());
  const donut = buildMealDonutParts({
    slices: pie.slices,
    totalKcal: pie.totalKcal,
    targetKcal: targets.kcal,
    hasData: hasItems && pie.totalKcal > 0
  });
  const pieRingEl = $('#f-meals-pie-ring', root);
  if (pieRingEl) pieRingEl.innerHTML = donut.ringHtml;
  const pieLegendEl = $('#f-meals-legend', root);
  if (pieLegendEl) {
    const showLegend = hasItems && pie.totalKcal > 0 && !!donut.legendHtml;
    pieLegendEl.classList.toggle('hidden', !showLegend);
    pieLegendEl.innerHTML = showLegend ? donut.legendHtml : '';
  }
  bindChartInspector($('#f-summary-hero', root), { showReadout: false });

  const advice = buildFoodAdvice(
    { kcal: t.cal, protein: t.p, carbs: t.c, fat: t.f, sugar: t.sugar, sodium: t.na },
    targets,
    { hasItems }
  );
  const adviceEl = $('#f-advice', root);
  if (adviceEl) {
    const bulletItems = advice.points?.length ? advice.points : [advice.headline].filter(Boolean);
    adviceEl.className = `p-3 sm:p-3.5 rounded-xl text-xs leading-relaxed ${
      advice.status === 'warn'
        ? 'bg-amber-50 border border-amber-200/80 text-amber-900'
        : advice.status === 'ok'
          ? 'bg-ok-soft/70 text-green-900'
          : 'bg-slate-50 border border-slate-200 text-slate-600'
    }`;
    adviceEl.innerHTML = `<ul class="list-disc pl-4 space-y-0.5">${bulletItems.map(pt => `<li>${esc(pt)}</li>`).join('')}</ul>`;
  }
}

function openFoodSearchModal(initialQuery = '') {
  const uid = state.uid;
  const epoch = getAuthEpoch();
  openFoodSearch({
    localFoods: getPresets(),
    initialQuery,
    onUse: food => {
      if (!isAuthEpochCurrent(epoch, uid)) return;
      applyPreset({
        name: food.name,
        unit: 'หน่วย',
        gramsPerUnit: null,
        defaultQuantity: 1,
        calories: food.calories,
        protein: food.protein,
        carbs: food.carbs,
        fat: food.fat,
        sugar: food.sugar ?? null,
        sodium: food.sodium ?? null
      }, false);
      const nameInput = $('#f-name', root);
      if (nameInput) nameInput.value = food.name || '';
      updateFoodPreview();
    },
    onSaveLibrary: food => {
      if (guardPreviewWrite('การบันทึกเข้าคลังอาหาร')) return Promise.resolve();
      if (!uid || !isAuthEpochCurrent(epoch, uid)) return Promise.resolve();
      return addCustomFood(uid, {
      name: food.name, brand: food.brand || '', unit: food.unit || '100 กรัม', gramsPerUnit: food.gramsPerUnit ?? 100,
      category: guessFoodCategory(food.name), calories: food.calories, protein: food.protein, carbs: food.carbs, fat: food.fat,
      sugar: food.sugar, sodium: food.sodium, favorite: false, createdAt: new Date()
    }).then(() => { if (isAuthEpochCurrent(epoch, uid)) toast('บันทึกเข้าคลังอาหารแล้ว'); }).catch(e => { if (isAuthEpochCurrent(epoch, uid)) toast('บันทึกเข้าคลังไม่สำเร็จ: ' + e.message, 'err'); });
    }
  });
}

async function bulkMoveFoodMeal() {
  if (guardPreviewWrite('การย้ายมื้อหลายรายการ')) return;
  if (!state.uid) return toast('กรุณาเข้าสู่ระบบก่อน', 'err');
  if (!foodDayGuard.canMutate()) return toast('กรุณารอให้ข้อมูลวันที่เลือกโหลดเสร็จก่อน', 'info');
  const targetSel = $('#f-bulk-meal', root);
  const mealId = targetSel.value;
  const meal = targetSel.selectedOptions[0]?.textContent || '';
  const targets = items.filter(i => selectedFoodIds.has(i.id));
  if (!mealId || !targets.length) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  const btn = $('#f-bulk-move', root);
  await foodSubmitLock.run('bulk-move-meal', async () => {
    btn.disabled = true;
    try {
      const now = new Date();
      const ops = targets.map(item => ({
        type: 'update', collection: 'food_records', id: item.id,
        patch: {
          mealId,
          meal,
          ...(Object.hasOwn(item, 'meal_type') && { meal_type: meal }),
          updatedAt: now
        }
      }));
      await mutateFoodChunks(uid, ops, epoch);
      if (!isAuthEpochCurrent(epoch, uid)) return;
      selectedFoodIds.clear();
      toast(`ย้าย ${targets.length} รายการไป${meal}แล้ว`);
      renderDay();
    } catch (err) {
      if (isSessionTransitionError(err)) return;
      toast('ย้ายมื้อไม่สำเร็จ: ' + err.message, 'err');
    } finally {
      if (btn?.isConnected) btn.disabled = false;
    }
  });
}

async function bulkDeleteFoodLogs() {
  if (guardPreviewWrite('การลบรายการอาหารหลายรายการ')) return;
  if (!state.uid) return toast('กรุณาเข้าสู่ระบบก่อน', 'err');
  if (!foodDayGuard.canMutate()) return toast('กรุณารอให้ข้อมูลวันที่เลือกโหลดเสร็จก่อน', 'info');
  const targets = items.filter(i => selectedFoodIds.has(i.id));
  if (!targets.length) return;
  const names = targets.slice(0, 5).map(i => `• ${foodLogName(i.name)} (${Math.round(num(i.calories))} kcal)`).join('\n');
  const more = targets.length > 5 ? `\nและอีก ${targets.length - 5} รายการ` : '';
  const ok = await confirmDialog({
    title: `ลบรายการอาหารที่เลือก ${targets.length} รายการ?`,
    message: `รายการที่เลือกจะถูกลบออกจากวันนี้เท่านั้น (เมนูในคลังอาหารจะไม่ถูกลบ)\n\n${names}${more}`,
    confirmText: 'ลบรายการที่เลือก',
    cancelText: 'ยกเลิก',
    danger: true
  });
  if (!ok) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!isAuthEpochCurrent(epoch, uid) || !foodDayGuard.canMutate()) return;
  const delBtn = $('#f-bulk-del', root);
  const targetDate = foodDayGuard.getActiveDate();
  await foodSubmitLock.run('bulk-delete-food', async () => {
    if (delBtn) {
      delBtn.disabled = true;
      delBtn.classList.add('is-loading');
      delBtn.setAttribute('aria-busy', 'true');
    }
    try {
      const ops = targets.map(item => ({ type: 'delete', collection: 'food_records', id: item.id }));
      await mutateFoodChunks(uid, ops, epoch);
      if (!isAuthEpochCurrent(epoch, uid)) return;
      targets.forEach(item => selectedFoodIds.delete(item.id));
      invalidateFoodHistoryCache(targetDate);
      void ensureFoodHistoryLoaded(targetDate || localDateStr(), { force: true });
      toast(`ลบ ${targets.length} รายการแล้ว (คลังอาหารไม่ถูกแตะต้อง)`);
      renderDay();
    } catch (err) {
      if (isSessionTransitionError(err)) return;
      toast('ลบรายการที่เลือกไม่สำเร็จ: ' + err.message, 'err');
    } finally {
      if (delBtn?.isConnected) {
        delBtn.classList.remove('is-loading');
        delBtn.removeAttribute('aria-busy');
        delBtn.disabled = selectedFoodIds.size === 0;
      }
    }
  });
}

function setFoodScanStatus(text, tone = 'busy', meta = {}) {
  const el = $('#f-scan-status', root);
  if (!el) return;
  renderScanProgressStatus(el, {
    status: !text ? 'idle' : tone,
    text,
    ...meta
  });
  if (text && meta.fallbackMode) {
    const actionsWrap = document.createElement('div');
    actionsWrap.className = 'flex flex-wrap gap-2 mt-2';
    const isBarcodeFallback = meta.fallbackMode === 'barcode';
    actionsWrap.innerHTML = `
      <button type="button" data-scan-fallback="${isBarcodeFallback ? 'barcode' : 'label'}" class="btn btn-secondary btn-sm min-h-[40px] text-xs">${iconSvg(isBarcodeFallback ? 'scan' : 'file-heart', { size: 14 })} ${isBarcodeFallback ? 'ลองอ่านบาร์โค้ด' : 'ลองอ่านฉลาก (OCR)'}</button>
      <button type="button" data-scan-fallback="manual" class="btn btn-outline btn-sm min-h-[40px] text-xs">${iconSvg('edit-square', { size: 14 })} กรอกข้อมูลเอง</button>
      ${lastScanDrafts.length ? `<button type="button" data-scan-fallback="review" class="btn btn-ghost btn-sm min-h-[40px] text-xs">ดูผลก่อนหน้า (${lastScanDrafts.length})</button>` : ''}
    `;
    actionsWrap.addEventListener('click', e => {
      const btn = e.target.closest('[data-scan-fallback]');
      if (!btn) return;
      const action = btn.dataset.scanFallback;
      if (action === 'barcode') $('#f-scan-barcode', root)?.click();
      else if (action === 'label') $('#f-scan-label', root)?.click();
      else if (action === 'manual') openFoodEditor({ prefill: meta.prefill || {} });
      else if (action === 'review' && lastScanDrafts.length) openBatchFoodScanModal(lastScanDrafts, []);
    });
    el.appendChild(actionsWrap);
  }
}

// ---------- Barcode & Label Scan (No AI Dish Scan) ----------
async function scanBarcodeFile(file, { reportProgress } = {}) {
  let code = null;
  try {
    code = await detectBarcode(file, {
      onProgress: (p, stageText) => reportProgress?.(Math.min(0.65, (Number(p) || 0) * 0.65), stageText || 'กำลังสแกนบาร์โค้ด…')
    });
  } catch {
    code = null;
  }
  if (!code) {
    throw new Error('ไม่พบบาร์โค้ดที่ชัดเจนในรูปภาพ — ลองอ่านฉลาก (OCR) หรือกรอกข้อมูลเองได้');
  }
  reportProgress?.(0.75, `พบบาร์โค้ด ${code} · กำลังค้นหาข้อมูลสินค้า…`);
  let hits = [];
  if (barcodeLookupCache.has(code)) {
    hits = barcodeLookupCache.get(code);
  } else {
    try {
      hits = await barcodeOff(code);
      if (Array.isArray(hits)) barcodeLookupCache.set(code, hits);
    } catch {
      hits = [];
    }
  }
  reportProgress?.(0.95, 'กำลังจัดเตรียมข้อมูลสินค้า');
  if (!hits.length) {
    return {
      sourceType: 'barcode',
      notFound: true,
      barcode: code,
      name: `สินค้าบาร์โค้ด ${code}`,
      unit: '100 กรัม',
      gramsPerUnit: 100,
      calories: '',
      protein: '',
      carbs: '',
      fat: '',
      sugar: '',
      sodium: '',
      notes: `อ่านบาร์โค้ด ${code} ได้แล้ว แต่ยังไม่พบในฐานข้อมูล — ลองอ่านฉลาก (OCR) หรือกรอกค่าโภชนาการเองได้เลย`
    };
  }
  const hit = hits[0];
  const grams = hit.servingGrams || 100;
  const k = grams / 100;
  const p = hit.per100 || {};
  return {
    sourceType: 'barcode',
    barcode: code,
    name: `${hit.name}${hit.brand ? ' · ' + hit.brand : ''}`,
    unit: `${grams}g`,
    gramsPerUnit: grams,
    calories: Math.round((p.calories || 0) * k),
    protein: p.protein != null ? round1(p.protein * k) : '',
    carbs: p.carbs != null ? round1(p.carbs * k) : '',
    fat: p.fat != null ? round1(p.fat * k) : '',
    sugar: p.sugar != null ? round1(p.sugar * k) : '',
    sodium: p.sodium != null ? Math.round(p.sodium * k) : '',
    notes: `บาร์โค้ด ${code}`
  };
}

async function scanLabelFile(file, { signal, reportProgress } = {}) {
  const r = await readNutritionLabel(file, { signal, onProgress: reportProgress });
  const per100 = r.basis === 'per_100g';
  const unit = per100
    ? '100 กรัม'
    : (r.basis === 'per_serving' ? (r.servingSizeText || 'หน่วยบริโภค') : 'หน่วย');
  const gramsPerUnit = per100
    ? 100
    : (r.basis === 'per_serving' && Number.isFinite(r.servingGrams) ? r.servingGrams : null);
  return {
    sourceType: 'label',
    basis: r.basis || 'unknown',
    name: (r.name || '').trim() || 'สินค้าจากฉลาก',
    unit,
    gramsPerUnit,
    calories: r.calories != null ? Math.round(r.calories) : '',
    protein: r.protein != null ? round1(r.protein) : '',
    carbs: r.carbs != null ? round1(r.carbs) : '',
    fat: r.fat != null ? round1(r.fat) : '',
    sugar: r.sugar != null ? round1(r.sugar) : '',
    sodium: r.sodium != null ? Math.round(r.sodium) : '',
    notes: r.notes || ''
  };
}

function openBatchFoodScanModal(results, errors, onCleanup = null) {
  const defaultDate = $('#f-date', root)?.value || localDateStr();
  const meals = getMeals();
  const currentMealId = $('#f-meal', root)?.value || meals[0]?.id || '';
  const sourceLabels = {
    barcode: 'บาร์โค้ด',
    label: 'ฉลากโภชนาการ'
  };

  const m = openModal(`
    <div class="flex justify-between items-center gap-2 mb-2">
      <h3 class="font-bold text-lg text-slate-800">ตรวจสอบผลสแกน (${results.length} รูป)</h3>
      <button data-close type="button" class="tm-modal-close shrink-0" aria-label="ปิด">${iconSvg('close', { size: 18 })}</button>
    </div>
    <p class="text-xs text-green-700 font-semibold bg-ok-soft rounded-xl px-3 py-2 mb-3">
      ✓ ประมวลผลเสร็จสิ้น ${results.length} รายการ${errors.length ? ` · ไม่สำเร็จ ${errors.length} รูป` : ''} (ไม่เก็บรูปภาพลงระบบ · ตรวจสอบและแก้ไขได้ก่อนบันทึก)
    </p>
    ${errors.length ? `<div class="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-700 mb-3">${errors.map(x => `<p>• ${esc(x.fileName)}: ${esc(x.message)}</p>`).join('')}</div>` : ''}
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-3">
      <div><label class="lbl" for="bfs-date">วันที่บันทึก</label><input id="bfs-date" type="date" class="input min-h-[44px]" value="${esc(defaultDate)}"></div>
      <div><label class="lbl" for="bfs-meal">มื้ออาหาร</label><select id="bfs-meal" class="input min-h-[44px]">${meals.map(x => `<option value="${esc(x.id)}" ${x.id === currentMealId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
    </div>
    <div class="space-y-3 max-h-[58vh] overflow-y-auto pr-1">
      ${results.map((r, i) => {
        const d = r.data || {};
        const badgeText = sourceLabels[d.sourceType] || sourceLabels.label;
        return `<div class="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-3" data-bfs-row="${i}">
          <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <label class="inline-flex items-center gap-2 min-h-[44px] text-xs font-semibold text-slate-800 cursor-pointer min-w-0">
              <input type="checkbox" class="bfs-chk w-4 h-4 accent-brand shrink-0" checked>
              <span class="truncate">รูปที่ ${i + 1} (${esc(r.fileName)})</span>
            </label>
            <span class="text-[11px] font-semibold bg-slate-100 text-slate-600 px-2.5 py-1 rounded-lg">${badgeText}</span>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-[190px_minmax(0,1fr)] gap-3.5 items-start">
            <div class="rounded-xl border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center min-h-[9rem] md:min-h-[11.5rem]">
              ${r.previewUrl
                ? `<img src="${esc(r.previewUrl)}" alt="${esc(r.fileName)}" class="w-full max-h-48 md:h-46 object-contain">`
                : `<div class="p-4 text-center text-xs text-slate-400 space-y-1">${iconSvg('image', { size: 22 })}<p>ไม่มีตัวอย่างภาพ</p></div>`}
            </div>
            <div class="min-w-0 space-y-2.5">
              ${d.notes ? `<p class="text-[11px] text-slate-500 bg-slate-50 rounded-lg px-2.5 py-1.5">${esc(d.notes)}</p>` : ''}
              <div class="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <div class="sm:col-span-2"><label class="lbl" for="bfs-name-${i}">ชื่อเมนู *</label><input id="bfs-name-${i}" class="input bfs-name text-xs font-semibold min-h-[44px]" value="${esc(d.name || '')}"></div>
                <div><label class="lbl" for="bfs-qty-${i}">จำนวน</label><input id="bfs-qty-${i}" type="number" step="0.1" min="0.1" class="input bfs-qty text-xs min-h-[44px]" value="1"></div>
                <div><label class="lbl" for="bfs-unit-${i}">หน่วย</label><input id="bfs-unit-${i}" class="input bfs-unit text-xs min-h-[44px]" value="${esc(d.unit || 'หน่วย')}"></div>
              </div>
              <div class="rounded-xl bg-slate-50 border border-slate-200/80 p-2.5 grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
                <div><label class="lbl" for="bfs-cal-${i}">kcal *</label><input id="bfs-cal-${i}" type="number" min="0" step="1" class="input bfs-cal min-h-[44px]" value="${esc(d.calories)}"></div>
                <div><label class="lbl" for="bfs-pro-${i}">P (g)</label><input id="bfs-pro-${i}" type="number" min="0" step="0.1" class="input bfs-pro min-h-[44px]" value="${esc(d.protein)}"></div>
                <div><label class="lbl" for="bfs-carb-${i}">C (g)</label><input id="bfs-carb-${i}" type="number" min="0" step="0.1" class="input bfs-carb min-h-[44px]" value="${esc(d.carbs)}"></div>
                <div><label class="lbl" for="bfs-fat-${i}">F (g)</label><input id="bfs-fat-${i}" type="number" min="0" step="0.1" class="input bfs-fat min-h-[44px]" value="${esc(d.fat)}"></div>
                <div><label class="lbl" for="bfs-sugar-${i}">น้ำตาล (g)</label><input id="bfs-sugar-${i}" type="number" min="0" step="0.1" class="input bfs-sugar min-h-[44px]" value="${esc(d.sugar)}"></div>
                <div><label class="lbl" for="bfs-sodium-${i}">โซเดียม (mg)</label><input id="bfs-sodium-${i}" type="number" min="0" step="1" class="input bfs-sodium min-h-[44px]" value="${esc(d.sodium)}"></div>
              </div>
            </div>
          </div>
        </div>`;
      }).join('')}
    </div>
    <label class="inline-flex items-center gap-2 min-h-[44px] text-xs text-slate-600 mt-3 cursor-pointer"><input id="bfs-save-lib" type="checkbox" class="w-4 h-4 accent-brand"> บันทึกเมนูที่ยังไม่มีเข้า "คลังอาหารของฉัน" ด้วย</label>
    <div class="flex flex-col-reverse sm:flex-row justify-end gap-2 mt-3">
      <button type="button" data-close class="btn btn-ghost min-h-[44px] justify-center">ยกเลิก</button>
      <button type="button" id="bfs-save" class="btn btn-primary min-h-[44px] justify-center">${iconSvg('check', { size: 15 })} บันทึก</button>
    </div>`, { size: 'xl', onClose: onCleanup });

  $('#bfs-save', m.el).addEventListener('click', async () => {
    if (!m.isSessionCurrent()) {
      m.close();
      return;
    }
    if (guardPreviewWrite('การบันทึกอาหารจากรูปภาพ')) return;
    const date = $('#bfs-date', m.el).value;
    const mealSel = $('#bfs-meal', m.el);
    const mealId = mealSel.value;
    const meal = mealSel.selectedOptions[0]?.textContent || '';
    if (!isValidCalendarDate(date) || !mealId) return toast('เลือกวันที่และมื้ออาหารให้ถูกต้องก่อนบันทึก', 'err');

    const rows = [...m.el.querySelectorAll('[data-bfs-row]')];
    const itemsToSave = [];
    for (const row of rows) {
      if (!row.querySelector('.bfs-chk')?.checked) continue;
      const idx = Number(row.dataset.bfsRow);
      const orig = results[idx]?.data || {};
      const name = row.querySelector('.bfs-name').value.trim();
      const qty = Number(row.querySelector('.bfs-qty').value);
      const portionUnit = row.querySelector('.bfs-unit').value.trim() || 'หน่วย';
      const calRaw = row.querySelector('.bfs-cal').value;
      const cal = Number(calRaw);
      if (!name || !Number.isFinite(qty) || qty <= 0 || qty >= 100000 || calRaw === '' || !Number.isFinite(cal) || cal < 0 || cal >= 100000) {
        return toast('ตรวจสอบชื่อ จำนวน และแคลอรี่ในรายการที่เลือกให้ถูกต้องก่อนบันทึก', 'err');
      }
      const pro = toNum(row.querySelector('.bfs-pro').value) ?? 0;
      const carb = toNum(row.querySelector('.bfs-carb').value) ?? 0;
      const fat = toNum(row.querySelector('.bfs-fat').value) ?? 0;
      const sugar = toNum(row.querySelector('.bfs-sugar').value);
      const sodium = toNum(row.querySelector('.bfs-sodium').value);
      if (pro < 0 || pro >= 100000 || carb < 0 || carb >= 100000 || fat < 0 || fat >= 100000 || (sugar !== null && (sugar < 0 || sugar >= 100000)) || (sodium !== null && (sodium < 0 || sodium >= 100000))) {
        return toast('ค่าสารอาหารต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป', 'err');
      }
      const unitNutrition = {
        calories: cal,
        protein: pro,
        carbs: carb,
        fat,
        ...(sugar !== null && { sugar }),
        ...(sodium !== null && { sodium })
      };
      itemsToSave.push({
        name: foodLogName(name),
        quantity: qty,
        portionUnit: portionUnit.slice(0, 24),
        ...(Number.isFinite(orig.gramsPerUnit) && { gramsPerUnit: orig.gramsPerUnit }),
        unitNutrition,
        calories: Math.round(cal * qty),
        protein: round1(pro * qty),
        carbs: round1(carb * qty),
        fat: round1(fat * qty),
        ...(sugar !== null && { sugar: round1(sugar * qty) }),
        ...(sodium !== null && { sodium: Math.round(sodium * qty) })
      });
    }
    if (!itemsToSave.length) return toast('เลือกอย่างน้อย 1 รายการก่อนบันทึก', 'err');

    if (!state.uid) return toast('กรุณาเข้าสู่ระบบก่อน', 'err');
    const uid = state.uid;
    const epoch = getAuthEpoch();
    const btn = $('#bfs-save', m.el);
    await foodSubmitLock.run('bfs-save', async () => {
      btn.disabled = true;
      btn.textContent = 'กำลังบันทึก…';
      try {
        const now = new Date();
        const foodRecords = itemsToSave.map(rec => ({ date, mealId, meal, ...rec, createdAt: now }));
        const plan = planSafeImportWrites(foodRecords, {
          prefix: 'fd',
          sourceIdentity: `food_scan:${date}:${mealId}`,
          existingDocs: items.filter(x => x.date === date && x.mealId === mealId)
        });
        const recordOps = plan.toWrite.map(entry => ({ type: 'create', collection: 'food_records', record: { ...entry.record, id: entry.id, schemaVersion: '1.0' } }));
        const skippedExisting = plan.toSkipExisting.length + plan.toSkipLegacy.length + plan.collisions.length;

        let libOps = [];
        if ($('#bfs-save-lib', m.el).checked) {
          const identity = n => String(n).trim().toLocaleLowerCase('th').replace(/\s+/g, ' ');
          const existingNames = new Set([...state.customFoods, ...DEFAULT_PRESETS].map(x => identity(x.name)));
          const seen = new Set();
          const libPayloads = [];
          itemsToSave.forEach(item => {
            const k = identity(item.name);
            if (!existingNames.has(k) && !seen.has(k)) {
              seen.add(k);
              libPayloads.push({
                name: item.name,
                brand: '',
                unit: item.portionUnit || 'หน่วย',
                gramsPerUnit: item.gramsPerUnit,
                defaultQuantity: 1,
                category: guessFoodCategory(item.name),
                calories: item.unitNutrition.calories,
                protein: item.unitNutrition.protein,
                carbs: item.unitNutrition.carbs,
                fat: item.unitNutrition.fat,
                sugar: item.unitNutrition.sugar ?? null,
                sodium: item.unitNutrition.sodium ?? null,
                favorite: false,
                createdAt: now
              });
            }
          });
          libOps = assignDeterministicImportIds(libPayloads, {
            prefix: 'cfd',
            sourceIdentity: 'food_scan_library'
          }).map(entry => ({ type: 'create', collection: 'custom_foods', record: { ...entry.record, id: entry.id, schemaVersion: '1.0' } }));
        }

        const allOps = [...recordOps, ...libOps];
        if (allOps.length > 0) {
          await mutateFoodChunks(uid, allOps, epoch);
        }
        if (!isAuthEpochCurrent(epoch, uid)) return;

        if ($('#f-date', root) && $('#f-date', root).value !== date) {
          $('#f-date', root).value = date;
          watchDay();
        }
        if ($('#f-meal', root) && mealId) $('#f-meal', root).value = mealId;
        setFoodScanStatus('', 'busy');
        m.close();
        if (allOps.length === 0) {
          toast(`มีรายการทั้งหมด ${skippedExisting} รายการอยู่แล้วใน${meal}`);
        } else {
          toast(`บันทึก ${recordOps.length} รายการลง${meal}แล้ว${libOps.length ? ` · เพิ่มเข้าคลัง ${libOps.length} เมนู` : ''}${skippedExisting ? ` · ข้ามซ้ำ ${skippedExisting} รายการ` : ''}`);
        }
      } catch (err) {
        if (isSessionTransitionError(err)) return;
        btn.disabled = false;
        btn.innerHTML = `${iconSvg('check', { size: 15 })} บันทึก`;
        toast('บันทึกไม่สำเร็จ: ' + err.message, 'err');
      } finally {
        if (m.el?.isConnected && btn?.isConnected) {
          btn.disabled = false;
          btn.innerHTML = `${iconSvg('check', { size: 15 })} บันทึก`;
        }
      }
    });
  });
}

async function onScanFiles(e, mode) {
  const uid = state.uid;
  const epoch = getAuthEpoch();
  const isCurrentSession = () => Boolean(uid) && isAuthEpochCurrent(epoch, uid);
  if (!isCurrentSession()) return;
  const files = [...(e.target.files || [])];
  e.target.value = '';
  if (!files.length) return;

  const previewUrls = files.map(file => {
    try { return URL.createObjectURL(file); } catch { return ''; }
  });
  const revokeAllPreviews = () => {
    previewUrls.forEach(url => {
      if (url) {
        try { URL.revokeObjectURL(url); } catch {}
      }
    });
  };

  const busyLabel = mode === 'barcode' ? 'กำลังอ่านบาร์โค้ด' : 'กำลังอ่านฉลาก';
  const initMsg = formatImageProgress(busyLabel, { total: files.length, activeIndex: 1, completed: 0, percent: 0 });
  setFoodScanStatus(initMsg, 'busy', { current: 1, total: files.length, percent: 0 });
  try {
    const { results, errors } = await runImageBatch(
      files,
      (file, _idx, opts) => (mode === 'barcode' ? scanBarcodeFile(file, opts) : scanLabelFile(file, opts)),
      info => {
        if (!isCurrentSession()) return;
        const cleanStage = String(info.stageText || '').replace(/[.…]+$/, '').trim();
        const msg = cleanStage
          ? `อัปโหลด ${info.total} รูป · ${cleanStage} ${info.activeIndex}/${info.total} (${info.percent}%)…`
          : formatImageProgress(busyLabel, info);
        setFoodScanStatus(msg, 'busy', {
          current: info.activeIndex,
          total: info.total,
          percent: info.percent
        });
      },
      { concurrency: mode === 'barcode' ? 2 : 1 }
    );
    if (!isCurrentSession()) {
      revokeAllPreviews();
      return;
    }
    if (!results.length && errors.length) {
      revokeAllPreviews();
      const nextFallback = mode === 'label' ? 'barcode' : 'label';
      const fallbackMsg = `${errors[0].message}${lastScanDrafts.length ? ' · ผลสแกนก่อนหน้ายังคงเก็บไว้' : ''}`;
      setFoodScanStatus(fallbackMsg, 'err', { fallbackMode: nextFallback });
      return toast(errors[0].message, 'err');
    }
    results.forEach(r => { r.previewUrl = previewUrls[r.index] || ''; });
    // WP3.6: เก็บผลลัพธ์ก่อนหน้าไว้ ไม่ล้างทับเมื่อผู้ใช้ลองวิธีที่สอง (Barcode ↔ OCR)
    lastScanDrafts = [...lastScanDrafts.filter(prev => prev.previewUrl !== ''), ...results].slice(-12);
    const hasBarcodeNotFound = results.some(r => r.data?.notFound);
    setFoodScanStatus(
      hasBarcodeNotFound
        ? `อ่านบาร์โค้ดได้แล้ว แต่ยังไม่พบข้อมูลสินค้า — ลองอ่านฉลาก (OCR) หรือกรอกข้อมูลเองได้`
        : `✓ ประมวลผลครบ ${files.length}/${files.length} รูป (สำเร็จ ${results.length}) — ตรวจสอบและบันทึก`,
      hasBarcodeNotFound ? 'warn' : 'ok',
      {
        current: files.length,
        total: files.length,
        percent: 100,
        ...(hasBarcodeNotFound && {
          fallbackMode: 'label',
          prefill: results.find(r => r.data?.notFound)?.data || {}
        })
      }
    );
    openBatchFoodScanModal(results, errors, revokeAllPreviews);
  } catch (err) {
    revokeAllPreviews();
    if (!isCurrentSession()) return;
    const msg = explainGeminiError(err);
    setFoodScanStatus(msg, 'err', { fallbackMode: mode === 'label' ? 'barcode' : 'label' });
    toast(msg, 'err');
  }
}


// ---------- Custom food library ----------
export function openLibrary(onPick) {
  const meals = getMeals();
  const currentMealId = $('#f-meal', root)?.value || meals[0]?.id || '';
  const m = openModal(`
    <div class="flex justify-between items-center gap-2 mb-3">
      <h3 class="font-bold text-lg text-slate-800 inline-flex items-center gap-2">${iconSvg('book', { size: 18, className: 'text-brand' })}<span>คลังอาหารของฉัน</span></h3>
      <button data-close type="button" class="tm-modal-close shrink-0" aria-label="ปิด">${iconSvg('close', { size: 18 })}</button>
    </div>
    <div class="flex flex-col sm:flex-row gap-2 mb-3">
      <input id="lib-q" class="input min-h-[44px] flex-1" aria-label="ค้นหาชื่อเมนูหรือยี่ห้อ" placeholder="ค้นหาชื่อเมนูหรือยี่ห้อ...">
      <select id="lib-category" class="input min-h-[44px] sm:max-w-52" aria-label="กรองตามหมวดหมู่"><option value="">ทุกหมวดหมู่</option>${categoryNames.map(c => `<option>${esc(c)}</option>`).join('')}</select>
      <button id="lib-add" type="button" class="btn btn-primary min-h-[44px] justify-center whitespace-nowrap">${iconSvg('plus', { size: 15 })} เพิ่มเมนู</button>
    </div>
    <div id="lib-bulk" class="space-y-2 mb-3 rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-xs">
      <div class="flex flex-wrap items-center gap-2">
        <label class="inline-flex items-center gap-2 min-h-[44px] cursor-pointer font-medium text-slate-700"><input id="lib-select-visible" type="checkbox" class="w-4 h-4 accent-brand"> เลือกทั้งหมดที่แสดง (<span id="lib-visible-count">0</span>)</label>
        <span class="text-slate-500">เลือกแล้ว <b id="lib-selected-count">0</b></span>
        <div class="flex flex-wrap items-center gap-1.5 ml-auto">
          <select id="lib-add-meal" class="input !w-auto min-w-[8rem] min-h-[44px] !pl-3 !pr-8 text-xs" aria-label="มื้ออาหารที่จะเพิ่ม">${meals.map(x => `<option value="${esc(x.id)}" ${x.id === currentMealId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
          <button id="lib-add-to-meal" type="button" class="btn btn-primary min-h-[44px] px-3 py-1.5 text-xs font-semibold" disabled>${iconSvg('plus', { size: 13 })} เพิ่มลงมื้อ</button>
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/80">
        <select id="lib-bulk-category" class="input !w-auto min-w-36 min-h-[44px] !pr-8 text-xs" aria-label="เลือกหมวดหมู่ใหม่สำหรับเมนูที่เลือก"><option value="">เปลี่ยนหมวดหมู่ (เมนูของฉัน)</option>${categoryNames.map(c => `<option>${esc(c)}</option>`).join('')}</select>
        <button id="lib-change-category" type="button" class="btn btn-ghost min-h-[44px] px-3 py-1.5 text-xs" disabled>แก้หมวดหมู่</button>
        <button id="lib-delete-selected" type="button" class="btn btn-ghost min-h-[44px] px-3 py-1.5 text-xs text-rose-700" disabled>ลบที่เลือก</button>
      </div>
    </div>
    <div class="hidden md:grid md:grid-cols-[auto_minmax(0,1.7fr)_minmax(0,0.9fr)_minmax(0,0.8fr)_minmax(0,1.25fr)_auto] gap-3 px-3 py-2 text-xs font-semibold text-slate-500 bg-slate-50 border border-slate-200 rounded-t-xl">
      <span class="w-4"></span><span>ชื่อเมนู</span><span>หมวด / ยี่ห้อ</span><span>หน่วย</span><span>พลังงาน &amp; สารอาหาร</span><span class="text-right">จัดการ</span>
    </div>
    <div id="lib-list" class="space-y-2 md:space-y-0 md:border-x md:border-b md:border-slate-200 md:rounded-b-xl md:divide-y md:divide-slate-100 max-h-[50vh] overflow-y-auto"></div>`, { size: 'xl' });
  const selected = new Set();
  const matches = p => {
    if (!label(p).toLowerCase().includes($('#lib-q', m.el).value.toLowerCase())) return false;
    if ($('#lib-category', m.el).value && (p.category || guessFoodCategory(p.name)) !== $('#lib-category', m.el).value) return false;
    return true;
  };
  const visibleItems = () => getPresets().filter(matches);
  const render = () => {
    const presets = visibleItems();
    const customSelectedCount = state.customFoods.filter(f => selected.has(f.id)).length;
    const bulkCategoryVal = Boolean($('#lib-bulk-category', m.el).value);
    const allVisibleSelected = presets.length > 0 && presets.every(p => selected.has(p.id));
    $('#lib-select-visible', m.el).checked = allVisibleSelected;
    $('#lib-select-visible', m.el).disabled = presets.length === 0;
    $('#lib-visible-count', m.el).textContent = presets.length;
    $('#lib-selected-count', m.el).textContent = selected.size;
    $('#lib-add-to-meal', m.el).disabled = selected.size === 0;
    $('#lib-delete-selected', m.el).disabled = customSelectedCount === 0 || bulkCategoryVal;
    $('#lib-change-category', m.el).disabled = customSelectedCount === 0 || !bulkCategoryVal;
    $('#lib-list', m.el).innerHTML = presets.map((p, i) => {
      const catText = p.category || guessFoodCategory(p.name);
      const brandAndCat = [p.brand, catText].filter(Boolean).join(' · ');
      const nutritionText = `${p.calories} kcal · P ${p.protein ?? '-'} · C ${p.carbs ?? '-'} · F ${p.fat ?? '-'}${p.sugar != null ? ' · น้ำตาล ' + p.sugar : ''}${p.sodium != null ? ' · Na ' + p.sodium : ''}`;
      return `
      <div class="food-library-item rounded-xl border border-slate-200 bg-white p-3 space-y-2.5 md:space-y-0 md:rounded-none md:border-0 md:grid md:grid-cols-[auto_minmax(0,1.7fr)_minmax(0,0.9fr)_minmax(0,0.8fr)_minmax(0,1.25fr)_auto] md:items-center md:gap-3">
        <div class="flex items-start gap-2.5 min-w-0 md:contents">
          <input type="checkbox" class="lib-select w-4 h-4 mt-1 md:mt-0 shrink-0 accent-brand" data-select="${esc(p.id)}" aria-label="เลือก ${esc(label(p))}" ${selected.has(p.id) ? 'checked' : ''}>
          <div class="min-w-0 flex-1">
            <p class="text-sm font-semibold text-slate-800 truncate">${p.favorite ? '<span class="text-amber-500 mr-1" aria-label="โปรด">★</span>' : ''}${esc(p.name)}</p>
            <p class="text-xs text-slate-500 md:hidden">${esc(brandAndCat)} · ${esc(p.unit || 'หน่วย')}</p>
            <p class="text-xs text-slate-600 tabular-nums md:hidden mt-0.5">${esc(nutritionText)}</p>
          </div>
          <div class="hidden md:block min-w-0 text-xs text-slate-600 truncate">${esc(brandAndCat)}</div>
          <div class="hidden md:block min-w-0 text-xs text-slate-700 font-medium truncate">${esc(p.unit || 'หน่วย')}</div>
          <div class="hidden md:block min-w-0 text-xs text-slate-600 tabular-nums truncate">${esc(nutritionText)}</div>
        </div>
        <div class="flex flex-wrap items-center gap-1.5 md:justify-end">
          <button type="button" data-pick="${i}" class="btn btn-primary min-h-[44px] px-3.5 py-1.5 text-xs">เลือก</button>
          ${p.custom
            ? `${p.hiwpinto ? `<button type="button" data-hp="${esc(p.id)}" class="btn btn-ghost min-h-[44px] px-3 py-1.5 text-xs">ปรับข้าว</button>` : ''}<button type="button" data-fav="${esc(p.id)}" class="tm-food-action-btn is-fav ${p.favorite ? 'is-active' : ''}" aria-label="โปรด">${iconSvg('star', { size: 15 })}</button><button type="button" data-edit="${esc(p.id)}" class="tm-food-action-btn" aria-label="แก้ไข ${esc(p.name)}">${iconSvg('edit-square', { size: 15 })}<span>แก้ไข</span></button><button type="button" data-rm="${esc(p.id)}" class="tm-food-action-btn is-del" aria-label="ลบ ${esc(p.name)}">${iconSvg('trash', { size: 15 })}<span>ลบ</span></button>`
            : `<button type="button" data-fav-default="${esc(p.id)}" class="tm-food-action-btn is-fav ${p.favorite ? 'is-active' : ''}" aria-label="โปรด">${iconSvg('star', { size: 15 })}</button>`}
        </div>
      </div>`;
    }).join('') || '<p class="text-sm text-slate-500 py-6 text-center">ไม่พบรายการที่ตรงกับเงื่อนไข</p>';
  };
  $('#lib-q', m.el).addEventListener('input', render);
  $('#lib-category', m.el).addEventListener('change', render);
  $('#lib-add', m.el).addEventListener('click', () => openFoodEditor({}));
  $('#lib-select-visible', m.el).addEventListener('change', e => {
    visibleItems().forEach(p => e.target.checked ? selected.add(p.id) : selected.delete(p.id));
    render();
  });
  $('#lib-add-to-meal', m.el).addEventListener('click', async () => {
    if (!m.isSessionCurrent()) {
      m.close();
      return;
    }
    if (guardPreviewWrite('การเพิ่มหลายเมนูจากคลัง')) return;
    const picked = getPresets().filter(p => selected.has(p.id));
    if (!picked.length || !state.uid) return;
    const uid = state.uid;
    const epoch = getAuthEpoch();
    const date = $('#f-date', root)?.value || localDateStr();
    const mealSel = $('#lib-add-meal', m.el);
    const mealId = mealSel.value;
    const meal = mealSel.selectedOptions[0]?.textContent || '';
    const btn = $('#lib-add-to-meal', m.el);
    await foodSubmitLock.run('lib-add-to-meal', async () => {
      btn.disabled = true;
      try {
        const now = new Date();
        const ops = picked.map(p => {
          const qty = p.defaultQuantity ?? 1;
          const unitNutrition = {
            calories: p.calories || 0,
            protein: p.protein ?? 0,
            carbs: p.carbs ?? 0,
            fat: p.fat ?? 0,
            sugar: p.sugar ?? null,
            sodium: p.sodium ?? null
          };
          const rec = {
            date,
            mealId,
            meal,
            ...(p.custom && p.id && { customFoodId: p.id }),
            name: foodLogName(p.name),
            quantity: qty,
            portionUnit: p.unit || 'หน่วย',
            ...(Number.isFinite(p.gramsPerUnit) && { gramsPerUnit: p.gramsPerUnit }),
            unitNutrition,
            calories: Math.round(unitNutrition.calories * qty),
            protein: round1(unitNutrition.protein * qty),
            carbs: round1(unitNutrition.carbs * qty),
            fat: round1(unitNutrition.fat * qty),
            createdAt: now
          };
          if (unitNutrition.sugar !== null) rec.sugar = round1(unitNutrition.sugar * qty);
          if (unitNutrition.sodium !== null) rec.sodium = Math.round(unitNutrition.sodium * qty);
          return { type: 'create', collection: 'food_records', record: { ...rec, id: crypto.randomUUID(), schemaVersion: '1.0' } };
        });
        await mutateFoodChunks(uid, ops, epoch);
        if (!isAuthEpochCurrent(epoch, uid)) return;
        if ($('#f-meal', root) && mealId) $('#f-meal', root).value = mealId;
        m.close();
        toast(`เพิ่ม ${picked.length} เมนูลง${meal}แล้ว`);
      } catch (err) {
        if (isSessionTransitionError(err)) return;
        toast('เพิ่มเมนูไม่สำเร็จ: ' + err.message, 'err');
      } finally {
        if (m.el?.isConnected && btn?.isConnected) btn.disabled = false;
      }
    });
  });
  $('#lib-bulk-category', m.el).addEventListener('change', render);
  $('#lib-change-category', m.el).addEventListener('click', async () => {
    if (!m.isSessionCurrent()) {
      m.close();
      return;
    }
    if (guardPreviewWrite('การเปลี่ยนหมวดหมู่หลายรายการ')) return;
    if (!state.uid) return;
    const category = $('#lib-bulk-category', m.el).value, foods = state.customFoods.filter(f => selected.has(f.id));
    if (!category || !foods.length) return;
    const ok = await confirmDialog({
      title: 'เปลี่ยนหมวดหมู่หลายรายการ?',
      message: `เปลี่ยนหมวดหมู่ของ ${foods.length} เมนูที่เลือกเป็น “${category}” หรือไม่?`,
      confirmText: 'เปลี่ยนหมวดหมู่',
      cancelText: 'ยกเลิก',
      danger: false
    });
    if (!ok || !m.isSessionCurrent() || !state.uid) return;
    const uid = state.uid;
    const epoch = getAuthEpoch();
    const catBtn = $('#lib-change-category', m.el);
    await foodSubmitLock.run('lib-change-category', async () => {
      if (catBtn) catBtn.disabled = true;
      try {
        const ops = foods.map(f => ({ type: 'update', collection: 'custom_foods', id: f.id, patch: { category } }));
        await mutateFoodChunks(uid, ops, epoch);
        if (!isAuthEpochCurrent(epoch, uid)) return;
        selected.clear();
        $('#lib-bulk-category', m.el).value = '';
        toast(`เปลี่ยนหมวดหมู่ให้ ${foods.length} เมนูแล้ว`);
        render();
      } catch (err) {
        if (isSessionTransitionError(err)) return;
        toast('เปลี่ยนหมวดหมู่ไม่สำเร็จ: ' + err.message, 'err');
      } finally {
        if (m.el?.isConnected && catBtn?.isConnected) catBtn.disabled = false;
      }
    });
  });
  $('#lib-delete-selected', m.el).addEventListener('click', async () => {
    if (!m.isSessionCurrent()) {
      m.close();
      return;
    }
    if (guardPreviewWrite('การลบเมนูหลายรายการ')) return;
    if (!state.uid) return;
    const foods = state.customFoods.filter(f => selected.has(f.id));
    if (!foods.length) return;
    const names = foods.slice(0, 5).map(f => `• ${f.name}`).join('\n');
    const more = foods.length > 5 ? `\nและอีก ${foods.length - 5} เมนู` : '';
    const impact = buildCustomFoodDeleteImpact(foods, items);
    const impactMsg = impact.lines.length ? `\n\nผลกระทบที่เกี่ยวข้อง:\n${impact.lines.join('\n')}` : '';
    const ok = await confirmDialog({
      title: 'ลบเมนูที่เลือกออกจากคลัง?',
      message: `ลบเมนูที่เลือก ${foods.length} รายการออกจากคลังถาวร?\n\n${names}${more}${impactMsg}`,
      confirmText: 'ลบเมนูที่เลือก',
      cancelText: 'ยกเลิก',
      danger: true
    });
    if (!ok || !m.isSessionCurrent() || !state.uid) return;
    const uid = state.uid;
    const epoch = getAuthEpoch();
    const delBtn = $('#lib-delete-selected', m.el);
    await foodSubmitLock.run('lib-delete-selected', async () => {
      if (delBtn) delBtn.disabled = true;
      try {
        const ops = foods.map(f => ({ type: 'delete', collection: 'custom_foods', id: f.id }));
        await mutateFoodChunks(uid, ops, epoch);
        if (!isAuthEpochCurrent(epoch, uid)) return;
        foods.forEach(f => selected.delete(f.id));
        toast(`ลบ ${foods.length} เมนูแล้ว`);
        render();
      } catch (err) {
        if (isSessionTransitionError(err)) return;
        toast('ลบเมนูไม่สำเร็จ: ' + err.message, 'err');
        render();
      } finally {
        if (m.el?.isConnected && delBtn?.isConnected) delBtn.disabled = false;
      }
    });
  });
  m.el.addEventListener('change', e => {
    const input = e.target.closest('[data-select]');
    if (!input) return;
    input.checked ? selected.add(input.dataset.select) : selected.delete(input.dataset.select);
    render();
  });
  m.el.addEventListener('click', async e => {
    if (!m.isSessionCurrent()) {
      m.close();
      return;
    }
    const b = e.target.closest('button'); if (!b) return;
    const list = visibleItems();
    if (b.dataset.pick !== undefined) { onPick(list[+b.dataset.pick]); m.close(); }
    else if (b.dataset.hp) openHiwpintoCalculator(state.customFoods.find(f => f.id === b.dataset.hp));
    else if (b.dataset.hideDefault) {
      const hidden = hiddenBuiltins(); hidden.add(b.dataset.hideDefault);
      localStorage.setItem(HIDDEN_BUILTINS_KEY, JSON.stringify([...hidden])); refreshDatalist(); render();
    }
    else if (b.dataset.favDefault) {
      const favorites = builtinFavorites();
      favorites.has(b.dataset.favDefault) ? favorites.delete(b.dataset.favDefault) : favorites.add(b.dataset.favDefault);
      localStorage.setItem(BUILTIN_FAV_KEY, JSON.stringify([...favorites])); render();
    }
    else if (b.dataset.edit) openFoodEditor({ id: b.dataset.edit, prefill: state.customFoods.find(f => f.id === b.dataset.edit) });
    else if (b.dataset.fav) {
      if (guardPreviewWrite('การบันทึกรายการโปรด')) return;
      const f = state.customFoods.find(x => x.id === b.dataset.fav);
      if (f) {
        await foodSubmitLock.run(`lib-fav:${f.id}`, async () => {
          b.disabled = true;
          try {
            await updateCustomFood(m.uid, f.id, { favorite: !f.favorite });
            if (m.isSessionCurrent()) render();
          } catch (err) {
            if (isAuthEpochCurrent(m.epoch, m.uid)) toast('อัปเดตรายการโปรดไม่สำเร็จ: ' + err.message, 'err');
          } finally {
            if (b.isConnected) b.disabled = false;
          }
        });
      }
    }
    else if (b.dataset.rm) {
      if (guardPreviewWrite('การลบเมนูออกจากคลัง')) return;
      const uid = state.uid;
      const epoch = getAuthEpoch();
      if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
      const rmId = b.dataset.rm;
      const targetFood = state.customFoods.find(f => f.id === rmId);
      const impact = buildCustomFoodDeleteImpact(targetFood ? [targetFood] : [], items);
      const impactMsg = impact.lines.length ? `\n\nผลกระทบที่เกี่ยวข้อง:\n${impact.lines.join('\n')}` : '';
      const ok = await confirmDialog({
        title: `ลบเมนู${targetFood?.name ? ` “${targetFood.name}”` : ''} ออกจากคลัง?`,
        message: `ต้องการลบ${targetFood?.name ? ` “${targetFood.name}”` : 'เมนูนี้'}ออกจากคลังอาหารหรือไม่?${impactMsg}`,
        confirmText: 'ลบเมนู',
        cancelText: 'ยกเลิก',
        danger: true
      });
      if (!ok || !isAuthEpochCurrent(epoch, uid)) return;
      await foodSubmitLock.run(`lib-rm:${rmId}`, async () => {
        b.disabled = true;
        try {
          await deleteCustomFood(uid, rmId);
          if (!isAuthEpochCurrent(epoch, uid)) return;
          selected.delete(rmId);
          render();
        } catch (err) {
          if (isAuthEpochCurrent(epoch, uid)) toast('ลบเมนูไม่สำเร็จ: ' + err.message, 'err');
        } finally {
          if (b.isConnected) b.disabled = false;
        }
      });
    }
  });
  on('customFoods', () => {
    if (!m.el.isConnected) return;
    const allIds = new Set(getPresets().map(f => f.id));
    selected.forEach(id => { if (!allIds.has(id)) selected.delete(id); });
    render();
  });
  render();
}

function renderFoodBulkPreview(container, { items: parsedItems, errors }) {
  if (!parsedItems.length && !errors.length) {
    container.innerHTML = '<p class="text-xs text-slate-500 text-center py-3">วางข้อความด้านบนเพื่อดูตารางตัวอย่างแบบเรียลไทม์ (ไม่ใช้ AI)</p>';
    return;
  }
  const totals = parsedItems.reduce((a, r) => ({
    kcal: a.kcal + r.calories,
    p: a.p + r.protein,
    c: a.c + r.carbs,
    f: a.f + r.fat,
    sugar: a.sugar + (r.sugar ?? 0),
    sodium: a.sodium + (r.sodium ?? 0),
    hasSugar: a.hasSugar || r.sugar != null,
    hasSodium: a.hasSodium || r.sodium != null
  }), { kcal: 0, p: 0, c: 0, f: 0, sugar: 0, sodium: 0, hasSugar: false, hasSodium: false });
  const errHtml = errors.length
    ? `<div class="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700 space-y-1 mb-2">${errors.map(e => `<p>• ${esc(e.error)}</p>`).join('')}</div>`
    : '';
  const extraTotals = `${totals.hasSugar ? ` · น้ำตาล ${round1(totals.sugar)}g` : ''}${totals.hasSodium ? ` · Na ${Math.round(totals.sodium)}mg` : ''}`;
  const tableHtml = parsedItems.length
    ? `<div class="rounded-xl border border-slate-200 overflow-x-auto">
        <div class="bg-lav-soft/40 px-3 py-1.5 text-xs font-semibold text-brand-dark flex flex-wrap justify-between gap-2 tabular-nums">
          <span>แปลงได้ ${parsedItems.length} รายการ</span>
          <span>รวม ${Math.round(totals.kcal)} kcal · P ${round1(totals.p)}g · C ${round1(totals.c)}g · F ${round1(totals.f)}g${extraTotals}</span>
        </div>
        <table class="w-full text-xs text-left">
          <thead class="bg-slate-50 text-slate-600"><tr><th class="p-2">ชื่อเมนู</th><th class="p-2">ปริมาณ</th><th class="p-2 text-right">kcal</th><th class="p-2 text-right">P</th><th class="p-2 text-right">C</th><th class="p-2 text-right">F</th><th class="p-2 text-right">น้ำตาล</th><th class="p-2 text-right">Na</th></tr></thead>
          <tbody class="divide-y divide-slate-100 tabular-nums">${parsedItems.map(r => `
            <tr><td class="p-2 font-medium text-slate-800">${esc(r.name)}</td><td class="p-2 text-slate-500">${esc(r.amountDisplay)}</td><td class="p-2 text-right font-semibold">${esc(r.calories)}</td><td class="p-2 text-right">${esc(r.protein)}</td><td class="p-2 text-right">${esc(r.carbs)}</td><td class="p-2 text-right">${esc(r.fat)}</td><td class="p-2 text-right">${r.sugar != null ? esc(r.sugar) : '—'}</td><td class="p-2 text-right">${r.sodium != null ? esc(r.sodium) : '—'}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>`
    : '';
  container.innerHTML = errHtml + tableHtml;
}

function openQuickBulkFoodLog() {
  const defaultDate = $('#f-date', root)?.value || localDateStr();
  const meals = getMeals();
  const currentMealId = $('#f-meal', root)?.value || meals[0]?.id || '';
  const sampleText = [
    'ยำวุ้นเส้นหมูสับ 1 จาน 280 kcal / P17 / C32 / F10',
    'ข้าวสวย 1.5 ทัพพี 200 kcal / P4 / C44 / F0',
    'อกไก่ต้ม 200 กรัม 330 kcal / P62 / C0 / F7',
    'อเมริกาโน่เย็น 15 kcal / P0 / C3 / F0'
  ].join('\n');

  const m = openModal(`
    <div class="flex justify-between items-center mb-3"><h3 class="font-bold text-lg text-slate-800 inline-flex items-center gap-1.5">${iconSvg('zap', { size: 17, className: 'text-brand' })}<span>เพิ่มอาหารหลายเมนูพร้อมกัน</span></h3><button data-close type="button" class="tm-modal-close shrink-0" aria-label="ปิด">${iconSvg('close', { size: 18 })}</button></div>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3">
      <div><label class="lbl" for="qb-date">วันที่บันทึก</label><input id="qb-date" type="date" class="input min-h-[44px]" value="${esc(defaultDate)}"></div>
      <div><label class="lbl" for="qb-meal">มื้ออาหาร</label><select id="qb-meal" class="input min-h-[44px]">${meals.map(x => `<option value="${esc(x.id)}" ${x.id === currentMealId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
    </div>
    <div class="rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-xs text-slate-600 mb-2 space-y-1">
      <p class="font-semibold text-slate-700">วาง 1 บรรทัดต่อ 1 เมนู (แปลงทันทีในเครื่อง ไม่เรียก AI):</p>
      <p class="font-mono text-[11px] text-slate-500">ยำวุ้นเส้นหมูสับ 1 จาน 280 kcal / P17 / C32 / F10 / น้ำตาล 6g / Na 450mg</p>
      <p class="font-mono text-[11px] text-slate-500">ไก่ป๊อปสไปซี่ 1 ที่ ⇥ 380 ⇥ 20 g ⇥ 35 g ⇥ 18 g</p>
      <p class="text-[11px] text-slate-500">รองรับคัดลอกจากตาราง Excel/Google Sheets (5, 7 หรือ 9 คอลัมน์รวม น้ำตาล/โซเดียม), ทศนิยม (0.5 จาน, 1.5 ทัพพี, 200 กรัม), ไม่มีหน่วย, และค่ามาโครขาดเป็น 0</p>
    </div>
    <div class="flex items-center justify-between mb-1">
      <label class="lbl !mb-0" for="qb-input">ข้อความรายการอาหาร</label>
      <button id="qb-sample" type="button" class="text-xs text-brand font-semibold underline min-h-[44px] px-2 inline-flex items-center">ใส่ตัวอย่าง</button>
    </div>
    <textarea id="qb-input" class="input min-h-36 font-mono text-xs" placeholder="วางรายการอาหารหลายบรรทัดที่นี่..." spellcheck="false"></textarea>
    <div id="qb-preview" class="mt-3 max-h-60 overflow-y-auto"></div>
    <label class="flex items-center gap-2 text-xs text-slate-600 min-h-[44px] mt-2 cursor-pointer"><input id="qb-save-lib" type="checkbox" class="w-4 h-4 accent-brand"> บันทึกเมนูที่ยังไม่มีเข้า "คลังอาหารของฉัน" ด้วย</label>
    <div class="flex justify-end gap-2 mt-3">
      <button data-close type="button" class="btn btn-ghost min-h-[44px]">ยกเลิก</button>
      <button id="qb-save" type="button" class="btn btn-primary min-h-[44px]" disabled>${iconSvg('check', { size: 15 })} บันทึกเข้ามื้ออาหาร</button>
    </div>
  `, { wide: true });

  let parsed = { items: [], errors: [] };
  const updatePreview = () => {
    parsed = parseBulkFoodText($('#qb-input', m.el).value);
    renderFoodBulkPreview($('#qb-preview', m.el), parsed);
    const saveBtn = $('#qb-save', m.el);
    saveBtn.disabled = parsed.items.length === 0 || parsed.errors.length > 0;
    saveBtn.innerHTML = `${iconSvg('check', { size: 15 })} ${parsed.items.length ? `บันทึก ${parsed.items.length} รายการเข้ามื้อ` : 'บันทึกเข้ามื้ออาหาร'}`;
  };
  $('#qb-input', m.el).addEventListener('input', updatePreview);
  $('#qb-sample', m.el).addEventListener('click', () => {
    $('#qb-input', m.el).value = sampleText;
    updatePreview();
  });
  updatePreview();

  $('#qb-save', m.el).addEventListener('click', async () => {
    if (!m.isSessionCurrent()) {
      m.close();
      return;
    }
    if (guardPreviewWrite('การเพิ่มอาหารหลายเมนู')) return;
    const date = $('#qb-date', m.el).value;
    const mealSel = $('#qb-meal', m.el);
    const mealId = mealSel.value;
    const meal = mealSel.selectedOptions[0]?.textContent || '';
    if (!isValidCalendarDate(date)) return toast('กรุณาเลือกวันที่ให้ถูกต้อง', 'err');
    if (!mealId || !parsed.items.length || parsed.errors.length) return;
    if (!state.uid) return toast('กรุณาเข้าสู่ระบบก่อน', 'err');
    const uid = state.uid;
    const epoch = getAuthEpoch();
    const saveBtn = $('#qb-save', m.el);
    await foodSubmitLock.run('qb-save', async () => {
      saveBtn.disabled = true;
      saveBtn.textContent = 'กำลังบันทึก…';
      try {
        const now = new Date();
        const libraryCatalog = [...state.customFoods, ...DEFAULT_PRESETS];
        const resolvedLibUpdates = [];
        const resolvedLibCreates = [];
        const linkedByKey = new Map();
        if ($('#qb-save-lib', m.el).checked) {
          const seenKeys = new Set();
          for (let i = 0; i < parsed.items.length; i++) {
            const item = parsed.items[i];
            const key = normFoodKey(item.name);
            if (seenKeys.has(key)) continue;
            seenKeys.add(key);
            const matches = findSimilarFoods(item.name, libraryCatalog);
            if (matches.allMatches.length > 0) {
              const choice = await resolveDuplicateFoodDialog({
                candidate: item.libraryRecord,
                exactMatches: matches.exactMatches,
                similarMatches: matches.similarMatches
              });
              if (!isAuthEpochCurrent(epoch, uid) || choice.action === 'cancel') return;
              if (choice.action === 'use-existing' && choice.target) {
                linkedByKey.set(key, { mode: 'use-existing', food: choice.target });
                continue;
              }
              if (choice.action === 'update-existing' && choice.target?.custom && choice.target?.id) {
                resolvedLibUpdates.push({
                  type: 'update',
                  collection: 'custom_foods',
                  id: choice.target.id,
                  patch: {
                    ...item.libraryRecord,
                    sugar: item.libraryRecord.sugar ?? null,
                    sodium: item.libraryRecord.sodium ?? null,
                    updatedAt: now
                  }
                });
                linkedByKey.set(key, { mode: 'update-existing', food: { ...choice.target, ...item.libraryRecord, id: choice.target.id, custom: true } });
                continue;
              }
            }
            resolvedLibCreates.push({
              ...item.libraryRecord,
              sugar: item.libraryRecord.sugar ?? null,
              sodium: item.libraryRecord.sodium ?? null,
              createdAt: now
            });
          }
        }

        const libCreateEntries = assignDeterministicImportIds(resolvedLibCreates, {
          prefix: 'cfd',
          sourceIdentity: 'food_quick_bulk_library'
        });
        const libOps = [
          ...libCreateEntries.map(entry => ({ type: 'create', collection: 'custom_foods', record: { ...entry.record, id: entry.id, schemaVersion: '1.0' } })),
          ...resolvedLibUpdates
        ];

        const foodPayloads = parsed.items.map(item => {
          const key = normFoodKey(item.name);
          const link = linkedByKey.get(key);
          const useExisting = link?.mode === 'use-existing' ? link.food : null;
          const createdMatch = !link ? libCreateEntries.find(e => normFoodKey(e.record.name) === key) : null;
          const customFoodId = (link?.food?.custom && link?.food?.id) ? link.food.id : (createdMatch?.id || null);

          if (useExisting) {
            const qty = item.quantity || 1;
            const uCal = Number(useExisting.calories) || 0;
            const uP = Number(useExisting.protein) || 0;
            const uC = Number(useExisting.carbs) || 0;
            const uF = Number(useExisting.fat) || 0;
            const uSugar = useExisting.sugar != null ? Number(useExisting.sugar) : null;
            const uSodium = useExisting.sodium != null ? Number(useExisting.sodium) : null;
            return {
              date,
              mealId,
              meal,
              ...(customFoodId && { customFoodId }),
              name: useExisting.name,
              quantity: qty,
              portionUnit: useExisting.unit || item.portionUnit,
              ...(Number.isFinite(useExisting.gramsPerUnit) && { gramsPerUnit: useExisting.gramsPerUnit }),
              unitNutrition: {
                calories: uCal,
                protein: uP,
                carbs: uC,
                fat: uF,
                ...(uSugar !== null && { sugar: uSugar }),
                ...(uSodium !== null && { sodium: uSodium })
              },
              calories: Math.round(uCal * qty),
              protein: round1(uP * qty),
              carbs: round1(uC * qty),
              fat: round1(uF * qty),
              ...(uSugar !== null && { sugar: round1(uSugar * qty) }),
              ...(uSodium !== null && { sodium: Math.round(uSodium * qty) }),
              createdAt: now
            };
          }

          return {
            date,
            mealId,
            meal,
            ...(customFoodId && { customFoodId }),
            name: link?.food ? link.food.name : item.name,
            quantity: item.quantity,
            portionUnit: item.portionUnit,
            ...(item.gramsPerUnit !== null && { gramsPerUnit: item.gramsPerUnit }),
            unitNutrition: {
              ...item.unitNutrition,
              ...(item.unitNutrition?.sugar != null && { sugar: item.unitNutrition.sugar }),
              ...(item.unitNutrition?.sodium != null && { sodium: item.unitNutrition.sodium })
            },
            calories: item.calories,
            protein: item.protein,
            carbs: item.carbs,
            fat: item.fat,
            ...(item.sugar != null && { sugar: item.sugar }),
            ...(item.sodium != null && { sodium: item.sodium }),
            createdAt: now
          };
        });

        const plan = planSafeImportWrites(foodPayloads, {
          prefix: 'fd',
          sourceIdentity: `food_quick_bulk:${date}:${mealId}`,
          existingDocs: items.filter(x => x.date === date && x.mealId === mealId)
        });
        const recordOps = plan.toWrite.map(entry => ({ type: 'create', collection: 'food_records', record: { ...entry.record, id: entry.id, schemaVersion: '1.0' } }));
        const skippedExisting = plan.toSkipExisting.length + plan.toSkipLegacy.length + plan.collisions.length;

        const allOps = [...recordOps, ...libOps];
        if (allOps.length > 0) {
          await mutateFoodChunks(uid, allOps, epoch);
        }
        if (!isAuthEpochCurrent(epoch, uid)) return;

        invalidateFoodHistoryCache(date);
        void ensureFoodHistoryLoaded(date, { force: true });
        if ($('#f-date', root) && $('#f-date', root).value !== date) {
          $('#f-date', root).value = date;
          watchDay();
        }
        m.close();
        if (allOps.length === 0) {
          toast(`มีเมนูทั้งหมด ${skippedExisting} รายการอยู่แล้วใน${meal}`);
        } else {
          toast(`บันทึก ${recordOps.length} เมนูลง${meal}แล้ว${libOps.length ? ` · อัปเดต/เพิ่มคลัง ${libOps.length} เมนู` : ''}${skippedExisting ? ` · ข้ามซ้ำ ${skippedExisting} รายการ` : ''}`);
        }
      } catch (error) {
        if (isSessionTransitionError(error)) return;
        toast('บันทึกไม่สำเร็จ: ' + error.message, 'err');
      } finally {
        if (m.el?.isConnected && saveBtn?.isConnected) {
          saveBtn.disabled = false;
          saveBtn.innerHTML = `${iconSvg('check', { size: 15 })} ${parsed.items.length ? `บันทึก ${parsed.items.length} รายการเข้ามื้อ` : 'บันทึกเข้ามื้ออาหาร'}`;
        }
      }
    });
  });
}
