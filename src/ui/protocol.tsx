import { useMemo, useState } from 'preact/hooks';
import { addDays, dayNum, daysBetween, fmtDay, fmtTime, fromNum, relDay } from '../core/dates';
import { APPROVAL_WORD, CHECKED, compound, PILL, COMPOUNDS, findCompounds, GLOBAL_DRO, SPORT_WORD, USADA, type Compound } from '../core/compounds';
import { CURVE_MIN_HALF_LIFE, levelAt } from '../core/levels';
import { barrel, barrelKind, BARRELS, checkDraw, checkSize, draw, sayDose, waterFor, type Check } from '../core/mix';
import { adherence, answered, dueOn, isRunning, lastTaken, midSchedule, nextSlot, saySchedule, sayTimes, slots, sortedSteps, stepNear, stepOn } from '../core/schedule';
import { siteName } from '../core/sites';
import type { BarrelId, Day, Dose, DoseUnit, Protocol, Route, Schedule, Step, Vial } from '../core/types';
import { convert, num, showDose } from '../core/units';
import { costPerDose, currentVial, goodUntil, left, supply, used, vialsFor, vialState } from '../core/vials';
import { data, day, put, remove, save, settings, uid, type Write } from '../store';
import { ask, Cap, Field, Icon, Link, Num, Seg, Sheet, Switch, toast } from './bits';
import { LineChart } from './charts';
import { DoseSheet, SiteMap, Syringe, type DoseTarget } from './dose';
import { arg, go } from './route';

const ROUTES: { v: Route; l: string }[] = [{ v: 'injection', l: 'Injection' }, { v: 'nasal', l: 'Nasal' }, { v: 'oral', l: 'Oral' }, { v: 'topical', l: 'Topical' }];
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

