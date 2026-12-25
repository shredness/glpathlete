import { describe, expect, it } from 'vitest';
import { addDays } from '../../src/core/dates';
import { empty } from '../../src/core/defaults';
import { byDose, doseCheck, gapSeries, mainProtocol, overview, shotWeek, thenAndNow } from '../../src/core/insight';
import { loadBar } from '../../src/core/plates';
import { notices } from '../../src/core/notices';
import { rate, trend, trendOn } from '../../src/core/body';
import { sampleData } from '../../src/core/sample';
import { e1rm, records, reportLift, sessionMap, sessionsOf, strengthIndex, verdictOf } from '../../src/core/strength';
import type { BodyDay, Data, Exercise, Workout, WorkSet } from '../../src/core/types';

const ex = (id: string) => empty().exercises.find((e) => e.id === id) as Exercise;
const W = (day: string, id: string, sets: [number, number, number?][], x: Partial<Workout> = {}): Workout => ({ id: `${day}-${id}`, updatedAt: 1, name: 'w', start: `${day}T10:00`, end: `${day}T11:00`, entries: [{ exerciseId: id, sets: sets.map(([kg, reps, rir]): WorkSet => ({ kg, reps, rir, done: true })) }], ...x });
const B = (id: string, kg: number): BodyDay => ({ id, kg, updatedAt: 1 });
const S = '2026-03-01';
const run = (id: string, w: Workout[], body: BodyDay[], asOf: string) => { const e = [ex(id)]; return strengthIndex(e, sessionMap(e, w, body), S, asOf).lifts[0]; };

describe('one-rep estimate', () => {
  it('is the weight itself for a single, and long sets count as fifteen', () => { expect(e1rm(100, 1)).toBe(100); expect(e1rm(100, 20)).toBe(e1rm(100, 15)); expect(e1rm(0, 5)).toBeNull(); });
  it('counts reps left in the tank', () => { expect(e1rm(100, 5, 3)).toBe(e1rm(100, 8)); });
});

describe('strength verdict', () => {
  const base = [W('2026-02-26', 'squat', [[100, 5]]), W('2026-03-05', 'squat', [[100, 5]])];
  it('holds when the same set is repeated', () => { expect(run('squat', [...base, W('2026-04-10', 'squat', [[100, 5]]), W('2026-04-14', 'squat', [[100, 5]])], [], '2026-04-15')).toMatchObject({ verdict: 'holding', ratio: 1 }); });
  it('does not read a lighter, easier block as lost strength when effort is logged', () => {
    const r = run('squat', [...base, W('2026-04-10', 'squat', [[90, 5, 4]]), W('2026-04-14', 'squat', [[90, 5, 4]])], [], '2026-04-15');
    expect(r.verdict).toBe('holding');
  });
  it('leaves easy sessions out', () => {
    const r = run('squat', [...base, W('2026-04-10', 'squat', [[60, 5]], { easy: true })], [], '2026-04-15');
    expect(r).toMatchObject({ verdict: 'unclear', ratio: null }); expect(r.why).toContain('easy');
  });
  it('needs two sessions before it says a lift is down', () => {
    expect(run('squat', [...base, W('2026-04-10', 'squat', [[85, 5]])], [], '2026-04-15').verdict).toBe('unclear');
    expect(run('squat', [...base, W('2026-04-10', 'squat', [[85, 5]]), W('2026-04-13', 'squat', [[85, 5]])], [], '2026-04-15').verdict).toBe('below');
  });
  it('says nothing about a lift not trained lately', () => { expect(run('squat', base, [], '2026-06-01').verdict).toBe('unclear'); });
  it('ignores warm-ups and sets not ticked', () => {
    const w = W('2026-04-10', 'squat', [[100, 5]]); w.entries[0].sets.push({ kg: 200, reps: 5, done: false }, { kg: 200, reps: 5, warm: true, done: true });
    expect(run('squat', [...base, w], [], '2026-04-15').ratio).toBe(1);
  });
  it('credits the body you lift: more pull-ups at a lower weight is not all new strength', () => {
    const w = [W('2026-02-26', 'pull-up', [[0, 5]]), W('2026-03-05', 'pull-up', [[0, 5]]), W('2026-05-10', 'pull-up', [[0, 8]]), W('2026-05-12', 'pull-up', [[0, 8]])];
    const r = run('pull-up', w, [B('2026-03-01', 100), B('2026-05-11', 90)], '2026-05-15');
    expect(r.ratio!).toBeCloseTo((90 * (1 + 8 / 30)) / (100 * (1 + 5 / 30)), 4);
    expect(r.verdict).toBe('holding');
    expect(r.perKg!).toBeCloseTo(r.ratio! / 0.9, 4);
  });
  it('has a three percent band', () => { expect(verdictOf(1.03)).toBe('holding'); expect(verdictOf(1.034)).toBe('holding'); expect(verdictOf(1.036)).toBe('up'); expect(verdictOf(0.96)).toBe('below'); });
});

