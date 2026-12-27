/* ===================================================================================
 * BroDrive booking API — Google Apps Script web app
 *  - Stores bookings, vehicles and pricing rules in a Google Sheet it creates for you
 *  - Emails booking confirmations from YOUR Gmail account
 *  - Serves the live fleet & prices to the website and the admin panel
 *
 * Setup (one time): see README.md → "Connect bookings & email".
 * Script properties used:  ADMIN_KEY (required, your admin password)
 *                          OWNER_EMAIL (optional, defaults to the Google account running the script)
 *                          SHEET_ID (set automatically)
 * =================================================================================== */

var TZ = 'Asia/Kolkata';
var CATALOG_KEY = 'catalog-v2'; // bump when the catalog shape changes so old cached copies are ignored
var STATUSES = ['New', 'Confirmed', 'Ongoing', 'Completed', 'Cancelled'];
var B_COLS = ['id', 'created', 'status', 'service', 'trip', 'pickup', 'address', 'destination', 'km', 'start', 'when', 'end', 'days',
  'carId', 'carName', 'estimate', 'fareDetail', 'name', 'mobile', 'email', 'notes',
  'vehicleNo', 'driverName', 'driverPhone', 'finalFare', 'adminNotes', 'updated', 'history', 'until', 'pickupGeo', 'dropGeo',
  'trackToken', 'driverToken', 'tripStatus', 'kmCovered', 'startedAt', 'endedAt', 'partnerId', 'partnerPayout', 'payoutStatus', 'source', 'safeHer', 'family'];
var T_COLS = ['id', 'ts', 'lat', 'lng', 'acc', 'spd', 'phase']; // GPS points, one sheet per month: "Tracks yyMM"
var V_COLS = ['type', 'id', 'name', 'models', 'seats', 'bags', 'trans', 'fuel', 'icon', 'image', 'active', 'sort',
  'km', 'da', 'hr', 'transfer', 'local4h', 'local8h', 'day', 'half', 'xkm', 'dep', 'age', 'cityBase', 'cityKm', 'cityMin'];
var F_COLS = ['regNo', 'vehicleType', 'vehicleId', 'model', 'driverName', 'driverPhone', 'active', 'notes',
  'partnerId', 'carStatus', 'year', 'seats', 'fuel', 'ac', 'carrier', 'perKm', 'dayRate', 'da', 'tollIncluded', 'nightCharge',
  'rcFile', 'insFile', 'insExp', 'permitFile', 'permitType', 'permitExp', 'pucFile', 'pucExp', 'fitFile', 'fitExp', 'photos', 'updated'];
var P_COLS = ['id', 'created', 'status', 'name', 'mobile', 'email', 'city', 'kind', 'upi', 'pwHash', 'salt', 'session', 'sessionExp',
  'dlNo', 'dlExp', 'dlFile', 'aadhaarFile', 'photoFile', 'folderId', 'adminNotes', 'updated'];
var CAR_FILES = ['rcFile', 'insFile', 'permitFile', 'pucFile', 'fitFile', 'photos'];
var PARTNER_FILES = ['dlFile', 'aadhaarFile', 'photoFile'];
var CITY_BOX = { minLat: 30.55, maxLat: 30.92, minLng: 76.55, maxLng: 77.05 }; // Chandigarh tricity + Zirakpur/Kharar/Pinjore
var ADMIN_EDITABLE = ['status', 'vehicleNo', 'driverName', 'driverPhone', 'finalFare', 'adminNotes', 'partnerId', 'partnerPayout', 'payoutStatus'];

/* ---------- Run this once from the editor (it asks for permissions) ---------- */
function setup() {
  var ss = db_();
  seed_();
  var owner = ownerEmail_();
  MailApp.sendEmail({
    to: owner, name: 'BroDrive', subject: 'BroDrive booking system is connected',
    htmlBody: wrap_('You are all set', '<p>New website bookings will be saved to your Google Sheet and emailed here.</p>' +
      '<p><a href="' + ss.getUrl() + '">Open the bookings sheet</a></p>' +
      (prop_('ADMIN_KEY') ? '' : '<p style="color:#C2410C"><b>Next step:</b> add a Script property named ADMIN_KEY (your admin password).</p>'))
  });
  Logger.log('Sheet: ' + ss.getUrl());
  Logger.log('Owner email: ' + owner);
  Logger.log(prop_('ADMIN_KEY') ? 'ADMIN_KEY is set.' : 'WARNING: ADMIN_KEY is not set yet (Project Settings → Script properties).');
  Logger.log(connectControl_());
}

/* ---------- HTTP entry points ---------- */
function doGet(e) {
  var a = (e && e.parameter && e.parameter.action) || '';
  try {
    if (a === 'catalog') return json_(catalog_());
    if (a === 'track') return json_(track_(e.parameter));
    return json_({ ok: true, service: 'BroDrive API' });
  } catch (x) { return json_({ ok: false, error: msg_(x) }); }
}

function doPost(e) {
  try {
    var b = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var a = b.action;
    if (a === 'book') return json_(book_(b));
    if (a === 'ping') return json_(ping_(b));
    if (PARTNER[a]) return json_(PARTNER[a](b));
    if (a === 'track') return json_(track_(b));
    if (a === 'controlAccess') return json_(controlAccess_(b));
    if (a === 'ownerCode') return json_(ownerCode_());
    if (a === 'ownerVerify') return json_(ownerVerify_(b));
    if (a === 'appCode') return json_(appCode_(b));
    if (a === 'appVerify') return json_(appVerify_(b));
    if (a === 'catalog') return json_(catalog_());
    var fn = ADMIN[a];
    if (!fn) throw new Error('Unknown action');
    auth_(b.key);
    return json_(fn(b));
  } catch (x) {
    return json_({ ok: false, error: msg_(x) });
  }
}

