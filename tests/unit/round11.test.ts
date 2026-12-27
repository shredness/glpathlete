import { describe, expect, it } from 'vitest';
import { checkData, merge } from '../../src/core/backup';
import { backAlready, backFrom, dosesWithin, offOn, unsettled } from '../../src/core/breaks';
import { addDays } from '../../src/core/dates';
import { empty } from '../../src/core/defaults';
import { calendar, runs, stockDays } from '../../src/core/ics';
import { overview, prior } from '../../src/core/insight';
import { notices } from '../../src/core/notices';
import { records } from '../../src/core/strength';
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
    // a rise in the middle of the trip is its own line
    const up = { ...p, steps: [...p.steps, { ...p.steps[0], id: 't', from: '2026-10-16', amount: 7.5 }] };
    expect(dosesWithin([up], '2026-10-05', '2026-10-24').map((x) => [x.amount, x.n])).toEqual([[5, 1], [7.5, 2]]);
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
    expect(r.rows).toEqual([{ area: 'Legs', now: 2, all: 2, usual: 2 }, { area: 'Chest', now: 2, all: 2, usual: 4 }, { area: 'Shoulders', now: 0, all: 1, usual: 0 }, { area: 'Triceps', now: 0, all: 1, usual: 0 }]);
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
  it('still shows the usual on a week with nothing in it yet', () => { expect(weekSets(three(4), day(28))!.rows[1]).toEqual({ area: 'Chest', now: 0, all: 0, usual: 4 }); });
});

describe('a break nobody ended', () => {
  const b = off('2026-10-05', null);
  const on = (...ds: string[]) => ds.map((d) => wo(d, { bench: 80 }));
  it('is noticed once training is going again, with the day it began', () => {
    expect(backAlready(b, on('2026-10-07', '2026-10-19', '2026-10-22', '2026-10-26'), '2026-10-27')).toEqual({ day: '2026-10-19', n: 3 });
  });
  it('is left alone in its first week, with one session, or once it has an end', () => {
    expect(backAlready(b, on('2026-10-06', '2026-10-08'), '2026-10-09')).toBeNull();
    expect(backAlready(b, on('2026-10-19'), '2026-10-20')).toBeNull();
    expect(backAlready({ ...b, to: '2026-10-30' }, on('2026-10-19', '2026-10-22'), '2026-10-23')).toBeNull();
  });
  it('says the sessions were set aside, and not that there were none', () => {
    const d = log([off(addDays(T0, 20), null)]), l = overview(d, addDays(T0, 84))!.strength.lifts[0];
    expect(l.why).toMatch(/time off/);
  });
});

describe('time off beside other verdicts', () => {
  it('does not put a drop down to a dose when an illness is in the same weeks', () => {
    const p = { id: 'p', updatedAt: 1, name: 'Tirzepatide', compoundId: 'tirzepatide', route: 'injection', unit: 'mg', color: 0, endDate: null, steps: [[T0, 5], [addDays(T0, 70), 7.5]].map(([from, amount]) => ({ id: `${from}`, from, amount, schedule: { every: 'days', n: 7, days: [], times: ['08:00'] } })) } as Protocol;
    const ill = off(addDays(T0, 70), addDays(T0, 76), { why: 'ill' }), on = addDays(T0, 85), of = (bs: Break[]) => notices({ ...log(bs), protocols: [p] }, on).filter((n) => n.id.startsWith('dose-')).map((n) => n.title);
    expect(of([])[0]).toMatch(/First two weeks on 7.5 mg/);
    expect(of([ill])).toEqual(['No fair comparison yet on 7.5 mg']);
  });
  it('says a lift started from its first session that counts, when earlier ones were in time off', () => {
    const l = overview({ ...log([off(addDays(T0, -1), addDays(T0, 30))]), settings: { ...empty().settings, startDay: T0 } }, addDays(T0, 66))!.strength;
    expect(l.earlier).toBe(true); expect(l.lifts[0].earlier).toBe(true);
  });
  it('gives no record on a lift that was set aside', () => {
    const d = log([off(addDays(T0, 79), null, { why: 'hurt', lifts: ['bench'] })], 1.2), o = overview(d, addDays(T0, 84))!;
    expect(records(d.workouts.at(-2)!, d.exercises, o.map).map((r) => r.exercise.id).sort()).toEqual(['deadlift', 'squat']);
  });
  it('leaves weeks a body part was hurt out of its usual week', () => {
    const d = { ...log([off(addDays(T0, 42), addDays(T0, 69), { why: 'hurt', lifts: ['bench'] })]) };
    d.workouts = d.workouts.map((w) => (w.id >= addDays(T0, 42) && w.id <= addDays(T0, 69) ? { ...w, entries: w.entries.filter((e) => e.exerciseId !== 'bench') } : w));
    const rows = weekSets(d, addDays(T0, 74))!.rows;
    expect(rows.find((r) => r.area === 'Chest')?.usual ?? null).toBeNull();
    expect(rows.find((r) => r.area === 'Legs')!.usual).toBeGreaterThan(0);
  });
});

