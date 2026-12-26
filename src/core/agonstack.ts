import { toCsv } from './csv';
import { addDays, daysBetween } from './dates';
import { compoundOf, importDoses, rhythm, type DoseImport } from './doselog';
import { hash, key } from './importers';
import { slots } from './schedule';
import type { Day, Dose, DoseUnit, Protocol, Route, Schedule, Step, Vial } from './types';
import { convert } from './units';

/**
 * The plans, doses and stock of Agon. There, one peptide can be several rows (a new row for each run, or two that take turns), an
 * item of stock can be many vials, and days on and off are counted from a date of their own. Here a peptide is one plan with steps.
 */
type Obj = Record<string, any>;
type Mass = { v: number; unit: DoseUnit };
/** One row of Agon's plans: what was planned from one day to another. */
interface Run { id: unknown; name: string; from: Day | null; last: Day | null; amount: Mass | null; schedule: Schedule | null }
interface Took { at: string; v: number; unit: DoseUnit }
export interface Track { k: string; first: boolean; name: string; compoundId: string | null; route: Route; unit: DoseUnit; roots: string[]; runs: Run[]; took: Took[] }
export interface Stock { key: string; k: string | null; name: string; amount: number; unit: DoseUnit; each?: number; /** full ones */ whole: number; /** left in the one that is open */ part: number; opened: Day | null; waterMl: number | null; cost?: number; pen?: boolean; route: Route; dose: Mass | null }
export interface Stack { tracks: Track[]; stock: Stock[]; doses?: string; notes: string[] }

export const n = (v: unknown): number | null => { const x = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN; return Number.isFinite(x) ? x : null; };
export const s = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
export const dayOf = (v: unknown): Day | null => /^\d{4}-\d\d-\d\d/.exec(s(v))?.[0] ?? null;
const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0]);
const tidy = (v: number) => Number(v.toPrecision(8));

const UNIT: Record<string, DoseUnit> = { mg: 'mg', mcg: 'mcg', ug: 'mcg', 'µg': 'mcg', iu: 'IU', ius: 'IU' };
/** Grams are the only mass that needs turning into something this app keeps. Pieces have no mass of their own. */
function massOf(v: number | null, unit: unknown): Mass | null {
  const u = s(unit).toLowerCase();
  return v === null || v <= 0 ? null : u === 'g' ? { v: v * 1000, unit: 'mg' } : UNIT[u] ? { v, unit: UNIT[u] } : null;
}
const inText = (t: string) => { const m = /([\d.]+)\s*(mg|mcg|µg|ug|iu|g)\b/i.exec(t); return m ? massOf(Number(m[1]), m[2]) : null; };
/** The name without its strength or what is in it, so "KLOW 80mg" and "KLOW" are one thing. */
export const rootOf = (name: string) => key(name.replace(/\(.*?\)/g, ' ').replace(/[\d.,]+\s*(mg|mcg|µg|ug|iu|ml|g|units?|u)\b/gi, ' ').trim()) || key(name);
const nameKey = (name: string) => compoundOf(name)?.id ?? rootOf(name);
/** Agon starts every item as a vial, so one counted in capsules says more about itself in its unit. */
const kindOf = (x: Obj) => (/^(caps?(ules?)?|tab(let)?s?|pills?|softgels?)$/i.test(s(x.unit)) ? 'capsule' : s(x.item_type).toLowerCase());
const routeOf = (text: string, c: ReturnType<typeof compoundOf>): Route => (/nasal|spray/i.test(text) ? 'nasal' : /capsule|tablet|oral|\bcaps?\b/i.test(text) ? 'oral' : /cream|topical|serum/i.test(text) ? 'topical' : c?.route ?? 'injection');
const timesOf = (t: string) => (/am\s*(&|and|\/|,)\s*pm|twice a day/i.test(t) ? ['08:00', '20:00'] : /^\s*(\d{1,2}):(\d\d)\s*$/.test(t) ? [t.trim().padStart(5, '0')] : /pm\b|evening|night|bed/i.test(t) ? ['20:00'] : ['08:00']);

const NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
/** Days written as words: "AM, Sun-Thu (4wk on / 2wk off)". 'log' when only the doses can say. */
export function wordDays(text: string): Pick<Schedule, 'every' | 'n' | 'days'> | 'log' {
  const t = text.toLowerCase().replace(/\(.*?\)/g, ' '), each = (k: number) => ({ every: 'days' as const, n: k, days: [] });
  const gap = /every\s+(\d+)\s*(?:st|nd|rd|th)?\s*days?/.exec(t);
  if (gap) return each(Math.max(1, Number(gap[1])));
  if (/every other day|\beod\b/.test(t)) return each(2);
  const on = new Set<number>(), D = '(sun|mon|tue|wed|thu|fri|sat)[a-z]*';
  const rest = t.replace(new RegExp(`\\b${D}\\s*(?:-|–|to)\\s*${D}\\b`, 'g'), (_, a, b) => { for (let i = NAMES.indexOf(a); ; i = (i + 1) % 7) { on.add(i); if (i === NAMES.indexOf(b)) break; } return ' '; });
  for (const m of rest.matchAll(new RegExp(`\\b${D}\\b`, 'g'))) on.add(NAMES.indexOf(m[1]));
  if (on.size) return on.size > 6 ? each(1) : { every: 'weekdays', n: 1, days: [...on].sort() };
  if (/\b(once a|once per|1x?\s*(\/|a|per)?)\s*(week|wk)|\bweekly\b/.test(t) && !/twice|[2-9]\s*x|bi-?weekly/.test(t)) return each(7);
  return /week|wk\b|needed|prn/.test(t) ? 'log' : each(1);
}
/** Agon's own rule: every so many days wins over weekdays, no weekdays is daily, and days on and off count only with a date to count from. */
function scheduleOf(p: Obj): Schedule | null {
  const gap = n(p.interval_days) ?? 0, days = s(p.weekdays).split(',').filter((x) => /^\s*[0-6]\s*$/.test(x)).map(Number).sort(), on = n(p.cycle_on_days) ?? 0, off = n(p.cycle_off_days) ?? 0, from = dayOf(p.interval_anchor_date) ?? dayOf(p.start_date), anchor = dayOf(p.cycle_anchor_date);
  const base = gap >= 2 ? { every: 'days' as const, n: gap, days: [], ...(from ? { from } : {}) } : days.length ? (days.length < 7 ? { every: 'weekdays' as const, n: 1, days } : { every: 'days' as const, n: 1, days: [] }) : wordDays(s(p.frequency));
  if (base === 'log') return null;
  return { ...base, times: timesOf(s(p.time_of_day) || s(p.frequency)), ...(on > 0 && off > 0 && anchor ? { cycle: { on, off, from: anchor } } : {}) };
}
const FAR: Day = '9999-12-31';
const inRun = (r: Run, d: Day) => (r.from ?? '') <= d && d <= (r.last ?? FAR);

