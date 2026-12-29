import { gramsInUnit, RICE_PROFILES } from './foodConstants.js';

export function foodLogQuantity(item) {
  if (Number.isFinite(item.quantity) && item.quantity > 0) return item.quantity;
  const legacy = String(item.name || '').match(/\s×\s*(\d+(?:\.\d+)?)$/);
  return legacy ? Number(legacy[1]) : 1;
}

export const foodLogName = name => String(name || '').replace(/\s×\s*\d+(?:\.\d+)?$/, '');
export const fmtAmount = value => String(Number(Number(value).toFixed(2)));

export function foodLogPortion(item, presets = []) {
  if (Number.isFinite(item.weighedGrams) && Number.isFinite(item.edibleFraction)) {
    const edibleGrams = Number.isFinite(item.edibleGrams) ? item.edibleGrams : item.weighedGrams * item.edibleFraction;
    return `ชั่ง ${fmtAmount(item.weighedGrams)} g · ${fmtAmount(item.edibleFraction * 100)}% ≈ ${fmtAmount(edibleGrams)} g ที่กินได้`;
  }
  const quantity = foodLogQuantity(item);
  if (item.portionUnit === 'g') return `${fmtAmount(quantity)} g`;
  if (item.portionUnit === 'ml') return `${fmtAmount(quantity)} ml`;
  const inferredGrams = item.gramsPerUnit > 0 ? item.gramsPerUnit : (presets.find(p => p.name === foodLogName(item.name))?.gramsPerUnit || gramsInUnit(item.portionUnit));
  if (inferredGrams > 0) return `${fmtAmount(quantity * inferredGrams)} g`;
  if (item.portionUnit && item.portionUnit !== 'หน่วย') {
    if (/^\d/.test(item.portionUnit)) return quantity === 1 ? item.portionUnit : `×${fmtAmount(quantity)} (${item.portionUnit})`;
    return `${fmtAmount(quantity)} ${item.portionUnit}`;
  }
  return quantity === 1 ? '' : `จำนวน ×${fmtAmount(quantity)} หน่วย`;
}

export function unitNutritionFor(item, quantity = foodLogQuantity(item)) {
  const perUnit = key => quantity > 0 ? num(item[key]) / quantity : num(item[key]);
  if (item.unitNutrition && Number.isFinite(item.unitNutrition.calories)) return {
    calories: item.unitNutrition.calories,
    protein: item.unitNutrition.protein ?? perUnit('protein'), carbs: item.unitNutrition.carbs ?? perUnit('carbs'),
    fat: item.unitNutrition.fat ?? perUnit('fat'),
    sugar: item.unitNutrition.sugar ?? (item.sugar == null ? null : perUnit('sugar')),
    sodium: item.unitNutrition.sodium ?? (item.sodium == null ? null : perUnit('sodium'))
  };
  return {
    calories: perUnit('calories'), protein: perUnit('protein'), carbs: perUnit('carbs'), fat: perUnit('fat'),
    sugar: item.sugar == null ? null : perUnit('sugar'), sodium: item.sodium == null ? null : perUnit('sodium')
  };
}

const num = value => typeof value === 'number' ? value : 0;

export const canWeigh = base => Boolean(base && base.gramsPerUnit > 0 && !base.edibleFraction && !(base.unit === 'g' && base.gramsPerUnit === 1));

export const isGramUnitLabel = unit => /^\s*(?:\d+(?:\.\d+)?\s*)?(?:g|gram|grams|กรัม)\s*$/i.test(String(unit || '').trim());

export function defaultFoodInputMode(base) {
  if (!base) return 'unit';
  if (base.unit === 'g' && base.gramsPerUnit === 1) return 'grams';
  if (canWeigh(base) && (isGramUnitLabel(base.unit) || (Number.isFinite(base.defaultQuantity) && base.defaultQuantity >= 10))) return 'grams';
  return 'unit';
}

export function inferFoodInputMode(raw, base, inputMode = 'auto') {
  if (inputMode === 'grams' || inputMode === 'g') return 'grams';
  if (inputMode === 'unit') return 'unit';
  const def = defaultFoodInputMode(base);
  if (def === 'grams') return 'grams';
  if (raw !== null && Number.isFinite(raw) && raw > 0 && canWeigh(base) && raw >= Math.min(20, Math.max(12, base.gramsPerUnit * 0.25))) {
    return 'grams';
  }
  return 'unit';
}

