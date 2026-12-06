/**
 * BroDrive fare engine (pure functions, no Firebase imports, so the admin panel and tests can use it).
 *
 * Rules it enforces (Chandigarh, 2025):
 *  - Chandigarh Transport Dept notification of 7 July 2025 fixes the official base fare per vehicle class
 *    (cab 4+1: Rs 90 first 3 km + Rs 25/km; cab 6+1: Rs 100 + Rs 28/km; auto & e-rickshaw: Rs 50 + Rs 13/km;
 *    bike taxi: Rs 30 + Rs 9/km).
 *  - Motor Vehicle Aggregator Guidelines 2025: an aggregator may charge from 50% of that base fare up to a
 *    surge cap (2x nationally; Chandigarh's draft rules said 1.5x, so 1.5 is the default here and admin can change it).
 *  - Cancellation penalty: 10% of fare, at most Rs 100, for rider or captain without a valid reason.
 *
 * BroDrive's own tariff (base + per km + per minute, like Rapido/Ola/Uber) is computed first, then clamped into
 * [minMultiplier x official, surgeCap x official] so the price is always legal.
 */

export type CategoryId = 'bike' | 'auto' | 'erick' | 'mini' | 'sedan' | 'xl';
export type ServiceType = 'city' | 'rental' | 'outstation';

export interface OfficialTariff { baseFare: number; baseKm: number; perKm: number }

export interface Category {
  id: CategoryId;
  name: string;
  tagline: string;
  seats: number;
  icon: 'bike' | 'auto' | 'erick' | 'hatch' | 'sedan' | 'suv';
  enabled: boolean;
  /** official notified fare used for the legal band */
  official: OfficialTariff;
  /** BroDrive tariff */
  baseFare: number;    // covers baseKm
  baseKm: number;
  perKm: number;
  perMin: number;      // ride time
  minFare: number;
  maxKm: number;       // longer trips must be booked as outstation
  waitFreeMin: number; // free waiting at pickup
  waitPerMin: number;
  cancelFee: number;   // shown to rider; real fee is computed with cancellationFee()
  gstPct: number;
  /** captain earning model; MVAG 2025: owner-driver keeps at least 80% */
  commissionPct: number;
}

export interface RentalPackage { id: string; hours: number; km: number; price: Partial<Record<CategoryId, number>>; extraKm: Partial<Record<CategoryId, number>>; extraMin: Partial<Record<CategoryId, number>> }

export interface OutstationTariff { categoryId: CategoryId; perKm: number; driverAllowance: number; minKmOneWay: number; minKmPerDayRound: number; nightAllowance: number }

export interface PricingConfig {
  city: string;
  currency: 'INR';
  minMultiplier: number;   // 0.5 per MVAG
  surgeCap: number;        // 1.5 Chandigarh draft rule, max 2
  nightPct: number;        // 10 PM - 6 AM
  nightStartHour: number;
  nightEndHour: number;
  pickupFreeKm: number;    // dead mileage covered by base fare
  pickupPerKm: number;     // charged beyond pickupFreeKm (0 = never)
  platformFee: number;     // flat per ride, 0 by default
  cancelPct: number;       // 10
  cancelMax: number;       // 100
  cancelGraceSec: number;  // free cancel window after captain accepts
  categories: Category[];
  rentals: RentalPackage[];
  outstation: OutstationTariff[];
}

export interface QuoteInput {
  categoryId: CategoryId;
  km: number;          // road distance pickup -> drop (Ola Directions)
  minutes: number;     // road duration
  hour: number;        // 0-23 IST pickup hour
  surge?: number;      // 1 = none
  pickupKm?: number;   // captain -> pickup distance (dead mileage)
  waitMin?: number;
  tolls?: number;
  parking?: number;
  discount?: number;   // coupon value in rupees
}

export interface FareLine { label: string; amount: number; kind?: 'base' | 'distance' | 'time' | 'night' | 'surge' | 'adjust' | 'wait' | 'pickup' | 'pass' | 'tax' | 'discount' | 'fee' }

