# Valmo – Play Store & App Store submission checklist

Use this checklist when preparing Valmo for Google Play and the Apple App Store.

---

## Before you start

- [ ] App name decided: **Valmo** (already set in `app.json`)
- [ ] **Bundle ID / package:** `com.valmo.app` (iOS and Android in `app.json`); match in App Store Connect and Play Console
- [ ] App builds and runs without errors on a real device
- [ ] You have **Supabase** (and any other backends) set up for production
- [ ] Environment variables / API keys are not hardcoded (use `.env` and EAS Secrets for production; see `docs/PRODUCTION.md`)

---

## Google Play Store (Android)

### 1. Developer account

- [ ] Create a [Google Play Console](https://play.google.com/console) account
- [ ] Pay the **one-time $25** registration fee
- [ ] Complete identity and payment profile
- [ ] Install the **Play Console app** on an Android device (required for new accounts)

### 2. First-time testing (new personal accounts only)

If your **personal** developer account was created **after 13 Nov 2023**:

- [ ] Create a **closed testing** track in Play Console
- [ ] Add at least **12 testers** (email list)
- [ ] Upload a test build and publish to closed testing
- [ ] Keep testers **opted in for at least 14 days**
- [ ] In Play Console, **apply for production access** when the 14 days are done
- [ ] Wait for Google to approve production access, then you can publish your first app

If you have an **organization** account or an older personal account, you may be able to publish without this step (check Play Console for your account type).

### 3. App listing & assets

- [ ] **Short description** (max 80 characters)
- [ ] **Full description** (max 4000 characters)
- [ ] **App icon** 512×512 px (PNG, 32-bit)
- [ ] **Feature graphic** 1024×500 px (optional but recommended)
- [ ] **Screenshots** (phone): at least 2, max 8 (e.g. 1080×1920 or 1080×2340)
- [ ] **Screenshots** (tablet, 7"): if supporting tablet
- [ ] **Privacy policy URL** (required if you collect any user data)
- [ ] **Content rating** questionnaire completed
- [ ] **Target audience** (age group) set
- [ ] **Data safety** form filled (what data you collect and why)

### 4. Build & release

- [ ] Create a **signed release** Android build: `npm run build:android` or `eas build --platform android --profile production` (see `docs/PRODUCTION.md`)
- [ ] Version code incremented for each new upload
- [ ] Test the release build on a real device before uploading
- [ ] Upload the AAB (Android App Bundle) to Play Console
- [ ] Set **release track** (internal → closed → open → production as needed)

### 5. Before going live

- [ ] Store listing in at least one language (add more later if needed)
- [ ] Pricing: free or paid (and in-app products if any)
- [ ] Countries/regions selected for distribution

---

## Apple App Store (iOS)

### 1. Developer account

- [ ] Enroll in the [Apple Developer Program](https://developer.apple.com/programs/) (**$99/year**)
- [ ] Complete identity verification and agreements
- [ ] You need a **Mac** (or cloud Mac service) to build the iOS app

### 2. App Store Connect

- [ ] Create an **app** in [App Store Connect](https://appstoreconnect.apple.com) with:
  - Bundle ID matching your Expo/EAS project (e.g. `com.yourcompany.valmo`)
  - App name: **Valmo**
  - Primary language
- [ ] **Optional but recommended:** Create a TestFlight build and invite internal testers

### 3. App listing & assets

- [ ] **Subtitle** (max 30 characters)
- [ ] **Description** (max 4000 characters)
- [ ] **Keywords** (max 100 characters, comma-separated)
- [ ] **App icon** 1024×1024 px (no transparency)
- [ ] **Screenshots** per device size (e.g. 6.7", 6.5", 5.5" iPhone; iPad if supported)
  - Use Simulator or a real device; required for each size you support
- [ ] **Privacy policy URL** (required if you collect user data)
- [ ] **App privacy** section: declare data collection (identifiers, usage, etc.)
- [ ] **Age rating** questionnaire
- [ ] **Category** (e.g. Finance)
- [ ] **Support URL** and optional **marketing URL**

### 4. Build & release

- [ ] Create an **iOS build** (e.g. `eas build --platform ios --profile production`)
- [ ] Increment **version** and **build number** for each submission
- [ ] Upload build via EAS Submit or Xcode/Transporter
- [ ] In App Store Connect, select the build for the version you’re submitting
- [ ] Fill in **App Review** notes (e.g. test account if login required, demo features)
- [ ] Submit for **App Review**

### 5. Before going live

- [ ] Pricing and availability (countries)
- [ ] Any **in-app purchases** or **subscriptions** configured if used
- [ ] **Export compliance** and **content rights** answered in App Review section

---

## Both stores – technical

- [ ] **Deep links / scheme:** `aifinancialmgt` (already in `app.json`); document for support/login flows if needed
- [ ] **Splash screen** and **app icon** match branding (Valmo)
- [ ] **Supabase** (and any APIs) use production URLs and keys
- [ ] **OTP / email** (e.g. Supabase Auth) works in production
- [ ] **Payments** (Stripe/Paystack, etc.) use live keys only in production builds

---

## Quick reference

| Item              | Play Store                    | App Store                    |
|-------------------|-------------------------------|------------------------------|
| Account cost      | $25 one-time                  | $99/year                     |
| Min testers       | 12 (closed, 14 days)*         | None to submit                |
| Icon              | 512×512                       | 1024×1024                    |
| Screenshots       | 2–8 phone; tablet if support  | Per device size (Simulator)   |
| Privacy policy    | Required if collecting data   | Required if collecting data   |
| Build format      | AAB (Android App Bundle)      | IPA (via EAS or Xcode)       |

\* New personal accounts only (after Nov 2023).

---

## Useful links

- [Google Play Console](https://play.google.com/console)
- [Play Console Help – App testing (new accounts)](https://support.google.com/googleplay/android-developer/answer/14151465)
- [Apple Developer](https://developer.apple.com)
- [App Store Connect](https://appstoreconnect.apple.com)
- [Expo EAS Build](https://docs.expo.dev/build/introduction/)
- [Expo EAS Submit](https://docs.expo.dev/submit/introduction/)

Good luck with the launch.
