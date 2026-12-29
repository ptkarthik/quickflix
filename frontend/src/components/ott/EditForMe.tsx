'use client';
import React, { useState } from 'react';
import { Check, ExternalLink, Loader2, Undo2, WandSparkles } from 'lucide-react';
import { WANTS } from '@/lib/autoEdit';
import type { Decision } from '@/lib/edl';
import { clock as mmss } from '@/lib/library';
import { thumbUrl } from '@/lib/reelTimeline';
import { LAYOUTS, tickedModels, type ShotLayout, type AutoEdit, type EditorModel, type Letters } from './useAutoEdit';

/** about 5,000 words of question and pictures in, 4,000 out */
const about = (m: EditorModel) => (m.price ? `about $${((5000 * m.price[0] + 4000 * m.price[1]) / 1e6).toFixed(2)} an edit` : '');
const status = (m: EditorModel) => (!m.ready ? 'Needs a key' : m.paid ? `${m.via ? `Through ${m.via}, ` : ''}${about(m)}` : 'Free');

const GROUPS: Array<{ title: string; of: Decision['type'][]; no: string }> = [
  { title: 'Cut out', of: ['CUT'], no: 'stays in' }, { title: 'Seen while you talk', of: ['OVERLAY'], no: 'not shown' }, { title: 'Texts, stickers and title', of: ['ADD_TITLE', 'ADD_SUBTITLE', 'ADD_STICKER', 'MOVE'], no: 'left out' }, { title: 'Picture and sound', of: ['ADD_EFFECT', 'TRANSITION', 'COLOR_CORRECTION', 'AUDIO_MIX', 'ADD_SOUND'], no: 'left out' },
];
/** The edit as a list: what, which part of which file, why and how sure. What you untick is not done. */
function DecisionList({ list, off: was, waiting, onChoose }: { list: Decision[]; off: string[]; waiting: boolean; onChoose: (off: string[]) => void }) {
  const [off, setOff] = useState(was);
  const changed = off.filter(x => !was.includes(x)).length + was.filter(x => !off.includes(x)).length;
  return (
    <div className="space-y-2">
      {GROUPS.map(g => { const l = list.filter(d => g.of.includes(d.type)); return l.length > 0 && (
        <details key={g.title} open={waiting || g.title !== 'Picture and sound'} className="space-y-1"><summary className="cursor-pointer font-semibold text-slate-200 hover:text-white">{g.title} ({l.length})</summary>
          {l.map(d => { const no = off.includes(d.id); return (
            <label key={d.id} className="flex cursor-pointer items-start gap-2 rounded bg-slate-950/60 px-2 py-1.5">
              <input type="checkbox" className="mt-0.5" checked={!no} onChange={() => setOff(v => (no ? v.filter(x => x !== d.id) : [...v, d.id]))} />
              {/* eslint-disable-next-line @next/next/no-img-element -- a local picture */}
              {d.ref && <img src={thumbUrl(d.ref, d.t || 0)} alt="" className="h-10 w-16 shrink-0 rounded object-cover" />}
              <span className="min-w-0 flex-1"><span className={no ? 'text-slate-500' : 'text-slate-100'}>{d.text}{no && ` (${g.no})`}</span>
                <span className="block text-[11px] text-slate-400">{[d.why, d.sure !== undefined && `${d.sure} % sure`, d.from !== undefined && d.to !== undefined && `${d.source} ${mmss(d.from)} to ${mmss(d.to)}`].filter(Boolean).join(' · ')}</span></span>
            </label>); })}
        </details>); })}
      {(waiting || changed > 0) && <button onClick={() => onChoose(off)} className="rounded-md bg-pink-600 px-3 py-1.5 font-semibold text-white hover:bg-pink-500">{waiting ? `Do these ${list.length - off.length}` : `Update the timeline (${changed} ${changed === 1 ? 'change' : 'changes'})`}</button>}
    </div>
  );
}

