import { describe, expect, it } from 'vitest';
import { compound, findCompounds } from '../../src/core/compounds';
import { empty } from '../../src/core/defaults';
import { checkGap, checkRestart } from '../../src/core/mix';
import { notices } from '../../src/core/notices';
import type { Dose, Protocol } from '../../src/core/types';

const wk = { every: 'days' as const, n: 7, days: [], times: ['08:00'] };
const plan = (id: string, compoundId: string, route = 'injection'): Protocol => ({ id, updatedAt: 0, name: compound(compoundId)!.name, compoundId, route, unit: 'mg', color: 0, endDate: null, steps: [{ id: 's', from: '2026-12-01', amount: 1, schedule: wk }] } as Protocol);
const dose = (at: string, protocolId = 'p'): Dose => ({ id: at, updatedAt: 0, protocolId, at, status: 'taken', amount: 1, unit: 'mg' });

describe('what the labels say about time', () => {
  it('lets semaglutide move its day once two days have passed, and says so', () => {
    const c = compound('semaglutide'), p = plan('p', 'semaglutide'), last = [dose('2026-12-13T06:00')];
    expect(checkGap(p, '2026-12-14T08:00', last, wk, c)).toMatchObject({ level: 'stop', text: expect.stringContaining('48 hours (Ozempic label)') });
    expect(checkGap(p, '2026-12-15T08:00', last, wk, c)?.level).toBe('care');
  });
  it('still stops two weekly shots of something with no label', () => {
    expect(checkGap(plan('p', 'retatrutide'), '2026-12-15T08:00', [dose('2026-12-13T06:00')], wk, compound('retatrutide'))?.level).toBe('stop');
  });
  it('says to ask before going back to liraglutide after more than three days', () => {
    const c = compound('liraglutide');
    expect(checkRestart('2026-12-20T08:00', dose('2026-12-14T08:00'), c)?.text).toMatch(/start again at the lowest dose.*Saxenda label/);
    expect(checkRestart('2026-12-20T08:00', dose('2026-12-18T08:00'), c)).toBeNull();
    expect(checkRestart('2026-12-20T08:00', null, c)).toBeNull();
  });
});
it('knows CagriSema holds a GLP-1 medicine', () => {
  expect(findCompounds('glemway')[0].id).toBe('cagrisema'); expect(findCompounds('cagrisema')[0].id).toBe('cagrisema');
  const d = { ...empty(), protocols: [plan('a', 'cagrisema'), plan('b', 'semaglutide')] };
  expect(notices(d, '2026-12-20').some((n) => /both in your plan/.test(n.title))).toBe(true);
});
it('talks about stomach pain without naming a drug the person may not take', () => {
  const d = { ...empty(), body: [{ id: '2026-12-20', updatedAt: 0, effects: { belly: 3 } }] };
  const n = notices(d, '2026-12-20')[0];
  expect(n.tone).toBe('urgent'); expect(n.body).not.toMatch(/tirzepatide/i); expect(n.body).toMatch(/gallbladder/);
});
