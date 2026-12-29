import { state } from './state.js';

const QUICK_DEFAULTS_PREFIX = 'trackme_quick_defaults:v1:';

const VALID_EXPENSE_TYPES = new Set(['expense', 'income']);
const VALID_WORKOUT_TYPES = new Set(['walk', 'upper', 'lower', 'full', 'pilates', 'stretch', 'other']);
const VALID_REMIND_KINDS = new Set(['สัตว์เลี้ยง', 'เปลี่ยนของ', 'เอกสาร/ประกัน/ภาษี', 'นัดหมาย/อื่น ๆ']);

export function sanitizeQuickDefaults(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const out = {};
  if (VALID_EXPENSE_TYPES.has(raw.expenseType)) out.expenseType = raw.expenseType;
  if (typeof raw.expenseCategory === 'string' && raw.expenseCategory.trim()) {
    out.expenseCategory = raw.expenseCategory.trim().slice(0, 60);
  }
  if (typeof raw.incomeCategory === 'string' && raw.incomeCategory.trim()) {
    out.incomeCategory = raw.incomeCategory.trim().slice(0, 60);
  }
  if (typeof raw.foodMealId === 'string' && /^[\w-]{1,40}$/.test(raw.foodMealId)) {
    out.foodMealId = raw.foodMealId;
  }
  if (VALID_WORKOUT_TYPES.has(raw.workoutType)) out.workoutType = raw.workoutType;
  if (VALID_REMIND_KINDS.has(raw.remindKind)) out.remindKind = raw.remindKind;
  if (Number.isInteger(raw.remindDays) && raw.remindDays >= -1 && raw.remindDays <= 365) {
    out.remindDays = raw.remindDays;
  }
  return out;
}

export function readQuickDefaults(uid = state.uid) {
  let local = null;
  if (uid && typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(QUICK_DEFAULTS_PREFIX + uid);
      if (raw) local = JSON.parse(raw);
    } catch {
      local = null;
    }
  }
  const profileDefaults = state.profile?.quickDefaults || null;
  return {
    ...sanitizeQuickDefaults(profileDefaults),
    ...sanitizeQuickDefaults(local)
  };
}

export function saveQuickDefaults(uid = state.uid, patch = {}) {
  if (!uid || !patch || typeof patch !== 'object') return {};
  const merged = sanitizeQuickDefaults({
    ...readQuickDefaults(uid),
    ...patch
  });
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(QUICK_DEFAULTS_PREFIX + uid, JSON.stringify(merged));
    } catch {}
  }
  return merged;
}

export function suggestDefaultMealId(meals = [], defaults = null, now = new Date()) {
  if (!Array.isArray(meals) || !meals.length) return '';
  const preferred = defaults?.foodMealId;
  if (preferred && meals.some(m => m.id === preferred)) return preferred;

  const hour = now instanceof Date && !Number.isNaN(now.getTime()) ? now.getHours() : 12;
  const matcher = hour < 10
    ? /เช้า|morning|breakfast/i
    : hour < 14
      ? /กลางวัน|เที่ยง|lunch/i
      : hour < 17
        ? /บ่าย|ว่าง|snack/i
        : /เย็น|ค่ำ|dinner/i;
  const hit = meals.find(m => matcher.test(String(m?.name || '')));
  return hit?.id || meals[0]?.id || '';
}

