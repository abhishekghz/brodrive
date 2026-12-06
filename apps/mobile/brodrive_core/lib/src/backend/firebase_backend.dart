import 'dart:async';
import 'dart:typed_data';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_storage/firebase_storage.dart';
import '../models/models.dart';
import 'backend.dart';

/// Production backend. Every state change goes through a Cloud Function (validated server-side);
/// the app only reads Firestore streams and writes its own live location.
class FirebaseBackend implements BroBackend {
  FirebaseBackend() : _fn = FirebaseFunctions.instanceFor(region: 'asia-south1');
  final FirebaseFunctions _fn;
  final _auth = FirebaseAuth.instance;
  final _db = FirebaseFirestore.instance;
  String? _verificationId;
  int? _resendToken;

  @override
  bool get isDemo => false;

  Future<Map<String, dynamic>> _call(String name, [Map<String, dynamic>? data]) async {
    try {
      final r = await _fn.httpsCallable(name, options: HttpsCallableOptions(timeout: const Duration(seconds: 30))).call(data ?? {});
      final d = r.data;
      return d is Map ? Map<String, dynamic>.from(d) : {'value': d};
    } on FirebaseFunctionsException catch (e) {
      throw AppException(e.message ?? 'Something went wrong. Please try again.');
    }
  }

  String get _uid => _auth.currentUser?.uid ?? (throw AppException('Please sign in.'));

  // ---- auth
  @override
  Stream<BroUser?> authState() => _auth.authStateChanges().map((u) => u == null ? null : BroUser(u.uid, u.phoneNumber ?? ''));
  @override
  BroUser? get currentUser => _auth.currentUser == null ? null : BroUser(_auth.currentUser!.uid, _auth.currentUser!.phoneNumber ?? '');
  @override
  Future<void> sendOtp(String phone) async {
    final done = Completer<void>();
    await _auth.verifyPhoneNumber(
      phoneNumber: phone, forceResendingToken: _resendToken, timeout: const Duration(seconds: 60),
      verificationCompleted: (cred) async { await _auth.signInWithCredential(cred); if (!done.isCompleted) done.complete(); },
      verificationFailed: (e) { if (!done.isCompleted) done.completeError(AppException(e.message ?? 'Could not send OTP.')); },
      codeSent: (id, token) { _verificationId = id; _resendToken = token; if (!done.isCompleted) done.complete(); },
      codeAutoRetrievalTimeout: (id) => _verificationId = id,
    );
    return done.future;
  }
  @override
  Future<void> verifyOtp(String code) async {
    if (_verificationId == null) throw AppException('Request a new OTP.');
    try {
      await _auth.signInWithCredential(PhoneAuthProvider.credential(verificationId: _verificationId!, smsCode: code));
    } on FirebaseAuthException catch (e) {
      throw AppException(e.code == 'invalid-verification-code' ? 'Wrong OTP. Please check and try again.' : (e.message ?? 'Sign-in failed.'));
    }
  }
  @override
  Future<void> signOut() => _auth.signOut();
  @override
  Future<void> deleteAccount() async {
    await _call('deleteAccount');
    await _auth.signOut();
  }

  // ---- maps
  @override
  Future<List<Place>> searchPlaces(String q, {double? lat, double? lng}) async {
    final r = await _fn.httpsCallable('placesAutocomplete').call({'q': q, if (lat != null) 'lat': lat, if (lng != null) 'lng': lng});
    return [for (final p in (r.data as List)) if ((p as Map)['lat'] != null) Place.fromMap(p)];
  }
  @override
  Future<Place> reverseGeocode(double lat, double lng) async {
    final r = await _call('reverseGeocode', {'lat': lat, 'lng': lng});
    return Place(lat: lat, lng: lng, address: '${r['address']}', name: r['name'] as String?);
  }

