/**
 * Film-title effects for what lies on a Reel (texts, name captions, credits, stickers, cards): drawn picture by picture on
 * a canvas, letter by letter. The preview and the made video use this same drawing, so they always look alike.
 *
 * After it has come in (and before it goes out) a text stands still, except for a glint now and then: `busyParts` says when
 * something moves, so the video only needs new pictures there.
 */
import type { Layer } from './reelTimeline';

export type CineFor = 'text' | 'name' | 'credits' | 'sticker' | 'card';
interface Mat { face: string[]; edge: string; depth: number; line?: string; lineW?: number; glow: string; hot: string; font: string; caps?: boolean; spacing?: number }
export interface CineStyle { id: string; label: string; for: CineFor; /** seconds to come in (all sparks gone) and to go out */ in: number; out: number; mat: Mat }

const GOLD = ['#fffbe0', '#ffdf70', '#d2901a', '#8a5204', '#ffe08a', '#f6b62e'], CHROME = ['#ffffff', '#cfd8e3', '#7d8a9b', '#3d4754', '#eef3f9', '#aab6c4'];
const mat = (face: string[], edge: string, glow: string, hot: string, font: string, more: Partial<Mat> = {}): Mat => ({ face, edge, depth: 0.09, line: '#0a0600', lineW: 0.05, glow, hot, font, caps: true, ...more });
export const CINE: CineStyle[] = [
  { id: 'slam', label: 'Mass slam', for: 'text', in: 1.5, out: 0.35, mat: mat(GOLD, '#5a3300', '#ffb938', '#fff1c2', 'anton') },
  { id: 'sweep', label: 'Golden light', for: 'text', in: 1.6, out: 0.45, mat: mat(GOLD, '#4a2a00', '#ffc553', '#fff6d8', 'cinzel', { depth: 0.06 }) },
  { id: 'cards', label: 'Card flip', for: 'text', in: 1.4, out: 0.4, mat: mat(GOLD, '#3b2300', '#ffcf66', '#ffffff', 'abril', { depth: 0.06, caps: false }) },
  { id: 'glitch', label: 'Glitch', for: 'text', in: 1.1, out: 0.3, mat: mat(CHROME, '#10151c', '#7fe9ff', '#ffffff', 'oswald', { depth: 0.05 }) },
  { id: 'dark', label: 'Out of the dark', for: 'text', in: 1.6, out: 0.5, mat: mat(['#ffffff', '#dfe5e2', '#9aa7a1', '#5c6863', '#e7eeea', '#b9c5bf'], '#0b0f0d', '#b9ffe0', '#eafff6', 'creepster', { depth: 0.05, caps: false }) },
  { id: 'soft', label: 'Soft lights', for: 'text', in: 1.6, out: 0.5, mat: mat(['#fffaf5', '#ffe3d6', '#f3b4a2', '#c9776a', '#ffe9df', '#f7c6b4'], '#5b2a2a', '#ffb7a0', '#fff3ea', 'playfair', { depth: 0.035, caps: false }) },
  { id: 'holo', label: 'Hologram', for: 'text', in: 1.2, out: 0.35, mat: mat(['#f2ffff', '#b7f7ff', '#5fe3f7', '#1ba7c4', '#c9fbff', '#7bebfb'], '#04323d', '#37e6ff', '#eaffff', 'russo', { depth: 0.045 }) },
  { id: 'comic', label: 'Comic punch', for: 'text', in: 1.3, out: 0.35, mat: mat(['#fffde0', '#ffe94a', '#ffd000', '#ffb000', '#ffe45c', '#ffc400'], '#1436a8', '#ffffff', '#ffffff', 'bungee', { depth: 0.13, line: '#0b1f66', lineW: 0.1 }) },
  { id: 'neon', label: 'Neon sign', for: 'text', in: 1.3, out: 0.4, mat: mat(['#ffffff', '#f6fbff', '#e8f6ff', '#d9f0ff', '#ffffff', '#eef9ff'], '#0b2a55', '#3aa0ff', '#ffffff', 'righteous', { depth: 0, line: '#2f8dff', lineW: 0.07 }) },
  { id: 'focus', label: 'Cinema focus', for: 'text', in: 1.6, out: 0.5, mat: mat(['#ffffff', '#fbfbf8', '#e9e8e2', '#cfcdc4', '#ffffff', '#ecebe5'], '#000000', '#ffd9a0', '#fff4e0', 'bebas', { depth: 0.02, spacing: 0.05 }) },
  { id: 'plate', label: 'Gold name plate', for: 'name', in: 1.5, out: 0.4, mat: mat(GOLD, '#2e1a00', '#ffc553', '#fff6d8', 'oswald', { depth: 0.03 }) },
  { id: 'king', label: 'King card', for: 'name', in: 1.5, out: 0.4, mat: mat(['#ffffff', '#fbfbf8', '#e9e8e2', '#cfcdc4', '#ffffff', '#ecebe5'], '#000000', '#ffcf66', '#ffffff', 'oswald', { depth: 0.03 }) },
  { id: 'roll', label: 'Gold credits', for: 'credits', in: 0, out: 0, mat: mat(GOLD, '#2e1a00', '#ffc553', '#fff6d8', 'cinzel', { depth: 0.02, caps: false }) },
  { id: 'burst', label: 'Shock wave', for: 'sticker', in: 1, out: 0, mat: mat(GOLD, '#000000', '#ffc553', '#ffffff', 'anton') },
  { id: 'light', label: 'Light sweep', for: 'card', in: 1.5, out: 0, mat: mat(GOLD, '#000000', '#ffd98a', '#ffffff', 'anton') },
];
export const cineOf = (id?: string) => CINE.find(c => c.id === id);

/* ───────────── small helpers ───────────── */

const clamp = (n: number, a = 0, b = 1) => Math.min(b, Math.max(a, n));
/** 0 → 1 while t goes from a to b */
const go = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const out3 = (p: number) => 1 - (1 - p) ** 3;
const out5 = (p: number) => 1 - (1 - p) ** 5;
const in3 = (p: number) => p ** 3;
const back = (p: number) => 1 + 2.6 * (p - 1) ** 3 + 1.6 * (p - 1) ** 2;
const TAU = Math.PI * 2;
/** the same "random" number every time (the preview and the video must agree) */
const rnd = (n: number, s = 1) => { const x = Math.sin(n * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); };
const rgba = (hex: string, a: number) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${clamp(a).toFixed(3)})`;
const shade = (hex: string, k: number) => `#${[1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16); return Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)).toString(16).padStart(2, '0'); }).join('')}`;
type G = CanvasRenderingContext2D;
const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };

/** a CSS font of the app → the name a canvas understands */
const families = new Map<string, string>();
const family = (id: string) => {
  let f = families.get(id);
  if (!f) {
    const of = (x: string) => [document.body, document.documentElement].map(e => getComputedStyle(e).getPropertyValue(`--font-${x}`).trim()).find(Boolean);
    f = [of(id), of('tamil'), '"Nirmala UI"', '"Segoe UI Emoji"', 'sans-serif'].filter(Boolean).join(', ');
    if (of(id)) families.set(id, f);
  }
  return f;
};
const weight = (id: string) => (id === 'poppins' ? 800 : ['cinzel', 'playfair', 'oswald'].includes(id) ? 700 : 400);

/* ───────────── the letters ───────────── */

interface Glyph { x: number; y: number; w: number; /** its size */ fs: number; line: number; back: HTMLCanvasElement; face: HTMLCanvasElement; soft: HTMLCanvasElement; pad: number; top: number; plain: string; emoji: boolean }
interface Words { glyphs: Glyph[]; lines: Array<{ l: number; r: number; y: number; fs: number; /** its letters */ from: number; to: number }>; l: number; r: number; t: number; b: number; fs: number; m: Mat; k: number }
export interface Frame { w: number; h: number }
type Item = Pick<Layer, 'text' | 'textSize' | 'style' | 'box' | 'cine' | 'fx'>;

