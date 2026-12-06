import 'package:brodrive_core/brodrive_core.dart';
import 'package:material_ui/material_ui.dart';
import 'home.dart';
import 'profile_setup.dart';

/// Signed out → welcome; signed in without a name → profile setup; otherwise home.
class Gate extends StatelessWidget {
  const Gate({super.key, required this.backend});
  final BroBackend backend;
  @override
  Widget build(BuildContext context) => StreamBuilder<BroUser?>(
        stream: backend.authState(),
        builder: (context, auth) {
          if (auth.connectionState == ConnectionState.waiting) return const _Splash();
          if (auth.data == null) return Welcome(backend: backend);
          return StreamBuilder<Map<String, dynamic>?>(
            stream: backend.riderProfile(),
            builder: (context, p) {
              if (!p.hasData && p.connectionState == ConnectionState.waiting) return const _Splash();
              final name = '${p.data?['name'] ?? ''}';
              if (name.isEmpty) return ProfileSetup(backend: backend);
              return Home(backend: backend, profile: p.data!);
            },
          );
        },
      );
}

class _Splash extends StatelessWidget {
  const _Splash();
  @override
  Widget build(BuildContext context) => const Scaffold(body: Center(child: BroWordmark(size: 30)));
}

class Welcome extends StatelessWidget {
  const Welcome({super.key, required this.backend});
  final BroBackend backend;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    Widget mode(String icon, String label) => Column(children: [
          VehicleIcon(icon, size: 62),
          const SizedBox(height: 6),
          Text(label, style: t.labelMedium),
        ]);
    return Scaffold(
      body: SafeArea(child: Padding(
        padding: const EdgeInsets.fromLTRB(24, 20, 24, 20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const BroWordmark(),
          const Spacer(),
          Text('Rides across\nthe tricity,\nat a fair price.', style: t.displaySmall?.copyWith(fontSize: 36, height: 1.08)),
          const SizedBox(height: 14),
          Text('Bike, auto, e-rickshaw and cabs in Chandigarh, Mohali, Panchkula and Zirakpur. Fares within government-notified limits, and you can name your own.', style: t.bodyLarge?.copyWith(color: BroColors.muted)),
          const SizedBox(height: 28),
          Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [mode('bike', 'Bike'), mode('auto', 'Auto'), mode('erick', 'E-rick'), mode('hatch', 'Cab'), mode('suv', 'XL')]),
          const Spacer(),
          FilledButton(
            onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => PhoneLogin(backend: backend, header: const BroWordmark()))),
            child: const Text('Continue with mobile number'),
          ),
          const SizedBox(height: 12),
          Center(child: Text('By continuing you agree to the Terms and Privacy Policy.', style: t.bodySmall)),
        ]),
      )),
    );
  }
}
