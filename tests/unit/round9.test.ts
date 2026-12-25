import { describe, expect, it } from 'vitest';
import { makeBackup, merge, readBackup, stampDay } from '../../src/core/backup';
import { addTo, measured } from '../../src/core/body';
import { compound } from '../../src/core/compounds';
import { toCsv } from '../../src/core/csv';
import { importDoses } from '../../src/core/doselog';
import { sampleData } from '../../src/core/sample';
import { csvRows } from '../../src/core/tables';
import { empty } from '../../src/core/defaults';
import { addDays } from '../../src/core/dates';
import { overview } from '../../src/core/insight';
import { notices } from '../../src/core/notices';
import { importCsv } from '../../src/core/importers';
import { reading, records } from '../../src/core/strength';
import type { BodyDay, Data, Dose, Protocol, Workout } from '../../src/core/types';
const t0 = '2026-08-03', at = (n: number) => addDays(t0, n);
const lift = (id: string, n: number, kg: number, reps = 5, x: any = {}, h = '10:00'): Workout => ({ id: `${id}${n}${h}`, updatedAt: 0, name: 'A', start: `${at(n)}T${h}`, entries: [{ exerciseId: id, sets: [{ kg, reps, done: true, ...x }] }] });
const every7 = { every: 'days' as const, n: 7, days: [], times: ['08:00'] };
const data = (x: Partial<Data>): Data => { const d = empty(); return { ...d, ...x, settings: { ...d.settings, startDay: t0, weightUnit: 'kg' } }; };
const days = (a: number, b: number, by: number) => Array.from({ length: Math.floor((b - a) / by) + 1 }, (_, i) => a + i * by);
const body = (to: number, f: (n: number) => number) => days(-21, to, 1).map((n): BodyDay => ({ id: at(n), updatedAt: 0, kg: f(n) }));

import { checkRestart, checkGap } from '../../src/core/mix';
import { lighterBody } from '../../src/core/strength';
const { env } = (globalThis as any).process;
const imp = (t: string, u: 'kg'|'lb' = 'kg') => importCsv(t, u, empty().exercises, 0);
const sets = (id: string, n: number, ss: any[]): Workout => ({ id: `${id}${n}`, updatedAt: 0, name: 'A', start: `${at(n)}T10:00`, entries: [{ exerciseId: id, sets: ss.map(([kg, reps]) => ({ kg, reps, done: true })) }] });
const L = (d: Data, n: number, id: string) => overview(d, at(n))!.strength.lifts.find((l) => l.exercise.id === id)!;

it('lean percent is not kilograms', () => { const r = imp('Date,Weight (kg),Lean Mass (%)\n2026-08-03,90,75%'); expect(r.body[0].leanKg).toBeUndefined(); });
it('lean over weight is dropped', () => { const r = imp('Date,Weight (kg),Lean Mass (kg)\n2026-08-03,70,95'); expect(r.body[0].leanKg).toBeUndefined(); });
it('waist inches no unit', () => { const r = imp('Date,Weight (lb),Waist\n2026-08-03,250,42','lb'); expect(r.body[0].waistCm).not.toBe(42); });
it('comma decimals of three places', () => { const r = imp('Date;Workout Name;Exercise Name;Set Order;Weight (kg);Reps\n2026-08-03 10:00:00;A;Bench Press;1;61,235;5'); expect(r.workouts[0]?.entries[0].sets[0].kg ?? 0).toBeLessThan(100); });
it('scan method survives our own csv', () => { const r = imp('date,weight_kg,waist_cm,body_fat_pct,lean_mass_kg,measured_with\n2026-08-03,90,,30,60,dexa\n2026-09-03,88,,24,64,scale'); const m = measured(r.body, '2026-10-01').find((x) => x.key === 'fatPct')!; expect(m.last).toBeNull(); });
it('waist only day survives our own csv', () => { const r = imp('date,weight_kg,waist_cm,body_fat_pct\n2026-08-03,90,100,\n2026-08-10,,98,'); expect(r.body.length).toBe(2); });
it('matched set this month beside a harder one', () => {
  const d = data({ workouts: [...days(-6, 6, 6).map((n) => sets('assisted-pull-up', n, [[40, 8]])), sets('assisted-pull-up', 60, [[40, 8]]), sets('assisted-pull-up', 64, [[35, 6]])], body: body(66, (n) => 100 - 15 * Math.max(0, n) / 66) });
  const l = L(d, 66, 'assisted-pull-up'); expect(l.verdict === 'below' && !lighterBody(l)).toBe(false); });
