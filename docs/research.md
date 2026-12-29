# What exists, what people ask for, and what is missing

Gathered 25 December 2026 from the App Store, Google Play, Trustpilot, public GitHub repositories,
vendor comparison pages, PubMed and FDA documents.

**Limits of this evidence.** Store pages show only three or four written reviews each, so this is a
sample of complaints, not a count of them. Reddit could not be read from here; a few public threads on
glp1forum.com could.
Comparison articles are written by app vendors. Where something below is my inference and not something a
user wrote, it says so.

## The market splits in two

| Kind | Examples | Does well | Leaves out |
|---|---|---|---|
| Peptide and shot trackers | Shotsy (4.8, 36K ratings), Peptide Tracker: Log & Reminder (4.9, 3.4K), Peptide Tracker & Calculator (4.7, 631), PepTracker (4.7, 469), Dose, Regimen, StackTrackr | Doses, sites, reminders, vials, level curves | Training. A 24-app comparison found one that logs workouts |
| GLP-1 fitness apps | Gym Rookie, Strongly, Meteoric (was StayBuilt), FITIV, Myo | Workouts, protein, coaching | Vials, mixing, more than one compound, long-time lifters |
| GLP-1 muscle trackers, new in 2026 | [Lean](https://apps.apple.com/app/id6775967571), [Retain](https://apps.apple.com/app/id6776354574), [Preserve](https://apps.apple.com/app/id6766536655) | Bodyweight against lifts (Lean), an estimated one-rep max per lift (Retain), shots and sessions together | None has enough ratings to show one yet. Lean's muscle graph, history past 7 days and export need Pro at $79.99 a year. Nothing on their pages about which dose a change came with |
| Lifting logs | Hevy (4.9), Strong | Sets, routines, records | Anything about medication, or what losing weight does to the numbers |
| Both in one app | Bodydex (4.8, 16 ratings) | Workouts, food and vials side by side | No feature relating strength to dose is described |
| Open source | Bench (MIT), Peptide Pitstop (AGPL), Peakfade (AGPL) | Careful maths, private, honest about unknown half-lives | No set-by-set lifting log |

So "track doses and workouts in one place" is no longer empty ground. The question nobody was found
answering in full is the one that makes a lifter want both in one place:

> **I am losing weight on this. Am I keeping my strength, and did that change when my dose did?**

## Stated needs, ranked

Ranked by harm if it goes wrong, then how often it came up, then how poorly it is served today.

Lean draws the first half of that. What is different here is the second half: every dose has its own row, the
day a lift left its range is named with what else the log shows around it, the evidence is pairs of sets that
really happened, a drop is never hidden behind an average, and none of it is behind a payment.

### 1. Is it fat or strength I am losing?
- "stagnant with weights since I started Reta", and another who calls strength loss "a lagging indicator for me beyond what I find acceptable" ([glp1forum](https://glp1forum.com/threads/glp-1s-and-muscle-loss-what-the-evidence-actually-shows.16573/), May 2026).
- A reviewer of Strongly started "after losing muscle and struggling to open jars" (App Store, Jul 2026, paraphrased).
- A lifters' guide to tirzepatide names the signals to watch: weight trend, "anchor lift" performance, protein average, and how each dose increase changes them ([Fuel](https://fuelnutrition.app/blog/tirzepatide-and-zepbound-training-nutrition-plan-for-lifters)).
- According to PubMed, lean mass was 25 to 39% of weight lost on incretin drugs across 20 trials, 17.5% with lifestyle change plus resistance training. Lifestyle change alone was 26.2%, no different from the drugs ([DOI](https://doi.org/10.1111/dom.70666)). So the loss comes with losing weight, and training is what moves it.
- According to PubMed, 120 adults on tirzepatide for 40 weeks were split between lifting three times a week and usual activity. Bench press fell 4.09 kg without lifting and rose 4.68 kg with it, at the same weight loss ([DOI](https://doi.org/10.1038/s41591-026-04752-5)). This is the sentence on the first screen.
- Not everyone loses strength: grip rose 4.5 kg over a year on semaglutide in one study ([DOI](https://doi.org/10.1111/dom.70141)), and a review found "no consistent deterioration in strength or function" while still asking for performance to be monitored ([DOI](https://doi.org/10.1111/eci.70155)). That is why the app reports a person's own lifts and never a population's average.

- Numbers from a scan sit in the same conversation: one lifter there posts a table of DEXA results, another works from "InBody scans three months apart" (same thread, May 2026). On another tracker's board, lean mass and scan entry by hand has 21 votes and a separate DEXA request 13 ([Regimen](https://regimen.featurebase.app/p/body-composition-tracking-lean-mass-muscle-bone-density), checked Dec 2026). They are shown beside strength here and never mixed into it.

**Built as:** strength and bodyweight on one chart, both as a percentage of where you started; a headline that names the lifts that dropped even when the rest held; what every lift did on each dose, with a check two weeks after a change; the day a lift dropped, with the four weeks either side; and pairs of real sets, then and now, matched by a lighter body. Waist and scan results sit under it, first against latest, only between scans made the same way.

### 2. Do not let me draw the wrong amount
- The FDA has reports of people drawing 50 units instead of 5, a tenfold overdose, and points to confusion among milligrams, millilitres and units ([FDA](https://www.fda.gov/drugs/human-drug-compounding/fda-alerts-health-care-providers-compounders-and-patients-dosing-errors-associated-compounded)).
- "can't figure out the calculator now- please help" (Dose, Apr 2026). It had been removed: App Store guideline 1.4.2 only allows dosage calculators from manufacturers, hospitals, pharmacies and similar. LynkDose lost its calculator the same way.
- Users ask for a "reverse bac calculator" (PepTracker, Oct 2025) and automatic draws from reconstitution details (Peptide Tracker & Calculator, Sep 2025).

**Built as:** a mixing screen that states the dose four ways at once, draws the syringe, works backwards from the units you want, and stops you when a dose is far from your last one. A web app is not subject to guideline 1.4.2. An App Store version would be.

### 3. Do not lose my history
- "one day all of my data simply vanished — months of dose history, weight tracking, everything gone" (Jabby, Sep).
- "Great app… until you change phones" (GLP-1 Tracker). "i lost all my saved peptide calculations" (SHOTLOG, Nov 2025). Crashed after moving from iPhone to Android (Pep AI, Jul 2026).

**Built as:** data on your device, a one-file backup (with a passphrase if you want one) that opens on any phone, merging instead of overwriting, a nudge when the last backup is old, and no paywall on export.

### 4. A schedule that does what I told it
- "I'm getting tired of my schedule being messed up… Yet come Monday suddenly all 3 are scheduled for today" (Peptide Tracker & Calculator, Sep 2026).
- "edit or plan future schedules", especially when cycling (same app, Sep 2025). "log doses in previous months" (PepTracker, Aug 2025).
- "an option to skip a dose so the day isn't just left as 'incomplete'" (Smart Peptide Tracker, Apr 2026).

**Built as:** dose changes are dated steps, so a new dose never rewrites the past and a future one can be planned; doses can be logged on any date or skipped with a reason.

### 5. Reminders that fire
- "try to edit the reminder times and it never saves it… I get several reminders per day on the same shot" (SHOTLOG, Nov 2025). "I wish the reminder notifications let you set a window" (StackTrackr, Aug 2026).

**Built as:** a calendar file, so the phone's own calendar does the reminding. Doses are a few repeating entries, peptides on the same days and times share one, and it can warn a week before stock runs out. Entries say only "Scheduled item" unless you choose otherwise.

### 6. Train around the shot
- One Strongly reviewer found the fatigue was "really two days later", not the day after, and now plans workouts around it (Jul 2026, paraphrased).

**Built as:** your sessions and side effects lined up by days since the shot, from your own log, silent until there is enough to say something. A session can be marked easy so a planned light day is not read as lost strength.

### 7. Vials that count themselves down
- "an inventory system that tracks vials as they run out" (Dose, Apr 2026). "It would be nice if the open vials were at the top" (Glapp, Jul 2026). "Archived vials don't show up in your history, but they should!" (PeptideJournal, Jan 2026). "It does not remember your last dose amount" (OptiPin, Jan 2026).

**Built as:** each logged dose comes out of the open vial, with a run-out date that follows the schedule. Finished vials stay in the history. Pills, sprays and creams have a picture of their own (asked for by a user, Dec 2026: "a different icon other than a vial for peptides that are pills").

### 8. No subscription trap
- "I was immediately charged $40 for the full year. No trial at all" (GLP-1 Tracker). "the prices for a subscription is very very very high" (Peptide Tracker & Calculator, Jul 2026). "There's no silly monthly subscription just pay one time" (Dose, praise).

**Built as:** no account, no payment, nothing held back.

### 9. Will this get me banned from my sport?
My inference: no app reviewed was seen to answer it, and it matters to strength athletes in tested federations. BPC-157, TB-500, CJC-1295, ipamorelin, sermorelin, tesamorelin and MOTS-c are prohibited. Semaglutide and tirzepatide are monitored, not prohibited ([USADA on the 2027 list](https://www.usada.org/spirit-of-sport/athlete-advisory-2027-prohibited-list/); CJC-1295, sermorelin, tesamorelin and MOTS-c are named in the [WADA list of 2025](https://rm.coe.int/1680b2f847), the last full text that could be read from here).

**Built as:** a sport status on each compound, off unless you say you compete in a tested sport.

### 10. A workout log good enough to be the only one
People will not log the same session twice, so the training half has to hold up next to Hevy and Strong.
- Supersets: 162 votes on another fitness app's board. One asks "to flag a set as a warm-up set or a drop-set and combine multiple exercises as a super-set" ([Bevel](https://bevel.canny.io/feature-requests/p/supersets-for-strength-tracking), Mar 2024 to Sep 2025).
- Rest timer: 346 votes. "I also really miss the haptic feedback and bell sound after my rest time is up" ([Bevel](https://bevel.canny.io/feature-requests/p/rest-timer-between-sets)).
- A timer that lives through a locked phone: 376 votes ([ABC Trainerize](https://ideas.abcfitness.com/forums/940789-client-gym-members-abc-trainerize/suggestions/40093390-cardio-timer-to-continue-when-you-close-the-screen), 2020), and "Send a 'ding' sound when rest period is over even if phone is locked" ([StrongSplit](https://strongsplit.userjot.com/board/p/rest-period-over-notification), Feb 2026). A web app cannot ring a locked phone without a server, so this one keeps the screen on for the rest, says how long ago a missed one ended, and says plainly what it cannot do.
- Notes: "so I can write things like \"keep this weight the same as last time\"" ([WHOOP community](https://www.community.whoop.com/t/feature-request-workout-notes-rest-timer-tap-controls/14641), Apr 2026).
- Doing the same session again: 2,023 votes. "Say on Tuesday I did a upper body work out that I really liked and wanted to do it again on Sunday" ([ABC Trainerize](https://ideas.abcfitness.com/forums/940789-client-gym-members-abc-trainerize/suggestions/44847367-make-it-so-we-can-copy-and-paste-a-workout-we-have), Feb 2022).
- Writing one down afterwards: 117 votes. "Add the ability to log historical strength workouts using reps, weights, & RPE" ([Bevel](https://bevel.canny.io/feature-requests/p/log-historical-strength-workouts), Mar 2024).
- How much work each part of the body got: 101 votes for "volume and frequency per muscle group" (paraphrased, [Bevel](https://feedback.bevel.health/feature-requests/p/expand-strength-progression), Jul 2025), where a merged request asks to keep a history of lifts from before a calorie deficit. "A summary of the volume for the major muscle groups would be amazing" ([Garmin forum](https://forums.garmin.com/apps-software/mobile-apps-web/f/garmin-connect-mobile-andriod/392194/weekly-summary-of-volume-per-muscle-group-per-week)).
- Part credit for the muscles that help: a request to file a lift under several muscles, so that a bench press counts a full set for chest and half for front delts and triceps ([Enode](https://enode.featurebase.app/p/assign-one-or-more-muscle-groups-to-each-exercise-2), Sep 2024, 5 votes, paraphrased). A Jefit user asks "Are indirect sets added to your weekly total", and one who answers counts a bench set as half for triceps in a spreadsheet of their own ([Jefit](https://www.jefit.com/post/138862103/on-the-top-trained-muscle-log), Jun 2026). Few votes, but the ask is exact, and it completes the count above.
- A month at a glance: "Seeing ticks on a calendar is much easier way to do this" and "a month or week view with a activity symbol (or coloured dot) underneath each date" ([Fitbit community](https://community.fitbit.com/t5/Product-Feedback/Exercise-calendar-for-previous-months/m-p/2906899), no date shown). "Calendar view showing which days I trained" and "a simple, visual “What have I actually done?” overview" ([WHOOP community](https://www.community.whoop.com/t/feature-request-a-dedicated-workout-history-overview/15921), Aug 2026).
- Plates for the bar and swapping one exercise for another are my inference: the big lifting logs have them, and leaving would cost people something they use.

**Built as:** last time's weights and reps filled in set by set, warm-up and drop sets, supersets that hold the rest timer until the round is done, a sound and buzz, notes that come back next time, plates for each side, swaps, timed holds, working sets this week for each part of the body beside your own usual week, with half sets for the parts that help kept apart, the last workout again in one tap, a past workout under its own day, and the log as a list or a month with doses and time off marked. An import keeps all of it.

- "Automated Progressive Overload for Workouts" has 784 votes on [Bevel's board](https://feedback.bevel.health/feature-requests/p/automated-progressive-overload-for-workouts), where it is planned and not yet built (read 25 Dec 2026). One comment wants to review a change before it is made (Aug 2026), another warns that adding without end brings fatigue and injury (Nov 2026).
- "Provide weekly and monthly summaries showing which exercises and muscle groups are improving the most" ([Bevel](https://feedback.bevel.health/feature-requests/p/progressive-overload-graph), Nov 2026, 6 votes: thin, and cheap to serve from what is already here).

**Also built:** a rule for adding weight that the lifter writes for each lift, offered and never applied by itself, quiet after time off; and a look back at each finished week, with no score and no streak. The week starts on the day the person picks (asked for by a user who trains six days on and one off, Dec 2026).

### 11. What happens when I stop, or take a break
- Someone off and on it "for surgery, dr stuff" had "gained a little back" ([glp1forum](https://glp1forum.com/threads/tirzepatide-possibilities.18715/), Jun 2026).

- A trip or an injury should not leave the log behind: 50 votes, "Have the ability to pause or restart a program yourself without going through the trainer in case of a vacation or injury" ([ABC Trainerize](https://ideas.abcfitness.com/forums/940789-client-gym-members-abc-trainerize/suggestions/42348535-ability-to-restart-pause-or-push-back-workouts-or), Jan 2021 to Dec 2025).
- Another 50 votes for a way to say an injury or an illness happened. One asks for days to be marked injured so that missed workouts are not read as skipping. Another stopped using the app after a week of illness, when it still held them to their old level ([Calistree](https://calistree.canny.io/requests/p/reset-progress-injury-tracking), Jul 2024 to Nov 2026).
- "I wish there was a way to hit \"Pause\" on your counting so you can focus on getting healthy" ([Fitbit community](https://community.fitbit.com/t5/Product-Feedback/Recovery-Injured-Sick-mode-or-required-rest/idi-p/157081/page/9)).
- Listing the doses that fall in a trip is my inference, from how much is written about packing them.

**Built as:** time off, for a trip, an illness, an injury or a rest. What is lifted in it does not count, an injury can set aside only the lifts it touches, and nobody is warned about a drop in their first two weeks back. Also: stopping asks for the last day, then the peptide gets one more row, the time since, held against the last two weeks on it. Weeks without training keep the last results on screen, with their date.

### 12. My own side effects, and the ones the list forgot
- "I really like how I am able to add my own side effects" (Shotsy). A place to note injection sites and "side effects or results" (PepTracker, Aug 2025).
- Burning, tingling or sore skin is missing from most lists. New Zealand's regulator describes it with semaglutide and tirzepatide, and asks prescribers to consider the drug as a cause ([Medsafe](https://medsafe.govt.nz/Profs/PUArticles/March2026/GLP-1-receptor-agonists-altered-skin-sensations.html), Mar 2026).
- "if the increased resting heart rate thing is an issue for you" ([glp1forum](https://glp1forum.com/threads/tirzepatide-possibilities.18715/), Jun 2026).
- Under-eating is the one athletes raise about training: people on tirzepatide who ride describe having to eat on purpose to finish a session ([TrainerRoad forum](https://www.trainerroad.com/forum/t/trainerroad-tirzepatide-n-1/100421?page=5), 2026), and [Outside](https://www.outsideonline.com/health/nutrition/how-to-fuel-hiking-on-glp-1/) covers it for hikers (Dec 2026). That it matters as much to lifters is my inference.

**Built as:** a chip for a day you ate very little, a chip for skin, chips you name yourself, a tick on a dose when the spot reacted (counted by place and by vial), and a resting pulse that shows up beside each dose. No verdict on any of them.

### 13. I do not live in a gym
- One forum member's lifts "aren't in the gym" (May 2026); the Strongly reviewer above noticed it at a jar.

**Built as:** bodyweight lifts and holds that count, and two tests anyone can repeat at home: chair stands in 30 seconds, as the CDC's STEADI kit describes them, and a grip meter reading. Your first against your latest, with no grade.

### 14. I already have a log somewhere else
My inference, from how many reviews are about lost history: the largest shot tracker exports a CSV, and nobody types in a year of doses twice.

- Weight often sits in the phone's health store already. People ask neighbouring open-source trackers for that link ([OpenNutriTracker](https://github.com/simonoppowa/OpenNutriTracker/issues/1639)), and the native shot trackers sell it. A web app cannot read that store, but it can read the file the Health app exports.

**Also built:** weight, resting pulse, protein and waist from an Apple Health export, read on the device as a stream. Everything else in the file is passed over.

**Built as:** import of any list with a date, a name and an amount. The steps and the rhythm are read from what was taken, shown before anything is saved, and a rhythm that is not there is not made up. A number with no mg, mcg or IU is refused.

**From three more apps**, asked for by the owner on 26 Dec 2026 after trying it:
- Agon: its full backup (JSON), or its Excel export.
- Project Phoenix: its backup (JSON), its workout history list and the list it writes for Strong. The layouts were read from [its public source](https://github.com/9thLevelSoftware/Project-Phoenix-MP) on 26 Dec 2026. Facts about the format only: its licence does not allow its code here.
- PepPedia: its [store page](https://apps.apple.com/us/app/peppedia/id6755275369) says Pro exports to CSV, and nothing public shows the columns. So any list whose columns are not known asks which is the date, the name, the amount and the unit.

**Garmin, asked for by the owner on 26 Dec 2026.** Checked the same day:
- Garmin's Personal API is for one person's own data and [not for commercial apps with many users](https://developer.garmin.com/gc-developer-program/personal/personal-faq/). Its key may not be shared with a third party, as [one self-hosted project quotes the terms](https://github.com/fiddur/aurboda/issues/1627). So it is only offered through a copy the person hosts.
- A page on https may read a plain http address at home only in some browsers and [after a prompt](https://developer.chrome.com/blog/local-network-access), and never away from home. So InfluxDB is read through that same copy too.
- Why sleep stands beside a drop: across 25 studies, strength the day after lost sleep was 2.85% lower on average (95% CI 1.23 to 4.47, [2022 meta-analysis](https://pmc.ncbi.nlm.nih.gov/articles/PMC9584849/)). It is one more thing that can move a lift and is not the dose.

**The text for an AI**, also the owner's decision: no AI inside the app, and one button that copies a summary. Built with rules on top, because a model asked about peptides will otherwise offer a dose.

**Also built:** Excel files, a zip of lists, and on Android sharing a file from another app straight into this one.

### 15. Put the part I use first
- "the ability to rearrange sections as desired" ([Shotsy review](https://apps.apple.com/us/app/shotsy-glp-1-tracker/id6499510249?see-all=reviews), 2025). "would like a drop down and hide feature so I can see the cycle higher up" ([Glapp, Trustpilot](https://www.trustpilot.com/review/glapp.io), Sep 2026). Two people, so it is kept small.

**Built as:** the parts of Today can be moved and hidden, from the foot of the page or under You. The chart moves but does not hide, and warnings always show.

## Asked for, and deliberately left out
- **Food and calorie logging** (Glapp, PepTracker reviewers). Done well by others, and it would swamp the daily routine. Protein is one number a day here.
- **Interaction checking** (Dose, Apr 2026). Most of these compounds have no human interaction data. A clean result would be false comfort.
- **Dose suggestions and AI coaching.** The app records what you and your prescriber decided.
- **Buying, sourcing and vendor ratings.**
- **A sync service for everyone.** It would mean one server holding many people's drug history. Merging a backup file covers a new phone.

## Asked for once people used it
- **One log on the phone and the computer** (first user, 26 December 2026): doses are ticked on the phone, workouts are typed at a computer, so a log that lives on one of them is always missing half.

**Built as:** sync for people who host their own copy, off until they turn it on, with the log locked before it leaves the device. For everyone else, one scan of a QR code matches two devices up directly, with no log on any server (first user, 28 December 2026). The workout screen takes a whole session from the keyboard.
- **A tracker before a workout app** (first user, 26 December 2026): someone who already logs in a lifting app, or at a desk afterwards, has no use for a timer. No source was found that asks lifters this directly, so this is one person's need and a judgment, not a consensus.

**Built as:** one question before the log begins, on where workouts are written down. It puts importing, live logging or a quick entry first, and takes nothing away.
- **Progress in slices of time** (first user, 26 December 2026): a page that only speaks of the time since the start cannot say how the last month went.

**Built as:** four weeks, three months, the dose you are on, or all of it, with the comparison spelled out under the choice.
- **Less at once on a phone** (first user, 26 December 2026): the desktop page is liked as it is, the phone page is "a bit too much".

**Built as:** on a phone, ticked doses, the longer reading of the chart and the cards under "Worth knowing" fold to one line each. Warnings stay open.
- **Sets under the right part of the body** (first user, 26 December 2026): a log brought from another app had 84 of 100 weekly sets under "Other".

**Built as:** the part is read from the lift's name or from the app it came from, and what is still unclear is listed for the person to choose, never guessed.
- **Lifts done against the clock** (first user, 26 December 2026): with one heavy kettlebell and nothing heavier to go to, swings are done in sets inside 20 minutes, and the aim each week is to beat last week's total. Judged by the best set, a better week read as a loss.

**Built as:** swings, and any lift the person switches over, are scored by every working rep of the session against sessions at the same weight in about the same time. They stay out of the strength line.
- **The work behind the strength** (first user, 26 December 2026): the best set can stand still while the work under it grows, and that work is a foundation for later.

**Built as:** each lift's weekly volume against its start, beside its strength and never mixed into it. Deloads and time off do not count as a drop.
