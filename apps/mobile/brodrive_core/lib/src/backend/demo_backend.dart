import 'dart:async';
import 'dart:math' as math;
import 'dart:typed_data';
import '../models/models.dart';
import '../util/places.dart';
import '../util/polyline.dart';
import 'backend.dart';

/// Runs the whole product on the phone with sample data: no Firebase, no Ola key, no payments.
/// Lets the owner, investors and testers click through every screen. OTP is 1234 and the ride PIN is shown.
class DemoBackend implements BroBackend {
  DemoBackend({this.asCaptain = false});
  final bool asCaptain;
  @override
  bool get isDemo => true;

  final _authC = StreamController<BroUser?>.broadcast();
  BroUser? _user;
  final _bookings = <String, Map<String, dynamic>>{};
  final _bookingC = StreamController<void>.broadcast();
  final _live = <String, LivePoint>{};
  final _liveC = StreamController<void>.broadcast();
  final _offersC = StreamController<List<RideOffer>>.broadcast();
  final _offers = <RideOffer>[];
  Map<String, dynamic>? _rider;
  final _riderC = StreamController<Map<String, dynamic>?>.broadcast();
  Map<String, dynamic> _captain = {'status': 'new', 'balance': 0, 'trips': 0, 'rating': 4.9};
  final _captainC = StreamController<Map<String, dynamic>?>.broadcast();
  final _docs = <String, String>{};
  final _ledger = <LedgerEntry>[];
  Timer? _offerTimer;
  final _rnd = math.Random(7);
  ({double lat, double lng}) _captainPos = (lat: 30.7262, lng: 76.7881);

  Stream<T> _seeded<T>(Stream<void> s, T Function() get) async* { yield get(); yield* s.map((_) => get()); }

  // ---- auth
  @override
  Stream<BroUser?> authState() async* { yield _user; yield* _authC.stream; }
  @override
  BroUser? get currentUser => _user;
  @override
  Future<void> sendOtp(String phone) async { await Future<void>.delayed(const Duration(milliseconds: 600)); _pendingPhone = phone; }
  String _pendingPhone = '';
  @override
  Future<void> verifyOtp(String code) async {
    await Future<void>.delayed(const Duration(milliseconds: 500));
    if (code != '1234') throw AppException('Wrong OTP. In demo mode the OTP is 1234.');
    _user = BroUser(asCaptain ? 'demo-captain' : 'demo-rider', _pendingPhone);
    _authC.add(_user);
  }
  @override
  Future<void> signOut() async { _user = null; _authC.add(null); }
  @override
  Future<void> deleteAccount() async { await Future<void>.delayed(const Duration(milliseconds: 700)); await signOut(); }

  // ---- maps
  @override
  Future<List<Place>> searchPlaces(String q, {double? lat, double? lng}) async {
    await Future<void>.delayed(const Duration(milliseconds: 200));
    final s = q.toLowerCase();
    return tricityPlaces.where((p) => p.title.toLowerCase().contains(s) || p.address.toLowerCase().contains(s)).toList();
  }
  @override
  Future<Place> reverseGeocode(double lat, double lng) async {
    Place best = tricityPlaces.first;
    double bd = 1e9;
    for (final p in tricityPlaces) { final d = _km(lat, lng, p.lat, p.lng); if (d < bd) { bd = d; best = p; } }
    return bd < .4 ? best : Place(lat: lat, lng: lng, name: 'Near ${best.title}', address: 'Near ${best.address}');
  }

  // ---- rider
  @override
  Stream<Map<String, dynamic>?> riderProfile() async* { yield _rider; yield* _riderC.stream; }
  @override
  Future<void> saveRiderProfile(Map<String, dynamic> data) async { _rider = {...?_rider, ...data, 'phone': _user?.phone ?? '', 'wallet': _rider?['wallet'] ?? 150}; _riderC.add(_rider); }

