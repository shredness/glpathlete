import { parseCsv, toCsv } from './csv';
import { addDays, daysBetween, stampOf } from './dates';
import { compoundOf, importDoses, isDoseLog, type DoseImport } from './doselog';
import { hash, importCsv, key, readWeight, type ImportResult } from './importers';
import type { Day, Dose, DoseUnit, Exercise, Protocol, Route, Schedule, Step, Vial } from './types';
import { convert, LB } from './units';
import type { Sheet } from './xlsx';

/**
 * Files from Agon and Project Phoenix, turned into the same lists the importer already reads, so names, doubles and
 * undo work as they do for any other file.
 */
export interface Plan { name: string; amount: number; unit: DoseUnit; schedule: Schedule; /** where days on and off are counted from */ cycleFrom: Day | null; start: Day | null; end: Day | null; route: Route }
export interface Stock { key: string; plan: string; amount: number; unit: DoseUnit; left: number; waterMl: number | null; opened: Day | null; cost?: number; form: 'vial' | 'pen' }
export interface OtherFile { app: 'Agon' | 'Project Phoenix'; workouts?: string; body?: string; doses?: string; plans: Plan[]; stock: Stock[]; /** said to the person before anything is saved */ notes: string[] }

const HEAD = ['date', 'time', 'workout', 'exercise', 'set', 'weight_kg', 'reps', 'workout_note', 'kind', 'share', 'reps_left'];
type Cell = string | number | null | undefined;
type Obj = Record<string, any>;
const n = (v: unknown): number | null => { const x = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN; return Number.isFinite(x) ? x : null; };
const s = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const dayOf = (v: unknown): Day | null => /^\d{4}-\d\d-\d\d/.exec(s(v))?.[0] ?? null;
const many = (k: number, one: string) => `${k} ${one}${k === 1 ? '' : 's'}`;

/* ---------------------------------------------------------------- Agon */

const load = (lb: number) => Number((lb * LB).toFixed(4));
/** Agon stores what was moved in pounds. For a bodyweight lift that is the body with a vest, or a share of it with help. */
function agonSets(date: Day, bw: number | null, note: string, ex: Obj): Cell[][] {
  const name = s(ex.name), tool = s(ex.tool).toLowerCase(), own = ex.isBW === true || tool === 'bodyweight', mult = n(ex.mult), share = own && mult && mult > 0 && mult <= 1 ? mult : '';
  return list(ex.sets).map((x, i) => {
    const raw = n(x.rawLoad), whole = n(x.trueLbs), reps = n(x.reps);
    let kg = 0, kind = 'weight', as = name;
    if (own) {
      const more = raw !== null && bw ? raw - bw : 0;
      kind = 'bodyweight';
      if (more < -0.5) { kind = 'assisted'; as = /assist/i.test(name) ? name : `${name} (assisted)`; }
      kg = Math.abs(more) < 0.5 ? 0 : load(Math.abs(more));
    } else kg = load((tool === 'dumbbell' ? raw ?? whole : whole ?? raw) ?? 0);
    return [date, '', 'Workout', as, i + 1, kg, reps ?? '', note, kind, share, ''];
  });
}
const weightRow = (date: Day | null, bw: number | null, note: string): Cell[][] => (date && (bw || note) ? [[date, bw ? load(bw) : '', note]] : []);

const UNIT: Record<string, DoseUnit> = { mg: 'mg', mcg: 'mcg', ug: 'mcg', 'µg': 'mcg', iu: 'IU', ius: 'IU' };
/** Two amounts in grams are the only ones that need turning into something this app keeps. */
function amountOf(amount: number | null, unit: unknown): { v: number; unit: DoseUnit } | null {
  const u = s(unit).toLowerCase();
  if (amount === null || amount <= 0) return null;
  return u === 'g' ? { v: amount * 1000, unit: 'mg' } : UNIT[u] ? { v: amount, unit: UNIT[u] } : null;
}
const routeOf = (text: string, c: ReturnType<typeof compoundOf>): Route => (/nasal|spray/i.test(text) ? 'nasal' : /capsule|tablet|oral|\bcap\b/i.test(text) ? 'oral' : /cream|topical|serum/i.test(text) ? 'topical' : c?.route ?? 'injection');
const timesOf = (t: string) => (/am\s*(&|and|\/)\s*pm|twice/i.test(t) ? ['08:00', '20:00'] : /^\s*(\d{1,2}):(\d\d)\s*$/.test(t) ? [t.trim().padStart(5, '0')] : /pm|evening|night|bed/i.test(t) ? ['20:00'] : ['08:00']);

