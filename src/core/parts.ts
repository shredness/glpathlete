import { AREAS, norm } from './exercises';
import type { Exercise } from './types';

const ARMS = ['Biceps', 'Triceps', 'Forearms'];
/**
 * Which part of the body a lift trains, read from its name. The first line that fits is it, so the narrow names come before
 * the wide ones: a leg curl is not an arm curl, and a chest supported row is a row. A name that could mean two things
 * ("kettlebell press", "pullover", "shrug") is on no line, and the person is asked.
 */
const RULES: [RegExp, string | null][] = [
  // machines that are not lifts, and moves with no settled place
  [/\b(row(ing)? (machine|erg)|rower|erg|concept ?2|stretch(es|ing)?)\b/, null],
  [/\b(romanian|stiff leg(ged)?|straight leg|single leg|one leg(ged)?|b stance|rdls?)\b.*\b(deadlifts?|dl|rdls?)\b|\brdls?\b/, 'Legs'],
  [/\b(deadlifts?|cleans?|snatch(es)?|swings?|thrusters?|turkish|get ?ups?|farmers?|carry|carries|burpees?|man ?makers?|devils? press|squat(s)? (to|and) press)\b/, 'Full body'],
  [/\b(crunch(es)?|sit ?ups?|planks?|ab|abs|abdominals?|roll ?outs?|(leg|knee) raises?|knee tucks?|knees to elbows?|toes to bar|russian twists?|wood ?chop(s|pers?)?|pallof|hollow|dead ?bugs?|bird ?dogs?|side bends?|l ?sits?|mountain climbers?|v ?ups?)\b/, 'Core'],
  [/\b(calf|calves|squats?|lunges?|hip thrusts?|glutes?|hamstrings?|hammies|quads?|legs? (press|curls?|extensions?)|step ?ups?|good ?mornings?|nordic|hip (abductions?|adductions?)|pistols?|wall ?sits?|sit to stand)\b/, 'Legs'],
  [/\b(upright rows?|face ?pulls?|rear delts?|(reverse|rear) fl(y|ys|ies|yes)|delts?|deltoids?|(lateral|side|front) raises?|lateral|y raises?|pull ?aparts?|shoulders?( press)?|overhead press|ohp|military|push press|strict press|arnold|z press|handstand|pike push ?ups?)\b/, 'Shoulders'],
  [/\b(forearms?|wrists?|grippers?)\b/, 'Forearms'],
  [/\b(triceps?|skull ?crushers?|push ?downs?|press ?downs?|close grip bench|french press|jm press)\b/, 'Triceps'],
  [/\b(biceps?|curls?|preacher)\b/, 'Biceps'],
  [/\b(rows?|pull ?downs?|pull ?ups?|chin ?ups?|muscle ?ups?|lats?|back extensions?|dead ?hangs?|back)\b/, 'Back'],
  [/\b(bench|chest|push ?ups?|press ?ups?|fl(y|ys|ye|yes|ies)|pecs?|pec deck|dips?|(incline|decline|floor) press|crossovers?)\b/, 'Chest'],
];
const lookup = (n: string): string | null => RULES.find(([re]) => re.test(n))?.[1] ?? null;
export function partFromName(name: string): string | null {
  const n = norm(name).replace(/\b(echo|assisted|weighted|bodyweight)\b/g, ' ').replace(/\s+/g, ' ').trim();
  const whole = lookup(n);
  if (!whole || whole === 'Full body') return whole;
  // "squat to row" is two lifts in one, and nothing says which of them it is done for
  const two = name.toLowerCase().split(/\s*(?:\+|\/|&|\bto\b|\band\b|\binto\b)\s*/).filter((x) => /[a-z]/.test(x)).map(norm);
  if (two.length > 1 && !/\b(toes to bar|knees to elbows?|sit to stand)\b/.test(n)) {
    const found = two.map(lookup);
    if (new Set(found.filter(Boolean)).size > 1 || two.some((x, i) => !found[i] && /\bpress(es)?\b/.test(x))) return null;
  }
  return whole;
}
/** Arms were one part once. The name says which half a lift from then belongs to, or the person is asked again. */
const armOf = (name: string): string => { const p = partFromName(name); return p && ARMS.includes(p) ? p : 'Other'; };
/** What someone chose, or what its app said; else what the name says. Worked out as it is read, so nothing has to be imported again. */
export const partOf = (e: Exercise): string => (e.area === 'Arms' ? armOf(e.name) : e.area !== 'Other' || e.filed ? e.area : partFromName(e.name) ?? 'Other');
/** Nobody has said, and the name does not. */
export const unfiled = (e: Exercise) => (!e.filed || e.area === 'Arms') && partOf(e) === 'Other';
const THEIRS: Record<string, string> = { glutes: 'Legs', calves: 'Legs', quads: 'Legs', hamstrings: 'Legs', abs: 'Core', lats: 'Back' };
/** A muscle group as another app words it. Agon's first one is the main one. */
export const partFromTag = (tag: string): string | null => { const t = tag.trim().toLowerCase(); return THEIRS[t] ?? AREAS.find((a) => a !== 'Other' && a.toLowerCase() === t) ?? null; };

