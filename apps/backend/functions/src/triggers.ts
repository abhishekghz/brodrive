import { onDocumentCreated, onDocumentUpdated } from 'firebase-functions/v2/firestore';
import { randomBytes } from 'node:crypto';
import { db, FieldValue, REGION, istHour } from './util';
import { loadConfig } from './config';
import { sms } from './notify';
import type { Booking } from './models';

/** Captain balance is the sum of ledger entries; this keeps captains/{id}.balance in step. */
export const onLedgerEntry = onDocumentCreated({ document: 'ledger/{id}', region: REGION }, async (e) => {
  const d = e.data?.data();
  if (!d?.captainId || typeof d.amount !== 'number') return;
  await db.collection('captains').doc(d.captainId).set({ balance: FieldValue.increment(d.amount) }, { merge: true });
});

/** Daily numbers for the admin dashboard. */
export const onBookingUpdate = onDocumentUpdated({ document: 'bookings/{id}', region: REGION }, async (e) => {
  const before = e.data?.before.data() as Booking | undefined;
  const after = e.data?.after.data() as Booking | undefined;
  if (!before || !after || before.status === after.status) return;
  const day = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  const ref = db.collection('stats').doc(day);
  const inc = (n = 1) => FieldValue.increment(n);
  if (after.status === 'completed') await ref.set({ completed: inc(), revenue: inc(after.final?.fare ?? 0), commission: inc(after.final?.commission ?? 0), [`byCategory.${after.categoryId}`]: inc() }, { merge: true });
  if (after.status === 'cancelled') await ref.set({ cancelled: inc(), [`cancelBy.${after.cancel?.by ?? 'unknown'}`]: inc() }, { merge: true });
  if (after.status === 'expired') await ref.set({ unfulfilled: inc() }, { merge: true });
  if (after.status === 'accepted' && after.shareContacts?.length) await autoShareNightRide(after);
});

/** Rider turned on "share night rides": when a captain accepts a night ride, text the live-trip link to their contacts. */
async function autoShareNightRide(b: Booking) {
  const { app } = await loadConfig();
  const h = istHour();
  const { nightStartHour: from, nightEndHour: to } = app.safety;
  const night = from > to ? h >= from || h < to : h >= from && h < to;
  if (!night) return;
  const token = randomBytes(12).toString('hex');
  await db.collection('shareLinks').doc(token).set({ bookingId: b.id, createdBy: 'auto-night', expiresAt: Date.now() + 12 * 3600e3 });
  const first = (b.riderName ?? 'Your contact').split(' ')[0];
  await Promise.all(b.shareContacts!.slice(0, 5).map((c) =>
    sms(c.phone, `BroDrive: ${first} is on a night ride. Track it live: https://brodrive.in/ride/?s=${token}`, 'share')));
}

export const onBookingCreate = onDocumentCreated({ document: 'bookings/{id}', region: REGION }, async (e) => {
  const day = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  await db.collection('stats').doc(day).set({ requested: FieldValue.increment(1) }, { merge: true });
  void e;
});
