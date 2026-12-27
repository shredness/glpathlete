import { useMemo, useState } from 'preact/hooks';
import { sayBreak } from './away';
import { Body, Field, Icon, Link, Sheet } from './bits';
import { addDays, fmtDay, WEEKDAYS } from '../core/dates';
import { arg } from './route';
import { headline, recap, weeksOf } from '../core/recap';
import { AREAS } from '../core/exercises';
import { HELPED, helpsOf, partOf, unfiled } from '../core/parts';
import type { Exercise } from '../core/types';
import { num, withKg } from '../core/units';
import { strays, USUAL_WEEKS, weekSets } from '../core/volume';
import { data, day, put, settings, view } from '../store';

/** Where a lift is filed. Until someone chooses, it stands where its name puts it. */
export function PartField({ ex, label = ex.name, hint }: { ex: Exercise; label?: string; hint?: string }) {
  const open = unfiled(ex);
  return <Field label={label} hint={hint}>{(id, h) => <select id={id} aria-describedby={h} value={open ? '' : partOf(ex)} onChange={(e) => void put('exercises', { ...ex, area: e.currentTarget.value, filed: true })}>{open && <option value="" disabled>Choose</option>}{AREAS.map((a) => <option key={a} value={a}>{a === 'Other' ? 'Other, none of these' : a}</option>)}</select>}</Field>;
}
/** What else it works. Until someone chooses, it is what their app said, else what is usual for a lift of that name. */
export function HelpField({ ex }: { ex: Exercise }) {
  const on = helpsOf(ex), part = partOf(ex);
  return <fieldset><legend>Also works</legend><div class="chips">{HELPED.filter((a) => a !== part).map((a) => <button type="button" key={a} class={`chip${on.includes(a) ? ' on' : ''}`} aria-pressed={on.includes(a)} onClick={() => void put('exercises', { ...ex, helps: on.includes(a) ? on.filter((x) => x !== a) : [...on, a], helpsSet: true })}>{a}</button>)}</div><p class="hint">Each of these gets half a set for every set of this lift, in the total with help. Your strength line does not change.</p></fieldset>;
}
function PartsSheet({ onClose }: { onClose: () => void }) {
  const d = data.value, t = day.value;
  // the list as it was on opening: one that has just been filed stays where it is, to be changed again
  const [ids] = useState(() => strays(d, t).map((x) => ({ id: x.e.id, sets: x.sets })));
  const seen = new Set(d.workouts.filter((w) => !w.deleted).flatMap((w) => w.entries.map((e) => e.exerciseId))), at = new Map(d.exercises.map((e) => [e.id, e]));
  const [read] = useState(() => d.exercises.filter((e) => !e.deleted && !e.filed && e.area === 'Other' && seen.has(e.id) && !unfiled(e)).map((e) => e.id));
  return <Sheet title="Which part of the body?" onClose={onClose}>
    {ids.length > 0 && <p>These names do not say what they train, so their sets count under Other. Pick where each belongs. It is saved as you pick.</p>}
    {ids.map(({ id, sets }) => { const e = at.get(id); return e && <PartField key={id} ex={e} hint={sets ? `${sets} working ${sets === 1 ? 'set' : 'sets'} in the last few weeks` : 'Not done in the last few weeks'} />; })}
    {read.length > 0 && <details><summary>{read.length} read from {read.length === 1 ? 'its name' : 'their names'}</summary>{read.map((id) => { const e = at.get(id); return e && <PartField key={id} ex={e} />; })}</details>}
    <p class="hint">A lift counts as a full set for its main part. What it also works is on the page of the lift. This changes where sets are counted and never your strength line.</p>
  </Sheet>;
}
/** The work done this week, next to what is normal for this person. It says how much, and never how much it should be. */
export function Week() {
  const d = data.value, t = day.value, w = useMemo(() => weekSets(d, t), [d.workouts, d.exercises, d.breaks, d.settings.weekStart, t]);
  const lost = useMemo(() => strays(d, t).length, [d.workouts, d.exercises, d.settings.weekStart, t]), [file, setFile] = useState(false);
  if (!w) return null;
  const top = Math.max(1, ...w.rows.map((r) => Math.max(r.all, r.usual ?? 0))), known = w.rows.some((r) => r.usual !== null), helped = w.rows.some((r) => r.all > r.now);
  return (
    <section class="block" id="sets"><div class="bh"><h2>Sets this week</h2></div>
      <ul class="wk">{w.rows.map((r) => <li key={r.area}><span class="warea"><Body area={r.area} size={28} />{r.area}</span><i class="track" aria-hidden="true">{r.all > r.now && <i class="help" style={{ width: `${(r.all / top) * 100}%` }} />}<i style={{ width: `${(r.now / top) * 100}%` }} />{r.usual ? <b style={{ left: `calc(${(r.usual / top) * 100}% - 2px)` }} /> : null}</i><span class="n"><b>{r.now}</b>{r.usual !== null && (r.now > 0 || r.usual > 0) && <small><span class="sr">, </span>usual {r.usual}</small>}{r.all > r.now && <small class="withhelp"><span class="sr">, </span>{num(r.all, 1)} with help</small>}</span></li>)}</ul>
      {lost > 0 && <button type="button" class="link" onClick={() => setFile(true)}>Sort out {lost} {lost === 1 ? 'lift' : 'lifts'} under Other</button>}
      {file && <PartsSheet onClose={() => setFile(false)} />}
      <details><summary>What counts</summary><p class="hint">Working sets since {WEEKDAYS[d.settings.weekStart]}, the day your week starts on. You can change it under You. Warm-ups, drop sets and misses are left out, and each lift counts for the part of the body it is filed under: those are the direct sets.{known ? ` The mark is your own average over the last ${w.of} full weeks${w.of < USUAL_WEEKS ? ' that count' : ''}, without time off. It is what you do, not a target.` : ' Your usual week shows up after two full ones without time off.'}</p>{helped && <p class="hint">“With help” adds half a set for each part a lift also works, so a bench press gives half to triceps and shoulders. Half is what <Link href="https://doi.org/10.1007/s40279-025-02344-w">fitted 67 training studies best</Link>, a way of counting and not something measured in you. You can change what a lift also works on its page.</p>}</details>
    </section>
  );
}

