import { trend, weighIns, trendOn, effectName } from './body';
import { addDays, daysBetween } from './dates';
import { NAMED, type Overview } from './insight';
import { adherence } from './schedule';
import { compare, isWork, matched, records, verdictOf, type Record_ } from './strength';
import type { Break, Data, Day, Exercise } from './types';
import { weekOf } from './volume';

export interface Recap {
  from: Day; to: Day; workouts: number; sets: number;
  bests: Record_[];
  /** more on the bar than ever, for fewer reps */ heavy: Exercise[];
  /** lifts level with, or over, the four weeks before */ held: Exercise[];
  /** 8% or more under them: less than that is an ordinary week */ under: { exercise: Exercise; ratio: number }[];
  /** in between */ soft: Exercise[];
  kg: number | null; protein: { g: number; days: number } | null;
  doses: { taken: number; planned: number; skipped: number } | null;
  effects: { name: string; days: number }[]; off: Break | null;
}
/** One full week from its first day, in facts. No score and no streak: a week off costs nothing here. */
export function recap(d: Data, o: Overview | null, from: Day, today: Day = addDays(from, 7)): Recap {
  const to = addDays(from, 6), within = (x: string) => x.slice(0, 10) >= from && x.slice(0, 10) <= to;
  const ws = d.workouts.filter((w) => !w.deleted && within(w.start)), map = o?.map;
  const bests: Record_[] = [];
  for (const w of [...ws].sort((a, b) => b.start.localeCompare(a.start))) if (map) for (const r of records(w, d.exercises, map)) if (!bests.some((x) => x.exercise.id === r.exercise.id)) bests.push(r);
  const heavy: Exercise[] = [], held: Exercise[] = [], soft: Exercise[] = [], under: Recap['under'] = [];
  for (const ex of map ? d.exercises : []) {
    const all = (map!.get(ex.id) ?? []).filter((s) => !s.easy), me = all.filter((s) => s.day >= from && s.day <= to), was = all.filter((s) => s.day < from && s.day >= addDays(from, -28));
    if (!me.length || was.length < 2 || bests.some((x) => x.exercise.id === ex.id)) continue;
    if (ex.kind === 'weight' && Math.max(...me.map((s) => s.heavy)) > Math.max(...all.filter((s) => s.day < from).map((s) => s.heavy)) + 0.01) { heavy.push(ex); continue; }
    const c = compare(was, me);
    if (!c) continue;
    if (verdictOf(c.ratio) !== 'below' || matched(c.base, c.now)) held.push(ex); else if (c.ratio > NAMED) soft.push(ex); else under.push({ exercise: ex, ratio: c.ratio });
  }
  // both ends of the week need a weigh-in close by, or the smoothed line is only guessing
  const pts = weighIns(d.body), line = trend(pts), near = (day: Day) => pts.some((p) => Math.abs(daysBetween(p.day, day)) <= 4), a = trendOn(line, addDays(from, -1)), b = trendOn(line, to);
  const body = d.body.filter((x) => !x.deleted && x.id >= from && x.id <= to), prot = body.filter((x) => x.proteinG !== undefined);
  const plan = { taken: 0, planned: 0, skipped: 0 };
  for (const p of d.protocols) if (!p.deleted && p.steps.length) { const x = adherence(p, d.doses, from, today, to); plan.taken += x.taken; plan.planned += x.planned; plan.skipped += x.skipped; }
  const eff = new Map<string, number>();
  for (const x of body) for (const [k, v] of Object.entries(x.effects ?? {})) if (v >= 2) eff.set(k, (eff.get(k) ?? 0) + 1);
  return {
    from, to, workouts: ws.length, sets: ws.flatMap((w) => w.entries.flatMap((e) => e.sets)).filter((s) => isWork(s) && !s.drop).length, bests, heavy, held, soft, under: under.sort((x, y) => x.ratio - y.ratio),
    kg: a !== null && b !== null && near(addDays(from, -1)) && near(to) ? b - a : null,
    protein: prot.length ? { g: prot.reduce((n, x) => n + x.proteinG!, 0) / prot.length, days: prot.length } : null,
    doses: plan.planned ? plan : null,
    effects: [...eff].map(([k, days]) => ({ name: effectName(k), days })).sort((x, y) => y.days - x.days).slice(0, 3),
    off: d.breaks.filter((b) => !b.deleted && !b.lifts?.length && b.from <= to && (b.to ?? to) >= from).sort((x, y) => x.from.localeCompare(y.from))[0] ?? null,
  };
}
/** What stands out in it, in a few words. */
export function headline(r: Recap): string {
  if (!r.workouts) return r.off ? 'Time off' : 'No workouts logged';
  const n = `${r.workouts} ${r.workouts === 1 ? 'workout' : 'workouts'}`;
  if (r.bests.length) return `${n}, ${r.bests.length} ${r.bests.length === 1 ? 'personal best' : 'personal bests'}`;
  if (r.heavy.length) return `${n}, ${r.heavy.length === 1 ? 'a new heaviest set' : `${r.heavy.length} new heaviest sets`}`;
  if (r.under.length) return `${n}, ${r.under.length === 1 ? 'one lift' : `${r.under.length} lifts`} lower than usual`;
  return r.held.length > 1 && !r.soft.length ? `${n}, level with the month before` : n;
}
/** The first full week there is to look back on, and the last. */
export function weeksOf(d: Data, today: Day): { first: Day; last: Day } | null {
  const first = [...d.workouts.filter((w) => !w.deleted).map((w) => w.start.slice(0, 10)), ...d.body.filter((b) => !b.deleted).map((b) => b.id)].sort()[0], week = (x: Day) => weekOf(x, d.settings.weekStart), last = addDays(week(today), -7);
  return first && week(first) <= last ? { first: week(first), last } : null;
}
