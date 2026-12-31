import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DAILY_ENCOURAGEMENTS,
  HOME_WIDGET_DEFS,
  HOME_WIDGET_IDS,
  buildHomeDayEntries,
  dailyEncouragementForDate,
  formatHomeCalendarJumpLabel,
  getHomeWidgetConfig,
  saveHomeWidgetConfig
} from './home.js';
import { state } from './state.js';

describe('home widget customization contract', () => {
  const originalHomeWidgets = state.homeWidgets;
  const originalProfile = state.profile;
  const originalUid = state.uid;
  const originalPlanner = state.planner;
  const originalWorkouts = state.workouts;
  const originalPetCare = state.petCare;
  const originalReplacements = state.replacements;
  let values;

  beforeEach(() => {
    state.homeWidgets = null;
    state.profile = null;
    state.uid = 'user-a';
    state.planner = null;
    state.workouts = [];
    state.petCare = [];
    state.replacements = [];
    values = new Map();
    vi.stubGlobal('localStorage', {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: key => values.delete(key)
    });
  });

  afterEach(() => {
    state.homeWidgets = originalHomeWidgets;
    state.profile = originalProfile;
    state.uid = originalUid;
    state.planner = originalPlanner;
    state.workouts = originalWorkouts;
    state.petCare = originalPetCare;
    state.replacements = originalReplacements;
    vi.unstubAllGlobals();
  });

  it('exposes stable widget IDs and definitions matching all slots (with Weekly Planner merged into Daily Overview)', () => {
    expect(HOME_WIDGET_IDS).toEqual([
      'day-calendar',
      'shortcuts',
      'daily-overview',
      'summary'
    ]);
    expect(HOME_WIDGET_DEFS.map(def => def.id)).toEqual(HOME_WIDGET_IDS);
  });

  it('returns default order, empty hidden set, and empty shortcuts when unconfigured', () => {
    const cfg = getHomeWidgetConfig();
    expect(cfg.order).toEqual(HOME_WIDGET_IDS);
    expect([...cfg.hidden]).toEqual([]);
    expect(cfg.pinnedShortcuts).toEqual([]);
  });

  it('applies custom order, hidden widgets, and pinnedShortcuts while discarding invalid or legacy planner IDs', () => {
    state.homeWidgets = {
      order: ['daily-overview', 'planner', 'unknown-widget', 'quick-access'],
      hidden: ['planner', 'summary'],
      pinnedShortcuts: ['food', 'expense', '', null]
    };

    const cfg = getHomeWidgetConfig();
    expect(cfg.order).toEqual([
      'daily-overview',
      'day-calendar',
      'shortcuts',
      'summary'
    ]);
    expect([...cfg.hidden]).toEqual(['summary']);
    expect(cfg.pinnedShortcuts).toEqual(['food', 'expense']);
  });

  it('reads from state.profile.homeWidgets or localStorage and survives malformed JSON', () => {
    state.profile = {
      homeWidgets: {
        order: ['daily-overview', 'summary'],
        hidden: ['daily-overview'],
        pinnedShortcuts: ['workout']
      }
    };
    let cfg = getHomeWidgetConfig();
    expect(cfg.order[0]).toBe('daily-overview');
    expect(cfg.hidden.has('daily-overview')).toBe(true);
    expect(cfg.pinnedShortcuts).toEqual(['workout']);

    state.profile = null;
    vi.stubGlobal('localStorage', {
      getItem: key => key === 'trackme_home_widgets:v1:user-a' ? '{bad-json' : null,
      setItem: () => {}
    });
    cfg = getHomeWidgetConfig();
    expect(cfg.order).toEqual(HOME_WIDGET_IDS);
    expect([...cfg.hidden]).toEqual([]);
  });

  it('stores widget preferences under the active account and sanitizes values', () => {
    expect(saveHomeWidgetConfig({
      order: ['daily-overview', 'daily-overview', 'invalid'],
      hidden: ['summary', 'planner', 'invalid'],
      pinnedShortcuts: ['food', 'food', 'invalid']
    })).toBe(true);

    expect(JSON.parse(values.get('trackme_home_widgets:v1:user-a'))).toEqual({
      order: ['daily-overview', 'day-calendar', 'shortcuts', 'summary'],
      hidden: ['summary'],
      pinnedShortcuts: ['food']
    });
    state.uid = 'user-b';
    state.homeWidgets = null;
    expect(getHomeWidgetConfig().order).toEqual(HOME_WIDGET_IDS);
  });

  it('preserves user custom order even when summary is moved before daily-overview', () => {
    state.homeWidgets = {
      order: ['summary', 'daily-overview', 'shortcuts'],
      hidden: [],
      pinnedShortcuts: []
    };
    expect(getHomeWidgetConfig().order).toEqual([
      'summary',
      'daily-overview',
      'shortcuts',
      'day-calendar'
    ]);
  });

  it('does not read or save preferences without a signed-in account', () => {
    state.uid = null;
    values.set('trackme_home_widgets', JSON.stringify({ hidden: ['summary'] }));
    expect(getHomeWidgetConfig().hidden.has('summary')).toBe(false);
    expect(saveHomeWidgetConfig({ hidden: ['summary'] })).toBe(false);
  });

  it('rotates daily encouragement deterministically by date with varied positive phrases', () => {
    expect(DAILY_ENCOURAGEMENTS.length).toBeGreaterThanOrEqual(20);
    const sameDayA = dailyEncouragementForDate('2026-11-25');
    const sameDayB = dailyEncouragementForDate('2026-11-25');
    expect(sameDayA).toBe(sameDayB);
    expect(DAILY_ENCOURAGEMENTS).toContain(sameDayA);

    const weekPhrases = [];
    for (let d = 20; d <= 29; d += 1) {
      weekPhrases.push(dailyEncouragementForDate(`2026-11-${d}`));
    }
    expect(new Set(weekPhrases).size).toBeGreaterThanOrEqual(7);
  });

  it('integrates Weekly Planner controls directly into Daily Overview without static Firestore imports or separate #home-planner widget', () => {
    state.planner = {
      doneMap: { '2026-12-28': ['r-week'] },
      routines: [
        { id: 'r-week', title: 'ล้างจาน', days: [0], weekStart: '2026-12-28', icon: '🍽️' },
        { id: 'r-other-week', title: 'ซักผ้า', days: [0], weekStart: '2026-12-21', icon: '🧺' },
        { id: 'r-move', title: 'รดน้ำต้นไม้', days: [0], weekStart: '2026-12-28', icon: '🪴' },
        { id: 'r-skip', title: 'งดวันนี้', days: [0], weekStart: '2026-12-28' }
      ],
      moves: [{ routineId: 'r-move', from: '2026-12-28', to: '2026-12-29' }],
      skips: [{ routineId: 'r-skip', date: '2026-12-28' }]
    };

    const mon = buildHomeDayEntries('2026-12-28');
    expect(mon.entries.map(e => e.id)).toEqual(['r-week']);
    expect(mon.completed.map(e => e.id)).toEqual(['r-week']);

    const tue = buildHomeDayEntries('2026-12-29');
    expect(tue.entries.map(e => e.id)).toEqual(['r-move']);

    const homeSrc = readFileSync(resolve(process.cwd(), 'src/home.js'), 'utf8');
    expect(homeSrc).not.toContain('id="home-planner"');
    expect(homeSrc).not.toContain('id="home-planner-open"');
    expect(homeSrc).not.toMatch(/^\s*import\s+[^;]*from\s+['"]\.\/planner\.js['"]/m);
    expect(homeSrc).not.toMatch(/^\s*import\s+[^;]*firestoreRecordStore['"]/m);
    expect(homeSrc).toContain('data-home-task-add=');
    expect(homeSrc).toContain('data-home-task-edit=');
    expect(homeSrc).toContain('data-home-task-move=');
    expect(homeSrc).toContain('data-home-task-del=');
    expect(homeSrc).toContain("addEventListener('trackme:planner-change'");
  });

  it('aligns Home calendar modal jump button label with the selected preview date', () => {
    const today = '2026-12-30';
    expect(formatHomeCalendarJumpLabel(today, today)).toBe('ดูวันนี้');
    expect(formatHomeCalendarJumpLabel('2026-12-25', today)).toBe('ดูวันที่นี้');
    expect(formatHomeCalendarJumpLabel('2027-01-05', today)).toBe('ดูวันที่นี้');

    const homeSrc = readFileSync(resolve(process.cwd(), 'src/home.js'), 'utf8');
    expect(homeSrc).toContain('formatHomeCalendarJumpLabel(previewDate, today)');
  });
});
