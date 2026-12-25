import { COMPOUNDS } from './compounds';
import { parseCsv } from './csv';
import { daysBetween, hoursBetween } from './dates';
import { hash, key, readStamp, slashOrder } from './importers';
import { matchSlot } from './schedule';
import { SITES } from './sites';
import type { Day, Dose, DoseUnit, Protocol, Route, Schedule, Step } from './types';
import { convert, parseNum } from './units';

export interface DoseImport {
  protocols: Protocol[];
  doses: Dose[];
  /** names in the file that went under a peptide already here */
  joined: string[];
  skipped: { row: number; why: string }[];
}

/** "2.5 mg", "250mcg", "2,5". The unit may stand in the cell, in the column's name or in a column of its own. */
export function readAmount(cell: string, head = '', unitCell = ''): { v: number; unit: DoseUnit } | null {
  const m = /^\s*([\d.,]+)\s*([a-zµμ.]*)\s*$/i.exec(cell);
  if (!m) return null;
  const v = parseNum(m[1]), u = [m[2], unitCell, head].map(unitIn).find(Boolean);
  return v !== null && v > 0 && v < 100_000 && u ? { v, unit: u } : null;
}
function unitIn(s: string): DoseUnit | null {
  const t = s.toLowerCase();
  // units on a syringe are a volume, not an amount, so they are never read as IU
  return /(^|[^a-z])(mcg|ug|µg|μg|microgram)/.test(t) ? 'mcg' : /(^|[^a-z])(mg|milligram)/.test(t) ? 'mg' : /(^|[^a-z])(iu|international)/.test(t) ? 'IU' : null;
}
/** The compound a name in a file means. "Zepbound KwikPen 5 mg" is tirzepatide. A blend of two is left as its own thing. */
export function compoundOf(name: string) {
  const t = ` ${key(name).replace(/_/g, ' ')} `;
  const hits = COMPOUNDS.filter((c) => [c.name, ...c.aka].some((n) => { const k = key(n).replace(/_/g, ' '); return k.length > 2 && t.includes(` ${k} `); }));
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
const mid = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
/** How often it was taken, from the gaps between the doses. Gaps that agree with nothing are "as needed": no plan is made up. */
export function rhythm(at: string[]): Schedule {
  const loose: Schedule = { every: 'asNeeded', n: 1, days: [], times: ['08:00'] };
  const days = [...new Set(at.map((x) => x.slice(0, 10)))].sort(), gaps = days.slice(1).map((d, i) => daysBetween(days[i], d));
  const clock = at.map((x) => x.slice(11)).filter((x) => x !== '12:00').sort(), time = clock.length ? clock[Math.floor(clock.length / 2)] : '08:00';
  if (gaps.length < 2) return { ...loose, times: [time] };
  const n = mid(gaps), near = gaps.filter((g) => Math.abs(g - n) <= (n >= 5 ? 1 : 0) || (n < 5 && g % n === 0 && g <= n * 3)).length;
  return near / gaps.length >= 0.6 && n <= 60 ? { every: 'days', n, days: [], times: [time] } : { ...loose, times: [time] };
}

/** Is this a list of doses? It needs a date, and an amount under a name that means one. */
export function isDoseLog(rows: string[][]): boolean {
  const h = (rows[0] ?? []).map(key);
  return h.some((x) => /^(date|day|time|timestamp|datetime|taken|injected|administered)/.test(x)) && doseCol(h) >= 0 && !h.some((x) => /^(reps|exercise)/.test(x));
}
const doseCol = (h: string[]) => { for (const re of [/^(dose|dosage|amount)(_|$)(?!.*unit)/, /^(mg|mcg|iu)$/, /dose|dosage/]) { const i = h.findIndex((x) => re.test(x) && !/unit$|unit_|date|time|next|status/.test(x)); if (i >= 0) return i; } return -1; };

export function importDoses(text: string, have: Protocol[], old: Dose[], today: Day, stampMs: number, order?: 'dmy' | 'mdy'): DoseImport {
  const out: DoseImport = { protocols: [], doses: [], joined: [], skipped: [] };
  const rows = parseCsv(text);
  if (rows.length < 2 || !isDoseLog(rows)) return out;
  const h = rows[0].map(key), find = (re: RegExp) => h.findIndex((x) => re.test(x));
  const dCol = [/^(date|day|datetime|timestamp|taken|injected|administered)/, /date/, /^time/].map(find).find((i) => i >= 0)!, tCol = h.findIndex((x, i) => i !== dCol && /^(time|clock)/.test(x));
  const aCol = doseCol(h), uCol = find(/^(unit|units|dose_unit|amount_unit)$/), nCol = find(/^(peptide|medication|medicine|drug|compound|product|name|med|substance|brand)/), sCol = find(/site|location|where/), oCol = find(/^note|comment/), stCol = find(/^status$/), rCol = find(/^reason/), hitCol = find(/^spot_reacted$/);
  const ord = order ?? slashOrder(rows.slice(1).map((r) => r[dCol] ?? ''));
  const by = new Map<string, { name: string; list: { at: string; v: number; unit: DoseUnit; site?: string; note?: string; reason?: string; skipped: boolean; reacted: boolean; row: number }[] }>();
  rows.slice(1).forEach((r, i) => {
    const row = i + 2, bad = (why: string) => void out.skipped.push({ row, why });
    const at = readStamp(`${r[dCol] ?? ''}${tCol >= 0 && !/[T ,]\d{1,2}:\d\d/.test(r[dCol] ?? '') ? ` ${r[tCol] ?? ''}` : ''}`, ord);
    if (!at) return bad(/\d\/\d/.test(r[dCol] ?? '') && !ord ? 'The date could be day first or month first' : 'Date not understood');
    if (at.slice(0, 10) > today) return bad('In the future');
    const name = (nCol >= 0 ? r[nCol] ?? '' : '').trim() || 'Imported doses';
    const got = readAmount(r[aCol] ?? '', rows[0][aCol] ?? '', uCol >= 0 ? r[uCol] ?? '' : '');
    if (!got) return bad((r[aCol] ?? '').trim() ? 'No mg, mcg or IU with the dose' : 'No dose');
    const k = compoundOf(name)?.id ?? key(name), g = by.get(k) ?? { name, list: [] };
    const cut = (c: number) => (c >= 0 ? (r[c] ?? '').trim().slice(0, 2000) || undefined : undefined);
    g.list.push({ at, v: got.v, unit: got.unit, site: sCol >= 0 ? siteOf(r[sCol] ?? '') : undefined, note: cut(oCol), reason: cut(rCol), skipped: stCol >= 0 && /skip|miss/i.test(r[stCol] ?? ''), reacted: hitCol >= 0 && /^y/i.test(r[hitCol] ?? ''), row });
    by.set(k, g);
  });
  for (const [k, g] of by) {
    const c = compoundOf(g.name);
    const mine = have.filter((p) => !p.deleted && (c ? p.compoundId === c.id || compoundOf(p.name)?.id === c.id : key(p.name) === k));
    g.list.sort((a, b) => a.at.localeCompare(b.at));
    const unit = mine[0]?.unit ?? g.list.at(-1)!.unit;
    const list = g.list.flatMap((x) => { const v = convert(x.v, x.unit, unit); if (v === null) { out.skipped.push({ row: x.row, why: `In ${x.unit}, while the rest is in ${unit}` }); return []; } return [{ ...x, v: Number(v.toPrecision(8)) }]; });
    if (!list.length) continue;
    const taken = list.filter((x) => !x.skipped), basis = taken.length ? taken : list;
    let p = mine[0];
    if (!p) {
      // a new amount held for two doses is a step; a single odd one is just a dose
      const steps: Step[] = []; let from = 0;
      for (let i = 1; i <= basis.length; i++) if (i === basis.length || (Math.abs(basis[i].v - basis[from].v) > basis[from].v * 0.001 && (i === basis.length - 1 || Math.abs(basis[i + 1].v - basis[i].v) <= basis[i].v * 0.001))) {
        const run = basis.slice(from, i), day = run[0].at.slice(0, 10);
        if (steps.at(-1)?.from === day) steps.pop();
        steps.push({ id: `s${hash(k + day)}`, from: day, amount: run[0].v, schedule: rhythm(run.length > 2 ? run.map((x) => x.at) : basis.map((x) => x.at)) });
        from = i;
      }
      const last = basis.at(-1)!.at.slice(0, 10), gap = steps.at(-1)!.schedule.every === 'days' ? steps.at(-1)!.schedule.n : 30;
      const nameOk = c ? c.name : g.name.slice(0, 80);
      const route: Route = c?.route ?? 'injection';
      // a list that ends long before today is of something stopped: nothing after it is a missed dose
      p = { id: `imp-${hash(k)}`, updatedAt: stampMs, name: nameOk, compoundId: c?.id ?? null, route, unit, steps, endDate: daysBetween(last, today) > Math.max(14, gap * 2) ? last : null, color: (have.length + out.protocols.length) % 7 };
      out.protocols.push(p);
    } else {
      out.joined.push(p.name);
      const first = [...p.steps].sort((a, b) => a.from.localeCompare(b.from))[0], early = basis.filter((x) => x.at.slice(0, 10) < first.from);
      if (early.length) {
        // what came before the plan here began goes in front of it, so the start is the real one
        const steps: Step[] = [];
        for (const x of early) if (!steps.length || Math.abs(steps.at(-1)!.amount - x.v) > x.v * 0.001) steps.push({ id: `s${hash(k + x.at)}`, from: x.at.slice(0, 10), amount: x.v, schedule: rhythm(early.map((y) => y.at)) });
        p = { ...p, steps: [...steps.filter((s, i) => steps[i + 1]?.from !== s.from), ...p.steps], updatedAt: stampMs };
        out.protocols.push(p);
      }
    }
    const inPlace = old.filter((x) => !x.deleted && mine.some((m) => m.id === x.protocolId)), sofar = [...inPlace];
    for (const x of list) {
      // the same shot can be in both logs a few hours apart, or with no time at all
      const day = x.at.slice(0, 10), bare = x.at.endsWith('T12:00');
      if (inPlace.some((y) => (bare ? y.at.slice(0, 10) === day : Math.abs(hoursBetween(y.at, x.at)) < 1) && Math.abs((convert(y.amount, y.unit, unit) ?? -1) - x.v) <= x.v * 0.01)) { out.skipped.push({ row: x.row, why: 'Already here' }); continue; }
      const r: Dose = { id: `imp-${hash(`${k}|${x.at}|${x.v}`)}`, updatedAt: stampMs, protocolId: p.id, at: x.at, slot: matchSlot(p, sofar, x.at), status: x.skipped ? 'skipped' : 'taken', amount: x.v, unit, ...(x.site ? { site: x.site } : {}), ...(x.reason && x.skipped ? { reason: x.reason } : {}), ...(x.note ? { note: x.note } : {}), ...(x.reacted ? { reacted: true } : {}) };
      if (sofar.some((y) => y.id === r.id)) { out.skipped.push({ row: x.row, why: 'Twice in the file' }); continue; }
      out.doses.push(r); sofar.push(r);
    }
  }
  // a plan that ends up with nothing new under it is not worth touching
  out.protocols = out.protocols.filter((p) => out.doses.some((x) => x.protocolId === p.id));
  return out;
}
export const spanOf = (x: Dose[]): [Day, Day] => [x.reduce((a, b) => (b.at < a ? b.at : a), x[0].at).slice(0, 10), x.reduce((a, b) => (b.at > a ? b.at : a), x[0].at).slice(0, 10)];