export function getFrequentExpenses(expenses = [], limit = 6) {
  const groups = new Map();
  const list = Array.isArray(expenses) ? expenses : [];
  list.forEach((rec, index) => {
    if (!rec || rec.type === 'transfer') return;
    const type = rec.type === 'income' ? 'income' : 'expense';
    const amount = Number(rec.amount);
    if (!Number.isFinite(amount) || amount <= 0) return;
    const category = String(rec.category || (type === 'income' ? 'โอนเข้า/คืนเงิน' : 'อาหาร')).trim();
    const merchant = String(rec.merchant || '').trim();
    const note = String(rec.note || '').trim();
    const title = merchant || note || category;
    const key = `${type}|${category}|${title.toLowerCase()}`;
    const prev = groups.get(key);
    const recencyWeight = Math.max(0, 60 - index) * 0.04;
    if (!prev) {
      groups.set(key, {
        key,
        type,
        amount: Math.round(amount * 100) / 100,
        category,
        merchant,
        note,
        label: title,
        count: 1,
        score: 2 + recencyWeight,
        latestDate: String(rec.date || '')
      });
    } else {
      prev.count += 1;
      prev.score += 2 + recencyWeight;
      if (String(rec.date || '') >= prev.latestDate) {
        prev.latestDate = String(rec.date || '');
        prev.amount = Math.round(amount * 100) / 100;
        if (merchant) prev.merchant = merchant;
        if (note) prev.note = note;
      }
    }
  });

  return [...groups.values()]
    .sort((a, b) => b.score - a.score || b.latestDate.localeCompare(a.latestDate))
    .slice(0, Math.max(1, limit));
}

function recordTimestampMs(rec) {
  const c = rec?.createdAt;
  if (typeof c === 'number' && Number.isFinite(c)) return c;
  if (c instanceof Date && !Number.isNaN(c.getTime())) return c.getTime();
  if (c && typeof c.toDate === 'function') {
    const d = c.toDate();
    if (d instanceof Date && !Number.isNaN(d.getTime())) return d.getTime();
  }
  if (typeof c === 'string') {
    const t = Date.parse(c);
    if (Number.isFinite(t)) return t;
  }
  const dateStr = String(rec?.date || '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const t = Date.parse(`${dateStr}T12:00:00Z`);
    if (Number.isFinite(t)) return t;
  }
  return 0;
}

const normFoodIdentity = v => String(v || '').replace(/\s×\s*\d+(?:\.\d+)?$/, '').trim().toLocaleLowerCase('th').replace(/\s+/g, ' ');

