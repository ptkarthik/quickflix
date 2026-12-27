/**
 * The one Reel maker's timeline: whatever you tick — the post's slides, your own pictures, story slides, trailer shots,
 * the signature card — in one order.
 *  - post slides in their order (slides you left out are skipped); your pictures after the cover or at the end;
 *    one of your pictures can be the Reel's first picture (its cover)
 *  - each film's story slides right after that film's post slide(s) (or before the end slide when it has none)
 *  - each film's trailer shots spread between that film's slides (post + story): slide, shot, slide, shot…
 *  - films with shots but no slide: their shots as a block before the end slide
 *  - post slides off: optionally each film's title slide before its shots and the post's last slide at the end
 *  - the signature card where you put it
 * No imports: it's checked on its own (node).
 */

export type PicRef = { kind: 'post'; i: number } | { kind: 'extra'; k: number } | { kind: 'story'; film: number; j: number } | { kind: 'sig' }
  /** the finale's title card (the film of the last shot, on black) */
  | { kind: 'title'; film: number }
  /** the start: the slide before the cover, the cover, the slide after it; and the ending */
  | { kind: 'intro'; part: 'pre' | 'cover' | 'post' | 'end' }
  /** a video you put on the timeline */
  | { kind: 'media'; key: string };
/** `id` = its own id, when it's a half you split off (else picId) */
export type PlanPic = { pic: PicRef; secs: number; id?: string };
export type PlanShots = { film: number; shots: number[] };
export type PlanItem = PlanPic | PlanShots;
export const isPic = (x: PlanItem): x is PlanPic => 'pic' in x;

export interface PlanInput {
  post: {
    on: boolean;
    count: number;
    /** per slide: the film's title on that film's slides, '' otherwise */
    labels: string[];
    skip: number[];
    secs: number;
    /** how many of your own pictures */
    extras: number;
    extrasAt: 'afterCover' | 'end';
    /** the Reel's first picture: the post's first slide, or your picture k */
    cover: 'post' | number;
    /** post slides off (shots only): each film's title slide before its shots / the post's last slide at the end */
    filmCards: boolean;
    endSlide: boolean;
  };
  /** story slides per film (title + how many slides), or null when off */
  story: { films: Array<{ title: string; cards: number; /** which slides (each kind has its own fixed number) */ js?: number[] }>; secs: number } | null;
  /** films with trailer shots (label, its post slide, each shot's length), or null when off */
  shots: Array<{ label: string; slide: number; lens: number[] }> | null;
  /** the signature card, or null */
  sig: { at: 'start' | 'second' | 'beforeLast' | 'end'; secs: number } | null;
}

const norm = (t: string) => t.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, '');

export function signatureAt(at: 'start' | 'second' | 'beforeLast' | 'end', n: number) {
  if (at === 'start') return 0;
  if (at === 'second') return Math.min(1, n);
  if (at === 'beforeLast') return Math.max(0, n - 1);
  return n;
}

/** shot k after slide floor(k * n / m) — 4 slides, 6 shots → slide, 2 shots, slide, 1 shot, slide, 2 shots, slide, 1 shot */
export function spread(slides: number, shots: number): number[][] {
  const out = Array.from({ length: Math.max(0, slides) }, () => [] as number[]);
  if (!slides) return out;
  for (let k = 0; k < shots; k++) out[Math.floor((k * slides) / shots)].push(k);
  return out;
}

