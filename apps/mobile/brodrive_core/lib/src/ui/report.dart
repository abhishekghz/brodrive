import 'package:material_ui/material_ui.dart';
import '../backend/backend.dart';
import '../brand/widgets.dart';

/// "Report an issue" sheet used by both apps. Creates a support ticket for the BroDrive team.
Future<void> reportIssue(BuildContext context, BroBackend backend, {required String role, String? bookingId}) async {
  final subjects = role == 'captain'
      ? const ['Payout or balance', 'Rider behaviour', 'Fare or commission', 'App problem', 'Document / verification', 'Something else']
      : const ['Fare or payment', 'Captain behaviour', 'Lost item', 'Safety concern', 'App problem', 'Something else'];
  String? subject;
  final text = TextEditingController();
  final sent = await showModalBottomSheet<bool>(
    context: context, isScrollControlled: true,
    builder: (c) => StatefulBuilder(builder: (c, set) {
      final t = Theme.of(c).textTheme;
      return Padding(
        padding: EdgeInsets.fromLTRB(20, 0, 20, 20 + MediaQuery.viewInsetsOf(c).bottom),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(bookingId == null ? 'How can we help?' : 'Report an issue with this ride', style: t.titleLarge),
          if (bookingId != null) Text(bookingId, style: t.bodySmall),
          const SizedBox(height: 12),
          Wrap(spacing: 8, runSpacing: 8, children: [for (final s in subjects) ChoiceChip(label: Text(s), selected: subject == s, onSelected: (_) => set(() => subject = s))]),
          const SizedBox(height: 12),
          TextField(controller: text, maxLines: 4, maxLength: 2000, decoration: const InputDecoration(hintText: 'Tell us what happened')),
          const SizedBox(height: 8),
          SizedBox(width: double.infinity, child: FilledButton(
            onPressed: () { if (subject != null && text.text.trim().length >= 5) Navigator.pop(c, true); },
            child: const Text('Send to BroDrive support'),
          )),
          const SizedBox(height: 6),
          Text('For emergencies during a ride, use SOS or call 112.', style: t.bodySmall),
        ]),
      );
    }),
  );
  if (sent != true || !context.mounted) return;
  try {
    await backend.createTicket(role: role, subject: subject!, message: text.text.trim(), bookingId: bookingId);
    if (context.mounted) toast(context, 'Sent. Our team usually replies within a few hours.');
  } on AppException catch (e) {
    if (context.mounted) toast(context, e.message);
  } catch (_) {
    if (context.mounted) toast(context, 'Could not send. Please try again or call support.');
  }
}
