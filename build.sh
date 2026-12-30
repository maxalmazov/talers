#!/bin/bash
# Builds a signed APK without Android Studio. Needs aapt, dalvik-exchange, zipalign, apksigner and the android-23 jar.
# Signing: KEYSTORE (default ./release.jks) and KEYSTORE_PASS from the environment, used by sign.sh.
# "build.sh unsigned" stops before signing and needs no key: releases build and sign in separate jobs.
set -e
cd "$(dirname "$0")"
MODE=${1:-all}
case $MODE in all|unsigned) ;; *) echo "usage: build.sh [unsigned]" >&2; exit 2 ;; esac
[ "$MODE" = unsigned ] || : "${KEYSTORE_PASS:?set KEYSTORE_PASS}"
# the key is for signing only: nothing below, and nothing that npm installs, gets it in its environment
ks=${KEYSTORE:-} pass=${KEYSTORE_PASS:-}
unset KEYSTORE KEYSTORE_PASS KEYSTORE_B64
J=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}
# the version has one place, package.json; 1.2.3 is version code 10203, which must grow with every release
V=$(node -p 'require("./package.json").version')
CODE=$(node -p '"'"$V"'".split(".").reduce((s, x) => s * 100 + +x, 0)')
# the web part: TypeScript in web/ bundled into assets/js/app.js and pc.js
npm ci --silent --ignore-scripts && node build-web.mjs
rm -rf build && mkdir -p build/classes build/stubs out
# newer Android classes the old android.jar lacks: needed to compile, not packaged
javac -source 8 -target 8 -encoding utf-8 -bootclasspath "$J" -d build/stubs $(find stubs -name "*.java")
javac -source 8 -target 8 -encoding utf-8 -bootclasspath "$J" -classpath build/stubs -d build/classes src/by/finance/app/*.java
dalvik-exchange --dex --min-sdk-version=24 --output=build/classes.dex build/classes
aapt package -f -M AndroidManifest.xml -S res -A assets -I "$J" --version-code "$CODE" --version-name "$V" -F build/app.apk
(cd build && aapt add app.apk classes.dex >/dev/null)
zipalign -f -p 4 build/app.apk build/aligned.apk
if [ "$MODE" = unsigned ]; then
  cp build/aligned.apk "out/Talers_v$V-unsigned.apk" && echo "out/Talers_v$V-unsigned.apk"
else
  KEYSTORE=$ks KEYSTORE_PASS=$pass ./sign.sh build/aligned.apk "out/Talers_v$V.apk"
fi
