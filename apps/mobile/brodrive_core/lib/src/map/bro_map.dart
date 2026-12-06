import 'dart:math' show Point;
import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'package:maplibre_gl/maplibre_gl.dart';
import '../models/models.dart';
import '../util/places.dart';
import '../util/polyline.dart';
import 'ola_style.dart';

/// The one map widget used by both apps: Ola tiles, pickup/drop dots, route line, live vehicle.
/// When [onCenterChanged] is set the map works as a pin picker (fixed pin in the middle of the screen).
class BroMap extends StatefulWidget {
  const BroMap({super.key, this.pickup, this.drop, this.polyline, this.vehicle, this.me, this.dark = false, this.onCenterChanged, this.bottomPadding = 0, this.topPadding = 0, this.initial});
  final Place? pickup, drop;
  final String? polyline;
  final LivePoint? vehicle;
  final ({double lat, double lng})? me;
  final ({double lat, double lng})? initial;
  final bool dark;
  final ValueChanged<({double lat, double lng})>? onCenterChanged;
  final double bottomPadding, topPadding;
  @override
  State<BroMap> createState() => BroMapState();
}

class BroMapState extends State<BroMap> {
  MapLibreMapController? _c;
  String? _style;
  bool _ready = false;
  Circle? _vehicle;
  @override
  void initState() {
    super.initState();
    OlaStyle.load(dark: widget.dark).then((s) { if (mounted) setState(() => _style = s); });
  }

  String get _routeColor => widget.dark ? '#5EEAD4' : '#0F766E';

  @override
  void didUpdateWidget(covariant BroMap oldWidget) {
    super.didUpdateWidget(oldWidget);
    final old = oldWidget;
    if (!_ready) return;
    final geomChanged = old.pickup?.lat != widget.pickup?.lat || old.drop?.lat != widget.drop?.lat || old.polyline != widget.polyline || old.pickup?.lng != widget.pickup?.lng || old.drop?.lng != widget.drop?.lng;
    if (geomChanged) _drawStatic(fit: true);
    if (old.vehicle?.lat != widget.vehicle?.lat || old.vehicle?.lng != widget.vehicle?.lng) _drawVehicle();
    if (widget.me != null && widget.onCenterChanged == null && old.me != widget.me && widget.pickup == null) {
      _c!.animateCamera(CameraUpdate.newLatLngZoom(LatLng(widget.me!.lat, widget.me!.lng), 15));
    }
  }

  Future<void> _drawStatic({bool fit = false}) async {
    final c = _c!;
    await c.clearLines();
    await c.clearCircles();
    _vehicle = null;
    final pts = <LatLng>[];
    if (widget.polyline != null && widget.polyline!.isNotEmpty) {
      final line = [for (final p in decodePolyline(widget.polyline!)) LatLng(p.lat, p.lng)];
      pts.addAll(line);
      await c.addLine(LineOptions(geometry: line, lineColor: widget.dark ? '#0B4F4A' : '#FFFFFF', lineWidth: 9, lineJoin: 'round'));
      await c.addLine(LineOptions(geometry: line, lineColor: _routeColor, lineWidth: 5, lineJoin: 'round'));
    }
    if (widget.pickup != null) {
      pts.add(LatLng(widget.pickup!.lat, widget.pickup!.lng));
      await c.addCircle(CircleOptions(geometry: LatLng(widget.pickup!.lat, widget.pickup!.lng), circleRadius: 8, circleColor: '#15803D', circleStrokeColor: '#FFFFFF', circleStrokeWidth: 3));
    }
    if (widget.drop != null) {
      pts.add(LatLng(widget.drop!.lat, widget.drop!.lng));
      await c.addCircle(CircleOptions(geometry: LatLng(widget.drop!.lat, widget.drop!.lng), circleRadius: 8, circleColor: '#E2367A', circleStrokeColor: '#FFFFFF', circleStrokeWidth: 3));
    }
    await _drawVehicle();
    if (fit && pts.length >= 2) {
      await fitTo(pts);
    } else if (fit && pts.length == 1) {
      await c.animateCamera(CameraUpdate.newLatLngZoom(pts.first, 15));
    }
  }

