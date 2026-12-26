import { describe, expect, it } from 'vitest';
import { checkData } from '../../src/core/backup';
import { addDays, weekday } from '../../src/core/dates';
import { empty } from '../../src/core/defaults';
import { monthOf } from '../../src/core/month';
import { notices } from '../../src/core/notices';
import { recap, weeksOf } from '../../src/core/recap';
import { slots } from '../../src/core/schedule';
import { meet } from '../../src/core/sync';
import type { Data, Day, Protocol, Workout } from '../../src/core/types';
import { weekOf, weekSets } from '../../src/core/volume';

// 26 Dec 2026 is a Saturday. Six days of training and one off, the day off on Fridays, so the week begins on a Saturday
const today = '2026-12-26';
const wo = (day: Day): Workout => ({ id: day, updatedAt: 1, name: 'A', start: `${day}T18:00`, entries: [{ exerciseId: 'bench', sets: [{ kg: 80, reps: 5, done: true }, { kg: 80, reps: 5, done: true }] }] } as Workout);
const log = (weekStart: number): Data => ({ ...empty(), settings: { ...empty().settings, weekStart }, workouts: Array.from({ length: 43 }, (_, i) => addDays(today, -i)).filter((d) => weekday(d) !== 5).map(wo) });

describe('the day a week starts on', () => {
  it('is found for every day of the week and every start', () => {
    for (let s = 0; s < 7; s++) for (let i = 0; i < 14; i++) {
      const d = addDays(today, i), w = weekOf(d, s), gone = (weekday(d) - s + 7) % 7;
      expect(weekday(w)).toBe(s); expect(addDays(w, gone)).toBe(d);
    }
    expect(weekOf(today, empty().settings.weekStart)).toBe('2026-12-21');
  });
  it('moves the sets of this week, and what is usual with them', () => {
    const row = (s: number) => { const w = weekSets(log(s), today)!; return [w.workouts, w.rows[0].now, w.rows[0].usual]; };
    expect(row(1)).toEqual([5, 10, 12]);
    expect(row(6)).toEqual([1, 2, 12]);
  });
  it('moves the look back, which is then the last full round', () => {
    const d = log(6), last = weeksOf(d, today)!.last, r = recap(d, null, last, today);
    expect([last, r.from, r.to, r.workouts]).toEqual(['2026-12-19', '2026-12-19', '2026-12-25', 6]);
    expect(weeksOf(log(1), today)!.last).toBe('2026-12-14');
  });
  it('moves the first column of the month', () => {
    const at = (s: number) => monthOf(log(s), '2026-12-01')[0].findIndex((x) => x !== null);
    expect([at(1), at(0), at(2), at(6)]).toEqual([1, 2, 0, 3]);
    for (let s = 0; s < 7; s++) expect(monthOf(log(s), '2026-12-01').flat().filter(Boolean)).toHaveLength(31);
  });
  it('leaves the days of a dose alone', () => {
    const p = { id: 'p', updatedAt: 1, name: 'P', compoundId: null, route: 'injection', unit: 'mg', endDate: null, color: 0, steps: [{ id: 's', from: '2026-12-01', amount: 1, schedule: { every: 'weekdays', n: 1, days: [1, 4], times: ['08:00'] } }] } as Protocol;
    expect(slots(p, '2026-12-21', '2026-12-31').map((x) => x.day)).toEqual(['2026-12-21', '2026-12-24', '2026-12-28', '2026-12-31']);
    const taken = (s: number) => recap({ ...log(s), protocols: [p] }, null, '2026-12-19', today).doses!.planned;
    expect(taken(6)).toBe(taken(1));
  });
  it('says nothing about a planned day off', () => {
    const off = '2026-12-25', d = log(6), said = notices({ ...d, workouts: d.workouts.filter((w) => w.start < off) }, off);
    expect(JSON.stringify(said)).not.toMatch(/missed|gap|day off|skipped/i);
  });
  it('goes with the person to their other devices, and one that does not know it changes nothing', () => {
    const at = (s: number, updatedAt: number) => { const d = empty(); d.settings = { ...d.settings, weekStart: s, updatedAt }; return d; };
    expect(meet(at(1, 10), at(6, 20), false).settings!.weekStart).toBe(6);
    const old = at(1, 20); delete (old.settings as { weekStart?: number }).weekStart; old.settings.weightUnit = 'kg';
    expect(meet(at(6, 10), old, false).settings).toMatchObject({ weekStart: 6, weightUnit: 'kg' });
  });
  it('is kept in a backup, and anything else in its place becomes Monday', () => {
    const back = (x: unknown) => checkData({ ...structuredClone(empty()), settings: { ...empty().settings, weekStart: x } }).settings.weekStart;
    expect([6, 0, 7, -1, 2.5, 'x', undefined].map(back)).toEqual([6, 0, 1, 1, 1, 1, 1]);
  });
});