export function buildPlan(p: PlanInput): PlanItem[] {
  type Card = PlanPic & { film: string };
  const cards: Card[] = [];
  const { post } = p;
  const skip = new Set(post.skip);
  const shots = p.shots || [];
  const filmKey = (label: string) => {
    // a story / post title and a shot film's label are the same film when their letters match — or when there's one of each
    const n = norm(label);
    const hit = shots.find(s => norm(s.label) === n);
    if (hit) return norm(hit.label);
    if (shots.length === 1 && (p.story?.films.length ?? 0) <= 1) return norm(shots[0].label);
    return n;
  };

  if (post.on) {
    const mine: Card[] = Array.from({ length: post.extras }, (_, k) => k).filter(k => k !== post.cover).map(k => ({ pic: { kind: 'extra', k }, secs: post.secs, film: '' }));
    if (typeof post.cover === 'number' && post.cover < post.extras) cards.push({ pic: { kind: 'extra', k: post.cover }, secs: post.secs, film: '' });
    let placed = post.extrasAt === 'end';
    for (let i = 0; i < post.count; i++) {
      if (!skip.has(i)) cards.push({ pic: { kind: 'post', i }, secs: post.secs, film: post.labels[i] ? filmKey(post.labels[i]) : '' });
      if (!placed && i === 0) { cards.push(...mine); placed = true; }
    }
    if (!placed || post.extrasAt === 'end') cards.push(...mine);
  } else if (shots.length && post.filmCards) {
    // shots only: each film's title slide before its shots (as the old "trailers only")
    for (const s of shots) if (s.slide < post.count) cards.push({ pic: { kind: 'post', i: s.slide }, secs: Math.min(post.secs, 4), film: filmKey(s.label) });
  }

  // the end slide stays last: films / story slides without a place go before it
  const last = cards[cards.length - 1];
  let endAt = post.on && post.count > 1 && last?.pic.kind === 'post' && last.pic.i === post.count - 1 && !post.labels[post.count - 1] ? cards.length - 1 : cards.length;

  if (p.story) {
    p.story.films.forEach((f, fi) => {
      if (!f.cards) return;
      const key = filmKey(f.title);
      const add: Card[] = Array.from({ length: f.cards }, (_, j) => ({ pic: { kind: 'story', film: fi, j: f.js?.[j] ?? j }, secs: p.story!.secs, film: key }));
      let at = -1;
      cards.forEach((c, i) => { if (c.film === key) at = i; });
      const pos = at >= 0 ? at + 1 : endAt;
      cards.splice(pos, 0, ...add);
      if (pos <= endAt) endAt += add.length;
    });
  }

  // trailer shots: spread between the film's slides, or a block before the end slide
  const after = new Map<number, PlanShots[]>();
  const blocks: PlanShots[] = [];
  shots.forEach((s, fi) => {
    if (!s.lens.length) return;
    const key = norm(s.label);
    const anchors = cards.map((c, i) => (c.film === key ? i : -1)).filter(i => i >= 0);
    if (!anchors.length) { blocks.push({ film: fi, shots: s.lens.map((_, k) => k) }); return; }
    spread(anchors.length, s.lens.length).forEach((ks, j) => { if (ks.length) after.set(anchors[j], [...(after.get(anchors[j]) || []), { film: fi, shots: ks }]); });
  });

  const out: PlanItem[] = [];
  cards.forEach((c, i) => {
    if (i === endAt) out.push(...blocks);
    out.push({ pic: c.pic, secs: c.secs });
    out.push(...(after.get(i) || []));
  });
  if (endAt >= cards.length) out.push(...blocks);
  if (!post.on && shots.length && post.endSlide && post.count > 0) out.push({ pic: { kind: 'post', i: post.count - 1 }, secs: 2.5 });
  if (p.sig) out.splice(signatureAt(p.sig.at, out.length), 0, { pic: { kind: 'sig' }, secs: p.sig.secs });
  return out;
}

/** Seconds on screen (before transitions). */
export function planSeconds(items: PlanItem[], shots: PlanInput['shots']): number {
  return items.reduce((a, x) => a + (isPic(x) ? x.secs : x.shots.reduce((b, k) => b + (shots?.[x.film]?.lens[k] || 0), 0)), 0);
}

/** How many pieces get joined (pictures + shots) — each join overlaps a little with transitions. */
export function planPieces(items: PlanItem[]): number {
  return items.reduce((a, x) => a + (isPic(x) ? 1 : x.shots.length), 0);
}

/** A piece's id in the timeline: p3 (post slide 4), x0 (your picture 1), s0-2 (film 1's story slide 3), sig, f1-0 (film 2's shot 1). */
export const picId = (r: PicRef) => (r.kind === 'post' ? `p${r.i}` : r.kind === 'extra' ? `x${r.k}` : r.kind === 'story' ? `s${r.film}-${r.j}` : r.kind === 'title' ? 'title' : r.kind === 'intro' ? `i-${r.part}` : r.kind === 'media' ? `m-${r.key}` : 'sig');

