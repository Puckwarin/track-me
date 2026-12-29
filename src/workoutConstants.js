export const TYPES = {
  walk: 'เดิน (Walk)', cardio: 'คาร์ดิโอ (Cardio)', upper: 'Upper Body', lower: 'Lower Body', full: 'Full Body',
  pilates: 'พิลาทิส (Pilates)', stretch: 'Stretching / Mobility', other: 'อื่น ๆ'
};

export function formatWorkoutTypeLabel(type, typeLabel = '') {
  const key = String(type || '').trim();
  if (key && Object.hasOwn(TYPES, key)) return TYPES[key];
  const fallback = String(typeLabel || '').trim();
  if (fallback) return fallback;
  return 'ยังไม่ระบุประเภท';
}

export const INTENSITY = [['light', 'เบา'], ['moderate', 'ปานกลาง'], ['vigorous', 'หนัก']];

export const SECTIONS = [
  ['warmup', 'วอร์มอัพ (Warm-up)', 'fa-fire'],
  ['main', 'ท่าหลัก (Main workout)', 'fa-dumbbell'],
  ['cooldown', 'คูลดาวน์ (Cool-down)', 'fa-snowflake']
];

const VALID_SECTIONS = new Set(['warmup', 'main', 'cooldown']);

export const repLabel = unit => (unit === 'sec' ? 'วินาที' : unit === 'min' ? 'นาที' : 'ครั้ง');

export const WORKOUT_FEELINGS = [
  { id: 'energized', icon: '⚡', label: 'สดชื่น มีพลัง' },
  { id: 'good', icon: '😊', label: 'กำลังดี' },
  { id: 'tired', icon: '😮‍💨', label: 'เหนื่อยตึง' },
  { id: 'exhausted', icon: '🥵', label: 'ล้ามาก' }
];

const LEGACY_FEELINGS = {
  great: '⚡ สดชื่น มีพลัง',
  okay: '😊 กำลังดี'
};

export const COMPLETION_STATUSES = [
  { id: 'complete', label: 'ทำครบ' },
  { id: 'partial', label: 'ทำบางส่วน' }
];

export const EFFORT_LEVELS = [
  { id: 'easy', rpe: 5, label: '4-5 ค่อนข้างสบาย' },
  { id: 'moderate', rpe: 6, label: '6 เริ่มเหนื่อยแต่ยังควบคุม' },
  { id: 'hard', rpe: 7, label: '7 หนักพอสมควร' },
  { id: 'very_hard', rpe: 9, label: '8-10 หนักมาก/ใกล้หมดแรง' }
];

export const WORKOUT_SYMPTOMS = [
  { id: 'normal', label: 'ปกติ' },
  { id: 'neck_shoulder_tight', label: 'คอหรือบ่าตึง' },
  { id: 'limb_fatigue', label: 'แขนหรือขาล้ามาก' },
  { id: 'pain_abnormal', label: 'ปวดหรือมีอาการผิดปกติ' }
];

export const NEXT_DAY_RECOVERIES = [
  { id: 'good', label: 'ฟื้นตัวดี' },
  { id: 'sore_mild', label: 'ยังล้าเล็กน้อย' },
  { id: 'sore_multi', label: 'ล้าหรือปวดหลายวัน' }
];

export const SORENESS_LEVELS = [
  { id: 'none', label: 'ไม่ปวดตึง' },
  { id: 'mild', label: 'ตึงเล็กน้อย' },
  { id: 'moderate', label: 'ปานกลาง' },
  { id: 'severe', label: 'ตึงมาก' }
];

export const SORENESS_AREAS = [
  { id: 'neck', label: 'คอ' },
  { id: 'shoulder', label: 'ไหล่/บ่า' },
  { id: 'chest', label: 'อก' },
  { id: 'back', label: 'หลัง' },
  { id: 'arms', label: 'แขน' },
  { id: 'core', label: 'แกนกลาง/ท้อง' },
  { id: 'glutes', label: 'สะโพก/ก้น' },
  { id: 'quads', label: 'หน้าขา' },
  { id: 'hamstrings', label: 'หลังขา' },
  { id: 'calves', label: 'น่อง' },
  { id: 'other', label: 'อื่น ๆ' }
];

