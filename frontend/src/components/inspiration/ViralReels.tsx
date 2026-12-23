'use client';
/* eslint-disable @next/next/no-img-element -- YouTube thumbnails */
import React, { useCallback, useEffect, useState } from 'react';
import { Bookmark, BookmarkCheck, ExternalLink, Eye, Flame, Heart, Camera, Lightbulb, Loader2, MessageCircle, Play, RefreshCw, Trash2, X, MonitorPlay, Wand2, LayoutTemplate } from 'lucide-react';
import { ReelTemplate, FORMAT_LABEL, templatesApi, tplThumb } from '@/lib/reelTemplates';
import { ReelTemplateView } from './ReelTemplateView';
import { apiFetch } from '@/lib/api';
import { Overlay } from '@/components/ott/Overlay';

interface ShortVideo { id: string; title: string; channel: string; publishedAt: string; thumb: string; seconds: number; views: number; likes: number | null; comments: number | null; perDay: number; short: boolean }
interface Saved { url: string; kind: 'youtube' | 'instagram'; embed: string; title?: string; note: string; addedAt: string }
type Board = Record<string, Saved[]>;

const BOARD_KEY = 'viralBoard.v1';
const readBoard = (): Board => { try { return JSON.parse(localStorage.getItem(BOARD_KEY) || '{}'); } catch { return {}; } };
const writeBoard = (b: Board) => { try { localStorage.setItem(BOARD_KEY, JSON.stringify(b)); } catch { /* only now */ } };

