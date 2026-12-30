import { CLEAR, nearby } from './breaks';
import { addDays, daysBetween } from './dates';
import { trend, trendOn, weighIns } from './body';
import { compound } from './compounds';
import { gapDays, sortedSteps, pausesOf } from './schedule';
import { against, atBodies, BASE_BEFORE, baseline, beforeStart, bestOf, evenly, heaviestBody, HOLD, indexSeries, lighterBody, matched, median, RECENT_DAYS, sessionMap, smaller, strengthIndex, tooFar, top, weightOn, type Best, type Session, type SessionMap } from './strength';
import { convert } from './units';
import type { BodyDay, Break, Data, Day, Exercise, Protocol, Step } from './types';

export interface Overview {
  start: Day;
  asOf: Day;
  weeks: number;
  startKg: number | null;
  /** set when nobody stood on a scale near the start, so weight is measured from here */
  weighedFrom: Day | null;
  nowKg: number | null;
  /** now / start */
  weightRatio: number | null;
  strength: ReturnType<typeof strengthIndex>;
  map: SessionMap;
  /** strength ratio / weight ratio */
  perKg: number | null;
}

/** The day everything is compared with: the one you set, else your first dose, else your first record. */
export function startDay(d: Data): Day | null {
  if (d.settings.startDay) return d.settings.startDay;
  // the weekly weight-loss drug is what this is measured against, not whichever peptide came first
  const main = new Set(d.protocols.filter((p) => !p.deleted && p.steps.length && (compound(p.compoundId)?.incretin || weekly(p))).map((p) => p.id));
  const taken = d.doses.filter((x) => !x.deleted && x.status === 'taken');
  const doses = (taken.some((x) => main.has(x.protocolId)) ? taken.filter((x) => main.has(x.protocolId)) : taken).map((x) => x.at.slice(0, 10)).sort();
  if (doses.length) return doses[0];
  const other = [...d.workouts.filter((w) => !w.deleted).map((w) => w.start.slice(0, 10)), ...d.body.filter((b) => !b.deleted && b.kg).map((b) => b.id)].sort();
  return other[0] ?? null;
}

/** Logging a dose does not change a single lift, so the sessions are only worked out again when something in them did. */
let held: { w: unknown; e: unknown; b: unknown; off: unknown; map: SessionMap } | null = null;
const sessions = (d: Data, ex: Exercise[]) => { if (!held || held.w !== d.workouts || held.e !== d.exercises || held.b !== d.body || held.off !== d.breaks) held = { w: d.workouts, e: d.exercises, b: d.body, off: d.breaks, map: sessionMap(ex, d.workouts, d.body, d.breaks) }; return held.map; };
const lines = new WeakMap<SessionMap, { at: string; all: ReturnType<typeof indexSeries> }>();
export function overview(d: Data, asOf: Day): Overview | null {
  const start = startDay(d);
  if (!start) return null;
  const ex = d.exercises.filter((e) => !e.deleted);
  const map = sessions(d, ex);
  const strength = strengthIndex(ex, map, start, asOf);
  const tr = trend(weighIns(d.body));
  const near = trendOn(tr, start), first = near === null ? tr.find((p) => p.day >= start) : undefined, startKg = near ?? first?.kg ?? null, weighedFrom = first?.day ?? null;
  const last = tr.filter((p) => p.day <= asOf).at(-1);
  const nowKg = last && daysBetween(last.day, asOf) <= 21 ? last.kg : null;
  const weightRatio = startKg && nowKg ? nowKg / startKg : null;
  return {
    start, asOf, weeks: Math.floor(daysBetween(start, asOf) / 7), startKg, weighedFrom, nowKg, weightRatio, strength, map,
    // both halves have to cover the same stretch of time
    perKg: strength.ratio && weightRatio && !strength.since && !weighedFrom ? strength.ratio / weightRatio : null,
  };
}

/**
 * After weeks off, the last 28 days are empty and every lift would read as unknown. What they stood at when training
 * stopped is still true of that day, so it is worked out for that day and shown with its date.
 */
