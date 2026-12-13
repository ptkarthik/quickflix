'use client';
import { Overlay } from './Overlay';
/* eslint-disable @next/next/no-img-element -- local blob previews */
import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ExternalLink, Loader2, Send, Settings2, X } from 'lucide-react';
import { InstagramPost, InstagramStatus, ottApi } from '@/lib/ott';
import { SendToPhone } from './SendToPhone';
import { StoryShare } from './StoryShare';

/** Instagram's posting API takes at most 10 pictures per carousel (the app itself allows 20) */
export const API_MAX_SLIDES = 10;

const SETUP_STEPS = [
  'Make your Instagram account a Professional account (Creator or Business): Instagram app → Settings → Account type and tools.',
  'Go to developers.facebook.com → My Apps → Create app → choose “Other” → type “Business”. Add the “Instagram” product and pick “API setup with Instagram login”.',
  'In “Generate access tokens”, click Add account, log in to your Instagram account, then Generate token. Copy the token and the Instagram user ID shown next to it.',
  'Get a free image-host key at api.imgbb.com (sign up → “Get API key”). Each post image is hosted there for 10 minutes so Instagram can fetch it, then auto-deleted.',
  'Add to backend/.env:\nIG_ACCESS_TOKEN=…\nIG_USER_ID=…\nIMGBB_API_KEY=…\nthen restart the app (start.bat). The token refreshes itself automatically.',
];