/** Split pictures: p0 → p0 and p0~k3x (the same picture, its own seconds, looks and place). */
export const pieceId = (x: PlanPic) => x.id || picId(x.pic);
export const baseId = (id: string) => id.split('~')[0];

/** The Reel's start when there are slides around the cover, or it stands in for the post's own cover slide: pre-cover, cover, post-cover (whichever are on), then the rest. */
export function withIntro(items: PlanItem[], intro: { pre: boolean; cover: boolean; post: boolean; secs: number; preSecs?: number; postSecs?: number; coverSecs: number; end?: boolean; endSecs?: number } | null): PlanItem[] {
  if (!intro || !(intro.pre || intro.cover || intro.post || intro.end)) return items;
  const start: PlanItem[] = [];
  if (intro.pre) start.push({ pic: { kind: 'intro', part: 'pre' }, secs: intro.preSecs ?? intro.secs });
  if (intro.cover) start.push({ pic: { kind: 'intro', part: 'cover' }, secs: intro.coverSecs });
  if (intro.post) start.push({ pic: { kind: 'intro', part: 'post' }, secs: intro.postSecs ?? intro.secs });
  return [...start, ...items, ...(intro.end ? [{ pic: { kind: 'intro', part: 'end' }, secs: intro.endSecs ?? intro.secs } satisfies PlanItem] : [])];
}

/* ───────────── the trailer finale: the shots end like a real trailer ───────────── */

export interface Finale {
  /** the shots before the last one get quicker and quicker (hard cuts) */
  buildUp: boolean;
  /** the last shot in slow motion */
  slowMo: boolean;
  /** the last frame freezes, pushes in, a flash and a deep hit */
  freeze: boolean;
  /** then black, and the film's title */
  title: boolean;
}
export const FINALE_OFF: Finale = { buildUp: false, slowMo: false, freeze: false, title: false };
/** what the finale does to a shot: shorter, slower, a hard cut into it, a freeze after it */
export interface ShotFx { len?: number; speed?: number; cutIn?: boolean; freeze?: boolean }
export const SLOW = 0.6;
export const FREEZE_SECS = 1.4;
export const TITLE_SECS = 2.4;
/** build-up: the shot right before the last one is the shortest */
const BUILD = [0.6, 0.8, 1.05, 1.35];

/**
 * The finale on the Reel's last shot (and the shots right before it): which shots change and how. Keyed by shotId.
 * `lens(film, k)` is each shot's length.
 */
export function finaleFx(items: PlanItem[], lens: (film: number, k: number) => number, f: Finale): Record<string, ShotFx> {
  const out: Record<string, ShotFx> = {};
  const pieces: Array<{ film: number; k: number } | null> = [];
  for (const x of items) if (isPic(x)) pieces.push(null); else x.shots.forEach(k => pieces.push({ film: x.film, k }));
  let L = pieces.length - 1;
  while (L >= 0 && !pieces[L]) L--;
  if (L < 0) return out;
  const hero = pieces[L]!;
  const run: Array<{ film: number; k: number }> = [];
  if (f.buildUp) for (let i = L - 1; i >= 0 && pieces[i] && run.length < BUILD.length; i--) run.push(pieces[i]!);
  run.forEach((p, d) => {
    const len = Math.min(lens(p.film, p.k), BUILD[d]);
    // the first shot of the build-up keeps its usual join; the rest cut hard
    out[shotId(p.film, p.k)] = { len: Math.round(len * 100) / 100, cutIn: d < run.length - 1 };
  });
  const fx: ShotFx = {};
  if (run.length) fx.cutIn = true;
  if (f.slowMo) fx.speed = SLOW;
  if (f.freeze) fx.freeze = true;
  if (Object.keys(fx).length) out[shotId(hero.film, hero.k)] = fx;
  return out;
}

