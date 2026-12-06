import 'package:brodrive_core/brodrive_core.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

/// Profile, safety settings (emergency contacts, SafeHer, auto-share at night) and help.
class Account extends StatelessWidget {
  const Account({super.key, required this.backend, this.safety = false});
  final BroBackend backend;
  final bool safety;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: Text(safety ? 'Safety' : 'Profile & help')),
      body: StreamBuilder<Map<String, dynamic>?>(
        stream: backend.riderProfile(),
        builder: (context, s) {
          final p = s.data ?? const {};
          final contacts = [for (final c in (p['emergencyContacts'] as List? ?? const [])) Map<String, dynamic>.from(c as Map)];
          Future<void> save(Map<String, dynamic> d) => guard(context, () => backend.saveRiderProfile(d));
          final safetyCards = <Widget>[
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(color: BroColors.sosSoft, borderRadius: BorderRadius.circular(18)),
              child: Row(children: [
                const Icon(Icons.emergency_share, color: BroColors.sos),
                const SizedBox(width: 12),
                Expanded(child: Text('During a ride, press and hold SOS for 2 seconds. Our 24x7 safety team gets your live location, your contacts get an SMS, and you can call 112 in one tap.', style: t.bodySmall?.copyWith(color: BroColors.text))),
              ]),
            ),
            const SizedBox(height: 16),
            Text('Emergency contacts', style: t.titleMedium),
            for (final c in contacts)
              ListTile(contentPadding: EdgeInsets.zero, leading: const CircleAvatar(backgroundColor: BroColors.tealSoft, child: Icon(Icons.person, color: BroColors.teal)),
                  title: Text('${c['name']}'), subtitle: Text('${c['phone']}'),
                  trailing: IconButton(icon: const Icon(Icons.delete_outline), onPressed: () => save({'emergencyContacts': [for (final x in contacts) if (x['phone'] != c['phone']) x]}))),
            if (contacts.length < 5) TextButton.icon(onPressed: () => _addContact(context, contacts, save), icon: const Icon(Icons.add), label: const Text('Add contact')),
            const SizedBox(height: 8),
            SwitchListTile(contentPadding: EdgeInsets.zero, value: p['autoShareNight'] == true, onChanged: (v) => save({'autoShareNight': v}),
                title: const Text('Auto-share rides with contacts'), subtitle: const Text('Your emergency contacts get a live link every time you ride.')),
            if (p['gender'] == 'female')
              SwitchListTile(contentPadding: EdgeInsets.zero, value: p['safeHerDefault'] == true, onChanged: (v) => save({'safeHerDefault': v}),
                  title: const Text('SafeHer by default'), subtitle: const Text('Prefer women captains when one is nearby.')),
            const SizedBox(height: 8),
            Text('Every captain is verified (licence, RC, permit, Aadhaar) before their first ride. Rides start only with your 4-digit PIN, and we alert our team if a trip stops for long or leaves the route.', style: t.bodySmall),
          ];
          if (safety) return ListView(padding: const EdgeInsets.all(16), children: safetyCards);
          return ListView(padding: const EdgeInsets.all(16), children: [
            ListTile(contentPadding: EdgeInsets.zero,
                leading: CircleAvatar(radius: 26, backgroundColor: BroColors.tealSoft, child: Text('${p['name'] ?? 'R'}'.substring(0, 1), style: t.titleLarge?.copyWith(color: BroColors.teal))),
                title: Text('${p['name'] ?? ''}', style: t.titleMedium), subtitle: Text([backend.currentUser?.phone ?? '', if ((p['email'] ?? '') != '') p['email']].join(' · ')),
                trailing: IconButton(icon: const Icon(Icons.edit_outlined), onPressed: () => _editName(context, p, save))),
            const Divider(height: 28),
            ...safetyCards,
            const Divider(height: 28),
            FutureBuilder<Map<String, dynamic>>(future: backend.appConfig(), builder: (context, cfg) {
              final support = '${cfg.data?['supportPhone'] ?? '+916202123608'}';
              return Column(children: [
                ListTile(contentPadding: EdgeInsets.zero, leading: const Icon(Icons.support_agent), title: const Text('Call support'), subtitle: Text(support), onTap: () => launchUrl(Uri.parse('tel:$support'))),
                ListTile(contentPadding: EdgeInsets.zero, leading: const Icon(Icons.chat_outlined), title: const Text('Chat on WhatsApp'), onTap: () => launchUrl(Uri.parse('https://wa.me/${support.replaceAll('+', '')}'), mode: LaunchMode.externalApplication)),
                ListTile(contentPadding: EdgeInsets.zero, leading: const Icon(Icons.flag_outlined), title: const Text('Report a problem'), subtitle: const Text('Our team replies in the app'), onTap: () => reportIssue(context, backend, role: 'rider')),
                ListTile(contentPadding: EdgeInsets.zero, leading: const Icon(Icons.description_outlined), title: const Text('Terms of service'), onTap: () => launchUrl(Uri.parse('https://brodrive.in/terms/'))),
                ListTile(contentPadding: EdgeInsets.zero, leading: const Icon(Icons.privacy_tip_outlined), title: const Text('Privacy policy'), onTap: () => launchUrl(Uri.parse('https://brodrive.in/privacy/'))),
                ListTile(contentPadding: EdgeInsets.zero, leading: const Icon(Icons.person_remove_outlined), title: const Text('Delete my account'),
                    onTap: () => launchUrl(Uri.parse('https://wa.me/${support.replaceAll('+', '')}?text=${Uri.encodeComponent('Please delete my BroDrive account ${backend.currentUser?.phone ?? ''}')}'), mode: LaunchMode.externalApplication)),
              ]);
            }),
            const SizedBox(height: 10),
            OutlinedButton.icon(onPressed: () { Navigator.of(context).popUntil((r) => r.isFirst); backend.signOut(); }, icon: const Icon(Icons.logout), label: const Text('Sign out')),
          ]);
        },
      ),
    );
  }

  Future<void> _editName(BuildContext context, Map p, Future<void> Function(Map<String, dynamic>) save) async {
    final name = TextEditingController(text: '${p['name'] ?? ''}'), email = TextEditingController(text: '${p['email'] ?? ''}');
    final ok = await showModalBottomSheet<bool>(context: context, isScrollControlled: true, builder: (c) => Padding(
          padding: EdgeInsets.fromLTRB(20, 0, 20, 20 + MediaQuery.viewInsetsOf(c).bottom),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            TextField(controller: name, decoration: const InputDecoration(labelText: 'Name')),
            const SizedBox(height: 10),
            TextField(controller: email, keyboardType: TextInputType.emailAddress, decoration: const InputDecoration(labelText: 'Email')),
            const SizedBox(height: 14),
            SizedBox(width: double.infinity, child: FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Save'))),
          ]),
        ));
    if (ok == true && name.text.trim().length >= 2) await save({'name': name.text.trim(), 'email': email.text.trim()});
  }

  Future<void> _addContact(BuildContext context, List<Map<String, dynamic>> contacts, Future<void> Function(Map<String, dynamic>) save) async {
    final name = TextEditingController(), phone = TextEditingController();
    final ok = await showModalBottomSheet<bool>(context: context, isScrollControlled: true, builder: (c) => Padding(
          padding: EdgeInsets.fromLTRB(20, 0, 20, 20 + MediaQuery.viewInsetsOf(c).bottom),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            TextField(controller: name, textCapitalization: TextCapitalization.words, decoration: const InputDecoration(labelText: 'Name')),
            const SizedBox(height: 10),
            TextField(controller: phone, keyboardType: TextInputType.phone, maxLength: 10, decoration: const InputDecoration(labelText: 'Mobile number', prefixText: '+91 ', counterText: '')),
            const SizedBox(height: 14),
            SizedBox(width: double.infinity, child: FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Add'))),
          ]),
        ));
    final d = phone.text.replaceAll(RegExp(r'\D'), '');
    if (ok == true && d.length == 10) await save({'emergencyContacts': [...contacts, {'name': name.text.trim().isEmpty ? 'Contact' : name.text.trim(), 'phone': '+91$d'}]});
  }
}
