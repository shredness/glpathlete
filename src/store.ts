import { computed, signal } from '@preact/signals';
import { fillSettings, merge, mergeSettings, settle, stampDay } from './core/backup';
import { now, today } from './core/dates';
import { empty, settings0 } from './core/defaults';
import { overview } from './core/insight';
import { sampleData } from './core/sample';
import { meet, shared, type Met } from './core/sync';
import { COLLECTIONS, type Collection, type Data, type Rec, type Settings } from './core/types';

/**
 * All data is held in memory and mirrored record by record into IndexedDB. A write resolves only once the
 * browser has committed it; one that fails puts the old record back on screen and says so, so the
 * screen never shows something that was not saved.
 */
export const data = signal<Data>(empty());
export const ready = signal(false);
export const storage = signal<'ok' | 'memory' | 'full' | 'lost' | 'unread'>('ok');
/** Out of room and out of touch need different things from the person: an iPhone can drop a page's storage while it is in the background. */
const failed = (e: unknown) => { const n = (e as Error)?.name; return n === 'QuotaExceededError' || n === 'AbortError' || !n ? 'full' : 'lost'; };
/** whether the browser has promised not to clear the log on its own; null until it has been asked */
export const promised = signal<boolean | null>(null);
async function askToKeep() {
  const s = navigator.storage;
  if (!s?.persist) return;
  try { promised.value = (await s.persisted()) || (COLLECTIONS.some((c) => c !== 'exercises' && data.value[c].length) && await s.persist()); } catch { /* an old browser: nothing to promise */ }
}
/** moves at midnight and when the app comes back to the front */
export const day = signal(today());
/** ten minutes at a time: what is still waiting depends on the hour */
const tens = () => `${now().slice(11, 15)}0`;
export const clock = signal(tens());

const DB = 'glpathlete';
const STORES = [...COLLECTIONS, 'settings', 'draft'] as const;
let db: IDBDatabase | null = null;
/** the browser gave us a database once, so if it is gone it was dropped and can be asked for again */
let had = false;
/** it was dropped while the app was open, and what came back is empty */
let hollow = false;
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('glpathlete') : null;

const open = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open(DB, 2);
  r.onupgradeneeded = () => { hollow = had; for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' }); };
  r.onsuccess = () => { had = true; r.result.onversionchange = () => { r.result.close(); db = null; }; r.result.onclose = () => { db = null; }; ok(r.result); };
  r.onerror = () => no(r.error);
  r.onblocked = () => no(new Error('blocked'));
});
/** Phones drop database connections in the background. Reopen and try once more before saying it failed. */
async function tx(names: string[], mode: IDBTransactionMode): Promise<IDBTransaction> {
  if (!db && had) db = await open();
  let t: IDBTransaction | null = null;
  try { t = db!.transaction(names, mode); } catch { db = await open(); }
  if (hollow) {
    // what is on screen is now the only copy: put all of it back before adding to it
    hollow = false; t?.abort(); t = db!.transaction(STORES as unknown as string[], 'readwrite');
    fill(t, data.value);
    await done(t); t = null;
  }
  return t ?? db!.transaction(names, mode);
}
const fill = (t: IDBTransaction, d: Data) => { for (const c of COLLECTIONS) for (const r of d[c] as Rec[]) if (c !== 'exercises' || r.updatedAt) t.objectStore(c).put(r); t.objectStore('settings').put(d.settings); };
const done = (t: IDBTransaction) => new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onerror = () => no(t.error); t.onabort = () => no(t.error); });

const answer = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function readAll(): Promise<Data> {
  if (!db) return data.value;
  const t = db.transaction(STORES as unknown as string[]);
  const all = (s: string) => answer<any[]>(t.objectStore(s).getAll());
  const got = await Promise.all(COLLECTIONS.map(all));
  return asData(got, (await all('settings'))[0]);
}
function asData(got: any[][], s?: Settings): Data {
  const d = empty();
  COLLECTIONS.forEach((c, i) => {
    if (c === 'exercises') {
      // the built-in list, with any stored edits and additions laid over it
      const m = new Map<string, any>(d.exercises.map((e) => [e.id, e]));
      for (const e of got[i]) m.set(e.id, e);
      d.exercises = [...m.values()];
    } else (d as any)[c] = got[i];
  });
  d.settings = { ...settings0(), ...(s ?? {}) };
  return d;
}

