import { describe, it, expect } from 'vitest';
import { DEFAULT_PRICING as P, quoteCity, quoteAll, cancellationFee, checkPricing, offerBand, validateOffer, quoteOutstation, quoteRental, officialFare, getCategory } from '../src/fare';
import { decodePolyline, distanceToRouteM } from '../src/safety';
import { missingItems } from '../src/captain';

// CSIO (Sector 30-C) to PGI (Sector 12): about 8.6 km by road, ~22 min in daytime traffic.
const CSIO_PGI = { km: 8.6, minutes: 22, hour: 11 };

describe('fare engine (Chandigarh)', () => {
  it('quotes every vehicle type, cheapest first, all inside the legal band', () => {
    const qs = quoteAll(P, CSIO_PGI);
    expect(qs.map((q) => q.categoryId)).toEqual(['bike', 'erick', 'auto', 'mini', 'sedan', 'xl'].filter((c) => qs.some((q) => q.categoryId === c)));
    for (const q of qs) {
      expect(q.subtotal).toBeGreaterThanOrEqual(q.floor);
      expect(q.subtotal).toBeLessThanOrEqual(q.ceiling);
      expect(q.total).toBe(q.subtotal + q.tax);
    }
    const t = Object.fromEntries(qs.map((q) => [q.categoryId, q.total]));
    console.table(qs.map((q) => ({ type: q.categoryId, total: q.total, official: q.officialFare, captain: q.captainEarning })));
    expect(t.bike).toBeLessThan(t.auto);
    expect(t.auto).toBeLessThan(t.mini);
    expect(t.mini).toBeLessThan(t.sedan);
    expect(t.sedan).toBeLessThan(t.xl);
  });

  it('e-rickshaw is not offered for trips longer than its max distance', () => {
    expect(quoteAll(P, { km: 14, minutes: 30, hour: 11 }).some((q) => q.categoryId === 'erick')).toBe(false);
  });

  it('uses official Chandigarh fare: cab 4+1 is Rs 90 for 3 km then Rs 25/km', () => {
    expect(officialFare(getCategory(P, 'sedan').official, 8.6)).toBeCloseTo(90 + 5.6 * 25);
    expect(officialFare(getCategory(P, 'bike').official, 2)).toBe(30);
  });

  it('never goes below 50% of the official fare', () => {
    const cheap = { ...P, categories: P.categories.map((c) => ({ ...c, baseFare: 1, perKm: 1, perMin: 0, minFare: 0 })) };
    const q = quoteCity(cheap, { categoryId: 'sedan', ...CSIO_PGI });
    expect(q.subtotal).toBe(q.floor);
    expect(q.lines.some((l) => l.label === 'Regulated minimum')).toBe(true);
  });

  it('caps surge at the configured cap and the price at cap x official', () => {
    const q = quoteCity(P, { categoryId: 'mini', ...CSIO_PGI, surge: 5 });
    expect(q.surge).toBe(1.5);
    expect(q.subtotal).toBeLessThanOrEqual(q.ceiling);
  });

  it('adds night charge between 10 PM and 6 AM', () => {
    const day = quoteCity(P, { categoryId: 'auto', ...CSIO_PGI, hour: 14 });
    const night = quoteCity(P, { categoryId: 'auto', ...CSIO_PGI, hour: 23 });
    expect(night.subtotal).toBeGreaterThan(day.subtotal);
    expect(night.lines.some((l) => l.kind === 'night')).toBe(true);
  });

  it('captain keeps at least 80% of the fare', () => {
    for (const q of quoteAll(P, CSIO_PGI)) expect(q.captainEarning / q.subtotal).toBeGreaterThanOrEqual(0.8);
  });

  it('cancellation fee is 10% capped at Rs 100, free in grace window or with valid reason', () => {
    expect(cancellationFee(P, 250, 600, false)).toBe(25);
    expect(cancellationFee(P, 5000, 600, false)).toBe(100);
    expect(cancellationFee(P, 250, 60, false)).toBe(0);
    expect(cancellationFee(P, 250, 600, true)).toBe(0);
  });

  it('name-your-fare offers must stay in the band', () => {
    const q = quoteCity(P, { categoryId: 'auto', ...CSIO_PGI });
    const b = offerBand(P, q);
    expect(validateOffer(P, q, b.min).ok).toBe(true);
    expect(validateOffer(P, q, b.min - 1).ok).toBe(false);
    expect(validateOffer(P, q, b.max + 1).ok).toBe(false);
  });

  it('rejects illegal pricing edits', () => {
    expect(checkPricing(P)).toEqual([]);
    expect(checkPricing({ ...P, surgeCap: 3 }).length).toBe(1);
    expect(checkPricing({ ...P, categories: [{ ...P.categories[0], commissionPct: 30 }] }).length).toBe(1);
  });

  it('outstation matches website rates (sedan Rs 12/km, 130 km min)', () => {
    const q = quoteOutstation(P, 'sedan', 115, 'oneway');
    expect(q.subtotal).toBe(130 * 12 + 300);
  });

  it('rental charges extra km and minutes beyond the package', () => {
    const q = quoteRental(P, '2h20', 'mini', 25, 130);
    expect(q.subtotal).toBe(549 + Math.round(5 * 13) + Math.round(10 * 2));
  });
});

describe('safety helpers', () => {
  it('decodes polylines and measures distance from route', () => {
    const line = decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
    expect(line[0]).toEqual({ lat: 38.5, lng: -120.2 });
    expect(distanceToRouteM(line[0], line)).toBeLessThan(1);
    expect(distanceToRouteM({ lat: 38.5, lng: -121.2 }, line)).toBeGreaterThan(50_000);
  });
});

describe('captain checklist', () => {
  it('lists missing items for a new captain', () => {
    const m = missingItems({ name: 'Harpreet', vehicle: { categoryId: 'auto' } }, new Set(['photo']));
    expect(m).toContain('Driving licence details');
    expect(m).toContain('Upload: permit');
    expect(m).not.toContain('Upload: photo');
  });
});
