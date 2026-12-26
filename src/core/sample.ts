import { addDays, daysBetween } from './dates';
import { empty } from './defaults';
import { slots } from './schedule';
import type { Data, Day, Entry, Protocol, WorkSet, Workout } from './types';
import { LB } from './units';

/** The same numbers every time, so tests and screenshots do not move. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** An invented lifter, 20 weeks into tirzepatide. Uneven on purpose: missed doses, a bad fortnight, a lift that is not holding. */
export function sampleData(today: Day): Data {
  const d = empty();
  const r = rng(41);
  const noise = (s: number) => (r() + r() + r() - 1.5) * s;
  const start = addDays(today, -140); // a multiple of 7, so today is a shot day
  const T = 1;
  d.settings = { ...d.settings, updatedAt: T, sample: true, onboarded: true, startDay: start, proteinGoal: 150, mainProtocolId: 's-tirz', firstUse: start };

  const wk = (n: number) => ({ every: 'days' as const, n, days: [], times: ['20:00'] });
  const tirz: Protocol = {
    id: 's-tirz', updatedAt: T, name: 'Tirzepatide', compoundId: 'tirzepatide', route: 'injection', unit: 'mg', endDate: null, color: 0,
    steps: [
      { id: 'a', from: start, amount: 2.5, schedule: wk(7) },
      { id: 'b', from: addDays(start, 28), amount: 5, schedule: wk(7) },
      { id: 'c', from: addDays(start, 91), amount: 7.5, schedule: wk(7) },
    ],
  };
  const bpc: Protocol = {
    id: 's-bpc', updatedAt: T, name: 'BPC-157', compoundId: 'bpc-157', route: 'injection', unit: 'mcg', endDate: null, color: 1,
    steps: [{ id: 'd', from: addDays(today, -24), amount: 250, schedule: { every: 'weekdays', n: 1, days: [1, 2, 3, 4, 5], times: ['07:30'] } }],
  };
  d.protocols = [tirz, bpc];

  const vial = (id: string, protocolId: string, amount: number, waterMl: number, mixedOn: Day | null, finishedOn: Day | null = null, cost = 0) =>
    ({ id, updatedAt: T, protocolId, amount, unit: 'mg' as const, waterMl: mixedOn ? waterMl : null, mixedOn, useWithinDays: 28, finishedOn, lost: 0, addedOn: mixedOn ?? addDays(today, -10), cost: cost || undefined });
  const v0 = vial('s-v0', 's-tirz', 10, 1, start, addDays(start, 27));
  const v1 = vial('s-v1', 's-tirz', 20, 2, addDays(start, 28), addDays(start, 55));
  const v2 = vial('s-v2', 's-tirz', 20, 2, addDays(start, 56), addDays(start, 83));
  const v3 = vial('s-v3', 's-tirz', 30, 2, addDays(start, 84), addDays(start, 111));
  const v4 = vial('s-v4', 's-tirz', 30, 2, addDays(start, 112));
  const b1 = vial('s-b1', 's-bpc', 10, 2, addDays(today, -24));
  v4.finishedOn = addDays(today, -1);
  d.vials = [v0, v1, v2, v3, v4, vial('s-v5', 's-tirz', 30, 2, today), vial('s-v6', 's-tirz', 30, 2, null), b1];

  const sites = ['belly-ll', 'thigh-r', 'belly-lr', 'thigh-l'];
  let k = 0;
  for (const p of d.protocols) {
    for (const s of slots(p, start, addDays(today, -1))) {
      const wkN = Math.floor(daysBetween(start, s.day) / 7);
      if (p.id === 's-tirz' && wkN === 9) { d.doses.push({ id: `s-d${k++}`, updatedAt: T, protocolId: p.id, slot: s.key, at: `${s.day}T20:00`, status: 'skipped', amount: s.step.amount, unit: p.unit, reason: 'Unwell' }); continue; }
      if (p.id === 's-bpc' && r() < 0.12) continue;
      const v = p.id === 's-bpc' ? b1 : [v0, v1, v2, v3, v4].filter((x) => x.mixedOn! <= s.day).at(-1)!;
      const late = p.id === 's-tirz' && wkN === 14 ? 1 : 0;
      d.doses.push({ id: `s-d${k}`, updatedAt: T, protocolId: p.id, slot: s.key, at: `${addDays(s.day, late)}T${s.time.slice(0, 3)}${String(Math.floor(r() * 50) + 5).padStart(2, '0')}`, status: 'taken', amount: s.step.amount, unit: p.unit, vialId: v.id, site: sites[k % 4] });
      k++;
    }
  }

  // bodyweight in kg, with a stall and water swings
  const kgOn = (n: number) => {
    const w = n / 7;
    const loss = w < 0 ? 0 : 11.6 * (1 - Math.exp(-w / 13)) * (w > 8 && w < 11 ? 0.94 : 1);
    return 101.2 - loss;
  };
  const span = daysBetween(start, today);
  for (let n = -14; n <= span; n++) {
    const day = addDays(start, n);
    const sinceShot = ((n % 7) + 7) % 7;
    const b: (typeof d.body)[number] = { id: day, updatedAt: T };
    if (r() < 0.55 || n === span - 1) b.kg = Math.round((kgOn(n) + noise(0.9)) * 100) / 100;
    if (n % 28 === 0) b.waistCm = Math.round((108 - Math.max(0, n) * 0.075 + noise(0.8)) * 10) / 10;
    if (n >= 0 && r() < 0.6 && n < span) {
      b.proteinG = Math.round(148 - (sinceShot === 1 || sinceShot === 2 ? 34 : 0) - (n > 90 && n < 108 ? 18 : 0) + noise(26));
      b.energy = Math.max(1, Math.min(5, Math.round(3.8 - (sinceShot === 2 ? 1.4 : sinceShot === 1 ? 0.7 : 0) + noise(1))));
      const e: Record<string, number> = {};
      const up = (n >= 28 && n < 45) || (n >= 91 && n < 108);
      if ((sinceShot === 1 || sinceShot === 2) && r() < (up ? 0.85 : 0.4)) e.nausea = up && r() < 0.5 ? 2 : 1;
      if (sinceShot === 2 && r() < 0.7) e.fatigue = up ? 2 : 1;
      if (r() < 0.12) e.constipation = 1;
      b.effects = e;
    }
    if (Object.keys(b).length > 2) d.body.push(b);
  }

  d.routines = [
    { id: 's-r1', updatedAt: T, order: 0, name: 'Lower', items: [{ exerciseId: 'squat', sets: 3, reps: 5 }, { exerciseId: 'rdl', sets: 3, reps: 8 }, { exerciseId: 'leg-curl', sets: 3, reps: 10 }] },
    { id: 's-r2', updatedAt: T, order: 1, name: 'Upper', items: [{ exerciseId: 'bench', sets: 3, reps: 5 }, { exerciseId: 'row', sets: 3, reps: 8 }, { exerciseId: 'pull-up', sets: 3, reps: 6 }] },
    { id: 's-r3', updatedAt: T, order: 2, name: 'Pull and press', items: [{ exerciseId: 'deadlift', sets: 2, reps: 5 }, { exerciseId: 'press', sets: 3, reps: 6 }] },
  ];
  // starting one-rep strength in lb, and how it moves over 20 weeks
  const lift: Record<string, [number, number, number]> = { squat: [315, 0.02, 5], rdl: [275, 0.05, 5], 'leg-curl': [140, 0.06, 5], bench: [235, -0.1, 2.5], row: [200, 0.03, 5], deadlift: [385, 0.035, 5], press: [145, -0.01, 2.5] };
  let turn = 0;
  for (let n = -14; n < span; n++) {
    const day = addDays(start, n);
    // trains on the shot day, two days after and four days after, rotating three workouts
    const sinceShot = ((n % 7) + 7) % 7;
    if (![0, 2, 4].includes(sinceShot)) continue;
    const w = n / 7;
    if (w >= 9 && w < 10) continue;
    // two rotations out of step, so each lift meets every day after a shot
    const rt = d.routines[(turn + Math.floor(turn / 3)) % 3];
    turn++;
    const easy = Math.floor(w) === 13;
    const dip = w > 13.5 && w < 15.5 ? -0.03 : 0;
    // the second day after the shot is the flat one
    const flat = sinceShot === 2 ? -0.035 : 0.01;
    const entries: Entry[] = rt.items.map((it) => {
      const sets: WorkSet[] = [];
      if (it.exerciseId === 'pull-up') {
        const base = 6 + Math.max(0, w) * 0.17 + (easy ? -2 : 0);
        for (let i = 0; i < 3; i++) sets.push({ kg: 0, reps: Math.max(3, Math.round(base - i * 0.8 + noise(0.8))), rir: 1, done: true });
        return { exerciseId: it.exerciseId, sets };
      }
      const [rm, gain, plate] = lift[it.exerciseId];
      const now = rm * (1 + (gain * Math.max(0, w)) / 20 + dip + flat + noise(0.018));
      const plan = rm * (1 + (gain * Math.max(0, w)) / 20);
      const work = Math.round(((plan / (1 + (it.reps + 2) / 30)) * (easy ? 0.8 : 1)) / plate) * plate;
      // how many reps are there on the day
      const can = Math.max(2, Math.round((now / work - 1) * 30));
      sets.push({ kg: Math.round((work * 0.6) / 5) * 5 * LB, reps: 5, warm: true, done: true });
      for (let i = 0; i < it.sets; i++) {
        const reps = Math.min(it.reps, can);
        sets.push({ kg: work * LB, reps, rir: Math.min(5, Math.max(0, can - reps - (i > 1 ? 1 : 0))), done: true });
      }
      return { exerciseId: it.exerciseId, sets };
    });
    const wo: Workout = { id: `s-w${n + 14}`, updatedAt: T, name: rt.name, start: `${day}T18:05`, end: `${day}T19:02`, entries };
    if (easy) wo.easy = true;
    d.workouts.push(wo);
  }
  d.breaks.push({ id: 's-trip', updatedAt: T, from: addDays(start, 63), to: addDays(start, 69), why: 'trip' });
  return d;
}
