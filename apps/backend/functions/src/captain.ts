/**
 * Captain (driver) onboarding: the app saves the profile and uploads papers to Storage
 * (captains/{uid}/docs/{docKey}), then calls submitForReview. Admin approves or rejects each paper.
 */
import { onCall } from 'firebase-functions/v2/https';
import { getAuth } from 'firebase-admin/auth';
import { getStorage } from 'firebase-admin/storage';
import { z } from 'zod';
import { callOpts, db, uidOf, fail, audit } from './util';
import { REQUIRED_DOCS, DocKey } from './models';
import { pushToTopic } from './notify';

const Phone = z.string().regex(/^\+?\d{10,13}$/);
const DateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Profile = z.object({
  name: z.string().min(2).max(80),
  phone: Phone.optional(),
  email: z.string().email().max(120).optional().or(z.literal('')),
  dob: DateStr,
  gender: z.enum(['male', 'female', 'other']),
  address: z.string().min(5).max(300),
  city: z.enum(['Chandigarh', 'Mohali', 'Panchkula', 'Zirakpur', 'Kharar', 'Dera Bassi', 'Other']),
  languages: z.array(z.string().max(20)).max(6).default([]),
  emergencyContact: z.object({ name: z.string().max(60), phone: Phone, relation: z.string().max(30) }),
  referralCode: z.string().max(20).optional(),
});
const Licence = z.object({ number: z.string().min(8).max(20).transform((s) => s.toUpperCase().replace(/\s/g, '')), expiry: DateStr, issuedState: z.string().max(40), vehicleClasses: z.array(z.string().max(12)).max(8) });
const Kyc = z.object({ aadhaarLast4: z.string().regex(/^\d{4}$/), pan: z.string().regex(/^[A-Z]{5}\d{4}[A-Z]$/).optional().or(z.literal('')) });
const Vehicle = z.object({
  categoryId: z.enum(['bike', 'auto', 'erick', 'mini', 'sedan', 'xl']),
  regNo: z.string().min(6).max(14).transform((s) => s.toUpperCase().replace(/[\s-]/g, '')),
  make: z.string().max(30), model: z.string().max(40), year: z.number().int().min(2005).max(2030), color: z.string().max(20),
  fuel: z.enum(['petrol', 'diesel', 'cng', 'electric', 'hybrid']),
  ownership: z.enum(['own', 'family', 'fleet', 'rented']),
  ownerName: z.string().max(80).optional(),
  permitType: z.enum(['contract_carriage', 'all_india_tourist', 'auto_permit', 'erickshaw_reg', 'bike_taxi', 'private_not_permitted']),
  permitNumber: z.string().max(30).optional(),
  permitExpiry: DateStr.optional(),
  insuranceExpiry: DateStr, pucExpiry: DateStr.optional(), fitnessExpiry: DateStr.optional(),
});
const Bank = z.object({ upiId: z.string().regex(/^[\w.-]{2,}@[a-zA-Z]{2,}$/).optional(), accountName: z.string().max(80).optional(), accountNumber: z.string().regex(/^\d{9,18}$/).optional(), ifsc: z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/).optional() });

const SaveIn = z.object({ profile: Profile.partial().optional(), licence: Licence.optional(), kyc: Kyc.optional(), vehicle: Vehicle.optional(), bank: Bank.optional() });

/** Saves any part of the registration form. Locked while under review and after approval (except bank). */
export const captainSave = onCall(callOpts, async (req) => {
  const uid = uidOf(req);
  const data = SaveIn.parse(req.data);
  const ref = db.collection('captains').doc(uid);
  const s = await ref.get();
  const status = (s.get('status') as string) ?? 'draft';
  const editingLocked = ['submitted', 'under_review', 'approved', 'suspended'].includes(status);
  if (editingLocked && (data.profile || data.licence || data.vehicle || data.kyc)) fail('Your details are with our team. Contact support to change them.');
  if (data.vehicle) {
    const dup = await db.collection('captains').where('vehicle.regNo', '==', data.vehicle.regNo).limit(2).get();
    if (dup.docs.some((d) => d.id !== uid)) fail('This vehicle is already registered with another captain.');
    if (data.vehicle.permitType === 'private_not_permitted' && data.vehicle.categoryId !== 'bike') fail('A commercial permit is needed for autos and cabs.');
  }
  const now = Date.now();
  await ref.set({
    ...(s.exists ? {} : { status: 'draft', createdAt: now, rating: 5, ratingCount: 0, trips: 0, balance: 0, phone: req.auth!.token.phone_number ?? '' }),
    ...(data.profile ? Object.fromEntries(Object.entries(data.profile).map(([k, v]) => [k, v])) : {}),
    ...(data.licence ? { licence: data.licence } : {}),
    ...(data.kyc ? { kyc: data.kyc } : {}),
    ...(data.vehicle ? { vehicle: data.vehicle } : {}),
    ...(data.bank ? { bank: data.bank } : {}),
    updatedAt: now,
  }, { merge: true });
  return { ok: true };
});

