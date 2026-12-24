'use client';
import React, { useEffect, useMemo, useState } from 'react';
import { Clapperboard } from 'lucide-react';
import { call } from '@/lib/library';
import { thumbUrl, type MediaClip, type MediaItem, type MediaList } from '@/lib/reelTimeline';
import { useStored } from '@/lib/useStored';

/** Your title video (your name, animated): put in every Reel by itself. */
export interface TitlePrefs { on: boolean; /** the video you picked ('' = the one named “… title” in My videos) */ ref: string; at: 'afterCover' | 'end' }
const DEFAULT: TitlePrefs = { on: true, ref: '', at: 'afterCover' };
/** its own key on the timeline: always the same, so it keeps its place */
export const TITLE_KEY = 'mytitle';
export const TITLE_ID = `m-${TITLE_KEY}`;

const plain = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** “Naan Ungal Karthik - Cards title”: starts with your signature, ends with “title” */
export const looksLikeTitle = (name: string, signature: string) => { const n = plain(name), s = plain(signature); return !!s && n.startsWith(s) && n.endsWith(' title'); };

export function useReelTitle(signature: string) {
  const [saved, setSaved] = useStored<TitlePrefs>('reelTitle.v1', DEFAULT);
  const prefs = useMemo(() => ({ ...DEFAULT, ...saved }), [saved]);
  const [list, setList] = useState<MediaItem[] | null>(null);
  useEffect(() => { call<MediaList>('/reel-media?from=mine&kind=video&limit=400').then(l => setList(l.items), () => setList([])); }, []);
  const item = useMemo(() => list?.find(x => x.ref === prefs.ref) || list?.find(x => looksLikeTitle(x.name, signature)) || null, [list, prefs.ref, signature]);
  return { prefs, list: list || [], item, set: (p: Partial<TitlePrefs>) => setSaved({ ...prefs, ...p }) };
}
export const titleClip = (x: MediaItem, at: TitlePrefs['at']): MediaClip => ({
  key: TITLE_KEY, ref: x.ref, name: x.name, start: 0, end: x.secs, dur: x.secs, hasAudio: x.hasAudio, volume: 1, size: 'fill', duck: true, title: at,
});

export function TitleSettings({ prefs, list, item, onChange, inReel, onHere }: {
  prefs: TitlePrefs; list: MediaItem[]; item: MediaItem | null; onChange: (p: Partial<TitlePrefs>) => void;
  /** it's on this Reel's timeline */ inReel: boolean; onHere: (on: boolean) => void;
}) {
  const sel = 'max-w-full rounded-md bg-slate-950 border border-slate-700 px-2 py-1 text-xs';
  return (
    <section className="space-y-2 rounded-lg border border-violet-900/60 bg-violet-950/20 p-2.5 text-xs text-slate-300">
      <label className="flex items-center gap-1.5 font-semibold text-slate-100"><input type="checkbox" checked={prefs.on} disabled={!list.length} onChange={e => onChange({ on: e.target.checked })} /> <Clapperboard className="h-3.5 w-3.5 text-violet-300" /> My title video in every Reel</label>
      {!list.length ? <p className="text-slate-400">Add your title video under “My videos” first, then pick it here.</p> : (
        <div className="flex gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- a small picture from the app itself */}
          {item && <img src={thumbUrl(item.ref, item.secs * 0.85)} alt="" className="h-28 w-16 shrink-0 rounded-md border border-slate-700 object-cover" />}
          <div className="min-w-0 flex-1 space-y-2">
            <label className="block space-y-1"><span className="text-slate-400">Video</span>
              <select value={item?.ref || ''} onChange={e => onChange({ ref: e.target.value })} className={`${sel} w-full`}>{!item && <option value="">Pick one</option>}{list.map(x => <option key={x.ref} value={x.ref}>{x.name} ({x.secs.toFixed(1)} s)</option>)}</select></label>
            <label className="block space-y-1"><span className="text-slate-400">Place</span>
              <select value={prefs.at} onChange={e => onChange({ at: e.target.value as TitlePrefs['at'] })} className={`${sel} w-full`}><option value="afterCover">Right after the hook cover</option><option value="end">At the end, before the ending</option></select></label>
            {item && <button onClick={() => onHere(!inReel)} className="rounded bg-slate-800 px-2 py-1 text-slate-200 hover:bg-slate-700">{inReel ? 'Leave it out of this Reel' : 'Put it in this Reel'}</button>}
          </div>
        </div>
      )}
      <p className="text-slate-400">The Reel’s own music is silent while it plays. Drag it on the timeline to move it.</p>
    </section>
  );
}