const matOf = (l: Item, s: CineStyle): Mat => {
  const c = l.style?.color, font = l.style?.font || s.mat.font, caps = l.style?.caps ?? s.mat.caps;
  if (!c || !/^#[0-9a-f]{6}$/i.test(c)) return { ...s.mat, font, caps };
  return { ...s.mat, font, caps, face: [shade(c, 0.75), shade(c, 0.25), c, shade(c, -0.4), shade(c, 0.45), c], edge: shade(c, -0.72), glow: c, hot: shade(c, 0.8) };
};
const seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
const letters = (t: string) => (seg ? [...seg.segment(t)].map(x => x.segment) : [...t]);
const wordsOf = new Map<string, Words>();
let probe: G | null = null;

/** The text laid out in its box and every letter drawn once. `k` = how big it's drawn (1 = the video's own size). */
function layout(l: Item, size: Frame, k: number): Words | null {
  const s = cineOf(l.cine);
  const raw = (l.text || '').trim();
  if (!s || !raw) return null;
  const m = matOf(l, s);
  const key = JSON.stringify([raw, l.textSize, l.style, l.box, l.cine, size.w, size.h, k.toFixed(3), family(m.font), ready.size]);
  const have = wordsOf.get(key);
  if (have) return have;
  const g = (probe ||= canvas(4, 4).getContext('2d')!);
  const name = s.for === 'name', credits = s.for === 'credits';
  const wide = Math.min(size.w * 0.88, l.box.w * size.w) - (name ? size.w * 0.09 : 0);
  const high = l.box.h * size.h * (credits ? 1 : name ? 0.95 : 1.25);
  const fontAt = (fs: number, row: number) => (name && row > 0 ? `600 ${fs}px ${family('poppins')}` : `${weight(m.font)} ${fs}px ${family(credits && row > 0 ? 'poppins' : m.font)}`);
  const text = m.caps && !name ? raw.toUpperCase() : raw;
  let fs = (l.textSize || 84) * (name ? 1.15 : credits ? 1 : 1.42) * (size.w / 1080);
  type Row = { t: string; fs: number; row: number };
  let rows: Row[] = [];
  const space = (row: number) => (row && name ? 0.02 : m.spacing || 0);
  const width = (t: string, f: number, row: number) => { g.font = fontAt(f, row); return g.measureText(t).width + letters(t).length * space(row) * f; };
  for (let tries = 0; tries < 24; tries++) {
    rows = [];
    let start = true;
    text.split('\n').forEach((p, pi) => {
      // credits: the film's name (first of its block) in gold, the rest smaller
      const row = name ? (pi ? 1 : 0) : credits ? (start ? 0 : 1) : 0;
      start = !p.trim();
      const f = name && pi ? fs * 0.6 : credits && row ? fs * 0.82 : fs;
      const t = name && !pi && m.caps ? p.toUpperCase() : p;
      let line = '';
      for (const w of t.split(/\s+/)) { const next = line ? `${line} ${w}` : w; if (line && width(next, f, row) > wide) { rows.push({ t: line, fs: f, row }); line = w; } else line = next; }
      rows.push({ t: line, fs: f, row });
    });
    const fits = rows.every(r => width(r.t, r.fs, r.row) <= wide) && rows.reduce((a, r) => a + r.fs * 1.24, 0) <= high;
    // three lines or more: smaller, so a long line doesn't fill the screen
    if (fits && (name || credits || rows.length <= 3 || tries > 8)) break;
    fs *= 0.94;
  }
  const total = rows.reduce((a, r) => a + r.fs * 1.24, 0);
  const align = name ? 'left' : l.style?.align || 'center';
  const x0 = name ? l.box.x * size.w + size.w * 0.09 : size.w * 0.06, x1 = name ? x0 + wide : size.w * 0.94;
  let y = (l.box.y + l.box.h / 2) * size.h - total / 2;
  const glyphs: Glyph[] = [];
  const lines: Words['lines'] = [];
  rows.forEach((r, n) => {
    const w = width(r.t, r.fs, r.row);
    const left = align === 'left' ? x0 : align === 'right' ? x1 - w : (x0 + x1 - w) / 2;
    const base = y + r.fs * 0.98;
    g.font = fontAt(r.fs, r.row);
    const from = glyphs.length;
    let before = '';
    letters(r.t).forEach((ch, i) => {
      const at = left + g.measureText(before).width + i * space(r.row) * r.fs;
      before += ch;
      if (!ch.trim()) return;
      const cw = g.measureText(ch).width;
      glyphs.push({ ...sprite(ch, fontAt(r.fs, r.row), r.fs, cw, (name || credits) && r.row ? { ...m, face: Array(6).fill(s.id === 'king' ? '#ffd98a' : '#ffffff'), depth: 0, lineW: 0.03 } : m, k), x: at + cw / 2, y: base - r.fs * 0.36, w: cw, fs: r.fs, line: n, plain: ch });
    });
    lines.push({ l: left, r: left + w, y: base - r.fs * 0.36, fs: r.fs, from, to: glyphs.length });
    y += r.fs * 1.24;
  });
  const all: Words = { glyphs, lines, l: Math.min(...lines.map(x => x.l)), r: Math.max(...lines.map(x => x.r)), t: (l.box.y + l.box.h / 2) * size.h - total / 2, b: (l.box.y + l.box.h / 2) * size.h + total / 2, fs, m, k };
  if (wordsOf.size > 60) wordsOf.delete(wordsOf.keys().next().value!);
  wordsOf.set(key, all);
  return all;
}

/** One letter: its sides, its metal face, and a blurred copy (for light, speed and mist). */
function sprite(ch: string, font: string, fs: number, w: number, m: Mat, k: number) {
  const emoji = /\p{Extended_Pictographic}/u.test(ch);
  const pad = fs * 0.55, W = (w + pad * 2) * k, H = fs * 2.1 * k, base = fs * 1.36;
  const make = (paint: (g: G) => void) => { const c = canvas(W, H), g = c.getContext('2d')!; g.scale(k, k); g.font = font; g.lineJoin = 'round'; paint(g); return c; };
  const face = make(g => {
    const f = g.createLinearGradient(0, base - fs * 0.8, 0, base + fs * 0.08);
    // polished metal: light, a dark horizon, light again
    [0, 0.3, 0.5, 0.56, 0.62, 1].forEach((p, i) => f.addColorStop(p, m.face[i]));
    g.fillStyle = emoji ? '#fff' : f;
    g.fillText(ch, pad, base);
    if (!emoji && m.depth > 0) { g.strokeStyle = rgba(m.hot, 0.55); g.lineWidth = Math.max(0.6, fs * 0.012); g.strokeText(ch, pad, base); }
  });
  const sides = make(g => {
    if (emoji) return;
    const d = Math.round(fs * m.depth);
    if (m.lineW) { g.strokeStyle = m.line!; g.lineWidth = fs * m.lineW * 2; for (let i = d; i >= 0; i -= Math.max(1, d)) g.strokeText(ch, pad + i * 0.25, base + i); }
    for (let i = d; i > 0; i--) { g.fillStyle = shade(m.edge, 0.22 * (1 - i / d)); g.fillText(ch, pad + i * 0.25, base + i); }
  });
  const soft = make(g => {
    g.shadowColor = m.glow; g.shadowBlur = fs * 0.3 * k; g.shadowOffsetX = 4000 * k;
    g.fillStyle = '#fff';
    for (let i = 0; i < 2; i++) g.fillText(ch, pad - 4000, base);
  });
  return { back: sides, face, soft, pad, top: base - fs * 0.36, emoji };
}

/* ───────────── light, sparks, smoke ───────────── */

/** light from a point: a soft ball */
function ball(g: G, x: number, y: number, r: number, c: string, a: number) {
  if (a <= 0.004 || r <= 0) return;
  const f = g.createRadialGradient(x, y, 0, x, y, r);
  f.addColorStop(0, rgba(c, a)); f.addColorStop(0.35, rgba(c, a * 0.42)); f.addColorStop(1, rgba(c, 0));
  g.fillStyle = f; g.fillRect(x - r, y - r, r * 2, r * 2);
}
/** the long flat streak of a cinema lens */
function streak(g: G, x: number, y: number, w: number, h: number, c: string, a: number) {
  if (a <= 0.004) return;
  g.save(); g.translate(x, y); g.scale(1, h / w); ball(g, 0, 0, w, c, a); g.restore();
  g.save(); g.translate(x, y); g.scale(1, h / w / 3); ball(g, 0, 0, w * 0.6, '#ffffff', a); g.restore();
}
/** sparks thrown from a point: they fly, fall and burn out in `life` seconds */
function sparks(g: G, x: number, y: number, t: number, n: number, o: { c: string; hot: string; speed: number; life: number; seed: number; up?: number; size: number; fall?: number; from?: number; to?: number }) {
  if (t < 0) return;
  g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const life = o.life * (0.45 + 0.55 * rnd(i, o.seed + 1));
    if (t >= life) continue;
    const p = t / life;
    const a = (o.from ?? 0) + ((o.to ?? TAU) - (o.from ?? 0)) * rnd(i, o.seed);
    const v = o.speed * (0.25 + 0.75 * rnd(i, o.seed + 2));
    const at = (q: number): [number, number] => { const d = v * (1 - (1 - q) ** 2.4); return [x + Math.cos(a) * d, y + Math.sin(a) * d - (o.up || 0) * q + (o.fall ?? 0.35) * o.speed * q * q]; };
    const [x1, y1] = at(p), [x0, y0] = at(Math.max(0, p - 0.055));
    const w = o.size * (0.5 + rnd(i, o.seed + 3)) * (1 - p * 0.7);
    g.strokeStyle = rgba(rnd(i, o.seed + 4) > 0.55 ? o.hot : o.c, (1 - p) ** 0.8);
    g.lineWidth = w;
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1 + 0.01, y1); g.stroke();
  }
}
function ring(g: G, x: number, y: number, r: number, w: number, c: string, a: number, flat = 0.36) {
  if (a <= 0.004 || r <= 0) return;
  g.save(); g.translate(x, y); g.scale(1, flat);
  g.beginPath(); g.arc(0, 0, r, 0, TAU); g.strokeStyle = rgba(c, a * 0.35); g.lineWidth = w * 3; g.stroke(); g.strokeStyle = rgba(c, a); g.lineWidth = w; g.stroke();
  g.restore();
}
function rays(g: G, x: number, y: number, r: number, turn: number, c: string, a: number, n = 14) {
  if (a <= 0.004) return;
  const f = g.createRadialGradient(x, y, r * 0.12, x, y, r);
  f.addColorStop(0, rgba(c, a)); f.addColorStop(1, rgba(c, 0));
  g.fillStyle = f;
  for (let i = 0; i < n; i++) { const b = turn + (i / n) * TAU, w = (TAU / n) * (0.18 + 0.2 * rnd(i, 9)); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b - w) * r, y + Math.sin(b - w) * r); g.lineTo(x + Math.cos(b + w) * r, y + Math.sin(b + w) * r); g.fill(); }
}
function smoke(g: G, l: number, r: number, y: number, h: number, t: number, a: number, c: string, seed: number) {
  if (a <= 0.004) return;
  const n = 16;
  for (let i = 0; i < n; i++) ball(g, l + (r - l) * ((i + rnd(i, seed)) / n) + Math.sin(t * 1.4 + i) * h * 0.4 + t * h * 0.25 * (rnd(i, seed + 1) - 0.3), y + (rnd(i, seed + 2) - 0.5) * h * 0.9 - t * h * 0.22, h * (0.55 + 0.75 * rnd(i, seed + 3)) * (0.8 + t * 0.4), c, a * (0.35 + 0.65 * rnd(i, seed + 4)));
}

