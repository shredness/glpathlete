import { parseCsv, toCsv } from './csv';
import { dayOf, mergeStack, n, readStack, s, type Merged, type Stack } from './agonstack';
import { stampOf } from './dates';
import { importDoses, isDoseLog } from './doselog';
import { hash, importCsv, key, readWeight, type ImportResult } from './importers';
import type { Day, Dose, DoseUnit, Exercise, Protocol, Vial } from './types';
import { LB } from './units';
import { BLOCK_MINS } from './strength';
import type { Sheet } from './xlsx';

/**
 * Files from Agon and Project Phoenix, turned into the same lists the importer already reads, so names, doubles and
 * undo work as they do for any other file.
 */
export interface OtherFile { app: 'Agon' | 'Project Phoenix'; workouts?: string; body?: string; stack?: Stack; /** said to the person before anything is saved */ notes: string[] }

const HEAD = ['date', 'time', 'workout', 'exercise', 'set', 'weight_kg', 'reps', 'workout_note', 'kind', 'share', 'reps_left', 'part', 'minutes_in_all', 'easy'];
type Cell = string | number | null | undefined;
type Obj = Record<string, any>;
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const many = (k: number, one: string) => `${k} ${one}${k === 1 ? '' : 's'}`;

/* ---------------------------------------------------------------- Agon */

const load = (lb: number) => Number((lb * LB).toFixed(4));
/** Agon gives every set a length and fills one in when none is typed, so a short one is no measurement. Only long blocks keep theirs. */
const isBlock = (mins: unknown) => (n(mins) ?? 0) > BLOCK_MINS;
/** Agon stores what was moved in pounds. For a bodyweight lift that is the body with a vest, or a share of it with help. */
function agonSets(date: Day, bw: number | null, note: string, ex: Obj, part = ''): Cell[][] {
  const name = s(ex.name), tool = s(ex.tool).toLowerCase(), own = ex.isBW === true || tool === 'bodyweight', mult = n(ex.mult), share = own && mult && mult > 0 && mult <= 1 ? mult : '', blocks = list(ex.sets).every((x) => isBlock(x.time));
  return list(ex.sets).map((x, i) => {
    const raw = n(x.rawLoad), whole = n(x.trueLbs), reps = n(x.reps);
    let kg = 0, kind = 'weight', as = name;
    if (own) {
      const more = raw !== null && bw ? raw - bw : 0;
      kind = 'bodyweight';
      if (more < -0.5) { kind = 'assisted'; as = /assist/i.test(name) ? name : `${name} (assisted)`; }
      kg = Math.abs(more) < 0.5 ? 0 : load(Math.abs(more));
    } else kg = load((tool === 'dumbbell' ? raw ?? whole : whole ?? raw) ?? 0);
    return [date, '', 'Workout', as, i + 1, kg, reps ?? '', note, kind, share, '', part, blocks ? n(x.time)! : ''];
  });
}
/** The muscles on a lift, the one it is done for first. */
const muscles = (v: unknown): string => { const xs = typeof v === 'string' ? (() => { try { return JSON.parse(v); } catch { return []; } })() : v; return Array.isArray(xs) ? xs.map(s).filter(Boolean).join('/') : ''; };
const weightRow = (date: Day | null, bw: number | null, note: string): Cell[][] => (date && (bw || note) ? [[date, bw ? load(bw) : '', note]] : []);

