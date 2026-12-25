import { useMemo, useState } from 'preact/hooks';
import { addDays, fmtTime, relDay, WEEKDAYS, weekday, fmtDay } from '../core/dates';
import { effectName } from '../core/body';
import { gapSeries, mainProtocol } from '../core/insight';
import { barrel, barrelKind, draw } from '../core/mix';
import { notices, type Notice } from '../core/notices';
import { answered, dueOn, isRunning, nextSlot, sortedSteps, type Due } from '../core/schedule';
import { siteName } from '../core/sites';
import type { Data } from '../core/types';
import { num, showDose, withKg } from '../core/units';
import { currentVial, goodUntil } from '../core/vials';
import { data, day, setSettings, settings, view } from '../store';
import { Cap, Icon, Link } from './bits';
import { GapChart } from './charts';
import { CheckIn } from './checkin';
import { DoseSheet, type DoseTarget } from './dose';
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
  const v = currentVial(p, d.vials, d.doses);
  const dr = v?.waterMl && p.route === 'injection' ? draw(v.amount, v.unit, v.waterMl, x.slot.step.amount, p.unit, barrel(settings.value.barrel)) : null;
  const done = x.dose, old = v && (goodUntil(v) ?? day.value) < day.value;
  return (
    <li class={done ? 'done' : ''}>
      <button type="button" class="duerow" onClick={() => onOpen({ protocol: p, slot: x.slot, dose: done })}>
        <Cap c={p.color} size={16} />
        <span class="grow"><b>{p.name}</b><small>{done ? (done.status === 'skipped' ? `Skipped${done.reason ? `: ${done.reason.toLowerCase()}` : ''}` : [fmtTime(done.at), done.site && siteName(done.site)].filter(Boolean).join(', ')) : x.lateDays ? `Planned for ${relDay(x.slot.day, day.value)}` : dr ? `Draw ${num(dr.units, 1)} units (${barrelKind(barrel(settings.value.barrel))}), ${fmtTime(x.slot.time)}${old ? '. Vial past its date' : ''}` : fmtTime(x.slot.time)}</small></span>
        <span class="amt">{showDose(done?.amount ?? x.slot.step.amount, p.unit)}</span>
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
  const due = useMemo(() => dueOn(d.protocols, d.doses, t), [d, t]);
  const ns = useMemo(() => notices(d, t, view.value), [d, t]);
  const urgent = ns.filter((n) => n.tone === 'urgent'), rest = ns.filter((n) => n.tone !== 'urgent').slice(0, 3);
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
          {effects.length > 0 && <p class="hint">Side effects today: {effects.join(', ')}.</p>}
        </section>
        {rest.length > 0 && <section class="block span"><div class="bh"><h2>Worth knowing</h2></div>{rest.map((n) => <NoticeCard key={n.id} n={n} />)}</section>}
      </div>
      {dose && <DoseSheet {...dose} onClose={() => setDose(null)} />}
      {check && <CheckIn onClose={() => setCheck(false)} />}
      {adding && <ProtocolEditor onClose={() => setAdding(false)} />}
    </main>
  );
}
