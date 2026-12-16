# Talers

Personal finance app for Android: a Java shell around a WebView with a plain JavaScript UI. No server, no framework, no bundler.

    assets/index.html      loads the scripts below in this order
    assets/js/i18n.js      translations (Russian strings are the keys)
    assets/js/core/        model, periods, categories, currencies
    assets/js/data/        storage.js (SQLite bridge), moneymanager.js (.mmbak), rates.js
    assets/js/ui/          DOM helpers, shared widgets, comment suggestions, theme
    assets/js/screens/     one file per screen; big screens are split in order (stats-*.js, records-*.js, settings*.js, about.js ...)
    assets/js/main.js      navigation and start-up
    assets/template.mmbak  empty Money Manager schema, for backups before the first import
    src/by/finance/app/    MainActivity, Bridge (window.Store), FinanceDb, MmBackup, Rates, Claude, Secret, Io

The scripts share one global scope (file:// pages cannot use ES modules), so load order matters.

## Storage

`finance.db`: table `tx` has a column per field (unknown fields go to `extra`), `accounts` and `cats`
are JSON rows, `meta` holds settings. `save()` sends only what changed, applied in one transaction.
`data.json` of versions before 20 is moved on first start and kept as `data.before-sqlite.json`.

## Assistant

`data/assistant.js`: chat with the Claude Messages API with one read-only tool, `query_records`,
answered locally. The API key is encrypted with an Android keystore key (`Secret.java`) and only
Java reads it (`Claude.java`).

## Build

    KEYSTORE_PASS=... ./build.sh        # out/Talers_vNN.apk

Keep the keystore: an update must be signed with the same key as the installed app.

## Test

    pip install playwright && playwright install chromium
    apt-get install libandroid-json-java libxerial-sqlite-jdbc-java
    python3 tests/test_app.py

The browser uses `tests/stub.js` instead of the Java bridge; `FinanceDb.java` is also run for real on
the JVM (`tests/jvm/`). Nothing here replaces a run on a phone.

## Tags, description, photos (v22)

Records have a note, a description (Money Manager `ZDATA`), tags (`TAG`/`TX_TAG`) and photos.
Photos are private JPEG files (`files/photos`, `Photos.java`); `PhotoProvider` only lets the camera write the capture file.

## Google Drive backup (v25)

`DriveSync.java` signs in with the phone's Google account (`AccountManager`, scope `drive.file`: only files the app created)
and uploads to a `Talers` folder, manually or by a `JobScheduler` job (daily/weekly). The last 30 copies are kept.
No client id is in the code; the Google Cloud project needs the Drive API and an _Android_ OAuth client with the
package name `by.finance.app` and the SHA-1 of your signing key.

## Entry PIN and biometrics (v30)

`Lock.java` keeps a salted PBKDF2 hash of the PIN; `ui/lock.js` draws the lock screen; biometrics use the system
`BiometricPrompt` (Android 9+; `stubs/` only lets the old android.jar compile it). A forgotten PIN is reset after confirming the phone's screen lock. The database itself is not encrypted.

## Working from a computer (v34)

Settings → Connect a computer starts `WebServer.java` on the phone's Wi-Fi address while that screen is open. The browser gets
the same `assets/` plus `assets/pc/` (bridge over HTTP, side menu, overview charts). Access needs the 6-digit code shown on the
phone (five wrong tries stop the server); `PcApi.java` lists what the computer may call. Plain HTTP: home networks only.
Test: `python3 tests/pc_test.py`.

### Computer interface (v38)

`assets/pc/`: `filters.js` (settings in `db.pc`, shared filters), `board.js` (overview and own charts), `table.js` (records table),
`desktop.js` (menu, layout, computer settings). None of it is loaded on the phone.

## Development

    npm ci
    npm run format      # Prettier (2 spaces, 100 columns)
    npm run typecheck   # tsc over the plain JS (checkJs); types in types/*.d.ts and JSDoc
    npm run lint        # ESLint, flat config; script-scope globals are derived from the sources
    python3 tests/test_app.py

Code style: ES2022, `"use strict"` in every script, `const`/`let` only, arrow functions, optional
catch binding. The scripts stay classic (non-module) because the WebView loads them from file://;
load order in assets/index.html is part of the contract.
