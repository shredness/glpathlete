import { describe, expect, it } from 'vitest';
import { empty } from '../../src/core/defaults';
import { guessColumns, openPack, readSheets, readText, withColumns, type Here } from '../../src/core/otherapps';
import { slots } from '../../src/core/schedule';
import { readXlsx, serialDate } from '../../src/core/xlsx';
import { left } from '../../src/core/vials';
import { zip } from './zip';

const T = '2026-12-20', here = (x: Partial<Here> = {}): Here => ({ exercises: empty().exercises, protocols: [], doses: [], vials: [], today: T, stampMs: 5, ...x });
const ms = (s: string) => new Date(s).getTime();
const lb = (kg: number) => Math.round((kg / 0.45359237) * 10) / 10;

const set = (reps: number, rawLoad: number, trueLbs: number) => ({ reps, rawLoad, trueLbs, vol: reps * trueLbs, time: 1.5 });
const agon = (tables: Record<string, unknown[]>) => JSON.stringify({ format: 'agon-backup', version: 1, dose_times_are_local: true, settings: {}, tables: { sessions: [], daily_metrics: [], protocols: [], inventory_items: [], dose_events: [], ...tables } });
const plan = (id: number, name: string, x: object = {}) => ({ id, name, category: 'peptide', dose_amount: 2.5, dose_unit: 'mg', weekdays: '1', interval_days: null, cycle_on_days: null, cycle_off_days: null, cycle_anchor_date: null, start_date: '2026-11-02', end_date: null, time_of_day: 'AM', ...x });
const took = (protocol_id: number | null, at: string, amount: number, unit: string, x: object = {}) => ({ protocol_id, item_id: null, taken_at: `${at}T08:10:00`, amount, unit, compound: null, site: null, notes: null, ...x });

