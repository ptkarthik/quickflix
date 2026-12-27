/** One look at the video: the faces in it, as fractions of the picture (0–1). */
export interface FaceSpot { x: number; y: number; w: number; h: number }
export interface Frame { /** left, top, width and height of the part that's kept, 0–1 */ x: number; y: number; w: number; h: number; zoom: number }

const mid = (a: number[]) => [...a].sort((p, q) => p - q)[Math.floor(a.length / 2)];
const r4 = (n: number) => Math.round(n * 10000) / 10000;

/**
 * The part of the picture with only you in it: your face a little above the middle, about a quarter of the height.
 * Never closer than the recording has detail for (a 4K one gives 2×, a Full HD one only a little), and your head never leaves it.
 */
export function frameMe(looks: FaceSpot[][], size: { w: number; h: number }): Frame | null {
  const main = looks.flatMap(l => (l.length ? [[...l].sort((a, b) => b.w * b.h - a.w * a.h)[0]] : []));
  if (main.length < Math.max(2, looks.length * 0.4)) return null; // nobody to zoom in on
  const face = { w: mid(main.map(f => f.w)), h: mid(main.map(f => f.h)) };
  const most = Math.min(1.6, Math.max(1.25, Math.min(size.w, size.h) / 1080));
  let zoom = Math.min(most, Math.max(1.2, 0.3 / face.h));
  // you move: every place your head was has to fit
  const lefts = main.map(f => f.x - f.w * 0.35), rights = main.map(f => f.x + f.w * 1.35);
  const tops = main.map(f => f.y - f.h * 0.45), lows = main.map(f => f.y + f.h * 1.2);
  const span = (a: number[], b: number[]) => Math.max(...b.map(v => Math.min(1, v))) - Math.min(...a.map(v => Math.max(0, v)));
  zoom = Math.min(zoom, 1 / Math.max(0.01, span(lefts, rights)), 1 / Math.max(0.01, span(tops, lows)));
  if (zoom < 1.08) return null;
  const s = 1 / zoom;
  const place = (c: number, at: number, lo: number, hi: number) => {
    let a = c - s * at;
    a = Math.min(a, Math.max(0, lo)); a = Math.max(a, Math.min(1, hi) - s);
    return r4(Math.min(1 - s, Math.max(0, a)));
  };
  return {
    x: place(mid(main.map(f => f.x + f.w / 2)), 0.5, Math.min(...lefts), Math.max(...rights)),
    y: place(mid(main.map(f => f.y + f.h / 2)), 0.42, Math.min(...tops), Math.max(...lows)),
    w: r4(s), h: r4(s), zoom: Math.round(zoom * 100) / 100,
  };
}

/** The finished picture: the short side 1080 (or what the recording has), even numbers. */
export function outSize(size: { w: number; h: number }, frame: Frame | null): [number, number] {
  const w = size.w * (frame?.w ?? 1), h = size.h * (frame?.h ?? 1);
  const k = Math.min(1080, Math.max(720, Math.min(size.w, size.h))) / Math.min(w, h);
  const even = (n: number) => Math.round(n / 2) * 2;
  return [even(w * k), even(h * k)];
}
/** What the cut-out model looks at: short side 288, multiples of 32. */
export function matteSize([w, h]: [number, number]): [number, number] {
  const k = 288 / Math.min(w, h), side = (n: number) => Math.min(768, Math.max(32, Math.round((n * k) / 32) * 32));
  return [side(w), side(h)];
}
/** the picture: zoomed in, without grain (colours are barely averaged over time, or moving hands leave a pink trail) */
export function pictureFilter(frame: Frame | null, [w, h]: [number, number], grain: boolean): string {
  return ['fps=30', frame && `crop=iw*${frame.w}:ih*${frame.h}:iw*${frame.x}:ih*${frame.y}`, `scale=${w}:${h}:flags=lanczos:out_range=tv`, 'setsar=1,format=yuv420p',
    grain && 'hqdn3d=4:3:5:2'].filter(Boolean).join(',');
}
/** you sharp, everything and everyone behind you out of focus */
export function blendFilter([w, h]: [number, number]): string {
  const even = (n: number) => Math.round(n / 8) * 2;
  return `[0:v]split[a][b];[b]scale=${even(w)}:${even(h)},gblur=sigma=11:steps=3,scale=${w}:${h}:flags=bilinear[back];`
    + `[1:v]format=gray,tmix=frames=3:weights='1 2 1',scale=${w}:${h}:flags=bicubic,lutyuv=y='clip((val-24)*1.22\\,0\\,255)'[me];[a][me]alphamerge[cut];[back][cut]overlay=format=yuv420,format=yuv420p[v]`;
}
/** after the noise remover: what is far quieter than your voice (people, TV, the street in your pauses) goes too; slow to close, so no word loses its end */
export const ONLY_VOICE = 'highpass=f=75,agate=threshold=0.02:ratio=2.5:range=0.05:attack=4:release=320:knee=4';
