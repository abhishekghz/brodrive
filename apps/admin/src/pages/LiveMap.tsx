import { useState } from 'react';
import { useCollection } from '../data';
import { MapView, type Pt } from '../map';
import { CAT, Chip, PageHead, Status, ago } from '../ui';

export function LiveMap() {
  const locs = useCollection('captainLocations') ?? [];
  const active = useCollection('bookings', { where: [['status', 'in', ['searching', 'negotiating', 'accepted', 'arrived', 'started']]] }) ?? [];
  const sos = useCollection('sosIncidents', { where: [['status', 'in', ['open', 'escalated', 'acknowledged']]] }) ?? [];
  const [show, setShow] = useState({ free: true, busy: true, offline: false, waiting: true });
  const [cat, setCat] = useState('');
  const fresh = (l: any) => Date.now() - (l.updatedAt ?? 0) < 10 * 60e3;
  const pts: Pt[] = [
    ...locs.filter((l) => (!cat || l.categoryId === cat)).filter((l) => (l.online && fresh(l) ? (l.busy ? show.busy : show.free) : show.offline))
      .map((l) => ({ id: `c:${l.id}`, lat: l.lat, lng: l.lng, kind: (l.online && fresh(l) ? (l.busy ? 'busy' : 'captain') : 'offline') as Pt['kind'], label: `${l.name ?? ''} · ${CAT[l.categoryId] ?? ''}` })),
    ...(show.waiting ? active.filter((b) => b.status === 'searching' || b.status === 'negotiating').map((b) => ({ id: `b:${b.id}`, lat: b.pickup.lat, lng: b.pickup.lng, kind: 'waiting' as const, label: `Waiting · ${CAT[b.categoryId]}` })) : []),
    ...sos.filter((s) => s.location).map((s) => ({ id: `s:${s.id}`, lat: s.location.lat, lng: s.location.lng, kind: 'sos' as const, label: 'SOS' })),
  ];
  const online = locs.filter((l) => l.online && fresh(l));
  const pickPt = (id: string) => { const [k, v] = id.split(':'); location.hash = k === 'b' ? `#/bookings/${v}` : k === 's' ? `#/safety/${v}` : `#/captains/${v}`; };
  return <>
    <PageHead title="Live map" sub={`${online.length} captains online · ${online.filter((l) => l.busy).length} on trips · ${active.length} active bookings`}>
      <select className="input" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All vehicles</option>{Object.entries(CAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
    </PageHead>
    <div className="row wrap" style={{ marginBottom: 10 }}>
      {([['free', 'Free captains', 'teal'], ['busy', 'On a trip', 'bloom'], ['waiting', 'Riders waiting', 'warn'], ['offline', 'Offline / stale', '']] as const).map(([k, l, t]) =>
        <label key={k} className="check"><input type="checkbox" checked={show[k]} onChange={(e) => setShow({ ...show, [k]: e.target.checked })} /><Chip t={t}>{l}</Chip></label>)}
      {sos.length > 0 && <Chip t="bad">● {sos.length} SOS on map</Chip>}
    </div>
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 320px', height: 'calc(100vh - 190px)' }}>
      <div className="card" style={{ overflow: 'hidden' }}><MapView points={pts} onPick={pickPt} fit={false} /></div>
      <div className="card" style={{ overflowY: 'auto' }}>
        <div className="toolbar"><h2>Active rides</h2></div>
        {active.length === 0 && <div className="muted" style={{ padding: 16 }}>No rides in progress.</div>}
        {active.map((b) => <a key={b.id} href={`#/bookings/${b.id}`} style={{ display: 'block', padding: '10px 14px', borderBottom: '1px solid var(--line)', color: 'inherit', textDecoration: 'none' }}>
          <div className="row"><b className="mono">{b.id}</b><span className="grow" /><Status s={b.status} /></div>
          <div className="small">{b.pickup?.name} → {b.drop?.name ?? 'Rental'}</div>
          <div className="small muted">{CAT[b.categoryId]} · {b.captain?.name ?? 'no captain yet'} · {ago(b.createdAt)}{b.sosOpen ? ' · ⚠ SOS' : ''}</div>
        </a>)}
      </div>
    </div>
  </>;
}