it('one rep fewer on a lighter body', () => {
  const d = data({ workouts: [...days(-6, 6, 6).map((n) => lift('pull-up', n, 0, 10)), lift('pull-up', 60, 0, 9), lift('pull-up', 64, 0, 9)], body: body(66, (n) => 100 - 12 * Math.max(0, n) / 66) });
  const l = L(d, 66, 'pull-up'); expect(l.verdict === 'below' && !lighterBody(l)).toBe(false); });
it('slide with the same reps', () => {
  const d = data({ workouts: [...days(0, 28, 7).map((n) => lift('pull-up', n, 0, 10)), lift('pull-up', 35, 0, 9)], body: body(35, (n) => 100 - 1.2 * Math.max(0, n) / 7) });
  const n = notices(d, at(35)).find((x) => x.id.startsWith('slide-')); expect(n).toBeUndefined(); });
it('rep scheme changed is not coming back', () => {
  const ids = empty().exercises.filter((e) => e.kind === 'weight').slice(0, 6).map((e) => e.id);
  const d = data({ workouts: days(-14, 70, 7).flatMap((n) => ids.map((id, i) => (n > 30 && i > 1 ? lift(id, n, 79, 12) : lift(id, n, 100, 5)))) });
  const s = overview(d, at(70))!.strength; expect(s.back).toBeNull(); });
it('early weeks are not coming back', () => {
  const ids = empty().exercises.filter((e) => e.kind === 'weight').slice(0, 6).map((e) => e.id);
  const d = data({ workouts: [...days(-14, 7, 7).flatMap((n) => ids.map((id) => lift(id, n, 100))), ...[10, 14].flatMap((n) => ids.slice(0, 2).map((id) => lift(id, n, 100))), ...[12].flatMap((n) => ids.slice(2).map((id) => lift(id, n, 100)))] });
  const s = overview(d, at(15))!.strength; expect(s.back).toBeNull(); });
const prot = (x: any = {}): Protocol => ({ id: 'p', updatedAt: 0, name: 'Tirzepatide', compoundId: 'tirzepatide', route: 'injection', unit: 'mg', color: 0, endDate: null, steps: [{ id: 'a', from: at(0), amount: 2.5, schedule: every7 }, { id: 'b', from: at(28), amount: 5, schedule: every7 }], ...x });
const shots = (to: number) => days(0, to, 7).map((n): Dose => ({ id: `d${n}`, updatedAt: 0, protocolId: 'p', at: `${at(n)}T08:00`, slot: `${at(n)}#08:00`, status: 'taken', amount: n < 28 ? 2.5 : 5, unit: 'mg' }));
it('lifts done twice are not said to be missing', () => {
  const w = days(0, 42, 3).flatMap((n) => [lift('squat', n, 140), n < 28 ? lift('bench', n, 100, 5) : lift('bench', n, 84, 10)]);
  const d = data({ protocols: [prot()], doses: shots(42), workouts: w }); const n = notices(d, at(42)).find((x) => x.id.startsWith('dose-')); expect(n?.body ?? '').not.toContain('not done twice'); });
