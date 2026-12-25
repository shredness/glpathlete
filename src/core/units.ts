import type { DoseUnit } from './types';

export const LB = 0.45359237;
export const CM_PER_IN = 2.54;

/** Trim float noise and trailing zeros. */
export function num(n: number, max = 2): string {
  if (!Number.isFinite(n)) return '–';
  const r = Number(n.toFixed(max));
  return (Object.is(r, -0) ? 0 : r).toLocaleString('en-US', { maximumFractionDigits: max, useGrouping: Math.abs(r) >= 10000 });
}
export const toKg = (v: number, u: 'lb' | 'kg') => (u === 'lb' ? v * LB : v);
export const fromKg = (kg: number, u: 'lb' | 'kg') => (u === 'lb' ? kg / LB : kg);
export const showKg = (kg: number, u: 'lb' | 'kg', max = 1) => num(fromKg(kg, u), max);
export const withKg = (kg: number, u: 'lb' | 'kg', max = 1) => `${showKg(kg, u, max)} ${u}`;

/** "2,500" is two and a half to half the world and two and a half thousand to the rest. */
export const ambiguous = (s: string) => /^[1-9]\d{0,2},\d{3}$/.test(s.trim());
/** Accepts "1,5" as well as "1.5". Returns null for anything that is not one plain number. */
export function parseNum(s: string): number | null {
  let t = s.trim().replace(/\s/g, '');
  if (!t) return null;
  if (/^[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, '');
  else t = t.replace(',', '.');
  if (!/^\d*\.?\d+$|^\d+\.$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Milligrams, or null for IU: how much an IU weighs depends on the substance. */
export const toMg = (v: number, u: DoseUnit): number | null => (u === 'mg' ? v : u === 'mcg' ? v / 1000 : null);
/** Convert between dose units, or null when it cannot be done. */
export function convert(v: number, from: DoseUnit, to: DoseUnit): number | null {
  if (from === to) return v;
  if (from === 'mg' && to === 'mcg') return v * 1000;
  if (from === 'mcg' && to === 'mg') return v / 1000;
  return null;
}
export const showDose = (v: number, u: DoseUnit) => `${num(v, u === 'mg' ? 4 : u === 'IU' ? 3 : 1)} ${u}`;
