import 'package:brodrive_core/brodrive_core.dart';
import 'package:material_ui/material_ui.dart';
import 'account.dart';
import 'book.dart';
import 'history.dart';
import 'ride.dart';
import 'search.dart';
import 'wallet.dart';

class Home extends StatefulWidget {
  const Home({super.key, required this.backend, required this.profile});
  final BroBackend backend;
  final Map<String, dynamic> profile;
  @override
  State<Home> createState() => _HomeState();
}

class _HomeState extends State<Home> {
  ({double lat, double lng})? _me;
  Place? _pickup;
  String _service = 'city';

  @override
  void initState() {
    super.initState();
    _locate();
    Bootstrap.registerPush(topics: ['riders']);
  }

  Future<void> _locate() async {
    await Loc.ensurePermission();
    final p = await Loc.current();
    if (!mounted) return;
    setState(() => _me = p);
    try {
      final place = await widget.backend.reverseGeocode(p.lat, p.lng);
      if (mounted) setState(() => _pickup = place);
    } on AppException catch (_) {}
  }

  Place get _from => _pickup ?? tricityPlaces.first;

  Future<void> _whereTo({Place? drop}) async {
    if (_service == 'rental') { _openBook(_from, null); return; }
    if (drop != null) { _openBook(_from, drop); return; }
    final r = await Navigator.of(context).push<({Place pickup, Place drop})>(MaterialPageRoute(
        builder: (_) => SearchScreen(backend: widget.backend, pickup: _from, me: _me, outstation: _service == 'outstation')));
    if (r != null) { setState(() => _pickup = r.pickup); _openBook(r.pickup, r.drop); }
  }

  void _openBook(Place pickup, Place? drop) => Navigator.of(context).push(MaterialPageRoute(builder: (_) => BookScreen(backend: widget.backend, service: _service, pickup: pickup, drop: drop, profile: widget.profile)));

  String get _greeting {
    final h = DateTime.now().hour;
    return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final first = '${widget.profile['name']}'.split(' ').first;
    return Scaffold(
      drawer: _Menu(backend: widget.backend, profile: widget.profile),
      body: Stack(children: [
        Positioned.fill(child: BroMap(me: _me, initial: _me, bottomPadding: 330)),
        SafeArea(child: Padding(
          padding: const EdgeInsets.fromLTRB(14, 10, 14, 0),
          child: Column(children: [
            Row(children: [
              Builder(builder: (c) => _RoundBtn(icon: Icons.menu, onTap: () => Scaffold.of(c).openDrawer())),
              const SizedBox(width: 10),
              Expanded(child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), boxShadow: _shadow),
                child: Row(children: [
                  Container(width: 10, height: 10, decoration: const BoxDecoration(color: BroColors.teal, shape: BoxShape.circle)),
                  const SizedBox(width: 10),
                  Expanded(child: Text(_pickup?.title ?? 'Finding your location…', maxLines: 1, overflow: TextOverflow.ellipsis, style: t.titleSmall)),
                ]),
              )),
              const SizedBox(width: 10),
              _RoundBtn(icon: Icons.my_location, onTap: _locate),
            ]),
            const SizedBox(height: 10),
            StreamBuilder<Booking?>(
              stream: widget.backend.riderActiveBooking(),
              builder: (context, s) {
                final b = s.data;
                if (b == null) return const SizedBox.shrink();
                final label = {'scheduled': 'Ride scheduled', 'searching': 'Finding your captain', 'negotiating': 'Captains sent offers', 'accepted': 'Captain on the way', 'arrived': 'Captain has arrived', 'started': 'On your ride'}[b.status] ?? 'Ride in progress';
                return Material(
                  color: BroColors.ink, borderRadius: BorderRadius.circular(16),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(16),
                    onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => RideScreen(backend: widget.backend, bookingId: b.id))),
                    child: Padding(padding: const EdgeInsets.all(14), child: Row(children: [
                      VehicleIcon(b.categoryId, size: 40),
                      const SizedBox(width: 12),
                      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(label, style: t.titleSmall?.copyWith(color: Colors.white)),
                        Text(b.drop?.title ?? b.pickup.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: t.bodySmall?.copyWith(color: BroColors.mint)),
                      ])),
                      const Icon(Icons.chevron_right, color: Colors.white),
                    ])),
                  ),
                );
              },
            ),
          ]),
        )),
        Align(alignment: Alignment.bottomCenter, child: Container(
          decoration: const BoxDecoration(color: Colors.white, borderRadius: BorderRadius.vertical(top: Radius.circular(28)), boxShadow: [BoxShadow(color: Color(0x22062A28), blurRadius: 24, offset: Offset(0, -4))]),
          padding: const EdgeInsets.fromLTRB(18, 10, 18, 16),
          child: SafeArea(top: false, child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Center(child: Container(width: 40, height: 4, decoration: BoxDecoration(color: BroColors.line, borderRadius: BorderRadius.circular(4)))),
            const SizedBox(height: 14),
            Text('$_greeting, $first', style: t.titleLarge),
            const SizedBox(height: 12),
            Row(children: [
              for (final (v, label, icon) in const [('city', 'City ride', Icons.location_city_outlined), ('rental', 'Rentals', Icons.schedule_outlined), ('outstation', 'Outstation', Icons.route_outlined)]) ...[
                if (v != 'city') const SizedBox(width: 8),
                Expanded(child: _ServiceTab(label: label, icon: icon, selected: _service == v, onTap: () => setState(() => _service = v))),
              ],
            ]),
            const SizedBox(height: 12),
            Material(
              color: BroColors.paper, borderRadius: BorderRadius.circular(16),
              child: InkWell(
                borderRadius: BorderRadius.circular(16), onTap: _whereTo,
                child: Padding(padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16), child: Row(children: [
                  const Icon(Icons.search, color: BroColors.teal),
                  const SizedBox(width: 12),
                  Expanded(child: Text(_service == 'rental' ? 'Book a cab by the hour' : _service == 'outstation' ? 'Which city are you going to?' : 'Where to?', style: t.titleMedium?.copyWith(color: BroColors.muted))),
                  if (_service == 'city') const Pill('Now', icon: Icons.bolt),
                ])),
              ),
            ),
            const SizedBox(height: 14),
            SizedBox(height: 40, child: ListView(scrollDirection: Axis.horizontal, children: [
              for (final p in _service == 'outstation' ? _outstationPicks : tricityPlaces.where((p) => p.title != _pickup?.title).take(8))
                Padding(padding: const EdgeInsets.only(right: 8), child: ActionChip(
                  avatar: Icon(_service == 'outstation' ? Icons.landscape_outlined : Icons.place_outlined, size: 18, color: BroColors.teal),
                  label: Text(p.title), onPressed: () => _whereTo(drop: p),
                )),
            ])),
            const SizedBox(height: 10),
            Row(children: [
              const Icon(Icons.verified_user_outlined, size: 16, color: BroColors.teal),
              const SizedBox(width: 6),
              Expanded(child: Text('Verified captains · ride PIN · live trip sharing · 24x7 SOS', style: t.bodySmall)),
            ]),
          ])),
        )),
      ]),
    );
  }

  static const _outstationPicks = [
    Place(lat: 31.1048, lng: 77.1734, name: 'Shimla', address: 'Shimla, Himachal Pradesh'),
    Place(lat: 30.9045, lng: 77.0967, name: 'Kasauli', address: 'Kasauli, Himachal Pradesh'),
    Place(lat: 31.6340, lng: 74.8723, name: 'Amritsar', address: 'Amritsar, Punjab'),
    Place(lat: 28.6139, lng: 77.2090, name: 'Delhi', address: 'New Delhi'),
    Place(lat: 32.2190, lng: 76.3234, name: 'Dharamshala', address: 'Dharamshala, Himachal Pradesh'),
    Place(lat: 32.2432, lng: 77.1892, name: 'Manali', address: 'Manali, Himachal Pradesh'),
  ];
}

