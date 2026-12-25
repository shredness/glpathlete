import { signal } from '@preact/signals';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { fmtDay, fmtTime, now, relDay } from '../core/dates';
import { AREAS } from '../core/exercises';
import { against, isWork, records, sessionMap } from '../core/strength';
import type { Entry, Exercise, LiftKind, Routine, Workout, WorkSet } from '../core/types';
import { fromKg, showKg, toKg } from '../core/units';
import { data, day, loadDraft, put, remove, saveDraft, settings, uid, whenDraftChanges } from '../store';
import { ask, Field, Icon, Num, Seg, Sheet, Switch, toast } from './bits';
import { go } from './route';

export const draft = signal<Workout | null>(null);
const rest = signal<{ until: number; total: number } | null>(null);
let timer: ReturnType<typeof setTimeout> | undefined;
let unsaved = false;
const flush = () => { clearTimeout(timer); if (unsaved) { unsaved = false; void saveDraft(draft.value); } };
export async function bootDraft() { draft.value = await loadDraft(); whenDraftChanges((w) => { clearTimeout(timer); unsaved = false; draft.value = w; }); }
export function setDraft(w: Workout | null) {
  draft.value = w;
  clearTimeout(timer);
  unsaved = true;
  if (!w) flush(); else timer = setTimeout(flush, 60);
}
addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

export const exById = (id: string): Exercise => data.value.exercises.find((e) => e.id === id) ?? { id, name: 'Deleted exercise', area: 'Other', kind: 'weight', updatedAt: 0 };

/** The sets done last time, hard sessions first. */
export function lastSets(id: string, before?: string): { day: string; sets: WorkSet[]; easy?: boolean } | null {
  const ws = data.value.workouts.filter((w) => !w.deleted && w.id !== draft.value?.id && (!before || w.start < before) && w.entries.some((e) => e.exerciseId === id && e.sets.some(isWork))).sort((a, b) => b.start.localeCompare(a.start));
  const w = ws.find((x) => !x.easy) ?? ws[0];
  return w ? { day: w.start.slice(0, 10), easy: w.easy, sets: w.entries.filter((e) => e.exerciseId === id).flatMap((e) => e.sets.filter(isWork)) } : null;
}
function entryFor(id: string, sets: number, reps: number): Entry {
  const last = lastSets(id)?.sets ?? [];
  return { exerciseId: id, sets: Array.from({ length: Math.max(1, sets) }, (_, i) => ({ kg: last[Math.min(i, last.length - 1)]?.kg ?? 0, reps, done: false })) };
}
export function startWorkout(r?: Routine) {
  const go2 = () => { setDraft({ id: uid(), updatedAt: 0, name: r?.name ?? 'Workout', start: now(), entries: r ? r.items.map((i) => entryFor(i.exerciseId, i.sets, i.reps)) : [] }); go('workout'); };
  if (draft.value) ask({ title: 'You have a workout open', body: `${draft.value.name} has not been finished. Starting another throws it away.`, yes: 'Throw it away', danger: true, run: go2 }); else go2();
}
export const setText = (s: WorkSet, ex: Exercise) => {
  const u = settings.value.weightUnit;
  if (ex.kind === 'bodyweight') return `${s.kg ? `+${showKg(s.kg, u)} ` : ''}× ${s.reps}`;
  if (ex.kind === 'assisted') return `−${showKg(s.kg, u)} × ${s.reps}`;
  return `${showKg(s.kg, u)} × ${s.reps}`;
};
const RIR = [{ v: '', l: '–' }, { v: '0', l: '0' }, { v: '1', l: '1' }, { v: '2', l: '2' }, { v: '3', l: '3' }, { v: '4', l: '4' }, { v: '5', l: '5+' }];

