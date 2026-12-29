import { render, type ComponentChildren } from 'preact';
import { useEffect, useErrorBoundary, useRef, useState } from 'preact/hooks';
import './style.css';
import type { Data } from './core/types';
import { boot, data, day, eraseAll, ready, rescue, setSettings, settings, storage, trouble } from './store';
import { barHeight, ask, AskSheet, clearToasts, download, focusHead, Icon, KEPT, LOST, toast, Toasts } from './ui/bits';
import { Peptides, ProtocolPage } from './ui/protocol';
import { Progress } from './ui/progress';
import { Report } from './ui/report';
import { arg, go, page, route } from './ui/route';
import { Today } from './ui/today';
import { LiftPage, LogPage, Train } from './ui/train';
import { Welcome } from './ui/welcome';
import { bootDraft, draft, retrySave, WorkoutPage } from './ui/workout';
import { Method, You } from './ui/you';
import { wantCheck } from './ui/checkin';
import { ImportSheet } from './ui/files';
import { readWanted, shared, wanted } from './ui/install';
import { catchUp } from './garmin';
import { linked, news, syncNow, watchSync, WHY } from './sync';
import { asked, readJoin, SyncSheet } from './ui/sync';
import { MeetHost, readMeetLink } from './ui/meet';
import { applyUpdate, waiting, watchForUpdates } from './update';

const TABS = [['today', 'Today', 'today'], ['train', 'Train', 'train'], ['peptides', 'Peptides', 'vial'], ['progress', 'Progress', 'progress'], ['you', 'You', 'you']] as const;
const HOME: Record<string, string> = { workout: 'train', log: 'train', lift: 'progress', protocol: 'peptides', report: 'progress', method: 'you' };

const NOSTORE = 'This browser is not letting the app store anything. Entries vanish when you close it. A private window often does this.';
const rescueFile = (d: Data) => download(`glpathlete-rescue-${day.value}.json`, JSON.stringify({ app: 'glpathlete', format: 1, exportedAt: new Date().toISOString(), data: d }), 'application/json');
/** If a screen cannot be drawn, the data is still there: say so and hand it over. */
function Guard({ children }: { children: ComponentChildren }) {
  const [err, reset] = useErrorBoundary((e) => console.error(e));
  if (!err) return <>{children}</>;
  return <main><div class="pagetitle"><h1>This screen could not open</h1></div><p>Your log is still on this device. Save a copy of it, then try another screen.</p><div class="stack"><button type="button" class="btn" onClick={() => rescueFile(data.value)}>Save a copy</button><button type="button" class="btn ghost" onClick={() => reset()}>Try again</button></div></main>;
}

/** The log is there and cannot be read yet. It goes on trying by itself, and hands over a copy of what it can read. */
function Unopened() {
  const x = trouble.value, [said, say] = useState(''), [busy, setBusy] = useState(false);
  const copy = async () => {
    setBusy(true); say('Reading what is stored');
    try {
      const r = await rescue();
      rescueFile(r.data);
      say(r.lost ? `Saved, without ${r.lost} ${r.lost === 1 ? 'entry' : 'entries'} that could not be read. Keep the file.` : 'Saved, with everything that is stored here. Keep the file.');
    } catch (e) { say(`No copy could be made. ${(e as Error).message}`); }
    setBusy(false);
  };
  return <main><div class="pagetitle"><h1>{x?.waiting ? 'Still opening your log' : 'Your log did not open'}</h1></div>
    <p>It is still on this device, and nothing has been changed. {x?.waiting ? 'The browser is slow to hand it over, which can happen right after an update. It opens here by itself.' : 'The app keeps trying, and opens it here as soon as it can.'}</p>
    {!x?.waiting && <p>Close every other tab and window of this app, then close the browser fully and open it again. Do not clear its storage or uninstall the app: that would delete the log.</p>}
    <div class="stack"><button type="button" class="btn" onClick={() => location.reload()}>Try again</button><button type="button" class="btn ghost" disabled={busy} onClick={copy}>Save a copy</button></div>
    {waiting.value && <p>A new version is ready, and it may open the log. <button type="button" class="link" onClick={applyUpdate}>Update</button></p>}
    <p role="status">{said}</p>
    {x?.why && <p class="hint">What the browser said: {x.why}</p>}
  </main>;
}

