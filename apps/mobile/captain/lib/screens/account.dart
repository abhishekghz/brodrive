import 'package:brodrive_core/brodrive_core.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

class Account extends StatelessWidget {
  const Account({super.key, required this.backend});
  final BroBackend backend;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Account')),
      body: StreamBuilder<Map<String, dynamic>?>(
        stream: backend.captainProfile(),
        builder: (context, s) {
          final c = s.data ?? const {};
          final p = c; // profile fields are stored flat on captains/{uid}
          final v = (c['vehicle'] as Map?) ?? const {};
          final l = (c['licence'] as Map?) ?? const {};
          final bank = (c['bank'] as Map?) ?? const {};
          final ec = (p['emergencyContact'] as Map?) ?? const {};
          final docs = (c['docs'] as Map?) ?? const {};
          return ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 30), children: [
            Row(children: [
              CircleAvatar(radius: 32, backgroundColor: BroColors.ink3, child: Text('${p['name'] ?? 'C'}'.substring(0, 1), style: t.headlineSmall?.copyWith(color: BroColors.mint))),
              const SizedBox(width: 14),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('${p['name'] ?? 'Captain'}', style: t.titleLarge),
                Text(backend.currentUser?.phone ?? '', style: t.bodySmall),
                const SizedBox(height: 6),
                const Pill('Verified captain', bg: BroColors.ink3, fg: BroColors.mint, icon: Icons.verified),
              ])),
            ]),
            const SizedBox(height: 20),
            _Card(title: 'Vehicle', icon: Icons.directions_car_outlined, rows: [
              ('Type', categoryNames[v['categoryId']] ?? '—'),
              ('Number', '${v['regNo'] ?? '—'}'),
              ('Model', [v['make'], v['model'], v['year']].whereType<Object>().join(' ')),
              ('Colour / fuel', '${v['color'] ?? '—'} · ${v['fuel'] ?? '—'}'),
              ('Permit', '${v['permitNumber'] ?? '—'}'),
            ]),
            _Card(title: 'Driving licence', icon: Icons.badge_outlined, rows: [('Number', '${l['number'] ?? '—'}'), ('Valid till', '${l['expiry'] ?? '—'}')]),
            _Card(title: 'Documents', icon: Icons.folder_outlined, rows: [
              for (final e in docs.entries) (docLabels[e.key] ?? '${e.key}', '${(e.value as Map)['status'] ?? 'uploaded'}'.replaceAll('_', ' ')),
              if (docs.isEmpty) ('Status', 'All approved'),
            ], footer: 'To change your vehicle or documents, contact support. Changes are verified again before you can drive.'),
            _Card(title: 'Payouts', icon: Icons.account_balance_outlined, rows: [
              ('UPI', '${bank['upiId'] ?? '—'}'),
              ('Bank', bank['accountNumber'] == null ? '—' : '••••${'${bank['accountNumber']}'.substring('${bank['accountNumber']}'.length - 4)} · ${bank['ifsc'] ?? ''}'),
            ]),
            _Card(title: 'Emergency contact', icon: Icons.contact_phone_outlined, rows: [('Name', '${ec['name'] ?? '—'} (${ec['relation'] ?? ''})'), ('Phone', '${ec['phone'] ?? '—'}')],
                footer: 'They get an SMS with your live location if you press SOS.'),
            const SizedBox(height: 6),
            FutureBuilder<Map<String, dynamic>>(
              future: backend.appConfig(),
              builder: (context, cfg) {
                final support = '${cfg.data?['supportPhone'] ?? '+916202123608'}';
                return Column(children: [
                  ListTile(leading: const Icon(Icons.support_agent), title: const Text('Call captain support'), subtitle: Text(support), onTap: () => launchUrl(Uri.parse('tel:$support'))),
                  ListTile(leading: const Icon(Icons.chat_outlined), title: const Text('WhatsApp support'), onTap: () => launchUrl(Uri.parse('https://wa.me/${support.replaceAll('+', '')}'), mode: LaunchMode.externalApplication)),
                  ListTile(leading: const Icon(Icons.flag_outlined), title: const Text('Report a problem'), onTap: () => reportIssue(context, backend, role: 'captain')),
                  ListTile(leading: const Icon(Icons.description_outlined), title: const Text('Captain terms & code of conduct'), onTap: () => launchUrl(Uri.parse('https://brodrive.in/captain-terms/'))),
                  ListTile(leading: const Icon(Icons.privacy_tip_outlined), title: const Text('Privacy policy'), onTap: () => launchUrl(Uri.parse('https://brodrive.in/privacy/'))),
                  ListTile(leading: const Icon(Icons.person_remove_outlined, color: BroColors.sos), title: const Text('Delete my account'), onTap: () => deleteAccountFlow(context, backend, captain: true)),
                ]);
              },
            ),
            const SizedBox(height: 10),
            OutlinedButton.icon(onPressed: () => backend.signOut(), icon: const Icon(Icons.logout), label: const Text('Sign out')),
            const SizedBox(height: 16),
            Center(child: BroWordmark(onDark: true, suffix: 'Captain')),
          ]);
        },
      ),
    );
  }
}

class _Card extends StatelessWidget {
  const _Card({required this.title, required this.icon, required this.rows, this.footer});
  final String title;
  final IconData icon;
  final List<(String, String)> rows;
  final String? footer;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: BroColors.ink2, borderRadius: BorderRadius.circular(18), border: Border.all(color: const Color(0xFF1E5551))),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [Icon(icon, color: BroColors.mint, size: 20), const SizedBox(width: 8), Text(title, style: t.titleSmall)]),
        const SizedBox(height: 10),
        for (final r in rows) Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SizedBox(width: 120, child: Text(r.$1, style: t.bodySmall)),
          Expanded(child: Text(r.$2, style: t.bodyMedium)),
        ])),
        if (footer != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(footer!, style: t.bodySmall)),
      ]),
    );
  }
}
