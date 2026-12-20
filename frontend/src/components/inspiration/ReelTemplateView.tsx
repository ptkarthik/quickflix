'use client';
/* eslint-disable @next/next/no-img-element -- GIPHY previews */
import React, { useState } from 'react';
import { Check, ExternalLink, Loader2, Music, Plus, RefreshCw, Scissors, Sparkles, Trash2, Type, Volume2, Wand2, Zap } from 'lucide-react';
import { FORMAT_LABEL, FunMoment, ReelTemplate, captionCss, fontOf, templatesApi } from '@/lib/reelTemplates';
import { funFileUrl } from '@/lib/fun';
import { LayoutStrip, TemplateReelMaker } from './TemplateReelMaker';

const BEAT_COLOR: Record<string, string> = { hook: '#F43F5E', setup: '#6366F1', build: '#0EA5E9', twist: '#F59E0B', payoff: '#22C55E', cta: '#A855F7', other: '#64748B' };
const t1 = (s: number) => `${s.toFixed(1)}s`;
const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

/** Everything a template learnt from a viral Short — and how to use it in your own Reel. */
export function ReelTemplateView({ t, film, onChanged, onRemoved }: { t: ReelTemplate; film?: { title: string; year?: string | null }; onChanged?: (t: ReelTemplate) => void; onRemoved?: () => void }) {
  const [fun, setFun] = useState<FunMoment[] | null>(null);
  const [funBusy, setFunBusy] = useState(false);
  const [funErr, setFunErr] = useState<string | null>(null);
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState<string | null>(null);
  const [again, setAgain] = useState(false);

  const beatAt = (s: number) => t.beats.find(b => s >= b.from && s < b.to)?.name || 'other';
  const hookShots = t.shots.filter((_, i) => t.cuts[i] < 3);
  const sample = t.texts[0]?.text || 'Your caption looks like this';

  const loadFun = async () => {
    setFunBusy(true); setFunErr(null);
    try { setFun((await templatesApi.fun(t.id)).moments); } catch (e) { setFunErr((e as Error).message); } finally { setFunBusy(false); }
  };
  const addGif = async (gid: string, mood: string) => {
    setAdding(gid);
    try { await templatesApi.addGif(gid, mood || undefined); setAdded(s => new Set(s).add(gid)); } catch (e) { setFunErr((e as Error).message); } finally { setAdding(null); }
  };
  const watchAgain = async () => {
    setAgain(true);
    try { onChanged?.(await templatesApi.make({ url: t.url, title: t.title, channel: t.channel || undefined, views: t.views ?? undefined, seconds: t.duration, film: t.film || undefined }, true)); } catch (e) { setFunErr((e as Error).message); } finally { setAgain(false); }
  };

  return (
    <div className="space-y-3 text-slate-200">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded bg-pink-700/70 px-2 py-0.5 font-semibold text-white">{FORMAT_LABEL[t.format]}</span>
        <span className="text-slate-400">{t1(t.duration)} · {t.shots.length} shots · avg {avg(t.shots).toFixed(1)}s{hookShots.length ? ` · hook ${avg(hookShots).toFixed(1)}s shots` : ''}</span>
        {t.views != null && <span className="text-slate-500">{Intl.NumberFormat('en', { notation: 'compact' }).format(t.views)} views</span>}
        {t.url && <a href={t.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-indigo-300 hover:text-white">Open the Short <ExternalLink className="h-3 w-3" /></a>}
        <span className="ml-auto flex items-center gap-2">
          {t.url && <button onClick={watchAgain} disabled={again} title="Let the AI watch it again (a fresh read)" className="flex items-center gap-1 text-slate-400 hover:text-white disabled:opacity-50">{again ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />} {again ? 'Watching… (1–3 min)' : 'Watch again'}</button>}
          {onRemoved && <button onClick={async () => { if (window.confirm('Delete this template?')) { await templatesApi.remove(t.id); onRemoved(); } }} className="text-slate-500 hover:text-red-400" title="Delete template"><Trash2 className="h-3.5 w-3.5" /></button>}
        </span>
      </div>

      <TemplateReelMaker key={t.id} t={t} film={film} />

      {/* rhythm: every shot, coloured by beat; text, meme / sound and music-hit markers above */}
      <div className="space-y-1">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300"><Scissors className="h-3.5 w-3.5" /> Cut rhythm <span className="font-normal text-slate-500">— each block is one shot · ✱ meme / GIF / sound · T on-screen text · ♪ music hit</span></div>
        <div className="relative h-4">
          {t.texts.map((x, i) => <span key={`t${i}`} title={`${t1(x.at)} · ${x.text}`} className="absolute top-0 -translate-x-1/2 text-[10px] font-bold text-sky-300" style={{ left: `${(x.at / t.duration) * 100}%` }}>T</span>)}
          {t.fun.map((x, i) => <span key={`f${i}`} title={`${t1(x.at)} · ${x.kind}: ${x.what}`} className="absolute top-0 -translate-x-1/2 text-[11px] font-bold text-amber-300" style={{ left: `${(x.at / t.duration) * 100}%` }}>✱</span>)}
          {t.music.drops.map((d, i) => <span key={`m${i}`} title={`${t1(d)} · music hit`} className="absolute top-0 -translate-x-1/2 text-[10px] text-fuchsia-300" style={{ left: `${(d / t.duration) * 100}%` }}>♪</span>)}
        </div>
        <div className="flex h-7 w-full overflow-hidden rounded">
          {t.shots.map((s, i) => (
            <div key={i} title={`Shot ${i + 1}: ${t1(t.cuts[i])} – ${t1(t.cuts[i] + s)} (${t1(s)}) · ${beatAt(t.cuts[i])}`} className="border-r border-black/60" style={{ width: `${(s / t.duration) * 100}%`, background: BEAT_COLOR[beatAt(t.cuts[i])] }} />
          ))}
        </div>
        <div className="flex flex-wrap gap-2 text-[10px] text-slate-400">
          {[...new Set(t.beats.map(b => b.name))].map(n => <span key={n} className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm" style={{ background: BEAT_COLOR[n] }} />{n}</span>)}
          {t.transitions.length > 0 && <span>· transitions: {t.transitions.join(', ')}</span>}
        </div>
        {t.layout?.length ? (
          <div className="space-y-0.5 pt-1"><div className="text-[11px] font-semibold text-slate-300">Where the creator’s face is</div><LayoutStrip layout={t.layout} seconds={t.duration} /></div>
        ) : <p className="text-[10px] text-slate-500">Face layout not read yet (template made before this) — “Watch again” reads it; until then a talking-review layout is used.</p>}
        {t.pace && <p className="text-[11px] text-slate-400">{t.pace}</p>}
      </div>

      <div className="grid gap-3 md:grid-cols-[180px_1fr]">
        {/* caption style, drawn with the closest font the app has */}
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300"><Type className="h-3.5 w-3.5" /> Caption style</div>
          <div className="relative mx-auto flex aspect-[9/16] w-[180px] flex-col overflow-hidden rounded-lg bg-gradient-to-b from-slate-700 to-slate-900 p-2" style={{ justifyContent: t.captions.position === 'top' ? 'flex-start' : t.captions.position === 'middle' ? 'center' : 'flex-end', paddingBottom: t.captions.position === 'bottom' ? 40 : undefined, paddingTop: t.captions.position === 'top' ? 30 : undefined }}>
            <div style={captionCss(t.captions, 180 / 1080)}>{sample.split(' ').slice(0, Math.max(3, t.captions.wordsPerCaption || 6)).join(' ')}</div>
          </div>
          <p className="text-[10px] leading-snug text-slate-400">
            {fontOf(t.captions.font).label} (closest match) · {t.captions.case} case · {t.captions.weight} · {t.captions.position}
            {t.captions.outline ? ' · outline' : ''}{t.captions.box ? ' · on a box' : ''}{t.captions.highlight ? <> · key words <span style={{ color: t.captions.highlight }}>■</span></> : ''}
            {t.captions.wordsPerCaption ? ` · ~${t.captions.wordsPerCaption} words at a time` : ' · no on-screen text'}{t.captions.animation !== 'none' ? ` · ${t.captions.animation}` : ''}
          </p>
          {t.captions.look && <p className="text-[10px] italic text-slate-500">“{t.captions.look}”</p>}
        </div>

        <div className="space-y-3">
          <div className="rounded-lg border border-rose-900/50 bg-rose-950/10 p-2.5">
            <div className="text-[11px] font-semibold text-rose-300">Hook (first 3 s)</div>
            {t.hook.text && <p className="text-sm text-slate-100">“{t.hook.text}”</p>}
            {t.hook.pattern && <p className="text-[12px] text-slate-300">Formula: {t.hook.pattern}</p>}
          </div>
          <div>
            <div className="mb-1 text-[11px] font-semibold text-slate-300">Structure</div>
            <ul className="space-y-0.5">
              {t.beats.map((b, i) => (
                <li key={i} className="flex gap-2 text-[12px]">
                  <span className="w-20 shrink-0 tabular-nums text-slate-500">{t1(b.from)}–{t1(b.to)}</span>
                  <span className="w-14 shrink-0 font-semibold" style={{ color: BEAT_COLOR[b.name] }}>{b.name}</span>
                  <span className="text-slate-300">{b.what}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            <Music className="h-3.5 w-3.5 text-fuchsia-300" />
            <span>Music: {t.music.kind}{t.music.name ? <> — <b>{t.music.name}</b></> : ''} · {t.music.energy} energy{t.music.drops.length ? ` · hits at ${t.music.drops.map(t1).join(', ')}` : ''}</span>
          </div>
          {t.music.name && <p className="text-[10px] text-slate-500">Use the song only through Instagram’s own music library (add it in the Instagram app before posting) — songs can’t be put into the video file here.</p>}
        </div>
      </div>

      {/* memes, GIFs, sounds, effects */}
      <div className="rounded-lg border border-amber-900/50 bg-amber-950/10 p-2.5 space-y-2">
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300"><Sparkles className="h-3.5 w-3.5" /> Memes, GIFs, sounds &amp; effects ({t.fun.length})</span>
          {t.fun.length > 0 && <button onClick={loadFun} disabled={funBusy} className="ml-auto flex items-center gap-1 rounded bg-amber-700/80 px-2 py-0.5 text-[11px] text-white hover:bg-amber-600 disabled:opacity-50">{funBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wand2 className="h-3 w-3" />} {fun ? 'Find again' : 'Find matching GIFs & sounds'}</button>}
        </div>
        {!t.fun.length && <p className="text-[11px] text-slate-500">This Short uses no meme sounds, GIFs or effects.</p>}
        {funErr && <p className="text-[11px] text-amber-400">{funErr}</p>}
        <ul className="space-y-2">
          {(fun || t.fun.map(f => ({ ...f, sounds: [], clips: [], gifs: [] }) as FunMoment)).map((m, i) => (
            <li key={i} className="space-y-1">
              <div className="flex items-center gap-2 text-[12px]">
                <span className="w-12 shrink-0 tabular-nums text-slate-500">{t1(m.at)}</span>
                <span className="rounded bg-slate-800 px-1.5 text-[10px] uppercase text-slate-300">{m.kind}</span>
                <span className="text-slate-200">{m.what}</span>
                {m.mood && <span className="text-[10px] text-slate-500">{m.mood}</span>}
                {m.effect && fun && <span className="flex items-center gap-1 text-[10px] text-emerald-400"><Zap className="h-3 w-3" /> an effect — no file needed</span>}
              </div>
              {fun && (m.sounds.length > 0 || m.clips.length > 0 || m.gifs.length > 0 || m.note) && (
                <div className="ml-14 flex flex-wrap items-start gap-2">
                  {m.sounds.map(s => (
                    <span key={s.id} className="flex items-center gap-1 rounded bg-slate-800 px-1.5 py-1 text-[11px]" title={`From your Fun library (${s.source})`}>
                      <Volume2 className="h-3 w-3 text-amber-300" /> {s.name}
                      <audio src={funFileUrl(s.id)} controls preload="none" className="h-6 w-36" />
                    </span>
                  ))}
                  {m.clips.map(c => <span key={c.id} className="rounded bg-slate-800 px-1.5 py-1 text-[11px]" title="In your Fun library">🎞 {c.name}</span>)}
                  {m.gifs.map(g => (
                    <div key={g.id} className="w-24 space-y-0.5">
                      <img src={g.preview} alt={g.title} loading="lazy" className="h-16 w-24 rounded object-cover bg-black" />
                      {g.inLibrary || added.has(g.id)
                        ? <span className="flex items-center gap-0.5 text-[10px] text-emerald-400"><Check className="h-3 w-3" /> in library</span>
                        : <button onClick={() => addGif(g.id, m.mood)} disabled={adding === g.id} className="flex items-center gap-0.5 text-[10px] text-amber-300 hover:text-white disabled:opacity-50">{adding === g.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />} Add to library</button>}
                    </div>
                  ))}
                  {m.note && <p className="text-[10px] text-slate-500">{m.note}</p>}
                </div>
              )}
            </li>
          ))}
        </ul>
        {fun && <p className="text-[10px] text-slate-500">GIFs you add go into your Fun library (tagged with the moment’s mood), so “Make Reel → from my video” can drop them in. Sounds come from your own library — the original Short’s audio is never copied.</p>}
      </div>

      {(t.why.length > 0 || t.tips.length > 0) && (
        <div className="grid gap-3 md:grid-cols-2 text-[12px]">
          {t.why.length > 0 && <div><div className="mb-1 text-[11px] font-semibold text-slate-300">Why it works</div><ul className="list-disc space-y-0.5 pl-4 text-slate-300">{t.why.map((w, i) => <li key={i}>{w}</li>)}</ul></div>}
          {t.tips.length > 0 && <div><div className="mb-1 text-[11px] font-semibold text-slate-300">Tips for your Reel</div><ul className="list-disc space-y-0.5 pl-4 text-slate-300">{t.tips.map((w, i) => <li key={i}>{w}</li>)}</ul></div>}
        </div>
      )}
      <p className="rounded bg-slate-800/60 px-2 py-1.5 text-[11px] text-slate-300">
        <b>Also:</b> in any film’s <b>Make Reel</b> → <b>Trailer shots</b> → <b>Cut like a template</b> cuts a trailer to this rhythm inside the normal Reel maker (your music, title card, finale…).
      </p>
    </div>
  );
}
