import { addDays, dayNum, daysBetween } from './dates';
import type { BodyDay, Day, ScanBy } from './types';

export interface Point { day: Day; kg: number }
const read = new WeakMap<BodyDay[], Point[]>(), drawn = new WeakMap<Point[], Point[]>();
/** Every weigh-in, oldest first. Kept for as long as the log is unchanged, since every screen asks. */
export function weighIns(body: BodyDay[]): Point[] {
  let p = read.get(body);
  if (!p) read.set(body, p = body.filter((b) => !b.deleted && b.kg).map((b) => ({ day: b.id, kg: b.kg! })).sort((a, b) => a.day.localeCompare(b.day)));
  return p;
}

/** Days over which a weigh-in's say falls to a third. */
const REACH = 14;
/** How sure a slope from a few days has to be: three readings in a row say what you weigh, not how fast it is going. */
const CALM = 22;
/**
 * Smoothed weight: at each weigh-in, a straight line through the readings around it, the nearest counting most. A plain
 * running average trails a falling weight by a week, which hid pounds that were really gone and gave them to the next dose.
 */
export function trend(pts: Point[]): Point[] {
  const had = drawn.get(pts);
  if (had) return had;
  const n = pts.map((p) => dayNum(p.day)), out: Point[] = [];
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    while (n[i] - n[a] > REACH * 5) a++;
    let w = 0, wx = 0, wy = 0, wxx = 0, wxy = 0;
    for (let k = a; k < pts.length && n[k] - n[i] <= REACH * 5; k++) {
      const x = n[k] - n[i], v = Math.exp(-Math.abs(x) / REACH), y = pts[k].kg - pts[i].kg;
      w += v; wx += v * x; wy += v * y; wxx += v * x * x; wxy += v * x * y;
    }
    const mx = wx / w, my = wy / w, slope = (wxy - w * mx * my) / (wxx - w * mx * mx + CALM);
    out.push({ day: pts[i].day, kg: pts[i].kg + my - slope * mx });
  }
  drawn.set(pts, out);
  return out;
}
/** The trend on a day, drawn straight between weigh-ins. Null outside them, give or take ten days. */
export function trendOn(tr: Point[], day: Day): number | null {
  if (!tr.length) return null;
  const n = dayNum(day);
  if (n <= dayNum(tr[0].day)) return dayNum(tr[0].day) - n <= 10 ? tr[0].kg : null;
  const last = tr[tr.length - 1];
  if (n >= dayNum(last.day)) return n - dayNum(last.day) <= 10 ? last.kg : null;
  for (let i = 1; i < tr.length; i++) {
    const b = dayNum(tr[i].day);
    if (b >= n) {
      const a = dayNum(tr[i - 1].day);
      return tr[i - 1].kg + ((tr[i].kg - tr[i - 1].kg) * (n - a)) / (b - a || 1);
    }
  }
  return null;
}

export interface Rate { kgPerWeek: number; pctPerWeek: number; points: number }
/** Straight-line fit over the last five weeks, so a weekly weigher can miss one. Needs four weigh-ins across two weeks. */
export function rate(pts: Point[], asOf: Day, window = 35): Rate | null {
  const xs = pts.filter((p) => p.day > addDays(asOf, -window) && p.day <= asOf);
  if (xs.length < 4 || daysBetween(xs[0].day, xs[xs.length - 1].day) < 13) return null;
  const mx = xs.reduce((s, p) => s + dayNum(p.day), 0) / xs.length;
  const my = xs.reduce((s, p) => s + p.kg, 0) / xs.length;
  let a = 0;
  let b = 0;
  for (const p of xs) { a += (dayNum(p.day) - mx) * (p.kg - my); b += (dayNum(p.day) - mx) ** 2; }
  const w = (a / b) * 7;
  return { kgPerWeek: w, pctPerWeek: (w / my) * 100, points: xs.length };
}

