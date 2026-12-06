import { useState } from 'react';
import { call, useCollection } from '../data';
import { Chip, Empty, Loading, PageHead, dt, useAction } from '../ui';

const ROLES = { owner: 'Everything, incl. team and fares', ops: 'Bookings, captains, fares, safety, coupons', support: 'Bookings, riders, safety, tickets (read captains)', finance: 'Payments, refunds, payouts' } as const;

export function Team() {
  const staff = useCollection('staff');
  const log = useCollection('auditLog', { orderBy: ['at', 'desc'], limit: 100 });
  const [email, setEmail] = useState(''); const [role, setRole] = useState<keyof typeof ROLES>('ops');
  const { busy, run } = useAction();
  return <>
    <PageHead title="Team & audit log" sub="Who can open this panel, and every change they made." />
    <div className="grid g2">
      <div className="card">
        <div className="toolbar"><h2 className="grow">Team</h2></div>
        <div className="row wrap" style={{ padding: 12, borderBottom: '1px solid var(--line)' }}>
          <input className="input grow" type="email" placeholder="name@gmail.com (they sign in with this Google account)" value={email} onChange={(e) => setEmail(e.target.value)} />
          <select className="input" value={role} onChange={(e) => setRole(e.target.value as keyof typeof ROLES)}>{Object.keys(ROLES).map((r) => <option key={r}>{r}</option>)}</select>
          <button className="btn primary" disabled={busy || !email.includes('@')} onClick={() => run(() => call('adminSetStaff', { email, role }).then(() => setEmail('')), 'Access updated. They need to sign out and in again.')}>Give access</button>
        </div>
        <div className="small muted" style={{ padding: '8px 12px' }}>The person must have signed in to the panel once before you can add them.</div>
        {!staff ? <Loading /> : <table className="t"><tbody>{staff.map((s) => <tr key={s.id}>
          <td><b>{s.email}</b><div className="small muted">{ROLES[s.role as keyof typeof ROLES]}</div></td><td><Chip t={s.role === 'owner' ? 'ink' : 'teal'}>{s.role}</Chip></td>
          <td>{s.role !== 'owner' && <button className="btn sm danger" disabled={busy} onClick={() => { if (confirm(`Remove ${s.email}?`)) run(() => call('adminSetStaff', { email: s.email, role: 'none' }), 'Access removed'); }}>Remove</button>}</td>
        </tr>)}</tbody></table>}
      </div>
      <div className="card">
        <div className="toolbar"><h2>Audit log</h2></div>
        {!log ? <Loading /> : log.length === 0 ? <Empty>No changes recorded yet.</Empty> : <table className="t"><tbody>{log.map((a) => <tr key={a.id}>
          <td className="small">{dt(a.at)}</td><td className="small">{a.actor}</td><td><Chip>{a.action}</Chip></td><td className="mono small">{a.target}</td>
        </tr>)}</tbody></table>}
      </div>
    </div>
  </>;
}
