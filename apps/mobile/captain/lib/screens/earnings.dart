import 'package:brodrive_core/brodrive_core.dart';
import 'package:material_ui/material_ui.dart';

/// Today's earnings, BroDrive balance (positive = BroDrive owes you, negative = commission due), and the ledger.
class Earnings extends StatelessWidget {
  const Earnings({super.key, required this.backend});
  final BroBackend backend;

  // Keys match the ledger `type` values written by the backend (bookings.ts, payments.ts, admin.ts).
  static const _labels = {
    'earning': 'Trip paid online', 'commission': 'Commission on cash trip', 'cancel_compensation': 'Cancellation compensation',
    'cancel_penalty': 'Cancellation penalty', 'incentive': 'Incentive', 'payout': 'Payout to bank', 'dues_paid': 'Dues paid',
    'adjustment': 'Adjustment', 'tip': 'Tip',
  };

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Earnings')),
      body: StreamBuilder<CaptainSummary?>(
        stream: backend.captainSummary(),
        builder: (context, s) {
          final sum = s.data;
          return ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(borderRadius: BorderRadius.circular(24), gradient: const LinearGradient(colors: [BroColors.teal, BroColors.tealDeep], begin: Alignment.topLeft, end: Alignment.bottomRight)),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('Today', style: t.labelLarge?.copyWith(color: BroColors.mint)),
                Text(inr(sum?.todayEarning ?? 0), style: t.displaySmall?.copyWith(color: Colors.white)),
                const SizedBox(height: 4),
                Text('${sum?.todayTrips ?? 0} trips · ${sum?.trips ?? 0} all time · ★ ${(sum?.rating ?? 5).toStringAsFixed(2)}', style: t.bodyMedium?.copyWith(color: Colors.white70)),
              ]),
            ),
            const SizedBox(height: 14),
            _Balance(backend: backend, balance: sum?.balance ?? 0),
            const SizedBox(height: 20),
            Text('Activity', style: t.titleMedium),
            const SizedBox(height: 6),
            StreamBuilder<List<LedgerEntry>>(
              stream: backend.ledger(),
              builder: (context, l) {
                final items = l.data ?? const [];
                if (items.isEmpty) return Padding(padding: const EdgeInsets.symmetric(vertical: 30), child: Text('No activity yet. Go online to get rides.', textAlign: TextAlign.center, style: t.bodyMedium));
                return Column(children: [
                  for (final e in items)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: CircleAvatar(backgroundColor: BroColors.ink3, child: Icon(e.amount >= 0 ? Icons.south_west : Icons.north_east, color: e.amount >= 0 ? BroColors.mint : BroColors.bloom, size: 20)),
                      title: Text(_labels[e.type] ?? e.type.replaceAll('_', ' ')),
                      subtitle: Text('${_date(e.at)}${e.bookingId == null ? '' : ' · ${e.bookingId}'}'),
                      trailing: Text('${e.amount >= 0 ? '+' : '−'}${inr(e.amount.abs())}', style: t.titleSmall?.copyWith(color: e.amount >= 0 ? BroColors.mint : BroColors.bloom)),
                    ),
                ]);
              },
            ),
          ]);
        },
      ),
    );
  }

  static String _date(DateTime d) {
    const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    final h = d.hour % 12 == 0 ? 12 : d.hour % 12;
    return '${d.day} ${m[d.month - 1]}, $h:${d.minute.toString().padLeft(2, '0')} ${d.hour < 12 ? 'am' : 'pm'}';
  }
}

class _Balance extends StatelessWidget {
  const _Balance({required this.backend, required this.balance});
  final BroBackend backend;
  final int balance;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final due = balance < 0;
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(color: BroColors.ink2, borderRadius: BorderRadius.circular(20), border: Border.all(color: due ? BroColors.bloom : const Color(0xFF1E5551))),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(child: Text(due ? 'Commission due to BroDrive' : 'BroDrive owes you', style: t.labelLarge)),
          Text(inr(balance.abs()), style: t.headlineSmall?.copyWith(color: due ? BroColors.bloom : BroColors.mint)),
        ]),
        const SizedBox(height: 6),
        Text(due
            ? 'You collected cash on trips, so BroDrive\'s commission is pending. Clear it to keep getting rides (limit set by BroDrive).'
            : 'Online fares and incentives build up here and are paid to your UPI / bank every week.', style: t.bodySmall),
        if (due) ...[
          const SizedBox(height: 12),
          SizedBox(width: double.infinity, child: FilledButton.icon(
            icon: const Icon(Icons.payments_outlined), label: Text('Pay ${inr(-balance)} now'),
            onPressed: () => guard(context, () async {
              final ok = await Pay.start(backend, purpose: 'dues', amount: -balance);
              if (ok && context.mounted) toast(context, backend.isDemo ? 'Demo: payment simulated' : 'Complete the payment in the checkout page. Your balance updates automatically.');
            }),
          )),
        ],
      ]),
    );
  }
}