  // ---- rider
  @override
  Stream<Map<String, dynamic>?> riderProfile() => _db.doc('riders/$_uid').snapshots().map((s) => s.data());
  @override
  Future<void> saveRiderProfile(Map<String, dynamic> data) async {
    final ref = _db.doc('riders/$_uid');
    final s = await ref.get();
    if (s.exists) {
      await ref.update(data);
    } else {
      await ref.set({...data, 'phone': _auth.currentUser?.phoneNumber ?? '', 'createdAt': DateTime.now().millisecondsSinceEpoch});
    }
  }
  @override
  Future<QuoteResult> quote({required String service, required Place pickup, Place? drop, String? rentalPackage, String? trip, int days = 1, DateTime? scheduledAt}) async =>
      QuoteResult.fromMap(await _call('quoteFares', {
        'service': service, 'pickup': pickup.toMap(), 'drop': drop?.toMap(), if (rentalPackage != null) 'rentalPackage': rentalPackage,
        if (trip != null) 'outstation': {'trip': trip, 'days': days}, 'scheduledAt': scheduledAt?.millisecondsSinceEpoch,
      }));
  @override
  Future<String> createBooking({required String service, required Place pickup, Place? drop, required String categoryId, required String paymentMethod, int? offeredFare, String? couponCode,
      bool safeHer = false, List<Map<String, String>> shareContacts = const [], String? rentalPackage, String? trip, int days = 1, DateTime? scheduledAt, Map<String, String>? bookFor}) async {
    final r = await _call('createBooking', {
      'service': service, 'pickup': pickup.toMap(), 'drop': drop?.toMap(), 'categoryId': categoryId, 'paymentMethod': paymentMethod,
      if (offeredFare != null) 'offeredFare': offeredFare, if (couponCode != null && couponCode.isNotEmpty) 'couponCode': couponCode,
      'safeHer': safeHer, 'shareContacts': shareContacts, if (rentalPackage != null) 'rentalPackage': rentalPackage,
      if (trip != null) 'outstation': {'trip': trip, 'days': days}, 'scheduledAt': scheduledAt?.millisecondsSinceEpoch, if (bookFor != null) 'bookFor': bookFor,
    });
    return '${r['bookingId']}';
  }
  @override
  Stream<Booking?> booking(String id) => _db.doc('bookings/$id').snapshots().map((s) => s.exists ? Booking(s.data()!) : null);
  static const _active = ['scheduled', 'searching', 'negotiating', 'accepted', 'arrived', 'started'];
  @override
  Stream<Booking?> riderActiveBooking() => _db.collection('bookings').where('riderId', isEqualTo: _uid).where('status', whereIn: _active).limit(1)
      .snapshots().map((q) => q.docs.isEmpty ? null : Booking(q.docs.first.data()));
  @override
  Stream<List<Booking>> riderHistory() => _db.collection('bookings').where('riderId', isEqualTo: _uid).orderBy('createdAt', descending: true).limit(50)
      .snapshots().map((q) => [for (final d in q.docs) Booking(d.data())]);
  @override
  Stream<LivePoint?> liveTrip(String id) => _db.doc('liveTrips/$id').snapshots().map((s) => s.exists && s.data()?['lat'] != null ? LivePoint.fromMap(s.data()!) : null);
  @override
  Future<String?> ridePin(String id) async => (await _db.doc('bookings/$id/private/otp').get()).data()?['otp'] as String?;
  @override
  Future<int> cancelByRider(String id, String reason) async => ((await _call('cancelByRider', {'bookingId': id, 'reason': reason}))['fee'] as num?)?.toInt() ?? 0;
  @override
  Future<void> acceptCounter(String id, String captainId) => _call('acceptCounter', {'bookingId': id, 'captainId': captainId});
  @override
  Future<void> rate(String id, int stars, List<String> tags, String? comment) => _call('rateTrip', {'bookingId': id, 'stars': stars, 'tags': tags, if (comment != null && comment.isNotEmpty) 'comment': comment});
  @override
  Future<({String url, String text})> shareLink(String id) async { final r = await _call('createShareLink', {'bookingId': id}); return (url: '${r['url']}', text: '${r['text']}'); }
  @override
  Future<SosResult> sos({String? bookingId, required double lat, required double lng}) async {
    final r = await _call('triggerSOS', {if (bookingId != null) 'bookingId': bookingId, 'location': {'lat': lat, 'lng': lng}});
    return SosResult('${r['incidentId']}', '${r['emergencyNumber']}', '${r['supportPhone']}', '${r['link']}');
  }
  @override
  Future<void> safetyReply(String id, bool ok) => _call('safetyCheckReply', {'bookingId': id, 'ok': ok});
  @override
  Future<Map<String, dynamic>> paymentOrder({required String purpose, String? bookingId, int? amount}) =>
      _call('createPaymentOrder', {'purpose': purpose, if (bookingId != null) 'bookingId': bookingId, if (amount != null) 'amount': amount});

