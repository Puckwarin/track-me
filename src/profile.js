import { state, emit, getAuthEpoch, isAuthEpochCurrent, registerAccountResetHook } from './state.js';
import { $, esc, toNum, round1, toast, actionToast, confirmDialog, noticeDialog, openModal } from './util.js';
import { bodyLatest } from './bodyStats.js';
import { iconSvg } from './icons.js';
import { guardPreviewWrite, isPreviewMode } from './preview.js';
import { resolveRecordMealName } from './foodCalculations.js';
import { createSubmitLock } from './batch.js';
import { createRecordRepository } from './repositories/recordRepository.js';

let recordRepositoryPromise = null;
function loadRecordRepository() {
  if (!recordRepositoryPromise) {
    recordRepositoryPromise = import('./repositories/firestoreRecordStore.js')
      .then(({ firestoreRecordStore }) => createRecordRepository(firestoreRecordStore))
      .catch(error => {
        recordRepositoryPromise = null;
        throw error;
      });
  }
  return recordRepositoryPromise;
}

export const ACTIVITY = [
  ['sedentary', 'นั่งทำงานเป็นหลัก แทบไม่ออกกำลังกาย', 1.2],
  ['light', 'ออกกำลังกายเบา 1–3 วัน/สัปดาห์', 1.375],
  ['moderate', 'ออกกำลังกายปานกลาง 3–5 วัน/สัปดาห์', 1.55],
  ['active', 'ออกกำลังกายหนัก 6–7 วัน/สัปดาห์', 1.725],
  ['very', 'หนักมาก / งานใช้แรงทั้งวัน', 1.9]
];
export const GOAL_PRESETS = [['-500', 'ลดน้ำหนัก (−500 kcal)'], ['-300', 'ลดน้ำหนักช้า ๆ (−300 kcal)'], ['0', 'คงน้ำหนัก'], ['300', 'เพิ่มน้ำหนัก/กล้ามเนื้อ (+300 kcal)']];
export const DEFAULT_MEALS = [{ id: 'breakfast', name: 'มื้อเช้า' }, { id: 'lunch', name: 'มื้อกลางวัน' }, { id: 'dinner', name: 'มื้อเย็น' }];
// ขั้นต่ำของสารอาหารหลัก (ไม่ให้ตั้งต่ำกว่านี้)
//  โปรตีน: RDA ผู้ใหญ่ 0.8 g/กก./วัน (ลดน้ำหนัก/ออกกำลังกายแนะนำ ~1.2–2.0)  ไขมัน: ช่วงที่แนะนำ 20–35% ของพลังงาน (WHO/DRI) — ขั้นต่ำ 20%
export const PROTEIN_MIN = 0.8, PROTEIN_MAX = 3.0, FAT_MIN = 20, FAT_MAX = 40;
export const defaultProtein = adjust => (adjust < 0 ? 1.6 : adjust > 0 ? 1.8 : 1.2);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const FALLBACK = { kcal: 2000, protein: 100, carbs: 200, fat: 60 };

const LEGACY_MEAL_ALIASES = new Map([
  ['มื้อเช้า', 'breakfast'],
  ['breakfast', 'breakfast'],
  ['มื้อกลางวัน', 'lunch'],
  ['มื้อเที่ยง', 'lunch'],
  ['lunch', 'lunch'],
  ['noon', 'lunch'],
  ['มื้อเย็น', 'dinner'],
  ['dinner', 'dinner'],
  ['มื้อว่าง', 'snack'],
  ['ของว่าง', 'snack'],
  ['snack', 'snack']
]);

const ORPHAN_LUNCH_HINTS = new Set(['มื้อกลางวัน', 'มื้ออื่น ๆ', 'มื้ออื่นๆ', 'other', 'lunch']);

