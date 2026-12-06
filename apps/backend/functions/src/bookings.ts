import { onCall } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { callOpts, db, uidOf, fail, bookingId, istHour, otp4, haversineKm, inBox, audit } from './util';
import { loadConfig } from './config';
import { routeBetween, OLA_KEY } from './maps';
import { dispatchRound } from './dispatch';
import { pushToUser } from './notify';
import { quoteAll, quoteCity, quoteRental, quoteOutstation, offerBand, validateOffer, cancellationFee, getCategory, Quote, CategoryId, PricingConfig } from './fare';
import { ACTIVE, Booking, BookingStatus } from './models';

const Pt = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), address: z.string().max(300), name: z.string().max(120).optional(), placeId: z.string().max(200).optional() });
const Cat = z.enum(['bike', 'auto', 'erick', 'mini', 'sedan', 'xl']);
const Service = z.enum(['city', 'rental', 'outstation']);

const QuoteIn = z.object({
  service: Service.default('city'),
  pickup: Pt, drop: Pt.nullable(),
  rentalPackage: z.string().max(10).optional(),
  outstation: z.object({ trip: z.enum(['oneway', 'round']), days: z.number().int().min(1).max(30) }).optional(),
  scheduledAt: z.number().nullable().optional(),
});

async function surgeAt(p: { lat: number; lng: number }, pricing: PricingConfig): Promise<number> {
  const s = await db.doc('config/surge').get();
  const zones = (s.get('zones') as { box: { west: number; south: number; east: number; north: number }; multiplier: number; until: number; active: boolean }[] | undefined) ?? [];
  const now = Date.now();
  const z = zones.filter((x) => x.active && x.until > now && inBox(p, x.box)).map((x) => x.multiplier);
  return Math.min(pricing.surgeCap, Math.max(1, ...z, (s.get('global') as number) ?? 1));
}

async function buildQuotes(input: z.infer<typeof QuoteIn>) {
  const { pricing, app } = await loadConfig();
  if (!inBox(input.pickup, app.serviceArea)) fail('Pickup is outside our service area (Chandigarh, Mohali, Panchkula, Zirakpur).');
  if (!app.services[input.service]) fail('This service is paused right now.');
  const when = input.scheduledAt ?? Date.now();
  if (input.service === 'city') {
    if (!input.drop) fail('Choose a drop location.', 'invalid-argument');
    const r = await routeBetween(input.pickup, input.drop!);
    if (r.km < 0.3) fail('Pickup and drop are too close.', 'invalid-argument');
    const surge = await surgeAt(input.pickup, pricing);
    const quotes = quoteAll(pricing, { km: r.km, minutes: r.minutes, hour: istHour(when), surge });
    if (!quotes.length) fail('This trip is too long for a city ride. Book it as outstation.');
    return { route: r, surge, quotes, pricing, app };
  }
  if (input.service === 'rental') {
    const p = pricing.rentals.find((x) => x.id === input.rentalPackage) ?? pricing.rentals[0];
    const quotes = (Object.keys(p.price) as CategoryId[]).map((c) => quoteRental(pricing, p.id, c, p.km, p.hours * 60)).sort((a, b) => a.total - b.total);
    return { route: { km: p.km, minutes: p.hours * 60, source: 'estimate' as const }, surge: 1, quotes, pricing, app };
  }
  if (!input.drop) fail('Choose a destination.', 'invalid-argument');
  const r = await routeBetween(input.pickup, input.drop!);
  const o = input.outstation ?? { trip: 'oneway' as const, days: 1 };
  const quotes = pricing.outstation.map((t) => quoteOutstation(pricing, t.categoryId, r.km, o.trip, o.days)).sort((a, b) => a.total - b.total);
  return { route: r, surge: 1, quotes, pricing, app };
}

export const quoteFares = onCall({ ...callOpts, secrets: [OLA_KEY] }, async (req) => {
  uidOf(req);
  const input = QuoteIn.parse(req.data);
  const { route, surge, quotes, pricing, app } = await buildQuotes(input);
  return {
    route, surge,
    nameYourFare: app.services.nameYourFare && input.service === 'city',
    options: quotes.map((q) => {
      const c = getCategory(pricing, q.categoryId);
      return { ...q, name: c.name, tagline: c.tagline, seats: c.seats, icon: c.icon, band: input.service === 'city' ? offerBand(pricing, q) : null };
    }),
  };
});