export function lastTrained(d: Data, o: Overview | null): Overview | null {
  if (!o || o.strength.lifts.some((l) => l.recentSessions > 0)) return null;
  const last = [...o.map.values()].flatMap((ss) => ss.filter((s) => !s.easy && s.day <= o.asOf).map((s) => s.day)).sort().at(-1);
  if (!last || last <= o.start || daysBetween(last, o.asOf) < RECENT_DAYS) return null;
  const strength = strengthIndex(d.exercises.filter((e) => !e.deleted), o.map, o.start, last);
  return strength.ratio === null ? null : { ...o, asOf: last, strength };
}

/** Weekly points for the main chart, both lines as a share of the start. */
const kept = <T,>(run: (d: Data, o: Overview) => T) => { const m = new WeakMap<Overview, T>(); return (d: Data, o: Overview): T => { if (!m.has(o)) m.set(o, run(d, o)); return m.get(o)!; }; };
/** Worked out once for each overview, since several screens ask for it. */
export const gapSeries = kept(gapPoints);
function gapPoints(d: Data, o: Overview): { weight: { day: Day; v: number }[]; strength: { day: Day; v: number }[]; dots: { day: Day; v: number }[] } {
  const days: Day[] = [];
  const span = daysBetween(o.start, o.asOf);
  const stepD = span > 400 ? Math.max(14, Math.ceil(span / 160)) : span > 120 ? 7 : 4;
  for (let n = 0; n < span; n += stepD) days.push(addDays(o.start, n));
  days.push(o.asOf);
  const pts = weighIns(d.body);
  const tr = trend(pts);
  const base = o.startKg;
  // once the first lifts are gone, later ones cannot carry their line on: the scale would start again
  const at = `${o.start} ${o.asOf}`, had = lines.get(o.map);
  const all = had?.at === at ? had.all : indexSeries(d.exercises.filter((e) => !e.deleted), o.map, o.start, days);
  lines.set(o.map, { at, all });
  const strength = all.filter((p) => (o.strength.since ? p.since !== null : p.since === null)).map((p) => ({ day: p.day, v: p.ratio }));
  // everyone starts at 100%
  const from = o.strength.since ?? o.start;
  if (strength.length && strength[0].day > from) strength.unshift({ day: from, v: 1 });
  const inRange = (x: Day) => x >= o.start && x <= o.asOf;
  return {
    strength,
    // one weigh-in is a number and not a line: nothing says the weight has stayed there since
    weight: base && pts.filter((p) => p.day <= o.asOf).length > 1 ? [{ day: o.weighedFrom ?? o.start, v: 1 }, ...tr.filter((p) => p.day > (o.weighedFrom ?? o.start) && p.day <= o.asOf).map((p) => ({ day: p.day, v: p.kg / base }))] : [],
    dots: base ? pts.filter((p) => inRange(p.day)).map((p) => ({ day: p.day, v: p.kg / base })) : [],
  };
}

/** How far back the chart reaches before the start, for someone who was logging already. */
export const PRIOR_WEEKS = 12;
export interface Prior { from: Day; strength: { day: Day; v: number }[]; weight: { day: Day; v: number }[] }
/** The months before the first dose, which are what the ones after it are really held against. */
export const prior = kept((d: Data, o: Overview): Prior | null => {
  if (o.strength.since) return null;
  const days = Array.from({ length: PRIOR_WEEKS - 1 }, (_, i) => addDays(o.start, -7 * (PRIOR_WEEKS - i)));
  const strength = beforeStart(o.map, o.start, o.asOf, days).map((p) => ({ day: p.day, v: p.ratio }));
  if (strength.length < 3) return null;
  const from = strength[0].day, near = !o.startKg || o.weighedFrom ? [] : trend(weighIns(d.body)).filter((p) => p.day >= from && p.day < o.start);
  return { from, strength: [...strength, { day: o.start, v: 1 }], weight: near.length > 1 ? [...near.map((p) => ({ day: p.day, v: p.kg / o.startKg! })), { day: o.start, v: 1 }] : [] };
});

