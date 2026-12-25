import { COMPOUNDS } from './compounds';
import { parseCsv } from './csv';
import { addDays, daysBetween, hoursBetween, stampOf, weekday } from './dates';
import { hash, key, readStamp, slashOrder } from './importers';
import { matchSlot, stepNear } from './schedule';
import { SITES } from './sites';
import type { Day, Dose, DoseUnit, Protocol, Route, Schedule, Step } from './types';
import { ambiguous, convert, parseNum } from './units';

export interface DoseImport {
  protocols: Protocol[];
  doses: Dose[];
  /** names in the file that went under a peptide already here */
  joined: string[];
  /** the last dose was not the plan's amount: said, because a single one does not change a plan */
  odd: { name: string; last: number; plan: number; unit: DoseUnit }[];
  skipped: { row: number; why: string }[];
}

/**
 * "2.5 mg", "250mcg", "2,5". The unit may stand in the cell, in a column of its own or in the column's name, and the
 * nearest one wins: a cell that says "10 units" is not 10 mg because the column is called "Dose (mg)".
 */
export function readAmount(cell: string, head = '', unitCell = ''): { v: number; unit: DoseUnit } | null {
  const m = /^\s*([\d.,]+)\s*([^\d]*)$/i.exec(cell);
  if (!m || ambiguous(m[1])) return null;
  const v = parseNum(m[1]), said = [m[2], unitCell, head].map((x) => x.trim()).find(Boolean), u = said ? unitIn(said) : null;
  return v !== null && v > 0 && v < 100_000 && u ? { v, unit: u } : null;
}
function unitIn(s: string): DoseUnit | null {
  const t = s.toLowerCase();
  // units on a syringe are a volume, not an amount, so they are never read as IU
  return /(^|[^a-z])(mcg|ug|µg|μg|microgram)/.test(t) ? 'mcg' : /(^|[^a-z])(mg|milligram)/.test(t) ? 'mg' : /(^|[^a-z])(iu|international)/.test(t) ? 'IU' : null;
}
/** The compound a name in a file means. "Zepbound KwikPen 5 mg" is tirzepatide. Several things in one name are left as their own thing. */
export function compoundOf(name: string) {
  const say = (x: string) => key(x).replace(/_/g, ' '), t = say(name), by = (id: string) => COMPOUNDS.find((c) => c.id === id)!;
  const same = COMPOUNDS.find((c) => say(c.name) === t || c.aka.some((n) => say(n) === t && n !== 'CJC'));
  if (same) return same;
  // with and without DAC differ a hundredfold in how long they last, so a bare "CJC-1295" is not guessed at
  if (/\bcjc\b/.test(t)) return /[+&,]| and |ipa/i.test(name) ? null : /(no|without|w o) dac|mod grf/.test(t) ? by('cjc-1295') : /\bdac\b/.test(t) ? by('cjc-1295-dac') : null;
  // "Semaglutide, compounded" and "Tirzepatide + B12" are still that drug, and need its warnings
  const parts = name.split(/[+&,/()]|\band\b|\bwith\b/i).map(say).filter((x) => x && !/^(compounded?|generic|b12|b6|vitamin b\d+|cyanocobalamin|niacinamide|glycine|bac water|inj(ection|ectable)?|pens?|vials?|weekly|daily|kwikpen|[\d ]*(mg|mcg|ml|iu)?( ml)?)$/.test(x));
  if (parts.length > 1 || /\bblend\b|\bmix\b/i.test(name)) return null;
  if (/\bfrag/.test(t)) return /176|hgh|gh\b/.test(t) ? by('aod-9604') : null;
  const hits = COMPOUNDS.filter((c) => [c.name, ...c.aka].some((n) => { const k = say(n); return k.length > 2 && ` ${t} `.includes(` ${k} `); }));
  return hits.length === 1 ? hits[0] : null;
}
const siteOf = (s: string): string | undefined => {
  const t = s.trim().toLowerCase();
  if (!t) return undefined;
  const same = SITES.find((x) => x.name.toLowerCase() === t);
  if (same) return same.id;
  const side = /\bleft\b|^l\b/.test(t) ? 'l' : /\bright\b|^r\b/.test(t) ? 'r' : null;
  if (!side) return undefined;
  if (/thigh|leg/.test(t)) return `thigh-${side}`;
  if (/arm/.test(t)) return `arm-${side}`;
  if (/belly|stomach|abdom|tummy/.test(t)) return /upper/.test(t) ? `belly-u${side}` : /lower/.test(t) ? `belly-l${side}` : undefined;
  return undefined;
};
const mid = <T,>(xs: T[], by: (a: T, b: T) => number = (a, b) => Number(a) - Number(b)) => [...xs].sort(by)[Math.floor(xs.length / 2)];
const bare = (at: string) => at.endsWith('T12:00');
/** How often it was taken, from the doses themselves. Gaps that agree with nothing are "as needed": no plan is made up. */
export function rhythm(at: string[]): Schedule {
  const on = new Map<Day, string[]>();
  for (const x of [...at].sort()) on.set(x.slice(0, 10), [...(on.get(x.slice(0, 10)) ?? []), x.slice(11)]);
  const days = [...on.keys()], gaps = days.slice(1).map((d, i) => daysBetween(days[i], d));
  const per = mid([...on.values()].map((x) => x.length)), full = [...on.values()].filter((x) => x.length === per);
  const clock = (xs: string[]) => { const known = xs.filter((x) => x !== '12:00'); return known.length ? mid(known, (a, b) => a.localeCompare(b)) : '08:00'; };
  const times = [...new Set(Array.from({ length: per }, (_, i) => clock(full.map((x) => x[i]))))];
  const loose: Schedule = { every: 'asNeeded', n: 1, days: [], times: [times[0]] };
  // several a day at times nobody wrote down, or some days one and some days three
  if (gaps.length < 2 || times.length !== per || full.length / on.size < 0.6) return loose;
  const weeks = (daysBetween(days[0], days.at(-1)!) + 1) / 7;
  if (weeks >= 2) {
    const hit = [0, 0, 0, 0, 0, 0, 0];
    for (const d of days) hit[weekday(d)]++;
    const set = hit.flatMap((n, w) => (n / Math.max(1, Math.round(weeks)) >= 0.6 ? [w] : []));
    if (set.length > 1 && set.length < 7 && set.reduce((s, w) => s + hit[w], 0) / days.length >= 0.9) return { every: 'weekdays', n: 1, days: set, times };
  }
  const n = mid(gaps), near = gaps.filter((g) => (n >= 5 ? Math.abs(g - n) <= 1 : g % n === 0 && g <= n * 3)).length;
  return near / gaps.length >= (n >= 5 ? 0.6 : 0.75) && n <= 60 ? { every: 'days', n, days: [], times } : loose;
}
interface Got { at: string; v: number; unit: DoseUnit; site?: string; note?: string; reason?: string; skipped: boolean; reacted: boolean; row: number }
const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(a, b) * 0.001;
/** An amount taken twice in a row is a step. A single odd one, the last one included, is just a dose. */
function stepsOf(xs: Got[], k: string): Step[] {
  const starts = [0];
  for (let i = 1; i < xs.length - 1; i++) if (!near(xs[i].v, xs[starts.at(-1)!].v) && near(xs[i].v, xs[i + 1].v)) starts.push(i);
  const out: Step[] = [];
  starts.forEach((a, j) => {
    const run = xs.slice(a, starts[j + 1] ?? xs.length), from = run[0].at.slice(0, 10);
    const all = run.length > 2 ? run : xs, sch = rhythm(all.map((x) => x.at));
    // one amount in the morning and another at night is not one amount twice a day, and a plan that says so calls every second dose wrong
    const mixed = sch.times.length > 1 && all.filter((x) => !near(x.v, run[0].v)).length > all.length / 4;
    if (out.at(-1)?.from === from) out.pop();
    out.push({ id: `s${hash(k + from)}`, from, amount: run[0].v, schedule: mixed ? { ...sch, every: 'asNeeded', n: 1, days: [], times: [sch.times[0]] } : sch });
  });
  return out;
}
/** A time with a zone is turned into the clock here, "8 PM" into eight, and the rest is left to the shared reader. */
function when(s: string, ord: 'dmy' | 'mdy' | null) {
  const z = /^\s*(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d(?::\d\d)?)(?:\.\d+)?\s*(Z|UTC|[+-]\d\d:?\d\d)\s*$/i.exec(s);
  if (z) { const d = new Date(`${z[1]}T${z[2]}${/^(z|utc)$/i.test(z[3]) ? 'Z' : z[3].replace(/^(...)(\d\d)$/, '$1:$2')}`); if (!Number.isNaN(d.getTime())) return stampOf(d); }
  return readStamp(s.replace(/(^|[ ,T\u202f])(\d{1,2})[ \u202f]?([ap])\.?m\b/i, '$1$2:00 $3M'), ord);
}

