import { effect, signal } from '@preact/signals';
import { BackupError } from './core/backup';
import { wire } from './core/code';
import { hex, keysOf, newSecret, openCopy, packCopy, readRoom, seal, shared, unseal, type Keys, type Pair, type Room } from './core/sync';
import { COLLECTIONS, type Data } from './core/types';
import { absorb, data, eraseAll, ready, settings, storage } from './store';

/**
 * Keeps the log the same on someone's own devices, through the copy of this app they host (deploy/sync.sh). Off until they
 * turn it on. What leaves the device is sealed here first; the server holds files it cannot read. The log on each device is
 * whole, so every device goes on without the others, without the server and without the code.
 */
export interface Linked extends Pair { /** this device, to the others */ me: string; /** number of its last file */ n: number; /** what that file held */ sent?: string; /** has yet to meet another device's log, and takes over its settings when it does */ fresh?: boolean; others: Record<string, { name: string; at: number }>; at?: number; err?: string }
const BOX = 'glpathlete-sync';
const load = (): Linked | null => { try { return JSON.parse(localStorage.getItem(BOX) ?? 'null'); } catch { return null; } };
export const linked = signal<Linked | null>(load());
/** Kept apart from the log, so the code is never in a backup or in what is sent. */
const keep = (l: Linked | null) => { linked.value = l; try { if (l) localStorage.setItem(BOX, JSON.stringify(l)); else localStorage.removeItem(BOX); } catch { /* it lasts until the app is closed */ } };
/** something to say once: it was ended elsewhere, or a dose had been ticked on two devices */
export const news = signal<string | null>(null);
export const syncing = signal(false);

export const WHY: Record<string, string> = {
  none: 'This copy of the app has no sync. Whoever hosts it sets SYNC_CODE there and starts it again.',
  short: 'This copy has a SYNC_CODE, but it is too short, so sync is off. It needs 16 characters or more.',
  folder: 'This copy has a SYNC_CODE, but no folder it can write to, so sync is off. Its log on the server says which one.',
  code: 'The server did not accept that code. It is the SYNC_CODE set there, capitals and symbols included.',
  empty: 'No log is waiting under this code. Check it for a typing mistake, and that the other device says it is up to date.',
  busy: 'Too many requests in a short time. It tries again by itself.',
  big: 'The log is larger than the server takes.',
  server: 'The server could not store or read the files. The log on this device is safe.',
  newer: 'Another device runs a newer version of the app. Update this one, and they match up again.',
  damaged: 'A file from another device could not be read. It is tried again when that device sends its next one.',
  device: 'This device could not store what the other one sent.',
  offline: 'The server cannot be reached. What you log is kept here and sent later.',
};
const no = (why: string) => new Error(why);
const why = (e: unknown) => { const m = (e as Error)?.message; return WHY[m] ? m : 'server'; };
async function ask(path: string, code: string, init: RequestInit = {}): Promise<Response> {
  let r: Response;
  try { r = await fetch(`./sync/${path}`, { ...init, cache: 'no-store', headers: { 'X-Code': code }, signal: AbortSignal.timeout(60_000) }); } catch { throw no('offline'); }
  const ours = r.headers.get('X-Link') === 'sync';
  if (r.status === 403 && ours) throw no('code');
  if (r.status === 409 && ours) { const x = (await r.json().catch(() => null))?.why; throw no(x === 'short' || x === 'folder' ? x : 'server'); }
  if (r.status === 429) throw no('busy');
  if (r.status === 413) throw no('big');
  if (r.status === 502 || r.status === 503 || r.status === 504) throw no('offline');
  if (!ours) throw no('none');
  if (r.status >= 500) throw no('server');
  return r;
}
const check = async (code: string) => { const x = await (await ask('', code)).json().catch(() => null); if (x?.sync !== true) throw no('none'); };
async function look(room: string, code: string): Promise<Room> {
  const r = await ask(`${room}/`, code);
  if (r.status === 404) return readRoom([]);
  return readRoom(await r.json().catch(() => { throw no('server'); }));
}
const send = async (path: string, code: string, body: Uint8Array<ArrayBuffer>) => { const r = await ask(path, code, { method: 'PUT', body }); if (!r.ok) throw no('server'); };
const drop = (path: string, code: string) => ask(path, code, { method: 'DELETE' }).catch(() => { /* cleared away next time */ });

let keys: { of: string; k: Keys } | null = null;
const keysFor = async (secret: string) => { if (keys?.of !== secret) keys = { of: secret, k: await keysOf(secret) }; return keys.k; };
/** the last file read from each device. Not stored: opening the app reads them again, so a log that was lost here comes back */
let seen = new Map<string, number>(), measured: { d: Data; print: string } | null = null;
async function printOf(d: Data): Promise<string> {
  if (measured?.d !== d) measured = { d, print: hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(shared(d.settings) + JSON.stringify(COLLECTIONS.map((c) => c === 'exercises' ? d.exercises.filter((e) => e.updatedAt) : d[c]))))) };
  return measured.print;
}
export const thisDevice = (): string => { const u = navigator.userAgent; return /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? (/Mobile/.test(u) ? 'Android phone' : 'Android tablet') : /Windows/.test(u) ? 'Windows computer' : /Mac OS/.test(u) ? 'Mac' : /CrOS/.test(u) ? 'Chromebook' : 'Computer'; };

