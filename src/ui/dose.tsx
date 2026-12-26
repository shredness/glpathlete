import { useState } from 'preact/hooks';
import { relDay, addDays, daysBetween, fmtDay, fmtTime, fmtWeekday, hereAt, hoursBetween, now, offsetAt } from '../core/dates';
import { compound } from '../core/compounds';
import { barrel, barrelKind, checkDraw, checkGap, checkJump, checkRestart, checkSize, lateness, sayDose, type Check } from '../core/mix';
import { alongside, holder, needsMix, plan, portion, vialName } from '../core/portion';
import { adherence, sortedSteps, gapHours, isWeekly, kin, lastTaken, matchSlot, nextSlot, slots, stepNear, forgotten, unanswered, type Due, type Slot } from '../core/schedule';
import { reactions, restedSite, SITES, siteName, siteUse } from '../core/sites';
import type { Dose, DoseUnit, Protocol, Vial } from '../core/types';
import { convert, num, showDose } from '../core/units';
import { goodUntil, left, penFits, pickVial, vialsFor, vialState } from '../core/vials';
import { data, day, edit, put, remove, save, settings, uid } from '../store';
import { Cap, Field, Link, Num, Seg, Sheet, Switch, toast } from './bits';
import { MixSheet, openIt, VialSheet } from './protocol';

/** Front view with the usual sites. Colour runs from just used to rested. */
export function SiteMap({ value, onPick, doses }: { value?: string; onPick?: (id: string) => void; doses: Dose[] }) {
  const use = siteUse(doses, day.value);
  const sug = restedSite(doses, day.value);
  return (
    <div class="sites">
      <div class="sitemap"><svg viewBox="20 30 160 200" aria-hidden="true"><path class="torso" d="M78 38c-3 10-10 14-22 17-12 4-16 14-17 28l-4 52c0 6 8 8 10 1l9-44 3 0c2 20-1 36-3 52-2 26 2 52 6 78h32l8-62 8 62h32c4-26 8-52 6-78-2-16-5-32-3-52l3 0 9 44c2 7 10 5 10-1l-4-52c-1-14-5-24-17-28-12-3-19-7-22-17Z" /><text class="tick" x="24" y="44">Left</text><text class="tick" x="176" y="44" text-anchor="end">Right</text></svg>
      {SITES.map((s) => {
        const u = use.get(s.id);
        const heat = !u ? 'rest' : u.days < 7 ? 'hot' : u.days < 14 ? 'warm' : 'rest';
        const text = `${s.name}, ${u ? `last used ${u.days === 0 ? 'today' : `${u.days} ${u.days === 1 ? 'day' : 'days'} ago`}` : 'not used yet'}`;
        return onPick ? (
          <button type="button" key={s.id} class={`site ${heat}${value === s.id ? ' on' : s.id === sug && !value ? ' sug' : ''}`} style={{ left: `${((s.x - 20) / 160) * 100}%`, top: `${((s.y - 30) / 200) * 100}%` }} aria-pressed={value === s.id} aria-label={`${text}${s.id === sug ? ', suggested' : ''}`} onClick={() => onPick(s.id)}><span aria-hidden="true">{u ? `${u.days}d` : ''}</span></button>
        ) : <span key={s.id} class={`site ${heat}`} style={{ left: `${((s.x - 20) / 160) * 100}%`, top: `${((s.y - 30) / 200) * 100}%` }}><span aria-hidden="true">{u ? `${u.days}d` : ''}</span><span class="sr">{text}</span></span>;
      })}</div>
      {onPick && !value ? <p class="hint">{use.size ? 'Rested longest' : 'Somewhere to start'}: {siteName(sug).toLowerCase()}. <button type="button" class="link" onClick={() => onPick(sug)}>Use this</button></p> : value ? <p class="hint"><b>{siteName(value)}</b>{value === sug && use.size > 0 ? ', rested longest' : ''}. {onPick && <button type="button" class="link" onClick={() => onPick(value)}>Leave the site out</button>}</p> : null}
      <p class="hint">Left and right are your own. {use.size ? 'Numbers are days since last used.' : ''}</p>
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
      {ticks.filter((t) => t % (major) === 0 && t > 0).map((t) => <text key={t} x={X(t)} y="50">{t}</text>)}
    </svg>
  );
}