/** What this tab saved while the other tab's change was being read must not be laid over by that older reading. */
let saves = 0;
async function reread() { for (let i = 0; i < 5; i++) { const n = saves, d = await readAll(); if (n === saves) { data.value = d; return; } } }

/** Why the log is not open yet, in the browser's own words, and whether it is still being tried for the first time. */
export const trouble = signal<{ waiting: boolean; why: string } | null>(null);
class Silence extends Error { name = 'No answer'; }
/** A database can go quiet without ever failing: another window holds it, or the phone is busy clearing up after an update. */
const within = <T>(p: Promise<T>, ms: number, what: string) => new Promise<T>((ok, no) => {
  const t = setTimeout(() => no(new Silence(`${what} took more than ${Math.round(ms / 1000)} seconds`)), ms);
  p.then((x) => { clearTimeout(t); ok(x); }, (e) => { clearTimeout(t); no(e); });
});
/** A connection of its own. One that comes after we stopped waiting is closed, so it cannot hold up the next. */
async function connect(ms: number): Promise<IDBDatabase> {
  const p = open();
  try { return await within(p, ms, 'Opening the storage'); } catch (e) { p.then((x) => x.close(), () => {}); throw e; }
}
/** One record at a time, for a store that will not be read in one go. Counts what will not come at all. */
async function piecemeal(from: IDBDatabase, ms: number): Promise<{ data: Data; lost: number; why: string }> {
  let lost = 0, why = '', any = false;
  const read = async (s: string): Promise<any[]> => {
    const at = () => from.transaction(s).objectStore(s);
    try { const all = await within(answer<any[]>(at().getAll()), ms, `Reading ${s}`); any = true; return all; } catch (e) { why ||= sayError(e); if (e instanceof Silence) throw e; }
    const out: any[] = [];
    for (const k of await within(answer(at().getAllKeys()), ms, `Reading ${s}`)) try { out.push(await within(answer(at().get(k)), ms, `Reading ${s}`)); any = true; } catch (e) { if (e instanceof Silence) throw e; lost++; }
    return out;
  };
  const got: any[][] = [];
  for (const c of COLLECTIONS) got.push(await read(c));
  const s = (await read('settings'))[0];
  if (!any && lost) throw new Error(why);
  return { data: asData(got, s), lost, why };
}
const sayError = (e: unknown) => { const x = e as Error | null; return x?.message ? `${x.name}: ${x.message}` : x?.name ?? 'The browser gave no reason'; };
/** Whatever can still be read of a log that will not open, for a file to keep. Reads only. */
export async function rescue(): Promise<{ data: Data; lost: number }> {
  const own = await connect(10_000);
  try { return await piecemeal(own, 10_000); } finally { own.close(); }
}
/** This browser has held a log before, so a storage that will not open is not a new start. */
const BEEN = 'glpathlete-here';
const been = () => { try { return !!localStorage.getItem(BEEN) || !!localStorage.getItem('glpathlete-sync'); } catch { return false; } };
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
/** Tries until the log is read. False when this browser stores nothing at all, and there is no log to wait for. */
async function load(): Promise<boolean> {
  for (let n = 0; ; n++) {
    const ms = [10_000, 20_000][n] ?? 30_000;
    let mine: IDBDatabase | null = null;
    try {
      mine = db = await connect(ms);
      try { data.value = await within(readAll(), ms, 'Reading the log'); } catch (e) {
        if (e instanceof Silence) throw e;
        const r = await piecemeal(mine, ms);
        if (r.lost) throw new Error(`${r.lost} ${r.lost === 1 ? 'entry' : 'entries'} could not be read. ${r.why}`);
        data.value = r.data;
      }
      // closed under us by another window in the middle of it: what was read may be the empty log this began with
      if (!db) throw new Error('The storage was closed while it was being read');
      try { localStorage.setItem(BEEN, '1'); } catch { /* only a hint */ }
      return true;
    } catch (e) {
      console.error('Could not read the log', e);
      mine?.close(); db = null;
      if (!had && !(e instanceof Silence) && !been()) return false;
      // the log is still in there, so nothing may be written over it
      storage.value = 'unread'; trouble.value = { waiting: false, why: sayError(e) }; ready.value = true;
      await pause(n ? 10_000 : 300);
    }
  }
}