/* ---------- Admin actions (password protected) ---------- */
var ADMIN = {
  login: function () {
    return { ok: true, owner: ownerEmail_(), sheetUrl: db_().getUrl() };
  },
  bookings: function () {
    var list = rows_(sheet_('Bookings', B_COLS)).filter(function (r) { return r.service !== 'City ride'; }).map(clean_); // city rides: BroDrive Control only
    list.reverse();
    return { ok: true, bookings: list.slice(0, 1500), statuses: STATUSES };
  },
  updateBooking: function (b) {
    var lock = LockService.getScriptLock(); lock.waitLock(15000);
    try {
      var sh = sheet_('Bookings', B_COLS), rec = null;
      rows_(sh).forEach(function (r) { if (String(r.id) === String(b.id)) rec = r; });
      if (!rec) throw new Error('Booking not found');
      var f = b.fields || {}, changes = [], newPartner = '';
      ADMIN_EDITABLE.forEach(function (k) {
        if (!(k in f)) return;
        var v = str_(f[k], k === 'adminNotes' ? 1000 : 120);
        if (k === 'status' && STATUSES.indexOf(v) < 0) throw new Error('Invalid status');
        if ((k === 'finalFare' || k === 'partnerPayout') && v !== '' && isNaN(Number(v))) throw new Error(k === 'finalFare' ? 'Final fare must be a number' : 'Partner payout must be a number');
        if (k === 'payoutStatus' && v && ['Pending', 'Paid'].indexOf(v) < 0) throw new Error('Invalid payout status');
        if (k === 'partnerId' && v !== String(rec.partnerId || '')) newPartner = v;
        if (String(rec[k]) !== v) { changes.push(k + ': ' + (v || '—')); rec[k] = v; }
      });
      var now = stamp_(new Date());
      rec.updated = now;
      if (changes.length) rec.history = String(rec.history || '') + '\n' + now + ' – ' + changes.join(', ');
      write_(sh, rec, B_COLS);
      CacheService.getScriptCache().remove('bk:' + rec.id);
      var emailed = false;
      if (b.notify && rec.email) { mailCustomerUpdate_(rec); emailed = true; }
      if (newPartner) { try { mailPartnerJob_(newPartner, rec); } catch (e) { console.error(e); } }
      if (changes.length) { try { toControl_(rec); } catch (e) { console.error('control sync failed', e); } }
      return { ok: true, booking: clean_(rec), emailed: emailed };
    } finally { lock.releaseLock(); }
  },
  partners: function () {
    var cars = rows_(sheet_('Fleet', F_COLS)).map(fleet_);
    var list = rows_(sheet_('Partners', P_COLS)).map(function (r) {
      var o = pubPartner_(r); o.cars = cars.filter(function (c) { return c.partnerId === o.id; }); return o;
    }).reverse();
    return { ok: true, partners: list };
  },
  savePartner: function (b) {
    var sh = sheet_('Partners', P_COLS), rec = null;
    rows_(sh).forEach(function (r) { if (String(r.id) === String(b.id)) rec = r; });
    if (!rec) throw new Error('Partner not found');
    var out = { ok: true };
    if (b.status) {
      if (['Pending', 'Approved', 'Suspended', 'Rejected'].indexOf(b.status) < 0) throw new Error('Invalid status');
      rec.status = b.status;
      if (b.status !== 'Approved') rec.session = rec.status === 'Suspended' ? '' : rec.session;
    }
    if ('adminNotes' in b) rec.adminNotes = str_(b.adminNotes, 1000);
    if (b.resetPassword) { var temp = 'BD' + Math.floor(100000 + Math.random() * 900000); rec.salt = tok_(); rec.pwHash = hash_(temp, rec.salt); rec.session = ''; out.tempPassword = temp; }
    rec.updated = stamp_(new Date());
    write_(sh, rec, P_COLS);
    if (b.status) {
      var fs = sheet_('Fleet', F_COLS);
      rows_(fs).forEach(function (c) {
        if (String(c.partnerId) !== rec.id) return;
        if (b.status === 'Suspended' || b.status === 'Rejected') { c.active = 'FALSE'; write_(fs, c, F_COLS); }
      });
    }
    out.partner = pubPartner_(rec);
    return out;
  },
  live: function () {
    var out = [];
    rows_(sheet_('Bookings', B_COLS)).forEach(function (r) {
      if (['Confirmed', 'Ongoing'].indexOf(String(r.status)) < 0) return;
      var t = trackState_(String(r.id));
      out.push({ id: r.id, name: r.name, mobile: r.mobile, service: r.service, trip: r.trip, pickup: r.pickup, destination: r.destination,
        start: r.start, when: r.when, vehicleNo: r.vehicleNo, driverName: r.driverName, driverPhone: r.driverPhone, status: r.status,
        tripStatus: r.tripStatus, trackToken: r.trackToken, last: t.last, km: t.km, tripKm: t.tripKm });
    });
    return { ok: true, live: out, now: Date.now() };
  },
  links: function (b) {
    var lock = LockService.getScriptLock(); lock.waitLock(15000);
    try {
      var sh = sheet_('Bookings', B_COLS), rec = null;
      rows_(sh).forEach(function (r) { if (String(r.id) === String(b.id)) rec = r; });
      if (!rec) throw new Error('Booking not found');
      if (!rec.trackToken || !rec.driverToken) {
        rec.trackToken = rec.trackToken || tok_(); rec.driverToken = rec.driverToken || tok_();
        write_(sh, rec, B_COLS);
        CacheService.getScriptCache().remove('bk:' + rec.id);
      }
      return { ok: true, trackToken: rec.trackToken, driverToken: rec.driverToken, trackUrl: trackUrl_(rec), driverUrl: driverUrl_(rec) };
    } finally { lock.releaseLock(); }
  },
  vehicles: function () {
    seed_();
    return { ok: true, vehicles: rows_(sheet_('Vehicles', V_COLS)).map(veh_) };
  },
  saveVehicle: function (b) {
    var v = b.vehicle || {};
    var type = v.type === 'self' ? 'self' : v.type === 'cab' ? 'cab' : '';
    if (!type) throw new Error('Vehicle type must be cab or self');
    var name = str_(v.name, 60);
    if (!name) throw new Error('Vehicle name is required');
    var id = str_(v.id, 40).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') ||
      name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    var lock = LockService.getScriptLock(); lock.waitLock(15000);
    try {
      var sh = sheet_('Vehicles', V_COLS), existing = null, maxSort = 0;
      rows_(sh).forEach(function (r) {
        if (String(r.type) === type && String(r.id) === id) existing = r;
        maxSort = Math.max(maxSort, Number(r.sort) || 0);
      });
      if (b.isNew && existing) throw new Error('A ' + type + ' vehicle with id "' + id + '" already exists');
      var rec = existing || { _row: 0 };
      rec.type = type; rec.id = id; rec.name = name;
      ['models', 'seats', 'bags', 'trans', 'fuel', 'icon', 'image'].forEach(function (k) { rec[k] = str_(v[k], k === 'image' ? 500 : 80); });
      rec.active = v.active === false || v.active === 'false' ? 'FALSE' : 'TRUE';
      rec.sort = v.sort !== undefined && v.sort !== '' ? Number(v.sort) || 0 : (existing ? existing.sort : maxSort + 1);
      var nums = type === 'cab' ? ['km', 'da', 'hr', 'transfer', 'local4h', 'local8h', 'cityBase', 'cityKm', 'cityMin'] : ['day', 'half', 'xkm', 'dep', 'age'];
      if (type === 'cab') ['cityBase', 'cityKm', 'cityMin'].forEach(function (k) { if (v[k] === '' || v[k] === undefined) v[k] = 0; });
      nums.forEach(function (k) {
        var n = Number(v[k]);
        if (v[k] === '' || v[k] === undefined || isNaN(n) || n < 0) throw new Error('Please enter a valid number for ' + k);
        rec[k] = n;
      });
      write_(sh, rec, V_COLS);
      CacheService.getScriptCache().remove(CATALOG_KEY);
      return { ok: true, vehicle: veh_(rec) };
    } finally { lock.releaseLock(); }
  },
  deleteVehicle: function (b) {
    var lock = LockService.getScriptLock(); lock.waitLock(15000);
    try {
      var sh = sheet_('Vehicles', V_COLS), row = 0;
      rows_(sh).forEach(function (r) { if (String(r.type) === b.type && String(r.id) === b.id) row = r._row; });
      if (!row) throw new Error('Vehicle not found');
      sh.deleteRow(row);
      CacheService.getScriptCache().remove(CATALOG_KEY);
      return { ok: true };
    } finally { lock.releaseLock(); }
  },
  fleet: function () {
    return { ok: true, fleet: rows_(sheet_('Fleet', F_COLS)).map(fleet_) };
  },
  saveFleet: function (b) {
    var f = b.car || {};
    var reg = str_(f.regNo, 20).toUpperCase().replace(/\s+/g, ' ');
    if (!reg) throw new Error('Registration number is required');
    var original = str_(b.original || reg, 20).toUpperCase().replace(/\s+/g, ' ');
    var lock = LockService.getScriptLock(); lock.waitLock(15000);
    try {
      var sh = sheet_('Fleet', F_COLS), list = rows_(sh), rec = null;
      list.forEach(function (r) { if (String(r.regNo).toUpperCase() === original) rec = r; });
      if (b.isNew && rec) throw new Error(reg + ' is already in your fleet');
      if (reg !== original && list.some(function (r) { return String(r.regNo).toUpperCase() === reg; })) throw new Error(reg + ' is already in your fleet');
      rec = rec || { _row: 0 };
      rec.regNo = reg;
      rec.vehicleType = f.vehicleType === 'self' ? 'self' : 'cab';
      ['vehicleId', 'model', 'driverName', 'driverPhone', 'notes'].forEach(function (k) { rec[k] = str_(f[k], k === 'notes' ? 300 : 80); });
      carFields_(rec, f);
      rec.active = f.active === false ? 'FALSE' : 'TRUE';
      if (f.carStatus) rec.carStatus = ['Approved', 'Pending', 'Rejected'].indexOf(f.carStatus) >= 0 ? f.carStatus : rec.carStatus;
      if (!rec.carStatus) rec.carStatus = 'Approved'; // your own cars need no verification
      rec.updated = stamp_(new Date());
      write_(sh, rec, F_COLS);
      return { ok: true, car: fleet_(rec) };
    } finally { lock.releaseLock(); }
  },
  deleteFleet: function (b) {
    var lock = LockService.getScriptLock(); lock.waitLock(15000);
    try {
      var sh = sheet_('Fleet', F_COLS), row = 0;
      rows_(sh).forEach(function (r) { if (String(r.regNo).toUpperCase() === String(b.regNo).toUpperCase()) row = r._row; });
      if (!row) throw new Error('Car not found');
      sh.deleteRow(row);
      return { ok: true };
    } finally { lock.releaseLock(); }
  },
  saveRules: function (b) {
    var input = b.rules || {}, sh = sheet_('Settings', ['key', 'value']);
    var current = {};
    rows_(sh).forEach(function (r) { current[r.key] = r; });
    Object.keys(DEFAULTS.rules).forEach(function (k) {
      if (!(k in input)) return;
      var n = Number(input[k]);
      if (isNaN(n) || n < 0) throw new Error('Invalid value for ' + k);
      if (current[k]) sh.getRange(current[k]._row, 2).setValue(n);
      else sh.appendRow([k, n]);
    });
    CacheService.getScriptCache().remove(CATALOG_KEY);
    return { ok: true, rules: rules_() };
  }
};

/* ---------- Public: catalog ---------- */
function catalog_() {
  var cache = CacheService.getScriptCache(), hit = cache.get(CATALOG_KEY);
  if (hit) return JSON.parse(hit);
  seed_();
  var vs = rows_(sheet_('Vehicles', V_COLS)).map(veh_).filter(function (v) { return v.active; });
  vs.sort(function (a, b) { return a.sort - b.sort; });
  var out = {
    ok: true,
    cab: vs.filter(function (v) { return v.type === 'cab'; }),
    self: vs.filter(function (v) { return v.type === 'self'; }),
    rules: rules_(),
    updated: stamp_(new Date())
  };
  try { cache.put(CATALOG_KEY, JSON.stringify(out), 300); } catch (e) {}
  return out;
}

/* ---------- Public: create booking ---------- */
function notice_(start, now) { // online bookings need a day's notice (30 min grace); sooner ones go through WhatsApp
  var h = Number(DEFAULTS.leadHours) || 24;
  if (start < new Date(now.getTime() + h * 36e5 - 18e5)) throw new Error('Online booking needs at least ' + h + ' hours\u2019 notice. For a sooner pickup, please book on WhatsApp.');
}
function book_(b) {
  if (b.website) return { ok: true, id: 'BD-OK' }; // honeypot: silently ignore bots
  var name = str_(b.name, 80);
  var mobile = String(b.mobile || '').replace(/\D/g, '').replace(/^(?:91|0)(?=\d{10}$)/, '');
  var email = str_(b.email, 120);
  if (!name) throw new Error('Please enter your name.');
  if (!/^[6-9]\d{9}$/.test(mobile)) throw new Error('Please enter a valid 10-digit mobile number.');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Please enter a valid email address.');

  var cache = CacheService.getScriptCache(), rk = 'rl' + mobile, n = Number(cache.get(rk) || 0);
  if (n >= 6) throw new Error('Too many bookings from this number. Please call us instead.');
  cache.put(rk, String(n + 1), 3600);

  var cat = catalog_(), R = cat.rules, now = new Date(), res, car;
  var rec = {
    id: newId_(now), created: stamp_(now), status: 'New', name: name, mobile: mobile, email: email,
    address: str_(b.address, 250), notes: str_(b.notes, 400), source: str_(b.source, 60), history: stamp_(now) + ' – Booked on website',
    trackToken: tok_(), driverToken: tok_(), tripStatus: ''
  };
  if (b.safeher && b.service !== 'self') { // SafeHer: live trip for family, SOS, night check-in call
    rec.safeHer = 'Yes';
    rec.family = String(b.family || '').split(',').map(function (x) { return String(x).replace(/\D/g, '').replace(/^(?:91|0)(?=\d{10}$)/, ''); })
      .filter(function (x) { return /^[6-9]\d{9}$/.test(x); }).slice(0, 2).join(', ');
    if (!rec.family) throw new Error('For SafeHer, add a family member\u2019s 10-digit mobile number.');
  }

  if (b.service === 'city') {
    car = pick_(cat.cab, b.carId);
    if (!(car.cityKm > 0)) throw new Error('This car is not available for city rides. Please choose another.');
    var pg = geo_(b.pickupGeo), dg = geo_(b.dropGeo);
    if (!pg || !dg) throw new Error('Please set both pickup and drop locations.');
    if (!inCity_(pg) || !inCity_(dg)) throw new Error('City rides are available within Chandigarh, Mohali, Panchkula and Zirakpur. For other places please book Outstation.');
    var hv = hav_(pg, dg), ckm = Number(b.km) || 0;
    if (!(ckm >= hv * 0.9 && ckm <= hv * 3 + 3)) ckm = hv * 1.35;
    ckm = Math.max(1, Math.round(ckm * 10) / 10);
    if (ckm > R.cityMaxKm) throw new Error('This trip is longer than a city ride. Please book Outstation.');
    var st = b.when === 'later' ? parse_(b.date + 'T' + (b.time || '09:00')) : new Date(now.getTime() + 20 * 6e4);
    if (!st) throw new Error('Please choose the ride date and time.');
    if (st < new Date(now.getTime() - 2 * 36e5)) throw new Error('Pickup time is in the past.');
    res = BroFare.city(car, ckm, Number(Utilities.formatDate(st, TZ, 'HH')), R);
    rec.service = 'City ride';
    rec.trip = b.when === 'later' ? 'City ride (scheduled)' : 'City ride (ride now)';
    rec.pickup = str_(b.pickup, 150) || 'Pinned on map';
    rec.destination = str_(b.drop, 150) || 'Pinned on map';
    rec.km = ckm; rec.days = 1;
    rec.start = fmt_(st); rec.when = stamp_(st); rec.until = stamp_(new Date(st.getTime() + 2 * 36e5));
    rec.pickupGeo = pg.join(','); rec.dropGeo = dg.join(',');
  } else if (b.service === 'self') {
    car = pick_(cat.self, b.carId);
    var s = parse_(b.start), en = parse_(b.end);
    if (!s || !en) throw new Error('Please choose pickup and return date & time.');
    if (s < new Date(now.getTime() - 2 * 36e5)) throw new Error('Pickup time is in the past.');
    notice_(s, now);
    res = BroFare.self(car, s, en, { delivery: !!b.delivery, unlimited: !!b.unlimited }, R);
    if (res.error) throw new Error(res.error);
    var two = car.icon === 'bike' || car.icon === 'scooter';
    rec.service = two ? 'Bike rental' : 'Self drive';
    rec.trip = rec.service + (b.delivery ? ' + doorstep delivery' : '') + (b.unlimited ? ' + unlimited km' : '');
    rec.pickup = 'Chandigarh';
    rec.start = fmt_(s); rec.when = stamp_(s); rec.end = fmt_(en); rec.until = stamp_(en); rec.days = res.days;
    rec.km = res.freeKm + (res.freeKm === 'Unlimited' ? '' : ' km free');
  } else {
    car = pick_(cat.cab, b.carId);
    var trip = ['oneway', 'round', 'local'].indexOf(b.trip) >= 0 ? b.trip : 'oneway';
    var km = Math.round(Number(b.km) || 0);
    if (trip !== 'local' && !(km > 0 && km <= 5000)) throw new Error('Please choose a destination or enter the distance.');
    var d1 = parse_(b.date + 'T' + (b.time || '09:00'));
    if (!d1) throw new Error('Please choose a pickup date.');
    if (d1 < new Date(now.getTime() - 2 * 36e5)) throw new Error('Pickup time is in the past.');
    notice_(d1, now);
    var days = 1;
    if (trip === 'round') {
      var d2 = parse_((b.rdate || b.date) + 'T00:00'), d0 = parse_(b.date + 'T00:00');
      if (d2 < d0) throw new Error('Return date can’t be before the pickup date.');
      days = Math.round((d2 - d0) / 864e5) + 1;
      rec.end = Utilities.formatDate(d2, TZ, 'EEE, d MMM yyyy');
      rec.until = stamp_(new Date(d2.getTime() + 24 * 36e5 - 6e4));
    } else {
      var hrs = trip === 'local' ? (b.pkg === '4h' ? 4 : 8) : Math.ceil(km / 40 * 2) + 1; // one way: driver's return included
      rec.until = stamp_(new Date(d1.getTime() + hrs * 36e5));
    }
    res = BroFare.cab(car, trip, km, days, b.pkg === '4h' ? '4h' : '8h', R);
    rec.service = 'Cab with driver';
    rec.trip = trip === 'oneway' ? 'One way' : trip === 'round' ? 'Round trip (' + days + ' day' + (days > 1 ? 's' : '') + ')' : 'Local ' + (b.pkg === '4h' ? '4 hrs / 40 km' : '8 hrs / 80 km');
    rec.pickup = str_(b.pickup, 150) || 'Chandigarh';
    rec.destination = trip === 'local' ? '' : str_(b.destination, 150);
    var cpg = geo_(b.pickupGeo), cdg = trip === 'local' ? null : geo_(b.dropGeo);
    if (cpg) rec.pickupGeo = cpg.join(',');
    if (cdg) rec.dropGeo = cdg.join(',');
    rec.km = trip === 'local' ? '' : km;
    rec.start = fmt_(d1); rec.when = stamp_(d1); rec.days = days;
  }
  rec.carId = car.id;
  rec.carName = car.name + (car.models ? ' (' + car.models + ')' : '');
  rec.estimate = res.total;
  rec.fareDetail = res.lines.map(function (l) { return l[0] + ': ' + BroFare.inr(l[1]); }).join('\n') + '\n' + res.note;
  rec.updated = rec.created;

  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try { write_(sheet_('Bookings', B_COLS), rec, B_COLS); } finally { lock.releaseLock(); }

  try { mailOwnerNew_(rec); } catch (e) { console.error('owner mail failed', e); }
  var emailed = false;
  if (email) { try { mailCustomerNew_(rec); emailed = true; } catch (e) { console.error('customer mail failed', e); } }
  try { toControl_(rec); } catch (e) { console.error('control sync failed', e); }
  return { ok: true, id: rec.id, total: rec.estimate, emailed: emailed, trackUrl: rec.safeHer ? trackUrl_(rec) : undefined };
}

