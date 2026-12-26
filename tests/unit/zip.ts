/** A zip as Apple writes one: several files, and the sizes after the data. */
export const zip = async (files: [string, string][], store = false) => {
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
