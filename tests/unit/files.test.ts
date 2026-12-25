import { describe, expect, it } from 'vitest';
import { BackupError, checkData, makeBackup, merge, readBackup } from '../../src/core/backup';
import { parseCsv, toCsv } from '../../src/core/csv';
import { empty } from '../../src/core/defaults';
import { calendar, fold } from '../../src/core/ics';
import { importCsv, readStamp, readWeight, slashOrder } from '../../src/core/importers';
import { sampleData } from '../../src/core/sample';
import { restedSite } from '../../src/core/sites';

const T = '2026-12-25';
describe('backup', () => {
  it('comes back exactly, with and without a passphrase', async () => {
    const d = sampleData(T);
    for (const pass of ['', 'correct horse']) expect((await readBackup(await makeBackup(d, pass, T), pass)).data).toEqual(JSON.parse(JSON.stringify(d)));
  });
  it('hides everything behind the passphrase', async () => {
    const t = await makeBackup(sampleData(T), 'pw', T); expect(t).not.toContain('Tirz');
    await expect(readBackup(t, '')).rejects.toMatchObject({ code: 'needs-pass' }); await expect(readBackup(t, 'no')).rejects.toMatchObject({ code: 'bad-pass' });
  });
  it('refuses other files, newer formats and damage', async () => {
    await expect(readBackup('hello', '')).rejects.toBeInstanceOf(BackupError); await expect(readBackup('{"app":"x"}', '')).rejects.toMatchObject({ code: 'not-ours' });
    await expect(readBackup(JSON.stringify({ app: 'glpathlete', format: 99, data: {} }), '')).rejects.toMatchObject({ code: 'newer' });
    const d: any = sampleData(T); d.workouts[3].entries = null; expect(() => checkData(d)).toThrow(/damaged/);
  });
  it('merges two phones: newest edit wins, deletions carry over, nothing is doubled', () => {
    const a = sampleData(T); const b = structuredClone(a);
    b.workouts[0] = { ...b.workouts[0], name: 'Edited', updatedAt: 50 }; b.doses[0] = { ...b.doses[0], deleted: true, updatedAt: 50 };
    a.workouts[1] = { ...a.workouts[1], name: 'Mine', updatedAt: 60 }; b.workouts.push({ ...b.workouts[2], id: 'new' });
    const m = merge(a, b);
    expect(m.data.workouts.find((w) => w.id === a.workouts[0].id)!.name).toBe('Edited'); expect(m.data.workouts.find((w) => w.id === a.workouts[1].id)!.name).toBe('Mine');
    expect(m.data.doses.find((x) => x.id === a.doses[0].id)!.deleted).toBe(true); expect(m.count).toEqual({ added: 1, updated: 2 });
    expect(merge(m.data, b).count).toEqual({ added: 0, updated: 0 });
  });
});

describe('importing', () => {
  const hevy = `"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_lbs","reps","distance_miles","duration_seconds","rpe"
"Leg, day","28 Mar 2025, 17:29","28 Mar 2025, 18:20","","Squat (Barbell)","","",0,"warmup",135,5,"","",""
"Leg, day","28 Mar 2025, 17:29","28 Mar 2025, 18:20","","Squat (Barbell)","","",1,"normal",225,5,"","",8
"Leg, day","28 Mar 2025, 17:29","28 Mar 2025, 18:20","","Sissy ""Squat""","","",0,"normal",20,12,"","",""
"Leg, day","28 Mar 2025, 17:29","28 Mar 2025, 18:20","","Plank","","",0,"normal","","","",60,""`;
  it('reads a Hevy file', () => {
    const r = importCsv(hevy, 'kg', empty().exercises, 1);
    expect(r).toMatchObject({ kind: 'hevy', sets: 4, needsUnit: false }); expect(r.workouts).toHaveLength(1);
    const w = r.workouts[0]; expect(w).toMatchObject({ name: 'Leg, day', start: '2025-03-28T17:29', end: '2025-03-28T18:20' });
    expect(w.entries[0].exerciseId).toBe('squat'); expect(w.entries[0].sets[0].warm).toBe(true); expect(w.entries[0].sets[1].kg).toBeCloseTo(102.06, 2); expect(w.entries[0].sets[1].rir).toBe(2);
    expect(r.newExercises.map((e) => e.name)).toEqual(['Sissy "Squat"']); expect(r.skipped).toEqual([]);
  });
  it('gives the same ids twice', () => { const go = () => importCsv(hevy, 'lb', empty().exercises, 1).workouts[0].id; expect(go()).toBe(go()); });
  it('reads Strong files, both separators, and asks for the unit', () => {
    const a = importCsv('Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE\n2024-05-01 07:10:00,"A",1h,"Pull Up (Assisted)",1,20,8,0,0,"","",\n2024-05-01 07:10:00,"A",1h,"Pull Up (Assisted)",Rest Timer,0,0,0,90,"","",', 'kg', empty().exercises, 1);
    expect(a).toMatchObject({ kind: 'strong', needsUnit: true, sets: 1, skipped: [] }); expect(a.workouts[0].entries[0].exerciseId).toBe('assisted-pull-up');
    const b = importCsv('Workout #;Date;Workout Name;Duration (sec);Exercise Name;Set Order;Weight (kg);Reps;RPE\n1;2024-05-01 07:10:00;A;3600;Deadlift (Barbell);1;100,5;5;9', 'lb', empty().exercises, 1);
    expect(b.workouts[0].entries[0].sets[0]).toMatchObject({ kg: 100.5, reps: 5, rir: 1 }); expect(b.needsUnit).toBe(false);
  });
  it('reads a weight list and drops nonsense', () => {
    const r = importCsv('Date,Weight (lb)\n2025-01-01,200\n2025-01-02,2000\nsoon,190', 'kg', [], 1);
    expect(r.kind).toBe('weights'); expect(r.body).toHaveLength(1); expect(r.body[0].kg).toBeCloseTo(90.72, 2); expect(r.skipped).toHaveLength(2);
  });
  it('does not guess at 3/4/2025', () => { expect(readStamp('3/4/2025')).toBeNull(); expect(readStamp('Mar 4, 2025, 7:05 PM')).toBe('2025-03-04T19:05'); });
  it('does not mistake other files', () => { expect(importCsv('a,b\n1,2', 'kg', [], 1).kind).toBe('unknown'); });
});

