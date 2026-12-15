/**
 * Where a Reel comes from — so every cover, hook, pre-cover line and ending fits it:
 *  - ott        titles on OTT (coming / now streaming) — never "in cinemas"
 *  - cinema     films in theatres (coming / now showing) — never "streaming"
 *  - world      our recommendations from world cinema — "add it to your watchlist"
 *  - character  a character from a film — about the character, not "have you watched it?"
 *  - onthisday  a birthday / remembrance / film anniversary
 *  - trend      a news story
 */
import type { ReelFilm } from './reelHooks';

export type ReelDesk = 'ott' | 'cinema' | 'world' | 'character' | 'onthisday' | 'trend';
export interface ReelCtx {
  desk: ReelDesk;
  /** upcoming = every title still to come; released = out now / a catalogue pick */
  stage: 'upcoming' | 'released';
  /** how many titles the post has */
  n: number;
  /** the post's own heading ("Best 5 Movies of 2026") — the best hook for a list */
  heading?: string;
  /** what kind of news a cinema post is: leaving theatres for OTT, a changed date, two films on one day */
  angle?: 'leaving' | 'postponed' | 'clash';
  /** Characters: the character's name */
  character?: string;
  /** On this day: who / what, and why today */
  person?: string;
  event?: 'birthday' | 'remembrance' | 'anniversary';
  /** years: age on a birthday, years since a death or a release */
  years?: number | null;
}

/** extra facts only the post knows (the Reel maker can't see them in the films) */
export type ReelCtxExtra = Partial<Pick<ReelCtx, 'character' | 'person' | 'event' | 'years'>>;

const past = (d?: string | null) => !!d && new Date(`${d.slice(0, 10)}T23:59:59`).getTime() < Date.now();

/** The Reel's context from the post's kind ("cinema-weekly-reel", "character-reel", "onthisday-person" …) and its films. */
export function reelCtxOf(kind: string, films: ReelFilm[], heading?: string, extra: ReelCtxExtra = {}): ReelCtx {
  const k = kind.toLowerCase();
  const desk: ReelDesk = k.startsWith('character') ? 'character'
    : k.startsWith('onthisday') ? 'onthisday'
    : k.startsWith('news') ? 'trend'
    : k.startsWith('cinema') || (films.length > 0 && films.every(f => f.kind === 'cinema')) ? 'cinema'
    : k.startsWith('world') || (films.length > 0 && films.every(f => f.kind === 'world')) ? 'world'
    : 'ott';
  const upcoming = (desk === 'ott' || desk === 'cinema') && films.length > 0 && films.every(f => !!f.date && !past(f.date));
  const angle = /leaving|from-cinemas/.test(k) ? 'leaving' : /postponed/.test(k) ? 'postponed' : /clash/.test(k) ? 'clash' : undefined;
  return { desk, stage: upcoming ? 'upcoming' : 'released', n: films.length, heading: heading?.trim() || undefined, angle, ...extra };
}
/** a context from the films alone (used where the Reel maker's context isn't passed) */
export const ctxFromFilms = (films: ReelFilm[]): ReelCtx => reelCtxOf('', films);

/** "guess the film" covers: only for titles people can already have seen, and never on a birthday / character post */
export const mysteryFits = (c: ReelCtx) => c.stage === 'released' && !c.angle && (c.desk === 'ott' || c.desk === 'cinema' || c.desk === 'world');

/** Sentence-case a post heading ("BEST 5 MOVIES OF 2026" → "Best 5 movies of 2026"). */
export function niceHeading(h?: string): string {
  if (!h) return '';
  const t = h.replace(/\s+/g, ' ').trim();
  return t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t;
}