/* ───────────── how the letters move ───────────── */

interface Pose { x?: number; y?: number; sx?: number; sy?: number; r?: number; a?: number; /** 0 sharp … 1 only light */ soft?: number; /** light around it */ glow?: number }
const work = { a: null as HTMLCanvasElement | null, b: null as HTMLCanvasElement | null };
const sheet = (which: 'a' | 'b', w: number, h: number) => { let c = work[which]; if (!c || c.width !== w || c.height !== h) c = work[which] = canvas(w, h); const g = c.getContext('2d')!; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.filter = 'none'; g.clearRect(0, 0, w, h); return g; };

function letter(g: G, q: Glyph, p: Pose, which: 'back' | 'face' | 'soft', a: number) {
  if (a <= 0.004) return;
  const s = q[which];
  g.save();
  g.globalAlpha = clamp(a);
  g.translate(q.x + (p.x || 0), q.y + (p.y || 0));
  if (p.r) g.rotate(p.r);
  g.scale(p.sx ?? 1, p.sy ?? p.sx ?? 1);
  g.drawImage(s, -q.w / 2 - q.pad, -q.top, q.w + q.pad * 2, (q.w + q.pad * 2) * (s.height / s.width));
  g.restore();
}
/** All letters at their places: light behind, sides, then the faces. */
function lettersAt(g: G, W: Words, pose: (q: Glyph, i: number) => Pose) {
  const list = W.glyphs.map((q, i) => [q, pose(q, i)] as const);
  g.save(); g.globalCompositeOperation = 'lighter';
  for (const [q, p] of list) letter(g, q, p, 'soft', (p.a ?? 1) * clamp((p.soft ? p.soft * 0.9 : 0) + (p.glow ?? 0)));
  g.restore();
  for (const [q, p] of list) letter(g, q, p, 'back', (p.a ?? 1) * (1 - (p.soft || 0)));
  for (const [q, p] of list) letter(g, q, p, 'face', (p.a ?? 1) * (1 - (p.soft || 0) ** 2));
}
/** a band of light running over the letters only */
function glint(g: G, W: Words, p: number, hot: string, wide = 0.9) {
  if (p <= 0 || p >= 1) return;
  const lean = (W.b - W.t) * 0.175, w = W.fs * wide, x = W.l - lean - w * 2 + (W.r - W.l + 2 * lean + w * 4) * p;
  g.save(); g.globalCompositeOperation = 'source-atop';
  g.transform(1, 0, -0.35, 1, ((W.t + W.b) / 2) * 0.35, 0);
  const f = g.createLinearGradient(x - w, 0, x + w, 0);
  f.addColorStop(0, rgba(hot, 0)); f.addColorStop(0.42, rgba(hot, 0.35)); f.addColorStop(0.5, 'rgba(255,255,255,0.95)'); f.addColorStop(0.58, rgba(hot, 0.35)); f.addColorStop(1, rgba(hot, 0));
  g.fillStyle = f; g.fillRect(x - w, W.t - W.fs, w * 2, W.b - W.t + W.fs * 2);
  g.restore();
}

/* ───────────── one picture of an effect ───────────── */

/** When it comes in, glints and goes out (seconds). It stands still in between. */
function times(s: CineStyle, len: number) {
  if (s.for === 'sticker' || s.for === 'card') return { inn: Math.min(s.in, len), out: 0, mid: null };
  if (s.for === 'credits') return { inn: 0, out: 0, mid: len > 3 ? len * 0.42 : null };
  const inn = Math.min(s.in, len * 0.6), out = Math.min(s.out, len * 0.2);
  const rest = len - inn - out;
  const mid = (s.for === 'text' || s.for === 'name') && rest > 2 ? inn + rest / 2 - 0.4 : null;
  return { inn, out, mid };
}
export const GLINT = 0.8;
/** The parts of `len` seconds in which the picture changes. */
export function busyParts(id: string, len: number): Array<[number, number]> {
  const s = cineOf(id);
  if (!s) return [];
  const { inn, out, mid } = times(s, len);
  return [...(inn ? [[0, inn] as [number, number]] : []), ...(mid !== null ? [[mid, mid + GLINT] as [number, number]] : []), ...(out ? [[len - out, len] as [number, number]] : [])];
}

/** How far above and below its box an effect reaches: the piece of the frame that has to be drawn (0–1). */
export function cineArea(l: Item, size: Frame): { top: number; bottom: number } {
  const s = cineOf(l.cine);
  if (!s || s.for === 'card' || s.for === 'credits') return { top: 0, bottom: 1 };
  if (s.for === 'sticker') { const r = Math.max(l.box.w * size.w, l.box.h * size.h) * 1.35, c = (l.box.y + l.box.h / 2) * size.h; return { top: clamp((c - r) / size.h), bottom: clamp((c + r) / size.h) }; }
  const more = Math.max(170, (l.textSize || 84) * 2.3) * (size.w / 1080), c = (l.box.y + l.box.h / 2) * size.h, half = (l.box.h * size.h) / 2 + more;
  return { top: clamp((c - half) / size.h), bottom: clamp((c + half) / size.h) };
}
/** Where the words are (0–1 of the frame), for the frame around a selected text. */
export function cineBounds(l: Item, size: Frame) {
  const W = layout(l, size, 0.25);
  return W ? { x: W.l / size.w, y: W.t / size.h, w: (W.r - W.l) / size.w, h: (W.b - W.t) / size.h } : { x: l.box.x, y: l.box.y, w: l.box.w, h: l.box.h };
}

/**
 * The picture `t` seconds after it starts (it lasts `len`), on a see-through canvas.
 * `k` = pixels per pixel of the frame, `top` = where the canvas begins in the frame (pixels of the frame).
 */
