import { useState } from 'react';
import { call, useCollection, useDoc, type Row } from '../data';
import { MapView, type Pt } from '../map';
import { Chip, Drawer, Empty, Loading, PageHead, Status, ago, ask, dt, useAction } from '../ui';

const KIND: Record<string, string> = { sos: 'SOS button', unsafe: 'Feels unsafe', accident: 'Accident', medical: 'Medical' };

export function Safety({ openId }: { openId?: string }) {
  const [all, setAll] = useState(false);
  const rows = useCollection('sosIncidents', all ? { orderBy: ['createdAt', 'desc'], limit: 100 } : { where: [['status', 'in', ['open', 'acknowledged', 'escalated']]], orderBy: ['createdAt', 'desc'] });
  const checks = (useCollection('safetyChecks', { orderBy: ['askedAt', 'desc'], limit: 30 }) ?? []).filter((c) => (!c.answered && Date.now() - c.askedAt < 30 * 60e3) || c.ok === false);
  return <>
    <PageHead title="Safety desk" sub="SOS alerts from riders and captains, live. Call the person within 60 seconds, then the police (112) if needed.">
      <div className="tabs"><button className={!all ? 'on' : ''} onClick={() => setAll(false)}>Active</button><button className={all ? 'on' : ''} onClick={() => setAll(true)}>History</button></div>
    </PageHead>
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 1fr)' }}>
      <div className="card">
        {!rows ? <Loading /> : rows.length === 0 ? <Empty>No active alerts. Stay alert — new SOS alerts appear here instantly and on the ops phone.</Empty> :
          <table className="t"><thead><tr><th>When</th><th>Type</th><th>Raised by</th><th>Booking</th><th>Status</th></tr></thead><tbody>
            {rows.map((s) => <tr key={s.id} className="click" onClick={() => (location.hash = `#/safety/${s.id}`)} style={s.status === 'open' ? { background: 'var(--sos-soft)' } : undefined}>
              <td><b>{ago(s.createdAt)}</b><div className="small muted">{dt(s.createdAt)}</div></td><td>{KIND[s.kind] ?? s.kind}</td>
              <td>{s.role}<div className="small muted">{s.role === 'rider' ? s.rider?.name : s.captain?.name}</div></td><td className="mono">{s.bookingId ?? '—'}</td><td><Status s={s.status} /></td>
            </tr>)}</tbody></table>}
      </div>
      <div className="card pad col">
        <h2>Automatic ride checks</h2>
        <div className="small muted">Raised when a trip leaves the route, stops too long or loses signal, and the rider doesn't answer "Are you okay?".</div>
        {checks.length === 0 ? <div className="muted small">No unanswered checks.</div> : checks.map((c) => <a key={c.id} href={`#/bookings/${c.id}`} className="col" style={{ gap: 2, color: 'inherit', borderBottom: '1px solid var(--line)', paddingBottom: 8 }}>
          <div className="row small"><span className="mono b">{c.id}</span><span className="grow" />{c.ok === false ? <Chip t="bad">rider needs help</Chip> : c.escalated ? <Chip t="bad">no answer</Chip> : <Chip t="warn">waiting</Chip>}</div>
          <div className="small muted">{(c.issues ?? []).join(', ')} · {ago(c.askedAt)}</div></a>)}
        <div className="small" style={{ marginTop: 'auto' }}><b>Playbook:</b> 1. Acknowledge. 2. Call the person who pressed SOS. 3. Call the other party. 4. If no answer or danger — call 112 / Chandigarh Police control room and share the live link. 5. Close with notes.</div>
      </div>
    </div>
    {openId && <Incident id={openId} onClose={() => (location.hash = '#/safety')} />}
  </>;
}

