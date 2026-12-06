import { useEffect, useRef, useState, type ReactNode } from 'react';
import { GoogleAuthProvider, onIdTokenChanged, RecaptchaVerifier, signInWithPhoneNumber, signInWithPopup, signOut, type ConfirmationResult, type User } from 'firebase/auth';
import { doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import { auth, configured, fs, NOTIFY_URL, OWNER_PHONES } from './firebase';
import { call, useCollection } from './data';
import { Logo, Overlays } from './ui';
import { Overview } from './pages/Overview';
import { LiveMap } from './pages/LiveMap';
import { Bookings } from './pages/Bookings';
import { Captains } from './pages/Captains';
import { Riders } from './pages/Riders';
import { Safety } from './pages/Safety';
import { Payments } from './pages/Payments';
import { Pricing } from './pages/Pricing';
import { Promotions } from './pages/Promotions';
import { Support } from './pages/Support';
import { Team } from './pages/Team';
import { Settings } from './pages/Settings';

export type Role = 'owner' | 'ops' | 'support' | 'finance';
export interface Me { email: string; role: Role }

/** +916202123608 → +91 62021 23608 */
export const fmtPhone = (p: string) => p.replace(/^\+91(\d{5})(\d{5})$/, '+91 $1 $2');

const PAGES: { id: string; label: string; icon: string; group: string; roles: Role[]; el: (me: Me, arg?: string) => ReactNode }[] = [
  { id: 'overview', label: 'Overview', icon: '◎', group: 'Operate', roles: ['owner', 'ops', 'support', 'finance'], el: () => <Overview /> },
  { id: 'live', label: 'Live map', icon: '⌖', group: 'Operate', roles: ['owner', 'ops', 'support'], el: () => <LiveMap /> },
  { id: 'bookings', label: 'Bookings', icon: '≡', group: 'Operate', roles: ['owner', 'ops', 'support', 'finance'], el: (me, a) => <Bookings me={me} openId={a} /> },
  { id: 'safety', label: 'Safety desk', icon: '⚑', group: 'Operate', roles: ['owner', 'ops', 'support'], el: (_, a) => <Safety openId={a} /> },
  { id: 'captains', label: 'Captains', icon: '◆', group: 'People', roles: ['owner', 'ops', 'support'], el: (me, a) => <Captains me={me} openId={a} /> },
  { id: 'riders', label: 'Riders', icon: '●', group: 'People', roles: ['owner', 'ops', 'support'], el: () => <Riders /> },
  { id: 'support', label: 'Support tickets', icon: '✉', group: 'People', roles: ['owner', 'ops', 'support'], el: () => <Support /> },
  { id: 'payments', label: 'Payments & payouts', icon: '₹', group: 'Money', roles: ['owner', 'finance'], el: () => <Payments /> },
  { id: 'pricing', label: 'Fares & surge', icon: '⚖', group: 'Money', roles: ['owner', 'ops'], el: () => <Pricing /> },
  { id: 'promotions', label: 'Coupons & messages', icon: '✦', group: 'Money', roles: ['owner', 'ops'], el: () => <Promotions /> },
  { id: 'settings', label: 'App settings', icon: '⚙', group: 'Admin', roles: ['owner', 'ops'], el: () => <Settings /> },
  { id: 'team', label: 'Team & audit log', icon: '⛉', group: 'Admin', roles: ['owner'], el: () => <Team /> },
];

function useHash() {
  const [h, setH] = useState(location.hash);
  useEffect(() => { const f = () => setH(location.hash); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const [page, arg] = h.replace(/^#\/?/, '').split('/');
  return { page: page || 'overview', arg: arg ? decodeURIComponent(arg) : undefined };
}

export function App() {
  const [user, setUser] = useState<User | null | undefined>(configured ? undefined : null);
  const [role, setRole] = useState<Role | null | undefined>(undefined);
  useEffect(() => {
    if (!configured) return;
    let stopStaff: (() => void) | undefined;
    const stopAuth = onIdTokenChanged(auth!, async (u) => {
      stopStaff?.(); stopStaff = undefined;
      if (!u) { setUser(null); setRole(null); return; }
      const isOwnerPhone = !!u.phoneNumber && OWNER_PHONES.includes(u.phoneNumber);
      if (isOwnerPhone) {
        // Record the owner role for Cloud Functions if they are deployed; rules accept the owner number either way.
        call('bootstrapOwner', {}).catch(() => undefined);
        setRole('owner'); setUser(u); return;
      }
      const claim = (await u.getIdTokenResult()).claims.role as Role | undefined;
      setUser(u);
      // Team members: the staff doc appears the moment the owner approves, so this updates live.
      stopStaff = onSnapshot(doc(fs!, 'staff', u.uid), (d) => setRole((d.exists() ? d.get('role') : claim) ?? null), () => setRole(claim ?? null));
    });
    return () => { stopStaff?.(); stopAuth(); };
  }, []);
  if (user === undefined || (user && role === undefined)) return <div className="login"><div style={{ color: '#fff' }}>Loading…</div></div>;
  if (!user) return <Login />;
  if (!role) return <RequestAccess user={user} />;
  return <Shell me={{ email: fmtPhone(user.phoneNumber ?? user.email ?? ''), role }} />;
}

function Shell({ me }: { me: Me }) {
  const { page, arg } = useHash();
  const allowed = PAGES.filter((p) => p.roles.includes(me.role));
  const cur = allowed.find((p) => p.id === page) ?? allowed[0];
  const openSos = useCollection('sosIncidents', { where: [['status', 'in', ['open', 'escalated']]] }) ?? [];
  const pending = useCollection(me.role === 'finance' ? null : 'captains', { where: [['status', 'in', ['submitted', 'under_review']]] }) ?? [];
  const tickets = useCollection(me.role === 'finance' ? null : 'tickets', { where: [['status', '==', 'open']] }) ?? [];
  const requests = useCollection(me.role === 'owner' ? 'accessRequests' : null, { where: [['status', '==', 'pending']] }) ?? [];
  const counts: Record<string, number> = { safety: openSos.length, captains: pending.length, support: tickets.length, team: requests.length };
  const seen = useRef<number | null>(null);
  useEffect(() => {
    // Pop a browser notification when a new access request arrives while Control is open.
    if (seen.current !== null && requests.length > seen.current && 'Notification' in window && Notification.permission === 'granted') {
      new Notification('BroDrive Control: access request', { body: `${requests[0]?.name || requests[0]?.email || 'Someone'} wants access. Open Team to approve.` });
    }
    seen.current = requests.length;
  }, [requests.length]);
  useEffect(() => { if (me.role === 'owner' && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => undefined); }, [me.role]);
  useEffect(() => { document.title = `${openSos.length ? `(${openSos.length} SOS) ` : ''}${cur.label} · BroDrive Control`; }, [cur, openSos.length]);
  let group = '';
  return (
    <div className="layout">
      <aside className="side">
        <div className="brand"><Logo /><div>BroDrive<small>Control</small></div></div>
        <nav>
          {allowed.map((p) => {
            const g = p.group !== group ? (group = p.group) : null;
            return <div key={p.id}>
              {g && <div className="grp">{g}</div>}
              <a className={`nav ${p.id === cur.id ? 'on' : ''}`} href={`#/${p.id}`}>
                <span aria-hidden="true" style={{ width: 16, textAlign: 'center' }}>{p.icon}</span>{p.label}
                {!!counts[p.id] && <span className={`count ${p.id === 'safety' ? 'sos' : ''}`}>{counts[p.id]}</span>}
              </a>
            </div>;
          })}
        </nav>
        <div className="me">
          <div style={{ color: '#fff', fontWeight: 700 }}>{me.email}</div>
          <div style={{ textTransform: 'capitalize' }}>{me.role}</div>
          <button className="btn sm" style={{ marginTop: 8 }} onClick={() => signOut(auth!)}>Sign out</button>
        </div>
      </aside>
      <main className="main">
        {openSos.length > 0 && cur.id !== 'safety' && <div className="sos-banner" role="alert"><span>⚠ {openSos.length} active SOS alert{openSos.length > 1 ? 's' : ''}</span><a href={`#/safety/${openSos[0].id}`}>Open safety desk →</a></div>}
        <div className="page">{cur.el(me, arg)}</div>
      </main>
      <Overlays />
    </div>
  );
}

function otpError(e: any): string {
  const c = String(e?.code ?? '');
  if (c.includes('invalid-verification-code') || c.includes('invalid-credential')) return 'That code is wrong. Check the SMS and try again.';
  if (c.includes('code-expired')) return 'That code has expired. Send a new one.';
  if (c.includes('too-many-requests') || c.includes('quota')) return 'Too many tries. Please wait a few minutes.';
  if (c.includes('billing') || c.includes('operation-not-allowed')) return 'SMS sign-in is not switched on in Firebase yet. See the setup guide.';
  if (c.includes('invalid-phone')) return 'Enter a valid 10-digit mobile number.';
  return e?.message ?? 'Could not send the code. Please try again.';
}

/** Staff sign in with a one-time code sent to their mobile. The owner number is filled in. */
function Login() {
  const phone = OWNER_PHONES[0].replace(/^\+91/, '');
  const [sent, setSent] = useState<ConfirmationResult | null>(null);
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const verifier = useRef<RecaptchaVerifier | null>(null);
  // Team members can sign in only after the owner unlocks it on the Team page.
  const [teamOpen, setTeamOpen] = useState(false);
  useEffect(() => { if (fs) getDoc(doc(fs, 'config/control')).then((d) => setTeamOpen(d.get('teamLogin') === true)).catch(() => undefined); }, []);
  const full = '+91' + phone.replace(/\D/g, '').slice(-10);

  const send = async () => {
    if (!auth) return;
    setErr(''); setBusy(true);
    try {
      verifier.current ??= new RecaptchaVerifier(auth, 'otp-captcha', { size: 'invisible' });
      setSent(await signInWithPhoneNumber(auth, full, verifier.current));
      setCode('');
    } catch (e) {
      setErr(otpError(e)); verifier.current?.clear(); verifier.current = null;
    } finally { setBusy(false); }
  };
  const verify = async () => {
    if (!sent) return;
    setErr(''); setBusy(true);
    try { await sent.confirm(code.trim()); } catch (e) { setErr(otpError(e)); } finally { setBusy(false); }
  };

  return (
    <div className="login">
      <form className="card" onSubmit={(e) => { e.preventDefault(); if (sent) verify(); else send(); }}>
        <div className="row"><Logo size={40} /><div><h1>BroDrive Control</h1><div className="muted">Sign in with a one-time code</div></div></div>
        {!sent ? <>
          <div className="otp-to"><span className="small muted">Owner sign-in. Code goes to</span><b>{fmtPhone(full)}</b></div>
          <button className="btn primary" disabled={busy || !configured || phone.replace(/\D/g, '').length !== 10}>{busy ? 'Sending…' : 'Send OTP'}</button>
          {teamOpen && <button type="button" className="btn" disabled={busy || !configured} onClick={async () => { setErr(''); try { await signInWithPopup(auth!, new GoogleAuthProvider()); } catch (e: any) { if (!String(e?.code).includes('popup-closed')) setErr(e?.message ?? 'Google sign-in failed'); } }}>Team member? Sign in with Google</button>}
        </> : <>
          <div className="otp-to"><span className="small muted">Enter the 6-digit code sent to</span><b>{fmtPhone(full)}</b></div>
          <input className="input otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus placeholder="••••••" aria-label="One-time code" />
          <button className="btn primary" disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Open Control'}</button>
          <button type="button" className="btn link" disabled={busy} onClick={() => { setSent(null); setErr(''); }}>Resend code</button>
        </>}
        {err && <div className="chip bad">{err}</div>}
        {!configured && <div className="chip warn">Sign-in turns on once the BroDrive Firebase project is connected.</div>}
        <div className="small muted">{teamOpen ? 'Team members get in only after the owner approves them.' : 'Only the BroDrive owner can open this panel.'} Every action is recorded in the audit log.</div>
        <div id="otp-captcha" />
      </form>
    </div>
  );
}

/** Signed in but not on the team: send the owner an access request and wait for approval. */
function RequestAccess({ user }: { user: User }) {
  const [req, setReq] = useState<Record<string, any> | null | undefined>(undefined);
  useEffect(() => onSnapshot(doc(fs!, 'accessRequests', user.uid), (d) => setReq(d.exists() ? d.data() : null), () => setReq(null)), [user.uid]);
  useEffect(() => {
    if (req !== null) return; // already asked (or still loading)
    const data = { name: (user.displayName ?? '').slice(0, 80), email: user.email ?? '', phone: user.phoneNumber ?? '', status: 'pending', at: Date.now() };
    setDoc(doc(fs!, 'accessRequests', user.uid), data).then(() => {
      // Email the owner through the website backend (free). Text body avoids a CORS preflight.
      if (NOTIFY_URL) fetch(NOTIFY_URL, { method: 'POST', body: JSON.stringify({ action: 'controlAccess', name: data.name, email: data.email }) }).catch(() => undefined);
    }).catch(() => undefined);
  }, [req, user]);
  const who = user.email ?? fmtPhone(user.phoneNumber ?? '');
  return (
    <div className="login">
      <div className="card">
        <div className="row"><Logo size={40} /><div><h1>{req?.status === 'rejected' ? 'Access not approved' : 'Waiting for approval'}</h1><div className="muted">{who}</div></div></div>
        {req?.status === 'rejected'
          ? <div className="muted">The owner did not approve access for this account. Contact the BroDrive owner if this is a mistake.</div>
          : <><div className="muted">The BroDrive owner has been asked to approve you. This page opens Control by itself as soon as they do. You can keep it open or come back later.</div>
              <div className="chip warn">Request sent {req?.at ? new Date(req.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'just now'}</div></>}
        <button className="btn" onClick={() => signOut(auth!)}>Sign out</button>
      </div>
      <Overlays />
    </div>
  );
}
