import { describe, expect, it } from 'vitest';
import { nextAim } from '../../src/core/aim';
import { checkData } from '../../src/core/backup';
import { addDays } from '../../src/core/dates';
import { empty } from '../../src/core/defaults';
import { calendar } from '../../src/core/ics';
import { byDose, overview } from '../../src/core/insight';
import { notices } from '../../src/core/notices';
import { headline, recap, weeksOf } from '../../src/core/recap';
import { forgotten } from '../../src/core/schedule';
import type { Break, Data, Exercise, Protocol, Step, Workout } from '../../src/core/types';

const set = (kg: number, reps: number, x = {}) => ({ kg, reps, done: true, ...x });
const wo = (day: string, kg: Record<string, number>, reps = 5): Workout => ({ id: day, updatedAt: 1, name: 'A', start: `${day}T10:00`, entries: Object.entries(kg).map(([exerciseId, k]) => ({ exerciseId, sets: [set(k, reps), set(k, reps)] })) });
const step = (id: string, from: string, amount: number, schedule: Partial<Step['schedule']> = {}): Step => ({ id, from, amount, schedule: { every: 'days', n: 1, days: [], times: ['08:00'], ...schedule } as Step['schedule'] });
const plan = (id: string, steps: Step[]): Protocol => ({ id, updatedAt: 1, name: id, compoundId: null, route: 'injection', unit: 'mg', color: 0, endDate: null, steps });
const o = (from: string, days = 90) => ({ from, days, names: false, alarmMinutes: [0], stamp: `${from}T10:00:00.000Z` });
const ids = (t: string) => [...t.replace(/\r\n /g, '').matchAll(/UID:(.+)/g)].map((m) => m[1].trim());

describe('a calendar file made again', () => {
  it('updates the entries that are there', () => {
    for (const ps of [[plan('a', [step('s', '2026-10-01', 1)])], [plan('a', [step('s', '2026-10-01', 1, { n: 7 })])], [plan('a', [step('s', '2026-10-01', 1, { every: 'weekdays', days: [1, 4] } as Partial<Step['schedule']>)])]]) {
      const a = ids(calendar(ps, [], o('2026-10-05')).text), b = ids(calendar(ps, [], o('2026-10-13')).text);
      expect(a).toHaveLength(1); expect(b).toEqual(a);
    }
  });
  it('keeps the id of each stretch of a cycle, whichever day the file is made in it', () => {
    const p = plan('a', [step('s', '2026-10-01', 1, { cycle: { on: 14, off: 7 } } as Partial<Step['schedule']>)]), a = ids(calendar([p], [], o('2026-10-05', 60)).text), b = ids(calendar([p], [], o('2026-10-09', 60)).text);
    expect(b.slice(0, 2)).toEqual(a.slice(0, 2)); expect(new Set(b).size).toBe(b.length);
  });
  it('stays a handful of entries with two rhythms at one hour', () => {
    const c = calendar([plan('a', [step('s', '2026-10-01', 1)]), plan('b', [step('s', '2026-10-01', 1, { n: 3 })])], [], o('2026-10-05'));
    expect(c.events).toBe(2); expect(c.reminders).toBe(91 + 30);
  });
});

const T0 = '2026-07-06';
const lifts = (n: number, f: (day: string) => number) => Array.from({ length: n }, (_, i) => addDays(T0, Math.floor(i * 3.5))).map((d) => wo(d, { bench: 100 * f(d), squat: 140 * f(d), deadlift: 160 * f(d) }));
describe('time off beside a dose change', () => {
  const p: Protocol = { ...plan('p', [step('a', T0, 2.5, { n: 7 }), step('b', addDays(T0, 63), 5, { n: 7 })]), compoundId: 'tirzepatide' };
  const ill = (from: number, to: number): Break => ({ id: 'b', updatedAt: 1, from: addDays(T0, from), to: addDays(T0, to), why: 'ill' });
  it('gives the row no figure and names no lift, before and after', () => {
    const d: Data = { ...empty(), protocols: [p], workouts: lifts(26, (x) => (x >= addDays(T0, 63) ? 0.88 : 1)) }, on = addDays(T0, 88);
    const row = (bs: Break[]) => { const x = { ...d, breaks: bs }; return byDose(x, p, overview(x, on)!).at(-1)!; };
    expect(row([]).strength).toBeLessThan(0.92);
    expect(row([ill(63, 69)])).toMatchObject({ strength: null, lifts: [], left: [] });
  });
  it('leaves the lifts out of the summary of the dose just left', () => {
    const d: Data = { ...empty(), protocols: [p], breaks: [ill(48, 55)], workouts: lifts(19, (x) => (x > addDays(T0, 55) ? 0.85 : 1)), body: Array.from({ length: 10 }, (_, i) => ({ id: addDays(T0, i * 7), updatedAt: 1, kg: 100 - i })) };
    const n = notices(d, addDays(T0, 65)).find((x) => x.id.startsWith('chapter-'))!;
    expect(n.body).not.toMatch(/fell/); expect(n.body).toMatch(/no fair comparison/);
  });
});

