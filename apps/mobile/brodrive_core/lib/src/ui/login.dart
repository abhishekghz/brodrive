import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import '../backend/backend.dart';
import '../brand/colors.dart';
import '../brand/widgets.dart';

/// Phone number + OTP sign-in, shared by both apps.
class PhoneLogin extends StatefulWidget {
  const PhoneLogin({super.key, required this.backend, required this.header, this.dark = false});
  final BroBackend backend;
  final Widget header;
  final bool dark;
  @override
  State<PhoneLogin> createState() => _PhoneLoginState();
}

class _PhoneLoginState extends State<PhoneLogin> {
  final _phone = TextEditingController();
  final _otp = TextEditingController();
  bool _sent = false, _busy = false;
  String? _error;

  String get _e164 => '+91${_phone.text.replaceAll(RegExp(r'\D'), '')}';

  Future<void> _send() async {
    if (_phone.text.replaceAll(RegExp(r'\D'), '').length != 10) { setState(() => _error = 'Enter your 10-digit mobile number'); return; }
    setState(() { _busy = true; _error = null; });
    try { await widget.backend.sendOtp(_e164); setState(() => _sent = true); } on AppException catch (e) { setState(() => _error = e.message); } finally { if (mounted) setState(() => _busy = false); }
  }

  Future<void> _verify() async {
    setState(() { _busy = true; _error = null; });
    try {
      await widget.backend.verifyOtp(_otp.text.trim());
      if (mounted && Navigator.of(context).canPop()) Navigator.of(context).pop();
    } on AppException catch (e) { setState(() => _error = e.message); } finally { if (mounted) setState(() => _busy = false); }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final muted = Theme.of(context).textTheme.bodySmall?.color;
    return Scaffold(
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.fromLTRB(24, 24, 24, 24), children: [
          widget.header,
          const SizedBox(height: 36),
          Text(_sent ? 'Enter the code' : 'Your mobile number', style: t.headlineSmall),
          const SizedBox(height: 6),
          Text(_sent ? 'Sent by SMS to $_e164' : 'We will send a one-time code to verify it.', style: t.bodyMedium?.copyWith(color: muted)),
          const SizedBox(height: 22),
          if (!_sent)
            TextField(
              controller: _phone, autofocus: true, keyboardType: TextInputType.phone, style: t.titleLarge,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(10)],
              decoration: InputDecoration(prefixIcon: Padding(padding: const EdgeInsets.fromLTRB(16, 14, 8, 14), child: Text('+91', style: t.titleLarge)), hintText: '98765 43210'),
              onSubmitted: (_) => _send(),
            )
          else
            TextField(
              controller: _otp, autofocus: true, keyboardType: TextInputType.number, textAlign: TextAlign.center,
              style: t.headlineMedium?.copyWith(letterSpacing: 12), maxLength: 6,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly],
              decoration: const InputDecoration(counterText: '', hintText: '------'),
              onChanged: (v) { if (v.length == 6 || (widget.backend.isDemo && v.length == 4)) _verify(); },
            ),
          if (_error != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_error!, style: t.bodyMedium?.copyWith(color: BroColors.sos))),
          const SizedBox(height: 20),
          FilledButton(onPressed: _busy ? null : (_sent ? _verify : _send),
              child: _busy ? const SizedBox.square(dimension: 22, child: CircularProgressIndicator(strokeWidth: 2.5)) : Text(_sent ? 'Verify and continue' : 'Get OTP')),
          if (_sent) TextButton(onPressed: _busy ? null : () => setState(() { _sent = false; _otp.clear(); }), child: const Text('Change number')),
          const SizedBox(height: 16),
          if (widget.backend.isDemo) Pill('Demo mode · OTP is 1234', bg: BroColors.bloomSoft, fg: BroColors.bloom, icon: Icons.science_outlined),
          const SizedBox(height: 12),
          Text('By continuing you agree to BroDrive\'s Terms and Privacy Policy. We use your number only for rides and safety.', style: t.bodySmall),
        ]),
      ),
    );
  }
}
