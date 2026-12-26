import { addDays, weekday } from './dates';
import { offOn } from './breaks';
import type { Data, Day } from './types';

export interface MonthDay { day: Day; workouts: number; doses: number; checked: boolean; off: boolean }
/** The first of the month `by` months from the one this day is in. */
export const monthAt = (day: Day, by = 0): Day => { const n = Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1 + by; return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}-01`; };
/** Weeks from the day the person's week begins on, with nothing in the places before the first and after the last. */
export function monthOf(d: Data, first: Day): (MonthDay | null)[][] {
  const next = monthAt(first, 1), days: (MonthDay | null)[] = Array.from({ length: (weekday(first) - d.settings.weekStart + 7) % 7 }, () => null);
  const count = (xs: string[]) => { const m = new Map<string, number>(); for (const x of xs) { const k = x.slice(0, 10); if (k >= first && k < next) m.set(k, (m.get(k) ?? 0) + 1); } return m; };
  const w = count(d.workouts.filter((x) => !x.deleted).map((x) => x.start)), x = count(d.doses.filter((y) => !y.deleted && y.status === 'taken').map((y) => y.at)), b = count(d.body.filter((y) => !y.deleted).map((y) => y.id));
  for (let day = first; day < next; day = addDays(day, 1)) days.push({ day, workouts: w.get(day) ?? 0, doses: x.get(day) ?? 0, checked: b.has(day), off: !!offOn(d.breaks, day) });
  while (days.length % 7) days.push(null);
  return Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7));
}
