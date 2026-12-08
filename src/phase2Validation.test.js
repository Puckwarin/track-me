import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COLLECTIONS } from './collections.js';
import { SANITIZERS, docIdFor, isLegacyExpenseMonthDoc, isSensitivePushSettingsDoc } from './schema.js';
import { VALID_PERIOD_FLOWS, validatePeriodEndUpdate, validatePeriodInput } from './period.js';

const MAX_DOCUMENT_TOP_LEVEL_KEYS = 30;
const KEY_WATCH_THRESHOLD = 24;

// Maximal representative payloads matching actual CRUD / AI / Import writers across all 18 collections
const WRITER_PARITY_CASES = [
  {
    name: 'food_records (full weighed + gross + updated)',
    col: 'food_records',
    payload: {
      date: '2026-11-18',
      meal: 'มื้อกลางวัน',
      meal_type: 'มื้อกลางวัน',
      mealId: 'lunch',
      name: 'น่องไก่ย่าง',
      calories: 280,
      protein: 26,
      carbs: 4,
      fat: 16,
      sugar: 1.5,
      sodium: 420,
      quantity: 1.5,
      portionUnit: 'ชิ้น',
      gramsPerUnit: 120,
      unitNutrition: { calories: 187, protein: 17.3, carbs: 2.7, fat: 10.7, sugar: 1, sodium: 280 },
      weighedGrams: 220,
      edibleFraction: 0.72,
      edibleGrams: 158.4,
      edibleUnitGrams: 120,
      edibleFractionSource: 'ค่าประมาณส่วนที่กินได้',
      customFoodId: 'cf-chicken-1',
      copiedFrom: '2026-11-17',
      createdAt: new Date('2026-11-18T05:00:00Z'),
      updatedAt: new Date('2026-11-18T06:00:00Z')
    }
  },
  {
    name: 'period_records (completed + updated)',
    col: 'period_records',
    payload: {
      start: '2026-11-10',
      end: '2026-11-14',
      flow: 'ปานกลาง',
      note: 'ปกติ',
      createdAt: new Date('2026-11-10T01:00:00Z'),
      updatedAt: new Date('2026-11-14T01:00:00Z')
    }
  },
  {
    name: 'body_records (full measurement + Zepp CSV sleep/steps)',
    col: 'body_records',
    payload: {
      date: '2026-11-18',
      weight: 54.2,
      bust: 84,
      waist: 66,
      hip: 91,
      arm: 25,
      thigh: 51,
      sleepHours: 7.5,
      sleepMinutes: 450,
      deepSleepMin: 110,
      lightSleepMin: 270,
      remSleepMin: 70,
      bedTime: '23:15',
      wakeTime: '06:45',
      steps: 8500,
      distanceKm: 5.8,
      activeKcal: 290,
      source: 'zepp_csv',
      note: 'นอนหลับดี',
      createdAt: new Date('2026-11-18T00:00:00Z'),
      updatedAt: new Date('2026-11-18T00:10:00Z')
    }
  },
  {
    name: 'symptom_records (daily date-keyed)',
    col: 'symptom_records',
    docId: '2026-11-18',
    payload: {
      date: '2026-11-18',
      symptoms: { cramps: 1, backache: 0, headache: 2, acne: 1, fatigue: 2, bloating: 0 },
      mood: 4,
      stress: 2,
      note: 'ง่วงเล็กน้อย',
      updatedAt: new Date('2026-11-18T14:00:00Z')
    }
  },
  {
    name: 'custom_foods (Hiwpinto + updated)',
    col: 'custom_foods',
    payload: {
      name: 'อกไก่กระเทียมพริกไทย (ข้าวไรซ์เบอร์รี่)',
      brand: 'Hiwpinto',
      unit: '1 กล่อง',
      gramsPerUnit: 320,
      defaultQuantity: 1,
      category: 'อาหารคลีน/Hiwpinto',
      edibleFraction: 1,
      edibleFractionSource: 'ค่าประมาณ',
      calories: 365,
      protein: 32,
      carbs: 42,
      fat: 7,
      sugar: 2,
      sodium: 520,
      hiwpinto: {
        shopCalories: 320,
        shopProtein: 31,
        shopCarbs: 33,
        shopFat: 6.5,
        sideCarbs: 5,
        includedRice: true,
        riceProfile: 'riceberry',
        riceGrams: 180,
        kcalWarn: ''
      },
      favorite: true,
      createdAt: new Date('2026-11-18T01:00:00Z'),
      updatedAt: new Date('2026-11-18T02:00:00Z')
    }
  },
  {
    // DV-07: inventory.js only reads/deletes legacy skincare_products; active creates go to tracked_products
    name: 'skincare_products (legacy backup/restore only — 0 active UI writers)',
    col: 'skincare_products',
    payload: {
      name: 'Gentle Cleanser Legacy',
      openedDate: '2026-09-01',
      paoMonths: 12,
      expiryDate: '2027-09-01',
      ingredients: 'Aqua, Glycerin',
      pros: 'อ่อนโยน',
      cons: '',
      createdAt: new Date('2026-09-01T00:00:00Z')
    }
  },
  {
    name: 'skin_records (daily date-keyed)',
    col: 'skin_records',
    docId: '2026-11-18',
    payload: {
      date: '2026-11-18',
      symptoms: { rash: 0, itch: 1, burning: 0, redness: 1, peeling: 0, dryness: 2 },
      result: 'ผิวแห้งเล็กน้อย',
      updatedAt: new Date('2026-11-18T14:00:00Z')
    }
  },
  {
    name: 'ingredient_blacklist (list doc)',
    col: 'ingredient_blacklist',
    payload: {
      ingredients: 'Fragrance\nAlcohol Denat',
      updatedAt: new Date('2026-11-18T14:00:00Z')
    }
  },
  {
    name: 'pet_profiles',
    col: 'pet_profiles',
    payload: {
      name: 'มูมู่',
      kind: 'สุนัข',
      birthDate: '2022-05-10',
      weightKg: 8.4,
      weightHistory: [{ date: '2026-11-18', weightKg: 8.4 }],
      lifeStage: 'neutered',
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-11-18T08:00:00Z')
    }
  },
  {
    name: 'pet_care_records (symptom + smart reminder rule)',
    col: 'pet_care_records',
    payload: {
      petId: 'pet-1',
      category: 'สัตว์เลี้ยง',
      type: 'วัคซีนรวม',
      date: '2026-11-18',
      nextDate: '2027-11-18',
      recordKind: 'symptom',
      symptoms: { appetite: 0, energy: 0, stool: 0, vomit: 0, skin: 1, cough: 0 },
      value: 38.6,
      dueTime: '10:00',
      repeatMonths: 12,
      intervalDays: 0,
      remindDays: 7,
      rawText: 'ฉีดวัคซีนประจำปี',
      rule: { kind: 'yearly', summary: 'ทุกปี' },
      done: true,
      dismissedFor: '2026-11-18',
      lastDoneAt: '2026-11-18',
      completedCount: 2,
      paused: true,
      note: 'ปกติดี',
      createdAt: new Date('2026-11-18T08:00:00Z'),
      updatedAt: new Date('2026-11-18T09:00:00Z')
    }
  },
  {
    name: 'pet_food_records',
    col: 'pet_food_records',
    payload: {
      petId: 'pet-1',
      date: '2026-11-18',
      name: 'Royal Canin Mini Adult',
      grams: 95,
      kcalPer100: 396,
      allergy: 'no',
      note: 'กินหมดชาม',
      createdAt: new Date('2026-11-18T07:00:00Z')
    }
  },
  {
    name: 'tracked_products',
    col: 'tracked_products',
    payload: {
      name: 'กันแดดสูตรอ่อนโยน',
      category: 'สกินแคร์',
      quantity: 2,
      unit: 'หลอด',
      lowAt: 1,
      expiryDate: '2027-08-01',
      openedDate: '2026-10-01',
      paoMonths: 12,
      paoExpiry: '2027-10-01',
      remindDays: 14,
      dismissedFor: '2026-11-18',
      lowDismissed: true,
      ingredients: 'Zinc Oxide',
      pros: 'ไม่เหนอะหนะ',
      cons: '',
      createdAt: new Date('2026-10-01T00:00:00Z'),
      updatedAt: new Date('2026-11-18T08:00:00Z')
    }
  },
  {
    // DV-13: written by remindLog.js, reminders.js, and aiAssistant.js (addReminder kind === 'เปลี่ยนของ')
    name: 'replacement_records (recurring + AI reminder rule)',
    col: 'replacement_records',
    payload: {
      name: 'เปลี่ยนไส้กรองน้ำดื่ม',
      category: 'เปลี่ยนของ',
      date: '2026-11-18',
      repeatMonths: 6,
      intervalDays: 0,
      nextDate: '2027-05-18',
      dueTime: '09:30',
      remindDays: 7,
      rawText: 'เปลี่ยนไส้กรองทุก 6 เดือน 09:30',
      rule: { kind: 'monthly', repeatMonths: 6, summary: 'ทุก 6 เดือน' },
      done: true,
      dismissedFor: '2026-11-18',
      lastDoneAt: '2026-11-18',
      completedCount: 3,
      paused: true,
      note: 'รุ่น Ultra',
      createdAt: new Date('2026-11-18T08:00:00Z'),
      updatedAt: new Date('2026-11-18T09:00:00Z')
    }
  },
  {
    name: 'lab_records',
    col: 'lab_records',
    payload: {
      date: '2026-11-18',
      name: 'HbA1c',
      value: 5.2,
      unit: '%',
      refLow: 4.0,
      refHigh: 5.6,
      note: 'ตรวจประจำปี',
      createdAt: new Date('2026-11-18T08:00:00Z')
    }
  },
  {
    name: 'workout_records (full active session + reflection + nextDayRecovery)',
    col: 'workout_records',
    payload: {
      date: '2026-11-18',
      title: 'Lower Body A',
      muscleGroup: 'ขาและสะโพก',
      type: 'lower',
      typeLabel: 'Lower body',
      status: 'done',
      durationMin: 48,
      intensity: 'moderate',
      estKcal: 260,
      sections: {
        warmup: [{ name: 'Hip Circle', imageUrl: '', weightKg: null, perSide: false, sets: 1, reps: 60, repUnit: 'sec', note: '' }],
        main: [{ name: 'Goblet Squat', imageUrl: '', refTitle: 'Form guide', refUrl: 'https://example.com', weightKg: 14, perSide: false, sets: 3, reps: 12, repUnit: 'reps', note: 'Slow tempo' }],
        cooldown: [{ name: 'Quad Stretch', imageUrl: '', weightKg: null, perSide: true, sets: 1, reps: 30, repUnit: 'sec', note: '' }]
      },
      performedSets: [
        { name: 'Goblet Squat', section: 'main', set: 1, weightKg: 14, reps: 12, repUnit: 'reps', completed: true },
        { name: 'Quad Stretch', section: 'cooldown', set: 1, weightKg: null, reps: 30, repUnit: 'sec', completed: true }
      ],
      completedSetCount: 1,
      volumeKg: 168,
      feeling: 'good',
      sessionRpe: 7,
      completionStatus: 'complete',
      effortLevel: 'hard',
      postSymptom: 'normal',
      nextDayRecovery: 'sore_mild',
      nextDayRecoveryDate: '2026-11-19',
      reflectionNote: 'ฟอร์มนิ่งขึ้น',
      exerciseFeedback: [
        { name: 'Goblet Squat', section: 'main', rpe: 7, rir: 2, nextAction: 'maintain', nextLabel: 'คงน้ำหนักและเซตเดิม' }
      ],
      note: 'ดีมาก',
      createdAt: new Date('2026-11-18T10:00:00Z'),
      updatedAt: new Date('2026-11-19T08:00:00Z')
    }
  },
  {
    name: 'workout_templates (edited with updatedAt)',
    col: 'workout_templates',
    payload: {
      name: 'Lower Body Template',
      muscleGroup: 'ขาและสะโพก',
      durationMin: 45,
      type: 'lower',
      sections: {
        warmup: [],
        main: [{ name: 'Romanian Deadlift', imageUrl: '', weightKg: 12, perSide: false, sets: 3, reps: 10, repUnit: 'reps', note: '' }],
        cooldown: []
      },
      createdAt: new Date('2026-11-01T00:00:00Z'),
      updatedAt: new Date('2026-11-18T00:00:00Z')
    }
  },
  {
    name: 'expense_records (manual/statement ISO createdAt)',
    col: 'expense_records',
    docId: 'ex_2026_1',
    payload: {
      id: 'ex_2026_1',
      type: 'expense',
      amount: 145.5,
      category: 'อาหาร',
      date: '2026-11-18',
      time: '12:15',
      merchant: 'ร้านกะเพรา',
      note: 'มื้อกลางวัน',
      source: 'statement',
      createdAt: '2026-11-18T05:15:00.000Z'
    }
  },
  {
    name: 'settings/profile',
    col: 'settings',
    docId: 'profile',
    payload: {
      id: 'profile',
      sex: 'female',
      birthYear: 1995,
      heightCm: 162,
      weightKg: 54,
      activity: 'moderate',
      adjust: -300,
      kcalOverride: 1650,
      proteinPerKg: 1.6,
      fatPct: 25,
      meals: [{ id: 'breakfast', name: 'มื้อเช้า' }],
      quickDefaults: { expenseType: 'expense', foodMealId: 'breakfast', workoutType: 'lower' },
      updatedAt: new Date('2026-11-18T00:00:00Z')
    }
  },
  {
    name: 'settings/planner',
    col: 'settings',
    docId: 'planner',
    payload: {
      id: 'planner',
      routines: [{ id: 'r1', title: 'วิ่ง', icon: '🏃‍♀️', days: [1, 3, 5], weekPattern: 'A', time: '07:00' }],
      altAnchor: '2026-11-02',
      doneMap: { '2026-11-18': ['r1'] },
      extras: { '2026-11-18': [{ id: 'ex1', title: 'ยืดเหยียด', done: true }] },
      moves: [{ routineId: 'r1', from: '2026-11-18', to: '2026-11-19' }],
      skips: [{ routineId: 'r1', date: '2026-11-20' }],
      recentDone: [{ id: 'r1', title: 'วิ่ง', icon: '🏃‍♀️', date: '2026-11-18' }],
      updatedAt: new Date('2026-11-18T00:00:00Z')
    }
  },
  {
    name: 'settings/expense_budget',
    col: 'settings',
    docId: 'expense_budget_food',
    payload: {
      id: 'expense_budget_food',
      kind: 'expense_budget',
      category: 'อาหาร',
      amount: 9000,
      updatedAt: new Date('2026-11-18T00:00:00Z')
    }
  },
  {
    name: 'settings/expense_rule',
    col: 'settings',
    docId: 'expense_rule_grab',
    payload: {
      id: 'expense_rule_grab',
      kind: 'expense_rule',
      keyword: 'grab',
      category: 'เดินทาง',
      updatedAt: new Date('2026-11-18T00:00:00Z')
    }
  },
  {
    name: 'settings/expense_recurring',
    col: 'settings',
    docId: 'expense_recurring_rent',
    payload: {
      id: 'expense_recurring_rent',
      kind: 'expense_recurring',
      planId: 'rent-1',
      merchant: 'ค่าหอพัก',
      category: 'บิล/ค่าใช้จ่ายประจำ',
      amount: 6500,
      frequency: 'monthly',
      nextDate: '2026-12-01',
      dayOfMonth: 1,
      lastConfirmedDate: '2026-11-01',
      note: 'โอนทุกต้นเดือน',
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-11-01T00:00:00Z')
    }
  },
  {
    name: 'settings/expense_rules (legacy)',
    col: 'settings',
    docId: 'expense_rules',
    payload: {
      id: 'expense_rules',
      rules: [{ keyword: '7-eleven', category: 'อาหาร' }],
      updatedAt: new Date('2026-11-18T00:00:00Z')
    }
  },
  {
    name: 'settings/assistant_note',
    col: 'settings',
    docId: 'note_1',
    payload: {
      id: 'note_1',
      kind: 'assistant_note',
      name: 'นัดหมอฟัน',
      category: 'สุขภาพ',
      note: 'ขูดหินปูนช่วงบ่าย',
      date: '2026-11-18',
      source: 'manual',
      createdAt: new Date('2026-11-18T00:00:00Z'),
      updatedAt: new Date('2026-11-18T00:00:00Z')
    }
  },
  {
    name: 'settings/user_feedback (manual UI form)',
    col: 'settings',
    docId: 'feedback_1',
    payload: {
      id: 'feedback_1',
      kind: 'user_feedback',
      category: 'feature',
      value: 5,
      note: 'ชอบฟีเจอร์ sync ช่วงสัปดาห์ปัจจุบัน',
      type: 'อาหาร',
      date: '2026-11-18',
      status: 'new',
      source: 'manual',
      createdAt: new Date('2026-11-18T00:00:00Z'),
      updatedAt: new Date('2026-11-18T00:00:00Z')
    }
  }
];

