import { describe, expect, it } from 'vitest';
import { compound } from '../../src/core/compounds';
import { barrel, checkGap, checkJump } from '../../src/core/mix';
import { alongside, needsMix, plan, portion, vialName } from '../../src/core/portion';
import { answered, dueOn, isWeekly, kin, lastTaken, matchSlot, minGapHours } from '../../src/core/schedule';
import type { Dose, Protocol, Schedule, Vial } from '../../src/core/types';
import { showDose } from '../../src/core/units';
import { pickVial, supply } from '../../src/core/vials';

const every = (n: number, ...times: string[]): Schedule => ({ every: 'days', n, days: [], times: times.length ? times : ['08:00'] });
const P = (steps: [string, number, Schedule?][], x: Partial<Protocol> = {}): Protocol => ({ id: 'p', updatedAt: 0, name: 'T', compoundId: 'tirzepatide', route: 'injection', unit: 'mg', color: 0, endDate: null, steps: steps.map(([from, amount, schedule = every(7)]) => ({ id: from, from, amount, schedule })), ...x });
const D = (at: string, amount = 5, x: Partial<Dose> = {}): Dose => ({ id: at, updatedAt: 0, protocolId: 'p', at, amount, unit: 'mg', status: 'taken', ...x });
const V = (id: string, x: Partial<Vial> = {}): Vial => ({ id, updatedAt: 0, protocolId: 'p', amount: 10, unit: 'mg', waterMl: 1, mixedOn: '2026-01-01', useWithinDays: null, lost: 0, addedOn: '2026-01-01', ...x });
const U100 = barrel('u100-100');

