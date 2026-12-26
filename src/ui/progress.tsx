import { signal } from '@preact/signals';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { effectName, measured, rate, SCANS, trend, weighIns } from '../core/body';
import { addDays, fmtDay } from '../core/dates';
import { offOn, unsettled } from '../core/breaks';
import { sayBreak } from './away';
import { byDose, fell, gapSeries, lastTrained, mainProtocol, SHOT_MIN, shotWeek, thenAndNow, type Overview } from '../core/insight';
import { byTotal } from '../core/exercises';
import { reportTotal, totalsOf } from '../core/totals';
import { partOf } from '../core/parts';
import { against, bodyWithin, ranged, ranges, stretchLine, within, type Range, type Span } from '../core/range';
import { inOrder, isRunning } from '../core/schedule';
import { dropped, lighterBody, reading, RECENT_DAYS, verdictOf, type LiftReport } from '../core/strength';
import { CM_PER_IN, fromKg, num, showDose, withKg } from '../core/units';
import type { Day } from '../core/types';
import { data, day, setSettings, settings, view } from '../store';
import { Body, Icon, Seg } from './bits';
import { GapChart, LineChart } from './charts';
import { arg, go } from './route';
import { workOf, type Work } from '../core/work';
import { workText, explain, tone, VERDICT, verdictText } from './train';
import { WeekBack } from './week';
import { doseBands, drawable, Hero } from './today';
import { moreText, sayTotal, setText } from './workout';

