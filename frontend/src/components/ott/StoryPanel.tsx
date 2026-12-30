'use client';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, ImagePlus, Loader2, RefreshCw, Replace, Search, Trash2, WandSparkles } from 'lucide-react';
import { TRANSITION_LIST } from '@/lib/pro-core';
import { JOIN_NAMES, MOVE_NAMES, ROLE_NAMES, segLen, type Asset, type Seg } from '@/lib/director';
import { clock as mmss } from '@/lib/library';
import { thumbUrl } from '@/lib/reelTimeline';
import { PhotoPicker } from './PhotoPicker';
import { STORY_STYLES, asksForMusic, type StoryDesk } from './useStory';

const field = 'rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-slate-100 placeholder:text-slate-500';
const btn = 'flex items-center gap-1.5 rounded-md bg-slate-800 px-3 py-1.5 font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-50';
const main = 'flex items-center justify-center gap-2 rounded-md bg-pink-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-pink-500 disabled:opacity-60';
const icon = 'rounded p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white disabled:opacity-30';

/* eslint-disable @next/next/no-img-element -- local pictures */
function Thumb({ a, slide, className }: { a?: Asset; slide: (id: string) => React.ReactNode; className: string }) {
  if (!a) return <span className={`${className} bg-slate-800`} />;
  if (a.piece) return <span className={`${className} flex items-center justify-center overflow-hidden bg-slate-800`}>{slide(a.piece)}</span>;
  return <img src={thumbUrl(a.ref!, a.kind === 'shot' ? (a.start! + a.end!) / 2 : 0)} alt="" className={`${className} object-cover`} />;
}

