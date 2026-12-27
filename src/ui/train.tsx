import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { addDays, daysBetween, fmtDay, fmtTime, fmtWeekday, now } from '../core/dates';
import { weekOf } from '../core/volume';
import { trend, weighIns } from '../core/body';
import { NEXT } from '../core/notices';
import { byTotal, STARTERS } from '../core/exercises';
import { alike, before, reportTotal, totalsOf, type TotalReport } from '../core/totals';
import { baseline, evenly, HOLD, isWork, lighterBody, reading, RECENT_DAYS, records, reportLift, sessionsOf, weightOn, type LiftReport } from '../core/strength';
import type { Entry, Exercise, Routine, Workout, WorkSet } from '../core/types';
import { num, showDose, showKg, withKg } from '../core/units';
import { mainProtocol, turned, type Stretch, type Turn } from '../core/insight';
import { data, day, put, remove, save, settings, uid, view } from '../store';
import { Field, Body, Icon, Num, Seg, Sheet, toast } from './bits';
import { LineChart } from './charts';
import { ImportSheet } from './files';
import { doseBands } from './today';
import { Away } from './away';
import { partOf } from '../core/parts';
import { HelpField, PartField, Week } from './week';
import { Month } from './month';
import { backFrom, days, offOn, sayWhy } from '../core/breaks';
import { workOf, WORK_HOLD, type Work } from '../core/work';
import { arg, go } from './route';
import { draft, exById, moreText, sayTotal, TotalField, ExercisePicker, justDone, roughDay, nextRoutine, RuleField, repeatWorkout, setDraft, setText, startWorkout } from './workout';

export function Train() {
  const d = data.value;
  const [edit, setEdit] = useState<Routine | 'new' | null>(null);
  const [imp, setImp] = useState(false);
  const [shown, setShown] = useState(20);
  const routines = d.routines.filter((r) => !r.deleted).sort((a, b) => a.order - b.order);
  const log = useMemo(() => d.workouts.filter((w) => !w.deleted).sort((a, b) => b.start.localeCompare(a.start)), [d.workouts]);
  const next = nextRoutine()?.id, last = !draft.value && log.length && !routines.some((r) => r.name === log[0].name) ? log[0] : null;
  const [past, setPast] = useState(false), mode = settings.value.logging, verb = mode === 'after' ? 'Log' : 'Start';
  const [how, setHow] = useState<'list' | 'month'>('list');
  const stars = useMemo(() => new Map(view.value ? log.slice(0, shown).filter((w) => !w.easy && !offOn(d.breaks, w.start.slice(0, 10))).map((w) => [w.id, records(w, d.exercises, view.value!.map).filter((r) => r.kind !== 'pound for pound').map((r) => r.exercise.id)]) : []), [log, shown]);
  // titles that came in with an import, or that keep coming back, and are not among your workouts yet
  const known = new Set(routines.map((r) => r.name.toLowerCase()));
  const titles = useMemo(() => { const m = new Map<string, Workout[]>(); for (const w of log) if (w.entries.length > 1 && w.start.slice(0, 10) > addDays(day.value, -120)) m.set(w.name, [...(m.get(w.name) ?? []), w]); /* oldest of the last round first, so the one after your last workout comes up next */ return [...m].filter(([n, ws]) => ws.length >= 3 && n !== 'Workout').slice(0, 8).reverse(); }, [log]).filter(([n]) => !known.has(n.toLowerCase()));
  const t = day.value, starts = settings.value.weekStart, week = weekOf(t, starts);
  const sayWeek = (x: string) => { const a = weekOf(x, starts); return a === week ? 'This week' : a === addDays(week, -7) ? 'Last week' : `Week of ${fmtDay(a, t)}`; };
  const weeks: [string, Workout[]][] = [];
  for (const w of log.slice(0, shown)) { const k = sayWeek(w.start.slice(0, 10)); if (weeks.at(-1)?.[0] === k) weeks.at(-1)![1].push(w); else weeks.push([k, [w]]); }
  return (
    <main>
      <div class="pagetitle"><h1>Train</h1></div>
      {draft.value && <button type="button" class="btn wide" onClick={() => go('workout')}>Continue {draft.value.name}</button>}
      {mode === 'app' && log.length > 0 && <div class="fromapp"><button type="button" class={`btn${draft.value ? ' ghost' : ''}`} onClick={() => setImp(true)}>Import workouts</button><p class="hint">Bring the whole file each time. What is already here is not added twice.</p></div>}
      <div class="cols">
        <div><section class="block"><div class="bh"><h2>Your workouts</h2><button type="button" class="link" onClick={() => setEdit('new')}>New</button></div>
          {routines.length > 0 && <ul class="rows">{routines.map((r) => <li key={r.id} class="line"><button type="button" class="grow plain" onClick={() => setEdit(r)}><b>{r.name}</b><small>{r.items.map((i) => exById(i.exerciseId).name).join(', ')}</small></button><button type="button" class={`btn small${r.id === next && mode !== 'app' ? '' : ' ghost'}`} onClick={() => startWorkout(r)}>{verb}<span class="sr"> {r.name}</span></button></li>)}</ul>}
          {last && <button type="button" class={`btn wide${mode === 'app' ? ' ghost' : ''}`} onClick={() => repeatWorkout(last)}>{mode === 'after' ? 'Log again' : 'Repeat last'}: {liftNames(last)}</button>}
          {!routines.length && <Starters shut={log.length > 0}>{STARTERS.map((s) => <button type="button" key={s.name} class="line boxed" onClick={async () => { if (await save(s.routines.map((r, i) => ({ c: 'routines' as const, r: { ...r, id: uid(), order: i, updatedAt: 0 } })))) toast(`${s.name} added`); }}><span class="grow"><b>{s.name}</b><small>{s.blurb}. {s.routines.map((r) => r.name).join(', ')}.</small></span><Icon n="plus" size={18} /></button>)}</Starters>}
          {titles.length > 0 && <div class="note"><p>From your log: {titles.map(([n]) => n).join(', ')}. Keep {titles.length === 1 ? 'it' : 'them'} here to start with your last numbers filled in.</p><button type="button" class="link" onClick={async () => { const rs = titles.map(([, ws], i) => routineFrom(ws[0], routines.length + i)); if (await save(rs.map((r) => ({ c: 'routines' as const, r })))) toast(`${rs.length} ${rs.length === 1 ? 'workout' : 'workouts'} added`, () => save(rs.map((r) => ({ c: 'routines' as const, r: { ...r, deleted: true } })))); }}>Add {titles.length === 1 ? 'it' : `all ${titles.length}`}</button></div>}
          <button type="button" class="btn ghost wide" onClick={() => startWorkout()}>{mode === 'after' ? 'Log something else' : 'Start an empty workout'}</button>
        </section><Week /><Away /></div>
        <section class="block"><div class="bh"><h2>Log</h2>{log.length > 0 && <button type="button" class="link" onClick={() => setImp(true)}>Import</button>}</div>
          <button type="button" class="link" onClick={() => setPast(true)}>Add a past workout</button>
          {!log.length && <div class="empty"><p>Bring your history from Hevy, Strong, Phoenix or Agon and your strength line starts with it already drawn.</p><button type="button" class="btn ghost" onClick={() => setImp(true)}>Import from another app</button></div>}
          {log.length > 0 && <Seg label="Show the log as" value={how} onChange={setHow} options={[{ v: 'list', l: 'List' }, { v: 'month', l: 'Month' }]} />}
          {how === 'month' && log.length > 0 ? <Month /> : <>{weeks.map(([k, ws]) => <div key={k} class="week"><h3>{k} <small>{ws.length} {ws.length === 1 ? 'workout' : 'workouts'}</small></h3><ul class="rows">{ws.map((w) => <li key={w.id}><button type="button" class="line" onClick={() => go(`log/${w.id}`)}><span class="when"><b>{fmtWeekday(w.start)}</b><small>{fmtDay(w.start, t)}</small></span><span class="grow"><b>{w.name}</b><small>{w.entries.slice(0, 2).map((e) => { const s = topSet(e); if (byTotal(exById(e.exerciseId))) return `${exById(e.exerciseId).name} ${e.sets.filter(isWork).reduce((n, x) => n + x.reps, 0)}\u00a0reps`; return `${exById(e.exerciseId).name}${s ? ` ${setText(s, exById(e.exerciseId)).replace(/ /g, '\u00a0')}` : ''}`; }).join(', ')}{w.entries.length > 2 ? `, and ${w.entries.length - 2} more` : ''}</small></span>{w.easy ? <span class="tag">{w.deload ? 'Deload' : 'Easy'}</span> : stars.get(w.id)?.length ? <span class="tag good"><Icon n="star" size={14} />{stars.get(w.id)!.length}<span class="sr"> {stars.get(w.id)!.length === 1 ? 'personal best' : 'personal bests'}</span></span> : null}<Icon n="next" size={18} /></button></li>)}</ul></div>)}
          {log.length > shown && <button type="button" class="btn ghost wide" onClick={() => setShown(shown + 40)}>Show older</button>}</>}
        </section>
      </div>
      {edit && <RoutineSheet r={edit === 'new' ? null : edit} onClose={() => setEdit(null)} order={routines.length} />}
      {past && <PastSheet onClose={() => setPast(false)} />}
      {imp && <ImportSheet onClose={() => setImp(false)} />}
    </main>
  );
}

