import { doc } from 'firebase/firestore';
import { userCol } from './firestore.js';
import { createRecordRepository } from './repositories/recordRepository.js';
import { firestoreRecordStore } from './repositories/firestoreRecordStore.js';
import { state, getAuthEpoch, isAuthEpochCurrent, registerAccountResetHook } from './state.js';
import { createSubmitLock } from './batch.js';
import { bodyLatest } from './bodyStats.js';
import {
  findExerciseImage,
  getCachedExerciseImage,
  getExerciseImages,
  addExerciseImage,
  setPrimaryExerciseImage,
  removeExerciseImage
} from './exerciseMedia.js';
import {
  TYPES,
  SECTIONS,
  repLabel,
  INTENSITY,
  COMPLETION_STATUSES,
  EFFORT_LEVELS,
  WORKOUT_SYMPTOMS,
  NEXT_DAY_RECOVERIES,
  SORENESS_LEVELS,
  SORENESS_AREAS,
  effortLevelToSessionRpe,
  formatIntensityLabel,
  formatRecoveryLabel,
  formatSorenessLevelLabel,
  formatSorenessAreaLabel,
  formatWorkoutTypeLabel,
  formatWorkoutEvaluationParts,
  analyzeSorenessCorrelation,
  suggestWorkoutMetadata,
  summarizeSessionNextStep,
  isMainWorkoutSection,
  countMainCompletedSets,
  computeWorkoutTotalMinutes,
  buildWorkoutNotesText,
  summarizeWorkoutCollection,
  formatIntensityBreakdown,
  buildWeeklyWorkoutSummary,
  formatWeeklyWorkoutSummaryText,
  buildWorkoutCsvRows
} from './workoutConstants.js';
import { formatWorkoutTemplate, inferWorkoutType, parseWorkoutText, safeHttpUrl } from './workoutParser.js';
import {
  WORKOUT_PRESET_TEMPLATES,
  SHORT_WARMUP_ROUTINES,
  SHORT_COOLDOWN_ROUTINES
} from './workoutPresets.js';
import { $, $$, esc, fmtDate, isValidCalendarDate, localDateStr, addDays, toNum, toast, openModal, confirmDialog, mondayOf } from './util.js';
import { iconSvg } from './icons.js';
import { guardPreviewWrite } from './preview.js';
import { bindSwipeRows, buildWeekStripRange, centerStripPill, detailsToggleHtml } from './ui.js';
import { readQuickDefaults, saveQuickDefaults } from './quickCapture.js';

export { TYPES, SECTIONS, repLabel, INTENSITY } from './workoutConstants.js';

export function findExistingExerciseImage(name, {
  workouts = state.workouts || [],
  templates = state.templates || [],
  cachedLookup = getCachedExerciseImage
} = {}) {
  const target = String(name || '').trim().toLowerCase();
  if (!target) return '';

  const sortedWorkouts = (workouts || [])
    .slice()
    .sort((a, b) => String(b?.date || '').localeCompare(String(a?.date || '')));
  for (const w of sortedWorkouts) {
    for (const sec of ['main', 'warmup', 'cooldown']) {
      for (const r of (w?.sections?.[sec] || [])) {
        if (String(r?.name || '').trim().toLowerCase() === target) {
          const valid = safeHttpUrl(r?.imageUrl);
          if (valid) return valid;
        }
      }
    }
  }

  for (const t of (templates || [])) {
    for (const sec of ['main', 'warmup', 'cooldown']) {
      for (const r of (t?.sections?.[sec] || [])) {
        if (String(r?.name || '').trim().toLowerCase() === target) {
          const valid = safeHttpUrl(r?.imageUrl);
          if (valid) return valid;
        }
      }
    }
  }

  if (typeof cachedLookup === 'function') {
    const cached = cachedLookup(name);
    const valid = safeHttpUrl(cached?.url);
    if (valid) return valid;
  }

  return '';
}

export function getNextDayRecoveryTargets(workouts = [], selectedDate = '', today = localDateStr()) {
  if (!selectedDate || (today && selectedDate > today)) return [];
  const prevDate = addDays(selectedDate, -1);
  return (workouts || []).filter(w => w && w.date === prevDate && w.status !== 'planned');
}

export function buildShortRoutineRows(section, type = 'full', { imageLookup = findExistingExerciseImage } = {}) {
  const bank = section === 'warmup'
    ? SHORT_WARMUP_ROUTINES
    : section === 'cooldown'
      ? SHORT_COOLDOWN_ROUTINES
      : null;
  if (!bank) return [];
  const list = bank[type] || bank.full || bank.other || [];
  return list.map(item => {
    const imageUrl = typeof imageLookup === 'function' ? safeHttpUrl(imageLookup(item.name)) : '';
    return {
      ...blankRow(),
      name: item.name,
      imageUrl,
      sets: Math.max(1, Number(item.sets) || 1),
      reps: item.reps ?? 45,
      repUnit: item.repUnit || 'sec',
      perSide: Boolean(item.perSide),
      note: String(item.note || '')
    };
  });
}

export function appendUniqueRoutineRows(existingRows = [], templateRows = []) {
  const cleanExisting = (existingRows || []).filter(r => String(r?.name || '').trim());
  const seen = new Set(cleanExisting.map(r => String(r.name || '').trim().toLowerCase()));
  const additions = (templateRows || []).filter(r => {
    const key = String(r?.name || '').trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return {
    rows: [...cleanExisting, ...additions],
    addedCount: additions.length
  };
}
const HIDE_SHORT_ROUTINES_KEY = 'trackme_hide_short_routines_v1';

export function getHideShortRoutinesPref() {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(HIDE_SHORT_ROUTINES_KEY) === '1';
  } catch {
    return false;
  }
}

export function setHideShortRoutinesPref(hide) {
  try {
    if (typeof localStorage === 'undefined') return;
    if (hide) localStorage.setItem(HIDE_SHORT_ROUTINES_KEY, '1');
    else localStorage.removeItem(HIDE_SHORT_ROUTINES_KEY);
  } catch {}
}

export function findLibraryExerciseMatch(name, {
  workouts = state.workouts || [],
  templates = state.templates || []
} = {}) {
  const target = String(name || '').trim().toLowerCase();
  if (!target || target.length < 2) return null;
  const sortedWorkouts = (workouts || []).slice().sort((a, b) => String(b?.date || '').localeCompare(String(a?.date || '')));
  for (const w of sortedWorkouts) {
    for (const sec of ['main', 'warmup', 'cooldown']) {
      const hit = (w?.sections?.[sec] || []).find(r => String(r?.name || '').trim().toLowerCase() === target);
      if (hit) {
        return {
          ...hit,
          imageUrl: safeHttpUrl(hit.imageUrl),
          sourceLabel: w.title || formatWorkoutTypeLabel(w.type, w.typeLabel),
          sourceDate: w.date || ''
        };
      }
    }
  }
  for (const t of (templates || [])) {
    for (const sec of ['main', 'warmup', 'cooldown']) {
      const hit = (t?.sections?.[sec] || []).find(r => String(r?.name || '').trim().toLowerCase() === target);
      if (hit) {
        return {
          ...hit,
          imageUrl: safeHttpUrl(hit.imageUrl),
          sourceLabel: t.name || 'เทมเพลต',
          sourceDate: ''
        };
      }
    }
  }
  return null;
}

export function collectExerciseImageUrls(name, row = null, {
  workouts = state.workouts || [],
  templates = state.templates || []
} = {}) {
  const target = String(name || row?.name || '').trim().toLowerCase();
  const extra = [];
  if (row?.imageUrl) extra.push(row.imageUrl);
  if (Array.isArray(row?.images)) extra.push(...row.images);
  if (target) {
    for (const src of [...(workouts || []), ...(templates || [])]) {
      for (const sec of ['main', 'warmup', 'cooldown']) {
        for (const r of (src?.sections?.[sec] || [])) {
          if (String(r?.name || '').trim().toLowerCase() === target) {
            if (r?.imageUrl) extra.push(r.imageUrl);
            if (Array.isArray(r?.images)) extra.push(...r.images);
          }
        }
      }
    }
  }
  return getExerciseImages(name || row?.name || '', extra);
}

export function buildExerciseFeedbackPatch(existingFeedback = [], exerciseName = '', { rpe = null, rir = null, completedSets = 0, plannedSets = 1 } = {}) {
  const targetName = String(exerciseName || '').trim();
  const normName = targetName.toLowerCase();
  const prev = Array.isArray(existingFeedback) ? existingFeedback.slice() : [];
  const nextList = prev.filter(item => !(String(item?.name || '').trim().toLowerCase() === normName && (!item.section || item.section === 'main')));
  const cleanRpe = Number.isInteger(rpe) && rpe >= 1 && rpe <= 10 ? rpe : null;
  const cleanRir = Number.isInteger(rir) && rir >= 0 && rir <= 10 ? rir : null;
  if (cleanRpe !== null || cleanRir !== null) {
    let nextAction = 'maintain';
    let nextLabel = 'คงน้ำหนักและเซตเดิม โฟกัสฟอร์มให้แน่น';
    if ((cleanRpe !== null && cleanRpe >= 10) || (cleanRpe !== null && cleanRpe >= 9 && cleanRir === 0)) {
      nextAction = 'deload';
      nextLabel = 'รอบหน้าลดน้ำหนักเล็กน้อยหรือเพิ่มเวลาพัก';
    } else if (completedSets < Math.max(1, plannedSets) && ((cleanRpe !== null && cleanRpe >= 8) || (cleanRir !== null && cleanRir <= 1))) {
      nextAction = 'deload';
      nextLabel = 'พักให้ฟื้นแล้วเก็บเซตให้ครบก่อนเพิ่มโหลด';
    } else if (completedSets >= Math.max(1, plannedSets) && ((cleanRir !== null && cleanRir >= 3) || (cleanRpe !== null && cleanRpe <= 6 && (cleanRir === null || cleanRir >= 2)))) {
      nextAction = 'increase';
      nextLabel = 'รอบหน้าเพิ่มน้ำหนัก (+1–2 kg) หรือเพิ่ม 1–2 ครั้ง';
    }
    nextList.push({
      name: targetName.slice(0, 80),
      section: 'main',
      ...(cleanRpe !== null && { rpe: cleanRpe }),
      ...(cleanRir !== null && { rir: cleanRir }),
      nextAction,
      nextLabel
    });
  }
  return nextList;
}

const STARTER = ['Goblet Squat', 'Standing RDL', 'Bent-Over Row', 'Shoulder Press', 'Bicep Curl', 'Lateral Raise', 'Push-up', 'Glute Bridge', 'Lunge', 'Plank', 'Cat-Cow', 'Child’s Pose', 'Hamstring Stretch', 'เดินเร็ว'];
// ค่า MET (Compendium of Physical Activities, ปัดเป็นช่วงโดยประมาณ) ตามประเภทและความหนัก
const MET = { walk: [2.8, 3.5, 5.0], cardio: [5.0, 7.0, 9.5], upper: [3.0, 3.5, 6.0], lower: [3.0, 3.5, 6.0], full: [3.5, 4.3, 6.0], pilates: [2.5, 3.0, 4.0], stretch: [2.0, 2.3, 3.0], other: [3.0, 4.0, 6.0] };
export const currentWeightKg = () => bodyLatest(state.body).weight?.v ?? state.profile?.weightKg ?? null;
// พลังงานที่เผาผลาญ "เพิ่มจากตอนพัก" = (MET − 1) × น้ำหนัก(กก.) × ชั่วโมง (ไม่นับ BMR ซ้ำกับ TDEE) — ค่าจริงคลาดเคลื่อนได้ ±25%
export function estimateBurn(type, intensity, minutes, weightKg) {
  if (!minutes || !weightKg) return null;
  const idx = Math.max(0, INTENSITY.findIndex(i => i[0] === intensity));
  return Math.round(((MET[type] || MET.other)[idx < 0 ? 1 : idx] - 1) * weightKg * minutes / 60);
}
let root, draft = emptyDraft();
let activeWorkoutTab = 'plan';
let weekStart = '';
let summaryWeekStart = '';
let stripScrollMode = 'center';
let editingId = null;
let editingTemplateId = null;
let lastParsedImport = null;
let importTargetDate = '';
let importTargetStatus = 'planned';
let historyStatusFilter = 'all';
let historyTypeFilter = 'all';
let inlineEditWorkoutId = '';
let inlineEditFbKey = '';
let selectedHistCalDate = '';
let histCal = (() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; })();

export function buildWorkoutCalendarMonth(workouts = [], year, month, today = localDateStr()) {
  const now = new Date();
  const y = Number.isInteger(year) ? year : now.getFullYear();
  const m = Number.isInteger(month) ? month : now.getMonth();
  const first = new Date(y, m, 1);
  const normY = first.getFullYear();
  const normM = first.getMonth();
  const firstWeekday = first.getDay();
  const daysInMonth = new Date(normY, normM + 1, 0).getDate();
  const monthKey = `${normY}-${String(normM + 1).padStart(2, '0')}`;
  const monthTitle = first.toLocaleDateString('th-TH', { month: 'long', year: 'numeric' });

  const byDate = {};
  (workouts || []).forEach(w => {
    if (!w?.date || !String(w.date).startsWith(`${monthKey}-`)) return;
    (byDate[w.date] ||= []).push(w);
  });

  const days = [];
  let completedDays = 0;
  let completedSessions = 0;
  let plannedDays = 0;
  let plannedSessions = 0;
  let totalMinutes = 0;
  let totalMainSets = 0;

  for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
    const date = `${monthKey}-${String(dayNum).padStart(2, '0')}`;
    const list = byDate[date] || [];
    const doneWorkouts = list.filter(x => x.status !== 'planned');
    const plannedWorkouts = list.filter(x => x.status === 'planned');
    const doneCount = doneWorkouts.length;
    const plannedCount = plannedWorkouts.length;
    const dayMinutes = doneWorkouts.reduce((sum, x) => sum + computeWorkoutTotalMinutes(x), 0);
    const dayMainSets = doneWorkouts.reduce((sum, x) => sum + countMainCompletedSets(x), 0);

    if (doneCount > 0) completedDays++;
    if (plannedCount > 0) plannedDays++;
    completedSessions += doneCount;
    plannedSessions += plannedCount;
    totalMinutes += dayMinutes;
    totalMainSets += dayMainSets;

    days.push({
      date,
      dayNum,
      isToday: date === today,
      doneCount,
      plannedCount,
      totalMinutes: dayMinutes,
      mainSets: dayMainSets,
      workouts: list
    });
  }

  return {
    year: normY,
    month: normM,
    monthKey,
    monthTitle,
    firstWeekday,
    daysInMonth,
    days,
    completedDays,
    completedSessions,
    plannedDays,
    plannedSessions,
    totalMinutes,
    totalMainSets
  };
}
export function computeDefaultCollapsedSections(sections = {}) {
  return {
    warmup: !(sections?.warmup?.length),
    main: false,
    cooldown: !(sections?.cooldown?.length)
  };
}

export function buildWorkoutEvaluationPayload(evalState = {}, {
  status = 'done',
  workoutDate = localDateStr(),
  today = localDateStr(),
  isEdit = false,
  effortTouched = false
} = {}) {
  if (status === 'planned') {
    if (!isEdit) return {};
    return {
      completionStatus: null,
      effortLevel: null,
      sessionRpe: null,
      postSymptom: null,
      nextDayRecovery: null,
      nextDayRecoveryDate: null
    };
  }
  const completionStatus = COMPLETION_STATUSES.some(x => x.id === evalState.completionStatus)
    ? evalState.completionStatus
    : null;
  const effortLevel = EFFORT_LEVELS.some(x => x.id === evalState.effortLevel)
    ? evalState.effortLevel
    : null;
  const postSymptom = WORKOUT_SYMPTOMS.some(x => x.id === evalState.postSymptom)
    ? evalState.postSymptom
    : null;
  const nextDayDate = workoutDate && isValidCalendarDate(workoutDate) ? addDays(workoutDate, 1) : '';
  const canRecover = Boolean(nextDayDate && (!today || nextDayDate <= today));
  const nextDayRecovery = canRecover && NEXT_DAY_RECOVERIES.some(x => x.id === evalState.nextDayRecovery)
    ? evalState.nextDayRecovery
    : null;
  const nextDayRecoveryDate = nextDayRecovery
    ? (isValidCalendarDate(evalState.nextDayRecoveryDate) && evalState.nextDayRecoveryDate === nextDayDate
      ? evalState.nextDayRecoveryDate
      : nextDayDate)
    : null;

  const hasExtRecovery = Boolean(
    evalState.nextDayRecoveryScore !== undefined ||
    evalState.sorenessLevel !== undefined ||
    evalState.sorenessAreas !== undefined ||
    evalState.recoveryNote !== undefined ||
    evalState.recoveryUnrelated !== undefined ||
    evalState.recoveryCauseNote !== undefined
  );
  const rawScore = evalState.nextDayRecoveryScore != null && evalState.nextDayRecoveryScore !== ''
    ? Math.round(Number(evalState.nextDayRecoveryScore))
    : null;
  const nextDayRecoveryScore = canRecover && Number.isInteger(rawScore) && rawScore >= 1 && rawScore <= 10 ? rawScore : null;
  const sorenessLevel = canRecover && SORENESS_LEVELS.some(x => x.id === evalState.sorenessLevel) ? evalState.sorenessLevel : null;
  const sorenessAreas = canRecover && Array.isArray(evalState.sorenessAreas)
    ? [...new Set(evalState.sorenessAreas.filter(id => SORENESS_AREAS.some(a => a.id === id)))]
    : [];
  const recoveryNote = canRecover ? String(evalState.recoveryNote || '').trim().slice(0, 500) : '';
  const recoveryUnrelated = canRecover && evalState.recoveryUnrelated === true;
  const recoveryCauseNote = canRecover ? String(evalState.recoveryCauseNote || '').trim().slice(0, 200) : '';

  if (isEdit) {
    return {
      completionStatus,
      effortLevel,
      ...(effortTouched || effortLevel ? { sessionRpe: effortLevel ? effortLevelToSessionRpe(effortLevel) : null } : {}),
      postSymptom,
      nextDayRecovery,
      nextDayRecoveryDate,
      ...(hasExtRecovery && {
        nextDayRecoveryScore,
        sorenessLevel,
        sorenessAreas,
        recoveryNote: recoveryNote || null,
        recoveryUnrelated: recoveryUnrelated || null,
        recoveryCauseNote: recoveryCauseNote || null
      })
    };
  }

  return {
    ...(completionStatus && { completionStatus }),
    ...(effortLevel && { effortLevel, sessionRpe: effortLevelToSessionRpe(effortLevel) }),
    ...(postSymptom && { postSymptom }),
    ...(nextDayRecovery && { nextDayRecovery, nextDayRecoveryDate }),
    ...(nextDayRecoveryScore != null && { nextDayRecoveryScore }),
    ...(sorenessLevel && { sorenessLevel }),
    ...(sorenessAreas.length > 0 && { sorenessAreas }),
    ...(recoveryNote && { recoveryNote }),
    ...(recoveryUnrelated && { recoveryUnrelated: true }),
    ...(recoveryCauseNote && { recoveryCauseNote })
  };
}

let collapsedSections = computeDefaultCollapsedSections();
let evalDraft = { completionStatus: '', effortLevel: '', postSymptom: '', nextDayRecovery: '', nextDayRecoveryDate: '', sessionRpe: null };
let evalEffortTouched = false;
let recoveryFeedback = '';
let recoveryFeedbackId = '';
let recoveryFeedbackTimer = 0;
let flashRecoveryBox = false;
const savingRecoveryIds = new Map();
const workoutSubmitLock = createSubmitLock();
const recordRepository = createRecordRepository(firestoreRecordStore);

async function createWorkoutRecord(uid, collection, record) {
  const id = doc(userCol(uid, collection)).id;
  return recordRepository.create(uid, collection, { ...record, id, schemaVersion: '1.0' });
}
const manuallyEditedImageRows = new WeakSet();
const manuallyEditedImportRows = new WeakSet();
const expandedRowMore = new WeakSet();

registerAccountResetHook(() => {
  activeWorkoutTab = 'plan';
  weekStart = mondayOf(localDateStr());
  summaryWeekStart = mondayOf(localDateStr());
  stripScrollMode = 'center';
  editingId = null;
  editingTemplateId = null;
  lastParsedImport = null;
  importTargetDate = '';
  importTargetStatus = 'planned';
  historyStatusFilter = 'all';
  historyTypeFilter = 'all';
  inlineEditWorkoutId = '';
  inlineEditFbKey = '';
  selectedHistCalDate = '';
  histCal = { y: new Date().getFullYear(), m: new Date().getMonth() };
  draft = emptyDraft();
  collapsedSections = computeDefaultCollapsedSections();
  resetEvalDraft();
  evalEffortTouched = false;
  recoveryFeedback = '';
  recoveryFeedbackId = '';
  flashRecoveryBox = false;
  savingRecoveryIds.clear();
  workoutSubmitLock.clear();
  clearTimeout(recoveryFeedbackTimer);
  if (root?.isConnected) {
    clearForm();
    const importButton = $('#w-import-ai', root);
    if (importButton) {
      importButton.disabled = false;
      importButton.innerHTML = `${iconSvg('sparkles', { size: 14 })} ให้ AI ช่วยจัดโครงสร้าง`;
    }
    setWorkoutTab('plan');
    render();
  }
});

function resetEvalDraft(rec = null) {
  evalDraft = {
    completionStatus: COMPLETION_STATUSES.some(x => x.id === rec?.completionStatus) ? rec.completionStatus : '',
    effortLevel: EFFORT_LEVELS.some(x => x.id === rec?.effortLevel) ? rec.effortLevel : '',
    postSymptom: WORKOUT_SYMPTOMS.some(x => x.id === rec?.postSymptom) ? rec.postSymptom : '',
    nextDayRecovery: NEXT_DAY_RECOVERIES.some(x => x.id === rec?.nextDayRecovery) ? rec.nextDayRecovery : '',
    nextDayRecoveryDate: isValidCalendarDate(rec?.nextDayRecoveryDate) ? rec.nextDayRecoveryDate : '',
    sessionRpe: rec?.sessionRpe ?? null
  };
  evalEffortTouched = false;
}

function renderEvalBox({ forceOpen = null } = {}) {
  if (!root) return;
  const box = $('#w-eval-more', root);
  if (!box) return;
  const status = $('#w-status', root)?.value === 'planned' ? 'planned' : 'done';
  box.classList.toggle('hidden', status === 'planned');
  if (status === 'planned') return;
  if (typeof forceOpen === 'boolean') box.open = forceOpen;

  const workoutDate = $('#w-date', root)?.value || localDateStr();
  const today = localDateStr();
  const nextDayDate = isValidCalendarDate(workoutDate) ? addDays(workoutDate, 1) : '';
  const canRecover = Boolean(nextDayDate && nextDayDate <= today);
  const activeCount = [
    evalDraft.completionStatus,
    evalDraft.effortLevel || (evalDraft.sessionRpe != null ? 'rpe' : ''),
    evalDraft.postSymptom,
    canRecover ? evalDraft.nextDayRecovery : ''
  ].filter(Boolean).length;

  const badgeEl = $('#w-eval-badge', root);
  if (badgeEl) {
    badgeEl.textContent = activeCount ? `กรอกแล้ว ${activeCount} ข้อ` : 'ไม่บังคับ';
  }

  const bodyEl = $('#w-eval-body', root);
  if (!bodyEl) return;
  bodyEl.innerHTML = `
    <div class="space-y-1.5">
      <p class="text-[11px] font-semibold text-slate-600">1. สถานะการฝึก (แตะซ้ำเพื่อล้าง)</p>
      <div class="grid grid-cols-2 gap-1.5">
        ${COMPLETION_STATUSES.map(opt => `
          <button type="button" data-w-eval-comp="${opt.id}" aria-pressed="${evalDraft.completionStatus === opt.id}" class="wa-eval-btn justify-center !min-h-[44px] !py-1.5 text-xs ${evalDraft.completionStatus === opt.id ? 'is-active' : ''}">
            ${esc(opt.label)}
          </button>`).join('')}
      </div>
    </div>
    <div class="space-y-1.5">
      <div class="flex flex-wrap items-center justify-between gap-1">
        <p class="text-[11px] font-semibold text-slate-600">2. ความเหนื่อยหลังฝึก</p>
        ${(!evalDraft.effortLevel && evalDraft.sessionRpe != null && !evalEffortTouched) ? `<span class="text-[11px] text-slate-500">ค่าเดิม RPE ${esc(String(evalDraft.sessionRpe))}/10</span>` : ''}
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        ${EFFORT_LEVELS.map(opt => `
          <button type="button" data-w-eval-effort="${opt.id}" aria-pressed="${evalDraft.effortLevel === opt.id}" class="wa-eval-btn justify-start !min-h-[44px] !py-1.5 text-xs ${evalDraft.effortLevel === opt.id ? 'is-active' : ''}">
            ${esc(opt.label)}
          </button>`).join('')}
      </div>
    </div>
    <div class="space-y-1.5">
      <p class="text-[11px] font-semibold text-slate-600">3. อาการระหว่างหรือหลังฝึก</p>
      <div class="grid grid-cols-2 gap-1.5">
        ${WORKOUT_SYMPTOMS.map(opt => `
          <button type="button" data-w-eval-symptom="${opt.id}" aria-pressed="${evalDraft.postSymptom === opt.id}" class="wa-eval-btn justify-center !min-h-[44px] !py-1.5 text-xs ${evalDraft.postSymptom === opt.id ? 'is-active' : ''}">
            ${esc(opt.label)}
          </button>`).join('')}
      </div>
    </div>
    <div class="space-y-1.5 pt-2 border-t border-slate-100">
      <div class="flex flex-wrap items-center justify-between gap-1">
        <p class="text-[11px] font-semibold text-slate-600">4. การฟื้นตัวในวันถัดไป${nextDayDate ? ` (${esc(fmtDate(nextDayDate))})` : ''}</p>
        ${!canRecover && nextDayDate ? '<span class="text-[11px] text-slate-400">บันทึกได้เมื่อถึงวันถัดไป</span>' : ''}
      </div>
      ${canRecover ? `
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
        ${NEXT_DAY_RECOVERIES.map(opt => `
          <button type="button" data-w-eval-recovery="${opt.id}" aria-pressed="${evalDraft.nextDayRecovery === opt.id}" class="wa-eval-btn justify-center !min-h-[44px] !py-1.5 text-xs ${evalDraft.nextDayRecovery === opt.id ? 'is-active' : ''}">
            ${esc(opt.label)}
          </button>`).join('')}
      </div>` : ''}
    </div>`;
}

function setRecoveryFeedback(workoutId, message, { pulse = true } = {}) {
  recoveryFeedback = String(message || '').trim();
  recoveryFeedbackId = recoveryFeedback ? String(workoutId || '') : '';
  flashRecoveryBox = Boolean(pulse && recoveryFeedback);
  clearTimeout(recoveryFeedbackTimer);
  if (recoveryFeedback && typeof window !== 'undefined') {
    recoveryFeedbackTimer = window.setTimeout(() => {
      recoveryFeedback = '';
      recoveryFeedbackId = '';
      root?.querySelectorAll('[data-w-recovery-feedback]').forEach(pill => {
        pill.textContent = '';
        pill.classList.add('hidden');
      });
    }, 2200);
  }
}

