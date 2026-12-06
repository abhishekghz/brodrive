import 'dart:convert';
import 'package:http/http.dart' as http;

/// Ola Maps vector style for MapLibre.
///
/// Ola serves MapLibre-compatible styles, but every tile, sprite and font request needs `api_key`.
/// We download the style once, append the key to every URL inside it (and inline the TileJSON),
/// then hand the JSON string to MapLibre. Same Ola map as brodrive.in.
///
/// Key: pass with --dart-define=OLA_MAPS_KEY=... (a key restricted to the app in the Ola console;
/// never the website key, which is locked to brodrive.in).
class OlaStyle {
  OlaStyle._();
  static const key = String.fromEnvironment('OLA_MAPS_KEY');
  static const _base = 'https://api.olamaps.io/tiles/vector/v1/styles';
  static final _cache = <String, String>{};

  static bool get hasKey => key.isNotEmpty;

  static String _withKey(String url) => url.contains('api_key=') ? url : '$url${url.contains('?') ? '&' : '?'}api_key=$key';

  static Future<String> load({bool dark = false}) async {
    if (!hasKey) return fallback(dark: dark);
    final name = dark ? 'default-dark-standard' : 'default-light-standard';
    if (_cache[name] != null) return _cache[name]!;
    try {
      final res = await http.get(Uri.parse(_withKey('$_base/$name/style.json'))).timeout(const Duration(seconds: 8));
      if (res.statusCode != 200) return fallback(dark: dark);
      final style = jsonDecode(res.body) as Map<String, dynamic>;
      final sources = (style['sources'] as Map<String, dynamic>? ?? {});
      for (final s in sources.values) {
        final src = s as Map<String, dynamic>;
        if (src['url'] is String) {
          final tj = await http.get(Uri.parse(_withKey(src['url'] as String))).timeout(const Duration(seconds: 8));
          if (tj.statusCode == 200) {
            final j = jsonDecode(tj.body) as Map<String, dynamic>;
            src.remove('url');
            src['tiles'] = [for (final t in (j['tiles'] as List)) _withKey('$t')];
            for (final k in ['minzoom', 'maxzoom', 'bounds', 'attribution']) { if (j[k] != null) src[k] = j[k]; }
          }
        }
        if (src['tiles'] is List) src['tiles'] = [for (final t in src['tiles'] as List) _withKey('$t')];
      }
      if (style['sprite'] is String) style['sprite'] = _withKey(style['sprite'] as String);
      if (style['glyphs'] is String) style['glyphs'] = _withKey(style['glyphs'] as String).replaceAll('%7B', '{').replaceAll('%7D', '}');
      return _cache[name] = jsonEncode(style);
    } catch (_) {
      return fallback(dark: dark);
    }
  }

  /// Used only when no Ola key is configured (demo builds): OpenStreetMap raster tiles.
  static String fallback({bool dark = false}) => jsonEncode({
        'version': 8,
        // The map plugin adds a symbol layer for annotations; without a glyphs URL that fails and no pins/route get drawn.
        'glyphs': 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
        'sources': {
          'osm': {'type': 'raster', 'tiles': ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], 'tileSize': 256, 'attribution': '© OpenStreetMap contributors', 'maxzoom': 19},
        },
        'layers': [
          {'id': 'bg', 'type': 'background', 'paint': {'background-color': dark ? '#0b2422' : '#eef2f1'}},
          {'id': 'osm', 'type': 'raster', 'source': 'osm', 'paint': dark
              ? {'raster-saturation': -0.9, 'raster-brightness-max': 0.45, 'raster-contrast': 0.1, 'raster-hue-rotate': 160}
              : {'raster-saturation': -0.55, 'raster-brightness-min': 0.12}},
        ],
      });
}
