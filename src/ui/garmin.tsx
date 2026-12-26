import { useState } from 'preact/hooks';
import { DB_NAME, GARMIN_KINDS, type GarminKind } from '../core/garmin';
import { fmtDay } from '../core/dates';
import type { BodyDay } from '../core/types';
import { num } from '../core/units';
import { catchUp, firstFrom, link, news, offers, read, setLink, WHY, type Link as Linked } from '../garmin';
import { data, day, save, settings } from '../store';
import { ask, Field, Seg, Sheet, toast } from './bits';

const ago = (ms: number) => { const h = Math.floor((Date.now() - ms) / 3_600_000); return h < 1 ? 'in the last hour' : h < 24 ? `${h} ${h === 1 ? 'hour' : 'hours'} ago` : `on ${fmtDay(new Date(ms).toLocaleDateString('sv'), day.value)}`; };
export const garminSub = () => { const l = link.value; return !l ? 'From your own InfluxDB, or Garmin’s Personal API' : l.err ? WHY[l.err] : l.at ? `Last read ${ago(l.at)}` : 'Connected'; };
const via = { influx: 'your InfluxDB', api: 'Garmin’s Personal API' };

export function GarminSheet({ onClose }: { onClose: () => void }) {
  return settings.value.sample ? <Sheet title="Garmin" onClose={onClose}><p>Start your own log first. Your Garmin days would otherwise be mixed in with an invented person’s.</p></Sheet> : link.value ? <Connected l={link.value} onClose={onClose} /> : <Connect onClose={onClose} />;
}