describe('records', () => {
  it('does not call a new lift all records', () => {
    const w = ['2026-03-01', '2026-03-03'].map((d, i) => W(d, 'bench', [[60 + i * 5, 5]])); const e = [ex('bench')];
    expect(records(w[1], e, sessionMap(e, w, []))).toEqual([]);
  });
  it('finds a best, and a best for your size', () => {
    const w = ['2026-03-01', '2026-03-03', '2026-03-05', '2026-03-20'].map((d) => W(d, 'bench', [[60, 5]])); const e = [ex('bench')];
    const body = [B('2026-03-03', 100), B('2026-03-20', 95)];
    // the very same set again is not a best, or everyone losing weight would hear it every session
    expect(records(w[3], e, sessionMap(e, w, body))).toEqual([]);
    w[2].entries[0].sets[0].kg = 55; w[3].entries[0].sets[0].kg = 59;
    expect(records(w[3], e, sessionMap(e, w, body))[0].kind).toBe('pound for pound');
    w[3].entries[0].sets[0].kg = 70;
    expect(records(w[3], e, sessionMap(e, w, body))[0].kind).toBe('strongest');
  });
});

describe('bodyweight', () => {
  it('needs two weeks before it states a rate', () => {
    expect(rate([{ day: '2026-01-01', kg: 100 }, { day: '2026-01-03', kg: 99 }, { day: '2026-01-05', kg: 98 }, { day: '2026-01-07', kg: 97 }], '2026-01-07')).toBeNull();
    const pts = [0, 5, 10, 15, 20].map((n) => ({ day: addDays('2026-01-01', n), kg: 100 - n / 7 }));
    expect(rate(pts, '2026-01-21')!.kgPerWeek).toBeCloseTo(-1, 6);
  });
  it('is not thrown by one heavy morning', () => {
    const pts = Array.from({ length: 20 }, (_, n) => ({ day: addDays('2026-01-01', n), kg: n === 10 ? 104 : 100 }));
    expect(trendOn(trend(pts), '2026-01-11')!).toBeLessThan(100.7);
  });
});

describe('the sample lifter, end to end', () => {
  const T = '2026-12-25';
  const d: Data = sampleData(T);
  const o = overview(d, T)!;
  it('is the same every time', () => { expect(JSON.stringify(sampleData(T))).toBe(JSON.stringify(d)); });
  it('is lighter with strength held, and one lift that is not', () => {
    expect(o.weightRatio!).toBeLessThan(0.94); expect(o.strength.ratio!).toBeGreaterThan(0.97); expect(o.strength.ratio!).toBeLessThan(1.08);
    expect(o.strength.lifts.find((l) => l.exercise.id === 'bench')!.verdict).toBe('below');
  });
  it('has a row for each dose', () => {
    const rows = byDose(d, mainProtocol(d)!, o);
    expect(rows.map((r) => r.step.amount)).toEqual([2.5, 5, 7.5]);
    expect(rows.every((r) => r.kg !== null && r.kg < 0)).toBe(true);
  });
  it('finds the flat day after the shot', () => {
    const s = shotWeek(d, mainProtocol(d)!, o.map, T)!;
    expect(s.ready).toBe(true); expect(s.worst!.day).toBe(2);
  });
  it('charts both lines from 100%', () => { const g = gapSeries(d, o); expect(g.weight[0].v).toBe(1); expect(g.strength[0].v).toBe(1); expect(g.strength.length).toBeGreaterThan(10); });
});