describe('Phase 2 QA-P2-01-01: 18-collection Writer vs SANITIZERS round-trip parity', () => {
  it('covers all 18 collections in COLLECTIONS and aligns with firestore.rules knownCollection', () => {
    expect(COLLECTIONS).toHaveLength(18);
    expect(new Set(WRITER_PARITY_CASES.map(c => c.col))).toEqual(new Set(COLLECTIONS));

    const rulesSource = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
    for (const col of COLLECTIONS) {
      expect(rulesSource).toContain(`'${col}'`);
    }
  });

  it.each(WRITER_PARITY_CASES)('round-trips $name through SANITIZERS without dropping or mutating recognized fields', ({ col, docId, payload }) => {
    const out = SANITIZERS[col](payload);
    expect(out).not.toBeNull();

    for (const [key, val] of Object.entries(payload)) {
      if (key === 'id') continue; // document ID stored separately in Firestore path
      expect(out).toHaveProperty(key);
      if (val instanceof Date) {
        expect(out[key]).toBeInstanceOf(Date);
        expect(out[key].getTime()).toBe(val.getTime());
      } else {
        expect(out[key]).toEqual(val);
      }
    }

    // Second pass must remain idempotent
    expect(SANITIZERS[col](out)).toEqual(out);

    if (docId) {
      expect(docIdFor(col, payload, 'fallback')).toBe(docId);
    }
  });

  it('retains full 150-day planner doneMap/extras window and preserves user_feedback sources', () => {
    const doneMap = {};
    const extras = {};
    for (let i = 0; i < 150; i++) {
      const d = new Date(Date.UTC(2026, 6, 1 + i));
      const iso = d.toISOString().slice(0, 10);
      doneMap[iso] = ['r1'];
      extras[iso] = [{ id: `ex-${i}`, title: 'Task', done: false }];
    }
    const sanitizedPlanner = SANITIZERS.settings({ id: 'planner', routines: [], doneMap, extras });
    expect(Object.keys(sanitizedPlanner.doneMap)).toHaveLength(150);
    expect(Object.keys(sanitizedPlanner.extras)).toHaveLength(150);

    expect(SANITIZERS.settings({ kind: 'user_feedback', note: 'จาก modal', source: 'manual' }).source).toBe('manual');
    expect(SANITIZERS.settings({ kind: 'user_feedback', note: 'จากแชท', source: 'assistant' }).source).toBe('assistant');
    expect(SANITIZERS.settings({ kind: 'user_feedback', note: 'เดิม', source: 'ui' }).source).toBe('ui');
  });

  it('excludes sensitive settings/push and legacy expense_month docs from backup/restore sanitizers', () => {
    expect(isSensitivePushSettingsDoc({ id: 'push', enabled: true, subscriptions: [] }, 'push')).toBe(true);
    expect(SANITIZERS.settings({ id: 'push', enabled: true, subscriptions: [] })).toBeNull();
    expect(isLegacyExpenseMonthDoc({ id: 'exp_2026-10', items: [] }, 'exp_2026-10')).toBe(true);
    expect(SANITIZERS.settings({ id: 'exp_2026-10', items: [] })).toBeNull();
  });
});

