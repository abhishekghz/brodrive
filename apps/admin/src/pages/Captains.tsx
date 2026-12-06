import { useMemo, useState } from 'react';
import type { Me } from '../App';
import { call, useCollection, useDoc, type Row } from '../data';
import { CAT, Chip, DOCS, Drawer, Empty, Loading, PageHead, Status, ago, ask, dt, money, toast, useAction } from '../ui';

const REQUIRED: Record<string, string[]> = {
  bike: ['photo', 'aadhaarFront', 'aadhaarBack', 'licenceFront', 'licenceBack', 'rc', 'insurance', 'puc', 'vehiclePhotoFront'],
  auto: ['photo', 'aadhaarFront', 'aadhaarBack', 'licenceFront', 'licenceBack', 'rc', 'insurance', 'permit', 'puc', 'fitness', 'vehiclePhotoFront'],
  erick: ['photo', 'aadhaarFront', 'aadhaarBack', 'licenceFront', 'licenceBack', 'rc', 'insurance', 'vehiclePhotoFront'],
  mini: ['photo', 'aadhaarFront', 'aadhaarBack', 'pan', 'licenceFront', 'licenceBack', 'rc', 'insurance', 'permit', 'puc', 'fitness', 'policeVerification', 'vehiclePhotoFront', 'vehiclePhotoBack'],
};
REQUIRED.sedan = REQUIRED.xl = REQUIRED.mini;
const PERMIT: Record<string, string> = { contract_carriage: 'Contract carriage (taxi)', all_india_tourist: 'All-India tourist', auto_permit: 'Auto-rickshaw permit', erickshaw_reg: 'E-rickshaw registration', bike_taxi: 'Bike taxi (yellow plate)', private_not_permitted: 'Private / white plate — not allowed' };
const TABS = { verify: ['submitted', 'under_review'], active: ['approved'], rejected: ['rejected'], suspended: ['suspended'], drafts: ['draft'] } as const;

export function Captains({ me, openId }: { me: Me; openId?: string }) {
  const [tab, setTab] = useState<keyof typeof TABS>('verify');
  const [q, setQ] = useState('');
  const rows = useCollection('captains', { where: [['status', 'in', [...TABS[tab]]]] });
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (rows ?? []).filter((c) => !s || [c.name, c.phone, c.vehicle?.regNo, c.licence?.number].some((x) => String(x ?? '').toLowerCase().includes(s)))
      .sort((a, b) => tab === 'verify' ? (a.submittedAt ?? 0) - (b.submittedAt ?? 0) : (b.trips ?? 0) - (a.trips ?? 0));
  }, [rows, q, tab]);
  return <>
    <PageHead title="Captains" sub="Verify papers, approve or suspend, and see balances. Captains can take rides only after approval." />
    <div className="card">
      <div className="toolbar">
        <div className="tabs">{(Object.keys(TABS) as (keyof typeof TABS)[]).map((t) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{{ verify: 'To verify', active: 'Active', rejected: 'Needs changes', suspended: 'Suspended', drafts: 'Incomplete' }[t]}</button>)}</div>
        <input className="input grow" placeholder="Search name, phone, vehicle or licence number" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {!rows ? <Loading /> : list.length === 0 ? <Empty>{tab === 'verify' ? 'Nobody waiting for verification. 🎉' : 'No captains here.'}</Empty> :
        <div style={{ overflowX: 'auto' }}><table className="t">
          <thead><tr><th>Captain</th><th>Vehicle</th><th>Number</th><th>City</th>{tab === 'verify' ? <th>Waiting</th> : <><th className="num">Rating</th><th className="num">Trips</th><th className="num">Balance</th></>}<th>Status</th></tr></thead>
          <tbody>{list.map((c) => <tr key={c.id} className="click" onClick={() => (location.hash = `#/captains/${c.id}`)}>
            <td><b>{c.name ?? '—'}</b>{c.gender === 'female' && <> <Chip t="bloom">♀</Chip></>}{c.blocked && <> <Chip t="bad">blocked</Chip></>}<div className="small muted">{c.phone}</div></td>
            <td>{CAT[c.vehicle?.categoryId] ?? '—'}<div className="small muted">{c.vehicle?.make} {c.vehicle?.model}</div></td>
            <td className="mono">{c.vehicle?.regNo ?? '—'}</td><td>{c.city}</td>
            {tab === 'verify' ? <td>{ago(c.submittedAt)}</td> : <><td className="num">★ {c.rating?.toFixed?.(2) ?? '—'}</td><td className="num">{c.trips ?? 0}</td><td className="num" style={{ color: c.balance < 0 ? 'var(--sos)' : undefined }}>{money(c.balance)}</td></>}
            <td><Status s={c.status} /></td>
          </tr>)}</tbody>
        </table></div>}
    </div>
    {openId && <CaptainDrawer id={openId} me={me} onClose={() => (location.hash = '#/captains')} />}
  </>;
}

