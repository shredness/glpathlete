import { addDays, dayNum } from './dates';
import { trend, weighIns, type Point } from './body';
import { byTotal, isBig } from './exercises';
import { offOn } from './breaks';
import type { BodyDay, Break, Day, Exercise, Workout, WorkSet } from './types';

/**
 * How strength is judged. Written down in docs/method.md and in the app under "How this works".
 *
 * 1. Each working set becomes an estimated one-rep max. If reps left in the tank were logged they count
 *    as reps, so an easy set of 5 is not read as a weak one.
 * 2. "Where you started" is the best of a baseline window around your start day.
 * 3. "Now" is the best of the last 28 days. The best of ten sessions beats the best of three by luck, so both
 *    sides are read as the best of the same number.
 * 4. A set at least as heavy, for at least as many reps, as your baseline best settles it whatever the
 *    formula says: you have not lost it.
 * 5. The headline is the median across your lifts, so one bad lift or one great one cannot carry it.
 */
export const RECENT_DAYS = 28;
/** The same workout further back than this is not last time any more. */
const SAME_DAYS = 21;
/** The baseline window is as long as the recent one: the best of a longer window is higher by luck alone. */
export const BASE_BEFORE = 20;
export const BASE_AFTER = 7;
/** How far back to reach for a lift trained too seldom to have two sessions in that window. */
export const SELDOM_DAYS = 60;
/** Within this of your start is "holding": day-to-day strength moves by about this much on its own. */
export const HOLD = 0.03;
/** Estimates from long sets are guesses, so more reps than this count as this many: at least that strong. */
export const MAX_REPS = 15;

export function e1rm(kg: number, reps: number, rir = 0): number | null {
  if (!(kg > 0) || !(reps >= 1)) return null;
  const r = Math.min(MAX_REPS, reps + Math.max(0, rir));
  return r <= 1 ? kg : kg * (1 + r / 30);
}

/** A long set that took more minutes than this was done against the clock and says nothing about a one-rep max. */
export const BLOCK_MINS = 3;

/** How far a weigh-in may be from a workout and still say what the body weighed that day. */
export const WEIGH_DAYS = 21;
/** Bodyweight on a day, off the smoothed line, or null when no weigh-in is near enough. */
export function weightOn(day: Day, tr: Point[]): number | null {
  const n = dayNum(day);
  let lo = 0, hi = tr.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (tr[m].day <= day) lo = m + 1; else hi = m; }
  const a: Point | null = tr[lo - 1] ?? null, b: Point | null = tr[lo] ?? null;
  const da = a ? n - dayNum(a.day) : Infinity, db = b ? dayNum(b.day) - n : Infinity;
  if (Math.min(da, db) > WEIGH_DAYS) return null;
  if (a && b && da + db <= WEIGH_DAYS * 2) return a.kg + ((b.kg - a.kg) * da) / (da + db);
  return da <= db ? a!.kg : b!.kg;
}
/** What was actually moved: added weight plus the share of bodyweight, less any assistance. */
export function loadOf(set: WorkSet, ex: Exercise, bw: number | null): number | null {
  if (ex.kind === 'weight') return set.kg;
  if (ex.kind === 'time') return null;
  if (!bw) return null;
  const own = bw * (ex.share ?? 1);
  return ex.kind === 'assisted' ? own - set.kg : own + set.kg;
}

export interface Best { day: Day; kind: Exercise['kind']; kg: number; reps: number; rir?: number; load: number; est: number; bw: number | null }
export interface Session { day: Day; /** when it began, so two on one day keep their order */ at: string; workoutId: string; easy: boolean; /** in time off, which is why it counts as easy */ off?: boolean; /** in a deload, the same */ deload?: boolean; plan?: string; best: Best; /** the best set with reps in the tank ignored */ plain: Best; volume: number; /** the most weight in any working set, whatever its reps */ heavy: number }

