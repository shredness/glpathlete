import { daysBetween } from './dates';
import { unsettled } from './breaks';
import type { Break, Day, Exercise, WorkSet } from './types';
import { fromKg, toKg } from './units';

/** Numbers older than this are not something to add weight to. */
const STALE = 21;
export interface Aim { up: boolean; kg: number; /** the weight it starts from */ was: number; reps: number; /** working sets that reached the top, of all of them */ hit: number; of: number }

/**
 * The lifter's own rule: when every working set at the heaviest weight reaches the top of the range, the weight goes up by
 * the step they chose and the reps start again at the bottom. Until then the weight stays. It only ever repeats their rule,
 * and says nothing when the last session is no fair base: easy, weeks ago, or in or just after time off.
 */
export function nextAim(ex: Exercise, sets: WorkSet[], last: { day: Day; easy?: boolean }, breaks: Break[], today: Day, unit: 'lb' | 'kg'): Aim | null {
  const r = ex.rule, work = sets.filter((s) => s.done && !s.warm && !s.drop);
  if (!r || ex.kind === 'time' || !work.length || last.easy || daysBetween(last.day, today) > STALE || unsettled(breaks, today, ex.id) || unsettled(breaks, last.day, ex.id)) return null;
  // help on an assisted lift is what comes off, so less of it is the heavier set
  const hard = work.reduce((m, s) => ((ex.kind === 'assisted' ? s.kg < m : s.kg > m) ? s.kg : m), work[0].kg);
  // sets of five on a heavy day were never meant for a rule of eight to twelve
  if (work.every((s) => !s.missed && s.reps < r.lo)) return null;
  const at = work.filter((s) => Math.abs(s.kg - hard) < 0.01), hit = at.filter((s) => !s.missed && s.reps >= r.hi).length, up = hit === at.length;
  // a back-off set is lighter on purpose; one single at the top is not a rule met
  if (up && at.length < Math.min(2, work.length)) return null;
  const step = (ex.kind === 'assisted' ? -1 : 1) * fromKg(r.stepKg, unit);
  const kg = up ? Math.max(0, toKg(Number((fromKg(hard, unit) + step).toFixed(2)), unit)) : hard;
  if (up && Math.abs(kg - hard) < 0.01) return null;
  return { up, kg, was: hard, reps: up ? r.lo : r.hi, hit, of: at.length };
}
