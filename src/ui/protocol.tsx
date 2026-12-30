import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { hoursBetween, addDays, dayNum, daysBetween, fmtDay, fmtTime, fmtWeekday, fromNum, hereAt, relDay } from '../core/dates';
import { partsOf, APPROVAL_WORD, CHECKED, compound, PILLS, COMPOUNDS, findCompounds, GLOBAL_DRO, SPORT_WORD, USADA, WADA, type Compound } from '../core/compounds';
import { CURVE_MIN_HALF_LIFE, levelAt } from '../core/levels';
import { barrel, barrelKind, BARRELS, checkDraw, checkSize, draw, sayDose, waterFor, type Check } from '../core/mix';
import { adherence, answered, cycleEnd, FILLED, inOrder, meant, isRunning, lastTaken, midSchedule, moveCycle, movePauses, nextSlot, offRhythm, runDays, saySchedule, sayTimes, slots, sortedSteps, type Standing, stepNear, stepOn } from '../core/schedule';
import { lookOf, holder, holders, needsMix, plan, portion, vialName } from '../core/portion';
import { reactions, siteName } from '../core/sites';
import type { BarrelId, Day, Dose, DoseUnit, Protocol, Route, Schedule, Step, Vial } from '../core/types';
import { convert, num, showDose } from '../core/units';
import { costPerDose, goodUntil, left, shownVial, supply, used, vialsFor, vialState } from '../core/vials';
import { data, day, edit as editRec, put, remove, save, settings, uid, type Write } from '../store';
import { ask, Cap, Field, Icon, Link, Num, Seg, Sheet, Switch, toast } from './bits';
import { LineChart } from './charts';
import { Checks, DoseSheet, GapsSheet, SiteMap, Syringe, type DoseTarget } from './dose';
import { CalendarSheet } from './files';
import { arg, go } from './route';

const ROUTES: { v: Route; l: string; i: string }[] = [{ v: 'injection', l: 'Injection', i: 'injection' }, { v: 'nasal', l: 'Nasal', i: 'nasal' }, { v: 'oral', l: 'Oral', i: 'oral' }, { v: 'topical', l: 'Topical', i: 'topical' }];
const UNITS: { v: DoseUnit; l: string }[] = [{ v: 'mg', l: 'mg' }, { v: 'mcg', l: 'mcg' }, { v: 'IU', l: 'IU' }];
const blank = (): Schedule => ({ every: 'days', n: 7, days: [], times: ['08:00'] });
const DAYS = [1, 2, 3, 4, 5, 6, 0], DL = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function validSchedule(s: Schedule): string | null {
  if (s.every === 'days' && !(s.n >= 1 && s.n <= 90)) return 'Choose between 1 and 90 days.';
  if (s.every === 'weekdays' && !s.days.length) return 'Pick at least one day.';
  if (s.cycle && !(s.cycle.on >= 1 && s.cycle.off >= 1)) return 'A cycle needs at least one day on and one off.';
  if (new Set(s.times).size !== s.times.length) return 'Two of the times are the same.';
  return null;
}
/** An imported plan can be counted from a day before its step. A new rhythm, or a step that begins on another day, counts from its own start. */
function counted(s: Schedule, was: Schedule | null, before: Schedule | null): Schedule {
  const same = [was, before].some((x) => x?.cycle?.on === s.cycle?.on && x?.cycle?.off === s.cycle?.off), { from, ...rest } = s;
  return { ...rest, ...(from && was?.n === s.n && was.every === s.every ? { from } : {}), ...(s.cycle ? { cycle: same ? s.cycle : { on: s.cycle.on, off: s.cycle.off } } : {}) };
}
function ScheduleFields({ s, set }: { s: Schedule; set: (s: Schedule) => void }) {
  const mode = s.every === 'asNeeded' ? 'asNeeded' : s.every === 'weekdays' ? 'weekdays' : s.n === 1 ? 'daily' : s.n === 7 ? 'weekly' : 'n';
  const [custom, setCustom] = useState(mode === 'n');
  const shown = custom && s.every === 'days' ? 'n' : mode;
  return (<>
    <Field label="How often">{(id) => <select id={id} value={shown} onChange={(e) => { const v = e.currentTarget.value; setCustom(v === 'n'); set({ ...s, every: v === 'weekdays' ? 'weekdays' : v === 'asNeeded' ? 'asNeeded' : 'days', n: v === 'daily' ? 1 : v === 'weekly' ? 7 : v === 'n' ? (s.n === 1 || s.n === 7 ? 3 : s.n) : s.n, cycle: v === 'asNeeded' || v === 'weekly' ? undefined : s.cycle }); }}><option value="weekly">Once a week</option><option value="daily">Every day</option><option value="weekdays">On certain days</option><option value="n">Every so many days</option><option value="asNeeded">Only when needed</option></select>}</Field>
    {shown === 'n' && <Field label="Days between doses">{(id) => <Num id={id} int value={s.n} onChange={(v) => set({ ...s, n: v ?? 0 })} unit="days" />}</Field>}
    {s.every === 'weekdays' && <fieldset><legend>Days</legend><div class="days">{DAYS.map((d) => <button type="button" key={d} class={s.days.includes(d) ? 'on' : ''} aria-pressed={s.days.includes(d)} onClick={() => set({ ...s, days: s.days.includes(d) ? s.days.filter((x) => x !== d) : [...s.days, d] })}>{DL[d]}</button>)}</div></fieldset>}
    {s.every !== 'asNeeded' && <fieldset><legend>Time</legend><div class="times">{s.times.map((t, i) => <span key={i}><input type="time" aria-label={`Time ${i + 1}`} value={t} onInput={(e) => { const v = e.currentTarget.value.slice(0, 5); if (v) set({ ...s, times: s.times.map((x, k) => (k === i ? v : x)) }); }} />{s.times.length > 1 && <button type="button" class="icon" aria-label={`Remove time ${i + 1}`} onClick={() => set({ ...s, times: s.times.filter((_, k) => k !== i) })}><Icon n="x" size={16} /></button>}</span>)}{s.times.length < 4 && <button type="button" class="link" onClick={() => set({ ...s, times: [...s.times, ['08:00', '20:00', '14:00', '11:00'].find((x) => !s.times.includes(x))!] })}>Add a time</button>}</div></fieldset>}
    {s.every !== 'asNeeded' && shown !== 'weekly' && <Switch label="On and off in cycles" on={!!s.cycle} onChange={(v) => set({ ...s, cycle: v ? { on: 5, off: 2 } : undefined })} />}
    {s.cycle && <div class="two"><Field label="Days on">{(id) => <Num id={id} int value={s.cycle!.on} onChange={(v) => set({ ...s, cycle: { ...s.cycle!, on: v ?? 0 } })} />}</Field><Field label="Days off">{(id) => <Num id={id} int value={s.cycle!.off} onChange={(v) => set({ ...s, cycle: { ...s.cycle!, off: v ?? 0 } })} />}</Field></div>}
  </>);
}

/** A pharmacy vial is often prescribed as "10 units". With the strength on its label, that is an amount. */
function FromUnits({ unit, use }: { unit: DoseUnit; use: (v: number) => void }) {
  const [u, setU] = useState<number | null>(null), [mg, setMg] = useState<number | null>(null);
  const ok = !!u && u > 0 && u <= 300 && !!mg && mg > 0 && mg <= 200, v = ok ? convert((u! / 100) * mg!, 'mg', unit) : null, out = v === null ? null : Number(v.toPrecision(6));
  return (
    <details class="told"><summary>I was told units, not {unit}</summary>
      <div class="two"><Field label="Units">{(id) => <Num id={id} value={u} onChange={setU} />}</Field><Field label="mg in each mL">{(id) => <Num id={id} value={mg} onChange={setMg} />}</Field></div>
      <p class="hint">The strength is on the vial, as mg/mL. 100 units on an insulin syringe are 1 mL.</p>
      {out !== null && <p>{num(u!, 1)} units of {num(mg!, 2)} mg/mL is <b>{showDose(out, unit)}</b>.</p>}
      {out !== null && <button type="button" class="btn ghost wide" onClick={(e) => { e.currentTarget.closest('details')!.open = false; use(out); }}>Use {showDose(out, unit)}</button>}
    </details>
  );
}