const pct = (r: number) => { const n = Math.round((r - 1) * 100); return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}%`; };
const repsUp = (l: LiftReport) => Math.round(l.now!.reps + (l.now!.rir ?? 0) - l.base!.reps - (l.base!.rir ?? 0));
/** The two tests anyone can do at home, against the first time they were done here. No verdict: one test a month is too little for one. */
function Tests({ from }: { from: Day | null }) {
  const d = data.value, t = day.value, u = settings.value.weightUnit, of = (k: 'chair' | 'gripKg') => bodyWithin(d.body, from, (x) => x[k] !== undefined);
  const rows = ([['chair', 'Chair stands in 30 seconds', (v: number) => `${v}`], ['gripKg', 'Grip', (v: number) => withKg(v, u, 1)]] as const).map(([k, name, say]) => ({ name, say, xs: of(k).map((x) => ({ day: x.id, v: x[k]! })) })).filter((r) => r.xs.length);
  return rows.length > 0 && <section class="block"><div class="bh"><h2>Simple tests</h2></div>
    <ul class="tn">{rows.map((r) => <li key={r.name}><h3>{r.name}</h3><p><small>{fmtDay(r.xs[0].day, t)}</small><b>{r.say(r.xs[0].v)}</b></p>{r.xs.length > 1 && <p class="is"><small>{fmtDay(r.xs.at(-1)!.day, t)}</small><b>{r.say(r.xs.at(-1)!.v)}</b></p>}</li>)}</ul>
    <p class="hint">{from ? 'Where this stretch began and your latest.' : 'Your first try and your latest.'} Do them the same way each time: a different chair or grip meter changes the number.</p></section>;
}
/** The tape and the scan beside the lifts, as they were read. They never touch the strength line. */
function Measured_({ from }: { from: Day | null }) {
  const t = day.value, u = settings.value.weightUnit, inch = settings.value.lengthUnit === 'in', xs = (['waistCm', 'fatPct', 'leanKg'] as const).flatMap((k) => measured(bodyWithin(data.value.body, from, (b) => !!b[k]), t).filter((x) => x.key === k));
  if (!xs.length) return null;
  const name = { waistCm: 'Waist', fatPct: 'Body fat', leanKg: 'Lean mass' }, say = (k: 'waistCm' | 'fatPct' | 'leanKg', v: number) => (k === 'waistCm' ? (inch ? `${num(v / CM_PER_IN, 1)} in` : `${num(v, 1)} cm`) : k === 'fatPct' ? `${num(v, 1)}%` : withKg(v, u, 1));
  return <section class="block"><div class="bh"><h2>Body measurements</h2></div>
    <ul class="tn plain">{xs.map((x) => <li key={x.key}><h3>{name[x.key]}{x.by && <small>, {SCANS.find((s) => s.v === x.by)!.l}</small>}</h3><p><small>{fmtDay(x.first.day, t)}</small><b>{say(x.key, x.first.v)}</b></p>{x.last && <p class="is"><small>{fmtDay(x.last.day, t)}</small><b>{say(x.key, x.last.v)}</b></p>}</li>)}</ul>
    {xs.some((x) => x.key !== 'waistCm') && <p class="hint">{from ? 'Where this stretch began and the latest, made the same way.' : 'First and latest made the same way.'} {xs.some((x) => x.key === 'leanKg') ? 'Lean mass counts water and organs too, so it is not a measure of muscle, and it does not touch your strength line.' : 'Another scale or scanner gives another number.'}</p>}</section>;
}
const picked = signal<Span>('all');
/** The chart for a stretch of the log. It says in words what the two ends are, since 100% is no longer the start. */
function Stretch({ o, r }: { o: Overview; r: Range }) {
  const d = data.value, u = settings.value.weightUnit, g = useMemo(() => ({ ...gapSeries(d, o), strength: stretchLine(o) }), [d, o]), st = o.strength, s = st.ratio;
  const kg = o.startKg && o.nowKg && !o.weighedFrom ? o.nowKg - o.startKg : null;
  const w = kg === null ? 'Too few weigh-ins to compare' : Math.abs(kg) < 0.3 ? 'Weight steady' : `${withKg(Math.abs(kg), u, 1)} ${kg < 0 ? 'lighter' : 'heavier'}`;
  const v = s === null ? null : verdictOf(s), as = s === null ? 'Too little lifting on both sides to compare strength' : v === 'holding' ? 'Strength held' : `Strength is ${v === 'up' ? 'up' : 'down'} ${num(Math.abs(s - 1) * 100, 0)}%`;
  const line = g.strength.length > 1 || g.weight.length > 1;
  return <section class="hero">{line && <GapChart from={r.from} start={o.start} end={o.asOf} weight={g.weight} strength={g.strength} dots={g.dots} steps={doseBands(d, o.asOf)?.filter((b) => b.to > o.start)} height={280} />}
    <p class="sub"><b>{w}. {as}.</b>{s !== null && ` It is the middle of ${st.counted} ${st.counted === 1 ? 'lift' : 'lifts'}.`}{st.down.length > 0 && ` Lower: ${st.down.slice(0, 3).map((l) => `${l.exercise.name.toLowerCase()} −${num((1 - l.ratio!) * 100, 0)}%`).join(', ')}${st.down.length > 3 ? ` and ${st.down.length - 3} more` : ''}.`}{line && ` Both lines leave from 100% on ${fmtDay(r.from, o.asOf)}.`}</p></section>;
}
export function Progress() {
  const d = data.value, t = day.value, full = view.value, u = settings.value.weightUnit;
  const p = mainProtocol(d);
  const all_ = useMemo(() => (full ? ranges(d, p, full) : []), [d, p, full]), r_ = all_.find((x) => x.v === picked.value) ?? all_.at(-1), from = r_ && r_.v !== 'all' ? r_.from : null;
  const o = useMemo(() => (full && from ? ranged(d, full, from) : full), [d, full, from]);
  const [allLifts, setAll] = useState(false);
  const [still_, setStill] = useState(false);
  const [allKept, setKept] = useState(false);
  const rows = useMemo(() => (full && p ? byDose(d, p, full).filter((x) => !from || x.to > from) : []), [d, full, p, from]);
  const sw = useMemo(() => (full && p ? shotWeek(d, p, full.map, t) : null), [d, full, p, t]);
  const rested = useMemo(() => lastTrained(d, o), [d, o]), lo = rested ?? o;
  const tn = useMemo(() => (lo ? thenAndNow(d, lo) : []), [d, lo]);
  const pts = weighIns(d.body), r = rate(pts, t);
  // a link can name the part it means
  useEffect(() => { if (arg.value) picked.value = 'all'; }, [arg.value]);
  useEffect(() => { if (arg.value) document.getElementById(arg.value)?.scrollIntoView(); }, [arg.value]);
  const begun = drawable(full, full && gapSeries(d, full));
  const choices = inOrder(d.protocols, d.doses, t).map((x) => x.p);
  const lifts = lo?.strength.lifts ?? [];
  const tallied = useMemo(() => d.exercises.filter((e) => !e.deleted && byTotal(e)).flatMap((ex) => { const r = reportTotal(ex, totalsOf(ex, d.workouts, d.breaks), o?.start ?? null, t); return r && r.last.day > addDays(t, -91) ? [r] : []; }), [d, o, t]);
  const work = useMemo(() => new Map(lo ? lo.strength.lifts.flatMap((l) => { const w = workOf(d, l.exercise, lo.start, lo.asOf); return w ? [[l.exercise.id, w] as [string, Work]] : []; }) : []), [d, lo]);
  const known = lifts.filter((l) => l.verdict !== 'unclear').sort((a, b) => a.ratio! - b.ratio!), unknown = lifts.filter((l) => l.verdict === 'unclear');
  const vol = (['up', 'same', 'down', 'loose'] as const).map((k) => [k, known.filter((l) => work.get(l.exercise.id)?.word === k).length] as const).filter(([, n]) => n);
  /** the best of 28 days can hide the last one: say so when that was a long way under */
  const lately = (l: LiftReport) => { const all = lo!.map.get(l.exercise.id) ?? [], fell_ = l.verdict !== 'below' && !unsettled(d.breaks, t, l.exercise.id) ? dropped(all, lo!.asOf) : null; if (fell_) return `. Lower for ${fell_.sessions.length} sessions now, ${num(fell_.drop * 100, 0)}% under the weeks before`; const last = all.filter((s) => !s.easy && s.day <= lo!.asOf).at(-1), r = last && l.verdict !== 'below' ? reading(last, all, lo!.start) : null; return r?.under && r.under >= 0.05 ? `. Last session ${setText(last!.best, l.exercise, true)}, ${num(r.under * 100, 0)}% under` : ''; };
  const aside = (l: LiftReport) => { const b = offOn(d.breaks, t, l.exercise.id); return b?.lifts?.length ? `. Set aside since ${fmtDay(b.from, t)}` : ''; };
  // the ones that moved are the news; the rest fold away once there are more than a few
  const still = known.filter((l) => tone(l) === 'holding'), shown = still.length > 3 && !still_ ? known.filter((l) => tone(l) !== 'holding') : known;
  const maxDev = Math.max(0.1, ...known.map((l) => Math.abs(l.ratio! - 1)));
  const lastFrom = from ?? (pts.length && pts[0].day < addDays(t, -400) ? addDays(t, -400) : undefined);
  const recentPts = lastFrom ? within(pts, lastFrom, (x) => x.day) : pts;
  return (
    <main>
      <div class="pagetitle"><h1>Progress</h1><button type="button" class="link" onClick={() => go('report')}>Report for your clinician</button></div>
      {begun && all_.length > 1 && <div class="span"><Seg label="Period" value={r_!.v} onChange={(v) => { picked.value = v; }} options={all_.map((x) => ({ v: x.v, l: x.l }))} /><p class="hint" role="status">{against(r_!, full!)}</p></div>}
      {begun && from ? <Stretch o={o!} r={r_!} /> : begun ? <Hero tall /> : <section class="hero start"><svg class="dream" viewBox="0 0 340 74" aria-hidden="true"><path d="M0 22C60 20 90 26 150 21S270 17 340 14L340 62C280 58 220 48 150 38S50 26 0 22Z" /><path class="a" d="M0 22C60 20 90 26 150 21S270 17 340 14" /><path class="b" d="M0 22C50 26 80 28 150 38S280 58 340 62" /></svg><p>Your strength and your weight will be drawn here, from the same start. Under them: each lift against its first weeks, what happened on each dose, and a look back at every week.</p><button type="button" class="btn" onClick={() => go('today')}>See what is next on Today</button></section>}
        {lifts.length > 0 && <section class="block" id="lifts"><div class="bh"><h2>{rested ? `Your lifts on ${fmtDay(rested.asOf, t)}` : 'Your lifts'}</h2></div>
          {rested && <p class="hint">The last session that counts. This is where they stood then, and it moves again after two sessions.</p>}
          <ul class="lifts">{shown.map((l) => <li key={l.exercise.id}><button type="button" onClick={() => go(`lift/${l.exercise.id}`)}><Body area={partOf(l.exercise)} /><span class="lname"><b>{l.exercise.name}</b><small>{explain(l, true)}{lately(l)}{aside(l)}</small></span>
            <span class={`dev ${tone(l)}`} aria-hidden="true">{Math.round((l.ratio! - 1) * 100) !== 0 && <i style={l.ratio! >= 1 ? { left: '50%', width: `${((l.ratio! - 1) / maxDev) * 50}%` } : { right: '50%', width: `${((1 - l.ratio!) / maxDev) * 50}%` }} />}</span>
            <span class={`lv ${tone(l)}`}><b>{lighterBody(l) ? (l.light === 'near' ? 'About even' : repsUp(l) > 0 ? `+${repsUp(l)} ${repsUp(l) === 1 ? 'rep' : 'reps'}` : 'Same reps') : pct(l.ratio!)}</b><small>{lighterBody(l) ? 'with less of you' : from && l.verdict === 'below' ? 'Lower' : verdictText(l)}</small>{work.get(l.exercise.id) && work.get(l.exercise.id)!.word !== 'loose' && <small class="vol">{workText(work.get(l.exercise.id)!)}</small>}</span></button></li>)}</ul>
          {vol.length > 0 && <p class="hint" id="vol">Volume a week: {vol.map(([k, n]) => `${{ up: 'up', same: 'level', down: 'down', loose: 'too uneven to say' }[k]} on ${n}`).join(', ')}. It is beside your strength, not part of it.</p>}
          {still.length > 3 && <button type="button" class="link" onClick={() => setStill(!still_)} aria-expanded={still_}>{still_ ? 'Show only what moved' : `${shown.length ? '' : 'All '}${still.length} holding`}</button>}{' '}
          {unknown.length > 0 && <><button type="button" class="link" onClick={() => setAll(!allLifts)} aria-expanded={allLifts}>{allLifts ? 'Hide' : 'Show'} {unknown.length} without a result</button>{allLifts && <ul class="rows">{unknown.map((l) => <li key={l.exercise.id}><button type="button" class="line" onClick={() => go(`lift/${l.exercise.id}`)}><Body area={partOf(l.exercise)} /><span class="grow"><b>{l.exercise.name}</b><small>{l.why}</small></span><Icon n="next" size={18} /></button></li>)}</ul>}</>}
          {known.length > 0 && <p class="hint">Your best of {rested ? `the ${RECENT_DAYS} days before that` : `the last ${RECENT_DAYS} days`} against {from ? `the four weeks around ${fmtDay(from, t)}` : 'your first weeks'}. Lowest first.</p>}
        </section>}
      {(begun || rows.length > 0) && <section class="block"><div class="bh"><h2>While on each dose</h2>{choices.length > 1 && <select aria-label="Compare by" class="small" value={p?.id} onChange={(e) => setSettings({ mainProtocolId: e.currentTarget.value })}>{choices.map((c) => <option key={c.id} value={c.id}>{c.name}{isRunning(c, t) ? '' : ' (stopped)'}</option>)}</select>}</div>
        {!rows.length ? <p class="empty">Add a peptide with its doses, and each one gets a row: what your weight, your lifts and your side effects did while you were on it.</p> : (<>
          {p?.endDate === t && <p class="note">Your last day on {p.name} is today. From here, your lifts and weight get a row of their own, held against your last two weeks on it.</p>}
          <ol class="doses">{[...rows].reverse().map((x) => { const names = fell(x.lifts); return <li key={`${x.step.id}${x.off ? '-off' : ''}`} class={x.current || x.off ? 'now' : ''}>
            <h3>{x.off ? (x === rows.at(-1) ? `Since stopping ${p!.name}` : `Off ${p!.name}`) : showDose(x.step.amount, p!.unit)} <small>{x.current ? 'now, ' : ''}{x.days < 14 ? `${x.days} ${x.days === 1 ? 'day' : 'days'}` : `${num(x.days / 7, 0)} weeks`} from {fmtDay(x.from, t)}</small></h3>
            <dl>
              <div><dt>Strength</dt><dd class={x.strength === null ? '' : verdictOf(x.strength) === 'below' ? 'below' : 'held'}>{x.near.length ? '–' : x.strength === null ? (x.alone && !x.lifts.length && x.days >= 14 ? '–' : x.days < 14 ? 'Too early' : 'Too few') : verdictOf(x.strength) === 'holding' ? 'Held' : pct(x.strength)}<small>{x.near.length ? 'no fair comparison' : x.strength !== null ? (x.alone && !x.off ? 'against its first two weeks' : `${x.done > x.lifts.length ? `${x.lifts.length} of ${x.done}` : x.lifts.length} lifts${x.first ? ', first two weeks' : ' compared'}`) : x.days < 14 && (x.current || x.off) ? `ready ${fmtDay(addDays(x.from, 13), t)}` : x.alone ? (x.current && x.days < 28 && rows[0] === x ? `ready ${fmtDay(addDays(x.from, 27), t)}` : o!.map.size && [...o!.map.values()].some((ss) => ss[0].day < x.from) ? 'no lift done twice in the two weeks before it' : 'no lifting that counts before it') : x.lifts.length ? 'one lift done often enough' : 'no lift twice on both sides'}</small></dd></div>
              <div><dt>Weight</dt><dd>{x.kg === null ? '–' : `${x.kg > 0 ? '+' : '−'}${withKg(Math.abs(x.kg), u)}`}{x.kg === null && x.days >= 7 && <small>needs two weigh-ins a week apart</small>}{x.pctPerWeek !== null && <small>{num(Math.abs(x.pctPerWeek), 1)}% a week{x.kgTo ? `, to ${fmtDay(x.kgTo, t)}` : ''}</small>}</dd></div>
              <div><dt>Protein</dt><dd>{x.protein === null ? '–' : `${num(x.protein, 0)} g`}<small>{x.protein === null ? 'not logged' : 'a day'}</small></dd></div>
              {x.pulse !== null && <div><dt>Resting pulse</dt><dd>{num(x.pulse, 0)}<small>on average</small></dd></div>}
              {x.sleep !== null && <div><dt>Sleep</dt><dd>{num(x.sleep, 1)} h<small>a night</small></dd></div>}
              {x.hrv !== null && <div><dt>HRV</dt><dd>{num(x.hrv, 0)} ms<small>overnight</small></dd></div>}
            </dl>
            {names.length > 0 && <p>{x.strength !== null && verdictOf(x.strength) !== 'below' ? 'But ' : ''}{names.slice(0, 4).map((l) => `${l.exercise.name.toLowerCase()} −${num((1 - l.ratio) * 100, 0)}%${l.before !== null && l.before <= 0.97 ? ' (already falling before it)' : ''}`).join(', ')}{names.length > 4 ? `, and ${names.length - 4} more` : ''}.</p>}
            {x.left.length > 0 && <p>{x.left.slice(0, 3).map((l, i) => <>{i > 0 && ' '}<button type="button" class="link" onClick={() => go(`lift/${l.exercise.id}`)}>{l.exercise.name}</button> went under its start range on {fmtDay(l.day, t)}, {l.into === 0 ? 'the first day' : `${l.into} ${l.into === 1 ? 'day' : 'days'} into`} {x.off ? 'being off it' : 'this dose'}.</>)}</p>}
            {x.near.length > 0 && <p class="hint">Time off close to the weeks compared: {x.near.map((b) => sayBreak(b, t).replace(/^./, (c) => c.toLowerCase())).join('; ')}.</p>}
            {x.effects.length > 0 && <p class="hint">{x.effects.map((e) => `${effectName(e.id)}, ${e.days} ${e.days === 1 ? 'day' : 'days'}`).join('. ')}.</p>}
          </li>; })}</ol>
          {from && rows.some((x) => x.from < from) && <p class="hint">Each dose that reaches into this stretch, read over its whole length.</p>}
          <p class="hint">This shows timing. It does not show that the dose caused it.</p><details><summary>How each figure is worked out</summary><p class="hint">Training, food and time changed too. A new dose is judged on its first two weeks until it is four weeks old. After that, strength compares the last two weeks on a dose with the two weeks before it, for lifts done at least twice in both. If you began lifting with your first dose, that one is held against its own first two weeks. A lift is named when it fell 8% or more, because less than that can be chance. Side effects count days logged as moderate or severe.{rows.some((x) => x.off) ? ' The time since you stopped is held against your last two weeks on it.' : ''}</p></details></>)}
      </section>}
      {tallied.length > 0 && <section class="block" id="totals"><div class="bh"><h2>By total reps</h2></div>
        <ul class="lifts">{tallied.map((r) => { const v = r.verdict; return <li key={r.exercise.id}><button type="button" onClick={() => go(`lift/${r.exercise.id}`)}><Body area={partOf(r.exercise)} /><span class="lname"><b>{r.exercise.name}</b><small>{sayTotal(r.last, r.exercise)} on {fmtDay(r.last.day, t)}{r.prev ? `, ${r.prev.reps === r.last.reps ? 'the same as' : `${moreText(r.last, r.prev)} than`} the time before` : ''}</small></span><span class={`lv ${v}`}><b>{v === 'unclear' ? '–' : pct(r.ratio!)}</b><small>{v === 'unclear' ? 'Not enough yet' : r.since ? `since ${fmtDay(r.since, t)}` : from && v === 'below' ? 'Lower' : VERDICT[v]}</small></span></button></li>; })}</ul>
        <p class="hint">Lifts done against the clock: every working rep of a session, at the same weight. They are not part of your strength line.</p></section>}
      {tn.length > 0 && <section class="block" id="kept"><div class="bh"><h2>Then and now</h2></div>
        <ul class="tn">{tn.slice(0, allKept ? 30 : 3).map((x) => { const say = (b: { kg: number; reps: number }) => setText(b, x.exercise, true); return <li key={x.exercise.id}><h3>{x.exercise.name}</h3><p><small>{fmtDay(x.then.day, t)}</small><b>{say(x.then)}</b><span>at {withKg(x.thenKg, u, 0)}</span></p><p class="is"><small>{fmtDay(x.now.day, t)}</small><b>{say(x.now)}</b><span>at {withKg(x.nowKg, u, 0)}</span></p></li>; })}</ul>
        {tn.length > 3 && <button type="button" class="link" aria-expanded={allKept} onClick={() => setKept(!allKept)}>{allKept ? 'Show fewer' : `Show all ${tn.length}`}</button>}
        <p class="hint">Sets you matched or beat with less of you to do it. Both sets happened, with a weigh-in within a week of each.</p></section>}
      <WeekBack />
      <div class="cols">
        {p && sw && <section class="block"><div class="bh"><h2>Days after your shot</h2></div>{from && <p class="hint">From your whole log: a shorter stretch has too few sessions to tell the days apart.</p>}
          <p>{sw.ready ? (sw.clear ? `You lift lightest ${sw.worst!.day === 0 ? 'on shot day' : sw.worst!.day === 1 ? 'the day after your shot' : `${sw.worst!.day} days after your shot`}: ${num(sw.spread * 100, 0)}% under ${sw.best!.day === 0 ? 'shot day' : sw.best!.day === 1 ? 'the day after it' : `day ${sw.best!.day}`}, your best.` : 'No day stands out beyond the usual ups and downs.')
            : sw.fixed ? 'Each of your lifts always falls on the same day after a shot, so there is nothing to compare it with. Swap two training days for a few weeks and this can tell you.' : `This needs ${SHOT_MIN} sessions on at least two different days after a shot.`}</p>
          <details><summary>See the days</summary>
          <div class="shotweek">{sw.days.map((x) => { const top = Math.max(0.03, ...sw.days.map((y) => Math.abs((y.score ?? 1) - 1))); const v = (x.score ?? 1) - 1; return <div key={x.day} class={x.score === null ? 'none' : ''}><span class="up">{x.score !== null && v >= 0 && <i style={{ height: `${(v / top) * 100}%` }} />}</span><span class="down">{x.score !== null && v < 0 && <i style={{ height: `${(-v / top) * 100}%` }} />}</span><b>{x.day === 0 ? 'Shot' : `+${x.day}`}</b><small>{x.score !== null ? pct(x.score) : `${x.sessions} of ${SHOT_MIN}`}</small><em>{[1.5, 0.7, 0.15].map((v) => <i key={v} class={x.felt !== null && x.felt > v ? 'on' : ''} />)}</em><span class="sr">{x.felt === null ? '' : `, side effects ${x.felt > 1.5 ? 'strong' : x.felt > 0.7 ? 'moderate' : x.felt > 0.15 ? 'mild' : 'none'}`}</span></div>; })}</div>
          <p class="hint">Bars compare each lift with the same lift on other days of the week, within two and a half weeks. The three marks under each day fill up from the bottom with stronger side effects.</p></details></section>}
        <Tests from={from} />
        <Measured_ from={from} />
        {pts.length > 0 && <section class="block"><div class="bh"><h2>Bodyweight</h2>{r && <span class="tag">{r.kgPerWeek < 0 ? '−' : '+'}{withKg(Math.abs(r.kgPerWeek), u)} a week</span>}</div>
          {recentPts.length < 2 ? <p class="empty">Two weigh-ins draw the first line.</p> : <><LineChart label="Bodyweight" height={170} pts={trend(recentPts).map((x) => ({ day: x.day, v: fromKg(x.kg, u) }))} dots={recentPts.map((x) => ({ day: x.day, v: fromKg(x.kg, u) }))} fmt={(v) => num(v, 0)} /><p class="hint">Dots are weigh-ins, the line smooths them.{r ? ` The rate is ${num(Math.abs(r.pctPerWeek), 1)}% of your bodyweight a week, over five weeks.` : ' A weekly rate needs four weigh-ins in the last five weeks.'}</p></>}
        </section>}
      </div>
      <p><button type="button" class="link" onClick={() => go('method')}>How all of this is worked out</button></p>
    </main>
  );
}
