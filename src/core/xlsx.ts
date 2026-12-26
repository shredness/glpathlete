import { zipList, zipOpen, type ZipEntry } from './zip';

/** The sheets of an Excel file as plain rows of text, in the order of the workbook. Dates come out as 2026-03-04 or 2026-03-04 08:30. */
export interface Sheet { name: string; rows: string[][] }

const MAX = 120e6;
const plain = (s: string) => s.replace(/&(lt|gt|quot|apos|amp|#x?[0-9a-f]+);/gi, (_, e: string) => {
  const named: Record<string, string> = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };
  if (e[0] !== '#') return named[e.toLowerCase()];
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
});
/** the text runs of a cell or a shared string; the ones that spell out how to say it are left out */
const runs = (x: string) => [...x.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => plain(m[1])).join('');
const attr = (tag: string, n: string) => new RegExp(`(?:^|\\s)${n}="([^"]*)"`).exec(tag)?.[1] ?? '';
const p2 = (n: number) => String(n).padStart(2, '0');
/** Excel counts days, from 1900 or on old Macs from 1904. */
export function serialDate(n: number, from1904 = false): string {
  const d = new Date(Math.round(((from1904 ? n + 1462 : n) - 25569) * 86400) * 1000), clock = d.getUTCHours() * 60 + d.getUTCMinutes();
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}${clock ? ` ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}` : ''}`;
}
/** Which cell styles show a date, and which only a time of day. */
function dateStyles(xml: string): ('date' | 'time' | null)[] {
  const own = new Map([...xml.matchAll(/<numFmt\s([^>]*)>/g)].map((m) => [attr(m[1], 'numFmtId'), plain(attr(m[1], 'formatCode')).replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '')]));
  const xfs = /<cellXfs[\s\S]*?<\/cellXfs>/.exec(xml)?.[0] ?? '';
  return [...xfs.matchAll(/<xf\s([^>]*)>/g)].map((m) => {
    const id = Number(attr(m[1], 'numFmtId')), code = own.get(String(id));
    if (code !== undefined) return /[dy]/i.test(code) ? 'date' : /h|s/i.test(code) ? 'time' : null;
    return (id >= 14 && id <= 17) || id === 22 ? 'date' : (id >= 18 && id <= 21) || (id >= 45 && id <= 47) ? 'time' : null;
  });
}
const colOf = (ref: string) => [...ref.replace(/\d/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

/** Null when the file is not an Excel workbook. */
export async function readXlsx(file: Blob): Promise<Sheet[] | null> {
  const all = await zipList(file);
  if (!all?.some((e) => e.name === 'xl/workbook.xml')) return null;
  const get = async (name: string): Promise<string> => {
    const e: ZipEntry | undefined = all.find((x) => x.name === name);
    if (!e) return '';
    if (e.full > MAX) throw new Error('big');
    return new Response(await zipOpen(file, e)).text();
  };
  const book = await get('xl/workbook.xml'), rels = await get('xl/_rels/workbook.xml.rels'), styles = dateStyles(await get('xl/styles.xml'));
  const shared = [...(await get('xl/sharedStrings.xml')).matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>|<si\/>/g)].map((m) => runs(m[1] ?? ''));
  const from1904 = /date1904="(1|true)"/.test(book), where = new Map([...rels.matchAll(/<Relationship\s([^>]*)>/g)].map((m) => [attr(m[1], 'Id'), attr(m[1], 'Target')]));
  const out: Sheet[] = [];
  for (const m of book.matchAll(/<sheet\s([^>]*)>/g)) {
    const to = where.get(attr(m[1], 'r:id')) ?? '', xml = await get(to.startsWith('/') ? to.slice(1) : `xl/${to}`), rows: string[][] = [];
    for (const r of xml.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)) {
      const row: string[] = [];
      for (const c of r[1].matchAll(/<c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const tag = c[1] ?? '', ref = attr(tag, 'r'), at = ref ? colOf(ref) : row.length, body = c[2] ?? '', kind = attr(tag, 't'), v = plain(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? ''), look = styles[Number(attr(tag, 's') || 0)];
        if (at > 500) continue;
        while (row.length < at) row.push('');
        row[at] = kind === 's' ? shared[Number(v)] ?? '' : kind === 'inlineStr' ? runs(body) : kind === 'e' ? '' : !kind || kind === 'n' ? (v && look && Number.isFinite(Number(v)) ? (look === 'date' ? serialDate(Number(v), from1904) : serialDate(Number(v) % 1 + 25569).slice(11) || '00:00') : v && /[eE]|\.\d{12,}/.test(v) ? String(Number(Number(v).toPrecision(12))) : v) : v;
      }
      if (row.some((x) => x !== '')) rows.push(row);
    }
    out.push({ name: plain(attr(m[1], 'name')), rows });
  }
  return out;
}
