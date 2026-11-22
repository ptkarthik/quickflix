/**
 * Film pictures for the smart edit: a pool of different pictures of ONE film (official TMDB stills + web pictures the
 * AI checked are really from that film), no near-duplicates, each with a short description — then each sentence you say
 * about the film gets its own pictures that fit what you're saying, never the same picture twice.
 */

/** dHash of a 9×8 grayscale image (72 bytes, row by row) → 64-bit fingerprint. */
export function dhash(gray: Buffer): bigint {
  if (gray.length < 72) return 0n;
  let h = 0n;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) h = (h << 1n) | (gray[y * 9 + x] > gray[y * 9 + x + 1] ? 1n : 0n);
  return h;
}

export function hamming(a: bigint, b: bigint): number {
  let v = a ^ b;
  let n = 0;
  while (v) { n += Number(v & 1n); v >>= 1n; }
  return n;
}

/** Indices to keep: the first of every group of look-alike pictures (same still re-uploaded, with / without text, re-cropped). */
export function dedupeHashes(hashes: bigint[], maxDist = 10): number[] {
  const keep: number[] = [];
  hashes.forEach((h, i) => { if (!keep.some(k => hamming(hashes[k], h) <= maxDist)) keep.push(i); });
  return keep;
}

/** Web address safe to download a picture from (no local / private network addresses). */
export function publicImageUrl(u: string): boolean {
  let url: URL;
  try { url = new URL(u); } catch { return false; }
  if (!/^https?:$/.test(url.protocol)) return false;
  const h = url.hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || h === '[::1]') return false;
  if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h)) return false;
  return true;
}

export interface FilmInfo { title: string; year?: string; cast: string[]; overview?: string }

