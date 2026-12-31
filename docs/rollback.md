# Rolling back a bad release

Android does not install an older version over a newer one, and removing the app **erases the database and the
receipt photos**. So there is no going back on the phone: the way back is a new release with a higher version.

## On the phone, first

Do not remove the app and do not clear its data.

1. If the app opens: Settings, backup, save a copy of the data (`.json`), and save the photos to a file (they are not
   in the copy). Keep both outside the phone.
2. If it does not open: leave it installed and wait for the fix. A Google Drive backup made earlier, if it was turned
   on, is a second source.

## In the repository

1. Find the pull request that broke it (one step is one squash commit) and revert it on a branch, or fix the fault.
2. Raise the version in `package.json` (for example 1.0.73 after 1.0.72) and add its section to `CHANGELOG.md`. The
   version code follows from the version and has to grow.
3. Pull request, green checks, merge, then run the workflow `release` on `main`.
4. Do not delete or move published tags and releases, and keep the signing key: an APK signed with another key does
   not install over the app.

## Data written by the newer version

A reverted release reads what the newer one wrote. New fields are optional, but code from before them may not know
what they mean: before releasing a revert, open a copy of the data made by the newer version in the fixed build and
compare the balances. If stored data was damaged, do not rewrite it silently: show the user what is affected and ask.
