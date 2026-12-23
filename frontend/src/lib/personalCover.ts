'use client';
import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import type { PictureSource } from '@/components/ott/FilmTrailersReel';
import { posterUrl, proxied } from '@/lib/ott';

/**
 * Your own cover picture: a separate image (not a slide of the Reel or carousel) with your photo, your name's line
 * ("Karthik's OTT") and what's inside — to use as the Reel's cover, the YouTube thumbnail or a teaser.
 */
export type Section = 'ott' | 'cinema' | 'world' | 'character' | 'news' | 'onthisday' | 'youtube' | 'library' | 'studio';

/** what the section knows about the post */
export interface PersonalCtx {
  /** one post = one key: the carousel and its Reel share the same choices */
  key: string;
  section: Section;
  /** the post's own heading ("New on Netflix") */
  title: string;
  kicker?: string;
  /** films / people inside, in order */
  titles: string[];
  /** posters, stills, character pictures: TMDB paths or addresses */
  images: Array<string | null | undefined>;
  /** "Find pictures" of each title */
  sources?: PictureSource[];
  /** pictures only this place can make (a frame of the video, the poster you designed): asked for once, when the cover is shown */
  grab?: () => Promise<string[]>;
  /** a death or a sensitive story: quiet lines, and the cover is off until you want it */
  solemn?: boolean;
}

export const SIZES = {
  reel: { w: 1080, h: 1920, name: 'Reel / Story 9:16' },
  post: { w: 1080, h: 1350, name: 'Post 4:5' },
  wide: { w: 1920, h: 1080, name: 'YouTube 16:9' },
} as const;
export type SizeId = keyof typeof SIZES;
export interface CoverFile { size: SizeId; blob: Blob }

// ───────────── Send to phone asks here ─────────────

export type CoverMode = 'reel' | 'carousel';
interface Offer { /** changes when the cover changes; '' = not wanted */ sig: string; make: () => Promise<CoverFile[]> }
const offers = new Map<string, Offer>();
/** a cover box on the page offers its picture for this post; returns the clean-up */
export function offerCovers(key: string, mode: CoverMode, o: Offer) {
  const k = `${mode}|${key}`;
  offers.set(k, o);
  return () => { if (offers.get(k) === o) offers.delete(k); };
}
export const coverSig = (c: PersonalCtx | undefined, mode: CoverMode) => (c && offers.get(`${mode}|${c.key}`)?.sig) || '';
/** Adds the post's cover pictures to what goes to the phone. The post is never held up by its cover: false = it couldn't be made. */
export async function appendCovers(fd: FormData, c: PersonalCtx | undefined, mode: CoverMode, want: (size: SizeId) => boolean = () => true): Promise<{ count: number; ok: boolean }> {
  const o = c && offers.get(`${mode}|${c.key}`);
  if (!o) return { count: 0, ok: true };
  try {
    const l = (await o.make()).filter(f => want(f.size));
    l.forEach(f => fd.append('covers', f.blob, `${f.size}.jpg`));
    return { count: l.length, ok: true };
  } catch { return { count: 0, ok: false }; }
}

// ───────────── your photo ─────────────

/** still pictures from a video (its address must allow reading, as the app's own do) */
export async function videoFrames(url: string, at: number[] = [0.2, 0.5, 0.8]): Promise<string[]> {
  const v = document.createElement('video');
  v.crossOrigin = 'anonymous'; v.muted = true; v.preload = 'auto';
  const until = (e: string) => new Promise<void>((res, rej) => { const t = setTimeout(() => rej(new Error('too slow')), 10000); v.addEventListener(e, () => { clearTimeout(t); res(); }, { once: true }); v.addEventListener('error', () => { clearTimeout(t); rej(new Error('unreadable')); }, { once: true }); });
  const out: string[] = [];
  try {
    const ready = until('loadeddata');
    v.src = url;
    await ready;
    for (const k of at) {
      const seeked = until('seeked');
      v.currentTime = Math.max(0.01, (v.duration || 1) * k);
      await seeked;
      const z = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight));
      const [c, x] = canvasOf(Math.round(v.videoWidth * z), Math.round(v.videoHeight * z));
      x.drawImage(v, 0, 0, c.width, c.height);
      out.push(c.toDataURL('image/jpeg', 0.9));
    }
  } catch { /* the pictures read so far */ } finally { v.removeAttribute('src'); v.load(); }
  return out;
}

