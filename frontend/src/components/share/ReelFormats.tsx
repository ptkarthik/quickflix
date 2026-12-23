'use client';
import React, { useEffect, useRef, useState } from 'react';
import { Download, Loader2, Smartphone } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { PhonePack, downloadUrl, errorText } from '@/lib/library';
import { type PostTarget, PostUses, RuleItem, checkPost, keepTags, phoneNotes, tooManyTags } from '@/lib/platformRules';
import { PersonalCtx, appendCovers, coverSig } from '@/lib/personalCover';
import { PlacePicker } from './PlacePicker';
import { usePlaces } from './places';
import { ScanDialog } from '@/components/library/ScanDialog';

interface Pack extends PhonePack { token: string; files: Array<{ name: string; label?: string; size: number }> }

/**
 * A finished Reel, one click for both places: scan a QR code or download, and get the Instagram + YouTube Short file
 * (9:16, the same for both) and a wide 16:9 YouTube video, with the caption, title and description ready to copy.
 */
export function ReelFormats({ video, title, caption, ytTitle, ytDescription, uses, cover, auto, onAuto, shape = '9:16' }: {
  /** how the video itself is laid out */
  shape?: '9:16' | '4:5' | '1:1' | '16:9';
  video: Blob | (() => Promise<Blob>);
  title: string;
  caption: string;
  ytTitle?: string;
  ytDescription?: string;
  uses?: PostUses;
  /** the post, so your own cover picture goes along */
  cover?: PersonalCtx;
  /** you pressed Export to phone or Download: it goes on by itself, once */
  auto?: 'scan' | 'save' | null; onAuto?: () => void;
}) {
  const { places, ig, yt } = usePlaces();
  const [wideOn, setWide] = useState(() => { try { return localStorage.getItem('reelWide.v1') !== '0'; } catch { return true; } });
  /** Instagram feed copies too (square, 4:5) */
  const [feedOn, setFeed] = useState(() => { try { return localStorage.getItem('reelFeed.v1') === '1'; } catch { return false; } });
  // each place only gets its own sizes
  const wide = yt && (wideOn || shape === '16:9'), feed = feedOn && ig;
  // laid out wide or for the feed: that file itself goes to its place, and 9:16 is only made for the other one
  const tall = shape === '16:9' ? ig : shape === '4:5' || shape === '1:1' ? yt : true;
  const sizes = [tall && 'tall', wide && 'wide', (feed || (ig && shape === '1:1')) && 'square', (feed || (ig && shape === '4:5')) && 'feed'].filter(Boolean).join(',');
  const [busy, setBusy] = useState<'scan' | 'save' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [scan, setScan] = useState(false);
  /** made once; made again only when the video or its texts change */
  const [ready, setReady] = useState<{ key: string; pack: Pack; trimmed: boolean } | null>(null);

  // the music's licence asks for its credit wherever it is posted
  const credited = (t: string) => (uses?.musicCredit && !t.includes(uses.musicCredit.split('(')[0].trim()) ? `${t}\n\n🎵 ${uses.musicCredit}`.trim() : t);
  const trimmed = tooManyTags(caption);
  const cap = credited(trimmed ? keepTags(caption, 5) : caption);
  const yTitle = ((ytTitle || '').replace(/[<>]/g, '').trim() || title).slice(0, 100);
  const yDesc = credited(ytDescription ?? caption).slice(0, 5000);
  const key = JSON.stringify([title, cap, yTitle, yDesc, sizes, places]);

  const prepare = async () => {
    const full = key + coverSig(cover, 'reel');
    if (ready?.key === full) return ready;
    const blob = typeof video === 'function' ? await video() : video;
    const checks: RuleItem[] = [];
    for (const [name, target] of [['Instagram', 'instagram-reel'], tall ? ['YouTube Short', 'youtube-short'] : ['YouTube', 'youtube-video']] as Array<[string, PostTarget]>) {
      if (target === 'instagram-reel' ? !ig : !yt) continue;
      const list = await checkPost({ target, files: [blob], caption: cap, ytTitle: yTitle, ytDescription: yDesc, uses });
      checks.push(...list.map(i => ({ ...i, text: `${name}: ${i.text}` })));
    }
    const fd = new FormData();
    fd.append('video', blob, 'reel.mp4');
    for (const [k, v] of Object.entries({ title, caption: cap, ytTitle: yTitle, ytDescription: yDesc, places, wide: wide ? '1' : '0', sizes, notes: JSON.stringify(phoneNotes(checks)) })) fd.append(k, v);
    const added = await appendCovers(fd, cover, 'reel', places === 'both' ? undefined : size => (size === 'wide') === (places === 'youtube'));
    if (!added.ok) setErr('Your own cover picture couldn’t be made, so only the video is here. Try another picture on the cover.');
    const res = await apiFetch('/handoff/formats', { method: 'POST', body: fd }, 0);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((body as { message?: string }).message || `Failed (${res.status})`);
    const r = { key: added.ok ? full : '', pack: body as Pack, trimmed };
    setReady(r);
    return r;
  };
  const act = async (what: 'scan' | 'save') => {
    setBusy(what); setErr(null); setNote(null);
    try {
      const { pack } = await prepare();
      if (what === 'scan') { setScan(true); return; }
      for (const [i, f] of pack.files.entries()) {
        if (i) await new Promise(r => setTimeout(r, 1200));
        downloadUrl(`/handoff/${pack.token}/f/${encodeURIComponent(f.name)}?dl=1`);
      }
      setNote(pack.files.length > 1 ? 'Downloading all of them. If your browser asks, allow more than one download.' : 'Downloading.');
    } catch (e) { setErr(errorText(e)); } finally { setBusy(null); }
  };

  const start = useRef<(w: 'scan' | 'save') => void>(() => {});
  useEffect(() => { start.current = w => { onAuto?.(); void act(w); }; });
  useEffect(() => {
    if (!auto) return;
    const t = setTimeout(() => start.current(auto), 50);
    return () => clearTimeout(t);
  }, [auto]);

  return (
    <div className="space-y-2 rounded-lg border border-pink-700/60 bg-pink-950/20 p-3 text-xs text-slate-200">
      <div className="flex flex-wrap items-center gap-2"><p className="text-sm font-semibold text-white">Get it for</p><PlacePicker disabled={!!busy} /></div>
      <div className="grid grid-cols-2 gap-2 text-sm font-semibold text-white">
        <button onClick={() => act('scan')} disabled={!!busy} className="flex items-center justify-center gap-1.5 rounded-lg bg-pink-600 px-2 py-2.5 hover:bg-pink-500 disabled:opacity-60">
          {busy === 'scan' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Smartphone className="h-4 w-4" />} Scan to phone</button>
        <button onClick={() => act('save')} disabled={!!busy} className="flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-2 py-2.5 hover:bg-indigo-500 disabled:opacity-60">
          {busy === 'save' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} {sizes.includes(',') ? 'Download all' : 'Download'}</button>
      </div>
      {tall && <p className="text-slate-300">{places === 'both' ? '9:16 for Instagram Reel, Story and YouTube Short: one file, the same for both.' : ig ? '9:16 for an Instagram Reel or Story.' : '9:16 for a YouTube Short.'}</p>}
      {yt && shape !== '16:9' && <label className="flex items-start gap-1.5 text-slate-300"><input type="checkbox" checked={wide} onChange={e => { setWide(e.target.checked); try { localStorage.setItem('reelWide.v1', e.target.checked ? '1' : '0'); } catch { /* only now */ } }} className="mt-0.5" /> Also a wide 16:9 version for a regular YouTube video</label>}
      {ig && <label className="flex items-start gap-1.5 text-slate-300"><input type="checkbox" checked={feed} onChange={e => { setFeed(e.target.checked); try { localStorage.setItem('reelFeed.v1', e.target.checked ? '1' : '0'); } catch { /* only now */ } }} className="mt-0.5" /> Also square (1:1) and 4:5 versions for the Instagram feed</label>}
      {busy && <p role="status" className="text-amber-300">{sizes.includes(',') ? 'Preparing all the versions. The first time can take up to a minute…' : 'Preparing…'}</p>}
      {note && <p role="status" className="text-emerald-300">{note}</p>}
      {err && <p className="text-amber-400">{err}</p>}
      {ig && ready?.trimmed && <p className="text-slate-400">The phone gets your caption with its first 5 hashtags (Instagram’s limit).</p>}
      {scan && ready && <ScanDialog pack={ready.pack} onClose={() => setScan(false)} note="The page has the video for each place, with the caption, title and description to copy." />}
    </div>
  );
}
