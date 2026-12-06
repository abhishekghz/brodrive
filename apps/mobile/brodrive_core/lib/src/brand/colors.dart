import 'package:material_ui/material_ui.dart';

/// BroDrive brand colours.
///
/// Identity: "Sukhna teal + Bougainvillea". Teal from Chandigarh's Sukhna Lake, pink from its
/// Bougainvillea Garden. Chosen to stand apart from every ride app in India:
/// Rapido (yellow/black), Ola (black/lime), Uber (black/white), inDrive (lime/dark), BluSmart (blue),
/// Namma Yatri (yellow), Quick Ride (green).
class BroColors {
  BroColors._();

  // Core
  static const teal = Color(0xFF0F766E);       // primary actions (white text 5.4:1)
  static const tealDeep = Color(0xFF0B4F4A);   // pressed / headers
  static const ink = Color(0xFF062A28);        // darkest brand tone, captain app background
  static const ink2 = Color(0xFF0C3836);       // captain app surface
  static const ink3 = Color(0xFF134845);       // captain app raised surface
  static const mint = Color(0xFF5EEAD4);       // highlights on dark, route line at night
  static const tealSoft = Color(0xFFE3F4F1);   // selected rows, chips
  static const bloom = Color(0xFFE2367A);      // bougainvillea accent: offers, SafeHer, highlights
  static const bloomSoft = Color(0xFFFCE7F0);

  // Neutrals (lean teal)
  static const paper = Color(0xFFF5F8F7);
  static const card = Colors.white;
  static const line = Color(0xFFE1E8E6);
  static const text = Color(0xFF0E1A19);
  static const muted = Color(0xFF5A6B69);
  static const faint = Color(0xFF93A3A1);

  // Status
  static const success = Color(0xFF15803D);
  static const successSoft = Color(0xFFDCF3E3);
  static const warning = Color(0xFFB45309);
  static const warningSoft = Color(0xFFFDF0DC);
  static const sos = Color(0xFFDC2626);
  static const sosSoft = Color(0xFFFDE4E4);

  /// One tint per vehicle type, used for the small icon tiles.
  static const vehicle = <String, Color>{
    'bike': Color(0xFF0F766E),
    'auto': Color(0xFF0E7490),
    'erick': Color(0xFF15803D),
    'mini': Color(0xFF334155),
    'sedan': Color(0xFF1E3A5F),
    'xl': Color(0xFF6B2E55),
  };
}
