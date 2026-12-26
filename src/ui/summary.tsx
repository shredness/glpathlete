import { useMemo, useState } from 'preact/hooks';
import { effectName, rate, trend, trendOn, weighIns } from '../core/body';
import { compound } from '../core/compounds';
import { addDays, daysBetween } from '../core/dates';
import { byDose, mainProtocol, turned, type Overview } from '../core/insight';
import { adherence, inOrder, isRunning, saySchedule, sortedSteps } from '../core/schedule';
import { HOLD, lighterBody, verdictOf } from '../core/strength';
import type { Data, Day } from '../core/types';
import { num, showDose, withKg } from '../core/units';
import { data, day, settings, view } from '../store';
import { sayBreak } from './away';
import { Field, Seg, Sheet, Switch, toast } from './bits';
import { explain, verdictText } from './train';

const signed = (v: number, d = 1) => `${v < 0 ? '−' : '+'}${num(Math.abs(v), d)}%`;
/**
 * The log in words, for someone to paste into whichever AI they use. The app has already worked out every result by its
 * own rules and says so, because a model asked to work them out again gets them wrong. Notes never go in.
 */
export function summaryText(d: Data, o: Overview | null, t: Day, x: { days: number; names: boolean; ask: string }): string {
  const u = d.settings.weightUnit, from = x.days ? addDays(t, -x.days) : o?.start ?? t, out: string[] = [], add = (h: string, xs: (string | false | null | undefined)[]) => { const ys = xs.filter(Boolean); if (ys.length) out.push(`${h}\n${ys.map((y) => `- ${y}`).join('\n')}`); };
  const live = inOrder(d.protocols, d.doses, t).map((x) => x.p).filter((p) => p.steps.length && p.steps.some((s) => s.from <= t) && (!p.endDate || p.endDate >= from));
  const called = (p: (typeof live)[number]) => (x.names ? p.name : `Item ${live.indexOf(p) + 1}${compound(p.compoundId)?.incretin ? ' (a weight-loss drug)' : ''}`);
  out.push(`My training log, ${from} to ${t}, from the app glpathlete.\nEvery result below was worked out by the app's fixed rules. Take them as given and do not work them out again.`);
  add('How to answer', ['Use only what is here. If it cannot answer my question, say what is missing.', 'Things that happened at the same time did not necessarily cause each other. Say so when it applies.', 'Do not suggest a dose, a change of dose or a time to take it. That is for my prescriber.', 'Do not flatter me.']);
  if (o?.strength.counted) add(`Strength against my start (${o.strength.since ?? o.start}). Within ${HOLD * 100}% either way counts as holding`, [`Middle result of ${o.strength.counted} lifts: ${num(o.strength.ratio! * 100, 0)}% of start.`, ...o.strength.lifts.filter((l) => l.verdict !== 'unclear').slice(0, 25).map((l) => { const w = turned(d, o, l.exercise.id); return `${l.exercise.name}: ${verdictText(l).toLowerCase()}${lighterBody(l) ? '' : `, ${num(l.ratio! * 100, 0)}%`}. ${explain(l)}.${w ? ` Under its range since ${w.since}.` : ''}`; })]);
  else add('Strength', ['Not enough sessions yet for a result.']);
  const pts = weighIns(d.body), tr = trend(pts), a = trendOn(tr, from) ?? tr.find((p) => p.day >= from)?.kg, b = tr.at(-1)?.kg, r = rate(pts, t), inside = pts.filter((p) => p.day >= from);
  if (a && b && inside.length > 1) add('Bodyweight', [`${withKg(a, u)} to ${withKg(b, u)} (${signed((b / a - 1) * 100)}), smoothed, from ${inside.length} weigh-ins.`, r && `Last five weeks: ${signed(r.pctPerWeek)} of bodyweight a week.`]);
  add('Taking', live.map((p) => { const s0 = sortedSteps(p)[0].from, ad = adherence(p, d.doses, from > s0 ? from : s0, t); return `${called(p)}, ${p.route}${isRunning(p, t) ? '' : `, stopped ${p.endDate}`}: ${sortedSteps(p).filter((s) => s.from <= t).map((s) => `${showDose(s.amount, p.unit)} ${saySchedule(s.schedule).toLowerCase()} from ${s.from}`).join(', then ')}.${ad.planned ? ` ${ad.taken} of ${ad.planned} planned doses logged.` : ''}`; }));
  const main = mainProtocol(d);
  if (main && o && live.includes(main)) add(`While on each dose of ${called(main)}. Strength compares the last two weeks on a dose with the two weeks before it`, byDose(d, main, o).map((y) => [`${y.off ? 'Off it' : showDose(y.step.amount, main.unit)}, ${y.from} to ${y.to}: strength ${y.strength === null ? 'not known' : verdictOf(y.strength) === 'holding' ? 'held' : signed((y.strength - 1) * 100, 0)}`, y.pctPerWeek !== null && `weight ${signed(y.pctPerWeek)} a week`, y.protein !== null && `protein ${num(y.protein, 0)} g a day`, y.sleep !== null && `sleep ${num(y.sleep, 1)} h a night`, y.pulse !== null && `resting pulse ${num(y.pulse, 0)}`, y.hrv !== null && `HRV ${num(y.hrv, 0)} ms`, y.effects.length > 0 && `moderate or severe ${y.effects.map((e) => `${effectName(e.id).toLowerCase()} on ${e.days} ${e.days === 1 ? 'day' : 'days'}`).join(', ')}`].filter(Boolean).join('; ') + '.'));
  const body = d.body.filter((y) => !y.deleted && y.id >= from && y.id <= t), mean = (k: 'proteinG' | 'sleepH' | 'pulse' | 'hrv', name: string, unit: string, p = 0) => { const xs = body.flatMap((y) => (y[k] !== undefined ? [y[k]!] : [])); return xs.length >= 5 && `${name}: ${num(xs.reduce((m, v) => m + v, 0) / xs.length, p)} ${unit}, from ${xs.length} days.`; };
  add('Averages in this period', [mean('proteinG', 'Protein', 'g a day'), !!d.settings.proteinGoal && `My own protein target: ${d.settings.proteinGoal} g.`, mean('sleepH', 'Sleep', 'hours a night', 1), mean('pulse', 'Resting pulse', 'a minute'), mean('hrv', 'Overnight HRV', 'ms')]);
  const n = d.workouts.filter((w) => !w.deleted && w.start.slice(0, 10) >= from && w.start.slice(0, 10) <= t);
  add('Training', [n.length > 0 && `${n.length} workouts, ${num((n.length * 7) / Math.max(7, daysBetween(from, t) + 1), 1)} a week${n.some((w) => w.easy) ? `, ${n.filter((w) => w.easy).length} of them planned easy` : ''}.`, ...d.breaks.filter((y) => !y.deleted && y.from <= t && (y.to ?? t) >= from).map((y) => `${sayBreak(y, t)}.`)]);
  out.push(`My question: ${x.ask.trim() || 'What stands out here, and what would be worth logging to know more?'}`);
  return out.join('\n\n');
}

