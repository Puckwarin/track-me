import { openModal, confirmDialog, esc, toast } from './util.js';
import { safeHttpUrl } from './workoutParser.js';
import {
  WORKOUT_FEELINGS,
  COMPLETION_STATUSES,
  EFFORT_LEVELS,
  WORKOUT_SYMPTOMS,
  effortLevelToSessionRpe,
  formatFeelingLabel,
  formatCompletionStatusLabel,
  formatEffortLabel,
  formatWorkoutSymptomLabel,
  isMainWorkoutSection,
  summarizeSessionNextStep
} from './workoutConstants.js';
import { iconSvg } from './icons.js';

export {
  WORKOUT_FEELINGS,
  COMPLETION_STATUSES,
  EFFORT_LEVELS,
  WORKOUT_SYMPTOMS,
  formatFeelingLabel,
  formatCompletionStatusLabel,
  formatEffortLabel,
  formatWorkoutSymptomLabel,
  summarizeSessionNextStep
};

export function getMainExerciseIndices(rows = []) {
  const indices = [];
  (rows || []).forEach((r, ri) => {
    if (isMainWorkoutSection(r?.section)) indices.push(ri);
  });
  return indices;
}

const SECTION_ORDER = ['warmup', 'main', 'cooldown'];
const SECTION_TITLES = {
  warmup: '1. วอร์มอัพ (Warm-up)',
  main: '2. ท่าหลัก (Main Workout)',
  cooldown: '3. คูลดาวน์ (Cool-down)'
};
const SECTION_SHORT = {
  warmup: '1. วอร์มอัพ',
  main: '2. ท่าหลัก',
  cooldown: '3. คูลดาวน์'
};

export const RPE_CHOICES = [
  { val: 5, label: '5 เบามาก' },
  { val: 6, label: '6 เบา' },
  { val: 7, label: '7 พอดี' },
  { val: 8, label: '8 หนัก' },
  { val: 9, label: '9 หนักมาก' },
  { val: 10, label: '10 สุดแรง' }
];

export const RIR_CHOICES = [
  { val: 0, label: '0 (หมดแรง)' },
  { val: 1, label: '1 ครั้ง' },
  { val: 2, label: '2 ครั้ง' },
  { val: 3, label: '3 ครั้ง' },
  { val: 4, label: '4+ ครั้ง' }
];

export function suggestNextProgression({ rpe = null, rir = null, completedSets = 0, plannedSets = 1 } = {}) {
  const hasRpe = Number.isFinite(rpe);
  const hasRir = Number.isFinite(rir);
  if (!hasRpe && !hasRir) return null;

  const targetSets = Math.max(1, Number(plannedSets) || 1);
  const doneSets = Math.max(0, Number(completedSets) || 0);

  if ((hasRpe && rpe >= 10) || (hasRpe && rpe >= 9 && hasRir && rir === 0)) {
    return { action: 'deload', label: 'รอบหน้าลดน้ำหนักเล็กน้อยหรือเพิ่มเวลาพัก' };
  }
  if (doneSets < targetSets && ((hasRpe && rpe >= 8) || (hasRir && rir <= 1))) {
    return { action: 'deload', label: 'พักให้ฟื้นแล้วเก็บเซตให้ครบก่อนเพิ่มโหลด' };
  }
  if (doneSets >= targetSets && ((hasRir && rir >= 3) || (hasRpe && rpe <= 6 && (!hasRir || rir >= 2)))) {
    return { action: 'increase', label: 'รอบหน้าเพิ่มน้ำหนัก (+1–2 kg) หรือเพิ่ม 1–2 ครั้ง' };
  }
  return { action: 'maintain', label: 'คงน้ำหนักและเซตเดิม โฟกัสฟอร์มให้แน่น' };
}

export function buildExerciseFeedbackSummary(rows = [], feedbackMap = {}, checkedCounts = {}) {
  const out = [];
  rows.forEach((r, ri) => {
    if (!isMainWorkoutSection(r?.section)) return;
    const entry = feedbackMap[ri];
    if (!entry) return;
    const rpe = Number.isInteger(entry.rpe) ? entry.rpe : null;
    const rir = Number.isInteger(entry.rir) ? entry.rir : null;
    if (rpe === null && rir === null) return;
    const next = suggestNextProgression({
      rpe,
      rir,
      completedSets: checkedCounts[ri] || 0,
      plannedSets: r.sets || 1
    });
    out.push({
      name: r.name,
      section: 'main',
      ...(rpe !== null && { rpe }),
      ...(rir !== null && { rir }),
      ...(next && { nextAction: next.action, nextLabel: next.label })
    });
  });
  return out;
}

export function formatExercisePrescription(r = {}) {
  const count = Math.max(1, Math.min(30, Number(r.sets) || 1));
  const unitText = r.repUnit === 'sec' ? 'วินาที' : r.repUnit === 'min' ? 'นาที' : 'ครั้ง';
  const weightText = r.weightKg != null ? `${r.weightKg} kg${r.perSide ? '/ข้าง' : ''}` : '';
  const sideRepsText = r.perSide && r.weightKg == null ? '/ข้าง' : '';
  const repsText = `${r.reps ?? '—'} ${unitText}${sideRepsText}`;
  const setRepText = count === 1 && (r.repUnit === 'sec' || r.repUnit === 'min')
    ? repsText
    : `${count} × ${repsText}`;
  return { count, weightText, setRepText };
}

export function buildSessionReflectPayload({
  completionStatus = '',
  effortLevel = '',
  postSymptom = '',
  reflectionNote = '',
  exerciseFeedback = []
} = {}) {
  const noteText = String(reflectionNote || '').trim();
  const sessionRpe = effortLevelToSessionRpe(effortLevel);
  const fb = Array.isArray(exerciseFeedback) ? exerciseFeedback : [];
  const hasAny = Boolean(completionStatus || effortLevel || postSymptom || noteText || fb.length > 0);
  if (!hasAny) return null;
  return {
    ...(completionStatus && { completionStatus }),
    ...(effortLevel && { effortLevel }),
    ...(sessionRpe !== null && { sessionRpe }),
    ...(postSymptom && { postSymptom }),
    ...(noteText && { reflectionNote: noteText }),
    ...(fb.length && { exerciseFeedback: fb })
  };
}

export function countTotalSets(rows = []) {
  return rows.reduce((sum, r) => sum + Math.max(1, Math.min(30, Number(r?.sets) || 1)), 0);
}

export function findNextIncompleteSetIndex(checkedFlags = []) {
  return (checkedFlags || []).findIndex(flag => !flag);
}

export function formatRestClock(seconds = 0) {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const mm = String(Math.floor(safe / 60)).padStart(2, '0');
  const ss = String(safe % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export const REST_ALERT_MODES = ['all', 'vibrate', 'sound', 'off'];

export function nextRestAlertMode(current = 'all') {
  const idx = REST_ALERT_MODES.indexOf(current);
  return REST_ALERT_MODES[(idx + 1) % REST_ALERT_MODES.length];
}

export function formatRestAlertModeLabel(mode = 'all') {
  if (mode === 'vibrate') return 'สั่นเท่านั้น';
  if (mode === 'sound') return 'เสียงเบา ๆ';
  if (mode === 'off') return 'ปิดเสียง/สั่น';
  return 'เสียง + สั่น';
}

export function playRestChime(sharedCtx = null) {
  try {
    const AudioCtx = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    const ctx = sharedCtx || (AudioCtx ? new AudioCtx() : null);
    if (!ctx || typeof ctx.createOscillator !== 'function' || typeof ctx.createGain !== 'function') return false;

    const scheduleNotes = targetCtx => {
      const now = Number(targetCtx.currentTime) || 0;
      [587.33, 880].forEach((freq, idx) => {
        const osc = targetCtx.createOscillator();
        const gain = targetCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.14);
        gain.gain.setValueAtTime(0.001, now + idx * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.14 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.24);
        osc.connect(gain);
        gain.connect(targetCtx.destination);
        osc.start(now + idx * 0.14);
        osc.stop(now + idx * 0.14 + 0.26);
      });
      if (!sharedCtx) {
        setTimeout(() => { void targetCtx.close?.().catch(() => {}); }, 700);
      }
    };

    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      Promise.resolve(ctx.resume())
        .then(() => { scheduleNotes(ctx); })
        .catch(() => {});
      return true;
    }

    scheduleNotes(ctx);
    return true;
  } catch {
    return false;
  }
}

