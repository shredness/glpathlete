# CLAUDE.md

glpathlete: a local-first strength tracker for people who lift and use peptides. Public product, no server of ours.

## Rules that do not bend
- **Every feature answers a need in `docs/research.md`.** No need, no feature.
- **It never recommends a dose**, never says a dose is safe, never says a dose caused a change. Unknown half-lives and missing label advice stay unknown.
- **Medical and sport facts carry a source** in `src/core/compounds.ts` and a checked date (`CHECKED`). Re-verify before changing either.
- **Nothing leaves the device.** No analytics, no third-party requests. The browser tests fail on any outside request. Garmin data is read only through `./garmin/` on the copy the person hosts (`deploy/garmin.sh`); that link takes no query from the page, and its code and key never go into `Settings` or a backup.
- **Sync is the one exception, and it is the person's own server.** Off by default, `./sync/` on the copy they host (`deploy/sync.sh`), files sealed in `src/core/sync.ts` before they leave. The server must never be able to read one. `src/sync.ts` keeps the pairing in localStorage, never in `Settings` or a backup.
- **Matching by a scanned code** (`src/meet.ts`) sends the log only to the other device, over WebRTC with no STUN or TURN server. `deploy/meet.js` passes one sealed note each way, in memory, two minutes at most, and must never carry a log.
- **Sample data is of an invented person.** No real person's protocol, body data or household in code, tests or docs.
- No code from AGPL trackers.

## Layout
- `src/core/` is pure logic with no DOM: change a rule here, with a unit test in `tests/unit/`, and update `docs/method.md` and `Method` in `src/ui/you.tsx` in the same change.
- `src/store.ts` holds everything in memory and mirrors it record by record to IndexedDB. Deletes are tombstones (`deleted: true`), so merging a backup cannot bring things back. A record is written through `put`, `save` or `remove`, never directly.
- `src/ui/` is Preact. Sheets are native `<dialog>`. Preact 11 does not add `px` to numeric styles.
- A timed lift (`kind: 'time'`) keeps seconds in `reps` and has no one-rep max, so it never enters strength. Check `kind` before treating a lift that is not `weight` as bodyweight.
- `src/core/otherapps.ts` turns files from Agon and Phoenix into the CSV lists the importer already reads. Any new source goes there.
- The icons come from `art/emblem.png` (the owner's logo in this app's colours) through `scripts/icons.mjs`; in-app icons are drawn in `src/ui/icons.tsx`. The owner's original logo is kept beside it as `art/glpathlete-original.png`, and cropped to a banner as `art/glpathlete-logo.png`; no script reads those two.
- `src/sw.js` catches a file shared from another Android app at `./share`; it is never sent on. It gets its file list and version from `vite.config.ts`. A new version waits until the person taps Update.

## Before a commit
`npm run check && npm run build && npm run e2e -- --trace off`

## Copy and design
- Plain words, sentence case, no em dashes. `scripts/check-copy.mjs` checks.
- Colour jobs: yellow is strength and the main button, petrol is the hero, red is only "stop" or "under your start", green is held or done.
- Look at 375 px, a phone on its side, and desktop, light and dark, with sample data and with none.
- Any delete can be undone or asks first.
- Dates are local calendar days (`today()`), never `toISOString()`.
