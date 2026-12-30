import { signal } from '@preact/signals';
import { BackupError } from './core/backup';
import { bare, fromText, MOST, PIECE, readSay, toText, type Head, type Say } from './core/scan';
import { keysOf, openCopy, packCopy, seal, unseal, type Copy, type Keys } from './core/sync';
import { absorb, data, eraseAll, settings, storage } from './store';
import { thisDevice } from './sync';

/**
 * Matches the logs of two devices that are both open. A scanned code introduces them: each leaves one locked note on the
 * server this app came from (deploy/meet.js), saying where it can be reached. The logs then go straight from one to the
 * other, over the network both are on. No address outside this server is asked for anything, so it needs that shared network.
 */
export const WHY: Record<string, string> = {
  none: 'This copy of the app cannot introduce two devices. A backup file still moves the log: You, Back up, then Restore on the other one.',
  offline: 'The devices need the internet for a moment to find each other. Check the connection and try again.',
  busy: 'Too many tries in a short time. Wait a minute, then try again.',
  old: 'That code has run out or was used already. Show a new one on the other device, and scan it.',
  apart: 'The two devices could not reach each other. Put both on the same Wi-Fi, not a guest network and with any VPN off. If the browser asks to find devices on your network, allow it. Then try again with a new code.',
  cut: 'The connection broke off. Keep the app open on both devices, and scan a new code. Trying again never doubles anything.',
  newer: 'The other device runs a newer version of the app. Update this one, then try again.',
  older: 'The other device runs an older version of the app. Update it, then try again.',
  big: 'The log is too large to send this way.',
  damaged: 'What the other device sent could not be read. Your log is as it was.',
  device: 'This device could not store what the other one sent. Free some space, then try again.',
  theirs: 'The other device could not take in this log. Free some space there, then try again with a new code.',
  empty: 'Neither device has a log of its own yet, so there is nothing to match up.',
};
const no = (why: string) => new Error(why);
export const whyOf = (e: unknown) => WHY[(e as Error)?.message] ?? WHY.cut;

/** When and with what this device last matched up. Kept on the device and out of the log. */
export interface Met { at: number; name: string }
const BOX = 'glpathlete-met';
export const lastMet = signal<Met | null>((() => { try { return JSON.parse(localStorage.getItem(BOX) ?? 'null'); } catch { return null; } })());
export const setMet = (m: Met | null) => { lastMet.value = m; try { if (m) localStorage.setItem(BOX, JSON.stringify(m)); else localStorage.removeItem(BOX); } catch { /* it lasts until the app is closed */ } };

/** Who passes the notes: the server the app came from, or another one named when the app is built. It needs no other part of this app. */
const NOTES: string = import.meta.env.VITE_MEET || './meet/';
async function ask(path: string, init: RequestInit = {}): Promise<Response> {
  let r: Response;
  try { r = await fetch(NOTES + path, { ...init, cache: 'no-store', signal: AbortSignal.timeout(15_000) }); } catch { throw no('offline'); }
  if (r.status === 429) throw no('busy');
  if ([502, 503, 504].includes(r.status)) throw no('offline');
  if (r.headers.get('X-Link') !== 'meet') throw no('none');
  return r;
}
const leaveNote = async (k: Keys, as: string, text: string) => { const r = await ask(`${k.room}.${as}`, { method: 'POST', body: toText(await seal(text, k, as)) }); if (!r.ok) throw no(r.status === 409 ? 'old' : 'none'); };
/** Reading a note takes it away, so a code works once. */
async function takeNote(k: Keys, as: string): Promise<string | null> {
  const r = await ask(`${k.room}.${as}`);
  if (r.status !== 200) return null;
  const b = fromText(await r.text());
  try { return await unseal(b!, k, as); } catch { throw no('old'); }
}
const nap = (ms: number, stop: AbortSignal) => new Promise<void>((ok, bad) => { if (stop.aborted) return bad(no('left')); const t = setTimeout(ok, ms); stop.addEventListener('abort', () => { clearTimeout(t); bad(no('left')); }, { once: true }); });

