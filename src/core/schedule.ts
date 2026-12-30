import { addDays, hereAt, daysBetween, hoursBetween, weekday, WEEKDAYS, fmtTime, now } from './dates';
import type { Day, Dose, Protocol, Schedule, Stamp, Step } from './types';

export interface Slot { key: string; day: Day; time: string; step: Step; protocolId: string }

export const sortedSteps = (p: Protocol): Step[] => [...p.steps].sort((a, b) => a.from.localeCompare(b.from));
export function stepOn(p: Protocol, day: Day): Step | null {
  if (p.endDate && day > p.endDate) return null;
  let hit: Step | null = null;
  for (const s of sortedSteps(p)) if (s.from <= day) hit = s;
  return hit;
}
/** The step to show or fill in from: the one in force, else the first before it starts, else the one it stopped on. */
export function stepNear(p: Protocol, day: Day): Step {
  const s = sortedSteps(p);
  return stepOn(p, day) ?? (p.endDate && day > p.endDate ? stepOn({ ...p, endDate: null }, p.endDate) : null) ?? s[0];
}
export const isRunning = (p: Protocol, day: Day) => !p.deleted && (!p.endDate || p.endDate >= day);

/** Shorter time off than this, such as weekends, is part of a running plan. */
const OFF_DAYS = 7;
type Pause = { from: Day; to: Day };
/**
 * The stretches it is stopped for. A step that begins inside one is due from its own day: whoever plans a dose for a day in a break means
 * to be back that day. When that step runs in cycles of its own, the break goes on after its first days on, since it was planned up to
 * the step that ends it. The one from the plan's first day on is left whole: an import puts it there for the time before anything was logged.
 */
export function pausesOf(p: Protocol): Pause[] {
  const steps = sortedSteps(p), out: Pause[] = [];
  for (const x of p.pauses ?? []) {
    let rest: Pause | null = x;
    while (rest) {
      const { from, to }: Pause = rest, i: number = x.from > (steps[0]?.from ?? '') ? steps.findIndex((s) => s.from > from && s.from <= to) : -1, s: Step | undefined = steps[i], c = s?.schedule.cycle;
      out.push(s ? { from, to: addDays(s.from, -1) } : rest);
      // the days on come first only when the cycle is counted from this step
      const again: Day | null = s && c && c.on > 0 && c.off >= OFF_DAYS && cycleStart(steps, i) === s.from ? addDays(s.from, c.on) : null;
      rest = again && again <= to && !steps.some((y) => y.from > s.from && y.from <= again) ? { from: again, to } : null;
    }
  }
  return out;
}
/** Days on and off are counted from where this cycle began, so a dose change in the middle does not restart it. */
function cycleStart(steps: Step[], i: number): Day {
  const c = steps[i].schedule.cycle;
  while (c && !steps[i].schedule.cycle!.from && i > 0 && !steps[i].newCycle && steps[i - 1].schedule.cycle?.on === c.on && steps[i - 1].schedule.cycle?.off === c.off) i--;
  return steps[i].schedule.cycle?.from ?? steps[i].from;
}
const mod = (a: number, b: number) => ((a % b) + b) % b;
function onDay(s: Step, day: Day, cycleFrom: Day): boolean {
  const n = daysBetween(s.schedule.from ?? s.from, day);
  const c = s.schedule.cycle;
  if (c && c.on > 0 && c.off > 0 && mod(daysBetween(cycleFrom, day), c.on + c.off) >= c.on) return false;
  if (s.schedule.every === 'days') return n >= 0 && n % Math.max(1, Math.round(s.schedule.n)) === 0;
  if (s.schedule.every === 'weekdays') return s.schedule.days.includes(weekday(day));
  return false;
}

/** Planned doses from one day to another, both included. */
export function slots(p: Protocol, from: Day, to: Day): Slot[] {
  const out: Slot[] = [];
  const steps = sortedSteps(p);
  if (!steps.length) return out;
  let day = from > steps[0].from ? from : steps[0].from;
  const end = p.endDate && p.endDate < to ? p.endDate : to;
  const pauses = pausesOf(p);
  let i = 0;
  while (day <= end) {
    while (i + 1 < steps.length && steps[i + 1].from <= day) i++;
    const s = steps[i];
    if (!pauses.some((x) => day >= x.from && day <= x.to) && onDay(s, day, cycleStart(steps, i))) {
      const times = s.schedule.times.length ? [...s.schedule.times].sort() : ['08:00'];
      times.forEach((time) => out.push({ key: `${day}#${time}`, day, time, step: s, protocolId: p.id }));
    }
    day = addDays(day, 1);
  }
  return out;
}

