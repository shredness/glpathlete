import { Fragment } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { readParts, type Placed } from '../core/layout';
import { addDays, daysBetween, fmtTime, now, relDay, WEEKDAYS, weekday, fmtDay } from '../core/dates';
import { effectName, weighIns } from '../core/body';
import { byDose, firstWin, gapSeries, prior, stepsTaken, mainProtocol, shotWeek, startDay, type Overview } from '../core/insight';
import { verdictOf } from '../core/strength';
import { barrel, checkGap } from '../core/mix';
import { plan } from '../core/portion';
import { compound } from '../core/compounds';
import { notices, type Notice } from '../core/notices';
import { answered, dueOn, isRunning, lastTaken, nextSlot, kin, gapDays, stepOn, forgotten, type Due, pausesOf } from '../core/schedule';
import { siteName } from '../core/sites';
import type { Data } from '../core/types';
import { backFrom, days, offOn, SETTLE } from '../core/breaks';
import { convert, num, showDose, withKg } from '../core/units';
import { clock, data, day, setSettings, settings, view } from '../store';
import { Cap, Icon, Link, phone, refocus, toast } from './bits';
import { GapChart } from './charts';
import { CheckIn, wantCheck } from './checkin';
import { DoseSheet, GapsSheet, LogAll, type DoseTarget } from './dose';
import { wanted } from './install';
import { KeepCard, keepShown } from './keep';
import { ProtocolEditor } from './protocol';
import { go } from './route';
import { liftNames, topSet } from './train';
import { ArrangeSheet } from './arrange';
import { endBreak, OffNote, sayBreak } from './away';
import { ImportSheet } from './files';
import { draft, exById, nextRoutine, repeatWorkout, setText, startWorkout } from './workout';

/** The drugs behind the strip, in order, when there was more than one. */
function drugsTaken(d: Data, end: string) {
  const p = mainProtocol(d);
  if (!p || !compound(p.compoundId, p.route)?.incretin) return [];
  const all = d.protocols.filter((q) => !q.deleted && q.steps.length && compound(q.compoundId)?.incretin).map((q) => ({ name: q.name, from: stepsTaken(d, q, end)[0]?.from ?? '' })).filter((x) => x.from).sort((a, b) => a.from.localeCompare(b.from));
  return all.filter((x, i) => x.name !== all[i - 1]?.name);
}
export function doseBands(d: Data, end: string) {
  const p = mainProtocol(d);
  if (!p) return undefined;
  type Band = { from: string; to: string; label: string };
  const of = (q: typeof p): Band[] => {
    const st = stepsTaken(d, q, end), gaps = pausesOf(q).filter((x) => daysBetween(x.from, x.to) >= 13 && x.from < end);
    return st.flatMap(({ step: s, from }, i) => {
      const to = st[i + 1]?.from ?? (q.endDate && q.endDate < end ? q.endDate : end), g = gaps.find((x) => x.from > from && x.from < to);
      return [{ from, to: g?.from ?? to, label: showDose(s.amount, q.unit) }, ...(g ? [{ from: g.from, to, label: 'Off' }] : [])];
    });
  };
  // after a switch the whole story is one line: what came before this drug belongs on it too
  const kin2 = compound(p.compoundId, p.route)?.incretin ? d.protocols.filter((q) => q.id === p.id || (!q.deleted && q.steps.length && compound(q.compoundId)?.incretin)) : [p];
  const out: Band[] = [];
  for (const b of kin2.flatMap(of).sort((a, c) => a.from.localeCompare(c.from) || a.to.localeCompare(c.to))) {
    const last = out.at(-1);
    if (last && last.to > b.from) last.to = b.from;
    if (last && last.to < b.from) out.push({ from: last.to, to: b.from, label: 'Off' });
    out.push(b);
  }
  const last = out.at(-1);
  return [...out.filter((b) => b.to > b.from || b === last), ...(last && last.to < end ? [{ from: last.to, to: end, label: 'Off' }] : [])];
}

