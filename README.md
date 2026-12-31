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

A damaged database is never deleted: the app's own error handler renames it to `finance.db.damaged-N` and marks the
fact. Until the user has chosen (restore a backup, save the damaged file, start over) nothing is written, on the phone or
a connected computer, and while a file put aside exists no photo is pruned.

An imported file is checked before it replaces anything (`web/data/check.ts`): wrong settings of looks are dropped, wrong
records or money refuse the file. The records as they were go to `before-import.json` first and can be brought back.

## Assistant

`web/data/assistant.ts`: chat with the Claude Messages API with one read-only tool, `query_records`,
answered locally. The API key is encrypted with an Android keystore key (`Secret.java`) and only
Java reads it (`Claude.java`).

## Build

    KEYSTORE_PASS=... ./build.sh        # out/Talers_v1.0.57.apk

`build.sh` keeps the key out of the environment of `npm ci` and of the bundler, then `sign.sh` signs.
`build.sh unsigned` stops before signing and needs no key.

**Releases** are made on GitHub (`.github/workflows/release.yml`): raise `version` in `package.json` (`npm version --no-git-tag-version 1.0.58`),
add its section to `CHANGELOG.md`, push, then push the tag `v1.0.58` or press Run workflow on the "release" action. It runs
every check, then three jobs: one builds the unsigned APK with npm and no secrets, one signs it with the key from the
secrets `KEYSTORE_B64` and `KEYSTORE_PASS` without npm and makes sure that it is the key of the earlier versions, one
publishes the APK with its SHA-256. Actions are pinned to commits. 1.0.57 is version code 10057 for Android.

Keep the keystore: an update must be signed with the same key as the installed app.

## Test

    pip install playwright==1.63.0 && playwright install chromium
    apt-get install libandroid-json-java libxerial-sqlite-jdbc-java libslf4j-java
    npm test

- `tests/release_test.mjs`: the signing key stays away from npm; actions are pinned.
- `tests/lock_test.py`: nothing outside the lock can be reached or read, also when the data is damaged, and
  `Bridge.java` refuses the data while locked (on the JVM, `tests/jvm/bridge/`).
- `tests/damaged_test.py`: a file that is not a database is put aside by the real `FinanceDb.java`, and the app takes
  no input until the user chooses.
- `tests/import_test.py`: every field of a full backup is spoiled in turn; the import is refused or the app starts.
- `tests/test_app.py`: the app in a browser with `tests/stub.js` for the Java bridge; `FinanceDb.java` also runs for
  real on the JVM (`tests/jvm/`). Includes the migration check, Drive staging failures and the window functions the
  Android shell calls.
- `tests/mm_test.py`: Money Manager files: export with SQLite, read back, convert; transfers, adjustments, repeated
  exports, the merge policy, the equality rules, checks on imported rows.
- `tests/rights_test.py`: no SQL is taken from the page or the computer, the computer's requests to Claude stay within
  the assistant's limits, the phone's page loads nothing but its own files.
