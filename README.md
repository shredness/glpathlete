<img src="public/icon-192.png" width="96" height="96" alt="Two runners over a shield">

# glpathlete

A strength tracker for people who lift and use peptides. It answers one question:
**your weight is changing, is your strength staying?**

Everything you enter stays on your device. There is no account and no tracking. It installs from
the browser on a phone or computer and works offline. If you host your own copy, it can also keep your own phone and
computer on one log, sealed so that the server cannot read it.

glpathlete records what you do. It does not recommend doses, and it is not medical advice.

## What it does
- **The gap.** Strength and bodyweight on one chart, both as a share of where you started, with your doses underneath.
- **Dose by dose.** What every lift, your weight, protein and side effects did on each dose, and a check two weeks after a change.
- **Slices of time.** Four weeks, three months, this dose or all of it, and what each is compared with.
- **Then and now.** Sets you matched or beat with less of you to do it.
- **Training.** Last time's numbers filled in, supersets, drop sets, holds, plates for each side, notes, rest timer with a sound, reps left in the tank, easy sessions. Imports Hevy, Strong and Project Phoenix.
- **Doses.** Dated dose changes, late and skipped doses, cycles, site rotation, estimated level for compounds with a published human half-life.
- **Mixing.** Units to draw on a drawn syringe, worked forwards or backwards, with a stop when a dose is far from your last one.
- **Vials.** Count down as you log, with a run-out date.
- **Days after your shot.** Which days your sessions run flat, when your log can support an answer.
- **Moving in.** Workouts, weigh-ins, doses, plans and vials from an Agon backup; doses from PepPedia or any other CSV or Excel list, asking which column is which when it has to.
- **At home on Android.** Installs from Chrome with its own icon, long-press shortcuts, and other apps can share a file straight to it.
- **Weight, pulse, protein and waist from an Apple Health export**, read on the device.
- **Weight, resting pulse, sleep and HRV from your own Garmin data**, if you host the app yourself (below).
- **One log on your phone and your computer**, if you host the app yourself (below).
- **Fits where you log.** Say once whether you write workouts down in another app, here while you train, or here afterwards. That comes first, and the rest stays available.
- **Workouts at a desk.** Enter goes from weight to reps, ticks the set and moves to the next one. Up and down move between sets.
- **A summary to paste into an AI**, if you use one. The app has none in it and sends nothing.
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
There is nothing to back up on the server: every log is on its owner's device, and sync below only keeps sealed copies.

## Matching two devices up by scanning a code
Works on any copy, with nothing to set. You, Sync my devices: one device shows a QR code, the other scans it, and both logs merge in
both directions. The log goes straight between them over the network they share. `deploy/meet.js`, a small part of the web server, passes
one locked note each way so they can find each other. It keeps notes in memory only, for two minutes at most, and cannot read them.

It needs HTTPS, for the camera and the locking. A proxy in front has to let `POST` through to `/meet/`, pass the `X-Link` header and not cache.
The container counts requests by the `X-Real-IP` the proxy sets, so set it. If the proxy adds a `Permissions-Policy`, it must allow `camera=(self)`.

## One log on your phone and your computer, by itself
Off unless you turn it on, and only for a copy you host. One copy serves one household: whoever has the code can store files on it.
`deploy/sync.sh` gives the web server a folder where your devices leave sealed copies of the log for each other. There is no
database and no sign-in. The log is locked on the device before it is sent, and the server never gets the key.

| Setting | What it is |
|---|---|
| `SYNC_CODE` | Turns it on. At least 16 characters. Letters, digits and symbols all work, but see below for `$`, `#` and quotes. `openssl rand -hex 16` makes one |
| `SYNC_DIR` | Where the files go, `/data` unless you say otherwise. Mount a folder or a volume there that the web server can write to |

1. Set `SYNC_CODE`, mount the folder, and start the app again. Its log says `sync is on`, or what is missing, and the app says the same under Sync my devices.
2. On the first device: You, Sync my devices, Sync through my own server, type the `SYNC_CODE`, Turn it on. It shows a QR code and the same thing as text.
3. On the second: scan the QR code with the phone's camera, or paste the text in the same place.

Docker Compose changes some symbols in an `.env` file before the app sees them: `$` starts a variable, and ` #` a comment. Put a code
that has one in single quotes, like `SYNC_CODE='...'`, or use only letters and digits.

Use HTTPS: browsers do not allow the locking without it. If a proxy sits in front, it has to let `PUT` and `DELETE` through to `/sync/`,
allow bodies of 8 MB, pass the `X-Code` and `X-Link` headers and not cache. If your copy can be reached from the internet, limit
requests to `/sync/` there too: 120 a minute with a burst of 60 leaves room for pairing, which makes a few dozen.

Each device keeps the whole log and works without the server. Lose the server, and the next device to open fills a new one. Lose every device,
and nobody can open what is on the server, so keep a backup file as well. The QR code opens your log: treat it like a password.

## Your own Garmin data
Off unless you turn it on, and only for a copy you host. `deploy/garmin.sh` adds a small read-only link to the web server
in the container. The phone talks only to the app's own address, so it works away from home, without opening InfluxDB to
the internet.

| Setting | What it is |
|---|---|
| `GARMIN_CODE` | Turns the link on. At least 16 characters. Letters, digits and symbols all work, but see below for `$`, `#` and quotes. Each phone types it in once. `openssl rand -hex 16` makes one |
| `INFLUX_URL` | The InfluxDB 1.x that [garmin-grafana](https://github.com/arpanghosh8453/garmin-grafana) fills, as the container reaches it, like `http://192.168.1.10:8086` |
| `INFLUX_USER`, `INFLUX_PASSWORD` | Only if that InfluxDB asks for them |

Then in the app: You, Garmin. Without InfluxDB, make a Personal API key in Garmin Connect on the web and enter it there. Garmin's
[terms](https://developer.garmin.com/gc-developer-program/personal/personal-faq/) keep that key to your own use, so do not enter it in a copy somebody else hosts.

The link never takes a query from the phone. It holds one question and is told a database and a day, because InfluxDB 1.x
carries out a `DROP` even when it comes as a read. Anyone with the code can read those four numbers, so treat it like a password.

A `$`, `#` or quote in the code needs single quotes around the whole code in an `.env` file, as for `SYNC_CODE` above.

The link itself does not limit guesses. If your copy can be reached from the internet, use a long random code, never a word, and limit
requests to `/garmin/` in the proxy in front of it.