/** Days inside a Deload phase. Where one phase ends on the day the next begins, that day belongs to the next. */
function deloads(phases: { type: unknown; from: Day | null; to: Day | null }[]): (d: Day) => boolean {
  const xs = phases.filter((p) => p.from).sort((a, b) => a.from!.localeCompare(b.from!));
  return (d) => /^deload$/i.test(s(xs.findLast((p) => p.from! <= d && (!p.to || p.to >= d))?.type));
}
const DELOAD = (k: number) => `${many(k, 'workout')} fell in a Deload phase and ${k === 1 ? 'is' : 'are'} marked easy, so ${k === 1 ? 'it is' : 'they are'} kept out of strength and volume.`;
export function fromAgon(file: Obj): OtherFile {
  const t = file.tables as Obj, out: OtherFile = { app: 'Agon', notes: [] };

  const light = deloads(list(t.phases).map((p) => ({ type: p.phase_type, from: dayOf(p.start_date), to: dayOf(p.end_date) }))), easy = new Set<Day>();
  const parts = new Map(list(t.exercises).map((x) => [s(x.name), muscles(x.muscles)]));
  const sets: Cell[][] = [], body = new Map<Day, Cell[]>();
  for (const w of list(t.daily_metrics)) { const d = dayOf(w.date); for (const r of weightRow(d, n(w.bw), s(w.notes))) body.set(d!, r); }
  for (const w of list(t.sessions)) {
    const d = dayOf(w.date), ex = typeof w.exercises === 'string' ? JSON.parse(w.exercises) : w.exercises;
    if (!d) continue;
    const off = light(d);
    if (off && list(ex).length) easy.add(d);
    for (const e of list(ex)) sets.push(...agonSets(d, n(w.bw), s(w.notes), e, parts.get(s(e.name))).map((x) => [...x, off ? 'deload' : '']));
    if (!body.get(d)?.[1]) for (const r of weightRow(d, n(w.bw), '')) body.set(d, [r[0], r[1], body.get(d)?.[2] ?? '']);
  }

  if (easy.size) out.notes.push(DELOAD(easy.size));
  return lists(out, sets, [...body.values()], readStack(list(t.protocols), list(t.inventory_items), list(t.dose_events)));
}

