import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { actionToast } from './util.js';
import {
  analyzeMealChangeImpacts,
  buildMealRenameToastPayload,
  calcBody,
  detectMealRenameConflicts,
  findMealNameConflicts,
  findOrphanedMealGroups,
  getTargets,
  migrateMealCategoryEntries,
  planMealMigrationUpdates,
  summarizeMealCategoryUsage
} from './profile.js';

describe('TDEE calculations', () => {
  it('calculates Mifflin-St Jeor BMR, activity-adjusted TDEE, and BMI', () => {
    const profile = {
      sex: 'male',
      birthYear: new Date().getFullYear() - 30,
      heightCm: 170,
      weightKg: 70,
      activity: 'sedentary'
    };

    expect(calcBody(profile)).toMatchObject({
      w: 70,
      h: 170,
      age: 30,
      bmr: 1617.5,
      tdee: 1941,
      bmi: 70 / (1.7 ** 2)
    });
    expect(getTargets(profile)).toMatchObject({ kcal: 1941, source: 'profile' });
  });

  it('uses the fallback target when required measurements or a plausible age are missing', () => {
    expect(calcBody({ heightCm: 170, weightKg: 70 })).toBeNull();
    expect(calcBody({ birthYear: new Date().getFullYear() - 9, heightCm: 170, weightKg: 70 })).toBeNull();
    expect(getTargets(null)).toMatchObject({ kcal: 2000, source: 'default' });
  });
});

