import type { Piece } from './cut.util';

/**
 * "Cut by person": who is on screen, and when. Pure logic — reading the face finder's answer, lining a face up for the
 * matcher, following faces from frame to frame, grouping them into people, and turning a person into pieces to cut.
 */

/** frames are checked at this size (letterboxed, picture in the top-left corner) */
export const FRAME = 640;
export interface Face { x: number; y: number; w: number; h: number; score: number; /** eyes, nose, mouth corners: x,y ×5 */ marks: number[] }

/** The face finder's raw answer (OpenCV YuNet: one grid per size) → faces, best first, no doubles. */
export function readFaces(out: Record<string, Float32Array>, minScore = 0.75, minSize = 34): Face[] {
  const found: Face[] = [];
  for (const s of [8, 16, 32]) {
    const cols = FRAME / s;
    const [cls, obj, box, kps] = [out[`cls_${s}`], out[`obj_${s}`], out[`bbox_${s}`], out[`kps_${s}`]];
    for (let i = 0; i < cls.length; i++) {
      const score = Math.sqrt(Math.max(0, Math.min(1, cls[i])) * Math.max(0, Math.min(1, obj[i])));
      if (score < minScore) continue;
      const c = i % cols;
      const r = Math.floor(i / cols);
      const w = Math.exp(box[i * 4 + 2]) * s;
      const h = Math.exp(box[i * 4 + 3]) * s;
      if (Math.min(w, h) < minSize) continue;
      const marks: number[] = [];
      for (let k = 0; k < 5; k++) marks.push((kps[i * 10 + k * 2] + c) * s, (kps[i * 10 + k * 2 + 1] + r) * s);
      found.push({ x: (c + box[i * 4]) * s - w / 2, y: (r + box[i * 4 + 1]) * s - h / 2, w, h, score, marks });
    }
  }
  const keep: Face[] = [];
  for (const f of found.sort((a, b) => b.score - a.score)) if (keep.every(k => overlap(k, f) < 0.3)) keep.push(f);
  return keep;
}

type Box = Pick<Face, 'x' | 'y' | 'w' | 'h'>;
/** shared area ÷ total area of two boxes (0–1) */
export function overlap(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  return (w * h) / (a.w * a.h + b.w * b.h - w * h);
}

/** where eyes, nose and mouth must sit in the 112 × 112 picture the matcher was trained on */
const TEMPLATE = [38.2946, 51.6963, 73.5318, 51.5014, 56.0252, 71.7366, 41.5493, 92.3655, 70.7299, 92.2041];
export const CHIP = 112;

/** Turn, scale and move (no skew) that takes the five marks onto the template: x' = a·x − b·y + tx, y' = b·x + a·y + ty. */
export function alignment(marks: number[]): { a: number; b: number; tx: number; ty: number } {
  const mean = (l: number[], o: number) => (l[o] + l[o + 2] + l[o + 4] + l[o + 6] + l[o + 8]) / 5;
  const [mx, my, ux, uy] = [mean(marks, 0), mean(marks, 1), mean(TEMPLATE, 0), mean(TEMPLATE, 1)];
  let dot = 0;
  let cross = 0;
  let size = 0;
  for (let k = 0; k < 10; k += 2) {
    const [x, y, u, v] = [marks[k] - mx, marks[k + 1] - my, TEMPLATE[k] - ux, TEMPLATE[k + 1] - uy];
    dot += x * u + y * v;
    cross += x * v - y * u;
    size += x * x + y * y;
  }
  const a = dot / (size || 1);
  const b = cross / (size || 1);
  return { a, b, tx: ux - a * mx + b * my, ty: uy - b * mx - a * my };
}

/** The lined-up face as the matcher wants it: 3 × 112 × 112, red first. `frame` is 640 × 640 BGR bytes. */
export function faceChip(frame: Uint8Array, marks: number[]): Float32Array {
  const { a, b, tx, ty } = alignment(marks);
  const d = a * a + b * b || 1;
  const out = new Float32Array(3 * CHIP * CHIP);
  for (let v = 0; v < CHIP; v++) for (let u = 0; u < CHIP; u++) {
    const x = (a * (u - tx) + b * (v - ty)) / d;
    const y = (-b * (u - tx) + a * (v - ty)) / d;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    if (x0 < 0 || y0 < 0 || x0 >= FRAME - 1 || y0 >= FRAME - 1) continue;
    const fx = x - x0;
    const fy = y - y0;
    const p = (y0 * FRAME + x0) * 3;
    const q = p + FRAME * 3;
    for (let c = 0; c < 3; c++) {
      out[(2 - c) * CHIP * CHIP + v * CHIP + u] = (frame[p + c] * (1 - fx) + frame[p + 3 + c] * fx) * (1 - fy) + (frame[q + c] * (1 - fx) + frame[q + 3 + c] * fx) * fy;
    }
  }
  return out;
}

