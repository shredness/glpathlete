import type { Compound } from './compounds';
import { addHours, fmtDay, fmtTime, fmtWeekday, hoursBetween, offsetAt } from './dates';
import { minGapHours } from './schedule';
import type { BarrelId, Dose, DoseUnit, Protocol, Route, Schedule, Stamp } from './types';
import { convert, num, showDose, toMg } from './units';

export interface Barrel { id: BarrelId; label: string; perMl: number; capacityMl: number; units: number; minor: number }
export const barrelKind = (b: Barrel) => `U\u2011${b.perMl}`;
/** `units` is the highest mark; `minor` is what one line is worth. */
export const BARRELS: Barrel[] = [
  { id: 'u100-30', label: '0.3 mL, U-100', perMl: 100, capacityMl: 0.3, units: 30, minor: 1 },
  { id: 'u100-50', label: '0.5 mL, U-100', perMl: 100, capacityMl: 0.5, units: 50, minor: 1 },
  { id: 'u100-100', label: '1 mL, U-100', perMl: 100, capacityMl: 1, units: 100, minor: 2 },
  { id: 'u40-100', label: '1 mL, U-40', perMl: 40, capacityMl: 1, units: 40, minor: 1 },
];
export const barrel = (id: BarrelId): Barrel => BARRELS.find((b) => b.id === id) ?? BARRELS[2];

export interface Draw { ml: number; units: number; dosesInVial: number; perUnit: number }

/** How much to draw. Null when the numbers cannot make a dose, or the units cannot be converted. */
export function draw(vialAmount: number, vialUnit: DoseUnit, waterMl: number, dose: number, doseUnit: DoseUnit, b: Barrel): Draw | null {
  const d = convert(dose, doseUnit, vialUnit);
  if (d === null || !(vialAmount > 0) || !(waterMl > 0) || !(d > 0)) return null;
  const ml = (d * waterMl) / vialAmount;
  return { ml, units: ml * b.perMl, dosesInVial: vialAmount / d, perUnit: vialAmount / waterMl / b.perMl };
}

/** The other way round: water to add so that one dose lands on the mark you choose. */
export function waterFor(vialAmount: number, vialUnit: DoseUnit, dose: number, doseUnit: DoseUnit, units: number, b: Barrel): number | null {
  const d = convert(dose, doseUnit, vialUnit);
  if (d === null || !(d > 0) || !(units > 0) || !(vialAmount > 0)) return null;
  return ((units / b.perMl) * vialAmount) / d;
}

export interface Check { level: 'stop' | 'care'; text: string; /** what a person confirms: the numbers, unless it says time */ about?: 'time' }

/** Problems with one draw. "stop" means the numbers cannot be right as entered. */
export function checkDraw(d: Draw, b: Barrel): Check[] {
  const out: Check[] = [];
  if (d.dosesInVial < 0.2) {
    out.push({ level: 'stop', text: `This dose would take ${num(Math.ceil(1 / d.dosesInVial), 0)} whole vials. Check mg against mcg.` });
  } else if (d.dosesInVial < 1 - 1e-9) {
    out.push({ level: 'care', text: 'This dose is more than one whole vial holds. If you did not mean to use two, check mg against mcg.' });
  }
  if (d.dosesInVial >= 0.2 && d.ml > b.capacityMl + 1e-9) {
    out.push({ level: 'stop', text: `This does not fit your syringe: ${num(d.units, 1)} units, and it holds ${b.units}. Check the dose and the water.` });
  }
  if (d.units < 5 && d.units > 0) {
    out.push({ level: 'care', text: `${num(d.units, 1)} units is a very small draw. Being one unit out would change the dose by ${num(100 / d.units, 0)}%. More water makes it easier to measure.` });
  } else if (Math.abs(d.units / b.minor - Math.round(d.units / b.minor)) > 0.1) {
    const lo = Math.floor(d.units / b.minor) * b.minor;
    out.push({ level: 'care', text: `${num(d.units, 1)} units is ${b.minor === 2 && Math.abs(d.units - lo - 1) < 0.1 ? `halfway between the ${lo} and ${lo + 2} lines` : `between the ${lo} and ${lo + b.minor} lines`}.` });
  }
  return out;
}

/**
 * For someone with no history to compare with. The limits sit far above anything on a label or in a published
 * trial, because they exist only to catch mg typed for mcg. They say nothing about what is a good dose.
 */
export function checkSize(dose: number | null, unit: DoseUnit, c: Compound | null, route?: Route): Check | null {
  const mg = dose ? toMg(dose, unit) : null;
  if (mg === null || !(mg > 0)) return null;
  const top = (route === 'injection' && c?.farShot) || c?.farAbove;
  if (c && top && mg > top) return { level: 'stop', text: `${showDose(dose!, unit)} of ${c.name.toLowerCase()} is more than any dose on a label or in a published trial. Were you told a number of units? Units on a syringe are not ${unit}. If not, check mg against mcg, and the decimal point.` };
  if (!c?.farAbove && mg > 50) return { level: 'stop', text: `${showDose(dose!, unit)} is very large for a peptide. Check mg against mcg, and the decimal point.` };
  if (mg < 0.001) return { level: 'care', text: `${showDose(dose!, unit)} is very small. Check mcg against mg.` };
  return null;
}

