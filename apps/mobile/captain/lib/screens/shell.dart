import 'package:brodrive_core/brodrive_core.dart';
import 'package:material_ui/material_ui.dart';
import 'home.dart';
import 'earnings.dart';
import 'trips.dart';
import 'account.dart';

class Shell extends StatefulWidget {
  const Shell({super.key, required this.backend});
  final BroBackend backend;
  @override
  State<Shell> createState() => _ShellState();
}

class _ShellState extends State<Shell> {
  int _i = 0;
  @override
  void initState() {
    super.initState();
    Bootstrap.registerPush(topics: ['captains']);
  }
  @override
  Widget build(BuildContext context) {
    final pages = [Home(backend: widget.backend), Earnings(backend: widget.backend), Trips(backend: widget.backend), Account(backend: widget.backend)];
    return Scaffold(
      body: IndexedStack(index: _i, children: pages),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _i, onDestinationSelected: (i) => setState(() => _i = i), height: 66,
        destinations: const [
          NavigationDestination(icon: Icon(Icons.map_outlined), selectedIcon: Icon(Icons.map), label: 'Drive'),
          NavigationDestination(icon: Icon(Icons.account_balance_wallet_outlined), selectedIcon: Icon(Icons.account_balance_wallet), label: 'Earnings'),
          NavigationDestination(icon: Icon(Icons.receipt_long_outlined), selectedIcon: Icon(Icons.receipt_long), label: 'Trips'),
          NavigationDestination(icon: Icon(Icons.person_outline), selectedIcon: Icon(Icons.person), label: 'Account'),
        ],
      ),
    );
  }
}