/** Is this a list of doses? It needs a date, and an amount under a name that means one. */
export function isDoseLog(rows: string[][]): boolean {
  const h = (rows[0] ?? []).map(key);
  return h.some((x) => /^(date|day|time|timestamp|datetime|taken|injected|administered)/.test(x)) && doseCol(rows[0] ?? []) >= 0 && !h.some((x) => /^(reps|exercise)/.test(x));
}
function doseCol(raw: string[]) {
  const h = raw.map(key);
  // "Dose #" counts the shots
  const count = (i: number) => /#|\bno\.?\s*$|number|count/i.test(raw[i]);
  for (const re of [/^(dose|dosage|amount)(_|$)/, /^(mg|mcg|iu)$/, /dose|dosage/]) { const i = h.findIndex((x, j) => re.test(x) && !count(j) && !/unit$|unit_|date|time|next|status|site/.test(x)); if (i >= 0) return i; }
  return -1;
}

/** Longer than this without a dose, and a list is of something stopped. */
const longGap = (p: Pick<Protocol, 'steps'>) => { const s = p.steps.at(-1)!.schedule; return Math.max(14, s.every === 'days' ? s.n * 2 : 0); };
const first = (p: Protocol) => p.steps.reduce((a, s) => (s.from < a ? s.from : a), p.steps[0].from);
export function importDoses(text: string, have: Protocol[], old: Dose[], today: Day, stampMs: number, order?: 'dmy' | 'mdy'): DoseImport {
  const out: DoseImport = { protocols: [], doses: [], joined: [], odd: [], skipped: [] };
  const rows = parseCsv(text);
  if (rows.length < 2 || !isDoseLog(rows)) return out;
  const h = rows[0].map(key), find = (re: RegExp) => h.findIndex((x) => re.test(x));
  const dCol = [/^(date|day|datetime|timestamp)/, /date/, /^(taken|injected|administered)/, /^time/].map(find).find((i) => i >= 0)!, tCol = h.findIndex((x, i) => i !== dCol && /^(time|clock)/.test(x));
  const aCol = doseCol(rows[0]), uCol = find(/^(unit|units|dose_unit|amount_unit)$/), nCol = find(/^(peptide|medication|medicine|drug|compound|product|name|med|substance|brand)/), sCol = find(/site|location|where/), oCol = find(/^note|comment/), stCol = h.findIndex((x, i) => i !== dCol && /^(status|outcome|state|taken|skipped)$/.test(x)), rCol = find(/^reason/), hitCol = find(/^spot_reacted$/);
  const ord = order ?? slashOrder(rows.slice(1).map((r) => r[dCol] ?? ''));
  const by = new Map<string, { name: string; list: Got[] }>();
  rows.slice(1).forEach((r, i) => {
    const row = i + 2, bad = (why: string) => void out.skipped.push({ row, why });
    const at = when(`${r[dCol] ?? ''}${tCol >= 0 && !/[T ,]\d{1,2}:\d\d/.test(r[dCol] ?? '') ? ` ${r[tCol] ?? ''}` : ''}`, ord);
    if (!at) return bad(/\d\/\d/.test(r[dCol] ?? '') && !ord ? 'The date could be day first or month first' : 'Date not understood');
    if (at.slice(0, 10) > today) return bad('In the future');
    const st = stCol >= 0 ? (r[stCol] ?? '').trim().toLowerCase() : '', yes = /^(y|yes|true|1|x)$/.test(st), no = /^(n|no|false|0)$/.test(st);
    if (/pending|planned|scheduled|upcoming/.test(st)) return bad('Planned, not taken');
    const name = (nCol >= 0 ? r[nCol] ?? '' : '').trim() || 'Imported doses', cell = r[aCol] ?? '';
    const got = readAmount(cell, rows[0][aCol] ?? '', uCol >= 0 ? r[uCol] ?? '' : '');
    if (!got) return bad(!cell.trim() ? 'No dose' : ambiguous(cell.replace(/[^\d.,]/g, '')) ? `${cell.trim()} is read differently from country to country` : 'No mg, mcg or IU with the dose');
    const k = compoundOf(name)?.id ?? key(name), g = by.get(k) ?? { name, list: [] };
    const cut = (c: number) => (c >= 0 ? (r[c] ?? '').trim().slice(0, 2000) || undefined : undefined);
    g.list.push({ at, v: got.v, unit: got.unit, site: sCol >= 0 ? siteOf(r[sCol] ?? '') : undefined, note: cut(oCol), reason: cut(rCol), skipped: h[stCol] === 'skipped' ? yes : no || /skip|miss|\bnot\b/.test(st), reacted: hitCol >= 0 && /^y/i.test(r[hitCol] ?? ''), row });
    by.set(k, g);
  });
  for (const [k, g] of by) {
    const c = compoundOf(g.name), id = `imp-${hash(k)}`;
    const mine = have.filter((p) => !p.deleted && p.steps.length && (p.id === id || (c ? p.compoundId === c.id || compoundOf(p.name)?.id === c.id : key(p.name) === k))).sort((a, b) => first(a).localeCompare(first(b)));
    g.list.sort((a, b) => a.at.localeCompare(b.at));
    const there = old.filter((x) => !x.deleted && mine.some((m) => m.id === x.protocolId));
    /** the plan in force that day, a running one first; else the next one to begin; else none, and it becomes a plan of its own */
    const home = (day: Day) => mine.filter((p) => first(p) <= day && (!p.endDate || p.endDate >= day)).sort((a, b) => Number(!!a.endDate) - Number(!!b.endDate))[0] ?? mine.find((p) => first(p) > day);
    /** one an earlier file ended where that file ended goes on when a newer file does */
    const own = mine.find((p) => p.id === id && p.endDate), slack = own ? longGap(own) : 0;
    let until = own?.endDate ?? '';
    const onward = (day: Day) => { if (!own || day <= until || daysBetween(until, day) > slack) return null; until = day; return own; };
    const groups = new Map<Protocol | null, Got[]>();
    for (const x of g.list) { const p = home(x.at.slice(0, 10)) ?? onward(x.at.slice(0, 10)) ?? null; groups.set(p, [...(groups.get(p) ?? []), x]); }
    for (const [mineP, raw] of groups) {
      const unit = mineP?.unit ?? raw.at(-1)!.unit;
      const list = raw.flatMap((x) => {
        const v = convert(x.v, x.unit, unit), why = (w: string) => { out.skipped.push({ row: x.row, why: w }); return []; };
        if (v === null) return why(`In ${x.unit}, while the rest is in ${unit}`);
        // the same shot can be in both logs a few minutes apart, or with no time on one side
        const day = x.at.slice(0, 10);
        if (there.some((y) => (bare(x.at) || bare(y.at) ? y.at.slice(0, 10) === day : Math.abs(hoursBetween(y.at, x.at)) < 1) && near(convert(y.amount, y.unit, unit) ?? -1, v))) return why('Already here');
        return [{ ...x, v: Number(v.toPrecision(8)) }];
      });
      if (!list.length) continue;
      const taken = list.filter((x) => !x.skipped), basis = taken.length ? taken : list, last = basis.at(-1)!;
      let p: Protocol;
      if (!mineP) {
        const steps = stepsOf(basis, k), end = last.at.slice(0, 10);
        // a list that ends long before today is of something stopped: nothing after it is a missed dose
        p = { id: have.some((x) => x.id === id && !x.deleted) ? `imp-${hash(k + basis[0].at)}` : id, updatedAt: stampMs, name: c ? c.name : g.name.slice(0, 80), compoundId: c?.id ?? null, route: (c?.route ?? 'injection') as Route, unit, steps, endDate: daysBetween(end, today) > longGap({ steps }) ? end : null, color: (have.length + out.protocols.length) % 7 };
        out.protocols.push(p);
      } else {
        p = mineP;
        out.joined.push(p.name);
        const start = first(p), early = basis.filter((x) => x.at.slice(0, 10) < start);
        if (early.length) {
          // what came before the plan here goes in front of it, so the start is the real one, and the time between is a pause
          const steps = stepsOf(early, k), s = steps.at(-1)!.schedule, gap = s.every === 'days' ? s.n : 7, from = addDays(early.at(-1)!.at.slice(0, 10), gap), to = addDays(start, -1);
          p = { ...p, updatedAt: stampMs, steps: [...steps, ...p.steps], ...(daysBetween(from, to) >= gap ? { pauses: [{ from, to }, ...(p.pauses ?? [])] } : {}) };
          out.protocols.push(p);
        }
        const end = last.at.slice(0, 10);
        if (p.id === id && p.endDate && end > p.endDate) {
          p = { ...p, updatedAt: stampMs, endDate: daysBetween(end, today) > longGap(p) ? end : null };
          out.protocols = [...out.protocols.filter((x) => x.id !== p.id), p];
        }
      }
      if (!near(stepNear(p, last.at.slice(0, 10)).amount, last.v)) out.odd.push({ name: p.name, last: last.v, plan: stepNear(p, last.at.slice(0, 10)).amount, unit });
      const sofar = old.filter((x) => !x.deleted && x.protocolId === p.id);
      for (const x of list) {
        const r: Dose = { id: `imp-${hash(`${k}|${x.at}|${x.v}`)}`, updatedAt: stampMs, protocolId: p.id, at: x.at, slot: matchSlot(p, sofar, x.at), status: x.skipped ? 'skipped' : 'taken', amount: x.v, unit, ...(x.site ? { site: x.site } : {}), ...(x.reason && x.skipped ? { reason: x.reason } : {}), ...(x.note ? { note: x.note } : {}), ...(x.reacted ? { reacted: true } : {}) };
        // one brought in before and corrected since is not put back the way it was
        if (old.some((y) => y.id === r.id && !y.deleted)) { out.skipped.push({ row: x.row, why: 'Already here' }); continue; }
        if (out.doses.some((y) => y.id === r.id)) { out.skipped.push({ row: x.row, why: 'Twice in the file' }); continue; }
        out.doses.push(r); sofar.push(r);
      }
    }
  }
  // a plan that ends up with nothing new under it is not worth touching
  out.protocols = out.protocols.filter((p) => out.doses.some((x) => x.protocolId === p.id));
  out.joined = [...new Set(out.joined)];
  return out;
}
export const spanOf = (x: Dose[]): [Day, Day] => [x.reduce((a, b) => (b.at < a ? b.at : a), x[0].at).slice(0, 10), x.reduce((a, b) => (b.at > a ? b.at : a), x[0].at).slice(0, 10)];
