import { describe, expect, it } from 'vitest';
import { rootOf, wordDays } from '../../src/core/agonstack';
import { addDays, daysBetween, weekday } from '../../src/core/dates';
import { openPack, readSheets, readText, type Here } from '../../src/core/otherapps';
import { holder, lookOf, needsMix } from '../../src/core/portion';
import { slots } from '../../src/core/schedule';
import type { Day, Dose, Protocol, Vial } from '../../src/core/types';
import { left, vialState } from '../../src/core/vials';

const today = '2026-12-20', T1 = 1000, T2 = 2000;
const here = (x: Partial<Here> = {}): Here => ({ exercises: [], protocols: [], doses: [], vials: [], today, stampMs: T1, ...x });
type Row = Record<string, any>;
const plan = (id: number, name: string, x: Row = {}): Row => ({ id, name, category: 'peptide', dose_amount: 2, dose_unit: 'mg', weekdays: '0,1,2,3,4,5,6', interval_days: null, interval_anchor_date: null, cycle_on_days: null, cycle_off_days: null, cycle_anchor_date: null, start_date: '2026-10-05', end_date: null, time_of_day: 'AM', family: null, frequency: null, ...x });
const item = (id: number, protocol_id: number | null, x: Row = {}): Row => ({ id, name: `Item ${id}`, category: 'peptide', protocol_id, item_type: 'vial', total_amount: 10, unit: 'mg', remaining: 10, per_dose: 2, bac_water_ml: 2, status: 'active', opened_date: null, created_at: '2026-10-01T09:00:00', ...x });
const took = (protocol_id: number | null, day: Day, amount: number | null, x: Row = {}): Row => ({ protocol_id, item_id: null, taken_at: `${day}T08:10:00`, amount, unit: 'mg', compound: null, site: null, notes: null, ...x });
const file = (protocols: Row[], inventory_items: Row[] = [], dose_events: Row[] = []) => JSON.stringify({ format: 'agon-backup', version: 1, tables: { sessions: [], daily_metrics: [], protocols, inventory_items, dose_events } });
const read = (f: string, h: Partial<Here> = {}) => openPack(readText(f), here(h), 'lb').shots!;
const days = (p: Protocol, from: Day, to: Day) => slots(p, from, to).map((x) => x.day);
const run = (from: Day, k: number, step = 1) => Array.from({ length: k }, (_, i) => addDays(from, i * step));