describe('the months before the first dose', () => {
  const dose = (day: string) => ({ id: day, updatedAt: 1, protocolId: 'p', at: `${day}T08:00`, status: 'taken' as const, amount: 5, unit: 'mg' as const });
  const grow = (n: number) => Array.from({ length: n }, (_, i) => wo(addDays('2026-06-01', i * 3), { bench: 80 + i * 0.4, squat: 100 + i * 0.5 }));
  it('stay on the chart, on the same scale, and lead up to 100%', () => {
    const d = { ...empty(), workouts: grow(50), doses: [dose('2026-10-20')] }, o = overview(d, '2026-10-27')!, x = prior(d, o)!;
    expect(x.strength.at(-1)).toEqual({ day: '2026-10-20', v: 1 });
    expect(x.strength[0].v).toBeLessThan(0.95);
    expect(x.strength.every((p, i) => !i || p.v >= x.strength[i - 1].v - 0.001)).toBe(true);
  });
  it('are not made up for someone who began with the first dose', () => {
    const d = { ...empty(), workouts: grow(20), doses: [dose('2026-06-01')] };
    expect(prior(d, overview(d, '2026-07-20')!)).toBeNull();
  });
});

describe('calendar entries that repeat', () => {
  it('finds the shortest way to say a set of days', () => {
    expect(runs(['2026-10-02', '2026-10-09', '2026-10-16'])).toEqual([{ from: '2026-10-02', to: '2026-10-16', count: 3, rule: 'FREQ=WEEKLY;WKST=MO;BYDAY=FR' }]);
    expect(runs(Array.from({ length: 10 }, (_, i) => addDays('2026-10-02', i)))).toEqual([{ from: '2026-10-02', to: '2026-10-11', count: 10, rule: 'FREQ=DAILY;INTERVAL=1' }]);
    expect(runs(['2026-10-02', '2026-10-05'])).toHaveLength(2);
    // five on, two off with a day already taken: every day still comes out exactly once
    const ds = Array.from({ length: 28 }, (_, i) => addDays('2026-10-05', i)).filter((_, i) => i % 7 < 4 && i !== 9);
    expect(runs(ds).reduce((n, r) => n + r.count, 0)).toBe(ds.length);
  });
  it('puts doses at the same time into one entry, and never names them unless asked', () => {
    const p = (name: string) => ({ id: `${name.length}${name.charCodeAt(0)}`, updatedAt: 1, name, compoundId: null, route: 'injection', unit: 'mg', color: 0, endDate: null, steps: [{ id: 's', from: '2026-10-01', amount: 1, schedule: { every: 'days', n: 1, days: [], times: ['08:00'] } }] }) as Protocol;
    const o = { from: '2026-10-05', days: 30, names: false, alarmMinutes: [0], stamp: '2026-10-05T10:00:00.000Z' }, c = calendar([p('Alpha'), p('Beta')], [], o);
    expect(c.events).toBe(1); expect(c.reminders).toBe(31);
    expect(c.text).toContain('SUMMARY:2 scheduled items'); expect(c.text).not.toMatch(/Alpha|Beta/);
    expect(calendar([p('Alpha'), p('Beta')], [], { ...o, names: true }).text).toContain('Alpha\\, 1 mg\\; Beta\\, 1 mg');
  });
  it('gives a week of warning before stock runs out', () => {
    const p = { id: 'p', updatedAt: 1, name: 'Alpha', compoundId: null, route: 'injection', unit: 'mg', color: 0, endDate: null, steps: [{ id: 's', from: '2026-10-01', amount: 1, schedule: { every: 'days', n: 1, days: [], times: ['08:00'] } }] } as Protocol;
    const d = { ...empty(), protocols: [p], vials: [{ id: 'v', updatedAt: 1, protocolId: 'p', amount: 20, unit: 'mg' as const, waterMl: 2, mixedOn: '2026-10-05', useWithinDays: 60, lost: 0, addedOn: '2026-10-05' }] };
    expect(stockDays(d, [p], '2026-10-05', 90, true)).toMatchObject([{ day: '2026-10-18', text: 'Alpha: nothing left for 25 Oct' }]);
    expect(stockDays({ ...d, vials: [{ ...d.vials[0], useWithinDays: 14 }] }, [p], '2026-10-05', 90, true)[1]?.text ?? '').toMatch(/good until 19 Oct/);
    expect(stockDays(d, [p], '2026-10-05', 90, false).every((x) => x.text === 'Check your supplies')).toBe(true);
  });
});
