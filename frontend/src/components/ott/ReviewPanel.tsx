'use client';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Loader2, Lock, Mic, Plus, RotateCcw, Scissors, Square, Trash2, X } from 'lucide-react';
import { clock as mmss } from '@/lib/library';
import { apiFetch } from '@/lib/api';
import { SECTIONS, addThoughts, lineKey, sectionName, split, type Thought } from '@/lib/review';
import type { ReviewDesk } from './useReview';

const input = 'rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-slate-100 placeholder:text-slate-500';
const grey = 'flex items-center gap-1.5 rounded-md bg-slate-800 px-2.5 py-1.5 font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-50';
const pink = 'flex items-center gap-1.5 rounded-md bg-pink-600 px-3 py-1.5 font-semibold text-white hover:bg-pink-500 disabled:opacity-60';

/** a spoken thought → its words */
function VoiceNote({ names, onText, onError }: { names: string[]; onText: (t: string) => void; onError: (t: string) => void }) {
  const [state, setState] = useState<'off' | 'on' | 'reading'>('off');
  const rec = useRef<MediaRecorder | null>(null);
  useEffect(() => () => { const r = rec.current; if (r && r.state !== 'inactive') { r.onstop = null; r.stop(); r.stream.getTracks().forEach(t => t.stop()); } }, []);
  const start = async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(s), parts: Blob[] = [];
      r.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
      r.onstop = async () => {
        s.getTracks().forEach(t => t.stop());
        setState('reading');
        try {
          const fd = new FormData();
          fd.append('sound', new Blob(parts, { type: r.mimeType }), 'note.webm'); fd.append('names', names.join('|'));
          const res = await apiFetch('/reel-editor/note', { method: 'POST', body: fd }, 0);
          const j = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(j.message || 'Speech couldn’t be read just now.');
          if (j.text) onText(j.text); else onError('Nothing was heard. Try again closer to the microphone.');
        } catch (e) { onError((e as Error).message); }
        setState('off');
      };
      rec.current = r; r.start(); setState('on');
    } catch { onError('The microphone isn’t allowed. Allow it in the browser’s address bar.'); }
  };
  return state === 'on' ? <button onClick={() => rec.current?.stop()} className="flex items-center gap-1.5 rounded-md bg-rose-600 px-2.5 py-1.5 font-semibold text-white"><Square className="h-3.5 w-3.5" /> Stop and write it down</button>
    : <button onClick={() => void start()} disabled={state === 'reading'} className={grey}>{state === 'reading' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mic className="h-3.5 w-3.5" />} {state === 'reading' ? 'Writing it down' : 'Say it'}</button>;
}

