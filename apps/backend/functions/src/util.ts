import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { HttpsError, CallableRequest } from 'firebase-functions/v2/https';
import type { StaffRole } from './models';

if (!getApps().length) initializeApp();
export const db = getFirestore();
export { FieldValue };

export const REGION = 'asia-south1'; // Mumbai, closest to Chandigarh

/** Options shared by every callable: region, App Check (only genuine apps), modest limits. */
export const callOpts = { region: REGION, enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== 'true', memory: '256MiB' as const, maxInstances: 50 };

export function uidOf(req: CallableRequest): string {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Please sign in.');
  return req.auth.uid;
}

const OWNER_PHONE_LIST = (process.env.OWNER_PHONES || '+916202123608').split(',').map((x) => x.trim());

/** Owner number, then the staff/{uid} doc the owner approved, then a custom claim. */
export async function staffRole(req: CallableRequest): Promise<StaffRole | null> {
  if (!req.auth) return null;
  if (OWNER_PHONE_LIST.includes(String(req.auth.token.phone_number ?? ''))) return 'owner';
  const s = await db.collection('staff').doc(req.auth.uid).get();
  return ((s.exists ? s.get('role') : req.auth.token.role) as StaffRole) ?? null;
}

/** owner can do everything; other roles only what is listed. No roles listed = owner only. */
export async function requireStaff(req: CallableRequest, ...roles: StaffRole[]): Promise<string> {
  const uid = uidOf(req);
  const role = await staffRole(req);
  if (!role || (role !== 'owner' && !roles.includes(role))) throw new HttpsError('permission-denied', 'Staff access required.');
  return uid;
}

export function fail(msg: string, code: 'invalid-argument' | 'failed-precondition' | 'not-found' | 'permission-denied' | 'resource-exhausted' = 'failed-precondition'): never {
  throw new HttpsError(code, msg);
}

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function code(n: number): string {
  let s = '';
  for (let i = 0; i < n; i++) s += ALPHA[Math.floor(Math.random() * ALPHA.length)];
  return s;
}

/** BR + yyMMdd (IST) + 4 chars, e.g. BR261206-K7QP. Keeps the website's BD... style but marks app rides. */
export function bookingId(now = Date.now()): string {
  const d = new Date(now + 5.5 * 3600e3);
  const p = (x: number) => String(x).padStart(2, '0');
  return `BR${p(d.getUTCFullYear() % 100)}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${code(4)}`;
}

export function istHour(ms = Date.now()): number {
  return new Date(ms + 5.5 * 3600e3).getUTCHours();
}

export function otp4(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export function maskPhone(p: string): string {
  const d = p.replace(/\D/g, '');
  return d.length > 4 ? 'xxxxxx' + d.slice(-4) : d;
}

export async function audit(actor: string, action: string, target: string, data: Record<string, unknown> = {}): Promise<void> {
  await db.collection('auditLog').add({ actor, action, target, data, at: Date.now() });
}

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Chandigarh tricity service area (Chandigarh, Mohali, Panchkula, Zirakpur, airport). Admin can override in config/app. */
export const TRICITY_BOX = { west: 76.55, south: 30.55, east: 77.05, north: 30.92 };
export function inBox(p: { lat: number; lng: number }, b = TRICITY_BOX): boolean {
  return p.lng >= b.west && p.lng <= b.east && p.lat >= b.south && p.lat <= b.north;
}