const eff = (b: Best) => b.reps + (b.rir ?? 0);
const sameKg = (a: Best, b: Best) => Math.abs(a.kg - b.kg) < 0.01;
/** At least as many reps, with at least as much added or no more help. Never a loss, however light the body got. */
export const matched = (was: Best, now: Best) => eff(now) >= eff(was) && (was.kind === 'assisted' ? now.kg <= was.kg + 0.01 : now.kg >= was.kg - 0.01);
/** Which of two sets is the better one. On the same weight the reps say it, past the point where the estimate stops counting them. */
const beats = (a: Best, b: Best) => (sameKg(a, b) && eff(a) !== eff(b) ? eff(a) > eff(b) : Math.abs(a.est - b.est) > b.est * 1e-4 ? a.est > b.est : a.load > b.load + 0.01);
/** The same set lifted by a body of another weight. */
const atBody = (b: Best, bw: number): Best => { if (b.kind === 'weight' || !b.bw) return b; const own = b.kind === 'assisted' ? b.load + b.kg : b.load - b.kg, load = b.load + (own / b.bw) * (bw - b.bw); return { ...b, bw, est: (b.est * load) / b.load, load }; };
export const atBodies = (ss: Session[], bw: number | null) => (bw ? ss.map((s) => ({ ...s, best: atBody(s.best, bw), plain: atBody(s.plain, bw) })) : ss);

export const isWork = (s: WorkSet) => s.done && !s.warm && s.reps > 0;