  static const _cats = [
    // id, name, tagline, seats, icon, base, baseKm, perKm, perMin, min, officialBase, officialPerKm, maxKm
    ('bike', 'Bike', 'Beat the traffic', 1, 'bike', 25, 2, 7, .5, 25, 30, 9, 40),
    ('erick', 'E-Rickshaw', 'Short hops, zero emission', 4, 'erick', 25, 2, 9, .5, 25, 50, 13, 10),
    ('auto', 'Auto', 'Everyday rides', 3, 'auto', 35, 2, 11, 1.0, 35, 50, 13, 40),
    ('mini', 'Cab Mini', 'Hatchback, AC', 4, 'hatch', 49, 2, 13, 1.5, 99, 90, 25, 60),
    ('sedan', 'Cab Sedan', 'Extra boot space', 4, 'sedan', 59, 2, 15, 1.5, 129, 90, 25, 60),
    ('xl', 'Cab XL', '6 seats, families', 6, 'suv', 79, 2, 19, 2.0, 179, 100, 28, 60),
  ];

  Map<String, dynamic> _quoteOne(dynamic c, double km, int minutes) {
    final (String id, String name, String tag, int seats, String icon, int base, int baseKm, int perKm, double perMin, int min, int ob, int opk, int maxKm) = c;
    final lines = <Map<String, dynamic>>[{'label': 'Base fare (first $baseKm km)', 'amount': base}];
    final xk = math.max(0, km - baseKm);
    if (xk > 0) lines.add({'label': '${xk.toStringAsFixed(1)} km x ₹$perKm', 'amount': (xk * perKm).round()});
    lines.add({'label': '$minutes min ride time', 'amount': (minutes * perMin).round()});
    var sub = lines.fold<int>(0, (s, l) => s + (l['amount'] as int));
    if (sub < min) { lines.add({'label': 'Minimum fare', 'amount': min - sub}); sub = min; }
    final official = ob + math.max(0, km - 3) * opk;
    if (sub < official * .5) { lines.add({'label': 'Regulated minimum', 'amount': (official * .5).round() - sub}); sub = (official * .5).round(); }
    final tax = (sub * .05).round();
    lines.add({'label': 'GST 5%', 'amount': tax});
    return {'categoryId': id, 'name': name, 'tagline': tag, 'seats': seats, 'icon': icon, 'total': sub + tax, 'lines': lines, 'km': km, 'minutes': minutes,
      'band': {'min': (official * .5 * 1.05).ceil(), 'max': (official * 1.5 * 1.05).floor()}, 'etaMin': 2 + _rnd.nextInt(6), 'subtotal': sub, 'captainEarning': (sub * .82).round()};
  }

  String _route(Place a, Place b) {
    // L-shaped path along the sector grid, which is how tricity roads actually run
    final mid = (lat: a.lat, lng: b.lng);
    final pts = <({double lat, double lng})>[];
    for (var i = 0; i <= 10; i++) { pts.add((lat: a.lat + (mid.lat - a.lat) * i / 10, lng: a.lng + (mid.lng - a.lng) * i / 10)); }
    for (var i = 1; i <= 10; i++) { pts.add((lat: mid.lat + (b.lat - mid.lat) * i / 10, lng: mid.lng + (b.lng - mid.lng) * i / 10)); }
    return encodePolyline(pts);
  }

