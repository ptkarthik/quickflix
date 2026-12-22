'use client';
import React, { useState } from 'react';
import { Camera, ChevronDown, Clapperboard, Images, PlaySquare, RectangleVertical, Smartphone, Tv } from 'lucide-react';

/** "Story (9:16)" in the Instagram menu opens the Story maker inside this anchor (see StoryShare) */
export const OPEN_STORY = 'cineai:open-story';

/** what a video is made for — fixes its shape and what the share panel offers */
export type ReelTarget = 'instagram' | 'youtube-short' | 'youtube-video';
export const TARGET_LABEL: Record<ReelTarget, string> = {
  instagram: 'Instagram Reel',
  'youtube-short': 'YouTube Short',
  'youtube-video': 'YouTube video',
};

/**
 * The same two buttons in every section: Instagram (carousel / post, or Reel) and YouTube (Shorts or a regular
 * video). Every video opens the Reel maker with all its editing options, in the right shape for where it goes.
 * Nothing is uploaded — each finished piece gets a QR code for your phone.
 */
export function PlatformBar({ onVideo, carouselAnchor, carouselLabel = 'Carousel', disabledReason, note, extraYoutube, className = '' }: {
  /** open the Reel maker for this target */
  onVideo: (t: ReelTarget) => void;
  /** the element holding the post's "Send to phone" (Instagram carousel / post) — scrolled to and highlighted */
  carouselAnchor?: string;
  /** "Carousel" — or "Post" for a single-picture maker */
  carouselLabel?: string;
  /** nothing can be made yet (no slides, no picture) */
  disabledReason?: string | null;
  /** a reminder that blocks nothing, e.g. facts not ticked yet */
  note?: string | null;
  /** more YouTube choices (e.g. the long research video essay on Characters) */
  extraYoutube?: React.ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState<null | 'instagram' | 'youtube'>(null);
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
      <button onClick={() => setOpen(o => (o === 'instagram' ? null : 'instagram'))} title={disabledReason || 'Instagram: carousel / post, or a Reel'}
        className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white ${open === 'instagram' ? 'ring-2 ring-white/40' : ''} bg-gradient-to-r from-fuchsia-600 via-pink-600 to-orange-500 hover:brightness-110`}>
        <Camera className="h-4 w-4" /> Instagram <ChevronDown className="h-3.5 w-3.5" />
      </button>
      <button onClick={() => setOpen(o => (o === 'youtube' ? null : 'youtube'))} title={disabledReason || 'YouTube: Shorts or a regular video'}
        className={`flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 ${open === 'youtube' ? 'ring-2 ring-white/40' : ''}`}>
        <PlaySquare className="h-4 w-4" /> YouTube <ChevronDown className="h-3.5 w-3.5" />
      </button>
      {off && <span className="self-center text-xs text-amber-400">{disabledReason}</span>}
      {!off && note && <span className="self-center text-xs text-slate-400">{note}</span>}

      {open && (
        <div className="absolute left-0 top-full z-40 mt-1 w-80 rounded-xl border border-slate-700 bg-slate-950 p-1.5 shadow-2xl">
          {open === 'instagram' ? (
            <>
              {item(<Images className="h-4 w-4 text-pink-300" />, carouselLabel, 'The slides you see — then “Send to phone” (QR) and post from the Instagram app', showCarousel)}
              {carouselAnchor && item(<RectangleVertical className="h-4 w-4 text-pink-300" />, 'Story (9:16)', 'These slides as Instagram Story frames — the first one as a teaser, or every slide', showStory)}
              {item(<Clapperboard className="h-4 w-4 text-pink-300" />, 'Reel', 'One timeline, ready to make: your slides, stories, trailer shots, your own videos, music', () => onVideo('instagram'))}
            </>
          ) : (
            <>
              {item(<Smartphone className="h-4 w-4 text-red-300" />, 'Shorts', '9:16 vertical video — title & description checked against the sources', () => onVideo('youtube-short'))}
              {item(<Tv className="h-4 w-4 text-red-300" />, 'Regular video', '16:9 wide video — all the same editing options, YouTube title & description', () => onVideo('youtube-video'))}
              {extraYoutube}
            </>
          )}
          <p className="px-2.5 pb-1 pt-1.5 text-[10px] text-slate-500">Nothing is uploaded — every finished piece has a QR code to save it on your phone.</p>
        </div>
      )}
    </div>
  );
}
