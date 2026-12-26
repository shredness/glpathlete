import { describe, expect, it } from 'vitest';
import { merge, settle, stampDay } from '../../src/core/backup';
import { addTo, trend } from '../../src/core/body';
import { empty } from '../../src/core/defaults';
import { addDays } from '../../src/core/dates';
import { byDose, overview } from '../../src/core/insight';
import { reading, reportLift, sessionsOf } from '../../src/core/strength';
import type { BodyDay, Data, Exercise, Workout } from '../../src/core/types';

const at = 1_800_000_000_000, id = '2026-12-20';
const log = (r: BodyDay): Data => ({ ...empty(), body: [r] });
const both = (a: BodyDay, b: BodyDay) => { const x = merge(log(a), log(b), at).data.body[0], y = merge(log(b), log(a), at).data.body[0]; expect(y).toEqual(x); return x; };

describe('joining a day', () => {
  it('goes side effect by side effect, whatever order three phones meet in', () => {
    const base = stampDay(undefined, { id, updatedAt: 1000, effects: { nausea: 1 } });
    const worse = stampDay(base, { ...base, updatedAt: 2000, effects: { nausea: 3 } }), more = stampDay(base, { ...base, updatedAt: 3000, effects: { nausea: 1, headache: 1 } }), gone = stampDay(worse, { ...worse, updatedAt: 4000, effects: {} });
    expect(both(worse, more).effects).toEqual({ nausea: 3, headache: 1 });
    expect(both(both(base, more), worse)).toEqual(both(base, both(more, worse)));
    expect(both(gone, both(worse, more)).effects).toEqual({ nausea: 0, headache: 1 });
  });
  it('never puts one machine\'s reading under another\'s name', () => {
    const a = stampDay(undefined, { id, updatedAt: 1000, fatPct: 20, leanKg: 60, scan: 'dexa' }), b = stampDay(undefined, { id, updatedAt: 2000, kg: 80, fatPct: 27, scan: 'scale' });
    const x = both(a, b);
    expect(x).toMatchObject({ kg: 80, fatPct: 27, scan: 'scale' }); expect(x.leanKg).toBeUndefined();
  });
  it('keeps the times when two old records meet, so a third copy is judged fairly', () => {
    const old = both({ id, updatedAt: 10, kg: 90 }, { id, updatedAt: 30, proteinG: 100 });
    expect(both(old, { id, updatedAt: 20, kg: 91 })).toMatchObject({ kg: 91, proteinG: 100 });
  });
  it('lets a typed weight win over an imported one on the other phone', () => {
    const typed = stampDay(undefined, { id, updatedAt: 1000, kg: 90 }), filled = stampDay(undefined, addTo({ id, updatedAt: 0 }, { id, updatedAt: 0, kg: 91.3, proteinG: 80 })!);
    expect(both(typed, { ...filled, updatedAt: 5000 })).toMatchObject({ kg: 90, proteinG: 80 });
    // corrected by hand afterwards, it is typed like any other
    const fixed = stampDay(filled, { ...filled, kg: 91, updatedAt: 6000 });
    expect(both(typed, fixed).kg).toBe(91);
  });
  it('brings times from a fast clock back to now, on a day this phone never had', () => {
    const t = at + 3 * 86_400_000, fast = { id, updatedAt: t, kg: 88, when: { kg: t } };
    const mine = merge(empty(), log(fast), at).data;
    expect(mine.body[0].when!.kg).toBe(at);
    expect(merge(mine, log({ id, updatedAt: at - 9e8, kg: 95 }), at).data.body[0].kg).toBe(88);
    expect(settle(log({ ...fast, updatedAt: at }), at)).toHaveLength(1);
  });
});

