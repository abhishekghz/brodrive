import 'package:material_ui/material_ui.dart';
import 'package:google_fonts/google_fonts.dart';
import 'colors.dart';

/// The BroDrive mark: a teal tile holding a lowercase "b" whose bowl is a ring around a bougainvillea dot,
/// so the letter doubles as a map pin seen from above.
class BroMark extends StatelessWidget {
  const BroMark({super.key, this.size = 40, this.tile = BroColors.teal, this.glyph = Colors.white, this.dot = BroColors.bloom});
  final double size;
  final Color tile, glyph, dot;
  @override
  // Align keeps the mark square even inside parents that force full width (ListView, stretched Columns).
  Widget build(BuildContext context) => Align(alignment: AlignmentDirectional.centerStart, widthFactor: 1, heightFactor: 1,
      child: SizedBox.square(dimension: size, child: CustomPaint(painter: _MarkPainter(tile, glyph, dot))));
}

class _MarkPainter extends CustomPainter {
  _MarkPainter(this.tile, this.glyph, this.dot);
  final Color tile, glyph, dot;
  @override
  void paint(Canvas c, Size s) {
    final u = s.shortestSide / 100;
    c.drawRRect(RRect.fromRectAndRadius(Offset.zero & Size.square(s.shortestSide), Radius.circular(28 * u)), Paint()..color = tile);
    final g = Paint()..color = glyph;
    // stem
    c.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(26 * u, 18 * u, 13 * u, 62 * u), Radius.circular(6.5 * u)), g);
    // bowl ring
    c.drawCircle(Offset(54 * u, 58 * u), 17 * u, Paint()..color = glyph..style = PaintingStyle.stroke..strokeWidth = 12.5 * u);
    // pin dot
    c.drawCircle(Offset(54 * u, 58 * u), 6 * u, Paint()..color = dot);
  }
  @override
  bool shouldRepaint(covariant _MarkPainter o) => o.tile != tile || o.glyph != glyph || o.dot != dot;
}

class BroWordmark extends StatelessWidget {
  const BroWordmark({super.key, this.size = 26, this.onDark = false, this.suffix});
  final double size;
  final bool onDark;
  final String? suffix; // e.g. "captain"
  @override
  Widget build(BuildContext context) {
    final base = GoogleFonts.sora(fontSize: size, fontWeight: FontWeight.w800, letterSpacing: -1.1, height: 1);
    return Row(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.center, children: [
      BroMark(size: size * 1.25, tile: onDark ? BroColors.mint : BroColors.teal, glyph: onDark ? BroColors.ink : Colors.white),
      SizedBox(width: size * .35),
      Text.rich(TextSpan(children: [
        TextSpan(text: 'bro', style: base.copyWith(color: onDark ? Colors.white : BroColors.text)),
        TextSpan(text: 'drive', style: base.copyWith(color: onDark ? BroColors.mint : BroColors.teal)),
      ])),
      if (suffix != null) ...[
        SizedBox(width: size * .3),
        Container(
          padding: EdgeInsets.symmetric(horizontal: size * .28, vertical: size * .1),
          decoration: BoxDecoration(color: BroColors.bloom, borderRadius: BorderRadius.circular(99)),
          child: Text(suffix!, style: GoogleFonts.manrope(fontSize: size * .42, fontWeight: FontWeight.w800, color: Colors.white)),
        ),
      ],
    ]);
  }
}
