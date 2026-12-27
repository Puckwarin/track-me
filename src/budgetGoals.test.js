import { describe, expect, it } from 'vitest';
import {
  OVERALL_BUDGET_KEY,
  appendGoalEntry,
  buildCopyPreviousMonthBudgetOps,
  buildMonthlyBudgetHistory,
  buildMonthlyBudgetPayload,
  buildSavingsGoalPayload,
  calculateMonthlyBudgetTracker,
  computeGoalProgress,
  editGoalDetailsPreservingHistory,
  extractDefaultBudgets,
  extractSavingsGoals,
  monthlyBudgetDocId,
  removeGoalEntry,
  resolveMonthBudgets,
  summarizeGoals,
  validateBudgetInput,
  validateGoalEntryInput,
  validateGoalInput
} from './budgetGoalsLogic.js';
import { SANITIZERS, docIdFor } from './schema.js';

const ALLOWED_CATS = ['อาหาร', 'เดินทาง', 'ช้อปปิ้ง', 'บิล/สาธารณูปโภค', 'อื่น ๆ'];

describe('WP4.1 — Monthly Budget Management & Schema Round-Trip', () => {
  it('validates month, category, duplicate entries, and amount boundaries', () => {
    expect(validateBudgetInput({
      month: '2026-13',
      category: 'อาหาร',
      amount: 5000,
      allowedCategories: ALLOWED_CATS
    }).valid).toBe(false);

    expect(validateBudgetInput({
      month: '2026-04',
      category: '',
      amount: 5000,
      allowedCategories: ALLOWED_CATS
    }).valid).toBe(false);

    expect(validateBudgetInput({
      month: '2026-04',
      category: 'ไม่รู้จัก',
      amount: 5000,
      allowedCategories: ALLOWED_CATS
    }).valid).toBe(false);

    // Duplicate prevention on create, allowed on edit
    expect(validateBudgetInput({
      month: '2026-04',
      category: 'อาหาร',
      amount: 5000,
      allowedCategories: ALLOWED_CATS,
      existingCategories: ['อาหาร'],
      isEdit: false
    }).valid).toBe(false);

    expect(validateBudgetInput({
      month: '2026-04',
      category: 'อาหาร',
      amount: 6000,
      allowedCategories: ALLOWED_CATS,
      existingCategories: ['อาหาร'],
      isEdit: true
    }).valid).toBe(true);

    // Overall duplicate prevention
    expect(validateBudgetInput({
      month: '2026-04',
      category: OVERALL_BUDGET_KEY,
      amount: 20000,
      existingCategories: [OVERALL_BUDGET_KEY],
      isEdit: false
    }).valid).toBe(false);

    // Invalid amounts
    for (const bad of ['', null, NaN, 0, -100, 100_000_001]) {
      expect(validateBudgetInput({
        month: '2026-04',
        category: 'อาหาร',
        amount: bad,
        allowedCategories: ALLOWED_CATS
      }).valid).toBe(false);
    }

    const ok = validateBudgetInput({
      month: '2026-04',
      category: 'อาหาร',
      amount: 4500.556,
      allowedCategories: ALLOWED_CATS
    });
    expect(ok.valid).toBe(true);
    expect(ok.data.amount).toBe(4500.56);
  });

  it('generates deterministic IDs and falls back to legacy default budgets when month has no overrides', () => {
    const foodAprId = monthlyBudgetDocId('2026-04', 'อาหาร');
    const foodMayId = monthlyBudgetDocId('2026-05', 'อาหาร');
    expect(foodAprId).not.toBe(foodMayId);
    expect(foodAprId).toBe(monthlyBudgetDocId('2026-04', 'อาหาร'));
    expect(monthlyBudgetDocId('2026-04', OVERALL_BUDGET_KEY)).toBe('expense_budget_month_2026_04_overall');

    const settings = [
      { id: 'expense_budget_1', kind: 'expense_budget', category: 'อาหาร', amount: 4000 },
      { id: 'expense_budget_2', kind: 'expense_budget', category: 'เดินทาง', amount: 1500 },
      buildMonthlyBudgetPayload('2026-04', 'อาหาร', 5500, '2026-04-01T00:00:00.000Z')
    ];

    expect(extractDefaultBudgets(settings, ALLOWED_CATS)).toEqual({
      อาหาร: 4000,
      เดินทาง: 1500
    });

    // Month with explicit override does NOT silently mix legacy default
    const apr = resolveMonthBudgets(settings, '2026-04', ALLOWED_CATS);
    expect(apr.isMonthSpecific).toBe(true);
    expect(apr.isUsingDefaults).toBe(false);
    expect(apr.categories).toEqual({ อาหาร: 5500 });

    // Month without override falls back to legacy defaults
    const may = resolveMonthBudgets(settings, '2026-05', ALLOWED_CATS);
    expect(may.isMonthSpecific).toBe(false);
    expect(may.isUsingDefaults).toBe(true);
    expect(may.categories).toEqual({ อาหาร: 4000, เดินทาง: 1500 });
  });

  it('builds atomic copy-from-previous-month ops and rejects empty source month', () => {
    const emptyRes = buildCopyPreviousMonthBudgetOps([], '2026-04', ALLOWED_CATS);
    expect(emptyRes.valid).toBe(false);
    expect(emptyRes.ops).toHaveLength(0);
    expect(emptyRes.sourceMonth).toBe('2026-03');

    const settings = [
      buildMonthlyBudgetPayload('2026-03', OVERALL_BUDGET_KEY, 18000),
      buildMonthlyBudgetPayload('2026-03', 'อาหาร', 5000),
      buildMonthlyBudgetPayload('2026-03', 'เดินทาง', 2000)
    ];
    const res = buildCopyPreviousMonthBudgetOps(settings, '2026-04', ALLOWED_CATS, '2026-04-01T08:00:00.000Z');
    expect(res.valid).toBe(true);
    expect(res.count).toBe(3);
    expect(res.sourceOverall).toBe(18000);
    expect(res.sourceCategoryCount).toBe(2);
    expect(res.ops.every(op => op.type === 'replace' && op.collection === 'settings' && op.record.month === '2026-04')).toBe(true);
  });

  it('sanitizes expense_budget_month and savings_goal through schema.js without dropping required fields', () => {
    const budgetRec = buildMonthlyBudgetPayload('2026-04', 'อาหาร', 4200, '2026-04-01T00:00:00.000Z');
    const cleanBudget = SANITIZERS.settings(budgetRec);
    expect(cleanBudget).not.toBeNull();
    expect(cleanBudget.kind).toBe('expense_budget_month');
    expect(cleanBudget.month).toBe('2026-04');
    expect(cleanBudget.category).toBe('อาหาร');
    expect(cleanBudget.amount).toBe(4200);
    expect(docIdFor('settings', budgetRec)).toBe(budgetRec.id);

    const goalRec = buildSavingsGoalPayload({
      planId: 'emergency_2026',
      name: 'เงินสำรองฉุกเฉิน',
      targetAmount: 50000,
      targetDate: '2026-12-31',
      note: '6 เดือน',
      items: [{ id: 'ge_1', type: 'initial', amount: 10000, date: '2026-04-01', note: 'ตั้งต้น' }]
    });
    const cleanGoal = SANITIZERS.settings(goalRec);
    expect(cleanGoal).not.toBeNull();
    expect(cleanGoal.kind).toBe('savings_goal');
    expect(cleanGoal.planId).toBe('emergency_2026');
    expect(cleanGoal.amount).toBe(50000);
    expect(cleanGoal.nextDate).toBe('2026-12-31');
    expect(cleanGoal.status).toBe('active');
    expect(cleanGoal.items).toHaveLength(1);
    expect(Object.keys(cleanGoal).length).toBeLessThanOrEqual(30);
    expect(docIdFor('settings', goalRec)).toBe('goal_emergency_2026');
  });
});

