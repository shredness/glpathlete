import { COLLECTIONS, type Data, type Rec, type Settings } from './types';

export const FORMAT = 1;
interface Plain { app: 'glpathlete'; format: number; exportedAt: string; data: Data }
interface Sealed { app: 'glpathlete'; format: number; exportedAt: string; sealed: { salt: string; iv: string; rounds: number; body: string } }

const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
const un64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const ROUNDS = 600_000;
async function keyFrom(pass: string, salt: Uint8Array, rounds: number): Promise<CryptoKey> {
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: rounds }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function makeBackup(data: Data, pass: string, at: string): Promise<string> {
  const plain: Plain = { app: 'glpathlete', format: FORMAT, exportedAt: at, data };
  if (!pass) return JSON.stringify(plain);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(pass, salt, ROUNDS), new TextEncoder().encode(JSON.stringify(data)));
  const out: Sealed = { app: 'glpathlete', format: FORMAT, exportedAt: at, sealed: { salt: b64(salt), iv: b64(iv), rounds: ROUNDS, body: b64(new Uint8Array(body)) } };
  return JSON.stringify(out);
}

export class BackupError extends Error {
  constructor(public code: 'not-ours' | 'newer' | 'needs-pass' | 'bad-pass' | 'damaged', message: string) { super(message); }
}
export async function readBackup(text: string, pass: string): Promise<{ data: Data; exportedAt: string }> {
  let j: Partial<Plain & Sealed>;
  try { j = JSON.parse(text); } catch { throw new BackupError('not-ours', 'This is not a glpathlete backup.'); }
  if (!j || j.app !== 'glpathlete') throw new BackupError('not-ours', 'This is not a glpathlete backup.');
  if ((j.format ?? 0) > FORMAT) throw new BackupError('newer', 'This backup was made by a newer version. Update the app, then try again.');
  let data = j.data;
  if (j.sealed) {
    if (!pass) throw new BackupError('needs-pass', 'This backup has a passphrase.');
    let buf: ArrayBuffer;
    try {
      const s = j.sealed;
      if (!(s.rounds >= 1000 && s.rounds <= 5_000_000)) throw new Error();
      buf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(s.iv) as BufferSource }, await keyFrom(pass, un64(s.salt), s.rounds), un64(s.body) as BufferSource);
    } catch { throw new BackupError('bad-pass', 'That passphrase does not open this backup.'); }
    data = JSON.parse(new TextDecoder().decode(buf));
  }
  return { data: checkData(data), exportedAt: j.exportedAt ?? '' };
}

const okId = (r: unknown): r is Rec => !!r && typeof r === 'object' && typeof (r as Rec).id === 'string' && (r as Rec).id.length > 0 && (r as Rec).id.length < 200;
const arr = (v: unknown): v is unknown[] => Array.isArray(v);
const SHAPE: Record<(typeof COLLECTIONS)[number], (r: any) => boolean> = {
  protocols: (r) => typeof r.name === 'string' && arr(r.steps) && r.steps.every((s: any) => typeof s?.from === 'string' && typeof s.amount === 'number' && s.schedule && arr(s.schedule.days) && arr(s.schedule.times)),
  doses: (r) => typeof r.at === 'string' && typeof r.protocolId === 'string' && typeof r.amount === 'number',
  vials: (r) => typeof r.amount === 'number' && typeof r.protocolId === 'string',
  workouts: (r) => typeof r.start === 'string' && arr(r.entries) && r.entries.every((e: any) => typeof e?.exerciseId === 'string' && arr(e.sets)),
  exercises: (r) => typeof r.name === 'string' && typeof r.kind === 'string',
  routines: (r) => typeof r.name === 'string' && arr(r.items),
  body: () => true,
};
/** A damaged record is refused along with the file, so a restore never half-works. Tombstones only need an id. */
export function checkData(d: unknown): Data {
  const bad = () => new BackupError('damaged', 'This backup is damaged, so nothing was changed.');
  if (!d || typeof d !== 'object') throw bad();
  const out = d as Data;
  if (!okId(out.settings)) throw bad();
  for (const c of COLLECTIONS) {
    if (out[c] === undefined) { (out as any)[c] = []; continue; }
    if (!arr(out[c])) throw bad();
    for (const r of out[c]) if (!okId(r) || (!r.deleted && !SHAPE[c](r))) throw bad();
  }
  return out;
}

export interface MergeCount { added: number; updated: number }
/** Newer copy of each record wins. Nothing on this device is lost unless the file holds a later edit of it. */
export function merge(mine: Data, theirs: Data): { data: Data; changed: Partial<Record<(typeof COLLECTIONS)[number], Rec[]>>; count: MergeCount } {
  const data = { ...mine };
  const changed: Partial<Record<(typeof COLLECTIONS)[number], Rec[]>> = {};
  const count = { added: 0, updated: 0 };
  for (const c of COLLECTIONS) {
    const m = new Map<string, Rec>((mine[c] as Rec[]).map((r) => [r.id, r]));
    const ch: Rec[] = [];
    for (const r of theirs[c] as Rec[]) {
      const cur = m.get(r.id);
      if (cur && (cur.updatedAt ?? 0) >= (r.updatedAt ?? 0)) continue;
      if (cur) count.updated++; else if (!r.deleted) count.added++;
      m.set(r.id, r); ch.push(r);
    }
    (data as any)[c] = [...m.values()];
    changed[c] = ch;
  }
  return { data, changed, count };
}
/** Settings from a restore: theirs, but this device's own housekeeping stays. */
export const mergeSettings = (mine: Settings, theirs: Settings): Settings => ({ ...mine, ...theirs, lastBackup: mine.lastBackup, firstUse: mine.firstUse ?? theirs.firstUse, sample: false, onboarded: true });
