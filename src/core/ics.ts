import { addDays } from './dates';
import { answered, slots } from './schedule';
import type { Day, Dose, Protocol } from './types';
import { showDose } from './units';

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
export interface CalendarOptions { from: Day; days: number; names: boolean; alarmMinutes: number[]; stamp: string }
/**
 * Planned doses as calendar events, one each. Times float: 8:00 stays 8:00 when you travel. Event ids are
 * fixed per dose, so importing a newer file updates the old events instead of doubling them.
 */
export function calendar(protocols: Protocol[], doses: Dose[], o: CalendarOptions): { text: string; events: number } {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//glpathlete//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  let events = 0;
  const seq = Math.floor(Date.parse(o.stamp) / 60000) % 2147483647;
  const dt = (d: Day, t: string) => `${d.replace(/-/g, '')}T${t.replace(':', '')}00`;
  for (const p of protocols) {
    if (p.deleted) continue;
    const to = addDays(o.from, o.days);
    const done = answered(p, doses, o.from, to);
    for (const s of slots(p, o.from, to)) {
      if (done.has(s.key)) continue;
      events++;
      L.push('BEGIN:VEVENT', `UID:${p.id}-${s.key.replace(/[#:]/g, '-')}@glpathlete`, `DTSTAMP:${o.stamp.replace(/[-:]/g, '').slice(0, 15)}Z`, `SEQUENCE:${seq}`,
        `DTSTART:${dt(s.day, s.time)}`, 'DURATION:PT10M',
        `SUMMARY:${esc(o.names ? `${p.name}, ${showDose(s.step.amount, p.unit)}` : 'Scheduled item')}`, 'TRANSP:TRANSPARENT');
      for (const m of o.alarmMinutes) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(o.names ? p.name : 'Scheduled item')}`, `TRIGGER:-PT${m}M`, 'END:VALARM');
      L.push('END:VEVENT');
    }
  }
  L.push('END:VCALENDAR');
  return { text: L.map(fold).join('\r\n') + '\r\n', events };
}
