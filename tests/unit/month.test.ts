import { expect, it } from 'vitest';
import { empty } from '../../src/core/defaults';
import { monthAt, monthOf } from '../../src/core/month';

it('steps over a year end and starts each week on Monday', () => {
  expect([monthAt('2026-12-31', 1), monthAt('2027-01-15', -1), monthAt('2026-03-31', -13)]).toEqual(['2027-01-01', '2026-12-01', '2025-02-01']);
  const w = monthOf(empty(), '2026-12-01');
  expect(w[0].map((x) => x?.day.slice(8) ?? '')).toEqual(['', '01', '02', '03', '04', '05', '06']);
  expect(w.flat().filter(Boolean)).toHaveLength(31); expect(w.at(-1)).toHaveLength(7);
  expect(monthOf(empty(), '2027-02-01')).toHaveLength(4);
});
it('counts what was done and leaves out what was deleted or skipped', () => {
  const d = empty(), w = { updatedAt: 1, name: 'A', entries: [] }, x = { updatedAt: 1, protocolId: 'p', amount: 1, unit: 'mg' as const };
  d.workouts.push({ ...w, id: 'a', start: '2026-12-02T08:00' }, { ...w, id: 'b', start: '2026-12-02T18:00' }, { ...w, id: 'c', start: '2026-12-03T18:00', deleted: true });
  d.doses.push({ ...x, id: 'a', at: '2026-12-31T23:59', status: 'taken' }, { ...x, id: 'b', at: '2026-12-04T08:00', status: 'skipped' }, { ...x, id: 'c', at: '2027-01-01T00:00', status: 'taken' });
  const by = new Map(monthOf(d, '2026-12-01').flat().filter((y) => y !== null).map((y) => [y.day, y]));
  expect(by.get('2026-12-02')!.workouts).toBe(2); expect(by.get('2026-12-03')!.workouts).toBe(0); expect(by.get('2026-12-04')!.doses).toBe(0); expect(by.get('2026-12-31')!.doses).toBe(1);
});