export function foodQuantityFromInput(raw, base, inputMode = 'auto') {
  if (raw === null || !Number.isFinite(raw) || raw <= 0 || !canWeigh(base)) return raw;
  const resolved = inferFoodInputMode(raw, base, inputMode);
  return resolved === 'grams' ? raw / base.gramsPerUnit : raw;
}

const r1 = v => Math.round(v * 10) / 10;
const normFoodName = v => foodLogName(String(v || '').trim()).toLocaleLowerCase('th').replace(/\s+/g, ' ');

export function riceProfileFromName(name) {
  const value = String(name || '');
  if (/(?:ไรซ์เบอร์รี่|ไรซ์เบอรี่|rice[\s-]*berry)/i.test(value)) return 'riceberry';
  if (/(?:ข้าวกล้อง|กล้อง|ไรซ์|brown)/i.test(value)) return 'brown';
  return 'white';
}

export function calculateRiceAdjustment({
  shopNutrition,
  riceProfile = 'white',
  targetRiceGrams,
  sideCarbs = null,
  includedRice = true
}) {
  const original = {
    calories: shopNutrition?.calories,
    protein: shopNutrition?.protein,
    carbs: shopNutrition?.carbs,
    fat: shopNutrition?.fat
  };
  if (Object.values(original).some(value => !Number.isFinite(value) || value < 0)) {
    return { valid: false, error: 'โภชนาการจากร้านไม่ถูกต้อง', nutrition: original };
  }
  const profile = Object.hasOwn(RICE_PROFILES, riceProfile) ? RICE_PROFILES[riceProfile] : null;
  if (!profile || !Number.isFinite(targetRiceGrams) || targetRiceGrams < 0) {
    return { valid: false, error: 'ชนิดข้าวหรือน้ำหนักเป้าหมายไม่ถูกต้อง', nutrition: original };
  }
  if (!includedRice) {
    return { valid: true, nutrition: original, estimatedRiceGrams: null, additionalRiceGrams: 0, warning: '' };
  }
  if (sideCarbs !== null && (!Number.isFinite(sideCarbs) || sideCarbs < 0 || sideCarbs > original.carbs)) {
    return { valid: false, error: 'คาร์บจากกับข้าวต้องอยู่ระหว่าง 0 ถึงคาร์บรวมจากร้าน', nutrition: original };
  }
  if (original.carbs === 0) {
    return {
      valid: true,
      nutrition: original,
      estimatedRiceGrams: null,
      additionalRiceGrams: 0,
      warning: 'คาร์บจากร้านเป็น 0 จึงประมาณน้ำหนักข้าวไม่ได้ และจะไม่เพิ่มข้าว'
    };
  }

  const riceCarbs = original.carbs - (sideCarbs ?? 0);
  const estimatedRiceGrams = riceCarbs / profile.carbs * 100;
  const additionalRiceGrams = Math.max(0, targetRiceGrams - estimatedRiceGrams);
  const riceScale = additionalRiceGrams / 100;
  const warning = estimatedRiceGrams > targetRiceGrams
    ? `ข้าวที่ประเมินได้ ${r1(estimatedRiceGrams)} g สูงกว่าเป้าหมาย ${targetRiceGrams} g จึงไม่เพิ่มข้าว`
    : '';

  return {
    valid: true,
    nutrition: {
      calories: original.calories + riceScale * profile.calories,
      protein: original.protein + riceScale * profile.protein,
      carbs: original.carbs + riceScale * profile.carbs,
      fat: original.fat + riceScale * profile.fat
    },
    estimatedRiceGrams,
    additionalRiceGrams,
    warning
  };
}

export function hasFoodLibraryDefinitionChanged(prev, next) {
  if (!prev || !next) return false;
  const sameVal = (a, b) => (a ?? null) === (b ?? null);
  return (
    String(prev.name || '') !== String(next.name || '') ||
    String(prev.unit || '') !== String(next.unit || '') ||
    !sameVal(prev.gramsPerUnit, next.gramsPerUnit) ||
    !sameVal(prev.edibleFraction, next.edibleFraction) ||
    String(prev.edibleFractionSource || '') !== String(next.edibleFractionSource || '') ||
    !sameVal(prev.calories, next.calories) ||
    !sameVal(prev.protein, next.protein) ||
    !sameVal(prev.carbs, next.carbs) ||
    !sameVal(prev.fat, next.fat) ||
    !sameVal(prev.sugar, next.sugar) ||
    !sameVal(prev.sodium, next.sodium)
  );
}

