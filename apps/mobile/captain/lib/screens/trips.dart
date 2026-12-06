import 'package:brodrive_core/brodrive_core.dart';
import 'package:material_ui/material_ui.dart';

class Trips extends StatelessWidget {
  const Trips({super.key, required this.backend});
  final BroBackend backend;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Trips')),
      body: StreamBuilder<List<Booking>>(
        stream: backend.captainHistory(),
        builder: (context, s) {
          final list = s.data ?? const [];
          if (s.connectionState == ConnectionState.waiting && list.isEmpty) return const Center(child: CircularProgressIndicator());
          if (list.isEmpty) return Center(child: Text('Your completed trips will show here.', style: t.bodyMedium));
          return ListView.separated(
            padding: const EdgeInsets.all(16), itemCount: list.length, separatorBuilder: (_, _) => const SizedBox(height: 10),
            itemBuilder: (context, i) {
              final b = list[i];
              final cancelled = b.status == 'cancelled' || b.status == 'expired';
              return Material(
                color: BroColors.ink2, borderRadius: BorderRadius.circular(18),
                child: InkWell(
                  borderRadius: BorderRadius.circular(18),
                  onTap: () => showModalBottomSheet<void>(context: context, isScrollControlled: true, builder: (_) => _TripDetail(b: b, backend: backend)),
                  child: Padding(padding: const EdgeInsets.all(14), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      Text('${b.id} · ${_when(b.createdAt)}', style: t.bodySmall),
                      const Spacer(),
                      cancelled ? const Pill('Cancelled', bg: BroColors.ink3, fg: BroColors.bloom) : Text(inr(b.captainEarning), style: t.titleMedium?.copyWith(color: BroColors.mint)),
                    ]),
                    const SizedBox(height: 8),
                    RouteStops(from: b.pickup.title, to: b.drop?.title, dense: true),
                  ])),
                ),
              );
            },
          );
        },
      ),
    );
  }

  static String _when(DateTime d) => '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')} ${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';
}

class _TripDetail extends StatelessWidget {
  const _TripDetail({required this.b, required this.backend});
  final Booking b;
  final BroBackend backend;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return SafeArea(child: Padding(padding: const EdgeInsets.fromLTRB(20, 0, 20, 20), child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('Trip ${b.id}', style: t.titleLarge),
      const SizedBox(height: 4),
      Text('${categoryNames[b.categoryId] ?? b.categoryId} · ${b.km.toStringAsFixed(1)} km · ${b.minutes} min · ${b.paymentMethod.replaceAll('_', ' ')}', style: t.bodySmall),
      const SizedBox(height: 14),
      RouteStops(from: b.pickup.address, to: b.drop?.address),
      const SizedBox(height: 14),
      if (b.cancelReason != null) Text('Cancelled: ${b.cancelReason}', style: t.bodyMedium?.copyWith(color: BroColors.bloom))
      else ...[
        FareTable(lines: [for (final l in b.lines) (label: l.label, amount: l.amount)], total: b.fare, totalLabel: 'Rider paid'),
        const Divider(height: 24),
        Row(children: [Text('Your earning', style: t.titleSmall), const Spacer(), Text(inr(b.captainEarning), style: t.titleMedium?.copyWith(color: BroColors.mint))]),
      ],
      const SizedBox(height: 12),
      SizedBox(width: double.infinity, child: OutlinedButton.icon(icon: const Icon(Icons.flag_outlined), label: const Text('Report an issue'),
          onPressed: () { final nav = Navigator.of(context); nav.pop(); reportIssue(nav.context, backend, role: 'captain', bookingId: b.id); })),
    ])));
  }
}
