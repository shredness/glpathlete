import { describe, expect, it } from 'vitest';
import { addDays } from '../../src/core/dates';
import { empty } from '../../src/core/defaults';
import { byTotal } from '../../src/core/exercises';
import { filledIn } from '../../src/core/importers';
import { openPack, readText } from '../../src/core/otherapps';
import { sessionsOf } from '../../src/core/strength';
import { csvRows } from '../../src/core/tables';
import { toCsv } from '../../src/core/csv';
import { alike, before, reportTotal, totalsOf } from '../../src/core/totals';
import type { Exercise, Workout } from '../../src/core/types';

const swing = empty().exercises.find((e) => e.id === 'kb-swing')!, KG = 32;
const w = (day: string, reps: number[], x: { kg?: number; mins?: number; easy?: boolean } = {}): Workout => ({ id: day, updatedAt: 1, name: 'Bells', start: `${day}T10:00`, end: `${day}T10:30`, ...(x.easy ? { easy: true } : {}), entries: [{ exerciseId: 'kb-swing', ...(x.mins ? { mins: x.mins } : {}), sets: reps.map((r) => ({ kg: x.kg ?? KG, reps: r, done: true })) }] });
const read = (ws: Workout[], start = '2026-10-01', asOf = '2026-12-20', ex: Exercise = swing) => reportTotal(ex, totalsOf(ex, ws), start, asOf)!;

describe('a lift scored by its session', () => {
  it('is every swing until told otherwise, and no other lift until asked', () => {
    expect(byTotal(swing)).toBe(true);
    expect(byTotal({ ...swing, total: false })).toBe(false);
    const bench = empty().exercises.find((e) => e.id === 'bench')!;
    expect(byTotal(bench)).toBe(false); expect(byTotal({ ...bench, total: true })).toBe(true);
    expect(sessionsOf(swing, [w('2026-12-01', [20])], [])).toEqual([]);
  });
  it('adds up the working reps, without warm-ups, and beats last time by the total and not by the top set', () => {
    const a = w('2026-12-07', [20, 14, 14, 13]), b = w('2026-12-14', [16, 16, 16, 16]);
    b.entries[0].sets.unshift({ kg: KG, reps: 10, warm: true, done: true });
    const all = totalsOf(swing, [a, b]);
    expect(all.map((t) => t.reps)).toEqual([61, 64]);
    expect(before(all[1], all)!.reps).toBe(61);
  });
  it('never sets one long block against several sets, or another weight, or another length of time', () => {
    const t = (...a: Parameters<typeof w>) => totalsOf(swing, [w(...a)])[0];
    expect(alike(t('2026-12-01', [300]), t('2026-12-08', [20, 15, 15]))).toBe(false);
    expect(alike(t('2026-12-01', [20, 20]), t('2026-12-08', [20, 20], { kg: 24 }))).toBe(false);
    expect(alike(t('2026-12-01', [230], { mins: 20 }), t('2026-12-08', [220], { mins: 13 }))).toBe(false);
    expect(alike(t('2026-12-01', [230], { mins: 20 }), t('2026-12-08', [250], { mins: 21 }))).toBe(true);
    expect(alike(t('2026-12-01', [20, 20]), t('2026-12-08', [20, 20], { mins: 20 }))).toBe(true);
  });
  it('measures from the first sessions done this way when the way changed, and calls no fall', () => {
    const blocks = ['2026-09-20', '2026-09-27', '2026-10-04'].map((d, i) => w(d, [230 + i * 5], { mins: 20 }));
    const sets = [50, 52, 60, 70, 80, 90].map((n, i) => w(addDays('2026-11-11', i * 7), Array(5).fill(n / 5)));
    const r = read([...blocks, ...sets]);
    expect(r).toMatchObject({ verdict: 'up', since: '2026-11-11', last: { reps: 90 }, prev: { reps: 80 }, base: { reps: 52 }, now: { reps: 90 } });
  });
  it('leaves easy sessions out of the comparison and says when there is too little', () => {
    const r = read([w('2026-12-01', [10, 10]), w('2026-12-08', [11, 11]), w('2026-12-15', [4, 4], { easy: true })]);
    expect(r.last.reps).toBe(22); expect(r.verdict).toBe('unclear'); expect(r.why).toMatch(/Nothing to compare/);
  });
  it('leaves a long block of another lift out of strength, and keeps its ordinary sets', () => {
    const bench = empty().exercises.find((e) => e.id === 'bench')!;
    const on = (day: string, reps: number, mins?: number): Workout => ({ ...w(day, []), entries: [{ exerciseId: 'bench', ...(mins ? { mins } : {}), sets: [{ kg: 60, reps, done: true }] }] });
    expect(sessionsOf(bench, [on('2026-12-01', 80, 10), on('2026-12-02', 5, 10), on('2026-12-03', 20)], []).map((s) => s.day)).toEqual(['2026-12-02', '2026-12-03']);
  });
});

