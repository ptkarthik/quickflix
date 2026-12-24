/**
 * The timeline's editing tools (pro-core.ts) as ffmpeg filters. Everything that moves is worked out by the same maths
 * as the preview and handed to ffmpeg as a curve. Colour goes in as a .cube file, so commands run inside the work folder.
 */
import * as fs from 'fs';
import * as path from 'path';
import { BLENDS, EffectUse, Fx, Join, Pose, SHAPES, VOICES, cubeOf, gradeOf, moves, playLen, polygonOf, poseAt, speedParts } from './pro-core';
import type { Size } from './shape.util';

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const r4 = (n: number) => Math.round(n * 10000) / 10000;
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
const ENC = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-r', '30', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-ac', '2'];
const STEREO = 'aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo';
const HEAD = ['-hide_banner', '-loglevel', 'error', '-y'];

/**
 * Bigger from its middle by a size that changes with the time (never under 1). `crop` only knows the size its input had
 * at the start, so where the middle is has to be worked out here.
 */
export const zoomBy = (s: string, w: number, h: number) =>
  `scale=w='trunc(${w}*(${s})/2)*2':h='trunc(${h}*(${s})/2)*2':eval=frame,crop=${w}:${h}:x='trunc(${w}*((${s})-1)/2)':y='trunc(${h}*((${s})-1)/2)'`;
/** Points [x, y] → one ffmpeg expression that runs through them in straight lines (a search tree, so long ones stay fast). */
export function curveExpr(pts: Array<[number, number]>, v = 't'): string {
  if (!pts.length) return '0';
  // points on a straight line between their neighbours add nothing
  const keep: Array<[number, number]> = [pts[0]];
  let from = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const [x0, y0] = pts[from];
    const [x1, y1] = pts[i + 1];
    let ok = i + 1 - from < 60;
    for (let j = from + 1; ok && j <= i; j++) ok = Math.abs(y0 + ((y1 - y0) * (pts[j][0] - x0)) / Math.max(1e-6, x1 - x0) - pts[j][1]) < 0.0006;
    if (!ok) { keep.push(pts[i]); from = i; }
  }
  if (pts.length > 1) keep.push(pts[pts.length - 1]);
  if (keep.every(k => Math.abs(k[1] - keep[0][1]) < 1e-5)) return String(r4(keep[0][1]));
  const seg = (i: number) => {
    const [x0, y0] = keep[i];
    const [x1, y1] = keep[i + 1];
    const m = (y1 - y0) / Math.max(1e-6, x1 - x0);
    return Math.abs(m) < 1e-6 ? String(r4(y0)) : `${r4(y0)}+(${m.toFixed(5)})*(${v}-${r3(x0)})`;
  };
  const tree = (a: number, b: number): string => { if (b - a === 1) return seg(a); const m = (a + b) >> 1; return `if(lt(${v},${r3(keep[m][0])}),${tree(a, m)},${tree(m, b)})`; };
  const last = keep[keep.length - 1];
  return `if(lt(${v},${r3(keep[0][0])}),${r4(keep[0][1])},if(gt(${v},${r3(last[0])}),${r4(last[1])},${tree(0, keep.length - 1)}))`;
}

/** Files the filters need (colour tables), written into the work folder; and names for graph parts. */
export class FxFiles {
  private n = 0;
  constructor(private readonly dir: string, /** your own .cube by id */ private readonly lutFile: (id: string) => string | null = () => null) {}
  cube(fx: Fx): string[] {
    const out: string[] = [];
    const g = gradeOf(fx);
    if (g) { const name = `g${this.n++}.cube`; fs.writeFileSync(path.join(this.dir, name), cubeOf(g)); out.push(`lut3d=file=${name}`); }
    const own = fx.lut ? this.lutFile(fx.lut) : null;
    if (own) { const name = `l${this.n++}.cube`; fs.copyFileSync(own, path.join(this.dir, name)); out.push(`lut3d=file=${name}`); }
    return out;
  }
  uid() { return `u${this.n++}`; }
}