/** Lists what is still missing, so the app can show a checklist. */
export function missingItems(c: FirebaseFirestore.DocumentData | undefined, uploaded: Set<string>): string[] {
  const miss: string[] = [];
  if (!c?.name) miss.push('Name');
  if (!c?.dob) miss.push('Date of birth');
  if (!c?.address) miss.push('Address');
  if (!c?.emergencyContact) miss.push('Emergency contact');
  if (!c?.licence) miss.push('Driving licence details');
  if (!c?.kyc) miss.push('Aadhaar details');
  if (!c?.vehicle) miss.push('Vehicle details');
  if (!c?.bank?.upiId && !c?.bank?.accountNumber) miss.push('UPI ID or bank account for payouts');
  const cat = c?.vehicle?.categoryId as keyof typeof REQUIRED_DOCS | undefined;
  for (const d of cat ? REQUIRED_DOCS[cat] : []) if (!uploaded.has(d)) miss.push(`Upload: ${d}`);
  if (c?.dob) {
    const age = (Date.now() - Date.parse(c.dob)) / (365.25 * 86400e3);
    if (age < 18) miss.push('You must be 18 or older');
  }
  if (c?.licence?.expiry && Date.parse(c.licence.expiry) < Date.now()) miss.push('Driving licence has expired');
  if (c?.vehicle?.insuranceExpiry && Date.parse(c.vehicle.insuranceExpiry) < Date.now()) miss.push('Insurance has expired');
  return miss;
}

async function uploadedDocs(uid: string): Promise<Set<string>> {
  const s = await db.collection('captains').doc(uid).collection('docs').get();
  return new Set(s.docs.filter((d) => d.get('path')).map((d) => d.id));
}

export const captainSubmit = onCall(callOpts, async (req) => {
  const uid = uidOf(req);
  const ref = db.collection('captains').doc(uid);
  const s = await ref.get();
  if (!['draft', 'rejected'].includes(s.get('status') ?? 'draft')) fail('Already submitted.');
  const miss = missingItems(s.data(), await uploadedDocs(uid));
  if (miss.length) return { ok: false, missing: miss };
  await ref.update({ status: 'submitted', submittedAt: Date.now(), reviewNotes: null });
  await pushToTopic('ops', 'New captain to verify', `${s.get('name')} · ${s.get('vehicle.categoryId')} · ${s.get('vehicle.regNo')}`, { captainId: uid });
  return { ok: true, missing: [] };
});

/** Records an uploaded paper. The file itself goes straight to Storage from the app (rules limit size/type). */
export const captainDocUploaded = onCall(callOpts, async (req) => {
  const uid = uidOf(req);
  const { docKey, path } = z.object({ docKey: z.string().max(30), path: z.string().max(200) }).parse(req.data);
  if (!path.startsWith(`captains/${uid}/docs/${docKey}`)) fail('Bad file path.', 'invalid-argument');
  const [exists] = await getStorage().bucket().file(path).exists();
  if (!exists) fail('Upload did not finish. Please try again.');
  await db.collection('captains').doc(uid).collection('docs').doc(docKey).set({ path, status: 'pending', uploadedAt: Date.now(), reason: null });
  return { ok: true };
});

export const captainStatus = onCall(callOpts, async (req) => {
  const uid = uidOf(req);
  const s = await db.collection('captains').doc(uid).get();
  const docs = await db.collection('captains').doc(uid).collection('docs').get();
  const uploaded = new Set(docs.docs.filter((d) => d.get('path')).map((d) => d.id));
  return {
    status: s.get('status') ?? 'new',
    reviewNotes: s.get('reviewNotes') ?? null,
    missing: missingItems(s.data(), uploaded),
    docs: Object.fromEntries(docs.docs.map((d) => [d.id, { status: d.get('status'), reason: d.get('reason') ?? null }])),
    required: s.get('vehicle.categoryId') ? REQUIRED_DOCS[s.get('vehicle.categoryId') as keyof typeof REQUIRED_DOCS] : [],
  };
});

