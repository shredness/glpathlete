import { daysBetween } from './dates';
import type { Day, Dose } from './types';
export interface Site { id: string; name: string; x: number; y: number }
/** Positions on a 200 x 260 front view, left and right as you see yourself in a mirror. */
export const SITES: Site[] = [
  { id: 'arm-l', name: 'Left arm, back', x: 43, y: 86 }, { id: 'arm-r', name: 'Right arm, back', x: 157, y: 86 },
  { id: 'belly-ul', name: 'Belly, upper left', x: 84, y: 112 }, { id: 'belly-ur', name: 'Belly, upper right', x: 116, y: 112 },
  { id: 'belly-ll', name: 'Belly, lower left', x: 82, y: 138 }, { id: 'belly-lr', name: 'Belly, lower right', x: 118, y: 138 },
  { id: 'thigh-l', name: 'Left thigh', x: 80, y: 196 }, { id: 'thigh-r', name: 'Right thigh', x: 120, y: 196 },
];
export const siteName = (id: string) => SITES.find((s) => s.id === id)?.name ?? id;
export function siteUse(doses: Dose[], asOf: Day): Map<string, { last: Day; days: number; count: number }> {
  const m = new Map<string, { last: Day; days: number; count: number }>();
  for (const d of doses) {
    if (d.deleted || d.status !== 'taken' || !d.site) continue;
    const day = d.at.slice(0, 10);
    if (day > asOf) continue;
    const c = m.get(d.site);
    if (!c) m.set(d.site, { last: day, days: daysBetween(day, asOf), count: 1 });
    else { c.count++; if (day > c.last) { c.last = day; c.days = daysBetween(day, asOf); } }
  }
  return m;
}
export interface Reacted { id: string; hit: number; of: number }
/** How often a spot reacted, by place or by vial, for those where it happened at all. Counts, and no reason given. */
export function reactions(doses: Dose[], by: 'site' | 'vialId'): Reacted[] {
  const m = new Map<string, Reacted>();
  for (const d of doses) { const id = d[by]; if (d.deleted || d.status !== 'taken' || !id) continue; const c = m.get(id) ?? { id, hit: 0, of: 0 }; c.of++; if (d.reacted) c.hit++; m.set(id, c); }
  return [...m.values()].filter((x) => x.hit > 0).sort((a, b) => b.hit / b.of - a.hit / a.of || b.hit - a.hit);
}
/** The place rested longest. Never-used places come first. */
export function restedSite(doses: Dose[], asOf: Day): string {
  const u = siteUse(doses, asOf);
  const order = ['belly-ll', 'belly-lr', 'thigh-l', 'thigh-r', 'belly-ul', 'belly-ur', 'arm-l', 'arm-r'];
  return [...order].sort((a, b) => (u.get(b)?.days ?? 9999) - (u.get(a)?.days ?? 9999))[0];
}
