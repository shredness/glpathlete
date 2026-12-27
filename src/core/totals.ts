import { offOn } from './breaks';
import { addDays } from './dates';
import { bestOf, isWork, RECENT_DAYS, startOf, verdictOf, type Verdict } from './strength';
import type { Break, Day, Exercise, Workout } from './types';

/**
 * Lifts scored by the whole session: kettlebell swings, and any lift done as "as many as I can in twenty minutes".
 * The weight often cannot go up, so the reps of all working sets are added together and set against other sessions at the
 * same weight. No set of them points to a one-rep max, so they stay out of the strength line.
 */
export interface Total { day: Day; at: string; workoutId: string; easy: boolean; off?: boolean; deload?: boolean; kg: number; /** all working reps at that weight */ reps: number; sets: number[]; /** the time all of it was done in, where it is known */ mins: number | null }

/** One row per session. With more than one weight in it, the weight most of the reps were done at. */
export function totalsOf(ex: Exercise, workouts: Workout[], breaks: Break[] = []): Total[] {
  const out: Total[] = [];
  for (const w of workouts) {
    if (w.deleted) continue;
    const es = w.entries.filter((e) => e.exerciseId === ex.id), by = new Map<number, number[]>();
    for (const s of es.flatMap((e) => e.sets)) if (isWork(s)) { const k = Math.round(s.kg * 100) / 100; by.set(k, [...(by.get(k) ?? []), s.reps]); }
    const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0), top = [...by].sort((a, b) => sum(b[1]) - sum(a[1]) || b[0] - a[0])[0];
    if (!top) continue;
    const day = w.start.slice(0, 10), off = !!offOn(breaks, day, ex.id), mins = es.reduce((n, e) => n + (e.mins ?? 0), 0);
    out.push({ day, at: w.start, workoutId: w.id, easy: !!w.easy || off, ...(off ? { off } : w.deload && w.easy ? { deload: true } : {}), kg: top[0], reps: sum(top[1]), sets: top[1], mins: mins || ex.mins || null });
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

/** Time windows this close are the same one. */
export const WINDOW = 0.15;
/** Two totals that say something about each other: the same weight, the same time where both are known, and not one long set beside many short ones. */
export const alike = (a: Total, b: Total): boolean =>
  Math.abs(a.kg - b.kg) < 0.05 && (a.sets.length === 1) === (b.sets.length === 1) && (!a.mins || !b.mins || Math.abs(a.mins - b.mins) <= WINDOW * Math.max(a.mins, b.mins));

/** The hard session before this one that it can be set against. */
export const before = (me: Total, all: Total[]): Total | null => all.filter((t) => !t.easy && t.workoutId !== me.workoutId && t.at <= me.at && alike(t, me)).at(-1) ?? null;

export interface TotalReport { exercise: Exercise; last: Total; prev: Total | null; /** the best of the start and of the last four weeks */ base: Total | null; now: Total | null; ratio: number | null; verdict: Verdict; /** set when sessions like the latest began after the start, so it is measured from here */ since: Day | null; why: string }
const best = (ts: Total[]) => ts.reduce<Total | null>((m, t) => (!m || t.reps >= m.reps ? t : m), null);

/** Start against now, by the same windows and the same counting as a lift scored by its sets. */
export function reportTotal(ex: Exercise, all: Total[], start: Day | null, asOf: Day): TotalReport | null {
  const seen = all.filter((t) => t.day <= asOf), last = seen.filter((t) => !t.easy).at(-1) ?? seen.at(-1);
  if (!last) return null;
  const like = seen.filter((t) => alike(t, last)), from = start ?? like[0].day, { sessions: base, late } = startOf(like, from);
  const r: TotalReport = { exercise: ex, last, prev: before(last, seen), base: best(base), now: null, ratio: null, verdict: 'unclear', since: late && base.length ? base[0].day : null, why: '' };
  if (base.length < 2) return { ...r, why: 'Needs two sessions at this weight to set a starting point.' };
  const ids = new Set(base.map((t) => t.workoutId)), end = last.day > addDays(asOf, -RECENT_DAYS) ? last.day : asOf;
  const recent = like.filter((t) => !t.easy && !ids.has(t.workoutId) && t.day > addDays(end, -RECENT_DAYS));
  if (!recent.length) return { ...r, why: like.filter((t) => !t.easy).length > base.length ? `Not trained in the last ${RECENT_DAYS} days.` : 'Nothing to compare with your start yet.' };
  const k = Math.min(base.length, recent.length), now = best(recent)!;
  let ratio = bestOf(recent.map((t) => t.reps), k) / bestOf(base.map((t) => t.reps), k);
  // matching the best total of the start is never a loss, and a month under it is never a gain
  ratio = now.reps >= r.base!.reps ? Math.max(1, ratio) : Math.min(1, ratio);
  if (recent.length < 2) return { ...r, now, ratio, why: `Needs a second session in the last ${RECENT_DAYS} days.` };
  return { ...r, now, ratio, verdict: verdictOf(ratio) };
}
