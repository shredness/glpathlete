import { describe, expect, it } from 'vitest';
import { addDays } from '../../src/core/dates';
import { empty } from '../../src/core/defaults';
import type { Break, Data } from '../../src/core/types';
import { turns, workOf } from '../../src/core/work';

const START = '2026-10-05', bench = empty().exercises.find((e) => e.id === 'bench')!, day = (i: number, gap = 7) => addDays('2026-09-07', i * gap);
/** a session every so many days from a month before the start, each with this many sets of five at 100 kg */
const log = (sets: number[], gap = 7, breaks: Break[] = []): Data => ({ ...empty(), breaks, workouts: sets.flatMap((n, i) => (n < 0 ? [] : [{ id: `${i}`, updatedAt: 1, name: 'A', start: `${day(i, gap)}T10:00`, entries: [{ exerciseId: 'bench', sets: Array.from({ length: n }, () => ({ kg: 100, reps: 5, done: true })) }] }])) });
const read = (d: Data) => workOf(d, bench, START, d.workouts.at(-1)!.start.slice(0, 10));
const flat = (n: number, k: number) => Array<number>(k).fill(n);

describe('the work done on a lift', () => {
  it('is up, down or about the same against the start', () => {
    expect(read(log([...flat(4, 6), ...flat(5, 8)]))).toMatchObject({ word: 'up', was: 2000, now: 2500, since: null });
    expect(read(log([...flat(4, 6), ...flat(2, 8)]))).toMatchObject({ word: 'down' });
    expect(read(log([...flat(10, 6), ...flat(11, 8)]))).toMatchObject({ word: 'same' });
  });
  it('is the same for a lift that comes round every nine or five days, whatever week it falls in', () => {
    for (const gap of [3, 4, 5, 9]) for (let k = Math.ceil(80 / gap); k < Math.ceil(80 / gap) + 6; k++) expect(read(log(flat(4, k), gap))!.ratio).toBeCloseTo(1, 6);
  });
  it('calls no change when a heavy and a light day take turns and the count of each happens to differ', () => {
    for (let k = 14; k < 22; k++) expect(['same', 'loose']).toContain(read(log(Array.from({ length: k }, (_, i) => (i % 2 ? 2 : 6))))!.word);
  });
  it('sees less training when the sessions move further apart', () => {
    const d = log(flat(4, 6)), last = d.workouts.at(-1)!;
    for (let i = 1; i <= 5; i++) d.workouts.push({ ...last, id: `x${i}`, start: `${addDays(last.start.slice(0, 10), i * 9)}T10:00` });
    // someone who trains other lifts in between, so the wait is not a gap in the log
    for (let i = 0; i < 60; i += 3) d.workouts.push({ ...last, id: `o${i}`, start: `${addDays('2026-10-06', i)}T18:00`, entries: [] });
    expect(workOf(d, bench, START, '2026-11-26')).toMatchObject({ word: 'down' });
  });
  it('is not pulled down by a deload, time off, a gap in the log, warm-ups or a missing weight', () => {
    const now = [...flat(4, 8), 1, ...flat(4, 5)], steady = { word: 'same', now: 2000 };
    let d = log(now); Object.assign(d.workouts[8], { easy: true, deload: true }); expect(read(d)).toMatchObject({ ...steady, light: [{ day: day(8), v: 500, deload: true }] });
    d = log(flat(4, 14), 7, [{ id: 'b', updatedAt: 1, from: day(8), to: addDays(day(8), 4), why: 'trip' }]); expect(read(d)).toMatchObject(steady);
    expect(read(log([...flat(4, 8), -1, ...flat(4, 5)]))).toMatchObject(steady);
    d = log(now); d.workouts[8].entries[0].sets = [{ kg: 0, reps: 5, done: true }, { kg: 100, reps: 5, done: true }]; expect(read(d)).toMatchObject(steady);
    d = log(flat(4, 14)); d.workouts[10].entries[0].sets.push({ kg: 60, reps: 10, warm: true, done: true }); expect(read(d)).toMatchObject(steady);
  });
  it('does not count the days since the last session, and says nothing with too little', () => {
    expect(turns(log(flat(4, 3)), bench, '2026-10-30')).toHaveLength(2);
    expect(workOf(log(flat(4, 14)), bench, START, addDays(day(13), 6))).toMatchObject({ word: 'same' });
    expect(read(log(flat(4, 6)))).toBeNull();
    expect(workOf(empty(), bench, START, '2026-12-01')).toBeNull();
  });
  it('counts reps where the body is the load, so a lighter body is not less work', () => {
    const pull = empty().exercises.find((e) => e.id === 'pull-up')!, d = log(flat(4, 14));
    for (const w of d.workouts) { w.entries[0].exerciseId = 'pull-up'; for (const s of w.entries[0].sets) s.kg = 0; }
    expect(workOf(d, pull, START, day(13))).toMatchObject({ unit: 'reps', word: 'same', now: 20 });
  });
  it('measures a lift begun later from its own first weeks', () => expect(workOf(log(flat(4, 20)), bench, '2026-08-01', day(19))).toMatchObject({ since: '2026-09-07', word: 'same' }));
});