/** One row per session of a lift, with its best set. Empty sets are left out. */
export function sessionsOf(ex: Exercise, workouts: Workout[], body: BodyDay[], tr = ex.kind === 'weight' ? [] : trend(weighIns(body)), breaks: Break[] = []): Session[] {
  const out: Session[] = [];
  if (byTotal(ex)) return out;
  for (const w of workouts) {
    if (w.deleted) continue;
    const day = w.start.slice(0, 10);
    let best: Best | null = null, plain: Best | null = null;
    let volume = 0, heavy = -Infinity;
    let bw: number | null | undefined;
    for (const e of w.entries) {
      if (e.exerciseId !== ex.id) continue;
      for (const s of e.sets) {
        if (!isWork(s)) continue;
        // eighty reps in ten minutes is work against the clock, whatever the lift
        if (e.mins && e.mins > BLOCK_MINS && s.reps > MAX_REPS) continue;
        if (bw === undefined) bw = weightOn(day, tr);
        const load = loadOf(s, ex, bw);
        if (load === null || (ex.kind === 'weight' && !(load > 0))) continue;
        volume += load * s.reps; heavy = Math.max(heavy, load);
        const est = e1rm(load, s.reps, s.rir);
        const a: Best | null = est === null ? null : { day, kind: ex.kind, kg: s.kg, reps: s.reps, rir: s.rir, load, est, bw };
        if (a && (!best || beats(a, best))) best = a;
        const flat = e1rm(load, s.reps);
        const b: Best | null = flat === null ? null : { day, kind: ex.kind, kg: s.kg, reps: s.reps, load, est: flat, bw };
        if (b && (!plain || beats(b, plain))) plain = b;
      }
    }
    if (best) out.push({ day, at: w.start, workoutId: w.id, easy: !!w.easy || !!offOn(breaks, day, ex.id), ...(offOn(breaks, day, ex.id) ? { off: true } : w.deload && w.easy ? { deload: true } : {}), best, plain: plain!, volume, heavy, plan: w.name });
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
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
/** The heaviest the body was over these sessions: what a lighter one is weighed at before a fall is called. */
export const heaviestBody = (ss: Session[]) => Math.max(0, ...ss.map((s) => s.best.bw ?? 0)) || null;
/** Past the reps the estimate counts, on the same weight, the reps themselves are the measure. Long sets wobble more, so under a tenth it says nothing. */
function longSets(was: Best, now: Best): number | null {
  if (!sameKg(was, now) || Math.max(eff(was), eff(now)) <= MAX_REPS) return null;
  // the body is part of the load on some lifts, and it may have changed under the same added weight
  const r = ((1 + eff(now) / 30) * now.load) / ((1 + eff(was) / 30) * was.load);
  return Math.abs(r - 1) >= REP_GAP_BAND ? r : null;
}
export function against(me: Session, others: Session[], pick: (xs: number[]) => number): number {
  const r = (m: Session, o: Session[]) => m.best.est / pick(o.map((s) => s.best.est));
  return mixed([me, ...others]) ? smaller(r(me, others), r(plainly([me])[0], plainly(others))) : r(me, others);
}

export interface Reading {
  /** against the last hard session: null when it is the first one */
  word: 'up' | 'held' | 'under' | 'apart' | null;
  ratio: number | null; prev: Session | null;
  /** more on the bar than ever before, whatever the formula makes of it */
  heaviest: boolean;
  /** how far this session is under where the lift started, when that is too much to be a day's wobble */
  under: number | null;
}
/** More weight for fewer reps is not called a fall until the estimate is down by more than this. */
export const STEP_UP = 0.92;
/** One session beside the one before it. On the same weight the reps settle it: the body's own weight, and the cap on long sets, cannot. */
function beside(prev: Session, me: Session, ratio: number): NonNullable<Reading['word']> {
  const [a, b] = evenly([prev, me]).map((s) => s.best);
  if (sameKg(a, b)) {
    if (eff(a) === eff(b)) return 'held';
    if (eff(b) > eff(a)) return 'up';
    return (1 + eff(b) / 30) / (1 + eff(a) / 30) >= 0.97 ? 'held' : 'under';
  }
  if (tooFar(a, b, ratio)) return 'apart';
  // going up in weight costs reps, and the formula reads that as a small fall that nobody had
  if (b.load > a.load * 1.001 && eff(b) < eff(a) && ratio < 0.97 && ratio >= STEP_UP) return 'apart';
  // a lighter body makes the same help or the same belt read lower than it was
  const steady = Math.max(ratio, a.bw && b.bw && b.bw < a.bw ? atBody(b, a.bw).est / a.est : 0);
  return ratio > 1.01 ? 'up' : steady >= 0.97 || matched(a, b) ? 'held' : 'under';
}
/** The one to set a session beside: the same workout last time, since a light Friday is not a fall from a heavy Monday. */
export function lastLike<T extends { day: Day; plan?: string }>(before: T[], plan: string | undefined, on: Day): T | null {
  return (plan ? before.findLast((s) => s.plan === plan && s.day >= addDays(on, -SAME_DAYS)) : undefined) ?? before.at(-1) ?? null;
}
/** A last session can hold week after week while the lift slides, so each one is read against last time and against the start. */
export function reading(me: Session, all: Session[], start: Day | null): Reading {
  const before = all.filter((s) => s.workoutId !== me.workoutId && s.at <= me.at), prev = lastLike(before.filter((s) => !s.easy && s.day >= addDays(me.day, -60)), me.plan, me.day);
  const ratio = prev && against(me, [prev], (xs) => xs[0]);
  const heaviest = before.length >= 3 && me.heavy > Math.max(...before.map((s) => s.heavy)) + 0.01 && me.best.kind === 'weight';
  const word = !prev || ratio === null ? null : beside(prev, me, ratio);
  let under: number | null = null;
  const base = start ? startOf(all.filter((s) => s.at <= me.at), start).sessions : [];
  if (base.length >= 2 && !base.some((s) => s.workoutId === me.workoutId)) {
    const was = top(base)!, bw = heaviestBody([me, ...base]), mid = (xs: number[]) => median(xs)!;
    const r = longSets(was, me.best) ?? Math.max(against(me, base, mid), against(atBodies([me], bw)[0], atBodies(base, bw), mid));
    if (r < 0.96 && !matched(was, me.best) && !tooFar(was, me.best, r)) under = 1 - r;
  }
  return { word: heaviest && word !== 'up' ? 'up' : word, ratio, prev, heaviest, under };
}

/** Sessions that define where a lift started. */
export function baseline(all: Session[], start: Day): Session[] { return startOf(all, start).sessions; }
export function startOf<T extends { day: Day; easy: boolean }>(all: T[], start: Day): { sessions: T[]; late: boolean } {
  const lo = addDays(start, -BASE_BEFORE), hi = addDays(start, BASE_AFTER), far = addDays(start, -SELDOM_DAYS);
  const hard = all.filter((s) => !s.easy);
  const near = hard.filter((s) => s.day >= lo && s.day <= hi);
  if (near.length >= 2) return { sessions: near, late: false };
  // trained before, but seldom enough that one or none fell in the window: the last few before you began still say
  // where it stood
  const before = hard.filter((s) => s.day >= far && s.day <= hi);
  if (before.length >= 2) return { sessions: before.slice(-3), late: false };
  // a lift picked up later starts from its own first two sessions. One first done within two weeks of the start is not
  // later: a split that comes round to it on day nine began with everything else
  const after = hard.filter((s) => s.day >= lo), two = after.slice(0, 2);
  return { sessions: two, late: !(two.length === 2 && two[0].day <= addDays(start, 14) && two[1].day <= addDays(start, 28)) };
}

/** What the best of k of these would be on average. Using every session makes it steadier than picking k. */
export function bestOf(xs: number[], k: number): number {
  const s = [...xs].sort((a, b) => a - b), n = s.length;
  if (k >= n) return s[n - 1];
  // chance that the i-th smallest is the best of k drawn at random
  let sum = 0, p = k / n;
  for (let i = n - 1; i >= k - 1; i--) { sum += s[i] * p; p *= (i - k + 1) / i || 0; }
  return sum;
}
/** Set schemes this far apart are read by a formula that is only good to about this much between them. */
export const REP_GAP = 4;
export const REP_GAP_BAND = 0.1;

/** Two best sets too far apart in reps for a small difference between them to mean anything. */
export const tooFar = (a: Best, b: Best, ratio: number) => { const eff = (x: Best) => Math.min(MAX_REPS, x.reps + (x.rir ?? 0)); return Math.abs(eff(a) - eff(b)) >= REP_GAP && Math.abs(ratio - 1) < REP_GAP_BAND; };
export const top = (ss: Session[], latest = false): Best | null => ss.reduce<Best | null>((m, s) => (!m || beats(s.best, m) || (latest && !beats(m, s.best)) ? s.best : m), null);

export type Verdict = 'up' | 'holding' | 'below' | 'unclear';
export interface LiftReport {
  exercise: Exercise;
  verdict: Verdict;
  /** set when this lift was first logged after the start window, so it is measured from here instead */
  since: Day | null;
  /** there are sessions before that day, easy ones or in time off, so it was not new then */
  earlier?: boolean;
  /** now / start, 1 = the same */
  ratio: number | null;
  base: Best | null;
  now: Best | null;
  /** the same comparison per kg of bodyweight */
  perKg: number | null;
  recentSessions: number;
  totalSessions: number;
  /** reads lower only because the body does: 'same' reps or more, or 'near' once both are weighed at the heavier body */
  light: 'same' | 'near' | null;
  why: string;
}

export function compare(base: Session[], recent: Session[]): { ratio: number; base: Best; now: Best; proof: boolean } | null {
  const now = top(recent, true), baseBest = top(base);
  if (!now || !baseBest) return null;
  const k = Math.min(base.length, recent.length);
  let ratio = longSets(baseBest, now) ?? bestOf(recent.map((s) => s.best.est), k) / bestOf(base.map((s) => s.best.est), k);
  // Matching the old best set outright settles it. Compared as lifted, so rir cannot argue with it.
  const proof = recent.some((s) => s.best.load >= baseBest.load * 0.999 && s.best.reps + (s.best.rir ?? 0) >= baseBest.reps + (baseBest.rir ?? 0));
  if (proof) ratio = Math.max(1, ratio);
  // and the other way round: nobody is stronger on sets that are all lighter or shorter than the best one they started with
  if (!proof && recent.every((s) => s.best.load <= baseBest.load && eff(s.best) <= eff(baseBest))) ratio = Math.min(1, ratio);
  return { ratio, base: baseBest, now, proof };
}

/** A bodyweight lift reads lower only because the body does. */
export const lighterBody = (l: LiftReport) => l.verdict === 'below' && l.light !== null;

/** Judged on the whole percent that is shown, so two lifts that both say 3% never get different words. */
export const verdictOf = (ratio: number): Verdict => { const n = Math.round((ratio - 1) * 100); return n > HOLD * 100 ? 'up' : n < -HOLD * 100 ? 'below' : 'holding'; };

/** The day of the n-th hard session from the end. */
function lastHard(all: Session[], n: number, asOf = '9999'): Day | null {
  for (let i = all.length - 1; i >= 0; i--) if (!all[i].easy && all[i].day <= asOf && --n === 0) return all[i].day;
  return null;
}

export function reportLift(ex: Exercise, all: Session[], start: Day, asOf: Day): LiftReport {
  const seen = all.filter((s) => s.day <= asOf);
  const r: LiftReport = { exercise: ex, verdict: 'unclear', since: null, ratio: null, base: null, now: null, perKg: null, recentSessions: 0, totalSessions: seen.length, light: null, why: '' };
  const { sessions: base, late } = startOf(seen, start);
  if (late && base.length) { r.since = base[0].day; if (seen.some((s) => s.easy && s.day < r.since!)) r.earlier = true; }
  r.base = top(base);
  if (!r.base || base.length < 2) { r.why = 'Needs two sessions to set a starting point.'; return r; }
  const baseIds = new Set(base.map((s) => s.workoutId));
  // the four weeks end with the last hard session: older, lighter ones dropping out while nobody trains is not progress
  const lastDay = lastHard(seen, 1), cut = addDays(lastDay && lastDay > addDays(asOf, -RECENT_DAYS) ? lastDay : asOf, -RECENT_DAYS);
  const recentAll = seen.filter((s) => s.day > cut && !baseIds.has(s.workoutId));
  const recent = recentAll.filter((s) => !s.easy);
  r.recentSessions = recent.length;
  if (!recent.length) {
    r.why = recentAll.length ? recentAll.some((s) => s.off) ? `Nothing outside your time off in the last ${RECENT_DAYS} days.` : `Only easy sessions in the last ${RECENT_DAYS} days.` : seen.length > base.length ? `Not trained in the last ${RECENT_DAYS} days.` : 'Nothing to compare with your start yet.';
    return r;
  }
  let c = compare(base, recent)!;
  if (mixed([...base, ...recent])) {
    const p = compare(plainly(base), plainly(recent))!;
    if (smaller(c.ratio, p.ratio) === p.ratio) c = p;
  }
  r.base = c.base;
  r.ratio = c.ratio;
  r.now = c.now;
  if (r.base.bw && c.now.bw) r.perKg = c.ratio / (c.now.bw / r.base.bw);
  const v = verdictOf(c.ratio);
  if (recent.length < 2) { r.why = `Needs a second session in the last ${RECENT_DAYS} days.`; return r; }
  if (v !== 'holding' && tooFar(c.now, c.base, c.ratio) && !(v === 'up' && c.proof)) {
    r.why = `Your sets went from ${c.base.reps} reps to ${c.now.reps}, too far apart to compare this closely.`;
    return r;
  }
  r.verdict = v;
  if (v === 'below' && ex.kind !== 'weight') {
    const as = [...recent].reverse().find((s) => matched(c.base, s.best)), bw = heaviestBody([...base, ...recent]);
    // the starting set done again settles it, even in a month that also has a harder set
    if (as) { r.light = 'same'; r.now = as.best; }
    else if (verdictOf(compare(atBodies(base, bw), atBodies(recent, bw))!.ratio) !== 'below') r.light = 'near';
  }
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
  // a drop has to be there at the weight the body was as well as the weight it is: help and belts magnify a lighter body
  const bw = Math.max(...prior.map((s) => s.best.bw ?? 0)) || null, mid = (xs: number[]) => median(xs)!;
  const left = Math.max(...last.map((s) => against(s, prior, mid)), ...atBodies(last, bw).map((s) => against(s, atBodies(prior, bw), mid)));
  const a = top(last)!, b = top(prior)!;
  if (tooFar(a, b, left)) return null;
  // one notch lighter for the same reps is the smallest change a stack or a dumbbell rack can make
  if (a.kind === 'weight' && b.kg - a.kg <= 2.51 && a.reps >= b.reps) return null;
  return left < 0.95 ? { sessions: 2, drop: 1 - left } : null;
}

/** Three hard sessions running, each under the one before, and the last well under the first: too steady to be wobble. */
export function sliding(all: Session[], asOf: Day): { sessions: Session[]; drop: number } | null {
  const hard = evenly(all.filter((s) => !s.easy && s.day <= asOf)), plan = hard.at(-1)?.plan;
  // a heavy day and a light day in one week hide it from each other
  return slide(hard, asOf) ?? (hard.some((s) => s.plan !== plan) ? slide(hard.filter((s) => s.plan === plan), asOf) : null);
}
function slide(hard: Session[], asOf: Day): { sessions: Session[]; drop: number } | null {
  const last = hard.slice(-4);
  if (last.length < 4 || last.at(-1)!.day < addDays(asOf, -10) || last[0].day < addDays(asOf, -42)) return null;
  const e = atBodies(last, heaviestBody(last)).map((s) => s.best), drop = 1 - e[3].est / e[0].est;
  if (e.some((b, i) => i > 0 && (b.est >= e[i - 1].est * 0.995 || b.load > e[i - 1].load + 0.01)) || drop < 0.05 || tooFar(e[0], e[3], 1 - drop)) return null;
  if (e.some((b, i) => i > 0 && matched(e[i - 1], b))) return null;
  return { sessions: last, drop };
}

/**
 * A step down that then stays there: the last three or more hard sessions all 8% or more under the weeks before.
 * The best of 28 days still holds the old number, and a level line after the step never counts as sliding.
 */
export function dropped(all: Session[], asOf: Day): { sessions: Session[]; before: Best; drop: number } | null {
  const hard = evenly(all.filter((s) => !s.easy && s.day <= asOf)), plan = hard.at(-1)?.plan;
  return stepDown(hard, asOf) ?? (hard.some((s) => s.plan !== plan) ? stepDown(hard.filter((s) => s.plan === plan), asOf) : null);
}
function stepDown(hard: Session[], asOf: Day): { sessions: Session[]; before: Best; drop: number } | null {
  if (!hard.length || hard.at(-1)!.day < addDays(asOf, -14)) return null;
  const mid = (xs: number[]) => median(xs)!;
  for (let n = Math.min(9, hard.length - 3); n >= 3; n--) {
    const low = hard.slice(-n), prior = hard.slice(0, -n).filter((s) => s.day >= addDays(low[0].day, -35));
    if (prior.length < 3) continue;
    const bw = heaviestBody([...prior, ...low]), was = atBodies(prior, bw), a = top(low)!, b = top(prior)!;
    const left = Math.max(...low.map((s) => against(s, prior, mid)), ...atBodies(low, bw).map((s) => against(s, was, mid)));
    if (left <= 0.92 && !tooFar(a, b, left) && !low.some((s) => matched(b, s.best))) return { sessions: low, before: b, drop: 1 - left };
  }
  return null;
}

export const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export interface StrengthIndex { asOf: Day; ratio: number | null; lifts: LiftReport[]; counted: number; /** lifts in the headline that are under their start, furthest first */ down: LiftReport[]; /** enough of them are down that the middle result alone would hide it */ split: boolean; /** coming back after weeks off: this many of the lifts from the start have been done twice, out of this many */ back: { n: number; of: number } | null; /** set when no lift goes back to the start, so all of it is measured from here */ since: Day | null; /** and sessions before that did not count */ earlier?: boolean }

export type SessionMap = Map<string, Session[]>;
export function sessionMap(exercises: Exercise[], workouts: Workout[], body: BodyDay[], breaks: Break[] = []): SessionMap {
  // each lift only looks through the workouts it was in: over years of them that is most of the work saved
  const by = new Map<string, Workout[]>();
  for (const w of workouts) if (!w.deleted) for (const e of w.entries) { const l = by.get(e.exerciseId); if (!l) by.set(e.exerciseId, [w]); else if (l.at(-1) !== w) l.push(w); }
  const m: SessionMap = new Map();
  const tr = trend(weighIns(body));
  for (const ex of exercises) {
    const mine = by.get(ex.id);
    if (!mine) continue;
    const s = sessionsOf(ex, mine, body, tr, breaks);
    if (s.length) m.set(ex.id, s);
  }
  return m;
}

/** The day training began again after four weeks or more without a hard session, if that was lately. */
function resumed(map: SessionMap, asOf: Day, since: Day): Day | null {
  const days = [...new Set([...map.values()].flatMap((ss) => ss.filter((s) => !s.easy && s.day <= asOf).map((s) => s.day)))].sort();
  for (let i = days.length - 1; i > 0 && days[i] > since; i--) if (days[i - 1] <= addDays(days[i], -RECENT_DAYS)) return days[i];
  return null;
}
export function strengthIndex(exercises: Exercise[], map: SessionMap, start: Day, asOf: Day): StrengthIndex {
  const lifts: LiftReport[] = [];
  for (const ex of exercises) {
    const s = map.get(ex.id);
    if (s) lifts.push(reportLift(ex, s, start, asOf));
  }
  const known = lifts.filter((l) => l.ratio !== null && l.verdict !== 'unclear');
  // a lift picked up later has only its own start: it cannot say what happened before it
  const old = known.filter((l) => !l.since);
  const use = old.length ? old : known;
  // after weeks off, two lifts out of six are not a headline: wait for half of the ones that were being trained
  const since = addDays(asOf, -91), live = lifts.filter((l) => !l.since && l.base && (lastHard(map.get(l.exercise.id)!, 2, asOf) ?? '') > since).length;
  const again = resumed(map, asOf, since), ready = again ? lifts.filter((l) => !l.since && l.base && (lastHard(map.get(l.exercise.id)!, 2, asOf) ?? '') >= again).length : 0;
  const back = again && ready < live / 2 ? { n: ready, of: live } : null;
  const ratios = use.map((l) => l.ratio!);
  lifts.sort((a, b) => b.totalSessions - a.totalSessions || a.exercise.name.localeCompare(b.exercise.name));
  const down = use.filter((l) => l.verdict === 'below' && !lighterBody(l)).sort((a, b) => a.ratio! - b.ratio!);
  const ratio = median(ratios);
  if (back) return { asOf, ratio: null, lifts, counted: 0, down: [], split: false, back, since: null };
  return { asOf, ratio, down, back, split: ratio !== null && verdictOf(ratio) !== 'below' && down.length >= 2 && (down.length >= 3 || down.length >= ratios.length / 4) || ratio !== null && verdictOf(ratio) !== 'below' && down.some((l) => isBig(l.exercise) && l.ratio! <= 0.92), lifts, counted: ratios.length, since: old.length || !known.length ? null : known.map((l) => l.since!).sort()[0], ...(!old.length && known.some((l) => l.earlier) ? { earlier: true } : {}) };
}

/**
 * The weeks before the start, on the same scale: each lift's best of the four weeks up to that day against its own start.
 * It says where someone was coming from. Only lifts that go back to the start are in it, and at least half of those have to
 * have been done.
 */
export function beforeStart(map: SessionMap, start: Day, asOf: Day, days: Day[]): { day: Day; ratio: number }[] {
  const lifts = [...map.values()].flatMap((all) => { const seen = all.filter((s) => s.day <= asOf), { sessions, late } = startOf(seen, start); return !late && sessions.length >= 2 ? [{ hard: seen.filter((s) => !s.easy), base: sessions }] : []; });
  return days.flatMap((day) => {
    const xs = lifts.flatMap(({ hard, base }) => {
      const then = hard.filter((s) => s.day > addDays(day, -RECENT_DAYS) && s.day <= day);
      if (then.length < 2) return [];
      const c = compare(base, then)!, p = mixed([...base, ...then]) ? compare(plainly(base), plainly(then))!.ratio : c.ratio;
      return [smaller(c.ratio, p)];
    });
    return xs.length && xs.length >= lifts.length / 2 ? [{ day, ratio: median(xs)! }] : [];
  });
}

/** The index at each of the given days, for a chart. */
export function indexSeries(exercises: Exercise[], map: SessionMap, start: Day, days: Day[]): { day: Day; ratio: number; since: Day | null }[] {
  const out: { day: Day; ratio: number; since: Day | null }[] = [];
  for (const day of days) {
    const r = strengthIndex(exercises, map, start, day);
    if (r.ratio !== null) out.push({ day, ratio: r.ratio, since: r.since });
  }
  return out;
}

export interface Record_ { exercise: Exercise; kind: 'strongest' | 'most for reps' | 'pound for pound'; best: Best; before: number }
/** Personal bests set in one workout, against everything before it. Needs three earlier sessions, so a new lift is not all records. */
export function records(w: Workout, exercises: Exercise[], map: SessionMap): Record_[] {
  const out: Record_[] = [];
  for (const ex of exercises) {
    const all = map.get(ex.id);
    const me = all?.find((s) => s.workoutId === w.id);
    if (!all || !me || me.easy) continue;
    const prev = all.filter((s) => s.workoutId !== w.id && s.at <= me.at);
    if (prev.length < 3) continue;
    const was = Math.max(...prev.map((s) => s.best.est));
    if (against(me, prev, (xs) => Math.max(...xs)) > 1.001) { out.push({ exercise: ex, kind: 'strongest', best: me.best, before: was }); continue; }
    // more on the bar than any earlier set of at least as many reps: true whatever was written down about reps left
    const flat = Math.max(...prev.map((s) => s.plain.est));
    if (me.plain.est > flat * 1.001 && prev.every((s) => s.plain.load < me.plain.load)) { out.push({ exercise: ex, kind: 'most for reps', best: me.plain, before: flat }); continue; }
    // past fifteen reps the estimate stops counting, and more reps than ever at that weight are still more than ever
    if (me.plain.reps > MAX_REPS && prev.some((s) => sameKg(s.plain, me.plain)) && prev.every((s) => !matched(me.plain, s.plain))) { out.push({ exercise: ex, kind: 'most for reps', best: me.plain, before: me.plain.est / 1.01 }); continue; }
    if (me.best.bw && !matched(me.plain, prev.at(-1)!.plain)) {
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
