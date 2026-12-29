import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { bare, meetLink, newMeet, readMeet, sayMeet } from '../core/scan';
import { data, ready, settings, storage } from '../store';
import { guest, host, lastMet, WHY, whyOf, type Done } from '../meet';
import { linked, thisDevice } from '../sync';
import { Field, Icon, Sheet } from './bits';
import { ago, Picture, SyncSheet } from './sync';
import { route } from './route';
import { draft } from './workout';

/** Open, with the code that came in with the address if the phone's own camera read one. */
export const meeting = signal<{ code?: string } | null>(null);
export function readMeetLink() {
  if (!/^#\/?meet(=|%3D)/i.test(location.hash)) return;
  meeting.value = { code: location.hash };
  route.value = 'today';
  try { history.replaceState(null, '', location.pathname); } catch { /* a sandboxed frame may refuse */ }
}
/** Drawn beside the app and not in it: the screen behind turns from the welcome page into the log halfway through. */
export function MeetHost() {
  const m = meeting.value, [own, setOwn] = useState(false), close = () => { meeting.value = null; setOwn(false); };
  if (!m || !ready.value || storage.value === 'unread') return null;
  return !m.code && (linked.value || own) ? <SyncSheet onClose={close} /> : <MeetSheet key={m.code} code={m.code} onClose={close} onOwn={() => setOwn(true)} />;
}

interface Reader { detect(v: HTMLVideoElement): Promise<{ rawValue: string }[]> }
const Built = (globalThis as { BarcodeDetector?: new (o: object) => Reader }).BarcodeDetector;
/** Looks through the camera until it sees one of our codes. Nothing it sees is kept. */
function Finder({ onCode, onFail }: { onCode: (s: string) => void; onFail: (why: string) => void }) {
  const ref = useRef<HTMLVideoElement>(null), [other, setOther] = useState(false);
  useEffect(() => {
    let on = true, stream: MediaStream | undefined, t: ReturnType<typeof setTimeout> | undefined;
    void (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('none');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 1280 } } });
        const v = ref.current;
        if (!on || !v) { stream.getTracks().forEach((x) => x.stop()); return; }
        v.srcObject = stream; await v.play();
      } catch (e) { if (on) onFail((e as Error).name === 'NotAllowedError' ? 'The camera is not allowed for this app. Allow it in the browser’s site settings, or type the code instead.' : 'There is no camera to use here. Type the code instead.'); return; }
      const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
      const plain = async (v: HTMLVideoElement) => {
        const { default: read } = await import('jsqr'), side = Math.min(v.videoWidth, v.videoHeight), n = Math.min(side, 640);
        if (!n) return [];
        pen.canvas.width = pen.canvas.height = n;
        pen.drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, n, n);
        const hit = read(pen.getImageData(0, 0, n, n).data, n, n, { inversionAttempts: 'dontInvert' });
        return hit ? [hit.data] : [];
      };
      let built = Built ? new Built({ formats: ['qr_code'] }) : null;
      const look = async () => {
        const v = ref.current;
        if (!on || !v) return;
        let seen: string[] = [];
        // some browsers offer their own reader and then have none behind it
        if (built) try { seen = (await built.detect(v)).map((x) => x.rawValue); } catch { built = null; }
        if (!built) try { seen = await plain(v); } catch { /* the next picture may do */ }
        if (!on) return;
        const code = seen.map((x) => /#\/?meet=/i.test(x) ? readMeet(x) : null).find(Boolean);
        if (code) return onCode(code);
        if (seen.length) setOther(true);
        t = setTimeout(look, 150);
      };
      void look();
    })();
    return () => { on = false; clearTimeout(t); stream?.getTracks().forEach((x) => x.stop()); };
  }, []);
  return <><div class="finder"><video ref={ref} playsInline muted aria-label="What the camera sees" /></div><p class="hint" role="status">{other ? 'That is a different code. Use the one under Sync my devices, Show a code.' : 'Point it at the code on the other device.'}</p></>;
}

