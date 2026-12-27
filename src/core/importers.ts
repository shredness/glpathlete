import { parseCsv } from './csv';
import { isDay, stampOf } from './dates';
import { guessKind, matchExercise } from './exercises';
import { helpsFromTags, helpsOf, partFromTag, partOf } from './parts';
import { EFFECTS, ownEffect } from './body';
import type { BodyDay, Entry, Exercise, ScanBy, Workout } from './types';
import { ambiguous, LB, parseNum, toKg } from './units';

export type ImportKind = 'hevy' | 'strong' | 'ours' | 'weights' | 'unknown';
export interface ImportResult {
  kind: ImportKind;
  workouts: Workout[];
  newExercises: Exercise[];
  /** lifts already here that this file can put under a part of the body */
  filed: Exercise[];
  body: BodyDay[];
  sets: number;
  /** rows that could not be read, with the reason */
  skipped: { row: number; why: string; /** the exercise, when it is known */ name?: string }[];
  /** exercises with nothing in them that could be used */
  lost: string[];
  /** sets that had a distance, which has no place here */
  far: number;
  /** the file does not say lb or kg, so the person has to */
  needsUnit: boolean;
}

/** A name with its spelling evened out. Every alphabet keeps its letters, or two drugs in Cyrillic would be one. */
export const key = (s: string) => s.normalize('NFKC').trim().toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, '_').replace(/^_|_$/g, '') || s.trim();
// month names as the English, German, Dutch, French, Spanish, Italian and Portuguese apps write them
const MON: [RegExp, string][] = [[/^(jan|ene|gen)/, '01'], [/^(feb|fev)/, '02'], [/^(mar|mrt|maa)/, '03'], [/^(apr|avr|abr)/, '04'], [/^(may|mai|mei|mag)/, '05'], [/^(jun|juin|giu)/, '06'], [/^(jul|juil|lug)/, '07'], [/^(aug|aou|ago)/, '08'], [/^(sep|set)/, '09'], [/^(oct|okt|ott|out)/, '10'], [/^nov/, '11'], [/^(dec|dez|dic)/, '12']];
const month = (w: string) => { const t = w.toLowerCase().normalize('NFD').replace(/\p{M}/gu, ''); return MON.find(([re]) => re.test(t))?.[1] ?? null; };
const p2 = (s: string | number) => String(s).padStart(2, '0');

/** Reads the date styles Hevy, Strong and spreadsheets write. Null when it is ambiguous or unreadable. */
export function readStamp(s: string, order?: 'dmy' | 'mdy' | null): string | null {
  const t = s.trim();
  // a time with a zone is turned into the clock here
  const z = /^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d(?::\d\d)?)(?:\.\d+)?\s*(Z|UTC|[+-]\d\d:?\d\d)$/i.exec(t);
  if (z) { const d = new Date(`${z[1]}T${z[2]}${/^(z|utc)$/i.test(z[3]) ? 'Z' : z[3].replace(/^(...)(\d\d)$/, '$1:$2')}`); if (!Number.isNaN(d.getTime())) return stampOf(d); }
  const clock = /[T ,](\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp])?\.?[Mm]?/.exec(t);
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  let day: string | null = null;
  if (m) day = `${m[1]}-${p2(m[2])}-${p2(m[3])}`;
  else if ((m = /^(\d{1,2})\.? (?:de )?(\p{L}{3,})\.? (?:de )?(\d{4})/u.exec(t)) && month(m[2])) day = `${m[3]}-${month(m[2])}-${p2(m[1])}`;
  else if ((m = /^(\p{L}{3,})\.? (\d{1,2}),? (\d{4})/u.exec(t)) && month(m[1])) day = `${m[3]}-${month(m[1])}-${p2(m[2])}`;
  else if ((m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(t))) day = `${m[3]}-${p2(m[2])}-${p2(m[1])}`;
  else if (order && (m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t))) day = order === 'dmy' ? `${m[3]}-${p2(m[2])}-${p2(m[1])}` : `${m[3]}-${p2(m[1])}-${p2(m[2])}`;
  if (!day || !isDay(day)) return null;
  let hm = '12:00';
  if (clock) { let h = Number(clock[1]); if (clock[3]) h = (h % 12) + (/p/i.test(clock[3]) ? 12 : 0); if (h > 23 || Number(clock[2]) > 59) return null; hm = `${p2(h)}:${clock[2]}`; }
  return `${day}T${hm}`;
}
/** 03/04 could be either way round. A file with a 25/04 or a 04/25 somewhere in it says which. */
export function slashOrder(dates: string[]): 'dmy' | 'mdy' | null {
  let dmy = false, mdy = false;
  for (const s of dates) { const m = /^\s*(\d{1,2})\/(\d{1,2})\/\d{4}/.exec(s); if (m) { if (Number(m[1]) > 12) dmy = true; if (Number(m[2]) > 12) mdy = true; } }
  return dmy === mdy ? null : dmy ? 'dmy' : 'mdy';
}
/** "100", "-20", "100 kg", "1.234,5". Empty is no weight; null is something that could not be read. */
/** `comma` is how the file writes decimals, where that is known: without it "61,235" could be sixty-one or sixty-one thousand. */
export function readWeight(s: string, comma?: boolean | null): { v: number; unit: 'kg' | 'lb' | null } | null {
  const m = /^([-−+]?)\s*([\d.,\s]+?)\s*(kgs?|lbs?)?\.?$/i.exec(s.trim());
  if (!s.trim()) return { v: 0, unit: null };
  if (!m) return null;
  const digits = /^\d{1,3}(\.\d{3})+,\d+$/.test(m[2]) ? m[2].replace(/\./g, '').replace(',', '.') : m[2];
  if (comma !== undefined && ambiguous(digits) && !comma) return null;
  const v = parseNum(comma && ambiguous(digits) ? digits.replace(',', '.') : digits);
  return v === null ? null : { v: m[1] === '-' || m[1] === '−' ? -v : v, unit: m[3] ? (/^k/i.test(m[3]) ? 'kg' : 'lb') : null };
}
/** Stable id, so importing the same file twice changes nothing. */
export const hash = (s: string) => {
  let a = 0x811c9dc5; let b = 5381;
  for (let i = 0; i < s.length; i++) { a = Math.imul(a ^ s.charCodeAt(i), 0x01000193); b = (Math.imul(b, 33) + s.charCodeAt(i)) | 0; }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
};
const slug = (s: string) => 'x-' + (s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'lift') + '-' + hash(s.toLowerCase()).slice(0, 4);