const CreateIn = QuoteIn.extend({
  categoryId: Cat,
  paymentMethod: z.enum(['cash', 'upi_direct', 'online', 'wallet']),
  offeredFare: z.number().int().positive().optional(),
  couponCode: z.string().max(20).optional(),
  safeHer: z.boolean().optional(),
  shareContacts: z.array(z.object({ name: z.string().max(60), phone: z.string().regex(/^\+?\d{10,13}$/) })).max(5).optional(),
  bookFor: z.object({ name: z.string().max(60), phone: z.string().regex(/^\+?\d{10,13}$/) }).optional(), // booking for someone else
});

async function applyCoupon(code: string | undefined, riderId: string, q: Quote): Promise<number> {
  if (!code) return 0;
  const c = await db.collection('coupons').doc(code.toUpperCase()).get();
  if (!c.exists || !c.get('active') || (c.get('validUntil') ?? 0) < Date.now()) fail('This offer code is not valid.', 'invalid-argument');
  const cats = c.get('categories') as string[] | undefined;
  if (cats?.length && !cats.includes(q.categoryId)) fail('This offer is not valid for the selected ride.', 'invalid-argument');
  if (q.subtotal < (c.get('minFare') ?? 0)) fail(`Offer needs a fare of at least Rs ${c.get('minFare')}.`, 'invalid-argument');
  const used = await db.collection('couponUses').where('code', '==', c.id).where('riderId', '==', riderId).count().get();
  if (used.data().count >= (c.get('perUserLimit') ?? 1)) fail('You have already used this offer.', 'invalid-argument');
  const v = c.get('type') === 'pct' ? Math.round((q.subtotal * c.get('value')) / 100) : (c.get('value') as number);
  return Math.min(v, c.get('maxDiscount') ?? v);
}

export const createBooking = onCall({ ...callOpts, secrets: [OLA_KEY] }, async (req) => {
  const uid = uidOf(req);
  const input = CreateIn.parse(req.data);
  const rider = await db.collection('riders').doc(uid).get();
  if (!rider.exists || !rider.get('name')) fail('Please complete your profile first.');
  if (rider.get('blocked')) fail('Your account is on hold. Please contact support.', 'permission-denied');
  if ((rider.get('cancelDue') ?? 0) > 0 && input.paymentMethod === 'cash') {
    // cancellation fee owed is added to the next ride
  }
  const active = await db.collection('bookings').where('riderId', '==', uid).where('status', 'in', ACTIVE).limit(1).get();
  if (!active.empty) fail('You already have a ride in progress.');

  const { route, surge, quotes, pricing, app } = await buildQuotes(input);
  let q = quotes.find((x) => x.categoryId === input.categoryId);
  if (!q) fail('That ride type is not available for this trip.');
  const discount = await applyCoupon(input.couponCode, uid, q!);
  if (discount > 0 && input.service === 'city') q = quoteCity(pricing, { categoryId: input.categoryId, km: route.km, minutes: route.minutes, hour: istHour(input.scheduledAt ?? Date.now()), surge, discount });
  const dueFee = (rider.get('cancelDue') as number) ?? 0;
  if (input.offeredFare != null) {
    if (!app.services.nameYourFare || input.service !== 'city') fail('Name-your-fare is not available for this ride.');
    const v = validateOffer(pricing, q!, input.offeredFare);
    if (!v.ok) fail(v.reason!, 'invalid-argument');
  }
  if (input.paymentMethod === 'wallet' && ((rider.get('wallet') as number) ?? 0) < (input.offeredFare ?? q!.total)) fail('Not enough balance in BroDrive wallet.');
  const now = Date.now();
  const id = bookingId(now);
  const later = input.scheduledAt && input.scheduledAt > now + 30 * 60_000;
  const b: Booking = {
    id, service: input.service, categoryId: input.categoryId, status: (later ? 'scheduled' : 'searching') as BookingStatus,
    riderId: uid,
    riderName: input.bookFor?.name ?? rider.get('name'), riderPhone: input.bookFor?.phone ?? rider.get('phone') ?? req.auth!.token.phone_number ?? '',
    riderGender: rider.get('gender'),
    pickup: input.pickup, drop: input.drop,
    route, quote: { total: q!.total + dueFee, subtotal: q!.subtotal, tax: q!.tax, lines: dueFee ? [...q!.lines, { label: 'Previous cancellation fee', amount: dueFee, kind: 'fee' }] : q!.lines, surge: q!.surge, floor: q!.floor, ceiling: q!.ceiling, captainEarning: q!.captainEarning, commission: q!.commission },
    ...(input.offeredFare != null ? { offeredFare: input.offeredFare } : {}),
    ...(input.rentalPackage ? { rentalPackage: input.rentalPackage } : {}),
    ...(input.outstation ? { outstation: { ...input.outstation, startAt: input.scheduledAt ?? now } } : {}),
    scheduledAt: later ? input.scheduledAt! : null,
    payment: { method: input.paymentMethod, status: 'pending' },
    ...(input.couponCode ? { couponCode: input.couponCode.toUpperCase() } : {}),
    safeHer: !!input.safeHer,
    shareContacts: input.shareContacts ?? [],
    dispatch: { round: 0, radiusKm: 0, offeredTo: [], lastAt: 0, declinedBy: [] },
    createdAt: now, updatedAt: now,
  };
  await db.collection('bookings').doc(id).set(b);
  if (discount > 0) await db.collection('couponUses').add({ code: b.couponCode, riderId: uid, bookingId: id, amount: discount, at: now });
  if (!later) await dispatchRound(id);
  return { bookingId: id, status: b.status };
});

