import { wire } from './core/code';
import { signal } from '@preact/signals';
import { addTo } from './core/body';
import { addDays } from './core/dates';
import { apiCalls, fromApi, fromInflux, influxPath, type ApiPart, type GarminKind } from './core/garmin';
import { startDay } from './core/insight';
import type { BodyDay, Day } from './core/types';
import { data, day, save, settings } from './store';

/**
 * Reads someone's own Garmin data through the copy of this app they run themselves (deploy/garmin.sh). The page only
 * ever talks to the address it came from, so a copy without that link cannot reach Garmin or anyone's network at all.
 */
export interface Link { code: string; via: 'influx' | 'api'; /** the InfluxDB database */ db?: string; /** the Garmin key, kept on this phone and left out of backups */ key?: string; /** what was unticked when it was connected */ skip?: GarminKind[]; at?: number; err?: string }
const BOX = 'glpathlete-garmin';
const load = (): Link | null => { try { return JSON.parse(localStorage.getItem(BOX) ?? 'null'); } catch { return null; } };
export const link = signal<Link | null>(load());
/** Kept apart from the log, so neither the code nor the key is ever in a backup file. */
export const setLink = (l: Link | null) => { link.value = l; try { if (l) localStorage.setItem(BOX, JSON.stringify(l)); else localStorage.removeItem(BOX); } catch { /* it lasts until the app is closed */ } };

export const WHY: Record<string, string> = {
  none: 'This copy of the app has no Garmin link. You turn it on where the app is hosted.',
  short: 'This copy has a GARMIN_CODE, but it is too short, so the link is off. It needs 16 characters or more.',
  url: 'This copy has a GARMIN_CODE, but its INFLUX_URL cannot be used, so the link is off. The README shows what it looks like.',
  code: 'The link did not accept that code. It is the GARMIN_CODE set there, capitals and symbols included.',
  database: 'InfluxDB has no database by that name.',
  answer: 'InfluxDB answered with an error, so nothing was read.',
  influx: 'The link works, but InfluxDB cannot be reached from it.',
  key: 'Garmin did not accept the key. They run out after a year at most. Make a new one in Garmin Connect.',
  block: 'Garmin turned the request away before looking at the key, so the key may be fine. The copy you host may need an update.',
  busy: 'Too many requests in a short time. Wait a quarter of an hour and try again. Another app that reads with the same key counts too.',
  reach: 'The link works, but Garmin cannot be reached from it. The log of the app on the server says why.',
  garmin: 'Garmin did not answer as expected. Try again later.',
  offline: 'The app could not be reached. Are you online?',
};
/** in words, with the number Garmin answered with where there is one */
export const whyNot = (m: string): string => { const [k, n] = m.split(':'); return `${WHY[k] ?? WHY.garmin}${n ? ` It said ${n}.` : ''}`; };
const no = (why: string) => new Error(why);
const html = (r: Response) => /html/i.test(r.headers.get('Content-Type') ?? '');
/** nginx could not get through, or Garmin sent something that is not an answer to this */
const odd = (r: Response, at: string) => no([502, 504].includes(r.status) ? 'reach' : r.status === 403 && html(r) ? 'block' : `garmin:${r.status} for ${at}`);
async function ask(path: string, code: string, init: RequestInit = {}): Promise<Response> {
  let r: Response;
  try { r = await fetch(`./garmin/${path}`, { ...init, cache: 'no-store', headers: { ...init.headers, 'X-Code': wire(code) }, signal: AbortSignal.timeout(30_000) }); } catch { throw no('offline'); }
  // only the link itself puts this on a refusal; Garmin's own ones look different
  if (r.status === 403 && r.headers.get('X-Link') === 'code') throw no('code');
  // from Garmin, or from a proxy that slows down guesses at the code
  if (r.status === 409 && r.headers.get('X-Link') === 'code') { const x = (await r.json().catch(() => null))?.why; throw no(x === 'short' ? 'short' : x === 'influx' ? 'url' : 'none'); }
  if (r.status === 429) throw no('busy');
  return r;
}
/** What the link offers, or an error that says why not. */
export async function offers(code: string): Promise<{ influx: boolean; api: boolean }> {
  const r = await ask('', code), x = r.ok ? await r.json().catch(() => null) : null;
  // a host that answers every address with the app's page has no link either
  if (typeof x?.api !== 'boolean') throw no('none');
  return x;
}