export function SummarySheet({ onClose }: { onClose: () => void }) {
  const [span, setSpan] = useState('90'), [names, setNames] = useState(true), [ask, setAsk] = useState('');
  const text = useMemo(() => summaryText(data.value, view.value, day.value, { days: Number(span), names, ask }), [data.value, span, names, ask]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); } catch {
      // an old browser, or a page inside another one
      const el = document.querySelector<HTMLTextAreaElement>('.copytext')!; el.focus(); el.select();
      if (!document.execCommand('copy')) return toast('Copying is blocked here. The text is selected, so copy it by hand.', undefined, true);
    }
    toast('Copied. Paste it into the AI you use'); onClose();
  };
  return (
    <Sheet title="Copy my summary for an AI" live onClose={onClose} foot={<button type="button" class="btn" onClick={copy}>Copy the text</button>}>
      <p>This app has no AI in it and sends nothing. You paste the text where you like, and whoever runs that AI can then read it.</p>
      <Seg label="Period" value={span} onChange={setSpan} options={[{ v: '30', l: '30 days' }, { v: '90', l: '90 days' }, { v: '0', l: 'Since start' }]} />
      <Switch label="Name my peptides" hint="Off, they are called Item 1, Item 2 and so on." on={names} onChange={setNames} />
      <Field label="Your question">{(id) => <textarea id={id} rows={2} maxLength={500} placeholder="Why did my bench stop moving?" value={ask} onInput={(e) => setAsk(e.currentTarget.value)} />}</Field>
      <Field label="Exactly what is copied" hint={settings.value.sample ? 'From the sample data of an invented lifter.' : 'Your notes are left out.'}>{(id, h) => <textarea id={id} aria-describedby={h} class="copytext" rows={12} readOnly value={text} />}</Field>
    </Sheet>
  );
}
