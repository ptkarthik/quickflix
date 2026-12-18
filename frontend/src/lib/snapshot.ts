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

export const toJpeg = (node: HTMLElement, o?: Options) => h2i.toJpeg(node, safe(o));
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