/** Add a peptide: what, how much, how often. */
export function ProtocolEditor({ onClose, edit }: { onClose: () => void; edit?: Protocol }) {
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<{ c: Compound | null; name: string } | null>(edit ? { c: compound(edit.compoundId, edit.route), name: edit.name } : null);
  const [name, setName] = useState(edit?.name ?? '');
  const [route, setRoute] = useState<Route>(edit?.route ?? 'injection');
  const [unit, setUnit] = useState<DoseUnit>(edit?.unit ?? 'mg');
  const [amount, setAmount] = useState<number | null>(null);
  const [from, setFrom] = useState<Day>(day.value);
  const [sch, setSch] = useState<Schedule>(blank());
  const [fill, setFill] = useState(true);
  /** already on it for a while: most people began lower than where they are now */
  const [steady, setSteady] = useState<'yes' | 'no'>('yes');
  const [early, setEarly] = useState<number | null>(null);
  const [upOn, setUpOn] = useState<Day>('');
  const [notes, setNotes] = useState(edit?.notes ?? '');
  const [tried, setTried] = useState(false);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [newId] = useState(uid);
  const [step, setStep] = useState<Step | null>(null);
  const live = data.value.protocols.filter((p) => !p.deleted);
  if (!picked) {
    const hits = findCompounds(q), plain = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '');
    // someone who searched for the name on their box should find that name on every screen after
    const brand = (c: Compound) => (plain(q).length < 3 || plain(c.name).startsWith(plain(q)) ? c.name : c.aka.find((x) => /^[A-Z][a-z]+$/.test(x) && plain(x).startsWith(plain(q))) ?? c.name);
    const choose = (c: Compound | null, n: string) => { setPicked({ c, name: n }); setName(n); const pill = n === 'Rybelsus'; if (pill) setPicked({ c: compound(c!.id, 'oral'), name: n }); setRoute(pill ? 'oral' : c?.route ?? 'injection'); setUnit(c?.unit ?? 'mg'); const weekly = !pill && (!c || ['semaglutide', 'tirzepatide', 'retatrutide', 'cagrilintide', 'cjc-1295-dac'].includes(c.id)); setSch({ ...blank(), n: weekly && c ? 7 : 1 }); };
    return (
      <Sheet title="Add a peptide" onClose={onClose}>
        <input class="search" type="search" placeholder="Name or brand" aria-label="Search peptides" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
        <ul class="rows pick">{hits.map((c) => <li key={c.id}><button type="button" class="line" onClick={() => choose(c, brand(c))}><span class="grow"><b>{brand(c) === c.name ? c.name : `${brand(c)}, ${c.name.toLowerCase()}`}</b><small>{c.what}</small></span><Icon n="next" size={18} /></button></li>)}</ul>
        <button type="button" class="btn ghost wide" onClick={() => choose(null, q.trim())}>{q.trim() && !hits.length ? `Use “${q.trim()}”` : 'Something else, or a blend'}</button>
      </Sheet>
    );
  }
  /** the same drug as a tablet is another product: daily, with its own rules */
  const way = (r: Route) => { if (r === route) return; setRoute(r); setSure(false); if (picked.c?.pill) { setPicked({ ...picked, c: compound(picked.c.id, r) }); setSch({ ...sch, every: 'days', days: [], n: r === 'oral' ? 1 : 7 }); } };
  const schErr = validSchedule(sch);
  const color = edit?.color ?? [0, 1, 2, 3, 4, 5, 6].find((i) => !live.some((p) => p.color === i && isRunning(p, day.value))) ?? live.length % 7;
  const rose = !edit && steady === 'no' && from < day.value, badRise = rose && !(early && early > 0 && upOn > from && upOn <= day.value);
  const make = (): Protocol => ({ ...edit, id: edit?.id ?? newId, updatedAt: 0, name: name.trim(), compoundId: picked.c?.id ?? null, route, unit, steps: edit?.steps ?? (rose && early && upOn ? [{ id: uid(), from, amount: early, schedule: sch }, { id: uid(), from: upOn, amount: amount ?? 0, schedule: sch }] : [{ id: uid(), from, amount: amount ?? 0, schedule: sch }]), endDate: edit?.endDate ?? null, color, ...(notes.trim() ? { notes: notes.trim() } : {}) });
  const past = !edit && from < day.value && !schErr && sch.every !== 'asNeeded' ? slots(make(), from, addDays(day.value, -1)) : [];
  const cur = edit && stepNear(edit, day.value);
  const size = edit ? (unit !== edit.unit ? checkSize(cur!.amount, unit, picked.c, route) : null) : checkSize(amount, unit, picked.c, route);
  const blocked = size?.level === 'stop' && !sure;
  const badAmt = !edit && !(amount && amount > 0);
  const used = edit && data.value.doses.some((x) => !x.deleted && x.protocolId === edit.id);
  async function submit() {
    setTried(true);
    if (busy || blocked || !name.trim() || badAmt || badRise || (!edit && schErr)) return;
    setBusy(true);
    const p = make();
    const old: Dose[] = fill ? past.map((s) => ({ id: uid(), updatedAt: 0, protocolId: p.id, slot: s.key, at: `${s.day}T${s.time}`, status: 'taken', amount: s.step.amount, unit, note: FILLED })) : [];
    if (await save([{ c: 'protocols', r: p }, ...old.map((r) => ({ c: 'doses' as const, r }))])) { onClose(); toast(edit ? 'Saved' : `${p.name} added${old.length ? `, with ${old.length} past doses` : ''}`); if (!edit) go(`protocol/${p.id}`); } else setBusy(false);
  }
  // one picked from the list already has its name and the usual way of taking it
  const short = !edit && !!picked.c;
  const who = <><Field label="Name" error={tried && !name.trim() ? 'Give it a name.' : null}>{(id, h) => <input id={id} aria-describedby={h} value={name} onInput={(e) => setName(e.currentTarget.value)} />}</Field>
    <Seg label="How you take it" value={route} onChange={way} options={ROUTES} /></>;
  const note = <Field label="Notes">{(id) => <textarea id={id} rows={2} value={notes} onInput={(e) => setNotes(e.currentTarget.value)} />}</Field>;
  return (<>
    <Sheet title={edit ? 'Edit details' : picked.c ? `${name || picked.c.name}, ${ROUTES.find((r) => r.v === route)!.l.toLowerCase()}` : 'Add a peptide'} onClose={onClose} foot={<button type="button" class="btn" disabled={busy || blocked} onClick={submit}>{edit ? 'Save changes' : 'Add to my plan'}</button>}>
      {!short && who}
      {short && picked.c!.pill && <Seg show label="Which one is it?" value={route === 'oral' ? 'oral' : 'injection'} onChange={way} options={[{ v: 'injection', l: 'The weekly shot' }, { v: 'oral', l: 'The daily tablet' }]} />}
      {!edit && <>
        <div class="two"><Field label="Dose each time" error={tried && badAmt ? 'Enter the dose.' : null}>{(id, h) => <Num id={id} describedBy={h} value={amount} onChange={(v) => { setAmount(v); setSure(false); }} big />}</Field>
          <Seg label="Unit" value={unit} onChange={(v) => { setUnit(v); setSure(false); }} options={UNITS} /></div>
        {route === 'injection' && unit !== 'IU' && <FromUnits unit={unit} use={(v) => { setAmount(v); setSure(false); }} />}
        {size && <SizeCheck c={size} sure={sure} set={setSure} />}
        <p class="hint">The dose you and your prescriber settled on. glpathlete does not suggest one.{route === 'injection' ? ` Units are the lines on the syringe, not ${unit}.` : ''}</p>
        {!picked.c && <p class="hint">For a blend, use the amount of the compound you dose by. You can list the rest on the vial.</p>}
        <ScheduleFields s={sch} set={setSch} />
        {tried && schErr && <p class="check stop" role="alert">{schErr}</p>}
        <Field label="Starting" hint={from < day.value ? undefined : 'If you already take it, set the day you began.'}>{(id, h) => <input id={id} aria-describedby={h} type="date" value={from} onChange={(e) => e.currentTarget.value && setFrom(e.currentTarget.value)} />}</Field>
        {past.length > 1 && <Seg show label="Has it been the same dose the whole time?" value={steady} onChange={setSteady} options={[{ v: 'yes', l: 'Yes' }, { v: 'no', l: 'No, it changed' }]} />}
        {rose && past.length > 1 && <><div class="two"><Field label="It began at" error={tried && !(early && early > 0) ? 'Enter the first dose.' : null}>{(id, h) => <Num id={id} describedBy={h} value={early} onChange={setEarly} unit={unit} />}</Field><Field label={`${amount ? showDose(amount, unit) : 'The dose now'} since`} error={tried && !(upOn > from && upOn <= day.value) ? 'Pick a day after the start.' : null}>{(id, h) => <input id={id} aria-describedby={h} type="date" min={from} max={day.value} value={upOn} onChange={(e) => setUpOn(e.currentTarget.value)} />}</Field></div><p class="hint">More than one change? Add the others on its page afterwards, under Change dose.</p></>}
        {past.length > 0 && <Switch label={`Log the ${past.length} ${past.length === 1 ? 'dose' : 'doses'} since then as taken`} hint={rose ? 'At the amounts above. Correct any that differ afterwards.' : 'At this amount. Correct any that differ afterwards.'} on={fill} onChange={setFill} />}
      </>}
      {!edit && (picked.c ? <><h3 class="sub">Check these with your prescriber</h3><Facts c={picked.c} brief /></> : partsOf(name).map((x) => <div key={x.id}><h3 class="sub">{x.name}, by its name part of this</h3><Facts c={x} brief /></div>))}
      {edit && <Field label="Unit" hint={used ? 'Fixed once doses are logged, so old entries keep their meaning.' : undefined}>{(id, h) => <select id={id} aria-describedby={h} disabled={!!used} value={unit} onChange={(e) => { setUnit(e.currentTarget.value as DoseUnit); setSure(false); }}>{UNITS.map((u) => <option key={u.v}>{u.v}</option>)}</select>}</Field>}
      {edit && unit !== edit.unit && <p class="check care" role="status">The number stays: {showDose(cur!.amount, edit.unit)} becomes {showDose(cur!.amount, unit)}. If the dose itself is right, change it under Change dose instead.</p>}
      {edit && size && <SizeCheck c={size} sure={sure} set={setSure} />}
      {edit && <fieldset><legend>Start dates and doses</legend><ul class="rows pick">{sortedSteps(edit).map((s) => <li key={s.id}><button type="button" class="line" onClick={() => setStep(s)}><span class="grow"><b>{s.from > day.value ? 'Starts' : 'Started'} {fmtDay(s.from, day.value)}</b><small>{showDose(s.amount, edit.unit)}, {midSchedule(s.schedule)}</small></span><Icon n="next" size={18} /></button></li>)}</ul></fieldset>}
      {short ? <details><summary>Name, how you take it, notes</summary>{who}{note}</details> : note}
    </Sheet>
    {edit && step && <StepSheet p={edit} step={step} onClose={() => setStep(null)} />}
  </>);
}

const SizeCheck = ({ c, sure, set }: { c: Check; sure: boolean; set: (v: boolean) => void }) => (<><Checks list={[c]} />{c.level === 'stop' && <label class="tick"><input type="checkbox" checked={sure} onChange={(e) => set(e.currentTarget.checked)} /><span>I have checked, and this is right</span></label>}</>);

const sayDay = (x: Day) => `${fmtWeekday(x)} ${fmtDay(x, day.value)}`;

