# How BroDrive fits together

```
 Rider app (Flutter)        Captain app (Flutter)        BroDrive Control (React, admin.brodrive.in)
        │                          │                                 │
        │      Firebase Auth (phone OTP)       Firebase Auth (Google / email) + staff role claim
        │                          │                                 │
        └────────────┬─────────────┴──────────────┬──────────────────┘
                     │                            │
        Cloud Functions (asia-south1)      Firestore + Realtime DB + Storage
        - every write that matters          - apps READ their own data live
          (book, accept, start, pay…)        - security rules block direct writes
        - fare engine (fare.ts)               to bookings, money and verification
        - dispatch (geohash, 3→5→8 km)
        - Ola Maps proxy (search, routes)
        - Razorpay orders + webhook
        - SOS, share links, safety sweep
                     │
          Ola Maps API · Razorpay · FCM push · SMS provider (outbox)
```

**Main rule:** the apps never write prices, booking status, money or verification results themselves. They call a Cloud Function, which checks who is calling, validates input (zod) and writes. The apps and the admin panel then see the change instantly through Firestore listeners. That is what keeps the three apps in step.

## How riders, captains and bookings are linked

- `riders/{uid}`: rider profile, emergency contacts, SafeHer preference, wallet balance.
- `captains/{uid}`: captain profile, vehicle, licence, bank/UPI, `status` (`incomplete → submitted → in_review → approved` / `changes_requested` / `suspended`), balance, rating.
  - `captains/{uid}/docs/{key}`: each document's file path, status and reviewer note.
- `captainLocations/{uid}`: live position, geohash, `online`, `busy`; read only by the backend and staff.
- `bookings/{id}`: **the link between a rider and a captain**. It holds `riderId`, and `captainId` once someone accepts, plus pickup/drop, route, quote, final fare, payment, status timeline, ratings, cancellation details.
  - `bookings/{id}/private/pin`: the 4-digit ride PIN; only the rider can read it.
- `offers/{bookingId}_{captainId}`: a ride request shown to one captain, with an expiry time.
- `liveTrips/{bookingId}`: the captain's position during the trip, used by the rider's map, the share page and the admin live map.
- `ledger/{id}`: every rupee between BroDrive and a captain (earning, commission, payout, dues paid, cancellation). Captain balance = the sum of the ledger, kept up to date by a trigger.
- `payments`, `walletTx`: Razorpay orders and rider wallet movements.
- `sosIncidents`, `safetyChecks`, `shareLinks`: safety.
- `tickets/{id}/messages`: support conversations.
- `config/pricing`, `config/app`, `config/surge`: everything the admin panel can change without a new app release.
- `staff`, `auditLog`: who can use the admin panel, and every admin action with the reason given.

## A city ride, step by step

1. **Quote:** the rider picks pickup and drop. `quoteFares` asks Ola for the route (cached), then runs the fare engine for every vehicle type. The rider sees prices, the fare-details breakdown, and (for city rides) a "name your fare" slider limited to the legal band.
2. **Book:** `createBooking` re-quotes on the server (the price shown in the app is never trusted), creates the booking with status `searching`, and makes the ride PIN.
3. **Dispatch:** `onBookingCreate` sends the request to the nearest approved, online, idle captains of that vehicle type within 3 km. If nobody accepts in about 25 s, `dispatchSweep` widens to 5 km, then 8 km. SafeHer bookings go only to women captains whom the team has marked SafeHer-verified. Captains who owe BroDrive more than the cash-dues limit (₹500 by default) cannot go online until they pay.
4. **Accept or counter:** the captain accepts (first one wins, inside a transaction) or counter-offers +₹10/20/30. The rider can accept a counter. Booking becomes `accepted`, and the rider sees captain, vehicle, plate and PIN.
5. **Arrive → PIN → start:** `captainArrived` starts free waiting time. `startTrip` needs the rider's PIN, which stops the wrong person getting in.
6. **Trip:** the captain app sends its location to `liveTrips` every few seconds (a foreground service on Android). `safetySweep` runs every minute and flags lost signal, long stops or route deviation. It then asks the rider "Are you OK?" and escalates to the Safety desk if there is no answer.
7. **Complete:** `completeTrip` recalculates the final fare from tracked km and minutes (waiting, night charge, tolls and parking), writes it, and adds the ledger entry.
8. **Pay:** cash or direct UPI goes to the captain, who taps "Payment received"; BroDrive's commission becomes dues on the captain's balance. Online and wallet payments go through Razorpay; the webhook marks the booking paid and credits the captain.
9. **Rate:** both sides rate each other. Ratings feed captain and rider scores.

Rentals (1h/10 km to 8h/80 km packages) and outstation trips (one way or round trip, multi-day) use the same flow with different fare rules. Rides booked 30 minutes or more ahead wait as `scheduled` and enter dispatch 20 minutes before pickup.

## Captain registration and verification

1. Phone OTP, then a 5-step form: about you → vehicle (type, number, make/model/year, colour, fuel, permit type) → licence → documents (photo, Aadhaar, PAN for cabs, licence front and back, RC, insurance, permit, PUC, fitness, police verification for cabs, vehicle photos) → payout (UPI / bank).
2. Files go to Storage at `captains/{uid}/docs/…` (image or PDF, under 8 MB, only that captain can upload). `captainSubmit` checks that everything required for that vehicle type is present.
3. In the admin panel (Captains → To verify), ops opens each document, approves or rejects it with a note, and approves the captain. The server refuses approval unless every document is approved, the licence and insurance are not expired, the permit is not "private, not permitted", and the captain is 18 or older.
4. Only `approved` captains can go online (`captainGoOnline` checks again every time).

## Admin panel roles

| Role | Can do |
|---|---|
| owner | Everything, including team, roles and audit log |
| ops | Bookings, live map, captain verification, safety desk, pricing, surge, promotions |
| support | Bookings (view), riders, safety desk, tickets |
| finance | Payments, payouts, refunds, ledger |

Roles are Firebase custom claims set only by `adminSetStaff` (owner only). Every admin function checks the role on the server, and every change is written to `auditLog`.

## Code map

| Concern | Where |
|---|---|
| Fare engine (shared by backend and admin preview) | `backend/functions/src/fare.ts` |
| Dispatch | `backend/functions/src/dispatch.ts`, `triggers.ts` |
| Booking lifecycle | `backend/functions/src/bookings.ts` |
| Captain onboarding and review | `backend/functions/src/captain.ts` |
| Payments | `backend/functions/src/payments.ts`, `admin/public/pay/index.html` |
| Safety | `backend/functions/src/safety.ts`, `../ride/index.html` |
| Admin functions | `backend/functions/src/admin.ts` |
| Data access rules | `backend/firestore.rules`, `storage.rules`, `database.rules.json` |
| App ↔ backend contract | `mobile/brodrive_core/lib/src/backend/backend.dart` (real: `firebase_backend.dart`, demo: `demo_backend.dart`) |
| Map (Ola style, OSM fallback) | `mobile/brodrive_core/lib/src/map/`, `admin/src/map.tsx` |
