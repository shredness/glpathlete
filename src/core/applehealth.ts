import type { BodyDay } from './types';
import { CM_PER_IN, toKg } from './units';
import { zipList, zipOpen } from './zip';

/** What this app has a place for. Everything else in the export is passed over and never kept. */
export type HealthKind = 'kg' | 'pulse' | 'proteinG' | 'waistCm';
const KINDS: Record<string, HealthKind> = { BodyMass: 'kg', RestingHeartRate: 'pulse', DietaryProtein: 'proteinG', WaistCircumference: 'waistCm' };
export interface HealthImport { days: BodyDay[]; count: Record<HealthKind, number> }

/** The main XML in Apple's zip, as a stream, so a file of a gigabyte never has to fit in memory. Its name changes with the language, so it is found by size. */
async function openXml(file: Blob): Promise<ReadableStream<Uint8Array<ArrayBuffer>>> {
  const all = await zipList(file);
  if (!all) return file.stream();
  const best = all.filter((e) => /\.xml$/i.test(e.name) && !/cda/i.test(e.name)).sort((a, b) => b.full - a.full)[0];
  if (!best) throw new Error('none');
  return zipOpen(file, best);
}

// a meal's own records are listed twice, on their own and again inside its correlation, so the inside ones are passed over
const RECORD = /<Record type="HKQuantityTypeIdentifier(BodyMass|RestingHeartRate|DietaryProtein|WaistCircumference)"[^>]*>|<\/?Correlation\b[^>]*>/g;
const attr = (tag: string, name: string) => tag.match(new RegExp(` ${name}="([^"]*)"`))?.[1] ?? '';
const ok: Record<HealthKind, [number, number]> = { kg: [25, 400], pulse: [25, 200], proteinG: [1, 600], waistCm: [40, 250] };
const read = (kind: HealthKind, v: number, unit: string): number | null => {
  const x = kind === 'kg' ? (unit === 'kg' ? v : unit === 'lb' ? toKg(v, 'lb') : unit === 'g' ? v / 1000 : unit === 'st' ? toKg(v * 14, 'lb') : NaN)
    : kind === 'waistCm' ? (unit === 'cm' ? v : unit === 'in' ? v * CM_PER_IN : unit === 'm' ? v * 100 : NaN)
      : kind === 'proteinG' ? (unit === 'g' ? v : unit === 'oz' ? v * 28.349523 : NaN) : unit === 'count/min' ? v : NaN;
  return Number.isFinite(x) ? x : null;
};

/**
 * Weight is the first reading of a day, before meals and water. Pulse is the last one, which Apple updates through the day.
 * Protein is added up within one app and never across two, since two apps often hold the same meals: the larger one counts.
 */
export async function readHealth(file: Blob, today: string, onPart?: (share: number) => void): Promise<HealthImport> {
  const src = (await openXml(file)).getReader(), text = new TextDecoder();
  const first = new Map<string, [string, number]>(), last = new Map<string, [string, number]>(), waist = new Map<string, [string, number]>(), food = new Map<string, Map<string, number>>();
  let buf = '', seen = 0, health = false, inside = false, tick = 0;
  for (;;) {
    const { value, done } = await src.read();
    if (value) { buf += text.decode(value, { stream: true }); seen += value.byteLength; }
    if (!health && /<HealthData/.test(buf)) health = true;
    for (const m of buf.matchAll(RECORD)) {
      if (!m[1]) { inside = m[0][1] !== '/' && !m[0].endsWith('/>'); continue; }
      if (inside) continue;
      const kind = KINDS[m[1]], at = attr(m[0], 'startDate'), day = at.slice(0, 10), v = read(kind, Number(attr(m[0], 'value')), attr(m[0], 'unit'));
      if (v === null || !/^\d{4}-\d\d-\d\d$/.test(day) || day > today) continue;
      if (kind === 'proteinG') { const by = food.get(day) ?? food.set(day, new Map()).get(day)!, who = attr(m[0], 'sourceName'); by.set(who, (by.get(who) ?? 0) + v); continue; }
      const [lo, hi] = ok[kind];
      if (v < lo || v > hi) continue;
      const to = kind === 'kg' ? first : kind === 'pulse' ? last : waist, was = to.get(day);
      if (!was || (kind === 'kg' ? at < was[0] : at >= was[0])) to.set(day, [at, v]);
    }
    // a record cut in two by the end of a part waits for the rest of it
    const cut = buf.lastIndexOf('<'); buf = done ? '' : cut >= 0 && buf.indexOf('>', cut) < 0 ? buf.slice(cut) : '';
    if (++tick % 200 === 0) { onPart?.(seen); await new Promise((r) => setTimeout(r)); }
    if (done) break;
    if (!health && seen > 5e6) { void src.cancel(); break; }
  }
  if (!health) throw new Error('none');
  const days = new Map<string, BodyDay>(), count = { kg: 0, pulse: 0, proteinG: 0, waistCm: 0 };
  const put = (day: string, k: HealthKind, v: number) => { const d = days.get(day) ?? days.set(day, { id: day, updatedAt: 0 }).get(day)!; d[k] = v; count[k]++; };
  for (const [d, [, v]] of first) put(d, 'kg', Number(v.toFixed(3)));
  for (const [d, [, v]] of last) put(d, 'pulse', Math.round(v));
  for (const [d, [, v]] of waist) put(d, 'waistCm', Number(v.toFixed(1)));
  for (const [d, by] of food) { const g = Math.round(Math.max(...by.values())); if (g >= ok.proteinG[0] && g <= ok.proteinG[1]) put(d, 'proteinG', g); }
  return { days: [...days.values()].sort((a, b) => a.id.localeCompare(b.id)), count };
}
