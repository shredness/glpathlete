import { useState } from 'preact/hooks';
import { loadSample, setSettings } from '../store';
import { Seg, Switch } from './bits';
import { RestoreSheet } from './files';
import { go } from './route';

export function Welcome() {
  const [unit, setUnit] = useState<'lb' | 'kg'>(/^(en-US|en-CA)/.test(navigator.language) ? 'lb' : 'kg');
  const [tested, setTested] = useState(false);
  const [restore, setRestore] = useState(false);
  return (
    <main class="welcome">
      <div class="wtop"><p class="brand">glpathlete</p>
        <svg viewBox="0 0 360 170" class="wpic" role="img" aria-label="Two lines from one point. Strength stays level while weight falls."><path class="wfill" d="M0 40C60 42 90 34 150 38S280 30 360 28V146C300 138 250 128 190 104S70 58 0 40Z" /><path class="wls" d="M0 40C60 42 90 34 150 38S280 30 360 28" /><path class="wlw" d="M0 40C70 58 130 80 190 104S300 138 360 146" /><text x="246" y="22" class="ws">Strength</text><text x="222" y="146" class="ww">Weight</text></svg>
        <h1>Lose the weight. Keep the lift.</h1></div>
      <div class="wbody">
        <p>Log your sets, your peptides and your weight in one place, and see whether your strength is staying as your weight changes.</p>
        <Seg label="Weights in" value={unit} onChange={setUnit} options={[{ v: 'lb', l: 'Pounds' }, { v: 'kg', l: 'Kilos' }]} />
        <Switch label="I compete in a drug-tested sport" hint="Shows which compounds are prohibited." on={tested} onChange={setTested} />
        <button type="button" class="btn wide" onClick={async () => { await setSettings({ weightUnit: unit, lengthUnit: unit === 'lb' ? 'in' : 'cm', tested, onboarded: true }); go('today'); }}>Start my log</button>
        <button type="button" class="btn ghost wide" onClick={async () => { await loadSample(); await setSettings({ weightUnit: unit, lengthUnit: unit === 'lb' ? 'in' : 'cm', tested }); go('today'); }}>Look around with sample data</button>
        <button type="button" class="link" onClick={() => setRestore(true)}>I have a backup file</button>
        <p class="hint">No account. Everything stays on this device. glpathlete records what you do: it does not recommend doses, and it is not medical advice. For adults.</p>
      </div>
      {restore && <RestoreSheet onClose={() => setRestore(false)} onDone={() => go('today')} />}
    </main>
  );
}
