import 'dart:async';
import 'package:brodrive_core/brodrive_core.dart';
import 'package:material_ui/material_ui.dart';

/// Pickup + drop search (Ola Places through our server) with "set on map".
class SearchScreen extends StatefulWidget {
  const SearchScreen({super.key, required this.backend, required this.pickup, this.me, this.outstation = false});
  final BroBackend backend;
  final Place pickup;
  final ({double lat, double lng})? me;
  final bool outstation;
  @override
  State<SearchScreen> createState() => _SearchScreenState();
}

class _SearchScreenState extends State<SearchScreen> {
  late Place _pickup = widget.pickup;
  Place? _drop;
  final _pickupC = TextEditingController();
  final _dropC = TextEditingController();
  final _dropF = FocusNode();
  final _pickupF = FocusNode();
  bool _editingPickup = false;
  List<Place> _results = const [];
  bool _loading = false;
  Timer? _deb;

  @override
  void initState() {
    super.initState();
    _pickupC.text = _pickup.title;
    _pickupF.addListener(() { if (_pickupF.hasFocus) setState(() { _editingPickup = true; _results = const []; _pickupC.selection = TextSelection(baseOffset: 0, extentOffset: _pickupC.text.length); }); });
    _dropF.addListener(() { if (_dropF.hasFocus) setState(() { _editingPickup = false; _results = const []; }); });
    WidgetsBinding.instance.addPostFrameCallback((_) => _dropF.requestFocus());
  }

  @override
  void dispose() { _deb?.cancel(); _pickupF.dispose(); _dropF.dispose(); super.dispose(); }

  void _onChanged(String q) {
    _deb?.cancel();
    if (q.trim().length < 2) { setState(() => _results = const []); return; }
    _deb = Timer(const Duration(milliseconds: 300), () async {
      setState(() => _loading = true);
      try {
        final r = await widget.backend.searchPlaces(q.trim(), lat: widget.me?.lat ?? _pickup.lat, lng: widget.me?.lng ?? _pickup.lng);
        if (mounted) setState(() => _results = r);
      } on AppException catch (e) {
        if (mounted) toast(context, e.message);
      } finally {
        if (mounted) setState(() => _loading = false);
      }
    });
  }

  void _choose(Place p) {
    if (_editingPickup) {
      setState(() { _pickup = p; _pickupC.text = p.title; _results = const []; });
      _dropF.requestFocus();
      return;
    }
    _drop = p;
    _dropC.text = p.title;
    Navigator.pop(context, (pickup: _pickup, drop: p));
  }