export function formatFeelingLabel(id) {
  const key = String(id || '').trim();
  if (!key) return '';
  const feeling = WORKOUT_FEELINGS.find(item => item.id === key);
  if (feeling) return `${feeling.icon} ${feeling.label}`;
  return LEGACY_FEELINGS[key] || '';
}

export function formatCompletionStatusLabel(id) {
  const key = String(id || '').trim();
  return COMPLETION_STATUSES.find(item => item.id === key)?.label || '';
}

export function formatEffortLabel(id) {
  const key = String(id || '').trim();
  return EFFORT_LEVELS.find(item => item.id === key)?.label || '';
}

export function effortLevelToSessionRpe(id) {
  const key = String(id || '').trim();
  return EFFORT_LEVELS.find(item => item.id === key)?.rpe ?? null;
}

export function formatWorkoutSymptomLabel(id) {
  const key = String(id || '').trim();
  return WORKOUT_SYMPTOMS.find(item => item.id === key)?.label || '';
}

export function formatRecoveryLabel(id) {
  const key = String(id || '').trim();
  return NEXT_DAY_RECOVERIES.find(item => item.id === key)?.label || '';
}

export function formatSorenessLevelLabel(id) {
  const key = String(id || '').trim();
  return SORENESS_LEVELS.find(item => item.id === key)?.label || '';
}

export function formatSorenessAreaLabel(id) {
  const key = String(id || '').trim();
  return SORENESS_AREAS.find(item => item.id === key)?.label || '';
}

const AREA_KEYWORDS = {
  neck: /คอ|บ่า|neck|shrug|trap/i,
  shoulder: /ไหล่|บ่า|shoulder|delt|overhead|press|lateral\s*raise/i,
  chest: /อก|chest|pec|push[\s-]*up|bench|fly/i,
  back: /หลัง|สะบัก|back|lat|row|pull[\s-]*up|pulldown|cat[\s-]*cow/i,
  arms: /แขน|ไบเซป|ไตรเซป|arm|bicep|tricep|curl|dip|kickback/i,
  core: /ท้อง|แกนกลาง|เอว|core|ab|plank|dead\s*bug|bird[\s-]*dog|pilates|crunch/i,
  glutes: /ก้น|สะโพก|glute|hip|bridge|thrust|lunge|squat/i,
  quads: /หน้าขา|ต้นขา|เข่า|quad|squat|lunge|step[\s-]*up|wall\s*sit|leg\s*extension/i,
  hamstrings: /หลังขา|แฮมสตริง|hamstring|rdl|deadlift|hinge|leg\s*curl/i,
  calves: /น่อง|ข้อเท้า|calf|calves|ankle|walk|เดิน|run|วิ่ง|jump/i
};

const TYPE_AREAS = {
  upper: ['shoulder', 'chest', 'back', 'arms'],
  lower: ['glutes', 'quads', 'hamstrings', 'calves'],
  full: ['shoulder', 'chest', 'back', 'arms', 'core', 'glutes', 'quads', 'hamstrings', 'calves'],
  pilates: ['core', 'glutes', 'back'],
  walk: ['calves', 'hamstrings', 'glutes'],
  cardio: ['calves', 'quads', 'hamstrings'],
  stretch: ['back', 'hamstrings', 'shoulder', 'glutes']
};

export function inferTrainedMuscleAreas(workout = {}) {
  const found = new Set();
  const textParts = [
    workout.title || '',
    workout.muscleGroup || '',
    ...Object.values(workout.sections || {}).flat().map(r => r?.name || '')
  ];
  const combined = textParts.join(' ');
  for (const [areaId, re] of Object.entries(AREA_KEYWORDS)) {
    if (re.test(combined)) found.add(areaId);
  }
  if (!found.size && workout.type && TYPE_AREAS[workout.type]) {
    TYPE_AREAS[workout.type].forEach(a => found.add(a));
  }
  return [...found];
}