/** All the ways to reach this device, in one go, so one note is enough. */
const gathered = (pc: RTCPeerConnection) => new Promise<void>((ok) => { if (pc.iceGatheringState === 'complete') return ok(); const t = setTimeout(ok, 4000); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); ok(); } }); });
const opened = (pc: RTCPeerConnection, ch: RTCDataChannel, stop: AbortSignal) => new Promise<void>((ok, bad) => {
  if (ch.readyState === 'open') return ok();
  const t = setTimeout(() => bad(no('apart')), 25_000);
  ch.addEventListener('open', () => { clearTimeout(t); ok(); });
  pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'failed') { clearTimeout(t); bad(no('apart')); } });
  stop.addEventListener('abort', () => { clearTimeout(t); bad(no('left')); }, { once: true });
});

export interface Done { name: string; /** entries that were new or changed here */ came: number; twice: number; /** whether there was a log here to send */ gave: boolean }
type Role = 'host' | 'guest';
/**
 * Both send what they hold and take in what comes. The one that showed the code speaks first. Chrome can hand the scanning device a line it calls
 * open and lose what is said on it right away, without an error, so that one speaks once it has heard the other.
 */
async function swap(pc: RTCPeerConnection, ch: RTCDataChannel, k: Keys, role: Role, stop: AbortSignal): Promise<Done> {
  ch.binaryType = 'arraybuffer';
  const other: Role = role === 'host' ? 'guest' : 'host', say = (s: Say) => ch.send(JSON.stringify(s));
  let head: Head | null = null, got = 0, last = Date.now();
  const parts: ArrayBuffer[] = [];
  let met!: () => void, heard!: (h: Head) => void, taken!: () => void, fail!: (e: Error) => void;
  const spoken = new Promise<void>((ok) => { met = ok; }), theirs = new Promise<Head>((ok) => { heard = ok; }), answer = new Promise<void>((ok) => { taken = ok; }), broke = new Promise<never>((_, bad) => { fail = bad; });
  broke.catch(() => { /* heard by whoever is waiting */ });
  ch.onmessage = (e) => {
    last = Date.now(); met();
    if (typeof e.data === 'string') {
      const s = readSay(e.data);
      if (!s) return fail(no('damaged'));
      if (s.t === 'got') return taken();
      if (s.t === 'bad') return fail(no(s.why === 'newer' ? 'older' : 'theirs'));
      if (head) return fail(no('damaged'));
      head = s; if (!s.size) heard(s);
      return;
    }
    got += e.data.byteLength; parts.push(e.data);
    if (!head || got > head.size) return fail(no('damaged'));
    if (got === head.size) heard(head);
  };
  const cut = () => fail(no('cut'));
  ch.addEventListener('close', cut); ch.addEventListener('error', cut);
  pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'failed') cut(); });
  stop.addEventListener('abort', () => fail(no('left')), { once: true });
  // a phone that went to sleep does not say so
  const quiet = setInterval(() => { if (Date.now() - last > 30_000) cut(); }, 2000);
  const or = <T>(p: Promise<T>) => Promise.race([p, broke]);
  /** Chrome can call a line it was just handed open, and then not open for a moment. Sending in that moment throws, so what is said waits for it. */
  const up = async () => { while (ch.readyState !== 'open') await or(new Promise<void>((ok) => setTimeout(ok, 20))); };
  try {
    const mine = data.value, none = bare(mine);
    const send = async () => {
      const body = none ? new Uint8Array(0) : await seal(await packCopy(mine, thisDevice(), Date.now()), k, `log.${role}`);
      if (body.length > MOST) throw no('big');
      if (role === 'guest') await or(spoken);
      await up();
      say({ t: 'log', name: thisDevice(), size: body.length });
      ch.bufferedAmountLowThreshold = 262_144;
      for (let i = 0; i < body.length; i += PIECE) {
        if (ch.bufferedAmount > 1_048_576) await or(new Promise<void>((ok) => ch.addEventListener('bufferedamountlow', () => { last = Date.now(); ok(); }, { once: true })));
        ch.send(body.slice(i, i + PIECE));
      }
    };
    const take = async (): Promise<Done> => {
      const h = await or(theirs), out: Done = { name: h.name, came: 0, twice: 0, gave: !none };
      if (!h.size) { if (none) throw no('empty'); await up(); say({ t: 'got' }); return out; }
      try {
        let copy: Copy;
        try { copy = await openCopy(await unseal(new Uint8Array(await new Blob(parts).arrayBuffer()), k, `log.${other}`)); } catch (e) { throw no(e instanceof BackupError && e.code === 'newer' ? 'newer' : 'damaged'); }
        if (stop.aborted) throw no('left');
        // only now, with the other log in hand, does the sample or the empty start make way
        const s = settings.value;
        if ((s.sample || !s.onboarded) && !(await eraseAll({ theme: s.theme, onboarded: true }))) throw no('device');
        const met = await absorb(copy.data, none);
        if (!met || (storage.value !== 'ok' && storage.value !== 'memory')) throw no('device');
        out.came = met.writes.length; out.twice = met.twice.length;
      } catch (e) { say({ t: 'bad', why: (e as Error).message }); throw e; }
      say({ t: 'got' });
      return out;
    };
    const [, out] = await Promise.all([or(send()), take(), or(answer)]);
    setMet({ at: Date.now(), name: out.name });
    // the last word has to be on its way before the line goes
    await new Promise((ok) => setTimeout(ok, 400));
    return out;
  } catch (e) { await new Promise((ok) => setTimeout(ok, 200)); throw e; } finally { clearInterval(quiet); }
}