describe('WP4.2 — Spending Tracker & Multi-Month Budget History', () => {
  it('links budgets to actual expenses by record.date, normalizes English categories, and excludes income/transfers', () => {
    const settings = [
      buildMonthlyBudgetPayload('2026-04', OVERALL_BUDGET_KEY, 10000),
      buildMonthlyBudgetPayload('2026-04', 'อาหาร', 3000),
      buildMonthlyBudgetPayload('2026-04', 'เดินทาง', 1000),
      buildMonthlyBudgetPayload('2026-04', 'บิล/สาธารณูปโภค', 2000)
    ];

    const records = [
      // Food: 3000 + 500 = 3500 -> over (116.7%)
      { id: 'r1', type: 'expense', amount: 3000, category: 'food', date: '2026-04-02', createdAt: '2026-03-31T23:00:00Z' },
      { id: 'r2', type: 'expense', amount: 500, category: 'อาหาร', date: '2026-04-10' },
      // Transport: 850 -> near (85%)
      { id: 'r3', type: 'expense', amount: 850, category: 'transport', date: '2026-04-05' },
      // Bills: 500 -> within (25%)
      { id: 'r4', type: 'expense', amount: 500, category: 'บิล/สาธารณูปโภค', date: '2026-04-08' },
      // Unbudgeted shopping: 700
      { id: 'r5', type: 'expense', amount: 700, category: 'ช้อปปิ้ง', date: '2026-04-11' },
      // MUST BE EXCLUDED: income, transfer, and other month record even if createdAt is in April
      { id: 'r6', type: 'income', amount: 40000, category: 'เงินเดือน', date: '2026-04-01' },
      { id: 'r7', type: 'transfer', amount: 15000, category: 'โอนระหว่างบัญชี', date: '2026-04-04' },
      { id: 'r8', type: 'expense', amount: 9999, category: 'อาหาร', date: '2026-03-29', createdAt: '2026-04-02T00:00:00Z' }
    ];

    const tracker = calculateMonthlyBudgetTracker(records, settings, '2026-04', ALLOWED_CATS);
    expect(tracker.month).toBe('2026-04');
    expect(tracker.overallBudget).toBe(10000);
    expect(tracker.effectiveTotalBudget).toBe(10000);
    expect(tracker.totalMonthExpense).toBe(5550);
    expect(tracker.effectiveTotalSpent).toBe(5550);
    expect(tracker.totalRemaining).toBe(4450);
    expect(tracker.totalOverAmount).toBe(0);
    expect(tracker.totalUsedPct).toBe(55.5);
    expect(tracker.overallStatus).toBe('within');
    expect(tracker.transferCountExcluded).toBe(1);
    expect(tracker.overCount).toBe(1);
    expect(tracker.nearCount).toBe(1);
    expect(tracker.withinCount).toBe(1);

    // Sorted by status severity: over -> near -> within
    expect(tracker.items.map(i => i.category)).toEqual(['อาหาร', 'เดินทาง', 'บิล/สาธารณูปโภค']);
    expect(tracker.items[0].spent).toBe(3500);
    expect(tracker.items[0].overAmount).toBe(500);
    expect(tracker.items[0].remaining).toBe(0);
    expect(tracker.items[0].progressPct).toBe(100);
    expect(tracker.items[0].rawCategories).toEqual(expect.arrayContaining(['food', 'อาหาร']));

    expect(tracker.items[1].status).toBe('near');
    expect(tracker.items[1].usedPct).toBe(85);
    expect(tracker.items[1].remaining).toBe(150);

    expect(tracker.unbudgeted).toHaveLength(1);
    expect(tracker.unbudgeted[0].category).toBe('ช้อปปิ้ง');
    expect(tracker.unbudgeted[0].spent).toBe(700);
  });

  it('handles zero-budget and zero-spending safely without NaN or negative progress', () => {
    const empty = calculateMonthlyBudgetTracker([], [], '2026-04', ALLOWED_CATS);
    expect(empty.hasAnyBudget).toBe(false);
    expect(empty.effectiveTotalBudget).toBe(0);
    expect(empty.effectiveTotalSpent).toBe(0);
    expect(empty.totalUsedPct).toBe(0);
    expect(empty.totalProgressPct).toBe(0);
    expect(empty.overallStatus).toBe('unset');
    expect(empty.items).toEqual([]);
    expect(empty.unbudgeted).toEqual([]);

    const history = buildMonthlyBudgetHistory(
      [{ type: 'expense', amount: 1200, category: 'อาหาร', date: '2026-03-10' }],
      [buildMonthlyBudgetPayload('2026-04', 'อาหาร', 4000)],
      '2026-04',
      3,
      ALLOWED_CATS
    );
    expect(history.map(h => h.month)).toEqual(['2026-03', '2026-04']);
    expect(history[0].usedPct).toBeNull();
    expect(history[1].budget).toBe(4000);
    expect(history[1].actual).toBe(0);
    expect(history[1].usedPct).toBe(0);
  });
});

