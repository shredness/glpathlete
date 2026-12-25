import { describe, expect, it } from 'vitest';
import { readHealth } from '../../src/core/applehealth';

const rec = (type: string, at: string, value: number | string, unit: string, who = 'Scale') => `  <Record type="HKQuantityTypeIdentifier${type}" sourceName="${who}" sourceVersion="1" device="&lt;&lt;HKDevice: 0x1&gt;&gt;" unit="${unit}" creationDate="${at} -0500" startDate="${at} -0500" endDate="${at} -0500" value="${value}"/>\n`;
const xml = (body: string) => `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE HealthData [\n<!ATTLIST Record type CDATA #REQUIRED>\n]>\n<HealthData locale="en_US">\n <ExportDate value="2026-12-14 09:00:00 -0500"/>\n${body}</HealthData>\n`;
/** A zip as Apple writes one: several files, and the sizes after the data. */
const zip = async (files: [string, string][], store = false) => {
  const parts: Uint8Array<ArrayBuffer>[] = [], dir: Uint8Array<ArrayBuffer>[] = []; let at = 0;
  const bytes = async (x: ReadableStream | Blob) => new Uint8Array(await new Response(x).arrayBuffer());
  const head = (n: number, u32: [number, number][], u16: [number, number][]) => { const v = new DataView(new ArrayBuffer(n)); for (const [o, x] of u32) v.setUint32(o, x, true); for (const [o, x] of u16) v.setUint16(o, x, true); return new Uint8Array(v.buffer); };
  for (const [name, text] of files) {
    const raw = await bytes(new Blob([text])), n = await bytes(new Blob([name])), data = store ? raw : await bytes(new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'))), how = store ? 0 : 8;
    const all = await bytes(new Blob([head(30, [[0, 0x04034b50]], [[6, 8], [8, how], [26, n.length], [28, 4]]), n, new Uint8Array(4), data, new Uint8Array(16)]));
    parts.push(all); dir.push(head(46, [[0, 0x02014b50], [20, data.length], [24, raw.length], [42, at]], [[10, how], [28, n.length]]), n); at += all.length;
  }
  const size = dir.reduce((n, x) => n + x.length, 0);
  return new Blob([...parts, ...dir, head(22, [[0, 0x06054b50], [12, size], [16, at]], [])]);
};
const T = '2026-12-14';
const some = xml(rec('BodyMass', '2026-12-01 21:00:00', 200, 'lb') + rec('BodyMass', '2026-12-01 07:00:00', 198.4, 'lb') + rec('BodyMass', '2026-12-02 07:00:00', 90, 'kg')
  + rec('StepCount', '2026-12-02 07:00:00', 90, 'count') + rec('RestingHeartRate', '2026-12-02 08:00:00', 58, 'count/min') + rec('RestingHeartRate', '2026-12-02 20:00:00', 61, 'count/min')
  + rec('DietaryProtein', '2026-12-02 08:00:00', 30, 'g', 'Food A') + rec('DietaryProtein', '2026-12-02 13:00:00', 45.4, 'g', 'Food A') + rec('DietaryProtein', '2026-12-02 13:00:00', 45, 'g', 'Food B')
  + rec('WaistCircumference', '2026-12-02 08:00:00', 34, 'in'));

describe('an Apple Health export', () => {
  it('gives the first weight, the last pulse and one app’s protein for a day', async () => {
    const h = await readHealth(new Blob([some]), T);
    expect(h.days).toEqual([{ id: '2026-12-01', updatedAt: 0, kg: expect.closeTo(89.993, 2) }, { id: '2026-12-02', updatedAt: 0, kg: 90, pulse: 61, waistCm: 86.4, proteinG: 75 }]);
    expect(h.count).toEqual({ kg: 2, pulse: 1, proteinG: 1, waistCm: 1 });
  });
  it('is found in the zip by size, whatever the phone’s language calls it, packed or not', async () => {
    for (const store of [false, true]) {
      const z = await zip([['apple_health_export/export_cda.xml', `<ClinicalDocument>${'x'.repeat(some.length * 2)}</ClinicalDocument>`], ['apple_health_export/workout-routes/a.gpx', '<gpx/>'], ['apple_health_export/导出.xml', some]], store);
      expect((await readHealth(z, T)).days).toHaveLength(2);
    }
  });
  it('reads records that are cut by the end of a part, in a long file', async () => {
    const day = (i: number) => new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10);
    const long = xml(Array.from({ length: 2000 }, (_, i) => rec('BodyMass', `${day(i)} 07:00:00`, 80 + (i % 7), 'kg') + rec('HeartRate', `${day(i)} 07:00:00`, 70, 'count/min').repeat(5)).join(''));
    const bytes = new TextEncoder().encode(long), odd = { size: bytes.length, slice: (a: number, b: number) => new Blob([bytes.slice(a, b)]), stream: () => new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += 997) c.enqueue(bytes.slice(i, i + 997)); c.close(); } }) } as unknown as Blob;
    const h = await readHealth(odd, T);
    expect(h.count.kg).toBe(2000); expect(h.days[13].kg).toBe(80 + (13 % 7));
  });
  it('leaves out units it does not know, days to come and impossible numbers', async () => {
    const h = await readHealth(new Blob([xml(rec('BodyMass', '2026-12-01 07:00:00', 90, 'stone') + rec('BodyMass', '2027-01-01 07:00:00', 90, 'kg') + rec('BodyMass', '2026-12-03 07:00:00', 9, 'kg') + rec('BodyMass', '2026-12-04 07:00:00', '', 'kg'))]), T);
    expect(h.days).toEqual([]);
  });
  it('refuses files that are something else', async () => {
    await expect(readHealth(new Blob(['<html><body>hello</body></html>']), T)).rejects.toThrow('none');
    await expect(readHealth(await zip([['a.txt', 'hi']]), T)).rejects.toThrow('none');
    await expect(readHealth(new Blob([new Uint8Array([0x50, 0x4b, 3, 4, 0, 0])]), T)).rejects.toThrow('zip');
  });
});
