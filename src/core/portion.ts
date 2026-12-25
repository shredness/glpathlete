import { fmtDay } from './dates';
import { type Barrel, barrelKind, draw, type Draw } from './mix';
import type { Day, Dose, DoseUnit, Protocol, Route, Vial } from './types';
import { convert, num, showDose } from './units';
import { goodUntil, pickVial, vialsFor, vialState, type Pick } from './vials';

/** What people call the thing it comes in, and what they count out of it. */
export const holder = (r: Route) => (r === 'injection' ? 'vial' : r === 'topical' ? 'container' : 'bottle');
export const holders = (r: Route) => (r === 'injection' ? 'Vials' : r === 'topical' ? 'Containers' : 'Bottles');
export const vialName = (v: Vial, today: Day, r: Route = 'injection', batch = true) => `${showDose(v.amount, v.unit)} ${holder(r)}${v.mixedOn ? `, ${v.waterMl ? 'mixed' : 'opened'} ${v.mixedOn === today ? 'today' : fmtDay(v.mixedOn, today)}` : ''}${batch && v.batch ? `, batch ${v.batch}` : ''}`;

export interface Portion { count: number; word: string; note?: string; draw?: Draw }
/** One dose counted the way it is taken: units on a syringe, sprays, or capsules. Null when the vial does not say enough. */
export function portion(v: Vial, amount: number, unit: DoseUnit, r: Route, b: Barrel): Portion | null {
  const a = convert(amount, unit, v.unit);
  if (a === null || !(a > 0)) return null;
  if (r === 'oral') return v.each ? count(a / v.each, 'capsule') : null;
  if (!v.waterMl) return null;
  if (r === 'nasal') return v.sprayMl ? count((a * v.waterMl) / v.amount / v.sprayMl, 'spray') : null;
  if (r === 'topical') return null;
  const d = draw(v.amount, v.unit, v.waterMl, amount, unit, b);
  return d && { count: d.units, word: 'units', draw: d };
}
function count(n: number, word: string): Portion {
  const whole = Math.abs(n - Math.round(n)) < 0.05;
  return { count: whole ? Math.round(n) : n, word: whole && Math.round(n) === 1 ? word : `${word}s`, note: whole ? undefined : `${num(n, 2)} ${word}s is not a whole number. Check the dose, or how much is in each.` };
}

export interface Plan { pick: Pick; text: string; warn: boolean }
/** The line under a planned dose: how much to take and from what, or what is in the way. */
export function plan(p: Protocol, vials: Vial[], doses: Dose[], amount: number, today: Day, b: Barrel): Plan {
  const pick = pickVial(p, vials, doses, amount, today);
  const h = holder(p.route), v = pick.vial;
  const sealed = vialsFor(p, vials).some((x) => vialState(x) === 'sealed');
  const next = p.route === 'oral' ? `Open the next ${h}` : 'Mix the next one';
  if (!v) return { pick, warn: false, text: sealed ? (p.route === 'oral' ? `Open a ${h} first` : `Mix a ${h} first`) : '' };
  if (!pick.enough) return { pick, warn: true, text: `Only ${showDose(pick.first, p.unit)} left. ${sealed ? next : `You need another ${h}`}` };
  const say = (x: Vial, a: number) => { const q = portion(x, a, p.unit, p.route, b); return q && `${p.route === 'injection' ? 'Draw ' : ''}${num(q.count, q.word === 'units' ? 1 : 2)} ${q.word}${q.word === 'units' ? ` (${barrelKind(b)})` : ''}`; };
  const past = (goodUntil(v) ?? today) < today;
  const one = say(v, pick.first);
  if (!one) return { pick, warn: past, text: past ? `The ${h} is past its date` : '' };
  const two = pick.second && say(pick.second, amount - pick.first);
  const text = two ? `${one}, then ${two.replace(/^Draw /, '').replace(/ \(.*/, '')} from the next ${h}` : pick.several ? `${one} from the ${vialName(v, today, p.route, pick.several && vials.filter((x) => x.mixedOn === v.mixedOn && x.amount === v.amount).length > 1)}` : one;
  return { pick, warn: past, text: past ? `${text}. Past its date` : text };
}

/** The other compounds that come along with a dose from a blend. */
export const alongside = (v: Vial, amount: number, unit: DoseUnit) => {
  const a = convert(amount, unit, v.unit);
  return a === null ? [] : (v.blend ?? []).filter((x) => x.name.trim() && x.amount > 0).map((x) => ({ name: x.name.trim(), amount: (x.amount * a) / v.amount, unit: x.unit }));
};
