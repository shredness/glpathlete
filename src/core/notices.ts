import { addDays, daysBetween, fmtDay, relDay } from './dates';
import { effectName, rate, weighIns } from './body';
import { compound } from './compounds';
import { overview, type Overview } from './insight';
import { adherence, isRunning, stepOn, gapDays } from './schedule';
import { lighterBody, slipping } from './strength';
import type { Data, Day } from './types';
import { holder } from './portion';
import { convert, num, showDose } from './units';
import { currentVial, goodUntil, left, supply, vialsFor, vialState } from './vials';

export interface Notice {
  /** stable until the facts change, so a dismissed one stays dismissed */
  id: string;
  tone: 'urgent' | 'look' | 'good' | 'todo';
  title: string;
  body: string;
  /** what the app looked at to say this */
  because: string;
  source?: { label: string; url: string };
  go?: { label: string; to: string };
}

const MG_LABEL = { label: 'Zepbound medication guide', url: 'https://pi.lilly.com/us/zepbound-us-mg.pdf' };
const PROTEIN = { label: 'Clinical Nutrition ESPEN review, 2026', url: 'https://doi.org/10.1016/j.clnesp.2026.103305' };
const LEAN = { label: 'Meta-analysis of 20 trials, 2026', url: 'https://doi.org/10.1111/dom.70666' };
/** Losing faster than this share of bodyweight a week is worth a look when lifts are falling too. */
export const FAST_LOSS = 1;