async function round() {
  let l = linked.value!;
  const put = (p: Partial<Linked>) => { if (linked.value?.secret !== l.secret) throw no('left'); l = { ...linked.value, ...p }; keep(l); };
  const k = await keysFor(l.secret), room = await look(k.room, l.code);
  if (room.stopped) { keep(null); news.value = 'Sync was ended on another device. Your log stays here'; return; }
  let bad: string | null = null;
  for (const [id, n] of room.last) {
    if (id === l.me || seen.get(id) === n) continue;
    const name = `${id}.${n}`, r = await ask(`${k.room}/${name}`, l.code);
    // it has sent a newer one meanwhile, which the next round finds
    if (r.status === 404) { again(); continue; }
    let copy;
    try { copy = await openCopy(await unseal(new Uint8Array(await r.arrayBuffer()), k, name)); } catch (e) { bad = e instanceof BackupError && e.code === 'newer' ? 'newer' : 'damaged'; continue; }
    if (linked.value?.secret !== l.secret || settings.value.sample) return;
    const met = await absorb(copy.data, !!l.fresh);
    if (!met) throw no('device');
    if (met.twice.length) news.value = met.twice.length === 1 ? 'One dose was ticked on both devices. It counts once' : `${met.twice.length} doses were ticked on both devices. Each counts once`;
    seen.set(id, n);
    put({ fresh: undefined, others: { ...linked.value!.others, [id]: { name: copy.name, at: copy.at } } });
  }
  const d = data.value, print = await printOf(d), last = room.last.get(l.me);
  // sent again when the server has lost it
  if (print !== l.sent || last === undefined) {
    const n = Math.max(l.n, last ?? 0) + 1, name = `${l.me}.${n}`;
    await send(`${k.room}/${name}`, l.code, await seal(await packCopy(d, thisDevice(), Date.now()), k, name));
    put({ n, sent: print });
    if (last !== undefined) await drop(`${k.room}/${l.me}.${last}`, l.code);
  }
  for (const f of room.stale) if (f.startsWith(l.me)) await drop(`${k.room}/${f}`, l.code);
  put({ at: Date.now(), err: bad ?? undefined });
}
let wait: ReturnType<typeof setTimeout> | undefined, pauseTill = 0, slow = 0;
const again = (ms = 2500) => { clearTimeout(wait); wait = setTimeout(() => void syncNow(), ms); };
/** One round: read what is new from the others, then send what is new here. */
export async function syncNow(byHand = false): Promise<void> {
  if (!linked.value || !ready.value || settings.value.sample || storage.value !== 'ok' || syncing.value || (!byHand && Date.now() < pauseTill)) return;
  syncing.value = true;
  try {
    // two tabs are one device, and only one of them speaks for it
    const go = async () => { const l = load(); if (l && l.secret === linked.value?.secret && l.n > linked.value.n) linked.value = l; await round(); };
    if (navigator.locks) await navigator.locks.request('glpathlete-sync', go); else await go();
    slow = 0;
  } catch (e) {
    if ((e as Error).message !== 'left' && linked.value) { console.warn('Sync', e); keep({ ...linked.value, err: why(e) }); slow = Math.min(slow + 1, 5); pauseTill = Date.now() + 15_000 * 2 ** (slow - 1); }
  }
  syncing.value = false;
  if (linked.value && !linked.value.err && measured?.d !== data.value) again();
}

const deviceId = () => hex(crypto.getRandomValues(new Uint8Array(8)));
/** Turns it on with this device's log. */
export async function begin(typed: string) {
  const code = wire(typed);
  await check(code);
  seen = new Map();
  keep({ code, secret: newSecret(), me: deviceId(), n: 0, others: {} });
  await syncNow(true);
  const err = linked.value?.err;
  if (err) { keep(null); throw no(err); }
}
/** Joins the devices that hold this code. The logs become one on all of them. */
export async function join(p: Pair) {
  await check(p.code);
  const room = await look((await keysFor(p.secret)).room, p.code);
  if (room.stopped || !room.last.size) throw no('empty');
  if (settings.value.sample || !settings.value.onboarded) { if (!(await eraseAll({ ...settings.value, sample: false, onboarded: true }))) throw no('device'); }
  seen = new Map();
  keep({ ...p, me: deviceId(), n: 0, fresh: true, others: {} });
  await syncNow(true);
}
/** Only this device stops. Its last file stays for the others, who may not have read it yet. */
export const leave = () => { clearTimeout(wait); keep(null); seen = new Map(); };
/** Clears the server and tells the other devices to stop. Every log stays where it is. */
export async function endAll() {
  const l = linked.value!, k = await keysFor(l.secret), room = await look(k.room, l.code);
  await send(`${k.room}/stop`, l.code, new Uint8Array([1]));
  for (const f of [...[...room.last].map(([id, n]) => `${id}.${n}`), ...room.stale]) await drop(`${k.room}/${f}`, l.code);
  leave();
}

export function watchSync() {
  effect(() => { const d = data.value; if (linked.value && ready.value && measured?.d !== d && !syncing.peek()) again(); });
  setInterval(() => { if (!document.hidden) void syncNow(); }, 45_000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden || measured?.d !== data.value) void syncNow(); });
  addEventListener('online', () => { pauseTill = 0; void syncNow(); });
  addEventListener('storage', (e) => { if (e.key === BOX) linked.value = load(); });
}