export function drawCine(c: HTMLCanvasElement, l: Item, size: Frame, t: number, len: number, k: number, top: number) {
  const s = cineOf(l.cine);
  const g = c.getContext('2d')!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, c.width, c.height);
  if (!s) return;
  const place = (x: G) => x.setTransform(k, 0, 0, k, 0, -top * k);
  place(g);
  const { inn, out, mid } = times(s, len);
  /** seconds of the coming in, at its own pace; after it: at rest */
  const a = t < inn ? (t / inn) * s.in : s.in;
  /** 0 → 1 while it leaves */
  const q = out && t > len - out ? clamp((t - (len - out)) / out) : 0;
  const shine = mid !== null && t > mid && t < mid + GLINT ? (t - mid) / GLINT : 0;
  if (s.for === 'sticker') { drawBurst(g, l, size, t, s.in); return; }
  if (s.for === 'card') { drawLight(g, size, t, s.in, l.text === 'cover'); return; }
  const W = layout(l, size, k);
  if (!W) return;
  const m = W.m, fs = W.fs, cx = (W.l + W.r) / 2, cy = (W.t + W.b) / 2, wide = W.r - W.l, n = W.glyphs.length;
  if (s.for === 'credits') { lettersAt(g, W, () => ({})); glint(g, W, shine, m.hot, 3); return; }
  if (s.for === 'name') { drawName(g, c, place, W, l, size, s, a, q, shine); return; }
  /** each letter's own moment, all of them within `span` seconds */
  const turn = (i: number, span: number) => (n > 1 ? (i / (n - 1)) * span : 0);
  const near = (x: number) => (x - W.l) / Math.max(1, wide);

  // a soft dark cloud, so the words can be read on any picture
  const veil = out3(go(a, 0, 0.5)) * (1 - q);
  if (s.id !== 'neon' || a > 0.1) {
    g.save(); g.translate(cx, cy); const r = Math.max(wide * 0.66, fs * 2), vh = (W.b - W.t) * 0.72 + fs * 0.75; g.scale(1, vh / r);
    const f = g.createRadialGradient(0, 0, 0, 0, 0, r); f.addColorStop(0, `rgba(0,0,0,${0.62 * veil})`); f.addColorStop(0.55, `rgba(0,0,0,${0.44 * veil})`); f.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = f; g.fillRect(-r, -r, r * 2, r * 2); g.restore();
  }
  const light = (fn: () => void) => { g.save(); g.globalCompositeOperation = 'lighter'; fn(); g.restore(); };
  const w = sheet('a', c.width, c.height);
  place(w);
  /** the letters are ready on their own sheet: onto the picture */
  const lay = (x = 0, y = 0, alpha = 1) => { g.save(); g.setTransform(1, 0, 0, 1, x * k, y * k); g.globalAlpha = alpha; g.drawImage(w.canvas, 0, 0); g.restore(); };
  const leaveBurst = (i: number, x: number): Pose => ({ x: (x - cx) * 0.35 * in3(q), sx: 1 + 0.7 * in3(q), a: 1 - q, soft: q, y: (rnd(i, 5) - 0.5) * fs * q });
  const leaveDust = (i: number, x: number): Pose => { const p = go(q, near(x) * 0.5, near(x) * 0.5 + 0.5); return { y: -fs * 0.6 * p * p, x: fs * 0.25 * p * (rnd(i, 6) - 0.2), a: 1 - p, soft: p, sx: 1 + 0.12 * p }; };

  if (s.id === 'slam') {
    // each letter falls out of the camera onto the picture; the last one shakes it all
    const span = Math.min(0.62, n * 0.05), last = 0.17 + span, hit = a - last;
    const shake = hit > 0 && hit < 0.35 ? (1 - hit / 0.35) ** 2 * fs * 0.13 : 0;
    const sx = Math.sin(hit * 92) * shake, sy = Math.cos(hit * 77) * shake;
    light(() => {
      rays(g, cx, cy, wide * 0.8 + fs, hit * 0.5, m.glow, 0.5 * (hit > 0 ? (1 - go(hit, 0, 0.6)) : 0));
      ball(g, cx, cy, wide * 0.75, m.glow, hit > 0 ? 0.75 * (1 - go(hit, 0, 0.4)) : 0);
      ring(g, cx, cy, (wide * 0.35 + fs) * (0.3 + 1.3 * out3(go(hit, 0, 0.55))), fs * 0.1, m.hot, hit > 0 ? 0.9 * (1 - go(hit, 0, 0.55)) : 0);
    });
    const pose = (at: number) => (gl: Glyph, i: number): Pose => { if (q) return leaveBurst(i, gl.x); const p = go(at, turn(i, span), turn(i, span) + 0.17); return p <= 0 ? { a: 0 } : { sx: 1 + 3.4 * (1 - out3(p)) - 0.07 * Math.sin(Math.PI * go(at, turn(i, span) + 0.17, turn(i, span) + 0.3)), y: -fs * 0.9 * (1 - out3(p)), r: (rnd(i, 3) - 0.5) * 0.7 * (1 - p), a: out3(p), soft: (1 - p) * 0.8, glow: 0.9 * (1 - go(at, turn(i, span) + 0.15, turn(i, span) + 0.5)) * (p >= 1 ? 1 : 0) }; };
    // where they just were, for speed
    if (a < last + 0.02 && !q) for (const d of [0.045, 0.022]) { w.save(); w.globalAlpha = 0.3; lettersAt(w, W, (gl, i) => { const p = pose(a - d)(gl, i); return go(a, turn(i, span), turn(i, span) + 0.17) < 1 ? { ...p, a: (p.a ?? 1) * 0.25 } : { a: 0 }; }); w.restore(); }
    lettersAt(w, W, pose(a));
    glint(w, W, go(a, last + 0.12, last + 0.62), m.hot);
    glint(w, W, shine, m.hot);
    lay(sx, sy);
    light(() => {
      W.glyphs.forEach((gl, i) => { const u = a - turn(i, span) - 0.15; if (u > 0) sparks(g, gl.x, gl.y + gl.fs * 0.35, u, 7, { c: m.glow, hot: m.hot, speed: fs * 1.5, life: 0.5, seed: i * 3 + 1, size: fs * 0.045, from: Math.PI * 1.05, to: TAU * 0.975, fall: 0.7 }); });
      if (hit > 0) sparks(g, cx, cy + fs * 0.2, hit, 70, { c: m.glow, hot: m.hot, speed: wide * 0.62 + fs, life: 0.7, seed: 77, size: fs * 0.05, fall: 0.25 });
      if (hit > 0) streak(g, cx, cy, wide * 0.85, fs * 0.35, m.glow, 0.9 * (1 - go(hit, 0, 0.4)));
    });
  } else if (s.id === 'sweep') {
    // a bar of light runs across and leaves golden letters and dust behind it
    const p = go(a, 0.05, 0.95), x = W.l - fs * 0.8 + (wide + fs * 1.6) * (p * p * (3 - 2 * p)), on = Math.sin(Math.PI * p) ** 0.4;
    const oq = q ? W.l - fs + (wide + fs * 2) * q : 0;
    light(() => { if (p > 0 && p < 1) { ball(g, x, cy, fs * 2.6, m.glow, 0.55 * on); } });
    lettersAt(w, W, (gl, i) => {
      if (q) { const d = clamp((oq - gl.x) / (fs * 1.1)); return { a: 1 - d, soft: d, y: -fs * 0.25 * d }; }
      const d = clamp((x - gl.x) / (fs * 1.5));
      return a >= s.in ? {} : { a: clamp(d * 3), soft: 1 - out3(d), y: fs * 0.18 * (1 - out3(d)), sx: 1 + 0.22 * (1 - out3(d)), glow: 0.8 * Math.sin(Math.PI * go(a, 0.05 + near(gl.x) * 0.9, 0.75 + near(gl.x) * 0.8)) + 0 * i };
    });
    glint(w, W, go(a, 1.0, 1.55), m.hot, 1.2);
    glint(w, W, shine, m.hot, 1.2);
    lay();
    light(() => {
      if (p > 0 && p < 1) { streak(g, x, cy, fs * 5, fs * 0.28, m.glow, 0.95 * on); g.save(); g.translate(x, cy); g.scale(0.09, 1); ball(g, 0, 0, (W.b - W.t) * 0.9 + fs, m.hot, on); g.restore(); }
      for (let i = 0; i < 46; i++) { const born = 0.08 + 0.85 * (i / 46), u = a - born; if (u > 0) sparks(g, W.l - fs * 0.5 + (wide + fs) * (() => { const z = go(born, 0.05, 0.95); return z * z * (3 - 2 * z); })(), cy + (rnd(i, 8) - 0.5) * (W.b - W.t), u, 2, { c: m.glow, hot: m.hot, speed: fs * 1.1, life: 0.6, seed: i, size: fs * 0.035, up: fs * 0.7, fall: 0 }); }
      if (q) { streak(g, oq, cy, fs * 4, fs * 0.25, m.glow, 0.9 * Math.sin(Math.PI * q)); for (let i = 0; i < 24; i++) { const u = (q - i / 26) * s.out; if (u > 0) sparks(g, W.l + wide * (i / 24), cy, u, 2, { c: m.glow, hot: m.hot, speed: fs, life: 0.25, seed: i + 50, size: fs * 0.03, up: fs * 0.5, fall: 0 }); } }
    });
  } else if (s.id === 'cards') {
    // every letter is dealt as a playing card that turns round
    const span = Math.min(0.55, n * 0.045);
    const p = (i: number) => go(a, turn(i, span), turn(i, span) + 0.5);
    lettersAt(w, W, (gl, i) => { if (q) { const d = go(q, near(gl.x) * 0.4, near(gl.x) * 0.4 + 0.6); return { sx: Math.max(0.02, Math.cos((d * Math.PI) / 2)), sy: 1, a: 1 - d * d, y: fs * 0.3 * d * d }; } const d = p(i); return d < 0.5 ? { a: 0 } : { sx: Math.max(0.02, Math.sin((d - 0.5) * Math.PI)), sy: 1, glow: 0.6 * (d < 1 ? 1 : 1 - go(a, turn(i, span) + 0.5, turn(i, span) + 0.75)) }; });
    glint(w, W, go(a, 0.85, 1.35), m.hot);
    glint(w, W, shine, m.hot);
    if (!q) W.glyphs.forEach((gl, i) => {
      const d = p(i);
      if (d <= 0 || d >= 0.5) return;
      const cw = Math.max(gl.w * 1.1, gl.fs * 0.55), ch = gl.fs * 1.12, fly = 1 - out3(d * 2);
      w.save();
      w.translate(gl.x + fly * (size.w * 0.5 - gl.x) * 0.5, gl.y + fly * fs * 3); w.rotate(fly * 2.2 * (rnd(i, 2) - 0.5)); w.scale(Math.max(0.03, Math.cos(d * Math.PI)), 1);
      w.globalAlpha = clamp(d * 8);
      w.beginPath(); w.roundRect(-cw / 2, -ch / 2, cw, ch, gl.fs * 0.09); w.fillStyle = '#12100c'; w.fill(); w.strokeStyle = '#f0c25a'; w.lineWidth = gl.fs * 0.035; w.stroke();
      w.fillStyle = '#f0c25a'; w.font = `${gl.fs * 0.42}px serif`; w.textAlign = 'center'; w.fillText('♠♥♦♣'[i % 4], 0, gl.fs * 0.15);
      w.restore();
    });
    lay();
    light(() => W.glyphs.forEach((gl, i) => { const u = a - turn(i, span) - 0.27; if (u > 0) sparks(g, gl.x, gl.y, u, 6, { c: m.glow, hot: m.hot, speed: fs * 1.1, life: 0.5, seed: i + 20, size: fs * 0.035, fall: 0.4 }); }));
  } else if (s.id === 'glitch') {
    // a broken signal that locks on
    const noise = q ? q : (1 - go(a, 0.25, 0.75)) * (a < s.in ? 1 : 0), step = Math.floor((q ? 40 + q * 9 : a * 24));
    const kick = !q && a > 0.8 && a < 0.92 ? 0.35 : 0, bad = Math.max(noise, kick), sh = shine > 0.35 && shine < 0.6 ? 0.3 : 0, z = Math.max(bad, sh);
    lettersAt(w, W, (gl, i) => { const seen = q ? 1 : rnd(i, 4) * 0.5; return { a: a >= s.in && !q ? 1 : a < seen ? 0 : bad > 0.15 && rnd(i, step) < bad * 0.35 ? 0 : 1, glow: 0.25 * z }; });
    if (z > 0.02) {
      const src = w.canvas, off = fs * 0.16 * z;
      // red and blue slip apart
      const tint = (col: string, dx: number) => { const b = sheet('b', c.width, c.height); b.drawImage(src, 0, 0); b.globalCompositeOperation = 'source-in'; b.fillStyle = col; b.fillRect(0, 0, c.width, c.height); g.save(); g.globalCompositeOperation = 'lighter'; g.setTransform(1, 0, 0, 1, dx * k, 0); g.globalAlpha = 0.85; g.drawImage(b.canvas, 0, 0); g.restore(); };
      tint('#ff2d55', -off); tint('#22e6ff', off);
      // strips of the picture jump sideways
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
      const rows = 14, y0 = Math.max(0, (W.t - fs * 0.3 - top) * k), h = ((W.b - W.t + fs * 0.6) * k) / rows;
      const flat = q ? Math.max(0.03, 1 - q * 1.15) : 1, mid0 = (cy - top) * k;
      for (let i = 0; i < rows; i++) { const y = y0 + i * h; if (y + h > c.height) break; const jump = rnd(i, step + 7) < z * 0.8 ? (rnd(i, step + 11) - 0.5) * fs * 2.4 * z * k : 0; g.drawImage(src, 0, y, c.width, h, jump, mid0 + (y - mid0) * flat, c.width, h * flat + 0.6); }
      g.restore();
      for (let i = 0; i < 9; i++) if (rnd(i, step + 3) < z * 0.75) { g.fillStyle = rgba(['#22e6ff', '#ffffff', '#ff2d55'][i % 3], 0.75 * z); g.fillRect(W.l + rnd(i, step + 1) * wide - fs * 0.4, W.t + rnd(i, step + 2) * (W.b - W.t), fs * (0.3 + 1.8 * rnd(i, step + 5)), fs * 0.05 * (1 + 2 * rnd(i, step))); }
      if (q > 0.55) light(() => streak(g, cx, cy, wide * 0.7 * (1.5 - q), fs * 0.12, '#dffbff', 1));
    } else { glint(w, W, shine, m.hot); lay(); }
  } else if (s.id === 'dark') {
    // it comes out of cold smoke, never quite still, then stares
    light(() => smoke(g, W.l - fs, W.r + fs, cy, fs * 1.5 + (W.b - W.t) * 0.3, a, 0.34 * Math.sin(Math.PI * go(a, 0, s.in)) ** 0.8, '#8fb5a6', 3));
    lettersAt(w, W, (gl, i) => { if (q) return leaveDust(i, gl.x); const d = go(a, rnd(i, 1) * 0.55, rnd(i, 1) * 0.55 + 0.7), tr = 1 - go(a, 0.5, 1.5); return { a: d, soft: 1 - out3(d), sy: 1 + 0.55 * (1 - out3(d)), sx: 1, y: -fs * 0.12 * (1 - d) + tr * (rnd(i, Math.floor(a * 18)) - 0.5) * fs * 0.06, x: tr * (rnd(i, Math.floor(a * 18) + 9) - 0.5) * fs * 0.06, glow: a < s.in ? 0.55 * (1 - go(a, 1.1, s.in)) * (rnd(1, Math.floor(a * 14)) > 0.3 ? 1 : 0.2) : 0 }; });
    if (shine) { w.save(); w.globalCompositeOperation = 'source-atop'; w.fillStyle = `rgba(0,0,0,${0.75 * (rnd(3, Math.floor(shine * 9)) > 0.45 ? 1 : 0) * Math.sin(Math.PI * shine)})`; w.fillRect(0, W.t - fs * 2, size.w, W.b - W.t + fs * 4); w.restore(); }
    lay();
    light(() => smoke(g, W.l - fs, W.r + fs, W.b - fs * 0.1, fs * 0.8, a + 2, 0.22 * Math.sin(Math.PI * go(a, 0.1, s.in)), '#cfe8de', 8));
  } else if (s.id === 'soft') {
    // warm lights drift in, the letters rise out of them
    light(() => { for (let i = 0; i < 22; i++) { const b = Math.sin(Math.PI * go(a, 0.03 * i * 0.6, 0.9 + 0.03 * i)); const r = fs * (0.12 + 0.42 * rnd(i, 3)); const x = W.l - fs * 0.6 + (wide + fs * 1.2) * rnd(i, 1), y = cy + (rnd(i, 2) - 0.5) * (W.b - W.t + fs * 1.8) - a * fs * 0.35; if (b > 0.01) { ball(g, x, y, r * 1.6, m.glow, 0.4 * b); g.beginPath(); g.arc(x, y, r * 0.62, 0, TAU); g.fillStyle = rgba(m.hot, 0.13 * b); g.fill(); } } });
    lettersAt(w, W, (gl, i) => { if (q) return leaveDust(i, gl.x); const d = go(a, turn(i, 0.6), turn(i, 0.6) + 0.65), e = out5(d); return { a: d, soft: (1 - e) * 0.95, y: fs * 0.5 * (1 - e), r: (rnd(i, 4) - 0.5) * 0.5 * (1 - e), sx: 0.82 + 0.18 * e, glow: a < s.in ? 0.5 * Math.sin(Math.PI * go(a, turn(i, 0.6), s.in)) : 0 }; });
    glint(w, W, go(a, 1.0, 1.58), m.hot, 1.6);
    glint(w, W, shine, m.hot, 1.6);
    lay();
  } else if (s.id === 'holo') {
    // a projector beam builds it up out of scan lines and code
    const p = go(a, 0.08, 0.75), y = W.t - fs * 0.25 + (W.b - W.t + fs * 0.5) * out3(p), fl = a < s.in ? 0.72 + 0.28 * rnd(2, Math.floor(a * 26)) : 1;
    lettersAt(w, W, (gl, i) => { if (q) { const d = go(q, rnd(i, 3) * 0.5, rnd(i, 3) * 0.5 + 0.5); return { sy: Math.max(0.02, 1 - d), sx: 1 + d * 0.5, a: 1 - d * 0.7, soft: d * 0.7 }; } return { glow: a < s.in ? 0.75 * (1 - go(a, 0.75, s.in)) : 0 }; });
    if (p < 1) { w.save(); w.globalCompositeOperation = 'destination-out'; w.fillRect(0, y, size.w, W.b - y + fs * 2); w.restore(); }
    const lines = q ? 0.4 : a < s.in ? 0.6 * (1 - go(a, 0.7, s.in)) : 0;
    if (lines > 0.01) { w.save(); w.globalCompositeOperation = 'destination-out'; w.fillStyle = `rgba(0,0,0,${lines})`; const h = Math.max(2, fs * 0.045); for (let yy = W.t - fs * 0.5 + ((a * 90) % (h * 2)); yy < W.b + fs * 0.5; yy += h * 2) w.fillRect(0, yy, size.w, h); w.restore(); }
    glint(w, W, shine, m.hot);
    light(() => { if (p > 0 && p < 1) { const f = g.createLinearGradient(0, y, 0, W.b + fs * 2); f.addColorStop(0, rgba(m.glow, 0.42)); f.addColorStop(1, rgba(m.glow, 0)); g.fillStyle = f; g.beginPath(); g.moveTo(cx - fs * 0.2, W.b + fs * 2); g.lineTo(W.l - fs * 0.3, y); g.lineTo(W.r + fs * 0.3, y); g.lineTo(cx + fs * 0.2, W.b + fs * 2); g.fill(); } });
    lay(0, 0, fl);
    light(() => {
      if (p > 0 && p < 1) { streak(g, cx, y, wide * 0.62, fs * 0.12, m.glow, 1); g.font = `700 ${fs * 0.24}px monospace`; for (let i = 0; i < 26; i++) { g.fillStyle = rgba(m.glow, 0.8 * rnd(i, Math.floor(a * 20))); g.fillText('01<>#/[]+='[Math.floor(rnd(i, Math.floor(a * 20) + 1) * 10)], W.l + wide * rnd(i, 1), y + fs * 0.9 * rnd(i, 2)); } }
      if (a > 0.7 && a < s.in) ring(g, cx, W.b + fs * 0.35, wide * 0.5 * out3(go(a, 0.7, s.in)), fs * 0.05, m.glow, 1 - go(a, 0.7, s.in), 0.14);
    });
  } else if (s.id === 'comic') {
    // the letters jump up one after the other, a star burst behind them
    const span = Math.min(0.5, n * 0.045), pop = back(go(a, 0, 0.3)) * (1 - in3(q)), fade = a < s.in ? 1 - go(a, 0.7, s.in) : 0;
    if (pop > 0.01 && (fade > 0.01)) { g.save(); g.translate(cx, cy); g.scale(pop, pop); g.rotate(-0.06); g.globalAlpha = fade; g.beginPath(); const pts = 26; for (let i = 0; i <= pts * 2; i++) { const r = i % 2 ? 0.8 : 1.06 + 0.16 * rnd(i % (pts * 2), 5), an = (i / (pts * 2)) * TAU; g.lineTo(Math.cos(an) * r * (wide * 0.58 + fs * 0.4), Math.sin(an) * r * ((W.b - W.t) * 0.62 + fs * 0.42)); } g.closePath(); g.fillStyle = '#ff3d7f'; g.fill(); g.lineWidth = fs * 0.09; g.strokeStyle = '#ffffff'; g.stroke(); g.restore(); }
    lettersAt(w, W, (gl, i) => { if (q) return { sx: 1 - in3(q), r: q * (rnd(i, 3) - 0.5) * 2, a: 1 - in3(q), y: -fs * 0.7 * Math.sin(q * Math.PI * 0.7) }; const u = a - turn(i, span), d = go(u, 0, 0.32); if (d <= 0) return { a: 0 }; const w1 = u < 0.95 ? Math.exp(-u * 5.5) * Math.cos(u * 26) * (1 - go(u, 0.6, 0.95)) : 0; const j = shine ? Math.sin(Math.PI * go(shine, near(gl.x) * 0.6, near(gl.x) * 0.6 + 0.4)) : 0; return { sx: back(d) * (1 + 0.28 * w1), sy: back(d) * (1 - 0.34 * w1) * (1 + 0.1 * j), y: fs * 1.1 * (1 - out3(d)) - fs * 0.32 * j, r: 0.3 * w1 * (i % 2 ? 1 : -1), a: clamp(d * 5) }; });
    lay();
    if (a < s.in) { const cols = ['#22d3ee', '#facc15', '#f472b6', '#4ade80', '#ffffff']; for (let i = 0; i < 44; i++) { const u = go(a, 0.1, 0.65 + 0.6 * rnd(i, 1)); if (u <= 0 || u >= 1) continue; const an = rnd(i, 2) * TAU, d = (wide * 0.35 + fs * 1.6) * out3(u) * (0.5 + 0.7 * rnd(i, 3)); g.save(); g.translate(cx + Math.cos(an) * d, cy + Math.sin(an) * d * 0.7 + fs * 1.3 * u * u); g.rotate(u * 9 * (rnd(i, 4) - 0.5)); g.scale(1, Math.cos(u * 14 + i)); g.globalAlpha = 1 - in3(u); g.fillStyle = cols[i % 5]; g.fillRect(-fs * 0.08, -fs * 0.05, fs * 0.16, fs * 0.1); g.restore(); } }
  } else if (s.id === 'neon') {
    // the tubes stutter, then burn
    const tick = Math.floor((q ? 60 + q * 8 : a * 22));
    const lit = (i: number) => (q ? (rnd(i, tick) > q * 1.1 ? 1 : 0.06) : a >= s.in ? 1 : a > 0.35 + 0.55 * rnd(i, 1) ? 1 : rnd(i, tick) > 0.62 - a * 0.3 ? 0.85 : 0.06);
    const bright = shine ? 1 - 0.75 * (rnd(5, Math.floor(shine * 12)) > 0.55 ? Math.sin(Math.PI * shine) : 0) : 1;
    light(() => { const on = W.glyphs.reduce((z, _, i) => z + lit(i), 0) / Math.max(1, n); ball(g, cx, cy, wide * 0.8 + fs, m.glow, 0.34 * on * bright * (1 - in3(q))); });
    lettersAt(w, W, (_, i) => ({ a: lit(i) * bright * (1 - in3(q)), glow: 0.95 }));
    lay();
    light(() => { if (!q) for (let j = 0; j < 4; j++) { const born = 0.18 + j * 0.2, gl = W.glyphs[Math.floor(rnd(j, 7) * n)]; if (gl) sparks(g, gl.x, gl.y + fs * 0.3, a - born, 14, { c: '#9fd3ff', hot: '#ffffff', speed: fs * 1.2, life: 0.45, seed: j + 30, size: fs * 0.03, fall: 1.2 }); } });
  } else {
    // focus: wide apart and out of focus, pulled together while a lens streak passes
    const p = go(a, 0, 1.25), e = out5(p), x = W.l - wide * 0.2 + wide * 1.4 * go(a, 0.15, 1.3);
    lettersAt(w, W, (gl, i) => { if (q) return { x: (gl.x - cx) * 0.12 * in3(q), a: 1 - q, soft: q }; const d = go(a, turn(i, 0.25), turn(i, 0.25) + 0.7); return { x: (gl.x - cx) * 0.38 * (1 - e), a: d, soft: (1 - go(a, 0.2, 1)) * 0.95, sx: 1.12 - 0.12 * e, glow: a < s.in ? 0.4 * (1 - go(a, 0.8, s.in)) : 0 }; });
    glint(w, W, go(a, 0.55, 1.35), m.hot, 1.5);
    glint(w, W, shine, m.hot, 1.5);
    lay();
    light(() => {
      const on = Math.sin(Math.PI * go(a, 0.15, 1.45));
      if (on > 0.01) { streak(g, x, cy, wide * 0.7, fs * 0.16, m.glow, 0.85 * on); ball(g, x, cy, fs * 1.1, m.hot, 0.6 * on); [0.35, 0.7, 1.25].forEach((d, i) => { g.beginPath(); g.arc(cx + (cx - x) * d, cy + (cy - W.t) * 0.2 * i, fs * (0.16 + 0.12 * i), 0, TAU); g.fillStyle = rgba(['#7fb4ff', '#ffb37f', '#b9ff9f'][i], 0.16 * on); g.fill(); }); }
      if (shine) streak(g, W.l + wide * shine, cy, wide * 0.4, fs * 0.09, m.glow, 0.6 * Math.sin(Math.PI * shine));
    });
    // two fine lines open above and below
    const o = out5(go(a, 0.45, 1.4)) * (1 - in3(q));
    g.fillStyle = rgba(m.glow, 0.85 * (1 - q)); for (const yy of [W.t - fs * 0.16, W.b + fs * 0.1]) g.fillRect(cx - wide * 0.3 * o, yy, wide * 0.6 * o, Math.max(1.5, fs * 0.018));
  }
}