describe('weight', () => {
  const line = (n: number, every: number, f: (d: number) => number) => Array.from({ length: n }, (_, i) => ({ day: addDays('2026-06-01', i * every), kg: f(i * every) }));
  it('does not trail a steady loss, weighed daily or weekly', () => {
    for (const [n, every] of [[70, 1], [11, 7], [24, 3]]) { const pts = line(n, every, (d) => 100 - d * 0.1); expect(Math.abs(trend(pts).at(-1)!.kg - pts.at(-1)!.kg)).toBeLessThan(0.15); expect(Math.abs(trend(pts)[0].kg - 100)).toBeLessThan(0.15); }
  });
  it('is not steered by one heavy day, nor by three mornings in a row', () => {
    const pts = line(40, 1, () => 90); pts[39].kg = 92;
    expect(trend(pts).at(-1)!.kg).toBeLessThan(90.5);
    expect(trend([{ day: '2026-06-01', kg: 90 }, { day: '2026-06-02', kg: 90.8 }, { day: '2026-06-03', kg: 91.4 }]).at(-1)!.kg).toBeLessThan(91);
  });
  it('gives each dose the loss that happened on it, and none that was only drawn through it', () => {
    const p = (steps: [string, number][], endDate: string | null = null) => ({ id: 'p', updatedAt: 1, name: 'T', compoundId: 'tirzepatide', route: 'injection', unit: 'mg', color: 0, endDate, steps: steps.map(([from, amount], i) => ({ id: `s${i}`, from, amount, schedule: { every: 'days', n: 7, days: [], times: ['08:00'] } })) }) as any;
    const mk = (body: BodyDay[], prot: any): Data => ({ ...empty(), body, protocols: [prot], settings: { ...empty().settings, startDay: prot.steps[0].from } });
    // 0.2 kg a day for six weeks, then half that
    const d = mk(line(29, 3, (x) => (x <= 42 ? 100 - x * 0.2 : 91.6 - (x - 42) * 0.1)).map((x) => ({ id: x.day, updatedAt: 1, kg: x.kg })), p([['2026-06-01', 2.5], ['2026-07-13', 5]]));
    const [a, b] = byDose(d, d.protocols[0], overview(d, '2026-08-24')!);
    expect(a.pctPerWeek!).toBeLessThan(b.pctPerWeek! * 1.5);
    expect(a.kg! + b.kg!).toBeCloseTo(-12.6, 0);
    const e = mk([['2026-02-01', 100], ['2026-02-07', 100], ['2026-06-01', 85]].map(([id, kg]) => ({ id: id as string, updatedAt: 1, kg: kg as number })), p([['2026-02-01', 2.5]], '2026-04-30'));
    const row = byDose(e, e.protocols[0], overview(e, '2026-06-02')!)[0];
    expect(row.kgTo).toBe('2026-02-07'); expect(Math.abs(row.kg ?? 0)).toBeLessThan(0.6);
  });
});

describe('a session against the last one', () => {
  const bench = { id: 'bench', name: 'Bench', area: 'Chest', kind: 'weight', updatedAt: 1 } as Exercise;
  const w = (day: string, name: string, kg: number, reps: number): Workout => ({ id: day, updatedAt: 1, name, start: `${day}T10:00`, entries: [{ exerciseId: 'bench', sets: [{ kg, reps, done: true }] }] });
  it('is set beside the same workout, so a light Friday is not a fall and a bad Monday not a rise', () => {
    const all = sessionsOf(bench, [w('2026-11-30', 'Heavy', 80, 5), w('2026-12-04', 'Light', 65, 8), w('2026-12-07', 'Heavy', 77, 4), w('2026-12-11', 'Light', 65, 8)], []);
    expect(reading(all[2], all, null)).toMatchObject({ word: 'under', prev: { day: '2026-11-30' } });
    expect(reading(all[3], all, null)).toMatchObject({ word: 'held', prev: { day: '2026-12-04' } });
    // a workout not done for weeks is not last time
    const far = sessionsOf(bench, [w('2026-10-01', 'Heavy', 90, 5), w('2026-12-04', 'Light', 65, 8), w('2026-12-07', 'Heavy', 70, 7)], []);
    expect(reading(far[2], far, null).prev!.day).toBe('2026-12-04');
  });
  it('weighs the body in long bodyweight sets', () => {
    const push = { id: 'pushup', name: 'Push-up', area: 'Chest', kind: 'bodyweight', share: 0.65, updatedAt: 1 } as Exercise;
    const s = (day: string, reps: number): Workout => ({ id: day, updatedAt: 1, name: 'A', start: `${day}T10:00`, entries: [{ exerciseId: 'pushup', sets: [{ kg: 0, reps, done: true }] }] });
    const body = [{ id: '2026-08-01', updatedAt: 1, kg: 110 }, { id: '2026-12-01', updatedAt: 1, kg: 88 }];
    const v = (reps: number) => reportLift(push, sessionsOf(push, [s('2026-08-01', 12), s('2026-08-04', 12), s('2026-11-30', reps), s('2026-12-03', reps)], body), '2026-08-01', '2026-12-04');
    expect(v(17).verdict).not.toBe('up');
    expect(v(17).ratio!).toBeLessThan(1);
    expect(v(30).verdict).toBe('up');
  });
});
