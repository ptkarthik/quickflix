'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Loader2, Play, Scissors, Search, Smartphone, Square, Trash2, Upload, X } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { uploadLabel, uploadWithProgress } from '@/lib/upload';
import { FunCatalog, FunItem, GiphyHit, MOODS, funFileUrl, isOwn, startFunDownload } from '@/lib/fun';
import { PhonePack, call, downloadUrl, errorText } from '@/lib/library';
import { ScanDialog } from '@/components/library/ScanDialog';
import { ClipExport } from './ClipExport';

interface DropJob { id: string; name: string; state: 'waiting' | 'running' | 'done' | 'error'; step: string; done: number; total: number; added: number; error?: string }
interface DropStatus { busy: boolean; jobs: DropJob[] }

const PAGE = 120;
/** category filter value: your uploads that have no mood yet (the AI doesn't use them by itself) */
const UNSORTED = '__unsorted';

/** Shows the download progress / button for the library. */
export function FunLibraryStatus({ cat, onChanged }: { cat: FunCatalog | null; onChanged: () => void }) {
  const [err, setErr] = useState<string | null>(null);
  const st = cat?.status;
  const running = st?.state === 'running';
  const empty = !cat || cat.counts.sounds + cat.counts.stickers === 0;
  const notoMissing = !!cat && cat.items.some(i => i.source === 'noto' && !i.ready);
  if (!running && !empty && !notoMissing && st?.state !== 'error') return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-slate-700 bg-slate-950/60 p-2 text-[11px] text-slate-300">
      {running ? (
        <><Loader2 className="w-3.5 h-3.5 animate-spin" /> {st!.step}{st!.total ? ` · ${st!.done}/${st!.total}` : ''} — you can keep working, items appear as they arrive.</>
      ) : (
        <>
          <span>{empty ? 'The sound & sticker library isn’t on this computer yet (≈ 780 sounds + 600 animated emoji, about 5–15 min the first time).' : 'Some animated emoji aren’t downloaded yet (they’re fetched when you use them).'}</span>
          <button onClick={async () => { setErr(null); try { await startFunDownload(); onChanged(); } catch (e) { setErr((e as Error).message); } }}
            className="flex items-center gap-1 rounded bg-indigo-600 hover:bg-indigo-700 px-2 py-1 font-semibold text-white">
            <Download className="w-3 h-3" /> {empty ? 'Download library' : 'Download the rest'}
          </button>
          {st?.state === 'error' && <span className="text-amber-400">Last try failed: {st.error}</span>}
          {err && <span className="text-amber-400">{err}</span>}
        </>
      )}
    </div>
  );
}

/**
 * Browse the library: sounds (▶ to listen) or animated stickers (hover to play), search, categories, add your own.
 * Picking an item calls onPick.
 */