/** Add a peptide: what, how much, how often. */
export function ProtocolEditor({ onClose, edit }: { onClose: () => void; edit?: Protocol }) {
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<{ c: Compound | null; name: string } | null>(edit ? { c: compound(edit.compoundId), name: edit.name } : null);
  const [name, setName] = useState(edit?.name ?? '');
  const [route, setRoute] = useState<Route>(edit?.route ?? 'injection');
  const [unit, setUnit] = useState<DoseUnit>(edit?.unit ?? 'mg');
  const [amount, setAmount] = useState<number | null>(null);
  const [from, setFrom] = useState<Day>(day.value);
  const [sch, setSch] = useState<Schedule>(blank());
  const [fill, setFill] = useState(true);
  const [notes, setNotes] = useState(edit?.notes ?? '');
  const [tried, setTried] = useState(false);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [newId] = useState(uid);
  const live = data.value.protocols.filter((p) => !p.deleted);
  if (!picked) {
    const hits = findCompounds(q);
    const choose = (c: Compound | null, n: string) => { setPicked({ c, name: n }); setName(n); setRoute(c?.route ?? 'injection'); setUnit(c?.unit ?? 'mg'); const weekly = !c || ['semaglutide', 'tirzepatide', 'retatrutide', 'cagrilintide', 'cjc-1295-dac'].includes(c.id); setSch({ ...blank(), n: weekly && c ? 7 : 1 }); };
    return (
      <Sheet title="Add a peptide" onClose={onClose}>
        <input class="search" type="search" placeholder="Name or brand" aria-label="Search peptides" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
        <ul class="rows pick">{hits.map((c) => <li key={c.id}><button type="button" class="line" onClick={() => choose(c, c.name)}><span class="grow"><b>{c.name}</b><small>{c.what}</small></span><Icon n="next" size={18} /></button></li>)}</ul>
        <button type="button" class="btn ghost wide" onClick={() => choose(null, q.trim())}>{q.trim() && !hits.length ? `Use “${q.trim()}”` : 'Something else, or a blend'}</button>
      </Sheet>
    );
  }
  const schErr = validSchedule(sch);
  const color = edit?.color ?? [0, 1, 2, 3, 4, 5, 6].find((i) => !live.some((p) => p.color === i && isRunning(p, day.value))) ?? live.length % 7;
  const make = (): Protocol => ({ ...edit, id: edit?.id ?? newId, updatedAt: 0, name: name.trim(), compoundId: picked.c?.id ?? null, route, unit, steps: edit?.steps ?? [{ id: uid(), from, amount: amount ?? 0, schedule: sch }], endDate: edit?.endDate ?? null, color, ...(notes.trim() ? { notes: notes.trim() } : {}) });
  const past = !edit && from < day.value && !schErr && sch.every !== 'asNeeded' ? slots(make(), from, addDays(day.value, -1)) : [];
  const size = edit ? null : checkSize(amount, unit, picked.c);
  const blocked = size?.level === 'stop' && !sure;
  const badAmt = !edit && !(amount && amount > 0);
  const used = edit && data.value.doses.some((x) => !x.deleted && x.protocolId === edit.id);
  async function submit() {
    setTried(true);
    if (busy || blocked || !name.trim() || badAmt || (!edit && schErr)) return;
    setBusy(true);
    const p = make();
    const old: Dose[] = fill ? past.map((s) => ({ id: uid(), updatedAt: 0, protocolId: p.id, slot: s.key, at: `${s.day}T${s.time}`, status: 'taken', amount: s.step.amount, unit, note: 'Filled in at setup' })) : [];
    if (await save([{ c: 'protocols', r: p }, ...old.map((r) => ({ c: 'doses' as const, r }))])) { onClose(); toast(edit ? 'Saved' : `${p.name} added${old.length ? `, with ${old.length} past doses` : ''}`); if (!edit) go(`protocol/${p.id}`); } else setBusy(false);
  }
  return (
    <Sheet title={edit ? 'Edit details' : picked.c?.name ?? 'Add a peptide'} onClose={onClose} foot={<button type="button" class="btn" disabled={busy || blocked} onClick={submit}>{edit ? 'Save changes' : 'Add to my plan'}</button>}>
      {picked.c && !edit && <Facts c={picked.c} brief />}
      <Field label="Name" error={tried && !name.trim() ? 'Give it a name.' : null}>{(id, h) => <input id={id} aria-describedby={h} value={name} onInput={(e) => setName(e.currentTarget.value)} />}</Field>
      <Seg label="How you take it" value={route} onChange={setRoute} options={ROUTES} />
      {!edit && <>
        <div class="two"><Field label="Dose each time" error={tried && badAmt ? 'Enter the dose.' : null}>{(id, h) => <Num id={id} describedBy={h} value={amount} onChange={(v) => { setAmount(v); setSure(false); }} big />}</Field>
          <Seg label="Unit" value={unit} onChange={(v) => { setUnit(v); setSure(false); }} options={UNITS} /></div>
        {size && <SizeCheck c={size} sure={sure} set={setSure} />}
        <p class="hint">The dose you and your prescriber settled on. glpathlete does not suggest one.</p>
        {!picked.c && <p class="hint">For a blend, use the amount of the compound you dose by. You can list the rest on the vial.</p>}
        <ScheduleFields s={sch} set={setSch} />
        {tried && schErr && <p class="check stop">{schErr}</p>}
        <Field label="Starting" hint={from < day.value ? undefined : 'If you already take it, set the day you began.'}>{(id, h) => <input id={id} aria-describedby={h} type="date" value={from} onChange={(e) => e.currentTarget.value && setFrom(e.currentTarget.value)} />}</Field>
        {past.length > 0 && <Switch label={`Log the ${past.length} ${past.length === 1 ? 'dose' : 'doses'} since then as taken`} hint="At this amount. If your dose changed on the way, add the changes afterwards and correct any that differ." on={fill} onChange={setFill} />}
      </>}
      {edit && <Field label="Unit" hint={used ? 'Fixed once doses are logged, so old entries keep their meaning.' : undefined}>{(id, h) => <select id={id} aria-describedby={h} disabled={!!used} value={unit} onChange={(e) => setUnit(e.currentTarget.value as DoseUnit)}>{UNITS.map((u) => <option key={u.v}>{u.v}</option>)}</select>}</Field>}
      <Field label="Notes">{(id) => <textarea id={id} rows={2} value={notes} onInput={(e) => setNotes(e.currentTarget.value)} />}</Field>
    </Sheet>
  );
}

const SizeCheck = ({ c, sure, set }: { c: Check; sure: boolean; set: (v: boolean) => void }) => (<><p class={`check ${c.level}`}>{c.text}</p>{c.level === 'stop' && <label class="tick"><input type="checkbox" checked={sure} onChange={(e) => set(e.currentTarget.checked)} /><span>I have checked, and this is right</span></label>}</>);

