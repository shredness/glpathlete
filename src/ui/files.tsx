import { useMemo, useState } from 'preact/hooks';
import { csvRows, type CsvKind } from '../core/tables';
import { BackupError, makeBackup, readBackup } from '../core/backup';
import { parseCsv, toCsv } from '../core/csv';
import { empty } from '../core/defaults';
import { fmtDay } from '../core/dates';
import { importDoses, isDoseLog, spanOf, type DoseImport } from '../core/doselog';
import { calendar, stockDays } from '../core/ics';
import { readHealth, type HealthImport, type HealthKind } from '../core/applehealth';
import { importCsv, type ImportResult } from '../core/importers';
import { isRunning, midSchedule, sortedSteps } from '../core/schedule';

import type { Data, Workout } from '../core/types';
import { num, showDose } from '../core/units';
import { data, day, eraseAll, restore, save, setSettings, settings } from '../store';
import { download, KEPT, Field, Seg, Sheet, Switch, toast } from './bits';
import { go as show } from './route';
import { addTo, trend, weighIns } from '../core/body';
import { draft } from './workout';
import { weightOn } from '../core/strength';

/** Lets the screen say what is happening before a long piece of work holds it still. */
const painted = () => new Promise((ok) => requestAnimationFrame(() => setTimeout(ok)));
export function ImportSheet({ onClose, onDone }: { onClose: () => void; onDone?: () => void }) {
  const [text, setText] = useState('');
  const [unit, setUnit] = useState<'lb' | 'kg' | ''>('');
  const [res, setRes] = useState<ImportResult | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(0);
  const [reading, setReading] = useState(false);
  const [shots, setShots] = useState<DoseImport | null>(null);
  const [order, setOrder] = useState<'dmy' | 'mdy' | ''>('');
  const readShots = (t: string, o?: 'dmy' | 'mdy') => { const own = !settings.value.sample; setErr(''); setRes(null); setShots(importDoses(t, own ? data.value.protocols : [], own ? data.value.doses : [], day.value, Date.now(), o)); };
  const [often, setOften] = useState('');
  const [health, setHealth] = useState<HealthImport | null>(null), [skip, setSkip] = useState<HealthKind[]>([]);
  /** the parts of the export that are wanted, as days to add */
  const pickHealth = (h: HealthImport, no: HealthKind[]) => {
    setSkip(no);
    const body = h.days.flatMap((d) => { const x = { ...d }; for (const k of no) delete x[k]; return Object.keys(x).length > 2 ? [x] : []; });
    setRes({ kind: 'weights', workouts: [], newExercises: [], body, sets: 0, skipped: [], lost: [], far: 0, needsUnit: false });
  };
  async function openHealth(f: File) {
    try { const h = await readHealth(f, day.value, (b) => setSeen(b)); if (!h.days.length) setErr('This export has no weight, resting pulse, protein or waist in it.'); else { setHealth(h); pickHealth(h, []); } }
    catch (e) { const m = (e as Error).message; setErr(m === 'big' ? 'This export is too large to open here. Unpack it on a computer and choose the big XML file inside it.' : m === 'none' ? 'This is not an Apple Health export.' : 'This file could not be opened. Choose the zip that the Health app made, or the big XML file inside it.'); }
  }
  const [seen, setSeen] = useState(0);
  // asked, and never guessed: the one still running whose doses follow no pattern
  const loose = shots?.protocols.find((p) => !p.endDate && sortedSteps(p).at(-1)!.schedule.every === 'asNeeded');
  const which = !!shots?.skipped.some((x) => x.why.startsWith('The date could be')) || !!order;
  const run = (t: string, u: 'lb' | 'kg') => {
    setShots(null);
    if (isDoseLog(parseCsv(t.slice(0, 4000)))) return readShots(t);
    const r = importCsv(t, u, settings.value.sample ? empty().exercises : data.value.exercises, Date.now());
    if (r.kind === 'unknown') { setErr('This file has no columns this app knows. It reads Hevy and Strong exports, a list of doses with a date, a name and an amount, and any list with a date and a weight column.'); setRes(null); } else { setErr(''); setRes(r); }
  };
  // the same workout can come back from another file, or from this app's own CSV
  const sameAs = (w: Workout) => `${w.start}|${w.name}`;
  const have = new Set(data.value.workouts.filter((w) => !w.deleted).flatMap((w) => [w.id, sameAs(w)]));
  const fresh = settings.value.sample ? res?.workouts ?? [] : res?.workouts.filter((w) => !have.has(w.id) && !have.has(sameAs(w))) ?? [];
  const freshBody = res?.body.flatMap((b) => { const was = settings.value.sample ? undefined : data.value.body.find((x) => x.id === b.id && !x.deleted), sum = was ? addTo(was, b) : b; return sum ? [sum] : []; }) ?? [];
  const n = fresh.length + freshBody.length;
  const unweighed = useMemo(() => {
    if (!res?.workouts.length) return [];
    const ex = new Map([...data.value.exercises, ...res.newExercises].map((e) => [e.id, e])), tr = trend(weighIns(settings.value.sample ? [] : data.value.body)), miss = new Map<string, [number, number]>();
    for (const w of res.workouts) { const has = weightOn(w.start.slice(0, 10), tr) !== null; for (const e of w.entries) { const x = ex.get(e.exerciseId); if (x && (x.kind === 'bodyweight' || x.kind === 'assisted')) { const m = miss.get(x.name) ?? [0, 0]; m[has ? 1 : 0]++; miss.set(x.name, m); } } }
    return [...miss].filter(([, [no, yes]]) => no > yes).sort((a, b) => b[1][0] - a[1][0]).map(([k]) => k);
  }, [res]);
  // the sample makes way first, or a real history would be thrown out with it later
  const clear = async (): Promise<boolean> => { if (!settings.value.sample) return true; { const { weightUnit, lengthUnit, tested, theme } = settings.value; if (await eraseAll({ weightUnit, lengthUnit, tested, theme, onboarded: true })) return true; toast(KEPT); setBusy(0); return false; } };
  async function goShots() {
    const x = shots!;
    if (loose && Number(often)) {
      const mine = x.doses.filter((y) => y.protocolId === loose.id), last = mine.reduce((a, y) => (y.at > a ? y.at : a), '').slice(0, 10), end = sortedSteps(loose).at(-1)!, from = last > end.from ? last : end.from;
      const step = { ...end, id: from === end.from ? end.id : `${end.id}n`, from, schedule: { ...end.schedule, every: 'days' as const, n: Number(often) } };
      x.protocols = x.protocols.map((p) => (p.id === loose.id ? { ...p, steps: [...p.steps.filter((s) => s.from < from), step] } : p));
    }
    const was = data.value.protocols.filter((p) => x.protocols.some((q) => q.id === p.id));
    setBusy(x.doses.length);
    if (!(await clear())) return;
    if (await save([...x.protocols.map((r) => ({ c: 'protocols' as const, r })), ...x.doses.map((r) => ({ c: 'doses' as const, r }))])) {
      onClose(); if (onDone) onDone(); else show(new Set(x.doses.map((y) => y.protocolId)).size === 1 ? `protocol/${x.doses[0].protocolId}` : 'peptides');
      toast(`${x.doses.length} ${x.doses.length === 1 ? 'dose' : 'doses'} imported`, () => save([...x.doses.map((r) => ({ c: 'doses' as const, r: { ...r, deleted: true, ...(was.some((p) => p.id === r.protocolId) || !x.protocols.some((p) => p.id === r.protocolId) ? {} : { goneWith: r.protocolId }) } })), ...x.protocols.map((r) => ({ c: 'protocols' as const, r: was.find((p) => p.id === r.id) ?? { ...r, deleted: true } }))]));
    } else setBusy(0);
  }
  async function go() {
    setBusy(n);
    const old = new Map((settings.value.sample ? [] : data.value.body).filter((x) => !x.deleted).map((x) => [x.id, x]));
    if (!(await clear())) return;
    const usedEx = new Set(fresh.flatMap((w) => w.entries.map((e) => e.exerciseId)));
    if (await save([...res!.newExercises.filter((e) => usedEx.has(e.id)).map((r) => ({ c: 'exercises' as const, r })), ...fresh.map((r) => ({ c: 'workouts' as const, r })), ...freshBody.map((r) => ({ c: 'body' as const, r }))])) {
      onClose(); onDone?.();
      toast(fresh.length ? `${fresh.length} workouts imported` : health ? `${freshBody.length} ${freshBody.length === 1 ? 'day' : 'days'} imported` : `${freshBody.length} weigh-ins imported`, fresh.length ? () => save([...fresh].map((r) => ({ c: 'workouts', r: { ...r, deleted: true } as Workout }))) : () => save(freshBody.map((r) => ({ c: 'body' as const, r: old.get(r.id) ?? { ...r, deleted: true } }))));
    } else setBusy(0);
  }
  return (
    <Sheet title="Import" onClose={onClose} foot={shots ? <button type="button" class="btn" disabled={!shots.doses.length || !!busy || (!!loose && !often)} onClick={goShots}>{busy ? `Importing ${busy}` : shots.doses.length ? `Import ${shots.doses.length} ${shots.doses.length === 1 ? 'dose' : 'doses'}` : 'Nothing new to import'}</button> : res ? <button type="button" class="btn" disabled={!n || !!busy || (res.needsUnit && !unit)} onClick={go}>{busy ? `Importing ${busy}` : n ? `Import ${n} ${fresh.length ? (n === 1 ? 'workout' : 'workouts') : health ? (n === 1 ? 'day' : 'days') : n === 1 ? 'weigh-in' : 'weigh-ins'}` : 'Nothing new to import'}</button> : undefined}>
      <p>Choose a file and the app works out what it is. Nothing is saved until you have seen what is in it.</p>
      <details><summary>Workouts from Hevy or Strong</summary><p>In Hevy: Settings, Export and import data, Export workouts. In Strong: Settings, Export Strong data. Then choose the CSV file here.</p></details>
      <details><summary>Weight from Apple Health</summary><p>In the Health app tap your picture, then Export all health data. Save it to Files and choose the zip here. Weight, resting pulse, protein and waist are read, on this device. The rest of what is in it is passed over.</p></details>
      <details><summary>Doses or weights from a list</summary><p>Any app’s CSV or your own sheet will do. Doses need a date, a name and an amount in mg, mcg or IU. Weights need a date and a weight.</p></details>
      <label class="btn ghost wide file">Choose a file<input type="file" accept=".csv,.tsv,.txt,.zip,.xml,text/csv,application/zip,text/xml" onChange={async (e) => { const f = e.currentTarget.files?.[0]; if (!f) return; setHealth(null); if (/\.(zip|xml)$/i.test(f.name)) { setErr(''); setRes(null); setShots(null); setSeen(0); setReading(true); await openHealth(f); setReading(false); return; } if (f.size > 30e6) { setErr('That file is over 30 MB, which is not a workout export.'); return; } setErr(''); setRes(null); setShots(null); setOrder(''); setOften(''); setReading(true); const t = await f.text(); setText(t); await painted(); run(t, unit || settings.value.weightUnit); setReading(false); }} /></label>
      <p role="status" class="hint">{reading ? `Reading the file${seen > 5e6 ? `, ${num(seen / 1e6, 0)} MB so far` : ''}` : ''}</p>
      {err && <p class="check stop" role="alert">{err}</p>}
      {res?.needsUnit && <><p>The file does not say which unit its weights are in.</p><Seg label="Unit in the file" value={unit as 'lb'} onChange={(v) => { setUnit(v); run(text, v as 'lb' | 'kg'); }} options={[{ v: 'lb', l: 'lb' }, { v: 'kg', l: 'kg' }]} /></>}
      {which && <><p>Some dates could be read two ways, like 03/04.</p><Seg label="Dates in the file" value={order as 'dmy'} onChange={(v) => { setOrder(v); readShots(text, v as 'dmy' | 'mdy'); }} options={[{ v: 'mdy', l: 'Month first' }, { v: 'dmy', l: 'Day first' }]} /></>}
      {shots && shots.doses.length > 0 && <div class="note"><p>{shots.doses.length} doses, {spanOf(shots.doses).map((x) => fmtDay(x, '1999')).join(' to ')}.</p>
        {shots.protocols.map((p) => { const last = sortedSteps(p).at(-1)!, had = data.value.protocols.some((q) => q.id === p.id && !q.deleted) && !settings.value.sample; return <p key={p.id}><b>{p.name}</b>{had ? ': its plan now covers the doses in the file.' : `: ${sortedSteps(p).map((s) => showDose(s.amount, p.unit)).filter((s, i, all) => s !== all[i - 1]).join(', then ')}, ${last.schedule.every === 'asNeeded' ? 'with no steady rhythm, so nothing is planned' : midSchedule(last.schedule)}${p.endDate ? `. Marked as stopped on ${fmtDay(p.endDate, '1999')}` : ''}.`}</p>; })}
        {shots.joined.length > 0 && <p>Added to what is already here: {shots.joined.join(', ')}.</p>}
        {shots.odd.map((x) => <p key={x.name}>The last {x.name} dose is {showDose(x.last, x.unit)}, and the plan stays at {showDose(x.plan, x.unit)}. If you have moved to the new dose, change it on its page.</p>)}
        <p>{shots.protocols.length ? 'The plan is read from what you took. Look it over on the peptide’s page after this. ' : ''}No vial is charged for old doses.</p></div>}
      {shots && shots.skipped.length > 0 && <details open={!shots.doses.length}><summary>{shots.skipped.length} {shots.skipped.length === 1 ? 'row' : 'rows'} left out</summary><ul>{shots.skipped.slice(0, 30).map((x) => <li key={x.row}>Row {x.row}: {x.why}</li>)}</ul></details>}
      {shots && loose && <><p><b>{loose.name}</b> has no steady rhythm in the file. How often is it now?</p><Seg label={`How often ${loose.name} is taken now`} value={often as '7'} onChange={setOften} options={[{ v: '1', l: 'Daily' }, { v: '7', l: 'Weekly' }, { v: '0', l: 'As needed' }]} /></>}
      {(res || shots) && settings.value.sample && <p class="note">The sample data makes way for this.</p>}
      {res && res.skipped.length > 0 && res.skipped.length >= res.sets * 0.05 && res.skipped.some((x) => !/No reps|timed set/.test(x.why)) && <p class="check stop" role="alert">{res.skipped.length} rows cannot be read, so part of your history would be missing. The list below says why.</p>}
      {health && res && <fieldset class="ticks"><legend>Found in your export</legend>{([['kg', 'Weight'], ['pulse', 'Resting pulse'], ['proteinG', 'Protein'], ['waistCm', 'Waist']] as const).filter(([k]) => health.count[k]).map(([k, l]) => <label class="tick" key={k}><input type="checkbox" checked={!skip.includes(k)} onChange={(e) => pickHealth(health, e.currentTarget.checked ? skip.filter((x) => x !== k) : [...skip, k])} /><span>{l}, {num(health.count[k], 0)} {health.count[k] === 1 ? 'day' : 'days'}</span></label>)}</fieldset>}
      {res && <div class="note"><p>{res.workouts.length ? `${res.workouts.length} workouts, ${num(res.sets, 0)} sets, ${fmtDay(res.workouts[0].start, '1999')} to ${fmtDay(res.workouts.at(-1)!.start, '1999')}.` : health ? (res.body.length ? `${num(res.body.length, 0)} ${res.body.length === 1 ? 'day' : 'days'}, ${[...new Set([res.body[0].id, res.body.at(-1)!.id])].map((x) => fmtDay(x, '1999')).join(' to ')}. What you typed yourself is kept.` : 'Nothing is ticked.') : `${res.body.length} weigh-ins.`}{res.workouts.length + res.body.length > n ? ` ${res.workouts.length + res.body.length - n} are already here and will be left alone.` : ''}</p>
        {unweighed.length > 0 && <p><b>{unweighed.slice(0, 5).join(', ')}{unweighed.length > 5 ? ` and ${unweighed.length - 5} more` : ''}</b> {unweighed.length === 1 ? 'moves' : 'move'} your bodyweight, so {unweighed.length === 1 ? 'it counts' : 'they count'} toward strength only near a weigh-in, and most of these workouts have none within three weeks. Import a list of dates and weights as well, and they join in.</p>}
        {res.far > 0 && <p>{num(res.far, 0)} {res.far === 1 ? 'set has' : 'sets have'} a distance. The time is kept and the distance is not.</p>}
        {res.newExercises.length > 0 && <details><summary>{res.newExercises.length} {res.newExercises.length === 1 ? 'exercise is' : 'exercises are'} new to this app</summary><p>{res.newExercises.map((e) => e.name).join(', ')}</p></details>}
        {res.skipped.length > 0 && <details><summary>{res.skipped.length} rows cannot be used{res.lost.length ? `, ${res.lost.length} ${res.lost.length === 1 ? 'exercise' : 'exercises'} left out` : ''}</summary>{res.lost.length > 0 && <p>Left out altogether: {res.lost.join(', ')}.</p>}<ul>{res.skipped.slice(0, 30).map((s) => <li key={s.row}>Row {s.row}{s.name ? `, ${s.name}` : ''}: {s.why}</li>)}</ul></details>}</div>}
    </Sheet>
  );
}