export function getFrequentFoods({
  historyFood = [],
  todayFood = [],
  customFoods = [],
  presets = [],
  excludeFavorites = false,
  excludedIds = null,
  excludedNames = null
} = {}, limit = 6) {
  const pool = [...(customFoods || []), ...(presets || [])];
  const presetById = new Map();
  const presetByName = new Map();
  for (const p of pool) {
    if (p?.id && !presetById.has(p.id)) presetById.set(p.id, p);
    const nameKey = normFoodIdentity(p?.name);
    if (nameKey && !presetByName.has(nameKey)) presetByName.set(nameKey, p);
  }

  // Combine historyFood + todayFood, deduplicating by record id so Sync/Retry never double-counts
  const seenRecordIds = new Set();
  const usageByKey = new Map();
  const combinedLogs = [...(historyFood || []), ...(todayFood || [])];
  for (const item of combinedLogs) {
    if (!item) continue;
    if (item.id) {
      if (seenRecordIds.has(item.id)) continue;
      seenRecordIds.add(item.id);
    }
    const rawName = String(item.name || '').replace(/\s×\s*\d+(?:\.\d+)?$/, '').trim();
    const nameKey = normFoodIdentity(rawName);
    const stableId = item.customFoodId || item.foodId || '';
    if (!stableId && !nameKey) continue;
    const identityKey = stableId ? `id:${stableId}` : `name:${nameKey}`;
    const ts = recordTimestampMs(item);
    const dateKey = String(item.date || '');
    const prev = usageByKey.get(identityKey);
    if (!prev) {
      usageByKey.set(identityKey, {
        identityKey,
        stableId,
        nameKey,
        sample: item,
        count: 1,
        lastUsedAt: ts,
        lastDate: dateKey
      });
    } else {
      prev.count += 1;
      if (ts > prev.lastUsedAt || (ts === prev.lastUsedAt && dateKey > prev.lastDate)) {
        prev.lastUsedAt = ts;
        prev.lastDate = dateKey;
        prev.sample = item;
      }
    }
  }

  const isExcluded = (preset, nameKey) => {
    if (excludeFavorites && preset?.favorite === true) return true;
    if (excludedIds && preset?.id && excludedIds.has(preset.id)) return true;
    if (excludedNames && nameKey && excludedNames.has(nameKey)) return true;
    return false;
  };

  // Real historical frequency entries first (strict count desc, then lastUsedAt desc)
  const rankedFromHistory = [];
  const usedPresetIds = new Set();
  const usedNameKeys = new Set();
  for (const entry of usageByKey.values()) {
    const matched = (entry.stableId && presetById.get(entry.stableId)) || presetByName.get(entry.nameKey) || null;
    const preset = matched || {
      id: entry.stableId || `hist:${entry.nameKey}`,
      foodId: entry.stableId || null,
      custom: Boolean(entry.stableId && presetById.has(entry.stableId)),
      name: String(entry.sample?.name || '').replace(/\s×\s*\d+(?:\.\d+)?$/, '').trim(),
      unit: entry.sample?.portionUnit || 'หน่วย',
      gramsPerUnit: Number.isFinite(entry.sample?.gramsPerUnit) ? entry.sample.gramsPerUnit : null,
      defaultQuantity: 1,
      calories: Math.round(Number(entry.sample?.unitNutrition?.calories ?? entry.sample?.calories) || 0),
      protein: Number(entry.sample?.unitNutrition?.protein ?? entry.sample?.protein) || 0,
      carbs: Number(entry.sample?.unitNutrition?.carbs ?? entry.sample?.carbs) || 0,
      fat: Number(entry.sample?.unitNutrition?.fat ?? entry.sample?.fat) || 0,
      sugar: entry.sample?.unitNutrition?.sugar ?? entry.sample?.sugar ?? null,
      sodium: entry.sample?.unitNutrition?.sodium ?? entry.sample?.sodium ?? null,
      favorite: false
    };
    const pNameKey = normFoodIdentity(preset.name);
    if (isExcluded(preset, pNameKey) || (entry.nameKey && excludedNames?.has(entry.nameKey))) continue;
    if (preset.id) usedPresetIds.add(preset.id);
    if (pNameKey) usedNameKeys.add(pNameKey);
    rankedFromHistory.push({
      preset: { ...preset, usageCount: entry.count, lastUsedAt: entry.lastUsedAt },
      name: preset.name,
      count: entry.count,
      lastUsedAt: entry.lastUsedAt,
      lastDate: entry.lastDate
    });
  }

  rankedFromHistory.sort((a, b) =>
    b.count - a.count
    || b.lastUsedAt - a.lastUsedAt
    || b.lastDate.localeCompare(a.lastDate)
    || a.name.localeCompare(b.name, 'th')
  );

  if (rankedFromHistory.length >= limit || (historyFood && historyFood.length > 0)) {
    return rankedFromHistory.slice(0, Math.max(1, limit)).map(e => e.preset);
  }

  // Backward-compatible fallback when caller has no historical food logs yet
  const fallback = [];
  for (const p of pool) {
    const name = String(p?.name || '').trim();
    const nameKey = normFoodIdentity(name);
    if (!name || usedNameKeys.has(nameKey) || (p.id && usedPresetIds.has(p.id))) continue;
    if (isExcluded(p, nameKey)) continue;
    usedNameKeys.add(nameKey);
    if (p.id) usedPresetIds.add(p.id);
    const favBoost = p.favorite === true ? 3 : 0;
    const customBoost = p.custom || p.id ? 1 : 0;
    if (favBoost > 0 || customBoost > 0) {
      fallback.push({ preset: p, name, score: favBoost + customBoost });
    }
  }
  fallback.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'th'));

  return [
    ...rankedFromHistory.map(e => e.preset),
    ...fallback.map(e => e.preset)
  ].slice(0, Math.max(1, limit));
}