describe('notices', () => {
  const T = '2026-12-25';
  it('says nothing about an empty log', () => { expect(notices(empty(), T)).toEqual([]); });
  it('puts severe stomach pain first and will not let it be dismissed', () => {
    const d = sampleData(T); d.body.push({ id: T, updatedAt: 9, effects: { belly: 3 } });
    const n = notices(d, T)[0]; expect(n.tone).toBe('urgent'); d.settings.dismissed[n.id] = T; expect(notices(d, T)[0].tone).toBe('urgent');
  });
  it('does not call ordinary nausea urgent', () => { const d = empty(); d.body.push({ id: T, updatedAt: 1, effects: { nausea: 2, vomiting: 1 } }); expect(notices(d, T)).toEqual([]); });
  it('nudges for a backup on real data only', () => {
    const d = sampleData(T); expect(notices(d, T).some((n) => n.id.startsWith('backup'))).toBe(false);
    d.settings.sample = false; expect(notices(d, T).some((n) => n.id.startsWith('backup'))).toBe(true);
  });
  it('flags lifts sliding before the 28-day best shows it', () => {
    const d = empty(); d.settings.startDay = '2026-09-01';
    for (const id of ['squat', 'bench', 'row']) for (let n = 0; n < 16; n++) { const day = addDays('2026-09-01', n * 7); d.workouts.push(W(day, id, [[n >= 14 ? 88 : 100, 5]])); }
    const n = notices(d, '2026-12-16'); expect(n.find((x) => x.id.startsWith('slip'))).toBeTruthy();
  });
});

it('will not compare days when each lift always falls on the same day after a shot', () => {
  const T = '2026-12-20'; const d = sampleData(T); const p = mainProtocol(d)!;
  const start = addDays(T, -140);
  d.workouts = [];
  for (let n = 0; n < 140; n += 7) { d.workouts.push(W(addDays(start, n + 2), 'squat', [[90, 5]]), W(addDays(start, n + 4), 'bench', [[60, 5]])); }
  const s = shotWeek(d, p, overview(d, T)!.map, T)!;
  expect(s).toMatchObject({ ready: false, fixed: true });
});

describe('reps left in the tank that were only sometimes logged', () => {
  const lift: Exercise = { id: 'x', name: 'X', area: 'Chest', kind: 'weight', updatedAt: 0 };
  const wk = (day: string, rir?: number): Workout => ({ id: day, updatedAt: 0, name: 'w', start: `${day}T10:00`, entries: [{ exerciseId: 'x', sets: [{ kg: 100, reps: 5, done: true, rir }] }] });
  it('never reads a blank box as a loss', () => {
    const ws = [wk('2026-01-01', 3), wk('2026-01-04', 3), wk('2026-03-01'), wk('2026-03-05')];
    const r = reportLift(lift, sessionsOf(lift, ws, []), '2026-01-01', '2026-03-06');
    expect(r.ratio).toBeCloseTo(1, 5);
    expect(r.verdict).toBe('holding');
  });
  it('still counts them when they are always there', () => {
    const ws = [wk('2026-01-01', 0), wk('2026-01-04', 0), wk('2026-03-01', 3), wk('2026-03-05', 3)];
    expect(reportLift(lift, sessionsOf(lift, ws, []), '2026-01-01', '2026-03-06').verdict).toBe('up');
  });
});