/** Agon's rule, written out again from its server */
function due(p: Row, d: Day): boolean {
  if ((p.end_date && p.end_date <= d) || (p.start_date && p.start_date > d)) return false;
  const len = (p.cycle_on_days ?? 0) + (p.cycle_off_days ?? 0);
  if (p.cycle_on_days && p.cycle_off_days && p.cycle_anchor_date && (((daysBetween(p.cycle_anchor_date, d) % len) + len) % len) >= p.cycle_on_days) return false;
  if (p.interval_days >= 2) { const k = daysBetween(p.interval_anchor_date ?? p.start_date, d); return k >= 0 && k % p.interval_days === 0; }
  const w = (p.weekdays ?? '').split(',').filter(Boolean).map(Number);
  return !w.length || w.length >= 7 || w.includes(weekday(d));
}
describe('a plan from Agon', () => {
  it('is due on the days Agon has it due, whatever the rhythm, the cycle and the days they are counted from', () => {
    let r = 7; const any = (k: number) => (r = (r * 48271) % 2147483647) % k;
    for (let i = 0; i < 400; i++) {
      const start = addDays('2026-09-01', any(140)), p = plan(1, 'Ipamorelin', { start_date: start, end_date: any(4) ? null : addDays(start, 60 + any(120)),
        ...(any(2) ? { interval_days: 2 + any(9), interval_anchor_date: any(3) ? addDays(start, any(20) - 10) : null, weekdays: null } : { weekdays: ['1', '0,1,2,3,4', '1,3,5', '', '2,6'][any(5)] }),
        ...(any(2) ? { cycle_on_days: 5 + any(30), cycle_off_days: 2 + any(30), cycle_anchor_date: any(5) ? addDays(start, any(60) - 30) : null } : {}) });
      const got = read(file([p])).protocols[0];
      if (!got) { expect(p.end_date && p.end_date <= today).toBeTruthy(); continue; }
      const want = run(today, 120).filter((d) => due(p, d));
      expect({ p, days: days(got, today, addDays(today, 119)) }).toEqual({ p, days: want });
    }
  });
  it('is one plan where a new row was made for each run, stopped in between', () => {
    const rows = [plan(1, 'Relax 5mg', { family: 'Relax', dose_amount: 5, start_date: '2026-10-05', end_date: '2026-10-15' }), plan(2, 'Relax 10mg', { family: 'relax', dose_amount: 10, weekdays: '1,3', start_date: '2026-11-02' })];
    const s = read(file(rows, [], [...run('2026-10-05', 10).map((d) => took(1, d, 5)), took(2, '2026-11-02', 10), took(2, '2026-11-04', 10)]));
    expect(s.protocols).toHaveLength(1);
    expect(s.protocols[0].steps.map((x) => [x.from, x.amount])).toEqual([['2026-10-05', 5], ['2026-11-02', 10]]);
    expect(days(s.protocols[0], '2026-10-12', '2026-11-05')).toEqual(['2026-10-12', '2026-10-13', '2026-10-14', '2026-11-02', '2026-11-04']);
    expect(s.doses.every((x) => x.slot && x.protocolId === s.protocols[0].id)).toBe(true);
  });
  it('is two plans where two rows run at once, and one where they only share out the week', () => {
    expect(read(file([plan(1, 'A', { family: 'Mots', dose_amount: 5, weekdays: '1' }), plan(2, 'B', { family: 'Mots', dose_amount: 2, weekdays: '4' })])).protocols.map((p) => p.steps[0].amount)).toEqual([5, 2]);
    const one = read(file([plan(1, 'A', { family: 'Mots', weekdays: '1' }), plan(2, 'B', { family: 'Mots', weekdays: '4' })])).protocols;
    expect(one.map((p) => p.steps[0].schedule.days)).toEqual([[1, 4]]);
  });
  it('keeps the doses that were really taken as steps, and the plan for a dose near enough', () => {
    const s = read(file([plan(1, 'Ipamorelin')], [], [...run('2026-10-05', 5).map((d) => took(1, d, 1)), ...run('2026-10-10', 5).map((d) => took(1, d, 2.03))]));
    expect(s.protocols[0].steps.map((x) => [x.from, x.amount])).toEqual([['2026-10-05', 1], ['2026-10-10', 2]]);
  });
  it('reads days written as words, for rows older than Agon’s editor', () => {
    expect([wordDays('AM, Sun-Thu (4wk on / 2wk off)'), wordDays('PM, Mon,Wed,Fri'), wordDays('EOD'), wordDays('Every 3 days'), wordDays('1x/week'), wordDays('Daily'), wordDays('3x per week')])
      .toEqual([{ every: 'weekdays', n: 1, days: [0, 1, 2, 3, 4] }, { every: 'weekdays', n: 1, days: [1, 3, 5] }, { every: 'days', n: 2, days: [] }, { every: 'days', n: 3, days: [] }, { every: 'days', n: 7, days: [] }, { every: 'days', n: 1, days: [] }, 'log']);
  });
});

describe('a blend from Agon', () => {
  const names = ['Glimmer', 'Glimmer 60mg', 'Glimmer (GHK-Cu/BPC-157/TB-500)'];
  const f = file([plan(1, names[1], { dose_amount: 3 })], [item(5, 1, { name: names[2], total_amount: 60, remaining: 60 * 6 + 24, per_dose: 3 })], run('2026-12-08', 12).map((d) => took(1, d, 3, { item_id: 5, compound: names[0] })));
  const s = read(f);
  it('is one plan, whatever each part of Agon calls it', () => {
    expect(new Set(names.map(rootOf)).size).toBe(1);
    expect(s.protocols.map((p) => [p.name, p.compoundId, p.steps.length, p.steps[0].amount])).toEqual([[names[1], null, 1, 3]]);
    expect(s.doses).toHaveLength(12);
  });
  it('brings every vial, the open one with what is left and the day it was opened', () => {
    expect(s.vials.map(vialState)).toEqual(['open', ...Array(6).fill('sealed')]);
    expect(s.vials.reduce((a, v) => a + left(v, []), 0)).toBe(384);
    expect([left(s.vials[0], []), s.vials[0].waterMl, s.vials[0].mixedOn]).toEqual([24, 2, '2026-12-08']);
  });
  it('comes out the same from the Excel export', () => {
    const table = (name: string, ...rows: unknown[][]) => ({ name, rows: rows.map((r) => r.map(String)) });
    const x = openPack(readSheets([table('Log', ['Date', 'Exercise', 'True (lbs)']), table('Protocols', ['Protocol Name', 'Category', 'Dose', 'Frequency', 'Start Date', 'End Date', 'Cycle On (days)', 'Cycle Off (days)', 'Cycle Anchor'], [names[1], 'peptide', '3mg', 'PM, Sun-Thu (4wk on / 2wk off)', '2026-10-05', '', 28, 14, '2026-12-01']),
      table('Doses', ['Taken At', 'Item', 'Protocol', 'Compound', 'Amount', 'Unit', 'Notes'], ...run('2026-12-08', 12).map((d) => [`${d} 08:10`, names[2], names[1], names[0], 3, 'mg', ''])),
      table('Inventory', ['Name', 'Type', 'Category', 'Linked Protocol', 'Total', 'Remaining', 'Per Dose', 'Unit', 'Status'], [names[2], 'vial', 'peptide', names[1], 60, 384, 3, 'mg', 'active'])]), here(), 'lb').shots!;
    expect(x.protocols).toHaveLength(1);
    expect(x.protocols[0].steps[0].schedule).toEqual({ every: 'weekdays', n: 1, days: [0, 1, 2, 3, 4], times: ['20:00'], cycle: { on: 28, off: 14, from: '2026-12-01' } });
    expect([x.doses.length, x.vials.length, x.vials.reduce((a, v) => a + left(v, []), 0)]).toEqual([12, 7, 384]);
  });
});

