import { DEFAULT_PRICING } from '@fare';

/** In-browser sample data so the panel can be explored before Firebase is connected (also used for screenshots). */
type R = Record<string, any> & { id: string };
let seed = 11;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const now = Date.now();
const H = 3600e3, D = 24 * H;

const places = [
  ['CSIO, Sector 30', 30.7225, 76.7925], ['PGIMER, Sector 12', 30.7649, 76.7757], ['Sector 17 Plaza', 30.7398, 76.7827], ['Elante Mall', 30.7056, 76.8013],
  ['ISBT Sector 43', 30.7225, 76.7517], ['Chandigarh Airport', 30.6735, 76.7885], ['Chandigarh Railway Station', 30.7029, 76.8216], ['Sukhna Lake', 30.7421, 76.8188],
  ['Panjab University', 30.7600, 76.7680], ['Mohali Phase 7', 30.7046, 76.7179], ['Panchkula Sector 5', 30.6942, 76.8606], ['Zirakpur VIP Road', 30.6425, 76.8173],
] as const;
const place = (i: number) => ({ address: `${places[i][0]}, Chandigarh`, name: places[i][0], lat: places[i][1], lng: places[i][2] });
const first = ['Aarav', 'Ishita', 'Rohan', 'Simran', 'Kabir', 'Navneet', 'Ananya', 'Harjot', 'Meera', 'Vikram', 'Tanvi', 'Jaspreet', 'Arjun', 'Pooja', 'Gurleen'];
const last = ['Sharma', 'Kaur', 'Singh', 'Verma', 'Bansal', 'Gill', 'Mehta', 'Sandhu', 'Arora', 'Malhotra'];
const phone = () => '+919' + String(Math.floor(rnd() * 1e9)).padStart(9, '0');
const cats = ['bike', 'auto', 'erick', 'mini', 'sedan', 'xl'];
const vehicles: Record<string, [string, string][]> = {
  bike: [['Honda', 'Shine'], ['Hero', 'Splendor+'], ['TVS', 'Jupiter']], auto: [['Bajaj', 'RE Compact'], ['Piaggio', 'Ape City']], erick: [['Mahindra', 'Treo'], ['YC', 'Yatri']],
  mini: [['Maruti', 'WagonR'], ['Hyundai', 'i10']], sedan: [['Maruti', 'Dzire'], ['Honda', 'Amaze']], xl: [['Maruti', 'Ertiga'], ['Toyota', 'Innova Crysta']],
};

const store: Record<string, Record<string, R>> = {};
const put = (col: string, r: R) => { (store[col] ??= {})[r.id] = r; };

