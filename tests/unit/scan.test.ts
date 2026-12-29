import { expect, it } from 'vitest';
import { empty } from '../../src/core/defaults';
import { bare, fromText, meetLink, newMeet, readMeet, readSay, sayMeet, toText } from '../../src/core/scan';
import { joinLink, meet, newSecret } from '../../src/core/sync';
import type { Data, Dose } from '../../src/core/types';

it('a code reads the same scanned or typed, and a pairing code of a hosted copy is not one', () => {
  const s = newMeet(), url = meetLink('https://x.test/app/?a=1#you', s);
  expect(url).toBe(`https://x.test/app/#meet=${s}`);
  for (const t of [url, sayMeet(s), sayMeet(s).toLowerCase(), ` ${s}\n`]) expect(readMeet(t)).toBe(s);
  for (const t of ['', s.slice(1), `${s}A`, joinLink('https://x.test/', { code: 'server-code_123456', secret: newSecret() })]) expect(readMeet(t)).toBeNull();
});
it('a note survives being text, and what is not one is refused', () => {
  const b = new Uint8Array([0, 9, 255]);
  expect(fromText(toText(b))).toEqual(b);
  for (const t of ['', 'abc', 'zz']) expect(fromText(t)).toBeNull();
});
it('only the few things the two devices say to each other are listened to', () => {
  expect(readSay('{"t":"log","name":"Mac","size":5}')).toEqual({ t: 'log', name: 'Mac', size: 5 });
  for (const t of ['x', 'null', '{"t":"log","size":-1}', '{"t":"log","size":1e12}', '{"t":"other"}']) expect(readSay(t)).toBeNull();
});
it('a log is bare until something of the person is in it, and a deletion is something', () => {
  const d = empty(), on = { ...d, settings: { ...d.settings, onboarded: true } }, x = { id: 'a', updatedAt: 1, deleted: true } as Dose;
  expect([bare(d), bare(on), bare({ ...on, doses: [x] }), bare({ ...on, settings: { ...on.settings, sample: true }, doses: [x] })]).toEqual([true, true, false, true]);
});
it('two logs that cross on the way, each sent before the other came in, end up the same', () => {
  let r = 5; const any = (n: number) => (r = (r * 48271) % 2147483647) % n;
  const flat = (d: Data) => JSON.stringify([...d.doses].sort((a, b) => a.id.localeCompare(b.id)));
  const change = (d: Data, who: string, t: number): Data => { const id = any(2) ? `s${any(4)}` : `${who}${t}`; return { ...d, doses: [...d.doses.filter((x) => x.id !== id), { id, updatedAt: t, protocolId: 'p', at: '2026-12-20T08:00', slot: `2026-12-2${any(3)}#08:00`, status: 'taken', amount: 1 + any(3), unit: 'mg', deleted: !any(4) }] }; };
  for (let n = 0; n < 200; n++) {
    let a = empty(), b = empty(), t = 1000;
    for (let day = 0; day < 4; day++) {
      for (let i = 0; i < 6; i++) { t += any(2); if (any(2)) a = change(a, 'a', t); else b = change(b, 'b', t); }
      [a, b] = [meet(a, b, false, 1e12).data, meet(b, a, false, 1e12).data];
      expect(flat(a)).toBe(flat(b));
    }
  }
});