describe('csv', () => {
  it('survives a round trip and disarms formulas', () => {
    expect(parseCsv(toCsv([['a "b"', 'c,d', 'e\nf'], ['x', 1, null]]))).toEqual([['a "b"', 'c,d', 'e\nf'], ['x', '1', '']]);
    expect(toCsv([['=HYPERLINK("x")']])).toContain("'=");
  });
});

describe('calendar', () => {
  const o = { from: T, days: 30, names: false, alarmMinutes: [0], stamp: '2026-12-25T10:00:00.000Z' };
  it('names nothing unless asked', () => {
    const d = sampleData(T); const c = calendar(d.protocols, d.doses, o);
    expect(c.reminders).toBeGreaterThan(20); expect(c.events).toBeLessThan(6); expect(c.text.match(/^(SUMMARY|DESCRIPTION):.*$/gm)!.every((l) => /:Scheduled item/.test(l))).toBe(true); expect(calendar(d.protocols, d.doses, { ...o, names: true }).text).toContain('Tirzepatide\\, 7.5 mg');
  });
  it('keeps ids fixed and lines short', () => {
    const d = sampleData(T); const ids = (t: string) => t.match(/^UID:.*$/gm); const c = calendar(d.protocols, d.doses, o).text;
    expect(ids(c)).toEqual(ids(calendar(d.protocols, d.doses, { ...o, stamp: '2026-12-26T10:00:00.000Z' }).text)); expect(new Set(ids(c)).size).toBe(ids(c)!.length);
    expect(c.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true); expect(fold('é'.repeat(80)).split('\r\n ').join('')).toBe('é'.repeat(80));
  });
});
it('suggests the place rested longest', () => { expect(restedSite([], T)).toBe('belly-ll'); });

