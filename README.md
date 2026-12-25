# glpathlete

A strength tracker for people who lift and use peptides. It answers one question:
**your weight is changing, is your strength staying?**

Everything you enter stays on your device. There is no account, no server and no tracking. It installs from
the browser on a phone or computer and works offline.

glpathlete records what you do. It does not recommend doses, and it is not medical advice.

## What it does
- **The gap.** Strength and bodyweight on one chart, both as a share of where you started, with your doses underneath.
- **One row per dose.** Weight, strength, protein and side effects while you were on each one.
- **Training.** Workouts that remember your last numbers, rest timer, reps left in the tank, easy sessions, records for your size. Imports Hevy and Strong.
- **Doses.** Dated dose changes, late and skipped doses, cycles, site rotation, estimated level for compounds with a published human half-life.
- **Mixing.** Units to draw on a drawn syringe, worked forwards or backwards, with a stop when a dose is far from your last one.
- **Vials.** Count down as you log, with a run-out date.
- **Days after your shot.** Which days your sessions run flat, when your log can support an answer.
- **A one-page report** for whoever prescribes for you, calendar reminders, CSV exports, and a backup file you can lock.

Why these and not others: [docs/research.md](docs/research.md). How each number is worked out:
[docs/method.md](docs/method.md).

## Run it
```
npm ci
npm run dev        # http://localhost:5173
npm run check      # types, unit tests, copy rules
npm run build      # static files in dist/
npm run e2e        # browser tests against dist/
```
`dist/` is plain static files with relative paths, so any static host over HTTPS will do. The browser needs
HTTPS (or localhost) for the offline copy and for locked backups.