function StepSheet({ p, step, onClose }: { p: Protocol; step?: Step; onClose: () => void }) {
  const cur = stepNear(p, day.value);
  const nx = nextSlot(p, addDays(day.value, 1), new Set());
  const [amount, setAmount] = useState<number | null>(step?.amount ?? null);
  const [from, setFrom] = useState<Day>(step?.from ?? nx?.day ?? day.value);
  const [sch, setSch] = useState<Schedule>(structuredClone(step?.schedule ?? cur.schedule));
  const [tried, setTried] = useState(false);
  const err = validSchedule(sch);
  const clash = p.steps.some((s) => s.id !== step?.id && s.from === from);
  const prev = sortedSteps(p).filter((s) => s.id !== step?.id && s.from < from).at(-1);
  const c = compound(p.compoundId);
  const [sure, setSure] = useState(false);
  const x = amount && prev ? amount / prev.amount : 1;
  const size: Check | null = checkSize(amount, p.unit, c) ?? (x >= 5 ? { level: 'stop', text: `${showDose(amount!, p.unit)} is ${num(x, 1)} times the dose before it. Check mg against mcg, and the decimal point.` } : null);
  const blocked = size?.level === 'stop' && !sure;
  const up = !!prev && !!amount && amount > prev.amount;
  async function submit() {
    setTried(true);
    if (!(amount && amount > 0) || err || clash || blocked) return;
    const s: Step = { id: step?.id ?? uid(), from, amount, schedule: sch };
    const before = p;
    if (await put('protocols', { ...p, steps: [...p.steps.filter((x) => x.id !== s.id), s].sort((a, b) => a.from.localeCompare(b.from)) } as Protocol)) { onClose(); toast(from > day.value ? `${showDose(amount, p.unit)} planned from ${fmtDay(from)}` : 'Plan updated', () => put('protocols', before)); }
  }
  return (
    <Sheet title={step ? 'Edit this step' : 'Change dose or schedule'} onClose={onClose} foot={<>{step && p.steps.length > 1 && <button type="button" class="btn ghost" onClick={async () => { const before = p; await put('protocols', { ...p, steps: p.steps.filter((s) => s.id !== step.id) } as Protocol); onClose(); toast('Step removed', () => put('protocols', before)); }}>Remove</button>}<button type="button" class="btn" disabled={blocked} onClick={submit}>{step ? 'Save changes' : 'Add to plan'}</button></>}>
      <p class="hint">{step ? 'This changes the plan for these dates. Doses already logged stay as they are.' : 'Everything before this date stays as it was.'}</p>
      <Field label="New dose" error={tried && !(amount && amount > 0) ? 'Enter the dose.' : null} hint={prev ? `${showDose(prev.amount, p.unit)} before this.` : undefined}>{(id, h) => <Num id={id} describedBy={h} value={amount} onChange={(v) => { setAmount(v); setSure(false); }} unit={p.unit} big />}</Field>
      {size && <SizeCheck c={size} sure={sure} set={setSure} />}
      {up && c?.warns?.includes(PILL) && <p class="note">From the label: {PILL.replace(/^B/, 'b')}</p>}
      <Field label="From" error={clash ? 'Another step starts that day. Edit that one.' : null}>{(id, h) => <input id={id} aria-describedby={h} type="date" value={from} onChange={(e) => e.currentTarget.value && setFrom(e.currentTarget.value)} />}</Field>
      <ScheduleFields s={sch} set={setSch} />
      {tried && err && <p class="check stop">{err}</p>}
    </Sheet>
  );
}

