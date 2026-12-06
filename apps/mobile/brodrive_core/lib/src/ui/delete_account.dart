import 'package:material_ui/material_ui.dart';
import '../backend/backend.dart';
import '../brand/colors.dart';
import '../brand/widgets.dart';

/// "Delete my account" flow shared by both apps (required by the App Store and Play Store).
/// Asks twice, then deletes on the server. The server refuses during a ride or with money unsettled.
Future<void> deleteAccountFlow(BuildContext context, BroBackend backend, {required bool captain}) async {
  final what = captain
      ? 'Your captain profile, documents, vehicle details and sign-in will be deleted. You will need to register and be verified again to drive with BroDrive.'
      : 'Your profile, saved places, emergency contacts and sign-in will be deleted.';
  final typed = TextEditingController();
  final ok = await showDialog<bool>(
    context: context,
    builder: (c) => StatefulBuilder(builder: (c, set) => AlertDialog(
      title: const Text('Delete your account?'),
      content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(what),
        const SizedBox(height: 10),
        const Text('Past ride receipts are kept without your name or phone number, because tax and payment law needs them.'),
        const SizedBox(height: 14),
        const Text('Type DELETE to confirm', style: TextStyle(fontWeight: FontWeight.w700)),
        const SizedBox(height: 6),
        TextField(controller: typed, autofocus: true, textCapitalization: TextCapitalization.characters, onChanged: (_) => set(() {}),
            decoration: const InputDecoration(hintText: 'DELETE')),
      ]),
      actions: [
        TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Keep my account')),
        FilledButton(
          style: FilledButton.styleFrom(backgroundColor: BroColors.sos),
          onPressed: typed.text.trim().toUpperCase() == 'DELETE' ? () => Navigator.pop(c, true) : null,
          child: const Text('Delete'),
        ),
      ],
    )),
  );
  if (ok != true || !context.mounted) return;
  final nav = Navigator.of(context);
  showDialog<void>(context: context, barrierDismissible: false, builder: (_) => const Center(child: CircularProgressIndicator()));
  try {
    await backend.deleteAccount();
    nav.popUntil((r) => r.isFirst);
  } on AppException catch (e) {
    nav.pop();
    if (context.mounted) toast(context, e.message);
  }
}