export function fromAgon(file: Obj): OtherFile {
  const t = file.tables as Obj, out: OtherFile = { app: 'Agon', plans: [], stock: [], notes: [] };
  const protocols = list(t.protocols), items = list(t.inventory_items), pOf = (id: unknown) => protocols.find((p) => p.id === id), iOf = (id: unknown) => items.find((x) => x.id === id);
  const extra = (x: Obj | undefined) => !!x && s(x.category).toLowerCase() !== '' && s(x.category).toLowerCase() !== 'peptide';

  const sets: Cell[][] = [], body = new Map<Day, Cell[]>();
  for (const w of list(t.daily_metrics)) { const d = dayOf(w.date); for (const r of weightRow(d, n(w.bw), s(w.notes))) body.set(d!, r); }
  for (const w of list(t.sessions)) {
    const d = dayOf(w.date), ex = typeof w.exercises === 'string' ? JSON.parse(w.exercises) : w.exercises;
    if (!d) continue;
    for (const e of list(ex)) sets.push(...agonSets(d, n(w.bw), s(w.notes), e));
    if (!body.get(d)?.[1]) for (const r of weightRow(d, n(w.bw), '')) body.set(d, [r[0], r[1], body.get(d)?.[2] ?? '']);
  }

  const doses: Cell[][] = [];
  let supplements = 0;
  for (const x of list(t.dose_events)) {
    const p = pOf(x.protocol_id), item = iOf(x.item_id), at = s(x.taken_at);
    if (extra(p) || (!p && extra(item))) { supplements++; continue; }
    // the substance as written, unless only the plan or the vial carries a name this app knows
    const names = [s(x.compound), s(p?.name), s(item?.name)].filter(Boolean), name = names.find((y) => compoundOf(y)) ?? names[0] ?? '';
    // a capsule is counted as one piece, and what is in it stands on the item
    const each = item && !amountOf(1, x.unit) ? amountOf(n(item.dose_strength), item.dose_strength_unit) : null, a = each ? { v: each.v * (n(x.amount) ?? 1), unit: each.unit } : amountOf(n(x.amount), x.unit);
    doses.push([at.slice(0, 10), at.slice(11, 16), name, 'taken', a ? Number(a.v.toPrecision(8)) : `${s(x.amount)} ${s(x.unit)}`.trim(), a?.unit ?? '', s(x.site), '', s(x.notes)]);
  }
  for (const p of protocols) {
    if (extra(p)) continue;
    const a = amountOf(n(p.dose_amount), p.dose_unit), name = s(p.name);
    if (!a || !name) continue;
    const every = n(p.interval_days) ?? 0, days = s(p.weekdays).split(',').filter((x) => /^\s*[0-6]\s*$/.test(x)).map(Number).sort(), on = n(p.cycle_on_days) ?? 0, off = n(p.cycle_off_days) ?? 0;
    out.plans.push({
      name, amount: Number(a.v.toPrecision(8)), unit: a.unit, start: dayOf(p.start_date), end: dayOf(p.end_date), route: routeOf(`${name} ${s(p.dose)}`, compoundOf(name)),
      schedule: { ...(every >= 2 ? { every: 'days' as const, n: every, days: [] } : days.length && days.length < 7 ? { every: 'weekdays' as const, n: 1, days } : { every: 'days' as const, n: 1, days: [] }), times: timesOf(s(p.time_of_day)), ...(on > 0 && off > 0 ? { cycle: { on, off } } : {}) },
      cycleFrom: on > 0 && off > 0 ? dayOf(p.cycle_anchor_date) ?? dayOf(p.start_date) : every >= 2 ? dayOf(p.interval_anchor_date) ?? dayOf(p.start_date) : null,
    });
  }
  let i = 0;
  for (const x of items) {
    i++;
    const p = pOf(x.protocol_id), a = amountOf(n(x.total_amount), x.unit), rest = n(x.remaining), type = s(x.item_type).toLowerCase();
    if (extra(x) || !p || !a || s(x.status) === 'empty' || rest === 0 || !/vial|pen/.test(type || 'vial')) continue;
    const scale = a.v / n(x.total_amount)!;
    out.stock.push({ key: `${i}|${s(x.name)}|${s(x.created_at)}`, plan: s(p.name), amount: a.v, unit: a.unit, left: Math.min(a.v, (rest ?? n(x.total_amount)!) * scale), waterMl: n(x.bac_water_ml), opened: s(x.status) === 'sealed' ? null : dayOf(x.opened_date), form: /pen/.test(type) ? 'pen' : 'vial', ...(n(x.cost) ? { cost: n(x.cost)! } : {}) });
  }
  if (supplements) out.notes.push(`${many(supplements, 'supplement dose')} stay behind: this app keeps peptides and medicines.`);
  return lists(out, sets, [...body.values()], doses);
}