function StepSheet({ p, step, onClose, onStep }: { p: Protocol; step?: Step; onClose: () => void; /** goes to a step that is already in the plan */ onStep?: (s: Step) => void }) {
  const t = day.value, d = data.value;
  const cur = stepNear(p, t);
  const open = nextSlot(p, t, new Set(answered(p, d.doses, t, addDays(t, 60)).keys()));
  const nx = nextSlot(p, addDays(t, 1), new Set());
  const [amount, setAmount] = useState<number | null>(step?.amount ?? cur.amount);
  const [from, setFrom] = useState<Day>(step?.from ?? nx?.day ?? t);
  const [sch, setSch] = useState<Schedule>(structuredClone(step?.schedule ?? cur.schedule));
  const [tried, setTried] = useState(false);
  const [sure, setSure] = useState(false);
  const [when, setWhen] = useState<'now' | 'past'>('now');
  const [refill, setRefill] = useState(true);
  const [shift, setShift] = useState(true);
  const [instead, setInstead] = useState(true);
  const [newId] = useState(uid);
  const err = validSchedule(sch);
  const c = compound(p.compoundId, p.route);
  const after = sortedSteps(p).filter((s) => s.id !== step?.id && s.from > (step?.from ?? from))[0];
  const inside = (x: Dose, a: Day) => !x.deleted && x.protocolId === p.id && (x.slot ?? x.at).slice(0, 10) >= a && (!after || (x.slot ?? x.at).slice(0, 10) < after.from);
  // changing a step that already has doses under it would recount the past, so the change starts from here unless asked
  const changed = !!step && (amount !== step.amount || JSON.stringify(sch) !== JSON.stringify(step.schedule));
  const lived = !!step && step.from < t && step.id === cur.id && d.doses.some((x) => inside(x, step.from));
  const fork = lived && changed && when === 'now' && !!open && open.day > step!.from;
  const start = fork ? open!.day : from;
  const there = p.steps.find((s) => s.id !== step?.id && s.from === start), clash = !!there || (fork && start === step!.from);
  const prev = fork ? step! : sortedSteps(p).filter((s) => s.id !== step?.id && s.from < start).at(-1);
  const next: Step = { id: step && !fork ? step.id : newId, from: start, amount: amount ?? 0, schedule: counted(step && !fork ? moveCycle(sch, step.from, start) : sch, step && !fork && start === step.from ? step.schedule : null, prev?.schedule ?? null), ...(step?.newCycle && !fork ? { newCycle: true } : {}) };
  const off = offRhythm(prev, start, sch);
  const later = sortedSteps(p).filter((s) => s.from > start && s.id !== next.id).map((s) => ({ s, o: offRhythm(next, s.from, s.schedule) })).filter((x) => x.o).map(({ s, o }) => ({ s, to: daysBetween(o!.was, s.from) <= daysBetween(s.from, o!.fits) && o!.was > start ? o!.was : o!.fits }));
  const moved = shift ? new Map(later.map((x) => [x.s.id, x.to])) : new Map<string, Day>();
  // a new day for a weekly shot: the one still planned just before it would land a day or two earlier, at the full dose
  const skipped = off && off.was >= t && off.was < start && !answered(p, d.doses, t, addDays(off.was, 1)).has(slots(p, off.was, off.was)[0]?.key ?? '') && slots(p, off.was, off.was).length ? off.was : null, swap = !!skipped && instead;
  const pauses = step && !fork ? movePauses(p.pauses, step.from, start) : p.pauses?.filter((x) => x.from !== start);
  const plan2: Protocol = { ...p, ...(pauses ? { pauses } : {}), ...(swap ? { pauses: [...(pauses ?? []), { from: skipped!, to: addDays(start, -1) }] } : {}), steps: [...p.steps.filter((x) => x.id !== next.id).map((x) => (moved.has(x.id) ? { ...x, from: moved.get(x.id)! } : x)), next].sort((a, b) => a.from.localeCompare(b.from)) };
  const fill = start < t && amount ? d.doses.filter((x) => inside(x, start) && x.note === FILLED && x.status === 'taken' && x.amount !== amount) : [];
  const x = amount && prev ? amount / prev.amount : 1;
  const size: Check | null = checkSize(amount, p.unit, c, p.route) ?? (x >= 5 ? { level: 'stop', text: `${showDose(amount!, p.unit)} is ${num(x, 1)} times the dose before it. Check mg against mcg, and the decimal point.` } : x >= 2.5 ? { level: 'care', text: `${showDose(amount!, p.unit)} is ${num(x, 1)} times the dose before it. Check it against what was prescribed.` } : null);
  const blocked = size?.level === 'stop' && !sure;
  const up = !!prev && !!amount && amount > prev.amount;
  const ok = !!amount && amount > 0 && !err;
  const coming = ok && sch.every !== 'asNeeded' ? slots(plan2, addDays(start, -13) > t ? addDays(start, -13) : t, addDays(start > t ? start : t, 60)).filter((s) => !answered(plan2, d.doses, t, addDays(t, 14)).has(s.key)).slice(0, 5) : [];
  const lt = lastTaken(p, d.doses), line = [...(lt ? [hereAt(lt.at, lt.off)] : []), ...coming.map((s) => `${s.day}T${s.time}`)], near = c?.minGapH && p.route === 'injection' ? line.findIndex((x, i) => i > 0 && hoursBetween(line[i - 1], x) < c.minGapH!) : -1;
  const b = barrel(settings.value.barrel);
  const p0 = plan(p, d.vials, d.doses, cur.amount, t, b), p1 = ok && amount !== cur.amount ? plan(p, d.vials, d.doses, amount!, t, b) : null;
  const was = p0.pick.enough && !p0.warn ? p0.text : '', will = p1?.pick.enough && !p1.warn ? p1.text : '';
  async function submit() {
    setTried(true);
    if (!ok || clash || blocked) return;
    const w: Write[] = [{ c: 'protocols', r: plan2 }, ...(refill ? fill.map((r) => ({ c: 'doses' as const, r: { ...r, amount: amount! } })) : [])];
    if (await save(w)) { onClose(); toast(start > t ? `${showDose(amount!, p.unit)} planned from ${sayDay(start)}` : 'Plan updated', () => save([{ c: 'protocols', r: p }, ...(refill ? fill.map((r) => ({ c: 'doses' as const, r })) : [])])); }
  }
  return (
    <Sheet title={step ? 'Edit this step' : 'Change dose or schedule'} onClose={onClose} foot={<>{step && p.steps.length > 1 && <button type="button" class="btn ghost" onClick={async () => { const before = p; if (!(await put('protocols', { ...p, steps: p.steps.filter((s) => s.id !== step.id) } as Protocol))) return; onClose(); toast('Step removed', () => put('protocols', before)); }}>Remove</button>}<button type="button" class="btn" disabled={blocked} onClick={submit}>{step ? 'Save changes' : 'Add to plan'}</button></>}>
      <Field label="New dose" error={tried && !(amount && amount > 0) ? 'Enter the dose.' : null} hint={prev ? `${showDose(prev.amount, p.unit)} before this.` : undefined}>{(id, h) => <Num id={id} describedBy={h} value={amount} onChange={(v) => { setAmount(v); setSure(false); }} unit={p.unit} big />}</Field>
      {size && <SizeCheck c={size} sure={sure} set={setSure} />}
      {will && was && <p class="hint">From what you have open: {will.charAt(0).toLowerCase() + will.slice(1)}. Today's {showDose(cur.amount, p.unit)} is {was.replace(/^Draw /, '').replace(/ from the.*/, '')}.</p>}
      {up && c?.warns?.filter((w) => PILLS.includes(w)).map((w) => <p key={w} class="note">From the label: {w.replace(/^B/, 'b')}</p>)}
      {!fork && <Field label="From" error={there ? `${showDose(there.amount, p.unit)} is already in your plan from this day.` : null} hint={step ? undefined : 'Everything before this day stays as it was. To correct a start date, use Edit at the top of the page.'}>{(id, h) => <input id={id} aria-describedby={h} type="date" value={from} onChange={(e) => e.currentTarget.value && setFrom(e.currentTarget.value)} />}</Field>}
      {there && onStep && <button type="button" class="btn ghost wide" onClick={() => onStep(there)}>Change that one, or its date</button>}
      {off && <div class="check care" role="status"><p>{sayDay(start)} moves your dose day. By your plan so far, it falls on {sayDay(off.was)} and {sayDay(off.fits)}.</p><button type="button" class="link" onClick={() => setFrom(off.fits)}>Start {sayDay(off.fits)} instead</button></div>}
      {skipped && <Switch label={`Skip the one on ${sayDay(skipped)}`} hint={`${sayDay(start)} takes its place. Leave this off to take both, ${daysBetween(skipped, start) === 1 ? 'one day' : `${daysBetween(skipped, start)} days`} apart.`} on={instead} onChange={setInstead} />}
      {near > 0 && <p class="check care" role="status">{sayDay(line[near - 1].slice(0, 10))} and {sayDay(line[near].slice(0, 10))} are {num(hoursBetween(line[near - 1], line[near]), 0)} hours apart. The label says to leave at least {c!.minGapH} hours between shots.</p>}
      <ScheduleFields s={sch} set={setSch} />
      {tried && err && <p class="check stop" role="alert">{err}</p>}
      {lived && changed && open && <><Seg show label="Apply this" value={when} onChange={setWhen} options={[{ v: 'now', l: `From ${sayDay(open.day)}` }, { v: 'past', l: `Since ${fmtDay(step!.from, t)}` }]} /><p class="hint">{when === 'now' ? 'What came before keeps its own dose and times.' : 'Only to correct a mistake. Doses you logged stay, but how many were planned is counted again.'}</p></>}
      {later.length > 0 && <Switch label="Move the later steps to match" hint={later.map((y) => `${showDose(y.s.amount, p.unit)}: ${sayDay(y.s.from)} becomes ${sayDay(y.to)}`).join('. ')} on={shift} onChange={setShift} />}
      {fill.length > 0 && <Switch label={`Also change the ${fill.length} ${fill.length === 1 ? 'dose' : 'doses'} filled in at setup`} hint={`Those from ${fmtDay(start, t)} on${after ? ` to ${fmtDay(after.from, t)}` : ''} become ${showDose(amount!, p.unit)}.`} on={refill} onChange={setRefill} />}
      {coming.length > 0 && <div class="note"><b>Next doses</b><p>{coming.map((s) => `${sayDay(s.day)}, ${showDose(s.step.amount, p.unit)}`).join('. ')}.</p></div>}
    </Sheet>
  );
}

/** Coming back after a stop: what happens to the cycle and to the changes that were still planned. */
/** Stopping is often noted days after the last dose, so it asks for the day and starts from what the log says. */
function StopSheet({ p, onClose }: { p: Protocol; onClose: () => void }) {
  const t = day.value, lastD = lastTaken(p, data.value.doses), last = lastD?.at.slice(0, 10), first = sortedSteps(p)[0].from, min = last ?? (first < t ? first : t);
  // a dose taken the evening before its day belongs to that day, and so to the step that began with it
  const [end, setEnd] = useState(lastD?.slot && lastD.slot.slice(0, 10) > last! && lastD.slot.slice(0, 10) <= t ? lastD.slot.slice(0, 10) : last ?? t);
  const bad = !end || end < min || end > t;
  const ahead = sortedSteps(p).filter((x) => x.from > t).length;
  return (
    <Sheet title={`Stop ${p.name}`} onClose={onClose} foot={<button type="button" class="btn" disabled={bad} onClick={async () => { if (await put('protocols', { ...p, endDate: end })) { onClose(); toast(`${p.name} stopped`, () => put('protocols', p)); } }}>Stop {p.name}</button>}>
      <Field label="Last day on it" hint={last === end ? 'Your last logged dose. Anything planned after it is dropped.' : 'Anything planned after it is dropped.'} error={bad ? (end && end < min && last ? `You logged a dose on ${fmtDay(min, t)}, so it cannot be before that.` : 'Pick a day up to today.') : null}>{(id, h) => <input id={id} type="date" aria-describedby={h} min={min} max={t} value={end} onInput={(e) => setEnd(e.currentTarget.value)} />}</Field>
      <p class="hint">Everything logged stays, and Progress keeps going with a row for the time since.{ahead ? ' The dose changes you had planned are kept in case you restart.' : ''} If a prescriber put you on it, tell them you are stopping.</p>
    </Sheet>
  );
}
function RestartSheet({ p, onClose }: { p: Protocol; onClose: () => void }) {
  const t = day.value, lt = lastTaken(p, data.value.doses), meantDay = lt?.slot?.slice(0, 10), s = meantDay && meantDay > p.endDate! ? stepOn({ ...p, endDate: null }, meantDay) ?? stepNear(p, t) : stepNear(p, t);
  const ahead = sortedSteps(p).filter((x) => x.from > p.endDate! && x.id !== s.id);
  const to = (x: Step) => addDays(first, Math.max(1, Math.ceil(daysBetween(addDays(p.endDate!, 1), x.from) / 7)) * 7);
  const [cycle, setCycle] = useState<'new' | 'old'>('new');
  const [keep, setKeep] = useState(true);
  // back before the next dose would have been due anyway: today is too soon, the old day is not
  const n = s.schedule.every === 'days' ? s.schedule.n : 1, usual = lt ? addDays(lt.at.slice(0, 10), n) : t;
  const early = n > 1 && usual > t;
  const [on, setOn] = useState<'usual' | 'today'>(early ? 'usual' : 'today');
  const first = on === 'usual' ? usual : t;
  async function go2() {
    const steps = [...sortedSteps(p).filter((x) => x.from <= p.endDate! && x.from !== first), { ...s, id: uid(), from: first, schedule: { ...s.schedule, from: undefined, ...(s.schedule.cycle && cycle === 'new' ? { cycle: { on: s.schedule.cycle.on, off: s.schedule.cycle.off } } : {}) }, ...(s.schedule.cycle && cycle === 'new' ? { newCycle: true } : { newCycle: undefined }) }, ...(keep ? ahead.map((x) => ({ ...x, from: to(x) })) : [])];
    if (await put('protocols', { ...p, endDate: null, pauses: [...(p.pauses ?? []), ...(addDays(p.endDate!, 1) <= addDays(first, -1) ? [{ from: addDays(p.endDate!, 1), to: addDays(first, -1) }] : [])], steps })) { onClose(); toast(`${p.name} restarted`, () => put('protocols', p)); }
  }
  return (
    <Sheet title={`Restart ${p.name}`} onClose={onClose} foot={<button type="button" class="btn" onClick={go2}>Restart {first === t ? 'today' : sayDay(first)} at {showDose(s.amount, p.unit)}</button>}>
      <p>{lt ? `Last taken ${relDay(hereAt(lt.at, lt.off).slice(0, 10), t)}. ` : ''}{showDose(s.amount, p.unit)} is the dose you stopped on. After a break some labels restart lower, so ask whoever prescribes for you first. You can change the dose afterwards.</p>
      {early && <><Seg show label="First dose" value={on} onChange={setOn} options={[{ v: 'usual', l: sayDay(usual) }, { v: 'today', l: 'Today' }]} />{on === 'today' ? <p class="check care" role="status">Your last dose was {relDay(lt!.at.slice(0, 10), t)}, and your plan has them {n} days apart.</p> : <p class="hint">That keeps the {n} days between doses.</p>}</>}
      {s.schedule.cycle && <Seg show label={`${s.schedule.cycle.on} days on, ${s.schedule.cycle.off} off`} value={cycle} onChange={setCycle} options={[{ v: 'new', l: 'Begin a new cycle today' }, { v: 'old', l: 'Carry on the old one' }]} />}
      {ahead.length > 0 && <Switch label={`Keep the ${ahead.length} planned ${ahead.length === 1 ? 'change' : 'changes'}, moved along`} hint={ahead.map((x) => `${showDose(x.amount, p.unit)}: ${fmtDay(x.from, t)} becomes ${fmtDay(to(x), t)}`).join('. ')} on={keep} onChange={setKeep} />}
    </Sheet>
  );
}

export const openIt = (p: Protocol, v: Vial) => put('vials', { ...v, mixedOn: day.value, useWithinDays: p.route === 'injection' || p.route === 'nasal' ? v.useWithinDays : null } as Vial);

/** Mixing and drawing. With a vial it saves; on its own it is a calculator. */
export function MixSheet({ p, vial, onClose }: { p?: Protocol; vial?: Vial; onClose: () => void }) {
  const st = p ? stepNear(p, day.value) : undefined;
  const lastV = p ? vialsFor(p, data.value.vials).filter((v) => v.id !== vial?.id && v.waterMl).sort((a, b) => (b.mixedOn ?? '').localeCompare(a.mixedOn ?? ''))[0] : undefined;
  const [amt, setAmt] = useState<number | null>(vial?.amount ?? null);
  const [vu, setVu] = useState<DoseUnit>(vial?.unit ?? (p?.unit === 'IU' ? 'IU' : 'mg'));
  const [water, setWater] = useState<number | null>(vial?.waterMl ?? (vial && lastV?.amount === vial.amount && lastV.unit === vial.unit ? lastV.waterMl : null) ?? null);
  const [dose, setDose] = useState<number | null>(st?.amount ?? null);
  const [du, setDu] = useState<DoseUnit>(p?.unit ?? 'mg');
  const [bid, setBid] = useState<BarrelId>(settings.value.barrel);
  const [want, setWant] = useState<number | null>(null);
  const [on, setOn] = useState<Day>(vial?.mixedOn ?? day.value);
  const fresh = compound(p?.compoundId ?? null, p?.route)?.keepDays;
  const [keep, setKeep] = useState<number | null>(vial?.mixedOn ? vial.useWithinDays : fresh && (vial?.useWithinDays ?? 28) === 28 ? fresh.days : vial?.useWithinDays ?? 28);
  const b = barrel(bid);
  const nasal = p?.route === 'nasal';
  const [spray, setSpray] = useState<number | null>(vial?.sprayMl ?? lastV?.sprayMl ?? null);
  const sprays = nasal && amt && water && dose && spray ? portion({ amount: amt, unit: vu, waterMl: water, sprayMl: spray } as Vial, dose, du, 'nasal', b) : null;
  const d = !nasal && amt && water && dose ? draw(amt, vu, water, dose, du, b) : null;
  const checks = d ? checkDraw(d, b) : [];
  const mixed = amt && dose ? convert(dose, du, vu) === null : false;
  const back = amt && dose && want ? waterFor(amt, vu, dose, du, want, b) : null;
  const stop = checks.some((c) => c.level === 'stop');
  const [sure, setSure] = useState(false);
  // a tick given for one set of numbers says nothing about the next
  useEffect(() => setSure(false), [amt, vu, water, dose, du, bid]);
  async function submit() {
    if (!p || !vial || !water || !amt) return;
    if (await save([{ c: 'vials', r: { ...vial, amount: amt, unit: vu, waterMl: water, mixedOn: on, useWithinDays: keep || null, ...(vial.lost ? { lost: convert(vial.lost, vial.unit, vu) ?? vial.lost } : {}), ...(nasal && spray ? { sprayMl: spray } : {}) } as Vial }], { barrel: bid })) { onClose(); toast(vial.mixedOn ? 'Vial corrected' : 'Vial mixed', () => put('vials', vial)); }
  }
  return (
    <Sheet title={vial ? (vial.mixedOn ? `${p!.name} vial: water and date` : `Mix your ${p!.name} ${holder(p!.route)}`) : 'Mix and draw'} onClose={onClose} foot={vial ? <button type="button" class="btn" disabled={!water || !amt || (stop && !sure)} onClick={submit}>{vial.mixedOn ? 'Save changes' : 'Save mixed vial'}</button> : undefined} pin={d && !stop ? <>Draw to <b>{num(d.units, 1)} units</b> on a {barrelKind(b)} syringe</> : undefined}>
      <div class="two"><Field label="In the vial">{(id) => <Num id={id} value={amt} onChange={setAmt} big />}</Field><Seg label="Vial unit" value={vu} onChange={setVu} options={UNITS} /></div>
      <Field label="Water added" hint="The bacteriostatic water you put in. Go by what your pharmacy or prescriber wrote. More water does not change the dose, only how far you draw.">{(id, h) => <Num id={id} describedBy={h} value={water} onChange={setWater} unit="mL" big />}</Field>
      <div class="two"><Field label="One dose">{(id) => <Num id={id} value={dose} onChange={setDose} big />}</Field><Seg label="Dose unit" value={du} onChange={setDu} options={UNITS} /></div>
      {nasal && <Field label="One spray gives" hint="Printed on the pump or its box, often 0.1 mL.">{(id, h) => <Num id={id} describedBy={h} value={spray} onChange={setSpray} unit="mL" />}</Field>}
      {sprays && <div class="drawbox" aria-live="polite"><p class="drawn"><b>{num(sprays.count, 2)}</b> {sprays.word}</p><p class="hint">{showDose(dose!, du)} at {num(spray!, 3)} mL a spray.</p></div>}
      {sprays?.note && <p class="check care">{sprays.note}</p>}
      {!nasal && <Field label="Your syringe" hint={bid === 'u40-100' ? 'A U-40 syringe reads 2.5 times fewer units than a U-100 for the same volume. Check what is printed on it.' : 'Printed on the barrel. Nearly all insulin syringes sold in the US are U-100.'}>{(id, h) => <select id={id} aria-describedby={h} value={bid} onChange={(e) => setBid(e.currentTarget.value as BarrelId)}>{BARRELS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>}</Field>}
      {mixed && <p class="check stop" role="alert">mg and IU cannot be converted here: how much an IU weighs depends on the product. Use the same unit for both.</p>}
      {d && <div class="drawbox" aria-live="polite"><p class="drawn">Draw to <b>{num(d.units, 1)}</b> units<small> on a {barrelKind(b)} syringe</small></p><Syringe units={d.units} barrelId={bid} /><p class="hint">{sayDose(dose!, du, d, b)}</p><p class="hint">{num(Math.floor(d.dosesInVial + 1e-9), 0)} doses in the vial. Each unit on the syringe holds {showDose(convert(d.perUnit, vu, du) ?? d.perUnit, du)}.</p></div>}
      {!d && !mixed && !nasal && <p class="empty">Fill in the vial, the water and one dose to see how far to draw.</p>}
      <Checks list={checks} />
      {d && <Pharmacy units={d.units} b={b} />}
      {vial && stop && <label class="tick"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.currentTarget.checked)} /><span>I have checked, and this is right</span></label>}
      {!nasal && <details open={!!vial && !vial.mixedOn && !water}><summary>Not mixed yet? Choose an easy mark to draw to</summary><Field label="I want one dose to be">{(id) => <Num id={id} value={want} onChange={setWant} unit="units" />}</Field>
        {back !== null && back > 0 && <p>Add <b>{num(back, 2)} mL</b> of water.{back > 3 ? ' Many vials only hold 3 mL, so check it fits.' : ''} <button type="button" class="link" onClick={() => setWater(Number(back.toFixed(2)))}>Use this</button></p>}</details>}
      {vial && <div class="two"><Field label="Mixed on">{(id) => <input id={id} type="date" max={day.value} value={on} onChange={(e) => e.currentTarget.value && setOn(e.currentTarget.value)} />}</Field><Field label="Use within" hint={fresh?.note ?? '28 days is the usual rule for opened multi-dose vials.'}>{(id, h) => <Num id={id} describedBy={h} int value={keep} onChange={setKeep} unit="days" />}</Field></div>}
    </Sheet>
  );
}

