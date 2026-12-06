import { onCall } from 'firebase-functions/v2/https';
import { defineString } from 'firebase-functions/params';
import { getAuth } from 'firebase-admin/auth';
import { getMessaging } from 'firebase-admin/messaging';
import { z } from 'zod';
import { callOpts, db, uidOf, fail, audit, requireStaff } from './util';
import { checkPricing, DEFAULT_PRICING, PricingConfig } from './fare';
import { clearConfigCache, DEFAULT_APP } from './config';
import { dispatchRound } from './dispatch';
import { pushToUser } from './notify';
import type { Booking } from './models';

/** Mobile numbers that are always owner. Keep in step with ownerPhone() in firestore.rules and VITE_OWNER_PHONES. */
const OWNER_PHONES = defineString('OWNER_PHONES', { default: '+916202123608' });

/** The owner signs in to Control with an OTP on their number; this records the owner role and loads default settings once. */
export const bootstrapOwner = onCall(callOpts, async (req) => {
  const uid = uidOf(req);
  const phone = String(req.auth!.token.phone_number ?? '');
  if (!OWNER_PHONES.value().split(',').map((x) => x.trim()).includes(phone)) fail('This number is not a BroDrive owner number.', 'permission-denied');
  const u = await getAuth().getUser(uid);
  await getAuth().setCustomUserClaims(uid, { ...(u.customClaims ?? {}), role: 'owner' });
  await db.collection('staff').doc(uid).set({ role: 'owner', phone, name: u.displayName ?? '', addedAt: Date.now() }, { merge: true });
  for (const [path, defaults] of [['config/pricing', DEFAULT_PRICING], ['config/app', DEFAULT_APP]] as const) {
    const ref = db.doc(path);
    if (!(await ref.get()).exists) await ref.set(defaults);
  }
  await audit(uid, 'bootstrap_owner', uid, { phone });
  return { ok: true };
});

export const adminSetStaff = onCall(callOpts, async (req) => {
  const me = await requireStaff(req); // owner only (no extra roles listed)
  const { phone, email, role } = z.object({
    phone: z.string().regex(/^\+91\d{10}$/).optional(), email: z.string().email().optional(),
    role: z.enum(['owner', 'ops', 'support', 'finance', 'none']),
  }).refine((d) => d.phone || d.email, 'Phone number needed').parse(req.data);
  const u = await (phone ? getAuth().getUserByPhoneNumber(phone) : getAuth().getUserByEmail(email!)).catch(() => null);
  if (!u) fail('That person must open Control and sign in with an OTP once before you can add them.', 'not-found');
  if (u!.uid === me && role !== 'owner') fail('You cannot remove your own owner access.');
  await getAuth().setCustomUserClaims(u!.uid, { ...(u!.customClaims ?? {}), role: role === 'none' ? null : role });
  if (role === 'none') await db.collection('staff').doc(u!.uid).delete();
  else await db.collection('staff').doc(u!.uid).set({ role, phone: u!.phoneNumber ?? '', email: u!.email ?? '', name: u!.displayName ?? '', addedAt: Date.now() }, { merge: true });
  await audit(me, 'set_staff', u!.uid, { phone: u!.phoneNumber, role });
  return { ok: true };
});

export const adminSavePricing = onCall(callOpts, async (req) => {
  const me = await requireStaff(req, 'ops');
  const cfg = req.data as PricingConfig;
  if (!cfg || typeof cfg !== 'object' || !Array.isArray(cfg.categories) || !Array.isArray(cfg.rentals) || !Array.isArray(cfg.outstation)) fail('Pricing data is incomplete.', 'invalid-argument');
  const errs = checkPricing(cfg);
  if (errs.length) fail(errs.join(' '), 'invalid-argument');
  const before = (await db.doc('config/pricing').get()).data();
  await db.doc('config/pricing').set(cfg);
  clearConfigCache();
  await audit(me, 'save_pricing', 'config/pricing', { before, after: cfg });
  return { ok: true };
});

export const adminSaveAppConfig = onCall(callOpts, async (req) => {
  const me = await requireStaff(req, 'ops');
  const patch = z.record(z.string(), z.unknown()).parse(req.data);
  const allowed = Object.keys(DEFAULT_APP);
  for (const k of Object.keys(patch)) if (!allowed.includes(k)) fail(`Unknown setting ${k}`, 'invalid-argument');
  await db.doc('config/app').set(patch, { merge: true });
  clearConfigCache();
  await audit(me, 'save_app_config', 'config/app', patch);
  return { ok: true };
});

export const adminSetSurge = onCall(callOpts, async (req) => {
  const me = await requireStaff(req, 'ops');
  const input = z.object({
    global: z.number().min(1).max(2),
    zones: z.array(z.object({ name: z.string().max(40), box: z.object({ west: z.number(), south: z.number(), east: z.number(), north: z.number() }), multiplier: z.number().min(1).max(2), until: z.number(), active: z.boolean() })).max(30),
  }).parse(req.data);
  await db.doc('config/surge').set(input);
  await audit(me, 'set_surge', 'config/surge', input);
  return { ok: true };
});