/** One effect as graph parts from `a` to `b` (labels with brackets). The picture is w×h, k = 0–1. */
function effect(e: EffectUse, a: string, b: string, u: string, { w, h }: Size): string[] {
  const k = e.k / 100;
  const px = (n: number) => Math.max(1, Math.round(n * k * (w / 1080)));
  const one = (f: string) => [`${a}${f}${b}`];
  const L = (x: string) => `[${u}${x}]`;
  /** blurred only where the mask is white */
  const over = (blur: string, mask: string) => [
    `${a}split${L('a')}${L('b')}`, `${L('b')}${blur},format=gbrp${L('c')}`,
    `color=black:s=${even(w / 4)}x${even(h / 4)}:r=30:d=0.04,format=gray,geq=lum='${mask}',scale=${w}:${h},loop=loop=-1:size=1:start=0,setpts=N/30/TB${L('m')}`,
    `${L('c')}${L('m')}alphamerge${L('d')}`, `${L('a')}${L('d')}overlay=shortest=1:format=auto${b}`,
  ];
  /** a changed copy mixed back in */
  const mix = (copy: string, mode: string, amount: number, base = '') => [`${a}format=gbrp,split${L('a')}${L('b')}`, `${L('b')}${copy},format=gbrp${L('c')}`, `${L('a')}${base || 'null'},format=gbrp${L('d')}`, `${L('d')}${L('c')}blend=all_mode=${mode}:all_opacity=${r3(amount)}${b}`];
  switch (e.id) {
    case 'blur': return one(`gblur=sigma=${r3(1 + 34 * k * (w / 1080))}`);
    case 'sharpen': return one(`unsharp=5:5:${r3(2.2 * k)}:5:5:0`);
    // steadier: follows the shake and moves the other way, a little bigger so the edges stay hidden
    case 'steady': { const z = 1 + 0.08 * k; const r = 16 * Math.max(1, Math.min(4, Math.round(1 + 3 * k))); return one(`deshake=rx=${r}:ry=${r}:edge=clamp:blocksize=16:contrast=100,scale=${even(w * z)}:${even(h * z)},crop=${w}:${h}`); }
    case 'denoise': return one(`hqdn3d=${r3(8 * k)}:${r3(6 * k)}:${r3(10 * k)}:${r3(8 * k)}`);
    case 'glow': return mix(`gblur=sigma=${px(50)}`, 'screen', 0.75 * k);
    case 'dream': return mix(`gblur=sigma=${px(36)}`, 'lighten', 0.9 * k);
    case 'vignette': return one(`vignette=angle=${r3(0.35 + 0.95 * k)}`);
    case 'tilt': return over(`gblur=sigma=${px(30)}`, '255*clip((abs(Y/H-0.5)-0.16)/0.14,0,1)');
    case 'focus': return over(`gblur=sigma=${px(34)}`, '255*clip((hypot((X/W-0.5)*1.1,(Y/H-0.5)*0.9)-0.22)/0.2,0,1)');
    case 'grain': return one(`noise=alls=${Math.round(4 + 46 * k)}:allf=t+u`);
    case 'oldfilm': return one(`noise=alls=${Math.round(12 + 34 * k)}:allf=t,colorchannelmixer=rr=0.42:rg=0.7:rb=0.17:gr=0.36:gg=0.63:gb=0.15:br=0.26:bg=0.5:bb=0.12,eq=eval=frame:brightness='${r3(0.09 * k)}*sin(t*37)*sin(t*11)',vignette=angle=${r3(0.4 + 0.6 * k)}`);
    case 'bars': { const bh = even(h * 0.2 * k); return one(`drawbox=x=0:y=0:w=iw:h=${bh}:c=black:t=fill,drawbox=x=0:y=ih-${bh}:w=iw:h=${bh}:c=black:t=fill`); }
    case 'frame': return one(`drawbox=x=0:y=0:w=iw:h=ih:c=white:t=${px(90)}`);
    case 'leak': return [`${a}format=gbrp${L('a')}`, `gradients=s=${even(w / 6)}x${even(h / 6)}:r=30:n=4:c0=black:c1=0xff5a1e:c2=black:c3=0xffb347:speed=0.012,scale=${w}:${h},gblur=sigma=40,format=gbrp${L('b')}`, `${L('a')}${L('b')}blend=all_mode=screen:all_opacity=${r3(0.85 * k)}:shortest=1${b}`];
    case 'flicker': return one(`eq=eval=frame:brightness='${r3(0.22 * k)}*sin(t*41)*sin(t*17)'`);
    case 'strobe': return one(`eq=eval=frame:brightness='${r3(0.7 * k)}*lt(mod(t,0.25),0.06)'`);
    case 'glitch': return one(`rgbashift=rh=-${px(60)}:bh=${px(60)}:gv=${px(18)}:enable='lt(mod(t,0.9),0.12)+between(mod(t,1.7),0.6,0.68)',noise=alls=${Math.round(60 * k)}:allf=t:enable='lt(mod(t,0.9),0.12)',hue=h=70:enable='between(mod(t,1.7),0.6,0.65)'`);
    case 'rgb': return one(`rgbashift=rh=-${px(30)}:bh=${px(30)}`);
    case 'vhs': return one(`rgbashift=rh=-${px(14)}:bh=${px(14)},gblur=sigma=${r3(0.1 + 1.4 * k)}:sigmaV=0.1,eq=saturation=${r3(1 + 0.4 * k)}:contrast=${r3(1 - 0.08 * k)},noise=alls=${Math.round(28 * k)}:allf=t,drawgrid=w=iw+2:h=6:t=2:c=black@${r3(0.28 * k)}`);
    case 'crt': return one(`lenscorrection=k1=${r3(-0.1 * k)}:k2=${r3(-0.05 * k)},rgbashift=rh=-${px(8)}:bh=${px(8)},drawgrid=w=iw+2:h=5:t=2:c=black@${r3(0.5 * k)},vignette=angle=${r3(0.4 + 0.4 * k)}`);
    case 'pixel': { const n = Math.max(4, Math.round(70 * k * (w / 1080))); return one(`scale=${Math.max(8, Math.round(w / n))}:${Math.max(8, Math.round(h / n))}:flags=area,scale=${w}:${h}:flags=neighbor`); }
    case 'static': return one(`noise=alls=${Math.round(100 * k)}:allf=t+u`);
    case 'shake': { const z = 1 + 0.14 * k; return one(`scale=${even(w * z)}:${even(h * z)},crop=${w}:${h}:x='(iw-ow)/2*(1+0.9*sin(t*47)*cos(t*13))':y='(ih-oh)/2*(1+0.9*sin(t*53+1)*cos(t*17))'`); }
    case 'pulse': return one(zoomBy(`1.01+${r3(0.22 * k)}*pow(1-mod(t,0.5)/0.5,2)`, w, h));
    case 'wave': { const z = 1 + 0.12 * k; return one(`scale=${even(w * z)}:${even(h * z)},crop=${w}:${h}:x='(iw-ow)/2*(1+sin(t*2.1))':y='(ih-oh)/2*(1+cos(t*1.7))'`); }
    case 'trails': return one(`tmix=frames=${Math.round(3 + 9 * k)}`);
    case 'echo': return one(`lagfun=decay=${r3(0.82 + 0.15 * k)}`);
    case 'poster': { const n = Math.round(30 + 60 * k); const top = Math.floor(255 / n) * n; const c = `'trunc(val/${n})*${n}*255/${top}'`; return one(`format=gbrp,lutrgb=r=${c}:g=${c}:b=${c}`); }
    case 'comic': return mix('edgedetect=low=0.06:high=0.18:mode=wires,negate', 'multiply', 0.35 + 0.65 * k, 'eq=saturation=1.5:contrast=1.15');
    case 'sketch': return mix('edgedetect=low=0.04:high=0.12:mode=wires,negate', 'normal', 1 - k);
    case 'invert': return k > 0.99 ? one('format=gbrp,negate') : mix('negate', 'normal', 1 - k);
    case 'night': return one(`hue=s=0,eq=contrast=1.3:brightness=0.06,colorchannelmixer=rr=0.15:gg=1.05:bb=0.2,noise=alls=${Math.round(40 * k)}:allf=t,vignette=angle=${r3(0.4 + 0.6 * k)}`);
    case 'heat': return one('format=yuv444p,pseudocolor=preset=turbo');
    case 'mirror': return [`${a}split${L('a')}${L('b')}`, `${L('a')}crop=iw/2:ih:0:0${L('c')}`, `${L('b')}crop=iw/2:ih:0:0,hflip${L('d')}`, `${L('c')}${L('d')}hstack${b}`];
    case 'mirrorv': return [`${a}split${L('a')}${L('b')}`, `${L('a')}crop=iw:ih/2:0:0${L('c')}`, `${L('b')}crop=iw:ih/2:0:0,vflip${L('d')}`, `${L('c')}${L('d')}vstack${b}`];
    case 'split2': case 'split3': { const n = e.id === 'split2' ? 2 : 3; const l = Array.from({ length: n }, (_, i) => L(`s${i}`)).join(''); return [`${a}crop=iw:${even(h / n)},split=${n}${l}`, `${l}vstack=inputs=${n},scale=${w}:${h}${b}`]; }
    case 'split4': return [`${a}scale=${even(w / 2)}:${even(h / 2)},split=4${L('a')}${L('b')}${L('c')}${L('d')}`, `${L('a')}${L('b')}hstack${L('e')}`, `${L('c')}${L('d')}hstack${L('f')}`, `${L('e')}${L('f')}vstack,scale=${w}:${h}${b}`];
    case 'fisheye': return one(`lenscorrection=k1=${r3(0.45 * k)}:k2=${r3(0.25 * k)}`);
    default: return one('null');
  }
}