const IdIn = z.object({ bookingId: z.string().regex(/^BR\d{6}-[A-Z0-9]{4}$/) });

async function getBooking(id: string): Promise<{ ref: FirebaseFirestore.DocumentReference; b: Booking }> {
  const ref = db.collection('bookings').doc(id);
  const s = await ref.get();
  if (!s.exists) fail('Booking not found.', 'not-found');
  return { ref, b: s.data() as Booking };
}

/* ------------------------------ Rider actions ------------------------------ */

export const cancelByRider = onCall(callOpts, async (req) => {
  const uid = uidOf(req);
  const { bookingId: id, reason } = IdIn.extend({ reason: z.string().max(200).default('') }).parse(req.data);
  const { pricing } = await loadConfig();
  const VALID = ['Captain asked me to cancel', 'Captain not moving', 'Captain asked for extra money', 'Safety concern'];
  return db.runTransaction(async (t) => {
    const ref = db.collection('bookings').doc(id);
    const riderRef = db.collection('riders').doc(uid);
    const [bs, rs] = await Promise.all([t.get(ref), t.get(riderRef)]);
    const b = bs.data() as Booking | undefined;
    if (!b || b.riderId !== uid) fail('Booking not found.', 'not-found');
    if (!['scheduled', 'searching', 'negotiating', 'accepted', 'arrived'].includes(b!.status)) fail('This ride can no longer be cancelled.');
    const since = b!.acceptedAt ? (Date.now() - b!.acceptedAt) / 1000 : 0;
    const fee = b!.captainId ? cancellationFee(pricing, b!.agreedFare ?? b!.quote.total, since, VALID.includes(reason)) : 0;
    t.update(ref, { status: 'cancelled', cancel: { by: 'rider', reason, fee, at: Date.now() }, updatedAt: Date.now() });
    if (fee > 0) t.set(riderRef, { cancelDue: ((rs.get('cancelDue') as number) ?? 0) + fee }, { merge: true });
    if (fee > 0 && b!.captainId) t.set(db.collection('ledger').doc(), { captainId: b!.captainId, bookingId: id, type: 'cancel_compensation', amount: fee, at: Date.now() });
    if (b!.captainId) t.set(db.collection('captainLocations').doc(b!.captainId), { busy: false }, { merge: true });
    return { fee };
  }).then(async (r) => {
    const { b } = await getBooking(id);
    if (b.captainId) await pushToUser(b.captainId, 'Ride cancelled', `The rider cancelled ${id}.${r.fee ? ` You will get Rs ${r.fee} as compensation.` : ''}`, { bookingId: id });
    return r;
  });
});

