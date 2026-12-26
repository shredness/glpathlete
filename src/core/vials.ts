import { addDays, daysBetween, today as now } from './dates';
import { answered, slots, stepNear } from './schedule';
import type { Day, Dose, DoseUnit, Protocol, Vial } from './types';
import { convert } from './units';

export type VialState = 'open' | 'sealed' | 'finished';
export const vialState = (v: Vial): VialState => (v.finishedOn ? 'finished' : v.mixedOn ? 'open' : 'sealed');

export function used(v: Vial, doses: Dose[]): number {
  let sum = v.lost || 0;
  for (const d of doses) {
    if (d.deleted || d.status !== 'taken') continue;
    if (d.vialId === v.id) sum += convert(d.amount - (d.split?.amount ?? 0), d.unit, v.unit) ?? 0;
    if (d.split?.vialId === v.id) sum += convert(d.split.amount, d.unit, v.unit) ?? 0;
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
/** A pen with one dose in it only serves that dose: two 2.5 mg pens are not a 5 mg one. */
export const penFits = (v: Vial, amount: number | null, unit: DoseUnit) => v.pen !== 'single' || !v.each || amount === null || Math.abs((convert(amount, unit, v.unit) ?? -1) - v.each) <= v.each * 0.001;
export interface Pick { vial: Vial | null; /** the one to finish the dose from, when no single vial covers it */ second: Vial | null; /** how much the first gives, in the protocol's unit; under the dose when it falls short */ first: number; enough: boolean; /** more than one vial is open, so the one meant has to be named */ several: boolean }
/**
 * Which vial a dose comes out of. One that covers the whole dose beats an older one that does not, because a draw
 * worked out for one vial is a different dose from another. A vial past its date is used only if nothing else is open.
 */
export function pickVial(p: Protocol, vials: Vial[], doses: Dose[], amount: number | null, day: Day = now()): Pick {
  const all = vialsFor(p, vials).filter((v) => vialState(v) === 'open' && left(v, doses) > v.amount * 1e-6 && penFits(v, amount, p.unit));
  const fresh = all.filter((v) => (goodUntil(v) ?? day) >= day);
  const open = fresh.length ? fresh : all;
  const has = (v: Vial) => convert(left(v, doses), v.unit, p.unit) ?? 0;
  const need = amount ?? 0;
  const whole = open.find((v) => has(v) >= need * 0.9999);
  if (whole || !open.length) return { vial: whole ?? null, second: null, first: need, enough: !!whole, several: open.length > 1 };
  const first = has(open[0]);
  const second = open.slice(1).find((v) => has(v) >= (need - first) * 0.9999) ?? null;
  return { vial: open[0], second, first, enough: !!second, several: open.length > 1 };
}
/** The vial to show: the one the current dose would come from. */
export const currentVial = (p: Protocol, vials: Vial[], doses: Dose[], day: Day = now()): Vial | null => pickVial(p, vials, doses, p.steps.length ? stepNear(p, day).amount : null, day).vial;

/** The one to draw on the shelf: what the next dose comes from, else one that is waiting unopened, else the empty one. */
export const shownVial = (p: Protocol, vials: Vial[], doses: Dose[], day: Day = now()): Vial | null => {
  const mine = vialsFor(p, vials);
  return currentVial(p, vials, doses, day) ?? mine.find((v) => vialState(v) === 'sealed') ?? mine.find((v) => vialState(v) === 'open') ?? null;
};

export interface Supply { doses: number; lastCovered: Day | null; runsOut: Day | null; daysLeft: number | null; /** some of what is on the shelf passes its date before it can be used */ wasted: boolean }

/** Walk the plan forward, dose changes included, until what is on the shelf cannot cover the next dose. */
export function supply(p: Protocol, vials: Vial[], doses: Dose[], today: Day): Supply | null {
  const mine = vialsFor(p, vials).filter((v) => vialState(v) !== 'finished');
  if (!mine.length) return null;
  const pools = mine.map((v) => ({ v, left: left(v, doses), until: goodUntil(v), opened: vialState(v) === 'open' }));
  let wasted = false;
  const taken = new Set(doses.filter((d) => !d.deleted && d.protocolId === p.id && d.slot).map((d) => d.slot));
  // a time of day changed after today's dose was logged leaves the dose under its old name
  for (const k of answered(p, doses, today, addDays(today, 14)).keys()) taken.add(k);
  let n = 0;
  let last: Day | null = null;
  for (const s of slots(p, today, addDays(today, 730))) {
    if (taken.has(s.key)) continue;
    let need = s.step.amount;
    for (const pool of pools) {
      if (!penFits(pool.v, s.step.amount, p.unit)) continue;
      if (pool.until && pool.until < s.day) { if (pool.left > pool.v.amount * 0.01) wasted = true; continue; }
      const have = convert(pool.left, pool.v.unit, p.unit) ?? 0;
      const use = Math.min(have, need);
      if (use > 0 && !pool.opened) {
        // a sealed vial starts its own clock the day it is mixed
        pool.opened = true;
        const by = pool.v.useWithinDays ? addDays(s.day, pool.v.useWithinDays) : null;
        if (by && (!pool.until || by < pool.until)) pool.until = by;
      }
      if (use > 0) { pool.left -= convert(use, p.unit, pool.v.unit) ?? 0; need -= use; }
      if (need <= s.step.amount * 1e-6) break;
    }
    if (need > s.step.amount * 0.01) return { doses: n, lastCovered: last, runsOut: s.day, daysLeft: daysBetween(today, s.day), wasted };
    n++;
    last = s.day;
  }
  return { doses: n, lastCovered: last, runsOut: null, daysLeft: null, wasted };
}

export function costPerDose(v: Vial, dose: number, p: Protocol): number | null {
  if (!v.cost) return null;
  const d = convert(dose, p.unit, v.unit);
  return d ? (v.cost * d) / v.amount : null;
}
