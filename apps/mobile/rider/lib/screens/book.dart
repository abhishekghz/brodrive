import 'package:brodrive_core/brodrive_core.dart';
import 'package:material_ui/material_ui.dart';
import 'ride.dart';

/// Choose vehicle, fare (fixed or name-your-fare), payment and ride preferences, then book.
class BookScreen extends StatefulWidget {
  const BookScreen({super.key, required this.backend, required this.service, required this.pickup, this.drop, required this.profile});
  final BroBackend backend;
  final String service; // city | rental | outstation
  final Place pickup;
  final Place? drop;
  final Map<String, dynamic> profile;
  @override
  State<BookScreen> createState() => _BookScreenState();
}

class _BookScreenState extends State<BookScreen> {
  QuoteResult? _q;
  String? _error;
  String? _cat;
  String _pay = 'cash';
  int? _offer;
  String _coupon = '';
  late bool _safeHer = widget.profile['safeHerDefault'] == true;
  Map<String, String>? _bookFor;
  DateTime? _when;
  String _rental = '1h10';
  String _trip = 'oneway';
  int _days = 1;
  bool _booking = false;

  @override
  void initState() { super.initState(); _load(); }

  Future<void> _load() async {
    setState(() { _q = null; _error = null; });
    try {
      final q = await widget.backend.quote(service: widget.service, pickup: widget.pickup, drop: widget.drop,
          rentalPackage: widget.service == 'rental' ? _rental : null, trip: widget.service == 'outstation' ? _trip : null, days: _days, scheduledAt: _when);
      if (!mounted) return;
      setState(() {
        _q = q;
        if (_cat == null || !q.options.any((o) => o.categoryId == _cat)) _cat = q.options.isEmpty ? null : q.options.first.categoryId;
        _offer = null;
      });
    } on AppException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  RideOption? get _sel => _q?.options.where((o) => o.categoryId == _cat).firstOrNull;
  int get _wallet => ((widget.profile['wallet'] as num?) ?? 0).toInt();

  Future<void> _book() async {
    final o = _sel;
    if (o == null) return;
    if (_pay == 'wallet' && _wallet < (_offer ?? o.total)) { toast(context, 'Wallet balance is low. Add money or choose another payment.'); return; }
    setState(() => _booking = true);
    final id = await guard(context, () => widget.backend.createBooking(
          service: widget.service, pickup: widget.pickup, drop: widget.drop, categoryId: o.categoryId, paymentMethod: _pay, offeredFare: _offer,
          couponCode: _coupon, safeHer: _safeHer, rentalPackage: widget.service == 'rental' ? _rental : null, trip: widget.service == 'outstation' ? _trip : null,
          days: _days, scheduledAt: _when, bookFor: _bookFor,
          shareContacts: [for (final c in (widget.profile['emergencyContacts'] as List? ?? [])) if (widget.profile['autoShareNight'] == true) {'name': '${(c as Map)['name']}', 'phone': '${c['phone']}'}],
        ));
    if (!mounted) return;
    setState(() => _booking = false);
    if (id != null) Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => RideScreen(backend: widget.backend, bookingId: id)));
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final q = _q;
    return Scaffold(
      body: Stack(children: [
        Positioned.fill(child: BroMap(pickup: widget.pickup, drop: widget.drop, polyline: q?.polyline, bottomPadding: MediaQuery.sizeOf(context).height * .55, topPadding: 80)),
        SafeArea(child: Padding(padding: const EdgeInsets.fromLTRB(12, 8, 12, 0), child: Row(children: [
          IconButton.filled(style: IconButton.styleFrom(backgroundColor: Colors.white, foregroundColor: BroColors.text), onPressed: () => Navigator.pop(context), icon: const Icon(Icons.arrow_back)),
          const SizedBox(width: 8),
          Expanded(child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14)),
            child: RouteStops(from: widget.pickup.title, to: widget.drop?.title ?? 'Hourly rental', dense: true),
          )),
        ]))),
        DraggableScrollableSheet(
          initialChildSize: .56, minChildSize: .4, maxChildSize: .9,
          builder: (context, sc) => Container(
            decoration: const BoxDecoration(color: Colors.white, borderRadius: BorderRadius.vertical(top: Radius.circular(28)), boxShadow: [BoxShadow(color: Color(0x22062A28), blurRadius: 24)]),
            child: Column(children: [
              Expanded(child: ListView(controller: sc, padding: const EdgeInsets.fromLTRB(16, 10, 16, 8), children: [
                Center(child: Container(width: 40, height: 4, decoration: BoxDecoration(color: BroColors.line, borderRadius: BorderRadius.circular(4)))),
                const SizedBox(height: 12),
                if (widget.service == 'rental') _rentalPicker(t),
                if (widget.service == 'outstation') _tripPicker(t),
                if (q != null && widget.service != 'rental')
                  Padding(padding: const EdgeInsets.only(bottom: 8), child: Row(children: [
                    Text('${q.km.toStringAsFixed(1)} km · ${q.minutes} min', style: t.labelLarge?.copyWith(color: BroColors.muted)),
                    const Spacer(),
                    if (q.surge > 1) Pill('High demand ×${q.surge.toStringAsFixed(1)}', bg: BroColors.warningSoft, fg: BroColors.warning),
                    if (_when != null) Pill('Scheduled ${_fmt(_when!)}', icon: Icons.event),
                  ])),
                if (_error != null) Padding(padding: const EdgeInsets.symmetric(vertical: 30), child: Column(children: [
                  Text(_error!, textAlign: TextAlign.center, style: t.bodyMedium),
                  TextButton(onPressed: _load, child: const Text('Try again')),
                ])),
                if (q == null && _error == null) for (var i = 0; i < 4; i++) Container(height: 76, margin: const EdgeInsets.only(bottom: 8), decoration: BoxDecoration(color: BroColors.paper, borderRadius: BorderRadius.circular(18))),
                if (q != null) for (final o in q.options) _option(t, o),
                if (q != null && q.nameYourFare && _sel?.bandMin != null) _nameYourFare(t),
                const SizedBox(height: 6),
                _prefs(t),
              ])),
              _footer(t),
            ]),
          ),
        ),
      ]),
    );
  }

  Widget _option(TextTheme t, RideOption o) {
    final sel = o.categoryId == _cat;
    final price = sel && _offer != null ? _offer! : o.total;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Material(
        color: sel ? BroColors.tealSoft : Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18), side: BorderSide(color: sel ? BroColors.teal : BroColors.line, width: sel ? 1.6 : 1)),
        child: InkWell(
          borderRadius: BorderRadius.circular(18),
          onTap: () => setState(() { if (_cat != o.categoryId) _offer = null; _cat = o.categoryId; }),
          onLongPress: () => _fareSheet(o),
          child: Padding(padding: const EdgeInsets.fromLTRB(10, 10, 14, 10), child: Row(children: [
            VehicleIcon(o.icon, size: 52),
            const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Text(o.name, style: t.titleMedium),
                const SizedBox(width: 6),
                Icon(Icons.person, size: 14, color: BroColors.muted),
                Text('${o.seats}', style: t.bodySmall),
              ]),
              Text([if (o.etaMin != null && widget.service == 'city') '${o.etaMin} min away', o.tagline].join(' · '), maxLines: 1, overflow: TextOverflow.ellipsis, style: t.bodySmall),
            ])),
            Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
              Text(inr(price), style: t.titleLarge),
              if (sel) GestureDetector(onTap: () => _fareSheet(o), child: Text('Fare details', style: t.labelSmall?.copyWith(color: BroColors.teal, decoration: TextDecoration.underline))),
            ]),
          ])),
        ),
      ),
    );
  }

  void _fareSheet(RideOption o) => showModalBottomSheet<void>(context: context, builder: (_) => SafeArea(child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('${o.name} fare', style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 12),
          FareTable(lines: [for (final l in o.lines) (label: l.label, amount: l.amount)], total: o.total),
          const SizedBox(height: 12),
          Text(widget.service == 'city'
              ? 'Final fare is based on the actual route. Waiting after 3 free minutes, tolls and parking are extra. Fares stay within Chandigarh Transport Department limits.'
              : widget.service == 'rental' ? 'Extra km and time beyond the package are charged at the shown rates. Fuel included.' : 'Tolls, parking and state entry tax are paid by you as actuals. Night driver charges may apply.',
              style: Theme.of(context).textTheme.bodySmall),
        ]),
      )));

  Widget _nameYourFare(TextTheme t) {
    final o = _sel!;
    final min = o.bandMin!, max = o.bandMax!;
    return Container(
      margin: const EdgeInsets.only(top: 4, bottom: 8),
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 8),
      decoration: BoxDecoration(color: BroColors.bloomSoft, borderRadius: BorderRadius.circular(18)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          const Icon(Icons.handshake_outlined, color: BroColors.bloom),
          const SizedBox(width: 8),
          Expanded(child: Text('Name your fare', style: t.titleSmall)),
          Switch(value: _offer != null, activeThumbColor: BroColors.bloom, onChanged: (v) => setState(() => _offer = v ? o.total.clamp(min, max) : null)),
        ]),
        Text(_offer == null ? 'Offer your own price. Nearby captains accept or counter, and you pick.' : 'Captains see ${inr(_offer!)}. Lower offers may take longer.', style: t.bodySmall),
        if (_offer != null) Slider(
          value: _offer!.toDouble(), min: min.toDouble(), max: max.toDouble(), divisions: ((max - min) / 5).ceil().clamp(1, 400), activeColor: BroColors.bloom,
          label: inr(_offer!), onChanged: (v) => setState(() => _offer = (v / 5).round() * 5 < min ? min : (v / 5).round() * 5),
        ),
        if (_offer != null) Row(children: [Text(inr(min), style: t.bodySmall), const Spacer(), Text(inr(max), style: t.bodySmall)]),
      ]),
    );
  }

  Widget _rentalPicker(TextTheme t) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Choose a package', style: t.titleSmall),
          const SizedBox(height: 8),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final p in const [('1h10', '1 hr · 10 km'), ('2h20', '2 hr · 20 km'), ('4h40', '4 hr · 40 km'), ('8h80', '8 hr · 80 km')])
              ChoiceChip(label: Text(p.$2), selected: _rental == p.$1, onSelected: (_) { setState(() => _rental = p.$1); _load(); }),
          ]),
        ]),
      );

  Widget _tripPicker(TextTheme t) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: Row(children: [
          SegmentedButton<String>(
            showSelectedIcon: false,
            segments: const [ButtonSegment(value: 'oneway', label: Text('One way')), ButtonSegment(value: 'round', label: Text('Round trip'))],
            selected: {_trip}, onSelectionChanged: (s) { setState(() => _trip = s.first); _load(); },
          ),
          const Spacer(),
          if (_trip == 'round') ...[
            IconButton(onPressed: _days > 1 ? () { setState(() => _days--); _load(); } : null, icon: const Icon(Icons.remove_circle_outline)),
            Text('$_days day${_days > 1 ? 's' : ''}', style: t.titleSmall),
            IconButton(onPressed: _days < 15 ? () { setState(() => _days++); _load(); } : null, icon: const Icon(Icons.add_circle_outline)),
          ],
        ]),
      );

  Widget _prefs(TextTheme t) {
    Widget chip(IconData i, String label, bool on, VoidCallback tap, {Color c = BroColors.teal}) => Padding(
          padding: const EdgeInsets.only(right: 8),
          child: FilterChip(avatar: Icon(i, size: 18, color: on ? Colors.white : c), label: Text(label), selected: on, showCheckmark: false,
              selectedColor: c, labelStyle: TextStyle(color: on ? Colors.white : BroColors.text, fontWeight: FontWeight.w600), onSelected: (_) => tap()),
        );
    return SizedBox(height: 44, child: ListView(scrollDirection: Axis.horizontal, children: [
      if (widget.profile['gender'] == 'female') chip(Icons.female, 'SafeHer', _safeHer, () => setState(() => _safeHer = !_safeHer), c: BroColors.bloom),
      chip(Icons.event_outlined, _when == null ? 'Schedule' : _fmt(_when!), _when != null, _schedule),
      chip(Icons.person_add_alt, _bookFor == null ? 'For someone else' : 'For ${_bookFor!['name']}', _bookFor != null, _someoneElse),
      chip(Icons.local_offer_outlined, _coupon.isEmpty ? 'Coupon' : _coupon, _coupon.isNotEmpty, _couponSheet),
    ]));
  }

  Future<void> _schedule() async {
    if (_when != null) { setState(() => _when = null); _load(); return; }
    final now = DateTime.now();
    final d = await showDatePicker(context: context, firstDate: now, lastDate: now.add(const Duration(days: 7)), initialDate: now);
    if (d == null || !mounted) return;
    final tm = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(now.add(const Duration(minutes: 45))));
    if (tm == null) return;
    final when = DateTime(d.year, d.month, d.day, tm.hour, tm.minute);
    if (when.isBefore(now.add(const Duration(minutes: 30)))) { if (mounted) toast(context, 'Schedule at least 30 minutes ahead.'); return; }
    setState(() => _when = when);
    _load();
  }

  Future<void> _someoneElse() async {
    if (_bookFor != null) { setState(() => _bookFor = null); return; }
    final name = TextEditingController(), phone = TextEditingController();
    final ok = await showModalBottomSheet<bool>(context: context, isScrollControlled: true, builder: (c) => Padding(
          padding: EdgeInsets.fromLTRB(20, 0, 20, 20 + MediaQuery.viewInsetsOf(c).bottom),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('Who is riding?', style: Theme.of(c).textTheme.titleLarge),
            const SizedBox(height: 4),
            Text('They get the ride PIN, captain details and live link by SMS.', style: Theme.of(c).textTheme.bodySmall),
            const SizedBox(height: 14),
            TextField(controller: name, textCapitalization: TextCapitalization.words, decoration: const InputDecoration(labelText: 'Name')),
            const SizedBox(height: 10),
            TextField(controller: phone, keyboardType: TextInputType.phone, maxLength: 10, decoration: const InputDecoration(labelText: 'Mobile number', prefixText: '+91 ', counterText: '')),
            const SizedBox(height: 14),
            SizedBox(width: double.infinity, child: FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Done'))),
          ]),
        ));
    final digits = phone.text.replaceAll(RegExp(r'\D'), '');
    if (ok == true && name.text.trim().isNotEmpty && digits.length == 10) setState(() => _bookFor = {'name': name.text.trim(), 'phone': '+91$digits'});
  }

  Future<void> _couponSheet() async {
    final c = TextEditingController(text: _coupon);
    final code = await showModalBottomSheet<String>(context: context, isScrollControlled: true, builder: (ctx) => Padding(
          padding: EdgeInsets.fromLTRB(20, 0, 20, 20 + MediaQuery.viewInsetsOf(ctx).bottom),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            TextField(controller: c, textCapitalization: TextCapitalization.characters, autofocus: true, decoration: const InputDecoration(labelText: 'Coupon code')),
            const SizedBox(height: 12),
            SizedBox(width: double.infinity, child: FilledButton(onPressed: () => Navigator.pop(ctx, c.text.trim().toUpperCase()), child: const Text('Apply'))),
            TextButton(onPressed: () => Navigator.pop(ctx, ''), child: const Text('Remove coupon')),
          ]),
        ));
    if (code != null) setState(() => _coupon = code);
    if (code != null && code.isNotEmpty && mounted) toast(context, 'Coupon is checked when you book. The discount shows on your bill.');
  }

  Widget _footer(TextTheme t) {
    final o = _sel;
    const methods = {'cash': ('Cash', Icons.payments_outlined), 'upi_direct': ('UPI to captain', Icons.qr_code_2), 'online': ('Pay online', Icons.credit_card), 'wallet': ('BroDrive wallet', Icons.account_balance_wallet_outlined)};
    final m = methods[_pay]!;
    return Container(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
      decoration: const BoxDecoration(color: Colors.white, border: Border(top: BorderSide(color: BroColors.line))),
      child: SafeArea(top: false, child: Row(children: [
        InkWell(
          borderRadius: BorderRadius.circular(12), onTap: _paySheet,
          child: Padding(padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 8), child: Row(children: [
            Icon(m.$2, color: BroColors.teal),
            const SizedBox(width: 6),
            Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
              Text('Pay by', style: t.labelSmall?.copyWith(color: BroColors.muted)),
              Text(m.$1, style: t.titleSmall),
            ]),
            const Icon(Icons.expand_more, size: 18),
          ])),
        ),
        const SizedBox(width: 12),
        Expanded(child: FilledButton(
          onPressed: o == null || _booking ? null : _book,
          child: Text(_booking ? 'Booking…' : o == null ? 'Book' : _offer != null ? 'Offer ${inr(_offer!)}' : _when != null ? 'Schedule ${o.name}' : 'Book ${o.name}'),
        )),
      ])),
    );
  }

  Future<void> _paySheet() async {
    final r = await showModalBottomSheet<String>(context: context, builder: (c) {
      final t = Theme.of(c).textTheme;
      Widget tile(String id, IconData i, String title, String sub, {bool enabled = true}) => ListTile(
            enabled: enabled, leading: CircleAvatar(backgroundColor: BroColors.tealSoft, child: Icon(i, color: BroColors.teal)),
            title: Text(title), subtitle: Text(sub), trailing: _pay == id ? const Icon(Icons.check_circle, color: BroColors.teal) : null, onTap: () => Navigator.pop(c, id));
      return SafeArea(child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Padding(padding: const EdgeInsets.fromLTRB(20, 0, 20, 8), child: Text('How will you pay?', style: t.titleLarge)),
        tile('cash', Icons.payments_outlined, 'Cash', 'Pay the captain at the end of the ride'),
        tile('upi_direct', Icons.qr_code_2, 'UPI to captain', 'Scan the captain\'s QR with any UPI app'),
        tile('online', Icons.credit_card, 'Pay online', 'UPI apps, cards, netbanking, wallets · after the ride'),
        tile('wallet', Icons.account_balance_wallet_outlined, 'BroDrive wallet', 'Balance ${inr(_wallet)} · auto-debited after the ride'),
      ]));
    });
    if (r != null) setState(() => _pay = r);
  }

  static String _fmt(DateTime d) {
    const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    final h = d.hour % 12 == 0 ? 12 : d.hour % 12;
    return '${d.day} ${m[d.month - 1]} $h:${d.minute.toString().padLeft(2, '0')}${d.hour < 12 ? 'am' : 'pm'}';
  }
}
