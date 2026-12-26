import { useState } from 'preact/hooks';
import { backAlready, days, dosesWithin, offOn, sayWhy, SETTLE, WHY } from '../core/breaks';
import { addDays, daysBetween, fmtDay } from '../core/dates';
import { startOk } from '../core/backup';
import { showDose } from '../core/units';
import type { Break, Day } from '../core/types';
import { data, day, edit, put, remove, save, uid } from '../store';
import { Field, Icon, Link, Seg, Sheet, Switch, toast } from './bits';
import { exById } from './workout';

const DETRAIN = 'https://doi.org/10.1111/sms.12047';
const live = () => data.value.breaks.filter((b) => !b.deleted).sort((a, b) => b.from.localeCompare(a.from));
export const sayBreak = (b: Break, t: string) => `${b.lifts?.length ? `${b.lifts.map((id) => exById(id).name).join(', ')} set aside, ${sayWhy(b)}` : sayWhy(b).replace(/^./, (c) => c.toUpperCase())}, ${b.to ? (b.to === b.from ? fmtDay(b.from, t) : `${fmtDay(b.from, t)} to ${fmtDay(b.to, t)}`) : `since ${fmtDay(b.from, t)}`}`;

/** Ends it the day before today. One that only began today never happened. */
export async function endBreak(b: Break) {
  // two phones can each have begun one: being back ends them all
  const t = day.value, all = b.lifts?.length ? [b] : live().filter((x) => !x.lifts?.length && offOn([x], t));
  if (await save(all.map((x) => ({ c: 'breaks' as const, r: x.from >= t ? { ...x, deleted: true } : { ...x, to: addDays(t, -1) } })))) toast(b.lifts?.length ? 'Counting again from today' : 'Welcome back. Your lifts count again from today', () => save(all.map((x) => ({ c: 'breaks' as const, r: x }))));
}

