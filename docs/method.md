# How it works things out

The app shows the same rules under You, How it works things out. The code is the last word:
`src/core/strength.ts`, `insight.ts`, `levels.ts`, `mix.ts`, `schedule.ts`, `notices.ts`.

## Strength
| Rule | Value | Why |
|---|---|---|
| Set to one-rep max | weight × (1 + reps ÷ 30), reps left in the tank added to reps | Planned loads are often short of failure. Without them, an easy block reads as weakness |
| Only some sessions have reps left | Compared both ways, the smaller change is shown | A blank box must never read as a loss or a gain |
| Longest set used | Reps past 15 count as 15 | Estimates from longer sets are guesses |
| Start | Best from 20 days before to 7 after your start day, at least two sessions | As long as the recent window: the best of a longer window is higher by luck |
| A lift trained seldom | With fewer than two sessions in that window, its last three from 60 days before to 7 after | Otherwise its loss at the start would go unseen |
| A split begun with the first dose | A lift whose first two sessions fall within 14 and 28 days of the start day counts as one you started with | With two or three workouts in rotation, the second half first comes round a week in |
| A lift added later | Starts from its own first two sessions | |
| Now | Best of the four weeks up to the last hard session of that lift | One bad day is not a trend, and a week without training must not lift the average |
| Same weight | Between two sets at the same weight, with reps left counted, the reps decide, past 15 too | 24 reps at a weight you did 20 with is better, whatever a formula stops counting |
| How long a workout took | Counted from when it was begun, not read off two clocks. One left open for over 12 hours has no length, and one written down later has none | Midnight and a time change upset the clocks |
| Coming back | After a gap of 28 days or more in training, no headline until half of the lifts trained in the last 91 days have been done twice again. Today says how many are ready | Two lifts out of six are not a headline |
| Equal counts | Both sides are read as the expected best of the same number of sessions | The best of ten beats the best of three by luck |
| Rep scheme changed | A move of four reps or more needs a change of 10% before it counts, in every comparison here | The formula drifts across rep ranges |
| Same reps at a lower bodyweight | Shown as strength for your size, not as new strength | Pull-ups get easier as you get lighter |
| Holding | Within 3%, judged on the rounded figure shown | Ordinary day-to-day movement |
| Proof | Matching the old best set outright is never "below" | A formula does not overrule a lift that happened |
| "Under your start" | Needs two recent sessions | |
| Headline | Median of the lifts that go back to the start; newer lifts only when none do, and it says so | One lift cannot sink or carry it |
| Lifts down | Named in the headline when at least two are under their start and they are a quarter of the lifts, or three, or when one main lift is 8% down | A middle result can hide a bench that fell 15% |
| Then and now | The best set of your start weeks beside a later set of at least the same weight and reps, at 2% less bodyweight or lower. Each needs a weigh-in within a week of it | Both sets happened. Nothing is estimated |
| Best ever | Beats every earlier session after at least three, or is heavier than any set before it | |
| Swings and lifts against the clock | Scored by total reps, never in the strength line. See "Total reps" below | A swing has no one-rep max |
| Long blocks of any lift | A set of more than 15 reps in a session of it that says it took over 3 minutes is left out of strength | 80 reps in ten minutes is work, not a one-rep max |
| Holds | Seconds only, never in the strength line | There is no one-rep max to a plank |
| Early warning | Last two hard sessions 5% under the median of the four weeks before, on at least two lifts and a third of those trained. One notch lighter for the same reps (2.5 kg) does not count | The best of 28 days hides a slide for weeks, and the smallest step on a stack or dumbbell rack is over 5% on small lifts |
| Coming down | One main lift lower three hard sessions running, 5% or more in all, is said on Today. The same lift going up and down is not. Where one workout is heavy and another light, each is also followed on its own | The other rules wait for two lifts or four weeks, and people want to know about a squat before that |
| Stepped down | One main lift whose last three to nine hard sessions are all 8% or more under the median of the five weeks before is named, with both sets | The best of 28 days keeps the older set for four weeks, and a level line after a step never counts as coming down |
| After a workout | Each lift against last time, and against its start when it is 4% or more under it. A first-ever weight says so whatever the formula makes of it | Losing 1% a week reads as held every single week |
| Nothing beaten | If every set of the last 28 days is at or under the best of the start, the lift is never "up", whatever the formula says | Evening out the number of sessions must not turn a fall into a gain |
| Tried and missed | Kept in the log with no reps, never counted | |
| No weight typed | A set of a weighted lift with no weight is kept and not counted | It is a gap in the log, not a lift of nothing |
| When it changed | For a lift under its start: the last hard session in its holding range, the first of the unbroken run under it (two or more), and the four weeks either side: weight, protein, sessions of that lift, days with stronger side effects. In range is judged against the middle of the start sessions, not the best of them, so an ordinary day is not dated as the turn. A dose step in the two weeks before is named. Timing, not proof | People ask what was going on |
| Weeks off | With no session in 28 days, Progress shows the results as they stood on the last day trained, with that date | A break does not erase what was true before it |
| Last time | The same workout, if it was done in the last three weeks. Otherwise the last hard session of that lift anywhere. The numbers filled in come from the same place | A light Friday is not a fall from a heavy Monday, and a poor Monday is not a rise over Friday |
| Longer sets | At one weight with more than 15 reps, the reps are compared directly, with the bodyweight that was under them, and need a change of 10% | The formula stops counting at 15, the lifter does not |
| Same help, lighter body | On an assisted or bodyweight lift, sets are weighed as if done at the heavier of the two bodyweights before a fall is called. The same weight and reps is held, and close to it is "about the same, lighter body" | Losing weight changes the arithmetic, not the lift |
| Two workouts in a day | Kept in the order they were started | The evening one is set against the morning one |
| Bodyweight lifts | Load is bodyweight × a share + what was added, less any help | Otherwise losing weight looks like getting stronger at pull-ups |