- `tests/credit_test.py`: overdraft and instalment accounts with a limit.
- `tests/instalment_test.py`: what is left of an instalment purchase follows the money paid.
- `tests/rule_edit_test.py`: editing a recurring rule keeps its schedule and adds no debts in paid months.
- `tests/upgrade_test.py`: data made by 1.0.64 opens with the same balances.
- `tests/undo_test.py`: a deleted record comes back with all its fields and what counted it; reset of the style.
- `tests/pause_reset_test.py`: a rule back from the archive works, and deleting the records adds no debts.
- `tests/balance_now_test.py`: the balance now on the screens, all records on Accounts, limit colours.
- `tests/loan_due_test.py`: Payments shows which loan payments were made, made in part, or missed.
- `tests/loan_forecast_test.py`: unpaid loan payments are in the forecast, the planned total and the reminders, once.
- `tests/delete_refs_test.py`: deleting a category moves every link to it; deleting an account tells the net worth change.
- `tests/account_test.mjs`: sums and dates of instalments, grace periods, deposits, investments.
- `tests/rates_test.py`: rates typed by hand, partial repayments, the archive of debts.
- `tests/accounts_test.py`: their windows, debts between people, the calendar, reminders, the forecast.
- `tests/charts_test.py`: the user's own charts, all categories or some put together, ring and circle.
- `tests/goal_accounts_test.py`: a goal on several accounts and currencies, editing its history.
- `tests/loan_close_test.py`: closing, totals, penalties, principal paid ahead.
- `tests/pc_https_test.py`: certificates checked by OpenSSL, Python and Chromium, the encrypted connection.
- `tests/loan_interest_test.py`: one interest category for several loans, payments of two records.
- `tests/sync_test.py`: the phone and a computer at once; `tests/pc_ui_test.py`: the computer's interface.
- `tests/pc_test.py`: the computer connection with the real `WebServer.java` (`PC_DATA=file.json` for own data).
- `tests/drive_test.py`: `Drive.java` and `Staging.java` against a fake Drive: generations, failures, checksums,
  pagination, pruning, staging during uploads.

CI (`.github/workflows/check.yml`) runs all of them and builds the APK with a throwaway key. Not covered anywhere
but on a phone: the WebView itself, the Android keystore, AccountManager, JobScheduler, biometrics, the camera, the real
Google Drive and the Claude API.

## Tags, description, photos (v22)

Records have a note, a description (Money Manager `ZDATA`), tags (`TAG`/`TX_TAG`) and photos.
Photos are private JPEG files (`files/photos`, `Photos.java`). Copies of the records only name them; the backup
settings save and restore them as a zip of their own (`PhotoArchive.java`). `PhotoProvider` only lets the camera write the capture file.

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

From the fifth wrong PIN on every wrong one is followed by a pause, 30 seconds growing to an hour with every five
(`LockPolicy.pause`). It runs by the time since the phone started, so setting the clock does not shorten it, and a restart
of the phone begins it again. With the PIN on the list of recent apps shows nothing; before Android 13 this also forbids
screenshots.
The lock screen is up before the records are read, and while it is up everything else on the page is `inert` and hidden:
no focus, no touches, nothing for a screen reader.
Java does not rely on that: until the PIN `Bridge.java` refuses every call of the phone's page that reads, changes or
sends out data, and the page reads the records only after the PIN. A connected computer has a bridge instance of its
own, so "Lock now" on the phone does not stop it.

## Working from a computer (v34, reworked in v56)

Settings → Connect a computer starts `WebServer.java` on the phone's Wi-Fi address. It lives in a foreground service
(`PcService`), not in a screen: switching apps, leaving Talers or turning the display off does not end it; the button in
the app, in the notification, "Log out" on the computer, five wrong codes before anybody logged in, half an hour with nothing done on the computer
or a full reset do. A code lets in once: the phone shows a new one after every login and says that somebody came in. The
page asks for changes all the time, so it sends how long ago its user last did something (`X-Idle`), and only that
prolongs the session. A full reset also destroys the certificate authority's key (`PcKeys.forget`). The browser gets the
Strangers on the network cannot hold the server up or end a session: a request line with headers has 5 seconds as a
whole, one address has 10 connections, and while somebody is logged in wrong codes end nothing but make further logins
wait (30 seconds, doubled with every further one, up to 15 minutes). A login whose origin the browser does not name is
taken only with a one-time value from our login page. Ending the connection closes what is open. The browser gets the
same `assets/` with `js/pc.js` and `assets/pc/` (bridge, styles) after the 6-digit code shown on the phone; `PcApi.java`
lists what it may call. Over HTTPS with the
phone's own certificate, or plain HTTP when that is turned off (see "Data protection").

### The phone and a computer at the same time

Both hold a copy of the data and both may change it.

- **Revisions** (`FinanceDb.java`). Every committed change gets the next number. Table `sync` keeps the current one,
  `changes` the number that last touched each record, setting and list. Both are service tables: no data column changed,
  older databases get them at the first start, JSON backups and Money Manager files do not contain them. A write names
  the revision it was made on and is applied in one transaction, or refused as a whole when the database has moved on.
