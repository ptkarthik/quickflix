'use client';
import React, { useCallback, useEffect, useState } from 'react';
import { Clapperboard, Globe, Library, Scissors, Smartphone } from 'lucide-react';
import { useBack } from '@/components/layout/BackBar';
import { FunCatalog, MOODS, isOwn, loadFun } from '@/lib/fun';
import { CutView, call, errorText } from '@/lib/library';
import { FunLibrary } from '@/components/ott/FunLibrary';
import { CutStudio } from '@/components/library/CutStudio';
import { FreeFinder } from '@/components/library/FreeFinder';
import { PhoneImport } from '@/components/library/PhoneImport';
import { ReelMaker } from '@/components/ott/ReelMaker';
import { usePersistentState } from '@/components/ott/PostBuilder';
import type { SlideBrand } from '@/components/ott/OttSlides';
import { clipFrom, type MediaItem, type Tracks } from '@/lib/reelTimeline';

type View = 'mine' | 'cut' | 'free';
const KEEP = 'library.cut';

/**
 * Library (menu): your videos, sounds and GIFs for Reels and memes. Add files from this computer or the phone, cut long ones
 * into pieces, find free-to-use ones, and send anything back to the phone with a QR code.
 * The Reel makers pick from here by themselves (your items first, then the built-in ones).
 */
export default function LibraryPage() {
  const [cat, setCat] = useState<FunCatalog | null>(null);
  const [view, setView] = useState<View>('mine');
  const [cutId, setCutId] = useState<string | null>(null);
  const [phone, setPhone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  /** the Reel window, empty or with what you just cut */
  const [reel, setReel] = useState<{ initial?: Tracks } | null>(null);
  const [brand] = usePersistentState<SlideBrand>('ott.brand', { handle: '@yourhandle', accent: '#FACC15' });
  const reload = useCallback(() => { loadFun().then(setCat).catch(() => null); }, []);
  // the file you were cutting is still there after a refresh
  useEffect(() => { const t = setTimeout(() => { reload(); try { setCutId(localStorage.getItem(KEEP)); } catch { /* private window */ } }, 0); return () => clearTimeout(t); }, [reload]);
  useEffect(() => {
    if (cat?.status.state !== 'running') return;
    const t = setInterval(reload, 4000);
    return () => clearInterval(t);
  }, [cat?.status.state, reload]);

  const keepCut = useCallback((id: string | null) => { setCutId(id); try { if (id) localStorage.setItem(KEEP, id); else localStorage.removeItem(KEEP); } catch { /* private window */ } }, []);
  /** open something that's already on this computer (or on a free site) in the cutter */
  const cutFrom = useCallback(async (body: { item?: string; phone?: string; found?: string }) => {
    const v = await call<CutView>('/library/cut', { body });
    keepCut(v.id);
    setView('cut');
  }, [keepCut]);
  const cutOrSay = (body: { item?: string; phone?: string }) => { setErr(null); cutFrom(body).catch(e => setErr(errorText(e))); };

  useBack(view !== 'mine', () => setView('mine'));
  const mine = (cat?.items || []).filter(isOwn);
  const count = (k: string) => mine.filter(i => i.kind === k).length;
  const unsorted = mine.filter(i => !MOODS.some(m => i.tags.includes(m.id))).length;
  const tab = (v: View, label: string, Icon: typeof Library) => (
    <button role="tab" aria-selected={view === v} onClick={() => setView(v)} className={`flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-semibold ${view === v ? 'border-indigo-400 text-white' : 'border-transparent text-slate-400 hover:text-slate-200'}`}><Icon className="h-4 w-4" /> {label}</button>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-6 text-slate-200">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold text-white">Library</h1>
          <p className="mt-1 text-sm text-slate-400">Your videos, sounds and GIFs for Reels and memes.</p>
        </div>
        <button onClick={() => setReel({})} className="flex items-center gap-2 rounded-lg bg-sky-600 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-500"><Clapperboard className="h-4 w-4" /> Make a Reel</button>
        <button onClick={() => setPhone(true)} className="flex items-center gap-2 rounded-lg bg-pink-600 px-3 py-2 text-sm font-semibold text-white hover:bg-pink-500"><Smartphone className="h-4 w-4" /> Import from phone</button>
      </div>
      <div role="tablist" className="flex flex-wrap border-b border-slate-800">
        {tab('mine', 'My library', Library)}
        {tab('cut', 'Cut a file', Scissors)}
        {tab('free', 'Find free media', Globe)}
      </div>
      {err && <p className="text-sm text-amber-400">{err}</p>}

      {view === 'mine' && (
        <>
          <p className="text-xs text-slate-400">
            {count('clip')} videos, {count('sound')} sounds and {count('sticker')} GIFs of your own.
            {unsorted > 0 && ` ${unsorted} have no mood yet, so the Reel editor won’t pick them by itself.`}
          </p>
          <FunLibrary page cat={cat} kind="clip" onChanged={reload} onCut={item => cutOrSay({ item })} />
        </>
      )}
      {view === 'cut' && <CutStudio id={cutId} onId={keepCut} onKept={reload} onPhone={() => setPhone(true)}
        reel={{ label: 'Make a Reel', run: async refs => { const media = []; for (const ref of refs) media.push(clipFrom(await call<MediaItem>('/reel-media/use', { body: { ref } }))); setReel({ initial: { media, layers: [] } }); } }} />}
      {view === 'free' && <FreeFinder onAdded={reload} onCut={found => cutFrom({ found })} />}
      {reel && <ReelMaker key={reel.initial ? 'cut' : 'new'} initial={reel.initial} renderImages={async () => []} caption="" slug="library-reel" slideCount={0} slideLabels={[]} films={[]} title="My Reel" kind="library" handle={brand.handle} accent={brand.accent} onClose={() => setReel(null)} />}
      {phone && <PhoneImport onClose={() => setPhone(false)} onAdded={() => { reload(); setView('mine'); }} onCut={name => { setPhone(false); cutOrSay({ phone: name }); }} />}
    </div>
  );
}
