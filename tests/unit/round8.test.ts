import { describe, expect, it } from 'vitest';
import { measured } from '../../src/core/body';
import { compound } from '../../src/core/compounds';
import { hereAt, offsetAt } from '../../src/core/dates';
import { empty } from '../../src/core/defaults';
import { addDays } from '../../src/core/dates';
import { byDose, overview } from '../../src/core/insight';
import { notices } from '../../src/core/notices';
import { importCsv } from '../../src/core/importers';
import { answered, lastTaken } from '../../src/core/schedule';
import { reading, records, slipping } from '../../src/core/strength';
import type { BodyDay, Data, Dose, Protocol, Workout } from '../../src/core/types';
const t0 = '2026-08-03', at = (n: number) => addDays(t0, n);
const lift = (id: string, n: number, kg: number, reps = 5, x: any = {}, h = '10:00'): Workout => ({ id: `${id}${n}${h}`, updatedAt: 0, name: 'A', start: `${at(n)}T${h}`, entries: [{ exerciseId: id, sets: [{ kg, reps, done: true, ...x }] }] });
const every7 = { every: 'days' as const, n: 7, days: [], times: ['08:00'] };
const data = (x: Partial<Data>): Data => { const d = empty(); return { ...d, ...x, settings: { ...d.settings, startDay: t0, weightUnit: 'kg' } }; };
const days = (a: number, b: number, by: number) => Array.from({ length: Math.floor((b - a) / by) + 1 }, (_, i) => a + i * by);
const body = (to: number, f: (n: number) => number) => days(-21, to, 1).map((n): BodyDay => ({ id: at(n), updatedAt: 0, kg: f(n) }));