/** Used up, or thrown away with some left. Asked, because a stray tap here would lose stock. */
function GoneSheet({ p, vial, onClose }: { p: Protocol; vial: Vial; onClose: () => void }) {
  const l = left(vial, data.value.doses), some = l > vial.amount * 0.005;
  const [on, setOn] = useState<Day>(day.value);
  return (
    <Sheet title={some ? `${showDose(l, vial.unit)} is still in it` : 'All used up?'} onClose={onClose} foot={<button type="button" class="btn" onClick={async () => { await put('vials', { ...vial, finishedOn: on, ...(some ? { thrownAway: l } : {}) } as Vial); onClose(); toast(some ? 'Marked as thrown away' : 'Marked as empty', () => put('vials', vial)); }}>{some ? 'Mark as thrown away' : 'Mark as empty'}</button>}>
      <p>{some ? `By your log there is ${showDose(l, vial.unit)} left. If it really is empty, that is fine too: this takes it out of your stock.` : `It moves to your finished ${holder(p.route, vial)}s, with its doses.`} You can put it back in use later.</p>
      <Field label="On">{(id) => <input id={id} type="date" max={day.value} value={on} onChange={(e) => e.currentTarget.value && setOn(e.currentTarget.value)} />}</Field>
    </Sheet>
  );
}