/** The workbook Agon exports. It holds the days as words, and the plans and items by name. */
export function fromAgonBook(book: Sheet[]): OtherFile | null {
  const rows = (name: string): Obj[] => { const x = book.find((y) => y.name === name)?.rows ?? [], h = x[0] ?? []; return x.slice(1).map((r) => Object.fromEntries(h.map((k, i) => [k.trim(), r[i] ?? '']))); };
  const log = book.find((y) => y.name === 'Log')?.rows[0] ?? [];
  if (!log.includes('True (lbs)') || !log.includes('Exercise')) return null;
  const out: OtherFile = { app: 'Agon', notes: [] }, sets: Cell[][] = [], body = new Map<Day, Cell[]>();
  for (const r of rows('Daily')) { const d = dayOf(r['Date']); for (const x of weightRow(d, n(r['Bodyweight (lbs)']), s(r['Notes']))) body.set(d!, x); }
  const count = new Map<string, number>(), parts = new Map(rows('ExerciseBank').map((x) => [s(x['Name']), muscles(s(x['Muscle Group']).split('/'))]));
  // each row stands alone here, so a lift with short sets beside a long one is found first
  const light = deloads(rows('Phases').map((p) => ({ type: p['Phase'], from: dayOf(p['Start Date']), to: dayOf(p['End Date']) }))), easy = new Set<Day>();
  const short = new Set(rows('Log').filter((r) => !isBlock(r['Time (min)'])).map((r) => `${dayOf(r['Date'])}|${r['Exercise']}`));
  for (const r of rows('Log')) {
    const d = dayOf(r['Date']), bw = n(r['Weight (lbs)']);
    if (!d || !s(r['Exercise'])) continue;
    const at = `${d}|${r['Exercise']}`, k = (count.get(at) ?? 0) + 1; count.set(at, k);
    for (const x of agonSets(d, bw, s(r['Notes']), { name: r['Exercise'], tool: r['Tool'], mult: r['Multiplier'], sets: [{ rawLoad: r['Load (lbs)'], trueLbs: r['True (lbs)'], reps: r['Reps'], time: short.has(at) ? '' : r['Time (min)'] }] }, parts.get(s(r['Exercise'])))) { x[4] = k; if (light(d)) easy.add(d); sets.push([...x, light(d) ? 'deload' : '']); }
    if (!body.get(d)?.[1]) for (const x of weightRow(d, bw, '')) body.set(d, [x[0], x[1], body.get(d)?.[2] ?? '']);
  }
  if (easy.size) out.notes.push(DELOAD(easy.size));
  const plans = rows('Protocols').filter((r) => s(r['Protocol Name'])).map((r, i) => { const m = /^\s*([\d.]+)\s*([a-zµ]+)/i.exec(s(r['Dose'])); return { id: i + 1, name: r['Protocol Name'], category: r['Category'], dose: r['Dose'], dose_amount: m?.[1], dose_unit: m?.[2], frequency: r['Frequency'], start_date: r['Start Date'], end_date: r['End Date'], cycle_on_days: r['Cycle On (days)'], cycle_off_days: r['Cycle Off (days)'], cycle_anchor_date: r['Cycle Anchor'], interval_days: r['Every N Days'], interval_anchor_date: r['Interval Anchor'] }; });
  // several rows can share a name, so the one that ran that day is meant
  const planId = (name: unknown, day: Day | null) => { const xs = plans.filter((p) => s(p.name) === s(name)); return (xs.find((p) => !!day && (!s(p.start_date) || s(p.start_date) <= day) && (!s(p.end_date) || s(p.end_date) > day)) ?? xs[0])?.id ?? null; };
  const items = rows('Inventory').filter((r) => s(r['Name'])).map((r, i) => ({ id: i + 1, name: r['Name'], item_type: r['Type'], category: r['Category'], protocol_id: planId(r['Linked Protocol'], '9999-01-01'), total_amount: r['Total'], remaining: r['Remaining'], per_dose: r['Per Dose'], unit: r['Unit'], dose_strength: r['Dose Strength'], dose_strength_unit: r['Dose Strength Unit'], status: r['Status'] }));
  const events = rows('Doses').filter((r) => dayOf(r['Taken At'])).map((r) => ({ taken_at: r['Taken At'], protocol_id: planId(r['Protocol'], dayOf(r['Taken At'])), item_id: items.find((x) => s(x.name) === s(r['Item']))?.id ?? null, compound: r['Compound'], amount: r['Amount'], unit: r['Unit'], notes: r['Notes'] }));
  out.notes.push('Agon’s full backup holds a little more than its workbook: injection sites, water in each vial and which rows are one peptide.');
  return lists(out, sets, [...body.values()], readStack(plans, items, events));
}
function lists(out: OtherFile, sets: Cell[][], body: Cell[][], stack: Stack): OtherFile {
  if (sets.length) out.workouts = toCsv([HEAD, ...sets]);
  if (body.length) out.body = toCsv([['date', 'weight_kg', 'note'], ...body.sort((a, b) => String(a[0]).localeCompare(String(b[0])))]);
  return { ...out, stack, notes: [...stack.notes, ...out.notes] };
}

/* ---------------------------------------------------------------- Project Phoenix */

