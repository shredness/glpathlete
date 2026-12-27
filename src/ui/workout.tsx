import type { ComponentChildren } from 'preact';
import { signal } from '@preact/signals';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { addDays, addHours, fmtDay, hoursBetween, fmtTime, now, relDay } from '../core/dates';
import { backFrom, days, offOn, sayWhy, SETTLE } from '../core/breaks';
import { endBreak } from './away';
import { nextAim } from '../core/aim';
import { AREAS, byTotal, otherNames } from '../core/exercises';
import { partFromName, partOf } from '../core/parts';
import { barKg, barOf, BARS, loadBar } from '../core/plates';
import { effectName, trend, weighIns } from '../core/body';
import { e1rm, isWork, lastLike, reading, records, sessionMap, weightOn } from '../core/strength';
import { before, totalsOf, type Total } from '../core/totals';
import type { Entry, Exercise, LiftKind, Routine, Workout, WorkSet } from '../core/types';
import { fromKg, num, showKg, toKg, withKg } from '../core/units';
import { data, day, loadDraft, put, remove, saveDraft, setSettings, settings, uid, view, whenDraftChanges } from '../store';
import { ask, barHeight, Body, Field, Icon, Num, Seg, Sheet, Switch, toast } from './bits';
import { go } from './route';

export const draft = signal<Workout | null>(null);
const rest = signal<{ until: number; total: number; rung?: boolean; missed?: boolean } | null>(null);
/** the lift a set was last ticked on, so what comes next can be said */
const lastOn = signal<number | null>(null);
/** the workout just finished, which gets its result said once at the top of its page */
export const justDone = signal<string | null>(null);
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Brings a set to the middle of the screen, clear of the bars at the bottom. */
const show = (i: number, j: number) => requestAnimationFrame(() => document.querySelector(`[data-set='${i}-${j}']`)?.scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' }));
/** Keyboard and screen reader carry on from the tick of a set, once what they were on has gone. */
/** a mouse and most likely a keyboard: focus may go to a field without a screen keyboard jumping up */
const atDesk = () => matchMedia('(hover: hover) and (pointer: fine)').matches;
const field = (i: number, j: number, n: number) => document.querySelectorAll<HTMLElement>(`[data-set='${i}-${j}'] input`)[n];
const toTick = (i: number, j: number) => requestAnimationFrame(() => { if (!document.querySelector('dialog[open]')) document.querySelector<HTMLElement>(`[data-set='${i}-${j}'] .tickbox`)?.focus({ preventScroll: true }); });
let timer: ReturnType<typeof setTimeout> | undefined;
let unsaved = false;
const flush = async (): Promise<boolean> => { clearTimeout(timer); if (!unsaved) return true; unsaved = false; const ok = await saveDraft(draft.value); if (!ok) unsaved = true; return ok; };
/** After a full device: the open workout goes first, and the warning stays until it is stored. */
export const retrySave = async () => { if (await flush()) await setSettings({}); };
export async function bootDraft() { draft.value = await loadDraft(); whenDraftChanges((w) => { clearTimeout(timer); unsaved = false; draft.value = w; }); }
export function setDraft(w: Workout | null) {
  draft.value = w;
  clearTimeout(timer);
  unsaved = true;
  if (!w) void flush(); else timer = setTimeout(() => void flush(), 60);
}
addEventListener('pagehide', () => void flush());
document.addEventListener('visibilitychange', () => { if (document.hidden) void flush(); });

export const exById = (id: string): Exercise => data.value.exercises.find((e) => e.id === id) ?? { id, name: 'Deleted exercise', area: 'Other', kind: 'weight', updatedAt: 0 };

/** What was done last time, hard sessions first, what a hurt lift was last able to do before what it once could, and in this same workout if it has been done lately: a heavy day and a light day each carry on from their own. */
export function lastTime(id: string, before?: string, plan?: string): { day: string; wid: string; entry: Entry; /** every working set, misses too */ tried: WorkSet[]; easy?: boolean; /** there is a later one, in another workout */ other?: boolean } | null {
  const ws = data.value.workouts.filter((w) => !w.deleted && w.id !== draft.value?.id && (!before || w.start < before) && w.entries.some((e) => e.exerciseId === id && e.sets.some(isWork))).sort((a, b) => b.start.localeCompare(a.start));
  const hard = ws.filter((x) => !x.easy && [undefined, 'hurt'].includes(offOn(data.value.breaks, x.start.slice(0, 10), id)?.why)).map((x) => ({ w: x, day: x.start.slice(0, 10), plan: x.name })), latest = hard[0]?.w ?? ws[0];
  const w = lastLike([...hard].reverse(), plan, before?.slice(0, 10) ?? day.value)?.w ?? latest;
  if (!w) return null;
  const es = w.entries.filter((e) => e.exerciseId === id);
  return { day: w.start.slice(0, 10), wid: w.id, easy: w.easy, ...(w !== latest ? { other: true } : {}), tried: es.flatMap((e) => e.sets.filter((s) => s.done && !s.warm && !s.drop)), entry: { exerciseId: id, ...((m) => (m ? { mins: m } : {}))(es.reduce((n, e) => n + (e.mins ?? 0), 0)), sets: es.flatMap((e) => e.sets.filter((s) => s.done && s.reps > 0)), note: es.map((e) => e.note).filter(Boolean).join('\n') || undefined } };
}
/** The same, kept apart, for a lift that comes twice in one workout. */
const lastEntries = (id: string, plan?: string): Entry[] => { const l = lastTime(id, undefined, plan), w = l && data.value.workouts.find((x) => x.id === l.wid); return w?.entries.filter((e) => e.exerciseId === id) ?? []; };
/** A lift ready to do: last time's warm-ups, weights and reps, set by set, with as many working sets as asked for. */
const entryFor = (...a: Parameters<typeof setsFor>): Entry => { const ex = exById(a[0]), m = byTotal(ex) ? lastTime(a[0], undefined, a[1])?.entry.mins ?? ex.mins : undefined, e = setsFor(...a); return m ? { ...e, mins: m } : e; };
function setsFor(id: string, plan: string, sets?: number, reps = 0, nth?: number): Entry {
  const was = lastTime(id, undefined, plan)?.entry.sets ?? [], own = nth === undefined ? undefined : lastEntries(id, plan)[nth]?.sets.filter((s) => s.done && s.reps > 0), last = own?.length ? own : was, fresh = (s: WorkSet): WorkSet => ({ kg: s.kg, reps: s.reps, done: false, ...(s.drop ? { drop: true } : {}), ...(s.warm ? { warm: true } : {}) });
  const warm = last.filter((s) => s.warm).map(fresh);
  // a set and the drops taken straight after it go together, and only the set counts toward how many were asked for
  const work: WorkSet[][] = [];
  for (const s of last) if (!s.warm) { if (s.drop && work.length) work.at(-1)!.push(s); else work.push([s]); }
  if (!work.length) return { exerciseId: id, sets: Array.from({ length: Math.max(1, sets ?? 3) }, () => ({ kg: 0, reps, done: false })) };
  return { exerciseId: id, sets: [...warm, ...Array.from({ length: Math.max(1, sets ?? work.length) }, (_, i) => (work[i] ?? [work.at(-1)![0]]).map(fresh)).flat()] };
}
/** With a start it is written down afterwards: no timer, and no length made up from how long the typing took. */
const begin = (name: string, entries: () => Entry[], start: string | undefined = settings.value.logging === 'after' ? now() : undefined) => {
  const go2 = () => { setDraft(null); setDraft({ id: uid(), updatedAt: 0, name, ...(start ? { start, past: true } : { start: now(), begun: Date.now() }), entries: entries() }); go('workout'); };
  if (draft.value) ask({ title: 'You have a workout open', body: `${draft.value.name} has not been finished. Starting another throws it away.`, yes: 'Throw it away', danger: true, run: go2 }); else go2();
};
export const startWorkout = (r?: Routine, start?: string) => begin(r?.name ?? 'Workout', () => r?.items.map((i) => ({ ...entryFor(i.exerciseId, r.name, i.sets, i.reps), ...(i.link ? { link: true } : {}) })) ?? [], start);
/** The same lifts, set for set, with the latest numbers for each. */
export const repeatWorkout = (w: Workout) => begin(w.name, () => w.entries.map((e, i) => ({ ...entryFor(e.exerciseId, w.name, e.sets.filter((s) => isWork(s) && !s.drop).length || undefined, 0, w.entries.filter((x) => x.exerciseId === e.exerciseId).length > 1 ? w.entries.slice(0, i).filter((x) => x.exerciseId === e.exerciseId).length : undefined), ...(e.link ? { link: true } : {}) })));
/** The one after the workout done last, going round. */
export function nextRoutine(): Routine | null {
  const rs = data.value.routines.filter((r) => !r.deleted).sort((a, b) => a.order - b.order);
  if (!rs.length) return null;
  const names = new Set(rs.map((r) => r.name)), mine = data.value.workouts.filter((w) => !w.deleted && names.has(w.name)).sort((a, b) => a.start.localeCompare(b.start)), last = mine.at(-1);
  // the same one on this weekday week after week is a plan, and one missed workout does not shift it
  const t = day.value, same = [7, 14, 21, 28].map((n) => mine.findLast((w) => w.start.slice(0, 10) === addDays(t, -n))?.name).filter(Boolean);
  if (same.length > 1 && new Set(same).size === 1 && last!.start.slice(0, 10) !== t) return rs.find((r) => r.name === same[0])!;
  return rs[(rs.findIndex((r) => r.name === last?.name) + 1) % rs.length];
}
const clockText = (s: number) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
export const setText = (s: Pick<WorkSet, 'kg' | 'reps' | 'missed'>, ex: Exercise, unit = false) => {
  const u = settings.value.weightUnit, w = `${showKg(s.kg, u)}${unit ? ` ${u}` : ''}`;
  if (s.missed) return `${s.kg ? w : 'Body only'}, missed`;
  if (ex.kind === 'time') return `${s.kg ? `${w}, ` : ''}${clockText(s.reps)}`;
  if (ex.kind === 'bodyweight') return `${s.kg ? `+${w} × ` : ''}${s.reps}${s.kg ? '' : ' reps'}`;
  if (ex.kind === 'assisted') return `−${w} × ${s.reps}`;
  return `${w} × ${s.reps}`;
};

/** "168 reps at 90 lb, in 20 min" */
export const sayTotal = (t: Total, ex: Exercise) => { const u = settings.value.weightUnit; return `${num(t.reps, 0)} reps${t.kg ? ` ${ex.kind === 'weight' ? 'at' : ex.kind === 'assisted' ? 'with help of' : 'with'} ${withKg(t.kg, u)}` : ''}${t.mins ? ` in ${num(t.mins, 1)} min` : ''}`; };
export const moreText = (a: Total, b: Total) => (a.reps === b.reps ? 'Same total' : `${num(Math.abs(a.reps - b.reps), 0)} ${a.reps > b.reps ? 'more' : 'fewer'}`);

let ac: AudioContext | null = null;
/** Phones only allow sound after a tap, so the tap that starts the rest opens the way for it. */
const wakeSound = () => { if (!settings.value.restSound) return; try { ac ??= new AudioContext(); void ac.resume(); } catch { ac = null; } };
function ring() {
  if (!settings.value.restSound) return;
  try { navigator.vibrate?.([200, 90, 200]); } catch { /* not allowed here */ }
  if (!ac) return;
  // iPhones pause sound while another app is in front and do not always start it again
  if (ac.state !== 'running') { const c = ac; void c.suspend().catch(() => {}).then(() => c.resume()).then(() => { if (c.state === 'running') beep(c); }, () => {}); return; }
  beep(ac);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && ac && rest.value) void ac.resume().catch(() => {}); });