/** The protocol doses are compared by: the one chosen, else the running one with the most dose changes. */
export function mainProtocol(d: Data): Protocol | null {
  const live = d.protocols.filter((p) => !p.deleted && p.steps.length);
  const chosen = live.find((p) => p.id === d.settings.mainProtocolId);
  if (chosen) return chosen;
  const n = (p: Protocol) => (p.endDate ? 0 : 1000) + p.steps.length * 10 + (weekly(p) ? 5 : 0);
  return live.sort((a, b) => n(b) - n(a))[0] ?? null;
}
const weekly = (p: Protocol) => {
  const s = sortedSteps(p).at(-1)!.schedule;
  return s.every === 'days' ? s.n >= 4 && s.n <= 14 : s.every === 'weekdays' && s.days.length === 1;
};

/**
 * The doses as they were really started. A planned rise that was skipped has not happened yet, so it begins on the day
 * the new amount was first taken. Someone who logs no doses is taken at their plan's word.
 */
export function stepsTaken(d: Data, p: Protocol, asOf: Day): { step: Step; from: Day }[] {
  const steps = sortedSteps(p).filter((s) => s.from <= asOf);
  const mine = d.doses.filter((x) => !x.deleted && x.protocolId === p.id && x.status === 'taken').map((x) => ({ day: x.at.slice(0, 10), amount: convert(x.amount, x.unit, p.unit) })).sort((a, b) => a.day.localeCompare(b.day));
  if (!mine.length) return steps.map((step) => ({ step, from: step.from }));
  return steps.flatMap((step, i) => {
    const end = steps[i + 1]?.from ?? '9999';
    const was = steps[i - 1]?.amount, half = Math.ceil(gapDays(step.schedule) / 2);
    // nearer the new amount than the old one: 4.8 is the 5 mg step, and so is 2.5 twice within the week
    const near = (n: number) => (was === undefined || was === step.amount ? Math.abs(n - step.amount) <= step.amount * 0.1 : Math.abs(n - step.amount) < Math.abs(n - was) && n >= step.amount * 0.75 && n <= step.amount * 1.5);
    const first = mine.find((x, k) => x.day >= addDays(step.from, -1) && x.day < end && x.amount !== null && (near(x.amount) || (half > 1 && near(mine.slice(k).filter((y) => y.day <= addDays(x.day, half)).reduce((s, y) => s + (y.amount ?? 0), 0)))));
    // restarted after a stop: it begins on its day, or the weeks off would read as weeks on the dose
    if (!first && pausesOf(p).some((x) => addDays(x.to, 1) === step.from)) return [{ step, from: step.from }];
    if (first) return [{ step, from: i && first.day > step.from ? first.day : step.from }];
    // nothing at all logged in it says nothing; other amounts, or a dose still to come, say it has not begun
    const some = mine.some((x) => x.day >= step.from && x.day < end);
    return i === 0 || (!some && i < steps.length - 1) ? [{ step, from: step.from }] : [];
  });
}