/** Whether there is a line to draw yet. Until there is, the top of the screen explains and the doses come first. */
export const drawable = (o: Overview | null, g: ReturnType<typeof gapSeries> | null) => !!o && !!g && (!!prior(data.value, o) || (g.strength.length > 1 && o.strength.ratio !== null) || g.weight.length > 2);
/** The sentence and picture at the top. */
const looks = (o: Overview) => o.strength.down.length > 0 && !o.strength.split && verdictOf(o.strength.ratio!) !== 'below';
const need = (o: Overview) => {
  const l = [...o.strength.lifts].sort((a, b) => b.totalSessions - a.totalSessions)[0];
  return l ? `Strength shows after four sessions of a lift. ${l.exercise.name} has ${l.totalSessions}` : 'Strength shows after four sessions of a lift';
};
/** One lift that has dropped while the rest held is named under the good news, not left for further down. */
function Look({ o }: { o: Overview }) {
  const l = o.strength.down[0];
  if (!l || !looks(o)) return null;
  const n = o.strength.down.length;
  return <button type="button" class="hero-look" onClick={() => go(n === 1 ? `lift/${l.exercise.id}` : 'progress/lifts')}><span>{n === 1 ? `One to look at: ${l.exercise.name.toLowerCase()}, ${num((1 - l.ratio!) * 100, 0)}% under your start` : `${n} to look at: ${o.strength.down.slice(0, 2).map((x) => x.exercise.name.toLowerCase()).join(' and ')}${n > 2 ? ' and more' : ''}`}</span><Icon n="next" size={18} /></button>;
}
export function Hero({ tall, onWeigh = () => go('today'), onAdd = () => go('peptides') }: { tall?: boolean; onWeigh?: () => void; onAdd?: () => void }) {
  const d = data.value, o = view.value, u = settings.value.weightUnit;
  const g = useMemo(() => (o ? gapSeries(d, o) : null), [d, o]);
  const s = o?.strength.ratio ?? null;
  const kg = o?.startKg && o.nowKg && d.body.filter((b) => !b.deleted && b.kg).length > 1 ? o.nowKg - o.startKg : null;
  const wTxt = kg === null ? null : Math.abs(kg) < 0.3 ? 'Weight steady' : `${withKg(Math.abs(kg), u, Math.abs(kg) < 1 ? 1 : 0)} ${kg < 0 ? 'lighter' : 'heavier'}`;
  const st = o?.strength, dn = st?.down.length ?? 0, v = s === null ? null : verdictOf(s);
  const share = dn === 1 ? `${st!.down[0].exercise.name.toLowerCase()} is down ${num((1 - st!.down[0].ratio!) * 100, 0)}%` : `${dn} of ${st?.counted} lifts are down`;
  // all bodyweight lifts, all at least as many reps: the number is lower because the body is
  const same = v === 'below' && dn === 0;
  const sTxt = s === null ? null : st!.split ? `${v === 'up' ? 'Stronger overall' : 'Holding overall'}, but ${share}` : v === 'up' ? `${num((s - 1) * 100, 0)}% stronger` : same ? 'As many reps as at your start' : v === 'below' ? `Strength is down ${num((1 - s) * 100, 0)}%` : `Strength is holding`;
  const bad = (v === 'below' && !same) || !!st?.split, line = bad ? [sTxt, wTxt] : [wTxt, sTxt];
  const old = !!o && o.strength.lifts.some((l) => l.totalSessions >= 4), since = o?.strength.since;
  const blank = !!o && v === 'below' && !same && !o.strength.lifts.some((l) => l.now?.rir !== undefined);
  if (!o || !drawable(o, g)) {
    const most = [...(o?.strength.lifts ?? [])].sort((a, b) => b.totalSessions - a.totalSessions)[0], n = most?.totalSessions ?? 0, kgs = d.body.some((b) => !b.deleted && b.kg), dosed = d.doses.some((x) => !x.deleted), plan = d.protocols.some((p) => !p.deleted);
    const win = o && firstWin(o), u2 = settings.value.weightUnit;
    const app = settings.value.logging === 'app';
    const todo: [boolean, string, string, () => void][] = [
      [kgs, kgs ? 'Weighed in' : 'Weigh in', kgs ? 'Weigh in most days if you can: the line smooths the ups and downs' : 'Today’s weight becomes 100%', () => onWeigh?.()],
      [dosed, dosed ? 'First dose logged' : plan ? 'Log your first dose' : 'Add what you take', plan ? 'It is waiting under Doses' : 'Doses then show up on their day', () => (plan ? go('peptides') : onAdd?.())],
      [n >= 4, n ? 'Do each lift on four days' : app ? 'Import your workouts' : settings.value.logging === 'after' ? 'Log your first workout' : 'Do your first workout', `${n ? `${most!.exercise.name}: ${n} of 4 so far. ${n >= 2 ? 'Your starting point is set' : 'The next one sets your starting point'}` : app ? 'From Hevy, Strong, Phoenix or a spreadsheet' : 'Pick a ready-made one or bring your log from Hevy or Strong'}. After four, you see your strength line`, () => go('train')],
    ];
    // a history longer than the first dose: the start is known, and only what comes after it is missing
    const set = todo.every(([ok]) => ok);
    return (
      <section class="hero start"><h1>Is your strength staying?</h1>
        <svg class="dream" viewBox="0 0 340 74" aria-hidden="true"><path d="M0 22C60 20 90 26 150 21S270 17 340 14L340 62C280 58 220 48 150 38S50 26 0 22Z" /><path class="a" d="M0 22C60 20 90 26 150 21S270 17 340 14" /><path class="b" d="M0 22C50 26 80 28 150 38S280 58 340 62" /></svg>
        <p>Your lifts and your weight both start at 100%. You are training for the gap between them.</p>
        {(!d.protocols.some((p) => !p.deleted) || d.protocols.some((p) => !p.deleted && compound(p.compoundId)?.incretin)) && <p class="proof">In a 40-week trial on tirzepatide, people who lifted three times a week {settings.value.weightUnit === 'lb' ? 'added 10 lb to their bench press. Those who did not lift lost 9 lb' : 'added 4.7 kg to their bench press. Those who did not lift lost 4.1 kg'}. <Link href="https://doi.org/10.1038/s41591-026-04752-5">The study</Link></p>}
        {win && <p class="win"><Icon n="star" size={18} /><span>{win.exercise.name} is already moving: {withKg(win.then.kg, u2)} × {win.then.reps}, then {withKg(win.now.kg, u2)} × {win.now.reps}.</span></p>}
        {set && <p><b>Your start is set.</b> It is your lifts in the four weeks around {fmtDay(o!.start, o!.asOf)}{o!.strength.lifts.length ? `, from the ${o!.strength.lifts.length} you have logged` : ''}. The line begins once a lift has been done on two more days after {fmtDay(addDays(o!.start, 7), o!.asOf)}. Your history before that is under Training, lift by lift.</p>}
        {!set && <ul class="todo">{todo.filter(([ok]) => ok).length > 0 && <li class="ok"><i><Icon n="check" size={14} /></i><span>{todo.filter(([ok]) => ok).map(([, t], i) => (i ? t.replace(/^./, (c) => c.toLowerCase()) : t)).join(', ')}</span></li>}{todo.filter(([ok]) => !ok).map(([, t, sub, run], i) => <li key={t} class={i ? '' : 'next'}><button type="button" onClick={run}><i /><span><b>{t}</b><small>{sub}</small></span><Icon n="next" size={18} /></button></li>)}</ul>}</section>
    );
  }
  // the strip under the chart says amounts, which mean something else once the drug changes
  const drugs = drugsTaken(d, o.asOf);
  const was = prior(d, o), fresh = !!was && s === null && !st!.back && o.weeks < 8 && !offOn(d.breaks, o.asOf);
  const more = <>{`Week ${o.weeks + 1}`}{!bad && !same && o.perKg && Math.abs(o.perKg - 1) > 0.015 ? `. Pound for pound, you are ${num(Math.abs(o.perKg - 1) * 100, 0)}% ${o.perKg > 1 ? 'stronger' : 'weaker'} than at your start` : ''}{s !== null ? (same ? '. Your body is the load on these lifts, so the line falls with your weight even while the reps hold' : bad ? (st!.split && dn === 1 ? '. The middle result still holds' : `. ${st!.split ? 'The middle result still holds' : `${dn} of ${st!.counted} lifts dropped`}: ${st!.down.slice(0, 3).map((l) => `${l.exercise.name.toLowerCase()} −${num((1 - l.ratio!) * 100, 0)}%`).join(', ')}`) : (st!.counted < 3 ? `. From ${st!.counted} ${st!.counted === 1 ? 'lift' : 'lifts'}` : tall ? `. ${num(s * 100, 0)}% is the middle of your ${st!.counted} lifts` : '')) : fresh ? `. 100% is your best in the four weeks around ${fmtDay(o.start, o.asOf)}, on the lifts you were already doing. The line goes on once a lift has been done on two more days after ${fmtDay(addDays(o.start, 7), o.asOf)}` : !old ? `. ${need(o)}` : ''}.{o.weighedFrom && daysBetween(o.start, o.weighedFrom) > 14 ? ` Weight is measured from ${fmtDay(o.weighedFrom, o.asOf)}, your first weigh-in.` : ''}{since && daysBetween(o.start, since) > 14 ? ` Strength is measured from ${fmtDay(since, o.asOf)}, ${st!.earlier ? 'from the first sessions that count. Earlier ones were easy or in time off.' : 'when these lifts were first logged. What happened before that is not known.'}` : ''}{blank ? ' If you have been holding back on purpose, mark those sessions easy or log the reps you had left.' : ''}</>;
  return (
    <section class="hero">
      {!tall && <h1>{(sTxt ? line : fresh ? [wTxt, 'Your start is set'] : [wTxt, st!.back ? `Coming back: ${st!.back.n} of ${st!.back.of} lifts ready to compare` : old ? (o.strength.lifts.some((l) => l.recentSessions > 0) ? 'Not enough yet to compare your lifts' : offOn(d.breaks, o.asOf) ? 'Time off, so your lifts wait' : 'No lifts logged in the last 28 days') : 'Your strength line comes next']).filter(Boolean).join('. ')}.</h1>}
      <GapChart before={was} start={o.start} end={o.asOf} weight={g!.weight} strength={g!.strength} dots={g!.dots} steps={doseBands(d, o.asOf)} height={tall ? 280 : innerHeight < 480 ? 96 : innerWidth < 640 ? 170 : 216} />
      {drugs.length > 1 && <p class="sub">{drugs.map((x) => `${x.name} from ${fmtDay(x.from, o.asOf)}`).join(', then ')}.</p>}
      {phone.value && !tall && !bad && !fresh && s !== null ? <details class="sub"><summary>Week {o.weeks + 1}, in more words</summary><p>{more}</p></details> : <p class="sub">{more}</p>}
      <Look o={o} />
    </section>
  );
}