export function matchesLibraryFoodRecord(item, updatedFood, previousFood = null) {
  if (!item || !updatedFood) return false;
  if (item.customFoodId && updatedFood.id) {
    return item.customFoodId === updatedFood.id;
  }
  if (!item.customFoodId && previousFood?.name) {
    if (normFoodName(item.name) !== normFoodName(previousFood.name)) return false;
    if (item.portionUnit && previousFood.unit && item.portionUnit !== previousFood.unit) return false;
    return true;
  }
  return false;
}

export function buildFoodRecordUpdatesFromLibrary(item, updatedFood, previousFood = null) {
  if (!matchesLibraryFoodRecord(item, updatedFood, previousFood)) return null;
  const unitNutrition = {
    calories: Number(updatedFood.calories) || 0,
    protein: Number(updatedFood.protein) || 0,
    carbs: Number(updatedFood.carbs) || 0,
    fat: Number(updatedFood.fat) || 0,
    sugar: updatedFood.sugar ?? null,
    sodium: updatedFood.sodium ?? null
  };
  const isGross = Number.isFinite(item.weighedGrams) && Number(updatedFood.edibleFraction) > 0 && Number(updatedFood.gramsPerUnit) > 0;
  const quantity = isGross
    ? item.weighedGrams * updatedFood.edibleFraction / updatedFood.gramsPerUnit
    : foodLogQuantity(item);
  const updates = {
    ...(updatedFood.id && { customFoodId: updatedFood.id }),
    name: foodLogName(updatedFood.name),
    quantity,
    portionUnit: isGross ? (item.portionUnit || updatedFood.unit || 'หน่วย') : (updatedFood.unit || 'หน่วย'),
    gramsPerUnit: isGross ? item.gramsPerUnit ?? null : (Number.isFinite(updatedFood.gramsPerUnit) ? updatedFood.gramsPerUnit : null),
    unitNutrition,
    calories: Math.round(unitNutrition.calories * quantity),
    protein: r1(unitNutrition.protein * quantity),
    carbs: r1(unitNutrition.carbs * quantity),
    fat: r1(unitNutrition.fat * quantity),
    sugar: unitNutrition.sugar === null ? null : r1(unitNutrition.sugar * quantity),
    sodium: unitNutrition.sodium === null ? null : Math.round(unitNutrition.sodium * quantity)
  };
  if (isGross) {
    updates.weighedGrams = item.weighedGrams;
    updates.edibleFraction = updatedFood.edibleFraction;
    updates.edibleGrams = item.weighedGrams * updatedFood.edibleFraction;
    updates.edibleUnitGrams = updatedFood.gramsPerUnit;
    updates.edibleFractionSource = updatedFood.edibleFractionSource || null;
  }
  return updates;
}

export const MEAL_PIE_PALETTE = ['#194971', '#4A90D4', '#2C6BA8', '#63A4DE', '#123552', '#5B9AD6', '#3B759F'];

export function getMealPiePalette() {
  return MEAL_PIE_PALETTE;
}

export function resolveRecordMealName(item, meals = []) {
  const list = (meals || [])
    .map(m => (typeof m === 'string' ? { id: m, name: m } : m))
    .filter(m => m?.name);
  const rawName = String(item?.meal ?? item?.meal_type ?? '').trim();
  if (rawName && list.some(m => m.name === rawName)) return rawName;
  if (item?.mealId) {
    const byId = list.find(m => m.id === item.mealId);
    if (byId?.name) return byId.name;
  }
  return rawName;
}

export function buildCustomFoodDeleteImpact(foodsToDelete = [], todayItems = []) {
  const targets = Array.isArray(foodsToDelete) ? foodsToDelete.filter(Boolean) : [foodsToDelete].filter(Boolean);
  const targetIds = new Set(targets.map(f => f.id).filter(Boolean));
  const norm = v => foodLogName(String(v || '').trim()).toLocaleLowerCase('th').replace(/\s+/g, ' ');
  const targetNames = new Set(targets.map(f => norm(f.name)).filter(Boolean));

  const favoriteNames = targets.filter(f => f.favorite === true).map(f => f.name).filter(Boolean);
  const matchedToday = (todayItems || []).filter(item =>
    (item?.customFoodId && targetIds.has(item.customFoodId))
    || (item?.name && targetNames.has(norm(item.name)))
  );

  const lines = [];
  if (favoriteNames.length) {
    lines.push(`• อยู่ใน “รายการโปรด” ${favoriteNames.length} เมนู — จะหายจากแถบทางลัดด่วนหน้าบันทึกอาหาร`);
  }
  if (matchedToday.length) {
    lines.push(`• มีบันทึกอาหารในวันที่เลือกใช้เมนูนี้อยู่ ${matchedToday.length} รายการ`);
  }
  lines.push('• รายการอาหารที่บันทึกไปแล้วจะไม่ถูกลบตาม แต่จะไม่สามารถซิงค์แก้ไขสารอาหารจากคลังอัตโนมัติในอนาคตได้');

  return {
    favoriteCount: favoriteNames.length,
    favoriteNames,
    todayUsageCount: matchedToday.length,
    lines
  };
}