/** The workbook Agon exports. It holds the plans as words, so a rhythm is read from the doses. */
export function fromAgonBook(book: Sheet[]): OtherFile | null {
  const rows = (name: string): Obj[] => { const x = book.find((y) => y.name === name)?.rows ?? [], h = x[0] ?? []; return x.slice(1).map((r) => Object.fromEntries(h.map((k, i) => [k.trim(), r[i] ?? '']))); };
  const log = book.find((y) => y.name === 'Log')?.rows[0] ?? [];
  if (!log.includes('True (lbs)') || !log.includes('Exercise')) return null;
  const out: OtherFile = { app: 'Agon', plans: [], stock: [], notes: [] }, sets: Cell[][] = [], body = new Map<Day, Cell[]>(), doses: Cell[][] = [];
  for (const r of rows('Daily')) { const d = dayOf(r['Date']); for (const x of weightRow(d, n(r['Bodyweight (lbs)']), s(r['Notes']))) body.set(d!, x); }
  const count = new Map<string, number>();
  for (const r of rows('Log')) {
    const d = dayOf(r['Date']), bw = n(r['Weight (lbs)']);
    if (!d || !s(r['Exercise'])) continue;
    const at = `${d}|${r['Exercise']}`, k = (count.get(at) ?? 0) + 1; count.set(at, k);
    for (const x of agonSets(d, bw, s(r['Notes']), { name: r['Exercise'], tool: r['Tool'], mult: r['Multiplier'], sets: [{ rawLoad: r['Load (lbs)'], trueLbs: r['True (lbs)'], reps: r['Reps'] }] })) { x[4] = k; sets.push(x); }
    if (!body.get(d)?.[1]) for (const x of weightRow(d, bw, '')) body.set(d, [x[0], x[1], body.get(d)?.[2] ?? '']);
  }
  const kind = new Map<string, string>([...rows('Inventory').map((r) => [s(r['Name']), s(r['Category'])] as const), ...rows('Protocols').map((r) => [s(r['Protocol Name']), s(r['Category'])] as const)].map(([a, b]) => [a, b.toLowerCase()]));
  let supplements = 0;
  for (const r of rows('Doses')) {
    if (!dayOf(r['Taken At'])) continue;
    const c = kind.get(s(r['Protocol'])) || kind.get(s(r['Item']));
    if (c && c !== 'peptide') { supplements++; continue; }
    const names = [s(r['Compound']), s(r['Protocol']), s(r['Item'])].filter(Boolean), a = amountOf(n(r['Amount']), r['Unit']);
    doses.push([s(r['Taken At']).slice(0, 10), s(r['Taken At']).slice(11, 16), names.find((y) => compoundOf(y)) ?? names[0] ?? '', 'taken', a ? a.v : `${s(r['Amount'])} ${s(r['Unit'])}`.trim(), a?.unit ?? '', '', '', s(r['Notes'])]);
  }
  if (supplements) out.notes.push(`${many(supplements, 'supplement dose')} stay behind: this app keeps peptides and medicines.`);
  out.notes.push('Agon’s full backup holds more than its workbook: the plans with their days on and off, and the open vials.');
  return lists(out, sets, [...body.values()], doses);
}
function lists(out: OtherFile, sets: Cell[][], body: Cell[][], doses: Cell[][]): OtherFile {
  if (sets.length) out.workouts = toCsv([HEAD, ...sets]);
  if (body.length) out.body = toCsv([['date', 'weight_kg', 'note'], ...body.sort((a, b) => String(a[0]).localeCompare(String(b[0])))]);
  if (doses.length) out.doses = toCsv([['date', 'time', 'peptide', 'status', 'amount', 'unit', 'site', 'reason', 'note'], ...doses]);
  return out;
}

