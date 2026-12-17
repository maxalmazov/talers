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

## Savings goals and loans (v48)

Both are planning data kept in `db.goals` and `db.loans`: settings like any other (`meta` table in SQLite), so JSON
and Google Drive backups carry them, older backups without them restore with none, and the Money Manager import
("replace all") keeps them. They are never written to Money Manager files: it has nothing to map them to. No database
schema change, no migration of existing data; records are never created or changed by either feature. A missing or
damaged list is made usable on read (`goals()`, `loans()`): defaults are filled in, nothing is dropped.

**Goals** (`web/core/goalcalc.ts` pure, `web/core/goals.ts` data, `web/screens/goals.ts`). A goal has a target in its
currency, an optional date, a status (active, paused, completed, archived), an icon, an order (its place in the list) and
a history of moves (money put aside, negative for taken out). Progress is never extra money:

- _independent_ goal: what its moves add up to; the money is somewhere in the accounts already, so it is not added to
  net worth;
- _linked_ goal: its moves set aside part of one account's balance, in the account's currency. Moves of all goals of
  an account cannot exceed its balance when made; if money is spent later, every goal gets the same share of what is
  there (rounded down), so together they never show more than the balance. Transfers and expenses on the account are
  not contributions. Archived goals hold nothing; a deleted account shows as such and holds nothing.

Calculations: remaining = max(target − saved, 0); percent = saved ÷ target; months to the date are calendar months plus
the rest of the days as a share of that month (31 Jan → 28 Feb is one month); per month = remaining ÷ months, per week =
remaining ÷ (days ÷ 7), both rounded up to a cent, at least one month/week ("everything by the date" when less is left).
Past the date and not reached: overdue, nothing "required". Completed or paused: nothing required. Forecast: net saving
of the last 180 days (or since the first move, if younger) per day; none with less than 30 days of history or no net
saving; on track = forecast ≤ date. Totals of the screen convert through `db.rates` like the rest of the app.

**Loans** (`web/core/loancalc.ts` pure, `web/core/loans.ts` data, `web/screens/loans.ts`). Money in integer minor units,
the rate in basis points. Model, shown in the app with every schedule:

- interest of a month = principal owed × annual rate ÷ 12, rounded half away from zero to a cent ("30/360"); banks
  that count days will differ by a little;
- annuity payment = P·r ÷ (1 − (1 + r)^−n), rounded to a cent; with no interest P ÷ n rounded up; differentiated:
  P ÷ n of principal plus interest; the last payment always closes the loan exactly;
- payment dates: the payment day of each month, the last day in shorter months;
- extra payments repay principal on a payment date; after one either the payment is worked out again over the
  remaining payments ("lower payment") or the payment stays and the loan ends sooner ("shorter term");
- a fee with every payment and a one-off fee at the start are added to the totals;
- a floating rate is a list of known changes by date: a new rate applies to every interest period that starts on or
  after its date; an annuity payment is then worked out again over the payments left (a differentiated loan keeps its
  principal part); after the last known change the rate is assumed to stay. Scenarios can assume other future rates
  ("what if it rises by 2 points"): known changes after a scenario's first change give way to it;
- not modelled: grace periods, payment holidays, daily interest, insurance.

Scenarios (regular extra payments from a month that can change or stop later, one-off payments by month, a strategy)
are compared with the plan without extra payments: payment, interest, payoff date, payments saved, interest saved,
cost difference and the interest saved per unit of extra payment. Nothing is recommended.

Actual payments are the existing records, read the same way as the "Loan service" chart: transfers to the loan account
repay principal, expenses in the interest category are interest. A linked account gives the principal really owed.
"Check against actual" records the principal owed on a date (from the account or typed from a bank statement); the
schedule then restarts from it over the contract's remaining payments. Earlier checks are kept; records are untouched.
Installments are labelled planned or past; the actual payments of a month are shown next to the planned ones, never
split into principal and interest by guessing.

Tests: `node tests/plan_test.mjs` (reference values computed independently with Python's `decimal`, invariants on
400 random loans and 300 random account allocations), `python3 tests/plans_ui_test.py` (screens, validation,
linked goals, persistence, JSON backup, Money Manager import), `tests/pc_test.py` (both on the computer).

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
