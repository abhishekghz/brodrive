import 'dart:typed_data';
import '../models/models.dart';

class BroUser {
  BroUser(this.uid, this.phone);
  final String uid, phone;
}

class AppException implements Exception {
  AppException(this.message);
  final String message;
  @override
  String toString() => message;
}

class SosResult {
  SosResult(this.incidentId, this.emergencyNumber, this.supportPhone, this.link);
  final String incidentId, emergencyNumber, supportPhone, link;
}

/// Everything the two apps need from the server. FirebaseBackend talks to Cloud Functions + Firestore;
/// DemoBackend runs fully on the phone with sample captains so the apps can be tried before Firebase is set up.
abstract class BroBackend {
  bool get isDemo;

  // Auth (phone OTP)
  Stream<BroUser?> authState();
  BroUser? get currentUser;
  Future<void> sendOtp(String phone);
  Future<void> verifyOtp(String code);
  Future<void> signOut();
  /// Permanently deletes the signed-in account (profile, documents, sign-in). Signs out when done.
  Future<void> deleteAccount();

  // Maps (Ola via server)
  Future<List<Place>> searchPlaces(String q, {double? lat, double? lng});
  Future<Place> reverseGeocode(double lat, double lng);

  // Rider
  Stream<Map<String, dynamic>?> riderProfile();
  Future<void> saveRiderProfile(Map<String, dynamic> data);
  Future<QuoteResult> quote({required String service, required Place pickup, Place? drop, String? rentalPackage, String? trip, int days = 1, DateTime? scheduledAt});
  Future<String> createBooking({required String service, required Place pickup, Place? drop, required String categoryId, required String paymentMethod,
      int? offeredFare, String? couponCode, bool safeHer = false, List<Map<String, String>> shareContacts = const [], String? rentalPackage, String? trip, int days = 1, DateTime? scheduledAt,
      Map<String, String>? bookFor});
  Stream<Booking?> booking(String id);
  Stream<Booking?> riderActiveBooking();
  Stream<List<Booking>> riderHistory();
  Stream<LivePoint?> liveTrip(String bookingId);
  Future<String?> ridePin(String bookingId);
  Future<int> cancelByRider(String bookingId, String reason);
  Future<void> acceptCounter(String bookingId, String captainId);
  Future<void> rate(String bookingId, int stars, List<String> tags, String? comment);
  Future<({String url, String text})> shareLink(String bookingId);
  Future<SosResult> sos({String? bookingId, required double lat, required double lng});
  Future<void> safetyReply(String bookingId, bool ok);
  Future<Map<String, dynamic>> paymentOrder({required String purpose, String? bookingId, int? amount});

  // Captain
  Future<CaptainState> captainState();
  Stream<Map<String, dynamic>?> captainProfile();
  Future<void> captainSave(Map<String, dynamic> data);
  Future<void> uploadDoc(String docKey, Uint8List bytes, String contentType);
  Future<List<String>> captainSubmit();
  Future<void> goOnline(bool online, {double? lat, double? lng});
  Future<void> pushLocation(double lat, double lng, double heading, double speed, {String? bookingId, double? trackedKm, int? stoppedSince});
  Stream<List<RideOffer>> captainOffers();
  Future<String> respondToOffer(String bookingId, String action, {int? fare});
  Stream<Booking?> captainActiveBooking();
  Stream<List<Booking>> captainHistory();
  Future<void> arrived(String bookingId, double lat, double lng);
  Future<void> startTrip(String bookingId, String pin);
  Future<int> completeTrip(String bookingId, double trackedKm, {int tolls = 0, int parking = 0});
  Future<void> confirmPayment(String bookingId);
  Future<void> cancelByCaptain(String bookingId, String reason);
  Stream<CaptainSummary?> captainSummary();
  Stream<List<LedgerEntry>> ledger();

  // Shared
  Future<void> registerDevice(String token);
  /// Opens a support ticket that the team answers from the admin panel.
  Future<void> createTicket({required String role, required String subject, required String message, String? bookingId});
  Future<Map<String, dynamic>> appConfig();
}
