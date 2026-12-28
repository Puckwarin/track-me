import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  if (!globalThis.localStorage || typeof globalThis.localStorage.setItem !== 'function') {
    const store = new Map();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: k => store.get(k) ?? null,
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: k => store.delete(k),
        clear: () => store.clear()
      }
    });
  }
  if (!globalThis.window) {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => true,
        location: { origin: 'https://localhost', href: 'https://localhost/' }
      }
    });
  }
  if (!globalThis.document) {
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: {
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: () => [],
        addEventListener: () => {},
        removeEventListener: () => {}
      }
    });
  }
});

vi.mock('./repositories/firestoreRecordStore.js', () => ({ firestoreRecordStore: {} }));
vi.mock('./repositories/recordRepository.js', () => ({
  createRecordRepository: () => ({
    create: vi.fn(async () => ({})),
    update: vi.fn(async () => ({})),
    delete: vi.fn(async () => ({})),
    replace: vi.fn(async () => ({}))
  })
}));

import { state, bumpAuthEpoch } from './state.js';
import {
  OVERALL_BUDGET_KEY,
  buildMonthlyBudgetHistory,
  buildMonthlyBudgetPayload,
  buildSavingsGoalPayload,
  calculateMonthlyBudgetTracker,
  summarizeGoals
} from './budgetGoalsLogic.js';
import {
  analyzeFinancialIntelligence,
  answerFinancialQuestionLocal,
  buildFinancialContext,
  formatFinancialContextForPrompt
} from './financeIntelligence.js';
import { buildFinanceDashboardHtml } from './financeDashboard.js';
import { buildFinanceReportsHtml } from './financeReports.js';
import { buildBudgetPlannerHtml } from './budgetGoalsView.js';
import {
  buildSystemPrompt,
  executeAssistantTool,
  shouldAttachToolsForTurn
} from './services/aiAssistant.js';
import { runLocalAssistantCommand } from './services/localAssistant.js';

const TODAY = '2026-04-15';
const MONTH = '2026-04';

function sampleFixtures() {
  const records = [
    // Current month (2026-04)
    { id: 'inc1', type: 'income', amount: 30000, category: 'เงินเดือน', date: '2026-04-01', merchant: 'บริษัท A' },
    { id: 'exp1', type: 'expense', amount: 3200, category: 'food', date: '2026-04-02', merchant: 'ซูเปอร์มาร์เก็ต' },
    { id: 'exp2', type: 'expense', amount: 1800, category: 'อาหาร', date: '2026-04-06', merchant: 'ร้านข้าว' },
    { id: 'exp3', type: 'expense', amount: 1700, category: 'เดินทาง', date: '2026-04-07', merchant: 'BTS' },
    { id: 'exp4', type: 'expense', amount: 2600, category: 'ช้อปปิ้ง', date: '2026-04-10', merchant: 'ช้อปออนไลน์' },
    { id: 'exp5', type: 'expense', amount: 350, category: 'บิล/ค่าใช้จ่ายประจำ', date: '2026-04-11', merchant: 'เน็ตบ้าน' },
    // Transfer MUST be strictly excluded from income/expense/net/budget
    { id: 'tr1', type: 'transfer', amount: 12000, category: 'โอนระหว่างบัญชี', date: '2026-04-03', merchant: 'โอนเข้าบัญชีออม' },
    // Previous month (2026-03)
    { id: 'p_inc1', type: 'income', amount: 28000, category: 'เงินเดือน', date: '2026-03-01', merchant: 'บริษัท A' },
    { id: 'p_exp1', type: 'expense', amount: 2500, category: 'อาหาร', date: '2026-03-05', merchant: 'อาหาร' },
    { id: 'p_exp2', type: 'expense', amount: 1000, category: 'เดินทาง', date: '2026-03-06', merchant: 'BTS' },
    { id: 'p_exp3', type: 'expense', amount: 800, category: 'ช้อปปิ้ง', date: '2026-03-10', merchant: 'มอลล์' },
    // Malformed / legacy records (must not crash)
    { id: 'bad1', amount: -50, date: '2026-04-05' },
    { id: 'bad2', type: 'expense', amount: 200, date: '2026-02-31' },
    null
  ];

  const settings = [
    buildMonthlyBudgetPayload('2026-03', OVERALL_BUDGET_KEY, 4000),
    buildMonthlyBudgetPayload('2026-04', 'อาหาร', 4500), // spent 5000 -> over (111.1%)
    buildMonthlyBudgetPayload('2026-04', 'เดินทาง', 2000), // spent 1700 -> near (85%)
    buildMonthlyBudgetPayload('2026-04', 'บิล/ค่าใช้จ่ายประจำ', 1000), // spent 350 -> within (35%)
    buildSavingsGoalPayload({
      planId: 'g_emergency',
      name: 'เงินสำรองฉุกเฉิน',
      targetAmount: 30000,
      targetDate: '2026-07-01',
      items: [
        { id: 'ge1', type: 'initial', amount: 2000, date: '2026-01-15', note: 'ตั้งต้น' },
        { id: 'ge2', type: 'contribution', amount: 1500, date: '2026-03-01', note: 'ออมเพิ่ม' },
        { id: 'ge3', type: 'withdrawal', amount: 500, date: '2026-03-20', note: 'ถอน' }
      ]
    })
  ];

  return { records, settings };
}