/** The title as a search engine sees it: symbols out ("[REC]" → "REC", "Kaithi: Part 2" → "Kaithi Part 2"). */
export const searchTitle = (t: string) => t.replace(/[^\p{L}\p{N}'\s]+/gu, ' ').replace(/\s+/g, ' ').trim();

/** Web searches for scene pictures of one film: the exact title + its lead actor first (that pins the film), then stills. */
export function webQueries(f: FilmInfo): string[] {
  const t = `"${searchTitle(f.title)}"`;
  const y = f.year || '';
  return [f.cast[0] ? `${t} ${y} ${f.cast[0]} scene` : '', `${t} ${y} movie stills`].filter(Boolean).map(q => q.replace(/\s+/g, ' ').trim());
}

/**
 * Is a web result's page about this film? Its page name (host + title) must contain the film's title as whole words —
 * drops the "best horror films of 2007" lists of other films before the AI even looks.
 */
const STOCK_SITES = /^(www\.)?(alamy|shutterstock|gettyimages|istockphoto|dreamstime|depositphotos|123rf|agefotostock|bigstockphoto|stock\.adobe|pond5|mediastorehouse|photos\.com)\b/i;

export function aboutFilm(label: string, title: string): boolean {
  const norm = (s: string) => ` ${s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
  // stock-photo sites only show watermarked previews ("alamy" across the picture) — never usable
  if (STOCK_SITES.test(label)) return false;
  const t = norm(searchTitle(title)).trim();
  return !!t && norm(label).includes(` ${t} `);
}

/** Prompt for the picture check: pictures 1..official are the film's own stills; the rest come from the web and must be checked. */
export function CHECK_PROMPT(f: FilmInfo, official: number, total: number) {
  return `You are checking pictures for a film-review video about ONE film:
"${f.title}"${f.year ? ` (${f.year})` : ''}${f.cast.length ? `, starring ${f.cast.join(', ')}` : ''}.${f.overview ? `\nStory: ${f.overview}` : ''}

${total} pictures follow, each after its number. Pictures 1-${official} are OFFICIAL stills of this film (use them to know its actors, look and setting).${total > official ? ` Pictures ${official + 1}-${total} come from a web search and may be WRONG: another film with a similar name, a different film of the same actor, an award show / event / interview photo, fan art, a poster collage, a meme, a news thumbnail.` : ''}

For EVERY picture answer:
- "ok": true only if it is clearly a scene or still FROM THIS FILM (same actors in this film's look / setting / costumes, or matching an official still). Any doubt → false. Official stills are ok unless they are mostly text.
- "text": true if big text, a logo, a watermark, a collage or borders cover a large part of it.
- "desc": what the picture shows in 6-14 plain words (who, what they do, mood) — e.g. "hero angry, holding a gun in a dark warehouse", "couple laughing at a wedding", "villain close-up, menacing smile".
- "mood": one of action, emotional, romantic, funny, tense, dark, happy, calm, grand.
- "same": if it shows the SAME shot or artwork as an EARLIER picture (even cropped, zoomed, recoloured, with or without text, or as part of a collage), that earlier picture's number; else 0.

Answer JSON only: {"pictures":[{"n":1,"ok":true,"text":false,"desc":"...","mood":"...","same":0}, ...]} with all ${total} pictures in order.`;
}

export interface PictureCheck { ok: boolean; text: boolean; desc: string; mood: string; /** 0-based index of an earlier picture showing the same shot, else -1 */ same: number }

export function readChecks(raw: unknown, n: number): PictureCheck[] {
  const list = (raw && typeof raw === 'object' && Array.isArray((raw as { pictures?: unknown }).pictures) ? (raw as { pictures: unknown[] }).pictures : Array.isArray(raw) ? raw : []) as Array<Record<string, unknown>>;
  const out: PictureCheck[] = Array.from({ length: n }, () => ({ ok: false, text: false, desc: '', mood: '', same: -1 }));
  list.forEach((p, i) => {
    const k = Number.isInteger(p?.n) ? (p.n as number) - 1 : i;
    if (k < 0 || k >= n) return;
    out[k] = { ok: p.ok === true, text: p.text === true, desc: typeof p.desc === 'string' ? p.desc.trim().slice(0, 140) : '', mood: typeof p.mood === 'string' ? p.mood.trim().toLowerCase().slice(0, 20) : '',
      same: Number.isInteger(p.same) && (p.same as number) >= 1 && (p.same as number) - 1 < k ? (p.same as number) - 1 : -1 };
  });
  return out;
}

/** How many pictures each sentence gets: about one per `per` seconds, at least one; fewer when the pool is small. */
export function pictureNeeds(secs: number[], pool: number, per = 2.6): number[] {
  const need = secs.map(s => Math.max(1, Math.round(s / per)));
  // shrink the longest asks first until every picture can be different (each then stays on screen longer)
  let total = need.reduce((a, b) => a + b, 0);
  while (total > pool) {
    const i = need.reduce((best, v, j) => (v > need[best] ? j : best), 0);
    if (need[i] <= 1) break;
    need[i]--;
    total--;
  }
  return need;
}

export function MATCH_PROMPT(film: string, pics: Array<{ desc: string; mood: string }>, sentences: Array<{ text: string; need: number }>, tone?: string) {
  return `A film reviewer talks about "${film}"${tone ? ` (the video's tone: ${tone})` : ''}. While each sentence plays, pictures of the film are shown.
Pick, for each sentence, the pictures that best fit WHAT IS SAID (the character, scene, emotion, action or quality mentioned). If a sentence is general (rating, opinion), pick the most striking pictures that match its feeling.
Never use a picture twice in the whole video. Give each sentence exactly the number of pictures asked, best first.

Pictures:
${pics.map((p, i) => `${i + 1}. ${p.desc || 'a still of the film'}${p.mood ? ` [${p.mood}]` : ''}`).join('\n')}

Sentences:
${sentences.map((s, i) => `${i + 1}. (${s.need} picture${s.need > 1 ? 's' : ''}) ${s.text}`).join('\n')}

Answer JSON only: {"picks":[[picture numbers for sentence 1],[...sentence 2], ...]}`;
}

/**
 * The AI's picks → for each sentence the picture indices (0-based), every picture used at most once while there are
 * unused ones left. Missing / repeated / invalid picks are filled from the unused pictures in order; when the pool runs
 * out, the picture shown longest ago is reused.
 */
export function readPicks(raw: unknown, need: number[], pool: number): number[][] {
  const lists = (raw && typeof raw === 'object' && Array.isArray((raw as { picks?: unknown }).picks) ? (raw as { picks: unknown[] }).picks : []) as unknown[];
  const used = new Set<number>();
  const out = need.map((n, i) => {
    const want = (Array.isArray(lists[i]) ? lists[i] : []) as unknown[];
    const got: number[] = [];
    for (const v of want) {
      const k = Number(v) - 1;
      if (got.length >= n) break;
      if (Number.isInteger(k) && k >= 0 && k < pool && !used.has(k)) { used.add(k); got.push(k); }
    }
    return got;
  });
  // fill what the AI left out
  const lastUse: number[] = Array(pool).fill(-1);
  out.forEach((g, i) => g.forEach(k => (lastUse[k] = i)));
  out.forEach((g, i) => {
    while (g.length < need[i] && pool > 0) {
      const free = [...Array(pool).keys()].find(k => !used.has(k));
      let k: number;
      if (free != null) k = free;
      else {
        // all used: the one shown longest ago that isn't already in this sentence (or its neighbour)
        const cand = [...Array(pool).keys()].filter(x => !g.includes(x) && !(out[i - 1] || []).includes(x));
        if (!cand.length) break;
        k = cand.reduce((a, b) => (lastUse[b] < lastUse[a] ? b : a));
      }
      used.add(k);
      lastUse[k] = i;
      g.push(k);
    }
  });
  return out;
}
