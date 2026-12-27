import { useEffect, useMemo, useState } from 'preact/hooks';
import { csvRows, type CsvKind } from '../core/tables';
import { BackupError, makeBackup, readBackup } from '../core/backup';
import { parseCsv, toCsv } from '../core/csv';
import { empty } from '../core/defaults';
import { fmtDay } from '../core/dates';
import { spanOf } from '../core/doselog';
import { calendar, stockDays } from '../core/ics';
import { readHealth, type HealthImport, type HealthKind } from '../core/applehealth';
import { filledIn, type ImportResult } from '../core/importers';
import { guessColumns, openPack, readSheets, readText, withColumns, type Columns, type Pack, type Shots } from '../core/otherapps';
import { readXlsx } from '../core/xlsx';
import { zipList, zipOpen } from '../core/zip';
import { isRunning, midSchedule, sortedSteps } from '../core/schedule';

import type { Data, Workout } from '../core/types';
import { num, showDose } from '../core/units';
import { data, day, eraseAll, restore, save, setSettings, settings, type Write } from '../store';
import { download, KEPT, Field, Icon, Seg, Sheet, Switch, toast } from './bits';
import { go as show } from './route';
import { addTo, trend, weighIns } from '../core/body';
import { draft } from './workout';
import { weightOn } from '../core/strength';

