# Home training log
A training log for home workouts with a bench and two adjustable dumbbells, as a web page and as an iPhone app. This repository holds code only: never commit training data or backups.

Plain HTML, CSS and scripts, no build step. `js/data.js` exercises, plan and numbers. `js/engine.js` rules (pure functions). `js/store.js` saving, sync, backup, upgrades. `js/library.js` exercise texts. `js/figure.js` places the 3D figure and the muscle map on the page, with pictures (`img/`) for lists and for browsers without 3D. `js/3d/moves.js` every exercise as real joint movement, `js/3d/rig.js` bones, reach and balance, `js/3d/stage.js` drawing. `js/ui.js` shared parts of the look (icons, switches, lists, the dumbbell rack). `js/app.js` screens. `js/extra.js` weeks off, "Not today?", notes, records while logging, light sets, the month page, exercises that stand still, forgotten workouts. The logo is drawn in `logo/*.svg`; `node logo/build.js` makes the app icon and launch picture from it.
Tests: `node test/form.test.js` (joint limits, balance, nothing passing through anything, for all 36), `node --test test/rules.test.js test/figure.test.js` and `node test/app.e2e.js flow` / `safety` / `plan` / `extra` / `phone` / `more` (needs playwright).
Before every update: exercise ids never change, saved formats only gain fields, and old data is upgraded in `UPGRADES` in store.js.
Saved documents: `sessions/<id>`, `meta/settings`, `meta/plan`, `meta/planlog` (earlier plans, for undo), `meta/moves` (sessions moved by hand), `meta/pain`, `meta/easier` (easier week), `meta/notes` (your note per exercise), `meta/seen` (last month looked at, and exercises you chose to keep), `archive/*`. Runs are sessions with `type: 'run'`, km and min. Exercises without weight are saved with 0 kg. A workout added afterwards has `later: true`.
The body: `body3d/` builds `js/3d/body.js` (build.py), the muscle picture `js/3d/muscles.js` (unwrap.py, then muscles.py) and `img/` (pictures.js). Run them from inside `body3d/`. After changing a movement: form test, figure test, then `node body3d/pictures.js`. `body3d/lab.html?ids=goblet-squat&t=0,.5,1&y=0,90` shows any moment from any side. The body comes from the MakeHuman base mesh, which is CC0 (licence in `body3d/src/`); three.js is MIT.

## iPhone app
`ios/App.swift` shows the same web app full screen and adds what a page can't do: files on the phone, the rest alert with the phone locked, workout reminders, beeps over music. `js/phone.js` is the page's half. In a browser it does nothing.
Every push to `main` builds an unsigned `TrainingLog.ipa` on GitHub (`.github/workflows/iphone.yml`, artifact "TrainingLog") and uses the app in an iPhone simulator: `ios/simulator.sh` logs a set, leaves the app and waits for the alert. Install the file with AltStore Classic, which signs it with your own Apple ID.
Never change the bundle id `dk.fitnesstracker.traininglog`: iOS would install a second, empty app. Installing a newer IPA over the old one keeps the history.

## Licences of other people's work
three.js (MIT). MakeHuman base mesh (CC0, `body3d/src/LICENSE.ASSETS.md`). Atkinson Hyperlegible Next (SIL OFL, `ios/fonts/LICENSE`).
