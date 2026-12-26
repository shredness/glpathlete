import { describe, expect, it } from 'vitest';
import { addDays } from '../../src/core/dates';
import { mainProtocol, overview } from '../../src/core/insight';
import { ranged, ranges, stretchLine, within } from '../../src/core/range';
import { sampleData } from '../../src/core/sample';
import type { Protocol, Vial } from '../../src/core/types';
import { shownVial, vialState } from '../../src/core/vials';

const t = '2026-12-26';
describe('a stretch of the log', () => {
  const d = sampleData(t), o = overview(d, t)!, rs = ranges(d, mainProtocol(d), o);
  it('offers only stretches that begin after the start, and the whole log last', () => {
    expect(rs.map((r) => r.v)).toEqual(['4w', '3m', 'dose', 'all']);
    expect(rs.every((r) => r.v === 'all' || r.from > o.start)).toBe(true);
    const early = overview(d, addDays(o.start, 30))!;
    expect(ranges(d, null, early).map((r) => r.v)).toEqual(['all']);
  });
  it('holds weight against the first day of it and never puts a session on both sides', () => {
    const r = ranged(d, o, rs[1].from);
    expect(r.start).toBe(rs[1].from);
    expect(r.startKg!).toBeLessThan(o.startKg!);
    expect(r.nowKg).toBe(o.nowKg);
    const known = r.strength.lifts.filter((l) => l.ratio !== null);
    expect(known.length).toBeGreaterThan(2);
    for (const l of known) expect(l.now!.day > l.base!.day).toBe(true);
    expect(ranged(d, o, o.start)).toBe(o);
    const line = stretchLine(r);
    expect([line[0].v, line.at(-1)!.v]).toEqual([1, r.strength.ratio]);
    expect(line.every((x) => x.v > 0.9 && x.v < 1.1)).toBe(true);
  });
  it('leads a list with the last one before it', () => {
    const xs = ['2026-01-01', '2026-02-01', '2026-03-01'], day = (x: string) => x;
    expect(within(xs, '2026-02-10', day)).toEqual(xs.slice(1));
    expect(within(xs, '2025-12-01', day)).toEqual(xs);
    expect(within(xs, '2026-04-01', day)).toEqual(['2026-03-01']);
    expect(within(xs, null, day)).toEqual(xs);
  });
});
describe('the vial on the shelf', () => {
  const p = { id: 'p', unit: 'mg', route: 'injection', steps: [{ id: 's', from: '2026-01-01', amount: 2, schedule: { every: 'days', n: 1, days: [], times: ['08:00'] } }] } as unknown as Protocol;
  const vial = (id: string, x: Partial<Vial> = {}) => ({ id, updatedAt: 0, protocolId: 'p', amount: 10, unit: 'mg', waterMl: null, mixedOn: null, addedOn: '2026-01-01', finishedOn: null, ...x }) as Vial;
  it('is the open one, then one still sealed, then the empty one, and never a finished one', () => {
    const open = vial('o', { mixedOn: '2026-12-01' }), dry = vial('e', { mixedOn: '2026-12-01', lost: 10 }), shut = vial('s'), done = vial('f', { mixedOn: '2026-11-01', finishedOn: '2026-12-01' });
    const id = (...v: Vial[]) => shownVial(p, v, [], t)?.id;
    expect([id(shut, open), id(shut), id(dry, shut), id(dry, done), id(done), id()]).toEqual(['o', 's', 's', 'e', undefined, undefined]);
    expect(vialState(shownVial(p, [shut], [], t)!)).toBe('sealed');
  });
});