export function nextSlot(p: Protocol, after: Day, answered: Set<string>): Slot | null {
  // 400 days covers any cycle worth planning
  let from = after;
  for (let k = 0; k < 8; k++) {
    const hit = slots(p, from, addDays(from, 49)).find((s) => !answered.has(s.key));
    if (hit) return hit;
    from = addDays(from, 50);
  }
  return null;
}

export interface Standing { p: Protocol; state: 'running' | 'upcoming' | 'stopped'; /** the next planned dose nobody has answered */ next: Slot | null; /** it was taken before, so it resumes and does not start */ again: boolean }
/** Where a plan stands today: running, still to begin or in its weeks off, or over. */
export function standing(p: Protocol, doses: Dose[], day: Day): Standing {
  const steps = sortedSteps(p);
  if (!isRunning(p, day) || !steps.length) return { p, state: 'stopped', next: null, again: false };
  const next = nextSlot(p, day, new Set(answered(p, doses, day, addDays(day, 60)).keys()));
  const again = steps[0].from <= day;
  if (!again) return { p, state: 'upcoming', next, again };
  const i = steps.findLastIndex((s) => s.from <= day), c = steps[i].schedule.cycle;
  const off = !!c && c.on > 0 && c.off >= OFF_DAYS && steps[i].schedule.every !== 'asNeeded' && mod(daysBetween(cycleStart(steps, i), day), c.on + c.off) >= c.on;
  const paused = pausesOf(p).some((x) => day >= x.from && day <= x.to && daysBetween(x.from, x.to) + 1 >= OFF_DAYS);
  return { p, state: !off && !paused ? 'running' : next ? 'upcoming' : 'stopped', next, again };
}
/**
 * The last day on of the cycle this day is in, dose changes and a planned stop included. `plan` says it is the plan that ends
 * and not a cycle. Null for a plan that goes on, and in days off. Weekends off are no cycle here, as everywhere.
 */
export function cycleEnd(p: Protocol, day: Day): { day: Day; plan: boolean } | null {
  const steps = sortedSteps(p), long = (s: Step) => !!s.schedule.cycle && s.schedule.cycle.on > 0 && s.schedule.cycle.off >= OFF_DAYS && s.schedule.every !== 'asNeeded';
  let i = steps.findLastIndex((s) => s.from <= day);
  if (i < 0 || (p.endDate && p.endDate < day)) return null;
  const off = (d: Day) => long(steps[i]) && mod(daysBetween(cycleStart(steps, i), d), steps[i].schedule.cycle!.on + steps[i].schedule.cycle!.off) >= steps[i].schedule.cycle!.on;
  if (off(day)) return null;
  if (!steps.slice(i).some(long)) return p.endDate ? { day: p.endDate, plan: true } : null;
  let cycled = long(steps[i]);
  for (let d = day, n = 0; n < 1100; n++) {
    if (d === p.endDate) return { day: d, plan: !cycled };
    const next = addDays(d, 1);
    while (i + 1 < steps.length && steps[i + 1].from <= next) i++;
    if (off(next)) return { day: d, plan: false };
    cycled = long(steps[i]);
    d = next;
  }
  return null;
}
/** Running first by the next dose, then what is to come by its day, then what is over, the latest first. */
export function inOrder(ps: Protocol[], doses: Dose[], day: Day): Standing[] {
  const rank = { running: 0, upcoming: 1, stopped: 2 }, at = (x: Standing) => (x.next ? `${x.next.day}T${x.next.time}` : '9');
  return ps.filter((p) => !p.deleted).map((p) => standing(p, doses, day)).sort((a, b) => rank[a.state] - rank[b.state] || (a.state === 'stopped' ? (b.p.endDate ?? '').localeCompare(a.p.endDate ?? '') : at(a).localeCompare(at(b))) || a.p.name.localeCompare(b.p.name));
}

