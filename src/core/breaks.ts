import { addDays, daysBetween } from './dates';
import { slots } from './schedule';
import type { Break, Day, Protocol, Workout } from './types';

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

/** What is planned in these days, so it can be packed: a line for each amount, since a rise can fall in the middle. */
export function dosesWithin(ps: Protocol[], from: Day, to: Day): { protocol: Protocol; amount: number; n: number; days: Day[] }[] {
  const out: { protocol: Protocol; amount: number; n: number; days: Day[] }[] = [];
  for (const p of ps) if (!p.deleted && p.steps.length) for (const s of slots(p, from, to)) {
    const at = out.find((x) => x.protocol === p && x.amount === s.step.amount) ?? out[out.push({ protocol: p, amount: s.step.amount, n: 0, days: [] }) - 1];
    at.n++; if (at.days.at(-1) !== s.day) at.days.push(s.day);
  }
  return out;
}

/** A week back is enough for the lifts to be compared again: the best of two weeks is read, and the first sessions seldom are it. */
export const CLEAR = 7;
/** Full breaks long enough to matter that fall in, or in the week before, the weeks being compared. */
export const nearby = (bs: Break[], from: Day, to: Day): Break[] => bs.filter((b) => touches(b) && days(b, to) >= SHORT && b.from <= to && (!b.to || b.to >= addDays(from, -CLEAR)));

/**
 * A break with no last day while the log shows training again: the day it seems to have begun again. A session or two in a
 * hotel is still a break, so it takes two in the last ten days, a week or more in.
 */
export function backAlready(b: Break, workouts: Workout[], today: Day): { day: Day; n: number } | null {
  if (b.to || b.lifts?.length || daysBetween(b.from, today) < 7) return null;
  const on = [...new Set(workouts.filter((w) => !w.deleted).map((w) => w.start.slice(0, 10)).filter((x) => x >= b.from && x <= today))].sort();
  if (on.filter((x) => x > addDays(today, -10)).length < 2) return null;
  // after the longest stretch with nothing in it, if one stands out from the days between two ordinary sessions
  let at = 0, most = daysBetween(b.from, on[0]);
  on.forEach((x, i) => { const gap = i ? daysBetween(on[i - 1], x) : 0; if (gap > Math.max(most, 6)) { most = gap; at = i; } });
  return { day: on[at], n: on.length - at };
}
