import type { Line } from './autoEdit';

/** "My review": your thoughts for this post, kept in this browser. */
export const SECTIONS: Array<{ id: string; label: string }> = [
  { id: 'intro', label: 'Introduction' }, { id: 'story', label: 'Story' }, { id: 'first half', label: 'First half' }, { id: 'interval', label: 'Interval' }, { id: 'second half', label: 'Second half' }, { id: 'acting', label: 'Acting' }, { id: 'direction', label: 'Direction' },
  { id: 'screenplay', label: 'Screenplay' }, { id: 'camera', label: 'Cinematography' }, { id: 'music', label: 'Music' }, { id: 'technical', label: 'Technical' }, { id: 'good', label: 'What’s good' }, { id: 'bad', label: 'What’s not' }, { id: 'verdict', label: 'Verdict' }, { id: 'other', label: 'Other' },
];
export const sectionName = (id: string) => SECTIONS.find(s => s.id === id)?.label || 'Other';
export interface Thought { id: number; text: string; section: string; must: boolean }
export interface Sheet { thoughts: Thought[]; /** how it should be edited */ how: string; noSpoilers: boolean; /** sentences of the recording you marked: they always stay */ keep: string[] }
export const NO_SHEET: Sheet = { thoughts: [], how: '', noSpoilers: false, keep: [] };
export interface Review {
  message: string; lines: Array<{ n: number; section: string; kind: 'keep' | 'repeat' | 'mistake' | 'unfinished' | 'off topic'; spoiler: boolean; with: number }>;
  points: Array<{ id: number; section: string; side: 'good' | 'bad' | 'neutral'; lines: number[]; sure: number; why: string; tip: string; missing: boolean }>;
  hook: number; order: number[]; orderWhy: string; by: string; tried?: string[];
}
/** your review next to what critics wrote online; `said` = your own sentences about it */
export interface Compared {
  agree: Array<{ topic: string; lines: number[]; they: string; said: string[] }>;
  differ: Array<{ topic: string; lines: number[]; you: string; they: string; said: string[] }>;
  missed: Array<{ topic: string; they: string; ask: string }>;
  gist: string; /** '' = no AI answered: only the reviews themselves */ by: string; /** what was read */ read: Array<{ by: string; text: string; rating?: string }>;
}
/** a pasted script or a list → one thought each, in your own words: a line each, or a sentence each when it is one block */
export function split(text: string): string[] {
  const rows = text.split(/\r?\n+/).map(t => t.replace(/^\s*(?:[-*•–]|\d{1,2}[.)])\s+/, '').trim()).filter(Boolean);
  const parts = rows.length > 1 ? rows : (rows[0] || '').split(/(?<=[.!?।])\s+/).map(t => t.trim()).filter(Boolean);
  // "3.5" or "Mr." is no end of a sentence: too short a piece belongs to the one before
  return parts.reduce<string[]>((a, t) => { if (a.length && rows.length < 2 && t.length < 12) a[a.length - 1] += ` ${t}`; else a.push(t); return a; }, []).map(t => t.slice(0, 600)).slice(0, 60);
}
export const addThoughts = (s: Sheet, texts: string[], section = ''): Sheet => { let id = s.thoughts.reduce((a, t) => Math.max(a, t.id), 0); return { ...s, thoughts: [...s.thoughts, ...texts.map(text => ({ id: ++id, text, section, must: false }))].slice(0, 60) }; };
/** the same sentence, also when the recording was cleaned or cut since: its second in the recording */
export const lineKey = (l: Pick<Line, 'start'>) => `t${Math.round(l.start * 5)}`;
export const isKept = (s: Sheet, l: Pick<Line, 'start'>) => { const k = Math.round(l.start * 5); return s.keep.some(q => Math.abs(Number(q.slice(1)) - k) <= 1); };
/** lines that may never be cut: the ones you marked, and those that say a thought you marked */
export function mustLines(s: Sheet, r: Review | null, lines: Line[]): number[] {
  const of = new Set(s.thoughts.filter(t => t.must).map(t => t.id));
  return [...new Set([...lines.filter(l => isKept(s, l)).map(l => l.n), ...(r?.points || []).filter(p => of.has(p.id)).flatMap(p => p.lines)])].sort((a, b) => a - b);
}
/** a line that makes no sense without an earlier one keeps it */
export function keepTogether<T extends { n: number }>(cut: T[], r: Review | null): T[] {
  if (!r) return cut;
  let left = cut;
  for (let i = 0; i < 5; i++) { const gone = new Set(left.map(c => c.n)); const needed = new Set(r.lines.filter(l => l.with && !gone.has(l.n)).map(l => l.with)); const next = left.filter(c => !needed.has(c.n)); if (next.length === left.length) break; left = next; }
  return left;
}
/** Moves that put the sentences into the order of the thoughts. What says no thought stays where it is, before the first or after the last. */
export function orderMoves(r: Review): Array<{ lines: number[]; after: number }> {
  const of = (id: number) => r.points.find(p => p.id === id)?.lines || [];
  const used = new Set<number>(), groups = r.order.map(id => of(id).filter(n => !used.has(n) && used.add(n))).filter(g => g.length);
  return groups.slice(1).map((lines, i) => ({ lines, after: groups[i][groups[i].length - 1] }));
}

const KEY = 'reelReview.v1';
type All = Record<string, { at: number; sheet: Sheet }>;
export function readSheet(post: string): Sheet { try { return { ...NO_SHEET, ...((JSON.parse(localStorage.getItem(KEY) || '{}') as All)[post]?.sheet || {}) }; } catch { return NO_SHEET; } }
export function keepSheet(post: string, sheet: Sheet) {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) || '{}') as All;
    if (!sheet.thoughts.length && !sheet.how && !sheet.keep.length && !sheet.noSpoilers) delete all[post]; else all[post] = { at: Date.now(), sheet };
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, 60))));
  } catch { /* private window: only this time */ }
}
