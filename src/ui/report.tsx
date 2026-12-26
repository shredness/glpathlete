import { useState } from 'preact/hooks';
import { effectName, measured, rate, SCANS, trend, trendOn, weighIns } from '../core/body';
import { WEEKDAYS, weekday, addDays, daysBetween, fmtDay } from '../core/dates';
import { compound } from '../core/compounds';
import { byDose, mainProtocol } from '../core/insight';
import { reactions, siteName } from '../core/sites';
import { verdictOf } from '../core/strength';
import { adherence, inOrder, isRunning, saySchedule, sortedSteps } from '../core/schedule';
import { CM_PER_IN, fromKg, num, showDose, withKg } from '../core/units';
import { data, day, settings, view } from '../store';
import { Field, Icon, Seg, Switch } from './bits';
import { LineChart } from './charts';
import { go } from './route';
import { sayBreak } from './away';
import { explain, verdictText } from './train';

/** One page to print or save as a PDF. Facts only, with the raw counts behind them. */
export function Report() {
  const d = data.value, t = day.value, o = view.value, u = settings.value.weightUnit;
  const [span, setSpan] = useState('90');
  const [lifts, setLifts] = useState(true);
  const [ask, setAsk] = useState('');
  // a period cannot begin before the log does, or the empty weeks read as missed ones
  const firstDay = [...d.doses.filter((x) => !x.deleted).map((x) => x.at.slice(0, 10)), ...d.body.filter((x) => !x.deleted).map((x) => x.id), ...d.workouts.filter((x) => !x.deleted).map((x) => x.start.slice(0, 10))].sort()[0] ?? t;
  const want = span === 'all' ? o?.start ?? t : addDays(t, -Number(span)), from = want < firstDay ? firstDay : want;
  // the weight is said since the start, so a drug that did part of that belongs here even when it ended before the period
  const since = o && o.start < from ? o.start : from;
  const ps = inOrder(d.protocols, d.doses, t).map((x) => x.p).filter((p) => p.steps.length && (!p.endDate || p.endDate >= (compound(p.compoundId)?.incretin ? since : from)));
  const pts = weighIns(d.body), tr = trend(pts), a = trendOn(tr, from) ?? tr.find((x) => x.day >= from)?.kg ?? null, b = tr.at(-1)?.kg ?? null, r = rate(pts, t);
  const body = d.body.filter((x) => !x.deleted && x.id >= from && x.id <= t);
  const eff = new Map<string, [number, number, number]>();
  for (const x of body) for (const [k, v] of Object.entries(x.effects ?? {})) if (v) { const e = eff.get(k) ?? [0, 0, 0]; e[v - 1]++; eff.set(k, e); }
  const answered = body.filter((x) => x.effects).length;
  const prot = body.filter((x) => x.proteinG !== undefined).map((x) => x.proteinG!);
  const inside = pts.filter((x) => x.day >= from && x.day <= t);
  const main = mainProtocol(d), rows = main && o ? byDose(d, main, o) : [], step = rows.at(-1), ad = main ? adherence(main, d.doses, from > sortedSteps(main)[0].from ? from : sortedSteps(main)[0].from, t) : null;
  const tables = main ? [{ p: main, rows }, ...(o ? ps.filter((p) => p.id !== main.id && compound(p.compoundId)?.incretin && compound(main.compoundId)?.incretin).map((p) => ({ p, rows: byDose(d, p, o).filter((r) => !r.off) })) : [])].filter((x) => x.rows.length) : [];
  const totals = [...eff].map(([k, v]) => [k, v.reduce((p, q) => p + q, 0)] as const).sort((x, y) => y[1] - x[1]), leads = totals.length > 0 && totals[0][1] >= 2 && totals[0][1] > (totals[1]?.[1] ?? 0);
  const some = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const moved = (now: number, was: number) => Math.abs(now / was - 1) < 0.005 ? 'steady' : `${now < was ? 'down' : 'up'} ${withKg(Math.abs(now - was), u)} (${num(Math.abs(now / was - 1) * 100, 1)}%)`;
  const inj = new Set(d.protocols.filter((p) => p.route === 'injection').map((p) => p.id)), shots = d.doses.filter((x) => !x.deleted && x.status === 'taken' && inj.has(x.protocolId) && x.at.slice(0, 10) >= from), hits = shots.filter((x) => x.reacted), sites = reactions(shots, 'site').slice(0, 4);
  const tests = ([['chair', '30-second chair stand', (v: number) => `${v}`], ['gripKg', 'Grip', (v: number) => withKg(v, u, 1)], ['pulse', 'Resting pulse', (v: number) => `${v}`]] as const).flatMap(([k, name, say]) => { const xs = d.body.filter((x) => !x.deleted && x[k] !== undefined && x.id <= t).sort((x, y) => x.id.localeCompare(y.id)); return xs.length ? [`${name}: ${say(xs[0][k]!)} on ${fmtDay(xs[0].id, t)}${xs.length > 1 ? `, ${say(xs.at(-1)![k]!)} on ${fmtDay(xs.at(-1)!.id, t)}` : ''}`] : []; });
  const sizes = measured(d.body, t).map((x) => { const say = (v: number) => (x.key === 'waistCm' ? (settings.value.lengthUnit === 'in' ? `${num(v / CM_PER_IN, 1)} in` : `${num(v, 1)} cm`) : x.key === 'fatPct' ? `${num(v, 1)}%` : withKg(v, u, 1)); return `${{ waistCm: 'Waist', fatPct: 'Body fat', leanKg: 'Lean mass' }[x.key]}${x.by ? ` (${SCANS.find((s) => s.v === x.by)!.l})` : ''}: ${say(x.first.v)} on ${fmtDay(x.first.day, t)}${x.last ? `, ${say(x.last.v)} on ${fmtDay(x.last.day, t)}` : ''}`; });
  const off = d.breaks.filter((x) => !x.deleted && x.from <= t && (x.to ?? t) >= from).sort((x, y) => x.from.localeCompare(y.from));
  const notes = body.filter((x) => x.note).slice(-8);
  return (
    <main class="report">
      <header class="pagehead noprint"><button type="button" class="icon" aria-label="Back" onClick={() => go('progress')}><Icon n="back" /></button><div class="grow"><h1>Report for your clinician</h1></div></header>
      <div class="noprint stack"><Seg label="Period" value={span} onChange={setSpan} options={[{ v: '30', l: '30 days' }, { v: '90', l: '90 days' }, { v: 'all', l: 'Since start' }]} /><Switch label="Include lifts" on={lifts} onChange={setLifts} /><Field label="Questions you want to ask" hint="One on each line. They print near the top, and are gone when you leave this page.">{(id, h) => <textarea id={id} aria-describedby={h} rows={2} value={ask} onInput={(e) => setAsk(e.currentTarget.value)} />}</Field><button type="button" class="btn" onClick={() => print()}>Print or save as PDF</button></div>
      <article>
        <h2>Self-reported log, {fmtDay(from, t)} to {fmtDay(t, '1999')}</h2><p class="hint">Entered by the patient in glpathlete. Not verified. {settings.value.sample ? 'This is sample data for an invented person.' : ''}</p>
        <p class="nameline"><span>Name</span><span>Date of birth</span></p>
        {main && step && <section class="lede"><h3>At a glance</h3><ul>
          <li><b>{main.name} {showDose(step.step.amount, main.unit)}</b>{step.off ? `, stopped ${fmtDay(main.endDate!, t)}` : `, ${saySchedule(step.step.schedule).toLowerCase()}, since ${fmtDay(step.from, t)}`}</li>
          {o?.startKg && o.nowKg && pts.length < 2 ? <li><b>Weight {withKg(pts.at(-1)!.kg, u)}</b> on {fmtDay(pts.at(-1)!.day, t)}, one weigh-in so far</li> : o?.startKg && o.nowKg && <li><b>Weight {moved(o.nowKg, o.startKg)}</b> since {fmtDay(o.weighedFrom ?? o.start, '1999')}{a && b && from > o.start ? `, ${moved(b, a)} in this period` : ''}</li>}
          {ad && ad.planned > 0 && <li><b>{ad.taken} of {ad.planned} planned doses taken</b> in this period{ad.missed ? `, ${ad.missed} with no entry` : ''}{ad.filled ? `. ${ad.filled} of them filled in when the plan was set up, not on the day` : ''}</li>}
          {lifts && o && o.strength.ratio !== null && <li><b>Strength {verdictOf(o.strength.ratio) === 'holding' ? 'holding' : `${num(Math.abs(o.strength.ratio - 1) * 100, 0)}% ${o.strength.ratio > 1 ? 'up' : 'down'}`}</b>, the middle of {o.strength.counted} lifts{o.strength.down.length ? `. Down: ${o.strength.down.slice(0, 3).map((l) => `${l.exercise.name.toLowerCase()} ${num((1 - l.ratio!) * 100, 0)}%`).join(', ')}` : ''}</li>}
          {leads ? <li><b>{effectName(totals[0][0])}</b> on {some(totals[0][1], 'day')}, the most frequent side effect</li> : totals.length > 0 && <li><b>Side effects logged:</b> {totals.slice(0, 4).map(([k]) => effectName(k).toLowerCase()).join(', ')}</li>}</ul></section>}
        {ask.trim() && <section><h3>Questions for this visit</h3><ul>{ask.split('\n').filter((x) => x.trim()).map((x, i) => <li key={i}>{x.trim()}</li>)}</ul></section>}
        {tables.map(({ p: main, rows }) => <div key={main.id}><h3>By dose of {main.name}</h3><div class="scrollx" tabIndex={0} role="region" aria-label={`By dose of ${main.name}`}><table class="tight"><thead><tr><th scope="col">Dose</th><th scope="col">From</th><th scope="col">Weight a week</th>{lifts && <th scope="col">Strength</th>}<th scope="col">Days with moderate or severe side effects</th>{rows.some((r) => r.pulse) && <th scope="col">Pulse</th>}</tr></thead><tbody>{rows.map((r) => <tr key={r.step.id + (r.off ? 'off' : '')}><th scope="row" class="nw">{r.off ? 'Stopped' : showDose(r.step.amount, main.unit)}</th><td class="nw">{fmtDay(r.from, t)}</td><td>{r.pctPerWeek === null ? '–' : `${r.pctPerWeek < 0 ? '−' : '+'}${num(Math.abs(r.pctPerWeek), 1)}%`}</td>{lifts && <td>{r.strength === null ? '–' : verdictOf(r.strength) === 'holding' ? 'Held' : `${r.strength > 1 ? '+' : '−'}${num(Math.abs(r.strength - 1) * 100, 0)}%`}{r.near.length ? ' *' : ''}</td>}<td>{r.effects.length ? r.effects.map((e) => `${effectName(e.id).toLowerCase()} ${e.days}`).join(', ') : 'none logged'}</td>{rows.some((x) => x.pulse) && <td>{r.pulse ? num(r.pulse, 0) : '–'}</td>}</tr>)}</tbody></table></div>{lifts && rows.some((r) => r.left.length) && <p>{rows.flatMap((r) => r.left.map((l) => `${l.exercise.name} went under its starting range on ${fmtDay(l.day, t)}, ${l.into} days ${r.off ? 'after stopping' : `into ${showDose(r.step.amount, main.unit)}`}.`)).join(' ')}</p>}<p class="hint">Strength: last two weeks on a dose against the two weeks before it.{lifts && rows.some((r) => r.near.length) ? ' * Not compared: time off in or just before those weeks, listed below.' : ''}</p></div>)}
        <h3>Taking</h3>
        {!ps.length && <p>Nothing recorded.</p>}
        {ps.map((p) => { const a2 = adherence(p, d.doses, from > sortedSteps(p)[0].from ? from : sortedSteps(p)[0].from, t), c = compound(p.compoundId, p.route); return <div key={p.id} class="med"><p><b>{p.name}</b>{c && c.name.toLowerCase() !== p.name.trim().toLowerCase() ? ` (${c.name.toLowerCase()})` : ''}, {p.route}{c ? `. ${c.approvalNote}` : ''}{d.vials.some((v) => !v.deleted && v.protocolId === p.id && v.waterMl) ? ' The patient mixes it from a vial of powder.' : ''}{isRunning(p, t) ? '' : ` Stopped ${fmtDay(p.endDate!, t)}.`}</p>
          <div class="scrollx" tabIndex={0} role="region" aria-label={`Doses of ${p.name}`}><table><thead><tr><th scope="col">From</th><th scope="col">Dose</th><th scope="col">Schedule</th></tr></thead><tbody>{sortedSteps(p).filter((s) => s.from <= t).map((s) => <tr key={s.id}><td>{fmtDay(s.from, '1999')}</td><td>{showDose(s.amount, p.unit)}</td><td>{saySchedule(s.schedule)}{s.schedule.every === 'days' && s.schedule.n % 7 === 0 ? `, ${WEEKDAYS[weekday(s.from)]}s` : ''}</td></tr>)}</tbody></table></div>
          {(() => { const m = new Map<string, number>(); for (const x of d.doses) if (!x.deleted && x.protocolId === p.id && x.status === 'taken' && x.at.slice(0, 10) >= from) { const k = showDose(x.amount, x.unit); m.set(k, (m.get(k) ?? 0) + 1); } return m.size > 0 && <p>Logged as taken in this period: {[...m].map(([k, n]) => `${n} of ${k}`).join(', ')}.</p>; })()}
          {a2.planned > 0 && <p>Against the plan: {a2.taken} of {a2.planned} planned doses logged as taken{a2.skipped ? `, ${a2.skipped} skipped` : ''}{a2.missed ? `, ${a2.missed} with no entry` : ''}.{a2.filled ? ` ${a2.filled} of those taken ${a2.filled === 1 ? 'was' : 'were'} filled in when the plan was set up, not on the day.` : ''}</p>}
          {(() => { const m = new Map<string, string[]>(); for (const x of d.doses) if (!x.deleted && x.protocolId === p.id && x.status === 'skipped' && x.at.slice(0, 10) >= from) { const k = x.reason?.toLowerCase() || 'no reason given'; m.set(k, [...(m.get(k) ?? []), (x.slot ?? x.at).slice(0, 10)]); } return m.size > 0 && <p>Skipped: {[...m].map(([k, on]) => `${k} (${on.length > 6 ? `${on.length} times` : on.sort().map((y) => fmtDay(y, t)).join(', ')})`).join(', ')}.</p>; })()}</div>; })}
        {hits.length > 0 && <><h3>Injection spots</h3><p>A reaction was noted after {hits.length} of {shots.length} shots{sites.length ? `: ${sites.map((x) => `${siteName(x.id).toLowerCase()} ${x.hit} of ${x.of}`).join(', ')}` : ''}.</p></>}
        <section class="keep"><h3>Weight</h3><p>{inside.length === 1 ? `One weigh-in in this period: ${withKg(inside[0].kg, u)} on ${fmtDay(inside[0].day, t)}.` : a && b && inside.length ? `${withKg(a, u)} to ${withKg(b, u)} (${b < a ? '−' : '+'}${num(Math.abs(b / a - 1) * 100, 1)}%), smoothed, from ${inside.length} weigh-ins. Last reading ${withKg(pts.at(-1)!.kg, u)} on ${fmtDay(pts.at(-1)!.day, t)}.` : 'No weigh-ins in this period.'}{r && inside.length > 1 ? ` Latest five weeks: ${r.pctPerWeek < 0 ? '−' : '+'}${num(Math.abs(r.pctPerWeek), 1)}% a week.` : ''}</p>
        {inside.length > 2 && <LineChart label="Bodyweight in this period" height={150} pts={trend(pts).filter((x) => x.day >= from).map((x) => ({ day: x.day, v: fromKg(x.kg, u) }))} dots={inside.map((x) => ({ day: x.day, v: fromKg(x.kg, u) }))} fmt={(v) => num(v, 0)} />}</section>
        <h3>Side effects</h3>{eff.size ? <div class="scrollx" tabIndex={0} role="region" aria-label="Side effects"><table><thead><tr><th scope="col">Effect</th><th scope="col">Mild</th><th scope="col">Moderate</th><th scope="col">Severe</th></tr></thead><tbody>{[...eff].sort((x, y) => y[1][2] * 9 + y[1][1] * 3 + y[1][0] - (x[1][2] * 9 + x[1][1] * 3 + x[1][0])).map(([k, v]) => <tr key={k}><td>{effectName(k)}</td>{v.map((n, i) => <td key={i}>{n || '–'}</td>)}</tr>)}</tbody></table></div> : <p>None recorded.</p>}<p>{eff.size ? 'Counted in days. ' : ''}Side effects were filled in on {answered} of {daysBetween(from, t) + 1} days.</p>
        {sizes.length > 0 && <><h3>Body measurements</h3><p>{sizes.join('. ')}.</p></>}
        {tests.length > 0 && <><h3>Simple tests</h3><p>{tests.join('. ')}.</p></>}
        {prot.length > 0 && <><h3>Protein</h3><p>Average {num(prot.reduce((x, y) => x + y, 0) / prot.length, 0)} g a day over {prot.length} logged days.</p></>}
        {lifts && o && o.strength.counted > 0 && <><h3>Strength since {fmtDay(o.strength.since ?? o.start, '1999')}</h3><p>Middle result of {o.strength.counted} lifts: {num(o.strength.ratio! * 100, 0)}% of start, from estimated one-rep maxes.{o.strength.since ? (o.strength.earlier ? ' Earlier sessions of these lifts were easy or in time off, so they are not counted.' : ' These lifts were first logged after the start, so earlier change is not known.') : ''}</p><div class="scrollx" tabIndex={0} role="region" aria-label="Lifts"><table><thead><tr><th scope="col">Lift</th><th scope="col">Result</th><th scope="col">Best sets</th></tr></thead><tbody>{o.strength.lifts.filter((l) => l.verdict !== 'unclear').slice(0, 40).map((l) => <tr key={l.exercise.id}><td>{l.exercise.name}</td><td>{num(l.ratio! * 100, 0)}%, {verdictText(l).toLowerCase()}</td><td>{explain(l)}</td></tr>)}</tbody></table></div></>}
        {lifts && off.length > 0 && <><h3>Time off training</h3><ul>{off.map((x) => <li key={x.id}>{sayBreak(x, t)}</li>)}</ul></>}
        {notes.length > 0 && <><h3>Notes</h3><ul>{notes.map((n) => <li key={n.id}>{fmtDay(n.id, t)}: {n.note}</li>)}</ul></>}
      </article>
    </main>
  );
}
