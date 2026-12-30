'use client';
import React from 'react';
import { Check, CircleAlert, Hand, Loader2, Play, SkipForward, Square, WandSparkles } from 'lucide-react';
import type { AutoSection } from './AutoFill';
import { asksForMusic, type StoryDesk } from './useStory';
import { PIPE, PRESETS, applies, type Mark, type PipeId, type Pipeline } from './usePipeline';

const field = 'rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-slate-100 placeholder:text-slate-500';
const grey = 'flex items-center gap-1.5 rounded-md bg-slate-800 px-2.5 py-1 font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-50';
const pink = 'flex items-center gap-1.5 rounded-md bg-pink-600 px-3 py-1.5 font-semibold text-white hover:bg-pink-500 disabled:opacity-60';
const EXTRAS: Array<[AutoSection, string]> = [['text', 'Texts'], ['name', 'Name captions'], ['credits', 'Rolling credits'], ['fun', 'GIFs and sounds'], ['cover', 'Cover and ending'], ['sig', 'My signature']];

export const pipeName = (id: PipeId, recorded: boolean) => ({ pictures: 'Get the pictures', plan: recorded ? 'Edit around my recording' : 'Plan and edit', voice: 'Voice', polish: 'Extra AI polish', music: 'Free music', extras: 'Extras', check: 'Check', export: 'Export' })[id];
const does = (id: PipeId, recorded: boolean) => ({
  pictures: 'Collects what the video is made from.',
  plan: recorded ? 'The AI listens to you, cuts pauses and shows pictures and shots where you talk about them.' : 'The AI picks the order, timing, movement and texts, and puts it on the timeline. This is the whole edit.',
  voice: 'A voice over the pictures: the AI’s or your own.',
  polish: 'A second AI pass over the finished edit: more zooms, colour and key words. Most videos don’t need it.',
  music: 'Adds a free track that suits the mood.',
  extras: 'Adds ready-made extras for your films.',
  check: 'Looks for mistakes: cut-off words, repeats, missing files, length.',
  export: 'Makes the video file.',
})[id];

function State({ m, no }: { m?: Mark; no: number }) {
  const c = 'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold';
  if (m?.state === 'run') return <span className={`${c} bg-pink-600 text-white`}><Loader2 className="h-3.5 w-3.5 animate-spin" /></span>;
  if (m?.state === 'done') return <span className={`${c} bg-emerald-600 text-white`}><Check className="h-3.5 w-3.5" /></span>;
  if (m?.state === 'wait') return <span className={`${c} bg-amber-500 text-slate-950`}><Hand className="h-3.5 w-3.5" /></span>;
  if (m?.state === 'fail') return <span className={`${c} bg-rose-600 text-white`}><CircleAlert className="h-3.5 w-3.5" /></span>;
  return <span className={`${c} bg-slate-800 text-slate-300`}>{no}</span>;
}

/** Stays in sight on every page while the pipeline runs or waits for you. */
export function PipelineStrip({ p, recorded, busy, onOpen }: { p: Pipeline; recorded: boolean; /** what it is doing just now */ busy: string | null; onOpen: () => void }) {
  if (!p.at) return null;
  const id = p.at.queue[p.at.i], m = p.marks[id], last = p.at.i + 1 >= p.at.queue.length;
  return (
    <div role="status" className={`flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2 text-xs ${p.at.state === 'run' ? 'border-pink-900 bg-pink-950/40 text-pink-100' : p.at.state === 'wait' ? 'border-amber-800 bg-amber-950/50 text-amber-100' : 'border-rose-900 bg-rose-950/50 text-rose-100'}`}>
      {p.at.state === 'run' && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />}
      <button onClick={onOpen} className="shrink-0 font-bold underline-offset-2 hover:underline">Step {p.at.i + 1} of {p.at.queue.length}: {pipeName(id, recorded)}</button>
      <span className="min-w-40 flex-1">{p.at.state === 'run' ? (p.stopping ? 'Stops when this step is finished' : busy) : m?.text}</span>
      {p.at.state === 'wait' && <button onClick={p.next} className={pink}><Play className="h-3.5 w-3.5" /> {last && id !== 'plan' && id !== 'polish' ? 'Done' : 'Continue'}</button>}
      {p.at.state === 'fail' && <><button onClick={p.again} className={pink}>Try again</button><button onClick={p.skip} className={grey}><SkipForward className="h-3.5 w-3.5" /> Skip this step</button></>}
      <button onClick={p.stop} disabled={p.stopping} className={grey}><Square className="h-3 w-3" /> Stop</button>
    </div>
  );
}

