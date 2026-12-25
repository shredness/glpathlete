# What exists, what people ask for, and what is missing

Gathered 25 December 2026 from the App Store, Google Play, Trustpilot, public GitHub repositories,
vendor comparison pages, PubMed and FDA documents.

**Limits of this evidence.** Store pages show only three or four written reviews each, so this is a
sample of complaints, not a count of them. Reddit and the lifting forums could not be read from here.
Comparison articles are written by app vendors. Where something below is my inference and not something a
user wrote, it says so.

## The market splits in two

| Kind | Examples | Does well | Leaves out |
|---|---|---|---|
| Peptide and shot trackers | Shotsy (4.8, 36K ratings), Peptide Tracker: Log & Reminder (4.9, 3.4K), Peptide Tracker & Calculator (4.7, 631), PepTracker (4.7, 469), Dose, Regimen, StackTrackr | Doses, sites, reminders, vials, level curves | Training. A 24-app comparison found one that logs workouts |
| GLP-1 fitness apps | Gym Rookie, Strongly, Meteoric (was StayBuilt), FITIV, Myo | Workouts, protein, coaching | Vials, mixing, more than one compound, long-time lifters |
| Lifting logs | Hevy (4.9), Strong | Sets, routines, records | Anything about medication, or what losing weight does to the numbers |
| Both in one app | Bodydex (4.8, 16 ratings) | Workouts, food and vials side by side | No feature relating strength to dose is described |
| Open source | Bench (MIT), Peptide Pitstop (AGPL), Peakfade (AGPL) | Careful maths, private, honest about unknown half-lives | No set-by-set lifting log |

So "track doses and workouts in one place" is no longer empty ground. The question nobody was found
answering is the one that makes a lifter want both in one place:

> **I am losing weight on this. Am I keeping my strength, and did that change when my dose did?**

## Stated needs, ranked

Ranked by harm if it goes wrong, then how often it came up, then how poorly it is served today.

### 1. Is it fat or strength I am losing?
- A reviewer of Strongly started "after losing muscle and struggling to open jars" (App Store, Jul 2026, paraphrased).
- A lifters' guide to tirzepatide names the signals to watch: weight trend, "anchor lift" performance, protein average, and how each dose increase changes them ([Fuel](https://fuelnutrition.app/blog/tirzepatide-and-zepbound-training-nutrition-plan-for-lifters)).
- According to PubMed, lean mass was 25 to 39% of weight lost on incretin drugs across 20 trials, and 17.5% with lifestyle change plus resistance training ([DOI](https://doi.org/10.1111/dom.70666)). Reviews ask for monitoring of performance as well as body composition ([DOI](https://doi.org/10.1111/eci.70155)).

**Built as:** strength and bodyweight on one chart, both as a percentage of where you started; a headline that names the lifts that dropped even when the rest held; what every lift did on each dose, with a check two weeks after a change; and pairs of real sets, then and now, matched by a lighter body.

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

**Built as:** a calendar file, so the phone's own calendar does the reminding. Entries say only "Scheduled item" unless you choose otherwise.

### 6. Train around the shot
- One Strongly reviewer found the fatigue was "really two days later", not the day after, and now plans workouts around it (Jul 2026, paraphrased).

**Built as:** your sessions and side effects lined up by days since the shot, from your own log, silent until there is enough to say something. A session can be marked easy so a planned light day is not read as lost strength.

### 7. Vials that count themselves down
- "an inventory system that tracks vials as they run out" (Dose, Apr 2026). "It would be nice if the open vials were at the top" (Glapp, Jul 2026). "Archived vials don't show up in your history, but they should!" (PeptideJournal, Jan 2026). "It does not remember your last dose amount" (OptiPin, Jan 2026).

**Built as:** each logged dose comes out of the open vial, with a run-out date that follows the schedule. Finished vials stay in the history.

### 8. No subscription trap
- "I was immediately charged $40 for the full year. No trial at all" (GLP-1 Tracker). "the prices for a subscription is very very very high" (Peptide Tracker & Calculator, Jul 2026). "There's no silly monthly subscription just pay one time" (Dose, praise).

**Built as:** no account, no payment, nothing held back.

### 9. Will this get me banned from my sport?
My inference: no app reviewed was seen to answer it, and it matters to strength athletes in tested federations. BPC-157, TB-500, CJC-1295, ipamorelin, sermorelin, tesamorelin and MOTS-c are prohibited. Semaglutide and tirzepatide are monitored, not prohibited ([USADA, 2027 list](https://www.usada.org/spirit-of-sport/athlete-advisory-2027-prohibited-list/)).

**Built as:** a sport status on each compound, off unless you say you compete in a tested sport.

### 10. A workout log good enough to be the only one
People will not log the same session twice, so the training half has to hold up next to Hevy and Strong.
- Supersets: 162 votes on another fitness app's board. One asks "to flag a set as a warm-up set or a drop-set and combine multiple exercises as a super-set" ([Bevel](https://bevel.canny.io/feature-requests/p/supersets-for-strength-tracking), Mar 2024 to Sep 2025).
- Rest timer: 346 votes. "I also really miss the haptic feedback and bell sound after my rest time is up" ([Bevel](https://bevel.canny.io/feature-requests/p/rest-timer-between-sets)).
- Notes: "so I can write things like \"keep this weight the same as last time\"" ([WHOOP community](https://www.community.whoop.com/t/feature-request-workout-notes-rest-timer-tap-controls/14641), Apr 2026).
- Plates for the bar and swapping one exercise for another are my inference: the big lifting logs have them, and leaving would cost people something they use.

**Built as:** last time's weights and reps filled in set by set, warm-up and drop sets, supersets that hold the rest timer until the round is done, a sound and buzz, notes that come back next time, plates for each side, swaps, and timed holds. An import keeps all of it.

## Asked for, and deliberately left out
- **Food and calorie logging** (Glapp, PepTracker reviewers). Done well by others, and it would swamp the daily routine. Protein is one number a day here.
- **Interaction checking** (Dose, Apr 2026). Most of these compounds have no human interaction data. A clean result would be false comfort.
- **Dose suggestions and AI coaching.** The app records what you and your prescriber decided.
- **Buying, sourcing and vendor ratings.**
- **Automatic sync between devices.** It needs a server that holds people's drug history. Merging a backup file covers a new phone. This is the first thing to revisit if people ask.
