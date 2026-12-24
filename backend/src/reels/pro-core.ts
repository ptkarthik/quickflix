/**
 * The editing tools of the Reel timeline: transitions, colour looks, effects, speed, movement, masks, voices.
 * Pure maths and lists, no imports. The SAME file is in backend/src/reels/pro-core.ts (makes the video) and
 * frontend/src/lib/pro-core.ts (shows the preview), so the preview is what you get. A test checks they're equal.
 */

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/* ───────────── transitions ───────────── */

/** base = the ffmpeg xfade under it; kind = what happens on top of it (pro ones) */
export interface TransitionDef { id: string; label: string; group: string; base: string; d: number }
const T = (group: string, d: number, list: Array<[string, string, string?]>): TransitionDef[] => list.map(([id, label, base]) => ({ id, label, group, base: base || id, d }));
export const TRANSITION_LIST: TransitionDef[] = [
  ...T('Basic', 0.5, [['fade', 'Crossfade'], ['dissolve', 'Dissolve'], ['fadeblack', 'Dip to black'], ['fadewhite', 'Dip to white'], ['fadegrays', 'Through grey'], ['fadefast', 'Fast fade'], ['fadeslow', 'Slow fade'], ['distance', 'Melt']]),
  ...T('Camera', 0.35, [['whipleft', 'Whip left', 'slideleft'], ['whipright', 'Whip right', 'slideright'], ['whipup', 'Whip up', 'slideup'], ['whipdown', 'Whip down', 'slidedown'], ['zoomin', 'Zoom in'], ['zoomblur', 'Zoom blur', 'zoomin'], ['spin', 'Spin', 'fade'], ['spinback', 'Spin back', 'fade'], ['blurfade', 'Blur', 'fade'], ['hblur', 'Motion blur']]),
  ...T('Light', 0.4, [['flash', 'Flash', 'fadewhite'], ['blink', 'Blink', 'fadeblack'], ['leak', 'Light leak', 'fade'], ['burn', 'Film burn', 'fade'], ['glow', 'Glow', 'fade']]),
  ...T('Glitch', 0.35, [['glitch', 'Glitch', 'hlslice'], ['rgb', 'Colour split', 'fade'], ['vhs', 'VHS', 'fade'], ['static', 'TV static', 'dissolve'], ['negative', 'Negative', 'fade'], ['mono', 'Black & white pop', 'fade'], ['pixelize', 'Pixels']]),
  ...T('Slide', 0.4, [['slideleft', 'Push left'], ['slideright', 'Push right'], ['slideup', 'Push up'], ['slidedown', 'Push down'], ['smoothleft', 'Smooth left'], ['smoothright', 'Smooth right'], ['smoothup', 'Smooth up'], ['smoothdown', 'Smooth down']]),
  ...T('Wipe', 0.4, [['wipeleft', 'Wipe left'], ['wiperight', 'Wipe right'], ['wipeup', 'Wipe up'], ['wipedown', 'Wipe down'], ['wipetl', 'Corner top left'], ['wipetr', 'Corner top right'], ['wipebl', 'Corner bottom left'], ['wipebr', 'Corner bottom right'], ['diagtl', 'Diagonal top left'], ['diagtr', 'Diagonal top right'], ['diagbl', 'Diagonal bottom left'], ['diagbr', 'Diagonal bottom right'], ['radial', 'Clock']]),
  ...T('Shape', 0.45, [['circleopen', 'Circle opens'], ['circleclose', 'Circle closes'], ['circlecrop', 'Circle blink'], ['rectcrop', 'Box blink'], ['vertopen', 'Doors open'], ['vertclose', 'Doors close'], ['horzopen', 'Curtain opens'], ['horzclose', 'Curtain closes'], ['hlslice', 'Slices left'], ['hrslice', 'Slices right'], ['vuslice', 'Slices up'], ['vdslice', 'Slices down'], ['squeezeh', 'Squeeze flat'], ['squeezev', 'Squeeze thin']]),
];
export const transitionDef = (id?: string): TransitionDef | undefined => TRANSITION_LIST.find(t => t.id === id);

/** A transition after a piece. d = 0: a plain cut. whoosh = a swish sound with it. */
export interface Join { type: string; d: number; whoosh?: boolean }
export const CUT: Join = { type: 'cut', d: 0 };

const DYNAMIC = ['slideleft', 'zoomin', 'circleopen', 'wipeleft', 'smoothleft', 'radial'];
const MIXED = ['smoothleft', 'circleopen', 'zoomin', 'slideup', 'fadewhite', 'radial', 'wipeleft', 'dissolve'];
/** One piece of the main track, as far as joining matters. */
export interface JoinPiece { id: string; len: number; film?: number; card?: boolean; /** your own clip */ own?: boolean; cutIn?: boolean; freeze?: boolean; finale?: boolean }
/**
 * What happens between every two pieces: your choice (by the id of the piece before), else the Reel's style.
 * Never longer than 45 % of either piece.
 */
export function joinsOf(pieces: JoinPiece[], style: string, mine: Record<string, Join> = {}, cleanCuts = true): Join[] {
  return pieces.slice(0, -1).map((a, i) => {
    const b = pieces[i + 1];
    const cap = r3(Math.min(a.len, b.len) * 0.45);
    const fit = (j: Join): Join => (j.d <= 0 || cap < 0.05 ? { ...j, type: 'cut', d: 0 } : { ...j, d: Math.min(j.d, cap) });
    if (mine[a.id]) return fit(mine[a.id]);
    if (b.cutIn || b.freeze) return CUT;
    if (b.finale) return fit({ type: 'fadeblack', d: 0.8 });
    if (cleanCuts && a.own && b.own) return CUT;
    const big = !!a.card || !!b.card || !!a.own || !!b.own || a.film !== b.film;
    switch (style) {
      case 'none': case 'cuts': return CUT;
      case 'smooth': return fit({ type: 'fade', d: big ? 0.5 : 0.3 });
      case 'punchy': return big ? fit({ type: 'fadewhite', d: 0.25 }) : CUT;
      case 'cinematic': return fit({ type: 'fadeblack', d: big ? 0.7 : 0.4 });
      case 'dynamic': return fit(big ? { type: 'fadeblack', d: 0.45 } : { type: DYNAMIC[i % DYNAMIC.length], d: 0.3 });
      case 'mixed': return fit({ type: MIXED[i % MIXED.length], d: big ? 0.5 : 0.35 });
      default: return fit({ type: transitionDef(style) ? style : 'fade', d: big ? 0.5 : 0.35 });
    }
  });
}

/* ───────────── colour ───────────── */

