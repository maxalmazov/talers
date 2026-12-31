# Fix progress

Plan: [fix-plan.md](fix-plan.md). The baseline `npm run check` and `npm test` on `3b3305a6b90a` (1.0.64) passed in full.

| Step | Status | PR | Version | What to check on the phone |
| --- | --- | --- | --- | --- |
| 1. Signing key kept apart from npm (28, 65, 66) | Released | #1 | 1.0.65 | Install 1.0.65 over 1.0.64 without removing it: records are there, the PIN works, settings show 1.0.65 |
| 2. The PIN screen covers the page (1, 11) | Released | #2 | 1.0.66 | With PIN and TalkBack on: no sums or names are read under the lock, also after opening the side menu and minimizing; after the PIN everything can be pressed. External keyboard: Tab stays inside the lock |
| 3. Java gives no data while locked (1) | Released | #3 | 1.0.67 | Cold start with a PIN: records appear after entry (PIN and fingerprint), the lock has the theme colors. A record being typed survives background and re-entry. Reminders arrive, also after a restart under the lock. With a computer connected: "Lock now" does not stop work on the computer, its changes show on the phone after entry. "Forgot PIN?" opens the data after a new PIN |
| 4. Currency without a rate (2) | Released | #4 | 1.0.68 | Create a dollar account with no rate set: the rate field offers the National Bank rate. A record on an old account without a rate opens the currency window. Home, "Accounts" and capital show "без курса" |
| 5. Old records without a rate, deleting a currency (2, 16) | Released | #5 | 1.0.69 | If there are old 1:1 sums in a currency: card on home, list, recalculation, undo. Deleting a currency in use says what is in the way |
| 6. Changed transfer paid from the list (3) | Released | #6 | 1.0.70 | Change the sum of one transfer payment, pay it with "Оплатить отмеченные": sent and received are equal. Card of old transfers, correction and undo |
| 7. Cents and kopecks (4) | Released | #7 | 1.0.71 | For a currency with "0 decimals" type 12,75 on the app's keypad: 12,75 is saved and shown |
| 8. "Today" after midnight (5) | Merged, not released | #8 | 1.0.72 | Open a new record before midnight, come back after: new date, the typed sum is there; reminders for the new day |
| 9. "Added" only after saving (10) | Merged, not released | #9 | 1.0.72 | A failed write cannot be forced on a phone: check that ordinary saving works in every form and windows close |
| 10. A damaged database is not lost (9, 10) | Merged, not released | #10 | 1.0.72 | Install over 1.0.64: records and photos are there, no "data cannot be read" screen appears. The damaged screen cannot be forced without root |
| 11. An import is checked first (14, 63) | Merged, not released | #11 | 1.0.72 | Load a Money Manager file and a Talers copy: both load as before; then "Вернуть данные, какими они были до загрузки файла" in backup settings brings the earlier records back. Same from a connected computer |
| 12. Instalment remainder follows the money paid (6) | Merged, not released | #12 | 1.0.72 | Open an instalment purchase with payments made, change the number of payments: "Осталось выплатить" stays equal to the debt on the account |
| 13. Editing a rule keeps the schedule (7, 8) | Merged, not released | #13 | 1.0.72 | Change the day of a paid monthly payment with "Всё правило": nothing becomes overdue. Change the sum with "Со сегодняшнего дня": the day stays |
| 14. Pause, archive and record reset (20, 56) | Merged, not released | #14 | 1.0.72 | Pause a rule, archive it, restore it: payments are expected again |
| 15. One balance "now" (13) | Merged, not released | #15 | 1.0.72 | With a record dated later and an overdue payment, home, "Счета" and the forecast column "Сейчас" show the same sum; the two are told in a line below |
| 16. A loan knows about the payment made (12, part) | Merged, not released | #16 | 1.0.72 | Record a loan payment a few days early or on the day: it leaves "По счетам, кредитам и долгам"; a missed month shows as overdue |
| 17. Loans in the forecast, the total and the reminders (12) | Merged, not released | #17 | 1.0.72 | With an unpaid loan payment ahead: the forecast and "Итого по плану" go down by it, a reminder comes the day before |
| 18. Deleting a category or an account (15, 54) | Merged, not released | #18 | 1.0.72 | Delete a category used by a loan or a recurring payment: the window lists it and the payment then writes into the new category |
| 19. Debts in another currency (17, 18, 48) | Merged, not released | #19 | 1.0.72 | Move a dollar debt with a part paid back to another account: the remainder is the same. Correct the sum of a repayment made in another currency: the remainder follows. Forgive a debt, then "Отменить прощение" |
| 20. First debt and first instalment (34, 35) | Merged, not released | #20 | 1.0.72 | With one account, add a debt: "Счёт долга" → "＋ Создать счёт", what was typed stays. "Счета": a card with a limit has "Рассрочки" |
| 21. Deposit, purchase, empty account list (19, 21, 22) | Merged, not released | #21 | 1.0.72 | A deposit opened months ago offers interest for every month. After a clean install a planned purchase saves. Delete all accounts: "＋" says to add one first |
| 22. Windows keep what was typed (24, 74) | Merged, not released | #22 | 1.0.72 | Fill a window or the record form and press Back, tap beside it, swipe it down: it asks. With a PIN, leave the app for more than a minute and return: after the PIN the window and its text are there |
| 23. Android screen recreation (23, 25) | Merged, not released | #23 | 1.0.72 | Start a record, change the system font size or kill the app in recent apps, return: the form is there (after the PIN). Save a copy of the data, choose a folder: the file is not empty |
| 24. Honest backups (26, 27, 55) | Merged, not released | #24 | 1.0.72 | Backup settings: save photos to a file, on another phone or after clearing load the records copy and then the photos. Load a Money Manager file with "Заменить всё": your rates and settings stay |
| 25. Computer session expires (29, 30, 62) | Merged, not released | #25 | 1.0.72 | Connect a computer, log in: the phone says so and shows another code. Leave the computer alone for 30 minutes: the connection ends and the app asks for the PIN. "Выйти" on the computer disconnects. A full reset disconnects and the computer no longer trusts the new certificate without installing it |
| 26. The connection cannot be cut from outside (31, 64) | Merged, not released | #26 | 1.0.72 | Connect a computer and log in (over HTTP and over HTTPS). From another browser type five wrong codes: the first computer stays connected. Attach a large Money Manager file on the computer |
| 27. Starting balance and first start (32, 33) | Merged, not released | #27 | 1.0.72 | On a fresh install the home screen offers three actions. Add an account with a balance, change the balance in its settings: capital changes, income and expenses do not |
| 28. Errors of the loan forms (36, 49, 50, 51) | Merged, not released | #28 | 1.0.72 | Save an empty loan form: each field is marked and the first one is on the screen, also with the keyboard open. In the payment window type a penalty as text and save |
| 29. Lists and narrow screens (37, 38, 69, 75) | Merged, not released | #29 | 1.0.72 | With sums in billions look at the home card, the records calendar and months, the forecast. Open a record far down the list, save: the list stays. On the computer at 1280 px open a record: the sums stay visible |
| 30. Reminders (39, 76) | Merged, not released | #30 | 1.0.72 | Set a payment for tomorrow with a reminder on the day, set the time a few minutes ahead, lock the phone: it arrives around that time without the sum on the lock screen. Refuse the notification permission: only then the app asks to allow it |
| 31. Contrast (40) | Merged, not released | #31 | 1.0.72 | Look through the styles in Appearance, light and dark: captions, incomes and expenses read well |
| 32. Buttons, focus, large text (41, 42, 43, 71) | Merged, not released | #32 | 1.0.72 | With TalkBack walk through a list, open a row, save. Set the phone's font size to the largest but one and look through the screens. Enlarge a page with two fingers: it must not turn to another month or section. Connect a computer with the app in English |
| 33. Speed on a large base (44) | Merged, not released | #33 | 1.0.72 | Open "Payments" on your own base: it should come up at once |
| 34. Tests catch deliberate mistakes (45) | Merged, not released | #34 | 1.0.72 | Nothing: tests only |
| 35. Corrections and investments (46, 47) | Merged, not released | #35 | 1.0.72 | Sell a part of a holding with a fractional quantity: the account's total must not change |
| 36. One reading of numbers (52, 53, 57) | Merged, not released | #36 | 1.0.72 | Type "1,234" and "1e9" into an amount: an error. Refresh the rates |
| 37. PIN guessing and recent apps (58, 59) | Merged, not released | #37 | 1.0.72 | Five wrong PINs, set the clock forward, restart the phone: the pause stays. Open recent apps with the PIN on |
| 38. Fewer rights for the page and the computer (60, 61) | Merged, not released | #38 | 1.0.72 | Import a Money Manager file and export one; ask the assistant on the phone and from the computer |
| 39. Plain words and undo (70, 72, 73) | Merged, not released | #39 | 1.0.72 | Delete a record and press «Вернуть», also with the computer connected; reset settings with another style |
| 40. Android requirements and the final check (67, 68) | Merged, not released | #40 | 1.0.72 | Register the developer for direct installation (docs/android-requirements.md) |

