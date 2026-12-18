'use client';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Download, ExternalLink, FolderPlus, Loader2, Play, RefreshCw, Scissors, Search, Smartphone, Square, X } from 'lucide-react';
import { FindKind, FreeItem, FreeStatus, GetJob, PhonePack, call, clock, downloadUrl, errorText } from '@/lib/library';
import { ScanDialog } from './ScanDialog';

const KINDS: Array<[FindKind, string]> = [['sound', 'Sounds'], ['gif', 'GIFs'], ['video', 'Videos']];
const PAGE = 60;
/** good sites without an official way to search them from here: pick there, then add the file to the library */
const MORE: Array<[string, string, string]> = [
  ['Pixabay sound effects', 'https://pixabay.com/sound-effects/', 'Free, no credit needed'],
  ['Mixkit sound effects', 'https://mixkit.co/free-sound-effects/', 'Free, check the licence on each page'],
  ['YouTube Audio Library', 'https://studio.youtube.com/', 'YouTube Studio → Audio library'],
  ['Coverr videos', 'https://coverr.co/', 'Free stock videos'],
];
type Filters = { topic: string; use: 'free' | 'credit' | 'all'; indian: boolean; short: boolean };

/** Sounds, GIFs and videos you may reuse, collected from sites that state a licence for every file. */
export function FreeFinder({ onAdded, onCut }: { onAdded: () => void; onCut: (key: string) => Promise<void> }) {
  const [status, setStatus] = useState<FreeStatus | null>(null);
  const [kind, setKind] = useState<FindKind>('sound');
  const [f, setF] = useState<Filters>({ topic: '', use: 'credit', indian: false, short: false });
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [list, setList] = useState<{ total: number; items: FreeItem[] } | null>(null);
  const [picked, setPicked] = useState<Map<string, FreeItem>>(new Map());
  const [searching, setSearching] = useState(false);
  const [deeper, setDeeper] = useState<{ kind: FindKind; q: string; page: number } | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [job, setJob] = useState<GetJob | null>(null);
  const [pack, setPack] = useState<PhonePack | null>(null);
  const [cutting, setCutting] = useState<string | null>(null);
  const [asGif, setAsGif] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);
  const [showSites, setShowSites] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const turn = useRef(0);
  useEffect(() => () => { audio.current?.pause(); }, []);

  const loadStatus = useCallback(() => call<FreeStatus>('/library/free').then(s => { setStatus(s); return s; }), []);
  const loadList = useCallback(async () => {
    const n = ++turn.current;
    const p = new URLSearchParams({ kind, topic: f.topic, use: f.use, q, indian: f.indian ? '1' : '', short: f.short ? '1' : '', limit: String(Math.min(200, limit)) });
    try {
      const first = await call<{ total: number; items: FreeItem[] }>(`/library/free/list?${p}`);
      // more than one page of the backend (200 a time)
      while (first.items.length < Math.min(limit, first.total)) {
        p.set('offset', String(first.items.length));
        const more = await call<{ items: FreeItem[] }>(`/library/free/list?${p}`);
        if (!more.items.length) break;
        first.items.push(...more.items);
      }
      if (n === turn.current) setList(first);
    } catch (e) { if (n === turn.current) setNote({ ok: false, text: errorText(e) }); }
  }, [kind, f, q, limit]);

  // the first visit fills the list by itself
  const began = useRef(false);
  useEffect(() => {
    const t = setTimeout(async () => {
      try { const s = await loadStatus(); if (!began.current && s.total === 0 && !s.collecting.running) { began.current = true; setStatus(await call<FreeStatus>('/library/free/collect', { method: 'POST' })); } } catch (e) { setNote({ ok: false, text: errorText(e) }); }
    }, 0);
    return () => clearTimeout(t);
  }, [loadStatus]);
  useEffect(() => { const t = setTimeout(loadList, 200); return () => clearTimeout(t); }, [loadList]);
  const collecting = !!status?.collecting.running;
  useEffect(() => {
    if (!collecting) return;
    const t = setInterval(() => { void loadStatus().catch(() => null); void loadList(); }, 5000);
    return () => clearInterval(t);
  }, [collecting, loadStatus, loadList]);

  const collect = async () => { try { setStatus(await call<FreeStatus>('/library/free/collect', { method: 'POST' })); } catch (e) { setNote({ ok: false, text: errorText(e) }); } };
  const search = async () => {
    if (!q.trim()) return;
    const page = deeper && deeper.kind === kind && deeper.q === q ? deeper.page + 1 : 1;
    setSearching(true);
    setNote(null);
    setF(v => ({ ...v, topic: '' }));
    try {
      const r = await call<{ added: number; notes: string[] }>('/library/free/search', { body: { kind, q, page } });
      setDeeper({ kind, q, page });
      setNote({ ok: !r.notes.length, text: [`${r.added} new result${r.added === 1 ? '' : 's'} for “${q}”.`, ...r.notes].join(' ') });
      await Promise.all([loadList(), loadStatus()]);
    } catch (e) { setNote({ ok: false, text: errorText(e) }); } finally { setSearching(false); }
  };

  const get = async (items: FreeItem[], to: GetJob['to']) => {
    setNote(null);
    try {
      let j = await call<GetJob>('/library/free/get', { body: { keys: items.map(i => i.key), to, as: asGif && kind === 'video' ? 'gif' : undefined } });
      setJob(j);
      while (j.state === 'running') { await new Promise(r => setTimeout(r, 700)); j = await call<GetJob>(`/library/free/job/${j.id}`); setJob(j); }
      if (j.state === 'error') throw new Error(j.error || 'That didn’t work.');
      const missed = j.failed.length ? ` ${j.failed.length} couldn’t be fetched: ${j.failed.slice(0, 2).join(' · ')}` : '';
      if (to === 'phone') setPack(j.result as unknown as PhonePack);
      else if (to === 'zip') downloadUrl(`/library/free/job/${j.id}/zip`);
      else { onAdded(); void loadList(); }
      setPicked(new Map());
      setNote({ ok: !missed, text: `${to === 'library' ? `${String(j.result?.added)} added to your library.` : to === 'phone' ? 'Ready to scan.' : 'ZIP downloaded.'}${missed}` });
    } catch (e) { setNote({ ok: false, text: errorText(e) }); } finally { setJob(null); }
  };
  const cut = async (i: FreeItem) => { setCutting(i.key); setNote(null); audio.current?.pause(); try { await onCut(i.key); } catch (e) { setNote({ ok: false, text: errorText(e) }); } finally { setCutting(null); } };
  const play = (i: FreeItem) => {
    audio.current?.pause();
    if (playing === i.key) { setPlaying(null); return; }
    const a = new Audio(i.preview);
    a.onended = () => setPlaying(p => (p === i.key ? null : p));
    a.play().catch(() => { setPlaying(null); setNote({ ok: false, text: 'This browser can’t play that file here. It is converted to MP3 when you add or scan it.' }); });
    audio.current = a;
    setPlaying(i.key);
  };
  const toggle = (i: FreeItem) => setPicked(m => { const n = new Map(m); if (!n.delete(i.key)) n.set(i.key, i); return n; });
  const pickList = [...picked.values()];
  const canTake = (i: FreeItem) => i.whole || (asGif && kind === 'video');
  const topics = (status?.topics || []).filter(t => t.kind === kind);
  const credits = pickList.filter(i => i.credit).length;

  const badge = (i: FreeItem) => (
    <span title={i.use === 'free' ? 'No credit needed' : i.use === 'credit' ? `Put this in your caption: ${i.credit}` : `Put this in your caption: ${i.credit}. Your post must carry the same licence.`}
      className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold ${i.use === 'free' ? 'bg-emerald-900/70 text-emerald-200' : i.use === 'credit' ? 'bg-sky-900/70 text-sky-200' : 'bg-amber-900/70 text-amber-200'}`}>
      {i.use === 'free' ? 'No credit needed' : i.use === 'credit' ? 'Credit needed' : 'Credit + share-alike'}
    </span>
  );
  const actions = (i: FreeItem) => (
    <div className="flex shrink-0 items-center gap-1.5 text-slate-300">
      {canTake(i) && <button onClick={() => get([i], 'phone')} disabled={!!job} aria-label={`Scan ${i.title} to phone`} title="Scan to phone" className="text-pink-300 hover:text-white disabled:opacity-40"><Smartphone className="h-4 w-4" /></button>}
      {canTake(i) && (i.have ? <Check className="h-4 w-4 text-emerald-400" aria-label="In your library" /> : <button onClick={() => get([i], 'library')} disabled={!!job} aria-label={`Add ${i.title} to library`} title="Add to library" className="text-emerald-300 hover:text-white disabled:opacity-40"><FolderPlus className="h-4 w-4" /></button>)}
      {i.kind !== 'gif' && <button onClick={() => cut(i)} disabled={!!cutting || !!job} aria-label={`Cut ${i.title}`} title="Cut it into pieces" className="hover:text-white disabled:opacity-40">{cutting === i.key ? <Loader2 className="h-4 w-4 animate-spin" /> : <Scissors className="h-4 w-4" />}</button>}
      <a href={i.page} target="_blank" rel="noreferrer" aria-label={`Source and licence of ${i.title}`} title="Source and licence" className="hover:text-white"><ExternalLink className="h-4 w-4" /></a>
    </div>
  );
  const resting = (status?.sources || []).filter(s => s.resting && s.kinds.includes(kind));
  const offSites = (status?.sources || []).filter(s => !s.on).length;

  return (
    <div className="space-y-3 text-sm text-slate-200">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1">
          {KINDS.map(([k, l]) => <button key={k} aria-pressed={kind === k} onClick={() => { setKind(k); setF(v => ({ ...v, topic: '' })); setLimit(PAGE); setPicked(new Map()); setList(null); }} className={`rounded-md px-3 py-1.5 font-semibold ${kind === k ? 'bg-emerald-700 text-white' : 'bg-slate-800 hover:bg-slate-700'}`}>{l} <span className="font-normal opacity-80">{status?.counts[k] ?? ''}</span></button>)}
        </div>
        <form onSubmit={e => { e.preventDefault(); void search(); }} className="flex flex-1 basis-80 gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-500" />
            <input value={q} onChange={e => { setQ(e.target.value); setLimit(PAGE); }} placeholder={kind === 'sound' ? 'funny laugh, dhol, goat, boing' : kind === 'gif' ? 'funny cat, dance, cricket' : 'Holi, street food, monkey'} aria-label="Search free media" className="w-full rounded-md border border-slate-700 bg-slate-950 py-2 pl-8 pr-2" />
          </div>
          <button type="submit" disabled={!q.trim() || searching} className="flex items-center gap-1.5 rounded-md bg-emerald-700 px-3 font-semibold text-white hover:bg-emerald-600 disabled:opacity-50">{searching && <Loader2 className="h-4 w-4 animate-spin" />}{deeper && deeper.kind === kind && deeper.q === q ? 'Search for more' : 'Search the sites'}</button>
        </form>
      </div>

      <div className="flex flex-wrap gap-1.5 text-xs">
        <button aria-pressed={!f.topic} onClick={() => setF(v => ({ ...v, topic: '' }))} className={`rounded-full px-3 py-1 ${!f.topic ? 'bg-slate-200 font-semibold text-slate-900' : 'bg-slate-800 hover:bg-slate-700'}`}>All</button>
        {topics.map(t => <button key={t.id} aria-pressed={f.topic === t.id} onClick={() => { setF(v => ({ ...v, topic: v.topic === t.id ? '' : t.id })); setQ(''); setLimit(PAGE); }} className={`rounded-full px-3 py-1 ${f.topic === t.id ? 'bg-slate-200 font-semibold text-slate-900' : 'bg-slate-800 hover:bg-slate-700'}`}>{t.label} <span className="opacity-70">{t.count}</span></button>)}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-300">
        <label className="flex items-center gap-1.5">Show
          <select value={f.use} onChange={e => setF(v => ({ ...v, use: e.target.value as Filters['use'] }))} className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1">
            <option value="free">only “no credit needed”</option>
            <option value="credit">also “credit needed”</option>
            <option value="all">everything, share-alike too</option>
          </select>
        </label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={f.indian} onChange={e => setF(v => ({ ...v, indian: e.target.checked }))} /> Indian only</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={f.short} onChange={e => setF(v => ({ ...v, short: e.target.checked }))} /> Short only ({kind === 'sound' ? '15 s' : kind === 'gif' ? '5 s' : '1 min'})</label>
        {kind === 'video' && <label className="flex items-center gap-1.5" title="Takes the first 6 seconds. To choose the moment, use the scissors."><input type="checkbox" checked={asGif} onChange={e => setAsGif(e.target.checked)} /> Take as GIF</label>}
        <button onClick={() => setShowSites(v => !v)} aria-expanded={showSites} className="ml-auto text-slate-300 underline-offset-2 hover:underline">Sites{offSites ? ` (${offSites} more can be switched on)` : ''}</button>
        {!collecting && !!status?.left && <button onClick={collect} className="flex items-center gap-1 rounded-md bg-slate-800 px-2 py-1 hover:bg-slate-700"><RefreshCw className="h-3 w-3" /> Collect more ({status.left} searches left)</button>}
      </div>

      {showSites && status && <Sites status={status} />}
      {collecting && <p role="status" className="flex items-center gap-2 text-xs text-sky-300"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Collecting: {status!.collecting.done} of {status!.collecting.total} searches, {status!.collecting.added} files found. New ones appear below.</p>}
      {resting.map(s => <p key={s.id} className="text-xs text-slate-400">{s.resting!.why}. It continues after {new Date(s.resting!.until).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}.</p>)}
      {note && <p role="status" className={note.ok ? 'text-emerald-300' : 'text-amber-300'}>{note.text}</p>}

      {!list ? <p className="flex items-center gap-2 py-8 text-slate-400"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>
        : !list.items.length ? <p className="py-8 text-slate-400">{collecting ? 'Nothing here yet. The first files are on their way.' : q ? <>Nothing in the list for “{q}”. Press <b>Search the sites</b> to look for it.</> : 'Nothing matches these filters.'}</p>
          : kind === 'sound' ? (
            <div className="grid grid-cols-1 gap-1.5 2xl:grid-cols-2">
              {list.items.map(i => (
                <div key={i.key} className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 ${picked.has(i.key) ? 'border-emerald-500 bg-emerald-950/30' : 'border-slate-800 bg-slate-900/60'}`}>
                  <input type="checkbox" checked={picked.has(i.key)} onChange={() => toggle(i)} aria-label={`Pick ${i.title}`} />
                  <button onClick={() => play(i)} aria-label={playing === i.key ? 'Stop' : `Play ${i.title}`} className="rounded-full bg-slate-800 p-1.5 hover:bg-slate-700">{playing === i.key ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}</button>
                  <div className="min-w-0 flex-1">
                    <div className="truncate" title={i.title}>{i.title}</div>
                    <div className="truncate text-xs text-slate-400">{clock(i.secs, i.secs < 60)} · {i.creator}</div>
                  </div>
                  {badge(i)}{actions(i)}
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-4">
              {list.items.map(i => (
                <div key={i.key} className={`overflow-hidden rounded-lg border ${picked.has(i.key) ? 'border-emerald-500' : 'border-slate-800'} bg-slate-900/60`}>
                  <div className="relative aspect-video bg-black">
                    {kind === 'video' && playing === i.key
                      ? <video src={i.preview} autoPlay controls playsInline className="h-full w-full object-contain" />
                      // eslint-disable-next-line @next/next/no-img-element
                      : <img src={kind === 'gif' && i.source === 'commons' ? i.preview : i.thumb || i.preview} alt="" loading="lazy" className="h-full w-full object-contain" />}
                    {kind === 'video' && playing !== i.key && <button onClick={() => { audio.current?.pause(); setPlaying(i.key); }} aria-label={`Play ${i.title}`} className="absolute inset-0 flex items-center justify-center"><Play className="h-9 w-9 rounded-full bg-black/60 p-2 text-white" /></button>}
                    <label className="absolute left-1.5 top-1.5 flex h-6 w-6 cursor-pointer items-center justify-center rounded bg-black/70"><input type="checkbox" checked={picked.has(i.key)} onChange={() => toggle(i)} aria-label={`Pick ${i.title}`} /></label>
                    {playing !== i.key && <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1.5 text-xs">{clock(i.secs, i.secs < 60)}</span>}
                  </div>
                  <div className="space-y-1.5 p-2">
                    <div className="truncate" title={`${i.title} — ${i.creator}`}>{i.title}</div>
                    <div className="flex flex-wrap items-center justify-between gap-1.5">{badge(i)}{actions(i)}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
      {list && list.total > list.items.length && <button onClick={() => setLimit(l => l + PAGE)} className="w-full rounded-md bg-slate-800 py-2 hover:bg-slate-700">Show more ({list.total - list.items.length} left)</button>}

      {(pickList.length > 0 || job) && (
        <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-slate-600 bg-slate-900 p-3 shadow-2xl">
          {job ? (
            <span role="status" className="flex min-w-0 items-center gap-2"><Loader2 className="h-4 w-4 shrink-0 animate-spin" /> <span className="truncate">{job.step || 'Working…'}</span> <span className="shrink-0 text-slate-400">{job.done} of {job.total}</span></span>
          ) : (
            <>
              <b>{pickList.length} picked</b>
              {credits > 0 && <span className="text-xs text-sky-200">{credits} need{credits === 1 ? 's' : ''} a credit. The lines come with the files.</span>}
              {pickList.some(i => !canTake(i)) && <span className="text-xs text-amber-300">Videos over 3 minutes are skipped. Use the scissors for those.</span>}
              <button onClick={() => setPicked(new Map())} aria-label="Clear" className="text-slate-400 hover:text-white"><X className="h-4 w-4" /></button>
              <div className="ml-auto flex flex-wrap gap-2 font-semibold">
                <button onClick={() => get(pickList.filter(canTake), 'phone')} disabled={!pickList.some(canTake)} className="flex items-center gap-1.5 rounded-lg bg-pink-600 px-3 py-2 text-white hover:bg-pink-500 disabled:opacity-50"><Smartphone className="h-4 w-4" /> Scan to phone</button>
                <button onClick={() => get(pickList.filter(canTake), 'library')} disabled={!pickList.some(canTake)} className="flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-white hover:bg-emerald-600 disabled:opacity-50"><FolderPlus className="h-4 w-4" /> Add to library</button>
                <button onClick={() => get(pickList.filter(canTake), 'zip')} disabled={!pickList.some(canTake)} className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 hover:bg-slate-700 disabled:opacity-50"><Download className="h-4 w-4" /> Download</button>
              </div>
            </>
          )}
        </div>
      )}
      {list && list.items.length > 0 && !pickList.length && !job && <button onClick={() => setPicked(new Map(list.items.map(i => [i.key, i])))} className="text-xs text-slate-300 underline-offset-2 hover:underline">Pick all {list.items.length} shown</button>}
      <p className="text-xs text-slate-500">Licences are what each site states. For anything important, open the source link and check it. People, brands and music heard inside a clip can have rights of their own.</p>
      {pack && <ScanDialog pack={pack} onClose={() => setPack(null)} />}
    </div>
  );
}

function Sites({ status }: { status: FreeStatus }) {
  return (
    <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-900/60 p-3 text-xs">
      <div className="space-y-2">
        {status.sources.map(s => (
          <div key={s.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <b className={s.on ? 'text-emerald-300' : 'text-slate-300'}>{s.name}</b>
            <span className="text-slate-400">{s.on ? `On, ${s.count} files.` : 'Off.'} {s.about}</span>
            {(!s.on || (s.id === 'openverse')) && s.signup && <span className="text-slate-400"><a href={s.signup} target="_blank" rel="noreferrer" className="text-indigo-300 underline-offset-2 hover:underline">Get a key</a>, put it in <code className="rounded bg-slate-800 px-1">backend/.env</code> as {s.env.map(e => <code key={e} className="mr-1 rounded bg-slate-800 px-1">{e}</code>)}and restart the app.</span>}
          </div>
        ))}
      </div>
      <div className="border-t border-slate-800 pt-2">
        <b className="text-slate-300">Other free sites</b> <span className="text-slate-400">can’t be searched from here. Download there, then add the file to the library.</span>
        <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">{MORE.map(([n, u, t]) => <li key={u}><a href={u} target="_blank" rel="noreferrer" className="text-indigo-300 underline-offset-2 hover:underline">{n}</a> <span className="text-slate-500">{t}</span></li>)}</ul>
      </div>
      <p className="text-slate-400">Left out on purpose: GIPHY, Tenor, meme-sound boards and Internet Archive uploads, because much of what they hold is film and TV footage or songs that aren’t free.</p>
    </div>
  );
}
