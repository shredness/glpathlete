import type { Exercise } from './types';
import { fromKg, toKg } from './units';

type Unit = 'lb' | 'kg';
/** The common plates, heaviest first. */
export const PLATES: Record<Unit, number[]> = { lb: [45, 25, 10, 5, 2.5, 1.25], kg: [25, 20, 15, 10, 5, 2.5, 1.25] };
export const BARS: Record<Unit, number[]> = { lb: [45, 35, 55, 60, 25, 15], kg: [20, 15, 25, 10, 7] };
const BARBELL = new Set(['squat', 'front-squat', 'bench', 'incline-bench', 'deadlift', 'sumo', 'rdl', 'row', 'press', 'hip-thrust', 'close-grip', 'power-clean', 'trap-bar']);

/** What the bar weighs, in the unit shown. Null for a lift without one. */
export function barOf(ex: Exercise, unit: Unit): number | null {
  if (ex.kind !== 'weight') return null;
  if (ex.barKg !== undefined) return ex.barKg > 0 ? Math.round(fromKg(ex.barKg, unit) * 4) / 4 : null;
  return BARBELL.has(ex.id) ? BARS[unit][0] : null;
}
export const barKg = (v: number, unit: Unit) => toKg(v, unit);

export interface Loading { side: number[]; /** what the bar weighs with these on, when the plates cannot make the weight asked for */ total: number; exact: boolean }
/** Plates for each side, heaviest first. Null when the bar alone is already heavier. */
export function loadBar(total: number, bar: number, unit: Unit): Loading | null {
  let left = (total - bar) / 2;
  if (left < -0.01) return null;
  const side: number[] = [];
  for (const p of PLATES[unit]) while (left >= p - 0.01) { side.push(p); left -= p; }
  const got = bar + 2 * side.reduce((s, p) => s + p, 0);
  return { side, total: got, exact: Math.abs(got - total) < 0.05 };
}
