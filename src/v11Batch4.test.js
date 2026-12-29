import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SANITIZERS } from './schema.js';
import {
  TYPES,
  formatWorkoutTypeLabel,
  analyzeSorenessCorrelation,
  suggestWorkoutMetadata,
  buildWeeklyWorkoutSummary,
  formatWeeklyWorkoutSummaryText,
  buildWorkoutCsvRows,
  formatWorkoutEvaluationParts
} from './workoutConstants.js';
import { inferWorkoutType } from './workoutParser.js';
import {
  getExerciseImages,
  addExerciseImage,
  setPrimaryExerciseImage,
  removeExerciseImage,
  getCachedExerciseImage
} from './exerciseMedia.js';
import {
  getHideShortRoutinesPref,
  setHideShortRoutinesPref,
  findLibraryExerciseMatch,
  collectExerciseImageUrls,
  buildExerciseFeedbackPatch,
  buildWorkoutEvaluationPayload
} from './workout.js';

const workoutSource = readFileSync(resolve(process.cwd(), 'src/workout.js'), 'utf8');
const workoutActiveSource = readFileSync(resolve(process.cwd(), 'src/workoutActive.js'), 'utf8');

function createLocalStorageMock() {
  const store = new Map();
  return {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key),
    clear: () => store.clear()
  };
}

