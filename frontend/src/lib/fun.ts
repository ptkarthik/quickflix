import { API_BASE, apiFetch } from './api';

/** The Reel "fun library": sound effects + animated stickers (stored by the backend in data/fun). */
export interface FunItem {
  id: string;
  /** clip = a meme video clip with its own sound */
  kind: 'sound' | 'sticker' | 'clip';
  name: string;
  cat: string;
  tags: string[];
  source: 'synth' | 'kenney' | 'noto' | 'mine' | 'giphy' | 'freesound' | 'free';
  license: string;
  /** goes into the caption when this is used (free finds that ask for a credit) */
  credit?: string;
  ready: boolean;
  /** length in seconds (clips) */
  secs?: number;
}
/** Items you added yourself (uploads, cuts, GIPHY picks, free finds). */
export const isOwn = (i: { source: string }) => i.source === 'mine' || i.source === 'giphy' || i.source === 'free';
export interface FunStatus { state: 'idle' | 'running' | 'done' | 'error'; step: string; done: number; total: number; error?: string }
export interface FunCatalog {
  status: FunStatus;
  counts: { sounds: number; stickers: number; clips?: number };
  items: FunItem[];
  moods: Array<{ id: Mood; stickers: string[]; sounds: string[] }>;
  /** a GIPHY key is set in backend/.env → GIF search works */
  giphy?: boolean;
  /** a Freesound key is set → real Indian instrument / crowd sounds can be fetched; how many are in the library */
  freesound?: boolean;
  freesoundCount?: number;
}
export interface GiphyHit { id: string; title: string; preview: string; kind: 'gifs' | 'stickers' }

export const MOODS = [
  { id: 'laugh', label: '😂 Funny' },
  { id: 'shock', label: '😱 Shock / twist' },
  { id: 'cringe', label: '😬 Cringe' },
  { id: 'sad', label: '😭 Sad' },
  { id: 'hype', label: '🔥 Hype / mass' },
  { id: 'love', label: '😍 Love it' },
  { id: 'thinking', label: '🤔 Thinking' },
  { id: 'annoyed', label: '🙄 Annoyed' },
  { id: 'scary', label: '👻 Scary' },
  { id: 'win', label: '🏆 Must watch' },
  { id: 'fail', label: '💀 Flop / fail' },
  { id: 'boring', label: '😴 Boring' },
  { id: 'money', label: '🤑 Money / box office' },
  { id: 'angry', label: '😡 Angry' },
] as const;
export type Mood = (typeof MOODS)[number]['id'];

/** Reaction words shown as a "text pop" (meme-style caption) — used when the AI didn't suggest its own. */
export const TEXT_POPS: Record<Mood, string[]> = {
  laugh: ['LOL 😂', 'Semma comedy', 'Sirippu thaanga mudiyala', 'Haha', 'Dead 💀'],
  shock: ['WAIT WHAT?!', 'Plot twist!', 'Ayyo!', 'No way!', 'Mind = blown'],
  cringe: ['Cringe!', 'Awkward…', 'Ayyo paavam', 'Yikes'],
  sad: ['Emotional damage', 'Kanneer 😭', 'Heartbreak', 'Feel aagiduchu'],
  hype: ['VERA LEVEL 🔥', 'MASS!', 'Goosebumps!', 'Theri!', 'Fire 🔥'],
  love: ['Semma!', 'Azhagu ❤️', 'Pure love', 'Chef’s kiss'],
  thinking: ['Hmm…', 'Yosinga…', 'Think about it', 'Logic?'],
  annoyed: ['Mokka', 'Seriously?', 'Bruh', 'Enna da idhu'],
  scary: ['Bayama irukku', 'Creepy!', 'Don’t watch alone', 'Nightmare'],
  win: ['MUST WATCH', 'Blockbuster!', 'Winner 🏆', 'Don’t miss'],
  fail: ['Flop', 'Skip it', 'Epic fail', 'Waste'],
  boring: ['Thoongitten 😴', 'Boring…', 'Slow…', 'Zzz'],
  money: ['Box office 💰', 'Paisa vasool', 'Crores!'],
  angry: ['Kovam varudhu', 'Rage!', 'Seriously?!'],
};

/** Where a sticker / text pop sits on the 1080×1920 frame (centre point, 0–1). Kept clear of captions and Instagram's buttons. */
export const PLACES = [
  { id: 'left', label: 'Left', x: 0.27, y: 0.32 },
  { id: 'right', label: 'Right', x: 0.73, y: 0.32 },
  { id: 'top', label: 'Top', x: 0.5, y: 0.24 },
  { id: 'center', label: 'Middle', x: 0.5, y: 0.45 },
  { id: 'low', label: 'Above captions', x: 0.5, y: 0.6 },
] as const;
export type Place = (typeof PLACES)[number]['id'];

export const funFileUrl = (id: string, thumb = false) => `${API_BASE}/reels/fun/file/${encodeURIComponent(id)}${thumb ? '?thumb=1' : ''}`;

export async function loadFun(): Promise<FunCatalog> {
  const r = await apiFetch('/reels/fun');
  if (!r.ok) throw new Error(`Library: HTTP ${r.status}`);
  return r.json();
}

export async function startFunDownload(): Promise<FunStatus> {
  const r = await apiFetch('/reels/fun/download', { method: 'POST' });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((b as { message?: string }).message || `HTTP ${r.status}`);
  return b as FunStatus;
}

/** Same mood → a different sticker / sound / word each time (rotates by `n`). */
export function pickForMood(cat: FunCatalog | null, mood: Mood, n: number) {
  const m = cat?.moods.find(x => x.id === mood);
  const ids = new Set(cat?.items.map(i => i.id) || []);
  const stickers = (m?.stickers || []).filter(id => ids.has(id));
  // your own sounds for this mood first (uploads, packs, sounds from your meme clips), then the built-in ones
  const mine = new Set(cat?.items.filter(i => (i.source === 'mine' || i.source === 'free') && i.kind === 'sound').map(i => i.id) || []);
  const all = (m?.sounds || []).filter(id => ids.has(id));
  const own = all.filter(id => mine.has(id));
  const sounds = own.length ? own : all;
  const words = TEXT_POPS[mood];
  return {
    sticker: stickers.length ? stickers[n % stickers.length] : null,
    sound: sounds.length ? sounds[n % sounds.length] : null,
    text: words[n % words.length],
  };
}
