/**
 * A slide opened into its parts, like a clip in an editing program: every text, picture and box on it can be changed on its
 * own. A part is known by its place in the slide; only what you changed is kept, and the slide is drawn again from it.
 */
import { toJpeg, type Design } from '@/lib/snapshot';
import { poseAt, type Fx, type Key, type Pose } from '@/lib/pro-core';

export interface PartEdit {
  /** what it was (kind and words): your change is only used where it still fits */
  was?: string;
  /** moved (pixels of a 1080-wide slide), size (1 = as it was), turned (degrees), visible 0–1 */
  x?: number; y?: number; s?: number; r?: number; o?: number;
  hidden?: boolean; blend?: string;
  text?: string; font?: string; size?: number; color?: string; bold?: boolean; italic?: boolean; caps?: boolean; align?: 'left' | 'center' | 'right';
  /** hundredths of a letter / of the letter height */
  spacing?: number; line?: number;
  stroke?: string; strokeW?: number; glow?: string; shadow?: number;
  /** '' = none */
  bg?: string; radius?: number;
  /** another picture (data address) and how it looks */
  src?: string; flip?: boolean; bright?: number; contrast?: number; sat?: number; blur?: number;
}
export type Art = Record<string, PartEdit>;
export type PartKind = 'text' | 'picture' | 'box' | 'icon';
export interface Part { key: string; kind: PartKind; name: string; was: string; /** it fills the slide (a background) */ whole: boolean; text?: string; size?: number; color?: string; bold?: boolean; italic?: boolean; caps?: boolean; align?: string; radius?: number; bg?: string }

const FONT_CSS = (id: string) => `var(--font-${id})`;
const SEE = (c: string) => { const m = /rgba?\(([^)]+)\)/.exec(c); const v = m ? m[1].split(/[ ,/]+/).map(Number) : []; return v.length >= 3 && (v[3] ?? 1) > 0.02; };
export const hexOf = (c: string) => { const m = /rgba?\(([^)]+)\)/.exec(c); return m ? `#${m[1].split(/[ ,/]+/).slice(0, 3).map(v => Math.round(Number(v)).toString(16).padStart(2, '0')).join('')}` : '#ffffff'; };

const made = new Map<string, HTMLElement>();
function build(d: Design): HTMLElement {
  let t = made.get(d.svg);
  if (!t) {
    const doc = new DOMParser().parseFromString(d.svg, 'image/svg+xml');
    const el = doc.querySelector('foreignObject')?.firstElementChild;
    if (!el || doc.querySelector('parsererror')) throw new Error('This slide can’t be opened.');
    t = document.importNode(el, true) as HTMLElement;
    // the export makes letters a hair smaller each time: put back what it took
    for (const x of [t, ...t.querySelectorAll<HTMLElement>('*')]) { const f = x.style?.fontSize; if (f && /\.9px$/.test(f)) x.style.fontSize = `${Math.round(parseFloat(f) + 0.1)}px`; }
    Object.assign(t.style, { position: 'relative', left: '0px', top: '0px', right: 'auto', bottom: 'auto', margin: '0px', visibility: 'visible' });
    if (made.size > 40) made.delete(made.keys().next().value!);
    made.set(d.svg, t);
  }
  return t.cloneNode(true) as HTMLElement;
}

