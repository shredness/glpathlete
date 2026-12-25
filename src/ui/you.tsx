import { useState } from 'preact/hooks';
import { startOk } from '../core/backup';
import { fmtDay, relDay } from '../core/dates';
import { startDay } from '../core/insight';
import { BARRELS } from '../core/mix';
import { BASE_AFTER, BASE_BEFORE, HOLD, MAX_REPS, RECENT_DAYS } from '../core/strength';
import { CHECKED, USADA } from '../core/compounds';
import type { BarrelId } from '../core/types';
import { data, day, eraseAll, loadSample, setSettings, settings, storage } from '../store';
import { ask, Field, Icon, Link, Num, Seg, Switch, toast } from './bits';
import { BackupSheet, CalendarSheet, exportCsv, ImportSheet, MoveSheet, RestoreSheet } from './files';
import { KeepNote } from './keep';
import { go } from './route';
import { setDraft } from './workout';
import pkg from '../../package.json';

export function You() {
  const s = settings.value, d = data.value;
  const [open, setOpen] = useState<'backup' | 'restore' | 'calendar' | 'import' | 'move' | null>(null);
  const start = startDay(d);
  const close = () => setOpen(null);
  const Row = ({ t, sub, onClick }: { t: string; sub?: string; onClick: () => void }) => <li><button type="button" class="line" onClick={onClick}><span class="grow"><b>{t}</b>{sub && <small>{sub}</small>}</span><Icon n="next" size={18} /></button></li>;
  return (
    <main>
      <div class="pagetitle"><h1>You</h1></div>
      <div class="cols">
        <section class="block"><h2>Your data</h2><p class="hint">Everything stays on this device. There is no account, so a backup is yours to make.</p><KeepNote />
          <ul class="rows">{!s.sample && <Row t="Back up" sub={s.lastBackup ? `Last one ${relDay(s.lastBackup, day.value)}` : 'No backup yet'} onClick={() => setOpen('backup')} />}{!s.sample && <Row t="Move to a new phone" sub="Two steps, with one file" onClick={() => setOpen('move')} />}<Row t="Restore or merge a backup" onClick={() => setOpen('restore')} /><Row t="Import workouts, weights or doses" sub="From Hevy, Strong, a dose tracker or a spreadsheet" onClick={() => setOpen('import')} /><Row t="Reminders in your calendar" sub="They fire even with the app closed" onClick={() => setOpen('calendar')} /></ul>
          <h3 class="sub">Spreadsheets</h3><div class="stack row wrap"><button type="button" class="btn ghost small" onClick={() => exportCsv('workouts')}>Workouts</button><button type="button" class="btn ghost small" onClick={() => exportCsv('doses')}>Doses</button><button type="button" class="btn ghost small" onClick={() => exportCsv('body')}>Check-ins</button></div>
        </section>
        <section class="block"><h2>Preferences</h2>
          <Seg show label="Weights in" value={s.weightUnit} onChange={(v) => setSettings({ weightUnit: v, lengthUnit: v === 'lb' ? 'in' : 'cm' })} options={[{ v: 'lb', l: 'Pounds' }, { v: 'kg', l: 'Kilos' }]} />
          <Field label="Your start day" hint={s.startDay ? 'Strength and weight are measured from here.' : start ? `Using ${fmtDay(start, '1999')}, your first dose or first entry.` : 'Strength and weight are measured from here.'}>{(id, h) => <input id={id} aria-describedby={h} type="date" min="1990-01-01" max={day.value} value={s.startDay ?? start ?? ''} onChange={(e) => { const v = e.currentTarget.value || null; if (startOk(v) && !(v && v > day.value)) void setSettings({ startDay: v }); }} />}</Field>
          {s.startDay && <button type="button" class="link" onClick={() => setSettings({ startDay: null })}>Use my first dose instead</button>}
          <Field label="Protein target" hint={<>Yours to set. A 2026 review for people on these drugs suggests 1.2 to 1.6 g per kg of bodyweight a day, unless you have kidney disease. <Link href="https://doi.org/10.1016/j.clnesp.2026.103305">Source</Link></>}>{(id, h) => <Num id={id} describedBy={h} int keep value={s.proteinGoal} onChange={(v) => { if (v === null || (v >= 20 && v <= 400)) void setSettings({ proteinGoal: v }); }} unit="g" />}</Field>
          <Field label="Syringe">{(id) => <select id={id} value={s.barrel} onChange={(e) => setSettings({ barrel: e.currentTarget.value as BarrelId })}>{BARRELS.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}</select>}</Field>
          <Field label="Rest between sets">{(id) => <select id={id} value={String(s.restSec)} onChange={(e) => setSettings({ restSec: Number(e.currentTarget.value) })}>{[[0, 'No timer'], [60, '1 minute'], [90, '1:30'], [120, '2 minutes'], [150, '2:30'], [180, '3 minutes'], [240, '4 minutes'], [300, '5 minutes']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}</Field>
          {s.restSec > 0 && <Switch label="Sound and buzz when rest is up" hint="While the app is open on screen. A silenced phone stays silent." on={s.restSound} onChange={(v) => setSettings({ restSound: v })} />}
          <Switch label="I compete in a drug-tested sport" hint="Marks prohibited compounds in red. Their status is always listed." on={s.tested} onChange={(v) => setSettings({ tested: v })} />
          <Seg show label="Appearance" value={s.theme} onChange={(v) => setSettings({ theme: v })} options={[{ v: 'auto', l: 'As device' }, { v: 'light', l: 'Light' }, { v: 'dark', l: 'Dark' }]} />
        </section>
        <section class="block"><h2>About</h2><p>glpathlete records what you do. It does not recommend doses, and it is not medical advice.</p>
          <ul class="rows"><Row t="How it works things out" sub="Every rule, limit and source" onClick={() => go('method')} />{!s.sample && !d.doses.length && !d.workouts.length && <Row t="Look around with sample data" onClick={() => ask({ title: 'Load sample data?', body: 'An invented lifter, 20 weeks in. You can clear it at any time.', yes: 'Load it', run: async () => { await loadSample(); go('today'); } })} />}<Row t={s.sample ? 'Clear the sample and start' : 'Erase everything'} onClick={() => ask(s.sample ? { title: 'Start your own log?', body: 'The sample data goes, and so does anything you logged while looking around.', yes: 'Start fresh', run: async () => { setDraft(null); await eraseAll(); go('today'); } } : { title: 'Erase everything?', body: 'Every dose, vial, workout and check-in on this device. Only a backup file could bring them back.', yes: 'Erase it all', danger: true, run: async () => { setDraft(null); await eraseAll(); toast('Everything erased'); go('today'); } })} /></ul>
          <p class="hint">Version {pkg.version}. {storage.value === 'memory' ? 'This browser is not letting the app store anything, so entries vanish when you close it.' : ''}</p>
        </section>
      </div>
      {open === 'backup' && <BackupSheet onClose={close} />}{open === 'move' && <MoveSheet onClose={close} onBackup={() => setOpen('backup')} />}{open === 'restore' && <RestoreSheet onClose={close} />}{open === 'calendar' && <CalendarSheet onClose={close} />}{open === 'import' && <ImportSheet onClose={close} />}
    </main>
  );
}

export function Method() {
  return (
    <main class="prose">
      <header class="pagehead"><button type="button" class="icon" aria-label="Back" onClick={() => (history.length > 1 ? history.back() : go('you'))}><Icon n="back" /></button><div class="grow"><h1>How it works things out</h1></div></header>
      <h2>Strength</h2>
      <p>Each working set is turned into the one-rep max it points to: weight × (1 + reps ÷ 30). If you log how many reps you had left, they count as reps, so an easy set of five is not read as a weak one. Where only some sessions have them, both ways of counting are tried and the smaller change is shown. Sets over {MAX_REPS} reps count as {MAX_REPS}, because the estimate falls apart above that.</p>
      <p>Your start is the best of the four weeks around your start day, from {BASE_BEFORE} days before to {BASE_AFTER} days after. A lift you trained too seldom for that reaches back up to 60 days. One you pick up later starts from its own first two sessions. Now is the best of the last {RECENT_DAYS} days, over at least two sessions. The best of ten sessions beats the best of three by luck, so both sides are read as the best of the same number. If you match or beat your old best set outright, that settles it, whatever the formula says. When your sets move by four reps or more, the formula is too loose to call a change under 10%, so the app does not. The headline uses lifts that go back to your start, and says so when none do.</p>
      <p>Within {HOLD * 100}% either way is “holding”, since strength moves about that much from day to day. The headline is the middle result of all your lifts, so one bad one cannot sink it. When several are down, or one main lift is down 8% or more, it names them, because a middle result can hide them. Then and now pairs are sets that both happened, with nothing estimated. Sessions marked easy, warm-up sets, holds, missed attempts and unticked sets never count. After a workout each lift is read twice: against last time, and against your start, because a lift can hold every week and still be sliding. For a lift under its start, its page names the last day it was in range and the first of the run under it, with what else you logged in the four weeks either side. After four weeks without training, Progress shows where your lifts stood on the last day you trained.</p>
      <p>For pull-ups, dips and push-ups, your bodyweight that day is part of the load, so a weigh-in within three weeks is needed. Losing weight makes them easier, and that is shown as strength for your size, not as new strength.</p>
      <p>This is strength in the lifts you log. It is not a measurement of muscle: only a scan can estimate that.</p>
      <h2>Bodyweight</h2><p>The line smooths your weigh-ins over about a week, so water and meals do not steer it. The weekly rate is a straight line through the last five weeks, and needs four weigh-ins across two of them.</p><h2>While on each dose</h2><p>Strength compares the last two weeks on a dose with the two weeks before it began, over lifts done at least twice in both. The first dose is compared with your last two weeks before it, or, if you began lifting with it, with its own first two weeks. The figure is the middle of them, and any lift down 8% or more is named, since less can be chance. A dose counts from the day you first took it. After you stop, the time since gets a row too, held against your last two weeks on it. A lift that went under its starting range and stayed there is named on the dose where it happened, with the day. Training, food, sleep and time change too, so it says what happened and not why.</p>
      <h2>Days after your shot</h2><p>Each lift is compared with the same lift on other days after a shot, close in time, so getting stronger does not favour any day. It needs six sessions per day before it shows anything, names a flat day only when the gap is well beyond the usual scatter, and says so when your schedule makes a comparison impossible.</p>
      <h2>Drawing a dose</h2><p>Volume is dose ÷ amount in the vial × water added. A U-100 syringe has 100 units to a millilitre, a U-40 has 40. The app stops you when a dose is more than the vial holds, does not fit the syringe, or is five times your last one or the planned one. Two entries for the same compound count as one drug. mg and IU are never converted into each other. A planned step of 2.5 times your last dose or more gets a caution.</p><h2>Bringing in old doses</h2><p>The steps and the rhythm of the plan are read from the doses in your file. An amount taken once is a dose, not a step, and gaps that do not agree make no plan. If that peptide is already here, the doses join it and your plan stays as you set it. A row without mg, mcg or IU is left out, because nobody can tell what it means.</p>
      <h2>Estimated level</h2><p>A standard one-compartment model with the half-life and peak time from a drug label or a human study. It describes an average person. Where nobody has published a human half-life, or it is only hours, no curve is drawn.</p>
      <h2>What it will not do</h2><p>It will not suggest a dose, say a dose is safe, check compounds against each other, or say a dose caused a change. For most of these compounds the human evidence to do that does not exist.</p>
      <h2>Sources</h2><ul><li><Link href="https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/217806Orig1s050lbl.pdf">Zepbound label</Link>, <Link href="https://pi.lilly.com/us/zepbound-us-mg.pdf">medication guide</Link> and <Link href="https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/215256s031lbl218316s003lbl.pdf">Wegovy label</Link></li><li><Link href="https://www.fda.gov/drugs/human-drug-compounding/fda-alerts-health-care-providers-compounders-and-patients-dosing-errors-associated-compounded">FDA on dosing errors with compounded semaglutide</Link></li><li>From PubMed: <Link href="https://doi.org/10.1111/dom.70666">lean mass across 20 trials</Link>, <Link href="https://doi.org/10.1111/eci.70155">muscle health on incretin drugs</Link>, <Link href="https://doi.org/10.1016/j.clnesp.2026.103305">protein on incretin drugs</Link></li><li><Link href={USADA}>USADA on the 2027 Prohibited List</Link>, checked {fmtDay(CHECKED, '1999')}</li></ul>
    </main>
  );
}