it('seven missed tablets', () => { const c = compound('orforglipron', 'oral'); const last: Dose = { ...shots(0)[0], at: '2026-08-03T08:00' }; expect(checkRestart('2026-08-11T08:00', last, c)).not.toBeNull(); });
it('restart counts real hours', () => { const was = env.TZ; env.TZ = 'Asia/Tokyo'; const c = compound('liraglutide', 'injection'); const r = checkRestart('2026-08-06T20:00', { ...shots(0)[0], at: '2026-08-03T12:00', off: -420 }, c); env.TZ = was; expect(r).toBeNull(); });
it('editing a dose logged in another zone', () => { const was = env.TZ; env.TZ = 'America/Los_Angeles'; const sch = { ...every7, n: 1 }; const p = prot({ compoundId: null, steps: [{ id: 'a', from: at(0), amount: 1, schedule: sch }] }); const o = [3, 5].map((n): Dose => ({ ...shots(0)[0], id: 'x' + n, at: `${at(n)}T08:00`, off: 540 })); const r = checkGap(p, `${at(4)}T08:00`, o, sch, null, undefined, 540); env.TZ = was; expect(r).toBeNull(); });
it('reps past 15 at one weight in the verdict', () => { const d = data({ workouts: [...days(-14, 0, 7).map((n) => lift('squat', n, 60, 25)), lift('squat', 50, 60, 16), lift('squat', 54, 60, 16)] }); const l = L(d, 55, 'squat'); expect(l.verdict).toBe('below'); });
it('random', () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const bad: string[] = [];
  const kinds = ['squat', 'pull-up', 'assisted-pull-up'];
  for (let t = 0; t < 400; t++) {
    const ws: Workout[] = []; const bw = body(80, (n) => 100 - rnd() * 0.5 - 0.1 * Math.max(0, n));
    for (let n = -20; n < 80; n += 2 + Math.floor(rnd() * 4)) ws.push({ ...lift('squat', n, 1), id: 'w' + n, easy: rnd() < 0.1, entries: kinds.filter(() => rnd() < 0.7).map((id) => ({ exerciseId: id, sets: [0, 1, 2].map(() => ({ kg: (id === 'squat' ? 100 : 0) + Math.round(rnd() * 8) * 2.5, reps: 3 + Math.floor(rnd() * 16), done: true, ...(rnd() < 0.4 ? { rir: Math.floor(rnd() * 4) } : {}) })) })) });
    const run = (w: Workout[]) => { const d = data({ workouts: w, body: bw }), o = overview(d, at(80))!; const last = [...ws].filter((x) => x.entries.length).at(-1)!; return JSON.stringify([o.strength.ratio, o.strength.lifts.map((l) => [l.exercise.id, l.verdict, l.ratio?.toFixed(6)]), kinds.map((k) => { const a = o.map.get(k), m = a?.find((s) => s.workoutId === last.id); return m && [reading(m, a!, t0).word, reading(m, a!, t0).under]; }), records(last, d.exercises, o.map).map((r) => r.exercise.id + r.kind)]); };
    const a = run(ws); 
    if (run([...ws].reverse()) !== a) bad.push('order' + t);
    if (run(ws.map((w) => ({ ...w, entries: w.entries.map((e) => ({ ...e, sets: [{ kg: e.exerciseId === 'squat' ? 200 : 60, reps: 5, warm: true, done: true }, ...e.sets] })) }))) !== a) bad.push('warm' + t);
    { const z = run(ws.map((w) => ({ ...w, entries: w.entries.map((e) => ({ ...e, sets: [...e.sets].reverse() })) }))); if (JSON.parse(z)[1].some((l: any, i: number) => l[1] !== JSON.parse(a)[1][i][1])) { const q = (w: Workout[]) => { const d = data({ workouts: w, body: bw }), l = L(d, 80, 'pull-up'); return JSON.stringify([l.base, l.now, l.ratio]); }; const rv = ws.map((w) => ({ ...w, entries: w.entries.map((e) => ({ ...e, sets: [...e.sets].reverse() })) }));
      const m = (w: Workout[]) => overview(data({ workouts: w, body: bw }), at(80))!.map.get('pull-up')!; const A = m(ws), B = m(rv); bad.push(q(ws) + ' VS ' + q(rv) + ' SESS ' + JSON.stringify(A.flatMap((s, i) => JSON.stringify(s) !== JSON.stringify(B[i]) ? [[s.day, s.best, B[i].best, s.plain, B[i].plain]] : []))); } }
    if (run([...ws, { ...lift('squat', 41, 1), id: 'ez', easy: true, entries: kinds.map((id) => ({ exerciseId: id, sets: [{ kg: id === 'assisted-pull-up' ? 60 : id === 'squat' ? 40 : 0, reps: 3, done: true }] })) }]) !== a.replace(/x^/, '')) bad.push('easyday' + t);
    if (run(ws.map((w) => ({ ...w, entries: w.entries.map((e) => ({ ...e, sets: [...e.sets, { kg: e.exerciseId === 'assisted-pull-up' ? 60 : e.exerciseId === 'squat' ? 60 : 0, reps: 2, done: true }] })) }))) !== a) bad.push('light' + t);
  }
  expect(bad).toEqual([]); });
it('leading set order', () => {
  const mk = (rev: boolean) => { const day = (n: number, ss: any[]): Workout => ({ ...lift('squat', n, 1), entries: [{ exerciseId: 'squat', sets: (rev ? [...ss].reverse() : ss).map((x) => ({ done: true, ...x })) }] });
    const d = data({ workouts: [day(-7, [{ kg: 100, reps: 5, rir: 3 }]), day(0, [{ kg: 100, reps: 5, rir: 3 }]), day(50, [{ kg: 100, reps: 5, rir: 2 }, { kg: 100, reps: 7 }]), day(54, [{ kg: 100, reps: 5, rir: 2 }, { kg: 100, reps: 7 }])] }); return L(d, 55, 'squat'); };
  const a = mk(false), b = mk(true); expect([a.ratio, a.verdict]).toEqual([b.ratio, b.verdict]); });
