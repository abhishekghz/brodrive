import { useState } from 'react';
import { call, useCollection, useDoc, write } from '../data';
import { auth } from '../firebase';
import { Chip, Empty, Loading, PageHead, dt, useAction } from '../ui';

const ROLES = { owner: 'Everything, incl. team and fares', ops: 'Bookings, captains, fares, safety, coupons', support: 'Bookings, riders, safety, tickets (read captains)', finance: 'Payments, refunds, payouts' } as const;

export function Team() {
  const staff = useCollection('staff');
  const log = useCollection('auditLog', { orderBy: ['at', 'desc'], limit: 100 });
  const [phone, setPhone] = useState(''); const [role, setRole] = useState<keyof typeof ROLES>('ops');
  const { busy, run } = useAction();
  const ctl = useDoc('config/control');
  const teamLogin = ctl?.teamLogin === true;
  return <>
    <PageHead title="Team & audit log" sub="Who can open this panel, and every change they made." />
    <div className="grid g2">
      <div className="card">
        <div className="toolbar"><h2 className="grow">Team</h2></div>
        <div className="row wrap" style={{ padding: 12, borderBottom: '1px solid var(--line)', alignItems: 'center' }}>
          <div className="grow"><b>Team sign-in {teamLogin ? 'unlocked' : 'locked'}</b>
            <div className="small muted">{teamLogin ? 'People below can sign in with an OTP on their own number.' : 'Only your number can open Control. Unlock to let the team below sign in.'}</div></div>
          <button className={`btn ${teamLogin ? '' : 'primary'}`} disabled={busy || ctl === undefined}
            onClick={() => run(() => write('config/control', { teamLogin: !teamLogin, updatedAt: Date.now(), updatedBy: auth?.currentUser?.uid ?? '' }), teamLogin ? 'Team sign-in locked' : 'Team sign-in unlocked')}>
            {teamLogin ? 'Lock' : 'Unlock team sign-in'}</button>
        </div>
        <div className="row wrap" style={{ padding: 12, borderBottom: '1px solid var(--line)' }}>
          <input className="input grow" inputMode="numeric" maxLength={10} placeholder="10-digit mobile (they sign in with an OTP on it)" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} />
          <select className="input" value={role} onChange={(e) => setRole(e.target.value as keyof typeof ROLES)}>{Object.keys(ROLES).map((r) => <option key={r}>{r}</option>)}</select>
          <button className="btn primary" disabled={busy || phone.length !== 10} onClick={() => run(() => call('adminSetStaff', { phone: '+91' + phone, role }).then(() => setPhone('')), 'Access updated. They need to sign out and in again.')}>Give access</button>
        </div>
        <div className="small muted" style={{ padding: '8px 12px' }}>The person must have signed in to the panel once before you can add them.</div>
        {!staff ? <Loading /> : <table className="t"><tbody>{staff.map((s) => <tr key={s.id}>
          <td><b>{s.phone || s.email}</b><div className="small muted">{ROLES[s.role as keyof typeof ROLES]}</div></td><td><Chip t={s.role === 'owner' ? 'ink' : 'teal'}>{s.role}</Chip></td>
          <td>{s.role !== 'owner' && <button className="btn sm danger" disabled={busy} onClick={() => { if (confirm(`Remove ${s.phone || s.email}?`)) run(() => call('adminSetStaff', { phone: s.phone, email: s.email, role: 'none' }), 'Access removed'); }}>Remove</button>}</td>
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