/** Flips, colour and effects on a w×h picture, from label a to label b. */
export function lookGraph(fx: Fx | null | undefined, a: string, b: string, files: FxFiles, size: Size): string[] {
  const flat = [fx?.flipH && 'hflip', fx?.flipV && 'vflip', ...(fx ? files.cube(fx) : [])].filter(Boolean) as string[];
  const list = fx?.effects || [];
  const out: string[] = [];
  let cur = a;
  if (flat.length || !list.length) { const n = list.length ? `[${files.uid()}]` : b; out.push(`${cur}${flat.length ? flat.join(',') : 'null'}${n}`); cur = n; }
  list.forEach((e, i) => { const u = files.uid(); const n = i === list.length - 1 ? b : `[${u}z]`; out.push(...effect(e, cur, n, u, size)); cur = n; });
  return out;
}
export const changesPicture = (fx?: Fx | null) => !!fx && !!(fx.flipH || fx.flipV || fx.lut || fx.effects?.length || gradeOf(fx) || moves(fx) || (fx.opacity ?? 1) < 1);
export const changesSound = (fx?: Fx | null) => !!fx && !!(fx.voice || fx.fadeIn || fx.fadeOut || fx.pan || fx.eq || fx.comp || fx.reverb || fx.pitch);

/** Voice, left / right and fades for a sound that lasts `len` (starts with a comma, or is empty). */
/** the sound studio: equalizer, compressor, pitch (the length stays), room */
export function studioChain(fx: Fx): string {
  const out: string[] = [];
  const [lo, mid, hi] = fx.eq || [0, 0, 0];
  if (lo) out.push(`equalizer=f=110:t=q:w=0.8:g=${lo}`);
  if (mid) out.push(`equalizer=f=1400:t=q:w=1:g=${mid}`);
  if (hi) out.push(`equalizer=f=7500:t=q:w=0.8:g=${hi}`);
  if (fx.comp) { const k = fx.comp / 100; out.push(`acompressor=threshold=${r3(-8 - 22 * k)}dB:ratio=${r3(1.5 + 6.5 * k)}:attack=8:release=140:makeup=${r3(1 + 2.5 * k)}`); }
  if (fx.pitch) out.push(`rubberband=pitch=${Math.pow(2, fx.pitch / 12).toFixed(4)}:formant=preserved`);
  if (fx.reverb) { const k = fx.reverb / 100; out.push(`aecho=0.85:${r3(0.9 - 0.25 * k)}:${[43, 71, 109, 157, 211].join('|')}:${[0.5, 0.42, 0.35, 0.27, 0.2].map(d => r3(d * k)).join('|')}`); }
  return out.length ? `${out.join(',')},aresample=48000` : '';
}
export function soundChain(fx: Fx | null | undefined, len: number): string {
  if (!fx) return '';
  const v = VOICES.find(x => x.id === fx.voice)?.af;
  const p = fx.pan || 0;
  return [v && `${v},aresample=48000`, studioChain(fx), p && `pan=stereo|c0=${r3(Math.min(1, 1 - p))}*c0|c1=${r3(Math.min(1, 1 + p))}*c1`,
    fx.fadeIn && `afade=t=in:d=${r3(Math.min(fx.fadeIn, len))}`, fx.fadeOut && `afade=t=out:st=${r3(Math.max(0, len - fx.fadeOut))}:d=${r3(Math.min(fx.fadeOut, len))}`].filter(Boolean).map(x => `,${x as string}`).join('');
}

