import 'package:brodrive_core/brodrive_core.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

/// The running ride for the captain: go to pickup → arrived → PIN → on trip → collect payment.
class TripView extends StatefulWidget {
  const TripView({super.key, required this.backend, required this.booking, required this.me, required this.trackedKm});
  final BroBackend backend;
  final Booking booking;
  final ({double lat, double lng})? me;
  final double Function() trackedKm;
  @override
  State<TripView> createState() => _TripViewState();
}

class _TripViewState extends State<TripView> {
  final _pin = TextEditingController();
  bool _busy = false;
  Booking get b => widget.booking;

  Future<void> _run(Future<void> Function() f) async {
    setState(() => _busy = true);
    try { await f(); } on AppException catch (e) { if (mounted) toast(context, e.message); } finally { if (mounted) setState(() => _busy = false); }
  }

  void _navigate(Place p) => launchUrl(Uri.parse('https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=driving'), mode: LaunchMode.externalApplication);

  Future<void> _sos() async {
    final me = widget.me ?? (lat: b.pickup.lat, lng: b.pickup.lng);
    final r = await widget.backend.sos(bookingId: b.id, lat: me.lat, lng: me.lng);
    if (!mounted) return;
    await showModalBottomSheet<void>(context: context, isScrollControlled: true, builder: (_) => _SosSheet(result: r));
  }

