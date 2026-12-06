import { useEffect, useMemo, useState } from 'react';
import { checkPricing, offerBand, quoteAll, type Category, type CategoryId, type PricingConfig } from '@fare';
import { call, useDoc } from '../data';
import { CAT, Chip, Loading, PageHead, money, useAction } from '../ui';

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const Num = ({ v, on, step = 1, w = 76 }: { v: number; on: (n: number) => void; step?: number; w?: number }) =>
  <input className="input ped" style={{ width: w }} type="number" step={step} value={Number.isFinite(v) ? v : ''} onChange={(e) => on(e.target.value === '' ? NaN : +e.target.value)} />;

export function Pricing() {
  const saved = useDoc('config/pricing');
  const [cfg, setCfg] = useState<PricingConfig | null>(null);
  const [trip, setTrip] = useState({ km: 8.6, minutes: 22, hour: 10, surge: 1 });
  const [tab, setTab] = useState<'city' | 'rental' | 'outstation' | 'surge'>('city');
  const { busy, run } = useAction();
  useEffect(() => { if (saved && !cfg) { const { id: _id, ...rest } = saved; void _id; setCfg(clone(rest) as PricingConfig); } }, [saved, cfg]);
  const errs = useMemo(() => (cfg ? checkPricing(cfg) : []), [cfg]);
  const quotes = useMemo(() => { try { return cfg ? quoteAll(cfg, trip) : []; } catch { return []; } }, [cfg, trip]);
  if (!cfg) return <Loading />;
  const dirty = JSON.stringify(cfg) !== JSON.stringify((({ id: _i, ...r }) => r)(saved ?? {} as any));
  const setCat = (i: number, k: keyof Category, v: unknown) => { const c = clone(cfg); (c.categories[i] as any)[k] = v; setCfg(c); };
  const setTop = (k: keyof PricingConfig, v: number) => setCfg({ ...cfg, [k]: v });

  return <>
    <PageHead title="Fares & surge" sub="Your tariff, inside the Chandigarh Transport Department / MVAG 2025 limits (0.5×–1.5× of the official fare, captain keeps at least 80%).">
      {dirty && <button className="btn" onClick={() => { const { id: _id, ...rest } = saved!; void _id; setCfg(clone(rest) as PricingConfig); }}>Discard changes</button>}
      <button className="btn primary" disabled={!dirty || errs.length > 0 || busy} onClick={() => run(() => call('adminSavePricing', cfg), 'Fares saved — live for new bookings within a minute')}>Save fares</button>
    </PageHead>
    {errs.length > 0 && <div className="card pad" style={{ borderColor: 'var(--sos)', marginBottom: 14 }}>{errs.map((e) => <div key={e} style={{ color: 'var(--sos)' }}>• {e}</div>)}</div>}
    <div className="tabs" style={{ marginBottom: 14, width: 'fit-content' }}>{(['city', 'rental', 'outstation', 'surge'] as const).map((t) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{{ city: 'City rides', rental: 'Rentals', outstation: 'Outstation', surge: 'Surge zones' }[t]}</button>)}</div>

    {tab === 'city' && <>
      <div className="card" style={{ overflowX: 'auto' }}>
        <table className="t">
          <thead><tr><th>Vehicle</th><th>On</th><th>Base ₹</th><th>Base km</th><th>₹/km</th><th>₹/min</th><th>Min ₹</th><th>Max km</th><th>Free wait</th><th>₹/wait min</th><th>Commission %</th><th>Official (₹ first km + ₹/km)</th></tr></thead>
          <tbody>{cfg.categories.map((c, i) => <tr key={c.id}>
            <td className="b">{CAT[c.id] ?? c.name}</td>
            <td><input type="checkbox" checked={c.enabled} onChange={(e) => setCat(i, 'enabled', e.target.checked)} /></td>
            <td><Num v={c.baseFare} on={(n) => setCat(i, 'baseFare', n)} /></td><td><Num v={c.baseKm} on={(n) => setCat(i, 'baseKm', n)} w={60} step={0.5} /></td>
            <td><Num v={c.perKm} on={(n) => setCat(i, 'perKm', n)} w={64} step={0.5} /></td><td><Num v={c.perMin} on={(n) => setCat(i, 'perMin', n)} w={64} step={0.25} /></td>
            <td><Num v={c.minFare} on={(n) => setCat(i, 'minFare', n)} /></td><td><Num v={c.maxKm} on={(n) => setCat(i, 'maxKm', n)} w={60} /></td>
            <td><Num v={c.waitFreeMin} on={(n) => setCat(i, 'waitFreeMin', n)} w={56} /></td><td><Num v={c.waitPerMin} on={(n) => setCat(i, 'waitPerMin', n)} w={56} step={0.5} /></td>
            <td><Num v={c.commissionPct} on={(n) => setCat(i, 'commissionPct', n)} w={60} /></td>
            <td className="small muted">₹{c.official.baseFare} for {c.official.baseKm} km + ₹{c.official.perKm}/km</td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="grid g2" style={{ marginTop: 14 }}>
        <div className="card pad col">
          <h2>Rules for every ride</h2>
          <div className="row wrap">
            <label className="f">Night charge %<Num v={cfg.nightPct} on={(n) => setTop('nightPct', n)} /></label>
            <label className="f">Night from (hour)<Num v={cfg.nightStartHour} on={(n) => setTop('nightStartHour', n)} w={60} /></label>
            <label className="f">to<Num v={cfg.nightEndHour} on={(n) => setTop('nightEndHour', n)} w={60} /></label>
            <label className="f">Surge cap ×<Num v={cfg.surgeCap} on={(n) => setTop('surgeCap', n)} step={0.1} w={64} /></label>
            <label className="f">Lowest fare ×<Num v={cfg.minMultiplier} on={(n) => setTop('minMultiplier', n)} step={0.05} w={64} /></label>
          </div>
          <div className="row wrap">
            <label className="f">Cancel fee %<Num v={cfg.cancelPct} on={(n) => setTop('cancelPct', n)} w={60} /></label>
            <label className="f">Cancel max ₹<Num v={cfg.cancelMax} on={(n) => setTop('cancelMax', n)} w={64} /></label>
            <label className="f">Free cancel (sec)<Num v={cfg.cancelGraceSec} on={(n) => setTop('cancelGraceSec', n)} /></label>
            <label className="f">Free pickup km<Num v={cfg.pickupFreeKm} on={(n) => setTop('pickupFreeKm', n)} w={60} step={0.5} /></label>
            <label className="f">Platform fee ₹<Num v={cfg.platformFee} on={(n) => setTop('platformFee', n)} w={60} /></label>
          </div>
          <div className="small muted">Night rides, surge and minimum fares are always clamped between {cfg.minMultiplier}× and {cfg.surgeCap}× of the official fare. GST 5% is added on top.</div>
        </div>
        <div className="card pad col">
          <div className="row"><h2 className="grow">Fare preview</h2><button className="btn sm" onClick={() => setTrip({ km: 8.6, minutes: 22, hour: 10, surge: 1 })}>CSIO → PGIMER</button></div>
          <div className="row wrap">
            <label className="f">km<Num v={trip.km} on={(n) => setTrip({ ...trip, km: n })} step={0.1} w={70} /></label>
            <label className="f">minutes<Num v={trip.minutes} on={(n) => setTrip({ ...trip, minutes: n })} w={70} /></label>
            <label className="f">pickup hour<Num v={trip.hour} on={(n) => setTrip({ ...trip, hour: n })} w={60} /></label>
            <label className="f">surge ×<Num v={trip.surge} on={(n) => setTrip({ ...trip, surge: n })} step={0.1} w={60} /></label>
          </div>
          <table className="t"><thead><tr><th>Vehicle</th><th className="num">Rider pays</th><th className="num">Official</th><th className="num">Name-your-fare band</th><th className="num">Captain gets</th></tr></thead>
            <tbody>{quotes.map((q) => { const band = offerBand(cfg, q); const keep = Math.round(q.captainEarning / Math.max(1, q.subtotal) * 100); return <tr key={q.categoryId}>
              <td>{CAT[q.categoryId]}</td><td className="num b">{money(q.total)}</td><td className="num muted">{money(q.officialFare)}</td><td className="num small">{money(band.min)}–{money(band.max)}</td>
              <td className="num">{money(q.captainEarning)} <Chip t={keep >= 80 ? 'ok' : 'bad'}>{keep}%</Chip></td>
            </tr>; })}</tbody></table>
        </div>
      </div>
    </>}

    {tab === 'rental' && <div className="card" style={{ overflowX: 'auto' }}><table className="t">
      <thead><tr><th>Package</th>{(['auto', 'mini', 'sedan', 'xl'] as CategoryId[]).map((c) => <th key={c}>{CAT[c]} ₹</th>)}<th>Extra ₹/km (cab)</th></tr></thead>
      <tbody>{cfg.rentals.map((p, i) => <tr key={p.id}>
        <td className="b">{p.hours} hr / {p.km} km</td>
        {(['auto', 'mini', 'sedan', 'xl'] as CategoryId[]).map((c) => <td key={c}>{p.price[c] == null ? <span className="faint">—</span> : <Num v={p.price[c]!} on={(n) => { const x = clone(cfg); x.rentals[i].price[c] = n; setCfg(x); }} w={84} />}</td>)}
        <td className="small muted">{Object.entries(p.extraKm).map(([k, v]) => `${CAT[k]} ₹${v}`).join(' · ') || 'city ₹/km rate'}</td>
      </tr>)}</tbody></table></div>}

    {tab === 'outstation' && <div className="card" style={{ overflowX: 'auto' }}><table className="t">
      <thead><tr><th>Vehicle</th><th>₹/km</th><th>Driver allowance ₹/day</th><th>Night allowance ₹</th><th>Min km one-way</th><th>Min km/day round trip</th></tr></thead>
      <tbody>{cfg.outstation.map((o, i) => { const set = (k: keyof typeof o, n: number) => { const x = clone(cfg); (x.outstation[i] as any)[k] = n; setCfg(x); }; return <tr key={o.categoryId}>
        <td className="b">{CAT[o.categoryId]}</td><td><Num v={o.perKm} on={(n) => set('perKm', n)} /></td><td><Num v={o.driverAllowance} on={(n) => set('driverAllowance', n)} /></td>
        <td><Num v={o.nightAllowance} on={(n) => set('nightAllowance', n)} /></td><td><Num v={o.minKmOneWay} on={(n) => set('minKmOneWay', n)} /></td><td><Num v={o.minKmPerDayRound} on={(n) => set('minKmPerDayRound', n)} /></td>
      </tr>; })}</tbody></table>
      <div className="small muted" style={{ padding: 12 }}>Same per-km rates as the outstation cabs on brodrive.in. Tolls, parking and state entry tax are paid by the rider at actuals.</div></div>}

    {tab === 'surge' && <SurgeZones cap={cfg.surgeCap} />}
  </>;
}

interface Zone { name: string; box: { west: number; south: number; east: number; north: number }; multiplier: number; until: number; active: boolean }
const PRESETS: Record<string, Zone['box']> = {
  'Elante / Industrial Area': { west: 76.795, south: 30.700, east: 76.808, north: 30.711 },
  'Sector 17 market': { west: 76.776, south: 30.735, east: 76.790, north: 30.745 },
  'Railway station': { west: 76.815, south: 30.697, east: 76.828, north: 30.709 },
  'Airport': { west: 76.778, south: 30.665, east: 76.798, north: 30.682 },
  'PGIMER': { west: 76.768, south: 30.760, east: 76.783, north: 30.770 },
};

function SurgeZones({ cap }: { cap: number }) {
  const saved = useDoc('config/surge');
  const [zones, setZones] = useState<Zone[] | null>(null);
  const { busy, run } = useAction();
  useEffect(() => { if (saved !== undefined && zones === null) setZones(clone(saved?.zones ?? [])); }, [saved, zones]);
  if (!zones) return <Loading />;
  const set = (i: number, z: Partial<Zone>) => setZones(zones.map((x, j) => (j === i ? { ...x, ...z } : x)));
  return <div className="card">
    <div className="toolbar"><div className="grow small muted">Short-term demand pricing for busy places. Riders always see the multiplier, and the fare never goes above {cap}× of the official fare.</div>
      <select className="input" value="" onChange={(e) => e.target.value && setZones([...zones, { name: e.target.value, box: PRESETS[e.target.value], multiplier: 1.2, until: Date.now() + 2 * 3600e3, active: true }])}>
        <option value="">+ Add zone…</option>{Object.keys(PRESETS).map((k) => <option key={k}>{k}</option>)}</select>
      <button className="btn primary" disabled={busy} onClick={() => run(() => call('adminSetSurge', { zones }), 'Surge zones saved')}>Save zones</button>
    </div>
    {zones.length === 0 ? <div className="muted" style={{ padding: 20 }}>No surge zones. Fares are at standard rates everywhere.</div> :
      <table className="t"><thead><tr><th>Zone</th><th>Multiplier</th><th>Until</th><th>Active</th><th /></tr></thead><tbody>
        {zones.map((z, i) => <tr key={i}>
          <td><input className="input" value={z.name} onChange={(e) => set(i, { name: e.target.value })} /></td>
          <td><Num v={z.multiplier} step={0.1} on={(n) => set(i, { multiplier: Math.min(2, Math.max(1, n)) })} /></td>
          <td><input className="input" type="datetime-local" value={new Date(z.until - new Date().getTimezoneOffset() * 60e3).toISOString().slice(0, 16)} onChange={(e) => set(i, { until: new Date(e.target.value).getTime() })} /> {z.until < Date.now() && <Chip t="warn">ended</Chip>}</td>
          <td><input type="checkbox" checked={z.active} onChange={(e) => set(i, { active: e.target.checked })} /></td>
          <td><button className="btn sm danger" onClick={() => setZones(zones.filter((_, j) => j !== i))}>Remove</button></td>
        </tr>)}
      </tbody></table>}
  </div>;
}
