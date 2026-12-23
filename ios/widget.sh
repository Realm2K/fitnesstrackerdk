#!/bin/bash
# Puts the widget on the Home Screen of an iPhone simulator and checks that it says what the app says. Pictures go to /tmp/widget-shots.
set -uo pipefail
cd "$(dirname "$0")"; OUT=/tmp/widget-shots; rm -rf $OUT; mkdir -p $OUT
ID=$(xcrun simctl list devices available -j | python3 -c "import json,sys; d=json.load(sys.stdin)['devices']; l=[(k,x) for k in sorted(d) if 'iOS' in k for x in d[k] if x['name'].startswith('iPhone')]; p=[x for k,x in l if 'Pro' in x['name']] or [x for k,x in l]; print(p[-1]['udid'])")
xcrun simctl boot "$ID"; xcrun simctl bootstatus "$ID" | tail -1
xcodebuild test -project TrainingLog.xcodeproj -scheme WidgetTest -configuration Debug -destination "id=$ID" -derivedDataPath build-widget CODE_SIGN_IDENTITY=- CODE_SIGNING_ALLOWED=YES > $OUT/test.log 2>&1; R=$?
xcrun simctl io "$ID" screenshot $OUT/last.png >/dev/null 2>&1
# The same app with the widget taken out and without the shared keychain, as after "Remove App Extensions": it has to open, save and remember
APP=dk.fitnesstracker.traininglog; P=build-plain/Build/Products/Debug-iphonesimulator/TrainingLog.app
xcodebuild -project TrainingLog.xcodeproj -scheme TrainingLog -configuration Debug -destination "id=$ID" -derivedDataPath build-plain CODE_SIGN_IDENTITY=- CODE_SIGNING_ALLOWED=YES CODE_SIGN_ENTITLEMENTS= build > $OUT/plain.log 2>&1 || { grep error: $OUT/plain.log; R=1; }
rm -r $P/PlugIns; codesign -f -s - $P
grep -rq TEAMID.dk.fitnesstracker $P && { echo "FAILED: the keychain group is still there" | tee -a $OUT/plain.txt; R=1; }
grep -rq TEAMID.dk.fitnesstracker build-widget/Build/Products/Debug-iphonesimulator/TrainingLog.app || { echo "FAILED: the check for the keychain group finds nothing even in the full app" | tee -a $OUT/plain.txt; R=1; }
xcrun simctl uninstall "$ID" $APP; xcrun simctl install "$ID" $P; DOCS="$(xcrun simctl get_app_container "$ID" $APP data)/Documents"
for s in today workout restart; do
  xcrun simctl terminate "$ID" $APP 2>/dev/null; xcrun simctl launch "$ID" $APP -selftest $s >/dev/null
  for _ in $(seq 1 150); do [ -f "$DOCS/$s.txt" ] && break; sleep 1; done; sleep 1
  xcrun simctl io "$ID" screenshot $OUT/plain-$s.png >/dev/null 2>&1; echo "== without the widget, $s: $(cat "$DOCS/$s.txt" 2>/dev/null)" | tee -a $OUT/plain.txt; grep -q '^ok' "$DOCS/$s.txt" || R=1
done
grep -q '1 set logged' "$DOCS/restart.txt" || { echo "FAILED: the set is gone without the widget" | tee -a $OUT/plain.txt; R=1; }
grep -E "error:|Test Case|\*\* TEST" $OUT/test.log | tail -20; tail -c 400000 $OUT/test.log > $OUT/t && mv $OUT/t $OUT/test.log
exit $R