  Future<void> _cancel() async {
    final reason = await showModalBottomSheet<String>(context: context, builder: (_) => SafeArea(child: Column(mainAxisSize: MainAxisSize.min, children: [
          Padding(padding: const EdgeInsets.fromLTRB(20, 0, 20, 8), child: Text('Why are you cancelling?', style: Theme.of(context).textTheme.titleLarge)),
          for (final r in ['Rider not reachable', 'Rider asked to cancel', 'Vehicle breakdown', 'Safety concern', 'Pickup too far'])
            ListTile(title: Text(r), onTap: () => Navigator.pop(context, r)),
        ])));
    if (reason != null) await _run(() => widget.backend.cancelByCaptain(b.id, reason));
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final toPickup = b.status == 'accepted' || b.status == 'arrived';
    final done = b.status == 'completed';
    return Stack(children: [
      Positioned.fill(child: BroMap(dark: true, pickup: b.pickup, drop: b.drop, polyline: toPickup ? null : b.polyline,
          vehicle: widget.me == null ? null : LivePoint(widget.me!.lat, widget.me!.lng, 0, DateTime.now()), bottomPadding: 300)),
      SafeArea(child: Padding(
        padding: const EdgeInsets.fromLTRB(14, 10, 14, 0),
        child: Row(children: [
          if (!done) Expanded(child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            decoration: BoxDecoration(color: BroColors.ink2, borderRadius: BorderRadius.circular(16), border: Border.all(color: const Color(0xFF1E5551))),
            child: Row(children: [
              Icon(toPickup ? Icons.person_pin_circle_outlined : Icons.flag_outlined, color: BroColors.mint),
              const SizedBox(width: 10),
              Expanded(child: Text(toPickup ? (b.pickup.title) : (b.drop?.title ?? 'Rental trip'), maxLines: 1, overflow: TextOverflow.ellipsis, style: t.titleSmall)),
              TextButton.icon(onPressed: () => _navigate(toPickup ? b.pickup : (b.drop ?? b.pickup)), icon: const Icon(Icons.navigation_outlined, size: 18), label: const Text('Navigate')),
            ]),
          )),
          if (!done) ...[const SizedBox(width: 10), SosButton(size: 54, onTriggered: _sos)],
        ]),
      )),
      Align(alignment: Alignment.bottomCenter, child: Container(
        margin: const EdgeInsets.all(12),
        padding: const EdgeInsets.fromLTRB(18, 16, 18, 16),
        decoration: BoxDecoration(color: BroColors.ink2, borderRadius: BorderRadius.circular(24), border: Border.all(color: const Color(0xFF1E5551))),
        child: SafeArea(top: false, child: done ? _payment(t) : _panel(t, toPickup)),
      )),
    ]);
  }

  Widget _panel(TextTheme t, bool toPickup) {
    final status = {'accepted': 'Go to pickup', 'arrived': 'Waiting for rider', 'started': 'On trip'}[b.status] ?? b.status;
    return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [
        CircleAvatar(radius: 22, backgroundColor: BroColors.ink3, child: Text(b.riderName.isEmpty ? 'R' : b.riderName[0], style: t.titleMedium)),
        const SizedBox(width: 12),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(status, style: t.labelMedium?.copyWith(color: BroColors.mint)),
          Text(b.riderName.split(' ').first, style: t.titleLarge),
        ])),
        if (b.safeHer) const Padding(padding: EdgeInsets.only(right: 8), child: Pill('SafeHer', bg: BroColors.bloom, fg: Colors.white)),
        IconButton.filledTonal(onPressed: () => launchUrl(Uri.parse('tel:${b.riderPhone}')), icon: const Icon(Icons.call)),
      ]),
      const SizedBox(height: 12),
      Row(children: [
        Text(inr(b.fare), style: t.headlineSmall),
        const SizedBox(width: 8),
        Text(const {'cash': 'Collect cash', 'upi_direct': 'Rider pays you by UPI', 'online': 'Paid online', 'wallet': 'BroDrive wallet'}[b.paymentMethod] ?? '', style: t.bodySmall),
        const Spacer(),
        Text('${b.km.toStringAsFixed(1)} km', style: t.bodySmall),
      ]),
      const SizedBox(height: 14),
      if (b.status == 'accepted') ...[
        SizedBox(width: double.infinity, height: 58, child: FilledButton(onPressed: _busy ? null : () => _run(() async {
          final me = widget.me ?? (lat: b.pickup.lat, lng: b.pickup.lng);
          await widget.backend.arrived(b.id, me.lat, me.lng);
        }), child: const Text('I have arrived'))),
        TextButton(onPressed: _busy ? null : _cancel, child: const Text('Cancel ride')),
      ],
      if (b.status == 'arrived') ...[
        Text('Ask the rider for their 4-digit ride PIN', style: t.bodyMedium),
        const SizedBox(height: 10),
        Row(children: [
          Expanded(child: TextField(
            controller: _pin, keyboardType: TextInputType.number, maxLength: 4, textAlign: TextAlign.center,
            style: t.headlineSmall?.copyWith(letterSpacing: 14), inputFormatters: [FilteringTextInputFormatter.digitsOnly],
            decoration: const InputDecoration(counterText: '', hintText: '----'),
          )),
          const SizedBox(width: 10),
          SizedBox(height: 58, child: FilledButton(style: FilledButton.styleFrom(minimumSize: const Size(128, 58)), onPressed: _busy ? null : () => _run(() => widget.backend.startTrip(b.id, _pin.text)), child: const Text('Start trip'))),
        ]),
        if (widget.backend.isDemo) Padding(padding: const EdgeInsets.only(top: 6), child: Text('Demo PIN: 4719', style: t.bodySmall)),
        TextButton(onPressed: _busy ? null : _cancel, child: const Text('Rider not here? Cancel')),
      ],
      if (b.status == 'started')
        SlideToAct(label: 'Slide to end trip', onDone: () => _run(() async { await widget.backend.completeTrip(b.id, widget.trackedKm()); })),
    ]);
  }

  Widget _payment(TextTheme t) {
    final paid = b.paymentStatus == 'paid';
    final cash = b.paymentMethod == 'cash' || b.paymentMethod == 'upi_direct';
    return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('Trip complete', style: t.labelMedium?.copyWith(color: BroColors.mint)),
      Text(cash ? (b.paymentMethod == 'cash' ? 'Collect ${inr(b.fare)} in cash' : 'Collect ${inr(b.fare)} by UPI') : 'Paid ${inr(b.fare)} online', style: t.headlineSmall),
      const SizedBox(height: 4),
      Text('Your earning ${inr(b.captainEarning)}. ${cash ? 'BroDrive commission is adjusted from your balance.' : 'Added to your BroDrive balance.'}', style: t.bodySmall),
      const SizedBox(height: 12),
      ExpansionTile(tilePadding: EdgeInsets.zero, title: Text('Fare details', style: t.titleSmall), children: [
        FareTable(lines: [for (final l in b.lines) (label: l.label, amount: l.amount)], total: b.fare),
      ]),
      const SizedBox(height: 8),
      if (cash && !paid)
        SizedBox(width: double.infinity, height: 58, child: FilledButton(onPressed: _busy ? null : () => _run(() => widget.backend.confirmPayment(b.id)), child: const Text('Payment received'))),
      if (!cash || paid) ...[
        Text('Rate ${b.riderName.split(' ').first}', style: t.titleSmall),
        const SizedBox(height: 6),
        Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
          for (var i = 1; i <= 5; i++)
            IconButton(iconSize: 38, onPressed: () => _run(() async { await widget.backend.rate(b.id, i, const [], null); if (!cash) await widget.backend.confirmPayment(b.id).catchError((_) {}); }),
                icon: const Icon(Icons.star_rounded, color: Color(0xFFFACC15))),
        ]),
      ],
    ]);
  }
}

class _SosSheet extends StatelessWidget {
  const _SosSheet({required this.result});
  final SosResult result;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return SafeArea(child: Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [const Icon(Icons.emergency_share, color: BroColors.sos, size: 30), const SizedBox(width: 10), Text('SOS sent', style: t.headlineSmall)]),
        const SizedBox(height: 8),
        Text('BroDrive safety team has your live location and will call you now. Your emergency contact got an SMS with a live link.', style: t.bodyMedium),
        const SizedBox(height: 18),
        SizedBox(width: double.infinity, height: 58, child: FilledButton.icon(style: FilledButton.styleFrom(backgroundColor: BroColors.sos, foregroundColor: Colors.white),
            onPressed: () => launchUrl(Uri.parse('tel:${result.emergencyNumber}')), icon: const Icon(Icons.local_police_outlined), label: Text('Call ${result.emergencyNumber} (Police / Ambulance)'))),
        const SizedBox(height: 10),
        OutlinedButton.icon(onPressed: () => launchUrl(Uri.parse('tel:${result.supportPhone}')), icon: const Icon(Icons.support_agent), label: const Text('Call BroDrive safety team')),
      ]),
    ));
  }
}
