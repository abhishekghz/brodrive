import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'colors.dart';

String inr(num n) {
  final neg = n < 0;
  var s = n.abs().round().toString();
  if (s.length > 3) {
    final tail = s.substring(s.length - 3);
    var head = s.substring(0, s.length - 3);
    final parts = <String>[];
    while (head.length > 2) { parts.insert(0, head.substring(head.length - 2)); head = head.substring(0, head.length - 2); }
    if (head.isNotEmpty) parts.insert(0, head);
    s = '${parts.join(',')},$tail';
  }
  return '${neg ? '-' : ''}₹$s';
}

/// Rounded status label.
class Pill extends StatelessWidget {
  const Pill(this.label, {super.key, this.bg = BroColors.tealSoft, this.fg = BroColors.teal, this.icon});
  final String label;
  final Color bg, fg;
  final IconData? icon;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(99)),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          if (icon != null) ...[Icon(icon, size: 14, color: fg), const SizedBox(width: 4)],
          Text(label, style: TextStyle(color: fg, fontSize: 12, fontWeight: FontWeight.w800)),
        ]),
      );
}

/// Press-and-hold SOS button (2 seconds) with a filling ring and haptics, so it cannot fire by accident.
class SosButton extends StatefulWidget {
  const SosButton({super.key, required this.onTriggered, this.size = 64, this.holdSeconds = 2});
  final VoidCallback onTriggered;
  final double size;
  final int holdSeconds;
  @override
  State<SosButton> createState() => _SosButtonState();
}

class _SosButtonState extends State<SosButton> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: Duration(seconds: widget.holdSeconds))
    ..addStatusListener((s) {
      if (s == AnimationStatus.completed) { HapticFeedback.heavyImpact(); widget.onTriggered(); _c.reset(); }
    });
  @override
  void dispose() { _c.dispose(); super.dispose(); }
  @override
  Widget build(BuildContext context) {
    final s = widget.size;
    return Semantics(
      button: true, label: 'SOS. Press and hold for ${widget.holdSeconds} seconds to alert BroDrive safety team',
      child: GestureDetector(
        onTapDown: (_) { HapticFeedback.mediumImpact(); _c.forward(); },
        onTapUp: (_) { if (_c.status != AnimationStatus.completed) _c.reverse(); },
        onTapCancel: () => _c.reverse(),
        child: AnimatedBuilder(
          animation: _c,
          builder: (_, _) => SizedBox.square(
            dimension: s,
            child: Stack(alignment: Alignment.center, children: [
              Container(decoration: BoxDecoration(shape: BoxShape.circle, color: BroColors.sos,
                  boxShadow: [BoxShadow(color: BroColors.sos.withValues(alpha: .35), blurRadius: 14 + 10 * _c.value, spreadRadius: 2 + 6 * _c.value)])),
              SizedBox.square(dimension: s - 6, child: CircularProgressIndicator(value: _c.value, strokeWidth: 4, color: Colors.white, backgroundColor: Colors.white24)),
              Text(_c.value > 0 ? 'HOLD' : 'SOS', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w900, fontSize: s * .22, letterSpacing: .5)),
            ]),
          ),
        ),
      ),
    );
  }
}

/// Slide-to-confirm for irreversible captain actions (start / end trip).
class SlideToAct extends StatefulWidget {
  const SlideToAct({super.key, required this.label, required this.onDone, this.color = BroColors.mint, this.textColor = BroColors.ink, this.enabled = true});
  final String label;
  final Future<void> Function() onDone;
  final Color color, textColor;
  final bool enabled;
  @override
  State<SlideToAct> createState() => _SlideToActState();
}

class _SlideToActState extends State<SlideToAct> {
  double _x = 0;
  bool _busy = false;
  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(builder: (context, c) {
      const knob = 56.0;
      final max = c.maxWidth - knob - 8;
      return Container(
        height: 64,
        decoration: BoxDecoration(color: widget.enabled ? widget.color : Colors.grey, borderRadius: BorderRadius.circular(18)),
        child: Stack(alignment: Alignment.centerLeft, children: [
          Center(child: _busy
              ? SizedBox.square(dimension: 24, child: CircularProgressIndicator(strokeWidth: 3, color: widget.textColor))
              : Text(widget.label, style: TextStyle(color: widget.textColor, fontWeight: FontWeight.w800, fontSize: 16))),
          Positioned(
            left: 4 + _x,
            child: GestureDetector(
              onHorizontalDragUpdate: !widget.enabled || _busy ? null : (d) => setState(() => _x = (_x + d.delta.dx).clamp(0, max)),
              onHorizontalDragEnd: !widget.enabled || _busy ? null : (_) async {
                if (_x > max * .85) {
                  HapticFeedback.mediumImpact();
                  setState(() { _x = max; _busy = true; });
                  try { await widget.onDone(); } finally { if (mounted) setState(() { _x = 0; _busy = false; }); }
                } else {
                  setState(() => _x = 0);
                }
              },
              child: Container(width: knob, height: knob, decoration: BoxDecoration(color: widget.textColor, borderRadius: BorderRadius.circular(15)),
                  child: Icon(Icons.arrow_forward_rounded, color: widget.color, size: 28)),
            ),
          ),
        ]),
      );
    });
  }
}