it('the same help and reps on a lighter body is not slipping', () => {
  const d = data({ workouts: days(0, 56, 7).flatMap((n) => [lift('assisted-pull-up', n, 40, 8), lift('assisted-dip', n, 40, 8)]), body: body(56, (n) => 100 - 1.2 * Math.max(0, n) / 7) });
  const o = overview(d, at(56))!, all = o.map.get('assisted-pull-up')!;
  expect(slipping(all, at(56))).toBeNull();
});
it('a weighted pull-up that lost its belt is under its start', () => {
  const d = data({ workouts: [...days(0, 7, 3).map((n) => lift('pull-up', n, 20)), lift('pull-up', 60, 0), lift('pull-up', 63, 0), lift('pull-up', 66, 0)], body: body(66, () => 80) });
  const o = overview(d, at(66))!, all = o.map.get('pull-up')!;
  expect(reading(all.at(-1)!, all, o.start).under).not.toBeNull();
});
it('a slide names what fell, not only the reps', () => {
  const d = data({ workouts: [20, 20, 20, 15, 10, 5].map((kg, i) => lift('pull-up', i * 7, kg)), body: body(35, () => 80) });
  const n = notices(d, at(35)).find((x) => x.id.startsWith('slide-'))!;
  expect(n.body).not.toContain('5 reps, then 5 reps');
});
it('weeks off stay off when the plan restarts before its first dose is logged', () => {
  const st = (id: string, n: number) => ({ id, from: at(n), amount: 5, schedule: every7 });
  const p: Protocol = { id: 'p', updatedAt: 0, name: 'Tirzepatide', compoundId: 'tirzepatide', route: 'injection', unit: 'mg', color: 0, endDate: at(21), steps: [st('a', 0)] };
  const doses: Dose[] = days(0, 21, 7).map((n) => ({ id: `d${n}`, updatedAt: 0, protocolId: 'p', at: `${at(n)}T08:00`, slot: `${at(n)}#08:00`, status: 'taken', amount: 5, unit: 'mg' }));
  const w = days(0, 91, 3).map((n) => lift('squat', n, 140));
  const rows = (q: Protocol) => { const d = data({ protocols: [q], doses, workouts: w }); return byDose(d, q, overview(d, at(91))!).map((r) => [r.from, r.to, r.days, !!r.off, r.current]); };
  const q = { ...p, endDate: null, pauses: [{ from: at(22), to: at(90) }], steps: [st('a', 0), st('b', 91)] };
  expect(rows(q).some((r) => r[3])).toBe(true);
});
it('a second record on one slot does not answer the next slot', () => {
  const p: Protocol = { id: 'p', updatedAt: 0, name: 'BPC', compoundId: null, route: 'injection', unit: 'mcg', color: 0, endDate: null, steps: [{ id: 's', from: at(0), amount: 250, schedule: { every: 'days', n: 1, days: [], times: ['08:00', '14:00'] } }] };
  const dz = (id: string, time: string): Dose => ({ id, updatedAt: 0, protocolId: 'p', at: `${at(5)}T${time}`, slot: `${at(5)}#08:00`, status: 'taken', amount: 250, unit: 'mcg' });
  const doses = [dz('restored', '08:00'), dz('new', '08:05')];
  expect(answered(p, doses, at(5), at(5)).has(`${at(5)}#14:00`)).toBe(false);
});
it('the second workout of a day is set against the first', () => {
  const am = lift('squat', 20, 140, 5, {}, '07:00'), pm = lift('squat', 20, 150, 5, {}, '19:00');
  const base = days(0, 14, 7).map((n) => lift('squat', n, 135));
  for (const ws of [[...base, am, pm], [pm, ...base, am]]) { const o = overview(data({ workouts: ws }), at(20))!, all = o.map.get('squat')!;
    const a = all.find((s) => s.workoutId === am.id)!, z = all.find((s) => s.workoutId === pm.id)!;
    expect(['up', 'best']).toContain(reading(z, all, o.start).word);
    expect(reading(a, all, o.start).word).toBe('up'); }
});
const { env } = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process;
it('a weigh-in stamped in another zone lands on the day here', () => {
  const was = env.TZ; env.TZ = 'America/New_York';
  const r = importCsv('date,weight_kg\n2026-03-02T02:30:00Z,90', 'kg', empty().exercises, 0); env.TZ = was;
  expect(r.body[0].id).toBe('2026-03-01');
});
it('the same help and reps reads as held', () => {
  const d = data({ workouts: days(0, 56, 14).map((n) => lift('assisted-pull-up', n, 40, 8)), body: body(56, (n) => 100 - 1.2 * Math.max(0, n) / 7) });
  const o = overview(d, at(56))!, all = o.map.get('assisted-pull-up')!;
  expect(reading(all.at(-1)!, all, o.start).word).toBe('held');
});