it('missed set survives our csv', () => { const r = imp('date,time,workout,easy,exercise,set,warm_up,weight_kg,reps,reps_left,drop,seconds,exercise_note,missed\n2026-08-03,10:00,A,,Back squat,1,,140,5,,,,,\n2026-08-03,10:00,A,,Back squat,2,,150,0,,,,,yes'); expect(r.workouts[0].entries[0].sets.length).toBe(2); });
it('set order ties', () => {
  const mk = (rev: boolean) => { const day = (n: number, ss: any[]): Workout => ({ ...lift('squat', n, 1), entries: [{ exerciseId: 'squat', sets: (rev ? [...ss].reverse() : ss).map((x) => ({ done: true, ...x })) }] });
    const d = data({ workouts: [day(-7, [{ kg: 100, reps: 7 }]), day(0, [{ kg: 100, reps: 7 }]), day(50, [{ kg: 100, reps: 4, rir: 0 }, { kg: 100, reps: 2, rir: 2 }]), day(54, [{ kg: 100, reps: 3, rir: 3 }, { kg: 100, reps: 6 }])] }); const l = L(d, 55, 'squat'); return [l.ratio, l.verdict]; };
  expect(mk(false)).toEqual(mk(true)); });

it('names in other alphabets stay apart, drugs and lifts', () => {
  const r = importDoses('date,name,dose\n2026-08-03,Семаглутид,0.25 mg\n2026-08-03,Тирзепатид,2.5 mg\n2026-08-03,БПЦ,250 mcg', [], [], '2026-08-10', 0);
  expect(r.protocols.map((p) => p.name).sort()).toEqual(['БПЦ', 'Семаглутид', 'Тирзепатид']);
  const w = imp('date,workout,exercise,weight_kg,reps\n2026-08-03,A,Жим,100,5\n2026-08-03,A,Присед,140,5');
  expect(w.workouts[0].entries).toHaveLength(2); expect(w.newExercises.map((e) => e.name)).toEqual(['Жим', 'Присед']);
});
it('a drug taken a way no label covers gets no timing advice', () => {
  expect(compound('tirzepatide', 'oral')).toMatchObject({ late: undefined, minGapH: undefined }); expect(compound('tirzepatide', 'injection')!.late).toBeTruthy(); expect(compound('tirzepatide')!.late).toBeTruthy();
});
it('our own files come back whole', () => {
  const d = sampleData(at(140)), kept = { ...d, exercises: [...d.exercises, { id: 'x1', updatedAt: 0, name: 'Присед у стены', area: 'Legs', kind: 'bodyweight' as const, share: 0.5 }] } as Data;
  kept.workouts = [...kept.workouts, { id: 'z', updatedAt: 0, name: '=Late', start: '2026-12-01T23:30', end: '2026-12-02T00:20', note: '-felt off, "ok"\nsecond line', entries: [{ exerciseId: 'x1', link: true, note: '+wide', sets: [{ kg: 0, reps: 9, done: true }, { kg: 0, reps: 0, missed: true, done: true }] }, { exerciseId: 'squat', sets: [{ kg: 140, reps: 5, rir: 2, done: true, drop: true }] }] }];
  kept.body = [...kept.body.filter((b) => b.id !== '2026-12-30'), { id: '2026-12-30', updatedAt: 0, fatPct: 30, leanKg: 60, scan: 'dexa', effects: { nausea: 2, 'own:Cold hands': 1 }, energy: 3, note: '-rough' }];
  const w = imp(toCsv(csvRows('workouts', kept))), b = imp(toCsv(csvRows('body', kept)));
  expect(w.skipped).toEqual([]); expect(b.skipped).toEqual([]);
  const last = w.workouts.find((x) => x.start === '2026-12-01T23:30')!;
  expect(last).toMatchObject({ name: '=Late', end: '2026-12-02T00:20', note: '-felt off, "ok"\nsecond line', entries: [{ link: true, note: '+wide', sets: [{ reps: 9 }, { missed: true, reps: 0 }] }, { exerciseId: 'squat', sets: [{ rir: 2, drop: true }] }] });
  expect(w.newExercises[0]).toMatchObject({ kind: 'bodyweight', share: 0.5 });
  expect(w.workouts).toHaveLength(kept.workouts.length);
  expect(b.body.at(-1)).toMatchObject({ fatPct: 30, leanKg: 60, scan: 'dexa', effects: { nausea: 2, 'own:Cold hands': 1 }, energy: 3, note: '-rough' });
  expect(b.body.at(-1)!.kg).toBeUndefined();
});
it('an import adds to a day and never writes over it', () => {
  const was: BodyDay = { id: at(0), updatedAt: 5, fatPct: 30, scan: 'dexa' };
  expect(addTo(was, { id: at(0), updatedAt: 9, kg: 90, fatPct: 24, leanKg: 61, scan: 'scale' })).toEqual({ ...was, kg: 90, when: { kg: 1 } });
  expect(addTo({ ...was, kg: 91 }, { id: at(0), updatedAt: 9, kg: 90 })).toBeNull();
});

