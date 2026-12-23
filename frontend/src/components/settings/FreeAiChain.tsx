'use client';
import React, { useEffect, useState } from 'react';
import { CheckCircle2, Circle, Copy, ExternalLink, Moon, RefreshCw } from 'lucide-react';
import { apiFetch } from '@/lib/api';

interface Provider { id: string; name: string; ready: boolean; env: string[]; signup: string; note: string; resting: boolean }

/**
 * The AI chain: Gemini first, then the free fallbacks in order, Groq last. Each switches on when its free key is in
 * backend/.env — the app never shows or stores the keys here.
 */
export function FreeAiChain() {
  const [list, setList] = useState<Provider[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const load = async () => {
    try { const r = await apiFetch('/ott/ai/providers'); setList(await r.json()); setErr(null); } catch { setErr('The app isn’t running. Open start.bat, wait until it says it’s running, then try again.'); }
  };
  // eslint-disable-next-line react-hooks/set-state-in-effect -- read the status once
  useEffect(() => { load(); }, []);
  const ready = list?.filter(p => p.ready).length || 0;
  const copy = async (t: string) => { try { await navigator.clipboard.writeText(t); setCopied(t); setTimeout(() => setCopied(null), 1500); } catch { /* blocked */ } };

  return (
    <section className="space-y-4">
      <div className="flex items-end justify-between">
        <div>
          <h2 className="text-xl font-bold">AI chain</h2>
          <p className="text-sm text-slate-400">The app asks these in order until one answers — so research, captions and scripts keep working when one is busy or out of free quota. All free, official APIs; each switches on when you add its key to <code className="text-slate-300">backend/.env</code> and restart.</p>
        </div>
        <button onClick={load} className="flex items-center gap-1 rounded-md bg-slate-800 px-3 py-1.5 text-sm hover:bg-slate-700"><RefreshCw className="h-4 w-4" /> Check</button>
      </div>
      {err && <p className="text-sm text-amber-300">{err}</p>}
      {list && <p className="text-sm text-emerald-300">{ready} of {list.length} set up.</p>}
      <ol className="space-y-2">
        {list?.map((p, i) => (
          <li key={p.id} className={`flex flex-wrap items-center gap-3 rounded-xl border p-3 ${p.ready ? 'border-emerald-800/60 bg-emerald-950/20' : 'border-slate-800 bg-slate-900'}`}>
            <span className="w-5 text-right text-xs text-slate-500">{i + 1}</span>
            {p.ready ? (p.resting ? <Moon className="h-5 w-5 text-amber-300" /> : <CheckCircle2 className="h-5 w-5 text-emerald-400" />) : <Circle className="h-5 w-5 text-slate-600" />}
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-white">{p.name} {p.resting && <span className="text-xs font-normal text-amber-300">— resting (out of free requests for now)</span>}</div>
              <div className="text-xs text-slate-400">{p.note}</div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {p.env.map(k => (
                <button key={k} onClick={() => copy(`${k}=`)} title="Copy the line to paste into backend/.env" className="flex items-center gap-1 rounded bg-slate-800 px-2 py-1 font-mono text-[11px] text-slate-300 hover:bg-slate-700">
                  {k}= <Copy className="h-3 w-3" />{copied === `${k}=` && <span className="text-emerald-300">✓</span>}
                </button>
              ))}
              {!p.ready && <a href={p.signup} target="_blank" rel="noreferrer" className="flex items-center gap-1 rounded bg-indigo-600 px-2 py-1 text-xs font-semibold text-white hover:bg-indigo-700">Get a free key <ExternalLink className="h-3 w-3" /></a>}
            </div>
          </li>
        ))}
      </ol>
      <p className="text-xs text-slate-500">ChatGPT (OpenAI) and Claude (Anthropic) have no free API, so they aren’t here. Free tiers change often; some use your prompts to improve their models — check each one’s terms. The keys stay in backend/.env (never on GitHub).</p>
    </section>
  );
}