export const adminBlockUser = onCall(callOpts, async (req) => {
  const me = await requireStaff(req, 'ops', 'support');
  const { uid, kind, blocked, reason } = z.object({ uid: z.string().max(128), kind: z.enum(['rider', 'captain']), blocked: z.boolean(), reason: z.string().min(3).max(200) }).parse(req.data);
  if (kind === 'rider') await db.collection('riders').doc(uid).set({ blocked, blockReason: reason }, { merge: true });
  else {
    await db.collection('captains').doc(uid).update({ status: blocked ? 'suspended' : 'approved', reviewNotes: reason });
    await db.collection('captainLocations').doc(uid).set({ online: false }, { merge: true });
  }
  await getAuth().revokeRefreshTokens(uid);
  await audit(me, blocked ? 'block' : 'unblock', uid, { kind, reason });
  return { ok: true };
});

/** Manual dispatch: ops picks a captain for a booking (outstation, rentals, or when auto-match fails). */
export const adminAssignBooking = onCall(callOpts, async (req) => {
  const me = await requireStaff(req, 'ops');
  const { bookingId, captainId } = z.object({ bookingId: z.string().max(20), captainId: z.string().max(128) }).parse(req.data);
  const ref = db.collection('bookings').doc(bookingId);
  const b = (await ref.get()).data() as Booking | undefined;
  if (!b || !['searching', 'negotiating', 'expired', 'scheduled'].includes(b.status)) fail('Booking is not waiting for a captain.');
  const now = Date.now();
  await db.collection('offers').doc(`${bookingId}_${captainId}`).set({
    bookingId, captainId, status: 'pending', createdAt: now, expiresAt: now + 5 * 60_000, categoryId: b!.categoryId, service: b!.service,
    pickup: b!.pickup, drop: b!.drop, km: b!.route.km, minutes: b!.route.minutes, pickupKm: 0, etaMin: 0, fare: b!.offeredFare ?? b!.quote.total,
    captainEarning: b!.quote.captainEarning, paymentMethod: b!.payment.method, riderFirstName: b!.riderName.split(' ')[0], safeHer: !!b!.safeHer, assignedBy: me,
  });
  await ref.update({ status: b!.status === 'expired' ? 'searching' : b!.status, 'dispatch.offeredTo': [...b!.dispatch.offeredTo, captainId], 'dispatch.lastAt': now });
  await pushToUser(captainId, 'Ride assigned by BroDrive', `${b!.pickup.name ?? b!.pickup.address} · Rs ${b!.quote.total}. Open the app to accept.`, { type: 'offer', bookingId }, 'offers');
  await audit(me, 'assign', bookingId, { captainId });
  return { ok: true };
});

export const adminCancelBooking = onCall(callOpts, async (req) => {
  const me = await requireStaff(req, 'ops', 'support');
  const { bookingId, reason } = z.object({ bookingId: z.string().max(20), reason: z.string().min(3).max(200) }).parse(req.data);
  const ref = db.collection('bookings').doc(bookingId);
  const b = (await ref.get()).data() as Booking | undefined;
  if (!b || ['completed', 'cancelled'].includes(b.status)) fail('Booking cannot be cancelled.');
  await ref.update({ status: 'cancelled', cancel: { by: 'admin', reason, fee: 0, at: Date.now() }, updatedAt: Date.now() });
  if (b!.captainId) await db.collection('captainLocations').doc(b!.captainId).set({ busy: false, bookingId: null }, { merge: true });
  await pushToUser(b!.riderId, 'Ride cancelled by BroDrive', reason, { bookingId });
  if (b!.captainId) await pushToUser(b!.captainId, 'Ride cancelled by BroDrive', reason, { bookingId });
  await audit(me, 'cancel', bookingId, { reason });
  return { ok: true };
});

export const adminRedispatch = onCall(callOpts, async (req) => {
  await requireStaff(req, 'ops');
  const { bookingId } = z.object({ bookingId: z.string().max(20) }).parse(req.data);
  await db.collection('bookings').doc(bookingId).update({ status: 'searching', 'dispatch.round': 0, 'dispatch.lastAt': 0 });
  return { offered: await dispatchRound(bookingId) };
});

export const adminBroadcast = onCall(callOpts, async (req) => {
  const me = await requireStaff(req, 'ops');
  const { audience, title, body } = z.object({ audience: z.enum(['riders', 'captains']), title: z.string().min(2).max(60), body: z.string().min(2).max(200) }).parse(req.data);
  await getMessaging().send({ topic: audience, notification: { title, body } });
  await db.collection('broadcasts').add({ audience, title, body, by: me, at: Date.now() });
  return { ok: true };
});

/** Signed, short-lived link so staff can view a captain's papers without making Storage public. */
export const adminDocUrl = onCall(callOpts, async (req) => {
  await requireStaff(req, 'ops', 'support');
  const { path } = z.object({ path: z.string().regex(/^captains\/[\w-]+\/docs\/[\w.-]+$/) }).parse(req.data);
  const { getStorage } = await import('firebase-admin/storage');
  const [url] = await getStorage().bucket().file(path).getSignedUrl({ action: 'read', expires: Date.now() + 10 * 60_000 });
  await audit(req.auth!.uid, 'view_doc', path);
  return { url };
});
