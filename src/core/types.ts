/** Everything stored. Weights are kg, volumes mL, times local ("2026-12-25", "2026-12-25T08:00"). */
export type Day = string;
export type Stamp = string;

export interface Rec {
  id: string;
  /** ms since epoch; the newer copy wins when two backups are merged */
  updatedAt: number;
  /** kept as a marker so a deletion survives a merge */
  deleted?: boolean;
}

export type DoseUnit = 'mg' | 'mcg' | 'IU';
export type Route = 'injection' | 'nasal' | 'oral' | 'topical';

export interface Schedule {
  every: 'days' | 'weekdays' | 'asNeeded';
  /** every n days, counted from the step's start */
  n: number;
  /** 0 = Sunday */
  days: number[];
  times: string[];
  /** days on, then days off, counted from the step's start, or from a day of its own */
  cycle?: { on: number; off: number; from?: Day };
  /** where every n days is counted from, when that is not the step's start */
  from?: Day;
}

/** A dose and schedule from a date. A dose change is a new step, so the past is never rewritten. */
export interface Step {
  id: string;
  from: Day;
  amount: number;
  schedule: Schedule;
  /** days on and off are counted afresh from here */
  newCycle?: boolean;
}

export interface Protocol extends Rec {
  name: string;
  compoundId: string | null;
  route: Route;
  unit: DoseUnit;
  steps: Step[];
  /** last day it applies, or null while running */
  endDate: Day | null;
  color: number;
  notes?: string;
  /** stretches it was stopped for, both days included, so they are never counted as missed */
  pauses?: { from: Day; to: Day }[];
}

export interface Dose extends Rec {
  protocolId: string;
  at: Stamp;
  /** the planned slot this answers: "2026-12-25#08:00" */
  slot?: string;
  status: 'taken' | 'skipped';
  amount: number;
  unit: DoseUnit;
  /** minutes ahead of UTC where it was taken, so hours between doses stay true across time zones */
  off?: number;
  site?: string;
  vialId?: string;
  /** the part that came from a second vial, when one could not cover it */
  split?: { vialId: string; amount: number };
  /** the spot turned red, itchy or swollen afterwards */
  reacted?: boolean;
  /** deleted along with this peptide, so it comes back with it */
  goneWith?: string;
  reason?: string;
  note?: string;
}

export interface Vial extends Rec {
  protocolId: string;
  goneWith?: string;
  /** total in the vial, in the protocol's unit family */
  amount: number;
  unit: DoseUnit;
  /** other compounds in a blend, for the record; the dose counts `amount` */
  blend?: { name: string; amount: number; unit: DoseUnit }[];
  waterMl: number | null;
  mixedOn: Day | null;
  useWithinDays: number | null;
  expiresOn?: Day | null;
  finishedOn?: Day | null;
  /** what was still in it when it was thrown away */
  thrownAway?: number;
  /** capsules and tablets: how much one holds, in `unit` */
  each?: number;
  /** a pen instead of a vial: 'single' holds one dose (`each`) and is thrown away, 'dial' is set to the dose */
  pen?: 'single' | 'dial';
  /** came as a liquid, so nobody added water; `waterMl` is then its volume */
  ready?: boolean;
  /** nasal sprays: mL in one spray */
  sprayMl?: number;
  /** correction for waste, in the vial's unit; positive means less left */
  lost: number;
  batch?: string;
  cost?: number;
  addedOn: Day;
}

export interface WorkSet {
  kg: number;
  reps: number;
  /** reps to spare */
  rir?: number;
  warm?: boolean;
  /** taken straight after the set above it, with less weight */
  drop?: boolean;
  /** tried and not made: kept with no reps, and never counted */
  missed?: boolean;
  done: boolean;
}
export interface Entry {
  exerciseId: string;
  sets: WorkSet[];
  /** done back to back with the exercise after it */
  link?: boolean;
  note?: string;
  /** the minutes all its sets were done in, for a lift done against the clock */
  mins?: number;
}
export interface Workout extends Rec {
  name: string;
  start: Stamp;
  end?: Stamp;
  /** a planned light day: kept in the log, left out of strength */
  easy?: boolean;
  /** easy because it fell in a deload, said by the app it came from */
  deload?: boolean;
  entries: Entry[];
  note?: string;
  source?: string;
  /** how long it took, counted and not read off two clocks, which midnight and a time change upset */
  mins?: number;
  /** only while it is open: when it was started, ms, and whether it is being written down afterwards */
  begun?: number;
  past?: boolean;
}