it('at the same weight reps decide, past fifteen too', () => {
  const d = data({ workouts: [lift('squat', 0, 60, 20), lift('squat', 4, 60, 20), lift('squat', 7, 60, 18), lift('squat', 14, 60, 24)] });
  const o = overview(d, at(14))!, all = o.map.get('squat')!;
  expect(reading(all[2], all, o.start).word).toBe('under');
  expect(records(d.workouts[3], d.exercises, o.map).length).toBeGreaterThan(0);
});
it('a headline waits until half of the lifts from the start are back', () => {
  const ids = ['squat', 'bench', 'deadlift', 'press'], base = days(0, 14, 7).flatMap((n) => ids.map((id) => lift(id, n, 100)));
  const some = overview(data({ workouts: [...base, ...[70, 74, 78].map((n) => lift('squat', n, 90)), lift('bench', 78, 80), lift('deadlift', 78, 80), lift('press', 78, 50)] }), at(78))!;
  expect(some.strength.back).not.toBeNull(); expect(some.strength.ratio).toBeNull();
});
it('strength does not climb while nobody trains', () => {
  const d = data({ workouts: days(0, 56, 7).map((n) => lift('squat', n, 100 - n / 7)) });
  const r = [56, 63, 70, 77].map((n) => overview(d, at(n))!.strength.ratio);
  expect(new Set(r).size).toBe(1);
});
it('a dose logged in another zone is read by the clock here', () => {
  const s = '2026-08-10T23:30', off = offsetAt(s) - 180;
  expect(hereAt(s, off) > s).toBe(true); expect(hereAt(s, offsetAt(s))).toBe(s);
  const p = { id: 'p' } as Protocol, z = (id: string, a: string, o?: number) => ({ id, updatedAt: 0, protocolId: 'p', at: a, status: 'taken', amount: 1, unit: 'mg', ...(o === undefined ? {} : { off: o }) }) as Dose;
  expect(lastTaken(p, [z('far', '2026-08-10T08:00', off - 420), z('near', '2026-08-10T12:00')])!.id).toBe('far');
});
it('a semaglutide tablet carries its own label, not the shot\u2019s', () => {
  expect(compound('semaglutide', 'oral')).not.toEqual(compound('semaglutide', 'injection'));
  expect(compound('orforglipron')?.name).toBe('Orforglipron');
});
it('a new dose has a row for its first two weeks', () => {
  const p: Protocol = { id: 'p', updatedAt: 0, name: 'Tirzepatide', compoundId: 'tirzepatide', route: 'injection', unit: 'mg', color: 0, endDate: null, steps: [[0, 2.5], [28, 5]].map(([n, amount]) => ({ id: `s${n}`, from: at(n), amount, schedule: every7 })) };
  const doses: Dose[] = days(0, 42, 7).map((n) => ({ id: `d${n}`, updatedAt: 0, protocolId: 'p', at: `${at(n)}T08:00`, slot: `${at(n)}#08:00`, status: 'taken', amount: n < 28 ? 2.5 : 5, unit: 'mg' }));
  const d = data({ protocols: [p], doses, workouts: days(0, 45, 3).map((n) => lift('squat', n, 140)) });
  expect(byDose(d, p, overview(d, at(45))!).at(-1)).toMatchObject({ first: true, current: true });
});
describe('measurements', () => {
  const b = (n: number, x: Partial<BodyDay>): BodyDay => ({ id: at(n), updatedAt: 0, ...x });
  it('sets a scan only against one made the same way', () => {
    const m = measured([b(0, { fatPct: 34, scan: 'scale' }), b(5, { fatPct: 38, leanKg: 60, scan: 'dexa' }), b(60, { fatPct: 31, scan: 'scale' }), b(90, { fatPct: 33, leanKg: 58, scan: 'dexa' })], at(90));
    expect(m).toEqual([{ key: 'fatPct', by: 'dexa', first: { day: at(5), v: 38 }, last: { day: at(90), v: 33 } }, { key: 'leanKg', by: 'dexa', first: { day: at(5), v: 60 }, last: { day: at(90), v: 58 } }]);
  });
  it('never move the strength line', () => {
    const w = days(0, 42, 7).map((n) => lift('squat', n, 140)), s = (body: BodyDay[]) => overview(data({ workouts: w, body }), at(42))!.strength.ratio;
    expect(s([b(0, { kg: 90, leanKg: 60 }), b(42, { kg: 90, leanKg: 50 })])).toBe(s([b(0, { kg: 90 }), b(42, { kg: 90 })]));
  });
  it('come in from the file a scale writes, and a silly number is left out', () => {
    const r = importCsv('Date,Weight (lb),Body fat %,Fat free mass (lb),Waist (in),Resting heart rate\n2026-08-03,200,30.5,139,40,58\n2026-08-04,199,900,,,', 'kg', empty().exercises, 0);
    expect(r.body[0]).toMatchObject({ fatPct: 30.5, leanKg: 63.05, waistCm: 101.6, pulse: 58 });
    expect(r.body[1].fatPct).toBeUndefined(); expect(r.body[1].kg).toBeCloseTo(90.26, 1);
  });
});
