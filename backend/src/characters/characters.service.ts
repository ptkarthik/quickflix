import { BadRequestException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { OttAiService } from '../ott/ott-ai.service';
import {
  CriticNote, CharacterWriteup, PROFILE_PROMPT, PromptInput, WikiSection, cleanCharacter, criticNotes, mentions, mentionsInContext, nameKeys, plainWriteup, readProfile, sectionText, sentences, splitSections,
} from './characters.util';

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
export interface CastMember { personId: number; actor: string; character: string; photo: string | null; order: number; episodes?: number }
export interface FilmInfo { kind: Kind; id: number; title: string; year: string | null; director: string | null; overview: string | null; poster: string | null; backdrop: string | null; language: string | null; genres: string[] }
export interface CharacterProfile {
  key: string;
  builtAt: string;
  film: FilmInfo;
  character: string;
  actor: { id: number; name: string; photo: string | null; bio: string | null; knownFor: Array<{ title: string; year: string | null; character: string | null }>; photos: string[] };
  sources: {
    filmArticle: { title: string; url: string } | null;
    /** Wikipedia was busy (rate limit) — some sources may be missing; try "Fetch again" in a minute */
    wikiBusy?: boolean;
    characterArticle: { title: string; url: string; text: string } | null;
    plot: string[];
    casting: string[];
    /** pop culture / legacy: where the character lives on */
    legacy: string[];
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
  constructor(private readonly ai: OttAiService) {}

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
    const t = norm(f.title);
    const hits = await this.searchWiki(`${f.title} ${f.year || ''} ${f.kind === 'tv' ? 'TV series' : 'film'}`);
    const ok = hits.find(h => {
      const n = norm(h.replace(/\s*\((?:\d{4} )?(?:[\w ]+ )?(?:film|TV series|series|miniseries)\)$/i, ''));
      return n === t && (!/\(/.test(h) || /film|series/i.test(h));
    });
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
    const cached = this.read(key);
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

    const plot = mentionsInContext(plotText, keys).slice(0, 14);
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
        id: personId, name: person.name, photo: person.profile_path || null,
        bio: sentences(person.biography || '').slice(0, 4).join(' ') || null,
        knownFor: credits,
        photos: ((person.images?.profiles || []) as any[]).sort((a, b) => b.vote_count - a.vote_count).slice(0, 10).map(i => i.file_path as string),
      },
      sources: {
        filmArticle: filmArt ? { title: filmArt.title, url: this.url(filmArt.title) } : null,
        wikiBusy,
        characterArticle: charArt ? { title: charArt.title, url: this.url(charArt.title), text: sentences(cSecs.find(s => s.heading === 'Lead')?.text || charArt.text).slice(0, 6).join(' ') } : null,
        plot, casting, legacy,
      },
      critics,
      writeup: plainWriteup({ film: { ...film, overview: film.overview }, character, actor: person.name, plot, characterArticle: null, casting, actorBio: null, critics }),
      images: { ...images, character: characterPics },
    };
  }

  private async writeup(p: CharacterProfile, useAi: boolean): Promise<CharacterWriteup> {
    const input: PromptInput = {
      film: { title: p.film.title, year: p.film.year, kind: p.film.kind, director: p.film.director, overview: p.film.overview },
      character: p.character, actor: p.actor.name, plot: p.sources.plot,
      characterArticle: p.sources.characterArticle?.text || null, casting: p.sources.casting, legacy: p.sources.legacy || [], actorBio: p.actor.bio, critics: p.critics,
    };
    const plain = plainWriteup(input);
    if (!useAi) return plain;
    const clean = (t: string) => t.replace(/^```(?:json)?\s*|\s*```$/g, '');
    try {
      const { text, model } = await this.ai.generateParts([{ text: PROFILE_PROMPT(input) }], {
        json: true, maxTokens: 1400, temperature: 0.6, timeoutMs: 45000,
        accept: t => { try { return !!readProfile(JSON.parse(clean(t)), p.critics.length); } catch { return false; } },
      });
      const w = readProfile(JSON.parse(clean(text)), p.critics.length);
      if (!w) return plain;
      // anything the AI left empty falls back to the source sentence
      return {
        ...w,
        intro: w.intro || plain.intro,
        arc: { introduction: w.arc.introduction || plain.arc.introduction, turningPoint: w.arc.turningPoint || plain.arc.turningPoint, ending: w.arc.ending || plain.arc.ending },
        impact: w.impact || plain.impact, actorNote: w.actorNote || plain.actorNote, question: w.question || plain.question,
        ai: true, model,
      };
    } catch (e) {
      this.logger.warn(`[Characters] AI unavailable (${(e as Error).message}) — using the source sentences`);
      return plain;
    }
  }
}
