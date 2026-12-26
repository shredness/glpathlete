/** The parts of Today that can change places. Warnings and the backup reminder are not among them: they always show. */
export type Part = 'chart' | 'doses' | 'training' | 'checkin';
export interface Placed { id: Part; on: boolean }
const PARTS: Part[] = ['chart', 'doses', 'training', 'checkin'];

/** Kept as "doses,chart,-checkin,training". Anything it does not name comes after, and the chart is never hidden: its headline carries the news. */
export function readParts(v: string | null): Placed[] {
  const out: Placed[] = [];
  for (const w of (typeof v === 'string' ? v : '').split(',')) {
    const id = w.replace(/^-/, '') as Part;
    if (PARTS.includes(id) && !out.some((x) => x.id === id)) out.push({ id, on: id === 'chart' || w[0] !== '-' });
  }
  return [...out, ...PARTS.filter((id) => !out.some((x) => x.id === id)).map((id) => ({ id, on: true }))];
}
export const writeParts = (ps: Placed[]): string | null => {
  const v = ps.map((p) => (p.on ? p.id : `-${p.id}`)).join(',');
  return v === PARTS.join(',') ? null : v;
};
export const movePart = (ps: Placed[], id: Part, by: 1 | -1): Placed[] => {
  const i = ps.findIndex((p) => p.id === id), j = i + by;
  if (i < 0 || j < 0 || j >= ps.length) return ps;
  const out = [...ps]; [out[i], out[j]] = [out[j], out[i]];
  return out;
};