- **Merging** (`web/core/merge.ts`, `web/data/sync.ts`). A refused page fetches only what is new (`since`) and merges
  three ways: what it started from, its own version, the database's. Different records, different fields of one record,
  different properties of an account, different budgets combine. The money part of a record (type, accounts, amounts,
  value in rubles) is taken whole from one side.
- **Conflicts** (`web/ui/conflicts.ts`). The same thing changed differently, or deleted here and changed there: the
  database keeps its version, the other one goes to `db.conflicts` and the user chooses (one, the other, or both
  records). It is stored, so it survives a restart and can be decided on either device. Only settings of looks and habits
  (`LOOKS` in sync.ts) are settled silently, in favour of the page that saves last.
- **Seeing each other's changes**. While a computer is connected each page asks for the revision every 2 seconds
  (10 when hidden) and fetches only when it changed. The screen is drawn anew without a reload; not while something is
  typed on it, and data does not change under an open window. A form remembers the record it was opened on and merges
  when it is saved.
- **Without a connection**. The computer saves through a queue, one request at a time, without blocking the page. When the
  phone cannot be reached the page stays usable, keeps the changes (also over a reload of the tab), warns on leaving, and
  sends them later; a new code is asked for in the page. An answer lost after the write was done is recognised: no second
  record, no false conflict. A recurring payment confirmed on both devices is one record.
- **Lock** (`LockPolicy.java`). While a computer is connected, coming back to the app does not ask for the PIN; once the
  connection has ended the usual rule (15 seconds) is back, also for time spent away before. "Lock now" in the settings
  works at any time. Ending the connection does not reload the phone's page.

Still synchronous on the computer: reading everything at the start, the Money Manager base file, building a Money Manager
backup. They block that browser tab for the time of the request, not the phone. Making them asynchronous means making
`load()` and `backupOps()` asynchronous for the phone too; that is the next step if the start gets slow.

### Computer interface

`web/pc/`: `desktop` (menu, top bar, keyboard, settings of this computer), `sections` (the menu's groups), `panel` (the
panel at the right), `entry-panel` (record form), `details-panel` (one record, one account), `combo` (fields that search
a list), `table` (records), `filters`, `palette` (Ctrl+K, list of keys), `board` (overview), `pages` (accounts, budgets,
charts, goals, loans), `connection` (saved / saving / no connection), `drop` (lists), `bits`. None of it is in the phone
bundle, and `db.pc` keeps the computer's settings apart from the phone's.

- Records are checked and made by the phone's own code (`entryDefaults`, `saveEntry` in `web/screens/entry.ts`), also for
  changes in the table and in bulk. Amount fields take sums (`12,5*2+3`) through the calculator's parser, no `eval`.
- Keys: N new record, Ctrl/Cmd+K search and commands, / search records, ? list of keys, Esc closes; in the form Enter
  saves, Shift+Enter saves and starts the next, Ctrl/Cmd+Enter saves from any field; in the table arrows, Shift+arrows,
  Space, Ctrl/Cmd+A, Enter, E, F2, Delete. Single keys do nothing while typing.
- Widths: from 1200 px the panel stands beside the page, below it lies over it; below 1100 px the menu shows icons and
  columns go under each other; below 860 px the search is an icon and tables keep the most needed columns.

Tests: `node tests/merge_test.mjs`, `python3 tests/sync_test.py` (two pages on the real server and database),
`python3 tests/pc_ui_test.py` (the interface), `python3 tests/pc_test.py` (the connection, access rules).

Android's and Google Play's requirements are in [docs/android-requirements.md](docs/android-requirements.md), the way
back from a bad release in [docs/rollback.md](docs/rollback.md).

## Data protection

What protects what, honestly:

- **Entry PIN** (`Lock.java`): a salted PBKDF2 hash; it locks the interface, it does not encrypt anything. Anyone
  with the phone's files (root, a debugging connection) can read `finance.db`.