/** The movement as points: every picture of the video (fewer for very long blocks). */
function track(fx: Fx | null | undefined, at: number, len: number, get: (p: Pose) => number, from = 0, whole = len): Array<[number, number]> {
  const n = Math.min(900, Math.max(2, Math.ceil(len * 30)));
  return Array.from({ length: n + 1 }, (_, i) => { const t = (i / n) * len; return [r3(at + t), get(poseAt(fx, from + Math.min(t, len - 0.0005), whole))]; });
}

/**
 * A picture w×h (label a) moved over a base: turned, sized, see-through, its middle at cx, cy (pixels). `at` = when it
 * starts in the base's time (its own times must already be shifted by it).
 */
export function poseGraph(fx: Fx | null | undefined, a: string, base: string, b: string, files: FxFiles, o: { w: number; h: number; cx: number; cy: number; at: number; len: number; size: Size; /** shown only while it lasts */ always?: boolean; /** a part of a longer block */ from?: number; whole?: number }): string[] {
  const u = files.uid();
  const P = (get: (p: Pose) => number) => track(fx, o.at, o.len, get, o.from, o.whole);
  const rot = P(p => (p.r * Math.PI) / 180);
  const sc = P(p => p.s);
  const op = P(p => p.o);
  const turns = rot.some(p => Math.abs(p[1]) > 0.0005);
  const sizes = sc.some(p => Math.abs(p[1] - 1) > 0.0005);
  const fades = op.some(p => p[1] < 0.999);
  const chain: string[] = [];
  let { w, h } = o;
  if (turns || fades) chain.push('format=rgba');
  const before: string[] = [];
  if (fades && op.some(p => Math.abs(p[1] - op[0][1]) > 0.004)) {
    // how much it shows, over time: a tiny grey picture that gets brighter and darker, multiplied into its see-through
    // part (this ffmpeg ignores commands sent to one filter by its name)
    before.push(`${a}format=rgba,split[${u}a][${u}b]`, `[${u}b]alphaextract[${u}c]`,
      `color=white:s=2x2:r=30:d=${r3(o.len + 0.5)},format=gray,setpts=PTS+${r3(o.at)}/TB,geq=lum='255*clip(${curveExpr(op).replace(/\bt\b/g, 'T')},0,1)',scale=${w}:${h}:flags=neighbor[${u}d]`,
      `[${u}c][${u}d]blend=all_mode=multiply:shortest=1[${u}e]`, `[${u}a][${u}e]alphamerge[${u}f]`);
    a = `[${u}f]`;
  } else if (fades) chain.push(`colorchannelmixer=aa=${r3(op[0][1])}`);
  if (turns) { const d = even(Math.hypot(w, h)); chain.push(`rotate=a='${curveExpr(rot)}':ow=${d}:oh=${d}:c=black@0`); w = d; h = d; }
  if (sizes) { const s = curveExpr(sc); chain.push(`scale=w='max(2,trunc(${w}*(${s})/2)*2)':h='max(2,trunc(${h}*(${s})/2)*2)':eval=frame`); }
  const x = curveExpr(P(p => o.cx + p.x * o.size.w));
  const y = curveExpr(P(p => o.cy + p.y * o.size.h));
  return [...before, `${a}${chain.length ? chain.join(',') : 'null'}[${u}p]`,
    `${base}[${u}p]overlay=x='(${x})-w/2':y='(${y})-h/2':eval=frame:eof_action=${o.always ? 'repeat' : 'pass'}${o.always ? '' : `:enable='gte(t,${r3(o.at)})*lt(t,${r3(o.at + o.len)})'`}${b}`];
}