function beep(ac: AudioContext) {
  for (const [at, hz] of [[0, 660], [0.18, 880]]) {
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at;
    o.frequency.value = hz; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.18);
  }
}
const RIR = [{ v: '', l: '–' }, { v: '0', l: '0' }, { v: '1', l: '1' }, { v: '2', l: '2' }, { v: '3', l: '3' }, { v: '4', l: '4' }, { v: '5', l: '5+' }];

export function ExercisePicker({ onPick, onClose, skip = [], title = 'Add exercise' }: { title?: string; onPick: (id: string) => void; onClose: () => void; skip?: string[] }) {
  const [q, setQ] = useState('');
  const [neu, setNeu] = useState<{ name: string; area: string; kind: LiftKind } | null>(null);
  const used = useMemo(() => { const m = new Map<string, number>(); for (const w of data.value.workouts) if (!w.deleted) for (const e of w.entries) m.set(e.exerciseId, (m.get(e.exerciseId) ?? 0) + 1); return m; }, []);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = data.value.exercises.filter((e) => !e.deleted && !skip.includes(e.id) && words.every((w) => `${e.name} ${partOf(e)} ${['Biceps', 'Triceps', 'Forearms'].includes(partOf(e)) ? 'arms' : ''} ${otherNames(e.id)}`.toLowerCase().includes(w))).sort((a, b) => (used.get(b.id) ?? 0) - (used.get(a.id) ?? 0) || a.name.localeCompare(b.name));
  if (neu) {
    const dup = data.value.exercises.some((e) => !e.deleted && e.name.trim().toLowerCase() === neu.name.trim().toLowerCase());
    return (
      <Sheet title="New exercise" onClose={onClose} foot={<button type="button" class="btn" disabled={!neu.name.trim() || dup} onClick={async () => { const e: Exercise = { id: uid(), updatedAt: 0, name: neu.name.trim(), area: neu.area || partFromName(neu.name) || 'Other', ...(neu.area ? { filed: true } : {}), kind: neu.kind, ...(neu.kind === 'bodyweight' || neu.kind === 'assisted' ? { share: 1 } : {}) }; if (await put('exercises', e)) onPick(e.id); }}>Add exercise</button>}>
        <Field label="Name" error={dup ? 'You already have one with that name.' : null}>{(id, h) => <input id={id} aria-describedby={h} value={neu.name} onInput={(e) => setNeu({ ...neu, name: e.currentTarget.value })} />}</Field>
        <Field label="Area">{(id) => <select id={id} value={neu.area || partFromName(neu.name) || 'Other'} onChange={(e) => setNeu({ ...neu, area: e.currentTarget.value })}>{AREAS.map((a) => <option key={a}>{a}</option>)}</select>}</Field>
        <Seg label="What moves" value={neu.kind} onChange={(k) => setNeu({ ...neu, kind: k })} options={[{ v: 'weight', l: 'A weight' }, { v: 'bodyweight', l: 'Your body' }, { v: 'assisted', l: 'With help' }, { v: 'time', l: 'A hold' }]} />
        <p class="hint">{neu.kind === 'time' ? 'Counted in seconds. A hold has no one-rep max, so it stays in your log and out of your strength line.' : neu.kind === 'weight' ? 'A bar, dumbbells, a machine or a cable.' : 'Your weight that day counts as part of the load.'}</p>
      </Sheet>
    );
  }
  return (
    <Sheet title={title} onClose={onClose}>
      <input class="search" type="search" placeholder="Search" aria-label="Search exercises" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
      <ul class="rows pick">{hits.slice(0, 80).map((e) => <li key={e.id}><button type="button" class="line" onClick={() => onPick(e.id)}><Body area={partOf(e)} /><span class="grow"><b>{e.name}</b><small>{partOf(e)}{used.get(e.id) ? `, ${used.get(e.id)} ${used.get(e.id) === 1 ? 'session' : 'sessions'}` : ''}</small></span><Icon n="plus" size={18} /></button></li>)}</ul>
      {!hits.length && <p class="empty">Nothing called “{q}”.</p>}
      <button type="button" class="btn ghost wide" onClick={() => setNeu({ name: q, area: '', kind: 'weight' })}>Make a new exercise</button>
    </Sheet>
  );
}

