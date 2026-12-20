'use client';
/* eslint-disable @next/next/no-img-element -- video pictures */
import React, { useEffect, useState } from 'react';
import { Link2, Loader2, RefreshCw, Trash2, WandSparkles } from 'lucide-react';
import { ViralReelsButton } from '@/components/inspiration/ViralReels';
import { call, errorText } from '@/lib/library';
import { EFFECT_LIST, LOOKS, MOVES, RAMPS, transitionDef } from '@/lib/pro-core';
import { TAKE, reelSteps, textDesign, type AiPiece, type EditStep, type TakePart } from '@/lib/reelAi';
import { FORMAT_LABEL, captionCss, templatesApi, tplThumb, type ReelTemplate } from '@/lib/reelTemplates';
import type { MediaItem, MediaList } from '@/lib/reelTimeline';
import { StepPick, doneText, type Idea } from './ReelAi';

const btn = 'flex items-center gap-1.5 rounded-md bg-slate-800 px-3 py-1.5 font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40';
const named = (l: Array<{ id: string; label: string }>, id: string) => l.find(x => x.id === id)?.label || id;
const counted = (l: string[]) => [...new Set(l)].map(x => { const n = l.filter(y => y === x).length; return n > 1 ? `${x} ×${n}` : x; }).join(', ');

/** What a Reel does, one line per kind of tool ('' = it doesn't). */
function found(t: ReelTemplate): Record<TakePart, string> {
  const e = t.edit;
  const mean = t.shots.length ? t.shots.reduce((a, b) => a + b, 0) / t.shots.length : 0;
  const c = t.captions;
  return {
    rhythm: t.shots.length > 1 ? `${t.shots.length} shots, a cut every ${mean.toFixed(1)} s` : '',
    joins: e?.joins.length ? counted(e.joins.map(j => transitionDef(j.type)?.label || j.type)) : t.cuts.length > 1 ? 'Hard cuts only' : '',
    look: e?.look ? named(LOOKS, e.look.id) : '',
    effects: e?.effects.length ? counted(e.effects.map(x => named(EFFECT_LIST, x.id))) : '',
    moves: e?.moves.length ? counted(e.moves.map(x => named(MOVES, x.id))) : '',
    speed: e?.speeds.length ? counted(e.speeds.map(x => (x.ramp ? named(RAMPS, x.ramp) : `${x.x}×`))) : '',
    text: t.texts.length || c.look ? `${c.look || 'Its own design'}${c.animation !== 'none' ? `, ${c.animation}` : ''}` : '',
    music: t.music.kind !== 'none' ? `${t.music.energy} energy` : '',
  };
}