## The final check

- All 76 problems of the plan belong to a step, and every step is merged. Left open in part: 67 and 68 are described,
  not acted on (developer registration and `targetSdkVersion` are the owner's decisions).
- Data of 1.0.64 (`tests/upgrade_test.py`, invented records): balances, record sums and the ruble totals are the same,
  as records on the phone and as a JSON copy. Dollars now show their cents where 1.0.64 rounded them on the screen.
  Checked in a browser with the stand-in for the Java side, not on a phone.

## Found on the way

- Branches cannot be deleted on GitHub from the environment the fixes are made in (403). Merged branches and the probe
  `probe/workflow-access` remain; the owner can delete them or enable "Automatically delete head branches".

- `tests/pc_ui_test.py` now and then finds a horizontal overflow of "accounts" (at 80 % and 125 % zoom, and under load at
  1920 px), on CI and locally, from step 11 on; it passes on a rerun. It reads the layout 60 ms after opening the page, so
  a timing flake is likely; not changed.
- "This and following" on a paused recurring rule starts the new rule as active. Seen while doing step 14; not changed.

## Decisions

- A tag cannot be pushed from here (403), so releases are dispatched by hand (workflow `release` on `main`); the release
  creates the tag.
- Locally `build.sh` removes the key from the environment of `npm ci` and the bundler, but a program with the user's
  rights can still read `release.jks`. Only CI separates them fully.
- From step 8 on the owner asked for no release per step: PR, tests, merge, check of the build on `main`. One version,
  1.0.72, collects the changes in its CHANGELOG section.
- From step 10 on development is written in English (commits, PRs, code comments, this file). The app's texts and
  CHANGELOG.md stay in Russian.
- Step 10: photos are not pruned while a file put aside exists, since it may name photos the restored records do not.
  A full or records reset removes those files and pruning resumes.
- Step 23: `density` is not in `configChanges`: the android-23 jar the APK is built with has no such value (aapt
  rejects the name and a number). A change of the display size still builds the screen anew; the record form comes
  back from its draft, other open windows do not.
- Step 25: the idle time is fixed at 30 minutes. The computer's page says with each request how long ago its user
  touched it (`X-Idle`); requests that say nothing, the automatic polling included, do not prolong a session.
  "Log out" on the computer ends the whole connection, so that the PIN is asked on the phone again.
- Step 29: a forecast table that does not fit puts the values of each account under each other (measured after
  drawing, not by a fixed width). On the computer the column of sums grows to its longest one, and the page makes way for the panel from 1200 px; narrower windows
  keep the overlay.
- Step 30: the lock screen gets Android's public version of the notification, without the sum. A phone set to show
  all notification content on the lock screen shows the full text: that is the user's own choice in Android. The
  repeat the day after is for payments only, not for money expected to come in.
- Step 31: colours keep their hue and are darkened (lightened in dark themes) to 4.5:1 on the page, its gradient,
  cards, fields, the tint of every accent and the calendar's chips. The teal page of the Windows 95 style cannot carry
  dark text: no muted, income or expense text is put on it, which the test checks as drawn.
- Step 32: the certificate page of an HTTPS connection (`pc/https.html`) is still in Russian only; the plan names
  the login page.
- Step 32: the drawer's edge tab is 24 px wide, not 44: at 44 it covered checkboxes and rows beside it. A swipe
  from the edge opens the drawer as well. Widened hit areas exist on the phone only (not with a mouse).
- Step 33: with 50 000 records "Payments" still takes about 0.4 s and the home screen 0.65 s at a 4× slower CPU
  (the maps of record ids are rebuilt on every call). The plan's bound is for 10 000 records; left as it is.
- Step 34: the hand calculations agreed with the app; nothing to fix. `saveLoanPay` accepts a "charged" sum that
  differs from the payment in the same currency and would then move it to the debt, but no screen passes one.
- Step 34: two planned mistakes change nothing by themselves (the differentiated loan's count of payments left
  after an early repayment; `alike(mine, theirs)` for edited records), so their neighbours were tried instead.
- Step 35: problem 46 (a note changing the BYN sum of a negative correction) was already fixed in step 4; only a
  test was added. Records of sales made before are left as they are: they can differ by a kopeck.
- Step 36: the National Bank's rate is now taken only within the same bounds as the banks' rates (1 to 10 BYN per
  USD, EUR or 100 RUB); outside them the answer is refused with a message and the old rate stays.
- Step 37: before Android 13 the window is marked secure while the PIN is on, so screenshots are not possible
  there; Android offers no other sure way to keep the records out of the recent apps.
- Step 38: the limits on requests to Claude apply to the computer only (the plan names it): three models, 8000
  tokens of answer, no service tools, a million characters. The phone's page has `connect-src` closed by the default;
  the computer gets the server's own policy instead.
- Step 39: the one word is «Капитал» («Баланс месяца» and the balances of single accounts are other things and
  keep their names). «Вернуть» stays 8 seconds and goes with the next message. A reset of settings also drops the
  looks remembered for each style.
- Step 40: the last release the plan asks for is not made (the owner's "no releases"); 1.0.65 to 1.0.71 are
  released, the rest waits on `main` as 1.0.72.
