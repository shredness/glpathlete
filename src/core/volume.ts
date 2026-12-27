import { addDays, weekday } from './dates';
import { AREAS } from './exercises';
import { helpsOf, partOf, unfiled } from './parts';
import { isWork } from './strength';
import type { Break, Data, Day, Exercise } from './types';

/** How many earlier weeks make the usual one. */
export const USUAL_WEEKS = 4;
/** What a set counts for in a part that helps. A convention that fits training studies best on average, not a share anyone measured. */
export const HELP_SET = 0.5;
export interface AreaSets { area: string; /** sets of lifts done for this part */ now: number; /** those, and half of every set it helped with */ all: number; /** a middling week, from the last full ones; null until there are two */ usual: number | null }
/** The first day of the training week this day is in. The person says which day that is. */
export const weekOf = (d: Day, starts: number): Day => addDays(d, -((weekday(d) - starts + 7) % 7));
/** Three days or more of the week off, from everything or from a lift for this part of the body. */
const mostlyOff = (bs: Break[], from: Day, inArea: (id: string) => boolean) => Array.from({ length: 7 }, (_, i) => addDays(from, i)).filter((x) => bs.some((b) => !b.deleted && x >= b.from && (!b.to || x <= b.to) && (!b.lifts?.length || b.lifts.some(inArea)))).length >= 3;

/**
 * Working sets this week for each part of the body, beside the usual week. A lift counts once, for the part it is filed
 * under, and half for each part that helps, which is kept apart. Warm-ups, misses and drops do not count. A week that was mostly time off is not a usual one.
 */
export function weekSets(d: Data, today: Day): { rows: AreaSets[]; workouts: number; of: number } | null {
  const area = new Map(d.exercises.map((e) => [e.id, partOf(e)])), helps = new Map(d.exercises.map((e) => [e.id, helpsOf(e)])), help = new Map<string, number>(), starts = d.settings.weekStart, week = weekOf(today, starts);
  const by = new Map<Day, Map<string, number>>(), count = new Map<Day, number>();
  let first: Day | null = null;
  for (const w of d.workouts) {
    const day = w.start.slice(0, 10);
    if (w.deleted || day > today) continue;
    const m = weekOf(day, starts);
    if (!first || day < first) first = day;
    if (m < addDays(week, -7 * USUAL_WEEKS)) continue;
    count.set(m, (count.get(m) ?? 0) + 1);
    const sets = by.get(m) ?? by.set(m, new Map()).get(m)!;
    for (const e of w.entries) {
      const n = e.sets.filter((s) => isWork(s) && !s.drop).length, a = area.get(e.exerciseId) ?? 'Other';
      if (n) sets.set(a, (sets.get(a) ?? 0) + n);
      if (n && m === week) for (const h of helps.get(e.exerciseId) ?? []) help.set(h, (help.get(h) ?? 0) + n * HELP_SET);
    }
  }
  if (!first || !count.size) return null;
  // the week the log began in may be half a week
  const last = Array.from({ length: USUAL_WEEKS }, (_, i) => addDays(week, -7 * (i + 1))).filter((m) => first! <= m);
  let of = 0;
  const rows = AREAS.flatMap((a) => {
    const full = last.filter((m) => !mostlyOff(d.breaks, m, (id) => area.get(id) === a));
    of = Math.max(of, full.length);
    const now = by.get(week)?.get(a) ?? 0, usual = full.length >= 2 ? Math.round(full.reduce((n, m) => n + (by.get(m)?.get(a) ?? 0), 0) / full.length) : null;
    const all = now + (help.get(a) ?? 0);
    return all || usual ? [{ area: a, now, all, usual }] : [];
  });
  return rows.length ? { rows, workouts: count.get(week) ?? 0, of } : null;
}

/** Lifts in the log that nothing files under a part of the body, the most done lately first. */
export function strays(d: Data, today: Day): { e: Exercise; sets: number }[] {
  const from = addDays(weekOf(today, d.settings.weekStart), -7 * USUAL_WEEKS), n = new Map<string, number>();
  for (const w of d.workouts) if (!w.deleted) for (const e of w.entries) n.set(e.exerciseId, (n.get(e.exerciseId) ?? 0) + (w.start.slice(0, 10) >= from ? e.sets.filter((s) => isWork(s) && !s.drop).length : 0));
  return d.exercises.filter((e) => !e.deleted && n.has(e.id) && unfiled(e)).map((e) => ({ e, sets: n.get(e.id)! })).sort((a, b) => b.sets - a.sets || a.e.name.localeCompare(b.e.name));
}