const share = async (name: string, text: string, type: string) => {
  const f = new File([text], name, { type });
  if (navigator.canShare?.({ files: [f] }) && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ files: [f] }); return true; } catch (e) { if ((e as Error).name === 'AbortError') return false; }
  }
  download(name, text, type);
  return true;
};
export function BackupSheet({ onClose }: { onClose: () => void }) {
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const live: Data = data.value;
  const make = async () => { setBusy(true); try { const t = await makeBackup({ ...live, settings: { ...live.settings, lastBackup: day.value } }, pass, new Date().toISOString()); if (await share(`glpathlete-${day.value}.json`, t, 'application/json')) { await setSettings({ lastBackup: day.value }); toast('Backup made. Keep it somewhere other than this phone.'); onClose(); } } catch (e) { toast('The backup could not be made on this browser.', undefined, true); console.error(e); } finally { setBusy(false); } };
  return (
    <Sheet title="Back up" onClose={onClose} foot={<button type="button" class="btn" disabled={busy} onClick={make}>{busy ? 'Making it' : 'Make backup file'}</button>}>
      <p>One file with everything in it. It opens on any phone or computer running glpathlete.</p>
      <Unfinished />
      <Field label="Passphrase, if you want one" hint={pass ? 'The file cannot be opened without it, and nobody can reset it for you. Write it down.' : 'Without one, anyone who has the file can read it.'}>{(id, h) => <input id={id} aria-describedby={h} type="text" autocomplete="off" autocapitalize="none" spellcheck={false} value={pass} onInput={(e) => setPass(e.currentTarget.value)} />}</Field>
    </Sheet>
  );
}
/** What is still being typed is not in the log yet, so it is not in the file either. */
const Unfinished = () => (draft.value ? <p class="check care">You have a workout open. It is not in the file until you finish it.</p> : null);
/** Two steps with a file between them, which is all a move takes when there is no account. */
export function MoveSheet({ onClose, onBackup }: { onClose: () => void; onBackup: () => void }) {
  return (
    <Sheet title="Move to a new phone" onClose={onClose} foot={<button type="button" class="btn" onClick={onBackup}>Make the backup file</button>}>
      <ol class="moves"><li><b>Here:</b> make a backup file, and send it to yourself or save it where the new phone can reach it.</li><li><b>On the new phone:</b> open glpathlete, choose “I have a backup file” on the first screen, and pick it.</li></ol>
      <p class="hint">Check that everything arrived before you erase this one. The two do not stay in step after that, so log on one of them.</p>
      <Unfinished />
    </Sheet>
  );
}
export function RestoreSheet({ onClose, onDone }: { onClose: () => void; onDone?: () => void }) {
  const [text, setText] = useState('');
  const [pass, setPass] = useState('');
  const [need, setNeed] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (t: string, pw: string) => {
    setErr(''); setBusy(true);
    try { const { data: d } = await readBackup(t, pw); const c = await restore(d); onClose(); const n = (k: 'workouts' | 'doses' | 'body', one: string) => { const x = (data.value[k] as { deleted?: boolean }[]).filter((r) => !r.deleted).length; return `${x} ${one}${x === 1 ? '' : 's'}`; }; toast(c.added + c.updated ? `Restored. Here now: ${n('workouts', 'workout')}, ${n('doses', 'dose')}, ${n('body', 'check-in')}` : 'Nothing new in that file. Your log is as it was'); onDone?.(); } catch (e) {
      if (e instanceof BackupError && e.code === 'needs-pass') setNeed(true); else setErr(e instanceof BackupError ? e.message : 'The backup could not be saved here. Your log is unchanged.');
    } finally { setBusy(false); }
  };
  return (
    <Sheet title="Restore or merge" onClose={onClose} foot={need ? <button type="button" class="btn" disabled={!pass || busy} onClick={() => run(text, pass)}>{busy ? 'Opening' : 'Open backup'}</button> : undefined}>
      <p>{settings.value.sample ? 'The sample data makes way for your backup.' : 'What is already here stays. Where both have the same entry, the one edited last wins.'}</p>
      <label class="btn ghost wide file">Choose a backup file<input type="file" accept=".json,application/json" onChange={async (e) => { const f = e.currentTarget.files?.[0]; if (!f) return; if (f.size > 100e6) { setErr('That file is over 100 MB, which is not a glpathlete backup.'); return; } const t = await f.text(); setText(t); setNeed(false); void run(t, ''); }} /></label>
      {need && <Field label="Passphrase">{(id) => <input id={id} type="text" autocomplete="off" autocapitalize="none" spellcheck={false} value={pass} onInput={(e) => setPass(e.currentTarget.value)} />}</Field>}
      {err && <p class="check stop" role="alert">{err}</p>}
    </Sheet>
  );
}