describe('stock from Agon', () => {
  it('knows capsules by what one holds', () => {
    const s = read(file([plan(1, 'Capsulin', { dose_amount: 1, dose_unit: 'caps' })], [item(1, 1, { item_type: 'capsule', unit: 'caps', total_amount: 60, remaining: 75, per_dose: 1, dose_strength: 50, dose_strength_unit: 'mg' })], [took(1, '2026-12-10', 1, { unit: 'caps', item_id: 1 })]));
    expect([s.protocols[0].route, s.protocols[0].steps[0].amount, s.doses[0].amount]).toEqual(['oral', 50, 50]);
    expect(s.vials.map((v) => [v.each, v.amount, left(v, [])])).toEqual([[50, 3000, 750], [50, 3000, 3000]]);
  });
  it('takes something counted in capsules for capsules, though Agon starts every item as a vial', () => {
    const s = read(file([plan(1, 'Capsulin', { dose_amount: 1, dose_unit: 'mg' })], [item(1, 1, { unit: 'caps', total_amount: 60, remaining: 60, per_dose: 1, dose_strength: 50, dose_strength_unit: 'mg' })]));
    expect(s.protocols[0].route).toBe('oral');
    expect(lookOf(s.protocols[0].route, s.vials[0])).toBe('pills');
  });
  it('reads sprays through the planned dose', () => {
    const s = read(file([plan(1, 'Selank', { dose_amount: 200, dose_unit: 'mcg' })], [item(1, 1, { item_type: 'nasal', unit: 'sprays', total_amount: 100, remaining: 40, per_dose: 2 })]));
    expect(s.vials.map((v) => [v.unit, v.amount, left(v, [])])).toEqual([['mcg', 10000, 4000]]);
  });
  it('finds the plan by name when an item is linked to none, and keeps an item with no plan', () => {
    const s = read(file([plan(1, 'Ipamorelin')], [item(1, null, { name: 'Ipamorelin 10mg' }), item(2, null, { name: 'Mystery', per_dose: 1 })]));
    expect(s.vials.map((v) => s.protocols.find((p) => p.id === v.protocolId)!.name)).toEqual(['Ipamorelin', 'Mystery']);
    expect(s.protocols[1].steps[0].schedule.every).toBe('asNeeded');
  });
  it('sees mcg that is written as mg', () => {
    const s = read(file([plan(1, 'Ipamorelin', { dose_amount: 200, dose_unit: 'mcg' })], [item(1, 1, { total_amount: 10000, remaining: 14000, per_dose: 200 })], [took(1, '2026-12-10', 200, { item_id: 1 })]));
    expect([s.doses[0].amount, s.doses[0].unit]).toEqual([200, 'mcg']);
    expect(s.vials.map((v) => left(v, []))).toEqual([4, 10]);
  });
  it('leaves out what is empty', () => expect(read(file([plan(1, 'Ipamorelin')], [item(1, 1, { remaining: 0 }), item(2, 1, { status: 'empty' })])).vials).toEqual([]));
});