export function FunLibrary({ cat, kind, onPick = () => undefined, onClose = () => undefined, onChanged, page = false, onCut }: {
  cat: FunCatalog | null;
  kind: 'sound' | 'sticker' | 'clip';
  onPick?: (it: FunItem) => void;
  onClose?: () => void;
  onChanged: () => void;
  /** the Library page (menu): shown in the page, not as a pop-up; browsing + managing only, nothing to "use" */
  page?: boolean;
  /** Library page: open a video / sound in the cutter */
  onCut?: (id: string) => void;
}) {
  const [tab, setTab] = useState<'sound' | 'sticker' | 'clip' | 'giphy'>(kind);
  const [gq, setGq] = useState('');
  const [gkind, setGkind] = useState<'gifs' | 'stickers'>('gifs');
  const [hits, setHits] = useState<GiphyHit[] | null>(null);
  const [q, setQ] = useState('');
  const [c, setC] = useState('');
  /** only your own uploads (and GIFs you added) */
  const [mineOnly, setMineOnly] = useState(page);
  const [limit, setLimit] = useState(PAGE);
  const [playing, setPlaying] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => { audio.current?.pause(); }, []);

  const items = useMemo(() => (cat?.items || []).filter(i => i.kind === tab), [cat, tab]);
  const cats = useMemo(() => [...new Set(items.map(i => i.cat))].sort(), [items]);
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const own = isOwn;
    const unsorted = (i: FunItem) => own(i) && !MOODS.some(m => i.tags.includes(m.id));
    return items.filter(i => (!mineOnly || own(i)) && (!c || (c === UNSORTED ? unsorted(i) : i.cat === c)) && words.every(w => i.name.toLowerCase().includes(w) || i.tags.some(t => t.toLowerCase().includes(w))));
  }, [items, q, c, mineOnly]);

  /** Library page: what you ticked to export (kept across tabs, numbered in the order you ticked them) */
  const [picked, setPicked] = useState<string[]>([]);
  const pickedSet = useMemo(() => new Set(picked), [picked]);
  const togglePick = (id: string) => setPicked(v => (v.includes(id) ? v.filter(x => x !== id) : [...v, id]));
  const pickBox = (it: FunItem, cls = 'absolute left-1 top-1 z-[1]') => page && (
    <label className={`${cls} flex h-5 w-5 cursor-pointer items-center justify-center rounded bg-black/70 ${pickedSet.has(it.id) ? '' : 'opacity-60 group-hover:opacity-100'}`} title="Tick to export" onClick={e => e.stopPropagation()}>
      <input type="checkbox" checked={pickedSet.has(it.id)} onChange={() => togglePick(it.id)} />
    </label>
  );
  /** one item straight to the phone (QR) or as a file */
  const [pack, setPack] = useState<PhonePack | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const scan = async (id: string) => {
    setSending(id); setErr(null);
    try { setPack(await call<PhonePack>('/reels/fun/export/phone', { body: { ids: [id] } })); } catch (e) { setErr(errorText(e)); } finally { setSending(null); }
  };
  const itemTools = (it: FunItem, cls = '') => page && (
    <div className={`flex shrink-0 items-center gap-2 text-slate-400 ${cls}`}>
      <button onClick={() => scan(it.id)} disabled={!!sending} aria-label={`Scan ${it.name} to phone`} title="Scan to phone" className="text-pink-300 hover:text-white disabled:opacity-50">{sending === it.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Smartphone className="h-4 w-4" />}</button>
      <button onClick={() => downloadUrl(`/reels/fun/export/file/${encodeURIComponent(it.id)}`)} aria-label={`Download ${it.name}`} title="Download" className="hover:text-white"><Download className="h-4 w-4" /></button>
      {onCut && it.kind !== 'sticker' && <button onClick={() => onCut(it.id)} aria-label={`Cut ${it.name}`} title="Cut it into pieces" className="hover:text-white"><Scissors className="h-4 w-4" /></button>}
      {isOwn(it) && <button onClick={() => { if (window.confirm(`Delete “${it.name}” from your library? This can’t be undone.`)) void remove(it.id); }} aria-label={`Delete ${it.name}`} title="Delete" className="hover:text-white"><Trash2 className="h-4 w-4" /></button>}
    </div>
  );
  const hasClipsPicked = useMemo(() => (cat?.items || []).some(i => i.kind === 'clip' && pickedSet.has(i.id)), [cat, pickedSet]);

  const play = (id: string) => {
    audio.current?.pause();
    if (playing === id) { setPlaying(null); return; }
    const a = new Audio(funFileUrl(id));
    a.onended = () => setPlaying(p => (p === id ? null : p));
    a.play().catch(() => setPlaying(null));
    audio.current = a;
    setPlaying(id);
  };

  /** the storage: drop any files — the app works out what each one is and sorts it */
  const [drop, setDrop] = useState<DropStatus | null>(null);
  const [dragging, setDragging] = useState(false);
  const polling = useRef(false);
  const poll = async () => {
    if (polling.current) return;
    polling.current = true;
    try {
      for (;;) {
        const st = (await apiFetch('/reels/fun/drop/status', undefined, 0).then(x => x.json()).catch(() => null)) as DropStatus | null;
        if (st) { setDrop(st); onChanged(); }
        if (!st?.busy) break;
        await new Promise(res => setTimeout(res, 2000));
      }
    } finally { polling.current = false; }
  };
  useEffect(() => { void poll(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const dropFiles = async (list: File[]) => {
    if (!list.length) return;
    setErr(null);
    setUploading('Uploading…');
    try {
      const fd = new FormData();
      for (const f of list.slice(0, 50)) fd.append('file', f, f.name);
      const r = await uploadWithProgress('/reels/fun/drop', fd, (p, l, t) => setUploading(uploadLabel(p, l, t)));
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { message?: string }).message || `HTTP ${r.status}`);
      setUploading(null);
      void poll();
    } catch (e) { setUploading(null); setErr((e as Error).message === 'Failed to fetch' ? 'The app isn’t running. Open start.bat, wait until it says it’s running, then try again.' : (e as Error).message); }
  };
  const [uploading, setUploading] = useState<string | null>(null);
  const setMood = async (id: string, mood: string) => {
    await apiFetch(`/reels/fun/mine/${encodeURIComponent(id)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mood }) }, 0).catch(() => null);
    onChanged();
  };
  const moodOf = (it: FunItem) => MOODS.find(m => it.tags.includes(m.id))?.id || '';
  const mine = isOwn;
  const moodSelect = (it: FunItem) => (
    <select value={moodOf(it)} onChange={e => setMood(it.id, e.target.value)} title="The AI uses this for moments with this mood (before the built-in ones)"
      className="max-w-full rounded border border-slate-700 bg-slate-950 px-1 py-0.5 text-[9px] text-slate-300">
      <option value="">AI: don’t use</option>
      {MOODS.map(m => <option key={m.id} value={m.id}>AI: {m.label}</option>)}
    </select>
  );

  const searchGiphy = async (q = gq, k = gkind) => {
    setBusy(true); setErr(null);
    try {
      const r = await apiFetch(`/reels/fun/giphy?kind=${k}&q=${encodeURIComponent(q)}`, undefined, 0);
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error((b as { message?: string }).message || `HTTP ${r.status}`);
      setHits(b as GiphyHit[]);
    } catch (e) { setErr((e as Error).message === 'GIPHY_KEY_MISSING' ? null : (e as Error).message); setHits([]); } finally { setBusy(false); }
  };
  const addGiphy = async (h: GiphyHit) => {
    setBusy(true); setErr(null);
    try {
      const r = await apiFetch('/reels/fun/giphy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: h.id }) }, 0);
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error((b as { message?: string }).message || `HTTP ${r.status}`);
      onChanged();
      onPick(b as FunItem);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const remove = async (id: string) => {
    await apiFetch(`/reels/fun/mine/${encodeURIComponent(id)}`, { method: 'DELETE' }, 0).catch(() => null);
    onChanged();
  };

  const tabBtn = (k: 'sound' | 'sticker' | 'clip' | 'giphy', label: string) => (
    <button onClick={() => { setTab(k); setC(''); setLimit(PAGE); }}
      className={`rounded-md px-3 py-1.5 font-semibold ${tab === k ? 'bg-pink-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>{label}</button>
  );

  return (
    <div className={page ? '' : 'fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4'} onClick={page ? undefined : onClose}>
      <div className={`relative flex ${page ? 'min-h-[70vh]' : 'max-h-[88vh] max-w-4xl'} w-full flex-col rounded-xl border bg-slate-900 text-xs text-slate-200 shadow-2xl ${dragging ? 'border-sky-400' : 'border-slate-700'}`} onClick={e => e.stopPropagation()}
        onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={e => { if (e.currentTarget === e.target) setDragging(false); }}
        onDrop={e => { e.preventDefault(); setDragging(false); dropFiles([...e.dataTransfer.files]); }}>
        {dragging && <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-sky-950/80 text-base font-semibold text-sky-100">📥 Drop to add — sounds, sound packs, GIFs, meme videos, ZIPs…</div>}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 p-3">
          {page ? (
            <>
              {tabBtn('clip', 'Videos')}
              {tabBtn('sound', 'Sounds')}
              {tabBtn('sticker', 'GIFs & stickers')}
            </>
          ) : (
            <>
              {tabBtn('sticker', `😂 Stickers (${cat?.counts.stickers ?? 0})`)}
              {tabBtn('sound', `🔊 Sounds (${cat?.counts.sounds ?? 0})`)}
              {tabBtn('clip', `🎬 Meme clips (${cat?.counts.clips ?? 0})`)}
            </>
          )}
          {tabBtn('giphy', page ? 'GIPHY search' : '🎞️ GIF search')}
          <div className="relative ml-1 flex-1 min-w-40">
            <Search className="absolute left-2 top-2 w-3.5 h-3.5 text-slate-500" />
            <input autoFocus value={q} onChange={e => { setQ(e.target.value); setLimit(PAGE); }} placeholder={tab === 'sound' ? 'Search: boing, fail, drum, horn, game over…' : 'Search: laugh, skull, fire, heart, cry…'}
              className="w-full rounded-md border border-slate-700 bg-slate-950 py-1.5 pl-7 pr-2" />
          </div>
          <select value={c} onChange={e => { setC(e.target.value); setLimit(PAGE); }} className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5">
            <option value="">All groups</option>
            <option value={UNSORTED}>⚠ Not sorted yet (no mood)</option>
            {cats.map(x => <option key={x} value={x}>{x}</option>)}
          </select>
          <label className="flex items-center gap-1 text-slate-300" title="Show only what you added yourself (uploads, packs, clips, GIFs you picked)">
            <input type="checkbox" checked={mineOnly} onChange={e => { setMineOnly(e.target.checked); setLimit(PAGE); }} /> Only mine
          </label>
          <label className="flex cursor-pointer items-center gap-1 rounded-md bg-emerald-700 px-2 py-1.5 font-semibold text-white hover:bg-emerald-600"
            title="Add anything — or drag files onto this window. One sound, a file full of sounds, GIFs, pictures, a meme video, a compilation of meme clips, or a ZIP: the app works out what each is, cuts it into pieces and the AI names and sorts every piece.">
            {uploading || drop?.busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />} 📥 Add files (anything)
            <input type="file" multiple className="hidden" accept="audio/*,video/*,image/gif,image/png,image/jpeg,image/webp,.zip,application/zip"
              onChange={e => { const l = [...(e.target.files || [])]; e.target.value = ''; dropFiles(l); }} />
          </label>
          {!page && <button onClick={onClose} className="rounded p-1 text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>}
        </div>
        {(uploading || (drop && drop.jobs.length > 0)) && (
          <div className="mx-3 mt-2 max-h-32 space-y-0.5 overflow-y-auto rounded-lg border border-sky-800/60 bg-sky-950/20 px-2.5 py-1.5 text-slate-200">
            <div className="flex items-center gap-2 font-semibold">📥 Your storage {uploading && <span className="font-normal text-slate-400">{uploading}</span>}
              {drop && !drop.busy && !uploading && <button onClick={() => setDrop(null)} className="ml-auto text-slate-400 hover:text-white" title="Hide"><X className="w-3.5 h-3.5" /></button>}
            </div>
            {(drop?.jobs || []).slice().reverse().slice(0, 12).map(j => (
              <div key={j.id} className={`flex items-center gap-1.5 ${j.state === 'error' ? 'text-red-300' : j.state === 'done' ? 'text-slate-300' : 'text-slate-200'}`}>
                {j.state === 'running' ? <Loader2 className="w-3 h-3 shrink-0 animate-spin" /> : <span className="w-3 shrink-0 text-center">{j.state === 'done' ? '✓' : j.state === 'error' ? '!' : '…'}</span>}
                <span className="max-w-48 shrink-0 truncate font-medium">{j.name}</span>
                <span className="truncate text-slate-400">{j.state === 'error' ? j.error : j.step}{j.state === 'running' && j.total > 0 ? ` (${j.done}/${j.total})` : ''}</span>
              </div>
            ))}
          </div>
        )}
        {page && tab !== 'giphy' && (
          <ClipExport ids={picked} hasClips={hasClipsPicked} shown={shown.length} allShownPicked={shown.length > 0 && shown.every(i => pickedSet.has(i.id))}
            onSelectShown={() => setPicked(v => [...v, ...shown.map(i => i.id).filter(id => !v.includes(id))])} onClear={() => setPicked([])} />
        )}
        <div className="px-3 pt-2"><FunLibraryStatus cat={cat} onChanged={onChanged} /></div>
        {tab === 'sound' && cat && !cat.freesoundCount && cat.status.state !== 'running' && (
          <div className="mx-3 mt-2 rounded-lg border border-orange-800/60 bg-orange-950/20 p-2.5 text-slate-200">
            <b>🇮🇳 Real recorded Indian sounds</b> — tabla, dhol, thavil, nadaswaram, shehnai, sitar, temple bells, crowd cheers, whistles, audience laughs (about 150, free, public-domain from Freesound).{' '}
            {cat.freesound ? (
              <button onClick={async () => { setErr(null); const r = await apiFetch('/reels/fun/freesound', { method: 'POST' }, 0).catch(() => null); if (!r?.ok) setErr('Couldn’t start — is the backend running?'); onChanged(); }}
                className="ml-1 rounded bg-orange-600 px-2 py-1 font-semibold text-white hover:bg-orange-700">Get them now</button>
            ) : (
              <ol className="mt-1.5 list-decimal space-y-0.5 pl-5 text-slate-300">
                <li>Open <b>freesound.org/apiv2/apply</b> → sign up (free) → fill the short form → copy the <b>Client secret / API key</b>.</li>
                <li>Add a line to <b>backend/.env</b>: <code className="rounded bg-slate-800 px-1">FREESOUND_API_KEY=your_key</code> and restart the backend.</li>
                <li>Reopen this window and press <b>Get them now</b>.</li>
              </ol>
            )}
          </div>
        )}
        {err && <p className="px-3 pt-2 text-amber-400">{err}</p>}

        <div className="min-h-40 flex-1 overflow-y-auto p-3">
          {tab === 'giphy' && (
            <div className="space-y-3">
              {cat && !cat.giphy ? (
                <div className="rounded-lg border border-amber-800/60 bg-amber-950/20 p-3 text-slate-200">
                  <b>Reaction GIFs (the tea-sip laugh, Indian memes…) come from GIPHY — it needs a free key, 2 minutes, once:</b>
                  <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-slate-300">
                    <li>Open <b>developers.giphy.com</b> → Create an account → <b>Create an API Key</b> → choose <b>API</b>.</li>
                    <li>Copy the key into <b>backend/.env</b> as a new line: <code className="rounded bg-slate-800 px-1">GIPHY_API_KEY=your_key</code></li>
                    <li>Restart the backend, reopen this window — the search appears here.</li>
                  </ol>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <input value={gq} onChange={e => setGq(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') searchGiphy(); }} placeholder="tea laugh, Indian reaction, shocked, Vadivelu, slow clap…  (empty = trending)"
                      className="min-w-52 flex-1 rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5" />
                    <select value={gkind} onChange={e => { const k = e.target.value as 'gifs' | 'stickers'; setGkind(k); searchGiphy(gq, k); }} className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5">
                      <option value="gifs">GIFs (clips)</option>
                      <option value="stickers">Stickers (transparent)</option>
                    </select>
                    <button onClick={() => searchGiphy()} className="rounded-md bg-pink-600 px-3 py-1.5 font-semibold text-white hover:bg-pink-700">Search</button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {['Indian reaction', 'tea laugh', 'shocked', 'slow clap', 'facepalm', 'mind blown', 'crying', 'dance', 'Tamil', 'Bollywood'].map(t => (
                      <button key={t} onClick={() => { setGq(t); searchGiphy(t); }} className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] hover:bg-slate-700">{t}</button>
                    ))}
                  </div>
                  {hits === null && <p className="text-slate-500">Search, or press Search with an empty box for what’s trending now.</p>}
                  {hits?.length === 0 && !busy && <p className="text-slate-500">Nothing found.</p>}
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                    {(hits || []).map(h => (
                      <button key={h.id} onClick={() => addGiphy(h)} title={`${h.title} — click to add`} className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950 hover:border-pink-500">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={h.preview} alt={h.title} loading="lazy" className="h-24 w-full object-cover" />
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-slate-500">Powered by GIPHY. Many reaction GIFs show film / TV footage — Instagram uses the same library for its own GIF stickers, but the footage still belongs to its owners.</p>
                </>
              )}
            </div>
          )}
          {tab !== 'giphy' && tab !== 'clip' && !shown.length && <p className="text-slate-500">{mineOnly && !items.some(isOwn) ? 'Nothing of yours here yet — press 📥 Add files (or drag files onto this box).' : items.length ? 'Nothing matches.' : 'Nothing here yet — download the library first.'}</p>}
          {tab === 'clip' && !items.length && (
            <p className="text-slate-400">No meme clips yet. Press <b>📥 Add files</b> (or drag onto this window) with a meme video or a long compilation of clips — the app cuts each clip out with its sound, and the AI names it and sorts it by mood. The smart edit then cuts your clips in after your strongest lines.</p>
          )}
          {tab === 'giphy' ? null : tab === 'clip' ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {shown.slice(0, limit).map(it => (
                <div key={it.id} className="group relative">
                  {pickBox(it)}
                  <button onClick={() => (page ? togglePick(it.id) : onPick(it))} onMouseEnter={() => setHover(it.id)} onMouseLeave={() => setHover(h => (h === it.id ? null : h))}
                    title={`${it.name} — click to use · hover to preview`} className={`relative block aspect-video w-full overflow-hidden rounded-lg border bg-black hover:border-pink-500 ${pickedSet.has(it.id) ? 'border-indigo-400 ring-1 ring-indigo-400' : 'border-slate-800'}`}>
                    {hover === it.id && it.ready
                      ? <video src={funFileUrl(it.id)} autoPlay loop playsInline className="h-full w-full object-contain" />
                      // eslint-disable-next-line @next/next/no-img-element
                      : <img src={funFileUrl(it.id, true)} alt={it.name} loading="lazy" className="h-full w-full object-contain" />}
                    {it.secs ? <span className="absolute bottom-0.5 right-1 rounded bg-black/70 px-1 text-[9px]">{it.secs.toFixed(1)} s</span> : null}
                  </button>
                  <div className="truncate text-[10px] text-slate-300" title={it.name}>{it.name}</div>
                  {itemTools(it, 'my-1')}
                  {mine(it) && moodSelect(it)}
                  {!page && mine(it) && <button onClick={() => remove(it.id)} className="absolute right-0.5 top-0.5 hidden rounded bg-black/70 p-0.5 text-slate-300 group-hover:block"><Trash2 className="w-3 h-3" /></button>}
                </div>
              ))}
            </div>
          ) : tab === 'sticker' ? (
            <div className="grid grid-cols-5 gap-2 sm:grid-cols-8">
              {shown.slice(0, limit).map(it => (
                <div key={it.id} className="group relative">
                  {pickBox(it, 'absolute left-0.5 top-0.5 z-[1]')}
                  <button onClick={() => (page ? togglePick(it.id) : onPick(it))} onMouseEnter={() => setHover(it.id)} onMouseLeave={() => setHover(h => (h === it.id ? null : h))}
                    title={`${it.name} — ${it.license}`} className={`flex aspect-square w-full items-center justify-center rounded-lg border bg-slate-950 p-1.5 hover:border-pink-500 ${pickedSet.has(it.id) ? 'border-indigo-400 ring-1 ring-indigo-400' : 'border-slate-800'}`}>
                    {hover === it.id && it.ready
                      ? <video src={funFileUrl(it.id)} autoPlay loop muted playsInline className="h-full w-full object-contain" />
                      // eslint-disable-next-line @next/next/no-img-element
                      : <img src={funFileUrl(it.id, true)} alt={it.name} loading="lazy" className="h-full w-full object-contain" />}
                  </button>
                  <div className="truncate text-center text-[9px] text-slate-500">{it.name}</div>
                  {itemTools(it, 'my-1 justify-center')}
                  {mine(it) && moodSelect(it)}
                  {!page && mine(it) && <button onClick={() => remove(it.id)} className="absolute right-0.5 top-0.5 hidden rounded bg-black/70 p-0.5 text-slate-300 group-hover:block"><Trash2 className="w-3 h-3" /></button>}
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {shown.slice(0, limit).map(it => (
                <div key={it.id} className={`group flex items-center gap-2 rounded-md border bg-slate-950/60 px-2 py-1 ${pickedSet.has(it.id) ? 'border-indigo-400' : 'border-slate-800'}`}>
                  {page && <input type="checkbox" checked={pickedSet.has(it.id)} onChange={() => togglePick(it.id)} title="Tick to export" />}
                  <button onClick={() => play(it.id)} className="text-slate-300 hover:text-white" title="Listen">
                    {playing === it.id ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="truncate">{it.name}</div>
                    <div className="truncate text-[9px] text-slate-500">{it.cat} · {it.license}</div>
                  </div>
                  {mine(it) && moodSelect(it)}
                  {itemTools(it)}
                  {!page && mine(it) && <button onClick={() => remove(it.id)} className="text-slate-500 hover:text-white"><Trash2 className="w-3 h-3" /></button>}
                  {!page && <button onClick={() => { audio.current?.pause(); onPick(it); }} className="rounded bg-pink-600 px-2 py-0.5 font-semibold text-white hover:bg-pink-700">Use</button>}
                </div>
              ))}
            </div>
          )}
          {tab !== 'giphy' && shown.length > limit && <button onClick={() => setLimit(l => l + PAGE)} className="mt-3 w-full rounded-md bg-slate-800 py-1.5 hover:bg-slate-700">Show more ({shown.length - limit} left)</button>}
        </div>
        <div className="border-t border-slate-800 px-3 py-2 text-[10px] text-slate-500">
          Upload your own sounds / GIFs and the AI sorts them by mood for you. · Built-in sounds are made in this app · other sounds: Kenney.nl (CC0, free for anything) · animated emoji: Google Noto (CC BY 4.0 — the credit is added to your caption automatically).
          No meme clips from films/TV — add your own only if you have the rights.
        </div>
        {pack && <ScanDialog pack={pack} onClose={() => setPack(null)} />}
      </div>
    </div>
  );
}