function expiry(d?: string) {
  if (!d) return <span className="faint">—</span>;
  const days = Math.round((Date.parse(d) - Date.now()) / 864e5);
  return <>{d} {days < 0 ? <Chip t="bad">expired</Chip> : days < 30 ? <Chip t="warn">{days} days left</Chip> : null}</>;
}

function CaptainDrawer({ id, me, onClose }: { id: string; me: Me; onClose: () => void }) {
  const c = useDoc(`captains/${id}`);
  const docs = useCollection(`captains/${id}/docs`);
  const trips = useCollection('bookings', { where: [['captainId', '==', id]], orderBy: ['createdAt', 'desc'], limit: 10 });
  const [decisions, setDecisions] = useState<Record<string, { status: 'approved' | 'rejected' | 'pending'; reason?: string }>>({});
  const [preview, setPreview] = useState<Record<string, string>>({});
  const [big, setBig] = useState<string | null>(null);
  const [safeHer, setSafeHer] = useState<boolean | null>(null);
  const { busy, run } = useAction();
  if (c === undefined || !docs) return <Drawer title="Loading…" onClose={onClose}><Loading /></Drawer>;
  if (c === null) return <Drawer title="Not found" onClose={onClose}><Empty>Captain not found.</Empty></Drawer>;
  const canReview = me.role === 'owner' || me.role === 'ops';
  const required = REQUIRED[c.vehicle?.categoryId ?? 'auto'] ?? [];
  const byKey = Object.fromEntries(docs.map((d) => [d.id, d]));
  const state = (k: string): string => decisions[k]?.status ?? byKey[k]?.status ?? 'missing';
  const allOk = required.every((k) => state(k) === 'approved');
  const missing = required.filter((k) => !byKey[k]);
  const age = c.dob ? Math.floor((Date.now() - Date.parse(c.dob)) / (365.25 * 864e5)) : null;
  const permitBad = c.vehicle?.permitType === 'private_not_permitted';
  const expired = [c.licence?.expiry, c.vehicle?.insuranceExpiry].some((d) => d && Date.parse(d) < Date.now());

  const view = async (k: string) => {
    const d = byKey[k]; if (!d?.path) return;
    if (preview[k]) { setBig(preview[k]); return; }
    try { const { url } = await call<{ url: string }>('adminDocUrl', { path: d.path }); setPreview((p) => ({ ...p, [k]: url })); setBig(url); } catch (e: any) { toast(e.message); }
  };
  const mark = async (k: string, status: 'approved' | 'rejected') => {
    if (status === 'rejected') { const r = await ask(`Reject ${DOCS[k] ?? k}`, 'What should the captain fix? (shown in their app)', 'Mark rejected', true); if (!r) return; setDecisions((d) => ({ ...d, [k]: { status, reason: r } })); }
    else setDecisions((d) => ({ ...d, [k]: { status } }));
  };
  const decide = async (decision: 'under_review' | 'approved' | 'rejected' | 'suspended') => {
    let notes: string | null | undefined;
    if (decision === 'rejected' || decision === 'suspended') { notes = await ask(decision === 'rejected' ? 'Send back for changes' : 'Suspend captain', 'Message to the captain', decision === 'rejected' ? 'Send back' : 'Suspend', true); if (!notes) return; }
    if (decision === 'approved') { notes = await ask('Approve captain', 'Note (optional)', 'Approve and notify', false, true); if (notes === null) return; }
    run(async () => { await call('adminReviewCaptain', { captainId: id, decision, notes: notes || undefined, docs: decisions, ...(safeHer != null ? { safeHerVerified: safeHer } : {}) }); setDecisions({}); },
      { under_review: 'Review started — captain notified', approved: 'Approved — captain can go online now', rejected: 'Sent back to captain', suspended: 'Captain suspended' }[decision]);
  };

  return <Drawer title={c.name ?? 'Captain'} onClose={onClose} actions={<Status s={c.status} />}>
    {big && <><div className="modal-bg" onClick={() => setBig(null)} /><img src={big} alt="Document" className="modal" style={{ width: 'min(900px, 94vw)', padding: 0 }} onClick={() => setBig(null)} /></>}
    <div className="row wrap">
      <Chip t="teal">{CAT[c.vehicle?.categoryId]}</Chip><span className="mono b">{c.vehicle?.regNo}</span><span className="muted">{c.phone}</span>
      {c.status === 'approved' && <><Chip>★ {c.rating?.toFixed?.(2)}</Chip><Chip>{c.trips} trips</Chip><Chip t={c.balance < 0 ? 'bad' : 'ok'}>Balance {money(c.balance)}</Chip></>}
    </div>
    {c.reviewNotes && <div className="chip warn" style={{ whiteSpace: 'normal' }}>Last note: {c.reviewNotes}</div>}
    <div className="grid g2">
      <div><div className="section-title">Person</div><dl className="kv">
        <dt>Name</dt><dd>{c.name}</dd><dt>Gender / age</dt><dd>{c.gender} · {age ?? '—'} yrs {age != null && age < 18 && <Chip t="bad">under 18</Chip>}</dd>
        <dt>City</dt><dd>{c.city}</dd><dt>Address</dt><dd className="small">{c.address}</dd><dt>Languages</dt><dd>{c.languages?.join(', ') || '—'}</dd>
        <dt>Aadhaar</dt><dd>•••• {c.kyc?.aadhaarLast4}</dd><dt>PAN</dt><dd>{c.kyc?.pan || '—'}</dd>
        <dt>Emergency</dt><dd className="small">{c.emergencyContact?.name} ({c.emergencyContact?.relation}) {c.emergencyContact?.phone}</dd>
      </dl></div>
      <div><div className="section-title">Licence & vehicle</div><dl className="kv">
        <dt>Licence no.</dt><dd className="mono">{c.licence?.number}</dd><dt>Licence valid till</dt><dd>{expiry(c.licence?.expiry)}</dd><dt>Classes</dt><dd>{c.licence?.vehicleClasses?.join(', ')}</dd>
        <dt>Vehicle</dt><dd>{c.vehicle?.make} {c.vehicle?.model} {c.vehicle?.year} · {c.vehicle?.color} · {c.vehicle?.fuel}</dd>
        <dt>Ownership</dt><dd>{c.vehicle?.ownership}{c.vehicle?.ownerName ? ` (${c.vehicle.ownerName})` : ''}</dd>
        <dt>Permit</dt><dd>{PERMIT[c.vehicle?.permitType] ?? '—'} {permitBad && <Chip t="bad">cannot approve</Chip>}<div className="small mono">{c.vehicle?.permitNumber}</div></dd>
        <dt>Permit till</dt><dd>{expiry(c.vehicle?.permitExpiry)}</dd><dt>Insurance till</dt><dd>{expiry(c.vehicle?.insuranceExpiry)}</dd><dt>PUC till</dt><dd>{expiry(c.vehicle?.pucExpiry)}</dd><dt>Fitness till</dt><dd>{expiry(c.vehicle?.fitnessExpiry)}</dd>
      </dl></div>
    </div>
    <div><div className="section-title">Payout</div><div className="small">{c.bank?.upiId ? <>UPI <b>{c.bank.upiId}</b></> : null} {c.bank?.accountNumber ? <> · A/c ••••{String(c.bank.accountNumber).slice(-4)} {c.bank.ifsc}</> : null} {!c.bank?.upiId && !c.bank?.accountNumber && 'Not added'}</div></div>

    <div>
      <div className="row"><div className="section-title grow">Documents ({required.filter((k) => state(k) === 'approved').length}/{required.length} approved)</div>{missing.length > 0 && <Chip t="warn">{missing.length} not uploaded</Chip>}</div>
      <div className="docgrid">{required.map((k) => {
        const d = byKey[k]; const s = state(k);
        return <div key={k} className="doc">
          <div className="img" style={preview[k] ? { backgroundImage: `url("${preview[k]}")` } : undefined} onClick={() => view(k)} role="button" tabIndex={0}>{!preview[k] && (d ? 'Click to view' : 'Not uploaded')}</div>
          <div className="meta">
            <div className="row"><b className="small grow">{DOCS[k] ?? k}</b><Status s={s === 'missing' ? 'draft' : s} /></div>
            {(decisions[k]?.reason ?? d?.reason) && <div className="small" style={{ color: 'var(--sos)' }}>{decisions[k]?.reason ?? d?.reason}</div>}
            {canReview && d && <div className="row"><button className="btn sm" onClick={() => mark(k, 'approved')} disabled={s === 'approved'}>✓ OK</button><button className="btn sm danger" onClick={() => mark(k, 'rejected')}>✕ Reject</button></div>}
          </div>
        </div>;
      })}</div>
      {Object.keys(decisions).length > 0 && <div className="small muted" style={{ marginTop: 6 }}>{Object.keys(decisions).length} document decision(s) will be saved with your next action below.</div>}
    </div>

    {canReview && <div className="card pad col">
      <div className="section-title">Decision</div>
      {c.gender === 'female' && <label className="check"><input type="checkbox" checked={safeHer ?? !!c.safeHerVerified} onChange={(e) => setSafeHer(e.target.checked)} /> Verified woman captain (eligible for SafeHer rides)</label>}
      <div className="row wrap">
        {c.status === 'submitted' && <button className="btn" disabled={busy} onClick={() => decide('under_review')}>Start review</button>}
        {c.status !== 'approved' && <button className="btn primary" disabled={busy || !allOk || permitBad || expired} title={!allOk ? 'Approve every required document first' : ''} onClick={() => decide('approved')}>Approve captain</button>}
        {c.status !== 'approved' && <button className="btn" disabled={busy} onClick={() => decide('rejected')}>Send back for changes</button>}
        {c.status === 'approved' && Object.keys(decisions).length > 0 && <button className="btn primary" disabled={busy} onClick={() => decide('approved')}>Save document changes</button>}
        {c.status === 'approved' && <button className="btn danger" disabled={busy} onClick={() => decide('suspended')}>Suspend</button>}
        {c.status === 'suspended' && <button className="btn primary" disabled={busy || !allOk} onClick={() => decide('approved')}>Reinstate</button>}
      </div>
      {!allOk && c.status !== 'approved' && <div className="small muted">Approve is enabled once every required document is marked OK{permitBad ? ', the vehicle has a commercial permit' : ''}{expired ? ' and the licence / insurance are renewed' : ''}.</div>}
    </div>}

    {c.status === 'approved' && <div><div className="section-title">Recent trips</div>
      {(trips ?? []).length === 0 ? <div className="muted small">No trips yet.</div> : (trips ?? []).map((b: Row) => <a key={b.id} href={`#/bookings/${b.id}`} className="row small" style={{ padding: '4px 0', color: 'inherit' }}><span className="mono">{b.id}</span><span className="grow muted">{dt(b.createdAt)}</span><Status s={b.status} /><b>{money(b.final?.fare ?? b.quote?.total)}</b></a>)}
    </div>}
    <div className="small muted">Signed up {dt(c.createdAt)} · submitted {dt(c.submittedAt)}{c.reviewedAt ? ` · last reviewed ${dt(c.reviewedAt)}` : ''}</div>
  </Drawer>;
}