export function analyzeSorenessCorrelation(workout = {}, sorenessAreas = [], { unrelated = false } = {}) {
  const areas = Array.isArray(sorenessAreas)
    ? sorenessAreas.filter(id => SORENESS_AREAS.some(a => a.id === id))
    : [];
  if (!areas.length) {
    return { matchedAreas: [], unmatchedAreas: [], isPossibleMatch: false, message: '' };
  }
  if (unrelated) {
    return {
      matchedAreas: [],
      unmatchedAreas: areas,
      isPossibleMatch: false,
      message: 'บันทึกไว้ว่าไม่เกี่ยวข้องกับการฝึก หรือมีสาเหตุอื่น'
    };
  }
  const trained = new Set(inferTrainedMuscleAreas(workout));
  const matchedAreas = areas.filter(a => trained.has(a));
  const unmatchedAreas = areas.filter(a => !trained.has(a));
  if (matchedAreas.length) {
    const matchedNames = matchedAreas.map(formatSorenessAreaLabel).join(', ');
    return {
      matchedAreas,
      unmatchedAreas,
      isPossibleMatch: true,
      message: `บริเวณที่ตึง (${matchedNames}) อาจเกี่ยวข้องกับกลุ่มกล้ามเนื้อที่ฝึกในเซสชันนี้ (เป็นการเชื่อมโยงเบื้องต้น ไม่ใช่การวินิจฉัยการบาดเจ็บ)`
    };
  }
  return {
    matchedAreas,
    unmatchedAreas,
    isPossibleMatch: false,
    message: 'บริเวณที่ตึงยังไม่ตรงกับกลุ่มกล้ามเนื้อหลักที่บันทึกไว้ อาจมาจากกิจกรรมอื่นในชีวิตประจำวัน'
  };
}

export function suggestWorkoutMetadata(exercises = [], { dayContext = '', libraryItems = [] } = {}) {
  const names = (exercises || [])
    .map(r => (typeof r === 'string' ? r : r?.name || '').trim())
    .filter(Boolean);
  const libGroups = [];
  if (Array.isArray(libraryItems) && names.length) {
    const normSet = new Set(names.map(n => n.toLowerCase()));
    for (const item of libraryItems) {
      if (!item) continue;
      const itemNames = Object.values(item.sections || {}).flat().map(r => String(r?.name || '').trim().toLowerCase());
      if (itemNames.some(n => normSet.has(n)) && item.muscleGroup) {
        libGroups.push(String(item.muscleGroup).trim());
      }
    }
  }
  if (!names.length && !dayContext.trim()) {
    return { suggestedType: '', suggestedMuscleGroup: '', confidence: 'low', reason: 'ข้อมูลยังไม่พอ — กรุณาเพิ่มท่าหรือเลือกประเภทเอง' };
  }

  const hits = {
    upper: 0,
    lower: 0,
    stretch: 0,
    cardio: 0,
    walk: 0,
    pilates: 0
  };
  for (const n of names) {
    const s = n.toLowerCase();
    if (/squat|lunge|rdl|deadlift|glute|bridge|calf|leg\s|ขา|สะโพก|ก้น|น่อง/.test(s)) hits.lower++;
    if (/push[\s-]*up|row|press|curl|raise|fly|pull|chest|back|shoulder|bicep|tricep|อก|หลัง|ไหล่|แขน/.test(s)) hits.upper++;
    if (/stretch|yoga|mobility|pose|ยืด|โยคะ/.test(s)) hits.stretch++;
    if (/run|jog|hiit|bike|cycle|jump|burpee|cardio|วิ่ง|ปั่น|กระโดด/.test(s)) hits.cardio++;
    if (/walk|march|เดิน/.test(s)) hits.walk++;
    if (/pilates|dead\s*bug|bird[\s-]*dog|plank|pelvic|พิลาทิส|แกนกลาง/.test(s)) hits.pilates++;
  }
  if (/upper\s*body|ช่วงบน/.test(dayContext.toLowerCase())) hits.upper += 2;
  if (/lower\s*body|ช่วงล่าง/.test(dayContext.toLowerCase())) hits.lower += 2;
  if (/full\s*body|ทั้งตัว/.test(dayContext.toLowerCase())) { hits.upper += 1; hits.lower += 1; }
  if (/cardio|คาร์ดิโอ|วิ่ง/.test(dayContext.toLowerCase())) hits.cardio += 2;
  if (/stretch|mobility|ยืด/.test(dayContext.toLowerCase())) hits.stretch += 2;
  if (/walk|เดิน/.test(dayContext.toLowerCase())) hits.walk += 2;
  if (/pilates|พิลาทิส/.test(dayContext.toLowerCase())) hits.pilates += 2;

  const totalHits = Object.values(hits).reduce((a, b) => a + b, 0);
  if (totalHits === 0) {
    return {
      suggestedType: '',
      suggestedMuscleGroup: libGroups[0] || '',
      confidence: 'low',
      reason: 'ยังไม่พบคำสำคัญที่ชัดเจน — แนะนำเลือกประเภทด้วยตัวเอง'
    };
  }

  let suggestedType = 'other';
  if (hits.upper > 0 && hits.lower > 0 && Math.min(hits.upper, hits.lower) >= Math.max(hits.upper, hits.lower) * 0.5) {
    suggestedType = 'full';
  } else {
    suggestedType = Object.entries(hits).sort((a, b) => b[1] - a[1])[0][0];
  }

  const areaCounts = {};
  for (const areaId of inferTrainedMuscleAreas({ title: dayContext, muscleGroup: libGroups[0] || '', type: suggestedType, sections: { main: names.map(name => ({ name })) } })) {
    areaCounts[areaId] = (areaCounts[areaId] || 0) + 1;
  }
  const topAreas = Object.keys(areaCounts).slice(0, 3).map(formatSorenessAreaLabel);
  const suggestedMuscleGroup = libGroups[0] || topAreas.join(', ');
  const confidence = names.length >= 3 && totalHits >= 3 ? 'high' : totalHits >= 2 ? 'medium' : 'low';
  const reason = confidence === 'low'
    ? 'ข้อมูลยังน้อย แนะนำตรวจสอบก่อนใช้'
    : `ประเมินจาก ${names.length} ท่า${libGroups[0] ? ' และคลังท่าเดิม' : ''}`;

  return { suggestedType, suggestedMuscleGroup, confidence, reason };
}

