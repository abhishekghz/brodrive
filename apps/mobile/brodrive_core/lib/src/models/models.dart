// Plain data classes mirroring the backend (apps/backend/functions/src/models.ts). Parsed from Firestore maps.

double _d(Object? v) => v is num ? v.toDouble() : double.tryParse('$v') ?? 0;
int _i(Object? v) => v is num ? v.round() : int.tryParse('$v') ?? 0;

class Place {
  const Place({required this.lat, required this.lng, required this.address, this.name, this.placeId});
  final double lat, lng;
  final String address;
  final String? name, placeId;
  String get title => (name?.isNotEmpty ?? false) ? name! : address.split(',').first;
  factory Place.fromMap(Map m) => Place(lat: _d(m['lat']), lng: _d(m['lng']), address: '${m['address'] ?? ''}', name: m['name'] as String?, placeId: m['placeId'] as String?);
  Map<String, dynamic> toMap() => {'lat': lat, 'lng': lng, 'address': address, if (name != null) 'name': name, if (placeId != null) 'placeId': placeId};
}

class FareLine {
  const FareLine(this.label, this.amount, [this.kind]);
  final String label;
  final int amount;
  final String? kind;
  factory FareLine.fromMap(Map m) => FareLine('${m['label']}', _i(m['amount']), m['kind'] as String?);
}

class RideOption {
  RideOption({required this.categoryId, required this.name, required this.tagline, required this.seats, required this.icon, required this.total, required this.lines,
      required this.km, required this.minutes, this.bandMin, this.bandMax, this.surge = 1, this.etaMin});
  final String categoryId, name, tagline, icon;
  final int seats, total;
  final List<FareLine> lines;
  final double km;
  final int minutes;
  final int? bandMin, bandMax, etaMin;
  final double surge;
  factory RideOption.fromMap(Map m) => RideOption(
        categoryId: '${m['categoryId']}', name: '${m['name']}', tagline: '${m['tagline'] ?? ''}', seats: _i(m['seats']), icon: '${m['icon']}',
        total: _i(m['total']), lines: [for (final l in (m['lines'] as List? ?? [])) FareLine.fromMap(l as Map)], km: _d(m['km']), minutes: _i(m['minutes']),
        bandMin: m['band'] == null ? null : _i((m['band'] as Map)['min']), bandMax: m['band'] == null ? null : _i((m['band'] as Map)['max']),
        surge: _d(m['surge'] ?? 1), etaMin: m['etaMin'] == null ? null : _i(m['etaMin']));
}

class QuoteResult {
  QuoteResult({required this.km, required this.minutes, required this.polyline, required this.options, required this.nameYourFare, required this.surge});
  final double km, surge;
  final int minutes;
  final String? polyline;
  final List<RideOption> options;
  final bool nameYourFare;
  factory QuoteResult.fromMap(Map m) => QuoteResult(
        km: _d((m['route'] as Map)['km']), minutes: _i((m['route'] as Map)['minutes']), polyline: (m['route'] as Map)['polyline'] as String?,
        options: [for (final o in (m['options'] as List)) RideOption.fromMap(o as Map)], nameYourFare: m['nameYourFare'] == true, surge: _d(m['surge'] ?? 1));
}

class CaptainCard {
  CaptainCard({required this.name, required this.phone, required this.rating, required this.regNo, required this.model, required this.color, this.photoUrl});
  final String name, phone, regNo, model, color;
  final double rating;
  final String? photoUrl;
  factory CaptainCard.fromMap(Map m) {
    final v = (m['vehicle'] as Map?) ?? {};
    return CaptainCard(name: '${m['name']}', phone: '${m['phone'] ?? ''}', rating: _d(m['rating'] ?? 5), regNo: '${v['regNo'] ?? ''}', model: '${v['model'] ?? ''}', color: '${v['color'] ?? ''}', photoUrl: m['photoUrl'] as String?);
  }
}

class Counter {
  Counter(this.captainId, this.fare, this.etaMin, this.name, this.rating, this.vehicle);
  final String captainId, name, vehicle;
  final int fare, etaMin;
  final double rating;
}