/** Where the words of a slide are, as parts of its width and height (nothing on the page changes). */
export function wordBoxes(d: Design): Array<{ x: number; y: number; w: number; h: number }> {
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:-40000px;top:0;width:${d.w}px;height:${d.h}px;pointer-events:none`;
  document.body.appendChild(host);
  try {
    const root = build(d);
    host.appendChild(root);
    const o = root.getBoundingClientRect();
    const out: Array<{ x: number; y: number; w: number; h: number }> = [];
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.textContent?.trim() || n.parentElement?.closest('style')) continue;
      const r = document.createRange();
      r.selectNodeContents(n);
      for (const b of r.getClientRects()) if (b.width > 2 && b.height > 2) out.push({ x: (b.left - o.left) / d.w, y: (b.top - o.top) / d.h, w: b.width / d.w, h: b.height / d.h });
    }
    return out;
  } catch { return []; } finally { host.remove(); }
}

/** One opened slide on the page. */
export class OpenSlide {
  root: HTMLElement;
  parts: Part[] = [];
  private els: HTMLElement[];
  private css = new Map<HTMLElement, string>();
  private words = new Map<HTMLElement, string>();
  private pics = new Map<HTMLElement, string>();
  constructor(host: HTMLElement, public design: Design) {
    this.root = build(design);
    host.replaceChildren(this.root);
    this.els = [...this.root.querySelectorAll<HTMLElement>('*')].filter(e => e.tagName.toUpperCase() !== 'STYLE');
    this.scan();
  }
  el(key: string | null | undefined): HTMLElement | null { return key ? this.els[Number(key)] || null : null; }

  private scan() {
    const inside = new Set<Element>();
    const { w, h } = this.design;
    this.els.forEach((e, n) => {
      if (inside.has(e) || !e.style) return;
      const tag = e.tagName.toUpperCase();
      const s = e.style;
      if (s.display === 'none' || s.opacity === '0' || s.visibility === 'hidden') { e.querySelectorAll('*').forEach(x => inside.add(x)); return; }
      const direct = [...e.childNodes].some(c => c.nodeType === 3 && c.textContent!.trim());
      const ew = e.offsetWidth ?? parseFloat(s.width), eh = e.offsetHeight ?? parseFloat(s.height);
      const whole = ew >= w * 0.85 && eh >= h * 0.85;
      const image = s.backgroundImage && s.backgroundImage !== 'none' ? s.backgroundImage : '';
      let kind: PartKind | null = null;
      if (tag === 'SVG') kind = 'icon';
      else if (direct) kind = 'text';
      else if (tag === 'IMG' || image.includes('url(')) kind = 'picture';
      else if ((ew >= 6 && eh >= 2) && (image || SEE(s.backgroundColor) || (parseFloat(s.borderTopWidth) > 0 && SEE(s.borderTopColor)))) kind = 'box';
      if (!kind) return;
      if (kind === 'text' || kind === 'icon') e.querySelectorAll('*').forEach(x => inside.add(x));
      const words = kind === 'text' ? e.innerText.trim() : '';
      const was = kind === 'text' ? `text:${words.slice(0, 60)}` : kind;
      this.parts.push({
        key: String(n), kind, whole, was,
        name: kind === 'text' ? words.replace(/\s+/g, ' ') : kind === 'picture' ? (whole ? 'Background picture' : 'Picture') : kind === 'icon' ? 'Drawing' : whole ? (image ? 'Shade over the picture' : 'Background colour') : eh <= 12 || ew <= 12 ? 'Line' : 'Box',
        ...(kind === 'text' ? { text: words, size: Math.round(parseFloat(s.fontSize)), color: hexOf(s.color), bold: Number(s.fontWeight) >= 600, italic: s.fontStyle === 'italic', caps: s.textTransform === 'uppercase', align: s.textAlign } : {}),
        radius: Math.round(parseFloat(s.borderTopLeftRadius) || 0), bg: SEE(s.backgroundColor) ? hexOf(s.backgroundColor) : '',
      });
    });
  }

  private touch(e: HTMLElement) { if (!this.css.has(e)) this.css.set(e, e.style.cssText); return e.style; }
  /** room for other words: the boxes around it may grow, never shrink */
  private loosen(e: HTMLElement) {
    const s = this.touch(e);
    const boxed = SEE(s.backgroundColor) || parseFloat(s.borderTopWidth) > 0;
    const w = s.width, h = s.height;
    for (const p of ['height', 'block-size', 'width', 'inline-size']) s.removeProperty(p);
    s.height = 'auto';
    s.width = boxed ? 'fit-content' : 'auto';
    if (boxed) { s.minWidth = w; s.minHeight = h; }
    for (let a = e.parentElement; a && a !== this.root; a = a.parentElement) { const t = this.touch(a); const was = t.height; if (!/px$/.test(was)) continue; t.removeProperty('block-size'); t.removeProperty('height'); t.height = 'auto'; t.minHeight = was; }
  }
  /** the slide with exactly these changes (what isn't in them goes back to how it was) */
  apply(art: Art | undefined) {
    this.css.forEach((c, e) => { e.style.cssText = c; });
    this.css.clear();
    const left = new Set([...this.words.keys(), ...this.pics.keys()]);
    for (const [k, e] of Object.entries(art || {})) {
      let p = this.parts.find(x => x.key === k);
      if (e.was && p?.was !== e.was) p = this.parts.find(x => x.was === e.was);
      const el = p && this.el(p.key);
      if (!p || !el) continue;
      left.delete(el);
      this.paint(p, el, e);
    }
    for (const e of left) this.back(e);
  }
  private back(e: HTMLElement) {
    if (this.words.has(e)) { e.innerHTML = this.words.get(e)!; this.words.delete(e); }
    if (this.pics.has(e)) { e.setAttribute('src', this.pics.get(e)!); this.pics.delete(e); }
  }
  private paint(p: Part, el: HTMLElement, e: PartEdit) {
    const s = this.touch(el);
    if (p.kind === 'text') {
      if (e.text !== undefined && e.text !== p.text) {
        if (!this.words.has(el)) this.words.set(el, el.innerHTML);
        if (el.textContent !== e.text) el.textContent = e.text;
        s.whiteSpace = 'pre-line';
      } else if (this.words.has(el)) this.back(el);
      const all = [el, ...el.querySelectorAll<HTMLElement>('*')].filter(x => x.style);
      const put = (f: (t: CSSStyleDeclaration) => void) => all.forEach(x => f(this.touch(x)));
      if (e.font) { const plain = e.font === 'poppins' || e.font === 'tamil'; put(t => { t.fontFamily = `${FONT_CSS(e.font!)}, "Nirmala UI", "Segoe UI", sans-serif`; if (!plain) t.fontWeight = '400'; }); }
      if (e.size && p.size) { const k = e.size / p.size; put(t => { const lh = parseFloat(t.lineHeight); t.fontSize = `${parseFloat(t.fontSize) * k}px`; if (/px$/.test(t.lineHeight)) t.lineHeight = `${lh * k}px`; }); }
      if (e.line) put(t => { t.lineHeight = String(e.line! / 100); });
      if (e.bold !== undefined) put(t => { t.fontWeight = e.bold ? '800' : '400'; });
      if (e.italic !== undefined) put(t => { t.fontStyle = e.italic ? 'italic' : 'normal'; });
      if (e.caps !== undefined) put(t => { t.textTransform = e.caps ? 'uppercase' : 'none'; });
      if (e.spacing !== undefined) put(t => { t.letterSpacing = `${e.spacing! / 100}em`; });
      if (e.color) put(t => { t.color = e.color!; t.setProperty('-webkit-text-fill-color', e.color!); if (t.backgroundClip === 'text') { t.backgroundImage = 'none'; t.backgroundClip = 'border-box'; } });
      if (e.strokeW !== undefined) put(t => { t.setProperty('-webkit-text-stroke', `${e.strokeW}px ${e.stroke || '#000000'}`); t.setProperty('paint-order', 'stroke fill'); });
      if (e.glow || e.shadow !== undefined) put(t => { t.textShadow = [e.glow && `0 0 18px ${e.glow}, 0 0 44px ${e.glow}`, e.shadow && `0 4px ${e.shadow}px rgba(0,0,0,0.9)`].filter(Boolean).join(', ') || 'none'; });
      if ([e.text, e.font, e.size, e.line, e.bold, e.caps, e.spacing].some(v => v !== undefined)) this.loosen(el);
      if (e.align) { s.textAlign = e.align; s.justifyContent = e.align === 'center' ? 'center' : e.align === 'left' ? 'flex-start' : 'flex-end'; }
    }
    if (p.kind === 'picture') {
      if (e.src) {
        if (el.tagName.toUpperCase() === 'IMG') { if (!this.pics.has(el)) this.pics.set(el, el.getAttribute('src') || ''); if (el.getAttribute('src') !== e.src) { el.removeAttribute('srcset'); el.setAttribute('src', e.src); } s.objectFit = 'cover'; }
        else { s.backgroundImage = `url("${e.src}")`; s.backgroundSize = 'cover'; s.backgroundPosition = 'center'; }
      } else if (this.pics.has(el)) this.back(el);
      const f = [e.bright !== undefined && `brightness(${e.bright / 100})`, e.contrast !== undefined && `contrast(${e.contrast / 100})`, e.sat !== undefined && `saturate(${e.sat / 100})`, e.blur && `blur(${e.blur}px)`].filter(Boolean).join(' ');
      if (f) s.filter = `${s.filter && s.filter !== 'none' ? s.filter : ''} ${f}`.trim();
    }
    if (e.bg !== undefined && p.kind !== 'picture') { s.backgroundImage = 'none'; s.backgroundColor = e.bg || 'transparent'; if (e.bg && p.kind === 'text' && !p.bg) { s.padding = '0.12em 0.4em'; } }
    if (e.radius !== undefined) s.borderRadius = `${e.radius}px`;
    if (e.x || e.y || e.s !== undefined || e.r || e.flip) {
      if (s.display === 'inline') s.display = 'inline-block';
      s.translate = `${e.x || 0}px ${e.y || 0}px`;
      s.scale = `${(e.flip ? -1 : 1) * (e.s ?? 1)} ${e.s ?? 1}`;
      s.rotate = `${e.r || 0}deg`;
    }
    if (e.blend) s.mixBlendMode = e.blend;
    if (e.hidden) s.opacity = '0'; else if (e.o !== undefined) s.opacity = String((parseFloat(s.opacity) || 1) * e.o);
  }
}
/** which opened slide lies in this element (the stage asks it what was clicked) */
export const opened = new WeakMap<Element, OpenSlide>();

/** what is under the pointer: the smallest part there; a background only when nothing else is */
export function partAt(o: OpenSlide, x: number, y: number, art?: Art): Part | null {
  const hits = o.parts.flatMap(p => { if (p.whole || art?.[p.key]?.hidden) return []; const r = o.el(p.key)!.getBoundingClientRect(); return x >= r.left - 3 && x <= r.right + 3 && y >= r.top - 3 && y <= r.bottom + 3 ? [{ p, a: r.width * r.height }] : []; });
  return hits.sort((a, b) => a.a - b.a)[0]?.p || null;
}

export const isEdited = (art?: Art) => !!art && Object.values(art).some(e => Object.keys(e).some(k => k !== 'was'));

/** The changed slide as a picture for the video. */
export async function drawArt(d: Design, art: Art): Promise<Blob> {
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:-30000px;top:0;width:${d.w}px;height:${d.h}px;pointer-events:none`;
  document.body.append(host);
  try {
    const o = new OpenSlide(host, d);
    o.apply(art);
    await document.fonts.ready;
    await Promise.all([...host.querySelectorAll('img')].map(i => i.decode().catch(() => null)));
    const opt = { width: d.w, height: d.h, pixelRatio: 1 };
    await toJpeg(o.root, opt).catch(() => null); // the first pass loads fonts and pictures
    return await (await fetch(await toJpeg(o.root, opt))).blob();
  } finally { host.remove(); }
}

