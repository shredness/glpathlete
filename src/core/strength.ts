import { addDays, dayNum } from './dates';
import type { BodyDay, Day, Exercise, Workout, WorkSet } from './types';

/**
 * How strength is judged. Written down in docs/method.md and in the app under "How this works".
 *
 * 1. Each working set becomes an estimated one-rep max. If reps left in the tank were logged they count
 *    as reps, so an easy set of 5 is not read as a weak one.
 * 2. "Where you started" is the best of a baseline window around your start day.
 * 3. "Now" is the best of the last 28 days.
 * 4. A set at least as heavy, for at least as many reps, as your baseline best settles it whatever the
 *    formula says: you have not lost it.
 * 5. The headline is the median across your lifts, so one bad lift or one great one cannot carry it.
 */
export const RECENT_DAYS = 28;
/** The baseline window is as long as the recent one: the best of a longer window is higher by luck alone. */
export const BASE_BEFORE = 20;
export const BASE_AFTER = 7;
/** Within this of your start is "holding": day-to-day strength moves by about this much on its own. */
export const HOLD = 0.03;
/** Estimates from long sets are guesses. Longer sets are ignored. */
export const MAX_REPS = 15;

export function e1rm(kg: number, reps: number, rir = 0): number | null {
  const r = reps + Math.max(0, rir);
  if (!(kg > 0) || !(reps >= 1) || r > MAX_REPS) return null;
  return r <= 1 ? kg : kg * (1 + r / 30);
}

/** Bodyweight on a day: the nearest weigh-in, by date. */
export function weightOn(day: Day, body: BodyDay[]): number | null {
  let best: number | null = null;
  let bestD = Infinity;
  const n = dayNum(day);
  for (const b of body) {
    if (b.deleted || !b.kg) continue;
    const d = Math.abs(dayNum(b.id) - n);
    if (d < bestD) { bestD = d; best = b.kg; }
  }
  return best;
}
/** What was actually moved: added weight plus the share of bodyweight, less any assistance. */
export function loadOf(set: WorkSet, ex: Exercise, bw: number | null): number | null {
  if (ex.kind === 'weight') return set.kg;
  if (!bw) return null;
  const own = bw * (ex.share ?? 1);
  return ex.kind === 'assisted' ? own - set.kg : own + set.kg;
}

export interface Best { day: Day; kg: number; reps: number; rir?: number; load: number; est: number; bw: number | null }
export interface Session { day: Day; workoutId: string; easy: boolean; best: Best; /** the best set with reps in the tank ignored */ plain: Best; volume: number }

export const isWork = (s: WorkSet) => s.done && !s.warm && s.reps > 0;

/** One row per session of a lift, with its best set. Sessions with only long or empty sets are left out. */
export function sessionsOf(ex: Exercise, workouts: Workout[], body: BodyDay[]): Session[] {
  const out: Session[] = [];
  for (const w of workouts) {
    if (w.deleted) continue;
    const day = w.start.slice(0, 10);
    let best: Best | null = null, plain: Best | null = null;
    let volume = 0;
    let bw: number | null | undefined;
    for (const e of w.entries) {
      if (e.exerciseId !== ex.id) continue;
      for (const s of e.sets) {
        if (!isWork(s)) continue;
        if (bw === undefined) bw = weightOn(day, body);
        const load = loadOf(s, ex, bw);
        if (load === null) continue;
        volume += load * s.reps;
        const est = e1rm(load, s.reps, s.rir);
        if (est !== null && (!best || est > best.est)) best = { day, kg: s.kg, reps: s.reps, rir: s.rir, load, est, bw };
        const flat = e1rm(load, s.reps);
        if (flat !== null && (!plain || flat > plain.est)) plain = { day, kg: s.kg, reps: s.reps, load, est: flat, bw };
      }
    }
    if (best) out.push({ day, workoutId: w.id, easy: !!w.easy, best, plain: plain!, volume });
  }
  return out.sort((a, b) => a.day.localeCompare(b.day));
}

/**
 * When some sessions logged reps left in the tank and others left the box blank, a set that says "2 left"
 * beats the very same set with nothing filled in. So the comparison is made both ways, with and without
 * them, and the smaller claim is the one shown.
 */
