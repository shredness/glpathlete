import { useMemo, useState } from 'preact/hooks';
import { fmtDay, fmtTime, fmtWeekday, WEEKDAYS } from '../core/dates';
import { monthAt, monthOf, type MonthDay } from '../core/month';
import type { Day } from '../core/types';
import { showDose, withKg } from '../core/units';
import { data, day, settings } from '../store';
import { Icon } from './bits';
import { CheckIn } from './checkin';
import { go } from './route';
import { liftNames } from './train';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const some = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const said = (x: MonthDay, t: Day) => [`${fmtWeekday(x.day)} ${fmtDay(x.day, t)}`, x.workouts && some(x.workouts, 'workout'), x.doses && some(x.doses, 'dose'), x.off && 'time off'].filter(Boolean).join(', ');
/** The log a month at a time: which days were trained, which had a dose, and what was in any one of them. */
export function Month() {
  const d = data.value, t = day.value, [first, setFirst] = useState(monthAt(t)), [on, setOn] = useState<Day>(t), [check, setCheck] = useState(false);
  const weeks = useMemo(() => monthOf(d, first), [d, first]), all = weeks.flat().filter((x) => x !== null), n = all.reduce((m, x) => m + x.workouts, 0);
  const oldest = useMemo(() => [...d.workouts.filter((x) => !x.deleted).map((x) => x.start), ...d.doses.filter((x) => !x.deleted).map((x) => x.at)].reduce((m, x) => (x < m ? x : m), t).slice(0, 10), [d]);
  const name = `${MONTHS[Number(first.slice(5, 7)) - 1]}${first.slice(0, 4) === t.slice(0, 4) ? '' : ` ${first.slice(0, 4)}`}`;
  const turn = (by: number) => { const to = monthAt(first, by); setFirst(to); setOn(to === monthAt(t) ? t : to); };
  const ws = d.workouts.filter((x) => !x.deleted && x.start.slice(0, 10) === on), ds = d.doses.filter((x) => !x.deleted && x.at.slice(0, 10) === on).sort((a, b) => a.at.localeCompare(b.at)), body = d.body.find((x) => x.id === on && !x.deleted);
  return (<>
    <div class="mhead"><h3>{name} <small role="status">{some(n, 'workout')} on {some(all.filter((x) => x.workouts).length, 'day')}</small></h3><span class="wknav"><button type="button" class="icon" aria-label="The month before" disabled={first <= monthAt(oldest)} onClick={() => turn(-1)}><Icon n="back" size={20} /></button><button type="button" class="icon" aria-label="The month after" disabled={first >= monthAt(t)} onClick={() => turn(1)}><Icon n="next" size={20} /></button></span></div>
    <div class="month">
      {Array.from({ length: 7 }, (_, i) => (d.settings.weekStart + i) % 7).map((x) => <small key={x} aria-hidden="true">{WEEKDAYS[x].slice(0, 2)}</small>)}
      {weeks.flat().map((x, i) => (x ? <button type="button" key={x.day} class={`${x.workouts ? 'did' : ''}${x.off ? ' away' : ''}${x.day === t ? ' now' : ''}`} disabled={x.day > t} aria-pressed={x.day === on} aria-label={said(x, t)} onClick={() => setOn(x.day)}><span>{Number(x.day.slice(8))}</span>{x.doses > 0 && <i />}</button> : <span key={`e${i}`} />))}
    </div>
    <p class="hint key"><span class="kw" />Trained <span class="kd" />Dose{all.some((x) => x.off) && <><span class="ka" />Time off</>}</p>
    <h3 class="sub">{fmtWeekday(on)} {fmtDay(on, t)}</h3>
    <ul class="rows">
      {ws.map((w) => <li key={w.id}><button type="button" class="line" onClick={() => go(`log/${w.id}`)}><span class="grow"><b>{w.name}</b><small>{liftNames(w)}</small></span><Icon n="next" size={18} /></button></li>)}
      {ds.map((x) => { const p = d.protocols.find((y) => y.id === x.protocolId); return <li key={x.id}><button type="button" class="line" onClick={() => go(`protocol/${x.protocolId}`)}><span class="grow"><b>{p?.name ?? 'A dose'}, {x.status === 'skipped' ? 'skipped' : showDose(x.amount, x.unit)}</b><small>{fmtTime(x.at)}</small></span><Icon n="next" size={18} /></button></li>; })}
      <li><button type="button" class="line" onClick={() => setCheck(true)}><span class="grow"><b>Check-in</b><small>{body ? [body.kg && withKg(body.kg, settings.value.weightUnit), body.proteinG !== undefined && `${body.proteinG} g protein`].filter(Boolean).join(', ') || 'Filled in' : 'Nothing written down'}</small></span><Icon n="next" size={18} /></button></li>
    </ul>
    {check && <CheckIn on={on} onClose={() => setCheck(false)} />}
  </>);
}