it('counts the same forgotten doses that it lists, and not the ones still in the list of today', () => {
  const p = plan('p', [step('s', '2026-12-20', 1, { times: ['08:00', '20:00'] })]), dose = { id: 'd', updatedAt: 1, protocolId: 'p', at: '2026-12-23T08:00', slot: '2026-12-23#08:00', amount: 1, unit: 'mg' as const, status: 'taken' as const };
  expect(forgotten([p], [dose], '2026-12-11', '2026-12-25', '22:00').every((x) => x.s.day < '2026-12-25')).toBe(true);
});

describe('the rule for adding weight', () => {
  const ex = (x: Partial<Exercise> = {}): Exercise => ({ id: 'bench', updatedAt: 1, name: 'Bench press', area: 'Chest', kind: 'weight', rule: { lo: 6, hi: 8, stepKg: 2.5 }, ...x });
  const aim = (sets: ReturnType<typeof set>[], e = ex(), bs: Break[] = [], last: { day: string; easy?: boolean } = { day: '2026-12-10' }, on = '2026-12-14') => nextAim(e, sets, last, bs, on, 'kg');
  it('adds the step once every set at the heaviest weight is at the top', () => {
    expect(aim([set(80, 8), set(80, 8), set(80, 8)])).toMatchObject({ up: true, kg: 82.5, reps: 6 });
    expect(aim([set(80, 8), set(80, 8), set(80, 7)])).toMatchObject({ up: false, kg: 80, hit: 2, of: 3 });
    expect(aim([set(20, 8, { warm: true }), set(80, 9), set(80, 8), set(60, 12, { drop: true })])!.up).toBe(true);
  });
  it('is not met by one top single over lighter sets, or by a miss', () => {
    expect(aim([set(90, 8), set(80, 8), set(80, 8)])).toBeNull();
    expect(aim([set(80, 8), set(80, 0, { missed: true })])!.up).toBe(false);
    // a heavy day of fives is not what a rule of six to eight is about
    expect(aim([set(90, 5), set(90, 5)])).toBeNull();
  });
  it('takes help off an assisted lift, down to none', () => {
    const e = ex({ kind: 'assisted' });
    expect(aim([set(20, 8), set(20, 8)], e)!.kg).toBe(17.5);
    expect(aim([set(1, 8), set(1, 8)], e)!.kg).toBe(0);
    expect(aim([set(0, 8), set(0, 8)], e)).toBeNull();
  });
  it('says nothing without a rule, on holds, after an easy day, after weeks away, or in and after time off', () => {
    const s = [set(80, 8), set(80, 8)], off: Break = { id: 'b', updatedAt: 1, from: '2026-12-01', to: '2026-12-08', why: 'ill' };
    expect(aim(s, ex({ rule: undefined }))).toBeNull();
    expect(aim(s, ex({ kind: 'time' }))).toBeNull();
    expect(aim(s, ex(), [], { day: '2026-12-10', easy: true })).toBeNull();
    expect(aim(s, ex(), [], { day: '2026-11-10' })).toBeNull();
    expect(aim(s, ex(), [off])).toBeNull();
  });
  it('adds whole pounds in pounds', () => {
    const a = nextAim(ex({ rule: { lo: 5, hi: 8, stepKg: 5 * 0.45359237 } }), [set(185 * 0.45359237, 8), set(185 * 0.45359237, 8)], { day: '2026-12-10' }, [], '2026-12-14', 'lb')!;
    expect(a.kg / 0.45359237).toBeCloseTo(190, 6);
  });
  it('is checked when a backup comes in', () => {
    const d = empty(), bad = (rule: unknown) => ({ ...d, exercises: [{ ...ex(), id: 'x', rule }] });
    expect(() => checkData(bad({ lo: 6, hi: 8, stepKg: 2.5 }) as Data)).not.toThrow();
    expect(() => checkData(bad({ lo: 9, hi: 8, stepKg: 2.5 }) as Data)).toThrow();
    expect(() => checkData(bad('x') as Data)).toThrow();
  });
});