- **Database**: plain SQLite in the app's private folder, protected by Android's app sandbox and the phone's own
  storage encryption. Not encrypted by the app: that would need SQLCipher (a native library), a migration of the
  existing file with a recovery path, and a key in the Android keystore that is lost with the phone. Worth doing only
  if the threat is a rooted or forensically read phone; not done yet.
- **The page and the computer** (`MmSql.java`, `ClaudeLimit.java`): every SQL statement for Money Manager files is
  written in Java, the page only names what to add or change. The phone's page has a Content-Security-Policy: its own
  files, no network. From the computer Claude may be asked on the phone's key only with the assistant's models, answer
  length and tools, in a request of at most a million characters.
- **API key** (`Secret.java`): AES-GCM with a non-exportable Android keystore key.
- **Android backup** (`res/xml/backup_rules.xml`): Auto Backup to the user's Google account keeps the records,
  settings, PIN hash and Money Manager file; it leaves out receipt photos (they would use up the 25 MB quota and stop the
  whole backup), the Drive staging copies, the encrypted API key
  (undecryptable elsewhere) and the Drive account and schedule. On Android 9+ the backup is end-to-end encrypted with
  the phone's screen lock. Device-to-device transfer on Android 12+ copies everything (the rules for it,
  `dataExtractionRules`, need a newer build tool than the android-23 `aapt` this project uses).
- **Computer connection** (`WebServer.java`): 6-digit code, five tries; a 192-bit random session token in an
  `HttpOnly; SameSite=Strict` cookie, valid 12 hours, replaced by every new login and gone when the connection is
  stopped; `Host` and `Origin` checked on every request, a custom header required on every POST (no cross-site
  requests), a strict Content-Security-Policy, no token in URLs or logs. Encrypted unless turned off, see below; without
  encryption anyone on the same network who can capture traffic sees the code, the cookie and the records.
- **HTTPS for the computer** (`Certificates.java`, `PcKeys.java`). No public authority certifies a home address, so the
  phone has its own: an EC P-256 key made in Android's keystore (not exportable, not in backups) and a certificate
  limited by name constraints to 10.0.0.0/8, 172.16.0.0/12 and 192.168.0.0/16 and to servers. Every connection gets a
  new key and a 90-day certificate for the phone's address of that moment; TLS 1.2 and 1.3 only. The app is served on
  port 8443; port 8080 then has nothing but the instructions and the authority's certificate, and never takes the code.
  The user installs that certificate once. It is downloaded over plain HTTP, so somebody on the network could swap it:
  the phone shows its SHA-1 and SHA-256 to compare before installing (Windows shows the SHA-1 itself). Without
  installing, the traffic is still encrypted, but the browser warns and nothing proves that it talks to the phone. If the
  certificate cannot be made, the connection is refused, never quietly downgraded; the switch is in the computer
  settings. A new phone or reinstalled app makes a new authority: delete "Talers phone …" from the computer's
  trusted ones and install the new one.

## Accounts with a limit (1.0.59)

An account of the type "Overdraft and instalments" may have a `limit`. `credit()` in `core/model.ts` turns the balance of
its records into what is owed and what is left; `limitAs` says what that balance is: the debt with a minus (by default,
zero means nothing owed) or `"left"`, the money still to be used (the whole limit means nothing owed). The app shows the
money available (`shownBalance`; the debt with a minus when `limitShow` is `"debt"`) and counts `worthOf` in net worth: the debt with a minus, or with `limitCount: "left"` the money
available. For days before the account's first record it is worth nothing (`worthThen`). Borrowed money cannot be set
aside for goals; the forecast warns when the limit runs out, not at zero. The balance is coloured against the limit (`limitTone`): less is
red, equal is the theme's colour (blue in the standard style, whatever accent is chosen), more is green. The bar (`creditBar`) shows the debt below the limit; from the limit up it is full in the
sum's colour, the part above the limit green. Without a limit, and for other types, nothing
changes. Money Manager has no such fields: its files carry the records, not the limit.