/** Mixing and drawing. With a vial it saves; on its own it is a calculator. */
export function MixSheet({ p, vial, onClose }: { p?: Protocol; vial?: Vial; onClose: () => void }) {
  const st = p ? stepNear(p, day.value) : undefined;
  const lastV = p ? vialsFor(p, data.value.vials).filter((v) => v.id !== vial?.id && v.waterMl).sort((a, b) => (b.mixedOn ?? '').localeCompare(a.mixedOn ?? ''))[0] : undefined;
  const [amt, setAmt] = useState<number | null>(vial?.amount ?? null);
  const [vu, setVu] = useState<DoseUnit>(vial?.unit ?? (p?.unit === 'IU' ? 'IU' : 'mg'));
  const [water, setWater] = useState<number | null>(vial?.waterMl ?? lastV?.waterMl ?? null);
  const [dose, setDose] = useState<number | null>(st?.amount ?? null);
  const [du, setDu] = useState<DoseUnit>(p?.unit ?? 'mg');
  const [bid, setBid] = useState<BarrelId>(settings.value.barrel);
  const [want, setWant] = useState<number | null>(null);
  const [on, setOn] = useState<Day>(vial?.mixedOn ?? day.value);
  const [keep, setKeep] = useState<number | null>(vial?.useWithinDays ?? 28);
  const b = barrel(bid);
  const d = amt && water && dose ? draw(amt, vu, water, dose, du, b) : null;
  const checks = d ? checkDraw(d, b) : [];
  const mixed = amt && dose ? convert(dose, du, vu) === null : false;
  const back = amt && dose && want ? waterFor(amt, vu, dose, du, want, b) : null;
  const stop = checks.some((c) => c.level === 'stop');
  const [sure, setSure] = useState(false);
  async function submit() {
    if (!p || !vial || !water || !amt) return;
    if (await save([{ c: 'vials', r: { ...vial, amount: amt, unit: vu, waterMl: water, mixedOn: on, useWithinDays: keep || null } as Vial }], { barrel: bid })) { onClose(); toast(vial.mixedOn ? 'Vial corrected' : 'Vial mixed', () => put('vials', vial)); }
  }
  return (
    <Sheet title={vial ? (vial.mixedOn ? `${p!.name} vial: water and date` : `Mix your ${p!.name} vial`) : 'Mix and draw'} onClose={onClose} foot={vial ? <button type="button" class="btn" disabled={!water || !amt || (stop && !sure)} onClick={submit}>{vial.mixedOn ? 'Save changes' : 'Save mixed vial'}</button> : undefined}>
      <div class="two"><Field label="In the vial">{(id) => <Num id={id} value={amt} onChange={setAmt} big />}</Field><Seg label="Vial unit" value={vu} onChange={setVu} options={UNITS} /></div>
      <Field label="Water added">{(id) => <Num id={id} value={water} onChange={setWater} unit="mL" big />}</Field>
      <div class="two"><Field label="One dose">{(id) => <Num id={id} value={dose} onChange={setDose} big />}</Field><Seg label="Dose unit" value={du} onChange={setDu} options={UNITS} /></div>
      <Field label="Your syringe" hint={bid === 'u40-100' ? 'A U-40 syringe reads 2.5 times fewer units than a U-100 for the same volume. Check what is printed on it.' : 'Printed on the barrel. Nearly all insulin syringes sold in the US are U-100.'}>{(id, h) => <select id={id} aria-describedby={h} value={bid} onChange={(e) => setBid(e.currentTarget.value as BarrelId)}>{BARRELS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>}</Field>
      {mixed && <p class="check stop">mg and IU cannot be converted here: how much an IU weighs depends on the product. Use the same unit for both.</p>}
      {d && <div class="drawbox" aria-live="polite"><p class="drawn">Draw to <b>{num(d.units, 1)}</b> units<small> on a {barrelKind(b)} syringe</small></p><Syringe units={d.units} barrelId={bid} /><p class="hint">{sayDose(dose!, du, d, b)}</p><p class="hint">{num(Math.floor(d.dosesInVial + 1e-9), 0)} doses in the vial. Each unit on the syringe holds {showDose(convert(d.perUnit, vu, du) ?? d.perUnit, du)}.</p></div>}
      {!d && !mixed && <p class="empty">Fill in the vial, the water and one dose to see how far to draw.</p>}
      {checks.map((c) => <p key={c.text} class={`check ${c.level}`}>{c.text}</p>)}
      {vial && stop && <label class="tick"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.currentTarget.checked)} /><span>I have checked, and this is right</span></label>}
      <details><summary>Work backwards from a mark on the syringe</summary><Field label="I want one dose to be">{(id) => <Num id={id} value={want} onChange={setWant} unit="units" />}</Field>
        {back !== null && back > 0 && <p>Add <b>{num(back, 2)} mL</b> of water.{back > 3 ? ' Many vials only hold 3 mL, so check it fits.' : ''} <button type="button" class="link" onClick={() => setWater(Number(back.toFixed(2)))}>Use this</button></p>}</details>
      {vial && <div class="two"><Field label="Mixed on">{(id) => <input id={id} type="date" max={day.value} value={on} onChange={(e) => e.currentTarget.value && setOn(e.currentTarget.value)} />}</Field><Field label="Use within" hint="28 days is the usual rule for opened multi-dose vials.">{(id, h) => <Num id={id} describedBy={h} int value={keep} onChange={setKeep} unit="days" />}</Field></div>}
    </Sheet>
  );
}