const compact = (n: number | null) => (n == null ? '—' : Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n));
const ago = (iso: string) => {
  const d = (Date.now() - Date.parse(iso)) / 86400_000;
  return d < 1 ? 'today' : d < 31 ? `${Math.round(d)}d ago` : d < 365 ? `${Math.round(d / 30)}mo ago` : `${(d / 365).toFixed(d < 3650 ? 1 : 0)}y ago`;
};
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** A pasted Instagram reel / post link → its embed page (Instagram's own player), or null. */
export function instagramEmbed(url: string) {
  const m = (url || '').trim().match(/^https?:\/\/(?:www\.)?instagram\.com\/(?:[\w.]+\/)?(reels?|p|tv)\/([\w-]{5,40})/i);
  if (!m) return null;
  const kind = /^p$/i.test(m[1]) ? 'p' : 'reel';
  return { embed: `https://www.instagram.com/${kind}/${m[2]}/embed/`, url: `https://www.instagram.com/${kind}/${m[2]}/` };
}
const ytFromUrl = (url: string) => (url.match(/(?:youtube\.com\/(?:shorts\/|watch\?v=)|youtu\.be\/)([\w-]{11})/) || [])[1] || null;

/**
 * Viral reels about a film, for inspiration: the most-watched YouTube Shorts (played right here), Instagram's hashtag
 * and search pages, and your own board of reels you liked — kept per film.
 */
export function ViralReels({ title, year, extra = [], onUse }: { title: string; year?: string | null; extra?: string[]; /** opened from the Reel maker: take a Reel's editing to the timeline */ onUse?: (t: ReelTemplate) => void }) {
  const filmKey = `${title}|${year || ''}`.toLowerCase();
  const [q, setQ] = useState([title, ...extra].join(' '));
  const [sort, setSort] = useState<'views' | 'perDay' | 'recent'>('views');
  const [within, setWithin] = useState<'any' | 'year' | 'month'>('any');
  const [shortsOnly, setShortsOnly] = useState(true);
  const [videos, setVideos] = useState<ShortVideo[] | null>(null);
  const [fetchedAt, setFetchedAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [noKey, setNoKey] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);
  const [ig, setIg] = useState<{ tags: Array<{ tag: string; url: string }>; search: string } | null>(null);
  const [board, setBoard] = useState<Saved[]>([]);
  const [paste, setPaste] = useState('');
  const [tab, setTab] = useState<'youtube' | 'instagram' | 'board' | 'templates'>('youtube');
  const [templates, setTemplates] = useState<ReelTemplate[]>([]);
  const [openTpl, setOpenTpl] = useState<string | null>(null);
  const [making, setMaking] = useState<Record<string, true>>({});
  useEffect(() => { templatesApi.list().then(setTemplates).catch(() => null); }, []);
  const hasTpl = (ytId: string) => templates.some(t => t.id === ytId);
  /** the AI watches the Short (1–3 min) and saves its template */
  const makeTemplate = async (v: { id: string; title?: string; channel?: string; views?: number; seconds?: number }) => {
    const had = templates.find(t => t.id === v.id);
    if (had && onUse) { onUse(had); return; }
    if (had) { setOpenTpl(v.id); setTab('templates'); return; }
    setMaking(m => ({ ...m, [v.id]: true }));
    setErr(null);
    try {
      const t = await templatesApi.make({ url: `https://www.youtube.com/shorts/${v.id}`, title: v.title, channel: v.channel, views: v.views, seconds: v.seconds, film: title });
      setTemplates(list => [t, ...list.filter(x => x.id !== t.id)]);
      setOpenTpl(t.id);
      setTab('templates');
    } catch (e) { setErr((e as Error).message); } finally { setMaking(m => { const n = { ...m }; delete n[v.id]; return n; }); }
  };
  const tplButton = (v: { id: string; title?: string; channel?: string; views?: number; seconds?: number }) => (
    <button onClick={() => makeTemplate(v)} disabled={!!making[v.id]} title={hasTpl(v.id) ? 'Open its template' : 'The AI watches this Short and learns its cuts, fonts, hook, memes and sounds (1–3 min)'}
      className={`flex w-full items-center justify-center gap-1 rounded px-1.5 py-1 text-[10px] font-semibold disabled:opacity-60 ${hasTpl(v.id) ? 'bg-emerald-800/70 text-emerald-100 hover:bg-emerald-700' : 'bg-violet-700/80 text-white hover:bg-violet-600'}`}>
      {making[v.id] ? <><Loader2 className="h-3 w-3 animate-spin" /> Watching… 1–3 min</> : hasTpl(v.id) ? <><LayoutTemplate className="h-3 w-3" /> {onUse ? 'Ready: use its editing' : 'Template ready'}</> : <><Wand2 className="h-3 w-3" /> {onUse ? 'Read its editing' : 'Make template'}</>}
    </button>
  );

  // eslint-disable-next-line react-hooks/set-state-in-effect -- your saved board for this film (browser storage)
  useEffect(() => { setBoard(readBoard()[filmKey] || []); }, [filmKey]);
  const saveBoard = (list: Saved[]) => { setBoard(list); const b = readBoard(); b[filmKey] = list; writeBoard(b); };
  const isSaved = (url: string) => board.some(s => s.url === url);
  const toggleSave = (s: Omit<Saved, 'note' | 'addedAt'>) => saveBoard(isSaved(s.url) ? board.filter(x => x.url !== s.url) : [{ ...s, note: '', addedAt: new Date().toISOString() }, ...board]);

  const search = useCallback(async (refresh = false) => {
    setBusy(true);
    setErr(null);
    try {
      const p = new URLSearchParams({ q, sort, within, shortsOnly: String(shortsOnly), ...(refresh ? { refresh: '1' } : {}) });
      const r = await apiFetch(`/inspiration/shorts?${p}`, undefined, 0);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        if (j.message === 'NO_KEY') { setNoKey(true); setVideos(null); return; }
        throw new Error(j.message || `Failed (${r.status})`);
      }
      setNoKey(false);
      setVideos(j.videos);
      setFetchedAt(j.fetchedAt);
    } catch (e) {
      setErr((e as Error).message === 'Failed to fetch' ? 'The app isn’t running. Open start.bat, wait until it says it’s running, then try again.' : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }, [q, sort, within, shortsOnly]);

  useEffect(() => {
    // first look: the film's most-watched Shorts + its Instagram links
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load once for this film
    search();
    apiFetch(`/inspiration/instagram?${new URLSearchParams({ title, extra: extra.join(',') })}`).then(r => r.json()).then(setIg).catch(() => null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per film
  }, [filmKey]);

  const addPasted = () => {
    const u = paste.trim();
    const i = instagramEmbed(u);
    const y = ytFromUrl(u);
    if (i) toggleSave({ url: i.url, kind: 'instagram', embed: i.embed });
    else if (y) toggleSave({ url: `https://www.youtube.com/shorts/${y}`, kind: 'youtube', embed: y });
    else { setErr('Paste an Instagram reel / post link or a YouTube link.'); return; }
    setErr(null);
    setPaste('');
    setTab('board');
  };

  const sel = 'rounded-md bg-slate-950 border border-slate-700 px-2 py-1 text-xs';
  const tabBtn = (id: typeof tab, label: React.ReactNode) => (
    <button onClick={() => setTab(id)} className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${tab === id ? 'bg-slate-200 text-slate-900' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>{label}</button>
  );

  return (
    <div className="space-y-3 text-slate-200">
      <div className="flex flex-wrap items-center gap-2">
        {tabBtn('youtube', <><MonitorPlay className="h-3.5 w-3.5" /> YouTube Shorts</>)}
        {tabBtn('instagram', <><Camera className="h-3.5 w-3.5" /> Instagram</>)}
        {tabBtn('board', <><Bookmark className="h-3.5 w-3.5" /> My board ({board.length})</>)}
        {tabBtn('templates', <><LayoutTemplate className="h-3.5 w-3.5" /> My templates ({templates.length})</>)}
        <form onSubmit={e => { e.preventDefault(); addPasted(); }} className="ml-auto flex items-center gap-1">
          <input value={paste} onChange={e => setPaste(e.target.value)} placeholder="Paste a reel link you liked (Instagram / YouTube)" className={`${sel} w-80`} />
          <button className="rounded-md bg-pink-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-pink-700">Save</button>
        </form>
      </div>
      {err && <p className="text-xs text-amber-300">{err}</p>}

      {tab === 'youtube' && (
        <div className="space-y-3">
          <form onSubmit={e => { e.preventDefault(); search(); }} className="flex flex-wrap items-center gap-2 text-xs">
            <input value={q} onChange={e => setQ(e.target.value)} className={`${sel} w-72`} title="Add a character, a scene or 'edit' / 'review' to narrow it" />
            <select value={sort} onChange={e => setSort(e.target.value as typeof sort)} className={sel} title="Order">
              <option value="views">Most viewed</option>
              <option value="perDay">Fastest spreading (views a day)</option>
              <option value="recent">Newest</option>
            </select>
            <select value={within} onChange={e => setWithin(e.target.value as typeof within)} className={sel} title="Posted">
              <option value="any">Any time</option>
              <option value="year">This year</option>
              <option value="month">This month</option>
            </select>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={shortsOnly} onChange={e => setShortsOnly(e.target.checked)} /> Shorts only (≤ 3 min)</label>
            <button disabled={busy} className="flex items-center gap-1 rounded-md bg-indigo-600 px-3 py-1 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Flame className="h-3.5 w-3.5" />} Find</button>
            {fetchedAt && <button type="button" disabled={busy} onClick={() => search(true)} title={`Saved ${ago(fetchedAt)} — fetch fresh numbers (uses YouTube quota)`} className="flex items-center gap-1 text-slate-400 hover:text-white"><RefreshCw className="h-3 w-3" /> {ago(fetchedAt)}</button>}
          </form>
          {noKey ? (
            <div className="space-y-1.5 rounded-lg border border-amber-700/50 bg-amber-950/30 p-3 text-xs text-amber-100">
              <p className="font-semibold">Add a free YouTube key to list Shorts here (one-time, ~2 minutes):</p>
              <ol className="list-decimal space-y-0.5 pl-5 text-amber-100/90">
                <li>console.cloud.google.com → create a project → “APIs &amp; Services” → enable <b>YouTube Data API v3</b>.</li>
                <li>Credentials → Create credentials → <b>API key</b>.</li>
                <li>Add it to <code>backend/.env</code> as <code>YT_API_KEY=…</code> and restart the backend.</li>
              </ol>
              <p className="text-amber-200/80">Free: 10,000 units a day ≈ 99 searches (each search is saved for a day). Meanwhile: <a className="underline" href={`https://www.youtube.com/results?search_query=${encodeURIComponent(q + ' #shorts')}&sp=EgIYAQ%253D%253D`} target="_blank" rel="noreferrer">search Shorts on YouTube</a>.</p>
            </div>
          ) : videos && videos.length === 0 ? (
            <p className="text-xs text-slate-400">No Shorts found — try fewer words, “Any time”, or untick “Shorts only”.</p>
          ) : videos && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 2xl:grid-cols-6">
              {videos.map((v, i) => {
                const url = v.short ? `https://www.youtube.com/shorts/${v.id}` : `https://www.youtube.com/watch?v=${v.id}`;
                return (
                  <div key={v.id} className="overflow-hidden rounded-lg border border-slate-800 bg-slate-900">
                    <button onClick={() => setPlaying(v.id)} className="group relative block aspect-[9/16] w-full bg-black" title="Play here">
                      <img src={v.thumb} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-90 group-hover:opacity-100" />
                      <span className="absolute left-1.5 top-1.5 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-bold">#{i + 1}</span>
                      <span className="absolute right-1.5 top-1.5 rounded bg-black/80 px-1.5 py-0.5 text-[10px]">{mmss(v.seconds)}</span>
                      <Play className="absolute inset-0 m-auto h-10 w-10 text-white/80 opacity-0 group-hover:opacity-100" />
                      <span className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded bg-black/80 px-1.5 py-0.5 text-[11px] font-bold text-white"><Eye className="h-3 w-3" /> {compact(v.views)}</span>
                    </button>
                    <div className="space-y-1 p-2">
                      <div className="line-clamp-2 text-[11px] font-medium leading-snug" title={v.title}>{v.title}</div>
                      <div className="truncate text-[10px] text-slate-500">{v.channel} · {ago(v.publishedAt)}</div>
                      <div className="flex items-center gap-2 text-[10px] text-slate-400">
                        <span className="flex items-center gap-0.5" title="Likes"><Heart className="h-3 w-3" /> {compact(v.likes)}</span>
                        <span className="flex items-center gap-0.5" title="Comments"><MessageCircle className="h-3 w-3" /> {compact(v.comments)}</span>
                        <span className="flex items-center gap-0.5 text-orange-300" title="Views a day since posted"><Flame className="h-3 w-3" /> {compact(v.perDay)}/d</span>
                        <button onClick={() => toggleSave({ url, kind: 'youtube', embed: v.id, title: v.title })} title={isSaved(url) ? 'On your board' : 'Save to your board'} className="ml-auto text-slate-400 hover:text-white">{isSaved(url) ? <BookmarkCheck className="h-3.5 w-3.5 text-pink-400" /> : <Bookmark className="h-3.5 w-3.5" />}</button>
                      </div>
                      {tplButton({ id: v.id, title: v.title, channel: v.channel, views: v.views, seconds: v.seconds })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {busy && !videos && <p className="flex items-center gap-2 text-xs text-slate-400"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Finding Shorts…</p>}
          <p className="text-[10px] text-slate-500"><Lightbulb className="mr-1 inline h-3 w-3" />For ideas only — watch how they hook in the first 2 seconds, the pacing and the text on screen, then make your own. Don’t re-upload other people’s videos.</p>
        </div>
      )}

      {tab === 'instagram' && (
        <div className="space-y-2 text-xs">
          <p className="text-slate-400">Instagram doesn’t let apps search other people’s Reels, so these open Instagram in your browser (signed in). Top Reels show first on a hashtag page. Found one you like? Copy its link → paste it above → it’s saved to your board with Instagram’s own player.</p>
          <div className="flex flex-wrap gap-2">
            {ig?.tags.map(t => <a key={t.tag} href={t.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 rounded-full bg-gradient-to-r from-pink-600 to-orange-500 px-3 py-1 font-semibold text-white">{t.tag} <ExternalLink className="h-3 w-3" /></a>)}
            {ig && <a href={ig.search} target="_blank" rel="noreferrer" className="flex items-center gap-1 rounded-full bg-slate-800 px-3 py-1 hover:bg-slate-700">Search “{[title, ...extra].join(' ')}” <ExternalLink className="h-3 w-3" /></a>}
          </div>
        </div>
      )}

      {tab === 'board' && (
        board.length === 0 ? <p className="text-xs text-slate-400">Nothing saved for {title} yet — bookmark a Short, or paste an Instagram reel link above.</p> : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {board.map((s, i) => (
              <div key={s.url} className="space-y-1.5 rounded-lg border border-slate-800 bg-slate-900 p-2">
                <div className="mx-auto aspect-[9/16] w-full max-w-[300px] overflow-hidden rounded bg-black">
                  {s.kind === 'instagram'
                    ? <iframe src={s.embed} title="Instagram reel" className="h-full w-full" loading="lazy" allowFullScreen />
                    : <iframe src={`https://www.youtube.com/embed/${s.embed}`} title={s.title || 'YouTube'} className="h-full w-full" loading="lazy" allow="encrypted-media; picture-in-picture" allowFullScreen />}
                </div>
                <textarea value={s.note} onChange={e => saveBoard(board.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)))} rows={2} placeholder="What works? (hook, music, text, pacing…)" className={`${sel} w-full`} />
                <div className="flex items-center gap-2 text-[11px]">
                  <a href={s.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-indigo-300 hover:text-white">Open <ExternalLink className="h-3 w-3" /></a>
                  <span className="text-slate-500">saved {ago(s.addedAt)}</span>
                  {s.kind === 'youtube' && <span className="w-32">{tplButton({ id: s.embed, title: s.title })}</span>}
                  <button onClick={() => saveBoard(board.filter(x => x.url !== s.url))} className="ml-auto text-slate-500 hover:text-red-400" title="Remove"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'templates' && (
        templates.length === 0 ? (
          <p className="text-xs text-slate-400">No templates yet — click <b>Make template</b> under any Short. The AI watches it once (1–3 min) and learns its cut rhythm, caption fonts, hook, structure, memes / GIFs / sounds and music; then you can cut your own trailer the same way.</p>
        ) : (
          <div className="grid gap-3 lg:grid-cols-[260px_1fr]">
            <ul className="space-y-1.5 lg:max-h-[70vh] lg:overflow-y-auto">
              {templates.map(t => (
                <li key={t.id}>
                  <button onClick={() => setOpenTpl(t.id)} className={`flex w-full gap-2 rounded-lg border p-1.5 text-left ${openTpl === t.id ? 'border-violet-500 bg-violet-950/40' : 'border-slate-800 bg-slate-900 hover:border-slate-600'}`}>
                    <img src={tplThumb(t)} alt="" className="h-16 w-10 shrink-0 rounded object-cover bg-black" />
                    <span className="min-w-0 space-y-0.5">
                      <span className="line-clamp-2 text-[11px] font-medium leading-snug">{t.title}</span>
                      <span className="block text-[10px] text-slate-400">{FORMAT_LABEL[t.format]} · {t.shots.length} shots · {Math.round(t.duration)}s</span>
                      {t.film && <span className="block truncate text-[10px] text-slate-500">{t.film}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="min-w-0 rounded-lg border border-slate-800 bg-slate-950/50 p-3">
              {(() => {
                const t = templates.find(x => x.id === openTpl) || templates[0];
                return <>{onUse && <button onClick={() => onUse(t)} className="mb-3 flex items-center gap-1.5 rounded-md bg-pink-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-pink-500"><Wand2 className="h-3.5 w-3.5" /> Use its editing on my timeline</button>}<ReelTemplateView key={t.id} t={t} film={{ title, year }}
                  onChanged={n => setTemplates(list => list.map(x => (x.id === n.id ? n : x)))}
                  onRemoved={() => { setTemplates(list => list.filter(x => x.id !== t.id)); setOpenTpl(null); }} /></>;
              })()}
            </div>
          </div>
        )
      )}

      {playing && (
        <Overlay onEscape={() => setPlaying(null)}>
          <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/80 p-4" onClick={() => setPlaying(null)}>
            <div className="relative h-[86vh] aspect-[9/16]" onClick={e => e.stopPropagation()}>
              <iframe src={`https://www.youtube.com/embed/${playing}?autoplay=1`} title="Short" className="h-full w-full rounded-lg" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />
              <button onClick={() => setPlaying(null)} className="absolute -right-10 top-0 rounded-full bg-slate-800 p-1.5 hover:bg-slate-700"><X className="h-4 w-4" /></button>
            </div>
          </div>
        </Overlay>
      )}
    </div>
  );
}

/** "💡 Viral reels" — opens the inspiration panel for a film over whatever you're doing. */
export function ViralReelsButton({ title, year, extra, className, onUse, label }: { title: string; year?: string | null; extra?: string[]; className?: string; onUse?: (t: ReelTemplate) => void; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} title={`Viral Shorts & Reels about ${title} — for ideas`} className={className || 'flex items-center gap-1 rounded-md bg-gradient-to-r from-orange-600 to-pink-600 px-2.5 py-1 text-xs font-semibold text-white hover:opacity-90'}>
        <Flame className="h-3.5 w-3.5" /> {label || 'Viral reels'}
      </button>
      {open && (
        <Overlay onEscape={() => setOpen(false)}>
          <div className="fixed inset-0 z-[92] flex items-start justify-center overflow-y-auto overscroll-contain bg-black/75 p-4" onClick={() => setOpen(false)}>
            <div className="w-full max-w-7xl space-y-3 rounded-xl border border-slate-700 bg-slate-900 p-4" onClick={e => e.stopPropagation()}>
              <div className="flex items-center gap-2">
                <h2 className="flex items-center gap-2 text-lg font-semibold text-white"><Flame className="h-5 w-5 text-orange-400" /> Viral reels — {title}{year ? ` (${year})` : ''}{extra?.length ? ` · ${extra.join(', ')}` : ''}</h2>
                <button onClick={() => setOpen(false)} className="ml-auto p-1 text-slate-400 hover:text-white"><X className="h-5 w-5" /></button>
              </div>
              <ViralReels title={title} year={year} extra={extra} onUse={onUse && (t => { setOpen(false); onUse(t); })} />
            </div>
          </div>
        </Overlay>
      )}
    </>
  );
}
