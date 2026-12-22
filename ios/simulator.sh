#!/bin/bash
# Uses the app in an iPhone simulator: every screen that matters, a set logged, the app in the background until rest is over, a restart.
set -uo pipefail
cd "$(dirname "$0")"; mkdir -p shots; APP=dk.fitnesstracker.traininglog; FAIL=0
ID=$(xcrun simctl list devices available -j | python3 -c "import json,sys; d=json.load(sys.stdin)['devices']; l=[(k,x) for k in sorted(d) if 'iOS' in k for x in d[k] if x['name'].startswith('iPhone')]; p=[x for k,x in l if 'Pro' in x['name']] or [x for k,x in l]; print(p[-1]['udid'])")
xcrun simctl boot "$ID"; xcrun simctl bootstatus "$ID" | tail -1
xcodebuild -project TrainingLog.xcodeproj -scheme TrainingLog -configuration Debug -destination "id=$ID" -derivedDataPath build-sim CODE_SIGNING_ALLOWED=NO build > shots/build.log 2>&1 || { grep error shots/build.log; exit 1; }
xcrun simctl install "$ID" build-sim/Build/Products/Debug-iphonesimulator/TrainingLog.app
DOCS="$(xcrun simctl get_app_container "$ID" $APP data)/Documents"
step() {
  rm -f "$DOCS/$1.txt"; xcrun simctl terminate "$ID" $APP 2>/dev/null; xcrun simctl launch "$ID" $APP -selftest "$1" >/dev/null
  for _ in $(seq 1 180); do [ -f "$DOCS/$1.txt" ] && break; sleep 1; done
  sleep 1; xcrun simctl io "$ID" screenshot "shots/$1.png" >/dev/null 2>&1
  echo "== $1 at $(date -u +%T): $(cat "$DOCS/$1.txt" 2>/dev/null || echo 'FAILED | no answer')"; grep -q '^ok' "$DOCS/$1.txt" 2>/dev/null || FAIL=1
}
step today; step exercise; step muscles; step beep; step workout; rm -f "$DOCS/waiting-alerts.txt"
xcrun simctl launch "$ID" com.apple.Preferences >/dev/null; sleep 5
for _ in $(seq 1 100); do [ -s "$DOCS/waiting-alerts.txt" ] && break; sleep 1; done; echo "== waiting alerts"; cat "$DOCS/waiting-alerts.txt"; echo
grep -q '| rest | Rest is over |' "$DOCS/waiting-alerts.txt" || { echo "FAILED: no rest alert waiting"; FAIL=1; }
grep -q '| remind-' "$DOCS/waiting-alerts.txt" || { echo "FAILED: no reminders waiting"; FAIL=1; }
sleep 190; xcrun simctl io "$ID" screenshot shots/away.png >/dev/null 2>&1
step restart
echo "== shown while away (in the background since $(cat "$DOCS/background-at.txt"))"; cat "$DOCS/delivered-before-restart.txt"; echo
grep -q '| rest | Rest is over |' "$DOCS/delivered-before-restart.txt" || { echo "FAILED: the rest alert never came"; FAIL=1; }
grep -q '1 set logged' "$DOCS/restart.txt" || { echo "FAILED: the set is gone"; FAIL=1; }
step settings
cp "$DOCS"/*.txt shots/; exit $FAIL
