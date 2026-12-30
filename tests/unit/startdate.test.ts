import { describe, expect, it } from 'vitest';
import { moveCycle, movePauses } from '../../src/core/schedule';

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
