import 'package:material_ui/material_ui.dart';
import 'package:google_fonts/google_fonts.dart';
import 'colors.dart';

/// Sora for headings (distinctive, geometric), Manrope for body (very legible at small sizes).
class BroTheme {
  BroTheme._();

  static TextTheme _text(Color ink, Color muted) {
    final body = GoogleFonts.manropeTextTheme();
    TextStyle sora(double s, FontWeight w) => GoogleFonts.sora(fontSize: s, fontWeight: w, color: ink, letterSpacing: -0.4, height: 1.15);
    return body.copyWith(
      displaySmall: sora(30, FontWeight.w700),
      headlineMedium: sora(26, FontWeight.w700),
      headlineSmall: sora(22, FontWeight.w700),
      titleLarge: sora(19, FontWeight.w700),
      titleMedium: GoogleFonts.manrope(fontSize: 16, fontWeight: FontWeight.w700, color: ink),
      titleSmall: GoogleFonts.manrope(fontSize: 14, fontWeight: FontWeight.w700, color: ink),
      bodyLarge: GoogleFonts.manrope(fontSize: 16, fontWeight: FontWeight.w500, color: ink, height: 1.4),
      bodyMedium: GoogleFonts.manrope(fontSize: 14, fontWeight: FontWeight.w500, color: ink, height: 1.4),
      bodySmall: GoogleFonts.manrope(fontSize: 12.5, fontWeight: FontWeight.w500, color: muted, height: 1.35),
      labelLarge: GoogleFonts.manrope(fontSize: 15, fontWeight: FontWeight.w800, letterSpacing: 0.1),
      labelMedium: GoogleFonts.manrope(fontSize: 12.5, fontWeight: FontWeight.w700, color: muted),
    );
  }

  static ThemeData _base({required Brightness b, required Color bg, required Color surface, required Color ink, required Color muted, required Color primary, required Color onPrimary, required Color line}) {
    final scheme = ColorScheme(
      brightness: b, primary: primary, onPrimary: onPrimary, secondary: BroColors.bloom, onSecondary: Colors.white,
      error: BroColors.sos, onError: Colors.white, surface: surface, onSurface: ink,
      surfaceContainerHighest: b == Brightness.light ? BroColors.paper : BroColors.ink3, outline: line, outlineVariant: line,
    );
    final text = _text(ink, muted);
    final shape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(16));
    return ThemeData(
      useMaterial3: true, brightness: b, colorScheme: scheme, scaffoldBackgroundColor: bg, textTheme: text,
      splashFactory: InkSparkle.splashFactory,
      appBarTheme: AppBarTheme(backgroundColor: bg, foregroundColor: ink, elevation: 0, scrolledUnderElevation: 0, centerTitle: false, titleTextStyle: text.titleLarge),
      filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(
        backgroundColor: primary, foregroundColor: onPrimary, minimumSize: const Size.fromHeight(56), shape: shape, textStyle: text.labelLarge,
        disabledBackgroundColor: line, disabledForegroundColor: muted)),
      outlinedButtonTheme: OutlinedButtonThemeData(style: OutlinedButton.styleFrom(
        foregroundColor: ink, minimumSize: const Size.fromHeight(52), shape: shape, side: BorderSide(color: line, width: 1.5), textStyle: text.labelLarge)),
      textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(foregroundColor: b == Brightness.light ? BroColors.teal : BroColors.mint, textStyle: text.labelLarge)),
      inputDecorationTheme: InputDecorationTheme(
        filled: true, fillColor: b == Brightness.light ? Colors.white : BroColors.ink3,
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide(color: line)),
        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide(color: line, width: 1.5)),
        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide(color: primary, width: 2)),
        labelStyle: TextStyle(color: muted), hintStyle: TextStyle(color: muted.withValues(alpha: .8)),
      ),
      cardTheme: CardThemeData(color: surface, elevation: 0, margin: EdgeInsets.zero, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18), side: BorderSide(color: line))),
      dividerTheme: DividerThemeData(color: line, thickness: 1, space: 1),
      bottomSheetTheme: BottomSheetThemeData(backgroundColor: surface, surfaceTintColor: Colors.transparent, showDragHandle: true,
        shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24)))),
      chipTheme: ChipThemeData(shape: const StadiumBorder(), side: BorderSide(color: line), labelStyle: text.labelMedium?.copyWith(color: ink), backgroundColor: surface),
      snackBarTheme: SnackBarThemeData(behavior: SnackBarBehavior.floating, backgroundColor: BroColors.ink, contentTextStyle: text.bodyMedium?.copyWith(color: Colors.white), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
      switchTheme: SwitchThemeData(thumbColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? Colors.white : null),
        trackColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? primary : null)),
      navigationBarTheme: NavigationBarThemeData(backgroundColor: surface, indicatorColor: b == Brightness.light ? BroColors.tealSoft : BroColors.ink3, elevation: 0,
        labelTextStyle: WidgetStatePropertyAll(text.labelMedium)),
    );
  }

  /// Rider app: light, calm, map-first.
  static ThemeData rider() => _base(b: Brightness.light, bg: BroColors.paper, surface: Colors.white, ink: BroColors.text, muted: BroColors.muted,
      primary: BroColors.teal, onPrimary: Colors.white, line: BroColors.line);

  /// Captain app: dark teal, high contrast for a phone on a dashboard mount, easy on the eyes at night.
  static ThemeData captain() => _base(b: Brightness.dark, bg: BroColors.ink, surface: BroColors.ink2, ink: const Color(0xFFEAF5F3), muted: const Color(0xFF9DB8B4),
      primary: BroColors.mint, onPrimary: BroColors.ink, line: const Color(0xFF1E5551));
}
