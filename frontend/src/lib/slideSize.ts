/** The shapes a finished carousel can be saved in. Slides are designed 1080×1350; another shape keeps the whole slide. */
export interface SlideSize { w: number; h: number }
export const DESIGNED: SlideSize = { w: 1080, h: 1350 };
export const SLIDE_SIZES: Array<SlideSize & { name: string }> = [
  { ...DESIGNED, name: '4:5 · 1080×1350' }, { w: 1080, h: 1080, name: '1:1 · 1080×1080' },
  { w: 1080, h: 1920, name: '9:16 · 1080×1920' }, { w: 1920, h: 1080, name: '16:9 · 1920×1080' },
];
const even = (n: number) => Math.round(Math.min(4096, Math.max(320, Number.isFinite(n) ? n : 1080)) / 2) * 2;
export const soundSize = (s: Partial<SlideSize> | null | undefined): SlideSize => (s?.w && s?.h ? { w: even(s.w), h: even(s.h) } : DESIGNED);
export const isDesigned = (s: SlideSize) => s.w === DESIGNED.w && s.h === DESIGNED.h;
/** Instagram takes carousel pictures from 4:5 to 1.91:1 only */
export const instagramTakes = (s: SlideSize) => s.w / s.h >= 0.8 - 1e-6 && s.w / s.h <= 1.91;
/** Where the whole slide stands in the new shape. */
export function placeWhole(from: SlideSize, to: SlideSize) {
  const k = Math.min(to.w / from.w, to.h / from.h), w = from.w * k, h = from.h * k;
  return { x: (to.w - w) / 2, y: (to.h - h) / 2, w, h };
}
/** The slide whole in the wanted shape, on a soft copy of itself. */
export async function reshape(blob: Blob, size: SlideSize): Promise<Blob> {
  const img = await createImageBitmap(blob);
  try {
    if (img.width === size.w && img.height === size.h) return blob;
    const c = document.createElement('canvas');
    c.width = size.w; c.height = size.h;
    const g = c.getContext('2d');
    if (!g) throw new Error('This browser can’t change the size of the pictures.');
    const k = Math.max(size.w / img.width, size.h / img.height) * 1.15, w = img.width * k, h = img.height * k;
    g.filter = `blur(${Math.round(Math.min(size.w, size.h) / 28)}px) brightness(0.6)`;
    g.drawImage(img, (size.w - w) / 2, (size.h - h) / 2, w, h);
    g.filter = 'none';
    const p = placeWhole({ w: img.width, h: img.height }, size);
    g.drawImage(img, p.x, p.y, p.w, p.h);
    return await new Promise<Blob>((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('The picture couldn’t be saved in that size.'))), 'image/jpeg', 0.95));
  } finally { img.close(); }
}
