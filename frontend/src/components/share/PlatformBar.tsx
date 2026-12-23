'use client';
import React, { useState } from 'react';
import { Camera, ChevronDown, Clapperboard, Images, RectangleVertical } from 'lucide-react';

/** "Story (9:16)" in the Instagram menu opens the Story maker inside this anchor (see StoryShare) */
export const OPEN_STORY = 'cineai:open-story';

/**
 * The same two buttons in every section: Instagram (carousel / post, or Story) and Make video. There is one video for
 * Instagram and YouTube: which of them it's for is chosen when you export it.
 * Nothing is uploaded — each finished piece gets a QR code for your phone.
 */
export function PlatformBar({ onVideo, carouselAnchor, carouselLabel = 'Carousel', disabledReason, note, extraYoutube, className = '' }: {
  /** open the video maker */
  onVideo: () => void;
  /** the element holding the post's "Send to phone" (Instagram carousel / post) — scrolled to and highlighted */
  carouselAnchor?: string;
  /** "Carousel" — or "Post" for a single-picture maker */
  carouselLabel?: string;
  /** nothing can be made yet (no slides, no picture) */
  disabledReason?: string | null;
  /** a reminder that blocks nothing, e.g. facts not ticked yet */
  note?: string | null;
  /** another kind of video (e.g. the long research video essay on Characters) */
  extraYoutube?: React.ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState<null | 'instagram' | 'video'>(null);
  const off = !!disabledReason;
  const showCarousel = () => {
    setOpen(null);
    const el = carouselAnchor ? document.getElementById(carouselAnchor) : null;
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('ring-2', 'ring-pink-500', 'rounded-lg');
    setTimeout(() => el.classList.remove('ring-2', 'ring-pink-500', 'rounded-lg'), 2200);
  };
  const showStory = () => {
    showCarousel();
    if (carouselAnchor) window.dispatchEvent(new CustomEvent(OPEN_STORY, { detail: carouselAnchor }));
  };
  const item = (icon: React.ReactNode, title: string, hint: string, on: () => void) => (
    <button onClick={() => { setOpen(null); on(); }} disabled={off} className="flex w-full items-start gap-2 rounded-md px-2.5 py-2 text-left hover:bg-slate-800 disabled:opacity-40">
      <span className="mt-0.5">{icon}</span>
      <span><span className="block text-sm font-semibold text-white">{title}</span><span className="block text-[11px] text-slate-400">{hint}</span></span>
    </button>
  );

  return (
    <div className={`relative flex flex-wrap items-start gap-2 ${className}`}>
      <button onClick={() => setOpen(o => (o === 'instagram' ? null : 'instagram'))} title={disabledReason || 'Instagram: carousel / post, or a Story'}
        className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white ${open === 'instagram' ? 'ring-2 ring-white/40' : ''} bg-gradient-to-r from-fuchsia-600 via-pink-600 to-orange-500 hover:brightness-110`}>
        <Camera className="h-4 w-4" /> Instagram <ChevronDown className="h-3.5 w-3.5" />
      </button>
      <button onClick={() => { if (extraYoutube) { setOpen(o => (o === 'video' ? null : 'video')); return; } setOpen(null); onVideo(); }} disabled={off} title={disabledReason || 'One video for Instagram and YouTube: choose where it goes when you export'}
        className={`flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-40 ${open === 'video' ? 'ring-2 ring-white/40' : ''}`}>
        <Clapperboard className="h-4 w-4" /> Make video {extraYoutube && <ChevronDown className="h-3.5 w-3.5" />}
      </button>
      {off && <span className="self-center text-xs text-amber-400">{disabledReason}</span>}
      {!off && note && <span className="self-center text-xs text-slate-400">{note}</span>}

      {open && (
        <div className="absolute left-0 top-full z-40 mt-1 w-80 rounded-xl border border-slate-700 bg-slate-950 p-1.5 shadow-2xl">
          {open === 'instagram' ? (
            <>
              {item(<Images className="h-4 w-4 text-pink-300" />, carouselLabel, 'The slides you see — then “Send to phone” (QR) and post from the Instagram app', showCarousel)}
              {carouselAnchor && item(<RectangleVertical className="h-4 w-4 text-pink-300" />, 'Story (9:16)', 'These slides as Instagram Story frames — the first one as a teaser, or every slide', showStory)}
            </>
          ) : (
            <>
              {item(<Clapperboard className="h-4 w-4 text-red-300" />, 'Reel / Short', 'One timeline for Instagram and YouTube: your slides, stories, trailer shots, your own videos, music', onVideo)}
              {extraYoutube}
            </>
          )}
          <p className="px-2.5 pb-1 pt-1.5 text-[10px] text-slate-500">Nothing is uploaded — every finished piece has a QR code to save it on your phone.</p>
        </div>
      )}
    </div>
  );
}
