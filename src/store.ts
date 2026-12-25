import { batch, computed, signal } from '@preact/signals';
import { merge, mergeSettings } from './core/backup';
import { today } from './core/dates';
import { empty, settings0 } from './core/defaults';
import { overview } from './core/insight';
import { sampleData } from './core/sample';
import { COLLECTIONS, type Collection, type Data, type Rec, type Settings } from './core/types';

/**
 * All data is held in memory and mirrored record by record into IndexedDB. A write resolves only once the
 * browser has committed it; one that fails puts the old record back on screen and says so, so the
 * screen never shows something that was not saved.
 */
export const data = signal<Data>(empty());
export const ready = signal(false);
export const storage = signal<'ok' | 'memory' | 'full'>('ok');
/** moves at midnight and when the app comes back to the front */
export const day = signal(today());

const DB = 'glpathlete';
const STORES = [...COLLECTIONS, 'settings', 'draft'] as const;
let db: IDBDatabase | null = null;
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('glpathlete') : null;

const open = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' }); };
  r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); db = null; }; ok(r.result); };
  r.onerror = () => no(r.error);
  r.onblocked = () => no(new Error('blocked'));
});
const done = (t: IDBTransaction) => new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onerror = () => no(t.error); t.onabort = () => no(t.error); });

async function readAll(): Promise<Data> {
  const d = empty();
  if (!db) return data.value;
  const t = db.transaction(STORES as unknown as string[]);
  const all = (s: string) => new Promise<any[]>((ok, no) => { const r = t.objectStore(s).getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const got = await Promise.all(COLLECTIONS.map(all));
  COLLECTIONS.forEach((c, i) => {
    if (c === 'exercises') {
      // the built-in list, with any stored edits and additions laid over it
      const m = new Map<string, any>(d.exercises.map((e) => [e.id, e]));
      for (const e of got[i]) m.set(e.id, e);
      d.exercises = [...m.values()];
    } else (d as any)[c] = got[i];
  });
  const s = (await all('settings'))[0];
  d.settings = { ...settings0(), ...(s ?? {}) };
  return d;
}

export async function boot() {
  try {
    db = await open();
    data.value = await readAll();
  } catch {
    storage.value = 'memory';
  }
  ready.value = true;
  channel?.addEventListener('message', async () => { if (db) data.value = await readAll(); });
  const tick = () => { if (day.value !== today()) day.value = today(); };
  setInterval(tick, 30_000);
  document.addEventListener('visibilitychange', tick);
}

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

export type Write = { [C in Collection]: { c: C; r: Data[C][number] } }[Collection];
async function commit(writes: Write[], settings?: Settings) {
  if (!db) { if (storage.value === 'ok') storage.value = 'memory'; return; }
  const names = [...new Set([...writes.map((w) => w.c), ...(settings ? ['settings'] : [])])];
  if (!names.length) return;
  const t = db.transaction(names, 'readwrite');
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
  const w = writes.map(({ c, r }) => ({ c, r: { ...r, updatedAt: stamp } }) as Write);
  const first = before.settings.firstUse ?? (writes.length ? today() : null);
  const settings = patch || first !== before.settings.firstUse ? { ...before.settings, firstUse: first, ...patch, updatedAt: stamp } : undefined;
  data.value = { ...lay(before, w), settings: settings ?? before.settings };
  try {
    await commit(w, settings);
    if (writes.length && !before.settings.firstUse) navigator.storage?.persist?.().catch(() => {});
    return true;
  } catch (e) {
    data.value = db ? await readAll().catch(() => before) : before;
    storage.value = 'full';
    console.error('Could not save', e);
    return false;
  }
}
export const put = <C extends Collection>(c: C, r: Data[C][number]) => save([{ c, r } as Write]);
export const setSettings = (p: Partial<Settings>) => save([], p);

/** Deletes by marking, so the deletion also reaches a phone this one is merged into. Returns an undo. */
export async function remove(c: Collection, id: string): Promise<() => Promise<boolean>> {
  const r = (data.value[c] as Rec[]).find((x) => x.id === id);
  if (!r) return async () => false;
  await put(c, { ...r, deleted: true } as any);
  return () => put(c, { ...r, deleted: false } as any);
}

async function replaceAll(d: Data) {
  if (db) {
    const t = db.transaction(STORES as unknown as string[], 'readwrite');
    for (const s of STORES) t.objectStore(s).clear();
    for (const c of COLLECTIONS) for (const r of d[c] as Rec[]) if (c !== 'exercises' || r.updatedAt) t.objectStore(c).put(r);
    t.objectStore('settings').put(d.settings);
    await done(t);
    channel?.postMessage('changed');
  }
  data.value = d;
}
export const loadSample = () => replaceAll(sampleData(today()));
export const eraseAll = (keep: Partial<Settings> = {}) => replaceAll({ ...empty(), settings: { ...settings0(), ...keep } });

/** Bring a backup in. Over sample data or an empty app it replaces; otherwise it merges. */
export async function restore(theirs: Data) {
  const mine = data.value;
  const base = mine.settings.sample ? empty() : mine;
  const isEmpty = COLLECTIONS.every((c) => c === 'exercises' || !base[c].length);
  const m = merge(base, theirs);
  const settings = isEmpty ? { ...mergeSettings(base.settings, theirs.settings), updatedAt: Date.now() } : base.settings;
  await replaceAll({ ...m.data, settings });
  return m.count;
}

/** The workout in progress, kept apart until finished, so closing the app loses nothing. */
export async function saveDraft(w: unknown | null) {
  if (!db) return;
  const t = db.transaction('draft', 'readwrite');
  if (w) t.objectStore('draft').put({ id: 'workout', w }); else t.objectStore('draft').clear();
  await done(t).catch(() => { storage.value = 'full'; });
}
export async function loadDraft(): Promise<any | null> {
  if (!db) return null;
  return new Promise((ok) => { const r = db!.transaction('draft').objectStore('draft').get('workout'); r.onsuccess = () => ok(r.result?.w ?? null); r.onerror = () => ok(null); });
}

export const settings = computed(() => data.value.settings);
export const view = computed(() => overview(data.value, day.value));
export { batch };