/** The one thing about a reaction that cannot wait, in the words of the medication guides. */
export const Allergy = () => <p class="check stop" role="alert">Swelling of the face, lips, tongue or throat, or trouble breathing or swallowing, is not a spot reaction. Get emergency help right away. <Link href="https://pi.lilly.com/us/zepbound-us-mg.pdf">Medication guide</Link></p>;
/** The vial a dose would come from, unless it is past its date and a sealed one is waiting: then that one is offered. */
const inDate = (p: Protocol, amount: number | null) => { const d = data.value, v = pickVial(p, d.vials, d.doses, amount, day.value).vial; return v && (goodUntil(v) ?? day.value) < day.value && vialsFor(p, d.vials).some((x) => vialState(x) === 'sealed' && penFits(x, amount, p.unit)) ? undefined : v?.id; };
const REASONS = ['Side effects', 'Unwell', 'Forgot', 'Travelling', 'Out of stock', 'Told to pause'];

export interface DoseTarget { protocol: Protocol; slot?: Slot; dose?: Dose }
export function DoseSheet({ protocol: p, slot, dose, onClose }: DoseTarget & { onClose: () => void }) {
  const d = data.value;
  const lateDays = slot ? daysBetween(slot.day, day.value) : 0;
  const [at, setAt] = useState(dose?.at ?? now());
  const c = compound(p.compoundId, p.route);
  const label = p.route === 'oral' || (p.route === 'injection' && isWeekly((slot?.step ?? stepNear(p, day.value)).schedule)) ? c : null;
  const next = slot ? nextSlot(p, addDays(slot.day, 1), new Set()) : null;
  const late = slot && !dose && lateDays > 0 ? lateness(`${slot.day}T${slot.time}`, next && `${next.day}T${next.time}`, at, label) : null;
  const [mode, setMode] = useState<'taken' | 'skipped'>(dose?.status ?? (late?.past ? 'skipped' : 'taken'));
  const step = slot?.step ?? stepNear(p, at.slice(0, 10));
  const [amount, setAmount] = useState<number | null>(dose?.amount ?? step?.amount ?? null);
  const others = d.doses.filter((x) => !x.deleted && x.id !== dose?.id);
  const inj = d.protocols.filter((x) => x.route === 'injection').map((x) => x.id);
  const siteDoses = others.filter((x) => inj.includes(x.protocolId));
  const rested = restedSite(siteDoses, day.value), rotates = p.route === 'injection' && siteDoses.some((x) => x.site);
  // whoever notes the spot each time gets the one rested longest filled in, to change or clear
  const [site, setSite] = useState<string | undefined>(dose ? dose.site : rotates ? rested : undefined);
  const vials = vialsFor(p, d.vials).filter((v) => vialState(v) === 'open' || v.id === dose?.vialId || v.id === dose?.split?.vialId);
  const [vialId, setVialId] = useState<string | undefined>(dose?.status === 'taken' ? dose.vialId : inDate(p, step?.amount ?? null));
  const [mixing, setMixing] = useState<Vial | null>(null);
  const [adding, setAdding] = useState(false);
  const [reason, setReason] = useState(dose?.reason ?? '');
  const [note, setNote] = useState(dose?.note ?? '');
  const [reacted, setReacted] = useState(!!dose?.reacted);
  const before = site ? reactions(siteDoses, 'site').find((x) => x.id === site) : undefined;
  const [sure, setSureN] = useState(false);
  const [sureTime, setSureTime] = useState(false);
  const setSure = (v: boolean) => { setSureN(v); if (!v) setSureTime(false); };
  /** the vial was picked by hand, so a new amount does not change it */
  const [chosen, setChosen] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [newId] = useState(uid);
  const [openedAt] = useState(at);
  const [splitOn, setSplitOn] = useState(dose ? !!dose.split : true);

  const vial = vials.find((v) => v.id === vialId);
  const unit: DoseUnit = dose?.unit ?? p.unit;
  const b = barrel(settings.value.barrel);
  const have = vial ? left(vial, others) : null;
  const need = vial && amount ? convert(amount, unit, vial.unit) : null;
  // what was drawn is history: a dose opened again keeps its two vials until the amount or the vial is changed
  const asLogged = !!dose && mode === 'taken' && dose.status === 'taken' && amount === dose.amount && vialId === dose.vialId;
  const kept = dose?.split && amount === dose.amount && vialId === dose.vialId ? dose.split : undefined;
  const short = !asLogged && !(kept && splitOn) && have !== null && need !== null && need > have * 1.0001;
  const spare = short ? vials.filter((v) => v.id !== vialId && v.pen !== 'single' && vialState(v) === 'open' && left(v, others) >= (convert(need! - have!, vial!.unit, v.unit) ?? Infinity) * 0.9999) : [];
  const second = kept ? vials.find((v) => v.id === kept.vialId) : spare.find((v) => (goodUntil(v) ?? at) >= at.slice(0, 10)) ?? spare[0];
  const bare = mode === 'taken' && !asLogged && !vial && !vials.some((v) => left(v, others) > 0 && penFits(v, amount, unit) && (goodUntil(v) ?? at) >= at.slice(0, 10));
  const sealed = (short && !second) || bare ? vialsFor(p, d.vials).find((v) => vialState(v) === 'sealed' && penFits(v, amount, unit)) : undefined;
  const rest = kept ? kept.amount : second && short ? convert(need! - have!, vial!.unit, unit) : null;
  const split = splitOn && second && rest ? { vialId: second.id, amount: rest } : undefined;
  const word = holder(p.route, vial);
  const drawOf = (v: Vial | undefined, a: number | null) => (v && a && p.route === 'injection' && !v.pen ? portion(v, a, unit, p.route, b)?.draw ?? null : null);
  const count = vial && amount && (p.route !== 'injection' || vial.pen) ? portion(vial, amount, unit, p.route, b) : null;
  const dr = drawOf(vial, amount && split ? amount - split.amount : amount);
  const dr2 = split ? drawOf(second, split.amount) : null;
  // a dose opened again keeps the zone it was logged in
  const off = dose?.off !== undefined && at === dose.at ? dose.off : offsetAt(at), here = hereAt(at, off);
  const same = kin(p, d.protocols), oneOf = lastTaken(p, others, here, same);
  // a morning entry and an evening entry of one daily drug are two planned doses, not one taken twice
  const often = (x: Protocol) => { const s = stepNear(x, at.slice(0, 10)).schedule; return s.every !== 'asNeeded' && gapHours(s) <= 48; };
  const planned = (x: Dose) => x.protocolId !== p.id && !!x.slot && often(p) && often(d.protocols.find((y) => y.id === x.protocolId)!);
  const last = oneOf && planned(oneOf) ? lastTaken(p, others, here) : oneOf;
  const checks: Check[] = mode === 'taken' && amount ? [checkSize(amount, unit, c, p.route) ?? checkJump(amount, unit, last, step?.amount ?? null), checkGap(p, at, others, step.schedule, c, same, off), checkRestart(at, last, c, off), ...(dr ? checkDraw(dr, b) : []), ...(dr2 ? checkDraw(dr2, b) : []), ...(count?.note ? [{ level: vial!.pen ? 'stop' as const : 'care' as const, text: count.note }] : [])].filter((x) => x !== null) : [];
  // two or more in a row without an entry: the time to say it is before the next one, not after
  if (mode === 'taken' && !dose && last && step.schedule.every !== 'asNeeded' && gapHours(step.schedule) >= 120) {
    const run = adherence(p, others, sortedSteps(p)[0].from, slot?.day ?? at.slice(0, 10)).missedRun;
    if (run >= 2) checks.push({ level: 'care', text: `The ${run} planned doses before this one have no entry. If you missed them, ${label?.late?.restarts ? `the label mentions starting again lower after two or more missed in a row. Ask your prescriber first. (${label.late.label})` : 'ask your prescriber before going back to the same dose: some labels start lower again after a gap.'} If you took them, add them to the log.` });
  }
  // a phone whose clock ran ahead leaves a dose in the future, which hides the next one from every other check
  const ahead = mode === 'taken' && !dose ? others.filter((x) => same.has(x.protocolId) && x.status === 'taken' && x.at > now() && x.at.slice(0, 10) >= at.slice(0, 10)).sort((x, y) => x.at.localeCompare(y.at))[0] : undefined;
  if (ahead) checks.push({ level: 'care', about: 'time', text: `A dose is logged for ${fmtWeekday(ahead.at.slice(0, 10))} ${fmtDay(ahead.at)}, ${fmtTime(ahead.at)}, which has not come yet. If the clock was wrong that day, open that dose and correct it: it may be this one.` });
  // drawing the whole dose by one vial's strength when part of it comes from elsewhere is a wrong dose
  if (short && !split && mode === 'taken') checks.push({ level: 'stop', text: `The log says only ${showDose(have!, vial!.unit)} is left in this ${word}, so it cannot give the whole dose. Another ${word} can be a different strength.` });
  for (const v of [vial, split && second]) {
    const until = v && goodUntil(v);
    if (until && until < at.slice(0, 10) && mode === 'taken') checks.push({ level: 'care', text: `${v === vial ? 'This' : 'The other'} ${holder(p.route, v)} was good until ${fmtDay(until, day.value)}.` });
  }
  // yesterday's bedtime dose taken past midnight is not today's
  const other = (x: Dose) => x.protocolId === p.id && !!x.slot && !!slot && x.slot !== slot.key && Math.abs(hoursBetween(x.at, at)) >= gapHours(step.schedule) * 0.4;
  const twin = others.find((x) => same.has(x.protocolId) && x.status === 'taken' && x.at.slice(0, 10) === at.slice(0, 10) && !planned(x) && !other(x) && step.schedule.every !== 'asNeeded' && slots(p, (slot?.day ?? at).slice(0, 10), (slot?.day ?? at).slice(0, 10)).length < 2);
  if (twin && mode === 'taken') checks.push({ level: 'stop', about: 'time', text: `You already logged ${showDose(twin.amount, twin.unit)}${twin.protocolId === p.id ? '' : ` under ${d.protocols.find((x) => x.id === twin.protocolId)?.name}`} on this day, at ${fmtTime(twin.at)}.` });
  if (bare && vials.length + (sealed ? 1 : 0) > 0) checks.push({ level: 'care', text: sealed ? `${vials.some((v) => left(v, others) > 0) ? `The open one is past its date.` : 'Nothing is open.'} ${needsMix(p.route, sealed) ? 'Mix' : 'Open'} the next one below, or this dose will not come off your stock.` : 'Nothing you have open fits this dose, so it will not come off your stock.' });
  // a dose already in the log, opened to add a note, was answered when it was logged
  const settled = asLogged && at === dose!.at;
  // the same awkward mark, drawn from the same vial as last time, has been said
  const again2 = !dose && last?.vialId === vialId && last?.amount === amount;
  const stops = settled ? [] : checks.filter((x) => x.level === 'stop'), byTime = stops.some((x) => x.about === 'time'), byNumber = stops.some((x) => x.about !== 'time');
  const stop = (byTime && !sureTime) || (byNumber && !sure);
  const future = at !== dose?.at && at > now();

  async function submit() {
    setTried(true);
    if (busy) return;
    if (mode === 'taken' && !(amount && amount > 0)) { document.querySelector<HTMLInputElement>('dialog[open] .num.big input')?.focus(); return; }
    if (!at || future) return;
    if (stop) return;
    // a dose moved to another day answers whatever was planned around that day, not the one it was opened from
    const moved = at.slice(0, 10) !== openedAt.slice(0, 10);
    const given = dose?.slot ?? slot?.key;
    setBusy(true);
    const rec: Dose = {
      id: dose?.id ?? newId, updatedAt: 0, protocolId: p.id, at, slot: given && !moved ? given : matchSlot(p, others, at), status: mode, amount: amount ?? step?.amount ?? 0, unit, off,
      ...(mode === 'taken' ? { site, vialId, ...(reacted && p.route === 'injection' ? { reacted } : {}), ...(split ? { split } : {}) } : { reason: reason || undefined }), ...(note.trim() ? { note: note.trim() } : {}),
    };
    const ok = dose ? await edit('doses', dose, rec) : await put('doses', rec);
    if (ok === null) { toast('This dose was deleted in another window, so nothing was saved'); onClose(); return; }
    if (ok) {
      toast(!dose ? (mode === 'taken' ? `${p.name} logged` : `${p.name} skipped`) : mode === 'taken' && (dose.status !== 'taken' || dose.amount !== rec.amount) ? `${fmtDay(at)} dose is now ${showDose(rec.amount, unit)}` : `${fmtDay(at)} dose changed`, async () => { if (dose) await put('doses', dose); else await remove('doses', rec.id); });
      onClose();
    } else setBusy(false);
  }
  const again = () => { setVialId(inDate(p, amount)); setSplitOn(true); setSure(false); };
  if (mixing) return <MixSheet p={p} vial={mixing} onClose={() => { setMixing(null); again(); }} />;
  if (adding) return <VialSheet p={p} onMix={setMixing} onClose={() => { setAdding(false); again(); }} />;
  const extra = [...(vial && amount ? alongside(vial, amount - (split?.amount ?? 0), unit) : []), ...(split && second ? alongside(second, split.amount, unit) : [])].reduce<ReturnType<typeof alongside>>((all, x) => { const y = all.find((z) => z.name === x.name && z.unit === x.unit); if (y) y.amount += x.amount; else all.push({ ...x }); return all; }, []);
  return (
    <Sheet key="dose" title={dose ? `Edit ${p.name}` : p.name} onClose={onClose} foot={<>
      {dose && <button type="button" class="btn ghost" onClick={async () => { const undo = await remove('doses', dose.id); if (!undo) return; onClose(); toast('Dose deleted', undo); }}>Delete</button>}
      <button type="button" class="btn" onClick={submit} disabled={busy || stop}>{dose ? 'Save changes' : mode === 'taken' ? 'Log dose' : 'Log as skipped'}</button></>}>
      <Seg label="What happened" value={mode} onChange={setMode} options={[{ v: 'taken', l: 'Taken' }, { v: 'skipped', l: 'Skipped' }]} />
      {late && slot && <div class="note"><p><b>{late.past ? `This is ${sayLate(late.hours)} late, past the label's limit, so the label says to skip it.` : `Planned for ${fmtWeekday(slot.day)} ${fmtDay(slot.day)}, ${fmtTime(slot.time)}.`}</b>{late.closes && !late.past && ` By the label, it can still be taken until ${fmtWeekday(late.closes.slice(0, 10))} ${fmtDay(late.closes)}, ${fmtTime(late.closes)}.`}{next && ` Next one: ${fmtWeekday(next.day)} ${fmtDay(next.day)}, as usual.`}</p>{label?.late && <p>The label: “{label.late.text}” <Link href={label.late.url}>{label.late.label}</Link></p>}{!label?.late && <p>There is no label text here to go by for this one. If you are unsure, ask before taking it late.</p>}</div>}
      {mode === 'taken' ? (<>
        <div class="dosebox"><div>
        <Field label="Dose" error={tried && !(amount && amount > 0) ? 'Enter the dose you took.' : null}>{(id, h) => <Num id={id} describedBy={h} value={amount} onChange={(v) => { setAmount(v); setSure(false); if (v && !dose && !chosen) setVialId(inDate(p, v)); }} unit={unit} big />}</Field>
        <Checks list={stops.length ? stops : settled ? [] : checks.filter((x) => !(again2 && x.level === 'care' && /^[\d.]+ units is (halfway )?between/.test(x.text)))} />
        {byNumber && <label class="tick"><input type="checkbox" checked={sure} onChange={(e) => setSureN(e.currentTarget.checked)} /><span>I have checked the {word}{p.route === 'injection' && !vial?.pen ? ' and the syringe' : ''}, and this is right</span></label>}
        {byTime && <label class="tick"><input type="checkbox" checked={sureTime} onChange={(e) => setSureTime(e.currentTarget.checked)} /><span>I know this is sooner than it should be</span></label>}
        </div>
        {dr && amount && !stop && <div class="drawbox"><p class="drawn"><b>{num(dr.units, 1)}</b> units<small> on a {barrelKind(b)} syringe</small></p><Syringe units={dr.units} barrelId={b.id} /><p class="hint">{sayDose(split ? amount - split.amount : amount, unit, dr, b)}</p>
          {dr2 && split && <><p class="drawn">Then <b>{num(dr2.units, 1)}</b> units<small> from the other vial</small></p><Syringe units={dr2.units} barrelId={b.id} /><p class="hint">{sayDose(split.amount, unit, dr2, b)}. That makes {showDose(amount, unit)} in all.</p></>}</div>}</div>
        {second && rest && <Switch label={`Take ${showDose(rest, unit)} of it from another vial`} hint={`This one has ${showDose(have!, vial!.unit)} left. The other: ${vialLabel(second)}.`} on={splitOn} onChange={(v) => { setSplitOn(v); setSure(false); }} />}
        {count && !stop && <div class="drawbox"><p class="drawn">{count.say ? <b>{count.say}</b> : <><b>{num(count.count, 2)}</b> {count.word}</>}</p><p class="hint">{showDose(amount!, unit)}{vial!.pen ? '' : vial!.each ? `, at ${showDose(vial!.each, vial!.unit)} each` : `, at ${num(vial!.sprayMl!, 3)} mL a spray`}</p></div>}
        {extra.length > 0 && <p class="hint">Along with it: {extra.map((x) => `${showDose(Number(x.amount.toPrecision(3)), x.unit)} ${x.name}`).join(', ')}.</p>}
        {sealed && <button type="button" class="btn ghost wide" onClick={async () => { if (needsMix(p.route, sealed)) setMixing(sealed); else { await openIt(p, sealed); again(); } }}>{needsMix(p.route, sealed) ? 'Mix' : 'Open'} the next {holder(p.route, sealed)}</button>}
        {short && !second && !sealed && !dose && <button type="button" class="btn ghost wide" onClick={() => setAdding(true)}>Add another {word}</button>}
        {p.route === 'injection' && <fieldset><legend>Where</legend><SiteMap value={site} onPick={(s) => setSite(s === site ? undefined : s)} doses={siteDoses} />{before && <p class="hint">This spot reacted after {before.hit} of {before.of} shots.</p>}</fieldset>}
        {dose && p.route === 'injection' && <><Switch label="The spot reacted" hint="Red, itchy, sore or a lump. Counted by spot and by vial on the peptide's page." on={reacted} onChange={setReacted} />{reacted && <Allergy />}</>}
        {vials.length > 0 && <Field label="From">{(id) => <select id={id} value={vialId ?? ''} onChange={(e) => { setVialId(e.currentTarget.value || undefined); setChosen(true); setSplitOn(true); setSure(false); }}>{vials.map((v) => <option key={v.id} value={v.id}>{vialLabel(v)}</option>)}<option value="">Not from one listed here</option></select>}</Field>}
      </>) : (
        <fieldset><legend>Why, if you want to note it</legend><div class="chips">{REASONS.map((r) => <button type="button" key={r} class={`chip${reason === r ? ' on' : ''}`} aria-pressed={reason === r} onClick={() => setReason(reason === r ? '' : r)}>{r}</button>)}</div></fieldset>
      )}
      <Field label="When" error={!at ? 'Enter when it was.' : future ? 'That is in the future.' : null}>{(id, h) => <input id={id} aria-describedby={h} type="datetime-local" value={at} max={now()} onInput={(e) => { setAt(e.currentTarget.value.slice(0, 16)); setSure(false); }} />}</Field>
      <Field label="Note">{(id) => <textarea id={id} rows={2} value={note} onInput={(e) => setNote(e.currentTarget.value)} />}</Field>
    </Sheet>
  );
}
export const vialLabel = (v: Vial) => `${vialName(v, day.value, data.value.protocols.find((p) => p.id === v.protocolId)?.route)}, ${v.pen === 'single' ? num(left(v, data.value.doses) / v.each!, 1) : `${num(left(v, data.value.doses), 2)} ${v.unit}`} left`;
const sayLate = (h: number) => { const d = Math.floor(h / 24), r = Math.floor(h % 24); return [d && `${d} ${d === 1 ? 'day' : 'days'}`, r && `${r} ${r === 1 ? 'hour' : 'hours'}`].filter(Boolean).join(' '); };