const loadImg = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('That picture couldn’t be read. Use a JPG or PNG.')); i.src = src; });
const canvasOf = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })!] as const; };

/** a file as a data address no bigger than `max` on its long side */
export async function shrinkPhoto(f: File, max: number, type: 'image/webp' | 'image/jpeg'): Promise<string> {
  const url = URL.createObjectURL(f);
  try {
    const i = await loadImg(url);
    const k = Math.min(1, max / Math.max(i.naturalWidth, i.naturalHeight));
    const [c, x] = canvasOf(Math.round(i.naturalWidth * k), Math.round(i.naturalHeight * k));
    if (type === 'image/jpeg') { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
    x.drawImage(i, 0, 0, c.width, c.height);
    return c.toDataURL(type, 0.9);
  } finally { URL.revokeObjectURL(url); }
}

/** your photo without its background, trimmed to you (done by this computer's backend) */
export async function cutOut(src: string): Promise<string> {
  const photo = await loadImg(src);
  const { naturalWidth: w, naturalHeight: h } = photo;
  const [c, x] = canvasOf(w, h);
  x.drawImage(photo, 0, 0);
  const jpg = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.95));
  if (!jpg) throw new Error('That picture couldn’t be read. Use a JPG or PNG.');
  const fd = new FormData();
  fd.append('photo', jpg, 'photo.jpg');
  const res = await apiFetch('/library/cutout', { method: 'POST', body: fd }, 0);
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { message?: string }).message || 'The background couldn’t be removed.');
  const url = URL.createObjectURL(await res.blob());
  try {
    const [, mx] = canvasOf(w, h);
    mx.drawImage(await loadImg(url), 0, 0, w, h);
    const m = mx.getImageData(0, 0, w, h).data;
    const d = x.getImageData(0, 0, w, h);
    let l = w, t = h, r = -1, b = -1, solid = 0;
    for (let i = 0; i < w * h; i++) {
      const a = m[i * 4];
      d.data[i * 4 + 3] = a;
      if (a > 128) solid++;
      if (a > 25) { const px = i % w, py = Math.floor(i / w); if (px < l) l = px; if (px > r) r = px; if (py < t) t = py; if (py > b) b = py; }
    }
    if (solid < w * h * 0.03) throw new Error('No person was found in this photo. Try one where you’re bigger.');
    x.putImageData(d, 0, 0);
    const [o, ox] = canvasOf(r - l + 1, b - t + 1);
    ox.drawImage(c, -l, -t);
    return o.toDataURL('image/webp', 0.9);
  } finally { URL.revokeObjectURL(url); }
}

// ───────────── you ─────────────

export interface MyPhoto { id: string; src: string; /** the background is gone */ cut: boolean }
export interface Me { name: string; photos: MyPhoto[] }
const ME = 'me.v1';
const ME_EVT = 'me:change';
let memo: Me | null = null;

const read = <T,>(k: string): Partial<T> => { try { return JSON.parse(localStorage.getItem(k) || '{}') as Partial<T>; } catch { return {}; } };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** your saved name and photos; the first time, taken from your handle and signature card */
function readMe(): Me {
  if (memo) return memo;
  const m = read<Me>(ME);
  const handle = (read<{ handle: string }>('ott.brand').handle || '').replace(/^@/, '');
  const own = handle === 'yourhandle' ? '' : handle.split(/[._\d]+/).filter(Boolean).pop() || '';
  const sig = read<{ photo: string }>('reelSignature.v1').photo;
  memo = { name: m.name ?? cap(own), photos: m.photos ?? (sig ? [{ id: 'signature', src: sig, cut: false }] : []) };
  return memo;
}
export function useMe(): [Me, (p: Partial<Me>) => boolean] {
  const [me, setMe] = useState<Me>(readMe);
  useEffect(() => {
    const on = () => setMe(readMe());
    window.addEventListener(ME_EVT, on);
    return () => window.removeEventListener(ME_EVT, on);
  }, []);
  /** false = it didn't fit in this browser's storage (it still works until you close the page) */
  const save = (p: Partial<Me>) => {
    memo = { ...readMe(), ...p };
    let ok = true;
    try { localStorage.setItem(ME, JSON.stringify(memo)); } catch { ok = false; }
    window.dispatchEvent(new Event(ME_EVT));
    return ok;
  };
  return [me, save];
}