## What an account is for (1.0.60)

Dates and sums are pure functions in `core/accountcalc.ts`; `core/accountplans.ts` applies them to the data, and
`screens/account-plans.ts` has the windows. Everything is kept in fields of the account, debts between people in `db.owes`.

- **Instalments** (`parts`, accounts with a limit): a payment is the sum divided by the months, rounded down, the last one
  takes the rest; or the bank's own payment. `paid` maps a payment's number to the id of its record, or to `""` when it was
  marked without one. Delete the record and the payment is due again. What is left is the purchase less
  the sums of those records (`sums` keeps the sum of a payment marked without one), shared by the payments not made yet.
- **Grace period** (`grace`): the debt of each closed statement less what has come in since, due so many days later or by
  a day of a month. Instalment purchases are left out, they have dates of their own. A payment marked without a record
  counts as if the balance knew of it, so the sum can be too big, never too small for that reason.
- **Deposits** (`deposit`, savings): interest by days on the balance of the day, a year is 365 days; added monthly, paid out
  monthly or at the end. The days ahead use today's balance. Tax is not counted.
- **Investments** (`hold`): the balance of the records is the money put in; the gain of the holdings over their purchase
  price is added to it in `shownBalance` and `worthOf`. `gains` notes the gain on the days it changed, so that net worth in
  the past does not move. A sale turns the gain into a balance correction. Prices are typed by the user.
- **Debts between people**: with records they are transfers between the user's account and the account the user chose for
  the debt (`acc`); without records only a list. `moveOwe` moves the records of a debt to another account. Accounts with
  `people` were made by 1.0.60 itself; nothing makes them now.

`dues(to)` gives everything not paid yet for the calendar, lists and reminders; the forecast takes those whose accounts
are known. The types `Card` and `Debit Card` are shown as `Accounts` (`typeOf`), the stored name stays for Money Manager
files. Those files have none of these fields: on import, accounts that are still there keep theirs (`ACC_OWN`).

## A tap on an account (1.0.63)

`db.accTap` says what `tapAccount` (`screens/account-view.ts`) opens: the records (default), `"settings"`, `"chart"` or
`"all"`. `yearBalance` gives what the account showed at the end of each of the last 365 days, in its own currency; days
before its first record are empty, records dated ahead are left out; a swipe or the arrows go a year back or forward. The computer's account panel has the same line.

## A currency without a rate (1.0.68)

`bynRate` in `core/model.ts` answers 0 while a currency has no rate, and nothing treats that as 1: `toByn` and
`exchange` give 0 (screens say "no rate" next to what a total leaves out), and no account or record in such a currency
can be made until there is one. An exchange with a side in rubles takes its value from that side. A Money Manager file
must give a number, so 1 for a foreign currency is read as "no rate".

`screens/old-rates.ts` (1.0.69) lists records whose `byn` equals `amt` in a foreign currency and recalculates the chosen
ones after a confirmation; the earlier values stay in `db.recalcUndo` as `[before, after]`.

## Rates typed by hand (1.0.64)

`ui/rate-line.ts` has the rate of a transfer between currencies. It is said in rubles for the foreign currency (for 100 of
it when one is worth less than 0.1), otherwise for the dearer one. Two sums and a rate stay together: the first sum or the
rate works out the second, the second works out the rate (`linkedSums`, `linkRate` for the record forms); when a debt is
paid back the rate stays and the sum of the debt follows. The rate itself is not stored, a transfer has its two sums.
`keepRate` changes the app's rate and notes in `db.rateBy` whether it came from a bank or by hand. A paid debt leaves
the list only by `archived`; it comes back when one of its repayments is undone.

## Parts of a chart (1.0.58)