/** Warnings, in a region that is always there, so a screen reader says a new one aloud. */
export const Checks = ({ list }: { list: Check[] }) => (<>
  <div role="alert">{list.filter((x) => x.level === 'stop').map((x) => <p key={x.text} class="check stop">{x.text}</p>)}</div>
  <div role="status">{list.filter((x) => x.level === 'care').map((x) => <p key={x.text} class="check care">{x.text}</p>)}</div>
</>);

/** Several planned doses at once, each exactly as planned. Anything that needs a second look has to be opened on its own. */
export function LogAll({ due, onClose }: { due: Due[]; onClose: () => void }) {
  const d = data.value, t = day.value, b = barrel(settings.value.barrel);
  const [busy, setBusy] = useState(false);
  const [sites, setSites] = useState(() => due.some(({ protocol: p }) => p.route === 'injection' && !!d.doses.filter((x) => !x.deleted && x.protocolId === p.id && x.status === 'taken').sort((x, y) => y.at.localeCompare(x.at))[0]?.site));
  const used: Dose[] = d.doses.filter((x) => !x.deleted && d.protocols.some((p) => p.id === x.protocolId && p.route === 'injection'));
  // each row is worked out as if the ones above it were already logged, so two doses never count on the same last drop
  const sofar = d.doses.filter((y) => !y.deleted);
  const rows = due.map((x) => {
    const p = x.protocol, amount = x.slot.step.amount, pl = plan(p, d.vials, sofar, amount, t, b), planned = `${x.slot.day}T${x.slot.time}`;
    const later = planned > now(), at = later ? now() : planned, same = kin(p, d.protocols), tonight = later && x.slot.day > t;
    const two = compound(p.compoundId, p.route)?.incretin && due.some((y) => y.protocol.id !== p.id && !same.has(y.protocol.id) && compound(y.protocol.compoundId)?.incretin);
    const stop = two ? 'The labels say not to use two of these together. If you switched, stop the old one first.' : tonight ? null : [checkGap(p, at, sofar, x.slot.step.schedule, compound(p.compoundId, p.route), same), checkJump(amount, p.unit, lastTaken(p, sofar, at, isWeekly(x.slot.step.schedule) ? same : undefined), amount)].find((y) => y?.level === 'stop')?.text ?? (pl.warn || pl.sealed ? pl.text : null);
    if (!tonight && !stop) sofar.push({ id: x.slot.key + p.id, updatedAt: 0, protocolId: p.id, at, slot: x.slot.key, status: 'taken', amount, unit: p.unit, vialId: pl.pick.vial?.id, ...(pl.pick.second ? { split: { vialId: pl.pick.second.id, amount: amount - pl.pick.first } } : {}) });
    let site: string | undefined;
    if (p.route === 'injection' && !stop && !tonight) { site = restedSite(used, t); used.push({ id: x.slot.key, updatedAt: 0, protocolId: p.id, at: now(), status: 'taken', amount, unit: p.unit, site }); }
    return { x, p, amount, pl, at, stop, site, later, off: !!stop || tonight };
  });
  // last night's is asked about, never assumed
  const [off, setOff] = useState<string[]>(rows.filter((r) => r.off || r.later || r.x.slot.day < t).map((r) => r.p.id + r.x.slot.key));
  const on = rows.filter((r) => !off.includes(r.p.id + r.x.slot.key) && !r.off);
  async function submit() {
    if (busy || !on.length) return;
    setBusy(true);
    const w = on.map(({ x, p, amount, pl, at, site }) => ({ c: 'doses' as const, r: { id: uid(), updatedAt: 0, protocolId: p.id, at, slot: x.slot.key, status: 'taken' as const, amount, unit: p.unit, off: offsetAt(at), ...(pl.pick.vial ? { vialId: pl.pick.vial.id } : {}), ...(pl.pick.second ? { split: { vialId: pl.pick.second.id, amount: amount - pl.pick.first } } : {}), ...(site && sites ? { site } : {}) } as Dose }));
    if (await save(w)) { onClose(); toast(`${w.length} ${w.length === 1 ? 'dose' : 'doses'} logged`, () => save(w.map((y) => ({ ...y, r: { ...y.r, deleted: true } })))); } else setBusy(false);
  }
  return (
    <Sheet title="Log as planned" onClose={onClose} foot={<button type="button" class="btn" disabled={busy || !on.length} onClick={submit}>{on.length ? `Log ${on.length} as taken` : 'Tick what you took'}</button>}>
      <p class="hint">Each at its planned amount and time. Open a dose on its own to change anything.</p>
      <ul class="rows">{rows.map((r) => { const k = r.p.id + r.x.slot.key; return <li key={k}><label class={`tick line${r.off ? ' off' : ''}`}><input type="checkbox" disabled={r.off} checked={!off.includes(k) && !r.off} onChange={() => setOff(off.includes(k) ? off.filter((y) => y !== k) : [...off, k])} /><Cap c={r.p.color} size={14} /><span class="grow"><b>{r.p.name}, {showDose(r.amount, r.p.unit)}</b><small>{r.later && !r.stop ? `Planned for ${fmtTime(r.x.slot.time)}. Tick it if you are taking it now.` : r.stop ? `${r.stop.replace(/\.$/, '')}. Open this one on its own.` : [`${r.x.slot.day < t ? `${relDay(r.x.slot.day, t).replace(/^./, (c) => c.toUpperCase())}, ` : ''}${fmtTime(r.x.slot.time)}`, r.pl.text, r.site && sites && siteName(r.site)].filter(Boolean).join('. ')}</small></span></label></li>; })}</ul>
      {rows.some((r) => r.site) && <Switch label="Record the sites shown" hint="The ones rested longest. Leave this off if you used others." on={sites} onChange={setSites} />}
    </Sheet>
  );
}