type Form = 'powder' | 'ready' | 'pen';
const formOf = (v?: Vial): Form => (v?.pen ? 'pen' : v?.ready ? 'ready' : 'powder');
export function VialSheet({ p, vial, onClose, onMix }: { p: Protocol; vial?: Vial; onClose: () => void; onMix: (v: Vial) => void }) {
  const last = vialsFor(p, data.value.vials)[0], f0 = vial ?? last, t = day.value;
  const oral = p.route === 'oral', wet = p.route === 'injection' || p.route === 'nasal';
  // pens bought just before a planned change are usually for the new dose
  const st = stepNear(p, t), coming = sortedSteps(p).find((s) => s.from > t && s.from <= addDays(t, 14) && s.amount !== st.amount);
  const answeredNow = coming ? answered(p, data.value.doses, t, coming.from) : null;
  const moreFirst = !!coming && slots(p, t, addDays(coming.from, -1)).some((s) => !answeredNow!.has(s.key));
  const [form, setForm] = useState<Form | null>(!wet ? 'powder' : f0 ? formOf(f0) : null);
  const [pen, setPen] = useState<'single' | 'dial'>(f0?.pen ?? 'single');
  const [f, setF] = useState<Vial>(vial ?? { id: uid(), updatedAt: 0, protocolId: p.id, amount: last?.pen === 'single' ? 0 : last?.amount ?? 0, unit: last?.unit ?? (p.unit === 'IU' ? 'IU' : p.unit === 'mcg' && !wet ? 'mcg' : 'mg'), waterMl: null, mixedOn: null, useWithinDays: wet && !last?.pen ? last?.useWithinDays ?? 28 : last?.useWithinDays ?? null, each: last?.pen === 'single' ? convert((coming && !moreFirst ? coming : st).amount, p.unit, last.unit) ?? undefined : last?.each, sprayMl: last?.sprayMl, lost: 0, addedOn: t, blend: last?.blend });
  const [count, setCount] = useState<number | null>(1);
  /** capsules in a bottle, or pens in a box */
  const [inside, setInside] = useState<number | null>(f0?.each ? Math.round((f0.amount / f0.each) * 100) / 100 : null);
  const [gone, setGone] = useState(false);
  const [keepSet, setKeepSet] = useState(false);
  const [per, setPer] = useState<'ml' | 'all' | ''>(f0?.ready ? 'ml' : '');
  /** typed here, so it is what the label prints and a change of mind about what it means keeps it */
  const [printed, setPrinted] = useState(false);
  const [ml, setMl] = useState<number | null>(f0?.ready ? f0.waterMl : null);
  const [strength, setStrength] = useState<number | null>(f0?.ready && f0.waterMl ? f0.amount / f0.waterMl : null);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const set = (x: Partial<Vial>) => setF({ ...f, ...x });
  const single = form === 'pen' && pen === 'single', dial = form === 'pen' && pen === 'dial', ready = form === 'ready', counted = oral || single;
  const each = single && !vial && f.each === undefined ? convert((coming && !moreFirst ? coming : st).amount, p.unit, f.unit) ?? undefined : f.each;
  const amount = counted ? (inside ?? 0) * (each ?? 0) : ready ? (per === 'ml' ? (strength ?? 0) * (ml ?? 0) : strength ?? 0) : f.amount;
  const made: Vial = { ...f, amount, each: counted ? each : undefined, waterMl: ready ? ml : form === 'pen' ? null : f.waterMl, pen: form === 'pen' ? pen : undefined, ready: ready || undefined, blend: form === 'pen' ? undefined : f.blend, useWithinDays: dial && !vial && !last?.pen && !keepSet ? null : f.useWithinDays };
  const word = holder(p.route, form ? made : null);
  // can be under zero when more was logged out of it than it held, and the correction has to start from there
  // counted from the amount and unit as they stand in the form, so correcting both at once is not counted twice
  const lost = vial ? convert(f.lost, vial.unit, f.unit) ?? f.lost : 0;
  const raw = vial ? amount - used({ ...vial, unit: f.unit, lost }, data.value.doses) : null;
  const [typed, setReal] = useState<{ v: number | null } | null>(null);
  const real = typed ? typed.v : raw === null ? null : Math.max(0, raw);
  const need = convert(st.amount, p.unit, f.unit);
  const tiny = need !== null && amount > 0 && need > amount * 1.0001 && !single;
  const other = single && need !== null && !!each && Math.abs(need - each) > each * 0.001;
  const b = barrel(settings.value.barrel);
  const one = ready && p.route === 'injection' && amount > 0 && ml ? portion(made, st.amount, p.unit, p.route, b) : null;
  const full = amount > 0 && (!ready || (!!ml && !!per));
  async function submit(then?: 'open') {
    setTried(true);
    if (!full || busy) return;
    setBusy(true);
    if (vial) {
      const ok = await editRec('vials', vial, { ...made, lost: typed && real !== null && Math.abs(real - Math.max(0, raw!)) > 1e-6 ? lost + raw! - real : lost });
      if (ok === null) { onClose(); toast('This was deleted in another window, so nothing was saved'); } else if (ok) { onClose(); toast('Saved', () => put('vials', vial)); } else setBusy(false);
      return;
    }
    const n = single ? 1 : Math.min(50, Math.max(1, count ?? 1));
    // single-use pens are ready to go: there is nothing to open ahead of time and no clock that starts
    const base: Vial = { ...made, mixedOn: single ? t : null, useWithinDays: single ? null : made.useWithinDays };
    const all = Array.from({ length: n }, (_, i) => ({ ...base, id: i ? uid() : base.id }));
    if (then && !needsMix(p.route, all[0])) all[0] = { ...all[0], mixedOn: t };
    if (await save(all.map((r) => ({ c: 'vials' as const, r })))) { onClose(); if (then && needsMix(p.route, all[0])) onMix(all[0]); else toast(single ? `${inside} ${inside === 1 ? 'pen' : 'pens'} added` : n > 1 ? `${n} ${word}s added` : `${word[0].toUpperCase()}${word.slice(1)} added`); } else setBusy(false);
  }
  if (vial && gone) return <GoneSheet p={p} vial={vial} onClose={onClose} />;
  const unitSeg = <Seg label="Unit" value={f.unit} onChange={(v) => set({ unit: v })} options={UNITS} />;
  const miss = (bad: boolean, text: string) => (tried && bad ? text : null);
  return (
    <Sheet title={vial ? `Edit ${word}${single ? 's' : ''}` : form ? `Add ${p.name} ${word}s` : `Add ${p.name}`} onClose={onClose} foot={!form ? undefined : vial ? <button type="button" class="btn" disabled={busy} onClick={() => submit()}>Save changes</button> : single ? <button type="button" class="btn" disabled={busy} onClick={() => submit()}>Add pens</button> : <><button type="button" class="btn ghost" disabled={busy} onClick={() => submit()}>Add sealed</button><button type="button" class="btn" disabled={busy} onClick={() => submit('open')}>Add and {needsMix(p.route, made) ? 'mix' : 'open'} one</button></>}>
      {wet && !vial && (form ? <Seg show label="How it comes" value={form} onChange={(v) => setForm(v)} options={formsFor(p.route)} /> : <fieldset><legend>How does it come?</legend><ul class="rows pick">{formsFor(p.route).map((o) => <li key={o.v}><button type="button" class="line" onClick={() => setForm(o.v)}><span class="ico"><Icon n={o.v === 'pen' ? 'pen' : o.v === 'ready' ? (p.route === 'nasal' ? 'nasal' : 'vial') : 'powder'} /></span><span class="grow"><b>{o.l}</b><small>{o.hint}</small></span><Icon n="next" size={18} /></button></li>)}</ul></fieldset>)}
      {form && <>
        {form === 'pen' && !vial && <Seg show label="Each pen" value={pen} onChange={(v) => setPen(v)} options={[{ v: 'single', l: 'Holds one dose' }, { v: 'dial', l: 'Is set to a dose' }]} />}
        {counted && <><div class="two"><Field label={single ? 'In each pen' : 'In each capsule'} error={miss(!each, 'Enter what is printed on it.')}>{(id, h) => <Num id={id} describedBy={h} value={each} onChange={(v) => set({ each: v ?? undefined })} big />}</Field>{unitSeg}</div>
          <Field label={single ? 'How many pens' : `Capsules or tablets in each ${word}`} error={miss(!inside, 'Enter how many.')}>{(id, h) => <Num id={id} describedBy={h} int value={inside} onChange={setInside} big={!single} />}</Field></>}
        {!counted && !ready && <div class="two"><Field label={`In each ${word}`} hint={dial ? 'All the doses in it together.' : undefined} error={miss(!(amount > 0), 'Enter what is printed on it.')}>{(id, h) => <Num id={id} describedBy={h} value={f.amount || null} onChange={(v) => set({ amount: v ?? 0 })} big />}</Field>{unitSeg}</div>}
        {ready && <>
          <Seg show label="The label gives the amount" value={per as 'ml'} onChange={(v) => { setPer(v); if (strength && ml && per && !printed) setStrength(v === 'all' ? strength * ml : strength / ml); }} options={[{ v: 'ml', l: 'In each mL' }, { v: 'all', l: 'In the whole vial' }]} />
          <p class="hint">“5 mg/mL” is in each mL. “5 mg/2 mL” is in the whole vial: 5 mg in 2 mL.</p>
          {!per && tried && <p class="err" role="alert">Choose which one the label means. The two can be a double dose apart.</p>}
          {per && <><div class="two"><Field label={per === 'ml' ? 'Strength in 1 mL' : 'In the whole vial'} error={miss(!strength, 'Enter what is printed on it.')}>{(id, h) => <Num id={id} describedBy={h} value={strength} onChange={(v) => { setPrinted(true); setStrength(v); }} big />}</Field>{unitSeg}</div>
          <Field label="Liquid in the vial" error={miss(!ml, 'Enter how many mL are in it.')}>{(id, h) => <Num id={id} describedBy={h} value={ml} onChange={setMl} unit="mL" />}</Field></>}
          {full && <p class="note" aria-live="polite"><b>{showDose(amount, f.unit)} in {num(ml!, 2)} mL, which is {showDose(amount / ml!, f.unit)} in each mL.</b> Check both against the label.{one?.draw ? ` One dose of ${showDose(st.amount, p.unit)} is ${num(one.count, 1)} units on your ${barrelKind(b)} syringe.` : ''}</p>}
          {one?.draw && <Pharmacy units={one.count} b={b} />}
        </>}
        {tiny && <p class="check stop" role="alert">One dose of {showDose(st.amount, p.unit)} is more than this whole {word}. Check mg against mcg{ready ? ', and whether the label means each mL or the whole vial' : ''}.</p>}
        {other && <p class="check care" role="status">Your plan has {showDose(st.amount, p.unit)} now. These are kept for when it reaches {showDose(each!, f.unit)}.</p>}
        {need === null && <p class="check stop" role="alert">Your doses are in {p.unit}, and this {word} is in {f.unit}. They cannot be compared, so it would not count down.</p>}
        {!vial && !single && <Field label={`How many ${word}s`}>{(id) => <Num id={id} int value={count} onChange={setCount} />}</Field>}
        {p.route === 'nasal' && (vial || ready) && <Field label="One spray gives" hint="Printed on the pump or its box, often 0.1 mL.">{(id, h) => <Num id={id} describedBy={h} value={f.sprayMl} onChange={(v) => set({ sprayMl: v ?? undefined })} unit="mL" />}</Field>}
        {(dial || ready) && <Field label="Once opened, use within" hint={dial ? 'On the leaflet that came with it. It differs from pen to pen.' : 'Go by the label. 28 days is the usual rule for opened multi-dose vials.'}>{(id, h) => <Num id={id} describedBy={h} int value={made.useWithinDays} onChange={(v) => { setKeepSet(true); set({ useWithinDays: v }); }} unit="days" />}</Field>}
        {vial && (dial || ready || oral) && vial.mixedOn && <Field label="Opened on">{(id) => <input id={id} type="date" max={t} value={f.mixedOn ?? ''} onChange={(e) => e.currentTarget.value && set({ mixedOn: e.currentTarget.value })} />}</Field>}
        {vial && vialState(vial) === 'open' && (counted && each ? <Field label={single ? 'Pens left' : 'Left in the bottle'} hint="Correct this if some were lost or wasted.">{(id, h) => <Num id={id} describedBy={h} value={real === null ? null : Number((real / each!).toFixed(4))} onChange={(v) => setReal({ v: v === null ? null : v * each! })} />}</Field>
          : <Field label={`Left in the ${word}`} hint="Correct this if some was spilled or wasted.">{(id, h) => <Num id={id} describedBy={h} value={real} onChange={(v) => setReal({ v })} unit={f.unit} />}</Field>)}
        {vial && wet && needsMix(p.route, vial) && vialState(vial) === 'open' && <button type="button" class="btn ghost wide" onClick={() => { onClose(); onMix(vial); }}>Correct the water or the date</button>}
        {vial && vialState(vial) === 'open' && <button type="button" class="btn ghost wide" onClick={() => setGone(true)}>{single ? 'All used or thrown away' : 'Empty or thrown away'}</button>}
        {vial?.finishedOn && <button type="button" class="btn ghost wide" onClick={async () => { if (!(await put('vials', { ...vial, finishedOn: null, thrownAway: undefined } as Vial))) return; onClose(); toast('Back in use', () => put('vials', vial)); }}>Put it back in use</button>}
        <details open={!!(f.batch || f.cost || f.expiresOn || f.blend?.length)}><summary>{form === 'pen' ? 'Batch, expiry, cost' : 'Batch, expiry, cost, blend'}</summary>
          <div class="two"><Field label="Batch or lot">{(id) => <input id={id} value={f.batch ?? ''} onInput={(e) => set({ batch: e.currentTarget.value || undefined })} />}</Field><Field label={single ? 'Cost of them all' : 'Cost each'}>{(id) => <Num id={id} value={f.cost} onChange={(v) => set({ cost: v ?? undefined })} />}</Field></div>
          <Field label="Printed expiry">{(id) => <input id={id} type="date" value={f.expiresOn ?? ''} onChange={(e) => set({ expiresOn: e.currentTarget.value || null })} />}</Field>
          {f.expiresOn && <button type="button" class="link" onClick={() => set({ expiresOn: null })}>Clear expiry</button>}
          {form !== 'pen' && <fieldset><legend>Also in the {word}</legend><p class="hint">The amount above is what your dose counts. Each part here is shown beside a dose in proportion.</p>{(f.blend ?? []).map((x, i) => <div class="blend" key={i}><input aria-label={`Blend part ${i + 1}`} placeholder="Name" value={x.name} onInput={(e) => set({ blend: f.blend!.map((y, k) => (k === i ? { ...y, name: e.currentTarget.value } : y)) })} /><Num label={`Blend part ${i + 1} amount`} unit="mg" value={x.amount || null} onChange={(v) => set({ blend: f.blend!.map((y, k) => (k === i ? { ...y, amount: v ?? 0 } : y)) })} /><button type="button" class="icon" aria-label={`Remove part ${i + 1}`} onClick={() => set({ blend: f.blend!.filter((_, k) => k !== i) })}><Icon n="x" size={16} /></button></div>)}<button type="button" class="link" onClick={() => set({ blend: [...(f.blend ?? []), { name: '', amount: 0, unit: 'mg' }] })}>Add a part</button></fieldset>}
        </details>
        {vial && <button type="button" class="link bad" onClick={async () => { const u = await remove('vials', vial.id); if (!u) return; onClose(); toast('Deleted', u); }}>Delete {single ? 'these pens' : `this ${word}`}</button>}
      </>}
    </Sheet>
  );
}
/** A nose spray is never a pen, and nobody draws it with a syringe. */
const formsFor = (r: Protocol['route']) => (r === 'nasal' ? FORMS.filter((x) => x.v !== 'pen').map((x) => (x.v === 'ready' ? { ...x, l: 'Ready-made spray', hint: 'A bottle you use as it is' } : x)) : FORMS);
const FORMS: { v: Form; l: string; hint: string }[] = [{ v: 'powder', l: 'Powder to mix', hint: 'You add bacteriostatic water' }, { v: 'ready', l: 'Ready-made liquid', hint: 'A vial you draw from with a syringe' }, { v: 'pen', l: 'Pens', hint: 'Zepbound, Wegovy, Ozempic and others' }];