export function readStack(plans: Obj[], items: Obj[], events: Obj[]): Stack {
  const out: Stack = { tracks: [], stock: [], notes: [] };
  const extra = (x: Obj | undefined) => !!x && s(x.category) !== '' && s(x.category).toLowerCase() !== 'peptide';
  const by = new Map(plans.map((p) => [p.id, p])), itemBy = new Map(items.map((x) => [x.id, x]));
  const live = plans.filter((p) => !extra(p) && s(p.name)), famOf = (p: Obj) => (s(p.family) ? `f:${s(p.family).toLowerCase()}` : `n:${nameKey(s(p.name))}|${routeFor(p)}`);
  function routeFor(p: Obj): Route {
    const mine = items.filter((x) => x.protocol_id === p.id && s(x.item_type)), kinds = mine.map(kindOf);
    return routeOf(`${s(p.name)} ${s(p.dose)} ${s(p.dose_unit)} ${kinds.length && kinds.every((k) => k === kinds[0]) ? kinds[0] : ''}`, compoundOf(s(p.name)) ?? compoundOf(s(p.family)));
  }
  const groups = new Map<string, Obj[]>();
  for (const p of live) groups.set(famOf(p), [...(groups.get(famOf(p)) ?? []), p]);
  const planOf = (p: Obj | undefined) => (p ? massOf(n(p.dose_amount), p.dose_unit) ?? inText(s(p.dose)) : null);
  const kin = (p: Obj | undefined) => (p && !extra(p) ? groups.get(famOf(p)) ?? [p] : []);

  /** what one capsule or spray holds: printed on the item, or the planned dose over the pieces it takes */
  const pieceOf = (x: Obj | undefined, p: Obj | undefined): Mass | null => {
    const strong = x ? massOf(n(x.dose_strength), x.dose_strength_unit) : null, plan = planOf(p) ?? kin(p).map(planOf).find(Boolean) ?? null;
    if (strong) return strong;
    const near = items.filter((y) => kin(p).some((q) => q.id === y.protocol_id)).map((y) => massOf(n(y.dose_strength), y.dose_strength_unit)).find(Boolean);
    return near ?? (plan ? { v: plan.v / Math.max(1, (x && n(x.per_dose)) || 1), unit: plan.unit } : null);
  };
  /** an item can say mg and mean mcg: its dose is then hundreds of times the planned one */
  const mixed = new Map<unknown, boolean>();
  const isMixed = (x: Obj): boolean => {
    if (!mixed.has(x.id)) {
      const p = by.get(x.protocol_id), plan = planOf(p) ?? kin(p).map(planOf).find(Boolean) ?? null, mg = plan ? convert(plan.v, plan.unit, 'mg') : null, per = n(x.per_dose), whole = n(x.total_amount);
      mixed.set(x.id, s(x.unit).toLowerCase() === 'mg' && !!mg && (per ? per / mg >= 500 : !!whole && whole / mg >= 20_000));
    }
    return mixed.get(x.id)!;
  };

  /* plans */
  const trackOf = new Map<unknown, Track>(), used = new Set<string>();
  for (const [, rows] of groups) {
    const names = rows.map((p) => s(p.name)), fam = rows.map((p) => s(p.family)).find(Boolean), c = names.map(compoundOf).find(Boolean) ?? (fam ? compoundOf(fam) : null) ?? null;
    const runs: (Run & { row: Obj })[] = rows.map((p) => {
      const end = dayOf(p.end_date), piece = pieceOf(undefined, p);
      // the end date in Agon is the first day without it
      return { row: p, id: p.id, name: s(p.name), from: dayOf(p.start_date), last: end ? addDays(end, -1) : null, amount: massOf(n(p.dose_amount), p.dose_unit) ?? (n(p.dose_amount) && piece && !inText(s(p.dose)) ? { v: piece.v * n(p.dose_amount)!, unit: piece.unit } : planOf(p)), schedule: scheduleOf(p) };
    }).filter((r) => !r.last || !r.from || r.last >= r.from).sort((a, b) => (a.from ?? '').localeCompare(b.from ?? '') || (a.last ?? FAR).localeCompare(b.last ?? FAR));
    const lines: { runs: typeof runs; ids: unknown[] }[] = [];
    for (const r of runs) {
      const twin = lines.find((l) => {
        const q = l.runs.at(-1)!;
        return q.from === r.from && q.last === r.last && q.amount && r.amount && convert(q.amount.v, q.amount.unit, r.amount.unit) === r.amount.v && q.schedule?.every === 'weekdays' && r.schedule?.every === 'weekdays'
          && !q.schedule.days.some((d) => r.schedule!.days.includes(d)) && JSON.stringify([q.schedule.times, q.schedule.cycle]) === JSON.stringify([r.schedule.times, r.schedule.cycle]);
      });
      // the same dose on Mondays in one row and on Thursdays in another is one plan
      if (twin) { const q = twin.runs.pop()!; twin.runs.push({ ...q, schedule: { ...q.schedule!, days: [...q.schedule!.days, ...r.schedule!.days].sort() } }); twin.ids.push(r.id); continue; }
      const free = lines.find((l) => { const q = l.runs.at(-1)!; return q.last !== null && (r.from ?? '') > q.last; });
      if (free) { free.runs.push(r); free.ids.push(r.id); } else lines.push({ runs: [r], ids: [r.id] });
    }
    lines.forEach(({ runs: l, ids }, i) => {
      const plain = c?.id ?? rootOf(fam ?? names[0]), k = i || used.has(plain) ? `${plain}|${s(l[0].id) || i}` : plain;
      used.add(plain);
      const last = l.at(-1)!, name = i ? (rows.length > 1 && last.name !== lines[0].runs.at(-1)!.name ? last.name : `${c?.name ?? fam ?? last.name} ${i + 1}`) : c?.name ?? fam ?? last.name;
      const t: Track = { k, first: k === plain, name: name.slice(0, 80), compoundId: c?.id ?? null, route: routeFor(last.row), unit: [...l].reverse().find((r) => r.amount)?.amount!.unit ?? 'mg', roots: [...new Set([...names, ...(fam ? [fam] : [])].map(rootOf))], runs: l.map(({ row: _, ...r }) => r), took: [] };
      out.tracks.push(t);
      for (const id of ids) trackOf.set(id, t);
    });
  }
  const named = (name: string) => { const c = compoundOf(name); return out.tracks.filter((t) => (c ? t.compoundId === c.id : t.roots.includes(rootOf(name)))); };
  const pick = (ts: Track[], d: Day) => ts.find((t) => t.runs.some((r) => inRun(r, d))) ?? ts[0];

  /* doses */
  const rows: (string | number)[][] = [], off = new Set<string>(); let supplements = 0;
  for (const e of events) {
    const item = itemBy.get(e.item_id), p = by.get(e.protocol_id) ?? by.get(item?.protocol_id), at = s(e.taken_at), day = at.slice(0, 10);
    if (extra(p) || (!p && extra(item))) { supplements++; continue; }
    const names = [s(e.compound), s(p?.name), s(item?.name)].filter(Boolean), said = names.find((y) => compoundOf(y)) ?? names[0] ?? '';
    const t = (p && trackOf.get(p.id)) || pick(named(said), day), count = n(e.amount), unit = s(e.unit), piece = massOf(1, unit) ? null : pieceOf(item, p);
    let a = massOf(count, unit) ?? (piece && unit && !/^(ml|units?|u)$/i.test(unit) ? { v: piece.v * (count ?? 1), unit: piece.unit } : null);
    if (count === null) a = item && massOf(1, item.unit) ? massOf(n(item.per_dose), item.unit) : pieceOf(item, p) ?? planOf(p);
    if (a && item && a.unit === 'mg' && isMixed(item)) { const mg = planOf(p) ?? kin(p).map(planOf).find(Boolean); if (mg && a.v / convert(mg.v, mg.unit, 'mg')! >= 100) { a = { v: a.v, unit: 'mcg' }; off.add(s(item.name)); } }
    if (a && t) t.took.push({ at: at.slice(0, 16), ...a });
    rows.push([day, at.slice(11, 16), t?.name ?? said, 'taken', a ? tidy(a.v) : `${s(e.amount)} ${unit}`.trim(), a?.unit ?? '', s(e.site), '', s(e.notes), t?.k ?? '']);
  }
  for (const t of out.tracks) {
    t.took.sort((a, b) => a.at.localeCompare(b.at));
    const last = t.took.at(-1), item = items.find((x) => trackOf.get(x.protocol_id) === t && massOf(n(x.per_dose), x.unit));
    for (const r of t.runs) r.amount ??= t.runs.map((q) => q.amount).find(Boolean) ?? (last ? { v: last.v, unit: last.unit } : item ? massOf(n(item.per_dose), item.unit) : null);
    const unit = t.runs.at(-1)?.amount?.unit;
    // a row in IU among rows in mg cannot be a step of the same plan
    if (unit) { t.unit = unit; t.runs = t.runs.filter((r) => convert(1, r.amount!.unit, unit) !== null); }
  }
  const mute = out.tracks.filter((t) => !t.runs.length || t.runs.some((r) => !r.amount));
  if (mute.length) {
    out.notes.push(`${list(mute.map((t) => t.name))} stayed behind: Agon counts ${mute.length === 1 ? 'it' : 'them'} in pieces and does not say how much one holds.`);
    out.tracks = out.tracks.filter((t) => !mute.includes(t));
    for (const r of rows) if (mute.some((t) => t.k === r[9])) r[9] = '';
  }
  if (rows.length) out.doses = toCsv([['date', 'time', 'peptide', 'status', 'amount', 'unit', 'site', 'reason', 'note', 'plan'], ...rows]);

  /* stock */
  const lost: string[] = [];
  items.forEach((x, i) => {
    const total = n(x.total_amount), rest = n(x.remaining) ?? total, type = kindOf(x) || 'vial', name = s(x.name), p = by.get(x.protocol_id);
    if (extra(x) || extra(p) || s(x.status).toLowerCase() === 'empty' || !rest || rest <= 0) return;
    const t = (p && trackOf.get(p.id)) || pick(named(name), FAR), k = t && out.tracks.includes(t) ? t.k : null;
    const counted = !massOf(1, x.unit), piece = counted || type === 'capsule' ? pieceOf(x, p ?? plans.find((q) => trackOf.get(q.id) === t)) : null;
    let size = total && total > 0 ? total : rest, have = rest, one: Mass | null = counted ? piece : massOf(1, x.unit);
    if (!one || (mute.length && t && mute.includes(t)) || /^(ml|units?|u)$/i.test(s(x.unit))) { lost.push(name); return; }
    if (isMixed(x)) { const big = size >= 500; if (big) size /= 1000; if (have / size > 100) have /= 1000; off.add(name); }
    let whole = Math.floor(have / size + 1e-6), part = have - whole * size;
    if (part < size * 1e-4) part = 0;
    if (whole > 100) { lost.push(name); return; }
    const said = s(x.status).toLowerCase() === 'sealed' ? null : dayOf(x.opened_date);
    if (!part && said && whole) { whole--; part = size; }
    // Agon seldom knows the day one was opened: what was logged from it, counted back, does
    let opened: Day | null = part ? said : null;
    if (part && !opened) {
      let gone = 0; const need = size - part;
      const took = events.filter((e) => e.item_id === x.id && s(e.taken_at)).sort((a, b) => s(b.taken_at).localeCompare(s(a.taken_at)));
      for (const e of took) { const a = massOf(n(e.amount), e.unit), u = one.unit; if (gone >= need * 0.999) break; gone += counted ? n(e.amount) ?? 1 : (a ? convert(a.v, a.unit, u) ?? 0 : 0) / (one.v || 1) / (isMixed(x) && a?.unit === 'mg' ? 1000 : 1); opened = dayOf(e.taken_at); }
      opened ??= dayOf(x.created_at);
    }
    const f = one.v, each = type === 'capsule' ? (counted ? f : piece?.v && convert(piece.v, piece.unit, one.unit)) || undefined : undefined;
    out.stock.push({ key: `${i + 1}|${name}|${s(x.created_at)}`, k, name, amount: tidy(size * f), unit: one.unit, ...(each ? { each: tidy(each) } : {}), whole, part: tidy(part * f), opened, waterMl: n(x.bac_water_ml), ...(n(x.cost) && whole + (part ? 1 : 0) === 1 ? { cost: n(x.cost)! } : {}), ...(/pen/.test(type) ? { pen: true } : {}), route: routeOf(`${type} ${name}`, compoundOf(name)), dose: massOf(n(x.per_dose), x.unit) ?? piece });
  });
  if (off.size) out.notes.push(`${list([...off])} ${off.size === 1 ? 'is' : 'are'} written in mg in Agon with amounts that can only be mcg, so ${off.size === 1 ? 'it was' : 'they were'} read as mcg. Check what is left.`);
  if (lost.length) out.notes.push(`Not brought from the stock, because the amounts do not say what one holds: ${list(lost)}. Add ${lost.length === 1 ? 'it' : 'them'} on the peptide’s page.`);
  if (supplements) out.notes.push(`${supplements} supplement dose${supplements === 1 ? '' : 's'} stay behind: this app keeps peptides and medicines.`);
  return out;
}
/** A dose taken twice in a row is a step. Within a twentieth of the planned one, it is the planned one. */
function stepsIn(t: Track, r: Run, from: Day): Step[] {
  const plan = convert(r.amount!.v, r.amount!.unit, t.unit), near = (a: number, b: number) => Math.abs(a - b) <= Math.max(a, b) * 0.001;
  const xs = t.took.flatMap((x) => { const d = x.at.slice(0, 10), v = convert(x.v, x.unit, t.unit); return v === null || d < from || d > (r.last ?? FAR) ? [] : [{ d, v: tidy(plan !== null && Math.abs(v - plan) <= plan * 0.05 ? plan : v) }]; });
  const schedule = r.schedule ?? rhythm(t.took.map((x) => x.at)), at = (d: Day, amount: number): Step => ({ id: `s${hash(t.k + d)}`, from: d, amount, schedule });
  const start = xs.length > 1 && near(xs[0].v, xs[1].v) ? xs[0].v : plan ?? xs[0]?.v ?? 0, out = [at(from, tidy(start))];
  for (let i = 0; i < xs.length - 1; i++) if (!near(xs[i].v, out.at(-1)!.amount) && near(xs[i].v, xs[i + 1].v)) { if (xs[i].d === out.at(-1)!.from) out[out.length - 1].amount = xs[i].v; else if (xs[i].d !== xs[i + 1].d) out.push(at(xs[i].d, xs[i].v)); }
  return out;
}
function planOf(t: Track, stocked: boolean, today: Day, stampMs: number, color: number): Protocol | null {
  const first = t.took[0]?.at.slice(0, 10) ?? null, runs = t.runs.map((r) => ({ ...r, from: r.from ?? (first && first < today ? first : today) })), end = runs.at(-1)!;
  if (!first && !stocked && end.last && end.last < today) return null;
  // a last dose on the day it was stopped, or just after, still belongs to it
  const late = end.last ? t.took.map((x) => x.at.slice(0, 10)).filter((d) => d > end.last! && daysBetween(end.last!, d) <= 7).at(-1) : null;
  if (late) end.last = late;
  const pauses: { from: Day; to: Day }[] = [], yesterday = addDays(today, -1);
  runs.forEach((r, i) => { const q = runs[i - 1]; if (q?.last && addDays(q.last, 1) < r.from) pauses.push({ from: addDays(q.last, 1), to: addDays(r.from, -1) }); });
  // nothing before the first dose in the log counts as missed
  const quiet = first ? addDays(first, -1) : yesterday;
  if (runs[0].from <= quiet) pauses.unshift({ from: runs[0].from, to: quiet });
  return { id: `imp-${hash(t.k)}`, updatedAt: stampMs, name: t.name, compoundId: t.compoundId, route: t.route, unit: t.unit, steps: runs.flatMap((r) => stepsIn(t, r, r.from)), endDate: end.last, color, ...(pauses.length ? { pauses } : {}) };
}

