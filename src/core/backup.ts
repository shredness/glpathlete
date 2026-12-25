import { isDay } from './dates';
import { settings0 } from './defaults';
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

/** A year half typed, like 0202, is a real date and a thousand years of nothing. */
export const startOk = (v: unknown) => v === null || (isDay(v) && v >= '1990-01-01');
const okId = (r: unknown): r is Rec => !!r && typeof r === 'object' && Number.isFinite((r as Rec).updatedAt ?? 0) && typeof (r as Rec).id === 'string' && (r as Rec).id.length > 0 && (r as Rec).id.length < 200;
const arr = (v: unknown): v is unknown[] => Array.isArray(v);
const text = (v: unknown, max = 20_000) => typeof v === 'string' && v.length <= max;
const n = (v: unknown, lo = 0, hi = 1e7) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const opt = (v: unknown, ok: (v: unknown) => boolean) => v === undefined || v === null || ok(v);
const stamp = (v: unknown) => typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/.test(v) && isDay(v.slice(0, 10));
const dayOk = (v: unknown) => typeof v === 'string' && isDay(v);
const unit = (v: unknown) => v === 'mg' || v === 'mcg' || v === 'IU';
const SHAPE: Record<(typeof COLLECTIONS)[number], (r: any) => boolean> = {
  protocols: (r) => text(r.name) && unit(r.unit) && ['injection', 'nasal', 'oral', 'topical'].includes(r.route) && n(r.color) && opt(r.endDate, dayOk) && opt(r.compoundId, text) && opt(r.notes, text) && arr(r.steps) && r.steps.length > 0 && r.steps.every((s: any) =>
    s && text(s.id) && dayOk(s.from) && n(s.amount) && s.schedule && ['days', 'weekdays', 'asNeeded'].includes(s.schedule.every) && n(s.schedule.n, 0, 1000) && arr(s.schedule.days) && s.schedule.days.every((d: unknown) => n(d, 0, 6)) && arr(s.schedule.times) && s.schedule.times.length <= 24 && s.schedule.times.every((t: unknown) => typeof t === 'string' && /^\d\d:\d\d$/.test(t)) && opt(s.schedule.cycle, (c: any) => n(c.on, 1, 1000) && n(c.off, 0, 1000)))
    && opt(r.pauses, (p) => arr(p) && p.every((x: any) => x && dayOk(x.from) && dayOk(x.to))),
  doses: (r) => stamp(r.at) && text(r.protocolId) && n(r.amount) && unit(r.unit) && (r.status === 'taken' || r.status === 'skipped') && [r.slot, r.site, r.vialId, r.reason, r.note].every((v) => opt(v, text)) && opt(r.off, (v) => n(v, -900, 900)) && opt(r.reacted, (v) => typeof v === 'boolean') && opt(r.split, (x: any) => text(x.vialId) && n(x.amount)),
  vials: (r) => n(r.amount) && unit(r.unit) && text(r.protocolId) && n(r.lost, -1e7) && opt(r.waterMl, n) && [r.mixedOn, r.expiresOn, r.finishedOn].every((v) => opt(v, dayOk)) && dayOk(r.addedOn) && opt(r.useWithinDays, (v) => n(v, 0, 10_000)) && opt(r.cost, n) && opt(r.each, n) && opt(r.pen, (v) => v === 'single' || v === 'dial') && opt(r.batch, text) && opt(r.blend, (b) => arr(b) && b.every((x: any) => x && text(x.name) && n(x.amount))),
  workouts: (r) => text(r.name) && stamp(r.start) && opt(r.end, stamp) && opt(r.note, text) && arr(r.entries) && r.entries.every((e: any) => e && text(e.exerciseId) && opt(e.note, text) && arr(e.sets) && e.sets.every((s: any) => s && n(s.kg, -1000) && n(s.reps) && typeof s.done === 'boolean' && opt(s.rir, (v) => n(v, 0, 20)))),
  exercises: (r) => text(r.name) && text(r.area) && ['weight', 'bodyweight', 'assisted', 'time'].includes(r.kind) && opt(r.share, (v) => n(v, 0, 2)) && opt(r.barKg, (v) => n(v, 0, 100)) && opt(r.restSec, (v) => n(v, 0, 3600)),
  routines: (r) => text(r.name) && arr(r.items) && r.items.every((i: any) => i && text(i.exerciseId) && n(i.sets) && n(i.reps)),
  body: (r) => dayOk(r.id) && opt(r.scan, (v) => ['dexa', 'bia', 'scale', 'other'].includes(v as string)) && [r.kg, r.waistCm, r.fatPct, r.leanKg, r.proteinG, r.energy, r.pulse, r.chair, r.gripKg].every((v) => opt(v, n)) && opt(r.note, text) && opt(r.effects, (e: any) => typeof e === 'object' && Object.values(e).every((v) => n(v, 0, 3))) && opt(r.cleared, (v) => arr(v) && v.every((x) => text(x, 40))),
};
/** A damaged record is refused along with the file, so a restore never half-works. Tombstones only need an id. */
export function checkData(d: unknown): Data {
  const bad = () => new BackupError('damaged', 'This backup is damaged, so nothing was changed.');
  if (!d || typeof d !== 'object') throw bad();
  const out = d as Data;
  if (!okId(out.settings)) throw bad();
  // take only settings this version knows, and only where the kind of value matches
  const base = settings0() as any, got = out.settings as any, set: any = {};
  for (const k of Object.keys(base)) set[k] = got[k] !== undefined && (base[k] === null ? got[k] === null || ['string', 'number'].includes(typeof got[k]) : typeof got[k] === typeof base[k] && got[k] !== null) ? got[k] : base[k];
  if (!startOk(set.startDay)) set.startDay = null;
  for (const k of ['lastBackup', 'firstUse']) if (!dayOk(set[k])) set[k] = null;
  if (!text(set.mainProtocolId, 200)) set.mainProtocolId = null;
  if (!n(set.calendarMade, 0, 1e14)) set.calendarMade = null;
  if (!(set.proteinGoal === null || n(set.proteinGoal))) set.proteinGoal = null;
  out.settings = set;
  for (const c of COLLECTIONS) {
    if (out[c] === undefined) { (out as any)[c] = []; continue; }
    if (!arr(out[c])) throw bad();
    for (const r of out[c]) if (!okId(r) || (!r.deleted && !SHAPE[c](r))) throw bad();
  }
  return out;
}

