# Running BroDrive on the free plan (no card)

This sets up Firebase on the free **Spark** plan. You never add a card. It takes about 15 minutes in a browser.

## What works for free, and what doesn't

| | Free (Spark) | Needs Blaze (card on file) |
|---|---|---|
| Control sign-in with OTP on your number | Yes, with a fixed test code you choose | Real SMS to any number |
| Team members asking for access, you approving | Yes | |
| Email to you when someone asks for access | Yes, through the website's Apps Script | |
| Lock or unlock team sign-in | Yes | |
| Website bookings, partner sign-up, live tracking | Yes (already running on Apps Script and Google Sheets) | |
| Rider and captain apps (Android APK, iPhone web app) | Yes, in **test mode** with sample data | Real accounts, real rides |
| Booking a real ride in the app, fares from the server, matching captains | No. These run in Cloud Functions | Yes |
| Real OTP SMS to riders and captains | No | Yes |
| Captain document uploads | No. New Storage buckets need Blaze | Yes |
| Razorpay payments | No | Yes |

Website bookings keep working exactly as now, so the business runs on the website while the apps are in testing. Customer data stays in your Google Sheet, which only you can open. It is not put in the GitHub repository, because that repository is public.

## 1. Create the project

1. Open [console.firebase.google.com](https://console.firebase.google.com) with the Google account you want to own BroDrive.
2. **Create a project**, name it `brodrive`. Google Analytics: off.
3. The project starts on the Spark plan. If a page asks you to upgrade, skip it.

## 2. Firestore (the database)

1. **Build → Firestore Database → Create database.**
2. Location: **asia-south1 (Mumbai)**. You can't change this later.
3. Start in **production mode**.
4. Open the **Rules** tab. Replace everything with the contents of `apps/backend/firestore.rules` from this repository, then **Publish**.

## 3. Sign-in

1. **Build → Authentication → Get started.**
2. **Sign-in method → Phone → Enable.**
3. In the same Phone panel, open **Phone numbers for testing** and add:
   - Phone number: `+91 6202123608`
   - Verification code: six digits that only you know. This code is your Control password. Don't reuse your bank PIN, and change it here if anyone else learns it.
4. **Save.** No SMS is sent for this number. You type the code you chose.
5. **Sign-in method → Google → Enable.** Pick your email as the support email. **Save.** Team members use this to ask for access.
6. **Settings → Authorized domains → Add domain:** `brodrive.in`.

## 4. Register Control as a web app

1. Project settings (gear icon) → **Your apps → Web** (`</>`).
2. Nickname: `BroDrive Control`. Don't tick Firebase Hosting. **Register app.**
3. Firebase shows a `firebaseConfig` block with `apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId` and `appId`.
4. Send these six values to your developer. They are public identifiers, not passwords. Access is controlled by the rules and by your approval. Control is rebuilt with them and published at brodrive.in/control.

## 5. Email alerts for access requests

1. Open the website's Apps Script project (the one behind brodrive.in bookings).
2. Replace `Code.gs` with the latest `backend/Code.gs` from the `main` branch. **Save.**
3. **Deploy → Manage deployments → pencil icon → Version: New version → Deploy.** The URL stays the same, so nothing else changes.

## How sign-in works once connected

- **You:** open brodrive.in/control, tap **Send OTP**, enter your test code.
- **Team:** off by default. On the **Team** page, tap **Unlock team sign-in**. A team member then opens brodrive.in/control, taps **Team member? Sign in with Google**, and waits on a "Waiting for approval" screen.
- You get an email and, if Control is open, a pop-up alert and a red count on **Team**. Choose their role (ops, support or finance), then **Approve** or **Reject**.
- **Remove** takes access away at once. **Lock** hides team sign-in again, and nobody new can ask.
- Nobody can make themselves owner. Your number is always the owner, and the panel can't grant the owner role to anyone else.

## Moving to Blaze later

When you're ready for real rides, add a card in Firebase (**Upgrade → Blaze**) and set a budget alert at ₹500. Then follow `SETUP.md` from step 3 to deploy the Cloud Functions and connect Razorpay and Ola Maps. Nothing set up here needs to be redone.
