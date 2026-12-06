import { useEffect, useState, type ReactNode } from 'react';
import { GoogleAuthProvider, onIdTokenChanged, signInWithEmailAndPassword, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, isDemo } from './firebase';
import { call, useCollection } from './data';
import { Logo, Overlays, toast } from './ui';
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
  const [user, setUser] = useState<User | null | undefined>(isDemo ? null : undefined);
  const [role, setRole] = useState<Role | null>(isDemo ? 'owner' : null);
  useEffect(() => {
    if (isDemo) return;
    return onIdTokenChanged(auth!, async (u) => {
      setUser(u);
      setRole(u ? (((await u.getIdTokenResult()).claims.role as Role) ?? null) : null);
    });
  }, []);
  if (!isDemo && user === undefined) return <div className="login"><div style={{ color: '#fff' }}>Loading…</div></div>;
  if (!isDemo && !user) return <Login />;
  if (!isDemo && !role) return <NotStaff user={user!} />;
  return <Shell me={{ email: isDemo ? 'demo@brodrive.in' : user!.email ?? user!.phoneNumber ?? '', role: role! }} />;
}

function Shell({ me }: { me: Me }) {
  const { page, arg } = useHash();
  const allowed = PAGES.filter((p) => p.roles.includes(me.role));
  const cur = allowed.find((p) => p.id === page) ?? allowed[0];
  const openSos = useCollection('sosIncidents', { where: [['status', 'in', ['open', 'escalated']]] }) ?? [];
  const pending = useCollection(me.role === 'finance' ? null : 'captains', { where: [['status', 'in', ['submitted', 'under_review']]] }) ?? [];
  const tickets = useCollection(me.role === 'finance' ? null : 'tickets', { where: [['status', '==', 'open']] }) ?? [];
  const counts: Record<string, number> = { safety: openSos.length, captains: pending.length, support: tickets.length };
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
          {!isDemo && <button className="btn sm" style={{ marginTop: 8 }} onClick={() => signOut(auth!)}>Sign out</button>}
        </div>
      </aside>
      <main className="main">
        {isDemo && <div className="demo-bar">Demo mode: sample data, nothing is saved. Add the Firebase web config in <span className="mono">.env.local</span> to go live.</div>}
        {openSos.length > 0 && cur.id !== 'safety' && <div className="sos-banner" role="alert"><span>⚠ {openSos.length} active SOS alert{openSos.length > 1 ? 's' : ''}</span><a href={`#/safety/${openSos[0].id}`}>Open safety desk →</a></div>}
        <div className="page">{cur.el(me, arg)}</div>
      </main>
      <Overlays />
    </div>
  );
}

function Login() {
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [err, setErr] = useState('');
  return (
    <div className="login">
      <form className="card" onSubmit={async (e) => { e.preventDefault(); setErr(''); try { await signInWithEmailAndPassword(auth!, email, pw); } catch { setErr('Email or password is wrong.'); } }}>
        <div className="row"><Logo size={40} /><div><h1>BroDrive Control</h1><div className="muted">Staff sign-in</div></div></div>
        <button type="button" className="btn primary" onClick={() => signInWithPopup(auth!, new GoogleAuthProvider()).catch((e) => setErr(e.message))}>Continue with Google</button>
        <div className="muted small" style={{ textAlign: 'center' }}>or</div>
        <label className="f">Email<input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></label>
        <label className="f">Password<input className="input" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" /></label>
        <button className="btn">Sign in</button>
        {err && <div className="chip bad">{err}</div>}
        <div className="small muted">Only BroDrive team members with an assigned role can open this panel. Every action is recorded in the audit log.</div>
      </form>
    </div>
  );
}

function NotStaff({ user }: { user: User }) {
  const [code, setCode] = useState('');
  return (
    <div className="login">
      <div className="card">
        <h1>No access yet</h1>
        <div className="muted">{user.email} is signed in but has no BroDrive staff role. Ask the owner to add you under Team.</div>
        <details>
          <summary className="small b">First-time setup (owner only)</summary>
          <div className="col" style={{ marginTop: 10 }}>
            <div className="small muted">Enter the one-time setup code saved as the ADMIN_SETUP_CODE secret. This makes you the owner and loads the default fares.</div>
            <input className="input" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Setup code" />
            <button className="btn primary" disabled={code.length < 8} onClick={async () => { try { await call('bootstrapOwner', { code }); await user.getIdToken(true); location.reload(); } catch (e: any) { toast(e.message); } }}>Become owner</button>
          </div>
        </details>
        <button className="btn" onClick={() => signOut(auth!)}>Use another account</button>
      </div>
      <Overlays />
    </div>
  );
}
