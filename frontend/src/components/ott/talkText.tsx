import React from 'react';

/** An on-screen text you place on the timeline (times in your recording). */
export interface OnText { key: number; at: number; dur: number; text: string; style: TextStyleId; pos: TextPos; size: TextSize }
export const TEXT_STYLES = [
  { id: 'pill', label: 'White sticker' },
  { id: 'accent', label: 'Brand colour box' },
  { id: 'outline', label: 'Big outline' },
  { id: 'shadow', label: 'Soft shadow' },
  { id: 'banner', label: 'Dark banner' },
] as const;
export type TextStyleId = (typeof TEXT_STYLES)[number]['id'];
export const TEXT_POS = [
  { id: 'top', label: 'Top', y: 0.16 },
  { id: 'middle', label: 'Middle', y: 0.44 },
  { id: 'lower', label: 'Lower', y: 0.74 },
] as const;
export type TextPos = (typeof TEXT_POS)[number]['id'];
export const TEXT_SIZES = { s: 60, m: 80, l: 104 } as const;
export type TextSize = keyof typeof TEXT_SIZES;
/** the exported picture of a text: this size, centred at x 0.5 and the position's y */
export const TEXT_W = 900;
export const TEXT_H = 300;

/**
 * One text chip. `u` turns a size in pixels of the 1080-wide Reel into CSS units — px for the exported picture,
 * container-width units for the live preview — so both look the same.
 */
export function TextChip({ t, accent, u }: { t: Pick<OnText, 'text' | 'style' | 'size'>; accent: string; u: (px: number) => string }) {
  const fs = TEXT_SIZES[t.size] * (t.text.length > 22 ? 0.78 : 1);
  const base: React.CSSProperties = { fontSize: u(fs), fontWeight: 900, lineHeight: 1.08, textAlign: 'center', maxWidth: u(TEXT_W - 30), display: 'inline-block', fontFamily: 'var(--font-geist-sans), "Segoe UI", "Nirmala UI", sans-serif', overflowWrap: 'anywhere' };
  const look: React.CSSProperties =
    t.style === 'pill' ? { background: '#fff', color: '#000', border: `${u(7)} solid #000`, borderRadius: u(26), padding: `${u(10)} ${u(30)}`, boxShadow: `${u(9)} ${u(9)} 0 #000`, textTransform: 'uppercase', transform: 'rotate(-3deg)' }
    : t.style === 'accent' ? { background: accent, color: '#000', borderRadius: u(18), padding: `${u(12)} ${u(30)}` }
    : t.style === 'outline' ? { color: '#fff', WebkitTextStroke: `${u(5)} #000`, paintOrder: 'stroke fill', textTransform: 'uppercase', textShadow: `0 ${u(5)} ${u(16)} rgba(0,0,0,0.6)` }
    : t.style === 'shadow' ? { color: '#fff', textShadow: `0 ${u(4)} ${u(20)} rgba(0,0,0,0.95), 0 0 ${u(6)} rgba(0,0,0,0.9)` }
    : { background: 'rgba(0,0,0,0.72)', color: '#fff', padding: `${u(12)} ${u(34)}`, borderLeft: `${u(12)} solid ${accent}` };
  return <span style={{ ...base, ...look }}>{t.text}</span>;
}
