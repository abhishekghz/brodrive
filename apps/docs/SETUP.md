# Going live: setup checklist

Do these in order. Nothing secret goes into git. Keys live in Firebase Secret Manager, in `admin/.env.local` (git-ignored), or in build flags.

## 1. Accounts you need

| Account | Why | Cost |
|---|---|---|
| Firebase project on the **Blaze** plan | Cloud Functions, phone login, database, file storage, push notifications | Pay as you go, with a free tier |
| Ola Maps (new key for the apps) | Map tiles, place search, routes, distances | Per request |
| Razorpay | UPI, cards, netbanking, wallets for online payment, wallet top-ups, captain dues | ~2% per transaction |
| Google Play Console | Publish Android apps | One-time $25 |
| Apple Developer Program | Publish iOS apps | $99 / year |
| A Mac, or a cloud Mac service (Codemagic, GitHub Actions macOS) | iOS builds need Xcode | — |
| SMS provider with DLT registration (e.g. MSG91, Gupshup, Twilio) | SOS and trip-share texts to emergency contacts | Per SMS |

**SMS:** the backend writes every SOS/share text to the `outbox` collection (`notify.ts → sms()`), and the Safety desk can see them, but **nothing sends them yet**. Once you pick a provider, register the two templates on the DLT portal, then add a small function that sends each new `outbox` document through the provider and marks it `sent` or `failed`. Until then, emergency contacts are not texted. The rider still sees the SOS screen with Call 112, the safety team is alerted in the admin panel, and the share-trip button still works through the phone's share sheet.

**Licence:** taxi/bike-taxi aggregators in Chandigarh need a licence from the State Transport Authority under the Motor Vehicle Aggregator Guidelines 2025. Apply before launch. The fare and commission limits in the admin panel already follow those guidelines (see FARES.md).

## 2. Firebase project

1. Create the project (suggested id `brodrive-prod`), upgrade to Blaze, and set the default location to `asia-south1` (Mumbai).
2. Turn on: **Authentication → Phone**, **Firestore**, **Realtime Database**, **Storage**, **App Check**.
3. In Authentication → Sign-in method, also turn on **Google** and/or **Email/Password** (these are only for staff logging into the admin panel).
4. Phone OTP: add test numbers for app review (Authentication → Phone → test numbers). For production SMS volume, enable billing; Firebase sends the SMS itself.

```bash
cd apps/backend && cp .firebaserc.example .firebaserc
```

Edit the project id inside `.firebaserc` if it is not `brodrive-prod`.

## 3. Secrets for the backend

Each command asks for the value; it is stored in Google Secret Manager, never in the code.

```bash
firebase functions:secrets:set OLA_MAPS_API_KEY
```

```bash
firebase functions:secrets:set RAZORPAY_KEY_ID
```

```bash
firebase functions:secrets:set RAZORPAY_KEY_SECRET
```

```bash
firebase functions:secrets:set RAZORPAY_WEBHOOK_SECRET
```

The owner of Control is the phone number in `OWNER_PHONES` (default +91 62021 23608). No setup code is needed. Team members ask for access and the owner approves them on the Team page.

## 4. Deploy the backend

```bash
cd apps/backend/functions && npm ci && npm test
```

```bash
cd apps/backend && firebase deploy --only functions,firestore,database,storage
```

Then, in Razorpay Dashboard → Webhooks, add `https://asia-south1-<project-id>.cloudfunctions.net/razorpayWebhook` with the same webhook secret, and events `payment.captured` and `payment.failed`. Only this webhook marks money as received; the apps never do.

## 5. Admin panel at admin.brodrive.in

1. Firebase console → Project settings → Add app → Web. Copy the config.
2. App Check → register the web app with reCAPTCHA Enterprise; copy the site key.
3. Create `apps/admin/.env.local` from `.env.example` and fill in the values (`VITE_FIREBASE_*`, `VITE_APPCHECK_SITE_KEY`, `VITE_OLA_MAPS_KEY`).
4. Build and deploy:

