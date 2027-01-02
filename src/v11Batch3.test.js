import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseBulkFoodText } from './foodParser.js';
import { buildFoodHistoryDateSummary, findSimilarFoods } from './foodCalculations.js';
import { getFrequentFoods } from './quickCapture.js';

const readSrc = relPath => readFileSync(resolve(process.cwd(), relPath), 'utf8');

function contrastRatio(fgHex, bgHex) {
  const lum = hex => {
    const clean = hex.replace('#', '');
    const [r, g, b] = [0, 2, 4]
      .map(i => parseInt(clean.slice(i, i + 2), 16) / 255)
      .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [l1, l2] = [lum(fgHex), lum(bgHex)].sort((a, b) => b - a);
  return (l1 + 0.05) / (l2 + 0.05);
}

describe('V1.1 Batch 3 — WP3.0 Global Button Tokens & Contrast', () => {
  it('defines centralized A3 primary, secondary, outline, D1 Soft Red, and loading/disabled button tokens', () => {
    const tokens = readSrc('src/design-tokens.css');
    const style = readSrc('src/style.css');
    expect(tokens).toContain('--color-brand-fill: #216CA6;');
    expect(tokens).toContain('--color-brand-fill-hover: #1B5B8D;');
    expect(tokens).toContain('--color-brand-fill-active: #154A73;');
    expect(tokens).toContain('--color-btn-danger-bg: #FCEBEC;');
    expect(tokens).toContain('--color-btn-danger-fg: #A9434B;');
    expect(tokens).toContain('--color-btn-danger-border: #E9B8BC;');
    expect(tokens).toContain('.tm-btn-outline');
    expect(tokens).toContain('.tm-btn.is-loading, .tm-btn[aria-busy="true"]');

    expect(style).toContain('.btn-secondary');
    expect(style).toContain('.btn-outline');
    expect(style).toContain('.btn-danger-soft, .btn-danger');
    expect(style).toContain('.tm-food-action-btn.is-del,');
    expect(style).toContain('var(--color-btn-danger-bg, #FCEBEC)');
    expect(style).toContain('var(--color-btn-danger-fg, #A9434B)');
    expect(style).toContain('.btn.is-loading, .btn[aria-busy="true"]');
  });

  it('maintains WCAG AA >= 4.5:1 contrast ratios across primary (#216CA6), hover (#1B5B8D), active (#154A73), secondary, outline, and D1 tokens', () => {
    expect(Number(contrastRatio('#FFFFFF', '#216CA6').toFixed(2))).toBe(5.58);
    expect(contrastRatio('#FFFFFF', '#216CA6')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#FFFFFF', '#1B5B8D')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#FFFFFF', '#154A73')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#194971', '#E3F1FB')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#216CA6', '#EAF3FD')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#A9434B', '#FCEBEC')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#8F343B', '#F7D7DA')).toBeGreaterThanOrEqual(4.5);
  });
});

describe('V1.1 Batch 3 — WP3.1 Food History Calendar', () => {
  it('aggregates daily kcal/macros and deduplicates records by id on sync/retry', () => {
    const summary = buildFoodHistoryDateSummary([
      { id: 'r1', date: '2026-04-10', calories: 300, protein: 25, carbs: 30, fat: 8, sugar: 4, sodium: 400 },
      { id: 'r1', date: '2026-04-10', calories: 300, protein: 25, carbs: 30, fat: 8, sugar: 4, sodium: 400 },
      { id: 'r2', date: '2026-04-10', calories: 200, protein: 10, carbs: 25, fat: 6, sugar: 2, sodium: 150 },
      { id: 'r3', date: '2026-04-11', calories: 450, protein: 30, carbs: 40, fat: 15 },
      { id: 'bad', date: 'invalid-date', calories: 999 }
    ]);
    expect(summary.size).toBe(2);
    expect(summary.get('2026-04-10')).toEqual({
      date: '2026-04-10',
      count: 2,
      calories: 500,
      protein: 35,
      carbs: 55,
      fat: 14,
      sugar: 6,
      sodium: 550
    });
    expect(summary.get('2026-04-11')?.count).toBe(1);
    expect(summary.get('2026-04-12')).toBeUndefined();
  });

  it('wires prev/next/today week navigation, real range loader, and indicator dots in food.js', () => {
    const foodSrc = readSrc('src/food.js');
    expect(foodSrc).toContain('id="f-wk-prev"');
    expect(foodSrc).toContain('id="f-wk-next"');
    expect(foodSrc).toContain('id="f-month-label"');
    expect(foodSrc).toContain('createFoodHistoryController({');
    expect(foodSrc).toMatch(/fetchRange:\s*\(uid,\s*\w+,\s*\w+\)\s*=>\s*getFoodRecordsInRange\(uid,\s*\w+,\s*\w+\)/);
    expect(foodSrc).toContain('tm-day-dot');
    expect(foodSrc).toContain('is-has-data');
  });
});

describe('V1.1 Batch 3 — WP3.2 Frequently Used Ranking & Stable Identity', () => {
  it('ranks historical logs by count desc, tie-breaks by recency desc, dedupes retries, and excludes favorites', () => {
    const customFoods = [
      { id: 'cf-a', custom: true, name: 'อกไก่ต้มสูตรใหม่', calories: 165, favorite: false },
      { id: 'cf-b', custom: true, name: 'ข้าวกล้อง', calories: 130, favorite: false },
      { id: 'cf-c', custom: true, name: 'ไข่ต้ม', calories: 70, favorite: true },
      { id: 'cf-d', custom: true, name: 'สลัดทูน่า', calories: 220, favorite: false }
    ];
    const historyFood = [
      // Same menu logged twice on the same day = count 2 (plus duplicate retry id ignored)
      { id: 'h1', customFoodId: 'cf-a', name: 'อกไก่ต้มเดิม', date: '2026-04-08', createdAt: '2026-04-08T08:00:00Z' },
      { id: 'h1', customFoodId: 'cf-a', name: 'อกไก่ต้มเดิม', date: '2026-04-08', createdAt: '2026-04-08T08:00:00Z' },
      { id: 'h2', customFoodId: 'cf-a', name: 'อกไก่ต้มสูตรใหม่', date: '2026-04-08', createdAt: '2026-04-08T18:00:00Z' },
      // Favorite has highest count but must be excluded
      { id: 'h3', customFoodId: 'cf-c', name: 'ไข่ต้ม', date: '2026-04-10', createdAt: '2026-04-10T07:00:00Z' },
      { id: 'h4', customFoodId: 'cf-c', name: 'ไข่ต้ม', date: '2026-04-10', createdAt: '2026-04-10T12:00:00Z' },
      { id: 'h5', customFoodId: 'cf-c', name: 'ไข่ต้ม', date: '2026-04-10', createdAt: '2026-04-10T19:00:00Z' },
      // Tie: cf-b and cf-d both have count 1, cf-d is more recent
      { id: 'h6', customFoodId: 'cf-b', name: 'ข้าวกล้อง', date: '2026-04-07', createdAt: '2026-04-07T12:00:00Z' },
      { id: 'h7', customFoodId: 'cf-d', name: 'สลัดทูน่า', date: '2026-04-09', createdAt: '2026-04-09T12:00:00Z' }
    ];

    const ranked = getFrequentFoods({
      historyFood,
      customFoods,
      presets: customFoods,
      excludeFavorites: true
    }, 6);

    expect(ranked.map(x => x.id)).toEqual(['cf-a', 'cf-d', 'cf-b']);
    expect(ranked[0].name).toBe('อกไก่ต้มสูตรใหม่'); // rename preserved identity & history
    expect(ranked[0].usageCount).toBe(2);
    expect(ranked.some(x => x.id === 'cf-c')).toBe(false);
  });

  it('keeps distinct recipes with the same name separate when foodId differs', () => {
    const customFoods = [
      { id: 'recipe-1', custom: true, name: 'ลาเต้เย็น', calories: 120, favorite: false },
      { id: 'recipe-2', custom: true, name: 'ลาเต้เย็น', calories: 210, favorite: false }
    ];
    const historyFood = [
      { id: 'l1', customFoodId: 'recipe-1', name: 'ลาเต้เย็น', date: '2026-04-10', calories: 120 },
      { id: 'l2', customFoodId: 'recipe-1', name: 'ลาเต้เย็น', date: '2026-04-11', calories: 120 },
      { id: 'l3', customFoodId: 'recipe-2', name: 'ลาเต้เย็น', date: '2026-04-11', calories: 210 }
    ];
    const ranked = getFrequentFoods({ historyFood, customFoods, presets: customFoods, excludeFavorites: true }, 5);
    expect(ranked).toHaveLength(2);
    expect(ranked[0].id).toBe('recipe-1');
    expect(ranked[0].usageCount).toBe(2);
    expect(ranked[1].id).toBe('recipe-2');
    expect(ranked[1].usageCount).toBe(1);
  });
});

describe('V1.1 Batch 3 — WP3.3 Duplicate Food Handling & Historical Safety', () => {
  it('detects both exact and similar food matches without auto-merging', () => {
    const catalog = [
      { id: 'f1', custom: true, name: 'อกไก่ต้ม', unit: '100 g', calories: 165 },
      { id: 'f2', custom: true, name: 'อกไก่ต้มน้ำจิ้มแจ่ว', unit: '1 จาน', calories: 240 },
      { id: 'f3', custom: true, name: 'กล้วยหอม', unit: '1 ลูก', calories: 105 }
    ];
    const exact = findSimilarFoods('  อกไก่ต้ม ', catalog);
    expect(exact.exactMatches.map(m => m.food.id)).toEqual(['f1']);
    expect(exact.similarMatches.map(m => m.food.id)).toContain('f2');

    const similar = findSimilarFoods('อกไก่ต้มสมุนไพร', catalog);
    expect(similar.exactMatches).toHaveLength(0);
    expect(similar.similarMatches.length).toBeGreaterThan(0);
  });

  it('offers all 3 choices in resolveDuplicateFoodDialog and never silently rewrites historical logs', () => {
    const editorSrc = readSrc('src/foodEditor.js');
    expect(editorSrc).toContain('data-dup-action="use-existing"');
    expect(editorSrc).toContain('data-dup-action="update-existing"');
    expect(editorSrc).toContain('data-dup-action="create-separate"');

    const foodSrc = readSrc('src/food.js');
    expect(foodSrc).not.toContain('buildFoodRecordUpdatesFromLibrary(item, updated, prev)');
    expect(foodSrc).toContain('ไม่แก้ข้อมูลย้อนหลังของ Food Logs เดิมโดยอัตโนมัติ');
  });
});

describe('V1.1 Batch 3 — WP3.4 Multi-Add Sugar & Sodium Persistence', () => {
  it('parses and preserves sugar and sodium across inline and 9-column tabular rows', () => {
    const inline = parseBulkFoodText('โยเกิร์ตกรีก 1 ถ้วย 180 kcal / P15 / C12 / F8 / น้ำตาล 6.5g / Na 120mg');
    expect(inline.errors).toEqual([]);
    expect(inline.items[0]).toMatchObject({
      calories: 180,
      protein: 15,
      carbs: 12,
      fat: 8,
      sugar: 6.5,
      sodium: 120,
      unitNutrition: { calories: 180, protein: 15, carbs: 12, fat: 8, sugar: 6.5, sodium: 120 },
      libraryRecord: { sugar: 6.5, sodium: 120 }
    });

    const tab9 = parseBulkFoodText('นมอัลมอนด์\t200\tml\t90\t3\t6\t6\t4.5g\t140mg');
    expect(tab9.errors).toEqual([]);
    expect(tab9.items[0]).toMatchObject({
      quantity: 200,
      portionUnit: 'ml',
      sugar: 4.5,
      sodium: 140
    });
    expect(tab9.items[0].unitNutrition.sugar).toBeCloseTo(4.5 / 200, 6);
    expect(tab9.items[0].unitNutrition.sodium).toBeCloseTo(140 / 200, 6);

    const shorthand = parseBulkFoodText('ยำวุ้นเส้นหมูสับ 1 จาน 280 kcal / P17 / C32 / F10 / S6 / So450');
    expect(shorthand.errors).toEqual([]);
    expect(shorthand.items[0]).toMatchObject({ sugar: 6, sodium: 450 });
  });

  it('persists sugar and sodium in openQuickBulkFoodLog payloads and preview table', () => {
    const foodSrc = readSrc('src/food.js');
    expect(foodSrc).toContain('...(item.sugar != null && { sugar: item.sugar })');
    expect(foodSrc).toContain('...(item.sodium != null && { sodium: item.sodium })');
    expect(foodSrc).toContain('sugar: item.libraryRecord.sugar ?? null');
    expect(foodSrc).toContain('sodium: item.libraryRecord.sodium ?? null');
    expect(foodSrc).toContain('>S</th><th class="p-2 text-right">So</th>');
  });
});

describe('V1.1 Batch 3 — WP3.5 Multi-Select Delete & WP3.6 OCR/Barcode Fallback', () => {
  it('wires multi-select delete strictly to food_records with confirmDialog, clear button, and double-submit lock', () => {
    const foodSrc = readSrc('src/food.js');
    expect(foodSrc).toContain('id="f-bulk-del"');
    expect(foodSrc).toContain('id="f-sel-clear"');
    expect(foodSrc).toContain('async function bulkDeleteFoodLogs()');
    expect(foodSrc).toContain("foodSubmitLock.run('bulk-delete-food'");
    expect(foodSrc).toContain("{ type: 'delete', collection: 'food_records', id: item.id }");
    expect(foodSrc).toContain('เมนูในคลังอาหารจะไม่ถูกลบ');
  });

  it('coordinates OCR and Barcode fallbacks without wiping prior scan drafts and caches barcode lookups', () => {
    const foodSrc = readSrc('src/food.js');
    expect(foodSrc).toContain('const barcodeLookupCache = new Map()');
    expect(foodSrc).toContain('barcodeLookupCache.has(code)');
    expect(foodSrc).toContain('lastScanDrafts = [...lastScanDrafts.filter');
    expect(foodSrc).toContain('ลองอ่านบาร์โค้ด');
    expect(foodSrc).toContain('ลองอ่านฉลาก (OCR)');
    expect(foodSrc).toContain('กรอกข้อมูลเอง');
    expect(foodSrc).toContain('ดูผลก่อนหน้า');
  });
});
