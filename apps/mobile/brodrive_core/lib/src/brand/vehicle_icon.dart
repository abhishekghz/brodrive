import 'dart:math' as math;
import 'package:material_ui/material_ui.dart';
import 'colors.dart';

/// Flat side-view vehicle drawings, one per ride type. Drawn in code so they stay crisp and on-brand.
class VehicleIcon extends StatelessWidget {
  const VehicleIcon(this.kind, {super.key, this.size = 56, this.color, this.tile = true});
  final String kind; // bike | auto | erick | hatch | sedan | suv (or category ids mini/xl)
  final double size;
  final Color? color;
  final bool tile;
  static String kindFor(String categoryId) => const {'mini': 'hatch', 'xl': 'suv'}[categoryId] ?? categoryId;
  @override
  Widget build(BuildContext context) {
    final k = kindFor(kind);
    final col = color ?? BroColors.vehicle[kind] ?? BroColors.teal;
    final drawing = CustomPaint(size: Size(size, size * .62), painter: _VehiclePainter(k, col));
    if (!tile) return drawing;
    return Container(
      width: size, height: size, alignment: Alignment.center,
      decoration: BoxDecoration(color: col.withValues(alpha: .1), borderRadius: BorderRadius.circular(size * .3)),
      child: SizedBox(width: size * .84, child: FittedBox(child: drawing)),
    );
  }
}