export function InstagramPublish({
  renderImages,
  caption,
  kind,
  releaseId,
  disabledReason,
  onPosted,
  title,
}: {
  /** Renders the post's JPEG(s) at click time. */
  renderImages: () => Promise<Blob[]>;
  caption: string;
  kind: string;
  releaseId?: string;
  disabledReason?: string | null;
  /** after a successful post (e.g. mark a ready-made post as posted) */
  onPosted?: (permalink: string | null) => void;
  /** the name of the post on your phone's page */
  title?: string;
}) {
  // Posting goes from your phone (the Instagram app) by default — Meta flags API-driven accounts; direct posting is a
  // link away and limited to 2 posts a day, 3 hours apart (the backend enforces it).
  const [direct, setDirect] = useState(false);
  const [status, setStatus] = useState<InstagramStatus | null>(null);
  const [showSetup, setShowSetup] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [confirm, setConfirm] = useState<{ blobs: Blob[]; urls: string[]; requestId: string; earlier: InstagramPost[] } | null>(null);
  const [posting, setPosting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string; link?: string | null } | null>(null);

  useEffect(() => {
    ottApi.instagramStatus().then(setStatus, (e: Error) => setStatus({ configured: false, missing: [], error: e.message }));
  }, []);

  const close = () => {
    confirm?.urls.forEach(u => URL.revokeObjectURL(u));
    setConfirm(null);
  };

  const prepare = async () => {
    setResult(null);
    setPreparing(true);
    try {
      const [blobs, earlier] = await Promise.all([renderImages(), releaseId ? ottApi.instagramPosts(releaseId).catch(() => []) : Promise.resolve([])]);
      // One id per confirmation: clicking "Post now" again (or a network retry) can never create a second post.
      setConfirm({ blobs, urls: blobs.map(b => URL.createObjectURL(b)), requestId: crypto.randomUUID(), earlier });
    } catch (e) {
      setResult({ ok: false, text: e instanceof Event || !(e as Error)?.message ? 'A picture couldn’t be loaded, so the post couldn’t be made. Pick another picture.' : (e as Error).message });
    } finally {
      setPreparing(false);
    }
  };

  const post = async () => {
    if (!confirm) return;
    setPosting(true);
    try {
      // over 10: only the first 10 can go through the API (you chose that in the dialog)
      const res = await ottApi.instagramPublish(confirm.blobs.slice(0, API_MAX_SLIDES), { caption, kind, releaseId, requestId: confirm.requestId });
      setResult({ ok: true, text: 'Posted to Instagram.', link: res.permalink });
      onPosted?.(res.permalink ?? null);
      close();
      ottApi.instagramStatus().then(setStatus, () => null);
    } catch (e) {
      setResult({ ok: false, text: (e as Error).message });
    } finally {
      setPosting(false);
    }
  };

  const ready = status?.configured;
  if (!direct) return (
    <div className="space-y-1">
      <SendToPhone render={renderImages} caption={caption} title={title || kind} disabledReason={disabledReason} />
      {disabledReason && <p className="text-xs text-amber-400">{disabledReason}</p>}
      {!disabledReason && <StoryShare renderImages={renderImages} title={title || kind} />}
    </div>
  );
  return (
    <div className="space-y-2">
      <button onClick={() => setDirect(false)} className="text-[11px] text-slate-500 underline hover:text-slate-300">← Back to Send to phone (recommended)</button>
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={ready ? prepare : () => setShowSetup(s => !s)}
          disabled={preparing || posting || (ready && !!disabledReason)}
          title={disabledReason || undefined}
          className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50 ${ready ? 'bg-gradient-to-r from-pink-600 to-orange-500 hover:brightness-110 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'}`}>
          {preparing ? <Loader2 className="w-4 h-4 animate-spin" /> : ready ? <Send className="w-4 h-4" /> : <Settings2 className="w-4 h-4" />}
          {preparing ? 'Preparing…' : ready ? 'Post to Instagram' : 'Set up 1-click Instagram posting'}
        </button>
        {status === null ? (
          <span className="text-xs text-slate-500">Checking Instagram…</span>
        ) : ready ? (
          <span className="text-xs text-slate-400">as <b className="text-slate-200">@{status.username}</b> · {status.postedLast24h ?? 0}/{status.dailyLimit ?? 100} posts in 24h</span>
        ) : status.error ? (
          <span className="text-xs text-amber-400">{status.error}</span>
        ) : (
          <span className="text-xs text-slate-500">Not set up yet{status.missing.length ? ` (missing ${status.missing.join(', ')})` : ''}</span>
        )}
      </div>
      {ready && disabledReason && <p className="text-xs text-amber-400">{disabledReason}</p>}

      {result && (
        <div className={`flex items-start gap-2 rounded-md border px-3 py-2 text-xs ${result.ok ? 'border-emerald-700/60 bg-emerald-950/40 text-emerald-300' : 'border-red-800/60 bg-red-950/40 text-red-300'}`}>
          {result.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span className="flex-1">{result.text}</span>
          {result.link && <a href={result.link} target="_blank" rel="noreferrer" className="flex items-center gap-1 underline">View post <ExternalLink className="w-3 h-3" /></a>}
        </div>
      )}

      {!ready && showSetup && (
        <div className="rounded-lg border border-slate-700 bg-slate-950 p-4 text-xs text-slate-300 space-y-2">
          <div className="font-semibold text-slate-100">One-time setup (free, about 10 minutes)</div>
          <ol className="list-decimal pl-5 space-y-1.5">
            {SETUP_STEPS.map(s => <li key={s} className="whitespace-pre-wrap">{s}</li>)}
          </ol>
          <p className="text-slate-500">Personal Instagram accounts can’t be posted to by any app — Instagram only allows it for Creator/Business accounts (switching is free and reversible).</p>
        </div>
      )}

      {confirm && (
        <Overlay onEscape={() => { if (!posting) close(); }}>
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/70 p-4" onClick={() => !posting && close()}>
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-5 space-y-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">Post to @{status?.username} now?</h3>
              <button onClick={close} disabled={posting} className="p-1 text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
            </div>
            {confirm.earlier.length > 0 && (
              <p className="flex items-center gap-2 rounded-md bg-amber-950/50 border border-amber-800/60 px-3 py-2 text-xs text-amber-300">
                <AlertTriangle className="w-4 h-4" /> You already posted this title {confirm.earlier.length}× (last on {new Date(confirm.earlier[0].createdAt).toLocaleString('en-IN')}).
                {confirm.earlier[0].permalink && <a href={confirm.earlier[0].permalink} target="_blank" rel="noreferrer" className="underline">See it</a>}
              </p>
            )}
            <div className="flex gap-2 overflow-x-auto pb-1">
              {confirm.urls.map((u, i) => (
                <div key={u} className="relative shrink-0">
                  <img src={u} alt={`slide ${i + 1}`} className={`h-64 rounded-md border border-slate-700 ${i >= API_MAX_SLIDES ? 'opacity-30' : ''}`} />
                  {i >= API_MAX_SLIDES && <span className="absolute inset-x-1 top-1/2 rounded bg-black/80 px-1 py-0.5 text-center text-[10px] text-amber-300">not posted (over 10)</span>}
                </div>
              ))}
            </div>
            <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-md bg-slate-950 border border-slate-800 p-3 text-xs text-slate-300 font-sans">{caption}</pre>
            {confirm.blobs.length > API_MAX_SLIDES && (
              <div className="space-y-2 rounded-md border border-amber-800/60 bg-amber-950/40 p-3 text-xs text-amber-200">
                <p className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> This carousel has {confirm.blobs.length} slides. Instagram’s posting API takes at most {API_MAX_SLIDES} per post (only the Instagram app allows up to 20). Pick one:</p>
                <ul className="ml-6 list-disc space-y-0.5 text-amber-100/90">
                  <li><b>All {confirm.blobs.length} slides:</b> send them to your phone and post from the Instagram app (you can add a song there too).</li>
                  <li><b>Post the first {API_MAX_SLIDES} now</b> — slides {API_MAX_SLIDES + 1}–{confirm.blobs.length} are left out (or close this and turn some slides off).</li>
                </ul>
                <SendToPhone render={async () => confirm.blobs} caption={caption} title="Carousel" compact />
              </div>
            )}
            <p className="text-xs text-slate-500">
              {confirm.blobs.length === 1 ? '1 image' : `Carousel of ${Math.min(confirm.blobs.length, API_MAX_SLIDES)} images`} · goes live publicly right away. You can delete it later from the Instagram app.
            </p>
            <div className="flex justify-end gap-2">
              <button onClick={close} disabled={posting} className="rounded-md bg-slate-800 hover:bg-slate-700 px-4 py-2 text-sm">Cancel</button>
              <button onClick={post} disabled={posting}
                className="flex items-center gap-2 rounded-md bg-gradient-to-r from-pink-600 to-orange-500 hover:brightness-110 disabled:opacity-60 px-4 py-2 text-sm font-semibold">
                {posting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} {posting ? 'Posting… (up to a minute)' : confirm.blobs.length > API_MAX_SLIDES ? `Post the first ${API_MAX_SLIDES} now` : 'Post now'}
              </button>
            </div>
          </div>
        </div>
        </Overlay>
      )}
    </div>
  );
}
