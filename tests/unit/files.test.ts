import { describe, expect, it } from 'vitest';
import { BackupError, checkData, makeBackup, merge, readBackup } from '../../src/core/backup';
import { parseCsv, toCsv } from '../../src/core/csv';
import { empty } from '../../src/core/defaults';
import { calendar, fold } from '../../src/core/ics';
import { importCsv, readStamp } from '../../src/core/importers';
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
    expect(r).toMatchObject({ kind: 'hevy', sets: 3, needsUnit: false }); expect(r.workouts).toHaveLength(1);
    const w = r.workouts[0]; expect(w).toMatchObject({ name: 'Leg, day', start: '2025-03-28T17:29', end: '2025-03-28T18:20' });
    expect(w.entries[0].exerciseId).toBe('squat'); expect(w.entries[0].sets[0].warm).toBe(true); expect(w.entries[0].sets[1].kg).toBeCloseTo(102.06, 2); expect(w.entries[0].sets[1].rir).toBe(2);
    expect(r.newExercises.map((e) => e.name)).toEqual(['Sissy "Squat"']); expect(r.skipped).toEqual([{ row: 5, why: 'No reps (timed or distance set)' }]);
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
    expect(c.events).toBeGreaterThan(20); expect(c.text.match(/^(SUMMARY|DESCRIPTION):.*$/gm)!.every((l) => /:Scheduled item/.test(l))).toBe(true); expect(calendar(d.protocols, d.doses, { ...o, names: true }).text).toContain('Tirzepatide\\, 7.5 mg');
  });
  it('keeps ids fixed and lines short', () => {
    const d = sampleData(T); const ids = (t: string) => t.match(/^UID:.*$/gm); const c = calendar(d.protocols, d.doses, o).text;
    expect(ids(c)).toEqual(ids(calendar(d.protocols, d.doses, { ...o, stamp: '2026-12-26T10:00:00.000Z' }).text)); expect(new Set(ids(c)).size).toBe(ids(c)!.length);
    expect(c.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true); expect(fold('é'.repeat(80)).split('\r\n ').join('')).toBe('é'.repeat(80));
  });
});
it('suggests the place rested longest', () => { expect(restedSite([], T)).toBe('belly-ll'); });
