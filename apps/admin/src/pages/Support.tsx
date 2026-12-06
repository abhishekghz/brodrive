import { useState } from 'react';
import { auth, isDemo } from '../firebase';
import { useCollection, useDoc, write } from '../data';
import { Chip, Drawer, Empty, Loading, PageHead, Status, ago, dt, useAction } from '../ui';

export function Support() {
  const [status, setStatus] = useState<'open' | 'resolved'>('open');
  const rows = useCollection('tickets', { where: [['status', '==', status]], orderBy: ['createdAt', 'desc'], limit: 200 });
  const [open, setOpen] = useState<string | null>(null);
  return <>
    <PageHead title="Support tickets" sub="Complaints and questions from riders and captains, sent from the apps.">
      <div className="tabs">{(['open', 'resolved'] as const).map((s) => <button key={s} className={status === s ? 'on' : ''} onClick={() => setStatus(s)}>{s === 'open' ? 'Open' : 'Resolved'}</button>)}</div>
    </PageHead>
    <div className="card">
      {!rows ? <Loading /> : rows.length === 0 ? <Empty>No {status} tickets.</Empty> :
        <table className="t"><thead><tr><th>Subject</th><th>From</th><th>Booking</th><th>Opened</th><th>Status</th></tr></thead><tbody>
          {rows.map((t) => <tr key={t.id} className="click" onClick={() => setOpen(t.id)}>
            <td><b>{t.subject}</b><div className="small muted" style={{ maxWidth: 420, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.lastMessage ?? t.message}</div></td>
            <td><Chip t={t.role === 'captain' ? 'ink' : 'teal'}>{t.role}</Chip></td><td className="mono small">{t.bookingId ?? '—'}</td><td className="small">{ago(t.createdAt)}</td><td><Status s={t.status} /></td>
          </tr>)}</tbody></table>}
    </div>
    {open && <Ticket id={open} onClose={() => setOpen(null)} />}
  </>;
}

function Ticket({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useDoc(`tickets/${id}`);
  const msgs = useCollection(`tickets/${id}/messages`, { orderBy: ['at', 'asc'] });
  const [text, setText] = useState('');
  const { busy, run } = useAction();
  if (!t) return <Drawer title="Loading…" onClose={onClose}><Loading /></Drawer>;
  const me = isDemo ? 'demo-staff' : auth!.currentUser!.uid;
  const reply = async () => {
    await write(`tickets/${id}/messages/${Date.now()}`, { by: me, staff: true, text: text.trim(), at: Date.now() });
    await write(`tickets/${id}`, { lastMessage: text.trim(), updatedAt: Date.now(), answeredAt: Date.now() });
    setText('');
  };
  return <Drawer title={t.subject} onClose={onClose} actions={<Status s={t.status} />}>
    <dl className="kv"><dt>From</dt><dd>{t.role} · <a href={t.role === 'captain' ? `#/captains/${t.uid}` : '#/riders'} className="mono small">{t.uid}</a></dd>
      <dt>Booking</dt><dd>{t.bookingId ? <a href={`#/bookings/${t.bookingId}`} className="mono">{t.bookingId}</a> : '—'}</dd><dt>Opened</dt><dd>{dt(t.createdAt)}</dd></dl>
    <div className="timeline">
      <div className="small"><b>{t.role}</b> <span className="muted">{dt(t.createdAt)}</span><div>{t.message ?? t.lastMessage}</div></div>
      {(msgs ?? []).map((m) => <div key={m.id} className="small"><b>{m.staff ? 'BroDrive team' : t.role}</b> <span className="muted">{dt(m.at)}</span><div>{m.text}</div></div>)}
    </div>
    <label className="f">Reply (the user sees this in the app)<textarea className="input" rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} /></label>
    <div className="row"><button className="btn primary" disabled={busy || text.trim().length < 2} onClick={() => run(reply, 'Reply sent')}>Send reply</button><span className="grow" />
      {t.status === 'open' ? <button className="btn" disabled={busy} onClick={() => run(() => write(`tickets/${id}`, { status: 'resolved', resolvedAt: Date.now() }), 'Marked resolved')}>Mark resolved</button>
        : <button className="btn" disabled={busy} onClick={() => run(() => write(`tickets/${id}`, { status: 'open' }), 'Reopened')}>Reopen</button>}</div>
  </Drawer>;
}
