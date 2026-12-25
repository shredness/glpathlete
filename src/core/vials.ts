import { addDays, daysBetween } from './dates';
import { slots } from './schedule';
import type { Day, Dose, Protocol, Vial } from './types';
import { convert } from './units';

export type VialState = 'open' | 'sealed' | 'finished';
export const vialState = (v: Vial): VialState => (v.finishedOn ? 'finished' : v.mixedOn ? 'open' : 'sealed');

export function used(v: Vial, doses: Dose[]): number {
  let sum = v.lost || 0;
  for (const d of doses) {
    if (d.deleted || d.vialId !== v.id || d.status !== 'taken') continue;
    sum += convert(d.amount, d.unit, v.unit) ?? 0;
  }
  return sum;
}
export const left = (v: Vial, doses: Dose[]) => (v.finishedOn ? 0 : Math.max(0, v.amount - used(v, doses)));

/** The earlier of the use-within date and the printed expiry. */
export function goodUntil(v: Vial): Day | null {
  const a = v.mixedOn && v.useWithinDays ? addDays(v.mixedOn, v.useWithinDays) : null;
  const b = v.expiresOn ?? null;
  return a && b ? (a < b ? a : b) : a ?? b;
}

/** Open vials first, oldest mix first, then sealed ones, soonest expiry first. */
export function vialOrder(a: Vial, b: Vial): number {
  const rank = { open: 0, sealed: 1, finished: 2 };
  const r = rank[vialState(a)] - rank[vialState(b)];
  if (r) return r;
  if (vialState(a) === 'finished') return (b.finishedOn ?? '').localeCompare(a.finishedOn ?? '');
  return (a.mixedOn ?? a.expiresOn ?? '9999').localeCompare(b.mixedOn ?? b.expiresOn ?? '9999') || a.addedOn.localeCompare(b.addedOn);
}
export const vialsFor = (p: Protocol, vials: Vial[]) => vials.filter((v) => !v.deleted && v.protocolId === p.id).sort(vialOrder);
/** The vial a dose should come out of: the oldest open one with anything in it. */
export const currentVial = (p: Protocol, vials: Vial[], doses: Dose[]) =>
  vialsFor(p, vials).find((v) => vialState(v) === 'open' && left(v, doses) > 1e-9) ?? null;

export interface Supply { doses: number; lastCovered: Day | null; runsOut: Day | null; daysLeft: number | null }

/** Walk the plan forward, dose changes included, until what is on the shelf cannot cover the next dose. */
export function supply(p: Protocol, vials: Vial[], doses: Dose[], today: Day): Supply | null {
  const mine = vialsFor(p, vials).filter((v) => vialState(v) !== 'finished');
  if (!mine.length) return null;
  const pools = mine.map((v) => ({ v, left: left(v, doses) }));
  const taken = new Set(doses.filter((d) => !d.deleted && d.protocolId === p.id && d.slot).map((d) => d.slot));
  let n = 0;
  let last: Day | null = null;
  for (const s of slots(p, today, addDays(today, 730))) {
    if (taken.has(s.key)) continue;
    let need = s.step.amount;
    for (const pool of pools) {
      const have = convert(pool.left, pool.v.unit, p.unit) ?? 0;
      const use = Math.min(have, need);
      if (use > 0) { pool.left -= convert(use, p.unit, pool.v.unit) ?? 0; need -= use; }
      if (need <= s.step.amount * 1e-6) break;
    }
    if (need > s.step.amount * 0.01) return { doses: n, lastCovered: last, runsOut: s.day, daysLeft: daysBetween(today, s.day) };
    n++;
    last = s.day;
  }
  return { doses: n, lastCovered: last, runsOut: null, daysLeft: null };
}

export function costPerDose(v: Vial, dose: number, p: Protocol): number | null {
  if (!v.cost) return null;
  const d = convert(dose, p.unit, v.unit);
  return d ? (v.cost * d) / v.amount : null;
}
