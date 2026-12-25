import { dayNum, hoursBetween } from './dates';
import type { Dose, Stamp } from './types';
import { toMg } from './units';

/** Absorption rate that puts the single-dose peak at tmax, for a one-compartment model. */
export function absorption(ke: number, tmax: number): number {
  // tmax = ln(ka/ke)/(ka-ke) falls as ka rises; at ka = ke it is 1/ke
  if (tmax >= 1 / ke) return ke * 1.0001;
  let lo = ke * 1.0001;
  let hi = ke * 1e6;
  for (let i = 0; i < 80; i++) {
    const m = Math.sqrt(lo * hi);
    if (Math.log(m / ke) / (m - ke) > tmax) lo = m; else hi = m;
  }
  return Math.sqrt(lo * hi);
}

/** Share of one dose still in the body t hours after it. */
export function remaining(t: number, halfLifeH: number, tmaxH: number): number {
  if (t <= 0) return 0;
  const ke = Math.LN2 / halfLifeH;
  const ka = absorption(ke, tmaxH);
  return (ka / (ka - ke)) * (Math.exp(-ke * t) - Math.exp(-ka * t));
}

/** Estimated amount in the body at each time, in mg (or IU), summed over logged doses. */
export function levelAt(at: Stamp, doses: Dose[], halfLifeH: number, tmaxH: number): number {
  let sum = 0;
  for (const d of doses) {
    if (d.deleted || d.status !== 'taken') continue;
    const h = hoursBetween(d.at, at);
    if (h <= 0 || h > halfLifeH * 12) continue;
    sum += (toMg(d.amount, d.unit) ?? d.amount) * remaining(h, halfLifeH, tmaxH);
  }
  return sum;
}
/** Below this a curve is a row of spikes and says nothing. */
export const CURVE_MIN_HALF_LIFE = 12;
export const stampAt = (dayN: number, hour: number): Stamp => {
  const d = new Date(dayN * 86400000);
  return `${d.toISOString().slice(0, 10)}T${String(hour).padStart(2, '0')}:00`;
};
export { dayNum };
