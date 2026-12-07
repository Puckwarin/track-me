import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { aggregateDailyComparison, aggregateMonthlyOverview } from './overviewLogic.js';
import {
  OVERVIEW_CATEGORIES,
  buildMultiCategoryComparisonHtml,
  renderFinanceGroupedBarSvg,
  renderMultiCategoryOverlaySvg
} from './overviewCharts.js';

describe('overviewCharts multi-category comparison and History & Reports UX upgrades', () => {
  it('supports all 6 categories in overlay chart with real-unit tooltip payloads', () => {
    const daily = aggregateDailyComparison({
      start: '2026-11-16',
      end: '2026-11-18',
      today: '2026-11-18',
      food: [
        { date: '2026-11-16', calories: 1650, protein: 90 },
        { date: '2026-11-18', calories: 1900, protein: 105 }
      ],
      body: [
        { date: '2026-11-16', weight: 55.2, waist: 72.0, sleepHours: 7.5, steps: 8200 },
        { date: '2026-11-18', weight: 54.8, waist: 71.5, sleepHours: 6.8, steps: 9600 }
      ],
      workouts: [
        { date: '2026-11-16', status: 'done', durationMin: 45 },
        { date: '2026-11-18', status: 'done', durationMin: 30 }
      ],
      expenses: [
        { date: '2026-11-16', type: 'expense', amount: 350 },
        { date: '2026-11-18', type: 'income', amount: 2000 },
        { date: '2026-11-18', type: 'expense', amount: 500 }
      ]
    });

    const svg = renderMultiCategoryOverlaySvg(daily, {
      categories: OVERVIEW_CATEGORIES.map(c => c.key),
      subMetrics: { food: 'cal', workout: 'minutes', finance: 'expense', body: 'waist' },
      granularity: 'daily'
    });

    expect(svg).toContain('<svg');
    expect(svg).toContain('data-chart-rows=');
    expect(svg).toContain('1,650 kcal');
    expect(svg).toContain('7.5 ชม.');
    expect(svg).toContain('8,200 ก้าว');
    expect(svg).toContain('45 นาที');
    expect(svg).toContain('฿350');
    expect(svg).toContain('72.0 ซม.');
  });

  it('renders grouped income/expense bar chart with both values in interactive rows', () => {
    const monthly = aggregateMonthlyOverview({
      monthsCount: 3,
      today: '2026-11-20',
      expenses: [
        { date: '2026-10-05', type: 'income', amount: 30000 },
        { date: '2026-10-10', type: 'expense', amount: 12000 },
        { date: '2026-11-01', type: 'expense', amount: 4500 }
      ]
    });

    const svg = renderFinanceGroupedBarSvg(monthly.months, { granularity: 'monthly' });
    expect(svg).toContain('<svg');
    expect(svg).toContain('฿30,000');
    expect(svg).toContain('฿12,000');
    expect(svg).toContain('+฿18,000');
  });

  it('renders the Multi-Category Comparison Hub with all 6 category toggles and view switchers', () => {
    const html = buildMultiCategoryComparisonHtml({
      rows: [],
      granularity: 'daily',
      targets: { kcal: 1800, protein: 100 },
      periodLabel: 'สัปดาห์นี้'
    });

    expect(html).toContain('id="ov-compare-hub"');
    for (const key of ['food', 'sleep', 'steps', 'workout', 'finance', 'body']) {
      expect(html).toContain(`data-ov-cat="${key}"`);
    }
    expect(html).toContain('data-ov-mode="overlay"');
    expect(html).toContain('data-ov-mode="grid"');
    expect(html).toContain('data-ov-mode="table"');
    expect(html).toContain('data-ov-sub="body"');
    expect(html).toContain('รอบเอว (ซม.)');
    expect(html).toContain('สะโพก (ซม.)');
    expect(html).toContain('รอบอก (ซม.)');
  });

  it('includes drill-down links, sticky table headers, sleep/expense reports, and presets in History & Reports', () => {
    const weeklySrc = readFileSync('src/weekly.js', 'utf8');
    expect(weeklySrc).toContain('data-page-go=');
    expect(weeklySrc).toContain('deltaKind === \'within_period\'');
    expect(weeklySrc).toContain('แยกจากช่วงเวลาประวัติที่เลือกด้านบน');

    const dashSrc = readFileSync('src/dashboard.js', 'utf8');
    expect(dashSrc).toContain('sticky left-0');
    expect(dashSrc).toContain('buildMultiCategoryComparisonHtml');

    const reportsSrc = readFileSync('src/reports.js', 'utf8');
    expect(reportsSrc).toContain('id="r-presets"');
    expect(reportsSrc).toContain('id="r-use-overview"');
    expect(reportsSrc).toContain('id="r-inc-sleep"');
    expect(reportsSrc).toContain('id="r-inc-expense"');
    expect(reportsSrc).toContain('<option value="sleep">');
    expect(reportsSrc).toContain('<option value="expense">');
    expect(reportsSrc).toContain('rows.length <= 1');
  });
});
