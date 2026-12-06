import { useMemo, useState } from 'react';
import { call, useCollection } from '../data';
import { CAT, Empty, Loading, PageHead, Status, ago, ask, dt, money, useAction } from '../ui';

export function Payments() {
  const [tab, setTab] = useState<'payments' | 'balances' | 'ledger'>('balances');
  return <>
    <PageHead title="Payments & payouts" sub="Online payments come through Razorpay. Cash and direct-UPI rides are paid to the captain, and BroDrive's commission builds up as dues.">
      <div className="tabs">{(['balances', 'payments', 'ledger'] as const).map((t) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{{ balances: 'Captain balances', payments: 'Online payments', ledger: 'Ledger' }[t]}</button>)}</div>
    </PageHead>
    {tab === 'balances' && <Balances />}{tab === 'payments' && <OnlinePayments />}{tab === 'ledger' && <Ledger />}
  </>;
}

function Balances() {
  const caps = useCollection('captains', { where: [['status', '==', 'approved']] });
  const { busy, run } = useAction();
  const list = useMemo(() => [...(caps ?? [])].sort((a, b) => (b.balance ?? 0) - (a.balance ?? 0)), [caps]);
  if (!caps) return <Loading />;
  const owed = list.filter((c) => c.balance > 0).reduce((s, c) => s + c.balance, 0);
  const dues = list.filter((c) => c.balance < 0).reduce((s, c) => s - c.balance, 0);
  return <>
    <div className="grid g3" style={{ marginBottom: 14 }}>
      <div className="card pad kpi"><div className="label">To pay captains</div><div className="val">{money(owed)}</div><div className="delta">{list.filter((c) => c.balance > 0).length} captains</div></div>
      <div className="card pad kpi"><div className="label">Commission dues to collect</div><div className="val">{money(dues)}</div><div className="delta">{list.filter((c) => c.balance < 0).length} captains · blocked from rides past the cash limit</div></div>
      <div className="card pad kpi"><div className="label">Net</div><div className="val">{money(dues - owed)}</div><div className="delta">positive = captains owe BroDrive</div></div>
    </div>
    <div className="card"><table className="t"><thead><tr><th>Captain</th><th>Vehicle</th><th>UPI / bank</th><th className="num">Balance</th><th /></tr></thead><tbody>
      {list.map((c) => <tr key={c.id}>
        <td><a href={`#/captains/${c.id}`} className="b">{c.name}</a><div className="small muted">{c.phone}</div></td><td>{CAT[c.vehicle?.categoryId]}</td>
        <td className="small">{c.bank?.upiId ?? (c.bank?.accountNumber ? `A/c ••••${String(c.bank.accountNumber).slice(-4)} · ${c.bank.ifsc}` : '—')}</td>
        <td className="num b" style={{ color: c.balance < 0 ? 'var(--sos)' : c.balance > 0 ? 'var(--ok)' : undefined }}>{money(c.balance ?? 0)}</td>
        <td>{c.balance > 0 && <button className="btn sm" disabled={busy} onClick={async () => { const ref = await ask(`Record payout of ${money(c.balance)} to ${c.name}`, 'UPI / bank transaction reference (UTR)', 'Record payout'); if (ref) run(() => call('adminRecordPayout', { captainId: c.id, amount: c.balance, reference: ref }), 'Payout recorded'); }}>Record payout</button>}</td>
      </tr>)}</tbody></table></div>
  </>;
}

function OnlinePayments() {
  const rows = useCollection('payments', { orderBy: ['createdAt', 'desc'], limit: 200 });
  if (!rows) return <Loading />;
  if (!rows.length) return <div className="card"><Empty>No online payments yet.</Empty></div>;
  return <div className="card"><table className="t"><thead><tr><th>Razorpay order</th><th>When</th><th>For</th><th>Booking</th><th>Status</th><th className="num">Amount</th></tr></thead><tbody>
    {rows.map((p) => <tr key={p.id}><td className="mono">{p.id}</td><td className="small">{dt(p.createdAt)}</td><td>{{ ride: 'Ride fare', wallet: 'Wallet top-up', dues: 'Captain dues' }[p.purpose as string] ?? p.purpose}</td>
      <td className="mono">{p.bookingId ? <a href={`#/bookings/${p.bookingId}`}>{p.bookingId}</a> : '—'}</td><td><Status s={p.status} /></td><td className="num b">{money(p.amount)}</td></tr>)}
  </tbody></table></div>;
}

function Ledger() {
  const rows = useCollection('ledger', { orderBy: ['at', 'desc'], limit: 200 });
  if (!rows) return <Loading />;
  return <div className="card"><table className="t"><thead><tr><th>When</th><th>Captain</th><th>Type</th><th>Booking / ref</th><th className="num">Amount</th></tr></thead><tbody>
    {rows.map((l) => <tr key={l.id}><td className="small">{ago(l.at)}</td><td><a href={`#/captains/${l.captainId}`} className="mono small">{l.captainId.slice(0, 10)}</a></td><td>{String(l.type).replace(/_/g, ' ')}</td>
      <td className="mono small">{l.bookingId ?? l.reference ?? l.paymentId ?? '—'}</td><td className="num b" style={{ color: l.amount < 0 ? 'var(--sos)' : 'var(--ok)' }}>{money(l.amount)}</td></tr>)}
  </tbody></table></div>;
}