/** Days between doses on this step, on average. */
export function gapDays(s: Schedule): number {
  if (s.every === 'days') return Math.max(1, s.n);
  if (s.every === 'weekdays') return s.days.length ? 7 / s.days.length : 7;
  return 1;
}
/** Hours between two planned doses, on average. */
export const gapHours = (s: Schedule): number => (gapDays(s) * 24) / Math.max(1, s.times.length);
/** How many hours late a dose can be and still be shown as waiting: halfway to the next, and never over four days. */
export const graceHours = (s: Schedule): number => (gapDays(s) >= 5 ? 96 : gapHours(s) / 2);
/** The closest two planned doses ever come, in hours. Monday and Tuesday is a day, whatever the average says. */
export function minGapHours(s: Schedule): number {
  const times = (s.times.length ? [...s.times].sort() : ['08:00']).map((t) => Number(t.slice(0, 2)) + Number(t.slice(3)) / 60);
  let day = s.every === 'days' ? Math.max(1, s.n) : 7;
  if (s.every === 'weekdays' && s.days.length > 1) { const ds = [...s.days].sort((a, b) => a - b); day = Math.min(...ds.map((x, i) => (i ? x - ds[i - 1] : x + 7 - ds.at(-1)!))); }
  return Math.min(day * 24 + times[0] - times.at(-1)!, ...times.slice(1).map((t, i) => t - times[i]));
}
/** Label advice about a late dose is written for one shot a week, so it is only shown for that. */
export const isWeekly = (s: Schedule) => s.every !== 'asNeeded' && Math.abs(gapHours(s) - 168) < 1;
const slotAt = (s: Slot): Stamp => `${s.day}T${s.time}`;

/** Whether a dose taken at one time could be meant for a planned one, as hours of distance. Null when it could not. */
function reach(s: Slot, at: Stamp): number | null {
  const h = hoursBetween(slotAt(s), at); // positive is late
  const sch = s.step.schedule;
  if (h >= 0 ? h <= Math.max(graceHours(sch), s.day === at.slice(0, 10) ? 24 : 0) : -h < Math.min(gapHours(sch) / 2, 84) || s.day === at.slice(0, 10)) return h >= 0 ? h : -h * 1.5;
  return null;
}

/**
 * Which planned doses have been answered. A dose names its slot when logged from the plan. One logged by
 * hand, or whose plan was edited since, is matched to the nearest open slot it could reasonably mean.
 */
export function answered(p: Protocol, doses: Dose[], from: Day, to: Day): Map<string, Dose> {
  const list = slots(p, addDays(from, -7), addDays(to, 7));
  const byKey = new Map(list.map((s) => [s.key, s]));
  const often = p.steps.some((s) => s.schedule.times.length > 1);
  const out = new Map<string, Dose>();
  // nothing further off than this can reach a slot in the list: grace is four days at most
  const lo = addDays(from, -14), hi = addDays(to, 14);
  const mine = doses.filter((d) => d.protocolId === p.id && !d.deleted && (d.slot ? byKey.has(d.slot) || (d.at.slice(0, 10) >= lo && d.at.slice(0, 10) <= hi) : d.at.slice(0, 10) >= lo && d.at.slice(0, 10) <= hi)).sort((a, b) => a.at.localeCompare(b.at));
  const loose: Dose[] = [];
  for (const d of mine) {
    const was = d.slot ? out.get(d.slot) : undefined;
    // skipped in the morning and taken after all: the dose taken is the answer
    if (was && was.status !== d.status) { if (d.status === 'taken') out.set(d.slot!, d); }
    else if (d.slot && byKey.has(d.slot) && !was) out.set(d.slot, d);
    // two copies of one dose, as after bringing back a deleted one, still answer only the one they were logged for
    else if (!(was && was.status === d.status && d.slot!.slice(0, 10) === d.at.slice(0, 10))) loose.push(d);
  }
  for (const d of loose) {
    let best: Slot | null = null;
    let bestD = Infinity;
    for (const s of list) {
      if (out.has(s.key)) continue;
      const h = reach(s, d.at);
      if (h === null || h >= bestD) continue;
      // it answered one of several times that has since been moved: a morning dose is not this evening's
      if (often && d.slot && d.slot.slice(0, 10) === s.day && Math.abs(hoursBetween(d.slot.replace('#', 'T'), slotAt(s))) > 6) continue;
      best = s; bestD = h;
    }
    if (best) out.set(best.key, d);
  }
  return out;
}

/** The planned dose that one taken at this time answers: the nearest one still open, and a late one before an early one. */
export function matchSlot(p: Protocol, doses: Dose[], at: Stamp): string | undefined {
  const day = at.slice(0, 10);
  const done = answered(p, doses, addDays(day, -14), addDays(day, 14));
  let best: string | undefined;
  let bestD = Infinity;
  for (const s of slots(p, addDays(day, -14), addDays(day, 14))) {
    if (done.has(s.key) && !(done.get(s.key)!.status === 'skipped' && s.day === day)) continue;
    const h = reach(s, at);
    if (h !== null && h < bestD) { best = s.key; bestD = h; }
  }
  return best;
}

