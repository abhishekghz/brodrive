import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';
import '../backend/backend.dart';

/// Online payments. The server creates a Razorpay order; the app opens BroDrive's hosted checkout
/// (UPI apps, cards, netbanking, wallets) in the browser. The Razorpay webhook is the only thing that
/// marks money as received, so the app just waits for the booking / ledger to update.
class Pay {
  static const checkoutBase = String.fromEnvironment('PAY_URL', defaultValue: 'https://admin.brodrive.in/pay/');

  /// Returns true when checkout was opened (or simulated in demo mode).
  static Future<bool> start(BroBackend backend, {required String purpose, String? bookingId, int? amount}) async {
    final o = await backend.paymentOrder(purpose: purpose, bookingId: bookingId, amount: amount);
    if (o['demo'] == true) return true;
    final uri = Uri.parse(checkoutBase).replace(queryParameters: {
      'order': '${o['orderId']}', 'key': '${o['keyId']}', 'amount': '${o['amount']}', 'purpose': purpose,
      if (backend.currentUser != null) 'phone': backend.currentUser!.phone,
    });
    return launchUrl(uri, mode: LaunchMode.externalApplication);
  }
}

/// Small helper for showing errors from backend calls.
Future<T?> guard<T>(BuildContext context, Future<T> Function() f) async {
  try {
    return await f();
  } on AppException catch (e) {
    if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
  }
  return null;
}
