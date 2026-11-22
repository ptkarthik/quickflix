import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { OttAiService } from '../ott/ott-ai.service';
import { LANGUAGE_LABELS } from '../ott/ott-text.util';
import { InspirationService } from '../inspiration/inspiration.service';
import { CriticsService, TitleRef } from './critics.service';
import { sentences, splitSections, sectionText } from '../characters/characters.util';
import {
  Credits, Fact, PointsLang, PointsLength, ReelRef, Source, TalkingPoints, WIKI_TOPICS,
  POINTS_PROMPT, buildFacts, creditsFrom, joinQuotes, plainPoints, readPoints,
} from './talking-points.util';

const DIR = path.join(process.cwd(), 'data', 'talking-points');
const FRESH_DAYS = 14;
const WIKI_API = 'https://en.wikipedia.org/w/api.php';
const UA = () => ({ 'User-Agent': `CineAIStudio/1.0 (${process.env.WIKIPEDIA_CONTACT || 'local film-post app'})` });
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const norm = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export interface PointsTitle {
  title: string; kind: 'movie' | 'tv'; tmdbId: number | null; imdbId: string | null; year: number | null;
  overview: string | null; language: string | null;
  /** from the title's saved extras (lookup) */
  wikiTitle: string | null; imdbRating: number | null; rtCritics: number | null; metascore: number | null; awards: string | null;
}

/** Reel talking points for one title — the same on every desk (OTT, Cinema, World). */
@Injectable()
export class TalkingPointsService {
  private readonly logger = new Logger(TalkingPointsService.name);
  private inFlight = new Map<string, Promise<TalkingPoints>>();

  constructor(private readonly ai: OttAiService, private readonly critics: CriticsService, private readonly inspiration: InspirationService) {}

  private file = (domain: string, id: string, length: PointsLength, lang: PointsLang) => path.join(DIR, `${domain}-${id.replace(/[^\w-]/g, '')}-${length}-${lang}.json`);

  read(domain: string, id: string, length: PointsLength, lang: PointsLang): TalkingPoints | null {
    try { return JSON.parse(fs.readFileSync(this.file(domain, id, length, lang), 'utf8')); } catch { return null; }
  }

  get(domain: string, id: string, t: PointsTitle, opts: { length: PointsLength; lang: PointsLang; force: boolean; ai: boolean; wikiByImdb?: (imdbId: string) => Promise<string | null> }): Promise<TalkingPoints> {
    const cached = this.read(domain, id, opts.length, opts.lang);
    if (cached && !opts.force) {
      const age = Date.now() - Date.parse(cached.builtAt);
      // pointers without AI (busy / off) are kept only 30 minutes when you want AI, so the next open tries again
      const freshFor = cached.ai || !opts.ai ? FRESH_DAYS * 86400000 : 30 * 60000;
      if (age < freshFor) return Promise.resolve(cached);
    }
    const key = `${domain}:${id}:${opts.length}:${opts.lang}:${opts.ai}`;
    if (!this.inFlight.has(key)) {
      const p = this.build(domain, id, t, opts)
        .then(r => {
          try { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(this.file(domain, id, opts.length, opts.lang), JSON.stringify(r)); } catch (e) { this.logger.warn(`[Points] cache: ${(e as Error).message}`); }
          return r;
        })
        .finally(() => this.inFlight.delete(key));
      this.inFlight.set(key, p);
    }
    return this.inFlight.get(key)!;
  }

  // ───────────────────────── sources ─────────────────────────

