import { describe, expect, it } from 'vitest';
import { empty } from '../../src/core/defaults';
import { EXERCISES, isBig } from '../../src/core/exercises';
import { openPack, readText, type Here } from '../../src/core/otherapps';
import { partFromName, partFromTag, partOf, unfiled } from '../../src/core/parts';
import type { Exercise } from '../../src/core/types';
import { strays, weekSets } from '../../src/core/volume';

const ex = (name: string, x: Partial<Exercise> = {}): Exercise => ({ id: `x-${name}`, updatedAt: 1, name, area: 'Other', kind: 'weight', ...x });
describe('the part of the body in a name', () => {
  const says: Record<string, string[]> = {
    Legs: ['Barbell Back Squat', 'KB Goblet Squat', 'Seated Leg Curl', 'Single-Leg RDL', 'Stiff-legged deadlift', 'Standing Calf Raises', 'Walking Lunges', 'Glute Kickback', 'Overhead squat', 'Nordic curl', 'Good Mornings'],
    'Full body': ['KB Swings', 'Kettlebell Clean & Press', 'Double KB Clean and Jerk', 'Kettlebell snatch', 'Turkish Get-Up', 'Conventional Deadlift', 'Squat Clean', 'Thruster', 'Farmers walk', 'Squat to Press'],
    Back: ['Bent Over Row', 'Chest Supported Row', 'Incline DB Row', 'Gorilla Rows', 'Wide Grip Lat Pulldown', 'Weighted Pull-ups', 'Neutral grip pullup', 'Straight arm pulldown', 'Seated Cable Row (Echo)'],
    Chest: ['Incline Bench', 'Decline Press', 'Cable Fly', 'Low to High Cable Fly', 'Floor Press', 'Ring dips', 'Push-ups', 'Pec Deck'],
    Shoulders: ['Shoulder Press', 'Seated Military Press', 'Incline Lateral Raises', 'Reverse Fly', 'Band pull apart', 'Upright Row', 'Pike push-up', 'Arnold Press'],
    Arms: ['Zottman Curl', 'Overhead Tricep Extension', 'Incline Curls', 'Rope Pushdown', 'Skull Crushers', 'Close Grip Bench Press', 'Tricep Kickback'],
    Core: ['Hanging Knee Raise', 'Russian Twist', 'Ab Rollout', 'Cable Woodchopper', 'Toes to bar', 'Sit-ups'],
  };
  for (const [part, names] of Object.entries(says)) it(part, () => expect(names.map((n) => [n, partFromName(n)])).toEqual(names.map((n) => [n, part])));
  it('is not guessed where the name could mean two, or none', () => {
    for (const n of ['Kettlebell Press', 'Press', 'Pullover', 'Shrugs', 'Halo', 'Kickback', 'Curl to press', 'Squat to row', 'Rowing machine', 'Finisher A', 'Lunge + curl']) expect([n, partFromName(n)]).toEqual([n, null]);
  });
  it('never argues with the lifts that come with the app', () => {
    // a triceps or a leg move filed elsewhere here would say the two lists disagree
    const off = EXERCISES.filter((e) => { const p = partFromName(e.name); return p && p !== e.area; }).map((e) => e.name);
    expect(off).toEqual([]);
  });
  it('gives way to what a person chose, Other included', () => {
    expect([partOf(ex('KB Swings')), partOf(ex('KB Swings', { area: 'Back', filed: true })), partOf(ex('KB Swings', { area: 'Other', filed: true }))]).toEqual(['Full body', 'Back', 'Other']);
    expect([unfiled(ex('Halo')), unfiled(ex('Halo', { filed: true })), unfiled(ex('Row'))]).toEqual([true, false, false]);
  });
  it('reads the muscle groups of Agon', () => expect(['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Legs', 'Glutes', 'Core', 'Calves', 'Full Body', 'Neck'].map(partFromTag)).toEqual(['Chest', 'Back', 'Shoulders', 'Arms', 'Arms', 'Legs', 'Legs', 'Core', 'Legs', 'Full body', null]));
  it('knows a big lift under the name another app gives it', () => expect([isBig(ex('Barbell Back Squat')), isBig(ex('KB Halo'))]).toEqual([true, false]));
});
describe('an imported log', () => {
  const s = (reps: number, lb: number) => ({ reps, rawLoad: lb, trueLbs: lb });
  const lift = (name: string) => ({ name, tool: 'Kettlebell', mult: 1, isBW: false, sets: [s(8, 53), s(8, 53)] });
  const file = JSON.stringify({ format: 'agon-backup', version: 1, tables: { sessions: [{ date: '2026-12-22', bw: 200, exercises: [lift('KB Swings Heavy'), lift('Halo'), lift('Mystery')] }], daily_metrics: [], protocols: [], inventory_items: [], dose_events: [], exercises: [{ name: 'Halo', muscles: ['Shoulders', 'Core'] }, { name: 'Mystery', muscles: [] }] } });
  const here = (exercises: Exercise[]): Here => ({ exercises, protocols: [], doses: [], vials: [], today: '2026-12-26', stampMs: 5 });
  const res = openPack(readText(file), here(empty().exercises), 'lb').res!;
  it('takes the first muscle from Agon, reads the rest from the name, and leaves what is unclear', () => expect(res.newExercises.map((e) => [e.name, partOf(e)])).toEqual([['KB Swings Heavy', 'Full body'], ['Halo', 'Shoulders'], ['Mystery', 'Other']]));
  it('repairs a log from before, without a new import, and files more with one', () => {
    const old = res.newExercises.map((e) => ({ ...e, area: 'Other' })), d = { ...empty(), workouts: res.workouts, exercises: [...empty().exercises, ...old] };
    expect(weekSets(d, '2026-12-26')!.rows.map((r) => [r.area, r.now])).toEqual([['Full body', 2], ['Other', 4]]);
    expect(strays(d, '2026-12-26').map((x) => [x.e.name, x.sets])).toEqual([['Halo', 2], ['Mystery', 2]]);
    const again = openPack(readText(file), here(d.exercises), 'lb').res!;
    expect(again.newExercises).toEqual([]);
    expect(again.filed.map((e) => [e.name, e.area])).toEqual([['Halo', 'Shoulders']]);
    const chosen = d.exercises.map((e) => (e.name === 'Halo' ? { ...e, filed: true } : e));
    expect(openPack(readText(file), here(chosen), 'lb').res!.filed).toEqual([]);
  });
});