/** A picture you picked, small enough to keep with the edit. */
export async function smallPicture(f: Blob, max = 1200): Promise<string> {
  const b = await createImageBitmap(f).catch(() => { throw new Error('This picture can’t be read. Try a JPG or PNG.'); });
  const k = Math.min(1, max / Math.max(b.width, b.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(b.width * k)); c.height = Math.max(1, Math.round(b.height * k));
  c.getContext('2d')!.drawImage(b, 0, 0, c.width, c.height);
  return c.toDataURL('image/webp', 0.88);
}

/* ───────────── place, size and turn of a whole block ───────────── */

const REST: Pose = { x: 0, y: 0, s: 1, r: 0, o: 1 };
/** where it is now, without its camera move or animation */
export const placeOf = (fx: Fx | undefined, at: number, len: number): Pose => (fx?.keys?.length ? poseAt({ keys: fx.keys }, at, len) : REST);
/** put somewhere: the same all the time, or (when it already moves between keyframes) at this moment */
export function placed(fx: Fx | undefined, at: number, len: number, c: Partial<Pose>): Pick<Fx, 'keys'> {
  const keys = fx?.keys || [];
  const r = (n: number) => Math.round(n * 1000) / 1000;
  const now = { ...placeOf(fx, at, len), ...c };
  const k: Key = { t: 0, x: r(now.x), y: r(now.y), s: r(Math.max(0.05, now.s)), r: r(now.r), o: r(now.o) };
  if (keys.length < 2) return { keys: k.x || k.y || k.r || k.s !== 1 || k.o !== 1 ? [k] : undefined };
  const t = r(at), here = keys.find(q => Math.abs(q.t - t) < 0.06);
  return { keys: [...keys.filter(q => q !== here), { ...k, ease: here?.ease, t: here?.t ?? t }].sort((a, b) => a.t - b.t) };
}