/* ---------- Emails ---------- */
function rowsHtml_(rec) {
  var rows = [
    ['Booking ID', '<b>' + esc_(rec.id) + '</b>'], ['Status', esc_(rec.status)], ['Service', esc_(rec.service)], ['Trip', esc_(rec.trip)],
    ['Pickup', esc_(rec.pickup) + (rec.address ? '<br><span style="color:#4B625F">' + esc_(rec.address) + '</span>' : '')],
    ['Drop', esc_(rec.destination) + (rec.km && rec.destination ? ' (~' + esc_(rec.km) + ' km)' : '')],
    ['Route map', rec.pickupGeo && rec.dropGeo ? '<a href="https://www.google.com/maps/dir/?api=1&origin=' + esc_(rec.pickupGeo) + '&destination=' + esc_(rec.dropGeo) + '">Open in Google Maps</a>' : ''],
    [rec.service === 'Self drive' || rec.service === 'Bike rental' ? 'Pickup time' : 'Date & time', esc_(rec.start)],
    [rec.service === 'Self drive' || rec.service === 'Bike rental' ? 'Return time' : 'Return date', esc_(rec.end)],
    ['Car', esc_(rec.carName)],
    ['Estimated fare', '<b>' + BroFare.inr(Number(rec.estimate) || 0) + '</b><br><span style="color:#4B625F;font-size:13px">' + esc_(rec.fareDetail).replace(/\n/g, '<br>') + '</span>'],
    ['Final fare', rec.finalFare ? '<b>' + BroFare.inr(Number(rec.finalFare)) + '</b>' : ''],
    ['Vehicle no.', esc_(rec.vehicleNo)], ['Driver', esc_(rec.driverName) + (rec.driverPhone ? ' · ' + esc_(rec.driverPhone) : '')],
    ['Customer', esc_(rec.name) + ' · ' + esc_(rec.mobile) + (rec.email ? ' · ' + esc_(rec.email) : '')],
    ['Notes', esc_(rec.notes)],
    ['SafeHer', rec.safeHer === 'Yes' ? 'Yes \u2013 live trip for family (' + esc_(rec.family) + '), SOS, night check-in call' : ''],
    ['Live tracking', rec.trackToken && ['Cancelled', 'Completed'].indexOf(rec.status) < 0 ? '<a href="' + trackUrl_(rec) + '">Track this ride live</a>' : ''],
    ['Km covered', rec.kmCovered ? esc_(rec.kmCovered) + ' km' : '']
  ];
  return '<table cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;font-size:14px">' + rows.filter(function (r) { return r[1]; }).map(function (r) {
    return '<tr><td style="padding:8px 12px 8px 0;color:#4B625F;vertical-align:top;white-space:nowrap;border-bottom:1px solid #EEE">' + r[0] + '</td><td style="padding:8px 0;border-bottom:1px solid #EEE">' + r[1] + '</td></tr>';
  }).join('') + '</table>';
}

function wrap_(title, inner) {
  return '<div style="background:#F5F8F7;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;color:#0E1F1D">' +
    '<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:14px;overflow:hidden">' +
    '<div style="background:#062A28;padding:18px 24px"><span style="font:800 24px Arial,sans-serif;color:#fff">Bro<span style="color:#5EEAD4">Drive</span></span></div>' +
    '<div style="height:4px;background:#5EEAD4"></div>' +
    '<div style="padding:24px"><h2 style="margin:0 0 12px;font-size:20px">' + title + '</h2>' + inner + '</div>' +
    '<div style="padding:16px 24px;background:#F1F6F5;color:#4B625F;font-size:12px">BroDrive · Cab service &amp; self-drive cars, Chandigarh · 24×7 · Call/WhatsApp ' + esc_(DEFAULTS.phone) +
    (DEFAULTS.instagram || DEFAULTS.facebook ? '<br>' + [[DEFAULTS.instagram, 'Instagram'], [DEFAULTS.facebook, 'Facebook']].filter(function (x) { return x[0]; }).map(function (x) { return '<a href="' + x[0] + '" style="color:#4B625F">' + x[1] + '</a>'; }).join(' · ') : '') + '</div>' +
    '</div></div>';
}

function mailOwnerNew_(rec) {
  MailApp.sendEmail({
    to: ownerEmail_(), cc: bookingsCc_(), name: 'BroDrive Website', replyTo: rec.email || undefined,
    subject: 'New booking ' + rec.id + ' – ' + rec.name + ' – ' + rec.service + ' – ' + rec.start,
    htmlBody: wrap_('New booking received', '<p>Call the customer to confirm, then update the status in the admin panel.</p>' +
      (rec.source ? '<p>Came from: <b>' + esc_(rec.source) + '</b></p>' : '') + rowsHtml_(rec) +
      (rec.driverToken && rec.source !== APP_SOURCE ? '<p style="font-size:13px;color:#4B625F">Driver tracking link (send to the driver): <a href="' + driverUrl_(rec) + '">' + driverUrl_(rec) + '</a></p>' : '') +
      '<p style="margin-top:18px"><a href="tel:+91' + rec.mobile + '" style="background:#5EEAD4;color:#062A28;padding:10px 16px;border-radius:999px;text-decoration:none;font-weight:bold">Call ' + esc_(rec.name) + '</a> &nbsp; ' +
      '<a href="https://wa.me/91' + rec.mobile + '" style="background:#1FAF54;color:#fff;padding:10px 16px;border-radius:999px;text-decoration:none;font-weight:bold">WhatsApp</a></p>')
  });
}

function mailCustomerNew_(rec) {
  MailApp.sendEmail({
    to: rec.email, name: 'BroDrive', replyTo: ownerEmail_(),
    subject: 'Booking received – ' + rec.id + ' | BroDrive',
    htmlBody: wrap_('Thanks ' + esc_(rec.name.split(' ')[0]) + ', your booking is received!',
      '<p>We’ll call you on <b>' + esc_(rec.mobile) + '</b> shortly to confirm the car and driver details. Keep your booking ID handy.</p>' +
      rowsHtml_(rec) + '<p style="color:#4B625F;font-size:13px;margin-top:16px">The fare shown is an estimate. Toll, parking, state tax and GST (cabs) are extra. Self-drive bookings need an original driving licence, Aadhaar and a refundable security deposit at pickup.</p>')
  });
}

function mailCustomerUpdate_(rec) {
  var heads = {
    Confirmed: 'Your booking is confirmed ✅', Ongoing: 'Your trip is on', Completed: 'Thanks for riding with BroDrive',
    Cancelled: 'Your booking has been cancelled', New: 'Booking update'
  };
  var intro = {
    Confirmed: '<p>Great news – your ride is confirmed. Details are below; we’ll share anything else on call/WhatsApp before pickup.</p>',
    Completed: '<p>Hope you enjoyed the ride! We’d love a quick Google review – it really helps a small business.</p>',
    Cancelled: '<p>Your booking has been cancelled. If this is unexpected, please call or WhatsApp us.</p>'
  };
  MailApp.sendEmail({
    to: rec.email, name: 'BroDrive', replyTo: ownerEmail_(),
    subject: (rec.status === 'Confirmed' ? 'Booking confirmed' : 'Booking ' + String(rec.status).toLowerCase()) + ' – ' + rec.id + ' | BroDrive',
    htmlBody: wrap_(heads[rec.status] || 'Booking update', (intro[rec.status] || '<p>Here are the latest details of your booking.</p>') + rowsHtml_(rec))
  });
}



