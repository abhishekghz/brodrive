import 'dart:async';
import 'package:brodrive_core/brodrive_core.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'trip.dart';

/// Drive tab: map, the big online switch, incoming ride offers, and the running trip.
class Home extends StatefulWidget {
  const Home({super.key, required this.backend});
  final BroBackend backend;
  @override
  State<Home> createState() => _HomeState();
}

class _HomeState extends State<Home> {
  bool _online = false, _busy = false;
  ({double lat, double lng})? _me;
  StreamSubscription<dynamic>? _gps;
  Timer? _demoTimer;
  String? _bookingId; // active booking: location also goes to liveTrips so the rider sees the captain
  bool _tripOn = false; // trip started: count km
  double _tripKm = 0;
  ({double lat, double lng})? _last;
  int? _stoppedSince;

  @override
  void initState() {
    super.initState();
    Loc.current().then((p) { if (mounted) setState(() => _me = p); });
  }

  @override
  void dispose() { _gps?.cancel(); _demoTimer?.cancel(); super.dispose(); }

  Future<void> _toggle() async {
    setState(() => _busy = true);
    try {
      final p = _me ?? await Loc.current();
      await widget.backend.goOnline(!_online, lat: p.lat, lng: p.lng);
      setState(() => _online = !_online);
      HapticFeedback.mediumImpact();
      _online ? _startGps() : _stopGps();
    } on AppException catch (e) {
      if (mounted) toast(context, e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _onFix(double lat, double lng, double heading, double speed) {
    final now = DateTime.now().millisecondsSinceEpoch;
    if (_last != null && _tripOn) {
      final d = Loc.km(_last!.lat, _last!.lng, lat, lng);
      if (d > .015 && d < 2) _tripKm += d; // skip GPS jitter and jumps
    }
    _stoppedSince = speed < 1 ? (_stoppedSince ?? now) : null;
    _last = (lat: lat, lng: lng);
    if (mounted) setState(() => _me = (lat: lat, lng: lng));
    widget.backend.pushLocation(lat, lng, heading, speed, bookingId: _bookingId, trackedKm: _tripOn ? _tripKm : null, stoppedSince: _tripOn ? _stoppedSince : null).catchError((_) {});
  }

  void _startGps() {
    if (widget.backend.isDemo) {
      _demoTimer = Timer.periodic(const Duration(seconds: 5), (_) { final p = _me ?? tricityCenter; _onFix(p.lat, p.lng, 0, 6); });
      return;
    }
    _gps = Loc.dutyStream().listen((p) => _onFix(p.latitude, p.longitude, p.heading, p.speed), onError: (_) {});
  }

  void _stopGps() { _gps?.cancel(); _gps = null; _demoTimer?.cancel(); }

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<Booking?>(
      stream: widget.backend.captainActiveBooking(),
      builder: (context, snap) {
        final b = snap.data;
        if (b?.id != _bookingId) { _bookingId = b?.id; _tripKm = 0; }
        if (b?.status == 'completed') _bookingId = null;
        _tripOn = b?.status == 'started';
        if (b != null) return TripView(backend: widget.backend, booking: b, me: _me, trackedKm: () => _tripKm);
        return _idle(context);
      },
    );
  }

  Widget _idle(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Stack(children: [
      Positioned.fill(child: BroMap(dark: true, me: _me, initial: _me, bottomPadding: 180)),
      // top: earnings chip
      SafeArea(child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
        child: StreamBuilder<CaptainSummary?>(
          stream: widget.backend.captainSummary(),
          builder: (_, s) {
            final x = s.data;
            return Row(children: [
              _Glass(child: Row(mainAxisSize: MainAxisSize.min, children: [
                const Icon(Icons.currency_rupee, size: 18, color: BroColors.mint),
                Text(inr(x?.todayEarning ?? 0).substring(1), style: t.titleMedium),
                const SizedBox(width: 8),
                Text('today · ${x?.todayTrips ?? 0} trips', style: t.bodySmall),
              ])),
              const Spacer(),
              _Glass(child: Row(mainAxisSize: MainAxisSize.min, children: [const Icon(Icons.star_rounded, size: 18, color: Color(0xFFFACC15)), const SizedBox(width: 2), Text((x?.rating ?? 5).toStringAsFixed(2), style: t.titleSmall)])),
            ]);
          },
        ),
      )),
      // bottom: status + switch
      Align(
        alignment: Alignment.bottomCenter,
        child: Container(
          margin: const EdgeInsets.all(12),
          padding: const EdgeInsets.fromLTRB(18, 16, 18, 16),
          decoration: BoxDecoration(color: BroColors.ink2, borderRadius: BorderRadius.circular(24), border: Border.all(color: const Color(0xFF1E5551))),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Row(children: [
              _Pulse(on: _online),
              const SizedBox(width: 12),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(_online ? 'You are online' : 'You are offline', style: t.titleLarge),
                Text(_online ? 'Looking for rides near you…' : 'Go online to start getting ride requests', style: t.bodySmall),
              ])),
            ]),
            const SizedBox(height: 14),
            SizedBox(
              height: 60, width: double.infinity,
              child: FilledButton(
                style: FilledButton.styleFrom(backgroundColor: _online ? BroColors.ink3 : BroColors.mint, foregroundColor: _online ? Colors.white : BroColors.ink),
                onPressed: _busy ? null : _toggle,
                child: _busy ? const SizedBox.square(dimension: 22, child: CircularProgressIndicator(strokeWidth: 2.5)) : Text(_online ? 'Go offline' : 'Go online', style: const TextStyle(fontSize: 17)),
              ),
            ),
          ]),
        ),
      ),
      // offers
      if (_online)
        StreamBuilder<List<RideOffer>>(
          stream: widget.backend.captainOffers(),
          builder: (_, s) {
            final offers = s.data ?? const [];
            if (offers.isEmpty) return const SizedBox.shrink();
            return Positioned.fill(child: Container(color: Colors.black54, alignment: Alignment.bottomCenter, child: OfferCard(backend: widget.backend, offer: offers.first)));
          },
        ),
    ]);
  }
}

