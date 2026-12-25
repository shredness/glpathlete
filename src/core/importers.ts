import { parseCsv } from './csv';
import { isDay } from './dates';
import { guessKind, matchExercise } from './exercises';
import type { BodyDay, Entry, Exercise, Workout } from './types';
import { parseNum, toKg } from './units';

export type ImportKind = 'hevy' | 'strong' | 'weights' | 'unknown';
export interface ImportResult {
  kind: ImportKind;
  workouts: Workout[];
  newExercises: Exercise[];
  body: BodyDay[];
  sets: number;
  /** rows that could not be read, with the reason */
  skipped: { row: number; why: string }[];
  /** the file does not say lb or kg, so the person has to */
  needsUnit: boolean;
}

const key = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const MON: Record<string, string> = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
const p2 = (s: string | number) => String(s).padStart(2, '0');

/** Reads the date styles Hevy, Strong and spreadsheets write. Null when it is ambiguous or unreadable. */
export function readStamp(s: string): string | null {
  const t = s.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2}))?/.exec(t);
  let day: string | null = null;
  let hm = '';
  if (m) { day = `${m[1]}-${p2(m[2])}-${p2(m[3])}`; hm = m[4] ? `${p2(m[4])}:${m[5]}` : ''; }
  else if ((m = /^(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4})(?:,? (\d{1,2}):(\d{2}))?/.exec(t)) && MON[m[2].toLowerCase()]) {
    day = `${m[3]}-${MON[m[2].toLowerCase()]}-${p2(m[1])}`; hm = m[4] ? `${p2(m[4])}:${m[5]}` : '';
  } else if ((m = /^([A-Za-z]{3})[a-z]* (\d{1,2}),? (\d{4})(?:,? (\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?)?/.exec(t)) && MON[m[1].toLowerCase()]) {
    day = `${m[3]}-${MON[m[1].toLowerCase()]}-${p2(m[2])}`;
    if (m[4]) { let h = Number(m[4]); if (m[6]) h = (h % 12) + (/p/i.test(m[6]) ? 12 : 0); hm = `${p2(h)}:${m[5]}`; }
  }
  if (!day || !isDay(day)) return null;
  return `${day}T${hm || '12:00'}`;
}
/** Stable id, so importing the same file twice changes nothing. */
const hash = (s: string) => {
  let a = 0x811c9dc5; let b = 5381;
  for (let i = 0; i < s.length; i++) { a = Math.imul(a ^ s.charCodeAt(i), 0x01000193); b = (Math.imul(b, 33) + s.charCodeAt(i)) | 0; }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
};
const slug = (s: string) => 'x-' + (s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'lift') + '-' + hash(s.toLowerCase()).slice(0, 4);

export function importCsv(text: string, unit: 'lb' | 'kg', have: Exercise[], stampMs: number): ImportResult {
  const res: ImportResult = { kind: 'unknown', workouts: [], newExercises: [], body: [], sets: 0, skipped: [], needsUnit: false };
  const rows = parseCsv(text);
  if (rows.length < 2) return res;
  const head = rows[0].map(key);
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
    const seen = new Map<string, BodyDay>();
    rows.slice(1).forEach((r, i) => {
      const at = readStamp(r[d] ?? ''); const v = parseNum((r[w] ?? '').replace(/[a-z ]+$/i, ''));
      if (!at) return void res.skipped.push({ row: i + 2, why: 'Date not understood' });
      if (v === null || v <= 0) return void res.skipped.push({ row: i + 2, why: 'No weight' });
      const kg = toKg(v, u ?? unit);
      if (kg < 25 || kg > 400) return void res.skipped.push({ row: i + 2, why: 'Weight out of range' });
      const day = at.slice(0, 10);
      seen.set(day, { id: day, kg, updatedAt: stampMs });
    });
    res.body = [...seen.values()];
    return res;
  }

  const hevy = col('exercise_title') >= 0;
  res.kind = hevy ? 'hevy' : 'strong';
  const dCol = col('start_time', 'date', 'workout_date');
  const endCol = col('end_time');
  const nameCol = col('title', 'workout_name', 'workout');
  const wCol = head.findIndex((h) => /^weight(_|$)/.test(h) && !/unit/.test(h));
  const wuCol = col('weight_unit');
  const typeCol = col('set_type', 'set_order');
  const rpeCol = col('rpe');
  const noteCol = col('description', 'workout_notes');
  const headUnit = wCol >= 0 ? (/kg/.test(head[wCol]) ? 'kg' : /lb/.test(head[wCol]) ? 'lb' : null) : null;
  res.needsUnit = !headUnit && wuCol < 0;
  const pool = [...have];
  const by = new Map<string, Workout>();
  rows.slice(1).forEach((r, i) => {
    const at = readStamp(r[dCol] ?? '');
    const exName = (r[exCol] ?? '').trim();
    if (!at) return void res.skipped.push({ row: i + 2, why: 'Date not understood' });
    if (!exName) return void res.skipped.push({ row: i + 2, why: 'No exercise name' });
    const type = (r[typeCol] ?? '').trim().toLowerCase();
    if (/rest|note/.test(type)) return;
    const reps = parseNum(r[repCol] ?? '');
    if (reps === null || reps < 1) return void res.skipped.push({ row: i + 2, why: 'No reps (timed or distance set)' });
    const rowUnit = wuCol >= 0 ? (/kg/i.test(r[wuCol] ?? '') ? 'kg' : 'lb') : headUnit ?? unit;
    const w = wCol >= 0 ? parseNum(r[wCol] ?? '') ?? 0 : 0;
    let ex = matchExercise(exName, pool);
    if (!ex) {
      const g = guessKind(exName);
      ex = { id: slug(exName), name: exName, area: 'Other', ...g, updatedAt: stampMs };
      pool.push(ex);
      res.newExercises.push(ex);
    }
    const wName = (r[nameCol] ?? '').trim() || 'Workout';
    const k = `${r[dCol]}|${wName}`;
    let wo = by.get(k);
    if (!wo) {
      const end = endCol >= 0 ? readStamp(r[endCol] ?? '') : null;
      wo = { id: `imp-${hash(k)}`, name: wName, start: at, ...(end ? { end } : { end: at }), entries: [], source: res.kind, updatedAt: stampMs };
      const note = noteCol >= 0 ? (r[noteCol] ?? '').trim() : '';
      if (note) wo.note = note;
      by.set(k, wo);
    }
    let en: Entry | undefined = wo.entries.find((e) => e.exerciseId === ex!.id);
    if (!en) { en = { exerciseId: ex.id, sets: [] }; wo.entries.push(en); }
    const rpe = rpeCol >= 0 ? parseNum(r[rpeCol] ?? '') : null;
    en.sets.push({ kg: toKg(Math.abs(w), rowUnit), reps: Math.round(reps), done: true, ...(rpe !== null && rpe >= 5 && rpe <= 10 ? { rir: 10 - rpe } : {}), ...(/^w/.test(type) ? { warm: true } : {}) });
    res.sets++;
  });
  res.workouts = [...by.values()].sort((a, b) => a.start.localeCompare(b.start));
  return res;
}
