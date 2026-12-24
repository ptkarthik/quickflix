import { makeDedupeKey } from './ott-text.util';

/**
 * One film, one card. Two kinds of rows say nothing new next to the film's own row:
 *  - a dub that comes on the same platform and day as the original (a dub with its own day or platform stays a release),
 *  - a leftover of a news headline: "Vrushakarma Sets Christmas", "Malayalam Horror Thriller Bouma Makes", or a misspelling.
 * Nothing is deleted: when a dub gets its own date later, it's a card again.
 */
export interface Copyable {
  id: string; title: string; contentType: string; seasonNumber: number | null; tmdbId: number | null; dubLanguage: string | null;
  platform: string | null; releaseDate: string | null; status: string; origin: string; userLocked: boolean; myRating: number | null; myReview: string | null;
}

/** headline words that follow a title */
const TAIL = /^(sets?|gets?|locks?|makes?|announces?|hits?|begins?|starts?|shines?|confirms?|heads?|expands?|goes|faces|gears|eyes|beats|bags|lands|arrives?|drops|released|trailer|teaser)$/i;
/** what a headline says before a title */
const LEAD = /^(tamil|telugu|malayalam|kannada|hindi|marathi|bengali|hollywood|bollywood|action|comedy|drama|thriller|horror|romantic|gothic|survival|crime|spy|psychological|supernatural|sci-fi|debut|film|movie|series|show|talk|surprise|breaking|exclusive)$/i;

/** The names a headline leftover could be about ("Horror Thriller Bouma Makes" → bouma, thrillerbouma, …), never its own whole name. */
export function namesIn(title: string): string[] {
  const words = title.split(/\s+/).filter(Boolean);
  const bare = (w: string) => w.replace(/[:,!]+$/, '');
  let from = 0;
  while (from < words.length - 1 && LEAD.test(bare(words[from]))) from++;
  const tail = words.findIndex((w, i) => i > 0 && TAIL.test(bare(w)));
  const out: string[] = [];
  for (const end of tail > 0 ? [tail, words.length] : [words.length]) for (let a = from; a >= 0; a--) if (a < end && (a > 0 || end < words.length)) out.push(makeDedupeKey(words.slice(a, end).join(' ')));
  return out.filter(k => k.length > 2);
}

/** one letter more, less or different, in a long name without a number */
export function misspelt(a: string, b: string): boolean {
  if (a === b || Math.min(a.length, b.length) < 9 || Math.abs(a.length - b.length) > 1 || /\d/.test(a + b)) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
}

/** Which row is a copy of which: copy id → the film's own id. Hidden rows are only compared with hidden ones. */
export function copiesOf(rows: Copyable[]): Map<string, string> {
  const copy = new Map<string, string>();
  const off = (r: Copyable) => r.status === 'REJECTED';
  /** something you wrote or added yourself is always shown */
  const yours = (r: Copyable) => r.userLocked || r.origin === 'MANUAL' || r.myRating != null || !!r.myReview;
  const nothingNew = (r: Copyable, of: Copyable) => (!r.platform || r.platform === of.platform) && (!r.releaseDate || r.releaseDate === of.releaseDate);

  const films = new Map<string, Copyable[]>();
  for (const r of rows) {
    const name = r.tmdbId ? `t${r.tmdbId}` : makeDedupeKey(r.title);
    const k = [name, r.contentType, r.seasonNumber ?? '', off(r)].join('|');
    films.set(k, [...(films.get(k) || []), r]);
  }
  for (const list of films.values()) {
    const kept: Copyable[] = [];
    for (const r of [...list].sort((a, b) => Number(!!a.dubLanguage) - Number(!!b.dubLanguage))) {
      const of = r.dubLanguage && !yours(r) ? kept.find(x => nothingNew(r, x)) : undefined;
      if (of) copy.set(r.id, of.id); else kept.push(r);
    }
  }

  const left = (r: Copyable) => !r.tmdbId && r.origin === 'NEWS' && !r.dubLanguage && !yours(r);
  const byName = new Map<string, Copyable>();
  // the film known to TMDB first, then the shortest name
  for (const r of [...rows].filter(x => !copy.has(x.id) && !x.dubLanguage).sort((a, b) => Number(!!b.tmdbId) - Number(!!a.tmdbId) || a.title.length - b.title.length)) {
    const k = `${makeDedupeKey(r.title)}|${off(r)}`;
    if (!byName.has(k)) byName.set(k, r);
  }
  /** a claim the film's own row doesn't have yet is worth seeing */
  const known = (r: Copyable, of: Copyable) => (!r.platform || !!of.platform) && (!r.releaseDate || !!of.releaseDate);
  for (const r of rows.filter(left)) {
    const own = makeDedupeKey(r.title);
    const of = namesIn(r.title).map(n => byName.get(`${n}|${off(r)}`)).find(x => x && x.id !== r.id)
      || rows.find(x => x.tmdbId && !x.dubLanguage && off(x) === off(r) && x.platform === r.platform && !!r.platform && misspelt(makeDedupeKey(x.title), own));
    if (of && known(r, of)) copy.set(r.id, of.id);
  }
  // a copy of a copy belongs to the film itself
  for (const id of [...copy.keys()]) {
    let to = copy.get(id)!;
    for (let n = 0; n < 5 && copy.has(to); n++) to = copy.get(to)!;
    if (to === id) copy.delete(id); else copy.set(id, to);
  }
  return copy;
}

/** Without the copies; each film says which dubs come with it. */
export function oneEach<T extends Copyable>(rows: T[]): Array<T & { dubs: string[] }> {
  const copy = copiesOf(rows);
  const dubs = new Map<string, string[]>();
  for (const r of rows) { const to = copy.get(r.id); if (to && r.dubLanguage) dubs.set(to, [...(dubs.get(to) || []), r.dubLanguage]); }
  return rows.filter(r => !copy.has(r.id)).map(r => ({ ...r, dubs: dubs.get(r.id) || [] }));
}
