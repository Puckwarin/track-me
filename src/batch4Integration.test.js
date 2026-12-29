import { describe, expect, it } from 'vitest';
import {
  OVERALL_BUDGET_KEY,
  appendGoalEntry,
  buildMonthlyBudgetHistory,
  buildMonthlyBudgetPayload,
  buildSavingsGoalPayload,
  calculateMonthlyBudgetTracker,
  editGoalDetailsPreservingHistory,
  summarizeGoals
} from './budgetGoalsLogic.js';
import { buildFinanceDashboardData } from './financeAnalytics.js';
import { buildFinanceDashboardHtml } from './financeDashboard.js';
import { buildFinancialReportData, resolveReportPeriod } from './financeReportsAnalytics.js';
import { buildFinanceReportsHtml } from './financeReports.js';
import { analyzeFinancialIntelligence, buildFinancialContext } from './financeIntelligence.js';
import { renderFinancialInsightsCardHtml } from './financeIntelligenceView.js';
import { filterTransactions, summarizeTransactions } from './transactionHelpers.js';

const CATS = ['อาหาร', 'เครื่องดื่ม/คาเฟ่', 'เดินทาง', 'ช้อปปิ้ง', 'อื่น ๆ'];

describe('Batch 4 — Cross-Feature Workflows & UX Contracts (WP6.1–WP6.4)', () => {
  describe('Workflow A — Transaction lifecycle propagates consistently across Dashboard, Budget, Reports & History', () => {
    it('stays consistent across add, edit, and delete while excluding transfers', () => {
      const today = '2026-04-20';
      const month = '2026-04';
      const settings = [
        buildMonthlyBudgetPayload(month, OVERALL_BUDGET_KEY, 10000),
        buildMonthlyBudgetPayload(month, 'อาหาร', 3000)
      ];

      // 1. Add income, expense, and transfer
      let records = [
        { id: 'i1', type: 'income', amount: 25000, category: 'เงินเดือน', date: '2026-04-01' },
        { id: 'e1', type: 'expense', amount: 1200, category: 'อาหาร', merchant: 'ร้านข้าว', date: '2026-04-05' },
        { id: 't1', type: 'transfer', amount: 5000, category: 'โอนระหว่างบัญชี', date: '2026-04-06' }
      ];

      const verifyConsistency = expectedFood => {
        const dash = buildFinanceDashboardData(records, { periodKey: 'month', today, selectedMonth: month });
        const tracker = calculateMonthlyBudgetTracker(records, settings, month, CATS);
        const report = buildFinancialReportData(records, { periodKey: 'this_month', today, selectedMonth: month });
        const hist = filterTransactions(records, { selectedMonth: month, type: 'expense' });
        const histSummary = summarizeTransactions(hist.items);

        expect(dash.summary.expense).toBe(expectedFood);
        expect(tracker.effectiveTotalSpent).toBe(expectedFood);
        expect(report.summary.expense).toBe(expectedFood);
        expect(histSummary.expense).toBe(expectedFood);
        expect(report.summary.transferTotal).toBe(5000);
        expect(dash.summary.transferCount).toBe(1);
        expect(tracker.transferCountExcluded).toBe(1);
      };

      verifyConsistency(1200);

      // 2. Add another food expense pushing food budget into near/over alert
      records = [...records, { id: 'e2', type: 'expense', amount: 2000, category: 'อาหาร', merchant: 'ชาบู', date: '2026-04-12' }];
      verifyConsistency(3200);
      const overTracker = calculateMonthlyBudgetTracker(records, settings, month, CATS);
      expect(overTracker.items.find(i => i.category === 'อาหาร')?.status).toBe('over');

      // 3. Edit expense amount down
      records = records.map(r => (r.id === 'e2' ? { ...r, amount: 800 } : r));
      verifyConsistency(2000);

      // 4. Delete edited expense
      records = records.filter(r => r.id !== 'e2');
      verifyConsistency(1200);
    });
  });

  describe('Workflow B — Financial Goal create, contribute, withdraw, edit & cross-view sync', () => {
    it('preserves history on edit and stays consistent across Dashboard and AI Insights', () => {
      const today = '2026-04-20';
      let goal = buildSavingsGoalPayload({
        planId: 'emergency_fund',
        name: 'เงินสำรองฉุกเฉิน',
        targetAmount: 20000,
        targetDate: '2026-10-31',
        note: 'แยกจากบัญชีธนาคารจริง'
      });

      // Contribute twice
      goal = appendGoalEntry(goal, { id: 'g1', type: 'contribution', amount: 4000, date: '2026-03-01', note: 'ออมรอบแรก' });
      goal = appendGoalEntry(goal, { id: 'g2', type: 'contribution', amount: 6000, date: '2026-04-01', note: 'ออมรอบสอง' });

      const midSummary = summarizeGoals([goal], { today });
      expect(midSummary.active[0].savedAmount).toBe(10000);
      expect(midSummary.active[0].remainingAmount).toBe(10000);
      expect(midSummary.active[0].rawPct).toBe(50);

      // Withdrawal
      goal = appendGoalEntry(goal, { id: 'g3', type: 'withdrawal', amount: 2000, date: '2026-04-10', note: 'ฉุกเฉินรถเสีย' });

      // Edit details while preserving ledger history
      goal = editGoalDetailsPreservingHistory(goal, { name: 'กองทุนฉุกเฉินครอบครัว', targetAmount: 25000 });
      expect(goal.items).toHaveLength(3);

      const finalSummary = summarizeGoals([goal], { today });
      expect(finalSummary.active[0].name).toBe('กองทุนฉุกเฉินครอบครัว');
      expect(finalSummary.active[0].savedAmount).toBe(8000);
      expect(finalSummary.active[0].remainingAmount).toBe(17000);

      const dashHtml = buildFinanceDashboardHtml({
        records: [{ id: 'i1', type: 'income', amount: 15000, category: 'เงินเดือน', date: '2026-04-01' }],
        periodKey: 'month',
        today,
        selectedMonth: '2026-04',
        goalsSummary: finalSummary
      });
      expect(dashHtml).toContain('กองทุนฉุกเฉินครอบครัว');
      expect(dashHtml).toContain('8,000');

      const ctx = buildFinancialContext({
        records: [{ id: 'i1', type: 'income', amount: 15000, category: 'เงินเดือน', date: '2026-04-01' }],
        settings: [goal],
        month: '2026-04',
        today,
        allowedCategories: CATS
      });
      const intel = analyzeFinancialIntelligence(ctx);
      expect(ctx.meta.hasGoals).toBe(true);
      expect(ctx.goals.activeGoals[0].savedAmount).toBe(8000);
      expect(ctx.goals.activeGoals[0].remainingAmount).toBe(17000);
      expect(Array.isArray(intel.goalInsights)).toBe(true);
    });
  });

  describe('Workflow C — UX consistency, ARIA validity, responsive grids & context forwarding', () => {
    const today = '2026-04-20';
    const records = [
      { id: 'i1', type: 'income', amount: 30000, category: 'เงินเดือน', date: '2026-04-01' },
      { id: 'e1', type: 'expense', amount: 2800, category: 'อาหาร', date: '2026-04-05' },
      { id: 'e2', type: 'expense', amount: 1500, category: 'เดินทาง', date: '2026-03-10' }
    ];
    const settings = [
      buildMonthlyBudgetPayload('2026-04', 'อาหาร', 3000),
      buildMonthlyBudgetPayload('2026-03', 'เดินทาง', 2000)
    ];

    it('forwards data-open-budget-month, removes invalid aria-pressed on tabs, and uses responsive 3-col KPI grid', () => {
      const dashTracker = calculateMonthlyBudgetTracker(records, settings, '2026-04', CATS);
      const dashHtml = buildFinanceDashboardHtml({
        records,
        periodKey: 'month',
        today,
        selectedMonth: '2026-04',
        budgetTracker: dashTracker
      });
      expect(dashHtml).toContain('data-open-budget-month="2026-04"');
      expect(dashHtml).toContain('bp-kpi-grid bp-kpi-grid--3');
      expect(dashHtml).not.toContain('!grid-cols-3');
      expect(dashHtml).not.toMatch(/role="tab"[^>]*aria-pressed=/);

      const repPeriod = resolveReportPeriod('last_month', { today, selectedMonth: '2026-04' });
      expect(repPeriod.end.slice(0, 7)).toBe('2026-03');
      const repTracker = calculateMonthlyBudgetTracker(records, settings, repPeriod.end.slice(0, 7), CATS);
      const repHistory = buildMonthlyBudgetHistory(records, settings, repPeriod.end.slice(0, 7), 6, CATS);
      const repHtml = buildFinanceReportsHtml({
        records,
        periodKey: 'last_month',
        today,
        selectedMonth: '2026-04',
        budgetReport: { tracker: repTracker, monthlyHistory: repHistory }
      });
      expect(repHtml).toContain('data-open-budget-month="2026-03"');
      expect(repHtml).toContain('bp-kpi-grid bp-kpi-grid--3');
      expect(repHtml).not.toContain('!grid-cols-3');
      expect(repHtml).not.toContain('ไม่มีการคาดการณ์หรือคำแนะนำทางการเงิน');
      expect(repHtml).not.toMatch(/role="tab"[^>]*aria-pressed=/);
    });

    it('forwards month context on open_budget actions in Financial Insights card', () => {
      const cardHtml = renderFinancialInsightsCardHtml({
        intelligence: {
          sourceLabel: 'ข้อมูลจริง เม.ย. 69',
          insights: [{
            category: 'budget',
            severity: 'near',
            title: 'งบอาหารใกล้เต็ม',
            detail: 'ใช้ไปแล้ว 93%',
            metric: '93%',
            action: { type: 'open_budget', month: '2026-04' }
          }],
          recommendations: []
        }
      });
      expect(cardHtml).toContain('data-open-budget-tab="budget"');
      expect(cardHtml).toContain('data-open-budget-month="2026-04"');
    });

    it('preserves drilldown category and date filtering cleanly in History helper', () => {
      const result = filterTransactions(records, {
        selectedMonth: '2026-04',
        type: 'expense',
        drill: {
          start: '2026-03-01',
          end: '2026-03-31',
          label: 'มี.ค. 69',
          categoryLabel: 'เดินทาง',
          rawCategories: ['เดินทาง']
        }
      });
      expect(result.valid).toBe(true);
      expect(result.items).toHaveLength(1);
      expect(result.items[0].id).toBe('e2');
    });
  });

  describe('Workflow D — Privacy & Account Isolation guarantees', () => {
    it('strips PII fields from Financial Context Builder and never shares records between datasets', () => {
      const ctxA = buildFinancialContext({
        records: [{ id: 'a1', uid: 'user-A', email: 'a@example.com', type: 'expense', amount: 500, category: 'อาหาร', date: '2026-04-02' }],
        settings: [],
        month: '2026-04',
        today: '2026-04-20',
        allowedCategories: CATS
      });
      const serialized = JSON.stringify(ctxA);
      expect(serialized).not.toContain('user-A');
      expect(serialized).not.toContain('a@example.com');
      expect(ctxA.cashflow.expense).toBe(500);

      const ctxB = buildFinancialContext({
        records: [{ id: 'b1', uid: 'user-B', email: 'b@example.com', type: 'expense', amount: 900, category: 'เดินทาง', date: '2026-04-03' }],
        settings: [],
        month: '2026-04',
        today: '2026-04-20',
        allowedCategories: CATS
      });
      expect(ctxB.cashflow.expense).toBe(900);
      expect(ctxB.topExpenseCategories[0].category).toBe('เดินทาง');
    });
  });
});