describe('V1.1 Batch 4 — Workout Experience & Training Intelligence', () => {
  beforeEach(() => {
    const mockStorage = createLocalStorageMock();
    globalThis.localStorage = mockStorage;
    if (typeof window !== 'undefined') {
      Object.defineProperty(window, 'localStorage', { value: mockStorage, configurable: true });
    }
  });

  describe('WP4.1 — Cardio type, legacy compatibility & type filter', () => {
    it('supports cardio type in TYPES, schema sanitizers and parser while preserving walk', () => {
      expect(TYPES.cardio).toBe('คาร์ดิโอ (Cardio)');
      expect(TYPES.walk).toBeTruthy();

      const rec = SANITIZERS.workout_records({
        date: '2026-12-20',
        type: 'cardio',
        title: 'Zone 2 Run',
        durationMin: 35,
        status: 'done'
      });
      expect(rec?.type).toBe('cardio');

      const tpl = SANITIZERS.workout_templates({
        name: 'Cardio Base',
        type: 'cardio',
        durationMin: 30
      });
      expect(tpl?.type).toBe('cardio');

      expect(inferWorkoutType('คาร์ดิโอ วิ่ง HIIT 25 นาที', {})).toBe('cardio');
      expect(inferWorkoutType('เดินเร็วตอนเย็น 30 นาที', {})).toBe('walk');
    });

    it('renders legacy records without type as ยังไม่ระบุประเภท and includes type filter UI', () => {
      expect(formatWorkoutTypeLabel('', '')).toBe('ยังไม่ระบุประเภท');
      expect(formatWorkoutTypeLabel(undefined, undefined)).toBe('ยังไม่ระบุประเภท');
      expect(formatWorkoutTypeLabel('custom_legacy', 'บอดี้เวทเดิม')).toBe('บอดี้เวทเดิม');
      expect(formatWorkoutTypeLabel('cardio', '')).toBe('คาร์ดิโอ (Cardio)');

      expect(workoutSource).toContain('id="w-hist-type"');
      expect(workoutSource).toContain('value="uncategorized"');
      expect(workoutSource).toContain('formatWorkoutTypeLabel(w.type, w.typeLabel)');
    });
  });

  describe('WP4.2 — Extended Recovery, Soreness Correlation & Backward Compatibility', () => {
    it('sanitizes optional recovery/soreness fields and preserves legacy records without them', () => {
      const legacy = SANITIZERS.workout_records({
        date: '2026-12-10',
        type: 'upper',
        title: 'Legacy Upper',
        status: 'done'
      });
      expect(legacy?.type).toBe('upper');
      expect(legacy?.nextDayRecoveryScore).toBeUndefined();
      expect(legacy?.sorenessLevel).toBeUndefined();
      expect(legacy?.sorenessAreas).toBeUndefined();

      const rich = SANITIZERS.workout_records({
        date: '2026-12-21',
        type: 'lower',
        title: 'Leg Day',
        status: 'done',
        nextDayRecoveryScore: 7,
        sorenessLevel: 'moderate',
        sorenessAreas: ['quads', 'glutes', 'quads', 'invalid_area'],
        recoveryNote: 'ตึงต้นขาเล็กน้อยตอนขึ้นบันได',
        recoveryUnrelated: false,
        recoveryCauseNote: '  เดินเยอะ  '
      });
      expect(rich?.nextDayRecoveryScore).toBe(7);
      expect(rich?.sorenessLevel).toBe('moderate');
      expect(rich?.sorenessAreas).toEqual(['quads', 'glutes']);
      expect(rich?.recoveryNote).toBe('ตึงต้นขาเล็กน้อยตอนขึ้นบันได');
      expect(rich?.recoveryUnrelated).toBeUndefined();
      expect(rich?.recoveryCauseNote).toBe('  เดินเยอะ  ');
    });

    it('correlates soreness non-diagnostically and supports unrelated cause flag', () => {
      const lowerWorkout = {
        type: 'lower',
        muscleGroup: 'ขา, ก้น',
        sections: { main: [{ name: 'Goblet Squat' }, { name: 'Romanian Deadlift' }] }
      };
      const matched = analyzeSorenessCorrelation(lowerWorkout, ['quads', 'shoulder']);
      expect(matched.isPossibleMatch).toBe(true);
      expect(matched.matchedAreas).toEqual(['quads']);
      expect(matched.unmatchedAreas).toEqual(['shoulder']);
      expect(matched.message).toContain('ไม่ใช่การวินิจฉัยการบาดเจ็บ');

      const unrelated = analyzeSorenessCorrelation(lowerWorkout, ['quads'], { unrelated: true });
      expect(unrelated.isPossibleMatch).toBe(false);
      expect(unrelated.message).toContain('ไม่เกี่ยวข้องกับการฝึก');
    });

    it('keeps buildWorkoutEvaluationPayload backward compatible while emitting optional recovery fields when set', () => {
      const basic = buildWorkoutEvaluationPayload({
        feeling: 'good',
        completionStatus: 'full',
        effortLevel: 'moderate'
      });
      expect('nextDayRecoveryScore' in basic).toBe(false);
      expect('sorenessLevel' in basic).toBe(false);

      const extended = buildWorkoutEvaluationPayload({
        feeling: 'tired',
        nextDayRecoveryScore: 6,
        sorenessLevel: 'mild',
        sorenessAreas: ['back'],
        recoveryNote: 'นอนน้อย',
        recoveryUnrelated: true,
        recoveryCauseNote: 'นั่งทำงานนาน'
      }, { workoutDate: '2026-12-20', today: '2026-12-21' });
      expect(extended.nextDayRecoveryScore).toBe(6);
      expect(extended.sorenessLevel).toBe('mild');
      expect(extended.sorenessAreas).toEqual(['back']);
      expect(extended.recoveryNote).toBe('นอนน้อย');
      expect(extended.recoveryUnrelated).toBe(true);
      expect(extended.recoveryCauseNote).toBe('นั่งทำงานนาน');

      const parts = formatWorkoutEvaluationParts(extended);
      expect(parts.some(p => p.includes('6/10'))).toBe(true);
      expect(parts.some(p => p.includes('ความตึง'))).toBe(true);
    });
  });

  describe('WP4.3 — Hide/Show short warm-up & cool-down without deleting data', () => {
    it('persists hide preference in localStorage and keeps quick routine buttons intact', () => {
      expect(getHideShortRoutinesPref()).toBe(false);
      setHideShortRoutinesPref(true);
      expect(getHideShortRoutinesPref()).toBe(true);
      setHideShortRoutinesPref(false);
      expect(getHideShortRoutinesPref()).toBe(false);

      expect(workoutSource).toContain('data-toggle-short-routines');
      expect(workoutSource).toContain('data-quick-routine=');
    });
  });

  describe('WP4.4 — Weekly Workout Summary, Unrecorded vs Zero & CSV Export', () => {
    it('computes weekly summary accurately and distinguishes unrecorded duration/reps from 0', () => {
      const unrecorded = buildWeeklyWorkoutSummary([
        {
          id: 'w1',
          date: '2026-12-21',
          status: 'done',
          type: 'upper',
          muscleGroup: 'อก, หลัง',
          sections: { main: [{ name: 'Push-up', sets: 3 }] }
        },
        {
          id: 'w2',
          date: '2026-12-22',
          status: 'planned',
          type: 'lower',
          durationMin: 40
        }
      ], '2026-12-21');
      expect(unrecorded.trainingDays).toBe(1);
      expect(unrecorded.sessionCount).toBe(1);
      expect(unrecorded.totalMinutes).toBeNull();
      expect(unrecorded.repCount).toBeNull();
      expect(unrecorded.exerciseCount).toBe(1);
      expect(unrecorded.setCount).toBe(3);

      const unrecordedText = formatWeeklyWorkoutSummaryText(unrecorded);
      expect(unrecordedText).toContain('ยังไม่ระบุเวลา');
      expect(unrecordedText).toContain('ยังไม่ระบุครั้ง');

      const withZero = buildWeeklyWorkoutSummary([
        {
          id: 'w3',
          date: '2026-12-23',
          status: 'done',
          type: 'cardio',
          durationMin: 0,
          sections: { main: [{ name: 'Plank', sets: 2, reps: 0, repUnit: 'reps' }] },
          nextDayRecoveryScore: 8,
          sorenessLevel: 'none',
          recoveryNote: 'พร้อมฝึกต่อ'
        }
      ], '2026-12-21');
      expect(withZero.totalMinutes).toBe(0);
      expect(withZero.recordedDurationCount).toBe(1);
      expect(withZero.repCount).toBe(0);
      expect(withZero.recoveryEntries).toHaveLength(1);
      expect(formatWeeklyWorkoutSummaryText(withZero)).toContain('0 นาที');
    });

    it('preserves existing CSV columns 0..26 and appends recovery/soreness columns at 27..31', () => {
      const rows = buildWorkoutCsvRows([
        {
          id: 'w-csv',
          date: '2026-12-21',
          title: 'Full Body',
          type: 'full',
          intensity: 'moderate',
          durationMin: 45,
          nextDayRecoveryScore: 8,
          sorenessLevel: 'mild',
          sorenessAreas: ['quads'],
          recoveryNote: 'สบายดี',
          recoveryUnrelated: true,
          recoveryCauseNote: 'เดินไกล'
        }
      ]);
      expect(rows[0].length).toBe(32);
      expect(rows[1].length).toBe(32);
      expect(rows[1].slice(27, 32)).toEqual([
        8,
        'ตึงเล็กน้อย',
        'หน้าขา',
        'สบายดี',
        'เดินไกล'
      ]);
    });
  });

  describe('WP4.5 — Inline Editing in Active Workout & History', () => {
    it('wires inline editing controls safely in workoutActive.js and workout.js', () => {
      expect(workoutActiveSource).toContain('data-wa-inline-toggle');
      expect(workoutActiveSource).toContain('data-wa-inline-apply');
      expect(workoutActiveSource).toMatch(/\blet\s+totalSetsAll\b/);

      expect(workoutSource).toContain('data-inline-edit-toggle');
      expect(workoutSource).toContain('data-inline-edit-save');
      expect(workoutSource).toContain('workoutSubmitLock');
    });
  });

  describe('WP4.6 — Multi-image Gallery Management & Guard Rails', () => {
    it('dedupes images, promotes primary, blocks deleting sole remaining image, and updates primary on delete', () => {
      const u1 = 'https://example.com/squat-1.jpg';
      const u2 = 'https://example.com/squat-2.jpg';

      const first = addExerciseImage('Goblet Squat', u1, { setPrimary: true });
      expect(first.ok).toBe(true);
      expect(first.images).toEqual([u1]);
      expect(getCachedExerciseImage('Goblet Squat')?.url).toBe(u1);

      const blocked = removeExerciseImage('Goblet Squat', u1);
      expect(blocked.ok).toBe(false);
      expect(blocked.reason).toBe('last_image');

      const second = addExerciseImage('Goblet Squat', u2);
      expect(second.ok).toBe(true);
      expect(second.images).toEqual([u1, u2]);

      const dup = addExerciseImage('Goblet Squat', u1);
      expect(dup.images).toEqual([u1, u2]);

      const promoted = setPrimaryExerciseImage('Goblet Squat', u2);
      expect(promoted.ok).toBe(true);
      expect(promoted.primaryUrl).toBe(u2);

      const removed = removeExerciseImage('Goblet Squat', u2);
      expect(removed.ok).toBe(true);
      expect(removed.primaryUrl).toBe(u1);
      expect(removed.images).toEqual([u1]);

      const merged = collectExerciseImageUrls('Goblet Squat', {
        imageUrl: u2,
        images: [u1, u2, 'https://example.com/squat-3.jpg']
      }, { workouts: [], templates: [] });
      expect(merged.images).toContain(u1);
      expect(merged.images).toContain(u2);
      expect(merged.images).toContain('https://example.com/squat-3.jpg');
    });

    it('reads cached fallback image array via getExerciseImages', () => {
      localStorage.setItem('trackme_eximg_v1', JSON.stringify({
        'push up': { name: 'Push-up', images: ['https://example.com/p1.jpg', 'https://example.com/p2.jpg'] }
      }));
      const res = getExerciseImages('Push-up');
      expect(res.primaryUrl).toBe('https://example.com/p1.jpg');
      expect(res.images).toHaveLength(2);
    });
  });

  describe('WP4.7 — Import Simplification & Exercise Library Reuse', () => {
    it('matches saved library exercises case-insensitively across workouts and templates', () => {
      const match = findLibraryExerciseMatch('goblet squat', {
        workouts: [
          {
            date: '2026-12-20',
            sections: {
              main: [{ name: 'Goblet Squat', sets: 4, reps: 10, weightKg: 16, unit: 'kg', imageUrl: 'https://example.com/gs.jpg' }]
            }
          }
        ],
        templates: []
      });
      expect(match).toBeTruthy();
      expect(match.name).toBe('Goblet Squat');
      expect(match.sets).toBe(4);
      expect(match.weightKg).toBe(16);
      expect(match.imageUrl).toBe('https://example.com/gs.jpg');

      expect(workoutSource).toContain('id="w-import-extras"');
      expect(workoutSource).toContain('data-reuse-lib');
    });
  });

  describe('WP4.8 — Smart Metadata Suggestion & Post-done Exercise Feedback Patch', () => {
    it('suggests workout type and muscle group conservatively without guessing on empty input', () => {
      const empty = suggestWorkoutMetadata([]);
      expect(empty.confidence).toBe('low');
      expect(empty.suggestedType).toBe('');

      const lower = suggestWorkoutMetadata(
        [{ name: 'Barbell Squat' }, { name: 'Walking Lunge' }, { name: 'Romanian Deadlift' }]
      );
      expect(lower.suggestedType).toBe('lower');
      expect(lower.confidence).toBe('high');

      const full = suggestWorkoutMetadata(
        [{ name: 'Push-up' }, { name: 'Goblet Squat' }, { name: 'Dumbbell Row' }, { name: 'Glute Bridge' }],
        { dayContext: 'Full Body Day' }
      );
      expect(full.suggestedType).toBe('full');

      const cardio = suggestWorkoutMetadata(
        [{ name: 'Treadmill Run' }, { name: 'HIIT Burpee' }],
        { dayContext: 'Cardio' }
      );
      expect(cardio.suggestedType).toBe('cardio');
    });

    it('patches exerciseFeedback RPE/RIR in-place without duplicating entries', () => {
      const initial = [
        { name: 'Push-up', rpe: 7, rir: 3, completedSets: 3, plannedSets: 3, nextAction: 'hold', nextLabel: 'คงเดิม' }
      ];
      const updated = buildExerciseFeedbackPatch(initial, 'Push-up', { rpe: 6, rir: 4, completedSets: 3, plannedSets: 3 });
      expect(updated).toHaveLength(1);
      expect(updated[0].rpe).toBe(6);
      expect(updated[0].rir).toBe(4);
      expect(updated[0].nextAction).toBe('increase');

      const appended = buildExerciseFeedbackPatch(updated, 'Squat', { rpe: 9, rir: 1, completedSets: 3, plannedSets: 3 });
      expect(appended).toHaveLength(2);
      expect(appended[1].name).toBe('Squat');
      expect(appended[1].nextAction).toBe('maintain');
    });
  });
});