/** Materials → a plan you approve → the timeline. Every part stays yours to change, also afterwards. */
export function StoryPanel({ s, talk, slide, moods, toPlan, onSeek, onEditTalk }: { s: StoryDesk; /** there is a recording of you: the pictures go around it */ talk: boolean; slide: (piece: string) => React.ReactNode; moods: string[]; /** you are asked to look at the plan: it is in view at once */ toPlan?: boolean; onSeek: (seg: Seg) => void; onEditTalk: () => void }) {
  const [finding, setFinding] = useState<{ k: number; instead?: number } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [wish, setWish] = useState('');
  const [all, setAll] = useState(false);
  const planAt = useRef<HTMLDivElement>(null);
  useEffect(() => { if (toPlan) planAt.current?.scrollIntoView({ block: 'start' }); }, [toPlan]);
  const { set, assets, off, draft } = s;
  /** music is asked for in words, but the box is off */
  const wantsMusic = !set.music && asksForMusic(set);
  const on = assets.filter(a => !off.includes(a.v)).length;
  /** when each part starts */
  const starts = (draft?.segs || []).reduce<number[]>((l, g) => [...l, l[l.length - 1] + segLen(g, draft!.assets.find(q => q.v === g.v))], [0]);
  return (
    <section className="space-y-5">
      <div className="space-y-2.5">
        <div><h4 className="text-sm font-bold text-white">1. Pictures{assets.length > 0 && ` (${on} of ${assets.length} ticked)`}</h4>
          <p className="text-slate-300">Only the ticked ones can be in the video. {all ? 'Untick what you don’t want, replace a picture, or add your own.' : 'Click one to leave it out.'}</p></div>
        <div className="flex flex-wrap gap-2">
          {assets.length > 0 && <button onClick={() => setAll(v => !v)} aria-expanded={all} className={btn}>{all ? 'Show small' : 'Show large, replace or remove'}</button>}
          <button onClick={() => void s.collect()} disabled={!!s.busy} className={btn}><RefreshCw className="h-3.5 w-3.5" /> {assets.length ? 'Get them again' : 'Get the pictures'}</button>
          <label className={`${btn} cursor-pointer`}><ImagePlus className="h-3.5 w-3.5" /> My pictures<input type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={e => { void s.upload([...(e.target.files || [])]); e.target.value = ''; }} /></label>
          {s.sources.map((q, i) => <button key={q.label + i} onClick={() => setFinding({ k: i })} disabled={!!s.busy} className={btn}><Search className="h-3.5 w-3.5" /> {s.sources.length === 1 ? 'Search pictures' : q.label}</button>)}
        </div>
        {assets.length > 0 && !all && <div className="flex gap-1.5 overflow-x-auto pb-1">{assets.map(a => { const yes = !off.includes(a.v); return (
          <button key={a.v} role="checkbox" aria-checked={yes} aria-label={a.label} title={a.what || a.label} onClick={() => s.toggle(a.v)} className={`relative shrink-0 overflow-hidden rounded border-2 ${yes ? 'border-pink-600' : 'border-slate-800 opacity-40'}`}><Thumb a={a} slide={slide} className="block h-16 w-12" /></button>); })}</div>}
        {assets.length > 0 && all && <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(128px, 1fr))' }}>
          {assets.map(a => { const yes = !off.includes(a.v); return (
            <div key={a.v} className={`overflow-hidden rounded-md border ${yes ? 'border-pink-600' : 'border-slate-800 opacity-50'}`}>
              <button role="checkbox" aria-checked={yes} aria-label={a.label} onClick={() => s.toggle(a.v)} className="relative block w-full"><Thumb a={a} slide={slide} className="block h-24 w-full" /><span className={`absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded border ${yes ? 'border-pink-500 bg-pink-600 text-white' : 'border-slate-400 bg-black/60'}`}>{yes && <Check className="h-3 w-3" />}</span></button>
              <div className="flex items-start gap-1 bg-slate-950/70 px-1.5 py-1"><span className="min-w-0 flex-1 text-[11px]"><span className="block truncate text-slate-100" title={a.what || a.label}>{a.what || a.label}</span><span className="block truncate text-slate-400">{a.kind === 'shot' ? `${a.max.toFixed(1)} s, ` : ''}{a.from}</span></span>
                {a.kind === 'picture' && s.sources.length > 0 && <button onClick={() => setFinding({ k: 0, instead: a.v })} title="Another picture instead" aria-label="Another picture instead" className="p-0.5 text-slate-400 hover:text-white"><Replace className="h-3.5 w-3.5" /></button>}
                <button onClick={() => s.drop(a.v)} title="Take it off this list" aria-label="Take it off this list" className="p-0.5 text-slate-400 hover:text-white"><Trash2 className="h-3.5 w-3.5" /></button></div>
            </div>); })}
        </div>}
        <p className="text-[11px] text-slate-400">Pictures come from TMDB and the official trailers. What you pick from a web search or upload, you need the right to use.</p>
      </div>

      {talk ? (
        <div className="space-y-2.5"><h4 className="text-sm font-bold text-white">2. Around your recording</h4>
          <p className="text-slate-300">You are in this video, so what you say leads. The ticked pictures go on the timeline, and the edit shows each one where you talk about it.</p>
          <button onClick={() => { s.forTalk(); onEditTalk(); }} disabled={!!s.busy || !assets.some(a => a.kind === 'picture' && !off.includes(a.v))} className={main}><WandSparkles className="h-4 w-4" /> Add the pictures and go to the edit</button></div>
      ) : (<>
        <div className="space-y-2.5">
          <h4 className="text-sm font-bold text-white">2. What it should be</h4>
          <label className="block space-y-1"><span><b className="text-white">Your opinion.</b> What should people hear from you? One point per line. No other opinion is added.</span>
            <textarea value={set.points} onChange={e => s.change({ points: e.target.value })} rows={3} maxLength={3000} placeholder={'The background score carries the film\nSecond half is slow\n4 out of 5'} className={`${field} w-full resize-y`} /></label>
          <label className="block space-y-1"><span><b className="text-white">How should it feel?</b> Mood, pace, how it starts or ends. The AI follows this first. (optional)</span><input value={set.wish} onChange={e => s.change({ wish: e.target.value })} maxLength={500} placeholder="Slow and sad, with a quiet ending" className={`${field} w-full`} /></label>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="flex items-center gap-1.5">Length <input type="number" min={5} max={300} value={set.secs} onChange={e => s.change({ secs: Math.max(5, Math.min(300, Number(e.target.value) || 30)) })} className={`${field} w-20`} /> s</label>
            {([['voice', 'AI voice', 'An AI voice tells the story. Leave it off to record your own under My voice'], ['music', 'Free music', 'Adds a free track that suits the mood']] as const).map(([k, l, d]) => <label key={k} title={d} className="flex items-center gap-1.5"><input type="checkbox" checked={set[k]} onChange={e => s.change({ [k]: e.target.checked })} /> {l}</label>)}
            {set.voice && <label className="flex items-center gap-1.5">Voice <select value={set.voiceId} onChange={e => s.change({ voiceId: e.target.value })} className={field}><option value="warm">Warm</option><option value="deep">Deep</option><option value="bright">Bright</option></select></label>}
          </div>
          {wantsMusic && <p className="flex flex-wrap items-center gap-2 text-amber-200">You ask for music, but Free music is off.<button onClick={() => s.change({ music: true })} className="rounded-md bg-slate-800 px-2 py-1 font-semibold text-white hover:bg-slate-700">Turn it on</button></p>}
          <details><summary className="cursor-pointer font-semibold text-slate-200 hover:text-white">More choices</summary><div className="mt-2 space-y-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="flex items-center gap-1.5">Style <select value={set.style} onChange={e => s.change({ style: e.target.value })} className={field}>{STORY_STYLES.map(x => <option key={x} value={x}>{x || 'What suits the film'}</option>)}</select></label>
            <label className="flex items-center gap-1.5">Texts in <select value={set.letters} onChange={e => s.change({ letters: e.target.value })} className={field}><option value="tanglish">Tanglish</option><option value="native">The language I write</option><option value="english">English</option></select></label>
          </div>
          <div className="space-y-1.5">
            {([['texts', 'Texts on screen', 'short lines over the pictures'], ['sounds', 'Soft sounds', 'a light sound when the picture changes'], ['noSpoilers', 'No spoilers', 'keeps the story’s surprises out']] as const).map(([k, l, d]) => <label key={k} className="flex items-center gap-1.5"><input type="checkbox" checked={set[k]} onChange={e => s.change({ [k]: e.target.checked })} /> {l}<span className="text-slate-400">: {d}</span></label>)}
          </div></div></details>
          <button onClick={() => void s.plan()} disabled={!!s.busy || !on} className={draft ? btn : main}><WandSparkles className="h-4 w-4" /> {draft ? 'Make a new plan' : `Make a plan from these ${on}`}</button>
        </div>
        {draft && (
          <div ref={planAt} className="space-y-2.5">
            <div><h4 className="text-sm font-bold text-white">3. The plan ({draft.segs.length} parts, {s.total.toFixed(0)} s)</h4>
              {draft.idea && <p className="text-slate-200">{draft.idea}</p>}
              <p className="text-slate-400">{draft.by ? `Planned by ${draft.by}. ` : ''}{s.built ? '' : 'Nothing is on the timeline until you press the button below. '}Your cover, title and ending come on top of these seconds.{moods.includes(draft.mood) && set.music ? ` Music: ${draft.mood}.` : ''}</p></div>
            <ol className="space-y-1.5">
              {draft.segs.map((g, i) => { const a = draft.assets.find(q => q.v === g.v), len = segLen(g, a), from = starts[i], at = starts[i + 1]; const more = open === g.id; return (
                <li key={g.id} className="rounded-md border border-slate-800 bg-slate-950/50">
                  <div className="flex items-start gap-2.5 p-2">
                    <Thumb a={a} slide={slide} className="block h-16 w-12 shrink-0 rounded" />
                    <button onClick={() => { setOpen(more ? null : g.id); setWish(''); onSeek(g); }} aria-expanded={more} className="min-w-0 flex-1 text-left">
                      <span className="block text-slate-400"><b className="text-white">{ROLE_NAMES[g.role] || g.role}</b> · {mmss(from)} to {mmss(at)} ({len.toFixed(1)} s){a?.kind === 'shot' && ` · trailer from ${mmss(a.start!)}`}</span>
                      {g.text && <span className="block font-semibold text-slate-100">“{g.text}”</span>}
                      {set.voice && g.say && <span className="block text-slate-300">Voice: {g.say}</span>}
                      <span className="block text-[11px] text-slate-400">{[a?.kind === 'shot' ? 'Trailer shot' : MOVE_NAMES[g.move] || g.move, JOIN_NAMES[g.join] || g.join, g.why].filter(Boolean).join(' · ')}</span></button>
                    <span className="flex shrink-0">
                      <button onClick={() => s.move(i, i - 1)} disabled={!i} aria-label="Earlier" title="Earlier" className={icon}><ArrowUp className="h-3.5 w-3.5" /></button>
                      <button onClick={() => s.move(i, i + 1)} disabled={i === draft.segs.length - 1} aria-label="Later" title="Later" className={icon}><ArrowDown className="h-3.5 w-3.5" /></button>
                      <button onClick={() => void s.redo(g.id)} disabled={!!s.busy} aria-label="Something else for this part" title="Something else for this part" className={icon}><RefreshCw className="h-3.5 w-3.5" /></button>
                      <button onClick={() => s.drop1(g.id)} disabled={draft.segs.length < 2} aria-label="Take this part out" title="Take this part out" className={icon}><Trash2 className="h-3.5 w-3.5" /></button></span>
                  </div>
                  {more && (
                    <div className="space-y-2 border-t border-slate-800 p-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="flex items-center gap-1.5">Seconds <input type="number" min={0.8} max={a?.kind === 'shot' ? a.max : 15} step={0.1} value={g.secs} onChange={e => { const v = Number(e.target.value); if (v > 0) s.seg(g.id, { secs: Math.min(a?.kind === 'shot' ? a.max : 15, v) }); }} className={`${field} w-20`} /></label>
                        {a?.kind !== 'shot' && <label className="flex items-center gap-1.5">Movement <select value={g.move} onChange={e => s.seg(g.id, { move: e.target.value })} className={field}>{Object.entries(MOVE_NAMES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>}
                        <label className="flex items-center gap-1.5">Then <select value={g.join} onChange={e => s.seg(g.id, { join: e.target.value })} className={field}><option value="cut">Plain cut</option>{TRANSITION_LIST.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
                      </div>
                      {a?.kind !== 'slide' && <input value={g.text} onChange={e => s.seg(g.id, { text: e.target.value })} maxLength={60} aria-label="Text on screen" placeholder="Text on screen (empty = none)" className={`${field} w-full`} />}
                      {set.voice && <textarea value={g.say} onChange={e => s.seg(g.id, { say: e.target.value })} rows={2} maxLength={260} aria-label="What the voice says" placeholder="What the voice says (empty = nothing)" className={`${field} w-full`} />}
                      {a?.kind !== 'slide' && <div className="flex gap-1.5 overflow-x-auto pb-1" aria-label="Another picture or shot">{assets.filter(q => q.kind !== 'slide').map(q => <button key={q.v} onClick={() => s.give(g.id, q.v)} aria-pressed={q.v === g.v} title={q.what || q.label} className={`shrink-0 overflow-hidden rounded border-2 ${q.v === g.v ? 'border-pink-500' : 'border-transparent hover:border-slate-500'}`}><Thumb a={q} slide={slide} className="block h-14 w-12" /></button>)}</div>}
                      <form onSubmit={e => { e.preventDefault(); void s.redo(g.id, wish); }} className="flex gap-2"><input value={wish} onChange={e => setWish(e.target.value)} maxLength={300} aria-label="What should be different in this part?" placeholder="What should be different in this part?" className={`${field} min-w-0 flex-1`} /><button type="submit" disabled={!!s.busy || !wish.trim()} className={btn}>Change only this part</button></form>
                    </div>)}
                </li>); })}
            </ol>
            {assets.some(a => !draft.segs.some(g => g.v === a.v)) && <details><summary className="cursor-pointer font-semibold text-slate-200 hover:text-white">Add a part</summary><div className="mt-1.5 flex gap-1.5 overflow-x-auto pb-1">{assets.filter(a => !draft.segs.some(g => g.v === a.v)).map(a => <button key={a.v} onClick={() => s.addSeg(a.v)} title={a.what || a.label} aria-label={`Add ${a.label}`} className="shrink-0 overflow-hidden rounded border border-slate-700 hover:border-slate-400"><Thumb a={a} slide={slide} className="block h-16 w-14" /></button>)}</div></details>}
            <button onClick={() => void s.build()} disabled={!!s.busy || (!!s.built && !s.changed)} className={`${main} w-full`}>{s.built ? (s.changed ? `Update the timeline (${s.changed} ${s.changed === 1 ? 'part' : 'parts'})` : 'This plan is on the timeline') : 'Looks good, put it on the timeline'}</button>
            {s.built && <p className="text-slate-400">Parts you don’t change here keep what you did to them on the timeline. One Undo takes an update back.</p>}
          </div>
        )}
      </>)}
      {s.busy && <p role="status" className="flex items-center gap-2 text-slate-200"><Loader2 className="h-3.5 w-3.5 animate-spin" /> {s.busy}</p>}
      {s.err && <p role="alert" className="rounded-md border border-amber-800/60 bg-amber-950/30 px-3 py-2 text-amber-200">{s.err}</p>}
      {s.notes.map(n => <p key={n} className="text-amber-200">{n}</p>)}
      {finding && s.sources[finding.k] && <PhotoPicker above title={s.sources[finding.k].label} load={s.sources[finding.k].load} multi={!finding.instead} onAdd={p => { void s.pick(p, finding.instead); }} onClose={() => setFinding(null)} />}
    </section>
  );
}