describe('an Agon backup', () => {
  const full = agon({
    sessions: [{ date: '2026-12-01', bw: 200, notes: 'slept well', exercises: [
      { name: 'Back Squat', tool: 'Bar', mult: 2, isBW: false, sets: [set(5, 100, 200), set(5, 100, 200)] },
      { name: 'Dumbbell Bench Press', tool: 'Dumbbell', mult: 2, isBW: false, sets: [set(8, 50, 100)] },
      { name: 'Pull-up', tool: 'Bodyweight', mult: 1, isBW: true, sets: [set(6, 200, 200), set(4, 225, 225)] },
      { name: 'Ring row', tool: 'Bodyweight', mult: 0.6, isBW: true, sets: [set(9, 200, 120)] },
      { name: 'Muscle-up', tool: 'Bodyweight', mult: 1, isBW: true, sets: [set(3, 150, 150)] }] }],
    daily_metrics: [{ date: '2026-12-02', bw: 199, notes: 'rest' }],
    protocols: [plan(1, 'Tirzepatide'), plan(2, 'Fish oil', { category: 'supplement' })],
    dose_events: [...['2026-11-30', '2026-12-07', '2026-12-14'].map((d) => took(1, d, 2.5, 'mg')), took(2, '2026-12-01', 1, 'capsule')],
  });
  const { res, shots } = openPack(readText(full), here(), 'kg');
  const of = (name: string) => { const id = [...empty().exercises, ...res!.newExercises].find((e) => e.name === name)!.id; return res!.workouts[0].entries.find((e) => e.exerciseId === id)!.sets.map((s) => [lb(s.kg), s.reps]); };
  it('brings a bar as the whole load, dumbbells as one of them, and only what was added to the body', () => {
    expect(res!.workouts).toHaveLength(1);
    expect(res!.workouts[0]).toMatchObject({ start: '2026-12-01T12:00', note: 'slept well', source: 'Agon' });
    expect(of('Back squat')).toEqual([[200, 5], [200, 5]]);
    expect(of('Dumbbell bench press')).toEqual([[50, 8]]);
    expect(of('Pull-up')).toEqual([[0, 6], [25, 4]]);
    expect(res!.newExercises.find((e) => e.name === 'Ring row')).toMatchObject({ kind: 'bodyweight', share: 0.6 });
  });
  it('keeps help apart from added weight', () => {
    expect(res!.newExercises.find((e) => /assisted/.test(e.name))).toMatchObject({ name: 'Muscle-up (assisted)', kind: 'assisted' });
    expect(of('Muscle-up (assisted)')).toEqual([[50, 3]]);
  });
  it('brings the weigh-ins of training days and of the others', () => expect(res!.body.map((b) => [b.id, lb(b.kg!), b.note])).toEqual([['2026-12-01', 200, undefined], ['2026-12-02', 199, 'rest']]));
  it('brings peptides and leaves supplements, and says so', () => {
    expect(shots!.protocols.map((p) => p.name)).toEqual(['Tirzepatide']);
    expect(shots!.doses).toHaveLength(3);
    expect(readText(full).file!.notes.join()).toContain('1 supplement dose stay');
  });
  it('adds nothing the second time', () => {
    const again = openPack(readText(full), here({ protocols: shots!.protocols, doses: shots!.doses, vials: shots!.vials }), 'kg');
    expect(again.res!.workouts[0].id).toBe(res!.workouts[0].id);
    expect(again.shots).toMatchObject({ doses: [], protocols: [], vials: [] });
  });
  it('takes the plan as it was written, days on and off included', () => {
    // 14 days on and 7 off, from 2 Nov: off from 7 Dec... on 14 Dec it begins again
    const doses = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'].map((d) => took(1, d, 250, 'mcg'));
    const s = openPack(readText(agon({ protocols: [plan(1, 'BPC-157', { dose_amount: 250, dose_unit: 'mcg', weekdays: '', cycle_on_days: 14, cycle_off_days: 7, cycle_anchor_date: '2026-11-02', time_of_day: 'AM & PM' })], dose_events: doses })), here(), 'kg').shots!, p = s.protocols[0];
    expect(s.planned).toEqual(['BPC-157']);
    const on = (d: string) => slots(p, d, d).length;
    expect([on('2026-12-01'), on('2026-12-06'), on('2026-12-07'), on('2026-12-13'), on('2026-12-14')]).toEqual([2, 2, 0, 0, 2]);
  });
  it('starts a plan with no doses today, in step with where its days were', () => {
    const p = openPack(readText(agon({ protocols: [plan(1, 'Ipamorelin', { dose_amount: 200, dose_unit: 'mcg', weekdays: null, interval_days: 3, interval_anchor_date: '2026-12-01' })] })), here(), 'kg').shots!.protocols[0];
    expect(slots(p, '2026-12-01', '2026-12-19')).toHaveLength(0);
    expect(slots(p, '2026-12-20', '2026-12-26').map((x) => x.day)).toEqual(['2026-12-22', '2026-12-25']);
  });
  it('brings the vials with what is left in them, once', () => {
    const f = agon({ protocols: [plan(1, 'Tirzepatide')], inventory_items: [
      { id: 1, name: 'Tirz 10', category: 'peptide', protocol_id: 1, item_type: 'vial', total_amount: 10, unit: 'mg', remaining: 7.5, bac_water_ml: 2, status: 'active', opened_date: '2026-12-10', created_at: 'a' },
      { id: 2, name: 'Tirz 10', category: 'peptide', protocol_id: 1, item_type: 'vial', total_amount: 10, unit: 'mg', remaining: 10, bac_water_ml: 2, status: 'sealed', opened_date: null, created_at: 'a' },
      { id: 3, name: 'Tirz 10', category: 'peptide', protocol_id: 1, item_type: 'vial', total_amount: 10, unit: 'mg', remaining: 0, bac_water_ml: 2, status: 'empty', opened_date: null, created_at: 'a' }] });
    const s = openPack(readText(f), here(), 'kg').shots!;
    expect(s.vials.map((v) => [left(v, []), v.mixedOn, v.waterMl, v.protocolId === s.protocols[0].id])).toEqual([[7.5, '2026-12-10', 2, true], [10, null, null, true]]);
    expect(openPack(readText(f), here({ protocols: s.protocols, vials: s.vials }), 'kg').shots!.vials).toEqual([]);
  });
  it('works out what a counted capsule holds', () => {
    const s = openPack(readText(agon({ protocols: [plan(1, 'MK-677', { dose_amount: null })], inventory_items: [{ id: 9, name: 'MK', category: 'peptide', protocol_id: 1, item_type: 'capsules', dose_strength: 12.5, dose_strength_unit: 'mg', remaining: 0 }], dose_events: ['2026-12-10', '2026-12-11'].map((d) => took(1, d, 2, 'capsule', { item_id: 9 })) })), here(), 'kg').shots!;
    expect(s.doses.map((d) => [d.amount, d.unit])).toEqual([[25, 'mg'], [25, 'mg']]);
  });
});

