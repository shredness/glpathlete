<img src="public/icon-192.png" width="96" height="96" alt="Two runners over a shield">

# glpathlete

A strength tracker for people who lift and use peptides. It answers one question:
**your weight is changing, is your strength staying?**

Everything you enter stays on your device. There is no account, no server and no tracking. It installs from
the browser on a phone or computer and works offline.

glpathlete records what you do. It does not recommend doses, and it is not medical advice.

## What it does
- **The gap.** Strength and bodyweight on one chart, both as a share of where you started, with your doses underneath.
- **Dose by dose.** What every lift, your weight, protein and side effects did on each dose, and a check two weeks after a change.
- **Then and now.** Sets you matched or beat with less of you to do it.
- **Training.** Last time's numbers filled in, supersets, drop sets, holds, plates for each side, notes, rest timer with a sound, reps left in the tank, easy sessions. Imports Hevy, Strong and Project Phoenix.
- **Doses.** Dated dose changes, late and skipped doses, cycles, site rotation, estimated level for compounds with a published human half-life.
- **Mixing.** Units to draw on a drawn syringe, worked forwards or backwards, with a stop when a dose is far from your last one.
- **Vials.** Count down as you log, with a run-out date.
- **Days after your shot.** Which days your sessions run flat, when your log can support an answer.
- **Moving in.** Workouts, weigh-ins, doses, plans and vials from an Agon backup; doses from PepPedia or any other CSV or Excel list, asking which column is which when it has to.
- **At home on Android.** Installs from Chrome with its own icon, long-press shortcuts, and other apps can share a file straight to it.
- **Weight, pulse, protein and waist from an Apple Health export**, read on the device.
- **Your own rule for adding weight**, lift by lift, offered when you meet it, and a look back at each week without scores or streaks.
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
node scripts/icons.mjs   # redraws the icons from art/emblem.png, after a build
```
`dist/` is plain static files with relative paths, so any static host over HTTPS will do. The browser needs
HTTPS (or localhost) for the offline copy and for locked backups.

## Host it
`Dockerfile` builds the app and serves it with nginx on port 8080. `docker-compose.yml` runs that image on
port 3802, and `deploy/swag.subdomain.conf` is the SWAG proxy conf. Each push to `main` that passes the checks
publishes `ghcr.io/shredness/glpathlete:latest`. To build it on the server instead:
```
docker build -t ghcr.io/shredness/glpathlete:latest .
docker compose up -d
```
There is nothing to back up on the server, because nobody's log is on it.
