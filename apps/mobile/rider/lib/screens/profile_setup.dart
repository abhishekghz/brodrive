import 'package:brodrive_core/brodrive_core.dart';
import 'package:material_ui/material_ui.dart';

class ProfileSetup extends StatefulWidget {
  const ProfileSetup({super.key, required this.backend});
  final BroBackend backend;
  @override
  State<ProfileSetup> createState() => _ProfileSetupState();
}

class _ProfileSetupState extends State<ProfileSetup> {
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _ecName = TextEditingController();
  final _ecPhone = TextEditingController();
  String? _gender;
  bool _busy = false;

  Future<void> _save() async {
    if (_name.text.trim().length < 2) { toast(context, 'Please enter your name'); return; }
    final ecDigits = _ecPhone.text.replaceAll(RegExp(r'\D'), '');
    if (ecDigits.isNotEmpty && ecDigits.length != 10) { toast(context, 'Emergency contact number should be 10 digits'); return; }
    setState(() => _busy = true);
    await guard(context, () => widget.backend.saveRiderProfile({
          'name': _name.text.trim(),
          if (_email.text.trim().isNotEmpty) 'email': _email.text.trim(),
          if (_gender != null) 'gender': _gender,
          'emergencyContacts': [if (ecDigits.length == 10) {'name': _ecName.text.trim().isEmpty ? 'Emergency contact' : _ecName.text.trim(), 'phone': '+91$ecDigits'}],
          'createdAt': DateTime.now().millisecondsSinceEpoch,
        }));
    if (mounted) setState(() => _busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Scaffold(
      body: SafeArea(child: ListView(padding: const EdgeInsets.fromLTRB(24, 24, 24, 24), children: [
        const BroMark(size: 44),
        const SizedBox(height: 20),
        Text('A little about you', style: t.headlineMedium),
        const SizedBox(height: 6),
        Text('Your captain sees only your first name.', style: t.bodyMedium?.copyWith(color: BroColors.muted)),
        const SizedBox(height: 24),
        TextField(controller: _name, textCapitalization: TextCapitalization.words, decoration: const InputDecoration(labelText: 'Full name')),
        const SizedBox(height: 14),
        TextField(controller: _email, keyboardType: TextInputType.emailAddress, decoration: const InputDecoration(labelText: 'Email (for receipts, optional)')),
        const SizedBox(height: 18),
        Text('Gender', style: t.titleSmall),
        const SizedBox(height: 8),
        Wrap(spacing: 8, children: [
          for (final g in const [('female', 'Woman'), ('male', 'Man'), ('other', 'Other')])
            ChoiceChip(label: Text(g.$2), selected: _gender == g.$1, onSelected: (_) => setState(() => _gender = g.$1)),
        ]),
        if (_gender == 'female') Padding(padding: const EdgeInsets.only(top: 8), child: Text('You can turn on SafeHer to be matched with women captains when available.', style: t.bodySmall?.copyWith(color: BroColors.bloom))),
        const SizedBox(height: 24),
        Row(children: [const Icon(Icons.shield_outlined, color: BroColors.teal), const SizedBox(width: 8), Text('Emergency contact', style: t.titleMedium)]),
        const SizedBox(height: 4),
        Text('If you press SOS, they get an SMS with your live location.', style: t.bodySmall),
        const SizedBox(height: 12),
        TextField(controller: _ecName, textCapitalization: TextCapitalization.words, decoration: const InputDecoration(labelText: 'Name')),
        const SizedBox(height: 12),
        TextField(controller: _ecPhone, keyboardType: TextInputType.phone, maxLength: 10, decoration: const InputDecoration(labelText: 'Mobile number', prefixText: '+91 ', counterText: '')),
        const SizedBox(height: 28),
        FilledButton(onPressed: _busy ? null : _save, child: Text(_busy ? 'Saving…' : 'Start riding')),
      ])),
    );
  }
}