export const acceptCounter = onCall(callOpts, async (req) => {
  const uid = uidOf(req);
  const { bookingId: id, captainId } = IdIn.extend({ captainId: z.string().min(5).max(128) }).parse(req.data);
  await db.runTransaction(async (t) => {
    const ref = db.collection('bookings').doc(id);
    const b = (await t.get(ref)).data() as Booking | undefined;
    if (!b || b.riderId !== uid) fail('Booking not found.', 'not-found');
    if (b!.status !== 'negotiating' && b!.status !== 'searching') fail('A captain is already assigned.');
    const c = b!.counters?.[captainId];
    if (!c) fail('That offer has expired.');
    await assignCaptain(t, ref, b!, captainId, c!.fare);
  });
  return { ok: true };
});

export const rateTrip = onCall(callOpts, async (req) => {
  const uid = uidOf(req);
  const { bookingId: id, stars, tags, comment } = IdIn.extend({ stars: z.number().int().min(1).max(5), tags: z.array(z.string().max(40)).max(8).default([]), comment: z.string().max(500).optional() }).parse(req.data);
  const { ref, b } = await getBooking(id);
  if (b.status !== 'completed') fail('You can rate after the trip.');
  const byRider = b.riderId === uid, byCaptain = b.captainId === uid;
  if (!byRider && !byCaptain) fail('Booking not found.', 'not-found');
  const field = byRider ? 'ratingByRider' : 'ratingByCaptain';
  if (b[field]) fail('Already rated.');
  await ref.update({ [field]: { stars, tags, ...(comment ? { comment } : {}) } });
  // Running average on the person rated
  const target = byRider ? db.collection('captains').doc(b.captainId!) : db.collection('riders').doc(b.riderId);
  await db.runTransaction(async (t) => {
    const s = await t.get(target);
    const n = (s.get('ratingCount') as number) ?? 0, avg = (s.get('rating') as number) ?? 5;
    const rating = Math.round(((avg * n + stars) / (n + 1)) * 100) / 100;
    t.set(target, { rating, ratingCount: n + 1 }, { merge: true });
    if (byRider) t.set(db.collection('captainLocations').doc(b.captainId!), { rating }, { merge: true });
  });
  return { ok: true };
});

/* ----------------------------- Captain actions ----------------------------- */

async function assignCaptain(t: FirebaseFirestore.Transaction, ref: FirebaseFirestore.DocumentReference, b: Booking, captainId: string, fare: number | null): Promise<void> {
  const capRef = db.collection('captains').doc(captainId);
  const locRef = db.collection('captainLocations').doc(captainId);
  const [cap, loc] = await Promise.all([t.get(capRef), t.get(locRef)]);
  if (cap.get('status') !== 'approved') fail('Captain is not active.');
  if (loc.get('busy')) fail('That captain just took another ride.');
  const v = cap.get('vehicle') ?? {};
  const now = Date.now();
  t.update(ref, {
    status: 'accepted', captainId, acceptedAt: now, updatedAt: now,
    ...(fare != null ? { agreedFare: fare } : {}),
    captain: { name: cap.get('name'), phone: cap.get('phone'), photoUrl: cap.get('photoUrl') ?? '', rating: cap.get('rating') ?? 5,
      vehicle: { regNo: v.regNo ?? '', model: `${v.make ?? ''} ${v.model ?? ''}`.trim(), color: v.color ?? '', categoryId: v.categoryId ?? b.categoryId } },
  });
  t.set(ref.collection('private').doc('otp'), { otp: otp4(), riderId: b.riderId, captainId });
  t.set(locRef, { busy: true, bookingId: b.id }, { merge: true });
  t.set(db.collection('liveTrips').doc(b.id), { riderId: b.riderId, captainId, lat: loc.get('lat') ?? null, lng: loc.get('lng') ?? null, heading: 0, updatedAt: now, status: 'accepted' });
  for (const other of b.dispatch.offeredTo) if (other !== captainId) t.set(db.collection('offers').doc(`${b.id}_${other}`), { status: 'taken' }, { merge: true });
  t.set(db.collection('offers').doc(`${b.id}_${captainId}`), { status: 'accepted' }, { merge: true });
}