/** White where the shape is (a still mask, w×h, `len` seconds). null = the whole picture. */
export function maskGraph(shape: string | undefined, b: string, w: number, h: number, len: number, draw?: Array<[number, number]>): string | null {
  if (!shape || !SHAPES.some(s => s.id === shape)) return null;
  const poly = shape === 'drawn' && draw && draw.length >= 3 ? draw : polygonOf(shape);
  const inside = shape === 'circle' ? 'lte(pow((X-W/2)/(W/2),2)+pow((Y-H/2)/(H/2),2),1)'
    : shape === 'round' ? 'lte(hypot(max(0,abs(X-W/2)-0.38*W)/(0.12*W),max(0,abs(Y-H/2)-0.38*H)/(0.12*H)),1)'
      : `mod(${poly.map(([x0, y0], i) => { const [x1, y1] = poly[(i + 1) % poly.length]; return Math.abs(y1 - y0) < 1e-6 ? '0' : `not(eq(gt(${r4(y0)}*H,Y),gt(${r4(y1)}*H,Y)))*lt(X,((${r4((x1 - x0) / (y1 - y0))})*(Y/H-${r4(y0)})+${r4(x0)})*W)`; }).join('+')},2)`;
  // drawn twice as big, then made smaller: soft edges
  return `color=black:s=${w * 2}x${h * 2}:r=30:d=0.04,format=gray,geq=lum='255*${inside}',scale=${w}:${h}:flags=area,loop=loop=-1:size=1:start=0,setpts=N/30/TB,trim=duration=${r3(len + 0.1)}${b}`;
}