/**
 * Records stamped more than a day ahead, from a time this phone's clock was fast, brought back to now. Left alone they
 * would count as the oldest copy in the next merge, and an old backup would bring back what was corrected or deleted since.
 */
export const settle = (d: Data, at = Date.now()) => COLLECTIONS.flatMap((c) => (d[c] as Rec[]).filter((r) => (r.updatedAt ?? 0) > at + 86_400_000).map((r) => ({ c, r: { ...r, updatedAt: at } })));

export interface MergeCount { added: number; updated: number }
const sorted = (x: any): any => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sorted(x[k])])) : x);
/** Newer copy of each record wins. Nothing on this device is lost unless the file holds a later edit of it. */
export function merge(mine: Data, theirs: Data, at = Date.now()): { data: Data; changed: Partial<Record<(typeof COLLECTIONS)[number], Rec[]>>; count: MergeCount } {
  const data = { ...mine };
  const changed: Partial<Record<(typeof COLLECTIONS)[number], Rec[]>> = {};
  const count = { added: 0, updated: 0 };
  // a phone whose clock ran ahead must not win every argument from now on
  const age = (r: Rec) => ((r.updatedAt ?? 0) > at + 86_400_000 ? 0 : r.updatedAt ?? 0);
  for (const c of COLLECTIONS) {
    const m = new Map<string, Rec>((mine[c] as Rec[]).map((r) => [r.id, r]));
    const ch: Rec[] = [];
    for (const got of theirs[c] as Rec[]) {
      const r = (got.updatedAt ?? 0) > at + 86_400_000 ? { ...got, updatedAt: at } : got;
      const cur = m.get(r.id);
      const newer = !cur || age(got) > age(cur);
      if (c === 'body' && cur && !cur.deleted && !r.deleted) {
        // weight on one phone and protein on the other are the same day: keep both
        const both: any = newer ? { ...cur, ...r } : { ...r, ...cur }, last: any = newer ? r : cur;
        const old: any = newer ? cur : r;
        // side effects are joined one by one: a morning on one phone and an evening on the other are one day
        if (old.effects && last.effects) both.effects = { ...old.effects, ...last.effects };
        for (const k of last.cleared ?? []) if (last[k] === undefined) delete both[k];
        // what was taken out stays out, whichever copy says so, unless it has been filled in again
        const gone = [...new Set([...(old.cleared ?? []), ...(last.cleared ?? [])])].filter((k) => both[k] === undefined);
        if (gone.length) both.cleared = gone; else delete both.cleared;
        if (!newer && JSON.stringify(sorted(both)) === JSON.stringify(sorted(cur))) continue;
        count.updated++; m.set(r.id, both); ch.push(both);
        continue;
      }
      if (!newer) continue;
      if (cur) count.updated++; else if (!r.deleted) count.added++;
      m.set(r.id, r); ch.push(r);
    }
    (data as any)[c] = [...m.values()];
    changed[c] = ch;
  }
  return { data, changed, count };
}
/** Settings from a restore: theirs, but this device's own housekeeping stays. */
export const mergeSettings = (mine: Settings, theirs: Settings): Settings => ({ ...mine, ...theirs, lastBackup: [mine.lastBackup, theirs.lastBackup].filter(Boolean).sort().at(-1) ?? null, firstUse: mine.firstUse ?? theirs.firstUse, sample: false, onboarded: true });

/** Merging into a log already begun: your choices stay, and anything never set here is taken from the file. */
export function fillSettings(mine: Settings, theirs: Settings): Settings {
  const base = settings0() as any, out: any = { ...mine };
  for (const k of Object.keys(base)) if (!['id', 'updatedAt', 'sample', 'onboarded', 'firstUse', 'lastBackup', 'dismissed'].includes(k) && (mine as any)[k] === base[k]) out[k] = (theirs as any)[k];
  return { ...out, updatedAt: Date.now() };
}
