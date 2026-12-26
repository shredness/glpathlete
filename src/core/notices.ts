import { addDays, daysBetween, fmtDay, relDay } from './dates';
import { effectName, rate, trend, weighIns } from './body';
import { compound } from './compounds';
import { byDose, doseCheck, fell, mainProtocol, overview, thenAndNow, type Overview } from './insight';
import { adherence, isRunning, kin, stepOn, gapDays } from './schedule';
import { headline, recap, weeksOf } from './recap';
import { sayWhy, unsettled } from './breaks';
import { BIG } from './exercises';
import { dropped, lighterBody, matched, reading, reportLift, sliding, slipping, verdictOf, type Best, type LiftReport } from './strength';
import type { Data, Day, Protocol, Settings, Vial } from './types';
import { holder, holders, needsMix } from './portion';
import { convert, fromKg, num, showDose, withKg } from './units';
import { currentVial, goodUntil, left, supply, vialsFor, vialState } from './vials';

export interface Notice {
  /** stable until the facts change, so a dismissed one stays dismissed */
  id: string;
  tone: 'urgent' | 'look' | 'good' | 'todo';
  title: string;
  body: string;
  list?: string[];
  /** belongs straight under the headline it explains */
  lead?: boolean;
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
export const NEXT = ['Holding back on purpose? Mark those workouts easy, or log the reps you had to spare.', 'Changed how you do it, or coming back from a knock? Then the old number is not a fair target yet.', 'None of that? Show the line to your coach or whoever prescribes for you.'];

/** A set as a person would say it, with everything in it that can change: the belt, the help, and what was left. */
const say = (b: Best, u: Settings['weightUnit']) => (b.kind === 'weight' ? `${withKg(b.kg, u)} × ${b.reps}` : `${b.kind === 'assisted' ? '' : b.kg ? `+${withKg(b.kg, u)}, ` : ''}${b.reps} reps${b.kind === 'assisted' ? ` with ${withKg(b.kg, u)} of help` : ''}`) + (b.rir ? `${b.kind === 'assisted' ? ' and' : ' with'} ${num(b.rir, 0)} to spare` : '');

const names = (xs: string[]) => { const l = xs.slice(0, 3).map((x, i) => (i ? x.toLowerCase() : x)); return xs.length > 3 ? `${l.join(', ')} and ${xs.length - 3} more` : l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0]; };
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
        ? 'Severe stomach pain that does not go away can be pancreatitis. Call your provider now. If you take a GLP‑1 medicine, do not take more until you have spoken to them. Fever, yellow skin or eyes, or clay-coloured stools can mean a gallbladder problem, so call about those too. If you cannot reach anyone, or it is getting worse, get emergency care.'
        : 'Losing fluids this way can harm your kidneys. Contact your provider right away if it will not stop. If you cannot keep fluids down, get seen today.',
      because: `You logged ${names} as severe in the last three days.`, source: MG_LABEL,
    });
  }

  // 2. Strength
  const low = new Set<string>();
  if (o) {
    // counted from the log itself: in the weeks after a first dose most sessions belong to the start, not to now
    const hard = [...o.map.values()].filter((all) => all.filter((s) => !s.easy && s.day > addDays(today, -28) && s.day <= today).length >= 2);
    // set aside, or just back from it: a drop there needs no warning yet
    const calm = (l: LiftReport) => unsettled(d.breaks, today, l.exercise.id);
    const slip = o.strength.lifts.map((l) => ({ l, s: calm(l) ? null : slipping(o.map.get(l.exercise.id) ?? [], today) })).filter((x) => x.s);
    const r = rate(weighIns(d.body), today);
    const fast = r && r.points >= 6 && r.pctPerWeek <= -FAST_LOSS;
    const u = d.settings.weightUnit;
    const sets = (l: LiftReport) => `${say(l.base!, u)} then, ${say(l.now!, u)} now`;
    for (const x of slip) low.add(x.l.exercise.id);
    const main = mainProtocol(d), steps = main ? byDose(d, main, o) : [];
    if (slip.length >= 2 && slip.length >= hard.length / 3) {
      slip.sort((a, b) => b.s!.drop - a.s!.drop);
      const names = slip.slice(0, 3).map((x) => x.l.exercise.name);
      const prot = d.body.filter((b) => !b.deleted && b.id > addDays(today, -14) && b.proteinG !== undefined).map((b) => b.proteinG!);
      const avg = prot.length >= 5 ? prot.reduce((a, b) => a + b, 0) / prot.length : null;
      const thin = avg !== null && d.settings.proteinGoal && avg < d.settings.proteinGoal * 0.85;
      const cur = steps.at(-1), since = cur?.current && steps.length > 1 && cur.days <= 28 ? cur : null;
      out.push({
        id: `slip-${names.join('-').toLowerCase()}-${addDays(today, -(daysBetween('2020-01-06', today) % 7))}`, tone: 'look', lead: true,
        title: `${slip.length} lifts have dropped in your last two sessions`,
        body: `${slip.slice(0, 3).map((x) => `${x.l.exercise.name} −${num(x.s!.drop * 100, 0)}%`).join(', ')}${slip.length > 3 ? `, and ${slip.length - 3} more` : ''}, against the month before.` +
          (since ? ` You moved to ${showDose(since.step.amount, main!.unit)} ${since.days - 1} days ago, which may or may not have to do with it.` : '') +
          (fast ? ` You are also losing ${num(-r!.pctPerWeek, 1)}% of your bodyweight a week, which is quick.` : '') +
          (thin ? ` Protein has averaged ${num(avg!, 0)} g against your target of ${d.settings.proteinGoal} g.` : ''),
        list: ['Planned light? Mark those workouts easy and this goes away. Been ill, hurt or away? Add it under Train, Time off.', 'Rough week, poor sleep or little food? See if the next two sessions come back.', 'Still down after that? Raise it with your coach or whoever prescribes for you.'],
        because: 'Your best sets in the last two hard sessions of each lift, against the four weeks before.', source: LEAN, go: { label: 'See your lifts', to: 'progress' },
      });
    } else {
      // one main lift walking down week after week is no wobble, and the best of 28 days would hide it for a month
      const slid = o.strength.lifts.filter((l) => BIG.has(l.exercise.id) && !calm(l)).map((l) => ({ l, s: sliding(o.map.get(l.exercise.id) ?? [], today) })).filter((x) => x.s).sort((a, b) => b.s!.drop - a.s!.drop)[0];
      const step = slid ? undefined : o.strength.lifts.filter((l) => BIG.has(l.exercise.id) && l.verdict !== 'below' && !calm(l)).map((l) => ({ l, s: dropped(o.map.get(l.exercise.id) ?? [], today) })).filter((x) => x.s).sort((a, b) => b.s!.drop - a.s!.drop)[0];
      if (step) {
        const { sessions: ss, before, drop } = step.s!, best = ss.reduce((a, b) => (b.best.est > a.best.est ? b : a));
        low.add(step.l.exercise.id);
        out.push({
          id: `step-${step.l.exercise.id}-${ss[0].day}`, tone: 'look', lead: true, title: `${step.l.exercise.name} has been lower for ${ss.length} sessions`,
          body: `${say(before, u)} on ${fmtDay(before.day, today)}. Since ${fmtDay(ss[0].day, today)} the best is ${say(best.best, u)}, at least ${num(drop * 100, 0)}% under the weeks before.`,
          list: NEXT, because: 'Your last three or more hard sessions, each 8% or more under the five weeks before them. Your 28-day best still holds the older set, so the headline has not moved yet.', go: { label: 'See the lift', to: `lift/${step.l.exercise.id}` },
        });
      }
      if (slid) {
        low.add(slid.l.exercise.id);
        const w = slid.s!.sessions.map((x) => say(x.best, u));
        out.push({
          id: `slide-${slid.l.exercise.id}-${slid.s!.sessions.at(-1)!.day}`, tone: 'look', lead: true, title: `${slid.l.exercise.name} has come down three sessions running`,
          body: `${w.join(', then ')}. That is ${num(slid.s!.drop * 100, 0)}% in ${daysBetween(slid.s!.sessions[0].day, slid.s!.sessions[3].day)} days.`,
          list: NEXT, because: 'Your best set in each of the last four hard sessions, each one under the one before.', go: { label: 'See the lift', to: `lift/${slid.l.exercise.id}` },
        });
      }
    }
    if (o.weeks >= 6 && !(slip.length >= 2 && slip.length >= hard.length / 3)) {
      const under = o.strength.lifts.filter((l) => !out.some((n) => n.id.startsWith(`slide-${l.exercise.id}-`)) && l.verdict === 'below' && !calm(l) && !lighterBody(l) && l.recentSessions >= 2 && l.ratio! < 0.95).sort((a, b) => a.ratio! - b.ratio!);
      const when = (l: LiftReport) => {
        const falls = steps.flatMap((x) => { const y = x.lifts.find((z) => z.exercise.id === l.exercise.id); return y && y.ratio <= 0.97 ? [{ at: x.off ? '' : showDose(x.step.amount, main!.unit), by: 1 - y.ratio }] : []; });
        // doses with too few sessions are not seen here, so the ones that are have to account for most of it
        if (falls.reduce((s, x) => s + x.by, 0) < (1 - l.ratio!) * 0.6) return '';
        const hits = falls.map((x) => x.at);
        if (hits.includes('')) return hits.length === 1 ? ' Most of it came after you stopped.' : '';
        return hits.length === 1 ? ` Most of it came while you were on ${hits[0]}.` : hits.length > 1 ? ` It came down on ${hits.slice(0, -1).join(', ')} and again on ${hits.at(-1)}.` : '';
      };
      for (const l of under) low.add(l.exercise.id);
      if (under.length === 1) out.push({
        id: `under-${under[0].exercise.id}-${today.slice(0, 7)}`, tone: 'look', title: `${under[0].exercise.name} is ${num((1 - under[0].ratio!) * 100, 0)}% under ${under[0].since ? `where it began on ${fmtDay(under[0].since, today)}` : 'where you started'}`,
        body: `${sets(under[0])}.${when(under[0])} You trained it hard ${under[0].recentSessions} times in the four weeks up to your last session.`,
        list: NEXT,
        because: 'Your best set of the 28 days up to your last session, against your first weeks.', go: { label: 'See when it dropped', to: `lift/${under[0].exercise.id}` },
      });
      if (under.length > 1) out.push({
        id: `under-${under.length}-${under[0].exercise.id}-${today.slice(0, 7)}`, tone: 'look', lead: o.strength.split, title: `${under.length} lifts are under where you started`,
        body: `${under.slice(0, 5).map((l) => `${l.exercise.name} −${num((1 - l.ratio!) * 100, 0)}% (${sets(l)})`).join('. ')}.${under.length > 5 ? ` And ${under.length - 5} more.` : ''}`,
        because: 'Your best set of the last 28 days on each lift, against your first weeks.', list: NEXT, go: { label: 'See your lifts', to: 'progress' },
      });
    }
    if (!(slip.length >= 2 && slip.length >= hard.length / 3) && fast && o.weeks >= 6) {
      const s = o.strength.ratio;
      // a start or a best can be behind you while the session you just did was down on nearly everything
      const lately = o.strength.lifts.flatMap((l) => { const all = o.map.get(l.exercise.id)!, me = all.filter((x) => !x.easy && x.day <= today && x.day > addDays(today, -14)).at(-1), r = me && reading(me, all, null); return r?.ratio && r.word !== 'apart' ? [r.word === 'under' && r.ratio < 0.95] : []; });
      const dim = lately.length >= 2 && lately.filter(Boolean).length > lately.length / 2;
      out.push({
        id: `fast-${today.slice(0, 7)}`, tone: 'look', title: `You are losing ${num(-r!.pctPerWeek, 1)}% of your bodyweight a week`,
        body: s && s >= 0.97 && !o.strength.split && !low.size && !dim ? 'Your lifts are holding. This is still quick: if you are eating very little or feel unwell, tell whoever prescribes for you.' : `${dim ? 'Most of your lifts were also lower in their last session than the one before. ' : ''}That is quick. In trials of these drugs, 25 to 39% of the weight lost was lean mass, and in a tirzepatide trial people who lifted lost less of it. If you are eating very little or feel unwell, tell whoever prescribes for you.`,
        because: `A straight-line fit through ${r!.points} weigh-ins over five weeks.`, source: LEAN,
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
        because: 'Days under 80% of the target you set.', source: PROTEIN, go: { label: 'Log protein', to: 'checkin' },
      });
    }
  }

  // 4. Doses
  const shelf = (p: Protocol, v?: Vial | null) => `See ${v?.pen ? 'pens' : holders(p.route).toLowerCase()}`;
  const shut = (p: Protocol) => vialsFor(p, d.vials).find((x) => vialState(x) === 'sealed');
  const runs: Notice[] = [], olds: Notice[] = [];
  for (const x of d.doses) {
    if (x.deleted || x.status !== 'taken' || x.at.slice(0, 10) < addDays(today, -1) || x.at.slice(0, 10) > today) continue;
    const p = d.protocols.find((y) => y.id === x.protocolId && !y.deleted), at = p && stepOn(p, x.at.slice(0, 10)), meant = p && x.slot ? stepOn(p, x.slot.slice(0, 10)) : null;
    // a planned rise taken the evening before is the planned dose
    const step = p && meant && (!at || meant.amount > at.amount) ? meant : at;
    const took = p && step && convert(x.amount, x.unit, p.unit);
    if (!p || !step || !took || took < step.amount * 1.9) continue;
    const c = compound(p.compoundId, p.route);
    out.push({
      id: `over-${x.id}`, tone: c?.incretin ? 'urgent' : 'look', title: `You logged ${showDose(x.amount, x.unit)} of ${p.name}. Your plan says ${showDose(step.amount, p.unit)}`,
      body: 'If it was typed wrong, open the dose and correct it. If you really took this much, call your prescriber, or in the US the Poison Help Line on 1-800-222-1222. Get emergency care if you feel very unwell.',
      because: `The dose is ${num(took / step.amount, 1)} times the one planned.`, source: { label: 'Zepbound label, section 10', url: compound('tirzepatide')!.source!.url }, go: { label: 'Open the dose log', to: `protocol/${p.id}` },
    });
  }
  for (const p of live) {
    const twins = live.filter((x) => kin(p, live).has(x.id));
    if (twins.length < 2 || twins[0].id !== p.id) continue;
    out.push({
      id: `twice-${twins.map((x) => x.id).join('-')}`, tone: 'look', title: `${compound(p.compoundId, p.route)?.name ?? p.name} is in your plan ${twins.length === 2 ? 'twice' : `${twins.length} times`}`,
      body: `${twins.map((x) => `${x.name}, ${showDose(stepOn(x, today)!.amount, x.unit)}`).join(', and ')}. If one replaced the other, stop the old one. A dose logged under either counts for both when the app checks how far apart doses are.`,
      because: 'Two running entries for the same compound, taken the same way.', go: { label: 'Open peptides', to: 'peptides' },
    });
  }
  for (const p of live) {
    const a = adherence(p, d.doses, addDays(today, -45), today);
    const step = stepOn(p, today)!;
    if (a.missedRun >= 2 && gapDays(step.schedule) >= 5) {
      const c = compound(p.compoundId, p.route);
      out.push({
        id: `missed-${p.id}-${a.missedRun}`, tone: 'look', title: `${a.missedRun} ${p.name} doses in a row were not logged`,
        body: 'If you took them, add them to the log. If you did not, ask your prescriber before going back to the same dose: some labels restart lower after a gap.',
        because: 'Planned doses with nothing logged against them.', source: c?.late ? { label: c.late.label, url: c.late.url } : undefined, go: { label: `Open ${p.name}`, to: `protocol/${p.id}` },
      });
    }
    const v = currentVial(p, d.vials, d.doses, today);
    const until = v && goodUntil(v), multi = holder(p.route, v) === 'vial';
    if (v && until && until < today) {
      olds.push({
        id: `old-${v.id}`, tone: 'look', title: `Your ${p.name} ${holder(p.route, v)} is past its date`,
        body: `It was good until ${fmtDay(until, today)}. ${multi ? 'Opened multi-dose vials are normally thrown away after 28 days, unless the maker says otherwise.' : 'The leaflet or the pharmacy says how long it keeps once opened.'}`,
        because: v.mixedOn && v.useWithinDays ? `${v.waterMl && !v.ready ? 'Mixed' : 'Opened'} ${fmtDay(v.mixedOn, today)}, with ${v.useWithinDays} days to use it.` : 'The expiry date you entered.',
        ...(multi ? { source: { label: 'CDC on multi-dose vials', url: 'https://www.cdc.gov/injection-safety/hcp/clinical-safety' } } : {}), go: { label: shelf(p, v), to: `protocol/${p.id}` },
      });
    }
    const s = supply(p, d.vials, d.doses, today), dated = !!v && !!until && s?.wasted && s.runsOut && until < s.runsOut;
    // past its date already said it: a second card for the same vial adds nothing
    if (dated && until < today) { /* said above */ }
    else if (s && s.daysLeft !== null && s.runsOut && s.daysLeft <= 14) {
      runs.push({
        id: `out-${p.id}-${s.runsOut}`, tone: 'todo', title: dated ? `Your ${p.name} ${holder(p.route, v)} expires on ${fmtDay(until, today)}${s.doses === 0 ? ', before your next dose' : ' with some left'}` : s.doses === 0 ? `Not enough ${p.name} for your next dose` : `${p.name} runs out after ${s.doses} more ${s.doses === 1 ? 'dose' : 'doses'}`,
        body: `${dated ? `There is ${showDose(Number(left(v, d.doses).toPrecision(3)), v.unit)} in it. ` : ''}The first dose you cannot cover is ${relDay(s.runsOut, today)}${relDay(s.runsOut, today) === fmtDay(s.runsOut, today) ? '' : `, ${fmtDay(s.runsOut)}`}.`,
        because: dated ? 'The date it was opened and the days you gave it, against your planned doses.' : 'What is left on your shelf, against your planned doses.', go: { label: shelf(p, v), to: `protocol/${p.id}` },
      });
    } else if (!v && vialsFor(p, d.vials).some((x) => vialState(x) === 'sealed') && vialsFor(p, d.vials).some((x) => vialState(x) === 'open' && left(x, d.doses) <= 1e-9)) {
      out.push({ id: `mix-${p.id}-${today.slice(0, 7)}`, tone: 'todo', title: `Your open ${p.name} ${holder(p.route, shut(p))} is empty`, body: `You have a sealed one ready to ${needsMix(p.route, shut(p)!) ? 'mix' : 'open'}.`, because: 'Doses logged against the open one.', go: { label: shelf(p, v), to: `protocol/${p.id}` } });
    }
  }

  // several of the same kind say it once
  for (const [xs, what] of [[olds, 'are past their date'], [runs, 'run out within two weeks']] as const) {
    if (xs.length < 2) { out.push(...xs); continue; }
    const name = (n: Notice) => d.protocols.find((p) => `protocol/${p.id}` === n.go!.to)!.name;
    out.push({ ...xs[0], id: xs.map((x) => x.id).join('+'), title: `${xs.length} of your peptides ${what}`, body: xs === runs ? xs.map((x) => `${name(x)}: ${x.title.startsWith('Not enough') ? 'not enough for the next dose' : x.body.replace(/^There is.*?\. (?=The first)/, '').replace('The first dose you cannot cover is ', 'nothing for ').replace(/\.$/, '')}`).join('. ') + '.' : `${xs.map(name).join(', ')}. Opened multi-dose vials are normally thrown away after 28 days, unless the maker says otherwise.`, go: { label: 'Open peptides', to: 'peptides' } });
  }

  const inc = live.filter((p) => compound(p.compoundId, p.route)?.incretin);
  if (new Set(inc.map((p) => `${p.compoundId} ${p.route}`)).size > 1) {
    const names = inc.map((p) => (inc.some((x) => x !== p && x.name === p.name) ? `${p.name} (${p.route === 'oral' ? 'by mouth' : p.route})` : p.name)).join(' and ');
    out.push({
      id: `pair-${inc.map((p) => p.id).sort().join('-')}`, tone: 'look', title: `${names} are both in your plan`,
      body: 'The labels for these medicines say not to use two of them together. If you switched, stop the old one here. If you did not know, ask your prescriber before the next dose.',
      because: 'Both act on the GLP‑1 receptor and both are running.', source: { label: 'Zepbound label', url: compound('tirzepatide')!.source!.url }, go: { label: 'Open peptides', to: 'peptides' },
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

  // 6. How the lifts took a new dose
  const p0 = mainProtocol(d), chk = o && p0 && isRunning(p0, today) ? doseCheck(d, p0, o) : null;
  // the dose just left gets its summary while it is fresh, in place of a first-days card that has little to say yet
  const doses = o && p0 && isRunning(p0, today) ? byDose(d, p0, o) : [], now = doses.at(-1), was = doses.at(-2);
  const shut2 = p0 && now?.current && was && !was.off && now.days <= 7 && was.days >= 21 && was.kg !== null && was.step.amount !== now.step.amount;
  if (shut2) {
    const down = fell(was.lifts), n = was.lifts.length, w = num(was.days / 7, 0);
    const kg = Math.abs(was.kg!) < 0.3 ? 'Weight steady' : `${withKg(Math.abs(was.kg!), d.settings.weightUnit)} ${was.kg! < 0 ? 'lighter' : 'heavier'}`;
    out.push({
      id: `chapter-${p0.id}-${was.from}`, tone: n > 1 && !down.length && !was.left.length ? 'good' : 'todo', title: `${w} weeks on ${showDose(was.step.amount, p0.unit)}: ${kg.replace(/^W/, 'w')}`,
      body: `${n > 1 ? `${n} lifts compared, ${down.length ? `${down.length === 1 ? 'one' : down.length} fell 8% or more: ${down.slice(0, 3).map((x) => x.exercise.name.toLowerCase()).join(', ')}` : 'and none fell 8% or more'}. ` : ''}${was.near.length ? 'Time off near those weeks leaves no fair comparison of your lifts. ' : ''}${was.left.length ? `${was.left[0].exercise.name} went under its starting range ${was.left[0].into} days in. ` : ''}How your lifts take ${showDose(now.step.amount, p0.unit)} shows after two weeks, on ${fmtDay(addDays(now.from, 13))}, if you do them twice each.`,
      because: 'Your last two weeks on that dose against the two weeks before it, and your smoothed weight from its first day to its last.', go: { label: 'See each dose', to: 'progress' },
    });
  }
  // weeks with time off in them, or right after it, cannot say how the lifts took the dose
  if (chk?.near.length && p0) {
    const b = chk.near.at(-1)!;
    out.push({
      id: `dose-${p0.id}-${chk.amount}-off-${b.id}`, tone: 'todo', title: `No fair comparison yet on ${showDose(chk.amount, p0.unit)}`,
      body: `You were ${sayWhy(b)} from ${fmtDay(b.from, today)}${b.to ? ` to ${fmtDay(b.to, today)}` : ''}, close to when this dose began. A drop in these weeks could come from either, so the app does not put it down to the dose.`,
      because: 'Time off within the weeks that would be compared, or in the week before them.', go: { label: 'See each dose', to: 'progress' },
    });
  } else if (chk && p0 && !(shut2 && !chk.full)) {
    const amt = showDose(chk.amount, p0.unit), held = chk.lifts.filter((x) => verdictOf(x.ratio) !== 'below').length;
    const names = chk.down.map((x) => `${x.exercise.name} −${num((1 - x.ratio) * 100, 0)}%${doses.slice(0, -1).some((r) => r.left.some((l) => l.exercise.id === x.exercise.id)) ? `, and it was under its range before ${amt}` : x.before !== null && x.before <= 0.97 ? ', and it was already falling before' : ''}`).join('. ');
    const apart = chk.trained - chk.lifts.length - chk.once;
    const cap = (x: string) => x.replace(/^./, (c) => c.toUpperCase());
    if (chk.full && chk.lifts.length) out.push({
      id: `dose-${p0.id}-${chk.amount}-full`, tone: chk.down.length ? 'look' : held < chk.lifts.length ? 'todo' : 'good', title: `First two weeks on ${amt}: ${chk.lifts.length === 1 ? (held ? 'the lift you repeated held' : 'the lift you repeated is lower') : held < chk.lifts.length ? `${held} of ${chk.lifts.length} lifts held` : chk.lifts.length < chk.trained ? `${held} lifts held` : `all ${held} lifts held`}`,
      body: `${names ? `${cap(names)}. ` : held < chk.lifts.length ? `${cap(chk.lifts.filter((x) => verdictOf(x.ratio) === 'below').map((x) => `${x.exercise.name.toLowerCase()} −${num((1 - x.ratio) * 100, 0)}%`).join(', '))}. Not far enough to call it more than an off week. ` : ''}${chk.lifts.some((x) => verdictOf(x.ratio) === 'below') && now?.effects[0]?.days! >= 3 ? `You logged ${effectName(now!.effects[0].id).toLowerCase()} on ${now!.effects[0].days} of those days. ` : ''}${chk.once ? `${num(chk.once, 0)} ${chk.once === 1 ? 'lift was' : 'lifts were'} not done twice by ${fmtDay(chk.ends)}, so ${chk.once === 1 ? 'it is' : 'they are'} not in this. ` : ''}${apart > 0 ? `${apart} moved to sets of quite different reps, too far apart to compare. ` : ''}This is what happened, not proof of why.`,
      because: 'Each lift done at least twice in the two weeks before the change and twice in the two weeks after it. A lift has to be 8% down to be named, because two sessions against two can differ by several percent on their own.', go: { label: 'See each dose', to: 'progress' },
    }); else if (!chk.full) out.push({
      id: `dose-${p0.id}-${chk.amount}-early`, tone: 'todo', title: `Day ${chk.day} on ${amt}`,
      body: `${chk.lifts.length ? `${chk.lifts.length} of ${chk.trained} lifts checked so far. ${names ? `${cap(names)}.` : held === chk.lifts.length ? 'Holding.' : `${held} of ${chk.lifts.length} held.`}` : `Do your usual lifts twice each and this will say how they took it.`} Full picture on ${fmtDay(chk.ends)}.`,
      because: 'Your lifts since the change, against the two weeks before it.', go: { label: 'See each dose', to: 'progress' },
    });
  }

  // 7. Something worth being glad about, kept to one and made only of sets that happened
  if (o && o.weeks >= 4) {
    // down a month or two ago and level again now is worth more than any total
    const back = o.strength.lifts.find((l) => !l.since && !low.has(l.exercise.id) && (l.verdict === 'holding' || l.verdict === 'up') && [28, 56].some((n) => [n, n + 7].every((m) => {
      // low on two readings a week apart, and not while the first weeks were still being counted
      const day = addDays(today, -m);
      if (day < addDays(o.start, 21)) return false;
      const was = reportLift(l.exercise, o.map.get(l.exercise.id)!, o.start, day);
      return was.verdict === 'below' && was.ratio! <= 0.95 && !lighterBody(was);
    })));
    const kept = thenAndNow(d, o).filter((x) => { const last = (o.map.get(x.exercise.id) ?? []).filter((s) => !s.easy && s.day <= today).at(-1); return !low.has(x.exercise.id) && !!last && (last.day === x.now.day || matched(x.then, last.plain)); }), tn = kept[Math.floor(daysBetween('2020-01-06', today) / 7) % Math.max(1, Math.min(3, kept.length))];
    // a round number is passed once, so it is said once: for the week after the smoothed line first gets there
    const u0 = d.settings.weightUnit, unit = u0 === 'lb' ? 10 : 5, tr = trend(weighIns(d.body)).filter((x) => x.day >= o.start && x.day <= today), lost = (kg: number) => Math.floor(fromKg(o.startKg! - kg, u0) / unit + 1e-9) * unit;
    const mark = o.startKg && o.nowKg && !o.weighedFrom ? lost(o.nowKg) : 0, hit = mark > 0 ? tr.find((x) => lost(x.kg) >= mark) : undefined;
    const fine = o.strength.lifts.filter((l) => (!l.since || !!o.strength.since) && (l.verdict === 'holding' || l.verdict === 'up' || lighterBody(l))).length;
    if (hit && hit.day > addDays(today, -7) && o.strength.counted >= 2 && !o.strength.split && fine >= o.strength.counted / 2 && low.size === 0) out.push({
      id: `mark-${mark}${u0}`, tone: 'good', title: `${mark} ${u0} down, and ${fine === o.strength.counted ? `all ${fine}` : `${fine} of ${o.strength.counted}`} lifts still there`,
      body: 'Each of them is at or above where you started, or as near as day-to-day strength can say.',
      because: 'Your smoothed bodyweight against your start, and your best sets of the last 28 days against your first weeks.', go: { label: 'See your lifts', to: 'progress' },
    });
    else if (back) out.push({
      id: `back-${back.exercise.id}-${today.slice(0, 7)}`, tone: 'good', title: `${back.exercise.name} is back`,
      body: `It had dropped under your start. Your best of the last four weeks is level with it again${back.verdict === 'up' ? ', and then some' : ''}.`,
      because: 'The same comparison, made today and one or two months ago.', go: { label: 'See the line', to: `lift/${back.exercise.id}` },
    }); else if (tn) {
      const u = d.settings.weightUnit;
      out.push({
        id: `then-${tn.exercise.id}-${today.slice(0, 7)}`, tone: 'good', title: `${tn.exercise.name}, then and now`,
        body: `${fmtDay(tn.then.day, today)}: ${say(tn.then, u)}, at a bodyweight of ${withKg(tn.thenKg, u, 0)}. ${fmtDay(tn.now.day, today)}: ${say(tn.now, u)}, at ${withKg(tn.nowKg, u, 0)}. ${withKg(tn.thenKg - tn.nowKg, u, 0)} less of you, and the lift is still there.`,
        because: 'Two sets from your log, with your smoothed bodyweight and a weigh-in within a week of each.', go: { label: 'See what you have kept', to: 'progress/kept' },
      });
    }
  }
  // 9. The week behind, in the first days of the next one
  const wk = weeksOf(d, today);
  if (wk && daysBetween(wk.last, today) <= 9) {
    const r = recap(d, o, wk.last, today);
    if (r.workouts) out.push({
      id: `week-${wk.last}`, tone: r.bests.length ? 'good' : 'todo', title: `Last week: ${headline(r)}`,
      body: [r.bests.length ? `${names(r.bests.map((x) => x.exercise.name))}: more than ever before.` : '', r.kg !== null && Math.abs(r.kg) >= 0.1 ? `${withKg(Math.abs(r.kg), d.settings.weightUnit)} ${r.kg < 0 ? 'lighter' : 'heavier'} over the week.` : '', r.doses && r.doses.taken === r.doses.planned ? 'Every planned dose logged.' : ''].filter(Boolean).join(' ') || `${r.sets} working sets.`,
      because: `Your log from ${fmtDay(r.from, today)} to ${fmtDay(r.to, today)}.`, go: { label: 'See the week', to: 'progress/week' },
    });
  }
  const rank = { urgent: 0, look: 1, todo: 2, good: 3 };
  return out.filter((n) => n.tone === 'urgent' || !d.settings.dismissed[n.id]).sort((a, b) => rank[a.tone] - rank[b.tone]);
}