export function formatWorkoutEvaluationParts(workout = {}) {
  const completion = formatCompletionStatusLabel(workout.completionStatus);
  const effort = formatEffortLabel(workout.effortLevel);
  const symptom = formatWorkoutSymptomLabel(workout.postSymptom);
  const recovery = formatRecoveryLabel(workout.nextDayRecovery);
  const soreness = formatSorenessLevelLabel(workout.sorenessLevel);
  const legacyFeeling = formatFeelingLabel(workout.feeling);
  const parts = [];
  if (completion) parts.push(completion);
  if (effort) parts.push(`ความเหนื่อย: ${effort}`);
  else if (workout.sessionRpe != null) parts.push(`RPE ${workout.sessionRpe}/10`);
  if (legacyFeeling) parts.push(legacyFeeling);
  if (symptom) parts.push(`อาการ: ${symptom}`);
  if (recovery) parts.push(`ฟื้นตัววันถัดไป: ${recovery}`);
  if (workout.nextDayRecoveryScore != null) parts.push(`คะแนนฟื้นตัว ${workout.nextDayRecoveryScore}/10`);
  if (soreness && workout.sorenessLevel !== 'none') parts.push(`ความตึง: ${soreness}`);
  return parts;
}

export function formatIntensityLabel(id) {
  const hit = INTENSITY.find(([key]) => key === id);
  return hit ? hit[1] : '';
}

export function isMainWorkoutSection(section) {
  const normalized = VALID_SECTIONS.has(section) ? section : 'main';
  return normalized === 'main';
}

export function countMainCompletedSets(workout) {
  if (!workout || typeof workout !== 'object') return 0;
  if (Array.isArray(workout.performedSets) && workout.performedSets.length > 0) {
    return workout.performedSets.filter(s => s && s.completed !== false && isMainWorkoutSection(s.section)).length;
  }
  const explicitMain = Number(workout.mainCompletedSetCount);
  if (Number.isFinite(explicitMain) && explicitMain > 0) return Math.round(explicitMain);
  if (!Array.isArray(workout.performedSets)) {
    const legacyCount = Number(workout.completedSetCount);
    if (Number.isFinite(legacyCount) && legacyCount > 0) return Math.round(legacyCount);
  }
  return 0;
}

