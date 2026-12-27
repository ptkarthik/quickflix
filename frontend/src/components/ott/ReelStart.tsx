'use client';
import React, { useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';

export interface StartChoice { id: string; Icon: React.ElementType; name: string; hint: string }

/** The timeline is empty: tick one thing or several, and only that goes on it. */
export function ReelStart({ choices, onStart }: { choices: StartChoice[]; onStart: (ids: string[]) => void }) {
  const [on, setOn] = useState<string[]>([]);
  return (
    <section className="mb-5 space-y-3 rounded-lg border border-pink-800/70 bg-pink-950/15 p-3">
      <div>
        <h4 className="text-sm font-bold text-white">What is this video made from?</h4>
        <p className="text-slate-300">The timeline is empty. Tick one or more; you can add and take out anything later.</p>
      </div>
      <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))' }}>
        {choices.map(({ id, Icon, name, hint }) => { const yes = on.includes(id); return (
          <button key={id} role="checkbox" aria-checked={yes} onClick={() => setOn(v => (yes ? v.filter(x => x !== id) : [...v, id]))} className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-left ${yes ? 'border-pink-500 bg-pink-950/40' : 'border-slate-700 bg-slate-950/40 hover:bg-slate-800/70'}`}>
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${yes ? 'text-pink-400' : 'text-slate-400'}`} />
            <span className="min-w-0 flex-1"><span className="block font-semibold text-white">{name}</span><span className="block text-[11px] text-slate-400">{hint}</span></span>
            <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${yes ? 'border-pink-500 bg-pink-600 text-white' : 'border-slate-600'}`}>{yes && <Check className="h-3 w-3" />}</span>
          </button>); })}
      </div>
      <button onClick={() => onStart(on)} disabled={!on.length} className="flex items-center gap-1.5 rounded-md bg-pink-600 px-4 py-2 text-sm font-bold text-white hover:bg-pink-500 disabled:opacity-50">Start <ArrowRight className="h-4 w-4" /></button>
    </section>
  );
}
