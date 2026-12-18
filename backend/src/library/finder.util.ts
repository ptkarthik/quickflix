/**
 * Free media finder: sounds, GIFs and videos whose licence allows reuse in your own posts.
 * Only sources with an official API and a licence on every single file are read. Left out on purpose:
 * GIPHY / Tenor and "meme sound" boards (film & TV footage, no licence) and Internet Archive open uploads
 * (whoever uploads picks the licence — film songs are marked "public domain" there).
 */

export type FindKind = 'sound' | 'gif' | 'video';
export const FIND_KINDS: FindKind[] = ['sound', 'gif', 'video'];
export type SourceId = 'commons' | 'openverse' | 'freesound' | 'pexels' | 'pixabay';
/** free = nothing to write · credit = name the author (CC BY) · share = credit + your post must carry the same licence (CC BY-SA) */
export type Use = 'free' | 'credit' | 'share';

export interface Found {
  key: string;
  kind: FindKind;
  source: SourceId;
  title: string;
  creator: string;
  license: string;
  licenseUrl?: string;
  use: Use;
  /** the page it comes from (proof of the licence) */
  page: string;
  url: string;
  /** something a browser can play */
  preview: string;
  thumb?: string;
  secs: number;
  size?: number;
  topics: string[];
  indian: boolean;
}

export const SOURCES: Record<SourceId, { name: string; kinds: FindKind[]; env: string[]; signup?: string; about: string }> = {
  commons: { name: 'Wikimedia Commons', kinds: ['sound', 'gif', 'video'], env: [], about: 'Works without a key.' },
  openverse: { name: 'Openverse', kinds: ['sound'], env: ['OPENVERSE_CLIENT_ID', 'OPENVERSE_CLIENT_SECRET'], signup: 'https://api.openverse.org/v1/#tag/auth', about: 'Works without a key, 10 searches a day. A free key lifts that limit.' },
  freesound: { name: 'Freesound', kinds: ['sound'], env: ['FREESOUND_API_KEY'], signup: 'https://freesound.org/apiv2/apply', about: 'Large sound-effect site. Needs a free key.' },
  pexels: { name: 'Pexels', kinds: ['video', 'gif'], env: ['PEXELS_API_KEY'], signup: 'https://www.pexels.com/api/', about: 'Stock videos (also saved as GIFs). Needs a free key.' },
  pixabay: { name: 'Pixabay', kinds: ['video', 'gif'], env: ['PIXABAY_API_KEY'], signup: 'https://pixabay.com/api/docs/', about: 'Stock videos (also saved as GIFs). Needs a free key.' },
};

/** where each source's files may be downloaded from */
const HOSTS: Record<SourceId, RegExp> = {
  commons: /^upload\.wikimedia\.org$/,
  openverse: /^(cdn\.freesound\.org|upload\.wikimedia\.org|([\w-]+\.)*jamendo\.com)$/,
  freesound: /^(cdn\.)?freesound\.org$/,
  pexels: /^(videos|player|www)\.pexels\.com$/,
  pixabay: /^(cdn\.)?pixabay\.com$/,
};
export function allowedUrl(source: SourceId, url: string): boolean {
  try { const u = new URL(url); return u.protocol === 'https:' && !!HOSTS[source]?.test(u.hostname); } catch { return false; }
}