export function notices(d: Data, today: Day, given?: Overview | null): Notice[] {
  const out: Notice[] = [];
  const o = given === undefined ? overview(d, today) : given;
  const live = d.protocols.filter((p) => isRunning(p, today) && stepOn(p, today));
  const recent = d.body.filter((b) => !b.deleted && b.id > addDays(today, -3) && b.id <= today);

  // 1. Symptoms the labels say to act on
  const severe = new Set<string>();
  for (const b of recent) for (const id of ['belly', 'vomiting', 'diarrhea']) if ((b.effects?.[id] ?? 0) >= 3) severe.add(id);
  if (severe.size) {
    const names = [...severe].map((x) => effectName(x).toLowerCase()).join(' and ');
    const belly = severe.has('belly');
    out.push({
      id: `severe-${[...severe].sort().join('-')}-${recent.filter((b) => Object.values(b.effects ?? {}).some((v) => v >= 3)).map((b) => b.id).sort().at(-1)}`, tone: 'urgent',
      title: belly ? 'Severe stomach pain needs a call, not a log entry' : `Severe ${names} needs a call today`,
      body: belly
        ? 'The label for tirzepatide says to stop using it and call your provider right away if you have severe stomach pain that will not go away. It can be a sign of pancreatitis. If you cannot reach anyone, or it is getting worse, get emergency care.'
        : 'Losing fluids this way can harm your kidneys. The label for tirzepatide says to contact your provider right away if it will not stop. If you cannot keep fluids down, get seen today.',
      because: `You logged ${names} as severe in the last three days.`, source: MG_LABEL,
    });
  }

  // 2. Strength
  if (o) {
    const hard = o.strength.lifts.filter((l) => l.recentSessions >= 2);
    const slip = o.strength.lifts.map((l) => ({ l, s: slipping(o.map.get(l.exercise.id) ?? [], today) })).filter((x) => x.s);
    const r = rate(weighIns(d.body), today);
    const fast = r && r.points >= 6 && r.pctPerWeek <= -FAST_LOSS;
    if (slip.length >= 2 && slip.length >= hard.length / 3) {
      const names = slip.slice(0, 3).map((x) => x.l.exercise.name.toLowerCase());
      const prot = d.body.filter((b) => !b.deleted && b.id > addDays(today, -14) && b.proteinG !== undefined).map((b) => b.proteinG!);
      const avg = prot.length >= 5 ? prot.reduce((a, b) => a + b, 0) / prot.length : null;
      const low = avg !== null && d.settings.proteinGoal && avg < d.settings.proteinGoal * 0.85;
      out.push({
        id: `slip-${names.join('-')}-${addDays(today, -(daysBetween('2020-01-06', today) % 7))}`, tone: 'look',
        title: `${slip.length} lifts have dropped in your last two sessions`,
        body: `${names.join(', ').replace(/^./, (c) => c.toUpperCase())} are 5% or more under where they were in the month before.` +
          (fast ? ` You are also losing ${num(-r!.pctPerWeek, 1)}% of your bodyweight a week, which is quick.` : '') +
          (low ? ` Protein has averaged ${num(avg!, 0)} g against your target of ${d.settings.proteinGoal} g.` : '') +
          ' If they were planned light, mark those workouts easy and this goes away. Two sessions can also be sleep, food or a hard week. If it carries on, it is worth raising with your coach or whoever prescribes for you.',
        because: 'Your best sets in the last two hard sessions of each lift, against the four weeks before.', source: LEAN, go: { label: 'See your lifts', to: 'progress' },
      });
    } else if (o.weeks >= 6) {
      const low = o.strength.lifts.filter((l) => l.verdict === 'below' && !lighterBody(l) && l.ratio! < 0.95 && l.recentSessions >= 2).sort((a, b) => a.ratio! - b.ratio!)[0];
      if (low) out.push({
        id: `under-${low.exercise.id}-${today.slice(0, 7)}`, tone: 'look', title: `${low.exercise.name} is ${num((1 - low.ratio!) * 100, 0)}% under ${low.since ? `where it began on ${fmtDay(low.since, today)}` : 'where you started'}`,
        body: `${o.strength.ratio && o.strength.ratio >= 0.97 ? 'Your other lifts make up for it in the headline, so it is easy to miss. ' : ''}None of your ${low.recentSessions} hard sessions in the last four weeks got back there. If it matters to you, look at how often and how heavy you still train it.`,
        because: 'Your best set of the last 28 days, against your first weeks.', go: { label: `Open ${low.exercise.name.toLowerCase()}`, to: `lift/${low.exercise.id}` },
      });
    }
    if (!(slip.length >= 2 && slip.length >= hard.length / 3) && fast && o.weeks >= 6) {
      const s = o.strength.ratio;
      out.push({
        id: `fast-${today.slice(0, 7)}`, tone: 'look', title: `You are losing ${num(-r!.pctPerWeek, 1)}% of your bodyweight a week`,
        body: s && s >= 0.97 ? 'Your lifts are holding, which is the thing to keep an eye on at this pace.' : 'That is quick. In trials a quarter to a third of weight lost was lean mass, and less when people lifted. Keep logging your main lifts so you can see which way it goes.',
        because: `A straight-line fit through ${r!.points} weigh-ins over four weeks.`, source: LEAN,
      });
    }
  }

  // 3. Protein, only against a target the person set
  if (d.settings.proteinGoal) {
    const week = d.body.filter((b) => !b.deleted && b.id > addDays(today, -7) && b.id <= today && b.proteinG !== undefined);
    const short = week.filter((b) => b.proteinG! < d.settings.proteinGoal! * 0.8);
    if (week.length >= 4 && short.length >= 4) {
      out.push({
        id: `protein-${addDays(today, -(daysBetween('2020-01-06', today) % 7))}`, tone: 'look', title: `Protein was well short on ${short.length} of the last ${week.length} days`,
        body: `Your target is ${d.settings.proteinGoal} g. A small appetite usually shows here first.`,
        because: 'Days under 80% of the target you set.', source: PROTEIN, go: { label: 'Log protein', to: 'today' },
      });
    }
  }

  // 4. Doses
  const runs: Notice[] = [], olds: Notice[] = [];
  for (const x of d.doses) {
    if (x.deleted || x.status !== 'taken' || x.at.slice(0, 10) < addDays(today, -1) || x.at.slice(0, 10) > today) continue;
    const p = d.protocols.find((y) => y.id === x.protocolId && !y.deleted), step = p && stepOn(p, x.at.slice(0, 10));
    const took = step && convert(x.amount, x.unit, p.unit);
    if (!p || !step || !took || took < step.amount * 1.9) continue;
    const c = compound(p.compoundId);
    out.push({
      id: `over-${x.id}`, tone: c?.incretin ? 'urgent' : 'look', title: `You logged ${showDose(x.amount, x.unit)} of ${p.name}. Your plan says ${showDose(step.amount, p.unit)}`,
      body: 'If it was typed wrong, open the dose and correct it. If you really took this much, call your prescriber, or in the US the Poison Help Line on 1-800-222-1222. Get emergency care if you feel very unwell.',
      because: `The dose is ${num(took / step.amount, 1)} times the one planned.`, source: { label: 'Zepbound label, section 10', url: compound('tirzepatide')!.source!.url }, go: { label: 'Open the dose log', to: `protocol/${p.id}` },
    });
  }
  for (const p of live) {
    const a = adherence(p, d.doses, addDays(today, -45), today);
    const step = stepOn(p, today)!;
    if (a.missedRun >= 2 && gapDays(step.schedule) >= 5) {
      const c = compound(p.compoundId);
      out.push({
        id: `missed-${p.id}-${a.missedRun}`, tone: 'look', title: `${a.missedRun} ${p.name} doses in a row were not logged`,
        body: 'If you took them, add them to the log. If you did not, ask your prescriber before going back to the same dose: some labels restart lower after a gap.',
        because: 'Planned doses with nothing logged against them.', source: c?.late ? { label: c.late.label, url: c.late.url } : undefined, go: { label: `Open ${p.name}`, to: `protocol/${p.id}` },
      });
    }
    const v = currentVial(p, d.vials, d.doses, today);
    const until = v && goodUntil(v);
    if (v && until && until < today) {
      olds.push({
        id: `old-${v.id}`, tone: 'look', title: `Your ${p.name} ${holder(p.route)} is past its date`,
        body: `It was good until ${fmtDay(until, today)}. Opened multi-dose vials are normally thrown away after 28 days, unless the maker says otherwise.`,
        because: v.mixedOn ? `Mixed ${fmtDay(v.mixedOn, today)}, with ${v.useWithinDays} days to use it.` : 'The expiry date you entered.',
        source: { label: 'CDC on multi-dose vials', url: 'https://www.cdc.gov/injection-safety/hcp/clinical-safety' }, go: { label: 'Open vials', to: `protocol/${p.id}` },
      });
    }
    const s = supply(p, d.vials, d.doses, today);
    if (s && s.daysLeft !== null && s.runsOut && s.daysLeft <= 14) {
      runs.push({
        id: `out-${p.id}-${s.runsOut}`, tone: 'todo', title: s.doses === 0 ? `Not enough ${p.name} for your next dose` : `${p.name} runs out after ${s.doses} more ${s.doses === 1 ? 'dose' : 'doses'}`,
        body: `The first dose you cannot cover is ${relDay(s.runsOut, today)}${relDay(s.runsOut, today) === fmtDay(s.runsOut, today) ? '' : `, ${fmtDay(s.runsOut)}`}.`,
        because: 'What is left in your vials, against your planned doses.', go: { label: 'Open vials', to: `protocol/${p.id}` },
      });
    } else if (!v && vialsFor(p, d.vials).some((x) => vialState(x) === 'sealed') && vialsFor(p, d.vials).some((x) => vialState(x) === 'open' && left(x, d.doses) <= 1e-9)) {
      out.push({ id: `mix-${p.id}-${today.slice(0, 7)}`, tone: 'todo', title: `Your open ${p.name} vial is empty`, body: 'You have a sealed one ready to mix.', because: 'Doses logged against the open vial.', go: { label: 'Open vials', to: `protocol/${p.id}` } });
    }
  }

  // several of the same kind say it once
  for (const [xs, what] of [[olds, 'are past their date'], [runs, 'run out within two weeks']] as const) {
    if (xs.length < 2) { out.push(...xs); continue; }
    const name = (n: Notice) => d.protocols.find((p) => `protocol/${p.id}` === n.go!.to)!.name;
    out.push({ ...xs[0], id: xs.map((x) => x.id).join('+'), title: `${xs.length} of your peptides ${what}`, body: xs === runs ? xs.map((x) => `${name(x)}: ${x.title.startsWith('Not enough') ? 'not enough for the next dose' : x.body.replace('The first dose you cannot cover is ', 'nothing for ').replace(/\.$/, '')}`).join('. ') + '.' : `${xs.map(name).join(', ')}. Opened multi-dose vials are normally thrown away after 28 days, unless the maker says otherwise.`, go: { label: 'Open peptides', to: 'peptides' } });
  }

  const inc = live.filter((p) => compound(p.compoundId)?.incretin);
  if (new Set(inc.map((p) => p.compoundId)).size > 1) {
    const names = inc.map((p) => p.name).join(' and ');
    out.push({
      id: `pair-${inc.map((p) => p.id).sort().join('-')}`, tone: 'look', title: `${names} are both in your plan`,
      body: 'The labels for these medicines say not to use two of them together. If you switched, stop the old one here. If you did not know, ask your prescriber before the next dose.',
      because: 'Both act on the GLP-1 receptor and both are running.', source: { label: 'Zepbound label', url: compound('tirzepatide')!.source!.url }, go: { label: 'Open peptides', to: 'peptides' },
    });
  }
  const made = d.settings.calendarMade;
  if (made && d.protocols.some((p) => p.updatedAt > made)) {
    out.push({
      id: `calendar-${made}`, tone: 'todo', title: 'Your calendar reminders may be out of date', body: 'Your plan changed after you made the calendar file, so the old times are still in your calendar. Delete them there, then make a new file.',
      because: 'A peptide was edited after the last calendar file.', go: { label: 'Make a new file', to: 'you' },
    });
  }

  // 5. Backup
  if (!d.settings.sample) {
    const n = d.doses.length + d.workouts.length + d.body.length;
    const since = d.settings.lastBackup ? daysBetween(d.settings.lastBackup, today) : d.settings.firstUse ? daysBetween(d.settings.firstUse, today) : 0;
    if (n >= 10 && since >= (d.settings.lastBackup ? 21 : 7)) {
      out.push({
        id: `backup-${addDays(today, -(daysBetween('2020-01-06', today) % 14))}`, tone: 'todo', title: d.settings.lastBackup ? `Last backup was ${since} days ago` : 'You have no backup yet',
        body: 'Your log lives only on this device. If the phone is lost or its browser data is cleared, a backup file is the only way back.',
        because: `${n} records on this device.`, go: { label: 'Back up now', to: 'you' },
      });
    }
  }

  // 6. Things worth being glad about, kept to one
  if (o && o.weeks >= 4 && o.weightRatio && o.strength.ratio && !o.strength.since && o.strength.counted >= 2) {
    const lost = 1 - o.weightRatio;
    const five = Math.floor((lost * 100) / 5) * 5;
    if (five >= 5 && o.strength.ratio >= 0.97) {
      out.push({
        id: `kept-${five}`, tone: 'good', title: `${Math.round(lost * 100)}% lighter, with your strength intact`,
        body: `Across ${o.strength.counted} lifts you are at ${num(o.strength.ratio * 100, 0)}% of where you started. For your size, that is ${num((o.perKg! - 1) * 100, 0)}% stronger.`,
        because: 'The middle result of all your lifts, against your first weeks.', go: { label: 'See progress', to: 'progress' },
      });
    }
  }
  const rank = { urgent: 0, look: 1, todo: 2, good: 3 };
  return out.filter((n) => n.tone === 'urgent' || !d.settings.dismissed[n.id]).sort((a, b) => rank[a.tone] - rank[b.tone]);
}
