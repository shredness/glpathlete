import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, isDay, weekday } from '../../src/core/dates';
import { barrel, checkDraw, checkJump, draw, sayDose, waterFor } from '../../src/core/mix';
import { adherence, answered, dueOn, nextSlot, saySchedule, slots } from '../../src/core/schedule';
import { convert, num, parseNum } from '../../src/core/units';
import { goodUntil, left, supply } from '../../src/core/vials';
import { absorption, levelAt, remaining } from '../../src/core/levels';
import type { Dose, Protocol, Schedule, Vial } from '../../src/core/types';

const wk = (n: number, times = ['08:00']): Schedule => ({ every: 'days', n, days: [], times });
const P = (steps: [string, number, Schedule][], x: Partial<Protocol> = {}): Protocol => ({ id: 'p', updatedAt: 1, name: 'T', compoundId: null, route: 'injection', unit: 'mg', endDate: null, color: 0, steps: steps.map(([from, amount, schedule], i) => ({ id: String(i), from, amount, schedule })), ...x });
const D = (at: string, x: Partial<Dose> = {}): Dose => ({ id: at, updatedAt: 1, protocolId: 'p', at, status: 'taken', amount: 5, unit: 'mg', ...x });
const V = (x: Partial<Vial> = {}): Vial => ({ id: 'v', updatedAt: 1, protocolId: 'p', amount: 10, unit: 'mg', waterMl: 2, mixedOn: '2026-01-01', useWithinDays: 28, lost: 0, addedOn: '2026-01-01', ...x });

describe('dates', () => {
  it('counts calendar days across clock changes and leap days', () => {
    expect(daysBetween('2026-03-07', '2026-03-09')).toBe(2);
    expect(daysBetween('2026-10-31', '2026-11-02')).toBe(2);
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(weekday('2026-12-25')).toBe(5);
  });
  it('rejects days that do not exist', () => { expect(isDay('2026-02-30')).toBe(false); expect(isDay('2026-02-28')).toBe(true); });
});

describe('numbers people type', () => {
  it('reads decimal commas and thousands', () => {
    expect(parseNum('2,5')).toBe(2.5); expect(parseNum('1,000')).toBe(1000); expect(parseNum(' .5 ')).toBe(0.5);
    for (const bad of ['', '-1', '1e3', '2.5mg', '1.2.3', 'abc']) expect(parseNum(bad)).toBeNull();
  });
  it('never turns IU into mg', () => { expect(convert(5, 'IU', 'mg')).toBeNull(); expect(convert(250, 'mcg', 'mg')).toBe(0.25); });
  it('has no float noise', () => { expect(num(0.1 + 0.2)).toBe('0.3'); expect(num(-0.0001)).toBe('0'); });
});