export interface StepRow {
  step: Step; from: Day; to: Day; days: number; current: boolean;
  kg: number | null; pctPerWeek: number | null;
  /** the last weigh-in, when the dose went on for longer than that */
  kgTo: Day | null;
  /** no lift was done twice in the two weeks before it, so there is nothing to hold it against but its own beginning */
  alone: boolean;
  /** a new dose is judged on its first two weeks until it is four weeks old */
  first: boolean;
  /** last two weeks of the step / the two weeks before it, over lifts done twice in both */
  strength: number | null;
  lifts: LiftChange[];
  sessions: number;
  effects: { id: string; days: number }[];
  protein: number | null;
  pulse: number | null;
  /** hours a night */
  sleep: number | null;
  hrv: number | null;
  /** the time since it was stopped, against the last two weeks on it */
  off?: boolean;
  /** lifts that went under their range for good while on it, and how many days in that was */
  left: { exercise: Exercise; day: Day; into: number }[];
  /** time off in the weeks being compared, or just before them */
  near: Break[];
  /** lifts done in its last two weeks, whether or not there was enough before it to compare them with */
  done: number;
}
/** One row per dose: what weight, strength and side effects did while on it. */
export function byDose(d: Data, p: Protocol, o: Overview): StepRow[] {
  let m = rowsOf.get(o);
  if (!m) rowsOf.set(o, m = new Map());
  const had = m.get(p);
  if (had) return had;
  const out = doseRows(d, p, o);
  m.set(p, out);
  return out;
}
/** Asked for by several screens and cards, and the slowest thing here after years of logging. */
const rowsOf = new WeakMap<Overview, Map<Protocol, StepRow[]>>();
/** Weeks without it, from a stop and a restart. Shorter ones are a missed dose, not a stretch of their own. */
const breaks = (p: Protocol) => pausesOf(p).filter((x) => daysBetween(x.from, x.to) >= 13);
/** Another incretin drug that took over after this one was stopped: from then on the time is not "off" anything. */
export function successor(d: Data, p: Protocol): { p: Protocol; from: Day } | null {
  if (!p.endDate || !compound(p.compoundId)?.incretin) return null;
  return d.protocols.filter((x) => x.id !== p.id && !x.deleted && x.steps.length && compound(x.compoundId)?.incretin).map((x) => ({ p: x, from: stepsTaken(d, x, '9998-12-31')[0]?.from ?? sortedSteps(x)[0].from })).filter((x) => x.from > addDays(p.steps[0].from, 1) && (!x.p.endDate || x.p.endDate > p.endDate!)).sort((a, b) => a.from.localeCompare(b.from))[0] ?? null;
}
function doseRows(d: Data, p: Protocol, o: Overview): StepRow[] {
  const steps = stepsTaken(d, p, o.asOf);
  // consecutive steps at the same amount are one dose
  const merged: { step: Step; from: Day; to: Day; off?: boolean }[] = [];
  steps.forEach(({ step: s, from }, i) => {
    const next = steps[i + 1];
    let to = next ? addDays(next.from, -1) : o.asOf;
    if (p.endDate && p.endDate < to) to = p.endDate;
    // weeks off in the middle belong to no dose, and what follows is a new stretch even at the same amount
    const gap = breaks(p).find((x) => x.to < from && (!i || x.from > steps[i - 1].from) && (!next || x.from < next.from)), before = merged.at(-1);
    if (gap && before && !before.off) { before.to = addDays(gap.from, -1); merged.push({ step: before.step, from: gap.from, to: addDays(from, -1), off: true }); }
    const prev = merged.at(-1);
    if (prev && !prev.off && prev.step.amount === s.amount) prev.to = to;
    else merged.push({ step: s, from, to });
  });
  // what happens after stopping is a question people ask, and none of the doses answers it
  const out: { step: Step; from: Day; to: Day; off?: boolean }[] = merged.filter((m) => m.to >= m.from);
  const after = successor(d, p), offTo = after && after.from <= o.asOf ? addDays(after.from, -1) : o.asOf;
  if (p.endDate && p.endDate < offTo && out.length) out.push({ step: out.at(-1)!.step, from: addDays(p.endDate, 1), to: offTo, off: true });
  const real = weighIns(d.body);
  const turns = o.strength.lifts.flatMap((l) => { const x = l.verdict === 'below' ? turned(d, o, l.exercise.id) : null; return x ? [{ exercise: l.exercise, day: x.since }] : []; });
  return out.map((m, i, all) => {
    const days = daysBetween(m.from, m.to) + 1;
    // only what the scale said while on it: a line carried over from the dose before would share out the loss between them
    const on = real.filter((x) => x.day >= addDays(m.from, -3) && x.day <= addDays(m.to, 3)), fit = trend(on), span = on.length > 1 ? daysBetween(on[0].day, on.at(-1)!.day) : 0;
    const kg = days >= 7 && span >= 6 ? fit.at(-1)!.kg - fit[0].kg : null;
    const kgTo = kg !== null && daysBetween(on.at(-1)!.day, m.to) > 10 ? on.at(-1)!.day : null;
    const body = d.body.filter((x) => !x.deleted && x.id >= m.from && x.id <= m.to);
    const eff: Record<string, number> = {};
    for (const x of body) for (const [k, v] of Object.entries(x.effects ?? {})) if (v >= 2) eff[k] = (eff[k] ?? 0) + 1;
    const alone = ![...o.map.values()].some((all) => all.filter((s) => !s.easy && s.day >= addDays(m.from, -14) && s.day < m.from).length >= 2);
    const current = i === all.length - 1 && !p.endDate, first = current && i > 0 && days > 14 && days <= 28, upTo = first ? addDays(m.from, 13) : m.to;
    const compared = alone && i === 0 && days >= 28 ? around(d, o.map, addDays(m.from, 14), m.to) : around(d, o.map, m.from, upTo);
    const prot = body.filter((x) => x.proteinG !== undefined).map((x) => x.proteinG!), mean = (k: 'pulse' | 'sleepH' | 'hrv') => average(body, k);
    const near = nearby(d.breaks, addDays(m.from, -14), m.to).filter((b) => b.from <= m.from || (b.to ?? m.to) >= addDays(upTo, -13 - CLEAR));
    // with time off in or just before the weeks compared, no figure and no name: it could be either
    const lifts = near.length ? [] : compared;
    return {
      step: m.step, from: m.from, to: m.to, days, current, first, ...(m.off ? { off: true } : {}),
      kg, kgTo, alone, pctPerWeek: kg !== null ? ((kg / fit[0].kg) * 100 * 7) / span : null,
      strength: days >= 14 && lifts.length >= 2 ? median(lifts.map((x) => x.ratio)) : null, lifts,
      left: near.length ? [] : turns.filter((x) => x.day >= m.from && x.day <= m.to).map((x) => ({ ...x, into: daysBetween(m.from, x.day) })),
      near,
      done: [...o.map.values()].filter((ss) => ss.some((s) => !s.easy && s.day >= m.from && s.day > addDays(upTo, -14) && s.day <= upTo)).length,
      sessions: d.workouts.filter((w) => !w.deleted && w.start.slice(0, 10) >= m.from && w.start.slice(0, 10) <= m.to).length,
      effects: Object.entries(eff).map(([id, n]) => ({ id, days: n })).sort((x, y) => y.days - x.days).slice(0, 3),
      protein: prot.length >= 5 ? prot.reduce((x, y) => x + y, 0) / prot.length : null,
      pulse: mean('pulse'), sleep: mean('sleepH'), hrv: mean('hrv'),
    };
  });
}