let token: { key: string; t: string } | null = null;
async function garmin(l: Link, path: string): Promise<any> {
  for (let go = 0; go < 2; go++) {
    if (token?.key !== l.key || go) {
      const r = await ask('token', l.code, { method: 'POST', headers: { Authorization: `ApiKey ${l.key}` } });
      if ([400, 401, 403].includes(r.status) && !html(r)) throw no('key');
      if (!r.ok) throw odd(r, 'the key');
      const t = (await r.text()).trim();
      if (!t || /\s|</.test(t)) throw no('garmin');
      token = { key: l.key!, t };
    }
    const r = await ask(`api/${path}`, l.code, { headers: { Authorization: `Bearer ${token!.t}` } });
    if (r.status === 401) continue;
    if (r.status === 204 || r.status === 404) return null;
    if (!r.ok) throw odd(r, path.split('-service')[0]);
    const t = await r.text();
    try { return t ? JSON.parse(t) : null; } catch { throw no('garmin'); }
  }
  throw no('key');
}
export async function read(l: Link, from: Day): Promise<BodyDay[]> {
  if (l.via === 'influx') {
    const r = await ask(influxPath(l.db!, from), l.code);
    if (r.status >= 500) throw no('influx');
    const x = await r.json().catch(() => null);
    if (!x) throw no('answer');
    return fromInflux(x, from, day.value);
  }
  const calls = apiCalls(from, day.value), got: { part: ApiPart; body: any }[] = [];
  // the first one alone, so a bad key is asked about once; then three at a time
  got.push({ part: calls[0].part, body: await garmin(l, calls[0].path) });
  for (let i = 1; i < calls.length; i += 3) got.push(...await Promise.all(calls.slice(i, i + 3).map(async (c) => ({ part: c.part, body: await garmin(l, c.path) }))));
  return fromApi(got, from, day.value);
}

/** The first read reaches four weeks before the start, at least three months and at most two years. */
export const firstFrom = (): Day => { const s = startDay(data.value), a = addDays(day.value, -90), b = s ? addDays(s, -28) : a, c = addDays(day.value, -730); return b > a ? a : b < c ? c : b; };
/** Only what a day does not hold yet. What was taken out by hand stays out, unless it is asked for again. */
export function news(days: BodyDay[], quiet: boolean): BodyDay[] {
  const have = new Map(data.value.body.map((b) => [b.id, b]));
  return days.flatMap((d) => {
    const was = have.get(d.id);
    if (!was || (was.deleted && !quiet)) return [d];
    if (was.deleted) return [];
    const add: any = { ...d };
    if (quiet) for (const k of was.cleared ?? []) delete add[k];
    const sum = addTo(was, add);
    return sum ? [sum] : [];
  });
}
const PAUSE = 3 * 3_600_000;
let going = false;
/** When the app is opened or comes back: the last two weeks, at most every three hours, without a word unless it fails. */
export async function catchUp(now = false): Promise<number | null> {
  const l = link.value;
  if (!l || going || settings.value.sample || (!now && Date.now() - (l.at ?? 0) < PAUSE)) return null;
  going = true;
  try {
    // away for a month: from where it left off
    const since = l.at ? Math.ceil((Date.now() - l.at) / 86_400_000) : 0, got = await read(l, addDays(day.value, -Math.min(730, 14 + since)));
    const add = news(got.flatMap((d) => { const x = { ...d }; for (const k of l.skip ?? []) delete x[k]; return Object.keys(x).length > 2 ? [x] : []; }), true);
    if (link.value?.code !== l.code) return null;
    if (add.length && !(await save(add.map((r) => ({ c: 'body' as const, r }))))) return null;
    setLink({ ...l, at: Date.now(), err: undefined });
    return add.length;
  } catch (e) {
    const why = (e as Error).message;
    // no signal is no fault of the link
    if (link.value && (now || why !== 'offline')) setLink({ ...l, err: WHY[why.split(':')[0]] ? why : 'garmin' });
    return null;
  } finally { going = false; }
}