/** Planned doses nobody answered, to be settled in one go: taken as planned, or skipped. */
export function GapsSheet({ of, from, asked, onClose }: { of: Protocol[]; from: string; /** opened from the count on Today: the same doses */ asked?: boolean; onClose: () => void }) {
  const d = data.value, t = day.value;
  const [list] = useState(() => (asked ? forgotten(of, d.doses, from, t, now().slice(11)) : of.flatMap((p) => unanswered(p, d.doses, from, t, now().slice(11)).map((s) => ({ p, s })))).sort((a, b) => b.s.key.localeCompare(a.s.key)));
  const [on, setOn] = useState<string[]>([]);
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const key = (x: (typeof list)[number]) => x.p.id + x.s.key;
  async function submit(status: 'taken' | 'skipped') {
    if (busy || !on.length) return;
    setBusy(true);
    const sofar = d.doses.filter((x) => !x.deleted), w: Dose[] = [];
    for (const x of [...list].reverse()) if (on.includes(key(x))) {
      const { p, s } = x, at = `${s.day}T${s.time}`;
      // out of a vial only if one was open that day with enough in it
      const from2 = status === 'taken' ? pickVial(p, d.vials.filter((v) => v.mixedOn && v.mixedOn <= s.day), sofar, s.step.amount, s.day) : null;
      const r: Dose = { id: uid(), updatedAt: 0, protocolId: p.id, at, slot: s.key, status, amount: s.step.amount, unit: p.unit, off: offsetAt(at), ...(status === 'skipped' && why ? { reason: why } : {}), ...(from2?.vial && !from2.second && from2.enough ? { vialId: from2.vial.id } : {}) };
      w.push(r); sofar.push(r);
    }
    if (await save(w.map((r) => ({ c: 'doses' as const, r })))) { onClose(); toast(`${w.length} ${w.length === 1 ? 'dose' : 'doses'} ${status === 'taken' ? 'logged' : 'marked as skipped'}`, () => save(w.map((r) => ({ c: 'doses' as const, r: { ...r, deleted: true } })))); } else setBusy(false);
  }
  return (
    <Sheet title="Doses not logged" onClose={onClose} foot={<><button type="button" class="btn ghost" disabled={!on.length || busy} onClick={() => submit('skipped')}>Skipped {on.length || ''}</button><button type="button" class="btn" disabled={!on.length || busy} onClick={() => submit('taken')}>Took {on.length || ''}</button></>}>
      <p>Tick some, then say whether you took them as planned or skipped them. Leave out any you do not remember.</p>
      {list.length > 1 && <button type="button" class="link" onClick={() => setOn(on.length === list.length ? [] : list.map(key))}>{on.length === list.length ? 'Untick all' : `Tick all ${list.length}`}</button>}
      <ul class="rows">{list.map((x) => <li key={key(x)}><label class="tick line"><input type="checkbox" checked={on.includes(key(x))} onChange={() => setOn(on.includes(key(x)) ? on.filter((y) => y !== key(x)) : [...on, key(x)])} /><span class="grow"><b>{fmtWeekday(x.s.day)} {fmtDay(x.s.day, t)}, {fmtTime(x.s.time)}</b><small>{of.length > 1 ? `${x.p.name}, ` : ''}{showDose(x.s.step.amount, x.p.unit)}</small></span></label></li>)}</ul>
      {on.length > 0 && <fieldset><legend>If you skipped {on.length === 1 ? 'it' : 'them'}, why? You can leave this out</legend><div class="chips">{REASONS.map((r) => <button type="button" key={r} class={`chip${why === r ? ' on' : ''}`} aria-pressed={why === r} onClick={() => setWhy(why === r ? '' : r)}>{r}</button>)}</div></fieldset>}
      {!list.length && <p class="empty">Every planned dose has an answer.</p>}
    </Sheet>
  );
}
