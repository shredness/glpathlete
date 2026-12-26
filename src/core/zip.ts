export interface ZipEntry { name: string; off: number; packed: number; full: number; how: number }
const u16 = (v: DataView, at: number) => v.getUint16(at, true), u32 = (v: DataView, at: number) => v.getUint32(at, true);
const view = async (b: Blob) => new DataView(await b.arrayBuffer());

/** What is in a zip, read from its directory at the end. Null when the file is not a zip. */
export async function zipList(file: Blob): Promise<ZipEntry[] | null> {
  const head = await view(file.slice(0, 4));
  if (head.byteLength < 4 || u32(head, 0) !== 0x04034b50) return null;
  const from = Math.max(0, file.size - 65_557), tail = await view(file.slice(from));
  let end = tail.byteLength - 22;
  while (end >= 0 && u32(tail, end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('zip');
  const size = u32(tail, end + 12), at = u32(tail, end + 16);
  if (at === 0xffffffff) throw new Error('big');
  const dir = await view(file.slice(at, at + size)), text = new TextDecoder(), out: ZipEntry[] = [];
  for (let p = 0; p + 46 <= dir.byteLength && u32(dir, p) === 0x02014b50;) {
    const n = u16(dir, p + 28);
    out.push({ name: text.decode(new Uint8Array(dir.buffer, p + 46, n)), how: u16(dir, p + 10), packed: u32(dir, p + 20), full: u32(dir, p + 24), off: u32(dir, p + 42) });
    p += 46 + n + u16(dir, p + 30) + u16(dir, p + 32);
  }
  return out;
}
export async function zipOpen(file: Blob, e: ZipEntry): Promise<ReadableStream<Uint8Array<ArrayBuffer>>> {
  if (e.packed === 0xffffffff || e.off === 0xffffffff) throw new Error('big');
  const local = await view(file.slice(e.off, e.off + 30)), start = e.off + 30 + u16(local, 26) + u16(local, 28), body = file.slice(start, start + e.packed);
  if (e.how === 0) return body.stream() as ReadableStream<Uint8Array<ArrayBuffer>>;
  if (e.how !== 8) throw new Error('zip');
  return body.stream().pipeThrough(new DecompressionStream('deflate-raw')) as ReadableStream<Uint8Array<ArrayBuffer>>;
}
