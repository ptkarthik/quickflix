'use client';
import React, { useState } from 'react';
import { Loader2, Sparkles, WandSparkles, X } from 'lucide-react';
import { ToolBtn } from './ReelTool';
import { call, errorText } from '@/lib/library';
import { sameFilm, type MediaItem, type MediaList } from '@/lib/reelTimeline';
import { STYLES, quickCut, stepText, styleSteps, type AiPiece, type EditStep } from '@/lib/reelAi';

const btn = 'flex items-center gap-1.5 rounded-md bg-slate-800 px-3 py-1.5 font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40';
export interface Idea { idea: string; steps: EditStep[]; offers: MediaItem[] }
/** Suggested changes to tick, then they're made. */
export function StepPick({ idea, pieces, busy, onApply, onClose }: { idea: Idea; pieces: AiPiece[]; busy: boolean; onApply: (steps: EditStep[], keep: boolean) => void; onClose: () => void }) {
  const [off, setOff] = useState<Set<number>>(() => new Set(idea.steps.flatMap((s, i) => (s.off || s.do === 'music' ? [i] : []))));
  const [keep, setKeep] = useState(true);
  const name = (id?: string) => { const i = pieces.findIndex(p => p.id === id); return i < 0 ? 'that piece' : `${i + 1}. ${pieces[i].label}`; };
  return (
    <section className="space-y-2 rounded-md border border-slate-700 p-3">
      <div className="flex items-start gap-2"><p className="flex-1 text-sm text-white">{idea.idea || 'Suggested changes'}</p><button onClick={onClose} aria-label="Close the suggestions" title="Close" className="text-slate-400 hover:text-white"><X className="h-4 w-4" /></button></div>
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={() => onApply(idea.steps.filter((_, i) => !off.has(i)), keep)} disabled={busy || off.size === idea.steps.length} className="rounded-md bg-pink-600 px-3 py-1.5 font-semibold text-white hover:bg-pink-500 disabled:opacity-40">Do the ticked ones</button>
        <button onClick={() => setOff(off.size ? new Set() : new Set(idea.steps.map((_, i) => i)))} className="text-slate-400 underline underline-offset-2 hover:text-white">{off.size ? 'Tick all' : 'Tick none'}</button>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={keep} onChange={e => setKeep(e.target.checked)} /> Keep what I set myself</label>
      </div>
      <div className="space-y-1">
        {idea.steps.map((s, i) => (
          <label key={i} className="flex items-start gap-2"><input type="checkbox" className="mt-0.5" checked={!off.has(i)} onChange={() => setOff(v => { const n = new Set(v); if (!n.delete(i)) n.add(i); return n; })} />
            <span><span className="text-slate-100">{stepText(s, name, n => idea.offers[n ?? -1]?.name || 'a video')}</span>{s.why && <span className="text-slate-400"> · {s.why}</span>}</span></label>
        ))}
      </div>
    </section>
  );
}
export const doneText = (n: number, of: number) => (n === of ? `${n} change${n === 1 ? '' : 's'} made. Change any of them on the timeline, or press Undo.` : `${n} of ${of} changes made. The rest would have changed what you set yourself, or had nothing to work on.`);

