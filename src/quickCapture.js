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

export function getFrequentFoods({ todayFood = [], customFoods = [], presets = [] } = {}, limit = 6) {
  const counts = new Map();
  for (const item of todayFood || []) {
    const name = String(item?.name || '').trim();
    if (!name) continue;
    const key = name.toLocaleLowerCase('th');
    counts.set(key, (counts.get(key) || 0) + 1);
  }

  const candidates = [];
  const seen = new Set();
  const pool = [...(customFoods || []), ...(presets || [])];
  for (const p of pool) {
    const name = String(p?.name || '').trim();
    if (!name) continue;
    const key = name.toLocaleLowerCase('th');
    if (seen.has(key)) continue;
    seen.add(key);
    const freq = counts.get(key) || 0;
    const favBoost = p.favorite === true ? 3 : 0;
    const customBoost = p.custom || p.id ? 1 : 0;
    if (freq > 0 || favBoost > 0 || customBoost > 0) {
      candidates.push({
        preset: p,
        name,
        score: freq * 4 + favBoost + customBoost
      });
    }
  }

  return candidates
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'th'))
    .slice(0, Math.max(1, limit))
    .map(entry => entry.preset);
}