async function requireApprovedCaptain(uid: string): Promise<FirebaseFirestore.DocumentSnapshot> {
  const c = await db.collection('captains').doc(uid).get();
  if (c.get('status') !== 'approved') fail('Your account is not verified yet.', 'permission-denied');
  return c;
}

export const respondToOffer = onCall(callOpts, async (req) => {
  const uid = uidOf(req);
  const { bookingId: id, action, fare } = IdIn.extend({ action: z.enum(['accept', 'decline', 'counter']), fare: z.number().int().positive().optional() }).parse(req.data);
  const cap = await requireApprovedCaptain(uid);
  const offerRef = db.collection('offers').doc(`${id}_${uid}`);
  const { pricing } = await loadConfig();
  const res = await db.runTransaction(async (t) => {
    const ref = db.collection('bookings').doc(id);
    const [bs, os] = await Promise.all([t.get(ref), t.get(offerRef)]);
    const b = bs.data() as Booking | undefined;
    if (!b || !os.exists) fail('Offer not found.', 'not-found');
    if (os.get('status') !== 'pending') fail(os.get('status') === 'taken' ? 'Another captain accepted this ride.' : 'This offer has expired.');
    if (!['searching', 'negotiating'].includes(b!.status)) { t.update(offerRef, { status: 'taken' }); fail('Another captain accepted this ride.'); }
    if (action === 'decline') {
      t.update(offerRef, { status: 'declined' });
      t.update(ref, { 'dispatch.declinedBy': [...b!.dispatch.declinedBy, uid] });
      return { status: 'declined' };
    }
    if (action === 'counter') {
      if (!fare) fail('Enter your fare.', 'invalid-argument');
      const q = { ...b!.quote, categoryId: b!.categoryId, km: b!.route.km, minutes: b!.route.minutes, officialFare: 0 } as unknown as Quote;
      const v = validateOffer(pricing, q, fare!);
      if (!v.ok) fail(v.reason!, 'invalid-argument');
      t.update(offerRef, { status: 'countered', counterFare: fare });
      t.update(ref, { status: 'negotiating', [`counters.${uid}`]: { fare, etaMin: os.get('etaMin'), name: cap.get('name'), rating: cap.get('rating') ?? 5, vehicle: `${cap.get('vehicle.model') ?? ''} · ${cap.get('vehicle.regNo') ?? ''}`, at: Date.now() }, updatedAt: Date.now() });
      return { status: 'countered' };
    }
    await assignCaptain(t, ref, b!, uid, b!.offeredFare ?? null);
    return { status: 'accepted' };
  });
  if (res.status === 'accepted') {
    const { b } = await getBooking(id);
    await pushToUser(b.riderId, 'Captain on the way', `${b.captain?.name} · ${b.captain?.vehicle.regNo} is coming to pick you up.`, { bookingId: id });
  }
  if (res.status === 'countered') {
    const { b } = await getBooking(id);
    await pushToUser(b.riderId, 'New fare offer', `${cap.get('name')} offered Rs ${fare}. Tap to accept.`, { bookingId: id });
  }
  return res;
});

async function captainBooking(uid: string, id: string, allowed: BookingStatus[]) {
  const { ref, b } = await getBooking(id);
  if (b.captainId !== uid) fail('Booking not found.', 'not-found');
  if (!allowed.includes(b.status)) fail(`Not possible while the ride is ${b.status}.`);
  return { ref, b };
}