const GAP_MS = 45 * 60_000;
interface PSet { at: number; name: string; routine: string; kg: number | string | null; reps: number; rpe: number | null }
/** Phoenix keeps every set on its own, with its own time. Sets with under 45 minutes between them are one workout. */
function sessionsOf<T extends { at: number; routine: string }>(sets: T[]): { start: number; name: string; sets: T[] }[] {
  const out: { start: number; name: string; sets: T[] }[] = [];
  let last = -Infinity;
  for (const x of [...sets].sort((a, b) => a.at - b.at)) {
    if (x.at - last > GAP_MS) out.push({ start: x.at, name: '', sets: [] });
    out.at(-1)!.sets.push(x); last = x.at;
  }
  for (const w of out) w.name = w.sets.find((x) => x.routine)?.routine ?? 'Phoenix workout';
  return out;
}
/** Echo has no set weight: the load is the highest force measured. That is not a weight on a bar, so it is a lift of its own. */
const liftName = (name: string, mode: string) => (name && /echo/i.test(mode) ? `${name} (Echo)` : name);
export function fromPhoenix(file: Obj): OtherFile {
  const all = list(file.data?.workoutSessions ?? file.workoutSessions), sets: PSet[] = [];
  let unmeasured = 0, echo = 0;
  for (const x of all) {
    const at = n(x.timestamp), mode = s(x.mode), isEcho = /echo/i.test(mode), work = n(x.workingReps) ?? 0, whole = n(x.totalReps) ?? 0;
    if (at === null) continue;
    const one = isEcho ? n(x.heaviestLiftKg) : n(x.weightPerCableKg), reps = work > 0 ? work : whole;
    if (isEcho) { if (!one || one <= 0) { unmeasured++; continue; } echo++; }
    // an older entry without a count was made with both cables
    const rpe = n(x.rpe);
    sets.push({ at, name: liftName(s(x.exerciseName), mode), routine: s(x.routineName), kg: one === null ? '' : Number((one * (n(x.cableCount) || 2)).toFixed(4)), reps, rpe: rpe !== null && rpe >= 5 && rpe <= 10 ? rpe : null });
  }
  const rows: Cell[][] = [];
  for (const w of sessionsOf(sets)) { const at = stampOf(new Date(w.start)); w.sets.forEach((x, i) => rows.push([at.slice(0, 10), at.slice(11), w.name, x.name, i + 1, x.kg, x.reps, '', 'weight', '', x.rpe === null ? '' : 10 - x.rpe])); }
  const out: OtherFile = { app: 'Project Phoenix', notes: ['Weights are both cables together. Warm-up reps are left out.'] };
  if (echo) out.notes.push(ECHO);
  if (unmeasured) out.notes.push(`${many(unmeasured, 'Echo set')} had no load measured, so there is nothing to bring.`);
  if (rows.length) out.workouts = toCsv([HEAD, ...rows]);
  return out;
}
const ECHO = 'Echo sets carry the highest force measured, not a set weight, so each is kept as a lift of its own.';
const local = (d: string) => { const m = /^(\d{4}-\d\d-\d\d)[T ]?(\d\d:\d\d)?(:\d\d)?/.exec(d.trim()); return m ? new Date(`${m[1]}T${m[2] ?? '12:00'}${m[3] ?? ''}`).getTime() : NaN; };

/** Phoenix's own history list, and the list it writes for Strong, where every set has a time of its own. Null for any other list. */
export function fromPhoenixCsv(text: string): OtherFile | null {
  const rows = parseCsv(text), h = (rows[0] ?? []).map(key), at = (x: string) => h.indexOf(x);
  if (rows.length < 2) return null;
  const out: OtherFile = { app: 'Project Phoenix', notes: [] };
  const wCol = h.findIndex((x) => /^weight(_|$)/.test(x));
  if (at('date') >= 0 && at('exercise') >= 0 && at('mode') >= 0 && at('progression') >= 0 && wCol >= 0) {
    const get = (r: string[], c: string) => (at(c) >= 0 ? r[at(c)] ?? '' : ''), headUnit = /kg/.test(h[wCol]) ? 'kg' : /lb/.test(h[wCol]) ? 'lb' : '';
    let echo = false;
    const sets = rows.slice(1).map((r) => {
      const w = readWeight(r[wCol] ?? ''), work = n(get(r, 'working_reps')) ?? 0, whole = n(get(r, 'total_reps')) ?? 0, name = get(r, 'exercise').trim();
      if (/echo/i.test(get(r, 'mode'))) echo = true;
      return { at: local(`${get(r, 'date')} ${get(r, 'time')}`), routine: '', name: liftName(name === 'Unknown' ? '' : name, get(r, 'mode')), kg: w && w.v > 0 ? w.v * 2 : r[wCol] ?? '', unit: w?.unit ?? headUnit, reps: work > 0 ? work : whole > 0 ? whole : at('reps') >= 0 ? get(r, 'reps') : 0 };
    }).filter((x) => Number.isFinite(x.at));
    const unit = sets.some((x) => x.unit);
    const body: Cell[][] = sessionsOf(sets).flatMap((w) => w.sets.map((x, i) => [stampOf(new Date(w.start)).replace('T', ' '), w.name, x.name, i + 1, x.kg, x.reps, ...(unit ? [x.unit] : [])]));
    out.workouts = toCsv([['Date', 'Workout Name', 'Exercise Name', 'Set Order', 'Weight', 'Reps', ...(unit ? ['Weight Unit'] : [])], ...body]);
    out.notes.push('This list has the weight on one cable, so each is doubled for the two. If you also do one-cable lifts, use Phoenix’s backup file instead: it says how many cables each set used.');
    if (echo) out.notes.push(ECHO);
    return out;
  }
  if (h.join() !== 'date,workout_name,duration,exercise_name,set_order,weight,reps,distance,seconds,notes,workout_notes') return null;
  // in a list from Strong itself, all sets of a workout share one time
  const seen = new Map<string, string>(), body = rows.slice(1);
  const loose = body.some((r) => { const k = `${r[0].slice(0, 10)}|${r[1]}|${r[3]}`, was = seen.get(k); seen.set(k, r[0]); return Number(r[4]) > 1 && was !== undefined && was !== r[0]; }) || body.every((r) => r[1] === r[3]);
  if (!loose) return null;
  const sets = body.map((r) => ({ at: local(r[0]), routine: r[1] === r[3] ? '' : r[1], r })).filter((x) => Number.isFinite(x.at));
  out.workouts = toCsv([rows[0], ...sessionsOf(sets).flatMap((w) => w.sets.map(({ r }) => [stampOf(new Date(w.start)).replace('T', ' '), w.name, ...r.slice(2)]))]);
  return out;
}