const _shadow = [BoxShadow(color: Color(0x1F062A28), blurRadius: 16, offset: Offset(0, 4))];

class _RoundBtn extends StatelessWidget {
  const _RoundBtn({required this.icon, required this.onTap});
  final IconData icon;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Material(
        color: Colors.white, shape: const CircleBorder(), elevation: 0,
        child: InkWell(customBorder: const CircleBorder(), onTap: onTap, child: Container(
          width: 48, height: 48, decoration: const BoxDecoration(shape: BoxShape.circle, boxShadow: _shadow, color: Colors.white),
          child: Icon(icon, color: BroColors.text),
        )),
      );
}

class _Menu extends StatelessWidget {
  const _Menu({required this.backend, required this.profile});
  final BroBackend backend;
  final Map<String, dynamic> profile;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    void go(Widget w) { Navigator.pop(context); Navigator.of(context).push(MaterialPageRoute(builder: (_) => w)); }
    return Drawer(
      backgroundColor: Colors.white,
      child: SafeArea(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Padding(padding: const EdgeInsets.fromLTRB(20, 20, 20, 12), child: Row(children: [
          CircleAvatar(radius: 26, backgroundColor: BroColors.tealSoft, child: Text('${profile['name']}'.substring(0, 1), style: t.titleLarge?.copyWith(color: BroColors.teal))),
          const SizedBox(width: 12),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${profile['name']}', style: t.titleMedium),
            Text(backend.currentUser?.phone ?? '', style: t.bodySmall),
          ])),
        ])),
        const Divider(),
        ListTile(leading: const Icon(Icons.receipt_long_outlined), title: const Text('Your rides'), onTap: () => go(History(backend: backend))),
        ListTile(leading: const Icon(Icons.account_balance_wallet_outlined), title: const Text('Wallet & payments'), trailing: Text(inr((profile['wallet'] as num?) ?? 0)), onTap: () => go(Wallet(backend: backend))),
        ListTile(leading: const Icon(Icons.shield_outlined), title: const Text('Safety'), onTap: () => go(Account(backend: backend, safety: true))),
        ListTile(leading: const Icon(Icons.person_outline), title: const Text('Profile & help'), onTap: () => go(Account(backend: backend))),
        const Spacer(),
        Padding(padding: const EdgeInsets.all(20), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const BroWordmark(size: 22),
          const SizedBox(height: 6),
          Text(backend.isDemo ? 'Demo mode · sample captains' : 'Chandigarh tricity', style: t.bodySmall),
        ])),
      ])),
    );
  }
}


class _ServiceTab extends StatelessWidget {
  const _ServiceTab({required this.label, required this.icon, required this.selected, required this.onTap});
  final String label;
  final IconData icon;
  final bool selected;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final fg = selected ? Colors.white : BroColors.ink;
    return Semantics(button: true, selected: selected, label: label, child: Material(
      color: selected ? BroColors.ink : BroColors.paper,
      borderRadius: BorderRadius.circular(14),
      child: InkWell(
        borderRadius: BorderRadius.circular(14), onTap: onTap,
        child: Padding(padding: const EdgeInsets.symmetric(vertical: 10), child: Column(children: [
          Icon(icon, size: 22, color: selected ? BroColors.mint : BroColors.teal),
          const SizedBox(height: 4),
          Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13, color: fg)),
        ])),
      ),
    ));
  }
}