function VialSheet({ p, vial, onClose, onMix }: { p: Protocol; vial?: Vial; onClose: () => void; onMix: (v: Vial) => void }) {
  const last = vialsFor(p, data.value.vials)[0];
  const [f, setF] = useState<Vial>(vial ?? { id: uid(), updatedAt: 0, protocolId: p.id, amount: last?.amount ?? 0, unit: last?.unit ?? (p.unit === 'IU' ? 'IU' : 'mg'), waterMl: null, mixedOn: null, useWithinDays: last?.useWithinDays ?? 28, lost: 0, addedOn: day.value, blend: last?.blend });
  const [count, setCount] = useState<number | null>(1);
  const [liquid, setLiquid] = useState(false);
  const [ml, setMl] = useState<number | null>(null);
  const set = (x: Partial<Vial>) => setF({ ...f, ...x });
  // can be under zero when more was logged out of it than it held, and the correction has to start from there
  const raw = vial ? vial.amount - used(vial, data.value.doses) : null;
  const now = vial ? left(vial, data.value.doses) : null;
  const [busy, setBusy] = useState(false);
  const [real, setReal] = useState<number | null>(now);
  const st = stepNear(p, day.value);
  const need = convert(st.amount, p.unit, f.unit);
  const tiny = need !== null && f.amount > 0 && need > f.amount;
  async function submit(then?: 'mix') {
    if (!(f.amount > 0)) return;
    if (vial) {
      const lost = real !== null && now !== null && Math.abs(real - now) > 1e-6 ? f.lost + (raw! - real) : f.lost;
      if (await put('vials', { ...f, lost })) { onClose(); toast('Vial saved', () => put('vials', vial)); }
      return;
    }
    if (busy) return;
    setBusy(true);
    const n = Math.min(50, Math.max(1, count ?? 1));
    const base: Vial = liquid ? { ...f, waterMl: ml, mixedOn: null } : f;
    const all = Array.from({ length: n }, (_, i) => ({ ...base, id: i ? uid() : base.id }));
    if (liquid && ml) all[0] = { ...all[0], mixedOn: day.value };
    if (await save(all.map((r) => ({ c: 'vials' as const, r })))) { onClose(); if (then) onMix(all[0]); else toast(n > 1 ? `${n} vials added` : 'Vial added'); }
  }
  return (
    <Sheet title={vial ? 'Edit vial' : `Add ${p.name} vials`} onClose={onClose} foot={vial ? <><button type="button" class="btn ghost" onClick={async () => { const u = await remove('vials', vial.id); onClose(); toast('Vial deleted', u); }}>Delete</button><button type="button" class="btn" onClick={() => submit()}>Save changes</button></> : <><button type="button" class="btn ghost" disabled={!(f.amount > 0)} onClick={() => submit()}>{liquid ? 'Add' : 'Add sealed'}</button>{!liquid && <button type="button" class="btn" disabled={!(f.amount > 0)} onClick={() => submit('mix')}>Add and mix one</button>}</>}>
      <div class="two"><Field label="In each vial">{(id) => <Num id={id} value={f.amount || null} onChange={(v) => set({ amount: v ?? 0 })} big />}</Field><Seg label="Unit" value={f.unit} onChange={(v) => set({ unit: v })} options={UNITS} /></div>
      {tiny && <p class="check stop">One dose of {showDose(st.amount, p.unit)} is more than this whole vial. Check mg against mcg.</p>}
      {need === null && <p class="check stop">Your doses are in {p.unit}, and this vial is in {f.unit}. They cannot be compared, so the vial would not count down.</p>}
      {!vial && <Field label="How many">{(id) => <Num id={id} int value={count} onChange={setCount} />}</Field>}
      {!vial && <Switch label="Already liquid" hint="A pen or a ready-mixed vial, so there is no water to add." on={liquid} onChange={setLiquid} />}
      {!vial && liquid && <Field label="Volume in each">{(id) => <Num id={id} value={ml} onChange={setMl} unit="mL" />}</Field>}
      {vial && vialState(vial) === 'open' && <Field label="Left in the vial" hint="Correct this if some was spilled or wasted.">{(id, h) => <Num id={id} describedBy={h} value={real} onChange={setReal} unit={f.unit} />}</Field>}
      {vial && vialState(vial) === 'open' && <button type="button" class="btn ghost wide" onClick={() => { onClose(); onMix(vial); }}>Correct the water or the date</button>}
      <details open={!!(f.batch || f.cost || f.expiresOn || f.blend?.length)}><summary>Batch, expiry, cost, blend</summary>
        <div class="two"><Field label="Batch or lot">{(id) => <input id={id} value={f.batch ?? ''} onInput={(e) => set({ batch: e.currentTarget.value || undefined })} />}</Field><Field label="Cost each">{(id) => <Num id={id} value={f.cost} onChange={(v) => set({ cost: v ?? undefined })} />}</Field></div>
        <Field label="Printed expiry">{(id) => <input id={id} type="date" value={f.expiresOn ?? ''} onChange={(e) => set({ expiresOn: e.currentTarget.value || null })} />}</Field>
        {f.expiresOn && <button type="button" class="link" onClick={() => set({ expiresOn: null })}>Clear expiry</button>}
        <fieldset><legend>Also in the vial</legend>{(f.blend ?? []).map((x, i) => <div class="blend" key={i}><input aria-label={`Blend part ${i + 1}`} placeholder="Name" value={x.name} onInput={(e) => set({ blend: f.blend!.map((y, k) => (k === i ? { ...y, name: e.currentTarget.value } : y)) })} /><Num label={`Blend part ${i + 1} amount`} unit="mg" value={x.amount || null} onChange={(v) => set({ blend: f.blend!.map((y, k) => (k === i ? { ...y, amount: v ?? 0 } : y)) })} /><button type="button" class="icon" aria-label={`Remove part ${i + 1}`} onClick={() => set({ blend: f.blend!.filter((_, k) => k !== i) })}><Icon n="x" size={16} /></button></div>)}<button type="button" class="link" onClick={() => set({ blend: [...(f.blend ?? []), { name: '', amount: 0, unit: 'mg' }] })}>Add a part</button></fieldset>
      </details>
    </Sheet>
  );
}