export interface Quote {
  categoryId: CategoryId;
  km: number;
  minutes: number;
  lines: FareLine[];
  subtotal: number;    // before tax, tolls, discount
  tax: number;
  total: number;       // what the rider pays
  officialFare: number;
  floor: number;
  ceiling: number;
  surge: number;
  captainEarning: number;
  commission: number;
}

const r = (n: number) => Math.round(n);
const r1 = (n: number) => Math.round(n * 10) / 10;

export function officialFare(t: OfficialTariff, km: number): number {
  return t.baseFare + Math.max(0, km - t.baseKm) * t.perKm;
}

export function isNight(hour: number, cfg: Pick<PricingConfig, 'nightStartHour' | 'nightEndHour'>): boolean {
  const { nightStartHour: s, nightEndHour: e } = cfg;
  return s > e ? hour >= s || hour < e : hour >= s && hour < e;
}

export function getCategory(cfg: PricingConfig, id: CategoryId): Category {
  const c = cfg.categories.find((x) => x.id === id);
  if (!c) throw new Error(`Unknown category ${id}`);
  return c;
}

/** City ride quote. Pure and deterministic. */
export function quoteCity(cfg: PricingConfig, input: QuoteInput): Quote {
  const c = getCategory(cfg, input.categoryId);
  const km = r1(Math.max(0, input.km));
  const minutes = Math.max(0, Math.round(input.minutes));
  const surge = Math.min(Math.max(input.surge ?? 1, 1), cfg.surgeCap);
  const lines: FareLine[] = [];

  lines.push({ label: `Base fare (first ${c.baseKm} km)`, amount: c.baseFare, kind: 'base' });
  const extraKm = r1(Math.max(0, km - c.baseKm));
  if (extraKm > 0) lines.push({ label: `${extraKm} km x Rs ${c.perKm}`, amount: r(extraKm * c.perKm), kind: 'distance' });
  if (c.perMin > 0 && minutes > 0) lines.push({ label: `${minutes} min ride time`, amount: r(minutes * c.perMin), kind: 'time' });

  let fare = lines.reduce((s, l) => s + l.amount, 0);
  if (fare < c.minFare) { lines.push({ label: 'Minimum fare', amount: c.minFare - fare, kind: 'adjust' }); fare = c.minFare; }

  if (cfg.nightPct > 0 && isNight(input.hour, cfg)) {
    const n = r((fare * cfg.nightPct) / 100);
    lines.push({ label: `Night charge (${cfg.nightPct}%)`, amount: n, kind: 'night' });
    fare += n;
  }
  if (surge > 1) {
    const s = r(fare * (surge - 1));
    lines.push({ label: `High demand (${surge.toFixed(1)}x)`, amount: s, kind: 'surge' });
    fare += s;
  }

  // Legal band
  const official = r(officialFare(c.official, km));
  const floor = r(official * cfg.minMultiplier);
  const ceiling = r(official * cfg.surgeCap);
  if (fare < floor) { lines.push({ label: 'Regulated minimum', amount: floor - fare, kind: 'adjust' }); fare = floor; }
  if (fare > ceiling) { lines.push({ label: 'Capped at regulated maximum', amount: ceiling - fare, kind: 'adjust' }); fare = ceiling; }

  const pickupKm = Math.max(0, (input.pickupKm ?? 0) - cfg.pickupFreeKm);
  if (cfg.pickupPerKm > 0 && pickupKm > 0) {
    const p = r(pickupKm * cfg.pickupPerKm);
    lines.push({ label: `Long pickup (${r1(pickupKm)} km)`, amount: p, kind: 'pickup' });
    fare += p;
  }
  const waitMin = Math.max(0, (input.waitMin ?? 0) - c.waitFreeMin);
  if (waitMin > 0 && c.waitPerMin > 0) {
    const w = r(waitMin * c.waitPerMin);
    lines.push({ label: `Waiting ${waitMin} min`, amount: w, kind: 'wait' });
    fare += w;
  }
  if (cfg.platformFee > 0) { lines.push({ label: 'Platform fee', amount: cfg.platformFee, kind: 'fee' }); fare += cfg.platformFee; }

  return finish(cfg, c, km, minutes, surge, official, floor, ceiling, lines, fare, input);
}

