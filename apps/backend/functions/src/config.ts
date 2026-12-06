import { db } from './util';
import { DEFAULT_PRICING, PricingConfig } from './fare';

export interface AppConfig {
  serviceArea: { west: number; south: number; east: number; north: number };
  services: { city: boolean; rental: boolean; outstation: boolean; nameYourFare: boolean };
  dispatch: { radiiKm: number[]; offerSeconds: number; maxRounds: number; batchSize: number };
  safety: { deviationMeters: number; deviationMinutes: number; stopMinutes: number; nightCheckIn: boolean; nightStartHour: number; nightEndHour: number };
  captain: { subscriptionDaily: number; earningModel: 'commission' | 'subscription'; cashLimitNegative: number };
  minVersion: { rider: number; captain: number };
  supportPhone: string;
  emergencyNumber: string; // 112 ERSS
  banners: { id: string; title: string; body: string; cta?: string; active: boolean }[];
  maintenance: { on: boolean; message: string };
}

export const DEFAULT_APP: AppConfig = {
  serviceArea: { west: 76.55, south: 30.55, east: 77.05, north: 30.92 },
  services: { city: true, rental: true, outstation: true, nameYourFare: true },
  dispatch: { radiiKm: [3, 5, 8], offerSeconds: 25, maxRounds: 3, batchSize: 6 },
  safety: { deviationMeters: 500, deviationMinutes: 2, stopMinutes: 5, nightCheckIn: true, nightStartHour: 21, nightEndHour: 6 },
  captain: { subscriptionDaily: 0, earningModel: 'commission', cashLimitNegative: -500 },
  minVersion: { rider: 1, captain: 1 },
  supportPhone: '+916202123608',
  emergencyNumber: '112',
  banners: [{ id: 'welcome', title: 'Welcome to BroDrive', body: 'Bike, auto and cab rides across Chandigarh, Mohali and Panchkula.', active: true }],
  maintenance: { on: false, message: '' },
};

let cache: { at: number; pricing: PricingConfig; app: AppConfig } | null = null;

/** Reads config/pricing and config/app, merged over defaults, cached for 60 s per instance. */
export async function loadConfig(): Promise<{ pricing: PricingConfig; app: AppConfig }> {
  if (cache && Date.now() - cache.at < 60_000) return cache;
  const [p, a] = await Promise.all([db.doc('config/pricing').get(), db.doc('config/app').get()]);
  const pricing = { ...DEFAULT_PRICING, ...(p.data() as Partial<PricingConfig> | undefined) };
  const app = { ...DEFAULT_APP, ...(a.data() as Partial<AppConfig> | undefined) };
  cache = { at: Date.now(), pricing, app };
  return cache;
}

export function clearConfigCache(): void { cache = null; }
