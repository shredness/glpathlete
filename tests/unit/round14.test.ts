import { describe, expect, it } from 'vitest';
import { readHealth } from '../../src/core/applehealth';
import { addDays } from '../../src/core/dates';
import { empty } from '../../src/core/defaults';
import { overview } from '../../src/core/insight';
import { notices } from '../../src/core/notices';
import { recap } from '../../src/core/recap';
import { dropped, sessionsOf } from '../../src/core/strength';
import type { Data, Exercise, Protocol, Workout } from '../../src/core/types';

const wo = (day: string, kg: number, reps = 5): Workout => ({ id: day, updatedAt: 1, name: 'A', start: `${day}T10:00`, entries: [{ exerciseId: 'bench', sets: [{ kg, reps, done: true }] }] });
const bench: Exercise = { id: 'bench', updatedAt: 0, name: 'Bench press', area: 'Chest', kind: 'weight' };
const line = (kgs: number[], from = '2026-08-03', every = 4) => kgs.map((k, i) => wo(addDays(from, i * every), k));
const plan = (n: number, from: string): Protocol => ({ id: 'p', updatedAt: 1, name: 'P', compoundId: null, route: 'injection', unit: 'mg', color: 0, endDate: null, steps: [{ id: 's', from, amount: 1, schedule: { every: 'days', n, days: [], times: ['08:00'] } }] });

describe('a lift that steps down and stays there', () => {
  const up = Array.from({ length: 24 }, (_, i) => 100 + i);
  it('is named while the best of 28 days still says up', () => {
    const d: Data = { ...empty(), workouts: line([...up, 108, 107, 108, 108]) }, today = addDays(d.workouts.at(-1)!.start.slice(0, 10), 1);
    expect(overview(d, today)!.strength.lifts[0].verdict).toBe('up');
    const n = notices(d, today).find((x) => x.id.startsWith('step-'))!;
    expect(n.title).toBe('Bench press has been lower for 4 sessions'); expect(n.body).toContain('at least');
  });
  it('says nothing after two light sessions, a session back up, or a change of reps', () => {
    for (const end of [[108, 107], [108, 107, 123], [108, 107, 108, 122]]) { const ws = line([...up, ...end]), t = ws.at(-1)!.start.slice(0, 10); expect(dropped(sessionsOf(bench, ws, []), t)).toBeNull(); }
  });
  it('is rarely wrong about a steady lifter', () => {
    let seed = 7, wrong = 0;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), noise = () => Math.sqrt(-2 * Math.log(r())) * Math.cos(6.2832 * r());
    for (let k = 0; k < 300; k++) { const ws = line(Array.from({ length: 30 }, () => 100 * (1 + noise() * 0.035))); if (dropped(sessionsOf(bench, ws, []), ws.at(-1)!.start.slice(0, 10))) wrong++; }
    expect(wrong).toBeLessThan(4);
  });
});

describe('looking back at a week', () => {
  it('counts a dose missed at the end of it', () => {
    const d: Data = { ...empty(), protocols: [plan(1, '2026-12-07')], doses: ['14', '15', '16', '17', '18', '19'].map((x) => ({ id: x, updatedAt: 1, protocolId: 'p', at: `2026-12-${x}T08:00`, slot: `2026-12-${x}T08:00`, status: 'taken' as const, amount: 1, unit: 'mg' as const })) };
    expect(recap(d, null, '2026-12-14', '2026-12-25').doses).toMatchObject({ taken: 6, planned: 7 });
    const w: Data = { ...empty(), protocols: [plan(7, '2026-12-03')] };
    expect(recap(w, null, '2026-12-14', '2026-12-25').doses).toMatchObject({ taken: 0, planned: 1 });
  });
  it('knows time off in the middle of it', () => {
    const d: Data = { ...empty(), breaks: [{ id: 'b', updatedAt: 1, from: '2026-12-15', to: '2026-12-19', why: 'ill' }] };
    expect(recap(d, null, '2026-12-14', '2026-12-25').off?.id).toBe('b');
  });
});

it('Apple Health: a meal listed inside its correlation too is counted once', async () => {
  const r = '<Record type="HKQuantityTypeIdentifierDietaryProtein" sourceName="Food" unit="g" startDate="2026-12-20 12:00:00 -0500" endDate="2026-12-20 12:00:00 -0500" value="60"/>';
  const x = await readHealth(new Blob([`<HealthData>${r}<Correlation type="HKCorrelationTypeIdentifierFood" startDate="2026-12-20 12:00:00 -0500">${r}</Correlation>${r.replace('60', '25')}</HealthData>`]), '2026-12-25');
  expect(x.days[0].proteinG).toBe(85);
});
