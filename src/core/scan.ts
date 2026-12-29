import { hex, newSecret } from './sync';
import { COLLECTIONS, type Data } from './types';

/**
 * Two devices matched up by scanning a code. The code is one secret, used once. From it come the name under which the two
 * leave each other a note, and the key that locks those notes, so whoever passes them on can neither read nor change them.
 */
const ABC = /^[0-9A-HJKMNP-TV-Z]{26}$/;
export const newMeet = newSecret;
export const sayMeet = (s: string) => s.match(/.{1,5}/g)!.join(' ');
export const meetLink = (base: string, s: string) => `${base.replace(/[#?].*$/, '')}#meet=${s}`;
/** The secret in a scanned link, or typed by hand. Null when it is not one, as with the pairing code of a hosted copy. */
export function readMeet(text: string): string | null {
  const s = text.trim().replace(/^.*#\/?meet(=|%3D)/i, '').replace(/%20|[\s-]/g, '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1');
  return ABC.test(s) ? s : null;
}

/** Nothing of the person's own is in it, so there is nothing to match and the other log is simply taken over. */
export const bare = (d: Data) => d.settings.sample || !d.settings.onboarded || COLLECTIONS.every((c) => !d[c].some((r) => c !== 'exercises' || r.updatedAt));

/** Said first by each side: how much is coming, or that there is nothing. */
export interface Head { t: 'log'; name: string; size: number }
export type Say = Head | { t: 'got' } | { t: 'bad'; why: string };
export const MOST = 64e6, PIECE = 16_384;
export function readSay(x: string): Say | null {
  let j: any;
  try { j = JSON.parse(x); } catch { return null; }
  if (j?.t === 'got') return { t: 'got' };
  if (j?.t === 'bad') return { t: 'bad', why: String(j.why).slice(0, 20) };
  return j?.t === 'log' && Number.isInteger(j.size) && j.size >= 0 && j.size <= MOST ? { t: 'log', name: typeof j.name === 'string' ? j.name.slice(0, 60) : 'A device', size: j.size } : null;
}

/** A note is text, so a web server can hold it as it is. */
export const toText = (b: Uint8Array) => hex(b);
export const fromText = (s: string): Uint8Array<ArrayBuffer> | null => (/^([0-9a-f]{2})+$/.test(s) ? new Uint8Array(s.match(/../g)!.map((x) => parseInt(x, 16))) : null);