/** 0–1: big, sure and looking at the camera = good to recognise someone by */
export function quality(f: Face): number {
  const [rx, ry, lx, ly, nx] = f.marks;
  const eyes = Math.hypot(lx - rx, ly - ry) || 1;
  const turned = Math.min(1, Math.abs(nx - (rx + lx) / 2) / (eyes * 0.6));
  const size = Math.min(1, Math.min(f.w, f.h) / 110);
  return Math.max(0.02, f.score * size * (1 - 0.8 * turned) * Math.min(1, eyes / (f.w * 0.3)));
}

export function unit(v: ArrayLike<number>): number[] {
  let n = 0;
  for (let i = 0; i < v.length; i++) n += v[i] * v[i];
  n = Math.sqrt(n) || 1;
  return Array.from(v, x => x / n);
}
/** how alike two faces are (−1 … 1); the matcher's authors call 0.363 "the same person" for single pictures */
export function alike(a: number[], b: number[]): number { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }

/* ───────────── following faces ───────────── */

/** one face followed through one shot */
export interface Track { start: number; end: number; vec: number[]; /** weight behind vec */ w: number; best: { t: number; q: number; box: [number, number, number, number] } }
interface Live extends Track { sum: number[]; last: Box }

export class FaceFollower {
  private live: Live[] = [];
  readonly tracks: Track[] = [];
  /** `cuts` = times of picture changes: a face is never followed across one */
  constructor(private readonly step: number, private readonly cuts: number[]) {}
  private cut = 0;
  private prev = -1;

  add(t: number, faces: Array<{ face: Face; vec: number[] }>) {
    let newShot = false;
    while (this.cut < this.cuts.length && this.cuts[this.cut] <= t + 1e-3) { if (this.cuts[this.cut] > this.prev) newShot = true; this.cut++; }
    this.prev = t;
    if (newShot) this.finish();
    // a face may be missed for a moment (a blink, a hand)
    this.live = this.live.filter(l => { if (t - l.end <= this.step * 3.5) return true; this.close(l); return false; });
    const pairs: Array<{ l: Live; i: number; v: number }> = [];
    for (const l of this.live) for (const [i, x] of faces.entries()) {
      const near = 1 - Math.hypot(l.last.x + l.last.w / 2 - x.face.x - x.face.w / 2, l.last.y + l.last.h / 2 - x.face.y - x.face.h / 2) / Math.max(l.last.w, x.face.w);
      const same = alike(l.vec, x.vec);
      // close by and not clearly someone else — or clearly the same face that moved quickly
      if ((near > 0.2 && same > 0.15) || same > 0.5) pairs.push({ l, i, v: same + Math.max(0, near) });
    }
    const usedL = new Set<Live>();
    const usedF = new Set<number>();
    for (const p of pairs.sort((a, b) => b.v - a.v)) {
      if (usedL.has(p.l) || usedF.has(p.i)) continue;
      usedL.add(p.l); usedF.add(p.i);
      this.put(p.l, t, faces[p.i]);
    }
    for (const [i, x] of faces.entries()) if (!usedF.has(i)) {
      const l: Live = { start: t, end: t, vec: x.vec, w: 0, sum: x.vec.map(() => 0), last: x.face, best: { t, q: -1, box: [0, 0, 0, 0] } };
      this.put(l, t, x);
      this.live.push(l);
    }
  }
  private put(l: Live, t: number, x: { face: Face; vec: number[] }) {
    const q = quality(x.face);
    l.end = t;
    l.last = x.face;
    for (let k = 0; k < l.sum.length; k++) l.sum[k] += x.vec[k] * q;
    l.w += q;
    l.vec = unit(l.sum);
    if (q > l.best.q) l.best = { t, q, box: [x.face.x, x.face.y, x.face.w, x.face.h].map(n => Math.round(n * 10) / 10) as [number, number, number, number] };
  }
  private close(l: Live) {
    const { sum: _sum, last: _last, ...t } = l;
    // seen at t means on screen until about the next look
    this.tracks.push({ ...t, start: Math.round(t.start * 1000) / 1000, end: Math.round((t.end + this.step) * 1000) / 1000 });
  }
  finish(): Track[] { this.live.forEach(l => this.close(l)); this.live = []; return this.tracks; }
}

/* ───────────── grouping into people ───────────── */

const SAME = 0.4;
const SAME_WEAK = 0.34;
/** clear enough to decide who someone is */
const CLEAR = 0.3;

