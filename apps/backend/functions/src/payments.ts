/**
 * Payments. Riders can pay: cash, UPI straight to the captain (Rapido-style QR/intent), online through
 * Razorpay (UPI, cards, net banking, wallets), or BroDrive wallet (topped up through Razorpay).
 * Captains clear commission dues through Razorpay; payouts to captains are recorded by finance staff.
 */
import { onCall, onRequest } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { createHmac, timingSafeEqual } from 'crypto';
import { z } from 'zod';
import { callOpts, db, uidOf, fail, REGION, audit, FieldValue } from './util';
import type { Booking } from './models';

export const RZP_KEY_ID = defineSecret('RAZORPAY_KEY_ID');
export const RZP_KEY_SECRET = defineSecret('RAZORPAY_KEY_SECRET');
export const RZP_WEBHOOK_SECRET = defineSecret('RAZORPAY_WEBHOOK_SECRET');

async function rzp(path: string, body?: unknown): Promise<any> {
  const auth = Buffer.from(`${RZP_KEY_ID.value()}:${RZP_KEY_SECRET.value()}`).toString('base64');
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method: body ? 'POST' : 'GET', headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10000),
  });
  const j = await res.json();
  if (!res.ok) throw new Error(j?.error?.description ?? `Razorpay ${res.status}`);
  return j;
}

const OrderIn = z.discriminatedUnion('purpose', [
  z.object({ purpose: z.literal('ride'), bookingId: z.string().max(20) }),
  z.object({ purpose: z.literal('wallet'), amount: z.number().int().min(50).max(10000) }),
  z.object({ purpose: z.literal('dues'), amount: z.number().int().min(1).max(50000) }),
]);

export const createPaymentOrder = onCall({ ...callOpts, secrets: [RZP_KEY_ID, RZP_KEY_SECRET] }, async (req) => {
  const uid = uidOf(req);
  const input = OrderIn.parse(req.data);
  let amount = 0, receipt = '';
  const notes: Record<string, string> = { uid, purpose: input.purpose };
  if (input.purpose === 'ride') {
    const b = (await db.collection('bookings').doc(input.bookingId).get()).data() as Booking | undefined;
    if (!b || b.riderId !== uid) fail('Booking not found.', 'not-found');
    if (b!.payment.status === 'paid') fail('Already paid.');
    amount = b!.final?.fare ?? b!.agreedFare ?? b!.offeredFare ?? b!.quote.total;
    receipt = b!.id; notes.bookingId = b!.id;
  } else {
    amount = input.amount; receipt = `${input.purpose}-${uid.slice(0, 8)}-${Date.now()}`;
  }
  const order = await rzp('/orders', { amount: amount * 100, currency: 'INR', receipt, notes });
  await db.collection('payments').doc(order.id).set({ uid, purpose: input.purpose, amount, status: 'created', bookingId: notes.bookingId ?? null, createdAt: Date.now() });
  if (input.purpose === 'ride') await db.collection('bookings').doc(notes.bookingId).update({ 'payment.orderId': order.id });
  return { orderId: order.id, amount: amount * 100, currency: 'INR', keyId: RZP_KEY_ID.value(), name: 'BroDrive' };
});

/** Razorpay webhook (set URL + secret in the Razorpay dashboard). The only place money is marked received. */
export const razorpayWebhook = onRequest({ region: REGION, secrets: [RZP_WEBHOOK_SECRET], maxInstances: 10 }, async (req, res) => {
  const sig = String(req.headers['x-razorpay-signature'] ?? '');
  const expected = createHmac('sha256', RZP_WEBHOOK_SECRET.value()).update(req.rawBody).digest('hex');
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) { res.status(400).send('bad signature'); return; }
  const ev = req.body?.event as string;
  const p = req.body?.payload?.payment?.entity;
  if (ev === 'payment.captured' && p?.order_id) {
    const ref = db.collection('payments').doc(p.order_id);
    await db.runTransaction(async (t) => {
      const s = await t.get(ref);
      if (!s.exists || s.get('status') === 'captured') return; // idempotent
      const { uid, purpose, amount, bookingId } = s.data()!;
      if (p.amount !== amount * 100) throw new Error('amount mismatch');
      t.update(ref, { status: 'captured', paymentId: p.id, method: p.method, capturedAt: Date.now() });
      if (purpose === 'ride') t.update(db.collection('bookings').doc(bookingId), { 'payment.status': 'paid', 'payment.paymentId': p.id, 'payment.paidAt': Date.now() });
      if (purpose === 'wallet') {
        t.set(db.collection('riders').doc(uid), { wallet: FieldValue.increment(amount) }, { merge: true });
        t.set(db.collection('walletTx').doc(), { uid, type: 'topup', amount, paymentId: p.id, at: Date.now() });
      }
      if (purpose === 'dues') t.set(db.collection('ledger').doc(), { captainId: uid, type: 'dues_paid', amount, paymentId: p.id, at: Date.now() });
    });
  }
  if (ev === 'payment.failed' && p?.order_id) await db.collection('payments').doc(p.order_id).set({ status: 'failed', error: p.error_description ?? null }, { merge: true });
  res.json({ ok: true });
});

export const adminRefund = onCall({ ...callOpts, secrets: [RZP_KEY_ID, RZP_KEY_SECRET] }, async (req) => {
  if (!['owner', 'finance'].includes(req.auth?.token?.role)) fail('Finance access required.', 'permission-denied');
  const { bookingId, amount, toWallet, reason } = z.object({ bookingId: z.string().max(20), amount: z.number().int().positive(), toWallet: z.boolean(), reason: z.string().min(3).max(200) }).parse(req.data);
  const b = (await db.collection('bookings').doc(bookingId).get()).data() as Booking | undefined;
  if (!b) fail('Booking not found.', 'not-found');
  if (toWallet || !b!.payment.paymentId) {
    await db.collection('riders').doc(b!.riderId).set({ wallet: FieldValue.increment(amount) }, { merge: true });
    await db.collection('walletTx').add({ uid: b!.riderId, type: 'refund', amount, bookingId, at: Date.now() });
  } else {
    await rzp(`/payments/${b!.payment.paymentId}/refund`, { amount: amount * 100, notes: { bookingId, reason } });
    await db.collection('bookings').doc(bookingId).update({ 'payment.status': 'refunded' });
  }
  await audit(req.auth!.uid, 'refund', bookingId, { amount, toWallet, reason });
  return { ok: true };
});

/** Finance records a payout sent to a captain's UPI/bank (manual or via RazorpayX). */
export const adminRecordPayout = onCall(callOpts, async (req) => {
  if (!['owner', 'finance'].includes(req.auth?.token?.role)) fail('Finance access required.', 'permission-denied');
  const { captainId, amount, reference } = z.object({ captainId: z.string().max(128), amount: z.number().int().positive(), reference: z.string().min(4).max(60) }).parse(req.data);
  const c = await db.collection('captains').doc(captainId).get();
  if ((c.get('balance') ?? 0) < amount) fail(`Captain balance is only Rs ${c.get('balance') ?? 0}.`);
  await db.collection('ledger').add({ captainId, type: 'payout', amount: -amount, reference, by: req.auth!.uid, at: Date.now() });
  await audit(req.auth!.uid, 'payout', captainId, { amount, reference });
  return { ok: true };
});