export const EFFECTS: { id: string; name: string; urgent?: boolean }[] = [
  { id: 'nausea', name: 'Nausea' },
  { id: 'vomiting', name: 'Vomiting', urgent: true },
  { id: 'belly', name: 'Stomach pain', urgent: true },
  { id: 'constipation', name: 'Constipation' },
  { id: 'diarrhea', name: 'Diarrhea', urgent: true },
  { id: 'reflux', name: 'Reflux' },
  { id: 'little', name: 'Ate very little' },
  { id: 'fatigue', name: 'Fatigue' },
  { id: 'headache', name: 'Headache' },
  { id: 'dizzy', name: 'Dizziness' },
  { id: 'site', name: 'Injection site reaction' },
  { id: 'skin', name: 'Skin sore or burning' },
  { id: 'sleep', name: 'Poor sleep' },
  { id: 'hair', name: 'Hair shedding' },
];
/** One a person named is kept under its own name. */
export const ownEffect = (name: string) => `own:${name.trim().slice(0, 40)}`;
export const effectName = (id: string) => EFFECTS.find((e) => e.id === id)?.name ?? id.replace(/^own:/, '');
/** The ones named here before, newest first, so a word typed once is a tap from then on. */
export const ownEffects = (body: BodyDay[]) => [...new Set(body.filter((b) => !b.deleted).sort((a, b) => b.id.localeCompare(a.id)).flatMap((b) => Object.entries(b.effects ?? {}).filter(([k, v]) => v > 0 && k.startsWith('own:')).map(([k]) => k)))].slice(0, 8);
export const LEVELS = ['None', 'Mild', 'Moderate', 'Severe'];

export const SCANS: { v: ScanBy; l: string }[] = [{ v: 'dexa', l: 'DEXA scan' }, { v: 'bia', l: 'InBody or similar' }, { v: 'scale', l: 'Home scale' }, { v: 'other', l: 'Something else' }];
export interface Measured { key: 'waistCm' | 'fatPct' | 'leanKg'; by?: ScanBy; first: { day: Day; v: number }; last: { day: Day; v: number } | null }
/** First and latest of each measurement up to a day. Two machines disagree by more than a body changes, so a scan is only set against one made the same way. */
export function measured(body: BodyDay[], asOf: Day): Measured[] {
  const days = body.filter((x) => !x.deleted && x.id <= asOf).sort((a, b) => a.id.localeCompare(b.id));
  return (['waistCm', 'fatPct', 'leanKg'] as const).flatMap((key) => {
    const all = days.filter((x) => x[key]), by = key === 'waistCm' ? undefined : all.at(-1)?.scan, xs = key === 'waistCm' ? all : all.filter((x) => x.scan === by);
    if (!xs.length) return [];
    const at = (x: BodyDay) => ({ day: x.id, v: x[key]! });
    return [{ key, ...(by ? { by } : {}), first: at(xs[0]), last: xs.length > 1 ? at(xs.at(-1)!) : null }];
  });
}

/** The time put on what came from a file: older than anything typed, here or on another phone. */
export const IMPORTED = 1;
/** What a file knows about a day that the log does not. What is logged stays, and a scan is taken whole or not at all, so one machine's number never sits under another's name. Null when there is nothing to add. */
export function addTo(was: BodyDay, add: BodyDay): BodyDay | null {
  const scanned = !!(was.fatPct || was.leanKg), out: any = { ...was };
  let n = 0;
  for (const [k, v] of Object.entries(add)) {
    if (k === 'id' || k === 'updatedAt' || k === 'when' || (was as any)[k] !== undefined || (scanned && ['fatPct', 'leanKg', 'scan'].includes(k))) continue;
    out[k] = v; n++; (out.when ??= { ...was.when })[k] = IMPORTED;
  }
  if (!n) return null;
  if (out.cleared) { out.cleared = out.cleared.filter((k: string) => out[k] === undefined); if (!out.cleared.length) delete out.cleared; }
  return out;
}
