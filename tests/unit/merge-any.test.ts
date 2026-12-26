import { expect, it } from 'vitest';
import { checkData, merge } from '../../src/core/backup';
import { empty } from '../../src/core/defaults';
import type { Data } from '../../src/core/types';

/** The same handful of records changed or deleted at random moments on two phones that began as one. */
let seed = 11;
const r = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
const change = (from: Data): Data => {
  const d = structuredClone(from) as Data;
  for (let k = 0; k < 12; k++) {
    const at = 1 + r(9e8), id = String(r(4)), gone = r(5) === 0 ? { deleted: true } : {};
    const put = (c: 'exercises' | 'breaks' | 'routines' | 'workouts', x: object) => { const l = d[c] as { id: string; updatedAt: number }[], i = l.findIndex((y) => y.id === id); if (i >= 0 && l[i].updatedAt >= at) return; const v = { id, updatedAt: at, ...x, ...gone }; if (i >= 0) l[i] = v; else l.push(v); };
    [() => put('exercises', { name: `X${id}`, area: 'Legs', kind: 'weight', rule: { lo: 5, hi: 6 + r(4), stepKg: 2.5 } }), () => put('breaks', { from: '2026-10-01', to: r(2) ? '2026-10-09' : undefined, why: 'ill' }), () => put('routines', { name: `R${r(9)}`, items: [] }), () => put('workouts', { name: 'W', start: '2026-10-02T10:00', entries: [{ exerciseId: '1', sets: [{ kg: r(100), reps: 5, done: true }] }] })][r(4)]();
  }
  return d;
};
const CS = ['exercises', 'breaks', 'routines', 'workouts'] as const;
const flat = (d: Data) => Object.fromEntries(CS.map((c) => [c, [...d[c]].sort((a, b) => (a.id < b.id ? -1 : 1))]));

it('two phones agree after swapping backups, whichever goes first, and a second swap changes nothing', () => {
  for (let n = 0; n < 200; n++) {
    const both = change(empty()), a = change(both), b = change(both);
    const onB = merge(b, a, 1e9).data, onA = merge(a, onB, 1e9).data;
    expect(flat(onA)).toEqual(flat(onB));
    expect(flat(merge(a, b, 1e9).data)).toEqual(flat(onB));
    expect(merge(onA, onB, 1e9).count).toEqual({ added: 0, updated: 0 });
  }
});

it('a file from before time off existed still opens', () => {
  const { breaks: _, ...old } = empty();
  expect(checkData(old as never).breaks).toEqual([]);
});