/* ===================== Partners (car owners / drivers) ===================== */
var PARTNER = {
  pRegister: function (b) {
    var name = str_(b.name, 80), mobile = mob_(b.mobile), email = str_(b.email, 120), pw = String(b.password || '');
    if (!name) throw new Error('Please enter your full name.');
    if (!/^[6-9]\d{9}$/.test(mobile)) throw new Error('Please enter a valid 10-digit mobile number.');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Please enter a valid email address.');
    if (pw.length < 6) throw new Error('Password must be at least 6 characters.');
    if (b.website) return { ok: true };
    var rec, lock = LockService.getScriptLock(); lock.waitLock(15000);
    try {
      var sh = sheet_('Partners', P_COLS);
      if (rows_(sh).some(function (r) { return mob_(r.mobile) === mobile; })) throw new Error('This mobile number is already registered. Please log in instead.');
      var salt = tok_(), now = new Date();
      rec = { _row: 0, id: 'P' + Utilities.formatDate(now, TZ, 'yyMM') + '-' + newId_(now).slice(-4), created: stamp_(now), status: 'Pending',
        name: name, mobile: mobile, email: email, city: str_(b.city, 60), kind: str_(b.kind, 40), upi: str_(b.upi, 80),
        salt: salt, pwHash: hash_(pw, salt), session: tok_() + tok_(), sessionExp: stamp_(new Date(now.getTime() + 30 * 864e5)), updated: stamp_(now) };
      write_(sh, rec, P_COLS);
    } finally { lock.releaseLock(); }
    try {
      MailApp.sendEmail({ to: ownerEmail_(), name: 'BroDrive Partners', subject: 'New partner registration – ' + rec.name + ' (' + rec.mobile + ')',
        htmlBody: wrap_('New partner registered', '<p><b>' + esc_(rec.name) + '</b> · ' + esc_(rec.mobile) + ' · ' + esc_(rec.city) + '</p><p>Review their cars and papers in the admin panel → Partners, then approve.</p>') });
    } catch (e) { }
    return { ok: true, token: rec.session, partner: pubPartner_(rec) };
  },
  pLogin: function (b) {
    var mobile = mob_(b.mobile), cache = CacheService.getScriptCache(), ck = 'pl' + mobile, tries = Number(cache.get(ck) || 0);
    if (tries >= 8) throw new Error('Too many attempts. Please wait 15 minutes or call BroDrive.');
    var sh = sheet_('Partners', P_COLS), rec = null;
    rows_(sh).forEach(function (r) { if (mob_(r.mobile) === mobile) rec = r; });
    if (!rec || hash_(String(b.password || ''), rec.salt) !== rec.pwHash) {
      cache.put(ck, String(tries + 1), 900); Utilities.sleep(800);
      throw new Error('Wrong mobile number or password.');
    }
    rec.session = tok_() + tok_(); rec.sessionExp = stamp_(new Date(Date.now() + 30 * 864e5));
    write_(sh, rec, P_COLS);
    return { ok: true, token: rec.session, partner: pubPartner_(rec) };
  },
  pLogout: function (b) {
    var a = pAuth_(b.token); a.rec.session = ''; write_(a.sh, a.rec, P_COLS); return { ok: true };
  },
  pMe: function (b) {
    var a = pAuth_(b.token), me = a.rec, R = rules_();
    var cars = rows_(sheet_('Fleet', F_COLS)).filter(function (r) { return String(r.partnerId) === me.id; }).map(fleet_);
    var rides = rows_(sheet_('Bookings', B_COLS)).filter(function (r) { return String(r.partnerId) === me.id; }).map(function (r) {
      var active = ['Confirmed', 'Ongoing'].indexOf(String(r.status)) >= 0;
      return { id: r.id, service: r.service, trip: r.trip, pickup: r.pickup, address: active ? r.address : '', destination: r.destination,
        pickupGeo: r.pickupGeo, dropGeo: r.dropGeo, start: r.start, when: r.when, end: r.end, carName: r.carName, vehicleNo: r.vehicleNo,
        status: r.status, tripStatus: r.tripStatus, kmCovered: r.kmCovered, km: r.km, payout: Number(r.partnerPayout) || 0, payoutStatus: r.payoutStatus || 'Pending',
        customerName: r.name, customerMobile: active ? r.mobile : '', driverName: r.driverName, driverPhone: r.driverPhone,
        driverUrl: active && r.driverToken ? driverUrl_(r) : '' };
    }).reverse();
    var done = rides.filter(function (r) { return r.status === 'Completed'; }), ym = Utilities.formatDate(new Date(), TZ, 'yyyy-MM');
    var sum = function (l) { return l.reduce(function (t, r) { return t + r.payout; }, 0); };
    return { ok: true, partner: pubPartner_(me), cars: cars, rides: rides, commissionPct: R.commissionPct, phone: DEFAULTS.phone,
      totals: { completed: done.length, earned: sum(done), paid: sum(done.filter(function (r) { return r.payoutStatus === 'Paid'; })),
        pending: sum(done.filter(function (r) { return r.payoutStatus !== 'Paid'; })),
        month: sum(done.filter(function (r) { return String(r.when).slice(0, 7) === ym; })),
        upcoming: rides.filter(function (r) { return ['Confirmed', 'Ongoing'].indexOf(r.status) >= 0; }).length } };
  },
  pSaveProfile: function (b) {
    var a = pAuth_(b.token), f = b.fields || {}, me = a.rec;
    ['name', 'email', 'city', 'kind', 'upi', 'dlNo'].forEach(function (k) { if (k in f) me[k] = str_(f[k], 120); });
    if ('dlExp' in f) me.dlExp = date_(f.dlExp);
    if (!me.name) throw new Error('Name is required.');
    if (f.password) { if (String(f.password).length < 6) throw new Error('Password must be at least 6 characters.'); me.salt = tok_(); me.pwHash = hash_(String(f.password), me.salt); }
    me.updated = stamp_(new Date());
    write_(a.sh, me, P_COLS);
    return { ok: true, partner: pubPartner_(me) };
  },
  pSaveCar: function (b) {
    var a = pAuth_(b.token), f = b.car || {}, me = a.rec;
    var reg = str_(f.regNo, 20).toUpperCase().replace(/\s+/g, ' '), original = str_(b.original || '', 20).toUpperCase();
    if (!reg) throw new Error('Registration number is required.');
    if (!str_(f.model, 80)) throw new Error('Car make & model is required.');
    var lock = LockService.getScriptLock(); lock.waitLock(15000);
    try {
      var sh = sheet_('Fleet', F_COLS), list = rows_(sh), rec = null;
      list.forEach(function (r) { if (String(r.regNo).toUpperCase() === (original || reg)) rec = r; });
      if (rec && String(rec.partnerId) !== me.id) throw new Error(reg + ' is already registered with BroDrive. Call us if this is your car.');
      if (!original && rec) throw new Error(reg + ' is already in your list.');
      if (original && reg !== original && list.some(function (r) { return String(r.regNo).toUpperCase() === reg; })) throw new Error(reg + ' is already registered.');
      rec = rec || { _row: 0, carStatus: 'Pending', active: 'TRUE' };
      rec.regNo = reg; rec.partnerId = me.id; rec.model = str_(f.model, 80);
      rec.vehicleType = f.vehicleType === 'self' ? 'self' : 'cab'; rec.vehicleId = str_(f.vehicleId, 40);
      rec.driverName = str_(f.driverName, 80) || me.name; rec.driverPhone = mob_(f.driverPhone) || me.mobile; rec.notes = str_(f.notes, 300);
      carFields_(rec, f);
      if ('active' in f) rec.active = f.active === false ? 'FALSE' : 'TRUE';
      rec.updated = stamp_(new Date());
      write_(sh, rec, F_COLS);
      return { ok: true, car: fleet_(rec) };
    } finally { lock.releaseLock(); }
  },
  pDeleteCar: function (b) {
    var a = pAuth_(b.token), reg = String(b.regNo || '').toUpperCase();
    var busy = rows_(sheet_('Bookings', B_COLS)).some(function (r) { return String(r.vehicleNo).toUpperCase() === reg && ['New', 'Confirmed', 'Ongoing'].indexOf(String(r.status)) >= 0; });
    if (busy) throw new Error('This car has upcoming rides. Ask BroDrive to reassign them first.');
    var sh = sheet_('Fleet', F_COLS), row = 0;
    rows_(sh).forEach(function (r) { if (String(r.regNo).toUpperCase() === reg && String(r.partnerId) === a.rec.id) row = r._row; });
    if (!row) throw new Error('Car not found.');
    sh.deleteRow(row);
    return { ok: true };
  },
  /* Upload a document/photo (base64). Stored privately in the owner's Google Drive. */
  pUpload: function (b) {
    var a = pAuth_(b.token), me = a.rec, field = String(b.field || ''), mime = String(b.mime || '');
    if (['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].indexOf(mime) < 0) throw new Error('Please upload a photo (JPG/PNG) or a PDF.');
    var bytes = Utilities.base64Decode(String(b.data || ''));
    if (!bytes.length) throw new Error('Empty file.');
    if (bytes.length > 6 * 1024 * 1024) throw new Error('File is too large (max 6 MB). Please upload a smaller photo or PDF.');
    var folder = partnerFolder_(me, a.sh);
    var target, sh, isCar = b.target === 'car';
    if (isCar) {
      if (CAR_FILES.indexOf(field) < 0) throw new Error('Unknown document type.');
      sh = sheet_('Fleet', F_COLS);
      rows_(sh).forEach(function (r) { if (String(r.regNo).toUpperCase() === String(b.regNo || '').toUpperCase() && String(r.partnerId) === me.id) target = r; });
      if (!target) throw new Error('Save the car first, then upload its papers.');
    } else {
      if (PARTNER_FILES.indexOf(field) < 0) throw new Error('Unknown document type.');
      target = me; sh = a.sh;
    }
    var label = (isCar ? target.regNo + ' ' : '') + field + ' ' + Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HHmm');
    var ext = mime === 'application/pdf' ? '.pdf' : mime === 'image/png' ? '.png' : mime === 'image/webp' ? '.webp' : '.jpg';
    var file = folder.createFile(Utilities.newBlob(bytes, mime, label + ext));
    if (field === 'photos') {
      var list = String(target.photos || '').split(',').filter(Boolean);
      list.push(file.getId()); target.photos = list.slice(-8).join(',');
    } else target[field] = file.getId();
    target.updated = stamp_(new Date());
    write_(sh, target, isCar ? F_COLS : P_COLS);
    return { ok: true, field: field, fileId: file.getId(), value: target[field] };
  }
};

function pAuth_(token) {
  token = String(token || '');
  if (token.length < 20) throw new Error('Please log in again.');
  var sh = sheet_('Partners', P_COLS), rec = null;
  rows_(sh).forEach(function (r) { if (String(r.session) === token) rec = r; });
  if (!rec || (rec.sessionExp && new Date(String(rec.sessionExp).replace(' ', 'T') + ':00+05:30') < new Date())) throw new Error('Please log in again.');
  if (rec.status === 'Suspended') throw new Error('Your partner account is suspended. Please call BroDrive.');
  return { sh: sh, rec: rec };
}
function pubPartner_(r) {
  var o = {};
  P_COLS.forEach(function (k) { if (['pwHash', 'salt', 'session', 'sessionExp', 'folderId'].indexOf(k) < 0) o[k] = r[k] === undefined ? '' : String(r[k]); });
  return o;
}
function carFields_(rec, f) {
  ['year', 'seats', 'fuel', 'ac', 'carrier', 'tollIncluded', 'permitType'].forEach(function (k) { if (k in f) rec[k] = str_(f[k], 40); });
  ['perKm', 'dayRate', 'da', 'nightCharge'].forEach(function (k) {
    if (!(k in f)) return;
    var n = f[k] === '' ? '' : Number(f[k]);
    if (n !== '' && (isNaN(n) || n < 0)) throw new Error('Please enter a valid number for ' + k);
    rec[k] = n;
  });
  ['insExp', 'permitExp', 'pucExp', 'fitExp'].forEach(function (k) { if (k in f) rec[k] = date_(f[k]); });
}
function date_(v) { v = String(v || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : ''; }
function mob_(v) { return String(v || '').replace(/\D/g, '').replace(/^(?:91|0)(?=\d{10}$)/, ''); }
function hash_(pw, salt) {
  var h = salt + '|' + pw;
  for (var i = 0; i < 150; i++) h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + salt, Utilities.Charset.UTF_8));
  return h;
}
function partnerFolder_(me, sh) {
  if (me.folderId) { try { return DriveApp.getFolderById(me.folderId); } catch (e) { } }
  var props = PropertiesService.getScriptProperties(), rootId = props.getProperty('DOCS_FOLDER'), root = null;
  if (rootId) { try { root = DriveApp.getFolderById(rootId); } catch (e) { } }
  if (!root) { root = DriveApp.createFolder('BroDrive – Partner documents'); props.setProperty('DOCS_FOLDER', root.getId()); }
  var f = root.createFolder(me.id + ' – ' + me.name + ' – ' + me.mobile);
  me.folderId = f.getId(); write_(sh, me, P_COLS);
  return f;
}
function mailPartnerJob_(pid, rec) {
  var p = null;
  rows_(sheet_('Partners', P_COLS)).forEach(function (r) { if (String(r.id) === String(pid)) p = r; });
  if (!p || !p.email) return;
  MailApp.sendEmail({ to: p.email, name: 'BroDrive', replyTo: ownerEmail_(), subject: 'New ride assigned – ' + rec.id + ' – ' + rec.start,
    htmlBody: wrap_('New ride for you, ' + esc_(String(p.name).split(' ')[0]),
      '<p>Open your partner dashboard to see the pickup details and start live tracking when you leave.</p>' +
      '<p><a href="' + siteUrl_() + '/partner/">Open partner dashboard</a></p>' +
      '<table style="font-size:14px">' + [['Booking', rec.id], ['Trip', rec.service + ' – ' + rec.trip], ['Pickup', rec.pickup + (rec.address ? ', ' + rec.address : '')],
        ['Drop', rec.destination], ['Time', rec.start], ['Car', rec.vehicleNo], ['Your payout', rec.partnerPayout ? BroFare.inr(Number(rec.partnerPayout)) : 'as agreed']]
        .filter(function (r) { return r[1]; }).map(function (r) { return '<tr><td style="color:#4B625F;padding:4px 12px 4px 0">' + r[0] + '</td><td>' + esc_(r[1]) + '</td></tr>'; }).join('') + '</table>') });
}

/* ===================== Live tracking ===================== */
function tok_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 20); }
function siteUrl_() { return String(DEFAULTS.siteUrl || '').replace(/\/$/, ''); }
function trackUrl_(r) { return siteUrl_() + '/track/?id=' + encodeURIComponent(r.id) + '&k=' + r.trackToken; }
function driverUrl_(r) { return siteUrl_() + '/drive/?id=' + encodeURIComponent(r.id) + '&k=' + r.driverToken; }
function trackSheet_(id) {
  var m = String(id).match(/^BD(\d{4})/);
  return sheet_('Tracks ' + (m ? m[1] : 'misc'), T_COLS);
}

