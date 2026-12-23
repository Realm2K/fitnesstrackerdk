#!/bin/bash
# Puts the widget on the Home Screen of an iPhone simulator and checks that it says what the app says. Pictures go to /tmp/widget-shots.
set -uo pipefail
cd "$(dirname "$0")"; OUT=/tmp/widget-shots; rm -rf $OUT; mkdir -p $OUT
ID=$(xcrun simctl list devices available -j | python3 -c "import json,sys; d=json.load(sys.stdin)['devices']; l=[(k,x) for k in sorted(d) if 'iOS' in k for x in d[k] if x['name'].startswith('iPhone')]; p=[x for k,x in l if 'Pro' in x['name']] or [x for k,x in l]; print(p[-1]['udid'])")
xcrun simctl boot "$ID"; xcrun simctl bootstatus "$ID" | tail -1
xcodebuild test -project TrainingLog.xcodeproj -scheme WidgetTest -configuration Debug -destination "id=$ID" -derivedDataPath build-widget CODE_SIGN_IDENTITY=- CODE_SIGNING_ALLOWED=YES > $OUT/test.log 2>&1; R=$?
xcrun simctl io "$ID" screenshot $OUT/last.png >/dev/null 2>&1
grep -E "error:|Test Case|\*\* TEST" $OUT/test.log | tail -20; tail -c 400000 $OUT/test.log > $OUT/t && mv $OUT/t $OUT/test.log
exit $R