describe('one day on two phones', () => {
  const at = 1_800_000_000_000, h = 3_600_000;
  const log = (r: BodyDay): Data => ({ ...empty(), body: [r] });
  const first = stampDay(undefined, { id: '2026-12-20', updatedAt: at - 9 * h, kg: 90, proteinG: 100 });
  it('keeps the later answer to each question, not the later record', () => {
    const a = stampDay(first, { ...first, kg: 89, updatedAt: at - 5 * h }), b = stampDay(first, { ...first, proteinG: 150, updatedAt: at - 2 * h });
    for (const d of [merge(log(a), log(b), at).data, merge(log(b), log(a), at).data]) expect(d.body[0]).toMatchObject({ kg: 89, proteinG: 150, updatedAt: at - 2 * h });
  });
  it('lets a weight taken out later stay out, and one typed again later come back', () => {
    const out = stampDay(first, { id: first.id, proteinG: 100, cleared: ['kg'], when: first.when, updatedAt: at - 5 * h });
    const other = stampDay(first, { ...first, proteinG: 120, updatedAt: at - 3 * h });
    for (const d of [merge(log(out), log(other), at).data, merge(log(other), log(out), at).data]) { expect(d.body[0].kg).toBeUndefined(); expect(d.body[0].proteinG).toBe(120); expect(d.body[0].cleared).toEqual(['kg']); }
    const again = stampDay(out, { ...out, kg: 88, cleared: undefined, updatedAt: at - h });
    for (const d of [merge(log(out), log(again), at).data, merge(log(again), log(out), at).data]) expect(d.body[0].kg).toBe(88);
  });
  it('gives the same day whichever way round, for any two histories', () => {
    let s = 7; const rnd = (n: number) => (s = (s * 1103515245 + 12345) % 2147483648) % n;
    const grow = (r: BodyDay, t: number) => { for (let i = 0; i < 4; i++) { t += 1 + rnd(5) * 1000; const k = (['kg', 'proteinG', 'energy', 'note'] as const)[rnd(4)]; const n: any = { ...r, updatedAt: t }; if (rnd(3)) { n[k] = k === 'note' ? `n${t}` : 40 + rnd(100); n.cleared = (r.cleared ?? []).filter((x) => x !== k); } else { delete n[k]; n.cleared = [...new Set([...(r.cleared ?? []), k])]; } if (!n.cleared.length) delete n.cleared; r = stampDay(r, n); } return r; };
    for (let i = 0; i < 300; i++) {
      const a = grow(first, at - 5 * h), b = grow(first, at - 5 * h + 1 + rnd(9000));
      const [x, y] = [merge(log(a), log(b), at).data.body[0], merge(log(b), log(a), at).data.body[0]];
      const tie = Object.keys(x.when!).some((k) => a.when?.[k] === b.when?.[k] && a.when![k] !== first.when![k]);
      if (!tie) expect(y).toEqual(x);
      expect(merge(log(x), log(a), at).data.body[0]).toEqual(x);
    }
  });
  it('a time from a clock that ran ahead does not win', () => {
    const ahead = { ...first, kg: 19, updatedAt: at + 400 * 24 * h, when: { kg: at + 400 * 24 * h, proteinG: at - 9 * h } };
    expect(merge(log(first), log(ahead), at).data.body[0].kg).toBe(90);
  });
});

describe('a backup that will not open says why', () => {
  const text = (o: object) => JSON.stringify({ app: 'glpathlete', format: 1, exportedAt: 'x', ...o });
  it('cut short', async () => { await expect(readBackup((await makeBackup(empty(), '', 'x')).slice(0, 500), '')).rejects.toThrow('cut short'); await expect(readBackup('{"a":', '')).rejects.toThrow('not a glpathlete backup'); });
  it('from a newer version', async () => {
    const odd = { ...empty(), workouts: [{ id: 1 }] };
    await expect(readBackup(text({ version: '99.0.0', data: odd }), '')).rejects.toThrow('newer version');
    await expect(readBackup(text({ version: '0.0.1', data: odd }), '')).rejects.not.toThrow('newer version');
  });
});
