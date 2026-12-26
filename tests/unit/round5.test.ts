import { describe, expect, it } from 'vitest';
import { merge, settle } from '../../src/core/backup';
import { empty } from '../../src/core/defaults';
import { addDays } from '../../src/core/dates';
import { overview, thenAndNow } from '../../src/core/insight';
import { barrel, checkDraw, checkJump, draw } from '../../src/core/mix';
import { notices } from '../../src/core/notices';
import { meant } from '../../src/core/schedule';
import { supply } from '../../src/core/vials';
import type { Data, Dose, Protocol, Schedule, Vial, Workout } from '../../src/core/types';

const day = '2026-12-20';
const plan = (schedule: Schedule, amount = 250, unit: Protocol['unit'] = 'mcg'): Protocol => ({ id: 'p', updatedAt: 0, name: 'BPC-157', compoundId: 'bpc-157', route: 'injection', unit, color: 1, steps: [{ id: 's', from: '2026-12-01', amount, schedule }] } as unknown as Protocol);
const took = (id: string, at: string, slot?: string, x: Partial<Dose> = {}): Dose => ({ id, updatedAt: 0, protocolId: 'p', at, slot, status: 'taken', amount: 250, unit: 'mcg', ...x } as Dose);
const twice = plan({ every: 'days', n: 1, days: [], times: ['08:00', '20:00'] });
const lift = (id: string, on: string, kg: number, reps: number, rir?: number): Workout => ({ id: `${id}${on}`, updatedAt: 0, name: 'A', start: `${on}T10:00`, entries: [{ exerciseId: id, sets: [{ kg, reps, rir, done: true }] }] } as Workout);

describe('logging from the peptide itself', () => {
  it('means the nearest planned dose, not the first one open today', () => {
    expect(meant(twice, [], day, `${day}T20:30`)?.key).toBe(`${day}#20:00`);
    expect(meant(twice, [], day, `${day}T08:10`)?.key).toBe(`${day}#08:00`);
  });
  it('after midnight means last night', () => {
    expect(meant(twice, [], day, `${day}T00:30`)?.key).toBe('2026-12-19#20:00');
  });
  it('for a weekly shot means the late one', () => {
    const w = plan({ every: 'days', n: 7, days: [], times: ['08:00'] });
    expect(meant(w, [], '2026-12-17', '2026-12-17T09:00')?.key).toBe('2026-12-15#08:00');
  });
});

describe('dose checks', () => {
  it('stops a draw that does not fit the syringe even when it is over one vial as well', () => {
    const b = barrel('u100-100'), x = checkDraw(draw(5, 'mg', 3, 6, 'mg', b)!, b);
    expect(x.some((c) => c.level === 'stop' && /does not fit/.test(c.text))).toBe(true);
    expect(x.some((c) => /more than one whole vial/.test(c.text))).toBe(true);
  });
  it('says when a planned dose is a big jump, and not for an ordinary step', () => {
    expect(checkJump(10, 'mg', { amount: 2.5, unit: 'mg' }, 10)?.level).toBe('care');
    expect(checkJump(5, 'mg', { amount: 2.5, unit: 'mg' }, 5)).toBeNull();
  });
});

it('keeps the run-out date when a dose time is changed after today was logged', () => {
  const v = { id: 'v', updatedAt: 0, protocolId: 'p', amount: 3000, unit: 'mcg', addedOn: day, mixedOn: day, waterMl: 1 } as unknown as Vial;
  const p8 = plan({ every: 'days', n: 1, days: [], times: ['08:00'] }, 250), p9 = plan({ every: 'days', n: 1, days: [], times: ['09:00'] }, 250), d = [took('a', `${day}T08:00`, `${day}#08:00`, { vialId: 'v' })];
  expect(supply(p9, [v], d, day)!.runsOut).toBe(supply(p8, [v], d, day)!.runsOut);
});

it('brings records stamped in the future back to now, so an old file cannot undo them', () => {
  const at = Date.parse('2026-12-25T12:00:00Z'), d86 = 86_400_000;
  const mine: Data = { ...empty(), doses: [took('a', `${day}T08:00`, undefined, { amount: 2.5, updatedAt: at + 40 * d86 }), took('b', `${day}T09:00`, undefined, { updatedAt: at + 40 * d86, deleted: true })] };
  const file: Data = { ...empty(), doses: [took('a', `${day}T08:00`, undefined, { amount: 25, updatedAt: at - 30 * d86 }), took('b', `${day}T09:00`, undefined, { updatedAt: at - 30 * d86 })] };
  const fixed: Data = { ...mine, doses: settle(mine, at).map((x) => x.r as Dose) };
  const got = merge(fixed, file, at).data.doses;
  expect(got.find((x) => x.id === 'a')!.amount).toBe(2.5);
  expect(got.find((x) => x.id === 'b')!.deleted).toBe(true);
});

describe('strength claims', () => {
  const start = '2026-10-01', on = (n: number) => addDays(start, n);
  const body = Array.from({ length: 13 }, (_, i) => ({ id: on(i * 7 - 10), updatedAt: 0, kg: 100 - i }));
  const log = (w: Workout[]): Data => ({ ...empty(), workouts: w, body: body as Data['body'], settings: { ...empty().settings, startDay: start } });
  it('is not stronger on sets that are all below the best one at the start', () => {
    const d = log([lift('bench', on(-17), 100, 5), ...[-14, -11, -8, -5, -2, 1, 4].map((n) => lift('bench', on(n), 90, 5)), lift('bench', on(60), 97.5, 5), lift('bench', on(64), 97.5, 5)]);
    const l = overview(d, on(66))!.strength.lifts[0];
    expect(l.ratio).toBeLessThanOrEqual(1);
  });
  it('does not call one lift both kept and lost', () => {
    const d = log([...[-10, -5, 0].map((n) => lift('bench', on(n), 100, 5, 3)), ...[52, 58, 64].map((n) => lift('bench', on(n), 100, 5, 0))]);
    const o = overview(d, on(66))!;
    expect(o.strength.lifts[0].verdict).toBe('below');
    expect(thenAndNow(d, o)).toEqual([]);
    const said = notices(d, on(66), o);
    expect(said.some((n) => n.tone === 'good')).toBe(false);
    expect(said.map((n) => n.body).join()).toContain('with 3 to spare');
  });
});