/** -100 … 100, 0 = unchanged (fade, duo amounts 0 … 100). Tints are colours '#rrggbb'. */
export interface Grade {
  exposure?: number; contrast?: number; saturation?: number; temp?: number; tint?: number; hue?: number;
  /** the tone curve, dark to light */
  blacks?: number; shadows?: number; mids?: number; highlights?: number; whites?: number;
  fade?: number;
  /** colour wheels: shadows / mids / highlights pushed to a colour, 0–100 */
  lo?: string; loAmt?: number; mid?: string; midAmt?: number; hi?: string; hiAmt?: number;
  /** one colour only: its hue turned, its strength and its brightness, -100…100 */
  bands?: Partial<Record<Band, BandSet>>;
}
export type Band = 'red' | 'orange' | 'yellow' | 'green' | 'aqua' | 'blue' | 'purple' | 'magenta';
export interface BandSet { h?: number; s?: number; l?: number }
/** the colours you can change one by one: their hue (degrees) and the colour of their swatch */
export const BANDS: Array<{ id: Band; label: string; deg: number; sw: string }> = [
  { id: 'red', label: 'Red', deg: 0, sw: '#ef4444' }, { id: 'orange', label: 'Orange', deg: 30, sw: '#f97316' }, { id: 'yellow', label: 'Yellow', deg: 60, sw: '#eab308' },
  { id: 'green', label: 'Green', deg: 120, sw: '#22c55e' }, { id: 'aqua', label: 'Aqua', deg: 180, sw: '#06b6d4' }, { id: 'blue', label: 'Blue', deg: 230, sw: '#3b82f6' },
  { id: 'purple', label: 'Purple', deg: 275, sw: '#a855f7' }, { id: 'magenta', label: 'Magenta', deg: 320, sw: '#ec4899' },
];
/** skin keeps its place in a "change one colour" grade: oranges are changed less unless asked for directly */
function readBands(v: unknown): Grade['bands'] | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const o: NonNullable<Grade['bands']> = {};
  for (const b of BANDS) {
    const x = (v as Record<string, Record<string, unknown>>)[b.id];
    if (!x || typeof x !== 'object') continue;
    const r: BandSet = {};
    for (const k of ['h', 's', 'l'] as const) { const n = x[k]; if (typeof n === 'number' && Number.isFinite(n) && Math.abs(n) >= 1) r[k] = Math.round(clamp(n, -100, 100)); }
    if (Object.keys(r).length) o[b.id] = r;
  }
  return Object.keys(o).length ? o : undefined;
}
/** a colour with one-colour changes on it */
export function bandPixel(bands: Grade['bands'], c: [number, number, number]): [number, number, number] {
  if (!bands) return c;
  const [r, g, b] = c;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const d = mx - mn;
  if (d < 1e-4) return c;
  let l = (mx + mn) / 2;
  let s = d / (1 - Math.abs(2 * l - 1) || 1);
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  let dh = 0, ds = 0, dl = 0;
  for (const band of BANDS) {
    const set = bands[band.id];
    if (!set) continue;
    const dist = Math.abs(((h - band.deg + 540) % 360) - 180);
    const w = Math.max(0, 1 - dist / 40);
    if (!w) continue;
    const k = w * w * (3 - 2 * w);
    dh += ((set.h || 0) / 100) * 30 * k;
    ds += ((set.s || 0) / 100) * k;
    dl += ((set.l || 0) / 100) * 0.25 * k;
  }
  if (!dh && !ds && !dl) return c;
  // grey-ish colours change less, so whites and blacks stay clean
  const keep = Math.min(1, s * 3);
  h = (h + dh * keep + 360) % 360;
  s = clamp(s * (1 + ds * keep), 0, 1);
  l = clamp(l + dl * keep * s, 0, 1);
  const C = (1 - Math.abs(2 * l - 1)) * s;
  const X = C * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - C / 2;
  const [a, bb, cc] = h < 60 ? [C, X, 0] : h < 120 ? [X, C, 0] : h < 180 ? [0, C, X] : h < 240 ? [0, X, C] : h < 300 ? [X, 0, C] : [C, 0, X];
  return [clamp(a + m, 0, 1), clamp(bb + m, 0, 1), clamp(cc + m, 0, 1)];
}
/** the nearest simple colour change to the one-colour changes (3 rows of r, g, b, offset), for the live preview */
export function bandMatrix(bands: Grade['bands']): number[] | null {
  if (!bands) return null;
  const n = 7;
  const A = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
  const B = Array.from({ length: 4 }, () => [0, 0, 0]);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
    const x = [i / (n - 1), j / (n - 1), k / (n - 1), 1];
    const y = bandPixel(bands, [x[0], x[1], x[2]]);
    // the coloured ones count more: that's what you look at
    const w = 0.2 + Math.max(x[0], x[1], x[2]) - Math.min(x[0], x[1], x[2]);
    for (let a = 0; a < 4; a++) { for (let b = 0; b < 4; b++) A[a][b] += w * x[a] * x[b]; for (let c = 0; c < 3; c++) B[a][c] += w * x[a] * y[c]; }
  }
  // solve A·M = B (Gauss)
  const M = A.map((row, i) => [...row, ...B[i]]);
  for (let c = 0; c < 4; c++) {
    let p = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c] || 1e-9;
    for (let k = c; k < 7; k++) M[c][k] /= d;
    for (let r = 0; r < 4; r++) if (r !== c) { const f = M[r][c]; for (let k = c; k < 7; k++) M[r][k] -= f * M[c][k]; }
  }
  return [0, 1, 2].flatMap(c => [0, 1, 2, 3].map(a => Math.round(M[a][4 + c] * 1e4) / 1e4));
}
export const GRADE_KEYS = ['exposure', 'contrast', 'saturation', 'temp', 'tint', 'hue', 'blacks', 'shadows', 'mids', 'highlights', 'whites', 'fade'] as const;
export interface LookDef { id: string; label: string; group: string; g: Grade }
const L = (group: string, list: Array<[string, string, Grade]>): LookDef[] => list.map(([id, label, g]) => ({ id, label, group, g }));
export const LOOKS: LookDef[] = [
  ...L('Cinema', [
    ['teal', 'Teal & orange', { contrast: 18, saturation: 10, lo: '#007a8a', loAmt: 34, hi: '#ff9a3c', hiAmt: 26 }],
    ['block', 'Blockbuster', { contrast: 28, saturation: -6, blacks: -8, lo: '#00566b', loAmt: 40, hi: '#ffb066', hiAmt: 18 }],
    ['mass', 'Mass hero', { contrast: 34, saturation: 22, temp: 14, blacks: -10, hi: '#ffb02e', hiAmt: 20 }],
    ['gritty', 'Gritty action', { contrast: 40, saturation: -32, temp: -6, blacks: -10, whites: 8 }],
    ['thriller', 'Cold thriller', { contrast: 22, saturation: -30, temp: -24, exposure: -8, lo: '#0b3a5c', loAmt: 30 }],
    ['horror', 'Horror', { contrast: 30, saturation: -48, exposure: -16, tint: -14, blacks: -12, lo: '#0c2f24', loAmt: 34 }],
    ['matrix', 'Green code', { contrast: 24, saturation: -18, tint: -34, lo: '#063b1e', loAmt: 36, hi: '#b8ffcf', hiAmt: 14 }],
    ['noirblue', 'Night blue', { exposure: -14, contrast: 16, temp: -36, saturation: -10, lo: '#0a1c4a', loAmt: 40 }],
    ['desert', 'Desert', { temp: 34, saturation: 6, contrast: 14, hi: '#ffd08a', hiAmt: 26 }],
    ['bleach', 'Bleach bypass', { contrast: 44, saturation: -52, highlights: 10 }],
  ]),
  ...L('Mood', [
    ['golden', 'Golden hour', { temp: 30, exposure: 6, saturation: 14, hi: '#ffc46b', hiAmt: 24 }],
    ['romance', 'Romance', { temp: 10, tint: 12, exposure: 8, contrast: -8, fade: 14, hi: '#ffb3c7', hiAmt: 22 }],
    ['dreamy', 'Dreamy', { contrast: -16, exposure: 10, fade: 22, saturation: -6, lo: '#6a4c93', loAmt: 16 }],
    ['sad', 'Melancholy', { saturation: -34, temp: -16, contrast: -4, fade: 14 }],
    ['fresh', 'Fresh', { exposure: 8, saturation: 16, temp: -6, shadows: 12 }],
    ['summer', 'Summer', { temp: 16, saturation: 26, exposure: 6, contrast: 6 }],
    ['festive', 'Festive', { saturation: 38, contrast: 14, temp: 8 }],
    ['village', 'Village green', { saturation: 12, tint: -10, temp: 14, shadows: 8 }],
    ['rain', 'Rainy day', { temp: -20, saturation: -22, contrast: -4, shadows: 8, lo: '#24506b', loAmt: 20 }],
  ]),
  ...L('Film', [
    ['kodak', 'Warm film', { temp: 12, contrast: 8, saturation: 8, fade: 12, hi: '#ffd9a0', hiAmt: 14, lo: '#1d3b3f', loAmt: 12 }],
    ['fuji', 'Cool film', { temp: -6, tint: -6, saturation: 10, fade: 10, lo: '#12405a', loAmt: 14 }],
    ['vintage', '70s', { temp: 26, saturation: -14, fade: 30, contrast: -6, hi: '#ffd27d', hiAmt: 20 }],
    ['retro80', '80s', { saturation: 24, tint: 18, fade: 14, lo: '#3b1a6b', loAmt: 22, hi: '#ffa9d6', hiAmt: 14 }],
    ['nineties', '90s tape', { saturation: -10, fade: 24, temp: 6, contrast: -6 }],
    ['sepia', 'Sepia', { saturation: -100, hi: '#f0c98d', hiAmt: 60, lo: '#3a2410', loAmt: 46, mid: '#a9794a', midAmt: 40 }],
    ['cross', 'Cross process', { contrast: 26, saturation: 18, lo: '#0b3d91', loAmt: 24, hi: '#f6ff8a', hiAmt: 24 }],
  ]),
  ...L('Black & white', [
    ['bw', 'Black & white', { saturation: -100, contrast: 10 }],
    ['noir', 'Noir', { saturation: -100, contrast: 46, blacks: -14 }],
    ['silver', 'Silver', { saturation: -100, fade: 18, exposure: 6, lo: '#2a3848', loAmt: 20 }],
    ['bluebw', 'Blue mono', { saturation: -100, contrast: 12, mid: '#4a78b8', midAmt: 42 }],
    ['redbw', 'Red mono', { saturation: -100, contrast: 20, mid: '#c2303a', midAmt: 52 }],
  ]),
  ...L('Bold', [
    ['neon', 'Neon', { saturation: 48, contrast: 24, lo: '#3a0ca3', loAmt: 36, hi: '#ff5fd2', hiAmt: 20 }],
    ['cyber', 'Cyberpunk', { saturation: 30, contrast: 26, temp: -16, lo: '#0b1f8a', loAmt: 40, hi: '#ff3fa4', hiAmt: 26 }],
    ['punch', 'Punchy', { contrast: 24, saturation: 34, exposure: 3 }],
    ['vivid', 'Vivid', { saturation: 50, contrast: 10 }],
    ['hdr', 'HDR', { shadows: 30, highlights: -22, contrast: 22, saturation: 20 }],
    ['crimson', 'Crimson', { saturation: -10, contrast: 22, mid: '#c01532', midAmt: 34, lo: '#22000a', loAmt: 30 }],
    ['gold', 'Gold', { saturation: -20, contrast: 16, hi: '#ffd24a', hiAmt: 46, mid: '#a3781f', midAmt: 26 }],
    ['ice', 'Ice', { temp: -34, exposure: 8, saturation: -14, hi: '#d8f2ff', hiAmt: 30 }],
  ]),
];