describe('WP5.1 — AI Financial Context Builder & Data Separation', () => {
  it('separates income, expense, and transfer strictly, normalizes categories, and omits PII', () => {
    const { records, settings } = sampleFixtures();
    const ctx = buildFinancialContext({ records, settings, month: MONTH, today: TODAY });

    expect(ctx.cashflow.income).toBe(30000);
    expect(ctx.cashflow.expense).toBe(9650);
    expect(ctx.cashflow.net).toBe(20350);
    expect(ctx.cashflow.transferTotal).toBe(12000);
    expect(ctx.cashflow.transferCount).toBe(1);
    expect(ctx.cashflow.savingsRatePct).toBeCloseTo(67.8, 1);

    // Normalized 'food' + 'อาหาร' merged into 'อาหาร'
    const food = ctx.topExpenseCategories.find(c => c.category === 'อาหาร');
    expect(food.amount).toBe(5000);
    expect(food.previousAmount).toBe(2500);
    expect(food.deltaPct).toBe(100);

    // Budgets
    expect(ctx.budgets.overCategories.map(c => c.category)).toEqual(['อาหาร']);
    expect(ctx.budgets.nearCategories.map(c => c.category)).toEqual(['เดินทาง']);
    expect(ctx.budgets.unbudgetedTop.map(c => c.category)).toContain('ช้อปปิ้ง');

    // Goals (manual ledger = 2000 + 1500 - 500 = 3000)
    expect(ctx.goals.activeCount).toBe(1);
    expect(ctx.goals.activeGoals[0].savedAmount).toBe(3000);
    expect(ctx.goals.activeGoals[0].remainingAmount).toBe(27000);
    expect(ctx.goals.activeGoals[0].atRisk).toBe(true);
    expect(ctx.goals.ledgerNote).toContain('ไม่ใช่ยอดเงินในบัญชีธนาคารจริง');

    // Prompt text stays compact and contains no email/uid
    const promptText = formatFinancialContextForPrompt(ctx);
    expect(promptText).toContain('30,000');
    expect(promptText).toContain('9,650');
    expect(promptText).toContain('โอนระหว่างบัญชี');
    expect(promptText).not.toContain('@');
  });

  it('handles completely empty and incomplete data gracefully without NaN', () => {
    const emptyCtx = buildFinancialContext({ records: [], settings: [], month: MONTH, today: TODAY });
    expect(emptyCtx.meta.hasAnyData).toBe(false);
    expect(emptyCtx.cashflow.savingsRatePct).toBeNull();
    expect(emptyCtx.previousMonth.expenseDeltaPct).toBeNull();
    expect(emptyCtx.meta.dataLimits.length).toBeGreaterThanOrEqual(3);

    const expenseOnly = buildFinancialContext({
      records: [{ type: 'expense', amount: 500, date: '2026-04-02' }],
      settings: [],
      month: MONTH,
      today: TODAY
    });
    expect(expenseOnly.cashflow.incomeCount).toBe(0);
    expect(expenseOnly.cashflow.savingsRatePct).toBeNull();
    expect(expenseOnly.meta.dataLimits.some(d => d.includes('รายรับ'))).toBe(true);
  });
});

describe('WP5.3 — Financial Intelligence & Smart Insights', () => {
  it('detects budget near/over alerts, rising categories, goal pace risk, and evidence-backed recommendations', () => {
    const { records, settings } = sampleFixtures();
    const ctx = buildFinancialContext({ records, settings, month: MONTH, today: TODAY });
    const intel = analyzeFinancialIntelligence(ctx);

    expect(intel.origin).toBe('computed');
    expect(intel.budgetAlerts.some(a => a.id === 'budget_over_อาหาร' && a.severity === 'over')).toBe(true);
    expect(intel.budgetAlerts.some(a => a.id === 'budget_near_เดินทาง' && a.severity === 'warn')).toBe(true);
    expect(intel.spendingPatterns.some(p => p.id === 'rising_อาหาร')).toBe(true);
    expect(intel.spendingPatterns.some(p => p.id === 'mom_expense_change')).toBe(true);
    expect(intel.goalInsights.some(g => g.id === 'goal_risk_g_emergency')).toBe(true);
    expect(intel.recommendations.length).toBeGreaterThanOrEqual(2);
    expect(intel.recommendations.every(r => r.origin === 'computed' && r.reason && r.suggestion)).toBe(true);
  });
});