/**
 * Tracks → people. Clear faces are joined two groups at a time, the most alike first (average over all pairs, so one lucky
 * match can't merge two people); two faces seen at the same moment are never the same person. Unclear ones join the nearest group, if any.
 */
export function groupPeople(tracks: Track[]): number[][] {
  const clash = (a: number, b: number) => Math.min(tracks[a].end, tracks[b].end) - Math.max(tracks[a].start, tracks[b].start) > 0.05;
  const order = tracks.map((_, i) => i).sort((a, b) => tracks[b].best.q * Math.min(8, tracks[b].w) - tracks[a].best.q * Math.min(8, tracks[a].w));
  const clear = order.filter(i => tracks[i].best.q >= CLEAR).slice(0, 700);
  const rest = order.filter(i => !clear.includes(i));
  interface G { ids: number[]; sum: number[]; n: number }
  let groups: G[] = clear.map(i => ({ ids: [i], sum: [...tracks[i].vec], n: 1 }));
  // average of all pairwise likenesses = dot of the sums ÷ pairs
  const like = (a: G, b: G) => alike(a.sum, b.sum) / (a.n * b.n);
  const apart = (a: G, b: G) => a.ids.some(x => b.ids.some(y => clash(x, y)));
  const score: number[][] = groups.map((g, i) => groups.map((h, j) => (j < i ? (apart(g, h) ? -2 : like(g, h)) : -2)));
  const alive = groups.map(() => true);
  for (;;) {
    let bi = -1;
    let bj = -1;
    let bv = SAME;
    for (let i = 1; i < groups.length; i++) if (alive[i]) for (let j = 0; j < i; j++) if (alive[j] && score[i][j] > bv) { bv = score[i][j]; bi = i; bj = j; }
    if (bi < 0) break;
    const g = groups[bj];
    const h = groups[bi];
    g.ids.push(...h.ids);
    g.sum = g.sum.map((x, k) => x + h.sum[k]);
    g.n += h.n;
    alive[bi] = false;
    for (let k = 0; k < groups.length; k++) if (alive[k] && k !== bj) {
      const [hi, lo] = k > bj ? [k, bj] : [bj, k];
      const ruled = score[hi][lo] === -2 || (k > bi ? score[k][bi] : score[bi][k]) === -2;
      score[hi][lo] = ruled ? -2 : like(groups[k], g);
    }
  }
  groups = groups.filter((_, i) => alive[i]);
  for (const i of rest) {
    let best: G | null = null;
    let bv = SAME_WEAK;
    for (const g of groups) {
      const v = alike(unit(g.sum), tracks[i].vec);
      if (v > bv && !g.ids.some(x => clash(x, i))) { bv = v; best = g; }
    }
    best?.ids.push(i);
  }
  return groups.map(g => g.ids);
}

export interface Person { id: string; name: string; tracks: number[]; secs: number; /** best look at the face */ best: Track['best'] }

/** Moments joined when they touch or overlap (or are less than `gap` apart). */
export function joinSpans(list: Piece[], gap = 0): Piece[] {
  const out: Piece[] = [];
  for (const s of [...list].sort((a, b) => a.start - b.start)) {
    const last = out[out.length - 1];
    if (last && s.start - last.end <= gap + 1e-6) last.end = Math.max(last.end, s.end);
    else out.push({ ...s });
  }
  return out;
}
const total = (l: Piece[]) => l.reduce((a, p) => a + p.end - p.start, 0);
export const spansOf = (tracks: Track[], ids: number[]) => joinSpans(ids.map(i => ({ start: tracks[i].start, end: tracks[i].end })));

/** Groups → people, most screen time first; someone seen for a blink is left out. */
export function namePeople(tracks: Track[], groups: number[][], duration: number): Person[] {
  const least = Math.min(1.5, Math.max(0.4, duration * 0.01));
  return groups.map(ids => ({ ids, secs: total(spansOf(tracks, ids)) }))
    .filter(g => g.secs >= least)
    .sort((a, b) => b.secs - a.secs)
    .slice(0, 40)
    .map((g, i) => ({ id: `p${i + 1}`, name: `Person ${i + 1}`, tracks: g.ids, secs: Math.round(g.secs * 10) / 10, best: g.ids.map(x => tracks[x].best).reduce((a, b) => (b.q > a.q ? b : a)) }));
}

/* ───────────── a person → pieces ───────────── */

