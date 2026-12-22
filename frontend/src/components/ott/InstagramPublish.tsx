'use client';
import React, { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { PersonalCover } from '@/components/covers/PersonalCover';
import type { PersonalCtx } from '@/lib/personalCover';
import { SendToPhone } from './SendToPhone';
import { StoryShare } from './StoryShare';

/**
 * Instagram, the only way the app offers: "Send to phone" (rules check → QR → post it yourself from the Instagram app,
 * with Instagram's own music) and the same slides as a Story. The app never posts for you — direct posting was removed.
 */
export function InstagramPublish({
  renderImages,
  caption,
  kind,
  disabledReason,
  checkReason,
  onPosted,
  title,
  cover,
}: {
  /** Renders the post's JPEG(s) at click time. */
  renderImages: () => Promise<Blob[]>;
  caption: string;
  kind: string;
  /** the post / title it's about (kept for callers; nothing is uploaded) */
  releaseId?: string;
  disabledReason?: string | null;
  /** facts not ticked yet: only sending to the phone waits for it; Stories can still be made and seen */
  checkReason?: string | null;
  /** you posted it from your phone — e.g. a ready-made post moves to "Posted" (its titles are skipped for 30 days) */
  onPosted?: (permalink: string | null) => void;
  /** the name of the post on your phone's page */
  title?: string;
  /** the post, for your own separate cover picture */
  cover?: PersonalCtx;
}) {
  const [asking, setAsking] = useState(false);
  const [link, setLink] = useState('');
  const [done, setDone] = useState(false);
  const okLink = !link.trim() || /^https:\/\/(www\.)?instagram\.com\//.test(link.trim());

  return (
    <div className="space-y-2">
      {cover && <PersonalCover ctx={cover} />}
      <div className="flex flex-wrap items-start gap-2">
        <SendToPhone cover={cover} render={renderImages} caption={caption} title={title || kind} disabledReason={disabledReason || checkReason} target="instagram-post" />
        {onPosted && !done && !asking && (
          <button onClick={() => setAsking(true)} className="flex items-center gap-1.5 rounded-lg border border-emerald-800/60 bg-slate-800 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-slate-700"
            title="After you've posted it from the Instagram app">
            <CheckCircle2 className="h-4 w-4" /> I posted it
          </button>
        )}
      </div>
      {asking && !done && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-emerald-900/60 bg-emerald-950/20 p-2 text-xs">
          <input value={link} onChange={e => setLink(e.target.value)} placeholder="Post link (optional) — Instagram → ⋯ → Copy link" className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-950 px-2 py-1" />
          <button onClick={() => { onPosted?.(link.trim() || null); setDone(true); setAsking(false); }} disabled={!okLink}
            className="rounded-md bg-emerald-600 px-3 py-1 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50">Mark as posted</button>
          <button onClick={() => setAsking(false)} className="text-slate-400 hover:text-white">Cancel</button>
          {!okLink && <span className="w-full text-amber-400">That isn’t an instagram.com link.</span>}
        </div>
      )}
      {done && <p className="flex items-center gap-1 text-xs text-emerald-300"><CheckCircle2 className="h-3.5 w-3.5" /> Marked as posted.</p>}
      {(disabledReason || checkReason) && <p className="text-xs text-amber-400">{disabledReason || checkReason}</p>}
      {!disabledReason && <StoryShare renderImages={renderImages} title={title || kind} sendBlocked={checkReason} />}
    </div>
  );
}
