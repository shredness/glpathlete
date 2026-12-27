import { describe, expect, it } from 'vitest';
import { cycleEnd, inOrder, standing } from '../../src/core/schedule';
import type { Dose, Protocol, Schedule, Step } from '../../src/core/types';

const t = '2026-12-26';
const every = (n: number, x: Partial<Schedule> = {}): Schedule => ({ every: 'days', n, days: [], times: ['08:00'], ...x });
const p = (name: string, steps: [string, Schedule][], x: Partial<Protocol> = {}): Protocol => ({ id: name, updatedAt: 1, name, compoundId: null, route: 'injection', unit: 'mg', color: 0, endDate: null, steps: steps.map(([from, schedule], i) => ({ id: `${name}${i}`, from, amount: 1, schedule }) as Step), ...x });
const how = (x: Protocol, day = t) => { const s = standing(x, [], day); return [s.state, s.next?.day ?? null, s.again]; };

describe('where a plan stands', () => {
  it('knows the weeks off, and the day it resumes', () => {
    const x = p('A', [['2026-12-01', every(1, { cycle: { on: 20, off: 28 } })]]);
    expect(how(x, '2026-12-20')).toEqual(['running', '2026-12-20', true]);
    expect(how(x, '2026-12-21')).toEqual(['upcoming', '2027-01-18', true]);
    expect(how(x, '2027-01-18')).toEqual(['running', '2027-01-18', true]);
  });
  it('keeps a plan with short time off among the running', () => {
    expect(how(p('A', [['2026-12-21', every(1, { cycle: { on: 5, off: 2 } })]]))).toEqual(['running', '2026-12-28', true]);
    expect(how(p('W', [['2026-12-20', every(14)]]))[0]).toBe('running');
  });
  it('tells one that has not begun from one that is paused, and from one that is over', () => {
    expect(how(p('A', [['2027-01-05', every(7)]]))).toEqual(['upcoming', '2027-01-05', false]);
    expect(how(p('B', [['2026-11-01', every(1)]], { pauses: [{ from: '2026-12-10', to: '2027-01-09' }] }))).toEqual(['upcoming', '2027-01-10', true]);
    expect(how(p('C', [['2026-11-01', every(1)]], { endDate: '2026-12-25' }))[0]).toBe('stopped');
    // it ends before its weeks off do
    expect(how(p('D', [['2026-12-01', every(1, { cycle: { on: 20, off: 28 } })]], { endDate: '2027-01-02' }))[0]).toBe('stopped');
    expect(how(p('E', [['2026-12-01', every(1, { every: 'asNeeded' })]]))).toEqual(['running', null, true]);
  });
});
it('lists what is running by the next dose, then what is upcoming, then what is over', () => {
  const all = [
    p('Over early', [['2026-01-01', every(1)]], { endDate: '2026-03-01' }), p('Starts later', [['2027-02-01', every(1)]]), p('Weekly', [['2026-12-24', every(7)]]),
    p('Off until January', [['2026-12-01', every(1, { cycle: { on: 20, off: 28 } })]]), p('Evening', [['2026-12-01', every(1, { times: ['21:00'] })]]), p('Needed', [['2026-12-01', every(1, { every: 'asNeeded' })]]),
    p('Over lately', [['2026-01-01', every(1)]], { endDate: '2026-12-20' }), p('Morning', [['2026-12-01', every(1)]]), p('Gone', [['2026-12-01', every(1)]], { deleted: true }),
  ];
  const names = (doses: Dose[] = []) => inOrder(all, doses, t).map((x) => x.p.name);
  expect(names()).toEqual(['Morning', 'Evening', 'Weekly', 'Needed', 'Off until January', 'Starts later', 'Over lately', 'Over early']);
  // once this morning's is ticked, the evening one is next
  expect(names([{ id: 'd', updatedAt: 1, protocolId: 'Morning', at: `${t}T08:05`, slot: `${t}#08:00`, amount: 1, unit: 'mg', status: 'taken' }]).slice(0, 2)).toEqual(['Evening', 'Morning']);
});

describe('when a cycle ends', () => {
  const on = (x: Protocol, day = t) => { const e = cycleEnd(x, day); return e && [e.day, e.plan]; }, c = (n: number, off: number) => every(1, { cycle: { on: n, off } });
  it('is the last day on, in every round, and nothing in the days off', () => {
    const x = p('A', [['2026-12-01', c(20, 28)]]);
    expect([on(x, '2026-12-01'), on(x, '2026-12-20'), on(x, '2026-12-21'), on(x, '2027-01-18'), on(x, '2026-11-30')]).toEqual([['2026-12-20', false], ['2026-12-20', false], null, ['2027-02-06', false], null]);
  });
  it('is not there for a plan that goes on, or one with only weekends off', () => {
    expect([on(p('A', [['2026-12-01', every(7)]])), on(p('B', [['2026-12-01', c(5, 2)]])), on(p('C', [['2026-12-01', every(1, { every: 'asNeeded' })]]))]).toEqual([null, null, null]);
  });
  it('comes sooner with a planned stop, and says when it is the plan that ends', () => {
    expect(on(p('A', [['2026-12-20', c(28, 28)]], { endDate: '2027-01-02' }))).toEqual(['2027-01-02', false]);
    expect(on(p('B', [['2026-12-20', every(7)]], { endDate: '2027-01-02' }))).toEqual(['2027-01-02', true]);
  });
  it('is carried through a dose change, and moves when the change brings another cycle', () => {
    expect(on(p('A', [['2026-12-20', c(28, 28)], ['2027-01-01', c(28, 28)]]))).toEqual(['2027-01-16', false]);
    expect(on(p('B', [['2026-12-20', c(28, 28)], ['2027-01-01', c(10, 28)]]))).toEqual(['2027-01-10', false]);
    expect(on(p('C', [['2026-12-20', c(28, 28)], ['2027-01-01', every(1)]]))).toBeNull();
  });
});
