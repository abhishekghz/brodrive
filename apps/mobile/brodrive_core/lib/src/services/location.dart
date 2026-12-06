import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';
import '../util/places.dart';

/// GPS access. Riders only need "while using the app". Captains on duty use a foreground service with a
/// visible "You are online" notification, so location keeps flowing with the screen off (Play Store policy).
class Loc {
  Loc._();

  static Future<bool> ensurePermission() async {
    if (!await Geolocator.isLocationServiceEnabled()) return false;
    var p = await Geolocator.checkPermission();
    if (p == LocationPermission.denied) p = await Geolocator.requestPermission();
    return p == LocationPermission.whileInUse || p == LocationPermission.always;
  }

  static Future<({double lat, double lng})> current() async {
    try {
      if (!await ensurePermission()) return tricityCenter;
      final p = await Geolocator.getCurrentPosition(locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 8)));
      return (lat: p.latitude, lng: p.longitude);
    } catch (_) {
      return tricityCenter;
    }
  }

  /// Stream for captains on duty.
  static Stream<Position> dutyStream() {
    final LocationSettings s;
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      s = AndroidSettings(
        accuracy: LocationAccuracy.high, distanceFilter: 15, intervalDuration: const Duration(seconds: 5),
        foregroundNotificationConfig: const ForegroundNotificationConfig(
          notificationTitle: 'You are online on BroDrive',
          notificationText: 'Sharing your location to get ride requests. Go offline to stop.',
          enableWakeLock: true, setOngoing: true,
        ),
      );
    } else if (!kIsWeb && defaultTargetPlatform == TargetPlatform.iOS) {
      s = AppleSettings(accuracy: LocationAccuracy.high, distanceFilter: 15, activityType: ActivityType.automotiveNavigation,
          pauseLocationUpdatesAutomatically: false, showBackgroundLocationIndicator: true, allowBackgroundLocationUpdates: true);
    } else {
      s = const LocationSettings(accuracy: LocationAccuracy.high, distanceFilter: 15);
    }
    return Geolocator.getPositionStream(locationSettings: s);
  }

  static double km(double a, double b, double c, double d) => Geolocator.distanceBetween(a, b, c, d) / 1000;
}
