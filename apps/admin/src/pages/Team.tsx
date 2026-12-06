import { useState } from 'react';
import { useCollection, useDoc, write } from '../data';
import type { Row } from '../data';
import { auth, NOTIFY_URL } from '../firebase';
import { Chip, Empty, Loading, PageHead, dt, useAction } from '../ui';

const ROLES = { owner: 'Everything, incl. team and fares', ops: 'Bookings, captains, fares, safety, coupons', support: 'Bookings, riders, safety, tickets (read captains)', finance: 'Payments, refunds, payouts' } as const;

type Role = 'ops' | 'support' | 'finance';
const PICK: Role[] = ['ops', 'support', 'finance'];

export function Team() {
  const staff = useCollection('staff');
  const reqs = useCollection('accessRequests', { orderBy: ['at', 'desc'], limit: 50 });
  const log = useCollection('auditLog', { orderBy: ['at', 'desc'], limit: 100 });
  const [pick, setPick] = useState<Record<string, Role>>({});
  const { busy, run } = useAction();
  const ctl = useDoc('config/control');
  const teamLogin = ctl?.teamLogin === true;
  const me = auth?.currentUser?.uid ?? '';
  const pending = (reqs ?? []).filter((r) => r.status === 'pending');
  const decided = (reqs ?? []).filter((r) => r.status !== 'pending');

  const approve = (r: Row) => run(async () => {
    const role = pick[r.id] ?? 'support';
    await write('staff/' + r.id, { role, name: r.name ?? '', email: r.email ?? '', phone: r.phone ?? '', approvedAt: Date.now(), approvedBy: me });
    await write('accessRequests/' + r.id, { status: 'approved', decidedAt: Date.now() });
  }, `${r.name || r.email} can now open Control as ${pick[r.id] ?? 'support'}`);
  const reject = (r: Row) => run(() => write('accessRequests/' + r.id, { status: 'rejected', decidedAt: Date.now() }), 'Request rejected');

  return <>
    <PageHead title="Team & audit log" sub="Nobody opens Control without your approval. Every change is recorded." />
    <div className="grid g2">
      <div className="card">
        <div className="toolbar"><h2 className="grow">Team</h2></div>
        <div className="row wrap" style={{ padding: 12, borderBottom: '1px solid var(--line)', alignItems: 'center' }}>
          <div className="grow"><b>Team sign-in {teamLogin ? 'unlocked' : 'locked'}</b>
            <div className="small muted">{teamLogin
              ? 'Team members can sign in with Google. New people wait here until you approve them.'
              : 'Only your number can open Control. Unlock to let team members ask for access.'}</div></div>
          <button className={`btn ${teamLogin ? '' : 'primary'}`} disabled={busy || ctl === undefined}
            onClick={() => run(() => write('config/control', { teamLogin: !teamLogin, updatedAt: Date.now(), updatedBy: me }), teamLogin ? 'Team sign-in locked' : 'Team sign-in unlocked')}>
            {teamLogin ? 'Lock' : 'Unlock team sign-in'}</button>
        </div>

        <div className="toolbar"><h2 className="grow">Waiting for approval</h2>{pending.length > 0 && <Chip t="bloom">{pending.length}</Chip>}</div>
        {!reqs ? <Loading /> : pending.length === 0 ? <Empty>No one is waiting. When someone asks, you get an alert here{NOTIFY_URL ? ' and an email' : ''}.</Empty>
          : <table className="t"><tbody>{pending.map((r) => <tr key={r.id}>
            <td><b>{r.name || 'No name'}</b><div className="small muted">{r.email || r.phone}</div><div className="small muted">Asked {dt(r.at)}</div></td>
            <td><select className="input" value={pick[r.id] ?? 'support'} onChange={(e) => setPick({ ...pick, [r.id]: e.target.value as Role })} title={ROLES[pick[r.id] ?? 'support']}>
              {PICK.map((k) => <option key={k} value={k}>{k}</option>)}</select></td>
            <td className="row" style={{ gap: 6 }}>
              <button className="btn sm primary" disabled={busy} onClick={() => approve(r)}>Approve</button>
              <button className="btn sm danger" disabled={busy} onClick={() => reject(r)}>Reject</button></td>
          </tr>)}</tbody></table>}

        <div className="toolbar"><h2 className="grow">Who has access</h2></div>
        <table className="t"><tbody>
          <tr><td><b>You (owner)</b><div className="small muted">+91 62021 23608 · OTP sign-in</div></td><td><Chip t="ink">owner</Chip></td><td /></tr>
          {(staff ?? []).filter((s) => s.role !== 'owner').map((s) => <tr key={s.id}>
            <td><b>{s.name || s.email || s.phone}</b><div className="small muted">{s.email || s.phone} · {ROLES[s.role as keyof typeof ROLES] ?? s.role}</div></td>
            <td><Chip t="teal">{s.role}</Chip></td>
            <td><button className="btn sm danger" disabled={busy || s.id === me} onClick={() => {
              if (confirm(`Remove ${s.name || s.email || s.phone}? They lose access straight away.`))
                run(async () => { await write('staff/' + s.id, null); await write('accessRequests/' + s.id, null).catch(() => {}); }, 'Access removed');
            }}>Remove</button></td>
          </tr>)}
        </tbody></table>

        {decided.length > 0 && <>
          <div className="toolbar"><h2 className="grow">Earlier requests</h2></div>
          <table className="t"><tbody>{decided.slice(0, 10).map((r) => <tr key={r.id}>
            <td><b>{r.name || r.email}</b><div className="small muted">{r.email} · {dt(r.decidedAt || r.at)}</div></td>
            <td><Chip t={r.status === 'approved' ? 'teal' : 'bloom'}>{r.status}</Chip></td>
            <td>{r.status === 'rejected' && <button className="btn sm" disabled={busy} title="Lets them ask again" onClick={() => run(() => write('accessRequests/' + r.id, null), 'Cleared. They can ask again.')}>Clear</button>}</td>
          </tr>)}</tbody></table></>}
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