/* Booking details for tracking pages, cached for 60 s so polling stays fast. */
function bookingPublic_(id) {
  var cache = CacheService.getScriptCache(), hit = cache.get('bk:' + id);
  if (hit) return JSON.parse(hit);
  var rec = null;
  rows_(sheet_('Bookings', B_COLS)).forEach(function (r) { if (String(r.id) === String(id)) rec = r; });
  if (!rec) return null;
  var o = {};
  ['id', 'service', 'trip', 'pickup', 'address', 'destination', 'pickupGeo', 'dropGeo', 'start', 'end', 'carName', 'vehicleNo',
    'driverName', 'driverPhone', 'status', 'tripStatus', 'name', 'mobile', 'kmCovered'].forEach(function (k) { o[k] = rec[k] === undefined ? '' : String(rec[k]); });
  o._t = String(rec.trackToken || ''); o._d = String(rec.driverToken || '');
  cache.put('bk:' + id, JSON.stringify(o), 60);
  return o;
}

/* GPS points: [unixSeconds, lat, lng, speedKmh, phase(0 = before trip, 1 = on trip)] */
function loadPoints_(id) {
  var v = trackSheet_(id).getDataRange().getValues(); v.shift();
  return v.filter(function (r) { return String(r[0]) === String(id); })
    .map(function (r) { return [Number(r[1]), Number(r[2]), Number(r[3]), Number(r[5]) || 0, r[6] === 'trip' || r[6] === 1 || r[6] === '1' ? 1 : 0]; })
    .sort(function (a, b) { return a[0] - b[0]; });
}
function kmOf_(pts) {
  var km = 0, tripKm = 0;
  for (var i = 1; i < pts.length; i++) {
    var d = hav_([pts[i - 1][1], pts[i - 1][2]], [pts[i][1], pts[i][2]]), dt = Math.max(1, pts[i][0] - pts[i - 1][0]);
    if (d < 0.015 || d / (dt / 3600) > 160) continue; // ignore GPS jitter (<15 m) and impossible jumps (>160 km/h)
    km += d; if (pts[i][4]) tripKm += d;
  }
  return { km: Math.round(km * 10) / 10, tripKm: Math.round(tripKm * 10) / 10 };
}
/* Cached track state: recent points (for the map) + km totals. Rebuilt from the sheet on a cache miss. */
function trackState_(id) {
  var cache = CacheService.getScriptCache(), hit = cache.get('trk:' + id);
  if (hit) return JSON.parse(hit);
  var pts = loadPoints_(id), k = kmOf_(pts);
  var st = { pts: thin_(pts), km: k.km, tripKm: k.tripKm, last: pts.length ? pts[pts.length - 1] : null };
  saveState_(id, st);
  return st;
}
function thin_(pts) { // keep the cache value under ~90 KB: halve older points when long
  while (pts.length > 2200) {
    var keep = pts.slice(-600), old = pts.slice(0, -600).filter(function (_, i) { return i % 2 === 0; });
    pts = old.concat(keep);
  }
  return pts;
}
function saveState_(id, st) { try { CacheService.getScriptCache().put('trk:' + id, JSON.stringify(st), 21600); } catch (e) { } }

/* Public: tracking data for the customer (track token) or the driver (driver token). */
function track_(p) {
  p = p || {};
  var bk = bookingPublic_(String(p.id || ''));
  if (!bk || !p.k || (p.k !== bk._t && p.k !== bk._d)) throw new Error('This tracking link is not valid.');
  var asDriver = p.k === bk._d, st = trackState_(bk.id), after = Number(p.after) || 0;
  var b = {};
  ['id', 'service', 'trip', 'pickup', 'destination', 'pickupGeo', 'dropGeo', 'start', 'end', 'carName', 'vehicleNo',
    'driverName', 'driverPhone', 'status', 'tripStatus', 'kmCovered', 'safeHer'].forEach(function (k) { b[k] = bk[k]; });
  b.firstName = String(bk.name).split(' ')[0];
  if (asDriver) { b.customerName = bk.name; b.customerMobile = bk.mobile; b.address = bk.address; }
  return { ok: true, role: asDriver ? 'driver' : 'customer', booking: b, phone: DEFAULTS.phone,
    points: st.pts.filter(function (x) { return x[0] > after; }), last: st.last, km: st.km, tripKm: st.tripKm, now: Math.floor(Date.now() / 1000) };
}

/* Public (driver token): GPS points + trip events from the driver's phone. */
function ping_(b) {
  var bk = bookingPublic_(String(b.id || ''));
  if (!bk || !b.k || b.k !== bk._d) throw new Error('This driver link is not valid.');
  if (['Cancelled', 'Completed'].indexOf(bk.status) >= 0) return { ok: true, stopped: true, status: bk.status, tripStatus: bk.tripStatus };
  var nowS = Math.floor(Date.now() / 1000), phase = bk.tripStatus === 'On trip' ? 1 : 0;
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var st = trackState_(bk.id), lastT = st.last ? st.last[0] : 0;
    var add = (Array.isArray(b.points) ? b.points : []).slice(0, 300).map(function (q) {
      return [Math.round(Number(q.t) / 1000), Math.round(Number(q.lat) * 1e5) / 1e5, Math.round(Number(q.lng) * 1e5) / 1e5,
        Math.min(250, Math.max(0, Math.round(Number(q.spd) || 0))), phase, Math.round(Number(q.acc) || 0)];
    }).filter(function (q) {
      return isFinite(q[1]) && isFinite(q[2]) && Math.abs(q[1]) <= 90 && Math.abs(q[2]) <= 180 && q[0] > lastT && q[0] <= nowS + 120 && q[0] > nowS - 86400 && q[5] <= 150;
    }).sort(function (x, y) { return x[0] - y[0]; });
    var prev = st.last; // drop GPS glitches: points that would need >160 km/h from the previous good point
    add = add.filter(function (q) {
      if (prev) { var d = hav_([prev[1], prev[2]], [q[1], q[2]]); if (d > 0.5 && d / (Math.max(1, q[0] - prev[0]) / 3600) > 160) return false; }
      prev = q; return true;
    });
    if (add.length) {
      var sh = trackSheet_(bk.id);
      sh.getRange(sh.getLastRow() + 1, 1, add.length, T_COLS.length).setValues(add.map(function (q) {
        return [bk.id, q[0], q[1], q[2], q[5], q[3], q[4] ? 'trip' : 'pre'];
      }));
      var all = st.pts.concat(add.map(function (q) { return q.slice(0, 5); }));
      var tail = [st.last].concat(add.map(function (q) { return q.slice(0, 5); })).filter(Boolean), inc = kmOf_(tail);
      st = { pts: thin_(all), km: Math.round((st.km + inc.km) * 10) / 10, tripKm: Math.round((st.tripKm + inc.tripKm) * 10) / 10, last: all[all.length - 1] };
      saveState_(bk.id, st);
    }
  } finally { lock.releaseLock(); }
  var ev = b.event || (!bk.tripStatus && add.length ? 'onway' : '');
  if (ev) tripEvent_(bk.id, ev, st);
  var nb = bookingPublic_(bk.id);
  return { ok: true, saved: add.length, km: st.km, tripKm: st.tripKm, status: nb.status, tripStatus: nb.tripStatus };
}

