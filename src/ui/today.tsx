import { useMemo, useState } from 'preact/hooks';
import { addDays, fmtTime, now, relDay, WEEKDAYS, weekday, fmtDay } from '../core/dates';
import { effectName } from '../core/body';
import { gapSeries, mainProtocol } from '../core/insight';
import { barrel, checkGap } from '../core/mix';
import { plan } from '../core/portion';
import { compound } from '../core/compounds';
import { notices, type Notice } from '../core/notices';
import { answered, dueOn, isRunning, lastTaken, nextSlot, sortedSteps, type Due } from '../core/schedule';
import { siteName } from '../core/sites';
import type { Data } from '../core/types';
import { convert, num, showDose, withKg } from '../core/units';
import { clock, data, day, setSettings, settings, view } from '../store';
import { Cap, Icon, Link } from './bits';
import { GapChart } from './charts';
import { CheckIn } from './checkin';
import { DoseSheet, LogAll, type DoseTarget } from './dose';
import { ProtocolEditor } from './protocol';
import { go } from './route';
import { draft, startWorkout } from './workout';

export function doseBands(d: Data, end: string) {
  const p = mainProtocol(d);
  if (!p) return undefined;
  const st = sortedSteps(p).filter((s) => s.from <= end);
  return st.map((s, i) => ({ from: s.from, to: st[i + 1]?.from ?? p.endDate ?? end, label: showDose(s.amount, p.unit) }));
}

/** The sentence and picture at the top. */
export function Hero({ tall }: { tall?: boolean }) {
  const d = data.value, o = view.value, u = settings.value.weightUnit;
  const g = useMemo(() => (o ? gapSeries(d, o) : null), [d, o]);
  const s = o?.strength.ratio ?? null;
  const has = o && g && g.strength.length > 1 && s !== null;
  const kg = o?.startKg && o.nowKg ? o.nowKg - o.startKg : null;
  const wTxt = kg === null ? null : Math.abs(kg) < 0.3 ? 'Weight steady' : `${withKg(Math.abs(kg), u, 0)} ${kg < 0 ? 'lighter' : 'heavier'}`;
  const sTxt = s === null ? null : s > 1.03 ? `${num((s - 1) * 100, 0)}% stronger` : s < 0.97 ? `Strength is down ${num((1 - s) * 100, 0)}%` : `Strength is holding`;
  const old = !!o && o.strength.lifts.some((l) => l.totalSessions >= 4), since = o?.strength.since;
  const blank = !!o && s !== null && s < 0.97 && !o.strength.lifts.some((l) => l.now?.rir !== undefined);
  if (!o || (!has && !(g && g.weight.length > 2))) {
    const lifts = d.workouts.filter((w) => !w.deleted && !w.easy).length, kgs = d.body.filter((b) => !b.deleted && b.kg).length;
    const todo = [[lifts >= 2, 'Log two workouts with the same lifts'], [kgs >= 1, 'Weigh in once'], [d.doses.some((x) => !x.deleted), 'Log your first dose']] as [boolean, string][];
    return (
      <section class="hero start"><h1>Is your strength staying?</h1><p>Two lines start here at 100%: your lifts and your bodyweight. The space that opens between them is what you are training for.</p>
        <ul class="todo">{todo.map(([ok, t]) => <li key={t} class={ok ? 'ok' : ''}><i>{ok && <Icon n="check" size={14} />}</i>{t}</li>)}</ul></section>
    );
  }
  return (
    <section class="hero">
      <h1>{[wTxt, sTxt ?? (old ? 'No lifts to compare in the last 28 days' : 'Strength needs two sessions of a lift, then two more')].filter(Boolean).join('. ')}.</h1>
      <GapChart start={o.start} end={o.asOf} weight={g!.weight} strength={g!.strength} dots={g!.dots} steps={doseBands(d, o.asOf)} height={tall ? 280 : 216} />
      <p class="sub">{o.weeks < 1 ? 'Week one' : `${o.weeks} weeks in`}{o.perKg && Math.abs(o.perKg - 1) > 0.015 ? `, ${num(Math.abs(o.perKg - 1) * 100, 0)}% ${o.perKg > 1 ? 'stronger' : 'weaker'} for your size` : ''}{s !== null ? `. Middle result of ${o.strength.counted} ${o.strength.counted === 1 ? 'lift' : 'lifts'}` : ''}.{since ? ` Strength is measured from ${fmtDay(since, o.asOf)}, when these lifts were first logged. What happened before that is not known.` : ''}{blank ? ' If you have been holding back on purpose, mark those sessions easy or log the reps you had left.' : ''}</p>
    </section>
  );
}

