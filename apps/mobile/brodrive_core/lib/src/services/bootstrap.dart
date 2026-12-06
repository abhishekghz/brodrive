import 'package:firebase_app_check/firebase_app_check.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import '../backend/backend.dart';
import '../backend/demo_backend.dart';
import '../backend/firebase_backend.dart';

/// Picks the backend. Demo mode runs when the app is built with --dart-define=DEMO=true
/// or when no Firebase config was generated yet (flutterfire configure).
class Bootstrap {
  Bootstrap._();
  static const forceDemo = bool.fromEnvironment('DEMO');
  static late BroBackend backend;

  static Future<BroBackend> init({FirebaseOptions? options, bool captain = false}) async {
    if (forceDemo || options == null) return backend = DemoBackend(asCaptain: captain);
    await Firebase.initializeApp(options: options);
    await FirebaseAppCheck.instance.activate(
      providerAndroid: kDebugMode ? const AndroidDebugProvider() : const AndroidPlayIntegrityProvider(),
      providerApple: kDebugMode ? const AppleDebugProvider() : const AppleAppAttestProvider(),
    );
    backend = FirebaseBackend();
    return backend;
  }

  /// Ask for notification permission and register this device for ride/offer pushes.
  static Future<void> registerPush({required List<String> topics}) async {
    if (backend.isDemo) return;
    final m = FirebaseMessaging.instance;
    await m.requestPermission(alert: true, badge: true, sound: true);
    final t = await m.getToken();
    if (t != null) await backend.registerDevice(t);
    m.onTokenRefresh.listen(backend.registerDevice);
    if (!kIsWeb) { for (final x in topics) { await m.subscribeToTopic(x); } }
  }
}
