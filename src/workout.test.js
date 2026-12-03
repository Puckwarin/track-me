import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  appendUniqueRoutineRows,
  buildShortRoutineRows,
  buildWorkoutCalendarMonth,
  buildWorkoutEvaluationPayload,
  computeDefaultCollapsedSections,
  findExistingExerciseImage,
  getNextDayRecoveryTargets
} from './workout.js';

const readSrc = relPath => readFileSync(resolve(process.cwd(), relPath), 'utf8');

describe('workout exercise auto-link and next-day recovery helpers', () => {
  it('reuses imageUrl from newest saved workout, saved templates, or cache case-insensitively', () => {
    const workouts = [
      {
        date: '2026-11-10',
        sections: {
          main: [{ name: 'Goblet Squat', imageUrl: 'https://example.com/old-squat.jpg' }]
        }
      },
      {
        date: '2026-11-20',
        sections: {
          main: [{ name: 'Goblet Squat', imageUrl: 'https://example.com/new-squat.jpg' }]
        }
      }
    ];
    const templates = [
      {
        name: 'Day B',
        sections: {
          warmup: [{ name: 'Cat-Cow', imageUrl: 'https://example.com/cat-cow.jpg' }]
        }
      }
    ];
    const cachedLookup = name => (String(name).toLowerCase() === 'plank' ? { url: 'https://example.com/plank.gif' } : null);

    expect(findExistingExerciseImage('  goblet squat ', { workouts, templates, cachedLookup })).toBe('https://example.com/new-squat.jpg');
    expect(findExistingExerciseImage('CAT-COW', { workouts, templates, cachedLookup })).toBe('https://example.com/cat-cow.jpg');
    expect(findExistingExerciseImage('Plank', { workouts, templates, cachedLookup })).toBe('https://example.com/plank.gif');
    expect(findExistingExerciseImage('Unknown Move', { workouts, templates, cachedLookup })).toBe('');
    expect(findExistingExerciseImage('', { workouts, templates, cachedLookup })).toBe('');
  });

  it('returns completed workouts from the previous day when selectedDate <= today', () => {
    const workouts = [
      { id: 'w1', date: '2026-11-23', status: 'done', title: 'Leg Day' },
      { id: 'w2', date: '2026-11-23', status: 'planned', title: 'Planned Walk' },
      { id: 'w3', date: '2026-11-22', status: 'done', title: 'Older' }
    ];

    expect(getNextDayRecoveryTargets(workouts, '2026-11-24', '2026-11-24').map(w => w.id)).toEqual(['w1']);
    expect(getNextDayRecoveryTargets(workouts, '2026-11-25', '2026-11-24')).toEqual([]);
    expect(getNextDayRecoveryTargets(workouts, '2026-11-23', '2026-11-24').map(w => w.id)).toEqual(['w3']);
  });

  it('builds and clears post-workout evaluation and next-day recovery payloads cleanly', () => {
    expect(buildWorkoutEvaluationPayload({
      completionStatus: 'complete',
      effortLevel: 'moderate',
      postSymptom: 'normal',
      nextDayRecovery: 'good'
    }, {
      status: 'done',
      workoutDate: '2026-11-28',
      today: '2026-11-29',
      isEdit: false
    })).toEqual({
      completionStatus: 'complete',
      effortLevel: 'moderate',
      sessionRpe: 6,
      postSymptom: 'normal',
      nextDayRecovery: 'good',
      nextDayRecoveryDate: '2026-11-29'
    });

    // Clearing fields while editing emits explicit nulls for Firestore updateDoc
    expect(buildWorkoutEvaluationPayload({
      completionStatus: '',
      effortLevel: '',
      postSymptom: '',
      nextDayRecovery: ''
    }, {
      status: 'done',
      workoutDate: '2026-11-28',
      today: '2026-11-29',
      isEdit: true,
      effortTouched: true
    })).toEqual({
      completionStatus: null,
      effortLevel: null,
      sessionRpe: null,
      postSymptom: null,
      nextDayRecovery: null,
      nextDayRecoveryDate: null
    });

    // Next-day recovery is omitted/nulled when workoutDate + 1 > today
    expect(buildWorkoutEvaluationPayload({
      completionStatus: 'partial',
      nextDayRecovery: 'good'
    }, {
      status: 'done',
      workoutDate: '2026-11-29',
      today: '2026-11-29',
      isEdit: false
    })).toEqual({
      completionStatus: 'partial'
    });

    // Reverting to planned while editing clears evaluation fields
    expect(buildWorkoutEvaluationPayload({
      completionStatus: 'complete',
      effortLevel: 'hard'
    }, {
      status: 'planned',
      workoutDate: '2026-11-29',
      today: '2026-11-29',
      isEdit: true
    })).toEqual({
      completionStatus: null,
      effortLevel: null,
      sessionRpe: null,
      postSymptom: null,
      nextDayRecovery: null,
      nextDayRecoveryDate: null
    });
  });
});

