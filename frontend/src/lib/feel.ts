import { TITLES } from './autoFill';
import type { GenreMood } from './reelHooks';
import { layerFrom, newKey, type Layer, type MediaItem } from './reelTimeline';

/** The stickers, short sounds and text styles “Edit it for me” can ask for (backend: reels/editor.util.ts, FEELS, BLIPS, TONES). All free to use. */
export const STICKERS: Record<string, string> = {
  laugh: 'e-1f602', love: 'e-1f60d', wow: 'e-1f92f', sad: 'e-1f972', cry: 'e-1f62d', fire: 'e-1f525', clap: 'e-1f44f', scared: 'e-1f631', think: 'e-1f914', star: 'e-1f929', power: 'e-1f4a5', party: 'e-1f389', ticket: 'e-1f37f', bad: 'e-1f644',
};
export const SOUNDS: Record<string, string> = { whoosh: 'syn-whoosh', impact: 'syn-impact', riser: 'syn-riser', ding: 'syn-ding', shutter: 'syn-shutter', heartbeat: 'syn-heartbeat', sparkle: 'syn-sparkle', drop: 'syn-sub-drop' };
export const STICK = 'feel-', BLIP = 'blip-';

/** the two effects key texts take turns with, and the hook's own */
export function textStyles(tone?: string): { hook: string; texts: [string, string] } {
  if (!tone || tone === 'any' || !(tone in TITLES)) return { hook: 'slam', texts: ['sweep', 'focus'] };
  const texts = TITLES[tone as GenreMood];
  return { hook: texts[0], texts };
}
/** beside your face: over the subtitles, under the key texts */
export const stickerLayer = (x: MediaItem, at: number, len: number, k: number): Layer => ({ ...layerFrom(x, at), id: `${STICK}${newKey()}`, len, box: { x: k % 2 ? 0.06 : 0.74, y: 0.36, w: 0.2, h: 0.1125 }, fx: { enter: 'slam', leave: 'fade', loop: 'float' } });
/** far under the voice */
export const blipLayer = (x: MediaItem, at: number): Layer => ({ ...layerFrom(x, at), id: `${BLIP}${newKey()}`, len: Math.round(Math.min(x.secs || 1.5, 2) * 100) / 100, volume: 0.22 });