/** Ready-made plans are the way in for someone new, and in the way of someone who has their own. */
const Starters = ({ shut, children }: { shut: boolean; children: ComponentChildren }) => { const all = <div class="starters"><p>Pick a starting point and change it as you like, or build your own.</p>{children}</div>; return shut ? <details><summary>Ready-made plans</summary>{all}</details> : all; };
/** What a workout was, said by its lifts. */
export const liftNames = (w: Workout) => { const xs = [...new Set(w.entries.map((e) => exById(e.exerciseId).name))]; return `${xs.slice(0, 2).join(', ')}${xs.length > 2 ? ` and ${xs.length - 2} more` : ''}`; };
function PastSheet({ onClose }: { onClose: () => void }) {
  const [at, setAt] = useState(`${addDays(day.value, -1)}T18:00`), [which, setWhich] = useState(''), ok = !!at && at <= now() && at >= '1990', rs = data.value.routines.filter((r) => !r.deleted).sort((a, b) => a.order - b.order), r = rs.find((x) => x.id === which);
  return <Sheet title="Add a past workout" onClose={onClose} foot={<button type="button" class="btn" disabled={!ok} onClick={() => { onClose(); startWorkout(r, at); }}>{r ? 'Fill in the sets' : 'Choose the lifts'}</button>}><p>Pick when it was, then add the lifts and sets you remember. The rest timer stays off.</p><Field label="When" error={at && at > now() ? 'That is still to come.' : null}>{(id) => <input id={id} type="datetime-local" max={now()} value={at} onChange={(e) => setAt(e.currentTarget.value.slice(0, 16))} />}</Field>{rs.length > 0 && <Field label="Which workout">{(id) => <select id={id} value={which} onChange={(e) => setWhich(e.currentTarget.value)}><option value="">Another one</option>{rs.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</Field>}</Sheet>;
}
/** The heaviest set by what it points to; plain order for lifts without a one-rep max. */
export const topSet = (e: Entry): WorkSet | null => e.sets.filter(isWork).reduce<WorkSet | null>((m, s) => (!m || s.kg * (1 + s.reps / 30) > m.kg * (1 + m.reps / 30) || (s.kg === m.kg && s.reps > m.reps) ? s : m), null);
const routineFrom = (w: Workout, order: number): Routine => {
  const items: Routine['items'] = [];
  for (const e of w.entries) { const work = e.sets.filter((s) => isWork(s) && !s.drop); if (work.length && !items.some((i) => i.exerciseId === e.exerciseId)) items.push({ exerciseId: e.exerciseId, sets: work.length, reps: work[0].reps, ...(e.link ? { link: true } : {}) }); }
  return { id: uid(), updatedAt: 0, name: w.name, items, order };
};

function RoutineSheet({ r, onClose, order }: { r: Routine | null; onClose: () => void; order: number }) {
  const [f, setF] = useState<Routine>(r ?? { id: uid(), updatedAt: 0, name: '', items: [], order });
  const [pick, setPick] = useState(false);
  const above = r && data.value.routines.filter((x) => !x.deleted).sort((a, b) => a.order - b.order).filter((_, i, all) => all[i + 1]?.id === r.id)[0];
  if (pick) return <ExercisePicker skip={f.items.map((i) => i.exerciseId)} onClose={() => setPick(false)} onPick={(id) => { setF({ ...f, items: [...f.items, { exerciseId: id, sets: 3, reps: 8 }] }); setPick(false); }} />;
  const item = (i: number, p: Partial<Routine['items'][number]>) => setF({ ...f, items: f.items.map((x, k) => (k === i ? { ...x, ...p } : x)) });
  return (
    <Sheet title={r ? 'Edit workout' : 'New workout'} onClose={onClose} foot={<>{r && <button type="button" class="btn ghost" onClick={async () => { const u = await remove('routines', r.id); if (!u) return; onClose(); toast('Workout deleted', u); }}>Delete</button>}<button type="button" class="btn" disabled={!f.name.trim() || !f.items.length} onClick={async () => { if (await put('routines', { ...f, name: f.name.trim(), items: f.items.map((i) => ({ ...i, sets: Math.min(20, Math.max(1, i.sets)), reps: Math.min(exById(i.exerciseId).kind === 'time' ? 3600 : 100, Math.max(1, i.reps)) })) })) { onClose(); toast('Workout saved'); } }}>Save</button></>}>
      <Field label="Name">{(id) => <input id={id} value={f.name} placeholder="Upper, Leg day, Full body A" onInput={(e) => setF({ ...f, name: e.currentTarget.value })} />}</Field>
      <ul class="rows">{f.items.map((it, i) => { const n = exById(it.exerciseId).name; return <li key={it.exerciseId} class="ritem"><b>{n}</b><span class="rnum"><Num label={`${n} sets`} int value={it.sets} onChange={(v) => item(i, { sets: v ?? 1 })} unit="sets" /><Num label={`${n} reps`} int value={it.reps} onChange={(v) => item(i, { reps: v ?? 1 })} unit={exById(it.exerciseId).kind === 'time' ? 's' : 'reps'} />
        <button type="button" class="icon" disabled={i === 0} aria-label={`Move ${n} up`} onClick={() => { const a = [...f.items]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; /* a superset is the two places, not the lifts in them */ const links = f.items.map((x) => x.link); setF({ ...f, items: a.map((x, k) => ({ ...x, link: links[k] })) }); }}><Icon n="up" size={18} /></button><button type="button" class="icon" aria-label={`Remove ${n}`} onClick={() => setF({ ...f, items: f.items.map((x, k) => (k === i - 1 && !it.link ? { ...x, link: undefined } : x)).filter((_, k) => k !== i).map((x, k, a) => (k === a.length - 1 ? { ...x, link: undefined } : x)) })}><Icon n="x" size={18} /></button></span>{i < f.items.length - 1 && <label class="tick small"><input type="checkbox" checked={!!it.link} onChange={(ev) => item(i, { link: ev.currentTarget.checked || undefined })} />Superset with {exById(f.items[i + 1].exerciseId).name}</label>}</li>; })}</ul>
      <button type="button" class="btn ghost wide" onClick={() => setPick(true)}><Icon n="plus" size={18} />Add exercise</button>
      {r && above && <button type="button" class="link" onClick={async () => { const a = r.order, b = above.order; if (await save([{ c: 'routines', r: { ...r, order: a === b ? b - 0.5 : b } }, { c: 'routines', r: { ...above, order: a } }])) { onClose(); toast(`${r.name} now comes before ${above.name}`, () => save([{ c: 'routines', r }, { c: 'routines', r: above }])); } }}>Move it before {above.name}</button>}
    </Sheet>
  );
}

/** The column says "each", so a pair of dumbbells moved twice what is written. */
const hands = (name: string) => (/dumbbell|\bdb\b/i.test(name) && !/one|single|goblet|pullover/i.test(name) ? 2 : 1);
export function LogPage() {
  const w = data.value.workouts.find((x) => x.id === arg.value && !x.deleted);
  const u = settings.value.weightUnit;
  if (!w) return <main><p class="empty">That workout is no longer here.</p><button type="button" class="btn" onClick={() => go('train')}>Go to training</button></main>;
  const mins = w.mins ?? (w.end ? Math.round(((new Date(w.end).getTime() - new Date(w.start).getTime()) / 60000)) : 0);
  const vol = w.entries.reduce((n, e) => n + (exById(e.exerciseId).kind === 'weight' ? e.sets.filter(isWork).reduce((m, s) => m + s.kg * s.reps, 0) * hands(exById(e.exerciseId).name) : 0), 0);
  const off = offOn(data.value.breaks, w.start.slice(0, 10)), light = w.easy || !!off;
  const stars = !light && view.value ? records(w, data.value.exercises, view.value.map).filter((r) => r.kind !== 'pound for pound').map((r) => r.exercise.id) : [];
  const tags = new Map<string, [string, string]>();
  const totals = new Map(w.entries.map((e) => exById(e.exerciseId)).filter(byTotal).map((ex) => { const all = totalsOf(ex, data.value.workouts, data.value.breaks), me = all.find((x) => x.workoutId === w.id); return [ex.id, me ? { me, was: before(me, all) } : null]; }));
  if (!light && view.value) for (const id of new Set(w.entries.map((e) => e.exerciseId))) {
    const all = view.value.map.get(id) ?? [], me = all.find((s) => s.workoutId === w.id && !s.easy), r = me && reading(me, all, view.value.start);
    if (!r?.word || stars.includes(id)) continue;
    const low = r.under ? `this session ${num(r.under * 100, 0)}% under your start` : '';
    if (r.heaviest) tags.set(id, ['Heaviest yet', 'good']);
    else if (r.word !== 'apart') tags.set(id, r.word === 'up' ? [`Up on the time before${low && `, ${low}`}`, 'good'] : r.word === 'held' ? [low ? `Held on the time before, ${low}` : 'Held', low ? '' : 'held'] : [`Under the time before${low && `, and ${low}`}`, '']);
    else if (low) tags.set(id, [low.replace(/^t/, 'T'), '']);
  }
  const edit = (x: Workout) => { if (draft.value && draft.value.id !== x.id) { toast('Finish the workout you have open first'); go('workout'); return; } setDraft(structuredClone(x)); go('workout'); };
  return (
    <main>
      <header class="pagehead"><button type="button" class="icon" aria-label="Back" onClick={() => go('train')}><Icon n="back" /></button><div class="grow"><h1>{w.name}</h1><p>{fmtWeekday(w.start)} {fmtDay(w.start, day.value)}, {fmtTime(w.start)}{mins > 0 && mins < 600 ? `, ${mins} min` : ''}{vol ? `, ${Number(showKg(vol, u, 0).replace(/,/g, '')).toLocaleString('en-US')} ${u} lifted` : ''}</p></div></header>
      {justDone.value === w.id && <Moment w={w} />}
      {off ? <p class="note">Done during time off ({sayWhy(off)}), so it is left out of your strength line.</p> : w.easy && <p class="note">{w.deload ? 'Deload' : 'Easy session'}, left out of your strength line.</p>}
      {w.note && <p>{w.note}</p>}
      {w.entries.map((e, i) => { const ex = exById(e.exerciseId); return <section class="block" key={i}><div class="bh"><h2>{ex.name}</h2><button type="button" class="link" onClick={() => go(`lift/${ex.id}`)}>History</button></div><p class="setline">{e.sets.map((s, j) => <span key={j} class={s.warm ? 'warm' : ''}>{setText(s, ex)}{(s.warm || s.drop || s.rir !== undefined) && <small>{[s.warm && 'warm-up', s.drop && 'drop', s.rir !== undefined && `${num(s.rir, 1)} spare`].filter(Boolean).join(', ')}</small>}</span>)}</p>{!off && offOn(data.value.breaks, w.start.slice(0, 10), ex.id) && <p class="hint">Set aside that day, so left out of your strength line.</p>}{e.note && <p class="hint pre">{e.note}</p>}{w.entries.findIndex((x) => x.exerciseId === ex.id) !== i ? null : totals.get(ex.id) ? <p>{sayTotal(totals.get(ex.id)!.me, ex)} {!light && totals.get(ex.id)!.was && <span class={`tag ${totals.get(ex.id)!.me.reps > totals.get(ex.id)!.was!.reps ? 'good' : ''}`}>{moreText(totals.get(ex.id)!.me, totals.get(ex.id)!.was!)} than {fmtDay(totals.get(ex.id)!.was!.day, day.value)}</span>}</p> : stars.includes(ex.id) ? <p><span class="tag good"><Icon n="star" size={14} />Personal best</span></p> : tags.has(ex.id) ? <p><span class={`tag ${tags.get(ex.id)![1]}`}>{tags.get(ex.id)![0]}</span></p> : null}{e.link && w.entries[i + 1] && <p class="hint">Superset with {exById(w.entries[i + 1].exerciseId).name}.</p>}</section>; })}
      <div class="stack">{w.start.slice(0, 10) === day.value && <button type="button" class="btn wide" onClick={() => go('today')}>Done</button>}{justDone.value !== w.id && <button type="button" class={`btn wide${w.start.slice(0, 10) === day.value ? ' ghost' : ''}`} onClick={() => repeatWorkout(w)}>Do this again</button>}{!data.value.routines.some((r) => !r.deleted && r.name === w.name) && <button type="button" class="btn ghost wide" onClick={async () => { const r = routineFrom(w, data.value.routines.filter((x) => !x.deleted).length); if (r.items.length && await put('routines', r)) toast(`${r.name} added to your workouts`, () => remove('routines', r.id)); }}>Save as one of your workouts</button>}</div>
      <div class="stack row"><button type="button" class="btn ghost" onClick={() => edit(w)}>Edit</button></div>
      <button type="button" class="link bad" onClick={async () => { const un = await remove('workouts', w.id); if (!un) return; go('train'); toast('Workout deleted', un); }}>Delete this workout</button>
    </main>
  );
}

/** Said once, right after saving: the best thing this session showed, made only of sets that happened. */
function Moment({ w }: { w: Workout }) {
  const d = data.value, o = view.value, u = settings.value.weightUnit;
  useEffect(() => () => { justDone.value = null; }, []);
  if (!o || w.easy || offOn(d.breaks, w.start.slice(0, 10))) return null;
  const n = d.workouts.filter((x) => !x.deleted).length, ids = [...new Set(w.entries.map((e) => e.exerciseId))].filter((id) => o.map.get(id)?.some((s) => s.workoutId === w.id));
  const all = records(w, d.exercises, o.map).sort((a, b) => Number(a.kind === 'pound for pound') - Number(b.kind === 'pound for pound') || b.best.est / b.before - a.best.est / a.before), rec = all[0];
  const tr = trend(weighIns(d.body)), kg = weightOn(w.start.slice(0, 10), tr), less = o.startKg && kg && w.start.slice(0, 10) > addDays(o.start, 7) && kg < o.startKg * 0.98 ? o.startKg - kg : null;
  const reads = ids.flatMap((id) => { const all = o.map.get(id)!, r = reading(all.find((s) => s.workoutId === w.id)!, all, o.start); return r.word && r.word !== 'apart' ? [{ id, r }] : []; });
  const tot = [...new Set(w.entries.map((e) => e.exerciseId))].map(exById).filter(byTotal).flatMap((ex) => { const all = totalsOf(ex, d.workouts, d.breaks), me = all.find((x) => x.workoutId === w.id), was = me && before(me, all); return me && was && me.reps > was.reps ? [{ name: ex.name, me, was }] : []; });
  const ups = reads.filter((x) => x.r.word === 'up'), held = reads.filter((x) => x.r.word === 'held').length;
  const rough = roughDay(w.start.slice(0, 10)), home = backFrom(d.breaks, w.start.slice(0, 10)), size = less ? `, with ${withKg(less, u, 0)} less of you` : '';
  // more than one best is worth saying, and what was lower is said too: the list under this shows it anyway
  const bests = all.filter((r) => r.kind !== 'pound for pound'), low = reads.filter((x) => x.r.word === 'under').length, lower = low ? ` ${low} ${low === 1 ? 'was' : 'were'} lower than last time.` : '';
  const [big, small] = bests.length > 1 ? [`${bests.length} personal bests`, `${bests.slice(0, 3).map((r) => `${r.exercise.name} ${setText(r.best, r.exercise, true)}`).join(', ')}${size}.${lower}`]
    : rec ? [`${setText(rec.best, rec.exercise, true)}`, `${rec.exercise.name}: ${rec.kind === 'pound for pound' ? 'your best yet for your size' : 'a personal best'}${size}.${lower}`]
    : n > 1 && !ups.length && tot.length ? [`${num(tot[0].me.reps, 0)} reps`, `${tot[0].name}: ${moreText(tot[0].me, tot[0].was)} than last time${size}.${lower}`]
    : n === 1 ? ['Your first workout is in', `The next time you do ${ids.length === 1 ? 'this lift' : `these ${ids.length || ''} lifts`.replace('  ', ' ')} sets your starting point. Two more after that draw your strength line.`]
    : ups.length ? [`${ups.length} ${ups.length === 1 ? 'lift' : 'lifts'} up`, `${ups.slice(0, 3).map((x) => exById(x.id).name).join(', ')}, against last time${size}.${lower}`]
    : held > low && !reads.some((x) => x.r.under) ? ['Still there', `${held} ${held === 1 ? 'lift' : 'lifts'} level with last time${size}.${lower}`] : [`Workout ${n}`, low ? `Logged. ${low === 1 ? 'One lift was' : `${low} lifts were`} lower than last time. ${home ? `You were off for ${days(home, day.value)} days, and you are training again.` : rough ? `You logged ${rough}, and you still trained. That counts for more than the numbers.` : 'One session is a day, not a trend.'}` : 'Logged. Every session makes the line steadier.'];
  return <section class="moment"><Icon n={rec ? 'star' : 'check'} size={26} /><div><h2>{big}</h2><p>{small}</p></div></section>;
}

export const VERDICT = { up: 'Up', holding: 'Holding', below: 'Under your start', unclear: 'Not enough yet' } as const;
export const verdictText = (l: LiftReport) => (l.verdict === 'below' && l.light === 'near' ? 'About the same, lighter body' : lighterBody(l) ? `${l.now!.reps + (l.now!.rir ?? 0) > l.base!.reps + (l.base!.rir ?? 0) ? 'More' : 'Same'} reps, lighter body` : l.since && l.verdict === 'below' ? 'Under its start' : VERDICT[l.verdict]);
export const tone = (l: LiftReport) => (lighterBody(l) ? 'holding' : l.verdict);
export function explain(l: LiftReport, short = false): string {
  const u = settings.value.weightUnit, bw = l.exercise.kind !== 'weight';
  // the load a bodyweight lift moved includes the body, so say what the body weighed
  const s = (b: LiftReport['base']) => (b ? bw ? `${l.exercise.kind === 'assisted' ? `${showKg(b.kg, u)} ${u} of help, ` : b.kg ? `+${showKg(b.kg, u)} ${u}, ` : ''}${b.reps} reps${b.rir ? ` with ${num(b.rir, 0)} to spare` : ''}${b.bw ? ` at ${withKg(b.bw, u, 0)}` : ''}` : `${showKg(b.kg, u)} ${u} × ${b.reps}${b.rir ? ` with ${num(b.rir, 0)} to spare` : ''}` : '');
  if (l.why) return l.why;
  const at = l.now && daysBetween(l.now.day, day.value) > 10 ? `on ${fmtDay(l.now.day, day.value)}` : 'now';
  if (short && !bw) return `${showKg(l.base!.kg, u)} × ${l.base!.reps} then, ${showKg(l.now!.kg, u)} × ${l.now!.reps} ${u} ${at}`;
  return `${s(l.base)} then, ${s(l.now)} ${at}${l.since ? `. ${l.earlier ? 'Measured from' : 'First logged'} ${fmtDay(l.since, day.value)}` : ''}`;
}
export function LiftPage() {
  const d = data.value, u = settings.value.weightUnit, o = view.value, ex = exById(arg.value);
  const all = useMemo(() => sessionsOf(ex, d.workouts, d.body, undefined, d.breaks), [d, ex.id]);
  const line = useMemo(() => evenly(all), [all]), whole = byTotal(ex);
  const r = o && all.length ? reportLift(ex, all, o.start, day.value) : null;
  const [span, setSpan] = useState<'90' | '365' | 'all'>('all');
  const long = line.length > 1 && daysBetween(line[0].day, line.at(-1)!.day) > 120;
  const cut = span === 'all' || !long ? '' : addDays(day.value, -Number(span)), drawn = line.filter((s) => s.day >= cut);
  const val = (kg: number) => Number(showKg(kg, u, 2).replace(/,/g, ''));
  const turn = useMemo(() => (o ? turned(d, o, ex.id) : null), [d, o, ex.id]);
  const base = o ? new Set(baseline(all, o.start).map((s) => s.workoutId)) : new Set();
  return (
    <main>
      <header class="pagehead"><button type="button" class="icon" aria-label="Back" onClick={() => history.length > 1 ? history.back() : go('progress')}><Icon n="back" /></button><Body area={partOf(ex)} size={44} /><div class="grow"><h1>{ex.name}</h1>{r && <p>{verdictText(r)}{r.ratio !== null && r.verdict !== 'unclear' ? `, ${num(r.ratio * 100, 0)}% of your start` : ''}</p>}</div></header>
      {ex.kind === 'time' ? <Holds id={ex.id} /> : whole ? <Totals ex={ex} /> : !all.length ? <p class="empty">{ex.kind !== 'weight' && d.workouts.some((w) => !w.deleted && w.entries.some((e) => e.exerciseId === ex.id)) ? 'This lift moves your bodyweight, so it needs a weigh-in within three weeks of the workout.' : 'No working sets yet.'}</p> : (<>
        <section class="block"><LineChart label={`Estimated one-rep max for ${ex.name}`} height={190} fmt={(v) => `${num(v, 0)} ${u}`} pts={drawn.filter((s) => !s.easy).map((s) => ({ day: s.day, v: val(s.best.est) }))} dots={drawn.map((s) => ({ day: s.day, v: val(s.best.est), faint: s.easy }))} mark={r?.base ? { v: val(r.base.est), label: 'Start' } : undefined} hold={HOLD} bands={doseBands(d, day.value)} />
          {long && <Seg label="Period" value={span} onChange={setSpan} options={[{ v: '90', l: '3 months' }, { v: '365', l: '1 year' }, { v: 'all', l: 'All' }]} />}
          <details><summary>How to read this</summary><p class="hint">One-rep max your best set of the day points to{ex.kind !== 'weight' ? ', bodyweight included' : ''}. The dashed line is where you started, and inside the band round it counts as holding.{doseBands(d, day.value)?.length ? ' Along the top: the dose you were on.' : ''}{line.some((s) => s.easy) ? line.some((s) => s.deload) ? ' Open dots are deloads, easy sessions and time off.' : ' Open dots are easy sessions and time off.' : ''}</p></details></section>
        {r && <section class="block"><h2>{verdictText(r)}</h2><p>{explain(r).replace(/\.$/, '')}.</p>{r.perKg && r.verdict !== 'unclear' ? <p>For your size, that is {num(r.perKg * 100, 0)}% of your start.</p> : null}<p class="hint">Your best of the last {RECENT_DAYS} days against your first weeks. Within {HOLD * 100}% counts as holding.</p></section>}
        {turn && <Turned x={turn} name={ex.name} />}
        {o && r && <WorkBlock ex={ex} r={r} start={o.start} />}
        <section class="block"><RuleField ex={ex} key={ex.id} /></section>
        <section class="block"><h2>Sessions</h2><ul class="rows">{[...line].reverse().slice(0, 60).map((s) => <li key={s.workoutId}><button type="button" class="line" onClick={() => go(`log/${s.workoutId}`)}><span class="when"><b>{fmtDay(s.day)}</b><small>{daysBetween(s.day, day.value) > 300 ? s.day.slice(0, 4) : fmtWeekday(s.day)}</small></span><span class="grow"><b>{setText(s.best, ex, true)}</b><small>points to {withKg(s.best.est, u, 0)}</small></span>{s.off ? <span class="tag">Time off</span> : s.easy ? <span class="tag">{s.deload ? 'Deload' : 'Easy'}</span> : base.has(s.workoutId) ? <span class="tag">Start</span> : null}</button></li>)}</ul></section>
      </>)}
      {!ex.deleted && ex.kind !== 'time' && d.exercises.some((e) => e.id === ex.id) && <section class="block"><TotalField ex={ex} key={ex.id} /></section>}
      {!ex.deleted && ex.updatedAt > 0 && <section class="block"><PartField ex={ex} label="Part of the body" /></section>}
      {!ex.deleted && d.exercises.some((e) => e.id === ex.id) && <section class="block"><HelpField ex={ex} /></section>}
    </main>
  );
}
/** The timing of a drop and what else the log shows around it. */
function Turned({ x, name }: { x: Turn; name: string }) {
  const t = day.value, p = mainProtocol(data.value), say = (s: Stretch) => [s.pctPerWeek === null ? '–' : `${s.pctPerWeek < 0 ? '−' : '+'}${num(Math.abs(s.pctPerWeek), 1)}%`, s.protein === null ? '–' : `${num(s.protein, 0)} g`, s.sleep === null ? '–' : `${num(s.sleep, 1)} h`, num(s.perWeek, 1), `${s.rough}`];
  const a = say(x.before), b = say(x.after);
  return (
    <section class="block"><h2>When it changed</h2>
      <p>{x.last ? <>Last in your holding range on <b>{fmtDay(x.last, t)}</b>. </> : ''}Under it since <b>{fmtDay(x.since, t)}</b>, {x.sessions} hard sessions in a row.{x.dose && p ? ` You went ${x.dose.up ? 'up' : 'down'} to ${showDose(x.dose.amount, p.unit)} on ${fmtDay(x.dose.from, t)}.` : ''}</p>
      <table class="ba"><thead><tr><th scope="col"><span class="sr">What</span></th><th scope="col">4 weeks before</th><th scope="col">{x.after.days < 28 ? `${x.after.days} days since` : '4 weeks after'}</th></tr></thead><tbody>
        {['Bodyweight a week', 'Protein a day', 'Sleep a night', `${name} sessions a week`, 'Days with stronger side effects'].map((l, i) => i === 2 && x.before.sleep === null && x.after.sleep === null ? null : <tr key={l}><th scope="row">{l}</th><td>{a[i]}</td><td>{b[i]}</td></tr>)}</tbody></table>
      <p class="hint">What was going on around then. It is timing, not proof of a cause.</p>
      <h3 class="sub">What to look at</h3><ul class="dots">{NEXT.map((l) => <li key={l}>{l}</li>)}</ul></section>
  );
}
/** Each deload with its own figure, so one can be held against the next. */
const lightText = (xs: Work['light'], say: (n: number) => string) => { const t = day.value, de = xs.filter((x) => x.deload), runs: { day: string; v: number[] }[] = []; for (const x of de) { const r = runs.at(-1); if (r && daysBetween(r.day, x.day) <= 21) r.v.push(x.v); else runs.push({ day: x.day, v: [x.v] }); } const easy = xs.length - de.length; return [...runs.slice(-4).map((r) => `deload ${fmtDay(r.day, t)}, ${say(r.v.reduce((a, b) => a + b, 0) / r.v.length)} a week`), ...(easy ? [`${easy} easy ${easy === 1 ? 'session' : 'sessions'}`] : [])].join('; '); };
/** "Volume +18%" */
export const workText = (w: Work) => { const n = Math.round((w.ratio - 1) * 100); return w.word === 'same' ? 'Volume level' : w.word === 'loose' ? 'Volume uneven' : `Volume ${n > 0 ? '+' : '−'}${Math.abs(n)}%`; };
/** Strength and work side by side, in the words of what happened. What one does to the other is not claimed. */
function beside(l: LiftReport, w: Work): string {
  if (w.word === 'loose') return 'Your sessions of it differ too much to call it more or less work.';
  const v = w.word === 'up' ? 'more work' : w.word === 'down' ? 'less work' : 'about the same work';
  if (l.verdict === 'unclear') return `You do ${v} on it than at your start.`.replace('about the same work on it than', 'about as much of it as');
  const t = tone(l);
  return t === 'up' ? `Stronger, on ${v}.` : t === 'holding' ? `Strength held, on ${v}.` : `Under your start, on ${v}.`;
}
function WorkBlock({ ex, r, start }: { ex: Exercise; r: LiftReport; start: string }) {
  const d = data.value, t = day.value, u = settings.value.weightUnit, w = useMemo(() => workOf(d, ex, start, t), [d, ex, start, t]);
  if (!w) return null;
  const v = (n: number) => (w.unit === 'reps' ? n : Number(showKg(n * hands(ex.name), u, 0).replace(/,/g, ''))), say = (n: number) => `${Math.round(v(n)).toLocaleString('en-US')} ${w.unit === 'reps' ? 'reps' : u}`;
  return (
    <section class="block" id="volume"><h2>{workText(w)}</h2><p>{beside(r, w)} {say(w.now)} a week lately, {say(w.was)} {w.since ? `in the first six weeks from ${fmtDay(w.since, t)}` : 'around your start'}.</p>
      <LineChart label={`Volume of ${ex.name} each week`} height={150} zero fmt={(n) => Math.round(n).toLocaleString('en-US')} pts={w.line.map((x) => ({ day: x.day, v: v(x.v) }))} dots={w.light.map((x) => ({ day: x.day, v: v(x.v), faint: true }))} mark={{ v: v(w.was), label: 'Start' }} />
      {w.light.length > 0 && <p class="hint">Open dots: {lightText(w.light, (n) => say(n))}. {w.light.length === 1 ? 'It is' : 'They are'} not in the average.</p>}
      <details><summary>What volume says</summary><p class="hint">{w.unit === 'reps' ? 'All working reps. The body is the load here, so reps are counted and not weight: a lighter body is not less work.' : 'Weight times reps of all working sets.'} It is the average over six weeks, lately against around your start, and within {WORK_HOLD * 100}% counts as level. When single sessions differ more than that, a change is only called once it stands out from them. Deloads and easy sessions are shown and not averaged. Time off, sets with no weight and stretches with nothing logged are left out.</p><p class="hint">It is shown beside your strength and never counted in it. In studies, more sets a week went with somewhat larger strength gains on average. That is about groups of people, and it does not say what your next weeks will bring.</p></details></section>
  );
}
/** A lift scored by its sessions: every total, and what the latest is set against. */
function Totals({ ex }: { ex: Exercise }) {
  const d = data.value, t = day.value, all = useMemo(() => totalsOf(ex, d.workouts, d.breaks), [d, ex]), r = reportTotal(ex, all, view.value?.start ?? null, t);
  if (!r) return <p class="empty">No working sets yet.</p>;
  const { last, prev } = r, like = all.filter((x) => alike(x, last)), pts = like.map((x) => ({ day: x.day, v: x.reps })), most = Math.max(...like.filter((x) => !x.easy).map((x) => x.reps));
  const other = all.length - like.length;
  return (<>
    <section class="block"><h2>{num(last.reps, 0)} reps{prev && last.reps !== prev.reps ? `, ${moreText(last, prev)} than the time before` : prev ? ', the same as the time before' : ''}</h2>
      <p>{sayTotal(last, ex)}, on {fmtDay(last.day, t)}.{prev ? ` The time before was ${num(prev.reps, 0)}, on ${fmtDay(prev.day, t)}.` : ''}</p>
      {pts.length > 1 && <LineChart label={`Total reps of ${ex.name} each session`} height={190} fmt={(v) => num(v, 0)} pts={like.filter((x) => !x.easy).map((x) => ({ day: x.day, v: x.reps }))} dots={like.map((x) => ({ day: x.day, v: x.reps, faint: x.easy }))} mark={r.base && r.verdict !== 'unclear' ? { v: r.base.reps, label: 'Start' } : undefined} />}
      <p>{totalText(r)}</p>
      {like.some((x) => x.easy) && <p class="hint">Open dots: {like.filter((x) => x.easy).slice(-6).map((x) => `${x.deload ? 'deload' : x.off ? 'time off' : 'easy session'} ${fmtDay(x.day, t)}, ${num(x.reps, 0)} reps`).join('; ')}. Shown, and not compared.</p>}
      <p class="hint">All working reps of a session, at the same weight.{other > 0 ? ` ${other} ${other === 1 ? 'session was' : 'sessions were'} done another way (another weight, another length of time, or one long set), so ${other === 1 ? 'it is' : 'they are'} in the list and not in the chart.` : ''}</p></section>
    <section class="block"><h2>Sessions</h2><ul class="rows">{[...all].reverse().slice(0, 60).map((x) => <li key={x.workoutId}><button type="button" class="line" onClick={() => go(`log/${x.workoutId}`)}><span class="when"><b>{fmtDay(x.day, t)}</b></span><span class="grow"><b>{sayTotal(x, ex)}</b><small>{x.sets.length === 1 ? 'One long set' : x.sets.length > 14 ? `${x.sets.length} sets` : x.sets.join(', ')}</small></span>{x.off ? <span class="tag">Time off</span> : x.easy ? <span class="tag">{x.deload ? 'Deload' : 'Easy'}</span> : alike(x, last) && x.reps === most && like.length > 1 ? <span class="tag good">Most</span> : null}</button></li>)}</ul></section></>);
}
/** Start against now, in totals. */
export function totalText(r: TotalReport): string {
  if (r.why) return r.why;
  return `${num(r.base!.reps, 0)} then, ${num(r.now!.reps, 0)} at best in the last ${RECENT_DAYS} days${r.since ? `. Measured from ${fmtDay(r.since, day.value)}, when you began doing it this way` : ''}.`;
}
/** A hold has seconds and nothing to estimate, so it gets a plain list with its longest first. */
function Holds({ id }: { id: string }) {
  const ex = exById(id);
  const rows = data.value.workouts.filter((w) => !w.deleted).flatMap((w) => { const ss = w.entries.filter((e) => e.exerciseId === id).flatMap((e) => e.sets.filter(isWork)); return ss.length ? [{ w, s: ss.reduce((a, b) => (b.reps > a.reps ? b : a)) }] : []; }).sort((a, b) => b.w.start.localeCompare(a.w.start));
  if (!rows.length) return <p class="empty">No holds logged yet.</p>;
  const best = rows.reduce((m, r) => Math.max(m, r.s.reps), 0);
  return (<>
    {rows.length > 1 && <section class="block"><LineChart label={`Longest ${ex.name} each session, in seconds`} height={170} fmt={(v) => `${num(v, 0)} s`} pts={[...rows].reverse().map((r) => ({ day: r.w.start.slice(0, 10), v: r.s.reps }))} dots={rows.map((r) => ({ day: r.w.start.slice(0, 10), v: r.s.reps }))} /></section>}
    <section class="block"><h2>Sessions</h2><ul class="rows">{rows.slice(0, 60).map((r) => <li key={r.w.id}><button type="button" class="line" onClick={() => go(`log/${r.w.id}`)}><span class="when"><b>{fmtDay(r.w.start.slice(0, 10), day.value)}</b></span><span class="grow"><b>{setText(r.s, ex, true)}</b></span>{r.s.reps === best && <span class="tag good">Longest</span>}</button></li>)}</ul></section></>);
}
