import { describe, expect, it } from 'vitest';
import { buildHealthSnapshotModel, renderHealthSnapshotChartSvg } from './healthSnapshot.js';

describe('Health Snapshot model & unified chart', () => {
  it('aggregates weight, sleep (hours & minutes), and steps across a 14-day window', () => {
    const records = [
      { date: '2026-11-16', weight: 62.4, sleepMinutes: 420, steps: 6400 },
      { date: '2026-11-20', weight: 62.0, sleepHours: 7.5 },
      { date: '2026-11-20', steps: 9100 }, // merged into 2026-11-20
      { date: '2026-11-29', weight: 61.6, sleepHours: 6.8, steps: 10500 }
    ];

    const model = buildHealthSnapshotModel(records, { days: 14, today: '2026-11-29' });
    expect(model.days).toBe(14);
    expect(model.startDate).toBe('2026-11-16');
    expect(model.endDate).toBe('2026-11-29');
    expect(model.isHistoricalWindow).toBe(false);
    expect(model.hasAnyOverall).toBe(true);
    expect(model.points).toHaveLength(14);

    const day20 = model.points.find(p => p.date === '2026-11-20');
    expect(day20).toMatchObject({ weight: 62, sleepHours: 7.5, steps: 9100, hasAny: true });

    expect(model.counts).toEqual({
      totalDaysWithData: 3,
      weightCount: 3,
      sleepCount: 3,
      stepsCount: 3
    });
    expect(model.latest.weight).toEqual({ value: 61.6, date: '2026-11-29', delta: -0.8, comparison: null });
    expect(model.latest.sleepHours).toEqual({ value: 6.8, date: '2026-11-29', avg: 7.1, comparison: null });
    expect(model.latest.steps).toEqual({ value: 10500, date: '2026-11-29', avg: 8667, comparison: null });
    expect(model.domains.weight.min).toBeGreaterThan(60);
    expect(model.domains.steps.min).toBe(0);
    expect(model.domains.steps.max).toBeGreaterThanOrEqual(11000);
  });

  it('anchors to the latest recorded date when data is strictly historical', () => {
    const model = buildHealthSnapshotModel([
      { date: '2026-09-01', weight: 58.2 },
      { date: '2026-09-05', weight: 57.9, sleepHours: 7.2, steps: 7200 }
    ], { days: 7, today: '2026-11-29' });

    expect(model.isHistoricalWindow).toBe(true);
    expect(model.endDate).toBe('2026-09-05');
    expect(model.startDate).toBe('2026-08-30');
    expect(model.counts.weightCount).toBe(2);
    expect(model.latest.weight?.delta).toBe(-0.3);
  });

  it('ignores future-dated measurements when building latest values and chart windows', () => {
    const model = buildHealthSnapshotModel([
      { date: '2026-11-28', weight: 61.2, sleepHours: 7, steps: 8000 },
      { date: '2026-11-30', weight: 59.5, sleepHours: 9, steps: 12000 },
      { date: '2026-12-01', weight: 58, sleepHours: 10, steps: 15000 }
    ], { days: 7, today: '2026-11-29' });

    expect(model.endDate).toBe('2026-11-29');
    expect(model.latest.weight).toMatchObject({ value: 61.2, date: '2026-11-28' });
    expect(model.latest.sleepHours).toMatchObject({ value: 7, date: '2026-11-28' });
    expect(model.latest.steps).toMatchObject({ value: 8000, date: '2026-11-28' });
    expect(model.points.some(point => point.date > model.today)).toBe(false);
  });

  it('does not treat future-only measurements as available history', () => {
    const model = buildHealthSnapshotModel([
      { date: '2026-11-30', weight: 59.5 }
    ], { days: 7, today: '2026-11-29' });

    expect(model.hasAnyOverall).toBe(false);
    expect(model.isHistoricalWindow).toBe(false);
    expect(model.endDate).toBe('2026-11-29');
    expect(model.latest.weight).toBeNull();
  });

  it('handles empty records cleanly', () => {
    const model = buildHealthSnapshotModel([], { days: 30, today: '2026-11-29' });
    expect(model.hasAnyOverall).toBe(false);
    expect(model.points).toHaveLength(30);
    expect(model.counts.totalDaysWithData).toBe(0);
    expect(model.latest).toEqual({ weight: null, sleepHours: null, steps: null });
  });

  it('renders unified multi-series SVG and respects series visibility toggles', () => {
    const model = buildHealthSnapshotModel([
      { date: '2026-11-25', weight: 61.8, sleepHours: 7.0, steps: 5400 },
      { date: '2026-11-29', weight: 61.3, sleepHours: 7.8, steps: 9200 }
    ], { days: 7, today: '2026-11-29' });

    const fullSvg = renderHealthSnapshotChartSvg(model);
    expect(fullSvg).toContain('role="group"');
    expect(fullSvg).not.toContain('role="img"');
    expect(fullSvg).toContain('<g aria-hidden="true">');
    expect(fullSvg).toContain('tabindex="0" role="button"');
    expect(fullSvg).toContain('class="hs-step-bar"');
    expect(fullSvg).toContain('class="hs-dot hs-dot-sleep"');
    expect(fullSvg).toContain('class="hs-dot hs-dot-weight"');
    expect(fullSvg).toContain('น้ำหนัก 61.3 กก. · นอน 7.8 ชม. · 9,200 ก้าว');
    expect(fullSvg).toContain('กก.');
    expect(fullSvg).toContain('0 ก้าว');

    // Toggle off Weight -> left axis switches cleanly to Sleep hours
    const noWeightSvg = renderHealthSnapshotChartSvg(model, {
      visibleSeries: { weight: false, sleepHours: true, steps: true }
    });
    expect(noWeightSvg).not.toContain('hs-dot-weight');
    expect(noWeightSvg).toContain('hs-dot-sleep');
    expect(noWeightSvg).toContain('hs-step-bar');
    expect(noWeightSvg).toContain('ชม.');
  });

  it('compares today values to the average of the immediately preceding selected period (7d vs 14d)', () => {
    const records = [
      // Preceding 7-day window for today=2026-11-29 is 2026-11-16..2026-11-22
      { date: '2026-11-17', weight: 62.0, sleepHours: 6.5, steps: 5000 },
      { date: '2026-11-20', weight: 63.0, sleepHours: 7.5, steps: 7000 },
      // Today (inside 2026-11-23..2026-11-29)
      { date: '2026-11-29', weight: 61.5, sleepHours: 8.0, steps: 6000 }
    ];

    // 7-day window: previous 7d averages -> weight 62.5, sleep 7.0, steps 6,000
    const m7 = buildHealthSnapshotModel(records, { days: 7, today: '2026-11-29' });
    expect(m7.prevPeriod).toEqual({ startDate: '2026-11-16', endDate: '2026-11-22' });
    expect(m7.latest.weight?.comparison).toEqual({
      currentValue: 61.5,
      currentDate: '2026-11-29',
      isToday: true,
      prevAvg: 62.5,
      prevCount: 2,
      diff: -1,
      direction: 'down'
    });
    expect(m7.latest.sleepHours?.comparison).toEqual({
      currentValue: 8,
      currentDate: '2026-11-29',
      isToday: true,
      prevAvg: 7,
      prevCount: 2,
      diff: 1,
      direction: 'up'
    });
    expect(m7.latest.steps?.comparison).toEqual({
      currentValue: 6000,
      currentDate: '2026-11-29',
      isToday: true,
      prevAvg: 6000,
      prevCount: 2,
      diff: 0,
      direction: 'flat'
    });

    // Switching to 14-day window moves those older records into current window -> no prev period records
    const m14 = buildHealthSnapshotModel(records, { days: 14, today: '2026-11-29' });
    expect(m14.latest.weight?.comparison).toBeNull();
    expect(m14.latest.sleepHours?.comparison).toBeNull();
    expect(m14.latest.steps?.comparison).toBeNull();
  });

  it('embeds exact weight, sleep, and step values in structured data-chart-rows tooltips and widens sparse hitboxes', () => {
    const model = buildHealthSnapshotModel([
      { date: '2026-11-25', weight: 61.35, sleepMinutes: 435, steps: 9240 },
      { date: '2026-11-29', weight: 61.0, steps: 5100 }
    ], { days: 14, today: '2026-11-29' });

    const svg = renderHealthSnapshotChartSvg(model);
    expect(svg).toContain('class="hs-dot-halo"');
    expect(svg).toContain('data-chart-rows="');
    expect(svg).toContain('61.35 กก.');
    expect(svg).toContain('7.25 ชม.');
    expect(svg).toContain('9,240 ก้าว');
    expect(svg).toContain('5,100 ก้าว');
    // Unlogged sleep on 2026-11-29 still renders structured row cleanly with '—'
    expect(svg).toContain('&quot;value&quot;:&quot;—&quot;');
  });

  it('supports switching between combo, line, and grouped bar chart visualization modes', () => {
    const model = buildHealthSnapshotModel([
      { date: '2026-11-25', weight: 61.8, sleepHours: 7.0, steps: 5400 },
      { date: '2026-11-29', weight: 61.3, sleepHours: 7.8, steps: 9200 }
    ], { days: 7, today: '2026-11-29' });

    const lineSvg = renderHealthSnapshotChartSvg(model, { chartMode: 'line' });
    expect(lineSvg).toContain('data-hs-chart-mode="line"');
    expect(lineSvg).toContain('class="hs-dot hs-dot-weight"');
    expect(lineSvg).toContain('class="hs-dot hs-dot-sleep"');
    expect(lineSvg).toContain('class="hs-dot hs-dot-steps"');
    expect(lineSvg).not.toContain('hs-step-bar');
    expect(lineSvg).not.toContain('hs-bar-weight');
    expect(lineSvg).toContain('&quot;label&quot;:&quot;ก้าวเดิน&quot;,&quot;value&quot;:&quot;9,200 ก้าว&quot;,&quot;color&quot;:&quot;#377BBF&quot;,&quot;shape&quot;:&quot;dot&quot;');

    const barSvg = renderHealthSnapshotChartSvg(model, { chartMode: 'bar' });
    expect(barSvg).toContain('data-hs-chart-mode="bar"');
    expect(barSvg).toContain('hs-bar hs-bar-weight');
    expect(barSvg).toContain('hs-bar hs-bar-sleep');
    expect(barSvg).toContain('hs-bar hs-step-bar hs-bar-steps');
    expect(barSvg).not.toContain('hs-dot-weight');
    expect(barSvg).not.toContain('hs-dot-sleep');
    expect(barSvg).toContain('&quot;label&quot;:&quot;น้ำหนัก&quot;,&quot;value&quot;:&quot;61.3 กก.&quot;,&quot;color&quot;:&quot;#194971&quot;,&quot;shape&quot;:&quot;bar&quot;');

    const filteredBarSvg = renderHealthSnapshotChartSvg(model, {
      chartMode: 'bar',
      visibleSeries: { weight: false, sleepHours: true, steps: true }
    });
    expect(filteredBarSvg).not.toContain('hs-bar-weight');
    expect(filteredBarSvg).toContain('hs-bar-sleep');
    expect(filteredBarSvg).toContain('hs-bar-steps');
  });
});