/** The plan with the finale's title card right after the last shot. */
export function withFinaleTitle(items: PlanItem[], f: Finale): PlanItem[] {
  if (!f.title) return items;
  let at = -1;
  items.forEach((x, i) => { if (!isPic(x) && x.shots.length) at = i; });
  if (at < 0) return items;
  const film = (items[at] as PlanShots).film;
  return [...items.slice(0, at + 1), { pic: { kind: 'title', film }, secs: TITLE_SECS }, ...items.slice(at + 1)];
}
export const shotId = (film: number, k: number) => `f${film}-${k}`;

/** Your changes on top of the planned order: a new order, pieces left out, seconds per picture, pieces moved to the end. */
export interface PlanEdits {
  /** the pieces in your order (ids); pieces not in it follow the piece before them in the plan */
  order: string[] | null;
  removed: string[];
  secs: Record<string, number>;
  /** moved to the end (before a closing signature) — e.g. the title slides on a mystery Reel */
  last?: string[];
  /** pictures you split: `id` = the new half, right after `of` */
  cuts?: Array<{ id: string; of: string }>;
  /** slides about a film you put back in by hand, though the film's own slide is left out */
  alone?: string[];
}
/** Films whose every slide you left out: their stories, shots and names leave the Reel with them. Not when that would be all of them. */
export function filmsOut(labels: string[], skip: Set<number>, notShown: Set<number> = new Set()): string[] {
  const inReel = new Map<string, boolean>();
  labels.forEach((l, i) => { if (l && !notShown.has(i)) inReel.set(l, !!inReel.get(l) || !skip.has(i)); });
  const out = [...inReel].filter(([, on]) => !on).map(([l]) => l);
  return out.length === inReel.size ? [] : out;
}
export const NO_EDITS: PlanEdits = { order: null, removed: [], secs: {} };

type Piece = { id: string; pic?: PlanPic; film?: number; shot?: number };

/** The plan as single pieces (each shot on its own), with ids. */
export function planIds(items: PlanItem[]): string[] {
  return flatten(items).map(p => p.id);
}
function flatten(items: PlanItem[]): Piece[] {
  const seen = new Map<string, number>();
  const uniq = (id: string) => { const n = seen.get(id) || 0; seen.set(id, n + 1); return n ? `${id}#${n}` : id; };
  const out: Piece[] = [];
  for (const x of items) {
    if (isPic(x)) out.push({ id: uniq(picId(x.pic)), pic: x });
    else x.shots.forEach(k => out.push({ id: uniq(shotId(x.film, k)), film: x.film, shot: k }));
  }
  return out;
}

/** The plan with your changes applied (shots of one film next to each other are joined again). */
export function editPlan(items: PlanItem[], e: PlanEdits): PlanItem[] {
  let list = flatten(items);
  for (const c of e.cuts || []) {
    const k = list.findIndex(p => p.id === c.of);
    if (k >= 0 && list[k].pic) list.splice(k + 1, 0, { id: c.id, pic: { ...list[k].pic!, id: c.id } });
  }
  if (e.last?.length) {
    const moved = list.filter(p => e.last!.includes(baseId(p.id)));
    list = list.filter(p => !e.last!.includes(baseId(p.id)));
    const tail = list.length && list[list.length - 1].id === 'sig' ? list.pop()! : null;
    list.push(...moved);
    if (tail) list.push(tail);
  }
  if (e.order?.length) {
    // your order; a new piece goes right after the piece it follows in the plan
    const pos = new Map(e.order.map((id, i) => [id, i]));
    const sorted = list.filter(p => pos.has(p.id)).sort((a, b) => pos.get(a.id)! - pos.get(b.id)!);
    list.forEach((p, i) => {
      if (pos.has(p.id)) return;
      sorted.splice(i ? sorted.indexOf(list[i - 1]) + 1 : 0, 0, p);
    });
    list = sorted;
  }
  const gone = new Set(e.removed);
  const out: PlanItem[] = [];
  for (const p of list) {
    if (gone.has(p.id)) continue;
    if (p.pic) out.push(e.secs[p.id] ? { ...p.pic, secs: e.secs[p.id] } : p.pic);
    else {
      const prev = out[out.length - 1];
      if (prev && !isPic(prev) && prev.film === p.film) prev.shots = [...prev.shots, p.shot!];
      else out.push({ film: p.film!, shots: [p.shot!] });
    }
  }
  return out;
}
