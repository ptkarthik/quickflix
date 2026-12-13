/**
 * Facts for an On this day post: awards, nominations, career numbers, box office, cast, a short bio and plenty
 * of pictures. Every fact says where it came from (Wikidata, Wikipedia, TMDB) — nothing is written by AI.
 */

export interface Award { name: string; year: number | null; for: string | null }
export interface DayFacts {
  /** a 2–3 sentence summary from Wikipedia */
  bio: { text: string; url: string } | null;
  awards: Award[];
  nominations: Award[];
  birthplace: string | null;
  /** person: first credited film/series (TMDB) */
  debut: { title: string; year: number } | null;
  /** person: films + series they're credited in (TMDB, acting or directing/music/writing) */
  credits: number | null;
  /** film */
  tagline: string | null;
  runtime: number | null;
  budget: string | null;
  boxOffice: string | null;
  basedOn: string | null;
  cast: Array<{ name: string; character: string | null; photo: string | null }>;
  crew: Array<{ job: string; name: string }>;
  /** TMDB pictures: path (w780 / h632 on the client) and what it shows */
  pictures: Array<{ path: string; label: string; kind: 'still' | 'poster' | 'photo' }>;
  sources: string[];
}

export const emptyFacts = (): DayFacts => ({
  bio: null, awards: [], nominations: [], birthplace: null, debut: null, credits: null,
  tagline: null, runtime: null, budget: null, boxOffice: null, basedOn: null, cast: [], crew: [], pictures: [], sources: [],
});

const yearOf = (v?: string) => (v && /^\+?\d{4}/.test(v.replace(/^\+/, '')) ? Number(v.replace(/^\+/, '').slice(0, 4)) : null);

/** Awards won (P166) or nominated for (P1411), with the year and the work it was for. */
export function awardsQuery(subject: string, prop: 'P166' | 'P1411'): string {
  return `SELECT ?awardLabel ?time ?forLabel WHERE {
  ${subject} p:${prop} ?st. ?st ps:${prop} ?award.
  OPTIONAL { ?st pq:P585 ?time }
  OPTIONAL { ?st pq:P1686 ?for }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
} LIMIT 120`;
}

export function parseAwards(json: any): Award[] {
  const seen = new Set<string>();
  const out: Award[] = [];
  for (const b of json?.results?.bindings || []) {
    const name = b.awardLabel?.value || '';
    if (!name || /^Q\d+$/.test(name)) continue; // no English label
    const a: Award = { name, year: yearOf(b.time?.value), for: b.forLabel?.value && !/^Q\d+$/.test(b.forLabel.value) ? b.forLabel.value : null };
    const k = `${a.name}|${a.year}|${a.for}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(a);
  }
  // newest first, undated last
  return out.sort((x, y) => (y.year ?? 0) - (x.year ?? 0));
}

/** Person: birthplace + English Wikipedia article. */
export const personInfoQuery = (qid: string) => `SELECT ?placeLabel ?article WHERE {
  OPTIONAL { wd:${qid} wdt:P19 ?place }
  OPTIONAL { ?article schema:about wd:${qid}; schema:isPartOf <https://en.wikipedia.org/> }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
} LIMIT 1`;

/** Film (by IMDb id): its item, box office and cost (with currency), based on, Wikipedia article. */
export const filmInfoQuery = (imdbId: string) => `SELECT ?film ?article ?box ?boxUnitLabel ?cost ?costUnitLabel ?basedLabel WHERE {
  ?film wdt:P345 "${imdbId}".
  OPTIONAL { ?film p:P2142/psv:P2142 [ wikibase:quantityAmount ?box; wikibase:quantityUnit ?boxUnit ] }
  OPTIONAL { ?film p:P2130/psv:P2130 [ wikibase:quantityAmount ?cost; wikibase:quantityUnit ?costUnit ] }
  OPTIONAL { ?film wdt:P144 ?based }
  OPTIONAL { ?article schema:about ?film; schema:isPartOf <https://en.wikipedia.org/> }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
} LIMIT 20`;

const SYMBOL: Record<string, string> = { 'United States dollar': '$', 'Indian rupee': '₹', euro: '€', 'pound sterling': '£', 'Japanese yen': '¥', 'South Korean won': '₩' };
/** 1234567890 + "Indian rupee" → "₹123.5 crore"; dollars → "$1.2 billion". */
export function money(amount: number, unit: string): string {
  const s = SYMBOL[unit];
  if (!s) return `${Math.round(amount).toLocaleString('en-US')} ${unit}`;
  if (s === '₹') return amount >= 1e7 ? `₹${+(amount / 1e7).toFixed(1)} crore` : amount >= 1e5 ? `₹${+(amount / 1e5).toFixed(1)} lakh` : `₹${Math.round(amount).toLocaleString('en-IN')}`;
  return amount >= 1e9 ? `${s}${+(amount / 1e9).toFixed(2)} billion` : amount >= 1e6 ? `${s}${+(amount / 1e6).toFixed(1)} million` : `${s}${Math.round(amount).toLocaleString('en-US')}`;
}

/** The highest box office / cost figure Wikidata has (rows repeat per value). */
export function parseFilmInfo(json: any): { qid: string | null; article: string | null; boxOffice: string | null; budget: string | null; basedOn: string | null } {
  const rows = json?.results?.bindings || [];
  const best = (k: 'box' | 'cost') => {
    const r = rows.filter((b: any) => b[k]?.value).sort((a: any, b: any) => Number(b[k].value) - Number(a[k].value))[0];
    return r ? money(Number(r[k].value), r[`${k}UnitLabel`]?.value || '') : null;
  };
  const based = rows.find((b: any) => b.basedLabel?.value && !/^Q\d+$/.test(b.basedLabel.value))?.basedLabel.value || null;
  return {
    qid: rows[0]?.film?.value?.split('/').pop() || null,
    article: rows.find((b: any) => b.article?.value)?.article.value || null,
    boxOffice: best('box'), budget: best('cost'), basedOn: based,
  };
}

/** Wikipedia REST summary → the first 2–3 sentences (under ~330 characters). */
export function shortBio(extract: string): string {
  const sentences = (extract || '').replace(/\s*\([^)]*\)/g, '').match(/[^.!?]+[.!?]+(\s|$)/g) || [];
  let out = '';
  for (const s of sentences) {
    if ((out + s).length > 330 && out) break;
    out += s;
  }
  return out.trim();
}

/** TMDB combined credits → number of titles and the first one (by year). */
export function careerOf(credits: any): { credits: number; debut: { title: string; year: number } | null } {
  const all = [...(credits?.cast || []), ...(credits?.crew || []).filter((c: any) => ['Director', 'Original Music Composer', 'Music', 'Screenplay', 'Writer'].includes(c.job))]
    .filter((c: any) => (c.media_type === 'movie' || (c.media_type === 'tv' && (c.episode_count ?? 99) >= 3)) && !(c.genre_ids || []).some((g: number) => [10767, 10763, 10764].includes(g)));
  const seen = new Map<string, { title: string; year: number | null }>();
  for (const c of all) {
    const d = c.release_date || c.first_air_date || '';
    seen.set(`${c.media_type}:${c.id}`, { title: c.title || c.name || '', year: /^\d{4}/.test(d) ? Number(d.slice(0, 4)) : null });
  }
  const dated = [...seen.values()].filter(x => x.year && x.title).sort((a, b) => a.year! - b.year!);
  return { credits: seen.size, debut: dated[0] ? { title: dated[0].title, year: dated[0].year! } : null };
}
