import { useState } from 'preact/hooks';
import { addDays, daysBetween, fmtDay, fmtTime, now, relDay } from '../core/dates';
import { compound } from '../core/compounds';
import { barrel, checkDraw, checkJump, draw, sayDose } from '../core/mix';
import { answered, lastTaken, slots, stepOn, type Slot } from '../core/schedule';
import { restedSite, SITES, siteName, siteUse } from '../core/sites';
import type { Dose, DoseUnit, Protocol, Vial } from '../core/types';
import { convert, num, showDose } from '../core/units';
import { currentVial, goodUntil, left, vialsFor, vialState } from '../core/vials';
import { data, day, put, remove, settings, uid } from '../store';
import { ask, Field, Link, Num, Seg, Sheet, toast } from './bits';

/** Front view with the usual sites. Colour runs from just used to rested. */
export function SiteMap({ value, onPick, doses }: { value?: string; onPick?: (id: string) => void; doses: Dose[] }) {
  const use = siteUse(doses, day.value);
  const sug = restedSite(doses, day.value);
  return (
    <div class="sites">
      <svg viewBox="20 30 160 200" aria-hidden="true"><path class="torso" d="M78 38c-3 10-10 14-22 17-12 4-16 14-17 28l-4 52c0 6 8 8 10 1l9-44 3 0c2 20-1 36-3 52-2 26 2 52 6 78h32l8-62 8 62h32c4-26 8-52 6-78-2-16-5-32-3-52l3 0 9 44c2 7 10 5 10-1l-4-52c-1-14-5-24-17-28-12-3-19-7-22-17Z" /></svg>
      {SITES.map((s) => {
        const u = use.get(s.id);
        const heat = !u ? 'rest' : u.days < 7 ? 'hot' : u.days < 14 ? 'warm' : 'rest';
        const text = `${s.name}, ${u ? `last used ${u.days === 0 ? 'today' : `${u.days} days ago`}` : 'not used yet'}`;
        return onPick ? (
          <button type="button" key={s.id} class={`site ${heat}${value === s.id ? ' on' : ''}`} style={{ left: `${((s.x - 20) / 160) * 100}%`, top: `${((s.y - 30) / 200) * 100}%` }} aria-pressed={value === s.id} aria-label={text} onClick={() => onPick(s.id)}><span>{u ? `${u.days}d` : ''}</span></button>
        ) : <span key={s.id} class={`site ${heat}`} title={text} style={{ left: `${((s.x - 20) / 160) * 100}%`, top: `${((s.y - 30) / 200) * 100}%` }}><span>{u ? `${u.days}d` : ''}</span></span>;
      })}
      <p class="hint">{value ? siteName(value) : 'No site chosen'}{value === sug && onPick ? ', rested longest' : ''}. Numbers are days since last used.</p>
    </div>
  );
}

/** Syringe drawn to the barrel you picked, filled to the draw. */
export function Syringe({ units, barrelId }: { units: number; barrelId: Parameters<typeof barrel>[0] }) {
  const b = barrel(barrelId);
  const W = 300, x0 = 26, x1 = 286;
  const X = (u: number) => x0 + (Math.min(u, b.units) / b.units) * (x1 - x0);
  const major = b.units === 100 ? 10 : 5;
  const ticks = Array.from({ length: Math.floor(b.units / b.minor) + 1 }, (_, i) => i * b.minor);
  return (
    <svg class="syringe" viewBox={`0 0 ${W + 14} 66`} role="img" aria-label={`${num(units, 1)} units on a ${b.label} syringe`}>
      <path class="needle" d="M2 24h24" /><rect class="barrel" x={x0} y="10" width={x1 - x0} height="28" rx="3" />
      <rect class="fluid" x={x0} y="11" width={Math.max(0, X(units) - x0)} height="26" />
      <rect class="stop" x={X(units)} y="11" width="5" height="26" /><path class="rod" d={`M${X(units) + 5} 24H${W + 12}`} />
      {ticks.map((t) => <line key={t} class="tk" x1={X(t)} x2={X(t)} y1="38" y2={t % major === 0 ? 29 : 33} />)}
      {ticks.filter((t) => t % (major * (b.units === 100 ? 1 : 1)) === 0 && t > 0).map((t) => <text key={t} x={X(t)} y="50">{t}</text>)}
    </svg>
  );
}