function finish(cfg: PricingConfig, c: Category, km: number, minutes: number, surge: number, official: number, floor: number, ceiling: number,
  lines: FareLine[], subtotal: number, input: Pick<QuoteInput, 'tolls' | 'parking' | 'discount'>): Quote {
  const tax = r((subtotal * c.gstPct) / 100);
  if (tax > 0) lines.push({ label: `GST ${c.gstPct}%`, amount: tax, kind: 'tax' });
  let total = subtotal + tax;
  const pass = (input.tolls ?? 0) + (input.parking ?? 0);
  if (pass > 0) { lines.push({ label: 'Tolls & parking', amount: r(pass), kind: 'pass' }); total += r(pass); }
  const discount = Math.min(Math.max(0, input.discount ?? 0), subtotal);
  if (discount > 0) { lines.push({ label: 'Offer', amount: -r(discount), kind: 'discount' }); total -= r(discount); }
  // Captain keeps fare minus commission; discounts are funded by BroDrive, not the captain.
  const commission = Math.floor((subtotal * c.commissionPct) / 100); // round down: captain share never below the legal minimum
  const captainEarning = subtotal - commission + r(pass);
  return { categoryId: c.id, km, minutes, lines, subtotal, tax, total: r(total), officialFare: official, floor, ceiling, surge, captainEarning, commission };
}

/** Quote every enabled category for one route, cheapest first. */
export function quoteAll(cfg: PricingConfig, base: Omit<QuoteInput, 'categoryId'>): Quote[] {
  return cfg.categories
    .filter((c) => c.enabled && base.km <= c.maxKm)
    .map((c) => quoteCity(cfg, { ...base, categoryId: c.id }))
    .sort((a, b) => a.total - b.total);
}

/** inDrive-style "name your price": the offer must stay inside the legal band. */
export function offerBand(cfg: PricingConfig, q: Quote): { min: number; max: number } {
  const g = 1 + getCategory(cfg, q.categoryId).gstPct / 100;
  return { min: Math.ceil(q.floor * g), max: Math.floor(q.ceiling * g) };
}

export function validateOffer(cfg: PricingConfig, q: Quote, offered: number): { ok: boolean; reason?: string } {
  const b = offerBand(cfg, q);
  if (offered < b.min) return { ok: false, reason: `Minimum for this trip is Rs ${b.min}` };
  if (offered > b.max) return { ok: false, reason: `Maximum for this trip is Rs ${b.max}` };
  return { ok: true };
}

/** MVAG 2025: 10% of fare, capped. No fee inside the grace window or for a valid reason. */
export function cancellationFee(cfg: PricingConfig, fare: number, secondsSinceAccept: number, validReason: boolean): number {
  if (validReason || secondsSinceAccept <= cfg.cancelGraceSec) return 0;
  return Math.min(cfg.cancelMax, r((fare * cfg.cancelPct) / 100));
}