/** Five days or more, or it is not said. */
const average = (body: BodyDay[], k: 'pulse' | 'sleepH' | 'hrv'): number | null => { const xs = body.flatMap((x) => (x[k] ? [x[k]!] : [])); return xs.length >= 5 ? xs.reduce((a, b) => a + b, 0) / xs.length : null; };

export interface LiftChange { exercise: Exercise; ratio: number; /** how it was already moving in the month before the step; null when there is too little to say */ before: number | null }
/** Two sessions against two carry about 4% of noise, so at 5% a lift that did nothing was named one time in three. */
export const NAMED = 0.92;
/** Lifts far enough down over a step to be named. Single lifts swing more than the middle of them all, so the bar is higher. */
export const fell = (xs: LiftChange[]) => xs.filter((x) => x.ratio <= NAMED).sort((a, b) => a.ratio - b.ratio);

/** Two stretches of one lift, read as the best of the same number of sessions. Null under two on either side. */
function change(a: Session[], b: Session[]): number | null {
  if (a.length < 2 || b.length < 2) return null;
  const k = Math.min(a.length, b.length);
  const r = (f: 'best' | 'plain') => bestOf(b.map((s) => s[f].est), k) / bestOf(a.map((s) => s[f].est), k);
  const some = [...a, ...b].filter((s) => s.best.rir !== undefined).length;
  const out = some > 0 && some < a.length + b.length ? smaller(r('best'), r('plain')) : r('best');
  const x = top(a)!, y = top(b)!;
  if (tooFar(x, y, out)) return null;
  // as many reps with a lighter body is not a loss, here or anywhere else
  return matched(x, y) ? Math.max(1, out) : out;
}
/** The two weeks before a step against its own last two weeks, lift by lift, so a change lands on the dose it happened on. */
function around(d: Data, map: SessionMap, from: Day, to: Day): LiftChange[] {
  const out: LiftChange[] = [];
  for (const [id, all] of map) {
    const hard = all.filter((s) => !s.easy), ex = d.exercises.find((e) => e.id === id)!;
    const cut = (x: Day, y: Day) => hard.filter((s) => s.day >= x && s.day <= y);
    const prior = cut(addDays(from, -14), addDays(from, -1)), late = addDays(to, -13);
    const ratio = change(prior, cut(late > from ? late : from, to));
    if (ratio !== null) out.push({ exercise: ex, ratio, before: change(cut(addDays(from, -28), addDays(from, -15)), prior) });
  }
  return out;
}

