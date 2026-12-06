import 'package:brodrive_core/brodrive_core.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';

/// Five short steps. Each step saves on "Next" so a captain can stop and come back later.
class Register extends StatefulWidget {
  const Register({super.key, required this.backend, required this.profile, this.rejected = false});
  final BroBackend backend;
  final Map<String, dynamic> profile;
  final bool rejected;
  @override
  State<Register> createState() => _RegisterState();
}

class _RegisterState extends State<Register> {
  int _step = 0;
  bool _busy = false;
  final _forms = List.generate(5, (_) => GlobalKey<FormState>());

  // About you
  late final _name = TextEditingController(text: widget.profile['name'] as String?);
  late final _dob = TextEditingController(text: widget.profile['dob'] as String?);
  late String _gender = '${widget.profile['gender'] ?? 'male'}';
  late String _city = '${widget.profile['city'] ?? 'Chandigarh'}';
  late final _address = TextEditingController(text: widget.profile['address'] as String?);
  late final _email = TextEditingController(text: widget.profile['email'] as String?);
  final _ecName = TextEditingController(), _ecPhone = TextEditingController();
  String _ecRel = 'Family';
  // Vehicle
  late String _cat = '${(widget.profile['vehicle'] as Map?)?['categoryId'] ?? 'auto'}';
  final _reg = TextEditingController(), _make = TextEditingController(), _model = TextEditingController(), _year = TextEditingController(), _color = TextEditingController();
  String _fuel = 'cng', _own = 'own', _permit = 'auto_permit';
  final _permitNo = TextEditingController(), _permitExp = TextEditingController(), _insExp = TextEditingController(), _pucExp = TextEditingController(), _fitExp = TextEditingController();
  // Licence & KYC
  final _dl = TextEditingController(), _dlExp = TextEditingController(), _aadhaar4 = TextEditingController(), _pan = TextEditingController();
  String _dlState = 'Chandigarh';
  // Payout
  final _upi = TextEditingController(), _acct = TextEditingController(), _ifsc = TextEditingController(), _acctName = TextEditingController();
  bool _agree = false;
  // Docs
  CaptainState? _state;
  final _uploading = <String>{};

  static const _steps = ['About you', 'Vehicle', 'Licence & ID', 'Documents', 'Payouts'];

  @override
  void initState() {
    super.initState();
    _refresh();
  }

  Future<void> _refresh() async { final s = await widget.backend.captainState(); if (mounted) setState(() => _state = s); }

  String? _req(String? v) => (v == null || v.trim().isEmpty) ? 'Required' : null;
  String? _date(String? v) => v == null || !RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(v) ? 'Pick a date' : null;

  Future<void> _pickDate(TextEditingController c, {bool past = false}) async {
    final now = DateTime.now();
    final d = await showDatePicker(context: context, firstDate: past ? DateTime(1950) : now.subtract(const Duration(days: 30)), lastDate: past ? DateTime(now.year - 18, now.month, now.day) : DateTime(now.year + 20),
        initialDate: past ? DateTime(1990) : now.add(const Duration(days: 180)));
    if (d != null) c.text = d.toIso8601String().substring(0, 10);
  }

  Map<String, dynamic> _payload() => switch (_step) {
        0 => {'profile': {'name': _name.text.trim(), 'dob': _dob.text, 'gender': _gender, 'city': _city, 'address': _address.text.trim(), 'email': _email.text.trim(),
            'emergencyContact': {'name': _ecName.text.trim(), 'phone': '+91${_ecPhone.text.trim()}', 'relation': _ecRel}}},
        1 => {'vehicle': {'categoryId': _cat, 'regNo': _reg.text.trim(), 'make': _make.text.trim(), 'model': _model.text.trim(), 'year': int.tryParse(_year.text) ?? 2020, 'color': _color.text.trim(),
            'fuel': _fuel, 'ownership': _own, 'permitType': _permit, if (_permitNo.text.isNotEmpty) 'permitNumber': _permitNo.text.trim(), if (_permitExp.text.isNotEmpty) 'permitExpiry': _permitExp.text,
            'insuranceExpiry': _insExp.text, if (_pucExp.text.isNotEmpty) 'pucExpiry': _pucExp.text, if (_fitExp.text.isNotEmpty) 'fitnessExpiry': _fitExp.text}},
        2 => {'licence': {'number': _dl.text.trim(), 'expiry': _dlExp.text, 'issuedState': _dlState, 'vehicleClasses': [_cat == 'bike' ? 'MCWG' : _cat == 'auto' || _cat == 'erick' ? '3W-TR' : 'LMV-TR']},
            'kyc': {'aadhaarLast4': _aadhaar4.text.trim(), 'pan': _pan.text.trim().toUpperCase()}},
        4 => {'bank': {if (_upi.text.isNotEmpty) 'upiId': _upi.text.trim(), if (_acct.text.isNotEmpty) 'accountNumber': _acct.text.trim(), if (_ifsc.text.isNotEmpty) 'ifsc': _ifsc.text.trim().toUpperCase(), if (_acctName.text.isNotEmpty) 'accountName': _acctName.text.trim()}},
        _ => {},
      };

