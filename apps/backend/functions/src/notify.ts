/** Push (FCM) and SMS helpers. SMS/WhatsApp go through one provider set in config; until then they are logged. */
import { getMessaging } from 'firebase-admin/messaging';
import { db } from './util';

export async function pushToUser(uid: string, title: string, body: string, data: Record<string, string> = {}, channel = 'rides'): Promise<void> {
  const snap = await db.collection('users').doc(uid).collection('devices').get();
  const tokens = snap.docs.map((d) => d.get('token') as string).filter(Boolean);
  if (!tokens.length) return;
  const res = await getMessaging().sendEachForMulticast({
    tokens,
    notification: { title, body },
    data,
    android: { priority: 'high', notification: { channelId: channel, sound: channel === 'offers' ? 'offer' : 'default' } },
    apns: { payload: { aps: { sound: 'default' } } },
  });
  // Remove dead tokens
  await Promise.all(res.responses.map((r, i) => (!r.success && /registration-token-not-registered|invalid-argument/.test(r.error?.code ?? '') ? snap.docs[i].ref.delete() : null)));
}

export async function pushToTopic(topic: string, title: string, body: string, data: Record<string, string> = {}): Promise<void> {
  await getMessaging().send({ topic, notification: { title, body }, data, android: { priority: 'high', notification: { channelId: 'safety' } } });
}

/**
 * Text message to a phone number (emergency contacts, share links).
 * Wire a provider (MSG91 / Gupshup WhatsApp / Exotel) in sendViaProvider; every message is also queued in
 * outbox so admin can see what was sent.
 */
export async function sms(to: string, text: string, kind: 'sos' | 'share' | 'otp' | 'info'): Promise<void> {
  await db.collection('outbox').add({ to, text, kind, status: 'queued', at: Date.now() });
}