/// Four big boxes for a PIN / OTP.
class PinBoxes extends StatelessWidget {
  const PinBoxes(this.pin, {super.key, this.dark = false});
  final String pin;
  final bool dark;
  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
        for (final ch in pin.split(''))
          Container(
            margin: const EdgeInsets.only(left: 6), width: 34, height: 42, alignment: Alignment.center,
            decoration: BoxDecoration(color: dark ? BroColors.mint : BroColors.ink, borderRadius: BorderRadius.circular(10)),
            child: Text(ch, style: TextStyle(color: dark ? BroColors.ink : Colors.white, fontSize: 21, fontWeight: FontWeight.w900)),
          ),
      ]);
}

/// Pick-up / drop pair with the dotted connector, used across both apps.
class RouteStops extends StatelessWidget {
  const RouteStops({super.key, required this.from, this.to, this.fromLabel = 'Pickup', this.toLabel = 'Drop', this.onTapFrom, this.onTapTo, this.dense = false});
  final String from;
  final String? to;
  final String fromLabel, toLabel;
  final VoidCallback? onTapFrom, onTapTo;
  final bool dense;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    Widget row(Color dot, String label, String value, VoidCallback? onTap, {bool square = false}) => InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(10),
          child: Padding(
            padding: EdgeInsets.symmetric(vertical: dense ? 6 : 10),
            child: Row(children: [
              Container(width: 12, height: 12, decoration: BoxDecoration(color: dot, shape: square ? BoxShape.rectangle : BoxShape.circle, borderRadius: square ? BorderRadius.circular(3) : null)),
              const SizedBox(width: 14),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                if (!dense) Text(label, style: t.labelMedium),
                Text(value, maxLines: 1, overflow: TextOverflow.ellipsis, style: t.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
              ])),
            ]),
          ),
        );
    return Stack(children: [
      if (to != null) Positioned(left: 5, top: dense ? 22 : 30, bottom: dense ? 22 : 30, child: Container(width: 2, color: Theme.of(context).dividerColor)),
      Column(mainAxisSize: MainAxisSize.min, children: [
        row(BroColors.success, fromLabel, from, onTapFrom),
        if (to != null) row(BroColors.bloom, toLabel, to!, onTapTo, square: true),
      ]),
    ]);
  }
}

/// Tiny countdown ring used on captain ride offers.
class CountdownRing extends StatefulWidget {
  const CountdownRing({super.key, required this.until, this.total = const Duration(seconds: 25), this.size = 58, this.onDone});
  final DateTime until;
  final Duration total;
  final double size;
  final VoidCallback? onDone;
  @override
  State<CountdownRing> createState() => _CountdownRingState();
}

class _CountdownRingState extends State<CountdownRing> {
  late Timer _t;
  @override
  void initState() {
    super.initState();
    _t = Timer.periodic(const Duration(milliseconds: 200), (_) {
      if (!mounted) return;
      setState(() {});
      if (DateTime.now().isAfter(widget.until)) { _t.cancel(); widget.onDone?.call(); }
    });
  }
  @override
  void dispose() { _t.cancel(); super.dispose(); }
  @override
  Widget build(BuildContext context) {
    final left = widget.until.difference(DateTime.now());
    final v = (left.inMilliseconds / widget.total.inMilliseconds).clamp(0.0, 1.0);
    return SizedBox.square(
      dimension: widget.size,
      child: Stack(alignment: Alignment.center, children: [
        SizedBox.expand(child: CircularProgressIndicator(value: v, strokeWidth: 5, color: BroColors.mint, backgroundColor: Colors.white12, strokeCap: StrokeCap.round)),
        Text('${left.inSeconds.clamp(0, 999)}', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w900)),
      ]),
    );
  }
}

/// Itemised fare lines.
class FareTable extends StatelessWidget {
  const FareTable({super.key, required this.lines, required this.total, this.totalLabel = 'Total'});
  final List<({String label, num amount})> lines;
  final num total;
  final String totalLabel;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Column(children: [
      for (final l in lines)
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 5),
          child: Row(children: [Expanded(child: Text(l.label, style: t.bodyMedium)), Text(inr(l.amount), style: t.bodyMedium?.copyWith(fontWeight: FontWeight.w700, color: l.amount < 0 ? BroColors.success : null))]),
        ),
      const Divider(height: 20),
      Row(children: [Expanded(child: Text(totalLabel, style: t.titleMedium)), Text(inr(total), style: t.titleLarge)]),
    ]);
  }
}

void toast(BuildContext context, String msg) => ScaffoldMessenger.of(context)..hideCurrentSnackBar()..showSnackBar(SnackBar(content: Text(msg)));