export interface PeopleOptions {
  /** each = every picked person on their own · together = all picked people in the picture at once · alone = nobody else there */
  who: 'each' | 'together' | 'alone';
  /** keep going when the face is gone for up to this many seconds (looks away, the other one answers) */
  gap: number;
  /** take the whole shot the person is in, not only while the face shows */
  shot: boolean;
  min: number;
}
export function readPeopleOptions(raw: unknown): PeopleOptions {
  const o = (raw || {}) as Record<string, unknown>;
  const n = (v: unknown, lo: number, hi: number, d: number) => (v != null && v !== '' && Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : d);
  return { who: o.who === 'together' || o.who === 'alone' ? o.who : 'each', gap: n(o.gap, 0, 15, 1), shot: o.shot === true, min: n(o.min, 0.2, 60, 1) };
}

const both = (a: Piece[], b: Piece[]): Piece[] => a.flatMap(x => b.map(y => ({ start: Math.max(x.start, y.start), end: Math.min(x.end, y.end) })).filter(p => p.end > p.start));
const without = (a: Piece[], b: Piece[]): Piece[] => b.reduce((l, y) => l.flatMap(x => [{ start: x.start, end: Math.min(x.end, y.start) }, { start: Math.max(x.start, y.end), end: x.end }].filter(p => p.end - p.start > 0.01)), a);

/** group = whose moments these are (pieces of one group can be joined into one video) */
export type PersonPiece = Piece & { group: string; /** their ids */ who: string[] };

export function peoplePieces(tracks: Track[], people: Person[], picked: string[], o: PeopleOptions, cuts: number[], duration: number): PersonPiece[] {
  const chosen = people.filter(p => picked.includes(p.id));
  if (!chosen.length) return [];
  const edges = [0, ...cuts.filter(c => c > 0.05 && c < duration - 0.05).sort((a, b) => a - b), duration];
  const finish = (raw: Piece[], keep: (l: Piece[]) => Piece[] = l => l): Piece[] => {
    const spans = keep(joinSpans(raw, o.gap));
    const fitted = spans.map(s => {
      let { start, end } = s;
      // the shot the moment starts in / ends in
      const from = edges.filter(e => e <= start + 0.05).pop() ?? 0;
      const to = edges.find(e => e >= end - 0.3) ?? duration;
      // a little air around the moment, but never into the next shot (that shows as a flash)
      start = o.shot || start - from < 0.4 ? from : start - 0.25;
      end = o.shot || to - end < 0.4 ? to : end + 0.25;
      return { start: Math.max(0, start), end: Math.min(duration, end) };
    });
    // overlapping pieces become one; two shots that only touch stay two pieces
    return joinSpans(fitted, -0.01).filter(p => p.end - p.start >= o.min - 0.01);
  };
  if (o.who === 'together' && chosen.length > 1) {
    const spans = chosen.map(p => joinSpans(spansOf(tracks, p.tracks), o.gap)).reduce(both);
    return finish(spans).map(p => ({ ...p, group: chosen.map(c => c.name).join(' + '), who: chosen.map(c => c.id) }));
  }
  return chosen.flatMap(p => {
    const own = spansOf(tracks, p.tracks);
    const others = o.who === 'alone' ? joinSpans(people.filter(x => x !== p).flatMap(x => spansOf(tracks, x.tracks))) : [];
    return finish(own, l => without(l, others)).map(x => ({ ...x, group: p.name, who: [p.id] }));
  });
}

/**
 * Face places over time → a calm path for the frame: gaps filled with the place before (or the first one found),
 * small shakes evened out, a big jump (a cut to another shot) kept as a jump. Points every 0.5 s.
 */
export function smoothFollow(raw: Array<[number, number | null]>): Array<[number, number]> {
  const first = raw.find(r => r[1] !== null)?.[1] ?? 0.5;
  let cur = first;
  const filled = raw.map(([t, x]): [number, number] => { if (x !== null) cur = x; return [t, cur]; });
  const out: Array<[number, number]> = [];
  for (let i = 0; i < filled.length; i++) {
    const [t, x] = filled[i];
    // the middle of five looks, then a slow follow; a jump of a third of the picture is a new shot
    const win = filled.slice(Math.max(0, i - 2), i + 3).map(p => p[1]).sort((a, b) => a - b);
    const mid = win[Math.floor(win.length / 2)];
    const prev = out.length ? out[out.length - 1][1] : mid;
    const next = Math.abs(mid - prev) > 0.33 ? mid : prev + (mid - prev) * 0.5;
    if (!out.length || t - out[out.length - 1][0] >= 0.5 - 1e-6 || Math.abs(next - prev) > 0.33) out.push([Math.round(t * 100) / 100, Math.round(next * 1000) / 1000]);
    else out[out.length - 1] = [out[out.length - 1][0], out[out.length - 1][1]];
  }
  return out.length ? out : [[0, 0.5]];
}
