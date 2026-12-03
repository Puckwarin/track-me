import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  buildExerciseFeedbackSummary,
  buildSessionReflectPayload,
  COMPLETION_STATUSES,
  countTotalSets,
  EFFORT_LEVELS,
  findNextIncompleteSetIndex,
  formatExercisePrescription,
  formatFeelingLabel,
  formatRestAlertModeLabel,
  formatRestClock,
  getMainExerciseIndices,
  nextRestAlertMode,
  playRestChime,
  REST_ALERT_MODES,
  suggestNextProgression,
  summarizeSessionNextStep,
  triggerRestCompleteAlert,
  WORKOUT_SYMPTOMS
} from './workoutActive.js';

describe('workoutActive helpers', () => {
  it('formats weight, sets, reps, and per-side labels clearly', () => {
    expect(formatExercisePrescription({
      name: 'Goblet Squat',
      weightKg: 2,
      sets: 2,
      reps: 10,
      repUnit: 'reps',
      perSide: false
    })).toEqual({
      count: 2,
      weightText: '2 kg',
      setRepText: '2 × 10 ครั้ง'
    });

    expect(formatExercisePrescription({
      name: 'Standing RDL',
      weightKg: 3,
      sets: 3,
      reps: 12,
      repUnit: 'reps',
      perSide: true
    })).toEqual({
      count: 3,
      weightText: '3 kg/ข้าง',
      setRepText: '3 × 12 ครั้ง'
    });

    expect(formatExercisePrescription({
      name: 'March in Place',
      sets: 1,
      reps: 60,
      repUnit: 'sec',
      perSide: false
    })).toEqual({
      count: 1,
      weightText: '',
      setRepText: '60 วินาที'
    });

    expect(formatExercisePrescription({
      name: 'Standing Quad Stretch',
      sets: 1,
      reps: 20,
      repUnit: 'sec',
      perSide: true
    })).toEqual({
      count: 1,
      weightText: '',
      setRepText: '20 วินาที/ข้าง'
    });
  });

  it('counts total sets safely across exercises with clamped bounds', () => {
    expect(countTotalSets([
      { sets: 1 },
      { sets: 3 },
      { sets: 0 },
      { sets: 40 }
    ])).toBe(35);
    expect(countTotalSets([])).toBe(0);
  });

  it('finds next incomplete set index and formats rest clock cleanly', () => {
    expect(findNextIncompleteSetIndex([false, false, false])).toBe(0);
    expect(findNextIncompleteSetIndex([true, false, true])).toBe(1);
    expect(findNextIncompleteSetIndex([true, true])).toBe(-1);
    expect(findNextIncompleteSetIndex([])).toBe(-1);

    expect(formatRestClock(90)).toBe('01:30');
    expect(formatRestClock(60)).toBe('01:00');
    expect(formatRestClock(5)).toBe('00:05');
    expect(formatRestClock(0)).toBe('00:00');
    expect(formatRestClock(-4)).toBe('00:00');
  });

  it('uses slide-first hero media stage, compact title, large timers, rest dropdown + inline auto checkbox, and tap-to-toggle timer without pause/skip buttons', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/workoutActive.js'), 'utf8');
    const css = readFileSync(resolve(process.cwd(), 'src/style.css'), 'utf8');
    expect(src).toContain("let viewMode = 'focus';");
    expect(src).toContain('class="wa-media-stage');
    expect(src).toContain('text-sm sm:text-base font-bold text-slate-800');
    expect(src).toContain('id="wa-view-mode-btn"');
    expect(src).toContain('id="wa-focus-bar"');
    expect(src).toContain('id="wa-rest-dock"');
    expect(src).toContain('id="wa-rest-select"');
    expect(src).toContain('id="wa-auto-rest"');
    expect(src).toContain('id="wa-rest-start-quick"');
    expect(src).toContain('wa-elapsed-clock text-base sm:text-xl');
    expect(src).toContain('class="wa-header-progress"');
    expect(src).toContain('data-next-set="${ri}"');
    expect(src).toContain("iconSvg('arrow-left', { size: 15 })");
    expect(src).not.toContain('id="wa-rest-cfg-btn"');
    expect(src).not.toContain('id="active-rest-pause"');
    expect(src).not.toContain('id="active-rest-stop"');
    expect(src).not.toContain('←');
    expect(src).not.toContain('lg:grid-cols-2');

    // Dropdown and auto checkbox live inline together inside bottom bar
    const footerSlice = src.slice(src.indexOf('id="wa-play-footer"'), src.indexOf('id="wa-reflect-footer"'));
    expect(footerSlice).toContain('id="wa-rest-start-quick"');
    expect(footerSlice).toContain('id="wa-rest-select"');
    expect(footerSlice).toContain('id="wa-auto-rest"');

    // Image stage placed before focus bar in focus DOM order & enlarged in CSS
    expect(src.indexOf('${groups}')).toBeLessThan(src.indexOf('id="wa-focus-bar"'));
    expect(css).toContain('height: clamp(20.5rem, 58dvh, 36rem);');
    expect(css).toContain('.wa-timer-btn');
    expect(css).toContain('.wa-rest-select');
    expect(css).toContain('.wa-auto-inline');
    expect(css).toContain('.wa-bottom-bar');
  });

  it('suggests next-session progression based on RPE, RIR, and set completion', () => {
    expect(suggestNextProgression({})).toBeNull();
    expect(suggestNextProgression({ rpe: 6, rir: 3, completedSets: 3, plannedSets: 3 })?.action).toBe('increase');
    expect(suggestNextProgression({ rpe: 9, rir: 0, completedSets: 3, plannedSets: 3 })?.action).toBe('deload');
    expect(suggestNextProgression({ rpe: 8, rir: 1, completedSets: 2, plannedSets: 3 })?.action).toBe('deload');
    expect(suggestNextProgression({ rpe: 8, rir: 2, completedSets: 3, plannedSets: 3 })?.action).toBe('maintain');
  });

  it('builds exercise feedback summary only for main exercises and summarizes session next step', () => {
    const rows = [
      { name: 'March in Place', section: 'warmup', sets: 1 },
      { name: 'Goblet Squat', section: 'main', sets: 3 },
      { name: 'Dumbbell Row', section: 'main', sets: 3 },
      { name: 'Hamstring Stretch', section: 'cooldown', sets: 1 }
    ];
    expect(getMainExerciseIndices(rows)).toEqual([1, 2]);
    expect(getMainExerciseIndices([
      { name: 'March', section: 'warmup', sets: 1 },
      { name: 'Stretch', section: 'cooldown', sets: 1 }
    ])).toEqual([]);

    const summary = buildExerciseFeedbackSummary(
      rows,
      {
        0: { rpe: 5, rir: 4 },
        1: { rpe: 6, rir: 3 },
        2: { rpe: 8, rir: 2 },
        3: { rpe: 5, rir: 4 }
      },
      { 0: 1, 1: 3, 2: 3, 3: 1 }
    );
    expect(summary).toHaveLength(2);
    expect(summary[0]).toMatchObject({ name: 'Goblet Squat', section: 'main', rpe: 6, rir: 3, nextAction: 'increase' });
    expect(summary[1]).toMatchObject({ name: 'Dumbbell Row', section: 'main', rpe: 8, rir: 2, nextAction: 'maintain' });
    expect(summarizeSessionNextStep(summary)).toContain('1 ท่า');
    expect(formatFeelingLabel('good')).toContain('กำลังดี');
  });

  it('exports updated session reflection choices and builds reflect payload with effort-to-RPE mapping', () => {
    expect(COMPLETION_STATUSES.map(c => c.label)).toEqual(['ทำครบ', 'ทำบางส่วน']);
    expect(EFFORT_LEVELS.map(e => e.label)).toEqual([
      '4-5 ค่อนข้างสบาย',
      '6 เริ่มเหนื่อยแต่ยังควบคุม',
      '7 หนักพอสมควร',
      '8-10 หนักมาก/ใกล้หมดแรง'
    ]);
    expect(WORKOUT_SYMPTOMS.map(s => s.label)).toEqual([
      'ปกติ',
      'คอหรือบ่าตึง',
      'แขนหรือขาล้ามาก',
      'ปวดหรือมีอาการผิดปกติ'
    ]);

    expect(buildSessionReflectPayload({})).toBeNull();

    const payload = buildSessionReflectPayload({
      completionStatus: 'complete',
      effortLevel: 'hard',
      postSymptom: 'normal',
      reflectionNote: '  คุมจังหวะได้ดีมาก  ',
      exerciseFeedback: [{ name: 'Goblet Squat', section: 'main', rpe: 7, rir: 3 }]
    });
    expect(payload).toEqual({
      completionStatus: 'complete',
      effortLevel: 'hard',
      sessionRpe: 7,
      postSymptom: 'normal',
      reflectionNote: 'คุมจังหวะได้ดีมาก',
      exerciseFeedback: [{ name: 'Goblet Squat', section: 'main', rpe: 7, rir: 3 }]
    });
  });

  it('cycles rest alert modes and triggers subtle sound/vibration safely at 00:00 (v6.9.0)', () => {
    expect(REST_ALERT_MODES).toEqual(['all', 'vibrate', 'sound', 'off']);
    expect(nextRestAlertMode('all')).toBe('vibrate');
    expect(nextRestAlertMode('vibrate')).toBe('sound');
    expect(nextRestAlertMode('sound')).toBe('off');
    expect(nextRestAlertMode('off')).toBe('all');

    expect(formatRestAlertModeLabel('all')).toBe('เสียง + สั่น');
    expect(formatRestAlertModeLabel('vibrate')).toBe('สั่นเท่านั้น');
    expect(formatRestAlertModeLabel('sound')).toBe('เสียงเบา ๆ');
    expect(formatRestAlertModeLabel('off')).toBe('ปิดเสียง/สั่น');

    const playChime = vi.fn(() => true);
    const vibrate = vi.fn(() => true);
    expect(triggerRestCompleteAlert({ mode: 'all', playChime, vibrate })).toEqual({ sounded: true, vibrated: true });
    expect(playChime).toHaveBeenCalledTimes(1);
    expect(vibrate).toHaveBeenCalledWith([120, 60, 120]);

    vi.clearAllMocks();
    expect(triggerRestCompleteAlert({ mode: 'sound', playChime, vibrate })).toEqual({ sounded: true, vibrated: false });
    expect(playChime).toHaveBeenCalledTimes(1);
    expect(vibrate).not.toHaveBeenCalled();

    vi.clearAllMocks();
    expect(triggerRestCompleteAlert({ mode: 'vibrate', playChime, vibrate })).toEqual({ sounded: false, vibrated: true });
    expect(playChime).not.toHaveBeenCalled();
    expect(vibrate).toHaveBeenCalledTimes(1);

    vi.clearAllMocks();
    expect(triggerRestCompleteAlert({ mode: 'off', playChime, vibrate })).toEqual({ sounded: false, vibrated: false });
    expect(playChime).not.toHaveBeenCalled();
    expect(vibrate).not.toHaveBeenCalled();

    // Error-safe when hardware APIs throw
    expect(triggerRestCompleteAlert({
      mode: 'all',
      playChime: () => { throw new Error('blocked'); },
      vibrate: () => { throw new Error('unsupported'); }
    })).toEqual({ sounded: false, vibrated: false });

    const src = readFileSync(resolve(process.cwd(), 'src/workoutActive.js'), 'utf8');
    const css = readFileSync(resolve(process.cwd(), 'src/style.css'), 'utf8');
    expect(src).toContain('id="wa-rest-alert-btn"');
    expect(src).toContain('unlockRestAudio');
    expect(src).toContain('restEndAt');
    expect(src).toContain('visibilitychange');
    expect(src).toContain('dataset.restState');
    expect(css).toContain('.wa-icon-btn');
    expect(css).toContain('.wa-timer-btn.is-expired');
    expect(css).toContain('.wa-rest-time.is-expired');
    expect(css).toContain('wa-rest-blink');
    expect(css).toContain('wa-rest-flash-ring');
    expect(css).toContain('prefers-reduced-motion: reduce');
  });

  it('plays subtle chime immediately when AudioContext is running and resumes suspended contexts before scheduling notes', async () => {
    const makeMockCtx = (state = 'running') => {
      const starts = [];
      const stops = [];
      const mockNode = () => ({
        type: '',
        frequency: { setValueAtTime: vi.fn() },
        gain: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn()
        },
        connect: vi.fn(),
        start: vi.fn(t => starts.push(t)),
        stop: vi.fn(t => stops.push(t))
      });
      return {
        state,
        currentTime: 10,
        destination: {},
        starts,
        stops,
        resume: vi.fn(async function () {
          this.state = 'running';
        }),
        createOscillator: vi.fn(mockNode),
        createGain: vi.fn(mockNode)
      };
    };

    const runningCtx = makeMockCtx('running');
    expect(playRestChime(runningCtx)).toBe(true);
    expect(runningCtx.resume).not.toHaveBeenCalled();
    expect(runningCtx.createOscillator).toHaveBeenCalledTimes(2);
    expect(runningCtx.starts).toEqual([10, 10.14]);

    const suspendedCtx = makeMockCtx('suspended');
    let resolveResume;
    suspendedCtx.resume = vi.fn(() => new Promise(res => {
      resolveResume = () => {
        suspendedCtx.state = 'running';
        res();
      };
    }));
    expect(playRestChime(suspendedCtx)).toBe(true);
    expect(suspendedCtx.resume).toHaveBeenCalledTimes(1);
    expect(suspendedCtx.createOscillator).not.toHaveBeenCalled();

    resolveResume();
    await Promise.resolve();
    await Promise.resolve();
    expect(suspendedCtx.createOscillator).toHaveBeenCalledTimes(2);
    expect(suspendedCtx.starts).toEqual([10, 10.14]);

    expect(playRestChime({})).toBe(false);
  });
});