export function CalendarSheet({ onClose }: { onClose: () => void }) {
  const [names, setNames] = useState(settings.value.calendarNames);
  const [stock, setStock] = useState(true);
  const [win, setWin] = useState('0');
  const [days, setDays] = useState('90');
  const live = data.value.protocols.filter((p) => isRunning(p, day.value));
  const make = async () => {
    const c = calendar(live, data.value.doses, { from: day.value, days: Number(days), names, alarmMinutes: win === '0' ? [0] : [Number(win), 0], stamp: new Date().toISOString(), stock: stock ? stockDays(data.value, live, day.value, Number(days), names) : [] });
    if (!c.events) { toast('Nothing is planned in that time.'); return; }
    if (await share('glpathlete-reminders.ics', c.text, 'text/calendar')) { await setSettings({ calendarNames: names, calendarMade: Date.now() }); toast(`${c.reminders} reminders in ${c.events} ${c.events === 1 ? 'entry' : 'repeating entries'}. Open the file with your calendar app to add them`); onClose(); }
  };
  return (
    <Sheet title="Reminders in your calendar" onClose={onClose} foot={<button type="button" class="btn" onClick={make}>Make calendar file</button>}>
      <p>Open the file and your phone's own calendar does the reminding, even with this app closed. Your phone will ask which calendar to put it in.</p>
      <p class="note">Give it a calendar of its own if you can. The doses repeat by themselves, a few entries in all. If your plan changes, delete the old entries before you add a new file, or the old times keep alerting too.</p>
      <Seg label="Cover" value={days} onChange={setDays} options={[{ v: '30', l: '30 days' }, { v: '90', l: '90 days' }, { v: '180', l: '180 days' }]} />
      <Field label="Alert">{(id) => <select id={id} value={win} onChange={(e) => setWin(e.currentTarget.value)}><option value="0">At the time</option><option value="30">30 minutes before, and at the time</option><option value="60">An hour before, and at the time</option><option value="120">Two hours before, and at the time</option></select>}</Field>
      <Switch label="Remind me about stock" hint="At 9:00, a week before something runs out or passes its date, as things stand today." on={stock} onChange={setStock} />
      <Switch label="Name the peptide" hint="Off, entries only say “Scheduled item”. Calendars often sync to work accounts and show on lock screens." on={names} onChange={setNames} />
    </Sheet>
  );
}

export function exportCsv(kind: CsvKind) {
  void share(`glpathlete-${kind}-${day.value}.csv`, toCsv(csvRows(kind, data.value)), 'text/csv');
}