const mixed = (ss: Session[]) => { const n = ss.filter((s) => s.best.rir !== undefined).length; return n > 0 && n < ss.length; };
const plainly = (ss: Session[]) => ss.map((s) => ({ ...s, best: s.plain }));
/** For drawing one lift over time: all sessions on the same footing. */
export const evenly = (ss: Session[]) => (mixed(ss) ? plainly(ss) : ss);
export const smaller = (a: number, b: number) => (Math.abs(Math.log(a)) <= Math.abs(Math.log(b)) ? a : b);
/** One session against others, by the same rule. */
export function against(me: Session, others: Session[], pick: (xs: number[]) => number): number {
  const r = (m: Session, o: Session[]) => m.best.est / pick(o.map((s) => s.best.est));
  return mixed([me, ...others]) ? smaller(r(me, others), r(plainly([me])[0], plainly(others))) : r(me, others);
}

const top = (ss: Session[]): Best | null => ss.reduce<Best | null>((m, s) => (!m || s.best.est > m.est ? s.best : m), null);

/** Sessions that define where a lift started. */
export function baseline(all: Session[], start: Day): Session[] {
  const hard = all.filter((s) => !s.easy);
  const near = hard.filter((s) => s.day >= addDays(start, -BASE_BEFORE) && s.day <= addDays(start, BASE_AFTER));
  if (near.length >= 2) return near;
  // a lift picked up later starts from its own first two sessions
  const after = hard.filter((s) => s.day >= addDays(start, -BASE_BEFORE));
  return after.slice(0, 2);
}

export type Verdict = 'up' | 'holding' | 'below' | 'unclear';
export interface LiftReport {
  exercise: Exercise;
  verdict: Verdict;
  /** now / start, 1 = the same */
  ratio: number | null;
  base: Best | null;
  now: Best | null;
  /** the same comparison per kg of bodyweight */
  perKg: number | null;
  recentSessions: number;
  totalSessions: number;
  why: string;
}

export function compare(baseBest: Best, recent: Session[]): { ratio: number; now: Best } | null {
  const now = top(recent);
  if (!now) return null;
  let ratio = now.est / baseBest.est;
  // Matching the old best set outright settles it. Compared as lifted, so rir cannot argue with it.
  const proof = recent.some((s) => s.best.load >= baseBest.load * 0.999 && s.best.reps + (s.best.rir ?? 0) >= baseBest.reps + (baseBest.rir ?? 0));
  if (proof) ratio = Math.max(1, ratio);
  return { ratio, now };
}

export const verdictOf = (ratio: number): Verdict => (ratio > 1 + HOLD ? 'up' : ratio < 1 - HOLD ? 'below' : 'holding');

export function reportLift(ex: Exercise, all: Session[], start: Day, asOf: Day): LiftReport {
  const seen = all.filter((s) => s.day <= asOf);
  const r: LiftReport = { exercise: ex, verdict: 'unclear', ratio: null, base: null, now: null, perKg: null, recentSessions: 0, totalSessions: seen.length, why: '' };
  const base = baseline(seen, start);
  r.base = top(base);
  if (!r.base || base.length < 2) { r.why = 'Needs two sessions to set a starting point.'; return r; }
  const baseIds = new Set(base.map((s) => s.workoutId));
  const recentAll = seen.filter((s) => s.day > addDays(asOf, -RECENT_DAYS) && !baseIds.has(s.workoutId));
  const recent = recentAll.filter((s) => !s.easy);
  r.recentSessions = recent.length;
  if (!recent.length) {
    r.why = recentAll.length ? `Only easy sessions in the last ${RECENT_DAYS} days.` : seen.length > base.length ? `Not trained in the last ${RECENT_DAYS} days.` : 'Nothing to compare with your start yet.';
    return r;
  }
  let c = compare(r.base, recent)!;
  if (mixed([...base, ...recent])) {
    const flat = top(plainly(base))!, p = compare(flat, plainly(recent))!;
    if (smaller(c.ratio, p.ratio) === p.ratio) { c = p; r.base = flat; }
  }
  r.ratio = c.ratio;
  r.now = c.now;
  if (r.base.bw && c.now.bw) r.perKg = c.ratio / (c.now.bw / r.base.bw);
  const v = verdictOf(c.ratio);
  if (v === 'below' && recent.length < 2) { r.verdict = 'unclear'; r.why = 'One recent session, under your start. One session is not enough to call it.'; return r; }
  r.verdict = v;
  return r;
}