const normMealName = name => String(name || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('th');
const rawMealOf = r => String(r?.meal ?? r?.meal_type ?? '').trim();

export const getMeals = () => (state.profile?.meals?.length ? state.profile.meals : DEFAULT_MEALS);
const currentWeight = p => bodyLatest(state.body).weight?.v ?? p?.weightKg ?? null;

// BMR: Mifflin-St Jeor · TDEE = BMR × ตัวคูณกิจกรรม
export function calcBody(p, weightOverride) {
  const w = weightOverride ?? currentWeight(p), h = p?.heightCm, age = p?.birthYear ? new Date().getFullYear() - p.birthYear : null;
  if (!w || !h || !age || age < 10 || age > 100) return null;
  const bmr = 10 * w + 6.25 * h - 5 * age + (p.sex === 'male' ? 5 : -161);
  const tdee = bmr * (ACTIVITY.find(a => a[0] === p.activity)?.[2] ?? 1.375);
  const bmi = w / ((h / 100) ** 2);
  return { w, h, age, bmr, tdee, bmi };
}
// เกณฑ์ BMI สำหรับคนเอเชีย (WHO Asia-Pacific / กรมอนามัยไทย)
export function bmiLabel(b) {
  return b < 18.5 ? 'น้ำหนักน้อย' : b < 23 ? 'สมส่วน' : b < 25 ? 'น้ำหนักเกิน (ท้วม)' : b < 30 ? 'โรคอ้วนระดับ 1' : 'โรคอ้วนระดับ 2';
}

export function getTargets(p = state.profile) {
  const c = calcBody(p);
  if (!p || !c) return { ...FALLBACK, source: 'default' };
  const kcal = Math.round(p.kcalOverride || c.tdee + (p.adjust || 0));
  const protein = Math.round(clamp(p.proteinPerKg ?? defaultProtein(p.adjust || 0), PROTEIN_MIN, PROTEIN_MAX) * c.w);
  const fat = Math.round(kcal * clamp(p.fatPct ?? 25, FAT_MIN, FAT_MAX) / 100 / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return { kcal, protein, carbs, fat, source: 'profile' };
}

function dateSpan(records) {
  const dates = records.map(r => r?.date).filter(Boolean).sort();
  return {
    firstDate: dates[0] || '',
    lastDate: dates[dates.length - 1] || ''
  };
}

export function findMealNameConflicts(mealsList = []) {
  const seen = new Map();
  const conflictingNames = [];
  const duplicates = [];
  for (const meal of mealsList || []) {
    const raw = String(meal?.name || '').trim();
    const key = normMealName(raw);
    if (!key) continue;
    if (seen.has(key)) {
      const first = seen.get(key);
      if (!conflictingNames.includes(first.name)) conflictingNames.push(first.name);
      duplicates.push({ id: meal?.id || '', name: raw, conflictsWith: first.name });
    } else {
      seen.set(key, { id: meal?.id || '', name: raw });
    }
  }
  return {
    hasConflicts: conflictingNames.length > 0,
    conflictingNames,
    duplicates
  };
}

export function analyzeMealChangeImpacts(prevMeals = [], nextMeals = [], foodRecords = []) {
  const records = Array.isArray(foodRecords) ? foodRecords : [];
  const prevList = (prevMeals || []).map(m => ({ id: m.id, name: String(m.name || '').trim() }));
  const nextList = (nextMeals || []).map(m => ({ id: m.id, name: String(m.name || '').trim() }));
  const nextIds = new Set(nextList.map(m => m.id));

  const renamed = [];
  for (const next of nextList) {
    const prev = prevList.find(p => p.id === next.id);
    if (!prev || prev.name === next.name) continue;
    const matched = records.filter(r =>
      (r?.mealId && r.mealId === next.id) ||
      normMealName(rawMealOf(r)) === normMealName(prev.name)
    );
    renamed.push({
      id: next.id,
      prevName: prev.name,
      nextName: next.name,
      matchCount: matched.length,
      ...dateSpan(matched)
    });
  }

  const removed = [];
  for (const prev of prevList) {
    if (nextIds.has(prev.id)) continue;
    const matched = records.filter(r =>
      (r?.mealId && r.mealId === prev.id) ||
      normMealName(rawMealOf(r)) === normMealName(prev.name)
    );
    removed.push({
      id: prev.id,
      name: prev.name,
      matchCount: matched.length,
      ...dateSpan(matched)
    });
  }

  return {
    renamed,
    removed,
    totalRenameCount: renamed.reduce((sum, r) => sum + r.matchCount, 0),
    totalRemovedCount: removed.reduce((sum, r) => sum + r.matchCount, 0)
  };
}

export function migrateMealCategoryEntries(entries = [], { oldName = '', newName = '', mealId = null } = {}) {
  const oldKey = normMealName(oldName);
  const nextNameClean = String(newName || '').trim();
  const updates = [];
  const nextEntries = (entries || []).map(entry => {
    if (!entry || typeof entry !== 'object') return entry;
    const mealKey = normMealName(entry.meal);
    const mealTypeKey = normMealName(entry.meal_type);
    const idMatch = Boolean(mealId && entry.mealId && entry.mealId === mealId);
    const nameMatch = Boolean(oldKey && (mealKey === oldKey || mealTypeKey === oldKey));
    if (!idMatch && !nameMatch) return entry;

    const needsUpdate = entry.meal !== nextNameClean ||
      entry.meal_type !== nextNameClean ||
      (mealId && entry.mealId !== mealId);
    if (!needsUpdate) return entry;

    const updated = {
      ...entry,
      meal: nextNameClean,
      meal_type: nextNameClean,
      ...(mealId ? { mealId } : {})
    };
    updates.push({
      id: entry.id,
      meal: nextNameClean,
      meal_type: nextNameClean,
      ...(mealId ? { mealId } : {})
    });
    return updated;
  });

  return {
    entries: nextEntries,
    impactedCount: updates.length,
    updates
  };
}

export function findOrphanedMealGroups(currentMeals = [], foodRecords = []) {
  const mealsList = (currentMeals || []).map(m => ({ id: m.id, name: String(m.name || '').trim() })).filter(m => m.name);
  const currentNames = new Set(mealsList.map(m => normMealName(m.name)));
  const currentById = new Map(mealsList.map(m => [m.id, m]));
  const groups = new Map();

  for (const r of foodRecords || []) {
    const resolved = resolveRecordMealName(r, mealsList);
    const raw = rawMealOf(r);
    const label = raw || 'ไม่ระบุมื้อ';
    const matchesCurrentByName = Boolean(raw && currentNames.has(normMealName(raw)));
    const matchesCurrentById = Boolean(r?.mealId && currentById.has(r.mealId) && resolved === currentById.get(r.mealId).name);
    if (matchesCurrentByName || matchesCurrentById) continue;

    if (!groups.has(label)) {
      const hintKey = normMealName(label);
      let suggestedTargetId = '';
      if (ORPHAN_LUNCH_HINTS.has(hintKey) && currentById.has('lunch')) {
        suggestedTargetId = 'lunch';
      } else {
        const aliasId = LEGACY_MEAL_ALIASES.get(hintKey);
        if (aliasId && currentById.has(aliasId)) suggestedTargetId = aliasId;
      }
      groups.set(label, {
        sourceLabel: label,
        count: 0,
        dates: [],
        suggestedTargetId
      });
    }
    const g = groups.get(label);
    g.count += 1;
    if (r?.date) g.dates.push(r.date);
  }

  return [...groups.values()]
    .map(g => {
      const sorted = g.dates.slice().sort();
      return {
        sourceLabel: g.sourceLabel,
        count: g.count,
        firstDate: sorted[0] || '',
        lastDate: sorted[sorted.length - 1] || '',
        suggestedTargetId: g.suggestedTargetId
      };
    })
    .sort((a, b) => b.count - a.count);
}

export function planMealMigrationUpdates(foodRecords = [], { mappings = {}, currentMeals = [] } = {}) {
  const mealsList = (currentMeals || []).map(m => ({ id: m.id, name: String(m.name || '').trim() })).filter(m => m.name);
  const byId = new Map(mealsList.map(m => [m.id, m]));
  const updates = [];

  for (const r of foodRecords || []) {
    const raw = rawMealOf(r);
    const sourceLabel = raw || 'ไม่ระบุมื้อ';
    const targetId = mappings?.[sourceLabel];
    if (!targetId) continue;
    const target = byId.get(targetId);
    if (!target) continue;
    if (r.meal === target.name && r.mealId === target.id && r.meal_type === target.name) continue;
    updates.push({
      id: r.id,
      meal: target.name,
      mealId: target.id,
      meal_type: target.name,
      prevMeal: sourceLabel,
      updateMealType: true
    });
  }

  return updates;
}

export function detectMealRenameConflicts(currentMeals = [], foodRecords = []) {
  const mealsList = (currentMeals || []).map(m => ({ id: m.id, name: String(m.name || '').trim() })).filter(m => m.name);
  const byId = new Map(mealsList.map(m => [m.id, m]));
  const currentNames = new Set(mealsList.map(m => normMealName(m.name)));
  const autoResolvableUpdates = [];
  const unresolvedRecords = [];

  for (const r of foodRecords || []) {
    const raw = rawMealOf(r);
    const rawNorm = normMealName(raw);
    const idTarget = r?.mealId ? byId.get(r.mealId) : null;

    if (idTarget) {
      if (r.meal !== idTarget.name || r.meal_type !== idTarget.name || r.mealId !== idTarget.id) {
        autoResolvableUpdates.push({
          id: r.id,
          meal: idTarget.name,
          mealId: idTarget.id,
          meal_type: idTarget.name,
          prevMeal: raw || idTarget.name,
          reason: 'id_mismatch',
          updateMealType: true
        });
      }
      continue;
    }

    if (raw && currentNames.has(rawNorm)) continue;

    const aliasId = LEGACY_MEAL_ALIASES.get(rawNorm);
    const aliasTarget = aliasId ? byId.get(aliasId) : null;
    if (aliasTarget) {
      autoResolvableUpdates.push({
        id: r.id,
        meal: aliasTarget.name,
        mealId: aliasTarget.id,
        meal_type: aliasTarget.name,
        prevMeal: raw,
        reason: 'legacy_alias',
        updateMealType: true
      });
      continue;
    }

    unresolvedRecords.push(r);
  }

  const remainingOrphans = findOrphanedMealGroups(mealsList, unresolvedRecords);
  const nameConflicts = findMealNameConflicts(mealsList);

  return {
    hasConflicts: autoResolvableUpdates.length > 0 || remainingOrphans.length > 0 || nameConflicts.hasConflicts,
    impactedCount: autoResolvableUpdates.length,
    autoResolvableUpdates,
    remainingOrphans,
    nameConflicts
  };
}

export function summarizeMealCategoryUsage(draftMeals = [], foodRecords = [], prevMeals = []) {
  const records = Array.isArray(foodRecords) ? foodRecords : [];
  const prevById = new Map((prevMeals || []).map(m => [m.id, String(m.name || '').trim()]));
  const draftList = (draftMeals || []).map(m => ({ id: m.id, name: String(m.name || '').trim() }));

  const counts = new Map(draftList.map(m => [m.id, 0]));
  let matchedTotal = 0;
  let unmatchedTotal = 0;

  for (const r of records) {
    const rawNorm = normMealName(rawMealOf(r));
    let matchedMeal = r?.mealId ? draftList.find(m => m.id === r.mealId) : null;
    if (!matchedMeal && rawNorm) {
      matchedMeal = draftList.find(m => normMealName(m.name) === rawNorm);
    }
    if (!matchedMeal && rawNorm) {
      matchedMeal = draftList.find(m => {
        const pName = prevById.get(m.id);
        return Boolean(pName && normMealName(pName) === rawNorm);
      });
    }
    if (matchedMeal) {
      counts.set(matchedMeal.id, (counts.get(matchedMeal.id) || 0) + 1);
      matchedTotal += 1;
    } else {
      unmatchedTotal += 1;
    }
  }

  const categories = draftList.map(m => {
    const prev = prevById.get(m.id) || '';
    const prevName = prev && prev !== m.name ? prev : '';
    return {
      id: m.id,
      name: m.name,
      prevName,
      count: counts.get(m.id) || 0
    };
  });

  return {
    totalLogs: records.length,
    matchedTotal,
    unmatchedTotal,
    categories
  };
}

export function buildMealRenameToastPayload({ prevName = '', nextName = '', matchCount = 0 } = {}) {
  const safeCount = Math.max(0, Number(matchCount) || 0);
  const title = `เปลี่ยนชื่อมื้อ “${prevName}” → “${nextName}”`;
  if (safeCount > 0) {
    return {
      title,
      message: `พบประวัติอาหารเดิม ${safeCount.toLocaleString()} รายการ — ต้องการย้ายประวัติไปชื่อใหม่ไหม? การย้ายจะอัปเดตชื่อมื้อในข้อมูลประวัติอาหารเก่าให้ตรงกับ “${nextName}”`,
      actionText: `ย้าย ${safeCount.toLocaleString()} รายการ`,
      cancelText: 'ยังไม่ย้าย'
    };
  }
  return {
    title,
    message: `ยังไม่พบประวัติอาหารเดิมของ “${prevName}” — การบันทึกจะใช้ชื่อ “${nextName}” สำหรับรายการใหม่`,
    actionText: 'บันทึกชื่อใหม่',
    cancelText: 'ปิด'
  };
}

let cachedFoodRecords = null;
let cachedFoodUid = null;
let foodRecordsPromise = null;

const profileSubmitLock = createSubmitLock();

export function resetProfileState() {
  cachedFoodRecords = null;
  cachedFoodUid = null;
  foodRecordsPromise = null;
  autoMigrateRunning = false;
  dirty = false;
  meals = [];
  originalMeals = [];
  activeRenameToast?.dismiss?.();
  activeRenameToast = null;
  notifiedRenameKeys.clear();
  profileSubmitLock.clear();
  if (root?.isConnected) fill();
}

registerAccountResetHook(resetProfileState);

async function fetchUserFoodRecords(uid, { force = false } = {}) {
  if (!uid || isPreviewMode()) return Array.isArray(state.todayFood) ? state.todayFood : [];
  if (!force && cachedFoodUid === uid && Array.isArray(cachedFoodRecords)) {
    return cachedFoodRecords;
  }
  if (!force && foodRecordsPromise && cachedFoodUid === uid) {
    return foodRecordsPromise;
  }
  const epoch = getAuthEpoch();
  cachedFoodUid = uid;
  foodRecordsPromise = Promise.resolve()
    .then(async () => {
      if (!isAuthEpochCurrent(epoch, uid)) return [];
      const recordRepository = await loadRecordRepository();
      if (!isAuthEpochCurrent(epoch, uid)) return [];
      const list = await recordRepository.list(uid, 'food_records');
      if (!isAuthEpochCurrent(epoch, uid)) return [];
      cachedFoodRecords = list;
      return list;
    })
    .catch(() => (isAuthEpochCurrent(epoch, uid) && Array.isArray(state.todayFood) ? state.todayFood : []))
    .finally(() => {
      if (isAuthEpochCurrent(epoch, uid)) foodRecordsPromise = null;
    });
  return foodRecordsPromise;
}

async function commitFoodRecordUpdates(uid, updates) {
  if (!uid || !updates?.length || isPreviewMode()) return 0;
  const epoch = getAuthEpoch();
  const now = new Date();
  const ops = updates.map(item => ({
    type: 'update', collection: 'food_records', id: item.id,
    patch: {
      meal: item.meal,
      mealId: item.mealId,
      meal_type: item.meal_type ?? item.meal,
      updatedAt: now
    }
  }));
  const recordRepository = await loadRecordRepository();
  if (!isAuthEpochCurrent(epoch, uid)) return 0;
  let committed = 0;
  for (let start = 0; start < ops.length; start += 450) {
    if (!isAuthEpochCurrent(epoch, uid)) return committed;
    const result = await recordRepository.mutateMany(uid, ops.slice(start, start + 450));
    committed += result.length;
  }
  if (!isAuthEpochCurrent(epoch, uid)) return 0;
  const updateById = new Map(updates.map(u => [u.id, u]));
  if (Array.isArray(cachedFoodRecords)) {
    cachedFoodRecords = cachedFoodRecords.map(r => {
      const u = updateById.get(r.id);
      return u ? { ...r, meal: u.meal, mealId: u.mealId, meal_type: u.meal_type ?? u.meal } : r;
    });
  }
  if (Array.isArray(state.todayFood)) {
    let touched = false;
    state.todayFood = state.todayFood.map(r => {
      const u = updateById.get(r.id);
      if (!u) return r;
      touched = true;
      return { ...r, meal: u.meal, mealId: u.mealId, meal_type: u.meal_type ?? u.meal };
    });
    if (touched) emit('todayFood');
  }
  return committed;
}

let autoMigrateRunning = false;
export async function autoMigrateMealRenameConflicts(uid = state.uid) {
  if (!uid || isPreviewMode() || autoMigrateRunning) return { migratedCount: 0, remainingOrphansCount: 0 };
  autoMigrateRunning = true;
  try {
    const records = await fetchUserFoodRecords(uid, { force: true });
    const report = detectMealRenameConflicts(getMeals(), records);
    let migratedCount = 0;
    if (report.autoResolvableUpdates.length) {
      migratedCount = await commitFoodRecordUpdates(uid, report.autoResolvableUpdates);
      if (migratedCount > 0) {
        window.dispatchEvent(new Event('trackme:data-change'));
      }
    }
    return {
      migratedCount,
      remainingOrphansCount: report.remainingOrphans.length
    };
  } catch {
    return { migratedCount: 0, remainingOrphansCount: 0 };
  } finally {
    autoMigrateRunning = false;
  }
}

export async function openMealOrganizerModal() {
  if (guardPreviewWrite('การจัดระเบียบและย้ายมื้อในประวัติอาหาร')) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid) return;
  const currentMeals = getMeals().map(m => ({ id: m.id, name: String(m.name || '').trim() })).filter(m => m.name);
  const records = await fetchUserFoodRecords(uid, { force: true });
  if (!isAuthEpochCurrent(epoch, uid)) return;
  const report = detectMealRenameConflicts(currentMeals, records);
  const allOrphans = findOrphanedMealGroups(currentMeals, records);

  if (!report.autoResolvableUpdates.length && !allOrphans.length) {
    toast('ประวัติอาหารทั้งหมดตรงกับมื้อปัจจุบันเรียบร้อยแล้ว');
    return;
  }

  const mealOptionsHtml = selectedId => currentMeals.map(m =>
    `<option value="${esc(m.id)}" ${m.id === selectedId ? 'selected' : ''}>${esc(m.name)}</option>`
  ).join('');

  const { el, close } = openModal(`
    <div class="space-y-4">
      <div class="space-y-1">
        <h3 class="text-base font-bold text-slate-800 flex items-center gap-2">${iconSvg('swap', { size: 17, className: 'text-brand' })}<span>จัดระเบียบ / ย้ายมื้อในประวัติอาหาร</span></h3>
        <p class="text-xs text-slate-500 leading-relaxed">ตรวจพบประวัติอาหารที่ชื่อมื้อไม่ตรงกับมื้อปัจจุบัน สามารถเลือกย้ายให้เข้ากับมื้อที่ใช้งานอยู่ได้ทันที</p>
      </div>
      ${report.autoResolvableUpdates.length ? `
        <div class="rounded-xl border border-sky-200 bg-sky-50/80 p-3 text-xs text-slate-700 space-y-1">
          <p class="font-semibold text-brand-dark">รายการที่เชื่อม ID หรือชื่อมื้อเก่าอัตโนมัติ: ${report.autoResolvableUpdates.length.toLocaleString()} รายการ</p>
          <p class="text-slate-600">ระบบจะปรับชื่อมื้อและฟิลด์ <code class="px-1 rounded bg-white">meal_type</code> ให้ตรงกับมื้อปัจจุบัน</p>
        </div>` : ''}
      ${allOrphans.length ? `
        <div class="space-y-2.5">
          <p class="text-xs font-semibold text-slate-700">เลือกมื้อปลายทางสำหรับรายการที่ยังไม่ตรงกับมื้อปัจจุบัน:</p>
          ${allOrphans.map((g, idx) => `
            <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-wrap items-center justify-between gap-2.5 text-xs">
              <div class="min-w-0">
                <p class="font-semibold text-slate-800">${esc(g.sourceLabel)} <span class="text-slate-500 font-normal">(${g.count.toLocaleString()} รายการ)</span></p>
                ${g.firstDate ? `<p class="text-[11px] text-slate-500">ช่วงวันที่ ${esc(g.firstDate)}${g.lastDate && g.lastDate !== g.firstDate ? ` – ${esc(g.lastDate)}` : ''}</p>` : ''}
              </div>
              <select data-org-map="${esc(g.sourceLabel)}" id="org-map-${idx}" class="input !w-auto min-h-[44px] text-xs" aria-label="ย้าย ${esc(g.sourceLabel)} ไปยัง">
                <option value="">— ยังไม่ย้าย —</option>
                ${mealOptionsHtml(g.suggestedTargetId)}
              </select>
            </div>`).join('')}
        </div>` : ''}
      <div class="flex flex-wrap justify-end gap-2 pt-1">
        <button type="button" data-close class="btn btn-ghost min-h-[44px]">ปิด</button>
        <button type="button" id="org-apply" class="btn btn-primary min-h-[44px]">${iconSvg('check', { size: 15 })} ยืนยันย้ายประวัติ</button>
      </div>
    </div>`, { wide: true });

  const modalUid = uid;
  const modalEpoch = epoch;

  $('#org-apply', el)?.addEventListener('click', async e => {
    const btn = e.currentTarget;
    if (!isAuthEpochCurrent(modalEpoch, modalUid)) {
      close();
      return;
    }
    const mappings = {};
    el.querySelectorAll('[data-org-map]').forEach(sel => {
      if (sel.value) mappings[sel.dataset.orgMap] = sel.value;
    });
    const planned = planMealMigrationUpdates(records, { mappings, currentMeals });
    const mergedMap = new Map();
    report.autoResolvableUpdates.forEach(u => mergedMap.set(u.id, u));
    planned.forEach(u => mergedMap.set(u.id, u));
    const finalUpdates = [...mergedMap.values()];

    if (!finalUpdates.length) {
      toast('กรุณาเลือกมื้อปลายทางอย่างน้อย 1 กลุ่ม', 'warn');
      return;
    }

    const done = await profileSubmitLock.run(async () => {
      btn.disabled = true;
      try {
        const count = await commitFoodRecordUpdates(modalUid, finalUpdates);
        if (!isAuthEpochCurrent(modalEpoch, modalUid)) {
          close();
          return true;
        }
        window.dispatchEvent(new Event('trackme:data-change'));
        close();
        toast(`ย้ายประวัติอาหาร ${count.toLocaleString()} รายการเรียบร้อยแล้ว`);
        if (root) renderMealUsageSummary();
        return true;
      } catch (err) {
        if (isAuthEpochCurrent(modalEpoch, modalUid)) {
          toast('ย้ายประวัติไม่สำเร็จ: ' + (err?.message || 'เกิดข้อผิดพลาด'), 'err');
        }
        return false;
      } finally {
        if (btn.isConnected) btn.disabled = false;
      }
    });
    if (done === null) return;
  });
}

let root, dirty = false, meals = [], originalMeals = [];
let activeRenameToast = null;
const notifiedRenameKeys = new Set();

export function mountProfile(el) {
  root = el;
  root.innerHTML = `
    <h3 class="font-bold text-slate-800 flex items-center gap-2">${iconSvg('target', { size: 17, className: 'text-brand shrink-0' })}<span>เป้าหมายพลังงาน (BMI / TDEE)</span></h3>
    <div class="grid grid-cols-2 gap-3">
      <div><label class="lbl" for="pf-sex">เพศ (ใช้ในสูตร BMR)</label><select id="pf-sex" class="input min-h-[44px]"><option value="female">หญิง</option><option value="male">ชาย</option></select></div>
      <div><label class="lbl" for="pf-birth">ปีเกิด (ค.ศ.)</label><input id="pf-birth" type="number" inputmode="numeric" placeholder="เช่น 1995" class="input min-h-[44px]"></div>
      <div><label class="lbl" for="pf-height">ส่วนสูง (ซม.)</label><input id="pf-height" type="number" inputmode="decimal" class="input min-h-[44px]"></div>
      <div><label class="lbl" for="pf-weight">น้ำหนัก (กก.)</label><input id="pf-weight" type="number" inputmode="decimal" class="input min-h-[44px]"><p id="pf-wnote" class="text-[11px] text-slate-400 mt-0.5"></p></div>
      <div class="col-span-2"><label class="lbl" for="pf-act">ระดับกิจกรรม</label><select id="pf-act" class="input min-h-[44px]">${ACTIVITY.map(a => `<option value="${a[0]}">${a[1]}</option>`).join('')}</select></div>
      <div class="col-span-2"><label class="lbl" for="pf-goal">เป้าหมาย</label><select id="pf-goal" class="input min-h-[44px]">${GOAL_PRESETS.map(g => `<option value="${g[0]}">${g[1]}</option>`).join('')}<option value="custom">กำหนดส่วนต่างเอง</option></select></div>
      <div><label class="lbl" for="pf-adj">ส่วนต่างจาก TDEE (kcal/วัน)</label><input id="pf-adj" type="number" inputmode="numeric" class="input min-h-[44px]"></div>
      <div><label class="lbl" for="pf-kcal">หรือตั้งแคลอรี่เป้าหมายเอง</label><input id="pf-kcal" type="number" inputmode="numeric" placeholder="เว้นว่าง = คำนวณให้" class="input min-h-[44px]"></div>
      <div><label class="lbl" for="pf-prot">โปรตีน (g ต่อ กก.) · ขั้นต่ำ ${PROTEIN_MIN}</label><input id="pf-prot" type="number" step="0.1" min="${PROTEIN_MIN}" max="${PROTEIN_MAX}" inputmode="decimal" class="input min-h-[44px]"></div>
      <div><label class="lbl" for="pf-fat">ไขมัน (% ของพลังงาน) · ขั้นต่ำ ${FAT_MIN}</label><input id="pf-fat" type="number" min="${FAT_MIN}" max="${FAT_MAX}" inputmode="numeric" class="input min-h-[44px]"></div>
      <p id="pf-macro-hint" class="col-span-2 text-[11px] text-slate-500"></p>
    </div>
    <div id="pf-result" class="rounded-xl bg-white border border-slate-100 p-3 text-sm space-y-1"></div>
    <p class="text-xs text-slate-400">ค่าที่คำนวณเป็นค่าประมาณทั่วไป (สูตร Mifflin-St Jeor) ไม่ใช่คำแนะนำทางการแพทย์ — มีโรคประจำตัว ตั้งครรภ์ หรือต้องการลดน้ำหนักมาก ควรปรึกษาแพทย์/นักกำหนดอาหาร</p>
    <hr class="border-slate-200">
    <h3 class="font-bold text-slate-800 flex items-center gap-2">${iconSvg('food', { size: 17, className: 'text-brand shrink-0' })}<span>มื้ออาหารของฉัน</span></h3>
    <p class="text-xs text-slate-500">เพิ่ม/ลด/เปลี่ยนชื่อมื้อได้ (เช่น มื้อสาย มื้อบ่าย) — เมื่อเปลี่ยนชื่อมื้อ ระบบจะย้ายประวัติอาหารเก่าให้ตามไปด้วยอัตโนมัติ</p>
    <div id="pf-meal-usage-summary" class="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2 text-xs">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="font-semibold text-slate-700">สรุปจำนวนประวัติอาหารรายมื้อ</span>
        <span id="pf-meal-usage-total" class="text-slate-500 tabular-nums">กำลังตรวจประวัติ...</span>
      </div>
      <div id="pf-meal-usage-list" class="flex flex-wrap gap-1.5"></div>
      <div id="pf-orphan-alert" class="hidden rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-amber-950 flex flex-wrap items-center justify-between gap-2">
        <span id="pf-orphan-text"></span>
        <button type="button" id="pf-open-organizer" class="btn btn-soft btn-sm min-h-[44px]">${iconSvg('swap', { size: 14 })} จัดระเบียบ / ย้ายมื้อ</button>
      </div>
    </div>
    <div id="pf-meals" class="space-y-2"></div>
    <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
      <button id="pf-add-meal" class="chip min-h-[44px] bg-lav-soft text-brand-dark">${iconSvg('plus', { size: 13 })} เพิ่มมื้อ</button>
      <button id="pf-organize-btn" type="button" class="btn btn-ghost btn-sm min-h-[44px]">${iconSvg('swap', { size: 14 })} จัดระเบียบ / ย้ายมื้อในประวัติ</button>
    </div>
    <div class="flex justify-end"><button id="pf-save" class="btn btn-primary">${iconSvg('save', { size: 15 })} บันทึกการตั้งค่า</button></div>`;
  root.addEventListener('input', e => {
    dirty = true;
    if (e.target.closest('#pf-meals')) {
      readMeals();
      renderMealUsageSummary();
    }
    preview();
  });
  root.addEventListener('change', e => {
    if (e.target.id === 'pf-goal') { const v = e.target.value; if (v !== 'custom') $('#pf-adj', root).value = v; }
    if (e.target.id === 'pf-adj') $('#pf-goal', root).value = GOAL_PRESETS.some(g => g[0] === e.target.value) ? e.target.value : 'custom';
    if (e.target.id === 'pf-prot' || e.target.id === 'pf-fat') enforceMinimums(true);
    if (e.target.closest('#pf-meals')) {
      readMeals();
      maybePromptMealRenameToast(e.target);
    }
    dirty = true;
    preview();
  });
  $('#pf-add-meal', root).addEventListener('click', () => {
    readMeals();
    meals.push({ id: 'm' + Date.now().toString(36), name: 'มื้อใหม่' });
    dirty = true;
    renderMeals();
  });
  $('#pf-open-organizer', root)?.addEventListener('click', () => { void openMealOrganizerModal(); });
  $('#pf-organize-btn', root)?.addEventListener('click', () => { void openMealOrganizerModal(); });
  $('#pf-meals', root).addEventListener('click', async e => {
    const b = e.target.closest('[data-rm]');
    if (!b) return;
    if (meals.length <= 1) return toast('ต้องมีอย่างน้อย 1 มื้อ', 'err');
    readMeals();
    const idx = +b.dataset.rm;
    const target = meals[idx];
    if (!target) return;
    const uid = state.uid;
    const epoch = getAuthEpoch();
    if (!uid) return;

    const prev = originalMeals.find(o => o.id === target.id);
    const records = await fetchUserFoodRecords(uid);
    if (!isAuthEpochCurrent(epoch, uid)) return;
    const matchCount = records.filter(r =>
      (r?.mealId && r.mealId === target.id) ||
      normMealName(rawMealOf(r)) === normMealName(target.name) ||
      (prev && normMealName(rawMealOf(r)) === normMealName(prev.name))
    ).length;

    if (matchCount > 0) {
      const choice = await noticeDialog({
        title: `ไม่สามารถลบ “${target.name || prev?.name || 'มื้อนี้'}” ได้`,
        message: `พบประวัติอาหารที่ผูกกับมื้อนี้อยู่ ${matchCount.toLocaleString()} รายการ\nกรุณาย้ายรายการทั้งหมดไปยังมื้ออื่นผ่านเครื่องมือ “จัดระเบียบ / ย้ายมื้อในประวัติอาหาร” ก่อนลบ เพื่อป้องกันข้อมูลตกค้างหรือแสดงผลผิดมื้อ`,
        actionText: 'เปิดเครื่องมือย้ายมื้อ',
        okText: 'เข้าใจแล้ว',
        tone: 'warn'
      });
      if (!isAuthEpochCurrent(epoch, uid)) return;
      if (choice === 'action') void openMealOrganizerModal();
      return;
    }

    const ok = await confirmDialog({
      title: `ยืนยันการลบมื้อ “${target.name || 'มื้อนี้'}”?`,
      message: 'ไม่พบประวัติอาหารที่อ้างอิงถึงมื้อนี้ (0 รายการ) — ต้องการลบมื้อนี้ออกจากรายการหรือไม่?',
      confirmText: 'ลบมื้อนี้',
      danger: true
    });
    if (!ok || !isAuthEpochCurrent(epoch, uid)) return;

    meals.splice(idx, 1);
    dirty = true;
    renderMeals();
  });
  $('#pf-save', root).addEventListener('click', () => { void save(); });
  fill();
}

function maybePromptMealRenameToast(inputEl) {
  const idx = Number(inputEl?.dataset?.i);
  if (!Number.isInteger(idx)) return;
  const current = meals[idx];
  const prev = originalMeals.find(o => o.id === current?.id);
  const nextName = String(current?.name || '').trim();
  if (!current || !prev || !nextName || prev.name === nextName) return;
  if (findMealNameConflicts(meals).hasConflicts) return;

  const key = `${current.id}:${prev.name}->${nextName}`;
  if (notifiedRenameKeys.has(key)) return;
  notifiedRenameKeys.add(key);

  const records = Array.isArray(cachedFoodRecords)
    ? cachedFoodRecords
    : (Array.isArray(state.todayFood) ? state.todayFood : []);
  const matchCount = records.filter(r =>
    (r?.mealId && r.mealId === current.id) ||
    normMealName(rawMealOf(r)) === normMealName(prev.name)
  ).length;

  activeRenameToast?.dismiss?.();
  const payload = buildMealRenameToastPayload({ prevName: prev.name, nextName, matchCount });
  activeRenameToast = actionToast({
    ...payload,
    tone: 'info',
    onAction: () => {
      void save({ skipRenameConfirm: true });
    }
  });
}

function renderMealUsageSummary() {
  if (!root) return;
  const listEl = $('#pf-meal-usage-list', root);
  const totalEl = $('#pf-meal-usage-total', root);
  const orphanEl = $('#pf-orphan-alert', root);
  const orphanTextEl = $('#pf-orphan-text', root);
  if (!listEl || !totalEl) return;

  const records = Array.isArray(cachedFoodRecords)
    ? cachedFoodRecords
    : (Array.isArray(state.todayFood) ? state.todayFood : []);
  const summary = summarizeMealCategoryUsage(meals, records, originalMeals);

  totalEl.textContent = summary.totalLogs
    ? `ทั้งหมด ${summary.totalLogs.toLocaleString()} รายการ`
    : 'ยังไม่มีประวัติอาหาร';

  listEl.innerHTML = summary.categories.map(c => {
    const label = c.prevName ? `${c.prevName} → ${c.name || '(ว่าง)'}` : (c.name || '(ว่าง)');
    return `<span class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700">
      <span class="font-medium">${esc(label)}</span>
      <span class="rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-brand-dark tabular-nums">${c.count.toLocaleString()}</span>
    </span>`;
  }).join('');

  meals.forEach((m, i) => {
    const badge = root.querySelector(`[data-meal-count="${i}"]`);
    const cat = summary.categories[i];
    if (badge && cat) badge.textContent = `${cat.count.toLocaleString()} รายการ`;
  });

  if (orphanEl && orphanTextEl) {
    orphanEl.classList.toggle('hidden', summary.unmatchedTotal === 0);
    if (summary.unmatchedTotal > 0) {
      orphanTextEl.textContent = `พบประวัติอาหาร ${summary.unmatchedTotal.toLocaleString()} รายการที่ยังไม่ตรงกับมื้อปัจจุบัน`;
    }
  }
}

function fill() {
  if (!root) return;
  const p = state.profile || {};
  const set = (id, v) => { $('#' + id, root).value = v ?? ''; };
  set('pf-sex', p.sex || 'female'); set('pf-birth', p.birthYear); set('pf-height', p.heightCm); set('pf-weight', p.weightKg);
  set('pf-act', p.activity || 'light'); set('pf-adj', p.adjust ?? -300); set('pf-kcal', p.kcalOverride); set('pf-prot', p.proteinPerKg ?? defaultProtein(p.adjust ?? -300)); set('pf-fat', p.fatPct ?? 25);
  $('#pf-goal', root).value = GOAL_PRESETS.some(g => g[0] === String(p.adjust ?? -300)) ? String(p.adjust ?? -300) : 'custom';
  meals = getMeals().map(m => ({ ...m }));
  originalMeals = meals.map(m => ({ ...m }));
  notifiedRenameKeys.clear();
  renderMeals();
  if (state.uid && !isPreviewMode()) {
    void fetchUserFoodRecords(state.uid).then(() => {
      if (root) renderMealUsageSummary();
    });
  }
}

// เรียกเมื่อข้อมูลโปรไฟล์/น้ำหนักเปลี่ยน — ไม่เขียนทับสิ่งที่กำลังพิมพ์
export function refreshProfile() { if (root && !dirty) fill(); else preview(); }

function renderMeals() {
  $('#pf-meals', root).innerHTML = meals.map((m, i) => `
    <div class="flex items-center gap-2">
      <input data-k="name" data-i="${i}" class="input min-h-[44px]" value="${esc(m.name)}" maxlength="30" aria-label="ชื่อมื้อ">
      <span data-meal-count="${i}" class="text-[11px] text-slate-500 whitespace-nowrap tabular-nums shrink-0">0 รายการ</span>
      <button type="button" data-rm="${i}" class="tm-row-action-btn is-del shrink-0" aria-label="ลบมื้อ">${iconSvg('trash', { size: 15 })}</button>
    </div>`).join('');
  renderMealUsageSummary();
  preview();
}
function readMeals() {
  $('#pf-meals', root).querySelectorAll('input[data-k]').forEach(inp => {
    const m = meals[+inp.dataset.i]; if (!m) return;
    m[inp.dataset.k] = inp.value;
  });
}

// ถ้ากรอกต่ำกว่าขั้นต่ำ/สูงเกินไป ให้ปรับกลับเป็นขั้นต่ำทันทีและแจ้งเตือน
function enforceMinimums(notify) {
  let fixed = [];
  const pr = $('#pf-prot', root), ft = $('#pf-fat', root);
  const v1 = toNum(pr.value), v2 = toNum(ft.value);
  if (v1 !== null && v1 < PROTEIN_MIN) { pr.value = PROTEIN_MIN; fixed.push(`โปรตีนต่ำกว่าขั้นต่ำ ${PROTEIN_MIN} g/กก.`); }
  if (v1 !== null && v1 > PROTEIN_MAX) { pr.value = PROTEIN_MAX; fixed.push(`โปรตีนสูงสุด ${PROTEIN_MAX} g/กก.`); }
  if (v2 !== null && v2 < FAT_MIN) { ft.value = FAT_MIN; fixed.push(`ไขมันต่ำกว่าขั้นต่ำ ${FAT_MIN}% ของพลังงาน`); }
  if (v2 !== null && v2 > FAT_MAX) { ft.value = FAT_MAX; fixed.push(`ไขมันสูงสุด ${FAT_MAX}%`); }
  if (fixed.length && notify) toast('ปรับเป็นค่าที่ปลอดภัย: ' + fixed.join(' · '), 'err');
  return fixed.length === 0;
}

function draft() {
  const g = id => $('#' + id, root).value;
  return {
    sex: g('pf-sex'), birthYear: toNum(g('pf-birth')), heightCm: toNum(g('pf-height')), weightKg: toNum(g('pf-weight')),
    activity: g('pf-act'), adjust: toNum(g('pf-adj')) ?? 0, kcalOverride: toNum(g('pf-kcal')),
    proteinPerKg: toNum(g('pf-prot')) ?? defaultProtein(toNum(g('pf-adj')) ?? 0), fatPct: toNum(g('pf-fat')) ?? 25
  };
}

function preview() {
  if (!root) return;
  const p = draft(), live = bodyLatest(state.body).weight;
  $('#pf-wnote', root).textContent = live ? `ใช้น้ำหนักล่าสุดจากแท็บน้ำหนักเป็นหลัก (${live.v} กก.)` : 'ยังไม่มีน้ำหนักในแท็บน้ำหนัก จึงใช้ค่านี้';
  const c = calcBody(p), box = $('#pf-result', root);
  if (!c) { box.innerHTML = '<span class="text-slate-500">กรอกเพศ ปีเกิด ส่วนสูง และน้ำหนัก เพื่อคำนวณ BMI / BMR / TDEE (ตอนนี้ใช้ค่าเริ่มต้น 2,000 kcal)</span>'; return; }
  const t = getTargets({ ...p });
  const w = c.w, adj = p.adjust || 0, lo = adj < 0 ? 1.2 : 0.8, hi = adj > 0 ? 2.2 : 2.0;
  $('#pf-macro-hint', root).innerHTML = `ขั้นต่ำโปรตีน <b>${Math.ceil(PROTEIN_MIN * w)} g</b>/วัน · แนะนำ ${Math.round(lo * w)}–${Math.round(hi * w)} g (${lo}–${hi} g/กก. ${adj < 0 ? 'ช่วงลดน้ำหนักต้องการโปรตีนสูงขึ้นเพื่อรักษากล้ามเนื้อ' : 'ถ้าออกกำลังกายแบบเวทแนะนำ 1.6+'}) · ไขมันขั้นต่ำ ${FAT_MIN}% ≈ <b>${Math.round(t.kcal * FAT_MIN / 100 / 9)} g</b>`;
  const lowKcal = t.kcal < c.bmr ? '<p class="text-xs text-amber-700">⚠️ เป้าหมายต่ำกว่า BMR (' + Math.round(c.bmr) + ' kcal) — ร่างกายไม่ได้ใช้พลังงานน้อยกว่านี้แม้นอนอยู่เฉย ๆ ควรปรับให้สูงขึ้น</p>' : '';
  const warn = lowKcal + (t.kcal < 1200 ? '<p class="text-xs text-rose-600">⚠️ เป้าหมายต่ำกว่า 1,200 kcal/วัน ซึ่งต่ำมากสำหรับคนส่วนใหญ่ — ควรปรึกษาแพทย์หรือนักกำหนดอาหารก่อน</p>' : '');
  box.innerHTML = `<p><b>BMI ${round1(c.bmi)}</b> · ${bmiLabel(c.bmi)} <span class="text-[11px] text-slate-400">(เกณฑ์เอเชีย: 18.5–22.9 สมส่วน)</span></p>
    <p>BMR ${Math.round(c.bmr)} kcal · <b>TDEE ${Math.round(c.tdee)} kcal</b>/วัน</p>
    <p class="font-semibold text-brand-dark">เป้าหมายต่อวัน: ${t.kcal.toLocaleString()} kcal · โปรตีน ${t.protein} g · คาร์บ ${t.carbs} g · ไขมัน ${t.fat} g</p>${warn}`;
}

async function syncRenamedMealsToFoodRecords(uid, renamedPairs) {
  if (!uid || !renamedPairs.length || isPreviewMode()) return 0;
  const epoch = getAuthEpoch();
  try {
    const records = await fetchUserFoodRecords(uid, { force: true });
    const updates = [];
    for (const pair of renamedPairs) {
      const migrated = migrateMealCategoryEntries(records, {
        oldName: pair.prevName,
        newName: pair.nextName,
        mealId: pair.id
      });
      migrated.updates.forEach(u => updates.push(u));
    }
    const dedup = new Map(updates.map(u => [u.id, u]));
    return await commitFoodRecordUpdates(uid, [...dedup.values()]);
  } catch (err) {
    if (isAuthEpochCurrent(epoch, uid)) toast('อัปเดตชื่อมื้อในประวัติอาหารไม่ครบ: ' + (err?.message || 'เกิดข้อผิดพลาด'), 'err');
    return 0;
  }
}

async function save({ skipRenameConfirm = false } = {}) {
  if (guardPreviewWrite('การบันทึกเป้าหมายและมื้ออาหาร')) return;
  await profileSubmitLock.run(async () => {
    const uid = state.uid;
    const epoch = getAuthEpoch();
    if (!uid) return;
    readMeals();
    if (!enforceMinimums(true)) return;
    const p = draft();
    const maxBirthYear = new Date().getFullYear();
    if (p.birthYear !== null && (!Number.isInteger(p.birthYear) || p.birthYear < 1900 || p.birthYear > maxBirthYear)) {
      return toast(`ปีเกิดต้องเป็น ค.ศ. ระหว่าง 1900 – ${maxBirthYear}`, 'err');
    }
    if (p.heightCm !== null && (p.heightCm <= 0 || p.heightCm > 300)) {
      return toast('ส่วนสูงต้องอยู่ระหว่าง 1 – 300 ซม.', 'err');
    }
    if (p.weightKg !== null && (p.weightKg <= 0 || p.weightKg > 500)) {
      return toast('น้ำหนักต้องอยู่ระหว่าง 1 – 500 กก.', 'err');
    }
    if (!Number.isFinite(p.adjust) || Math.abs(p.adjust) > 1500) {
      return toast('ส่วนต่างจาก TDEE ต้องอยู่ระหว่าง -1,500 ถึง +1,500 kcal', 'err');
    }
    if (p.kcalOverride !== null && (p.kcalOverride <= 0 || p.kcalOverride > 20000)) {
      return toast('แคลอรี่เป้าหมายต้องอยู่ระหว่าง 1 – 20,000 kcal', 'err');
    }
    if (!meals.every(m => String(m.name).trim())) return toast('ตั้งชื่อมื้อให้ครบ', 'err');
    const nextMeals = meals.map(m => ({ id: m.id, name: String(m.name).trim() }));

    const nameConflicts = findMealNameConflicts(nextMeals);
    if (nameConflicts.hasConflicts) {
      await noticeDialog({
        title: 'พบชื่อมื้ออาหารซ้ำกัน',
        message: `มีชื่อมื้ออาหารซ้ำกัน: ${nameConflicts.conflictingNames.join(', ')}\nกรุณาตั้งชื่อมื้อแต่ละรายการให้แตกต่างกันก่อนบันทึก เพื่อป้องกันประวัติอาหารรวมผิดมื้อ`,
        tone: 'warn'
      });
      return;
    }

    const records = await fetchUserFoodRecords(uid, { force: true });
    if (!isAuthEpochCurrent(epoch, uid)) return;
    const impact = analyzeMealChangeImpacts(originalMeals, nextMeals, records);

    if (impact.renamed.length && !skipRenameConfirm) {
      const lines = impact.renamed.map(r => `• “${r.prevName}” → “${r.nextName}” (${r.matchCount.toLocaleString()} รายการ)`);
      const impactLine = impact.totalRenameCount > 0
        ? `พบประวัติอาหารที่ได้รับผลกระทบ ${impact.totalRenameCount.toLocaleString()} รายการ ระบบจะย้ายประวัติเดิมทั้งหมดตามไปชื่อใหม่ให้อัตโนมัติ`
        : 'พบประวัติอาหารที่ได้รับผลกระทบ 0 รายการ (เฉพาะรายการใหม่จะใช้ชื่อมื้อใหม่)';
      const ok = await confirmDialog({
        title: 'ยืนยันการเปลี่ยนชื่อมื้ออาหาร?',
        message: `${lines.join('\n')}\n\n${impactLine}`,
        confirmText: impact.totalRenameCount > 0
          ? `บันทึกและย้าย ${impact.totalRenameCount.toLocaleString()} รายการ`
          : 'บันทึกการเปลี่ยนชื่อ'
      });
      if (!ok || !isAuthEpochCurrent(epoch, uid)) return;
    }

    const saveBtn = $('#pf-save', root);
    if (saveBtn) saveBtn.disabled = true;
    try {
      const renamedPairs = impact.renamed.map(r => ({ id: r.id, prevName: r.prevName, nextName: r.nextName }));
      const existingQuickDefaults =
        state.profile?.quickDefaults && typeof state.profile.quickDefaults === 'object' && !Array.isArray(state.profile.quickDefaults)
          ? { ...state.profile.quickDefaults }
          : undefined;
      const rec = buildProfilePayload(existingQuickDefaults ? { ...p, quickDefaults: existingQuickDefaults } : p, nextMeals);

      if (!isAuthEpochCurrent(epoch, uid)) return;
      const recordRepository = await loadRecordRepository();
      if (!isAuthEpochCurrent(epoch, uid)) return;
      await recordRepository.upsert(uid, 'settings', 'profile', { profile: rec, updatedAt: rec.updatedAt });
      if (!isAuthEpochCurrent(epoch, uid)) return;

      state.profile = mergeSavedProfileState(state.profile, rec, p);
      if (renamedPairs.length && Array.isArray(state.todayFood)) {
        state.todayFood = state.todayFood.map(r => {
          const match = renamedPairs.find(pair => (r.mealId && r.mealId === pair.id) || normMealName(rawMealOf(r)) === normMealName(pair.prevName));
          return match ? { ...r, meal: match.nextName, mealId: match.id, meal_type: match.nextName } : r;
        });
        emit('todayFood');
      }
      emit('profile');
      window.dispatchEvent(new Event('trackme:data-change'));

      originalMeals = nextMeals.map(m => ({ ...m }));
      notifiedRenameKeys.clear();
      activeRenameToast?.dismiss?.();

      if (renamedPairs.length) {
        const moved = await syncRenamedMealsToFoodRecords(uid, renamedPairs);
        if (!isAuthEpochCurrent(epoch, uid)) return;
        renderMealUsageSummary();
        dirty = false;
        toast(moved > 0 ? `บันทึกแล้ว และย้ายประวัติอาหาร ${moved.toLocaleString()} รายการเรียบร้อย` : 'บันทึกแล้ว');
        return;
      }

      renderMealUsageSummary();
      dirty = false;
      toast('บันทึกแล้ว');
    } catch (error) {
      if (isAuthEpochCurrent(epoch, uid)) {
        toast('บันทึกไม่สำเร็จ: ' + error.message, 'err');
      }
    } finally {
      if (saveBtn?.isConnected) saveBtn.disabled = false;
    }
  });
}

export function buildProfilePayload(p = {}, meals = DEFAULT_MEALS, now = new Date()) {
  const rec = { ...p, meals, updatedAt: now };
  for (const k of Object.keys(rec)) {
    if (rec[k] === null || rec[k] === undefined) delete rec[k];
  }
  return rec;
}

export function mergeSavedProfileState(prevProfile, savedPayload, draftProfile = {}) {
  const next = { ...(prevProfile && typeof prevProfile === 'object' ? prevProfile : {}), ...savedPayload };
  if (draftProfile?.kcalOverride === null || draftProfile?.kcalOverride === undefined) {
    delete next.kcalOverride;
  }
  return next;
}
