import { onCall } from 'firebase-functions/v2/https';
import { getAuth } from 'firebase-admin/auth';
import { getStorage } from 'firebase-admin/storage';
import { db, callOpts, uidOf, fail, audit } from './util';
import { ACTIVE } from './models';

/**
 * Deletes the caller's BroDrive account (Apple and Google both require this inside the app).
 *
 * Removed: rider profile, captain profile, uploaded documents and photos, device tokens,
 * live location, and the Firebase sign-in itself.
 * Kept, without name or phone: past bookings, ledger, payments and wallet entries,
 * because GST and payment records must be kept by law. Those keep only the uid.
 *
 * Refused while a ride is active or money is still to be settled either way.
 */
export const deleteAccount = onCall(callOpts, async (req) => {
  const uid = uidOf(req);
  const [asRider, asCaptain, riderSnap, capSnap] = await Promise.all([
    db.collection('bookings').where('riderId', '==', uid).where('status', 'in', ACTIVE).limit(1).get(),
    db.collection('bookings').where('captainId', '==', uid).where('status', 'in', ACTIVE).limit(1).get(),
    db.collection('riders').doc(uid).get(),
    db.collection('captains').doc(uid).get(),
  ]);
  if (!asRider.empty || !asCaptain.empty) fail('Please finish or cancel your current ride before deleting your account.');
  const wallet = (riderSnap.get('wallet') as number) ?? 0;
  if (wallet > 0) fail(`You have Rs ${wallet} in your BroDrive wallet. Please contact support to get it refunded first.`);
  const balance = (capSnap.get('balance') as number) ?? 0;
  if (balance < 0) fail(`Please clear BroDrive dues of Rs ${-balance} before deleting your account.`);
  if (balance > 0) fail(`You have Rs ${balance} in earnings still to be paid out. Please contact support to settle it first.`);

  // Scheduled rides are cancelled; past rides lose the name and phone.
  const scrub = async (field: 'riderId' | 'captainId') => {
    const snap = await db.collection('bookings').where(field, '==', uid).get();
    let batch = db.batch(); let n = 0;
    for (const d of snap.docs) {
      const patch: Record<string, unknown> = field === 'riderId'
        ? { riderName: 'Deleted user', riderPhone: '', shareContacts: [] }
        : { 'captain.name': 'Deleted captain', 'captain.phone': '', 'captain.photoUrl': null };
      if (d.get('status') === 'scheduled') Object.assign(patch, { status: 'cancelled', cancel: { by: 'system', reason: 'account deleted', fee: 0, at: Date.now() } });
      batch.update(d.ref, patch);
      if (++n % 400 === 0) { await batch.commit(); batch = db.batch(); }
    }
    await batch.commit();
  };
  await scrub('riderId');
  await scrub('captainId');

  // Profiles, sub-collections and files
  for (const ref of [db.collection('riders').doc(uid), db.collection('captains').doc(uid), db.collection('users').doc(uid), db.collection('captainLocations').doc(uid)]) {
    await db.recursiveDelete(ref);
  }
  const bucket = getStorage().bucket();
  await Promise.all([bucket.deleteFiles({ prefix: `captains/${uid}/` }), bucket.deleteFiles({ prefix: `riders/${uid}/` })]).catch(() => undefined);

  await audit(uid, 'account.delete', uid, { wasCaptain: capSnap.exists, wasRider: riderSnap.exists });
  await getAuth().deleteUser(uid);
  return { ok: true };
});