export interface Topic { id: string; kind: FindKind; label: string; indian: boolean; commons: string[]; words: string[] }
export const TOPICS: Topic[] = [
  // sounds
  { id: 's-drums', kind: 'sound', label: 'Indian drums & instruments', indian: true, commons: ['deepcat:"Musical instruments of India"', 'tabla', 'dhol'], words: ['tabla', 'dhol', 'mridangam', 'shehnai', 'sitar'] },
  { id: 's-folk', kind: 'sound', label: 'Indian folk & festival', indian: true, commons: ['deepcat:"Music of India"'], words: ['indian wedding', 'temple bell', 'conch shell'] },
  { id: 's-street', kind: 'sound', label: 'Indian street & people', indian: true, commons: ['India market', 'Indian festival sound'], words: ['india street', 'india crowd', 'rickshaw', 'hindi'] },
  { id: 's-laugh', kind: 'sound', label: 'Laughs', indian: false, commons: ['laughter', 'laughing'], words: ['funny laugh', 'baby laugh', 'evil laugh', 'crowd laugh'] },
  { id: 's-comedy', kind: 'sound', label: 'Comedy effects', indian: false, commons: ['"sound effect"', 'cartoon sound', 'whistle'], words: ['boing', 'cartoon', 'sad trombone', 'fart', 'record scratch'] },
  { id: 's-crowd', kind: 'sound', label: 'Crowd reactions', indian: false, commons: ['applause', 'crowd cheering'], words: ['crowd cheer', 'crowd gasp', 'applause', 'crowd boo'] },
  { id: 's-voice', kind: 'sound', label: 'Screams & voices', indian: false, commons: ['scream', 'yell'], words: ['scream', 'oh no', 'wow', 'crying'] },
  { id: 's-animals', kind: 'sound', label: 'Funny animals', indian: false, commons: ['goat bleat', 'rooster', 'donkey'], words: ['funny goat', 'duck quack', 'rooster', 'donkey'] },
  { id: 's-drama', kind: 'sound', label: 'Drama & suspense', indian: false, commons: ['thunder', 'gong', 'horn honk'], words: ['dramatic hit', 'suspense', 'gong'] },
  // GIFs
  { id: 'g-india', kind: 'gif', label: 'India', indian: true, commons: ['India', 'India dance', 'Bharatanatyam', 'Hindu'], words: ['indian man laughing', 'indian woman dancing', 'indian reaction', 'india funny'] },
  { id: 'g-cricket', kind: 'gif', label: 'Cricket', indian: true, commons: ['cricket'], words: ['cricket india'] },
  { id: 'g-funny', kind: 'gif', label: 'Funny', indian: false, commons: ['funny', 'humor', 'cartoon animation'], words: ['funny', 'silly face'] },
  { id: 'g-react', kind: 'gif', label: 'Faces & reactions', indian: false, commons: ['laugh', 'smile animated', 'crying animated', 'facepalm'], words: ['laughing', 'shocked face', 'facepalm'] },
  { id: 'g-dance', kind: 'gif', label: 'Dance', indian: false, commons: ['dance'], words: ['funny dance'] },
  { id: 'g-animals', kind: 'gif', label: 'Animals', indian: false, commons: ['cat', 'dog animated', 'monkey', 'elephant'], words: ['funny cat', 'funny dog', 'monkey'] },
  { id: 'g-party', kind: 'gif', label: 'Celebration', indian: false, commons: ['fireworks', 'celebration animated'], words: ['celebration', 'confetti'] },
  // videos
  { id: 'v-dance', kind: 'video', label: 'Indian dance', indian: true, commons: ['deepcat:"Videos of dance of India"', 'Tamil Nadu dance', 'Bhangra'], words: ['indian dance', 'bharatanatyam', 'bhangra'] },
  { id: 'v-fest', kind: 'video', label: 'Indian festivals', indian: true, commons: ['deepcat:"Videos of festivals of India"', 'Holi festival', 'Diwali', 'Pongal'], words: ['holi festival', 'diwali', 'indian wedding'] },
  { id: 'v-street', kind: 'video', label: 'Indian streets & life', indian: true, commons: ['India street', 'India train', 'auto rickshaw India', 'India food cooking'], words: ['india street', 'indian people laughing', 'rickshaw', 'chai'] },
  { id: 'v-animals', kind: 'video', label: 'Indian animals', indian: true, commons: ['monkey India', 'elephant India', 'cow India', 'peacock India'], words: ['india monkey', 'india cow', 'india elephant'] },
  { id: 'v-comedy', kind: 'video', label: 'Old comedy films', indian: false, commons: ['comedy silent film', 'Charlie Chaplin film', 'Buster Keaton', 'Laurel Hardy'], words: ['slapstick', 'clown'] },
  { id: 'v-funny', kind: 'video', label: 'Funny people & pets', indian: false, commons: ['funny cat', 'funny dog', 'laughing baby'], words: ['funny', 'people laughing', 'funny cat', 'shocked reaction'] },
];