```bash
cd apps/admin && npm ci && npm run build
```

```bash
cd apps/backend && firebase deploy --only hosting
```

5. Firebase Hosting → Add custom domain → `admin.brodrive.in`, then add the DNS records it shows at your domain provider.
6. Authentication → Settings → Authorised domains: add `admin.brodrive.in`.

The payment page used by both apps (`admin.brodrive.in/pay/`) is deployed with the admin panel.

## 6. Public live-trip page on brodrive.in

`ride/index.html` in the website repo calls `https://asia-south1-brodrive-prod.cloudfunctions.net/sharedTrip`. If your project id is not `brodrive-prod`, change it in that file, then deploy the website as usual.

## 7. Ola Maps key for the apps

The current Ola key is restricted to the brodrive.in website, so the apps need their own key. In the Ola Maps console, create a key restricted to the Android package names `in.brodrive.captain` and `in.brodrive.rider` (plus the iOS bundle ids) and to admin.brodrive.in. The map style is loaded with this key. Place search, routing and fares go through the backend, which uses the `OLA_MAPS_API_KEY` secret.

## 8. Mobile apps

Install the FlutterFire CLI once, then connect each app to Firebase. This writes `lib/firebase_config.dart`, which is safe to commit (Firebase web/app config is not secret), plus `google-services.json` / `GoogleService-Info.plist`, which are git-ignored.

```bash
dart pub global activate flutterfire_cli
```

```bash
cd apps/mobile/captain && flutterfire configure --project=brodrive-prod --platforms=android,ios --android-package-name=in.brodrive.captain --ios-bundle-id=in.brodrive.captain
```

```bash
cd apps/mobile/rider && flutterfire configure --project=brodrive-prod --platforms=android,ios --android-package-name=in.brodrive.rider --ios-bundle-id=in.brodrive.rider
```

`flutterfire` generates `lib/firebase_options.dart`. Point `lib/firebase_config.dart` at it (while it returns null the app stays in demo mode):

```dart
import 'package:firebase_core/firebase_core.dart';
import 'firebase_options.dart';
FirebaseOptions? get firebaseOptions => DefaultFirebaseOptions.currentPlatform;
```

Then turn on App Check for both apps (Play Integrity on Android, App Attest on iOS).

### Android release

Create an upload key once and keep it safe (losing it means you cannot update the app):

```bash
keytool -genkey -v -keystore ~/brodrive-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload
```

Add `android/key.properties` (git-ignored) to each app and a `signingConfigs.release` block in `android/app/build.gradle.kts` that reads it. Then build an app bundle for Play:

```bash
flutter build appbundle --release --dart-define=OLA_MAPS_KEY=<app key>
```

Play Console needs: privacy policy URL, data-safety form (location, phone number, photos/ID documents for captains), and, for the captain app, the **foreground-service location** declaration with a short video showing location in use during a trip. The captain app does not ask for background ("all the time") location.

### iOS release

On a Mac with Xcode: open `ios/Runner.xcworkspace`, set your Team, enable Push Notifications and Background Modes (already listed in Info.plist), then:

```bash
flutter build ipa --release --dart-define=OLA_MAPS_KEY=<app key>
```

Upload with Transporter or Xcode. Push notifications need an APNs key uploaded to Firebase (Project settings → Cloud Messaging).

## 9. First day checklist

- [ ] Open brodrive.in/control, sign in with the OTP on the owner number. To add a team member, unlock team sign-in on the Team page, ask them to sign in with Google, then approve them with a role.
- [ ] Pricing page: check fares, then **Save**. App settings: support phone and WhatsApp number, cities, service switches.
- [ ] Register a test captain in the captain app, approve them in Captains → To verify.
- [ ] Book a ride from the rider app and complete it. Check the booking, ledger and payment in the admin panel.
- [ ] Press SOS during a test ride. Check that the Safety desk alert appears and, once SMS is connected, that the emergency contact gets the live-trip link.