export interface DoseCheck { amount: number; day: number; /** two full weeks are in, so both sides are the same length */ full: boolean; lifts: LiftChange[]; trained: number; /** done twice before the change and not yet since */ once: number; down: LiftChange[]; ends: Day; near: Break[] }
/** While a dose is new: which lifts have been done twice on it, and how they compare with the two weeks before. */
export function doseCheck(d: Data, p: Protocol, o: Overview): DoseCheck | null {
  const rows = byDose(d, p, o), now = rows.at(-1);
  if (!now?.current || rows.length < 2 || now.days > 28 || now.step.amount === rows.at(-2)!.step.amount) return null;
  const lifts = now.lifts;
  const twice = (all: Session[], a: Day, b: Day) => all.filter((s) => !s.easy && s.day >= a && s.day <= b).length >= 2, ends = addDays(now.from, 13);
  const before = [...o.map.values()].filter((all) => twice(all, addDays(now.from, -14), addDays(now.from, -1))), trained = before.length, once = before.filter((all) => !twice(all, now.from, ends)).length;
  if (!trained) return null;
  return { amount: now.step.amount, day: now.days, full: now.days >= 14, lifts, trained, once, down: fell(lifts), ends, near: now.near };
}

export interface Turn { last: Day | null; since: Day; sessions: number; dose: { amount: number; from: Day; up: boolean } | null; before: Stretch; after: Stretch }
export interface Stretch { days: number; pctPerWeek: number | null; protein: number | null; /** hours a night */ sleep: number | null; perWeek: number; rough: number }
/**
 * When a lift left its holding range for good: the run of hard sessions under it that has not ended, and what the log
 * says about the four weeks either side. It gives the timing and the company it kept, not the reason.
 */
export function turned(d: Data, o: Overview, id: string): Turn | null {
  const l = o.strength.lifts.find((x) => x.exercise.id === id), all = evenly(o.map.get(id) ?? []);
  if (!l || l.verdict !== 'below' || lighterBody(l)) return null;
  const first = baseline(all, o.start), base = top(first), ids = new Set(first.map((s) => s.workoutId));
  if (!base) return null;
  const hard = all.filter((s) => !s.easy && s.day <= o.asOf && (ids.has(s.workoutId) || s.day > first.at(-1)!.day));
  let i = hard.length;
  // the same rules as the verdict: a day too far off in reps says nothing, and as many reps at a lighter body is no drop
  // held against the middle of the first sessions: against their best, an ordinary low day already reads as the drop
  const bw = heaviestBody(first), mid = median(first.map((s) => s.best.est))!, heavier = atBodies(first, bw), midH = median(heavier.map((s) => s.best.est))!;
  const share = (s: Session) => Math.max(s.best.est / mid, bw && (s.best.bw ?? bw) < bw ? atBodies([s], bw)[0].best.est / midH : 0);
  const fell = (s: Session) => share(s) < 1 - HOLD && !tooFar(base, s.best, s.best.est / mid) && !matched(base, s.best);
  while (i > 0 && !ids.has(hard[i - 1].workoutId) && fell(hard[i - 1])) i--;
  const run = hard.slice(i);
  if (run.length < 2) return null;
  const since = run[0].day, last = hard[i - 1]?.day ?? null, tr = trend(weighIns(d.body));
  const look = (a: Day, b: Day): Stretch => {
    const days = daysBetween(a, b) + 1, x = trendOn(tr, a), y = trendOn(tr, b), body = d.body.filter((z) => !z.deleted && z.id >= a && z.id <= b), prot = body.filter((z) => z.proteinG !== undefined);
    return { days, pctPerWeek: x && y && days >= 14 ? ((y / x - 1) * 700) / days : null, protein: prot.length >= 5 ? prot.reduce((s, z) => s + z.proteinG!, 0) / prot.length : null, sleep: average(body, 'sleepH'), perWeek: (hard.filter((s) => s.day >= a && s.day <= b).length * 7) / days, rough: body.filter((z) => Object.values(z.effects ?? {}).some((v) => v >= 2)).length };
  };
  const end = addDays(since, 27) < o.asOf ? addDays(since, 27) : o.asOf, p = mainProtocol(d), st = p ? stepsTaken(d, p, since) : [], s = st.at(-1), was = st.at(-2);
  const dose = s && was && was.step.amount !== s.step.amount && s.from >= addDays(since, -14) ? { amount: s.step.amount, from: s.from, up: s.step.amount > was.step.amount } : null;
  return { last, since, sessions: run.length, dose, before: look(addDays(since, -28), addDays(since, -1)), after: look(since, end) };
}

