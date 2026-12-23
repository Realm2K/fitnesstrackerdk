#!/bin/bash
# ios/widget.sh home: puts the widget on the Home Screen of an iPhone simulator and checks that it says what the app says.
# ios/widget.sh home 18: the same on the newest iOS 18 that this Mac has.
# ios/widget.sh plain: the same app without the widget and without the shared keychain group, as after "Remove App Extensions": it has to open, save and remember.
# Pictures and logs go to /tmp/widget-shots.
set -uo pipefail
cd "$(dirname "$0")"; OUT=/tmp/widget-shots; mkdir -p $OUT; APP=dk.fitnesstracker.traininglog; R=0
ID=$(xcrun simctl list devices available -j | python3 -c "import json,sys; d=json.load(sys.stdin)['devices']; l=[(k,x) for k in sorted(d) if 'iOS-${2:-}' in k for x in d[k] if x['name'].startswith('iPhone')]; p=[x for k,x in l if 'Pro' in x['name']] or [x for k,x in l]; print(p[-1]['udid'])") || { echo "FAILED: no iPhone simulator with iOS ${2:-}" | tee -a $OUT/result.txt; exit 1; }
xcrun simctl list devices | awk -v id="$ID" '/^-- /{v=$0} index($0,id){print v, $0}' | tee -a $OUT/result.txt
boot() { xcrun simctl boot "$ID"; xcrun simctl bootstatus "$ID" | tail -1; }
XC="-project TrainingLog.xcodeproj -configuration Debug -destination id=$ID CODE_SIGN_IDENTITY=- CODE_SIGNING_ALLOWED=YES"
fail() { echo "FAILED: $1" | tee -a $OUT/result.txt; R=1; }
if [ "${1:-home}" = home ]; then
  # Built before the simulator starts, and the simulator gets a minute of rest: GitHub's Macs are slow
  xcodebuild build-for-testing $XC -scheme WidgetTest -derivedDataPath build-widget > $OUT/build.log 2>&1 || { grep error: $OUT/build.log; fail "the build"; exit 1; }
  boot; sleep 60
  robot() { xcodebuild test-without-building $XC -scheme WidgetTest -derivedDataPath build-widget > $OUT/test.log 2>&1; }
  robot; T=$?
  # Once more only if the robot never got started, which says nothing about the app
  if [ $T != 0 ] && grep -q "failed to initialize for UI testing" $OUT/test.log && ! grep -q "Test Case" $OUT/test.log; then echo "the robot did not start, once more" | tee -a $OUT/result.txt; robot; T=$?; fi
  [ $T = 0 ] || fail "the robot finger test"
  xcrun simctl io "$ID" screenshot $OUT/last.png >/dev/null 2>&1
  grep -E "error:|Test Case" $OUT/test.log | tail -20 | tee -a $OUT/result.txt; tail -c 400000 $OUT/test.log > $OUT/t && mv $OUT/t $OUT/test.log
  cat $OUT/gallery-Reminders.txt $OUT/gallery-Training.txt 2>/dev/null | tee -a $OUT/result.txt
  for f in ~/Library/Logs/DiagnosticReports/{SpringBoard,TrainingLog,chronod}*; do [ -f "$f" ] && head -c 300000 "$f" > "$OUT/crash-$(basename "$f")"; done
  exit $R
fi
printf '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict/></plist>\n' > /tmp/none.entitlements
xcodebuild build $XC -scheme TrainingLog -derivedDataPath build-plain CODE_SIGN_ENTITLEMENTS=/tmp/none.entitlements > $OUT/build.log 2>&1 || { grep error: $OUT/build.log; fail "the build"; exit 1; }
boot
P=build-plain/Build/Products/Debug-iphonesimulator/TrainingLog.app
rm -r $P/PlugIns; codesign -f -s - $P
for f in $(grep -rlF dk.fitnesstracker.traininglog.shared $P); do fail "the keychain group is still in $f"; done
xcrun simctl install "$ID" $P; DOCS="$(xcrun simctl get_app_container "$ID" $APP data)/Documents"
for s in today workout restart; do
  xcrun simctl terminate "$ID" $APP 2>/dev/null; xcrun simctl launch "$ID" $APP -selftest $s >/dev/null
  for _ in $(seq 1 150); do [ -f "$DOCS/$s.txt" ] && break; sleep 1; done; sleep 1
  xcrun simctl io "$ID" screenshot $OUT/plain-$s.png >/dev/null 2>&1; echo "== $s: $(head -c 300 "$DOCS/$s.txt" 2>/dev/null)" | tee -a $OUT/result.txt; grep -q '^ok' "$DOCS/$s.txt" || fail "step $s"
done
grep -q '1 set logged' "$DOCS/restart.txt" || fail "the set is gone"
exit $R
