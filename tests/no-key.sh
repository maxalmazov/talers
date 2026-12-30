#!/bin/bash
# CI: fails when the signing key is within reach of a job that is about to run npm.
if [ -n "${KEYSTORE:-}${KEYSTORE_PASS:-}${KEYSTORE_B64:-}" ]; then
  echo "::error::the signing key is in the environment"; exit 1
fi
found=$(find . "${RUNNER_TEMP:-.}" -name node_modules -prune -o \( -name '*.jks' -o -name '*.keystore' -o -name '*.p12' \) -print)
if [ -n "$found" ]; then
  echo "::error::a key file is here: $found"; exit 1
fi
echo "no signing key within reach"