export interface ThenNow { exercise: Exercise; then: Best; now: Best; thenKg: number; nowKg: number; gain: number }
/**
 * Pairs of sets on one lift where the later one is at least as heavy for at least as many reps, lifted by a lighter
 * body, with a real weigh-in within a week of each. Both sets happened.
 */
export function thenAndNow(d: Data, o: Overview): ThenNow[] {
  const real = weighIns(d.body), tr = trend(real), out: ThenNow[] = [], near = (day: Day) => real.some((x) => Math.abs(daysBetween(x.day, day)) <= 7);
  for (const l of o.strength.lifts) {
    // a lift judged under its start, with the reps left in the tank counted, is not also one that was kept
    if (l.since || !l.base || (l.verdict === 'below' && !lighterBody(l))) continue;
    const all = o.map.get(l.exercise.id) ?? [];
    const then = baseline(all, o.start).map((s) => s.plain).reduce((m, s) => (s.est > m.est ? s : m));
    const thenKg = weightOn(then.day, tr);
    if (!thenKg || !near(then.day)) continue;
    const helped = l.exercise.kind === 'assisted';
    const hits = all.filter((s) => s.day > addDays(o.asOf, -RECENT_DAYS) && s.day > then.day && !s.easy && near(s.day)).map((s) => s.plain).filter((s) => (helped ? s.kg <= then.kg + 0.01 : s.kg >= then.kg - 0.01) && s.reps >= then.reps);
    const now = hits.sort((a, b) => (Math.abs(a.est - b.est) > 1e-6 ? b.est - a.est : b.reps - a.reps || b.day.localeCompare(a.day)))[0];
    const nowKg = now && weightOn(now.day, tr);
    if (!nowKg || nowKg > thenKg * 0.98) continue;
    out.push({ exercise: l.exercise, then, now, thenKg, nowKg, gain: now.est / nowKg / (then.est / thenKg) });
  }
  return out.sort((a, b) => b.gain - a.gain);
}

/** Before there are enough sessions for a line: the clearest step up so far, set against set. */
export function firstWin(o: Overview): { exercise: Exercise; then: Best; now: Best } | null {
  let hit: { exercise: Exercise; then: Best; now: Best } | null = null, best = 1;
  for (const l of o.strength.lifts) {
    const all = (o.map.get(l.exercise.id) ?? []).filter((s) => !s.easy && s.day >= addDays(o.start, -BASE_BEFORE));
    if (all.length < 2 || l.exercise.kind !== 'weight') continue;
    const then = all[0].plain, now = all.at(-1)!.plain;
    if (now.load >= then.load && now.reps >= then.reps && now.est / then.est > best) { best = now.est / then.est; hit = { exercise: l.exercise, then, now }; }
  }
  return hit;
}