/**
 * An early warning, since the best of 28 days hides a slide for weeks: the last two or more hard sessions
 * all well under the best of the four weeks before them.
 */
export function slipping(all: Session[], asOf: Day): { sessions: number; drop: number } | null {
  const hard = all.filter((s) => !s.easy && s.day <= asOf);
  const last = hard.slice(-2);
  if (last.length < 2 || last[0].day < addDays(asOf, -21)) return null;
  const prior = hard.slice(0, -2).filter((s) => s.day >= addDays(last[0].day, -28));
  if (prior.length < 2) return null;
  const left = Math.max(...last.map((s) => against(s, prior, (xs) => median(xs)!)));
  return left < 0.95 ? { sessions: 2, drop: 1 - left } : null;
}

export const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export interface StrengthIndex { asOf: Day; ratio: number | null; lifts: LiftReport[]; counted: number }

export type SessionMap = Map<string, Session[]>;
export function sessionMap(exercises: Exercise[], workouts: Workout[], body: BodyDay[]): SessionMap {
  const usedIds = new Set<string>();
  for (const w of workouts) if (!w.deleted) for (const e of w.entries) usedIds.add(e.exerciseId);
  const m: SessionMap = new Map();
  for (const ex of exercises) {
    if (!usedIds.has(ex.id)) continue;
    const s = sessionsOf(ex, workouts, body);
    if (s.length) m.set(ex.id, s);
  }
  return m;
}

export function strengthIndex(exercises: Exercise[], map: SessionMap, start: Day, asOf: Day): StrengthIndex {
  const lifts: LiftReport[] = [];
  for (const ex of exercises) {
    const s = map.get(ex.id);
    if (s) lifts.push(reportLift(ex, s, start, asOf));
  }
  const ratios = lifts.filter((l) => l.ratio !== null && l.verdict !== 'unclear').map((l) => l.ratio!);
  lifts.sort((a, b) => b.totalSessions - a.totalSessions || a.exercise.name.localeCompare(b.exercise.name));
  return { asOf, ratio: median(ratios), lifts, counted: ratios.length };
}

/** The index at each of the given days, for a chart. */
export function indexSeries(exercises: Exercise[], map: SessionMap, start: Day, days: Day[]): { day: Day; ratio: number }[] {
  const out: { day: Day; ratio: number }[] = [];
  for (const day of days) {
    const r = strengthIndex(exercises, map, start, day).ratio;
    if (r !== null) out.push({ day, ratio: r });
  }
  return out;
}

export interface Record_ { exercise: Exercise; kind: 'strongest' | 'pound for pound'; best: Best; before: number }
/** Personal bests set in one workout, against everything before it. Needs three earlier sessions, so a new lift is not all records. */
export function records(w: Workout, exercises: Exercise[], map: SessionMap): Record_[] {
  const out: Record_[] = [];
  for (const ex of exercises) {
    const all = map.get(ex.id);
    const me = all?.find((s) => s.workoutId === w.id);
    if (!all || !me) continue;
    const prev = all.filter((s) => s.workoutId !== w.id && s.day <= me.day);
    if (prev.length < 3) continue;
    const was = Math.max(...prev.map((s) => s.best.est));
    if (against(me, prev, (xs) => Math.max(...xs)) > 1.001) { out.push({ exercise: ex, kind: 'strongest', best: me.best, before: was }); continue; }
    if (me.best.bw) {
      const uneven = mixed([me, ...prev]), at = (x: Session) => (uneven ? x.plain : x.best).est / x.best.bw!;
      const rel = prev.filter((s) => s.best.bw).map(at);
      if (rel.length >= 3) {
        const wasRel = Math.max(...rel);
        if (at(me) > wasRel * 1.005) out.push({ exercise: ex, kind: 'pound for pound', best: me.best, before: wasRel });
      }
    }
  }
  return out;
}
