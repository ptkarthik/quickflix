/**
 * The finished video's shape: Instagram Reel (9:16, default), feed post (4:5), square (1:1) or YouTube / wide (16:9).
 * Every picture is designed 1080×1920 (cover, story slides, ending) or 1080×1350 (post slides). In a shorter shape a
 * tall card keeps its middle 1080×1440 (where its text is — the grid-safe area) and sits on a blurred copy of itself.
 */
export type Shape = '9:16' | '4:5' | '1:1' | '16:9';
export interface Size { w: number; h: number }

export const SHAPES: Record<Shape, Size> = {
  '9:16': { w: 1080, h: 1920 },
  '4:5': { w: 1080, h: 1350 },
  '1:1': { w: 1080, h: 1080 },
  '16:9': { w: 1920, h: 1080 },
};
export const REEL: Size = SHAPES['9:16'];

export const isShape = (v: unknown): v is Shape => typeof v === 'string' && v in SHAPES;
export const sizeOf = (v: unknown): Size => (isShape(v) ? SHAPES[v] : REEL);
const tall = (s: Size) => s.h / s.w > 1.7;

/** a tall card in a shorter shape: keep its middle 3:4 (taller pictures only — a 4:5 post slide stays whole) */
export const safeCrop = (s: Size) => (tall(s) ? '' : `crop=iw:'min(ih,trunc(iw*4/3/2)*2)',`);

/**
 * A picture → the whole frame: blurred copy behind, the picture whole in front (scaled to fit).
 * `k` scales the work size (2 = twice the size, for a smooth zoom afterwards).
 */
export function fitOnBlur(input: string, s: Size, out: string, tag: string, k = 1, look = 'eq=brightness=-0.12'): string {
  const w = s.w * k;
  const h = s.h * k;
  // blurred small, then made big again: looks the same, many times faster
  const sw = Math.round(s.w / 8) * 2;
  const sh = Math.round(s.h / 8) * 2;
  return `${input}split[${tag}a][${tag}b];`
    + `[${tag}a]scale=${sw}:${sh}:force_original_aspect_ratio=increase,crop=${sw}:${sh},gblur=sigma=${(Math.min(sw, sh) / 34).toFixed(1)},${look},scale=${w}:${h}[${tag}g];`
    + `[${tag}b]${safeCrop(s)}scale=${w}:${h}:force_original_aspect_ratio=decrease:force_divisible_by=2[${tag}f];`
    + `[${tag}g][${tag}f]overlay=(W-w)/2:(H-h)/2${out}`;
}
