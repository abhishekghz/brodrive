import { useState } from 'react';
import { call, useCollection, write, type Row } from '../data';
import { CAT, Chip, Empty, Loading, PageHead, dt, money, useAction } from '../ui';

const blank = { id: '', type: 'flat', value: 50, maxDiscount: 50, minFare: 99, perUserLimit: 1, active: true, validUntil: Date.now() + 30 * 864e5, categories: [] as string[] };

export function Promotions() {
  const coupons = useCollection('coupons');
  const sent = useCollection('broadcasts', { orderBy: ['at', 'desc'], limit: 10 });
  const [edit, setEdit] = useState<Row | null>(null);
  const [msg, setMsg] = useState({ audience: 'riders', title: '', body: '' });
  const { busy, run } = useAction();
  const save = () => {
    const { id, ...rest } = edit!; const code = String(id).toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 4) throw new Error('Code needs at least 4 letters or numbers.');
    if (rest.type === 'pct' && rest.value > 50) throw new Error('Keep percentage offers at 50% or less.');
    return write(`coupons/${code}`, { ...rest, value: +rest.value, maxDiscount: +rest.maxDiscount, minFare: +rest.minFare, perUserLimit: +rest.perUserLimit }).then(() => setEdit(null));
  };
  return <>
    <PageHead title="Coupons & messages" sub="Offer codes riders type at booking, and push messages to everyone's phone." />
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 3fr) minmax(0, 2fr)' }}>
      <div className="card">
        <div className="toolbar"><h2 className="grow">Coupon codes</h2><button className="btn primary sm" onClick={() => setEdit({ ...blank })}>+ New coupon</button></div>
        {edit && <div className="card pad col" style={{ margin: 12 }}>
          <div className="row wrap">
            <label className="f">Code<input className="input mono" value={edit.id} onChange={(e) => setEdit({ ...edit, id: e.target.value.toUpperCase() })} style={{ width: 140 }} /></label>
            <label className="f">Type<select className="input" value={edit.type} onChange={(e) => setEdit({ ...edit, type: e.target.value })}><option value="flat">₹ off</option><option value="pct">% off</option></select></label>
            <label className="f">Value<input className="input ped" type="number" value={edit.value} onChange={(e) => setEdit({ ...edit, value: e.target.value })} /></label>
            <label className="f">Max discount ₹<input className="input ped" type="number" value={edit.maxDiscount} onChange={(e) => setEdit({ ...edit, maxDiscount: e.target.value })} /></label>
            <label className="f">Min fare ₹<input className="input ped" type="number" value={edit.minFare} onChange={(e) => setEdit({ ...edit, minFare: e.target.value })} /></label>
            <label className="f">Uses / rider<input className="input ped" type="number" value={edit.perUserLimit} onChange={(e) => setEdit({ ...edit, perUserLimit: e.target.value })} /></label>
            <label className="f">Valid until<input className="input" type="date" value={new Date(edit.validUntil).toISOString().slice(0, 10)} onChange={(e) => setEdit({ ...edit, validUntil: new Date(e.target.value + 'T23:59:59+05:30').getTime() })} /></label>
          </div>
          <div className="row wrap small">Only for: {Object.entries(CAT).map(([k, v]) => <label key={k} className="check"><input type="checkbox" checked={edit.categories.includes(k)} onChange={(e) => setEdit({ ...edit, categories: e.target.checked ? [...edit.categories, k] : edit.categories.filter((x: string) => x !== k) })} />{v}</label>)}<span className="muted">(none = all)</span></div>
          <div className="row"><label className="check"><input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Active</label><span className="grow" />
            <button className="btn" onClick={() => setEdit(null)}>Cancel</button><button className="btn primary" disabled={busy} onClick={() => run(save, 'Coupon saved')}>Save coupon</button></div>
          <div className="small muted">The discount comes out of BroDrive's commission, never the captain's earning.</div>
        </div>}
        {!coupons ? <Loading /> : coupons.length === 0 ? <Empty>No coupons yet.</Empty> :
          <table className="t"><thead><tr><th>Code</th><th>Offer</th><th>Conditions</th><th>Valid until</th><th /></tr></thead><tbody>
            {coupons.map((c) => <tr key={c.id}>
              <td className="mono b">{c.id}</td><td>{c.type === 'pct' ? `${c.value}% off (max ${money(c.maxDiscount)})` : `${money(c.value)} off`}</td>
              <td className="small">min {money(c.minFare)} · {c.perUserLimit}×/rider{c.categories?.length ? ` · ${c.categories.map((k: string) => CAT[k]).join(', ')}` : ''}</td>
              <td className="small">{dt(c.validUntil)} {c.validUntil < Date.now() ? <Chip t="warn">expired</Chip> : c.active ? <Chip t="ok">live</Chip> : <Chip>paused</Chip>}</td>
              <td className="row"><button className="btn sm" onClick={() => setEdit({ ...blank, ...c })}>Edit</button><button className="btn sm" onClick={() => run(() => write(`coupons/${c.id}`, { active: !c.active }), c.active ? 'Paused' : 'Activated')}>{c.active ? 'Pause' : 'Activate'}</button></td>
            </tr>)}</tbody></table>}
      </div>
      <div className="card pad col">
        <h2>Send a push message</h2>
        <div className="tabs" style={{ width: 'fit-content' }}>{['riders', 'captains'].map((a) => <button key={a} className={msg.audience === a ? 'on' : ''} onClick={() => setMsg({ ...msg, audience: a })}>All {a}</button>)}</div>
        <label className="f">Title<input className="input" maxLength={60} value={msg.title} onChange={(e) => setMsg({ ...msg, title: e.target.value })} placeholder="Rain in the tricity ☔" /></label>
        <label className="f">Message<textarea className="input" rows={3} maxLength={200} value={msg.body} onChange={(e) => setMsg({ ...msg, body: e.target.value })} placeholder="Book a cab early, autos are busy near Sector 17." /></label>
        <div className="row"><span className="small muted grow">{msg.body.length}/200</span>
          <button className="btn primary" disabled={busy || msg.title.length < 2 || msg.body.length < 2} onClick={() => { if (confirm(`Send to all ${msg.audience}?`)) run(() => call('adminBroadcast', msg).then(() => setMsg({ ...msg, title: '', body: '' })), 'Message sent'); }}>Send now</button></div>
        <div className="section-title" style={{ marginTop: 10 }}>Recently sent</div>
        {(sent ?? []).length === 0 ? <div className="small muted">Nothing sent yet.</div> : (sent ?? []).map((b) => <div key={b.id} className="small"><b>{b.title}</b> <Chip>{b.audience}</Chip><div className="muted">{b.body} · {dt(b.at)}</div></div>)}
      </div>
    </div>
  </>;
}