const px = (at: string, name: string | null, x: object = {}) => ({ id: at, timestamp: ms(at), mode: 'Old School', targetReps: 8, weightPerCableKg: 20, totalReps: 8, warmupReps: 3, workingReps: 8, exerciseName: name, routineName: 'Push', routineSessionId: 'r1', cableCount: 2, ...x });
describe('Project Phoenix', () => {
  const file = (xs: object[]) => JSON.stringify({ version: 7, exportedAt: 'x', appVersion: '1', data: { workoutSessions: xs } });
  const sets = [px('2026-12-01T18:00:30', 'Bench Press'), px('2026-12-01T18:04:00', 'Bench Press', { workingReps: 7 }), px('2026-12-01T18:10:00', 'One arm row', { cableCount: 1 }), px('2026-12-01T18:20:00', 'Bench Press', { mode: 'Echo', weightPerCableKg: 5, heaviestLiftKg: 31 }), px('2026-12-01T18:24:00', 'Bench Press', { mode: 'Echo', heaviestLiftKg: 0 }), px('2026-12-03T07:00:00', 'Deadlift', { cableCount: null, rpe: 8 })];
  const { res } = openPack(readText(file(sets)), here(), 'lb');
  it('joins single sets into the workout they were, with both cables counted', () => {
    expect(res!.workouts.map((w) => [w.start, w.name, w.entries.flatMap((e) => e.sets.map((s) => [s.kg, s.reps]))])).toEqual([
      ['2026-12-01T18:00', 'Push', [[40, 8], [40, 7], [20, 8], [62, 8]]], ['2026-12-03T07:00', 'Push', [[40, 8]]]]);
    expect(res!.workouts[1].entries[0].sets[0].rir).toBe(2);
    expect(res!.needsUnit).toBe(false);
  });
  it('keeps Echo as a lift of its own, and says what it could not bring', () => {
    expect(res!.newExercises.map((e) => e.name)).toContain('Bench Press (Echo)');
    expect(readText(file(sets)).file!.notes.join(' ')).toMatch(/lift of its own.*1 Echo set had no load/);
  });
  const history = 'Date,Time,Exercise,Mode,Target Reps,Warmup Reps,Working Reps,Total Reps,Weight,Progression,Duration (s),Just Lift,Eccentric Load\n2026-12-01,18:04,Bench Press,Old School,8,3,7,7,20 kg,0,40,No,100\n2026-12-01,18:00,Bench Press,Old School,8,3,8,8,20 kg,+1 kg,40,No,100\n2026-12-01,17:50,Bench Press,Echo,8,3,8,8,Load unavailable,0,40,No,100\n2025-01-05,09:00,Bench Press,Old School,8,3,8,8,20 kg,0,40,No,100\n';
  it('reads its history list, one cable doubled and the unit in the cell', () => {
    const x = openPack(readText(history), here(), 'lb');
    expect(x.res!.needsUnit).toBe(false);
    expect(x.res!.workouts.map((w) => w.entries.flatMap((e) => e.sets.map((s) => [s.kg, s.reps])))).toEqual([[[40, 8]], [[40, 8], [40, 7]]]);
    expect(x.res!.skipped).toHaveLength(1);
  });
  const strong = 'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes\n2026-12-01 18:00:30,Push,0m,Bench Press,1,40,8,,,,\n2026-12-01 18:04:00,Push,0m,Bench Press,2,40,7,,,,\n2026-12-01 18:10:00,Push,0m,One arm row,1,20,8,,,,';
  it('reads the list it writes for Strong as one workout, and knows it from the backup', () => {
    const x = openPack(readText(strong), here(), 'kg').res!;
    expect(x.needsUnit).toBe(true);
    expect(x.workouts).toHaveLength(1);
    expect(x.workouts[0].id).toBe(res!.workouts[0].id);
  });
  it('leaves a list from Strong itself to the usual reader', () => {
    expect(readText(strong.replace(/18:04:00|18:10:00/g, '18:00:30')).file).toBeNull();
  });
  it('is not upset by a set with no name or a damaged row', () => {
    const x = openPack(readText(file([px('2026-12-01T18:00:00', null), px('2026-12-01T18:01:00', 'Squat', { weightPerCableKg: 'x' }), { mode: 1 }, null as never])), here(), 'kg').res!;
    expect(x.skipped.map((s) => s.why)).toEqual(['No exercise name']);
  });
});