export function Facts({ c, brief }: { c: Compound; brief?: boolean }) {
  const t = settings.value.tested;
  return (
    <div class="facts">
      {!brief && <p>{c.what}</p>}
      <dl><div><dt>{APPROVAL_WORD[c.approval]}</dt><dd>{c.approvalNote}</dd></div>
        {(t || !brief) && <div class={t && (c.sport === 'prohibited' || c.sport === 'unapproved') ? 'warn' : ''}><dt>{SPORT_WORD[c.sport]}</dt><dd>{c.sportNote} <Link href={USADA}>USADA, 2027 list</Link>, <Link href={GLOBAL_DRO}>Global DRO</Link></dd></div>}
        {!brief && <div><dt>{c.halfLife ? `Half-life ${c.halfLife >= 48 ? `about ${num(c.halfLife / 24, 1)} days` : c.halfLife >= 1 ? `about ${num(c.halfLife, 1)} hours` : `about ${num(c.halfLife * 60, 0)} minutes`}` : 'Half-life not established'}</dt><dd>{c.halfLifeNote} {c.source && <Link href={c.source.url}>{c.source.label}</Link>}</dd></div>}
        {c.warns && <div><dt>{brief ? 'The label warns' : 'Also on the label'}</dt>{c.warns.map((w) => <dd key={w}>{w}</dd>)}<dd>{c.source && <Link href={c.source.url}>{c.source.label}</Link>}</dd></div>}
        {!brief && c.late && <div><dt>If a weekly shot is late</dt><dd>{c.late.text} <Link href={c.late.url}>{c.late.label}</Link></dd></div>}</dl>
      {!brief && <p class="hint">Approval and sport status checked {fmtDay(CHECKED, '1999')}. Both change.</p>}
    </div>
  );
}