function tripEvent_(id, ev, st) {
  var map = { onway: 'Driver on the way', arrived: 'Driver arrived', start: 'On trip', end: 'Trip ended' };
  if (!map[ev]) return;
  var rec = null, lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = sheet_('Bookings', B_COLS);
    rows_(sh).forEach(function (r) { if (String(r.id) === String(id)) rec = r; });
    if (!rec || rec.tripStatus === map[ev]) return;
    var now = new Date();
    rec.tripStatus = map[ev];
    if (ev === 'start') { rec.status = 'Ongoing'; rec.startedAt = stamp_(now); }
    if (ev === 'end') { rec.status = 'Completed'; rec.endedAt = stamp_(now); rec.kmCovered = st.tripKm || st.km; }
    rec.updated = stamp_(now);
    rec.history = String(rec.history || '') + '\n' + stamp_(now) + ' – ' + map[ev] + (ev === 'end' ? ' (' + rec.kmCovered + ' km)' : '') + ' [driver app]';
    write_(sh, rec, B_COLS);
    CacheService.getScriptCache().remove('bk:' + id);
  } finally { lock.releaseLock(); }
  try { toControl_(rec); } catch (e) { console.error('control sync failed', e); }
  if (ev === 'end') {
    try {
      MailApp.sendEmail({ to: ownerEmail_(), name: 'BroDrive Website', subject: 'Trip ended ' + rec.id + ' – ' + rec.kmCovered + ' km – ' + rec.name,
        htmlBody: wrap_('Trip ended', '<p>The driver ended the trip. Check the final fare and mark it paid.</p>' + rowsHtml_(rec)) });
    } catch (e) { console.error(e); }
  }
}

/* ---------- Storage helpers ---------- */
function db_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('SHEET_ID');
  if (id) { try { return SpreadsheetApp.openById(id); } catch (e) { } }
  var ss = SpreadsheetApp.create('BroDrive – Bookings & Fleet');
  ss.setSpreadsheetTimeZone(TZ);
  p.setProperty('SHEET_ID', ss.getId());
  var first = ss.getSheets()[0];
  first.setName('Bookings');
  head_(first, B_COLS);
  return ss;
}

function sheet_(name, cols) {
  var ss = db_(), sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); head_(sh, cols); return sh; }
  // Add any new columns (from app updates) to an existing sheet
  var w = sh.getLastColumn(), have = w ? sh.getRange(1, 1, 1, w).getValues()[0].map(String) : [];
  var missing = cols.filter(function (c) { return have.indexOf(c) < 0; });
  if (missing.length) {
    sh.getRange(1, w + 1, 1, missing.length).setValues([missing]).setFontWeight('bold').setBackground('#5EEAD4');
    sh.getRange(1, w + 1, sh.getMaxRows(), missing.length).setNumberFormat('@');
  }
  return sh;
}

function head_(sh, cols) {
  sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#5EEAD4');
  sh.setFrozenRows(1);
  sh.getRange(1, 1, sh.getMaxRows(), cols.length).setNumberFormat('@');
}

function rows_(sh) {
  var v = sh.getDataRange().getValues(), h = v.shift() || [];
  return v.map(function (r, i) {
    var o = { _row: i + 2 };
    h.forEach(function (k, j) { var x = r[j]; o[k] = x instanceof Date ? stamp_(x) : x; });
    return o;
  }).filter(function (o) { return String(o[h[0]] || o[h[1]] || '') !== ''; });
}

function write_(sh, rec, cols) {
  var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  var row = head.map(function (k) { return rec[k] === undefined || rec[k] === null ? '' : rec[k]; });
  if (rec._row) sh.getRange(rec._row, 1, 1, head.length).setValues([row]);
  else { sh.appendRow(row); rec._row = sh.getLastRow(); }
}

function seed_() {
  var vs = sheet_('Vehicles', V_COLS);
  if (vs.getLastRow() < 2) {
    var rows = [], i = 0;
    DEFAULTS.cab.forEach(function (c) {
      i++; rows.push(V_COLS.map(function (k) {
        var m = { type: 'cab', active: 'TRUE', sort: i, local4h: c.local['4h'], local8h: c.local['8h'] };
        return k in m ? m[k] : (c[k] !== undefined ? c[k] : '');
      }));
    });
    DEFAULTS.self.forEach(function (c) {
      i++; rows.push(V_COLS.map(function (k) {
        var m = { type: 'self', active: 'TRUE', sort: i };
        return k in m ? m[k] : (c[k] !== undefined ? c[k] : '');
      }));
    });
    vs.getRange(2, 1, rows.length, V_COLS.length).setValues(rows);
  }
  if (!prop_('MIGRATED_BIKES')) {
    var have = {}, maxSort = 0;
    rows_(vs).forEach(function (r) { have[r.type + ':' + r.id] = 1; maxSort = Math.max(maxSort, Number(r.sort) || 0); });
    var add = DEFAULTS.self.filter(function (c) { return (c.icon === 'bike' || c.icon === 'scooter') && !have['self:' + c.id]; }).map(function (c) {
      maxSort++;
      return V_COLS.map(function (k) { var m = { type: 'self', active: 'TRUE', sort: maxSort }; return k in m ? m[k] : (c[k] !== undefined ? c[k] : ''); });
    });
    if (add.length) vs.getRange(vs.getLastRow() + 1, 1, add.length, V_COLS.length).setValues(add);
    PropertiesService.getScriptProperties().setProperty('MIGRATED_BIKES', '1');
    try { CacheService.getScriptCache().remove(CATALOG_KEY); } catch (e) {}
  }
  if (!prop_('MIGRATED_CITY')) {
    var byId = {};
    DEFAULTS.cab.forEach(function (c) { byId[c.id] = c; });
    rows_(vs).forEach(function (r) {
      var d = byId[r.id];
      if (r.type === 'cab' && d && (r.cityKm === '' || r.cityKm === undefined)) {
        r.cityBase = d.cityBase; r.cityKm = d.cityKm; r.cityMin = d.cityMin; write_(vs, r, V_COLS);
      }
    });
    PropertiesService.getScriptProperties().setProperty('MIGRATED_CITY', '1');
  }
  var st = sheet_('Settings', ['key', 'value']);
  if (st.getLastRow() < 2) {
    var kv = Object.keys(DEFAULTS.rules).map(function (k) { return [k, DEFAULTS.rules[k]]; });
    st.getRange(2, 1, kv.length, 2).setValues(kv);
  }
}

function veh_(r) {
  var n = function (k) { return Number(r[k]) || 0; };
  var v = {
    type: String(r.type), id: String(r.id), name: String(r.name), models: String(r.models || ''), seats: String(r.seats || ''),
    icon: String(r.icon || 'sedan'), image: String(r.image || ''), active: String(r.active).toUpperCase() !== 'FALSE', sort: n('sort')
  };
  if (v.type === 'cab') {
    v.bags = String(r.bags || ''); v.km = n('km'); v.da = n('da'); v.hr = n('hr'); v.transfer = n('transfer');
    v.local = { '4h': n('local4h'), '8h': n('local8h') };
    v.cityBase = n('cityBase'); v.cityKm = n('cityKm'); v.cityMin = n('cityMin');
  } else {
    v.trans = String(r.trans || ''); v.fuel = String(r.fuel || ''); v.day = n('day'); v.half = n('half');
    v.xkm = n('xkm'); v.dep = n('dep'); v.age = n('age');
  }
  return v;
}

function rules_() {
  var out = JSON.parse(JSON.stringify(DEFAULTS.rules));
  rows_(sheet_('Settings', ['key', 'value'])).forEach(function (r) {
    if (r.key in out && r.value !== '' && !isNaN(Number(r.value))) out[r.key] = Number(r.value);
  });
  return out;
}

/* ---------- Small utils ---------- */
function auth_(key) {
  var k = prop_('ADMIN_KEY');
  if (!k) throw new Error('Admin password not set. In Apps Script: Project Settings → Script properties → add ADMIN_KEY.');
  if (String(key || '') !== k) { Utilities.sleep(1500); throw new Error('Wrong password'); }
}
function fleet_(r) {
  var o = {};
  F_COLS.forEach(function (k) { o[k] = r[k] === undefined || r[k] === null ? '' : String(r[k]); });
  o.vehicleType = o.vehicleType || 'cab';
  o.active = String(r.active).toUpperCase() !== 'FALSE';
  o.carStatus = o.carStatus || (o.partnerId ? 'Pending' : 'Approved');
  return o;
}
function geo_(s) {
  var m = String(s || '').split(',').map(Number);
  return m.length === 2 && isFinite(m[0]) && isFinite(m[1]) && Math.abs(m[0]) <= 90 && Math.abs(m[1]) <= 180 ? [Math.round(m[0] * 1e5) / 1e5, Math.round(m[1] * 1e5) / 1e5] : null;
}
function inCity_(g) { return g[0] >= CITY_BOX.minLat && g[0] <= CITY_BOX.maxLat && g[1] >= CITY_BOX.minLng && g[1] <= CITY_BOX.maxLng; }
function hav_(a, b) {
  var R = 6371, r = Math.PI / 180, dLat = (b[0] - a[0]) * r, dLng = (b[1] - a[1]) * r;
  var x = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.sqrt(x));
}
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k); }
/* ---------- BroDrive Control: someone asked for team access ----------
   The request itself lives in Firestore (accessRequests); this only emails the owner.
   Anyone can call it, so it is rate-limited and never grants anything. */
function controlAccess_(b) {
  var name = str_(b.name, 80), email = str_(b.email, 120).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Bad request');
  var cache = CacheService.getScriptCache(), all = Number(cache.get('ca:all') || 0);
  if (all >= 10 || cache.get('ca:' + email)) return { ok: true };
  cache.put('ca:all', String(all + 1), 3600);
  cache.put('ca:' + email, '1', 21600);
  MailApp.sendEmail({
    to: ownerEmail_(), name: 'BroDrive Control', subject: 'Approve? ' + (name || email) + ' wants to open BroDrive Control',
    htmlBody: wrap_('Someone asked for Control access',
      '<p><b>' + esc_(name || 'No name') + '</b><br>' + esc_(email) + '</p>' +
      '<p>They signed in with Google and are waiting. Nothing is opened until you approve them.</p>' +
      '<p><a href="https://brodrive.in/control/#/team">Open Control → Team to approve or reject</a></p>' +
      '<p style="color:#5B6B69;font-size:13px">If you don’t know this person, reject the request.</p>')
  });
  return { ok: true };
}

/* ---------- BroDrive Control: owner sign-in with a code sent by email ----------
   Only the owner email (OWNER_EMAIL, or the Google account that owns this script) ever gets a code.
   On a correct code this returns a Firebase custom token for uid "owner" with role "owner",
   signed with the Firebase service account key stored in the FIREBASE_SA script property. */
var OWNER_CODE_TTL = 600, OWNER_CODE_TRIES = 5, OWNER_CODE_SENDS = 5;
function ownerCode_() {
  var cache = CacheService.getScriptCache(), sends = Number(cache.get('oc:sends') || 0);
  if (sends >= OWNER_CODE_SENDS) throw new Error('Too many codes sent. Please wait an hour and try again.');
  firebaseSa_(); // fail early if sign-in isn't set up
  var hex = Utilities.getUuid().replace(/-/g, ''), code = ('000000' + (parseInt(hex.slice(0, 12), 16) % 1000000)).slice(-6);
  cache.put('oc:sends', String(sends + 1), 3600);
  cache.put('oc:code', JSON.stringify({ h: sha256_(code), tries: 0 }), OWNER_CODE_TTL);
  var to = ownerEmail_();
  MailApp.sendEmail({
    to: to, name: 'BroDrive Control', subject: code + ' is your BroDrive Control code',
    htmlBody: wrap_('Your sign-in code',
      '<p style="font-size:32px;letter-spacing:6px;font-weight:800;margin:8px 0">' + code + '</p>' +
      '<p>Enter it on brodrive.in/control within 10 minutes.</p>' +
      '<p style="color:#5B6B69;font-size:13px">If you didn’t ask for this, ignore it. Nobody can sign in without this code.</p>')
  });
  return { ok: true, to: maskEmail_(to) };
}
function ownerVerify_(b) {
  var code = String(b.code || '').replace(/\D/g, '');
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    var cache = CacheService.getScriptCache(), raw = cache.get('oc:code');
    if (!raw) throw new Error('That code has expired. Send a new one.');
    var st = JSON.parse(raw);
    if (code.length !== 6 || sha256_(code) !== st.h) {
      st.tries++;
      if (st.tries >= OWNER_CODE_TRIES) { cache.remove('oc:code'); throw new Error('Too many wrong tries. Send a new code.'); }
      cache.put('oc:code', JSON.stringify(st), OWNER_CODE_TTL);
      throw new Error('That code is wrong. Check the email and try again.');
    }
    cache.remove('oc:code');
  } finally { lock.releaseLock(); }
  return { ok: true, token: ownerToken_() };
}
/* ---------- BroDrive Rider & Captain apps: sign-in with a 6-digit code sent by email ----------
   Free replacement for SMS codes (Firebase SMS needs the paid Blaze plan). The code goes to the address the
   person typed; on a correct code this returns a Firebase custom token for that person's account (the same
   account they get with Google sign-in on that email, so both ways open the same profile).
   Gmail sends at most 100 emails a day from a free account, so codes are capped at 80 a day here. */
