'use client';
import React, { useCallback, useEffect, useState } from 'react';
import { Library } from 'lucide-react';
import { FunCatalog, MOODS, loadFun } from '@/lib/fun';
import { FunLibrary } from '@/components/ott/FunLibrary';

/**
 * Library (menu): everything you add for your Reels and memes — sounds, sound packs, GIFs, meme clips, ZIPs.
 * The Reel makers pick from here by themselves (your items first, then the built-in ones) and you can pick by hand there too.
 */
export default function LibraryPage() {
  const [cat, setCat] = useState<FunCatalog | null>(null);
  const reload = useCallback(() => { loadFun().then(setCat).catch(() => null); }, []);
  useEffect(() => { const t = setTimeout(reload, 0); return () => clearTimeout(t); }, [reload]);
  useEffect(() => {
    if (cat?.status.state !== 'running') return;
    const t = setInterval(reload, 4000);
    return () => clearInterval(t);
  }, [cat?.status.state, reload]);

  const mine = (cat?.items || []).filter(i => i.source === 'mine' || i.source === 'giphy');
  const count = (k: string) => mine.filter(i => i.kind === k).length;
  const unsorted = mine.filter(i => !MOODS.some(m => i.tags.includes(m.id))).length;

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-6 text-slate-200">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-white"><Library className="w-6 h-6 text-indigo-400" /> Library</h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-400">
            Everything for your Reels and memes, in one place. Add any file — one sound, a file full of sounds, GIFs, a meme video, a long compilation of meme clips, or a ZIP —
            and the app cuts it into pieces and the AI names each piece and sorts it by mood. When you make a Reel, the editor uses your items first at the moments that fit, then the built-in ones.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        {[['🔊 My sounds', count('sound')], ['😂 My GIFs & stickers', count('sticker')], ['🎬 My meme clips', count('clip')]].map(([l, n]) => (
          <span key={l as string} className="rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-1.5">{l}: <b className="text-white">{n}</b></span>
        ))}
        {unsorted > 0 && <span className="rounded-lg border border-amber-800/60 bg-amber-950/20 px-3 py-1.5 text-amber-200" title="Pick “⚠ Not sorted yet” in the group list to see them">⚠ {unsorted} without a mood — the AI won’t use them by itself until you choose one</span>}
        <span className="rounded-lg border border-slate-800 bg-slate-900/40 px-3 py-1.5 text-slate-400">Built in: {cat ? `${cat.counts.sounds - count('sound')} sounds, ${cat.counts.stickers - count('sticker')} animated emoji` : '…'}</span>
      </div>
      <FunLibrary page cat={cat} kind="clip" onChanged={reload} />
    </div>
  );
}
