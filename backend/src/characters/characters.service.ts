import { BadRequestException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { CAPTION_LANGUAGES, OttAiService } from '../ott/ott-ai.service';
import { SHORT_PROMPT, ShortInput, ShortKit, plainChecks, postSentences, readShort, shortDescription, shortTitle } from './short-kit.util';
import { ESSAY_PROMPT, Essay, EssayWho, KIT_PROMPT, MoneyFact, YoutubeKit, chapterTimes, fullDescription, infoboxMoney, moneySentences, plainEssay, plainKit, readEssay, readKit } from './youtube.util';
import { OttMediaService } from '../ott/ott-media.service';
import {
  CriticNote, CharacterWriteup, PROFILE_PROMPT, PromptInput, WikiSection, cleanCharacter, criticNotes, mentionRe, mentions, mentionsInContext, nameKeys, plainWriteup, readProfile, sectionText, sentences, splitSections,
} from './characters.util';
import { CharacterIntel, IntelSource, LENS, RESEARCH_PROMPT, callName, outletName, paragraphs, pickLinks, readIntel, relevant } from './intel.util';

const TMDB = 'https://api.themoviedb.org/3';
const WIKI = 'https://en.wikipedia.org/w/api.php';
const DIR = path.join(process.cwd(), 'data', 'characters');
// Wikipedia asks for a descriptive User-Agent; nothing personal in it
// (optional WIKIPEDIA_CONTACT in .env — a site or email of yours — gets a friendlier rate limit from Wikimedia)
const UA = () => ({ 'User-Agent': `CineAIStudio/1.0 (${process.env.WIKIPEDIA_CONTACT || 'local film-post app'})` });
const WIKI_DAYS = 7;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const norm = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export type Kind = 'movie' | 'tv';

/**
 * Is this article about the CHARACTER in this film? Not a film / series / album that shares the name ("Eeswaran" is
 * also a 2021 Silambarasan film), and it names this film as a whole word together with its year or director —
 * a one-word title like "Scene" appears in almost any article.
 */
export function isCharacterArticle(text: string, f: Pick<FilmInfo, 'title' | 'year' | 'director'>): boolean {
  const lead = (text || '').slice(0, 400);
  // a film / album / … that shares the name — unless the lead calls it a character ("a fictional character in … novel")
  if (!/\b(?:character|fictional|protagonist|antagonist|villain|anti-hero)\b/i.test(lead) &&/\b(?:is|was) an? (?:[\w'’-]+ ){0,6}(?:film|movie|television series|tv series|web series|miniseries|series|album|song|soundtrack|novel|video game|play)\b/i.test(lead)) return false;
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const title = new RegExp(`(^|[^\\p{L}])${esc(f.title)}([^\\p{L}]|$)`, 'iu');
  if (!title.test(text)) return false;
  const surnames = (f.director || '').split(/,\s*/).map(d => d.trim().split(' ').slice(-1)[0]).filter(w => w && w.length > 2);
  return (!!f.year && text.includes(f.year)) || surnames.some(s => text.includes(s));
}
/**
 * The film's own article among search hits: "The Godfather" / "The Godfather (film)". Punctuation and spacing don't
 * count — TMDB's "K.G.F: Chapter 2" is Wikipedia's "KGF: Chapter 2".
 */
export function filmArticleTitle(title: string, hits: string[]): string | null {
  const squash = (s: string) => norm(s).replace(/ /g, '');
  const t = squash(title);
  return hits.find(h => {
    const n = squash(h.replace(/\s*\((?:\d{4} )?(?:[\w ]+ )?(?:film|TV series|series|miniseries)\)$/i, ''));
    return !!t && n === t && (!/\(/.test(h) || /film|series/i.test(h));
  }) || null;
}

/** TMDB's person.gender: 1 female, 2 male, 0 / 3 not set or non-binary */
export const genderOf = (g: unknown): 'male' | 'female' | null => (g === 2 ? 'male' : g === 1 ? 'female' : null);

export interface PhotoPick { ref: string; thumb: string; source: 'still' | 'web'; label: string; /** from this film (a still, or a page that names the film / character) — safe to put on slides */ inFilm?: boolean }
/** pictures of the character (checked: the AI matched the actor's face) */
export interface CharacterPhotos { photos: PhotoPick[]; checked: boolean; model?: string; note: string }

export interface CastMember { personId: number; actor: string; character: string; photo: string | null; order: number; episodes?: number }
export interface FilmInfo { kind: Kind; id: number; title: string; year: string | null; director: string | null; overview: string | null; poster: string | null; backdrop: string | null; language: string | null; genres: string[] }
export interface CharacterProfile {
  key: string;
  builtAt: string;
  film: FilmInfo;
  character: string;
  actor: { id: number; name: string; /** from TMDB (the character usually matches the actor) — for he / she on the slides */ gender?: 'male' | 'female' | null; photo: string | null; bio: string | null; knownFor: Array<{ title: string; year: string | null; character: string | null }>; photos: string[] };
  sources: {
    filmArticle: { title: string; url: string } | null;
    /** Wikipedia was busy (rate limit) — some sources may be missing; try "Fetch again" in a minute */
    wikiBusy?: boolean;
    characterArticle: { title: string; url: string; text: string } | null;
    plot: string[];
    casting: string[];
    /** pop culture / legacy: where the character lives on */
    legacy: string[];
    /** production / box office / awards sentences — for "did you know" facts */
    trivia?: string[];
  };
  critics: CriticNote[];
  writeup: CharacterWriteup;
  /** character: pictures from the character's own Wikipedia article (usually a still of them in the role) */
  images: { stills: string[]; posters: string[]; character?: string[] };
}

/** Character Spotlight: a film's characters (TMDB), what's written about one of them (Wikipedia), and a write-up. */
@Injectable()
export class CharactersService {
  private readonly logger = new Logger(CharactersService.name);
  constructor(private readonly ai: OttAiService, private readonly media: OttMediaService) {}

  private async tmdb(p: string, params: Record<string, string | number> = {}): Promise<any> {
    const key = process.env.TMDB_API_KEY;
    if (!key) throw new ServiceUnavailableException('TMDB_API_KEY is missing in backend/.env');
    const q = new URLSearchParams({ api_key: key, ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])) });
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(`${TMDB}${p}?${q}`, { signal: AbortSignal.timeout(15000) });
        if (res.status === 429) { await sleep(1500 * (attempt + 1)); continue; }
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`TMDB HTTP ${res.status}`);
        return await res.json();
      } catch (e) {
        if (attempt === 2) throw e;
        await sleep(700 * (attempt + 1));
      }
    }
    return null;
  }

  /** set when Wikipedia said "too many requests" during this build */
  private wikiBusy = false;
  /** one Wikipedia request at a time, a short gap between them; cached for a week */
  private wikiQueue: Promise<unknown> = Promise.resolve();
  private async wiki(params: Record<string, string>): Promise<any> {
    const qs = new URLSearchParams({ format: 'json', formatversion: '2', ...params }).toString();
    const cache = path.join(DIR, 'wiki', `${Buffer.from(qs).toString('base64url').slice(0, 180)}.json`);
    try {
      const st = fs.statSync(cache);
      if (Date.now() - st.mtimeMs < WIKI_DAYS * 86400_000) return JSON.parse(fs.readFileSync(cache, 'utf8'));
    } catch { /* not cached */ }
    const run = async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const res = await fetch(`${WIKI}?${qs}`, { headers: UA(), signal: AbortSignal.timeout(15000) });
          if (res.status === 429 || res.status === 503) { this.wikiBusy = true; await sleep(2500 * (attempt + 1)); continue; }
          if (!res.ok) return null;
          const j = await res.json();
          try { fs.mkdirSync(path.dirname(cache), { recursive: true }); fs.writeFileSync(cache, JSON.stringify(j)); } catch { /* fine */ }
          return j;
        } catch {
          await sleep(800);
        }
      }
      return null;
    };
    const p = this.wikiQueue.then(run, run);
    this.wikiQueue = p.then(() => sleep(350), () => sleep(350));
    const out = await p;
    if (out) this.wikiBusy = false;
    return out;
  }

  async search(q: string) {
    // "vikram 2022" → search "vikram", that year first
    const m = (q || '').trim().slice(0, 100).match(/^(.*?)(?:\s*\(?((?:19|20)\d{2})\)?)?$/);
    const query = (m?.[1] || '').trim() || (q || '').trim();
    const year = m?.[2] || null;
    if (!query) return [];
    const j = await this.tmdb('/search/multi', { query, include_adult: 'false' });
    const yearOf = (r: any) => ((r.release_date || r.first_air_date || '') as string).slice(0, 4);
    return ((j?.results || []) as any[])
      .filter(r => r.media_type === 'movie' || r.media_type === 'tv')
      .sort((a, b) => (year ? Number(yearOf(b) === year) - Number(yearOf(a) === year) : 0))
      .slice(0, 16)
      .map(r => ({
        kind: r.media_type as Kind, id: r.id as number, title: (r.title || r.name) as string,
        year: ((r.release_date || r.first_air_date || '') as string).slice(0, 4) || null,
        poster: (r.poster_path as string) || null, language: (r.original_language as string) || null, overview: (r.overview as string) || '',
      }));
  }

  private async filmInfo(kind: Kind, id: number) {
    const j = await this.tmdb(`/${kind}/${id}`, { append_to_response: kind === 'tv' ? 'aggregate_credits,images' : 'credits,images', include_image_language: 'en,null' });
    if (!j) throw new NotFoundException('That title is not on TMDB');
    const director = kind === 'tv'
      ? ((j.created_by || []) as any[]).map(c => c.name).join(', ') || null
      : ((j.credits?.crew || []) as any[]).filter(c => c.job === 'Director').map(c => c.name).join(', ') || null;
    const film: FilmInfo = {
      kind, id, title: j.title || j.name, year: ((j.release_date || j.first_air_date || '') as string).slice(0, 4) || null, director,
      overview: j.overview || null, poster: j.poster_path || null, backdrop: j.backdrop_path || null, language: j.original_language || null,
      genres: ((j.genres || []) as any[]).map(g => g.name),
    };
    const cast: CastMember[] = kind === 'tv'
      ? ((j.aggregate_credits?.cast || []) as any[]).map((c, i) => ({
          personId: c.id, actor: c.name, photo: c.profile_path || null, order: i,
          character: cleanCharacter(((c.roles || []) as any[]).sort((a, b) => b.episode_count - a.episode_count)[0]?.character || ''),
          episodes: c.total_episode_count,
        }))
      : ((j.credits?.cast || []) as any[]).map(c => ({ personId: c.id, actor: c.name, photo: c.profile_path || null, order: c.order, character: cleanCharacter(c.character || '') }));
    const images = {
      stills: ((j.images?.backdrops || []) as any[]).sort((a, b) => b.vote_count - a.vote_count).slice(0, 24).map(b => b.file_path as string),
      posters: ((j.images?.posters || []) as any[]).sort((a, b) => b.vote_count - a.vote_count).slice(0, 8).map(b => b.file_path as string),
    };
    if (film.backdrop && !images.stills.includes(film.backdrop)) images.stills.unshift(film.backdrop);
    if (film.poster && !images.posters.includes(film.poster)) images.posters.unshift(film.poster);
    return { film, cast: cast.filter(c => c.character && !/^(self|himself|herself|narrator)$/i.test(c.character)).slice(0, 60), images };
  }

  async cast(kind: string, id: number) {
    if (kind !== 'movie' && kind !== 'tv') throw new BadRequestException('kind must be movie or tv');
    if (!Number.isFinite(id) || id <= 0) throw new BadRequestException('Bad TMDB id');
    return this.filmInfo(kind, id);
  }

  // ───────────────────────── Wikipedia ─────────────────────────

  private async extract(title: string): Promise<{ title: string; text: string } | null> {
    const j = await this.wiki({ action: 'query', prop: 'extracts', explaintext: '1', redirects: '1', titles: title });
    const p = j?.query?.pages?.[0];
    return p && !p.missing && p.extract ? { title: p.title, text: p.extract as string } : null;
  }
  private async searchWiki(q: string, n = 6): Promise<string[]> {
    const j = await this.wiki({ action: 'query', list: 'search', srsearch: q, srlimit: String(n) });
    return ((j?.query?.search || []) as any[]).map(r => r.title as string);
  }
  private url = (title: string, section?: string) => `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}${section ? `#${encodeURIComponent(section.replace(/ /g, '_'))}` : ''}`;

  /** The film's own article: "The Godfather" / "The Godfather (film)" — the title must match. */
  private async filmArticle(f: FilmInfo) {
    const ok = filmArticleTitle(f.title, await this.searchWiki(`${f.title} ${f.year || ''} ${f.kind === 'tv' ? 'TV series' : 'film'}`));
    return ok ? this.extract(ok) : null;
  }

  /** A character's own article ("Luca Brasi", "Michael Corleone") — only when the title is the character's name. */
  private async characterArticle(character: string, f: FilmInfo) {
    const n = norm(character);
    if (n.split(' ').length < 1 || n.length < 4) return null;
    const hits = await this.searchWiki(`${character} ${f.title} character`);
    const ok = hits.find(h => {
      const base = norm(h.replace(/\s*\([^)]*\)$/, ''));
      return base === n || (base.length > 4 && n.endsWith(base) && n.split(' ').length > base.split(' ').length);
    });
    if (!ok) return null;
    const ex = await this.extract(ok);
    return ex && isCharacterArticle(ex.text, f) ? ex : null;
  }

  /** Photos on an article (not logos / icons / maps), the ones named after the character first. */
  private async articlePictures(title: string, keys: string[]): Promise<string[]> {
    const j = await this.wiki({ action: 'query', generator: 'images', gimlimit: '30', titles: title, prop: 'imageinfo', iiprop: 'url|size|mime' });
    const named = (t: string) => keys.some(k => t.toLowerCase().includes(k.toLowerCase()));
    return ((j?.query?.pages || []) as any[])
      .map(p => ({ t: String(p.title || ''), i: p.imageinfo?.[0] }))
      .filter(x => x.i && /^image\/(jpeg|png|webp|gif)$/.test(x.i.mime) && x.i.width >= 180 && x.i.height >= 180 && !/logo|icon|symbol|signature|flag|map|commons|wiki|edit|stub|question/i.test(x.t))
      .sort((a, b) => Number(named(b.t)) - Number(named(a.t)))
      .map(x => x.i.url as string)
      .slice(0, 6);
  }

  // ───────────────────────── profile ─────────────────────────

  private file = (key: string) => path.join(DIR, `${key.replace(/[^\w-]/g, '_')}.json`);
  private read(key: string): CharacterProfile | null {
    try { return JSON.parse(fs.readFileSync(this.file(key), 'utf8')); } catch { return null; }
  }
  private write(p: CharacterProfile) {
    try { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(this.file(p.key), JSON.stringify(p, null, 1)); } catch (e) { this.logger.warn(`[Characters] cache: ${(e as Error).message}`); }
  }

  async profile(body: Record<string, unknown>): Promise<CharacterProfile> {
    const kind = body?.kind === 'tv' ? 'tv' : 'movie';
    const id = Number(body?.id);
    const personId = Number(body?.personId);
    const character = cleanCharacter(typeof body?.character === 'string' ? body.character.slice(0, 120) : '');
    if (!Number.isFinite(id) || !Number.isFinite(personId) || !character) throw new BadRequestException('Pick a character first');
    const key = `${kind}-${id}-${personId}-${norm(character).replace(/ /g, '-')}`;
    const read = this.read(key);
    // made before the 10+ slide deck (no full arc / power moves / facts sources) → build it again
    const cached = read && Array.isArray(read.writeup?.powerMoves) && Array.isArray(read.sources?.trivia) ? read : null;
    // made before he / she: ask TMDB for the actor's gender once and keep it
    if (cached && cached.actor.gender === undefined) {
      const person = await this.tmdb(`/person/${personId}`).catch(() => null);
      cached.actor.gender = genderOf(person?.gender);
      this.write(cached);
    }
    if (cached && !body?.refresh && !body?.rewrite) return cached;

    let p: CharacterProfile;
    if (cached && body?.rewrite && !body?.refresh) p = cached;
    else p = await this.gather(kind, id, personId, character, key);
    p.writeup = await this.writeup(p, body?.ai !== false);
    p.builtAt = new Date().toISOString();
    this.write(p);
    return p;
  }

  private async gather(kind: Kind, id: number, personId: number, character: string, key: string): Promise<CharacterProfile> {
    const [{ film, cast, images }, person] = await Promise.all([
      this.filmInfo(kind, id),
      this.tmdb(`/person/${personId}`, { append_to_response: 'images,combined_credits' }),
    ]);
    if (!person) throw new NotFoundException('That actor is not on TMDB');
    if (!cast.some(c => c.personId === personId && norm(c.character) === norm(character))) throw new BadRequestException(`${person.name} doesn't play ${character} in ${film.title}`);
    const keys = nameKeys(character, cast.map(c => c.character));
    const actorKeys = [person.name as string, ...(String(person.name).split(' ').length > 1 ? [String(person.name).split(' ').slice(-1)[0]] : [])].filter(k => k.length > 3);

    this.wikiBusy = false;
    const filmArt = await this.filmArticle(film);
    const charArt = await this.characterArticle(character, film);
    const wikiBusy = this.wikiBusy && (!filmArt || !charArt);
    const fSecs: WikiSection[] = filmArt ? splitSections(filmArt.text) : [];
    const cSecs: WikiSection[] = charArt ? splitSections(charArt.text) : [];
    const plotText = sectionText(fSecs, /^(plot|synopsis|story|premise|summary|plot summary)$/i);
    const prodText = sectionText(fSecs, /^(cast|casting|production|development|pre-?production|characters?)$/i);
    const receptionText = sectionText(fSecs, /reception|critical|reviews?|accolades|response|analysis|themes/i);
    const LEGACY = /legacy|popular culture|cultural|influence|impact|homage|parod/i;

    const plot = mentionsInContext(plotText, keys).slice(0, 40);
    // "did you know" material: production, filming, box office, awards (the whole film — facts, not opinions)
    const trivia = sentences(sectionText(fSecs, /^(production|development|pre-?production|filming|principal photography|casting|music|soundtrack|box office|accolades|awards|release|marketing|future|sequel|legacy)$/i))
      .filter(s => /\d|first|only|record|highest|largest|biggest|longest|became|shot|filmed|cast|budget|sequel/i.test(s) && s.length < 320)
      .slice(0, 16);
    const casting = [...mentions(prodText, [...keys, ...actorKeys]), ...mentions(sectionText(cSecs, /casting|portrayal|production|development|creation|actor/i), actorKeys)]
      .filter((s, i, a) => a.indexOf(s) === i).slice(0, 8);
    const critics = [
      ...(charArt ? criticNotes(sectionText(cSecs, /reception|critical|analysis|portrayal|characteri[sz]ation|review/i), [...keys, 'the character'], actorKeys, `Wikipedia — ${charArt.title}`, this.url(charArt.title)) : []),
      ...(filmArt ? criticNotes(receptionText, keys, actorKeys, `Wikipedia — ${filmArt.title}`, this.url(filmArt.title, 'Reception')) : []),
    ].filter((c, i, a) => a.findIndex(x => x.text === c.text) === i).slice(0, 12);

    const characterPics = charArt ? await this.articlePictures(charArt.title, keys) : [];
    const legacy = [...mentions(sectionText(cSecs, LEGACY), keys), ...mentions(sectionText(fSecs, LEGACY), keys)].filter((s, i, a) => a.indexOf(s) === i).slice(0, 8);

    const credits = ((person.combined_credits?.cast || []) as any[])
      .filter(c => c.id !== id && (c.character || '').trim())
      .sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0))
      .slice(0, 6)
      .map(c => ({ title: (c.title || c.name) as string, year: ((c.release_date || c.first_air_date || '') as string).slice(0, 4) || null, character: cleanCharacter(c.character) || null }));

    return {
      key, builtAt: '', film, character,
      actor: {
        id: personId, name: person.name, gender: genderOf(person.gender), photo: person.profile_path || null,
        bio: sentences(person.biography || '').slice(0, 4).join(' ') || null,
        knownFor: credits,
        photos: ((person.images?.profiles || []) as any[]).sort((a, b) => b.vote_count - a.vote_count).slice(0, 10).map(i => i.file_path as string),
      },
      sources: {
        filmArticle: filmArt ? { title: filmArt.title, url: this.url(filmArt.title) } : null,
        wikiBusy,
        characterArticle: charArt ? { title: charArt.title, url: this.url(charArt.title), text: sentences(cSecs.find(s => s.heading === 'Lead')?.text || charArt.text).slice(0, 6).join(' ') } : null,
        plot, casting, legacy, trivia,
      },
      critics,
      writeup: plainWriteup({ film: { ...film, overview: film.overview }, character, actor: person.name, plot, characterArticle: null, casting, trivia, actorBio: null, critics }),
      images: { ...images, character: characterPics },
    };
  }

  // ───────────────────────── character intelligence ─────────────────────────

  /** one article's text: the live page, else its web.archive.org copy (a page that's gone or blocks readers) */
  private async readArticle(url: string, archive: string | null): Promise<string[] | null> {
    const get = async (u: string) => {
      try {
        const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) CineAIStudio/1.0', Accept: 'text/html' }, redirect: 'follow', signal: AbortSignal.timeout(10000) });
        if (!r.ok || !/html/i.test(r.headers.get('content-type') || '')) return null;
        const html = (await r.text()).slice(0, 3_000_000);
        const ps = paragraphs(html);
        return ps.join(' ').length > 800 ? ps : null;
      } catch { return null; }
    };
    return (await get(url)) || (await get(archive || `https://web.archive.org/web/2025/${url}`));
  }

  /**
   * Character intelligence: reviews, interviews and analysis about this character (the articles Wikipedia cites for
   * the film / the character, TMDB user reviews, Wikipedia's production & themes text) → insights most viewers
   * missed, each backed by an exact sentence from its source (checked — anything else is dropped). Cached per character.
   */
  async characterIntel(body: Record<string, unknown>): Promise<CharacterIntel> {
    const p = await this.profile({ kind: body?.kind, id: body?.id, personId: body?.personId, character: body?.character });
    const cache = path.join(DIR, 'intel', `${p.key.replace(/[^\w-]/g, '_')}.json`);
    if (!body?.refresh) {
      try {
        const c = JSON.parse(fs.readFileSync(cache, 'utf8')) as CharacterIntel;
        // made by the older engine (before the 12 research dimensions) → research again
        if (c.insights.every(i => i.basis)) return c;
      } catch { /* not yet */ }
    }

    const keys = [...nameKeys(p.character), p.actor.name, ...(p.actor.name.split(' ').length > 1 ? [p.actor.name.split(' ').slice(-1)[0]] : [])].filter(k => k.length > 3);
    // the links Wikipedia cites for the film and for the character
    const articles = [p.sources.filmArticle?.title, p.sources.characterArticle?.title].filter((t): t is string => !!t);
    const links: string[] = [];
    for (const t of articles) {
      const j = await this.wiki({ action: 'query', prop: 'extlinks', titles: t, ellimit: '500' });
      links.push(...(((j?.query?.pages?.[0]?.extlinks || []) as Array<{ url: string }>).map(x => x.url)));
    }
    const picks = pickLinks(links, p.film, [p.character, p.actor.name], 20);

    // read them (6 at a time), keep the first 12 with something to say about the character
    const sources: IntelSource[] = [];
    for (let i = 0; i < picks.length && sources.length < 12; i += 6) {
      const got = await Promise.all(picks.slice(i, i + 6).map(async l => ({ l, ps: await this.readArticle(l.url, l.archive) })));
      for (const { l, ps } of got) {
        const text = ps ? relevant(ps, keys, 3200) : '';
        if (text.length > 300 && sources.length < 12) sources.push({ n: 0, outlet: outletName(l.url), url: l.url, kind: l.kind, text });
      }
    }
    // audience reviews on TMDB (opinions — labelled so)
    const rv = await this.tmdb(`/${p.film.kind}/${p.film.id}/reviews`).catch(() => null);
    for (const r of ((rv?.results || []) as Array<{ author?: string; content?: string; url?: string }>).filter(r => (r.content || '').length > 500).sort((a, b) => (b.content || '').length - (a.content || '').length).slice(0, 3)) {
      const text = relevant((r.content || '').split(/\n+/).map(s => s.replace(/[*_#>]/g, '').trim()).filter(s => s.length > 40), keys, 2500);
      if (text.length > 200) sources.push({ n: 0, outlet: `TMDB review by ${r.author || 'a viewer'}`, url: r.url || `https://www.themoviedb.org/${p.film.kind}/${p.film.id}/reviews`, kind: 'audience', text });
    }
    // Wikipedia's own production / casting / themes text, and the character's article
    for (const t of articles) {
      const ex = await this.extract(t);
      if (!ex) continue;
      const secs = splitSections(ex.text);
      const part = t === p.sources.characterArticle?.title ? ex.text : sectionText(secs, /^(production|development|pre-?production|casting|filming|principal photography|design|costume|themes?|analysis|style|legacy|influence|characters?)$/i);
      const text = relevant(part.split(/\n+/).filter(s => s.length > 40), keys, 4000);
      if (text.length > 300) sources.push({ n: 0, outlet: 'Wikipedia', url: this.url(t), kind: 'wikipedia', text });
    }
    // the story itself — for the quiz, open questions, parallels… (facts from it would just retell the plot; readIntel drops them)
    if (p.sources.plot.length) sources.push({ n: 0, outlet: 'Wikipedia (plot)', url: p.sources.filmArticle?.url || this.url(p.film.title), kind: 'plot', text: p.sources.plot.join('\n').slice(0, 6000) });
    // the same review read twice (live page + its archive / amp / lite copy; the film's article as the "character" article) counts once
    const sig = (t: string) => t.replace(/\W+/g, '').toLowerCase().slice(0, 300);
    for (let i = sources.length - 1; i >= 0; i--) if (sources.findIndex(x => sig(x.text) === sig(sources[i].text) || (x.outlet === sources[i].outlet && x.kind === sources[i].kind && sig(x.text).slice(0, 120) === sig(sources[i].text).slice(0, 120))) < i) sources.splice(i, 1);
    sources.forEach((s, i) => { s.n = i + 1; });

    const excerpts = sources.filter(s => s.kind !== 'wikipedia' && s.kind !== 'plot').flatMap(s => s.text.split('\n').filter(t => mentionRe(keys).test(t)).slice(0, 3).map(t => ({ outlet: s.outlet, url: s.url, text: t.slice(0, 700) })));
    const base: CharacterIntel = {
      key: p.key, builtAt: new Date().toISOString(),
      sources: sources.map(({ text, ...s }) => ({ ...s, chars: text.length })),
      insights: [], takes: [], quiz: [], dropped: 0, ai: false, excerpts,
      note: sources.some(s => s.kind !== 'plot') ? `${sources.length} sources read.` : 'No reviews or interviews about this character were found (Wikipedia cites none for this title yet).',
    };
    if (!sources.some(s => s.kind !== 'plot')) return base;

    let out = base;
    const who = { character: p.character, actor: p.actor.name, film: p.film.title, year: p.film.year, director: p.film.director };
    const clean = (t: string) => t.replace(/^```(?:json)?\s*|\s*```$/g, '');
    // two research passes side by side: dimensions 1–6 + hidden details (+ quiz), dimensions 7–12 + discoveries + audience (+ takes)
    // a thin answer (under 4 backed items) goes to the next model; a pass that fails is tried once more after a pause
    // (when no model gives 4, the best smaller answer is kept rather than nothing)
    type Read = NonNullable<ReturnType<typeof readIntel>>;
    const size = (r: Read) => r.insights.length + r.quiz.length;
    // a shorter version of every source — for the backup AI (Groq's free tier takes far fewer words per minute)
    const compact = sources.map(x => ({ ...x, text: x.text.slice(0, x.kind === 'plot' ? 1500 : 1400) }));
    const once = async (passNo: 1 | 2): Promise<{ text: string; model: string; read: Read }> => {
      let best: { text: string; read: Read } | null = null;
      try {
        return await attempt(RESEARCH_PROMPT(who, sources, passNo), 16000, 4, b => { best = b; }, () => best);
      } catch (e) {
        const b = best as { text: string; read: Read } | null;
        if (b && size(b.read) > 0) return { text: b.text, model: 'best available', read: b.read };
        // Gemini out of quota / busy → the same research on the backup, from shorter excerpts (quotes still checked against the full text)
        try { return await attempt(RESEARCH_PROMPT(who, compact, passNo), 6000, 1, () => undefined, () => null); } catch { throw e; }
      }
    };
    const attempt = async (prompt: string, maxTokens: number, min: number, keep: (b: { text: string; read: Read }) => void, cur: () => { text: string; read: Read } | null) => {
      {
        const r = await this.ai.generateParts([{ text: prompt }], {
          json: true, maxTokens, temperature: 0.45, timeoutMs: 130000, prefer: ['gemini-3-flash-preview', 'gemini-3.5-flash'],
          accept: t => {
            try {
              const read = readIntel(JSON.parse(clean(t)), sources);
              const b = cur();
              if (read && (!b || size(read) > size(b.read))) keep({ text: t, read });
              return !!read && size(read) >= min;
            } catch { return false; }
          },
        });
        return { ...r, read: readIntel(JSON.parse(clean(r.text)), sources)! };
      }
    };
    // each pass has 4 minutes in all (the AI tries several models in turn — never let that run on for ten)
    const LIMIT = 240_000;
    const t0 = Date.now();
    const within = <T,>(pr: Promise<T>, ms: number) => Promise.race([pr, new Promise<never>((_, no) => setTimeout(() => no(new Error('research took too long')), Math.max(1, ms)))]);
    const pass = (passNo: 1 | 2) => within(once(passNo), LIMIT).catch(async e => {
      if (Date.now() - t0 > LIMIT * 0.5) throw e;
      await new Promise(r => setTimeout(r, 15000));
      return within(once(passNo), LIMIT - (Date.now() - t0));
    });
    const [facts, analysis] = await Promise.allSettled([pass(1), pass(2)]);
    const ok = [facts, analysis].filter((x): x is PromiseFulfilledResult<Awaited<ReturnType<typeof pass>>> => x.status === 'fulfilled').map(x => x.value);
    if (ok.length) {
      // "Dig again" adds to what was found before (the brain grows); the same proof sentence counts once
      let before: CharacterIntel | null = null;
      if (body?.refresh) { try { before = JSON.parse(fs.readFileSync(cache, 'utf8')); if (!before!.insights.every(i => i.basis)) before = null; } catch { /* first time */ } }
      const sameQuote = (a: string, b: string) => a.replace(/\W+/g, '').toLowerCase() === b.replace(/\W+/g, '').toLowerCase();
      const insights = [...ok.flatMap(r => r.read.insights), ...(before?.insights || [])].filter((x, i, a) => a.findIndex(y => y.title === x.title || sameQuote(y.quote, x.quote)) === i).slice(0, 80);
      const quiz = [...ok.flatMap(r => r.read.quiz), ...(before?.quiz || [])].filter((x, i, a) => a.findIndex(y => y.question === x.question) === i).slice(0, 10);
      const takes = [...ok.flatMap(r => r.read.takes), ...(before?.takes || [])].filter((x, i, a) => a.findIndex(y => y.text === x.text) === i).slice(0, 6);
      const dropped = ok.reduce((n, r) => n + r.read.dropped, 0);
      const nFacts = insights.filter(i => i.basis === 'fact').length;
      out = {
        ...base, insights, quiz, takes, dropped, ai: true, model: [...new Set(ok.map(r => r.model))].join(' + '),
        note: `${insights.length} research items (${nFacts} facts, ${insights.length - nFacts} analyses)${quiz.length ? `, ${quiz.length} quiz questions` : ''} from ${sources.length} sources${dropped ? ` · ${dropped} suggestion${dropped === 1 ? '' : 's'} dropped (not backed by the source word for word)` : ''}${ok.length < 2 ? ' · one pass didn’t finish (AI busy) — “Dig again” later for more' : ''}.`,
      };
    } else {
      const why = String((facts as PromiseRejectedResult).reason?.message || (analysis as PromiseRejectedResult).reason?.message || '');
      this.logger.warn(`[Characters] intel: no research (${why})`);
      const busy = /busy|unavailable|quota|high demand|429|503|timed out|too long/i.test(why);
      out = { ...base, note: `${base.note} ${busy ? 'The AI is busy or out of free quota (add more free AIs in Settings → AI chain)' : 'No research item could be backed by the sources word for word'} — the review excerpts are below to use by hand; “Dig again” in a minute.${why ? ` (${why.replace(/^AI is busy or unavailable right now — try again in a minute\. /, '').slice(0, 160)})` : ''}` };
    }
    if (out.ai) { try { fs.mkdirSync(path.dirname(cache), { recursive: true }); fs.writeFileSync(cache, JSON.stringify(out)); } catch { /* fine */ } }
    return out;
  }

  // ───────────────────────── YouTube: video essay, money, upload kit ─────────────────────────

  private essayWho(p: CharacterProfile, handle: unknown): EssayWho {
    return { character: p.character, name: callName(p.character), actor: p.actor.name, film: p.film.title, year: p.film.year, director: p.film.director, handle: typeof handle === 'string' && handle.trim() ? handle.trim().slice(0, 40) : '@yourhandle' };
  }

  /**
   * A long-form YouTube video essay on the character, built from the checked research (chapters of points, each tied
   * to a research item; numbers only from that item). No AI → the research items themselves, grouped into chapters.
   */
  async essay(body: Record<string, unknown>): Promise<Essay> {
    const lang = typeof body?.lang === 'string' && CAPTION_LANGUAGES[body.lang] ? body.lang : 'en';
    const minutes = Math.max(3, Math.min(15, Number(body?.minutes) || 8));
    const p = await this.profile({ kind: body?.kind, id: body?.id, personId: body?.personId, character: body?.character });
    const cache = path.join(DIR, 'essay', `${p.key.replace(/[^\w-]/g, '_')}-${lang}-${minutes}.json`);
    if (!body?.refresh) { try { return JSON.parse(fs.readFileSync(cache, 'utf8')); } catch { /* not yet */ } }
    const intel = await this.characterIntel({ kind: body?.kind, id: body?.id, personId: body?.personId, character: body?.character });
    const items = intel.insights.filter(i => i.kind !== 'poll');
    if (items.length < 3) throw new BadRequestException('Not enough research on this character yet — open it on the Characters page and let the research finish (or “Dig again”).');
    const w = this.essayWho(p, body?.handle);
    const label = (k: string) => LENS[k]?.label || '';
    const base = { key: p.key, builtAt: new Date().toISOString(), lang, minutes };
    let out: Essay;
    try {
      const clean = (t: string) => t.replace(/^```(?:json)?\s*|\s*```$/g, '');
      const enough = (r: ReturnType<typeof readEssay>) => !!r && r.chapters.reduce((n, c) => n + c.points.length, 0) >= 4;
      const { text, model } = await this.ai.generateParts([{ text: ESSAY_PROMPT(w, items, CAPTION_LANGUAGES[lang], minutes) }], {
        json: true, maxTokens: 14000, temperature: 0.6, timeoutMs: 150000, prefer: ['gemini-3-flash-preview', 'gemini-3.5-flash'],
        accept: t => { try { return enough(readEssay(JSON.parse(clean(t)), items, w)); } catch { return false; } },
      });
      const r = readEssay(JSON.parse(clean(text)), items, w)!;
      out = { ...base, ...r, ai: true, model, note: `${r.chapters.length} chapters, ${r.chapters.reduce((n, c) => n + c.points.length, 0)} points from the checked research${r.dropped ? ` · ${r.dropped} point${r.dropped === 1 ? '' : 's'} dropped (a number or item it couldn’t back)` : ''}.` };
      try { fs.mkdirSync(path.dirname(cache), { recursive: true }); fs.writeFileSync(cache, JSON.stringify(out)); } catch { /* fine */ }
    } catch (e) {
      this.logger.warn(`[Characters] essay: AI unavailable (${(e as Error).message})`);
      out = { ...base, ...plainEssay(items, w, label), ai: false, note: 'The AI is busy — this script is the research items as they are, grouped into chapters. Rewrite it in your words, or try again later.' };
    }
    return out;
  }

  /** A film's money: the Wikipedia infobox budget / gross, box-office / rights sentences, TMDB's figures — each with its source. */
  async money(kind: string, id: number): Promise<{ film: FilmInfo; facts: MoneyFact[]; note: string }> {
    if (kind !== 'movie' && kind !== 'tv') throw new BadRequestException('kind must be movie or tv');
    const cache = path.join(DIR, 'money', `${kind}-${id}.json`);
    try { const st = fs.statSync(cache); if (Date.now() - st.mtimeMs < 86400_000) return JSON.parse(fs.readFileSync(cache, 'utf8')); } catch { /* not yet */ }
    const { film } = await this.filmInfo(kind, id);
    const facts: MoneyFact[] = [];
    const art = await this.filmArticle(film);
    if (art) {
      const url = this.url(art.title);
      const wt = await this.wiki({ action: 'parse', page: art.title, prop: 'wikitext', section: '0' });
      const box = infoboxMoney(String(wt?.parse?.wikitext || ''));
      if (box.budget) facts.push({ label: 'Budget', text: `Budget: ${box.budget}`, source: 'Wikipedia (infobox)', url });
      if (box.gross) facts.push({ label: 'Box office', text: `Box office: ${box.gross}`, source: 'Wikipedia (infobox)', url });
      const secs = splitSections(art.text);
      const parts: Array<[RegExp, 'boxoffice' | 'release' | 'production', string]> = [
        [/box office|commercial (performance|response)|collections?|business|financial/i, 'boxoffice', 'Box office'],
        [/release|distribution|home media|marketing|satellite|streaming|digital|pre-release/i, 'release', 'Release'],
        [/production|development|pre-?production|budget|financing/i, 'production', 'Production'],
      ];
      for (const [re, kindOf, sec] of parts) {
        for (const m of moneySentences(sectionText(secs, re), kindOf)) {
          if (!facts.some(f => f.text === m.text)) facts.push({ ...m, source: `Wikipedia (${sec})`, url: this.url(art.title, sec === 'Box office' ? 'Box_office' : sec) });
        }
      }
    }
    if (kind === 'movie') {
      const t = await this.tmdb(`/movie/${id}`).catch(() => null);
      const usd = (n: number) => `US$${n >= 1e6 ? `${(n / 1e6).toFixed(1)} million` : n.toLocaleString('en-US')}`;
      if (t?.budget > 0) facts.push({ label: 'TMDB', text: `TMDB lists the budget as ${usd(t.budget)}.`, source: 'TMDB', url: `https://www.themoviedb.org/movie/${id}` });
      if (t?.revenue > 0) facts.push({ label: 'TMDB', text: `TMDB lists the worldwide revenue as ${usd(t.revenue)}.`, source: 'TMDB', url: `https://www.themoviedb.org/movie/${id}` });
    }
    const out = { film, facts: facts.slice(0, 30), note: facts.length ? `${facts.length} money facts, each from its source. Figures differ between sources and trade reports — say “reportedly” and credit them.` : 'No budget or box-office figures found on Wikipedia or TMDB for this title.' };
    try { fs.mkdirSync(path.dirname(cache), { recursive: true }); fs.writeFileSync(cache, JSON.stringify(out)); } catch { /* fine */ }
    return out;
  }

  /** The upload kit: titles, description (+ chapter times, sources, credits), tags, hashtags, thumbnail lines, pinned comment. */
  async youtubeKit(body: Record<string, unknown>): Promise<YoutubeKit & { fullDescription: string; times: string }> {
    const lang = typeof body?.lang === 'string' && CAPTION_LANGUAGES[body.lang] ? body.lang : 'en';
    const p = await this.profile({ kind: body?.kind, id: body?.id, personId: body?.personId, character: body?.character });
    const w = this.essayWho(p, body?.handle);
    const chapters = (Array.isArray(body?.chapters) ? body.chapters as Array<{ title?: unknown; seconds?: unknown }> : [])
      .map(c => ({ title: String(c?.title || '').slice(0, 60), seconds: Math.max(0, Number(c?.seconds) || 0) })).filter(c => c.title).slice(0, 40);
    let intel: CharacterIntel | null = null;
    try { intel = await this.characterIntel({ kind: body?.kind, id: body?.id, personId: body?.personId, character: body?.character }); } catch { /* the kit works without it */ }
    const ideas = (intel?.insights || []).slice(0, 10).map(i => i.title);
    const outlets = (intel?.insights || []).filter(i => i.sourceKind !== 'audience' && i.sourceKind !== 'plot').map(i => i.outlet);
    const allowed = [...chapters.map(c => c.title), ...ideas, ...(intel?.insights || []).map(i => `${i.text} ${i.quote}`)].join(' ');
    let kit: YoutubeKit;
    try {
      const clean = (t: string) => t.replace(/^```(?:json)?\s*|\s*```$/g, '');
      const { text, model } = await this.ai.generateParts([{ text: KIT_PROMPT(w, chapters.map(c => c.title), ideas, CAPTION_LANGUAGES[lang]) }], {
        json: true, maxTokens: 4000, temperature: 0.8, timeoutMs: 90000,
        accept: t => { try { return !!readKit(JSON.parse(clean(t)), w, allowed); } catch { return false; } },
      });
      kit = { ...readKit(JSON.parse(clean(text)), w, allowed)!, ai: true, model };
    } catch {
      kit = { ...plainKit(w), ai: false };
    }
    const times = chapterTimes(chapters);
    return { ...kit, times, fullDescription: fullDescription(kit.description, times, outlets, w, kit.hashtags) };
  }

  /**
   * YouTube Short from any post: each sentence checked against the facts it was built on (warnings, never a block),
   * and the YouTube title + description written from the post itself. No AI → figures-only check, the caption's first lines.
   */
  async shortKit(body: Record<string, unknown>): Promise<ShortKit> {
    const arr = <T,>(x: unknown, n: number) => (Array.isArray(x) ? x.slice(0, n) as T[] : []);
    const i: ShortInput = {
      kind: String(body?.kind || 'post').slice(0, 40),
      caption: String(body?.caption || '').slice(0, 4000),
      slideTexts: arr<unknown>(body?.slideTexts, 40).map(t => String(t || '').slice(0, 1200)),
      facts: arr<Record<string, unknown>>(body?.facts, 80).map(f => ({ text: String(f?.text || '').slice(0, 800), source: String(f?.source || '').slice(0, 80), url: typeof f?.url === 'string' ? f.url.slice(0, 400) : null })).filter(f => f.text),
      whereToWatch: typeof body?.whereToWatch === 'string' ? body.whereToWatch.slice(0, 200) : null,
      film: body?.film && typeof body.film === 'object' ? body.film as ShortInput['film'] : null,
      handle: typeof body?.handle === 'string' && body.handle.trim() ? body.handle.trim().slice(0, 40) : '@yourhandle',
      hashtags: arr<unknown>(body?.hashtags, 8).map(h => String(h)).filter(h => /^#\S+$/.test(h)),
    };
    // the film's credits are facts too (title, year, director, actor as character — from TMDB)
    if (i.film?.title && (i.film.director || i.film.actor)) {
      i.facts.push({ text: `${i.film.title}${i.film.year ? ` (${i.film.year})` : ''}${i.film.director ? ` — directed by ${i.film.director}` : ''}${i.film.actor ? `; starring ${i.film.actor}${i.film.character ? ` as ${i.film.character}` : ''}` : ''}`, source: 'TMDB (credits)' });
    }
    const list = postSentences(i.caption, i.slideTexts);
    const firstLines = i.caption.split('\n').map(l => l.trim()).filter(l => l && !/^#/.test(l)).slice(0, 2).join(' ').slice(0, 300);
    const fallbackTitle = (i.film?.title ? `${i.film.character ? `${i.film.character} — ` : ''}${i.film.title}` : firstLines.split(/[.!?]/)[0]).slice(0, 80);
    try {
      const clean = (t: string) => t.replace(/^```(?:json)?\s*|\s*```$/g, '');
      const { text, model } = await this.ai.generateParts([{ text: SHORT_PROMPT(i, list) }], {
        json: true, maxTokens: 4000, temperature: 0.2, timeoutMs: 90000,
        accept: t => { try { return !!readShort(JSON.parse(clean(t)), list, i); } catch { return false; } },
      });
      const r = readShort(JSON.parse(clean(text)), list, i)!;
      return { title: shortTitle(r.title || fallbackTitle), description: shortDescription(i, r.summary || firstLines), checks: r.checks, ai: true, model };
    } catch {
      return { title: shortTitle(fallbackTitle), description: shortDescription(i, firstLines), checks: plainChecks(list, i), ai: false };
    }
  }

  // ───────────────────────── pictures of THIS character ─────────────────────────

  /**
   * Pictures that show this character (not the film's lead): the film's stills + a web search for the character,
   * checked by the AI against the actor's TMDB photo — only frames where that face is clearly visible are kept,
   * the ones where they're the main subject first. No AI → the web results come back unchecked (you pick).
   * Cached per character; ?refresh=true to check again.
   */
  /**
   * Web pictures whose full-size file actually downloads (a site can be down, or its certificate broken — then every
   * export with that picture used to fail). One that doesn't: its small preview copy instead (it loaded for the face
   * check); neither: dropped. TMDB stills are kept as they are.
   */
  private async usablePhotos(list: PhotoPick[]): Promise<PhotoPick[]> {
    const loads = async (url: string) => {
      try {
        const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, redirect: 'follow', signal: AbortSignal.timeout(8000) });
        const ok = r.ok && /^image\//.test(r.headers.get('content-type') || '');
        await r.body?.cancel().catch(() => undefined);
        return ok;
      } catch { return false; }
    };
    const out = await Promise.all(list.map(async ph => {
      if (ph.source !== 'web') return ph;
      if (await loads(ph.ref)) return ph;
      if (ph.thumb && ph.thumb !== ph.ref && await loads(ph.thumb)) return { ...ph, ref: ph.thumb, label: `${ph.label} (small copy — the full picture's site is down)` };
      return null;
    }));
    return out.filter((x): x is PhotoPick => !!x);
  }

  async characterPhotos(body: Record<string, unknown>): Promise<CharacterPhotos> {
    const p = await this.profile({ kind: body?.kind, id: body?.id, personId: body?.personId, character: body?.character });
    const cache = path.join(DIR, 'photos', `${p.key.replace(/[^\w-]/g, '_')}.json`);
    if (!body?.refresh) {
      let saved: CharacterPhotos | null = null;
      try { saved = JSON.parse(fs.readFileSync(cache, 'utf8')); } catch { /* not yet */ }
      // web pictures can go dead after they were checked — re-check them (in parallel) each time they're served
      if (saved) return { ...saved, photos: await this.usablePhotos(saved.photos) };
    }

    const yr = p.film.year || '';
    const [byName, byActor] = await Promise.all([
      this.media.searchWeb(`${p.character} ${p.film.title} ${yr} ${p.actor.name}`.trim()),
      this.media.searchWeb(`${p.actor.name} ${p.film.title} ${yr} movie stills`.trim()),
    ]);
    const web = [...byName.images, ...byActor.images].filter((x, i, a) => a.findIndex(y => y.url === x.url) === i).slice(0, 18);
    const tmdb = (ref: string, size = 'w300') => `https://image.tmdb.org/t/p/${size}${ref}`;
    const candidates: PhotoPick[] = [
      ...p.images.stills.slice(0, 24).map(ref => ({ ref, thumb: tmdb(ref), source: 'still' as const, label: 'Still' })),
      ...web.map(w => ({ ref: w.url, thumb: w.thumb || w.url, source: 'web' as const, label: w.label || 'Web' })),
    ];
    const unchecked: CharacterPhotos = { photos: web.map(w => ({ ref: w.url, thumb: w.thumb || w.url, source: 'web' as const, label: w.label || 'Web' })), checked: false, note: 'Web results — not checked; make sure each one shows the character.' };
    if (!p.actor.photo) return { ...unchecked, note: 'No TMDB photo of the actor to compare with — web results are unchecked.' };

    // download small versions (the AI sees them as pictures)
    const grab = async (url: string): Promise<{ mime: string; data: string } | null> => {
      try {
        const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(12000) });
        const mime = (r.headers.get('content-type') || '').split(';')[0];
        if (!r.ok || !/^image\/(jpeg|png|webp)$/.test(mime)) return null;
        const b = Buffer.from(await r.arrayBuffer());
        return b.length > 1500 && b.length < 900_000 ? { mime, data: b.toString('base64') } : null;
      } catch { return null; }
    };
    const ref = await grab(tmdb(p.actor.photo, 'w185'));
    if (!ref) return unchecked;
    // the other leads, to compare against: "is it A — or B, the film's hero?" is far more reliable than "is it A?"
    const { cast } = await this.filmInfo(p.film.kind, p.film.id).catch(() => ({ cast: [] as CastMember[] }));
    const others = (await Promise.all(cast
      .filter(c => c.personId !== p.actor.id && c.photo).sort((a, b) => a.order - b.order).slice(0, 4)
      .map(async c => ({ name: c.actor, img: await grab(tmdb(c.photo!, 'w185')) }))))
      .filter((o): o is { name: string; img: { mime: string; data: string } } => !!o.img);
    const LET = 'BCDE';
    const got: Array<{ c: PhotoPick; img: { mime: string; data: string } }> = [];
    for (let i = 0; i < candidates.length; i += 14) {
      const part = await Promise.all(candidates.slice(i, i + 14).map(async c => ({ c, img: await grab(c.thumb) })));
      part.forEach(x => { if (x.img) got.push({ c: x.c, img: x.img }); });
    }
    if (!got.length) return unchecked;

    const parts: Array<Record<string, unknown>> = [
      { text: `Face matching for ${p.film.title}${yr ? ` (${yr})` : ''}. Reference people (their TMDB photos; in the film they may have a beard, different hair or costume):` },
      { text: `Person A — ${p.actor.name} (plays ${p.character}):` },
      { inline_data: { mime_type: ref.mime, data: ref.data } },
      ...others.flatMap((o, i) => [{ text: `Person ${LET[i]} — ${o.name}:` }, { inline_data: { mime_type: o.img.mime, data: o.img.data } }]),
      { text: `Below are ${got.length} numbered pictures (film stills and web results). For each picture, list which of the reference people are clearly visible — compare face shape, eyes, nose, jawline, age and build, not clothes or setting. If a face looks like A but could be ${others.length ? 'one of the others' : 'someone else'}, decide carefully; if you are not sure it is A, do not list A. Skip faces that are too small, turned away or hidden, and posters covered in text.` },
      ...got.flatMap((g, i) => [{ text: `Picture ${i + 1}:` }, { inline_data: { mime_type: g.img.mime, data: g.img.data } }]),
      { text: `Reply as JSON only: {"pictures":[{"n":1,"people":["A","${LET[0]}"],"main":"A"}]} — one entry per picture number; people = the letters clearly visible ([] if none of them); main = the letter of the main subject, or "".` },
    ];
    try {
      const read = (t: string) => {
        const j = JSON.parse(t.replace(/^```(?:json)?\s*|\s*```$/g, '')) as { pictures?: Array<{ n?: unknown; people?: unknown; main?: unknown }> };
        return Array.isArray(j.pictures) ? j.pictures : null;
      };
      const { text, model } = await this.ai.generateParts(parts, { json: true, maxTokens: 12000, temperature: 0, timeoutMs: 150000, prefer: ['gemini-3.5-flash', 'gemini-3-flash-preview'], accept: t => { try { return !!read(t); } catch { return false; } } });
      const m = (read(text) || [])
        .filter(x => Array.isArray(x.people) && x.people.includes('A'))
        .map(x => ({ n: Number(x.n), main: x.main === 'A' }))
        .filter(x => Number.isInteger(x.n) && x.n >= 1 && x.n <= got.length)
        .filter((x, i, a) => a.findIndex(y => y.n === x.n) === i)
        .sort((a, b) => Number(b.main) - Number(a.main));
      // the film's own stills first; then web pictures whose page names the film or the character; then other
      // photos of the actor (maybe from another film — never put on a slide by themselves)
      const squash = (s: string) => norm(s).replace(/ /g, '');
      const named = (label: string) => [p.film.title, ...nameKeys(p.character)].some(k => squash(k).length > 3 && squash(label).includes(squash(k)));
      const rank = (c: PhotoPick) => (c.source === 'still' ? 0 : named(c.label) ? 1 : 2);
      const ranked = m.map(x => ({ x, c: got[x.n - 1].c })).sort((a, b) => rank(a.c) - rank(b.c) || Number(b.x.main) - Number(a.x.main));
      const out: CharacterPhotos = {
        photos: ranked.map(({ x, c }) => ({
          ...c, inFilm: rank(c) < 2,
          label: rank(c) < 2 ? `${p.character}${x.main ? '' : ' (with others)'} · ${c.source === 'still' ? 'TMDB still' : c.label}` : `${p.actor.name} — maybe another film · ${c.label}`,
        })),
        checked: true, model,
        note: m.length ? `${m.length} of ${got.length} pictures show ${p.actor.name} (checked by AI against their TMDB photo and the other leads') — still glance at each.` : `None of ${got.length} pictures clearly show ${p.actor.name} — try “Find pictures” with other words, or add your own screenshot.`,
      };
      out.photos = await this.usablePhotos(out.photos);
      try { fs.mkdirSync(path.dirname(cache), { recursive: true }); fs.writeFileSync(cache, JSON.stringify(out)); } catch { /* fine */ }
      return out;
    } catch (e) {
      this.logger.warn(`[Characters] photo check: AI unavailable (${(e as Error).message})`);
      return unchecked;
    }
  }

  private async writeup(p: CharacterProfile, useAi: boolean): Promise<CharacterWriteup> {
    const input: PromptInput = {
      film: { title: p.film.title, year: p.film.year, kind: p.film.kind, director: p.film.director, overview: p.film.overview },
      character: p.character, actor: p.actor.name, plot: p.sources.plot,
      characterArticle: p.sources.characterArticle?.text || null, casting: p.sources.casting, legacy: p.sources.legacy || [], trivia: p.sources.trivia || [], actorBio: p.actor.bio, critics: p.critics,
    };
    const plain = plainWriteup(input);
    if (!useAi) return plain;
    const clean = (t: string) => t.replace(/^```(?:json)?\s*|\s*```$/g, '');
    try {
      const { text, model } = await this.ai.generateParts([{ text: PROFILE_PROMPT(input) }], {
        json: true, maxTokens: 3000, temperature: 0.6, timeoutMs: 60000,
        accept: t => { try { return !!readProfile(JSON.parse(clean(t)), p.critics.length); } catch { return false; } },
      });
      const w = readProfile(JSON.parse(clean(text)), p.critics.length);
      if (!w) return plain;
      // anything the AI left empty falls back to the source sentence
      return {
        ...w,
        intro: w.intro || plain.intro,
        arc: {
          introduction: w.arc.introduction || plain.arc.introduction, rise: w.arc.rise || plain.arc.rise, turningPoint: w.arc.turningPoint || plain.arc.turningPoint,
          peak: w.arc.peak || plain.arc.peak, ending: w.arc.ending || plain.arc.ending,
        },
        supremacy: w.supremacy || plain.supremacy, powerMoves: w.powerMoves.length ? w.powerMoves : plain.powerMoves,
        facts: w.facts.length ? w.facts : plain.facts,
        impact: w.impact || plain.impact, actorNote: w.actorNote || plain.actorNote, question: w.question || plain.question,
        ai: true, model,
      };
    } catch (e) {
      this.logger.warn(`[Characters] AI unavailable (${(e as Error).message}) — using the source sentences`);
      return plain;
    }
  }
}