/** What a pro transition does on top of its crossfade, while it lasts. */
export function transitionLook(type: string, t0: number, d: number): string {
  const on = (a: number, b: number) => `enable='between(t,${r3(t0 + a * d)},${r3(t0 + b * d)})'`;
  const all = on(0, 1);
  const p = `clip((t-${r3(t0)})/${r3(d)},0,1)`;
  const up = `sin(PI*${p})`;
  switch (type) {
    case 'whipleft': case 'whipright': return `avgblur=sizeX=26:sizeY=1:${on(0, 0.2)},avgblur=sizeX=90:sizeY=1:${on(0.2, 0.8)},avgblur=sizeX=26:sizeY=1:${on(0.8, 1)}`;
    case 'whipup': case 'whipdown': return `avgblur=sizeX=1:sizeY=26:${on(0, 0.2)},avgblur=sizeX=1:sizeY=90:${on(0.2, 0.8)},avgblur=sizeX=1:sizeY=26:${on(0.8, 1)}`;
    case 'zoomblur': case 'blurfade': return `gblur=sigma=9:${on(0, 0.25)},gblur=sigma=26:${on(0.25, 0.75)},gblur=sigma=9:${on(0.75, 1)}`;
    case 'spin': case 'spinback': return `rotate=a='${type === 'spin' ? '' : '-'}2*PI*(0.5-0.5*cos(PI*${p}))':c=black:${all},gblur=sigma=8:${on(0.2, 0.8)}`;
    case 'leak': return `eq=eval=frame:brightness='0.28*${up}':gamma_r='1+1.1*${up}':gamma_b='1-0.45*${up}':${all}`;
    case 'burn': return `eq=eval=frame:brightness='0.5*${up}':contrast='1+0.7*${up}':gamma_r='1+1.8*${up}':gamma_g='1+0.35*${up}':gamma_b='1-0.7*${up}':${all}`;
    case 'glow': return `gblur=sigma=14:${on(0.15, 0.85)},eq=eval=frame:brightness='0.4*${up}':${all}`;
    case 'glitch': return `rgbashift=rh=-38:bh=38:gv=10:${on(0, 0.35)},rgbashift=rh=26:bh=-26:${on(0.35, 0.7)},hue=h=60:${on(0.4, 0.55)},noise=alls=50:allf=t:${all}`;
    case 'rgb': return `rgbashift=rh=-16:bh=16:${on(0, 0.25)},rgbashift=rh=-40:bh=40:${on(0.25, 0.75)},rgbashift=rh=-16:bh=16:${on(0.75, 1)}`;
    case 'vhs': return `rgbashift=rh=-20:bh=20:${all},noise=alls=45:allf=t:${all},eq=saturation=1.5:${all}`;
    case 'static': return `noise=alls=100:allf=t+u:${all}`;
    case 'negative': return `negate=${on(0.3, 0.7)}`;
    case 'mono': return `hue=s=0:${all}`;
    default: return '';
  }
}

