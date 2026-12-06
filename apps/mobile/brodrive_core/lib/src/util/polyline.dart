/// Decodes an encoded polyline (Google/Ola format, precision 5).
List<({double lat, double lng})> decodePolyline(String s) {
  final out = <({double lat, double lng})>[];
  var i = 0, lat = 0, lng = 0;
  while (i < s.length) {
    for (var k = 0; k < 2; k++) {
      var shift = 0, result = 0, b = 0;
      do { b = s.codeUnitAt(i++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
      // Arithmetic, not ~ / <<: on the web Dart ints use unsigned 32-bit bitwise ops, which broke negative deltas.
      final d = (result & 1) != 0 ? -(result >> 1) - 1 : result >> 1;
      if (k == 0) { lat += d; } else { lng += d; }
    }
    out.add((lat: lat / 1e5, lng: lng / 1e5));
  }
  return out;
}

String encodePolyline(List<({double lat, double lng})> pts) {
  final sb = StringBuffer();
  var pLat = 0, pLng = 0;
  void enc(int v) {
    var x = v < 0 ? -2 * v - 1 : 2 * v;
    while (x >= 0x20) { sb.writeCharCode((0x20 | (x & 0x1f)) + 63); x >>= 5; }
    sb.writeCharCode(x + 63);
  }
  for (final p in pts) {
    final la = (p.lat * 1e5).round(), ln = (p.lng * 1e5).round();
    enc(la - pLat); enc(ln - pLng); pLat = la; pLng = ln;
  }
  return sb.toString();
}