const sayHours = (h: number) => (h < 1 ? `${Math.max(1, Math.round(h * 60))} minutes` : h < 120 ? `${Math.floor(h)} ${Math.floor(h) === 1 ? 'hour' : 'hours'}` : `${Math.floor(h / 24)} days`);
/** Doses closer together than the plan, across midnight too. `clear` is when the label's gap is over. */
export function checkGap(p: Protocol, at: Stamp, others: Dose[], s: Schedule, c: Compound | null, same: Set<string> = new Set([p.id]), off = offsetAt(at)): (Check & { clear?: Stamp }) | null {
  let h = Infinity, near: Dose | null = null, moved = 0, before = true;
  for (const d of others) if (!d.deleted && same.has(d.protocolId) && d.status === 'taken') {
    // the clock can jump on a flight; the hours in between do not
    const zone = d.off === undefined ? 0 : (d.off - off) / 60, x = hoursBetween(d.at, at) + zone;
    if (Math.abs(x) < h) { h = Math.abs(x); near = d; moved = zone; before = x >= 0; }
  }
  if (!near) return null;
  const said = before ? `Your last dose was ${sayHours(h)} before this one.` : `You have a dose logged ${sayHours(h)} after this one.`;
  if (c?.minGapH && p.route === 'injection' && h < c.minGapH) {
    const clear = before ? addHours(near.at, c.minGapH - moved) : undefined;
    // Monday and Thursday at eight sits exactly on 72 hours: twenty minutes early is worth saying, not worth stopping
    return { level: h >= c.minGapH - 2 ? 'care' : 'stop', about: 'time', clear, text: `${said} The label says to leave at least ${c.minGapH} hours${c.gapSource ? ` (${c.gapSource.label})` : ''}.${clear ? ` That is ${fmtWeekday(clear.slice(0, 10))} ${fmtDay(clear)}, ${fmtTime(clear)}.` : ''}` };
  }
  if (s.every === 'asNeeded') return null;
  const plan = minGapHours(s);
  if (h >= plan * 0.4) return null;
  // where the label's own limit has been kept, a move of the day is allowed: the plan alone does not stop it
  return { level: plan >= 72 && !(c?.minGapH && p.route === 'injection') ? 'stop' : 'care', about: 'time', text: `${said} Your plan never has them closer than ${sayHours(plan)}.` };
}

/** Some labels start low again after a break. Said before the dose, and never as a number to take. */
export function checkRestart(at: Stamp, last: Dose | null, c: Compound | null, off = offsetAt(at)): Check | null {
  if (!c?.restart || !last) return null;
  const h = hoursBetween(last.at, at) + (last.off === undefined ? 0 : (last.off - off) / 60);
  return h > c.restart.hours ? { level: 'care', text: `Your last dose in the log was ${sayHours(h)} ago. ${c.restart.text} (${c.restart.label})` } : null;
}

export interface Late { hours: number; /** last moment the label allows it, when it says */ closes: Stamp | null; past: boolean }
/** How a late dose stands against the label's own rule, in hours. */
export function lateness(slot: Stamp, next: Stamp | null, at: Stamp, c: Compound | null): Late {
  const r = c?.late;
  const closes = r?.within ? addHours(slot, r.within) : r?.before && next ? addHours(next, -r.before) : null;
  return { hours: hoursBetween(slot, at), closes, past: !!closes && at > closes };
}

/** Compare a dose about to be logged with the last one taken and with the plan. Both, or an overdose logged once would excuse the next. */
export function checkJump(dose: number, unit: DoseUnit, last: { amount: number; unit: DoseUnit } | null, planned: number | null): Check | null {
  const ref = last ? convert(last.amount, last.unit, unit) : null;
  if (planned !== null && Math.abs(dose - planned) <= planned * 0.001 && (ref === null || dose / ref < 2.5)) return null;
  if (!(dose > 0)) return null;
  const vsLast = ref ? dose / ref : 0, vsPlan = planned ? dose / planned : 0;
  // a step up you planned and are partway into is measured from the plan; five times either one is a stop
  const x = Math.max(vsLast, vsPlan);
  const what = vsLast >= vsPlan ? 'your last dose' : 'the dose you planned';
  if (x >= 5) {
    return { level: 'stop', text: `${showDose(dose, unit)} is ${num(x, 1)} times ${what}. The FDA has reports of tenfold overdoses from mixing up mg, mL and units. Read the vial and the syringe again.` };
  }
  if (x >= 1.9) return { level: 'care', text: `${showDose(dose, unit)} is ${num(x, 1)} times ${what}.` };
  return null;
}

/** The same dose said every way it might be written down. */
export function sayDose(dose: number, unit: DoseUnit, d: Draw | null, b: Barrel): string {
  const alt = unit === 'mg' ? `${num(dose * 1000, 1)} mcg` : unit === 'mcg' ? `${num(dose / 1000, 4)} mg` : null;
  const parts = [showDose(dose, unit)];
  if (alt) parts.push(alt);
  if (d) parts.push(`${num(d.ml, 3)} mL`, `${num(d.units, 1)} units on a U-${b.perMl} syringe`);
  return parts.join(' = ');
}