export function quoteRental(cfg: PricingConfig, pkgId: string, categoryId: CategoryId, usedKm: number, usedMin: number): Quote {
  const p = cfg.rentals.find((x) => x.id === pkgId);
  if (!p) throw new Error(`Unknown package ${pkgId}`);
  const c = getCategory(cfg, categoryId);
  const price = p.price[categoryId];
  if (price == null) throw new Error(`${c.name} not offered for ${pkgId}`);
  const lines: FareLine[] = [{ label: `${p.hours} hr / ${p.km} km package`, amount: price, kind: 'base' }];
  const xk = Math.max(0, usedKm - p.km), xm = Math.max(0, usedMin - p.hours * 60);
  if (xk > 0) lines.push({ label: `${r1(xk)} extra km`, amount: r(xk * (p.extraKm[categoryId] ?? c.perKm)), kind: 'distance' });
  if (xm > 0) lines.push({ label: `${r(xm)} extra min`, amount: r(xm * (p.extraMin[categoryId] ?? 2)), kind: 'time' });
  const subtotal = lines.reduce((s, l) => s + l.amount, 0);
  return finish(cfg, c, r1(usedKm), r(usedMin), 1, 0, 0, 0, lines, subtotal, {});
}

export function quoteOutstation(cfg: PricingConfig, categoryId: CategoryId, oneWayKm: number, trip: 'oneway' | 'round', days = 1, tolls = 0): Quote {
  const t = cfg.outstation.find((x) => x.categoryId === categoryId);
  if (!t) throw new Error(`Outstation not offered for ${categoryId}`);
  const c = getCategory(cfg, categoryId);
  const billKm = trip === 'oneway' ? Math.max(oneWayKm, t.minKmOneWay) : Math.max(oneWayKm * 2, days * t.minKmPerDayRound);
  const lines: FareLine[] = [
    { label: `${r(billKm)} km x Rs ${t.perKm}`, amount: r(billKm * t.perKm), kind: 'distance' },
    { label: `Driver allowance x ${trip === 'oneway' ? 1 : days}`, amount: t.driverAllowance * (trip === 'oneway' ? 1 : days), kind: 'fee' },
  ];
  const subtotal = lines.reduce((s, l) => s + l.amount, 0);
  return finish(cfg, c, r1(oneWayKm), 0, 1, 0, 0, 0, lines, subtotal, { tolls });
}

