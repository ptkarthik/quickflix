'use client';
import React, { useEffect, useRef, useState } from 'react';
import { Check, Loader2, SendHorizontal, X } from 'lucide-react';
import type { ReviewDesk } from './useReview';

const TRY = ['Make it 45 seconds', 'Take out the part where I repeat myself', 'Show the heroine while I talk about her', 'Start with my strongest sentence', 'Show my face at the end'];

const QUIET = ['Fit it to 30 seconds', 'Make the opening more engaging', 'Smoother transitions', 'More film pictures, fewer trailer shots', 'Remove the first 5 seconds'];

/** You say what should change; it says what it would do; you tick and it does it on the timeline. */
export function EditChat({ r, undo, talk = true }: { r: ReviewDesk; /** somebody talks in it */ talk?: boolean; undo: (() => void) | null }) {
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [r.chat, r.busy]);
  const go = (t: string) => { if (r.busy || !t.trim()) return; setText(''); void r.send(t); };
  return (
    <section className="space-y-3">
      <div><h4 className="text-sm font-bold text-white">Ask the editor</h4>
        <p className="text-slate-300">Say it in your own words, Tamil or English. It knows your whole timeline and what you say in it, and changes nothing until you agree.</p></div>
      {!r.chat.length && <div className="flex flex-wrap gap-1.5">{(r.said.length || talk ? TRY : QUIET).map(t => <button key={t} onClick={() => go(t)} disabled={!!r.busy} className="rounded-md bg-slate-800 px-2.5 py-1.5 text-slate-200 hover:bg-slate-700 disabled:opacity-50">{t}</button>)}</div>}
      <div className="space-y-2.5" role="log">
        {r.chat.map(m => m.who === 'you' ? <p key={m.id} className="ml-10 rounded-lg bg-slate-800 px-3 py-2 text-slate-100">{m.text}</p> : (
          <div key={m.id} className="mr-4 space-y-2 rounded-lg border border-slate-700 bg-slate-950/50 px-3 py-2">
            <p className="text-slate-100">{m.text}</p>
            {m.ops.length > 0 && <ul className="space-y-1.5">{m.ops.map((o, i) => (
              <li key={i}><label className="flex items-start gap-2">
                {m.state === 'open' ? <input type="checkbox" className="mt-0.5" checked={!m.off.includes(i)} onChange={() => r.tick(m.id, i)} /> : m.state === 'done' && !m.off.includes(i) ? <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" /> : <X className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />}
                <span><span className={m.state === 'no' || m.off.includes(i) ? 'text-slate-500' : 'text-slate-200'}>{m.says[i]}</span>{(o.why || o.sure > 0) && <span className="block text-[11px] text-slate-400">{[o.why, o.sure > 0 && `${o.sure} % sure`].filter(Boolean).join(' · ')}</span>}</span></label></li>
            ))}</ul>}
            {m.notes.map(n => <p key={n} className="text-amber-200">{n}</p>)}
            {m.state === 'open' && <div className="flex gap-2">
              <button onClick={() => void r.accept(m.id)} disabled={!!r.busy || m.off.length === m.ops.length} className="rounded-md bg-pink-600 px-3 py-1.5 font-semibold text-white hover:bg-pink-500 disabled:opacity-60">Do it</button>
              <button onClick={() => r.reject(m.id)} disabled={!!r.busy} className="rounded-md bg-slate-800 px-3 py-1.5 font-semibold text-slate-100 hover:bg-slate-700">No</button></div>}
          </div>
        ))}
        {r.busy && <p role="status" className="flex items-center gap-2 text-slate-300"><Loader2 className="h-3.5 w-3.5 animate-spin" /> {r.busy}</p>}
        <div ref={end} />
      </div>
      {r.err && <p role="alert" className="rounded-md border border-amber-800/60 bg-amber-950/30 px-3 py-2 text-amber-200">{r.err}</p>}
      {r.compare && <div className="flex flex-wrap items-center gap-2">
        <button onClick={r.compare.flip} className="rounded-md bg-slate-800 px-3 py-1.5 font-semibold text-slate-100 hover:bg-slate-700">{r.compare.showing === 'after' ? 'Show me before' : 'Back to after'}</button>
        {r.compare.showing === 'after' ? undo && <button onClick={undo} className="rounded-md bg-slate-800 px-3 py-1.5 font-semibold text-slate-100 hover:bg-slate-700">Undo it</button> : <span className="text-amber-200">You’re looking at the timeline before the change.</span>}</div>}
      <form onSubmit={e => { e.preventDefault(); go(text); }} className="flex items-end gap-2">
        <textarea value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(text); } }} rows={2} maxLength={600} aria-label="What should change?" placeholder="What should change?" className="min-w-0 flex-1 resize-none rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-slate-100 placeholder:text-slate-500" />
        <button type="submit" disabled={!!r.busy || !text.trim()} aria-label="Send" className="rounded-md bg-pink-600 p-2.5 text-white hover:bg-pink-500 disabled:opacity-50"><SendHorizontal className="h-4 w-4" /></button>
      </form>
      {r.log.length > 0 && <details className="text-slate-300"><summary className="cursor-pointer font-semibold hover:text-white">What was changed so far ({r.log.length})</summary>
        <ol className="mt-1.5 space-y-1.5">{[...r.log].reverse().map((l, i) => <li key={i}><details><summary className="cursor-pointer text-slate-200">{new Date(l.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {r.short(l.text, 80)} <span className="text-slate-400">({l.by})</span></summary><ul className="ml-4 mt-1 space-y-0.5 text-slate-400">{l.ops.map((o, k) => <li key={k}>{o}</li>)}</ul></details></li>)}</ol></details>}
    </section>
  );
}
