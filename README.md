# Talers

Personal finance app for Android: a Java shell around a WebView with a TypeScript UI. No framework;
esbuild bundles the modules into one plain script, so the page still works from file://.

    web/app.ts             entry of the phone app: imports every module in start-up order
    web/pc.ts              entry of the computer page: the same plus web/pc/*
    web/late.ts            late binding for the few calls into later modules (see below)
    web/i18n/              all texts: strings.ts (interface), categories.ts (imported category names), index.ts (T, N)
    web/core/              model, periods, categories, currencies
    web/data/              storage (SQLite bridge), moneymanager (.mmbak), rates, assistant, cloud
    web/ui/                DOM helpers, shared widgets, comment suggestions, theme, lock, navigation
    web/screens/           one module per screen; big screens are split (stats-*, records-*, ...)
    web/main.ts            navigation and start-up
    web/pc/                the desktop layer served to a computer over Wi-Fi
    types/                 the data model (Tx, Account, Category, Db, AppState) and DOM additions
    assets/index.html      loads chart.js and the bundle js/app.js (js/pc.js on a computer)
    assets/template.mmbak  empty Money Manager schema, for backups before the first import
    src/by/finance/app/    MainActivity, Bridge (window.Store), FinanceDb, MmBackup, Rates, Claude, Secret, Io

Modules import only from modules that start earlier, so start-up order is exactly the order in
`app.ts`. Where an earlier module must call a later one (a widget redrawing the screen through
`draw()` from `main.ts`), it goes through `late.draw()`: the later module registers itself in
`late.ts`, with types taken from it. A module variable that another module changes has a setter
(`setDb`, `setDraw`); the computer page replaces some phone functions that way.

## Storage

`finance.db`: table `tx` has a column per field (unknown fields go to `extra`), `accounts` and `cats`
are JSON rows, `meta` holds settings. `save()` sends only what changed, applied in one transaction.
`data.json` of versions before 20 is moved on first start and kept as `data.before-sqlite.json`.

## Assistant

`web/data/assistant.ts`: chat with the Claude Messages API with one read-only tool, `query_records`,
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

`Lock.java` keeps a salted PBKDF2 hash of the PIN; `web/ui/lock.ts` draws the lock screen; biometrics use the system
`BiometricPrompt` (Android 9+; `stubs/` only lets the old android.jar compile it). A forgotten PIN is reset after confirming the phone's screen lock. The database itself is not encrypted.

## Working from a computer (v34)

Settings → Connect a computer starts `WebServer.java` on the phone's Wi-Fi address while that screen is open. The browser gets
the same `assets/` with `js/pc.js` and `assets/pc/` (bridge over HTTP, styles). Access needs the 6-digit code shown on the
phone (five wrong tries stop the server); `PcApi.java` lists what the computer may call. Plain HTTP: home networks only.
Test: `python3 tests/pc_test.py`.

### Computer interface (v38)

`web/pc/`: `filters` (settings in `db.pc`, shared filters), `board` (overview and own charts), `table` (records table),
`desktop` (menu, layout, computer settings). None of it is in the phone bundle.

## Texts and languages

Every text the user sees is written once, in Russian, inside `T()`; texts kept in data (lists of
options, chart descriptions, account types) are marked `N()` and shown through `T()` later. Their
English and Belarusian versions live only in `web/i18n/strings.ts`. Changing parts use
placeholders: `T("Расходы за {n} дней", { n })`. `npm run i18n` fails on a Russian text outside
`T()`/`N()`, on a text without a translation and on a translation nothing uses.

## Development

    npm ci
    npm run build       # esbuild: web/*.ts -> assets/js/app.js, pc.js (build.sh runs it too)
    npm run check       # Prettier, tsc, ESLint (typescript-eslint) and the build, as CI does
    python3 tests/test_app.py

In the browser console and in tests, `window.__talers` reaches every export by name.
