import { addDays, dayNum, daysBetween, weekday, WEEKDAYS, fmtTime } from './dates';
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

/** Days on and off are counted from where this cycle began, so a dose change in the middle does not restart it. */
function cycleStart(steps: Step[], i: number): Day {
  const c = steps[i].schedule.cycle;
  while (c && i > 0 && steps[i - 1].schedule.cycle?.on === c.on && steps[i - 1].schedule.cycle?.off === c.off) i--;
  return steps[i].from;
}
function onDay(s: Step, day: Day, cycleFrom: Day): boolean {
  const n = daysBetween(s.from, day);
  const c = s.schedule.cycle;
  if (c && c.on > 0 && c.off > 0 && daysBetween(cycleFrom, day) % (c.on + c.off) >= c.on) return false;
  if (s.schedule.every === 'days') return n % Math.max(1, Math.round(s.schedule.n)) === 0;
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
  let i = 0;
  while (day <= end) {
    while (i + 1 < steps.length && steps[i + 1].from <= day) i++;
    const s = steps[i];
    if (!p.pauses?.some((x) => day >= x.from && day <= x.to) && onDay(s, day, cycleStart(steps, i))) {
      const times = s.schedule.times.length ? [...s.schedule.times].sort() : ['08:00'];
      times.forEach((time, k) => out.push({ key: `${day}#${k}`, day, time, step: s, protocolId: p.id }));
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

/** Days between doses on this step, on average. */
export function gapDays(s: Schedule): number {
  if (s.every === 'days') return Math.max(1, s.n);
  if (s.every === 'weekdays') return s.days.length ? 7 / s.days.length : 7;
  return 1;
}
/** How many days late a dose can be and still be shown as waiting. */
export const graceDays = (s: Schedule): number => Math.max(0, Math.min(4, Math.ceil(gapDays(s) / 2) - (gapDays(s) <= 2 ? 1 : 0)));

/**
 * Which planned doses have been answered. A dose names its slot when logged from the plan. One logged by
 * hand, or whose plan was edited since, is matched to the nearest open slot it could reasonably mean.
 */
export function answered(p: Protocol, doses: Dose[], from: Day, to: Day): Map<string, Dose> {
  const list = slots(p, addDays(from, -7), addDays(to, 7));
  const byKey = new Map(list.map((s) => [s.key, s]));
  const out = new Map<string, Dose>();
  const mine = doses.filter((d) => d.protocolId === p.id && !d.deleted).sort((a, b) => a.at.localeCompare(b.at));
  const loose: Dose[] = [];
  for (const d of mine) {
    if (d.slot && byKey.has(d.slot) && !out.has(d.slot)) out.set(d.slot, d);
    else loose.push(d);
  }
  for (const d of loose) {
    const day = d.at.slice(0, 10);
    let best: Slot | null = null;
    let bestD = Infinity;
    for (const s of list) {
      if (out.has(s.key)) continue;
      const dist = Math.abs(daysBetween(s.day, day));
      const reach = s.step.schedule.every === 'days' || s.step.schedule.every === 'weekdays' ? Math.floor((gapDays(s.step.schedule) - 0.01) / 2) : 0;
      if (dist <= reach && dist < bestD) { best = s; bestD = dist; }
    }
    if (best) out.set(best.key, d);
  }
  return out;
}

/**
 * The planned dose that one taken at this time answers: the same day's, else a recent one still waiting,
 * else one coming up soon that this must be an early dose of.
 */
export function matchSlot(p: Protocol, doses: Dose[], at: Stamp): string | undefined {
  const day = at.slice(0, 10);
  const done = answered(p, doses, addDays(day, -14), addDays(day, 14));
  const open = slots(p, addDays(day, -14), addDays(day, 14)).filter((s) => !done.has(s.key));
  const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const same = open.filter((s) => s.day === day).sort((a, b) => Math.abs(mins(a.time) - mins(at.slice(11))) - Math.abs(mins(b.time) - mins(at.slice(11))))[0];
  if (same) return same.key;
  const late = open.filter((s) => s.day < day && daysBetween(s.day, day) <= graceDays(s.step.schedule)).at(-1);
  if (late) return late.key;
  return open.find((s) => s.day > day && daysBetween(day, s.day) < gapDays(s.step.schedule) / 2)?.key;
}

export interface Due { protocol: Protocol; slot: Slot; lateDays: number; dose?: Dose }

/** Today's doses, answered or not, then any recent ones still waiting. */
export function dueOn(protocols: Protocol[], doses: Dose[], day: Day): Due[] {
  const out: Due[] = [];
  for (const p of protocols) {
    if (p.deleted) continue;
    const from = addDays(day, -5);
    const done = answered(p, doses, from, day);
    const list = slots(p, from, day);
    for (const slot of list) {
      const late = daysBetween(slot.day, day);
      const dose = done.get(slot.key);
      if (late > 0 && p.endDate && p.endDate < day) continue; // stopped: nothing is waiting any more
      if (late === 0) out.push({ protocol: p, slot, lateDays: 0, dose });
      else if (!dose && late <= graceDays(slot.step.schedule)) {
        // a newer dose of the same thing closes the question
        const newer = doses.some((d) => !d.deleted && d.protocolId === p.id && d.at.slice(0, 10) > slot.day && d.status === 'taken');
        if (!newer) out.push({ protocol: p, slot, lateDays: late });
      }
    }
  }
  return out.sort((a, b) => b.lateDays - a.lateDays || a.slot.time.localeCompare(b.slot.time) || a.protocol.name.localeCompare(b.protocol.name));
}

export interface Adherence { planned: number; taken: number; skipped: number; missed: number; missedRun: number }
/** Counts only days that have fully passed, so an evening dose is not "missed" at noon. */
export function adherence(p: Protocol, doses: Dose[], from: Day, today: Day): Adherence {
  const list = slots(p, from, addDays(today, -1));
  const done = answered(p, doses, from, today);
  const a = { planned: list.length, taken: 0, skipped: 0, missed: 0, missedRun: 0 };
  for (const s of list) {
    const d = done.get(s.key);
    if (!d) {
      if (daysBetween(s.day, today) <= graceDays(s.step.schedule)) { a.planned--; continue; }
      a.missed++; a.missedRun++;
    } else {
      if (d.status === 'taken') { a.taken++; a.missedRun = 0; } else a.skipped++;
    }
  }
  return a;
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

/** Hours since the last dose taken, or null. */
export function lastTaken(p: Protocol, doses: Dose[], before?: Stamp): Dose | null {
  let hit: Dose | null = null;
  for (const d of doses) {
    if (d.deleted || d.protocolId !== p.id || d.status !== 'taken') continue;
    if (before && d.at > before) continue;
    if (!hit || d.at > hit.at) hit = d;
  }
  return hit;
}
export const slotSort = (a: Slot, b: Slot) => dayNum(a.day) - dayNum(b.day) || a.time.localeCompare(b.time);