describe('workout UX simplification contracts (v6.6.0)', () => {
  it('auto-collapses empty warmup/cooldown while keeping main open and auto-expanding non-empty sections', () => {
    expect(computeDefaultCollapsedSections()).toEqual({
      warmup: true,
      main: false,
      cooldown: true
    });
    expect(computeDefaultCollapsedSections({ warmup: [], main: [], cooldown: [] })).toEqual({
      warmup: true,
      main: false,
      cooldown: true
    });
    expect(computeDefaultCollapsedSections({
      warmup: [{ name: 'Cat-Cow' }],
      main: [{ name: 'Squat' }],
      cooldown: []
    })).toEqual({
      warmup: false,
      main: false,
      cooldown: true
    });
    expect(computeDefaultCollapsedSections({
      warmup: [],
      main: [],
      cooldown: [{ name: 'Child Pose' }]
    })).toEqual({
      warmup: true,
      main: false,
      cooldown: false
    });
  });

  it('applies progressive disclosure on exercise rows, quiet secondary tools, editable evaluation section, and 2-line scannable day/history cards', () => {
    const src = readSrc('src/workout.js');

    // 1. Top toolbar separates quick-starts from quiet secondary utility tools
    expect(src).toContain('id="w-fill-images" class="btn btn-ghost btn-sm min-h-[44px] text-slate-600"');
    expect(src).toContain('id="w-clear" class="btn btn-ghost btn-sm min-h-[44px] text-slate-500"');

    // 2. Section collapse defaults wired in state reset, record edit, template load, and import apply
    expect(src).toContain('collapsedSections = computeDefaultCollapsedSections(draft)');
    expect(src).toContain('collapsedSections = computeDefaultCollapsedSections()');

    // 3. Exercise row progressive disclosure & 3-column core numeric grid
    expect(src).toContain('expandedRowMore = new WeakSet()');
    expect(src).toContain('<div class="grid grid-cols-3 gap-1.5 items-end">');
    expect(src).toContain('<details data-row-more data-ref-box class="tm-details text-xs text-slate-600 border-t border-slate-200/70 pt-1"${isRowOpen ? \' open\' : \'\'}>');
    expect(src).toContain('รายละเอียด · หน่วย / โน้ต / รูป');
    expect(src).toContain('for="w-${k}-${i}-repUnit"');
    expect(src).toContain('for="w-${k}-${i}-note"');
    expect(src).toContain('for="w-${k}-${i}-imageUrl"');

    // 4. Scannable 2-line day plan and history summary layout
    expect(src).toContain('data-row-inline-meta');
    expect(src).toContain('const metricLine = [');
    expect(src).toContain('const histMetrics = [');

    // 5. Quiet secondary bottom template actions preserving primary CTA contrast + editable post-workout evaluation
    expect(src).toContain('id="w-copy-tpl" class="btn btn-ghost btn-sm min-h-[44px] text-slate-500 hover:text-slate-800"');
    expect(src).toContain('id="w-tpl-save" class="btn btn-ghost btn-sm min-h-[44px] text-slate-500 hover:text-slate-800"');
    expect(src).toContain('id="w-eval-more"');
    expect(src).toContain('data-w-eval-comp');
    expect(src).toContain('data-w-eval-effort');
    expect(src).toContain('data-w-eval-symptom');
    expect(src).toContain('data-w-eval-recovery');

    // 6. Simplified quick-start bar, slim empty optional sections, and collapsible secondary tools drawer (v6.8.0)
    expect(src.indexOf('id="w-tpl"')).toBeLessThan(src.indexOf('id="w-form-core"'));
    expect(src).toContain('id="w-form-tools"');
    expect(src).toContain("if (isCollapsed && rows.length === 0 && k !== 'main')");
    expect(src).toContain('data-quick-routine="${k}"');
  });

  it('builds short warm-up & cool-down routines before/after main workout and appends without duplicates (v6.9.0)', () => {
    const upperWarmup = buildShortRoutineRows('warmup', 'upper', {
      imageLookup: name => (name === 'Arm Circles' ? 'https://example.com/arm-circles.jpg' : '')
    });
    expect(upperWarmup.length).toBeGreaterThanOrEqual(2);
    expect(upperWarmup[0]).toMatchObject({
      name: 'Arm Circles',
      repUnit: 'sec',
      imageUrl: 'https://example.com/arm-circles.jpg'
    });

    for (const type of ['upper', 'lower', 'walk', 'pilates', 'stretch', 'full', 'other']) {
      expect(buildShortRoutineRows('warmup', type, { imageLookup: null }).length).toBeGreaterThanOrEqual(2);
      expect(buildShortRoutineRows('cooldown', type, { imageLookup: null }).length).toBeGreaterThanOrEqual(2);
    }
    expect(buildShortRoutineRows('main', 'upper')).toEqual([]);

    const appended = appendUniqueRoutineRows(
      [{ name: '  ' }, { name: 'cat-cow', sets: 1, reps: 30, repUnit: 'sec' }],
      upperWarmup
    );
    expect(appended.rows.map(r => r.name)).toEqual(['cat-cow', 'Arm Circles', 'Slow Shoulder Taps']);
    expect(appended.addedCount).toBe(2);
  });

  it('builds monthly workout calendar with done/planned counts, month boundaries, and totalMinutes', () => {
    const workouts = [
      { id: 'w1', date: '2026-11-05', status: 'done', durationMin: 35 },
      { id: 'w2', date: '2026-11-05', status: 'done', durationMin: 15 },
      { id: 'w3', date: '2026-11-12', status: 'planned', durationMin: 40 },
      { id: 'w4', date: '2026-10-31', status: 'done', durationMin: 20 }
    ];
    const cal = buildWorkoutCalendarMonth(workouts, 2026, 10, '2026-11-12');
    expect(cal.year).toBe(2026);
    expect(cal.month).toBe(10);
    expect(cal.daysInMonth).toBe(30);
    expect(cal.completedDays).toBe(1);
    expect(cal.completedSessions).toBe(2);
    expect(cal.plannedDays).toBe(1);
    expect(cal.plannedSessions).toBe(1);
    expect(cal.totalMinutes).toBe(50);

    const day5 = cal.days.find(d => d.date === '2026-11-05');
    const day12 = cal.days.find(d => d.date === '2026-11-12');
    expect(day5).toMatchObject({ doneCount: 2, plannedCount: 0, totalMinutes: 50, isToday: false });
    expect(day12).toMatchObject({ doneCount: 0, plannedCount: 1, isToday: true });

    const src = readSrc('src/workout.js');
    expect(src).toContain('id="w-cal-card"');
    expect(src).toContain('id="w-cal-grid"');
    expect(src).toContain('id="w-cal-selected-bar"');
  });
});

