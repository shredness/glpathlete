import { addDays, daysBetween } from './dates';
import { slots } from './schedule';
import type { Break, Day, Protocol } from './types';

/** After time off the first sessions say little, so early warnings wait this long. */
export const SETTLE = 14;
/** Shorter than this and nobody comes back weaker. */
const SHORT = 5;

export const WHY: { v: Break['why']; l: string }[] = [{ v: 'trip', l: 'Trip' }, { v: 'ill', l: 'Ill' }, { v: 'hurt', l: 'Hurt' }, { v: 'rest', l: 'Rest' }];
export const sayWhy = (b: Break) => ({ trip: 'on a trip', ill: 'ill', hurt: 'injured', rest: 'resting' })[b.why];

/** A break from named lifts touches those only. One with no names is a break from all of them. */
const touches = (b: Break, lift?: string) => !b.deleted && (!b.lifts?.length || (lift !== undefined && b.lifts.includes(lift)));
/** Off on this day, from everything, or from this lift. */
export const offOn = (bs: Break[], day: Day, lift?: string): Break | null => bs.find((b) => touches(b, lift) && day >= b.from && (!b.to || day <= b.to)) ?? null;
export const days = (b: Break, today: Day) => daysBetween(b.from, b.to ?? today) + 1;
/** Back from a break long enough to show, and not for long yet. */
export const backFrom = (bs: Break[], day: Day, lift?: string): Break | null => (offOn(bs, day, lift) ? null : bs.filter((b) => touches(b, lift) && b.to && b.to < day && b.to >= addDays(day, -SETTLE) && days(b, day) >= SHORT).sort((a, b) => b.to!.localeCompare(a.to!))[0] ?? null);
/** Too close to a break for a drop to mean anything. */
export const unsettled = (bs: Break[], day: Day, lift?: string) => !!offOn(bs, day, lift) || !!backFrom(bs, day, lift);

/** What is planned in these days, so it can be packed. */
export function dosesWithin(ps: Protocol[], from: Day, to: Day): { protocol: Protocol; n: number; days: Day[] }[] {
  return ps.filter((p) => !p.deleted && p.steps.length).flatMap((p) => { const s = slots(p, from, to); return s.length ? [{ protocol: p, n: s.length, days: [...new Set(s.map((x) => x.day))] }] : []; });
}