/** One box per lift, or per superset, so lifts done together stay together when they sit in two columns. */
const inGroups = (es: Entry[], draw: (e: Entry, i: number) => ComponentChildren) => {
  const boxes: { key: string; in: ComponentChildren[] }[] = [];
  es.forEach((e, i) => { if (!i || !es[i - 1].link) boxes.push({ key: `${e.exerciseId}-${i}`, in: [] }); boxes.at(-1)!.in.push(draw(e, i)); });
  return boxes.map((b) => <div key={b.key}>{b.in}</div>);
};
/** The set to do after this one: the other half of a superset first, then the same lift, then the next with sets left. */
export function upNext(es: Entry[], on: number | null): [number, number] | null {
  // a warm-up left unticked is behind you once a working set of that lift is done
  const open = (i: number) => { const under = es[i].sets.some((s) => s.done && !s.warm); return es[i].sets.findIndex((s) => !s.done && !(s.warm && under)); }, n = (i: number) => es[i].sets.filter((s) => s.done && !s.warm).length;
  const from = on !== null && es[on] ? on : 0, [a, b] = es.length ? group(es, from) : [0, -1];
  const near = es.map((_, i) => i).filter((i) => i >= a && i <= b && open(i) >= 0).sort((x, y) => n(x) - n(y) || x - y);
  const i = near[0] ?? es.findIndex((_, k) => k > b && open(k) >= 0), hit = i >= 0 ? i : es.findIndex((_, k) => open(k) >= 0);
  return hit >= 0 ? [hit, open(hit)] : null;
}
/** The phone would lock before a long rest is up and nothing here can ring a locked phone, so the screen stays on for the rest and no longer. */
function useAwake(on: boolean) {
  useEffect(() => {
    if (!on || !navigator.wakeLock) return;
    let lock: WakeLockSentinel | null = null, done = false;
    const hold = () => { if (!document.hidden && !done) navigator.wakeLock.request('screen').then((l) => { if (done) void l.release(); else lock = l; }, () => { /* low battery, or not allowed */ }); };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => { done = true; document.removeEventListener('visibilitychange', hold); void lock?.release(); };
  }, [on]);
}
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
function RestBar({ w, onFinish }: { w: Workout; onFinish: () => void }) {
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 500); return () => clearInterval(i); }, []);
  const r = rest.value, leftS = r ? Math.ceil((r.until - Date.now()) / 1000) : 0;
  useAwake(leftS > 0 && settings.value.restAwake);
  if (!r) return null;
  if (leftS <= 0 && !r.rung) { r.rung = true; r.missed = leftS <= -5 || document.hidden; if (leftS > -5) ring(); }
  if (leftS < (r.missed ? -900 : -20)) { rest.value = null; return null; }
  const next = upNext(w.entries, lastOn.value), s = next && w.entries[next[0]].sets[next[1]], ex = next && exById(w.entries[next[0]].exerciseId);
  return (
    <div ref={barHeight} class={`restbar${leftS <= 0 ? ' up' : ''}`} role="timer"><i style={{ width: `${Math.max(0, (leftS / r.total) * 100)}%` }} /><span>{leftS > 0 ? `Rest ${clock(leftS)}` : r.missed && leftS < -5 ? `Rest ended ${clock(-leftS)} ago` : 'Rest is up'}</span><span class="sr" role="status">{leftS <= 0 ? 'Rest is up' : ''}</span>
      <button type="button" onClick={() => { rest.value = { until: Math.max(Date.now(), r.until) + 30_000, total: r.total + 30 }; }}>+30 s</button><button type="button" onClick={() => { rest.value = null; if (next) { show(...next); toTick(...next); } }}>Skip</button>
      {next ? <button type="button" class="nextset" onClick={() => show(...next)}>Next: {ex!.name}{s!.kg || s!.reps ? `, ${s!.warm ? 'warm-up ' : ''}${setText(s!, ex!)}` : ''}</button> : <button type="button" class="nextset" onClick={onFinish}>All sets done. Finish up</button>}</div>
  );
}

/** The run of back-to-back exercises this one belongs to, first and last position. */
function group(es: Entry[], i: number): [number, number] {
  let a = i, b = i;
  while (a > 0 && es[a - 1].link) a--;
  while (b < es.length - 1 && es[b].link) b++;
  return [a, b];
}
/** Done with a bar, a cable or a pair of dumbbells, so the name does not say what the number means. */
const PAIRS = new Set(['curl', 'hammer-curl', 'split-squat', 'lunge', 'lateral-raise', 'rear-delt', 'db-bench', 'db-press', 'db-incline']);
const RESTS: [number, string][] = [[0, 'No timer'], [30, '30 seconds'], [60, '1 minute'], [90, '1:30'], [120, '2 minutes'], [150, '2:30'], [180, '3 minutes'], [240, '4 minutes'], [300, '5 minutes']];

/** A decimal point missed, or a number typed in the wrong box: far over anything done on this lift before. */
const oddSet = (s: WorkSet, ex: Exercise): string | null => {
  const u = settings.value.weightUnit, before = lastTime(ex.id)?.entry.sets ?? [], most = Math.max(0, ...before.map((x) => x.kg));
  if (ex.kind !== 'time' && s.reps > 100) return `${s.reps} reps?`;
  if (ex.kind === 'time' && s.reps > 1800) return `${Math.round(s.reps / 60)} minutes?`;
  if (s.kg > 550 || (most > 0 && s.kg > most * 1.35 && s.kg - most > 14)) return `${withKg(s.kg, u)}?${most ? ` The most last time was ${withKg(most, u)}.` : ''}`;
  return null;
};
/** Once every working set of a lift is in: how its best one stands against last time. */
function done(e: Entry, ex: Exercise, last: ReturnType<typeof lastTime>): string {
  const mine = e.sets.filter((s) => !s.warm && !s.drop);
  if (!last || last.easy || !mine.length || mine.some((s) => !s.done)) return '';
  const score = (s: WorkSet) => (ex.kind === 'weight' ? e1rm(s.kg, s.reps) ?? 0 : ex.kind === 'assisted' ? s.reps - s.kg : s.reps + s.kg * 0.5), best = (xs: WorkSet[]) => xs.reduce((a, b) => (score(b) > score(a) ? b : a));
  const was = last.entry.sets.filter((s) => isWork(s) && !s.drop);
  if (!was.length) return '';
  const a = best(mine), b = best(was), on = fmtDay(last.day, day.value), u = settings.value.weightUnit, n = ex.kind === 'time' ? 'seconds' : 'reps';
  // against the heaviest of that day too: a single at more weight is not something this went over
  const most = Math.max(...was.map((s) => s.kg));
  if (ex.kind !== 'assisted' && a.kg > b.kg + 0.01 && a.reps >= b.reps) return a.kg > most + 0.01 ? `${withKg(a.kg - most, u)} over ${on}` : `Best set beats ${on}`;
  if (a.kg === b.kg && a.reps > b.reps) return `${a.reps - b.reps} more ${a.reps - b.reps === 1 ? n.slice(0, -1) : n} than ${on}`;
  if (a.kg === b.kg && a.reps === b.reps) return `Matched ${on}`;
  return '';
}