class Booking {
  Booking(this.m);
  final Map<String, dynamic> m;
  String get id => '${m['id']}';
  String get status => '${m['status']}';
  String get service => '${m['service'] ?? 'city'}';
  String get categoryId => '${m['categoryId']}';
  String get riderId => '${m['riderId']}';
  String get riderName => '${m['riderName'] ?? ''}';
  String get riderPhone => '${m['riderPhone'] ?? ''}';
  String? get captainId => m['captainId'] as String?;
  Place get pickup => Place.fromMap(m['pickup'] as Map);
  Place? get drop => m['drop'] == null ? null : Place.fromMap(m['drop'] as Map);
  double get km => _d((m['route'] as Map?)?['km']);
  int get minutes => _i((m['route'] as Map?)?['minutes']);
  String? get polyline => (m['route'] as Map?)?['polyline'] as String?;
  int get quoteTotal => _i((m['quote'] as Map?)?['total']);
  int? get offeredFare => m['offeredFare'] == null ? null : _i(m['offeredFare']);
  int? get agreedFare => m['agreedFare'] == null ? null : _i(m['agreedFare']);
  int get fare => _i((m['final'] as Map?)?['fare'] ?? m['agreedFare'] ?? m['offeredFare'] ?? (m['quote'] as Map?)?['total']);
  int get captainEarning => _i((m['final'] as Map?)?['captainEarning'] ?? (m['quote'] as Map?)?['captainEarning']);
  List<FareLine> get lines => [for (final l in ((m['final'] as Map?)?['lines'] ?? (m['quote'] as Map?)?['lines'] ?? []) as List) FareLine.fromMap(l as Map)];
  String get paymentMethod => '${(m['payment'] as Map?)?['method'] ?? 'cash'}';
  String get paymentStatus => '${(m['payment'] as Map?)?['status'] ?? 'pending'}';
  bool get safeHer => m['safeHer'] == true;
  bool get sosOpen => m['sosOpen'] == true;
  CaptainCard? get captain => m['captain'] == null ? null : CaptainCard.fromMap(m['captain'] as Map);
  List<Counter> get counters => [
        for (final e in ((m['counters'] as Map?) ?? {}).entries)
          Counter('${e.key}', _i((e.value as Map)['fare']), _i((e.value as Map)['etaMin']), '${(e.value as Map)['name']}', _d((e.value as Map)['rating']), '${(e.value as Map)['vehicle']}')
      ]..sort((a, b) => a.fare.compareTo(b.fare));
  DateTime get createdAt => DateTime.fromMillisecondsSinceEpoch(_i(m['createdAt']));
  bool get isActive => const ['scheduled', 'searching', 'negotiating', 'accepted', 'arrived', 'started'].contains(status);
  bool get ratedByRider => m['ratingByRider'] != null;
  bool get ratedByCaptain => m['ratingByCaptain'] != null;
  String? get cancelReason => (m['cancel'] as Map?)?['reason'] as String?;
}

class LivePoint {
  LivePoint(this.lat, this.lng, this.heading, this.at, {this.status});
  final double lat, lng, heading;
  final DateTime at;
  final String? status;
  factory LivePoint.fromMap(Map m) => LivePoint(_d(m['lat']), _d(m['lng']), _d(m['heading']), DateTime.fromMillisecondsSinceEpoch(_i(m['updatedAt'])), status: m['status'] as String?);
}

class RideOffer {
  RideOffer(this.m);
  final Map<String, dynamic> m;
  String get bookingId => '${m['bookingId']}';
  Place get pickup => Place.fromMap(m['pickup'] as Map);
  Place? get drop => m['drop'] == null ? null : Place.fromMap(m['drop'] as Map);
  double get km => _d(m['km']);
  int get minutes => _i(m['minutes']);
  double get pickupKm => _d(m['pickupKm']);
  int get fare => _i(m['fare']);
  int get earning => _i(m['captainEarning']);
  bool get riderOffered => m['riderOffered'] == true;
  String get payment => '${m['paymentMethod']}';
  String get riderFirstName => '${m['riderFirstName'] ?? 'Rider'}';
  String get service => '${m['service'] ?? 'city'}';
  bool get safeHer => m['safeHer'] == true;
  DateTime get expiresAt => DateTime.fromMillisecondsSinceEpoch(_i(m['expiresAt']));
}

class CaptainState {
  CaptainState({required this.status, required this.missing, required this.docs, required this.required, this.reviewNotes});
  final String status; // new | draft | submitted | under_review | approved | rejected | suspended
  final List<String> missing;
  final Map<String, ({String status, String? reason})> docs;
  final List<String> required;
  final String? reviewNotes;
  factory CaptainState.fromMap(Map m) => CaptainState(
        status: '${m['status']}', missing: [for (final x in (m['missing'] as List? ?? [])) '$x'], reviewNotes: m['reviewNotes'] as String?,
        required: [for (final x in (m['required'] as List? ?? [])) '$x'],
        docs: {for (final e in ((m['docs'] as Map?) ?? {}).entries) '${e.key}': (status: '${(e.value as Map)['status']}', reason: (e.value as Map)['reason'] as String?)});
}

class CaptainSummary {
  CaptainSummary({required this.name, required this.balance, required this.trips, required this.rating, required this.todayEarning, required this.todayTrips, required this.vehicle, required this.categoryId});
  final String name, vehicle, categoryId;
  final int balance, trips, todayEarning, todayTrips;
  final double rating;
}

class LedgerEntry {
  LedgerEntry(this.type, this.amount, this.at, this.bookingId);
  final String type;
  final int amount;
  final DateTime at;
  final String? bookingId;
}

/// Labels for document keys shown to captains and staff.
const docLabels = <String, String>{
  'photo': 'Your photo (selfie)',
  'aadhaarFront': 'Aadhaar card, front',
  'aadhaarBack': 'Aadhaar card, back',
  'pan': 'PAN card',
  'licenceFront': 'Driving licence, front',
  'licenceBack': 'Driving licence, back',
  'rc': 'Vehicle RC',
  'insurance': 'Vehicle insurance',
  'permit': 'Permit',
  'puc': 'Pollution (PUC) certificate',
  'fitness': 'Fitness certificate',
  'policeVerification': 'Police verification certificate',
  'vehiclePhotoFront': 'Vehicle photo, front with number plate',
  'vehiclePhotoBack': 'Vehicle photo, back with number plate',
};

const categoryNames = <String, String>{'bike': 'Bike', 'auto': 'Auto', 'erick': 'E-Rickshaw', 'mini': 'Cab Mini', 'sedan': 'Cab Sedan', 'xl': 'Cab XL'};