export function ExercisePicker({ onPick, onClose, skip = [] }: { onPick: (id: string) => void; onClose: () => void; skip?: string[] }) {
  const [q, setQ] = useState('');
  const [neu, setNeu] = useState<{ name: string; area: string; kind: LiftKind } | null>(null);
  const used = useMemo(() => { const m = new Map<string, number>(); for (const w of data.value.workouts) if (!w.deleted) for (const e of w.entries) m.set(e.exerciseId, (m.get(e.exerciseId) ?? 0) + 1); return m; }, []);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = data.value.exercises.filter((e) => !e.deleted && !skip.includes(e.id) && words.every((w) => `${e.name} ${e.area}`.toLowerCase().includes(w))).sort((a, b) => (used.get(b.id) ?? 0) - (used.get(a.id) ?? 0) || a.name.localeCompare(b.name));
  if (neu) {
    const dup = data.value.exercises.some((e) => !e.deleted && e.name.trim().toLowerCase() === neu.name.trim().toLowerCase());
    return (
      <Sheet title="New exercise" onClose={onClose} foot={<button type="button" class="btn" disabled={!neu.name.trim() || dup} onClick={async () => { const e: Exercise = { id: uid(), updatedAt: 0, name: neu.name.trim(), area: neu.area, kind: neu.kind, ...(neu.kind !== 'weight' ? { share: 1 } : {}) }; if (await put('exercises', e)) onPick(e.id); }}>Add exercise</button>}>
        <Field label="Name" error={dup ? 'You already have one with that name.' : null}>{(id, h) => <input id={id} aria-describedby={h} value={neu.name} onInput={(e) => setNeu({ ...neu, name: e.currentTarget.value })} />}</Field>
        <Field label="Area">{(id) => <select id={id} value={neu.area} onChange={(e) => setNeu({ ...neu, area: e.currentTarget.value })}>{AREAS.map((a) => <option key={a}>{a}</option>)}</select>}</Field>
        <Seg label="What moves" value={neu.kind} onChange={(k) => setNeu({ ...neu, kind: k })} options={[{ v: 'weight', l: 'A weight' }, { v: 'bodyweight', l: 'Your body' }, { v: 'assisted', l: 'With assistance' }]} />
        <p class="hint">For bodyweight lifts, your weight that day counts as part of the load.</p>
      </Sheet>
    );
  }
  return (
    <Sheet title="Add exercise" onClose={onClose}>
      <input class="search" type="search" placeholder="Search" aria-label="Search exercises" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
      <ul class="rows pick">{hits.slice(0, 80).map((e) => <li key={e.id}><button type="button" class="line" onClick={() => onPick(e.id)}><span class="grow"><b>{e.name}</b><small>{e.area}{used.get(e.id) ? `, ${used.get(e.id)} sessions` : ''}</small></span><Icon n="plus" size={18} /></button></li>)}</ul>
      {!hits.length && <p class="empty">Nothing called “{q}”.</p>}
      <button type="button" class="btn ghost wide" onClick={() => setNeu({ name: q, area: 'Other', kind: 'weight' })}>Make a new exercise</button>
    </Sheet>
  );
}

function RestBar() {
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 500); return () => clearInterval(i); }, []);
  const r = rest.value;
  if (!r) return null;
  const leftS = Math.ceil((r.until - Date.now()) / 1000);
  if (leftS < -20) { rest.value = null; return null; }
  return (
    <div class={`restbar${leftS <= 0 ? ' up' : ''}`} role="timer"><i style={{ width: `${Math.max(0, (leftS / r.total) * 100)}%` }} /><span>{leftS > 0 ? `Rest ${Math.floor(leftS / 60)}:${String(leftS % 60).padStart(2, '0')}` : 'Rest is up'}</span>
      <button type="button" onClick={() => { rest.value = { until: Math.max(Date.now(), r.until) + 30_000, total: r.total + 30 }; }}>+30 s</button><button type="button" onClick={() => { rest.value = null; }}>Skip</button></div>
  );
}

