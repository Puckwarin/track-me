import { isValidCalendarDate, localDateStr } from './util.js';

// ตรวจและคัดกรองข้อมูลก่อนเขียนลง Firestore (ใช้ตอนกู้คืน/ย้ายข้อมูล) — เก็บเฉพาะฟิลด์ที่รู้จัก
const str = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = v => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 100000 ? v : null);
const posNum = (v, max = 100000) => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= max ? v : null);
const numInRange = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const labNum = v => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 10000000 ? v : null);
const moneyNum = v => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 100000000 ? Math.round(v * 100) / 100 : null);
const int = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);
const ts = v => { const d = new Date(v); return Number.isNaN(d.getTime()) ? new Date() : d; };
const validCalendarDate = isValidCalendarDate;
const isTimeStr = v => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const sanitizeReminderRule = r => ({
  kind: ['once', 'interval', 'monthly', 'yearly', 'nth_weekday', 'last_weekday', 'same_as', 'weekly_except_linked'].includes(r.kind) ? r.kind : 'once',
  ...(Number.isInteger(r.weekday) && r.weekday >= 0 && r.weekday <= 6 && { weekday: r.weekday }),
  ...(Number.isInteger(r.nth) && r.nth >= 1 && r.nth <= 5 && { nth: r.nth }),
  ...(Number.isInteger(r.intervalDays) && r.intervalDays > 0 && { intervalDays: r.intervalDays }),
  ...(Number.isInteger(r.repeatMonths) && r.repeatMonths > 0 && { repeatMonths: r.repeatMonths }),
  ...(Number.isInteger(r.dayOfMonth) && r.dayOfMonth >= 1 && r.dayOfMonth <= 31 && { dayOfMonth: r.dayOfMonth }),
  ...(str(r.linkedId, 80) && { linkedId: str(r.linkedId, 80) }),
  ...(str(r.linkedCol, 40) && { linkedCol: str(r.linkedCol, 40) }),
  ...(str(r.linkedQuery, 120) && { linkedQuery: str(r.linkedQuery, 120) }),
  ...(str(r.summary, 160) && { summary: str(r.summary, 160) })
});