describe('importing again', () => {
  const doses = run('2026-12-01', 10).map((d) => took(1, d, 3, { item_id: 5, compound: 'Glimmer' })), f = file([plan(1, 'Glimmer 60mg', { dose_amount: 3, weekdays: '0,1,2,3,4', cycle_on_days: 28, cycle_off_days: 14, cycle_anchor_date: '2026-12-01' })], [item(5, 1, { name: 'Glimmer', total_amount: 60, remaining: 150, per_dose: 3 })], doses);
  const good = read(f, { stampMs: T2 });
  // what the first version of this importer made of such a file: a plan from the doses, a second from the plan, and one vial
  const p1: Protocol = { ...good.protocols[0], id: 'imp-a', name: 'Glimmer', updatedAt: T1, steps: [{ id: 'x', from: '2026-12-01', amount: 3, schedule: { every: 'days', n: 1, days: [], times: ['08:00'] } }] }, p2: Protocol = { ...p1, id: 'imp-b', name: 'Glimmer 60mg' };
  const d1: Dose[] = good.doses.map((x, i) => ({ ...x, id: `imp-d${i}`, protocolId: 'imp-a', updatedAt: T1 })), v1: Vial = { ...good.vials[0], lost: 0, mixedOn: null, waterMl: null, protocolId: 'imp-b', updatedAt: T1 };
  const after = (s: ReturnType<typeof read>, h: { protocols: Protocol[]; doses: Dose[]; vials: Vial[] }) => {
    const lay = <R extends { id: string }>(was: R[], add: R[], drop: R[]) => [...was.filter((x) => ![...add, ...drop].some((y) => y.id === x.id)), ...add.map((x) => ({ ...x, updatedAt: T2 }))];
    return { protocols: lay(h.protocols, s.protocols, s.drop.protocols), doses: lay(h.doses, s.doses, s.drop.doses), vials: lay(h.vials, s.vials, s.drop.vials) };
  };
  it('puts a wrong import right, with nothing twice', () => {
    const was = { protocols: [p1, p2], doses: d1, vials: [v1] }, s = read(f, was), now = after(s, was);
    expect(s.fixed).toEqual(['imp-a']);
    expect(now.protocols).toHaveLength(1);
    expect(days(now.protocols[0], '2026-12-20', '2027-01-20')).toEqual(days(good.protocols[0], '2026-12-20', '2027-01-20'));
    expect(now.doses.map((x) => x.at).sort()).toEqual(good.doses.map((x) => x.at).sort());
    expect(now.doses.every((x) => x.protocolId === 'imp-a')).toBe(true);
    expect(now.vials.map((v) => [left(v, []), v.protocolId])).toEqual([[30, 'imp-a'], [60, 'imp-a'], [60, 'imp-a']]);
    const again = read(f, { ...now, today: addDays(today, 3) });
    expect([again.protocols, again.doses, again.vials, again.drop]).toEqual([[], [], [], { protocols: [], doses: [], vials: [] }]);
  });
  it('leaves a plan that was changed here, a corrected dose and a vial in use', () => {
    const own = { ...p1, updatedAt: T1 + 5 }, d = d1.map((x, i) => (i ? x : { ...x, amount: 2.5, updatedAt: T1 + 9 })), mine: Dose = { ...d1[0], id: 'own', at: '2026-12-19T07:00', slot: undefined, vialId: v1.id, updatedAt: T1 + 7 };
    const was = { protocols: [own], doses: [...d, mine], vials: [{ ...v1, protocolId: 'imp-a' }] }, s = read(f, was), now = after(s, was);
    expect(s.kept).toEqual(['Glimmer']);
    expect(now.protocols).toEqual([own]);
    expect(now.vials.find((v) => v.id === v1.id)).toEqual(was.vials[0]);
    expect(now.doses).toContainEqual(d[0]); expect(now.doses).toContainEqual(mine); expect(now.doses).toHaveLength(11);
  });
  it('brings the vials back after an undo', () => {
    expect(read(f, { protocols: good.protocols.map((p) => ({ ...p, deleted: true })), vials: good.vials.map((v) => ({ ...v, deleted: true })) }).vials).toHaveLength(3);
  });
});
describe('the picture beside a peptide', () => {
  const v = (x: Partial<Vial> = {}): Vial => ({ id: 'v', updatedAt: 0, protocolId: 'p', amount: 10, unit: 'mg', waterMl: null, mixedOn: null, useWithinDays: null, lost: 0, addedOn: today, ...x });
  it('follows how it is taken', () => {
    expect((['injection', 'oral', 'nasal', 'topical'] as const).map((r) => lookOf(r, v()))).toEqual(['vial', 'pills', 'spray', 'jar']);
    expect([lookOf('oral'), lookOf('injection', v({ pen: 'single', each: 2 }))]).toEqual(['pills', 'pen']);
  });
  it('knows capsules an earlier import left under an injection, and does not ask to mix them', () => {
    const c = v({ each: 1 });
    expect([lookOf('injection', c), holder('injection', c), needsMix('injection', c)]).toEqual(['pills', 'bottle', false]);
  });
});