class _Glass extends StatelessWidget {
  const _Glass({required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        decoration: BoxDecoration(color: BroColors.ink2.withValues(alpha: .94), borderRadius: BorderRadius.circular(99), border: Border.all(color: const Color(0xFF1E5551))),
        child: child,
      );
}

class _Pulse extends StatefulWidget {
  const _Pulse({required this.on});
  final bool on;
  @override
  State<_Pulse> createState() => _PulseState();
}

class _PulseState extends State<_Pulse> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1400))..repeat();
  @override
  void dispose() { _c.dispose(); super.dispose(); }
  @override
  Widget build(BuildContext context) => SizedBox.square(
        dimension: 30,
        child: AnimatedBuilder(animation: _c, builder: (_, _) => Stack(alignment: Alignment.center, children: [
          if (widget.on) Container(width: 30 * _c.value, height: 30 * _c.value, decoration: BoxDecoration(shape: BoxShape.circle, color: BroColors.mint.withValues(alpha: 1 - _c.value))),
          Container(width: 12, height: 12, decoration: BoxDecoration(shape: BoxShape.circle, color: widget.on ? BroColors.mint : const Color(0xFF5B7471))),
        ])),
      );
}

/// Incoming ride: what you earn, how far the pickup is, where the rider goes. Accept, skip, or counter (inDrive-style).
class OfferCard extends StatefulWidget {
  const OfferCard({super.key, required this.backend, required this.offer});
  final BroBackend backend;
  final RideOffer offer;
  @override
  State<OfferCard> createState() => _OfferCardState();
}

class _OfferCardState extends State<OfferCard> {
  bool _busy = false;
  @override
  void initState() { super.initState(); HapticFeedback.heavyImpact(); }

  Future<void> _do(String action, {int? fare}) async {
    setState(() => _busy = true);
    try {
      final r = await widget.backend.respondToOffer(widget.offer.bookingId, action, fare: fare);
      if (mounted && r == 'countered') toast(context, 'Your fare of ${inr(fare!)} was sent to the rider.');
    } on AppException catch (e) {
      if (mounted) toast(context, e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final o = widget.offer;
    final t = Theme.of(context).textTheme;
    const payLabel = {'cash': 'Cash', 'upi_direct': 'UPI to you', 'online': 'Paid online', 'wallet': 'Wallet'};
    return Container(
      margin: const EdgeInsets.all(12),
      padding: const EdgeInsets.fromLTRB(20, 18, 20, 18),
      decoration: BoxDecoration(color: BroColors.ink2, borderRadius: BorderRadius.circular(26), border: Border.all(color: BroColors.mint, width: 1.5)),
      child: SafeArea(top: false, child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Text(o.riderOffered ? 'Rider\'s offer' : 'New ride', style: t.labelMedium),
              if (o.safeHer) ...[const SizedBox(width: 8), const Pill('SafeHer', bg: BroColors.bloom, fg: Colors.white)],
            ]),
            Text(inr(o.fare), style: t.displaySmall?.copyWith(color: BroColors.mint, fontSize: 40)),
            Text('You earn ${inr(o.earning)} · ${payLabel[o.payment] ?? o.payment}', style: t.bodySmall),
          ])),
          CountdownRing(until: o.expiresAt),
        ]),
        const SizedBox(height: 14),
        Row(children: [
          _Stat('${o.pickupKm.toStringAsFixed(1)} km', 'to pickup'),
          _Stat('${o.km.toStringAsFixed(1)} km', 'trip'),
          _Stat('${o.minutes} min', 'ride'),
        ]),
        const SizedBox(height: 10),
        RouteStops(from: o.pickup.title, to: o.drop?.title ?? 'Rental (no fixed drop)', dense: true),
        const SizedBox(height: 14),
        SizedBox(height: 60, width: double.infinity, child: FilledButton(onPressed: _busy ? null : () => _do('accept'), child: Text('Accept ${inr(o.fare)}', style: const TextStyle(fontSize: 18)))),
        const SizedBox(height: 10),
        Row(children: [
          for (final add in [10, 20, 30])
            Expanded(child: Padding(padding: const EdgeInsets.only(right: 8), child: OutlinedButton(style: OutlinedButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 4)), onPressed: _busy ? null : () => _do('counter', fare: o.fare + add), child: Text('+₹$add', maxLines: 1, softWrap: false)))),
          Expanded(child: OutlinedButton(onPressed: _busy ? null : () => _do('decline'), style: OutlinedButton.styleFrom(foregroundColor: const Color(0xFF9DB8B4)), child: const Text('Skip'))),
        ]),
      ])),
    );
  }
}

class _Stat extends StatelessWidget {
  const _Stat(this.value, this.label);
  final String value, label;
  @override
  Widget build(BuildContext context) => Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(value, style: Theme.of(context).textTheme.titleMedium), Text(label, style: Theme.of(context).textTheme.bodySmall),
      ]));
}
