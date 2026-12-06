import 'package:brodrive_core/brodrive_core.dart';
import 'package:material_ui/material_ui.dart';

class Wallet extends StatefulWidget {
  const Wallet({super.key, required this.backend});
  final BroBackend backend;
  @override
  State<Wallet> createState() => _WalletState();
}

class _WalletState extends State<Wallet> {
  int _amount = 500;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Wallet & payments')),
      body: StreamBuilder<Map<String, dynamic>?>(
        stream: widget.backend.riderProfile(),
        builder: (context, s) {
          final bal = ((s.data?['wallet'] as num?) ?? 0).toInt();
          return ListView(padding: const EdgeInsets.all(16), children: [
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(borderRadius: BorderRadius.circular(24), gradient: const LinearGradient(colors: [BroColors.teal, BroColors.tealDeep], begin: Alignment.topLeft, end: Alignment.bottomRight)),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('BroDrive wallet', style: t.labelLarge?.copyWith(color: BroColors.mint)),
                const SizedBox(height: 4),
                Text(inr(bal), style: t.displaySmall?.copyWith(color: Colors.white)),
                const SizedBox(height: 4),
                Text('Auto-pays your rides. Refunds land here instantly.', style: t.bodySmall?.copyWith(color: Colors.white70)),
              ]),
            ),
            const SizedBox(height: 20),
            Text('Add money', style: t.titleMedium),
            const SizedBox(height: 10),
            Wrap(spacing: 8, children: [
              for (final a in const [200, 500, 1000, 2000]) ChoiceChip(label: Text(inr(a)), selected: _amount == a, onSelected: (_) => setState(() => _amount = a)),
            ]),
            const SizedBox(height: 12),
            FilledButton.icon(
              icon: const Icon(Icons.add), label: Text('Add ${inr(_amount)}'),
              onPressed: () => guard(context, () async {
                await Pay.start(widget.backend, purpose: 'wallet', amount: _amount);
                if (context.mounted) toast(context, widget.backend.isDemo ? 'Demo: top-up simulated' : 'Finish the payment in checkout. Your balance updates automatically.');
              }),
            ),
            const SizedBox(height: 28),
            Text('Ways to pay', style: t.titleMedium),
            const SizedBox(height: 6),
            for (final m in const [
              (Icons.payments_outlined, 'Cash', 'Pay the captain at drop.'),
              (Icons.qr_code_2, 'UPI to captain', 'Scan the captain\'s QR with GPay, PhonePe, Paytm or BHIM.'),
              (Icons.credit_card, 'Pay online', 'UPI apps, debit/credit cards, netbanking and wallets via Razorpay. Card details are never stored by BroDrive.'),
              (Icons.account_balance_wallet_outlined, 'BroDrive wallet', 'Pre-paid balance, debited automatically after each ride.'),
            ])
              ListTile(contentPadding: EdgeInsets.zero, leading: CircleAvatar(backgroundColor: BroColors.tealSoft, child: Icon(m.$1, color: BroColors.teal)), title: Text(m.$2), subtitle: Text(m.$3)),
          ]);
        },
      ),
    );
  }
}
