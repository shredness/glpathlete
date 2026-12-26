import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { effectName, EFFECTS, LEVELS, ownEffect, ownEffects, SCANS, weighIns } from '../core/body';
import { daysBetween, relDay } from '../core/dates';
import type { BodyDay, Day, ScanBy } from '../core/types';
import { CM_PER_IN, fromKg, num, toKg, withKg } from '../core/units';
import { data, day, put, setSettings, settings, view } from '../store';
import { Allergy } from './dose';
import { Field, Icon, Link, Num, Sheet, toast } from './bits';

/** Asked for from a card, wherever it was shown. */
export const wantCheck = signal(false);
const FEEL = ['Drained', 'Low', 'Okay', 'Good', 'Strong'];
export function CheckIn({ onClose, on }: { onClose: () => void; on?: Day }) {
  const s = settings.value;
  const [d, setD] = useState<Day>(on ?? day.value);
  const cur = data.value.body.find((b) => b.id === d && !b.deleted);
  const lastScan = (not?: Day) => data.value.body.filter((x) => !x.deleted && x.scan && x.id !== not).sort((a, b) => a.id.localeCompare(b.id)).at(-1)?.scan ?? '';
  const init = (b?: BodyDay) => ({ kg: b?.kg ? Number(fromKg(b.kg, s.weightUnit).toFixed(1)) : null, protein: b?.proteinG ?? null, energy: b?.energy ?? null, effects: { ...(b?.effects ?? {}) } as Record<string, number>, waist: b?.waistCm ? Number((s.lengthUnit === 'in' ? b.waistCm / CM_PER_IN : b.waistCm).toFixed(1)) : null, fat: b?.fatPct ?? null, lean: b?.leanKg ? Number(fromKg(b.leanKg, s.weightUnit).toFixed(1)) : null, scan: (b?.scan ?? (b?.fatPct || b?.leanKg ? '' : lastScan(b?.id))) as ScanBy | '', pulse: b?.pulse ?? null, sleep: b?.sleepH ? Number(b.sleepH.toFixed(1)) : null, hrv: b?.hrv ?? null, chair: b?.chair ?? null, grip: b?.gripKg ? Number(fromKg(b.gripKg, s.weightUnit).toFixed(1)) : null, note: b?.note ?? '' });
  const [f, setF] = useState(init(cur));
  const [from, setFrom] = useState(init(cur));
  const [goal, setGoal] = useState<number | null | undefined>(undefined);
  const [sure, setSure] = useState(false);
  const [pickDay, setPickDay] = useState(!!on && on !== day.value);
  const [own, setOwn] = useState<string | null>(null);
  const ownBox = useRef<HTMLInputElement>(null);
  useEffect(() => { if (own !== null) ownBox.current?.focus(); }, [own !== null]);
  const mine = [...new Set([...ownEffects(data.value.body), ...Object.keys(f.effects).filter((k) => k.startsWith('own:'))])];
  const withOwn = () => { const n = own?.trim(); if (!n) return f.effects; const known = [...EFFECTS.map((e) => e.id), ...mine].find((k) => effectName(k).toLowerCase() === n.toLowerCase()) ?? ownEffect(n); return { ...f.effects, [known]: f.effects[known] || 1 }; };
  const addOwn = () => { set({ effects: withOwn() }); setOwn(null); };
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });
  const kg = f.kg ? toKg(f.kg, s.weightUnit) : null;
  const odd = kg !== null && (kg < 30 || kg > 350);
  const near = weighIns(data.value.body).filter((p) => p.day !== d && Math.abs(daysBetween(p.day, d)) <= 90).sort((a, b) => Math.abs(daysBetween(a.day, d)) - Math.abs(daysBetween(b.day, d)))[0];
  const jump = kg !== null && near && Math.abs(kg / near.kg - 1) > (Math.abs(daysBetween(near.day, d)) <= 4 ? 0.04 : Math.abs(daysBetween(near.day, d)) <= 21 ? 0.08 : 0.18);
  const badFat = f.fat !== null && (f.fat < 2 || f.fat > 75), lean = f.lean ? toKg(f.lean, s.weightUnit) : null, badLean = lean !== null && (lean < 15 || lean > 150 || (!!(kg ?? near?.kg) && lean > (kg ?? near!.kg) * 1.02)), badPulse = f.pulse !== null && (f.pulse < 25 || f.pulse > 220), badSleep = f.sleep !== null && (f.sleep < 0.5 || f.sleep > 20), badHrv = f.hrv !== null && (f.hrv < 5 || f.hrv > 300), badChair = f.chair !== null && (f.chair < 0 || f.chair > 60), grip = f.grip ? toKg(f.grip, s.weightUnit) : null, badGrip = grip !== null && grip > 110;
  /** What a weigh-in means is said on the spot, against the start and against the smoothed line. */
  const said = (weighed: boolean) => {
    const o = view.value, u = s.weightUnit;
    if (!weighed || !o) return 'Check-in saved';
    if (weighIns(data.value.body).length === 1) return `${withKg(kg!, u)}. That is your 100%`;
    const by = o.startKg && o.nowKg ? o.startKg - o.nowKg : 0;
    return `${withKg(kg!, u)}${d === day.value ? ' today' : ''}${o.nowKg ? `, ${num(fromKg(o.nowKg, u), 1)} smoothed` : ''}${by > 0.45 ? `, ${withKg(by, u, 0)} down since your start` : ''}`;
  };
  async function submit() {
    // one typed and not yet added counts: it is on the screen, so it is meant
    const effects = withOwn();
    if (odd || (f.protein ?? 0) > 600 || badFat || badLean || badPulse || badSleep || badHrv || badChair || badGrip || (jump && !sure) || (goal && (goal < 20 || goal > 400))) return;
    if (goal) await setSettings({ proteinGoal: goal });
    // only what was changed here is written, over the record as it is now: another tab may have added to it
    const same = (k: keyof typeof f) => JSON.stringify(f[k]) === JSON.stringify(from[k]);
    // one that was logged and taken back is kept as nought, so another copy of the day does not bring it back
    const was = data.value.body.find((b) => b.id === d && !b.deleted)?.effects ?? {};
    const eff = Object.fromEntries(Object.entries(effects).filter(([k, v]) => v > 0 || k in was));
    const rec: BodyDay = { ...(data.value.body.find((b) => b.id === d && !b.deleted) ?? {}), id: d, updatedAt: 0 };
    const write = <K extends keyof BodyDay>(k: K, v: BodyDay[K] | undefined | null) => { const gone = new Set(rec.cleared); if (v === undefined || v === null || v === '') { delete rec[k]; gone.add(k); } else { rec[k] = v; gone.delete(k); } if (gone.size) rec.cleared = [...gone]; else delete rec.cleared; };
    if (!same('kg')) write('kg', kg);
    if (!same('protein')) write('proteinG', f.protein);
    if (!same('energy')) write('energy', f.energy);
    if (JSON.stringify(effects) !== JSON.stringify(from.effects) || (!same('energy') && !rec.effects)) write('effects', eff);
    if (!same('waist')) write('waistCm', f.waist && (s.lengthUnit === 'in' ? f.waist * CM_PER_IN : f.waist));
    if (!same('fat')) write('fatPct', f.fat);
    if (!same('lean')) write('leanKg', lean);
    if (!same('fat') || !same('lean') || !same('scan')) write('scan', (f.fat || f.lean ? f.scan : '') || null);
    if (!same('pulse')) write('pulse', f.pulse);
    if (!same('sleep')) write('sleepH', f.sleep);
    if (!same('hrv')) write('hrv', f.hrv);
    if (!same('chair')) write('chair', f.chair);
    if (!same('grip')) write('gripKg', grip);
    if (!same('note')) write('note', f.note.trim());
    const old = data.value.body.find((b) => b.id === d);
    if (await put('body', rec)) { toast(said(!same('kg') && kg !== null && d === day.value), () => put('body', old ?? { ...rec, deleted: true })); onClose(); }
  }
  return (
    <Sheet title={d === day.value ? 'Check in' : `Check in for ${relDay(d, day.value)}`} onClose={onClose} foot={<button type="button" class="btn" disabled={!!jump && !sure} onClick={submit}>Save check-in</button>}>
      <p class="hint">Fill in what you have. Nothing here is required. {!pickDay && <button type="button" class="link" onClick={() => setPickDay(true)}>{d === day.value ? 'Log for another day' : 'Change the day'}</button>}</p>
      {pickDay && <Field label="Day">{(id) => <input id={id} type="date" max={day.value} value={d} onChange={(e) => { const v = e.currentTarget.value; if (!v || v > day.value) return; const b = init(data.value.body.find((x) => x.id === v && !x.deleted)); // what was typed before the day was changed moves with it
                const typed = Object.fromEntries(Object.entries(f).filter(([k, x]) => JSON.stringify(x) !== JSON.stringify(from[k as keyof typeof f]))); setD(v); setF({ ...b, ...typed }); setFrom(b); setSure(false); }} />}</Field>}
      <div class="two">
        <Field label="Weight" error={odd ? 'Check that number.' : null}>{(id, h) => <Num id={id} describedBy={h} value={f.kg} onChange={(v) => { set({ kg: v }); setSure(false); }} unit={s.weightUnit} big />}</Field>
        <Field label="Protein so far" error={(f.protein ?? 0) > 600 ? 'Over 600 g. Check that number.' : null}>{(id, h) => <Num id={id} describedBy={h} value={f.protein} onChange={(v) => set({ protein: v })} unit="g" big int />}</Field>
      </div>
      <div class="chips add4" role="group" aria-label="Add protein to today">{[10, 20, 30, 40].map((n) => <button key={n} type="button" class="chip" onClick={() => set({ protein: (f.protein ?? 0) + n })}>+{n} g<span class="sr"> of protein</span></button>)}</div>
      {s.proteinGoal ? <p class="hint">Your protein target is {s.proteinGoal} g a day.</p> : goal === undefined ? <button type="button" class="link" onClick={() => setGoal(null)}>Set a daily protein target</button> : <Field label="Protein target" hint={<>Yours to set. A 2026 review for people on these drugs suggests 1.2 to 1.6 g per kg of bodyweight a day, unless you have kidney disease. <Link href="https://doi.org/10.1016/j.clnesp.2026.103305">Source</Link></>} error={goal !== null && (goal < 20 || goal > 400) ? 'Between 20 and 400 g.' : null}>{(id, h) => <Num id={id} describedBy={h} int value={goal} onChange={setGoal} unit="g" />}</Field>}
      {jump && !odd && <><p class="check care">That is {withKg(Math.abs(kg! - near.kg), s.weightUnit, 0)} {kg! > near.kg ? 'more' : 'less'} than {relDay(near.day, day.value)}. Right unit?</p><label class="tick"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.currentTarget.checked)} /><span>Yes, that is right</span></label></>}
      <fieldset><legend>Energy</legend><div class="feel">{FEEL.map((n, i) => <button type="button" key={n} class={f.energy === i + 1 ? 'on' : ''} aria-pressed={f.energy === i + 1} onClick={() => set({ energy: f.energy === i + 1 ? null : i + 1 })}><i style={{ height: `${8 + i * 6}px` }} />{n}</button>)}</div></fieldset>
      <fieldset><legend>Side effects</legend><p class="hint">Tap to step through mild, moderate and severe.</p>
        <div class="chips">{[...EFFECTS, ...mine.map((id) => ({ id, name: effectName(id) }))].map((e) => { const v = f.effects[e.id] ?? 0; return <button type="button" key={e.id} class={`chip lv${v}`} aria-label={`${e.name}: ${LEVELS[v]}`} onClick={() => set({ effects: { ...f.effects, [e.id]: (v + 1) % 4 } })}>{e.name}{v > 0 && <b>{LEVELS[v].toLowerCase()}</b>}</button>; })}{own === null && <button type="button" class="chip add" onClick={() => setOwn('')}><Icon n="plus" size={16} />Something else</button>}</div>
        {own !== null && <div class="two end"><Field label="What was it?">{(id) => <input id={id} maxLength={40} ref={ownBox} value={own} onInput={(e) => setOwn(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addOwn(); } }} />}</Field><button type="button" class="btn ghost" onClick={addOwn}>Add it</button></div>}
        {(f.effects.belly ?? 0) >= 3 && <p class="check stop" role="alert">Severe stomach pain that does not go away can be pancreatitis. Call your provider now, or get emergency care if you cannot reach them.</p>}
        {((f.effects.site ?? 0) >= 3 || (f.effects.skin ?? 0) >= 3) && <Allergy />}
      </fieldset>
      <details open={!!(from.waist || from.fat || from.lean || from.note || from.pulse || from.sleep || from.hrv || from.chair !== null || from.grip)}><summary>Waist, scan, pulse, sleep, simple tests, note</summary>
        <div class="two"><Field label="Waist">{(id) => <Num id={id} value={f.waist} onChange={(v) => set({ waist: v })} unit={s.lengthUnit} />}</Field>
          <Field label="Resting pulse" error={badPulse ? 'Check that number.' : null}>{(id, h) => <Num id={id} describedBy={h} int value={f.pulse} onChange={(v) => set({ pulse: v })} unit="a minute" />}</Field></div>
        <div class="two"><Field label="Slept last night" error={badSleep ? 'Check that number.' : null}>{(id, h) => <Num id={id} describedBy={h} value={f.sleep} onChange={(v) => set({ sleep: v })} unit="hours" />}</Field>
          <Field label="HRV overnight" error={badHrv ? 'Check that number.' : null}>{(id, h) => <Num id={id} describedBy={h} int value={f.hrv} onChange={(v) => set({ hrv: v })} unit="ms" />}</Field></div>
        <div class="two"><Field label="Body fat" error={badFat ? 'Check that number.' : null}>{(id, h) => <Num id={id} describedBy={h} value={f.fat} onChange={(v) => set({ fat: v })} unit="%" />}</Field>
          <Field label="Lean mass" error={badLean ? 'Check that number.' : null}>{(id, h) => <Num id={id} describedBy={h} value={f.lean} onChange={(v) => set({ lean: v })} unit={s.weightUnit} />}</Field></div>
        {(f.fat || f.lean) && <Field label="Measured with" hint="Only readings made the same way are set side by side.">{(id, h) => <select id={id} aria-describedby={h} value={f.scan} onChange={(e) => set({ scan: e.currentTarget.value as ScanBy })}><option value="">Not said</option>{SCANS.map((x) => <option key={x.v} value={x.v}>{x.l}</option>)}</select>}</Field>}
        <div class="two"><Field label="Grip meter" error={badGrip ? 'Check that number.' : null}>{(id, h) => <Num id={id} describedBy={h} value={f.grip} onChange={(v) => set({ grip: v })} unit={s.weightUnit} />}</Field></div>
        <Field label="Chair stands in 30 seconds" hint="Arms crossed over your chest, chair against a wall, all the way up and down. If you need your hands to get up, write 0: that is a start like any other." error={badChair ? 'Check that number.' : null}>{(id, h) => <Num id={id} describedBy={h} int value={f.chair} onChange={(v) => set({ chair: v })} />}</Field>
        <Field label="Note">{(id) => <textarea id={id} rows={2} value={f.note} onInput={(e) => set({ note: e.currentTarget.value })} />}</Field>
      </details>
    </Sheet>
  );
}