var APP_CODE_TTL = 600, APP_CODE_TRIES = 5, APP_CODE_DAY = 80, APP_CODE_PER_EMAIL = 5;
function appEmail_(e) {
  var x = String(e || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(x) || x.length > 120) throw new Error('Enter a valid email address.');
  return x;
}
function appCode_(b) {
  var email = appEmail_(b.email);
  firebaseSa_();
  var cache = CacheService.getScriptCache(), day = 'ac:day:' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd');
  var all = Number(cache.get(day) || 0), mine = Number(cache.get('ac:n:' + email) || 0);
  if (all >= APP_CODE_DAY || MailApp.getRemainingDailyQuota() < 10) throw new Error('Email codes are busy right now. Please continue with Google.');
  if (mine >= APP_CODE_PER_EMAIL) throw new Error('Too many codes for this email. Wait an hour, or continue with Google.');
  var hex = Utilities.getUuid().replace(/-/g, ''), code = ('000000' + (parseInt(hex.slice(0, 12), 16) % 1000000)).slice(-6);
  cache.put(day, String(all + 1), 21600);
  cache.put('ac:n:' + email, String(mine + 1), 3600);
  cache.put('ac:c:' + email, JSON.stringify({ h: sha256_(email + ':' + code), tries: 0 }), APP_CODE_TTL);
  MailApp.sendEmail({
    to: email, name: 'BroDrive', subject: code + ' is your BroDrive sign-in code',
    htmlBody: wrap_('Your sign-in code',
      '<p style="font-size:32px;letter-spacing:6px;font-weight:800;margin:8px 0">' + code + '</p>' +
      '<p>Enter it in the BroDrive app within 10 minutes.</p>' +
      '<p style="color:#5B6B69;font-size:13px">If you didn’t ask for this, ignore this email. Nobody can sign in without the code. Never share it, not even with BroDrive staff.</p>')
  });
  return { ok: true, to: maskEmail_(email) };
}
function appVerify_(b) {
  var email = appEmail_(b.email), code = String(b.code || '').replace(/\D/g, '');
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    var cache = CacheService.getScriptCache(), raw = cache.get('ac:c:' + email);
    if (!raw) throw new Error('That code has expired. Send a new one.');
    var st = JSON.parse(raw);
    if (code.length !== 6 || sha256_(email + ':' + code) !== st.h) {
      st.tries++;
      if (st.tries >= APP_CODE_TRIES) { cache.remove('ac:c:' + email); throw new Error('Too many wrong tries. Send a new code.'); }
      cache.put('ac:c:' + email, JSON.stringify(st), APP_CODE_TTL);
      throw new Error('That code is wrong. Check the email and try again.');
    }
    cache.remove('ac:c:' + email);
  } finally { lock.releaseLock(); }
  var sa = firebaseSa_(), now = Math.floor(Date.now() / 1000);
  return { ok: true, token: jwt_(sa, {
    iss: sa.client_email, sub: sa.client_email, iat: now, exp: now + 3600, uid: appUid_(sa, email), claims: { em: email },
    aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit'
  }) };
}
/* The Firebase account already using this email (e.g. from Google sign-in), or a new id made from the email. */
function appUid_(sa, email) {
  try {
    var now = Math.floor(Date.now() / 1000);
    var t = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', { method: 'post', muteHttpExceptions: true, payload: {
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt_(sa, { iss: sa.client_email, scope: 'https://www.googleapis.com/auth/identitytoolkit', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })
    } });
    var tok = JSON.parse(t.getContentText() || '{}').access_token;
    if (tok) {
      var r = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/projects/' + sa.project_id + '/accounts:lookup', {
        method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + tok }, payload: JSON.stringify({ email: [email] }) });
      var u = (JSON.parse(r.getContentText() || '{}').users || [])[0];
      if (u && u.localId) return u.localId;
    }
  } catch (e) { console.error('appUid lookup', e); }
  return 'em' + sha256_('uid:' + email).slice(0, 26);
}
function firebaseSa_() {
  var raw = prop_('FIREBASE_SA');
  if (!raw) throw new Error('Owner sign-in is not set up yet (FIREBASE_SA script property is missing).');
  var sa = JSON.parse(raw);
  if (!sa.client_email || !sa.private_key) throw new Error('FIREBASE_SA is not a Firebase service account key.');
  return sa;
}
function ownerToken_() {
  var sa = firebaseSa_(), now = Math.floor(Date.now() / 1000);
  return jwt_(sa, {
    iss: sa.client_email, sub: sa.client_email, iat: now, exp: now + 3600, uid: 'owner', claims: { role: 'owner' },
    aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit'
  });
}
function jwt_(sa, claims) {
  var enc = function (o) { return Utilities.base64EncodeWebSafe(JSON.stringify(o)).replace(/=+$/, ''); };
  var input = enc({ alg: 'RS256', typ: 'JWT' }) + '.' + enc(claims);
  return input + '.' + Utilities.base64EncodeWebSafe(Utilities.computeRsaSha256Signature(input, sa.private_key)).replace(/=+$/, '');
}
/* ===================== BroDrive Control sync (Firestore) =====================
 * Every website booking (self drive, outstation, local, bike, city) is copied to Firestore "bookings",
 * so it shows in BroDrive Control. Changes made in this admin panel or by the driver link are copied too.
 * Every booking made in the BroDrive app is emailed to the owner, and all except city rides are added
 * to the Bookings sheet (so they show in this admin panel). syncControl() runs every 5 minutes for that.
 * Uses the FIREBASE_SA script property (the same key Control sign-in uses). Without it nothing here runs. */
var APP_SOURCE = 'BroDrive app';
var CHD = [30.7333, 76.7794]; // Chandigarh, when a place can't be found on the map
var CONTROL_STATUS = { New: 'scheduled', Confirmed: 'accepted', Ongoing: 'started', Completed: 'completed', Cancelled: 'cancelled' };
var CONTROL_CAT = { hatch: 'mini', sedan: 'sedan', suv: 'xl', innova: 'xl', crysta: 'xl', tempo: 'xl' };
var APP_STATUS = { scheduled: 'New', searching: 'New', negotiating: 'New', accepted: 'Confirmed', arrived: 'Confirmed', started: 'Ongoing',
  completed: 'Completed', cancelled: 'Cancelled', expired: 'Cancelled' };
var APP_CAT = { bike: 'Bike', auto: 'Auto', erick: 'E-rickshaw', mini: 'Cab Mini', sedan: 'Cab Sedan', xl: 'Cab XL' };

/* Run once from the editor (setup runs it too): turns on the 5-minute app sync and copies past website bookings. */
function connectControl_() {
  if (!prop_('FIREBASE_SA')) return 'BroDrive Control sync is off: add the FIREBASE_SA script property, then run setup again.';
  var has = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'syncControl'; });
  if (!has) ScriptApp.newTrigger('syncControl').timeBased().everyMinutes(5).create();
  return ['BroDrive Control sync is on (app bookings checked every 5 minutes).', controlIndex_(), syncControl(), copyBookingsToControl()].join('\n');
}

/* Push one Sheet booking to Control. App bookings are never pushed back (the app owns them). */
function toControl_(rec) {
  if (!rec || !rec.id || rec.source === APP_SOURCE || !prop_('FIREBASE_SA')) return false;
  fsFetch_(fsBase_() + '/bookings/' + encodeURIComponent(rec.id), 'patch', { fields: fsFields_(controlDoc_(rec)) });
  return true;
}

/* Copy the latest 300 website bookings to Control in one batch. Safe to run again. */
function copyBookingsToControl() {
  if (!prop_('FIREBASE_SA')) return 'FIREBASE_SA not set';
  var list = rows_(sheet_('Bookings', B_COLS)).filter(function (r) { return r.source !== APP_SOURCE; }).slice(-300);
  var root = 'projects/' + firebaseSa_().project_id + '/databases/(default)/documents/bookings/';
  for (var i = 0; i < list.length; i += 100) {
    fsFetch_(fsBase_() + ':commit', 'post', { writes: list.slice(i, i + 100).map(function (r) {
      return { update: { name: root + encodeURIComponent(r.id), fields: fsFields_(controlDoc_(r)) } };
    }) });
  }
  return 'Copied ' + list.length + ' website booking' + (list.length === 1 ? '' : 's') + ' to BroDrive Control.';
}

/* Every 5 minutes: app bookings changed since the last run → email new ones, keep non-city ones in the Sheet. */
function syncControl() {
  if (!prop_('FIREBASE_SA')) return 'FIREBASE_SA not set';
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return 'App sync skipped (busy).';
  try {
    var props = PropertiesService.getScriptProperties(), since = Number(props.getProperty('APP_SYNC_AT') || 0);
    if (!since) { props.setProperty('APP_SYNC_AT', String(Date.now())); return 'App sync started: app bookings from now on are emailed.'; }
    var docs = fsQuery_('bookings', 'updatedAt', since, 100), next = since, sh = null, byId = null, mailed = 0;
    docs.forEach(function (d) {
      next = Math.max(next, Number(d.updatedAt) || 0);
      if (d.source === 'website') return;
      var rec = appRec_(d);
      if (d.service !== 'city') {
        if (!sh) { sh = sheet_('Bookings', B_COLS); byId = {}; rows_(sh).forEach(function (r) { byId[String(r.id)] = r; }); }
        var old = byId[rec.id];
        if (old) {
          ['status', 'driverName', 'driverPhone', 'vehicleNo', 'estimate'].forEach(function (k) { if (rec[k] !== '' && String(old[k]) !== String(rec[k])) old[k] = rec[k]; });
          old.updated = rec.updated; write_(sh, old, B_COLS);
        } else { write_(sh, rec, B_COLS); byId[rec.id] = rec; }
      }
      if (Number(d.createdAt) > since) { try { mailOwnerNew_(rec); mailed++; } catch (e) { console.error('app booking mail failed', e); } }
    });
    props.setProperty('APP_SYNC_AT', String(next));
    return 'App sync: ' + docs.length + ' changed, ' + mailed + ' emailed.';
  } catch (e) {
    console.error('syncControl', e);
    return 'App sync failed: ' + msg_(e);
  } finally { lock.releaseLock(); }
}

function ms_(s) {
  var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  return m ? new Date(m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':00+05:30').getTime() : null;
}

