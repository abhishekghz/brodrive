import { useEffect, useRef } from 'react';
import maplibregl, { type StyleSpecification, type GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

const OLA = import.meta.env.VITE_OLA_MAPS_KEY as string | undefined;
const OSM: StyleSpecification = {
  version: 8,
  sources: { osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, attribution: '© OpenStreetMap contributors' } },
  layers: [{ id: 'osm', type: 'raster', source: 'osm', paint: { 'raster-saturation': -0.6, 'raster-brightness-min': 0.05 } }],
};

export interface Pt { id: string; lat: number; lng: number; kind: 'captain' | 'busy' | 'offline' | 'pickup' | 'waiting' | 'drop' | 'sos' | 'vehicle'; label?: string }
const color: Record<Pt['kind'], string> = { captain: '#0F766E', busy: '#E2367A', offline: '#93A3A1', pickup: '#0F766E', waiting: '#D97706', drop: '#E2367A', sos: '#DC2626', vehicle: '#062A28' };

/** MapLibre map with Ola Maps vector tiles (same provider as brodrive.in and the apps); OSM when no key is configured. */
export function MapView({ points, line, onPick, fit = true }: { points: Pt[]; line?: [number, number][]; onPick?: (id: string) => void; fit?: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const ready = useRef(false);
  const fitted = useRef(false);
  const latest = useRef({ points, line });
  latest.current = { points, line };

  useEffect(() => {
    const m = new maplibregl.Map({
      container: el.current!,
      style: OLA ? 'https://api.olamaps.io/tiles/vector/v1/styles/default-light-standard/style.json' : OSM,
      center: [76.7794, 30.7333], zoom: 11.3, attributionControl: { compact: true },
      transformRequest: (url) => (OLA && url.includes('olamaps.io') ? { url: url + (url.includes('?') ? '&' : '?') + 'api_key=' + OLA } : { url }),
    });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    m.on('load', () => {
      m.addSource('line', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      m.addLayer({ id: 'line', type: 'line', source: 'line', paint: { 'line-color': '#0F766E', 'line-width': 4, 'line-opacity': 0.85 } });
      m.addSource('pts', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      m.addLayer({ id: 'halo', type: 'circle', source: 'pts', filter: ['==', ['get', 'kind'], 'sos'], paint: { 'circle-radius': 22, 'circle-color': '#DC2626', 'circle-opacity': 0.18 } });
      m.addLayer({ id: 'pts', type: 'circle', source: 'pts', paint: { 'circle-radius': ['match', ['get', 'kind'], 'sos', 9, 'pickup', 8, 'drop', 8, 6.5], 'circle-color': ['get', 'color'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 } });
      if (m.getStyle().glyphs) m.addLayer({ id: 'labels', type: 'symbol', source: 'pts', layout: { 'text-field': ['get', 'label'], 'text-size': 11, 'text-offset': [0, 1.3], 'text-anchor': 'top', 'text-optional': true }, paint: { 'text-color': '#0E1A19', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } });
      m.on('click', 'pts', (e) => { const id = e.features?.[0]?.properties?.id; if (id && onPick) onPick(String(id)); });
      m.on('mouseenter', 'pts', () => { m.getCanvas().style.cursor = onPick ? 'pointer' : ''; });
      m.on('mouseleave', 'pts', () => { m.getCanvas().style.cursor = ''; });
      ready.current = true;
      draw();
    });
    map.current = m;
    return () => { m.remove(); map.current = null; ready.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const draw = () => {
    const m = map.current; if (!m || !ready.current) return;
    const { points: p, line: l } = latest.current;
    (m.getSource('pts') as GeoJSONSource).setData({ type: 'FeatureCollection', features: p.map((x) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [x.lng, x.lat] }, properties: { id: x.id, kind: x.kind, color: color[x.kind], label: x.label ?? '' } })) });
    (m.getSource('line') as GeoJSONSource).setData({ type: 'FeatureCollection', features: l?.length ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: l }, properties: {} }] : [] });
    if (fit && !fitted.current && (p.length > 1 || l?.length)) {
      const b = new maplibregl.LngLatBounds();
      p.forEach((x) => b.extend([x.lng, x.lat])); l?.forEach((c) => b.extend(c));
      m.fitBounds(b, { padding: 60, maxZoom: 15, duration: 0 });
      fitted.current = true;
    }
  };
  useEffect(draw, [points, line]);

  return <div ref={el} className="map" />;
}

/** Google-encoded polyline → [lng, lat][] */
export function decodePolyline(str?: string | null): [number, number][] {
  if (!str) return [];
  let i = 0, lat = 0, lng = 0; const out: [number, number][] = [];
  while (i < str.length) {
    let b, sh = 0, r = 0;
    do { b = str.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32);
    lat += r & 1 ? ~(r >> 1) : r >> 1; sh = 0; r = 0;
    do { b = str.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32);
    lng += r & 1 ? ~(r >> 1) : r >> 1;
    out.push([lng / 1e5, lat / 1e5]);
  }
  return out;
}