type At = { s: 'pick' } | { s: 'type' } | { s: 'find' } | { s: 'sure'; code: string } | { s: 'show'; code: string; ready: boolean } | { s: 'busy' } | { s: 'done'; d: Done } | { s: 'bad'; why: string };
const things = (n: number) => `${n} ${n === 1 ? 'entry' : 'entries'}`;
export function MeetSheet({ onClose, code, onOwn }: { onClose: () => void; code?: string; onOwn?: () => void }) {
  const [at, setAt] = useState<At>(() => { if (!code) return { s: 'pick' }; const c = readMeet(code); return c ? { s: 'sure', code: c } : { s: 'bad', why: 'That code is not complete. Scan it again.' }; });
  const [typed, setTyped] = useState(''), [err, setErr] = useState(''), stop = useRef(new AbortController());
  useEffect(() => () => stop.current.abort(), []);
  const hand = matchMedia('(pointer: coarse)').matches, none = bare(data.value), last = lastMet.value;
  const run = async (go: (s: AbortSignal) => Promise<Done>) => {
    stop.current.abort();
    const c = stop.current = new AbortController();
    try { const d = await go(c.signal); if (!c.signal.aborted) setAt({ s: 'done', d }); } catch (e) { if (!c.signal.aborted) { console.warn('Match up', e); setAt({ s: 'bad', why: whyOf(e) }); } }
  };
  const show = () => { const c = newMeet(); setAt({ s: 'show', code: c, ready: false }); void run((s) => host(c, s, () => setAt({ s: 'show', code: c, ready: true }), () => setAt({ s: 'busy' }))); };
  const answer = (c: string) => { setAt({ s: 'busy' }); void run((s) => guest(c, s)); };
  const again = () => { stop.current.abort(); setErr(''); setAt({ s: 'pick' }); };
  const enter = () => { const c = readMeet(typed); if (c) answer(c); else setErr('That is not a whole code. It has 26 letters and digits.'); };
  const scanB = <button type="button" class={`btn wide${hand ? '' : ' ghost'}`} onClick={() => setAt({ s: 'find' })}>Scan a code</button>, showB = <button type="button" class={`btn wide${hand ? ' ghost' : ''}`} onClick={show}>Show a code</button>;
  const foot = at.s === 'sure' ? <button type="button" class="btn" onClick={() => answer(at.code)}>Match up</button> : at.s === 'type' ? <button type="button" class="btn" disabled={!typed.trim()} onClick={enter}>Match up</button> : at.s === 'done' ? <button type="button" class="btn" onClick={onClose}>Done</button> : at.s === 'bad' ? <button type="button" class="btn" onClick={again}>Try again</button> : at.s === 'pick' ? undefined : <button type="button" class="btn ghost" onClick={again}>Cancel</button>;
  return (
    <Sheet title="Sync my devices" live onClose={onClose} foot={foot}>
      {at.s === 'pick' && <>
        <p>One scan matches up your phone and your computer, both ways. Scan again whenever one of them has something new. Nothing is stored anywhere else.</p>
        {last && <p class="hint">Last matched with {last.name} {ago(last.at)}.</p>}
        <ol class="moves"><li>Open glpathlete on both, on the same Wi-Fi.</li><li>On one of them, here, choose <b>Show a code</b>.</li><li>On the other, choose <b>Scan a code</b> and point it at the first.</li></ol>
        <div class="stack">{hand ? <>{scanB}{showB}</> : <>{showB}{scanB}</>}</div>
        <Note none={none} />
        <div class="wlinks"><button type="button" class="link" onClick={() => setAt({ s: 'type' })}>Type a code instead</button>{onOwn && <button type="button" class="link" onClick={onOwn}>Sync through my own server</button>}</div></>}
      {at.s === 'type' && <><Field label="Code from the other device" error={err || null} hint="The 26 letters and digits under its picture. Spaces and capitals do not matter.">{(id, h) => <input id={id} aria-describedby={h} type="text" autocomplete="off" autocapitalize="characters" spellcheck={false} value={typed} onInput={(e) => { setTyped(e.currentTarget.value); setErr(''); }} onKeyDown={(e) => { if (e.key === 'Enter' && typed.trim()) enter(); }} />}</Field><Yours /></>}
      {at.s === 'find' && <><Finder onCode={answer} onFail={(why) => { setErr(why); setAt({ s: 'type' }); }} /><Yours /></>}
      {at.s === 'sure' && <><p>This matches up {thisDevice() === 'Computer' ? 'this device' : `this ${thisDevice()}`} with the device showing the code, both ways.</p><Yours /><Note none={none} />{none && !settings.value.sample && <p class="check care">This browser has no log yet. If glpathlete is already on your home screen or in another browser, open it there and scan from inside it: You, Sync my devices.</p>}</>}
      {at.s === 'show' && (at.ready ? <>
        <p>On the other device, open glpathlete, then You, Sync my devices, <b>Scan a code</b>.</p>
        <Picture text={meetLink(location.href, at.code)} label="Code to scan with the other device" />
        <p class="paircode">{sayMeet(at.code)}</p>
        <p class="hint" role="status">Waiting for the other device. The code works once, within two minutes. Whoever scans it gets your log, so keep it to yourself.</p></> : <p role="status">Making a code</p>)}
      {at.s === 'busy' && <p role="status">Matching up. Keep the app open on both devices.</p>}
      {at.s === 'done' && <><p class="check ok" role="status"><Icon n="check" size={18} /> Both devices match now.</p><p>{at.d.came ? `${things(at.d.came)} came in from ${at.d.name}.` : `${at.d.name} had nothing new for this one.`}{at.d.gave ? ' It has everything from here.' : ''}{at.d.twice ? ` ${at.d.twice === 1 ? 'One dose was' : `${at.d.twice} doses were`} ticked on both, and ${at.d.twice === 1 ? 'counts' : 'each counts'} once.` : ''}</p><p class="hint">What you log from now on stays on its own device until the next scan.</p></>}
      {at.s === 'bad' && <><p class="check stop" role="alert">{at.why}</p>{at.why === WHY.apart && <p class="hint">Without a shared network, a backup file does the same: Back up here, then Restore or merge there.</p>}</>}
    </Sheet>
  );
}
const Yours = () => <p class="note">Only go on if the code is on a device of your own. The other side gets your whole log.</p>;
const Note = ({ none }: { none: boolean }) => <>
  {settings.value.sample && <p class="note">The sample data here makes way for the log on the other device.</p>}
  {!settings.value.sample && !none && !lastMet.value && <p class="hint">The first time, a peptide you made by hand on both stays there twice, so look over the list afterwards.</p>}
  {draft.value && <p class="check care">You have a workout open. It stays on this device until you finish it, so finish it first if you want it on the other one.</p>}
</>;