export function computeWorkoutTotalMinutes(workout) {
  if (!workout || typeof workout !== 'object') return 0;
  const dur = Number(workout.durationMin);
  if (Number.isFinite(dur) && dur > 0) return Math.round(dur);

  let derivedMin = 0;
  if (Array.isArray(workout.performedSets) && workout.performedSets.length > 0) {
    for (const s of workout.performedSets) {
      if (!s || s.completed === false) continue;
      const reps = Number(s.reps);
      if (!Number.isFinite(reps) || reps <= 0) continue;
      if (s.repUnit === 'min') derivedMin += reps;
      else if (s.repUnit === 'sec') derivedMin += reps / 60;
    }
  } else if (workout.sections && typeof workout.sections === 'object') {
    for (const [sec] of SECTIONS) {
      for (const r of (workout.sections[sec] || [])) {
        if (!r) continue;
        const sets = Math.max(1, Number(r.sets) || 1);
        const reps = Number(r.reps);
        if (!Number.isFinite(reps) || reps <= 0) continue;
        if (r.repUnit === 'min') derivedMin += sets * reps;
        else if (r.repUnit === 'sec') derivedMin += (sets * reps) / 60;
      }
    }
  }

  if (derivedMin <= 0) return 0;
  return derivedMin >= 1 ? Math.round(derivedMin) : Math.round(derivedMin * 10) / 10;
}

export function buildWorkoutNotesText(workout) {
  const refl = String(workout?.reflectionNote || '').trim();
  const note = String(workout?.note || '').trim();
  if (!refl) return note;
  if (!note) return refl;
  if (note.includes(refl)) return note;
  return `${refl} · ${note}`;
}

export function summarizeSessionNextStep(exerciseFeedback = []) {
  if (!Array.isArray(exerciseFeedback) || !exerciseFeedback.length) return '';
  const increases = exerciseFeedback.filter(item => item.nextAction === 'increase').length;
  const deloads = exerciseFeedback.filter(item => item.nextAction === 'deload').length;
  if (deloads > 0 && deloads >= increases) return `แนะนำพักฟื้น/ลดโหลดใน ${deloads} ท่า`;
  if (increases > 0) return `พร้อมเพิ่มความท้าทายใน ${increases} ท่า`;
  return 'รักษาระดับปัจจุบันในรอบถัดไป';
}

export function summarizeWorkoutCollection(workouts = []) {
  const done = (workouts || []).filter(w => w && w.status !== 'planned');
  const byType = {};
  const byIntensity = { light: 0, moderate: 0, vigorous: 0 };
  const byFeeling = {};
  const byCompletion = {};
  const byEffort = {};
  const bySymptom = {};
  const byRecovery = {};
  const rpeValues = [];
  let totalMinutes = 0;
  let totalKcal = 0;
  let totalMainSets = 0;

  for (const w of done) {
    if (w.type) byType[w.type] = (byType[w.type] || 0) + 1;
    if (w.intensity && Object.hasOwn(byIntensity, w.intensity)) {
      byIntensity[w.intensity] += 1;
    }
    const feelingLabel = formatFeelingLabel(w.feeling);
    if (feelingLabel) byFeeling[feelingLabel] = (byFeeling[feelingLabel] || 0) + 1;
    const compLabel = formatCompletionStatusLabel(w.completionStatus);
    if (compLabel) byCompletion[compLabel] = (byCompletion[compLabel] || 0) + 1;
    const effLabel = formatEffortLabel(w.effortLevel);
    if (effLabel) byEffort[effLabel] = (byEffort[effLabel] || 0) + 1;
    const symLabel = formatWorkoutSymptomLabel(w.postSymptom);
    if (symLabel) bySymptom[symLabel] = (bySymptom[symLabel] || 0) + 1;
    const recLabel = formatRecoveryLabel(w.nextDayRecovery);
    if (recLabel) byRecovery[recLabel] = (byRecovery[recLabel] || 0) + 1;

    const rawRpe = w.sessionRpe != null ? Number(w.sessionRpe) : effortLevelToSessionRpe(w.effortLevel);
    if (Number.isFinite(rawRpe) && rawRpe >= 1 && rawRpe <= 10) rpeValues.push(rawRpe);
    totalMinutes += computeWorkoutTotalMinutes(w);
    totalKcal += Number(w.estKcal ?? w.caloriesBurn) || 0;
    totalMainSets += countMainCompletedSets(w);
  }

  const avgSessionRpe = rpeValues.length
    ? Math.round((rpeValues.reduce((a, b) => a + b, 0) / rpeValues.length) * 10) / 10
    : null;

  return {
    count: done.length,
    totalMinutes: Math.round(totalMinutes * 10) / 10,
    totalKcal: Math.round(totalKcal),
    totalMainSets,
    byType,
    byIntensity,
    byFeeling,
    byCompletion,
    byEffort,
    bySymptom,
    byRecovery,
    rpeValues,
    avgSessionRpe
  };
}