  Future<void> _next() async {
    if (_step != 3 && !(_forms[_step].currentState?.validate() ?? true)) return;
    if (_step == 4 && !_agree) { toast(context, 'Please accept the captain code of conduct.'); return; }
    if (_step == 4 && _upi.text.isEmpty && _acct.text.isEmpty) { toast(context, 'Add a UPI ID or a bank account for payouts.'); return; }
    setState(() => _busy = true);
    try {
      final p = _payload();
      if (p.isNotEmpty) await widget.backend.captainSave(p);
      if (_step < 4) {
        await _refresh();
        setState(() => _step++);
      } else {
        final missing = await widget.backend.captainSubmit();
        if (missing.isNotEmpty && mounted) {
          await showModalBottomSheet<void>(context: context, builder: (_) => _Missing(missing));
        }
      }
    } on AppException catch (e) {
      if (mounted) toast(context, e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _upload(String key) async {
    final src = await showModalBottomSheet<ImageSource>(context: context, builder: (_) => SafeArea(child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(leading: const Icon(Icons.photo_camera_outlined), title: const Text('Take a photo'), onTap: () => Navigator.pop(context, ImageSource.camera)),
          ListTile(leading: const Icon(Icons.photo_library_outlined), title: const Text('Choose from gallery'), onTap: () => Navigator.pop(context, ImageSource.gallery)),
        ])));
    if (src == null) return;
    final x = await ImagePicker().pickImage(source: src, maxWidth: 1800, imageQuality: 78, preferredCameraDevice: key == 'photo' ? CameraDevice.front : CameraDevice.rear);
    if (x == null) return;
    setState(() => _uploading.add(key));
    try {
      final Uint8List bytes = await x.readAsBytes();
      await widget.backend.uploadDoc(key, bytes, 'image/jpeg');
      await _refresh();
    } on AppException catch (e) {
      if (mounted) toast(context, e.message);
    } finally {
      if (mounted) setState(() => _uploading.remove(key));
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(
        leading: _step > 0 ? IconButton(icon: const Icon(Icons.arrow_back), onPressed: () => setState(() => _step--)) : null,
        title: Text('Become a captain', style: t.titleMedium),
        actions: [
          if (widget.backend.isDemo)
            TextButton(onPressed: () => (widget.backend as DemoBackend).fillSampleCaptain(), child: const Text('Demo: skip')),
          IconButton(tooltip: 'Sign out', onPressed: widget.backend.signOut, icon: const Icon(Icons.logout)),
        ],
      ),
      body: SafeArea(
        child: Column(children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 4, 20, 14),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [for (var i = 0; i < 5; i++) Expanded(child: Container(height: 5, margin: const EdgeInsets.only(right: 4),
                  decoration: BoxDecoration(color: i <= _step ? BroColors.mint : BroColors.ink3, borderRadius: BorderRadius.circular(4))))]),
              const SizedBox(height: 12),
              Text('Step ${_step + 1} of 5', style: t.labelMedium),
              Text(_steps[_step], style: t.headlineSmall),
              if (widget.rejected && _step == 0) Padding(padding: const EdgeInsets.only(top: 10), child: Pill('Some details need fixing. Check the Documents step.', bg: BroColors.warningSoft, fg: BroColors.warning, icon: Icons.info_outline)),
            ]),
          ),
          Expanded(child: SingleChildScrollView(padding: const EdgeInsets.fromLTRB(20, 0, 20, 24), child: Form(key: _forms[_step], child: _body()))),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 8, 20, 16),
            child: FilledButton(onPressed: _busy ? null : _next, child: _busy ? const SizedBox.square(dimension: 22, child: CircularProgressIndicator(strokeWidth: 2.5)) : Text(_step == 4 ? 'Submit for verification' : 'Save and continue')),
          ),
        ]),
      ),
    );
  }

  Widget _gap() => const SizedBox(height: 14);
  Widget _field(TextEditingController c, String label, {String? hint, String? Function(String?)? v, TextInputType? kb, List<TextInputFormatter>? f, TextCapitalization cap = TextCapitalization.none, VoidCallback? tap, Widget? prefix}) =>
      TextFormField(controller: c, validator: v, keyboardType: kb, inputFormatters: f, textCapitalization: cap, readOnly: tap != null, onTap: tap,
          decoration: InputDecoration(labelText: label, hintText: hint, prefixIcon: prefix, suffixIcon: tap != null ? const Icon(Icons.calendar_today_outlined, size: 20) : null));
  Widget _choice<T>(String label, T value, Map<T, String> items, ValueChanged<T> on) => DropdownButtonFormField<T>(
      initialValue: value, decoration: InputDecoration(labelText: label), items: [for (final e in items.entries) DropdownMenuItem(value: e.key, child: Text(e.value))], onChanged: (v) => on(v as T));

  Widget _body() {
    final t = Theme.of(context).textTheme;
    switch (_step) {
      case 0:
        return Column(children: [
          _field(_name, 'Full name (as on licence)', v: _req, cap: TextCapitalization.words), _gap(),
          Row(children: [
            Expanded(child: _field(_dob, 'Date of birth', v: _date, tap: () => _pickDate(_dob, past: true))), const SizedBox(width: 12),
            Expanded(child: _choice('Gender', _gender, const {'male': 'Male', 'female': 'Female', 'other': 'Other'}, (v) => setState(() => _gender = v))),
          ]), _gap(),
          _choice('City you drive in', _city, const {'Chandigarh': 'Chandigarh', 'Mohali': 'Mohali', 'Panchkula': 'Panchkula', 'Zirakpur': 'Zirakpur', 'Kharar': 'Kharar', 'Dera Bassi': 'Dera Bassi'}, (v) => setState(() => _city = v)), _gap(),
          _field(_address, 'Home address', v: _req, cap: TextCapitalization.sentences), _gap(),
          _field(_email, 'Email (optional)', kb: TextInputType.emailAddress), const SizedBox(height: 22),
          Align(alignment: Alignment.centerLeft, child: Text('Emergency contact', style: t.titleMedium)),
          Align(alignment: Alignment.centerLeft, child: Text('We call them only if you press SOS or cannot be reached during a trip.', style: t.bodySmall)), _gap(),
          _field(_ecName, 'Name', v: _req, cap: TextCapitalization.words), _gap(),
          Row(children: [
            Expanded(flex: 3, child: _field(_ecPhone, 'Mobile', v: (x) => (x ?? '').length == 10 ? null : '10 digits', kb: TextInputType.phone, f: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(10)])),
            const SizedBox(width: 12),
            Expanded(flex: 2, child: _choice('Relation', _ecRel, const {'Family': 'Family', 'Spouse': 'Spouse', 'Parent': 'Parent', 'Friend': 'Friend'}, (v) => setState(() => _ecRel = v))),
          ]),
        ]);
      case 1:
        return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('What will you drive?', style: t.titleMedium), _gap(),
          GridView.count(crossAxisCount: 3, shrinkWrap: true, physics: const NeverScrollableScrollPhysics(), mainAxisSpacing: 10, crossAxisSpacing: 10, childAspectRatio: .95, children: [
            for (final c in categoryNames.entries)
              InkWell(
                onTap: () => setState(() { _cat = c.key; _permit = c.key == 'bike' ? 'bike_taxi' : c.key == 'auto' ? 'auto_permit' : c.key == 'erick' ? 'erickshaw_reg' : 'contract_carriage'; _fuel = c.key == 'erick' ? 'electric' : c.key == 'bike' ? 'petrol' : 'cng'; }),
                borderRadius: BorderRadius.circular(16),
                child: Container(
                  decoration: BoxDecoration(color: _cat == c.key ? BroColors.ink3 : BroColors.ink2, borderRadius: BorderRadius.circular(16), border: Border.all(color: _cat == c.key ? BroColors.mint : const Color(0xFF1E5551), width: _cat == c.key ? 2 : 1)),
                  child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [VehicleIcon(c.key, size: 46, color: BroColors.mint, tile: false), const SizedBox(height: 8), Text(c.value, style: t.titleSmall, textAlign: TextAlign.center)]),
                ),
              ),
          ]), const SizedBox(height: 18),
          _field(_reg, 'Registration number', hint: 'CH01 TA 4410', v: (x) => (x ?? '').replaceAll(RegExp(r'[\s-]'), '').length >= 6 ? null : 'Check the number', cap: TextCapitalization.characters), _gap(),
          Row(children: [Expanded(child: _field(_make, 'Make', hint: 'Bajaj', v: _req, cap: TextCapitalization.words)), const SizedBox(width: 12), Expanded(child: _field(_model, 'Model', hint: 'RE Compact', v: _req, cap: TextCapitalization.words))]), _gap(),
          Row(children: [
            Expanded(child: _field(_year, 'Year', v: (x) => (int.tryParse(x ?? '') ?? 0) >= 2005 ? null : 'Year', kb: TextInputType.number, f: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(4)])),
            const SizedBox(width: 12), Expanded(child: _field(_color, 'Colour', v: _req, cap: TextCapitalization.words)),
          ]), _gap(),
          Row(children: [
            Expanded(child: _choice('Fuel', _fuel, const {'petrol': 'Petrol', 'diesel': 'Diesel', 'cng': 'CNG', 'electric': 'Electric', 'hybrid': 'Hybrid'}, (v) => setState(() => _fuel = v))),
            const SizedBox(width: 12),
            Expanded(child: _choice('Owned by', _own, const {'own': 'Me', 'family': 'Family', 'fleet': 'Fleet owner', 'rented': 'Rented'}, (v) => setState(() => _own = v))),
          ]), _gap(),
          _choice('Permit', _permit, const {'contract_carriage': 'Contract carriage (taxi)', 'all_india_tourist': 'All India tourist', 'auto_permit': 'Auto-rickshaw permit',
            'erickshaw_reg': 'E-rickshaw registration', 'bike_taxi': 'Bike taxi (commercial)', 'private_not_permitted': 'Private vehicle (bike only, where allowed)'}, (v) => setState(() => _permit = v)), _gap(),
          if (_permit != 'private_not_permitted' && _permit != 'erickshaw_reg') ...[
            Row(children: [Expanded(child: _field(_permitNo, 'Permit number', v: _req, cap: TextCapitalization.characters)), const SizedBox(width: 12), Expanded(child: _field(_permitExp, 'Permit valid till', v: _date, tap: () => _pickDate(_permitExp)))]), _gap(),
          ],
          Row(children: [Expanded(child: _field(_insExp, 'Insurance valid till', v: _date, tap: () => _pickDate(_insExp))), const SizedBox(width: 12), Expanded(child: _field(_pucExp, 'PUC valid till', tap: () => _pickDate(_pucExp)))]), _gap(),
          if (_cat != 'bike' && _cat != 'erick') _field(_fitExp, 'Fitness certificate valid till', tap: () => _pickDate(_fitExp)),
        ]);
      case 2:
        return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          _field(_dl, 'Driving licence number', hint: 'PB65 20190012345', v: (x) => (x ?? '').replaceAll(' ', '').length >= 8 ? null : 'Check the number', cap: TextCapitalization.characters), _gap(),
          Row(children: [
            Expanded(child: _field(_dlExp, 'Licence valid till', v: _date, tap: () => _pickDate(_dlExp))), const SizedBox(width: 12),
            Expanded(child: _choice('Issued in', _dlState, const {'Chandigarh': 'Chandigarh', 'Punjab': 'Punjab', 'Haryana': 'Haryana', 'Himachal Pradesh': 'Himachal', 'Other': 'Other'}, (v) => setState(() => _dlState = v))),
          ]), const SizedBox(height: 22),
          Text('Identity', style: t.titleMedium), Text('We never store your full Aadhaar number. Our team checks the photo you upload next.', style: t.bodySmall), _gap(),
          _field(_aadhaar4, 'Last 4 digits of Aadhaar', v: (x) => (x ?? '').length == 4 ? null : '4 digits', kb: TextInputType.number, f: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(4)]), _gap(),
          _field(_pan, ['mini', 'sedan', 'xl'].contains(_cat) ? 'PAN' : 'PAN (optional)', hint: 'ABCDE1234F', cap: TextCapitalization.characters,
              v: (x) => ['mini', 'sedan', 'xl'].contains(_cat) && !RegExp(r'^[A-Za-z]{5}\d{4}[A-Za-z]$').hasMatch(x ?? '') ? 'Check PAN' : null),
        ]);
      case 3:
        final s = _state;
        if (s == null) return const Padding(padding: EdgeInsets.all(40), child: Center(child: CircularProgressIndicator()));
        return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Clear photos of the original papers. All four corners visible, no glare.', style: t.bodyMedium), const SizedBox(height: 14),
          for (final k in s.required)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: _DocRow(label: docLabels[k] ?? k, status: s.docs[k]?.status, reason: s.docs[k]?.reason, busy: _uploading.contains(k), onTap: () => _upload(k)),
            ),
        ]);
      default:
        return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Where should we send your earnings?', style: t.bodyMedium), _gap(),
          _field(_upi, 'UPI ID', hint: 'name@okaxis', kb: TextInputType.emailAddress, v: (x) => (x ?? '').isEmpty || RegExp(r'^[\w.-]{2,}@[a-zA-Z]{2,}$').hasMatch(x!) ? null : 'Check UPI ID'),
          Padding(padding: const EdgeInsets.symmetric(vertical: 14), child: Row(children: [const Expanded(child: Divider()), Padding(padding: const EdgeInsets.symmetric(horizontal: 10), child: Text('or bank account', style: t.bodySmall)), const Expanded(child: Divider())])),
          _field(_acctName, 'Account holder name', cap: TextCapitalization.words), _gap(),
          _field(_acct, 'Account number', kb: TextInputType.number, f: [FilteringTextInputFormatter.digitsOnly]), _gap(),
          _field(_ifsc, 'IFSC', cap: TextCapitalization.characters), const SizedBox(height: 22),
          CheckboxListTile(
            value: _agree, onChanged: (v) => setState(() => _agree = v ?? false), contentPadding: EdgeInsets.zero, controlAffinity: ListTileControlAffinity.leading,
            title: Text('I agree to the BroDrive captain code of conduct, safety rules and privacy policy, and consent to background and police verification.', style: t.bodySmall),
          ),
        ]);
    }
  }
}

