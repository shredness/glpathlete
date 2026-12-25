import { describe, expect, it } from 'vitest';
import { checkData } from '../../src/core/backup';
import { effectName, ownEffect, ownEffects } from '../../src/core/body';
import { empty } from '../../src/core/defaults';
import { addDays } from '../../src/core/dates';
import { byDose, lastTrained, overview, turned } from '../../src/core/insight';
import { notices } from '../../src/core/notices';
import { reactions } from '../../src/core/sites';
import type { BodyDay, Data, Dose, Protocol, Workout } from '../../src/core/types';

const t0 = '2026-08-03';
const at = (n: number) => addDays(t0, n);
const lift = (id: string, n: number, kg: number, reps = 5): Workout => ({ id: `${id}${n}`, updatedAt: 0, name: 'A', start: `${at(n)}T10:00`, entries: [{ exerciseId: id, sets: [{ kg, reps, done: true }] }] });
const weekly = { every: 'days' as const, n: 7, days: [], times: ['08:00'] };
const plan = (endDate: string | null = null): Protocol => ({ id: 'p', updatedAt: 0, name: 'Tirzepatide', compoundId: 'tirzepatide', route: 'injection', unit: 'mg', color: 0, endDate, steps: [{ id: 'a', from: t0, amount: 2.5, schedule: weekly }, { id: 'b', from: at(56), amount: 5, schedule: weekly }] });
/** Twice a week for sixteen weeks: the bench gives way in the ninth, the squat does not. */
const log = (end: string | null = null): Data => {
  const d = empty(), days = Array.from({ length: 32 }, (_, i) => Math.floor(i * 3.5));
  return { ...d, settings: { ...d.settings, startDay: t0 }, protocols: [plan(end)],
    doses: Array.from({ length: 16 }, (_, i) => ({ id: `d${i}`, updatedAt: 0, protocolId: 'p', at: `${at(i * 7)}T08:00`, slot: `${at(i * 7)}#08:00`, status: 'taken', amount: i < 8 ? 2.5 : 5, unit: 'mg' }) as Dose).filter((x) => !end || x.at.slice(0, 10) <= end),
    workouts: days.flatMap((n) => [lift('bench', n, n < 63 ? 100 : 90), lift('squat', n, 140)]),
    body: Array.from({ length: 112 }, (_, i): BodyDay => ({ id: at(i), updatedAt: 0, kg: 110 - i * 0.08, pulse: i < 56 ? 62 : 66 })) };
};

describe('when a lift changed', () => {
  it('names the last day in range, the first under it, and the dose step beside it', () => {
    const d = log(), x = turned(d, overview(d, at(111))!, 'bench')!;
    expect(x.last).toBe(at(59)); expect(x.since).toBe(at(63));
    expect(x.dose).toMatchObject({ amount: 5, from: at(56), up: true });
    expect(x.before.days).toBe(28); expect(x.after.days).toBe(28);
    expect(x.before.perWeek).toBeCloseTo(2, 0);
  });
  it('says nothing for a lift that held', () => {
    const d = log(); expect(turned(d, overview(d, at(111))!, 'squat')).toBeNull();
  });
  it('says nothing from one bad day', () => {
    const d = log(); d.workouts = d.workouts.map((w) => (w.id.startsWith('bench') && w.id !== 'bench108' ? { ...w, entries: [{ ...w.entries[0], sets: [{ kg: 100, reps: 5, done: true }] }] } : w));
    expect(turned(d, overview(d, at(111))!, 'bench')).toBeNull();
  });
  it('does not date a drop from a change of rep range or a lighter body', () => {
    const d = log(); d.workouts = d.workouts.map((w) => { const n = Number(w.id.replace(/\D/g, '')); return w.id.startsWith('bench') ? lift('bench', n, n < 40 ? 100 : n < 77 ? 77.5 : 88, n < 40 ? 5 : n < 77 ? 12 : 5) : lift('pull-up', n, 0, n < 90 ? 8 : 5); });
    const o = overview(d, at(111))!;
    expect(turned(d, o, 'bench')!.since).toBe(at(77));
    const p = turned(d, o, 'pull-up'); if (p) expect(p.since >= at(90)).toBe(true);
  });
  it('names a dose step only within two weeks of the drop', () => {
    const d = log(); d.workouts = d.workouts.filter((w) => { const n = Number(w.id.replace(/\D/g, '')); return n < 50 || n >= 77; });
    expect(turned(d, overview(d, at(111))!, 'bench')!.dose).toBeNull();
  });
  it('offers what to check next, and none of it is a dose', () => {
    const d = log(), n = notices(d, at(111), overview(d, at(111))).filter((x) => x.list);
    expect(n.length).toBeGreaterThan(0);
    for (const x of n) expect(x.list!.join(' ')).not.toMatch(/(lower|raise|change|skip) (the|your) dose/i);
  });
});

