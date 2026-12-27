import type { Exercise, LiftKind, Routine } from './types';

const E = (id: string, name: string, area: string, kind: LiftKind = 'weight', share?: number): Exercise => ({ id, name, area, kind, ...(share ? { share } : {}), updatedAt: 0 });
export const AREAS = ['Legs', 'Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Core', 'Full body', 'Other'];
export const EXERCISES: Exercise[] = [
  E('squat', 'Back squat', 'Legs'), E('front-squat', 'Front squat', 'Legs'), E('leg-press', 'Leg press', 'Legs'), E('hack-squat', 'Hack squat', 'Legs'),
  E('split-squat', 'Bulgarian split squat', 'Legs'), E('lunge', 'Lunge', 'Legs'), E('leg-extension', 'Leg extension', 'Legs'), E('leg-curl', 'Leg curl', 'Legs'),
  E('calf-raise', 'Calf raise', 'Legs'), E('hip-thrust', 'Hip thrust', 'Legs'), E('goblet-squat', 'Goblet squat', 'Legs'),
  E('bench', 'Bench press', 'Chest'), E('incline-bench', 'Incline bench press', 'Chest'), E('db-bench', 'Dumbbell bench press', 'Chest'), E('db-incline', 'Incline dumbbell press', 'Chest'),
  E('chest-press', 'Machine chest press', 'Chest'), E('chest-fly', 'Chest fly', 'Chest'), E('dip', 'Dip', 'Chest', 'bodyweight', 1), E('assisted-dip', 'Assisted dip', 'Chest', 'assisted', 1), E('push-up', 'Push-up', 'Chest', 'bodyweight', 0.64),
  E('row', 'Barbell row', 'Back'), E('db-row', 'Dumbbell row', 'Back'), E('cable-row', 'Seated cable row', 'Back'), E('pulldown', 'Lat pulldown', 'Back'),
  E('pull-up', 'Pull-up', 'Back', 'bodyweight', 1), E('chin-up', 'Chin-up', 'Back', 'bodyweight', 1), E('assisted-pull-up', 'Assisted pull-up', 'Back', 'assisted', 1), E('t-bar-row', 'T-bar row', 'Back'),
  E('press', 'Overhead press', 'Shoulders'), E('db-press', 'Dumbbell shoulder press', 'Shoulders'), E('lateral-raise', 'Lateral raise', 'Shoulders'), E('rear-delt', 'Rear delt fly', 'Shoulders'), E('face-pull', 'Face pull', 'Shoulders'),
  E('curl', 'Biceps curl', 'Biceps'), E('hammer-curl', 'Hammer curl', 'Biceps'), E('pushdown', 'Triceps pushdown', 'Triceps'), E('skullcrusher', 'Skullcrusher', 'Triceps'), E('close-grip', 'Close-grip bench press', 'Triceps'),
  E('cable-crunch', 'Cable crunch', 'Core'), E('leg-raise', 'Hanging leg raise', 'Core', 'bodyweight', 0.5), E('ab-wheel', 'Ab wheel', 'Core', 'bodyweight', 0.5),
  E('bw-squat', 'Bodyweight squat', 'Legs', 'bodyweight', 0.88), E('sit-to-stand', 'Sit to stand', 'Legs', 'bodyweight', 0.88), E('sit-to-stand-hands', 'Sit to stand, using your hands', 'Legs', 'bodyweight', 0.5), E('step-up', 'Step-up', 'Legs', 'bodyweight', 0.88), E('glute-bridge', 'Glute bridge', 'Legs', 'bodyweight', 0.6),
  E('knee-push-up', 'Knee push-up', 'Chest', 'bodyweight', 0.49), E('incline-push-up', 'Incline push-up', 'Chest', 'bodyweight', 0.5), E('inverted-row', 'Inverted row', 'Back', 'bodyweight', 0.6),
  E('plank', 'Plank', 'Core', 'time'), E('side-plank', 'Side plank', 'Core', 'time'), E('dead-hang', 'Dead hang', 'Back', 'time'), E('wall-sit', 'Wall sit', 'Legs', 'time'),
  E('deadlift', 'Deadlift', 'Full body'), E('sumo', 'Sumo deadlift', 'Full body'), E('rdl', 'Romanian deadlift', 'Legs'), E('trap-bar', 'Trap bar deadlift', 'Full body'),
  E('kb-swing', 'Kettlebell swing', 'Full body'), E('kb-clean-press', 'Kettlebell clean and press', 'Full body'), E('power-clean', 'Power clean', 'Full body'), E('farmer-carry', 'Farmer carry', 'Full body'),
];
/** The lifts most people would name if asked how strong they are. One of these falling is news on its own. */
export const BIG = new Set(['squat', 'front-squat', 'bench', 'incline-bench', 'db-bench', 'deadlift', 'sumo', 'trap-bar', 'rdl', 'press', 'db-press', 'row', 'pull-up', 'chin-up', 'leg-press', 'chest-press', 'pulldown', 'hip-thrust']);
export const STARTERS: { name: string; blurb: string; routines: Omit<Routine, 'id' | 'updatedAt' | 'order'>[] }[] = [
  {
    name: 'Two days, whole body', blurb: 'Easy to fit around a shot day', routines: [
      { name: 'Full body A', items: [{ exerciseId: 'squat', sets: 3, reps: 5 }, { exerciseId: 'bench', sets: 3, reps: 5 }, { exerciseId: 'row', sets: 3, reps: 8 }] },
      { name: 'Full body B', items: [{ exerciseId: 'deadlift', sets: 2, reps: 5 }, { exerciseId: 'press', sets: 3, reps: 6 }, { exerciseId: 'pulldown', sets: 3, reps: 10 }] },
    ],
  },
  {
    name: 'Four days, upper and lower', blurb: 'For lifters with a base', routines: [
      { name: 'Upper heavy', items: [{ exerciseId: 'bench', sets: 4, reps: 5 }, { exerciseId: 'row', sets: 4, reps: 6 }, { exerciseId: 'press', sets: 3, reps: 8 }, { exerciseId: 'pull-up', sets: 3, reps: 6 }] },
      { name: 'Lower heavy', items: [{ exerciseId: 'squat', sets: 4, reps: 5 }, { exerciseId: 'rdl', sets: 3, reps: 8 }, { exerciseId: 'leg-press', sets: 3, reps: 10 }] },
      { name: 'Upper volume', items: [{ exerciseId: 'db-incline', sets: 3, reps: 10 }, { exerciseId: 'cable-row', sets: 3, reps: 10 }, { exerciseId: 'lateral-raise', sets: 3, reps: 12 }, { exerciseId: 'curl', sets: 3, reps: 10 }] },
      { name: 'Lower volume', items: [{ exerciseId: 'deadlift', sets: 3, reps: 5 }, { exerciseId: 'split-squat', sets: 3, reps: 10 }, { exerciseId: 'leg-curl', sets: 3, reps: 12 }] },
    ],
  },
  {
    name: 'Machines and dumbbells', blurb: 'No barbell needed', routines: [
      { name: 'Machines A', items: [{ exerciseId: 'leg-press', sets: 3, reps: 10 }, { exerciseId: 'chest-press', sets: 3, reps: 10 }, { exerciseId: 'cable-row', sets: 3, reps: 10 }] },
      { name: 'Machines B', items: [{ exerciseId: 'goblet-squat', sets: 3, reps: 10 }, { exerciseId: 'db-press', sets: 3, reps: 10 }, { exerciseId: 'pulldown', sets: 3, reps: 10 }] },
    ],
  },
  {
    name: 'At home, dumbbells', blurb: 'A pair of dumbbells and some floor', routines: [
      { name: 'Dumbbells A', items: [{ exerciseId: 'goblet-squat', sets: 3, reps: 10 }, { exerciseId: 'db-row', sets: 3, reps: 10 }, { exerciseId: 'db-press', sets: 3, reps: 8 }, { exerciseId: 'glute-bridge', sets: 3, reps: 12 }] },
      { name: 'Dumbbells B', items: [{ exerciseId: 'split-squat', sets: 3, reps: 8 }, { exerciseId: 'db-bench', sets: 3, reps: 10 }, { exerciseId: 'curl', sets: 3, reps: 10 }, { exerciseId: 'plank', sets: 3, reps: 20 }] },
    ],
  },
  {
    name: 'At home, no equipment', blurb: 'Weigh in now and then, since your body is the load', routines: [
      { name: 'Home A', items: [{ exerciseId: 'bw-squat', sets: 3, reps: 10 }, { exerciseId: 'incline-push-up', sets: 3, reps: 8 }, { exerciseId: 'glute-bridge', sets: 3, reps: 12 }, { exerciseId: 'plank', sets: 3, reps: 20 }] },
      { name: 'Home B', items: [{ exerciseId: 'step-up', sets: 3, reps: 8 }, { exerciseId: 'knee-push-up', sets: 3, reps: 8 }, { exerciseId: 'sit-to-stand', sets: 3, reps: 8 }, { exerciseId: 'side-plank', sets: 3, reps: 15 }] },
    ],
  },
];
export const norm = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, (m) => ' ' + m.slice(1, -1)).normalize('NFKC').replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim() || s.trim();
/** Names other apps use, mapped to ours. Anything else is imported under its own name. */
const ALIASES: Record<string, string> = {
  'squat barbell': 'squat', 'squat': 'squat', 'barbell squat': 'squat', 'front squat barbell': 'front-squat', 'bench press barbell': 'bench', 'barbell bench press': 'bench', 'bench press dumbbell': 'db-bench',
  'incline bench press barbell': 'incline-bench', 'incline bench press dumbbell': 'db-incline', 'deadlift barbell': 'deadlift', 'sumo deadlift barbell': 'sumo', 'romanian deadlift barbell': 'rdl',
  'barbell back squat': 'squat', 'back squat barbell': 'squat', 'flat bench press': 'bench', 'flat barbell bench press': 'bench', 'barbell deadlift': 'deadlift', 'conventional deadlift': 'deadlift', 'barbell romanian deadlift': 'rdl', 'barbell overhead press': 'press', 'barbell bent over row': 'row', 'bent over barbell row': 'row', 'barbell hip thrust': 'hip-thrust', 'kb swing': 'kb-swing', 'kb swings': 'kb-swing', 'kettlebell swings': 'kb-swing', 'pull ups': 'pull-up', 'pullup': 'pull-up', 'pullups': 'pull-up', 'chin ups': 'chin-up', 'push ups': 'push-up', 'pushups': 'push-up', 'dips': 'dip',
  'overhead press barbell': 'press', 'strict military press barbell': 'press', 'shoulder press dumbbell': 'db-press', 'overhead press dumbbell': 'db-press', 'bent over row barbell': 'row', 'barbell row': 'row',
  'dumbbell row': 'db-row', 'bent over row dumbbell': 'db-row', 'seated cable row v grip cable': 'cable-row', 'seated row cable': 'cable-row', 'lat pulldown cable': 'pulldown', 'leg press machine': 'leg-press', 'leg press': 'leg-press',
  'pull up': 'pull-up', 'pull up weighted': 'pull-up', 'chin up': 'chin-up', 'chin up weighted': 'chin-up', 'pull up assisted': 'assisted-pull-up', 'dip': 'dip', 'chest dip': 'dip', 'triceps dip': 'dip', 'chest dip weighted': 'dip', 'triceps dip weighted': 'dip',
  'triceps dip assisted': 'assisted-dip', 'chest dip assisted': 'assisted-dip', 'push up': 'push-up', 'bicep curl dumbbell': 'curl', 'hammer curl dumbbell': 'hammer-curl', 'triceps pushdown': 'pushdown',
  'triceps pushdown cable straight bar': 'pushdown', 'lateral raise dumbbell': 'lateral-raise', 'leg extension machine': 'leg-extension', 'lying leg curl machine': 'leg-curl',
  'hip thrust barbell': 'hip-thrust', 'bulgarian split squat': 'split-squat', 'trap bar deadlift': 'trap-bar', 'hack squat machine': 'hack-squat', 'chest press machine': 'chest-press', 'squat bodyweight': 'bw-squat', 'air squat': 'bw-squat', 'chair stand': 'sit-to-stand', 'step up': 'step-up', 'push up knees': 'knee-push-up', 'inverted row bodyweight': 'inverted-row', 'face pull': 'face-pull', 'face pull cable': 'face-pull',
};
/** The same for a lift that came in under another app's name. */
export const isBig = (e: Exercise) => BIG.has(e.id) || BIG.has(ALIASES[norm(e.name)]);
/** Other names a lift goes by, so a search for the Hevy or Strong name finds it. */
export const otherNames = (id: string): string => Object.keys(ALIASES).filter((k) => ALIASES[k] === id).join(' ');
export function matchExercise(name: string, have: Exercise[]): Exercise | null {
  const n = norm(name);
  const hit = have.find((e) => !e.deleted && norm(e.name) === n);
  if (hit) return hit;
  const id = ALIASES[n];
  return id ? have.find((e) => e.id === id && !e.deleted) ?? null : null;
}
/** Scored by the reps of a whole session. A swing has no one-rep max, and the next kettlebell is often one nobody owns. */
export const byTotal = (ex: Exercise): boolean => ex.kind !== 'time' && (ex.total ?? /\bswings?\b/.test(norm(ex.name)));
/** Guess the kind of an unknown lift from its name, so "Pull Up (Assisted)" is not read as weight lifted. */
export function guessKind(name: string): { kind: LiftKind; share?: number } {
  const n = norm(name);
  const own = /\b(pull ?ups?|chin ?ups?|dips?|muscle ?ups?)\b/.test(n);
  if (own && /assist/.test(n)) return { kind: 'assisted', share: 1 };
  if (own) return { kind: 'bodyweight', share: 1 };
  if (/\bpush ?ups?\b/.test(n)) return { kind: 'bodyweight', share: 0.64 };
  if (/\b(planks?|dead ?hang|wall ?sit|l ?sit|hollow hold|isometric)\b/.test(n)) return { kind: 'time' };
  return { kind: 'weight' };
}