export const captainArrived = onCall(callOpts, async (req) => {
  const uid = uidOf(req);
  const { bookingId: id, lat, lng } = IdIn.extend({ lat: z.number(), lng: z.number() }).parse(req.data);
  const { ref, b } = await captainBooking(uid, id, ['accepted']);
  const away = haversineKm({ lat, lng }, b.pickup);
  if (away > 0.5) fail(`You are ${away.toFixed(1)} km from the pickup point.`);
  await ref.update({ status: 'arrived', arrivedAt: Date.now(), updatedAt: Date.now() });
  await db.collection('liveTrips').doc(id).set({ status: 'arrived' }, { merge: true });
  await pushToUser(b.riderId, 'Your captain has arrived', `Share your ride PIN with ${b.captain?.name} to start.`, { bookingId: id });
  return { ok: true };
});

export const startTrip = onCall(callOpts, async (req) => {
  const uid = uidOf(req);
  const { bookingId: id, otp } = IdIn.extend({ otp: z.string().regex(/^\d{4}$/) }).parse(req.data);
  const { ref } = await captainBooking(uid, id, ['arrived']);
  const sec = await ref.collection('private').doc('otp').get();
  const tries = (sec.get('tries') as number) ?? 0;
  if (tries >= 5) fail('Too many wrong PINs. Ask the rider to call support.', 'resource-exhausted');
  if (sec.get('otp') !== otp) { await sec.ref.update({ tries: tries + 1 }); fail('Wrong PIN. Ask the rider for the 4-digit ride PIN.', 'invalid-argument'); }
  await ref.update({ status: 'started', startedAt: Date.now(), updatedAt: Date.now() });
  await db.collection('liveTrips').doc(id).set({ status: 'started', path: [] }, { merge: true });
  return { ok: true };
});

export const completeTrip = onCall(callOpts, async (req) => {
  const uid = uidOf(req);
  const { bookingId: id, trackedKm, tolls, parking } = IdIn.extend({ trackedKm: z.number().min(0).max(1000), tolls: z.number().min(0).max(5000).default(0), parking: z.number().min(0).max(1000).default(0) }).parse(req.data);
  const { ref, b } = await captainBooking(uid, id, ['started']);
  const { pricing } = await loadConfig();
  const now = Date.now();
  const minutes = Math.round((now - (b.startedAt ?? now)) / 60000);
  const waitMin = Math.round(((b.startedAt ?? now) - (b.arrivedAt ?? b.startedAt ?? now)) / 60000);
  // Bill the planned route unless the tracked distance is clearly longer (rider-requested detour); cap at 1.5x.
  const km = Math.min(Math.max(b.route.km, trackedKm), b.route.km * 1.5);
  let fare: Quote;
  if (b.service === 'rental') fare = quoteRental(pricing, b.rentalPackage!, b.categoryId, trackedKm, minutes);
  else if (b.service === 'outstation') fare = quoteOutstation(pricing, b.categoryId, b.route.km, b.outstation!.trip, b.outstation!.days, tolls + parking);
  else if (b.agreedFare != null || b.offeredFare != null) {
    const agreed = b.agreedFare ?? b.offeredFare!;
    const c = getCategory(pricing, b.categoryId);
    const sub = Math.round(agreed / (1 + c.gstPct / 100));
    fare = { ...quoteCity(pricing, { categoryId: b.categoryId, km, minutes, hour: istHour(b.startedAt), waitMin, tolls, parking }), subtotal: sub, tax: agreed - sub, total: agreed + tolls + parking,
      lines: [{ label: 'Agreed fare', amount: agreed, kind: 'base' }, ...(tolls + parking ? [{ label: 'Tolls & parking', amount: tolls + parking, kind: 'pass' as const }] : [])],
      commission: Math.floor((sub * c.commissionPct) / 100), captainEarning: sub - Math.floor((sub * c.commissionPct) / 100) + tolls + parking };
  } else fare = quoteCity(pricing, { categoryId: b.categoryId, km, minutes, hour: istHour(b.startedAt), surge: b.quote.surge, waitMin, tolls, parking });
  const due = b.quote.lines.find((l) => l.label === 'Previous cancellation fee')?.amount ?? 0;
  const total = fare.total + due;
  await db.runTransaction(async (t) => {
    const riderRef = db.collection('riders').doc(b.riderId);
    const capRef = db.collection('captains').doc(uid);
    const [rider, cap] = await Promise.all([t.get(riderRef), t.get(capRef)]);
    let paid = false;
    if (b.payment.method === 'wallet' && ((rider.get('wallet') as number) ?? 0) >= total) {
      t.update(riderRef, { wallet: (rider.get('wallet') as number) - total });
      t.set(db.collection('walletTx').doc(), { uid: b.riderId, type: 'ride', amount: -total, bookingId: id, at: now });
      paid = true;
    }
    if (due) t.update(riderRef, { cancelDue: 0 });
    t.update(ref, {
      status: 'completed', completedAt: now, updatedAt: now,
      final: { km, minutes, waitMin, fare: total, lines: fare.lines, captainEarning: fare.captainEarning, commission: fare.commission },
      ...(paid ? { 'payment.status': 'paid', 'payment.paidAt': now } : {}),
    });
    t.set(db.collection('captainLocations').doc(uid), { busy: false, bookingId: null }, { merge: true });
    t.set(db.collection('liveTrips').doc(id), { status: 'completed', endedAt: now }, { merge: true });
    // Captain ledger: online/wallet rides credit the earning; cash/UPI-direct rides debit the commission.
    const cash = b.payment.method === 'cash' || b.payment.method === 'upi_direct';
    const delta = cash ? -fare.commission : fare.captainEarning;
    t.update(capRef, { trips: ((cap.get('trips') as number) ?? 0) + 1 }); // balance moves via the ledger trigger
    t.set(db.collection('ledger').doc(), { captainId: uid, bookingId: id, type: cash ? 'commission' : 'earning', amount: delta, fare: total, at: now });
  });
  await pushToUser(b.riderId, 'Trip complete', `Total Rs ${total}. ${b.payment.method === 'cash' ? 'Please pay the captain in cash.' : b.payment.method === 'upi_direct' ? 'Pay the captain by UPI.' : ''}`, { bookingId: id });
  return { total, lines: fare.lines };
});