export interface ShotDay { day: number; sessions: number; score: number | null; feltDays: number; felt: number | null }
export interface ShotWeek {
  days: ShotDay[];
  ready: boolean;
  /** every lift always lands on the same day after a shot, so there is nothing to compare */
  fixed: boolean;
  best: ShotDay | null; worst: ShotDay | null; spread: number;
  /** the gap is bigger than the days' own scatter would make by chance */
  clear: boolean }
export const SHOT_MIN = 6;
/**
 * How sessions go by days since the shot. Each lift is scored against the same lift on OTHER days after a
 * shot, within two and a half weeks either side. So getting stronger over months favours no day, and a
 * fixed split (squats always two days after) gives no score at all, because it cannot.
 */
export function shotWeek(d: Data, p: Protocol, map: SessionMap, asOf: Day): ShotWeek | null {
  if (!weekly(p)) return null;
  const shots = d.doses.filter((x) => !x.deleted && x.protocolId === p.id && x.status === 'taken').map((x) => x.at.slice(0, 10)).sort();
  if (shots.length < 3) return null;
  const since = (day: Day): number | null => {
    let hit: Day | null = null;
    for (const s of shots) { if (s <= day) hit = s; else break; }
    if (!hit) return null;
    const n = daysBetween(hit, day);
    return n <= 6 ? n : null;
  };
  const memo = new Map<Day, number | null>(), from = (x: Day) => { if (!memo.has(x)) memo.set(x, since(x)); return memo.get(x)!; };
  const at = [...map.values()].map((all) => ({ all, id: new Map(all.map((s, i) => [s.workoutId, i])) }));
  const scores: number[][] = Array.from({ length: 7 }, () => []);
  let blocked = 0, seen = 0;
  for (const w of d.workouts) {
    if (w.deleted || w.easy) continue;
    const day = w.start.slice(0, 10);
    const n = day <= asOf ? from(day) : null;
    if (n === null) continue;
    const lo = addDays(day, -17), hi = addDays(day, 17);
    const rel: number[] = [];
    for (const { all, id } of at) {
      const i = id.get(w.id);
      if (i === undefined) continue;
      const me = all[i]; let a = i, b = i;
      while (a > 0 && all[a - 1].day >= lo) a--;
      while (b < all.length - 1 && all[b + 1].day <= hi) b++;
      const near = all.slice(a, b + 1).filter((s) => s.workoutId !== w.id && !s.easy);
      const other = near.filter((s) => { const x = from(s.day); return x !== null && x !== n; });
      if (near.length >= 2) { seen++; if (other.length < 2) blocked++; }
      if (other.length >= 2) rel.push(against(me, other, (xs) => median(xs)!));
    }
    const m = median(rel);
    if (m !== null) scores[n].push(m);
  }
  const felt: number[][] = Array.from({ length: 7 }, () => []);
  for (const b of d.body) {
    if (b.deleted || !b.effects) continue;
    const n = since(b.id);
    if (n !== null) felt[n].push(Object.values(b.effects).reduce((s, v) => s + v, 0));
  }
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const days = scores.map((s, i) => ({ day: i, sessions: s.length, score: s.length >= SHOT_MIN ? avg(s) : null, feltDays: felt[i].length, felt: felt[i].length >= SHOT_MIN ? avg(felt[i]) : null }));
  const known = days.filter((x) => x.score !== null).sort((a, b) => b.score! - a.score!);
  const ready = known.length >= 2;
  const spread = ready ? known[0].score! - known.at(-1)!.score! : 0;
  const se = (i: number) => { const xs = scores[i], m = avg(xs)!; return xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1) / xs.length; };
  // picking the two ends out of several days inflates the gap, hence well over the usual two
  const clear = ready && spread >= 0.02 && spread > 4 * Math.sqrt(se(known[0].day) + se(known.at(-1)!.day));
  return { days, ready, clear, fixed: !ready && blocked >= 6 && blocked >= seen * 0.8, best: ready ? known[0] : null, worst: ready ? known.at(-1)! : null, spread };
}