/** Going online is checked on the server: approved, papers valid, not blocked for unpaid commission. */
export const captainGoOnline = onCall(callOpts, async (req) => {
  const uid = uidOf(req);
  const { online, lat, lng } = z.object({ online: z.boolean(), lat: z.number().optional(), lng: z.number().optional() }).parse(req.data);
  const c = await db.collection('captains').doc(uid).get();
  if (online) {
    if (c.get('status') !== 'approved') fail('Your account is not verified yet.', 'permission-denied');
    const today = new Date().toISOString().slice(0, 10);
    for (const [label, d] of [['Insurance', c.get('vehicle.insuranceExpiry')], ['Licence', c.get('licence.expiry')], ['Permit', c.get('vehicle.permitExpiry')], ['PUC', c.get('vehicle.pucExpiry')]] as const) {
      if (d && d < today) fail(`${label} expired on ${d}. Upload the new one to go online.`);
    }
    const settings = (await db.doc('config/app').get()).get('captain') ?? { cashLimitNegative: -500 };
    if ((c.get('balance') ?? 0) < settings.cashLimitNegative) fail(`Please clear BroDrive dues of Rs ${-c.get('balance')} to go online.`);
  }
  const { geohashForLocation } = await import('geofire-common');
  await db.collection('captainLocations').doc(uid).set({
    online, categoryId: c.get('vehicle.categoryId'), name: (c.get('name') as string)?.split(' ')[0] ?? 'Captain', rating: c.get('rating') ?? 5,
    vehicle: `${c.get('vehicle.model') ?? ''} · ${c.get('vehicle.regNo') ?? ''}`, safeHerVerified: c.get('safeHerVerified') === true,
    ...(lat != null && lng != null ? { lat, lng, geohash: geohashForLocation([lat, lng]) } : {}), updatedAt: Date.now(),
    ...(online ? {} : { busy: false }),
  }, { merge: true });
  await db.collection('captains').doc(uid).collection('sessions').add({ online, at: Date.now() });
  return { ok: true };
});

/* --------------------------- Admin: verification --------------------------- */

export const adminReviewCaptain = onCall(callOpts, async (req) => {
  const role = req.auth?.token?.role;
  if (!['owner', 'ops'].includes(role)) fail('Staff access required.', 'permission-denied');
  const { captainId, decision, notes, docs, safeHerVerified } = z.object({
    captainId: z.string().min(5).max(128),
    decision: z.enum(['under_review', 'approved', 'rejected', 'suspended']),
    notes: z.string().max(500).optional(),
    docs: z.record(z.string(), z.object({ status: z.enum(['approved', 'rejected', 'pending']), reason: z.string().max(200).optional() })).optional(),
    safeHerVerified: z.boolean().optional(),
  }).parse(req.data);
  const ref = db.collection('captains').doc(captainId);
  const s = await ref.get();
  if (!s.exists) fail('Captain not found.', 'not-found');
  const allDocKeys = new Set<string>(Object.values(REQUIRED_DOCS).flat());
  for (const k of Object.keys(docs ?? {})) if (!allDocKeys.has(k)) fail(`Unknown document "${k}".`, 'invalid-argument');
  if (decision === 'approved') {
    // Server-side gate: never approve unless every required paper is approved and the basics are legal.
    const c = s.data()!;
    const cat = c.vehicle?.categoryId as keyof typeof REQUIRED_DOCS | undefined;
    if (!cat || !REQUIRED_DOCS[cat]) fail('Vehicle details are missing.');
    const current = await ref.collection('docs').get();
    const status = new Map(current.docs.map((d) => [d.id, d.get('status') as string]));
    for (const [k, v] of Object.entries(docs ?? {})) status.set(k, v.status);
    const notOk = REQUIRED_DOCS[cat!].filter((k) => status.get(k) !== 'approved');
    if (notOk.length) fail(`Approve these documents first: ${notOk.join(', ')}.`);
    if (c.vehicle?.permitType === 'private_not_permitted') fail('A private (white plate) vehicle cannot be approved for paid rides.');
    if (!c.licence?.expiry || Date.parse(c.licence.expiry) < Date.now()) fail('Driving licence is missing or expired.');
    if (c.vehicle?.insuranceExpiry && Date.parse(c.vehicle.insuranceExpiry) < Date.now()) fail('Vehicle insurance has expired.');
    if (c.dob && (Date.now() - Date.parse(c.dob)) / (365.25 * 864e5) < 18) fail('Captain must be at least 18.');
  }
  const batch = db.batch();
  for (const [k, v] of Object.entries(docs ?? {})) batch.set(ref.collection('docs').doc(k as DocKey), { status: v.status, reason: v.reason ?? null, reviewedBy: req.auth!.uid, reviewedAt: Date.now() }, { merge: true });
  batch.update(ref, { status: decision, reviewNotes: notes ?? null, reviewedBy: req.auth!.uid, reviewedAt: Date.now(), ...(safeHerVerified != null ? { safeHerVerified } : {}), ...(decision === 'approved' ? { approvedAt: Date.now() } : {}) });
  if (decision !== 'approved') batch.set(db.collection('captainLocations').doc(captainId), { online: false }, { merge: true });
  await batch.commit();
  const user = await getAuth().getUser(captainId);
  await getAuth().setCustomUserClaims(captainId, { ...(user.customClaims ?? {}), captain: decision === 'approved' });
  await audit(req.auth!.uid, `captain_${decision}`, captainId, { notes, docs });
  const { pushToUser } = await import('./notify');
  const msg = { approved: ['You are verified!', 'Welcome to BroDrive. Go online to start taking rides.'], rejected: ['Some papers need attention', notes ?? 'Please check the highlighted documents and resubmit.'], under_review: ['Verification started', 'Our team is checking your papers.'], suspended: ['Account on hold', notes ?? 'Please contact support.'] }[decision];
  await pushToUser(captainId, msg[0], msg[1], { type: 'verification' });
  return { ok: true };
});
