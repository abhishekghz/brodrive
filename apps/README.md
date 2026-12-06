# BroDrive apps

Ride-hailing for Chandigarh tricity: bike, auto, e-rickshaw and cabs (Mini, Sedan, XL), for city rides, hourly rentals and outstation trips.

| Folder | What it is | Runs on |
|---|---|---|
| `mobile/captain` | Captain (driver) app: registration, document upload, verification, ride requests, trips, earnings | Android, iOS |
| `mobile/rider` | Rider (customer) app: booking, live tracking, ride PIN, SOS, trip sharing, wallet, history | Android, iOS |
| `mobile/brodrive_core` | Shared Flutter package: brand, map, models, backend client, payments, login | — |
| `admin` | BroDrive Control: the operations website (bookings, captain verification, safety desk, pricing, payouts, support) | Web, `admin.brodrive.in` |
| `backend` | Firebase: Cloud Functions (TypeScript), Firestore/Storage/RTDB rules, hosting config | Firebase, region `asia-south1` |
| `../ride/` | Public live-trip page that SOS/share links open (`brodrive.in/ride/?s=…`) | The existing website |

All three apps talk to the same backend, so a booking made in the rider app shows up in the captain app and in the admin panel at the same time.

## Try it without any accounts (demo mode)

Every app has a demo mode with sample data, so you can click through without Firebase:

- Rider and captain apps: build with `--dart-define=DEMO=true`. OTP is **1234**; the demo ride PIN on the captain side is **4719**. The captain app has a "Demo: skip" link on the registration form.
- Admin panel: runs in demo mode automatically until a Firebase config is added, or add `?demo` to the URL.

```bash
cd apps/mobile/rider && flutter run --dart-define=DEMO=true
```

```bash
cd apps/admin && npm install && npm run dev
```

## Going live

See [docs/SETUP.md](docs/SETUP.md). Further reading:

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the pieces fit together and how a ride flows
- [docs/FARES.md](docs/FARES.md): fare formula, Chandigarh defaults, rules the admin panel enforces
- [docs/SECURITY.md](docs/SECURITY.md): permissions, data access rules, payments, safety
