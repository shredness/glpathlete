import { signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import { fmtDay } from '../core/dates';
import { joinLink, readPair, sayPair } from '../core/sync';
import { data, day, settings } from '../store';
import { begin, endAll, join, leave, linked, syncing, syncNow, thisDevice, WHY, type Linked } from '../sync';
import { route } from './route';
import { ask, Field, Sheet, toast } from './bits';
import { lastMet } from '../meet';

/** a pairing code that came in with the address, from a scanned picture */
export const asked = signal<string | null>(null);
export function readJoin() {
  if (!/^#\/?join(=|%3D)/i.test(location.hash)) return;
  asked.value = location.hash;
  route.value = 'today';
  // out of the address bar and the history, where it would lie about
  try { history.replaceState(null, '', location.pathname); } catch { /* a sandboxed frame may refuse */ }
}
export const ago = (ms: number) => { const m = Math.floor((Date.now() - ms) / 60_000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : `on ${fmtDay(new Date(ms).toLocaleDateString('sv'), day.value)}`; };
export const syncSub = () => { const l = linked.value, n = l ? Object.keys(l.others).length : 0; return !l ? (lastMet.value ? `Matched with ${lastMet.value.name} ${ago(lastMet.value.at)}` : 'If you use glpathlete on two. One scan matches them') : l.err ? WHY[l.err] : !l.at ? 'Starting' : !n ? 'On. Waiting for a second device' : `${n + 1} devices, up to date ${ago(l.at)}`; };
interface Reader { detect(b: ImageBitmap): Promise<{ rawValue: string }[]> }
const Scanner = (globalThis as { BarcodeDetector?: new (o: object) => Reader }).BarcodeDetector;

export function SyncSheet({ onClose, code }: { onClose: () => void; code?: string }) {
  const l = linked.value;
  return l && !code ? <On l={l} onClose={onClose} /> : <Off onClose={onClose} code={code} />;
}
export function Picture({ text, label = 'Pairing code as a picture to scan' }: { text: string; label?: string }) {
  const [d, setD] = useState<{ n: number; path: string } | null>(null);
  useEffect(() => { void import('qrcode-generator').then(({ default: qr }) => {
    const q = qr(0, 'M'); q.addData(text); q.make();
    const n = q.getModuleCount(); let path = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) path += `M${x + 4} ${y + 4}h1v1h-1z`;
    setD({ n: n + 8, path });
  }); }, [text]);
  return d && <svg class="qr" viewBox={`0 0 ${d.n} ${d.n}`} role="img" aria-label={label} shape-rendering="crispEdges"><rect width={d.n} height={d.n} fill="#fff" /><path d={d.path} fill="#000" /></svg>;
}
function On({ l, onClose }: { l: Linked; onClose: () => void }) {
  const others = Object.values(l.others).sort((a, b) => b.at - a.at), [add, setAdd] = useState(!others.length), code = sayPair(l);
  const stop = () => { onClose(); ask({ title: 'Stop on this device?', body: 'Your log stays here, and the other devices go on. What you log here from now on does not reach them.', yes: 'Stop here', run: () => { leave(); toast('Sync is off on this device'); } }); };
  const end = () => { onClose(); ask({ title: 'End it on every device?', body: 'The files on the server are deleted and this pairing code stops working. Each device keeps the log it has. Do this if you lost a device or the code got out, then turn it on again for a new code.', yes: 'End it', danger: true, run: async () => { try { await endAll(); toast('Sync has ended. The server is cleared'); } catch (e) { toast(WHY[(e as Error).message] ?? WHY.server); } } }); };
  return (
    <Sheet title="Sync my devices" live onClose={onClose} foot={<button type="button" class="btn" disabled={syncing.value} onClick={() => void syncNow(true)}>{syncing.value ? 'Matching up' : 'Match up now'}</button>}>
      <p role="status" class={l.err ? 'check care' : 'hint'}>{syncSub()}</p>
      <ul class="rows"><li class="line"><span class="grow"><b>{thisDevice()}</b><small>This device</small></span></li>{others.map((x, i) => <li class="line" key={i}><span class="grow"><b>{x.name}</b><small>Last change {ago(x.at)}</small></span></li>)}</ul>
      {add ? <><h3>Add a device</h3><p>Scan this with the phone’s camera. On a computer, open this same address, then You, Sync my devices, Sync through my own server, and paste the code.</p>
        <Picture text={joinLink(location.href, l)} />
        <p class="paircode">{code}</p>
        <button type="button" class="btn ghost wide" onClick={() => navigator.clipboard?.writeText(code).then(() => toast('Code copied'), () => toast('Copying did not work. Select the code instead'))}>Copy the code</button>
        <p class="hint">Whoever has this code can read your log, so treat it like a password. Any device that is already joined can show it again. If all of them are lost, the files on the server cannot be opened by anyone: keep a backup too.</p></> : <button type="button" class="btn ghost wide" onClick={() => setAdd(true)}>Add a device</button>}
      <p class="hint">A workout in progress stays on the device it was started on until you finish it.</p>
      <div class="stack row wrap"><button type="button" class="link" onClick={stop}>Stop on this device</button><button type="button" class="link bad" onClick={end}>End it everywhere</button></div>
    </Sheet>
  );
}
function Off({ onClose, code: given = '' }: { onClose: () => void; code?: string }) {
  const [code, setCode] = useState(() => { const p = given && readPair(given); return p ? sayPair(p) : ''; }), [err, setErr] = useState(given && !readPair(given) ? 'That pairing code is not complete. Scan it again.' : ''), [busy, setBusy] = useState(false);
  const pair = readPair(code), d = data.value, own = !settings.value.sample && (d.doses.length + d.workouts.length + d.protocols.length + d.body.length) > 0;
  const go = async () => {
    setErr(''); setBusy(true);
    try {
      if (pair) await join(pair); else await begin(code.trim());
      const e = linked.value?.err;
      if (pair) { onClose(); toast(e ? WHY[e] : 'Joined. This device has the whole log now'); }
    } catch (e) { const m = (e as Error).message; setErr(m === 'code' && !pair && code.includes('.') ? 'The server did not accept that. If it is a pairing code, part of it is missing: it ends in a dot and 26 letters and digits.' : WHY[m] ?? WHY.server); }
    setBusy(false);
  };
  const scan = async (f?: File) => { if (!f) return; try { const hit = (await new Scanner!({ formats: ['qr_code'] }).detect(await createImageBitmap(f))).map((x) => readPair(x.rawValue)).find(Boolean); if (hit) { setCode(sayPair(hit)); setErr(''); } else setErr('No pairing code in that picture. Hold the phone closer, and level.'); } catch { setErr('This browser could not read the picture. Type or paste the code instead.'); } };
  if (linked.value && given) return <Sheet title="Sync my devices" onClose={onClose}><p>This device already syncs. To join a different log, stop here first, under You.</p></Sheet>;
  return (
    <Sheet title={pair && given ? 'Sync my devices' : 'Sync through my own server'} onClose={onClose} foot={<button type="button" class="btn" disabled={busy || !code.trim() || (!pair && !!settings.value.sample)} onClick={go}>{busy ? 'Matching up' : pair ? 'Join' : 'Turn it on'}</button>}>
      <p>One log on your phone and your computer. Tick a dose on one, log a workout on the other, and each has both. It works offline and catches up later.</p>
      <p>This is for a copy of the app you host at home. Without one, the log stays on each device by itself, and scanning a code or a backup file matches them up.</p>
      <p class="note">Your log is sealed on this device before it goes to your server, so nobody else in the house, and nobody who copies its disk, can read it.</p>
      <Field label="Code" hint="Second device: the pairing code from the first. First device: the sync code of your server, which you choose as SYNC_CODE there. The README says how.">{(id, h) => <input id={id} aria-describedby={h} type="text" autocomplete="off" autocapitalize="none" spellcheck={false} value={code} onInput={(e) => { setCode(e.currentTarget.value); setErr(''); }} />}</Field>
      {Scanner && matchMedia('(pointer: coarse)').matches && <label class="btn ghost wide file">Scan the code<input type="file" accept="image/*" capture="environment" onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; void scan(f); }} /></label>}
      {pair && own && <p class="check care">This device already has a log. The two become one, on every device. A peptide you made by hand on both stays there twice, so look over the list afterwards. Make a backup first if you want a way back.</p>}
      {pair && settings.value.sample && <p class="note">The sample data makes way for your log.</p>}
      {!pair && settings.value.sample && <p class="note">This is sample data. Start your own log first, or paste the pairing code of a device that has one.</p>}
      {err && <p class="check stop" role="alert">{err}</p>}
    </Sheet>
  );
}