Charts show every category. `customData()` cuts only what the user asked for: `top` groups, `partTop` colors, and the
values in `merge`; what is left out is one gray "Other" (`rest: "join"`) or not shown and not in the total (`"hide"`).
Dates, sizes and types are never cut. Comments alone have a ceiling (100 groups, 20 colors) and then an "Other". A chart
without `rest` was saved before 1.0.58: its `top: "10"`, the old default, is read as all (`upToDate`). Colors past the
palette's 16 are its lighter and darker shades (`colorAt`). `chartSets()` makes the pictures of the phone and of the
computer alike. The scale of values (`web/ui/scale.ts`: from zero, by the data, logarithmic, own bounds) is kept per chart: in
`db.scales`, in the user's own chart, or in the computer's settings for its overview. For the ready charts `db.joinSmall` and `db.pieFull` keep the choice made by the buttons above them.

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
- _linked_ goal: its moves set aside parts of the balances of one or more accounts (`accs`), each move on one account
  (`acc`) and in that account's currency. The goal has a currency of its own: what is held elsewhere is shown in it at
  the current rates, so a change of a rate changes the progress, never the moves. A goal stored before 1.0.57 (one
  `acc`, moves without an account) is read as a list of one. An account that still holds the goal's money cannot be
  taken off; a deleted one can, and what it held is written off with a move. Moves of all goals of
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
schedule then restarts from it over the contract's remaining payments. Earlier checks are kept and any of them can be deleted: the schedule then restarts from the one before, or follows
the contract when none is left (the debt then comes from the loan account). Records are untouched.
Installments are labelled planned or past; the actual payments of a month are shown next to the planned ones, never
split into principal and interest by guessing.

**Closing a loan (1.0.57).** `closed: {date, at}` in the loan takes it out of the active ones: lists, home, calendar,
forecast, choices in records; records after that day are never matched to it. Nothing is frozen or copied: `loanReport()`
works the totals out from the contract and the records, so a corrected record corrects them. It puts the contract's
schedule (principal, interest with fees) next to what the records say for each payment, up to the last one due or paid,
with the payments that were not needed; counts late payments (days after the date the due principal was all there) and
payments without a record; and gives the saving: the contract's interest less the interest of the same schedule with the
early repayments put in, up to the closing day. Real interest is compared with the contract only when every payment has
it recorded. A penalty is an expense marked `fine` in the loan's `marks`: a third record of a payment, or an interest
record marked so later; it is never counted as interest.

**Principal paid ahead (1.0.57).** `earlyStrategy: "ahead"`: what is paid over the principal due goes towards the next
payments. The contract's principal schedule stays; each payment's principal is what brings the debt down to the
contract's balance after it, or nothing when the debt is there already, so a double payment is followed by one of
interest only. Interest is counted on what is really owed. The surplus is read from the transfers, nothing has to be
marked; a check of the debt keeps the contract's balances as the targets.

**Dividing a payment by hand (1.0.59).** The payment window has a field for the part of the principal repaid early: the
surplus over the schedule is suggested, anything up to the whole principal can be typed. Any transfer or interest record
of a loan opens in it ("Split"), and the other half written separately on the same day from the same account is found and
linked. The record form has the same field next to "Early repayment"; empty means all of it.