It measures strength in logged lifts. It does not measure muscle, and never says it does.

### Time off
A trip, an illness, an injury or a rest, from its first day to its last, or still going on. Sets logged in it are kept and treated as easy
sessions. An injury can name lifts, and then only those are set aside. After a break of five days or more, warnings about a drop
(two sessions down, three running, under the start) wait 14 days from its last day. Progress and each lift's page still show the
numbers as they are: only the alarm waits. Where a break falls in the weeks compared for a dose, or in the week before
them, that row gets no strength figure and names no lift, on Progress and in the report. A set-aside lift opens its next session with its own latest numbers and
gets no verdict. If a break has no last day and the log shows training on two of the last ten days, Today asks whether it
ended on the first session after the longest gap. Time off does not touch the dose plan. The sheet lists the planned doses in those days.
The usual week in "Sets this week" is worked out for each body part, without the weeks one of its lifts was set aside.
Strength falls with time off, and more the longer it lasts ([meta-analysis of 103 studies, 2013](https://doi.org/10.1111/sms.12047)).

### Before the first dose
Where there is a log from before the start, the chart on Today also shows up to 12 weeks of it, on the same scale (100% is the
start), so a line that was already rising or falling is not mistaken for something that came with the dose.

### Going up in weight
More weight for fewer reps than last time is not called a fall while the estimate is less than 8% lower. It reads "more weight",
because the reps are the price of the step and the formula is no finer than that. Past 8% it is "under last time".

### A look back at a week
Seven days from the day the person's week starts on. Each lift's best of that week against its sessions of the four weeks before, at least two of them: within 3% is
held, up to 8% under is "a little under", and more is lower. A personal best is a set over everything before it, after three earlier
sessions. The weight change needs a weigh-in within four days of both ends. There is no score and no streak.

### From an Apple Health export
Weight is the first reading of a day. Resting pulse is the last. Protein is added up within one app and never across two, and the
larger total counts, because two apps often hold the same meals. A day that was typed by hand keeps what was typed.

### From your own Garmin data
Four numbers a day: weight, resting pulse, hours slept and overnight HRV. Weight is the first reading of a day. The pulse of today is left out
until the day is over. With a nap and a night on one day, the longer one is the night. Days are the ones on your phone's clock.
They only fill empty places: what was typed stays, and what was taken out by hand is not put back.
It reads when the app is opened, every three hours at most. The first read reaches four weeks before your start, and two years at most.

Sleep, pulse and HRV are averaged over each dose from five days or more, and sleep stands in the table beside a lift that dropped.
They never change a strength result, and no value is called good or bad.

### The summary for an AI
The text is this app's own results in words, with four rules on top: use only this, timing is not cause, no doses, no flattery.
An AI may still ignore them. Your notes are left out, and the whole text is on screen before it is copied.

### From other apps
- **Project Phoenix** keeps each set on its own and gives the weight on one cable. Sets with 45 minutes or less between them are one
  workout, and the weight is multiplied by the cables used, two where the file does not say. Warm-up reps are left out. An Echo set
  has no set weight, only the highest force measured, so it goes under a lift of its own ("Bench press (Echo)") and is never compared with the other kind.
- **Agon** stores the whole load. A bar comes in whole, a pair of dumbbells as one of them, and a bodyweight lift as what was added to the
  body or taken off it. Supplements stay behind.
- **Agon's plans** (`src/core/agonstack.ts`) are due here on the days Agon has them due; a test compares the two rules over 400 invented plans. Days on and off, and every so many days, are counted from Agon's own dates (`cycle.from` and `from` in a schedule). An end date there is the first day without a dose. Rows of one family or one name are steps of one plan, with a pause between runs; rows that run at the same time stay separate plans, unless they only share out the days of the week. Within a row, a dose logged twice in a row that is over 5% from the planned one is a step of its own. Nothing before the first logged dose counts as missed.
- **Agon's stock**: what is left over the size of one is the number of vials, and the remainder is the open one, opened on the day the doses logged from it add up to what is gone. Capsules use the strength on the item, and sprays the planned dose over the sprays it takes. An item in mg whose dose is 500 times the plan is read as mcg, and the person is told. An item with no plan is kept as something taken when needed.
- **Importing an Agon backup again** replaces what the last import brought and nobody has changed since (it still has that import's time on it). A plan, dose or vial changed or used here stays.
- A plan written down in the file beats one worked out from the doses. A plan with no doses starts today, in step with its days on and off, so
  nothing before it counts as missed. A vial comes with what is left in it and no use-within date, because the file has none.
- Apart from an Agon backup that corrects an earlier one, what is already here is never changed by any of this, and the same file twice adds nothing.

A lift with more on the bar than ever before that week is shown as that, whatever the estimate says.

### Your rule for adding weight
Off until someone writes one for a lift: from, to, and the step. When every working set at the heaviest weight of the last session
reached the top reps, the next session offers that weight plus the step at the bottom reps, one tap to use. Until then it says how
many sets got there. A missed set counts as one that did not. Lighter back-off sets stay as they are, and a day done wholly under the bottom
reps is not judged. It says nothing after an easy session, more than 21 days later, in time off or in the two weeks after it, and
it never offers less weight. The app suggests no numbers of its own.


## Total reps
For kettlebell swings, and any lift the person switches to it. Code: `src/core/totals.ts`. The weight often cannot go up, so progress is more reps in the same time.

| Rule | Value | Why |
|---|---|---|
| Score | Every working rep of the session at one weight, added up. With several weights, the one most reps were done at | People try to beat last week's total, not one set |
| Compared with | Sessions at the same weight, in about the same time (within 15%) where both say how long, and never one long set against several | 200 in 20 minutes and 200 in 13 are different work |
| Time | What the workout says for all its sets, or the usual time set on the lift. Otherwise unknown, and shown as nothing | A guessed time would make a guessed result |
| Start and now | The start window, the four weeks and the even counting used for strength. If the way it is done changed since, it is measured from its first two sessions done this way, with the date | |
| Agon | Only blocks over 3 minutes bring their time. Shorter ones do not | Agon fills in a length when none is typed |
| Agon deloads | Workouts inside a Deload phase come in as easy sessions named Deload. They stay on every chart as open dots and in every list, and are left out of the comparisons of strength, totals and volume. Importing again marks the ones already here, except where easy was taken off by hand | A planned light week is not a loss |


## Volume
Beside strength, never part of it. Code: `src/core/work.ts`.

| Rule | Value | Why |
|---|---|---|
| Volume | Weight × reps of every working set. For lifts where the body is the load, reps only | A lighter body would read as less work |
| A week of it | From one session of the lift to the next: the work done, over the days that passed, as an average over six weeks | A lift that comes round every nine days falls twice in one calendar week and not in another |
| Now and start | The last 42 days, against 28 days before the start day to 13 after. At least two such turns over 14 days on each side | One week says little |
| Lift begun later | Against its own first six weeks | |
| Level | Within 10% | Training differs that much on its own |
| Uneven | A change of over 10% that is less than 1.64 standard errors of the two averages is called neither up nor down | With a heavy day and a light day in turn, a few sessions are a poor measure |
| Deloads and easy sessions | On the chart as open dots, each deload with its own weekly figure, and never in the average or the verdict | Someone who plans them wants to see how far each one dips |
| Left out | Across three or more days off, 10 days without any workout, or after a session with a weight missing. The days since the last session | A deload or a gap in the log is not less training |
| What is said | What happened to both, and that in studies more weekly sets went with somewhat larger strength gains on average ([Ralston and others, 2017](https://doi.org/10.1007/s40279-017-0762-7), found through PubMed: effect size 0.18 for high against low, nine studies, checked 26 December 2026) | It is no forecast for one person, and no advice to do more |

## Days after the shot
Each lift is compared with the same lift on **other** days after a shot, within 17 days either way. A fixed split
puts the same lift on the same day every week, so there is nothing to compare, and the app says that instead of
drawing a bar. Six sessions per day before it shows anything. A flat day is named only when the gap is at
least 2% and more than four times the scatter: with seven days to pick from, one always looks worst by chance.

## Strength on each dose
The last two weeks on a step against the two weeks before it, for lifts done at least twice in both. The figure is
the middle of at least two lifts. A single lift is named when it fell 8% or more, with a note if it was already
falling in the two weeks before that. In simulation, with sets that vary by 2.5% from
day to day, a steady lifter had some lift named on at least one row one time in three at 5%, and in about 2 of 100 at 8%.
A bodyweight lift is not named when the reps stayed and only the body got lighter. While a dose is under four weeks old its row reads "first two weeks", and the
same comparison shows on Today with a line on the lifts it could not check. It is settled after two weeks and not read again until
four, since looking every day finds something sooner or later. A planned dose begins on
the day it was first taken: a rise that was skipped has not happened. If lifting began with the first dose, that dose is
compared with its own first two weeks. After stopping there is one more row, held against the last two weeks on it.
That row ends when another incretin drug begins. A pause of two weeks or more is a row of its own, and the dose after it starts afresh.
A lift that went under its starting range for good (the rule under "When it changed") is named on the dose it happened on, with
the day. The week after a dose change, Today sums up the dose just left, if it lasted three weeks or more.
The weight change on a dose comes only from weigh-ins made on it, give or take three days, and needs two at least six days apart. Where the last one is more than ten days before the dose ended, the row says up to which day. Resting pulse is the plain average of five or more readings on that dose. It says what happened, and never that the dose did it.

## Doses
- A dose change is a dated step. Adding one never changes what came before it.
- Volume is dose ÷ vial amount × water. mg and mcg convert. IU never converts to either.
- It stops and asks when a dose is five times the last one or the planned one, more than the vial holds, or more than the syringe holds.
- It draws from the vial that covers the whole dose, or splits a dose over two and says how much from each.
- Late and early are counted in hours, from the label's own limits where it has them. Late limits are for weekly shots
  only, because that is what the labels cover. Each dose keeps its time zone, so a flight does not shorten the gap, and "last taken" is shown by the clock where you are.
- Two entries for the same compound, taken the same way, are one drug: a dose of either counts for both.
- A pen that holds one dose serves only that dose. Two 2.5 mg pens are never offered as 5 mg.
- For a ready-made liquid it asks whether the label gives mg in each mL or in the whole vial, never assumes it, and says both back.
- Label rules on gaps, late doses and restarting only apply to the way of taking it that the label is about. A shot-only drug taken as a tablet gets none.
- Doses filled in when a plan was set up are counted apart from doses logged one by one.
- The number of units your pharmacy gave can be typed in as a check. If it differs, the app says not to draw.
- It warns when two doses are closer than the drug's label allows, when a jump is far larger than your last step, and
  when two incretin drugs run at once. It names the reason, never a number to take instead.
- Above the largest dose given in trials or on a label, with some room (semaglutide 7.5 mg and tirzepatide 15.5 mg by injection, retatrutide 15 mg), it
  stops and asks whether the number was units. Tablets run far higher, so the limit goes by how it is taken. A drug sold as both asks which one it is, and quotes that one's label.
- "2,500" is refused, because it is 2.5 in one country and 2500 in another.
- A dose can finish one vial and start the next, and comes off both. A pause leaves the plan as it was.
- A step that begins inside a pause is due from its own day. If it runs in cycles, the pause goes on after its first days on.
- Correcting a step's start day moves the end of the pause before it, and any days on and off counted from the old day.
- Supply counts a mixed vial only up to its discard date, 28 days unless you set another.
- Late-dose text is quoted from a label, or there is none. Unknown stays unknown.

- A planned step of 2.5 times the last dose or more gets a caution. 72 hours between weekly shots, missed by less than two, is a caution and not a stop. Semaglutide has 48 hours, from the Ozempic label.
- After a gap in daily liraglutide of more than three days, the label's line about restarting is quoted. Tesamorelin is kept seven days once mixed.
- A weekly shot moved to another day takes the place of the one planned just before it, unless you ask to keep both. Two that land closer than the label's limit are named before the plan is saved.
- A vial past its date is not picked while a sealed one waits. Water is filled in from the last vial only when that vial held the same amount.
- Stopping asks for the last day, and starts from the last logged dose. Nothing after it is planned or counted as missed.
- A spot that reacted is ticked on the dose, and counted by place and by vial. No cause is given.

## Bringing in old doses
Any list with a date, a name and an amount. The unit must be there as mg, mcg or IU: a bare number or "10 units" is
refused. An amount taken twice or more in a row is a step, a single odd one is just a dose. The rhythm is the middle gap
between doses, if at least six in ten gaps agree; twice a day and set weekdays are recognised; a different amount in the morning and at night is not made into one; otherwise it is "as needed" and nothing is planned.
Times with a zone are read as your local time. If that peptide is already in the plan, the doses join it and the plan stays as you set it, with a
pause between an old stretch and today's. Similar names stay apart: CJC with and without DAC, HGH and its fragment, and mixes. A list that ends
more than two gaps, and more than two weeks, before today is marked as stopped. A dose already here, within an hour, or on the day when the
file has no time, is left out. No vial is charged.

## Estimated level
One compartment, first-order absorption and elimination, from a label or a human study. No curve under 12 hours of
half-life, and none at all where no human figure is published. Shown as a share of the highest point, never as a
concentration.

## Bodyweight
At each weigh-in, a straight line through the readings around it. A reading two weeks away counts a third as much as one that day, and
the slope is held back while there are only a few days to read it from. A plain running average trails a falling weight by about a week: in a test
of ten weeks it showed 12 lb of a 14.6 lb loss, and gave part of one dose's loss to the next. One heavy morning after a steady month moves the line by less than a quarter of it. The weekly rate is a straight line through five weeks, from four weigh-ins or more. Where the
first weigh-in came after the start day, weight is measured from it and the screen says so.

## Body measurements
First and latest waist, body fat and lean mass, exactly as entered. A scan or scale is only set against an earlier one made the
same way, because two machines can differ by more than a body has changed. Lean mass holds water and organs too, so it is never called muscle, and none of
these touch the strength line. A reading over 150 kg, or over your bodyweight, is refused. From a CSV a value outside a human
range is left out and the weight is kept.

## The order of peptides
What is running comes first, by its next dose. Then what is upcoming, by the day it starts or resumes: a plan that has not begun, and one in its days off when those are seven or more.
Shorter time off, such as weekends, is part of a running plan. What is over comes last, the latest first. The same order is used on Peptides, where a peptide is picked on Progress, in the report and in
the summary for an AI. Today goes by the hour a dose is due.

Each one says three things, in the order they are asked: the next dose, the last day on of its cycle, and the last dose that what is in stock covers. Stock that passes its date first is said to expire. A cycle here has seven or more days off, so
weekends off do not count as one. The end takes dose changes and a planned stop into account. A plan with a last day and no cycle says when the plan ends, one that goes on says neither, and one in its days off
shows the end of the cycle it goes into next.

## The picture beside a peptide
A vial, a pen, a pill bottle, a spray bottle or a jar, by how it is taken, filled to what is left. Something counted in capsules is a pill bottle even when an import left its plan on injection,
and is then never asked to be mixed. Capsules are drawn in tenths, rounded up, so the bottle is only empty when it is. An outline with a broken line means nothing was added yet.

## When the log will not open
A log that cannot be read is never taken for an empty one, and nothing is written until it has been read. After five seconds the app says it is still opening. It drops a
connection that stays silent, tries again on a new one, reads entry by entry where a whole store will not come, and opens by itself when it can. The screen gives the browser's own reason
and offers a copy of all that can be read.

## Sets this week
Working sets since the day the week starts on, by the part of the body each lift is filed under. Those are the direct sets, and they stand in front.
"With help" is the direct sets plus half a set for each part a lift also works: a bench press is one set for chest and half for triceps and shoulders. The bar is solid
for direct sets and an outline for the help, and the mark for the usual week is of direct sets.
Warm-ups, misses and drop sets do not count, easy sessions do. The mark is the average of the last four full weeks, leaving out weeks with three days or more of time
off and the week the log began in. The week starts on Monday unless the person picks another day under You; past weeks, the look back and the log follow it, and dose days never do. It needs two such weeks. There is no target: how many sets are enough is not something a log can know.

A lift that came from another app is filed where the person puts it, else where that app says (Agon's first muscle), else where its name says. The name is read each time and not saved,
so a better reading reaches lifts already in the log. A name that could mean two parts ("kettlebell press", "pullover", "squat to row") is left under Other and the person is asked.
Arms are biceps, triceps and forearms. A lift filed under Arms before they were split goes where its name says, else the person is asked again.

What a lift also works is what the person chose on its page, else the muscles its app gave (Agon's after the first, when there is more than one), else the usual ones for a
lift of that name: presses and dips help with triceps and shoulders, rows and pull-ups with biceps, deadlifts and swings with legs and back. A name on none of those lines has
no helpers, because a missing one is easier to see than an invented one. An import never changes helpers a person chose.

Why half: a [meta-regression of 67 studies](https://doi.org/10.1007/s40279-025-02344-w) compared counting indirect sets as 1, 0.5 and 0, and 0.5 fitted best. The same group
[says the half is not derived from data](https://doi.org/10.1007/s40279-026-02590-6), and there direct sets alone fitted strength best per session. So it is a way of counting work,
it is never called a target, and direct sets lead. Checked 27 Dec 2026.

Where a lift is filed and what it helps never touch strength.

## Which workout is next
The one after the last, going round. If the same one was done on this weekday every time in the last four weeks, at least twice, it is that one, so
a missed workout does not shift the week.

## A stretch of time on Progress
Four weeks, three months, the dose you are on, or all of it. A shorter stretch moves the first day and changes no rule: weight is compared with
the first day of the stretch, and each lift's best of the last 28 days with its best in the four weeks around that day. The four weeks run from
20 days before it to 7 days after. The line between is each lift's best of the four weeks up to that day, over at least half the lifts, and the same session is never on both sides. A stretch is offered once it begins more than a week after the start, and a dose once it is
two weeks old. "While on each dose" lists the doses that reach into it, each read over its whole length. The days after a shot always use the whole log. Today always speaks of the time since the start.

## Where workouts are written down
Asked once, before the log begins, and changed under You. It decides what comes first and never what is there.
- **In another app:** Today offers "Log a workout" first and "Import workouts" under it; under Train, importing leads. Bring the whole file each time: a workout already here is not added twice.
- **While training:** set by set, with the rest timer.
- **Afterwards:** a workout opens with last time's numbers and no timer. "I did all" ticks every set that is filled in, warm-ups apart, and it can be undone.
  Nothing counts until it is ticked. No length is recorded, because how long the typing took says nothing. A log begun before the question was asked works as "while training".

## Rest timer
The screen stays on while a rest counts down, where the browser allows it, and is let go when it ends. A web app cannot ring on a locked phone,
and the setting says so. If a rest ran out while you were away, the bar says how long ago.

## Notices
Each one says what it looked at. "Urgent" is only for symptoms a drug label says to call about, and cannot be
dismissed. At most three others show at once.

## Your data
- Everything is on the device, stored record by record. A deletion is a mark, so merging an old backup cannot undo it.
- When two copies meet, the later edit of each record wins. A day's check-in is joined answer by answer, each as it was last
  changed, and side effect by side effect. What was cleared last stays cleared. A time more than a day ahead does not count.
  Body fat, lean mass and what measured them move together. What came from an import is older than anything typed.
- With sync on, which only a copy you host yourself can offer, each device leaves its whole log on that server, locked with a key that only your devices have, and reads what the others left. They meet by the same rule as two backups: the later edit of each record wins, and a deletion counts as an edit. It goes by each device's own clock. The same planned dose ticked on two devices before they met counts once, and the later tick stays. A dose logged outside the plan on both is two doses. A workout in progress stays on its device until it is finished.
- Two devices can also be matched up by scanning a code, with no account and nothing hosted. The same rules decide what stays. Each scan is one match, both ways; what is logged after it waits for the next. The code is a secret used once, within two minutes. The server the app came from passes one note each way, locked with that secret and held in memory only, so the two can find each other. The logs go directly from one device to the other, which takes a network both are on. A device with nothing of its own takes over the other's log and settings.
- With the app open twice, each window reads what the other saved before it writes, and an edit only changes the fields you changed.
- An import adds to a day and never replaces what you typed there.
- What you delete can be brought back for 30 days, on the device it was deleted on, from You, Recently deleted. A peptide comes back with the doses and vials that went with it, and not the ones deleted before.
- A file is checked all the way down before anything is written. One bad record refuses the file, and nothing changes.
- An import lists each row it could not use, asks when the unit is missing, and will not guess at 3/4/2026.
- The built page carries a rule that makes the browser itself block requests to anywhere else. Garmin data comes through the copy of the app you host yourself, at the same address, and there is no such link until you turn it on. The code and the key are kept on the phone and are never in a backup.
- When two or more planned doses at least five days apart have no entry, the sheet for the next one says so before it is logged. Where the label itself mentions starting lower after a gap, that label is named; no amount is given.
- "I was told units" turns units and the strength on the vial into an amount: units ÷ 100 × mg/mL. It is arithmetic on what the person was told, not a suggestion.
- Sit to stand with hands counts half of bodyweight. Nobody can say how much the hands take, and it does not matter: a lift is only ever compared with itself.