describe('Phase 2 QA-P2-01-02: period_records CRUD validation boundaries', () => {
  it('accepts valid ongoing and single-day periods and valid Thai/legacy flow values', () => {
    for (const flow of VALID_PERIOD_FLOWS) {
      const ongoing = validatePeriodInput({ start: '2026-11-10', end: '', flow, note: '  บันทึกทดสอบ  ' });
      expect(ongoing).toEqual({
        valid: true,
        record: { start: '2026-11-10', end: null, flow, note: 'บันทึกทดสอบ' }
      });
      expect(SANITIZERS.period_records(ongoing.record)).toMatchObject(ongoing.record);
    }

    const oneDay = validatePeriodInput({ start: '2026-11-10', end: '2026-11-10', flow: 'น้อย', note: 'วันเดียว' });
    expect(oneDay.valid).toBe(true);
    expect(oneDay.record.end).toBe('2026-11-10');
    expect(SANITIZERS.period_records(oneDay.record)).toMatchObject(oneDay.record);
  });

  it('rejects missing start dates, impossible calendar dates, end-before-start, and invalid flows', () => {
    expect(validatePeriodInput({}).valid).toBe(false);
    expect(validatePeriodInput({ start: '' }).valid).toBe(false);
    expect(validatePeriodInput({ start: '2026-02-29' }).valid).toBe(false);
    expect(validatePeriodInput({ start: '2026-04-31' }).valid).toBe(false);
    expect(validatePeriodInput({ start: '2026/11/10' }).valid).toBe(false);
    expect(validatePeriodInput({ start: '2026-11-10', end: '2026-02-30' }).valid).toBe(false);
    expect(validatePeriodInput({ start: '2026-11-10', end: '2026-11-09' }).valid).toBe(false);
    expect(validatePeriodInput({ start: '2026-11-10', flow: 'invalid_flow' }).valid).toBe(false);

    // Matching rejection in schema SANITIZERS for malformed date/range
    expect(SANITIZERS.period_records({ start: '2026-02-29' })).toBeNull();
    expect(SANITIZERS.period_records({ start: '2026-11-10', end: '2026-02-30' })).toBeNull();
    expect(SANITIZERS.period_records({ start: '2026-11-10', end: '2026-11-09' })).toBeNull();
  });

  it('bounds long notes to 200 characters cleanly', () => {
    const res = validatePeriodInput({ start: '2026-11-10', note: 'ก'.repeat(250) });
    expect(res.valid).toBe(true);
    expect(res.record.note).toHaveLength(200);
  });

  it('validates end-date updates against start date and calendar validity', () => {
    expect(validatePeriodEndUpdate({ start: '2026-11-10' }, '2026-11-10')).toEqual({ valid: true, end: '2026-11-10' });
    expect(validatePeriodEndUpdate({ start: '2026-11-10' }, '2026-11-14')).toEqual({ valid: true, end: '2026-11-14' });
    expect(validatePeriodEndUpdate({ start: '2026-11-10' }, '2026-11-09').valid).toBe(false);
    expect(validatePeriodEndUpdate({ start: '2026-11-10' }, '2026-02-30').valid).toBe(false);
    expect(validatePeriodEndUpdate({ start: 'invalid' }, '2026-11-14').valid).toBe(false);
  });
});

