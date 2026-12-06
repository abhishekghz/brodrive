import { useMemo, useState } from 'react';
import type { Me } from '../App';
import { call, useCollection, useDoc, type Row } from '../data';
import { MapView, decodePolyline, type Pt } from '../map';
import { CAT, Chip, Drawer, Empty, Loading, PageHead, Status, ago, ask, dt, money, useAction } from '../ui';

const GROUPS: Record<string, string[]> = {
  active: ['scheduled', 'searching', 'negotiating', 'accepted', 'arrived', 'started'],
  completed: ['completed'],
  problems: ['cancelled', 'expired'],
};

export function Bookings({ me, openId }: { me: Me; openId?: string }) {
  const [group, setGroup] = useState<'active' | 'completed' | 'problems' | 'all'>('active');
  const [cat, setCat] = useState('');
  const [q, setQ] = useState('');
  const rows = useCollection('bookings', group === 'all' ? { orderBy: ['createdAt', 'desc'], limit: 300 } : { where: [['status', 'in', GROUPS[group]]], orderBy: ['createdAt', 'desc'], limit: 300 });
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (rows ?? []).filter((b) => (!cat || b.categoryId === cat) && (!s || [b.id, b.riderName, b.riderPhone, b.captain?.name, b.captain?.phone, b.captain?.vehicle?.regNo].some((x) => String(x ?? '').toLowerCase().includes(s))));
  }, [rows, q, cat]);
  const close = () => (location.hash = '#/bookings');
  return <>
    <PageHead title="Bookings" sub="Every ride from request to rating. Click a row for details and actions." />
    <div className="card">
      <div className="toolbar">
        <div className="tabs">{(['active', 'completed', 'problems', 'all'] as const).map((g) => <button key={g} className={group === g ? 'on' : ''} onClick={() => setGroup(g)}>{{ active: 'In progress', completed: 'Completed', problems: 'Cancelled / no captain', all: 'All' }[g]}</button>)}</div>
        <select className="input" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All vehicles</option>{Object.entries(CAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <input className="input grow" placeholder="Search booking ID, name, phone or vehicle number" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {!rows ? <Loading /> : list.length === 0 ? <Empty>No bookings here.</Empty> :
        <div style={{ overflowX: 'auto' }}><table className="t">
          <thead><tr><th>Booking</th><th>When</th><th>Rider</th><th>Captain</th><th>Route</th><th>Vehicle</th><th>Status</th><th>Pay</th><th className="num">Fare</th></tr></thead>
          <tbody>{list.map((b) => <tr key={b.id} className="click" onClick={() => (location.hash = `#/bookings/${b.id}`)}>
            <td className="mono">{b.id}{b.sosOpen && <> <Chip t="bad">SOS</Chip></>}{b.safeHer && <> <Chip t="bloom">SafeHer</Chip></>}</td>
            <td className="small">{b.scheduledAt ? <>📅 {dt(b.scheduledAt)}</> : ago(b.createdAt)}</td>
            <td>{b.riderName}<div className="small muted">{b.riderPhone}</div></td>
            <td>{b.captain?.name ?? <span className="faint">—</span>}<div className="small muted mono">{b.captain?.vehicle?.regNo}</div></td>
            <td className="small" style={{ maxWidth: 260 }}>{b.pickup?.name ?? b.pickup?.address}<br /><span className="muted">→ {b.drop?.name ?? b.drop?.address ?? 'Hourly rental'}</span></td>
            <td>{CAT[b.categoryId]}{b.service !== 'city' && <div className="small muted">{b.service}</div>}</td>
            <td><Status s={b.status} /></td>
            <td className="small">{b.payment?.method?.replace('_', ' ')}<div><Status s={b.payment?.status} /></div></td>
            <td className="num b">{money(b.final?.fare ?? b.agreedFare ?? b.offeredFare ?? b.quote?.total)}</td>
          </tr>)}</tbody>
        </table></div>}
    </div>
    {openId && <BookingDrawer id={openId} me={me} onClose={close} />}
  </>;
}

function BookingDrawer({ id, me, onClose }: { id: string; me: Me; onClose: () => void }) {
  const b = useDoc(`bookings/${id}`);
  const live = useDoc(`liveTrips/${id}`);
  const free = useCollection(b?.categoryId ? 'captainLocations' : null, { where: [['online', '==', true], ['categoryId', '==', b?.categoryId ?? '']] });
  const { busy, run } = useAction();
  const [assignTo, setAssignTo] = useState('');
  if (b === undefined) return <Drawer title="Loading…" onClose={onClose}><Loading /></Drawer>;
  if (b === null) return <Drawer title="Not found" onClose={onClose}><Empty>Booking {id} does not exist.</Empty></Drawer>;
  const ops = me.role === 'owner' || me.role === 'ops';
  const canCancel = ops || me.role === 'support';
  const money_ = me.role === 'owner' || me.role === 'finance';
  const activeNow = GROUPS.active.includes(b.status);
  const pts: Pt[] = [{ id: 'p', lat: b.pickup.lat, lng: b.pickup.lng, kind: 'pickup', label: 'Pickup' }];
  if (b.drop) pts.push({ id: 'd', lat: b.drop.lat, lng: b.drop.lng, kind: 'drop', label: 'Drop' });
  if (live?.lat) pts.push({ id: 'v', lat: live.lat, lng: live.lng, kind: 'vehicle', label: `${b.captain?.name ?? 'Captain'} · ${ago(live.updatedAt)}` });
  const fare = b.final?.fare ?? b.agreedFare ?? b.offeredFare ?? b.quote?.total;
  const lines: { label: string; amount: number }[] = b.final?.lines ?? b.quote?.lines ?? [];
  const steps: [string, number | undefined][] = [['Requested', b.createdAt], ['Scheduled for', b.scheduledAt], ['Captain accepted', b.acceptedAt], ['Arrived at pickup', b.arrivedAt], ['Trip started (PIN ok)', b.startedAt], ['Completed', b.completedAt], ['Ended', b.status === 'cancelled' || b.status === 'expired' ? b.endedAt ?? b.updatedAt : undefined]];

  return <Drawer title={<span className="mono">{b.id}</span>} onClose={onClose} actions={<Status s={b.status} />}>
    {b.sosOpen && <a href="#/safety" className="sos-banner" style={{ borderRadius: 12, padding: '10px 14px' }}>⚠ SOS is active on this ride. Open the safety desk.</a>}
    <div style={{ height: 260 }}><MapView points={pts} line={decodePolyline(b.route?.polyline)} /></div>
    <div className="grid g2">
      <div><div className="section-title">Rider</div><div className="b">{b.riderName}</div><div className="muted">{b.riderPhone}</div>
        {b.bookFor && <div className="small">Riding: {b.bookFor.name} · {b.bookFor.phone}</div>}
        {b.ratingByCaptain && <div className="small">Captain rated rider ★ {b.ratingByCaptain.stars}</div>}</div>
      <div><div className="section-title">Captain</div>
        {b.captain ? <><a className="b" href={`#/captains/${b.captainId}`}>{b.captain.name}</a><div className="muted">{b.captain.phone}</div><div className="small mono">{b.captain.vehicle?.regNo} · {b.captain.vehicle?.model}</div></> : <div className="muted">Not assigned</div>}
        {b.ratingByRider && <div className="small">Rider rated ★ {b.ratingByRider.stars}{b.ratingByRider.tags?.length ? ` · ${b.ratingByRider.tags.join(', ')}` : ''}</div>}</div>
    </div>
    <dl className="kv">
      <dt>Service</dt><dd>{CAT[b.categoryId]} · {b.service}{b.rentalPackage ? ` · ${b.rentalPackage}` : ''}{b.outstation ? ` · ${b.outstation.trip}, ${b.outstation.days} day(s)` : ''}</dd>
      <dt>Pickup</dt><dd>{b.pickup.address}</dd>
      <dt>Drop</dt><dd>{b.drop?.address ?? '—'}</dd>
      <dt>Distance</dt><dd>{b.route?.km} km planned · {b.route?.minutes} min{b.final ? ` · billed ${b.final.km} km, ${b.final.minutes} min` : ''}</dd>
      <dt>Payment</dt><dd>{b.payment?.method?.replace('_', ' ')} · <Status s={b.payment?.status} />{b.payment?.refunded ? ` · refunded ${money(b.payment.refunded)}` : ''}</dd>
      {b.offeredFare && <><dt>Rider offered</dt><dd>{money(b.offeredFare)}{b.agreedFare ? ` · agreed ${money(b.agreedFare)}` : ''}</dd></>}
      {b.couponCode && <><dt>Coupon</dt><dd>{b.couponCode}</dd></>}
      {b.cancel && <><dt>Cancelled by</dt><dd>{b.cancel.by} · {b.cancel.reason}{b.cancel.fee ? ` · fee ${money(b.cancel.fee)}` : ''}</dd></>}
    </dl>
    <div className="card pad">
      <div className="section-title">Fare</div>
      {lines.map((l, i) => <div key={i} className="row small"><span>{l.label}</span><span className="grow" /><span>{money(l.amount)}</span></div>)}
      <div className="row b" style={{ marginTop: 6, borderTop: '1px solid var(--line)', paddingTop: 6 }}><span>Total</span><span className="grow" /><span>{money(fare)}</span></div>
      {b.final && <div className="row small muted"><span>Captain earning {money(b.final.captainEarning)}</span><span className="grow" /><span>Commission {money(b.final.commission)}</span></div>}
    </div>
    <div><div className="section-title">Timeline</div><div className="timeline">{steps.filter((s) => s[1]).map(([l, t]) => <div key={l} className="small"><b>{l}</b> <span className="muted">{dt(t)}</span></div>)}</div></div>
    {b.counters && Object.keys(b.counters).length > 0 && <div><div className="section-title">Captain offers</div>{Object.entries<any>(b.counters).map(([cid, c]) => <div key={cid} className="row small"><span>{c.name} ({c.vehicle})</span><span className="grow" /><b>{money(c.fare)}</b></div>)}</div>}

    {activeNow && (ops || canCancel) && <div className="card pad col">
      <div className="section-title">Actions</div>
      {ops && !b.captainId && <div className="row">
        <select className="input grow" value={assignTo} onChange={(e) => setAssignTo(e.target.value)}>
          <option value="">Assign a free {CAT[b.categoryId]} captain…</option>
          {(free ?? []).filter((c: Row) => !c.busy).map((c: Row) => <option key={c.id} value={c.id}>{c.name} · ★ {c.rating}</option>)}
        </select>
        <button className="btn primary" disabled={!assignTo || busy} onClick={() => run(() => call('adminAssignBooking', { bookingId: b.id, captainId: assignTo }), 'Captain assigned')}>Assign</button>
      </div>}
      <div className="row wrap">
        {ops && <button className="btn" disabled={busy} onClick={() => run(() => call('adminRedispatch', { bookingId: b.id }), 'Sent to nearby captains again')}>Re-send to captains</button>}
        {canCancel && <button className="btn danger" disabled={busy} onClick={async () => { const r = await ask(`Cancel ${b.id}?`, 'Reason (the rider sees this)', 'Cancel ride', true); if (r) run(() => call('adminCancelBooking', { bookingId: b.id, reason: r }), 'Booking cancelled'); }}>Cancel booking</button>}
      </div>
    </div>}
    {money_ && b.payment?.status === 'paid' && <RefundBox b={b} />}
  </Drawer>;
}

function RefundBox({ b }: { b: Row }) {
  const { busy, run } = useAction();
  const paid = b.final?.fare ?? b.agreedFare ?? b.quote?.total;
  const [amt, setAmt] = useState(String(Math.min(paid, 100)));
  const [toWallet, setToWallet] = useState(b.payment?.method !== 'online');
  return <div className="card pad col">
    <div className="section-title">Refund</div>
    <div className="row wrap">
      <input className="input" type="number" min={1} max={paid} value={amt} onChange={(e) => setAmt(e.target.value)} style={{ width: 120 }} />
      <label className="check"><input type="checkbox" checked={toWallet} onChange={(e) => setToWallet(e.target.checked)} /> To BroDrive wallet (instant)</label>
      {b.payment?.method === 'online' && !toWallet && <span className="small muted">Goes back to the original card/UPI via Razorpay (5–7 days)</span>}
    </div>
    <div><button className="btn" disabled={busy || !(+amt > 0 && +amt <= paid)} onClick={async () => { const r = await ask(`Refund ${money(+amt)}?`); if (r) run(() => call('adminRefund', { bookingId: b.id, amount: +amt, toWallet, reason: r }), 'Refund issued'); }}>Issue refund</button></div>
  </div>;
}