// Captains
const statuses = ['approved', 'approved', 'approved', 'approved', 'approved', 'approved', 'approved', 'submitted', 'submitted', 'under_review', 'rejected', 'suspended', 'approved', 'approved', 'submitted'];
statuses.forEach((st, i) => {
  const cat = cats[i % cats.length];
  const [make, model] = pick(vehicles[cat]);
  const name = `${first[i]} ${pick(last)}`;
  const id = `cap${i + 1}`;
  put('captains', {
    id, status: st, name, phone: phone(), gender: i % 4 === 3 ? 'female' : 'male', dob: `19${70 + Math.floor(rnd() * 30)}-0${1 + (i % 9)}-1${i % 9}`,
    city: pick(['Chandigarh', 'Mohali', 'Panchkula', 'Zirakpur']), address: `House ${100 + i * 7}, Sector ${15 + i}, Chandigarh`, languages: ['Hindi', 'Punjabi'],
    emergencyContact: { name: 'Family', phone: phone(), relation: 'Brother' },
    licence: { number: `CH01${2010 + (i % 12)}000${4000 + i}`, expiry: `20${28 + (i % 6)}-05-31`, issuedState: 'Chandigarh', vehicleClasses: cat === 'bike' ? ['MCWG'] : cat === 'auto' || cat === 'erick' ? ['3W-T'] : ['LMV-T'] },
    kyc: { aadhaarLast4: String(1000 + i * 37).slice(-4), pan: '' },
    vehicle: { categoryId: cat, regNo: `CH0${1 + (i % 4)}${String.fromCharCode(65 + i)}${String.fromCharCode(66 + (i % 5))}${1000 + i * 113}`, make, model, year: 2018 + (i % 7), color: pick(['White', 'Silver', 'Grey', 'Green-yellow', 'Blue']),
      fuel: cat === 'erick' ? 'electric' : pick(['petrol', 'cng', 'diesel']), ownership: 'own', permitType: cat === 'bike' ? 'bike_taxi' : cat === 'auto' ? 'auto_permit' : cat === 'erick' ? 'erickshaw_reg' : 'contract_carriage',
      permitNumber: `CH/CC/${2300 + i}`, permitExpiry: '2027-03-31', insuranceExpiry: i === 1 ? '2026-11-30' : '2027-08-31', pucExpiry: '2027-02-15', fitnessExpiry: '2027-01-31' },
    bank: { upiId: `${first[i].toLowerCase()}@okaxis`, accountName: name },
    rating: st === 'approved' ? +(4.4 + rnd() * 0.55).toFixed(2) : 5, trips: st === 'approved' ? Math.floor(rnd() * 900) : 0, balance: st === 'approved' ? Math.round((rnd() - 0.55) * 1400) : 0,
    submittedAt: now - (i + 1) * 5 * H, createdAt: now - (i + 3) * D, safeHerVerified: i % 4 === 3,
  });
  const docKeys = ['photo', 'aadhaarFront', 'aadhaarBack', 'licenceFront', 'licenceBack', 'rc', 'insurance', ...(cat === 'bike' ? [] : ['permit']), 'puc', 'vehiclePhotoFront'];
  for (const k of docKeys) put(`captains/${id}/docs`, { id: k, path: `captains/${id}/docs/${k}.jpg`, status: st === 'approved' ? 'approved' : st === 'rejected' && k === 'permit' ? 'rejected' : 'pending', reason: st === 'rejected' && k === 'permit' ? 'Permit photo is blurry' : null, uploadedAt: now - (i + 1) * 6 * H });
  if (st === 'approved') {
    const p = place(i % places.length);
    put('captainLocations', { id, online: i % 5 !== 4, busy: i % 3 === 0, categoryId: cat, name: first[i], rating: 4.8, lat: p.lat + (rnd() - .5) * .03, lng: p.lng + (rnd() - .5) * .03, updatedAt: now - Math.floor(rnd() * 120e3) });
  }
});
const approved = Object.values(store.captains).filter((c) => c.status === 'approved');

// Riders
for (let i = 0; i < 14; i++) put('riders', { id: `rid${i + 1}`, name: `${pick(first)} ${pick(last)}`, phone: phone(), gender: pick(['female', 'male']), wallet: Math.floor(rnd() * 6) * 50, createdAt: now - Math.floor(rnd() * 60) * D, rides: Math.floor(rnd() * 40), blocked: i === 9 });
const riders = Object.values(store.riders);

