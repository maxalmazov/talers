#!/bin/bash
# Signs an APK: sign.sh unsigned.apk signed.apk. Needs apksigner; runs nothing that npm installed.
# KEYSTORE (default ./release.jks) and KEYSTORE_PASS from the environment.
set -e
cd "$(dirname "$0")"
: "${KEYSTORE_PASS:?set KEYSTORE_PASS}"
apksigner sign --ks "${KEYSTORE:-release.jks}" --ks-pass env:KEYSTORE_PASS --out "$2" "$1"
apksigner verify "$2" && echo "$2"