export function WorkoutPage() {
  const w = draft.value;
  const [adding, setAdding] = useState(false);
  const [menu, setMenu] = useState<number | null>(null);
  const [details, setDetails] = useState(false);
  const [wrap, setWrap] = useState(false);
  const u = settings.value.weightUnit;
  if (!w) return <main><p class="empty">No workout open.</p><button type="button" class="btn" onClick={() => go('train')}>Go to training</button></main>;
  const saved = data.value.workouts.find((x) => x.id === w.id && !x.deleted);
  const upd = (p: Partial<Workout>) => setDraft({ ...w, ...p });
  const updEntry = (i: number, e: Entry) => upd({ entries: w.entries.map((x, k) => (k === i ? e : x)) });
  const updSet = (i: number, j: number, p: Partial<WorkSet>) => updEntry(i, { ...w.entries[i], sets: w.entries[i].sets.map((s, k) => (k === j ? { ...s, ...p } : s)) });
  const tickSet = (i: number, j: number) => {
    const s = w.entries[i].sets[j];
    if (!s.done && !(s.reps > 0)) { toast('Enter the reps first'); return; }
    if (!s.done && !(s.kg > 0) && exById(w.entries[i].exerciseId).kind === 'weight') { toast('Enter the weight first'); return; }
    // the next sets still showing the old weight follow this one
    const sets = w.entries[i].sets.map((x, k) => (k === j ? { ...x, done: !s.done } : !s.done && k > j && !x.done && !x.warm && !s.warm && x.kg === (lastKg(i, j) ?? x.kg) ? { ...x, kg: s.kg } : x));
    updEntry(i, { ...w.entries[i], sets });
    if (!s.done && !s.warm && !saved && settings.value.restSec > 0) rest.value = { until: Date.now() + settings.value.restSec * 1000, total: settings.value.restSec };
  };
  const lastKg = (i: number, j: number) => { const l = lastSets(w.entries[i].exerciseId)?.sets; return l?.length ? l[Math.min(j + 1, l.length - 1)].kg : undefined; };
  const usesRir = data.value.workouts.some((x) => !x.deleted && x.entries.some((e) => e.sets.some((s) => s.rir !== undefined)));
  const doneN = w.entries.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0), all = w.entries.reduce((n, e) => n + e.sets.length, 0);
  return (
    <main class="lifting">
      <header class="pagehead"><button type="button" class="icon" aria-label="Back, keep workout open" onClick={() => go('train')}><Icon n="back" /></button><div class="grow"><h1>{w.name}</h1><p>{saved ? fmtDay(w.start, day.value) : `Started ${fmtTime(w.start)}`}, {doneN} of {all} sets done</p></div><button type="button" class="icon" aria-label="Workout details" onClick={() => setDetails(true)}><Icon n="more" /></button></header>
      {w.easy && <p class="note">Easy session. It stays in your log and is left out of your strength line.</p>}
      {w.entries.map((e, i) => {
        const ex = exById(e.exerciseId), last = lastSets(e.exerciseId, w.start);
        let k = 0;
        return (
          <section class="lift" key={`${e.exerciseId}-${i}`}>
            <div class="bh"><h2>{ex.name}</h2><button type="button" class="icon" aria-label={`${ex.name} options`} onClick={() => setMenu(i)}><Icon n="more" /></button></div>
            {last && <p class="lasttime">{relDay(last.day, day.value).replace(/^./, (c) => c.toUpperCase())}{last.easy ? ' (easy)' : ''}: {last.sets.slice(0, 6).map((s) => setText(s, ex)).join(', ')}{ex.kind === 'weight' ? ` ${u}` : ''}{last.sets.at(-1)?.rir !== undefined ? `, ${last.sets.at(-1)!.rir} left in the last one` : ''}</p>}
            <div class="sets" role="group" aria-label={`${ex.name} sets`}>
              <div class="sethead" aria-hidden="true"><span>Set</span><span>{ex.kind === 'bodyweight' ? `Added ${u}` : ex.kind === 'assisted' ? `Help ${u}` : u}</span><span>Reps</span><span title="Reps left in the tank">Left</span><span /></div>
              {e.sets.map((s, j) => { const n = s.warm ? 'W' : String(++k); const nm = `${ex.name} set ${n}`; return (
                <div class={`set${s.done ? ' done' : ''}${s.warm ? ' warm' : ''}`} key={j}>
                  <button type="button" class="setno" aria-label={`${nm}: ${s.warm ? 'warm-up, tap for working set' : 'working set, tap for warm-up'}`} onClick={() => updSet(i, j, { warm: !s.warm })}>{n}</button>
                  <Num label={`${nm} weight`} value={s.kg ? Number(fromKg(s.kg, u).toFixed(2)) : ex.kind === 'weight' ? null : 0} onChange={(v) => updSet(i, j, { kg: toKg(v ?? 0, u) })} />
                  <Num label={`${nm} reps`} int value={s.reps || null} onChange={(v) => updSet(i, j, { reps: v ?? 0 })} />
                  <select aria-label={`${nm} reps left in the tank`} value={s.rir === undefined ? '' : String(Math.min(5, Math.round(s.rir)))} onChange={(ev) => updSet(i, j, { rir: ev.currentTarget.value === '' ? undefined : Number(ev.currentTarget.value) })}>{RIR.map((r) => <option key={r.v} value={r.v}>{r.l}</option>)}</select>
                  <button type="button" class="tickbox" aria-pressed={s.done} aria-label={`${nm} done`} onClick={() => tickSet(i, j)}><Icon n="check" size={20} /></button>
                </div>); })}
            </div>
            {i === 0 && !usesRir && <p class="hint">Left: how many more reps you had in you. Optional. With it, an easy set is not mistaken for a weak one.</p>}
            <button type="button" class="link" onClick={() => { const p = e.sets.at(-1); updEntry(i, { ...e, sets: [...e.sets, { kg: p?.kg ?? 0, reps: p?.reps ?? 5, done: false }] }); }}>Add set</button>
          </section>
        );
      })}
      {!w.entries.length && <div class="empty"><p>Add your first exercise. Next time, this workout remembers your numbers.</p></div>}
      <div class="stack"><button type="button" class="btn ghost wide" onClick={() => setAdding(true)}><Icon n="plus" size={18} />Add exercise</button><button type="button" class="btn wide" disabled={!doneN} onClick={() => setWrap(true)}>{saved ? 'Save changes' : 'Finish workout'}</button></div>
      <RestBar />
      {adding && <ExercisePicker onClose={() => setAdding(false)} onPick={(id) => { upd({ entries: [...w.entries, entryFor(id, 3, lastSets(id)?.sets[0]?.reps ?? 5)] }); setAdding(false); }} />}
      {menu !== null && w.entries[menu] && (
        <Sheet title={exById(w.entries[menu].exerciseId).name} onClose={() => setMenu(null)}>
          <div class="stack">
            <button type="button" class="btn ghost wide" disabled={menu === 0} onClick={() => { const a = [...w.entries]; [a[menu - 1], a[menu]] = [a[menu], a[menu - 1]]; upd({ entries: a }); setMenu(null); }}>Move up</button>
            <button type="button" class="btn ghost wide" disabled={w.entries[menu].sets.length < 2} onClick={() => { updEntry(menu, { ...w.entries[menu], sets: w.entries[menu].sets.slice(0, -1) }); setMenu(null); }}>Remove last set</button>
            <button type="button" class="btn ghost wide" onClick={() => { const id = w.entries[menu].exerciseId; setMenu(null); go(`lift/${id}`); }}>See history</button>
            <button type="button" class="btn danger wide" onClick={() => { const old = w.entries; upd({ entries: w.entries.filter((_, k) => k !== menu) }); setMenu(null); toast('Exercise removed', () => draft.value && setDraft({ ...draft.value, entries: old })); }}>Remove exercise</button>
          </div>
        </Sheet>)}
      {details && (
        <Sheet title="Workout details" onClose={() => setDetails(false)} foot={<button type="button" class="btn" onClick={() => setDetails(false)}>Done</button>}>
          <Field label="Name">{(id) => <input id={id} value={w.name} onInput={(e) => upd({ name: e.currentTarget.value })} />}</Field>
          <Field label="Started">{(id) => <input id={id} type="datetime-local" max={now()} value={w.start} onChange={(e) => { const v = e.currentTarget.value.slice(0, 16); if (v && v <= now()) upd({ start: v, ...(w.end ? { end: v > w.end ? v : w.end } : {}) }); }} />}</Field>
          <Switch label="Easy session" hint="A planned light day, or one after a rough shot. Left out of your strength line." on={!!w.easy} onChange={(v) => upd({ easy: v || undefined })} />
          <Field label="Note">{(id) => <textarea id={id} rows={3} value={w.note ?? ''} onInput={(e) => upd({ note: e.currentTarget.value || undefined })} />}</Field>
          <button type="button" class="btn danger wide" onClick={() => { setDetails(false); ask({ title: saved ? 'Drop these changes?' : 'Throw this workout away?', body: saved ? 'The workout goes back to how it was saved.' : 'The sets you ticked will be gone.', yes: saved ? 'Drop changes' : 'Throw away', danger: true, run: () => { setDraft(null); rest.value = null; go('train'); } }); }}>{saved ? 'Drop changes' : 'Discard workout'}</button>
        </Sheet>)}
      {wrap && <WrapUp w={w} onClose={() => setWrap(false)} />}
    </main>
  );
}