/** A name and who they are: a plate of dark glass opened by a line of light, or a king card that turns round. */
function drawName(g: G, c: HTMLCanvasElement, place: (g: G) => void, W: Words, l: Item, size: Frame, s: CineStyle, a: number, q: number, shine: number) {
  const m = W.m, fs = W.fs, k = W.k, card = s.id === 'king';
  const x0 = l.box.x * size.w, y0 = W.t - fs * 0.22, h = W.b - W.t + fs * 0.4, tx = W.l - fs * 0.35, x1 = W.r + fs * 0.75, cut = h * 0.28;
  const open = out5(go(a, 0.22, 0.75)) * (1 - in3(go(q, 0.25, 1))), lineIn = out3(go(a, 0, 0.32)) * (1 - in3(go(q, 0.6, 1)));
  const light = (fn: () => void) => { g.save(); g.globalCompositeOperation = 'lighter'; fn(); g.restore(); };
  const right = tx + (x1 - tx) * open;
  // the glass
  if (open > 0.002) {
    g.save(); g.beginPath(); g.moveTo(tx, y0); g.lineTo(right + cut * 0.5, y0); g.lineTo(right - cut * 0.5, y0 + h); g.lineTo(tx, y0 + h); g.closePath();
    const f = g.createLinearGradient(tx, 0, x1, 0); f.addColorStop(0, 'rgba(12,10,8,0.94)'); f.addColorStop(0.7, 'rgba(18,15,11,0.86)'); f.addColorStop(1, 'rgba(18,15,11,0.62)');
    g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = fs * 0.4 * k; g.fillStyle = f; g.fill(); g.shadowColor = 'transparent'; g.clip();
    const sh = g.createLinearGradient(0, y0, 0, y0 + h); sh.addColorStop(0, 'rgba(255,255,255,0.13)'); sh.addColorStop(0.48, 'rgba(255,255,255,0.03)'); sh.addColorStop(0.5, 'rgba(255,255,255,0)'); g.fillStyle = sh; g.fillRect(tx, y0, x1 - tx + cut, h);
    const gl = shine || go(a, 0.8, 1.45); if (gl > 0 && gl < 1) { const x = tx + (x1 - tx + fs * 3) * gl - fs * 1.5; const f2 = g.createLinearGradient(x - fs, 0, x + fs, 0); f2.addColorStop(0, 'rgba(255,255,255,0)'); f2.addColorStop(0.5, rgba(m.glow, 0.32)); f2.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f2; g.fillRect(x - fs, y0, fs * 2, h); }
    g.restore();
  }
  // the words come up from behind the plate's edge
  const w = sheet('a', c.width, c.height);
  place(w);
  w.save(); w.beginPath(); w.rect(tx, y0 - fs * 0.1, Math.max(0, right - tx + cut * 0.3), h + fs * 0.2); w.clip();
  const first = W.lines[0].to, many = Math.max(1, W.glyphs.length - 1);
  lettersAt(w, W, (gl, i) => { const b = 0.36 + (i < first ? (i / Math.max(1, first)) * 0.4 : 0.38 + ((i - first) / many) * 0.35), d = out5(go(a, b, b + 0.4)); return { a: d * (1 - go(q, 0, 0.45)), y: gl.fs * 0.8 * (1 - d) + gl.fs * 0.5 * in3(go(q, 0, 0.5)), soft: (1 - d) * 0.7, x: i < first ? 0 : gl.fs * 0.6 * (1 - d) }; });
  glint(w, W, go(a, 0.85, 1.45), m.hot);
  glint(w, W, shine, m.hot);
  w.restore();
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(w.canvas, 0, 0); g.restore();
  // the golden edge and the light that draws it
  const gold = g.createLinearGradient(0, y0, 0, y0 + h); GOLD.forEach((v, i) => gold.addColorStop(i / 5, v));
  if (!card) { g.fillStyle = gold; g.fillRect(tx - fs * 0.16, y0 + (h / 2) * (1 - lineIn), fs * 0.13, h * lineIn); }
  if (open > 0.002) { const f = g.createLinearGradient(tx, 0, x1, 0); f.addColorStop(0, '#ffe08a'); f.addColorStop(1, rgba('#d2901a', 0.15)); g.fillStyle = f; g.fillRect(tx, y0 + h - fs * 0.05, Math.max(0, right - cut * 0.5 - tx), fs * 0.05); }
  if (card) {
    // the card: thrown in, turns, shows the first letter of the name
    const d = go(a, 0, 0.62), e = out3(d), ch = h * 1.22, cw = ch * 0.7, cx = tx - cw * 0.42, cy = y0 + h / 2, away = in3(q), turn = Math.cos((1 - e) * Math.PI * 1.5);
    g.save(); g.translate(cx - (1 - e) * size.w * 0.45 - away * size.w * 0.4, cy - (1 - e) * fs * 2.2 + away * fs); g.rotate(-0.09 - (1 - e) * 2.4 - away * 1.5); g.scale(Math.max(0.03, Math.abs(turn)), 1); g.globalAlpha = clamp(d * 6) * (1 - away);
    g.shadowColor = 'rgba(0,0,0,0.65)'; g.shadowBlur = fs * 0.35 * k; g.shadowOffsetY = fs * 0.1 * k;
    g.beginPath(); g.roundRect(-cw / 2, -ch / 2, cw, ch, cw * 0.09); g.fillStyle = turn > 0 ? '#f6f2e8' : '#12100c'; g.fill(); g.shadowColor = 'transparent'; g.lineWidth = cw * 0.035; g.strokeStyle = turn > 0 ? '#1a1712' : '#f0c25a'; g.stroke();
    if (turn > 0) { g.textAlign = 'center'; const ini = (letters((l.text || '').trim())[0] || 'K').toUpperCase(); g.fillStyle = '#b07a12'; g.font = `400 ${cw * 0.62}px ${family('abril')}`; g.fillText(ini, 0, ch * 0.13); g.fillStyle = '#15120e'; g.font = `700 ${cw * 0.24}px ${family('abril')}`; g.fillText('K', -cw * 0.33, -ch * 0.33); g.font = `${cw * 0.2}px serif`; g.fillText('♠', -cw * 0.33, -ch * 0.19); g.rotate(Math.PI); g.font = `700 ${cw * 0.24}px ${family('abril')}`; g.fillText('K', -cw * 0.33, -ch * 0.33); g.font = `${cw * 0.2}px serif`; g.fillText('♠', -cw * 0.33, -ch * 0.19); } else { g.fillStyle = '#f0c25a'; g.font = `${cw * 0.55}px serif`; g.textAlign = 'center'; g.fillText('♠', 0, ch * 0.1); }
    g.restore();
    light(() => sparks(g, cx, cy, a - 0.5, 34, { c: m.glow, hot: m.hot, speed: fs * 3.2, life: 0.6, seed: 5, size: fs * 0.07, fall: 0.3 }));
  }
  light(() => {
    if (!card) { const v = Math.sin(Math.PI * go(a, 0, 0.45)); streak(g, tx - fs * 0.1, y0 + h / 2, fs * 3, fs * 0.2, m.glow, v); ball(g, tx - fs * 0.1, y0 + h / 2, h * 0.9, m.glow, 0.6 * v); }
    const p = go(a, 0.22, 0.75), on = Math.sin(Math.PI * p);
    if (on > 0.01) { ball(g, right, y0 + h, fs * 1.5, m.hot, on); streak(g, right, y0 + h, fs * 2.6, fs * 0.14, m.glow, on); }
    for (let i = 0; i < 20; i++) { const b = 0.24 + (i / 20) * 0.4, u = a - b; if (u > 0) sparks(g, tx + (x1 - tx) * out5(go(b, 0.22, 0.75)), y0 + h, u, 3, { c: m.glow, hot: m.hot, speed: fs * 1.6, life: 0.55, seed: i + 9, size: fs * 0.05, fall: 0.5 }); }
    if (q > 0.6 && !card) streak(g, tx, y0 + h / 2, fs * 3, fs * 0.2, m.glow, Math.sin(Math.PI * go(q, 0.6, 1)));
  });
  void x0;
}

