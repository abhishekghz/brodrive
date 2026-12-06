import { useEffect, useState, type ReactNode } from 'react';

export const money = (n: number | null | undefined) => (n == null ? '—' : `${n < 0 ? '−' : ''}₹${Math.abs(Math.round(n)).toLocaleString('en-IN')}`);
export const dt = (ms?: number) => (ms ? new Date(ms).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—');
export function ago(ms?: number) {
  if (!ms) return '—';
  const s = (Date.now() - ms) / 1000;
  if (s < 0) return `in ${Math.round(-s / 60)} min`;
  if (s < 60) return 'just now'; if (s < 3600) return `${Math.round(s / 60)} min ago`; if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}
export const CAT: Record<string, string> = { bike: 'Bike', auto: 'Auto', erick: 'E-rickshaw', mini: 'Cab Mini', sedan: 'Cab Sedan', xl: 'Cab XL' };
export const DOCS: Record<string, string> = {
  photo: 'Photo (selfie)', aadhaarFront: 'Aadhaar front', aadhaarBack: 'Aadhaar back', pan: 'PAN', licenceFront: 'Licence front', licenceBack: 'Licence back', rc: 'RC', insurance: 'Insurance',
  permit: 'Permit', puc: 'PUC', fitness: 'Fitness cert.', vehiclePhotoFront: 'Vehicle front', vehiclePhotoBack: 'Vehicle back', policeVerification: 'Police verification', badge: 'PSV badge',
};

const tone: Record<string, string> = {
  completed: 'ok', approved: 'ok', paid: 'ok', captured: 'ok', resolved: 'ok', closed: '', active: 'ok',
  started: 'teal', accepted: 'teal', arrived: 'teal', under_review: 'teal', acknowledged: 'teal', online: 'teal',
  searching: 'warn', negotiating: 'bloom', submitted: 'warn', pending: 'warn', open: 'bad', scheduled: '',
  cancelled: '', expired: 'bad', rejected: 'bad', suspended: 'bad', escalated: 'bad', blocked: 'bad', failed: 'bad', draft: '',
};
export const Chip = ({ children, t }: { children: ReactNode; t?: string }) => <span className={`chip ${t ?? ''}`}>{children}</span>;
export const Status = ({ s }: { s?: string }) => <Chip t={tone[s ?? ''] ?? ''}>{(s ?? '—').replace(/_/g, ' ')}</Chip>;

export function PageHead({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return <div className="head"><div><h1>{title}</h1>{sub && <div className="sub">{sub}</div>}</div><div className="actions">{children}</div></div>;
}

export function Drawer({ title, onClose, children, actions }: { title: ReactNode; onClose: () => void; children: ReactNode; actions?: ReactNode }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  return <>
    <div className="drawer-bg" onClick={onClose} />
    <aside className="drawer" role="dialog" aria-modal="true">
      <div className="dh"><h2 className="grow">{title}</h2>{actions}<button className="btn ghost" onClick={onClose} aria-label="Close">✕</button></div>
      <div className="db">{children}</div>
    </aside>
  </>;
}

export const Loading = () => <div className="muted" style={{ padding: 24 }}>Loading…</div>;
export const Empty = ({ children }: { children: ReactNode }) => <div className="muted" style={{ padding: 28, textAlign: 'center' }}>{children}</div>;

// --- toasts + "ask for a reason" dialog, driven by tiny global events
type Ask = { title: string; label: string; confirm: string; danger?: boolean; optional?: boolean; resolve: (v: string | null) => void };
let pushToast: (m: string) => void = () => {};
let pushAsk: (a: Ask) => void = () => {};
export const toast = (m: string) => pushToast(m);
export const ask = (title: string, label = 'Reason (saved in the audit log)', confirm = 'Confirm', danger = false, optional = false) =>
  new Promise<string | null>((resolve) => pushAsk({ title, label, confirm, danger, optional, resolve }));

export function Overlays() {
  const [msg, setMsg] = useState<string | null>(null);
  const [a, setA] = useState<Ask | null>(null);
  const [text, setText] = useState('');
  useEffect(() => {
    let timer: number;
    pushToast = (m) => { setMsg(m); clearTimeout(timer); timer = window.setTimeout(() => setMsg(null), 3200); };
    pushAsk = (x) => { setText(''); setA(x); };
  }, []);
  const done = (v: string | null) => { a?.resolve(v); setA(null); };
  return <>
    {msg && <div className="toast" role="status">{msg}</div>}
    {a && <>
      <div className="modal-bg" onClick={() => done(null)} />
      <div className="modal" role="dialog" aria-modal="true">
        <h2>{a.title}</h2>
        <label className="f">{a.label}<textarea className="input" rows={3} autoFocus value={text} onChange={(e) => setText(e.target.value)} /></label>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button className="btn" onClick={() => done(null)}>Back</button>
          <button className={`btn ${a.danger ? 'danger solid' : 'primary'}`} disabled={!a.optional && text.trim().length < 3} onClick={() => done(text.trim())}>{a.confirm}</button>
        </div>
      </div>
    </>}
  </>;
}

/** Wraps an async action: shows errors/success as a toast and disables while running. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try { await f(); if (ok) toast(ok); } catch (e: any) { toast(e?.message ?? 'Failed'); } finally { setBusy(false); }
  };
  return { busy, run };
}

export function Logo({ size = 30 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="16" fill="#0F766E" /><path d="M22 12v40" stroke="#fff" strokeWidth="7" strokeLinecap="round" /><circle cx="36" cy="38" r="12" fill="none" stroke="#fff" strokeWidth="7" /><circle cx="36" cy="38" r="4.5" fill="#E2367A" /></svg>;
}
