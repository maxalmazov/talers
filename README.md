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
    apt-get install libandroid-json-java libxerial-sqlite-jdbc-java libslf4j-java
    npm test

- `tests/test_app.py`: the app in a browser with `tests/stub.js` for the Java bridge; `FinanceDb.java` also runs for
  real on the JVM (`tests/jvm/`). Includes the migration check, Drive staging failures and the window functions the
  Android shell calls.
- `tests/mm_test.py`: Money Manager files: export with SQLite, read back, convert; transfers, adjustments, repeated
  exports, the merge policy, the equality rules, checks on imported rows.
- `tests/pc_test.py`: the computer connection with the real `WebServer.java` (`PC_DATA=file.json` for own data).
- `tests/drive_test.py`: `Drive.java` and `Staging.java` against a fake Drive: generations, failures, checksums,
  pagination, pruning, staging during uploads.

CI (`.github/workflows/check.yml`) runs all of them and builds the APK with a throwaway key. Not covered anywhere
but on a phone: the WebView itself, the Android keystore, AccountManager, JobScheduler, biometrics, the camera, the real
Google Drive and the Claude API.

## Tags, description, photos (v22)

Records have a note, a description (Money Manager `ZDATA`), tags (`TAG`/`TX_TAG`) and photos.
Photos are private JPEG files (`files/photos`, `Photos.java`); `PhotoProvider` only lets the camera write the capture file.

## Google Drive backup (v25)

`DriveSync.java` signs in with the phone's Google account (`AccountManager`, scope `drive.file`: only files the app created)
and uploads to a `Talers` folder, manually or by a `JobScheduler` job (daily/weekly). The last 30 copies are kept.

`Staging.java` holds what waits for upload as generations in `files/cloud`: `gen-ID/` with `data.json`, `data.mmbak`
when one is wanted, and `manifest.json` (ID, time, format, size and SHA-256 of each file); `current` names the newest
complete one. A generation is written to `tmp-ID/`, read back and checked, renamed and only then made current, so the
JSON and the .mmbak always come from one snapshot and a failure keeps the previous copy. If the Money Manager file
cannot be built, nothing is staged and the error is shown; the records stay marked as changed. Uploads pin the
generation they read, check that Drive reports the same MD5 and size, and only then trash copies beyond the newest 30
(only files named `Talers-YYYY-MM-DD.json/.mmbak`, every page of the listing). Copies staged by older versions are
adopted as the first generation. Test: `python3 tests/drive_test.py` (fake Drive server).
No client id is in the code; the Google Cloud project needs the Drive API and an _Android_ OAuth client with the
package name `by.finance.app` and the SHA-1 of your signing key.

## Entry PIN and biometrics (v30)

`Lock.java` keeps a salted PBKDF2 hash of the PIN; `web/ui/lock.ts` draws the lock screen; biometrics use the system
`BiometricPrompt` (Android 9+; `stubs/` only lets the old android.jar compile it). A forgotten PIN is reset after confirming the phone's screen lock. The database itself is not encrypted.

## Working from a computer (v34)

Settings → Connect a computer starts `WebServer.java` on the phone's Wi-Fi address while that screen is open. The browser gets
the same `assets/` with `js/pc.js` and `assets/pc/` (bridge over HTTP, styles). Access needs the 6-digit code shown on the
phone (five wrong tries stop the server); `PcApi.java` lists what the computer may call. Plain HTTP: home networks only
(see "Data protection").
Test: `python3 tests/pc_test.py`.

### Computer interface (v38)

`web/pc/`: `filters` (settings in `db.pc`, shared filters), `board` (overview and own charts), `table` (records table),
`desktop` (menu, layout, computer settings). None of it is in the phone bundle.

## Data protection

What protects what, honestly:

- **Entry PIN** (`Lock.java`): a salted PBKDF2 hash; it locks the interface, it does not encrypt anything. Anyone
  with the phone's files (root, a debugging connection) can read `finance.db`.
- **Database**: plain SQLite in the app's private folder, protected by Android's app sandbox and the phone's own
  storage encryption. Not encrypted by the app: that would need SQLCipher (a native library), a migration of the
  existing file with a recovery path, and a key in the Android keystore that is lost with the phone. Worth doing only
  if the threat is a rooted or forensically read phone; not done yet.
- **API key** (`Secret.java`): AES-GCM with a non-exportable Android keystore key.
- **Android backup** (`res/xml/backup_rules.xml`): Auto Backup to the user's Google account keeps the records,
  settings, PIN hash, Money Manager file and photos; it leaves out the Drive staging copies, the encrypted API key
  (undecryptable elsewhere) and the Drive account and schedule. On Android 9+ the backup is end-to-end encrypted with
  the phone's screen lock. Device-to-device transfer on Android 12+ copies everything (the rules for it,
  `dataExtractionRules`, need a newer build tool than the android-23 `aapt` this project uses).
- **Computer connection** (`WebServer.java`): 6-digit code, five tries; a 192-bit random session token in an
  `HttpOnly; SameSite=Strict` cookie, valid 12 hours, replaced by every new login and gone when the connection is
  stopped; `Host` and `Origin` checked on every request, a custom header required on every POST (no cross-site
  requests), a strict Content-Security-Policy, no token in URLs or logs. **The connection is plain HTTP**: anyone on
  the same network who can capture traffic sees the code, the cookie and the records. None of the checks above
  encrypt anything. Use it on a home network you trust.

  HTTPS follow-up design: a self-signed certificate generated on the phone (key in the Android keystore), its SHA-256
  fingerprint shown on the phone next to the code; the user compares it with the one the browser shows when accepting
  the certificate. The server would need an `SSLServerSocket` and the login page an explanation of the browser
  warning. Not done because without that comparison step a certificate warning teaches clicking through it, which
  would be no safer than HTTP.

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