/** What the lifter's own rule makes of last time. Until the top is reached it says how far off it was. */
function AimLine({ e, ex, last, onUse }: { e: Entry; ex: Exercise; last: ReturnType<typeof lastTime>; onUse: (was: number, kg: number, reps: number) => void }) {
  const u = settings.value.weightUnit, a = last && nextAim(ex, last.tried, last, data.value.breaks, day.value, u);
  if (!a || !ex.rule) return null;
  const w = setText({ kg: a.kg, reps: a.reps }, ex, true), open = e.sets.filter((s) => !s.warm && !s.drop && !s.done && (!s.kg || Math.abs(s.kg - a.was) < 0.01 || Math.abs(s.kg - a.kg) < 0.01));
  if (!a.up) return <p class="hint">Your rule: {a.hit} of {a.of} {a.of === 1 ? 'set' : 'sets'} reached {ex.rule.hi} reps last time. All of them, and {ex.kind === 'assisted' ? 'the help comes down' : 'the weight goes up'}.</p>;
  const set = open.length > 0 && open.every((s) => Math.abs(s.kg - a.kg) < 0.01);
  return <p class="aim"><span>Your rule: every set reached {ex.rule.hi} reps, so {w} now.</span>{open.length > 0 && !set && <button type="button" class="link" onClick={() => onUse(a.was, a.kg, a.reps)}>Use {w}<span class="sr"> for {ex.name}</span></button>}</p>;
}
/** The reps so far against the whole of last time, for a lift scored by its session. */
function Tally({ es, e, ex, w, first, onMins }: { es: Entry[]; e: Entry; ex: Exercise; w: Workout; first: boolean; onMins: (v: number | null) => void }) {
  const d = data.value, all = useMemo(() => totalsOf(ex, d.workouts.filter((x) => x.id !== w.id), d.breaks), [d, ex, w.id]);
  const me = totalsOf(ex, [{ ...w, deleted: false, entries: es }], d.breaks)[0], next = e.sets.find((s) => !s.done && !s.warm);
  // before the first set is ticked, the weight waiting in it says what to compare with
  const like = me ?? (next ? { day: '', at: w.start, workoutId: w.id, easy: false, kg: next.kg, reps: 0, sets: e.sets.map((s) => s.reps), mins: e.mins ?? null } : null), was = like && before({ ...like, sets: e.sets.length > 1 ? [1, 1] : like.sets }, all);
  const gap = me && was ? me.reps - was.reps : 0;
  return <div class="tally">{first && <p role="status"><b>{me?.reps ?? 0}</b> {me?.reps === 1 ? 'rep' : 'reps'} so far{was ? gap > 0 ? <>, <b>{gap} more</b> than on {fmtDay(was.day, day.value)}</> : me && !gap ? `, level with ${fmtDay(was.day, day.value)}` : `. ${was.reps} on ${fmtDay(was.day, day.value)}` : ''}</p>}
    <label><span>All sets within</span><Num label={`Minutes for all sets of ${ex.name}`} value={e.mins ?? null} onChange={onMins} unit="min" /></label></div>;
}
/** How a lift is scored. A choice for any lift, and already made for swings. */
export function TotalField({ ex }: { ex: Exercise }) {
  const on = byTotal(ex);
  return <div class="bytotal"><Switch label="Score by total reps" hint="Every working rep of a session added up, against sessions at the same weight. For swings and sets against the clock. It stays out of your strength line." on={on} onChange={(v) => void put('exercises', { ...ex, total: v })} />
    {on && <Field label="Usual time for all its sets" hint="Used for sessions that do not say. Two totals are only compared when their times are about the same.">{(id) => <Num id={id} value={ex.mins ?? null} unit="min" onChange={(v) => { const x = { ...ex }; if (v && v > 0 && v <= 1440) x.mins = v; else delete x.mins; void put('exercises', x); }} />}</Field>}</div>;
}
/** Off until someone writes one. The app has no opinion on the numbers. */
export function RuleField({ ex }: { ex: Exercise }) {
  const u = settings.value.weightUnit, r = ex.rule, [f, setF] = useState<{ lo: number | null; hi: number | null; step: number | null } | null>(r ? { lo: r.lo, hi: r.hi, step: Number(fromKg(r.stepKg, u).toFixed(2)) } : null);
  const good = (x: typeof f) => !!x && !!x.lo && !!x.hi && x.lo <= x.hi && x.hi <= 100 && !!x.step && x.step > 0 && x.step <= 100;
  const save = (x: NonNullable<typeof f>) => { setF(x); if (good(x)) void put('exercises', { ...ex, rule: { lo: x.lo!, hi: x.hi!, stepKg: toKg(x.step!, u) } }); };
  if (!f) return <button type="button" class="btn ghost wide" onClick={() => setF({ lo: null, hi: null, step: null })}>Set your rule for adding weight</button>;
  return <div class="rule"><h3>Your rule for adding weight</h3><p class="hint">When every working set reaches the top reps, the next session offers {ex.kind === 'assisted' ? 'less help' : 'more weight'}, from the bottom reps. You choose the numbers, and whether to use it.</p>
    <div class="three"><Field label="From reps">{(id) => <Num id={id} int value={f.lo} onChange={(v) => save({ ...f, lo: v })} />}</Field><Field label="To reps">{(id) => <Num id={id} int value={f.hi} onChange={(v) => save({ ...f, hi: v })} />}</Field><Field label={ex.kind === 'assisted' ? 'Take off' : 'Then add'}>{(id) => <Num id={id} value={f.step} onChange={(v) => save({ ...f, step: v })} unit={u} />}</Field></div>
    {f.lo && f.hi && f.lo > f.hi ? <p class="check care">The first number is the lower one.</p> : null}
    <button type="button" class="link" onClick={() => { const x = { ...ex }; delete x.rule; setF(null); void put('exercises', x); }}>{r ? 'Remove the rule' : 'Never mind'}</button></div>;
}