export function triggerRestCompleteAlert({
  mode = 'all',
  playChime = playRestChime,
  vibrate = pattern => (typeof navigator !== 'undefined' ? navigator.vibrate?.(pattern) : false)
} = {}) {
  const safeMode = REST_ALERT_MODES.includes(mode) ? mode : 'all';
  let sounded = false;
  let vibrated = false;
  if (safeMode === 'all' || safeMode === 'sound') {
    try {
      sounded = playChime?.() !== false;
    } catch {
      sounded = false;
    }
  }
  if (safeMode === 'all' || safeMode === 'vibrate') {
    try {
      vibrated = Boolean(vibrate?.([120, 60, 120]));
    } catch {
      vibrated = false;
    }
  }
  return { sounded, vibrated };
}

const SECTION_BADGE = {
  warmup: 'วอร์มอัพ',
  main: 'ท่าหลัก',
  cooldown: 'คูลดาวน์'
};

function imageMarkup(r) {
  const validImg = safeHttpUrl(r.imageUrl);
  const badge = SECTION_BADGE[r.section] || '';
  if (validImg) {
    return `<button type="button" data-zoom-img="${esc(validImg)}" data-zoom-name="${esc(r.name)}" class="wa-media-stage group" aria-label="ขยายภาพท่า ${esc(r.name)}">
      <img data-exercise-image src="${esc(validImg)}" alt="ตัวอย่างท่า ${esc(r.name)}" loading="lazy" referrerpolicy="no-referrer" class="w-full h-full object-contain">
      ${badge ? `<span class="wa-stage-badge">${esc(badge)}</span>` : ''}
      <span class="wa-stage-zoom" aria-hidden="true">${iconSvg('search', { size: 14 })}</span>
    </button>`;
  }
  const hintText = r.imageHint ? 'รอลิงก์รูปเต็ม' : 'ไม่มีภาพประกอบ';
  return `<div data-image-placeholder class="wa-media-empty">${iconSvg('workout', { size: 18 })}<span>${hintText}</span></div>`;
}

function refMarkup(r) {
  const url = safeHttpUrl(r.refUrl);
  const title = (r.refTitle || '').trim();
  if (url) {
    return `<div class="pt-0.5 max-w-full min-w-0">
      <a href="${esc(url)}" target="_blank" rel="noopener noreferrer" class="inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-lg bg-sky-soft/80 border border-sky-200 px-2.5 py-1 text-xs text-blue-800 hover:bg-sky-soft">
        ${iconSvg('external-link', { size: 12, className: 'shrink-0' })}
        <span class="truncate min-w-0">${esc(title || url)}</span>
      </a>
    </div>`;
  }
  if (title) {
    const q = 'https://www.google.com/search?q=' + encodeURIComponent(title);
    return `<div class="flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-xs text-slate-600 max-w-full min-w-0">
      <span class="break-words [overflow-wrap:anywhere] min-w-0">🔗 ${esc(title)}</span>
      <a href="${esc(q)}" target="_blank" rel="noopener noreferrer" class="text-blue-700 underline font-medium shrink-0">ค้นหาลิงก์</a>
    </div>`;
  }
  return '';
}

