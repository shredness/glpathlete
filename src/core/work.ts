import { offOn } from './breaks';
import { addDays, daysBetween } from './dates';
import { byTotal } from './exercises';
import { isWork } from './strength';
import type { Data, Day, Exercise } from './types';

/**
 * How much of a lift is done in a week, now against the start. It stands beside strength and is never mixed into it: more
 * work is not more strength, and strength kept on less work is still kept.
 *
 * Counted from one session of the lift to the next, not by the calendar. A lift that comes round every nine days falls
 * twice in one week and not at all in another, and calendar weeks would call that a rise and a fall.
 */
export const WORK_DAYS = 42;
/** Six weeks of training differ by about this much without anything having changed. */
export const WORK_HOLD = 0.1;
/** This long without a workout of any kind is time off or a gap in the log. */
const NOTHING = 10;
/** A session and the days until the next one of the same lift. */
export interface Turn { day: Day; days: number; /** an easy session: kept to be seen, and never averaged */ easy?: 'easy' | 'deload'; /** kg times reps, or reps where the body is the load */ n: number }
export interface Work { unit: 'kg' | 'reps'; /** a week, on average */ was: number; now: number; ratio: number; word: 'up' | 'same' | 'down' | /** apart, and by no more than its sessions differ among themselves */ 'loose'; /** the first day it is measured from, when the lift began after the start */ since: Day | null; /** the same average, week by week */ line: { day: Day; v: number }[]; /** easy sessions and deloads at the pace of their own days, to see how far each one dips */ light: { day: Day; v: number; deload: boolean }[] }

/** The turns that can be read: not across time off or a gap in the log, or with a weight missing. */
export function turns(d: Data, ex: Exercise, asOf: Day): Turn[] {
  const by = new Map<Day, { n: number; bad: boolean; easy?: Turn['easy'] }>(), any = new Set<Day>();
  for (const w of d.workouts) {
    const day = w.start.slice(0, 10);
    if (w.deleted || day > asOf) continue;
    any.add(day);
    const sets = w.entries.filter((e) => e.exerciseId === ex.id).flatMap((e) => e.sets).filter(isWork);
    if (!sets.length) continue;
    const x = by.get(day) ?? by.set(day, { n: 0, bad: false }).get(day)!;
    x.n += sets.reduce((n, s) => n + (ex.kind === 'weight' ? s.kg : 1) * s.reps, 0);
    // a set with no weight typed is a gap in the log, and would read as less work than it was
    if (w.easy) x.easy = w.deload ? 'deload' : 'easy';
    if (ex.kind === 'weight' && sets.some((s) => !(s.kg > 0))) x.bad = true;
  }
  const on = [...by].sort((a, b) => a[0].localeCompare(b[0])), all = [...any].sort(), idle: [Day, Day][] = all.flatMap((x, i) => (i && daysBetween(all[i - 1], x) >= NOTHING ? [[all[i - 1], x] as [Day, Day]] : []));
  return on.slice(0, -1).flatMap(([day, x], i) => {
    const next = on[i + 1][0], days = daysBetween(day, next), off = Array.from({ length: days }, (_, k) => addDays(day, k)).filter((y) => offOn(d.breaks, y, ex.id)).length;
    return x.bad || off >= 3 || idle.some(([a, b]) => a < next && b > day) ? [] : [{ day, days, n: x.n, ...(x.easy ? { easy: x.easy } : {}) }];
  });
}
/** A week of it, on average. Two turns over two weeks at least, or it says nothing. */
const perWeek = (ts: Turn[]): number | null => { const days = ts.reduce((n, t) => n + t.days, 0); return ts.length < 2 || days < 14 ? null : (ts.reduce((n, t) => n + t.n, 0) / days) * 7; };

/** How far such an average can be off, as a share of it: a heavy day and a light day in turn make a few of them a poor measure. */
const wobble = (ts: Turn[]): number => { const days = ts.reduce((n, t) => n + t.days, 0), r = ts.reduce((n, t) => n + t.n, 0) / days, k = ts.length; return Math.sqrt((ts.reduce((n, t) => n + (t.n - r * t.days) ** 2, 0) * k) / (k - 1)) / days / r; };
export function workOf(d: Data, ex: Exercise, start: Day, asOf: Day): Work | null {
  // a lift scored by its total reps already says how much was done
  if (ex.kind === 'time' || byTotal(ex)) return null;
  const every = turns(d, ex, asOf), all = every.filter((t) => !t.easy), within = (from: Day, to: Day) => all.filter((t) => t.day >= from && t.day <= to);
  let base = within(addDays(start, -WORK_DAYS + 14), addDays(start, 13)), since: Day | null = null;
  if (perWeek(base) === null) { const first = all.find((t) => t.day >= start)?.day; if (!first) return null; base = within(first, addDays(first, WORK_DAYS - 1)); since = first > addDays(start, 14) ? first : null; }
  const now = within(addDays(asOf, -WORK_DAYS + 1), asOf).filter((t) => t.day > (base.at(-1)?.day ?? '')), a = perWeek(base), b = perWeek(now);
  if (!a || !b) return null;
  const pct = Math.round((b / a - 1) * 100) / 100, sure = Math.abs(pct) > 1.64 * Math.hypot(wobble(base), wobble(now)), line: Work['line'] = [];
  for (let day = asOf, from = all[0].day; daysBetween(from, day) >= WORK_DAYS - 14; day = addDays(day, -7)) { const v = perWeek(within(addDays(day, -WORK_DAYS + 1), day)); if (v !== null) line.unshift({ day, v }); }
  return { unit: ex.kind === 'weight' ? 'kg' : 'reps', was: a, now: b, ratio: b / a, word: Math.abs(pct) <= WORK_HOLD ? 'same' : !sure ? 'loose' : pct > 0 ? 'up' : 'down', since, line, light: every.filter((t) => t.easy && line.length && t.day >= line[0].day).map((t) => ({ day: t.day, v: (t.n / t.days) * 7, deload: t.easy === 'deload' })) };
}