/** One button for the whole video. You tick which steps run; every step can also run alone. */
export function PipelinePanel({ p, s, recorded, slides, pictures, trailers, listFirst, onListFirst, busy, onPlan }: {
  p: Pipeline; s: StoryDesk; recorded: boolean; slides: number; pictures: boolean; trailers: boolean;
  listFirst: boolean; onListFirst: (on: boolean) => void; /** something else is working just now */ busy: boolean; onPlan: () => void;
}) {
  const { on, extras } = p.prefs, list = PIPE.filter(id => applies(id, recorded)), ticked = list.filter(id => on[id]), off = busy || !!p.at;
  const src = s.set.src, from = (k: 'slides' | 'pictures' | 'trailer', v: boolean) => s.sourcesOn({ ...src, [k]: v });
  const box = (label: string, checked: boolean, set: (v: boolean) => void, title?: string) => <label key={label} title={title} className="flex items-center gap-1.5"><input type="checkbox" checked={checked} disabled={off} onChange={e => set(e.target.checked)} /> {label}</label>;
  const options: Partial<Record<PipeId, React.ReactNode>> = {
    pictures: <div className="flex flex-wrap gap-x-4 gap-y-1.5">
      {slides > 0 && box(slides > 1 ? `The ${slides} slides of this post` : 'The picture of this post', src.slides, v => from('slides', v))}
      {pictures && box('Film posters and stills', src.pictures, v => from('pictures', v))}
      {trailers && box('Trailer shots', src.trailer, v => from('trailer', v))}</div>,
    plan: <div className="space-y-2">
      {!recorded && <textarea value={s.set.points} disabled={off} onChange={e => s.change({ points: e.target.value })} rows={2} maxLength={3000} aria-label="Your opinion" placeholder="Your opinion, one point per line. No other opinion is added." className={`${field} w-full resize-y`} />}
      <input value={s.set.wish} disabled={off} onChange={e => s.change({ wish: e.target.value })} maxLength={500} aria-label="How should it feel?" placeholder="How should it feel? Slow and sad, with a quiet ending" className={`${field} w-full`} />
      {!recorded && !on.music && asksForMusic(s.set) && <p className="flex flex-wrap items-center gap-2 text-amber-200">You ask for music, but Free music isn’t ticked.<button onClick={() => p.tick('music', true)} className={grey}>Tick it</button></p>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        {!recorded && <label className="flex items-center gap-1.5">Length <input type="number" min={5} max={300} disabled={off} value={s.set.secs} onChange={e => s.change({ secs: Math.max(5, Math.min(300, Number(e.target.value) || 30)) })} className={`${field} w-20`} /> s</label>}
        {!recorded && on.voice && p.prefs.voice === 'ai' && <span className="text-slate-400">With a voice it can get longer, so every sentence fits.</span>}
        {recorded ? box('Show me the list of changes first', listFirst, onListFirst) : box('Stop so I can check the plan', p.prefs.look, v => p.set({ look: v }))}
        {!recorded && <button onClick={onPlan} className="font-semibold text-slate-200 underline underline-offset-2 hover:text-white">More choices</button>}</div></div>,
    voice: <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
      {([['ai', 'AI voice'], ['mine', 'I record it (it stops and waits for you)']] as const).map(([k, l]) => <label key={k} className="flex items-center gap-1.5"><input type="radio" name="pipe-voice" checked={p.prefs.voice === k} disabled={off} onChange={() => p.set({ voice: k })} /> {l}</label>)}
      {p.prefs.voice === 'ai' && <select value={s.set.voiceId} disabled={off} aria-label="Which AI voice" onChange={e => s.change({ voiceId: e.target.value })} className={field}><option value="warm">Warm</option><option value="deep">Deep</option><option value="bright">Bright</option></select>}</div>,
    extras: <div className="flex flex-wrap gap-x-4 gap-y-1.5">{EXTRAS.map(([k, l]) => box(l, extras.includes(k), v => p.set({ extras: v ? [...extras, k] : extras.filter(x => x !== k) })))}</div>,
    check: box('Fix what it can by itself', p.prefs.fix, v => p.set({ fix: v })),
    export: <div className="flex flex-wrap gap-x-4 gap-y-1.5">{([['phone', 'To my phone (QR code)'], ['file', 'Download here']] as const).map(([k, l]) => <label key={k} className="flex items-center gap-1.5"><input type="radio" name="pipe-to" checked={p.prefs.to === k} disabled={off} onChange={() => p.set({ to: k })} /> {l}</label>)}</div>,
  };
  return (
    <section className="space-y-3">
      <div className="sticky -top-4 z-10 -mx-4 -mt-4 flex flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-900 px-4 py-2.5">
        <button onClick={() => void p.run()} disabled={off || !ticked.length} className="flex items-center gap-2 rounded-md bg-pink-600 px-4 py-2 text-sm font-bold text-white hover:bg-pink-500 disabled:opacity-60">
          {p.at?.state === 'run' ? <Loader2 className="h-4 w-4 animate-spin" /> : <WandSparkles className="h-4 w-4" />} {p.at ? (p.at.state === 'run' ? 'Working' : 'Waiting for you, see above') : ticked.length ? `Run ${ticked.length === 1 ? 'this step' : `these ${ticked.length} steps`}` : 'Tick at least one step'}</button>
        <span className="ml-2 text-slate-300">Ready sets</span>
        {PRESETS.map(x => { const same = PIPE.every(id => on[id] === x.on.includes(id)); return <button key={x.id} onClick={() => p.preset(x.on)} disabled={off} title={x.hint} aria-pressed={same} className={`rounded-full border px-3 py-1 font-semibold disabled:opacity-50 ${same ? 'border-pink-500 bg-pink-950/50 text-white' : 'border-slate-700 text-slate-300 hover:text-white'}`}>{x.label}</button>; })}
      </div>
      <ol className="space-y-1.5">
        {list.map((id, i) => { const m = p.marks[id]; return (
          <li key={id} className={`rounded-md border p-2.5 ${on[id] ? 'border-slate-600 bg-slate-950/50' : 'border-slate-800'}`}>
            <div className="flex items-start gap-2.5">
              <State m={m} no={i + 1} />
              <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2">
                <input type="checkbox" className="mt-0.5" checked={on[id]} disabled={off} onChange={e => p.tick(id, e.target.checked)} aria-label={pipeName(id, recorded)} />
                <span className="min-w-0"><b className={`block ${on[id] ? 'text-white' : 'text-slate-300'}`}>{pipeName(id, recorded)}</b><span className="block text-slate-400">{does(id, recorded)}</span></span></label>
              <button onClick={() => void p.run(id)} disabled={off} title={`Run only “${pipeName(id, recorded)}”`} className={`${grey} shrink-0`}><Play className="h-3 w-3" /> Only this</button>
            </div>
            {on[id] && options[id] && <div className="mt-2 pl-[34px]">{options[id]}</div>}
            {m?.text && m.state !== 'run' && <p className={`mt-1.5 pl-[34px] ${m.state === 'fail' ? 'text-rose-300' : m.state === 'wait' ? 'text-amber-200' : m.state === 'done' ? 'text-emerald-300' : 'text-slate-400'}`}>{m.text}</p>}
          </li>); })}
      </ol>
      <p className="text-slate-400">Only the ticked steps run, from top to bottom. What they make lands on the timeline as normal blocks: change them by hand, or press Undo.</p>
    </section>
  );
}