function stableRoutineId(title, index) {
  let hash = 2166136261;
  for (const char of title) {
    hash ^= char.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return `r${index.toString(36)}_${(hash >>> 0).toString(36)}`;
}

export const SANITIZERS = {
  food_records: o => validCalendarDate(o.date) && str(o.name) ? {
    date: o.date, meal: str(o.meal || o.meal_type, 40),
    ...(str(o.meal_type, 40) && { meal_type: str(o.meal_type, 40) }),
    mealId: typeof o.mealId === 'string' && /^[\w-]{1,40}$/.test(o.mealId) ? o.mealId : null, name: str(o.name),
    calories: num(o.calories) ?? 0, protein: num(o.protein) ?? 0, carbs: num(o.carbs) ?? 0, fat: num(o.fat) ?? 0,
    ...(num(o.sugar) !== null && { sugar: num(o.sugar) }), ...(num(o.sodium) !== null && { sodium: num(o.sodium) }),
    ...(num(o.quantity) !== null && { quantity: num(o.quantity) }),
    ...(typeof o.portionUnit === 'string' && { portionUnit: str(o.portionUnit, 24) }),
    ...(num(o.gramsPerUnit) !== null && { gramsPerUnit: num(o.gramsPerUnit) }),
    ...(o.unitNutrition && typeof o.unitNutrition === 'object' && { unitNutrition: Object.fromEntries(['calories','protein','carbs','fat','sugar','sodium'].filter(k => num(o.unitNutrition[k]) !== null).map(k => [k,num(o.unitNutrition[k])])) }),
    ...(num(o.weighedGrams) !== null && { weighedGrams: num(o.weighedGrams) }),
    ...(num(o.edibleFraction) !== null && o.edibleFraction <= 1 && { edibleFraction: o.edibleFraction }),
    ...(num(o.edibleGrams) !== null && { edibleGrams: num(o.edibleGrams) }),
    ...(num(o.edibleUnitGrams) !== null && { edibleUnitGrams: num(o.edibleUnitGrams) }),
    ...(o.edibleFractionSource && { edibleFractionSource: str(o.edibleFractionSource, 300) }),
    ...(str(o.customFoodId, 80) && { customFoodId: str(o.customFoodId, 80) }),
    ...(validCalendarDate(o.copiedFrom) && { copiedFrom: o.copiedFrom }),
    createdAt: ts(o.createdAt || o.timestamp),
    ...(o.updatedAt && { updatedAt: ts(o.updatedAt) })
  } : null,
  period_records: o => validCalendarDate(o.start) && (o.end == null || o.end === '' || validCalendarDate(o.end)) && (!o.end || o.end >= o.start) ? {
    start: o.start, end: o.end || null, flow: str(o.flow, 20), note: str(o.note), createdAt: ts(o.createdAt || o.timestamp),
    ...(o.updatedAt && { updatedAt: ts(o.updatedAt) })
  } : null,
  body_records: o => validCalendarDate(o.date) && ['weight', 'bust', 'waist', 'hip', 'arm', 'thigh', 'sleepHours', 'sleepMinutes', 'steps'].some(k => num(o[k]) !== null || (k === 'steps' && int(o[k], 0, 500000) !== null)) ? {
    date: o.date,
    weight: num(o.weight), bust: num(o.bust), waist: num(o.waist), hip: num(o.hip), arm: num(o.arm), thigh: num(o.thigh),
    ...(num(o.sleepHours) !== null && o.sleepHours <= 24 && { sleepHours: o.sleepHours }),
    ...(int(o.sleepMinutes, 0, 1440) !== null && { sleepMinutes: o.sleepMinutes }),
    ...(int(o.deepSleepMin, 0, 1440) !== null && { deepSleepMin: o.deepSleepMin }),
    ...(int(o.lightSleepMin, 0, 1440) !== null && { lightSleepMin: o.lightSleepMin }),
    ...(int(o.remSleepMin, 0, 1440) !== null && { remSleepMin: o.remSleepMin }),
    ...(isTimeStr(o.bedTime) && { bedTime: o.bedTime }),
    ...(isTimeStr(o.wakeTime) && { wakeTime: o.wakeTime }),
    ...(int(o.steps, 0, 500000) !== null && { steps: o.steps }),
    ...(num(o.distanceKm) !== null && o.distanceKm <= 500 && { distanceKm: o.distanceKm }),
    ...(int(o.activeKcal, 0, 30000) !== null && { activeKcal: o.activeKcal }),
    ...(['manual', 'zepp', 'zepp_csv', 'zepp_ai', 'zepp_scan'].includes(o.source) && { source: o.source }),
    note: str(o.note), createdAt: ts(o.createdAt || o.timestamp),
    ...(o.updatedAt && { updatedAt: ts(o.updatedAt) })
  } : null,
  symptom_records: o => validCalendarDate(o.date) ? {
    date: o.date,
    symptoms: Object.fromEntries(['cramps', 'backache', 'headache', 'acne', 'fatigue', 'bloating'].map(k => [k, int(o.symptoms?.[k], 0, 3) ?? 0])),
    mood: int(o.mood, 1, 5), stress: int(o.stress, 1, 5), note: str(o.note), updatedAt: ts(o.updatedAt)
  } : null,
  custom_foods: o => str(o.name) && str(o.unit, 60) && num(o.calories) !== null ? {
    name: str(o.name), brand: str(o.brand, 80), unit: str(o.unit, 60), gramsPerUnit: num(o.gramsPerUnit), defaultQuantity:num(o.defaultQuantity), category:str(o.category,80), edibleFraction: num(o.edibleFraction), edibleFractionSource: str(o.edibleFractionSource,300),
    calories: num(o.calories), protein: num(o.protein), carbs: num(o.carbs), fat: num(o.fat), sugar: num(o.sugar), sodium: num(o.sodium),
    ...(o.hiwpinto && typeof o.hiwpinto === 'object' && {
      hiwpinto: {
        shopCalories: num(o.hiwpinto.shopCalories), shopProtein: num(o.hiwpinto.shopProtein),
        shopCarbs: num(o.hiwpinto.shopCarbs), shopFat: num(o.hiwpinto.shopFat),
        sideCarbs: num(o.hiwpinto.sideCarbs), includedRice: o.hiwpinto.includedRice === true,
        riceProfile: ['white', 'brown', 'riceberry'].includes(o.hiwpinto.riceProfile) ? o.hiwpinto.riceProfile : 'white',
        riceGrams: o.hiwpinto.riceGrams === 140 ? 140 : 180,
        ...(num(o.hiwpinto.baseRiceGrams) !== null && { baseRiceGrams: num(o.hiwpinto.baseRiceGrams) }),
        ...(num(o.hiwpinto.originalRiceGrams) !== null && { originalRiceGrams: num(o.hiwpinto.originalRiceGrams) }),
        kcalWarn: str(o.hiwpinto.kcalWarn, 300)
      }
    }),
    favorite: o.favorite === true, createdAt: ts(o.createdAt),
    ...(o.updatedAt && { updatedAt: ts(o.updatedAt) })
  } : null,
  skincare_products: o => str(o.name) ? {
    name: str(o.name), openedDate: validCalendarDate(o.openedDate) ? o.openedDate : null, paoMonths: int(o.paoMonths, 1, 120), expiryDate: validCalendarDate(o.expiryDate) ? o.expiryDate : null,
    ingredients: str(o.ingredients, 3000), pros: str(o.pros, 2000), cons: str(o.cons, 2000), createdAt: ts(o.createdAt)
  } : null,
  skin_records: o => validCalendarDate(o.date) ? { date:o.date, symptoms:Object.fromEntries(['rash','itch','burning','redness','peeling','dryness'].map(k=>[k,int(o.symptoms?.[k],0,3)??0])), result:str(o.result,2000), updatedAt:ts(o.updatedAt) } : null,
  ingredient_blacklist: o => ({ ingredients:str(o.ingredients,5000), updatedAt:ts(o.updatedAt) }),
  pet_profiles: o => str(o.name) && posNum(o.weightKg, 1000) !== null ? { name:str(o.name), kind:str(o.kind,120), birthDate:validCalendarDate(o.birthDate)?o.birthDate:null, weightKg:posNum(o.weightKg, 1000), weightHistory:Array.isArray(o.weightHistory)?o.weightHistory.filter(x=>validCalendarDate(x?.date)&&posNum(x?.weightKg, 1000)!==null).slice(-365).map(x=>({date:x.date,weightKg:posNum(x.weightKg, 1000)})):[], lifeStage:['neutered','intact','inactive','puppy-young','puppy-old'].includes(o.lifeStage)?o.lifeStage:'neutered', createdAt:ts(o.createdAt), updatedAt:ts(o.updatedAt) } : null,
  pet_care_records: o => str(o.type,80) && validCalendarDate(o.date) ? {
    petId:str(o.petId,80), category:str(o.category,60)||'สัตว์เลี้ยง', type:str(o.type,80), date:o.date, nextDate:validCalendarDate(o.nextDate)?o.nextDate:null,
    ...(o.recordKind === 'symptom' && { recordKind: 'symptom' }),
    ...(o.symptoms && typeof o.symptoms === 'object' && {
      symptoms: Object.fromEntries(['appetite', 'energy', 'stool', 'vomit', 'skin', 'cough'].map(k => [k, int(o.symptoms?.[k], 0, 3) ?? 0]))
    }),
    ...(num(o.value) !== null && o.value >= 30 && o.value <= 45 && { value: o.value }),
    ...(isTimeStr(o.dueTime) && { dueTime: o.dueTime }),
    repeatMonths:int(o.repeatMonths,0,120), intervalDays:int(o.intervalDays,0,3650), remindDays:int(o.remindDays,-1,365),
    ...(str(o.rawText, 300) && { rawText: str(o.rawText, 300) }),
    ...(o.rule && typeof o.rule === 'object' && { rule: sanitizeReminderRule(o.rule) }),
    done:o.done===true, ...(validCalendarDate(o.dismissedFor)&&{dismissedFor:o.dismissedFor}),
    ...(typeof o.lastDoneAt==='string'&&o.lastDoneAt&&{lastDoneAt:str(o.lastDoneAt,40)}),
    ...(int(o.completedCount,0,10000)!==null&&{completedCount:o.completedCount}),
    ...(o.paused===true&&{paused:true}),
    note:str(o.note,2000), createdAt:ts(o.createdAt), ...(o.updatedAt&&{updatedAt:ts(o.updatedAt)})
  } : null,
  pet_food_records: o => str(o.name) && posNum(o.grams, 99999)!==null && validCalendarDate(o.date) ? { petId:str(o.petId,80), date:o.date, name:str(o.name), grams:posNum(o.grams, 99999), kcalPer100:num(o.kcalPer100), allergy:['yes','no','unknown'].includes(o.allergy)?o.allergy:'unknown', note:str(o.note,2000), createdAt:ts(o.createdAt) } : null,
  tracked_products: o => str(o.name) ? {
    name:str(o.name), category:str(o.category,100), quantity:num(o.quantity), unit:str(o.unit,80) || 'หน่วย', lowAt:num(o.lowAt),
    expiryDate:validCalendarDate(o.expiryDate)?o.expiryDate:null, openedDate:validCalendarDate(o.openedDate)?o.openedDate:null, paoMonths:int(o.paoMonths,1,120), paoExpiry:validCalendarDate(o.paoExpiry)?o.paoExpiry:null,
    remindDays:int(o.remindDays,-1,365), ...(validCalendarDate(o.dismissedFor)&&{dismissedFor:o.dismissedFor}), ...(o.lowDismissed===true&&{lowDismissed:true}),
    ingredients:str(o.ingredients,3000), pros:str(o.pros,2000), cons:str(o.cons,2000), createdAt:ts(o.createdAt), updatedAt:ts(o.updatedAt)
  } : null,
  replacement_records: o => str(o.name) && validCalendarDate(o.date) ? {
    name:str(o.name), category:str(o.category,60)||'เปลี่ยนของ', date:o.date, repeatMonths:int(o.repeatMonths,0,120), intervalDays:int(o.intervalDays,0,3650),
    nextDate:validCalendarDate(o.nextDate)?o.nextDate:null,
    ...(isTimeStr(o.dueTime) && { dueTime: o.dueTime }),
    remindDays:int(o.remindDays,-1,365),
    ...(str(o.rawText, 300) && { rawText: str(o.rawText, 300) }),
    ...(o.rule && typeof o.rule === 'object' && { rule: sanitizeReminderRule(o.rule) }),
    done:o.done===true, ...(validCalendarDate(o.dismissedFor)&&{dismissedFor:o.dismissedFor}),
    ...(typeof o.lastDoneAt==='string'&&o.lastDoneAt&&{lastDoneAt:str(o.lastDoneAt,40)}),
    ...(int(o.completedCount,0,10000)!==null&&{completedCount:o.completedCount}),
    ...(o.paused===true&&{paused:true}),
    note:str(o.note,2000), createdAt:ts(o.createdAt), ...(o.updatedAt&&{updatedAt:ts(o.updatedAt)})
  } : null,

  lab_records: o => validCalendarDate(o.date) && str(o.name,80) && labNum(o.value) !== null ? {
    date:o.date, name:str(o.name,80), value:labNum(o.value), unit:str(o.unit,20), refLow:labNum(o.refLow), refHigh:labNum(o.refHigh), note:str(o.note,200), createdAt:ts(o.createdAt)
  } : null,
  workout_records: o => validCalendarDate(o.date) && ['walk','cardio','upper','lower','full','pilates','stretch','other'].includes(o.type) ? {
    date:o.date, ...(str(o.title,100)&&{title:str(o.title,100)}), ...(str(o.muscleGroup,100)&&{muscleGroup:str(o.muscleGroup,100)}),
    type:o.type, typeLabel:str(o.typeLabel,40), status:o.status==='planned'?'planned':'done', durationMin:numInRange(o.durationMin, 0, 1440), intensity:['light','moderate','vigorous'].includes(o.intensity)?o.intensity:null, estKcal:num(o.estKcal),
    sections:Object.fromEntries(['warmup','main','cooldown'].map(k=>[k,(Array.isArray(o.sections?.[k])?o.sections[k]:[]).slice(0,40).filter(r=>r&&str(r.name,80)).map(r=>({name:str(r.name,80),imageUrl:str(r.imageUrl,1000),...(Array.isArray(r.images)&&r.images.length&&{images:[...new Set(r.images.map(u=>str(u,1000)).filter(Boolean))].slice(0,10)}),...(str(r.refTitle,200)&&{refTitle:str(r.refTitle,200)}),...(str(r.refUrl,1000)&&{refUrl:str(r.refUrl,1000)}),weightKg:num(r.weightKg),perSide:r.perSide===true,sets:int(r.sets,1,99),reps:num(r.reps),repUnit:['sec','min'].includes(r.repUnit)?r.repUnit:'reps',note:str(r.note,400)}))])),
    performedSets:Array.isArray(o.performedSets)?o.performedSets.slice(0,300).filter(x=>x&&str(x.name,80)).map(x=>({name:str(x.name,80),section:['warmup','main','cooldown'].includes(x.section)?x.section:'main',set:int(x.set,1,99),weightKg:num(x.weightKg),reps:num(x.reps),repUnit:['sec','min'].includes(x.repUnit)?x.repUnit:'reps',completed:x.completed===true})):[], completedSetCount:int(o.completedSetCount,0,300), volumeKg:num(o.volumeKg),
    ...(['energized','good','tired','exhausted'].includes(o.feeling)&&{feeling:o.feeling}),
    ...(int(o.sessionRpe,1,10)!==null&&{sessionRpe:int(o.sessionRpe,1,10)}),
    ...(['complete','partial'].includes(o.completionStatus)&&{completionStatus:o.completionStatus}),
    ...(['easy','moderate','hard','very_hard'].includes(o.effortLevel)&&{effortLevel:o.effortLevel}),
    ...(['normal','neck_shoulder_tight','limb_fatigue','pain_abnormal'].includes(o.postSymptom)&&{postSymptom:o.postSymptom}),
    ...(['good','sore_mild','sore_multi'].includes(o.nextDayRecovery)&&{nextDayRecovery:o.nextDayRecovery}),
    ...(validCalendarDate(o.nextDayRecoveryDate)&&{nextDayRecoveryDate:o.nextDayRecoveryDate}),
    ...(int(o.nextDayRecoveryScore,1,10)!==null&&{nextDayRecoveryScore:int(o.nextDayRecoveryScore,1,10)}),
    ...(['none','mild','moderate','severe'].includes(o.sorenessLevel)&&{sorenessLevel:o.sorenessLevel}),
    ...(Array.isArray(o.sorenessAreas)&&{sorenessAreas:[...new Set(o.sorenessAreas.filter(a=>['neck','shoulder','chest','back','arms','core','glutes','quads','hamstrings','calves','other'].includes(a)))].slice(0,11)}),
    ...(str(o.recoveryNote,500)&&{recoveryNote:str(o.recoveryNote,500)}),
    ...(o.recoveryUnrelated===true&&{recoveryUnrelated:true}),
    ...(str(o.recoveryCauseNote,200)&&{recoveryCauseNote:str(o.recoveryCauseNote,200)}),
    ...(str(o.reflectionNote,500)&&{reflectionNote:str(o.reflectionNote,500)}),
    ...(Array.isArray(o.exerciseFeedback)&&{exerciseFeedback:o.exerciseFeedback.slice(0,40).filter(x=>x&&str(x.name,80)).map(x=>({name:str(x.name,80),section:['warmup','main','cooldown'].includes(x.section)?x.section:'main',...(int(x.rpe,1,10)!==null&&{rpe:int(x.rpe,1,10)}),...(int(x.rir,0,10)!==null&&{rir:int(x.rir,0,10)}),...(['increase','maintain','deload'].includes(x.nextAction)&&{nextAction:x.nextAction}),...(str(x.nextLabel,120)&&{nextLabel:str(x.nextLabel,120)})}))}),
    note:str(o.note,500), createdAt:ts(o.createdAt), ...(o.updatedAt&&{updatedAt:ts(o.updatedAt)})
  } : null,
  workout_templates: o => str(o.name,60) && ['walk','cardio','upper','lower','full','pilates','stretch','other'].includes(o.type) ? {
    name:str(o.name,60), ...(str(o.muscleGroup,100)&&{muscleGroup:str(o.muscleGroup,100)}), ...(numInRange(o.durationMin, 0, 1440)!==null&&{durationMin:numInRange(o.durationMin, 0, 1440)}), type:o.type,
    sections:Object.fromEntries(['warmup','main','cooldown'].map(k=>[k,(Array.isArray(o.sections?.[k])?o.sections[k]:[]).slice(0,40).filter(r=>r&&str(r.name,80)).map(r=>({name:str(r.name,80),imageUrl:str(r.imageUrl,1000),...(Array.isArray(r.images)&&r.images.length&&{images:[...new Set(r.images.map(u=>str(u,1000)).filter(Boolean))].slice(0,10)}),...(str(r.refTitle,200)&&{refTitle:str(r.refTitle,200)}),...(str(r.refUrl,1000)&&{refUrl:str(r.refUrl,1000)}),weightKg:num(r.weightKg),perSide:r.perSide===true,sets:int(r.sets,1,99),reps:num(r.reps),repUnit:['sec','min'].includes(r.repUnit)?r.repUnit:'reps',note:str(r.note,400)}))])),
    createdAt:ts(o.createdAt), ...(o.updatedAt && { updatedAt: ts(o.updatedAt) })
  } : null,
  expense_records: o => validCalendarDate(o?.date) && moneyNum(Number(o?.amount)) !== null ? {
    type: ['income', 'transfer'].includes(o.type) ? o.type : 'expense',
    amount: moneyNum(Number(o.amount)),
    category: str(o.category, 60) || 'อื่น ๆ',
    date: o.date,
    ...(isTimeStr(o.time) && { time: o.time }),
    merchant: str(o.merchant, 120),
    note: str(o.note, 200),
    source: ['slip_ocr', 'statement', 'recurring'].includes(o.source) ? o.source : 'manual',
    createdAt: typeof o.createdAt === 'string' && o.createdAt ? str(o.createdAt, 40) : new Date(ts(o.createdAt)).toISOString()
  } : null,
  settings: o => {
    // ห้ามสำรองหรือนำเข้า settings/push (มี Push subscription endpoint & keys เฉพาะเครื่อง)
    if (o?.id === 'push' || Array.isArray(o?.subscriptions) || (typeof o?.enabled === 'boolean' && !Array.isArray(o?.routines))) {
      return null;
    }
    if (Array.isArray(o?.routines) || (o?.doneMap && typeof o.doneMap === 'object') || (o?.extras && typeof o.extras === 'object') || Array.isArray(o?.moves) || Array.isArray(o?.skips)) {
      return {
        routines: (Array.isArray(o.routines) ? o.routines : []).slice(0, 80).map((r, index) => ({ r, index })).filter(({ r }) => r && str(r.title, 80)).map(({ r, index }) => ({
          id: /^[\w-]{1,40}$/.test(r.id || '') ? r.id : stableRoutineId(str(r.title, 80), index),
          title: str(r.title, 80),
          days: (Array.isArray(r.days) ? r.days : []).filter(d => Number.isInteger(d) && d >= 0 && d <= 6),
          ...(validCalendarDate(r.weekStart) && { weekStart: r.weekStart }),
          ...(['every', 'A', 'B', 'once'].includes(r.weekPattern) && r.weekPattern !== 'every' && { weekPattern: r.weekPattern }),
          ...(r.weekPattern === 'once' && validCalendarDate(r.date) && { date: r.date }),
          ...(str(r.time, 10) && { time: str(r.time, 10) }),
          ...(str(r.icon, 16) && { icon: str(r.icon, 16) })
        })),
        ...(validCalendarDate(o.altAnchor) && { altAnchor: o.altAnchor }),
        doneMap: o.doneMap && typeof o.doneMap === 'object' ? Object.fromEntries(Object.entries(o.doneMap).filter(([d, v]) => validCalendarDate(d) && Array.isArray(v)).sort(([a], [b]) => a.localeCompare(b)).slice(-160).map(([d, v]) => [d, v.filter(x => typeof x === 'string').slice(0, 60)])) : {},
        extras: o.extras && typeof o.extras === 'object' ? Object.fromEntries(Object.entries(o.extras).filter(([d, v]) => validCalendarDate(d) && Array.isArray(v)).sort(([a], [b]) => a.localeCompare(b)).slice(-160).map(([d, v]) => [d, v.filter(x => x && str(x.title, 80)).slice(0, 30).map(x => ({ id: str(x.id, 40), title: str(x.title, 80), done: x.done === true }))])) : {},
        ...(Array.isArray(o.moves) && {
          moves: o.moves.slice(0, 160).filter(m => m && /^[\w-]{1,40}$/.test(m.routineId || '') && validCalendarDate(m.from) && validCalendarDate(m.to) && m.from !== m.to).map(m => ({
            routineId: m.routineId,
            from: m.from,
            to: m.to
          }))
        }),
        ...(Array.isArray(o.skips) && {
          skips: o.skips.slice(0, 160).filter(s => s && /^[\w-]{1,40}$/.test(s.routineId || '') && validCalendarDate(s.date)).map(s => ({
            routineId: s.routineId,
            date: s.date
          }))
        }),
        ...(Array.isArray(o.recentDone) && {
          recentDone: o.recentDone.slice(0, 40).filter(x => x && str(x.title, 80) && validCalendarDate(x.date)).map(x => ({
            ...(str(x.id, 40) && { id: str(x.id, 40) }),
            title: str(x.title, 80),
            ...(str(x.icon, 16) && { icon: str(x.icon, 16) }),
            date: x.date
          }))
        }),
        updatedAt: ts(o.updatedAt)
      };
    }
    if (o?.kind === 'expense_month' || /^exp_\d{4}-\d{2}$/.test(o?.id || '')) {
      // โครงสร้างรายจ่ายแบบเก่า (expense_month) จะถูกแตกเป็น expense_records แทนใน backup.js
      return null;
    }
    if (o?.kind === 'navigation' || o?.id === 'navigation') {
      const strArr = (arr, limit = 40) => (Array.isArray(arr) ? [...new Set(arr.filter(x => typeof x === 'string' && x.length <= 40))].slice(0, limit) : []);
      const subnavOrder = o?.subnavOrder && typeof o.subnavOrder === 'object' && !Array.isArray(o.subnavOrder)
        ? Object.fromEntries(
          Object.entries(o.subnavOrder)
            .slice(0, 12)
            .filter(([k, v]) => /^[\w-]{1,30}$/.test(k) && Array.isArray(v))
            .map(([k, v]) => [k, strArr(v, 30)])
        )
        : {};
      return {
        kind: 'navigation',
        favorites: strArr(o.favorites, 8),
        hiddenTabs: strArr(o.hiddenTabs, 40),
        hiddenModules: strArr(o.hiddenModules ?? o.hiddenTabs, 40),
        bottomNavTabs: strArr(o.bottomNavTabs, 4),
        moreMenuOrder: strArr(o.moreMenuOrder, 40),
        showChatEntry: typeof o.showChatEntry === 'boolean' ? o.showChatEntry : true,
        landingPage: typeof o.landingPage === 'string' && /^[\w-]{1,40}$/.test(o.landingPage) ? o.landingPage : 'home',
        subnavOrder,
        updatedAt: ts(o.updatedAt)
      };
    }
    if (o?.kind === 'home_widgets' || o?.id === 'home_widgets') {
      const strArr = (arr, limit = 30) => (Array.isArray(arr) ? [...new Set(arr.filter(x => typeof x === 'string' && x.length <= 40))].slice(0, limit) : []);
      return {
        kind: 'home_widgets',
        order: strArr(o.order, 30),
        hidden: strArr(o.hidden, 30),
        pinnedShortcuts: strArr(o.pinnedShortcuts, 20),
        updatedAt: ts(o.updatedAt)
      };
    }
    if (o?.kind === 'expense_budget') {
      const category = str(o.category, 60), amount = moneyNum(o.amount);
      return category && amount !== null ? { kind: 'expense_budget', category, amount, updatedAt: ts(o.updatedAt) } : null;
    }
    if (o?.kind === 'expense_budget_month') {
      const month = str(o.month, 7);
      const category = str(o.category, 60);
      const amount = moneyNum(o.amount);
      return /^\d{4}-\d{2}$/.test(month) && category && amount !== null
        ? { kind: 'expense_budget_month', month, category, amount, updatedAt: ts(o.updatedAt) }
        : null;
    }
    if (o?.kind === 'savings_goal') {
      const planId = str(o.planId, 80);
      const name = str(o.name, 80).trim();
      const amount = moneyNum(o.amount);
      if (!/^[\w-]{1,80}$/.test(planId) || !name || amount === null) return null;
      const validTypes = ['initial', 'contribution', 'withdrawal', 'correction_in', 'correction_out'];
      const items = (Array.isArray(o.items) ? o.items : [])
        .slice(-500)
        .filter(e => e && validTypes.includes(e.type) && moneyNum(Number(e.amount)) !== null && validCalendarDate(e.date))
        .map(e => ({
          id: /^[\w-]{1,60}$/.test(e.id || '') ? e.id : `ge_${Math.random().toString(36).slice(2, 10)}`,
          type: e.type,
          amount: moneyNum(Number(e.amount)),
          date: e.date,
          note: str(e.note, 200),
          createdAt: typeof e.createdAt === 'string' && e.createdAt ? str(e.createdAt, 40) : new Date(ts(e.createdAt)).toISOString()
        }));
      return {
        kind: 'savings_goal',
        planId,
        name,
        amount,
        ...(validCalendarDate(o.nextDate) && { nextDate: o.nextDate }),
        status: o.status === 'archived' ? 'archived' : 'active',
        note: str(o.note, 200),
        items,
        createdAt: typeof o.createdAt === 'string' && o.createdAt ? str(o.createdAt, 40) : new Date(ts(o.createdAt)).toISOString(),
        updatedAt: typeof o.updatedAt === 'string' && o.updatedAt ? str(o.updatedAt, 40) : new Date(ts(o.updatedAt)).toISOString()
      };
    }
    if (o?.kind === 'expense_rule') {
      const keyword = str(o.keyword, 80).trim(), category = str(o.category, 60);
      return keyword && category ? { kind: 'expense_rule', keyword, category, updatedAt: ts(o.updatedAt) } : null;
    }
    if (o?.kind === 'expense_recurring') {
      const planId = str(o.planId, 80), merchant = str(o.merchant, 120), category = str(o.category, 60);
      const amount = moneyNum(o.amount);
      return /^[\w-]{1,80}$/.test(planId) && merchant && category && amount !== null
        && ['monthly', 'yearly'].includes(o.frequency) && validCalendarDate(o.nextDate)
        && int(o.dayOfMonth, 1, 31) !== null
        ? {
          kind: 'expense_recurring', planId, merchant, category, amount,
          frequency: o.frequency, nextDate: o.nextDate, dayOfMonth: o.dayOfMonth,
          ...(validCalendarDate(o.lastConfirmedDate) && { lastConfirmedDate: o.lastConfirmedDate }),
          note: str(o.note, 200), createdAt: ts(o.createdAt), updatedAt: ts(o.updatedAt)
        }
        : null;
    }
    if ((!o?.id || o.id === 'expense_rules') && !o?.kind && Array.isArray(o?.rules)) {
      const rules = o.rules.slice(0, 200).filter(rule => rule && str(rule.keyword, 80).trim() && str(rule.category, 60))
        .map(rule => ({ keyword: str(rule.keyword, 80).trim(), category: str(rule.category, 60) }));
      return { rules, updatedAt: ts(o.updatedAt) };
    }
    if (o?.kind === 'assistant_note') {
      const name = str(o.name || o.title, 120).trim();
      const note = str(o.note, 2000).trim();
      return (name || note) ? {
        kind: 'assistant_note',
        name: name || note.slice(0, 60),
        category: str(o.category, 60) || 'ทั่วไป',
        note,
        date: validCalendarDate(o.date) ? o.date : localDateStr(),
        source: o.source === 'manual' ? 'manual' : 'assistant',
        createdAt: ts(o.createdAt),
        updatedAt: ts(o.updatedAt)
      } : null;
    }
    if (o?.kind === 'user_feedback') {
      const note = str(o.note || o.message, 2000).trim();
      if (!note) return null;
      return {
        kind: 'user_feedback',
        category: ['bug', 'feature', 'ux', 'praise', 'other'].includes(o.category) ? o.category : 'other',
        ...(int(o.value, 1, 5) !== null && { value: o.value }),
        note,
        ...(str(o.type, 80) && { type: str(o.type, 80) }),
        date: validCalendarDate(o.date) ? o.date : localDateStr(),
        status: o.status === 'noted' ? 'noted' : 'new',
        source: ['manual', 'assistant', 'ui'].includes(o.source) ? o.source : 'manual',
        createdAt: ts(o.createdAt),
        updatedAt: ts(o.updatedAt)
      };
    }
    const PROFILE_KEYS = ['sex', 'birthYear', 'heightCm', 'weightKg', 'activity', 'adjust', 'kcalOverride', 'proteinPerKg', 'fatPct', 'meals'];
    const nestedProfile = o && typeof o.profile === 'object' && o.profile !== null && !Array.isArray(o.profile) ? o.profile : null;
    const hasNestedProfileData = Boolean(
      nestedProfile && (
        PROFILE_KEYS.some(k => nestedProfile[k] !== undefined) ||
        (nestedProfile.quickDefaults && typeof nestedProfile.quickDefaults === 'object' && !Array.isArray(nestedProfile.quickDefaults))
      )
    );
    const isProfileDoc = o && typeof o === 'object'
      && (!o.kind || o.kind === 'profile')
      && (!o.id || o.id === 'profile')
      && (o.id === 'profile' || o.kind === 'profile' || hasNestedProfileData || PROFILE_KEYS.some(k => o[k] !== undefined));
    if (!isProfileDoc) return null;
    const p = unwrapProfileSetting(o) || {};
    return {
      sex: p.sex === 'male' ? 'male' : 'female',
      birthYear: int(p.birthYear, 1900, 2100),
      heightCm: posNum(p.heightCm, 300),
      weightKg: posNum(p.weightKg, 500),
      activity: ['sedentary', 'light', 'moderate', 'active', 'very'].includes(p.activity) ? p.activity : 'light',
      adjust: typeof p.adjust === 'number' && Number.isFinite(p.adjust) && Math.abs(p.adjust) <= 1500 ? Math.round(p.adjust) : 0,
      kcalOverride: posNum(p.kcalOverride, 20000),
      proteinPerKg: numInRange(p.proteinPerKg, 0.8, 3.0) !== null ? Math.round(p.proteinPerKg * 10) / 10 : null,
      fatPct: numInRange(p.fatPct, 20, 40) !== null ? Math.round(p.fatPct) : null,
      meals: (Array.isArray(p.meals) ? p.meals : []).slice(0, 12).filter(m => m && /^[\w-]{1,40}$/.test(m.id || '') && str(m.name, 30)).map(m => ({ id: m.id, name: str(m.name, 30) })),
      ...(p.quickDefaults && typeof p.quickDefaults === 'object' && !Array.isArray(p.quickDefaults) && {
        quickDefaults: {
          ...(['expense', 'income'].includes(p.quickDefaults.expenseType) && { expenseType: p.quickDefaults.expenseType }),
          ...(str(p.quickDefaults.expenseCategory, 60) && { expenseCategory: str(p.quickDefaults.expenseCategory, 60) }),
          ...(str(p.quickDefaults.incomeCategory, 60) && { incomeCategory: str(p.quickDefaults.incomeCategory, 60) }),
          ...(typeof p.quickDefaults.foodMealId === 'string' && /^[\w-]{1,40}$/.test(p.quickDefaults.foodMealId) && { foodMealId: p.quickDefaults.foodMealId }),
          ...(['walk', 'upper', 'lower', 'full', 'pilates', 'stretch', 'other'].includes(p.quickDefaults.workoutType) && { workoutType: p.quickDefaults.workoutType }),
          ...(str(p.quickDefaults.remindKind, 60) && { remindKind: str(p.quickDefaults.remindKind, 60) }),
          ...(int(p.quickDefaults.remindDays, -1, 365) !== null && { remindDays: p.quickDefaults.remindDays })
        }
      }),
      updatedAt: ts(o.updatedAt ?? nestedProfile?.updatedAt)
    };
  },
};

export function unwrapProfileSetting(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return null;
  const nestedProfile = record.profile && typeof record.profile === 'object' && !Array.isArray(record.profile)
    ? record.profile
    : null;
  if (!nestedProfile) return record;
  const flatOverrides = {};
  for (const [k, v] of Object.entries(record)) {
    if (k === 'profile' || k === 'id' || k === 'schemaVersion' || k === 'updatedAt') continue;
    if (v !== undefined) flatOverrides[k] = v;
  }
  const hasUpdatedAt = record.updatedAt !== undefined || nestedProfile.updatedAt !== undefined;
  return {
    ...nestedProfile,
    ...flatOverrides,
    ...(record.id !== undefined && { id: record.id }),
    ...(record.schemaVersion !== undefined && { schemaVersion: record.schemaVersion }),
    ...(hasUpdatedAt && { updatedAt: record.updatedAt ?? nestedProfile.updatedAt })
  };
}
export const COLLECTION_LABELS = {
  food_records: 'อาหารที่บันทึก', period_records: 'ประจำเดือน', body_records: 'น้ำหนัก/สัดส่วน',
  symptom_records: 'อาการรายวัน', custom_foods: 'คลังอาหารของฉัน', workout_records:'บันทึกการออกกำลังกาย', lab_records:'ผลตรวจ', workout_templates:'เทมเพลตออกกำลังกาย', expense_records:'รายรับ-รายจ่าย',   settings:'เป้าหมาย, Planner และการตั้งค่ารายจ่าย', skincare_products:'ผลิตภัณฑ์สกินแคร์เดิม', skin_records:'ผลและอาการผิว', ingredient_blacklist:'ส่วนผสมที่หลีกเลี่ยง', pet_profiles:'โปรไฟล์สัตว์เลี้ยง', pet_care_records:'นัดและการดูแลสัตว์เลี้ยง', pet_food_records:'อาหารสัตว์เลี้ยง', tracked_products:'ของใช้และสต๊อก', replacement_records:'ประวัติเปลี่ยนของ'
};
export const isSensitivePushSettingsDoc = (o, docId = '') =>
  docId === 'push' || o?.id === 'push' || Array.isArray(o?.subscriptions) || (typeof o?.enabled === 'boolean' && !Array.isArray(o?.routines));
export const isLegacyExpenseMonthDoc = (o, docId = '') =>
  o?.kind === 'expense_month' || /^exp_\d{4}-\d{2}$/.test(docId || o?.id || '');

// symptom_records and skin_records use the date as their document ID.
export const docIdFor = (col, o, fallback) => {
  if (['symptom_records', 'skin_records'].includes(col)) return o.date;
  if (col === 'expense_records') return /^[\w-]{1,80}$/.test(o?.id || '') ? o.id : fallback;
  if (col !== 'settings') return fallback;
  if (o?.id === 'planner' || Array.isArray(o?.routines) || o?.doneMap || Array.isArray(o?.moves) || Array.isArray(o?.skips)) return 'planner';
  if (o?.id === 'navigation' || o?.kind === 'navigation') return 'navigation';
  if (o?.id === 'home_widgets' || o?.kind === 'home_widgets') return 'home_widgets';
  const prefix = o?.kind === 'expense_budget_month' ? /^expense_budget_month_/
    : o?.kind === 'expense_budget' ? /^expense_budget_/
      : o?.kind === 'savings_goal' ? /^goal_/
        : o?.kind === 'expense_rule' ? /^expense_rule_/
          : o?.kind === 'expense_recurring' ? /^expense_recurring_/
            : o?.kind === 'assistant_note' ? /^note_/
              : o?.kind === 'user_feedback' ? /^feedback_/
                : null;
  if (prefix) return /^[\w-]{1,80}$/.test(o.id || '') && prefix.test(o.id) ? o.id : fallback;
  if (o?.id === 'expense_rules' || (!o?.id && !o?.kind && Array.isArray(o?.rules))) return 'expense_rules';
  if (o?.id === 'profile' || (!o?.id && (!o?.kind || o?.kind === 'profile'))) return 'profile';
  return fallback;
};