describe('a headline that owns up', () => {
  const T = '2026-06-30', S = '2026-03-02', names = ['squat', 'bench', 'row', 'press', 'deadlift'];
  const make = (now: number[], pre = [-9, -4]) => {
    const e = names.map((n) => ex(n));
    const w = [...pre.map((n) => addDays(S, n)), '2026-06-15', '2026-06-22'].flatMap((day, i) => names.map((n, k) => ({ ...W(day, n, [[i < pre.length ? 100 : 100 * now[k], 5]]), id: `${day}${n}` })));
    return strengthIndex(e, sessionMap(e, w, []), S, T);
  };
  it('names the lifts that fell when the middle one held', () => {
    const s = make([1, 0.85, 0.9, 1, 1.02]);
    expect(s.ratio).toBeCloseTo(1, 2); expect(s.split).toBe(true); expect(s.down.map((l) => l.exercise.id)).toEqual(['bench', 'row']);
  });
  it('says so when one main lift falls well under, and leaves a small dip out of the headline', () => {
    expect(make([1, 0.85, 1, 1, 1.02]).split).toBe(true);
    expect(make([1, 0.95, 1, 1, 1.02]).split).toBe(false);
  });
  it('reaches back for a lift trained too seldom for the window', () => { expect(make([1, 1, 1, 1, 1], [-45, -30]).since).toBeNull(); });
});

describe('sample lifter', () => {
  const T = '2026-12-20', d = sampleData(T), o = overview(d, T)!;
  it('finds sets matched at a lighter bodyweight, and they really happened', () => {
    const xs = thenAndNow(d, o); expect(xs.length).toBeGreaterThan(2);
    for (const x of xs) { expect(x.now.kg).toBeGreaterThanOrEqual(x.then.kg - 0.01); expect(x.now.reps).toBeGreaterThanOrEqual(x.then.reps); expect(x.nowKg).toBeLessThan(x.thenKg); }
    expect(xs.some((x) => x.exercise.id === 'bench')).toBe(false);
  });
  it('checks each lift while a dose is new, and stops once it is not', () => {
    const p = mainProtocol(d)!, from = p.steps.at(-1)!.from, on = (n: number) => { const day = addDays(from, n); return doseCheck({ ...d, workouts: d.workouts.filter((w) => w.start.slice(0, 10) <= day) }, p, overview({ ...d, workouts: d.workouts.filter((w) => w.start.slice(0, 10) <= day) }, day)!); };
    expect(on(6)).toMatchObject({ day: 7, full: false }); expect(on(15)).toMatchObject({ full: true }); expect(on(40)).toBeNull();
  });
});

it('a heavier set than any before is a best, even when reps left were only logged earlier', () => {
  const e = [ex('bench')], w = [80, 82, 84].map((kg, i) => ({ ...W(`2026-03-0${i + 1}`, 'bench', [[kg, 5]]) }));
  for (const x of w) x.entries[0].sets[0].rir = 3;
  const now = W('2026-03-08', 'bench', [[90, 5]]);
  expect(records(now, e, sessionMap(e, [...w, now], []))[0]?.kind).toMatch(/strongest|most for reps/);
});

describe('plates', () => {
  it('loads each side, heaviest first', () => { expect(loadBar(172.5, 45, 'lb')).toMatchObject({ side: [45, 10, 5, 2.5, 1.25], exact: true }); expect(loadBar(100, 20, 'kg')!.side).toEqual([25, 15]); });
  it('says what is closest when the plates cannot make it', () => { expect(loadBar(101, 45, 'lb')).toMatchObject({ total: 100, exact: false }); });
  it('knows an empty bar, and one that is already too heavy', () => { expect(loadBar(45, 45, 'lb')!.side).toEqual([]); expect(loadBar(30, 45, 'lb')).toBeNull(); });
});
it('a hold stays out of the strength line', () => { const e = [{ ...ex('plank'), kind: 'time' as const }]; expect(sessionMap(e, [W('2026-03-01', 'plank', [[0, 60]])], []).size).toBe(0); });
