'use client';
import { useState } from 'react';
import { LogIn } from 'lucide-react';
import { API_BASE } from '@/lib/api';

/** only a page of this app: "//other.site" or "https://…" goes to the start */
const safe = (to: string | null) => {
  try { const u = new URL(to || '/', window.location.origin); return u.origin === window.location.origin && (to || '/').startsWith('/') && u.pathname !== '/login' ? u.pathname + u.search : '/'; } catch { return '/'; }
};

export default function LoginPage() {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      const r = await fetch(`${API_BASE}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
      if (r.ok) { window.location.replace(safe(new URLSearchParams(window.location.search).get('to'))); return; }
      const j = (await r.json().catch(() => null)) as { message?: string } | null;
      setErr(r.status === 401 || r.status === 429 ? j?.message || 'That password isn’t right.' : 'The app is starting or being updated. Try again in a minute.');
    } catch { setErr('The app can’t be reached. Check your internet connection and try again.'); }
    setBusy(false);
  };
  return (
    <main className="flex min-h-screen items-center justify-center bg-black p-6 text-slate-100">
      <form onSubmit={submit} className="w-full max-w-sm space-y-5 rounded-xl border border-slate-800 bg-slate-950 p-8">
        <h1 className="text-2xl font-bold tracking-tight">CineAI Studio</h1>
        <label className="block space-y-2 text-sm text-slate-300">
          <span>Password</span>
          <input type="password" autoComplete="current-password" autoFocus required value={password} onChange={e => setPassword(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-900 p-3 text-base text-white" />
        </label>
        {err && <p role="alert" className="text-sm text-rose-300">{err}</p>}
        <button disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 py-3 font-semibold text-white hover:bg-indigo-500 disabled:opacity-60">
          <LogIn className="h-4 w-4" /> {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </main>
  );
}
