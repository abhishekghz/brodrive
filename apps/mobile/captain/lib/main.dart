import 'package:brodrive_core/brodrive_core.dart';
import 'package:material_ui/material_ui.dart';
import 'screens/gate.dart';
// After `flutterfire configure` this file exists; until then the app runs in demo mode.
import 'firebase_config.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final backend = await Bootstrap.init(options: firebaseOptions, captain: true);
  runApp(CaptainApp(backend: backend));
}

class CaptainApp extends StatelessWidget {
  const CaptainApp({super.key, required this.backend});
  final BroBackend backend;
  @override
  Widget build(BuildContext context) => MaterialApp(
        title: 'BroDrive Captain',
        debugShowCheckedModeBanner: false,
        theme: BroTheme.captain(),
        home: Gate(backend: backend),
      );
}
