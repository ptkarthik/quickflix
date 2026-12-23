'use client';
import React, { useState } from 'react';
import { Check, Copy, ExternalLink, Loader2, Music2, Smartphone, X } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { PersonalCtx, appendCovers } from '@/lib/personalCover';
import { Overlay } from './Overlay';
import { PostTarget, PostUses, RuleItem, TARGET_NAME, checkPost, keepTags, phoneNotes, tooManyTags } from '@/lib/platformRules';

interface Sent { urls: string[]; qr: string | null; expiresAt: string; count: number; kind: 'images' | 'video'; target: PostTarget; covers: number }

/**
 * "Send to phone": the finished slides (or Reel) go to your phone over your Wi-Fi, so you post from the
 * Instagram app and add a song from Instagram's own music library there — no "post, then edit" afterwards.
 * (Instagram's posting API can't attach library music — only the app can.)
 */
export function SendToPhone({ render, caption, title, compact = false, disabledReason = null, target: targetIn, uses, ytTitle, ytDescription, cover }: {
  /** the slides in order, or the Reel video */
  render: () => Promise<Blob[] | Blob>;
  caption: string;
  title: string;
  compact?: boolean;
  /** why it can't be sent yet (shown, button off) */
  disabledReason?: string | null;
  /** where it will be posted (default: a video = Instagram Reel, pictures = Instagram post) — picks the rules checked */
  target?: PostTarget;
  /** what's in it (trailer clips, your own voice, realistic AI, a music credit) */
  uses?: PostUses;
  /** YouTube: the title and description, copied separately on the phone */
  ytTitle?: string;
  ytDescription?: string;
  /** the post, so your own cover picture goes along on the same QR code */
  cover?: PersonalCtx;
}) {
  const [checks, setChecks] = useState<RuleItem[] | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);
  const [copied, setCopied] = useState(false);

  const [trimmed, setTrimmed] = useState(false);
  /** `cap` = the caption to send (the hashtag fix sends a trimmed copy; your caption in the editor stays as it is) */
  const send = async (cap: string = caption) => {
    setTrimmed(cap !== caption);
    setBusy(true);
    setErr(null);
    try {
      const out = await render();
      const blobs = Array.isArray(out) ? out : [out];
      if (!blobs.length) throw new Error('Nothing to send yet.');
      // the platform's rules first — a ⛔ means the app would refuse or cut it, so it isn't sent
      const target: PostTarget = targetIn ?? (blobs.some(b => b.type.startsWith('video/')) ? 'instagram-reel' : 'instagram-post');
      const items = await checkPost({ target, files: blobs, caption: cap, ytTitle, ytDescription, uses });
      setChecks(items);
      if (items.some(i => i.level === 'stop')) { setBlocked(true); return; }
      setBlocked(false);
      const fd = new FormData();
      blobs.forEach((b, i) => fd.append('files', b, b.type.startsWith('video/') ? 'reel.mp4' : `${String(i + 1).padStart(2, '0')}.jpg`));
      fd.append('caption', cap);
      fd.append('title', title);
      fd.append('target', target);
      fd.append('notes', JSON.stringify(phoneNotes(items)));
      if (ytTitle !== undefined) fd.append('ytTitle', ytTitle);
      if (ytDescription !== undefined) fd.append('ytDescription', ytDescription);
      const added = await appendCovers(fd, cover, blobs.some(b => b.type.startsWith('video/')) ? 'reel' : 'carousel');
      if (!added.ok) setErr('Your own cover picture couldn’t be made, so only the post was sent. Try another picture on the cover.');
      const res = await apiFetch('/handoff', { method: 'POST', body: fd }, 0);
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((body as { message?: string }).message || `Failed (${res.status})`);
      setSent({ ...(body as Omit<Sent, 'target' | 'covers'>), target, covers: added.count });
    } catch (e) {
      setErr(e instanceof Event || !(e as Error)?.message ? 'A picture couldn’t be loaded — pick another picture and try again.' : (e as Error).message === 'Failed to fetch' ? 'The app isn’t running. Open start.bat, wait until it says it’s running, then try again.' : (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const link = sent?.urls[0] || '';
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => send()} disabled={busy || !!disabledReason} title="Post from the Instagram app on your phone — add a song from Instagram's music library there"
          className="flex items-center gap-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-fuchsia-800/60 disabled:opacity-50 px-4 py-2 text-sm font-semibold text-slate-100">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Smartphone className="w-4 h-4 text-fuchsia-300" />}
          {busy ? 'Checking & preparing…' : 'Send to phone'} {!targetIn?.startsWith('youtube') && <span className="flex items-center gap-0.5 text-xs font-normal text-fuchsia-300"><Music2 className="w-3 h-3" /> add Instagram music</span>}
        </button>
        {!compact && <span className="text-xs text-slate-500">Scan a QR code → post from the Instagram app with any song.</span>}
      </div>
      {err && <p className="text-xs text-amber-400">{err}</p>}
      {blocked && checks && (
        <div className="space-y-1 rounded-md border border-red-800/60 bg-red-950/30 p-2 text-xs">
          <div className="flex items-center gap-2 font-semibold text-red-200">Not sent — fix these first <button onClick={() => { setBlocked(false); setChecks(null); }} className="ml-auto text-slate-400 hover:text-white"><X className="h-3.5 w-3.5" /></button></div>
          <RulesList items={checks} />
          {!targetIn?.startsWith('youtube') && tooManyTags(caption) && checks.filter(i => i.level === 'stop').length === 1 && (
            <button onClick={() => send(keepTags(caption, 5))} disabled={busy}
              className="mt-1 rounded-md bg-fuchsia-700 px-3 py-1.5 font-semibold text-white hover:bg-fuchsia-600 disabled:opacity-50">
              Keep the first 5 hashtags &amp; send
            </button>
          )}
        </div>
      )}
      {trimmed && sent && <p className="text-xs text-slate-400">Sent with the first 5 hashtags — your caption here is unchanged.</p>}

      {sent && (
        <Overlay onEscape={() => setSent(null)}>
          <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/75 p-4" onClick={() => setSent(null)}>
            <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto overscroll-contain rounded-xl border border-slate-700 bg-slate-900 p-5 space-y-3" onClick={e => e.stopPropagation()}>
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-lg font-bold"><Smartphone className="w-5 h-5 text-fuchsia-300" /> Scan with your phone</h3>
                <button onClick={() => setSent(null)} className="p-1 text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
              </div>
              <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
                {sent.qr
                  ? <div className="shrink-0 rounded-lg bg-white p-2" style={{ width: 196, height: 196 }} dangerouslySetInnerHTML={{ __html: sent.qr.replace(/width="\d+"/, 'width="180"').replace(/height="\d+"/, 'height="180"') }} />
                  : <div className="text-sm text-amber-300">No Wi-Fi address found — connect this computer to Wi-Fi.</div>}
                <div className="min-w-0 space-y-1.5 text-xs text-slate-300">
                  <p className="text-emerald-300 font-semibold">{sent.kind === 'video' ? `Your ${TARGET_NAME[sent.target]} is ready` : `${sent.count} slide${sent.count === 1 ? '' : 's'} ready`}{sent.covers ? ', with your own cover picture' : ''} — open the phone camera and scan.</p>
                  {sent.target.startsWith('youtube') ? (
                    <ol className="list-decimal space-y-1 pl-4">
                      <li>On the page that opens: <b>Save</b> the video, then <b>Copy title</b> / <b>Copy description</b>.</li>
                      <li>In the YouTube app: <b>+</b> → {sent.target === 'youtube-short' ? <b>Create a Short</b> : <b>Upload a video</b>} → pick it.</li>
                      <li>Paste the title and description; answer the <b>Altered content</b> question honestly → Upload.</li>
                    </ol>
                  ) : (
                  <ol className="list-decimal space-y-1 pl-4">
                    <li>On the page that opens: <b>Share to Instagram</b> (or <b>Save</b> {sent.kind === 'video' ? 'the Reel' : 'the pictures'}) and <b>Copy caption</b>.</li>
                    <li>In Instagram: <b>+</b> → {sent.kind === 'video' ? <b>Reel</b> : <>Post → pick the slides <b>in order</b></>} → 🎵 <b>Add music</b> (any song, film songs too).</li>
                    <li>Paste the caption → Share.</li>
                  </ol>
                  )}
                  <p className="text-slate-500">Phone and computer must be on the <b>same Wi-Fi</b>. Link works for 24 hours.</p>
                </div>
              </div>
              <div className="flex items-center gap-2 rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs">
                <span className="min-w-0 flex-1 truncate font-mono text-slate-300">{link}</span>
                <button onClick={async () => { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 hover:bg-slate-700">
                  {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />} {copied ? 'Copied' : 'Copy link'}
                </button>
                <a href={link} target="_blank" rel="noreferrer" className="flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 hover:bg-slate-700"><ExternalLink className="w-3 h-3" /> Open</a>
              </div>
              {checks && (
                <details open className={`rounded-md border p-2 text-xs ${checks.some(i => i.level === 'warn') ? 'border-amber-800/60 bg-amber-950/20' : 'border-emerald-800/60 bg-emerald-950/20'}`}>
                  <summary className="cursor-pointer font-semibold text-slate-200">{TARGET_NAME[sent.target]} rules check — {checks.some(i => i.level === 'warn') ? `${checks.filter(i => i.level === 'warn').length} to keep in mind` : 'all clear ✓'} <span className="font-normal text-slate-400">· {checks.length} checks, done before sending</span></summary>
                  <div className="mt-1.5"><RulesList items={checks} /></div>
                </details>
              )}
              {sent.urls.length > 1 && <p className="text-[11px] text-slate-500">Other addresses for this computer: {sent.urls.slice(1).join(' · ')}</p>}
              <details className="text-[11px] text-slate-400">
                <summary className="cursor-pointer">Phone can’t open the link?</summary>
                <ul className="mt-1 list-disc space-y-1 pl-4">
                  <li>Check both are on the same Wi-Fi (not mobile data).</li>
                  <li>Windows may block it the first time: when asked, allow <b>Node.js</b> on <b>Private networks</b> — or in Windows Security → Firewall → “Allow an app”, tick Node.js (Private).</li>
                  <li>Copy the link and send it to yourself (WhatsApp / Telegram “Saved messages”) — it still only works on your Wi-Fi.</li>
                </ul>
              </details>
            </div>
          </div>
        </Overlay>
      )}
    </div>
  );
}

/** the rules check, one line each: ✓ fine · ⚠️ keep in mind (with what to do) · ⛔ fix first */
function RulesList({ items }: { items: RuleItem[] }) {
  return (
    <ul className="space-y-1">
      {items.map((i, k) => (
        <li key={k} className={i.level === 'stop' ? 'text-red-300' : i.level === 'warn' ? 'text-amber-200' : 'text-slate-400'}>
          {i.level === 'stop' ? '⛔' : i.level === 'warn' ? '⚠️' : '✓'} {i.text}{i.fix && <span className="text-slate-300"> → {i.fix}</span>}
        </li>
      ))}
    </ul>
  );
}
export { TARGET_NAME };