/** Behind a sticker or picture that slams in: a flash, a shock wave, rays and sparks. */
function drawBurst(g: G, l: Item, size: Frame, a: number, whole: number) {
  const x = (l.box.x + l.box.w / 2) * size.w, y = (l.box.y + l.box.h / 2) * size.h, r = Math.max(l.box.w * size.w, l.box.h * size.h), u = a - 0.44 * (l.fx?.enterLen ?? 0.45); // when “Slam” hits
  const m = cineOf('burst')!.mat, c = l.style?.color || m.glow;
  if (u <= 0 || a >= whole) return;
  g.save(); g.globalCompositeOperation = 'lighter';
  rays(g, x, y, r * 1.3, u * 0.8, c, 0.75 * (1 - go(u, 0.05, 0.6)), 16);
  ball(g, x, y, r * 1.15, m.hot, 0.95 * (1 - go(u, 0, 0.3)));
  ring(g, x, y, r * (0.4 + 0.85 * out3(go(u, 0, 0.5))), r * 0.05, m.hot, 1 - go(u, 0, 0.5), 1);
  ring(g, x, y, r * (0.3 + 0.7 * out3(go(u, 0.08, 0.65))), r * 0.025, c, 1 - go(u, 0.08, 0.65), 1);
  sparks(g, x, y, u, 60, { c, hot: m.hot, speed: r * 1.25, life: 0.78, seed: 12, size: r * 0.028, fall: 0.12 });
  g.restore();
}