export function NoticeCard({ n }: { n: Notice }) {
  return (
    <div class={`notice ${n.tone}`} role={n.tone === 'urgent' ? 'alert' : 'note'}>
      <Icon n={n.tone === 'good' ? 'star' : n.tone === 'todo' ? 'clock' : 'alert'} />
      <div><h3>{n.title}</h3><p>{n.body}</p>{n.list && (n.lead ? <ul class="dots">{n.list.map((x) => <li key={x}>{x}</li>)}</ul> : <details><summary>What to look at</summary><ul class="dots">{n.list.map((x) => <li key={x}>{x}</li>)}</ul></details>)}
        <details><summary>Why am I seeing this?</summary><p>{n.because}{n.source && <> Source: <Link href={n.source.url}>{n.source.label}</Link>.</>}</p></details>
        <div class="acts">{n.go && <button type="button" class="link" onClick={() => { if (n.go!.to === 'checkin') { go('today'); wantCheck.value = true; } else go(n.go!.to); }}>{n.go.label}</button>}{n.tone !== 'urgent' && <button type="button" class="link quiet" onClick={(e) => { refocus(e.currentTarget); void setSettings({ dismissed: { ...settings.value.dismissed, [n.id]: day.value } }); }}>Dismiss</button>}</div></div>
    </div>
  );
}