describe('damaged and odd files', () => {
  const break_ = (f: (d: any) => void) => { const d: any = structuredClone(sampleData(T)); f(d); return () => checkData(d); };
  it('refuses nested damage that would crash a screen later', () => {
    expect(break_(() => {})).not.toThrow();
    for (const f of [
      (d: any) => { d.protocols[0].steps = []; }, (d: any) => { d.protocols[0].steps[0].schedule.times = null; }, (d: any) => { d.doses[0].at = 'yesterday'; },
      (d: any) => { d.doses[0].amount = '5'; }, (d: any) => { d.workouts[0].entries[0].sets[0].kg = null; }, (d: any) => { d.body[0].id = '2026-02-31'; },
      (d: any) => { d.vials[0].mixedOn = 'soon'; }, (d: any) => { d.workouts[0].updatedAt = 'x'; },
    ]) expect(break_(f)).toThrow(/damaged/);
  });
  it('drops settings it cannot use instead of taking them', () => {
    const d: any = structuredClone(sampleData(T)); d.settings.startDay = 'nope'; d.settings.weightUnit = 5; d.settings.strange = true;
    const s: any = checkData(d).settings; expect(s.startDay).toBeNull(); expect(typeof s.weightUnit).toBe('string'); expect(s.strange).toBeUndefined();
  });
  it('joins the two halves of a check-in made on two phones', () => {
    const a = empty(), b = empty();
    a.body = [{ id: T, kg: 90, updatedAt: 5 }]; b.body = [{ id: T, proteinG: 150, updatedAt: 9 }];
    for (const m of [merge(a, b), merge(b, a)]) expect(m.data.body[0]).toMatchObject({ kg: 90, proteinG: 150 });
  });
  it('reads weights with signs, units and either decimal mark', () => {
    expect(readWeight('-20')).toEqual({ v: -20, unit: null }); expect(readWeight('100 kg')).toEqual({ v: 100, unit: 'kg' }); expect(readWeight('225lbs')).toEqual({ v: 225, unit: 'lb' });
    expect(readWeight('1.234,5')!.v).toBe(1234.5); expect(readWeight('72,5')!.v).toBe(72.5); expect(readWeight('')!.v).toBe(0); expect(readWeight('heavy')).toBeNull();
  });
  it('reads the dates of other languages, and slashes only once the order is clear', () => {
    expect(readStamp('28.03.2025')).toBe('2025-03-28T12:00'); expect(readStamp('3 déc. 2025, 18:05')).toBe('2025-12-03T18:05'); expect(readStamp('12 März 2025, 07:00')).toBe('2025-03-12T07:00');
    expect(slashOrder(['03/04/2025', '25/04/2025'])).toBe('dmy'); expect(slashOrder(['03/04/2025', '04/25/2025'])).toBe('mdy'); expect(slashOrder(['03/04/2025'])).toBeNull(); expect(slashOrder(['25/04/2025', '04/25/2025'])).toBeNull();
  });
  it('says which rows it had to leave out', () => {
    const r = importCsv('title,start_time,exercise_title,set_type,weight_kg,reps\nA,"1 Mar 2026, 07:00",Squat (Barbell),normal,heavy,5\nA,"1 Mar 2026, 07:00",Squat (Barbell),normal,100,5', 'kg', empty().exercises, 1);
    expect(r.sets).toBe(1); expect(r.skipped).toEqual([{ row: 2, why: 'Weight not understood: heavy', name: 'Squat (Barbell)' }]);
  });
  it('takes back its own workouts CSV', () => {
    const r = importCsv('date,time,workout,easy,exercise,set,warm_up,weight_kg,reps,reps_left\n2026-03-01,07:15,Push,yes,Bench press,1,yes,40,8,\n2026-03-01,07:15,Push,yes,Bench press,2,,80,5,2', 'lb', empty().exercises, 1);
    expect(r).toMatchObject({ kind: 'ours', needsUnit: false, sets: 2, newExercises: [] }); expect(r.workouts[0]).toMatchObject({ start: '2026-03-01T07:15', easy: true });
    expect(r.workouts[0].entries[0].sets).toMatchObject([{ kg: 40, warm: true }, { kg: 80, reps: 5, rir: 2 }]);
  });
});

describe('what other apps know about a set', () => {
  const file = `title,start_time,exercise_title,superset_id,exercise_notes,set_type,weight_kg,reps,duration_seconds,rpe
A,"1 Mar 2026, 07:00",Bench Press (Barbell),1,Pause on chest,normal,80,5,,8
A,"1 Mar 2026, 07:00",Bench Press (Barbell),1,Pause on chest,dropset,60,8,,
A,"1 Mar 2026, 07:00",Bent Over Row (Barbell),1,,failure,70,8,,
A,"1 Mar 2026, 07:00",Curl Machine Special,,,normal,20,12,,
A,"1 Mar 2026, 07:00",Plank,,,normal,,,60,
A,"1 Mar 2026, 07:00",Running,,,normal,,,,`;
  const r = importCsv(file, 'kg', empty().exercises, 1), es = r.workouts[0].entries;
  it('keeps drop sets, sets to failure, notes and supersets', () => {
    expect(es[0]).toMatchObject({ exerciseId: 'bench', note: 'Pause on chest', link: true });
    expect(es[0].sets).toMatchObject([{ rir: 2 }, { drop: true }]);
    expect(es[1].sets[0].rir).toBe(0); expect(es[1].link).toBeUndefined(); expect(es[2].link).toBeUndefined();
  });
  it('keeps a hold as seconds, and names what it had to leave out', () => { expect(es[3]).toMatchObject({ exerciseId: 'plank', sets: [{ reps: 60 }] }); expect(r.lost).toEqual(['Running']); });
});
