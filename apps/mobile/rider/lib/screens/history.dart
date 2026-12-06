import 'package:brodrive_core/brodrive_core.dart';
import 'package:material_ui/material_ui.dart';
import 'ride.dart';

class History extends StatelessWidget {
  const History({super.key, required this.backend});
  final BroBackend backend;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Your rides')),
      body: StreamBuilder<List<Booking>>(
        stream: backend.riderHistory(),
        builder: (context, s) {
          final list = s.data ?? const [];
          if (s.connectionState == ConnectionState.waiting && list.isEmpty) return const Center(child: CircularProgressIndicator());
          if (list.isEmpty) return Center(child: Text('No rides yet. Your first one is a tap away.', style: t.bodyMedium));
          return ListView.separated(
            padding: const EdgeInsets.all(16), itemCount: list.length, separatorBuilder: (_, _) => const SizedBox(height: 10),
            itemBuilder: (context, i) {
              final b = list[i];
              final String? status = b.status == 'completed' ? null : b.isActive ? 'In progress' : (const {'cancelled': 'Cancelled', 'expired': 'No captain found'}[b.status] ?? b.status);
              return Material(
                color: Colors.white, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18), side: const BorderSide(color: BroColors.line)),
                child: InkWell(
                  borderRadius: BorderRadius.circular(18),
                  onTap: () => b.isActive
                      ? Navigator.of(context).push(MaterialPageRoute(builder: (_) => RideScreen(backend: backend, bookingId: b.id)))
                      : showModalBottomSheet<void>(context: context, isScrollControlled: true, builder: (_) => _Receipt(b: b, backend: backend)),
                  child: Padding(padding: const EdgeInsets.all(14), child: Row(children: [
                    VehicleIcon(b.categoryId, size: 48),
                    const SizedBox(width: 12),
                    Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(b.drop?.title ?? 'Rental from ${b.pickup.title}', maxLines: 1, overflow: TextOverflow.ellipsis, style: t.titleSmall),
                      Text('${_when(b.createdAt)} · from ${b.pickup.title}', maxLines: 1, overflow: TextOverflow.ellipsis, style: t.bodySmall),
                    ])),
                    const SizedBox(width: 8),
                    status == null ? Text(inr(b.fare), style: t.titleMedium) : Pill(status, bg: BroColors.paper, fg: BroColors.muted),
                  ])),
                ),
              );
            },
          );
        },
      ),
    );
  }

  static String _when(DateTime d) {
    const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return '${d.day} ${m[d.month - 1]}';
  }
}

class _Receipt extends StatelessWidget {
  const _Receipt({required this.b, required this.backend});
  final Booking b;
  final BroBackend backend;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return SafeArea(child: Padding(padding: const EdgeInsets.fromLTRB(20, 0, 20, 20), child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [const BroMark(size: 32), const SizedBox(width: 10), Expanded(child: Text('Ride ${b.id}', style: t.titleLarge))]),
      const SizedBox(height: 6),
      Text('${categoryNames[b.categoryId] ?? b.categoryId} · ${b.km.toStringAsFixed(1)} km · ${b.minutes} min', style: t.bodySmall),
      const SizedBox(height: 14),
      RouteStops(from: b.pickup.address, to: b.drop?.address),
      const SizedBox(height: 14),
      if (b.status == 'completed') FareTable(lines: [for (final l in b.lines) (label: l.label, amount: l.amount)], total: b.fare, totalLabel: 'Total paid')
      else Text(b.cancelReason == null ? 'This ride did not happen.' : 'Cancelled: ${b.cancelReason}', style: t.bodyMedium),
      const SizedBox(height: 10),
      Text('GST invoice is emailed if your email is on your profile.', style: t.bodySmall),
      const SizedBox(height: 8),
      SizedBox(width: double.infinity, child: OutlinedButton.icon(icon: const Icon(Icons.flag_outlined), label: const Text('Report an issue with this ride'),
          onPressed: () { final nav = Navigator.of(context); nav.pop(); reportIssue(nav.context, backend, role: 'rider', bookingId: b.id); })),
    ])));
  }
}