/** One click: the AI hears and sees the whole timeline and edits it. Which AIs may do it, you tick. */
export function EditForMe({ e, onStart }: { e: AutoEdit; onStart: (wish: string) => void }) {
  const [wish, setWish] = useState('');
  const [keyFor, setKeyFor] = useState<string | null>(null);
  const on = tickedModels(e.prefs, e.models);
  const tick = (id: string) => e.setPrefs({ models: on.includes(id) ? on.filter(x => x !== id) : [...on, id] });
  const r = e.report;
  return (
    <section className="space-y-4 rounded-lg border border-pink-800/70 bg-pink-950/15 p-3">
      <div className="space-y-1">
        <h4 className="text-sm font-bold text-white">Edit it for me</h4>
        <p className="text-slate-300">It listens to what you say, looks at everything on your timeline, goes through the whole trailer scene by scene, and builds the Reel around you. Stories, pictures and trailer shots come where you talk about them; where nothing in the trailer fits, you stay on screen. It also cuts, brightens, and adds subtitles, texts in the film’s mood, stickers, soft sounds and your title. Everything stays a normal block you can move, and one Undo takes it all back.</p>
      </div>
      <label className="block space-y-1"><span className="text-slate-300">Anything special? (optional)</span>
        <input value={wish} onChange={x => setWish(x.target.value)} maxLength={400} placeholder="Keep it under 40 seconds, more energy" className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-slate-100 placeholder:text-slate-500" /></label>
      <button onClick={() => onStart(wish)} disabled={!!e.step} className="flex w-full items-center justify-center gap-2 rounded-md bg-pink-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-pink-500 disabled:opacity-60">
        {e.step ? <Loader2 className="h-4 w-4 animate-spin" /> : <WandSparkles className="h-4 w-4" />} {e.step || (r ? 'Edit it again' : 'Edit it for me')}</button>
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-slate-300">
        <label className="flex items-center gap-2">Trailer shots while I talk <select value={e.prefs.away} onChange={x => e.setPrefs({ away: Number(x.target.value) })} className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1"><option value={0.2}>A few, mostly me</option><option value={0.5}>Balanced</option><option value={0.8}>Many</option></select></label>
        <label className="flex items-center gap-2">Show them <select value={e.prefs.layout} onChange={x => e.setPrefs({ layout: x.target.value as ShotLayout })} className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1">{LAYOUTS.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}</select></label>
      </div>
      <label className="flex items-center gap-2 text-slate-300"><input type="checkbox" checked={e.prefs.listFirst} onChange={x => e.setPrefs({ listFirst: x.target.checked })} /> Show me the list of changes first, change nothing before I agree</label>
      {e.err && <p role="alert" className="rounded-md border border-amber-800/60 bg-amber-950/30 px-3 py-2 text-amber-200">{e.err}</p>}
      {r && !e.step && (
        <div role="status" className="space-y-3 rounded-md border border-emerald-800 bg-emerald-950/30 p-3">
          {r.idea && <p className="text-sm text-white">{r.idea}</p>}
          <ul className="space-y-1">{r.did.map(d => <li key={d} className="flex gap-2"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" /><span>{d}</span></li>)}</ul>
          <DecisionList key={r.off.join('|') + r.waiting} list={r.list} off={r.off} waiting={r.waiting} onChoose={off => void e.choose(off)} />
          <p className="text-slate-400">{r.by ? `Planned by ${r.by}${r.dollars ? ` ($${r.dollars.toFixed(2)})` : r.dollars === 0 ? ' (free)' : ''}.` : 'No ticked AI answered, so it was edited by simple rules: pauses out, brighter, title after your greeting.'}</p>
          {r.tried.length > 0 && <details className="text-slate-400"><summary className="cursor-pointer hover:text-white">What didn’t work</summary><ul className="mt-1 space-y-0.5">{r.tried.map(t => <li key={t}>{t}</li>)}</ul></details>}
          <button onClick={e.undoAll} className="flex items-center gap-1.5 rounded-md bg-slate-800 px-3 py-1.5 font-semibold text-slate-100 hover:bg-slate-700"><Undo2 className="h-3.5 w-3.5" /> {r.waiting ? 'Throw this list away' : 'Undo the whole edit'}</button>
        </div>
      )}
      <div className="space-y-1.5">
        <p className="font-semibold text-slate-200">AI to use</p>
        <p className="text-slate-400">The first ticked one that answers does the edit, from the top. It gets the words you say and a few small pictures of your video.</p>
        {!e.models && <p className="text-slate-400">Loading…</p>}
        {e.models?.length === 0 && <p className="text-amber-200">The app isn’t running. Open start.bat, then <button onClick={() => void e.load().catch(() => null)} className="underline">try again</button>.</p>}
        <div className="divide-y divide-slate-800 rounded-md border border-slate-800">
          {e.models?.map(m => (
            <div key={m.id} className="px-2 py-1.5">
              <div className="flex items-center gap-2">
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2"><input type="checkbox" checked={on.includes(m.id)} onChange={() => tick(m.id)} />
                  <span className="min-w-0"><span className={m.ready ? 'font-semibold text-slate-100' : 'font-semibold text-slate-400'}>{m.name}</span><span className="block text-[11px] text-slate-400">{m.note}</span></span></label>
                {m.ready ? <span className={`shrink-0 text-[11px] ${m.paid ? 'text-slate-300' : 'text-emerald-300'}`}>{status(m)}</span>
                  : <button onClick={() => setKeyFor(keyFor === m.id ? null : m.id)} aria-expanded={keyFor === m.id} className="shrink-0 rounded bg-slate-800 px-2 py-1 text-[11px] font-semibold text-amber-200 hover:bg-slate-700">Needs a key</button>}
              </div>
              {keyFor === m.id && !m.ready && (
                <div className="mt-1.5 space-y-1 rounded bg-slate-950/60 p-2 text-slate-300">
                  <p>1. <a href={m.signup} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sky-300 underline">Get the key <ExternalLink className="h-3 w-3" /></a>{m.paid ? ` (paid: ${about(m)})` : ' (free)'}</p>
                  <p>2. Put it in the file <code>backend/.env</code> on its own line:</p>
                  {m.env.map(k => <code key={k} className="block select-all rounded bg-slate-900 px-2 py-1 text-slate-100">{k}=</code>)}
                  <p>3. Start the app again.</p>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      <details className="space-y-2">
        <summary className="cursor-pointer font-semibold text-slate-200 hover:text-white">What it may change</summary>
        <div className="mt-2 grid gap-1.5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))' }}>
          {WANTS.map(w => <label key={w.id} className="flex items-center gap-2"><input type="checkbox" checked={e.prefs.want[w.id]} onChange={x => e.setPrefs({ want: { ...e.prefs.want, [w.id]: x.target.checked } })} /> {w.label}</label>)}
        </div>
        <label className="mt-2 flex items-center gap-2">Subtitles in
          <select value={e.prefs.letters} onChange={x => e.setPrefs({ letters: x.target.value as Letters })} className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1"><option value="tanglish">Tanglish (English letters)</option><option value="native">The language I speak</option><option value="english">English</option></select></label>
      </details>
    </section>
  );
}