export async function boot() {
  // a database that never answers must not leave an empty screen, nor look like a new start
  const slow = setTimeout(() => { if (storage.value === 'unread') return; storage.value = 'unread'; trouble.value = { waiting: true, why: '' }; ready.value = true; }, 5000);
  const got = await load();
  clearTimeout(slow);
  storage.value = got ? 'ok' : 'memory'; trouble.value = null;
  if (got) try {
    const ahead = settle(data.value) as Write[];
    if (ahead.length) { data.value = lay(data.value, ahead); await commit(ahead); }
  } catch (e) { console.warn('Could not set back a fast clock', e); }
  void askToKeep();
  ready.value = true;
  channel?.addEventListener('message', async (e) => { if (e.data?.draft !== undefined) onDraft(e.data.draft); else if (had) { if (!db) db = await open(); await reread(); } });
  const tick = () => { clock.value = tens(); if (day.value !== today()) day.value = today(); };
  setInterval(tick, 30_000);
  document.addEventListener('visibilitychange', tick);
}

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

export type Write = { [C in Collection]: { c: C; r: Data[C][number] } }[Collection];
async function commit(writes: Write[], settings?: Settings) {
  if (storage.value === 'unread') throw new Error('The log has not been read yet');
  if (!db && !had) { if (storage.value === 'ok') storage.value = 'memory'; return; }
  const names = [...new Set([...writes.map((w) => w.c), ...(settings ? ['settings'] : [])])];
  if (!names.length) return;
  const t = await tx(names, 'readwrite');
  for (const w of writes) t.objectStore(w.c).put(w.r);
  if (settings) t.objectStore('settings').put(settings);
  await done(t);
  channel?.postMessage('changed');
}
const lay = (d: Data, writes: Write[]): Data => {
  const out = { ...d };
  for (const c of new Set(writes.map((w) => w.c))) {
    const m = new Map((out[c] as Rec[]).map((r) => [r.id, r]));
    for (const w of writes) if (w.c === c) m.set(w.r.id, w.r);
    (out as any)[c] = [...m.values()];
  }
  return out;
};

/** Save records, optionally with a settings change, all or nothing. Returns whether they were stored. */
export async function save(writes: Write[], patch?: Partial<Settings>): Promise<boolean> {
  const before = data.value;
  const stamp = Date.now();
  // never older than the copy it replaces, or a clock that was once fast would undo this edit at the next merge
  const ids = new Map<Collection, Map<string, number>>();
  for (const c of new Set(writes.map((x) => x.c))) ids.set(c, new Map((before[c] as Rec[]).map((r) => [r.id, r.updatedAt ?? 0])));
  const w = writes.map(({ c, r }) => ({ c, r: { ...r, updatedAt: Math.max(stamp, (ids.get(c)!.get(r.id) ?? 0) + 1) } }) as Write).map((x) => (x.c === 'body' ? { ...x, r: stampDay(before.body.find((b) => b.id === x.r.id), x.r) } : x));
  const first = before.settings.firstUse ?? (writes.length ? today() : null);
  let settings: Settings | undefined = patch || first !== before.settings.firstUse ? { ...before.settings, firstUse: first, ...patch } : undefined;
  // a change of what only concerns this device does not make its other settings the newest
  if (settings && shared(settings) !== shared(before.settings)) settings = { ...settings, updatedAt: Math.max(stamp, before.settings.updatedAt + 1) };
  data.value = { ...lay(before, w), settings: settings ?? before.settings };
  saves++;
  try {
    await commit(w, settings);
    saves++;
    if (writes.length && !before.settings.firstUse) void askToKeep();
    if (storage.value === 'full' || storage.value === 'lost') storage.value = 'ok';
    return true;
  } catch (e) {
    data.value = db ? await readAll().catch(() => before) : before;
    if (storage.value === 'ok') storage.value = failed(e);
    console.error('Could not save', e);
    return false;
  }
}
/** Brings in what another device holds, with the times it was changed there. Returns what came of it, or null when it could not be stored. */
export async function absorb(theirs: Data, takeSettings = false): Promise<Met | null> {
  const before = data.value, m = meet(before, theirs, takeSettings);
  if (!m.writes.length && !m.settings) return m;
  data.value = m.data;
  saves++;
  try { await commit(m.writes as Write[], m.settings ?? undefined); saves++; return m; } catch (e) {
    data.value = db ? await readAll().catch(() => before) : before;
    console.error('Could not save what the other device holds', e);
    return null;
  }
}
export const put = <C extends Collection>(c: C, r: Data[C][number]) => save([{ c, r } as Write]);
export const setSettings = (p: Partial<Settings>) => save([], p);

