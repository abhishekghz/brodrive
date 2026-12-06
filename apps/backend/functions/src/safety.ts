/**
 * Safety: SOS for riders and captains, live trip sharing (link opens on the web, no app needed),
 * automatic checks for route deviation and long stops, and night check-ins.
 * MVAG 2025 requires a panic button linked to a 24x7 control room: the admin panel's Safety desk.
 */
import { onCall, onRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { z } from 'zod';
import { randomBytes } from 'crypto';
import { callOpts, db, uidOf, fail, REGION, haversineKm, audit } from './util';
import { loadConfig } from './config';
import { pushToTopic, pushToUser, sms } from './notify';
import type { Booking } from './models';

const Loc = z.object({ lat: z.number(), lng: z.number(), accuracy: z.number().optional() });

export const triggerSOS = onCall(callOpts, async (req) => {
  const uid = uidOf(req);
  const { bookingId, location, kind } = z.object({ bookingId: z.string().max(20).optional(), location: Loc, kind: z.enum(['sos', 'unsafe', 'accident', 'medical']).default('sos') }).parse(req.data);
  let b: Booking | undefined;
  if (bookingId) {
    b = (await db.collection('bookings').doc(bookingId).get()).data() as Booking | undefined;
    if (!b || (b.riderId !== uid && b.captainId !== uid)) fail('Booking not found.', 'not-found');
  }
  const byCaptain = b?.captainId === uid;
  const now = Date.now();
  const token = randomBytes(12).toString('hex');
  const ref = await db.collection('sosIncidents').add({
    raisedBy: uid, role: byCaptain ? 'captain' : 'rider', kind, bookingId: bookingId ?? null, status: 'open',
    location, trail: [{ ...location, at: now }], createdAt: now, acknowledgedBy: null, acknowledgedAt: null, notes: [],
    rider: b ? { name: b.riderName, phone: b.riderPhone } : null,
    captain: b?.captain ? { name: b.captain.name, phone: b.captain.phone, regNo: b.captain.vehicle.regNo } : null,
    shareToken: token,
  });
  if (bookingId) {
    await db.collection('bookings').doc(bookingId).update({ sosOpen: true });
    await db.collection('shareLinks').doc(token).set({ bookingId, createdBy: uid, expiresAt: now + 24 * 3600e3, sos: true });
  }
  await pushToTopic('ops', 'SOS ALERT', `${byCaptain ? 'Captain' : 'Rider'} pressed SOS${b ? ` on ${bookingId}` : ''}. Open the Safety desk now.`, { incidentId: ref.id, type: 'sos' });
  // Emergency contacts get a live link
  const who = byCaptain ? db.collection('captains').doc(uid) : db.collection('riders').doc(uid);
  const person = await who.get();
  const contacts: { name: string; phone: string }[] = byCaptain ? [person.get('emergencyContact')].filter(Boolean) : (person.get('emergencyContacts') ?? []);
  const link = `https://brodrive.in/ride/?s=${token}`;
  await Promise.all(contacts.map((c) => sms(c.phone, `BroDrive SOS: ${person.get('name') ?? 'Your contact'} needs help. Live location: ${link} . Call 112 if needed.`, 'sos')));
  return { incidentId: ref.id, emergencyNumber: '112', supportPhone: (await loadConfig()).app.supportPhone, link };
});

/** App sends a location every 5 s while an SOS is open. */
export const sosLocation = onCall(callOpts, async (req) => {
  const uid = uidOf(req);
  const { incidentId, location } = z.object({ incidentId: z.string().max(40), location: Loc }).parse(req.data);
  const ref = db.collection('sosIncidents').doc(incidentId);
  const s = await ref.get();
  if (s.get('raisedBy') !== uid || s.get('status') === 'closed') return { ok: false };
  const trail = ((s.get('trail') as unknown[]) ?? []).slice(-300);
  await ref.update({ location, trail: [...trail, { ...location, at: Date.now() }] });
  return { ok: true };
});

export const adminSOSAction = onCall(callOpts, async (req) => {
  const role = req.auth?.token?.role;
  if (!role) fail('Staff access required.', 'permission-denied');
  const { incidentId, action, note } = z.object({ incidentId: z.string().max(40), action: z.enum(['acknowledge', 'note', 'escalate', 'close']), note: z.string().max(500).default('') }).parse(req.data);
  const ref = db.collection('sosIncidents').doc(incidentId);
  const s = await ref.get();
  if (!s.exists) fail('Not found.', 'not-found');
  if (action === 'close' && note.length < 5) fail('Write what happened before closing.', 'invalid-argument');
  const entry = { by: req.auth!.uid, action, note, at: Date.now() };
  await ref.update({
    notes: [...(s.get('notes') ?? []), entry],
    ...(action === 'acknowledge' ? { status: 'acknowledged', acknowledgedBy: req.auth!.uid, acknowledgedAt: Date.now() } : {}),
    ...(action === 'escalate' ? { status: 'escalated' } : {}),
    ...(action === 'close' ? { status: 'closed', closedAt: Date.now() } : {}),
  });
  if (action === 'close' && s.get('bookingId')) await db.collection('bookings').doc(s.get('bookingId')).update({ sosOpen: false });
  if (action === 'acknowledge') await pushToUser(s.get('raisedBy'), 'BroDrive safety team is on it', 'We have your live location and are calling you now.', { incidentId });
  await audit(req.auth!.uid, `sos_${action}`, incidentId, { note });
  return { ok: true };
});

/** Creates a link anyone can open to watch the trip live (no app needed). */
export const createShareLink = onCall(callOpts, async (req) => {
  const uid = uidOf(req);
  const { bookingId } = z.object({ bookingId: z.string().max(20) }).parse(req.data);
  const b = (await db.collection('bookings').doc(bookingId).get()).data() as Booking | undefined;
  if (!b || (b.riderId !== uid && b.captainId !== uid)) fail('Booking not found.', 'not-found');
  const token = randomBytes(12).toString('hex');
  await db.collection('shareLinks').doc(token).set({ bookingId, createdBy: uid, expiresAt: Date.now() + 12 * 3600e3 });
  return { url: `https://brodrive.in/ride/?s=${token}`, text: `Track my BroDrive ride live: https://brodrive.in/ride/?s=${token}` };
});

/** Public read-only trip view for a share token. Only safe fields: no phone numbers, no rider details. */
export const sharedTrip = onRequest({ region: REGION, cors: ['https://brodrive.in', 'https://www.brodrive.in'], maxInstances: 20 }, async (req, res) => {
  const token = String(req.query.s ?? '');
  if (!/^[a-f0-9]{24}$/.test(token)) { res.status(400).json({ error: 'bad link' }); return; }
  const l = await db.collection('shareLinks').doc(token).get();
  if (!l.exists || l.get('expiresAt') < Date.now()) { res.status(404).json({ error: 'This link has expired.' }); return; }
  const b = (await db.collection('bookings').doc(l.get('bookingId')).get()).data() as Booking;
  const live = (await db.collection('liveTrips').doc(b.id).get()).data() ?? {};
  const done = ['completed', 'cancelled', 'expired'].includes(b.status);
  res.set('Cache-Control', 'no-store').json({
    id: b.id, status: b.status, sos: !!b.sosOpen,
    pickup: { lat: b.pickup.lat, lng: b.pickup.lng, name: b.pickup.name ?? b.pickup.address },
    drop: b.drop ? { lat: b.drop.lat, lng: b.drop.lng, name: b.drop.name ?? b.drop.address } : null,
    captain: b.captain ? { name: b.captain.name.split(' ')[0], vehicle: b.captain.vehicle, rating: b.captain.rating, photoUrl: b.captain.photoUrl } : null,
    live: done ? null : { lat: live.lat, lng: live.lng, heading: live.heading, speed: live.speed, at: live.updatedAt },
    polyline: b.route.polyline ?? null, eta: b.route.minutes,
  });
});

/** Rider answers the "Are you OK?" prompt. */
export const safetyCheckReply = onCall(callOpts, async (req) => {
  const uid = uidOf(req);
  const { bookingId, ok } = z.object({ bookingId: z.string().max(20), ok: z.boolean() }).parse(req.data);
  const ref = db.collection('safetyChecks').doc(bookingId);
  const s = await ref.get();
  if (s.get('riderId') !== uid) fail('Not found.', 'not-found');
  await ref.update({ answered: true, ok, answeredAt: Date.now() });
  if (!ok) await pushToTopic('ops', 'Rider says NOT OK', `Booking ${bookingId}: rider answered they need help.`, { bookingId, type: 'safety' });
  return { ok: true };
});

/** Decodes an encoded polyline (Google/Ola format, precision 5). */
export function decodePolyline(str: string): { lat: number; lng: number }[] {
  const out: { lat: number; lng: number }[] = [];
  let i = 0, lat = 0, lng = 0;
  while (i < str.length) {
    for (const k of [0, 1]) {
      let shift = 0, result = 0, b: number;
      do { b = str.charCodeAt(i++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
      const d = result & 1 ? ~(result >> 1) : result >> 1;
      if (k === 0) lat += d; else lng += d;
    }
    out.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return out;
}

/** Shortest distance in metres from a point to a polyline (approximate, fine for city scale). */
export function distanceToRouteM(p: { lat: number; lng: number }, line: { lat: number; lng: number }[]): number {
  if (!line.length) return 0;
  let best = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i], b = line[i + 1];
    const kx = Math.cos((p.lat * Math.PI) / 180) * 111320, ky = 110540;
    const ax = a.lng * kx, ay = a.lat * ky, bx = b.lng * kx, by = b.lat * ky, px = p.lng * kx, py = p.lat * ky;
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
    best = Math.min(best, Math.hypot(px - (ax + t * dx), py - (ay + t * dy)));
  }
  return best === Infinity ? haversineKm(p, line[0]) * 1000 : best;
}

/** Every minute: check every running trip for route deviation and long stops; ask the rider if they are OK. */
export const safetySweep = onSchedule({ schedule: 'every 1 minutes', region: REGION, timeZone: 'Asia/Kolkata' }, async () => {
  const { app } = await loadConfig();
  const trips = await db.collection('liveTrips').where('status', '==', 'started').limit(500).get();
  const now = Date.now();
  for (const t of trips.docs) {
    const l = t.data();
    if (!l.lat || now - l.updatedAt > 3 * 60_000) {
      if (l.lat && now - l.updatedAt > 3 * 60_000 && !l.signalLostAlerted) {
        await t.ref.update({ signalLostAlerted: true });
        await pushToTopic('ops', 'Trip signal lost', `No location from ${t.id} for 3 minutes.`, { bookingId: t.id, type: 'safety' });
      }
      continue;
    }
    const b = (await db.collection('bookings').doc(t.id).get()).data() as Booking;
    const issues: string[] = [];
    if (b.route.polyline) {
      const off = distanceToRouteM({ lat: l.lat, lng: l.lng }, decodePolyline(b.route.polyline));
      const since = off > app.safety.deviationMeters ? (l.offRouteSince ?? now) : null;
      await t.ref.update({ offRouteSince: since });
      if (since && now - since >= app.safety.deviationMinutes * 60_000) issues.push(`off the planned route by ${Math.round(off)} m`);
    }
    if (l.stoppedSince && now - l.stoppedSince >= app.safety.stopMinutes * 60_000) issues.push(`stopped for ${Math.round((now - l.stoppedSince) / 60000)} min`);
    if (!issues.length) continue;
    const check = db.collection('safetyChecks').doc(t.id);
    const c = await check.get();
    if (c.exists && now - (c.get('askedAt') as number) < 10 * 60_000) {
      if (!c.get('answered') && now - (c.get('askedAt') as number) > 2 * 60_000 && !c.get('escalated')) {
        await check.update({ escalated: true });
        await pushToTopic('ops', 'Rider did not answer safety check', `${t.id}: ${issues.join(', ')}. Call the rider now.`, { bookingId: t.id, type: 'safety' });
      }
      continue;
    }
    await check.set({ riderId: b.riderId, askedAt: now, issues, answered: false, escalated: false });
    await pushToUser(b.riderId, 'Is everything OK?', `We noticed your ride is ${issues.join(' and ')}. Tap to tell us.`, { type: 'safety_check', bookingId: t.id }, 'safety');
  }
});
