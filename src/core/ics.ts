import { WEEKDAYS, addDays, daysBetween, fmtDay, weekday } from './dates';
import { holder } from './portion';
import { answered, slots } from './schedule';
import type { Data, Day, Dose, Protocol } from './types';
import { showDose } from './units';
import { currentVial, goodUntil, supply } from './vials';

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
/** Lines are folded at 75 octets, as the format requires. */
export function fold(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = '';
  let len = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (len + n > (out.length ? 74 : 75)) { out.push(cur); cur = ''; len = 0; }
    cur += ch; len += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}
export interface CalendarOptions { from: Day; days: number; names: boolean; alarmMinutes: number[]; stamp: string; /** days to look at the shelf, worked out by stockDays */ stock?: Stock[] }

/** A run of days a calendar can repeat by itself. */
export interface Run { from: Day; to: Day; count: number; rule: string | null }
/** Days cut into as few repeating runs as they allow: every n days, or the same weekdays each week. */
export function runs(days: Day[]): Run[] {
  const all = [...new Set(days)].sort();
  if (all.length < 3) return all.map((from) => ({ from, to: from, count: 1, rule: null }));
  const on = [...new Set(all.map(weekday))].sort();
  // the same weekdays every week, cut where weeks are left out
  const weekly: Run[] = [];
  if (on.length < 7) for (let i = 0; i < all.length;) {
    let j = i + 1;
    while (j < all.length && !Array.from({ length: daysBetween(all[j - 1], all[j]) - 1 }, (_, k) => addDays(all[j - 1], k + 1)).some((d) => on.includes(weekday(d)))) j++;
    weekly.push({ from: all[i], to: all[j - 1], count: j - i, rule: j - i > 1 ? `FREQ=WEEKLY;WKST=MO;BYDAY=${on.map((d) => WEEKDAYS[d].slice(0, 2).toUpperCase()).join(',')}` : null });
    i = j;
  }
  const out: Run[] = [];
  for (let i = 0; i < all.length;) {
    const gap = i + 1 < all.length ? daysBetween(all[i], all[i + 1]) : 0;
    let j = i + 1;
    while (gap && j < all.length && daysBetween(all[j - 1], all[j]) === gap) j++;
    if (j - i >= 3) { out.push({ from: all[i], to: all[j - 1], count: j - i, rule: `FREQ=DAILY;INTERVAL=${gap}` }); i = j; }
    else { out.push({ from: all[i], to: all[i], count: 1, rule: null }); i++; }
  }
  return weekly.length && weekly.length <= out.length ? weekly : out;
}

export interface Stock { id: string; day: Day; text: string }
/** A week before something runs out or passes its date, or tomorrow when that is nearer. */
export function stockDays(d: Data, ps: Protocol[], from: Day, days: number, names: boolean): Stock[] {
  const out: Stock[] = [], to = addDays(from, days);
  const add = (id: string, at: Day, text: string) => { if (at <= from || at > to) return; const early = addDays(at, -7); out.push({ id, day: early > from ? early : addDays(from, 1), text: names ? text : 'Check your supplies' }); };
  for (const p of ps) {
    const s = supply(p, d.vials, d.doses, from), v = currentVial(p, d.vials, d.doses, from), until = v && goodUntil(v);
    if (s?.runsOut) add(`${p.id}-out`, s.runsOut, `${p.name}: nothing left for ${fmtDay(s.runsOut)}`);
    if (until && (!s?.runsOut || until < s.runsOut)) add(`${p.id}-until`, until, `${p.name}: the ${holder(p.route, v)} is good until ${fmtDay(until)}`);
  }
  return out;
}

/**
 * Planned doses as calendar entries that repeat, so a plan is a handful of entries and one deletion takes out a whole
 * series. Peptides with the same days and times share one. Times float: 8:00 stays 8:00 when you travel. An id says which
 * dose and which stretch of days, and never the day the file was made, so the same plan exported again updates the old
 * entries instead of doubling them. The stretch still running at the end of the file is "on", since its last day moves.
 */
export function calendar(protocols: Protocol[], doses: Dose[], o: CalendarOptions): { text: string; events: number; reminders: number } {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//glpathlete//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  let events = 0, reminders = 0;
  const seq = Math.floor(Date.parse(o.stamp) / 60000) % 2147483647;
  const dt = (d: Day, t: string) => `${d.replace(/-/g, '')}T${t.replace(':', '')}00`;
  const entry = (id: string, day: Day, time: string, title: string, alarms: number[], repeat?: string) => {
    events++;
    L.push('BEGIN:VEVENT', `UID:${id}@glpathlete`, `DTSTAMP:${o.stamp.replace(/[-:]/g, '').slice(0, 15)}Z`, `SEQUENCE:${seq}`, `DTSTART:${dt(day, time)}`, 'DURATION:PT10M',
      ...(repeat ? [`RRULE:${repeat}`] : []), `SUMMARY:${esc(title)}`, 'TRANSP:TRANSPARENT');
    for (const m of alarms) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`, `TRIGGER:-PT${m}M`, 'END:VALARM');
    L.push('END:VEVENT');
  };
  // one series for each dose and time; peptides planned for the same days and times go together
  const to = addDays(o.from, o.days), series = new Map<string, { time: string; ids: string[]; names: string[]; days: Set<Day> }>();
  for (const p of protocols) {
    if (p.deleted) continue;
    const done = answered(p, doses, o.from, to), own = new Map<string, { time: string; id: string; name: string; plan: Day[]; left: Day[] }>();
    for (const s of slots(p, o.from, to)) {
      const id = `${p.id}-${s.step.id}-${s.time.replace(':', '')}`;
      const e = own.get(id) ?? own.set(id, { time: s.time, id, name: `${p.name}, ${showDose(s.step.amount, p.unit)}`, plan: [], left: [] }).get(id)!;
      e.plan.push(s.day);
      if (!done.has(s.key)) e.left.push(s.day);
    }
    for (const e of own.values()) {
      const k = `${e.time} ${e.plan.join()}`, x = series.get(k) ?? series.set(k, { time: e.time, ids: [], names: [], days: new Set() }).get(k)!;
      x.ids.push(e.id); x.names.push(e.name); e.left.forEach((d) => x.days.add(d));
    }
  }
  for (const e of series.values()) {
    const title = o.names ? e.names.join('; ') : e.ids.length === 1 ? 'Scheduled item' : `${e.ids.length} scheduled items`, id = [...e.ids].sort().join('+');
    runs([...e.days]).forEach((r, i, all) => { reminders += r.count; entry(`${id}-${i === all.length - 1 ? 'on' : r.to}`, r.from, e.time, title, o.alarmMinutes, r.rule ? `${r.rule};COUNT=${r.count}` : undefined); });
  }
  (o.stock ?? []).forEach((s) => { reminders++; entry(`stock-${s.id}`, s.day, '09:00', s.text, [0]); });
  L.push('END:VCALENDAR');
  return { text: L.map(fold).join('\r\n') + '\r\n', events, reminders };
}