describe('mixing and drawing', () => {
  const b = barrel('u100-100');
  it('works out a draw', () => {
    // 10 mg in 2 mL is 5 mg/mL, so 2.5 mg is 0.5 mL, 50 units
    expect(draw(10, 'mg', 2, 2.5, 'mg', b)).toMatchObject({ ml: 0.5, units: 50, dosesInVial: 4 });
    // 5 mg in 2 mL, 250 mcg is 0.1 mL, 10 units
    expect(draw(5, 'mg', 2, 250, 'mcg', b)!.units).toBeCloseTo(10, 9);
  });
  it('reads a U-40 barrel as U-40', () => { expect(draw(10, 'mg', 2, 2.5, 'mg', barrel('u40-100'))!.units).toBeCloseTo(20, 9); });
  it('works backwards from the mark you want', () => {
    const w = waterFor(10, 'mg', 250, 'mcg', 10, b)!;
    expect(w).toBeCloseTo(4, 9);
    expect(draw(10, 'mg', w, 250, 'mcg', b)!.units).toBeCloseTo(10, 9);
  });
  it('refuses IU against mg', () => { expect(draw(10, 'mg', 2, 2, 'IU', b)).toBeNull(); });
  it('stops a dose larger than the vial, the classic mg for mcg slip', () => {
    expect(checkDraw(draw(5, 'mg', 2, 250, 'mg', b)!, b)[0].level).toBe('stop');
  });
  it('stops a draw that does not fit the syringe', () => {
    const s = barrel('u100-30');
    expect(checkDraw(draw(10, 'mg', 2, 2.5, 'mg', s)!, s)[0].level).toBe('stop');
    const full = draw(10, 'mg', 2, 1.5, 'mg', s)!;
    expect(full.units).toBeCloseTo(30, 9);
    expect(checkDraw(full, s).filter((c) => c.level === 'stop')).toEqual([]);
  });
  it('warns on a draw too small to measure', () => { expect(checkDraw(draw(10, 'mg', 1, 0.2, 'mg', b)!, b)[0].text).toContain('50%'); });
  it('catches the tenfold error the FDA describes', () => {
    expect(checkJump(2.5, 'mg', { amount: 0.25, unit: 'mg' }, 0.25)!.level).toBe('stop');
    expect(checkJump(2500, 'mcg', { amount: 0.25, unit: 'mg' }, null)!.level).toBe('stop');
  });
  it('catches a tenfold slip made in the plan itself', () => { expect(checkJump(2.5, 'mg', { amount: 0.25, unit: 'mg' }, 2.5)!.level).toBe('stop'); });
  it('says nothing about a normal planned step up', () => {
    expect(checkJump(5, 'mg', { amount: 2.5, unit: 'mg' }, 5)).toBeNull();
    expect(checkJump(5, 'mg', { amount: 5, unit: 'mg' }, 5)).toBeNull();
    expect(checkJump(5, 'mg', null, null)).toBeNull();
  });
  it('mentions an unplanned doubling', () => { expect(checkJump(5, 'mg', { amount: 2.5, unit: 'mg' }, 2.5)!.level).toBe('care'); });
  it('says a dose every way', () => {
    expect(sayDose(250, 'mcg', draw(5, 'mg', 2, 250, 'mcg', b), b)).toBe('250 mcg = 0.25 mg = 0.1 mL = 10 units on a U-100 syringe');
  });
});

describe('schedules', () => {
  it('keeps the past when the dose changes', () => {
    const before = P([['2026-01-04', 2.5, wk(7)]]);
    const after = P([['2026-01-04', 2.5, wk(7)], ['2026-02-01', 5, wk(7)]]);
    const cut = (p: Protocol) => slots(p, '2026-01-01', '2026-01-31').map((s) => [s.key, s.step.amount]);
    expect(cut(after)).toEqual(cut(before));
    expect(slots(after, '2026-02-01', '2026-02-14').map((s) => s.step.amount)).toEqual([5, 5]);
  });
  it('alternates days without drifting onto each other', () => {
    const a = P([['2026-01-01', 1, wk(3)]]); const b = P([['2026-01-02', 1, wk(3)]]); const c = P([['2026-01-03', 1, wk(3)]]);
    const day = (p: Protocol) => slots(p, '2026-01-01', '2026-06-30').map((s) => s.day);
    const all = [...day(a), ...day(b), ...day(c)];
    expect(new Set(all).size).toBe(all.length);
  });
  it('runs cycles', () => {
    const p = P([['2026-01-01', 1, { ...wk(1), cycle: { on: 5, off: 2 } }]]);
    expect(slots(p, '2026-01-01', '2026-01-14').map((s) => s.day.slice(8))).toEqual(['01', '02', '03', '04', '05', '08', '09', '10', '11', '12']);
    expect(saySchedule(p.steps[0].schedule)).toBe('Every day, 5 days on and 2 off');
  });
  it('stops at the end date', () => { expect(slots(P([['2026-01-01', 1, wk(1)]], { endDate: '2026-01-03' }), '2026-01-01', '2026-02-01')).toHaveLength(3); });
  it('matches a dose taken a day late, by hand', () => {
    const p = P([['2026-01-04', 5, wk(7)]]);
    expect([...answered(p, [D('2026-01-12T09:00')], '2026-01-01', '2026-01-31').keys()]).toEqual(['2026-01-11#08:00']);
  });
  it('does not match one daily dose to another day', () => {
    const p = P([['2026-01-01', 5, wk(1)]]);
    expect([...answered(p, [D('2026-01-05T09:00')], '2026-01-01', '2026-01-10').keys()]).toEqual(['2026-01-05#08:00']);
  });
  it('keeps a weekly dose waiting, then asks what happened, then lets it go', () => {
    const p = P([['2026-01-04', 5, wk(7)]]);
    expect(dueOn([p], [], '2026-01-07').map((d) => d.lateDays)).toEqual([3]);
    expect(dueOn([p], [], '2026-01-09')).toMatchObject([{ lateDays: 5, missed: true }]);
    expect(dueOn([p], [], '2026-01-11').map((d) => d.lateDays)).toEqual([0]);
  });
  it('shows each due dose once', () => {
    const p = P([['2026-01-01', 1, wk(1, ['20:00', '08:00'])]]);
    const d = dueOn([p], [], '2026-01-05');
    expect(d.map((x) => x.slot.time)).toEqual(['08:00', '20:00']);
  });
  it('counts skipped apart from missed, and leaves today out', () => {
    const p = P([['2026-01-04', 5, wk(7)]]);
    const a = adherence(p, [D('2026-01-04T09:00'), D('2026-01-11T09:00', { status: 'skipped' })], '2026-01-01', '2026-02-01');
    expect(a).toEqual({ planned: 4, taken: 1, skipped: 1, missed: 2, missedRun: 2, filled: 0 });
  });
  it('finds the next open dose', () => { expect(nextSlot(P([['2026-01-04', 5, wk(7)]]), '2026-01-05', new Set(['2026-01-11#08:00']))!.day).toBe('2026-01-18'); });
});