/** “My review”: what the video must say, against what you said in it. */
export function ReviewPanel({ r, films, onSeek, onEdit }: { r: ReviewDesk; films: string[]; onSeek: (t: number) => void; onEdit: () => void }) {
  const [text, setText] = useState('');
  const { sheet, review } = r;
  const set = (id: number, p: Partial<Thought>) => r.setSheet(s => ({ ...s, thoughts: s.thoughts.map(t => (t.id === id ? { ...t, ...p } : t)) }));
  const step = (i: number, d: number) => r.setSheet(s => { const l = [...s.thoughts]; const [x] = l.splice(i, 1); l.splice(i + d, 0, x); return { ...s, thoughts: l }; });
  const add = () => { const list = split(text); if (list.length) r.setSheet(s => addThoughts(s, list)); setText(''); };
  const line = (n: number) => r.said.find(s => s.n === n);
  const missing = review?.points.filter(p => p.missing) || [];
  const spot = (n: number) => { const l = line(n), at = l && r.at(l); return !l ? null : at ? <button key={n} onClick={() => onSeek(at[0])} title="Go there" className="rounded bg-slate-800 px-1.5 py-0.5 text-left text-slate-200 hover:bg-slate-700"><span className="tabular-nums text-pink-300">{mmss(at[0], false)}</span> {r.short(l.text, 70)}</button>
    : <span key={n} className="flex items-center gap-1.5 rounded bg-slate-950 px-1.5 py-0.5 text-slate-400"><span className="line-through">{r.short(l.text, 70)}</span><button onClick={() => void r.back(l)} disabled={!!r.busy} className="flex shrink-0 items-center gap-1 font-semibold text-slate-100 underline"><RotateCcw className="h-3 w-3" /> Bring back</button></span>; };
  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <div><h4 className="text-sm font-bold text-white">What this review must say</h4>
          <p className="text-slate-300">Write your points, paste your script, or say them. “Edit it for me” builds the video around them. Nothing is added that you didn’t think or say.</p></div>
        <textarea value={text} onChange={e => setText(e.target.value)} rows={3} maxLength={12000} placeholder="The love story feels real. The second half is too long. I’d give it 3.5 out of 5." aria-label="New thoughts" className={`${input} w-full`} />
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={add} disabled={!text.trim()} className={pink}><Plus className="h-3.5 w-3.5" /> {split(text).length > 1 ? `Add ${split(text).length} points` : 'Add'}</button>
          <VoiceNote names={films} onText={t => setText(x => (x ? `${x}\n${t}` : t))} onError={r.setErr} />
        </div>
        {sheet.thoughts.length > 0 && (
          <ol className="divide-y divide-slate-800 rounded-md border border-slate-800">
            {sheet.thoughts.map((t, i) => {
              const p = review?.points.find(q => q.id === t.id);
              return (
                <li key={t.id} className="space-y-1.5 px-2 py-2">
                  <div className="flex items-start gap-1.5">
                    <textarea value={t.text} onChange={e => set(t.id, { text: e.target.value })} rows={Math.min(4, Math.ceil(t.text.length / 60) || 1)} aria-label={`Point ${i + 1}`} className="min-w-0 flex-1 resize-none rounded border border-transparent bg-transparent px-1 py-0.5 text-slate-100 hover:border-slate-700 focus:border-slate-600" />
                    <button onClick={() => step(i, -1)} disabled={!i} aria-label="Earlier" className="p-1 text-slate-400 hover:text-white disabled:opacity-30"><ArrowUp className="h-3.5 w-3.5" /></button>
                    <button onClick={() => step(i, 1)} disabled={i === sheet.thoughts.length - 1} aria-label="Later" className="p-1 text-slate-400 hover:text-white disabled:opacity-30"><ArrowDown className="h-3.5 w-3.5" /></button>
                    <button onClick={() => r.setSheet(s => ({ ...s, thoughts: s.thoughts.filter(x => x.id !== t.id) }))} aria-label="Delete this point" className="p-1 text-slate-400 hover:text-rose-300"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 pl-1">
                    <select value={t.section} onChange={e => set(t.id, { section: e.target.value })} aria-label="Part of the review" className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5"><option value="">{p ? `${sectionName(p.section)} (found)` : 'Part: find it for me'}</option>{SECTIONS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select>
                    <label className="flex items-center gap-1.5" title="The sentences that say this are never cut"><input type="checkbox" checked={t.must} onChange={e => set(t.id, { must: e.target.checked })} /> Never cut this</label>
                    {p && !p.missing && <span className="text-slate-400">{p.sure} % sure</span>}
                  </div>
                  {p && (p.missing ? <p className="rounded bg-amber-950/40 px-2 py-1 text-amber-200">Not said in your recording. {p.tip}</p>
                    : <div className="space-y-1 pl-1"><div className="flex flex-wrap gap-1">{p.lines.map(spot)}</div>{(p.why || p.tip) && <p className="text-slate-400">{[p.why, p.tip].filter(Boolean).join('. ')}</p>}</div>)}
                </li>
              );
            })}
          </ol>
        )}
        <label className="block space-y-1"><span className="text-slate-300">How should it be edited? (optional)</span>
          <input value={sheet.how} onChange={e => r.setSheet(s => ({ ...s, how: e.target.value }))} maxLength={600} placeholder="Calm, no fast cuts. Show Mamitha when I praise her." className={`${input} w-full`} /></label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={sheet.noSpoilers} onChange={e => r.setSheet(s => ({ ...s, noSpoilers: e.target.checked }))} /> No spoilers: leave out sentences and shots that give the film away</label>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => void r.match()} disabled={!!r.busy} className={pink}>{r.busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} {r.busy || (sheet.thoughts.length ? 'Compare with my recording' : 'Go through my recording')}</button>
          {films.length > 0 && <button onClick={() => void r.critics()} disabled={!!r.busy} className={grey}>Compare with online reviews</button>}
          <button onClick={onEdit} disabled={!!r.busy} className={grey}>Edit it for me</button>
        </div>
        {r.err && <p role="alert" className="flex items-start gap-2 rounded-md border border-amber-800/60 bg-amber-950/30 px-3 py-2 text-amber-200"><span className="flex-1">{r.err}</span><button onClick={() => r.setErr(null)} aria-label="Hide this"><X className="h-3.5 w-3.5" /></button></p>}
      </section>

      {r.versus && (
        <section className="space-y-3 rounded-md border border-slate-700 bg-slate-950/40 p-3">
          <div><h4 className="font-semibold text-slate-200">You and the online reviews</h4>
            <p className="text-slate-400">From {r.versus.read.length} reviews and comments{r.versus.by ? `, compared by ${r.versus.by}` : '. No AI answered just now, so here are the reviews themselves; try again in a few minutes for the comparison'}. Only for you: none of their words go into your video.</p></div>
          {r.versus.gist && <p className="text-sm text-white">{r.versus.gist}</p>}
          {([['You both say', r.versus.agree], ['You see it differently', r.versus.differ]] as const).map(([name, list]) => list.length > 0 && (
            <div key={name} className="space-y-1.5"><p className="font-semibold text-slate-200">{name}</p>
              {list.map((x, i) => <div key={i}><p className="text-slate-100"><b>{x.topic}:</b> {x.they}</p>{x.said[0] && <p className="text-slate-400">You: “{r.short(x.said[0], 110)}”</p>}</div>)}</div>))}
          {r.versus.missed.length > 0 && <div className="space-y-1.5"><p className="font-semibold text-slate-200">They talk about it, you don’t</p>
            {r.versus.missed.map((x, i) => <div key={i} className="flex items-start gap-2"><p className="flex-1"><b className="text-slate-100">{x.topic}:</b> {x.they}{x.ask && <span className="block text-slate-400">{x.ask}</span>}</p><button onClick={() => setText(t => `${t ? `${t}\n` : ''}${x.topic}: `)} className={`${grey} shrink-0`}>Write my view</button></div>)}</div>}
          {r.versus.by && !r.versus.agree.length && !r.versus.differ.length && !r.versus.missed.length && <p className="text-slate-400">Nothing to compare: the reviews found say too little.</p>}
          <details key={r.versus.by} open={!r.versus.by}><summary className="cursor-pointer font-semibold text-slate-200 hover:text-white">The reviews ({r.versus.read.length})</summary>
            <ul className="mt-1.5 space-y-1">{r.versus.read.map((c, i) => <li key={i}><b className="text-slate-100">{c.by}{c.rating && ` · ${c.rating}`}</b> {c.text}</li>)}</ul></details>
        </section>
      )}

      {review && (
        <section className="space-y-2 rounded-md border border-slate-700 bg-slate-950/40 p-3">
          <h4 className="font-semibold text-slate-200">Your review in one sentence</h4>
          {review.message ? <p className="text-sm text-white">{review.message}</p> : <p className="text-slate-400">No AI answered, so your points were only compared word by word.</p>}
          {(['good', 'bad'] as const).map(side => { const l = review.points.filter(p => p.side === side); return l.length ? <p key={side}><b className={side === 'good' ? 'text-emerald-300' : 'text-rose-300'}>{side === 'good' ? 'Good: ' : 'Not good: '}</b>{l.map(p => r.short(sheet.thoughts.find(t => t.id === p.id)?.text || '', 60)).join(' · ')}</p> : null; })}
          {review.hook > 0 && line(review.hook) && <div className="flex flex-wrap items-center gap-2"><span>Strongest first sentence: “{r.short(line(review.hook)!.text, 80)}”</span><button onClick={() => void r.doNow([{ do: 'move', lines: [review.hook], after: 0 }], 'Strongest sentence first')} disabled={!!r.busy} className={grey}>Start with it</button></div>}
          {r.canReorder && <div className="flex flex-wrap items-center gap-2"><span>Better order: {review.order.map(id => r.short(sheet.thoughts.find(t => t.id === id)?.text || '', 24)).join(' → ')}. {review.orderWhy}</span><button onClick={() => void r.reorder()} disabled={!!r.busy} className={grey}>Put it in this order</button></div>}
          {missing.length > 0 && <p className="text-amber-200">{missing.length} {missing.length === 1 ? 'point is' : 'points are'} missing in the recording. Record {missing.length === 1 ? 'it' : 'them'} under Add to the Reel, My videos, or leave {missing.length === 1 ? 'it' : 'them'} out.</p>}
        </section>
      )}

      <section className="space-y-2">
        <div className="flex items-center gap-2"><h4 className="flex-1 text-sm font-bold text-white">What you say</h4>{!r.said.length && <button onClick={() => void r.hear()} disabled={!!r.busy} className={grey}>Read my recording</button>}</div>
        {!r.said.length && <p className="text-slate-400">Every sentence of your recording, also the ones that are cut out. Click the time to go there, cut a sentence, bring it back, or lock it.</p>}
        <ul className="divide-y divide-slate-800/70">
          {r.said.map(l => {
            const at = r.at(l), x = review?.lines.find(q => q.n === l.n), must = r.must.includes(l.n), kept = r.kept(l);
            return (
              <li key={l.n} className="flex items-start gap-2 py-1.5">
                <button onClick={() => at && onSeek(at[0])} disabled={!at} className="w-10 shrink-0 text-left tabular-nums text-pink-300 hover:underline disabled:text-slate-600">{at ? mmss(at[0], false) : 'cut'}</button>
                <span className="min-w-0 flex-1"><span className={at ? 'text-slate-100' : 'text-slate-500 line-through'}>{l.text}</span>
                  {x && <span className="block text-[11px] text-slate-400">{[sectionName(x.section), x.kind !== 'keep' && { repeat: 'said again', mistake: 'a slip', unfinished: 'breaks off', 'off topic': 'off topic' }[x.kind], x.spoiler && 'spoiler'].filter(Boolean).join(' · ')}</span>}</span>
                <button onClick={() => r.setSheet(s => ({ ...s, keep: kept ? s.keep.filter(k => Math.abs(Number(k.slice(1)) - Math.round(l.start * 5)) > 1) : [...s.keep, lineKey(l)] }))} aria-pressed={must} title={must && !kept ? 'Stays: it says a point you marked' : must ? 'Never cut. Click to unlock.' : 'Never cut this sentence'} className={`shrink-0 rounded p-1 ${must ? 'bg-emerald-900/60 text-emerald-300' : 'text-slate-500 hover:text-white'}`}><Lock className="h-3.5 w-3.5" /></button>
                <button onClick={() => void (at ? r.cut(l) : r.back(l))} disabled={!!r.busy || (!!at && must)} aria-label={at ? 'Cut this sentence' : 'Bring it back'} title={at ? 'Cut this sentence' : 'Bring it back'} className="shrink-0 rounded p-1 text-slate-400 hover:text-white disabled:opacity-30">{at ? <Scissors className="h-3.5 w-3.5" /> : <RotateCcw className="h-3.5 w-3.5" />}</button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