const ADULT = /\b(vulva|penis|sex(ual|y)?|orgasm|nud(e|ity)|naked|porn\w*|breasts?|genital\w*|masturbat\w*|ejaculat\w*|erotic\w*|fetish\w*|topless|condom|vagina\w*|testic\w*|corpse|autopsy|surgery|surgical|rape|suicide|execution|lynch\w*|murder|slaughter\w*|massacre|terror\w*|bomb(ing)?|riot|nazi|hitler)\b/i;
/** dictionary pronunciations, bird-call recordings, maps, talks: free, but useless for a Reel */
const DULL = /^(LL-Q\d+|Q\d{3,}-|[A-Z][a-z]{1,2}(-[a-z]{2,})?-|.*\bXC ?\d{4,})|\b(pronunciation|COVID|election|lok sabha|maps?|locator|diagram|graph|chart|algorithm|openstreetmap|wiki\w*|edit-?a-?thon|seats?|molecul\w*|protein|orbit|tectonic|collision|hearing|podcast|lecture|interview|speech|preamble|constitution|tutorial|DPLA|senate|congress|national anthem|jana gana mana|funeral)\b/i;
/** said so in the description or categories: recorded words, meetings, courses */
const DULL_ABOUT = /\b(lingua ?libre|pronunciations?|wikimedia (events?|conference|meetups?)|wikimania|workshops?|skill development|maps? (of|showing)|animated maps|satellite (images?|pictures?)|weather|of the dead|cremations?|funerals?)\b/i;
export const usableTitle = (title: string, more = '') => !ADULT.test(title) && !ADULT.test(more) && !DULL.test(title) && !DULL_ABOUT.test(title) && !DULL_ABOUT.test(more);
const INDIAN = /\b(india|indian|tamil|hindi|telugu|malayalam|kannada|punjab\w*|bengal\w*|kerala|mumbai|delhi|chennai|rajasthan\w*|gujarat\w*|marathi|bollywood|tabla|dhol\w*|mridangam|sitar|shehnai|veena|bhangra|bharatanatyam|kathak|kathakali|holi|diwali|pongal|onam|chenda\w*|thavil|nadaswaram|hindu|sari|rickshaw|karakattam|garba)\b/i;
export const isIndian = (text: string) => INDIAN.test(text);