class _DocRow extends StatelessWidget {
  const _DocRow({required this.label, required this.status, required this.reason, required this.busy, required this.onTap});
  final String label;
  final String? status, reason;
  final bool busy;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final (Color c, String s, IconData i) = switch (status) {
      'approved' => (BroColors.success, 'Verified', Icons.verified),
      'rejected' => (BroColors.sos, 'Upload again', Icons.error_outline),
      'pending' => (BroColors.mint, 'Uploaded', Icons.check_circle_outline),
      _ => (const Color(0xFF9DB8B4), 'Add photo', Icons.add_a_photo_outlined),
    };
    return Material(
      color: BroColors.ink2, borderRadius: BorderRadius.circular(16),
      child: InkWell(
        borderRadius: BorderRadius.circular(16), onTap: busy || status == 'approved' ? null : onTap,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(children: [
            Icon(i, color: c),
            const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(label, style: t.titleSmall),
              if (reason != null) Text(reason!, style: t.bodySmall?.copyWith(color: BroColors.sos)),
            ])),
            busy ? const SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2)) : Text(s, style: t.labelMedium?.copyWith(color: c)),
          ]),
        ),
      ),
    );
  }
}

class _Missing extends StatelessWidget {
  const _Missing(this.items);
  final List<String> items;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return SafeArea(child: Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Almost there', style: t.headlineSmall), const SizedBox(height: 6),
        Text('Please add these before we can verify you:', style: t.bodyMedium), const SizedBox(height: 12),
        for (final m in items) Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Row(children: [const Icon(Icons.radio_button_unchecked, size: 18, color: BroColors.warning), const SizedBox(width: 10), Expanded(child: Text(m.startsWith('Upload: ') ? 'Photo: ${docLabels[m.substring(8)] ?? m.substring(8)}' : m, style: t.bodyMedium))])),
        const SizedBox(height: 16),
        FilledButton(onPressed: () => Navigator.pop(context), child: const Text('OK')),
      ]),
    ));
  }
}
