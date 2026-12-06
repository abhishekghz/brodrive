import 'package:brodrive_core/brodrive_core.dart';
import 'package:material_ui/material_ui.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

/// One screen for the whole ride: searching → offers → captain coming (PIN) → on trip → pay & rate.
class RideScreen extends StatefulWidget {
  const RideScreen({super.key, required this.backend, required this.bookingId});
  final BroBackend backend;
  final String bookingId;
  @override
  State<RideScreen> createState() => _RideScreenState();
}

class _RideScreenState extends State<RideScreen> {
  String? _pin;
  bool _busy = false;
  int _stars = 0;
  final _tags = <String>{};

  BroBackend get be => widget.backend;

  Future<void> _loadPin() async {
    if (_pin != null) return;
    final p = await be.ridePin(widget.bookingId);
    if (mounted && p != null) setState(() => _pin = p);
  }

  Future<void> _share() async {
    final l = await guard(context, () => be.shareLink(widget.bookingId));
    if (l != null && mounted) await SharePlus.instance.share(ShareParams(text: l.text, subject: 'My BroDrive ride'));
  }

  Future<void> _sos() async {
    final me = await Loc.current();
    if (!mounted) return;
    final r = await guard(context, () => be.sos(bookingId: widget.bookingId, lat: me.lat, lng: me.lng));
    if (r == null || !mounted) return;
    await showModalBottomSheet<void>(context: context, isScrollControlled: true, builder: (c) {
      final t = Theme.of(c).textTheme;
      return SafeArea(child: Padding(padding: const EdgeInsets.fromLTRB(20, 0, 20, 20), child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [const Icon(Icons.emergency_share, color: BroColors.sos, size: 30), const SizedBox(width: 10), Text('Help is on the way', style: t.headlineSmall)]),
        const SizedBox(height: 8),
        Text('BroDrive\'s 24x7 safety team has your live location and will call you right now. Your emergency contacts got an SMS with a live tracking link.', style: t.bodyMedium),
        const SizedBox(height: 18),
        SizedBox(width: double.infinity, child: FilledButton.icon(style: FilledButton.styleFrom(backgroundColor: BroColors.sos),
            onPressed: () => launchUrl(Uri.parse('tel:${r.emergencyNumber}')), icon: const Icon(Icons.local_police_outlined), label: Text('Call ${r.emergencyNumber} · Police / Ambulance'))),
        const SizedBox(height: 10),
        SizedBox(width: double.infinity, child: OutlinedButton.icon(onPressed: () => launchUrl(Uri.parse('tel:${r.supportPhone}')), icon: const Icon(Icons.support_agent), label: const Text('Call BroDrive safety team'))),
      ])));
    });
  }

  Future<void> _cancel(Booking b) async {
    final late = b.status == 'accepted' || b.status == 'arrived';
    final reason = await showModalBottomSheet<String>(context: context, builder: (c) => SafeArea(child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Padding(padding: const EdgeInsets.fromLTRB(20, 0, 20, 4), child: Text('Cancel this ride?', style: Theme.of(c).textTheme.titleLarge)),
          if (late) Padding(padding: const EdgeInsets.fromLTRB(20, 0, 20, 8), child: Text('A small fee (10% of fare, max ₹100) may apply if the captain has been on the way for over 2 minutes.', style: Theme.of(c).textTheme.bodySmall)),
          for (final r in ['Captain is taking too long', 'Captain asked me to cancel', 'Changed my plans', 'Booked by mistake', 'Found another ride', 'Safety concern'])
            ListTile(title: Text(r), onTap: () => Navigator.pop(c, r)),
        ])));
    if (reason == null) return;
    if (!mounted) return;
    final fee = await guard(context, () => be.cancelByRider(b.id, reason));
    if (fee != null && fee > 0 && mounted) toast(context, 'Ride cancelled. Cancellation fee ${inr(fee)} added to your next ride.');
  }

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<Booking?>(
      stream: be.booking(widget.bookingId),
      builder: (context, s) {
        final b = s.data;
        if (b == null) return const Scaffold(body: Center(child: CircularProgressIndicator()));
        if (['accepted', 'arrived', 'started'].contains(b.status)) _loadPin();
        final live = ['accepted', 'arrived', 'started'].contains(b.status);
        return Scaffold(
          body: Stack(children: [
            Positioned.fill(child: live
                ? StreamBuilder<LivePoint?>(stream: be.liveTrip(b.id), builder: (context, l) => BroMap(pickup: b.pickup, drop: b.drop, polyline: b.polyline, vehicle: l.data, bottomPadding: 360, topPadding: 80))
                : BroMap(pickup: b.pickup, drop: b.drop, polyline: b.polyline, bottomPadding: 360, topPadding: 80)),
            SafeArea(child: Padding(padding: const EdgeInsets.fromLTRB(12, 8, 12, 0), child: Row(children: [
              IconButton.filled(style: IconButton.styleFrom(backgroundColor: Colors.white, foregroundColor: BroColors.text), onPressed: () => Navigator.pop(context), icon: const Icon(Icons.arrow_back)),
              const Spacer(),
              if (live) ...[
                FilledButton.tonalIcon(style: FilledButton.styleFrom(backgroundColor: Colors.white, foregroundColor: BroColors.ink, minimumSize: const Size(0, 48)), onPressed: _share, icon: const Icon(Icons.share_location), label: const Text('Share')),
                const SizedBox(width: 10),
                SosButton(size: 52, onTriggered: _sos),
              ],
            ]))),
            Align(alignment: Alignment.bottomCenter, child: Container(
              width: double.infinity,
              decoration: const BoxDecoration(color: Colors.white, borderRadius: BorderRadius.vertical(top: Radius.circular(28)), boxShadow: [BoxShadow(color: Color(0x22062A28), blurRadius: 24)]),
              padding: const EdgeInsets.fromLTRB(18, 18, 18, 14),
              child: SafeArea(top: false, child: AnimatedSize(duration: const Duration(milliseconds: 250), child: _panel(b))),
            )),
          ]),
        );
      },
    );
  }

  Widget _panel(Booking b) {
    switch (b.status) {
      case 'scheduled': return _scheduled(b);
      case 'searching': return _searching(b);
      case 'negotiating': return _negotiating(b);
      case 'accepted': case 'arrived': case 'started': return _onRide(b);
      case 'completed': return _completed(b);
      default: return _ended(b);
    }
  }

  TextTheme get t => Theme.of(context).textTheme;

  Widget _scheduled(Booking b) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        const Pill('Scheduled', icon: Icons.event),
        const SizedBox(height: 10),
        Text('We\'ll find your captain 15 minutes before pickup', style: t.titleLarge),
        const SizedBox(height: 12),
        RouteStops(from: b.pickup.title, to: b.drop?.title),
        const SizedBox(height: 12),
        Row(children: [Text('Estimated ${inr(b.fare)}', style: t.titleMedium), const Spacer(), TextButton(onPressed: () => _cancel(b), child: const Text('Cancel'))]),
      ]);

  Widget _searching(Booking b) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          const _Pulse(),
          const SizedBox(width: 14),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(b.offeredFare != null ? 'Sending your offer to captains' : 'Finding your captain', style: t.titleLarge),
            Text(b.offeredFare != null ? 'You offered ${inr(b.offeredFare!)}. Captains can accept or counter.' : 'Asking the nearest ${categoryNames[b.categoryId] ?? ''} captains', style: t.bodySmall),
          ])),
        ]),
        const SizedBox(height: 14),
        const LinearProgressIndicator(minHeight: 3, color: BroColors.teal, backgroundColor: BroColors.tealSoft),
        const SizedBox(height: 14),
        RouteStops(from: b.pickup.title, to: b.drop?.title),
        const SizedBox(height: 8),
        Row(children: [Text(inr(b.fare), style: t.titleMedium), const SizedBox(width: 6), Text(_payLabel(b), style: t.bodySmall), const Spacer(), TextButton(onPressed: () => _cancel(b), child: const Text('Cancel'))]),
      ]);

  Widget _negotiating(Booking b) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Choose your captain', style: t.titleLarge),
        Text('You offered ${inr(b.offeredFare ?? b.fare)}. Offers expire soon.', style: t.bodySmall),
        const SizedBox(height: 12),
        ConstrainedBox(constraints: const BoxConstraints(maxHeight: 300), child: ListView(shrinkWrap: true, children: [
          for (final c in (b.counters..sort((a, z) => a.fare.compareTo(z.fare))))
            Container(
              margin: const EdgeInsets.only(bottom: 8), padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(borderRadius: BorderRadius.circular(18), border: Border.all(color: BroColors.line)),
              child: Row(children: [
                CircleAvatar(backgroundColor: BroColors.tealSoft, child: Text(c.name.substring(0, 1), style: const TextStyle(color: BroColors.teal, fontWeight: FontWeight.w800))),
                const SizedBox(width: 10),
                Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('${c.name.split(' ').first}  ★ ${c.rating.toStringAsFixed(1)}', style: t.titleSmall),
                  Text('${c.vehicle} · ${c.etaMin} min away', maxLines: 1, overflow: TextOverflow.ellipsis, style: t.bodySmall),
                ])),
                const SizedBox(width: 8),
                FilledButton(
                  style: FilledButton.styleFrom(minimumSize: const Size(0, 44), padding: const EdgeInsets.symmetric(horizontal: 14), backgroundColor: c.fare > (b.offeredFare ?? 0) ? BroColors.bloom : BroColors.teal),
                  onPressed: _busy ? null : () async { setState(() => _busy = true); await guard(context, () => be.acceptCounter(b.id, c.captainId)); if (mounted) setState(() => _busy = false); },
                  child: Text(inr(c.fare)),
                ),
              ]),
            ),
        ])),
        Align(alignment: Alignment.centerRight, child: TextButton(onPressed: () => _cancel(b), child: const Text('Cancel request'))),
      ]);

  Widget _onRide(Booking b) {
    final c = b.captain;
    final title = {'accepted': 'Captain is on the way', 'arrived': 'Captain has arrived', 'started': 'Enjoy your ride'}[b.status]!;
    final sub = b.status == 'started' ? 'Heading to ${b.drop?.title ?? 'your stops'}' : b.status == 'arrived' ? 'Meet at ${b.pickup.title}. Share your PIN to start.' : 'Pickup at ${b.pickup.title}';
    return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(title, style: t.titleLarge),
          Text(sub, maxLines: 2, style: t.bodySmall),
        ])),
        if (b.status != 'started' && _pin != null) Column(children: [
          Text('RIDE PIN', style: t.labelSmall?.copyWith(color: BroColors.muted, letterSpacing: 1.2)),
          const SizedBox(height: 4),
          PinBoxes(_pin!),
        ]),
      ]),
      const SizedBox(height: 14),
      if (c != null) Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: BroColors.paper, borderRadius: BorderRadius.circular(18)),
        child: Row(children: [
          CircleAvatar(radius: 24, backgroundColor: BroColors.teal, child: Text(c.name.substring(0, 1), style: t.titleLarge?.copyWith(color: Colors.white))),
          const SizedBox(width: 12),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${c.name.split(' ').first} · ★ ${c.rating.toStringAsFixed(1)}', style: t.titleSmall),
            Text('${c.model} · ${c.color}', style: t.bodySmall),
          ])),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(6), border: Border.all(color: BroColors.text, width: 1.4)),
            child: Text(c.regNo, style: t.labelLarge?.copyWith(letterSpacing: 1)),
          ),
        ]),
      ),
      const SizedBox(height: 12),
      Row(children: [
        Expanded(child: OutlinedButton.icon(onPressed: c == null ? null : () => launchUrl(Uri.parse('tel:${c.phone}')), icon: const Icon(Icons.call_outlined), label: const Text('Call'))),
        const SizedBox(width: 8),
        Expanded(child: OutlinedButton.icon(onPressed: _share, icon: const Icon(Icons.share_location), label: const Text('Share'))),
        if (b.status != 'started') ...[
          const SizedBox(width: 8),
          Expanded(child: OutlinedButton(onPressed: () => _cancel(b), child: const Text('Cancel'))),
        ],
      ]),
      const SizedBox(height: 10),
      Row(children: [
        Text(inr(b.fare), style: t.titleMedium),
        const SizedBox(width: 6),
        Text(_payLabel(b), style: t.bodySmall),
        const Spacer(),
        if (b.sosOpen) const Pill('SOS active', bg: BroColors.sosSoft, fg: BroColors.sos, icon: Icons.emergency_share)
        else Text('Hold SOS for 2 s in an emergency', style: t.bodySmall),
      ]),
    ]);
  }

  Widget _completed(Booking b) {
    final online = b.paymentMethod == 'online';
    final paid = b.paymentStatus == 'paid';
    final first = b.captain?.name.split(' ').first ?? 'your captain';
    const tagsGood = ['Smooth driving', 'Polite', 'Clean vehicle', 'On time', 'Knew the route'];
    const tagsBad = ['Rash driving', 'Rude', 'Asked for extra money', 'Dirty vehicle', 'Took a longer route'];
    return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [
        const Icon(Icons.check_circle, color: BroColors.success),
        const SizedBox(width: 8),
        Text('You have arrived', style: t.titleLarge),
        const Spacer(),
        Text(inr(b.fare), style: t.headlineSmall),
      ]),
      const SizedBox(height: 6),
      if (online && !paid) ...[
        Text('Pay securely with UPI, card or netbanking.', style: t.bodySmall),
        const SizedBox(height: 10),
        SizedBox(width: double.infinity, child: FilledButton.icon(icon: const Icon(Icons.lock_outline), label: Text('Pay ${inr(b.fare)}'),
            onPressed: () => guard(context, () async { await Pay.start(be, purpose: 'ride', bookingId: b.id); if (be.isDemo && mounted) toast(context, 'Demo: payment simulated'); }))),
      ] else
        Text(paid ? 'Paid · ${_payLabel(b)}' : b.paymentMethod == 'cash' ? 'Please pay ${inr(b.fare)} in cash to $first.' : b.paymentMethod == 'upi_direct' ? 'Scan $first\'s UPI QR to pay ${inr(b.fare)}.' : 'Paid from your BroDrive wallet.', style: t.bodyMedium),
      ExpansionTile(tilePadding: EdgeInsets.zero, title: Text('Bill details', style: t.titleSmall), children: [
        FareTable(lines: [for (final l in b.lines) (label: l.label, amount: l.amount)], total: b.fare),
      ]),
      if (!b.ratedByRider) ...[
        Text('How was your ride with $first?', style: t.titleSmall),
        Row(mainAxisAlignment: MainAxisAlignment.center, children: [
          for (var i = 1; i <= 5; i++) IconButton(iconSize: 40, onPressed: () => setState(() { _stars = i; _tags.clear(); }), icon: Icon(i <= _stars ? Icons.star_rounded : Icons.star_outline_rounded, color: const Color(0xFFF5B301))),
        ]),
        if (_stars > 0) Wrap(spacing: 6, runSpacing: 6, children: [
          for (final tag in _stars >= 4 ? tagsGood : tagsBad)
            FilterChip(label: Text(tag), selected: _tags.contains(tag), onSelected: (v) => setState(() => v ? _tags.add(tag) : _tags.remove(tag))),
        ]),
        const SizedBox(height: 10),
        SizedBox(width: double.infinity, child: FilledButton(
          onPressed: _stars == 0 || _busy ? null : () async {
            setState(() => _busy = true);
            await guard(context, () => be.rate(b.id, _stars, _tags.toList(), null));
            if (mounted) Navigator.of(context).popUntil((r) => r.isFirst);
          },
          child: const Text('Submit rating'),
        )),
      ] else
        SizedBox(width: double.infinity, child: FilledButton(onPressed: () => Navigator.of(context).popUntil((r) => r.isFirst), child: const Text('Done'))),
    ]);
  }

  Widget _ended(Booking b) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(b.status == 'expired' ? 'No captain accepted this time' : 'Ride cancelled', style: t.titleLarge),
        const SizedBox(height: 4),
        Text(b.status == 'expired' ? 'Captains nearby were busy. Try again, pick another vehicle, or raise your offer.' : (b.cancelReason ?? ''), style: t.bodyMedium),
        const SizedBox(height: 14),
        SizedBox(width: double.infinity, child: FilledButton(onPressed: () => Navigator.of(context).popUntil((r) => r.isFirst), child: const Text('Back to home'))),
      ]);

  static String _payLabel(Booking b) => const {'cash': 'Cash', 'upi_direct': 'UPI to captain', 'online': 'Online', 'wallet': 'Wallet'}[b.paymentMethod] ?? '';
}

class _Pulse extends StatefulWidget {
  const _Pulse();
  @override
  State<_Pulse> createState() => _PulseState();
}

class _PulseState extends State<_Pulse> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1400))..repeat();
  @override
  void dispose() { _c.dispose(); super.dispose(); }
  @override
  Widget build(BuildContext context) => SizedBox(width: 52, height: 52, child: AnimatedBuilder(
        animation: _c,
        builder: (_, _) => Stack(alignment: Alignment.center, children: [
          Container(width: 52 * _c.value, height: 52 * _c.value, decoration: BoxDecoration(shape: BoxShape.circle, color: BroColors.teal.withValues(alpha: 1 - _c.value))),
          const BroMark(size: 30),
        ]),
      ));
}
