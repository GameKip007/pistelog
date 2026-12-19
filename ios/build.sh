#!/bin/bash
# Bouwt SKI-MOTION.ipa. Werkt op een Mac met Xcode, of vanzelf via GitHub Actions.
set -euo pipefail
cd "$(dirname "$0")/.."

APP=build/Payload/Pistelog.app
rm -rf build SKI-MOTION.ipa
mkdir -p "$APP"

xcrun --sdk iphoneos clang -arch arm64 -miphoneos-version-min=17.0 -fobjc-arc -fmodules -O2 \
  -Wall -Wno-unused-parameter ios/main.m \
  -framework UIKit -framework Foundation -framework WebKit -framework CoreLocation \
  -o "$APP/Pistelog"

cp -R docs "$APP/www"
rm -rf "$APP/www/games"   # de games staan los op GitHub Pages
cp ios/icons/*.png "$APP/"
cp ios/Info.plist "$APP/Info.plist"
if [ -n "${GITHUB_REPOSITORY:-}" ]; then
  plutil -replace PLHome -string "https://github.com/$GITHUB_REPOSITORY" "$APP/Info.plist"
  plutil -replace CFBundleVersion -string "${GITHUB_RUN_NUMBER:-1}" "$APP/Info.plist"
fi
plutil -convert binary1 "$APP/Info.plist"
printf 'APPL????' > "$APP/PkgInfo"

# tijdelijke handtekening; Sideloadly zet er jouw eigen Apple-account overheen
codesign --force --sign - --timestamp=none "$APP"

(cd build && zip -qry ../SKI-MOTION.ipa Payload)
ls -lh SKI-MOTION.ipa