const T0 = '<?xml version="1.0"?>';
const book = (sheets: [string, string][], styles = '') => zip([['xl/workbook.xml', `${T0}<workbook><sheets>${sheets.map(([n], i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`], ['xl/_rels/workbook.xml.rels', `<Relationships>${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="t" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`], ['xl/sharedStrings.xml', '<sst><si><t>Peptide</t></si><si><r><t>Tirz</t></r><r><t xml:space="preserve">epatide</t></r></si></sst>'], ['xl/styles.xml', styles], ...sheets.map(([, x], i) => [`xl/worksheets/sheet${i + 1}.xml`, `<worksheet><sheetData>${x}</sheetData></worksheet>`] as [string, string])]);
const words = (rows: (string | number)[][]) => rows.map((r) => `<row>${r.map((c) => (typeof c === 'number' ? `<c><v>${c}</v></c>` : `<c t="inlineStr"><is><t>${c}</t></is></c>`)).join('')}</row>`).join('');
describe('an Excel file', () => {
  it('gives its dates, joined text and empty cells as rows', async () => {
    const styles = '<styleSheet><numFmts count="1"><numFmt numFmtId="164" formatCode="d\\ mmm\\ yyyy"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="20"/><xf numFmtId="22"/></cellXfs></styleSheet>';
    const s = await readXlsx(await book([['One &amp; only', '<row r="1"><c r="A1" t="inlineStr"><is><t>Date</t></is></c><c r="B1" t="s"><v>0</v></c><c r="D1" t="str"><v>Dose &lt;mg&gt;</v></c></row><row r="2"><c r="A2" s="1"><v>46357</v></c><c r="B2" t="s"><v>1</v></c><c r="C2"/><c r="D2"><v>2.5000000000000004</v></c><c r="E2" s="2"><v>0.5</v></c><c r="F2" s="3"><v>46357.25</v></c></row>']], styles));
    expect(s).toEqual([{ name: 'One & only', rows: [['Date', 'Peptide', '', 'Dose <mg>'], ['2026-12-01', 'Tirzepatide', '', '2.5', '12:00', '2026-12-01 06:00']] }]);
  });
  it('counts from 1904 where the workbook does', () => expect([serialDate(46357), serialDate(44895, true)]).toEqual(['2026-12-01', '2026-12-01']));
  it('is told from other zips', async () => expect(await readXlsx(await zip([['a.csv', 'x']]))).toBeNull());
  it('reads the workbook Agon exports', async () => {
    const log = [['Date', 'Weight (lbs)', 'Exercise', 'Load (lbs)', 'Reps', 'True (lbs)', 'Notes', 'Tool', 'Multiplier'], ['2026-12-01', 200, 'Back Squat', 100, 5, 200, '', 'Bar', 2], ['2026-12-01', 200, 'Pull-up', 200, 6, 200, '', 'Bodyweight', 1]];
    const s = readSheets((await readXlsx(await book([['Log', words(log)], ['Protocols', words([['Protocol Name', 'Category'], ['Fish oil', 'supplement'], ['Tirzepatide', 'peptide']])], ['Doses', words([['Taken At', 'Item', 'Protocol', 'Compound', 'Amount', 'Unit', 'Notes'], ['2026-12-01 08:00', '', 'Tirzepatide', '', 2.5, 'mg', ''], ['2026-12-01 08:00', '', 'Fish oil', '', 1, 'capsule', '']])], ['Daily', words([['Date', 'Bodyweight (lbs)'], ['2026-12-02', 199]])]])))!);
    const x = openPack(s, here(), 'kg');
    expect([x.res!.workouts.length, x.res!.sets, x.res!.body.length, x.shots!.doses.length]).toEqual([1, 2, 2, 1]);
  });
});

describe('a dose list from anywhere', () => {
  it('finds the headings under a title', () => {
    const x = openPack(readText('My peptide log,,,\nExported 20 Dec 2026,,,\nDate,Protocol,Dosage,Units\n2026-12-01,Tirzepatide,2.5,mg\n2026-12-08,Tirzepatide,2.5,mg\n'), here(), 'kg');
    expect(x.shots!.doses.map((d) => [d.at, d.amount])).toEqual([['2026-12-01T12:00', 2.5], ['2026-12-08T12:00', 2.5]]);
  });
  it('asks which column is which when the names say nothing, with a guess', () => {
    const p = readText('When it happened,Thing,How much\n2026-12-01 08:00,Tirzepatide,2.5\n2026-12-08 08:00,Tirzepatide,2.5\n');
    const c = guessColumns(p.loose!);
    expect(c).toMatchObject({ date: 0, name: 1, amount: 2, unit: -1, time: -1 });
    const x = openPack({ file: null, doses: withColumns(p.loose!, { ...c, all: 'mg' }) }, here(), 'kg').shots!;
    expect([x.protocols[0].compoundId, x.doses.length, x.doses[0].at]).toEqual(['tirzepatide', 2, '2026-12-01T08:00']);
  });
  it('takes doses and weights from two sheets of one workbook', () => {
    const p = readSheets([{ name: 'a', rows: [['Date', 'Peptide', 'Dose'], ['2026-12-01', 'Semaglutide', '1 mg']] }, { name: 'b', rows: [['Date', 'Weight (kg)'], ['2026-12-01', '90']] }]), x = openPack(p, here(), 'lb');
    expect([x.shots!.doses.length, x.res!.body[0].kg]).toEqual([1, 90]);
  });
  it('knows its own backup, and nonsense', () => {
    expect(readText('{"app":"glpathlete","format":1}').mine).toBe(true);
    expect(readText('{"a":')).toMatchObject({ file: null });
    expect(readText('hello')).toEqual({ file: null });
  });
});
