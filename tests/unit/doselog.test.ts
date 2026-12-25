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

describe('what a messy file must not do', () => {
  const one = (head: string, ...rows: string[]) => importDoses(csv(head, ...rows), [], [], today, 1);
  it('believes the unit nearest the number', () => {
    for (const x of ['10 units', '0.5 mL', '1 g', '2,500']) expect(readAmount(x, 'Dose (mg)')).toBeNull();
    expect(readAmount('10', 'Dose (mg)', 'units')).toBeNull();
    expect(readAmount('10', 'Dose (mg)', 'mcg')).toEqual({ v: 10, unit: 'mcg' });
  });
  it('tells look-alike names apart', () => {
    const is = (n: string) => compoundOf(n)?.id ?? null;
    expect([is('CJC-1295 no DAC'), is('CJC-1295 w/o DAC'), is('CJC-1295 with DAC'), is('CJC-1295')]).toEqual(['cjc-1295', 'cjc-1295', 'cjc-1295-dac', null]);
    expect([is('HGH Frag 176-191'), is('HGH'), is('GLOW (GHK-Cu/BPC/TB)'), is('Ipamorelin + GHRP-2'), is('CJC-1295 / Ipamorelin')]).toEqual(['aod-9604', 'hgh', null, null, null]);
    expect([is('CagriSema'), is('Glemway'), is('Semaglutide, compounded'), is('Tirzepatide + B12'), is('Tirzepatide 10 mg/mL')]).toEqual(['cagrisema', 'cagrisema', 'semaglutide', 'tirzepatide', 'tirzepatide']);
  });
  it('does not take the shot number for the dose', () => {
    expect(one('Dose #,Date,Medication,Dosage,Unit', '1,2026-08-03,Zepbound,2.5,mg', '2,2026-08-10,Zepbound,2.5,mg').doses.map((d) => d.amount)).toEqual([2.5, 2.5]);
  });
  it('does not take a planned or refused dose for one taken', () => {
    const r = one('date,peptide,dose_mg,status', '2026-08-03,Zepbound,2.5,Taken', '2026-08-10,Zepbound,2.5,Not taken', '2026-08-17,Zepbound,2.5,Pending');
    expect(r.doses.map((d) => d.status)).toEqual(['taken', 'skipped']); expect(r.skipped[0].why).toBe('Planned, not taken');
    expect(one('date,peptide,dose_mg,taken', '2026-08-03,Zepbound,2.5,Yes', '2026-08-10,Zepbound,2.5,No').doses.map((d) => d.status)).toEqual(['taken', 'skipped']);
  });
  it('turns a time with a zone into the time here, and reads 8 PM', () => {
    const at = '2026-08-04T01:30:00.000Z', d = new Date(at), p2 = (n: number) => String(n).padStart(2, '0');
    expect(one('timestamp,peptide,dose_mg', `${at},Zepbound,2.5`).doses[0].at).toBe(`${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`);
    expect(one('date,time,peptide,dose_mg', '2026-08-04,8 PM,Zepbound,2.5').doses[0].at).toBe('2026-08-04T20:00');
  });
  it('does not double a dose first brought in without its time', () => {
    const a = one('date,peptide,dose_mg', '2026-08-03,Zepbound,2.5', '2026-08-10,Zepbound,2.5');
    expect(importDoses(csv('date,peptide,dose_mg', '2026-08-03 08:15,Zepbound,2.5', '2026-08-10 08:15,Zepbound,2.5'), a.protocols, a.doses, today, 2).doses).toHaveLength(0);
  });
  it('puts each dose under the plan that was running that day', () => {
    const base = one('date,peptide,dose_mg', '2026-08-03,Zepbound,2.5').protocols[0], wk = { every: 'days' as const, n: 7, days: [], times: ['08:00'] };
    const was = { ...base, id: 'old', steps: [{ id: 'a', from: '2026-01-05', amount: 2.5, schedule: wk }], endDate: '2026-03-01' }, now = { ...base, id: 'new', steps: [{ id: 'b', from: '2026-09-01', amount: 5, schedule: wk }], endDate: null };
    const r = importDoses(csv('date,peptide,dose_mg', '2026-01-12,Zepbound,2.5', '2026-09-08,Zepbound,5', '2026-09-15,Zepbound,5'), [was, now], [], today, 2);
    expect(r.doses.map((d) => d.protocolId)).toEqual(['old', 'new', 'new']); expect(r.protocols).toHaveLength(0);
    const later = importDoses(csv('date,peptide,dose_mg', '2026-06-01,Zepbound,2.5', '2026-06-08,Zepbound,2.5'), [was], [], today, 2);
    expect(later.protocols[0].id).not.toBe('old'); expect(later.protocols[0].endDate).toBe('2026-06-08');
  });
  it('leaves a peptide that was renamed and corrected since as it is', () => {
    const f = (n: number) => csv('date,peptide,dose_mg', ...Array.from({ length: n }, (_, i) => `${addDays(t0, i * 7)},Glow,2`));
    const a = importDoses(f(6), [], [], today, 1), p = { ...a.protocols[0], name: 'Glow blend', notes: 'mine' }, doses = a.doses.map((d, i) => (i ? d : { ...d, amount: 1.5, site: 'thigh-l' }));
    const b = importDoses(f(8), [p], doses, today, 2);
    expect(b.protocols).toMatchObject([{ id: p.id, name: 'Glow blend', notes: 'mine', steps: p.steps, endDate: addDays(t0, 49) }]); expect(b.doses).toHaveLength(2); expect(b.doses.every((d) => d.protocolId === p.id)).toBe(true);
  });
  it('makes no missed doses out of the time between an old stretch and the plan here', () => {
    const p = { ...one('date,peptide,dose_mg', '2026-08-03,Zepbound,2.5').protocols[0], id: 'mine', steps: [{ id: 'b', from: '2026-10-05', amount: 2.5, schedule: { every: 'days' as const, n: 7, days: [], times: ['08:00'] } }], endDate: null };
    const r = importDoses(csv('date,peptide,dose_mg', ...Array.from({ length: 8 }, (_, i) => `${addDays('2026-01-05', i * 7)} 08:00,Zepbound,${i === 3 ? 1.25 : 2.5}`)), [p], [], today, 2);
    expect(r.protocols[0].steps.map((s) => s.amount)).toEqual([2.5, 2.5]);
    expect(adherence(r.protocols[0], r.doses, '2026-01-05', '2026-10-04')).toMatchObject({ taken: 8, missed: 0 });
  });
  it('sees twice a day, weekdays and three times a week for what they are', () => {
    const days = Array.from({ length: 56 }, (_, i) => addDays(t0, i)), dow = (d: string) => new Date(`${d}T12:00`).getDay();
    expect(rhythm(days.flatMap((d) => [`${d}T07:30`, `${d}T21:00`]))).toMatchObject({ every: 'days', n: 1, times: ['07:30', '21:00'] });
    expect(rhythm(days.filter((d) => [1, 3, 5].includes(dow(d))).map((d) => `${d}T08:00`))).toMatchObject({ every: 'weekdays', days: [1, 3, 5] });
    expect(rhythm(days.filter((d) => dow(d) % 6 !== 0).map((d) => `${d}T08:00`))).toMatchObject({ every: 'weekdays', days: [1, 2, 3, 4, 5] });
    expect(rhythm(days.filter((_, i) => i % 2 === 0).map((d) => `${d}T08:00`))).toMatchObject({ every: 'days', n: 2 });
    expect(rhythm(days.flatMap((d) => [`${d}T12:00`, `${d}T12:00`])).every).toBe('asNeeded');
  });
  it('does not let one odd last dose change the plan, and says so', () => {
    const r = one('date,peptide,dose_mg', ...Array.from({ length: 11 }, (_, i) => `${addDays(t0, i * 7)},Zepbound,${i === 10 ? 2.5 : 5}`));
    expect(r.protocols[0].steps.map((s) => s.amount)).toEqual([5]); expect(r.odd).toEqual([{ name: 'Tirzepatide', last: 2.5, plan: 5, unit: 'mg' }]);
  });
});