  @override
  Future<QuoteResult> quote({required String service, required Place pickup, Place? drop, String? rentalPackage, String? trip, int days = 1, DateTime? scheduledAt}) async {
    await Future<void>.delayed(const Duration(milliseconds: 450));
    if (service == 'rental') {
      const pk = {'1h10': (1, 10, {'auto': 199, 'mini': 299, 'sedan': 349, 'xl': 449}), '2h20': (2, 20, {'auto': 379, 'mini': 549, 'sedan': 649, 'xl': 849}),
        '4h40': (4, 40, {'mini': 999, 'sedan': 1199, 'xl': 1599}), '8h80': (8, 80, {'mini': 1799, 'sedan': 1999, 'xl': 2699})};
      final p = pk[rentalPackage] ?? pk['1h10']!;
      final opts = [
        for (final c in _cats) if (p.$3.containsKey(c.$1)) {
          'categoryId': c.$1, 'name': c.$2, 'tagline': '${p.$1} hr · ${p.$2} km included', 'seats': c.$4, 'icon': c.$5, 'km': p.$2, 'minutes': p.$1 * 60, 'etaMin': 4,
          'total': (p.$3[c.$1]! * 1.05).round(),
          'lines': [{'label': '${p.$1} hr / ${p.$2} km package', 'amount': p.$3[c.$1]}, {'label': 'GST 5%', 'amount': (p.$3[c.$1]! * .05).round()}],
        }
      ];
      return QuoteResult.fromMap({'route': {'km': p.$2, 'minutes': p.$1 * 60}, 'options': opts, 'nameYourFare': false, 'surge': 1});
    }
    if (drop == null) throw AppException('Choose a drop location.');
    final km = double.parse((_km(pickup.lat, pickup.lng, drop.lat, drop.lng) * 1.3).toStringAsFixed(1));
    final minutes = math.max(4, (km / 22 * 60).round());
    final opts = [for (final c in _cats) if (km <= c.$13) _quoteOne(c, km, minutes)]..sort((a, b) => (a['total'] as int).compareTo(b['total'] as int));
    if (service == 'outstation') {
      final round = trip == 'round';
      final billKm = round ? math.max(km * 2, 250.0 * days) : math.max(km, 130.0);
      for (final o in opts) {
        final rate = o['categoryId'] == 'xl' ? 15 : o['categoryId'] == 'sedan' ? 12 : 11;
        final da = 300 * (round ? days : 1);
        final sub = (billKm * rate).round() + da;
        o['lines'] = [{'label': '${billKm.round()} km x ₹$rate', 'amount': (billKm * rate).round()}, {'label': 'Driver allowance', 'amount': da}, {'label': 'GST 5%', 'amount': (sub * .05).round()}, {'label': 'Tolls, parking, state tax', 'amount': 0}];
        o['total'] = (sub * 1.05).round();
        o['tagline'] = round ? 'Round trip · $days day${days > 1 ? 's' : ''}' : 'One way';
      }
      opts.removeWhere((o) => !['mini', 'sedan', 'xl'].contains(o['categoryId']));
    }
    return QuoteResult.fromMap({'route': {'km': km, 'minutes': minutes, 'polyline': _route(pickup, drop)}, 'options': opts, 'nameYourFare': service == 'city', 'surge': 1});
  }

  @override
  Future<String> createBooking({required String service, required Place pickup, Place? drop, required String categoryId, required String paymentMethod, int? offeredFare, String? couponCode,
      bool safeHer = false, List<Map<String, String>> shareContacts = const [], String? rentalPackage, String? trip, int days = 1, DateTime? scheduledAt, Map<String, String>? bookFor}) async {
    final q = await quote(service: service, pickup: pickup, drop: drop, rentalPackage: rentalPackage, trip: trip, days: days);
    final opt = q.options.firstWhere((o) => o.categoryId == categoryId);
    final id = 'BR${DateTime.now().millisecondsSinceEpoch.toString().substring(5, 11)}-DEMO';
    _bookings[id] = {
      'id': id, 'service': service, 'categoryId': categoryId, 'status': scheduledAt != null && scheduledAt.isAfter(DateTime.now().add(const Duration(minutes: 15))) ? 'scheduled' : 'searching', 'riderId': _user?.uid ?? 'demo-rider', 'riderName': _rider?['name'] ?? 'Rider', 'riderPhone': _user?.phone ?? '',
      'pickup': pickup.toMap(), 'drop': drop?.toMap(), 'route': {'km': q.km, 'minutes': q.minutes, 'polyline': q.polyline}, if (scheduledAt != null) 'scheduledAt': scheduledAt.millisecondsSinceEpoch,
      'quote': {'total': opt.total, 'lines': [for (final l in opt.lines) {'label': l.label, 'amount': l.amount}], 'captainEarning': (opt.total * .8).round()},
      if (offeredFare != null) 'offeredFare': offeredFare, 'payment': {'method': paymentMethod, 'status': 'pending'}, 'safeHer': safeHer, 'createdAt': DateTime.now().millisecondsSinceEpoch,
    };
    _bookingC.add(null);
    if (_bookings[id]!['status'] == 'searching') _simulateRide(id, offeredFare != null);
    return id;
  }

