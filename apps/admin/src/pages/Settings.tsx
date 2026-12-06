import { useEffect, useState } from 'react';
import { call, useDoc, type Row } from '../data';
import { Loading, PageHead, useAction } from '../ui';

export function Settings() {
  const saved = useDoc('config/app');
  const [c, setC] = useState<Row | null>(null);
  const { busy, run } = useAction();
  useEffect(() => { if (saved && !c) setC(JSON.parse(JSON.stringify(saved))); }, [saved, c]);
  if (!c) return <Loading />;
  const set = (path: string, v: unknown) => { const x = JSON.parse(JSON.stringify(c)); const ks = path.split('.'); let o = x; ks.slice(0, -1).forEach((k) => (o = o[k] ??= {})); o[ks[ks.length - 1]] = v; setC(x); };
  const Toggle = ({ p, label, sub }: { p: string; label: string; sub?: string }) => { const v = p.split('.').reduce((o: any, k) => o?.[k], c); return <label className="check" style={{ alignItems: 'flex-start' }}><input type="checkbox" checked={!!v} onChange={(e) => set(p, e.target.checked)} style={{ marginTop: 3 }} /><span>{label}{sub && <div className="small muted" style={{ fontWeight: 500 }}>{sub}</div>}</span></label>; };
  const N = ({ p, label, step = 1 }: { p: string; label: string; step?: number }) => { const v = p.split('.').reduce((o: any, k) => o?.[k], c); return <label className="f">{label}<input className="input ped" style={{ width: 96 }} type="number" step={step} value={v ?? ''} onChange={(e) => set(p, +e.target.value)} /></label>; };
  const { id: _id, ...payload } = c; void _id;
  return <>
    <PageHead title="App settings" sub="Changes reach both apps within a minute. No app update needed.">
      <button className="btn primary" disabled={busy} onClick={() => run(() => call('adminSaveAppConfig', payload), 'Settings saved')}>Save settings</button>
    </PageHead>
    <div className="grid g2">
      <div className="card pad col"><h2>Services</h2>
        <Toggle p="services.city" label="City rides" /><Toggle p="services.rental" label="Hourly rentals" /><Toggle p="services.outstation" label="Outstation trips" />
        <Toggle p="services.nameYourFare" label="Name your fare" sub="Riders can offer a price; captains accept or counter (within the legal band)." />
        <Toggle p="maintenance.on" label="Maintenance mode" sub="Stops new bookings and shows the message below in the apps." />
        <input className="input" placeholder="Maintenance message" value={c.maintenance?.message ?? ''} onChange={(e) => set('maintenance.message', e.target.value)} />
      </div>
      <div className="card pad col"><h2>Matching captains</h2>
        <div className="row wrap"><N p="dispatch.offerSeconds" label="Seconds to accept" /><N p="dispatch.batchSize" label="Captains per round" /><N p="dispatch.maxRounds" label="Rounds before giving up" /></div>
        <label className="f">Search radius per round (km)<input className="input" value={(c.dispatch?.radiiKm ?? []).join(', ')} onChange={(e) => set('dispatch.radiiKm', e.target.value.split(',').map((x) => +x.trim()).filter((x) => x > 0))} /></label>
        <h2 style={{ marginTop: 8 }}>Captain money</h2>
        <div className="row wrap"><N p="captain.cashLimitNegative" label="Stop rides when dues reach ₹ (negative)" /></div>
      </div>
      <div className="card pad col"><h2>Safety</h2>
        <div className="row wrap"><N p="safety.deviationMeters" label="Off-route alert (m)" /><N p="safety.deviationMinutes" label="…for (min)" /><N p="safety.stopMinutes" label="Long stop alert (min)" /></div>
        <Toggle p="safety.nightCheckIn" label="Extra check-ins on night rides" />
        <div className="row wrap"><N p="safety.nightStartHour" label="Night from (hour)" /><N p="safety.nightEndHour" label="to (hour)" /></div>
        <div className="row wrap"><label className="f">Emergency number<input className="input" value={c.emergencyNumber ?? '112'} onChange={(e) => set('emergencyNumber', e.target.value)} /></label>
          <label className="f">Support / safety phone<input className="input" value={c.supportPhone ?? ''} onChange={(e) => set('supportPhone', e.target.value)} /></label></div>
      </div>
      <div className="card pad col"><h2>App versions & banner</h2>
        <div className="row wrap"><N p="minVersion.rider" label="Min rider app build" /><N p="minVersion.captain" label="Min captain app build" /></div>
        <div className="small muted">Phones on an older build are asked to update (use after a security fix).</div>
        {(c.banners ?? []).map((b: Row, i: number) => <div key={b.id ?? i} className="col" style={{ gap: 6 }}>
          <label className="f">Home banner title<input className="input" value={b.title} onChange={(e) => set(`banners.${i}.title`, e.target.value)} /></label>
          <label className="f">Text<input className="input" value={b.body} onChange={(e) => set(`banners.${i}.body`, e.target.value)} /></label>
          <label className="check"><input type="checkbox" checked={!!b.active} onChange={(e) => set(`banners.${i}.active`, e.target.checked)} /> Show banner</label>
        </div>)}
      </div>
    </div>
  </>;
}
