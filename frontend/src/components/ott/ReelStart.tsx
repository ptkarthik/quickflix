'use client';
import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';

export interface StartChoice { id: string; Icon: React.ElementType; name: string; hint: string }
export interface StartMode extends StartChoice { /** what it can be made from (none = it starts at once) */ sources: StartChoice[]; /** ticked already */ on?: string[] }

/** The timeline is empty: what do you want to make, and from what? Only what is ticked goes in. */
export function ReelStart({ modes, onStart }: { modes: StartMode[]; onStart: (mode: string, ids: string[]) => void }) {
  const [mode, setMode] = useState<string | null>(null);
  const [on, setOn] = useState<string[]>([]);
  const m = modes.find(x => x.id === mode);
  const list = m ? m.sources : modes;
  const pick = (id: string) => {
    if (m) { setOn(v => (v.includes(id) ? v.filter(x => x !== id) : [...v, id])); return; }
    const x = modes.find(q => q.id === id)!;
    if (!x.sources.length) { onStart(id, []); return; }
    setMode(id); setOn(x.on || []);
  };
  return (
    <section className="mb-5 space-y-3 rounded-lg border border-pink-800/70 bg-pink-950/15 p-3">
      <div>
        <h4 className="text-sm font-bold text-white">{m ? 'What is it made from?' : 'What do you want to make?'}</h4>
        <p className="text-slate-300">{m ? 'Tick one or more. Only what you tick is used; you can add and take out anything later.' : 'The timeline is empty. You can change your mind at any time.'}</p>
      </div>
      <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))' }}>
        {list.map(({ id, Icon, name, hint }) => { const yes = !!m && on.includes(id); return (
          <button key={id} role={m ? 'checkbox' : undefined} aria-checked={m ? yes : undefined} onClick={() => pick(id)} className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-left ${yes ? 'border-pink-500 bg-pink-950/40' : 'border-slate-700 bg-slate-950/40 hover:bg-slate-800/70'}`}>
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${yes ? 'text-pink-400' : 'text-slate-400'}`} />
            <span className="min-w-0 flex-1"><span className="block font-semibold text-white">{name}</span><span className="block text-[11px] text-slate-400">{hint}</span></span>
            {m && <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${yes ? 'border-pink-500 bg-pink-600 text-white' : 'border-slate-600'}`}>{yes && <Check className="h-3 w-3" />}</span>}
          </button>); })}
      </div>
      {m && <div className="flex gap-2">
        <button onClick={() => setMode(null)} className="flex items-center gap-1.5 rounded-md bg-slate-800 px-3 py-2 font-semibold text-slate-100 hover:bg-slate-700"><ArrowLeft className="h-4 w-4" /> Back</button>
        <button onClick={() => onStart(m.id, on)} disabled={!on.some(x => !EXTRA.includes(x))} className="flex items-center gap-1.5 rounded-md bg-pink-600 px-4 py-2 text-sm font-bold text-white hover:bg-pink-500 disabled:opacity-50">Start <ArrowRight className="h-4 w-4" /></button></div>}
    </section>
  );
}
/** these go with something to look at; alone they are no video */
const EXTRA = ['texts', 'voice', 'music'];