// ───────────── the choices for one post ─────────────

export interface Choice {
  design: string;
  palette: string;
  font: string;
  brand: string;
  head: string;
  kick: string;
  showNames: boolean;
  /** null = the post's first pictures */
  pics: string[] | null;
  /** pictures you added to this post's cover */
  added: string[];
  /** null = your first photo, 'none' = without you */
  photo: string | null;
  /** goes along with Send to phone; null = as you left it last time */
  on: boolean | null;
}
interface Prefs { design: string; palette: string; font: string; brands: Partial<Record<Section, string>>; on: boolean; sizes: { reel: SizeId[]; carousel: SizeId[] } }
const PREFS = 'cover.me.v1';
const PREFS0: Prefs = { design: 'fan', palette: 'night', font: 'anton', brands: {}, on: true, sizes: { reel: ['reel', 'wide'], carousel: ['post', 'reel'] } };
export const readPrefs = (): Prefs => ({ ...PREFS0, ...read<Prefs>(PREFS) });
const savePrefs = (p: Partial<Prefs>) => { try { localStorage.setItem(PREFS, JSON.stringify({ ...readPrefs(), ...p })); } catch { /* only now */ } };

const store = new Map<string, Choice>();
const EVT = 'personalCover:change';

const s = (name: string) => (!name ? 'My' : /s$/i.test(name) ? `${name}’` : `${name}’s`);
/** lines with your name in them */
export function brandIdeas(section: Section, name: string): string[] {
  const n = s(name.trim());
  const own: Record<Section, string[]> = {
    ott: ['OTT', 'OTT Picks', 'Watchlist'], cinema: ['Cinema', 'Theatre Picks', 'FDFS'], world: ['World Cinema', 'Movie Picks', 'Watchlist'],
    character: ['Character File', 'Views', 'Deep Dive'], news: ['Take', 'Cinema News', 'Update'], onthisday: ['Throwback', 'Flashback', 'Memories'],
    youtube: ['Deep Dive', 'Breakdown', 'Views'], library: ['Cuts', 'Reels', 'Moments'], studio: ['Studio', 'Picks', 'Views'],
  };
  return [...new Set([...own[section], 'Views', 'Review', 'Picks'])].map(x => `${n} ${x}`);
}
/** what's inside — the post's own heading first; the others are safe for any post of that section */
export function headIdeas(c: PersonalCtx): string[] {
  const n = c.titles.length;
  const any: Record<Section, string[]> = {
    ott: ['New on OTT', 'What to watch on OTT', n > 1 ? `${n} titles, one list` : 'Should you watch it?'],
    cinema: ['In cinemas', 'What to watch in theatres', n > 1 ? `${n} films to know` : 'Worth a ticket?'],
    world: ['Must watch', 'Add this to your list', n > 1 ? `${n} picks you need` : 'Have you seen this one?'],
    character: c.titles[0] ? [`Who is ${c.titles[0]}?`, `The truth about ${c.titles[0]}`, 'The character, explained'] : ['The character, explained'],
    news: ['What happened?', 'Explained in a minute', 'The full story'],
    onthisday: ['On this day', 'Do you remember this?', 'Look back'],
    youtube: ['The full breakdown', 'Everything explained', 'Watch till the end'],
    library: ['Best moments', 'Watch this', 'Wait for it…'],
    studio: ['Must watch', 'New post', 'Have a look'],
  };
  return [...new Set([...(secretCover(c) && names(c, c.title) ? [] : [c.title]), ...(c.solemn ? (c.section === 'onthisday' ? ['Remembering', 'On this day'] : ['What we know', 'The full story']) : any[c.section])].map(x => x.trim()).filter(Boolean))];
}

