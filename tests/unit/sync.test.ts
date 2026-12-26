import { describe, expect, it } from 'vitest';
import { empty } from '../../src/core/defaults';
import { joinLink, keysOf, meet, newSecret, openCopy, packCopy, readPair, readRoom, sayPair, seal, unseal } from '../../src/core/sync';
import type { Data, Dose, Rec } from '../../src/core/types';

const dose = (id: string, updatedAt: number, x: Partial<Dose> = {}): Dose => ({ id, updatedAt, protocolId: 'p', at: '2026-12-20T08:00', slot: '2026-12-20#08:00', status: 'taken', amount: 1, unit: 'mg', ...x });
const log = (x: Partial<Data> = {}): Data => ({ ...empty(), ...x });
const NOW = 1e12, plain = (d: Data) => JSON.stringify([d.doses, d.workouts, d.vials, d.body, d.protocols].map((xs) => [...(xs as Rec[])].sort((a, b) => a.id.localeCompare(b.id))));
const meetAll = (a: Data, b: Data): [Data, Data] => { const x = meet(a, b, false, NOW).data, y = meet(b, x, false, NOW).data; return [meet(x, y, false, NOW).data, y]; };

describe('a pairing code', () => {
  const p = { code: 'server-code_123456', secret: newSecret() };
  it('reads the same however it arrives', () => {
    for (const t of [sayPair(p), sayPair(p).toLowerCase().replace('server-code_123456', p.code), joinLink('https://x.test/app/?a=1#you', p), encodeURI(joinLink('https://x.test/', p)), `  ${sayPair(p)}\n`]) expect(readPair(t)).toEqual(p);
    expect(joinLink('https://x.test/app/?a=1#you', p)).toBe(`https://x.test/app/#join=${p.code}.${p.secret}`);
  });
  it('is refused when part of it is missing', () => { for (const t of ['', 'server-code_123456', sayPair(p).slice(0, -1), `short.${p.secret}`]) expect(readPair(t)).toBeNull(); });
});
describe('what the server holds', () => {
  it('opens only with the secret and only under its own name', async () => {
    const k = await keysOf('A'.repeat(26)), other = await keysOf('B'.repeat(26)), text = await packCopy(log({ doses: [dose('a', 5, { note: 'plainly said' })] }), 'Mac', 9), b = await seal(text, k, 'x.1');
    expect(new TextDecoder().decode(b)).not.toContain('plainly');
    expect(k.room).toMatch(/^[0-9a-f]{64}$/); expect(k.room).not.toBe(other.room);
    const got = await openCopy(await unseal(b, k, 'x.1'));
    expect([got.name, got.at, got.data.doses[0].note]).toEqual(['Mac', 9, 'plainly said']);
    await expect(unseal(b, other, 'x.1')).rejects.toThrow(); await expect(unseal(b, k, 'x.2')).rejects.toThrow();
  });
  it('takes the newest file of each device, and anything odd is passed over', () => {
    const a = 'a'.repeat(16), b = 'b'.repeat(16), r = readRoom([{ name: `${a}.9` }, { name: `${a}.10` }, { name: `${b}.3` }, { name: `${a}.2` }, { name: 'x' }, null]);
    expect([...r.last]).toEqual([[a, 10], [b, 3]]); expect(r.stale.sort()).toEqual([`${a}.2`, `${a}.9`]); expect(r.stopped).toBe(false);
    expect(readRoom([{ name: 'stop' }]).stopped).toBe(true);
  });
});
describe('two devices that meet', () => {
  it('count a planned dose ticked on both once, and agree which one stays', () => {
    const [a, b] = meetAll(log({ doses: [dose('phone', 100)] }), log({ doses: [dose('desk', 200, { at: '2026-12-20T09:30' })] }));
    expect(a.doses.filter((x) => !x.deleted).map((x) => x.id)).toEqual(['desk']); expect(plain(a)).toBe(plain(b));
  });
  it('do so whichever hears of the other first, and with a third device in between', () => {
    const p = log({ doses: [dose('p', 100)] }), d = log({ doses: [dose('d', 100)] }), t = log(), one = meet(meet(t, p, false, NOW).data, d, false, NOW).data, two = meet(meet(t, d, false, NOW).data, p, false, NOW).data;
    expect(plain(one)).toBe(plain(two)); expect(one.doses.filter((x) => !x.deleted)).toHaveLength(1);
    expect(plain(meet(p, one, false, NOW).data)).toBe(plain(one)); expect(plain(meet(d, two, false, NOW).data)).toBe(plain(one));
  });
  it('leave two doses of different plans or hours, and two on one device, as they are', () => {
    const two = [dose('a', 1), dose('b', 2)];
    expect(meet(log({ doses: two }), log({ doses: [dose('c', 3, { slot: '2026-12-20#20:00' }), dose('e', 3, { protocolId: 'q' })] }), false, NOW).data.doses.filter((x) => !x.deleted)).toHaveLength(4);
    expect(meet(log({ doses: two }), log({ doses: two }), false, NOW).writes).toEqual([]);
  });
  it('do not bring back what one of them deleted, and do bring back what was undone after', () => {
    const was = log({ doses: [dose('a', 100)] }), del = log({ doses: [dose('a', 200, { deleted: true })] });
    for (const d of meetAll(was, del)) expect(d.doses[0].deleted).toBe(true);
    for (const d of meetAll(log({ doses: [dose('a', 300, { deleted: false })] }), del)) expect(d.doses[0].deleted).toBe(false);
  });
  it('settle a change made in the same instant the same way', () => {
    const [a, b] = meetAll(log({ doses: [dose('a', 5, { amount: 1 })] }), log({ doses: [dose('a', 5, { amount: 2 })] }));
    expect(plain(a)).toBe(plain(b));
  });
  it('share the choices about the log and not the ones about the device', () => {
    const a = log(), b = log(); a.settings = { ...a.settings, updatedAt: 10, theme: 'dark', weightUnit: 'lb' }; b.settings = { ...b.settings, updatedAt: 20, theme: 'light', weightUnit: 'kg', lastBackup: '2026-01-01' };
    expect(meet(a, b, false, NOW).settings).toMatchObject({ theme: 'dark', weightUnit: 'kg', lastBackup: null });
    expect(meet(b, a, false, NOW).settings).toBeNull(); expect(meet(b, a, true, NOW).settings).toMatchObject({ weightUnit: 'lb', theme: 'light' });
  });
  it('end up the same after any order of changes and meetings', () => {
    let r = 3; const any = (n: number) => (r = (r * 48271) % 2147483647) % n;
    for (let round = 0; round < 60; round++) {
      const ds = [log(), log(), log()]; let t = 1000;
      for (let i = 0; i < 40; i++) {
        const k = any(3), d = ds[k]; t += any(3);
        if (any(3)) { const id = any(2) ? `s${any(5)}` : `d${k}-${i}`; ds[k] = { ...d, doses: [...d.doses.filter((x) => x.id !== id), dose(id, t, { deleted: !any(3), amount: 1 + any(4), slot: `2026-12-${10 + any(4)}#08:00` })] }; }
        else ds[k] = meet(d, ds[(k + 1 + any(2)) % 3], false, NOW).data;
      }
      for (let i = 0; i < 4; i++) for (const [x, y] of [[0, 1], [1, 2], [2, 0], [1, 0], [2, 1], [0, 2]]) ds[x] = meet(ds[x], ds[y], false, NOW).data;
      expect(plain(ds[1])).toBe(plain(ds[0])); expect(plain(ds[2])).toBe(plain(ds[0]));
    }
  });
});
