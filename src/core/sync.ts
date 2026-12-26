import { makeBackup, merge, readBackup } from './backup';
import type { Data, Dose, Rec, Settings } from './types';

/**
 * What two devices of one person need to keep the same log through a server that cannot read it. The pairing code holds the
 * server's own code and a secret. From the secret come the name of the room on the server and the key; neither gives the other away.
 */
export interface Pair { code: string; secret: string }
const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ', LEN = 26;
export const newSecret = (): string => [...crypto.getRandomValues(new Uint8Array(LEN))].map((x) => ABC[x & 31]).join('');
export const sayPair = (p: Pair) => `${p.code}.${p.secret.match(/.{1,5}/g)!.join(' ')}`;
/** A pairing code as typed, pasted or read from a link. Null when it is not one. */
export function readPair(text: string): Pair | null {
  const t = text.trim().replace(/^.*#(join=|join%3D)/i, ''), m = /^([A-Za-z0-9_-]{16,})\.([\s\S]+)$/.exec(t);
  if (!m) return null;
  // letters that look like digits are read as the digits
  const secret = m[2].replace(/%20|[\s-]/g, '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1');
  return secret.length === LEN && [...secret].every((c) => ABC.includes(c)) ? { code: m[1], secret } : null;
}
export const joinLink = (base: string, p: Pair) => `${base.replace(/[#?].*$/, '')}#join=${p.code}.${p.secret}`;

export interface Keys { room: string; key: CryptoKey }
export const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b as ArrayBuffer)].map((x) => x.toString(16).padStart(2, '0')).join('');
const bytes = (s: string) => new TextEncoder().encode(s) as BufferSource;
export async function keysOf(secret: string): Promise<Keys> {
  const raw = await crypto.subtle.importKey('raw', bytes(secret), 'HKDF', false, ['deriveBits', 'deriveKey']), how = (info: string) => ({ name: 'HKDF', hash: 'SHA-256', salt: bytes('glpathlete sync 1'), info: bytes(info) });
  return { room: hex(await crypto.subtle.deriveBits(how('room'), raw, 256)), key: await crypto.subtle.deriveKey(how('key'), raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']) };
}
const through = async (b: BlobPart, s: { readable: ReadableStream; writable: WritableStream }) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(s as ReadableWritablePair<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>)).arrayBuffer());
/** Packed, then sealed under its own name, so the server cannot pass one file off as another. */
export async function seal(text: string, k: Keys, name: string): Promise<Uint8Array<ArrayBuffer>> {
  const iv = crypto.getRandomValues(new Uint8Array(12)), body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: bytes(name) }, k.key, await through(text, new CompressionStream('gzip')));
  const out = new Uint8Array(12 + body.byteLength); out.set(iv); out.set(new Uint8Array(body), 12);
  return out;
}
export async function unseal(b: Uint8Array<ArrayBuffer>, k: Keys, name: string): Promise<string> {
  return new TextDecoder().decode(await through(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12), additionalData: bytes(name) }, k.key, b.subarray(12)), new DecompressionStream('gzip')));
}

/** The files in a room: the newest one of each device, and whether someone ended it for all. */
export interface Room { stopped: boolean; last: Map<string, number>; /** older ones a device did not get to clear away */ stale: string[] }
export function readRoom(list: unknown): Room {
  const out: Room = { stopped: false, last: new Map(), stale: [] };
  for (const f of Array.isArray(list) ? list : []) {
    if (f?.name === 'stop') out.stopped = true;
    const m = /^([0-9a-f]{16})\.(\d{1,12})$/.exec(String(f?.name)), n = Number(m?.[2]);
    if (!m) continue;
    const was = out.last.get(m[1]);
    if (was !== undefined) out.stale.push(`${m[1]}.${Math.min(was, n)}`);
    out.last.set(m[1], Math.max(was ?? 0, n));
  }
  return out;
}

/** Which device it is, and what a backup holds. Records that came with the app and were never changed stay out. */
export interface Copy { name: string; at: number; data: Data }
export async function packCopy(d: Data, name: string, at: number): Promise<string> {
  return JSON.stringify({ name, at, backup: await makeBackup({ ...d, exercises: d.exercises.filter((e) => e.updatedAt) }, '', new Date(at).toISOString()) });
}
export async function openCopy(text: string): Promise<Copy> {
  const x = JSON.parse(text), { data } = await readBackup(x.backup, '');
  return { name: typeof x.name === 'string' ? x.name.slice(0, 60) : 'A device', at: Number(x.at) || 0, data };
}

/** What belongs to one device: how it looks, how it sounds, and its own housekeeping. */
const OWN: (keyof Settings)[] = ['id', 'theme', 'restSound', 'restAwake', 'lastBackup', 'firstUse', 'sample', 'onboarded', 'calendarMade', 'calendarNames', 'dismissed', 'updatedAt', 'deleted'];
export const shared = (s: Settings) => JSON.stringify(Object.entries(s).filter(([k]) => !OWN.includes(k as keyof Settings)).sort(([a], [b]) => a.localeCompare(b)));
export interface Met { data: Data; writes: { c: keyof Data; r: Rec }[]; settings: Settings | null; /** the same planned dose, logged on both */ twice: Dose[] }

/**
 * Brings another device's log into this one. The newer copy of each record wins, and two changed at the same moment are
 * settled the same way on both sides. A planned dose ticked on both before they met was one dose, and is counted once.
 */
export function meet(mine: Data, theirs: Data, takeSettings: boolean, at = Date.now()): Met {
  const m = merge(mine, theirs, at, true), writes: Met['writes'] = [], twice: Dose[] = [];
  const before = new Set(mine.doses.map((x) => x.id)), there = new Set(theirs.doses.map((x) => x.id)), bySlot = new Map<string, Dose[]>();
  for (const x of m.data.doses) if (!x.deleted && x.slot && x.status === 'taken') { const k = `${x.protocolId}|${x.slot}`; bySlot.set(k, [...(bySlot.get(k) ?? []), x]); }
  const gone = new Map<string, Dose>();
  for (const xs of bySlot.values()) {
    if (xs.length < 2) continue;
    const here = xs.filter((x) => before.has(x.id) && !there.has(x.id)), new2 = xs.filter((x) => !before.has(x.id));
    if (!here.length || !new2.length) continue;
    // the one looked at last stays. Its rival is marked with a time both devices work out alike
    const [, ...rest] = [...here, ...new2].sort((a, b) => b.updatedAt - a.updatedAt || (a.id < b.id ? -1 : 1));
    for (const x of rest) { const r = { ...x, deleted: true, updatedAt: x.updatedAt + 1 }; gone.set(x.id, r); twice.push(r); }
  }
  const data = gone.size ? { ...m.data, doses: m.data.doses.map((x) => gone.get(x.id) ?? x) } : m.data;
  for (const [c, rs] of Object.entries(m.changed) as [keyof Data, Rec[]][]) for (const r of rs) if (!gone.has(r.id)) writes.push({ c, r });
  for (const r of gone.values()) writes.push({ c: 'doses', r });
  const a = mine.settings, b = theirs.settings, later = b.updatedAt > a.updatedAt && b.updatedAt < at + 86_400_000 || (b.updatedAt === a.updatedAt && shared(b) > shared(a));
  let settings: Settings | null = null;
  if ((takeSettings || later) && shared(a) !== shared(b)) { settings = { ...a, updatedAt: b.updatedAt }; for (const k of Object.keys(b) as (keyof Settings)[]) if (!OWN.includes(k)) (settings as any)[k] = b[k]; }
  return { data: settings ? { ...data, settings } : data, writes, settings, twice };
}