/** The planned dose someone means when they log one from the peptide itself, not from a row on Today. */
export function meant(p: Protocol, doses: Dose[], day: Day, at: Stamp = now()): Slot | undefined {
  const open = dueOn([p], doses, day, at.slice(11, 16)).filter((x) => !x.dose).map((x) => x.slot);
  // a weekly dose that is late has the label's advice to show, so the oldest one waiting comes first
  if (open[0] && gapDays(open[0].step.schedule) >= 5) return open[0];
  const key = matchSlot(p, doses, at);
  return open.find((s) => s.key === key);
}

export interface Due { protocol: Protocol; slot: Slot; lateDays: number; dose?: Dose; /** a weekly dose too late to be waiting, still unexplained */ missed?: boolean }

/** Today's doses, answered or not, then any earlier ones still waiting. */
export function dueOn(protocols: Protocol[], doses: Dose[], day: Day, clock = '12:00'): Due[] {
  const out: Due[] = [];
  const at = `${day}T${clock}`;
  for (const p of protocols) {
    if (p.deleted) continue;
    const from = addDays(day, -8);
    const done = answered(p, doses, from, day);
    const list = slots(p, from, day);
    list.forEach((slot, i) => {
      const late = daysBetween(slot.day, day);
      const dose = done.get(slot.key);
      if (late === 0) return void out.push({ protocol: p, slot, lateDays: 0, dose });
      if (dose || (p.endDate && p.endDate < day)) return; // stopped: nothing is waiting any more
      const weekly = gapDays(slot.step.schedule) >= 5;
      const waiting = hoursBetween(slotAt(slot), at) <= graceHours(slot.step.schedule);
      if (!waiting && !weekly) return;
      // a newer dose of the same thing closes the question, and so does the next planned one or a new step
      if (doses.some((d) => !d.deleted && d.protocolId === p.id && d.at > slotAt(slot) && d.status === 'taken')) return;
      if (list.slice(i + 1).some((n) => n.step.id !== slot.step.id || weekly)) return;
      out.push({ protocol: p, slot, lateDays: late, ...(waiting ? {} : { missed: true }) });
    });
  }
  return out.sort((a, b) => b.lateDays - a.lateDays || a.slot.time.localeCompare(b.slot.time) || a.protocol.name.localeCompare(b.protocol.name));
}

/** Planned doses with nothing against them, newest first, once they are too late to still be waiting. */
export function unanswered(p: Protocol, doses: Dose[], from: Day, today: Day, clock = '12:00'): Slot[] {
  const done = answered(p, doses, from, today);
  return slots(p, from, today).filter((s) => !done.has(s.key) && hoursBetween(slotAt(s), `${today}T${clock}`) > graceHours(s.step.schedule)).reverse();
}
/** Someone who adds a peptide they have taken for weeks is not asked about all of it: only days after the first dose logged, or yesterday. */
export function askFrom(p: Protocol, doses: Dose[], from: Day, today: Day): Day {
  const first = doses.filter((x) => !x.deleted && x.protocolId === p.id).map((x) => x.at.slice(0, 10)).sort()[0], y = addDays(today, -1);
  const at = first && first < y ? first : y;
  return at > from ? at : from;
}
/** The daily doses of the past days that Today asks about, except those its own list still shows. */
export const forgotten = (ps: Protocol[], doses: Dose[], from: Day, today: Day, clock: string): { p: Protocol; s: Slot }[] => {
  const shown = new Set(dueOn(ps, doses, today, clock).map((x) => x.protocol.id + x.slot.key));
  return ps.flatMap((p) => unanswered(p, doses, askFrom(p, doses, from, today), today, clock).filter((s) => s.day < today && !shown.has(p.id + s.key)).map((s) => ({ p, s })));
};
export interface Adherence { planned: number; taken: number; skipped: number; missed: number; missedRun: number; /** of those taken, how many were filled in at setup */ filled: number; }
/** Today's dose counts once it is answered, so an evening dose is not "missed" at noon. */
/** The note on doses written in one go when a plan was added, so nothing passes them off as logged day by day. */
export const FILLED = 'Filled in at setup';
export function adherence(p: Protocol, doses: Dose[], from: Day, today: Day, to: Day = today): Adherence {
  const done = answered(p, doses, from, today);
  const list = slots(p, from, to).filter((s) => s.day < today || done.has(s.key));
  const a = { planned: list.length, taken: 0, skipped: 0, missed: 0, missedRun: 0, filled: 0 };
  for (const s of list) {
    const d = done.get(s.key);
    if (!d) {
      if (hoursBetween(slotAt(s), `${today}T12:00`) <= graceHours(s.step.schedule)) { a.planned--; continue; }
      a.missed++; a.missedRun++;
    } else {
      if (d.status === 'taken') { a.taken++; a.missedRun = 0; if (d.note === FILLED) a.filled++; } else a.skipped++;
    }
  }
  return a;
}

