/** Names and links of things you can put on the Reel's timeline. */
export type MediaFrom = 'trailer' | 'mine' | 'library' | 'cut' | 'phone';
export type MediaKind = 'video' | 'gif' | 'image' | 'sound';
export interface MediaItem {
  /** trl:<id> (saved trailer / your video), lib:<id>, cut:<id>/<file>, phone:<file> */
  ref: string;
  from: MediaFrom;
  kind: MediaKind;
  name: string;
  group: string;
  secs: number;
  hasAudio: boolean;
  film?: string;
  clips?: Array<{ start: number; end: number }>;
  /** its black bars, and its size */
  bars?: { x: number; y: number; w: number; h: number; srcW: number; srcH: number } | null;
  credit?: string;
  license?: string;
  /** pictures of the people in it (cut by person) */
  faces?: string[];
}

export type Ref = { kind: 'trl' | 'lib' | 'phone' | 'pic'; id: string } | { kind: 'cut'; id: string; file: string };
/** Only names this app makes itself: nothing that could leave its folder. */
export function parseRef(raw: unknown): Ref | null {
  const s = typeof raw === 'string' ? raw : '';
  let m = /^trl:([a-f0-9]{20})$/.exec(s);
  if (m) return { kind: 'trl', id: m[1] };
  m = /^lib:([\w-]{1,80})$/.exec(s);
  if (m) return { kind: 'lib', id: m[1] };
  m = /^pic:([a-f0-9]{20}\.(?:jpg|png|webp))$/.exec(s);
  if (m) return { kind: 'pic', id: m[1] };
  m = /^phone:([va]-\d+-[0-9a-f]+\.\w{2,5})$/.exec(s);
  if (m) return { kind: 'phone', id: m[1] };
  m = /^cut:([a-f0-9]{16})\/([^/\\]{1,200})$/.exec(s);
  if (m && !m[2].startsWith('.')) return { kind: 'cut', id: m[1], file: m[2] };
  return null;
}

/** What a picture file really is, by its first bytes (never by its name). */
export function pictureType(b: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (b.length < 16) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  return b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' ? 'webp' : null;
}

/** "KGF_Chapter-2 Official Trailer (Tamil) | Yash 1080p.mp4" → "KGF Chapter 2" */
export function filmFromFile(name: string): string {
  const base = name.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[_.]+/g, ' ').replace(/(\w)-(\w)/g, '$1 $2').replace(/\s+/g, ' ').trim();
  const cut = base.split(/\s*[|｜]\s*|\s+[-–—]\s+|\s*[([]/)[0].replace(/\b(official|final|theatrical|teaser|trailer|promo|glimpse|\d{3,4}p|4k|uhd|hd)\b.*$/i, '').trim();
  return (cut || base).slice(0, 80);
}

const norm = (t: string) => t.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/\(\d{4}\)/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
/** Is this saved trailer for that film? (names written a little differently count) */
export function sameFilm(a: string | undefined, b: string | undefined): boolean {
  const x = norm(a || '');
  const y = norm(b || '');
  return !!x && !!y && (x === y || (Math.min(x.length, y.length) >= 5 && (x.startsWith(y) || y.startsWith(x))));
}

export interface FreeTrailer { id: string; site: string; title: string; license: string; credit: string; page: string; url?: string; secs?: number }
/** Licences that let you cut and post a video (no "no derivatives", no "non-commercial"). */
export const openLicence = (l: string) => /^(cc0|cc[ -]by(?:[ -]sa)?(?:[ -]\d|$)|public domain|pd\b|pdm)/i.test(l.trim());
export function licenceFromUrl(u: string): string {
  if (/publicdomain\/(zero|mark)/i.test(u)) return 'Public domain';
  const m = /creativecommons\.org\/licenses\/([a-z-]+)\/([\d.]+)/i.exec(u);
  return m ? `CC ${m[1].toUpperCase()} ${m[2]}` : '';
}
