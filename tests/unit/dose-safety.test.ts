import { describe, expect, it } from 'vitest';
import { compound } from '../../src/core/compounds';
import { checkGap, checkSize, lateness } from '../../src/core/mix';
import { answered, dueOn, matchSlot, offRhythm, runDays, slots, stepNear } from '../../src/core/schedule';
import type { Dose, Protocol, Schedule, Vial } from '../../src/core/types';
import { ambiguous, parseNum } from '../../src/core/units';
import { currentVial, left, pickVial, supply } from '../../src/core/vials';

const weekly: Schedule = { every: 'days', n: 7, days: [], times: ['20:00'] };
const P = (steps: [string, number, Schedule?][], x: Partial<Protocol> = {}): Protocol => ({ id: 'p', updatedAt: 0, name: 'T', compoundId: 'tirzepatide', route: 'injection', unit: 'mg', color: 0, endDate: null, steps: steps.map(([from, amount, schedule = weekly]) => ({ id: from, from, amount, schedule })), ...x });
const D = (at: string, amount = 5, x: Partial<Dose> = {}): Dose => ({ id: at, updatedAt: 0, protocolId: 'p', at, amount, unit: 'mg', status: 'taken', ...x });
const V = (id: string, x: Partial<Vial> = {}): Vial => ({ id, updatedAt: 0, protocolId: 'p', amount: 10, unit: 'mg', waterMl: 1, mixedOn: '2026-01-01', useWithinDays: 28, lost: 0, addedOn: '2026-01-01', ...x });

describe('typed numbers', () => {
  it('reads a decimal comma as a decimal', () => { expect(parseNum('0,250')).toBe(0.25); expect(parseNum('0,125')).toBe(0.125); expect(parseNum('2,5')).toBe(2.5); });
  it('knows when it cannot tell', () => { expect(ambiguous('2,500')).toBe(true); expect(ambiguous('0,250')).toBe(false); expect(ambiguous('12,5')).toBe(false); });
});
describe('unit slips with no history', () => {
  it('stops mg typed for mcg', () => {
    expect(checkSize(250, 'mg', compound('semaglutide'))?.level).toBe('stop');
    expect(checkSize(250, 'mg', compound('bpc-157'))?.level).toBe('stop');
  });
  it('leaves every labelled dose alone', () => { for (const [c, a] of [['semaglutide', 0.25], ['semaglutide', 7.2], ['tirzepatide', 15], ['liraglutide', 3]] as const) expect(checkSize(a, 'mg', compound(c))).toBeNull(); });
});
describe('doses too close together', () => {
  const p = P([['2026-01-01', 10]]), s = p.steps[0].schedule, c = compound('tirzepatide');
  it('stops one inside the label minimum, across midnight too', () => {
    expect(checkGap(p, '2026-01-02T20:00', [D('2026-01-01T20:00')], s, c)?.level).toBe('stop');
    expect(checkGap(p, '2026-01-02T00:10', [D('2026-01-01T23:50')], s, c)?.level).toBe('stop');
  });
  it('is quiet about an ordinary week, or a day early', () => { for (const at of ['2026-01-08T20:00', '2026-01-07T09:00']) expect(checkGap(p, at, [D('2026-01-01T20:00')], s, c)).toBeNull(); });
});
describe('which planned dose a logged one answers', () => {
  const p = P([['2026-01-04', 5]]);
  it('goes to the missed one, not the next, when four days late', () => { expect(matchSlot(p, [D('2026-01-04T20:00', 5, { slot: '2026-01-04#20:00' })], '2026-01-15T09:00')).toBe('2026-01-11#20:00'); });
  it('goes to the old day when backfilled', () => { expect(matchSlot(p, [], '2026-01-04T20:00')).toBe('2026-01-04#20:00'); });
  it('counts one taken a day early', () => { expect(matchSlot(p, [D('2026-01-04T20:00', 5, { slot: '2026-01-04#20:00' })], '2026-01-10T20:00')).toBe('2026-01-11#20:00'); });
});
describe('plans that stop, wait or change', () => {
  it('fills in the first step before the plan starts, never the last', () => { expect(stepNear(P([['2026-02-01', 2.5], ['2026-03-01', 7.5]]), '2026-01-20').amount).toBe(2.5); });
  it('fills in the step it stopped on, not one never reached', () => { expect(stepNear(P([['2026-01-01', 2.5], ['2026-03-01', 5]], { endDate: '2026-02-01' }), '2026-02-10').amount).toBe(2.5); });
  it('stops asking once stopped', () => { expect(dueOn([P([['2026-01-01', 5]], { endDate: '2026-01-09' })], [D('2026-01-01T20:00')], '2026-01-10')).toEqual([]); });
  it('plans nothing during a pause', () => { expect(slots(P([['2026-01-01', 5]], { pauses: [{ from: '2026-01-05', to: '2026-01-20' }] }), '2026-01-01', '2026-01-31').map((s) => s.day)).toEqual(['2026-01-01', '2026-01-22', '2026-01-29']); });
  it('keeps days on and off going through a dose change', () => {
    const c: Schedule = { every: 'days', n: 1, days: [], times: ['08:00'], cycle: { on: 5, off: 2 } };
    expect(slots(P([['2026-01-01', 1, c], ['2026-01-05', 2, c]]), '2026-01-01', '2026-01-10').map((s) => s.day.slice(8))).toEqual(['01', '02', '03', '04', '05', '08', '09', '10']);
  });
});
describe('vials', () => {
  it('does not count what will be past its date', () => {
    const s = supply(P([['2026-01-01', 0.25]]), [V('a')], [], '2026-01-01')!;
    expect(s.doses).toBe(5); expect(s.wasted).toBe(true);
  });
  it('gives each sealed vial its own clock', () => { expect(supply(P([['2026-01-01', 0.25]]), [V('a'), V('b', { mixedOn: null, waterMl: null })], [], '2026-01-01')!.doses).toBe(10); });
  it('prefers one in date', () => { expect(currentVial(P([['2026-01-01', 1]]), [V('old'), V('new', { mixedOn: '2026-02-01' })], [], '2026-02-02')!.id).toBe('new'); });
  it('takes a split dose out of both', () => {
    const d = [D('2026-01-10T20:00', 7.5, { vialId: 'a', split: { vialId: 'b', amount: 5 } })];
    expect(left(V('a'), d)).toBe(7.5); expect(left(V('b'), d)).toBe(5);
  });
});