/** One finished week at a time. It says what happened, with no score to keep up. */
export function WeekBack() {
  const d = data.value, t = day.value, o = view.value, u = settings.value.weightUnit, span = useMemo(() => weeksOf(d, t), [d, t]), [back, setBack] = useState(0), [open, setOpen] = useState(arg.value === 'week');
  const at = span && addDays(span.last, -7 * back), r = useMemo(() => (at ? recap(d, o, at, day.value) : null), [d, o, at, day.value]);
  if (!span || !at || !r) return null;
  const list = (xs: string[]) => xs.map((x, i) => (i ? x.toLowerCase() : x)).join(', ');
  const rows: [string, string][] = [];
  if (r.bests.length) rows.push(['Best yet', list(r.bests.map((x) => x.exercise.name))]);
  if (r.heavy.length) rows.push(['Heaviest yet', list(r.heavy.map((x) => x.name))]);
  if (r.held.length) rows.push(['Held', list(r.held.map((x) => x.name))]);
  if (r.soft.length) rows.push(['A little under', list(r.soft.map((x) => x.name))]);
  if (r.under.length) rows.push(['Lower', list(r.under.map((x) => `${x.exercise.name} −${num((1 - x.ratio) * 100, 0)}%`))]);
  if (r.kg !== null) rows.push(['Weight', Math.abs(r.kg) < 0.1 ? 'Steady' : `${withKg(Math.abs(r.kg), u)} ${r.kg < 0 ? 'lighter' : 'heavier'}`]);
  if (r.doses) rows.push(['Doses', `${r.doses.taken} of ${r.doses.planned} taken${r.doses.skipped ? `, ${r.doses.skipped} skipped` : ''}`]);
  if (r.protein) rows.push(['Protein', `${num(r.protein.g, 0)} g a day, logged on ${r.protein.days} ${r.protein.days === 1 ? 'day' : 'days'}`]);
  if (r.effects.length) rows.push(['Side effects', r.effects.map((x) => `${x.name.toLowerCase()} on ${x.days} ${x.days === 1 ? 'day' : 'days'}`).join(', ')]);
  return (
    <section class="block" id="week"><div class="bh"><h2>{back ? 'Week of ' : 'Last week, from '}{fmtDay(at, t)}</h2><span class="wknav"><button type="button" class="icon" aria-label="The week before" disabled={at <= span.first} onClick={() => setBack(back + 1)}><Icon n="back" /></button><button type="button" class="icon" aria-label="The week after" disabled={!back} onClick={() => setBack(back - 1)}><Icon n="next" /></button></span></div>
      <p class="lead" role="status">{headline(r)}{r.sets ? `. ${r.sets} working sets.` : '.'}</p>
      {r.off && <p class="hint">{sayBreak(r.off, t)}.</p>}
      {rows.length > 0 && <button type="button" class="link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Show less' : 'See the week'}</button>}
      {open && rows.length > 0 && <dl class="back">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
      {open && (r.held.length > 0 || r.soft.length > 0 || r.under.length > 0) && <details><summary>How lifts are read here</summary><p class="hint">The best of that week against the four weeks before it. Within 3% is held, up to 8% under is an ordinary week, and only more than that is called lower. One week is a small sample: the line above is the one to trust.</p></details>}
    </section>
  );
}
