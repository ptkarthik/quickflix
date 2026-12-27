import { addDays, fmtDate, todayIst } from './ott';

/**
 * Where a title is in its life — and so what a post about it should say.
 *  upcoming → "get ready": when, where, why wait for it, will you watch it?
 *  released → "is it worth it?": verdict, ratings, what people say, watched it?
 * Worked out from the release date only (no guessing); a title with no date counts as upcoming, unless it is streaming in India now.
 */
export type Stage = 'upcoming' | 'released';

export function stageOf(r: { releaseDate?: string | null; date?: string | null; liveStatus?: string }, today = todayIst()): Stage {
  const d = (r.releaseDate ?? r.date ?? '').slice(0, 10);
  return (d ? d <= today : r.liveStatus === 'LIVE') ? 'released' : 'upcoming';
}
/** One stage for a group of titles: upcoming only when every title is still to come. */
export const stageOfAll = (rs: Array<{ releaseDate?: string | null; date?: string | null; liveStatus?: string }>, today = todayIst()): Stage =>
  rs.length && rs.every(r => stageOf(r, today) === 'upcoming') ? 'upcoming' : 'released';

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

/** "Today" · "Tomorrow" · "In 5 days" · "In 3 weeks" — '' when there's no date or it has passed. */
export function countdown(date: string | null | undefined, today = todayIst()): string {
  const d = (date || '').slice(0, 10);
  if (!d) return '';
  const n = daysBetween(today, d);
  if (n < 0) return '';
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n < 14) return `In ${n} days`;
  if (n < 60) return `In ${Math.round(n / 7)} weeks`;
  return '';
}
/** "Streaming since Fri, 12 Dec" · "Out today" — for titles already out. */
export function sinceLine(date: string | null | undefined, today = todayIst(), word = 'Streaming since'): string {
  const d = (date || '').slice(0, 10);
  if (!d) return '';
  if (d === today) return 'Out today';
  if (d === addDays(today, -1)) return 'Out since yesterday';
  return `${word} ${fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' })}`;
}
/** "Fri, 19 Dec · In 6 days" — for titles still to come. */
export function comingLine(date: string | null | undefined, today = todayIst()): string {
  const d = (date || '').slice(0, 10);
  if (!d) return 'Date to be announced';
  const c = countdown(d, today);
  const day = fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' });
  return c && c !== 'Today' && c !== 'Tomorrow' ? `${day} · ${c}` : c ? `${c} · ${day}` : day;
}

/**
 * Your verdict from your own rating (out of 5) — never made up. No rating → no verdict (you pick one).
 */
export function verdictOf(rating: number | null | undefined): string {
  if (rating == null) return '';
  return rating >= 4 ? '✅ WATCH IT' : rating >= 3 ? '👌 TIMEPASS' : '❌ SKIP IT';
}
export const VERDICT_CHOICES = ['✅ WATCH IT', '🔥 MUST WATCH', '👌 TIMEPASS', '📺 ONE-TIME WATCH', '🤔 ONLY FOR FANS', '❌ SKIP IT'];

/** Words that change with the stage — used by slides, captions, hooks and the desk's post panels. */
export const STAGE_COPY: Record<Stage, {
  panel: string; panelHelp: string;
  pollHeading: string; pollBody: string; pollAnswers: string[];
  whyHeading: string;
}> = {
  upcoming: {
    panel: 'Posts for upcoming titles',
    panelHelp: 'Get your followers ready: when and where it streams, why it’s worth the wait, and “will you watch it?”.',
    pollHeading: 'WILL YOU WATCH IT?',
    pollBody: 'Comment your answer 👇',
    pollAnswers: ['🔥 Day one!', '📌 On my watchlist', '😴 Not for me'],
    whyHeading: 'WHY WAIT FOR IT',
  },
  released: {
    panel: 'Posts for titles already streaming',
    panelHelp: 'Help people decide: watch or skip, the ratings, what reviewers say, who it’s for, and “watched it?”.',
    pollHeading: 'WATCHED IT?',
    pollBody: 'Rate it in the comments 👇',
    pollAnswers: ['🔥 Loved it', '👍 Good one-time watch', '👎 Not for me'],
    whyHeading: 'WHY WATCH IT',
  },
};