function App() {
  const s = settings.value, pg = page.value;
  useEffect(() => { if (s.theme === 'auto') delete document.documentElement.dataset.mode; else document.documentElement.dataset.mode = s.theme; }, [s.theme]);
  const first = useRef(true), at = route.value;
  // one page that never reloads has to say where it is by itself
  useEffect(() => {
    if (!ready.value || !s.onboarded) return;
    const head = document.querySelector('main h1')?.textContent;
    document.title = `${pg === 'today' ? 'Today' : pg === 'protocol' ? 'Peptide' : head ?? ''} | glpathlete`;
    if (first.current) { first.current = false; return; }
    clearToasts();
    if (!document.querySelector('dialog[open]')) focusHead();
  }, [at, ready.value, s.onboarded]);
  useEffect(() => { if (!s.onboarded || !wanted.value) return; if (wanted.value === 'dose') return go('today'); if (wanted.value === 'check') wantCheck.value = true; go(wanted.value === 'train' ? 'train' : 'today'); wanted.value = null; }, [wanted.value, ready.value, s.onboarded]);
  useEffect(() => { if (news.value) { toast(news.value); news.value = null; } }, [news.value]);
  if (!ready.value) return <div class="loading" />;
  if (storage.value === 'unread') return <Unopened />;
  const incoming = shared.value && <ImportSheet file={shared.value} onClose={() => { shared.value = null; }} onDone={s.onboarded ? undefined : () => void setSettings({ onboarded: true })} />;
  const joining = asked.value && <SyncSheet code={asked.value} onClose={() => { asked.value = null; }} />;
  if (!s.onboarded) return <>{storage.value === 'memory' && <div class="strip bad" role="alert"><span>{NOSTORE}</span></div>}<Welcome />{incoming}{joining}<Toasts /></>;
  const tab = HOME[pg] ?? pg;
  const view = pg === 'train' ? <Train /> : pg === 'workout' ? <WorkoutPage /> : pg === 'log' ? <LogPage key={arg.value} /> : pg === 'lift' ? <LiftPage key={arg.value} /> : pg === 'peptides' ? <Peptides /> : pg === 'protocol' ? <ProtocolPage key={arg.value} /> : pg === 'progress' ? <Progress /> : pg === 'report' ? <Report /> : pg === 'you' ? <You /> : pg === 'method' ? <Method /> : <Today />;
  return (
    <div class="shell">
      <nav aria-label="Main"><p class="brand"><img src="./icon-192.png" width="38" height="38" alt="" />glpathlete</p>{TABS.map(([id, l, i]) => <button type="button" key={id} aria-current={tab === id || (id === 'today' && !TABS.some((x) => x[0] === tab)) ? 'page' : undefined} onClick={() => go(id)}><Icon n={i} size={24} /><span>{l}</span></button>)}</nav>
      <div class="page">
        {s.sample && <div class="strip" role="region" aria-label="Sample data"><span>Sample data for an invented lifter.</span><button type="button" onClick={() => ask({ title: 'Start your own log?', body: 'The sample data goes, and so does anything you logged while looking around.', yes: 'Start fresh', run: async () => { const { weightUnit, lengthUnit, tested, theme } = settings.value; if (await eraseAll({ weightUnit, lengthUnit, tested, theme, onboarded: true })) go('today'); else toast(KEPT); } })}>Start my own</button></div>}
        {storage.value !== 'ok' && <div class="strip bad" role="alert"><span>{storage.value === 'full' ? 'The last change was not saved. This device may be out of space. Free some, then try again.' : storage.value === 'lost' ? `The last change was not saved. ${LOST}` : NOSTORE}</span>{(storage.value === 'full' || storage.value === 'lost') && <button type="button" onClick={() => void retrySave()}>Try again</button>}{storage.value === 'lost' && <button type="button" onClick={() => location.reload()}>Reload</button>}</div>}
        {linked.value?.err && !['offline', 'busy'].includes(linked.value.err) && <div class="strip" role="status"><span>{WHY[linked.value.err]}</span><button type="button" onClick={() => go('you')}>Look</button></div>}
        {waiting.value && !draft.value && <div class="strip"><span>A new version is ready.</span><button type="button" onClick={applyUpdate}>Update</button></div>}
        <Guard key={pg}>{view}</Guard>
      </div>
      {draft.value && pg !== 'workout' && <div ref={barHeight} class="restbar openbar"><button type="button" onClick={() => go('workout')}><span>{draft.value.name}<small>{(() => { const x = draft.value!.entries.flatMap((e) => e.sets); return `${x.filter((s) => s.done).length} of ${x.length} sets done`; })()}</small></span><b>Continue</b></button></div>}
      {incoming}{joining}<AskSheet /><Toasts />
    </div>
  );
}
for (const f of [readJoin, readMeetLink]) { f(); addEventListener('hashchange', f); }
void boot().then(bootDraft).then(readWanted).then(() => { watchSync(); void syncNow(); return catchUp(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && ready.value) void catchUp(); });
const root = document.getElementById('app')!;
root.replaceChildren();
render(<App />, root);
render(<MeetHost />, root.parentElement!.appendChild(document.createElement('div')));
watchForUpdates();