describe('the same drug in two entries', () => {
  const a = P([['2026-01-01', 5]]), b = P([['2026-01-01', 5]], { id: 'q', name: 'Zepbound pens' }), other = P([['2026-01-01', 1]], { id: 'r', compoundId: 'semaglutide' });
  it('counts a dose of one as a dose of the other', () => {
    const same = kin(a, [a, b, other]), doses = [D('2026-01-08T08:00', 5, { protocolId: 'q' })];
    expect([...same].sort()).toEqual(['p', 'q']);
    expect(checkGap(a, '2026-01-09T08:00', doses, a.steps[0].schedule, compound('tirzepatide'), same)?.level).toBe('stop');
    expect(lastTaken(a, doses, undefined, same)?.protocolId).toBe('q');
  });
  it('goes by the name when the compound is not one described here', () => {
    const x = P([['2026-01-01', 1]], { id: 'x', compoundId: null, name: 'My blend' }), y = P([['2026-01-01', 1]], { id: 'y', compoundId: null, name: 'my blend ' }), z = P([['2026-01-01', 1]], { id: 'z', compoundId: null, name: 'Another' });
    expect([...kin(x, [x, y, z])].sort()).toEqual(['x', 'y']);
  });
});
describe('answering planned doses', () => {
  it('does not ask again when the time of a dose already taken is corrected', () => {
    const p = P([['2026-01-01', 1, every(1, '20:00')]]);
    expect(dueOn([p], [D('2026-01-05T08:02', 1, { slot: '2026-01-05#08:00' })], '2026-01-05', '12:00').every((x) => x.dose)).toBe(true);
  });
  it('lets a dose taken after all replace the skip', () => {
    const p = P([['2026-01-01', 1, every(1)]]), skip = D('2026-01-05T08:10', 1, { status: 'skipped', slot: '2026-01-05#08:00' });
    const slot = matchSlot(p, [skip], '2026-01-05T13:00');
    expect(slot).toBe('2026-01-05#08:00');
    expect(answered(p, [skip, D('2026-01-05T13:00', 1, { slot })], '2026-01-05', '2026-01-05').get(slot!)?.status).toBe('taken');
  });
  it('does not let a fortnightly dose taken late swallow the next one', () => {
    const p = P([['2026-01-01', 1, every(14)]]);
    expect(matchSlot(p, [], '2026-01-09T08:00')).toBeUndefined();
  });
});
describe('how far apart', () => {
  it('knows Monday and Tuesday are a day apart', () => {
    const s: Schedule = { every: 'weekdays', n: 1, days: [1, 2], times: ['08:00'] };
    expect(minGapHours(s)).toBe(24);
    expect(checkGap(P([['2026-01-01', 1, s]], { compoundId: null }), '2026-01-06T08:00', [D('2026-01-05T08:00', 1)], s, null)).toBeNull();
    expect(minGapHours(every(1, '08:00', '20:00'))).toBe(12);
    expect(minGapHours(every(1, '08:00', '10:00'))).toBe(2);
  });
  it('counts real hours across time zones', () => {
    const p = P([['2026-01-01', 5]]), here = -new Date(2026, 0, 4, 12).getTimezoneOffset();
    // taken twelve hours east: the clock says 78 hours, the body has had 90
    const d = D('2026-01-01T06:00', 5, { off: here + 720 });
    expect(checkGap(p, '2026-01-04T00:00', [d], p.steps[0].schedule, compound('tirzepatide'))?.level).not.toBe('stop');
    // and twelve hours west: the clock says 78, it has been 66
    expect(checkGap(p, '2026-01-04T12:00', [D('2026-01-01T06:00', 5, { off: here - 720 })], p.steps[0].schedule, compound('tirzepatide'))?.level).toBe('stop');
  });
  it('shows label advice for a weekly shot only', () => { expect(isWeekly(every(7))).toBe(true); expect(isWeekly(every(14))).toBe(false); expect(isWeekly(every(1))).toBe(false); });
});
it('stops an overdose the second time too', () => {
  expect(checkJump(50, 'mg', { amount: 50, unit: 'mg' }, 5)?.level).toBe('stop');
  expect(checkJump(5, 'mg', { amount: 5, unit: 'mg' }, 5)).toBeNull();
  expect(checkJump(5, 'mg', { amount: 2.5, unit: 'mg' }, 5)).toBeNull();
});
describe('pens', () => {
  const pen = (id: string, each: number, n = 4, x: Partial<Vial> = {}) => V(id, { pen: 'single', each, amount: each * n, waterMl: null, ...x });
  const p = P([['2026-01-01', 2.5], ['2026-01-29', 5]]);
  it('uses one pen a dose and never two small ones for a big one', () => {
    expect(plan(p, [pen('a', 2.5)], [], 2.5, '2026-01-02', U100).text).toBe('Use 1 pen');
    expect(pickVial(p, [pen('a', 2.5)], [], 5, '2026-01-29').vial).toBeNull();
    expect(plan(p, [pen('a', 2.5)], [], 5, '2026-01-29', U100)).toMatchObject({ warn: true, text: 'No 5 mg pens in your stock' });
    expect(pickVial(p, [pen('a', 2.5), pen('b', 5)], [], 5, '2026-01-29').vial?.id).toBe('b');
  });
  it('runs out by strength', () => {
    expect(supply(p, [pen('a', 2.5, 8)], [], '2026-01-01')).toMatchObject({ doses: 4, runsOut: '2026-01-29' });
    expect(supply(p, [pen('a', 2.5, 4), pen('b', 5, 4)], [], '2026-01-01')).toMatchObject({ doses: 8 });
  });
  it('says what to do with a pen that is set to the dose', () => {
    const v = V('d', { pen: 'dial', amount: 2, waterMl: null });
    expect(portion(v, 0.5, 'mg', 'injection', U100)?.say).toBe('Set the pen to 0.5 mg');
    expect(vialName(v, '2026-01-01')).toBe('2 mg pen, opened today');
    expect(vialName(pen('a', 2.5), '2026-01-01')).toBe('2.5 mg pens');
  });
  it('needs no water, and neither does a ready-made liquid', () => {
    expect(needsMix('injection', pen('a', 2.5))).toBe(false);
    expect(needsMix('injection', V('r', { ready: true, mixedOn: null }))).toBe(false);
    expect(needsMix('injection', V('s', { waterMl: null, mixedOn: null }))).toBe(true);
  });
});
it('says so when a draw does not fit the syringe', () => {
  const r = plan(P([['2026-01-01', 5]]), [V('v', { waterMl: 3 })], [], 5, '2026-01-02', U100);
  expect(r.warn).toBe(true); expect(r.text).toContain('more than your syringe holds');
});
it('does not call a sliver of a capsule none', () => { expect(portion(V('c', { each: 10, amount: 300, waterMl: null }), 0.25, 'mg', 'oral', U100)).toMatchObject({ count: 0.025, note: expect.any(String) }); });
it('keeps small amounts whole when it writes them', () => { expect(showDose(0.0625, 'mg')).toBe('0.0625 mg'); expect(showDose(0.125, 'IU')).toBe('0.125 IU'); });
it('works out the rest of a blend from the part each vial gave', () => { expect(alongside(V('b', { blend: [{ name: 'X', amount: 5, unit: 'mg' }] }), 2, 'mg')).toEqual([{ name: 'X', amount: 1, unit: 'mg' }]); });
