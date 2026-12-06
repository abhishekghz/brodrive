# Fares

All prices come from one fare engine, `backend/functions/src/fare.ts`. The backend uses it to quote and bill, and the admin panel's Pricing page uses the same file for its live preview, so the preview always matches what riders pay. Every number below can be changed in **Fares & surge** in the admin panel without a new app release.

## City ride formula

```
fare = base fare (covers first 2 km)
     + per-km rate × km after that
     + per-minute rate × ride minutes
     + waiting charge (after 3–5 free minutes at pickup)
     + night charge (+20%, 10 pm – 6 am)
     × surge (only where ops has set a surge zone)
     − coupon
     + GST 5%
```

The result is then kept inside the legal band: **at least 0.5× and at most 1.5× the official government fare** for that vehicle type (MVAG 2025). A minimum fare applies to short trips.

## Chandigarh defaults

| Vehicle | Seats | Base (first 2 km) | Per km | Per min | Minimum | Commission |
|---|---|---|---|---|---|---|
| Bike | 1 | ₹25 | ₹7 | ₹0.5 | ₹25 | 15% |
| E-Rickshaw | 4 | ₹25 | ₹9 | ₹0.5 | ₹25 | 12% |
| Auto | 3 | ₹35 | ₹11 | ₹1 | ₹35 | 15% |
| Cab Mini | 4 | ₹49 | ₹13 | ₹1.5 | ₹99 | 20% |
| Cab Sedan | 4 | ₹59 | ₹15 | ₹1.5 | ₹129 | 20% |
| Cab XL | 6 | ₹79 | ₹19 | ₹2 | ₹179 | 20% |

These are set a little below what riders currently see on Rapido, Ola and Uber in the tricity, and the official band stops them going too low or too high. E-rickshaws are limited to 10 km trips, bikes and autos to 40 km, and cabs to 60 km (use outstation beyond that).

### Example: CSIR-CSIO (Sector 30) → PGIMER (Sector 12), 8.6 km, 22 min

Output of the fare engine with default settings:

| Vehicle | Daytime | Night (10 pm – 6 am) | Captain gets (day) | "Name your fare" range |
|---|---|---|---|---|
| Bike | ₹86 | ₹103 | ₹70 | ₹42 – ₹126 |
| E-Rickshaw | ₹100 | ₹120 | ₹84 | ₹66 – ₹194 |
| Auto | ₹137 | ₹164 | ₹111 | ₹66 – ₹194 |
| Cab Mini | ₹176 | ₹212 | ₹135 | ₹121 – ₹362 |
| Cab Sedan | ₹201 | ₹240 | ₹153 | ₹121 – ₹362 |
| Cab XL | ₹260 | ₹313 | ₹199 | ₹136 – ₹405 |

Daytime auto breakdown: base ₹35 + 6.6 km × ₹11 = ₹73 + 22 min × ₹1 = ₹22, then GST ₹7, giving **₹137**.

## Name your fare (like inDrive)

For city rides, the rider can offer their own price with a slider. The slider only allows prices inside the legal band shown above. Captains see the offer and can accept it or counter with +₹10, +₹20 or +₹30. The rider picks the counter they like. The admin panel can switch this feature off.

## Rentals

| Package | Auto | Cab Mini | Cab Sedan | Cab XL |
|---|---|---|---|---|
| 1 hr / 10 km | ₹199 | ₹299 | ₹349 | ₹449 |
| 2 hr / 20 km | ₹379 | ₹549 | ₹649 | ₹849 |
| 4 hr / 40 km | — | ₹999 | ₹1,199 | ₹1,599 |
| 8 hr / 80 km | — | ₹1,799 | ₹1,999 | ₹2,699 |

Extra time is charged at ₹1.5–3 per minute and extra km at ₹11–15 per km, depending on the vehicle.

## Outstation

Same per-km rates as the outstation cabs on brodrive.in: Mini ₹11/km, Sedan ₹12/km, XL ₹15/km.

- **One way:** billed for at least 130 km.
- **Round trip:** billed for at least 250 km per day, or the actual km if more.
- Driver allowance ₹300 per day, plus ₹250 for each night away. Tolls, state tax and parking are added at actuals when the captain ends the trip.

## Rules the admin panel will not let you break

These follow the Motor Vehicle Aggregator Guidelines 2025. The server rejects a pricing save that breaks them, not just the screen.

- Fares stay between **0.5×** (minimum multiplier) and **1.5×** (surge cap) of the official fare. The surge cap can be raised to at most 2×.
- Commission is at most **20%**, so the captain always keeps at least **80%** of the fare. Commission is rounded down, in the captain's favour.
- Cancellation fee is at most **10% of the fare and ₹100**, and only after a 2-minute grace period.

## Who pays whom

| Rider pays by | Money goes to | Then |
|---|---|---|
| Cash or UPI straight to the captain | Captain | BroDrive's commission is added to the captain's dues. Above ₹500 of dues the captain must pay (in the app, through Razorpay) before going online again. |
| Online (UPI, card, netbanking via Razorpay) | BroDrive | The captain's share is added to their balance and paid out to their UPI/bank (Finance records payouts in the admin panel). |
| BroDrive wallet | BroDrive | Same as online. |
