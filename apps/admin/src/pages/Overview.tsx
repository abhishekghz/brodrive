import { useCollection } from '../data';
import { CAT, Chip, Loading, PageHead, Status, ago, money } from '../ui';

const istDay = (offset = 0) => new Date(Date.now() + 5.5 * 3600e3 - offset * 864e5).toISOString().slice(0, 10);

export function Overview() {
  const stats = useCollection('stats', { where: [['__name__', '>=', istDay(13)]] });
  const locs = useCollection('captainLocations', { where: [['online', '==', true]] });
  const active = useCollection('bookings', { where: [['status', 'in', ['searching', 'negotiating', 'accepted', 'arrived', 'started']]] });
  const pending = useCollection('captains', { where: [['status', 'in', ['submitted', 'under_review']]] });
  const sos = useCollection('sosIncidents', { where: [['status', 'in', ['open', 'escalated']]] });
  const recent = useCollection('bookings', { orderBy: ['createdAt', 'desc'], limit: 8 });
  if (!stats || !locs || !active || !recent) return <Loading />;
  const byDay = Object.fromEntries(stats.map((s) => [s.id, s]));
  const today = byDay[istDay()] ?? {}; const yday = byDay[istDay(1)] ?? {};
  const days = Array.from({ length: 14 }, (_, i) => istDay(13 - i));
  const max = Math.max(1, ...days.map((d) => byDay[d]?.requested ?? 0));
  const cat = today.byCategory ?? {}; const catTotal = Math.max(1, Object.values<number>(cat).reduce((a, b) => a + b, 0));
  const fill = today.requested ? Math.round((today.completed ?? 0) / today.requested * 100) : 0;
  const stuck = active.filter((b) => b.status === 'searching' && Date.now() - b.createdAt > 3 * 60e3);
  const delta = (a?: number, b?: number) => (b ? `${a! >= b ? '▲' : '▼'} ${Math.abs(Math.round(((a ?? 0) - b) / b * 100))}% vs yesterday` : 'no data yesterday');

  return <>
    <PageHead title="Today in the tricity" sub={new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })} />
    <div className="grid g4">
      <div className="card pad kpi"><div className="label">Rides completed</div><div className="val">{today.completed ?? 0}</div><div className="delta">{delta(today.completed, yday.completed)}</div></div>
      <div className="card pad kpi"><div className="label">Gross fares</div><div className="val">{money(today.revenue ?? 0)}</div><div className="delta">{delta(today.revenue, yday.revenue)}</div></div>
      <div className="card pad kpi"><div className="label">BroDrive commission</div><div className="val">{money(today.commission ?? 0)}</div><div className="delta">{today.revenue ? `${Math.round(today.commission / today.revenue * 100)}% take rate` : '—'}</div></div>
      <div className="card pad kpi"><div className="label">Fill rate</div><div className="val">{fill}%</div><div className="delta">{today.requested ?? 0} requested · {today.cancelled ?? 0} cancelled · {today.unfulfilled ?? 0} no captain</div></div>
    </div>
    <div className="grid g3" style={{ marginTop: 14 }}>
      <div className="card pad kpi"><div className="label">Captains online</div><div className="val">{locs.length}</div><div className="delta">{locs.filter((l) => l.busy).length} on a ride · {locs.filter((l) => !l.busy).length} free</div></div>
      <div className="card pad kpi"><div className="label">Rides in progress</div><div className="val">{active.length}</div><div className="delta">{active.filter((b) => b.status === 'searching' || b.status === 'negotiating').length} looking for a captain</div></div>
      <div className="card pad kpi"><div className="label">Needs attention</div><div className="val" style={{ color: (sos?.length || stuck.length) ? 'var(--sos)' : undefined }}>{(sos?.length ?? 0) + (pending?.length ?? 0) + stuck.length}</div>
        <div className="delta row wrap" style={{ gap: 6, marginTop: 4 }}>
          {!!sos?.length && <a href="#/safety"><Chip t="bad">{sos.length} SOS</Chip></a>}
          {!!pending?.length && <a href="#/captains"><Chip t="warn">{pending.length} to verify</Chip></a>}
          {!!stuck.length && <a href="#/bookings"><Chip t="bloom">{stuck.length} waiting 3+ min</Chip></a>}
          {!sos?.length && !pending?.length && !stuck.length && 'All clear'}
        </div></div>
    </div>
    <div className="grid g2" style={{ marginTop: 14 }}>
      <div className="card pad">
        <h2>Last 14 days</h2><div className="small muted" style={{ marginBottom: 12 }}>Requested (light) vs completed (teal)</div>
        <div className="spark">{days.map((d) => { const s = byDay[d] ?? {}; return <div key={d} title={`${d}: ${s.completed ?? 0}/${s.requested ?? 0}`} style={{ height: `${(s.requested ?? 0) / max * 100}%` }}><i style={{ height: `${s.requested ? (s.completed ?? 0) / s.requested * 100 : 0}%` }} /></div>; })}</div>
        <div className="row small muted" style={{ marginTop: 6 }}><span>{days[0].slice(5)}</span><span className="grow" /><span>Today</span></div>
      </div>
      <div className="card pad">
        <h2>Rides by vehicle today</h2>
        <div className="col" style={{ marginTop: 12 }}>
          {Object.keys(CAT).map((k) => <div key={k}>
            <div className="row small"><b>{CAT[k]}</b><span className="grow" /><span className="muted">{cat[k] ?? 0} · {Math.round((cat[k] ?? 0) / catTotal * 100)}%</span></div>
            <div className="bar"><span style={{ width: `${(cat[k] ?? 0) / catTotal * 100}%` }} /></div>
          </div>)}
        </div>
      </div>
    </div>
    <div className="card" style={{ marginTop: 14 }}>
      <div className="toolbar"><h2 className="grow">Latest bookings</h2><a className="btn sm" href="#/bookings">All bookings</a></div>
      <table className="t"><tbody>
        {recent.map((b) => <tr key={b.id} className="click" onClick={() => (location.hash = `#/bookings/${b.id}`)}>
          <td className="mono">{b.id}</td><td>{CAT[b.categoryId]}</td><td>{b.pickup?.name ?? b.pickup?.address} → {b.drop?.name ?? 'Rental'}</td><td><Status s={b.status} /></td><td className="num">{money(b.final?.fare ?? b.agreedFare ?? b.quote?.total)}</td><td className="muted small">{ago(b.createdAt)}</td>
        </tr>)}
      </tbody></table>
    </div>
  </>;
}
