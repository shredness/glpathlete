import { describe, expect, it } from 'vitest';
import { empty } from '../../src/core/defaults';
import { EXERCISES, isBig } from '../../src/core/exercises';
import { openPack, readText, type Here } from '../../src/core/otherapps';
import { helpsFromTags, helpsOf, partFromName, partFromTag, partOf, unfiled } from '../../src/core/parts';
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
    Biceps: ['Zottman Curl', 'Incline Curls', 'Preacher Curl'],
    Triceps: ['Overhead Tricep Extension', 'Rope Pushdown', 'Skull Crushers', 'Close Grip Bench Press', 'Tricep Kickback'],
    Forearms: ['Wrist Curl', 'Forearm Roller'],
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
  it('reads the muscle groups of Agon', () => expect(['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Legs', 'Glutes', 'Core', 'Calves', 'Full Body', 'Neck'].map(partFromTag)).toEqual(['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Legs', 'Legs', 'Core', 'Legs', 'Full body', null]));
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
    expect(weekSets(d, '2026-12-26')!.rows.filter((r) => r.now).map((r) => [r.area, r.now])).toEqual([['Full body', 2], ['Other', 4]]);
    expect(strays(d, '2026-12-26').map((x) => [x.e.name, x.sets])).toEqual([['Halo', 2], ['Mystery', 2]]);
    const again = openPack(readText(file), here(d.exercises), 'lb').res!;
    expect(again.newExercises).toEqual([]);
    expect(again.filed.map((e) => [e.name, e.area])).toEqual([['Halo', 'Shoulders']]);
    const chosen = d.exercises.map((e) => (e.name === 'Halo' ? { ...e, filed: true } : e));
    expect(openPack(readText(file), here(chosen), 'lb').res!.filed).toEqual([]);
  });
});
describe('what a lift also works', () => {
  const of = (name: string, area = 'Other') => helpsOf(ex(name, { area }));
  it('is known for the lifts nobody argues about, and empty for the rest', () => {
    expect([of('Incline DB Bench'), of('Ring Dips'), of('Seated Cable Row'), of('Wide Grip Lat Pulldown'), of('Military Press'), of('Single-Leg RDL'), of('KB Swings'), of('Kettlebell Clean & Press'), of('Close Grip Bench Press')])
      .toEqual([['Triceps', 'Shoulders'], ['Triceps', 'Shoulders'], ['Biceps'], ['Biceps'], ['Triceps'], ['Back'], ['Legs', 'Back'], ['Legs', 'Back', 'Shoulders', 'Triceps'], ['Chest', 'Shoulders']]);
    expect([of('Cable Fly'), of('Straight arm pulldown'), of('Lateral Raise'), of('Leg Press'), of('Incline Curls'), of('Halo')]).toEqual([[], [], [], [], [], []]);
    expect(of('Kettlebell Press', 'Shoulders')).toEqual(['Triceps']);
  });
  it('gives way to a choice, none included, and never holds the main part', () => {
    expect(helpsOf(ex('Bench Press', { helps: [] }))).toEqual([]);
    expect(helpsOf(ex('Bench Press', { helps: ['Chest', 'Triceps'] }))).toEqual(['Triceps']);
  });
  it('reads the tags of another app, and takes one alone as saying nothing', () => {
    expect([helpsFromTags(['Chest', 'Triceps', 'Shoulders']), helpsFromTags(['Legs', 'Glutes', 'Calves']), helpsFromTags(['Full Body', 'Legs']), helpsFromTags(['Chest']), helpsFromTags([''])]).toEqual([['Chest', 'Triceps', 'Shoulders'], ['Legs'], ['Legs'], null, null]);
  });
  it('splits a lift filed under Arms by its name, and asks where the name does not say', () => {
    const old = [ex('Rope Pushdown', { area: 'Arms' }), ex('Incline Curls', { area: 'Arms', filed: true }), ex('Arm blaster', { area: 'Arms', filed: true })];
    expect(old.map((e) => [partOf(e), unfiled(e)])).toEqual([['Triceps', false], ['Biceps', false], ['Other', true]]);
  });
  const work = { kg: 80, reps: 5, done: true }, at = (exerciseId: string, n: number) => ({ exerciseId, sets: Array.from({ length: n }, () => work) });
  it('adds half a set for each helper and leaves the direct sets as they were', () => {
    const d = { ...empty(), workouts: [{ id: 'w', updatedAt: 1, name: 'A', start: '2026-12-22T09:00', entries: [at('bench', 3), at('pushdown', 2), at('row', 4)] }] };
    expect(weekSets(d, '2026-12-23')!.rows.map((r) => [r.area, r.now, r.all])).toEqual([['Chest', 3, 3], ['Back', 4, 4], ['Shoulders', 0, 1.5], ['Biceps', 0, 2], ['Triceps', 2, 3.5]]);
  });
  const set = { reps: 8, rawLoad: 53, trueLbs: 53 }, lift = (name: string) => ({ name, tool: 'Kettlebell', mult: 1, isBW: false, sets: [set] });
  const file = (bench: string[]) => readText(JSON.stringify({ format: 'agon-backup', version: 1, tables: { sessions: [{ date: '2026-12-22', bw: 200, exercises: [lift('Bench press'), lift('Halo'), lift('Seated Cable Row')] }], daily_metrics: [], protocols: [], inventory_items: [], dose_events: [], exercises: [{ name: 'Bench press', muscles: bench }, { name: 'Halo', muscles: ['Shoulders', 'Core'] }, { name: 'Seated Cable Row', muscles: ['Back'] }] } }));
  const bring = (exercises: Exercise[], bench: string[]) => openPack(file(bench), { exercises, protocols: [], doses: [], vials: [], today: '2026-12-26', stampMs: 5 }, 'lb').res!;
  it('comes in from Agon once, and an import again changes nothing', () => {
    const first = bring(empty().exercises, ['Chest', 'Triceps']);
    expect(first.newExercises.map((e) => [e.name, helpsOf(e)])).toEqual([['Halo', ['Core']]]);
    expect(first.filed.map((e) => [e.id, helpsOf(e)])).toEqual([['bench', ['Triceps']]]);
    const now = empty().exercises.map((e) => first.filed.find((x) => x.id === e.id) ?? e).concat(first.newExercises);
    expect(bring(now, ['Chest', 'Triceps']).filed).toEqual([]);
    // the same helpers the name gives, in another order, are nothing new
    expect(bring(empty().exercises, ['Chest', 'Shoulders', 'Triceps']).filed).toEqual([]);
  });
  it('never overrules a person', () => {
    const mine = empty().exercises.map((e) => (e.id === 'bench' ? { ...e, helps: [], helpsSet: true } : e));
    expect(bring(mine, ['Chest', 'Triceps']).filed).toEqual([]);
  });
});
