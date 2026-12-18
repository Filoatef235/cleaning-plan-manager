import { useState, type FormEvent } from 'react';
import { ArrowRight, DoorOpen, LockKeyhole, ShieldCheck } from 'lucide-react';
import { ThemeToggle, type ThemeMode } from '../../components/ThemeToggle';

export function LoginPage({ onSignIn, theme, onToggleTheme }: { onSignIn: (email: string, password: string) => Promise<void>; theme: ThemeMode; onToggleTheme: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try { await onSignIn(email, password); }
    catch (issue) { setError(issue instanceof Error ? issue.message : 'Sign-in could not be completed.'); }
    finally { setBusy(false); }
  }

  return <div className="login-page">
    <div className="login-art"><div className="login-art-glow" /><div className="login-brand"><div className="brand-mark brand-mark-light"><DoorOpen size={22} /></div><strong>CleanPlan</strong></div><div className="login-message"><span className="eyebrow">ORDERKING EGYPT · CAIRO</span><h1>Every clean.<br /><em>Accounted for.</em></h1><p>A clear view of your rooms, your team, and every cleaning that gets done.</p></div><div className="login-art-footer"><ShieldCheck size={16} />Private operations workspace</div></div>
    <div className="login-panel"><div className="login-panel-tools"><ThemeToggle theme={theme} onToggle={onToggleTheme} /></div><div className="login-form-wrap"><span className="eyebrow login-eyebrow">ADMINISTRATOR ACCESS</span><h2>Welcome back</h2><p className="login-subtitle">Sign in to manage your cleaning operation.</p><form onSubmit={submit} className="login-form"><label>Email address<input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="admin@company.com" required /></label><label>Password<span className="password-wrap"><input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" required /><LockKeyhole size={17} /></span></label>{error ? <div role="alert" className="form-error">{error}</div> : null}<button className="button button-primary button-full" disabled={busy}>{busy ? <span className="spinner" /> : <>Sign in to dashboard <ArrowRight size={17} /></>}</button></form><div className="login-footnote"><ShieldCheck size={16} />Administrator accounts only</div></div><span className="login-copyright">© {new Date().getFullYear()} CleanPlan Manager</span></div>
  </div>;
}