/** The swish under a transition, loudest in its middle. */
export function whooshGraph(d: number, t0: number, b: string): string {
  const len = Math.max(0.45, d * 1.6);
  const ms = Math.max(0, Math.round((t0 + d / 2 - len * 0.55) * 1000));
  return `anoisesrc=d=${r3(len)}:c=pink:r=48000:a=0.7,highpass=f=350,lowpass=f=5200,afade=t=in:d=${r3(len * 0.55)}:curve=exp,afade=t=out:st=${r3(len * 0.55)}:d=${r3(len * 0.45)}:curve=qsin,${STEREO},adelay=${ms}|${ms}${b}`;
}

const tempo = (s: number) => {
  const out: string[] = [];
  let x = s;
  while (x < 0.5) { out.push('atempo=0.5'); x /= 0.5; }
  while (x > 4) { out.push('atempo=4'); x /= 4; }
  out.push(`atempo=${r4(x)}`);
  return out.join(',');
};
export const changesTime = (fx?: Fx | null) => !!fx && !!(fx.speed || fx.ramp || fx.reverse || fx.still);
const EVEN = 'crop=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1';

/** A part of a file → its own file, played at your speed / backwards / frozen. Returns the commands to run, in order. */
export function timeSteps(file: string, start: number, end: number, hasAudio: boolean, fx: Fx, dir: string, name: string): { steps: string[][]; file: string; len: number; hasAudio: boolean } {
  const out = path.join(dir, `${name}.mp4`);
  const len = r3(playLen(start, end, fx));
  if (fx.still) {
    const png = path.join(dir, `${name}.png`);
    return { file: out, len, hasAudio: false, steps: [
      [...HEAD, '-ss', String(r3(Math.max(0, start))), '-i', file, '-frames:v', '1', '-update', '1', png],
      [...HEAD, '-loop', '1', '-framerate', '30', '-t', String(len), '-i', png, '-f', 'lavfi', '-t', String(len), '-i', 'anullsrc=r=48000:cl=stereo', '-vf', `${EVEN},format=yuv420p`, ...ENC, out]] };
  }
  const steps: string[][] = [];
  let src = file;
  let from = start;
  if (fx.reverse) {
    // backwards in pieces of 3 s: turning a long video round at once would fill the memory
    const n = Math.max(1, Math.ceil((end - start) / 3));
    const list: string[] = [];
    for (let i = n - 1; i >= 0; i--) {
      const part = path.join(dir, `${name}-r${i}.mp4`);
      steps.push([...HEAD, '-ss', String(r3(start + ((end - start) * i) / n)), '-t', String(r3((end - start) / n)), '-i', file, '-vf', `fps=30,${EVEN},reverse`, ...(hasAudio ? ['-af', `${STEREO},areverse`] : ['-an']), ...ENC, part]);
      list.push(part);
    }
    src = path.join(dir, `${name}-rev.mp4`);
    from = 0;
    steps.push([...HEAD, ...list.flatMap(p => ['-i', p]), '-filter_complex', `${list.map((_, i) => `[${i}:v]${hasAudio ? `[${i}:a]` : ''}`).join('')}concat=n=${n}:v=1:a=${hasAudio ? 1 : 0}[v]${hasAudio ? '[a]' : ''}`, '-map', '[v]', ...(hasAudio ? ['-map', '[a]'] : []), ...ENC, src]);
    if (!fx.speed && !fx.ramp) return { steps, file: src, len, hasAudio };
  }
  const parts = speedParts(0, end - start, fx);
  const pts: Array<[number, number]> = [...parts.map((p): [number, number] => [r3(p.from), p.at]), [r3(end - start), len]];
  const smooth = fx.smooth === 'flow' ? 'minterpolate=fps=30:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1,' : fx.smooth === 'blend' ? 'minterpolate=fps=30:mi_mode=blend,' : '';
  const f = [`[0:v]setpts=PTS-STARTPTS,setpts='(${curveExpr(pts, 'T')})/TB',${smooth}fps=30,${EVEN}[v]`];
  if (hasAudio) {
    if (parts.length === 1) f.push(`[0:a]${STEREO},asetpts=PTS-STARTPTS,${tempo(parts[0].speed)}[a]`);
    else f.push(`[0:a]${STEREO},asetpts=PTS-STARTPTS,asplit=${parts.length}${parts.map((_, i) => `[p${i}]`).join('')}`, ...parts.map((p, i) => `[p${i}]atrim=${r3(p.from)}:${r3(p.to)},asetpts=PTS-STARTPTS,${tempo(p.speed)}[q${i}]`), `${parts.map((_, i) => `[q${i}]`).join('')}concat=n=${parts.length}:v=0:a=1[a]`);
  }
  steps.push([...HEAD, '-ss', String(r3(from)), '-t', String(r3(end - start)), '-i', src, '-filter_complex', f.join(';'), '-map', '[v]', ...(hasAudio ? ['-map', '[a]'] : []), '-t', String(len), ...ENC, out]);
  return { steps, file: out, len, hasAudio };
}