/** What a JSON file is from. Null when it is neither. */
export function readOther(text: string): OtherFile | null {
  let f: Obj;
  try { f = JSON.parse(text); } catch { return null; }
  if (!f || typeof f !== 'object') return null;
  if (f.format === 'agon-backup' && f.tables && typeof f.tables === 'object') return fromAgon(f);
  return Array.isArray(f.data?.workoutSessions) || Array.isArray(f.workoutSessions) ? fromPhoenix(f) : null;
}
/** The workouts of one Phoenix file and another are the same when they began at the same minute, whatever the file called them. */
export const phoenixId = (start: string) => `phx-${hash(start)}`;

/* ---------------------------------------------------------------- any file */

const isLifts = (rows: string[][]) => { const h = (rows[0] ?? []).map(key); return h.includes('reps') && h.some((x) => /^exercise(_|$)/.test(x)); };
const isWeights = (rows: string[][]) => { const h = (rows[0] ?? []).map(key); return h.some((x) => /^(date|day|time|timestamp)/.test(x)) && h.some((x) => /^(body_?)?(weight|mass)(_|$)/.test(x)); };
/** Some lists begin with a title or a line about the app. The headings are the first row that reads like some. */
function fromHead(rows: string[][]): string[][] {
  const i = rows.slice(0, 12).findIndex((_, k) => { const x = rows.slice(k, k + 2); return isDoseLog(x) || isLifts(x) || isWeights(x); });
  return i > 0 ? rows.slice(i) : rows;
}
/** What one file holds, as lists. `loose` is a list whose columns say nothing this app knows, for the person to point at. */
export interface Pack { file: OtherFile | null; /** a backup of this app, which has a door of its own */ mine?: boolean; workouts?: string; body?: string; doses?: string; loose?: string[][] }
const packOf = (file: OtherFile): Pack => ({ file, workouts: file.workouts, body: file.body, doses: file.stack?.doses });
export function readText(text: string): Pack {
  if (/^\uFEFF?\s*[{[]/.test(text.slice(0, 200))) { const f = readOther(text); return f ? packOf(f) : { file: null, mine: /"app"\s*:\s*"glpathlete/.test(text.slice(0, 200)) }; }
  const p = fromPhoenixCsv(text);
  if (p) return packOf(p);
  const all = parseCsv(text), rows = fromHead(all), t = rows === all ? text : toCsv(rows);
  return isDoseLog(rows) ? { file: null, doses: t } : isLifts(rows) || isWeights(rows) || importCsv(t, 'kg', [], 0).kind !== 'unknown' ? { file: null, workouts: t } : { file: null, ...(rows.length > 1 && rows[0].length > 1 ? { loose: rows } : {}) };
}
/** Several lists in one file: the sheets of a workbook, or the CSV files in a zip. */
export function readSheets(book: Sheet[]): Pack {
  const agon = fromAgonBook(book);
  if (agon) return packOf(agon);
  const out: Pack = { file: null }, take = (test: (r: string[][]) => boolean) => { const x = book.map((y) => fromHead(y.rows)).find((r) => r.length > 1 && test(r)); return x ? toCsv(x) : undefined; };
  out.doses = take(isDoseLog); out.workouts = take(isLifts);
  const w = take((r) => isWeights(r) && !isLifts(r) && !isDoseLog(r));
  if (out.workouts) out.body = w; else out.workouts = w;
  if (!out.doses && !out.workouts) { const rows = [...book].map((x) => x.rows).sort((a, b) => b.length - a.length)[0] ?? []; if (rows.length > 1 && rows[0].length > 1) out.loose = rows; }
  return out;
}
export interface Columns { date: number; time: number; name: number; amount: number; unit: number; /** when no column has it */ all: DoseUnit | '' }
/** A guess at which column is which, for the person to put right. -1 is none. */
export function guessColumns(rows: string[][]): Columns {
  const h = rows[0].map(key), share = (i: number, re: RegExp) => { const xs = rows.slice(1, 40).map((r) => (r[i] ?? '').trim()).filter(Boolean); return xs.length ? xs.filter((x) => re.test(x)).length / xs.length : 0; };
  const pick = (re: RegExp, looks: RegExp, not: number[]) => { const a = h.findIndex((x, i) => re.test(x) && !not.includes(i)); return a >= 0 ? a : h.findIndex((_, i) => !not.includes(i) && share(i, looks) > 0.8); };
  const date = pick(/date|day|when/, /\d{4}|\d[/.-]\d+[/.-]\d|[a-z]{3} \d/i, []), amount = pick(/dose|dosage|amount|quantity|strength|taken/, /^[\d.,]+\s*(mg|mcg|ug|µg|iu)?$/i, [date]), unit = pick(/unit/, /^(mg|mcg|ug|µg|iu)$/i, [date, amount]);
  return { date, time: h.findIndex((x, i) => i !== date && /^(time|clock)/.test(x)), amount, unit, name: pick(/name|peptide|compound|medic|product|substance|protocol|title/, /^[a-z][^\d]*/i, [date, amount, unit]), all: '' };
}
export const withColumns = (rows: string[][], c: Columns) => toCsv([['date', 'time', 'peptide', 'dose', 'unit'], ...rows.slice(1).map((r) => [c.date, c.time, c.name, c.amount, c.unit].map((i, k) => (i >= 0 ? r[i] ?? '' : k === 4 ? c.all : '')))]);

export interface Here { exercises: Exercise[]; protocols: Protocol[]; doses: Dose[]; vials: Vial[]; today: Day; stampMs: number }
export type Shots = Merged;
export function openPack(p: Pack, here: Here, unit: 'lb' | 'kg', order?: 'dmy' | 'mdy'): { res: ImportResult | null; shots: Shots | null } {
  let res = p.workouts ? importCsv(p.workouts, unit, here.exercises, here.stampMs) : null;
  if (p.body) { const b = importCsv(p.body, unit, here.exercises, here.stampMs); res = res ? { ...res, body: b.body, skipped: [...res.skipped, ...b.skipped], needsUnit: res.needsUnit || b.needsUnit } : b; }
  if (res && p.file) for (const w of res.workouts) { w.source = p.file.app; if (p.file.app === 'Project Phoenix') w.id = phoenixId(w.start); }
  const stack = p.file?.stack;
  if (stack && stack.tracks.length + stack.stock.length + (stack.doses ? 1 : 0)) return { res, shots: mergeStack(stack, here.protocols, here.doses, here.vials, here.today, here.stampMs, order) };
  return { res, shots: p.doses ? { ...importDoses(p.doses, here.protocols, here.doses, here.today, here.stampMs, order), vials: [], fixed: [], kept: [], astray: [], drop: { protocols: [], doses: [], vials: [] } } : null };
}