  static const _demoCaptains = [
    ('cap1', 'Gurpreet Singh', 4.9, 'PB65 AK 2231', 'Bajaj RE', 'Green-yellow'),
    ('cap2', 'Ramesh Kumar', 4.7, 'CH01 TA 4410', 'Piaggio Ape', 'Green'),
    ('cap3', 'Simran Kaur', 4.95, 'CH04 E 7781', 'Maruti Dzire', 'White'),
  ];

  void _assign(String id, (String, String, double, String, String, String) c, {int? fare}) {
    final b = _bookings[id]!;
    b['status'] = 'accepted';
    b['captainId'] = c.$1;
    if (fare != null) b['agreedFare'] = fare;
    b['captain'] = {'name': c.$2, 'phone': '+919800000000', 'rating': c.$3, 'vehicle': {'regNo': c.$4, 'model': c.$5, 'color': c.$6}};
    b['pin'] = '${1000 + _rnd.nextInt(9000)}';
    final p = Place.fromMap(b['pickup'] as Map);
    _live[id] = LivePoint(p.lat + .012, p.lng - .01, 140, DateTime.now(), status: 'accepted');
    _bookingC.add(null); _liveC.add(null);
  }

  void _simulateRide(String id, bool negotiate) async {
    await Future<void>.delayed(const Duration(seconds: 3));
    final b = _bookings[id];
    if (b == null || b['status'] != 'searching') return;
    if (negotiate) {
      final f = b['offeredFare'] as int;
      b['status'] = 'negotiating';
      b['counters'] = {
        'cap1': {'fare': f, 'etaMin': 3, 'name': 'Gurpreet Singh', 'rating': 4.9, 'vehicle': 'Bajaj RE · PB65 AK 2231'},
        'cap2': {'fare': f + 15, 'etaMin': 2, 'name': 'Ramesh Kumar', 'rating': 4.7, 'vehicle': 'Piaggio Ape · CH01 TA 4410'},
      };
      _bookingC.add(null);
      return; // rider picks a counter
    }
    _assign(id, b['categoryId'] == 'sedan' || b['categoryId'] == 'mini' || b['categoryId'] == 'xl' ? _demoCaptains[2] : _demoCaptains[0]);
    _drive(id);
  }

  void _drive(String id) async {
    final b = _bookings[id]!;
    final p = Place.fromMap(b['pickup'] as Map);
    var cur = _live[id]!;
    for (var i = 1; i <= 8; i++) {
      await Future<void>.delayed(const Duration(milliseconds: 900));
      if (b['status'] != 'accepted') return;
      cur = LivePoint(cur.lat + (p.lat - cur.lat) / (9 - i), cur.lng + (p.lng - cur.lng) / (9 - i), cur.heading, DateTime.now());
      _live[id] = cur; _liveC.add(null);
    }
    b['status'] = 'arrived'; _bookingC.add(null);
    await Future<void>.delayed(const Duration(seconds: 6));
    if (b['status'] != 'arrived') return;
    b['status'] = 'started'; _bookingC.add(null);
    final poly = (b['route'] as Map)['polyline'] as String?;
    final pts = poly != null ? decodePolyline(poly) : [for (var i = 0; i < 12; i++) (lat: p.lat + .006 * math.sin(i / 2), lng: p.lng + .006 * math.cos(i / 2))];
    for (final pt in pts) {
      await Future<void>.delayed(const Duration(milliseconds: 700));
      if (b['status'] != 'started') return;
      _live[id] = LivePoint(pt.lat, pt.lng, 0, DateTime.now()); _liveC.add(null);
    }
    b['status'] = 'completed';
    b['final'] = {'fare': b['agreedFare'] ?? b['offeredFare'] ?? (b['quote'] as Map)['total'], 'lines': (b['quote'] as Map)['lines']};
    _bookingC.add(null);
  }