/** Lets the screen say what is happening before a long piece of work holds it still. */
const painted = () => new Promise((ok) => requestAnimationFrame(() => setTimeout(ok)));
const BIG = 200e6;
/** Android goes by the type a file was saved with, and the app that saved it often got that wrong, so a CSV can be greyed out unless all of these are let through. */
const ANY_FILE = '.csv,.tsv,.txt,.json,.zip,.xml,.xlsx,text/*,application/csv,application/json,application/zip,application/x-zip-compressed,application/xml,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/octet-stream';
/** Where each app keeps its export. */
const Froms = () => (
  <ul class="froms">
    <li><details><summary><Icon n="train" /><span><b>Hevy or Strong</b><small>Workouts</small></span></summary><p>In Hevy: Settings, Export and import data, Export workouts. In Strong: Settings, Export Strong data. Then choose the CSV file here.</p></details></li>
    <li><details><summary><Icon n="cable" /><span><b>Project Phoenix</b><small>Workouts from the trainer</small></span></summary><p>In Phoenix: Settings, Data Management, Backup All Data. Choose that JSON file here. It says how many cables each set used, so the weights come out right. The workout CSVs are read too.</p></details></li>
    <li><details><summary><Icon n="scale" /><span><b>Agon</b><small>Workouts, weigh-ins, doses, plans and vials</small></span></summary><p>In Agon: Data, Full backup, Download backup. Choose that JSON file here. The Excel export works as well. If an earlier import came out wrong, import again: what you have not changed since is corrected.</p></details></li>
    <li><details><summary><Icon n="vial" /><span><b>PepPedia or another dose tracker</b><small>Doses</small></span></summary><p>In PepPedia, exporting to CSV is part of Pro. Other apps have it under Settings or History. Any CSV or Excel file with a date and an amount will do. If the columns have names this app does not know, it asks you which is which.</p></details></li>
    <li><details><summary><Icon n="heart" /><span><b>Apple Health</b><small>Weight, pulse, protein and waist</small></span></summary><p>In the Health app tap your picture, then Export all health data. Save it to Files and choose the zip here. The rest of what is in it is passed over.</p></details></li>
    <li><details><summary><Icon n="table" /><span><b>Your own spreadsheet</b><small>Doses, weights or workouts</small></span></summary><p>Save it as CSV or .xlsx. Doses need a date, a name and an amount in mg, mcg or IU. Weights need a date and a weight. Workouts need a date, an exercise, a weight and reps.</p></details></li>
  </ul>
);
function ColumnPicker({ rows, c, set }: { rows: string[][]; c: Columns; set: (c: Columns) => void }) {
  const eg = (i: number) => rows.slice(1).map((r) => (r[i] ?? '').trim()).find(Boolean) ?? 'empty';
  const one = ({ k, l, none }: { k: 'date' | 'time' | 'name' | 'amount' | 'unit'; l: string; none?: string }) => <Field label={l} key={k}>{(id) => <select id={id} value={String(c[k])} onChange={(e) => set({ ...c, [k]: Number(e.currentTarget.value) })}><option value="-1">{none ?? 'Choose a column'}</option>{rows[0].map((h, i) => <option key={i} value={String(i)}>{`${h || `Column ${i + 1}`} (${eg(i).slice(0, 24)})`}</option>)}</select>}</Field>;
  return <>
    <p class="note">This list has column names the app does not know. If it is a list of doses, say which column is which.</p>
    {one({ k: 'date', l: 'Date' })}{one({ k: 'time', l: 'Time', none: 'There is none' })}{one({ k: 'name', l: 'Peptide', none: 'There is none' })}{one({ k: 'amount', l: 'Amount' })}{one({ k: 'unit', l: 'Unit', none: 'It is not in a column of its own' })}
    {c.unit < 0 && <Seg show label="If the amount has no unit, it is in" value={c.all as 'mg'} onChange={(v) => set({ ...c, all: v })} options={[{ v: 'mg', l: 'mg' }, { v: 'mcg', l: 'mcg' }, { v: 'IU', l: 'IU' }]} />}
  </>;
}
export function ImportSheet({ onClose, onDone, file }: { onClose: () => void; onDone?: () => void; /** one that another app shared with this one */ file?: File }) {
  const [pack, setPack] = useState<Pack | null>(null), [cols, setCols] = useState<Columns | null>(null);
  const [unit, setUnit] = useState<'lb' | 'kg' | ''>('');
  const [res, setRes] = useState<ImportResult | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(0);
  const [reading, setReading] = useState(false);
  const [shots, setShots] = useState<Shots | null>(null);
  const [order, setOrder] = useState<'dmy' | 'mdy' | ''>('');
  /** works a file out again, once the person has said what it leaves open */
  const run = (p: Pack, u: 'lb' | 'kg' | '' = unit, o: 'dmy' | 'mdy' | '' = order) => {
    const own = !settings.value.sample, d = own ? data.value : empty();
    const x = openPack(p, { exercises: d.exercises, protocols: d.protocols, doses: d.doses, vials: d.vials, today: day.value, stampMs: Date.now() }, u || settings.value.weightUnit, o || undefined);
    setErr(''); setPack(p); setRes(x.res); setShots(x.shots);
    if (!x.res && !x.shots) { if (p.loose) setCols(guessColumns(p.loose)); else setErr(p.mine ? 'This is a glpathlete backup. Open it with Restore or merge a backup, under You.' : p.file ? `This ${p.file.app} file has no workouts, weights or doses in it.` : 'This file has nothing in it that this app knows. It reads lists and backups with workouts, weights or doses.'); }
  };
  const [often, setOften] = useState('');
  const [health, setHealth] = useState<HealthImport | null>(null), [skip, setSkip] = useState<HealthKind[]>([]);
  /** the parts of the export that are wanted, as days to add */
  const pickHealth = (h: HealthImport, no: HealthKind[]) => {
    setSkip(no);
    const body = h.days.flatMap((d) => { const x = { ...d }; for (const k of no) delete x[k]; return Object.keys(x).length > 2 ? [x] : []; });
    setRes({ kind: 'weights', workouts: [], newExercises: [], filed: [], body, sets: 0, skipped: [], lost: [], far: 0, needsUnit: false });
  };
  async function openHealth(f: File) {
    try { const h = await readHealth(f, day.value, (b) => setSeen(b)); if (!h.days.length) setErr('This export has no weight, resting pulse, protein or waist in it.'); else { setHealth(h); pickHealth(h, []); } }
    catch (e) { const m = (e as Error).message; setErr(m === 'big' ? 'This export is too large to open here. Unpack it on a computer and choose the big XML file inside it.' : m === 'none' ? 'This is not an Apple Health export.' : 'This file could not be opened. Choose the zip that the Health app made, or the big XML file inside it.'); }
  }
  const [seen, setSeen] = useState(0);
  // asked, and never guessed: the one still running whose doses follow no pattern
  const loose = shots?.protocols.find((p) => !p.endDate && shots.doses.some((x) => x.protocolId === p.id) && !shots.fixed.includes(p.id) && sortedSteps(p).at(-1)!.schedule.every === 'asNeeded');
  const which = !!shots?.skipped.some((x) => x.why.startsWith('The date could be')) || !!order;
  /** a workbook, a zip of lists, an Apple Health export, a backup of another app or a plain list: the file itself says which */
  async function open(f: File) {
    setHealth(null); setErr(''); setRes(null); setShots(null); setPack(null); setCols(null); setOrder(''); setUnit(''); setOften(''); setSeen(0); setReading(true);
    await painted();
    try {
      const zip = await zipList(f).catch((e) => { if ((e as Error).message === 'big') return null; throw e; });
      if (zip?.some((e) => e.name === 'xl/workbook.xml')) run(readSheets((await readXlsx(f))!));
      else if (zip) {
        const lists = zip.filter((e) => /\.(csv|tsv|json)$/i.test(e.name) && !/__MACOSX/.test(e.name) && e.full < BIG), texts = lists.length ? await Promise.all(lists.map(async (e) => ({ name: e.name, text: await new Response(await zipOpen(f, e)).text() }))) : [];
        const other = texts.filter((x) => /json$/i.test(x.name)).map((x) => readText(x.text)).find((x) => x.file);
        const csvs = texts.filter((x) => !/json$/i.test(x.name));
        if (other) run(other); else if (csvs.length === 1) run(readText(csvs[0].text)); else if (csvs.length) run(readSheets(csvs.map((x) => ({ name: x.name, rows: parseCsv(x.text) })))); else await openHealth(f);
      } else if (/^\uFEFF?\s*</.test(await f.slice(0, 400).text())) await openHealth(f);
      else if (/^\xD0\xCF|^%PDF/.test(await new Response(f.slice(0, 4)).text()) || /\.(xls|pdf|numbers)$/i.test(f.name)) setErr('This app cannot open that kind of file. Save it as CSV or as .xlsx, then choose that.');
      else if (f.size > BIG) setErr('That file is over 200 MB. If it is a Phoenix backup, make one without raw telemetry.');
      else run(readText(await f.text()));
    } catch (e) { console.warn(e); setErr('This file could not be read. It may have been cut off on its way here, so try exporting it again.'); }
    setReading(false);
  }
  useEffect(() => { if (file) void open(file); }, []);
  // the same workout can come back from another file, or from this app's own CSV
  const sameAs = (w: Workout) => `${w.start}|${w.name}`;
  const have = new Set(data.value.workouts.filter((w) => !w.deleted).flatMap((w) => [w.id, sameAs(w)]));
  const fresh = settings.value.sample ? res?.workouts ?? [] : res?.workouts.filter((w) => !have.has(w.id) && !have.has(sameAs(w))) ?? [];
  const timed = useMemo(() => (res && !settings.value.sample ? filledIn(data.value.workouts, res.workouts) : []), [res]);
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
  /** what the doses add, and how to take it out again */
  function dosePart(x: Shots): { add: Write[]; undo: Write[]; first: string | null } {
    let ps = x.protocols;
    if (loose && Number(often)) {
      const mine = x.doses.filter((y) => y.protocolId === loose.id), last = mine.reduce((a, y) => (y.at > a ? y.at : a), '').slice(0, 10), end = sortedSteps(loose).at(-1)!, from = last > end.from ? last : end.from;
      const step = { ...end, id: from === end.from ? end.id : `${end.id}n`, from, schedule: { ...end.schedule, every: 'days' as const, n: Number(often) } };
      ps = ps.map((p) => (p.id === loose.id ? { ...p, steps: [...p.steps.filter((s) => s.from < from), step] } : p));
    }
    const own = !settings.value.sample, ids = new Set([...ps.map((p) => p.id), ...x.doses.map((y) => y.protocolId), ...x.vials.map((v) => v.protocolId)]);
    /** as it was before, or deleted when it was not here */
    const back = <T extends { id: string }>(was: T[], r: T): T => (own ? was.find((y) => y.id === r.id) : undefined) ?? { ...r, deleted: true };
    const d = data.value, isNew = (id: string) => ps.some((p) => p.id === id) && !(own && d.protocols.some((p) => p.id === id));
    const gone = { deleted: true };
    return {
      add: [...ps.map((r) => ({ c: 'protocols' as const, r })), ...x.doses.map((r) => ({ c: 'doses' as const, r })), ...x.vials.map((r) => ({ c: 'vials' as const, r })), ...x.drop.vials.map((r) => ({ c: 'vials' as const, r: { ...r, ...gone } })), ...x.drop.doses.map((r) => ({ c: 'doses' as const, r: { ...r, ...gone } })), ...x.drop.protocols.map((r) => ({ c: 'protocols' as const, r: { ...r, ...gone } }))],
      undo: [...x.vials.map((r) => ({ c: 'vials' as const, r: back(d.vials, r) })), ...x.doses.map((r) => { const o = back(d.doses, r); return { c: 'doses' as const, r: o.deleted && isNew(r.protocolId) ? { ...o, goneWith: r.protocolId } : o }; }), ...ps.map((r) => ({ c: 'protocols' as const, r: back(d.protocols, r) })), ...x.drop.vials.map((r) => ({ c: 'vials' as const, r })), ...x.drop.doses.map((r) => ({ c: 'doses' as const, r })), ...x.drop.protocols.map((r) => ({ c: 'protocols' as const, r }))],
      first: ids.size === 1 ? `protocol/${[...ids][0]}` : ids.size ? 'peptides' : null,
    };
  }
  const nDoses = shots?.doses.length ?? 0, nPlans = shots?.protocols.filter((p) => !shots.doses.some((x) => x.protocolId === p.id)).length ?? 0, nVials = shots?.vials.length ?? 0, filed = settings.value.sample ? [] : res?.filed ?? [], nDrop = shots ? shots.drop.protocols.length + shots.drop.doses.length + shots.drop.vials.length : 0, count = (k: number, one: string) => `${num(k, 0)} ${one}${k === 1 ? '' : 's'}`;
  /** everything new in the file, in words */
  const parts = [fresh.length && count(fresh.length, 'workout'), freshBody.length && count(freshBody.length, health ? 'day' : 'weigh-in'), nDoses && count(nDoses, 'dose'), nPlans && count(nPlans, 'plan'), nVials && count(nVials, 'vial'), nDrop && count(nDrop, 'correction'), filed.length && count(filed.length, 'muscle group'), timed.length && `${count(timed.length, 'workout')} filled in`].filter(Boolean) as string[];
  const total = n + nDoses + nPlans + nVials + nDrop + filed.length + timed.length, said = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0]);
  async function go() {
    setBusy(total);
    const old = new Map((settings.value.sample ? [] : data.value.body).filter((x) => !x.deleted).map((x) => [x.id, x])), d = shots && nDoses + nPlans + nVials + nDrop ? dosePart(shots) : null;
    if (!(await clear())) return;
    const untimed = data.value.workouts.filter((w) => timed.some((x) => x.id === w.id));
    const wasFiled = data.value.exercises.filter((e) => filed.some((x) => x.id === e.id));
    const usedEx = new Set(fresh.flatMap((w) => w.entries.map((e) => e.exerciseId))), exs = res?.newExercises.filter((e) => usedEx.has(e.id)) ?? [];
    if (await save([...[...exs, ...filed].map((r) => ({ c: 'exercises' as const, r })), ...[...fresh, ...timed].map((r) => ({ c: 'workouts' as const, r })), ...freshBody.map((r) => ({ c: 'body' as const, r })), ...(d?.add ?? [])])) {
      onClose(); if (onDone) onDone(); else if (d?.first && !n) show(d.first);
      toast(`${said(parts)} imported`, () => save([...wasFiled.map((r) => ({ c: 'exercises' as const, r })), ...fresh.map((r) => ({ c: 'workouts' as const, r: { ...r, deleted: true } })), ...untimed.map((r) => ({ c: 'workouts' as const, r })), ...freshBody.map((r) => ({ c: 'body' as const, r: old.get(r.id) ?? { ...r, deleted: true } })), ...(d?.undo ?? [])]));
    } else setBusy(0);
  }
  const columns = pack?.loose && cols ? pack.loose : null, pick = (c: Columns) => { setCols(c); };
  return (
    <Sheet title="Import" onClose={onClose} foot={columns ? <button type="button" class="btn" disabled={cols!.date < 0 || cols!.amount < 0} onClick={() => { const c = cols!; setCols(null); run({ file: null, doses: withColumns(columns, c) }); }}>Read the list</button> : res || shots ? <button type="button" class="btn" disabled={!total || !!busy || (!!res?.needsUnit && !unit) || (!!loose && !often)} onClick={go}>{busy ? `Importing ${num(busy, 0)}` : !total ? 'Nothing new to import' : parts.length > 2 ? 'Import all of it' : `Import ${said(parts)}`}</button> : undefined}>
      <p>Choose a file and the app works out what it is. Nothing is saved until you have seen what is in it.</p>
      {!pack && <Froms />}
      <label class={`btn wide file${pack ? ' ghost' : ''}`}><Icon n="file" />{pack ? 'Choose another file' : 'Choose a file'}<input type="file" accept={ANY_FILE} onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) void open(f); }} /></label>
      <p role="status" class="hint">{reading ? `Reading the file${seen > 5e6 ? `, ${num(seen / 1e6, 0)} MB so far` : ''}` : ''}</p>
      {err && <p class="check stop" role="alert">{err}</p>}
      {columns && <ColumnPicker rows={columns} c={cols!} set={pick} />}
      {pack?.file && (res || shots) && <p class="note"><b>From {pack.file.app}.</b> {pack.file.notes.join(' ')}</p>}
      {res?.needsUnit && <><p>The file does not say which unit its weights are in.</p><Seg label="Unit in the file" value={unit as 'lb'} onChange={(v) => { setUnit(v); run(pack!, v as 'lb' | 'kg'); }} options={[{ v: 'lb', l: 'lb' }, { v: 'kg', l: 'kg' }]} /></>}
      {which && <><p>Some dates could be read two ways, like 03/04.</p><Seg label="Dates in the file" value={order as 'dmy'} onChange={(v) => { setOrder(v); run(pack!, unit, v as 'dmy' | 'mdy'); }} options={[{ v: 'mdy', l: 'Month first' }, { v: 'dmy', l: 'Day first' }]} /></>}
      {shots && shots.doses.length > 0 && <div class="note"><p>{shots.doses.length} doses, {spanOf(shots.doses).map((x) => fmtDay(x, '1999')).join(' to ')}.</p>
        {shots.protocols.filter((p) => shots.doses.some((x) => x.protocolId === p.id)).map((p) => { const last = sortedSteps(p).at(-1)!, had = data.value.protocols.some((q) => q.id === p.id && !q.deleted) && !settings.value.sample; return <p key={p.id}><b>{p.name}</b>{had && !shots.fixed.includes(p.id) ? ': its plan now covers the doses in the file.' : `: ${sortedSteps(p).map((s) => showDose(s.amount, p.unit)).filter((s, i, all) => s !== all[i - 1]).join(', then ')}, ${last.schedule.every === 'asNeeded' ? 'with no steady rhythm, so nothing is planned' : midSchedule(last.schedule)}${shots.fixed.includes(p.id) ? '. Corrected from the last import' : ''}${p.endDate ? `. Marked as stopped on ${fmtDay(p.endDate, '1999')}` : ''}.`}</p>; })}
        {shots.joined.length > 0 && <p>Added to what is already here: {shots.joined.join(', ')}.</p>}
        {shots.odd.map((x) => <p key={x.name}>The last {x.name} dose is {showDose(x.last, x.unit)}, and the plan stays at {showDose(x.plan, x.unit)}. If you have moved to the new dose, change it on its page.</p>)}
        <p>{!pack?.file?.stack ? 'The plan is read from what you took. Look it over on the peptide’s page after this. ' : ''}No vial is charged for old doses.</p></div>}
      {shots && nPlans + nVials + shots.kept.length + shots.astray.length > 0 && <div class="note">{shots.protocols.filter((p) => !shots.doses.some((x) => x.protocolId === p.id)).map((p) => <p key={p.id}><b>{p.name}</b>: {showDose(sortedSteps(p).at(-1)!.amount, p.unit)}, {midSchedule(sortedSteps(p).at(-1)!.schedule)}{shots.fixed.includes(p.id) ? '. Corrected from the last import' : ''}{p.endDate ? `. Marked as stopped on ${fmtDay(p.endDate, '1999')}` : ''}.</p>)}{shots.kept.length > 0 && <p>You have changed {shots.kept.join(', ')} here, so {shots.kept.length === 1 ? 'that plan stays' : 'those plans stay'} as you have {shots.kept.length === 1 ? 'it' : 'them'}.</p>}{shots.astray.length > 0 && <p>Not brought from the stock, because no plan fits: {shots.astray.join(', ')}.</p>}{nVials > 0 && <p>{count(nVials, 'vial')} with what is left in {nVials === 1 ? 'it' : 'them'}. Add the use-within days on the peptide’s page.</p>}</div>}
      {shots && shots.skipped.length > 0 && <details open={!shots.doses.length}><summary>{shots.skipped.length} {shots.skipped.length === 1 ? 'row' : 'rows'} left out</summary><ul>{shots.skipped.slice(0, 30).map((x) => <li key={x.row}>Row {x.row}: {x.why}</li>)}</ul></details>}
      {shots && loose && <><p><b>{loose.name}</b> has no steady rhythm in the file. How often is it now?</p><Seg label={`How often ${loose.name} is taken now`} value={often as '7'} onChange={setOften} options={[{ v: '1', l: 'Daily' }, { v: '7', l: 'Weekly' }, { v: '0', l: 'As needed' }]} /></>}
      {(res || shots) && settings.value.sample && <p class="note">The sample data makes way for this.</p>}
      {res && res.skipped.length > 0 && res.skipped.length >= res.sets * 0.05 && res.skipped.some((x) => !/No reps|timed set/.test(x.why)) && <p class="check stop" role="alert">{res.skipped.length} rows cannot be read, so part of your history would be missing. The list below says why.</p>}
      {health && res && <fieldset class="ticks"><legend>Found in your export</legend>{([['kg', 'Weight'], ['pulse', 'Resting pulse'], ['proteinG', 'Protein'], ['waistCm', 'Waist']] as const).filter(([k]) => health.count[k]).map(([k, l]) => <label class="tick" key={k}><input type="checkbox" checked={!skip.includes(k)} onChange={(e) => pickHealth(health, e.currentTarget.checked ? skip.filter((x) => x !== k) : [...skip, k])} /><span>{l}, {num(health.count[k], 0)} {health.count[k] === 1 ? 'day' : 'days'}</span></label>)}</fieldset>}
      {res && <div class="note"><p>{res.workouts.length ? `${count(res.workouts.length, 'workout')}, ${count(res.sets, 'set')}, ${fmtDay(res.workouts[0].start, '1999')} to ${fmtDay(res.workouts.at(-1)!.start, '1999')}.` : health ? (res.body.length ? `${num(res.body.length, 0)} ${res.body.length === 1 ? 'day' : 'days'}, ${[...new Set([res.body[0].id, res.body.at(-1)!.id])].map((x) => fmtDay(x, '1999')).join(' to ')}. What you typed yourself is kept.` : 'Nothing is ticked.') : `${count(res.body.length, 'weigh-in')}.`}{res.workouts.length && res.body.length ? ` ${count(res.body.length, 'weigh-in')}.` : ''}{res.workouts.length + res.body.length > n + timed.length ? ` ${res.workouts.length + res.body.length - n - timed.length} are already here and will be left alone.` : ''}</p>
        {timed.length > 0 && <p>{count(timed.length, 'workout')} already here {timed.length === 1 ? 'gets' : 'get'} what the file knows about {timed.length === 1 ? 'it' : 'them'}: how long a block took, or that it was a deload. Nothing else in {timed.length === 1 ? 'it' : 'them'} changes.</p>}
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
const BACKUP_FILE = '.json,application/json,text/*,application/octet-stream';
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
      <label class="btn ghost wide file">Choose a backup file<input type="file" accept={BACKUP_FILE} onChange={async (e) => { const f = e.currentTarget.files?.[0]; if (!f) return; if (f.size > 100e6) { setErr('That file is over 100 MB, which is not a glpathlete backup.'); return; } const t = await f.text(); setText(t); setNeed(false); void run(t, ''); }} /></label>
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