/** The AI (or a ready-made style) suggests; you tick; it lands on the timeline as normal blocks you can change. */
export function ReelAi({ title, films, pieces, texts, total, moods, onApply, hasMusic, onVoice }: {
  title: string;
  films: string[];
  pieces: AiPiece[];
  texts: Array<{ at: number; len: number; text: string }>;
  total: number;
  moods: string[];
  /** `keep` = what you set yourself stays; gives back how many steps were done */
  onApply: (steps: EditStep[], offers: MediaItem[], keep: boolean) => Promise<number | { n: number; notes: string[] }> | number;
  hasMusic?: boolean;
  /** a voice-over is made: it goes on the Sounds row at the white line */
  onVoice?: (item: MediaItem) => void;
}) {
  const [say, setSay] = useState('');
  const [voice, setVoice] = useState('warm');
  const [mood, setMood] = useState('');
  const [secs, setSecs] = useState(() => Math.max(5, Math.min(90, Math.round(total) || 30)));
  const [lang, setLang] = useState('Tamil');
  const [wish, setWish] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [idea, setIdea] = useState<Idea | null>(null);
  const [footage, setFootage] = useState<MediaItem[] | null>(null);
  const [left, setLeft] = useState<Set<string>>(new Set());

  /** videos a first cut may use: this post's trailers, then your own videos */
  const find = async () => {
    const [a, b] = await Promise.all(['trailer', 'mine'].map(from => call<MediaList>(`/reel-media?from=${from}&kind=video&limit=40`)));
    const fits = (x: MediaItem) => films.some(f => sameFilm(x.film, f));
    const list = [...a.items.filter(fits), ...b.items, ...a.items.filter(x => !fits(x))].filter(x => x.secs > 0.5).slice(0, 12);
    setFootage(list);
    // this film's own trailers when there are any; the rest is there to tick
    const off = new Set(a.items.some(fits) ? list.filter(x => !fits(x)).map(x => x.ref) : []);
    setLeft(off);
    return list.filter(x => !off.has(x.ref));
  };
  const chosen = async () => (footage ? footage.filter(x => !left.has(x.ref)) : find());
  const run = async (what: string, f: () => Promise<void>) => { setBusy(what); setErr(null); setDone(null); try { await f(); } catch (e) { setErr(errorText(e)); } finally { setBusy(null); } };
  const show = (text: string, steps: EditStep[], offers: MediaItem[] = []) => setIdea({ idea: text, steps, offers });
  const ask = (mode: 'first' | 'enhance') => run(mode, async () => {
    const offers = mode === 'first' ? await chosen() : [];
    const r = await call<{ idea: string; steps: EditStep[] }>('/reel-pro/edit', { body: { mode, wish, title, total, pieces, texts, moods, offers: offers.map(o => ({ name: o.name, secs: o.secs, best: o.clips?.slice(0, 8) })) } });
    show(r.idea, r.steps, offers);
  });
  const quick = () => run('quick', async () => {
    const offers = await chosen();
    const steps = quickCut(offers.map(o => ({ secs: o.secs, best: o.clips })));
    if (!steps.length) throw new Error('No saved videos yet. Add a trailer or your own video under Clips first.');
    show('The best moments of your videos, taking turns.', steps, offers);
  });
  const apply = (steps: EditStep[], keep: boolean) => run('apply', async () => {
    const r = await onApply(steps, idea?.offers || [], keep);
    setIdea(null);
    setDone(typeof r === 'number' ? doneText(r, steps.length) : `${doneText(r.n, steps.length)} ${r.notes.join(' ')}`);
  });
  /** one job, straight away (Undo takes it back) */
  const job = (s: EditStep, what: string) => run(what, async () => {
    const r = await onApply([s], [], true);
    setDone(typeof r === 'number' ? doneText(r, 1) : r.notes.join(' '));
  });

  return (
    <div className="max-w-3xl space-y-4 text-xs text-slate-300">
      <section className="space-y-2">
        <label htmlFor="ai-wish" className="font-semibold text-slate-200">What should the AI do?</label>
        <textarea id="ai-wish" value={wish} onChange={e => setWish(e.target.value)} rows={3} placeholder="Say it your way: “mass entry feel, slow motion when he turns, red look, big text at the start”. Leave it empty for its own idea." className="w-full rounded-md border border-slate-700 bg-slate-950 p-2 text-sm" />
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => ask('enhance')} disabled={!!busy || !pieces.length} className="flex items-center gap-1.5 rounded-md bg-pink-600 px-3 py-1.5 font-semibold text-white hover:bg-pink-500 disabled:opacity-40">{busy === 'enhance' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <WandSparkles className="h-3.5 w-3.5" />} Improve my edit</button>
          <button onClick={() => ask('first')} disabled={!!busy} className={btn}>{busy === 'first' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} Make a first cut for me</button>
          <button onClick={quick} disabled={!!busy} className={btn}>First cut without AI</button>
          <button onClick={() => run('find', async () => { await find(); })} disabled={!!busy} className="text-slate-400 underline underline-offset-2 hover:text-white">Choose the videos for a first cut</button>
        </div>
        {footage && (
          <div className="flex flex-wrap gap-x-4 gap-y-1 rounded-md border border-slate-800 p-2">
            {footage.length ? footage.map(x => <label key={x.ref} className="flex items-center gap-1.5"><input type="checkbox" checked={!left.has(x.ref)} onChange={() => setLeft(s => { const n = new Set(s); if (!n.delete(x.ref)) n.add(x.ref); return n; })} /> <span className="max-w-56 truncate">{x.name}</span></label>) : <span>No saved videos yet. Add a trailer or your own video under Clips.</span>}
          </div>
        )}
      </section>
      <section className="space-y-1.5">
        <div className="font-semibold text-slate-200">One-click jobs</div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1"><button onClick={() => job({ do: 'length', amount: secs, why: '' }, 'length')} disabled={!!busy || !pieces.length} className={btn}>{busy === 'length' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Make it</button>
            <input type="number" min={5} max={90} value={secs} onChange={e => setSecs(Math.max(5, Math.min(90, Number(e.target.value) || 30)))} aria-label="Seconds" className="w-14 rounded-md border border-slate-700 bg-slate-950 px-1.5 py-1" /> s</span>
          <span className="flex items-center gap-1"><button onClick={() => job({ do: 'subtitles', value: lang, why: '' }, 'subtitles')} disabled={!!busy || !pieces.length} className={btn}>{busy === 'subtitles' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Subtitles in</button>
            <select value={lang} onChange={e => setLang(e.target.value)} aria-label="Subtitle language" className="rounded-md border border-slate-700 bg-slate-950 px-1.5 py-1">{['Tamil', 'English', 'Hindi', 'Telugu', 'Malayalam', 'Kannada'].map(l => <option key={l}>{l}</option>)}</select></span>
          <button onClick={() => job({ do: 'beats', why: '' }, 'beats')} disabled={!!busy || !pieces.length || !hasMusic} title={hasMusic ? '' : 'Pick music first'} className={btn}>{busy === 'beats' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Cut to the beat</button>
          <button onClick={() => job({ do: 'fillers', why: '' }, 'fillers')} disabled={!!busy || !pieces.length} className={btn}>{busy === 'fillers' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Take out “um” and “ah”</button>
          <button onClick={() => job({ do: 'reframe', why: '' }, 'reframe')} disabled={!!busy || !pieces.length} title="Wide videos fill the tall frame; the frame follows the person’s face" className={btn}>{busy === 'reframe' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Fill the frame, follow the face</button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => job({ do: 'texts', value: lang, why: '' }, 'texts')} disabled={!!busy || !texts.length} title="A version of this Reel for that language: every text translated (Versions keeps the one before)" className={btn}>{busy === 'texts' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Every text in {lang}</button>
        </div>
        <p className="text-slate-500">Or ask for them above in your words: “make it 60 seconds, Tamil subtitles, cut to the beat”. Undo takes any of them back.</p>
      </section>
      {onVoice && (
        <section className="space-y-1.5">
          <label htmlFor="ai-say" className="font-semibold text-slate-200">AI voice-over</label>
          <textarea id="ai-say" value={say} onChange={e => setSay(e.target.value)} rows={2} maxLength={1500} placeholder="What the voice says, in any language: “Three thrillers for your weekend. Number three will surprise you.”" className="w-full rounded-md border border-slate-700 bg-slate-950 p-2 text-sm" />
          <div className="flex flex-wrap items-center gap-2">
            <select value={voice} onChange={e => setVoice(e.target.value)} aria-label="Voice" className="rounded-md border border-slate-700 bg-slate-950 px-1.5 py-1">{[['warm', 'Warm'], ['deep', 'Deep'], ['bright', 'Bright'], ['hype', 'Hype'], ['calm', 'Calm']].map(([v, l]) => <option key={v} value={v}>{l} voice</option>)}</select>
            <select value={mood} onChange={e => setMood(e.target.value)} aria-label="How it is said" className="rounded-md border border-slate-700 bg-slate-950 px-1.5 py-1">{[['', 'Plain'], ['excited', 'Excited'], ['dramatic and slow', 'Dramatic'], ['mysterious, in a low voice', 'Mysterious'], ['cheerful', 'Cheerful']].map(([v, l]) => <option key={l} value={v}>{l}</option>)}</select>
            <button onClick={() => run('voice', async () => { const item = await call<MediaItem & { by?: string }>('/reel-pro/speak', { body: { text: say, voice, style: mood } }); onVoice(item); setDone(`Voice-over (${item.secs.toFixed(1)} s${item.by === 'Windows' ? ', Windows voice: no AI answered' : ''}) is on the Sounds row at the white line. It’s also under My videos.`); })} disabled={!!busy || !say.trim()} className={btn}>{busy === 'voice' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} Make the voice</button>
          </div>
        </section>
      )}
      <section className="space-y-1.5">
        <div className="font-semibold text-slate-200">Ready-made styles (no AI)</div>
        <div className="flex flex-wrap gap-1.5">{STYLES.map(s => <ToolBtn key={s.id} still tool={{ name: `${s.label} style`, all: { joins: s.joins, d: s.d }, fx: { look: s.look, lookAmt: s.amt, effects: s.effects.map(([id, k]) => ({ id, k })) } }} disabled={!!busy || !pieces.length} onClick={() => { setDone(null); setErr(null); show(`${s.label}: colour, transitions, movement and music in one go.`, styleSteps(s.id, pieces, moods)); }} className={btn}>{s.label}</ToolBtn>)}</div>
      </section>
      {err && <p role="alert" className="rounded-md border border-amber-800/60 bg-amber-950/30 px-3 py-2 text-amber-200">{err}</p>}
      {done && <p role="status" className="rounded-md border border-emerald-900/60 bg-emerald-950/30 px-3 py-2 text-emerald-200">{done}</p>}
      {idea && <StepPick key={`${idea.steps.length}${idea.idea}`} idea={idea} pieces={pieces} busy={!!busy} onApply={apply} onClose={() => setIdea(null)} />}
    </div>
  );
}