/** How long a code can be scanned. The server forgets the note after two minutes. */
export const LASTS = 110_000;
/** Shows a code and waits for the other device. `ready` is called once the code works, `found` when the other one has scanned it. */
export async function host(secret: string, stop: AbortSignal, ready: () => void, found: () => void): Promise<Done> {
  const pc = new RTCPeerConnection();
  try {
    const k = await keysOf(secret), ch = pc.createDataChannel('log');
    await pc.setLocalDescription(await pc.createOffer());
    await gathered(pc);
    await leaveNote(k, 'offer', pc.localDescription!.sdp);
    if (stop.aborted) throw no('left');
    ready();
    const till = Date.now() + LASTS;
    for (;;) {
      await nap(1500, stop);
      // a moment without a connection is not the end of it
      const sdp = await takeNote(k, 'answer').catch((e) => { if (e.message === 'offline' || e.message === 'busy') return null; throw e; });
      if (sdp) { found(); await pc.setRemoteDescription({ type: 'answer', sdp }); break; }
      if (Date.now() > till) throw no('old');
    }
    await opened(pc, ch, stop);
    return await swap(pc, ch, k, 'host', stop);
  } finally { pc.close(); }
}
/** Answers a code that was scanned. */
export async function guest(secret: string, stop: AbortSignal): Promise<Done> {
  const pc = new RTCPeerConnection();
  try {
    const k = await keysOf(secret), sdp = await takeNote(k, 'offer');
    if (!sdp) throw no('old');
    const coming = new Promise<RTCDataChannel>((ok) => { pc.ondatachannel = (e) => { e.channel.binaryType = 'arraybuffer'; ok(e.channel); }; });
    await pc.setRemoteDescription({ type: 'offer', sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    await gathered(pc);
    await leaveNote(k, 'answer', pc.localDescription!.sdp);
    const ch = await Promise.race([coming, new Promise<never>((_, bad) => { setTimeout(() => bad(no('apart')), 25_000); pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'failed') bad(no('apart')); }); stop.addEventListener('abort', () => bad(no('left')), { once: true }); })]);
    await opened(pc, ch, stop);
    return await swap(pc, ch, k, 'guest', stop);
  } finally { pc.close(); }
}
