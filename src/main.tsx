import { render } from 'preact';
import { useEffect } from 'preact/hooks';
import './style.css';
import { boot, eraseAll, ready, setSettings, settings, storage } from './store';
import { ask, AskSheet, Icon, Toasts } from './ui/bits';
import { Peptides, ProtocolPage } from './ui/protocol';
import { Progress } from './ui/progress';
import { Report } from './ui/report';
import { arg, go, page } from './ui/route';
import { Today } from './ui/today';
import { LiftPage, LogPage, Train } from './ui/train';
import { Welcome } from './ui/welcome';
import { bootDraft, draft, setDraft, WorkoutPage } from './ui/workout';
import { Method, You } from './ui/you';
import { applyUpdate, waiting, watchForUpdates } from './update';

const TABS = [['today', 'Today', 'today'], ['train', 'Train', 'train'], ['peptides', 'Peptides', 'vial'], ['progress', 'Progress', 'progress'], ['you', 'You', 'you']] as const;
const HOME: Record<string, string> = { workout: 'train', log: 'train', lift: 'progress', protocol: 'peptides', report: 'progress', method: 'you' };

function App() {
  const s = settings.value, pg = page.value;
  useEffect(() => { if (s.theme === 'auto') delete document.documentElement.dataset.mode; else document.documentElement.dataset.mode = s.theme; }, [s.theme]);
  if (!ready.value) return <div class="loading" />;
  if (!s.onboarded) return <><Welcome /><Toasts /></>;
  const tab = HOME[pg] ?? pg;
  const view = pg === 'train' ? <Train /> : pg === 'workout' ? <WorkoutPage /> : pg === 'log' ? <LogPage key={arg.value} /> : pg === 'lift' ? <LiftPage key={arg.value} /> : pg === 'peptides' ? <Peptides /> : pg === 'protocol' ? <ProtocolPage key={arg.value} /> : pg === 'progress' ? <Progress /> : pg === 'report' ? <Report /> : pg === 'you' ? <You /> : pg === 'method' ? <Method /> : <Today />;
  return (
    <div class="shell">
      <nav aria-label="Main"><p class="brand">glpathlete</p>{TABS.map(([id, l, i]) => <button type="button" key={id} aria-current={tab === id || (id === 'today' && !TABS.some((x) => x[0] === tab)) ? 'page' : undefined} onClick={() => go(id)}><Icon n={i} size={24} /><span>{l}</span></button>)}</nav>
      <div class="page">
        {s.sample && <div class="strip"><span>Sample data for an invented lifter.</span><button type="button" onClick={() => ask({ title: 'Start your own log?', body: 'The sample data goes. Nothing of yours is in it.', yes: 'Start fresh', run: async () => { setDraft(null); const { weightUnit, lengthUnit, tested, theme } = settings.value; await eraseAll({ weightUnit, lengthUnit, tested, theme, onboarded: true }); go('today'); } })}>Start my own</button></div>}
        {storage.value !== 'ok' && <div class="strip bad" role="alert"><span>{storage.value === 'full' ? 'The last change was not saved. This device may be out of space. Free some, then try again.' : 'This browser is not letting the app store anything. Entries vanish when you close it. A private window often does this.'}</span>{storage.value === 'full' && <button type="button" onClick={() => { storage.value = 'ok'; void setSettings({}); }}>Try again</button>}</div>}
        {waiting.value && !draft.value && <div class="strip"><span>A new version is ready.</span><button type="button" onClick={applyUpdate}>Update</button></div>}
        {view}
      </div>
      <AskSheet /><Toasts />
    </div>
  );
}
void boot().then(bootDraft);
render(<App />, document.getElementById('app')!);
watchForUpdates();
