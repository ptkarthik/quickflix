/**
 * The app's picture export (html-to-image), made safe: when one picture on a slide can't be loaded (a dead web link,
 * a site with a broken certificate…), it's drawn as a dark placeholder instead of the whole export failing — so a
 * post, a Reel or "Send to phone" never breaks because of a single picture. Same functions, same options.
 */
import * as h2i from 'html-to-image';

type Options = NonNullable<Parameters<typeof h2i.toJpeg>[1]>;

/** a dark 1×1 PNG — the stand-in for a picture that didn't load */
export const BROKEN_PICTURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

/**
 * includeQueryParams matters: pictures come through /api/proxy-image?url=…, and html-to-image remembers each one by its address
 * WITHOUT the part after "?" — so every film would get the first film's poster.
 */
const safe = (o?: Options): Options => ({ imagePlaceholder: BROKEN_PICTURE, includeQueryParams: true, ...(o || {}) });

/**
 * Pictures are always saved at full JPEG quality. Below 100 the browser halves the colour detail (4:2:0), which smears
 * the edges of coloured text — yellow headings, accent lines — so every font looked a little blurry, and Instagram then
 * compresses it once more. At 100 the colour stays full (measured: worst text-edge error 132 → 6), for about twice the size.
 */
export const JPEG_QUALITY = 1;

/** A slide's own design (not only its picture): its elements with every style on them, so it can be opened and changed. */
export interface Design { svg: string; w: number; h: number }
let recording: Array<Design & { size: number }> | null = null;

const PREFIX = 'data:image/svg+xml;charset=utf-8,';
/** the page has the fonts already: they'd only make it heavy */
const lighter = (url: string) => decodeURIComponent(url.slice(PREFIX.length)).replace(/<style[^>]*>[\s\S]*?<\/style>/g, m => (m.includes('@font-face') ? '' : m));
export const designOf = async (node: HTMLElement, w: number, h: number): Promise<Design> => ({ svg: lighter(await h2i.toSvg(node, safe({ width: w, height: h }))), w, h });

export async function toJpeg(node: HTMLElement, o?: Options): Promise<string> {
  const list = recording;
  if (!list || !o?.width || !o.height || (o.pixelRatio ?? 0) !== 1) return h2i.toJpeg(node, { ...safe(o), quality: JPEG_QUALITY });
  // the same steps as h2i.toJpeg, but the drawing in between is kept
  const url = await h2i.toSvg(node, safe(o));
  const img = new Image();
  await new Promise<void>((ok, no) => { img.onload = () => ok(); img.onerror = () => no(new Error('The slide couldn’t be drawn.')); img.src = url; });
  await img.decode().catch(() => null);
  const c = document.createElement('canvas');
  c.width = o.width; c.height = o.height;
  const g = c.getContext('2d')!;
  if (o.backgroundColor) { g.fillStyle = o.backgroundColor; g.fillRect(0, 0, c.width, c.height); }
  g.drawImage(img, 0, 0, c.width, c.height);
  const jpg = c.toDataURL('image/jpeg', JPEG_QUALITY);
  const b64 = jpg.slice(jpg.indexOf(',') + 1);
  list.push({ svg: lighter(url), w: o.width, h: o.height, size: (b64.length * 3) / 4 - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0) });
  return jpg;
}
/** Draws the slides as usual and also returns the design of each (null = it's a picture, like one you uploaded). */
export async function withDesigns(draw: () => Promise<Blob[]>): Promise<{ blobs: Blob[]; designs: Array<Design | null> }> {
  const list: Array<Design & { size: number }> = [];
  recording = list;
  try {
    const blobs = await draw();
    let from = 0;
    return { blobs, designs: blobs.map(b => { const k = list.findIndex((r, i) => i >= from && r.size === b.size); if (k < 0) return null; from = k + 1; return list[k]; }) };
  } finally { recording = null; }
}
export const toPng = (node: HTMLElement, o?: Options) => h2i.toPng(node, safe(o));
export const toBlob = (node: HTMLElement, o?: Options) => h2i.toBlob(node, safe(o));
export const toCanvas = (node: HTMLElement, o?: Options) => h2i.toCanvas(node, safe(o));

/** Does this picture load (through the app's proxy, as the export loads it)? */
export function pictureLoads(url: string, timeoutMs = 12000): Promise<boolean> {
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const t = setTimeout(() => { img.src = ''; resolve(false); }, timeoutMs);
    img.onload = () => { clearTimeout(t); resolve(img.naturalWidth > 1); };
    img.onerror = () => { clearTimeout(t); resolve(false); };
    img.src = url;
  });
}