/** The draw worked out here against the one printed by the pharmacy. The two disagreeing is the moment to stop. */
function Pharmacy({ units, b }: { units: number; b: ReturnType<typeof barrel> }) {
  const [said, setSaid] = useState<number | null>(null);
  const off = said !== null && said > 0 && Math.abs(said - units) > Math.max(0.5, units * 0.02);
  return (<>
    <Field label="Does your pharmacy or prescriber give a number of units?" hint="Optional, and not saved. A second check on the numbers above.">{(id, h) => <Num id={id} describedBy={h} value={said} onChange={setSaid} unit="units" />}</Field>
    <div role="alert">{off && <p class="check stop">They say {num(said!, 1)} units and these numbers make {num(units, 1)} on a {barrelKind(b)} syringe. Do not draw until you know why. The strength, the water, the dose or the syringe is different from what they had in mind, so ask them.</p>}</div>
    {said !== null && said > 0 && !off && <p class="check ok" role="status">Same as here.</p>}
  </>);
}

const Warns = ({ c }: { c: Compound }) => <>{c.warns!.map((w) => <dd key={w}>{w}</dd>)}<dd>{c.source && <Link href={c.source.url}>{c.source.label}</Link>}</dd></>;
export function Facts({ c, brief }: { c: Compound; brief?: boolean }) {
  const t = settings.value.tested;
  return (
    <div class="facts">
      {!brief && <p>{c.what}</p>}
      <dl><div><dt>{APPROVAL_WORD[c.approval]}</dt><dd>{c.approvalNote}</dd></div>
        <div class={t && (c.sport === 'prohibited' || c.sport === 'unapproved') ? 'warn' : ''}><dt>{SPORT_WORD[c.sport]}</dt><dd>{c.sportNote} <Link href={USADA}>USADA on the 2027 list</Link>, <Link href={WADA}>WADA list, 2025</Link>, <Link href={GLOBAL_DRO}>Global DRO</Link></dd></div>
        {brief && c.warns && <div><dt>The label warns</dt><Warns c={c} /></div>}</dl>
      {!brief && <details><summary>{['Half-life', c.warns && 'label warnings', c.late && 'late doses'].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' and $1')}</summary><dl>
        <div><dt>{c.halfLife ? `Half-life ${c.halfLife >= 48 ? `about ${num(c.halfLife / 24, 1)} days` : c.halfLife >= 1 ? `about ${num(c.halfLife, 1)} hours` : `about ${num(c.halfLife * 60, 0)} minutes`}` : 'Half-life not established'}</dt><dd>{c.halfLifeNote} {c.source && <Link href={c.source.url}>{c.source.label}</Link>}</dd></div>
        {c.warns && <div><dt>Also on the label</dt><Warns c={c} /></div>}
        {c.late && <div><dt>If a dose is late</dt><dd>{c.late.text} <Link href={c.late.url}>{c.late.label}</Link></dd></div>}</dl></details>}
      {!brief && <p class="hint">Approval and sport status checked {fmtDay(CHECKED, '1999')}. Both change.</p>}
    </div>
  );
}