/** The latest start of the days on, on or before this day. */
const lastStart = (from: Day, len: number, by: Day) => (from >= by ? from : addDays(from, Math.floor(daysBetween(from, by) / len) * len));
/**
 * A plan written down beats one worked out from the doses. New peptides take the schedule from the file, and one with a plan and
 * no doses yet starts today, so nothing before it counts as missed. What is already here is left as it is.
 */
export function withPlans(imp: DoseImport, file: Pick<OtherFile, 'plans' | 'stock'>, have: Protocol[], vials: Vial[], today: Day, stampMs: number): DoseImport & { vials: Vial[]; planned: string[] } {
  const same = (a: { name: string; compoundId: string | null }, name: string) => { const c = compoundOf(name); return c ? a.compoundId === c.id : key(a.name) === key(name); };
  const here = have.filter((p) => !p.deleted), planned: string[] = [], added: Protocol[] = [];
  const running = (x: Plan) => (!x.end || x.end >= today) && (!x.start || x.start <= today);
  /** one name can have several rows, one for each dose it went through; the one that runs now, or the last, is the plan */
  const best = [...file.plans].sort((a, b) => Number(running(b)) - Number(running(a)) || (b.start ?? '').localeCompare(a.start ?? '')).filter((x, i, all) => all.findIndex((y) => key(compoundOf(y.name)?.id ?? y.name) === key(compoundOf(x.name)?.id ?? x.name)) === i);
  const fit = (steps: Step[], x: Plan, unit: DoseUnit): Step[] => {
    const last = steps.at(-1)!, prev = steps.at(-2), len = x.schedule.cycle ? x.schedule.cycle.on + x.schedule.cycle.off : x.schedule.every === 'days' ? x.schedule.n : 1, amount = convert(x.amount, x.unit, unit) ?? last.amount;
    const now: Step = { ...last, schedule: x.schedule };
    if (!x.cycleFrom || len < 2) return [...steps.slice(0, -1), now];
    // counting starts at a beginning: the last one before this dose, or the first after it where another dose came before
    let from = lastStart(x.cycleFrom, len, last.from);
    if (prev && from <= prev.from) from = addDays(from, len);
    if (from > today) return [...steps.slice(0, -1), { ...now, schedule: { ...x.schedule, cycle: undefined } }];
    return from <= last.from ? [...steps.slice(0, -1), { ...now, from, newCycle: true }] : [...steps, { ...now, id: `${last.id}c`, from, amount, newCycle: true }];
  };
  const protocols = imp.protocols.map((p) => {
    if (here.some((q) => q.id === p.id)) return p;
    const x = best.find((y) => same(p, y.name));
    if (!x) return p;
    planned.push(p.name);
    const steps = running(x) ? fit(p.steps, x, p.unit) : p.steps;
    return { ...p, steps, route: x.route, endDate: x.end && x.end < today ? (p.endDate && p.endDate > x.end ? p.endDate : x.end) : running(x) ? null : p.endDate };
  });
  for (const x of best) {
    if (!running(x) || protocols.some((p) => same(p, x.name)) || here.some((p) => same(p, x.name)) || imp.joined.some((j) => same({ name: j, compoundId: compoundOf(j)?.id ?? null }, x.name))) continue;
    const c = compoundOf(x.name), id = `imp-${hash(c?.id ?? key(x.name))}`, step: Step = { id: `s${hash(id)}`, from: today, amount: x.amount, schedule: x.schedule };
    const len = x.schedule.cycle ? x.schedule.cycle.on + x.schedule.cycle.off : x.schedule.every === 'days' ? x.schedule.n : 1;
    // the count of days goes on from where it was, and a pause up to yesterday keeps the time before today out of it
    const from = x.cycleFrom && len > 1 && x.cycleFrom < today ? lastStart(x.cycleFrom, len, today) : today;
    added.push({ id, updatedAt: stampMs, name: c?.name ?? x.name.slice(0, 80), compoundId: c?.id ?? null, route: x.route, unit: x.unit, steps: [{ ...step, from }], endDate: x.end, color: (here.length + protocols.length + added.length) % 6, ...(from < today ? { pauses: [{ from, to: addDays(today, -1) }] } : {}) });
  }
  const all = [...here, ...protocols, ...added], stock: Vial[] = [];
  for (const x of file.stock) {
    const p = all.find((q) => same(q, x.plan)), id = `imp-${hash(x.key)}`;
    if (!p || vials.some((v) => v.id === id) || convert(1, x.unit, p.unit) === null) continue;
    stock.push({ id, updatedAt: stampMs, protocolId: p.id, amount: x.amount, unit: x.unit, waterMl: x.opened && x.waterMl ? x.waterMl : null, mixedOn: x.opened, useWithinDays: null, lost: Number((x.amount - x.left).toPrecision(8)), addedOn: today, ...(x.cost ? { cost: x.cost } : {}), ...(x.form === 'pen' ? { pen: 'dial' as const } : {}) });
  }
  return { ...imp, protocols: [...protocols, ...added], vials: stock, planned };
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
  const out: OtherFile = { app: 'Project Phoenix', plans: [], stock: [], notes: ['Weights are both cables together. Warm-up reps are left out.'] };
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
  const out: OtherFile = { app: 'Project Phoenix', plans: [], stock: [], notes: [] };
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
const packOf = (file: OtherFile): Pack => ({ file, workouts: file.workouts, body: file.body, doses: file.doses });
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
export type Shots = DoseImport & { vials: Vial[]; planned: string[] };
export function openPack(p: Pack, here: Here, unit: 'lb' | 'kg', order?: 'dmy' | 'mdy'): { res: ImportResult | null; shots: Shots | null } {
  let res = p.workouts ? importCsv(p.workouts, unit, here.exercises, here.stampMs) : null;
  if (p.body) { const b = importCsv(p.body, unit, here.exercises, here.stampMs); res = res ? { ...res, body: b.body, skipped: [...res.skipped, ...b.skipped], needsUnit: res.needsUnit || b.needsUnit } : b; }
  if (res && p.file) for (const w of res.workouts) { w.source = p.file.app; if (p.file.app === 'Project Phoenix') w.id = phoenixId(w.start); }
  const plans = !!p.file && p.file.plans.length + p.file.stock.length > 0;
  if (!p.doses && !plans) return { res, shots: null };
  const got: DoseImport = p.doses ? importDoses(p.doses, here.protocols, here.doses, here.today, here.stampMs, order) : { protocols: [], doses: [], joined: [], odd: [], skipped: [] };
  return { res, shots: withPlans(got, p.file ?? { plans: [], stock: [] }, here.protocols, here.vials, here.today, here.stampMs) };
}