/** Defaults for Chandigarh tricity. Admin edits these in config/pricing. */
export const DEFAULT_PRICING: PricingConfig = {
  city: 'Chandigarh Tricity',
  currency: 'INR',
  minMultiplier: 0.5,
  surgeCap: 1.5,
  nightPct: 20,
  nightStartHour: 22,
  nightEndHour: 6,
  pickupFreeKm: 3,
  pickupPerKm: 0,
  platformFee: 0,
  cancelPct: 10,
  cancelMax: 100,
  cancelGraceSec: 120,
  categories: [
    { id: 'bike', name: 'Bike', tagline: 'Beat the traffic', seats: 1, icon: 'bike', enabled: true,
      official: { baseFare: 30, baseKm: 3, perKm: 9 }, baseFare: 25, baseKm: 2, perKm: 7, perMin: 0.5, minFare: 25, maxKm: 40,
      waitFreeMin: 3, waitPerMin: 1, cancelFee: 25, gstPct: 5, commissionPct: 15 },
    { id: 'auto', name: 'Auto', tagline: 'Everyday rides', seats: 3, icon: 'auto', enabled: true,
      official: { baseFare: 50, baseKm: 3, perKm: 13 }, baseFare: 35, baseKm: 2, perKm: 11, perMin: 1, minFare: 35, maxKm: 40,
      waitFreeMin: 3, waitPerMin: 1.5, cancelFee: 30, gstPct: 5, commissionPct: 15 },
    { id: 'erick', name: 'E-Rickshaw', tagline: 'Short hops, zero emission', seats: 4, icon: 'erick', enabled: true,
      official: { baseFare: 50, baseKm: 3, perKm: 13 }, baseFare: 25, baseKm: 2, perKm: 9, perMin: 0.5, minFare: 25, maxKm: 10,
      waitFreeMin: 3, waitPerMin: 1, cancelFee: 25, gstPct: 5, commissionPct: 12 },
    { id: 'mini', name: 'Cab Mini', tagline: 'Hatchback, AC', seats: 4, icon: 'hatch', enabled: true,
      official: { baseFare: 90, baseKm: 3, perKm: 25 }, baseFare: 49, baseKm: 2, perKm: 13, perMin: 1.5, minFare: 99, maxKm: 60,
      waitFreeMin: 5, waitPerMin: 2, cancelFee: 50, gstPct: 5, commissionPct: 20 },
    { id: 'sedan', name: 'Cab Sedan', tagline: 'Extra boot space', seats: 4, icon: 'sedan', enabled: true,
      official: { baseFare: 90, baseKm: 3, perKm: 25 }, baseFare: 59, baseKm: 2, perKm: 15, perMin: 1.5, minFare: 129, maxKm: 60,
      waitFreeMin: 5, waitPerMin: 2, cancelFee: 50, gstPct: 5, commissionPct: 20 },
    { id: 'xl', name: 'Cab XL', tagline: '6 seats, families', seats: 6, icon: 'suv', enabled: true,
      official: { baseFare: 100, baseKm: 3, perKm: 28 }, baseFare: 79, baseKm: 2, perKm: 19, perMin: 2, minFare: 179, maxKm: 60,
      waitFreeMin: 5, waitPerMin: 2.5, cancelFee: 60, gstPct: 5, commissionPct: 20 },
  ],
  rentals: [
    { id: '1h10', hours: 1, km: 10, price: { auto: 199, mini: 299, sedan: 349, xl: 449 }, extraKm: {}, extraMin: { auto: 1.5, mini: 2, sedan: 2.5, xl: 3 } },
    { id: '2h20', hours: 2, km: 20, price: { auto: 379, mini: 549, sedan: 649, xl: 849 }, extraKm: {}, extraMin: { auto: 1.5, mini: 2, sedan: 2.5, xl: 3 } },
    { id: '4h40', hours: 4, km: 40, price: { mini: 999, sedan: 1199, xl: 1599 }, extraKm: { mini: 11, sedan: 12, xl: 15 }, extraMin: { mini: 2, sedan: 2.5, xl: 3 } },
    { id: '8h80', hours: 8, km: 80, price: { mini: 1799, sedan: 1999, xl: 2699 }, extraKm: { mini: 11, sedan: 12, xl: 15 }, extraMin: { mini: 2, sedan: 2.5, xl: 3 } },
  ],
  // Same per-km rates as brodrive.in outstation cabs
  outstation: [
    { categoryId: 'mini', perKm: 11, driverAllowance: 300, minKmOneWay: 130, minKmPerDayRound: 250, nightAllowance: 250 },
    { categoryId: 'sedan', perKm: 12, driverAllowance: 300, minKmOneWay: 130, minKmPerDayRound: 250, nightAllowance: 250 },
    { categoryId: 'xl', perKm: 15, driverAllowance: 300, minKmOneWay: 130, minKmPerDayRound: 250, nightAllowance: 250 },
  ],
};

/** Validates an admin edit before it is saved. Returns a list of problems (empty = ok). */
export function checkPricing(cfg: PricingConfig): string[] {
  const errs: string[] = [];
  if (cfg.minMultiplier < 0.5) errs.push('Minimum multiplier cannot go below 0.5x of the official fare (MVAG 2025).');
  if (cfg.surgeCap > 2) errs.push('Surge cap cannot exceed 2x of the official fare (MVAG 2025).');
  if (cfg.surgeCap < 1) errs.push('Surge cap must be at least 1.');
  if (cfg.cancelMax > 100 || cfg.cancelPct > 10) errs.push('Cancellation fee is limited to 10% of fare and Rs 100.');
  for (const c of cfg.categories) {
    if (c.commissionPct > 20) errs.push(`${c.name}: commission above 20% breaks the 80% driver share rule.`);
    for (const k of ['baseFare', 'baseKm', 'perKm', 'perMin', 'minFare', 'maxKm'] as const) {
      if (!(c[k] >= 0)) errs.push(`${c.name}: ${k} must be a positive number.`);
    }
  }
  return errs;
}
