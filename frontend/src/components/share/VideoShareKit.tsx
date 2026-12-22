'use client';
import React, { useState } from 'react';
import { Camera as Instagram, Check, Copy, PlaySquare, RotateCcw } from 'lucide-react';
import { SendToPhone } from '@/components/ott/SendToPhone';
import { PersonalCover } from '@/components/covers/PersonalCover';
import type { PersonalCtx } from '@/lib/personalCover';
import { ReelFormats } from './ReelFormats';
import { ShortKitPanel } from '@/components/youtube/ShortKitPanel';
import type { ShortContext } from '@/lib/youtube';
import type { PostUses } from '@/lib/platformRules';

export type VideoShape = '9:16' | '4:5' | '1:1' | '16:9';

/**
 * A finished video, ready for every place you post — the app never uploads anything; you post it yourself.
 *  · 9:16 → Instagram Reel + YouTube Short   · 16:9 → YouTube video   · 4:5 / 1:1 → Instagram feed video
 * Each with its own text (Instagram caption; YouTube title + description, accuracy-checked), Copy and Send to phone,
 * and a one-click switch to make the other shape.
 */
export function VideoShareKit({ video, shape, caption, title, handle, youtube, onShape, slug, only, uses, cover, autoScan, onAutoScan }: {
  /** made for one place only (the Instagram / YouTube buttons) — then just that block */
  only?: 'instagram' | 'youtube-short' | 'youtube-video';
  video: Blob;
  shape: VideoShape;
  /** the Instagram caption */
  caption: string;
  title: string;
  handle: string;
  /** the post's facts & pictures → the YouTube accuracy check + title & description */
  youtube?: ShortContext;
  /** make the video again in another shape */
  onShape?: (s: VideoShape) => void;
  slug?: string;
  /** what's in the video (trailer clips, your own voice, music credit) — for the rules check before sending */
  uses?: PostUses;
  /** the post, for your own separate cover picture */
  cover?: PersonalCtx;
  /** open the QR code by itself, once */
  autoScan?: boolean; onAutoScan?: () => void;
}) {
  const [yt, setYt] = useState<{ title: string; description: string }>({ title: shape === '16:9' ? title : `${title} #Shorts`.slice(0, 100), description: caption });
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (k: string, t: string) => { try { await navigator.clipboard.writeText(t); setCopied(k); setTimeout(() => setCopied(null), 1500); } catch { /* blocked */ } };
  const ig = shape !== '16:9' && (!only || only === 'instagram');
  const ytFormat: 'short' | 'video' | null = only === 'instagram' ? null : shape === '9:16' ? 'short' : shape === '16:9' ? 'video' : null;
  const name = (slug || title).replace(/[^\w]+/g, '-').toLowerCase();
  const copyBtn = (k: string, text: string, label: string) => (
    <button onClick={() => copy(k, text)} className="flex items-center gap-1 rounded bg-slate-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-700">{copied === k ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} {label}</button>
  );

  return (
    <>
    {cover && <PersonalCover ctx={cover} mode="reel" />}
    <ReelFormats cover={cover} video={video} title={title} caption={caption} ytTitle={yt.title} ytDescription={yt.description} uses={uses} autoScan={autoScan} onAutoScan={onAutoScan} />
    <div className="space-y-3 rounded-lg border border-slate-700 bg-slate-900/60 p-3 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-slate-200">For one place only</span>
        <span className="text-slate-500">{only === 'instagram' ? (shape === '9:16' ? 'Instagram Reel' : 'Instagram feed video') : only === 'youtube-short' ? 'YouTube Short' : only === 'youtube-video' ? 'YouTube video' : shape === '9:16' ? 'Instagram Reel + YouTube Short' : shape === '16:9' ? 'YouTube video' : 'Instagram feed video'}</span>
      </div>

      {ig && (
        <section className="space-y-1.5 rounded-md border border-pink-900/60 bg-pink-950/10 p-2.5">
          <div className="flex items-center gap-2 font-semibold text-pink-200"><Instagram className="h-4 w-4" /> Instagram {shape === '9:16' ? 'Reel' : 'feed video'}</div>
          <div className="flex flex-wrap items-start gap-2">
            <SendToPhone cover={cover} render={async () => video} caption={caption} title={`${title} — Instagram`} compact target={shape === '9:16' ? 'instagram-reel' : 'instagram-post'} uses={uses} />
            {copyBtn("cap", caption, "Copy caption")}
          </div>
        </section>
      )}

      {ytFormat && (
        <section className="space-y-1.5 rounded-md border border-red-900/60 bg-red-950/10 p-2.5">
          <div className="flex items-center gap-2 font-semibold text-red-200"><PlaySquare className="h-4 w-4" /> YouTube {ytFormat === 'short' ? 'Short' : 'video'}</div>
          {youtube
            ? <ShortKitPanel key={ytFormat} ctx={youtube} caption={caption} handle={handle} format={ytFormat} onChange={setYt} />
            : (
              <div className="space-y-1">
                <input value={yt.title} onChange={e => setYt(v => ({ ...v, title: e.target.value.slice(0, 100) }))} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1" />
                <textarea value={yt.description} onChange={e => setYt(v => ({ ...v, description: e.target.value.slice(0, 4900) }))} rows={5} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px]" />
              </div>
            )}
          <div className="flex flex-wrap items-start gap-2">
            {/* the phone page gets the video + the title and description to copy into the YouTube app */}
            <SendToPhone cover={cover} render={async () => video} caption={`${yt.title}\n\n${yt.description}`} title={`${title} — YouTube ${ytFormat === 'short' ? 'Short' : 'video'}`} compact target={ytFormat === 'short' ? 'youtube-short' : 'youtube-video'} ytTitle={yt.title} ytDescription={yt.description} uses={uses} />
            {copyBtn("title", yt.title, "Copy title")}
            {copyBtn("desc", yt.description, "Copy description")}
          </div>
        </section>
      )}
      {!ytFormat && !only && <p className="text-[11px] text-slate-500">YouTube needs a vertical (9:16 → Short) or wide (16:9 → video) shape.</p>}

      {onShape && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-800 pt-2 text-[11px] text-slate-400">
          <RotateCcw className="h-3 w-3" /> Also make it as:
          {shape !== '9:16' && (!only || only === 'instagram') && <button onClick={() => onShape('9:16')} className="rounded bg-slate-800 px-2 py-0.5 hover:bg-slate-700">{only === 'instagram' ? '9:16 — Instagram Reel' : '9:16 — Instagram Reel + YouTube Short'}</button>}
          {shape !== '16:9' && !only && <button onClick={() => onShape('16:9')} className="rounded bg-slate-800 px-2 py-0.5 hover:bg-slate-700">16:9 — YouTube video</button>}
          {shape !== '4:5' && (!only || only === 'instagram') && <button onClick={() => onShape('4:5')} className="rounded bg-slate-800 px-2 py-0.5 hover:bg-slate-700">4:5 — Instagram feed</button>}
          <span className="text-slate-600">(then make the video again — this video stays downloadable: {name}.mp4)</span>
        </div>
      )}
    </div>
    </>
  );
}