// Bookings
const bStatus = ['completed', 'completed', 'completed', 'completed', 'completed', 'completed', 'cancelled', 'expired', 'started', 'accepted', 'searching', 'negotiating', 'arrived', 'completed', 'scheduled'];
for (let i = 0; i < 34; i++) {
  const st = i < bStatus.length ? bStatus[i] : pick(['completed', 'completed', 'completed', 'cancelled']);
  const a = Math.floor(rnd() * places.length); let b = Math.floor(rnd() * places.length); if (b === a) b = (a + 3) % places.length;
  const cap = pick(approved); const cat = cap.vehicle.categoryId; const r = pick(riders);
  const km = +(3 + rnd() * 12).toFixed(1); const fare = Math.round({ bike: 25 + km * 7, auto: 35 + km * 11, erick: 25 + km * 9, mini: 60 + km * 13, sedan: 70 + km * 15, xl: 95 + km * 19 }[cat as 'bike']);
  const hasCap = !['searching', 'negotiating', 'expired', 'scheduled'].includes(st);
  const created = now - (i < 15 ? i * 9 * 60e3 : i * 5 * H);
  const id = `BR${new Date(created + 5.5 * H).toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(rnd() * 46655 + 1296).toString(36).toUpperCase().padStart(4, 'X')}`;
  put('bookings', {
    id, status: st, service: i === 14 ? 'outstation' : i % 11 === 5 ? 'rental' : 'city', categoryId: cat, riderId: r.id, riderName: r.name, riderPhone: r.phone,
    pickup: place(a), drop: place(b), route: { km, minutes: Math.round(km * 2.6) }, quote: { total: fare, subtotal: Math.round(fare / 1.05) },
    offeredFare: st === 'negotiating' ? fare - 15 : null, safeHer: r.gender === 'female' && i % 3 === 0, sosOpen: i === 8,
    payment: { method: pick(['cash', 'cash', 'upi_direct', 'online', 'wallet']), status: st === 'completed' ? 'paid' : 'pending' },
    ...(hasCap ? { captainId: cap.id, captain: { name: cap.name, phone: cap.phone, rating: cap.rating, vehicle: { regNo: cap.vehicle.regNo, model: `${cap.vehicle.make} ${cap.vehicle.model}`, color: cap.vehicle.color } } } : {}),
    ...(st === 'completed' ? { final: { fare, commission: Math.floor(fare / 1.05 * (cat === 'mini' || cat === 'sedan' || cat === 'xl' ? .2 : .15)), captainEarning: Math.round(fare / 1.05 * .82) }, ratingByRider: { stars: pick([5, 5, 4, 5, 3]) } } : {}),
    ...(st === 'cancelled' ? { cancel: { by: pick(['rider', 'captain']), reason: pick(['Changed my plans', 'Captain asked to cancel', 'Rider not reachable']), fee: 0 } } : {}),
    ...(st === 'negotiating' ? { counters: { [approved[0].id]: { fare: fare - 15, etaMin: 3, name: approved[0].name, rating: 4.9, vehicle: approved[0].vehicle.regNo }, [approved[1].id]: { fare: fare + 5, etaMin: 2, name: approved[1].name, rating: 4.7, vehicle: approved[1].vehicle.regNo } } } : {}),
    ...(st === 'scheduled' ? { scheduledAt: now + 20 * H } : {}),
    createdAt: created, updatedAt: created + 20 * 60e3,
  });
}