  Future<void> _onMap() async {
    final start = _editingPickup ? _pickup : (_drop ?? _pickup);
    final p = await Navigator.of(context).push<Place>(MaterialPageRoute(builder: (_) => MapPicker(backend: widget.backend, start: start, title: _editingPickup ? 'Set pickup' : 'Set drop')));
    if (p != null) _choose(p);
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final suggestions = _results.isNotEmpty ? _results : (widget.outstation ? const <Place>[] : tricityPlaces.where((p) => p.title != _pickup.title).toList());
    return Scaffold(
      appBar: AppBar(title: Text(widget.outstation ? 'Outstation trip' : 'Plan your ride')),
      body: Column(children: [
        Container(
          margin: const EdgeInsets.fromLTRB(16, 4, 16, 8),
          padding: const EdgeInsets.fromLTRB(12, 6, 12, 6),
          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(18), border: Border.all(color: BroColors.line)),
          child: Row(children: [
            Column(children: [
              Container(width: 10, height: 10, decoration: const BoxDecoration(color: BroColors.teal, shape: BoxShape.circle)),
              Container(width: 2, height: 34, color: BroColors.line),
              Container(width: 10, height: 10, decoration: BoxDecoration(color: BroColors.bloom, borderRadius: BorderRadius.circular(2))),
            ]),
            const SizedBox(width: 12),
            Expanded(child: Column(children: [
              TextField(controller: _pickupC, focusNode: _pickupF, onChanged: _onChanged, decoration: const InputDecoration(hintText: 'Pickup', border: InputBorder.none, enabledBorder: InputBorder.none, focusedBorder: InputBorder.none, filled: false)),
              const Divider(height: 1),
              TextField(controller: _dropC, focusNode: _dropF, onChanged: _onChanged, textInputAction: TextInputAction.search,
                  decoration: InputDecoration(hintText: widget.outstation ? 'Destination city' : 'Where to?', border: InputBorder.none, enabledBorder: InputBorder.none, focusedBorder: InputBorder.none, filled: false)),
            ])),
          ]),
        ),
        ListTile(leading: const CircleAvatar(backgroundColor: BroColors.tealSoft, child: Icon(Icons.push_pin_outlined, color: BroColors.teal)), title: const Text('Set location on map'), onTap: _onMap),
        if (_editingPickup && widget.me != null)
          ListTile(leading: const CircleAvatar(backgroundColor: BroColors.tealSoft, child: Icon(Icons.my_location, color: BroColors.teal)), title: const Text('Use current location'),
              onTap: () async { final p = await widget.backend.reverseGeocode(widget.me!.lat, widget.me!.lng); _choose(p); }),
        if (_loading) const LinearProgressIndicator(minHeight: 2),
        const Divider(height: 1),
        Expanded(child: ListView(children: [
          if (_results.isEmpty && suggestions.isNotEmpty) Padding(padding: const EdgeInsets.fromLTRB(16, 14, 16, 4), child: Text('Popular in the tricity', style: t.labelLarge?.copyWith(color: BroColors.muted))),
          for (final p in suggestions)
            ListTile(
              leading: const Icon(Icons.place_outlined, color: BroColors.muted),
              title: Text(p.title, maxLines: 1, overflow: TextOverflow.ellipsis),
              subtitle: Text(p.address, maxLines: 1, overflow: TextOverflow.ellipsis),
              onTap: () => _choose(p),
            ),
        ])),
      ]),
    );
  }
}

/// Move the map under a fixed pin; the address under the pin is looked up when the map stops.
class MapPicker extends StatefulWidget {
  const MapPicker({super.key, required this.backend, required this.start, required this.title});
  final BroBackend backend;
  final Place start;
  final String title;
  @override
  State<MapPicker> createState() => _MapPickerState();
}

class _MapPickerState extends State<MapPicker> {
  late Place _place = widget.start;
  bool _looking = false;
  Timer? _deb;

  void _moved(({double lat, double lng}) c) {
    _deb?.cancel();
    setState(() => _looking = true);
    _deb = Timer(const Duration(milliseconds: 450), () async {
      try {
        final p = await widget.backend.reverseGeocode(c.lat, c.lng);
        if (mounted) setState(() => _place = p);
      } on AppException catch (_) {
        if (mounted) setState(() => _place = Place(lat: c.lat, lng: c.lng, address: 'Pinned location'));
      } finally {
        if (mounted) setState(() => _looking = false);
      }
    });
  }

  @override
  void dispose() { _deb?.cancel(); super.dispose(); }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: Text(widget.title)),
      body: Stack(children: [
        Positioned.fill(child: BroMap(initial: (lat: widget.start.lat, lng: widget.start.lng), onCenterChanged: _moved, bottomPadding: 0)),
        const IgnorePointer(child: Center(child: Padding(padding: EdgeInsets.only(bottom: 40), child: Icon(Icons.location_on, size: 48, color: BroColors.bloom)))),
        Align(alignment: Alignment.bottomCenter, child: Container(
          margin: const EdgeInsets.all(14), padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(22), boxShadow: _shadow),
          child: SafeArea(top: false, child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(_looking ? 'Finding address…' : _place.title, style: t.titleMedium),
            const SizedBox(height: 2),
            Text(_looking ? ' ' : _place.address, maxLines: 2, overflow: TextOverflow.ellipsis, style: t.bodySmall),
            const SizedBox(height: 12),
            SizedBox(width: double.infinity, child: FilledButton(onPressed: _looking ? null : () => Navigator.pop(context, _place), child: const Text('Confirm location'))),
          ])),
        )),
      ]),
    );
  }
}

const _shadow = [BoxShadow(color: Color(0x1F062A28), blurRadius: 16, offset: Offset(0, 4))];