function controlDoc_(r) {
  var rent = r.service === 'Self drive' || r.service === 'Bike rental', city = r.service === 'City ride';
  var pg = geo_(r.pickupGeo) || (r.pickup && r.pickup !== 'Pinned on map' ? placeGeo_(r.pickup) : null) || CHD;
  var dg = geo_(r.dropGeo) || (r.destination && r.destination !== 'Pinned on map' ? placeGeo_(r.destination) : null) || pg;
  var km = Number(r.km) || 0, fare = Number(r.finalFare) || 0;
  var lines = String(r.fareDetail || '').split('\n').map(function (l) {
    var i = l.lastIndexOf(': ');
    return i > 0 && /₹/.test(l.slice(i)) ? { label: l.slice(0, i), amount: Number(l.slice(i).replace(/[^\d-]/g, '')) || 0 } : null;
  }).filter(Boolean);
  var phone = function (x) { x = String(x || '').replace(/\D/g, '').slice(-10); return x ? '+91' + x : ''; };
  var d = {
    id: String(r.id), source: 'website', categoryId: rent ? '' : CONTROL_CAT[r.carId] || '',
    service: city ? 'city' : rent ? r.trip + ' · ' + r.carName : /^Local/.test(r.trip) ? r.trip : 'Outstation · ' + r.trip,
    status: CONTROL_STATUS[r.status] || 'scheduled',
    riderName: String(r.name || ''), riderPhone: phone(r.mobile), riderEmail: String(r.email || ''),
    pickup: { name: String(r.pickup || ''), address: String(r.pickup || '') + (r.address ? ' – ' + r.address : ''), lat: pg[0], lng: pg[1] },
    drop: rent ? { name: 'Return by ' + r.end, address: 'Return in ' + r.pickup + ' by ' + r.end, lat: pg[0], lng: pg[1] }
      : r.destination ? { name: String(r.destination), address: String(r.destination), lat: dg[0], lng: dg[1] } : null,
    route: { km: km, minutes: km ? Math.round(km * 1.5) : 0 },
    quote: { total: Number(r.estimate) || 0, lines: lines },
    payment: { method: 'cash', status: 'pending' },
    safeHer: r.safeHer === 'Yes', sosOpen: false,
    scheduledAt: ms_(r.when), createdAt: ms_(r.created) || Date.now(), updatedAt: Date.now(),
    startedAt: ms_(r.startedAt), completedAt: ms_(r.endedAt),
    website: { trip: String(r.trip || ''), start: String(r.start || ''), end: String(r.end || ''), days: String(r.days || ''), car: String(r.carName || ''),
      freeKm: rent ? String(r.km || '') : '', notes: String(r.notes || ''), adminNotes: String(r.adminNotes || ''), came: String(r.source || ''),
      trackUrl: r.trackToken ? trackUrl_(r) : '' }
  };
  if (fare) d.agreedFare = fare;
  if (r.driverName || r.vehicleNo) d.captain = { name: String(r.driverName || 'Driver'), phone: phone(r.driverPhone), vehicle: { regNo: String(r.vehicleNo || ''), model: String(r.carName || '') } };
  if (r.status === 'Cancelled') d.cancel = { by: 'BroDrive', reason: 'Cancelled in the website admin' };
  return d;
}

function appRec_(d) {
  var now = new Date(), p = d.pickup || {}, dr = d.drop || {}, o = d.outstation || {}, c = d.captain || {}, v = c.vehicle || {}, q = d.quote || {}, f = d.final || {};
  var t = new Date(Number(d.scheduledAt) || Number(o.startAt) || Number(d.createdAt) || now.getTime());
  var trip = d.service === 'outstation' ? 'Outstation' + (o.trip ? ' ' + o.trip : '') + (o.days ? ', ' + o.days + ' day' + (o.days > 1 ? 's' : '') : '')
    : d.service === 'rental' ? 'Rental' + (d.rentalPackage ? ' ' + d.rentalPackage : '') : 'City ride';
  var ll = function (x) { return isFinite(Number(x.lat)) && isFinite(Number(x.lng)) && x.lat !== undefined ? x.lat + ',' + x.lng : ''; };
  return {
    id: String(d.id), created: stamp_(new Date(Number(d.createdAt) || now.getTime())), status: APP_STATUS[d.status] || 'New',
    service: d.service === 'city' ? 'City ride' : 'Cab with driver', trip: trip + ' (app)',
    pickup: str_(p.address || p.name, 150), destination: str_(dr.address || dr.name, 150), pickupGeo: ll(p), dropGeo: ll(dr),
    km: d.route && d.route.km ? d.route.km : '', start: fmt_(t), when: stamp_(t), days: o.days || 1,
    carId: String(d.categoryId || ''), carName: APP_CAT[d.categoryId] || String(d.categoryId || ''),
    estimate: Number(f.fare || d.agreedFare || d.offeredFare || q.total) || 0,
    fareDetail: (q.lines || []).map(function (l) { return l.label + ': ' + BroFare.inr(Number(l.amount) || 0); }).join('\n'),
    name: str_(d.riderName, 80), mobile: String(d.riderPhone || '').replace(/\D/g, '').slice(-10),
    driverName: str_(c.name, 80), driverPhone: String(c.phone || '').replace(/\D/g, '').slice(-10), vehicleNo: str_(v.regNo, 20),
    safeHer: d.safeHer ? 'Yes' : '', source: APP_SOURCE, updated: stamp_(now), history: stamp_(now) + ' – Booked in the BroDrive app'
  };
}

/* Place name → [lat, lng] with Google's geocoder (built into Apps Script), cached for 6 hours. */
function placeGeo_(name) {
  var q = String(name || '').trim();
  if (!q) return null;
  var cache = CacheService.getScriptCache(), k = 'geo:' + Utilities.base64EncodeWebSafe(q.toLowerCase()).slice(0, 200), hit = cache.get(k);
  if (hit) return hit === '-' ? null : JSON.parse(hit);
  var g = null;
  try {
    var r = Maps.newGeocoder().setRegion('in').geocode(/india/i.test(q) ? q : q + ', India');
    if (r && r.status === 'OK' && r.results.length) { var l = r.results[0].geometry.location; g = [Math.round(l.lat * 1e5) / 1e5, Math.round(l.lng * 1e5) / 1e5]; }
  } catch (e) { console.error('geocode', e); }
  cache.put(k, g ? JSON.stringify(g) : '-', 21600);
  return g;
}

/* Firestore composite index the Control "In progress" tab needs (status + newest first). */
function controlIndex_() {
  try {
    fsFetch_('https://firestore.googleapis.com/v1/projects/' + firebaseSa_().project_id + '/databases/(default)/collectionGroups/bookings/indexes', 'post',
      { queryScope: 'COLLECTION', fields: [{ fieldPath: 'status', order: 'ASCENDING' }, { fieldPath: 'createdAt', order: 'DESCENDING' }] });
    return 'Control index requested (ready in a few minutes).';
  } catch (e) {
    return /409|ALREADY_EXISTS/.test(msg_(e)) ? 'Control index already exists.' : 'Could not create the Control index: ' + msg_(e);
  }
}

/* ---------- Firestore REST with the service account ---------- */
function fsBase_() { return 'https://firestore.googleapis.com/v1/projects/' + firebaseSa_().project_id + '/databases/(default)/documents'; }
function fsToken_() {
  var cache = CacheService.getScriptCache(), t = cache.get('fs:token');
  if (t) return t;
  var sa = firebaseSa_(), now = Math.floor(Date.now() / 1000);
  var r = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', { method: 'post', muteHttpExceptions: true, payload: {
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion: jwt_(sa, { iss: sa.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })
  } });
  var j = JSON.parse(r.getContentText() || '{}');
  if (!j.access_token) throw new Error('Firebase sign-in failed: ' + (j.error_description || j.error || r.getResponseCode()));
  cache.put('fs:token', j.access_token, 3000);
  return j.access_token;
}
function fsFetch_(url, method, body) {
  var r = UrlFetchApp.fetch(url, { method: method, contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + fsToken_() }, payload: body ? JSON.stringify(body) : undefined });
  var code = r.getResponseCode(), text = r.getContentText();
  if (code >= 300) throw new Error('Firestore ' + code + ': ' + String(text).slice(0, 300));
  return text ? JSON.parse(text) : {};
}
function fsQuery_(coll, field, after, limit) {
  var res = fsFetch_(fsBase_() + ':runQuery', 'post', { structuredQuery: {
    from: [{ collectionId: coll }],
    where: { fieldFilter: { field: { fieldPath: field }, op: 'GREATER_THAN', value: { integerValue: String(Math.floor(after)) } } },
    orderBy: [{ field: { fieldPath: field }, direction: 'ASCENDING' }], limit: limit
  } });
  return (res || []).filter(function (x) { return x.document; }).map(function (x) {
    var o = fsGet_({ mapValue: { fields: x.document.fields || {} } });
    o.id = o.id || x.document.name.split('/').pop();
    return o;
  });
}
function fsVal_(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return isFinite(v) && Math.floor(v) === v ? { integerValue: String(v) } : { doubleValue: isFinite(v) ? v : 0 };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(fsVal_) } };
  if (typeof v === 'object') return { mapValue: { fields: fsFields_(v) } };
  return { stringValue: String(v) };
}
function fsFields_(o) { var f = {}; Object.keys(o).forEach(function (k) { if (o[k] !== undefined) f[k] = fsVal_(o[k]); }); return f; }
function fsGet_(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return Date.parse(v.timestampValue);
  if ('mapValue' in v) { var o = {}, f = v.mapValue.fields || {}; Object.keys(f).forEach(function (k) { o[k] = fsGet_(f[k]); }); return o; }
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fsGet_);
  return null;
}

function sha256_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s + '|' + ScriptApp.getScriptId())
    .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}
function maskEmail_(e) { var p = String(e).split('@'); return p[0].slice(0, 2) + '•••@' + (p[1] || ''); }

function ownerEmail_() { return prop_('OWNER_EMAIL') || Session.getEffectiveUser().getEmail(); }
function bookingsCc_() { // BOOKINGS_EMAIL script property overrides the site default (info@brodrive.in)
  var cc = prop_('BOOKINGS_EMAIL') || DEFAULTS.bookingsEmail || '';
  return cc && cc.toLowerCase() !== String(ownerEmail_()).toLowerCase() ? cc : undefined;
}
function pick_(list, id) {
  for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
  throw new Error('That vehicle is no longer available. Please refresh and choose again.');
}
function parse_(s) {
  s = String(s || '');
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return null;
  var d = new Date(s + ':00+05:30');
  return isNaN(d) ? null : d;
}
function fmt_(d) { return Utilities.formatDate(d, TZ, 'EEE, d MMM yyyy, h:mm a'); }
function stamp_(d) { return Utilities.formatDate(d, TZ, 'yyyy-MM-dd HH:mm'); }
function newId_(d) {
  var c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = '';
  for (var i = 0; i < 4; i++) s += c.charAt(Math.floor(Math.random() * c.length));
  return 'BD' + Utilities.formatDate(d, TZ, 'yyMMdd') + '-' + s;
}
function str_(v, max) { return String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim().slice(0, max || 200); }
function esc_(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function clean_(r) { var o = {}; B_COLS.forEach(function (k) { o[k] = r[k] === undefined ? '' : r[k]; }); return o; }
function msg_(x) { return String((x && x.message) || x); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