describe('WP4.3 — Financial Goals (Manual Savings Ledger)', () => {
  it('validates goal creation and ledger entry rules including overdraft prevention', () => {
    expect(validateGoalInput({ name: '', targetAmount: 10000 }).valid).toBe(false);
    expect(validateGoalInput({ name: 'กองทุนบ้าน', targetAmount: 0 }).valid).toBe(false);
    expect(validateGoalInput({ name: 'กองทุนบ้าน', targetAmount: -500 }).valid).toBe(false);
    expect(validateGoalInput({ name: 'กองทุนบ้าน', targetAmount: 10000, targetDate: '2026-02-30' }).valid).toBe(false);
    expect(validateGoalInput({ name: 'กองทุนบ้าน', targetAmount: 10000, initialSaved: -10 }).valid).toBe(false);

    const validGoal = validateGoalInput({
      name: 'ทริปญี่ปุ่น',
      targetAmount: 40000,
      targetDate: '2026-10-01',
      initialSaved: 5000
    });
    expect(validGoal.valid).toBe(true);
    expect(validGoal.data.initialSaved).toBe(5000);

    // Reject 'initial' type in manual entry form
    expect(validateGoalEntryInput({
      type: 'initial',
      amount: 1000,
      date: '2026-04-10',
      currentSaved: 5000
    }).valid).toBe(false);

    // Reject withdrawal exceeding current saved balance
    expect(validateGoalEntryInput({
      type: 'withdrawal',
      amount: 6000,
      date: '2026-04-10',
      currentSaved: 5000
    }).valid).toBe(false);

    expect(validateGoalEntryInput({
      type: 'correction_out',
      amount: 5000.01,
      date: '2026-04-10',
      currentSaved: 5000
    }).valid).toBe(false);

    expect(validateGoalEntryInput({
      type: 'contribution',
      amount: 2500,
      date: '2026-04-10',
      currentSaved: 5000
    }).valid).toBe(true);
  });

  it('tracks contributions, withdrawals, corrections, edits preserving history, completion, pace, and deletion', () => {
    let goal = buildSavingsGoalPayload({
      planId: 'g_emergency',
      name: 'เงินสำรองฉุกเฉิน',
      targetAmount: 10000,
      targetDate: '2026-07-01',
      items: [{ id: 'e1', type: 'initial', amount: 2000, date: '2026-04-01', note: 'ตั้งต้น' }],
      createdAt: '2026-04-01T00:00:00.000Z'
    });

    goal = appendGoalEntry(goal, { id: 'e2', type: 'contribution', amount: 5000, date: '2026-04-05', note: 'ออมเดือนแรก' });
    goal = appendGoalEntry(goal, { id: 'e3', type: 'withdrawal', amount: 1000, date: '2026-04-06', note: 'ถอนฉุกเฉิน' });
    goal = appendGoalEntry(goal, { id: 'e4', type: 'correction_in', amount: 500, date: '2026-04-07' });
    goal = appendGoalEntry(goal, { id: 'e5', type: 'correction_out', amount: 500, date: '2026-04-08' });

    // Edit goal details MUST preserve full ledger history
    const edited = editGoalDetailsPreservingHistory(goal, {
      name: 'เงินสำรองฉุกเฉิน (อัปเดต)',
      targetAmount: 8000,
      targetDate: '2026-06-15'
    });
    expect(edited.name).toBe('เงินสำรองฉุกเฉิน (อัปเดต)');
    expect(edited.amount).toBe(8000);
    expect(edited.items).toHaveLength(5);

    const prog = computeGoalProgress(edited, { today: '2026-04-15' });
    expect(prog.savedAmount).toBe(6000);
    expect(prog.remainingAmount).toBe(2000);
    expect(prog.rawPct).toBe(75);
    expect(prog.isCompleted).toBe(false);
    expect(prog.daysRemaining).toBe(61);
    expect(prog.suggestedPerMonth).toBeGreaterThan(0);

    // Complete goal
    const completedGoal = appendGoalEntry(edited, { id: 'e6', type: 'contribution', amount: 2500, date: '2026-04-15' });
    const compProg = computeGoalProgress(completedGoal, { today: '2026-04-15' });
    expect(compProg.isCompleted).toBe(true);
    expect(compProg.savedAmount).toBe(8500);
    expect(compProg.overSavedAmount).toBe(500);
    expect(compProg.progressPct).toBe(100);
    expect(compProg.timeStatusLabel).toBe('บรรลุเป้าหมายแล้ว');

    // Remove entry updates balance properly
    const afterDel = removeGoalEntry(completedGoal, 'e6');
    expect(computeGoalProgress(afterDel, { today: '2026-04-15' }).savedAmount).toBe(6000);

    // Overdue state
    const overdue = computeGoalProgress(edited, { today: '2026-07-01' });
    expect(overdue.isOverdue).toBe(true);
    expect(overdue.timeStatusLabel).toContain('เลยกำหนด');
  });

  it('archives, restores, and summarizes active vs archived goals without mixing accounts', () => {
    const activeGoal = buildSavingsGoalPayload({
      planId: 'g_a1',
      name: 'เป้าหมาย A',
      targetAmount: 20000,
      items: [{ id: 'ea1', type: 'contribution', amount: 5000, date: '2026-04-01' }]
    });
    const archivedGoal = editGoalDetailsPreservingHistory(
      buildSavingsGoalPayload({
        planId: 'g_a2',
        name: 'เป้าหมายเก่า',
        targetAmount: 10000,
        items: [{ id: 'ea2', type: 'contribution', amount: 10000, date: '2026-01-01' }]
      }),
      { status: 'archived' }
    );

    const summary = summarizeGoals([activeGoal, archivedGoal], { today: '2026-04-15' });
    expect(summary.activeCount).toBe(1);
    expect(summary.archivedCount).toBe(1);
    expect(summary.totalTargetActive).toBe(20000);
    expect(summary.totalSavedActive).toBe(5000);
    expect(summary.totalRemainingActive).toBe(15000);
    expect(summary.overallPct).toBe(25);
    expect(summary.completedCount).toBe(0);

    // Account B has completely separate settings list
    const extractedB = extractSavingsGoals([]);
    expect(extractedB).toEqual([]);
  });
});
