import 'package:brodrive_core/brodrive_core.dart';
import 'package:material_ui/material_ui.dart';

class Welcome extends StatelessWidget {
  const Welcome({super.key, required this.backend});
  final BroBackend backend;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    Widget point(IconData i, String title, String sub) => Padding(
          padding: const EdgeInsets.only(bottom: 18),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Container(width: 44, height: 44, decoration: BoxDecoration(color: BroColors.ink3, borderRadius: BorderRadius.circular(14)), child: Icon(i, color: BroColors.mint)),
            const SizedBox(width: 14),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(title, style: t.titleMedium), const SizedBox(height: 2), Text(sub, style: t.bodySmall)])),
          ]),
        );
    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(24, 20, 24, 20),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const BroWordmark(onDark: true, suffix: 'captain'),
            const Spacer(),
            Text('Your city.\nYour hours.\nYour earnings.', style: t.displaySmall?.copyWith(fontSize: 36, height: 1.08)),
            const SizedBox(height: 28),
            point(Icons.savings_outlined, 'Keep 80% or more of every fare', 'Commission is never above 20%. See it on every ride.'),
            point(Icons.account_balance_wallet_outlined, 'Paid to your UPI', 'Online fares land in your BroDrive balance. Withdraw any day.'),
            point(Icons.verified_user_outlined, 'Bike, auto, e-rickshaw or cab', 'Register with your licence, RC and permit. We verify within 48 hours.'),
            const Spacer(),
            FilledButton(
              onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => PhoneLogin(backend: backend, dark: true, header: const BroWordmark(onDark: true, suffix: 'captain')))),
              child: const Text('Start with your mobile number'),
            ),
            const SizedBox(height: 10),
            Center(child: Text('Chandigarh · Mohali · Panchkula · Zirakpur', style: t.bodySmall)),
          ]),
        ),
      ),
    );
  }
}