  Future<void> _drawVehicle() async {
    final v = widget.vehicle;
    if (_c == null) return;
    if (v == null) { if (_vehicle != null) { await _c!.removeCircle(_vehicle!); _vehicle = null; } return; }
    final opts = CircleOptions(geometry: LatLng(v.lat, v.lng), circleRadius: 10, circleColor: widget.dark ? '#5EEAD4' : '#0F766E', circleStrokeColor: '#FFFFFF', circleStrokeWidth: 4);
    if (_vehicle == null) { _vehicle = await _c!.addCircle(opts); } else { await _c!.updateCircle(_vehicle!, opts); }
  }

  Future<void> fitTo(List<LatLng> pts) async {
    var s = pts.first.latitude, n = s, w = pts.first.longitude, e = w;
    for (final p in pts) { s = p.latitude < s ? p.latitude : s; n = p.latitude > n ? p.latitude : n; w = p.longitude < w ? p.longitude : w; e = p.longitude > e ? p.longitude : e; }
    await _c?.animateCamera(CameraUpdate.newLatLngBounds(LatLngBounds(southwest: LatLng(s, w), northeast: LatLng(n, e)), left: 48, right: 48, top: 80 + widget.topPadding, bottom: 60 + widget.bottomPadding));
  }

  Future<void> recenter(({double lat, double lng}) p) async => _c?.animateCamera(CameraUpdate.newLatLngZoom(LatLng(p.lat, p.lng), 16));

  @override
  Widget build(BuildContext context) {
    final start = widget.initial ?? widget.pickup?.let((p) => (lat: p.lat, lng: p.lng)) ?? widget.me ?? tricityCenter;
    if (_style == null) return Container(color: widget.dark ? const Color(0xFF0B2422) : const Color(0xFFEEF2F1));
    return Stack(children: [
      MapLibreMap(
        styleString: _style!,
        initialCameraPosition: CameraPosition(target: LatLng(start.lat, start.lng), zoom: 14.2),
        trackCameraPosition: widget.onCenterChanged != null,
        compassEnabled: false,
        attributionButtonPosition: AttributionButtonPosition.bottomLeft,
        attributionButtonMargins: Point(8, 8 + widget.bottomPadding),
        tiltGesturesEnabled: false,
        rotateGesturesEnabled: false,
        onMapCreated: (c) => _c = c,
        onStyleLoadedCallback: () { _ready = true; _drawStatic(fit: true); },
        onCameraIdle: widget.onCenterChanged == null ? null : () {
          final t = _c?.cameraPosition?.target;
          if (t != null) widget.onCenterChanged!((lat: t.latitude, lng: t.longitude));
        },
      ),
      if (widget.onCenterChanged != null)
        IgnorePointer(child: Center(child: Padding(padding: EdgeInsets.only(bottom: 42 + widget.bottomPadding - widget.topPadding), child: const _CenterPin()))),
    ]);
  }
}

class _CenterPin extends StatelessWidget {
  const _CenterPin();
  @override
  Widget build(BuildContext context) => Column(mainAxisSize: MainAxisSize.min, children: [
        Container(
          width: 34, height: 34, alignment: Alignment.center,
          decoration: BoxDecoration(color: const Color(0xFF0F766E), shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 3),
              boxShadow: const [BoxShadow(color: Color(0x40000000), blurRadius: 8, offset: Offset(0, 3))]),
          child: Container(width: 10, height: 10, decoration: const BoxDecoration(color: Color(0xFFE2367A), shape: BoxShape.circle)),
        ),
        Container(width: 3, height: 14, color: const Color(0xFF0F766E)),
        Container(width: 10, height: 4, decoration: BoxDecoration(color: Colors.black26, borderRadius: BorderRadius.circular(4))),
      ]);
}

extension _Let<T> on T {
  R let<R>(R Function(T) f) => f(this);
}
