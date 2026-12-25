import type { BarrelId, DoseUnit } from './types';
import { convert, num, showDose } from './units';

export interface Barrel { id: BarrelId; label: string; perMl: number; capacityMl: number; units: number; minor: number }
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

export interface Check { level: 'stop' | 'care'; text: string }

/** Problems with one draw. "stop" means the numbers cannot be right as entered. */
export function checkDraw(d: Draw, b: Barrel): Check[] {
  const out: Check[] = [];
  if (d.dosesInVial < 1) {
    out.push({ level: 'stop', text: 'This dose is more than the whole vial holds. Check mg against mcg.' });
  } else if (d.ml > b.capacityMl + 1e-9) {
    out.push({ level: 'stop', text: `This does not fit your syringe: ${num(d.units, 1)} units, and it holds ${b.units}. Check the dose and the water.` });
  }
  if (d.units < 5 && d.units > 0) {
    out.push({ level: 'care', text: `${num(d.units, 1)} units is a very small draw. Being one unit out would change the dose by ${num(100 / d.units, 0)}%. More water makes it easier to measure.` });
  } else if (Math.abs(d.units / b.minor - Math.round(d.units / b.minor)) > 0.1) {
    const lo = Math.floor(d.units / b.minor) * b.minor;
    out.push({ level: 'care', text: `${num(d.units, 1)} units falls between two lines, ${lo} and ${lo + b.minor}.` });
  }
  return out;
}

/** Compare a dose about to be logged with the last one taken. */
export function checkJump(dose: number, unit: DoseUnit, last: { amount: number; unit: DoseUnit } | null, planned: number | null): Check | null {
  const ref = last ? convert(last.amount, last.unit, unit) : null;
  if (planned !== null && Math.abs(dose - planned) <= planned * 0.001 && (ref === null || dose / ref < 5)) return null;
  const base = ref ?? planned;
  if (!base || !(dose > 0)) return null;
  const x = dose / base;
  const what = ref !== null ? 'your last dose' : 'the dose you planned';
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