export function VialRow({ v, p, onEdit, onMix }: { v: Vial; p: Protocol; onEdit: () => void; onMix: () => void }) {
  const st = vialState(v), l = left(v, data.value.doses), until = goodUntil(v), t = day.value;
  const step = stepNear(p, t), each = convert(step.amount, p.unit, v.unit), per = costPerDose(v, step.amount, p);
  const old = st !== 'finished' && until && until < t;
  return (
    <li class={`vial ${st}`}>
      <svg viewBox="0 0 28 44" width="28" height="44" aria-hidden="true"><rect x="8" y="1" width="12" height="6" rx="1.5" fill={`var(--cap${p.color % 7})`} /><path class="glass" d="M9 8h10v4l4 4v24a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V16l4-4Z" />{st === 'open' && <rect class="liq" x="6" y={16 + 26 * (1 - l / v.amount)} width="16" height={26 * (l / v.amount)} rx="1.5" />}{st === 'sealed' && <rect class="powder" x="6" y="37" width="16" height="5" rx="1.5" />}</svg>
      <button type="button" class="grow plain" onClick={onEdit}><b>{showDose(v.amount, v.unit)}{v.blend?.length ? ' blend' : ''}</b>
        <small class={old ? 'err' : ''}>{st === 'open' ? `${showDose(l, v.unit)} left${each ? `, ${num(Math.floor(l / each + 1e-6), 0)} doses` : ''}` : st === 'sealed' ? 'Sealed' : `Finished ${fmtDay(v.finishedOn!, t)}`}{until && st !== 'finished' ? `. ${old ? 'Was good until' : 'Good until'} ${fmtDay(until, t)}` : ''}{per && st !== 'finished' ? `. ${num(per, 2)} per dose` : ''}</small></button>
      {st === 'sealed' && <button type="button" class="btn small ghost" onClick={onMix}>Mix</button>}
      {st === 'open' && <button type="button" class="btn small ghost" onClick={async () => { await put('vials', { ...v, finishedOn: t } as Vial); toast('Vial finished', () => put('vials', v)); }}>Finish</button>}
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
  const [more, setMore] = useState(12);
  const c = compound(p?.compoundId ?? null);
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
      <header class="pagehead"><button type="button" class="icon" aria-label="Back" onClick={() => go('peptides')}><Icon n="back" /></button><div class="grow"><h1><Cap c={p.color} />{p.name}</h1><p>{cur ? `${showDose(cur.amount, p.unit)}, ${midSchedule(cur.schedule)}` : live ? `Starts ${fmtDay(steps[0].from, t)}` : `Ended ${fmtDay(p.endDate!, t)}`}</p></div><button type="button" class="link" onClick={() => setEdit(true)}>Edit</button></header>
      <div class="stack row"><button type="button" class="btn" onClick={() => setDose({ protocol: p, slot: dueOn([p], d.doses, t).find((x) => !x.dose)?.slot })}>Log a dose</button>{live && <button type="button" class="btn ghost" onClick={() => setStep('new')}>Change dose</button>}</div>
      {nx && <p class="hint">Next dose {relDay(nx.day, t)}, {fmtTime(nx.time)}.{lt ? ` Last taken ${relDay(lt.at.slice(0, 10), t)}.` : ''}</p>}
      <div class="cols">
        <section class="block"><div class="bh"><h2>Vials</h2><button type="button" class="link" onClick={() => setVial('new')}>Add</button></div>
          {vials.length ? <ul class="rows">{vials.filter((v) => vialState(v) !== 'finished').map((v) => <VialRow key={v.id} v={v} p={p} onEdit={() => setVial(v)} onMix={() => setMix(v)} />)}</ul> : <div class="empty"><p>Add a vial and each dose you log comes out of it. You will see how much to draw and when it runs out.</p></div>}
          {sup && <p class="hint">{sup.runsOut ? (sup.doses ? `Enough for ${sup.doses} more ${sup.doses === 1 ? 'dose' : 'doses'}. The first one it cannot cover is ${fmtDay(sup.runsOut, t)}.${sup.wasted ? ' Some of what you have passes its date before then.' : ''}` : 'Not enough for the next dose.') : cur?.schedule.every === 'asNeeded' ? '' : 'Enough for more than a year.'}</p>}
          {vials.some((v) => vialState(v) === 'finished') && <details><summary>Finished vials</summary><ul class="rows">{vials.filter((v) => vialState(v) === 'finished').map((v) => <VialRow key={v.id} v={v} p={p} onEdit={() => setVial(v)} onMix={() => {}} />)}</ul></details>}
        </section>
        <section class="block"><div class="bh"><h2>Doses over time</h2></div>
          <ol class="steps">{steps.map((s, i) => <li key={s.id} class={s.from > t ? 'plan' : s.id === cur?.id ? 'now' : ''}><button type="button" class="line" onClick={() => setStep(s)}><span class="grow"><b>{showDose(s.amount, p.unit)}</b><small>{saySchedule(s.schedule)}{s.schedule.every !== 'asNeeded' ? `, ${sayTimes(s.schedule)}` : ''}</small></span><small>{s.from > t ? 'Planned ' : ''}{fmtDay(s.from, t)}{steps[i + 1] ? `, ${Math.round(daysBetween(s.from, steps[i + 1].from) / 7)} wk` : ''}</small></button></li>)}</ol>
          {a.planned > 0 && <p class="hint">Last 90 days: {a.taken} of {a.planned} planned doses taken{a.skipped ? `, ${a.skipped} skipped on purpose` : ''}{a.missed ? `, ${a.missed} not logged` : ''}.</p>}
        </section>
        {(curve || c) && <section class="block"><div class="bh"><h2>Estimated level</h2></div>
          {curve ? <><LineChart area zero label={`Estimated ${p.name} level`} pts={curve} height={160} fmt={(v) => `${num(v, 0)}%`} from={curve[0].day.slice(0, 10)} to={curve.at(-1)!.day.slice(0, 10)} marks={[{ day: t }]} /><p class="hint">Share of the highest point shown, from {c!.source ? <Link href={c!.source.url}>published half-life figures</Link> : 'published figures'} and your logged doses. The upright line is today, and planned doses are drawn after it. It is an average person, not a blood test.</p></> : <p class="hint">{c!.halfLife && c!.halfLife >= CURVE_MIN_HALF_LIFE ? 'Log a dose to see the estimate.' : c!.halfLifeNote}</p>}
        </section>}
        {p.route === 'injection' && mine.some((x) => x.site) && <section class="block"><div class="bh"><h2>Sites</h2></div><SiteMap doses={d.doses.filter((x) => d.protocols.some((q) => q.id === x.protocolId && q.route === 'injection'))} /></section>}
        {c && <section class="block"><div class="bh"><h2>About {c.name}</h2></div><Facts c={c} /></section>}
        <section class="block"><div class="bh"><h2>Dose log</h2></div>
          {!mine.length && <p class="empty">No doses logged yet.</p>}
          <ul class="rows">{mine.slice(0, more).map((x) => <li key={x.id}><button type="button" class="line" onClick={() => setDose({ protocol: p, dose: x })}><span class="when"><b>{fmtDay(x.at)}</b><small>{fmtTime(x.at)}</small></span><span class="grow"><b>{x.status === 'taken' ? showDose(x.amount, x.unit) : 'Skipped'}</b><small>{[x.site && siteName(x.site), x.reason, x.note].filter(Boolean).join('. ')}</small></span></button></li>)}</ul>
          {mine.length > more && <button type="button" class="btn ghost wide" onClick={() => setMore(more + 40)}>Show older</button>}
        </section>
      </div>
      <div class="stack">{live ? <button type="button" class="btn ghost wide" onClick={() => ask({ title: `Stop ${p.name}?`, body: 'It leaves your plan from tomorrow. Everything logged stays, and you can restart it later.', yes: 'Stop it', run: async () => { await put('protocols', { ...p, endDate: t } as Protocol); toast(`${p.name} stopped`, () => put('protocols', p)); } })}>Stop taking it</button> : <button type="button" class="btn ghost wide" onClick={() => { const s = stepNear(p, t); ask({ title: `Restart ${p.name} at ${showDose(s.amount, p.unit)}?`, body: `${lt ? `Last taken ${relDay(lt.at.slice(0, 10), t)}. ` : ''}That is the dose you stopped on. After a break some labels restart lower, so ask whoever prescribes for you first. You can change the dose afterwards.`, yes: 'Restart today', run: async () => { await put('protocols', { ...p, endDate: null, pauses: [...(p.pauses ?? []), { from: addDays(p.endDate!, 1), to: addDays(t, -1) }], steps: [...steps.filter((x) => x.from <= p.endDate!), { ...s, id: uid(), from: t }] }); toast(`${p.name} restarted`, () => put('protocols', p)); } }); }}>Restart from today</button>}
        <button type="button" class="btn ghost wide" onClick={() => ask({ title: `Delete ${p.name}?`, body: `${mine.length} logged ${mine.length === 1 ? 'dose' : 'doses'} and ${vials.length} ${vials.length === 1 ? 'vial' : 'vials'} go with it. To keep the history, stop it instead.`, yes: 'Delete', danger: true, run: async () => { const w: Write[] = [{ c: 'protocols' as const, r: p }, ...mine.map((r) => ({ c: 'doses' as const, r })), ...vials.map((r) => ({ c: 'vials' as const, r }))]; await save(w.map((x) => ({ ...x, r: { ...x.r, deleted: true } }) as Write)); go('peptides'); toast(`${p.name} deleted`, () => save(w)); } })}>Delete</button></div>
      {dose && <DoseSheet {...dose} onClose={() => setDose(null)} />}
      {step && <StepSheet p={p} step={step === 'new' ? undefined : step} onClose={() => setStep(null)} />}
      {vial && <VialSheet p={p} vial={vial === 'new' ? undefined : vial} onClose={() => setVial(null)} onMix={(v) => setMix(v)} />}
      {mix && <MixSheet p={p} vial={mix} onClose={() => setMix(null)} />}
      {edit && <ProtocolEditor edit={p} onClose={() => setEdit(false)} />}
    </main>
  );
}

