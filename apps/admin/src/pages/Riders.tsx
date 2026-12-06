import { useMemo, useState } from 'react';
import { call, useCollection, useDoc, type Row } from '../data';
import { Chip, Drawer, Empty, Loading, PageHead, Status, ask, dt, money, useAction } from '../ui';

export function Riders() {
  const rows = useCollection('riders', { orderBy: ['createdAt', 'desc'], limit: 500 });
  const [q, setQ] = useState(''); const [open, setOpen] = useState<string | null>(null);
  const list = useMemo(() => { const s = q.trim().toLowerCase(); return (rows ?? []).filter((r) => !s || [r.name, r.phone, r.email].some((x) => String(x ?? '').toLowerCase().includes(s))); }, [rows, q]);
  return <>
    <PageHead title="Riders" sub={`${rows?.length ?? '…'} customers. Search by name or phone to see their rides, wallet and safety contacts.`} />
    <div className="card">
      <div className="toolbar"><input className="input grow" placeholder="Search name, phone or email" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {!rows ? <Loading /> : list.length === 0 ? <Empty>No riders found.</Empty> :
        <table className="t"><thead><tr><th>Rider</th><th>Phone</th><th>Joined</th><th className="num">Wallet</th><th>Status</th></tr></thead>
          <tbody>{list.map((r) => <tr key={r.id} className="click" onClick={() => setOpen(r.id)}>
            <td className="b">{r.name}{r.gender === 'female' && <> <Chip t="bloom">♀</Chip></>}</td><td>{r.phone}</td><td className="small">{dt(r.createdAt)}</td><td className="num">{money(r.wallet ?? 0)}</td>
            <td>{r.blocked ? <Chip t="bad">blocked</Chip> : <Chip t="ok">active</Chip>}</td>
          </tr>)}</tbody></table>}
    </div>
    {open && <RiderDrawer id={open} onClose={() => setOpen(null)} />}
  </>;
}

function RiderDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const r = useDoc(`riders/${id}`);
  const rides = useCollection('bookings', { where: [['riderId', '==', id]], orderBy: ['createdAt', 'desc'], limit: 20 });
  const { busy, run } = useAction();
  if (!r) return <Drawer title="Loading…" onClose={onClose}><Loading /></Drawer>;
  const done = (rides ?? []).filter((b) => b.status === 'completed');
  return <Drawer title={r.name} onClose={onClose} actions={r.blocked ? <Chip t="bad">blocked</Chip> : null}>
    <dl className="kv">
      <dt>Phone</dt><dd>{r.phone}</dd><dt>Email</dt><dd>{r.email || '—'}</dd><dt>Gender</dt><dd>{r.gender ?? '—'}{r.safeHerDefault ? ' · SafeHer on' : ''}</dd>
      <dt>Wallet</dt><dd>{money(r.wallet ?? 0)}</dd><dt>Joined</dt><dd>{dt(r.createdAt)}</dd>
      <dt>Rides</dt><dd>{done.length} completed · {money(done.reduce((s, b) => s + (b.final?.fare ?? 0), 0))} spent (last 20)</dd>
      <dt>Emergency contacts</dt><dd>{(r.emergencyContacts ?? []).map((c: Row) => `${c.name} ${c.phone}`).join(', ') || '—'}</dd>
      <dt>Auto-share rides</dt><dd>{r.autoShareNight ? 'Yes' : 'No'}</dd>
    </dl>
    <div><div className="section-title">Recent rides</div>
      {(rides ?? []).map((b) => <a key={b.id} href={`#/bookings/${b.id}`} className="row small" style={{ padding: '5px 0', color: 'inherit' }}><span className="mono">{b.id}</span><span className="grow muted">{b.pickup?.name} → {b.drop?.name ?? 'Rental'}</span><Status s={b.status} /><b>{money(b.final?.fare ?? b.quote?.total)}</b></a>)}
      {rides?.length === 0 && <div className="muted small">No rides yet.</div>}
    </div>
    <div className="row">
      <button className={`btn ${r.blocked ? '' : 'danger'}`} disabled={busy} onClick={async () => { const why = await ask(r.blocked ? 'Unblock rider' : 'Block rider', 'Reason (saved in the audit log)', r.blocked ? 'Unblock' : 'Block', !r.blocked); if (why) run(() => call('adminBlockUser', { uid: id, kind: 'rider', blocked: !r.blocked, reason: why }), r.blocked ? 'Rider unblocked' : 'Rider blocked'); }}>{r.blocked ? 'Unblock rider' : 'Block rider'}</button>
    </div>
  </Drawer>;
}