const rgb = (h?: string): [number, number, number] => { const m = /^#([0-9a-f]{6})$/i.exec(h || ''); const n = m ? parseInt(m[1], 16) : 0x808080; return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
/** Curves → matrix → curves: exact both in ffmpeg (as a .cube) and in the browser (an SVG filter). */
export interface GradeStages { pre: number[][]; matrix: number[]; post: number[][]; bands?: Grade['bands'] }
export const STEPS = 33;
export function stagesOf(g: Grade): GradeStages {
  const v = (k: keyof Grade) => ((g[k] as number) || 0) / 100;
  const gain = Math.pow(2, v('exposure') * 1.5);
  const wb = [1 + v('temp') * 0.28 + v('tint') * 0.08, 1 - v('tint') * 0.18, 1 - v('temp') * 0.28 + v('tint') * 0.08];
  // how much each part of the tone range is lifted
  const bump = (x: number, c: number, w: number) => Math.max(0, 1 - Math.abs(x - c) / w);
  const tone = (x: number) => {
    let y = x;
    const c = v('contrast');
    if (c > 0) { const s = y * y * (3 - 2 * y); y = lerp(y, s + (s - 0.5) * 0.12, c); } else if (c < 0) y = 0.5 + (y - 0.5) * (1 + c * 0.7);
    y += v('blacks') * 0.2 * bump(x, 0, 0.35) + v('shadows') * 0.22 * bump(x, 0.25, 0.25) + v('mids') * 0.22 * bump(x, 0.5, 0.3) + v('highlights') * 0.22 * bump(x, 0.75, 0.25) + v('whites') * 0.2 * bump(x, 1, 0.35);
    return clamp(y, 0, 1);
  };
  const xs = Array.from({ length: STEPS }, (_, i) => i / (STEPS - 1));
  const pre = wb.map(w => xs.map(x => tone(clamp(x * gain * w, 0, 1))));
  const s = 1 + v('saturation') * (v('saturation') > 0 ? 1.2 : 1);
  const a = v('hue') * Math.PI;
  const cos = Math.cos(a), sin = Math.sin(a);
  const lr = 0.2126, lg = 0.7152, lb = 0.0722;
  // hue turn (the CSS / SVG hueRotate matrix), then saturation around the brightness
  const h = [lr + cos * (1 - lr) - sin * lr, lg - cos * lg - sin * lg, lb - cos * lb + sin * (1 - lb), lr - cos * lr + sin * 0.143, lg + cos * (1 - lg) + sin * 0.14, lb - cos * lb - sin * 0.283, lr - cos * lr - sin * (1 - lr), lg - cos * lg + sin * lg, lb + cos * (1 - lb) + sin * lb];
  const sat = [lr * (1 - s) + s, lg * (1 - s), lb * (1 - s), lr * (1 - s), lg * (1 - s) + s, lb * (1 - s), lr * (1 - s), lg * (1 - s), lb * (1 - s) + s];
  const matrix = Array.from({ length: 9 }, (_, i) => { const r = Math.floor(i / 3), c = i % 3; return sat[r * 3] * h[c] + sat[r * 3 + 1] * h[3 + c] + sat[r * 3 + 2] * h[6 + c]; });
  const lo = rgb(g.lo), mid = rgb(g.mid), hi = rgb(g.hi);
  const f = v('fade');
  const post = [0, 1, 2].map(c => xs.map(x => {
    // push towards the colour without changing the brightness much
    const avg = (t: number[]) => (t[0] + t[1] + t[2]) / 3;
    let y = x + (lo[c] - avg(lo)) * v('loAmt') * (1 - x) * (1 - x) * 0.9 + (mid[c] - avg(mid)) * v('midAmt') * 4 * x * (1 - x) * 0.7 + (hi[c] - avg(hi)) * v('hiAmt') * x * x * 0.9;
    y = y * (1 - f * 0.28) + f * 0.16;
    return clamp(y, 0, 1);
  }));
  return { pre, matrix, post, bands: g.bands };
}
const table = (t: number[], x: number) => { const p = clamp(x, 0, 1) * (t.length - 1); const i = Math.min(t.length - 2, Math.floor(p)); return lerp(t[i], t[i + 1], p - i); };
export function gradePixel(s: GradeStages, c: [number, number, number]): [number, number, number] {
  const p = c.map((v, i) => table(s.pre[i], v));
  const out = [0, 1, 2].map(i => table(s.post[i], s.matrix[i * 3] * p[0] + s.matrix[i * 3 + 1] * p[1] + s.matrix[i * 3 + 2] * p[2])) as [number, number, number];
  return s.bands ? bandPixel(s.bands, out) : out;
}
/** The look (at its strength) plus your own sliders; null = nothing changes. */
export function gradeOf(fx?: Pick<Fx, 'look' | 'lookAmt' | 'grade'> | null): Grade | null {
  const look = LOOKS.find(l => l.id === fx?.look)?.g;
  const k = (fx?.lookAmt ?? 100) / 100;
  const own = fx?.grade || {};
  const g: Grade = {};
  for (const key of GRADE_KEYS) { const n = (look?.[key] || 0) * k + (own[key] || 0); if (Math.abs(n) > 0.5) g[key] = clamp(n, -100, 100); }
  for (const key of ['lo', 'mid', 'hi'] as const) {
    const amt = `${key}Amt` as 'loAmt';
    if (own[amt] && own[key]) { g[key] = own[key]; g[amt] = own[amt]; } else if (look?.[amt] && look[key] && k > 0) { g[key] = look[key]; g[amt] = look[amt] * k; }
  }
  if (own.bands) g.bands = own.bands;
  return Object.keys(g).length ? g : null;
}
/** A colour table file any video program can read. */
export function cubeOf(g: Grade, n = STEPS): string {
  const s = stagesOf(g);
  const out = [`LUT_3D_SIZE ${n}`];
  for (let b = 0; b < n; b++) for (let gr = 0; gr < n; gr++) for (let r = 0; r < n; r++) out.push(gradePixel(s, [r / (n - 1), gr / (n - 1), b / (n - 1)]).map(v => v.toFixed(5)).join(' '));
  return out.join('\n') + '\n';
}

/* ───────────── effects ───────────── */

export interface EffectDef { id: string; label: string; group: string; k: number; /** the live preview shows only a hint of it */ rough?: boolean }
const E = (group: string, list: Array<[string, string, number?, boolean?]>): EffectDef[] => list.map(([id, label, k, rough]) => ({ id, label, group, k: k ?? 50, rough }));
export const EFFECT_LIST: EffectDef[] = [
  ...E('Focus', [['blur', 'Blur', 30], ['sharpen', 'Sharpen', 50, true], ['glow', 'Glow', 50], ['dream', 'Soft dream', 50], ['vignette', 'Vignette', 50], ['tilt', 'Tilt-shift', 60], ['focus', 'Centre focus', 60], ['denoise', 'Clean up noise', 50, true], ['steady', 'Steady (less shake)', 60, true]]),
  ...E('Film', [['grain', 'Film grain', 40], ['oldfilm', 'Old film', 60], ['bars', 'Cinema bars', 50], ['leak', 'Light leak', 50], ['flicker', 'Flicker', 40], ['frame', 'White frame', 40]]),
  ...E('Glitch', [['glitch', 'Glitch', 50], ['rgb', 'Colour split', 40], ['vhs', 'VHS tape', 50], ['crt', 'Old TV', 50], ['pixel', 'Pixels', 40, true], ['static', 'Static', 40]]),
  ...E('Motion', [['shake', 'Camera shake', 40], ['pulse', 'Zoom pulse', 50], ['strobe', 'Strobe', 40], ['trails', 'Motion trails', 50, true], ['echo', 'Light echo', 50, true], ['wave', 'Sway', 40]]),
  ...E('Art', [['poster', 'Poster colours', 60, true], ['comic', 'Comic lines', 50, true], ['sketch', 'Pencil sketch', 60, true], ['invert', 'Negative', 100], ['night', 'Night vision', 60], ['heat', 'Heat camera', 100, true]]),
  ...E('Split', [['mirror', 'Mirror', 100], ['mirrorv', 'Water mirror', 100], ['split2', 'Double', 100, true], ['split3', 'Triple', 100, true], ['split4', 'Four screens', 100, true], ['fisheye', 'Fisheye', 50, true]]),
];
export interface EffectUse { id: string; k: number }

/* ───────────── speed ───────────── */

/** Speeds along the source (equal slices), relative to the clip's own speed. */
export const RAMPS: Array<{ id: string; label: string; s: number[] }> = [
  { id: 'hero', label: 'Hero (fast, slow, fast)', s: [2.2, 2.2, 1.2, 0.45, 0.4, 0.45, 1.2, 2.2, 2.2] },
  { id: 'bullet', label: 'Bullet time', s: [3, 3, 2, 0.35, 0.3, 0.35, 2, 3, 3] },
  { id: 'montage', label: 'Montage', s: [0.7, 2.4, 0.7, 2.4, 0.7, 2.4, 0.7] },
  { id: 'in', label: 'Speed up', s: [0.5, 0.6, 0.8, 1.1, 1.6, 2.2, 3] },
  { id: 'out', label: 'Slow down', s: [3, 2.2, 1.6, 1.1, 0.8, 0.6, 0.5] },
  { id: 'jump', label: 'Jump', s: [1, 1, 4, 1, 1, 4, 1, 1] },
];
export interface SpeedPart { from: number; to: number; speed: number; /** seconds in the Reel */ at: number; len: number }
/** The source (start–end) in slices, each with its speed and where it plays. */
export function speedParts(start: number, end: number, fx?: Pick<Fx, 'speed' | 'ramp'> | null): SpeedPart[] {
  const base = clamp(fx?.speed || 1, 0.1, 10);
  const s = RAMPS.find(r => r.id === fx?.ramp)?.s || [1];
  const step = (end - start) / s.length;
  let at = 0;
  return s.map((x, i) => { const speed = clamp(x * base, 0.1, 10); const p = { from: start + i * step, to: start + (i + 1) * step, speed, at, len: step / speed }; at += p.len; return p; });
}
export const playLen = (start: number, end: number, fx?: Pick<Fx, 'speed' | 'ramp' | 'still'> | null): number => (fx?.still ? fx.still : speedParts(start, end, fx).reduce((a, p) => a + p.len, 0));
/** `t` seconds into the piece → the second of the source on screen, and the speed there. */
export function sourceAt(start: number, end: number, fx: Pick<Fx, 'speed' | 'ramp' | 'reverse' | 'still'> | undefined | null, t: number): { pos: number; speed: number } {
  if (fx?.still) return { pos: start, speed: 0 };
  const parts = speedParts(start, end, fx);
  const p = parts.find(x => t < x.at + x.len) || parts[parts.length - 1];
  const pos = p.from + clamp(t - p.at, 0, p.len) * p.speed;
  return { pos: fx?.reverse ? start + end - pos : pos, speed: p.speed };
}

/* ───────────── movement ───────────── */

/** x / y in parts of the frame, s = size, r = degrees, o = see-through (0–1) */
export interface Pose { x: number; y: number; s: number; r: number; o: number }
export interface Key extends Pose { t: number; ease?: string }
const REST: Pose = { x: 0, y: 0, s: 1, r: 0, o: 1 };
export const EASES: Record<string, (p: number) => number> = {
  linear: p => p, in: p => p * p * p, out: p => 1 - Math.pow(1 - p, 3), inout: p => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
  back: p => 1 + 2.7 * Math.pow(p - 1, 3) + 1.7 * Math.pow(p - 1, 2), hold: p => (p < 1 ? 0 : 1),
  bounce: p => { const n = 7.5625, d = 2.75; if (p < 1 / d) return n * p * p; if (p < 2 / d) { p -= 1.5 / d; return n * p * p + 0.75; } if (p < 2.5 / d) { p -= 2.25 / d; return n * p * p + 0.9375; } p -= 2.625 / d; return n * p * p + 0.984375; },
  elastic: p => (p <= 0 ? 0 : p >= 1 ? 1 : Math.pow(2, -10 * p) * Math.sin((p * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
};
const out = EASES.out;
/** How something appears (p 0 → 1); leaving is the same backwards. */
export const ENTERS: Array<{ id: string; label: string; f: (p: number) => Partial<Pose> }> = [
  { id: 'slam', label: 'Slam with a hit', f: p => { const hit = 0.44; if (p < hit) { const q = p / hit; return { s: 1 + 3.2 * (1 - q ** 1.6), r: -14 * (1 - q), o: Math.min(1, q * 2.2) }; } const u = (p - hit) / (1 - hit), d = (1 - u) ** 2; return { s: 1 - 0.16 * d * Math.cos(u * 9), r: 3 * d * Math.sin(u * 16), x: 0.012 * d * Math.sin(u * 25), y: 0.008 * d * Math.cos(u * 21) }; } },
  { id: 'whip', label: 'Whip in, turning', f: p => { const e = out(p), d = (1 - p) ** 2; return { x: -0.9 * (1 - e), r: -50 * (1 - e) + 7 * d * Math.sin(p * 18), s: 0.6 + 0.4 * e + 0.12 * Math.sin(Math.PI * p), o: Math.min(1, p * 4) }; } },
  { id: 'fade', label: 'Fade', f: p => ({ o: p }) },
  { id: 'rise', label: 'Rise', f: p => ({ y: 0.08 * (1 - out(p)), o: Math.min(1, p * 2) }) },
  { id: 'drop', label: 'Drop', f: p => ({ y: -0.08 * (1 - out(p)), o: Math.min(1, p * 2) }) },
  { id: 'left', label: 'From left', f: p => ({ x: -1 * (1 - out(p)) }) },
  { id: 'right', label: 'From right', f: p => ({ x: 1 - out(p) }) },
  { id: 'top', label: 'From top', f: p => ({ y: -1 * (1 - out(p)) }) },
  { id: 'bottom', label: 'From bottom', f: p => ({ y: 1 - out(p) }) },
  { id: 'pop', label: 'Pop', f: p => ({ s: Math.max(0.02, EASES.back(p)), o: Math.min(1, p * 4) }) },
  { id: 'elastic', label: 'Elastic', f: p => ({ s: Math.max(0.02, EASES.elastic(p)), o: Math.min(1, p * 5) }) },
  { id: 'zoom', label: 'Zoom out of screen', f: p => ({ s: 1 + 1.4 * (1 - out(p)), o: p }) },
  { id: 'grow', label: 'Grow', f: p => ({ s: Math.max(0.02, out(p)) }) },
  { id: 'spin', label: 'Spin', f: p => ({ r: -270 * (1 - out(p)), s: Math.max(0.02, out(p)), o: Math.min(1, p * 2) }) },
  { id: 'swing', label: 'Swing', f: p => ({ r: 28 * (1 - EASES.elastic(p)), o: Math.min(1, p * 4) }) },
  { id: 'bounce', label: 'Bounce', f: p => ({ y: -0.45 * (1 - EASES.bounce(p)) }) },
  { id: 'stamp', label: 'Stamp', f: p => ({ s: 1 + 1.8 * (1 - EASES.in(Math.min(1, p * 1.4))), r: -8 * (1 - Math.min(1, p * 1.4)), o: Math.min(1, p * 3) }) },
];
const wave = (t: number, every: number) => Math.sin((t / every) * Math.PI * 2);
export const LOOPS: Array<{ id: string; label: string; f: (t: number) => Partial<Pose> }> = [
  { id: 'pulse', label: 'Pulse', f: t => ({ s: 1 + 0.06 * wave(t, 1) }) },
  { id: 'heart', label: 'Heartbeat', f: t => { const p = (t % 1.1) / 1.1; return { s: 1 + (p < 0.15 ? 0.12 * Math.sin((p / 0.15) * Math.PI) : p > 0.22 && p < 0.38 ? 0.08 * Math.sin(((p - 0.22) / 0.16) * Math.PI) : 0) }; } },
  { id: 'float', label: 'Float', f: t => ({ y: 0.012 * wave(t, 2.4) }) },
  { id: 'wobble', label: 'Wobble', f: t => ({ r: 4 * wave(t, 0.9) }) },
  { id: 'shake', label: 'Shake', f: t => ({ x: 0.006 * wave(t, 0.11), y: 0.004 * wave(t, 0.083) }) },
  { id: 'turn', label: 'Turn', f: t => ({ r: t * 90 }) },
  { id: 'blink', label: 'Blink', f: t => ({ o: t % 0.8 < 0.5 ? 1 : 0.15 }) },
  { id: 'drift', label: 'Drift', f: t => ({ x: 0.02 * wave(t, 4), y: 0.01 * wave(t, 3) }) },
];
/** Camera moves over a whole piece (p 0 → 1, t seconds), k = strength. Zoomed enough that no edge shows. */
export const MOVES: Array<{ id: string; label: string; f: (p: number, t: number, k: number) => Partial<Pose> }> = [
  { id: 'pushin', label: 'Push in', f: (p, _t, k) => ({ s: 1 + 0.3 * k * p }) },
  { id: 'pullout', label: 'Pull out', f: (p, _t, k) => ({ s: 1 + 0.3 * k * (1 - p) }) },
  { id: 'panleft', label: 'Pan left', f: (p, _t, k) => ({ s: 1 + 0.3 * k, x: 0.15 * k * (1 - 2 * p) }) },
  { id: 'panright', label: 'Pan right', f: (p, _t, k) => ({ s: 1 + 0.3 * k, x: 0.15 * k * (2 * p - 1) }) },
  { id: 'panup', label: 'Pan up', f: (p, _t, k) => ({ s: 1 + 0.3 * k, y: 0.15 * k * (1 - 2 * p) }) },
  { id: 'pandown', label: 'Pan down', f: (p, _t, k) => ({ s: 1 + 0.3 * k, y: 0.15 * k * (2 * p - 1) }) },
  { id: 'diagonal', label: 'Diagonal', f: (p, _t, k) => ({ s: 1 + 0.35 * k, x: 0.14 * k * (1 - 2 * p), y: 0.14 * k * (1 - 2 * p) }) },
  { id: 'punch', label: 'Punch in', f: (_p, t, k) => ({ s: 1 + 0.35 * k * out(clamp(t / 0.22, 0, 1)) }) },
  { id: 'crash', label: 'Crash zoom', f: (p, _t, k) => ({ s: 1 + 0.9 * k * EASES.in(clamp((p - 0.55) / 0.45, 0, 1)) }) },
  { id: 'settle', label: 'Crash out', f: (_p, t, k) => ({ s: 1 + 0.8 * k * (1 - out(clamp(t / 0.4, 0, 1))) }) },
  { id: 'beat', label: 'Beat zoom', f: (_p, t, k) => ({ s: 1.02 + 0.16 * k * Math.pow(1 - (t % 0.5) / 0.5, 2) }) },
  { id: 'hand', label: 'Handheld', f: (_p, t, k) => ({ s: 1 + 0.08 * k, x: 0.018 * k * (wave(t, 2.1) + 0.5 * wave(t, 0.9)), y: 0.014 * k * (wave(t, 1.7) + 0.4 * wave(t, 0.7)), r: 0.6 * k * wave(t, 2.6) }) },
  { id: 'quake', label: 'Earthquake', f: (_p, t, k) => ({ s: 1 + 0.12 * k, x: 0.03 * k * wave(t, 0.13), y: 0.03 * k * wave(t, 0.097), r: 0.9 * k * wave(t, 0.17) }) },
  { id: 'dutch', label: 'Tilted', f: (p, _t, k) => ({ s: 1 + 0.45 * k, r: 10 * k * (2 * p - 1) }) },
  { id: 'roll', label: 'Slow roll', f: (p, _t, k) => ({ s: 1 + 0.3 * k + 0.2 * k * p, r: 8 * k * p }) },
];

/* ───────────── cut-outs, blending, voices ───────────── */

export const SHAPES: Array<{ id: string; label: string; /** CSS clip-path (or a radius) */ css: string }> = [
  { id: 'round', label: 'Rounded', css: 'inset(0 round 12%)' }, { id: 'circle', label: 'Oval', css: 'ellipse(50% 50% at 50% 50%)' },
  { id: 'triangle', label: 'Triangle', css: 'polygon(50% 0, 100% 100%, 0 100%)' }, { id: 'diamond', label: 'Diamond', css: 'polygon(50% 0, 100% 50%, 50% 100%, 0 50%)' },
  { id: 'hexagon', label: 'Hexagon', css: 'polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)' }, { id: 'slant', label: 'Slanted', css: 'polygon(18% 0, 100% 0, 82% 100%, 0 100%)' },
  { id: 'drawn', label: 'Draw your own', css: 'polygon(50% 5%, 95% 50%, 50% 95%, 5% 50%)' },
  { id: 'star', label: 'Star', css: 'polygon(50% 0, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)' },
  { id: 'arrow', label: 'Arrow', css: 'polygon(0 20%, 60% 20%, 60% 0, 100% 50%, 60% 100%, 60% 80%, 0 80%)' }, { id: 'ticket', label: 'Cut corners', css: 'polygon(12% 0, 88% 0, 100% 12%, 100% 88%, 88% 100%, 12% 100%, 0 88%, 0 12%)' },
];
/** The corners of a polygon shape (0–1). */
/** a drawn mask's points as CSS */
export const drawnCss = (p: Array<[number, number]>) => `polygon(${p.map(([x, y]) => `${Math.round(x * 1000) / 10}% ${Math.round(y * 1000) / 10}%`).join(', ')})`;
/** the shape's CSS, your drawn one included */
export const shapeCss = (shape?: string, draw?: Array<[number, number]>) => (shape === 'drawn' && draw && draw.length >= 3 ? drawnCss(draw) : SHAPES.find(s => s.id === shape)?.css);
export const polygonOf = (id?: string): Array<[number, number]> => { const m = /^polygon\((.*)\)$/.exec(SHAPES.find(s => s.id === id)?.css || ''); return m ? m[1].split(',').map(p => p.trim().split(/\s+/).map(v => parseFloat(v) / 100) as [number, number]) : []; };
/** ffmpeg blend mode, CSS blend mode, and the colour that changes nothing */
export const BLENDS: Array<{ id: string; label: string; css: string; none: string }> = [
  { id: 'screen', label: 'Screen (drops black)', css: 'screen', none: 'black' }, { id: 'addition', label: 'Add', css: 'plus-lighter', none: 'black' }, { id: 'lighten', label: 'Lighten', css: 'lighten', none: 'black' },
  { id: 'multiply', label: 'Multiply (drops white)', css: 'multiply', none: 'white' }, { id: 'darken', label: 'Darken', css: 'darken', none: 'white' },
  { id: 'overlay', label: 'Overlay', css: 'overlay', none: 'gray' }, { id: 'softlight', label: 'Soft light', css: 'soft-light', none: 'gray' }, { id: 'hardlight', label: 'Hard light', css: 'hard-light', none: 'gray' },
  { id: 'difference', label: 'Difference', css: 'difference', none: 'black' },
];
/** ffmpeg sound filters */
export const VOICES: Array<{ id: string; label: string; group: string; af: string }> = [
  { id: 'studio', label: 'Studio voice', group: 'Clean', af: 'highpass=f=85,afftdn=nr=14:nf=-32,equalizer=f=250:t=q:w=1:g=-2,equalizer=f=3200:t=q:w=1.2:g=3,acompressor=threshold=0.09:ratio=3.5:attack=8:release=160:makeup=2,alimiter=limit=0.95:level=0' },
  { id: 'clean', label: 'Remove noise', group: 'Clean', af: 'highpass=f=80,afftdn=nr=24:nf=-28' },
  { id: 'level', label: 'Even loudness', group: 'Clean', af: 'dynaudnorm=f=200:g=11:p=0.9' },
  { id: 'bass', label: 'Bass boost', group: 'Tone', af: 'bass=g=9:f=100,alimiter=limit=0.95:level=0' },
  { id: 'bright', label: 'Bright', group: 'Tone', af: 'treble=g=6:f=4000' },
  { id: 'warm', label: 'Warm', group: 'Tone', af: 'bass=g=4:f=180,treble=g=-4:f=6000' },
  { id: 'deep', label: 'Deep', group: 'Voice', af: 'rubberband=pitch=0.78' },
  { id: 'giant', label: 'Giant', group: 'Voice', af: 'rubberband=pitch=0.6,bass=g=5' },
  { id: 'high', label: 'High', group: 'Voice', af: 'rubberband=pitch=1.3' },
  { id: 'chipmunk', label: 'Chipmunk', group: 'Voice', af: 'rubberband=pitch=1.7' },
  { id: 'robot', label: 'Robot', group: 'Voice', af: 'flanger=delay=2:depth=3:regen=60:speed=0.6,acrusher=bits=8:mix=0.3,tremolo=f=55:d=0.5' },
  { id: 'echo', label: 'Echo', group: 'Place', af: 'aecho=0.8:0.7:260|420:0.35|0.2' },
  { id: 'hall', label: 'Big hall', group: 'Place', af: 'aecho=0.8:0.85:60|110|190|280:0.4|0.32|0.24|0.16' },
  { id: 'stadium', label: 'Stadium', group: 'Place', af: 'aecho=0.8:0.8:400|800:0.4|0.22,bass=g=3' },
  { id: 'phone', label: 'Phone call', group: 'Place', af: 'highpass=f=400,lowpass=f=3000,acrusher=bits=10:mix=0.25,volume=1.6' },
  { id: 'radio', label: 'Old radio', group: 'Place', af: 'highpass=f=500,lowpass=f=4200,acrusher=bits=8:mix=0.3,volume=1.5' },
  { id: 'under', label: 'Under water', group: 'Place', af: 'lowpass=f=480,tremolo=f=3:d=0.4,volume=1.6' },
  { id: 'behind', label: 'Next room', group: 'Place', af: 'lowpass=f=900,volume=0.8' },
];

/* ───────────── everything on one block ───────────── */

export interface Fx {
  look?: string; lookAmt?: number; grade?: Grade; /** your own colour table (an uploaded .cube) */ lut?: string;
  effects?: EffectUse[];
  speed?: number; ramp?: string; reverse?: boolean; /** smooth slow motion */ smooth?: 'blend' | 'flow'; /** a frozen picture, this many seconds */ still?: number;
  flipH?: boolean; flipV?: boolean;
  /** camera move and its strength; keyframes (seconds into the block) */
  move?: string; moveAmt?: number; keys?: Key[];
  /** appearing, leaving, all the time (what lies on top) */
  enter?: string; enterLen?: number; leave?: string; leaveLen?: number; loop?: string;
  opacity?: number; rotate?: number; blend?: string; shape?: string; /** your own drawn mask: points 0–1 across and down (shape 'drawn') */ draw?: Array<[number, number]>; border?: number; borderColor?: string;
  /** green screen: this colour becomes see-through */
  chroma?: string; chromaSim?: number; chromaSoft?: number;
  voice?: string; fadeIn?: number; fadeOut?: number; /** -1 left … 1 right */ pan?: number;
  /** sound studio: bass / middle / treble in dB (-12…12), evening out loud and soft (0–100), room (0–100), pitch in semitones */
  eq?: [number, number, number]; comp?: number; reverb?: number; pitch?: number;
  /** the whole Reel: a bar that fills as it plays */
  progress?: string;
  /** the whole Reel: a small push on these moments (seconds): the hard beats of the music */
  pulse?: number[];
  /** one half of a split block: seconds of the whole block before it and after it, so its movement goes on as if it was never cut */
  part?: [number, number];
}

/** Everything from outside is checked here: unknown names dropped, numbers kept in range. */
export function readFx(raw: unknown): Fx | null {
  if (!raw || typeof raw !== 'object') return null;
  const x = raw as Record<string, unknown>;
  const fx: Fx = {};
  const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : undefined);
  const color = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined);
  const one = (v: unknown, list: Array<{ id: string }>) => (list.some(l => l.id === v) ? (v as string) : undefined);
  const set = <K extends keyof Fx>(k: K, v: Fx[K] | undefined) => { if (v !== undefined) fx[k] = v; };
  set('look', one(x.look, LOOKS)); set('lookAmt', num(x.lookAmt, 0, 150));
  if (x.grade && typeof x.grade === 'object') {
    const g = x.grade as Record<string, unknown>;
    const o: Grade = {};
    for (const k of GRADE_KEYS) { const n = num(g[k], -100, 100); if (n) o[k] = n; }
    for (const k of ['lo', 'mid', 'hi'] as const) { const c = color(g[k]); const a = num(g[`${k}Amt`], 0, 100); if (c && a) { o[k] = c; o[`${k}Amt` as 'loAmt'] = a; } }
    const bands = readBands(g.bands); if (bands) o.bands = bands;
    if (Object.keys(o).length) fx.grade = o;
  }
  if (typeof x.lut === 'string' && /^[0-9a-f]{16}$/.test(x.lut)) fx.lut = x.lut;
  if (Array.isArray(x.draw)) { const d = (x.draw as unknown[]).slice(0, 32).filter((p): p is [number, number] => Array.isArray(p) && p.length === 2 && p.every(v => typeof v === 'number' && Number.isFinite(v))).map(([px, py]): [number, number] => [Math.round(clamp(px, 0, 1) * 1000) / 1000, Math.round(clamp(py, 0, 1) * 1000) / 1000]); if (d.length >= 3) fx.draw = d; }
  if (Array.isArray(x.effects)) {
    const list = (x.effects as Array<Record<string, unknown>>).filter(e => EFFECT_LIST.some(d => d.id === e?.id)).slice(0, 6).map(e => ({ id: e.id as string, k: num(e.k, 1, 100) ?? 50 }));
    if (list.length) fx.effects = list;
  }
  const sp = num(x.speed, 0.1, 10); if (sp && Math.abs(sp - 1) > 0.001) fx.speed = sp;
  set('ramp', one(x.ramp, RAMPS));
  for (const k of ['reverse', 'flipH', 'flipV'] as const) if (x[k] === true) fx[k] = true;
  if (x.smooth === 'blend' || x.smooth === 'flow') fx.smooth = x.smooth;
  set('still', num(x.still, 0.01, 15));
  set('move', one(x.move, MOVES)); set('moveAmt', num(x.moveAmt, 10, 200));
  if (Array.isArray(x.keys)) {
    const keys = (x.keys as Array<Record<string, unknown>>).slice(0, 30).flatMap((k): Key[] => { const t = num(k?.t, -600, 600); return t === undefined ? [] : [{ t, x: num(k.x, -2, 2) ?? 0, y: num(k.y, -2, 2) ?? 0, s: num(k.s, 0.05, 8) ?? 1, r: num(k.r, -3600, 3600) ?? 0, o: num(k.o, 0, 1) ?? 1, ...(typeof k.ease === 'string' && k.ease in EASES ? { ease: k.ease } : {}) }]; }).sort((a, b) => a.t - b.t);
    if (keys.length) fx.keys = keys;
  }
  set('enter', one(x.enter, ENTERS)); set('enterLen', num(x.enterLen, 0.1, 5)); set('leave', one(x.leave, ENTERS)); set('leaveLen', num(x.leaveLen, 0.1, 5)); set('loop', one(x.loop, LOOPS));
  const op = num(x.opacity, 0, 1); if (op !== undefined && op < 1) fx.opacity = op;
  const rot = num(x.rotate, -360, 360); if (rot) fx.rotate = rot;
  set('blend', one(x.blend, BLENDS)); set('shape', one(x.shape, SHAPES));
  const bd = num(x.border, 0, 60); if (bd) { fx.border = bd; fx.borderColor = color(x.borderColor) || '#ffffff'; }
  const ch = color(x.chroma); if (ch) { fx.chroma = ch; fx.chromaSim = num(x.chromaSim, 1, 60) ?? 16; fx.chromaSoft = num(x.chromaSoft, 0, 50) ?? 8; }
  set('voice', one(x.voice, VOICES));
  for (const k of ['fadeIn', 'fadeOut'] as const) { const n = num(x[k], 0, 20); if (n) fx[k] = n; }
  if (Array.isArray(x.eq) && x.eq.length === 3) { const e = x.eq.map(v => Math.round((num(v, -12, 12) ?? 0) * 10) / 10) as [number, number, number]; if (e.some(Boolean)) fx.eq = e; }
  for (const k of ['comp', 'reverb'] as const) { const n = num(x[k], 0, 100); if (n) fx[k] = Math.round(n); }
  { const n = num(x.pitch, -12, 12); if (n) fx.pitch = Math.round(n * 2) / 2; }
  const pan = num(x.pan, -1, 1); if (pan) fx.pan = pan;
  set('progress', color(x.progress));
  if (Array.isArray(x.pulse)) { const l = x.pulse.slice(0, 600).flatMap(v => num(v, 0, 3600) ?? []).sort((a, b) => a - b); if (l.length) fx.pulse = l; }
  if (Array.isArray(x.part) && x.part.length === 2) { const a = num(x.part[0], 0, 600) ?? 0, b = num(x.part[1], 0, 600) ?? 0; if (a || b) fx.part = [a, b]; }
  return Object.keys(fx).length ? fx : null;
}

/** Where a block is `t` seconds after it starts (it lasts `len`). */
/** One push: how big the picture is, seconds from the beat. */
const PUSH: Array<[number, number]> = [[-0.04, 1], [0, 1.07], [0.08, 1.035], [0.18, 1.012], [0.32, 1]];
/** The pushes as one line through these points (seconds, size). A beat that comes before the last push ended takes over. */
export function pulsePoints(beats: number[]): Array<[number, number]> {
  return beats.flatMap((b, i) => PUSH.map(([d, s]): [number, number] => [r3(b + d), s]).filter(p => p[0] < (beats[i + 1] ?? Infinity) + PUSH[0][0]));
}
export function pulseAt(beats: number[], t: number): number {
  let b: number | undefined;
  for (const x of beats) { if (x + PUSH[0][0] > t) break; b = x; }
  if (b === undefined) return 1;
  const k = PUSH.findIndex(p => p[0] > t - b!);
  if (k < 1) return 1;
  const [t0, s0] = PUSH[k - 1], [t1, s1] = PUSH[k];
  return s0 + ((s1 - s0) * (t - b - t0)) / (t1 - t0);
}
export function poseAt(fx: Fx | null | undefined, t: number, len: number): Pose {
  const p: Pose = { ...REST, o: fx?.opacity ?? 1, r: fx?.rotate || 0 };
  if (!fx) return p;
  const mix = (a?: Partial<Pose>) => { if (!a) return; p.x += a.x || 0; p.y += a.y || 0; p.s *= a.s ?? 1; p.r += a.r || 0; p.o *= a.o ?? 1; };
  if (fx.keys?.length) {
    const k = fx.keys;
    const i = k.findIndex(q => q.t > t);
    if (i === 0 || k.length === 1) mix(k[0]);
    else if (i < 0) mix(k[k.length - 1]);
    else { const a = k[i - 1], b = k[i]; const e = (EASES[b.ease || 'inout'] || EASES.inout)((t - a.t) / Math.max(0.001, b.t - a.t)); mix({ x: lerp(a.x, b.x, e), y: lerp(a.y, b.y, e), s: lerp(a.s, b.s, e), r: lerp(a.r, b.r, e), o: lerp(a.o, b.o, e) }); }
  }
  // half of a split block: where it is in the whole one (its keyframes were moved when it was cut)
  if (fx.part) { t += fx.part[0]; len += fx.part[0] + fx.part[1]; }
  if (fx.move) mix(MOVES.find(m => m.id === fx.move)?.f(clamp(t / Math.max(0.1, len), 0, 1), t, (fx.moveAmt ?? 60) / 100));
  if (fx.pulse) mix({ s: pulseAt(fx.pulse, t) });
  if (fx.loop) mix(LOOPS.find(m => m.id === fx.loop)?.f(Math.max(0, t)));
  const inL = Math.min(fx.enterLen ?? 0.45, len / 2), outL = Math.min(fx.leaveLen ?? 0.35, len / 2);
  if (fx.enter && t < inL) mix(ENTERS.find(m => m.id === fx.enter)?.f(clamp(t / inL, 0, 1)));
  if (fx.leave && t > len - outL) mix(ENTERS.find(m => m.id === fx.leave)?.f(clamp((len - t) / outL, 0, 1)));
  p.o = clamp(p.o, 0, 1);
  p.s = Math.max(0.01, p.s);
  return p;
}
/**
 * A block of `len` seconds cut in two at `cut`: what each half gets. Keyframes keep their moments (some lie outside a
 * half, so the glide between them stays exactly the same), it comes in only once and goes out only once.
 */
export function splitFx(fx: Fx | undefined, cut: number, len: number): [Fx, Fx] {
  const [before, after] = fx?.part || [0, 0];
  const whole = before + len + after;
  const at = before + cut;
  const part = (a: number, b: number): [number, number] => [r3(a), r3(b)];
  const a: Fx = { ...fx, part: part(before, after + len - cut) };
  const b: Fx = { ...fx, part: part(at, after) };
  if (at <= whole - Math.min(fx?.leaveLen ?? 0.35, whole / 2)) { delete a.leave; delete a.leaveLen; }
  if (at >= Math.min(fx?.enterLen ?? 0.45, whole / 2)) { delete b.enter; delete b.enterLen; }
  delete a.fadeOut;
  delete b.fadeIn;
  if (fx?.keys?.length) {
    const next = fx.keys.findIndex(k => k.t > cut);
    a.keys = next < 0 ? fx.keys : fx.keys.slice(0, next + 1);
    b.keys = (next < 0 ? fx.keys.slice(-1) : fx.keys.slice(Math.max(0, next - 1))).map(k => ({ ...k, t: r3(k.t - cut) }));
  }
  if (fx?.still) { a.still = r3(cut); b.still = r3(len - cut); }
  return [a, b];
}
export const moves = (fx?: Fx | null) => !!fx && !!(fx.keys?.length || fx.move || fx.loop || fx.enter || fx.leave || fx.rotate || fx.pulse?.length);