function Incident({ id, onClose }: { id: string; onClose: () => void }) {
  const s = useDoc(`sosIncidents/${id}`);
  const live = useDoc(s?.bookingId ? `liveTrips/${s.bookingId}` : null);
  const { busy, run } = useAction();
  if (!s) return <Drawer title="Loading…" onClose={onClose}><Loading /></Drawer>;
  const act = async (action: 'acknowledge' | 'note' | 'escalate' | 'close') => {
    const note = action === 'acknowledge' ? '' : await ask({ note: 'Add a note', escalate: 'Escalate to police / senior', close: 'Close incident' }[action], 'Notes (what happened, who you called)', { note: 'Add note', escalate: 'Escalate', close: 'Close incident' }[action], action === 'escalate');
    if (note === null) return;
    run(() => call('adminSOSAction', { incidentId: id, action, note }), 'Saved');
  };
  const pts: Pt[] = [{ id: 'sos', lat: s.location.lat, lng: s.location.lng, kind: 'sos', label: `SOS ${ago(s.createdAt)}` }];
  if (live?.lat) pts.push({ id: 'v', lat: live.lat, lng: live.lng, kind: 'vehicle', label: `Vehicle now · ${ago(live.updatedAt)}` });
  const trail = (s.trail ?? []).map((t: Row) => [t.lng, t.lat] as [number, number]);
  const Person = ({ title, p }: { title: string; p?: Row | null }) => p ? <div><div className="section-title">{title}</div><div className="b">{p.name}</div><a href={`tel:${p.phone}`} className="btn sm primary" style={{ marginTop: 6 }}>📞 {p.phone}</a>{p.regNo && <div className="small mono" style={{ marginTop: 4 }}>{p.regNo}</div>}</div> : null;
  return <Drawer title={<>{KIND[s.kind] ?? 'SOS'} · {s.role}</>} onClose={onClose} actions={<Status s={s.status} />}>
    <div style={{ height: 280 }}><MapView points={pts} line={trail} /></div>
    <div className="grid g2"><Person title="Rider" p={s.rider} /><Person title="Captain" p={s.captain} /></div>
    <dl className="kv"><dt>Raised</dt><dd>{dt(s.createdAt)} ({ago(s.createdAt)})</dd><dt>Booking</dt><dd>{s.bookingId ? <a href={`#/bookings/${s.bookingId}`} className="mono">{s.bookingId}</a> : '—'}</dd>
      <dt>Location</dt><dd className="mono small">{s.location.lat.toFixed(5)}, {s.location.lng.toFixed(5)} <a href={`https://www.google.com/maps?q=${s.location.lat},${s.location.lng}`} target="_blank" rel="noreferrer">open map</a></dd>
      <dt>Live link</dt><dd className="small">{s.shareToken ? <a href={`https://brodrive.in/ride/?s=${s.shareToken}`} target="_blank" rel="noreferrer">brodrive.in/ride/?s=…</a> : '—'}</dd>
      <dt>Acknowledged</dt><dd>{s.acknowledgedBy ? `${s.acknowledgedBy} · ${dt(s.acknowledgedAt)}` : <Chip t="bad">not yet</Chip>}</dd></dl>
    <div><div className="section-title">Notes</div>{(s.notes ?? []).length === 0 ? <div className="muted small">No notes.</div> : <div className="timeline">{s.notes.map((n: Row, i: number) => <div key={i} className="small"><b>{n.by}</b> <span className="muted">{dt(n.at)}</span><div>{n.text}</div></div>)}</div>}</div>
    <div className="row wrap">
      {s.status === 'open' && <button className="btn danger solid" disabled={busy} onClick={() => act('acknowledge')}>Acknowledge — I'm on it</button>}
      <a className="btn" href="tel:112">Call 112</a>
      <button className="btn" disabled={busy} onClick={() => act('note')}>Add note</button>
      {s.status !== 'escalated' && s.status !== 'closed' && <button className="btn danger" disabled={busy} onClick={() => act('escalate')}>Escalate</button>}
      {s.status !== 'closed' && <button className="btn primary" disabled={busy} onClick={() => act('close')}>Close incident</button>}
    </div>
  </Drawer>;
}