const strip = (s: unknown) => String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&(lt|gt);/g, '').replace(/\s+/g, ' ').trim();
const noUtm = (u: unknown) => String(u || '').replace(/[?&]utm_[^#]*$/, '');
const cleanTitle = (t: string) => strip(t).replace(/^File:/, '').replace(/\.(ogg|oga|ogv|webm|wav|mp3|flac|gif|mp4|aiff?|m4a)$/i, '').replace(/_/g, ' ').trim().slice(0, 90);

/** A licence name → what you may do with it. null = not allowed here (non-commercial, no-derivatives, unknown). */
export function readLicense(name: string): { use: Use; label: string } | null {
  const n = strip(name);
  if (/\b(NC|ND)\b|non-?commercial|no-?deriv/i.test(n)) return null;
  if (/^(CC0|CC-Zero|Public domain|PDM|PD\b)/i.test(n)) return { use: 'free', label: /CC0|Zero/i.test(n) ? 'CC0' : 'Public domain' };
  if (/^Copyrighted free use$/i.test(n)) return { use: 'free', label: 'Free use' };
  if (/^CC[ -]BY[ -]SA\b/i.test(n)) return { use: 'share', label: n.slice(0, 30) };
  if (/^CC[ -]BY\b/i.test(n)) return { use: 'credit', label: n.slice(0, 30) };
  return null;
}

/** "No machine-readable author provided. X assumed (based on copyright claims)." → "X" */
const author = (raw: unknown) => strip(raw).replace(/^No machine-readable author provided\.\s*/i, '').replace(/\s*(~commonswiki\s*)?assumed \(based on copyright claims\)\.?$/i, '').slice(0, 80).trim() || 'Unknown author';

/** longest file worth listing: a feature film is no use here, a 20-minute comedy short is (you cut it) */
const MAX_SECS: Record<FindKind, number> = { sound: 600, gif: 30, video: 1800 };

export function commonsQuery(kind: FindKind, words: string): string {
  return `${kind === 'sound' ? 'filetype:audio' : kind === 'gif' ? 'filemime:image/gif' : 'filetype:video'} ${words}`;
}
export function commonsHits(body: unknown, kind: FindKind): Found[] {
  const pages = Object.values(((body as any)?.query?.pages || {}) as Record<string, any>).sort((a, b) => (a.index || 0) - (b.index || 0));
  const out: Found[] = [];
  for (const p of pages) {
    const v = p?.videoinfo?.[0];
    const m = v?.extmetadata || {};
    const lic = readLicense(m.LicenseShortName?.value || '');
    const secs = Number(v?.duration) || 0;
    const title = cleanTitle(String(p?.title || ''));
    // a GIF with no length (or one 0.1 s frame) is a still picture
    if (!lic || !v?.url || !(secs > (kind === 'gif' ? 0.1 : 0)) || secs > MAX_SECS[kind]) continue;
    const about = `${m.Categories?.value || ''} ${strip(m.ImageDescription?.value).slice(0, 400)}`;
    if (!usableTitle(title, about) || /trademark/i.test(String(m.Restrictions?.value || ''))) continue;
    const der = (Array.isArray(v.derivatives) ? v.derivatives : []) as Array<{ src?: string; type?: string; height?: number }>;
    const url = noUtm(v.url);
    let file = url;
    let preview = url;
    if (kind === 'video') {
      // Commons keeps smaller WebM copies: 480p or less to look at, a lighter one to keep when the original is huge
      const webm = der.filter(d => d.src && /webm/.test(String(d.type)) && Number(d.height) > 0).sort((a, b) => Number(a.height) - Number(b.height));
      preview = noUtm((webm.filter(d => Number(d.height) <= 480).pop() || webm[0])?.src || url);
      if (Number(v.size) > 60e6) file = noUtm(webm.filter(d => Number(d.height) <= (secs > 300 ? 480 : 1080)).pop()?.src || url);
    } else if (kind === 'sound') preview = noUtm(der.find(d => d.src && /mp3|mpeg/.test(String(d.type)))?.src || url);
    else if (Number(v.size) > 6e6) preview = noUtm(v.thumburl || url);
    if (!allowedUrl('commons', file)) continue;
    out.push({
      key: `commons-${p.pageid}`, kind, source: 'commons', title, creator: author(m.Artist?.value),
      license: lic.label, licenseUrl: String(m.LicenseUrl?.value || '') || undefined, use: lic.use, page: String(v.descriptionurl || ''),
      url: file, preview, thumb: kind === 'sound' ? undefined : noUtm(v.thumburl) || undefined, secs: Math.round(secs * 10) / 10,
      size: file === url ? Number(v.size) || undefined : undefined, topics: [], indian: isIndian(`${title} ${about}`),
    });
  }
  return out;
}

const some = (list: Array<Found | null>) => list.filter((x): x is Found => !!x);
const rows = (body: unknown, key: string): any[] => { const l = (body as any)?.[key]; return Array.isArray(l) ? l : []; };
const r1 = (n: number) => Math.round(n * 10) / 10;

export function openverseHits(body: unknown): Found[] {
  return some(rows(body, 'results').map((r: any) => {
    const code = String(r?.license || '').toLowerCase();
    const lic = readLicense(code === 'cc0' ? 'CC0' : code === 'pdm' ? 'Public domain' : `CC ${code.toUpperCase()} ${r?.license_version || ''}`.trim());
    const title = cleanTitle(String(r?.title || ''));
    const secs = Number(r?.duration) / 1000 || 0;
    const tags = rows(r, 'tags').map((t: any) => String(t?.name || '')).join(' ');
    const url = String(r?.url || '');
    if (!lic || !r?.id || r?.mature || !allowedUrl('openverse', url) || !(secs > 0) || secs > MAX_SECS.sound || !usableTitle(title, tags)) return null;
    return { key: `openverse-${r.id}`, kind: 'sound' as const, source: 'openverse' as const, title, creator: strip(r.creator).slice(0, 80) || 'Unknown author', license: lic.label, licenseUrl: r.license_url || undefined, use: lic.use, page: String(r.foreign_landing_url || ''), url, preview: url, secs: r1(secs), topics: [], indian: isIndian(`${title} ${tags}`) };
  }));
}

export function freesoundFound(body: unknown): Found[] {
  return some(rows(body, 'results').map((r: any) => {
    const url = String(r?.previews?.['preview-hq-mp3'] || '');
    const l = String(r?.license || '');
    const by = /\/by\/([\d.]+)/i.exec(l);
    const lic = /zero|publicdomain/i.test(l) ? { use: 'free' as Use, label: 'CC0' } : by ? { use: 'credit' as Use, label: `CC BY ${by[1]}` } : null;
    const title = cleanTitle(String(r?.name || ''));
    const tags = rows(r, 'tags').join(' ');
    const secs = Number(r?.duration) || 0;
    if (!lic || !r?.id || !allowedUrl('freesound', url) || !(secs > 0) || secs > MAX_SECS.sound || !usableTitle(title, tags)) return null;
    return { key: `freesound-${r.id}`, kind: 'sound' as const, source: 'freesound' as const, title, creator: String(r.username || 'Unknown author'), license: lic.label, licenseUrl: l, use: lic.use, page: String(r.url || `https://freesound.org/s/${r.id}/`), url, preview: url, secs: r1(secs), topics: [], indian: isIndian(`${title} ${tags}`) };
  }));
}

const slugTitle = (u: string) => cleanTitle((u.replace(/\/+$/, '').split('/').pop() || '').replace(/-?\d+$/, '').replace(/-/g, ' ')).replace(/^./, c => c.toUpperCase());

export function pexelsHits(body: unknown, kind: FindKind): Found[] {
  return some(rows(body, 'videos').map((r: any) => {
    const files = rows(r, 'video_files').filter((f: any) => f?.file_type === 'video/mp4' && allowedUrl('pexels', String(f.link || '')))
      .sort((a: any, b: any) => (a.width * a.height || 0) - (b.width * b.height || 0));
    const title = slugTitle(String(r?.url || '')) || 'Pexels video';
    const secs = Number(r?.duration) || 0;
    if (!files.length || !(secs > 0) || secs > MAX_SECS[kind] || !usableTitle(title)) return null;
    const big = files.filter((f: any) => Math.min(f.width || 0, f.height || 0) <= 1080).pop() || files[0];
    return { key: `pexels-${kind === 'gif' ? 'g' : ''}${r.id}`, kind, source: 'pexels' as const, title, creator: String(r.user?.name || ''), license: 'Pexels licence', licenseUrl: 'https://www.pexels.com/license/', use: 'free' as const, page: String(r.url || ''), url: big.link, preview: files[0].link, thumb: r.image, secs, topics: [], indian: isIndian(title) };
  }));
}

export function pixabayHits(body: unknown, kind: FindKind): Found[] {
  return some(rows(body, 'hits').map((r: any) => {
    const v = r?.videos || {};
    const big = v.large?.url ? v.large : v.medium;
    const small = v.tiny?.url ? v.tiny : v.small || big;
    const title = slugTitle(String(r?.pageURL || '')) || strip(r?.tags).slice(0, 60) || 'Pixabay video';
    const secs = Number(r?.duration) || 0;
    if (!big?.url || !allowedUrl('pixabay', big.url) || !(secs > 0) || secs > MAX_SECS[kind] || !usableTitle(title, String(r?.tags || ''))) return null;
    return { key: `pixabay-${kind === 'gif' ? 'g' : ''}${r.id}`, kind, source: 'pixabay' as const, title, creator: String(r.user || ''), license: 'Pixabay licence', licenseUrl: 'https://pixabay.com/service/license-summary/', use: 'free' as const, page: String(r.pageURL || ''), url: big.url, preview: small.url, thumb: small.thumbnail || big.thumbnail, secs, size: Number(big.size) || undefined, topics: [], indian: isIndian(`${title} ${r?.tags || ''}`) };
  }));
}

/** The line that must go with the post (empty for "free"). */
export const creditLine = (f: Pick<Found, 'title' | 'creator' | 'license' | 'source' | 'use'>) =>
  (f.use === 'free' ? '' : `“${f.title}” by ${f.creator} (${SOURCES[f.source].name}, ${f.license})`);

const decodeSafe = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
/** The same file reached through two sources (Openverse also lists Freesound and Commons) is shown once. */
export const sameFile = (u: string) => {
  const s = u.split('?')[0];
  const fs = /previews\/\d+\/(\d+)_/.exec(s);
  return fs ? `fs${fs[1]}` : decodeSafe(s).toLowerCase();
};