const count = (n: number, word: string) => `${num(n, 0)} ${word}${n === 1 ? '' : 's'}`;
const span = (n: number) => (n < 14 ? `${n} ${n === 1 ? 'day' : 'days'}` : `${Math.round(n / 7)} weeks`);
/** Spots and vials that came with a reaction, counted and left at that. */
function Reacted({ p }: { p: Protocol }) {
  const d = data.value, inj = new Set(d.protocols.filter((q) => q.route === 'injection').map((q) => q.id)), mine = d.doses.filter((x) => x.protocolId === p.id);
  const site = reactions(d.doses.filter((x) => inj.has(x.protocolId)), 'site'), vial = reactions(mine, 'vialId');
  const last = mine.filter((x) => !x.deleted && x.status === 'taken').length, hit = mine.filter((x) => !x.deleted && x.reacted).length;
  return hit > 0 && <><p>A spot reacted after {hit} of {last} {last === 1 ? 'shot' : 'shots'}.</p><ul class="dots">{site.slice(0, 4).map((x) => <li key={x.id}>{siteName(x.id)}: {x.hit} of {x.of}</li>)}{vial.slice(0, 3).map((x) => { const v = d.vials.find((y) => y.id === x.id); return v && <li key={x.id}>{vialName(v, day.value, p.route)}: {x.hit} of {x.of}</li>; })}</ul></>;
}
/** What it comes in, filled to what is left. Pens and capsules are drawn one by one, down to the last. */
function Art({ v, p, l, w }: { v: Vial | null; p: Protocol; l: number; w: number }) {
  const cap = `var(--cap${p.color % 7})`, st = v && vialState(v), look = lookOf(p.route, v), part = !v || st === 'finished' ? 0 : l / v.amount, glass = `glass${v ? '' : ' none'}`;
  const pic = (inside: ComponentChildren) => <svg class={`art art-${look}`} viewBox="0 0 28 44" width={w} height={(w * 44) / 28} aria-hidden="true">{inside}</svg>;
  /** liquid, cream or powder, up to its level */
  const level = (x: number, y: number, wide: number, high: number) => part > 0 && <rect class={v && st === 'sealed' && needsMix(p.route, v) ? 'powder' : 'liq'} x={x} y={y + high * (1 - part)} width={wide} height={high * part} rx="1.5" />;
  if (look === 'pen') {
    const each = v!.each, n = each ? Math.min(8, Math.round(v!.amount / each)) : 1, on = each ? Math.ceil(l / each - 1e-6) : 0;
    return pic(<><rect x="9" y="1" width="10" height="12" rx="3" fill={cap} /><path class="glass" d="M9 13h10v25l-3 2v3h-4v-3l-3-2Z" />{each ? Array.from({ length: n }, (_, i) => <rect key={i} class={i < on ? 'liq' : 'powder'} x="11.5" y={35 - i * (20 / n)} width="5" height={20 / n - 1} rx=".8" />) : level(11.5, 16, 5, 20)}</>);
  }
  if (look === 'pills') return pic(<><rect x="4" y="1" width="20" height="8" rx="2" fill={cap} /><path class="rib" d="M8 3v4M12 3v4M16 3v4M20 3v4" /><rect class={glass} x="5.5" y="9" width="17" height="33.5" rx="3" />{Array.from({ length: Math.ceil(part * 10 - 1e-6) }, (_, i) => <rect key={i} class="liq" x={i % 2 ? 14.4 : 7.2} y={36 - Math.floor(i / 2) * 5.9} width="6.4" height="4.8" rx="2.4" />)}</>);
  if (look === 'spray') return pic(<><path d="M12.5 1h3a.5.5 0 0 1 .5.5V8h4.5a1 1 0 0 1 1 1v3h-15V9a1 1 0 0 1 1-1H12V1.5a.5.5 0 0 1 .5-.5Z" fill={cap} /><rect class={glass} x="7" y="12.5" width="14" height="30" rx="4" />{level(8.5, 15, 11, 26)}</>);
  if (look === 'jar') return pic(<><rect x="2.5" y="13" width="23" height="8" rx="2" fill={cap} /><rect class={glass} x="4" y="21" width="20" height="21.5" rx="3.5" />{level(5.5, 23, 17, 18)}</>);
  return pic(<><rect x="8" y="1" width="12" height="6" rx="1.5" fill={cap} /><path class={glass} d="M9 8h10v4l4 4v24a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V16l4-4Z" />{st === 'sealed' && v ? <path class={needsMix(p.route, v) ? 'powder' : 'liq'} d="M10 9h8v3.5l4 4V40a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V16.5l4-4Z" /> : level(6, 16, 16, 26)}</>);
}

export function VialRow({ v, p, onEdit, onMix }: { v: Vial; p: Protocol; onEdit: () => void; onMix: () => void }) {
  const st = vialState(v), l = left(v, data.value.doses), until = goodUntil(v), t = day.value;
  const step = stepNear(p, t), on = isRunning(p, t), each = on ? convert(step.amount, p.unit, v.unit) : null, per = on ? costPerDose(v, step.amount, p) : null;
  const old = st !== 'finished' && until && until < t;
  // what is in it can outlast the date on it
  const plannedN = st === 'open' && until && !old && each && step.schedule.every !== 'asNeeded' ? slots(p, t, until).filter((s) => !answered(p, data.value.doses, t, until).has(s.key)).length : null;
  const fits = plannedN !== null && each && plannedN < Math.floor(l / each + 1e-6) ? plannedN : null;
  return (
    <li class={`vial ${st}`}>
      <Art v={v} p={p} l={l} w={28} />
      <button type="button" class="grow plain" onClick={onEdit}><b>{v.pen === 'single' ? `${showDose(v.each!, v.unit)} pens` : `${showDose(v.amount, v.unit)}${v.pen ? ' pen' : ''}`}{v.blend?.length ? ' blend' : ''}{v.batch ? <small class="lot"> batch {v.batch}</small> : null}</b>
        <small class={old ? 'err' : ''}>{st === 'open' ? `${v.each ? `${num(l / v.each, 1)} of ${num(v.amount / v.each, 0)} ${v.pen ? 'pens' : 'capsules'}` : showDose(l, v.unit)} left${each && !v.pen ? `, ${count(Math.floor(l / each + 1e-6), 'dose')}` : v.pen === 'single' && each && each !== v.each ? `. Your dose now is ${showDose(step.amount, p.unit)}` : v.pen === 'dial' && each ? `, ${count(Math.floor(l / each + 1e-6), 'dose')}` : ''}` : st === 'sealed' ? 'Sealed' : `${v.thrownAway ? `Thrown away ${fmtDay(v.finishedOn!, t)} with ${showDose(v.thrownAway, v.unit)} left` : `Finished ${fmtDay(v.finishedOn!, t)}`}`}{until && st !== 'finished' ? `. ${old ? 'Was good until' : 'Good until'} ${fmtDay(until, t)}${fits !== null ? `, so ${fits ? `only ${count(fits, 'planned dose')} before then` : 'before your next planned dose'}` : ''}` : ''}{per && st !== 'finished' ? `. ${num(per, 2)} per dose` : ''}</small></button>
      {st === 'sealed' && <button type="button" class="btn small ghost" onClick={onMix}>{needsMix(p.route, v) ? 'Mix' : 'Open'}</button>}
      {st === 'open' && old && <button type="button" class="btn small ghost" onClick={async () => { if (await put('vials', { ...v, finishedOn: t, ...(l > 0 ? { thrownAway: l } : {}) } as Vial)) toast('Marked as thrown away', () => put('vials', v)); }}>Throw away</button>}
    </li>
  );
}