describe('vials', () => {
  it('counts down as doses are logged, across units', () => {
    const v = V();
    expect(left(v, [D('2026-01-02T08:00', { vialId: 'v', amount: 2500, unit: 'mcg' }), D('2026-01-09T08:00', { vialId: 'v', amount: 2.5 }), D('2026-01-10T08:00', { vialId: 'v', amount: 2.5, status: 'skipped' })])).toBe(5);
  });
  it('follows a planned dose increase when working out the run-out date', () => {
    const p = P([['2026-01-04', 2.5, wk(7)], ['2026-01-18', 5, wk(7)]]);
    // 10 mg: 2.5 + 2.5 + 5, then nothing for the 25th
    expect(supply(p, [V()], [], '2026-01-04')).toMatchObject({ doses: 3, lastCovered: '2026-01-18', runsOut: '2026-01-25' });
  });
  it('lets a dose come from two vials', () => {
    const p = P([['2026-01-04', 4, wk(7)]]);
    expect(supply(p, [V({ amount: 6 }), V({ id: 'w', amount: 6, mixedOn: null })], [], '2026-01-04')!.doses).toBe(3);
  });
  it('is not fooled by ten tenths', () => { expect(supply(P([['2026-01-01', 0.1, wk(1)]]), [V({ amount: 1 })], [], '2026-01-01')!.doses).toBe(10); });
  it('uses whichever date comes first', () => { expect(goodUntil(V({ expiresOn: '2026-01-10' }))).toBe('2026-01-10'); expect(goodUntil(V())).toBe('2026-01-29'); });
});

describe('level estimate', () => {
  it('peaks where the label says and halves after that', () => {
    const at = (h: number) => remaining(h, 130, 24);
    let peak = 0;
    for (let h = 0; h < 200; h++) if (at(h) > at(peak)) peak = h;
    expect(Math.abs(peak - 24)).toBeLessThanOrEqual(1);
    expect(at(24 + 260) / at(24 + 130)).toBeCloseTo(0.5, 1);
    expect(absorption(0.01, 500)).toBeGreaterThan(0.01);
  });
  it('adds doses up and ignores skipped ones', () => {
    const one = levelAt('2026-01-02T08:00', [D('2026-01-01T08:00')], 130, 24);
    expect(levelAt('2026-01-02T08:00', [D('2026-01-01T08:00'), D('2026-01-01T08:00', { status: 'skipped' })], 130, 24)).toBe(one);
    expect(one).toBeGreaterThan(3); expect(one).toBeLessThan(5);
  });
});