/** Over a cover, an ending or the signature card: a flash, a long lens streak crossing it, golden dust. */
function drawLight(g: G, size: Frame, a: number, whole: number, cover: boolean) {
  if (a >= whole) return;
  const m = cineOf('light')!.mat, p = go(a, 0.1, 1.15), e = p * p * (3 - 2 * p), x = size.w * (-0.35 + 1.7 * e), y = size.h * (0.62 - 0.24 * e), on = Math.sin(Math.PI * p);
  g.save(); g.globalCompositeOperation = 'lighter';
  // a cover's first picture is what people see before it plays: no flash there
  if (!cover) { g.fillStyle = `rgba(255,244,220,${0.55 * (1 - go(a, 0, 0.22)) ** 2})`; g.fillRect(0, 0, size.w, size.h); }
  g.save(); g.translate(x, size.h / 2); g.rotate(0.32); const w = size.w * 0.2, f = g.createLinearGradient(-w, 0, w, 0); f.addColorStop(0, rgba(m.glow, 0)); f.addColorStop(0.5, rgba(m.hot, 0.34 * on)); f.addColorStop(1, rgba(m.glow, 0)); g.fillStyle = f; g.fillRect(-w, -size.h, w * 2, size.h * 2); g.restore();
  streak(g, x, y, size.w * 0.75, size.h * 0.012, m.glow, 0.8 * on);
  ball(g, x, y, size.w * 0.16, m.hot, 0.55 * on);
  const u = size.w / 1080;
  for (let i = 0; i < 70; i++) { const b = 0.1 + 0.8 * rnd(i, 1), z = go(a, b, Math.min(whole, b + 0.55)); if (z <= 0 || z >= 1) continue; const pe = go(b, 0.1, 1.15), px = size.w * (-0.35 + 1.7 * pe * pe * (3 - 2 * pe)) + (rnd(i, 2) - 0.5) * 260 * u; ball(g, px + 40 * u * z, size.h * rnd(i, 3) - 90 * u * z, (4 + 9 * rnd(i, 4)) * u, rnd(i, 5) > 0.5 ? m.hot : m.glow, Math.sin(Math.PI * z)); }
  g.restore();
}