  // ---- captain
  @override
  Future<CaptainState> captainState() async => CaptainState.fromMap(await _call('captainStatus'));
  @override
  Stream<Map<String, dynamic>?> captainProfile() => _db.doc('captains/$_uid').snapshots().map((s) => s.data());
  @override
  Future<void> captainSave(Map<String, dynamic> data) => _call('captainSave', data);
  @override
  Future<void> uploadDoc(String key, Uint8List bytes, String contentType) async {
    final ext = contentType == 'application/pdf' ? 'pdf' : 'jpg';
    final path = 'captains/$_uid/docs/$key.$ext';
    await FirebaseStorage.instance.ref(path).putData(bytes, SettableMetadata(contentType: contentType));
    await _call('captainDocUploaded', {'docKey': key, 'path': path});
  }
  @override
  Future<List<String>> captainSubmit() async => [for (final x in ((await _call('captainSubmit'))['missing'] as List? ?? [])) '$x'];
  @override
  Future<void> goOnline(bool online, {double? lat, double? lng}) => _call('captainGoOnline', {'online': online, if (lat != null) 'lat': lat, if (lng != null) 'lng': lng});
  @override
  Future<void> pushLocation(double lat, double lng, double heading, double speed, {String? bookingId, double? trackedKm, int? stoppedSince}) async {
    final now = DateTime.now().millisecondsSinceEpoch;
    await _db.doc('captainLocations/$_uid').update({'lat': lat, 'lng': lng, 'geohash': geohash(lat, lng), 'heading': heading, 'speed': speed, 'updatedAt': now});
    if (bookingId != null) {
      await _db.doc('liveTrips/$bookingId').update({'lat': lat, 'lng': lng, 'heading': heading, 'speed': speed, 'updatedAt': now,
        if (trackedKm != null) 'trackedKm': trackedKm, 'stoppedSince': stoppedSince});
    }
  }
  @override
  Stream<List<RideOffer>> captainOffers() => _db.collection('offers').where('captainId', isEqualTo: _uid).where('status', isEqualTo: 'pending')
      .snapshots().map((q) => [for (final d in q.docs) RideOffer(d.data())].where((o) => o.expiresAt.isAfter(DateTime.now())).toList());
  @override
  Future<String> respondToOffer(String id, String action, {int? fare}) async => '${(await _call('respondToOffer', {'bookingId': id, 'action': action, if (fare != null) 'fare': fare}))['status']}';
  @override
  Stream<Booking?> captainActiveBooking() => _db.collection('bookings').where('captainId', isEqualTo: _uid).where('status', whereIn: ['accepted', 'arrived', 'started', 'completed']).orderBy('createdAt', descending: true).limit(1)
      .snapshots().map((q) {
        if (q.docs.isEmpty) return null;
        final b = Booking(q.docs.first.data());
        // keep a completed trip on screen until cash is confirmed and the captain has rated
        return b.status != 'completed' || b.paymentStatus != 'paid' ? b : null;
      });
  @override
  Stream<List<Booking>> captainHistory() => _db.collection('bookings').where('captainId', isEqualTo: _uid).orderBy('createdAt', descending: true).limit(50)
      .snapshots().map((q) => [for (final d in q.docs) Booking(d.data())]);
  @override
  Future<void> arrived(String id, double lat, double lng) => _call('captainArrived', {'bookingId': id, 'lat': lat, 'lng': lng});
  @override
  Future<void> startTrip(String id, String pin) => _call('startTrip', {'bookingId': id, 'otp': pin});
  @override
  Future<int> completeTrip(String id, double km, {int tolls = 0, int parking = 0}) async =>
      ((await _call('completeTrip', {'bookingId': id, 'trackedKm': km, 'tolls': tolls, 'parking': parking}))['total'] as num).toInt();
  @override
  Future<void> confirmPayment(String id) => _call('confirmPaymentReceived', {'bookingId': id});
  @override
  Future<void> cancelByCaptain(String id, String reason) => _call('cancelByCaptain', {'bookingId': id, 'reason': reason});
  @override
  Stream<CaptainSummary?> captainSummary() {
    final start = DateTime.now();
    final dayStart = DateTime(start.year, start.month, start.day).millisecondsSinceEpoch;
    return _db.doc('captains/$_uid').snapshots().asyncMap((s) async {
      if (!s.exists) return null;
      final d = s.data()!;
      final trips = await _db.collection('bookings').where('captainId', isEqualTo: _uid).where('completedAt', isGreaterThanOrEqualTo: dayStart).get();
      final earn = trips.docs.fold<int>(0, (s, b) => s + (((b.data()['final'] as Map?)?['captainEarning'] as num?)?.toInt() ?? 0));
      final v = (d['vehicle'] as Map?) ?? {};
      return CaptainSummary(name: '${d['name'] ?? ''}', balance: (d['balance'] as num?)?.toInt() ?? 0, trips: (d['trips'] as num?)?.toInt() ?? 0, rating: (d['rating'] as num?)?.toDouble() ?? 5,
          todayEarning: earn, todayTrips: trips.size, vehicle: '${v['make'] ?? ''} ${v['model'] ?? ''} · ${v['regNo'] ?? ''}', categoryId: '${v['categoryId'] ?? 'auto'}');
    });
  }
  @override
  Stream<List<LedgerEntry>> ledger() => _db.collection('ledger').where('captainId', isEqualTo: _uid).orderBy('at', descending: true).limit(100).snapshots()
      .map((q) => [for (final d in q.docs) LedgerEntry('${d['type']}', (d['amount'] as num).toInt(), DateTime.fromMillisecondsSinceEpoch((d['at'] as num).toInt()), d.data()['bookingId'] as String?)]);