/** A finished piece of the main track (already the Reel's size) with its colour, effects, movement and sound. */
export function pieceArgs(file: string, len: number, fx: Fx, files: FxFiles, size: Size, out: string): string[] {
  const f: string[] = [];
  if (changesPicture(fx)) {
    f.push(...lookGraph(fx, '[0:v]', '[lk]', files, size));
    if (moves(fx) || (fx.opacity ?? 1) < 1) {
      f.push(`color=black:s=${size.w}x${size.h}:r=30:d=${r3(len)},format=yuv420p[bg]`);
      f.push(...poseGraph(fx, '[lk]', '[bg]', '[ps]', files, { w: size.w, h: size.h, cx: size.w / 2, cy: size.h / 2, at: 0, len, size, always: true }), '[ps]format=yuv420p,setsar=1[v]');
    } else f.push('[lk]format=yuv420p,setsar=1[v]');
  } else f.push('[0:v]null[v]');
  f.push(`[0:a]${STEREO}${soundChain(fx, len)},apad,atrim=0:${r3(len)}[a]`);
  return [...HEAD, '-i', file, '-filter_complex', f.join(';'), '-map', '[v]', '-map', '[a]', '-t', String(r3(len)), ...ENC, out];
}

export const blendOf = (id?: string) => BLENDS.find(b => b.id === id);

/** A transition the timeline asks for. */
export function readJoin(raw: unknown, known: (id: string) => boolean): Join {
  const x = (raw || {}) as Record<string, unknown>;
  const d = typeof x.d === 'number' && Number.isFinite(x.d) ? Math.min(3, Math.max(0, x.d)) : 0;
  return d > 0.03 && typeof x.type === 'string' && known(x.type) ? { type: x.type, d: r3(d), whoosh: x.whoosh === true } : { type: 'cut', d: 0, whoosh: x.whoosh === true };
}