/** Shown before saving: what the session was, lift by lift, against last time. */
function WrapUp({ w, onClose }: { w: Workout; onClose: () => void }) {
  const d = data.value, u = settings.value.weightUnit;
  const old = d.workouts.find((x) => x.id === w.id);
  const [easy, setEasy] = useState(!!w.easy);
  const clean: Workout = { ...w, easy: easy || undefined, end: old?.end ?? now(), entries: w.entries.map((e) => ({ ...e, sets: e.sets.filter((s) => s.done && s.reps > 0) })).filter((e) => e.sets.length) };
  const map = useMemo(() => sessionMap(d.exercises, [...d.workouts.filter((x) => x.id !== w.id), clean], d.body), [d, w, easy]);
  const recs = easy ? [] : records(clean, d.exercises, map);
  const lines = clean.entries.map((e) => {
    const ex = exById(e.exerciseId), all = map.get(ex.id) ?? [], me = all.find((s) => s.workoutId === w.id), prev = all.filter((s) => s.workoutId !== w.id && !s.easy && s.day <= (me?.day ?? '')).at(-1);
    const r = me && prev ? against(me, [prev], (xs) => xs[0]) : null;
    return { ex, me, prev, r, rec: recs.find((x) => x.exercise.id === ex.id) };
  });
  const undone = w.entries.reduce((n, e) => n + e.sets.filter((s) => !s.done).length, 0);
  return (
    <Sheet title={recs.length ? (recs.length === 1 ? 'A personal best' : `${recs.length} personal bests`) : old ? 'Save changes' : 'Good work'} onClose={onClose} foot={<button type="button" class="btn" onClick={async () => {
      const before = old; if (await put('workouts', clean)) { setDraft(null); rest.value = null; onClose(); go(`log/${clean.id}`); toast('Workout saved', () => (before ? put('workouts', before) : remove('workouts', clean.id))); }
    }}>Save workout</button>}>
      <ul class="rows">{lines.map(({ ex, me, prev, r, rec }) => (
        <li key={ex.id} class="line"><span class="grow"><b>{ex.name}</b><small>{me ? `Best set ${setText({ kg: me.best.kg, reps: me.best.reps, done: true }, ex)}${ex.kind === 'weight' ? ` ${u}` : ''}` : 'Logged'}{prev ? `. Last time ${setText({ kg: prev.best.kg, reps: prev.best.reps, done: true }, ex)}` : ''}</small></span>
          {rec ? <span class="tag good"><Icon n="star" size={14} />{rec.kind === 'strongest' ? 'Best ever' : 'Best for your size'}</span> : r === null ? <span class="tag">First one</span> : easy ? null : <span class={`tag ${r > 1.01 ? 'good' : ''}`}>{r > 1.01 ? 'Up' : r >= 0.97 ? 'Matched' : 'Lighter day'}</span>}</li>))}</ul>
      <p class="hint">Best sets are compared by the one-rep max they point to. Reps left in the tank count when both sessions logged them, and otherwise the smaller difference is shown.</p>
      <Switch label="Easy session" hint="Left out of your strength line." on={easy} onChange={setEasy} />
      {undone > 0 && <p class="hint">{undone} {undone === 1 ? 'set was' : 'sets were'} not ticked and will not be saved.</p>}
    </Sheet>
  );
}
