import { addDays, daysBetween, fmtDay } from './dates';
import { byDose, overview, type Overview } from './insight';
import { BASE_AFTER, beforeStart, RECENT_DAYS } from './strength';
import type { BodyDay, Data, Day, Protocol } from './types';

/** The stretch of time Progress looks at. */
export type Span = '4w' | '3m' | 'dose' | 'all';
export interface Range { v: Span; l: string; from: Day }

/** Only stretches that begin clearly after the start: a longer one would be the whole log under another name. */
export function ranges(d: Data, p: Protocol | null, o: Overview): Range[] {
  const row = p ? byDose(d, p, o).at(-1) : undefined, on = row && row.to === o.asOf && row.days >= 14 ? row : null;
  const some: Range[] = [{ v: '4w', l: '4 weeks', from: addDays(o.asOf, -28) }, { v: '3m', l: '3 months', from: addDays(o.asOf, -91) }, ...(on ? [{ v: 'dose' as const, l: on.off ? 'Since stopping' : 'This dose', from: on.from }] : [])];
  return [...some.filter((r) => r.from > addDays(o.start, BASE_AFTER)), { v: 'all', l: 'All', from: o.start }];
}
/** The same reading of the log with another first day, so every rule for strength and weight stays the same one. */
export const ranged = (d: Data, o: Overview, from: Day): Overview => (from === o.start ? o : overview({ ...d, settings: { ...d.settings, startDay: from } }, o.asOf) ?? o);
/**
 * Strength through a stretch: each lift's best of the four weeks up to a day against where the stretch began, over at least
 * half of the lifts. Lifts that have not been done again since it began would leave a line of one or two that jumps about.
 */
export function stretchLine(o: Overview): { day: Day; v: number }[] {
  if (o.strength.ratio === null) return [];
  const n = daysBetween(o.start, o.asOf), step = n > 120 ? 7 : 4, days: Day[] = [];
  // until four weeks in, a day's own four weeks still hold the sessions it is compared with
  for (let i = RECENT_DAYS; i < n; i += step) days.push(addDays(o.start, i));
  return [{ day: o.start, v: 1 }, ...beforeStart(o.map, o.start, o.asOf, days).map((p) => ({ day: p.day, v: p.ratio })), { day: o.asOf, v: o.strength.ratio }];
}
/** What was measured in the stretch, led by the last one before it, which is where it began. */
export function within<T>(xs: T[], from: Day | null, dayOf: (x: T) => Day): T[] {
  if (!from) return xs;
  const i = xs.findIndex((x) => dayOf(x) > from);
  return i < 0 ? xs.slice(-1) : xs.slice(Math.max(0, i - 1));
}
export const bodyWithin = (body: BodyDay[], from: Day | null, has: (b: BodyDay) => boolean) => within(body.filter((b) => !b.deleted && has(b)).sort((a, b) => a.id.localeCompare(b.id)), from, (b) => b.id);
/** In words, what each figure in it is held against. */
export const against = (r: Range, o: Overview) => (r.v === 'all' ? `Since your start on ${fmtDay(o.start, o.asOf)}. Everything is compared with that.` : `Since ${fmtDay(r.from, o.asOf)}. Weight is compared with that day, and lifts with your best in the four weeks around it.`);