function Connected({ l, onClose }: { l: Linked; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const now = async () => { setBusy(true); const n = await catchUp(true); setBusy(false); if (n !== null) toast(n ? `${n} ${n === 1 ? 'day' : 'days'} filled in from Garmin` : 'Nothing new from Garmin'); };
  const stop = () => { onClose(); ask({ title: 'Disconnect Garmin?', body: 'Nothing new is read from it. The days already filled in stay in your log.', yes: 'Disconnect', run: () => { setLink(null); toast('Garmin disconnected', () => setLink(l)); } }); };
  return (
    <Sheet title="Garmin" live onClose={onClose} foot={<button type="button" class="btn" disabled={busy} onClick={now}>{busy ? 'Reading' : 'Read it now'}</button>}>
      <p>Weight, resting pulse, sleep and HRV come in from {via[l.via]} when you open the app, every three hours at most. They fill empty places only, so what you typed stays.</p>
      <p role="status" class={l.err ? 'check care' : 'hint'}>{garminSub()}</p>
      <button type="button" class="btn ghost wide" onClick={stop}>Disconnect</button>
    </Sheet>
  );
}

function Connect({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState(''), [can, setCan] = useState<{ influx: boolean; api: boolean } | null>(null);
  const [from, setFrom] = useState<'influx' | 'api'>('influx'), [db, setDb] = useState('GarminStats'), [key, setKey] = useState('');
  const [days, setDays] = useState<BodyDay[] | null>(null), [skip, setSkip] = useState<GarminKind[]>([]), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const tried = async (run: () => Promise<void>) => { setErr(''); setBusy(true); try { await run(); } catch (e) { setErr(WHY[(e as Error).message] ?? WHY.garmin); } setBusy(false); };
  const l: Linked = { code: code.trim(), via: from, ...(from === 'influx' ? { db: db.trim() } : { key: key.trim() }) };
  const check = () => tried(async () => { const x = await offers(l.code); setCan(x); setFrom(x.influx ? 'influx' : 'api'); });
  const look = () => tried(async () => { const got = await read(l, firstFrom()); if (!got.length) setErr('The link works, and there is nothing in it for the time since you began.'); else setDays(got); });
  const wanted = (days ?? []).flatMap((d) => { const x = { ...d }; for (const k of skip) delete x[k]; return Object.keys(x).length > 2 ? [x] : []; }), fresh = days ? news(wanted, false) : [];
  const add = async () => {
    setBusy(true);
    const old = new Map(data.value.body.map((x) => [x.id, x]));
    if (fresh.length && !(await save(fresh.map((r) => ({ c: 'body' as const, r }))))) return setBusy(false);
    setLink({ ...l, at: Date.now(), ...(skip.length ? { skip } : {}) }); onClose();
    // undone, it is disconnected too, or the next read would bring the same days back
    toast(fresh.length ? `Garmin connected, ${fresh.length} ${fresh.length === 1 ? 'day' : 'days'} filled in` : 'Garmin connected', () => { setLink(null); return save(fresh.map((r) => ({ c: 'body' as const, r: old.get(r.id) ?? { ...r, deleted: true } }))); });
  };
  const ready = from === 'influx' ? DB_NAME.test(l.db!) : l.key!.length > 10;
  return (
    <Sheet title="Garmin" onClose={onClose} foot={days ? <button type="button" class="btn" disabled={busy || !wanted.length} onClick={add}>{busy ? 'Saving' : fresh.length ? `Add ${num(fresh.length, 0)} ${fresh.length === 1 ? 'day' : 'days'} and connect` : 'Connect'}</button> : can ? <button type="button" class="btn" disabled={busy || !ready} onClick={look}>{busy ? 'Reading' : 'See what is there'}</button> : <button type="button" class="btn" disabled={busy || !code.trim()} onClick={check}>{busy ? 'Checking' : 'Check the code'}</button>}>
      {!can && <><p>If you run your own copy of this app, it can read your weight, resting pulse, sleep and HRV from Garmin, so you do not type them.</p>
        <p class="note">They come from the InfluxDB that garmin-grafana fills, or from Garmin’s Personal API with a key of your own. Both go only through the copy you host. A copy hosted by someone else cannot be used for this: Garmin’s terms do not let you hand your key to anybody.</p>
        <Field label="Link code" hint="You choose it as GARMIN_CODE where the app is hosted. The README says how.">{(id, h) => <input id={id} aria-describedby={h} type="text" autocomplete="off" autocapitalize="none" spellcheck={false} value={code} onInput={(e) => { setCode(e.currentTarget.value); setErr(''); }} />}</Field></>}
      {can && !days && <>{can.influx && <Seg label="Read from" value={from} onChange={(v) => { setFrom(v); setErr(''); }} options={[{ v: 'influx', l: 'My InfluxDB' }, { v: 'api', l: 'Garmin’s API' }]} />}
        {from === 'influx' ? <Field label="Database" hint="garmin-grafana calls it GarminStats unless you changed it.">{(id, h) => <input id={id} aria-describedby={h} type="text" autocomplete="off" autocapitalize="none" spellcheck={false} value={db} onInput={(e) => setDb(e.currentTarget.value)} />}</Field>
          : <><p>In Garmin Connect on the web, open Settings and make a Personal API key. Garmin shows it once.</p><Field label="Personal API key" hint="Kept on this phone and never in a backup. It passes through the copy you host on its way to Garmin.">{(id, h) => <input id={id} aria-describedby={h} type="password" autocomplete="off" value={key} onInput={(e) => setKey(e.currentTarget.value)} />}</Field></>}
        {!can.influx && <p class="hint">No InfluxDB is set up on this copy, so this reads from Garmin itself.</p>}</>}
      {days && <><fieldset class="ticks"><legend>Found since {fmtDay(firstFrom(), '1999')}</legend>{GARMIN_KINDS.filter(({ k }) => days.some((d) => d[k])).map(({ k, name }) => { const n = days.filter((d) => d[k]).length; return <label class="tick" key={k}><input type="checkbox" checked={!skip.includes(k)} onChange={(e) => setSkip(e.currentTarget.checked ? skip.filter((x) => x !== k) : [...skip, k])} /><span>{name}, {num(n, 0)} {n === 1 ? 'day' : 'days'}</span></label>; })}</fieldset>
        <p class="hint">What you typed yourself is kept. After this, new days come in when you open the app.</p></>}
      {err && <p class="check stop" role="alert">{err}</p>}
    </Sheet>
  );
}