class _VehiclePainter extends CustomPainter {
  _VehiclePainter(this.kind, this.color);
  final String kind;
  final Color color;
  @override
  void paint(Canvas c, Size s) {
    final u = s.width / 100;
    final body = Paint()..color = color;
    final glass = Paint()..color = Colors.white.withValues(alpha: .88);
    final tyre = Paint()..color = const Color(0xFF14201F);
    final hub = Paint()..color = const Color(0xFFCFD8D7);
    void wheel(double x, double y, double r) { c.drawCircle(Offset(x * u, y * u), r * u, tyre); c.drawCircle(Offset(x * u, y * u), r * .42 * u, hub); }
    Path p() => Path();
    switch (kind) {
      case 'bike':
        final f = p()..moveTo(22 * u, 44 * u)..lineTo(40 * u, 30 * u)..lineTo(62 * u, 30 * u)..lineTo(74 * u, 44 * u)..close();
        c.drawPath(f, body);
        c.drawRRect(RRect.fromLTRBR(38 * u, 24 * u, 60 * u, 30 * u, Radius.circular(3 * u)), Paint()..color = const Color(0xFF14201F));
        c.drawLine(Offset(70 * u, 30 * u), Offset(78 * u, 16 * u), Paint()..color = color..strokeWidth = 4 * u..strokeCap = StrokeCap.round);
        c.drawLine(Offset(74 * u, 16 * u), Offset(84 * u, 14 * u), Paint()..color = const Color(0xFF14201F)..strokeWidth = 3.5 * u..strokeCap = StrokeCap.round);
        wheel(22, 46, 13); wheel(80, 46, 13);
      case 'auto':
        final shell = p()..moveTo(18 * u, 48 * u)..lineTo(18 * u, 22 * u)..quadraticBezierTo(20 * u, 6 * u, 46 * u, 6 * u)..lineTo(70 * u, 6 * u)
          ..quadraticBezierTo(90 * u, 8 * u, 92 * u, 30 * u)..lineTo(92 * u, 48 * u)..close();
        c.drawPath(shell, body);
        c.drawRRect(RRect.fromLTRBR(26 * u, 14 * u, 50 * u, 32 * u, Radius.circular(4 * u)), glass);
        c.drawRRect(RRect.fromLTRBR(66 * u, 14 * u, 86 * u, 32 * u, Radius.circular(4 * u)), glass);
        c.drawRect(Rect.fromLTWH(18 * u, 36 * u, 74 * u, 4 * u), Paint()..color = BroColors.bloom.withValues(alpha: .9));
        wheel(30, 50, 10); wheel(82, 50, 10);
      case 'erick':
        c.drawRRect(RRect.fromLTRBR(14 * u, 6 * u, 92 * u, 12 * u, Radius.circular(3 * u)), body);
        for (final x in [18.0, 52.0, 86.0]) { c.drawRect(Rect.fromLTWH(x * u, 10 * u, 3 * u, 26 * u), body); }
        c.drawRRect(RRect.fromLTRBR(14 * u, 32 * u, 92 * u, 46 * u, Radius.circular(5 * u)), body);
        c.drawRRect(RRect.fromLTRBR(24 * u, 22 * u, 48 * u, 32 * u, Radius.circular(3 * u)), glass);
        c.drawCircle(Offset(70 * u, 20 * u), 6 * u, Paint()..color = const Color(0xFFFACC15)); // solar/charge badge
        c.drawPath(p()..moveTo(70 * u, 15 * u)..lineTo(67 * u, 21 * u)..lineTo(71 * u, 21 * u)..lineTo(69 * u, 26 * u)..lineTo(74 * u, 19 * u)..lineTo(70 * u, 19 * u)..close(), Paint()..color = color);
        wheel(28, 48, 9); wheel(80, 48, 9);
      default:
        final tall = kind == 'suv';
        final roof = tall ? 8.0 : 14.0;
        final tail = kind == 'sedan' ? 6.0 : 10.0;
        final shell = p()
          ..moveTo(tail * u, 44 * u)..lineTo(tail * u, 30 * u)..quadraticBezierTo((tail + 2) * u, 24 * u, 14 * u, 24 * u)
          ..lineTo(24 * u, (roof + 2) * u)..quadraticBezierTo(28 * u, roof * u, 36 * u, roof * u)..lineTo(62 * u, roof * u)
          ..quadraticBezierTo(70 * u, roof * u, 76 * u, 24 * u)..lineTo(90 * u, 27 * u)..quadraticBezierTo(97 * u, 29 * u, 97 * u, 36 * u)..lineTo(97 * u, 44 * u)..close();
        c.drawPath(shell, body);
        final win = p()..moveTo(27 * u, 24 * u)..lineTo(33 * u, (roof + 5) * u)..lineTo(47 * u, (roof + 5) * u)..lineTo(47 * u, 24 * u)..close();
        final win2 = p()..moveTo(51 * u, 24 * u)..lineTo(51 * u, (roof + 5) * u)..lineTo(62 * u, (roof + 5) * u)..lineTo(70 * u, 24 * u)..close();
        c.drawPath(win, glass); c.drawPath(win2, glass);
        c.drawRRect(RRect.fromLTRBR(90 * u, 30 * u, 96 * u, 34 * u, Radius.circular(2 * u)), Paint()..color = const Color(0xFFFFF1C2));
        wheel(26, 45, 10.5); wheel(78, 45, 10.5);
    }
  }
  @override
  bool shouldRepaint(covariant _VehiclePainter o) => o.kind != kind || o.color != color;
}

/// Small top-down marker used on the map for a captain's vehicle.
class TopDownCar extends StatelessWidget {
  const TopDownCar({super.key, this.heading = 0, this.color = BroColors.teal, this.size = 34});
  final double heading, size;
  final Color color;
  @override
  Widget build(BuildContext context) => Transform.rotate(
        angle: heading * math.pi / 180,
        child: Container(
          width: size * .55, height: size,
          decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(size * .2), border: Border.all(color: Colors.white, width: 2.5),
              boxShadow: const [BoxShadow(color: Color(0x40000000), blurRadius: 6, offset: Offset(0, 2))]),
          child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
            Container(width: size * .32, height: size * .18, decoration: BoxDecoration(color: Colors.white.withValues(alpha: .85), borderRadius: BorderRadius.circular(3))),
            SizedBox(height: size * .3),
          ]),
        ),
      );
}
