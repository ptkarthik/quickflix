/** The beats of a piece of music, and how well it fits an edit. No AI: worked out in the browser from the sound itself. */

export interface Beat { /** seconds into the file */ t: number; /** how hard it hits, 0–1 */ s: number }
export interface Heard { /** its length */ secs: number; beats: Beat[]; /** how loud each tenth of a second is, 0–1 */ loud: number[] }
/** A moment of the edit that wants a beat (seconds after the music starts), and how much it matters. */
export interface Hit { t: number; w: number }

/** no music is listened to for longer than this */
const MOST = 420;
const known = new Map<string, Promise<Heard>>();
/** Listens to the whole file, once. */
export function listen(src: string): Promise<Heard> {
  let p = known.get(src);
  if (!p) {
    p = hear(src);
    known.set(src, p);
    p.catch(() => known.delete(src));
  }
  return p;
}
async function hear(src: string): Promise<Heard> {
  const r = await fetch(src);
  if (!r.ok) throw new Error('This music couldn’t be read.');
  const audio = await new OfflineAudioContext(1, 44100, 44100).decodeAudioData(await r.arrayBuffer());
  const secs = Math.min(MOST, audio.duration), rate = 22050;
  const part = async (low: boolean) => {
    const c = new OfflineAudioContext(1, Math.max(1, Math.ceil(secs * rate)), rate);
    const node = c.createBufferSource();
    node.buffer = audio;
    if (low) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 160; node.connect(f).connect(c.destination); } else node.connect(c.destination);
    node.start(0);
    return (await c.startRendering()).getChannelData(0);
  };
  const [low, all] = await Promise.all([part(true), part(false)]);
  return { secs: audio.duration, beats: beatsOf(low, rate), loud: loudness(all, rate) };
}
function loudness(x: Float32Array, rate: number): number[] {
  const hop = Math.round(rate / 10), out: number[] = [];
  for (let i = 0; i + hop <= x.length; i += hop) { let s = 0; for (let j = 0; j < hop; j++) s += x[i + j] * x[i + j]; out.push(Math.sqrt(s / hop)); }
  const top = [...out].sort((a, b) => a - b)[Math.floor(out.length * 0.95)] || 1;
  return out.map(v => Math.min(1, v / top));
}
/** Peaks of the loudness rise, at most one every 0.28 s. */
export function beatsOf(x: Float32Array, rate: number): Beat[] {
  const hop = Math.round(rate * 0.0116);
  const loud: number[] = [];
  for (let i = 0; i + hop <= x.length; i += hop) { let s = 0; for (let j = 0; j < hop; j++) s += x[i + j] * x[i + j]; loud.push(Math.sqrt(s / hop)); }
  const rise = loud.map((v, i) => Math.max(0, v - (loud[i - 2] ?? v)));
  const out: Array<{ t: number; v: number }> = [];
  const win = 43;
  for (let i = 2; i < rise.length - 2; i++) {
    const a = rise.slice(Math.max(0, i - win), i + win);
    const mean = a.reduce((p, v) => p + v, 0) / a.length;
    if (rise[i] > mean * 2.2 && rise[i] > 0.004 && rise[i] >= rise[i - 1] && rise[i] >= rise[i + 1]) {
      const t = (i * hop) / rate;
      if (!out.length || t - out[out.length - 1].t >= 0.28) out.push({ t: Math.round(t * 100) / 100, v: rise[i] });
    }
  }
  const top = out.map(b => b.v).sort((a, b) => a - b)[Math.floor(out.length * 0.9)] || 1;
  return out.map(b => ({ t: b.t, s: Math.round(Math.min(1, b.v / top) * 100) / 100 }));
}

/** this near a beat, a cut looks and sounds as if it's on it (about two frames) */
export const NEAR = 0.07;
/** How many of these moments land on a beat when the music starts at `start`. */
export const onBeat = (h: Heard, hits: Hit[], start: number) => hits.filter(x => h.beats.some(b => Math.abs(b.t - start - x.t) <= NEAR)).length;

/**
 * The best place in the music to start from: the moments of the edit on its beats (the hard ones first), and a part that
 * isn't too quiet. `need` = seconds the music plays. `match` = 0–1, to compare tracks.
 */
export function bestStart(h: Heard, hits: Hit[], need: number, range?: [number, number]): { start: number; match: number } {
  const step = 0.02, slots = Math.ceil(Math.min(MOST, h.secs) / step) + 1, near = new Float32Array(slots);
  for (const b of h.beats) for (let i = Math.max(0, Math.round((b.t - 0.12) / step)); i <= Math.min(slots - 1, Math.round((b.t + 0.12) / step)); i++) near[i] = Math.max(near[i], Math.exp(-(((i * step - b.t) / 0.05) ** 2)) * (0.5 + 0.5 * b.s));
  const upto = [0];
  h.loud.forEach((v, i) => upto.push(upto[i] + v));
  const loudOf = (from: number) => { const a = Math.min(h.loud.length, Math.floor(from * 10)), b = Math.min(h.loud.length, Math.floor((from + need) * 10)); return b > a ? (upto[b] - upto[a]) / (b - a) : 0; };
  const all = hits.reduce((n, x) => n + x.w, 0) || 1;
  // the whole Reel should fit into what is left of the music
  const last = Math.max(0, Math.min(MOST, h.secs) - need), from = Math.min(range?.[0] ?? 0, last), to = Math.max(from, Math.min(range?.[1] ?? last, last));
  let best = { start: from, match: -1 };
  for (let k = 0; from + k * step <= to + 1e-6; k++) {
    const s = from + k * step;
    let n = 0;
    for (const x of hits) n += x.w * (near[Math.round((s + x.t) / step)] || 0);
    const match = (n / all) * 0.85 + loudOf(s) * 0.15;
    if (match > best.match + 1e-6) best = { start: Math.round(s * 100) / 100, match };
  }
  return best;
}
/** The beat for a piece that would like to last until `want`: near it, and rather a hard one. */
export function beatFor(beats: Beat[], want: number, min: number, max: number, reach: number): number | null {
  let best: number | null = null, least = Infinity;
  for (const b of beats) {
    if (b.t < min || b.t > max || Math.abs(b.t - want) > reach) continue;
    const n = Math.abs(b.t - want) - b.s * 0.35;
    if (n < least) { least = n; best = b.t; }
  }
  return best;
}
/** Hard beats at least `apart` seconds from each other: what the picture pulses to. */
export function strongBeats(beats: Beat[], apart: number): Beat[] {
  const out: Beat[] = [];
  for (const b of [...beats].sort((x, y) => y.s - x.s)) if (b.s >= 0.35 && !out.some(o => Math.abs(o.t - b.t) < apart)) out.push(b);
  return out.sort((a, b) => a.t - b.t);
}
