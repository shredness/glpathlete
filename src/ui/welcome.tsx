import { useState } from 'preact/hooks';
import type { Logging } from '../core/types';
import { loadSample, setSettings } from '../store';
import { Icon, refocus, Seg, Sheet } from './bits';
import { ImportSheet, RestoreSheet } from './files';
import { SyncSheet } from './sync';
import { go } from './route';

/** Said the same here and under You, where it can be changed. */
export const LOGGING: { v: Logging; l: string; sub: string }[] = [
  { v: 'app', l: 'In another app', sub: 'Keep using it. You import from Hevy, Strong, Phoenix or a spreadsheet, and see it against your doses and weight here.' },
  { v: 'live', l: 'Here, while I train', sub: 'Set by set, with last time’s numbers and a rest timer.' },
  { v: 'after', l: 'Here, afterwards', sub: 'Write it down in one go, on a phone or a computer. No timer.' },
];

export function Welcome() {
  const [unit, setUnit] = useState<'lb' | 'kg'>(/^(en-US|en-CA)/.test(navigator.language) ? 'lb' : 'kg');
  const [imp, setImp] = useState<'move' | 'app' | null>(null), [ask, setAsk] = useState(false);
  const [restore, setRestore] = useState(false);
  const [sync, setSync] = useState(false);
  const begin = (logging?: Logging) => setSettings({ weightUnit: unit, lengthUnit: unit === 'lb' ? 'in' : 'cm', onboarded: true, ...(logging ? { logging } : {}) });
  return (
    <main class="welcome">
      <div class="wtop"><div class="wbrand"><img src="./emblem.webp" width="104" height="91" alt="" /><p><b class="brand">glpathlete</b><span>Strength through loss</span></p></div>
        <svg viewBox="0 0 360 170" class="wpic" role="img" aria-label="Two lines from one point. Strength stays level while weight falls."><path class="wfill" d="M0 40C60 42 90 34 150 38S280 30 360 28V146C300 138 250 128 190 104S70 58 0 40Z" /><path class="wls" d="M0 40C60 42 90 34 150 38S280 30 360 28" /><path class="wlw" d="M0 40C70 58 130 80 190 104S300 138 360 146" /><text x="246" y="22" class="ws">Strength</text><text x="222" y="146" class="ww">Weight</text></svg>
        <h1>Weight changing? See if your strength is staying.</h1></div>
      <div class="wbody">
        <p>For people who lift while taking a GLP‑1 or other peptides. Log your doses, sets and weight, and see whether your strength is staying as your weight changes, and at which dose it moved.</p>
        <p><b>Free. No account. It stays on your devices.</b></p>
        <Seg label="Weights in" value={unit} onChange={setUnit} options={[{ v: 'lb', l: 'Pounds' }, { v: 'kg', l: 'Kilos' }]} />
        <button type="button" class="btn wide" onClick={() => setAsk(true)}>Start my log</button>
        <button type="button" class="btn ghost wide" onClick={async () => { await loadSample(); await setSettings({ weightUnit: unit, lengthUnit: unit === 'lb' ? 'in' : 'cm' }); go('today'); refocus(document.body); }}>Look around with sample data</button>
        <div class="wlinks"><button type="button" class="link" onClick={() => setImp('move')}>Import from another app</button><button type="button" class="link" onClick={() => setRestore(true)}>I have a backup file</button><button type="button" class="link" onClick={() => setSync(true)}>Join my other device</button></div>
        <p class="hint">glpathlete records what you do: it does not recommend doses, and it is not medical advice. For adults.</p>
      </div>
      {ask && <Sheet title="Where do you log workouts?" onClose={() => setAsk(false)}>
        <ul class="rows pick">{LOGGING.map(({ v, l, sub }) => <li key={v}><button type="button" class="line" onClick={async () => { setAsk(false); if (v === 'app') { setImp('app'); return; } await begin(v); go('today'); refocus(document.body); }}><span class="grow"><b>{l}</b><small>{sub}</small></span><Icon n="next" size={18} /></button></li>)}</ul>
        <p class="hint">This only decides what comes first. Everything stays available, and you can change it under You.</p>
      </Sheet>}
      {imp && <ImportSheet onClose={async () => { setImp(null); /* no file at hand is no reason to stop here */ if (imp === 'app') { await begin('app'); go('today'); } }} onDone={async () => { await begin(imp === 'app' ? 'app' : undefined); go('progress'); }} />}
      {sync && <SyncSheet onClose={() => setSync(false)} />}
      {restore && <RestoreSheet onClose={() => setRestore(false)} onDone={() => go('today')} />}
    </main>
  );
}