**Interest and whole payments (v57).** One interest category can serve any number of loans. `interestBook()` gives an
expense in it to the loan the user marked (the same `marks` by record id), else to the only loan of the category, else
to the only one running on that day, else to the one whose scheduled interest is close (within 30%) and clearly closer
than any other's (`guessInterest`); the rest is "Interest without a loan", to be applied or turned down. Yearly and
monthly interest of a loan come from there. The record form shows the loans of a shared category with their scheduled
interest and the guess chosen; saving a new record keeps the choice as a mark. "Add a payment"
(`web/screens/loan-pay.ts`, from the loan, the calendar, a transfer, Ctrl+K) writes two ordinary records at once: a
transfer of the principal to the debt account and an expense of the interest, linked by the same `pay` value (kept in
the record's extra fields, not in Money Manager files). Whole sum, principal and interest are suggested by the schedule
and can all be typed: the one typed longest ago is worked out from the other two. The form and the details of either
record open the payment as a whole; its date and account change on both, deleting asks about one or both. When the
paying account is in another currency, the charged sum is shared between the records in proportion.

**Payments in the records (v53).** Transfers to the loan account from another account are the loan's payments. Several
loans can share one account: a transfer belongs to the loan the user marked, otherwise to the only loan whose period
(start to a month and a half after the last payment) holds it, otherwise to the loan whose contract payment is nearest
(days ÷ 30 + relative difference from the planned principal). Each loan keeps the user's marks by record id
(`marks`: its payment / early repayment of an amount / not this loan); records are never changed. Transfers no loan
takes are listed for the user to assign. Each transfer belongs to the contract payment with the nearest date; the
schedule then shows, per payment, the planned principal and what arrived: as scheduled (within 1 % or one unit),
below, above, missing, ahead. An amount above the schedule can be marked as an early repayment (by default it is not:
some people transfer the whole payment); marked early repayments become extra payments of the plan on that payment,
with the loan's choice of a shorter term (default) or a smaller payment, and scenarios are compared on top of them.
Transfers no loan takes can be applied to a loan or turned down (then they are listed apart and can still be
applied). Only transfers to the account set in the loan count. A loan is paid either on its payment day (a transfer
counts for the nearest payment date) or by it (every transfer of the period after the previous payment day up to
this one counts for it). The record form has "Loan payment" for transfers: choosing a loan sets the target account to
the loan's and marks the record (optionally as an early repayment); unticking it says the transfer is no loan payment.
With one loan on the account its balance is the debt; with several, each loan's debt is its starting principal (or
the last check) less what was paid to it since.

Tests: `node tests/plan_test.mjs` (reference values computed independently with Python's `decimal`, invariants on
400 random loans and 300 random account allocations), `python3 tests/plans_ui_test.py` (screens, validation,
linked goals, persistence, JSON backup, Money Manager import), `tests/pc_test.py` (both on the computer).

## Recurring payments and the payment calendar (v50)

Three things are kept apart: a **rule** (what repeats and how), an **expected payment** (one date of a rule, worked out
on the fly) and an **actual record** (an ordinary transaction). Expected payments never change balances, totals,
budgets or charts; only paying one creates a record. Rules are a setting, `db.recurring` (the `meta` table), so JSON
and Google Drive backups carry them, older backups restore with none, the Money Manager import keeps them, and they are
never written to Money Manager files. No schema change, no migration. Deleting a rule never deletes its records.

**Rules** (`web/core/recurring.ts`): name, type (expense, income, transfer), amount and currency of the account, account
(and target account and its amount for a transfer between currencies), category, note, optional loan, status (active,
paused, archived), pauses, reminders (days before), created/updated, per-date decisions and the rule it continues.

**Dates** (`web/core/recurcalc.ts`, pure, UTC calendar days so time zones and DST never shift a date): every N days,
weeks, months or years from the start (daily, weekly, every 2 weeks, monthly, every 2/3/6 months, yearly and custom
are presets of this); for months/years the day is the start's day, a given day, the last day or the nth weekday
("second Tuesday", "last Friday"). A day past the end of a month falls on its last day (31st → 28/29 Feb, 30 Apr);
29 Feb in other years is 28 Feb. Limits: end date or number of payments. Dates are always counted from the start, so
any window gives the same dates (no stored generation, nothing to duplicate, nothing lost if the app was not opened:
past unpaid dates show as overdue).

**Expected payment**: key `rule|date`, status upcoming, due (today), overdue, paid (income: received), skipped, cancelled ("Не будет"), paused. Paying
asks for amount, date, account, category and note, creates one record and marks the date paid in one save: paying a
date already paid is refused, and if saving fails both the record and the mark are rolled back. The values that were
expected are kept with the mark. If the record is deleted later the date shows overdue again ("record deleted") and can
be paid again; a paid date with its record cannot be reopened. Skip and cancel create nothing. Several dates can be
paid or skipped at once.