/** The parts a lift can help with. "Full body" is a kind of lift and not something to help. */
export const HELPED = AREAS.filter((a) => a !== 'Full body' && a !== 'Other');
/**
 * What a lift works besides its main part, for the lifts whose helpers nobody argues about. The first line that fits is it, and
 * a lift on no line has none until its app or the person says so: a missing helper is easier to see than an invented one.
 */
const HELPERS: [string, RegExp, string[]][] = [
  ['Chest', /\b(fl(y|ys|ye|yes|ies)|pec deck|crossovers?|pull ?overs?)\b/, []],
  ['Chest', /\b(bench|press(es)?|push ?ups?|press ?ups?|dips?)\b/, ['Triceps', 'Shoulders']],
  ['Back', /\b(rows?|pull ?ups?|chin ?ups?|muscle ?ups?)\b/, ['Biceps']],
  ['Back', /\bback extensions?\b/, ['Legs']],
  ['Back', /\b(straight arm|stiff arm)\b/, []],
  ['Back', /\b(pull ?downs?)\b/, ['Biceps']],
  ['Shoulders', /\b(press(es)?|ohp|military|arnold|handstand|pike)\b/, ['Triceps']],
  ['Triceps', /\b(close grip bench|jm press|dips?|push ?ups?)\b/, ['Chest', 'Shoulders']],
  ['Legs', /\b(rdls?|deadlifts?|good ?mornings?)\b/, ['Back']],
  ['Full body', /\b(thrusters?|squat (to|and) press)\b/, ['Legs', 'Shoulders', 'Triceps']],
  ['Full body', /\bcleans?\b.*\b(press|jerk)\b/, ['Legs', 'Back', 'Shoulders', 'Triceps']],
  ['Full body', /\b(cleans?|snatch(es)?)\b/, ['Legs', 'Back', 'Shoulders']],
  ['Full body', /\b(deadlifts?|swings?)\b/, ['Legs', 'Back']],
  ['Full body', /\b(farmers?|carry|carries)\b/, ['Forearms', 'Core']],
];
/** The helpers someone chose, or their app gave; else the usual ones for a lift of that name. Never its own main part. */
export function helpsOf(e: Exercise): string[] {
  const part = partOf(e), n = norm(e.name);
  return (e.helps ?? HELPERS.find(([p, re]) => p === part && re.test(n))?.[2] ?? []).filter((a) => a !== part);
}
/** The muscles another app has on a lift. One alone only says what the lift is for, not that nothing helps. */
export function helpsFromTags(tags: string[]): string[] | null {
  const xs = [...new Set(tags.map(partFromTag).filter((a): a is string => !!a && HELPED.includes(a)))];
  return tags.filter((t) => t.trim()).length > 1 && xs.length ? xs : null;
}