/**
 * What a file adds to workouts already in the log, and nothing else: how long a block took, where the sets are still the
 * same, and that it was an easy day, unless someone has said here that it was not.
 */
export function filledIn(have: Workout[], file: Workout[]): Workout[] {
  const by = new Map(file.map((w) => [w.id, w]));
  return have.flatMap((w) => {
    const f = w.deleted ? undefined : by.get(w.id);
    if (!f) return [];
    const same = (a: Entry, b: Entry) => a.exerciseId === b.exerciseId && a.sets.length === b.sets.length && a.sets.every((s, i) => s.reps === b.sets[i].reps);
    const entries = w.entries.map((e) => { const m = e.mins === undefined ? f.entries.find((x) => x.mins && same(x, e))?.mins : undefined; return m ? { ...e, mins: m } : e; });
    const light = !!f.easy && w.easy === undefined;
    return light || entries.some((e, i) => e !== w.entries[i]) ? [{ ...w, entries, ...(light ? { easy: true, ...(f.deload ? { deload: true } : {}) } : {}) }] : [];
  });
}
export function importCsv(text: string, unit: 'lb' | 'kg', have: Exercise[], stampMs: number): ImportResult {
  const res: ImportResult = { kind: 'unknown', workouts: [], newExercises: [], filed: [], body: [], sets: 0, skipped: [], lost: [], far: 0, needsUnit: false };
  const rows = parseCsv(text);
  if (rows.length < 2) return res;
  const head = rows[0].map(key), line = text.slice(0, text.search(/\r?\n|$/));
  /** whether a column writes its decimals with a comma */
  const commas = (i: number) => (line.split(';').length > line.split(',').length || rows.some((r, k) => k > 0 && /^\s*[-+]?\d+,(\d{1,2}|\d{4,})\s*(kgs?|lbs?)?\s*$/i.test(r[i] ?? '')));
  const col = (...names: string[]) => { for (const n of names) { const i = head.indexOf(n); if (i >= 0) return i; } return -1; };
  const exCol = col('exercise_title', 'exercise_name', 'exercise');
  const repCol = col('reps');

  if (exCol < 0 || repCol < 0) {
    const d = col('date', 'day', 'time', 'timestamp', 'start_date');
    const w = head.findIndex((h) => /^(body_?)?(weight|mass)(_|$)/.test(h) || h === 'value');
    if (d < 0 || w < 0) return res;
    res.kind = 'weights';
    const u = /kg/.test(head[w]) ? 'kg' : /lb|pound/.test(head[w]) ? 'lb' : null;
    res.needsUnit = !u;
    const fatC = head.findIndex((h) => /fat/.test(h) && !/visceral|mass|kg|lb|free/.test(h)), leanC = head.findIndex((h, i) => /^(lean|fat_free)/.test(h) && !/%/.test(rows[0][i])), waistC = head.findIndex((h) => /^waist/.test(h)), pulseC = head.findIndex((h) => /^resting_(pulse|heart)/.test(h));
    const proC = col('protein_g'), enC = col('energy_1_to_5'), noteC = col('note', 'notes'), sleepC = col('sleep_hours'), hrvC = col('hrv_ms'), chairC = col('chair_stands'), gripC = col('grip_kg'), fxC = col('side_effects'), byC = col('measured_with'), dec = commas(w);
    const order = slashOrder(rows.slice(1).map((r) => r[d] ?? ''));
    const seen = new Map<string, BodyDay>();
    rows.slice(1).forEach((r, i) => {
      const at = readStamp(r[d] ?? '', order); const got = readWeight(r[w] ?? '', dec), v = got?.v ?? null;
      if (!at) return void res.skipped.push({ row: i + 2, why: 'Date not understood' });
      const none = !(r[w] ?? '').trim();
      if (!none && (v === null || v <= 0)) return void res.skipped.push({ row: i + 2, why: 'Weight not understood' });
      const fileU = got?.unit ?? u ?? unit, kg = none ? undefined : toKg(v!, fileU);
      if (kg !== undefined && (kg < 25 || kg > 400)) return void res.skipped.push({ row: i + 2, why: 'Weight out of range' });
      const day = at.slice(0, 10);
      const rec: BodyDay = { id: day, ...(kg === undefined ? {} : { kg }), updatedAt: stampMs };
      // the other columns a scale or a scan writes; one that makes no sense is left out and the weight kept
      const at2 = (i: number, lo: number, hi: number, f = 1) => { const x = i < 0 ? null : readWeight((r[i] ?? '').replace('%', ''), commas(i)); return x?.v && x.v * f >= lo && x.v * f <= hi ? Math.round(x.v * f * 100) / 100 : undefined; };
      const more = { fatPct: at2(fatC, 2, 75), leanKg: at2(leanC, 15, 150, /lb|pound/.test(head[leanC] ?? '') || (!/kg/.test(head[leanC] ?? '') && fileU === 'lb') ? LB : 1), waistCm: at2(waistC, 40, 250, /(_|^)in(ch|ches)?($|_)/.test(head[waistC] ?? '') || (!/cm/.test(head[waistC] ?? '') && fileU === 'lb') ? 2.54 : 1), pulse: at2(pulseC, 25, 220), proteinG: at2(proC, 1, 600), energy: at2(enC, 1, 5), sleepH: at2(sleepC, 0.5, 20), hrv: at2(hrvC, 5, 300), chair: at2(chairC, 1, 100), gripKg: at2(gripC, 1, 150) };
      if (/%/.test(r[leanC] ?? '') || (kg !== undefined && (more.leanKg ?? 0) > kg * 1.02)) more.leanKg = undefined;
      for (const [k, x] of Object.entries(more)) if (x !== undefined) (rec as any)[k] = x;
      const by = (byC >= 0 ? r[byC] ?? '' : '').trim().toLowerCase();
      if ((rec.fatPct || rec.leanKg) && ['dexa', 'bia', 'scale', 'other'].includes(by)) rec.scan = by as ScanBy;
      // "Nausea 2; Cold hands 1", as this app writes them
      const fx = (fxC >= 0 ? r[fxC] ?? '' : '').split(';').flatMap((x) => { const m = /^\s*(.+?)\s+([1-3])\s*$/.exec(x); return m ? [[EFFECTS.find((e) => e.name.toLowerCase() === m[1].toLowerCase())?.id ?? ownEffect(m[1]), Number(m[2])] as const] : []; });
      if (fx.length) rec.effects = Object.fromEntries(fx);
      const said = (noteC >= 0 ? r[noteC] ?? '' : '').trim().slice(0, 2000);
      if (said) rec.note = said;
      if (Object.keys(rec).length < 3) return void res.skipped.push({ row: i + 2, why: 'No weight' });
      seen.set(day, rec);
    });
    res.body = [...seen.values()];
    return res;
  }

  const hevy = col('exercise_title') >= 0, ours = col('reps_left') >= 0 && col('weight_kg') >= 0;
  res.kind = ours ? 'ours' : hevy ? 'hevy' : 'strong';
  const dCol = col('start_time', 'date', 'workout_date');
  const endCol = ours ? col('end') : col('end_time'), missCol = ours ? col('missed') : -1, linkCol = ours ? col('with_next') : -1, kindCol = ours ? col('kind') : -1, shareCol = ours ? col('share') : -1, partCol = ours ? col('part') : -1, dec = commas(head.findIndex((h) => /^weight(_|$)/.test(h) && !/unit/.test(h)));
  const nameCol = col('title', 'workout_name', 'workout');
  const wCol = head.findIndex((h) => /^weight(_|$)/.test(h) && !/unit/.test(h));
  const wuCol = col('weight_unit');
  const typeCol = col('set_type', 'set_order');
  const rpeCol = col('rpe');
  const secCol = col('duration_seconds', 'seconds'), superCol = hevy ? col('superset_id') : -1, exNoteCol = col('exercise_notes', 'notes', 'exercise_note'), dropCol = ours ? col('drop') : -1, minsCol = ours ? col('minutes_in_all') : -1;
  const farCol = head.findIndex((h) => /^distance/.test(h));
  const read = new Set<string>();
  const supers = new Map<Entry, string>(), notes = new Map<Entry, Set<string>>();
  const noteCol = col('description', 'workout_notes', 'workout_note');
  const headUnit = wCol >= 0 ? (/kg/.test(head[wCol]) ? 'kg' : /lb/.test(head[wCol]) ? 'lb' : null) : null;
  res.needsUnit = !headUnit && wuCol < 0;
  const timeCol = ours ? col('time') : -1, warmCol = col('warm_up'), easyCol = ours ? col('easy') : -1, leftCol = ours ? col('reps_left') : -1;
  const order = slashOrder(rows.slice(1).map((r) => r[dCol] ?? ''));
  const pool = [...have], tagged = new Set<string>();
  const by = new Map<string, Workout>();
  rows.slice(1).forEach((r, i) => {
    const when = `${r[dCol] ?? ''}${timeCol >= 0 ? ` ${r[timeCol]}` : ''}`;
    const at = readStamp(when, order);
    const exName = (r[exCol] ?? '').trim();
    if (!at) return void res.skipped.push({ row: i + 2, why: 'Date not understood' });
    if (!exName) return void res.skipped.push({ row: i + 2, why: 'No exercise name' });
    const type = (r[typeCol] ?? '').trim().toLowerCase();
    if (/rest|note/.test(type)) return;
    const reps = parseNum(r[repCol] ?? '');
    const secs = secCol >= 0 ? parseNum(r[secCol] ?? '') : null, bare = reps === null || reps < 1;
    const missed = missCol >= 0 && r[missCol] === 'yes';
    if (bare && !(secs && secs >= 1) && !missed) return void res.skipped.push({ row: i + 2, why: 'No reps or time', name: exName });
    const rowUnit = wuCol >= 0 ? (/kg/i.test(r[wuCol] ?? '') ? 'kg' : 'lb') : headUnit ?? unit;
    const got = wCol >= 0 ? readWeight(r[wCol] ?? '', dec) : { v: 0, unit: null };
    if (!got) return void res.skipped.push({ row: i + 2, why: ambiguous(r[wCol] ?? '') ? `${r[wCol]} is read differently from country to country` : `Weight not understood: ${r[wCol]}`, name: exName });
    if (toKg(Math.abs(got.v), got.unit ?? rowUnit) > 1000) return void res.skipped.push({ row: i + 2, why: `${r[wCol]} is more than anyone has lifted`, name: exName });
    let ex = matchExercise(exName, pool);
    const tags = partCol >= 0 ? (r[partCol] ?? '').split('/') : [], part = partFromTag(tags[0] ?? ''), helps = helpsFromTags(tags);
    // two names in a file can be one lift here, and the first of them speaks for it
    if (ex && tags[0] && !tagged.has(ex.id)) {
      tagged.add(ex.id);
      const was = ex, next = part && ['Other', 'Arms'].includes(was.area) && !was.filed ? { ...was, area: part } : was;
      const key = (xs: string[]) => xs.filter((a) => a !== partOf(next)).sort().join(), own = helps && !was.helpsSet && key(helps) !== key(helpsOf(next));
      if (own || next !== was) { ex = own ? { ...next, helps } : next; pool[pool.indexOf(was)] = ex; res.filed.push(ex); }
    }
    if (!ex) {
      // a "plank tap" is counted in reps, whatever its name says
      const told = kindCol >= 0 ? (r[kindCol] ?? '') : '', share = shareCol >= 0 ? parseNum(r[shareCol] ?? '') : null;
      const guess = guessKind(exName), g = ['weight', 'bodyweight', 'assisted', 'time'].includes(told) ? { kind: told as Exercise['kind'], ...(share !== null ? { share } : {}) } : bare && !missed ? { kind: 'time' as const } : guess.kind === 'time' ? { kind: 'bodyweight' as const, share: 0.6 } : guess;
      ex = { id: slug(exName), name: exName, area: part ?? 'Other', ...(helps ? { helps } : {}), ...g, updatedAt: stampMs };
      pool.push(ex); tagged.add(ex.id);
      res.newExercises.push(ex);
    }
    if (bare && ex.kind !== 'time' && !missed) return void res.skipped.push({ row: i + 2, why: 'A timed set on a lift counted in reps', name: exName });
    if (!bare && ex.kind === 'time') return void res.skipped.push({ row: i + 2, why: 'Reps on a lift counted in seconds', name: exName });
    if (got.v < 0 && ex.kind !== 'assisted') return void res.skipped.push({ row: i + 2, why: 'A weight below zero, on a lift that is not assisted', name: exName });
    const wName = (r[nameCol] ?? '').trim() || 'Workout';
    const k = `${when}|${wName}`;
    let wo = by.get(k);
    if (!wo) {
      const end = endCol >= 0 ? readStamp(r[endCol] ?? '', order) : null;
      wo = { id: `imp-${hash(k)}`, name: wName, start: at, ...(end ? { end } : { end: at }), entries: [], source: res.kind, updatedAt: stampMs };
      const note = noteCol >= 0 ? (r[noteCol] ?? '').trim() : '';
      if (note) wo.note = note;
      if (easyCol >= 0 && ['yes', 'deload'].includes(r[easyCol])) { wo.easy = true; if (r[easyCol] === 'deload') wo.deload = true; }
      by.set(k, wo);
    }
    let en: Entry | undefined = wo.entries.find((e) => e.exerciseId === ex!.id);
    if (!en) { en = { exerciseId: ex.id, sets: [] }; wo.entries.push(en); }
    const said = exNoteCol >= 0 ? (r[exNoteCol] ?? '').trim() : '';
    if (said && !(notes.get(en)?.has(said))) { notes.set(en, (notes.get(en) ?? new Set()).add(said)); en.note = en.note ? `${en.note}\n${said}` : said; }
    const sup = superCol >= 0 ? (r[superCol] ?? '').trim() : '';
    if (sup) supers.set(en, sup);
    const took = minsCol >= 0 ? parseNum(r[minsCol] ?? '') : null;
    if (took && took > 0 && took <= 1440) en.mins = Number(((en.mins ?? 0) + took).toFixed(2));
    if (linkCol >= 0 && r[linkCol] === 'yes') en.link = true;
    const rpe = rpeCol >= 0 ? parseNum(r[rpeCol] ?? '') : null;
    const rir = leftCol >= 0 ? parseNum(r[leftCol] ?? '') : null;
    en.sets.push({ kg: toKg(Math.abs(got.v), got.unit ?? rowUnit), reps: missed ? 0 : Math.round(bare ? secs! : reps!), done: true, ...(missed ? { missed } : {}), ...(rpe !== null && rpe >= 5 && rpe <= 10 ? { rir: 10 - rpe } : rir !== null ? { rir } : /^f/.test(type) ? { rir: 0 } : {}), ...(/^d/.test(type) || (dropCol >= 0 && r[dropCol] === 'yes') ? { drop: true } : {}), ...(/^w/.test(type) || (warmCol >= 0 && r[warmCol] === 'yes') ? { warm: true } : {}) });
    if (farCol >= 0 && (parseNum(r[farCol] ?? '') ?? 0) > 0) res.far++;
    read.add(exName);
    res.sets++;
  });
  res.lost = [...new Set(res.skipped.flatMap((x) => (x.name && !read.has(x.name) ? [x.name] : [])))];
  for (const w of by.values()) w.entries.forEach((e, i) => { const g = supers.get(e), next = w.entries[i + 1]; if (g && next && supers.get(next) === g) e.link = true; });
  res.workouts = [...by.values()].sort((a, b) => a.start.localeCompare(b.start));
  return res;
}