/** Time off, put where it can be found and never in the way. */
export function Away() {
  const t = day.value, all = live(), [open, setOpen] = useState<Break | 'new' | null>(null), [more, setMore] = useState(false);
  return (<>
    <section class="block" id="away"><div class="bh"><h2>Time off</h2>{all.length > 0 && <button type="button" class="link" onClick={() => setOpen('new')}>Add</button>}</div>
      {!all.length && <><p>A trip, an illness or a sore shoulder should not read as lost strength. Put it in, and what you lift during it stays out of your line.</p><button type="button" class="btn ghost" onClick={() => setOpen('new')}>Add time off</button></>}
      {all.length > 0 && <ul class="rows">{all.slice(0, more ? 100 : 2).map((b) => <li key={b.id}><button type="button" class="line" onClick={() => setOpen(b)}><span class="grow"><b>{sayBreak(b, t)}</b><small>{b.from > t ? 'Planned' : `${days(b, t)} ${days(b, t) === 1 ? 'day' : 'days'}${b.to && b.to < t ? '' : ' so far'}`}{b.note ? `. ${b.note}` : ''}</small></span><Icon n="next" size={18} /></button></li>)}</ul>}
      {all.length > 2 && <button type="button" class="link" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Show fewer' : `Show all ${all.length}`}</button>}
    </section>
    {open && <AwaySheet b={open === 'new' ? null : open} onClose={() => setOpen(null)} />}
  </>);
}

/** On Today while everything is off. The log may show that it ended without anyone saying so. */
export function OffNote({ b }: { b: Break }) {
  const t = day.value, [open, setOpen] = useState(false), seen = backAlready(b, data.value.workouts, t);
  return <div class="note"><p>{sayBreak(b, t)}. {seen ? `You have trained on ${seen.n} ${seen.n === 1 ? 'day' : 'days'} since ${fmtDay(seen.day, t)}, and none of it counts yet.` : 'Rest days are not missed days.'}</p><button type="button" class="link" onClick={() => (seen || b.to ? setOpen(true) : endBreak(b))}>{seen ? `I was back on ${fmtDay(seen.day, t)}` : b.to ? 'Change it' : 'I am back'}</button>{open && <AwaySheet b={b} last={seen ? addDays(seen.day, -1) : undefined} onClose={() => setOpen(false)} />}</div>;
}

export function AwaySheet({ b, last, onClose }: { b: Break | null; /** a last day to suggest */ last?: Day; onClose: () => void }) {
  const d = data.value, t = day.value;
  const [f, setF] = useState<Break>(b ? { ...b, ...(last ? { to: last < b.from ? b.from : last } : {}) } : { id: uid(), updatedAt: 0, from: t, to: null, why: 'trip' });
  const [some, setSome] = useState(!!b?.lifts?.length);
  // the lifts someone does now, most often first
  const count = new Map<string, number>();
  for (const w of d.workouts) if (!w.deleted && w.start.slice(0, 10) > addDays(t, -120)) for (const id of new Set(w.entries.map((e) => e.exerciseId))) count.set(id, (count.get(id) ?? 0) + 1);
  const known = [...new Set([...(b?.lifts ?? []), ...[...count].sort((x, y) => y[1] - x[1]).map(([id]) => id)])].slice(0, 24), picked = f.lifts ?? [];
  const partly = f.why === 'hurt' && some && known.length > 0;
  const bad = !f.from || !startOk(f.from) ? 'Pick the first day.' : null, late = f.to !== null && (!f.to || f.to < f.from) ? 'This is before the first day.' : f.to && daysBetween(f.from, f.to) > 730 ? 'That is more than two years.' : null;
  const next: Break = { ...f, note: f.note?.trim() || undefined, lifts: partly ? picked : undefined };
  const mine = (x: Break) => (x.lifts ?? []).slice().sort().join();
  // giving an open one its end, or cutting one short, is never a clash
  const shorter = !!b && f.from >= b.from && f.to !== null && (!b.to || f.to <= b.to) && mine(next) === mine(b);
  const clash = !bad && !late && !shorter ? live().find((x) => x.id !== f.id && mine(x) === mine(next) && x.from <= (f.to ?? '9999') && (x.to ?? '9999') >= f.from) : undefined;
  const pack = !bad && !late && !partly && f.to && f.to >= t ? dosesWithin(d.protocols, f.from > t ? f.from : t, f.to) : [];
  const store = async () => {
    const ok = b ? await edit('breaks', b, next) : await put('breaks', next);
    if (ok === null) { onClose(); toast('That was deleted in another window, so nothing was saved'); } else if (ok) { onClose(); toast(b ? 'Time off changed' : 'Time off saved'); }
  };
  return (
    <Sheet title={b ? 'Edit time off' : 'Add time off'} onClose={onClose} foot={<>{b && <button type="button" class="btn ghost" onClick={async () => { const u = await remove('breaks', b.id); if (!u) return; onClose(); toast('Time off deleted', u); }}>Delete</button>}<button type="button" class="btn" disabled={!!bad || !!late || !!clash || (partly && !picked.length)} onClick={store}>Save</button></>}>
      <Seg label="What kind" value={f.why} onChange={(why) => setF({ ...f, why })} options={WHY} />
      {f.why === 'hurt' && known.length > 0 && <><Switch label="Only some lifts" hint="The rest go on counting." on={some} onChange={setSome} />
        {some && <fieldset><legend>Lifts to set aside</legend><div class="chips">{known.map((id) => <button type="button" key={id} class={`chip${picked.includes(id) ? ' on' : ''}`} aria-pressed={picked.includes(id)} onClick={() => setF({ ...f, lifts: picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id] })}>{exById(id).name}</button>)}</div></fieldset>}</>}
      <Field label="First day" error={bad}>{(id, h) => <input id={id} aria-describedby={h} type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.currentTarget.value })} />}</Field>
      <Switch label="I know the last day" on={f.to !== null} onChange={(v) => setF({ ...f, to: v ? (f.from > t ? f.from : t) : null })} />
      {f.to !== null && <Field label="Last day" error={late}>{(id, h) => <input id={id} aria-describedby={h} type="date" min={f.from} value={f.to!} onChange={(e) => setF({ ...f, to: e.currentTarget.value })} />}</Field>}
      {b && !b.to && b.from < t && f.to === null && <button type="button" class="link" onClick={() => { onClose(); void endBreak(b); }}>{b.lifts?.length ? 'Count them again from today' : 'I am back, count from today'}</button>}
      {clash && <p class="check care" role="alert">You already have time off in these days: {sayBreak(clash, t).replace(/^./, (c) => c.toLowerCase())}. Change that one instead.</p>}
      {pack.length > 0 && <div class="note"><p><b>Planned doses in these days</b></p><ul class="dots">{pack.map((x) => <li key={x.protocol.id + x.amount}>{x.protocol.name}, {showDose(x.amount, x.protocol.unit)}: {x.n === 1 ? fmtDay(x.days[0], t) : x.n <= 3 && x.days.length === x.n ? x.days.map((y) => fmtDay(y, t)).join(', ') : `${x.n} doses`}</li>)}</ul><p class="hint">Time off from training does not change your doses.</p></div>}
      <Field label="Note">{(id) => <input id={id} value={f.note ?? ''} placeholder="Optional" onInput={(e) => setF({ ...f, note: e.currentTarget.value })} />}</Field>
      <details><summary>What this changes</summary><p class="hint">Sets you log during it are kept and left out of your strength line. After five days off or more, warnings about a drop wait {SETTLE} days. Strength does dip with time off, more the longer it lasts, so a few lower sessions are not a trend yet. <Link href={DETRAIN}>Meta-analysis of 103 studies, 2013</Link></p></details>
    </Sheet>
  );
}
