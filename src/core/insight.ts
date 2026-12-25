import { addDays, dayNum, daysBetween } from './dates';
import { trend, trendOn, weighIns } from './body';
import { sortedSteps } from './schedule';
import { indexSeries, median, sessionMap, strengthIndex, type SessionMap } from './strength';
import type { Data, Day, Protocol, Step } from './types';

export interface Overview {
  start: Day;
  asOf: Day;
  weeks: number;
  startKg: number | null;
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
  const doses = d.doses.filter((x) => !x.deleted && x.status === 'taken').map((x) => x.at.slice(0, 10)).sort();
  if (doses.length) return doses[0];
  const other = [...d.workouts.filter((w) => !w.deleted).map((w) => w.start.slice(0, 10)), ...d.body.filter((b) => !b.deleted && b.kg).map((b) => b.id)].sort();
  return other[0] ?? null;
}

export function overview(d: Data, asOf: Day): Overview | null {
  const start = startDay(d);
  if (!start) return null;
  const ex = d.exercises.filter((e) => !e.deleted);
  const map = sessionMap(ex, d.workouts, d.body);
  const strength = strengthIndex(ex, map, start, asOf);
  const tr = trend(weighIns(d.body));
  const startKg = trendOn(tr, start) ?? tr.find((p) => p.day >= start)?.kg ?? null;
  const last = tr.filter((p) => p.day <= asOf).at(-1);
  const nowKg = last && daysBetween(last.day, asOf) <= 21 ? last.kg : null;
  const weightRatio = startKg && nowKg ? nowKg / startKg : null;
  return {
    start, asOf, weeks: Math.floor(daysBetween(start, asOf) / 7), startKg, nowKg, weightRatio, strength, map,
    perKg: strength.ratio && weightRatio ? strength.ratio / weightRatio : null,
  };
}

/** Weekly points for the main chart, both lines as a share of the start. */
export function gapSeries(d: Data, o: Overview): { weight: { day: Day; v: number }[]; strength: { day: Day; v: number }[]; dots: { day: Day; v: number }[] } {
  const days: Day[] = [];
  const span = daysBetween(o.start, o.asOf);
  const stepD = span > 400 ? 14 : span > 120 ? 7 : 4;
  for (let n = 0; n < span; n += stepD) days.push(addDays(o.start, n));
  days.push(o.asOf);
  const pts = weighIns(d.body);
  const tr = trend(pts);
  const base = o.startKg;
  const strength = indexSeries(d.exercises.filter((e) => !e.deleted), o.map, o.start, days).map((p) => ({ day: p.day, v: p.ratio }));
  // everyone starts at 100%
  if (strength.length && strength[0].day !== o.start) strength.unshift({ day: o.start, v: 1 });
  const inRange = (x: Day) => x >= o.start && x <= o.asOf;
  return {
    strength,
    weight: base ? [{ day: o.start, v: 1 }, ...tr.filter((p) => p.day > o.start && p.day <= o.asOf).map((p) => ({ day: p.day, v: p.kg / base }))] : [],
    dots: base ? pts.filter((p) => inRange(p.day)).map((p) => ({ day: p.day, v: p.kg / base })) : [],
  };
}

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

export interface StepRow {
  step: Step; from: Day; to: Day; days: number; current: boolean;
  kg: number | null; pctPerWeek: number | null;
  /** strength at the end of the step / at its start */
  strength: number | null;
  sessions: number;
  effects: { id: string; days: number }[];
  protein: number | null;
}
/** One row per dose: what weight, strength and side effects did while on it. */
export function byDose(d: Data, p: Protocol, o: Overview): StepRow[] {
  const steps = sortedSteps(p).filter((s) => s.from <= o.asOf);
  // consecutive steps at the same amount are one dose
  const merged: { step: Step; from: Day; to: Day }[] = [];
  steps.forEach((s, i) => {
    const next = steps[i + 1];
    let to = next ? addDays(next.from, -1) : o.asOf;
    if (p.endDate && p.endDate < to) to = p.endDate;
    const prev = merged.at(-1);
    if (prev && prev.step.amount === s.amount) prev.to = to;
    else merged.push({ step: s, from: s.from, to });
  });
  const ex = d.exercises.filter((e) => !e.deleted);
  const tr = trend(weighIns(d.body));
  return merged.filter((m) => m.to >= m.from).map((m, i, all) => {
    const days = daysBetween(m.from, m.to) + 1;
    const a = trendOn(tr, m.from);
    const b = trendOn(tr, m.to);
    const kg = a !== null && b !== null && days >= 7 ? b - a : null;
    const sEnd = strengthIndex(ex, o.map, o.start, m.to).ratio;
    const sStart = m.from <= addDays(o.start, 13) ? 1 : strengthIndex(ex, o.map, o.start, m.from).ratio;
    const body = d.body.filter((x) => !x.deleted && x.id >= m.from && x.id <= m.to);
    const eff: Record<string, number> = {};
    for (const x of body) for (const [k, v] of Object.entries(x.effects ?? {})) if (v >= 2) eff[k] = (eff[k] ?? 0) + 1;
    const prot = body.filter((x) => x.proteinG !== undefined).map((x) => x.proteinG!);
    return {
      step: m.step, from: m.from, to: m.to, days, current: i === all.length - 1 && !p.endDate,
      kg, pctPerWeek: kg !== null && a ? ((kg / a) * 100 * 7) / days : null,
      strength: days >= 14 && sEnd && sStart ? sEnd / sStart : null,
      sessions: d.workouts.filter((w) => !w.deleted && w.start.slice(0, 10) >= m.from && w.start.slice(0, 10) <= m.to).length,
      effects: Object.entries(eff).map(([id, n]) => ({ id, days: n })).sort((x, y) => y.days - x.days).slice(0, 3),
      protein: prot.length >= 5 ? prot.reduce((x, y) => x + y, 0) / prot.length : null,
    };
  });
}

export interface ShotDay { day: number; sessions: number; score: number | null; feltDays: number; felt: number | null }
export interface ShotWeek {
  days: ShotDay[];
  ready: boolean;
  /** every lift always lands on the same day after a shot, so there is nothing to compare */
  fixed: boolean;
  best: ShotDay | null; worst: ShotDay | null; spread: number }
export const SHOT_MIN = 3;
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
  const scores: number[][] = Array.from({ length: 7 }, () => []);
  let blocked = 0;
  for (const w of d.workouts) {
    if (w.deleted || w.easy) continue;
    const day = w.start.slice(0, 10);
    const n = day <= asOf ? since(day) : null;
    if (n === null) continue;
    const rel: number[] = [];
    for (const all of map.values()) {
      const me = all.find((s) => s.workoutId === w.id);
      if (!me) continue;
      const near = all.filter((s) => s.workoutId !== w.id && !s.easy && Math.abs(dayNum(s.day) - dayNum(day)) <= 17);
      const other = near.filter((s) => { const x = since(s.day); return x !== null && x !== n; });
      if (near.length >= 2 && !other.length) blocked++;
      if (other.length >= 2) rel.push(me.best.est / median(other.map((s) => s.best.est))!);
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
  return { days, ready, fixed: !ready && blocked >= 6, best: ready ? known[0] : null, worst: ready ? known.at(-1)! : null, spread };
}