function setWorkoutTab(tab, { reset = true } = {}) {
  if (!root) return;
  activeWorkoutTab = ['plan', 'history', 'templates'].includes(tab) ? tab : 'plan';
  if (activeWorkoutTab === 'plan' && reset) {
    clearForm();
  }
  root.querySelectorAll('[data-workout-tab]').forEach(btn => {
    const on = btn.dataset.workoutTab === activeWorkoutTab;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  $('#w-panel-plan', root)?.classList.toggle('hidden', activeWorkoutTab !== 'plan');
  $('#w-panel-history', root)?.classList.toggle('hidden', activeWorkoutTab !== 'history');
  $('#w-panel-templates', root)?.classList.toggle('hidden', activeWorkoutTab !== 'templates');
  if (activeWorkoutTab === 'plan') {
    centerStripPill($('#w-week-strip', root), '.is-active', { behavior: 'auto' });
  }
}

const SAMPLE_IMPORT_TEXT = `Day A — Lower Body
ขาและสะโพก
ประมาณ 20–30 นาที

1. Warm-up
https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/Marching_Hip_Raise/0.jpg
1. March in Place
60 วินาที
เดินยกเข่าสลับซ้ายขวา แกว่งแขนตามธรรมชาติ

2. Main Workout
https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/Goblet_Squat/0.jpg
1. Goblet Squat
2 kg
2 × 10 ครั้ง
ถือดัมเบลไว้หน้าอก ย่อตัวเหมือนนั่งเก้าอี้ แล้วดันตัวกลับขึ้นมา

3. Cool-down
1. Slow March
45–60 วินาที
เดินอยู่กับที่ช้า ๆ ให้ลมหายใจกลับสู่ปกติ`;

function emptyDraft() { return { warmup: [], main: [], cooldown: [] }; }
const blankRow = () => ({ name: '', imageUrl: '', images: [], imageHint: '', refTitle: '', refUrl: '', weightKg: null, perSide: false, sets: 1, reps: null, repUnit: 'reps', note: '' });

function renderImageFrame(r, sizeClass = 'w-16 h-16') {
  const validImg = safeHttpUrl(r.imageUrl);
  if (validImg) {
    return `<div data-img-frame class="${sizeClass} shrink-0 rounded-xl border border-slate-200 bg-white overflow-hidden flex items-center justify-center">
      <img data-ex-img src="${esc(validImg)}" alt="ตัวอย่าง ${esc(r.name || 'ท่าออกกำลังกาย')}" loading="lazy" referrerpolicy="no-referrer" class="w-full h-full object-contain p-0.5">
    </div>`;
  }
  if (r.imageHint) {
    return `<div data-img-frame class="${sizeClass} shrink-0 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 flex flex-col items-center justify-center p-1 text-center text-[10px] leading-tight gap-0.5">
      ${iconSvg('link', { size: 16 })}
      <span>รอลิงก์เต็ม</span>
    </div>`;
  }
  return `<div data-img-frame class="${sizeClass} shrink-0 rounded-xl border border-slate-200 bg-slate-100 text-slate-400 flex flex-col items-center justify-center p-1 text-center text-[10px] leading-tight gap-0.5">
    ${iconSvg('workout', { size: 16 })}
    <span>ไม่มีรูป</span>
  </div>`;
}

async function copyTextSafe(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch {}
  ta.remove();
  return ok;
}

export function mountWorkout(el) {
  root = el;
  activeWorkoutTab = 'plan';
  recoveryFeedback = '';
  recoveryFeedbackId = '';
  flashRecoveryBox = false;
  clearTimeout(recoveryFeedbackTimer);
  const today = localDateStr();
  weekStart = mondayOf(today);
  stripScrollMode = 'center';
  root.innerHTML = `
  <div class="md:col-span-2">
    <div class="tm-seg tm-seg--3 max-w-lg" role="tablist" aria-label="หมวดการออกกำลังกาย">
      <button type="button" role="tab" data-workout-tab="plan" aria-selected="true" class="tm-seg-btn is-active">วางแผน & บันทึก</button>
      <button type="button" role="tab" data-workout-tab="history" aria-selected="false" class="tm-seg-btn">ประวัติ & แผน</button>
      <button type="button" role="tab" data-workout-tab="templates" aria-selected="false" class="tm-seg-btn">เทมเพลต</button>
    </div>
  </div>
  <div id="w-panel-plan" class="md:col-span-2 space-y-6">
    <div class="card space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-lg font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('workout', { size: 20, className: 'text-brand' })}<span>บันทึก & วางแผนออกกำลังกาย</span></h2>
        <span id="w-edit-badge" class="hidden text-xs font-medium px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800">กำลังแก้ไขบันทึกเดิม</span>
      </div>

      <div class="hx-day-card">
        <div class="hx-cal-header">
          <div class="min-w-0 flex-1">
            <h3 class="hx-day-title">วางแผนรายสัปดาห์</h3>
            <p id="w-plan-date-label" class="hx-day-subtitle"></p>
          </div>
          <div class="hx-cal-nav">
            <button type="button" id="w-wk-now" class="hx-cal-today hidden" aria-label="กลับไปวันนี้">วันนี้</button>
            <button type="button" id="w-open-cal" class="hx-cal-btn" aria-label="ดูปฏิทินรายเดือน">${iconSvg('planner', { size: 14 })}<span>ปฏิทิน</span></button>
            <button type="button" id="w-day-add-btn" class="hx-cal-add bg-brand-fill text-white font-semibold hover:bg-brand-fill-hover">${iconSvg('plus', { size: 14 })}<span>เพิ่มการฝึก</span></button>
          </div>
        </div>
        <div class="hx-cal-strip-row">
          <button type="button" id="w-plan-wk-prev" class="hx-cal-arrow hx-cal-strip-arrow" aria-label="ย้อนกลับ 7 วัน">${iconSvg('chevron-left', { size: 16 })}</button>
          <div id="w-week-strip" class="tm-week-strip hx-cal-strip tabular-nums" role="group" aria-label="เลือกวันที่แบบเลื่อนซ้ายขวา"></div>
          <button type="button" id="w-plan-wk-next" class="hx-cal-arrow hx-cal-strip-arrow" aria-label="ถัดไป 7 วัน">${iconSvg('chevron-right', { size: 16 })}</button>
        </div>
        <div id="w-day-plans" class="space-y-1.5"></div>
        <div id="w-nextday-recovery" class="space-y-2"></div>
      </div>

      <div id="w-tpl-edit-bar" class="hidden rounded-xl border border-slate-200 bg-[#E9F1FC] p-3 space-y-2">
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-xs font-semibold text-brand-dark inline-flex items-center gap-1">${iconSvg('edit-square', { size: 14 })}<span>กำลังแก้ไขเทมเพลต:</span></span>
          <input id="w-tpl-edit-name" class="input !w-auto flex-1 min-w-[160px]" placeholder="ชื่อเทมเพลต" aria-label="ชื่อเทมเพลต">
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <button type="button" id="w-tpl-edit-cancel" class="btn btn-ghost btn-sm min-h-[44px] mr-auto">${iconSvg('close', { size: 14 })} ยกเลิก</button>
          <button type="button" id="w-tpl-edit-save" class="btn btn-primary btn-sm min-h-[44px] ml-auto">${iconSvg('save', { size: 14 })} บันทึกเทมเพลต</button>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50/60 p-2.5 sm:p-3">
        <div class="flex-1 min-w-[180px]">
          <label class="lbl sr-only" for="w-tpl">เริ่มจากเทมเพลต</label>
          <select id="w-tpl" class="input bg-white"><option value="">เลือกเทมเพลต…</option></select>
        </div>
        <div class="flex flex-wrap items-center gap-1.5 shrink-0">
          <button type="button" id="w-last" class="btn btn-soft btn-sm min-h-[44px] whitespace-nowrap">${iconSvg('rotate-left', { size: 14 })} แผนล่าสุด</button>
          <button type="button" id="w-import-toggle" class="btn btn-ghost btn-sm min-h-[44px] border border-slate-200 bg-white whitespace-nowrap">
            ${iconSvg('note', { size: 14 })} วางแผน / AI
          </button>
        </div>
      </div>

      <div id="w-import-panel" class="hidden rounded-2xl border border-brand/30 bg-lav-soft/35 p-3.5 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('wand', { size: 15, className: 'text-brand' })}<span>แปลงแผนการฝึกเป็น Template</span></h3>
            <p class="text-[11px] text-slate-500">1. วางข้อความแผน → 2. กด "แปลงเป็น Template" → 3. ตรวจแก้ไขและบันทึก</p>
          </div>
          <div class="flex items-center gap-1.5">
            <button type="button" id="w-import-sample" class="chip bg-white border border-slate-200 text-slate-600 text-[11px]">ใส่ตัวอย่าง</button>
            <button type="button" id="w-import-close" class="tm-modal-close shrink-0" aria-label="ปิดหน้าต่างนำเข้า">${iconSvg('close', { size: 18 })}</button>
          </div>
        </div>
        <textarea id="w-import-text" rows="6" class="input text-xs leading-relaxed font-sans" aria-label="ข้อความดิบหรือตารางออกกำลังกาย" placeholder="วางข้อความดิบหรือตารางออกกำลังกายที่นี่... เช่น&#10;Day A — Lower Body&#10;ขาและสะโพก&#10;ประมาณ 20–30 นาที&#10;Warm-up&#10;March in Place · 60 วินาที&#10;Main Workout&#10;Goblet Squat · 2 kg · 2 × 10 ครั้ง"></textarea>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <button type="button" id="w-import-clear" class="btn btn-ghost btn-sm min-h-[44px]">ล้างข้อความ</button>
          <button type="button" id="w-import-parse" class="btn btn-primary btn-sm min-h-[44px]">${iconSvg('list-checks', { size: 14 })} แปลงเป็น Template</button>
        </div>
        <details id="w-import-extras" class="tm-details rounded-xl bg-white/80 border border-slate-200/80 px-3 py-1.5">
          <summary class="tm-details-summary cursor-pointer min-h-[40px] flex items-center justify-between gap-2 text-xs font-medium text-slate-600 select-none">
            <span>ตัวเลือกเสริม · เทมเพลตสำเร็จรูป &amp; ให้ AI ช่วยจัดโครงสร้าง</span>
            ${detailsToggleHtml({ compact: true })}
          </summary>
          <div class="space-y-2.5 pt-2 pb-1">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="text-[11px] font-medium text-slate-500">เทมเพลตสำเร็จรูป (0 โทเค็น):</span>
              ${WORKOUT_PRESET_TEMPLATES.map((p, i) => `<button type="button" data-w-preset="${i}" class="chip bg-white border border-slate-200 hover:border-brand/50 hover:bg-lav-soft/60 text-slate-700 text-[11px]">${p.icon} ${esc(p.label)}</button>`).join('')}
            </div>
            <div class="flex justify-end">
              <button type="button" id="w-import-ai" class="btn btn-soft btn-sm min-h-[44px]">${iconSvg('sparkles', { size: 14 })} ให้ AI ช่วยจัดโครงสร้าง</button>
            </div>
          </div>
        </details>
        <div id="w-import-preview" class="hidden space-y-3 pt-2 border-t border-brand/20"></div>
      </div>

      <div id="w-form-core" class="rounded-2xl border border-slate-200/80 bg-slate-50/40 p-3 space-y-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="text-xs font-bold text-slate-700 inline-flex items-center gap-1.5">${iconSvg('sliders', { size: 14, className: 'text-brand' })}<span>ข้อมูลพื้นฐาน</span></span>
          <span class="text-[11px] text-slate-500">เชื่อมกับแถบวันด้านบน (เลือกย้อนหลังได้)</span>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
          <div class="col-span-1 sm:col-span-2"><label class="lbl" for="w-date">วันที่</label><input type="date" id="w-date" class="input"></div>
          <div class="col-span-1 sm:col-span-2"><label class="lbl" for="w-status">สถานะ</label><select id="w-status" class="input"><option value="done">ทำจริงแล้ว</option><option value="planned">วางแผนไว้</option></select></div>
          <div class="col-span-2 sm:col-span-2"><label class="lbl" for="w-type">ประเภท</label><select id="w-type" class="input">${Object.entries(TYPES).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></div>
          <div class="col-span-1 sm:col-span-3"><label class="lbl" for="w-dur">ระยะเวลารวม (นาที)</label><input id="w-dur" type="number" inputmode="numeric" class="input" placeholder="ไม่บังคับ"></div>
          <div class="col-span-1 sm:col-span-3"><label class="lbl" for="w-int">ความหนัก</label><select id="w-int" class="input"><option value="light">เบา (คุยได้สบาย)</option><option value="moderate" selected>ปานกลาง</option><option value="vigorous">หนัก (เหนื่อยมาก)</option></select></div>
        </div>
        <div id="w-smart-meta-hint" class="hidden rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-2 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2"></div>
        <p id="w-burn" class="text-xs text-slate-500"></p>
      </div>

      <details id="w-meta-more" class="tm-details rounded-2xl border border-slate-200 bg-white px-3.5 py-2">
        <summary class="tm-details-summary cursor-pointer min-h-[44px] flex items-center justify-between gap-2 text-xs font-semibold text-slate-700 select-none">
          <span class="inline-flex items-center gap-1.5 min-w-0">${iconSvg('bookmark', { size: 14, className: 'text-brand shrink-0' })}<span>ชื่อโปรแกรม &amp; กลุ่มกล้ามเนื้อ (ไม่บังคับ)</span></span>
          ${detailsToggleHtml({ compact: true })}
        </summary>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2.5">
          <div><label class="lbl" for="w-title">ชื่อโปรแกรม (ไม่บังคับ)</label><input id="w-title" class="input" placeholder="เช่น Day A — Lower Body"></div>
          <div><label class="lbl" for="w-muscle">กลุ่มกล้ามเนื้อ</label><input id="w-muscle" class="input" placeholder="เช่น ขาและสะโพก"></div>
        </div>
      </details>

      <div id="w-sections" class="space-y-3"></div>
      <div><label class="lbl" for="w-note">หมายเหตุ</label><input id="w-note" class="input" placeholder="เช่น รู้สึกเหนื่อยง่าย, ปรับลดน้ำหนักลง, เพิ่มท่า"></div>
      <details id="w-eval-more" class="tm-details rounded-2xl border border-slate-200 bg-white px-3.5 py-2 hidden">
        <summary class="tm-details-summary cursor-pointer min-h-[44px] flex items-center justify-between gap-2 text-xs font-semibold text-slate-700 select-none">
          <span class="inline-flex items-center gap-1.5 min-w-0">${iconSvg('heart', { size: 14, className: 'text-brand shrink-0' })}<span>ประเมินหลังออก &amp; การฟื้นตัววันถัดไป</span><span id="w-eval-badge" class="text-[11px] font-normal text-slate-500">ไม่บังคับ</span></span>
          ${detailsToggleHtml({ compact: true })}
        </summary>
        <div id="w-eval-body" class="space-y-3 pt-2.5"></div>
      </details>
      <div class="space-y-2.5 pt-3 border-t border-slate-100">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <button type="button" id="w-edit-cancel" class="btn btn-ghost hidden">${iconSvg('close', { size: 15 })} ยกเลิกการแก้ไข</button>
          <div class="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2 w-full sm:w-auto sm:ml-auto">
            <button type="button" id="w-active" class="btn btn-sky w-full sm:w-auto">${iconSvg('play', { size: 15 })} เริ่มตามแผน</button>
            <button type="button" id="w-save" class="btn btn-primary w-full sm:w-auto">${iconSvg('check', { size: 15 })} บันทึกการออกกำลังกาย</button>
          </div>
        </div>
        <details id="w-form-tools" class="tm-details rounded-xl bg-slate-50/70 px-3 py-1">
          <summary class="tm-details-summary cursor-pointer min-h-[44px] flex items-center justify-between gap-2 text-xs font-medium text-slate-600 select-none">
            <span class="inline-flex items-center gap-1.5 min-w-0">${iconSvg('sliders', { size: 14, className: 'text-slate-500 shrink-0' })}<span>เครื่องมือเพิ่มเติม · บันทึกเทมเพลต / เติมรูป / คัดลอก / ล้างฟอร์ม</span></span>
            ${detailsToggleHtml({ compact: true })}
          </summary>
          <div class="flex flex-wrap items-center gap-1.5 pt-1.5 pb-1.5">
            <button type="button" id="w-tpl-save" class="btn btn-ghost btn-sm min-h-[44px] text-slate-500 hover:text-slate-800">${iconSvg('bookmark', { size: 14 })} บันทึกเป็นเทมเพลต</button>
            <button type="button" id="w-fill-images" class="btn btn-ghost btn-sm min-h-[44px] text-slate-600" title="เติมรูปที่ขาดอัตโนมัติ">${iconSvg('images', { size: 14 })} เติมรูปอัตโนมัติ</button>
            <button type="button" id="w-copy-tpl" class="btn btn-ghost btn-sm min-h-[44px] text-slate-500 hover:text-slate-800">${iconSvg('copy', { size: 14 })} คัดลอก Template</button>
            <button type="button" id="w-clear" class="btn btn-ghost btn-sm min-h-[44px] text-slate-500">${iconSvg('eraser', { size: 14 })} ล้างฟอร์ม</button>
          </div>
        </details>
      </div>
      <datalist id="w-names"></datalist>
    </div>
  </div>
  <div id="w-panel-history" class="hidden md:col-span-2 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
    <div id="w-cal-card" class="card space-y-3 lg:col-span-5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('planner', { size: 17, className: 'text-brand' })}<span>ปฏิทินออกกำลังกาย</span></h3>
        <button type="button" id="w-cal-now" class="chip bg-slate-100 text-slate-700 hover:bg-lav-soft hover:text-brand-dark text-xs min-h-[44px]">เดือนนี้</button>
      </div>
      <div id="w-cal-stats" class="flex flex-wrap items-center gap-1.5 text-xs tabular-nums"></div>
      <div class="flex items-center justify-between gap-2">
        <button type="button" id="w-cal-prev" class="btn btn-ghost !px-3 min-w-[44px] min-h-[44px]" aria-label="เดือนก่อน">${iconSvg('chevron-left', { size: 16 })}</button>
        <h4 id="w-cal-title" class="font-bold text-slate-800 text-center text-sm sm:text-base"></h4>
        <button type="button" id="w-cal-next" class="btn btn-ghost !px-3 min-w-[44px] min-h-[44px]" aria-label="เดือนถัดไป">${iconSvg('chevron-right', { size: 16 })}</button>
      </div>
      <div class="grid grid-cols-7 gap-1 text-center text-xs text-slate-500 font-medium">${['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'].map(d => `<div>${d}</div>`).join('')}</div>
      <div id="w-cal-grid" class="grid grid-cols-7 gap-1 tabular-nums" role="grid" aria-label="ปฏิทินประวัติออกกำลังกายรายเดือน"></div>
      <div class="flex flex-wrap gap-3 text-xs text-slate-600 pt-1">
        <span class="inline-flex items-center gap-1.5"><span class="wcal-legend-swatch is-done" aria-hidden="true">✓</span> ออกกำลังแล้ว</span>
        <span class="inline-flex items-center gap-1.5"><span class="wcal-legend-swatch is-planned" aria-hidden="true">◌</span> วางแผนไว้</span>
        <span class="inline-flex items-center gap-1.5"><span class="wcal-legend-swatch is-today" aria-hidden="true"></span> วันนี้</span>
      </div>
      <p id="w-cal-tap-hint" class="text-[11px] text-slate-500">แตะวันที่บนปฏิทินเพื่อดูรายการหรือวางแผนออกกำลังกายวันนั้น</p>
      <div id="w-cal-selected-bar" class="hidden rounded-2xl border border-slate-200 bg-slate-50/90 p-3 space-y-2.5"></div>
    </div>
    <div class="lg:col-span-7 space-y-6">
      <div class="card space-y-3">
        <div class="hx-cal-header">
          <div class="min-w-0 flex-1">
            <h3 class="hx-day-title inline-flex items-center gap-1.5">${iconSvg('overview', { size: 17, className: 'text-brand' })}<span>สรุปการฝึกประจำสัปดาห์</span></h3>
            <p id="w-wk-range-label" class="hx-day-subtitle tabular-nums"></p>
          </div>
          <div class="hx-cal-nav">
            <button type="button" id="w-wk-current" class="hx-cal-today hidden">สัปดาห์นี้</button>
            <button type="button" id="w-wk-prev" class="hx-cal-arrow" aria-label="สัปดาห์ก่อน">${iconSvg('chevron-left', { size: 15 })}</button>
            <button type="button" id="w-wk-next" class="hx-cal-arrow" aria-label="สัปดาห์ถัดไป">${iconSvg('chevron-right', { size: 15 })}</button>
          </div>
        </div>
        <div id="w-week" class="text-sm text-slate-700 space-y-2"></div>
        <div class="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
          <button type="button" id="w-week-copy" class="btn btn-ghost btn-sm min-h-[40px]">${iconSvg('copy', { size: 13 })} คัดลอกสรุป</button>
          <button type="button" id="w-week-csv" class="btn btn-ghost btn-sm min-h-[40px]">${iconSvg('download', { size: 13 })} ส่งออก CSV</button>
        </div>
      </div>
      <div id="w-recovery-history-card" class="card space-y-2.5 hidden">
        <h3 class="font-bold text-slate-800 inline-flex items-center gap-1.5 text-sm">${iconSvg('heart', { size: 16, className: 'text-brand' })}<span>ประวัติการฟื้นตัว &amp; ความตึง</span></h3>
        <div id="w-recovery-history" class="space-y-1.5 text-xs"></div>
      </div>
      <div class="card space-y-3">
        <h3 class="font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('list', { size: 17, className: 'text-brand' })}<span>ประวัติ & แผนที่บันทึก</span></h3>
        <div id="w-hist-status-tabs" class="tm-seg tm-seg--3" role="tablist" aria-label="กรองสถานะบันทึก">
          <button type="button" role="tab" aria-selected="true" data-hstatus="all" class="tm-seg-btn is-active">ทั้งหมด</button>
          <button type="button" role="tab" aria-selected="false" data-hstatus="planned" class="tm-seg-btn">แผนที่วางไว้</button>
          <button type="button" role="tab" aria-selected="false" data-hstatus="done" class="tm-seg-btn">ทำแล้ว</button>
        </div>
        <div class="space-y-2">
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input id="w-hist-q" class="input text-xs sm:col-span-2" placeholder="ค้นหาชื่อท่าออกกำลังกาย / ประเภท / โน้ต" aria-label="ค้นหาประวัติการออกกำลังกาย">
            <select id="w-hist-type" class="input text-xs" aria-label="กรองตามประเภทการออกกำลังกาย">
              <option value="all">ทุกประเภท</option>
              ${Object.entries(TYPES).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}
              <option value="uncategorized">ยังไม่ระบุประเภท</option>
            </select>
          </div>
          <details class="tm-details rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2">
            <summary class="tm-details-summary cursor-pointer text-xs font-medium text-slate-600 select-none"><span>กรองตามช่วงวันที่</span>${detailsToggleHtml({ compact: true })}</summary>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2.5">
              <div><label class="lbl" for="w-hist-from">ตั้งแต่</label><input type="date" id="w-hist-from" class="input text-xs"></div>
              <div><label class="lbl" for="w-hist-to">ถึง</label><input type="date" id="w-hist-to" class="input text-xs"></div>
              <div class="flex items-end"><button type="button" id="w-hist-clear" class="chip bg-slate-100 text-slate-700 w-full justify-center py-2 min-h-[44px]">ล้างตัวกรอง</button></div>
            </div>
          </details>
        </div>
        <p id="w-history-swipe-hint" class="tm-swipe-hint hidden">แตะ ⋯ หรือปัดซ้ายที่รายการเพื่อแก้ไขหรือลบ</p>
        <div id="w-history" class="tm-swipe-list tm-swipe-list--cards"></div>
      </div>
    </div>
  </div>
  <div id="w-panel-templates" class="hidden md:col-span-2 space-y-6">
    <div class="card space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 class="font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('bookmark', { size: 17, className: 'text-brand' })}<span>เทมเพลตของฉัน</span></h3>
          <p class="text-xs text-slate-500 mt-0.5">เลือกใช้เริ่มออกกำลังกาย แก้ไข หรือวางข้อความเพื่อสร้างเทมเพลตใหม่</p>
        </div>
        <button type="button" id="w-tpl-open-import" class="chip bg-lav-soft text-brand-dark font-semibold border border-brand/25 hover:bg-brand/15">
          ${iconSvg('note', { size: 14 })} วางข้อความ / ตารางสร้าง Template
        </button>
      </div>
      <p id="w-tpl-swipe-hint" class="tm-swipe-hint hidden">แตะ ⋯ หรือปัดซ้ายที่รายการเพื่อแก้ไขหรือลบ</p>
      <div id="w-tpl-list" class="tm-swipe-list tm-swipe-list--cards"></div>
    </div>
  </div>`;

  $('#w-date', root).value = today;
  root.addEventListener('click', e => {
    const tabBtn = e.target.closest('[data-workout-tab]');
    if (tabBtn) setWorkoutTab(tabBtn.dataset.workoutTab);
  });
  window.addEventListener('trackme:focus', e => {
    if (!root?.isConnected || e.detail?.tab !== 'workout') return;
    const fid = String(e.detail?.focusId || '');
    if (fid === 'w-history' || fid === 'w-week' || fid === 'w-cal-card') setWorkoutTab('history');
    else if (fid === 'w-tpl-list') setWorkoutTab('templates');
    else setWorkoutTab('plan');
  });
  $('#w-tpl-open-import', root)?.addEventListener('click', () => {
    setWorkoutTab('plan');
    const panel = $('#w-import-panel', root);
    panel?.classList.remove('hidden');
    $('#w-import-text', root)?.focus();
  });

  // Fallback อัตโนมัติเมื่อภาพโหลดไม่สำเร็จในทุกกรอบรูปประกอบ
  root.addEventListener('error', e => {
    if (!e.target.matches('[data-ex-img]')) return;
    const frame = e.target.closest('[data-img-frame]');
    if (!frame) return;
    frame.className = frame.className.replace(/bg-white/g, 'bg-slate-100');
    frame.innerHTML = `<div class="text-slate-400 flex flex-col items-center justify-center p-1 text-center text-[10px] leading-tight gap-0.5">${iconSvg('workout', { size: 16 })}<span>เปิดรูปไม่ได้</span></div>`;
  }, true);

  $('#w-sections', root).addEventListener('input', onInput);
  $('#w-sections', root).addEventListener('change', onInput);
  $('#w-sections', root).addEventListener('toggle', e => {
    const details = e.target.closest?.('details[data-row-more]');
    if (!details) return;
    const rowEl = details.closest('[data-row]');
    const sec = rowEl?.dataset.rowSec;
    const idx = Number(rowEl?.dataset.rowIdx);
    const row = draft[sec]?.[idx];
    if (!row) return;
    if (details.open) expandedRowMore.add(row);
    else expandedRowMore.delete(row);
    const metaWrap = rowEl?.querySelector('[data-row-inline-meta]');
    const notePreview = rowEl?.querySelector('[data-note-preview]');
    const perSideBadge = rowEl?.querySelector('[data-perside-badge]');
    const noteText = String(row.note || '').trim();
    if (notePreview) {
      notePreview.textContent = noteText ? `โน้ต: ${noteText}` : '';
      notePreview.classList.toggle('hidden', !noteText);
    }
    if (perSideBadge) perSideBadge.classList.toggle('hidden', !row.perSide);
    if (metaWrap) metaWrap.classList.toggle('hidden', !noteText && !row.perSide);
  }, true);
  $('#w-sections', root).addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const toggle = e.target.closest('[data-sec-toggle][role="button"]');
    if (!toggle) return;
    e.preventDefault();
    const k = toggle.dataset.secToggle;
    if (k && Object.hasOwn(collapsedSections, k)) {
      collapsedSections[k] = !collapsedSections[k];
      renderSections();
    }
  });
  $('#w-sections', root).addEventListener('click', e => {
    const toggle = e.target.closest('[data-sec-toggle]');
    if (toggle) {
      const k = toggle.dataset.secToggle;
      if (k && Object.hasOwn(collapsedSections, k)) {
        collapsedSections[k] = !collapsedSections[k];
        renderSections();
      }
      return;
    }
    const add = e.target.closest('[data-add]'), rm = e.target.closest('[data-rm]'), media = e.target.closest('[data-media]'), refEdit = e.target.closest('[data-ref-edit]');
    if (refEdit) {
      const rowEl = refEdit.closest('[data-row]');
      const sec = rowEl?.dataset.rowSec;
      const idx = Number(rowEl?.dataset.rowIdx);
      const row = draft[sec]?.[idx];
      if (row) expandedRowMore.add(row);
      const box = rowEl?.querySelector('[data-ref-box]');
      if (box) {
        box.open = true;
        box.querySelector('[data-k="imageUrl"]')?.focus();
      }
      return;
    }
    if (media) {
      const [sec, i] = media.dataset.media.split(':');
      const row = draft[sec]?.[+i];
      if (!row?.name.trim()) return toast('ใส่ชื่อท่าก่อนค้นหารูป', 'err');
      const localHit = findExistingExerciseImage(row.name);
      if (localHit) {
        manuallyEditedImageRows.delete(row);
        row.imageUrl = localHit;
        row.imageHint = '';
        renderSections();
        toast('ดึงรูปจากคลังท่าที่เคยบันทึกแล้ว');
        return;
      }
      media.disabled = true;
      findExerciseImage(row.name).then(hit => {
        if (!hit) return toast('ไม่พบภาพท่าที่ตรงกัน — วาง URL รูป/GIF เองได้');
        manuallyEditedImageRows.delete(row);
        row.imageUrl = hit.url;
        row.imageHint = '';
        renderSections();
        toast('เพิ่มรูปตัวอย่างจาก Free Exercise DB แล้ว');
      }).catch(err => toast(err.message, 'err')).finally(() => { media.disabled = false; });
      return;
    }
    const quickBtn = e.target.closest('[data-quick-routine]');
    if (quickBtn) {
      const k = quickBtn.dataset.quickRoutine;
      if (k === 'warmup' || k === 'cooldown') {
        const type = $('#w-type', root)?.value || 'full';
        const templateRows = buildShortRoutineRows(k, type);
        const { rows: nextRows, addedCount } = appendUniqueRoutineRows(draft[k], templateRows);
        draft[k] = nextRows;
        collapsedSections[k] = false;
        renderSections();
        const label = k === 'warmup' ? 'ชุดวอร์มอัพสั้น' : 'ชุดคูลดาวน์สั้น';
        toast(addedCount > 0 ? `เพิ่ม${label} ${addedCount} ท่าแล้ว` : `มีท่าใน${label}ครบแล้ว`);
      }
      return;
    }
    const toggleShort = e.target.closest('[data-toggle-short-routines]');
    if (toggleShort) {
      const nextHide = !getHideShortRoutinesPref();
      setHideShortRoutinesPref(nextHide);
      renderSections();
      toast(nextHide ? 'ซ่อนปุ่มชุดวอร์มอัพ/คูลดาวน์สั้นแล้ว (ข้อมูลเดิมไม่ถูกลบ)' : 'แสดงปุ่มชุดวอร์มอัพ/คูลดาวน์สั้นแล้ว');
      return;
    }
    const imgManageBtn = e.target.closest('[data-img-manage]');
    if (imgManageBtn) {
      const [sec, i] = imgManageBtn.dataset.imgManage.split(':');
      const row = draft[sec]?.[+i];
      if (!row?.name?.trim()) return toast('ใส่ชื่อท่าก่อนจัดการรูปประกอบ', 'err');
      openExerciseImageManager(row);
      return;
    }
    const reuseLibBtn = e.target.closest('[data-reuse-lib]');
    if (reuseLibBtn) {
      const [sec, i] = reuseLibBtn.dataset.reuseLib.split(':');
      const row = draft[sec]?.[+i];
      if (!row?.name?.trim()) return;
      const lib = findLibraryExerciseMatch(row.name);
      if (!lib) return toast('ไม่พบข้อมูลท่านี้ในคลัง', 'err');
      if (lib.weightKg != null) row.weightKg = lib.weightKg;
      if (lib.sets != null) row.sets = lib.sets;
      if (lib.reps != null) row.reps = lib.reps;
      if (lib.repUnit) row.repUnit = lib.repUnit;
      row.perSide = Boolean(lib.perSide);
      if (!row.note && lib.note) row.note = lib.note;
      if (lib.imageUrl) { row.imageUrl = lib.imageUrl; row.imageHint = ''; }
      if (Array.isArray(lib.images) && lib.images.length) row.images = lib.images.slice();
      renderSections();
      renderSmartMetaHint();
      toast(`ดึงข้อมูลและรูปเดิมของ "${row.name}" แล้ว`);
      return;
    }
    if (add) {
      const k = add.dataset.add;
      if (Object.hasOwn(collapsedSections, k)) collapsedSections[k] = false;
      draft[k].push(blankRow());
      renderSections();
      renderSmartMetaHint();
    }
    if (rm) { const [sec, i] = rm.dataset.rm.split(':'); draft[sec].splice(+i, 1); renderSections(); renderSmartMetaHint(); }
  });

  $('#w-import-toggle', root).addEventListener('click', () => {
    const panel = $('#w-import-panel', root);
    panel.classList.toggle('hidden');
    if (!panel.classList.contains('hidden')) $('#w-import-text', root).focus();
  });
  $('#w-import-close', root).addEventListener('click', () => $('#w-import-panel', root).classList.add('hidden'));
  $('#w-import-sample', root).addEventListener('click', () => {
    $('#w-import-text', root).value = SAMPLE_IMPORT_TEXT;
    runImportPreview();
  });
  $('#w-import-panel', root).addEventListener('click', e => {
    const presetBtn = e.target.closest('[data-w-preset]');
    if (!presetBtn) return;
    const preset = WORKOUT_PRESET_TEMPLATES[Number(presetBtn.dataset.wPreset)];
    if (!preset) return;
    $('#w-import-text', root).value = preset.text;
    runImportPreview();
    toast(`โหลดเทมเพลต "${preset.label}" แล้ว (0 โทเค็น)`);
  });
  $('#w-import-clear', root).addEventListener('click', () => clearImportBox({ keepOpen: true }));
  $('#w-import-parse', root).addEventListener('click', () => runImportPreview());
  $('#w-import-ai', root).addEventListener('click', runAiImportFormat);
  $('#w-import-preview', root).addEventListener('input', onImportPreviewInput);
  $('#w-import-preview', root).addEventListener('change', onImportPreviewInput);
  $('#w-import-preview', root).addEventListener('click', e => {
    const mediaBtn = e.target.closest('[data-imp-media]');
    if (mediaBtn && lastParsedImport) {
      const [sec, i] = mediaBtn.dataset.impMedia.split(':');
      const row = lastParsedImport.sections?.[sec]?.[+i];
      if (!row?.name?.trim()) return toast('ใส่ชื่อท่าก่อนค้นหารูป', 'err');
      const localHit = findExistingExerciseImage(row.name);
      if (localHit) {
        manuallyEditedImportRows.delete(row);
        row.imageUrl = localHit;
        row.imageHint = '';
        renderImportPreview();
        toast('ดึงรูปจากคลังท่าเดิมแล้ว');
        return;
      }
      mediaBtn.disabled = true;
      findExerciseImage(row.name).then(hit => {
        if (!hit) return toast('ไม่พบภาพท่าที่ตรงกัน — วาง URL รูป/GIF เองได้');
        manuallyEditedImportRows.delete(row);
        row.imageUrl = hit.url;
        row.imageHint = '';
        renderImportPreview();
        toast('เพิ่มรูปตัวอย่างแล้ว');
      }).catch(err => toast(err.message, 'err')).finally(() => { mediaBtn.disabled = false; });
      return;
    }
    const addBtn = e.target.closest('[data-imp-add]');
    if (addBtn && lastParsedImport) {
      const sec = addBtn.dataset.impAdd;
      (lastParsedImport.sections[sec] ||= []).push(blankRow());
      recountImportExercises();
      renderImportPreview();
      return;
    }
    const rmBtn = e.target.closest('[data-imp-rm]');
    if (rmBtn && lastParsedImport) {
      const [sec, i] = rmBtn.dataset.impRm.split(':');
      lastParsedImport.sections?.[sec]?.splice(+i, 1);
      recountImportExercises();
      renderImportPreview();
      return;
    }
    if (e.target.closest('#w-import-apply')) applyImportToForm();
    if (e.target.closest('#w-import-save-tpl')) saveImportAsTemplate();
    if (e.target.closest('#w-import-save-rec')) saveImportAsWorkout();
    if (e.target.closest('#w-import-start')) startImportActiveWorkout();
    if (e.target.closest('#w-import-copy')) copyFormattedImport();
  });

  $('#w-open-cal', root)?.addEventListener('click', () => {
    setWorkoutTab('history', { reset: false });
    renderWorkoutCalendar();
    $('#w-cal-card', root)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('#w-day-add-btn', root)?.addEventListener('click', () => {
    const form = $('#w-form-core', root);
    form?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('#w-type', root)?.focus({ preventScroll: true });
  });
  $('#w-cal-prev', root)?.addEventListener('click', () => shiftHistCalendarMonth(-1));
  $('#w-cal-next', root)?.addEventListener('click', () => shiftHistCalendarMonth(1));
  $('#w-cal-now', root)?.addEventListener('click', () => {
    const now = new Date();
    histCal = { y: now.getFullYear(), m: now.getMonth() };
    selectedHistCalDate = localDateStr(now);
    renderWorkoutCalendar();
  });
  const wCalGrid = $('#w-cal-grid', root);
  if (wCalGrid) {
    let calSwipe = null;
    wCalGrid.addEventListener('pointerdown', e => {
      if (e.button > 0) return;
      calSwipe = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    });
    wCalGrid.addEventListener('pointerup', e => {
      if (!calSwipe || e.pointerId !== calSwipe.pointerId) return;
      const dx = e.clientX - calSwipe.x;
      const dy = e.clientY - calSwipe.y;
      calSwipe = null;
      if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.35) {
        shiftHistCalendarMonth(dx < 0 ? 1 : -1);
      }
    });
    wCalGrid.addEventListener('pointercancel', () => { calSwipe = null; });
    wCalGrid.addEventListener('click', e => {
      const btn = e.target.closest('[data-wcal-date]');
      if (!btn) return;
      const ds = btn.dataset.wcalDate;
      selectedHistCalDate = selectedHistCalDate === ds ? '' : ds;
      renderWorkoutCalendar();
    });
  }
  $('#w-cal-selected-bar', root)?.addEventListener('click', e => {
    if (e.target.closest('[data-wcal-clear-sel]')) {
      selectedHistCalDate = '';
      renderWorkoutCalendar();
      return;
    }
    const planBtn = e.target.closest('[data-wcal-plan]');
    if (planBtn) {
      const targetDate = planBtn.dataset.wcalPlan || localDateStr();
      setWorkoutTab('plan', { reset: false });
      weekStart = mondayOf(targetDate);
      selectPlanDate(targetDate, { scrollMode: 'smooth' });
      window.scrollTo({ top: root.offsetTop, behavior: 'smooth' });
      return;
    }
    void handleRecordAction(e);
  });

  $('#w-wk-now', root).addEventListener('click', () => {
    const t = localDateStr();
    weekStart = mondayOf(t);
    selectPlanDate(t, { scrollMode: 'smooth' });
  });
  const shiftWorkoutPlanDate = days => {
    const base = $('#w-date', root)?.value || localDateStr();
    const next = addDays(base, days);
    weekStart = mondayOf(next);
    selectPlanDate(next, { scrollMode: 'smooth' });
  };
  $('#w-plan-wk-prev', root)?.addEventListener('click', () => shiftWorkoutPlanDate(-7));
  $('#w-plan-wk-next', root)?.addEventListener('click', () => shiftWorkoutPlanDate(7));
  $('#w-week-strip', root).addEventListener('click', e => {
    const b = e.target.closest('[data-wday]');
    if (b) {
      weekStart = mondayOf(b.dataset.wday);
      selectPlanDate(b.dataset.wday, { scrollMode: 'preserve' });
    }
  });
  $('#w-day-plans', root).addEventListener('click', handleRecordAction);
  $('#w-nextday-recovery', root).addEventListener('click', handleRecordAction);
  $('#w-history', root).addEventListener('click', handleRecordAction);
  ['w-hist-q', 'w-hist-from', 'w-hist-to'].forEach(id => {
    $('#' + id, root).addEventListener('input', renderHistory);
    $('#' + id, root).addEventListener('change', renderHistory);
  });
  $('#w-hist-status-tabs', root).addEventListener('click', e => {
    const tab = e.target.closest('[data-hstatus]');
    if (!tab) return;
    historyStatusFilter = tab.dataset.hstatus || 'all';
    renderHistory();
  });
  $('#w-hist-type', root)?.addEventListener('change', e => {
    historyTypeFilter = e.target.value || 'all';
    renderHistory();
  });
  $('#w-hist-clear', root).addEventListener('click', () => {
    historyStatusFilter = 'all';
    historyTypeFilter = 'all';
    $('#w-hist-q', root).value = '';
    $('#w-hist-from', root).value = '';
    $('#w-hist-to', root).value = '';
    if ($('#w-hist-type', root)) $('#w-hist-type', root).value = 'all';
    renderHistory();
  });
  $('#w-wk-prev', root)?.addEventListener('click', () => {
    if (!summaryWeekStart) summaryWeekStart = mondayOf(localDateStr());
    summaryWeekStart = addDays(summaryWeekStart, -7);
    renderWeeklySummaryCard();
  });
  $('#w-wk-next', root)?.addEventListener('click', () => {
    if (!summaryWeekStart) summaryWeekStart = mondayOf(localDateStr());
    summaryWeekStart = addDays(summaryWeekStart, 7);
    renderWeeklySummaryCard();
  });
  $('#w-wk-current', root)?.addEventListener('click', () => {
    summaryWeekStart = mondayOf(localDateStr());
    renderWeeklySummaryCard();
  });
  $('#w-week-copy', root)?.addEventListener('click', async () => {
    const start = summaryWeekStart || mondayOf(localDateStr());
    const sum = buildWeeklyWorkoutSummary(state.workouts || [], start);
    const ok = await copyTextSafe(formatWeeklyWorkoutSummaryText(sum));
    toast(ok ? 'คัดลอกสรุปประจำสัปดาห์แล้ว 📋' : 'คัดลอกไม่สำเร็จ', ok ? 'ok' : 'err');
  });
  $('#w-week-csv', root)?.addEventListener('click', () => {
    const start = summaryWeekStart || mondayOf(localDateStr());
    const end = addDays(start, 6);
    const list = (state.workouts || []).filter(w => w && w.date >= start && w.date <= end);
    const rows = buildWorkoutCsvRows(list);
    if (rows.length <= 1) return toast('ยังไม่มีรายการที่ทำแล้วในสัปดาห์นี้ให้ส่งออก', 'err');
    const csv = '\uFEFF' + rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `trackme-workout-${start}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(`ส่งออก CSV สัปดาห์ ${start} แล้ว`);
  });
  $('#w-smart-meta-hint', root)?.addEventListener('click', e => {
    const applyBtn = e.target.closest('[data-apply-smart-meta]');
    if (!applyBtn) return;
    const t = applyBtn.dataset.smartType || '';
    const g = applyBtn.dataset.smartGroup || '';
    if (t && TYPES[t]) $('#w-type', root).value = t;
    if (g && !$('#w-muscle', root).value.trim()) $('#w-muscle', root).value = g;
    syncWorkoutMetaDetails();
    burnPreview();
    toast('นำคำแนะนำไปใส่แล้ว (ปรับแก้เองได้ตลอด)');
  });
  $('#w-recovery-history', root)?.addEventListener('click', e => {
    const editBtn = e.target.closest('[data-recovery-detail]');
    if (editBtn) {
      const [wid, d] = editBtn.dataset.recoveryDetail.split(':');
      if (wid) openDetailedRecoveryModal(wid, d);
    }
  });

  $('#w-date', root).addEventListener('change', () => {
    const d = $('#w-date', root).value || localDateStr();
    weekStart = mondayOf(d);
    stripScrollMode = 'smooth';
    if (!editingId) $('#w-status', root).value = d > localDateStr() ? 'planned' : 'done';
    renderWeekStrip();
    renderEvalBox();
  });
  $('#w-status', root).addEventListener('change', () => renderEvalBox());
  $('#w-eval-body', root)?.addEventListener('click', e => {
    const compBtn = e.target.closest('[data-w-eval-comp]');
    if (compBtn) {
      const id = compBtn.dataset.wEvalComp;
      evalDraft.completionStatus = evalDraft.completionStatus === id ? '' : id;
      renderEvalBox();
      return;
    }
    const effortBtn = e.target.closest('[data-w-eval-effort]');
    if (effortBtn) {
      const id = effortBtn.dataset.wEvalEffort;
      evalDraft.effortLevel = evalDraft.effortLevel === id ? '' : id;
      evalEffortTouched = true;
      renderEvalBox();
      return;
    }
    const symBtn = e.target.closest('[data-w-eval-symptom]');
    if (symBtn) {
      const id = symBtn.dataset.wEvalSymptom;
      evalDraft.postSymptom = evalDraft.postSymptom === id ? '' : id;
      renderEvalBox();
      return;
    }
    const recBtn = e.target.closest('[data-w-eval-recovery]');
    if (recBtn) {
      const id = recBtn.dataset.wEvalRecovery;
      const d = $('#w-date', root)?.value || localDateStr();
      evalDraft.nextDayRecovery = evalDraft.nextDayRecovery === id ? '' : id;
      evalDraft.nextDayRecoveryDate = evalDraft.nextDayRecovery && isValidCalendarDate(d) ? addDays(d, 1) : '';
      renderEvalBox();
    }
  });

  $('#w-tpl', root).addEventListener('change', e => {
    const t = state.templates.find(x => x.id === e.target.value);
    if (t) loadTemplate(t);
    e.target.value = '';
  });
  $('#w-fill-images', root).addEventListener('click', fillMissingImages);
  $('#w-last', root).addEventListener('click', useLast);
  $('#w-clear', root).addEventListener('click', clearForm);
  $('#w-edit-cancel', root).addEventListener('click', clearForm);
  $('#w-copy-tpl', root).addEventListener('click', copyFormAsTemplate);
  $('#w-save', root).addEventListener('click', save);
  $('#w-active', root).addEventListener('click', startActiveWorkout);
  ['w-dur', 'w-int', 'w-type'].forEach(id => $('#' + id, root).addEventListener('input', burnPreview));
  burnPreview();

  $('#w-tpl-save', root).addEventListener('click', saveTemplatePrompt);
  $('#w-tpl-edit-save', root).addEventListener('click', saveEditedTemplate);
  $('#w-tpl-edit-cancel', root).addEventListener('click', exitTemplateEdit);
  $('#w-tpl-list', root).addEventListener('click', async e => {
    const startBtn = e.target.closest('[data-tstart]');
    const useBtn = e.target.closest('[data-tuse]');
    const editBtn = e.target.closest('[data-tedit]');
    const delBtn = e.target.closest('[data-tdel]');
    if (startBtn) {
      const t = state.templates.find(x => x.id === startBtn.dataset.tstart);
      if (t) {
        const cleanSec = cleanRowsObject(t.sections);
        const rows = SECTIONS.flatMap(([section, sectionLabel]) => (cleanSec[section] || []).map(r => ({ ...r, section, sectionLabel })));
        if (!rows.length) return toast('ยังไม่มีท่าในเทมเพลตนี้', 'err');
        const type = TYPES[t.type] ? t.type : 'other';
        await launchActiveWorkoutSession({
          rows,
          sections: cleanSec,
          type,
          intensity: 'moderate',
          title: (t.name || '').trim().slice(0, 100),
          muscleGroup: (t.muscleGroup || '').trim().slice(0, 100),
          durInput: t.durationMin ?? null,
          date: localDateStr(),
          baseNote: '',
          recordId: null
        });
      }
      return;
    }
    if (useBtn) {
      const t = state.templates.find(x => x.id === useBtn.dataset.tuse);
      if (t) { setWorkoutTab('plan'); loadTemplate(t); window.scrollTo({ top: root.offsetTop, behavior: 'smooth' }); }
    }
    if (editBtn) startTemplateEdit(editBtn.dataset.tedit);
    if (delBtn) {
      if (guardPreviewWrite('การลบเทมเพลตออกกำลังกาย')) return;
      const uid = state.uid;
      const epoch = getAuthEpoch();
      if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
      const tpl = state.templates.find(x => x.id === delBtn.dataset.tdel);
      const tplName = String(tpl?.name || '').trim();
      const usedCount = tplName
        ? (state.workouts || []).filter(w => String(w.title || '').trim() === tplName).length
        : 0;
      const impactMsg = usedCount > 0
        ? `\n\nผลกระทบ: พบแผน/ประวัติออกกำลังกายที่เคยใช้ชื่อ “${tplName}” อยู่ ${usedCount} รายการ — การลบเทมเพลตจะลบเฉพาะแม่แบบ ไม่ลบแผนหรือประวัติที่บันทึกไปแล้ว`
        : '';
      const ok = await confirmDialog({
        title: 'ลบเทมเพลตออกกำลังกาย?',
        message: `ต้องการลบเทมเพลต "${tpl?.name || 'นี้'}" ใช่หรือไม่?${impactMsg}`,
        confirmText: 'ลบเทมเพลต',
        cancelText: 'ยกเลิก',
        danger: true
      });
      if (!ok || !isAuthEpochCurrent(epoch, uid)) return;
      const tplId = delBtn.dataset.tdel;
      await workoutSubmitLock.run(`del-tpl:${tplId}`, async () => {
        delBtn.disabled = true;
        try {
          await recordRepository.delete(uid, 'workout_templates', tplId);
          if (!isAuthEpochCurrent(epoch, uid)) return;
          if (editingTemplateId === tplId) exitTemplateEdit();
          toast('ลบเทมเพลตแล้ว');
        } catch (err) {
          if (isAuthEpochCurrent(epoch, uid)) toast('ลบไม่สำเร็จ: ' + err.message, 'err');
        } finally {
          if (delBtn.isConnected) delBtn.disabled = false;
        }
      });
    }
  });

  historyStatusFilter = 'all';
  historyTypeFilter = 'all';
  summaryWeekStart = mondayOf(localDateStr());
  setWorkoutTab('plan', { reset: true });
  const preferredType = readQuickDefaults(state.uid).workoutType;
  if (!editingId && preferredType && TYPES[preferredType] && $('#w-type', root)) {
    $('#w-type', root).value = preferredType;
  }
  render();
}

function openExerciseImageManager(row) {
  const exName = String(row?.name || '').trim();
  if (!exName) return;
  const renderModalContent = (el, close) => {
    const { primaryUrl, images } = collectExerciseImageUrls(exName, row);
    const activePrimary = safeHttpUrl(row.imageUrl) || primaryUrl;
    el.innerHTML = `
      <div class="space-y-3">
        <div class="flex items-center justify-between gap-2">
          <h3 class="font-bold text-slate-800 text-sm inline-flex items-center gap-1.5 min-w-0">${iconSvg('images', { size: 16, className: 'text-brand shrink-0' })}<span class="truncate">จัดการรูปประกอบ: ${esc(exName)}</span></h3>
          <button type="button" data-close class="tm-modal-close shrink-0" aria-label="ปิด">${iconSvg('close', { size: 18 })}</button>
        </div>
        <p class="text-[11px] text-slate-500">URL ภายนอกจะจัดการเฉพาะลิงก์อ้างอิงในแอปเท่านั้น ไม่ลบไฟล์ต้นทาง</p>
        ${images.length ? `
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[45vh] overflow-y-auto p-0.5">
            ${images.map((url, idx) => {
              const isPrimary = url === activePrimary;
              return `
                <div class="rounded-xl border ${isPrimary ? 'border-brand bg-sky-50/50' : 'border-slate-200 bg-white'} p-2 space-y-2">
                  <div class="aspect-square rounded-lg bg-slate-50 border border-slate-100 overflow-hidden flex items-center justify-center">
                    <img src="${esc(url)}" alt="รูปท่า ${esc(exName)} #${idx + 1}" referrerpolicy="no-referrer" class="w-full h-full object-contain">
                  </div>
                  <div class="flex flex-col gap-1">
                    ${isPrimary
                      ? `<span class="text-[11px] font-semibold text-brand-dark text-center py-1">★ รูปหลัก</span>`
                      : `<button type="button" data-eximg-primary="${esc(url)}" class="btn btn-soft btn-sm !min-h-[34px] text-[11px]">ตั้งเป็นรูปหลัก</button>`}
                    <button type="button" data-eximg-del="${esc(url)}" class="btn btn-ghost btn-sm !min-h-[34px] text-[11px] text-rose-700">${images.length <= 1 ? 'ลบไม่ได้ (รูปสุดท้าย)' : 'ลบลิงก์รูป'}</button>
                  </div>
                </div>`;
            }).join('')}
          </div>` : `<div class="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-500">ยังไม่มีรูปสำหรับท่านี้ — เพิ่มลิงก์รูป/GIF ด้านล่างได้เลย</div>`}
        <div class="pt-2 border-t border-slate-100 flex flex-wrap gap-2">
          <input id="w-eximg-new-url" type="url" class="input text-xs flex-1 min-w-[200px]" placeholder="https://... (วาง URL รูป/GIF)" aria-label="เพิ่ม URL รูปใหม่">
          <button type="button" id="w-eximg-add-btn" class="btn btn-primary btn-sm min-h-[40px]">${iconSvg('plus', { size: 13 })} เพิ่มรูป</button>
        </div>
        <div class="flex justify-end">
          <button type="button" data-close class="btn btn-ghost btn-sm">ปิด</button>
        </div>
      </div>`;
    el.querySelectorAll('[data-close]').forEach(btn => btn.addEventListener('click', close));
    el.querySelector('#w-eximg-add-btn')?.addEventListener('click', () => {
      const urlVal = safeHttpUrl(el.querySelector('#w-eximg-new-url')?.value || '');
      if (!urlVal) return toast('กรุณากรอก URL รูปภาพที่ขึ้นต้นด้วย http:// หรือ https://', 'err');
      const res = addExerciseImage(exName, urlVal, { setPrimary: !activePrimary, seedUrls: images });
      if (!res.ok) return toast('เพิ่มรูปไม่สำเร็จ', 'err');
      row.images = res.images;
      row.imageUrl = res.primaryUrl;
      row.imageHint = '';
      renderSections();
      renderModalContent(el, close);
      toast('เพิ่มลิงก์รูปแล้ว');
    });
    el.querySelectorAll('[data-eximg-primary]').forEach(btn => {
      btn.addEventListener('click', () => {
        const targetUrl = btn.dataset.eximgPrimary;
        const res = setPrimaryExerciseImage(exName, targetUrl, { seedUrls: images });
        if (res.ok) {
          row.imageUrl = res.primaryUrl;
          row.images = res.images;
          renderSections();
          renderModalContent(el, close);
          toast('ตั้งเป็นรูปหลักแล้ว');
        }
      });
    });
    el.querySelectorAll('[data-eximg-del]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const targetUrl = btn.dataset.eximgDel;
        if (images.length <= 1) {
          toast('ไม่สามารถลบรูปสุดท้ายได้ เพื่อไม่ให้กรอบรูปว่างเสีย — เพิ่มรูปใหม่ก่อนแล้วค่อยลบ', 'err');
          return;
        }
        const ok = await confirmDialog({
          title: 'ลบลิงก์รูปภาพนี้?',
          message: `ต้องการลบลิงก์รูปนี้ออกจากท่า "${exName}" ใช่หรือไม่? (จะไม่ลบไฟล์ต้นทางจากเว็บไซต์ภายนอก)`,
          confirmText: 'ลบลิงก์',
          cancelText: 'ยกเลิก',
          danger: true
        });
        if (!ok) return;
        const res = removeExerciseImage(exName, targetUrl, { seedUrls: images });
        if (!res.ok && res.reason === 'last_image') {
          toast('ไม่สามารถลบรูปสุดท้ายได้', 'err');
          return;
        }
        if (res.ok) {
          row.images = res.images;
          row.imageUrl = res.primaryUrl;
          renderSections();
          renderModalContent(el, close);
          toast('ลบลิงก์รูปออกแล้ว');
        }
      });
    });
  };
  const modal = openModal('<div id="w-eximg-modal-body"></div>', { size: 'lg' });
  const container = modal.el.querySelector('#w-eximg-modal-body') || modal.el;
  renderModalContent(container, modal.close);
}

function openDetailedRecoveryModal(workoutId, defaultDate = '') {
  const target = (state.workouts || []).find(x => x.id === workoutId);
  if (!target) return;
  const draftRec = {
    nextDayRecovery: target.nextDayRecovery || '',
    nextDayRecoveryDate: target.nextDayRecoveryDate || defaultDate || (target.date ? addDays(target.date, 1) : localDateStr()),
    nextDayRecoveryScore: target.nextDayRecoveryScore ?? null,
    sorenessLevel: target.sorenessLevel || '',
    sorenessAreas: Array.isArray(target.sorenessAreas) ? target.sorenessAreas.slice() : [],
    recoveryNote: target.recoveryNote || '',
    recoveryUnrelated: Boolean(target.recoveryUnrelated),
    recoveryCauseNote: target.recoveryCauseNote || ''
  };
  const titleLabel = target.title || formatWorkoutTypeLabel(target.type, target.typeLabel);
  const modal = openModal('<div id="w-rec-modal-body"></div>', { size: 'lg' });
  const container = modal.el.querySelector('#w-rec-modal-body') || modal.el;

  const paint = () => {
    const corr = analyzeSorenessCorrelation(target, draftRec.sorenessAreas, { unrelated: draftRec.recoveryUnrelated });
    container.innerHTML = `
      <div class="space-y-3.5 text-xs">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <h3 class="font-bold text-slate-800 text-sm">บันทึกการฟื้นตัว &amp; ความตึงกล้ามเนื้อ</h3>
            <p class="text-[11px] text-slate-500">เชื่อมกับ: ${esc(titleLabel)} (${esc(fmtDate(target.date))})</p>
          </div>
          <button type="button" data-rec-close class="tm-modal-close shrink-0" aria-label="ปิด">${iconSvg('close', { size: 18 })}</button>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label class="lbl" for="w-rec-date">วันที่บันทึกการฟื้นตัว (ย้อนหลังได้)</label>
            <input id="w-rec-date" type="date" class="input text-xs" value="${esc(draftRec.nextDayRecoveryDate)}">
          </div>
          <div>
            <label class="lbl" for="w-rec-score">คะแนนฟื้นตัวรวม (1–10)</label>
            <input id="w-rec-score" type="number" min="1" max="10" inputmode="numeric" class="input text-xs tabular-nums" value="${draftRec.nextDayRecoveryScore ?? ''}" placeholder="เช่น 8">
          </div>
        </div>
        <div class="space-y-1.5">
          <p class="font-semibold text-slate-700">ภาพรวมการฟื้นตัว</p>
          <div class="grid grid-cols-3 gap-1.5">
            ${NEXT_DAY_RECOVERIES.map(opt => `<button type="button" data-rm-rec="${opt.id}" aria-pressed="${draftRec.nextDayRecovery === opt.id}" class="wa-eval-btn justify-center !min-h-[40px] ${draftRec.nextDayRecovery === opt.id ? 'is-active' : ''}">${esc(opt.label)}</button>`).join('')}
          </div>
        </div>
        <div class="space-y-1.5">
          <p class="font-semibold text-slate-700">ระดับความปวดตึง (Soreness)</p>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            ${SORENESS_LEVELS.map(opt => `<button type="button" data-rm-sore="${opt.id}" aria-pressed="${draftRec.sorenessLevel === opt.id}" class="wa-eval-btn justify-center !min-h-[40px] ${draftRec.sorenessLevel === opt.id ? 'is-active' : ''}">${esc(opt.label)}</button>`).join('')}
          </div>
        </div>
        <div class="space-y-1.5">
          <p class="font-semibold text-slate-700">บริเวณที่รู้สึกตึง/ล้า (เลือกได้หลายจุด)</p>
          <div class="flex flex-wrap gap-1.5">
            ${SORENESS_AREAS.map(a => {
              const on = draftRec.sorenessAreas.includes(a.id);
              return `<button type="button" data-rm-area="${a.id}" aria-pressed="${on}" class="chip !min-h-[36px] text-xs ${on ? 'bg-brand-fill text-white font-semibold' : 'bg-slate-100 text-slate-700'}">${esc(a.label)}</button>`;
            }).join('')}
          </div>
          ${corr.message ? `<p class="rounded-lg px-2.5 py-1.5 text-[11px] ${corr.isPossibleMatch ? 'bg-sky-50 border border-sky-200 text-sky-900' : 'bg-slate-50 border border-slate-200 text-slate-600'}">${esc(corr.message)}</p>` : ''}
        </div>
        <label class="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input id="w-rec-unrelated" type="checkbox" class="w-4 h-4 accent-brand" ${draftRec.recoveryUnrelated ? 'checked' : ''}>
          <span>ไม่เกี่ยวข้องกับการฝึกนี้ / มาจากสาเหตุอื่น</span>
        </label>
        ${draftRec.recoveryUnrelated ? `<div><label class="lbl" for="w-rec-cause">สาเหตุอื่น (ไม่บังคับ)</label><input id="w-rec-cause" class="input text-xs" placeholder="เช่น นั่งทำงานนาน, นอนตกหมอน" value="${esc(draftRec.recoveryCauseNote)}"></div>` : ''}
        <div>
          <label class="lbl" for="w-rec-note">โน้ตเพิ่มเติม</label>
          <textarea id="w-rec-note" rows="2" class="input text-xs" placeholder="เช่น ตึงหน้าขาตอนขึ้นบันได">${esc(draftRec.recoveryNote)}</textarea>
        </div>
        <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button type="button" data-rec-close class="btn btn-ghost btn-sm">ยกเลิก</button>
          <button type="button" id="w-rec-save-btn" class="btn btn-primary btn-sm min-h-[42px]">${iconSvg('save', { size: 14 })} บันทึกการฟื้นตัว</button>
        </div>
      </div>`;
    const captureInputs = () => {
      draftRec.nextDayRecoveryDate = container.querySelector('#w-rec-date')?.value || draftRec.nextDayRecoveryDate;
      const scRaw = container.querySelector('#w-rec-score')?.value.trim();
      draftRec.nextDayRecoveryScore = scRaw === '' ? null : Number(scRaw);
      draftRec.recoveryNote = container.querySelector('#w-rec-note')?.value || '';
      const causeEl = container.querySelector('#w-rec-cause');
      if (causeEl) draftRec.recoveryCauseNote = causeEl.value || '';
    };
    container.querySelectorAll('[data-rec-close]').forEach(b => b.addEventListener('click', modal.close));
    container.querySelectorAll('[data-rm-rec]').forEach(b => b.addEventListener('click', () => {
      captureInputs();
      const id = b.dataset.rmRec;
      draftRec.nextDayRecovery = draftRec.nextDayRecovery === id ? '' : id;
      paint();
    }));
    container.querySelectorAll('[data-rm-sore]').forEach(b => b.addEventListener('click', () => {
      captureInputs();
      const id = b.dataset.rmSore;
      draftRec.sorenessLevel = draftRec.sorenessLevel === id ? '' : id;
      paint();
    }));
    container.querySelectorAll('[data-rm-area]').forEach(b => b.addEventListener('click', () => {
      captureInputs();
      const id = b.dataset.rmArea;
      draftRec.sorenessAreas = draftRec.sorenessAreas.includes(id)
        ? draftRec.sorenessAreas.filter(x => x !== id)
        : [...draftRec.sorenessAreas, id];
      paint();
    }));
    container.querySelector('#w-rec-unrelated')?.addEventListener('change', e => {
      captureInputs();
      draftRec.recoveryUnrelated = Boolean(e.target.checked);
      paint();
    });
    container.querySelector('#w-rec-save-btn')?.addEventListener('click', async () => {
      if (guardPreviewWrite('การบันทึกการฟื้นตัว')) return;
      captureInputs();
      const uid = state.uid;
      const epoch = getAuthEpoch();
      if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
      if (draftRec.nextDayRecoveryScore !== null && (!Number.isFinite(draftRec.nextDayRecoveryScore) || draftRec.nextDayRecoveryScore < 1 || draftRec.nextDayRecoveryScore > 10)) {
        toast('คะแนนฟื้นตัวต้องอยู่ระหว่าง 1–10', 'err');
        return;
      }
      if (!isValidCalendarDate(draftRec.nextDayRecoveryDate)) {
        toast('กรุณาเลือกวันที่บันทึกการฟื้นตัวให้ถูกต้อง', 'err');
        return;
      }
      const saveBtn = container.querySelector('#w-rec-save-btn');
      await workoutSubmitLock.run(`recovery-detail:${workoutId}`, async () => {
        if (saveBtn) saveBtn.disabled = true;
        try {
          const patch = {
            nextDayRecovery: draftRec.nextDayRecovery || null,
            nextDayRecoveryDate: draftRec.nextDayRecoveryDate,
            nextDayRecoveryScore: draftRec.nextDayRecoveryScore != null ? Math.round(draftRec.nextDayRecoveryScore) : null,
            sorenessLevel: draftRec.sorenessLevel || null,
            sorenessAreas: draftRec.sorenessAreas,
            recoveryNote: draftRec.recoveryNote.trim().slice(0, 500) || null,
            recoveryUnrelated: draftRec.recoveryUnrelated || null,
            recoveryCauseNote: draftRec.recoveryUnrelated ? (draftRec.recoveryCauseNote.trim().slice(0, 200) || null) : null,
            updatedAt: new Date()
          };
          await recordRepository.update(uid, 'workout_records', workoutId, patch);
          if (!isAuthEpochCurrent(epoch, uid)) return;
          Object.assign(target, patch);
          modal.close();
          renderWeekStrip();
          renderWeeklySummaryCard();
          renderHistory();
          toast('บันทึกการฟื้นตัวเรียบร้อยแล้ว');
        } catch (err) {
          if (isAuthEpochCurrent(epoch, uid)) toast('บันทึกไม่สำเร็จ: ' + err.message, 'err');
        } finally {
          if (saveBtn?.isConnected) saveBtn.disabled = false;
        }
      });
    });
  };
  paint();
}

function syncWorkoutMetaDetails({ forceOpen = null } = {}) {
  const box = $('#w-meta-more', root);
  if (!box) return;
  if (typeof forceOpen === 'boolean') {
    box.open = forceOpen;
    return;
  }
  const hasMeta = Boolean(
    $('#w-title', root)?.value?.trim() ||
    $('#w-muscle', root)?.value?.trim() ||
    $('#w-tpl', root)?.value
  );
  if (hasMeta) box.open = true;
}

function loadTemplate(t, silent = false) {
  if (!t) return;
  if (t.name) $('#w-title', root).value = t.name;
  if (t.muscleGroup) $('#w-muscle', root).value = t.muscleGroup;
  if (t.durationMin) $('#w-dur', root).value = String(t.durationMin);
  syncWorkoutMetaDetails();
  loadSections(t.sections, t.type, silent);
  burnPreview();
}

function selectPlanDate(d, { scrollMode = 'preserve' } = {}) {
  stripScrollMode = scrollMode;
  $('#w-date', root).value = d;
  if (!editingId) $('#w-status', root).value = d > localDateStr() ? 'planned' : 'done';
  renderWeekStrip();
  renderEvalBox();
}

async function saveNextDayRecovery(workoutId, recoveryId, recoveryDate) {
  if (guardPreviewWrite('การบันทึกการฟื้นตัวในวันถัดไป')) return;
  if (savingRecoveryIds.has(workoutId)) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid) return;
  const target = state.workouts.find(x => x.id === workoutId);
  if (!target) return;
  const nextVal = target.nextDayRecovery === recoveryId ? '' : recoveryId;
  const nextDateVal = nextVal ? (recoveryDate || addDays(target.date || localDateStr(), 1)) : '';
  const feedbackMsg = nextVal
    ? `บันทึกการฟื้นตัว (${formatRecoveryLabel(nextVal)}) เข้าวันที่ ${fmtDate(target.date)} แล้ว`
    : 'ล้างบันทึกการฟื้นตัวแล้ว';
  const lockToken = {};
  savingRecoveryIds.set(workoutId, lockToken);
  try {
    await recordRepository.update(uid, 'workout_records', workoutId, {
      nextDayRecovery: nextVal || null,
      nextDayRecoveryDate: nextVal ? nextDateVal : null,
      updatedAt: new Date()
    });
    if (!isAuthEpochCurrent(epoch, uid)) return;
    target.nextDayRecovery = nextVal || null;
    target.nextDayRecoveryDate = nextDateVal || null;
    setRecoveryFeedback(workoutId, feedbackMsg);
    renderWeekStrip();
    renderHistory();
    flashRecoveryBox = false;
    toast(feedbackMsg);
  } catch (err) {
    if (!isAuthEpochCurrent(epoch, uid)) return;
    toast('บันทึกไม่สำเร็จ: ' + err.message, 'err');
  } finally {
    if (savingRecoveryIds.get(workoutId) === lockToken) savingRecoveryIds.delete(workoutId);
  }
}

async function handleRecordAction(e) {
  const recDetailBtn = e.target.closest('[data-recovery-detail]');
  if (recDetailBtn) {
    const [workoutId, d] = recDetailBtn.dataset.recoveryDetail.split(':');
    if (workoutId) openDetailedRecoveryModal(workoutId, d);
    return;
  }
  const inlineToggleBtn = e.target.closest('[data-inline-edit-toggle]');
  if (inlineToggleBtn) {
    const wid = inlineToggleBtn.dataset.inlineEditToggle;
    inlineEditWorkoutId = inlineEditWorkoutId === wid ? '' : wid;
    renderHistory();
    return;
  }
  const inlineCancelBtn = e.target.closest('[data-inline-edit-cancel]');
  if (inlineCancelBtn) {
    inlineEditWorkoutId = '';
    renderHistory();
    return;
  }
  const inlineSaveBtn = e.target.closest('[data-inline-edit-save]');
  if (inlineSaveBtn) {
    if (guardPreviewWrite('การแก้ไขบันทึกออกกำลังกาย')) return;
    const uid = state.uid;
    const epoch = getAuthEpoch();
    if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
    const wid = inlineSaveBtn.dataset.inlineEditSave;
    const target = state.workouts.find(x => x.id === wid);
    if (!target) return;
    const panel = inlineSaveBtn.closest('[data-inline-edit-panel]');
    if (!panel) return;
    const durRaw = panel.querySelector('[data-ie-dur]')?.value.trim();
    const nextDur = durRaw === '' ? null : Number(durRaw);
    if (nextDur !== null && (!Number.isFinite(nextDur) || nextDur < 0 || nextDur > 1440)) {
      toast('ระยะเวลาต้องอยู่ระหว่าง 0–1,440 นาที', 'err');
      return;
    }
    const nextSections = {
      warmup: Array.isArray(target.sections?.warmup) ? target.sections.warmup.map(r => ({ ...r })) : [],
      main: Array.isArray(target.sections?.main) ? target.sections.main.map(r => ({ ...r })) : [],
      cooldown: Array.isArray(target.sections?.cooldown) ? target.sections.cooldown.map(r => ({ ...r })) : []
    };
    let badMsg = '';
    panel.querySelectorAll('[data-ie-row]').forEach(rowEl => {
      if (badMsg) return;
      const sec = rowEl.dataset.ieSec;
      const idx = Number(rowEl.dataset.ieIdx);
      const item = nextSections[sec]?.[idx];
      if (!item) return;
      const wRaw = rowEl.querySelector('[data-ie-weight]')?.value.trim();
      const sRaw = rowEl.querySelector('[data-ie-sets]')?.value.trim();
      const rRaw = rowEl.querySelector('[data-ie-reps]')?.value.trim();
      const wVal = wRaw === '' ? null : Number(wRaw);
      const sVal = sRaw === '' ? 1 : Math.round(Number(sRaw));
      const rVal = rRaw === '' ? null : Number(rRaw);
      if (wVal !== null && (!Number.isFinite(wVal) || wVal < 0 || wVal >= 100000)) badMsg = `น้ำหนักของ "${item.name}" ไม่ถูกต้อง`;
      else if (!Number.isFinite(sVal) || sVal < 1 || sVal > 99) badMsg = `จำนวนเซตของ "${item.name}" ต้องเป็น 1–99`;
      else if (rVal !== null && (!Number.isFinite(rVal) || rVal < 0 || rVal >= 100000)) badMsg = `จำนวนครั้ง/เวลาของ "${item.name}" ไม่ถูกต้อง`;
      else {
        item.weightKg = wVal;
        item.sets = sVal;
        item.reps = rVal;
      }
    });
    if (badMsg) return toast(badMsg, 'err');
    await workoutSubmitLock.run(`inline-edit:${wid}`, async () => {
      inlineSaveBtn.disabled = true;
      try {
        const cleanSec = cleanRowsObject(nextSections);
        const estKcal = estimateBurn(target.type, target.intensity || 'moderate', nextDur, currentWeightKg());
        const patch = { sections: cleanSec, durationMin: nextDur, estKcal, updatedAt: new Date() };
        await recordRepository.update(uid, 'workout_records', wid, patch);
        if (!isAuthEpochCurrent(epoch, uid)) return;
        Object.assign(target, patch);
        inlineEditWorkoutId = '';
        renderWeeklySummaryCard();
        renderWorkoutCalendar();
        renderHistory();
        toast('บันทึกการแก้ไขเรียบร้อยแล้ว');
      } catch (err) {
        if (isAuthEpochCurrent(epoch, uid)) toast('บันทึกไม่สำเร็จ: ' + err.message, 'err');
      } finally {
        if (inlineSaveBtn.isConnected) inlineSaveBtn.disabled = false;
      }
    });
    return;
  }
  const fbToggleBtn = e.target.closest('[data-edit-ex-fb]');
  if (fbToggleBtn) {
    const key = fbToggleBtn.dataset.editExFb;
    inlineEditFbKey = inlineEditFbKey === key ? '' : key;
    renderHistory();
    return;
  }
  const fbSaveBtn = e.target.closest('[data-save-ex-fb]');
  if (fbSaveBtn) {
    if (guardPreviewWrite('การแก้ไขผลประเมินท่า')) return;
    const uid = state.uid;
    const epoch = getAuthEpoch();
    if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
    const wid = fbSaveBtn.dataset.saveExFb;
    const exName = fbSaveBtn.dataset.exName || '';
    const plannedSets = Number(fbSaveBtn.dataset.plannedSets) || 1;
    const target = state.workouts.find(x => x.id === wid);
    if (!target || !exName) return;
    const box = fbSaveBtn.closest('[data-ex-fb-panel]');
    const rpeRaw = box?.querySelector('[data-fb-rpe]')?.value.trim();
    const rirRaw = box?.querySelector('[data-fb-rir]')?.value.trim();
    const rpe = rpeRaw === '' ? null : Number(rpeRaw);
    const rir = rirRaw === '' ? null : Number(rirRaw);
    if (rpe !== null && (!Number.isInteger(rpe) || rpe < 1 || rpe > 10)) return toast('RPE ต้องเป็นเลข 1–10', 'err');
    if (rir !== null && (!Number.isInteger(rir) || rir < 0 || rir > 10)) return toast('RIR ต้องเป็นเลข 0–10', 'err');
    await workoutSubmitLock.run(`ex-fb:${wid}:${exName}`, async () => {
      fbSaveBtn.disabled = true;
      try {
        const nextFb = buildExerciseFeedbackPatch(target.exerciseFeedback, exName, {
          rpe,
          rir,
          completedSets: plannedSets,
          plannedSets
        });
        const patch = { exerciseFeedback: nextFb, updatedAt: new Date() };
        await recordRepository.update(uid, 'workout_records', wid, patch);
        if (!isAuthEpochCurrent(epoch, uid)) return;
        Object.assign(target, patch);
        inlineEditFbKey = '';
        renderWeeklySummaryCard();
        renderHistory();
        toast(`อัปเดตผลประเมินท่า "${exName}" แล้ว`);
      } catch (err) {
        if (isAuthEpochCurrent(epoch, uid)) toast('บันทึกไม่สำเร็จ: ' + err.message, 'err');
      } finally {
        if (fbSaveBtn.isConnected) fbSaveBtn.disabled = false;
      }
    });
    return;
  }
  const recBtn = e.target.closest('[data-recovery-set]');
  if (recBtn) {
    const [workoutId, recoveryId, recoveryDate] = recBtn.dataset.recoverySet.split(':');
    if (workoutId && recoveryId) {
      await saveNextDayRecovery(workoutId, recoveryId, recoveryDate);
    }
    return;
  }
  const startBtn = e.target.closest('[data-start-workout]');
  const doneBtn = e.target.closest('[data-done-workout]');
  const editBtn = e.target.closest('[data-edit-workout]');
  const againBtn = e.target.closest('[data-again]');
  const delBtn = e.target.closest('[data-del]');
  if (startBtn) {
    const w = state.workouts.find(x => x.id === startBtn.dataset.startWorkout);
    if (w) {
      const cleanSec = cleanRowsObject(w.sections);
      const rows = SECTIONS.flatMap(([section, sectionLabel]) => (cleanSec[section] || []).map(r => ({ ...r, section, sectionLabel })));
      if (!rows.length) return toast('ยังไม่มีท่าในแผนนี้', 'err');
      const type = TYPES[w.type] ? w.type : 'other';
      const intensity = ['light', 'moderate', 'vigorous'].includes(w.intensity) ? w.intensity : 'moderate';
      await launchActiveWorkoutSession({
        rows,
        sections: cleanSec,
        type,
        intensity,
        title: (w.title || '').trim().slice(0, 100),
        muscleGroup: (w.muscleGroup || '').trim().slice(0, 100),
        durInput: w.durationMin ?? null,
        date: w.status === 'planned' ? (w.date || localDateStr()) : localDateStr(),
        baseNote: w.note || '',
        recordId: w.status === 'planned' ? w.id : null,
        onSaved: () => {
          if (editingId && w.status === 'planned' && editingId === w.id) clearForm();
        }
      });
    }
    return;
  }
  if (doneBtn) {
    if (guardPreviewWrite('การเปลี่ยนสถานะออกกำลังกาย')) return;
    const uid = state.uid;
    const epoch = getAuthEpoch();
    if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
    const doneId = doneBtn.dataset.doneWorkout;
    await workoutSubmitLock.run(`done-workout:${doneId}`, async () => {
      doneBtn.disabled = true;
      try {
        await recordRepository.update(uid, 'workout_records', doneId, { status: 'done', updatedAt: new Date() });
        if (isAuthEpochCurrent(epoch, uid)) toast('อัปเดตเป็นทำเสร็จแล้ว 💪');
      } catch (err) {
        if (isAuthEpochCurrent(epoch, uid)) toast(err.message, 'err');
      } finally {
        if (doneBtn.isConnected) doneBtn.disabled = false;
      }
    });
    return;
  }
  if (editBtn) startRecordEdit(editBtn.dataset.editWorkout);
  if (againBtn) {
    const r = state.workouts.find(x => x.id === againBtn.dataset.again);
    if (r) {
      setWorkoutTab('plan');
      editingId = null;
      updateRecordEditUi();
      $('#w-title', root).value = r.title || '';
      $('#w-muscle', root).value = r.muscleGroup || '';
      $('#w-int', root).value = ['light', 'moderate', 'vigorous'].includes(r.intensity) ? r.intensity : 'moderate';
      if (r.durationMin) $('#w-dur', root).value = String(r.durationMin);
      syncWorkoutMetaDetails();
      loadSections(r.sections, r.type);
      burnPreview();
      window.scrollTo({ top: root.offsetTop, behavior: 'smooth' });
    }
  }
  if (delBtn) {
    if (guardPreviewWrite('การลบบันทึกออกกำลังกาย')) return;
    const uid = state.uid;
    const epoch = getAuthEpoch();
    if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
    const item = state.workouts.find(x => x.id === delBtn.dataset.del);
    const isPlan = item?.status === 'planned';
    const itemLabel = item?.title || TYPES[item?.type] || 'รายการนี้';
    const dateLabel = item?.date ? ` (${fmtDate(item.date)})` : '';
    const ok = await confirmDialog({
      title: isPlan ? 'ลบแผนที่วางไว้?' : 'ลบบันทึกการออกกำลังกาย?',
      message: `ต้องการลบ "${itemLabel}"${dateLabel} ออกจากรายการใช่หรือไม่?`,
      confirmText: isPlan ? 'ลบแผน' : 'ลบบันทึก',
      cancelText: 'ยกเลิก',
      danger: true
    });
    if (!ok || !isAuthEpochCurrent(epoch, uid)) return;
    const delId = delBtn.dataset.del;
    await workoutSubmitLock.run(`del-workout:${delId}`, async () => {
      delBtn.disabled = true;
      try {
        await recordRepository.delete(uid, 'workout_records', delId);
        if (!isAuthEpochCurrent(epoch, uid)) return;
        if (editingId === delId) clearForm();
        toast(isPlan ? 'ลบแผนที่วางไว้แล้ว' : 'ลบบันทึกแล้ว');
      } catch (err) {
        if (isAuthEpochCurrent(epoch, uid)) toast('ลบไม่สำเร็จ: ' + err.message, 'err');
      } finally {
        if (delBtn.isConnected) delBtn.disabled = false;
      }
    });
  }
}

function updateRecordEditUi() {
  const isEdit = !!editingId;
  $('#w-edit-badge', root).classList.toggle('hidden', !isEdit);
  $('#w-edit-cancel', root).classList.toggle('hidden', !isEdit);
  $('#w-save', root).innerHTML = isEdit
    ? `${iconSvg('save', { size: 15 })} บันทึกการแก้ไข`
    : `${iconSvg('check', { size: 15 })} บันทึกการออกกำลังกาย`;
}

function startRecordEdit(id) {
  const r = state.workouts.find(x => x.id === id);
  if (!r) return;
  setWorkoutTab('plan');
  editingId = r.id;
  $('#w-date', root).value = r.date || localDateStr();
  weekStart = mondayOf($('#w-date', root).value);
  stripScrollMode = 'smooth';
  $('#w-status', root).value = r.status === 'planned' ? 'planned' : 'done';
  $('#w-type', root).value = TYPES[r.type] ? r.type : 'other';
  $('#w-title', root).value = r.title || '';
  $('#w-muscle', root).value = r.muscleGroup || '';
  $('#w-dur', root).value = r.durationMin ?? '';
  $('#w-int', root).value = ['light', 'moderate', 'vigorous'].includes(r.intensity) ? r.intensity : 'moderate';
  $('#w-note', root).value = r.note || '';
  syncWorkoutMetaDetails();
  draft = { warmup: [], main: [], cooldown: [] };
  for (const k of Object.keys(draft)) draft[k] = (r.sections?.[k] || []).map(row => ({ ...blankRow(), ...row }));
  collapsedSections = computeDefaultCollapsedSections(draft);
  resetEvalDraft(r);
  renderEvalBox({ forceOpen: r.status !== 'planned' });
  updateRecordEditUi();
  renderSections();
  burnPreview();
  renderWeekStrip();
  window.scrollTo({ top: root.offsetTop, behavior: 'smooth' });
  toast('โหลดบันทึกเข้าสู่โหมดแก้ไขแล้ว — ปรับแผน รูปประกอบ หรือประเมินหลังออกได้ตามต้องการ');
}

export function resetToToday() {
  const now = new Date();
  histCal = { y: now.getFullYear(), m: now.getMonth() };
  selectedHistCalDate = '';
  if (!root) return;
  setWorkoutTab('plan', { reset: true });
}

function clearImportBox({ keepOpen = false } = {}) {
  lastParsedImport = null;
  importTargetDate = '';
  importTargetStatus = 'planned';
  if (!root) return;
  const textEl = $('#w-import-text', root);
  if (textEl) textEl.value = '';
  const prevEl = $('#w-import-preview', root);
  if (prevEl) {
    prevEl.innerHTML = '';
    prevEl.classList.add('hidden');
  }
  if (!keepOpen) $('#w-import-panel', root)?.classList.add('hidden');
}

function clearForm() {
  if (!root) return;
  const today = localDateStr();
  editingId = null;
  exitTemplateEdit();
  draft = emptyDraft();
  collapsedSections = computeDefaultCollapsedSections();
  $('#w-date', root).value = today;
  const preferredType = readQuickDefaults(state.uid).workoutType;
  $('#w-type', root).value = preferredType && TYPES[preferredType] ? preferredType : 'walk';
  $('#w-int', root).value = 'moderate';
  $('#w-status', root).value = 'done';
  $('#w-tpl', root).value = '';
  $('#w-title', root).value = '';
  $('#w-muscle', root).value = '';
  $('#w-note', root).value = '';
  $('#w-dur', root).value = '';
  syncWorkoutMetaDetails({ forceOpen: false });
  resetEvalDraft();
  renderEvalBox({ forceOpen: false });
  weekStart = mondayOf(today);
  stripScrollMode = 'center';
  clearImportBox({ keepOpen: false });
  updateRecordEditUi();
  renderSections();
  renderSmartMetaHint();
  burnPreview();
  renderWeekStrip();
}

function startTemplateEdit(id) {
  const t = state.templates.find(x => x.id === id);
  if (!t) return;
  setWorkoutTab('plan');
  editingTemplateId = t.id;
  $('#w-tpl-edit-name', root).value = t.name || '';
  $('#w-title', root).value = t.name || '';
  $('#w-muscle', root).value = t.muscleGroup || '';
  $('#w-dur', root).value = t.durationMin ?? '';
  syncWorkoutMetaDetails();
  $('#w-tpl-edit-bar', root).classList.remove('hidden');
  loadSections(t.sections, t.type, true);
  burnPreview();
  window.scrollTo({ top: root.offsetTop, behavior: 'smooth' });
  toast('กำลังแก้ไขเทมเพลต "' + t.name + '"');
}

function exitTemplateEdit() {
  editingTemplateId = null;
  $('#w-tpl-edit-name', root).value = '';
  $('#w-tpl-edit-bar', root).classList.add('hidden');
}

async function saveEditedTemplate() {
  if (guardPreviewWrite('การแก้ไขเทมเพลตออกกำลังกาย')) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
  if (!editingTemplateId) return;
  const name = $('#w-tpl-edit-name', root).value.trim().slice(0, 60);
  if (!name) return toast('กรุณาตั้งชื่อเทมเพลต', 'err');
  const sections = clean();
  if (!Object.values(sections).some(r => r.length)) return toast('เพิ่มท่าอย่างน้อย 1 ท่าก่อนบันทึกเทมเพลต', 'err');
  const muscleGroup = $('#w-muscle', root).value.trim().slice(0, 100);
  const durationMin = toNum($('#w-dur', root).value);
  if (durationMin !== null && (durationMin < 0 || durationMin > 1440)) return toast('ระยะเวลาต้องอยู่ระหว่าง 0–1,440 นาที', 'err');
  const badRow = findInvalidDraftRow(draft);
  if (badRow) return toast(badRow, 'err');
  const payload = buildWorkoutTemplatePayload({
    name,
    muscleGroup,
    durationMin,
    type: $('#w-type', root).value,
    sections,
    isEdit: true
  });
  const btn = $('#w-tpl-edit-save', root);
  await workoutSubmitLock.run('save-template-edit', async () => {
    if (btn) btn.disabled = true;
    try {
      await recordRepository.update(uid, 'workout_templates', editingTemplateId, payload);
      if (!isAuthEpochCurrent(epoch, uid)) return;
      toast('บันทึกการแก้ไขเทมเพลตแล้ว');
      clearForm();
    } catch (e) {
      if (isAuthEpochCurrent(epoch, uid)) toast('บันทึกไม่สำเร็จ: ' + e.message, 'err');
    } finally {
      if (btn?.isConnected) btn.disabled = false;
    }
  });
}

function burnPreview() {
  const el = $('#w-burn', root), kcal = estimateBurn($('#w-type', root).value, $('#w-int', root).value, toNum($('#w-dur', root).value), currentWeightKg());
  el.textContent = kcal ? `🔥 เผาผลาญเพิ่มประมาณ ${kcal} kcal (ค่าประมาณ ±25% คิดจากน้ำหนัก ${currentWeightKg()} กก.)`
    : (!currentWeightKg() ? 'ใส่น้ำหนักในแท็บน้ำหนัก (หรือ ตั้งค่า) เพื่อประมาณแคลอรี่ที่เผาผลาญ' : 'ใส่ระยะเวลารวมเพื่อประมาณแคลอรี่ที่เผาผลาญ');
}

function loadSections(sec, type, silent = false) {
  draft = { warmup: [], main: [], cooldown: [] };
  for (const k of Object.keys(draft)) draft[k] = (sec?.[k] || []).map(r => ({ ...blankRow(), ...r }));
  collapsedSections = computeDefaultCollapsedSections(draft);
  if (type && TYPES[type]) $('#w-type', root).value = type;
  renderSections();
  if (!silent) toast('นำท่ามาใส่ในฟอร์มแล้ว — ปรับน้ำหนัก/จำนวนได้เลย');
}

function useLast() {
  const type = $('#w-type', root).value;
  const last = state.workouts.filter(w => w.type === type).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!last) return toast('ยังไม่มีประวัติของประเภทนี้', 'err');
  if (last.title) $('#w-title', root).value = last.title;
  if (last.muscleGroup) $('#w-muscle', root).value = last.muscleGroup;
  if (last.durationMin) $('#w-dur', root).value = String(last.durationMin);
  syncWorkoutMetaDetails();
  loadSections(last.sections, type);
  burnPreview();
}

async function fillMissingImages() {
  const missing = [];
  for (const sec of ['warmup', 'main', 'cooldown']) {
    draft[sec].forEach((r, i) => {
      if (r.name?.trim() && !safeHttpUrl(r.imageUrl)) missing.push({ sec, i, row: r });
    });
  }
  if (!missing.length) return toast('ทุกท่าที่มีชื่อมีรูปประกอบแล้ว หรือยังไม่มีท่าในฟอร์ม');
  const btn = $('#w-fill-images', root);
  btn.disabled = true;
  let found = 0;
  try {
    for (const item of missing) {
      const hit = await findExerciseImage(item.row.name);
      if (hit?.url) {
        item.row.imageUrl = hit.url;
        item.row.imageHint = '';
        found++;
      }
    }
    if (found) renderSections();
    toast(found ? `เติมรูปประกอบให้อัตโนมัติ ${found}/${missing.length} ท่าแล้ว` : 'ยังไม่พบภาพที่ตรงกับชื่อท่าในคลัง — วาง URL รูปเองได้ครับ');
  } catch (err) {
    toast(err.message || 'ค้นหารูปไม่สำเร็จ', 'err');
  } finally {
    btn.disabled = false;
  }
}

function syncRowImageInPlace(rowEl, row, sizeClass = 'w-16 h-16', urlSelector = '[data-k="imageUrl"]') {
  if (!rowEl) return;
  const urlInp = rowEl.querySelector(urlSelector);
  if (urlInp && urlInp.value !== (row.imageUrl || '')) urlInp.value = row.imageUrl || '';
  const frameEl = rowEl.querySelector('[data-img-frame]');
  if (frameEl) frameEl.outerHTML = renderImageFrame(row, sizeClass);
}

// เก็บค่าที่พิมพ์ลง draft ทันที (ไม่ต้อง re-render จึงไม่เสียโฟกัส)
function onInput(e) {
  const t = e.target, sec = t.dataset.sec; if (!sec) return;
  const row = draft[sec][+t.dataset.i]; if (!row) return;
  const k = t.dataset.k;
  if (k === 'name' || k === 'note' || k === 'repUnit' || k === 'imageUrl') row[k] = t.value;
  else if (k === 'perSide') row.perSide = t.checked;
  else row[k] = toNum(t.value);

  const rowEl = t.closest('[data-row]');
  if (k === 'imageUrl') {
    manuallyEditedImageRows.add(row);
    row.imageHint = '';
  }
  if (k === 'perSide') {
    const badge = rowEl?.querySelector('[data-perside-badge]');
    const metaWrap = rowEl?.querySelector('[data-row-inline-meta]');
    const hasNote = Boolean(String(row.note || '').trim());
    if (badge) badge.classList.toggle('hidden', !row.perSide);
    if (metaWrap) metaWrap.classList.toggle('hidden', !row.perSide && !hasNote);
  }
  if (k === 'note') {
    const notePreview = rowEl?.querySelector('[data-note-preview]');
    const metaWrap = rowEl?.querySelector('[data-row-inline-meta]');
    const noteText = String(row.note || '').trim();
    if (notePreview) {
      notePreview.textContent = noteText ? `โน้ต: ${noteText}` : '';
      notePreview.classList.toggle('hidden', !noteText);
    }
    if (metaWrap) metaWrap.classList.toggle('hidden', !noteText && !row.perSide);
  }
  if (k === 'name') {
    if (!manuallyEditedImageRows.has(row)) {
      const existingUrl = findExistingExerciseImage(t.value);
      if (existingUrl && existingUrl !== row.imageUrl) {
        row.imageUrl = existingUrl;
        row.imageHint = '';
        syncRowImageInPlace(rowEl, row, 'w-12 h-12 sm:w-14 sm:h-14', '[data-k="imageUrl"]');
      } else if (e.type === 'change' && !row.imageUrl && t.value.trim()) {
        const expectedName = t.value.trim().toLowerCase();
        const imgUid = state.uid;
        const imgEpoch = getAuthEpoch();
        findExerciseImage(t.value).then(hit => {
          if (!imgUid || !isAuthEpochCurrent(imgEpoch, imgUid)) return;
          if (!hit?.url || manuallyEditedImageRows.has(row) || row.imageUrl) return;
          if (String(row.name || '').trim().toLowerCase() !== expectedName) return;
          row.imageUrl = hit.url;
          row.imageHint = '';
          syncRowImageInPlace(rowEl, row, 'w-12 h-12 sm:w-14 sm:h-14', '[data-k="imageUrl"]');
        }).catch(() => {});
      }
    }
    if (e.type === 'change') {
      const h = rowEl?.querySelector('[data-hint]');
      if (h) h.textContent = lastHint(t.value);
      const reuseEl = rowEl?.querySelector('[data-reuse-wrap]');
      if (reuseEl) {
        const lib = findLibraryExerciseMatch(t.value);
        reuseEl.innerHTML = lib
          ? `<button type="button" data-reuse-lib="${sec}:${t.dataset.i}" class="chip bg-sky-soft/80 text-blue-800 border border-sky-200 !py-0.5 !px-2 text-[11px] min-h-[32px]">${iconSvg('rotate-left', { size: 12 })} ใช้ข้อมูลและรูปเดิม (${esc(lib.sourceLabel)})</button>`
          : '';
      }
      renderSmartMetaHint();
    }
  }
  if (k === 'repUnit') renderSections();
  if (k === 'imageUrl' && e.type === 'change') renderSections();
}

function renderSmartMetaHint() {
  if (!root) return;
  const box = $('#w-smart-meta-hint', root);
  if (!box) return;
  const exercises = [...(draft.main || []), ...(draft.warmup || []), ...(draft.cooldown || [])].filter(r => r?.name?.trim());
  const dayContext = $('#w-title', root)?.value || '';
  if (!exercises.length) {
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }
  const suggestion = suggestWorkoutMetadata(exercises, {
    dayContext,
    libraryItems: [...(state.workouts || []).slice(0, 30), ...(state.templates || [])]
  });
  const currentType = $('#w-type', root)?.value || '';
  const hasUsefulSuggestion = Boolean(
    (suggestion.suggestedType && suggestion.suggestedType !== currentType) ||
    (suggestion.suggestedMuscleGroup && !$('#w-muscle', root)?.value?.trim())
  );
  if (!hasUsefulSuggestion && suggestion.confidence !== 'low') {
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }
  const confText = suggestion.confidence === 'high' ? 'มั่นใจสูง' : suggestion.confidence === 'medium' ? 'มั่นใจปานกลาง' : 'ข้อมูลยังไม่พอ';
  const sugParts = [
    suggestion.suggestedType ? `ประเภท: <b>${esc(TYPES[suggestion.suggestedType] || suggestion.suggestedType)}</b>` : '',
    suggestion.suggestedMuscleGroup ? `กลุ่มกล้ามเนื้อ: <b>${esc(suggestion.suggestedMuscleGroup)}</b>` : ''
  ].filter(Boolean).join(' · ');
  box.classList.remove('hidden');
  box.innerHTML = `
    <span class="min-w-0">${iconSvg('lightbulb', { size: 13, className: 'inline text-brand mr-1' })}${sugParts ? `แนะนำ: ${sugParts}` : esc(suggestion.reason)} <span class="text-slate-500">(${confText} — ${esc(suggestion.reason)})</span></span>
    ${(suggestion.suggestedType || suggestion.suggestedMuscleGroup) ? `<button type="button" data-apply-smart-meta data-smart-type="${esc(suggestion.suggestedType)}" data-smart-group="${esc(suggestion.suggestedMuscleGroup)}" class="chip bg-white border border-sky-300 text-blue-800 !py-1 !px-2.5 text-[11px] font-semibold shrink-0">ใช้ค่าแนะนำ</button>` : ''}`;
}

function lastPerformance(name) {
  const n = name.trim().toLowerCase(); if (!n) return null;
  for (const w of state.workouts.filter(x => x.status !== 'planned').slice().sort((a, b) => b.date.localeCompare(a.date))) {
    for (const sec of ['main', 'warmup', 'cooldown']) {
      const r = (w.sections?.[sec] || []).find(x => String(x?.name || '').trim().toLowerCase() === n);
      if (r) {
        const fb = sec === 'main'
          ? (w.exerciseFeedback || []).find(f => (!f?.section || f.section === 'main') && String(f?.name || '').trim().toLowerCase() === n) || null
          : null;
        return { r, date: w.date, fb };
      }
    }
  }
  return null;
}

const rowText = r => {
  const weightPart = r.weightKg != null ? `${r.weightKg} kg${r.perSide ? '/ข้าง' : ''} · ` : '';
  const sideReps = r.perSide && r.weightKg == null ? '/ข้าง' : '';
  return `${weightPart}${r.sets || 1} × ${r.reps ?? '-'} ${repLabel(r.repUnit)}${sideReps}`;
};
const lastHint = name => {
  const p = lastPerformance(name);
  if (!p) return '';
  const fbParts = [];
  if (p.fb?.rpe != null) fbParts.push(`RPE ${p.fb.rpe}`);
  if (p.fb?.rir != null) fbParts.push(`เหลือ ${p.fb.rir} ครั้ง`);
  const fbStr = fbParts.length ? ` · ${fbParts.join('/')}` : '';
  const nextStr = p.fb?.nextLabel ? ` → ${p.fb.nextLabel}` : '';
  return `ครั้งล่าสุด (${fmtDate(p.date)}): ${rowText(p.r)}${fbStr}${nextStr}`;
};

function renderRefBadge(r, editKey = '', recordEditId = '') {
  const url = safeHttpUrl(r.refUrl);
  const title = (r.refTitle || '').trim();
  if (!url && !title) return '';
  if (url) {
    return `<div class="flex flex-wrap items-center gap-1.5 pt-0.5">
      <a href="${esc(url)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 rounded-lg bg-sky-soft/80 border border-sky-200 px-2 py-0.5 text-[11px] text-blue-800 hover:bg-sky-soft">
        ${iconSvg('external-link', { size: 11 })}
        <span class="truncate max-w-[230px]">${esc(title || url)}</span>
      </a>
    </div>`;
  }
  const searchUrl = 'https://www.google.com/search?q=' + encodeURIComponent(title);
  return `<div class="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px]">
    <span class="inline-flex items-center gap-1 rounded-lg bg-slate-100 border border-slate-200 px-2 py-0.5 text-slate-600 max-w-full">
      ${iconSvg('link', { size: 12, className: 'shrink-0' })}<span class="truncate max-w-[220px]">${esc(title)}</span>
    </span>
    <a href="${esc(searchUrl)}" target="_blank" rel="noopener noreferrer" class="text-blue-700 hover:underline font-medium inline-flex items-center gap-1">${iconSvg('search', { size: 12 })}<span>ค้นหา</span></a>
    ${editKey ? `<button type="button" data-ref-edit="${esc(editKey)}" class="text-brand-dark hover:underline inline-flex items-center gap-1">${iconSvg('edit', { size: 12 })}<span>เพิ่ม URL</span></button>` : ''}
    ${recordEditId ? `<button type="button" data-edit-workout="${esc(recordEditId)}" class="text-brand-dark hover:underline inline-flex items-center gap-1">${iconSvg('edit', { size: 12 })}<span>เพิ่ม URL</span></button>` : ''}
  </div>`;
}

function normalizeAiWorkoutResult(aiObj) {
  const rawSec = aiObj?.sections || {};
  const sections = { warmup: [], main: [], cooldown: [] };
  for (const key of ['warmup', 'main', 'cooldown']) {
    const arr = Array.isArray(rawSec[key]) ? rawSec[key] : [];
    sections[key] = arr.filter(x => x && String(x.name || '').trim()).map(x => {
      const imgUrl = safeHttpUrl(x.imageUrl);
      const refUrl = safeHttpUrl(x.refUrl);
      const unit = ['sec', 'min', 'reps'].includes(x.repUnit) ? x.repUnit : 'reps';
      return {
        name: String(x.name).trim().slice(0, 80),
        imageUrl: imgUrl.slice(0, 1000),
        ...(!imgUrl && typeof x.imageUrl === 'string' && /\.\.|…/.test(x.imageUrl) && { imageHint: x.imageUrl.slice(0, 200) }),
        refTitle: String(x.refTitle || '').trim().slice(0, 200),
        refUrl: refUrl.slice(0, 1000),
        weightKg: typeof x.weightKg === 'number' && Number.isFinite(x.weightKg) && x.weightKg >= 0 ? x.weightKg : null,
        perSide: x.perSide === true,
        sets: Math.max(1, Math.min(99, Math.round(Number(x.sets) || 1))),
        reps: typeof x.reps === 'number' && Number.isFinite(x.reps) && x.reps > 0 ? x.reps : 10,
        repUnit: unit,
        note: String(x.note || '').trim().slice(0, 400)
      };
    });
  }
  const totalExercises = sections.warmup.length + sections.main.length + sections.cooldown.length;
  const programName = String(aiObj?.programName || '').trim().slice(0, 100);
  const muscleGroup = String(aiObj?.muscleGroup || '').trim().slice(0, 100);
  const durationMin = typeof aiObj?.durationMin === 'number' && Number.isFinite(aiObj.durationMin) && aiObj.durationMin > 0
    ? Math.round(aiObj.durationMin)
    : null;
  const durationText = String(aiObj?.durationText || (durationMin ? `ประมาณ ${durationMin} นาที` : '')).trim().slice(0, 60);
  return {
    programName,
    muscleGroup,
    durationText,
    durationMin,
    sectionNotes: { warmup: '', main: '', cooldown: '' },
    suggestedType: inferWorkoutType(`${programName} ${muscleGroup}`, sections),
    sections,
    totalExercises,
    autoFilledCount: 0
  };
}

async function runAiImportFormat() {
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
  const text = ($('#w-import-text', root)?.value || '').trim();
  if (!text) {
    toast('กรุณาวางข้อความหรือตารางออกกำลังกายก่อน', 'err');
    return;
  }
  const btn = $('#w-import-ai', root);
  btn.disabled = true;
  const prevHtml = btn.innerHTML;
  btn.innerHTML = `${iconSvg('fa-spinner fa-spin', { size: 14 })} กำลังจัดโครงสร้าง...`;
  try {
    const { formatWorkoutPlanWithAi, explainGeminiError } = await import('./nutrition.js');
    if (!isAuthEpochCurrent(epoch, uid)) return;
    const { result, provider } = await formatWorkoutPlanWithAi(text).catch(err => {
      throw new Error(explainGeminiError(err));
    });
    if (!isAuthEpochCurrent(epoch, uid)) return;
    const normalized = normalizeAiWorkoutResult(result);
    if (!normalized.totalExercises) {
      throw new Error('AI ไม่พบรายการท่าออกกำลังกายในข้อความนี้');
    }
    const formattedText = formatWorkoutTemplate(normalized);
    $('#w-import-text', root).value = formattedText;
    runImportPreview(normalized);
    toast(`จัดโครงสร้าง Template ด้วย ${provider} แล้ว`);
  } catch (err) {
    if (isAuthEpochCurrent(epoch, uid)) {
      toast(err.message || 'ไม่สามารถจัดรูปแบบด้วย AI ได้ — ลองกด "แปลงเป็น Template" แทนได้ครับ', 'err');
    }
  } finally {
    if (isAuthEpochCurrent(epoch, uid)) {
      btn.disabled = false;
      btn.innerHTML = prevHtml;
    }
  }
}

function recountImportExercises() {
  if (!lastParsedImport) return;
  lastParsedImport.totalExercises = ['warmup', 'main', 'cooldown'].reduce(
    (sum, k) => sum + (lastParsedImport.sections?.[k]?.length || 0),
    0
  );
}

function onImportPreviewInput(e) {
  if (!lastParsedImport) return;
  const t = e.target;
  if (t.dataset.impMeta) {
    const field = t.dataset.impMeta;
    if (field === 'programName') lastParsedImport.programName = t.value;
    else if (field === 'muscleGroup') lastParsedImport.muscleGroup = t.value;
    else if (field === 'durationMin') {
      const d = toNum(t.value);
      lastParsedImport.durationMin = d;
      lastParsedImport.durationText = d ? `ประมาณ ${d} นาที` : '';
    } else if (field === 'suggestedType') lastParsedImport.suggestedType = t.value;
    else if (field === 'targetDate') {
      importTargetDate = t.value || localDateStr();
      importTargetStatus = importTargetDate > localDateStr() ? 'planned' : importTargetStatus;
      const stSel = $('#w-imp-status', root);
      if (stSel) stSel.value = importTargetStatus;
    } else if (field === 'targetStatus') {
      importTargetStatus = t.value === 'done' ? 'done' : 'planned';
    }
    return;
  }
  const sec = t.dataset.impSec;
  if (!sec) return;
  const row = lastParsedImport.sections?.[sec]?.[+t.dataset.impI];
  if (!row) return;
  const k = t.dataset.impK;
  if (k === 'name' || k === 'note' || k === 'repUnit' || k === 'imageUrl') {
    row[k] = t.value;
  } else if (k === 'perSide') {
    row.perSide = t.checked;
  } else {
    row[k] = toNum(t.value);
  }
  const rowEl = t.closest('[data-imp-row]');
  if (k === 'imageUrl') {
    manuallyEditedImportRows.add(row);
    row.imageHint = '';
  }
  if (k === 'name' && !manuallyEditedImportRows.has(row)) {
    const existingUrl = findExistingExerciseImage(t.value);
    if (existingUrl && existingUrl !== row.imageUrl) {
      row.imageUrl = existingUrl;
      row.imageHint = '';
      syncRowImageInPlace(rowEl, row, 'w-14 h-14 sm:w-16 sm:h-16', '[data-imp-k="imageUrl"]');
    }
  }
  if (k === 'repUnit' || (k === 'imageUrl' && e.type === 'change')) {
    renderImportPreview();
  }
}

function runImportPreview(parsedOverride = null) {
  const text = ($('#w-import-text', root)?.value || '').trim();
  const prevEl = $('#w-import-preview', root);
  if (!text && !parsedOverride) {
    toast('กรุณาวางข้อความหรือตารางออกกำลังกายก่อน', 'err');
    return;
  }
  const parsed = parsedOverride || parseWorkoutText(text);
  for (const sec of ['warmup', 'main', 'cooldown']) {
    for (const r of (parsed.sections?.[sec] || [])) {
      if (r?.name && !safeHttpUrl(r.imageUrl)) {
        const hitUrl = findExistingExerciseImage(r.name);
        if (hitUrl) {
          r.imageUrl = hitUrl;
          r.imageHint = '';
        }
      }
    }
  }
  lastParsedImport = parsed;
  if (!importTargetDate) importTargetDate = $('#w-date', root)?.value || localDateStr();
  importTargetStatus = importTargetDate > localDateStr() ? 'planned' : 'done';
  if (!parsed.totalExercises) {
    prevEl.classList.remove('hidden');
    prevEl.innerHTML = `<div class="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
      ไม่พบรายการท่าออกกำลังกาย — ลองใส่หัวหมวด (เช่น <code>Warm-up</code> / <code>Main Workout</code> / <code>Cool-down</code>) หรือตัวเลขนำหน้าชื่อท่า หรือกด <b>"ใส่ตัวอย่าง"</b> เพื่อดูรูปแบบครับ
    </div>`;
    return;
  }
  renderImportPreview();
}

function renderImportPreview() {
  const prevEl = $('#w-import-preview', root);
  const parsed = lastParsedImport;
  if (!prevEl || !parsed) return;

  const targetDate = importTargetDate || localDateStr();
  const sectionsHtml = SECTIONS.map(([k, title, icon], si) => {
    const rows = parsed.sections[k] || [];
    const sub = parsed.sectionNotes?.[k] ? ` <span class="text-xs font-normal text-slate-500">— ${esc(parsed.sectionNotes[k])}</span>` : '';
    return `<div class="rounded-xl bg-white border border-slate-200 p-3 space-y-2.5">
      <div class="flex items-center justify-between gap-2">
        <p class="text-xs font-bold text-slate-700 inline-flex items-center gap-1">${iconSvg(icon, { size: 14, className: 'text-brand' })}<span>${si + 1}. ${esc(title)}${sub}</span></p>
        <button type="button" data-imp-add="${k}" class="chip bg-lav-soft text-brand-dark !py-1 !px-3 min-h-[44px] text-[11px]">${iconSvg('plus', { size: 13 })} เพิ่มท่า</button>
      </div>
      ${rows.length ? `<div class="space-y-2">
        ${rows.map((r, idx) => `
          <div data-imp-row class="rounded-xl bg-slate-50/90 border border-slate-200/80 p-2.5 space-y-2 text-xs">
            <div class="flex items-start gap-2.5 min-w-0">
              ${renderImageFrame(r, 'w-14 h-14 sm:w-16 sm:h-16')}
              <div class="min-w-0 flex-1 space-y-1.5">
                <div class="flex items-center gap-1.5 min-w-0">
                  <span class="text-[11px] font-bold text-brand shrink-0 tabular-nums">${idx + 1}.</span>
                  <input data-imp-sec="${k}" data-imp-i="${idx}" data-imp-k="name" list="w-names" class="input min-h-[44px] text-xs font-semibold flex-1 min-w-0" placeholder="ชื่อท่า" aria-label="ชื่อท่า ${idx + 1}" value="${esc(r.name || '')}">
                  <button type="button" data-imp-media="${k}:${idx}" class="chip bg-sky-soft text-blue-700 !py-1 !px-2.5 min-h-[44px] text-[11px] shrink-0" title="ค้นหารูปอัตโนมัติ">${iconSvg('image', { size: 13 })} หาภาพ</button>
                  <button type="button" data-imp-rm="${k}:${idx}" class="tm-row-action-btn is-del shrink-0" aria-label="ลบท่า">${iconSvg('trash', { size: 15 })}</button>
                </div>
                <div class="grid grid-cols-2 sm:grid-cols-5 gap-1.5 items-end">
                  <div><label class="lbl text-[10px]" for="w-imp-${k}-${idx}-weight">น้ำหนัก (kg)</label><input id="w-imp-${k}-${idx}-weight" data-imp-sec="${k}" data-imp-i="${idx}" data-imp-k="weightKg" type="number" step="0.5" inputmode="decimal" class="input min-h-[44px] text-xs" value="${r.weightKg ?? ''}" placeholder="-"></div>
                  <div><label class="lbl text-[10px]" for="w-imp-${k}-${idx}-sets">เซต</label><input id="w-imp-${k}-${idx}-sets" data-imp-sec="${k}" data-imp-i="${idx}" data-imp-k="sets" type="number" inputmode="numeric" class="input min-h-[44px] text-xs" value="${r.sets ?? 1}"></div>
                  <div><label class="lbl text-[10px]" for="w-imp-${k}-${idx}-reps">${repLabel(r.repUnit)}</label><input id="w-imp-${k}-${idx}-reps" data-imp-sec="${k}" data-imp-i="${idx}" data-imp-k="reps" type="number" inputmode="numeric" class="input min-h-[44px] text-xs" value="${r.reps ?? ''}"></div>
                  <div><label class="lbl text-[10px]" for="w-imp-${k}-${idx}-repUnit">หน่วย</label><select id="w-imp-${k}-${idx}-repUnit" data-imp-sec="${k}" data-imp-i="${idx}" data-imp-k="repUnit" class="input min-h-[44px] text-xs"><option value="reps" ${r.repUnit === 'reps' ? 'selected' : ''}>ครั้ง</option><option value="sec" ${r.repUnit === 'sec' ? 'selected' : ''}>วินาที</option><option value="min" ${r.repUnit === 'min' ? 'selected' : ''}>นาที</option></select></div>
                  <label class="col-span-2 sm:col-span-1 flex items-center gap-1.5 min-h-[44px] text-[11px] text-slate-600 cursor-pointer"><input data-imp-sec="${k}" data-imp-i="${idx}" data-imp-k="perSide" type="checkbox" class="w-4 h-4 accent-brand shrink-0" ${r.perSide ? 'checked' : ''}> ต่อข้าง</label>
                </div>
              </div>
            </div>
            <input data-imp-sec="${k}" data-imp-i="${idx}" data-imp-k="note" class="input text-xs" placeholder="คำอธิบายวิธีทำ / โน้ตสั้น ๆ" aria-label="คำอธิบายวิธีทำ / โน้ตท่า ${idx + 1}" value="${esc(r.note || '')}">
            <details class="tm-details text-[11px] text-slate-500">
              <summary class="tm-details-summary cursor-pointer min-h-[44px] flex items-center gap-1.5 select-none hover:text-slate-700"><span class="inline-flex items-center gap-1.5 min-w-0">${iconSvg('image', { size: 14, className: 'text-brand shrink-0' })}<span>ลิงก์รูป/GIF ประกอบท่า${r.autoFilled ? ' <span class="text-amber-700">(เติมค่าเริ่มต้นอัตโนมัติ)</span>' : ''}</span></span>${detailsToggleHtml({ compact: true })}</summary>
              <div class="mt-1.5">
                <input data-imp-sec="${k}" data-imp-i="${idx}" data-imp-k="imageUrl" type="url" class="input text-xs" placeholder="URL รูป/GIF ประกอบท่า" aria-label="URL รูป/GIF ประกอบท่า ${idx + 1}" value="${esc(r.imageUrl || '')}">
              </div>
            </details>
          </div>`).join('')}
      </div>` : '<p class="text-[11px] text-slate-400">ยังไม่มีท่าในช่วงนี้</p>'}
    </div>`;
  }).join('');

  prevEl.classList.remove('hidden');
  prevEl.innerHTML = `
    <div class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="text-xs font-bold text-green-800 inline-flex items-center gap-1">${iconSvg('check-circle', { size: 14 })}<span>Preview &amp; แก้ไขได้เลย (${parsed.totalExercises} ท่า)</span></span>
        ${parsed.autoFilledCount ? `<span class="text-[11px] text-amber-800">✨ เติมค่าแนะนำให้ ${parsed.autoFilledCount} ท่า</span>` : ''}
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 rounded-xl bg-white border border-slate-200 p-2.5 text-xs">
        <div class="col-span-2 sm:col-span-2"><label class="lbl text-[10px]" for="w-imp-program">ชื่อโปรแกรม</label><input id="w-imp-program" data-imp-meta="programName" class="input text-xs" value="${esc(parsed.programName || '')}" placeholder="เช่น Day A — Lower Body"></div>
        <div><label class="lbl text-[10px]" for="w-imp-type">ประเภท</label><select id="w-imp-type" data-imp-meta="suggestedType" class="input text-xs">${Object.entries(TYPES).map(([k, t]) => `<option value="${k}" ${parsed.suggestedType === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        <div><label class="lbl text-[10px]" for="w-imp-muscle">กลุ่มกล้ามเนื้อ</label><input id="w-imp-muscle" data-imp-meta="muscleGroup" class="input text-xs" value="${esc(parsed.muscleGroup || '')}" placeholder="เช่น ขาและสะโพก"></div>
        <div><label class="lbl text-[10px]" for="w-imp-dur">เวลา (นาที)</label><input id="w-imp-dur" data-imp-meta="durationMin" type="number" inputmode="numeric" class="input text-xs" value="${parsed.durationMin ?? ''}" placeholder="25"></div>
        <div class="grid grid-cols-2 gap-1.5 col-span-2 sm:col-span-1">
          <div><label class="lbl text-[10px]" for="w-imp-date">วันที่</label><input id="w-imp-date" data-imp-meta="targetDate" type="date" class="input text-xs" value="${esc(targetDate)}"></div>
          <div><label class="lbl text-[10px]" for="w-imp-status">สถานะ</label><select id="w-imp-status" data-imp-meta="targetStatus" class="input text-xs"><option value="planned" ${importTargetStatus === 'planned' ? 'selected' : ''}>วางแผนไว้</option><option value="done" ${importTargetStatus === 'done' ? 'selected' : ''}>ทำจริงแล้ว</option></select></div>
        </div>
      </div>

      <div class="space-y-2.5 max-h-[60vh] overflow-y-auto pr-1">${sectionsHtml}</div>

      <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div class="flex flex-wrap items-center gap-1.5">
          <button type="button" id="w-import-copy" class="btn btn-ghost btn-sm min-h-[44px]">${iconSvg('copy', { size: 14 })} คัดลอก Template</button>
          <button type="button" id="w-import-apply" class="btn btn-ghost btn-sm min-h-[44px]">ส่งลงฟอร์มด้านล่าง</button>
        </div>
        <div class="flex flex-wrap items-center gap-2 ml-auto">
          <button type="button" id="w-import-save-tpl" class="btn btn-soft btn-sm min-h-[44px]">${iconSvg('bookmark', { size: 14 })} บันทึกเป็นเทมเพลต</button>
          <button type="button" id="w-import-save-rec" class="btn btn-soft btn-sm min-h-[44px]">${iconSvg('planner', { size: 14 })} บันทึกแผน/ผล</button>
          <button type="button" id="w-import-start" class="btn btn-primary btn-sm min-h-[44px]">${iconSvg('play', { size: 14 })} เริ่มตามแผนทันที</button>
        </div>
      </div>
    </div>`;
}

function applyImportToForm({ keepPanel = false } = {}) {
  if (!lastParsedImport?.totalExercises) return;
  const p = lastParsedImport;

  if (p.programName) $('#w-title', root).value = p.programName;
  if (p.muscleGroup) $('#w-muscle', root).value = p.muscleGroup;
  if (p.durationMin) $('#w-dur', root).value = String(p.durationMin);
  if (p.suggestedType && TYPES[p.suggestedType]) $('#w-type', root).value = p.suggestedType;
  syncWorkoutMetaDetails();

  const secNotes = Object.entries(p.sectionNotes || {})
    .filter(([, v]) => v)
    .map(([k, v]) => `${k === 'warmup' ? 'Warm-up' : k === 'main' ? 'Main' : 'Cool-down'}: ${v}`);
  if (secNotes.length && !$('#w-note', root).value.trim()) {
    $('#w-note', root).value = secNotes.join(' · ');
  }

  draft = emptyDraft();
  for (const k of ['warmup', 'main', 'cooldown']) {
    draft[k] = (p.sections[k] || []).map(row => ({ ...blankRow(), ...row }));
  }
  collapsedSections = computeDefaultCollapsedSections(draft);

  renderSections();
  burnPreview();
  if (!keepPanel) clearImportBox({ keepOpen: false });
  $('#w-sections', root).scrollIntoView({ behavior: 'smooth', block: 'start' });
  toast(`นำเข้า ${p.totalExercises} ท่าลงฟอร์มแล้ว 💪`);
}

async function saveImportAsWorkout() {
  if (guardPreviewWrite('การบันทึกแผนออกกำลังกายที่นำเข้า')) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
  if (!lastParsedImport?.totalExercises) return;
  const p = lastParsedImport;
  const sections = cleanRowsObject(p.sections);
  const count = Object.values(sections).reduce((sum, arr) => sum + arr.length, 0);
  if (!count) return toast('กรุณาระบุชื่อท่าอย่างน้อย 1 ท่า', 'err');
  const date = importTargetDate || localDateStr();
  const status = importTargetStatus === 'done' ? 'done' : 'planned';
  const type = TYPES[p.suggestedType] ? p.suggestedType : 'other';
  const durationMin = p.durationMin ?? null;
  const title = (p.programName || '').trim().slice(0, 100);
  const muscleGroup = (p.muscleGroup || '').trim().slice(0, 100);
  const btn = $('#w-import-save-rec', root);
  await workoutSubmitLock.run('save-import-workout', async () => {
    if (btn) btn.disabled = true;
    try {
      await createWorkoutRecord(uid, 'workout_records', {
        date,
        type,
        typeLabel: TYPES[type],
        status,
        durationMin,
        intensity: 'moderate',
        ...(title && { title }),
        ...(muscleGroup && { muscleGroup }),
        estKcal: estimateBurn(type, 'moderate', durationMin, currentWeightKg()),
        sections,
        note: '',
        createdAt: new Date()
      });
      if (!isAuthEpochCurrent(epoch, uid)) return;
      toast(status === 'planned' ? `บันทึกแผนวันที่ ${fmtDate(date)} แล้ว 📅` : `บันทึกผลการฝึกวันที่ ${fmtDate(date)} แล้ว 💪`);
      clearImportBox({ keepOpen: false });
    } catch (e) {
      if (isAuthEpochCurrent(epoch, uid)) toast('บันทึกไม่สำเร็จ: ' + e.message, 'err');
    } finally {
      if (btn?.isConnected) btn.disabled = false;
    }
  });
}

async function saveImportAsTemplate() {
  if (guardPreviewWrite('การบันทึกเทมเพลตออกกำลังกาย')) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
  if (!lastParsedImport?.totalExercises) return;
  const p = lastParsedImport;
  const cleanSec = cleanRowsObject(p.sections);
  if (!Object.values(cleanSec).some(r => r.length)) return toast('กรุณาระบุชื่อท่าอย่างน้อย 1 ท่า', 'err');
  const saveNow = async (name, btn = null) => {
    if (!isAuthEpochCurrent(epoch, uid)) return false;
    const tplName = String(name || '').trim().slice(0, 60);
    if (!tplName) {
      toast('กรุณาตั้งชื่อเทมเพลต', 'err');
      return false;
    }
    const type = TYPES[p.suggestedType] ? p.suggestedType : 'other';
    let ok = false;
    await workoutSubmitLock.run('save-import-template', async () => {
      if (btn) btn.disabled = true;
      try {
        await createWorkoutRecord(uid, 'workout_templates', {
          name: tplName,
          ...(p.muscleGroup && { muscleGroup: p.muscleGroup.trim().slice(0, 100) }),
          ...(p.durationMin && { durationMin: p.durationMin }),
          type,
          sections: cleanSec,
          createdAt: new Date()
        });
        if (!isAuthEpochCurrent(epoch, uid)) return;
        toast(`บันทึกเทมเพลต "${tplName}" แล้ว`);
        clearImportBox({ keepOpen: false });
        ok = true;
      } catch (e) {
        if (isAuthEpochCurrent(epoch, uid)) toast('บันทึกเทมเพลตไม่สำเร็จ: ' + e.message, 'err');
      } finally {
        if (btn?.isConnected) btn.disabled = false;
      }
    });
    return ok;
  };

  if (p.programName?.trim()) {
    await saveNow(p.programName, $('#w-import-save-tpl', root));
    return;
  }
  const { el, close } = openModal(`
    <h3 class="font-bold text-slate-800 mb-3 inline-flex items-center gap-1.5">${iconSvg('bookmark', { size: 16, className: 'text-brand' })}<span>ตั้งชื่อเทมเพลต</span></h3>
    <div class="space-y-3">
      <input id="wt-imp-name" class="input" aria-label="ชื่อเทมเพลตการออกกำลังกาย" placeholder="เช่น Day A — Lower Body">
      <div class="flex justify-end gap-2">
        <button type="button" data-close class="btn btn-ghost">${iconSvg('close', { size: 15 })} ยกเลิก</button>
        <button type="button" id="wt-imp-ok" class="btn btn-primary">${iconSvg('save', { size: 15 })} บันทึก</button>
      </div>
    </div>`);
  const inp = $('#wt-imp-name', el);
  const okBtn = $('#wt-imp-ok', el);
  inp.focus();
  const submitModal = async () => {
    const saved = await saveNow(inp.value, okBtn);
    if (saved) close();
  };
  okBtn.addEventListener('click', submitModal);
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); void submitModal(); } });
}

async function startImportActiveWorkout() {
  if (!lastParsedImport?.totalExercises) return;
  const p = lastParsedImport;
  const sections = cleanRowsObject(p.sections);
  const rows = SECTIONS.flatMap(([section, sectionLabel]) => (sections[section] || []).map(r => ({ ...r, section, sectionLabel })));
  if (!rows.length) return toast('กรุณาระบุชื่อท่าอย่างน้อย 1 ท่าก่อนเริ่ม', 'err');
  const type = TYPES[p.suggestedType] ? p.suggestedType : 'other';
  const title = (p.programName || '').trim().slice(0, 100);
  const muscleGroup = (p.muscleGroup || '').trim().slice(0, 100);
  await launchActiveWorkoutSession({
    rows,
    sections,
    type,
    intensity: 'moderate',
    title,
    muscleGroup,
    durInput: p.durationMin ?? null,
    date: importTargetDate || localDateStr(),
    baseNote: '',
    recordId: null,
    onSaved: () => clearImportBox({ keepOpen: false })
  });
}

async function copyFormattedImport() {
  if (!lastParsedImport?.totalExercises) return;
  const text = formatWorkoutTemplate(lastParsedImport);
  const ok = await copyTextSafe(text);
  toast(ok ? 'คัดลอก Template มาตรฐานแล้ว 📋' : 'คัดลอกไม่สำเร็จ', ok ? 'ok' : 'err');
}

async function copyFormAsTemplate() {
  const sections = clean();
  if (!Object.values(sections).some(r => r.length)) return toast('ยังไม่มีท่าในฟอร์มให้คัดลอก', 'err');
  const text = formatWorkoutTemplate({
    programName: $('#w-title', root).value.trim() || TYPES[$('#w-type', root).value] || 'Workout Plan',
    muscleGroup: $('#w-muscle', root).value.trim(),
    durationMin: toNum($('#w-dur', root).value),
    sections
  });
  const ok = await copyTextSafe(text);
  toast(ok ? 'คัดลอก Template ออกกำลังกายแล้ว 📋' : 'คัดลอกไม่สำเร็จ', ok ? 'ok' : 'err');
}

function renderSections() {
  const hideShortRoutines = getHideShortRoutinesPref();
  const sectionsHtml = SECTIONS.map(([k, title, icon], si) => {
    const isCollapsed = !!collapsedSections[k];
    const rows = draft[k] || [];
    if (isCollapsed && rows.length === 0 && k !== 'main') {
      const shortLabel = k === 'warmup' ? 'วอร์มสั้น' : 'คูลดาวน์สั้น';
      return `
      <div class="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-3 py-1.5 flex items-center justify-between gap-2">
        <button type="button" data-sec-toggle="${k}" aria-expanded="false" class="flex items-center gap-1.5 text-left font-medium text-slate-600 text-xs sm:text-sm hover:text-brand-dark min-h-[44px] min-w-0 flex-1">
          ${iconSvg(icon, { size: 14, className: 'text-slate-400 shrink-0' })}
          <span class="truncate">${si + 1}. ${title}</span>
          <span class="hidden sm:inline text-[11px] font-normal text-slate-400 shrink-0">(ไม่บังคับ)</span>
        </button>
        <div class="flex items-center gap-1.5 shrink-0">
          ${!hideShortRoutines ? `<button type="button" data-quick-routine="${k}" class="chip bg-sky-soft text-blue-800 border border-sky-200 !py-1 !px-2.5 min-h-[44px] text-xs whitespace-nowrap shrink-0" title="เพิ่ม${shortLabel} (~2 นาที)">${iconSvg(icon, { size: 13 })} ${shortLabel}</button>` : ''}
          <button type="button" data-add="${k}" class="chip bg-white border border-slate-200 text-brand-dark !py-1 !px-2.5 min-h-[44px] text-xs whitespace-nowrap shrink-0">${iconSvg('plus', { size: 13 })} เพิ่มท่า</button>
        </div>
      </div>`;
    }
    return `
    <div class="rounded-2xl border border-slate-200 bg-white p-3 space-y-2.5">
      <div class="flex items-center justify-between gap-2">
        <div data-sec-toggle="${k}" role="button" tabindex="0" aria-expanded="${!isCollapsed}" class="flex items-center gap-1.5 text-left font-semibold text-slate-700 text-sm hover:text-brand-dark py-1 min-h-[44px] cursor-pointer min-w-0 flex-1 select-none">
          <span class="text-brand">${si + 1}.</span>
          ${iconSvg(icon, { size: 15, className: 'text-brand shrink-0' })}
          <span class="truncate">${title}</span>
          <span class="text-xs font-normal text-slate-500 tabular-nums shrink-0">(${rows.length} ท่า)</span>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button type="button" data-add="${k}" class="chip bg-lav-soft text-brand-dark !py-1 !px-3 min-h-[44px] text-xs shrink-0">${iconSvg('plus', { size: 13 })} เพิ่มท่า</button>
          <button type="button" data-sec-toggle="${k}" aria-expanded="${!isCollapsed}" aria-label="${isCollapsed ? 'กาง' : 'หุบ'}${title}" title="${isCollapsed ? 'กาง' : 'หุบ'}" class="pl-collapse-btn shrink-0">${iconSvg(isCollapsed ? 'chevron-down' : 'chevron-up', { size: 16 })}</button>
        </div>
      </div>
      <div class="${isCollapsed ? 'hidden' : 'space-y-2.5'}">
      ${rows.length ? rows.map((r, i) => {
        const noteText = String(r.note || '').trim();
        const hintText = lastHint(r.name);
        const refBadgeHtml = renderRefBadge(r, `${k}:${i}`);
        const isRowOpen = expandedRowMore.has(r) || Boolean(r.imageHint);
        const libMatch = r.name?.trim() ? findLibraryExerciseMatch(r.name) : null;
        return `
        <div data-row data-row-sec="${k}" data-row-idx="${i}" class="bg-slate-50/90 rounded-xl p-2.5 space-y-2 border border-slate-200/80">
          <div class="flex items-start gap-2.5">
            ${renderImageFrame(r, 'w-12 h-12 sm:w-14 sm:h-14')}
            <div class="min-w-0 flex-1 space-y-2">
              <div class="flex gap-1.5 items-center">
                <span class="text-[11px] font-bold text-brand shrink-0 tabular-nums w-4 text-center">${i + 1}.</span>
                <input data-sec="${k}" data-i="${i}" data-k="name" list="w-names" class="input min-h-[44px] font-semibold flex-1 min-w-0" placeholder="ชื่อท่า เช่น Goblet Squat" aria-label="ชื่อท่า ${i + 1} (${title})" value="${esc(r.name)}">
                <button type="button" data-rm="${k}:${i}" class="tm-row-action-btn is-del shrink-0" aria-label="ลบท่า">${iconSvg('trash', { size: 15 })}</button>
              </div>
              <div class="grid grid-cols-3 gap-1.5 items-end">
                <div><label class="lbl" for="w-${k}-${i}-weightKg">น้ำหนัก (kg)</label><input id="w-${k}-${i}-weightKg" data-sec="${k}" data-i="${i}" data-k="weightKg" type="number" step="0.5" inputmode="decimal" class="input min-h-[44px] tabular-nums" value="${r.weightKg ?? ''}" placeholder="-"></div>
                <div><label class="lbl" for="w-${k}-${i}-sets">เซต</label><input id="w-${k}-${i}-sets" data-sec="${k}" data-i="${i}" data-k="sets" type="number" inputmode="numeric" class="input min-h-[44px] tabular-nums" value="${r.sets ?? ''}"></div>
                <div><label class="lbl" for="w-${k}-${i}-reps">${repLabel(r.repUnit)}</label><input id="w-${k}-${i}-reps" data-sec="${k}" data-i="${i}" data-k="reps" type="number" inputmode="numeric" class="input min-h-[44px] tabular-nums" value="${r.reps ?? ''}"></div>
              </div>
            </div>
          </div>
          <div data-reuse-wrap class="empty:hidden">${libMatch ? `<button type="button" data-reuse-lib="${k}:${i}" class="chip bg-sky-soft/80 text-blue-800 border border-sky-200 !py-0.5 !px-2 text-[11px] min-h-[32px]">${iconSvg('rotate-left', { size: 12 })} ใช้ข้อมูลและรูปเดิม (${esc(libMatch.sourceLabel)})</button>` : ''}</div>
          <div data-row-inline-meta class="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 ${noteText || r.perSide ? '' : 'hidden'}">
            <span data-perside-badge class="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-700 font-medium ${r.perSide ? '' : 'hidden'}">ต่อข้าง</span>
            <span data-note-preview class="truncate max-w-full text-slate-600 ${noteText ? '' : 'hidden'}">${noteText ? esc(`โน้ต: ${noteText}`) : ''}</span>
          </div>
          ${refBadgeHtml}
          <p data-hint class="text-[11px] text-slate-500 empty:hidden">${esc(hintText)}</p>
          <details data-row-more data-ref-box class="tm-details text-xs text-slate-600 border-t border-slate-200/70 pt-1"${isRowOpen ? ' open' : ''}>
            <summary class="tm-details-summary cursor-pointer min-h-[44px] flex items-center justify-between gap-2 select-none hover:text-slate-800">
              <span class="inline-flex items-center gap-1.5 min-w-0 font-medium">${iconSvg('sliders', { size: 13, className: 'text-brand shrink-0' })}<span>รายละเอียด · หน่วย / โน้ต / รูป${r.imageHint ? ` <span class="text-amber-700 font-normal">· รอลิงก์เต็ม (${esc(r.imageHint)})</span>` : ''}</span></span>
              ${detailsToggleHtml({ compact: true })}
            </summary>
            <div class="mt-2 space-y-2">
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end">
                <div><label class="lbl" for="w-${k}-${i}-repUnit">หน่วย</label><select id="w-${k}-${i}-repUnit" data-sec="${k}" data-i="${i}" data-k="repUnit" class="input min-h-[44px]"><option value="reps" ${r.repUnit === 'reps' ? 'selected' : ''}>ครั้ง</option><option value="sec" ${r.repUnit === 'sec' ? 'selected' : ''}>วินาที</option><option value="min" ${r.repUnit === 'min' ? 'selected' : ''}>นาที</option></select></div>
                <label class="flex items-center gap-1.5 min-h-[44px] text-xs text-slate-700 cursor-pointer px-1"><input data-sec="${k}" data-i="${i}" data-k="perSide" type="checkbox" class="w-4 h-4 accent-brand shrink-0" ${r.perSide ? 'checked' : ''}> ต่อข้าง</label>
                <button type="button" data-media="${k}:${i}" class="chip bg-sky-soft text-blue-700 !py-1.5 !px-3 min-h-[44px] justify-center" title="ค้นหารูปท่านี้">${iconSvg('image', { size: 14 })} หาภาพ</button>
                <button type="button" data-img-manage="${k}:${i}" class="chip bg-white border border-slate-200 text-slate-700 !py-1.5 !px-3 min-h-[44px] justify-center" title="จัดการรูปทั้งหมด">${iconSvg('images', { size: 14 })} จัดการรูป</button>
              </div>
              <div>
                <label class="lbl" for="w-${k}-${i}-note">คำอธิบายท่า / โน้ต</label>
                <input id="w-${k}-${i}-note" data-sec="${k}" data-i="${i}" data-k="note" class="input text-xs" placeholder="คำอธิบายท่า / โน้ต เช่น เน้นควบคุมการย่อตัว" aria-label="คำอธิบายท่า ${i + 1} (${title})" value="${esc(r.note)}">
              </div>
              <div>
                <label class="lbl" for="w-${k}-${i}-imageUrl">URL รูป/GIF ประกอบท่า (ไม่บังคับ)</label>
                <input id="w-${k}-${i}-imageUrl" data-sec="${k}" data-i="${i}" data-k="imageUrl" type="url" class="input text-xs" placeholder="URL รูป/GIF ประกอบท่า (https://...)" aria-label="URL รูป/GIF ประกอบท่า ${i + 1} (${title})" value="${esc(r.imageUrl || '')}">
              </div>
            </div>
          </details>
        </div>`;
      }).join('') : `<div class="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>${k === 'main' ? 'ยังไม่มีท่าหลัก — กด "+ เพิ่มท่า" หรือเลือกเทมเพลตด้านบน (หรือใส่แค่เวลารวมสำหรับเดิน/วิ่งแล้วกดบันทึกได้เลย)' : `ยังไม่มีท่าในช่วง${k === 'warmup' ? 'วอร์มอัพ' : 'คูลดาวน์'}`}</span>
        ${k !== 'main' && !hideShortRoutines ? `<button type="button" data-quick-routine="${k}" class="chip bg-sky-soft text-blue-800 border border-sky-200 !py-1 !px-3 min-h-[44px] text-xs shrink-0">${iconSvg(icon, { size: 13 })} ใส่ชุด${k === 'warmup' ? 'วอร์มอัพสั้น' : 'คูลดาวน์สั้น'}</button>` : ''}
      </div>`}
      </div>
    </div>`;
  }).join('');
  const routineToggleHtml = `<div class="flex justify-end"><button type="button" data-toggle-short-routines class="text-[11px] text-slate-500 hover:text-brand-dark underline min-h-[44px] min-w-[44px] inline-flex items-center px-2">${hideShortRoutines ? 'แสดงปุ่มชุดวอร์มอัพ/คูลดาวน์สั้นอีกครั้ง' : 'ซ่อนปุ่มชุดวอร์มอัพ/คูลดาวน์สั้น'}</button></div>`;
  $('#w-sections', root).innerHTML = sectionsHtml + routineToggleHtml;
}

const cleanRowsObject = obj => Object.fromEntries(['warmup', 'main', 'cooldown'].map(k => [k, (obj?.[k] || []).filter(r => r?.name?.trim()).map(r => {
  const primary = safeHttpUrl(r.imageUrl).slice(0, 1000);
  const extraImages = Array.isArray(r.images) ? [...new Set(r.images.map(u => safeHttpUrl(u).slice(0, 1000)).filter(Boolean))].slice(0, 10) : [];
  return {
    name: r.name.trim().slice(0, 80),
    imageUrl: primary,
    ...(extraImages.length && { images: extraImages }),
    ...(r.refTitle?.trim() && { refTitle: r.refTitle.trim().slice(0, 200) }),
    ...(safeHttpUrl(r.refUrl) && { refUrl: safeHttpUrl(r.refUrl).slice(0, 1000) }),
    weightKg: r.weightKg != null && Number.isFinite(r.weightKg) && r.weightKg >= 0 && r.weightKg < 100000 ? r.weightKg : null,
    perSide: !!r.perSide,
    sets: Math.min(99, Math.max(1, Math.round(r.sets || 1))),
    reps: r.reps != null && Number.isFinite(r.reps) && r.reps >= 0 && r.reps < 100000 ? r.reps : null,
    repUnit: r.repUnit || 'reps',
    note: (r.note || '').trim().slice(0, 400)
  };
})]));

const findInvalidDraftRow = obj => {
  for (const k of ['warmup', 'main', 'cooldown']) {
    for (const r of (obj?.[k] || [])) {
      if (!r?.name?.trim()) continue;
      if (r.weightKg != null && (!Number.isFinite(r.weightKg) || r.weightKg < 0 || r.weightKg >= 100000)) {
        return `น้ำหนักของท่า "${r.name.trim()}" ต้องเป็นค่าตั้งแต่ 0 ขึ้นไป`;
      }
      if (r.reps != null && (!Number.isFinite(r.reps) || r.reps < 0 || r.reps >= 100000)) {
        return `จำนวนครั้ง/เวลาของท่า "${r.name.trim()}" ต้องเป็นค่าตั้งแต่ 0 ขึ้นไป`;
      }
    }
  }
  return null;
};

const clean = () => cleanRowsObject(draft);

async function launchActiveWorkoutSession({ rows, sections, type, intensity, title, muscleGroup, durInput, date, baseNote, recordId, onSaved }) {
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid) return;
  try {
    const { runActiveWorkout } = await import('./workoutActive.js');
    if (!isAuthEpochCurrent(epoch, uid)) return;
    await runActiveWorkout(rows, async (performedSets, actualMinutes, feedback = null) => {
      if (!isAuthEpochCurrent(epoch, uid)) return;
      const duration = durInput || actualMinutes;
      const mainCompletedSets = performedSets.filter(x => isMainWorkoutSection(x.section));
      const payload = buildActiveWorkoutRecordPayload({
        date: date || localDateStr(),
        type,
        title,
        muscleGroup,
        durationMin: duration,
        intensity,
        weightKg: currentWeightKg(),
        sections,
        performedSets,
        feedback,
        baseNote
      });
      if (guardPreviewWrite('การบันทึกผลออกกำลังกาย')) return;
      await workoutSubmitLock.run(recordId ? `active-workout:${recordId}` : 'active-workout:new', async () => {
        if (recordId) {
          await recordRepository.update(uid, 'workout_records', recordId, { ...payload, updatedAt: new Date() });
        } else {
          await createWorkoutRecord(uid, 'workout_records', { ...payload, createdAt: new Date() });
        }
        if (!isAuthEpochCurrent(epoch, uid)) return;
        const nextSummary = summarizeSessionNextStep(feedback?.exerciseFeedback);
        toast(`บันทึกแล้ว · ${mainCompletedSets.length} เซต · ${duration || 0} นาที รวม${nextSummary ? ` · ${nextSummary}` : ''}`);
        onSaved?.();
        render();
      });
    }, { title: title || TYPES[type], muscleGroup, durationMin: durInput });
  } catch (err) {
    if (isAuthEpochCurrent(epoch, uid)) toast('บันทึกไม่สำเร็จ: ' + err.message, 'err');
  }
}