export function formatIntensityBreakdown(byIntensity = {}) {
  return INTENSITY
    .map(([key, label]) => (byIntensity[key] ? `${label} ${byIntensity[key]}` : ''))
    .filter(Boolean)
    .join(' · ');
}

function addIsoDays(isoDate, delta) {
  const [y, m, d] = String(isoDate || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  const dt = new Date(y, m - 1, d + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function buildWeeklyWorkoutSummary(workouts = [], weekStartDate = '') {
  const start = /^\d{4}-\d{2}-\d{2}$/.test(weekStartDate) ? weekStartDate : '';
  const end = start ? addIsoDays(start, 6) : '';
  const inRange = (workouts || []).filter(w => {
    if (!w || w.status === 'planned') return false;
    if (!start) return true;
    return w.date >= start && w.date <= end;
  });

  const trainingDaySet = new Set();
  const byType = {};
  const muscleGroupSet = new Set();
  let exerciseCount = 0;
  let setCount = 0;
  let repCount = 0;
  let hasAnyRecordedReps = false;
  let totalMinutesSum = 0;
  let recordedDurationCount = 0;
  const recoveryEntries = [];

  for (const w of inRange) {
    if (w.date) trainingDaySet.add(w.date);
    const typeKey = (w.type && Object.hasOwn(TYPES, w.type)) ? w.type : 'uncategorized';
    byType[typeKey] = (byType[typeKey] || 0) + 1;
    if (String(w.muscleGroup || '').trim()) {
      String(w.muscleGroup).split(/[,/·]+/).map(s => s.trim()).filter(Boolean).forEach(g => muscleGroupSet.add(g));
    } else {
      inferTrainedMuscleAreas(w).slice(0, 2).forEach(a => muscleGroupSet.add(formatSorenessAreaLabel(a)));
    }

    const durRaw = w.durationMin != null && w.durationMin !== '' ? Number(w.durationMin) : null;
    if (durRaw !== null && Number.isFinite(durRaw) && durRaw >= 0) {
      totalMinutesSum += durRaw;
      recordedDurationCount += 1;
    }

    const secRows = Object.values(w.sections || {}).flat().filter(r => r && String(r.name || '').trim());
    exerciseCount += secRows.length;

    if (Array.isArray(w.performedSets) && w.performedSets.length > 0) {
      const doneSets = w.performedSets.filter(s => s && s.completed !== false);
      setCount += doneSets.length;
      for (const s of doneSets) {
        if ((!s.repUnit || s.repUnit === 'reps') && Number.isFinite(Number(s.reps)) && Number(s.reps) >= 0) {
          repCount += Math.round(Number(s.reps));
          hasAnyRecordedReps = true;
        }
      }
    } else if (secRows.length > 0) {
      for (const r of secRows) {
        const s = Math.max(1, Number(r.sets) || 1);
        setCount += s;
        if ((!r.repUnit || r.repUnit === 'reps') && r.reps != null && Number.isFinite(Number(r.reps))) {
          repCount += Math.round(s * Number(r.reps));
          hasAnyRecordedReps = true;
        }
      }
    } else if (Number.isFinite(Number(w.completedSetCount)) && Number(w.completedSetCount) > 0) {
      setCount += Math.round(Number(w.completedSetCount));
    }

    if (w.nextDayRecovery || w.nextDayRecoveryScore != null || w.sorenessLevel || (Array.isArray(w.sorenessAreas) && w.sorenessAreas.length) || w.recoveryNote) {
      recoveryEntries.push({
        workoutId: w.id || '',
        date: w.nextDayRecoveryDate || (w.date ? addIsoDays(w.date, 1) : ''),
        workoutDate: w.date || '',
        title: w.title || formatWorkoutTypeLabel(w.type, w.typeLabel),
        nextDayRecovery: w.nextDayRecovery || '',
        nextDayRecoveryScore: w.nextDayRecoveryScore ?? null,
        sorenessLevel: w.sorenessLevel || '',
        sorenessAreas: Array.isArray(w.sorenessAreas) ? w.sorenessAreas : [],
        recoveryNote: String(w.recoveryNote || '').trim(),
        recoveryUnrelated: Boolean(w.recoveryUnrelated),
        recoveryCauseNote: String(w.recoveryCauseNote || '').trim()
      });
    }
  }

  return {
    weekStart: start,
    weekEnd: end,
    trainingDays: trainingDaySet.size,
    sessionCount: inRange.length,
    byType,
    muscleGroups: [...muscleGroupSet],
    exerciseCount,
    setCount,
    repCount: hasAnyRecordedReps ? repCount : null,
    totalMinutes: recordedDurationCount > 0 ? Math.round(totalMinutesSum) : null,
    recordedDurationCount,
    recoveryEntries: recoveryEntries.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
  };
}

export function formatWeeklyWorkoutSummaryText(summary = {}) {
  const header = summary.weekStart && summary.weekEnd
    ? `สรุปการออกกำลังกาย (${summary.weekStart} ถึง ${summary.weekEnd})`
    : 'สรุปการออกกำลังกายรายสัปดาห์';
  if (!summary.sessionCount) {
    return `${header}\n- ยังไม่มีบันทึกการออกกำลังกายที่ทำแล้วในสัปดาห์นี้`;
  }
  const typeText = Object.entries(summary.byType || {})
    .map(([k, n]) => `${k === 'uncategorized' ? 'ยังไม่ระบุประเภท' : formatWorkoutTypeLabel(k)} ${n}`)
    .join(', ');
  const lines = [
    header,
    `- วันที่ฝึก: ${summary.trainingDays} วัน (${summary.sessionCount} ครั้ง)`,
    `- ประเภท: ${typeText || 'ยังไม่ระบุ'}`,
    `- กลุ่มกล้ามเนื้อ: ${summary.muscleGroups?.length ? summary.muscleGroups.join(', ') : 'ยังไม่ระบุ'}`,
    `- ท่า / เซต / ครั้ง: ${summary.exerciseCount} ท่า · ${summary.setCount} เซต · ${summary.repCount != null ? `${summary.repCount} ครั้ง` : 'ยังไม่ระบุครั้ง'}`,
    `- เวลารวม: ${summary.totalMinutes != null ? `${summary.totalMinutes} นาที (บันทึก ${summary.recordedDurationCount}/${summary.sessionCount} ครั้ง)` : 'ยังไม่ระบุเวลา'}`
  ];
  if (summary.recoveryEntries?.length) {
    lines.push('- การฟื้นตัว / ความตึง:');
    for (const r of summary.recoveryEntries) {
      const parts = [
        r.date ? `[${r.date}]` : '',
        r.title,
        formatRecoveryLabel(r.nextDayRecovery),
        r.nextDayRecoveryScore != null ? `${r.nextDayRecoveryScore}/10` : '',
        r.sorenessLevel ? `ความตึง: ${formatSorenessLevelLabel(r.sorenessLevel)}` : '',
        r.sorenessAreas?.length ? `(${r.sorenessAreas.map(formatSorenessAreaLabel).join(', ')})` : '',
        r.recoveryUnrelated ? `ไม่เกี่ยวกับการฝึก${r.recoveryCauseNote ? `: ${r.recoveryCauseNote}` : ''}` : '',
        r.recoveryNote ? `- ${r.recoveryNote}` : ''
      ].filter(Boolean);
      lines.push(`  • ${parts.join(' ')}`);
    }
  }
  return lines.join('\n');
}

export function buildWorkoutCsvRows(workouts = []) {
  const header = [
    'วันที่', 'ชื่อโปรแกรม', 'ประเภท', 'กลุ่มกล้ามเนื้อ', 'นาทีรวม', 'ระดับความหนัก',
    'เผาผลาญ(kcal)', 'ทำจริงท่าหลัก(เซต)', 'ความรู้สึกหลังฝึก', 'ความเหนื่อยรวม(Session RPE)',
    'โน้ตเซสชัน', 'ช่วง', 'ท่า', 'น้ำหนัก(kg)', 'ต่อข้าง', 'เซต', 'จำนวน', 'หน่วย',
    'โน้ตท่า', 'RPE ท่า', 'เหลืออีก(RIR)', 'คำแนะนำรอบถัดไป',
    'สถานะการฝึก', 'ความเหนื่อย', 'อาการระหว่าง/หลังฝึก', 'การฟื้นตัววันถัดไป', 'วันที่บันทึกฟื้นตัว',
    'คะแนนฟื้นตัว(1-10)', 'ระดับความตึงกล้ามเนื้อ', 'บริเวณที่ตึง', 'หมายเหตุการฟื้นตัว', 'ไม่เกี่ยวกับการฝึก'
  ];

  const sorted = (workouts || [])
    .filter(w => w && w.status !== 'planned')
    .slice()
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));

  const rows = [header];
  for (const w of sorted) {
    const totalMin = computeWorkoutTotalMinutes(w);
    const intensityText = formatIntensityLabel(w.intensity);
    const estKcal = w.estKcal ?? w.caloriesBurn ?? '';
    const mainSets = countMainCompletedSets(w);
    const feelingText = formatFeelingLabel(w.feeling);
    const sessionRpeText = w.sessionRpe != null ? w.sessionRpe : (effortLevelToSessionRpe(w.effortLevel) ?? '');
    const sessionNote = buildWorkoutNotesText(w);
    const fbList = Array.isArray(w.exerciseFeedback) ? w.exerciseFeedback : [];
    const evalCols = [
      formatCompletionStatusLabel(w.completionStatus),
      formatEffortLabel(w.effortLevel),
      formatWorkoutSymptomLabel(w.postSymptom),
      formatRecoveryLabel(w.nextDayRecovery),
      w.nextDayRecoveryDate || '',
      w.nextDayRecoveryScore ?? '',
      formatSorenessLevelLabel(w.sorenessLevel),
      Array.isArray(w.sorenessAreas) ? w.sorenessAreas.map(formatSorenessAreaLabel).filter(Boolean).join(', ') : '',
      w.recoveryNote || '',
      w.recoveryUnrelated ? (w.recoveryCauseNote || 'ใช่') : ''
    ];

    const sessionCols = [
      w.date || '',
      w.title || '',
      TYPES[w.type] || w.typeLabel || w.type || '',
      w.muscleGroup || '',
      totalMin || '',
      intensityText,
      estKcal,
      mainSets || '',
      feelingText,
      sessionRpeText,
      sessionNote
    ];

    let emittedExercise = false;
    for (const [secKey, secTitle] of SECTIONS) {
      const list = Array.isArray(w.sections?.[secKey]) ? w.sections[secKey] : [];
      for (const r of list) {
        if (!r?.name) continue;
        emittedExercise = true;
        const normName = String(r.name || '').trim().toLowerCase();
        const fb = secKey === 'main'
          ? fbList.find(item => String(item?.name || '').trim().toLowerCase() === normName && (!item.section || item.section === 'main'))
          : null;
        rows.push([
          ...sessionCols,
          secTitle.split(' ')[0],
          r.name,
          r.weightKg ?? '',
          r.perSide ? 'ใช่' : '',
          r.sets ?? '',
          r.reps ?? '',
          repLabel(r.repUnit),
          r.note || '',
          fb?.rpe ?? '',
          fb?.rir ?? '',
          fb?.nextLabel || '',
          ...evalCols
        ]);
      }
    }

    if (!emittedExercise) {
      rows.push([...sessionCols, '', '', '', '', '', '', '', '', '', '', '', ...evalCols]);
    }
  }

  return rows;
}