const grabbed = new Set<string>();
/** the place's own pictures, put last among the post's */
export async function grabOnce(c: PersonalCtx) {
  if (!c.grab || grabbed.has(c.key)) return;
  grabbed.add(c.key);
  const l = await c.grab().catch(() => []);
  if (!l.length) { grabbed.delete(c.key); return; }
  const ch = store.get(c.key) || fresh(c);
  store.set(c.key, { ...ch, added: [...ch.added, ...l] });
  window.dispatchEvent(new Event(EVT));
}

const plain = (t: string) => ` ${t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
/** film posts keep their films a secret on the cover: no film pictures or names unless you add them */
export const secretCover = (c: PersonalCtx) => c.section === 'ott' || c.section === 'cinema' || c.section === 'world';
const names = (c: PersonalCtx, line: string) => c.titles.some(t => plain(t).trim() && plain(line).includes(plain(t)));
/** the line on the cover when you wrote none */
export const headOf = (c: PersonalCtx) => (secretCover(c) && names(c, c.title) ? headIdeas(c)[0] : c.title);

const fresh = (c: PersonalCtx): Choice => {
  const p = readPrefs();
  return { design: p.design, palette: c.solemn ? 'mono' : p.palette, font: p.font, brand: p.brands[c.section] ?? brandIdeas(c.section, readMe().name)[0], head: '', kick: '', showNames: !secretCover(c), pics: secretCover(c) ? [] : null, added: [], photo: null, on: null };
};
export function useChoice(c: PersonalCtx): [Choice, (p: Partial<Choice>) => void] {
  const get = () => { if (!store.has(c.key)) store.set(c.key, fresh(c)); return store.get(c.key)!; };
  const [, bump] = useState(0);
  useEffect(() => {
    const on = () => bump(n => n + 1);
    window.addEventListener(EVT, on);
    return () => window.removeEventListener(EVT, on);
  }, []);
  const set = (p: Partial<Choice>) => {
    store.set(c.key, { ...get(), ...p });
    // the look and your line are remembered for the next post; what's inside is not
    const pr = readPrefs();
    savePrefs({ design: p.design ?? pr.design, font: p.font ?? pr.font, palette: p.palette && !c.solemn ? p.palette : pr.palette, brands: p.brand !== undefined ? { ...pr.brands, [c.section]: p.brand } : pr.brands });
    window.dispatchEvent(new Event(EVT));
  };
  return [get(), set];
}
export const setPrefs = (p: Partial<Pick<Prefs, 'on' | 'sizes'>>) => savePrefs(p);

/** every picture the cover can use, ready to draw */
export const picturesOf = (c: PersonalCtx, ch: Choice): string[] =>
  [...new Set([...ch.added, ...c.images].map(p => (p ? proxied(/^(https?:|data:|blob:|\/api\/)/.test(p) ? p : posterUrl(p, 'w780')) : null)).filter((p): p is string => !!p))];

/** what a drawing needs, from the post + your choices */
export interface CoverData { head: string; kick: string; brand: string; handle: string; pics: string[]; names: string[]; me: MyPhoto | null; palette: string; font: string }
export function coverData(c: PersonalCtx, ch: Choice, me: Me, handle: string): CoverData {
  const all = picturesOf(c, ch);
  return {
    head: ch.head.trim() || headOf(c), kick: ch.kick.trim() || (secretCover(c) && names(c, c.kicker || '') ? '' : c.kicker || ''), brand: ch.brand.trim(), handle: handle === '@yourhandle' ? '' : handle,
    pics: ch.pics ? ch.pics.filter(p => all.includes(p)) : all.slice(0, 5), names: ch.showNames ? c.titles : [],
    me: ch.photo === 'none' ? null : me.photos.find(p => p.id === ch.photo) || me.photos[0] || null, palette: ch.palette, font: ch.font,
  };
}