async function startActiveWorkout() {
  const date = $('#w-date', root).value || localDateStr();
  if (!isValidCalendarDate(date)) return toast('กรุณาเลือกวันที่ให้ถูกต้อง', 'err');
  const durInput = toNum($('#w-dur', root).value);
  if (durInput !== null && (durInput < 0 || durInput > 1440)) return toast('ระยะเวลาต้องอยู่ระหว่าง 0–1,440 นาที', 'err');
  const badRow = findInvalidDraftRow(draft);
  if (badRow) return toast(badRow, 'err');
  const sections = clean(), rows = SECTIONS.flatMap(([section, sectionLabel]) => (sections[section] || []).map(r => ({ ...r, section, sectionLabel })));
  if (!rows.length) return toast('เพิ่มท่าอย่างน้อย 1 ท่าก่อนเริ่ม', 'err');
  await launchActiveWorkoutSession({
    rows,
    sections,
    type: $('#w-type', root).value,
    intensity: $('#w-int', root).value,
    title: $('#w-title', root).value.trim().slice(0, 100),
    muscleGroup: $('#w-muscle', root).value.trim().slice(0, 100),
    durInput,
    date,
    baseNote: $('#w-note', root).value.trim(),
    recordId: editingId,
    onSaved: clearForm
  });
}

