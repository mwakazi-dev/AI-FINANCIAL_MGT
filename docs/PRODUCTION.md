# Valmo – Production & store prep

Quick reference to get Valmo ready for production and store submission.

## 1. App identity (app.json)

- **Name:** Valmo  
- **Version:** 1.0.0 (bump before each store upload)  
- **iOS:** `bundleIdentifier`: `com.valmo.app`, `buildNumber`: `1`  
- **Android:** `package`: `com.valmo.app`, `versionCode`: 1  

To use your own domain, change both to e.g. `com.yourcompany.valmo` and keep them in sync with the IDs you register in App Store Connect and Play Console.

## 2. EAS Build (eas.json)

- **preview** – Internal distribution; Android APK for easy testing.  
  `npm run build:preview` (then choose platform) or `eas build --profile preview --platform android`  
- **production** – Store builds: Android AAB, iOS IPA. Auto-increments `versionCode` / `buildNumber`.  
  `npm run build:android` | `npm run build:ios` | `npm run build:all`

First time: install EAS CLI (`npm install -g eas-cli` or use `npx eas`), run `eas login`, and `eas build:configure` if prompted. Ensure `expo-dev-client` is **not** required for the production app (current setup is Expo managed, no dev client for store builds).

## 3. Environment variables for production

- **Required:** `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`  
- **AI:** `EXPO_PUBLIC_OPENAI_API_KEY` or `EXPO_PUBLIC_AI_BACKEND_URL`  
- **Optional:** `EXPO_PUBLIC_GNEWS_API_KEY`, `EXPO_PUBLIC_FINNHUB_API_KEY`

Set them as **EAS Secrets** so they are not committed:

```bash
eas secret:create --name EXPO_PUBLIC_SUPABASE_URL --value "https://your-project.supabase.co"
eas secret:create --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value "your-anon-key"
# repeat for other keys
```

See [EAS environment variables](https://docs.expo.dev/build-reference/variables/).

## 4. Assets for stores

- **App icon:** Ensure these exist or the build will fail:  
  `assets/images/icon.png` (1024×1024 recommended),  
  `assets/images/android-icon-foreground.png`,  
  `assets/images/android-icon-background.png`,  
  `assets/images/android-icon-monochrome.png` (optional),  
  `assets/images/favicon.png` (web).  
  Currently only `splash-icon.png` is present; add the rest or simplify `app.json` to use a single icon.  
- **Splash:** Set to `./assets/images/splash-icon.png` with background `#0D9488`.  
- **Screenshots:** Capture from simulator or device for each required size (see `docs/STORE_SUBMISSION.md`).

## 5. App crashes when opened (Android/iOS build)

If the installed app crashes immediately on open, the most common cause is **missing environment variables** in the build. EAS Build does not use your local `.env` file.

**Fix:**

1. Set your Supabase (and other) env vars as **EAS Secrets** so they are available during the build:
   ```bash
   eas secret:create --name EXPO_PUBLIC_SUPABASE_URL --value "https://YOUR_PROJECT.supabase.co"
   eas secret:create --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value "YOUR_ANON_KEY"
   ```
   For AI features, optionally:
   ```bash
   eas secret:create --name EXPO_PUBLIC_OPENAI_API_KEY --value "sk-..."
   ```

2. Rebuild the app and reinstall:
   ```bash
   npm run build:preview:android
   ```
   Then download the new APK from the Expo dashboard and install it.

3. If the app still crashes, the project now includes:
   - **babel.config.js** with `react-native-reanimated/plugin` (required for Reanimated on Android production builds). Rebuild again after any babel change.
   - Try/catch in auth and subscription init so JS errors don’t crash the app. Check device logs (e.g. `adb logcat`) for "Auth init error" or "Subscription refresh error" to see the real cause.

Secrets are stored on Expo’s servers and injected at build time; they are not committed to your repo.

## 6. Before first production build

- [ ] Supabase project is on production URL; migrations applied; RLS and auth tested.  
- [ ] Paystack (and Stripe if used) webhooks point to production Edge Function URLs.  
- [ ] Privacy policy URL ready (required if you collect user data).  
- [ ] Bundle ID / package name registered in Apple Developer & Google Play Console (or they will be created on first build/submit).

## 7. Submit to stores

- **Android:** Build with `npm run build:android`, then upload the AAB to Play Console (or use `npm run submit:android` after configuring a service account).  
- **iOS:** Build with `npm run build:ios`, then upload the IPA via EAS Submit or Transporter (or use `npm run submit:ios` with Apple ID / App Store Connect API key).

Full checklist (accounts, listings, screenshots, ratings, etc.): **docs/STORE_SUBMISSION.md**.
