import { describe, expect, it } from 'vitest';
import { addDays } from '../../src/core/dates';
import { compoundOf, importDoses, isDoseLog, readAmount, rhythm } from '../../src/core/doselog';
import { parseCsv } from '../../src/core/csv';
import { adherence } from '../../src/core/schedule';
import type { Dose, Protocol } from '../../src/core/types';

const t0 = '2026-08-03', today = '2026-10-20';
const csv = (...r: string[]) => r.join('\n');
const weekly = (n: number, f: (i: number) => string) => csv('Date,Medication,Dose,Injection Site', ...Array.from({ length: n }, (_, i) => `${addDays(t0, i * 7)} 08:15,${f(i)}`));

describe('reading an amount', () => {
  it('takes the unit from the cell, the column or its neighbour, and never guesses', () => {
    expect(readAmount('2.5 mg')).toEqual({ v: 2.5, unit: 'mg' });
    expect(readAmount('250mcg')).toEqual({ v: 250, unit: 'mcg' });
    expect(readAmount('2,5', 'dose_mg')).toEqual({ v: 2.5, unit: 'mg' });
    expect(readAmount('4', 'amount', 'IU')).toEqual({ v: 4, unit: 'IU' });
    expect(readAmount('10', 'dose')).toBeNull();
    expect(readAmount('10 units', 'dose')).toBeNull();
  });
  it('knows a brand from the compound in it, and leaves a blend of two alone', () => {
    expect(compoundOf('Zepbound KwikPen')?.id).toBe('tirzepatide');
    expect(compoundOf('BPC-157')?.id).toBe('bpc-157');
    expect(compoundOf('BPC-157 / TB-500')).toBeNull();
    expect(compoundOf('Glow')).toBeNull();
  });
});

describe('a dose log from another app', () => {
  const file = weekly(12, (i) => `Zepbound,${i < 4 ? 2.5 : 5} mg,${i % 2 ? 'Left thigh' : 'Abdomen lower right'}`);
  const got = importDoses(file, [], [], today, 1);
  it('becomes one peptide with its steps and its rhythm', () => {
    expect(got.protocols).toHaveLength(1);
    expect(got.protocols[0]).toMatchObject({ name: 'Tirzepatide', compoundId: 'tirzepatide', unit: 'mg', endDate: null });
    expect(got.protocols[0].steps.map((s) => [s.from, s.amount])).toEqual([[t0, 2.5], [addDays(t0, 28), 5]]);
    expect(got.protocols[0].steps[0].schedule).toMatchObject({ every: 'days', n: 7, times: ['08:15'] });
    expect(got.doses).toHaveLength(12); expect(got.doses[1].site).toBe('thigh-l'); expect(got.doses[0].site).toBe('belly-lr');
  });
  it('leaves no dose marked as missed that was taken', () => {
    expect(adherence(got.protocols[0], got.doses, t0, today)).toMatchObject({ planned: 12, taken: 12, missed: 0 });
  });
  it('changes nothing the second time', () => {
    const again = importDoses(file, got.protocols, got.doses, today, 2);
    expect(again.doses).toHaveLength(0); expect(again.protocols).toHaveLength(0);
  });
  it('is ended where the list ends, if that was long ago', () => {
    expect(importDoses(file, [], [], '2027-03-01', 1).protocols[0].endDate).toBe(addDays(t0, 77));
  });
  it('goes in front of a plan already here, and does not double a dose in both', () => {
    const p = { ...got.protocols[0], id: 'mine', steps: [{ ...got.protocols[0].steps[1], from: addDays(t0, 70) }] } as Protocol;
    const mine: Dose[] = [{ id: 'x', updatedAt: 0, protocolId: 'mine', at: `${addDays(t0, 70)}T08:40`, status: 'taken', amount: 5, unit: 'mg' }];
    const r = importDoses(file, [p], mine, today, 2);
    expect(r.joined).toEqual(['Tirzepatide']);
    expect(r.doses).toHaveLength(11); expect(r.doses.every((d) => d.protocolId === 'mine')).toBe(true);
    expect(r.protocols[0].steps.map((s) => s.amount)).toEqual([2.5, 5, 5]);
  });
});

it('asks which way round the dates are when nothing in the file says', () => {
  const f = csv('date,peptide,dose_mg', '03/04/2026,Semaglutide,0.25', '10/04/2026,Semaglutide,0.25');
  expect(importDoses(f, [], [], today, 1).doses).toHaveLength(0);
  expect(importDoses(f, [], [], today, 1, 'dmy').doses.map((d) => d.at.slice(0, 10))).toEqual(['2026-04-03', '2026-04-10']);
});
it('makes up no plan from doses with no rhythm', () => {
  expect(rhythm(['2026-01-01T08:00', '2026-01-04T08:00', '2026-01-19T08:00', '2026-01-21T08:00']).every).toBe('asNeeded');
  expect(rhythm(['2026-01-01T08:00', '2026-01-02T08:00', '2026-01-03T20:00', '2026-01-05T08:00'])).toMatchObject({ every: 'days', n: 1 });
});
it('keeps a one-off amount as a dose and not as a step', () => {
  const r = importDoses(weekly(8, (i) => `Semaglutide,${i === 4 ? 0.5 : 1} mg,`), [], [], today, 1);
  expect(r.protocols[0].steps).toHaveLength(1); expect(r.doses[4].amount).toBe(0.5);
});
it('reads back this app’s own doses file, reasons and reactions included', () => {
  const f = csv('date,time,peptide,status,amount,unit,site,reason,note,vial,batch,second_vial_amount,spot_reacted', '2026-08-03,08:00,Tirzepatide,taken,2.5,mg,Left thigh,,,,,,yes', '2026-08-10,08:00,Tirzepatide,skipped,2.5,mg,,Unwell,,,,,', '2026-08-17,08:00,Tirzepatide,taken,2.5,mg,,,note,,,,');
  const r = importDoses(f, [], [], '2026-08-20', 1);
  expect(r.doses.map((d) => [d.status, d.reason, d.reacted])).toEqual([['taken', undefined, true], ['skipped', 'Unwell', undefined], ['taken', undefined, undefined]]);
});
it('does not take a workout or a weight file for doses', () => {
  expect(isDoseLog(parseCsv('date,weight\n2026-01-01,80'))).toBe(false);
  expect(isDoseLog(parseCsv('Date,Workout Name,Exercise Name,Weight,Reps\n'))).toBe(false);
});
