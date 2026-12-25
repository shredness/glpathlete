import { describe, expect, it } from 'vitest';
import { checkData, merge } from '../../src/core/backup';
import { backFrom, dosesWithin, offOn, unsettled } from '../../src/core/breaks';
import { addDays } from '../../src/core/dates';
import { empty } from '../../src/core/defaults';
import { overview } from '../../src/core/insight';
import { notices } from '../../src/core/notices';
import { weekSets } from '../../src/core/volume';
import type { Break, Data, Protocol, Workout } from '../../src/core/types';

const off = (from: string, to: string | null, x: Partial<Break> = {}): Break => ({ id: from, updatedAt: 1, from, to, why: 'trip', ...x });
const wo = (day: string, kg: Record<string, number>): Workout => ({ id: day, updatedAt: 1, name: 'A', start: `${day}T10:00`, entries: Object.entries(kg).map(([exerciseId, k]) => ({ exerciseId, sets: [{ kg: k, reps: 5, done: true }, { kg: k, reps: 5, done: true }] })) });
const T0 = '2026-09-01';
/** Ten weeks steady, a gap, then lighter. */
const log = (breaks: Break[], low = 0.9): Data => ({ ...empty(), breaks, workouts: [
  ...Array.from({ length: 20 }, (_, i) => wo(addDays(T0, Math.floor(i * 3.5)), { bench: 100, squat: 140, deadlift: 160 })),
  wo(addDays(T0, 80), { bench: 100 * low, squat: 140 * low, deadlift: 160 * low }), wo(addDays(T0, 83), { bench: 100 * low, squat: 140 * low, deadlift: 160 * low }),
] });
const drop = (d: Data, on: string) => notices(d, on).filter((n) => /^(slip|slide|under)-/.test(n.id));

describe('time off', () => {
  it('knows which days and which lifts it covers', () => {
    const b = [off('2026-10-01', '2026-10-05'), off('2026-10-10', null, { id: 'x', why: 'hurt', lifts: ['bench'] })];
    expect(offOn(b, '2026-10-05', 'squat')).toBeTruthy();
    expect(offOn(b, '2026-10-06')).toBeNull();
    expect(offOn(b, '2026-12-01', 'bench')).toBeTruthy();
    expect(offOn(b, '2026-12-01', 'squat')).toBeNull();
    // the day as a whole is not off because one lift is
    expect(offOn(b, '2026-12-01')).toBeNull();
  });
  it('quiets the warnings for two weeks after five days or more, and no longer', () => {
    const b = [off('2026-10-01', '2026-10-07')];
    expect(backFrom(b, '2026-10-21')).toBeTruthy();
    expect(backFrom(b, '2026-10-22')).toBeNull();
    expect(unsettled([off('2026-10-01', '2026-10-03')], '2026-10-05')).toBe(false);
    expect(unsettled([{ ...b[0], deleted: true }], '2026-10-10')).toBe(false);
  });
  it('warns of a drop without it, waits with it, and warns again when the wait is over', () => {
    const on = addDays(T0, 84), trip = off(addDays(T0, 68), addDays(T0, 78));
    expect(drop(log([]), on).length).toBeGreaterThan(0);
    expect(drop(log([trip]), on)).toEqual([]);
    expect(drop(log([trip]), addDays(T0, 93)).length).toBeGreaterThan(0);
  });
  it('sets aside one hurt lift and still warns about the others', () => {
    const on = addDays(T0, 84), d = log([off(addDays(T0, 70), null, { why: 'hurt', lifts: ['bench'] })]);
    const said = drop(d, on).map((n) => n.title + n.body).join(' ');
    expect(said).not.toMatch(/bench/i);
    expect(said).toMatch(/squat/i);
  });
  it('leaves what was lifted in it out of the strength line', () => {
    const d = log([off(addDays(T0, 79), addDays(T0, 84))], 0.6), on = addDays(T0, 90);
    expect(overview(d, on)!.strength.ratio).toBeCloseTo(1, 2);
    expect(overview(log([], 0.6), on)!.strength.lifts.every((l) => l.recentSessions >= 2)).toBe(true);
    expect(overview(d, on)!.map.get('bench')!.filter((s) => s.easy)).toHaveLength(2);
  });
  it('lists the doses to pack', () => {
    const p = { id: 'p', updatedAt: 1, name: 'T', compoundId: null, route: 'injection', unit: 'mg', color: 0, endDate: null, steps: [{ id: 's', from: '2026-10-02', amount: 5, schedule: { every: 'days', n: 7, days: [], times: ['08:00'] } }] } as Protocol;
    expect(dosesWithin([p], '2026-10-05', '2026-10-20').map((x) => x.days)).toEqual([['2026-10-09', '2026-10-16']]);
    expect(dosesWithin([p], '2026-10-10', '2026-10-14')).toEqual([]);
  });
  it('travels in a backup, is checked, and an old file without it still opens', () => {
    const d = { ...empty(), breaks: [off('2026-10-01', null)] };
    expect(checkData(structuredClone(d)).breaks).toHaveLength(1);
    const { breaks: _, ...older } = structuredClone(empty());
    expect(checkData(older).breaks).toEqual([]);
    expect(() => checkData({ ...empty(), breaks: [off('2026-10-09', '2026-10-01')] })).toThrow();
    expect(merge(empty(), d).count.added).toBe(1);
  });
});

describe('sets this week', () => {
  // 14 Sep 2026 is a Monday
  const day = (n: number) => addDays('2026-08-17', n);
  const three = (n: number, breaks: Break[] = [], x = {}): Data => ({ ...empty(), breaks, ...x, workouts: Array.from({ length: n }, (_, w) => [wo(day(w * 7), { bench: 80, squat: 100 }), wo(day(w * 7 + 3), { bench: 80 })]).flat() });
  it('counts working sets by part of the body, against the usual week', () => {
    const r = weekSets(three(5), day(29))!;
    expect(r.workouts).toBe(1);
    expect(r.rows).toEqual([{ area: 'Legs', now: 2, usual: 2 }, { area: 'Chest', now: 2, usual: 4 }]);
  });
  it('knows no usual week before two full ones', () => { expect(weekSets(three(2), day(9))!.rows.every((x) => x.usual === null)).toBe(true); });
  it('leaves warm-ups, misses and drops out', () => {
    const d = three(1); d.workouts[0].entries[0].sets.push({ kg: 40, reps: 5, warm: true, done: true }, { kg: 80, reps: 0, missed: true, done: true }, { kg: 60, reps: 8, drop: true, done: true });
    expect(weekSets(d, day(1))!.rows.find((x) => x.area === 'Chest')!.now).toBe(2);
  });
  it('does not call a week of illness usual', () => {
    const d = three(5); d.workouts = d.workouts.filter((w) => w.id < day(21) || w.id >= day(28));
    expect(weekSets(d, day(29))!.rows[1].usual).toBe(3);
    expect(weekSets({ ...d, breaks: [off(day(21), day(26), { why: 'ill' })] }, day(29))!.rows[1].usual).toBe(4);
  });
  it('still shows the usual on a week with nothing in it yet', () => { expect(weekSets(three(4), day(28))!.rows[1]).toEqual({ area: 'Chest', now: 0, usual: 4 }); });
});
