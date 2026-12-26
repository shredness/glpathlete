import type { BodyDay, Day } from './types';
import { addDays } from './dates';

/**
 * Four numbers a day from someone's own Garmin data: weight, resting pulse, hours slept and overnight HRV. They come
 * either from the InfluxDB that garmin-grafana fills, or from Garmin's Personal API. Both end in the same days.
 */
export type GarminKind = 'kg' | 'pulse' | 'sleepH' | 'hrv';
export const GARMIN_KINDS: { k: GarminKind; name: string }[] = [{ k: 'kg', name: 'Weight' }, { k: 'pulse', name: 'Resting pulse' }, { k: 'sleepH', name: 'Sleep' }, { k: 'hrv', name: 'HRV' }];
const OK: Record<GarminKind, [number, number]> = { kg: [25, 400], pulse: [25, 200], sleepH: [0.5, 20], hrv: [5, 300] };
const PLACES: Record<GarminKind, number> = { kg: 2, pulse: 0, sleepH: 2, hrv: 0 };

/** Collects values by day, passing over what no person could have. */
function sheet(today: Day) {
  const days = new Map<Day, BodyDay>();
  return {
    put(day: string, k: GarminKind, v: unknown) {
      // the pulse of a day still going on is not its last word
      if (typeof v !== 'number' || !/^\d{4}-\d\d-\d\d$/.test(day) || day > today || (k === 'pulse' && day === today) || v < OK[k][0] || v > OK[k][1]) return;
      const d = days.get(day) ?? days.set(day, { id: day, updatedAt: 0 }).get(day)!;
      d[k] = Number(v.toFixed(PLACES[k]));
    },
    all: () => [...days.values()].sort((a, b) => a.id.localeCompare(b.id)),
  };
}

/* ---- InfluxDB 1.x, as garmin-grafana fills it ---- */
export const DB_NAME = /^[\w.-]{1,64}$/;
/** The link holds the query (deploy/garmin.sh); it is told a database and a day. A day wider than asked, since its times are UTC and the days are yours. */
export const influxPath = (db: string, from: Day) => `influx/${db}/${addDays(from, -1)}`;
/** The day it was where this phone is. */
const here = (iso: string) => { const d = new Date(iso), p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
type Row = Record<string, unknown> & { time: string };
export function fromInflux(answer: any, from: Day, today: Day): BodyDay[] {
  const results: any[] = Array.isArray(answer?.results) ? answer.results : [];
  // a wrong database name comes back as a success with the error inside, or only as a first question not executed
  const wrong = answer?.error ?? results.find((r) => r?.error)?.error;
  if (wrong || !results.length) throw new Error(/not found|not executed/i.test(String(wrong)) ? 'database' : 'answer');
  const rows = (i: number): Row[] => (results[i]?.series ?? []).flatMap((s: any) => s.values.map((v: unknown[]) => Object.fromEntries(s.columns.map((c: string, k: number) => [c, v[k]]))));
  const out = sheet(today), nights = new Map<Day, Row>(), scale = new Map<Day, Row>();
  for (const r of rows(0)) out.put(here(r.time), 'pulse', r.restingHeartRate);
  // a night is stamped when it ended; with a nap on the same day, the longer one is the night
  for (const r of rows(1)) { const d = here(r.time), s = Number(r.sleepTimeSeconds); if (s && s > Number(nights.get(d)?.sleepTimeSeconds ?? 0)) nights.set(d, r); }
  for (const [d, r] of nights) { out.put(d, 'sleepH', Number(r.sleepTimeSeconds) / 3600); out.put(d, 'hrv', r.avgOvernightHrv); }
  // the first reading of the day, before meals and water. One with no time of its own is stored at midnight UTC
  for (const r of rows(2)) { if (!r.weight) continue; const d = /T00:00:00Z$/.test(r.time) ? r.time.slice(0, 10) : here(r.time), was = scale.get(d); if (!was || r.time < was.time) scale.set(d, r); }
  for (const [d, r] of scale) out.put(d, 'kg', Number(r.weight) / 1000);
  return out.all().filter((d) => d.id >= from);
}

/* ---- Garmin Connect Personal API ---- */
export type ApiPart = 'day' | 'sleep' | 'hrv' | 'weight';
/** The addresses to read, each no longer a stretch than Garmin gives at once. */
export function apiCalls(from: Day, today: Day): { part: ApiPart; path: string }[] {
  const cut = (n: number) => { const out: [Day, Day][] = []; for (let a = from; a <= today; a = addDays(a, n)) { const b = addDays(a, n - 1); out.push([a, b < today ? b : today]); } return out; };
  return [
    ...cut(365).map(([a, b]) => ({ part: 'day' as const, path: `usersummary-service/v2/dailysummaries?startDate=${a}&endDate=${b}` })),
    ...cut(31).flatMap(([a, b]) => [
      { part: 'sleep' as const, path: `sleep-service/sleep/dailySleepSummariesByDate?startDate=${a}&endDate=${b}` },
      { part: 'hrv' as const, path: `hrv-service/hrv/daily/${a}/${b}` },
      { part: 'weight' as const, path: `weight-service/weight/range/${a}/${b}?includeAll=true` },
    ]),
  ];
}
const list = (x: unknown): any[] => (Array.isArray(x) ? x : x ? [x] : []);
export function fromApi(answers: { part: ApiPart; body: any }[], from: Day, today: Day): BodyDay[] {
  const out = sheet(today), on = (x: any) => String(x?.calendarDate ?? x?.summaryDate ?? '').slice(0, 10), longest = new Map<Day, number>();
  for (const { part, body } of answers) {
    if (part === 'day') for (const x of list(body?.data)) out.put(on(x), 'pulse', x.heartRate?.restingValue);
    if (part === 'sleep') for (const x of list(body)) { const s = Number(x?.sleepTimeSeconds); if (s && s > (longest.get(on(x)) ?? 0)) { longest.set(on(x), s); out.put(on(x), 'sleepH', s / 3600); } }
    if (part === 'hrv') for (const x of list(body?.hrvSummaries)) out.put(on(x), 'hrv', x.lastNightAvg);
    if (part === 'weight') for (const x of list(body?.dailyWeightSummaries)) {
      const all = list(x.allWeightMetrics).filter((m) => m.weight).sort((a, b) => String(a.timestampGMT ?? '').localeCompare(String(b.timestampGMT ?? '')));
      const g = all[0]?.weight ?? x.latestWeight?.weight;
      if (g) out.put(on(x), 'kg', g / 1000);
    }
  }
  return out.all().filter((d) => d.id >= from);
}