export interface Merged extends DoseImport { vials: Vial[]; /** plans that an earlier import got wrong, by id */ fixed: string[]; /** names of plans changed here since, and so left alone */ kept: string[]; /** stock that fits no plan */ astray: string[]; /** what an earlier import brought and this one takes away */ drop: { protocols: Protocol[]; doses: Dose[]; vials: Vial[] } }
const bare = (x: object, ...no: string[]) => JSON.stringify(Object.entries(x).filter(([k, v]) => v !== undefined && k !== 'updatedAt' && !no.includes(k)).sort(([a], [b]) => a.localeCompare(b)));

/**
 * Puts it beside what is here. What an earlier import brought and nobody touched since is replaced when this reads it differently, so
 * importing again repairs a wrong one. Whatever was changed here by hand stays.
 */
export function mergeStack(file: Stack, protocols: Protocol[], doses: Dose[], vials: Vial[], today: Day, stampMs: number, order?: 'dmy' | 'mdy'): Merged {
  const here = protocols.filter((p) => !p.deleted), imp = (r: { id: string; deleted?: boolean }) => !r.deleted && r.id.startsWith('imp-');
  // everything one import saves has one time on it, and a change made later has another
  const seen = new Map<number, number>();
  for (const r of [...doses, ...vials, ...here]) if (imp(r)) seen.set(r.updatedAt, (seen.get(r.updatedAt) ?? 0) + 1);
  const asLeft = (r: { id: string; updatedAt: number; deleted?: boolean }) => imp(r) && (seen.get(r.updatedAt) ?? 0) > 1;

  const to = new Map<string, string[]>(), made: Protocol[] = [], was = new Map<string, Protocol>(), gone = new Map<string, string>(), kept: string[] = [], taken = new Set<string>();
  for (const t of file.tracks) for (const p of here) if (p.id === `imp-${hash(t.k)}`) taken.add(p.id);
  const drop: Merged['drop'] = { protocols: [], doses: [], vials: [] };
  for (const t of file.tracks) {
    const id = `imp-${hash(t.k)}`, mine = here.filter((p) => p.id === id || (t.first && !taken.has(p.id) && (t.compoundId ? p.compoundId === t.compoundId : t.roots.includes(rootOf(p.name))))), q = planOf(t, file.stock.some((x) => x.k === t.k), today, stampMs, (here.length + made.length) % 7);
    for (const p of mine) taken.add(p.id);
    if (!q) { if (mine.length) to.set(t.k, mine.map((p) => p.id)); continue; }
    if (mine.length && !mine.every(asLeft)) {
      to.set(t.k, mine.map((p) => p.id));
      const soon = (p: Protocol[]) => JSON.stringify(p.flatMap((x) => slots(x, today, addDays(today, 27)).map((y) => [y.day, y.time, convert(y.step.amount, x.unit, 'mg') ?? y.step.amount])).sort());
      if (soon([q]) !== soon(mine)) kept.push(mine[0].name);
      continue;
    }
    // the one with the doses keeps its place
    const old = [...mine].sort((a, b) => doses.filter((x) => x.protocolId === b.id).length - doses.filter((x) => x.protocolId === a.id).length)[0];
    if (old) { q.id = old.id; q.color = old.color; was.set(q.id, old); }
    for (const p of mine) if (p !== old) { drop.protocols.push(p); gone.set(p.id, q.id); }
    made.push(q); to.set(t.k, [q.id]);
  }
  const have = [...here.filter((p) => !was.has(p.id) && !gone.has(p.id)), ...made];

  // doses an earlier import brought, and that this file holds too, are read afresh
  const inFile = new Set(file.tracks.flatMap((t) => (to.get(t.k) ?? []).flatMap((id) => t.took.map((x) => `${id}|${x.at}`)))), home = (x: { protocolId: string }) => gone.get(x.protocolId) ?? x.protocolId;
  const again = new Set(doses.filter((x) => asLeft(x) && inFile.has(`${home(x)}|${x.at}`)));
  const moved = doses.filter((x) => !x.deleted && !again.has(x) && gone.has(x.protocolId)).map((x) => ({ ...x, protocolId: home(x) }));
  const rest = [...doses.filter((x) => !again.has(x) && !gone.has(x.protocolId)), ...moved];
  const got: DoseImport = file.doses ? importDoses(file.doses, have, rest, today, stampMs, order, to) : { protocols: [], doses: [], joined: [], odd: [], skipped: [] };
  // one that was corrected here is not joined by the copy it was made from
  const fixedHere = new Set(rest.filter(imp).map((x) => `${x.protocolId}|${x.at}`));
  got.doses = got.doses.filter((x) => !fixedHere.has(`${x.protocolId}|${x.at}`));
  const before = new Map([...again].map((x) => [x.id, x])), fresh = new Set(got.doses.map((x) => `${x.protocolId}|${x.at}`));
  const covered = new Set([...fresh, ...rest.filter((x) => !x.deleted).map((x) => `${x.protocolId}|${x.at}`)]), newIds = new Set(got.doses.map((x) => x.id));
  drop.doses = [...again].filter((x) => !newIds.has(x.id) && covered.has(`${home(x)}|${x.at}`));
  const outDoses = [...got.doses.filter((x) => !before.has(x.id) || bare(x) !== bare(before.get(x.id)!)), ...moved, ...[...again].filter((x) => gone.has(x.protocolId) && !newIds.has(x.id) && !drop.doses.includes(x)).map((x) => ({ ...x, protocolId: home(x) }))];

  const final = [...made.map((p) => got.protocols.find((x) => x.id === p.id) ?? p), ...got.protocols.filter((p) => !made.some((x) => x.id === p.id))];
  const all = [...have.map((p) => final.find((x) => x.id === p.id) ?? p), ...final.filter((p) => !have.some((x) => x.id === p.id))];

  /* stock */
  const shelf: Vial[] = [], astray: string[] = [], spoken = new Set(doses.filter((x) => !x.deleted && x.vialId).flatMap((x) => [x.vialId!, x.split?.vialId ?? ''])), stays = new Set<string>(), homes = new Set<string>();
  for (const x of file.stock) {
    const c = compoundOf(x.name);
    let p = x.k ? all.find((q) => q.id === to.get(x.k!)?.[0]) : all.find((q) => (c ? q.compoundId === c.id : rootOf(q.name) === rootOf(x.name)));
    if (!p && x.dose) {
      // on the shelf with no plan: kept as something taken when needed, so the stock has a place
      p = { id: `imp-${hash(c?.id ?? rootOf(x.name))}`, updatedAt: stampMs, name: c?.name ?? x.name.slice(0, 80), compoundId: c?.id ?? null, route: x.route, unit: x.dose.unit, steps: [{ id: `s${hash(x.name)}`, from: today, amount: tidy(x.dose.v), schedule: { every: 'asNeeded', n: 1, days: [], times: ['08:00'] } }], endDate: null, color: all.length % 7 };
      all.push(p); final.push(p);
    }
    if (!p || convert(1, x.unit, p.unit) === null) { astray.push(x.name); continue; }
    homes.add(p.id);
    for (let i = 0; i < x.whole + (x.part ? 1 : 0); i++) {
      const open = !!x.part && i === 0, id = `imp-${hash(i ? `${x.key}|${i + 1}` : x.key)}`, old = vials.find((v) => v.id === id && !v.deleted);
      stays.add(id);
      const v: Vial = { id, updatedAt: stampMs, protocolId: p.id, amount: x.amount, unit: x.unit, waterMl: open ? x.waterMl : null, mixedOn: open ? x.opened ?? today : null, useWithinDays: null, lost: open ? tidy(x.amount - x.part) : 0, addedOn: old?.addedOn ?? today, ...(x.each ? { each: x.each } : {}), ...(x.cost ? { cost: x.cost } : {}), ...(x.pen ? { pen: 'dial' as const } : {}) };
      if (old && (!asLeft(old) || spoken.has(id) || bare(old) === bare(v))) continue;
      shelf.push(v);
    }
  }
  for (const v of vials) if (!v.deleted && !stays.has(v.id)) { if (asLeft(v) && !spoken.has(v.id) && (homes.has(home(v)) || gone.has(v.protocolId))) drop.vials.push(v); else if (gone.has(v.protocolId)) shelf.push({ ...v, protocolId: home(v) }); }

  const changed = final.filter((p) => { const o = was.get(p.id); return !o || bare(o, 'pauses') !== bare(p, 'pauses'); });
  const mineNow = new Set(made.map((p) => p.name));
  return { ...got, protocols: changed, doses: outDoses, joined: got.joined.filter((x) => !mineNow.has(x)), vials: shelf, fixed: changed.filter((p) => was.has(p.id)).map((p) => p.id), kept, astray, drop };
}