  private async tmdb(p: string): Promise<any> {
    const key = process.env.TMDB_API_KEY;
    if (!key) return null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(`https://api.themoviedb.org/3${p}${p.includes('?') ? '&' : '?'}api_key=${key}`, { signal: AbortSignal.timeout(15000) });
        if (res.status === 429) { await sleep(1500 * (attempt + 1)); continue; }
        return res.ok ? await res.json() : null;
      } catch { await sleep(700); }
    }
    return null;
  }

  /** TMDB id: saved on the title, or the exact-title search hit (same year / language preferred). */
  private async tmdbDetails(t: PointsTitle): Promise<{ j: any; url: string } | null> {
    let id = t.tmdbId;
    if (!id) {
      const kind = t.kind === 'tv' ? 'tv' : 'movie';
      const s = await this.tmdb(`/search/${kind}?query=${encodeURIComponent(t.title)}${t.year ? `&${kind === 'tv' ? 'first_air_date_year' : 'year'}=${t.year}` : ''}`);
      const hits: any[] = (s?.results || []).filter((h: any) => norm(h.title || h.name || '') === norm(t.title) || norm(h.original_title || h.original_name || '') === norm(t.title));
      id = (t.language && hits.find(h => h.original_language === t.language)?.id) || hits[0]?.id || null;
    }
    if (!id) return null;
    const j = await this.tmdb(`/${t.kind}/${id}?append_to_response=${t.kind === 'tv' ? 'aggregate_credits' : 'credits'},keywords,external_ids`);
    return j ? { j, url: `https://www.themoviedb.org/${t.kind}/${id}` } : null;
  }

  private async wiki(params: Record<string, string>): Promise<any> {
    const qs = new URLSearchParams({ format: 'json', formatversion: '2', ...params }).toString();
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(`${WIKI_API}?${qs}`, { headers: UA(), signal: AbortSignal.timeout(15000) });
        if (res.status === 429 || res.status === 503) { await sleep(2500 * (attempt + 1)); continue; }
        return res.ok ? await res.json() : null;
      } catch { await sleep(800); }
    }
    return null;
  }

  /** The title's own English Wikipedia article: saved link → Wikidata (IMDb id) → a search where the title must match. */
  private async wikiArticle(t: PointsTitle, imdbId: string | null, wikiByImdb?: (imdbId: string) => Promise<string | null>): Promise<{ title: string; text: string } | null> {
    let title = t.wikiTitle;
    if (!title && imdbId && wikiByImdb) title = await wikiByImdb(imdbId).catch(() => null);
    if (!title) {
      const s = await this.wiki({ action: 'query', list: 'search', srsearch: `${t.title} ${t.year || ''} ${t.kind === 'tv' ? 'TV series' : 'film'}`, srlimit: '6' });
      const want = norm(t.title);
      title = ((s?.query?.search || []) as any[]).map(r => r.title as string).find(h => {
        const m = h.match(/^(.*?)\s*\((?:(\d{4}) )?(?:[\w ]+ )?(film|TV series|series|miniseries)\)$/i);
        if (m) return norm(m[1]) === want && (!m[2] || !t.year || Math.abs(Number(m[2]) - t.year) <= 1);
        return norm(h) === want;
      }) || null;
    }
    if (!title) return null;
    const j = await this.wiki({ action: 'query', prop: 'extracts', explaintext: '1', redirects: '1', titles: title });
    const p = j?.query?.pages?.[0];
    return p && !p.missing && p.extract ? { title: p.title, text: p.extract } : null;
  }

  /** Popular YouTube Shorts about the title (official API, cached a day) — their titles are real hooks to learn from. */
  private async reelRefs(t: PointsTitle, notes: string[], people: string[] = []): Promise<ReelRef[]> {
    if (!process.env.YT_API_KEY?.trim()) { notes.push('Add YT_API_KEY to see the hooks popular Shorts used for this title.'); return []; }
    try {
      const r = await this.inspiration.shorts(`${t.title}${t.year ? ` ${t.year}` : ''} ${t.kind === 'tv' ? 'series' : 'movie'}`, { sort: 'views' });
      return r.videos
        .filter(v => aboutTitle(v.title, t.title, t.year, people))
        .slice(0, 8)
        .map(v => ({ title: v.title, channel: v.channel, views: v.views, url: `https://www.youtube.com/shorts/${v.id}` }));
    } catch (e) {
      notes.push(`YouTube Shorts: ${(e as Error).message}`);
      return [];
    }
  }

  // ───────────────────────── build ─────────────────────────

  private async build(domain: string, id: string, t: PointsTitle, opts: { length: PointsLength; lang: PointsLang; ai: boolean; wikiByImdb?: (imdbId: string) => Promise<string | null> }): Promise<TalkingPoints> {
    const notes: string[] = [];
    const details = await this.tmdbDetails(t);
    const credits: Credits | null = details ? creditsFrom(details.j, t.kind) : null;
    if (!details) notes.push('Not found on TMDB — cast and crew pointers are missing.');
    const imdbId = t.imdbId || details?.j?.imdb_id || details?.j?.external_ids?.imdb_id || null;

    const year = t.year || Number(String(details?.j?.release_date || details?.j?.first_air_date || '').slice(0, 4)) || null;
    const ref: TitleRef = { title: t.title, year, kind: t.kind, language: t.language, wikiTitle: t.wikiTitle };
    const [article, criticsFile, refs] = await Promise.all([
      this.wikiArticle({ ...t, year }, imdbId, opts.wikiByImdb).catch(() => null),
      Promise.race([this.critics.get(domain, id, ref, false).catch(() => null), sleep(35000).then(() => null)]),
      this.reelRefs({ ...t, year }, notes, [...(credits?.cast.slice(0, 3).map(c => c.actor) || []), ...(credits?.directors || [])]),
    ]);

    let wiki: Parameters<typeof buildFacts>[0]['wiki'] = null;
    if (article) {
      const secs = splitSections(article.text);
      const sections: Record<string, string[]> = {};
      for (const { topic, re } of WIKI_TOPICS) {
        const lines = joinQuotes(sentences(sectionText(secs, re))).filter(s => s.length < 400 && !/\[\d+\]|^\W/.test(s));
        if (lines.length) sections[topic] = lines;
      }
      // the lead paragraph often has the headline facts (awards, "regarded as one of the greatest …")
      const lead = sentences(secs.find(s => s.heading === 'Lead')?.text || '').slice(1).filter(s => /regarded|considered|acclaim|award|Oscar|National Film|grossed|highest|influen|cult|remake|praise/i.test(s));
      if (lead.length) sections.legacy = [...lead.slice(0, 2), ...(sections.legacy || [])];
      wiki = { url: `https://en.wikipedia.org/wiki/${encodeURIComponent(article.title.replace(/ /g, '_'))}`, sections };
    } else notes.push('No English Wikipedia article found — behind-the-scenes and legacy pointers are thinner.');

    const reviews = (criticsFile?.reviews || []).filter(r => r.oneLiner).slice(0, 6).map(r => ({
      outlet: r.outlet, critic: r.critic, line: r.oneLiner!, url: r.url, rating: r.rating ? `${+r.rating.value.toFixed(2)}/${r.rating.best}` : null,
    }));
    const facts: Fact[] = buildFacts({
      title: t.title, kind: t.kind, credits, tmdbUrl: details?.url || null, wiki, critics: reviews, overview: t.overview,
      ratings: {
        imdb: t.imdbRating != null ? `${t.imdbRating}/10` : null,
        rt: t.rtCritics != null ? `${t.rtCritics}%` : null,
        metacritic: t.metascore != null ? `${t.metascore}/100` : null,
        awards: t.awards,
      },
    });
    const sources = uniqSources(facts.map(f => f.source));
    const base = {
      title: t.title, year, kind: t.kind, length: opts.length, lang: opts.lang, builtAt: new Date().toISOString(), reelRefs: refs, sources,
      facts: facts.map(f => ({ topic: f.topic, text: f.text, source: f.source })),
    };
    const allowed = year ? [String(year)] : [];

    if (!facts.length) notes.push('No facts found for this title — the pointers are general prompts.');
    if (opts.ai && facts.length) {
      try {
        const clean = (x: string) => x.replace(/^```(?:json)?\s*|\s*```$/g, '');
        const { text, model } = await this.ai.generateParts([{ text: POINTS_PROMPT({ title: t.title, year, kind: t.kind, language: t.language ? LANGUAGE_LABELS[t.language] || t.language : null, length: opts.length, lang: opts.lang, facts, refs }) }], {
          // Tamil script needs more tokens, and the stronger models (the lite ones tend to answer in Tanglish)
          json: true, maxTokens: opts.lang === 'ta' ? 7000 : 3500, temperature: 0.8, timeoutMs: 60000,
          ...(opts.lang === 'ta' ? { prefer: ['gemini-3.5-flash', 'gemini-3-flash-preview'] } : {}),
          accept: x => { try { return !!readPoints(JSON.parse(clean(x)), facts, opts.length, allowed, t.title, opts.lang); } catch { return false; } },
        });
        const got = readPoints(JSON.parse(clean(text)), facts, opts.length, allowed, t.title, opts.lang)!;
        return { ...base, ...got, ai: true, model, notes };
      } catch (e) {
        this.logger.warn(`[Points] AI unavailable (${(e as Error).message}) — pointers from the facts`);
        return { ...base, ...plainPoints({ title: t.title, year, kind: t.kind, length: opts.length, credits, facts }), ai: false, message: 'AI is busy right now — these pointers come straight from the facts. Try “Write again” in a minute.', notes };
      }
    }
    return { ...base, ...plainPoints({ title: t.title, year, kind: t.kind, length: opts.length, credits, facts }), ai: false, notes };
  }
}

/**
 * Is this Short about the title? Its title must contain the film's name as whole words; a short or one-word name
 * ("Kara", "Leo") must also come with the year, a lead actor / director, or a film word (trailer, review, scene …).
 */
export function aboutTitle(videoTitle: string, title: string, year: number | null, people: string[]): boolean {
  const n = ` ${norm(videoTitle)} `;
  const want = norm(title);
  if (!want || !n.includes(` ${want} `)) return false;
  const short = want.split(' ').length === 1 && want.length <= 6;
  if (!short) return true;
  const surnames = people.flatMap(p => norm(p).split(' ').filter(w => w.length > 3));
  // the year alone isn't enough ("Kara … (2026)" is also a Turkish show)
  void year;
  return surnames.some(w => n.includes(` ${w} `)) || / (movie|film|trailer|teaser|review|scene|bgm|climax|interval|fdfs|padam|ott) /.test(n);
}

function uniqSources(list: Source[]): Source[] {
  const seen = new Set<string>();
  const out: Source[] = [];
  for (const s of list) {
    const k = `${s.label}|${(s.url || '').replace(/#.*$/, '')}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ label: s.label, url: s.url ? s.url.replace(/#.*$/, '') : null });
  }
  return out;
}