async function save() {
  if (guardPreviewWrite('การบันทึกการออกกำลังกาย')) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
  const dur = toNum($('#w-dur', root).value);
  if (dur !== null && (dur < 0 || dur > 1440)) return toast('ระยะเวลาต้องอยู่ระหว่าง 0–1,440 นาที', 'err');
  const badRow = findInvalidDraftRow(draft);
  if (badRow) return toast(badRow, 'err');
  const sections = clean(), count = Object.values(sections).reduce((a, r) => a + r.length, 0);
  if (!count && !dur) return toast('เพิ่มท่าอย่างน้อย 1 ท่า หรือใส่ระยะเวลา (เช่น เดิน 30 นาที)', 'err');
  const date = $('#w-date', root).value;
  if (!isValidCalendarDate(date)) return toast('กรุณาเลือกวันที่ให้ถูกต้อง', 'err');
  const type = $('#w-type', root).value;
  const status = $('#w-status', root).value === 'planned' ? 'planned' : 'done';
  const intensity = $('#w-int', root).value;
  const title = $('#w-title', root).value.trim().slice(0, 100);
  const muscleGroup = $('#w-muscle', root).value.trim().slice(0, 100);
  const targetEditingId = editingId;
  const evalPayload = buildWorkoutEvaluationPayload(evalDraft, {
    status,
    workoutDate: date,
    today: localDateStr(),
    isEdit: Boolean(targetEditingId),
    effortTouched: evalEffortTouched
  });
  const payload = buildWorkoutRecordPayload({
    date,
    type,
    status,
    durationMin: dur,
    intensity,
    title,
    muscleGroup,
    weightKg: currentWeightKg(),
    sections,
    note: $('#w-note', root).value.trim(),
    evalPayload
  });
  const saveBtn = $('#w-save', root);
  await workoutSubmitLock.run('save-workout', async () => {
    if (saveBtn) saveBtn.disabled = true;
    try {
      if (targetEditingId) {
        await recordRepository.update(uid, 'workout_records', targetEditingId, { ...payload, updatedAt: new Date() });
        if (!isAuthEpochCurrent(epoch, uid)) return;
        toast('อัปเดตบันทึกการออกกำลังกายแล้ว 💪');
      } else {
        await createWorkoutRecord(uid, 'workout_records', { ...payload, createdAt: new Date() });
        if (!isAuthEpochCurrent(epoch, uid)) return;
        toast(status === 'planned' ? 'บันทึกแผนออกกำลังกายแล้ว 📅' : 'บันทึกการออกกำลังกายแล้ว 💪');
      }
      saveQuickDefaults(uid, { workoutType: type });
      clearForm();
    } catch (e) {
      if (isAuthEpochCurrent(epoch, uid)) toast('บันทึกไม่สำเร็จ: ' + e.message, 'err');
    } finally {
      if (saveBtn?.isConnected) saveBtn.disabled = false;
    }
  });
}

