import { describe, expect, it } from 'vitest';
import { empty } from '../../src/core/defaults';
import { compound } from '../../src/core/compounds';
import { stepsTaken } from '../../src/core/insight';
import { barrel, checkGap } from '../../src/core/mix';
import { notices } from '../../src/core/notices';
import { plan } from '../../src/core/portion';
import type { Data, Dose, Protocol, Schedule, Vial } from '../../src/core/types';

const every = (n: number, ...times: string[]): Schedule => ({ every: 'days', n, days: [], times: times.length ? times : ['08:00'] });
const P = (steps: [string, number, Schedule?][], x: Partial<Protocol> = {}): Protocol => ({ id: 'p', updatedAt: 0, name: 'T', compoundId: 'tirzepatide', route: 'injection', unit: 'mg', color: 0, endDate: null, steps: steps.map(([from, amount, schedule = every(7)]) => ({ id: from, from, amount, schedule })), ...x });
const D = (at: string, amount = 5, x: Partial<Dose> = {}): Dose => ({ id: at, updatedAt: 0, protocolId: 'p', at, amount, unit: 'mg', status: 'taken', ...x });
const V = (id: string, x: Partial<Vial> = {}): Vial => ({ id, updatedAt: 0, protocolId: 'p', amount: 10, unit: 'mg', waterMl: 1, mixedOn: '2026-12-01', useWithinDays: null, lost: 0, addedOn: '2026-12-01', ...x });
const all = (x: Partial<Data>): Data => ({ ...empty(), ...x });

describe('which step a dose belongs to', () => {
  const p = P([['2026-10-01', 2.5], ['2026-11-01', 5]]), at = (n: number, days: string[]) => stepsTaken(all({ protocols: [p], doses: [D('2026-10-01T08:00', 2.5), ...days.map((x) => D(`${x}T08:00`, n))] }), p, '2026-12-25').map((x) => [x.step.amount, x.from]);
  it('takes 4.8 mg as the 5 mg step, and two halves in one week as well', () => {
    expect(at(4.8, ['2026-11-05', '2026-11-12'])).toEqual([[2.5, '2026-10-01'], [5, '2026-11-05']]);
    expect(at(2.5, ['2026-11-05', '2026-11-08', '2026-11-12'])).toEqual([[2.5, '2026-10-01'], [5, '2026-11-05']]);
  });
  it('does not take staying on the old dose as the rise', () => expect(at(2.5, ['2026-11-05', '2026-11-12', '2026-11-19'])).toEqual([[2.5, '2026-10-01']]));
});

it('a planned rise taken the evening before is not called an overdose', () => {
  const p = P([['2026-11-30', 2.5], ['2026-12-21', 5]]), n = (slot?: string) => notices(all({ protocols: [p], doses: [D('2026-12-20T20:00', 5, { slot })] }), '2026-12-20').some((x) => x.id.startsWith('over-'));
  expect(n('2026-12-21#08:00')).toBe(false);
  expect(n()).toBe(true);
});
it('twenty minutes short of the label gap is said, a day short is stopped', () => {
  const s: Schedule = { every: 'weekdays', n: 1, days: [1, 4], times: ['08:00'] }, p = P([['2026-12-01', 2.5, s]]), c = compound('tirzepatide');
  expect(checkGap(p, '2026-12-17T08:00', [D('2026-12-14T08:20')], s, c)?.level).toBe('care');
  expect(checkGap(p, '2026-12-16T08:00', [D('2026-12-14T08:20')], s, c)?.level).toBe('stop');
});
it('a second draw that does not fit the syringe is a warning before the dose is opened', () => {
  const p = P([['2026-12-01', 5]]), x = plan(p, [V('a', { amount: 1 }), V('b', { amount: 4.5, waterMl: 3, mixedOn: '2026-12-02' })], [], 5, '2026-12-25', barrel('u100-100'));
  expect(x).toMatchObject({ warn: true });
});
it('nothing open but one sealed is something to do first', () => expect(plan(P([['2026-12-01', 5]]), [V('b', { mixedOn: null })], [], 5, '2026-12-25', barrel('u100-100'))).toMatchObject({ sealed: true, text: 'Mix a vial first' }));
it('the same drug as a shot and a pill is pointed out', () => {
  const a = P([['2026-12-01', 1]], { compoundId: 'semaglutide', name: 'Wegovy' }), b = P([['2026-12-01', 14, every(1)]], { id: 'q', compoundId: 'semaglutide', route: 'oral', name: 'Rybelsus' });
  expect(notices(all({ protocols: [a, b] }), '2026-12-25').map((x) => x.title)).toContain('Wegovy and Rybelsus are both in your plan');
});