export function WorkoutPage() {
  const w = draft.value;
  const [adding, setAdding] = useState(false);
  const [swap, setSwap] = useState<number | null>(null);
  const [menu, setMenu] = useState<number | null>(null);
  const [setAt, setSetAt] = useState<[number, number] | null>(null);
  const [details, setDetails] = useState(false);
  const [wrap, setWrap] = useState(false);
  const u = settings.value.weightUnit;
  if (!w) return <main><p class="empty">No workout open.</p><button type="button" class="btn" onClick={() => go('train')}>Go to training</button></main>;
  const saved = data.value.workouts.find((x) => x.id === w.id && !x.deleted);
  const upd = (p: Partial<Workout>) => setDraft({ ...w, ...p });
  const updEntry = (i: number, e: Entry) => upd({ entries: w.entries.map((x, k) => (k === i ? e : x)) });
  const updSet = (i: number, j: number, p: Partial<WorkSet>) => updEntry(i, { ...w.entries[i], sets: w.entries[i].sets.map((s, k) => (k === j ? { ...s, ...p } : s)) });
  /** puts one thing back into the workout as it is by then, so sets done since the tap are kept */
  const undoing = (f: (es: Entry[]) => Entry[]) => () => { const x = draft.value; if (x?.id === w.id) setDraft({ ...x, entries: f(x.entries) }); };
  const toKgField = (i: number, j: number) => document.querySelector<HTMLElement>(`[data-set="${i}-${j}"] .num input`)?.focus();
  const tickSet = (i: number, j: number, sure = false) => {
    const en = w.entries[i], s = en.sets[j], ex = exById(en.exerciseId);
    if (!s.done && !(s.reps > 0) && !s.missed) { toast(ex.kind === 'time' ? 'Enter the seconds first' : 'Enter the reps first. Missed it? Tap the set number'); return; }
    if (!s.done && !(s.kg > 0) && ex.kind === 'weight' && !sure) { if (barOf(ex, u) !== null) { toast('Enter the weight first'); return; } ask({ title: 'No weight on this set?', body: 'A set with nothing but your body is kept in your log. It joins your strength line once there is a weight.', yes: 'Body only', no: 'Add the weight', back: () => toKgField(i, j), run: () => tickSet(i, j, true) }); return; }
    const odd = !s.done && !sure ? oddSet(s, ex) : null;
    if (odd) { ask({ title: odd, body: 'Check for a missing decimal point, or reps and weight the wrong way round.', yes: 'That is right', no: 'Fix it', back: () => toKgField(i, j), run: () => tickSet(i, j, true) }); return; }
    // the next sets still showing last time's weight follow this one
    const was = lastTime(en.exerciseId, w.start, w.name)?.entry.sets.filter((x) => isWork(x) && !x.drop) ?? [], order = en.sets.filter((x) => !x.warm && !x.drop);
    const lastKg = (x: WorkSet) => (was.length ? was[Math.min(order.indexOf(x), was.length - 1)].kg : 0), moved = !s.warm && !s.drop && s.kg !== lastKg(s);
    // and on a lift with nothing behind it, the reps still empty do too
    const blank = (x: WorkSet) => !was.length && !x.reps && !x.done && !x.warm && !x.drop && !s.warm && !s.drop && s.reps > 0;
    const sets = en.sets.map((x, k) => (!s.done && k > j && blank(x) ? { ...x, reps: s.reps, kg: x.kg || s.kg } : k === j ? { ...x, done: !s.done } : s.done && k > j && !was.length && !x.done && !x.warm && !x.drop && x.kg === s.kg && x.reps === s.reps ? { ...x, kg: 0, reps: 0 } : !s.done && moved && k > j && !x.done && !x.warm && !x.drop && (!x.kg || (x.kg === lastKg(x) && lastKg(x) === lastKg(s))) ? { ...x, kg: s.kg } : x));
    updEntry(i, { ...en, sets });
    if (s.done || saved) return;
    lastOn.value = i;
    if (s.warm) return;
    // no rest inside a superset or before a drop set
    const [a, b] = group(w.entries, i), n = sets.filter((x) => x.done && !x.warm).length;
    const partner = w.entries.slice(a, b + 1).some((e, k) => a + k !== i && e.sets.filter((x) => x.done && !x.warm).length < n && e.sets.some((x) => !x.done));
    if (partner) { const x = upNext(w.entries.map((e, k) => (k === i ? { ...e, sets } : e)), i); if (x) show(...x); }
    const sec = w.past ? 0 : ex.restSec ?? settings.value.restSec;
    if (sec > 0 && !partner && upNext(w.entries.map((e, k) => (k === i ? { ...e, sets } : e)), i) && !(sets[j + 1]?.drop && !sets[j + 1].done)) { wakeSound(); rest.value = { until: Date.now() + sec * 1000, total: sec }; }
  };
  /** Enter goes weight, reps, done, and on to the next set. On a phone it stops at the tick, so no keyboard opens by itself. */
  const enter = (i: number, j: number) => {
    if (!w.entries[i].sets[j].done) tickSet(i, j);
    const es = draft.value?.entries ?? [];
    if (!atDesk() || !es[i]?.sets[j]?.done) { toTick(i, j); return; }
    const next = upNext(es, i);
    requestAnimationFrame(() => { if (document.querySelector('dialog[open]')) return; const to = next ? field(...next, exById(es[next[0]].exerciseId).kind === 'weight' ? 0 : 1) : document.querySelector<HTMLElement>('.finish'); to?.focus(); });
  };
  /** Up and down go to the same field of the set above or below, across lifts */
  const arrows = (e: KeyboardEvent) => {
    const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0, me = e.target as HTMLElement, row = me.closest<HTMLElement>('[data-set]');
    if (!by || !row || e.altKey || e.ctrlKey || e.metaKey || !(me instanceof HTMLInputElement || me.matches('.tickbox'))) return;
    const rows = [...document.querySelectorAll<HTMLElement>('[data-set]')], like = (r: HTMLElement) => [...r.querySelectorAll<HTMLElement>('input, .tickbox')], n = like(row).indexOf(me), to = rows[rows.indexOf(row) + by];
    if (to) { e.preventDefault(); like(to)[n]?.focus(); }
  };
  const move = (i: number, by: number) => {
    const old = w.entries, [a, b] = group(old, i), k = i + by, es = old.map((e) => ({ ...e }));
    if (k >= a && k <= b) {
      // inside a superset the lifts change places and the superset stays as it is
      const links = old.map((e) => e.link);
      [es[i], es[k]] = [es[k], es[i]];
      upd({ entries: es.map((e, n) => ({ ...e, link: links[n] })) });
      return;
    }
    // otherwise it leaves its own superset and steps over the whole of the next one
    if (i > a && i === b) delete es[i - 1].link;
    const [me] = es.splice(i, 1), [c, d] = group(old, k);
    delete me.link;
    es.splice(by < 0 ? c : d, 0, me);
    upd({ entries: es });
  };
  const lastFilled = w.entries.some((e) => lastTime(e.exerciseId, w.start, w.name));
  const usesRir = data.value.workouts.some((x) => !x.deleted && x.entries.some((e) => e.sets.some((s) => s.rir !== undefined)));
  const doneN = w.entries.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0), all = w.entries.reduce((n, e) => n + e.sets.length, 0);
  const some = w.entries.some((e) => e.sets.some((s) => s.reps > 0 || s.missed));
  const m = menu !== null ? w.entries[menu] : undefined, mx = m && exById(m.exerciseId);
  const ss = setAt && w.entries[setAt[0]]?.sets[setAt[1]];
  /** Nothing of it was in the log yet, so letting go of the draft is all it takes. Ticked sets ask first, and Undo brings back the lot. */
  const cancel = () => {
    const run = () => {
      const x = draft.value ?? w, r = rest.value;
      setDraft(null); rest.value = null; go('train');
      toast(saved ? 'Changes dropped' : 'Workout cancelled', () => { if (draft.value) { setTimeout(() => toast('You have another workout open. Finish or cancel it first')); return; } setDraft(x); rest.value = r; go('workout'); });
    };
    if (saved) ask({ title: 'Cancel these changes?', body: 'The workout stays in your log as it was before.', yes: 'Drop changes', no: 'Keep editing', danger: true, run });
    else if (doneN) ask({ title: 'Cancel this workout?', body: `${doneN === 1 ? 'The set you ticked goes' : `The ${doneN} sets you ticked go`} with it. Nothing is added to your log.`, yes: 'Cancel workout', no: 'Keep going', danger: true, run });
    else run();
  };
  /** a workout from the past has had its summary: a corrected number goes straight in, unless some sets were left unticked */
  const finish = () => { if (saved && doneN && !unticked(w)) void keep(tidy(w, saved, !!w.easy), w, saved); else setWrap(true); };
  return (
    <main class={`lifting${w.entries.length > 1 ? ' many' : ''}`} onKeyDown={arrows}>
      <header class="pagehead"><button type="button" class="icon" aria-label="Back, keep workout open" onClick={() => go('train')}><Icon n="back" /></button><div class="grow"><h1>{w.name}</h1><p>{saved || w.past ? (w.start.slice(0, 10) === day.value ? 'Today' : fmtDay(w.start, day.value)) : `Started ${w.start.slice(0, 10) === day.value ? '' : `${fmtDay(w.start, day.value)}, `}${fmtTime(w.start)}`}, {doneN} of {all} sets done</p></div><button type="button" class="link" onClick={cancel}>Cancel<span class="sr"> {saved ? 'these changes' : 'this workout'}</span></button><button type="button" class="icon" aria-label="Workout details" onClick={() => setDetails(true)}><Icon n="more" /></button></header>
      {w.easy && <p class="note">{w.deload ? 'Deload' : 'Easy session'}. It stays in your log and is left out of your strength line.</p>}
      {w.past && !saved && unticked(w) > 0 && <div class="note asdone"><p>{lastFilled ? 'Your last numbers are filled in. Change what was different first.' : 'Tick each set you did, or all of them at once.'}</p><button type="button" class="btn small" onClick={() => { const n = unticked(w), was = w.entries; upd({ entries: tickFilled(was) }); toast(`${n} ${n === 1 ? 'set' : 'sets'} ticked`, () => { const x = draft.value; if (x?.id === w.id) setDraft({ ...x, entries: x.entries.map((e, i) => (e.exerciseId === was[i]?.exerciseId ? { ...e, sets: e.sets.map((s, j) => (was[i].sets[j] && !was[i].sets[j].done ? { ...s, done: false } : s)) } : e)) }); }); }}>I did {unticked(w) === 1 ? 'it' : `all ${unticked(w)} sets`}</button></div>}
      <div class="wgrid">{inGroups(w.entries, (e, i) => {
        const ex = exById(e.exerciseId), last = lastTime(e.exerciseId, w.start, w.name), timed = ex.kind === 'time';
        const bar = barOf(ex, u), at = e.sets.reduce((m, s, k) => (s.done ? k : m), -1), nextSet = e.sets.find((s, k) => k > at && !s.done && s.kg > 0) ?? (e.sets.some((s) => !s.done && !s.warm) ? e.sets.find((s) => !s.done && !s.warm && s.kg > 0) : undefined), load = bar !== null && nextSet ? loadBar(Number(fromKg(nextSet.kg, u).toFixed(2)), bar, u) : null;
        const joined = i > 0 && !!w.entries[i - 1].link;
        let k = 0;
        return (
          <section class={`lift${joined ? ' joined' : ''}`} key={`${e.exerciseId}-${i}`}>
            {joined && <p class="super">Superset with {exById(w.entries[i - 1].exerciseId).name}</p>}
            <div class="bh"><h2>{ex.name}</h2><button type="button" class="icon" aria-label={`${ex.name} options`} onClick={() => setMenu(i)}><Icon n="more" /></button></div>
            {last && <p class="lasttime">{relDay(last.day, day.value).replace(/^./, (c) => c.toUpperCase())}{last.easy ? ' (easy)' : last.other ? ' in this workout' : ''}: {last.entry.sets.filter(isWork).slice(0, 6).map((s) => `${s.drop ? 'drop ' : ''}${setText(s, ex)}`).join(', ')}{last.entry.sets.filter(isWork).length > 6 ? ` and ${last.entry.sets.filter(isWork).length - 6} more` : ''}{ex.kind === 'weight' ? ` ${u}` : ''}{last.tried.some((s) => s.missed) ? `, ${last.tried.filter((s) => s.missed).length} missed` : ''}{last.entry.sets.at(-1)?.rir !== undefined ? `, ${last.entry.sets.at(-1)!.rir} to spare in the last one` : ''}{last.entry.note && e.note === undefined && <><br />{last.entry.note}</>}</p>}
            {e.note !== undefined && <input class="enote" aria-label={`Note on ${ex.name}`} placeholder="Seat height, grip, how it felt" value={e.note} onInput={(ev) => updEntry(i, { ...e, note: ev.currentTarget.value })} />}
            <div class={`sets${timed ? ' timed' : ''}`} role="group" aria-label={`${ex.name} sets`}>
              <div class="sethead" aria-hidden="true"><span>Set</span><span>{ex.kind === 'bodyweight' || timed ? `Added ${u}` : ex.kind === 'assisted' ? `Help ${u}` : /dumbbell|\bdb\b/i.test(ex.name) ? `${u} each` : u}</span><span>{timed ? 'Seconds' : 'Reps'}</span>{!timed && <span title="Reps you still had in you">Spare</span>}<span /></div>
              {e.sets.map((s, j) => { const n = s.missed ? 'X' : s.warm ? 'W' : s.drop ? 'D' : String(++k); const nm = `${ex.name} ${s.warm ? 'warm-up' : s.drop ? 'drop set' : 'set'} ${s.warm ? e.sets.slice(0, j + 1).filter((x) => x.warm).length : s.drop ? e.sets.slice(0, j + 1).filter((x) => x.drop).length : n}`; return (
                <div class={`set${s.done ? ' done' : ''}${s.warm ? ' warm' : ''}${s.drop ? ' drop' : ''}`} key={j} data-set={`${i}-${j}`}>
                  <button type="button" class="setno" aria-label={`${nm}, change kind or remove`} onClick={() => setSetAt([i, j])}>{n}</button>
                  <Num label={`${nm} weight`} onEnter={() => field(i, j, 1)?.focus()} value={s.kg ? Number(fromKg(s.kg, u).toFixed(2)) : ex.kind === 'weight' ? null : 0} keep onChange={(v) => updSet(i, j, { kg: toKg(v ?? 0, u) })} />
                  <Num label={`${nm} ${timed ? 'seconds' : 'reps'}`} onEnter={() => enter(i, j)} int value={s.reps || null} keep onChange={(v) => updSet(i, j, { reps: v ?? 0 })} />
                  {!timed && <select aria-label={`${nm} spare reps`} value={s.rir === undefined ? '' : String(Math.min(5, Math.round(s.rir)))} onChange={(ev) => updSet(i, j, { rir: ev.currentTarget.value === '' ? undefined : Number(ev.currentTarget.value) })}>{RIR.map((r) => <option key={r.v} value={r.v}>{r.l}</option>)}</select>}
                  <button type="button" class="tickbox" aria-pressed={s.done} aria-label={`${nm} done`} onClick={() => tickSet(i, j)}><Icon n="check" size={20} /></button>
                </div>); })}
            </div>
            {byTotal(ex) && <Tally es={w.entries} e={e} ex={ex} w={w} first={w.entries.findIndex((x) => x.exerciseId === e.exerciseId) === i} onMins={(v) => updEntry(i, { ...e, mins: v && v > 0 ? Math.min(v, 1440) : undefined })} />}
            {(() => { const x = byTotal(ex) ? '' : done(e, ex, last); return <p class="matched" role="status">{x && <><Icon n="check" size={16} />{x}</>}</p>; })()}
            {load && <p class="hint plates">{num(load.total, 2)} {u}: {load.side.length ? `${load.side.map((p) => num(p, 2)).join(' + ')} each side` : 'the empty bar'}{load.exact ? '' : `, the closest under ${num(fromKg(nextSet!.kg, u), 2)}`}</p>}
            {!saved && <AimLine e={e} ex={ex} last={last} onUse={(was, kg, reps) => updEntry(i, { ...e, sets: e.sets.map((s) => (s.done || s.warm || s.drop || (s.kg && Math.abs(s.kg - was) > 0.01) ? s : { ...s, kg, reps })) })} />}
            {!last && PAIRS.has(ex.id) && <p class="hint">With two dumbbells, write what one of them weighs, the same way every time.</p>}
            {i === 0 && !usesRir && !timed && !byTotal(ex) && <p class="hint">Spare: how many more reps you had in you, also called RIR. Optional. With it, an easy set is not mistaken for a weak one.</p>}
            {(() => { const had = last?.entry.sets.filter((s) => isWork(s) && !s.drop) ?? [], now2 = e.sets.filter((s) => !s.warm && !s.drop).length, more = had.length - now2; return !saved && more > 0 && w.entries.filter((x) => x.exerciseId === e.exerciseId).length === 1 && <button type="button" class="link" onClick={() => updEntry(i, { ...e, sets: [...e.sets, ...had.slice(now2).map((s) => ({ kg: s.kg, reps: s.reps, done: false }))] })}>Add the {more === 1 ? 'other set' : `${more} other sets`} from last time<span class="sr">, {ex.name}</span></button>; })()}
            <button type="button" class="link" onClick={() => { const p = e.sets.at(-1); updEntry(i, { ...e, sets: [...e.sets, { kg: p?.kg ?? 0, reps: p?.reps ?? 5, done: false }] }); }}>Add set<span class="sr"> to {ex.name}</span></button>
          </section>
        );
      })}</div>
      {w.entries.length > 0 && <p class="hint keys">By keyboard: Enter goes from weight to reps, ticks the set and moves to the next one. Up and down move between sets.</p>}
      {!w.entries.length && <div class="empty"><p>Add your first exercise. Next time, this workout remembers your numbers.</p></div>}
      <div class="stack"><button type="button" class="btn ghost wide" onClick={() => setAdding(true)}><Icon n="plus" size={18} />Add exercise</button><button type="button" class="btn wide finish" disabled={!some} onClick={finish}>{saved ? 'Save changes' : 'Finish workout'}</button></div>
      <button type="button" class="link bad cancel" onClick={cancel}>{saved ? 'Cancel these changes' : 'Cancel workout'}</button>
      <RestBar w={w} onFinish={finish} />
      {!rest.value && !saved && doneN > 0 && !upNext(w.entries, lastOn.value) && <div ref={barHeight} class="restbar up"><span>All sets done</span><button type="button" onClick={finish}>Finish up</button></div>}
      {adding && <ExercisePicker onClose={() => setAdding(false)} onPick={(id) => { upd({ entries: [...w.entries, entryFor(id, w.name)] }); setAdding(false); }} />}
      {swap !== null && w.entries[swap] && <ExercisePicker title={`Instead of ${exById(w.entries[swap].exerciseId).name}`} skip={[w.entries[swap].exerciseId]} onClose={() => setSwap(null)} onPick={(id) => {
        // sets already done were done on the other lift, whatever it was called here
        const old = w.entries, e = old[swap], next = e.sets.some((s) => s.done) ? { ...e, exerciseId: id } : { ...entryFor(id, w.name, e.sets.filter((s) => !s.warm && !s.drop).length, e.sets.at(-1)?.reps), ...(e.link ? { link: true } : {}) };
        updEntry(swap, next); setSwap(null); toast(`${exById(e.exerciseId).name} swapped`, undoing((es) => es.map((x, k) => (k === swap && x.exerciseId === id ? (x.sets.some((s) => s.done) ? { ...x, exerciseId: e.exerciseId } : { ...e, link: x.link }) : x))));
      }} />}
      {ss && setAt && (
        <Sheet title={ss.kg || ss.reps ? `${exById(w.entries[setAt[0]].exerciseId).name}, ${ss.kg || exById(w.entries[setAt[0]].exerciseId).kind !== 'weight' ? setText(ss, exById(w.entries[setAt[0]].exerciseId), true) : `${ss.reps} reps`}` : exById(w.entries[setAt[0]].exerciseId).name} onClose={() => setSetAt(null)} foot={<><button type="button" class="btn ghost" onClick={() => { const [i, j] = setAt, en = w.entries[i], gone = en.sets[j]; updEntry(i, { ...en, sets: en.sets.filter((_, k) => k !== j) }); setSetAt(null); toast('Set removed', undoing((es) => { const k = es[i]?.exerciseId === en.exerciseId ? i : es.findIndex((x) => x.exerciseId === en.exerciseId); return es.map((x, n) => (n === k ? { ...x, sets: [...x.sets.slice(0, j), gone, ...x.sets.slice(j)] } : x)); })); }}>Remove set</button><button type="button" class="btn" onClick={() => setSetAt(null)}>Done</button></>}>
          <Seg label="Kind of set" value={ss.missed ? 'miss' : ss.warm ? 'warm' : ss.drop ? 'drop' : 'work'} onChange={(v) => updSet(setAt[0], setAt[1], { warm: v === 'warm' || undefined, drop: v === 'drop' || undefined, missed: v === 'miss' || undefined, ...(v === 'miss' ? { reps: 0, rir: undefined, done: true } : ss.missed ? { done: false } : {}) })} options={[{ v: 'warm', l: 'Warm-up' }, { v: 'work', l: 'Working' }, { v: 'drop', l: 'Drop set' }, { v: 'miss', l: 'Missed' }]} />
          <p class="hint">{ss.missed ? 'Tried and not made. Kept in your log, never counted.' : ss.warm ? 'Kept in your log, never counted.' : ss.drop ? 'Straight after the set above it, no rest between.' : byTotal(exById(w.entries[setAt[0]].exerciseId)) ? 'Its reps count toward the total of the session.' : 'Counts toward your strength line.'}</p>
          {!ss.warm && <button type="button" class="btn ghost wide" onClick={() => { const old = w.entries, [i, j] = setAt; updEntry(i, { ...old[i], sets: [...old[i].sets.slice(0, j + 1), { kg: toKg(Math.round((fromKg(ss.kg, u) * 0.8) / 5) * 5, u), reps: ss.reps || 8, drop: true, done: false }, ...old[i].sets.slice(j + 1)] }); setSetAt(null); }}>Add a drop set after it</button>}
        </Sheet>)}
      {m && mx && menu !== null && (
        <Sheet live title={mx.name} onClose={() => setMenu(null)}>
          <div class="picks">
            <button type="button" class="btn ghost" onClick={() => { setSwap(menu); setMenu(null); }}>Swap exercise</button>
            <button type="button" class="btn ghost" onClick={() => { const at = m.sets.filter((s) => s.warm).length; updEntry(menu, { ...m, sets: [...m.sets.slice(0, at), { kg: 0, reps: m.sets[at]?.reps || 5, warm: true, done: false }, ...m.sets.slice(at)] }); setMenu(null); }}>Add warm-up</button>
            {menu < w.entries.length - 1 && <button type="button" class="btn ghost" onClick={() => { updEntry(menu, { ...m, link: m.link ? undefined : true }); setMenu(null); }}>{m.link ? 'Split from' : 'Superset with'} {exById(w.entries[menu + 1].exerciseId).name}</button>}
            {m.note === undefined && <button type="button" class="btn ghost" onClick={() => { updEntry(menu, { ...m, note: lastTime(m.exerciseId, w.start)?.entry.note ?? '' }); setMenu(null); }}>Add note</button>}
            <button type="button" class="btn ghost" disabled={menu === 0} onClick={() => { move(menu, -1); setMenu(null); }}>Move up</button><button type="button" class="btn ghost" disabled={menu === w.entries.length - 1} onClick={() => { move(menu, 1); setMenu(null); }}>Move down</button>
            <button type="button" class="btn ghost" onClick={() => { const id = m.exerciseId; setMenu(null); go(`lift/${id}`); }}>History</button>
          </div>
          <div class="two"><Field label="Rest after a set">{(id) => <select id={id} value={mx.restSec === undefined ? '' : String(mx.restSec)} onChange={(ev) => { const v = ev.currentTarget.value; const x = { ...mx }; if (v === '') delete x.restSec; else x.restSec = Number(v); void put('exercises', x); }}><option value="">As usual</option>{RESTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}</Field>
            {mx.kind === 'weight' && <Field label="Bar">{(id) => { const b = barOf(mx, u); return <select id={id} value={b === null ? '0' : String(b)} onChange={(ev) => void put('exercises', { ...mx, barKg: barKg(Number(ev.currentTarget.value), u) })}><option value="0">No bar</option>{[...new Set([...BARS[u], ...(b === null ? [] : [b])])].sort((x, y) => x - y).map((v) => <option key={v} value={v}>{v} {u}</option>)}</select>; }}</Field>}</div>
          {mx.kind !== 'time' && !byTotal(mx) && <RuleField ex={mx} />}
          {mx.kind !== 'time' && <TotalField ex={mx} />}
          <button type="button" class="link bad" onClick={() => { const old = w.entries, was = old[menu - 1]?.link, es = old.filter((_, k) => k !== menu).map((e) => ({ ...e })); if (menu > 0 && !m.link) delete es[menu - 1]?.link; upd({ entries: es }); setMenu(null); toast('Exercise removed', undoing((now2) => { const at = Math.min(menu, now2.length), back = [...now2.slice(0, at), m, ...now2.slice(at)]; return was && back[at - 1]?.exerciseId === old[menu - 1].exerciseId ? back.map((x, k) => (k === at - 1 ? { ...x, link: true } : x)) : back; })); }}>Remove exercise</button>
        </Sheet>)}
      {details && (
        <Sheet live title="Workout details" onClose={() => setDetails(false)} foot={<button type="button" class="btn" onClick={() => setDetails(false)}>Done</button>}>
          <Field label="Name">{(id) => <input id={id} value={w.name} onInput={(e) => upd({ name: e.currentTarget.value })} />}</Field>
          <Field label="Started">{(id) => <input id={id} type="datetime-local" max={now()} value={w.start} onChange={(e) => { const v = e.currentTarget.value.slice(0, 16); if (v && v <= now()) upd(moveStart(w, v, !!saved)); }} />}</Field>
          <Switch label="Easy session" hint="A planned light day, or one after a rough shot. Left out of your strength line." on={!!w.easy} onChange={(v) => upd({ easy: v || undefined })} />
          <Field label="Note">{(id) => <textarea id={id} rows={3} value={w.note ?? ''} onInput={(e) => upd({ note: e.currentTarget.value || undefined })} />}</Field>
          <button type="button" class="btn danger wide" onClick={() => { setDetails(false); cancel(); }}>{saved ? 'Cancel these changes' : 'Cancel workout'}</button>
        </Sheet>)}
      {wrap && <WrapUp w={w} onClose={() => setWrap(false)} />}
    </main>
  );
}