function saveTemplatePrompt() {
  if (guardPreviewWrite('การบันทึกเทมเพลตออกกำลังกาย')) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
  const sections = clean();
  if (!Object.values(sections).some(r => r.length)) return toast('เพิ่มท่าก่อนบันทึกเป็นเทมเพลต', 'err');
  if (editingTemplateId) {
    void saveEditedTemplate();
    return;
  }
  const { el, close } = openModal(`
    <h3 class="font-bold text-slate-800 mb-3 inline-flex items-center gap-1.5">${iconSvg('bookmark', { size: 16, className: 'text-brand' })}<span>บันทึกเป็นเทมเพลตใหม่</span></h3>
    <div class="space-y-3">
      <div><label class="lbl" for="wt-name">ชื่อเทมเพลต</label><input id="wt-name" class="input" value="${esc($('#w-title', root).value.trim())}" placeholder="เช่น Day A — Lower Body"></div>
      <div class="flex justify-end gap-2">
        <button type="button" data-close class="btn btn-ghost">${iconSvg('close', { size: 15 })} ยกเลิก</button>
        <button type="button" id="wt-ok" class="btn btn-primary">${iconSvg('save', { size: 15 })} บันทึก</button>
      </div>
    </div>`);
  const inp = $('#wt-name', el);
  const okBtn = $('#wt-ok', el);
  inp.focus();
  const submit = async () => {
    if (!isAuthEpochCurrent(epoch, uid)) { close(); return; }
    const name = inp.value.trim().slice(0, 60);
    if (!name) return toast('กรุณาตั้งชื่อเทมเพลต', 'err');
    const muscleGroup = $('#w-muscle', root).value.trim().slice(0, 100);
    const durationMin = toNum($('#w-dur', root).value);
    if (durationMin !== null && (durationMin < 0 || durationMin > 1440)) return toast('ระยะเวลาต้องอยู่ระหว่าง 0–1,440 นาที', 'err');
    const badRow = findInvalidDraftRow(draft);
    if (badRow) return toast(badRow, 'err');
    await workoutSubmitLock.run('save-template-prompt', async () => {
      if (okBtn) okBtn.disabled = true;
      try {
        await createWorkoutRecord(uid, 'workout_templates', buildWorkoutTemplatePayload({
          name,
          muscleGroup,
          durationMin,
          type: $('#w-type', root).value,
          sections
        }));
        if (!isAuthEpochCurrent(epoch, uid)) { close(); return; }
        toast('บันทึกเทมเพลตแล้ว');
        close();
        clearForm();
      } catch (e) {
        if (isAuthEpochCurrent(epoch, uid)) toast('บันทึกเทมเพลตไม่สำเร็จ: ' + e.message, 'err');
      } finally {
        if (okBtn?.isConnected) okBtn.disabled = false;
      }
    });
  };
  okBtn.addEventListener('click', submit);
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); void submit(); } });
}