**Checking against the records**: an open expected payment (four months back to a week ahead) is offered the
records that look like it: same type and account (or, for income and expenses, the same category from another
account), amount within 15 %, date within the rule's slack (7 days for monthly and longer rules, 2–4 for weekly,
none for daily). Each record is offered for one payment, the closest pairs first. "Link" marks the payment paid by
that record (nothing new is recorded); "Not this" stops offering it for that payment. Rules can be deleted from the
rule list, the rule form, the payment window or the rule window; their records stay.

**Changes**: "only this payment" stores a change for one date (amount, account, category, note, another date). "This
and following" (from today: from the next date of the old schedule) ends the rule and starts a new one that keeps the
start date, so the day of the month, the weeks of "every other week" and the count of a payment limit stay; later
decisions move with it. "The whole rule" changes the rule itself but never what paid dates show: after another day is
chosen, the new days begin after the period of the last decided date and dates left unpaid before it stay. Both mark
where the new days begin in `repeat.since`. Pause (a range of dates with no payments), resume, finish (end today),
archive; taking a rule out of the archive ends an open pause. "Delete records only" leaves paid dates, instalment
payments and received payouts paid: their marks become `""`, not a record's id.

**Screen** "Payments": summary (overdue, today, 7 and 30 days, expected income/expense/transfers by currency, planned
net in BYN, marked as planned), month, week, list (7/30/90 days, filters by type, account, category, rule, status,
paid shown or hidden), rules (sorting, active/paused/archived), forecast. Loan schedules are shown on their dates
(🏦), with the state the records give each payment: paid (✓, no longer expected), paid in part, missing, expected. Status is shown by a sign as well as colour. The home screen block "Upcoming payments" can be turned off.

**Balance now**: `balances()` in `core/model.ts` counts records up to today, and every screen, the computer and the
assistant take "now" from it. Records dated later and overdue payments are told in a line under the balance
(`pendingNote`). "Accounts" (both screens), the account card and the account settings are the exception: they use
`balances(ALL_TIME)`, so records dated ahead are already in their sums and the line under the capital says so.

**Loans** (`loanDues` in `core/recurring.ts`): payments not made yet are in the forecast (taken from the account of the
last payment), the planned total and the reminders (`remind` of the loan, a day before by default). A recurring payment
linked to the loan, or a transfer to its account, stands for the loan payment within 15 days, so it counts once.

**Forecast**: balances of records up to today, plus records dated later, plus expected payments (overdue ones counted
today) per day to 7/30/90 days or a date; transfers move money between accounts and never change the total. Accounts
going below zero are flagged. It is an estimate: rates are today's, unplanned spending is not included.

**Reminders**: per rule on the day and/or 1, 3, 7 or any number of days before. The web part works out the reminders of
the next 60 days (id `rule|date|days`, and `rule|date|late` for the day after a payment that was not made) and hands
them to Android (`Store.remindersSet`). Each is shown at the chosen hour (9:00 unless changed in the general settings)
by a JobScheduler job set for it, with a periodic one behind; Android may delay either to save the battery. Each is
shown once (missed ones up to 3 days late) and those no longer in the list are forgotten, so editing, pausing or
deleting a rule updates them. The sum is left out when amounts are hidden, and a locked screen that hides private
content never shows it. Without the notification permission nothing
is shown by the system, the app still shows overdue and due payments; on the computer a message is shown on opening.

Tests: `node tests/recur_test.mjs` (date rules), `python3 tests/payments_ui_test.py` (form, paying, duplicates, failed
save, bulk, edit scopes, deleted records, pause, forecast, reminders, persistence, backups), the reminder queue in
`tests/drive_test.py`. Not done: rules shared with Money Manager, exchange-rate forecasts.

## Windows

Sheets and dialogs follow a swipe down and close when pulled far enough (`web/ui/swipedown.ts`); the pull only
starts when what is under the finger is scrolled to its top. The side menu opens from the left edge; rows of the
order settings can be held and dragged (`web/ui/sortable.ts`).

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