/** Only light, no words of its own: it lies with the pictures, not over them like a text. */
export const isLight = (l: Pick<Layer, 'cine' | 'kind'>) => l.kind === 'text' && ['sticker', 'card'].includes(cineOf(l.cine)?.for || '');
/** The layers with the burst behind each sticker that has one. */
export const withBursts = (layers: Layer[]): Layer[] => layers.flatMap(l => (l.kind !== 'text' && l.row === 'over' && cineOf(l.cine)?.for === 'sticker' && !l.off && !l.fx?.part?.[0]
  ? [{ ...l, id: `${l.id}~burst`, kind: 'text' as const, text: '', len: Math.min(1, l.len), ref: undefined, hasAudio: false, volume: 0, fx: l.fx?.enterLen ? { enterLen: l.fx.enterLen } : undefined }, l] : [l]));
/** Light sweeping over a cover, an ending or the signature card. */
export const lightOver = (id: string, at: number, len: number, cover: boolean): Layer => ({ id: `${id}~light`, row: 'over', kind: 'text', name: 'Light', text: cover ? 'cover' : '', cine: 'light', at, len: Math.min(1.5, len), start: 0, dur: 0, hasAudio: false, volume: 0, box: { x: 0, y: 0, w: 1, h: 1 }, round: false, mirror: false, duck: false });

/* ───────────── fonts, and the pictures for the made video ───────────── */

/** fonts that are there (their letters are drawn again when one arrives) */
const ready = new Set<string>();
const asked = new Map<string, Promise<void>>();
export function cineFonts(l: Item): Promise<void> {
  const s = cineOf(l.cine);
  if (!s || s.for === 'card' || s.for === 'sticker') return Promise.resolve();
  const id = l.style?.font || s.mat.font;
  // Tamil letters are a font (file) of their own, so the text itself is part of what's asked
  const key = `${id}|${/[\u0b80-\u0bff]/.test(l.text || '')}`;
  let p = asked.get(key);
  if (!p) {
    p = Promise.all([id, 'poppins', 'abril', 'tamil'].map(f => document.fonts.load(`${weight(f)} 80px ${family(f)}`, `${l.text || ''}Aa`).catch(() => null))).then(() => { ready.add(key); });
    asked.set(key, p);
  }
  return p;
}
export const cineReady = (l: Item) => { const s = cineOf(l.cine); return !s || s.for === 'card' || s.for === 'sticker' || ready.has(`${l.style?.font || s.mat.font}|${/[\u0b80-\u0bff]/.test(l.text || '')}`); };

export interface CineFile { file: Blob; seq: Array<[number, number]>; box: { x: number; y: number; w: number; h: number } }
/** a copy of the canvas as a picture */
async function picture(c: HTMLCanvasElement): Promise<Blob | null> {
  if (typeof OffscreenCanvas === 'undefined') return new Promise(ok => c.toBlob(ok, 'image/png'));
  const o = new OffscreenCanvas(c.width, c.height);
  o.getContext('2d')!.drawImage(c, 0, 0);
  return o.convertToBlob({ type: 'image/webp', quality: 0.92 });
}
/** All pictures of an effect in one file: small WebPs (PNGs where the browser can't) one after the other. `seq` = the bytes of each and for how many frames it shows. */
export async function cineFile(l: Item & Pick<Layer, 'len' | 'fx'>, size: Frame, from = 0): Promise<CineFile | null> {
  if (!cineOf(l.cine)) return null;
  await cineFonts(l);
  const [before, after] = l.fx?.part || [0, 0], whole = before + l.len + after;
  const area = cineArea(l, size);
  const even = (n: number) => Math.round(n / 2) * 2;
  const top = even(area.top * size.h), h = Math.max(2, even(area.bottom * size.h) - top);
  // only soft light: half as sharp looks the same and is four times less to draw
  const k = cineOf(l.cine)!.for === 'card' ? 0.5 : 1;
  const c = canvas(size.w * k, h * k);
  const busy = busyParts(l.cine!, whole);
  const moving = (t: number) => busy.some(([x, y]) => t >= x - 0.034 && t <= y + 0.034);
  const parts: Blob[] = [], times: number[] = [];
  const n = Math.max(1, Math.ceil((l.len - from) * 30));
  // saving a picture takes longer than drawing it: several are saved at the same time
  const at = new Set<Promise<void>>();
  const lanes = Math.min(12, Math.max(2, navigator.hardwareConcurrency || 4));
  let failed = false;
  for (let i = 0; i < n; i++) {
    const t = Math.min(whole - 0.001, before + from + i / 30);
    if (i && !moving(t) && !moving(t - 1 / 30)) { times[times.length - 1]++; continue; }
    drawCine(c, l, size, t, whole, k, top);
    const nr = times.push(1) - 1;
    const job = picture(c).then(b => { if (b) parts[nr] = b; else failed = true; }, () => { failed = true; }).then(() => { at.delete(job); });
    at.add(job);
    if (at.size >= lanes) await Promise.race(at);
    if (failed) break;
  }
  await Promise.all(at);
  if (failed) return null;
  const seq = parts.map((b, i): [number, number] => [b.size, times[i]]);
  return { file: new Blob(parts), seq, box: { x: 0, y: top / size.h, w: 1, h: h / size.h } };
}