  // ---- shared
  @override
  Future<void> createTicket({required String role, required String subject, required String message, String? bookingId}) async {
    final now = DateTime.now().millisecondsSinceEpoch;
    await _db.collection('tickets').add({
      'uid': _uid, 'role': role, 'subject': subject, 'message': message, 'lastMessage': message, 'status': 'open', 'createdAt': now, 'updatedAt': now,
      if (bookingId != null) 'bookingId': bookingId,
    });
  }
  @override
  Future<void> registerDevice(String token) => _db.doc('users/$_uid/devices/${token.hashCode}').set({'token': token, 'at': DateTime.now().millisecondsSinceEpoch});
  @override
  Future<Map<String, dynamic>> appConfig() async => (await _db.doc('config/app').get()).data() ?? {};
}

/// Geohash (precision 10) matching geofire-common on the server, so dispatch queries find the captain.
String geohash(double lat, double lng, [int precision = 10]) {
  const base32 = '0123456789bcdefghjkmnpqrstuvwxyz';
  var latR = [-90.0, 90.0], lngR = [-180.0, 180.0];
  final sb = StringBuffer();
  var bit = 0, ch = 0, even = true;
  while (sb.length < precision) {
    final r = even ? lngR : latR;
    final v = even ? lng : lat;
    final mid = (r[0] + r[1]) / 2;
    if (v > mid) { ch |= 1 << (4 - bit); r[0] = mid; } else { r[1] = mid; }
    even = !even;
    if (bit < 4) { bit++; } else { sb.write(base32[ch]); bit = 0; ch = 0; }
  }
  return sb.toString();
}