describe('the time of a block from Agon', () => {
  const set = (reps: number, time: number) => ({ reps, rawLoad: 70, trueLbs: 70, vol: reps * 70, time });
  const file = JSON.stringify({ format: 'agon-backup', version: 1, dose_times_are_local: true, settings: {}, tables: { daily_metrics: [], protocols: [], inventory_items: [], dose_events: [], sessions: [['2026-06-01', [set(210, 20)]], ['2026-11-01', [set(12, 0.5), set(11, 0.5)]]].map(([date, sets]) => ({ date, bw: 180, exercises: [{ name: 'KB Swings', tool: 'Kettlebell', mult: 1, isBW: false, sets }] })) } });
  const { res } = openPack(readText(file), { exercises: empty().exercises, protocols: [], doses: [], vials: [], today: '2026-12-20', stampMs: 5 }, 'lb');
  it('comes along for the long one and is not made up from the short ones', () => expect(res!.workouts.map((x) => x.entries[0].mins)).toEqual([20, undefined]));
  it('is added to workouts imported before, unless their sets were changed since', () => {
    const old = res!.workouts.map((x) => ({ ...x, note: 'mine', entries: x.entries.map(({ mins, ...e }) => e) }));
    expect(filledIn(old, res!.workouts)).toEqual([{ ...old[0], entries: [{ ...old[0].entries[0], mins: 20 }] }]);
    expect(filledIn(res!.workouts, res!.workouts)).toEqual([]);
    old[0].entries[0].sets = [{ ...old[0].entries[0].sets[0], reps: 200 }];
    expect(filledIn(old, res!.workouts)).toEqual([]);
  });
  it('survives the spreadsheet this app writes', () => {
    const d = { ...empty(), workouts: [w('2026-12-01', [20, 15, 15], { mins: 20 })] };
    const back = openPack(readText(toCsv(csvRows('workouts', d))), { exercises: d.exercises, protocols: [], doses: [], vials: [], today: '2026-12-20', stampMs: 5 }, 'kg');
    expect(back.res!.workouts[0].entries[0]).toMatchObject({ mins: 20, sets: [{ reps: 20 }, { reps: 15 }, { reps: 15 }] });
  });
});

describe('a Deload phase in Agon', () => {
  const at = (date: string) => ({ date, bw: 180, exercises: [{ name: 'Back Squat', tool: 'Bar', mult: 1, isBW: false, sets: [{ reps: 5, rawLoad: 200, trueLbs: 200, vol: 1000, time: 1.5 }] }] });
  const phase = (phase_type: string, start_date: string, end_date: string | null) => ({ phase_type, start_date, end_date });
  const file = JSON.stringify({ format: 'agon-backup', version: 1, dose_times_are_local: true, settings: {}, tables: { daily_metrics: [], protocols: [], inventory_items: [], dose_events: [], phases: [phase('Recomp', '2026-11-23', null), phase('Deload', '2026-11-16', '2026-11-23'), phase('Cut', '2026-10-01', '2026-11-16')], sessions: ['2026-11-15', '2026-11-16', '2026-11-20', '2026-11-23'].map(at) } });
  const pack = readText(file), { res } = openPack(pack, { exercises: empty().exercises, protocols: [], doses: [], vials: [], today: '2026-12-20', stampMs: 5 }, 'lb');
  it('marks its workouts easy, and gives a shared day to the phase that begins on it', () => {
    expect(res!.workouts.map((x) => [x.easy, x.deload])).toEqual([[undefined, undefined], [true, true], [true, true], [undefined, undefined]]);
    expect(pack.file!.notes.join(' ')).toContain('2 workouts fell in a Deload phase and are marked easy');
  });
  it('reaches workouts already here, but not one marked as not easy by hand', () => {
    const old = res!.workouts.map(({ easy, deload, ...x }) => x as Workout);
    expect(filledIn(old, res!.workouts).map((x) => [x.start.slice(0, 10), x.easy])).toEqual([['2026-11-16', true], ['2026-11-20', true]]);
    expect(filledIn(old.map((x) => ({ ...x, easy: false })), res!.workouts)).toEqual([]);
  });
});