export const confirmPaymentReceived = onCall(callOpts, async (req) => {
  const uid = uidOf(req);
  const { bookingId: id } = IdIn.parse(req.data);
  const { ref, b } = await captainBooking(uid, id, ['completed']);
  if (!['cash', 'upi_direct'].includes(b.payment.method)) fail('This ride was paid online.');
  await ref.update({ 'payment.status': 'paid', 'payment.paidAt': Date.now() });
  return { ok: true };
});

export const cancelByCaptain = onCall(callOpts, async (req) => {
  const uid = uidOf(req);
  const { bookingId: id, reason } = IdIn.extend({ reason: z.string().max(200) }).parse(req.data);
  const { ref, b } = await captainBooking(uid, id, ['accepted', 'arrived']);
  const { pricing } = await loadConfig();
  const VALID = ['Rider not reachable', 'Rider asked to cancel', 'Vehicle breakdown', 'Safety concern'];
  const waitedLong = b.arrivedAt && Date.now() - b.arrivedAt > 5 * 60_000 && reason === 'Rider not reachable';
  const fee = cancellationFee(pricing, b.agreedFare ?? b.quote.total, (Date.now() - (b.acceptedAt ?? 0)) / 1000, VALID.includes(reason) || !!waitedLong);
  // Put the ride back into search for another captain instead of failing the rider.
  await ref.update({ status: 'searching', captainId: null, captain: null, acceptedAt: null, arrivedAt: null, 'dispatch.round': 0, 'dispatch.lastAt': 0, 'dispatch.declinedBy': [...b.dispatch.declinedBy, uid], updatedAt: Date.now() });
  await db.collection('captainLocations').doc(uid).set({ busy: false, bookingId: null }, { merge: true });
  if (fee > 0) await db.collection('ledger').add({ captainId: uid, bookingId: id, type: 'cancel_penalty', amount: -fee, at: Date.now() });
  await audit(uid, 'captain_cancel', id, { reason, fee });
  await pushToUser(b.riderId, 'Finding you another captain', 'Your captain had to cancel. We are assigning a new one.', { bookingId: id });
  await dispatchRound(id);
  return { fee };
});
