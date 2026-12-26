import { AREAS, norm } from './exercises';
import type { Exercise } from './types';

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
  [/\b(triceps?|biceps?|skull ?crushers?|push ?downs?|press ?downs?|curls?|preacher|close grip bench|forearms?|wrists?|french press|jm press)\b/, 'Arms'],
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
/** What someone chose, or what its app said; else what the name says. Worked out as it is read, so nothing has to be imported again. */
export const partOf = (e: Exercise): string => (e.area !== 'Other' || e.filed ? e.area : partFromName(e.name) ?? 'Other');
/** Nobody has said, and the name does not. */
export const unfiled = (e: Exercise) => !e.filed && partOf(e) === 'Other';
const THEIRS: Record<string, string> = { biceps: 'Arms', triceps: 'Arms', forearms: 'Arms', glutes: 'Legs', calves: 'Legs', quads: 'Legs', hamstrings: 'Legs', abs: 'Core', lats: 'Back' };
/** A muscle group as another app words it. Agon's first one is the main one. */
export const partFromTag = (tag: string): string | null => { const t = tag.trim().toLowerCase(); return THEIRS[t] ?? AREAS.find((a) => a !== 'Other' && a.toLowerCase() === t) ?? null; };
