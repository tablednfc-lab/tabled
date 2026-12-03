# Tabled for Android

A thin native shell around the existing Tabled web dashboards. It loads the
live site (`https://tabled.co.in`) in a WebView, so it shares the same backend,
database, auth session and business logic as the website. The public customer
QR menu is **not** part of the app — guests still order in their browser with no
install.

What the app adds on top of the web experience:

- Native splash screen and launcher icon.
- Push notifications for new orders and add-more orders (Firebase Cloud
  Messaging).
- Android printing of the current page (KOT / bill) through the system print
  service.
- File uploads from the gallery / camera picker.
- Deep links (`https://tabled.co.in/...`) open in the app.
- Bluetooth Classic (ESC/POS) thermal printing from the Printer & KOT page.

Application ID: `in.co.tabled.app`.

## Bluetooth printing

The Printer & KOT page has a **Bluetooth (Android)** connection type. The web app
builds the ticket as ESC/POS bytes (`src/lib/escpos.ts`) and hands them to this
app through the `TabledNative` JavaScript bridge, which writes them to the
printer's RFCOMM socket.

Supported: **Bluetooth Classic / SPP ESC/POS thermal printers** (Epson TM,
Xprinter, TVS, Star, Bixolon and similar). BLE-only printers are not supported.

Setup:

1. Pair the printer in Android **Settings → Bluetooth**.
2. In the Tabled app open *Printer & KOT*, choose **Bluetooth (Android)**, save.
3. Tap **Scan Bluetooth Printers** — only already-paired devices are listed.
4. Connect the printer, then **Test print**.

The selected printer is saved per restaurant. "Auto KOT printing" claims queued
jobs and prints new and additional orders while the app is open.

Permissions requested: `BLUETOOTH`/`BLUETOOTH_ADMIN` (API ≤ 30) and
`BLUETOOTH_SCAN`/`BLUETOOTH_CONNECT` (API 31+).

> **Not yet verified on hardware.** The ESC/POS byte stream is unit-tested and the
> APK builds and signs, but no physical Bluetooth printer has been tested in this
> environment. Confirm with a Test print on a real compatible printer before
> relying on it in service.

## Requirements

- JDK 17
- Android SDK (compileSdk 34). Android Studio handles this automatically.
- A `google-services.json` from the Firebase console (see below).

## 1. Firebase setup

1. Create a Firebase project (or reuse an existing one).
2. Add an Android app with package name `in.co.tabled.app`.
3. Download `google-services.json` and place it at
   `android/app/google-services.json`. It is git-ignored — never commit it.
4. In **Project settings → Service accounts**, generate a private key. Add these
   to the website's environment (Railway / `.env`), not to the app:

   ```
   FIREBASE_PROJECT_ID=...
   FIREBASE_CLIENT_EMAIL=...
   FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
   ```

   Keep the `\n` escapes in the private key. When these are absent the website
   simply skips push notifications; nothing else changes.

## 2. Signing

Release builds are signed with a keystore you create once:

```bash
keytool -genkeypair -v \
  -keystore release.keystore \
  -alias tabled \
  -keyalg RSA -keysize 2048 -validity 10000
```

Back this file up somewhere safe. **If you lose it you cannot publish updates
to the same app listing** — you would have to ship a new app with a new
application ID.

Provide the credentials either in `android/keystore.properties` (local, not
committed):

```properties
storeFile=/absolute/path/to/release.keystore
storePassword=...
keyAlias=tabled
keyPassword=...
```

or via environment variables (used by CI):

```
ANDROID_KEYSTORE_PATH
ANDROID_KEYSTORE_PASSWORD
ANDROID_KEY_ALIAS
ANDROID_KEY_PASSWORD
```

## 3. Build

```bash
cd android

# Debug build for local testing
./gradlew assembleDebug

# Signed release build (needs keystore above)
./gradlew assembleRelease
```

Output: `android/app/build/outputs/apk/release/app-release.apk`.

> The Gradle wrapper JAR is not committed. Run `gradle wrapper` once in
> `android/` (with Gradle 8.7 installed) to generate
> `gradle/wrapper/gradle-wrapper.jar`, or build with a locally installed
> Gradle: `gradle assembleRelease`.

## 4. CI (GitHub Actions)

`.github/workflows/android-release.yml` builds and uploads a signed APK on a
tag push (`android-v*`) or manual dispatch. Add these repository secrets:

| Secret | Value |
| --- | --- |
| `GOOGLE_SERVICES_JSON` | full contents of `google-services.json` |
| `ANDROID_KEYSTORE_BASE64` | `base64 -w0 release.keystore` |
| `ANDROID_KEYSTORE_PASSWORD` | keystore password |
| `ANDROID_KEY_ALIAS` | key alias (`tabled`) |
| `ANDROID_KEY_PASSWORD` | key password |

## 5. Publishing the download link

The website's "Get the Tabled app" section only appears when
`NEXT_PUBLIC_ANDROID_APK_URL` is set to a real, working APK URL. Leave it unset
until you have uploaded the APK somewhere public (e.g. a GitHub release asset),
so the site never shows a dead download button.

## 6. Version bumps

For each release, in `android/app/build.gradle.kts`:

- increment `versionCode` by 1 (must always increase),
- update `versionName` (e.g. `1.0.1`).

Then tag the commit `android-v1.0.1` to trigger CI.
