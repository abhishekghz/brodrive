import 'package:brodrive_core/brodrive_core.dart';
import 'package:material_ui/material_ui.dart';
import 'welcome.dart';
import 'register.dart';
import 'verification.dart';
import 'shell.dart';

/// Decides which screen a captain sees: welcome/login → registration → verification → work.
class Gate extends StatelessWidget {
  const Gate({super.key, required this.backend});
  final BroBackend backend;
  @override
  Widget build(BuildContext context) {
    return StreamBuilder<BroUser?>(
      stream: backend.authState(),
      builder: (context, auth) {
        if (auth.connectionState == ConnectionState.waiting) return const _Splash();
        if (auth.data == null) return Welcome(backend: backend);
        return StreamBuilder<Map<String, dynamic>?>(
          stream: backend.captainProfile(),
          builder: (context, p) {
            if (!p.hasData && p.connectionState == ConnectionState.waiting) return const _Splash();
            final status = '${p.data?['status'] ?? 'new'}';
            switch (status) {
              case 'approved':
                return Shell(backend: backend);
              case 'submitted':
              case 'under_review':
              case 'suspended':
                return Verification(backend: backend, status: status);
              default: // new, draft, rejected
                return Register(backend: backend, profile: p.data ?? const {}, rejected: status == 'rejected');
            }
          },
        );
      },
    );
  }
}

class _Splash extends StatelessWidget {
  const _Splash();
  @override
  Widget build(BuildContext context) => const Scaffold(body: Center(child: BroWordmark(onDark: true, suffix: 'captain')));
}
