import { useMemo, useState } from 'preact/hooks';
import { sayBreak } from './away';
import { Body, Icon } from './bits';
import { addDays, fmtDay } from '../core/dates';
import { arg } from './route';
import { headline, recap, weeksOf } from '../core/recap';
import { num, withKg } from '../core/units';
import { USUAL_WEEKS, weekSets } from '../core/volume';
import { data, day, settings, view } from '../store';

/** The work done this week, next to what is normal for this person. It says how much, and never how much it should be. */
export function Week() {
  const d = data.value, t = day.value, w = useMemo(() => weekSets(d, t), [d.workouts, d.exercises, d.breaks, t]);
  if (!w) return null;
  const top = Math.max(1, ...w.rows.map((r) => Math.max(r.now, r.usual ?? 0))), known = w.rows.some((r) => r.usual !== null);
  return (
    <section class="block" id="sets"><div class="bh"><h2>Sets this week</h2></div>
      <ul class="wk">{w.rows.map((r) => <li key={r.area}><span class="warea"><Body area={r.area} size={28} />{r.area}</span><i class="track" aria-hidden="true"><i style={{ width: `${(r.now / top) * 100}%` }} />{r.usual ? <b style={{ left: `calc(${(r.usual / top) * 100}% - 2px)` }} /> : null}</i><span class="n"><b>{r.now}</b>{r.usual !== null && <small><span class="sr">, </span>usual {r.usual}</small>}</span></li>)}</ul>
      <details><summary>What counts</summary><p class="hint">Working sets since Monday. Warm-ups, drop sets and misses are left out, and each lift counts once, for the part of the body it is filed under.{known ? ` The mark is your own average over the last ${w.of} full weeks${w.of < USUAL_WEEKS ? ' that count' : ''}, without time off. It is what you do, not a target.` : ' Your usual week shows up after two full ones without time off.'}</p></details>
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