describe('WP5.2 — Grounded Local Q&A & AI Assistant Tool Integration', () => {
  beforeEach(() => {
    localStorage.clear();
    const { records, settings } = sampleFixtures();
    state.uid = 'user-intel-a';
    state.expenses = records.filter(Boolean);
    state.expenseSettings = settings;
    bumpAuthEpoch();
  });

  it('answers all 8 required Thai financial questions accurately separating facts from recommendations', () => {
    const ctx = buildFinancialContext({ records: state.expenses, settings: state.expenseSettings, month: MONTH, today: TODAY });
    const intel = analyzeFinancialIntelligence(ctx);

    const q1 = answerFinancialQuestionLocal('เดือนนี้ฉันใช้เงินไปเท่าไหร่?', ctx, intel);
    expect(q1.text).toContain('ข้อเท็จจริงจากข้อมูล');
    expect(q1.text).toContain('9,650');

    const q2 = answerFinancialQuestionLocal('หมวดไหนมีค่าใช้จ่ายสูงที่สุด?', ctx, intel);
    expect(q2.text).toContain('อาหาร');
    expect(q2.text).toContain('5,000');

    const q3 = answerFinancialQuestionLocal('เดือนนี้ใช้เงินมากกว่าเดือนที่แล้วหรือไม่?', ctx, intel);
    expect(q3.text).toContain('มากกว่า');
    expect(q3.text).toContain('5,350');

    const q4 = answerFinancialQuestionLocal('มีหมวดไหนใกล้เกินงบบ้าง?', ctx, intel);
    expect(q4.text).toContain('เกินงบ');
    expect(q4.text).toContain('อาหาร');
    expect(q4.text).toContain('ใกล้เต็มงบ');
    expect(q4.text).toContain('เดินทาง');

    const q5 = answerFinancialQuestionLocal('ค่าใช้จ่ายอะไรเพิ่มขึ้นผิดปกติ?', ctx, intel);
    expect(q5.text).toContain('อาหาร');
    expect(q5.text).toContain('+100%');

    const q6 = answerFinancialQuestionLocal('ถ้าต้องการลดรายจ่าย ควรเริ่มจากหมวดไหน?', ctx, intel);
    expect(q6.text).toContain('ข้อเสนอแนะ');
    expect(q6.text).toContain('10%');

    const q7 = answerFinancialQuestionLocal('เป้าหมายการออมของฉันคืบหน้าไปเท่าไหร่?', ctx, intel);
    expect(q7.text).toContain('3,000');
    expect(q7.text).toContain('30,000');
    expect(q7.text).toContain('ไม่ใช่ยอดเงินในบัญชีธนาคารจริง');

    const q8 = answerFinancialQuestionLocal('เดือนนี้ฉันมีเงินเหลือหลังหักรายจ่ายเท่าไหร่?', ctx, intel);
    expect(q8.text).toContain('20,350');
    expect(q8.text).toContain('ไม่นับรายการโอน');
  });

  it('routes financial intelligence questions through runLocalAssistantCommand with 0 AI calls and blocks signed-out state', async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy;

    const ok = await runLocalAssistantCommand('มีหมวดไหนใกล้เกินงบบ้าง?', { today: TODAY });
    expect(ok.handled).toBe(true);
    expect(ok.origin).toBe('computed');
    expect(ok.sourceLabel).toContain('ข้อมูลจริง');
    expect(ok.text).toContain('อาหาร');
    expect(fetchSpy).not.toHaveBeenCalled();

    state.uid = null;
    const blocked = await runLocalAssistantCommand('มีหมวดไหนใกล้เกินงบบ้าง?', { today: TODAY });
    expect(blocked.handled).toBe(true);
    expect(blocked.text).toContain('กรุณาเข้าสู่ระบบ');
  });

  it('excludes transfers in getExpenses tool, executes getFinancialInsights safely, and enforces grounding rules in prompt', async () => {
    const prompt = buildSystemPrompt({ role: 'planner' });
    expect(prompt).toContain('getFinancialInsights');
    expect(prompt).toContain('transfer');
    expect(prompt).toContain('Savings Goal Ledger');
    expect(prompt).toContain('ข้อเท็จจริงจากข้อมูล');

    expect(shouldAttachToolsForTurn([], 'มีหมวดไหนใกล้เกินงบบ้าง?', 'general')).toBe(true);
    expect(shouldAttachToolsForTurn([], 'เป้าหมายการออมของฉันคืบหน้าไปเท่าไหร่?', 'general')).toBe(true);

    const expOut = await executeAssistantTool('getExpenses', { startDate: '2026-04-01', endDate: '2026-04-30' });
    expect(expOut.payload.data.expenseTotal).toBe(9650);
    expect(expOut.payload.data.incomeTotal).toBe(30000);
    expect(expOut.payload.data.transferTotal).toBe(12000);
    expect(expOut.payload.data.transferCount).toBe(1);
    expect(expOut.payload.data.netBalance).toBe(20350);

    const insOut = await executeAssistantTool('getFinancialInsights', { month: MONTH });
    expect(insOut.payload.untrustedDataNotice).toBeTruthy();
    expect(insOut.payload.data.cashflow.expense).toBe(9650);
    expect(insOut.payload.data.cashflow.transferTotal).toBe(12000);
    expect(insOut.payload.data.computedInsights.length).toBeGreaterThan(0);
    expect(insOut.payload.data.computedRecommendations.every(r => r.origin === 'computed')).toBe(true);
  });

  it('isolates Account A from Account B completely inside getFinancialInsights', async () => {
    state.uid = 'user-b';
    bumpAuthEpoch();
    state.expenses = [{ id: 'b1', type: 'expense', amount: 120, category: 'อาหาร', date: '2026-04-04' }];
    state.expenseSettings = [];

    const insB = await executeAssistantTool('getFinancialInsights', { month: MONTH });
    expect(insB.payload.data.cashflow.expense).toBe(120);
    expect(insB.payload.data.cashflow.transferTotal).toBe(0);
    expect(insB.payload.data.goals.activeCount).toBe(0);
    expect(insB.payload.data.summaryText).not.toContain('9,650');
    expect(insB.payload.data.summaryText).not.toContain('30,000');
  });
});