function renderWeekStrip() {
  if (!root) return;
  const selected = $('#w-date', root).value || localDateStr();
  const today = localDateStr();
  if (!weekStart) weekStart = mondayOf(selected);
  const wkNowBtn = $('#w-wk-now', root);
  if (wkNowBtn) {
    const isTodaySel = selected === today;
    wkNowBtn.classList.toggle('is-current', isTodaySel);
    wkNowBtn.classList.toggle('hidden', isTodaySel);
  }
  const planDateLabelEl = $('#w-plan-date-label', root);
  if (planDateLabelEl) {
    const [yy, mm, dd] = selected.split('-').map(Number);
    const dtObj = yy && mm && dd ? new Date(yy, mm - 1, dd) : new Date();
    const label = selected === today
      ? `วันนี้ · ${dtObj.toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })}`
      : dtObj.toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short' });
    planDateLabelEl.textContent = label;
  }

  const byDate = {};
  state.workouts.forEach(w => {
    if (!w.date) return;
    (byDate[w.date] ||= []).push(w);
  });

  const stripEl = $('#w-week-strip', root);
  if (stripEl) {
    const prevScroll = stripEl.scrollLeft;
    const hadPills = stripEl.children.length > 0;
    const stripDays = buildWeekStripRange(today, selected);
    stripEl.innerHTML = stripDays.map(m => {
      const list = byDate[m.date] || [];
      const hasDone = list.some(x => x.status !== 'planned');
      const hasPlanned = list.some(x => x.status === 'planned');
      const isSel = m.date === selected;
      return `<button type="button" data-wday="${m.date}" aria-pressed="${isSel}" aria-label="${esc(fmtDate(m.date))}" class="tm-day-pill ${isSel ? 'is-active' : ''} ${m.isToday ? 'is-today' : ''}">
        <span class="tm-day-dow">${m.dow}</span>
        <span class="tm-day-num">${m.dayNum}</span>
        <span class="tm-day-meta flex items-center gap-0.5 h-2">
          ${hasDone ? `<span class="w-1.5 h-1.5 rounded-full ${isSel ? 'bg-white' : 'bg-emerald-500'}" title="ทำแล้ว"></span>` : ''}
          ${hasPlanned ? `<span class="w-1.5 h-1.5 rounded-full ${isSel ? 'bg-amber-200' : 'bg-amber-400'}" title="วางแผนไว้"></span>` : ''}
        </span>
      </button>`;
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

  const dayList = byDate[selected] || [];
  const dayPlansEl = $('#w-day-plans', root);
  dayPlansEl.className = 'tm-swipe-list tm-swipe-list--cards';
  dayPlansEl.innerHTML = dayList.length ? dayList.map(w => {
    const hasRows = Object.values(w.sections || {}).some(arr => Array.isArray(arr) && arr.length);
    const titleLabel = w.title || formatWorkoutTypeLabel(w.type, w.typeLabel);
    const totalMin = computeWorkoutTotalMinutes(w);
    const mainSets = w.status === 'planned' ? 0 : countMainCompletedSets(w);
    const intensityLabel = formatIntensityLabel(w.intensity);
    const sessionEval = formatWorkoutEvaluationParts(w).join(' · ');
    const notesText = buildWorkoutNotesText(w);
    const metricLine = [
      totalMin ? `${totalMin} นาที รวม` : '',
      mainSets ? `ทำจริง ${mainSets} เซต` : '',
      intensityLabel ? `ความหนัก: ${intensityLabel}` : ''
    ].filter(Boolean).join(' · ');
    return `<div class="tm-swipe-row">
      <div class="tm-swipe-actions">
        <button type="button" data-edit-workout="${esc(w.id)}" class="tm-swipe-action-btn is-edit" aria-label="แก้ไข ${esc(titleLabel)}">${iconSvg('edit-square', { size: 15 })}<span>แก้ไข</span></button>
        <button type="button" data-del="${esc(w.id)}" class="tm-swipe-action-btn is-del" aria-label="ลบ${w.status === 'planned' ? 'แผน' : 'บันทึก'} ${esc(titleLabel)}">${iconSvg('trash', { size: 15 })}<span>ลบ</span></button>
      </div>
      <div class="tm-swipe-card tm-swipe-card--stack !px-3 !py-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="min-w-0 flex-1 space-y-0.5">
            <div class="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
              <span class="font-semibold ${w.status === 'planned' ? 'text-amber-700' : 'text-green-700'}">[${w.status === 'planned' ? 'แผน' : 'ทำแล้ว'}]</span>
              <b class="text-slate-800">${esc(titleLabel)}</b>${w.title ? `<span class="text-slate-500">(${esc(formatWorkoutTypeLabel(w.type, w.typeLabel))})</span>` : ''}${w.muscleGroup ? `<span class="text-[11px] px-1.5 py-0.5 rounded bg-lav-soft/70 text-brand-dark font-medium">${esc(w.muscleGroup)}</span>` : ''}
            </div>
            ${(metricLine || sessionEval || notesText) ? `<div class="text-[11px] text-slate-600 tabular-nums break-words">${esc(metricLine)}${sessionEval ? `${metricLine ? ' · ' : ''}<span class="text-brand-dark font-medium">${esc(sessionEval)}</span>` : ''}${notesText ? ` <span class="text-slate-500">· ${esc(notesText)}</span>` : ''}</div>` : ''}
          </div>
          <div class="flex flex-wrap items-center gap-1.5 shrink-0">
            ${hasRows ? `<button type="button" data-start-workout="${esc(w.id)}" class="chip bg-brand-fill text-white font-semibold hover:bg-brand-fill-hover min-h-[44px]">${iconSvg('play', { size: 12 })} เริ่มตามแผน</button>` : ''}
            ${w.status === 'planned' ? `<button type="button" data-done-workout="${esc(w.id)}" class="chip bg-ok-soft text-green-700 min-h-[44px]">${iconSvg('check', { size: 13 })} ทำเสร็จ</button>` : ''}
            <div class="tm-row-actions">
              <button type="button" data-edit-workout="${esc(w.id)}" class="tm-row-action-btn" aria-label="แก้ไข ${esc(titleLabel)}">${iconSvg('edit-square', { size: 15 })}<span>แก้ไข</span></button>
              <button type="button" data-del="${esc(w.id)}" class="tm-row-action-btn is-del" aria-label="ลบ${w.status === 'planned' ? 'แผน' : 'บันทึก'} ${esc(titleLabel)}">${iconSvg('trash', { size: 15 })}<span>ลบ</span></button>
            </div>
          </div>
        </div>
      </div>
    </div>`;
  }).join('')
    : `<p class="text-[11px] text-slate-500">ยังไม่มีแผนหรือบันทึกในวันที่ ${esc(fmtDate(selected))} — เพิ่มท่าด้านล่างเพื่อเริ่มบันทึกหรือวางแผน</p>`;
  bindSwipeRows(dayPlansEl);

  const recoveryEl = $('#w-nextday-recovery', root);
  if (recoveryEl) {
    const targets = getNextDayRecoveryTargets(state.workouts, selected, today);
    const hasMatchFeedback = Boolean(recoveryFeedback && targets.some(w => w.id === recoveryFeedbackId));
    const shouldFlash = flashRecoveryBox && hasMatchFeedback;
    if (targets.length) {
      const prevDate = addDays(selected, -1);
      recoveryEl.innerHTML = `
        <div class="rounded-xl border border-slate-200 bg-slate-50/90 p-3 space-y-2 ${shouldFlash ? 'pl-feedback-flash' : ''}">
          <div class="flex flex-wrap items-center justify-between gap-1.5">
            <div class="flex flex-wrap items-center gap-2 min-w-0">
              <h4 class="text-xs font-bold text-slate-800 inline-flex items-center gap-1.5">
                ${iconSvg('heart', { size: 14, className: 'text-brand' })}
                <span>การฟื้นตัวในวันถัดไป</span>
              </h4>
              <span data-w-recovery-feedback class="pl-feedback-pill ${hasMatchFeedback ? '' : 'hidden'}" role="status" aria-live="polite">${hasMatchFeedback ? esc(recoveryFeedback) : ''}</span>
            </div>
            <span class="text-[11px] text-slate-500">เชื่อมข้อมูลเข้าวันที่ ${esc(fmtDate(prevDate))}</span>
          </div>
          ${targets.map(w => {
            const titleLabel = w.title || formatWorkoutTypeLabel(w.type, w.typeLabel);
            const corr = Array.isArray(w.sorenessAreas) && w.sorenessAreas.length
              ? analyzeSorenessCorrelation(w, w.sorenessAreas, { unrelated: Boolean(w.recoveryUnrelated) })
              : null;
            return `
              <div class="space-y-1.5 pt-1 border-t border-slate-200/70 first:border-t-0 first:pt-0">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <p class="text-xs font-medium text-slate-700">${esc(titleLabel)}</p>
                  <button type="button" data-recovery-detail="${esc(w.id)}:${esc(selected)}" class="chip bg-white border border-slate-200 text-brand-dark !py-1 !px-2.5 text-[11px] min-h-[34px]">บันทึกละเอียด / แก้ไข</button>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                  ${NEXT_DAY_RECOVERIES.map(opt => `
                    <button type="button" data-recovery-set="${esc(w.id)}:${opt.id}:${esc(selected)}" aria-pressed="${w.nextDayRecovery === opt.id}" class="wa-eval-btn justify-center !min-h-[44px] !py-1.5 text-xs ${w.nextDayRecovery === opt.id ? 'is-active' : ''}">
                      ${esc(opt.label)}
                    </button>`).join('')}
                </div>
                ${(w.nextDayRecoveryScore != null || w.sorenessLevel || (w.sorenessAreas?.length)) ? `<p class="text-[11px] text-slate-600">${esc([w.nextDayRecoveryScore != null ? `คะแนน ${w.nextDayRecoveryScore}/10` : '', w.sorenessLevel ? `ความตึง: ${formatSorenessLevelLabel(w.sorenessLevel)}` : '', w.sorenessAreas?.length ? w.sorenessAreas.map(formatSorenessAreaLabel).join(', ') : ''].filter(Boolean).join(' · '))}</p>` : ''}
                ${corr?.message ? `<p class="text-[11px] text-sky-900 bg-sky-50/80 border border-sky-200 rounded-lg px-2 py-1">${esc(corr.message)}</p>` : ''}
              </div>`;
          }).join('')}
        </div>`;
    } else {
      recoveryEl.innerHTML = '';
    }
  }
}

function renderWeeklySummaryCard() {
  if (!root) return;
  const weekEl = $('#w-week', root);
  if (!weekEl) return;
  const today = localDateStr();
  const start = summaryWeekStart || mondayOf(today);
  const sum = buildWeeklyWorkoutSummary(state.workouts || [], start);
  const wk = (state.workouts || []).filter(w => w.date >= sum.weekStart && w.date <= sum.weekEnd && w.status !== 'planned');
  const plannedCount = (state.workouts || []).filter(w => w.date >= today && w.status === 'planned').length;
  const wkSummary = summarizeWorkoutCollection(wk);
  const typeSummaryText = Object.entries(sum.byType).map(([t, n]) => `${t === 'uncategorized' ? 'ยังไม่ระบุประเภท' : formatWorkoutTypeLabel(t)} ${n}`).join(' · ');
  const intensitySummaryText = formatIntensityBreakdown(wkSummary.byIntensity);
  const durLabel = sum.totalMinutes != null
    ? `${sum.totalMinutes} นาที${sum.recordedDurationCount < sum.sessionCount ? ` (บันทึก ${sum.recordedDurationCount}/${sum.sessionCount} ครั้ง)` : ''}`
    : 'ยังไม่ระบุเวลา';
  const repLabelText = sum.repCount != null ? `${sum.repCount} ครั้ง` : 'ยังไม่ระบุครั้ง';
  const rangeLabel = `${fmtDate(sum.weekStart)} – ${fmtDate(sum.weekEnd)}`;
  const wkRangeEl = $('#w-wk-range-label', root);
  if (wkRangeEl) wkRangeEl.textContent = rangeLabel;
  const wkCurBtn = $('#w-wk-current', root);
  if (wkCurBtn) {
    wkCurBtn.classList.toggle('hidden', start === mondayOf(today));
  }

  weekEl.innerHTML = (sum.sessionCount
    ? `<div class="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums">
        <div class="rounded-xl bg-slate-50 border border-slate-100 p-2"><div class="text-[11px] text-slate-500">วันที่ฝึก</div><div class="font-bold text-slate-800">${sum.trainingDays} วัน</div></div>
        <div class="rounded-xl bg-slate-50 border border-slate-100 p-2"><div class="text-[11px] text-slate-500">เซสชัน</div><div class="font-bold text-slate-800">${sum.sessionCount} ครั้ง</div></div>
        <div class="rounded-xl bg-slate-50 border border-slate-100 p-2"><div class="text-[11px] text-slate-500">ท่า / เซต / ครั้ง</div><div class="font-bold text-slate-800 text-xs">${sum.exerciseCount} / ${sum.setCount} / ${esc(repLabelText)}</div></div>
        <div class="rounded-xl bg-slate-50 border border-slate-100 p-2"><div class="text-[11px] text-slate-500">เวลารวม</div><div class="font-bold text-slate-800 text-xs">${esc(durLabel)}</div></div>
      </div>`
      + `<div class="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600 tabular-nums">`
        + (typeSummaryText ? `<span>ประเภท: ${esc(typeSummaryText)}</span>` : '')
        + (sum.muscleGroups.length ? `<span>กล้ามเนื้อ: ${esc(sum.muscleGroups.join(', '))}</span>` : '')
        + (intensitySummaryText ? `<span>ความหนัก: ${esc(intensitySummaryText)}</span>` : '')
      + `</div>`
      + (wkSummary.avgSessionRpe != null ? `<p class="text-xs text-brand-dark tabular-nums">RPE เฉลี่ย ${wkSummary.avgSessionRpe}/10</p>` : '')
      + (sum.recoveryEntries.length ? `<div class="rounded-xl bg-sky-50/60 border border-sky-100 p-2 space-y-1 text-[11px] text-slate-700">${sum.recoveryEntries.slice(0, 4).map(r => `<p><b>${esc(fmtDate(r.date || r.workoutDate))}:</b> ${esc([formatRecoveryLabel(r.nextDayRecovery), r.nextDayRecoveryScore != null ? `${r.nextDayRecoveryScore}/10` : '', r.sorenessLevel ? `ความตึง ${formatSorenessLevelLabel(r.sorenessLevel)}` : '', r.sorenessAreas?.length ? `(${r.sorenessAreas.map(formatSorenessAreaLabel).join(', ')})` : '', r.recoveryNote || ''].filter(Boolean).join(' · '))}</p>`).join('')}</div>` : '')
    : '<p class="text-xs text-slate-500">ยังไม่มีการออกกำลังกายที่ทำแล้วในสัปดาห์นี้</p>')
    + (plannedCount ? `<p class="text-xs text-amber-800 pt-1 tabular-nums">มีแผนที่วางไว้ ${plannedCount} รายการ</p>` : '');

  const recCard = $('#w-recovery-history-card', root);
  const recListEl = $('#w-recovery-history', root);
  if (recCard && recListEl) {
    const recItems = (state.workouts || [])
      .filter(w => w && w.status !== 'planned' && (w.nextDayRecovery || w.nextDayRecoveryScore != null || w.sorenessLevel || (w.sorenessAreas?.length) || w.recoveryNote))
      .slice()
      .sort((a, b) => String(b.nextDayRecoveryDate || b.date || '').localeCompare(String(a.nextDayRecoveryDate || a.date || '')))
      .slice(0, 12);
    recCard.classList.toggle('hidden', recItems.length === 0);
    recListEl.innerHTML = recItems.map(w => {
      const recDate = w.nextDayRecoveryDate || (w.date ? addDays(w.date, 1) : '');
      const titleLabel = w.title || formatWorkoutTypeLabel(w.type, w.typeLabel);
      const summaryParts = [
        formatRecoveryLabel(w.nextDayRecovery),
        w.nextDayRecoveryScore != null ? `คะแนน ${w.nextDayRecoveryScore}/10` : '',
        w.sorenessLevel ? `ความตึง: ${formatSorenessLevelLabel(w.sorenessLevel)}` : '',
        w.sorenessAreas?.length ? w.sorenessAreas.map(formatSorenessAreaLabel).join(', ') : '',
        w.recoveryUnrelated ? `ไม่เกี่ยวกับการฝึก${w.recoveryCauseNote ? ` (${w.recoveryCauseNote})` : ''}` : ''
      ].filter(Boolean).join(' · ');
      return `<div class="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-100 px-2.5 py-2">
        <div class="min-w-0 flex-1">
          <p class="font-semibold text-slate-800">${esc(fmtDate(recDate))} · ${esc(titleLabel)}</p>
          <p class="text-[11px] text-slate-600">${esc(summaryParts)}${w.recoveryNote ? ` — ${esc(w.recoveryNote)}` : ''}</p>
        </div>
        <button type="button" data-recovery-detail="${esc(w.id)}:${esc(recDate)}" class="chip bg-white border border-slate-200 text-brand-dark !py-1 !px-2 text-[11px] min-h-[34px] shrink-0">แก้ไข</button>
      </div>`;
    }).join('');
  }
}

export function render() {
  if (!root) return;
  const names = new Set(STARTER);
  [...state.workouts, ...state.templates].forEach(w => Object.values(w.sections || {}).flat().forEach(r => r?.name && names.add(r.name)));
  $('#w-names', root).innerHTML = [...names].sort().map(n => `<option value="${esc(n)}">`).join('');

  const sortedTpl = state.templates.slice().sort((a, b) => a.name.localeCompare(b.name, 'th'));
  $('#w-tpl', root).innerHTML = '<option value="">เลือกเทมเพลต…</option>' + sortedTpl.map(t => `<option value="${esc(t.id)}">${esc(t.name)} (${esc(formatWorkoutTypeLabel(t.type))})</option>`).join('');
  const tplListEl = $('#w-tpl-list', root);
  $('#w-tpl-swipe-hint', root)?.classList.toggle('hidden', !sortedTpl.length);
  tplListEl.innerHTML = sortedTpl.length
    ? sortedTpl.map(t => `
      <div class="tm-swipe-row">
        <div class="tm-swipe-actions">
          <button type="button" data-tedit="${esc(t.id)}" class="tm-swipe-action-btn is-edit" aria-label="แก้ไข ${esc(t.name)}">${iconSvg('edit-square', { size: 15 })}<span>แก้ไข</span></button>
          <button type="button" data-tdel="${esc(t.id)}" class="tm-swipe-action-btn is-del" aria-label="ลบ ${esc(t.name)}">${iconSvg('trash', { size: 15 })}<span>ลบ</span></button>
        </div>
        <div class="tm-swipe-card !flex-row justify-between items-center gap-2 text-sm !px-3 !py-2">
          <button type="button" data-tuse="${esc(t.id)}" class="text-left text-slate-700 hover:text-brand-dark break-words whitespace-normal leading-snug py-1 min-w-0 flex-1 min-h-[44px]">${esc(t.name)} <span class="text-xs text-slate-500 whitespace-nowrap">(${esc(formatWorkoutTypeLabel(t.type))}${t.muscleGroup ? ' · ' + esc(t.muscleGroup) : ''})</span></button>
          <div class="flex items-center gap-2 shrink-0 text-xs">
            <button type="button" data-tstart="${esc(t.id)}" class="chip bg-sky-soft text-blue-700 min-h-[44px]">${iconSvg('play', { size: 12 })} เริ่ม</button>
            <div class="tm-row-actions">
              <button type="button" data-tedit="${esc(t.id)}" class="tm-row-action-btn" aria-label="แก้ไข ${esc(t.name)}">${iconSvg('edit-square', { size: 15 })}<span>แก้ไข</span></button>
              <button type="button" data-tdel="${esc(t.id)}" class="tm-row-action-btn is-del" aria-label="ลบ ${esc(t.name)}">${iconSvg('trash', { size: 15 })}<span>ลบ</span></button>
            </div>
          </div>
        </div>
      </div>`).join('')
    : '<p class="text-xs text-slate-500 py-3">ยังไม่มีเทมเพลตที่บันทึกไว้ — จัดท่าในหน้า "วางแผน & บันทึก" แล้วกด "บันทึกเป็นเทมเพลต" หรือกดวางข้อความ/ตารางด้านบนได้เลย</p>';
  bindSwipeRows(tplListEl);

  renderWeekStrip();
  renderWeeklySummaryCard();
  renderWorkoutCalendar();
  renderHistory();
  $$('[data-hint]', root).forEach(h => { const n = h.closest('[data-row]')?.querySelector('[data-k="name"]'); if (n) h.textContent = lastHint(n.value); });
}

function shiftHistCalendarMonth(offset) {
  const d = new Date(histCal.y, histCal.m + offset, 1);
  histCal = { y: d.getFullYear(), m: d.getMonth() };
  renderWorkoutCalendar();
}

function renderWorkoutCalendarSelectedBar() {
  if (!root) return;
  const bar = $('#w-cal-selected-bar', root);
  const tapHint = $('#w-cal-tap-hint', root);
  if (!bar) return;
  const sel = selectedHistCalDate;
  if (tapHint) tapHint.classList.toggle('hidden', Boolean(sel));
  if (!sel) {
    bar.classList.add('hidden');
    bar.innerHTML = '';
    return;
  }

  const dayItems = (state.workouts || []).filter(w => w.date === sel);
  const doneCount = dayItems.filter(w => w.status !== 'planned').length;
  const plannedCount = dayItems.filter(w => w.status === 'planned').length;
  const subLabel = dayItems.length
    ? [doneCount ? `ออกกำลังแล้ว ${doneCount} ครั้ง` : '', plannedCount ? `วางแผนไว้ ${plannedCount} รายการ` : ''].filter(Boolean).join(' · ')
    : 'ยังไม่มีบันทึกหรือแผนในวันนี้';

  const itemsHtml = dayItems.length
    ? `<div class="space-y-2">${dayItems.map(w => {
      const isPlan = w.status === 'planned';
      const hasRows = Object.values(w.sections || {}).some(arr => Array.isArray(arr) && arr.length);
      const titleLabel = w.title || formatWorkoutTypeLabel(w.type, w.typeLabel);
      const totalMin = computeWorkoutTotalMinutes(w);
      const mainSets = isPlan ? 0 : countMainCompletedSets(w);
      const metricLine = [
        totalMin ? `${totalMin} นาที` : '',
        mainSets ? `${mainSets} เซต` : '',
        formatIntensityLabel(w.intensity)
      ].filter(Boolean).join(' · ');
      return `
        <div class="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-1.5">
            <div class="min-w-0 flex-1 space-y-0.5">
              <div class="flex flex-wrap items-center gap-1.5 text-xs">
                <span class="font-semibold ${isPlan ? 'text-amber-700' : 'text-emerald-700'}">${isPlan ? '[วางแผน]' : '[ทำแล้ว]'}</span>
                <b class="text-slate-800">${esc(titleLabel)}</b>
                ${w.muscleGroup ? `<span class="text-[11px] px-1.5 py-0.5 rounded bg-lav-soft/70 text-brand-dark font-medium">${esc(w.muscleGroup)}</span>` : ''}
              </div>
              ${metricLine ? `<p class="text-[11px] text-slate-600 tabular-nums">${esc(metricLine)}</p>` : ''}
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-1.5 text-xs">
            ${hasRows ? `<button type="button" data-start-workout="${esc(w.id)}" class="chip bg-brand-fill text-white font-semibold hover:bg-brand-fill-hover min-h-[44px]">${iconSvg('play', { size: 12 })} เริ่มตามแผน</button>` : ''}
            ${isPlan ? `<button type="button" data-done-workout="${esc(w.id)}" class="chip bg-ok-soft text-green-700 min-h-[44px]">${iconSvg('check', { size: 13 })} ทำเสร็จ</button>` : ''}
            <button type="button" data-edit-workout="${esc(w.id)}" class="chip bg-slate-100 text-slate-700 min-h-[44px]">${iconSvg('edit-square', { size: 13 })} แก้ไข</button>
            ${!isPlan ? `<button type="button" data-again="${esc(w.id)}" class="chip bg-sky-soft text-blue-700 min-h-[44px]">ทำซ้ำ</button>` : ''}
          </div>
        </div>`;
    }).join('')}</div>`
    : '';

  bar.classList.remove('hidden');
  bar.innerHTML = `
    <div class="flex items-start justify-between gap-2">
      <div class="min-w-0 flex-1">
        <p class="text-xs font-bold text-slate-800">${esc(fmtDate(sel))}</p>
        <p class="text-[11px] text-slate-600">${esc(subLabel)}</p>
      </div>
      <div class="flex items-center gap-1.5 shrink-0">
        <button type="button" data-wcal-plan="${esc(sel)}" class="chip bg-sky-soft text-blue-800 font-semibold min-h-[44px]">${iconSvg('plus', { size: 13 })} ${dayItems.length ? 'เพิ่มรายการ' : 'วางแผน/บันทึก'}</button>
        <button type="button" data-wcal-clear-sel class="tm-modal-close shrink-0" aria-label="ล้างวันที่เลือก" title="ล้างวันที่เลือก">${iconSvg('close', { size: 16 })}</button>
      </div>
    </div>
    ${itemsHtml}`;
}

export function renderWorkoutCalendar() {
  if (!root) return;
  const grid = $('#w-cal-grid', root);
  const titleEl = $('#w-cal-title', root);
  if (!grid || !titleEl) return;

  const today = localDateStr();
  const calData = buildWorkoutCalendarMonth(state.workouts || [], histCal.y, histCal.m, today);
  titleEl.textContent = calData.monthTitle;

  const nowBtn = $('#w-cal-now', root);
  if (nowBtn) {
    const now = new Date();
    const isCurrentMonth = calData.year === now.getFullYear() && calData.month === now.getMonth();
    nowBtn.classList.toggle('is-current', isCurrentMonth);
  }

  const statsEl = $('#w-cal-stats', root);
  if (statsEl) {
    const badges = [
      `<span class="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-emerald-800 font-semibold">✓ ออกกำลังแล้ว <b>${calData.completedDays}</b> วัน${calData.completedSessions > calData.completedDays ? ` (${calData.completedSessions} ครั้ง)` : ''}</span>`
    ];
    if (calData.totalMinutes > 0) {
      badges.push(`<span class="inline-flex items-center gap-1 rounded-lg bg-slate-100 border border-slate-200 px-2.5 py-1 text-slate-700 font-medium">${calData.totalMinutes} นาที</span>`);
    }
    if (calData.plannedSessions > 0) {
      badges.push(`<span class="inline-flex items-center gap-1 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1 text-amber-800 font-medium">◌ แผน ${calData.plannedSessions} รายการ</span>`);
    }
    statsEl.innerHTML = badges.join('');
  }

  const blanks = '<div></div>'.repeat(calData.firstWeekday);
  const cells = calData.days.map(day => {
    const hasDone = day.doneCount > 0;
    const hasPlanned = day.plannedCount > 0;
    const isSelected = day.date === selectedHistCalDate;
    const cls = [
      'wcal-day',
      hasDone ? 'is-done' : (hasPlanned ? 'is-planned' : ''),
      day.isToday ? 'is-today' : '',
      isSelected ? 'is-selected' : ''
    ].filter(Boolean).join(' ');
    const stateDesc = hasDone
      ? ` ออกกำลังแล้ว ${day.doneCount} ครั้ง${hasPlanned ? ` และมีแผน ${day.plannedCount} รายการ` : ''}`
      : hasPlanned
        ? ` มีแผนออกกำลัง ${day.plannedCount} รายการ`
        : '';
    const markerHtml = hasDone
      ? `<span class="wcal-marker is-done" aria-hidden="true">${day.doneCount > 1 ? `✓${day.doneCount}` : '✓'}</span>`
      : hasPlanned
        ? '<span class="wcal-marker is-planned" aria-hidden="true">◌</span>'
        : '';
    return `<button type="button" class="${cls}" data-wcal-date="${day.date}" aria-pressed="${isSelected}" aria-label="${esc(fmtDate(day.date))}${esc(stateDesc)}"><span class="wcal-num">${day.dayNum}</span>${markerHtml}</button>`;
  }).join('');
  grid.innerHTML = blanks + cells;
  renderWorkoutCalendarSelectedBar();
}

function renderHistory() {
  if (!root) return;
  const q = ($('#w-hist-q', root)?.value || '').trim().toLowerCase();
  const from = $('#w-hist-from', root)?.value || '';
  const to = $('#w-hist-to', root)?.value || '';
  const filtering = Boolean(q || from || to || historyStatusFilter !== 'all' || historyTypeFilter !== 'all');
  const today = localDateStr();

  const plannedTotal = state.workouts.filter(w => w.status === 'planned').length;
  const tabsWrap = $('#w-hist-status-tabs', root);
  if (tabsWrap) {
    tabsWrap.querySelectorAll('[data-hstatus]').forEach(btn => {
      const k = btn.dataset.hstatus;
      const isOn = k === historyStatusFilter;
      btn.classList.toggle('is-active', isOn);
      btn.setAttribute('aria-selected', isOn ? 'true' : 'false');
      if (k === 'planned') btn.textContent = plannedTotal ? `แผนที่วางไว้ (${plannedTotal})` : 'แผนที่วางไว้';
    });
  }

  const filtered = state.workouts.filter(w => {
    const isPlan = w.status === 'planned';
    if (historyStatusFilter === 'planned' && !isPlan) return false;
    if (historyStatusFilter === 'done' && isPlan) return false;
    if (historyTypeFilter !== 'all') {
      const hasValidType = Boolean(w.type && Object.hasOwn(TYPES, w.type));
      if (historyTypeFilter === 'uncategorized') {
        if (hasValidType) return false;
      } else if (w.type !== historyTypeFilter) {
        return false;
      }
    }
    if (from && (w.date || '') < from) return false;
    if (to && (w.date || '') > to) return false;
    if (!q) return true;
    const evalHay = formatWorkoutEvaluationParts(w).join(' ');
    const exerciseNames = Object.values(w.sections || {}).flat().map(r => `${r?.name || ''} ${r?.note || ''} ${r?.refTitle || ''}`).join(' ');
    const hay = `${w.title || ''} ${w.muscleGroup || ''} ${formatWorkoutTypeLabel(w.type, w.typeLabel)} ${formatIntensityLabel(w.intensity)} ${evalHay} ${w.reflectionNote || ''} ${w.note || ''} ${exerciseNames}`.toLowerCase();
    return hay.includes(q);
  });

  const sorted = filtered.slice().sort((a, b) => historyStatusFilter === 'planned'
    ? (a.date || '').localeCompare(b.date || '')
    : (b.date || '').localeCompare(a.date || ''));
  const rows = sorted.slice(0, filtering ? 50 : sorted.length);
  const histEl = $('#w-history', root);
  const openHistIds = new Set(
    [...(histEl?.querySelectorAll('details[data-hist-id][open]') || [])].map(d => d.dataset.histId)
  );
  const showAllHistory = filtering || Boolean($('#w-history-more', root)?.open);

  const renderedRows = rows.map(w => {
    const hasRows = Object.values(w.sections || {}).some(arr => Array.isArray(arr) && arr.length);
    const isPlan = w.status === 'planned';
    const isInlineEditing = inlineEditWorkoutId === w.id;
    const fbList = Array.isArray(w.exerciseFeedback) ? w.exerciseFeedback : [];
    const fbByName = Object.fromEntries(
      fbList
        .filter(x => !x?.section || x.section === 'main')
        .map(x => [String(x.name || '').trim().toLowerCase(), x])
    );
    const detail = SECTIONS.map(([k, t], si) => (w.sections?.[k]?.length ? `
      <div class="mt-2 space-y-1.5">
        <p class="text-xs font-semibold text-slate-600">${si + 1}. ${t}</p>
        ${w.sections[k].map((r, ri) => {
          const exFb = k === 'main' ? fbByName[String(r.name || '').trim().toLowerCase()] : null;
          const fbKey = `${w.id}:${k}:${ri}`;
          const isEditingFb = inlineEditFbKey === fbKey;
          const exFbText = exFb
            ? [exFb.rpe != null ? `RPE ${exFb.rpe}` : '', exFb.rir != null ? `เหลือ ${exFb.rir} ครั้ง` : ''].filter(Boolean).join(' · ')
            : '';
          return `
          <div class="flex items-start gap-2.5 rounded-xl bg-slate-50 border border-slate-100 p-2">
            ${renderImageFrame(r, 'w-12 h-12')}
            <div class="min-w-0 flex-1 space-y-1">
              <div class="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                <b class="text-slate-800 break-words min-w-0">${ri + 1}. ${esc(r.name)}</b>
                <span class="tabular-nums text-slate-700 font-medium">${esc(rowText(r))}</span>
              </div>
              ${r.note ? `<p class="text-[11px] text-slate-600 leading-relaxed break-words">${esc(r.note)}</p>` : ''}
              ${exFbText ? `<p class="text-[11px] text-brand-dark font-medium inline-flex flex-wrap items-center gap-1"><span>${esc(exFbText)}</span>${exFb.nextLabel ? `<span class="inline-flex items-center gap-1">· ${iconSvg('lightbulb', { size: 12 })} ${esc(exFb.nextLabel)}</span>` : ''}</p>` : ''}
              ${(!isPlan && k === 'main') ? `<div><button type="button" data-edit-ex-fb="${esc(fbKey)}" class="text-[11px] text-brand-dark hover:underline">${exFb ? 'แก้ไขประเมินท่า (RPE/RIR)' : '+ ประเมินท่า (RPE/RIR)'}</button></div>` : ''}
              ${isEditingFb ? `<div data-ex-fb-panel class="rounded-lg border border-sky-200 bg-white p-2 flex flex-wrap items-end gap-2 text-[11px]">
                <div><label class="lbl text-[10px]">RPE (1–10)</label><input data-fb-rpe type="number" min="1" max="10" class="input !w-16 !min-h-[34px] text-xs tabular-nums" value="${exFb?.rpe ?? ''}"></div>
                <div><label class="lbl text-[10px]">RIR (0–10)</label><input data-fb-rir type="number" min="0" max="10" class="input !w-16 !min-h-[34px] text-xs tabular-nums" value="${exFb?.rir ?? ''}"></div>
                <button type="button" data-save-ex-fb="${esc(w.id)}" data-ex-name="${esc(r.name)}" data-planned-sets="${r.sets || 1}" class="btn btn-primary btn-sm !min-h-[34px]">บันทึก</button>
              </div>` : ''}
              ${renderRefBadge(r, '', w.id)}
            </div>
          </div>`;
        }).join('')}
      </div>` : '')).join('');

    const inlineEditHtml = isInlineEditing ? `
      <div data-inline-edit-panel class="mt-2 rounded-xl border border-brand/30 bg-sky-50/40 p-2.5 space-y-2 text-xs">
        <div class="flex items-center justify-between gap-2">
          <span class="font-bold text-slate-800">แก้ไขค่าการฝึกทันที</span>
          <div class="flex items-center gap-1.5">
            <label class="text-[11px] text-slate-600">เวลา (นาที):</label>
            <input data-ie-dur type="number" min="0" max="1440" inputmode="numeric" class="input !w-20 !min-h-[36px] text-xs tabular-nums" value="${w.durationMin ?? ''}" placeholder="-">
          </div>
        </div>
        ${SECTIONS.flatMap(([sk]) => (w.sections?.[sk] || []).map((r, idx) => `
          <div data-ie-row data-ie-sec="${sk}" data-ie-idx="${idx}" class="grid grid-cols-1 sm:grid-cols-4 gap-1.5 items-center bg-white rounded-lg border border-slate-200 p-2">
            <span class="font-medium text-slate-800 truncate">${esc(r.name)}</span>
            <input data-ie-weight type="number" step="0.5" min="0" class="input !min-h-[34px] text-xs tabular-nums" placeholder="น้ำหนัก kg" aria-label="น้ำหนัก ${esc(r.name)}" value="${r.weightKg ?? ''}">
            <input data-ie-sets type="number" min="1" max="99" class="input !min-h-[34px] text-xs tabular-nums" placeholder="เซต" aria-label="เซต ${esc(r.name)}" value="${r.sets ?? 1}">
            <input data-ie-reps type="number" min="0" class="input !min-h-[34px] text-xs tabular-nums" placeholder="${repLabel(r.repUnit)}" aria-label="${repLabel(r.repUnit)} ${esc(r.name)}" value="${r.reps ?? ''}">
          </div>`)).join('')}
        <div class="flex justify-end gap-2 pt-1">
          <button type="button" data-inline-edit-cancel class="btn btn-ghost btn-sm !min-h-[36px]">ยกเลิก</button>
          <button type="button" data-inline-edit-save="${esc(w.id)}" class="btn btn-primary btn-sm !min-h-[36px]">บันทึกการแก้ไข</button>
        </div>
      </div>` : '';

    const totalMinutes = computeWorkoutTotalMinutes(w);
    const intensityLabel = formatIntensityLabel(w.intensity);
    const mainSets = countMainCompletedSets(w);
    const estKcal = Number(w.estKcal ?? w.caloriesBurn) || 0;
    const sessionEval = formatWorkoutEvaluationParts(w).join(' · ');
    const notesText = buildWorkoutNotesText(w);
    const typeLabelText = formatWorkoutTypeLabel(w.type, w.typeLabel);
    const statusPrefix = isPlan ? '<span class="text-amber-700 font-semibold mr-1">[วางแผนไว้]</span>' : '';
    const titleStr = w.title ? `${esc(w.title)} <span class="text-xs font-normal text-slate-400">(${esc(typeLabelText)})</span>` : esc(typeLabelText);
    const ariaLabel = w.title || typeLabelText;
    const nextDayDate = w.date ? addDays(w.date, 1) : '';
    const canLogNextDayRecovery = !isPlan && w.date && nextDayDate <= today;
    const hasRecFeedback = Boolean(recoveryFeedback && w.id === recoveryFeedbackId);
    const shouldFlashRec = flashRecoveryBox && hasRecFeedback;
    const recoveryPickerHtml = canLogNextDayRecovery ? `
      <div class="mt-2 pt-2 border-t border-slate-100 space-y-1.5 rounded-lg ${shouldFlashRec ? 'pl-feedback-flash' : ''}">
        <div class="flex flex-wrap items-center justify-between gap-1.5">
          <p class="text-[11px] font-semibold text-slate-600">การฟื้นตัวในวันถัดไป (${esc(fmtDate(nextDayDate))})</p>
          <div class="flex items-center gap-1.5">
            <span data-w-recovery-feedback class="pl-feedback-pill ${hasRecFeedback ? '' : 'hidden'}" role="status" aria-live="polite">${hasRecFeedback ? esc(recoveryFeedback) : ''}</span>
            <button type="button" data-recovery-detail="${esc(w.id)}:${esc(nextDayDate)}" class="chip bg-white border border-slate-200 text-brand-dark !py-0.5 !px-2 text-[11px] min-h-[32px]">บันทึกละเอียด / แก้ไข</button>
          </div>
        </div>
        <div class="flex flex-wrap gap-1.5">
          ${NEXT_DAY_RECOVERIES.map(opt => `
            <button type="button" data-recovery-set="${esc(w.id)}:${opt.id}:${esc(nextDayDate)}" aria-pressed="${w.nextDayRecovery === opt.id}" class="wa-eval-btn !min-h-[44px] !py-1.5 !px-3 text-xs ${w.nextDayRecovery === opt.id ? 'is-active' : ''}">
              ${esc(opt.label)}
            </button>`).join('')}
        </div>
      </div>` : '';
    const quickBtnsHtml = (hasRows || isPlan || !isPlan) ? `
      <div class="flex flex-wrap gap-2 ${isPlan ? 'pt-1.5' : 'mt-2.5'}">
        ${hasRows ? `<button type="button" data-start-workout="${esc(w.id)}" class="chip bg-sky-soft text-blue-700 min-h-[44px]">${iconSvg('play', { size: 12 })} เริ่มตามแผน</button>` : ''}
        <button type="button" data-inline-edit-toggle="${esc(w.id)}" class="chip bg-slate-100 text-slate-700 min-h-[44px]">${iconSvg('edit', { size: 12 })} แก้ไขเร็ว</button>
        ${isPlan ? `<button type="button" data-done-workout="${esc(w.id)}" class="chip bg-ok-soft text-green-700 min-h-[44px]">${iconSvg('check', { size: 13 })} ทำเสร็จแล้ว</button>` : ''}
        ${!isPlan ? `<button type="button" data-again="${esc(w.id)}" class="chip bg-sky-soft text-blue-700 min-h-[44px]">ทำซ้ำ</button>` : ''}
      </div>` : '';

    return `<div class="tm-swipe-row">
      <div class="tm-swipe-actions">
        <button type="button" data-edit-workout="${esc(w.id)}" class="tm-swipe-action-btn is-edit" aria-label="แก้ไข ${esc(ariaLabel)}">${iconSvg('edit-square', { size: 15 })}<span>แก้ไข</span></button>
        <button type="button" data-del="${esc(w.id)}" class="tm-swipe-action-btn is-del" aria-label="ลบ ${esc(ariaLabel)}">${iconSvg('trash', { size: 15 })}<span>ลบ</span></button>
      </div>
      <div class="tm-swipe-card tm-swipe-card--stack !p-2.5">
        <div class="flex items-start justify-between gap-2">
          <details data-hist-id="${esc(w.id)}" ${openHistIds.has(w.id) || isInlineEditing || inlineEditFbKey.startsWith(`${w.id}:`) ? 'open' : ''} class="tm-details min-w-0 flex-1">
            <summary class="tm-details-summary cursor-pointer text-sm break-words py-1"><div class="min-w-0 flex-1 space-y-0.5"><div class="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">${statusPrefix}<b>${esc(fmtDate(w.date))}</b><span>·</span><span class="text-slate-800">${titleStr}</span>${w.muscleGroup ? `<span class="text-[11px] px-1.5 py-0.5 rounded bg-lav-soft/70 text-brand-dark font-medium">${esc(w.muscleGroup)}</span>` : ''}</div>${(() => {
              const histMetrics = [
                totalMinutes ? `${totalMinutes} นาที รวม` : '',
                mainSets ? `ทำจริง ${mainSets} เซต` : '',
                estKcal ? `~${estKcal} kcal` : '',
                intensityLabel ? `ความหนัก: ${intensityLabel}` : ''
              ].filter(Boolean).join(' · ');
              return (histMetrics || sessionEval) ? `<div class="text-xs text-slate-600 tabular-nums">${esc(histMetrics)}${sessionEval ? `${histMetrics ? ' · ' : ''}<span class="text-brand-dark font-medium">${esc(sessionEval)}</span>` : ''}</div>` : '';
            })()}</div>${detailsToggleHtml({ compact: true })}</summary>
            <div class="mt-1.5">${inlineEditHtml || (detail || '<p class="text-xs text-slate-500">ไม่มีรายการท่า</p>')}${notesText ? `<p class="text-xs mt-1.5 text-slate-600 break-words">โน้ต: ${esc(notesText)}</p>` : ''}${recoveryPickerHtml}${isPlan ? '' : quickBtnsHtml}</div>
          </details>
          <div class="tm-row-actions">
            <button type="button" data-edit-workout="${esc(w.id)}" class="tm-row-action-btn" aria-label="แก้ไข ${esc(ariaLabel)}">${iconSvg('edit-square', { size: 15 })}<span>แก้ไข</span></button>
            <button type="button" data-del="${esc(w.id)}" class="tm-row-action-btn is-del" aria-label="ลบ ${esc(ariaLabel)}">${iconSvg('trash', { size: 15 })}<span>ลบ</span></button>
          </div>
        </div>
        ${isPlan ? quickBtnsHtml : ''}
      </div>
    </div>`;
  });
  const recentRows = showAllHistory ? renderedRows.join('') : renderedRows.slice(0, 5).join('');
  const olderRows = showAllHistory ? '' : renderedRows.slice(5).join('');
  $('#w-history-swipe-hint', root)?.classList.toggle('hidden', !rows.length);
  histEl.innerHTML = rows.length
    ? `${recentRows}${olderRows ? `<details id="w-history-more" class="tm-details rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2"><summary class="tm-details-summary cursor-pointer text-xs font-semibold text-slate-700 select-none"><span>ดูรายการเก่าทั้งหมด (${rows.length - 5})</span>${detailsToggleHtml({ compact: true })}</summary><div class="mt-2 tm-swipe-list tm-swipe-list--cards">${olderRows}</div></details>` : ''}`
    : `<p class="text-xs text-slate-500 py-2">${filtering ? (historyStatusFilter === 'planned' ? 'ยังไม่มีแผนที่วางไว้' : 'ไม่พบบันทึกที่ตรงกับคำค้นหา/ตัวกรอง') : 'ยังไม่มีบันทึกการออกกำลังกาย'}</p>`;
  bindSwipeRows(histEl);
}

export function buildWorkoutRecordPayload({
  date,
  type,
  status = 'done',
  durationMin = null,
  intensity = 'moderate',
  title = '',
  muscleGroup = '',
  weightKg = 0,
  sections = { warmup: [], main: [], cooldown: [] },
  note = '',
  evalPayload = {}
}) {
  return {
    date,
    type,
    typeLabel: TYPES[type],
    status: status === 'planned' ? 'planned' : 'done',
    durationMin,
    intensity,
    ...(title && { title: String(title).trim().slice(0, 100) }),
    ...(muscleGroup && { muscleGroup: String(muscleGroup).trim().slice(0, 100) }),
    estKcal: estimateBurn(type, intensity, durationMin, weightKg),
    sections: cleanRowsObject(sections),
    note: String(note || '').trim().slice(0, 500),
    ...evalPayload
  };
}

export function buildActiveWorkoutRecordPayload({
  date,
  type,
  title = '',
  muscleGroup = '',
  durationMin = null,
  intensity = 'moderate',
  weightKg = 0,
  sections = { warmup: [], main: [], cooldown: [] },
  performedSets = [],
  feedback = null,
  baseNote = ''
}) {
  const mainCompletedSets = performedSets.filter(x => isMainWorkoutSection(x.section));
  const volumeKg = performedSets.reduce((sum, x) => sum + (x.weightKg || 0) * (x.reps || 0), 0);
  const mergedNote = [baseNote, feedback?.reflectionNote].filter(Boolean).join(' · ').slice(0, 500);
  return {
    date,
    type,
    typeLabel: TYPES[type],
    status: 'done',
    ...(title && { title: String(title).trim().slice(0, 100) }),
    ...(muscleGroup && { muscleGroup: String(muscleGroup).trim().slice(0, 100) }),
    durationMin,
    intensity,
    estKcal: estimateBurn(type, intensity, durationMin, weightKg),
    sections: cleanRowsObject(sections),
    performedSets,
    completedSetCount: mainCompletedSets.length,
    volumeKg,
    ...(feedback?.feeling && { feeling: feedback.feeling }),
    ...(feedback?.completionStatus && { completionStatus: feedback.completionStatus }),
    ...(feedback?.effortLevel && { effortLevel: feedback.effortLevel }),
    ...(feedback?.sessionRpe != null && { sessionRpe: feedback.sessionRpe }),
    ...(feedback?.postSymptom && { postSymptom: feedback.postSymptom }),
    ...(feedback?.reflectionNote && { reflectionNote: feedback.reflectionNote }),
    ...(feedback?.exerciseFeedback?.length && { exerciseFeedback: feedback.exerciseFeedback }),
    note: mergedNote
  };
}

export function buildWorkoutTemplatePayload({
  name,
  muscleGroup = '',
  durationMin = null,
  type,
  sections = { warmup: [], main: [], cooldown: [] },
  isEdit = false,
  now = new Date()
}) {
  const cleanTitle = String(name || '').trim().slice(0, 60);
  const cleanGroup = String(muscleGroup || '').trim().slice(0, 100);
  return {
    name: cleanTitle,
    ...(cleanGroup && { muscleGroup: cleanGroup }),
    ...(durationMin != null && { durationMin }),
    type,
    sections: cleanRowsObject(sections),
    ...(isEdit ? { updatedAt: now } : { createdAt: now })
  };
}