// Safety, money, support
const sosB = Object.values(store.bookings).find((b) => b.sosOpen)!;
put('sosIncidents', { id: 'sos1', raisedBy: sosB.riderId, role: 'rider', kind: 'sos', bookingId: sosB.id, status: 'open', location: { lat: 30.7311, lng: 76.7712 }, trail: [], createdAt: now - 4 * 60e3, acknowledgedBy: null, notes: [], rider: { name: sosB.riderName, phone: sosB.riderPhone }, captain: { name: sosB.captain.name, phone: sosB.captain.phone, regNo: sosB.captain.vehicle.regNo } });
put('sosIncidents', { id: 'sos0', raisedBy: 'cap3', role: 'captain', kind: 'accident', bookingId: null, status: 'closed', location: { lat: 30.70, lng: 76.80 }, createdAt: now - 3 * D, acknowledgedBy: 'ops', notes: [{ by: 'Ops', text: 'Minor scrape, no injuries. Captain resumed.', at: now - 3 * D + 20 * 60e3 }] });
for (const b of Object.values(store.bookings).filter((x) => x.status === 'completed' && x.payment.method === 'online')) put('payments', { id: `order_${b.id.slice(-4)}${Math.floor(rnd() * 999)}`, uid: b.riderId, purpose: 'ride', bookingId: b.id, amount: b.final.fare, status: 'captured', createdAt: b.createdAt });
put('payments', { id: 'order_wal12', uid: 'rid2', purpose: 'wallet', amount: 500, status: 'captured', createdAt: now - 2 * D });
put('payments', { id: 'order_due44', uid: approved[2].id, purpose: 'dues', amount: 320, status: 'captured', createdAt: now - D });
for (const c of approved.slice(0, 6)) put('ledger', { id: `l${c.id}`, captainId: c.id, type: c.balance >= 0 ? 'trip_online' : 'trip_cash_commission', amount: c.balance, at: now - 6 * H });
put('safetyChecks', { id: Object.values(store.bookings).find((b) => b.status === 'started')!.id, riderId: 'rid3', askedAt: now - 3 * 60e3, issues: ['stopped for 6 min'], answered: false, escalated: true });
put('coupons', { id: 'FIRSTRIDE', type: 'flat', value: 50, maxDiscount: 50, minFare: 99, perUserLimit: 1, active: true, validUntil: now + 60 * D, categories: [] });
put('coupons', { id: 'TRICITY20', type: 'pct', value: 20, maxDiscount: 60, minFare: 150, perUserLimit: 3, active: true, validUntil: now + 20 * D, categories: ['mini', 'sedan'] });
put('coupons', { id: 'DIWALI', type: 'pct', value: 15, maxDiscount: 40, minFare: 0, perUserLimit: 2, active: false, validUntil: now - 30 * D, categories: [] });
put('tickets', { id: 't1', uid: 'rid4', role: 'rider', subject: 'Charged extra for waiting', bookingId: Object.keys(store.bookings)[2], status: 'open', createdAt: now - 3 * H, lastMessage: 'Captain waited only 2 minutes but I was charged waiting.' });
put('tickets', { id: 't2', uid: approved[1].id, role: 'captain', subject: 'Payout not received', status: 'open', createdAt: now - 26 * H, lastMessage: 'Last week online fares not in my UPI.' });
put('tickets', { id: 't3', uid: 'rid7', role: 'rider', subject: 'Lost item: black umbrella', status: 'resolved', createdAt: now - 4 * D, lastMessage: 'Returned by captain.' });
put('staff', { id: 's1', email: 'owner@brodrive.in', role: 'owner', name: 'Owner' });
put('staff', { id: 's2', email: 'ops@brodrive.in', role: 'ops', name: 'Ops desk' });
for (let i = 0; i < 9; i++) put('auditLog', { id: `a${i}`, actor: pick(['owner@brodrive.in', 'ops@brodrive.in']), action: pick(['captain.review', 'pricing.save', 'booking.cancel', 'sos.acknowledge', 'coupon.save', 'payout.record']), target: pick(Object.keys(store.captains)), at: now - i * 7 * H });
for (let d = 0; d < 14; d++) {
  const day = new Date(now + 5.5 * H - d * D).toISOString().slice(0, 10);
  const req = 120 + Math.floor(rnd() * 90) - d * 3; const comp = Math.floor(req * (0.78 + rnd() * .1));
  put('stats', { id: day, requested: req, completed: comp, cancelled: Math.floor(req * .1), unfulfilled: req - comp - Math.floor(req * .1), revenue: comp * (130 + Math.floor(rnd() * 30)), commission: comp * (19 + Math.floor(rnd() * 5)),
    byCategory: { bike: Math.floor(comp * .34), auto: Math.floor(comp * .28), erick: Math.floor(comp * .08), mini: Math.floor(comp * .16), sedan: Math.floor(comp * .1), xl: Math.floor(comp * .04) } });
}
put('config', { id: 'pricing', ...JSON.parse(JSON.stringify(DEFAULT_PRICING)) });
put('config', { id: 'app', serviceArea: { west: 76.55, south: 30.55, east: 77.05, north: 30.92 }, services: { city: true, rental: true, outstation: true, nameYourFare: true },
  dispatch: { radiiKm: [3, 5, 8], offerSeconds: 25, maxRounds: 3, batchSize: 6 }, safety: { deviationMeters: 500, deviationMinutes: 2, stopMinutes: 5, nightCheckIn: true, nightStartHour: 21, nightEndHour: 6 },
  captain: { subscriptionDaily: 0, earningModel: 'commission', cashLimitNegative: -500 }, minVersion: { rider: 1, captain: 1 }, supportPhone: '+916202123608', emergencyNumber: '112',
  banners: [{ id: 'welcome', title: 'Welcome to BroDrive', body: 'Bike, auto and cab rides across Chandigarh, Mohali and Panchkula.', active: true }], maintenance: { on: false, message: '' } });
put('config', { id: 'surge', zones: [{ name: 'Elante evening', box: { west: 76.795, south: 30.700, east: 76.808, north: 30.711 }, multiplier: 1.2, until: now + 2 * H, active: true }] });

const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const split = (path: string) => { const i = path.lastIndexOf('/'); return [path.slice(0, i), path.slice(i + 1)]; };
const doc = (path: string) => { const [c, id] = split(path); return store[c]?.[id] ?? null; };

