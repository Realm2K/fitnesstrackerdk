#!/bin/bash
# Copies the web app into ios/web, with the font from the phone instead of the internet.
set -euo pipefail
cd "$(dirname "$0")"
rm -rf web; mkdir web
cp -R ../index.html ../style.css ../js ../img fonts web/
sed -i.bak 's#<link rel="stylesheet" href="https://fonts.googleapis.com[^>]*>#<link rel="stylesheet" href="fonts/fonts.css">#' web/index.html && rm web/index.html.bak
if grep -q 'https://' web/index.html; then echo "index.html still loads something from the internet"; exit 1; fi