  @override
  Stream<Booking?> booking(String id) => _seeded(_bookingC.stream, () => _bookings[id] == null ? null : Booking(_bookings[id]!));
  @override
  Stream<Booking?> riderActiveBooking() => _seeded(_bookingC.stream, () {
        final a = _bookings.values.where((b) => Booking(b).isActive).toList();
        return a.isEmpty ? null : Booking(a.last);
      });
  @override
  Stream<List<Booking>> riderHistory() => _seeded(_bookingC.stream, () => [
        for (final b in _bookings.values.toList().reversed) Booking(b),
        Booking({'id': 'BR261201-K7QP', 'status': 'completed', 'categoryId': 'auto', 'pickup': tricityPlaces[2].toMap(), 'drop': tricityPlaces[3].toMap(), 'route': {'km': 6.1, 'minutes': 17}, 'final': {'fare': 98}, 'createdAt': DateTime.now().subtract(const Duration(days: 5)).millisecondsSinceEpoch, 'payment': {'method': 'upi_direct', 'status': 'paid'}}),
        Booking({'id': 'BR261124-M3TX', 'status': 'completed', 'categoryId': 'mini', 'pickup': tricityPlaces[0].toMap(), 'drop': tricityPlaces[5].toMap(), 'route': {'km': 7.8, 'minutes': 21}, 'final': {'fare': 172}, 'createdAt': DateTime.now().subtract(const Duration(days: 12)).millisecondsSinceEpoch, 'payment': {'method': 'online', 'status': 'paid'}}),
      ]);
  @override
  Stream<LivePoint?> liveTrip(String id) => _seeded(_liveC.stream, () => _live[id]);
  @override
  Future<String?> ridePin(String id) async => _bookings[id]?['pin'] as String?;
  @override
  Future<int> cancelByRider(String id, String reason) async { _bookings[id]?['status'] = 'cancelled'; _bookingC.add(null); return 0; }
  @override
  Future<void> acceptCounter(String id, String captainId) async {
    final c = _demoCaptains.firstWhere((x) => x.$1 == captainId);
    _assign(id, c, fare: ((_bookings[id]!['counters'] as Map)[captainId] as Map)['fare'] as int);
    _drive(id);
  }
  @override
  Future<void> rate(String id, int stars, List<String> tags, String? comment) async { _bookings[id]?[asCaptain ? 'ratingByCaptain' : 'ratingByRider'] = {'stars': stars}; _bookingC.add(null); }
  @override
  Future<({String url, String text})> shareLink(String id) async => (url: 'https://brodrive.in/ride/?s=demo', text: 'Track my BroDrive ride live: https://brodrive.in/ride/?s=demo');
  @override
  Future<SosResult> sos({String? bookingId, required double lat, required double lng}) async {
    if (bookingId != null) { _bookings[bookingId]?['sosOpen'] = true; _bookingC.add(null); }
    return SosResult('demo-incident', '112', '+916202123608', 'https://brodrive.in/ride/?s=demo');
  }
  @override
  Future<void> safetyReply(String id, bool ok) async {}
  @override
  Future<Map<String, dynamic>> paymentOrder({required String purpose, String? bookingId, int? amount}) async => {'demo': true};

