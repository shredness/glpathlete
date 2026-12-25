import { days as daysOff, offOn } from './breaks';
import { addDays, weekday } from './dates';
import { AREAS } from './exercises';
import { isWork } from './strength';
import type { Break, Data, Day } from './types';

/** How many earlier weeks make the usual one. */
export const USUAL_WEEKS = 4;
export interface AreaSets { area: string; now: number; /** a middling week, from the last full ones; null until there are two */ usual: number | null }
export const mondayOf = (d: Day): Day => addDays(d, -((weekday(d) + 6) % 7));
const mostlyOff = (bs: Break[], monday: Day) => Array.from({ length: 7 }, (_, i) => offOn(bs, addDays(monday, i))).filter((b) => b && daysOff(b, addDays(monday, 6)) >= 3).length >= 3;

/**
 * Working sets this week for each part of the body, beside the usual week. A lift counts once, for the part it is filed
 * under. Warm-ups, misses and drops do not count. A week that was mostly time off is not a usual one.
 */
export function weekSets(d: Data, today: Day): { rows: AreaSets[]; workouts: number; of: number } | null {
  const area = new Map(d.exercises.map((e) => [e.id, e.area])), monday = mondayOf(today);
  const by = new Map<Day, Map<string, number>>(), count = new Map<Day, number>();
  let first: Day | null = null;
  for (const w of d.workouts) {
    const day = w.start.slice(0, 10);
    if (w.deleted || day > today) continue;
    const m = mondayOf(day);
    if (!first || day < first) first = day;
    if (m < addDays(monday, -7 * USUAL_WEEKS)) continue;
    count.set(m, (count.get(m) ?? 0) + 1);
    const sets = by.get(m) ?? by.set(m, new Map()).get(m)!;
    for (const e of w.entries) {
      const n = e.sets.filter((s) => isWork(s) && !s.drop).length, a = area.get(e.exerciseId) ?? 'Other';
      if (n) sets.set(a, (sets.get(a) ?? 0) + n);
    }
  }
  if (!first || !count.size) return null;
  // the week the log began in may be half a week
  const full = Array.from({ length: USUAL_WEEKS }, (_, i) => addDays(monday, -7 * (i + 1))).filter((m) => first! <= m && !mostlyOff(d.breaks, m));
  const rows = AREAS.flatMap((a) => {
    const now = by.get(monday)?.get(a) ?? 0, usual = full.length >= 2 ? Math.round(full.reduce((n, m) => n + (by.get(m)?.get(a) ?? 0), 0) / full.length) : null;
    return now || usual ? [{ area: a, now, usual }] : [];
  });
  return rows.length ? { rows, workouts: count.get(monday) ?? 0, of: full.length } : null;
}