export function buildMealCaloriePieData(items = [], meals = [], palette = MEAL_PIE_PALETTE) {
  const activePalette = Array.isArray(palette) && palette.length ? palette : MEAL_PIE_PALETTE;
  const knownNames = (meals || []).map(m => (typeof m === 'string' ? m : m?.name)).filter(Boolean);
  const buckets = new Map();
  for (const name of knownNames) buckets.set(name, { meal: name, kcal: 0, protein: 0, count: 0 });

  for (const item of items || []) {
    const rawMeal = resolveRecordMealName(item, meals) || 'มื้ออื่น ๆ';
    const key = buckets.has(rawMeal) ? rawMeal : 'มื้ออื่น ๆ';
    if (!buckets.has(key)) buckets.set(key, { meal: key, kcal: 0, protein: 0, count: 0 });
    const entry = buckets.get(key);
    entry.kcal += Math.max(0, Number(item?.calories) || 0);
    entry.protein += Math.max(0, Number(item?.protein) || 0);
    entry.count += 1;
  }

  const ordered = [...buckets.values()].filter(b => knownNames.includes(b.meal) || b.count > 0 || b.kcal > 0);
  const totalKcal = Math.round(ordered.reduce((sum, b) => sum + b.kcal, 0));
  const slices = ordered.map((b, idx) => {
    const kcal = Math.round(b.kcal);
    return {
      meal: b.meal,
      kcal,
      protein: Math.round(b.protein),
      count: b.count,
      pct: totalKcal > 0 ? Math.round((kcal / totalKcal) * 100) : 0,
      color: activePalette[idx % activePalette.length]
    };
  });
  return { totalKcal, slices };
}

export function buildFoodAdvice(totals = {}, targets = {}, { hasItems = true } = {}) {
  if (!hasItems) {
    return {
      status: 'neutral',
      headline: 'ยังไม่มีข้อมูลวันนี้',
      points: ['เพิ่มรายการอาหารมื้อแรกเพื่อดูการประเมินเทียบกับเป้าหมายประจำวัน']
    };
  }
  const kcal = Number(totals.kcal) || 0;
  const protein = Number(totals.protein) || 0;
  const carbs = Number(totals.carbs) || 0;
  const fat = Number(totals.fat) || 0;
  const sugar = Number(totals.sugar) || 0;
  const sodium = Number(totals.sodium) || 0;

  const tKcal = Math.max(1, Number(targets.kcal) || 1800);
  const tProtein = Math.max(1, Number(targets.protein) || 80);
  const tCarbs = Math.max(1, Number(targets.carbs) || 200);
  const tFat = Math.max(1, Number(targets.fat) || 60);

  const warnings = [];
  const positives = [];

  if (kcal < tKcal * 0.65) {
    warnings.push(`พลังงานยังค่อนข้างน้อย (${Math.round(kcal).toLocaleString()}/${Math.round(tKcal).toLocaleString()} kcal — ${Math.round((kcal / tKcal) * 100)}% ของเป้า)`);
  } else if (kcal > tKcal * 1.15) {
    warnings.push(`พลังงานเกินเป้า +${Math.round(kcal - tKcal).toLocaleString()} kcal (${Math.round((kcal / tKcal) * 100)}% ของเป้า)`);
  }

  if (protein < tProtein * 0.7) {
    warnings.push(`โปรตีนยังต่ำกว่าเป้า (${Math.round(protein)}/${Math.round(tProtein)} g) ลองเสริมเนื้อสัตว์ ไข่ เต้าหู้ หรือโปรตีนเสริม`);
  } else if (protein >= tProtein) {
    positives.push(`โปรตีนถึงเป้าแล้ว (${Math.round(protein)}/${Math.round(tProtein)} g)`);
  }

  if (carbs > tCarbs * 1.2) {
    warnings.push(`คาร์บเกินเป้า (${Math.round(carbs)}/${Math.round(tCarbs)} g)`);
  }
  if (fat > tFat * 1.2) {
    warnings.push(`ไขมันเกินเป้า (${Math.round(fat)}/${Math.round(tFat)} g)`);
  }
  if (sugar > 36) {
    warnings.push(`น้ำตาลสูง (${Math.round(sugar)} g — เกินเกณฑ์แนะนำ ~36 g/วัน)`);
  }
  if (sodium > 2300) {
    warnings.push(`โซเดียมสูง (${Math.round(sodium).toLocaleString()} mg — เกิน 2,300 mg/วัน)`);
  }

  if (warnings.length === 0) {
    const summaryPoint = positives[0] || `พลังงาน ${Math.round(kcal).toLocaleString()}/${Math.round(tKcal).toLocaleString()} kcal อยู่ในช่วงสมดุล`;
    return {
      status: 'ok',
      headline: 'ภาพรวมโภชนาการวันนี้อยู่ในเกณฑ์เหมาะสม',
      points: [summaryPoint, ...(sugar <= 24 && sodium <= 1800 ? ['น้ำตาลและโซเดียมอยู่ในระดับดี'] : [])]
    };
  }

  return {
    status: 'warn',
    headline: warnings.length >= 3 ? 'มีหลายจุดที่ควรปรับสมดุลวันนี้' : 'มีจุดที่ควรระวังเพิ่มเติม',
    points: [...warnings, ...positives]
  };
}

