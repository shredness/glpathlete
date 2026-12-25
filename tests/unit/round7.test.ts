import { describe, expect, it } from 'vitest';
import { merge } from '../../src/core/backup';
import { findCompounds, compound, partsOf } from '../../src/core/compounds';
import { empty } from '../../src/core/defaults';
import { addDays } from '../../src/core/dates';
import { importDoses } from '../../src/core/doselog';
import { byDose, overview, successor } from '../../src/core/insight';
import { checkSize } from '../../src/core/mix';
import { notices } from '../../src/core/notices';
import type { BodyDay, Data, Dose, Protocol, Workout } from '../../src/core/types';

const t0 = '2026-08-03', at = (n: number) => addDays(t0, n);
const lift = (id: string, n: number, kg: number, reps = 5): Workout => ({ id: `${id}${n}`, updatedAt: 0, name: 'A', start: `${at(n)}T10:00`, entries: [{ exerciseId: id, sets: [{ kg, reps, done: true }] }] });
const every7 = { every: 'days' as const, n: 7, days: [], times: ['08:00'] };
const plan = (id: string, compoundId: string, steps: [number, number][], more: Partial<Protocol> = {}): Protocol => ({ id, updatedAt: 0, name: compoundId, compoundId, route: 'injection', unit: 'mg', color: 0, endDate: null, steps: steps.map(([n, amount], i) => ({ id: `${id}${i}`, from: at(n), amount, schedule: every7 })), ...more });
const shots = (p: string, days: number[], amount: number): Dose[] => days.map((n) => ({ id: `${p}${n}`, updatedAt: 0, protocolId: p, at: `${at(n)}T08:00`, slot: `${at(n)}#08:00`, status: 'taken', amount, unit: 'mg' }));
const data = (x: Partial<Data>): Data => { const d = empty(); return { ...d, ...x, settings: { ...d.settings, startDay: t0 } }; };
const days = (a: number, b: number, by: number) => Array.from({ length: Math.floor((b - a) / by) + 1 }, (_, i) => a + i * by);

describe('where a lift started', () => {
  it('counts both halves of a split begun with the first dose', () => {
    const o = overview(data({ workouts: [...days(0, 84, 7).map((n) => lift('squat', n, 140)), ...days(3, 84, 7).map((n) => lift('deadlift', n, n < 50 ? 180 : 150))] }), at(84))!;
    expect(o.strength.lifts.map((l) => l.since)).toEqual([null, null]);
    expect(o.strength.counted).toBe(2); expect(o.strength.down.map((l) => l.exercise.id)).toEqual(['deadlift']);
  });
  it('still calls a lift first done a month in a later one', () => {
    const o = overview(data({ workouts: [...days(0, 84, 7).map((n) => lift('squat', n, 140)), ...days(30, 84, 7).map((n) => lift('deadlift', n, 180))] }), at(84))!;
    expect(o.strength.lifts.find((l) => l.exercise.id === 'deadlift')!.since).toBe(at(30));
  });
});

describe('one main lift on its way down', () => {
  const run = (kgs: number[]) => notices(data({ workouts: kgs.map((kg, i) => lift('squat', i * 7, kg)) }), at((kgs.length - 1) * 7)).filter((n) => n.id.startsWith('slide-'));
  it('is said after three sessions, each under the one before', () => {
    expect(run([175, 175, 175, 175, 170, 165, 160])[0]).toMatchObject({ lead: true, title: 'Back squat has come down three sessions running' });
  });
  it('is not said for ups and downs, or a single step', () => {
    expect(run([175, 175, 175, 175, 170, 172.5, 165])).toEqual([]);
    expect(run([175, 175, 175, 175, 175, 175, 160])).toEqual([]);
  });
});

