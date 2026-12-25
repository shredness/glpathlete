import { useMemo } from 'preact/hooks';
import { USUAL_WEEKS, weekSets } from '../core/volume';
import { data, day } from '../store';

/** The work done this week, next to what is normal for this person. It says how much, and never how much it should be. */
export function Week() {
  const d = data.value, t = day.value, w = useMemo(() => weekSets(d, t), [d.workouts, d.exercises, d.breaks, t]);
  if (!w) return null;
  const top = Math.max(1, ...w.rows.map((r) => Math.max(r.now, r.usual ?? 0))), known = w.rows.some((r) => r.usual !== null);
  return (
    <section class="block" id="week"><div class="bh"><h2>Sets this week</h2></div>
      <ul class="wk">{w.rows.map((r) => <li key={r.area}><span>{r.area}</span><i class="track" aria-hidden="true"><i style={{ width: `${(r.now / top) * 100}%` }} />{r.usual ? <b style={{ left: `calc(${(r.usual / top) * 100}% - 2px)` }} /> : null}</i><span class="n"><b>{r.now}</b>{r.usual !== null && <small><span class="sr">, </span>usual {r.usual}</small>}</span></li>)}</ul>
      <details><summary>What counts</summary><p class="hint">Working sets since Monday. Warm-ups, drop sets and misses are left out, and each lift counts once, for the part of the body it is filed under.{known ? ` The mark is your own average over the last ${w.of} full weeks${w.of < USUAL_WEEKS ? ' that count' : ''}, without time off. It is what you do, not a target.` : ' Your usual week shows up after two full ones without time off.'}</p></details>
    </section>
  );
}