/**
 * The pauses once a step's start day is corrected. The pause that ran up to the old day runs up to the new one, and one that the new
 * day falls inside ends before it. Left as they were, they would hide the doses of the day the step was moved to.
 */
export function movePauses(pauses: Protocol['pauses'], was: Day, now: Day): Protocol['pauses'] {
  if (was === now) return pauses;
  return pauses?.map((x) => (addDays(x.to, 1) === was || (x.from <= now && now <= x.to && x.to < was) ? { from: x.from, to: addDays(now, -1) } : x)).filter((x) => x.from <= x.to);
}
/** Days on and off that an import counts from the step's own first day move along with that day. */
export const moveCycle = (s: Schedule, was: Day, now: Day): Schedule => (s.cycle?.from === was ? { ...s, cycle: { ...s.cycle, from: now } } : s);

/** Days a stretch of the plan really ran, with any pause taken out. */
export function runDays(p: Protocol, from: Day, to: Day): number {
  let n = daysBetween(from, to);
  for (const x of pausesOf(p)) {
    const a = x.from > from ? x.from : from, b = addDays(x.to, 1) < to ? addDays(x.to, 1) : to;
    if (a < b) n -= daysBetween(a, b);
  }
  return Math.max(0, n);
}

/**
 * For plans every five days or more, how far a new start date sits from the rhythm before it, and the
 * nearest later day that keeps it. Null when it already fits or there is no rhythm to keep.
 */
export function offRhythm(prev: Step | undefined, from: Day, next: Schedule): { was: Day; fits: Day } | null {
  if (!prev || prev.schedule.every !== 'days' || next.every !== 'days' || prev.schedule.n < 5 || prev.schedule.n !== next.n) return null;
  const n = prev.schedule.n, r = mod(daysBetween(prev.schedule.from ?? prev.from, from), n);
  return r === 0 ? null : { was: addDays(from, -r), fits: addDays(from, n - r) };
}

const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
export function saySchedule(s: Schedule): string {
  if (s.every === 'asNeeded') return 'As needed';
  let base: string;
  if (s.every === 'days') base = s.n === 1 ? 'Every day' : s.n === 2 ? 'Every other day' : s.n === 7 ? 'Once a week' : `Every ${s.n} days`;
  else {
    const d = [...s.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
    base = d.length === 7 ? 'Every day' : d.join() === '1,2,3,4,5' ? 'Weekdays' : d.length === 1 ? `Every ${WEEKDAYS[d[0]]}` : list(d.map((x) => WEEKDAYS[x].slice(0, 3)));
  }
  if (s.times.length > 1) base += `, ${s.times.length} times a day`;
  if (s.cycle) base += `, ${s.cycle.on} days on and ${s.cycle.off} off`;
  return base;
}
/** The same words inside a sentence: day names keep their capital. */
export const midSchedule = (s: Schedule) => saySchedule(s).replace(/^(Every|Once|As|Weekdays)/, (x) => x.toLowerCase());
export const sayTimes = (s: Schedule) => list(s.times.map(fmtTime));

/** Every entry for the same drug. Someone with a pen and a vial of it can have two, and a dose of one is a dose of the other. */
export function kin(p: Protocol, all: Protocol[]): Set<string> {
  const name = (x: Protocol) => x.name.trim().toLowerCase();
  return new Set([p.id, ...all.filter((x) => !x.deleted && x.route === p.route && (p.compoundId ? x.compoundId === p.compoundId : !x.compoundId && name(x) === name(p))).map((x) => x.id)]);
}
/** The last dose taken, or null. */
export function lastTaken(p: Protocol, doses: Dose[], before?: Stamp, same: Set<string> = new Set([p.id])): Dose | null {
  let hit: Dose | null = null;
  for (const d of doses) {
    if (d.deleted || !same.has(d.protocolId) || d.status !== 'taken') continue;
    // by the clock here: a dose taken this morning in Tokyo is not tomorrow's in Los Angeles
    if (before && hereAt(d.at, d.off) > before) continue;
    if (!hit || hereAt(d.at, d.off) > hereAt(hit.at, hit.off)) hit = d;
  }
  return hit;
}