export function Peptides() {
  const d = data.value, t = day.value;
  const [add, setAdd] = useState(false);
  const [mix, setMix] = useState(false);
  const all = d.protocols.filter((p) => !p.deleted), live = all.filter((p) => isRunning(p, t)), ended = all.filter((p) => !isRunning(p, t));
  return (
    <main>
      <div class="pagetitle"><h1>Peptides</h1><button type="button" class="btn small" onClick={() => setAdd(true)}><Icon n="plus" size={18} />Add</button></div>
      {!live.length && <div class="empty"><p>Nothing in your plan yet. Add what you take, how much and how often.</p><p class="hint">{COMPOUNDS.length} compounds are described here, and you can add any other by name.</p></div>}
      <ul class="shelf">{live.map((p) => {
        const s = stepNear(p, t), v = currentVial(p, d.vials, d.doses), l = v ? left(v, d.doses) : 0, sup = supply(p, d.vials, d.doses, t);
        const n = nextSlot(p, t, new Set(answered(p, d.doses, t, addDays(t, 60)).keys()));
        return <li key={p.id}><button type="button" onClick={() => go(`protocol/${p.id}`)}>
          <svg viewBox="0 0 28 44" width="42" height="66" aria-hidden="true"><rect x="8" y="1" width="12" height="6" rx="1.5" fill={`var(--cap${p.color % 7})`} /><path class="glass" d="M9 8h10v4l4 4v24a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V16l4-4Z" />{v && <rect class="liq" x="6" y={16 + 26 * (1 - l / v.amount)} width="16" height={26 * (l / v.amount)} rx="1.5" />}</svg>
          <span class="grow"><b>{p.name}</b><span>{showDose(s.amount, p.unit)}, {midSchedule(s.schedule)}</span><small>{[n ? `Next ${relDay(n.day, t)}` : null, sup?.runsOut ? (sup.daysLeft! <= 0 ? 'out of stock' : `stock to ${fmtDay(sup.lastCovered ?? sup.runsOut, t)}`) : null].filter(Boolean).join(', ')}</small></span><Icon n="next" size={18} /></button></li>;
      })}</ul>
      <button type="button" class="line boxed" onClick={() => setMix(true)}><Icon n="vial" /><span class="grow"><b>Mix and draw</b><small>Work out units for any vial, without saving anything</small></span><Icon n="next" size={18} /></button>
      {ended.length > 0 && <section class="block"><h2>Stopped</h2><ul class="rows">{ended.map((p) => <li key={p.id}><button type="button" class="line" onClick={() => go(`protocol/${p.id}`)}><Cap c={p.color} /><span class="grow"><b>{p.name}</b><small>Ended {fmtDay(p.endDate!, t)}</small></span><Icon n="next" size={18} /></button></li>)}</ul></section>}
      {add && <ProtocolEditor onClose={() => setAdd(false)} />}
      {mix && <MixSheet onClose={() => setMix(false)} />}
    </main>
  );
}