export const demo = {
  list: (col: string) => Object.values(store[col] ?? {}),
  get: (path: string) => doc(path),
  subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; },
  write(path: string, data: Record<string, unknown> | null) {
    const [c, id] = split(path);
    if (data === null) delete store[c]?.[id]; else put(c, { ...(doc(path) ?? {}), ...data, id });
    emit();
  },
  async call(name: string, d: any): Promise<unknown> {
    await new Promise((r) => setTimeout(r, 350));
    const audit = (action: string, target: string) => put('auditLog', { id: `a${Date.now()}`, actor: 'demo@brodrive.in', action, target, at: Date.now() });
    switch (name) {
      case 'adminReviewCaptain': {
        const c = store.captains[d.captainId]; c.status = d.decision; c.reviewNotes = d.notes ?? null;
        for (const [k, v] of Object.entries<any>(d.docs ?? {})) Object.assign(store[`captains/${d.captainId}/docs`][k], v);
        audit('captain.review', d.captainId); break;
      }
      case 'adminAssignBooking': { const b = store.bookings[d.bookingId]; const c = store.captains[d.captainId]; Object.assign(b, { status: 'accepted', captainId: c.id, captain: { name: c.name, phone: c.phone, rating: c.rating, vehicle: { regNo: c.vehicle.regNo, model: c.vehicle.model, color: c.vehicle.color } } }); audit('booking.assign', b.id); break; }
      case 'adminCancelBooking': Object.assign(store.bookings[d.bookingId], { status: 'cancelled', cancel: { by: 'admin', reason: d.reason } }); audit('booking.cancel', d.bookingId); break;
      case 'adminRedispatch': Object.assign(store.bookings[d.bookingId], { status: 'searching' }); audit('booking.redispatch', d.bookingId); break;
      case 'adminRefund': store.bookings[d.bookingId].payment.refunded = d.amount; audit('payment.refund', d.bookingId); break;
      case 'adminRecordPayout': store.captains[d.captainId].balance -= d.amount; put('ledger', { id: `p${Date.now()}`, captainId: d.captainId, type: 'payout', amount: -d.amount, reference: d.reference, at: Date.now() }); audit('payout.record', d.captainId); break;
      case 'adminBlockUser': (d.kind === 'rider' ? store.riders : store.captains)[d.uid].blocked = d.blocked; audit(d.blocked ? 'user.block' : 'user.unblock', d.uid); break;
      case 'adminSOSAction': { const s = store.sosIncidents[d.incidentId]; if (d.action === 'acknowledge') { s.status = 'acknowledged'; s.acknowledgedBy = 'demo'; } if (d.action === 'close') s.status = 'closed'; if (d.action === 'escalate') s.status = 'escalated'; if (d.note) s.notes = [...(s.notes ?? []), { by: 'Demo', text: d.note, at: Date.now() }]; audit(`sos.${d.action}`, d.incidentId); break; }
      case 'adminSavePricing': put('config', { ...d, id: 'pricing' }); audit('pricing.save', 'config/pricing'); break;
      case 'adminSaveAppConfig': put('config', { ...store.config.app, ...d, id: 'app' }); audit('config.save', 'config/app'); break;
      case 'adminSetSurge': put('config', { ...d, id: 'surge' }); audit('surge.save', 'config/surge'); break;
      case 'adminBroadcast': put('broadcasts', { id: `b${Date.now()}`, ...d, at: Date.now() }); audit('broadcast.send', d.audience); break;
      case 'adminSetStaff': { const ex = Object.values(store.staff).find((s) => s.email === d.email); if (d.role === 'none') { if (ex) delete store.staff[ex.id]; } else put('staff', { id: ex?.id ?? `s${Date.now()}`, email: d.email, role: d.role }); audit('staff.set', d.email); break; }
      case 'adminDocUrl': return { url: docImage(d.path) };
      default: break;
    }
    emit();
    return { ok: true };
  },
};

/** Placeholder "document photo" so reviewers can try the verification flow in demo mode. */
function docImage(path: string) {
  const key = path.split('/').pop()!.replace(/\.\w+$/, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><rect width="640" height="400" rx="24" fill="#E3F4F1"/><rect x="28" y="28" width="584" height="344" rx="18" fill="#fff" stroke="#0F766E" stroke-width="3"/><circle cx="130" cy="170" r="58" fill="#CFE9E4"/><rect x="220" y="120" width="320" height="22" rx="6" fill="#0F766E"/><rect x="220" y="160" width="260" height="16" rx="6" fill="#93A3A1"/><rect x="220" y="190" width="290" height="16" rx="6" fill="#93A3A1"/><rect x="220" y="220" width="200" height="16" rx="6" fill="#93A3A1"/><text x="320" y="320" text-anchor="middle" font-family="sans-serif" font-size="26" fill="#0B4F4A">Sample ${key}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
