import type React from 'react';
import { API_BASE, apiFetch } from './api';
import { LIB_FONTS } from './themeLibrary';

/** A Reel template learnt from a viral Short (the backend's ReelTemplate). */
export interface CaptionStyle {
  font: string; look: string; weight: 'regular' | 'bold' | 'black'; case: 'upper' | 'title' | 'sentence' | 'lower';
  color: string; highlight: string | null; outline: boolean; box: boolean; position: 'top' | 'middle' | 'bottom';
  size: 'small' | 'medium' | 'large'; wordsPerCaption: number; animation: 'none' | 'pop' | 'word-by-word' | 'typewriter' | 'slide';
}
export interface ReelTemplate {
  id: string; url: string; title: string; channel: string | null; views: number | null; film: string | null; madeAt: string; model: string;
  format: 'clip-edit' | 'talking-review' | 'list' | 'fan-edit' | 'explainer' | 'other';
  duration: number; cuts: number[]; shots: number[];
  beats: Array<{ from: number; to: number; name: string; what: string }>;
  hook: { text: string; pattern: string };
  captions: CaptionStyle;
  texts: Array<{ at: number; text: string }>;
  fun: Array<{ at: number; kind: string; what: string; mood: string; search: string }>;
  music: { kind: string; name: string | null; energy: 'low' | 'medium' | 'high'; drops: number[] };
  transitions: string[]; pace: string; why: string[]; tips: string[];
  /** where the creator's face / the film footage sit over time (older templates have none) */
  layout?: LayoutSeg[];
  /** its editing, in the timeline's own tools (older ones: worked out from what was written down) */
  edit?: ReelEdit;
  /** read from a video of yours (its ref) instead of a link */
  ref?: string;
}
/** at = seconds in that Reel */
export interface ReelEdit {
  /** 'ai' = watched for its editing, 'plain' = measured or worked out */
  by: 'ai' | 'plain';
  look: { id: string; amt: number } | null;
  effects: Array<{ id: string; k: number }>;
  joins: Array<{ at: number; type: string; d: number }>;
  moves: Array<{ at: number; id: string; k: number }>;
  speeds: Array<{ at: number; x?: number; ramp?: string }>;
  enter: string | null; leave: string | null;
  /** clever things in it, in words */
  tricks: string[];
}
/** full = only the person, film = only footage, split = person in one half, pip = person in a small window */
export interface LayoutSeg { from: number; to: number; mode: 'full' | 'film' | 'split' | 'pip'; face: 'top' | 'bottom' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'; round: boolean }
export interface FunMoment {
  at: number; kind: string; what: string; mood: string; effect?: boolean; note?: string;
  sounds: Array<{ id: string; name: string; source: string }>;
  clips: Array<{ id: string; name: string }>;
  gifs: Array<{ id: string; title: string; preview: string; inLibrary: boolean }>;
}

export const FORMAT_LABEL: Record<ReelTemplate['format'], string> = {
  'clip-edit': 'Clip edit', 'talking-review': 'Talking review', list: 'List / countdown', 'fan-edit': 'Fan edit', explainer: 'Explainer', other: 'Other',
};

const FONTS: Record<string, { css: string; label: string }> = {
  anton: { css: LIB_FONTS.anton, label: 'Anton' }, bebas: { css: LIB_FONTS.bebas, label: 'Bebas Neue' }, oswald: { css: LIB_FONTS.oswald, label: 'Oswald' },
  teko: { css: LIB_FONTS.teko, label: 'Teko' }, archivo: { css: LIB_FONTS.archivo, label: 'Archivo Black' }, poppins: { css: LIB_FONTS.poppins, label: 'Poppins' },
  geist: { css: 'var(--font-geist-sans), "Segoe UI", sans-serif', label: 'Geist' }, bungee: { css: LIB_FONTS.bungee, label: 'Bungee' },
  russo: { css: LIB_FONTS.russo, label: 'Russo One' }, orbitron: { css: LIB_FONTS.orbitron, label: 'Orbitron' }, stencil: { css: LIB_FONTS.stencil, label: 'Black Ops One' },
  playfair: { css: LIB_FONTS.playfair, label: 'Playfair' }, abril: { css: LIB_FONTS.abril, label: 'Abril Fatface' }, slab: { css: LIB_FONTS.slab, label: 'Alfa Slab' },
  cinzel: { css: LIB_FONTS.cinzel, label: 'Cinzel' }, creepster: { css: 'var(--font-creepster), Impact, cursive', label: 'Creepster' },
  righteous: { css: LIB_FONTS.righteous, label: 'Righteous' }, marker: { css: LIB_FONTS.marker, label: 'Permanent Marker' },
  pacifico: { css: LIB_FONTS.pacifico, label: 'Pacifico' }, dancing: { css: LIB_FONTS.dancing, label: 'Dancing Script' },
  typewriter: { css: LIB_FONTS.typewriter, label: 'Special Elite' }, monoton: { css: LIB_FONTS.monoton, label: 'Monoton' },
};
export const fontOf = (id: string) => FONTS[id] || FONTS.poppins;

/** 0 = black … 1 = white (relative luminance of a #RRGGBB colour) */
export function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return 1;
  const [r, g, b] = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The template's caption look as CSS, at a 1080-wide frame (scale it for previews). */
export function captionCss(c: CaptionStyle, scale = 1): React.CSSProperties {
  const size = { small: 46, medium: 64, large: 88 }[c.size] * scale;
  return {
    fontFamily: fontOf(c.font).css,
    fontWeight: c.weight === 'black' ? 900 : c.weight === 'bold' ? 700 : 400,
    fontSize: size,
    lineHeight: 1.1,
    color: c.color,
    textTransform: c.case === 'upper' ? 'uppercase' : c.case === 'lower' ? 'lowercase' : c.case === 'title' ? 'capitalize' : 'none',
    textAlign: 'center',
    ...(c.outline ? { WebkitTextStroke: `${Math.max(1, 3 * scale)}px #000`, paintOrder: 'stroke fill' } : {}),
    // a box behind the text: dark under light text (white, yellow …), white under dark text — always readable
    ...(c.box ? { background: luminance(c.color) > 0.45 ? 'rgba(0,0,0,0.85)' : '#FFFFFF', padding: `${6 * scale}px ${14 * scale}px`, borderRadius: 8 * scale } : { textShadow: `0 ${3 * scale}px ${12 * scale}px rgba(0,0,0,0.75)` }),
  };
}

async function json<T>(r: Response): Promise<T> {
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { message?: string }).message || `Failed (${r.status})`);
  return j as T;
}
const post = (body: unknown) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const templatesApi = {
  list: () => apiFetch('/reels/templates').then(r => json<ReelTemplate[]>(r)),
  /** Gemini watches the Short (~1–3 min the first time; saved afterwards). */
  make: (b: { url: string; title?: string; channel?: string; views?: number; seconds?: number; film?: string }, force = false) =>
    apiFetch(`/reels/templates${force ? '?force=true' : ''}`, post(b), 0).then(r => json<ReelTemplate>(r)),
  /** a Reel you have as a video: its cuts and colours are measured, and the AI watches it when it can */
  fromFile: (b: { ref: string; title?: string }) => apiFetch('/reels/templates/file', post(b), 0).then(r => json<ReelTemplate & { note?: string }>(r)),
  /** texts for your film in its style, and sounds / GIFs at its moments */
  plan: (id: string, b: { film: { title: string; year?: string }; lang: string; seconds: number }) => apiFetch(`/reels/templates/${id}/reel`, post(b), 0).then(r => json<ReelPlanT>(r)),
  rhythm: (id: string, seconds?: number) => apiFetch(`/reels/templates/${id}/rhythm${seconds ? `?seconds=${seconds}` : ''}`).then(r => json<{ lengths: number[]; from: number; duration: number }>(r)),
  fun: (id: string) => apiFetch(`/reels/templates/${id}/fun`, undefined, 0).then(r => json<{ moments: FunMoment[] }>(r)),
  remove: (id: string) => apiFetch(`/reels/templates/${id}`, { method: 'DELETE' }).then(r => json<{ ok: boolean }>(r)),
  /** a GIPHY GIF into your Fun library (then it can go into any Reel) */
  addGif: (id: string, mood?: string) => apiFetch('/reels/fun/giphy', post({ id, mood }), 0).then(r => json<{ id: string }>(r)),
};

export interface ReelPlanT { ai: boolean; message: string | null; captions: Array<{ start: number; end: number; text: string }>; fun: Array<{ at: number; kind: 'sound' | 'gif'; what: string; id: string | null; name: string | null }> }
export const tplThumb = (t: Pick<ReelTemplate, 'id' | 'ref'>) => (t.ref ? `${API_BASE}/reel-media/thumb?ref=${encodeURIComponent(t.ref)}&t=1` : `https://i.ytimg.com/vi/${t.id}/hqdefault.jpg`);
