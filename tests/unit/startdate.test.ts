import { describe, expect, it } from 'vitest';
import { moveCycle, movePauses, nextSlot, pausesOf, runDays, slots, standing } from '../../src/core/schedule';
import type { Protocol, Schedule } from '../../src/core/types';

describe('correcting the day a step starts', () => {
  const gap = [{ from: '2026-10-01', to: '2027-10-31' }];
  it('ends the pause before it on the new day, earlier or later', () => {
    expect(movePauses(gap, '2027-11-01', '2026-11-01')).toEqual([{ from: '2026-10-01', to: '2026-10-31' }]);
    expect(movePauses(gap, '2027-11-01', '2027-11-10')).toEqual([{ from: '2026-10-01', to: '2027-11-09' }]);
  });
  it('drops a pause with no days left in it', () => expect(movePauses(gap, '2027-11-01', '2026-10-01')).toEqual([]));
  it('ends another pause that the new day falls inside, and leaves the rest', () => {
    const two = [{ from: '2026-01-01', to: '2026-01-31' }, { from: '2026-05-01', to: '2026-05-31' }];
    expect(movePauses(two, '2026-08-01', '2026-05-10')).toEqual([two[0], { from: '2026-05-01', to: '2026-05-09' }]);
    expect(movePauses(two, '2026-08-01', '2026-07-01')).toEqual(two);
    expect(movePauses(undefined, '2026-08-01', '2026-07-01')).toBeUndefined();
  });
  it('moves days on and off that were counted from the old day, and no others', () => {
    const s = (from?: string) => ({ every: 'days' as const, n: 1, days: [], times: ['08:00'], cycle: { on: 28, off: 28, ...(from ? { from } : {}) } });
    expect(moveCycle(s('2027-11-01'), '2027-11-01', '2026-11-01')).toEqual(s('2026-11-01'));
    expect(moveCycle(s('2026-03-01'), '2027-11-01', '2026-11-01')).toEqual(s('2026-03-01'));
    expect(moveCycle(s(), '2027-11-01', '2026-11-01')).toEqual(s());
  });
});

describe('a step that begins inside a pause', () => {
  const s = (x: Partial<Schedule> = {}): Schedule => ({ every: 'days', n: 1, days: [], times: ['08:00'], ...x });
  const plan = (from: [string, Schedule][], pauses: Protocol['pauses']): Protocol => ({ id: 'p', updatedAt: 1, name: 'Testpeptide', compoundId: null, route: 'injection', unit: 'mg', color: 0, endDate: null, pauses, steps: from.map(([d, schedule]) => ({ id: d, from: d, amount: 1, schedule })) });
  const p = plan([['2026-03-01', s()], ['2026-07-10', s({ cycle: { on: 28, off: 300 } })], ['2027-01-05', s()]], [{ from: '2026-04-01', to: '2027-01-04' }]);
  it('is due from its own day, and the break before it holds', () => {
    expect(nextSlot(p, '2026-04-08', new Set())?.day).toBe('2026-07-10');
    expect(standing(p, [], '2026-04-08')).toMatchObject({ state: 'upcoming', next: { day: '2026-07-10' }, again: true });
    expect(slots(p, '2026-04-01', '2027-01-04')).toHaveLength(28);
    expect(runDays(p, '2026-07-10', '2027-01-05')).toBeGreaterThan(0);
  });
  it('leaves the time before anything was logged as it is, and a pause with no step in it', () => {
    const early = plan([['2026-01-01', s()], ['2026-02-01', s()]], [{ from: '2026-01-01', to: '2026-02-20' }]);
    expect(pausesOf(early)).toEqual(early.pauses);
    expect(slots(early, '2026-01-01', '2026-02-22')).toHaveLength(2);
    const plain = plan([['2026-01-01', s()], ['2026-06-01', s()]], [{ from: '2026-03-01', to: '2026-05-31' }]);
    expect(pausesOf(plain)).toEqual(plain.pauses);
  });
  it('goes on after the first days on of a run in cycles, so the next run is the next one planned', () => {
    const c = (from?: string) => s({ cycle: { on: 28, off: 100, ...(from ? { from } : {}) } });
    const q = plan([['2026-03-01', s()], ['2026-07-10', c()], ['2027-01-05', c('2027-01-05')]], [{ from: '2026-04-01', to: '2027-01-04' }]);
    expect(pausesOf(q)).toEqual([{ from: '2026-04-01', to: '2026-07-09' }, { from: '2026-08-07', to: '2027-01-04' }]);
    const days = slots(q, '2026-04-01', '2027-02-28').map((x) => x.day);
    expect([days[0], days[27], days[28], days.at(-1), days.length]).toEqual(['2026-07-10', '2026-08-06', '2027-01-05', '2027-02-01', 56]);
    expect(runDays(q, '2026-07-10', '2027-01-05')).toBe(28);
  });
  it('ends for good when the step inside it has no weeks off', () => {
    const q = plan([['2026-03-01', s()], ['2026-07-10', s({ cycle: { on: 5, off: 2 } })]], [{ from: '2026-04-01', to: '2027-01-04' }]);
    expect(pausesOf(q)).toEqual([{ from: '2026-04-01', to: '2026-07-09' }]);
  });
});