/** A timed lift keeps its seconds where the others keep reps. It has no one-rep max, so it stays out of the strength line. */
export type LiftKind = 'weight' | 'bodyweight' | 'assisted' | 'time';
export interface Exercise extends Rec {
  name: string;
  area: string;
  /** someone chose the area, so 'Other' is an answer and not a gap */
  filed?: boolean;
  /** the parts it works as well, each at half a set; left out, the name says */
  helps?: string[];
  /** someone chose them, so an import leaves them be */
  helpsSet?: boolean;
  kind: LiftKind;
  /** share of bodyweight moved, for bodyweight lifts */
  share?: number;
  /** scored by all the reps of a session, not by its best set; left out, only swings are */
  total?: boolean;
  /** the minutes a session of it usually has, for the ones that do not say */
  mins?: number;
  /** what its bar weighs, 0 for no bar; left out, the usual bar for that lift */
  barKg?: number;
  /** its own rest, when the usual one does not suit it */
  restSec?: number;
  /** the lifter's own rule for adding weight: every working set at `hi` reps, then `stepKg` more from `lo` */
  rule?: { lo: number; hi: number; stepKg: number };
}
export interface Routine extends Rec {
  name: string;
  items: { exerciseId: string; sets: number; reps: number; link?: boolean }[];
  order: number;
}

/** id is the day */
export type ScanBy = 'dexa' | 'bia' | 'scale' | 'other';
export interface BodyDay extends Rec {
  kg?: number;
  waistCm?: number;
  fatPct?: number;
  /** lean mass as a scan gave it, never worked out here */
  leanKg?: number;
  /** what measured the fat and the lean: two methods are not compared */
  scan?: ScanBy;
  proteinG?: number;
  /** 1 to 5 */
  energy?: number;
  /** 0 none, 1 mild, 2 moderate, 3 severe */
  effects?: Record<string, number>;
  /** resting, beats a minute */
  pulse?: number;
  /** hours slept in the night that ended this day */
  sleepH?: number;
  /** overnight average, ms, as the watch gave it */
  hrv?: number;
  /** times stood up from a chair in 30 seconds */
  chair?: number;
  /** best reading on a grip meter */
  gripKg?: number;
  note?: string;
  /** taken out on purpose, so merging an older copy of this day does not put them back */
  cleared?: string[];
  /** when each thing here was last changed, ms, so two phones can be joined field by field */
  when?: Record<string, number>;
}

export interface Settings extends Rec {
  weightUnit: 'lb' | 'kg';
  lengthUnit: 'in' | 'cm';
  /** the day "since you started" counts from */
  startDay: Day | null;
  proteinGoal: number | null;
  barrel: BarrelId;
  tested: boolean;
  theme: 'auto' | 'light' | 'dark';
  /** the day a training week begins on, 0 is Sunday. Doses keep their own days. */
  weekStart: number;
  /** where workouts are written down: in this app while training or afterwards, or in another app that is imported from */
  logging: Logging;
  restSec: number;
  restSound: boolean;
  /** keep the screen on while a rest is counting */
  restAwake: boolean;
  lastBackup: Day | null;
  /** first record made on this device, for the backup nudge */
  firstUse: Day | null;
  /** the protocol whose doses strength is compared with */
  mainProtocolId: string | null;
  dismissed: Record<string, Day>;
  sample: boolean;
  onboarded: boolean;
  calendarNames: boolean;
  /** when the last calendar file was made, ms; a plan changed after it makes the file out of date */
  calendarMade: number | null;
  /** the order of Today and what is hidden there, see core/layout.ts; null is the usual one */
  today: string | null;
}

export type Logging = 'live' | 'after' | 'app';
export type BarrelId = 'u100-30' | 'u100-50' | 'u100-100' | 'u40-100';

/** Time away from training. Nothing lifted during it counts, and no warning is made of coming back from it. */
export interface Break extends Rec {
  from: Day;
  /** last day of it, or null while it goes on */
  to: Day | null;
  why: 'trip' | 'ill' | 'hurt' | 'rest';
  /** only these lifts are set aside; left out, all training is */
  lifts?: string[];
  note?: string;
}

export interface Data {
  settings: Settings;
  protocols: Protocol[];
  doses: Dose[];
  vials: Vial[];
  workouts: Workout[];
  exercises: Exercise[];
  routines: Routine[];
  body: BodyDay[];
  breaks: Break[];
}
export type Collection = Exclude<keyof Data, 'settings'>;
export const COLLECTIONS: Collection[] = ['protocols', 'doses', 'vials', 'workouts', 'exercises', 'routines', 'body', 'breaks'];
