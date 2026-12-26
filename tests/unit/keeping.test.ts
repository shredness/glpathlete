import { describe, expect, it } from 'vitest';
import { checkData, fillSettings, merge } from '../../src/core/backup';
import { empty, settings0 } from '../../src/core/defaults';
import { addDays } from '../../src/core/dates';
import { gapSeries, overview, shotWeek } from '../../src/core/insight';
import { notices } from '../../src/core/notices';
import type { BodyDay, Data, Dose, Workout } from '../../src/core/types';

const at = Date.parse('2026-12-25T12:00:00Z'), day = 86_400_000;
const body = (x: Partial<BodyDay>): Data => ({ ...empty(), body: [{ id: '2026-12-20', updatedAt: at, ...x } as BodyDay] });

describe('merging', () => {
  it('does not let a phone whose clock ran ahead win', () => {
    const mine = body({ kg: 80, updatedAt: at - day }), theirs = body({ kg: 19, updatedAt: at + 400 * day });
    expect(merge(mine, theirs, at).data.body[0].kg).toBe(80);
    expect(merge(theirs, mine, at).data.body[0].kg).toBe(80);
    expect(merge(empty(), theirs, at).data.body[0].updatedAt).toBe(at);
  });
  it('leaves out what was cleared, and still joins what was never entered', () => {
    const old = body({ kg: 19, proteinG: 120, updatedAt: at - day }), mine = body({ cleared: ['kg'], energy: 3 });
    expect(merge(mine, old, at).data.body[0]).toMatchObject({ proteinG: 120, energy: 3 });
    expect(merge(mine, old, at).data.body[0].kg).toBeUndefined();
    expect(merge(old, mine, at).data.body[0].kg).toBeUndefined();
  });
  it('takes settings from the file only where nothing was chosen here', () => {
    const s = fillSettings({ ...settings0(), proteinGoal: 150 }, { ...settings0(), proteinGoal: 90, startDay: '2026-08-01', weightUnit: 'kg', sample: true });
    expect(s).toMatchObject({ proteinGoal: 150, startDay: '2026-08-01', weightUnit: 'kg', sample: false });
  });
});

it('settings of the wrong kind, or a start day in the year 202, are dropped instead of breaking every screen', () => {
  const bad = { ...empty(), settings: { ...settings0(), lastBackup: 5, firstUse: 7, mainProtocolId: 3, calendarMade: 'x', startDay: '0202-06-01' } };
  expect(checkData(bad).settings).toMatchObject({ lastBackup: null, firstUse: null, mainProtocolId: null, calendarMade: null, startDay: null });
});

it('six years of training is worked out in well under a second', () => {
  const d = empty(), from = '2020-12-01', asOf = '2026-12-25', lifts = d.exercises.slice(0, 24);
  const workouts: Workout[] = Array.from({ length: 930 }, (_, i) => { const x = addDays(from, Math.floor(i * 2.38)); return { id: `w${i}`, updatedAt: 1, name: 'A', start: `${x}T10:00`, entries: lifts.filter((_, k) => k % 3 === i % 3).map((e, k) => ({ exerciseId: e.id, sets: [0, 1, 2].map(() => ({ kg: 50 + k + (i % 7), reps: 5 + (i % 3), done: true })) })) }; });
  const doses: Dose[] = Array.from({ length: 316 }, (_, i) => ({ id: `d${i}`, updatedAt: 1, protocolId: 'p', at: `${addDays(from, i * 7)}T08:00`, status: 'taken', amount: 5, unit: 'mg' }));
  const all: Data = { ...d, workouts, doses, body: Array.from({ length: 1500 }, (_, i) => ({ id: addDays(from, Math.floor(i * 1.47)), updatedAt: 1, kg: 100 - i / 100 })), protocols: [{ id: 'p', updatedAt: 1, name: 'T', route: 'injection', unit: 'mg', color: 0, steps: [{ id: 's', from, amount: 5, schedule: { every: 'days', n: 7, days: [], times: ['08:00'] } }] } as any] };
  const t = performance.now(), o = overview(all, asOf)!;
  gapSeries(all, o); shotWeek(all, all.protocols[0], o.map, asOf); notices(all, asOf, o);
  expect(performance.now() - t).toBeLessThan(900);
});
