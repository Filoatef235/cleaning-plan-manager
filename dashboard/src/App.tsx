import { useEffect, useState } from 'react';
import { LayoutDashboard, LogOut, ShieldCheck, DoorOpen } from 'lucide-react';
import { restoreAdminSession, signInAsAdmin, signOut } from './lib/api';
import type { Profile } from './lib/types';
import { LoginPage } from './features/auth/LoginPage';
import { OverviewPage } from './features/dashboard/OverviewPage';
import { RoomsPage } from './features/rooms/RoomsPage';
import { ProofTrailPage } from './features/proof/ProofTrailPage';
import { ThemeToggle, type ThemeMode } from './components/ThemeToggle';

type PageKey = 'overview' | 'rooms' | 'proof';
type ToastValue = { message: string; tone: 'success' | 'error' } | null;

const pageInfo: Record<PageKey, { label: string; title: string; caption: string; icon: typeof LayoutDashboard }> = {
  overview: { label: 'Overview', title: 'Operations overview', caption: 'Your cleaning operation at a glance', icon: LayoutDashboard },
  rooms: { label: 'Rooms & schedules', title: 'Rooms & schedules', caption: 'Organize spaces, shifts, and staff assignments', icon: DoorOpen },
  proof: { label: 'Proof trail', title: 'Proof trail', caption: 'Review verified cleaning activity', icon: ShieldCheck },
};

const themeStorageKey = 'cleaning-plan.dashboard.theme.v1';

function initialTheme(): ThemeMode {
  try {
    const stored = localStorage.getItem(themeStorageKey);
    const theme = stored === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset['theme'] = theme;
    return theme;
  } catch {
    return 'light';
  }
}

export default function App() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [booting, setBooting] = useState(true);
  const [page, setPage] = useState<PageKey>('overview');
  const [toast, setToast] = useState<ToastValue>(null);
  const [theme, setTheme] = useState<ThemeMode>(initialTheme);

  useEffect(() => {
    document.documentElement.dataset['theme'] = theme;
    try { localStorage.setItem(themeStorageKey, theme); } catch { return; }
  }, [theme]);

  useEffect(() => {
    let active = true;
    void restoreAdminSession().then((current) => { if (active) setProfile(current); }).finally(() => { if (active) setBooting(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  async function handleSignIn(email: string, password: string) {
    const current = await signInAsAdmin(email, password);
    setProfile(current);
    setPage('overview');
  }

  function notify(message: string, tone: 'success' | 'error' = 'success') {
    setToast({ message, tone });
  }

  function handleSignOut() {
    signOut();
    setProfile(null);
    setPage('overview');
  }

  if (booting) return <div className="boot-screen"><div className="boot-mark"><DoorOpen size={22} /></div><span>Preparing your workspace…</span></div>;
  if (!profile) return <LoginPage onSignIn={handleSignIn} theme={theme} onToggleTheme={() => setTheme((current) => current === 'light' ? 'dark' : 'light')} />;

  const info = pageInfo[page];
  const PageIcon = info.icon;
  return <div className="app-shell min-h-screen">
    <aside className="sidebar no-print fixed inset-y-0 left-0 flex flex-col">
      <div className="brand"><div className="brand-mark"><DoorOpen size={21} strokeWidth={2.2} /></div><div><strong>CleanPlan</strong><span>OPERATIONS</span></div></div>
      <div className="workspace-label">WORKSPACE</div>
      <nav className="side-nav" aria-label="Main navigation">
        {(Object.keys(pageInfo) as PageKey[]).map((key) => {
          const item = pageInfo[key];
          const Icon = item.icon;
          return <button key={key} data-page={key} className={`nav-item ${page === key ? 'active' : ''}`} onClick={() => setPage(key)}><Icon size={18} /><span>{item.label}</span>{page === key ? <span className="nav-indicator" /> : null}</button>;
        })}
      </nav>
      <div className="sidebar-bottom">
        <div className="secure-note"><ShieldCheck size={16} /><span>Private staff workspace</span></div>
        <div className="sidebar-user"><div className="avatar">{profile.name.charAt(0).toUpperCase()}</div><div className="user-meta"><strong>{profile.name}</strong><span>Administrator</span></div><button aria-label="Sign out" className="icon-button" onClick={handleSignOut}><LogOut size={17} /></button></div>
      </div>
    </aside>
    <div className="main-area min-h-screen">
      <header className="topbar no-print sticky top-0"><div className="mobile-brand"><div className="brand-mark"><DoorOpen size={20} /></div><strong>CleanPlan</strong></div><div className="breadcrumbs"><span>Workspace</span><span className="crumb-separator">/</span><strong>{info.label}</strong></div><div className="topbar-right"><span className="today-pill"><span className="live-dot" />Live workspace</span><ThemeToggle theme={theme} onToggle={() => setTheme((current) => current === 'light' ? 'dark' : 'light')} /><div className="topbar-avatar">{profile.name.charAt(0).toUpperCase()}</div></div></header>
      <main key={page} className="page-content page-enter mx-auto w-full">
        <div className="page-heading no-print"><div className={`heading-icon heading-icon-${page}`}><PageIcon size={21} /></div><div><h1>{info.title}</h1><p>{info.caption}</p></div><span className="date-label">{new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeZone: 'Africa/Cairo' }).format(new Date())}</span></div>
        {page === 'overview' ? <OverviewPage notify={notify} /> : page === 'rooms' ? <RoomsPage notify={notify} /> : <ProofTrailPage notify={notify} />}
      </main>
    </div>
    {toast ? <div role="status" className={`toast toast-${toast.tone}`}><span className="toast-mark">{toast.tone === 'success' ? '✓' : '!'}</span>{toast.message}</div> : null}
  </div>;
}

export type PageProps = { notify: (message: string, tone?: 'success' | 'error') => void };
