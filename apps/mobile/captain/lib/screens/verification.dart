import 'package:brodrive_core/brodrive_core.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

class Verification extends StatelessWidget {
  const Verification({super.key, required this.backend, required this.status});
  final BroBackend backend;
  final String status;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final suspended = status == 'suspended';
    final stage = status == 'under_review' ? 1 : 0;
    Widget step(int i, String title, String sub) {
      final done = i < stage, now = i == stage;
      return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Column(children: [
          Container(width: 26, height: 26, decoration: BoxDecoration(shape: BoxShape.circle, color: done ? BroColors.mint : now ? BroColors.bloom : BroColors.ink3),
              child: Icon(done ? Icons.check : Icons.circle, size: done ? 16 : 8, color: done ? BroColors.ink : Colors.white)),
          if (i < 2) Container(width: 2, height: 46, color: done ? BroColors.mint : BroColors.ink3),
        ]),
        const SizedBox(width: 14),
        Expanded(child: Padding(padding: const EdgeInsets.only(top: 2), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(title, style: t.titleMedium?.copyWith(color: i > stage ? const Color(0xFF9DB8B4) : null)), Text(sub, style: t.bodySmall),
        ]))),
      ]);
    }
    return Scaffold(
      appBar: AppBar(title: const BroWordmark(onDark: true, size: 20, suffix: 'captain'), actions: [IconButton(onPressed: backend.signOut, icon: const Icon(Icons.logout))]),
      body: SafeArea(child: ListView(padding: const EdgeInsets.all(24), children: [
        if (suspended) ...[
          const Icon(Icons.pause_circle_outline, size: 56, color: BroColors.warning), const SizedBox(height: 16),
          Text('Your account is on hold', style: t.headlineSmall), const SizedBox(height: 8),
          Text('Our team paused your account. Please call support to know why and what to do next.', style: t.bodyMedium),
        ] else ...[
          Text('We are checking your papers', style: t.headlineSmall), const SizedBox(height: 8),
          Text('Usually within 48 hours. We will notify you as soon as you can go online.', style: t.bodyMedium), const SizedBox(height: 28),
          step(0, 'Submitted', 'Profile, vehicle and documents received'),
          step(1, 'Verification', 'Licence, RC, permit, insurance and background check'),
          step(2, 'Ready to drive', 'Short safety training video, then go online'),
          const SizedBox(height: 28),
          Card(child: Padding(padding: const EdgeInsets.all(16), child: Row(children: [
            const Icon(Icons.lightbulb_outline, color: BroColors.mint), const SizedBox(width: 12),
            Expanded(child: Text('Tip: keep your original licence, RC and permit in the vehicle. Police may ask for them during checks.', style: t.bodySmall)),
          ]))),
        ],
        const SizedBox(height: 24),
        OutlinedButton.icon(onPressed: () => launchUrl(Uri.parse('tel:+916202123608')), icon: const Icon(Icons.call_outlined), label: const Text('Call captain support')),
        if (backend.isDemo) Padding(padding: const EdgeInsets.only(top: 16), child: Center(child: Pill('Demo: approval happens automatically in a few seconds', bg: BroColors.ink3, fg: BroColors.mint))),
      ])),
    );
  }
}