function diceCoefficient(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const bigramsA = new Map();
  for (let i = 0; i < a.length - 1; i++) {
    const g = a.slice(i, i + 2);
    bigramsA.set(g, (bigramsA.get(g) || 0) + 1);
  }
  let overlap = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const g = b.slice(i, i + 2);
    const cnt = bigramsA.get(g) || 0;
    if (cnt > 0) {
      overlap += 1;
      bigramsA.set(g, cnt - 1);
    }
  }
  return (2 * overlap) / (a.length - 1 + b.length - 1);
}

/**
 * ค้นหาเมนูที่ชื่อตรงกันหรือคล้ายกันในคลังอาหาร (สำหรับ Duplicate Food Handling WP3.3)
 */
export function findSimilarFoods(candidateName, library = [], { excludeId = null, threshold = 0.62 } = {}) {
  const target = normFoodName(candidateName);
  if (!target) return { exactMatches: [], similarMatches: [], allMatches: [] };
  const exactMatches = [];
  const similarMatches = [];
  const compact = s => s.replace(/[\s\-_()[\]·/]+/g, '');
  const targetCompact = compact(target);

  for (const entry of library || []) {
    if (!entry || (excludeId && entry.id === excludeId)) continue;
    const key = normFoodName(entry.name);
    if (!key) continue;
    if (key === target || compact(key) === targetCompact) {
      exactMatches.push({ food: entry, similarity: 1, matchType: 'exact' });
      continue;
    }
    const keyCompact = compact(key);
    const isSub = targetCompact.length >= 3 && keyCompact.length >= 3 && (keyCompact.includes(targetCompact) || targetCompact.includes(keyCompact));
    const sim = Math.max(diceCoefficient(target, key), diceCoefficient(targetCompact, keyCompact));
    if (isSub || sim >= threshold) {
      similarMatches.push({ food: entry, similarity: Math.max(sim, isSub ? 0.72 : 0), matchType: 'similar' });
    }
  }
  similarMatches.sort((a, b) => b.similarity - a.similarity || String(a.food.name || '').localeCompare(String(b.food.name || ''), 'th'));
  return {
    exactMatches,
    similarMatches,
    allMatches: [...exactMatches, ...similarMatches]
  };
}

/**
 * สรุปรายการอาหารแยกตามวันที่ (dedupe ด้วย record.id เพื่อป้องกัน Sync/Retry นับซ้ำ)
 */
export function buildFoodHistoryDateSummary(records = []) {
  const byDate = new Map();
  const seenIds = new Set();
  for (const rec of records || []) {
    if (!rec || !rec.date) continue;
    if (rec.id) {
      if (seenIds.has(rec.id)) continue;
      seenIds.add(rec.id);
    }
    const date = String(rec.date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const cur = byDate.get(date) || { date, count: 0, calories: 0, protein: 0, carbs: 0, fat: 0, sugar: 0, sodium: 0 };
    cur.count += 1;
    cur.calories += num(rec.calories);
    cur.protein += num(rec.protein);
    cur.carbs += num(rec.carbs);
    cur.fat += num(rec.fat);
    cur.sugar += num(rec.sugar);
    cur.sodium += num(rec.sodium);
    byDate.set(date, cur);
  }
  return byDate;
}