describe('a look back at the week', () => {
  const mon = '2026-08-31', base = lifts(16, () => 1);
  const of = (more: Workout[], x: Partial<Data> = {}) => { const d: Data = { ...empty(), workouts: [...base, ...more], ...x }; return recap(d, overview(d, '2026-09-08'), mon); };
  it('sorts lifts into best yet, held, a little under and lower', () => {
    const r = of([wo('2026-09-02', { bench: 105, squat: 140, deadlift: 152, row: 50 }), wo('2026-09-04', { press: 40 })]);
    expect(r.bests.map((x) => x.exercise.id)).toEqual(['bench']);
    expect(r.held.map((x) => x.id)).toEqual(['squat']); expect(r.soft.map((x) => x.id)).toEqual(['deadlift']); expect(r.under).toEqual([]);
    expect(headline(r)).toBe('2 workouts, 1 personal best');
    expect(of([wo('2026-09-02', { bench: 85 })]).under[0].exercise.id).toBe('bench');
  });
  it('gives a weight change only with a weigh-in near both ends', () => {
    const kg = (id: string, v: number) => ({ id, updatedAt: 1, kg: v });
    expect(of([], { body: [kg('2026-08-30', 100), kg('2026-09-06', 99)] }).kg).toBeCloseTo(-1, 0);
    expect(of([], { body: [kg('2026-08-01', 100), kg('2026-09-06', 99)] }).kg).toBeNull();
  });
  it('blames nobody for a week off', () => {
    expect(headline(of([], { breaks: [{ id: 'b', updatedAt: 1, from: '2026-08-29', to: '2026-09-07', why: 'trip' }] }))).toBe('Time off');
    const d: Data = { ...empty(), workouts: base };
    expect(notices(d, '2026-09-08').some((n) => n.id.startsWith('week-'))).toBe(false);
  });
  it('comes up in the first three days of the next week, once', () => {
    const d: Data = { ...empty(), workouts: [...base, wo('2026-09-02', { bench: 105 })] }, on = (t: string, x = d) => notices(x, t).find((n) => n.id.startsWith('week-'));
    expect(on('2026-09-07')?.title).toBe('Last week: 1 workout, 1 personal best');
    expect(on('2026-09-09')).toBeTruthy(); expect(on('2026-09-10')).toBeUndefined();
    expect(on('2026-09-07', { ...d, settings: { ...d.settings, dismissed: { [`week-${mon}`]: '2026-09-07' } } })).toBeUndefined();
  });
  it('knows which full weeks there are', () => {
    expect(weeksOf({ ...empty(), workouts: base }, '2026-09-08')).toEqual({ first: T0, last: mon });
    expect(weeksOf({ ...empty(), workouts: [wo('2026-09-07', { bench: 1 })] }, '2026-09-08')).toBeNull();
  });
});

describe('a step up in weight', () => {
  it('is not called a fall for the reps it costs, and a real fall still is', async () => {
    const { reading, sessionMap } = await import('../../src/core/strength');
    const read = (kg: number, reps: number) => { const ws = [wo('2026-12-01', { bench: 80 }, 8), wo('2026-12-04', { bench: kg }, reps)], ex = empty().exercises, all = sessionMap(ex, ws, []).get('bench')!; return reading(all[1], all, null).word; };
    expect(read(82.5, 5)).toBe('apart'); expect(read(82.5, 8)).toBe('up'); expect(read(75, 6)).toBe('under'); expect(read(80, 6)).toBe('under');
  });
  it('shows as the heaviest yet in the week it happened', () => {
    const d: Data = { ...empty(), workouts: [...Array.from({ length: 6 }, (_, i) => wo(addDays('2026-08-10', i * 3), { bench: 80 }, 12)), wo('2026-09-02', { bench: 82.5 }, 8)] }, r = recap(d, overview(d, '2026-09-08'), '2026-08-31');
    expect([...r.bests.map((x) => x.exercise.id), ...r.heavy.map((x) => x.id)]).toEqual(['bench']); expect(r.soft).toEqual([]); expect(r.under).toEqual([]);
  });
});