function DueRow({ x, onOpen }: { x: Due; onOpen: (t: DoseTarget) => void }) {
  const p = x.protocol, d = data.value;
  const done = x.dose, amount = x.slot.step.amount, t = day.value;
  const pl = done ? null : plan(p, d.vials, d.doses, amount, t, barrel(settings.value.barrel));
  const same = kin(p, d.protocols), last = done ? null : lastTaken(p, d.doses, undefined, same), was = last ? convert(last.amount, last.unit, p.unit) : null;
  const changed = was !== null && Math.abs(was - amount) > amount * 0.001 ? `First at ${showDose(amount, p.unit)}. Last was ${showDose(last!.amount, last!.unit)}` : '';
  const gap = done || x.missed ? null : checkGap(p, now(), d.doses, x.slot.step.schedule, compound(p.compoundId, p.route), same);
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
  const [checkOn, setCheckOn] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [arrange, setArrange] = useState(false);
  const [imp, setImp] = useState(false);
  const [more, setMore] = useState(false);
  const [ticked, setTicked] = useState(false);
  const due = useMemo(() => dueOn(d.protocols, d.doses, t, clock.value), [d, t, clock.value]);
  const open = due.filter((x) => !x.dose && !x.missed);
  // a long press on the icon, "Log a dose": straight to the one that is due
  useEffect(() => { if (wanted.value !== 'dose') return; wanted.value = null; if (open.length > 1) setAll(true); else if (open[0]) setDose({ protocol: open[0].protocol, slot: open[0].slot }); }, [wanted.value]);
  const [all, setAll] = useState(false);
  const [fill, setFill] = useState(false);
  // a weekly dose asks for itself in the list; these are the daily ones, gone by morning
  const often = d.protocols.filter((p) => isRunning(p, t) && stepOn(p, t) && gapDays(stepOn(p, t)!.schedule) < 5);
  const since0 = addDays(t, -14), left = s.dismissed.gaps && s.dismissed.gaps >= since0 ? addDays(s.dismissed.gaps, 1) : since0;
  const missing = useMemo(() => forgotten(often, d.doses, left, t, clock.value).map((x) => x.s.day).sort(), [d, t, clock.value, left]), gaps = missing.length, oldest = missing[0];
  const lastKg = weighIns(d.body).filter((x) => x.day <= t).at(-1), smooth = view.value?.nowKg ?? null;
  const line = useMemo(() => drawable(view.value, view.value ? gapSeries(d, view.value) : null), [d, view.value]);
  const ns = useMemo(() => notices(d, t, view.value), [d, t]);
  const named = !!view.value && !!line && looks(view.value), said = (n: Notice) => (named && !n.lead && n.id.startsWith('under-')) || (n.id.startsWith('backup-') && keepShown());
  const urgent = ns.filter((n) => n.tone === 'urgent' || n.lead), others = ns.filter((n) => !urgent.includes(n) && !said(n)), few = phone.value ? 0 : 2, rest = more ? others : others.slice(0, few);
  const body = d.body.find((b) => b.id === t && !b.deleted);
  const running = d.protocols.filter((p) => isRunning(p, t));
  const upcoming = running.map((p) => ({ p, n: nextSlot(p, addDays(t, 1), new Set(answered(p, d.doses, t, addDays(t, 60)).keys())) })).filter((x) => x.n).sort((a, b) => a.n!.day.localeCompare(b.n!.day))[0];
  const lastDone = d.workouts.filter((w) => !w.deleted).sort((a, b) => b.start.localeCompare(a.start));
  // someone who began weeks before the first weigh-in often knows what they weighed then, and that is the real 100%
  const firstKg = weighIns(d.body)[0]?.day, began = startDay(d), older = firstKg && began && daysBetween(began, firstKg) > 7 && daysBetween(firstKg, t) <= 21 ? began : null;
  const doneToday = lastDone.filter((w) => w.start.slice(0, 10) === t);
  const away = lastDone.length ? daysBetween(lastDone[0].start.slice(0, 10), t) : 0;
  const nextR = nextRoutine(), off = offOn(d.breaks, t), back = backFrom(d.breaks, t), aside = d.breaks.filter((b) => !b.deleted && b.lifts?.length && b.from <= t && !b.to);
  const mp = mainProtocol(d);
  const sw = useMemo(() => (view.value && mp ? shotWeek(d, mp, view.value.map, t) : null), [d, t]);
  const shot = mp && lastTaken(mp, d.doses), since = shot ? daysBetween(shot.at.slice(0, 10), t) : -1;
  const usual = sw?.clear && !doneToday.length ? (since === sw.worst!.day ? `Your lifts have usually run about ${num(sw.spread * 100, 0)}% lighter ${since === 0 ? 'on shot day' : since === 1 ? 'the day after a shot' : `${since} days after a shot`}. A lighter bar today would be normal for you.` : since === sw.best!.day ? `${since === 0 ? 'Shot day' : since === 1 ? 'The day after a shot' : `${since} days after a shot`} has been your strongest day.` : '') : '';
  const effects = Object.entries(body?.effects ?? {}).filter(([, v]) => v > 0).map(([k]) => effectName(k).toLowerCase());
  // off it, the question changes from what is due to what stayed
  const ended = mp?.endDate && mp.endDate < t && !running.some((p) => compound(p.compoundId, p.route)?.incretin) ? mp : null, offRow = ended && view.value ? byDose(d, ended, view.value).at(-1) : null;
  const over = ended ? `${ended.name} stopped on ${fmtDay(ended.endDate!, t)}. ${offRow?.off ? `Since then: ${[offRow.kg === null ? '' : Math.abs(offRow.kg) < 0.3 ? 'weight steady' : `${withKg(Math.abs(offRow.kg), s.weightUnit)} ${offRow.kg < 0 ? 'lighter' : 'heavier'}`, offRow.strength === null ? 'too early to compare your lifts' : verdictOf(offRow.strength) === 'holding' ? 'strength held' : `strength ${num(Math.abs(offRow.strength - 1) * 100, 0)}% ${offRow.strength > 1 ? 'up' : 'down'}`].filter(Boolean).join(', ')}.` : ''}` : '';
  // until the first steps are done they are the page: an empty block for each of them would ask the same thing twice
  const begun = d.workouts.some((w) => !w.deleted) || !!draft.value, plans = d.protocols.some((p) => !p.deleted), routines = d.routines.some((r) => !r.deleted), weighed = d.body.some((b) => !b.deleted) || plans || begun;
  // before there is a line to look at, the thing to do right now is worth more than the picture
  const first = !line && open.length > 0;
  // someone who set their own order keeps it; otherwise a dose due before there is a chart comes first
  const parts = s.today ? readParts(s.today) : readParts(first ? 'doses' : null), at = parts.findIndex((x) => x.id === 'chart'), shown = (x: Placed) => x.on && x.id !== 'chart';
  const lead = parts.slice(0, at).filter(shown), after = parts.slice(at + 1).filter(shown);
  // on a phone, what is done steps aside for what is not
  const done = due.filter((x) => x.dose), folds = phone.value && done.length > 1, listed = folds && !ticked ? due.filter((x) => !x.dose) : due;
  const doses = (
    <section class={`block${lead.some((x) => x.id === 'doses') ? ' before' : ''}`}><div class="bh"><h2>Doses</h2>{plans && <button type="button" class="link" onClick={() => go('peptides')}>All peptides</button>}</div>
          {listed.length > 0 && <ul class="rows">{listed.map((x) => <DueRow key={x.protocol.id + x.slot.key} x={x} onOpen={setDose} />)}</ul>}
          {folds && <button type="button" class="link" aria-expanded={ticked} onClick={() => setTicked(!ticked)}>{ticked ? 'Hide what is done' : `${listed.length ? '' : 'All '}${done.length} done`}</button>}
          {open.length > 1 && <button type="button" class="btn ghost wide" onClick={() => setAll(true)}>Log several as planned</button>}
          {!due.length && running.length > 0 && <p class="empty">Nothing due today.</p>}
          {gaps > 0 && <><p class="hint">{gaps} {gaps === 1 ? 'dose' : 'doses'} {oldest === addDays(t, -1) ? 'from yesterday' : gaps === 1 ? `from ${fmtDay(oldest, t)}` : `since ${fmtDay(oldest, t)}`} {gaps === 1 ? 'was' : 'were'} not logged.</p><div class="asked"><button type="button" class="link" onClick={() => setFill(true)}>Fill in</button>{oldest < addDays(t, -1) && <button type="button" class="link quiet" onClick={(e) => { refocus(e.currentTarget); const was = s.dismissed; void setSettings({ dismissed: { ...was, gaps: addDays(t, -1) } }); toast('Left as they are. You can still fill them in on the page of each peptide', () => setSettings({ dismissed: was })); }}>{gaps === 1 ? 'Leave it' : 'Leave them'}</button>}</div></>}
          {upcoming?.n && <p class="hint">Next: {upcoming.p.name}, {showDose(upcoming.n.step.amount, upcoming.p.unit)}, {relDay(upcoming.n.day, t)}.</p>}
          {over && <p>{over}{' '}<button type="button" class="link" onClick={() => go('progress')}>See it by dose</button></p>}
          {!running.length && !over && <div class="empty"><p>Add what you take and when. Doses then show up here on their day, with how much to draw.</p><button type="button" class="btn" onClick={() => setAdding(true)}>Add a peptide</button></div>}
        </section>);
  const training = (line || begun || routines) && <section class="block"><div class="bh"><h2>Training</h2><button type="button" class="link" onClick={() => go('train')}>All workouts</button></div>
          {draft.value ? <p class="empty">{draft.value.name} is open. It waits in the bar below until you finish it.</p> : (<>
            {doneToday.map((w) => <button type="button" key={w.id} class="line" onClick={() => go(`log/${w.id}`)}><Icon n="check" /><span class="grow"><b>{w.name}</b><small>Done today: {w.entries.slice(0, 3).map((e) => { const s = topSet(e); return `${exById(e.exerciseId).name}${s ? ` ${setText(s, exById(e.exerciseId))}` : ''}`; }).join(', ')}</small></span><Icon n="next" size={18} /></button>)}
            {off && <OffNote b={off} />}{aside.map((b) => <p key={b.id} class="hint">{sayBreak(b, t)}. <button type="button" class="link" onClick={() => endBreak(b)}>Count {b.lifts!.length === 1 ? 'it' : 'them'} again</button></p>)}
            {off ? <button type="button" class="btn ghost wide" onClick={() => go('train')}>Train anyway</button> : s.logging === 'app' ? <><button type="button" class={`btn wide${doneToday.length ? ' ghost' : ''}`} onClick={() => go('train')}>Log a workout</button><button type="button" class="btn ghost wide" onClick={() => setImp(true)}>Import workouts</button></> : nextR ? <button type="button" class={`btn wide${doneToday.length ? ' ghost' : ''}`} onClick={() => startWorkout(nextR)}>{s.logging === 'after' ? 'Log' : 'Start'} {nextR.name}</button> : lastDone.length ? <><button type="button" class={`btn wide${doneToday.length ? ' ghost' : ''}`} onClick={() => repeatWorkout(lastDone[0])}>{s.logging === 'after' ? 'Log' : 'Repeat'} {liftNames(lastDone[0])}</button><button type="button" class="btn ghost wide" onClick={() => startWorkout()}>{s.logging === 'after' ? 'Log something else' : 'Start an empty workout'}</button></> : <button type="button" class="btn wide" onClick={() => go('train')}>Set up your training</button>}{usual && <p class="hint">{usual}</p>}{back && <p class="hint">You were off for {days(back, t)} days. Warnings about a drop wait until {fmtDay(addDays(back.to!, SETTLE), t)}, so a few lower sessions raise no alarm.</p>}{!off && !back && away >= 21 && <p class="hint">{away} days since your last workout. Your numbers from then are filled in. If you start lighter on purpose, mark the workout easy and it stays out of your line.</p>}</>)}
        </section>;
  const checkin = (line || weighed) && <section class="block"><div class="bh"><h2>Check-in</h2></div>
          <button type="button" class="tiles" onClick={() => setCheck(true)}>
            <span><small><span class="sr">Check in. </span>Weight</small><b>{body?.kg ? withKg(body.kg, s.weightUnit) : 'Add'}</b>{!body?.kg && lastKg && daysBetween(lastKg.day, t) < 60 && <small>{withKg(lastKg.kg, s.weightUnit)}, {relDay(lastKg.day, t)}</small>}</span>
            <span><small>Protein</small><b>{body?.proteinG !== undefined ? `${body.proteinG} g` : 'Add'}</b>{s.proteinGoal && body?.proteinG !== undefined ? <i class="bar"><i style={{ width: `${Math.min(100, (body.proteinG / s.proteinGoal) * 100)}%` }} /></i> : null}</span>
            <span><small>Energy</small><b>{body?.energy ? ['Drained', 'Low', 'Okay', 'Good', 'Strong'][body.energy - 1] : 'Add'}</b></span>
          </button>
          {older && <><p class="hint">Your log begins on {fmtDay(older, t)}, before your first weigh-in. If you know what you weighed then, the change is counted from there.</p><button type="button" class="link" onClick={() => setCheckOn(older)}>Add your weight on {fmtDay(older, t)}</button></>}
          {line && lastKg && smooth !== null && daysBetween(lastKg.day, t) < 7 && Math.abs(lastKg.kg - smooth) > 0.8 && <p class="hint">The headline uses your smoothed weight, {withKg(smooth, s.weightUnit)}, so one light or heavy day does not steer it.</p>}
          {effects.length > 0 && <p class="hint">Side effects today: {effects.join(', ')}.{(body?.effects?.nausea ?? 0) >= 2 && running.some((p) => compound(p.compoundId, p.route)?.incretin) && <> Nausea is the most common side effect on the label. If it does not ease, or you cannot keep fluids down, call your provider. <Link href={compound('tirzepatide')!.source!.url}>Zepbound label</Link></>}</p>}
        </section>;
  const hero = <Hero onWeigh={() => setCheck(true)} onAdd={() => setAdding(true)} />;
  const put = (x: Placed) => <Fragment key={x.id}>{x.id === 'doses' ? (first || line || plans) && doses : x.id === 'training' ? training : checkin}</Fragment>;
  return (
    <main>
      <p class="date">{WEEKDAYS[weekday(t)]} {fmtDay(t)}</p>
      {parts[0].id === 'chart' && hero}
      {urgent.map((n) => <NoticeCard key={n.id} n={n} />)}
      {lead.map(put)}
      {parts[0].id !== 'chart' && <div>{hero}</div>}
      <div class="cols">
        {after.map(put)}
        <div class="span"><KeepCard /></div>
        {others.length > 0 && <section class="block span"><div class="bh"><h2>Worth knowing</h2></div>{!rest.length && <button type="button" class="line boxed" onClick={() => setMore(true)}><span class="grow"><b>{others[0].title}</b>{others.length > 1 && <small>and {others.length - 1} more</small>}</span><Icon n="next" size={18} /></button>}{rest.map((n) => <NoticeCard key={n.id} n={n} />)}{few > 0 && others.length > few && !more && <button type="button" class="btn ghost wide" onClick={() => setMore(true)}>Show {others.length - few} more</button>}</section>}
      </div>
      {line && <p class="hint tail"><button type="button" class="link" onClick={() => setArrange(true)}>Arrange this page</button></p>}
      {imp && <ImportSheet onClose={() => setImp(false)} />}
      {arrange && <ArrangeSheet onClose={() => setArrange(false)} />}
      {dose && <DoseSheet {...dose} onClose={() => setDose(null)} />}
      {fill && <GapsSheet of={often} from={left} asked onClose={() => setFill(false)} />}
      {all && <LogAll due={open} onClose={() => setAll(false)} />}
      {(check || wantCheck.value) && <CheckIn onClose={() => { setCheck(false); wantCheck.value = false; }} />}{checkOn && <CheckIn on={checkOn} onClose={() => setCheckOn(null)} />}
      {adding && <ProtocolEditor onClose={() => setAdding(false)} />}
    </main>
  );
}