export function NoticeCard({ n }: { n: Notice }) {
  return (
    <div class={`notice ${n.tone}`} role={n.tone === 'urgent' ? 'alert' : 'note'}>
      <Icon n={n.tone === 'good' ? 'star' : n.tone === 'todo' ? 'clock' : 'alert'} />
      <div><h3>{n.title}</h3><p>{n.body}</p>
        <details><summary>Why am I seeing this?</summary><p>{n.because}{n.source && <> Source: <Link href={n.source.url}>{n.source.label}</Link>.</>}</p></details>
        <div class="acts">{n.go && <button type="button" class="link" onClick={() => go(n.go!.to)}>{n.go.label}</button>}{n.tone !== 'urgent' && <button type="button" class="link quiet" onClick={() => setSettings({ dismissed: { ...settings.value.dismissed, [n.id]: day.value } })}>Dismiss</button>}</div></div>
    </div>
  );
}

function DueRow({ x, onOpen }: { x: Due; onOpen: (t: DoseTarget) => void }) {
  const p = x.protocol, d = data.value;
  const done = x.dose, amount = x.slot.step.amount, t = day.value;
  const pl = done ? null : plan(p, d.vials, d.doses, amount, t, barrel(settings.value.barrel));
  const last = done ? null : lastTaken(p, d.doses), was = last ? convert(last.amount, last.unit, p.unit) : null;
  const changed = was !== null && Math.abs(was - amount) > amount * 0.001 ? `First at ${showDose(amount, p.unit)}. Last was ${showDose(last!.amount, last!.unit)}` : '';
  const gap = done || x.missed ? null : checkGap(p, now(), d.doses, x.slot.step.schedule, compound(p.compoundId));
  const soon = gap?.clear && gap.clear > `${x.slot.day}T${x.slot.time}` ? `Too soon until ${gap.clear.slice(0, 10) === t ? '' : `${relDay(gap.clear.slice(0, 10), t)}, `}${fmtTime(gap.clear)}` : '';
  return (
    <li class={done ? 'done' : ''}>
      <button type="button" class="duerow" onClick={() => onOpen({ protocol: p, slot: x.slot, dose: done })}>
        <Cap c={p.color} size={16} />
        <span class="grow"><b>{p.name}</b><small>{done ? (done.status === 'skipped' ? `Skipped${done.reason ? `: ${done.reason.toLowerCase()}` : ''}` : [fmtTime(done.at), done.site && siteName(done.site)].filter(Boolean).join(', ')) : x.missed ? `${WEEKDAYS[weekday(x.slot.day)]}'s dose was not logged. Did you take it?` : pl!.text || fmtTime(x.slot.time)}</small>{!done && !x.missed && (soon || pl!.warn || changed) && <small class={soon || pl!.warn ? 'err' : 'mark'}>{[soon, pl!.warn ? '' : changed].filter(Boolean).join('. ')}</small>}</span>
        <span class="amt">{showDose(done?.amount ?? amount, p.unit)}{!done && (x.lateDays > 0 || pl!.text) && <small>{x.lateDays ? relDay(x.slot.day, t) : fmtTime(x.slot.time)}</small>}</span>
        <span class={`tickbox${done ? (done.status === 'taken' ? ' yes' : ' no') : ''}`} aria-hidden="true">{done && <Icon n={done.status === 'taken' ? 'check' : 'x'} size={16} />}</span>
        <span class="sr">{done ? 'Edit' : 'Log this dose'}</span>
      </button>
    </li>
  );
}