/** Deletes by marking, so the deletion also reaches a phone this one is merged into. Returns an undo, or null when it could not be stored. */
export async function remove(c: Collection, id: string): Promise<(() => Promise<boolean>) | null> {
  const r = (data.value[c] as Rec[]).find((x) => x.id === id);
  if (!r || !(await put(c, { ...r, deleted: true } as any))) return null;
  return () => put(c, { ...r, deleted: false } as any);
}

async function replaceAll(d: Data, keepDraft = false) {
  if (storage.value === 'unread') throw new Error('The log has not been read yet');
  if (had) {
    const t = await tx(STORES as unknown as string[], 'readwrite');
    for (const s of STORES) if (s !== 'draft' || !keepDraft) t.objectStore(s).clear();
    fill(t, d);
    await done(t);
    channel?.postMessage('changed');
    if (!keepDraft) channel?.postMessage({ draft: null });
  }
  // a workout begun in what was here before does not belong in what is here now
  if (!keepDraft) onDraft(null);
  data.value = d;
}
/** Whether it was done: a device that will not store will not erase either, and that has to be said. */
const swap = async (d: Data) => { try { await replaceAll(d); return true; } catch (e) { console.error('Could not replace the log', e); return false; } };
export const loadSample = () => swap(sampleData(today()));
export const eraseAll = (keep: Partial<Settings> = {}) => swap({ ...empty(), settings: { ...settings0(), ...keep } });
/**
 * Saves a record opened a while ago: only what was changed since then is laid over the copy as it is now, so an edit
 * made meanwhile in another tab stays. Null when it was deleted meanwhile, and nothing is written.
 */
export async function edit<C extends Collection>(c: C, opened: Data[C][number], now: Data[C][number]): Promise<boolean | null> {
  const cur = (data.value[c] as Rec[]).find((r) => r.id === opened.id) as any, a = opened as any, b = now as any;
  if (!cur || cur.deleted) return null;
  const out: any = { ...cur };
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (k !== 'updatedAt' && JSON.stringify(a[k]) !== JSON.stringify(b[k])) { if (b[k] === undefined) delete out[k]; else out[k] = b[k]; }
  return put(c, out);
}

/** Bring a backup in. Over sample data or an empty app it replaces; otherwise it merges. */
export async function restore(theirs: Data) {
  const mine = data.value;
  const base = mine.settings.sample ? empty() : mine;
  const isEmpty = COLLECTIONS.every((c) => c === 'exercises' || !base[c].length);
  const m = merge(base, theirs);
  const settings = isEmpty ? { ...mergeSettings(base.settings, theirs.settings), updatedAt: Date.now() } : fillSettings(base.settings, theirs.settings);
  await replaceAll({ ...m.data, settings }, !mine.settings.sample);
  void askToKeep();
  return m.count;
}

/** The workout in progress, kept apart until finished, so closing the app loses nothing. */
export async function saveDraft(w: unknown | null): Promise<boolean> {
  if (!had) return true;
  try {
    const t = await tx(['draft'], 'readwrite');
    if (w) t.objectStore('draft').put({ id: 'workout', w }); else t.objectStore('draft').clear();
    await done(t);
    channel?.postMessage({ draft: w });
    return true;
  } catch (e) { storage.value = failed(e); console.error('Could not save the workout in progress', e); return false; }
}
/** Another tab changed or finished the workout. */
let onDraft: (w: any | null) => void = () => {};
export const whenDraftChanges = (f: (w: any | null) => void) => { onDraft = f; };
export async function loadDraft(): Promise<any | null> {
  if (!db) return null;
  return new Promise((ok) => { const r = db!.transaction('draft').objectStore('draft').get('workout'); r.onsuccess = () => ok(r.result?.w ?? null); r.onerror = () => ok(null); });
}

export const settings = computed(() => data.value.settings);
export const view = computed(() => overview(data.value, day.value));
