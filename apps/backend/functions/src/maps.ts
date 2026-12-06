/**
 * Ola Maps proxy. The apps never hold the Ola REST key: they call these functions, which add the key
 * server-side, cache answers in Firestore (cuts the Ola bill) and fall back to an estimate if Ola is down.
 * The map tiles themselves are loaded by the apps with a separate, app-restricted key (see docs/SETUP.md).
 */
import { onCall } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { createHash } from 'crypto';
import { z } from 'zod';
import { callOpts, db, haversineKm, uidOf, fail } from './util';

export const OLA_KEY = defineSecret('OLA_MAPS_API_KEY');
const BASE = 'https://api.olamaps.io';
const CENTER = '30.7333,76.7794'; // Chandigarh

async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const id = createHash('sha1').update(key).digest('hex');
  const ref = db.collection('mapCache').doc(id);
  const snap = await ref.get();
  if (snap.exists && Date.now() - (snap.get('at') as number) < ttlMs) return snap.get('v') as T;
  const v = await fn();
  await ref.set({ v, at: Date.now(), k: key.slice(0, 200) });
  return v;
}

async function ola(path: string, method: 'GET' | 'POST' = 'GET'): Promise<any> {
  const key = OLA_KEY.value();
  if (!key) throw new Error('OLA_MAPS_API_KEY not set');
  const sep = path.includes('?') ? '&' : '?';
  const res = await fetch(`${BASE}${path}${sep}api_key=${encodeURIComponent(key)}`, {
    method, headers: { 'X-Request-Id': Math.random().toString(36).slice(2) }, signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error(`Ola ${res.status}`);
  return res.json();
}

export interface RouteResult { km: number; minutes: number; polyline?: string; source: 'ola' | 'estimate' }

/** Road route between two points. Used by quotes, so it is also called from other modules. */
export async function routeBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): Promise<RouteResult> {
  const k = `route:${a.lat.toFixed(4)},${a.lng.toFixed(4)}>${b.lat.toFixed(4)},${b.lng.toFixed(4)}`;
  try {
    return await cached(k, 6 * 3600e3, async () => {
      const j = await ola(`/routing/v1/directions?origin=${a.lat},${a.lng}&destination=${b.lat},${b.lng}&alternatives=false&steps=false&overview=full`, 'POST');
      const leg = j.routes?.[0]?.legs?.[0];
      if (!leg) throw new Error('no route');
      return { km: Math.round((leg.distance / 1000) * 10) / 10, minutes: Math.max(1, Math.round(leg.duration / 60)), polyline: j.routes[0].overview_polyline, source: 'ola' as const };
    });
  } catch {
    // Straight line x 1.35 is a fair road estimate in the tricity grid; 22 km/h average city speed.
    const km = Math.round(haversineKm(a, b) * 1.35 * 10) / 10;
    return { km, minutes: Math.max(2, Math.round((km / 22) * 60)), source: 'estimate' };
  }
}

const AutoIn = z.object({ q: z.string().min(2).max(120), lat: z.number().optional(), lng: z.number().optional() });
export const placesAutocomplete = onCall({ ...callOpts, secrets: [OLA_KEY] }, async (req) => {
  uidOf(req);
  const { q, lat, lng } = AutoIn.parse(req.data);
  const loc = lat && lng ? `${lat},${lng}` : CENTER;
  try {
    return await cached(`ac:${q.toLowerCase()}:${loc.slice(0, 9)}`, 7 * 86400e3, async () => {
      const j = await ola(`/places/v1/autocomplete?input=${encodeURIComponent(q)}&location=${loc}&radius=40000`);
      return (j.predictions ?? []).slice(0, 8).map((p: any) => ({
        placeId: p.place_id, name: p.structured_formatting?.main_text ?? p.description, address: p.description,
        lat: p.geometry?.location?.lat, lng: p.geometry?.location?.lng,
      }));
    });
  } catch (e) {
    fail('Search is not available right now. Pin the location on the map instead.');
  }
});

const RevIn = z.object({ lat: z.number(), lng: z.number() });
export const reverseGeocode = onCall({ ...callOpts, secrets: [OLA_KEY] }, async (req) => {
  uidOf(req);
  const { lat, lng } = RevIn.parse(req.data);
  try {
    return await cached(`rev:${lat.toFixed(4)},${lng.toFixed(4)}`, 30 * 86400e3, async () => {
      const j = await ola(`/places/v1/reverse-geocode?latlng=${lat},${lng}`);
      const r = j.results?.[0];
      return { address: r?.formatted_address ?? `${lat.toFixed(5)}, ${lng.toFixed(5)}`, name: r?.name ?? r?.address_components?.[0]?.long_name ?? '' };
    });
  } catch {
    return { address: `${lat.toFixed(5)}, ${lng.toFixed(5)}`, name: 'Pinned location' };
  }
});

const RouteIn = z.object({ from: RevIn, to: RevIn });
export const route = onCall({ ...callOpts, secrets: [OLA_KEY] }, async (req) => {
  uidOf(req);
  const { from, to } = RouteIn.parse(req.data);
  return routeBetween(from, to);
});
