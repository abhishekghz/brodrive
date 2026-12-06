# Security, privacy and safety

## Who can change what

- **Apps cannot write anything important directly.** Bookings, prices, status changes, money, ratings and captain verification can only be changed by Cloud Functions. Firestore rules (`backend/firestore.rules`) block direct client writes to `bookings`, `offers`, `ledger`, `payments`, `walletTx`, `captains/*/docs`, `sosIncidents`, `staff`, `auditLog` and `config`.
- **Every function checks the caller.** It checks that the caller is signed in, that the booking belongs to the rider or the assigned captain, that the captain is approved, and that the staff member has the right role. All input is validated with zod schemas, and invalid input is rejected.
- **The server re-prices everything.** The app shows a quote, but `createBooking` and `completeTrip` recalculate the fare on the server. A modified app cannot set its own price.
- **Read access is limited to people involved.** Riders read only their own bookings and profile. Captains read only their own profile, documents, offers and ledger. A captain sees the rider's first name and pickup point, not their full profile. The ride PIN is stored where only the rider can read it.
- **Captain documents** (Aadhaar, licence, RC…) live in Storage under `captains/{uid}/docs/`. Only that captain can upload (image or PDF, under 8 MB), and only that captain and ops/support staff can view them. The admin panel opens them through short-lived signed links (`adminDocUrl`).
- **App Check** is enforced on every callable function, so only the genuine apps and admin site can call them (Play Integrity, App Attest, reCAPTCHA Enterprise). It is off only in the local emulator.

## Admin panel

- **Owner:** signs in with an OTP to the owner number (`OWNER_PHONES`, default +91 62021 23608). That number is always the owner, in the rules, the functions and the panel. Nothing else can become owner.
- **Team:** Google sign-in is hidden until the owner turns on *Team sign-in* (`config/control.teamLogin`). A new person only creates a pending `accessRequests/{uid}` doc. The owner gets an alert in Control and an email, then approves (choosing ops, support or finance) or rejects. Approval writes `staff/{uid}`, which is the only source of a team role. Removing that doc removes access at once.
- A function that lists no roles is **owner-only**: if a role check is ever forgotten, the function denies by default.
- Every admin action (approve a captain, refund, change pricing, block a user, act on an SOS) is written to `auditLog`, with who did it, when and, for risky actions, a required reason.
- Hosting sends `X-Frame-Options: DENY`, `nosniff` and a strict referrer policy.
- Captain approval is checked on the server, not just disabled in the screen. The server refuses unless every required document is approved, the licence and insurance are valid, the permit allows commercial use, and the captain is 18 or older.

## Payments

- Razorpay keys are in Secret Manager; the apps only ever see the public key id.
- The server creates every order with the amount it calculated. The checkout page (`admin/public/pay/`) checks the order and key format before opening Razorpay.
- **Only the signed Razorpay webhook marks a payment as received.** The signature is checked with the webhook secret, and duplicate events are ignored. A modified app cannot mark a ride as paid or top up its wallet.
- Refunds are finance/owner only and are recorded in the audit log.
- No card or UPI details ever touch BroDrive's servers.

## Phone permissions

| Permission | Captain | Rider | Why |
|---|---|---|---|
| Location while using the app | ✓ | ✓ | Pickup point, nearby captains, live trip |
| Foreground service (location) | ✓ | — | Keeps sending location during a trip when the screen is off, with a visible notification |
| Background ("all the time") location | **not requested** | — | Not needed; the foreground service covers trips, and it avoids a hard Play Store review |
| Camera / photos | ✓ | — | Document and vehicle photos at registration |
| Notifications | ✓ | ✓ | Ride requests, captain arriving, SOS updates |
| Phone calls / SMS | — | — | Not requested; calling opens the dialer |

Android: `allowBackup=false` (no app data in cloud backups), cleartext HTTP blocked, minimum Android 7.0. iOS: only "when in use" location for riders; App Transport Security left at the default (HTTPS only).

## Rider and captain safety features

- **Ride PIN:** the trip cannot start until the captain enters the rider's 4-digit PIN.
- **SOS:** hold for 2 seconds in either app. This alerts the Safety desk instantly (with a banner on every admin page), records location, and texts emergency contacts a live link once SMS is connected (see SETUP.md). The SOS screen also offers Call 112 and the BroDrive safety line.
- **Share trip:** creates a link to `brodrive.in/ride/?s=…` showing the live position, captain, vehicle and plate. The link stops working when the trip ends. The share page shows only what is needed, not phone numbers.
- **Automatic checks:** if the vehicle stops for too long, leaves the planned route, or loses signal, the rider is asked "Are you OK?". No answer within 2 minutes escalates to the Safety desk.
- **Night auto-share:** riders can turn on sharing of every night ride (9 pm – 6 am by default). When a captain accepts, the backend texts the live link to their emergency contacts once SMS is connected.
- **SafeHer:** women riders can ask for captains whom the team has verified for SafeHer.
- **Verified captains only:** document checks, plus police verification for cabs, before a captain can go online.
- **Ratings both ways**, with tags, so ops can spot problem riders or captains and block them.

## Personal data (DPDP Act 2023)

- Data collected is limited to what a ride needs. Aadhaar is stored as a photo for verification only, never as a searchable number.
- Riders can ask to delete their account from Help in the app (it opens a pre-filled request to support). Before launch, add an automated deletion function and publish a privacy policy covering what is stored, why, and for how long.
- Keep the Firebase project in `asia-south1` so data stays in India.

## Before launch

- [ ] Use a **private** GitHub repository for this code; the website repo is currently public. No secrets are in the code, but the backend logic should not be public.
- [ ] Turn on App Check enforcement in the Firebase console for Firestore and Storage too.
- [ ] Set Firebase budget alerts, and quotas on the Ola Maps key.
- [ ] Restrict the new Ola Maps key to the app package names and admin.brodrive.in.
- [ ] Run a test with two phones: book, cancel, SOS, pay online, refund.
