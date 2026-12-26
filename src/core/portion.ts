import { fmtDay } from './dates';
import { type Barrel, barrelKind, checkDraw, draw, type Draw } from './mix';
import type { Day, Dose, DoseUnit, Protocol, Route, Vial } from './types';
import { convert, num, showDose } from './units';
import { goodUntil, pickVial, vialsFor, vialState, type Pick } from './vials';

/** Capsules are swallowed, whatever the plan they hang under says: an import can leave a plan on injection. */
const by = (r: Route, v?: Vial | null): Route => (v?.each && !v.pen ? 'oral' : r);
export type Look = 'pen' | 'vial' | 'pills' | 'spray' | 'jar';
/** Which picture stands for it. */
export const lookOf = (r: Route, v?: Vial | null): Look => (v?.pen ? 'pen' : ({ injection: 'vial', oral: 'pills', nasal: 'spray', topical: 'jar' } as const)[by(r, v)]);
/** What people call the thing it comes in, and what they count out of it. */
export const holder = (r: Route, v?: Vial | null) => (v?.pen ? 'pen' : by(r, v) === 'injection' ? 'vial' : by(r, v) === 'topical' ? 'container' : 'bottle');
export const holders = (r: Route) => (r === 'injection' ? 'Vials' : r === 'topical' ? 'Containers' : 'Bottles');
/** Powder needs water before anything can be drawn. Pens, ready-made liquid, capsules and creams are only opened. */
export const needsMix = (r: Route, v: Vial) => (by(r, v) === 'injection' || by(r, v) === 'nasal') && !v.pen && !v.ready;
export const vialName = (v: Vial, today: Day, r: Route = 'injection', batch = true) => `${showDose(v.pen === 'single' ? v.each! : v.amount, v.unit)} ${holder(r, v)}${v.pen === 'single' ? 's' : ''}${v.mixedOn && v.pen !== 'single' ? `, ${v.waterMl && !v.ready ? 'mixed' : 'opened'} ${v.mixedOn === today ? 'today' : fmtDay(v.mixedOn, today)}` : ''}${batch && v.batch ? `, batch ${v.batch}` : ''}`;

export interface Portion { count: number; word: string; note?: string; draw?: Draw; /** the whole line, where a count alone would not make sense */ say?: string }
/** One dose counted the way it is taken: units on a syringe, sprays, or capsules. Null when the vial does not say enough. */
export function portion(v: Vial, amount: number, unit: DoseUnit, r: Route, b: Barrel): Portion | null {
  const a = convert(amount, unit, v.unit);
  if (a === null || !(a > 0)) return null;
  if (v.pen === 'single') {
    const n = v.each ? a / v.each : 0;
    if (!n) return null;
    return Math.abs(n - 1) < 0.001 ? { count: 1, word: 'pen', say: 'Use 1 pen' } : { count: n, word: 'pens', say: 'These pens do not fit this dose', note: `Each of these pens holds one ${showDose(v.each!, v.unit)} dose, and this is ${showDose(amount, unit)}. Check which pen you have.` };
  }
  if (v.pen === 'dial') return { count: amount, word: unit, say: `Set the pen to ${showDose(amount, unit)}` };
  if (by(r, v) === 'oral') return v.each ? count(a / v.each, 'capsule') : null;
  if (!v.waterMl) return null;
  if (r === 'nasal') return v.sprayMl ? count((a * v.waterMl) / v.amount / v.sprayMl, 'spray') : null;
  if (r === 'topical') return null;
  const d = draw(v.amount, v.unit, v.waterMl, amount, unit, b);
  return d && { count: d.units, word: 'units', draw: d };
}
function count(n: number, word: string): Portion {
  const whole = n > 0.5 && Math.abs(n - Math.round(n)) < 0.05;
  return { count: whole ? Math.round(n) : n, word: whole && Math.round(n) === 1 ? word : `${word}s`, note: whole ? undefined : `${num(n, 2)} ${word}s is not a whole number. Check the dose, or how much is in each.` };
}

export interface Plan { pick: Pick; text: string; warn: boolean; /** nothing is open yet, so there is something to do before the dose */ sealed?: boolean }
/** The line under a planned dose: how much to take and from what, or what is in the way. */
export function plan(p: Protocol, vials: Vial[], doses: Dose[], amount: number, today: Day, b: Barrel): Plan {
  const pick = pickVial(p, vials, doses, amount, today);
  const mine = vialsFor(p, vials), v = pick.vial, h = holder(p.route, v);
  const sealed = mine.find((x) => vialState(x) === 'sealed');
  const mixing = !!sealed && needsMix(p.route, sealed);
  const next = mixing ? 'Mix the next one' : `Open the next ${h}`;
  if (!v) {
    if (sealed) return { pick, warn: false, sealed: true, text: `${mixing ? 'Mix' : 'Open'} a ${holder(p.route, sealed)} first` };
    const pens = mine.some((x) => x.pen === 'single' && vialState(x) === 'open');
    return { pick, warn: pens, text: pens ? `No ${showDose(amount, p.unit)} pens in your stock` : '' };
  }
  if (!pick.enough) return { pick, warn: true, text: `Only ${showDose(pick.first, p.unit)} left. ${sealed ? next : `You need another ${h}`}` };
  const say = (x: Vial, a: number) => { const q = portion(x, a, p.unit, p.route, b); return q && (q.say ?? `${p.route === 'injection' ? 'Draw ' : ''}${num(q.count, q.word === 'units' ? 1 : 2)} ${q.word}${q.word === 'units' ? ` (${barrelKind(b)})` : ''}`); };
  const past = (goodUntil(v) ?? today) < today;
  const one = say(v, pick.first);
  if (!one) return { pick, warn: past, text: past ? `The ${h} is past its date` : '' };
  const q1 = portion(v, pick.first, p.unit, p.route, b), bad = q1?.draw && checkDraw(q1.draw, b).find((x) => x.level === 'stop');
  if (bad) return { pick, warn: true, text: q1!.draw!.ml > b.capacityMl ? `${num(q1!.count, 1)} units, more than your syringe holds` : 'Check the dose against the vial' };
  const q2 = pick.second && portion(pick.second, amount - pick.first, p.unit, p.route, b), bad2 = q2?.draw && checkDraw(q2.draw, b).some((x) => x.level === 'stop');
  if (bad2) return { pick, warn: true, text: `Too much for your syringe: ${num(q2!.count, 1)} units from the second ${h}` };
  const two = pick.second && say(pick.second, amount - pick.first);
  const text = two ? `${one}, then ${two.replace(/^Draw /, '').replace(/ \(.*/, '')} from the next ${h}` : pick.several ? `${one} from the ${vialName(v, today, p.route, pick.several && vials.filter((x) => x.mixedOn === v.mixedOn && x.amount === v.amount).length > 1)}` : one;
  return { pick, warn: past, text: past ? `Nothing open is in date. ${sealed ? next : `You need another ${h}`}` : text };
}

/** The other compounds that come along with a dose from a blend. */
export const alongside = (v: Vial, amount: number, unit: DoseUnit) => {
  const a = convert(amount, unit, v.unit);
  return a === null ? [] : (v.blend ?? []).filter((x) => x.name.trim() && x.amount > 0).map((x) => ({ name: x.name.trim(), amount: (x.amount * a) / v.amount, unit: x.unit }));
};