export function runActiveWorkout(rows, onFinish, meta = {}) {
  const started = Date.now();
  const AUTO_REST_KEY = 'trackme_wa_auto_rest';
  const REST_PRESET_KEY = 'trackme_wa_rest_sec';
  const REST_ALERT_KEY = 'trackme_wa_rest_alert';
  const REST_CHOICES = [15, 30, 45, 60, 90, 120];
  const readBoolPref = (k, fallback) => {
    try {
      const v = localStorage.getItem(k);
      return v === null ? fallback : v === '1';
    } catch { return fallback; }
  };
  const readNumPref = (k, fallback) => {
    try {
      const v = Number(localStorage.getItem(k));
      return REST_CHOICES.includes(v) ? v : fallback;
    } catch { return fallback; }
  };
  const readAlertPref = (k, fallback) => {
    try {
      const v = localStorage.getItem(k);
      return REST_ALERT_MODES.includes(v) ? v : fallback;
    } catch { return fallback; }
  };
  const writePref = (k, v) => {
    try { localStorage.setItem(k, String(v)); } catch {}
  };

  let sharedAudioCtx = null;
  const unlockRestAudio = () => {
    try {
      const AudioCtx = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
      if (!AudioCtx) return;
      if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
        sharedAudioCtx = new AudioCtx();
      }
      if (sharedAudioCtx.state === 'suspended') {
        void sharedAudioCtx.resume?.().catch(() => {});
      }
      if (typeof sharedAudioCtx.createBuffer === 'function' && typeof sharedAudioCtx.createBufferSource === 'function') {
        const silentBuf = sharedAudioCtx.createBuffer(1, 1, 22050);
        const src = sharedAudioCtx.createBufferSource();
        src.buffer = silentBuf;
        src.connect(sharedAudioCtx.destination);
        src.start(0);
      }
    } catch {
      // Ignore blocked audio context
    }
  };

  let restTimer = null;
  let restSeconds = 0;
  let restEndAt = 0;
  let restPaused = false;
  let restExpired = false;
  let defaultRestSec = readNumPref(REST_PRESET_KEY, 60);
  let autoRestEnabled = readBoolPref(AUTO_REST_KEY, true);
  let restAlertMode = readAlertPref(REST_ALERT_KEY, 'all');
  let activeSection = 'all';
  let viewMode = 'focus'; // 'focus' (slide/YouTube) | 'list'
  let focusIndex = 0;
  let showCompletedCards = false;
  let step = 'play'; // 'play' | 'reflect'
  let snapshotDone = [];
  let snapshotMinutes = 1;
  let snapshotCheckedCounts = {};

  const reflectState = {
    completionStatus: '',
    effortLevel: '',
    postSymptom: '',
    exerciseFeedback: {} // [ri]: { rpe: number|null, rir: number|null }
  };

  let totalSetsAll = countTotalSets(rows);
  const activeSections = SECTION_ORDER.filter(sec => rows.some(r => r.section === sec));

  const groups = activeSections.map(section => {
    const members = rows.map((r, ri) => ({ r, ri })).filter(x => x.r.section === section);
    const cards = members.map(({ r, ri }, idx) => {
      const { count, weightText, setRepText } = formatExercisePrescription(r);
      const checks = Array.from({ length: count }, (_, si) => `
        <label class="wa-set-btn" data-set-label="${ri}:${si}">
          <input type="checkbox" data-done data-ri="${ri}" data-si="${si}" class="sr-only">
          <span class="inline-flex shrink-0 opacity-60" data-set-icon aria-hidden="true">${iconSvg('circle', { size: 13 })}</span>
          <span class="whitespace-nowrap">เซต ${si + 1}</span>
        </label>`).join('');

      return `
        <article class="wa-card overflow-hidden flex flex-col min-w-0" data-ex-card="${ri}" data-ex-sec="${section}" data-ex-sets="${count}">
          ${imageMarkup(r)}
          <div class="p-2.5 sm:p-3.5 flex flex-col gap-1.5 min-w-0">
            <div class="space-y-0.5 min-w-0">
              <div class="flex items-start justify-between gap-2 min-w-0">
                <h4 class="text-sm sm:text-base font-bold text-slate-800 leading-snug break-words [overflow-wrap:anywhere] min-w-0">
                  <span class="text-brand tabular-nums mr-1">${idx + 1}.</span>${esc(r.name)}
                </h4>
                <span class="hidden text-xs font-semibold text-emerald-700 shrink-0 whitespace-nowrap" data-card-done-badge>✓ ครบ</span>
              </div>
              <div class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 tabular-nums text-xs leading-snug">
                ${weightText ? `<span class="font-semibold text-brand-dark">${esc(weightText)}</span><span class="text-slate-300" aria-hidden="true">·</span>` : ''}
                <strong class="font-bold text-slate-800">${esc(setRepText)}</strong>
                ${r.note ? `<span class="text-slate-300" aria-hidden="true">·</span><span class="font-normal text-slate-600 break-words [overflow-wrap:anywhere]">${esc(r.note)}</span>` : ''}
              </div>
              ${refMarkup(r)}
            </div>
            <div class="space-y-1.5 pt-0.5 border-t border-slate-100">
              <div class="flex flex-wrap items-center justify-between gap-1.5 text-xs text-slate-500 pt-1">
                <span class="tabular-nums font-semibold text-slate-700" data-card-progress="${ri}">0 / ${count} เซต</span>
                <div class="flex flex-wrap items-center gap-1.5">
                  <button type="button" data-wa-inline-toggle="${ri}" class="wa-mini-btn" aria-expanded="false">${iconSvg('edit', { size: 12 })}<span>ปรับค่า</span></button>
                  <button type="button" data-next-set="${ri}" class="wa-next-set-btn">${iconSvg('check', { size: 14 })}<span>เสร็จเซตที่ 1</span></button>
                  ${count > 1 ? `<button type="button" data-toggle-all="${ri}" class="wa-mini-btn">เลือกครบทุกเซต</button>` : ''}
                </div>
              </div>
              <div data-wa-inline-panel="${ri}" class="hidden rounded-xl border border-slate-200 bg-slate-50/90 p-2.5 grid grid-cols-2 sm:grid-cols-4 gap-2 items-end text-xs">
                <div><label class="lbl text-[10px]" for="wa-edit-${ri}-w">น้ำหนัก (kg)</label><input id="wa-edit-${ri}-w" data-wa-edit-w="${ri}" type="number" step="0.5" min="0" inputmode="decimal" class="input min-h-[40px] text-xs tabular-nums" value="${r.weightKg ?? ''}" placeholder="-"></div>
                <div><label class="lbl text-[10px]" for="wa-edit-${ri}-s">เซต</label><input id="wa-edit-${ri}-s" data-wa-edit-s="${ri}" type="number" min="1" max="30" inputmode="numeric" class="input min-h-[40px] text-xs tabular-nums" value="${count}"></div>
                <div><label class="lbl text-[10px]" for="wa-edit-${ri}-r">${r.repUnit === 'sec' ? 'วินาที' : r.repUnit === 'min' ? 'นาที' : 'ครั้ง'}</label><input id="wa-edit-${ri}-r" data-wa-edit-r="${ri}" type="number" min="0" inputmode="numeric" class="input min-h-[40px] text-xs tabular-nums" value="${r.reps ?? ''}" placeholder="-"></div>
                <button type="button" data-wa-inline-apply="${ri}" class="btn btn-primary btn-sm min-h-[40px] w-full">อัปเดต</button>
              </div>
              <div class="flex flex-wrap gap-1.5" data-set-list="${ri}">${checks}</div>
            </div>
          </div>
        </article>`;
    }).join('');

    return `
      <section class="space-y-2.5" data-wa-section="${section}">
        <div class="wa-sec-heading flex items-baseline justify-between gap-2 pb-1 border-b border-slate-200/80">
          <h3 class="text-xs sm:text-sm font-bold text-slate-700">${esc(SECTION_TITLES[section])}</h3>
          <span data-wa-sec-count="${section}" class="text-[11px] text-slate-500 tabular-nums">${members.length} ท่า</span>
        </div>
        <div class="grid grid-cols-1 gap-3">${cards}</div>
        <p data-wa-sec-done-msg="${section}" class="hidden rounded-xl bg-white/80 border border-slate-200 px-3 py-2 text-xs text-emerald-700 font-medium">✓ ทำครบทุกท่าในช่วงนี้แล้ว</p>
      </section>`;
  }).join('');

  const subtitleParts = [
    meta.muscleGroup ? meta.muscleGroup.trim() : '',
    meta.durationMin ? `~${meta.durationMin} น.` : '',
    `${rows.length} ท่า`
  ].filter(Boolean);

  const sectionTabsHtml = activeSections.length > 1
    ? `<div class="wa-sec-tablist flex items-center gap-1 p-0.5 rounded-lg bg-white/90 border border-slate-200/80 overflow-x-auto" role="tablist" aria-label="ช่วงการฝึก">
        <button type="button" role="tab" aria-selected="true" data-sec-tab="all" class="wa-sec-tab is-active">ทั้งหมด (${rows.length})</button>
        ${activeSections.map(sec => {
          const cnt = rows.filter(r => r.section === sec).length;
          return `<button type="button" role="tab" aria-selected="false" data-sec-tab="${sec}" class="wa-sec-tab">${esc(SECTION_SHORT[sec])} (${cnt})</button>`;
        }).join('')}
      </div>`
    : '';

  const m = openModal(
    `<header class="wa-header shrink-0 relative px-2.5 sm:px-4 py-1.5">
      <div class="flex items-center justify-between gap-1.5 min-w-0">
        <div class="min-w-0 flex-1">
          <h3 id="wa-modal-title" class="font-bold text-xs sm:text-sm text-slate-800 leading-tight truncate">${esc(meta.title || 'กำลังออกกำลังกาย')}</h3>
          <p id="wa-modal-sub" class="hidden text-[11px] text-slate-500 truncate">${esc(subtitleParts.join(' · '))}</p>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <span id="active-progress-text" class="text-[11px] font-semibold text-slate-600 tabular-nums px-1 whitespace-nowrap">0/${totalSetsAll}</span>
          <b id="active-time" class="wa-elapsed-clock text-base sm:text-xl font-extrabold tabular-nums text-slate-900 px-2 py-0.5 rounded-lg bg-sky-soft border border-sky-200 whitespace-nowrap" aria-label="เวลาฝึกสะสม">00:00</b>
          <button type="button" id="wa-rest-alert-btn" class="wa-icon-btn" aria-label="แจ้งเตือนหมดเวลา: ${esc(formatRestAlertModeLabel(restAlertMode))}" title="แจ้งเตือนหมดเวลา: ${esc(formatRestAlertModeLabel(restAlertMode))}">${iconSvg(restAlertMode === 'off' ? 'volume-off' : restAlertMode === 'vibrate' ? 'vibrate' : 'volume-on', { size: 15 })}</button>
          <button type="button" id="wa-view-mode-btn" class="wa-mini-btn">${iconSvg('list', { size: 13 })}<span>ทั้งหมด</span></button>
          <button type="button" id="wa-toggle-done-cards" class="hidden wa-mini-btn"></button>
          <button type="button" data-wa-close class="wa-close-btn" aria-label="ปิดหน้าต่างฝึก">${iconSvg('close', { size: 16 })}</button>
        </div>
      </div>

      <div id="wa-play-controls" class="wa-header-progress">
        <div class="progress h-[3px] w-full rounded-none bg-slate-100"><span id="active-progress-bar" style="width:0%"></span></div>
      </div>
    </header>

    <div class="wa-body flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-1.5 sm:p-3" data-view-mode="focus">
      <div id="wa-play-view" class="flex flex-col gap-1.5 max-w-3xl mx-auto">
        <div id="wa-all-done-banner" class="hidden rounded-2xl bg-white border border-emerald-200 p-4 text-center space-y-1.5">
          <p class="text-sm sm:text-base font-bold text-emerald-700 inline-flex items-center justify-center gap-1.5">${iconSvg('check-circle', { size: 18 })}<span>ทำครบทุกท่าในแผนนี้แล้ว</span></p>
          <p class="text-xs text-slate-600">กด "จบและประเมินผล" ด้านล่าง หรือกด "ดูเสร็จแล้ว" ด้านบนหากต้องการแก้ไขเซต</p>
        </div>
        ${groups}
        <div id="wa-focus-bar" class="flex items-center justify-between gap-1.5 rounded-xl bg-white border border-slate-200 px-1.5 py-1">
          <button type="button" id="wa-focus-prev" class="wa-slide-nav-btn">${iconSvg('chevron-left', { size: 14 })}<span>ท่าก่อน</span></button>
          <span id="wa-focus-label" class="text-xs font-bold text-slate-800 tabular-nums text-center">ท่าที่ 1 / ${rows.length}</span>
          <button type="button" id="wa-focus-next" class="wa-slide-nav-btn"><span>ท่าถัดไป</span>${iconSvg('chevron-right', { size: 14 })}</button>
        </div>
        ${sectionTabsHtml}
      </div>
      <div id="wa-reflect-view" class="hidden space-y-4 max-w-3xl mx-auto"></div>
    </div>

    <div id="wa-rest-dock" class="wa-bottom-bar shrink-0" aria-label="ตัวจับเวลาพักระหว่างเซตและบันทึกผล">
      <div id="wa-play-footer" class="flex items-center justify-between gap-1.5 sm:gap-2">
        <span id="active-summary" class="sr-only">ทำแล้ว 0/${totalSetsAll} เซต</span>
        <div class="flex items-center gap-1 sm:gap-1.5 min-w-0">
          <button type="button" id="wa-rest-start-quick" class="wa-timer-btn whitespace-nowrap" aria-label="แตะเพื่อเริ่มหรือหยุดจับเวลา">
            <span data-rest-icon class="inline-flex shrink-0" aria-hidden="true">${iconSvg('clock', { size: 16 })}</span>
            <span id="active-rest-time" class="wa-rest-time tabular-nums" aria-live="polite">${formatRestClock(defaultRestSec)}</span>
          </button>
          <select id="wa-rest-select" class="wa-rest-select" aria-label="เลือกเวลาพัก">
            ${REST_CHOICES.map(sec => `<option value="${sec}"${defaultRestSec === sec ? ' selected' : ''}>${sec}วิ</option>`).join('')}
          </select>
          <label class="wa-auto-inline" for="wa-auto-rest">
            <input type="checkbox" id="wa-auto-rest" class="accent-brand" ${autoRestEnabled ? 'checked' : ''}>
            <span>อัตโนมัติ</span>
          </label>
        </div>
        <button type="button" id="active-finish" class="btn btn-primary btn-sm shrink-0 ml-auto">
          ${iconSvg('check', { size: 14 })}
          <span class="sm:hidden">จบฝึก</span>
          <span class="hidden sm:inline">จบและประเมินผล</span>
        </button>
      </div>
    </div>
    <footer id="wa-reflect-footer" class="wa-footer hidden shrink-0 px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2">
      <button type="button" id="wa-back-play" class="btn btn-ghost btn-sm text-xs sm:text-sm" aria-label="ย้อนกลับไปแก้ไขเซต">${iconSvg('arrow-left', { size: 15 })}<span>ย้อนกลับ</span></button>
      <div class="flex items-center gap-2 ml-auto">
        <button type="button" id="wa-skip-save" class="btn btn-ghost btn-sm text-xs sm:text-sm">ข้ามและบันทึกเลย</button>
        <button type="button" id="wa-save-all" class="btn btn-primary btn-sm">${iconSvg('check', { size: 15 })} บันทึกผลทั้งหมด</button>
      </div>
    </footer>`,
    { size: 'xl', flush: true, staticBackdrop: true, boxClass: 'wa-modal-box' }
  );

  const titleEl = m.el.querySelector('#wa-modal-title');
  const subEl = m.el.querySelector('#wa-modal-sub');
  const timeEl = m.el.querySelector('#active-time');
  const restDock = m.el.querySelector('#wa-rest-dock');
  const restStartBtn = m.el.querySelector('#wa-rest-start-quick');
  const restIconEl = m.el.querySelector('[data-rest-icon]');
  const restSelectEl = m.el.querySelector('#wa-rest-select');
  const restEl = m.el.querySelector('#active-rest-time');
  const autoRestInput = m.el.querySelector('#wa-auto-rest');
  const progressText = m.el.querySelector('#active-progress-text');
  const progressBar = m.el.querySelector('#active-progress-bar');
  const summaryEl = m.el.querySelector('#active-summary');
  const finishBtn = m.el.querySelector('#active-finish');
  const playControls = m.el.querySelector('#wa-play-controls');
  const playView = m.el.querySelector('#wa-play-view');
  const reflectView = m.el.querySelector('#wa-reflect-view');
  const playFooter = m.el.querySelector('#wa-play-footer');
  const reflectFooter = m.el.querySelector('#wa-reflect-footer');
  const saveAllBtn = m.el.querySelector('#wa-save-all');
  const skipSaveBtn = m.el.querySelector('#wa-skip-save');
  const backPlayBtn = m.el.querySelector('#wa-back-play');
  const toggleDoneCardsBtn = m.el.querySelector('#wa-toggle-done-cards');
  const restAlertBtn = m.el.querySelector('#wa-rest-alert-btn');
  const viewModeBtn = m.el.querySelector('#wa-view-mode-btn');
  const focusBar = m.el.querySelector('#wa-focus-bar');
  const focusLabel = m.el.querySelector('#wa-focus-label');
  const focusPrevBtn = m.el.querySelector('#wa-focus-prev');
  const focusNextBtn = m.el.querySelector('#wa-focus-next');
  const allDoneBanner = m.el.querySelector('#wa-all-done-banner');

  const clock = setInterval(() => {
    if (step !== 'play') return;
    const n = Math.floor((Date.now() - started) / 1000);
    timeEl.textContent = formatRestClock(n);
  }, 1000);

  const bodyEl = m.el.querySelector('.wa-body');
  const syncRestDockUI = () => {
    const running = restTimer !== null && !restPaused && !restExpired;
    const paused = (restTimer !== null || restPaused) && restPaused && !restExpired;
    const restState = restExpired ? 'expired' : running ? 'running' : paused ? 'paused' : 'idle';
    restDock?.classList.toggle('is-running', running || paused);
    restDock?.classList.toggle('is-expired', restExpired);
    if (restDock) restDock.dataset.restState = restState;
    restStartBtn?.classList.toggle('is-running', running);
    restStartBtn?.classList.toggle('is-paused', paused);
    restStartBtn?.classList.toggle('is-expired', restExpired);
    if (restStartBtn) restStartBtn.dataset.restState = restState;
    restEl.classList.toggle('is-expired', restExpired);
    if (restSelectEl && Number(restSelectEl.value) !== defaultRestSec) {
      restSelectEl.value = String(defaultRestSec);
    }
    if (restIconEl) {
      const iconName = restExpired ? 'check-circle' : running ? 'pause' : paused ? 'play' : 'clock';
      restIconEl.innerHTML = iconSvg(iconName, { size: 16 });
    }
    if (restStartBtn) {
      restStartBtn.setAttribute(
        'aria-label',
        restExpired
          ? 'พักครบเวลาแล้ว แตะเพื่อจับเวลาพักใหม่'
          : running
            ? 'แตะเพื่อหยุดเวลาชั่วคราว'
            : paused
              ? 'แตะเพื่อจับเวลาต่อ'
              : 'แตะเพื่อเริ่มจับเวลา'
      );
    }
    if (restAlertBtn) {
      const modeLabel = formatRestAlertModeLabel(restAlertMode);
      const alertIcon = restAlertMode === 'off' ? 'volume-off' : restAlertMode === 'vibrate' ? 'vibrate' : 'volume-on';
      restAlertBtn.classList.toggle('is-muted', restAlertMode === 'off');
      restAlertBtn.innerHTML = iconSvg(alertIcon, { size: 15 });
      restAlertBtn.setAttribute('aria-label', `แจ้งเตือนหมดเวลา: ${modeLabel}`);
      restAlertBtn.setAttribute('title', `แจ้งเตือนหมดเวลา: ${modeLabel}`);
    }
    if (restExpired) {
      restEl.textContent = 'ครบ! ✓';
    } else if (running || paused) {
      restEl.textContent = formatRestClock(restSeconds);
    } else {
      restEl.textContent = formatRestClock(defaultRestSec);
    }
  };

  const stopRestTimer = ({ expired = false } = {}) => {
    clearInterval(restTimer);
    restTimer = null;
    restEndAt = 0;
    restPaused = false;
    restExpired = !!expired;
    if (!expired) restSeconds = 0;
    syncRestDockUI();
  };

  const completeRestTimer = () => {
    stopRestTimer({ expired: true });
    triggerRestCompleteAlert({
      mode: restAlertMode,
      playChime: () => playRestChime(sharedAudioCtx)
    });
    if (
      typeof document !== 'undefined' &&
      document.visibilityState === 'hidden' &&
      restAlertMode !== 'off' &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted'
    ) {
      try {
        new Notification('พักครบเวลาแล้ว', {
          body: 'พร้อมลุยเซตถัดไปได้เลย',
          tag: 'trackme-rest-timer'
        });
      } catch {}
    }
    toast('พักครบแล้ว — พร้อมลุยเซตถัดไป!');
  };

  const tickRestTimer = () => {
    if (restPaused || restExpired || restTimer === null || !restEndAt) return;
    const remaining = Math.max(0, Math.ceil((restEndAt - Date.now()) / 1000));
    if (remaining <= 0) {
      restSeconds = 0;
      completeRestTimer();
    } else if (remaining !== restSeconds) {
      restSeconds = remaining;
      syncRestDockUI();
    }
  };

  const runRestInterval = () => {
    clearInterval(restTimer);
    restTimer = setInterval(tickRestTimer, 250);
  };

  const startRestTimer = sec => {
    unlockRestAudio();
    const clean = Math.max(5, Number(sec) || defaultRestSec || 60);
    restSeconds = clean;
    restEndAt = Date.now() + clean * 1000;
    restPaused = false;
    restExpired = false;
    runRestInterval();
    syncRestDockUI();
  };

  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      tickRestTimer();
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  const clearTimers = () => {
    clearInterval(clock);
    clearInterval(restTimer);
    restEndAt = 0;
    document.removeEventListener('keydown', onEsc);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    if (sharedAudioCtx && sharedAudioCtx.state !== 'closed') {
      void sharedAudioCtx.close?.().catch(() => {});
      sharedAudioCtx = null;
    }
  };

  const getCheckedCount = () => m.el.querySelectorAll('[data-done]:checked').length;

  const attemptClose = async () => {
    const checked = getCheckedCount();
    if (checked > 0 || step === 'reflect') {
      const ok = await confirmDialog({
        title: 'ออกจากการฝึกตอนนี้?',
        message: `คุณทำไปแล้ว ${checked} เซต หากปิดตอนนี้ผลและแบบประเมินจะยังไม่ถูกบันทึก`,
        confirmText: 'ออกโดยไม่บันทึก',
        cancelText: step === 'reflect' ? 'กลับไปประเมินต่อ' : 'ฝึกต่อ',
        danger: true
      });
      if (!ok) return;
    }
    clearTimers();
    m.close();
  };

  const onEsc = e => {
    if (e.key === 'Escape' && document.body.lastElementChild === m.el) {
      e.preventDefault();
      attemptClose();
    }
  };
  document.addEventListener('keydown', onEsc);

  const visibleFocusIndices = () => {
    const cards = [...m.el.querySelectorAll('[data-ex-card]')];
    return cards
      .filter(card => {
        const sec = card.dataset.exSec || 'main';
        const secMatch = activeSection === 'all' || sec === activeSection;
        if (!secMatch) return false;
        const doneInCard = card.querySelectorAll('[data-done]:checked').length;
        const totalCardSets = Number(card.dataset.exSets) || 1;
        return showCompletedCards || doneInCard < totalCardSets;
      })
      .map(c => Number(c.dataset.exCard));
  };

  const syncProgressUI = () => {
    const checked = getCheckedCount();
    const pct = totalSetsAll ? Math.round((checked / totalSetsAll) * 100) : 0;
    progressText.textContent = `${checked}/${totalSetsAll}`;
    progressBar.style.width = `${pct}%`;
    summaryEl.textContent = `ทำแล้ว ${checked}/${totalSetsAll} เซต`;
    if (bodyEl) bodyEl.dataset.viewMode = viewMode;

    let completedCardsCount = 0;
    const secStats = {};

    m.el.querySelectorAll('[data-ex-card]').forEach(card => {
      const ri = Number(card.dataset.exCard);
      const sec = card.dataset.exSec || 'main';
      const totalCardSets = Number(card.dataset.exSets) || 1;
      const boxes = [...card.querySelectorAll('[data-done]')];
      const doneInCard = boxes.filter(b => b.checked).length;
      const isComplete = doneInCard === totalCardSets;
      if (isComplete) completedCardsCount++;
      const s = (secStats[sec] ||= { total: 0, done: 0 });
      s.total++;
      if (isComplete) s.done++;

      card.classList.toggle('is-complete', isComplete);
      card.querySelector('[data-card-done-badge]')?.classList.toggle('hidden', !isComplete);
      const cardProg = card.querySelector(`[data-card-progress="${ri}"]`);
      if (cardProg) cardProg.textContent = `${doneInCard} / ${totalCardSets} เซต`;
      const nextBtn = card.querySelector(`[data-next-set="${ri}"]`);
      if (nextBtn) {
        const nextIdx = findNextIncompleteSetIndex(boxes.map(b => b.checked));
        nextBtn.classList.toggle('hidden', nextIdx < 0);
        if (nextIdx >= 0) {
          const span = nextBtn.querySelector('span:last-child');
          if (span) span.textContent = `เสร็จเซตที่ ${nextIdx + 1}`;
        }
      }
      const toggleBtn = card.querySelector(`[data-toggle-all="${ri}"]`);
      if (toggleBtn) toggleBtn.textContent = isComplete ? 'ล้างการติ๊ก' : 'เลือกครบทุกเซต';

      card.querySelectorAll('[data-set-label]').forEach(lbl => {
        const cb = lbl.querySelector('[data-done]');
        const icon = lbl.querySelector('[data-set-icon]');
        const done = !!cb?.checked;
        lbl.classList.toggle('is-done', done);
        if (icon) {
          icon.className = done ? 'inline-flex shrink-0' : 'inline-flex shrink-0 opacity-60';
          icon.innerHTML = iconSvg(done ? 'check-circle' : 'circle', { size: 13 });
        }
      });
    });

    const focusPool = visibleFocusIndices();
    if (viewMode === 'focus') {
      if (!focusPool.includes(focusIndex)) {
        focusIndex = focusPool[0] ?? 0;
      }
      focusBar?.classList.toggle('hidden', focusPool.length === 0);
      const pos = Math.max(0, focusPool.indexOf(focusIndex));
      if (focusLabel && focusPool.length) {
        focusLabel.textContent = `ท่าที่ ${pos + 1} / ${focusPool.length}`;
      }
      if (focusPrevBtn) focusPrevBtn.disabled = pos <= 0;
      if (focusNextBtn) focusNextBtn.disabled = pos >= focusPool.length - 1;
    } else {
      focusBar?.classList.add('hidden');
    }

    m.el.querySelectorAll('[data-ex-card]').forEach(card => {
      const ri = Number(card.dataset.exCard);
      const isComplete = card.classList.contains('is-complete');
      if (viewMode === 'focus') {
        card.classList.toggle('hidden', !focusPool.includes(ri) || ri !== focusIndex);
      } else {
        card.classList.toggle('hidden', isComplete && !showCompletedCards);
      }
    });

    for (const sec of activeSections) {
      const st = secStats[sec] || { total: 0, done: 0 };
      const remaining = Math.max(0, st.total - st.done);
      const countEl = m.el.querySelector(`[data-wa-sec-count="${sec}"]`);
      if (countEl) {
        countEl.textContent = st.done > 0 && !showCompletedCards
          ? `เหลือ ${remaining}/${st.total} ท่า`
          : `${st.total} ท่า`;
      }
      const doneMsgEl = m.el.querySelector(`[data-wa-sec-done-msg="${sec}"]`);
      if (doneMsgEl) {
        doneMsgEl.classList.toggle('hidden', !(remaining === 0 && st.total > 0 && !showCompletedCards && viewMode !== 'focus'));
      }
      const secEl = m.el.querySelector(`[data-wa-section="${sec}"]`);
      if (secEl) {
        const secAllowed = activeSection === 'all' || sec === activeSection;
        const hasVisibleCard = viewMode !== 'focus' || focusPool.some(ri => m.el.querySelector(`[data-ex-card="${ri}"]`)?.dataset.exSec === sec);
        secEl.classList.toggle('hidden', !(secAllowed && hasVisibleCard));
        secEl.querySelector('.wa-sec-heading')?.classList.toggle('hidden', viewMode === 'focus');
      }
    }

    if (viewModeBtn) {
      viewModeBtn.innerHTML = viewMode === 'focus'
        ? `${iconSvg('list', { size: 13 })}<span>ทั้งหมด</span>`
        : `${iconSvg('target', { size: 13 })}<span>สไลด์</span>`;
    }

    if (toggleDoneCardsBtn) {
      toggleDoneCardsBtn.classList.toggle('hidden', completedCardsCount === 0);
      if (completedCardsCount > 0) {
        toggleDoneCardsBtn.textContent = showCompletedCards
          ? `ซ่อนเสร็จ (${completedCardsCount})`
          : `เสร็จ (${completedCardsCount})`;
      }
    }
    if (allDoneBanner) {
      allDoneBanner.classList.toggle('hidden', !(completedCardsCount === rows.length && rows.length > 0 && !showCompletedCards));
    }
  };

  function maybeAutoStartRest(wasCheckedNow) {
    if (!wasCheckedNow || !autoRestEnabled || step !== 'play') return;
    if (getCheckedCount() >= totalSetsAll) return;
    startRestTimer(defaultRestSec);
  }

  function renderReflectStep() {
    const mainIndices = getMainExerciseIndices(rows);

    const exCardsHtml = mainIndices.map(ri => {
      const r = rows[ri];
      const { count, weightText, setRepText } = formatExercisePrescription(r);
      const doneSets = snapshotCheckedCounts[ri] || 0;
      const cur = reflectState.exerciseFeedback[ri] || { rpe: null, rir: null };
      const suggestion = suggestNextProgression({
        rpe: cur.rpe,
        rir: cur.rir,
        completedSets: doneSets,
        plannedSets: count
      });
      const badgeTone = suggestion?.action === 'increase'
        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
        : suggestion?.action === 'deload'
          ? 'bg-amber-50 border-amber-200 text-amber-800'
          : 'bg-sky-50 border-sky-200 text-sky-800';

      return `
        <div class="wa-card p-3.5 sm:p-4 lg:p-5 space-y-3 min-w-0">
          <div class="flex flex-wrap items-baseline justify-between gap-2 min-w-0">
            <div class="min-w-0">
              <h5 class="font-bold text-sm sm:text-base lg:text-lg text-slate-800 break-words">${esc(r.name)}</h5>
              <p class="text-xs lg:text-sm text-slate-500 tabular-nums">${weightText ? `${esc(weightText)} · ` : ''}${esc(setRepText)} (ทำแล้ว ${doneSets}/${count} เซต)</p>
            </div>
          </div>

          <div class="space-y-1.5">
            <p class="text-xs lg:text-sm font-semibold text-slate-600">ความเหนื่อยของท่านี้ (RPE)</p>
            <div class="flex flex-wrap gap-1.5">
              ${RPE_CHOICES.map(c => `<button type="button" data-ex-rpe="${ri}:${c.val}" class="wa-eval-btn ${cur.rpe === c.val ? 'is-active' : ''}">${esc(c.label)}</button>`).join('')}
            </div>
          </div>

          <div class="space-y-1.5">
            <p class="text-xs lg:text-sm font-semibold text-slate-600">คาดว่าทำต่อได้อีกกี่ครั้งก่อนหมดแรง (RIR)</p>
            <div class="flex flex-wrap gap-1.5">
              ${RIR_CHOICES.map(c => `<button type="button" data-ex-rir="${ri}:${c.val}" class="wa-eval-btn ${cur.rir === c.val ? 'is-active' : ''}">${esc(c.label)}</button>`).join('')}
            </div>
          </div>

          ${suggestion ? `<div class="rounded-xl border px-3 py-2 text-xs lg:text-sm font-medium inline-flex items-center gap-1.5 ${badgeTone}">${iconSvg('lightbulb', { size: 15, className: 'shrink-0' })}<span>แนะนำรอบหน้า: ${esc(suggestion.label)}</span></div>` : ''}
        </div>`;
    }).join('');

    reflectView.innerHTML = `
      <section class="wa-card p-4 sm:p-5 space-y-4">
        <div>
          <h4 class="font-bold text-sm sm:text-base lg:text-lg text-slate-800">ประเมินผลหลังออกกำลังกาย</h4>
          <p class="text-xs lg:text-sm text-slate-500">เลือกเพื่อบันทึกแนวโน้มและให้ผู้ช่วย AI แนะนำการปรับโหลดรอบหน้า</p>
        </div>

        <div class="space-y-1.5">
          <p class="text-xs lg:text-sm font-semibold text-slate-700">สถานะการฝึก</p>
          <div class="grid grid-cols-2 gap-2 max-w-md">
            ${COMPLETION_STATUSES.map(item => `
              <button type="button" data-wa-comp="${item.id}" class="wa-eval-btn justify-center !py-2.5 ${reflectState.completionStatus === item.id ? 'is-active' : ''}">
                <span>${esc(item.label)}</span>
              </button>`).join('')}
          </div>
        </div>

        <div class="space-y-1.5">
          <p class="text-xs lg:text-sm font-semibold text-slate-700">ความเหนื่อย</p>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            ${EFFORT_LEVELS.map(item => `
              <button type="button" data-wa-effort="${item.id}" class="wa-eval-btn justify-start !py-2.5 ${reflectState.effortLevel === item.id ? 'is-active' : ''}">
                <span>${esc(item.label)}</span>
              </button>`).join('')}
          </div>
        </div>

        <div class="space-y-1.5">
          <p class="text-xs lg:text-sm font-semibold text-slate-700">อาการระหว่างหรือหลังฝึก</p>
          <div class="grid grid-cols-2 gap-2">
            ${WORKOUT_SYMPTOMS.map(item => `
              <button type="button" data-wa-symptom="${item.id}" class="wa-eval-btn justify-center !py-2.5 ${reflectState.postSymptom === item.id ? 'is-active' : ''}">
                <span>${esc(item.label)}</span>
              </button>`).join('')}
          </div>
        </div>
      </section>

      <section class="space-y-3">
        <div>
          <h4 class="font-bold text-sm sm:text-base lg:text-lg text-slate-800">ประเมินรายท่า — เฉพาะท่าหลัก (RPE &amp; จำนวนครั้งที่เหลือ)</h4>
          <p class="text-xs lg:text-sm text-slate-500">ประเมินเฉพาะท่าหลัก (Main Workout) ไม่รวมท่าวอร์มอัพและคูลดาวน์ ระบบจะคำนวณคำแนะนำรอบถัดไปให้อัตโนมัติ</p>
        </div>
        ${mainIndices.length
          ? `<div class="grid grid-cols-1 gap-3.5">${exCardsHtml}</div>`
          : `<div class="wa-card p-4 text-xs lg:text-sm text-slate-600">รอบนี้ไม่มีท่าในช่วง "ท่าหลัก (Main Workout)" จึงไม่ต้องประเมินรายท่า — สามารถบันทึกผลการประเมินด้านบนได้เลย</div>`}
      </section>`;
  }

  function enterReflectStep() {
    step = 'reflect';
    stopRestTimer({ expired: false });
    snapshotMinutes = Math.max(1, Math.round((Date.now() - started) / 60000));
    snapshotCheckedCounts = {};
    snapshotDone = [...m.el.querySelectorAll('[data-done]:checked')].map(c => {
      const ri = +c.dataset.ri;
      const si = +c.dataset.si;
      snapshotCheckedCounts[ri] = (snapshotCheckedCounts[ri] || 0) + 1;
      const r = rows[ri];
      return {
        name: r.name,
        section: r.section,
        set: si + 1,
        weightKg: r.weightKg ?? null,
        reps: r.reps ?? null,
        repUnit: r.repUnit || 'reps',
        completed: true
      };
    });

    titleEl.textContent = 'ประเมินหลังออกกำลังกาย';
    subEl.textContent = `${meta.title || 'บันทึกผลการฝึก'} · ทำแล้ว ${snapshotDone.length} / ${totalSetsAll} เซต · ${snapshotMinutes} นาที`;
    subEl.classList.remove('hidden');
    playControls.classList.add('hidden');
    restAlertBtn?.classList.add('hidden');
    playView.classList.add('hidden');
    restDock?.classList.add('hidden');
    playFooter.classList.add('hidden');
    reflectView.classList.remove('hidden');
    reflectFooter.classList.remove('hidden');
    renderReflectStep();
    m.el.querySelector('.wa-body')?.scrollTo({ top: 0, behavior: 'instant' });
  }

  function returnToPlayStep() {
    step = 'play';
    titleEl.textContent = meta.title || 'กำลังออกกำลังกาย';
    subEl.textContent = subtitleParts.join(' · ');
    subEl.classList.add('hidden');
    reflectView.classList.add('hidden');
    reflectFooter.classList.add('hidden');
    playControls.classList.remove('hidden');
    restAlertBtn?.classList.remove('hidden');
    playView.classList.remove('hidden');
    restDock?.classList.remove('hidden');
    playFooter.classList.remove('hidden');
    syncRestDockUI();
  }

  async function submitFinish(skipReflection = false) {
    if (saveAllBtn.disabled || skipSaveBtn.disabled) return;
    saveAllBtn.disabled = true;
    skipSaveBtn.disabled = true;
    const activeBtn = skipReflection ? skipSaveBtn : saveAllBtn;
    const prevHtml = activeBtn.innerHTML;
    activeBtn.innerHTML = `${iconSvg('fa-spinner fa-spin', { size: 15 })} กำลังบันทึก...`;

    const exerciseFeedback = skipReflection
      ? []
      : buildExerciseFeedbackSummary(rows, reflectState.exerciseFeedback, snapshotCheckedCounts);
    const feedbackPayload = skipReflection
      ? null
      : buildSessionReflectPayload({
          completionStatus: reflectState.completionStatus,
          effortLevel: reflectState.effortLevel,
          postSymptom: reflectState.postSymptom,
          exerciseFeedback
        });

    try {
      await onFinish(snapshotDone, snapshotMinutes, feedbackPayload);
      clearTimers();
      m.close();
    } catch {
      saveAllBtn.disabled = false;
      skipSaveBtn.disabled = false;
      activeBtn.innerHTML = prevHtml;
    }
  }

  m.el.addEventListener('change', e => {
    if (e.target.matches('#wa-auto-rest')) {
      autoRestEnabled = !!autoRestInput?.checked;
      writePref(AUTO_REST_KEY, autoRestEnabled ? '1' : '0');
      return;
    }
    if (e.target.matches('#wa-rest-select')) {
      unlockRestAudio();
      const sec = Math.max(5, Number(e.target.value) || 60);
      defaultRestSec = sec;
      writePref(REST_PRESET_KEY, sec);
      if (restTimer !== null || restPaused) {
        startRestTimer(sec);
      } else {
        restExpired = false;
        syncRestDockUI();
      }
      return;
    }
    if (e.target.matches('[data-done]')) {
      unlockRestAudio();
      const wasChecked = !!e.target.checked;
      syncProgressUI();
      maybeAutoStartRest(wasChecked);
    }
  });

  m.el.addEventListener('click', e => {
    if (e.target.closest('[data-wa-close]')) {
      attemptClose();
      return;
    }

    if (e.target.closest('#wa-rest-alert-btn')) {
      restAlertMode = nextRestAlertMode(restAlertMode);
      writePref(REST_ALERT_KEY, restAlertMode);
      if (restAlertMode === 'all' || restAlertMode === 'sound') unlockRestAudio();
      if (restAlertMode === 'vibrate') {
        try { navigator.vibrate?.(45); } catch {}
      }
      syncRestDockUI();
      toast(`แจ้งเตือนหมดเวลาพัก: ${formatRestAlertModeLabel(restAlertMode)}`);
      return;
    }

    if (e.target.closest('#wa-view-mode-btn')) {
      viewMode = viewMode === 'focus' ? 'list' : 'focus';
      syncProgressUI();
      bodyEl?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (e.target.closest('#wa-focus-prev')) {
      const pool = visibleFocusIndices();
      const idx = pool.indexOf(focusIndex);
      if (idx > 0) {
        focusIndex = pool[idx - 1];
        syncProgressUI();
        bodyEl?.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }

    if (e.target.closest('#wa-focus-next')) {
      const pool = visibleFocusIndices();
      const idx = pool.indexOf(focusIndex);
      if (idx >= 0 && idx < pool.length - 1) {
        focusIndex = pool[idx + 1];
        syncProgressUI();
        bodyEl?.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }

    if (e.target.closest('#wa-toggle-done-cards')) {
      showCompletedCards = !showCompletedCards;
      syncProgressUI();
      return;
    }

    const compBtn = e.target.closest('[data-wa-comp]');
    if (compBtn) {
      const val = compBtn.dataset.waComp;
      reflectState.completionStatus = reflectState.completionStatus === val ? '' : val;
      renderReflectStep();
      return;
    }

    const effortBtn = e.target.closest('[data-wa-effort]');
    if (effortBtn) {
      const val = effortBtn.dataset.waEffort;
      reflectState.effortLevel = reflectState.effortLevel === val ? '' : val;
      renderReflectStep();
      return;
    }

    const symBtn = e.target.closest('[data-wa-symptom]');
    if (symBtn) {
      const val = symBtn.dataset.waSymptom;
      reflectState.postSymptom = reflectState.postSymptom === val ? '' : val;
      renderReflectStep();
      return;
    }

    const exRpeBtn = e.target.closest('[data-ex-rpe]');
    if (exRpeBtn) {
      const [riStr, valStr] = exRpeBtn.dataset.exRpe.split(':');
      const ri = Number(riStr);
      const val = Number(valStr);
      const cur = reflectState.exerciseFeedback[ri] || { rpe: null, rir: null };
      reflectState.exerciseFeedback[ri] = { ...cur, rpe: cur.rpe === val ? null : val };
      renderReflectStep();
      return;
    }

    const exRirBtn = e.target.closest('[data-ex-rir]');
    if (exRirBtn) {
      const [riStr, valStr] = exRirBtn.dataset.exRir.split(':');
      const ri = Number(riStr);
      const val = Number(valStr);
      const cur = reflectState.exerciseFeedback[ri] || { rpe: null, rir: null };
      reflectState.exerciseFeedback[ri] = { ...cur, rir: cur.rir === val ? null : val };
      renderReflectStep();
      return;
    }

    const secTab = e.target.closest('[data-sec-tab]');
    if (secTab) {
      activeSection = secTab.dataset.secTab;
      m.el.querySelectorAll('[data-sec-tab]').forEach(btn => {
        const isOn = btn.dataset.secTab === activeSection;
        btn.classList.toggle('is-active', isOn);
        btn.setAttribute('aria-selected', isOn ? 'true' : 'false');
      });
      syncProgressUI();
      bodyEl?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const inlineToggle = e.target.closest('[data-wa-inline-toggle]');
    if (inlineToggle) {
      const ri = Number(inlineToggle.dataset.waInlineToggle);
      const panel = m.el.querySelector(`[data-wa-inline-panel="${ri}"]`);
      if (panel) {
        const willOpen = panel.classList.contains('hidden');
        panel.classList.toggle('hidden', !willOpen);
        inlineToggle.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        if (willOpen) panel.querySelector(`[data-wa-edit-w="${ri}"]`)?.focus();
      }
      return;
    }

    const inlineApply = e.target.closest('[data-wa-inline-apply]');
    if (inlineApply) {
      const ri = Number(inlineApply.dataset.waInlineApply);
      const row = rows[ri];
      const panel = m.el.querySelector(`[data-wa-inline-panel="${ri}"]`);
      const card = m.el.querySelector(`[data-ex-card="${ri}"]`);
      if (row && panel && card) {
        const wRaw = panel.querySelector(`[data-wa-edit-w="${ri}"]`)?.value.trim();
        const sRaw = panel.querySelector(`[data-wa-edit-s="${ri}"]`)?.value.trim();
        const rRaw = panel.querySelector(`[data-wa-edit-r="${ri}"]`)?.value.trim();
        const wVal = wRaw === '' ? null : Number(wRaw);
        const sVal = sRaw === '' ? Math.max(1, Number(row.sets) || 1) : Math.round(Number(sRaw));
        const rVal = rRaw === '' ? null : Number(rRaw);
        if ((wVal !== null && (!Number.isFinite(wVal) || wVal < 0 || wVal >= 100000)) || !Number.isFinite(sVal) || sVal < 1 || sVal > 30 || (rVal !== null && (!Number.isFinite(rVal) || rVal < 0 || rVal >= 100000))) {
          toast('กรุณากรอกน้ำหนัก (≥ 0), เซต (1–30) และจำนวน (≥ 0) ให้ถูกต้อง', 'err');
          return;
        }
        row.weightKg = wVal;
        row.sets = sVal;
        row.reps = rVal;
        totalSetsAll = countTotalSets(rows);
        const { count: nextCount, weightText, setRepText } = formatExercisePrescription(row);
        const metaRow = card.querySelector('.flex.flex-wrap.items-baseline');
        if (metaRow) {
          metaRow.innerHTML = `${weightText ? `<span class="font-semibold text-brand-dark">${esc(weightText)}</span><span class="text-slate-300" aria-hidden="true">·</span>` : ''}<strong class="font-bold text-slate-800">${esc(setRepText)}</strong>${row.note ? `<span class="text-slate-300" aria-hidden="true">·</span><span class="font-normal text-slate-600 break-words [overflow-wrap:anywhere]">${esc(row.note)}</span>` : ''}`;
        }
        const setList = card.querySelector(`[data-set-list="${ri}"]`);
        if (setList) {
          const prevChecked = [...setList.querySelectorAll('[data-done]')].map(cb => cb.checked);
          card.dataset.exSets = String(nextCount);
          setList.innerHTML = Array.from({ length: nextCount }, (_, si) => `
            <label class="wa-set-btn" data-set-label="${ri}:${si}">
              <input type="checkbox" data-done data-ri="${ri}" data-si="${si}" class="sr-only"${prevChecked[si] ? ' checked' : ''}>
              <span class="inline-flex shrink-0 opacity-60" data-set-icon aria-hidden="true">${iconSvg(prevChecked[si] ? 'check-circle' : 'circle', { size: 13 })}</span>
              <span class="whitespace-nowrap">เซต ${si + 1}</span>
            </label>`).join('');
        }
        panel.classList.add('hidden');
        const toggleBtn = card.querySelector(`[data-wa-inline-toggle="${ri}"]`);
        if (toggleBtn) toggleBtn.setAttribute('aria-expanded', 'false');
        syncProgressUI();
        toast(`อัปเดตค่า ${row.name} แล้ว`);
      }
      return;
    }

    const nextSetBtn = e.target.closest('[data-next-set]');
    if (nextSetBtn) {
      unlockRestAudio();
      const card = nextSetBtn.closest('[data-ex-card]');
      const boxes = [...(card?.querySelectorAll('[data-done]') || [])];
      const nextIdx = findNextIncompleteSetIndex(boxes.map(b => b.checked));
      if (nextIdx >= 0 && boxes[nextIdx]) {
        boxes[nextIdx].checked = true;
        syncProgressUI();
        maybeAutoStartRest(true);
      }
      return;
    }

    const toggleAllBtn = e.target.closest('[data-toggle-all]');
    if (toggleAllBtn) {
      unlockRestAudio();
      const card = toggleAllBtn.closest('[data-ex-card]');
      const boxes = [...(card?.querySelectorAll('[data-done]') || [])];
      const allChecked = boxes.length > 0 && boxes.every(b => b.checked);
      boxes.forEach(b => { b.checked = !allChecked; });
      syncProgressUI();
      maybeAutoStartRest(!allChecked);
      return;
    }

    if (e.target.closest('#wa-rest-start-quick')) {
      unlockRestAudio();
      if (restTimer !== null || restPaused) {
        if (!restPaused) {
          if (restEndAt) {
            restSeconds = Math.max(1, Math.ceil((restEndAt - Date.now()) / 1000));
          }
          restEndAt = 0;
          restPaused = true;
        } else {
          restPaused = false;
          restEndAt = Date.now() + Math.max(1, restSeconds) * 1000;
        }
        syncRestDockUI();
      } else {
        startRestTimer(defaultRestSec);
      }
      return;
    }

    const zoomBtn = e.target.closest('[data-zoom-img]');
    if (zoomBtn) {
      openModal(
        `<div class="space-y-3">
          <div class="flex items-center justify-between gap-2">
            <h4 class="font-bold text-slate-800 break-words min-w-0">${esc(zoomBtn.dataset.zoomName || 'ภาพประกอบท่า')}</h4>
            <button type="button" data-close class="tm-modal-close shrink-0" aria-label="ปิด">${iconSvg('close', { size: 18 })}</button>
          </div>
          <div class="rounded-2xl border border-slate-200 bg-white p-2 flex items-center justify-center max-h-[68vh] overflow-hidden">
            <img src="${esc(zoomBtn.dataset.zoomImg)}" alt="${esc(zoomBtn.dataset.zoomName || '')}" referrerpolicy="no-referrer" class="max-h-[64vh] w-auto object-contain rounded-xl">
          </div>
        </div>`
      );
    }
  });

  let swipeStartX = 0;
  let swipeStartY = 0;
  playView?.addEventListener('touchstart', e => {
    if (viewMode !== 'focus' || e.touches.length !== 1) return;
    swipeStartX = e.touches[0].clientX;
    swipeStartY = e.touches[0].clientY;
  }, { passive: true });
  playView?.addEventListener('touchend', e => {
    if (viewMode !== 'focus' || !swipeStartX || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - swipeStartX;
    const dy = e.changedTouches[0].clientY - swipeStartY;
    swipeStartX = 0;
    swipeStartY = 0;
    if (Math.abs(dx) < 52 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    const pool = visibleFocusIndices();
    const idx = pool.indexOf(focusIndex);
    if (dx < 0 && idx >= 0 && idx < pool.length - 1) {
      focusIndex = pool[idx + 1];
      syncProgressUI();
      bodyEl?.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (dx > 0 && idx > 0) {
      focusIndex = pool[idx - 1];
      syncProgressUI();
      bodyEl?.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, { passive: true });

  m.el.addEventListener('error', e => {
    if (!e.target.matches('[data-exercise-image]')) return;
    const holder = e.target.closest('button, div');
    if (!holder) return;
    const empty = document.createElement('div');
    empty.dataset.imagePlaceholder = '';
    empty.className = 'wa-media-empty';
    empty.innerHTML = `${iconSvg('workout', { size: 18 })}<span>เปิดรูปไม่ได้</span>`;
    holder.replaceWith(empty);
  }, true);

  syncProgressUI();
  syncRestDockUI();
  finishBtn.onclick = () => enterReflectStep();
  backPlayBtn.onclick = () => returnToPlayStep();
  skipSaveBtn.onclick = () => submitFinish(true);
  saveAllBtn.onclick = () => submitFinish(false);
}
