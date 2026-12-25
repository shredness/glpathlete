import type { Day, Stamp } from './types';

const p2 = (n: number) => String(n).padStart(2, '0');

/** Local calendar day. Never toISOString(): UTC is already tomorrow on an American evening. */
export const dayOf = (d: Date): Day => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const stampOf = (d: Date): Stamp => `${dayOf(d)}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
export const today = (): Day => dayOf(new Date());
export const now = (): Stamp => stampOf(new Date());

const nums = new Map<string, number>();
/** Days since 1970, counted on the calendar, so daylight saving cannot add or lose one. */
export function dayNum(day: Day): number {
  const key = day.length > 10 ? day.slice(0, 10) : day, had = nums.get(key);
  if (had !== undefined) return had;
  const [y, m, d] = key.split('-').map(Number), n = Math.round(Date.UTC(y, m - 1, d) / 86400000);
  // a log holds a few thousand days and asks about each of them hundreds of times
  if (nums.size > 20_000) nums.clear();
  nums.set(key, n);
  return n;
}
export function fromNum(n: number): Day {
  const d = new Date(n * 86400000);
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
}
export const addDays = (day: Day, n: number): Day => fromNum(dayNum(day) + n);
export const daysBetween = (a: Day, b: Day): number => dayNum(b) - dayNum(a);
/** 0 = Sunday. 1970-01-01 was a Thursday. */
export const weekday = (day: Day): number => (((dayNum(day) + 4) % 7) + 7) % 7;
export const toDate = (s: Day | Stamp): Date => {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  const [h, mi] = (s.slice(11, 16) || '00:00').split(':').map(Number);
  return new Date(y, m - 1, d, h, mi);
};
/** Hours between two local stamps, by the wall clock. */
export const hoursBetween = (a: Stamp, b: Stamp): number => {
  const t = (s: Stamp) => dayNum(s) * 24 + Number(s.slice(11, 13) || 0) + Number(s.slice(14, 16) || 0) / 60;
  return t(b) - t(a);
};
/** Minutes ahead of UTC on this device at that local time. */
export const offsetAt = (s: Stamp): number => -toDate(s).getTimezoneOffset();
/** That moment by the clock on this device, for a stamp written where the clock ran `off` minutes ahead of UTC. */
export const hereAt = (s: Stamp, off?: number): Stamp => { if (off === undefined || off === offsetAt(s)) return s; const [y, m, d] = s.slice(0, 10).split('-').map(Number); return stampOf(new Date(Date.UTC(y, m - 1, d, Number(s.slice(11, 13)), Number(s.slice(14, 16)) - off))); };
export const addHours = (s: Stamp, h: number): Stamp => {
  const m = Math.round((dayNum(s) * 24 + Number(s.slice(11, 13) || 0) + h) * 60) + Number(s.slice(14, 16) || 0);
  return `${fromNum(Math.floor(m / 1440))}T${p2(Math.floor((((m % 1440) + 1440) % 1440) / 60))}:${p2(((m % 60) + 60) % 60)}`;
};
export const isDay = (s: unknown): s is Day => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return fromNum(dayNum(s)) === s;
};

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function fmtDay(day: Day, ref?: Day): string {
  const [y, m, d] = day.slice(0, 10).split('-').map(Number);
  const yr = ref && ref.slice(0, 4) !== day.slice(0, 4) ? ` ${y}` : '';
  return `${d} ${MO[m - 1]}${yr}`;
}
export const fmtWeekday = (day: Day): string => WD[weekday(day)];
export function relDay(day: Day, ref: Day): string {
  const n = daysBetween(ref, day);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  if (n > 1 && n < 7) return WEEKDAYS[weekday(day)];
  if (n < 0 && n > -7) return `${-n} days ago`;
  return fmtDay(day, ref);
}
/** 24-hour "08:00" to the device's own clock style. */
export function fmtTime(t: string): string {
  const [h, m] = t.slice(-5).split(':').map(Number);
  return new Date(2020, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '\u00a0');
}