describe('WP5.4 — Cross-Feature UI Integration Cards & Ask-AI Prompts', () => {
  it('renders computed insights, origin badges, recommendations, and Ask-AI chips on Dashboard, Reports, Budgets, and Goals', () => {
    const { records, settings } = sampleFixtures();
    const ctx = buildFinancialContext({ records, settings, month: MONTH, today: TODAY });
    const intel = analyzeFinancialIntelligence(ctx);
    const tracker = calculateMonthlyBudgetTracker(records, settings, MONTH);
    const goalsSummary = summarizeGoals(settings, { today: TODAY });
    const monthlyHistory = buildMonthlyBudgetHistory(records, settings, MONTH, 6);

    const dashHtml = buildFinanceDashboardHtml({
      records,
      periodKey: 'month',
      today: TODAY,
      selectedMonth: MONTH,
      budgetTracker: tracker,
      goalsSummary,
      intelligence: intel
    });
    expect(dashHtml).toContain('data-fin-intelligence-card');
    expect(dashHtml).toContain('คำนวณจากข้อมูลจริง');
    expect(dashHtml).toContain('data-ai-ask=');

    const repHtml = buildFinanceReportsHtml({
      records,
      periodKey: 'this_month',
      today: TODAY,
      selectedMonth: MONTH,
      budgetReport: { tracker, monthlyHistory },
      intelligence: intel
    });
    expect(repHtml).toContain('data-rep-intelligence-card');
    expect(repHtml).toContain('เดือนนี้ใช้เงินมากกว่าเดือนที่แล้วหรือไม่?');

    const bpBudgetHtml = buildBudgetPlannerHtml({
      subTab: 'budget',
      budgetMonth: MONTH,
      tracker,
      goalsSummary,
      intelligence: intel
    });
    expect(bpBudgetHtml).toContain('data-bp-intelligence-card');
    expect(bpBudgetHtml).toContain('ระบบไม่แก้งบให้อัตโนมัติ');

    const bpGoalHtml = buildBudgetPlannerHtml({
      subTab: 'goals',
      budgetMonth: MONTH,
      tracker,
      goalsSummary,
      intelligence: intel
    });
    expect(bpGoalHtml).toContain('data-gl-intelligence-card');
    expect(bpGoalHtml).toContain('แยกจากยอดเงินในบัญชีธนาคารจริง');
  });
});
