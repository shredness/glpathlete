import { describe, expect, it } from 'vitest';
import { addDays } from '../../src/core/dates';
import { empty } from '../../src/core/defaults';
import { byDose, overview, shotWeek } from '../../src/core/insight';
import { notices } from '../../src/core/notices';
import { bestOf } from '../../src/core/strength';
import type { Data, Protocol, Workout } from '../../src/core/types';

/** Seeded, so a run is the same every time. */
const rng = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const LIFTS = ['squat', 'bench', 'row', 'deadlift', 'press', 'rdl'];
interface Sim { from: number; to: number; strength: (d: number, lift: string) => number | null; gap?: number; noise?: number; reps?: (d: number) => number }
/** Lifters whose true strength is known, training through sets with ordinary day-to-day noise. */
function lifter(seed: number, o: Sim): Data {
  const r = rng(seed * 7919), d = empty(), ws: Workout[] = [];
  let i = 0;
  for (let n = o.from; n <= o.to; n += o.gap ?? 2) {
    const day = addDays('2026-01-01', n), shared = gauss(r) * (o.noise ?? 0.025) * 0.55;
    const today = LIFTS.filter((_, k) => k % 2 === i % 2); i++;
    ws.push({ id: `w${n}`, updatedAt: 1, name: 'w', start: `${day}T10:00`, entries: today.flatMap((id) => { const s = o.strength(n, id); if (s === null) return []; const reps = o.reps?.(n) ?? 5; return [{ exerciseId: id, sets: [{ kg: (100 * s * (1 + shared + gauss(r) * (o.noise ?? 0.025) * 0.84)) / (1 + reps / 30), reps, done: true }] }]; }) });
  }
  return { ...d, workouts: ws, settings: { ...d.settings, startDay: '2026-01-01' } };
}
const share = (n: number, f: (seed: number) => boolean) => Array.from({ length: n }, (_, i) => f(i + 1)).filter(Boolean).length / n;
const at = (n: number) => addDays('2026-01-01', n);

describe('lifters whose true strength is known', () => {
  it('rarely tells someone unchanged that they changed', () => {
    const ratio = (s: number, from: number) => overview(lifter(s, { from, to: 84, strength: () => 1 }), at(84))!.strength.ratio!;
    for (const from of [-20, 0]) { expect(share(150, (s) => ratio(s, from) < 0.97)).toBeLessThan(0.05); expect(share(150, (s) => ratio(s, from) > 1.03)).toBeLessThan(0.05); }
  });
  it('finds a real five percent loss, even when logging began on dose day', () => {
    expect(share(100, (s) => overview(lifter(s, { from: 0, to: 84, strength: (d) => 1 - 0.05 * Math.min(1, Math.max(0, d) / 50) }), at(84))!.strength.ratio! < 0.985)).toBeGreaterThan(0.85);
  });
  it('is not fooled in the first weeks', () => { for (const n of [14, 17, 21]) expect(share(150, (s) => (overview(lifter(s, { from: -20, to: n, strength: () => 1 }), at(n))!.strength.ratio ?? 1) < 0.97)).toBeLessThan(0.08); });
  it('never says strength is intact on the word of lifts that began after it was lost', () => {
    const swapped: Sim = { from: -20, to: 110, strength: (d, id) => (LIFTS.indexOf(id) < 3 ? d < 70 : d >= 70) ? 1 - 0.1 * Math.min(1, Math.max(0, d) / 60) : null };
    for (let s = 1; s < 20; s++) {
      const d = lifter(s, swapped); d.body = [0, 5, 10, 95, 100, 109].map((n) => ({ id: at(n), updatedAt: 1, kg: n < 50 ? 100 : 88 }));
      const o = overview(d, at(110))!;
      expect(o.strength.since).not.toBeNull(); expect(o.perKg).toBeNull();
      // last week's personal bests are sets that happened, and say nothing about strength as a whole
      const ns = notices(d, at(110)), week = ns.find((x) => x.id.startsWith('week-'));
      expect(ns.some((x) => x.tone === 'good' && x !== week)).toBe(false); expect(`${week?.title} ${week?.body}`).not.toMatch(/strength|held|kept/i);
    }
  });
  it('does not call a switch from fives to tens a loss', () => { expect(share(60, (s) => (overview(lifter(s, { from: -20, to: 84, strength: (d) => (d > 40 ? 0.965 : 1), reps: (d) => (d > 40 ? 10 : 5) }), at(84))!.strength.ratio ?? 1) < 0.95)).toBe(0); });
  it('puts a loss on the dose it happened on', () => {
    const p: Protocol = { id: 'p', updatedAt: 1, name: 'T', compoundId: 'tirzepatide', route: 'injection', unit: 'mg', color: 0, endDate: null, steps: [2.5, 5, 7.5, 10].map((amount, i) => ({ id: `${i}`, from: at(i * 28), amount, schedule: { every: 'days', n: 7, days: [], times: ['20:00'] } })) };
    const rows = Array.from({ length: 60 }, (_, s) => { const d = { ...lifter(s + 1, { from: -20, to: 111, strength: (n) => 1 - 0.08 * Math.min(1, Math.max(0, n - 28) / 22) }), protocols: [p] }; return byDose(d, p, overview(d, at(111))!); });
    const mean = (i: number) => rows.reduce((a, r) => a + r[i].strength!, 0) / rows.length;
    expect(mean(1)).toBeLessThan(0.94); expect(Math.abs(mean(2) - 1)).toBeLessThan(0.02); expect(Math.abs(mean(3) - 1)).toBeLessThan(0.02);
  });
  it('seldom invents a flat day', () => {
    const p: Protocol = { id: 'p', updatedAt: 1, name: 'T', compoundId: 'tirzepatide', route: 'injection', unit: 'mg', color: 0, endDate: null, steps: [{ id: 'a', from: at(0), amount: 5, schedule: { every: 'days', n: 7, days: [], times: ['20:00'] } }] };
    const f = share(120, (s) => { const d = { ...lifter(s, { from: -20, to: 140, strength: () => 1 }), protocols: [p] }; d.doses = Array.from({ length: 20 }, (_, i) => ({ id: `${i}`, updatedAt: 1, protocolId: 'p', at: `${at(i * 7)}T20:00`, amount: 5, unit: 'mg' as const, status: 'taken' as const })); return !!shotWeek(d, p, overview(d, at(140))!.map, at(140))?.clear; });
    expect(f).toBeLessThan(0.1);
  });
});
describe('bestOf', () => {
  it('is the average best of k', () => { expect(bestOf([1, 2, 3], 3)).toBe(3); expect(bestOf([1, 2, 3], 1)).toBeCloseTo(2); expect(bestOf([1, 2, 3], 2)).toBeCloseTo((2 + 3 + 3) / 3); });
});