describe('after stopping', () => {
  it('gets a row of its own, held against the last weeks on it', () => {
    const d = log(at(83)), rows = byDose(d, d.protocols[0], overview(d, at(111))!);
    expect(rows.map((r) => !!r.off)).toEqual([false, false, true]);
    expect(rows[2]).toMatchObject({ from: at(84), days: 28, current: false });
    expect(rows[2].strength).toBeCloseTo(1, 2);
    expect(rows[1].pulse).toBeCloseTo(66, 0);
  });
  it('gets none while the plan is running', () => {
    const d = log(); expect(byDose(d, d.protocols[0], overview(d, at(111))!).some((r) => r.off)).toBe(false);
  });
});

it('counts spots that reacted by place, out of the shots given there', () => {
  const shot = (id: string, site: string, reacted?: boolean): Dose => ({ id, updatedAt: 0, protocolId: 'p', at: `${t0}T08:00`, status: 'taken', amount: 1, unit: 'mg', site, reacted });
  expect(reactions([shot('1', 'thigh-l', true), shot('2', 'thigh-l'), shot('3', 'belly-ll')], 'site')).toEqual([{ id: 'thigh-l', hit: 1, of: 2 }]);
});

it('keeps a side effect a person named under that name, and through a backup', () => {
  const k = ownEffect(' Cold hands '), body: BodyDay[] = [{ id: t0, updatedAt: 0, effects: { [k]: 2, nausea: 1 }, pulse: 60, chair: 14, gripKg: 41 }];
  expect(effectName(k)).toBe('Cold hands'); expect(ownEffects(body)).toEqual([k]);
  expect(checkData({ ...empty(), body }).body[0]).toEqual(body[0]);
  expect(() => checkData({ ...empty(), body: [{ ...body[0], pulse: 'fast' as never }] })).toThrow();
});

describe('the dose a lift gave way on', () => {
  it('is named on that dose with the day, and on no other', () => {
    const d = log(), rows = byDose(d, d.protocols[0], overview(d, at(111))!);
    expect(rows[0].left).toEqual([]);
    expect(rows[1].left).toMatchObject([{ exercise: { id: 'bench' }, day: at(63), into: 7 }]);
    expect(rows[1].done).toBe(2);
  });
  it('sums up the dose just left for its first week, then makes room', () => {
    const on = (n: number) => notices(log(), at(n)).filter((x) => x.id.startsWith('chapter-'));
    expect(on(58)).toHaveLength(1);
    expect(on(58)[0].title).toMatch(/^8 weeks on 2\.5 mg: .* lighter$/);
    expect(notices(log(), at(58)).some((x) => x.id.endsWith('-early'))).toBe(false);
    expect(on(64)).toHaveLength(0);
  });
});

it('keeps the last results through weeks without training, dated to the last day trained', () => {
  const d = log(), last = at(108), o = overview(d, at(145))!;
  expect(o.strength.ratio).toBeNull();
  expect(lastTrained(d, o)).toMatchObject({ asOf: last });
  expect(lastTrained(d, o)!.strength.ratio).not.toBeNull();
  expect(lastTrained(d, overview(d, at(111))!)).toBeNull();
});