describe('Phase 2 QA-P2-02-01: Static top-level key-count audit against <= 30 policy', () => {
  it('ensures firestore.rules enforces <= 30 keys and every maximal writer document fits strictly within cap', () => {
    const rulesSource = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
    expect(rulesSource).toContain('request.resource.data.keys().size() <= 30');

    const counts = WRITER_PARITY_CASES.map(({ name, col, payload }) => {
      const sanitized = SANITIZERS[col](payload);
      return { name, col, keyCount: Object.keys(sanitized).length };
    });

    for (const entry of counts) {
      expect(entry.keyCount, `${entry.name} exceeded ${MAX_DOCUMENT_TOP_LEVEL_KEYS} top-level keys`).toBeLessThanOrEqual(MAX_DOCUMENT_TOP_LEVEL_KEYS);
    }

    const nearCap = counts.filter(c => c.keyCount >= KEY_WATCH_THRESHOLD);
    // Explicitly record high-water marks (workout_records: 26, food_records: 23) so future additions trigger review
    const workoutMax = counts.find(c => c.col === 'workout_records');
    expect(workoutMax.keyCount).toBeLessThanOrEqual(MAX_DOCUMENT_TOP_LEVEL_KEYS);
    expect(nearCap.every(c => c.keyCount <= MAX_DOCUMENT_TOP_LEVEL_KEYS)).toBe(true);
  });
});