  // ---- captain
  @override
  Future<CaptainState> captainState() async {
    final st = _captain['status'] as String;
    final cat = (_captain['vehicle'] as Map?)?['categoryId'] as String? ?? 'auto';
    final req = const {'bike': ['photo', 'aadhaarFront', 'aadhaarBack', 'licenceFront', 'licenceBack', 'rc', 'insurance', 'puc', 'vehiclePhotoFront'],
      'auto': ['photo', 'aadhaarFront', 'aadhaarBack', 'licenceFront', 'licenceBack', 'rc', 'insurance', 'permit', 'puc', 'fitness', 'vehiclePhotoFront']}[cat] ??
        ['photo', 'aadhaarFront', 'aadhaarBack', 'pan', 'licenceFront', 'licenceBack', 'rc', 'insurance', 'permit', 'puc', 'fitness', 'policeVerification', 'vehiclePhotoFront', 'vehiclePhotoBack'];
    final missing = <String>[
      if (_captain['name'] == null) 'Name', if (_captain['licence'] == null) 'Driving licence details', if (_captain['vehicle'] == null) 'Vehicle details',
      if (_captain['bank'] == null) 'UPI ID or bank account for payouts', for (final d in req) if (!_docs.containsKey(d)) 'Upload: $d',
    ];
    return CaptainState(status: st, missing: missing, required: req, docs: {for (final e in _docs.entries) e.key: (status: e.value, reason: null)}, reviewNotes: null);
  }
  @override
  Stream<Map<String, dynamic>?> captainProfile() async* { yield _captain; yield* _captainC.stream; }
  @override
  Future<void> captainSave(Map<String, dynamic> data) async {
    final p = data['profile'] as Map<String, dynamic>?;
    _captain = {..._captain, ...?p, for (final k in ['licence', 'kyc', 'vehicle', 'bank']) if (data[k] != null) k: data[k]};
    if (_captain['status'] == 'new') _captain['status'] = 'draft';
    _captainC.add(_captain);
  }
  @override
  Future<void> uploadDoc(String key, Uint8List bytes, String contentType) async { await Future<void>.delayed(const Duration(milliseconds: 700)); _docs[key] = 'pending'; }
  @override
  Future<List<String>> captainSubmit() async {
    final s = await captainState();
    if (s.missing.isNotEmpty) return s.missing;
    _captain['status'] = 'submitted'; _captainC.add(_captain);
    // Demo: our "team" approves after a few seconds
    Timer(const Duration(seconds: 6), () { _captain['status'] = 'approved'; for (final k in _docs.keys) { _docs[k] = 'approved'; } _captainC.add(_captain); });
    return [];
  }
  /// Demo only: skip the forms with a filled-in sample profile.
  void fillSampleCaptain() {
    _captain = {
      'status': 'approved', 'name': 'Gurpreet Singh', 'phone': '+919876543210', 'rating': 4.9, 'trips': 1284, 'balance': 1840,
      'vehicle': {'categoryId': 'auto', 'regNo': 'CH01TA4410', 'make': 'Bajaj', 'model': 'RE Compact', 'year': 2022, 'color': 'Green-yellow', 'fuel': 'CNG', 'permitNumber': 'CH/AUTO/2022/0412'},
      'licence': {'number': 'PB6520190012345', 'expiry': '2034-03-17'}, 'bank': {'upiId': 'gurpreet@okaxis'},
    };
    // Two finished trips today so Trips matches the "2 trips" on the home card.
    final now = DateTime.now();
    for (final (id, from, to, km, min, fare, pay, h) in [
      ('BR261206-A1B2', 2, 1, 4.1, 13, 142, 'online', 1),
      ('BR261206-C3D4', 0, 3, 3.6, 11, 96, 'cash', 2),
    ]) {
      _bookings[id] = {
        'id': id, 'service': 'city', 'categoryId': 'auto', 'status': 'completed', 'captainId': 'demo-captain', 'riderName': h == 1 ? 'Simran' : 'Arjun',
        'pickup': tricityPlaces[from].toMap(), 'drop': tricityPlaces[to].toMap(), 'route': {'km': km, 'minutes': min},
        'final': {'fare': fare, 'captainEarning': (fare * .8).floor()}, 'payment': {'method': pay, 'status': 'paid'}, 'rating': {'byRider': 5},
        'createdAt': now.subtract(Duration(hours: h)).millisecondsSinceEpoch,
      };
    }
    _bookingC.add(null);
    _ledger.addAll([
      LedgerEntry('earning', 142, DateTime.now().subtract(const Duration(hours: 1)), 'BR261206-A1B2'),
      LedgerEntry('commission', -18, DateTime.now().subtract(const Duration(hours: 2)), 'BR261206-C3D4'),
      LedgerEntry('earning', 96, DateTime.now().subtract(const Duration(hours: 3)), 'BR261206-E5F6'),
      LedgerEntry('payout', -1500, DateTime.now().subtract(const Duration(days: 1)), null),
    ]);
    _captainC.add(_captain);
  }
  @override
  Future<void> goOnline(bool online, {double? lat, double? lng}) async {
    _captain['online'] = online;
    _offerTimer?.cancel();
    if (online) {
      Timer(const Duration(seconds: 3), _makeOffer);
      _offerTimer = Timer.periodic(const Duration(seconds: 30), (_) => _makeOffer());
    } else {
      _offers.clear(); _offersC.add([]);
    }
    _captainC.add(_captain);
  }
  void _makeOffer() {
    if (_captain['online'] != true || _bookings.values.any((b) => b['captainId'] == 'demo-captain' && Booking(b).isActive)) return;
    final from = tricityPlaces[_rnd.nextInt(5)], to = tricityPlaces[5 + _rnd.nextInt(7)];
    final km = double.parse((_km(from.lat, from.lng, to.lat, to.lng) * 1.3).toStringAsFixed(1));
    final q = _quoteOne(_cats[2], km, math.max(4, (km / 22 * 60).round()));
    final id = 'BR${DateTime.now().millisecondsSinceEpoch.toString().substring(5, 11)}-OFFR';
    _bookings[id] = {'id': id, 'service': 'city', 'categoryId': 'auto', 'status': 'searching', 'riderId': 'r1', 'riderName': ['Ananya', 'Rohit', 'Neha', 'Arjun'][_rnd.nextInt(4)],
      'riderPhone': '+919811100000', 'pickup': from.toMap(), 'drop': to.toMap(), 'route': {'km': km, 'minutes': q['minutes'], 'polyline': _route(from, to)},
      'quote': {'total': q['total'], 'lines': q['lines'], 'captainEarning': q['captainEarning']}, 'payment': {'method': ['cash', 'upi_direct', 'online'][_rnd.nextInt(3)], 'status': 'pending'},
      'createdAt': DateTime.now().millisecondsSinceEpoch, 'pin': '4719'};
    _offers..clear()..add(RideOffer({'bookingId': id, 'pickup': from.toMap(), 'drop': to.toMap(), 'km': km, 'minutes': q['minutes'], 'pickupKm': 1.2, 'fare': q['total'],
      'captainEarning': q['captainEarning'], 'paymentMethod': _bookings[id]!['payment']['method'], 'riderFirstName': _bookings[id]!['riderName'], 'service': 'city',
      'expiresAt': DateTime.now().add(const Duration(seconds: 25)).millisecondsSinceEpoch}));
    _offersC.add(List.of(_offers));
  }
  @override
  Future<void> pushLocation(double lat, double lng, double heading, double speed, {String? bookingId, double? trackedKm, int? stoppedSince}) async { _captainPos = (lat: lat, lng: lng); }
  @override
  Stream<List<RideOffer>> captainOffers() async* { yield List.of(_offers); yield* _offersC.stream; }
  @override
  Future<String> respondToOffer(String id, String action, {int? fare}) async {
    _offers.removeWhere((o) => o.bookingId == id); _offersC.add(List.of(_offers));
    if (action != 'accept') return action == 'counter' ? 'countered' : 'declined';
    final b = _bookings[id]!;
    b['status'] = 'accepted'; b['captainId'] = 'demo-captain';
    _bookingC.add(null);
    return 'accepted';
  }
  @override
  Stream<Booking?> captainActiveBooking() => _seeded(_bookingC.stream, () {
        final a = _bookings.values.where((b) => b['captainId'] == 'demo-captain' && (Booking(b).isActive || (b['status'] == 'completed' && (b['payment'] as Map)['status'] != 'paid'))).toList();
        return a.isEmpty ? null : Booking(a.last);
      });
  @override
  Stream<List<Booking>> captainHistory() => _seeded(_bookingC.stream, () => [for (final b in _bookings.values.where((b) => b['captainId'] == 'demo-captain').toList().reversed) Booking(b)]);
  @override
  Future<void> arrived(String id, double lat, double lng) async { _bookings[id]!['status'] = 'arrived'; _bookingC.add(null); }
  @override
  Future<void> startTrip(String id, String pin) async {
    if (pin != (_bookings[id]!['pin'] ?? '4719')) throw AppException('Wrong PIN. In demo mode the PIN is 4719.');
    _bookings[id]!['status'] = 'started'; _bookingC.add(null);
  }
  @override
  Future<int> completeTrip(String id, double km, {int tolls = 0, int parking = 0}) async {
    final b = _bookings[id]!;
    final total = ((b['quote'] as Map)['total'] as int) + tolls + parking;
    b['status'] = 'completed'; b['final'] = {'fare': total, 'lines': (b['quote'] as Map)['lines'], 'captainEarning': (b['quote'] as Map)['captainEarning']};
    if ((b['payment'] as Map)['method'] == 'online') (b['payment'] as Map)['status'] = 'paid';
    _ledger.insert(0, LedgerEntry('earning', (b['quote'] as Map)['captainEarning'] as int, DateTime.now(), id));
    _captain['trips'] = (_captain['trips'] as int? ?? 0) + 1;
    _bookingC.add(null); _captainC.add(_captain);
    return total;
  }
  @override
  Future<void> confirmPayment(String id) async { (_bookings[id]!['payment'] as Map)['status'] = 'paid'; _bookingC.add(null); }
  @override
  Future<void> cancelByCaptain(String id, String reason) async { _bookings[id]!['status'] = 'cancelled'; _bookingC.add(null); }
  @override
  Stream<CaptainSummary?> captainSummary() => _seeded(_captainC.stream, () {
        final v = (_captain['vehicle'] as Map?) ?? {};
        final today = _ledger.where((e) => e.type == 'earning' && e.at.day == DateTime.now().day).toList();
        return CaptainSummary(name: '${_captain['name'] ?? 'Captain'}', balance: _captain['balance'] as int? ?? 0, trips: _captain['trips'] as int? ?? 0, rating: (_captain['rating'] as num? ?? 5).toDouble(),
            todayEarning: today.fold(0, (s, e) => s + e.amount), todayTrips: today.length, vehicle: '${v['make'] ?? ''} ${v['model'] ?? ''} · ${v['regNo'] ?? ''}', categoryId: '${v['categoryId'] ?? 'auto'}');
      });
  @override
  Stream<List<LedgerEntry>> ledger() => _seeded(_captainC.stream, () => List.of(_ledger));

  @override
  Future<void> registerDevice(String token) async {}
  @override
  Future<void> createTicket({required String role, required String subject, required String message, String? bookingId}) async => Future<void>.delayed(const Duration(milliseconds: 400));
  @override
  Future<Map<String, dynamic>> appConfig() async => {'supportPhone': '+916202123608', 'emergencyNumber': '112'};

  ({double lat, double lng}) get captainPos => _captainPos;

  static double _km(double a, double b, double c, double d) {
    const r = 6371.0;
    final dLat = (c - a) * math.pi / 180, dLng = (d - b) * math.pi / 180;
    final h = math.pow(math.sin(dLat / 2), 2) + math.cos(a * math.pi / 180) * math.cos(c * math.pi / 180) * math.pow(math.sin(dLng / 2), 2);
    return 2 * r * math.asin(math.sqrt(h));
  }
}
