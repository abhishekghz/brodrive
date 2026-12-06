import 'package:brodrive_core/brodrive_core.dart';
import 'package:material_ui/material_ui.dart';
import 'firebase_config.dart';
import 'screens/gate.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final backend = await Bootstrap.init(options: firebaseOptions);
  runApp(RiderApp(backend: backend));
}

class RiderApp extends StatelessWidget {
  const RiderApp({super.key, required this.backend});
  final BroBackend backend;
  @override
  Widget build(BuildContext context) => MaterialApp(
        title: 'BroDrive',
        debugShowCheckedModeBanner: false,
        theme: BroTheme.rider(),
        home: Gate(backend: backend),
      );
}
