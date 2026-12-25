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
| A lift added later | Starts from its own first two sessions | |
| Now | Best of the last 28 days | One bad day is not a trend |
| Equal counts | Both sides are read as the expected best of the same number of sessions | The best of ten beats the best of three by luck |
| Rep scheme changed | A move of four reps or more needs a change of 10% before it counts | The formula drifts across rep ranges |
| Same reps at a lower bodyweight | Shown as strength for your size, not as new strength | Pull-ups get easier as you get lighter |
| Holding | Within 3% | Ordinary day-to-day movement |
| Proof | Matching the old best set outright is never "below" | A formula does not overrule a lift that happened |
| "Under your start" | Needs two recent sessions | |
| Headline | Median of the lifts that go back to the start; newer lifts only when none do, and it says so | One lift cannot sink or carry it |
| Early warning | Last two hard sessions 5% under the median of the four weeks before, on at least two lifts and a third of them | The best of 28 days hides a slide for weeks |
| Bodyweight lifts | Load is bodyweight × a share + what was added, less any help | Otherwise losing weight looks like getting stronger at pull-ups |

It measures strength in logged lifts. It does not measure muscle, and never says it does.

## Days after the shot
Each lift is compared with the same lift on **other** days after a shot, within 17 days either way. A fixed split
puts the same lift on the same day every week, so there is nothing to compare, and the app says that instead of
drawing a bar. Six sessions per day before it shows anything. A flat day is named only when the gap is at
least 2% and more than four times the scatter: with seven days to pick from, one always looks worst by chance.

## Strength on each dose
The last two weeks on a step against the two weeks before it, over at least two lifts done twice in both.

## Doses
- A dose change is a dated step. Adding one never changes what came before it.
- Volume is dose ÷ vial amount × water. mg and mcg convert. IU never converts to either.
- It stops and asks when a dose is five times the last one or more, more than the vial holds, or more than the syringe holds.
- It warns when two doses are closer than the drug's label allows, when a jump is far larger than your last step, and
  when two incretin drugs run at once. It names the reason, never a number to take instead.
- "2,500" is refused, because it is 2.5 in one country and 2500 in another.
- A dose can finish one vial and start the next, and comes off both. A pause leaves the plan as it was.
- Supply counts a mixed vial only up to its discard date, 28 days unless you set another.
- Late-dose text is quoted from a label, or there is none. Unknown stays unknown.

## Estimated level
One compartment, first-order absorption and elimination, from a label or a human study. No curve under 12 hours of
half-life, and none at all where no human figure is published. Shown as a share of the highest point, never as a
concentration.

## Notices
Each one says what it looked at. "Urgent" is only for symptoms a drug label says to call about, and cannot be
dismissed. At most three others show at once.

## Your data
- Everything is on the device, stored record by record. A deletion is a mark, so merging an old backup cannot undo it.
- When two copies meet, the later edit of each record wins. Two halves of one day's check-in are joined.
- A file is checked all the way down before anything is written. One bad record refuses the file, and nothing changes.
- An import lists each row it could not use, asks when the unit is missing, and will not guess at 3/4/2026.
- The built page carries a rule that makes the browser itself block requests to anywhere else.