export function ProtocolPage() {
  const d = data.value, t = day.value;
  const p = d.protocols.find((x) => x.id === arg.value && !x.deleted);
  const [dose, setDose] = useState<DoseTarget | null>(null);
  const [step, setStep] = useState<Step | 'new' | null>(null);
  const [vial, setVial] = useState<Vial | 'new' | null>(null);
  const [mix, setMix] = useState<Vial | null>(null);
  const [edit, setEdit] = useState(false);
  const [back, setBack] = useState(false);
  const [ending, setEnding] = useState(false);
  const [remind, setRemind] = useState(false);
  const [gaps, setGaps] = useState(false);
  const mixOrOpen = async (v: Vial) => { if (needsMix(p!.route, v)) setMix(v); else { if (await openIt(p!, v)) toast('Opened', () => put('vials', v)); } };
  const [more, setMore] = useState(3);
  const c = compound(p?.compoundId ?? null, p?.route);
  const mine = useMemo(() => (p ? d.doses.filter((x) => !x.deleted && x.protocolId === p.id).sort((a, b) => b.at.localeCompare(a.at)) : []), [d.doses, p?.id]);
  const curve = useMemo(() => {
    if (!p || !c?.halfLife || c.halfLife < CURVE_MIN_HALF_LIFE || !mine.some((x) => x.status === 'taken')) return null;
    const end = dayNum(t) + 14, first = Math.max(dayNum(mine.at(-1)!.at), dayNum(t) - 84);
    // what is planned from here is drawn as if taken
    const done = answered(p, d.doses, t, addDays(t, 14));
    const ahead: Dose[] = slots(p, t, addDays(t, 14)).filter((s) => !done.has(s.key)).map((s) => ({ id: s.key, updatedAt: 0, protocolId: p.id, at: `${s.day}T${s.time}`, status: 'taken', amount: s.step.amount, unit: p.unit }));
    const all = [...mine, ...ahead], pts: { day: string; v: number }[] = [];
    for (let n = first; n <= end; n++) for (const h of [0, 6, 12, 18]) pts.push({ day: `${fromNum(n)}T${String(h).padStart(2, '0')}`, v: levelAt(`${fromNum(n)}T${String(h).padStart(2, '0')}:00`, all, c.halfLife!, c.tmax ?? c.halfLife! / 5) });
    const top = Math.max(...pts.map((x) => x.v));
    return pts.map((x) => ({ day: x.day, v: (x.v / top) * 100 }));
  }, [p, mine, t]);
  if (!p) return <main><p class="empty">That peptide is no longer here.</p><button type="button" class="btn" onClick={() => go('peptides')}>Go to peptides</button></main>;
  const live = isRunning(p, t), cur = stepOn(p, t), steps = sortedSteps(p), nx = live ? nextSlot(p, t, new Set(answered(p, d.doses, t, addDays(t, 60)).keys())) : null;
  const vials = vialsFor(p, d.vials), sup = supply(p, d.vials, d.doses, t), a = adherence(p, d.doses, addDays(t, -90), t), lt = lastTaken(p, d.doses);
  return (
    <main>
      <header class="pagehead"><button type="button" class="icon" aria-label="Back" onClick={() => go('peptides')}><Icon n="back" /></button><div class="grow"><h1><Cap c={p.color} />{p.name}</h1><p>{live && p.endDate ? 'Last day today' : cur && live ? `${showDose(cur.amount, p.unit)}, ${midSchedule(cur.schedule)}` : live ? `Starts ${fmtDay(steps[0].from, t)}` : `Ended ${fmtDay(p.endDate!, t)}`}</p></div><button type="button" class="link" onClick={() => setEdit(true)}>Edit</button></header>
      <div class="stack row">{!live && <button type="button" class="btn" onClick={() => setBack(true)}>Restart</button>}<button type="button" class={`btn${live ? '' : ' ghost'}`} onClick={() => setDose({ protocol: p, slot: meant(p, d.doses, t) })}>Log a dose</button>{live && !p.endDate && <button type="button" class="btn ghost" onClick={() => setStep('new')}>Change dose</button>}</div>
      {nx && <p class="hint">Next dose {relDay(nx.day, t)}, {fmtTime(nx.time)}.{lt ? ` Last taken ${relDay(hereAt(lt.at, lt.off).slice(0, 10), t)}.` : ''} <button type="button" class="link" onClick={() => setRemind(true)}>Remind me</button></p>}
      <div class="cols">
        <section class="block"><div class="bh"><h2>{vials.some((v) => v.pen) ? (vials.every((v) => v.pen) ? 'Pens' : 'Vials and pens') : holders(vials.length && vials.every((v) => lookOf(p.route, v) === 'pills') ? 'oral' : p.route)}</h2><button type="button" class="link" onClick={() => setVial('new')}>Add</button></div>
          {vials.length ? <ul class="rows">{vials.filter((v) => vialState(v) !== 'finished').map((v) => <VialRow key={v.id} v={v} p={p} onEdit={() => setVial(v)} onMix={() => mixOrOpen(v)} />)}</ul> : <div class="empty"><p>Add {p.route === 'injection' ? 'your vials or pens' : `a ${holder(p.route)}`} and each dose you log comes out of {p.route === 'injection' ? 'them' : 'it'}. You will see {p.route === 'injection' ? 'how much to draw and ' : ''}when it runs out.</p><button type="button" class="btn ghost wide" onClick={() => setVial('new')}>Add {p.route === 'injection' ? 'pens or a vial' : `a ${holder(p.route)}`}</button></div>}
          {sup && live && <p class="hint">{sup.runsOut ? (sup.doses ? `Enough for ${sup.doses} more ${sup.doses === 1 ? 'dose' : 'doses'}. The first one it cannot cover is ${fmtDay(sup.runsOut, t)}.${sup.wasted ? ' Some of what you have passes its date before then.' : ''}` : 'Not enough for the next dose.') : cur?.schedule.every === 'asNeeded' ? '' : 'Enough for more than a year.'}</p>}
          {vials.some((v) => vialState(v) === 'finished') && <details><summary>Finished</summary><ul class="rows">{vials.filter((v) => vialState(v) === 'finished').map((v) => <VialRow key={v.id} v={v} p={p} onEdit={() => setVial(v)} onMix={() => {}} />)}</ul></details>}
        </section>
        {p.route === 'injection' && mine.some((x) => x.site) && <section class="block"><div class="bh"><h2>Sites</h2></div><Reacted p={p} /><SiteMap doses={d.doses.filter((x) => d.protocols.some((q) => q.id === x.protocolId && q.route === 'injection'))} /></section>}
        {(curve || c) && <section class="block"><div class="bh"><h2>Estimated level</h2></div>
          {curve ? <><LineChart area zero label={`Estimated ${p.name} level`} pts={curve} height={160} fmt={(v) => `${num(v, 0)}%`} from={curve[0].day.slice(0, 10)} to={curve.at(-1)!.day.slice(0, 10)} marks={[{ day: t }]} /><p class="hint">Share of the highest point shown, from {c!.source ? <Link href={c!.source.url}>published half-life figures</Link> : 'published figures'} and your logged doses. The upright line is today, and planned doses are drawn after it. This is an estimate for an average person, not a blood test.</p></> : <p class="hint">{c!.halfLife && c!.halfLife >= CURVE_MIN_HALF_LIFE ? 'Log a dose to see the estimate.' : c!.halfLifeNote}</p>}
        </section>}
        <section class="block"><div class="bh"><h2>Doses over time</h2></div>
          <ol class="steps">{steps.map((s, i) => <li key={s.id} class={s.from > t ? 'plan' : s.id === cur?.id ? 'now' : ''}><button type="button" class="line" onClick={() => setStep(s)}><span class="grow"><b>{showDose(s.amount, p.unit)}</b><small>{saySchedule(s.schedule)}{s.schedule.every !== 'asNeeded' ? `, ${sayTimes(s.schedule)}` : ''}</small></span><small>{s.from > t ? 'Planned ' : ''}{fmtDay(s.from, t)}{steps[i + 1] ? `, ${span(runDays(p, s.from, steps[i + 1].from))}` : ''}</small></button></li>)}</ol>
          {a.planned > 0 && <p class="hint">Last 90 days: {a.taken} of {a.planned} planned doses taken{a.skipped ? `, ${a.skipped} skipped` : ''}{a.missed ? `, ${a.missed} not logged` : ''}.{a.filled > 0 ? ` ${a.filled} of them ${a.filled === 1 ? 'was' : 'were'} filled in at setup.` : ''}{a.missed > 0 && live && <> <button type="button" class="link" onClick={() => setGaps(true)}>Fill in the gaps</button></>}</p>}
        </section>
        <section class="block"><div class="bh"><h2>Dose log</h2></div>
          {!mine.length && <p class="empty">No doses logged yet.</p>}
          <ul class="rows">{mine.slice(0, more).map((x) => <li key={x.id}><button type="button" class="line" onClick={() => setDose({ protocol: p, dose: x })}><span class="when"><b>{fmtDay(x.at)}</b><small>{fmtTime(x.at)}</small></span><span class="grow"><b>{x.status === 'taken' ? showDose(x.amount, x.unit) : 'Skipped'}</b><small>{[x.site && siteName(x.site), d.vials.find((v) => v.id === x.vialId)?.batch && `Batch ${d.vials.find((v) => v.id === x.vialId)!.batch}`, x.reason, x.note].filter(Boolean).join('. ')}</small></span></button></li>)}</ul>
          {mine.length > more && <button type="button" class="btn ghost wide" onClick={() => setMore(more + 40)}>Show older</button>}
        </section>
        {!c && partsOf(p.name).map((x) => <section key={x.id} class="block"><div class="bh"><h2>About {x.name}</h2></div><Facts c={x} /></section>)}
        {c && <section class="block"><div class="bh"><h2>About {c.name}</h2></div><Facts c={c} /></section>}
      </div>
      <div class="stack">{!live ? null : p.endDate ? <button type="button" class="btn ghost wide" onClick={() => put('protocols', { ...p, endDate: null })}>Keep taking it</button> : <button type="button" class="btn ghost wide" onClick={() => setEnding(true)}>Stop taking it</button>}
        </div><button type="button" class="link bad" onClick={() => ask({ title: `Delete ${p.name}?`, body: `${mine.length} logged ${mine.length === 1 ? 'dose' : 'doses'} and ${vials.length} ${vials.length === 1 ? 'vial' : 'vials'} go with it. To keep the history, stop it instead.`, yes: 'Delete', danger: true, run: async () => { const w: Write[] = [{ c: 'protocols' as const, r: p }, ...mine.map((r) => ({ c: 'doses' as const, r })), ...vials.map((r) => ({ c: 'vials' as const, r }))]; if (!(await save(w.map((x) => ({ ...x, r: { ...x.r, deleted: true, ...(x.c === 'protocols' ? {} : { goneWith: p.id }) } }) as Write)))) return; go('peptides'); toast(`${p.name} deleted`, () => save(w)); } })}>Delete {p.name}</button>
      {dose && <DoseSheet {...dose} onClose={() => setDose(null)} />}
      {gaps && <GapsSheet of={[p]} from={addDays(t, -90)} onClose={() => setGaps(false)} />}
      {remind && <CalendarSheet onClose={() => setRemind(false)} />}
      {step && <StepSheet key={step === 'new' ? 'new' : step.id} p={p} step={step === 'new' ? undefined : step} onClose={() => setStep(null)} onStep={setStep} />}
      {vial && <VialSheet p={p} vial={vial === 'new' ? undefined : vial} onClose={() => setVial(null)} onMix={(v) => setMix(v)} />}
      {ending && <StopSheet p={p} onClose={() => setEnding(false)} />}
      {back && <RestartSheet p={p} onClose={() => setBack(false)} />}
      {mix && <MixSheet p={p} vial={mix} onClose={() => setMix(null)} />}
      {edit && <ProtocolEditor edit={p} onClose={() => setEdit(false)} />}
    </main>
  );
}

export function Peptides() {
  const d = data.value, t = day.value;
  const [add, setAdd] = useState(false);
  const [mix, setMix] = useState(false);
  const all = useMemo(() => inOrder(d.protocols, d.doses, t), [d.protocols, d.doses, t]), is = (s: Standing['state']) => all.filter((x) => x.state === s), live = is('running'), ahead = is('upcoming'), ended = is('stopped').map((x) => x.p);
  const when = (x: Standing) => (x.state === 'running' ? x.next && (relDay(x.next.day, t) === 'today' ? 'Next dose today' : `Next dose ${relDay(x.next.day, t)}`) : x.next ? `${x.again ? 'Resumes' : 'Starts'} ${relDay(x.next.day, t)}` : `Starts ${relDay(sortedSteps(x.p)[0].from, t)}`);
  const shelf = (xs: Standing[]) => <ul class="shelf">{xs.map((x) => {
    const p = x.p, s = x.state === 'upcoming' && x.next ? x.next.step : stepNear(p, t), v = shownVial(p, d.vials, d.doses), l = v ? left(v, d.doses) : 0, sup = supply(p, d.vials, d.doses, t);
    // what is on its way shows the end of the cycle it goes into
    const end = cycleEnd(p, x.state === 'upcoming' && x.next ? x.next.day : t), sealed = !!v && vialState(v) === 'sealed';
    const stock = !sup?.runsOut ? null : sup.daysLeft! <= 0 ? 'Out of stock' : !sup.doses ? (sup.wasted ? 'Stock expires before the next dose' : 'Not enough for the next dose') : `Stock runs out after ${fmtDay(sup.lastCovered ?? sup.runsOut, t)}`;
    return <li key={p.id}><button type="button" onClick={() => go(`protocol/${p.id}`)}>
      <Art v={v} p={p} l={l} w={42} />
      <span class="grow"><b>{p.name}</b><span>{showDose(s.amount, p.unit)}, {midSchedule(s.schedule)}</span><small>{when(x)}</small>{end && <small>{end.plan ? 'Plan' : 'Cycle'} ends {relDay(end.day, t)}</small>}{(stock || sealed) && <small>{stock ?? 'Not opened yet'}{stock && sealed ? ', not opened yet' : ''}</small>}</span><Icon n="next" size={18} /></button></li>;
  })}</ul>;
  return (
    <main>
      <div class="pagetitle"><h1>Peptides</h1><button type="button" class="btn small" onClick={() => setAdd(true)}><Icon n="plus" size={18} />Add</button></div>
      {!live.length && !ahead.length && <div class="empty"><p>Nothing in your plan yet. Add what you take, how much and how often.</p><p class="hint">Pick from {COMPOUNDS.length}, or type any name.</p></div>}
      {live.length > 0 && (ahead.length > 0 ? <section class="block"><h2>Running</h2>{shelf(live)}</section> : shelf(live))}
      {ahead.length > 0 && <section class="block"><h2>Upcoming</h2>{shelf(ahead)}</section>}
      <button type="button" class="line boxed" onClick={() => setMix(true)}><Icon n="vial" /><span class="grow"><b>Mix and draw</b><small>Work out units for any vial, without saving anything</small></span><Icon n="next" size={18} /></button>
      {ended.length > 0 && <section class="block"><h2>Stopped</h2><ul class="rows">{ended.map((p) => <li key={p.id}><button type="button" class="line" onClick={() => go(`protocol/${p.id}`)}><Cap c={p.color} /><span class="grow"><b>{p.name}</b><small>{p.endDate && p.endDate < t ? `Ended ${fmtDay(p.endDate, t)}` : 'No more doses planned'}</small></span><Icon n="next" size={18} /></button></li>)}</ul></section>}
      {add && <ProtocolEditor onClose={() => setAdd(false)} />}
      {mix && <MixSheet onClose={() => setMix(false)} />}
    </main>
  );
}