const REASONS = ['Side effects', 'Unwell', 'Forgot', 'Travelling', 'Out of stock', 'Told to pause'];

export interface DoseTarget { protocol: Protocol; slot?: Slot; dose?: Dose }
export function DoseSheet({ protocol: p, slot, dose, onClose }: DoseTarget & { onClose: () => void }) {
  const d = data.value;
  const lateDays = slot ? daysBetween(slot.day, day.value) : 0;
  const [mode, setMode] = useState<'taken' | 'skipped'>(dose?.status ?? 'taken');
  const [at, setAt] = useState(dose?.at ?? now());
  const step = slot?.step ?? stepOn(p, at.slice(0, 10)) ?? p.steps[p.steps.length - 1];
  const [amount, setAmount] = useState<number | null>(dose?.amount ?? step?.amount ?? null);
  const others = d.doses.filter((x) => !x.deleted && x.id !== dose?.id);
  const inj = d.protocols.filter((x) => x.route === 'injection').map((x) => x.id);
  const siteDoses = others.filter((x) => inj.includes(x.protocolId));
  const [site, setSite] = useState<string | undefined>(dose ? dose.site : p.route === 'injection' ? restedSite(siteDoses, day.value) : undefined);
  const vials = vialsFor(p, d.vials).filter((v) => vialState(v) === 'open' || v.id === dose?.vialId);
  const [vialId, setVialId] = useState<string | undefined>(dose ? dose.vialId : currentVial(p, d.vials, d.doses)?.id);
  const [reason, setReason] = useState(dose?.reason ?? '');
  const [note, setNote] = useState(dose?.note ?? '');
  const [sure, setSure] = useState(false);
  const [tried, setTried] = useState(false);

  const vial = vials.find((v) => v.id === vialId);
  const unit: DoseUnit = dose?.unit ?? p.unit;
  const b = barrel(settings.value.barrel);
  const dr = vial?.waterMl && amount && p.route === 'injection' ? draw(vial.amount, vial.unit, vial.waterMl, amount, unit, b) : null;
  const last = lastTaken(p, others, at);
  const checks = mode === 'taken' && amount ? [checkJump(amount, unit, last, step?.amount ?? null), ...(dr ? checkDraw(dr, b) : [])].filter((x) => x !== null) : [];
  const have = vial ? left(vial, others) : null;
  const need = vial && amount ? convert(amount, unit, vial.unit) : null;
  if (have !== null && need !== null && need > have * 1.0001 && mode === 'taken') checks.push({ level: 'care', text: `The log says only ${showDose(have, vial!.unit)} is left in this vial.` });
  const until = vial && goodUntil(vial);
  if (until && until < at.slice(0, 10) && mode === 'taken') checks.push({ level: 'care', text: `This vial was good until ${fmtDay(until, day.value)}.` });
  const twin = others.find((x) => x.protocolId === p.id && x.status === 'taken' && x.at.slice(0, 10) === at.slice(0, 10) && (!slot || slots(p, slot.day, slot.day).length < 2));
  if (twin && mode === 'taken') checks.push({ level: 'stop', text: `You already logged ${showDose(twin.amount, twin.unit)} on this day, at ${fmtTime(twin.at)}.` });
  const stop = checks.some((c) => c.level === 'stop');
  const future = at > now();
  const c = compound(p.compoundId);

  async function submit() {
    setTried(true);
    if (mode === 'taken' && !(amount && amount > 0)) return;
    if (!at || future) return;
    if (stop && !sure) return;
    const done = answered(p, others, addDays(at.slice(0, 10), -7), addDays(at.slice(0, 10), 7));
    const own = slots(p, at.slice(0, 10), at.slice(0, 10)).find((s) => !done.has(s.key));
    const rec: Dose = {
      id: dose?.id ?? uid(), updatedAt: 0, protocolId: p.id, at, slot: dose?.slot ?? slot?.key ?? own?.key, status: mode, amount: amount ?? step?.amount ?? 0, unit,
      ...(mode === 'taken' ? { site, vialId } : { reason: reason || undefined }), ...(note.trim() ? { note: note.trim() } : {}),
    };
    if (await put('doses', rec)) {
      toast(mode === 'taken' ? `${p.name} logged` : `${p.name} skipped`, async () => { if (dose) await put('doses', dose); else await remove('doses', rec.id); });
      onClose();
    }
  }
  return (
    <Sheet title={dose ? `Edit ${p.name}` : p.name} onClose={onClose} foot={<>
      {dose && <button type="button" class="btn ghost" onClick={async () => { const undo = await remove('doses', dose.id); onClose(); toast('Dose deleted', undo); }}>Delete</button>}
      <button type="button" class="btn" onClick={submit} disabled={stop && !sure}>{dose ? 'Save changes' : mode === 'taken' ? 'Log dose' : 'Log as skipped'}</button></>}>
      <Seg label="What happened" value={mode} onChange={setMode} options={[{ v: 'taken', l: 'Taken' }, { v: 'skipped', l: 'Skipped' }]} />
      {lateDays > 0 && !dose && <div class="note"><p>This was planned for {relDay(slot!.day, day.value)}.</p>{c?.late && <p>{c.late.text} <Link href={c.late.url}>{c.late.label}</Link></p>}{!c?.late && <p>There is no label to go by for this one. If you are unsure, ask before taking it late.</p>}</div>}
      {mode === 'taken' ? (<>
        <Field label="Dose" error={tried && !(amount && amount > 0) ? 'Enter the dose you took.' : null}>{(id, h) => <Num id={id} describedBy={h} value={amount} onChange={(v) => { setAmount(v); setSure(false); }} unit={unit} big />}</Field>
        {dr && amount && <div class="drawbox"><p class="drawn"><b>{num(dr.units, 1)}</b> units</p><Syringe units={dr.units} barrelId={b.id} /><p class="hint">{sayDose(amount, unit, dr, b)}</p></div>}
        {checks.map((x) => <p key={x.text} class={`check ${x.level}`}>{x.text}</p>)}
        {stop && <label class="tick"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.currentTarget.checked)} /><span>I have checked the vial and the syringe, and this is right</span></label>}
        {p.route === 'injection' && <fieldset><legend>Where</legend><SiteMap value={site} onPick={(s) => setSite(s === site ? undefined : s)} doses={siteDoses} /></fieldset>}
        {vials.length > 0 && <Field label="From">{(id) => <select id={id} value={vialId ?? ''} onChange={(e) => setVialId(e.currentTarget.value || undefined)}>{vials.map((v) => <option key={v.id} value={v.id}>{vialLabel(v)}</option>)}<option value="">Not from a tracked vial</option></select>}</Field>}
      </>) : (
        <fieldset><legend>Why, if you want to note it</legend><div class="chips">{REASONS.map((r) => <button type="button" key={r} class={`chip${reason === r ? ' on' : ''}`} aria-pressed={reason === r} onClick={() => setReason(reason === r ? '' : r)}>{r}</button>)}</div></fieldset>
      )}
      <Field label="When" error={future ? 'That is in the future.' : null}>{(id, h) => <input id={id} aria-describedby={h} type="datetime-local" value={at} max={now()} onInput={(e) => setAt(e.currentTarget.value.slice(0, 16))} />}</Field>
      <Field label="Note">{(id) => <textarea id={id} rows={2} value={note} onInput={(e) => setNote(e.currentTarget.value)} />}</Field>
    </Sheet>
  );
}
export const vialLabel = (v: Vial) => `${showDose(v.amount, v.unit)} vial, ${v.mixedOn ? `mixed ${fmtDay(v.mixedOn, day.value)}` : 'sealed'}, ${num(left(v, data.value.doses), 2)} ${v.unit} left`;
export const confirmDelete = (title: string, body: string, run: () => unknown) => ask({ title, body, yes: 'Delete', danger: true, run });
