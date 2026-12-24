#!/bin/bash
# Uses the app in an iPhone simulator: every screen that matters, a set logged, the workout in the Dynamic Island and on the Lock Screen,
# the app in the background until rest is over, an update installed on top, a restart.
set -uo pipefail
cd "$(dirname "$0")"; mkdir -p shots; APP=dk.fitnesstracker.traininglog; FAIL=0
ID=$(xcrun simctl list devices available -j | python3 -c "import json,sys; d=json.load(sys.stdin)['devices']; l=[(k,x) for k in sorted(d) if 'iOS' in k for x in d[k] if x['name'].startswith('iPhone')]; p=[x for k,x in l if 'Pro' in x['name']] or [x for k,x in l]; print(p[-1]['udid'])")
xcrun simctl boot "$ID"; xcrun simctl bootstatus "$ID" | tail -1
xcodebuild -project TrainingLog.xcodeproj -scheme TrainingLog -configuration Debug -destination "id=$ID" -derivedDataPath build-sim CODE_SIGN_IDENTITY=- CODE_SIGNING_ALLOWED=YES build > shots/build.log 2>&1 || { grep error shots/build.log; exit 1; }
put() { xcrun simctl install "$ID" build-sim/Build/Products/Debug-iphonesimulator/TrainingLog.app; DOCS="$(xcrun simctl get_app_container "$ID" $APP data)/Documents"; }
shot() { xcrun simctl io "$ID" screenshot "shots/$1.png" >/dev/null 2>&1; }
press() { perl -e 'alarm 20; exec @ARGV' osascript -e "tell application \"System Events\" to tell process \"Simulator\" to click menu item \"$1\" of menu \"Device\" of menu bar 1" 2>&1 | head -2; }
put; open -a Simulator
step() {
  rm -f "$DOCS/$1.txt"; xcrun simctl terminate "$ID" $APP 2>/dev/null; xcrun simctl launch "$ID" $APP -selftest "$1" >/dev/null
  for _ in $(seq 1 180); do [ -f "$DOCS/$1.txt" ] && break; sleep 1; done
  sleep 1; xcrun simctl io "$ID" screenshot "shots/$1.png" >/dev/null 2>&1
  echo "== $1 at $(date -u +%T): $(cat "$DOCS/$1.txt" 2>/dev/null || echo 'FAILED | no answer')"; grep -q '^ok' "$DOCS/$1.txt" 2>/dev/null || FAIL=1
}
[ "${1:-}" = live ] || { step today; step exercise; step muscles; step beep; step looks; step widgets; }
# Logs a set and leaves the app while the rest runs
leave() {
  step workout; rm -f "$DOCS/waiting-alerts.txt" "$DOCS/island-open.txt"
  xcrun simctl launch "$ID" com.apple.Preferences >/dev/null; sleep 5
  for _ in $(seq 1 100); do [ -s "$DOCS/waiting-alerts.txt" ] && break; sleep 1; done
}
leave
# GitHub's Intel Macs can hang for minutes. If the rest was over before the app was left, there is nothing to check: once more, from nothing
if [[ "$(cat "$DOCS/background-at.txt")" > "$(sed -n 's/.*until //p' "$DOCS/live.txt" | head -1)" ]] && grep -q 'until 2' "$DOCS/live.txt"; then
  echo "== this Mac hung until the rest was over ($(cat "$DOCS/live.txt")), once more"; cp "$DOCS"/*.txt shots/; xcrun simctl uninstall "$ID" $APP; put; leave
fi
echo "== waiting alerts"; cat "$DOCS/waiting-alerts.txt"; echo
grep -q '| rest | Rest is over |' "$DOCS/waiting-alerts.txt" || { echo "FAILED: no rest alert waiting"; FAIL=1; }
grep -q '| remind-' "$DOCS/waiting-alerts.txt" || { echo "FAILED: no reminders waiting"; FAIL=1; }
echo "== live history"; cat "$DOCS/live-history.txt"; echo; echo "== live"; cat "$DOCS/live.txt"; echo; grep -q '^active | Workout A | Goblet squat | Set 2 of 3' "$DOCS/live.txt" || { echo "FAILED: the workout is not on the Lock Screen"; FAIL=1; }
shot island; for _ in $(seq 1 30); do [ -f "$DOCS/island-open.txt" ] && break; sleep 0.5; done; for i in 1 2 3 4 5 6; do shot island-open-$i; sleep 0.5; done
xcrun simctl spawn "$ID" log show --last 4m --style compact --predicate 'process == "liveactivitiesd" OR process == "chronod" OR process BEGINSWITH "TrainingLog" OR eventMessage CONTAINS[c] "traininglog"' 2>/dev/null | tail -4000 > shots/live.log
cp ~/Library/Logs/DiagnosticReports/TrainingLog* shots/ 2>/dev/null
[ "${1:-}" = live ] && { cp "$DOCS"/*.txt shots/; exit $FAIL; }
# The Lock Screen, if this Mac lets a script use the simulator's menu
echo "== lock: $(press Lock)"; sleep 4; shot lock-1; echo "== wake: $(press Lock)"; sleep 3; shot lock-2
sleep 150; shot away; sleep 20
put; step restart; echo "== live after the restart"; cat "$DOCS/live-after-restart.txt"; echo
echo "== shown while away (in the background since $(cat "$DOCS/background-at.txt"))"; cat "$DOCS/delivered-before-restart.txt"; echo
grep -q '| rest | Rest is over |' "$DOCS/delivered-before-restart.txt" || { echo "FAILED: the rest alert never came"; FAIL=1; }
grep -q '1 set logged' "$DOCS/restart.txt" || { echo "FAILED: the set is gone"; FAIL=1; }
grep -q '| daily-creatine | Creatine |' "$DOCS/delivered-before-restart.txt" || { echo "FAILED: the creatine reminder never came"; FAIL=1; }
xcrun simctl io "$ID" recordVideo --codec h264 --force shots/weights.mp4 >/dev/null 2>&1 & FILM=$!; sleep 3; step weights; kill -INT $FILM; wait $FILM
step bench; mv shots/bench.png shots/bench-normal.png
# The largest normal text size, the launch picture and the icon
xcrun simctl ui "$ID" content_size extra-extra-extra-large; step restart; mv shots/restart.png shots/large-text.png; step bench; mv shots/bench.png shots/bench-large.png; xcrun simctl ui "$ID" content_size large
xcrun simctl terminate "$ID" $APP; sleep 2; shot home; xcrun simctl launch "$ID" $APP >/dev/null; for i in 1 2 3; do shot launch-$i; done; sleep 3; shot open-again
step settings; step finish; step scrolled; echo "== backup for the Files app"; ls -la "$DOCS"/training-backup-*.json || { echo "FAILED: no backup"; FAIL=1; }
echo "== live after finishing (should be empty)"; cat "$DOCS/live-after-finish.txt"
grep -q '^active' "$DOCS/live-after-finish.txt" && { echo "FAILED: still on the Lock Screen after finishing"; FAIL=1; }
cp "$DOCS"/*.txt shots/; exit $FAIL