/** What was bad enough that day or the day before to show in a workout, in words. */
export const roughDay = (on: string): string | null => {
  for (const n of [0, -1]) { const b = data.value.body.find((x) => !x.deleted && x.id === addDays(on, n)), e = Object.entries(b?.effects ?? {}).filter(([, v]) => v >= 2).sort((x, y) => y[1] - x[1])[0]; if (e) return `${effectName(e[0]).toLowerCase()} ${n ? (on === day.value ? 'yesterday' : 'the day before') : on === day.value ? 'today' : 'that day'}`; }
  return null;
};
const unticked = (w: Workout) => w.entries.reduce((n, e) => n + e.sets.filter((s) => !s.done && !s.warm && s.reps > 0 && (s.kg > 0 || exById(e.exerciseId).kind !== 'weight')).length, 0);
const tickFilled = (es: Entry[]): Entry[] => es.map((e) => ({ ...e, sets: e.sets.map((s) => (s.reps > 0 && !s.warm && (s.kg > 0 || exById(e.exerciseId).kind !== 'weight') ? { ...s, done: true } : s)) }));
/** Another start. A finished workout keeps its length and moves as a whole; an open one set back a little is still going on, and one set back far was another day's. */
const moveStart = (w: Workout, v: string, saved: boolean): Partial<Workout> => {
  if (saved) return { start: v, ...(w.end ? { end: addHours(w.end, hoursBetween(w.start, v)) } : {}) };
  const h = hoursBetween(v, now());
  return h <= 6 && !w.past ? { start: v, begun: Date.now() - h * 3_600_000 } : { start: v, begun: undefined, past: true };
};
/** When it ended and how long it took. One left open overnight says neither. */
const took = (begun: number | undefined, past: boolean | undefined, w: Workout, old?: Workout): Pick<Workout, 'end' | 'mins'> => {
  if (old) return { end: w.end ?? old.end, mins: w.mins };
  if (past) return { end: undefined };
  // a workout opened by an earlier version carries only the time it says
  const mins = Math.round((begun ? (Date.now() - begun) / 3_600_000 : hoursBetween(w.start, now())) * 60);
  return mins < 0 || mins > 720 ? { end: undefined } : { end: now(), mins };
};
/** What goes into the log: the ticked sets, and no superset left pointing at a lift that is gone. */
const tidy = ({ begun, past, ...w }: Workout, old: Workout | undefined, easy: boolean): Workout => ({ ...w, /* taken off by hand stays off when the same file comes in again */ easy: easy || (old?.easy !== undefined ? false : undefined), deload: easy ? w.deload : undefined, ...took(begun, past, w, old), entries: w.entries.map((e) => ({ ...e, note: e.note?.trim() || undefined, sets: e.sets.filter((s) => s.done && (s.reps > 0 || s.missed)) })).map((e, i, all) => (e.link && !all[i + 1]?.sets.length ? { ...e, link: undefined } : e)).filter((e) => e.sets.length) });
async function keep(clean: Workout, w: Workout, before: Workout | undefined, then?: () => void) {
  if (!(await put('workouts', clean))) return;
  setDraft(null); rest.value = null; if (!before) justDone.value = clean.id; then?.(); go(`log/${clean.id}`);
  toast(before ? 'Changes saved' : 'Workout saved', async () => { if (draft.value) { setTimeout(() => toast('It stays saved. Finish the workout you have open, then edit it from your log')); return; } if (await (before ? put('workouts', before) : remove('workouts', clean.id))) { if (!draft.value) setDraft(w); go('workout'); } });
}
/** Shown before saving: what the session was, lift by lift, against last time. */
function WrapUp({ w, onClose }: { w: Workout; onClose: () => void }) {
  const d = data.value, u = settings.value.weightUnit, o = view.value;
  const old = d.workouts.find((x) => x.id === w.id && !x.deleted);
  const [asEasy, setEasy] = useState(!!w.easy), off = offOn(d.breaks, w.start.slice(0, 10)), easy = asEasy || !!off;
  const clean = tidy(w, old, asEasy);
  const map = useMemo(() => { const mine = new Set(clean.entries.map((e) => e.exerciseId)); return sessionMap(d.exercises.filter((x) => mine.has(x.id)), [...d.workouts.filter((x) => x.id !== w.id), clean], d.body, d.breaks); }, [d, w, easy]);
  const recs = easy ? [] : records(clean, d.exercises, map);
  const ids = [...new Set(clean.entries.map((e) => e.exerciseId))];
  const lines = ids.map((id) => {
    const ex = exById(id), all = map.get(ex.id) ?? [], me = all.find((s) => s.workoutId === w.id), aside = !off && !!offOn(d.breaks, clean.start.slice(0, 10), id), rd = me && !aside ? reading(me, all, o?.start ?? null) : null;
    const sets = clean.entries.filter((e) => e.exerciseId === id).flatMap((e) => e.sets.filter(isWork));
    const tot = byTotal(ex) ? totalsOf(ex, [...d.workouts.filter((x) => x.id !== w.id), clean], d.breaks) : [], mine = tot.find((t) => t.workoutId === w.id), was = mine && before(mine, tot);
    return { ex, me, mine, was, rd, aside, rec: recs.find((x) => x.exercise.id === ex.id), hold: ex.kind === 'time' && sets.length ? sets.reduce((a, b) => (b.reps > a.reps ? b : a)) : null };
  });
  const ready = unticked(w);
  const first = !old && !d.workouts.some((x) => !x.deleted);
  // sets that were really done, at a start that really was heavier
  const then = weightOn(clean.start.slice(0, 10), trend(weighIns(d.body))), past = !!o && clean.start.slice(0, 10) > addDays(o.start, 7);
  const lighter = past && o!.startKg && then && then < o!.startKg * 0.98 ? o!.startKg - then : null;
  const kept = lighter && !easy ? lines.filter(({ ex, me, rd }) => { const l = o!.strength.lifts.find((x) => x.exercise.id === ex.id); return me && !rd?.under && l?.base && !l.since && ex.kind !== 'assisted' && me.plain.kg >= l.base.kg - 0.01 && me.plain.reps >= l.base.reps; }).map(({ ex, me }) => { const b = o!.strength.lifts.find((x) => x.exercise.id === ex.id)!.base!; return { name: ex.name, more: me!.plain.kg - b.kg, reps: me!.plain.reps - b.reps }; }) : [];
  const read = easy ? [] : lines.map((l) => l.rd?.word).filter((x) => x && x !== 'apart'), many = (x: string) => read.filter((y) => y === x).length, tally = [many('up') && `${many('up')} up`, many('held') && `${many('held')} about the same`, many('under') && `${many('under')} under last time`].filter(Boolean).join(', ');
  const odd = clean.entries.flatMap((e) => e.sets.map((s) => oddSet(s, exById(e.exerciseId))).filter(Boolean).slice(0, 1).map((x) => `${exById(e.exerciseId).name}, ${x}`));
  const best = recs.filter((x) => x.kind !== 'pound for pound').length;
  // everything a long way down at once is a light day more often than a bad one
  const home = backFrom(d.breaks, clean.start.slice(0, 10)), rough = roughDay(clean.start.slice(0, 10)), light = !easy && !old && lines.filter((l) => l.rd?.ratio).length > 0 && lines.every((l) => !l.rd?.ratio || l.rd.ratio <= 0.85);
  const beat = best ? (best === 1 ? 'A personal best' : `${best} personal bests`) : old ? 'Save changes' : first ? 'Your first workout' : tally ? (many('held') === read.length ? (lines.some((l) => l.rd?.under) ? 'Workout done' : 'Level with last time') : tally) : 'Workout done';
  return (
    <Sheet title={!lines.length ? 'Nothing ticked yet' : !clean.entries.some((e) => e.sets.some(isWork)) ? (clean.entries.some((e) => e.sets.some((s) => s.missed)) ? 'Tried, and in your log' : 'Only warm-ups ticked') : beat} onClose={onClose} foot={<button type="button" class="btn" disabled={!lines.length} onClick={() => keep(clean, w, old, onClose)}>Save workout</button>}>
      {kept.length > 0 && <p class="win"><Icon n="star" size={18} /><span>{kept.map((x) => `${x.name}: ${x.more > 0.4 ? `${withKg(x.more, u)} over your start` : x.reps > 0 ? `${x.reps} more ${x.reps === 1 ? 'rep' : 'reps'} than at your start` : 'level with your start'}`).join(', ')}, with {withKg(lighter!, u, 0)} less of you.</span></p>}
      <ul class="rows">{lines.map(({ ex, me, mine, was, rd, rec, hold, aside }) => (
        <li key={ex.id} class="line"><span class="grow"><b>{ex.name}</b><small>{me ? `${old ? 'Best set' : clean.start.slice(0, 10) === day.value ? 'Today' : fmtDay(clean.start, day.value)} ${setText(me.best, ex, true)}` : hold ? `Longest ${setText(hold, ex, true)}` : mine ? `${sayTotal(mine, ex)}${was ? `. Last time ${was.reps}` : ''}` : ex.kind === 'weight' ? 'Warm-ups only' : 'Logged. A weigh-in lets it count'}{rd?.prev ? `. Last time ${setText(rd.prev.best, ex, true)}` : ''}{rd?.under && !easy ? `. That set was ${num(rd.under * 100, 0)}% under your start` : rec?.kind === 'pound for pound' && rd?.word !== 'under' ? '. Your best yet for your size' : ''}</small></span>
          {aside ? <span class="tag">Set aside</span> : mine ? (was && !easy ? <span class={`tag ${mine.reps > was.reps ? 'good' : mine.reps === was.reps ? 'held' : ''}`}>{moreText(mine, was)}</span> : null) : rd?.word === 'apart' && !easy && rd.prev && me!.plain.load > rd.prev.plain.load * 1.001 && !rec ? <span class="tag">More weight</span> : rd?.heaviest && rec?.kind !== 'strongest' && !easy ? <span class="tag good"><Icon n="star" size={14} />Heaviest yet</span> : rec && rec.kind !== 'pound for pound' ? <span class="tag good"><Icon n="star" size={14} />{rec.kind === 'strongest' ? 'Best ever' : 'Most for those reps'}</span> : !me ? null : !rd?.word ? <span class="tag">{(map.get(ex.id)?.length ?? 0) > 1 ? 'First in a while' : 'First one'}</span> : easy || rd.word === 'apart' ? null : <span class={`tag ${rd.word === 'under' || rd.under ? '' : 'held'}`}>{rd.word === 'up' ? 'Up' : rd.word === 'held' ? 'About the same' : 'Under last time'}</span>}</li>))}</ul>
      {!old && <details><summary>Did this at another time?</summary><Field label="Started">{(id) => <input id={id} type="datetime-local" max={now()} value={w.start} onChange={(e) => { const v = e.currentTarget.value.slice(0, 16); if (v && v <= now()) setDraft({ ...w, ...moveStart(w, v, false) }); }} />}</Field></details>}
      {light && <div class="note"><p>Much lighter than last time. If that was the plan, mark it easy and it stays out of your strength line.</p><button type="button" class="link" onClick={() => setEasy(true)}>It was planned, mark it easy</button></div>}
      {!light && !easy && !old && rough && !home && many('under') > many('up') && <div class="note"><p>You logged {rough}. A session after that says little about your strength. Mark it easy and it stays out of your line.</p><button type="button" class="link" onClick={() => setEasy(true)}>Mark it easy</button></div>}
      {!light && !easy && !old && home && many('under') > 0 && <p class="note">You were off for {days(home, day.value)} days until {fmtDay(home.to!, day.value)}, so a few lower sets are no surprise. No warning is made of them until {fmtDay(addDays(home.to!, SETTLE), day.value)}.</p>}
      {odd.length > 0 && <p class="check care" role="status">{odd.join(' ')} Check for a missing decimal point before you save.</p>}
      {first && <p>Do these again next time, with your numbers waiting. The first two sessions of a lift set its starting point.</p>}
      {ready > 0 && <div class="note"><p>{ready} filled-in {ready === 1 ? 'set is' : 'sets are'} not ticked, so {ready === 1 ? 'it' : 'they'} will not be saved.</p><button type="button" class="link" onClick={() => setDraft({ ...w, entries: tickFilled(w.entries) })}>I did {ready === 1 ? 'it' : 'them'}, tick {ready === 1 ? 'it' : 'them all'}</button></div>}
      {off ? <div class="note"><p>You have this day down as time off ({sayWhy(off)}), so the workout is kept and left out of your strength line.</p>{!off.to && w.start.slice(0, 10) === day.value && <button type="button" class="link" onClick={() => endBreak(off)}>I am back, count it</button>}</div>
        : <Switch label="Easy session" hint="A light day on purpose. Left out of your strength line." on={easy} onChange={setEasy} />}
    </Sheet>
  );
}
