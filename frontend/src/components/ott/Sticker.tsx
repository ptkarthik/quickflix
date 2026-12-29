import React from 'react';
import { useTall } from './OttSlides';

/** The special stickers on slides: drawn (not emojis or pictures), so they look the same everywhere and cost nothing. */
export const STICKER_SHAPES = [
  { id: 'seal', label: 'Gold seal' }, { id: 'stamp', label: 'Ink stamp' }, { id: 'flag', label: 'Ribbon' }, { id: 'pop', label: 'Comic pop' }, { id: 'film', label: 'Film reel' }, { id: 'neon', label: 'Neon sign' },
] as const;
export type StickerShape = (typeof STICKER_SHAPES)[number]['id'];
/** 'auto' = each post gets its own shape */
export type StickerChoice = 'auto' | 'off' | StickerShape;
export const stickerShape = (choice: StickerChoice, seed: string): StickerShape | null => {
  if (choice === 'off') return null;
  if (STICKER_SHAPES.some(s => s.id === choice)) return choice as StickerShape;
  let h = 7; for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return STICKER_SHAPES[h % STICKER_SHAPES.length].id;
};

const star = (points: number, outer: number, inner: number, jag = 0) => Array.from({ length: points * 2 }, (_, i) => {
  const r = i % 2 ? inner : outer - (jag && i % 4 ? jag : 0); const a = (Math.PI * i) / points - Math.PI / 2;
  return `${(100 + r * Math.cos(a)).toFixed(1)},${(100 + r * Math.sin(a)).toFixed(1)}`;
}).join(' ');
const FONT = '"Arial Black", "Segoe UI Black", Impact, sans-serif';

/** two short lines ("MUST|WATCH"): the longer one decides the size, so both always fit */
function Words({ text, color, width, y = 100, stroke }: { text: string; color: string; width: number; y?: number; stroke?: string }) {
  const [a, b = ''] = text.split('|');
  const size = (s: string) => Math.min(b ? 40 : 52, width / Math.max(2, s.length * 0.72));
  const one = size(a), two = size(b); const gap = 5; const h = b ? one * 0.74 + gap + two * 0.74 : one * 0.74;
  const common = { textAnchor: 'middle' as const, fontFamily: FONT, fontWeight: 900, fill: color, ...(stroke ? { stroke, strokeWidth: 6, paintOrder: 'stroke' as const, strokeLinejoin: 'round' as const } : {}) };
  return (<>
    <text x="100" y={y - h / 2 + one * 0.74} fontSize={one} {...common}>{a}</text>
    {b && <text x="100" y={y + h / 2} fontSize={two} {...common}>{b}</text>}
  </>);
}

export function Sticker({ text, shape, accent = '#FACC15', size = 230 }: { text: string; shape: StickerShape; accent?: string; size?: number }) {
  const tilt = shape === 'stamp' ? -12 : shape === 'flag' ? 0 : 8;
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" role="img" aria-label={text.replace('|', ' ')} style={{ display: 'block', overflow: 'visible', transform: `rotate(${tilt}deg)`, filter: 'drop-shadow(0 8px 14px rgba(0,0,0,0.55))' }}>
      {shape === 'seal' && <><polygon points={star(20, 98, 86)} fill="#F5C542" /><circle cx="100" cy="100" r="78" fill="#111" /><circle cx="100" cy="100" r="71" fill="none" stroke="#F5C542" strokeWidth="2.5" strokeDasharray="2 5" strokeLinecap="round" /><Words text={text} color="#F5C542" width={118} /></>}
      {shape === 'stamp' && <><circle cx="100" cy="100" r="92" fill="#FBF6E9" /><circle cx="100" cy="100" r="84" fill="none" stroke="#12406B" strokeWidth="6" /><circle cx="100" cy="100" r="74" fill="none" stroke="#12406B" strokeWidth="2" /><Words text={text} color="#12406B" width={120} /></>}
      {shape === 'flag' && <><path d="M38 0h124v178l-62-34-62 34z" fill={accent} /><path d="M47 0h106v163l-53-29-53 29z" fill="none" stroke="#111" strokeWidth="2.5" strokeDasharray="6 5" /><Words text={text} color="#111" width={98} y={76} /></>}
      {shape === 'pop' && <><polygon points={star(13, 100, 74, 10)} fill="#fff" stroke="#111" strokeWidth="6" strokeLinejoin="round" /><polygon points={star(13, 88, 68, 8)} fill="#FFD60A" /><Words text={text} color="#111" width={112} /></>}
      {shape === 'film' && <><circle cx="100" cy="100" r="96" fill="#111" stroke="#fff" strokeWidth="4" />{Array.from({ length: 12 }, (_, i) => <circle key={i} cx={(100 + 82 * Math.cos((i * Math.PI) / 6)).toFixed(1)} cy={(100 + 82 * Math.sin((i * Math.PI) / 6)).toFixed(1)} r="8" fill="#fff" />)}<circle cx="100" cy="100" r="66" fill={accent} /><Words text={text} color="#111" width={104} /></>}
      {shape === 'neon' && <><rect x="6" y="36" width="188" height="128" rx="26" fill="#0B0B1E" /><rect x="16" y="46" width="168" height="108" rx="18" fill="none" stroke="#22D3EE" strokeWidth="5" /><rect x="16" y="46" width="168" height="108" rx="18" fill="none" stroke="#fff" strokeWidth="1.5" /><Words text={text} color="#fff" width={136} stroke="#DB2777" /></>}
    </svg>
  );
}

/** in the top right corner of a slide: opposite the number, away from the words below the picture */
export function CornerSticker({ children }: { children: React.ReactNode }) {
  const { pad } = useTall();
  return <div style={{ position: 'absolute', top: 34 + pad, right: 34, zIndex: 3 }}>{children}</div>;
}