describe('weeks off in the middle', () => {
  const p = plan('p', 'tirzepatide', [[0, 5], [70, 5]], { pauses: [{ from: at(22), to: at(69) }] });
  const d = data({ protocols: [p], doses: [...shots('p', days(0, 21, 7), 5), ...shots('p', days(70, 98, 7), 5)], workouts: days(0, 98, 3).map((n) => lift('squat', n, 140)) });
  it('are a stretch of their own, and the dose starts again after them', () => {
    expect(byDose(d, p, overview(d, at(98))!).map((r) => [r.from, r.to, !!r.off])).toEqual([[at(0), at(21), false], [at(22), at(69), true], [at(70), at(98), false]]);
  });
  it('end where another drug of the kind takes over', () => {
    const a = plan('a', 'semaglutide', [[0, 1]], { endDate: at(28) }), b = plan('b', 'tirzepatide', [[35, 2.5]]);
    const two = data({ protocols: [a, b], doses: [...shots('a', days(0, 28, 7), 1), ...shots('b', days(35, 98, 7), 2.5)] });
    expect(successor(two, a)).toMatchObject({ p: { id: 'b' }, from: at(35) });
    expect(byDose(two, a, overview(two, at(98))!).at(-1)).toMatchObject({ off: true, to: at(34) });
  });
});

it('never names a bodyweight lift as fallen while the reps stay and the body gets lighter', () => {
  const p = plan('p', 'tirzepatide', [[0, 2.5], [28, 5]]);
  const d = data({ protocols: [p], doses: [...shots('p', days(0, 21, 7), 2.5), ...shots('p', days(28, 112, 7), 5)], workouts: days(0, 112, 3).flatMap((n) => [lift('dip', n, 0, 8), lift('push-up', n, 0, 8)]), body: days(0, 112, 1).map((n): BodyDay => ({ id: at(n), updatedAt: 0, kg: 110 * (1 - n * 0.0012) })) });
  const row = byDose(d, p, overview(d, at(112))!).at(-1)!;
  expect(row.lifts.length).toBe(2); expect(row.lifts.every((l) => l.ratio >= 1)).toBe(true); expect(row.strength).toBeGreaterThanOrEqual(1);
});

it('joins one day logged on two phones side effect by side effect, whichever is merged first', () => {
  const day = (updatedAt: number, x: Partial<BodyDay>): Data => ({ ...empty(), body: [{ id: t0, updatedAt, ...x }] });
  const am = day(100, { effects: { nausea: 3 }, cleared: ['kg'] }), pm = day(200, { effects: { headache: 1 }, cleared: ['note'] });
  for (const d of [merge(am, pm, 300).data, merge(pm, am, 300).data]) expect(d.body[0]).toMatchObject({ effects: { nausea: 3, headache: 1 }, cleared: ['kg', 'note'] });
  const taken = day(300, { effects: { nausea: 0 } });
  expect(merge(taken, am, 400).data.body[0].effects).toEqual({ nausea: 0 });
  // what one phone cleared is not brought back by an old backup, even after a merge in between
  expect(merge(merge(am, pm, 300).data, day(50, { kg: 19 }), 400).data.body[0].kg).toBeUndefined();
});

it('does not turn a small morning and a larger evening amount into one amount twice a day', () => {
  const rows = ['Date,Time,Name,Dose', ...days(0, 13, 1).flatMap((n) => [`${at(n)},08:00,BPC-157,250 mcg`, `${at(n)},20:00,BPC-157,500 mcg`])].join('\n');
  const r = importDoses(rows, [], [], at(14), 1);
  expect(r.doses).toHaveLength(28); expect(r.protocols[0].steps.every((s) => s.schedule.every === 'asNeeded')).toBe(true);
});

it('stops at a number of units typed as milligrams, and knows the tablets run higher', () => {
  expect(checkSize(25, 'mg', compound('tirzepatide'), 'injection')?.text).toMatch(/number of units/);
  expect(checkSize(10, 'mg', compound('semaglutide'), 'injection')?.level).toBe('stop');
  expect(checkSize(14, 'mg', compound('semaglutide'), 'oral')).toBeNull();
  for (const [id, mg] of [['tirzepatide', 15], ['semaglutide', 7.2], ['retatrutide', 12]] as const) expect(checkSize(mg, 'mg', compound(id), 'injection')).toBeNull();
});

it('finds the parts of a blend by its name', () => {
  expect(findCompounds('cjc ipamorelin').map((c) => c.id)).toEqual(expect.arrayContaining(['ipamorelin', 'cjc-1295']));
  expect(partsOf('CJC-1295 / Ipamorelin').map((c) => c.id).sort()).toEqual(['cjc-1295', 'ipamorelin']);
  expect(partsOf('Vitamin C')).toEqual([]);
});