describe('found by people using it', () => {
  const twice: Schedule = { every: 'days', n: 1, days: [], times: ['08:00', '20:00'] };
  it('gives a dose after midnight to last night, not to this morning', () => {
    const p = P([['2026-02-01', 1, twice]]), am = D('2026-02-01T08:00', 1, { slot: '2026-02-01#08:00' });
    expect(dueOn([p], [am], '2026-02-02', '00:30').map((x) => x.slot.key)).toEqual(['2026-02-01#20:00', '2026-02-02#08:00', '2026-02-02#20:00']);
    expect(matchSlot(p, [am], '2026-02-02T00:30')).toBe('2026-02-01#20:00');
    expect(matchSlot(p, [am], '2026-02-02T07:00')).toBe('2026-02-02#08:00');
    expect(dueOn([p], [am], '2026-02-02', '09:00').map((x) => x.slot.key)).toEqual(['2026-02-02#08:00', '2026-02-02#20:00']);
  });
  it('keeps tonight open when a morning dose was logged and the time then moved', () => {
    const now: Schedule = { ...twice, times: ['20:00'] };
    const p = P([['2026-01-01', 1, twice], ['2026-02-02', 1, now]]);
    expect(answered(p, [D('2026-02-02T08:05', 1, { slot: '2026-02-02#08:00' })], '2026-02-02', '2026-02-02').has('2026-02-02#20:00')).toBe(false);
  });
  it('lets a waiting dose go once a new step has begun', () => {
    const p = P([['2026-02-03', 1], ['2026-02-19', 1]]);
    expect(dueOn([p], [D('2026-02-10T20:00', 1)], '2026-02-19').map((x) => x.slot.day)).toEqual(['2026-02-19']);
  });
  it('starts a new cycle only when told to', () => {
    const c: Schedule = { every: 'days', n: 1, days: [], times: ['08:00'], cycle: { on: 5, off: 2 } };
    const old = P([['2026-01-01', 1, c], ['2026-01-06', 1, c]]);
    expect(slots(old, '2026-01-06', '2026-01-07')).toEqual([]);
    const p = { ...old, steps: old.steps.map((s, i) => (i ? { ...s, newCycle: true } : s)) };
    expect(slots(p, '2026-01-06', '2026-01-12')).toHaveLength(5);
  });
  it('leaves a pause out of how long a step ran', () => { expect(runDays(P([['2026-02-01', 1]], { pauses: [{ from: '2026-02-17', to: '2026-04-04' }] }), '2026-02-01', '2026-04-05')).toBe(16); });
  it('notices a new step that moves shot day', () => {
    const prev = P([['2026-12-07', 2.5]]).steps[0];
    expect(offRhythm(prev, '2027-01-01', weekly)).toEqual({ was: '2026-12-28', fits: '2027-01-04' });
    expect(offRhythm(prev, '2027-01-04', weekly)).toBeNull();
  });
  it('never works out a draw for a vial that cannot cover the dose', () => {
    const p = P([['2026-01-01', 5]]), taken = [D('2026-01-01T20:00', 7.5, { vialId: 'old' })];
    const strong = V('new', { amount: 20, mixedOn: '2026-01-08' });
    expect(pickVial(p, [V('old'), strong], taken, 5, '2026-01-08')).toMatchObject({ vial: { id: 'new' }, enough: true, several: true });
    expect(pickVial(p, [V('old')], taken, 5, '2026-01-08')).toMatchObject({ vial: { id: 'old' }, first: 2.5, enough: false, second: null });
    expect(pickVial(p, [V('old'), V('b', { amount: 4 })], taken, 5, '2026-01-08')).toMatchObject({ first: 2.5, second: { id: 'b' }, enough: true });
  });
  it('counts a label gap in hours and says when it is over', () => {
    const p = P([['2026-12-07', 2.5]]), c = compound('tirzepatide');
    const g = checkGap(p, '2026-12-21T08:05', [D('2026-12-18T19:30', 2.5)], weekly, c)!;
    expect(g).toMatchObject({ level: 'stop', about: 'time', clear: '2026-12-21T19:30' }); expect(g.text).toContain('60 hours before'); expect(g.text).toContain('72 hours');
  });
  it('knows the hour a label closes on a late dose', () => {
    expect(lateness('2026-12-14T08:00', '2026-12-21T08:00', '2026-12-18T19:30', compound('tirzepatide'))).toMatchObject({ closes: '2026-12-18T08:00', past: true });
    expect(lateness('2026-12-14T08:00', '2026-12-21T08:00', '2026-12-18T19:30', compound('semaglutide'))).toMatchObject({ closes: '2026-12-19T08:00', past: false });
    expect(lateness('2026-12-14T08:00', '2026-12-21T08:00', '2026-12-18T19:30', compound('retatrutide'))).toMatchObject({ closes: null, past: false });
  });
});
