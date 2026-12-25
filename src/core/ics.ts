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
export interface CalendarOptions { from: Day; days: number; names: boolean; alarmMinutes: number[]; stamp: string; /** days to look at the shelf, worked out by stockDays */ stock?: { day: Day; text: string }[] }

/** A run of days a calendar can repeat by itself. */
export interface Run { from: Day; count: number; rule: string | null }
/** Days cut into as few repeating runs as they allow: every n days, or the same weekdays each week. */
export function runs(days: Day[]): Run[] {
  const all = [...new Set(days)].sort();
  if (all.length < 3) return all.map((from) => ({ from, count: 1, rule: null }));
  const on = [...new Set(all.map(weekday))].sort(), last = all.at(-1)!;
  // the same weekdays every week, with none left out from the first to the last
  const whole = Array.from({ length: daysBetween(all[0], last) + 1 }, (_, i) => addDays(all[0], i)).filter((d) => on.includes(weekday(d)));
  if (on.length < 7 && whole.length === all.length) return [{ from: all[0], count: all.length, rule: `FREQ=WEEKLY;WKST=MO;BYDAY=${on.map((d) => WEEKDAYS[d].slice(0, 2).toUpperCase()).join(',')}` }];
  const out: Run[] = [];
  for (let i = 0; i < all.length;) {
    const gap = i + 1 < all.length ? daysBetween(all[i], all[i + 1]) : 0;
    let j = i + 1;
    while (gap && j < all.length && daysBetween(all[j - 1], all[j]) === gap) j++;
    if (j - i >= 3) { out.push({ from: all[i], count: j - i, rule: `FREQ=DAILY;INTERVAL=${gap}` }); i = j; }
    else { out.push({ from: all[i], count: 1, rule: null }); i++; }
  }
  return out;
}

/** A week before something runs out or passes its date, or tomorrow when that is nearer. */
export function stockDays(d: Data, ps: Protocol[], from: Day, days: number, names: boolean): { day: Day; text: string }[] {
  const out: { day: Day; text: string }[] = [], to = addDays(from, days);
  const add = (at: Day, text: string) => { if (at <= from || at > to) return; const early = addDays(at, -7); out.push({ day: early > from ? early : addDays(from, 1), text: names ? text : 'Check your supplies' }); };
  for (const p of ps) {
    const s = supply(p, d.vials, d.doses, from), v = currentVial(p, d.vials, d.doses, from), until = v && goodUntil(v);
    if (s?.runsOut) add(s.runsOut, `${p.name}: nothing left for ${fmtDay(s.runsOut)}`);
    if (until && (!s?.runsOut || until < s.runsOut)) add(until, `${p.name}: the ${holder(p.route, v)} is good until ${fmtDay(until)}`);
  }
  return out.filter((x, i) => out.findIndex((y) => y.day === x.day && y.text === x.text) === i);
}

/**
 * Planned doses as calendar entries that repeat, so a plan is a handful of entries and one deletion takes out a whole
 * series. Doses at the same time are one entry. Times float: 8:00 stays 8:00 when you travel. Ids are fixed, so the same
 * plan exported again updates the old entries instead of doubling them.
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
  // everything due at one moment, then every day that has the same things at that time
  const at = new Map<string, { id: string; name: string }[]>(), to = addDays(o.from, o.days);
  for (const p of protocols) {
    if (p.deleted) continue;
    const done = answered(p, doses, o.from, to);
    for (const s of slots(p, o.from, to)) {
      if (done.has(s.key)) continue;
      const k = `${s.day}T${s.time}`;
      at.set(k, [...(at.get(k) ?? []), { id: `${p.id}-${s.step.id}`, name: `${p.name}, ${showDose(s.step.amount, p.unit)}` }]);
    }
  }
  const same = new Map<string, { time: string; title: string; days: Day[] }>();
  for (const [k, xs] of at) {
    const time = k.slice(11), id = `${xs.map((x) => x.id).sort().join('+')}-${time.replace(':', '')}`;
    const title = o.names ? xs.map((x) => x.name).join('; ') : xs.length === 1 ? 'Scheduled item' : `${xs.length} scheduled items`;
    const e = same.get(id) ?? same.set(id, { time, title, days: [] }).get(id)!;
    e.days.push(k.slice(0, 10));
  }
  for (const [id, e] of same) for (const r of runs(e.days)) { reminders += r.count; entry(`${id}-${r.from}`, r.from, e.time, e.title, o.alarmMinutes, r.rule ? `${r.rule};COUNT=${r.count}` : undefined); }
  (o.stock ?? []).forEach((s, i) => { reminders++; entry(`stock-${s.day}-${i}`, s.day, '09:00', s.text, [0]); });
  L.push('END:VCALENDAR');
  return { text: L.map(fold).join('\r\n') + '\r\n', events, reminders };
}
