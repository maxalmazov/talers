# What Android and Google require (problems 67, 68)

Checked on 2026-12-31 against the pages linked below. These rules change often: read them again before acting.

The app today: package `by.finance.app`, `minSdkVersion` 24, `targetSdkVersion` 33, one signed APK built by
`build.sh` with the android-23 `aapt` and `dalvik-exchange`. `targetSdkVersion` is **not** raised: it changes how the
app behaves, needs testing on a phone and is the owner's decision.

## Installing the APK directly

This is how the app is distributed now, and **it is affected from January 2027**.

- Google checks that an app installed on a certified Android phone is registered to a verified developer. It has done
  so since 30 September 2026 in Brazil, Indonesia, Singapore and Thailand; the
  [global rollout begins in January 2027](https://developer.android.com/blog/posts/android-developer-verification-2027),
  first through seven app stores, then over several months for every way of installing, APK files included. No date
  is given for a particular country.
- **To do** ([Android Developer Console](https://developer.android.com/developer-verification)): register
  `by.finance.app` with the release key (its certificate's SHA-256 begins with `ad4aa3a4`, see
  `.github/workflows/release.yml`). Two kinds of account
  ([choosing](https://support.google.com/android-developer-console/answer/16640817)):
  - full distribution: identity check, 25 USD once, no limit on phones;
  - limited distribution: free, no government ID, only phones the owner authorises (up to 50 according to the post of
    19 November 2026; older pages say 20). Read how to move to a full account before choosing it.
- Without registration the APK can still be installed with `adb`, or by a user who turns on the advanced flow for
  unverified apps. That flow is made deliberately slow (reports mention a day's wait; not confirmed on an official
  page here).
- The checks do not run on phones in comprehensively sanctioned countries
  ([FAQ](https://developer.android.com/developer-verification/guides/faq)).

## Google Play

Not used now. Publishing there would need:

- `targetSdkVersion` 36 (Android 16) or higher for new apps and updates
  ([since 31 August 2026](https://developer.android.com/google/play/requirements/target-sdk)); 37 has been
  [announced for August 2027](https://developer.android.com/blog/posts/google-play-adaptive-quality-standards).
- An Android App Bundle instead of an APK
  ([new apps, since August 2021](https://android-developers.googleblog.com/2021/06/the-future-of-android-app-bundles-is.html)):
  the build would have to move to newer tools (`aapt2`, `bundletool`, a current `android.jar`).
- A developer account (25 USD once, identity check). A personal account created after 13 November 2023 first needs a
  [closed test with 12 testers for 14 days](https://support.google.com/googleplay/android-developer/answer/14151465).
- To keep updating the copies installed from APKs, the existing release key has to be given to Play App Signing.
- The store's own forms (privacy policy, data safety).

Before raising `targetSdkVersion`, go through Android's behaviour changes for 34, 35 and 36 and test on a phone at
least: the screen under the status and navigation bars, the "back" gesture (`MainActivity` handles "back" itself), the
foreground service of the computer connection (`PcService`), reminders and Drive backup in the background.