/** "From a Reel": the editing of a Reel you like, read once, kept, and put on your own timeline as steps you tick. */
export function ReelFrom({ chosen, onChoose, title, year, pieces, texts, total, moods, onApply }: {
  chosen: ReelTemplate | null;
  onChoose: (t: ReelTemplate | null) => void;
  title: string;
  year?: string | null;
  pieces: AiPiece[];
  /** how many texts are on the timeline */
  texts: number;
  total: number;
  moods: string[];
  onApply: (steps: EditStep[], offers: MediaItem[], keep: boolean) => Promise<number> | number;
}) {
  const [list, setList] = useState<ReelTemplate[] | null>(null);
  const [link, setLink] = useState('');
  const [mine, setMine] = useState<MediaItem[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [skip, setSkip] = useState<Set<TakePart>>(new Set());
  const [write, setWrite] = useState(false);
  const [sounds, setSounds] = useState(false);
  const [lang, setLang] = useState('mix');
  const [idea, setIdea] = useState<Idea | null>(null);
  useEffect(() => { templatesApi.list().then(setList, e => { setErr(errorText(e)); setList([]); }); }, [chosen?.id]);

  const run = async (what: string, f: () => Promise<void>) => { setBusy(what); setErr(null); setNote(null); try { await f(); } catch (e) { setErr(errorText(e)); } finally { setBusy(null); } };
  const keep = (t: ReelTemplate) => { setList(l => [t, ...(l || []).filter(x => x.id !== t.id)]); onChoose(t); setIdea(null); };
  const readLink = () => run('link', async () => { keep(await templatesApi.make({ url: link.trim(), film: title })); setLink(''); });
  const readFile = (ref: string) => run('file', async () => { const x = mine?.find(m => m.ref === ref); const t = await templatesApi.fromFile({ ref, title: x?.name }); keep(t); if (t.note) setNote(t.note); });
  const openMine = () => run('mine', async () => { const l = await Promise.all(['phone', 'mine'].map(from => call<MediaList>(`/reel-media?from=${from}&kind=video&limit=40`))); setMine(l.flatMap(x => x.items)); });
  const t = chosen;
  const has = t ? found(t) : null;
  const show = () => run('show', async () => {
    const steps = reelSteps(t!, pieces, { total, moods, texts }, new Set(TAKE.map(x => x.id).filter(x => !skip.has(x) && has![x])));
    const offers: MediaItem[] = [];
    if (write || sounds) {
      const p = await templatesApi.plan(t!.id, { film: { title, year: year || undefined }, lang, seconds: Math.max(8, Math.round(total)) });
      if (write) {
        const d = textDesign(t!);
        p.captions.filter(c => c.start < total - 0.5).forEach(c => steps.push({ do: 'text', text: c.text, at: c.start, len: Math.max(1, Math.min(total, c.end) - c.start), ...d, value: d.value || 'pop', why: p.ai ? 'in its style, about your film' : 'from your film’s own facts' }));
        if (p.message) setNote(p.message);
      }
      if (sounds) for (const f of p.fun.filter(x => x.id && x.at < total - 0.3)) {
        const item = await call<MediaItem>('/reel-media/use', { body: { ref: `lib:${f.id}` } }).catch(() => null);
        if (item) steps.push({ do: 'over', item: offers.push(item) - 1, at: f.at, len: 2, why: f.what });
      }
      if (sounds && !offers.length) setNote('That Reel has no sounds or GIFs your Library could match.');
    }
    if (!steps.length) throw new Error('Nothing to take over: tick more, or put something on the timeline first.');
    setIdea({ idea: `The editing of “${t!.title}”, worked out for your ${pieces.length} piece${pieces.length === 1 ? '' : 's'}.`, steps, offers });
  });
  const apply = (steps: EditStep[], own: boolean) => run('apply', async () => { const n = await onApply(steps, idea!.offers, own); setIdea(null); setNote(doneText(n, steps.length)); });

  return (
    <div className="space-y-4 text-xs text-slate-300">
      <section className="space-y-2">
        <p className="text-slate-400">Pick a Reel you like. Its editing is read once and saved here: cuts, transitions, colours, effects, camera moves, speed and text design. Then use it on your own timeline.</p>
        <div className="flex flex-wrap items-center gap-2">
          <ViralReelsButton title={title} year={year} onUse={keep} label="Find a viral Reel" className="flex items-center gap-1.5 rounded-md bg-gradient-to-r from-orange-600 to-pink-600 px-3 py-1.5 font-semibold text-white hover:opacity-90" />
          <form onSubmit={e => { e.preventDefault(); readLink(); }} className="flex items-center gap-1">
            <input value={link} onChange={e => setLink(e.target.value)} placeholder="Paste a YouTube Shorts link" aria-label="YouTube link" className="h-8 w-56 rounded-md border border-slate-700 bg-slate-950 px-2" />
            <button disabled={!!busy || !link.trim()} className={btn}>{busy === 'link' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />} Read it</button>
          </form>
          {mine === null ? <button onClick={openMine} disabled={!!busy} className={btn}>Use a video I have</button>
            : <select value="" disabled={!!busy} onChange={e => readFile(e.target.value)} aria-label="Read the editing of my video" className="h-8 max-w-64 rounded-md border border-slate-700 bg-slate-950 px-2"><option value="">{mine.length ? 'Choose the video…' : 'No videos yet: add one under Clips'}</option>{mine.map(m => <option key={m.ref} value={m.ref}>{m.name}</option>)}</select>}
        </div>
        {(busy === 'link' || busy === 'file') && <p role="status" className="flex items-center gap-1.5 text-amber-300"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Watching it, shot by shot. This takes 1 to 6 minutes, once per Reel. You can keep editing: it’s saved here when it’s done.</p>}
        <p className="text-slate-500">Instagram links can’t be opened by the app. Save the Reel on your phone, send it here (Clips), then “Use a video I have”.</p>
      </section>
      {err && <p role="alert" className="rounded-md border border-amber-800/60 bg-amber-950/30 px-3 py-2 text-amber-200">{err}</p>}
      {note && <p role="status" className="rounded-md border border-emerald-900/60 bg-emerald-950/30 px-3 py-2 text-emerald-200">{note}</p>}
      {list && list.length > 0 && (
        <section className="space-y-1.5">
          <div className="font-semibold text-slate-200">Saved Reels</div>
          <div className="flex gap-2 overflow-x-auto pb-2">
            {list.map(x => (
              <button key={x.id} onClick={() => { onChoose(x); setIdea(null); setNote(null); }} aria-pressed={t?.id === x.id} className={`flex w-52 shrink-0 gap-2 rounded-md border p-1.5 text-left ${t?.id === x.id ? 'border-pink-500 bg-pink-600/15' : 'border-slate-700 bg-slate-950/40 hover:border-slate-500'}`}>
                <img src={tplThumb(x)} alt="" loading="lazy" className="h-14 w-9 shrink-0 rounded bg-black object-cover" />
                <span className="min-w-0"><span className="line-clamp-2 font-medium text-slate-100">{x.title}</span><span className="block text-slate-500">{FORMAT_LABEL[x.format]} · {x.shots.length} shots</span></span>
              </button>
            ))}
          </div>
        </section>
      )}
      {list && !list.length && !busy && <p className="text-slate-500">No Reels saved yet.</p>}
      {t && has && (
        <section className="grid gap-4 rounded-md border border-slate-700 p-3 md:grid-cols-[1fr_130px]">
          <div className="space-y-3">
            <div className="flex items-start gap-2"><b className="flex-1 text-sm text-white">{t.title}</b>
              {t.url && <button onClick={() => run('again', async () => keep(await templatesApi.make({ url: t.url, title: t.title, film: t.film || undefined }, true)))} disabled={!!busy} title="Let the AI watch it again (1 to 6 minutes)" className="flex items-center gap-1 text-slate-400 hover:text-white disabled:opacity-40"><RefreshCw className={`h-3.5 w-3.5 ${busy === 'again' ? 'animate-spin' : ''}`} /> {busy === 'again' ? 'Watching…' : 'Watch again'}</button>}
              <button onClick={() => { if (window.confirm('Delete this saved Reel style?')) run('del', async () => { await templatesApi.remove(t.id); setList(l => (l || []).filter(x => x.id !== t.id)); onChoose(null); }); }} aria-label="Delete this style" title="Delete this style" className="text-slate-500 hover:text-red-400"><Trash2 className="h-3.5 w-3.5" /></button></div>
            {t.edit?.by === 'plain' && t.url && <p className="text-amber-200">This one was saved before editing styles were read, so only part of its editing is known. “Watch again” reads all of it.</p>}
            <div className="grid gap-1.5 sm:grid-cols-2">
              {TAKE.map(x => (
                <label key={x.id} className={`flex items-start gap-2 ${has[x.id] ? '' : 'text-slate-600'}`}><input type="checkbox" className="mt-0.5" disabled={!has[x.id]} checked={!!has[x.id] && !skip.has(x.id)} onChange={() => setSkip(s => { const n = new Set(s); if (!n.delete(x.id)) n.add(x.id); return n; })} />
                  <span><span className={has[x.id] ? 'font-semibold text-slate-100' : ''}>{x.label}</span><span className="block text-slate-400">{has[x.id] || 'None in this Reel'}</span></span></label>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-slate-800 pt-2">
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={write} onChange={e => setWrite(e.target.checked)} /> Write texts for my film in its style</label>
              {write && <select value={lang} onChange={e => setLang(e.target.value)} aria-label="Language of the texts" className="h-7 rounded-md border border-slate-700 bg-slate-950 px-1.5"><option value="mix">Tanglish</option><option value="en">English</option><option value="ta">Tamil</option></select>}
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={sounds} onChange={e => setSounds(e.target.checked)} /> Sounds and GIFs at its moments, from my Library</label>
            </div>
            {t.edit && t.edit.tricks.length > 0 && <div><div className="font-semibold text-slate-200">Clever things in it</div><ul className="list-disc space-y-0.5 pl-4">{t.edit.tricks.map(x => <li key={x}>{x}</li>)}</ul></div>}
            <button onClick={show} disabled={!!busy || !pieces.length} className="flex items-center gap-1.5 rounded-md bg-pink-600 px-3 py-1.5 font-semibold text-white hover:bg-pink-500 disabled:opacity-40">{busy === 'show' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <WandSparkles className="h-3.5 w-3.5" />} Show the changes for my Reel</button>
          </div>
          <div className="relative flex aspect-[9/16] w-[130px] flex-col overflow-hidden rounded-md bg-black p-2" style={{ justifyContent: { top: 'flex-start', middle: 'center', bottom: 'flex-end' }[t.captions.position] }}>
            <img src={tplThumb(t)} alt="" className="absolute inset-0 h-full w-full object-cover opacity-50" /><div className="relative" style={captionCss(t.captions, 130 / 1080)}>Your text</div>
          </div>
        </section>
      )}
      {idea && <StepPick key={`${idea.steps.length}${idea.idea}`} idea={idea} pieces={pieces} busy={!!busy} onApply={apply} onClose={() => setIdea(null)} />}
    </div>
  );
}