describe('meal migration & impact helpers', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('analyzes rename and removal impacts with matched record counts and date spans', () => {
    const prevMeals = [
      { id: 'breakfast', name: 'มื้อเช้า' },
      { id: 'lunch', name: 'มื้อกลางวัน' },
      { id: 'snack', name: 'มื้อว่าง' }
    ];
    const nextMeals = [
      { id: 'breakfast', name: 'มื้อเช้า' },
      { id: 'lunch', name: 'มื้อเที่ยง' }
    ];
    const foodRecords = [
      { id: 'f1', mealId: 'lunch', meal: 'มื้อกลางวัน', date: '2026-11-01', name: 'กะเพราไก่' },
      { id: 'f2', meal_type: 'มื้อกลางวัน', date: '2026-11-10', name: 'ก๋วยเตี๋ยว' },
      { id: 'f3', mealId: 'snack', meal: 'มื้อว่าง', date: '2026-11-05', name: 'โยเกิร์ต' }
    ];

    const impact = analyzeMealChangeImpacts(prevMeals, nextMeals, foodRecords);
    expect(impact.renamed).toHaveLength(1);
    expect(impact.renamed[0]).toMatchObject({
      id: 'lunch',
      prevName: 'มื้อกลางวัน',
      nextName: 'มื้อเที่ยง',
      matchCount: 2
    });
    expect(impact.totalRenameCount).toBe(2);
    expect(impact.removed).toHaveLength(1);
    expect(impact.removed[0]).toMatchObject({
      id: 'snack',
      name: 'มื้อว่าง',
      matchCount: 1
    });
  });

  it('migrates meal and meal_type properties for all historical entries matching old category name', () => {
    const entries = [
      { id: 'e1', meal_type: 'Lunch', name: 'Chicken Salad', calories: 350 },
      { id: 'e2', meal: 'Lunch', meal_type: 'Lunch', mealId: 'lunch', name: 'Soup', calories: 220 },
      { id: 'e3', meal: 'Dinner', meal_type: 'Dinner', mealId: 'dinner', name: 'Steak', calories: 500 }
    ];

    const migrated = migrateMealCategoryEntries(entries, {
      oldName: 'Lunch',
      newName: 'Noon',
      mealId: 'lunch'
    });

    expect(migrated.impactedCount).toBe(2);
    expect(migrated.entries[0]).toMatchObject({ id: 'e1', meal: 'Noon', meal_type: 'Noon', mealId: 'lunch' });
    expect(migrated.entries[1]).toMatchObject({ id: 'e2', meal: 'Noon', meal_type: 'Noon', mealId: 'lunch' });
    expect(migrated.entries[2]).toMatchObject({ id: 'e3', meal: 'Dinner', meal_type: 'Dinner', mealId: 'dinner' });
    expect(migrated.updates).toHaveLength(2);
  });

  it('automatically detects rename conflicts across ID mismatches, legacy aliases, and duplicate names', () => {
    const currentMeals = [
      { id: 'breakfast', name: 'Breakfast' },
      { id: 'lunch', name: 'Noon' },
      { id: 'dup', name: 'noon' }
    ];
    const foodRecords = [
      { id: 'r1', mealId: 'lunch', meal: 'Lunch', meal_type: 'Lunch', date: '2026-10-01', name: 'Pasta' },
      { id: 'r2', meal_type: 'Lunch', date: '2026-10-02', name: 'Bento' },
      { id: 'r3', meal: 'Other', date: '2026-10-03', name: 'Snack Bar' }
    ];

    const nameConflicts = findMealNameConflicts(currentMeals);
    expect(nameConflicts.hasConflicts).toBe(true);
    expect(nameConflicts.conflictingNames).toEqual(['Noon']);

    const report = detectMealRenameConflicts(currentMeals.slice(0, 2), foodRecords);
    expect(report.hasConflicts).toBe(true);
    expect(report.impactedCount).toBe(2);
    expect(report.autoResolvableUpdates).toEqual([
      { id: 'r1', meal: 'Noon', mealId: 'lunch', meal_type: 'Noon', prevMeal: 'Lunch', reason: 'id_mismatch', updateMealType: true },
      { id: 'r2', meal: 'Noon', mealId: 'lunch', meal_type: 'Noon', prevMeal: 'Lunch', reason: 'legacy_alias', updateMealType: true }
    ]);
    expect(report.remainingOrphans).toHaveLength(1);
    expect(report.remainingOrphans[0]).toMatchObject({ sourceLabel: 'Other', count: 1 });
  });

  it('groups orphaned มื้อกลางวัน / มื้ออื่น ๆ records and auto-suggests มื้อเที่ยง', () => {
    const currentMeals = [
      { id: 'breakfast', name: 'มื้อเช้า' },
      { id: 'lunch', name: 'มื้อเที่ยง' },
      { id: 'dinner', name: 'มื้อเย็น' }
    ];
    const foodRecords = [
      { id: 'f1', meal: 'มื้อกลางวัน', date: '2026-10-01', name: 'ข้าวมันไก่' },
      { id: 'f2', meal: 'มื้ออื่น ๆ', date: '2026-10-05', name: 'ข้าวหมูแดง' },
      { id: 'f3', mealId: 'breakfast', meal: 'มื้อเช้า', date: '2026-10-05', name: 'ไข่ต้ม' }
    ];

    const groups = findOrphanedMealGroups(currentMeals, foodRecords);
    expect(groups).toHaveLength(2);
    expect(groups.find(g => g.sourceLabel === 'มื้อกลางวัน')?.suggestedTargetId).toBe('lunch');
    expect(groups.find(g => g.sourceLabel === 'มื้ออื่น ๆ')?.suggestedTargetId).toBe('lunch');

    const updates = planMealMigrationUpdates(foodRecords, {
      mappings: { 'มื้อกลางวัน': 'lunch', 'มื้ออื่น ๆ': 'lunch' },
      currentMeals
    });
    expect(updates).toEqual([
      { id: 'f1', meal: 'มื้อเที่ยง', mealId: 'lunch', meal_type: 'มื้อเที่ยง', prevMeal: 'มื้อกลางวัน', updateMealType: true },
      { id: 'f2', meal: 'มื้อเที่ยง', mealId: 'lunch', meal_type: 'มื้อเที่ยง', prevMeal: 'มื้ออื่น ๆ', updateMealType: true }
    ]);
  });

  it('summarizes meal category log counts across mealId, current name, draft prevName, and unmatched logs', () => {
    const prevMeals = [
      { id: 'breakfast', name: 'มื้อเช้า' },
      { id: 'lunch', name: 'มื้อกลางวัน' },
      { id: 'dinner', name: 'มื้อเย็น' }
    ];
    const draftMeals = [
      { id: 'breakfast', name: 'มื้อเช้า' },
      { id: 'lunch', name: 'มื้อเที่ยง' },
      { id: 'dinner', name: 'มื้อเย็น' }
    ];
    const foodRecords = [
      { id: 'r1', mealId: 'breakfast', meal: 'มื้อเช้า', date: '2026-11-01' },
      { meal_type: 'มื้อกลางวัน', date: '2026-11-02' },
      { id: 'r3', mealId: 'lunch', meal: 'มื้อกลางวัน', date: '2026-11-04' },
      { id: 'r4', meal: 'มื้อเที่ยง', date: '2026-11-05' },
      { id: 'r5', meal: 'มื้ออื่น ๆ', date: '2026-11-06' }
    ];

    const summary = summarizeMealCategoryUsage(draftMeals, foodRecords, prevMeals);
    expect(summary.totalLogs).toBe(5);
    expect(summary.matchedTotal).toBe(4);
    expect(summary.unmatchedTotal).toBe(1);
    expect(summary.categories).toEqual([
      expect.objectContaining({ id: 'breakfast', name: 'มื้อเช้า', prevName: '', count: 1 }),
      expect.objectContaining({ id: 'lunch', name: 'มื้อเที่ยง', prevName: 'มื้อกลางวัน', count: 3 }),
      expect.objectContaining({ id: 'dinner', name: 'มื้อเย็น', prevName: '', count: 0 })
    ]);
  });

  it('builds explanatory rename migration toast payloads for matched and empty categories', () => {
    const withMatches = buildMealRenameToastPayload({
      prevName: 'มื้อกลางวัน',
      nextName: 'มื้อเที่ยง',
      matchCount: 12
    });
    expect(withMatches.title).toContain('มื้อกลางวัน');
    expect(withMatches.title).toContain('มื้อเที่ยง');
    expect(withMatches.message).toContain('12');
    expect(withMatches.message).toContain('อัปเดตชื่อมื้อในข้อมูลประวัติอาหารเก่า');
    expect(withMatches.actionText).toContain('12');

    const emptyMatches = buildMealRenameToastPayload({
      prevName: 'มื้อว่าง',
      nextName: 'ของว่าง',
      matchCount: 0
    });
    expect(emptyMatches.title).toContain('มื้อว่าง');
    expect(emptyMatches.title).toContain('ของว่าง');
    expect(emptyMatches.message).toContain('ยังไม่พบประวัติอาหารเดิม');
    expect(emptyMatches.actionText).toBe('บันทึกชื่อใหม่');
  });

  it('renders interactive actionToast with 44px action/cancel buttons and triggers callbacks once', () => {
    vi.useFakeTimers();
    const bodyChildren = [];
    const makeNode = tag => {
      const listeners = new Map();
      const actionBtn = { listeners: new Map(), addEventListener(t, fn) { this.listeners.set(t, fn); }, click() { this.listeners.get('click')?.(); } };
      const cancelBtn = { listeners: new Map(), addEventListener(t, fn) { this.listeners.set(t, fn); }, click() { this.listeners.get('click')?.(); } };
      return {
        tagName: tag.toUpperCase(),
        className: '',
        attrs: {},
        dataset: {},
        isConnected: false,
        offsetHeight: 72,
        style: { props: {}, setProperty(k, v) { this.props[k] = v; } },
        _innerHTML: '',
        setAttribute(k, v) { this.attrs[k] = String(v); },
        addEventListener(t, fn) { listeners.set(t, fn); },
        set innerHTML(html) { this._innerHTML = html; },
        get innerHTML() { return this._innerHTML; },
        querySelector(sel) {
          if (sel === '[data-toast-action]') return actionBtn;
          if (sel === '[data-toast-cancel]') return cancelBtn;
          return null;
        },
        remove() {
          this.isConnected = false;
          const idx = bodyChildren.indexOf(this);
          if (idx >= 0) bodyChildren.splice(idx, 1);
        }
      };
    };

    vi.stubGlobal('document', {
      body: {
        appendChild(node) {
          node.isConnected = true;
          bodyChildren.push(node);
          return node;
        }
      },
      createElement: tag => makeNode(tag)
    });

    const onAction = vi.fn();
    const onCancel = vi.fn();
    const t = actionToast({
      title: 'เปลี่ยนชื่อมื้อ',
      message: 'อัปเดตประวัติเก่า',
      actionText: 'ย้าย 3 รายการ',
      cancelText: 'ปิด',
      onAction,
      onCancel
    });

    expect(bodyChildren).toHaveLength(1);
    expect(t.el.attrs['data-tm-action-toast']).toBe('');
    expect(t.el.innerHTML).toContain('min-h-[44px]');
    expect(t.el.innerHTML).toContain('ย้าย 3 รายการ');

    t.el.querySelector('[data-toast-action]').click();
    t.el.querySelector('[data-toast-cancel]').click();
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    expect(bodyChildren).toHaveLength(0);
  });

  it('guards meal deletion and renames with usage summary, rename toast, impact dialogs, and automatic migration', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/profile.js'), 'utf8');
    expect(src).toContain('pf-meal-usage-summary');
    expect(src).toContain('pf-meal-usage-list');
    expect(src).toContain('summarizeMealCategoryUsage');
    expect(src).toContain('actionToast');
    expect(src).toContain('buildMealRenameToastPayload');
    expect(src).toContain('openMealOrganizerModal');
    expect(src).toContain('autoMigrateMealRenameConflicts');
    expect(src).toContain('noticeDialog');
    expect(src).toContain('ไม่สามารถลบ');
    expect(src).toContain('พบประวัติอาหารที่ได้รับผลกระทบ 0 รายการ');
    expect(src).toContain('ยืนยันการเปลี่ยนชื่อมื้ออาหาร?');
    expect(src).toContain('พบชื่อมื้ออาหารซ้ำกัน');
  });

  it('preserves quickDefaults and shared updatedAt when persisting nested V1 settings/profile', async () => {
    const src = readFileSync(resolve(process.cwd(), 'src/profile.js'), 'utf8');
    expect(src).toContain('existingQuickDefaults');
    expect(src).toContain("recordRepository.upsert(uid, 'settings', 'profile', { profile: rec, updatedAt: rec.updatedAt })");
    expect(src).toContain('if (!isAuthEpochCurrent(epoch, uid)) return;');

    const { buildProfilePayload } = await import('./profile.js');
    const { createRecordRepository } = await import('./repositories/recordRepository.js');
    const { SANITIZERS, unwrapProfileSetting } = await import('./schema.js');

    const savedAt = new Date('2026-12-28T11:00:00.000Z');
    const rec = buildProfilePayload({
      sex: 'female',
      birthYear: 1995,
      heightCm: 162,
      weightKg: 54,
      activity: 'moderate',
      adjust: -200,
      proteinPerKg: 1.6,
      fatPct: 25,
      quickDefaults: { expenseType: 'expense', foodMealId: 'breakfast', workoutType: 'pilates' }
    }, [{ id: 'breakfast', name: 'มื้อเช้า' }], savedAt);

    const db = new Map();
    const repo = createRecordRepository({
      async list() { return []; },
      async get(uid, col, id) { return db.get(`${uid}/${col}/${id}`) ?? null; },
      async create(uid, col, record) { db.set(`${uid}/${col}/${record.id}`, record); return record; },
      async upsert(uid, col, id, transform) {
        const current = db.get(`${uid}/${col}/${id}`) ?? null;
        const next = transform(current ? structuredClone(current) : null);
        db.set(`${uid}/${col}/${id}`, structuredClone(next));
        return structuredClone(next);
      },
      async update(uid, col, id, transform) {
        const current = db.get(`${uid}/${col}/${id}`);
        if (!current) throw Object.assign(new Error('not found'), { code: 'record_not_found' });
        const next = transform(structuredClone(current));
        db.set(`${uid}/${col}/${id}`, structuredClone(next));
        return structuredClone(next);
      },
      async delete(uid, col, id) { db.delete(`${uid}/${col}/${id}`); }
    });

    await repo.upsert('user-1', 'settings', 'profile', { profile: rec, updatedAt: rec.updatedAt });
    const stored = await repo.get('user-1', 'settings', 'profile');

    expect(stored.id).toBe('profile');
    expect(stored.schemaVersion).toBe('1.0');
    expect(stored.updatedAt).toBe(savedAt.toISOString());
    expect(stored.profile.updatedAt).toBe(savedAt.toISOString());
    expect(stored.profile.quickDefaults).toEqual({
      expenseType: 'expense',
      foodMealId: 'breakfast',
      workoutType: 'pilates'
    });

    // Both runtime unwrapProfileSetting and backup SANITIZERS.settings preserve all fields
    expect(unwrapProfileSetting(stored)).toMatchObject({
      sex: 'female',
      birthYear: 1995,
      heightCm: 162,
      weightKg: 54,
      activity: 'moderate',
      quickDefaults: { expenseType: 'expense', foodMealId: 'breakfast', workoutType: 'pilates' }
    });
    expect(SANITIZERS.settings(stored)).toMatchObject({
      sex: 'female',
      birthYear: 1995,
      heightCm: 162,
      weightKg: 54,
      activity: 'moderate',
      adjust: -200,
      proteinPerKg: 1.6,
      fatPct: 25,
      meals: [{ id: 'breakfast', name: 'มื้อเช้า' }],
      quickDefaults: { expenseType: 'expense', foodMealId: 'breakfast', workoutType: 'pilates' }
    });
  });

  it('clears stale kcalOverride from in-memory state.profile immediately when cleared to null', async () => {
    const { buildProfilePayload, getTargets, mergeSavedProfileState } = await import('./profile.js');
    const prevProfile = {
      sex: 'male',
      birthYear: new Date().getFullYear() - 30,
      heightCm: 170,
      weightKg: 70,
      activity: 'sedentary',
      adjust: -300,
      kcalOverride: 1500,
      proteinPerKg: 1.6,
      fatPct: 25,
      quickDefaults: { foodMealId: 'lunch' }
    };
    const clearedDraft = { ...prevProfile, kcalOverride: null };
    const savedPayload = buildProfilePayload(clearedDraft, [{ id: 'lunch', name: 'มื้อเที่ยง' }]);
    expect(savedPayload).not.toHaveProperty('kcalOverride');

    const nextState = mergeSavedProfileState(prevProfile, savedPayload, clearedDraft);
    expect(nextState).not.toHaveProperty('kcalOverride');
    expect(nextState.quickDefaults).toEqual({ foodMealId: 'lunch' });
    // TDEE for 30yo 170cm 70kg sedentary male is 1941; with adjust -300 => 1641 (NOT stale 1500)
    expect(getTargets(nextState).kcal).toBe(1641);

    // Keeping a valid override still preserves it
    const overrideDraft = { ...prevProfile, kcalOverride: 1750 };
    const overridePayload = buildProfilePayload(overrideDraft, [{ id: 'lunch', name: 'มื้อเที่ยง' }]);
    const nextOverrideState = mergeSavedProfileState(prevProfile, overridePayload, overrideDraft);
    expect(nextOverrideState.kcalOverride).toBe(1750);
    expect(getTargets(nextOverrideState).kcal).toBe(1750);
  });
});
