/**
 * Matching riders with captains.
 * Round 1 offers the ride to the nearest online, approved, idle captains of that vehicle type within 3 km,
 * all at once (first to accept wins, like Rapido). If nobody accepts in ~25 s the sweep widens to 5 km, then 8 km,
 * then marks the booking expired so the rider can retry.
 */
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { geohashQueryBounds, distanceBetween } from 'geofire-common';
import { db, REGION, haversineKm } from './util';
import { loadConfig } from './config';
import { pushToUser } from './notify';
import type { Booking } from './models';

export interface NearbyCaptain { uid: string; km: number; etaMin: number; name: string; rating: number; vehicle: string }

export async function findNearbyCaptains(b: Pick<Booking, 'pickup' | 'categoryId' | 'riderGender' | 'safeHer'>, radiusKm: number, exclude: string[], limit: number): Promise<NearbyCaptain[]> {
  const center: [number, number] = [b.pickup.lat, b.pickup.lng];
  const bounds = geohashQueryBounds(center, radiusKm * 1000);
  const fresh = Date.now() - 2 * 60_000;
  const snaps = await Promise.all(bounds.map(([s, e]) =>
    db.collection('captainLocations').where('categoryId', '==', b.categoryId).where('online', '==', true)
      .orderBy('geohash').startAt(s).endAt(e).limit(100).get()));
  const out: NearbyCaptain[] = [];
  for (const snap of snaps) for (const d of snap.docs) {
    const c = d.data();
    if (c.busy || c.updatedAt < fresh || exclude.includes(d.id)) continue;
    if (b.safeHer && c.safeHerVerified !== true) continue; // SafeHer: only specially verified captains
    const km = distanceBetween([c.lat, c.lng], center);
    if (km > radiusKm) continue;
    out.push({ uid: d.id, km: Math.round(km * 10) / 10, etaMin: Math.max(2, Math.round((km * 1.35 / 20) * 60)), name: c.name ?? 'Captain', rating: c.rating ?? 5, vehicle: c.vehicle ?? '' });
  }
  return out.sort((x, y) => x.km - y.km).slice(0, limit);
}

/** Sends one round of offers. Returns how many captains were offered the ride. */
export async function dispatchRound(bookingId: string): Promise<number> {
  const { app } = await loadConfig();
  const ref = db.collection('bookings').doc(bookingId);
  const snap = await ref.get();
  const b = snap.data() as Booking | undefined;
  if (!b || !['searching', 'negotiating'].includes(b.status)) return 0;
  const round = b.dispatch.round;
  if (round >= app.dispatch.maxRounds) {
    if (b.status === 'searching') {
      await ref.update({ status: 'expired', updatedAt: Date.now() });
      await pushToUser(b.riderId, 'No captain nearby', 'All captains are busy right now. Please try again in a minute.', { bookingId });
    }
    return 0;
  }
  const radiusKm = app.dispatch.radiiKm[Math.min(round, app.dispatch.radiiKm.length - 1)];
  const exclude = [...b.dispatch.offeredTo, ...b.dispatch.declinedBy];
  const caps = await findNearbyCaptains(b, radiusKm, exclude, app.dispatch.batchSize);
  const now = Date.now();
  const fare = b.offeredFare ?? b.quote.total;
  const batch = db.batch();
  for (const c of caps) {
    batch.set(db.collection('offers').doc(`${bookingId}_${c.uid}`), {
      bookingId, captainId: c.uid, status: 'pending', createdAt: now, expiresAt: now + app.dispatch.offerSeconds * 1000,
      categoryId: b.categoryId, service: b.service, pickup: b.pickup, drop: b.drop, km: b.route.km, minutes: b.route.minutes,
      pickupKm: c.km, etaMin: c.etaMin, fare, riderOffered: b.offeredFare != null,
      captainEarning: b.offeredFare != null ? Math.round(b.offeredFare / (1 + b.quote.tax / Math.max(1, b.quote.subtotal)) * (1 - b.quote.commission / Math.max(1, b.quote.subtotal))) : b.quote.captainEarning,
      paymentMethod: b.payment.method, riderFirstName: b.riderName.split(' ')[0], safeHer: !!b.safeHer,
    });
  }
  batch.update(ref, {
    'dispatch.round': round + 1, 'dispatch.radiusKm': radiusKm, 'dispatch.lastAt': now,
    'dispatch.offeredTo': [...b.dispatch.offeredTo, ...caps.map((c) => c.uid)], updatedAt: now,
  });
  await batch.commit();
  await Promise.all(caps.map((c) => pushToUser(c.uid, `New ${b.service === 'city' ? 'ride' : b.service} request · Rs ${fare}`,
    `${c.km} km away · ${b.pickup.name || b.pickup.address}`, { type: 'offer', bookingId }, 'offers')));
  return caps.length;
}

/** Every minute: widen search for bookings whose last round got no taker, expire stale offers. */
export const dispatchSweep = onSchedule({ schedule: 'every 1 minutes', region: REGION, timeZone: 'Asia/Kolkata' }, async () => {
  const { app } = await loadConfig();
  const now = Date.now();
  const stale = await db.collection('bookings').where('status', '==', 'searching')
    .where('dispatch.lastAt', '<', now - app.dispatch.offerSeconds * 1000).limit(200).get();
  await Promise.all(stale.docs.map((d) => dispatchRound(d.id)));
  const old = await db.collection('offers').where('status', '==', 'pending').where('expiresAt', '<', now).limit(500).get();
  const batch = db.batch();
  old.docs.forEach((d) => batch.update(d.ref, { status: 'expired' }));
  if (!old.empty) await batch.commit();
  // Scheduled rides: start dispatch 20 minutes before pickup
  const due = await db.collection('bookings').where('status', '==', 'scheduled').where('scheduledAt', '<', now + 20 * 60_000).limit(100).get();
  await Promise.all(due.docs.map(async (d) => { await d.ref.update({ status: 'searching', 'dispatch.lastAt': 0 }); await dispatchRound(d.id); }));
});

export { haversineKm };