export function Today() {
  const d = data.value, t = day.value, s = settings.value;
  const [dose, setDose] = useState<DoseTarget | null>(null);
  const [check, setCheck] = useState(false);
  const [adding, setAdding] = useState(false);
  const [more, setMore] = useState(false);
  const due = useMemo(() => dueOn(d.protocols, d.doses, t, clock.value), [d, t, clock.value]);
  const open = due.filter((x) => !x.dose && !x.missed);
  const [all, setAll] = useState(false);
  const ns = useMemo(() => notices(d, t, view.value), [d, t]);
  const urgent = ns.filter((n) => n.tone === 'urgent'), others = ns.filter((n) => n.tone !== 'urgent'), rest = more ? others : others.slice(0, 3);
  const body = d.body.find((b) => b.id === t && !b.deleted);
  const running = d.protocols.filter((p) => isRunning(p, t));
  const upcoming = running.map((p) => ({ p, n: nextSlot(p, addDays(t, 1), new Set(answered(p, d.doses, t, addDays(t, 60)).keys())) })).filter((x) => x.n).sort((a, b) => a.n!.day.localeCompare(b.n!.day))[0];
  const routines = d.routines.filter((r) => !r.deleted).sort((a, b) => a.order - b.order);
  const lastDone = d.workouts.filter((w) => !w.deleted).sort((a, b) => b.start.localeCompare(a.start));
  const doneToday = lastDone.filter((w) => w.start.slice(0, 10) === t);
  const lastIx = routines.findIndex((r) => r.name === lastDone[0]?.name);
  const nextR = routines.length ? routines[(lastIx + 1) % routines.length] : null;
  const effects = Object.entries(body?.effects ?? {}).filter(([, v]) => v > 0).map(([k]) => effectName(k).toLowerCase());
  return (
    <main>
      <p class="date">{WEEKDAYS[weekday(t)]} {fmtDay(t)}</p>
      <Hero />
      {urgent.map((n) => <NoticeCard key={n.id} n={n} />)}
      <div class="cols">
        <section class="block"><div class="bh"><h2>Doses</h2>{running.length > 0 && <button type="button" class="link" onClick={() => go('peptides')}>All peptides</button>}</div>
          {due.length > 0 && <ul class="rows">{due.map((x) => <DueRow key={x.protocol.id + x.slot.key} x={x} onOpen={setDose} />)}</ul>}
          {open.length > 1 && <button type="button" class="btn ghost wide" onClick={() => setAll(true)}>Log several as planned</button>}
          {!due.length && running.length > 0 && <p class="empty">Nothing due today.</p>}
          {upcoming?.n && <p class="hint">Next: {upcoming.p.name}, {showDose(upcoming.n.step.amount, upcoming.p.unit)}, {relDay(upcoming.n.day, t)}.</p>}
          {!running.length && <div class="empty"><p>Add what you take and when. Doses then show up here on their day, with how much to draw.</p><button type="button" class="btn" onClick={() => setAdding(true)}>Add a peptide</button></div>}
        </section>
        <section class="block"><div class="bh"><h2>Training</h2><button type="button" class="link" onClick={() => go('train')}>All workouts</button></div>
          {draft.value ? <button type="button" class="btn wide" onClick={() => go('workout')}>Continue {draft.value.name}</button> : (<>
            {doneToday.map((w) => <button type="button" key={w.id} class="line" onClick={() => go(`log/${w.id}`)}><Icon n="check" /><span class="grow"><b>{w.name}</b><small>Done today, {w.entries.reduce((n, e) => n + e.sets.filter((x) => x.done && !x.warm).length, 0)} working sets</small></span><Icon n="next" size={18} /></button>)}
            {nextR ? <button type="button" class={`btn wide${doneToday.length ? ' ghost' : ''}`} onClick={() => startWorkout(nextR)}>Start {nextR.name}</button> : <button type="button" class="btn wide" onClick={() => go('train')}>{lastDone.length ? 'Start a workout' : 'Set up your training'}</button>}</>)}
        </section>
        <section class="block"><div class="bh"><h2>Check-in</h2></div>
          <button type="button" class="tiles" onClick={() => setCheck(true)} aria-label="Check in: weight, protein, energy and side effects">
            <span><small>Weight</small><b>{body?.kg ? withKg(body.kg, s.weightUnit) : 'Add'}</b></span>
            <span><small>Protein</small><b>{body?.proteinG !== undefined ? `${body.proteinG} g` : 'Add'}</b>{s.proteinGoal && body?.proteinG !== undefined ? <i class="bar"><i style={{ width: `${Math.min(100, (body.proteinG / s.proteinGoal) * 100)}%` }} /></i> : null}</span>
            <span><small>Feeling</small><b>{body?.energy ? ['Drained', 'Low', 'Okay', 'Good', 'Strong'][body.energy - 1] : effects.length ? 'Logged' : 'Add'}</b></span>
          </button>
          {effects.length > 0 && <p class="hint">Side effects today: {effects.join(', ')}.{(body?.effects?.nausea ?? 0) >= 2 && running.some((p) => compound(p.compoundId)?.incretin) && <> Nausea is the most common side effect on the label. If it does not ease, or you cannot keep fluids down, call your provider. <Link href={compound('tirzepatide')!.source!.url}>Zepbound label</Link></>}</p>}
        </section>
        {rest.length > 0 && <section class="block span"><div class="bh"><h2>Worth knowing</h2></div>{rest.map((n) => <NoticeCard key={n.id} n={n} />)}{others.length > 3 && !more && <button type="button" class="btn ghost wide" onClick={() => setMore(true)}>Show {others.length - 3} more</button>}</section>}
      </div>
      {dose && <DoseSheet {...dose} onClose={() => setDose(null)} />}
      {all && <LogAll due={open} onClose={() => setAll(false)} />}
      {check && <CheckIn onClose={() => setCheck(false)} />}
      {adding && <ProtocolEditor onClose={() => setAdding(false)} />}
    </main>
  );
}
