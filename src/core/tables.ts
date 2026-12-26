import { effectName } from './body';
import { vialName } from './portion';
import { siteName } from './sites';
import type { Data } from './types';

export type CsvKind = 'workouts' | 'doses' | 'body';
/** The spreadsheets this app writes. New columns go at the end, and the importer reads every one of them back. */
export function csvRows(kind: CsvKind, d: Data): (string | number | undefined)[][] {
  const exOf = (id: string) => d.exercises.find((e) => e.id === id) ?? { name: id, kind: 'weight' as const, share: undefined };
  let rows: (string | number | undefined)[][];
  if (kind === 'workouts') {
    rows = [['date', 'time', 'workout', 'easy', 'exercise', 'set', 'warm_up', 'weight_kg', 'reps', 'reps_left', 'drop', 'seconds', 'exercise_note', 'missed', 'end', 'workout_note', 'with_next', 'kind', 'share', 'minutes_in_all']];
    for (const w of d.workouts.filter((x) => !x.deleted).sort((a, b) => a.start.localeCompare(b.start))) for (const e of w.entries) e.sets.forEach((s, i) => rows.push([w.start.slice(0, 10), w.start.slice(11), w.name, w.deload && w.easy ? 'deload' : w.easy ? 'yes' : '', exOf(e.exerciseId).name, i + 1, s.warm ? 'yes' : '', Number(s.kg.toFixed(3)), exOf(e.exerciseId).kind === 'time' ? undefined : s.reps, s.rir, s.drop ? 'yes' : '', exOf(e.exerciseId).kind === 'time' ? s.reps : undefined, i ? undefined : e.note, s.missed ? 'yes' : '', w.end, i ? undefined : w.note, e.link ? 'yes' : '', exOf(e.exerciseId).kind, exOf(e.exerciseId).share, i ? undefined : e.mins]));
  } else if (kind === 'doses') {
    rows = [['date', 'time', 'peptide', 'status', 'amount', 'unit', 'site', 'reason', 'note', 'vial', 'batch', 'second_vial_amount', 'spot_reacted']];
    for (const x of d.doses.filter((y) => !y.deleted).sort((a, b) => a.at.localeCompare(b.at))) rows.push([x.at.slice(0, 10), x.at.slice(11), d.protocols.find((p) => p.id === x.protocolId)?.name ?? '', x.status, x.amount, x.unit, x.site && siteName(x.site), x.reason, x.note, ...((v) => [v && vialName(v, '1999', d.protocols.find((p) => p.id === x.protocolId)?.route), v?.batch])(d.vials.find((v) => v.id === x.vialId)), x.split?.amount, x.reacted ? 'yes' : '']);
  } else {
    rows = [['date', 'weight_kg', 'waist_cm', 'body_fat_pct', 'protein_g', 'energy_1_to_5', 'side_effects', 'note', 'resting_pulse', 'chair_stands', 'grip_kg', 'lean_mass_kg', 'measured_with', 'sleep_hours', 'hrv_ms']];
    for (const b of d.body.filter((y) => !y.deleted).sort((a, c) => a.id.localeCompare(c.id))) rows.push([b.id, b.kg && Number(b.kg.toFixed(3)), b.waistCm, b.fatPct, b.proteinG, b.energy, Object.entries(b.effects ?? {}).filter(([, v]) => v > 0).map(([k, v]) => `${effectName(k)} ${v}`).join('; '), b.note, b.pulse, b.chair, b.gripKg && Number(b.gripKg.toFixed(1)), b.leanKg && Number(b.leanKg.toFixed(2)), b.scan, b.sleepH, b.hrv]);
  }
  return rows;
}
