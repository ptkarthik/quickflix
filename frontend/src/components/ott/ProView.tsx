'use client';
import React, { useEffect, useMemo, useState } from 'react';
import { LOOKS, bandMatrix, gradeOf, moves, poseAt, stagesOf, type EffectUse, type Fx, type Grade } from '@/lib/pro-core';
import { useClock, type Clock } from '@/lib/reelTimeline';

/* The editing tools as the preview shows them: the same numbers the video is made with (lib/pro-core). */

/** An SVG filter with exactly the colours of the finished video: curves, matrix, curves. */
export function GradeFilter({ id, g, lut }: { id: string; g: Grade | null; /** your colour table's nearest matrix */ lut?: number[] | null }) {
  const s = useMemo(() => (g ? stagesOf(g) : null), [g]);
  const bm = useMemo(() => bandMatrix(g?.bands), [g]);
  const row = (t: number[]) => t.map(v => v.toFixed(4)).join(' ');
  const curves = (t: number[][]) => <feComponentTransfer><feFuncR type="table" tableValues={row(t[0])} /><feFuncG type="table" tableValues={row(t[1])} /><feFuncB type="table" tableValues={row(t[2])} /></feComponentTransfer>;
  return (
    <filter id={id} colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
      {s && <>{curves(s.pre)}<feColorMatrix type="matrix" values={[0, 1, 2].map(r => `${s.matrix.slice(r * 3, r * 3 + 3).map(v => v.toFixed(4)).join(' ')} 0 0`).join(' ') + ' 0 0 0 1 0'} />{curves(s.post)}{bm && <feColorMatrix type="matrix" values={[0, 1, 2].map(r => `${bm.slice(r * 4, r * 4 + 3).join(' ')} 0 ${bm[r * 4 + 3]}`).join(' ') + ' 0 0 0 1 0'} />}</>}
      {lut && <feColorMatrix type="matrix" values={[0, 1, 2].map(r => `${lut.slice(r * 4, r * 4 + 3).join(' ')} 0 ${lut[r * 4 + 3]}`).join(' ') + ' 0 0 0 1 0'} />}
      {!s && !lut && <feOffset />}
    </filter>
  );
}
const Defs = ({ children }: { children: React.ReactNode }) => <svg aria-hidden width="0" height="0" style={{ position: 'absolute' }}><defs>{children}</defs></svg>;
/** Every ready-made look, for the small pictures in the list. */
export const LookDefs = () => <Defs>{LOOKS.map(l => <GradeFilter key={l.id} id={`look-${l.id}`} g={l.g} />)}</Defs>;

const NOISE = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2"/><feColorMatrix values="0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 1.4 0 0 0 -.2"/></filter><rect width="160" height="160" filter="url(#n)"/></svg>')}")`;
const full: React.CSSProperties = { position: 'absolute', inset: 0, pointerEvents: 'none' };

/** What an effect does right now (t seconds): a CSS filter / movement. `u` = width of the preview ÷ 1080. */
function live(list: EffectUse[], t: number, u: number): { filter: string; transform: string } {
  const f: string[] = [];
  const m: string[] = [];
  for (const e of list) {
    const k = e.k / 100;
    const split = (n: number) => f.push(`drop-shadow(${-n * k * u}px 0 0 rgba(255,0,60,.45))`, `drop-shadow(${n * k * u}px 0 0 rgba(0,200,255,.45))`);
    switch (e.id) {
      case 'blur': f.push(`blur(${(1 + 34 * k) * u}px)`); break;
      case 'glow': f.push(`brightness(${1 + 0.25 * k})`, `contrast(${1 + 0.05 * k})`); break;
      case 'dream': f.push(`brightness(${1 + 0.12 * k})`, `blur(${3 * k * u}px)`); break;
      case 'oldfilm': f.push('sepia(.9)', `brightness(${1 + 0.09 * k * Math.sin(t * 37) * Math.sin(t * 11)})`); break;
      case 'flicker': f.push(`brightness(${1 + 0.5 * k * Math.sin(t * 41) * Math.sin(t * 17)})`); break;
      case 'strobe': if (t % 0.25 < 0.06) f.push(`brightness(${1 + 2.2 * k})`); break;
      case 'glitch': if (t % 0.9 < 0.12 || (t % 1.7 > 0.6 && t % 1.7 < 0.68)) { split(60); m.push(`translateX(${8 * k * u * Math.sin(t * 90)}px)`); if (t % 1.7 > 0.6 && t % 1.7 < 0.65) f.push('hue-rotate(70deg)'); } break;
      case 'rgb': split(30); break;
      case 'vhs': split(14); f.push(`saturate(${1 + 0.4 * k})`, `contrast(${1 - 0.08 * k})`); break;
      case 'crt': split(8); break;
      case 'night': f.push('grayscale(1)', 'contrast(1.3)', 'sepia(1)', 'hue-rotate(60deg)', 'saturate(4)'); break;
      case 'poster': f.push(`contrast(${1 + 0.5 * k})`, 'saturate(1.2)'); break;
      case 'comic': f.push('saturate(1.5)', 'contrast(1.3)'); break;
      case 'sketch': f.push('grayscale(1)', 'contrast(2.4)', 'brightness(1.3)'); break;
      case 'invert': f.push(`invert(${k})`); break;
      case 'heat': f.push('hue-rotate(180deg)', 'saturate(4)', 'invert(.8)'); break;
      case 'sharpen': f.push(`contrast(${1 + 0.06 * k})`); break;
      case 'shake': { const z = 0.14 * k; m.push(`scale(${1 + z})`, `translate(${-z * 45 * Math.sin(t * 47) * Math.cos(t * 13)}%, ${-z * 45 * Math.sin(t * 53 + 1) * Math.cos(t * 17)}%)`); break; }
      case 'pulse': m.push(`scale(${1.01 + 0.22 * k * Math.pow(1 - (t % 0.5) / 0.5, 2)})`); break;
      case 'wave': { const z = 0.12 * k; m.push(`scale(${1 + z})`, `translate(${-z * 50 * Math.sin(t * 2.1)}%, ${-z * 50 * Math.cos(t * 1.7)}%)`); break; }
      default:
    }
  }
  return { filter: f.join(' '), transform: m.join(' ') };
}
const MOVING = new Set(['oldfilm', 'flicker', 'strobe', 'glitch', 'shake', 'pulse', 'wave']);

/** What lies over the picture: grain, bars, vignette … */
function Veils({ list, u }: { list: EffectUse[]; u: number }) {
  return <>{list.map(e => {
    const k = e.k / 100;
    const grain = (o: number) => <div style={{ ...full, inset: '-20%', backgroundImage: NOISE, backgroundSize: 160, opacity: o, mixBlendMode: 'overlay', animation: 'pro-grain .4s steps(4) infinite' }} />;
    const lines = (h: number, o: number) => <div style={{ ...full, backgroundImage: `repeating-linear-gradient(0deg, rgba(0,0,0,${o}) 0 ${Math.max(1, 2 * u)}px, transparent 0 ${Math.max(2, h * u)}px)` }} />;
    const dark = (o: number) => <div style={{ ...full, background: `radial-gradient(ellipse at center, transparent 42%, rgba(0,0,0,${o}) 108%)` }} />;
    const soft = (mask: string, n: number) => <div style={{ ...full, backdropFilter: `blur(${n * k * u}px)`, maskImage: mask, WebkitMaskImage: mask }} />;
    const parts: Record<string, React.ReactNode> = {
      vignette: dark(0.35 + 0.6 * k), grain: grain(0.25 + 0.6 * k), static: grain(0.5 + 0.5 * k), bars: <><div style={{ ...full, bottom: 'auto', height: `${20 * k}%`, background: '#000' }} /><div style={{ ...full, top: 'auto', height: `${20 * k}%`, background: '#000' }} /></>,
      frame: <div style={{ ...full, border: `${90 * k * u}px solid #fff` }} />, vhs: <>{grain(0.5 * k)}{lines(6, 0.28 * k)}</>, crt: <>{lines(5, 0.5 * k)}{dark(0.4 + 0.4 * k)}</>, oldfilm: <>{grain(0.4 + 0.5 * k)}{dark(0.4 + 0.5 * k)}</>, night: <>{grain(0.6 * k)}{dark(0.5 + 0.4 * k)}</>,
      leak: <div style={{ ...full, background: 'linear-gradient(115deg, rgba(255,90,30,.9), transparent 45%, rgba(255,179,71,.8))', backgroundSize: '220% 100%', opacity: 0.85 * k, mixBlendMode: 'screen', animation: 'pro-leak 4s ease-in-out infinite alternate' }} />,
      glow: <div style={{ ...full, backdropFilter: `blur(${22 * u}px) brightness(1.3)`, opacity: 0.4 * k, mixBlendMode: 'screen' }} />, dream: <div style={{ ...full, backdropFilter: `blur(${30 * u}px)`, opacity: 0.5 * k, mixBlendMode: 'lighten' }} />,
      tilt: soft('linear-gradient(#000 20%, transparent 36%, transparent 64%, #000 80%)', 30), focus: soft('radial-gradient(ellipse 50% 50% at center, transparent 45%, #000 85%)', 34),
      pixel: <div style={{ ...full, backdropFilter: `blur(${18 * k * u}px)` }} />,
    };
    return parts[e.id] ? <React.Fragment key={e.id}>{parts[e.id]}</React.Fragment> : null;
  })}</>;
}

/**
 * Anything on the stage with its look, effects and movement. `at` / `len` = when it plays in the Reel; `stage` = pixels of
 * the preview; `mid` = its middle turns and grows around itself (what lies on top), else around the frame's.
 */
export function FxWrap({ fx, clock, at, len, stage, uid, lut, children, style, shift }: { fx?: Fx | null; clock: Clock; at: number; len: number; stage: { w: number; h: number }; uid: string; lut?: number[] | null; children: React.ReactNode; style?: React.CSSProperties; /** seconds of it already played before `at` */ shift?: number }) {
  const g = useMemo(() => gradeOf(fx), [fx]);
  const list = useMemo(() => fx?.effects || [], [fx]);
  const u = stage.w / 1080;
  const anim = moves(fx) || (fx?.opacity ?? 1) < 1;
  const pose = useClock(clock, c => {
    if (!anim) return '';
    const p = poseAt(fx, Math.min(len - 0.001, Math.max(0, c.t - at)) + (shift || 0), len);
    return `${(p.x * stage.w).toFixed(2)}|${(p.y * stage.h).toFixed(2)}|${p.s.toFixed(4)}|${p.r.toFixed(2)}|${p.o.toFixed(3)}`;
  });
  const now = useClock(clock, c => { if (!list.length) return '|'; const v = live(list, list.some(e => MOVING.has(e.id)) ? c.t : 0, u); return `${v.filter}|${v.transform}`; });
  const [x, y, s, r, o] = pose.split('|');
  const [filter, transform] = now.split('|');
  const colour = g || lut ? `url(#fx-${uid})` : '';
  const flip = `${fx?.flipH ? ' scaleX(-1)' : ''}${fx?.flipV ? ' scaleY(-1)' : ''}`;
  const mirror = list.find(e => e.id === 'mirror' || e.id === 'mirrorv')?.id;
  let inner = <div style={{ position: 'absolute', inset: 0, filter: [colour, filter].filter(Boolean).join(' ') || undefined, transform: `${transform}${flip}`.trim() || undefined }}>{children}</div>;
  if (mirror) {
    const half: React.CSSProperties = mirror === 'mirror' ? { width: '50%', height: '100%' } : { width: '100%', height: '50%' };
    inner = <div style={{ position: 'absolute', left: 0, top: 0, overflow: 'hidden', ...half, ...({ WebkitBoxReflect: mirror === 'mirror' ? 'right' : 'below' } as React.CSSProperties) }}><div style={{ position: 'absolute', left: 0, top: 0, width: mirror === 'mirror' ? '200%' : '100%', height: mirror === 'mirror' ? '100%' : '200%' }}>{inner}</div></div>;
  }
  return (
    <div style={{ position: 'absolute', inset: 0, ...style, ...(pose ? { transform: `translate(${x}px, ${y}px) rotate(${r}deg) scale(${s})`, opacity: Number(o) } : {}) }}>
      {colour && <Defs><GradeFilter id={`fx-${uid}`} g={g} lut={lut} /></Defs>}
      {inner}
      {list.length > 0 && <Veils list={list} u={u} />}
    </div>
  );
}

/* ───────────── transitions ───────────── */

interface Two { a: React.CSSProperties; b: React.CSSProperties; /** a colour over both */ veil?: { c: string; o: number } }
const pct = (n: number) => `${(n * 100).toFixed(2)}%`;
/** How the two pieces look `p` (0 → 1) of the way through. */
export function transitionView(type: string, p: number): Two {
  const q = 1 - p;
  const up = Math.sin(Math.PI * p);
  const fade: Two = { a: {}, b: { opacity: p } };
  const clip = (c: string): Two => ({ a: {}, b: { clipPath: c } });
  const slide = (x: number, y: number, blur = ''): Two => ({ a: { transform: `translate(${pct(x * p)}, ${pct(y * p)})`, filter: blur || undefined }, b: { transform: `translate(${pct(-x * q)}, ${pct(-y * q)})`, filter: blur || undefined } });
  const both = (t: Two, css: React.CSSProperties): Two => ({ ...t, a: { ...t.a, ...css }, b: { ...t.b, ...css } });
  const mask = (m: string): Two => ({ a: {}, b: { maskImage: m, WebkitMaskImage: m } });
  const edge = (dir: string) => mask(`linear-gradient(${dir}, #000 ${(p * 140 - 40).toFixed(1)}%, transparent ${(p * 140).toFixed(1)}%)`);
  const dip = (c: string): Two => ({ a: { opacity: p < 0.5 ? 1 : 0 }, b: { opacity: p < 0.5 ? 0 : 1 }, veil: { c, o: p < 0.5 ? p * 2 : q * 2 } });
  const top: React.CSSProperties = { zIndex: 2 };
  switch (type) {
    case 'fadeblack': case 'blink': return dip('#000');
    case 'fadewhite': case 'flash': return dip('#fff');
    case 'fadegrays': return both(fade, { filter: `grayscale(${up})` });
    case 'zoomin': return { a: { transform: `scale(${1 + Math.min(1, p * 2) * 1.2})`, filter: `blur(${p * 2}px)` }, b: { opacity: Math.max(0, p * 2 - 1) } };
    case 'zoomblur': return { a: { transform: `scale(${1 + Math.min(1, p * 2) * 1.6})`, filter: `blur(${up * 7}px)` }, b: { opacity: Math.max(0, p * 2 - 1), filter: `blur(${up * 6}px)` } };
    case 'spin': case 'spinback': return both(fade, { transform: `rotate(${(type === 'spin' ? 1 : -1) * 180 * (1 - Math.cos(Math.PI * p))}deg)`, filter: `blur(${up * 2}px)` });
    case 'blurfade': case 'hblur': return both(fade, { filter: `blur(${up * 7}px)` });
    case 'leak': return { ...both(fade, { filter: `brightness(${1 + up * 0.4}) sepia(${up * 0.5})` }), veil: { c: '#ff7a2b', o: up * 0.3 } };
    case 'burn': return { ...both(fade, { filter: `brightness(${1 + up}) contrast(${1 + up * 0.7})` }), veil: { c: '#ff4a10', o: up * 0.5 } };
    case 'glow': return both(fade, { filter: `brightness(${1 + up * 0.9}) blur(${up * 4}px)` });
    case 'rgb': case 'vhs': case 'static': return both(fade, { filter: `drop-shadow(${-9 * up}px 0 0 rgba(255,0,60,.6)) drop-shadow(${9 * up}px 0 0 rgba(0,220,255,.6)) contrast(${1 + up * 0.3})` });
    case 'negative': return both(fade, { filter: p > 0.3 && p < 0.7 ? 'invert(1)' : 'none' });
    case 'mono': return both(fade, { filter: 'grayscale(1)' });
    case 'pixelize': return both(fade, { filter: `blur(${up * 9}px) contrast(${1 + up * 0.4})` });
    case 'whipleft': return slide(-1, 0, `blur(${up * 5}px)`);
    case 'whipright': return slide(1, 0, `blur(${up * 5}px)`);
    case 'whipup': return slide(0, -1, `blur(${up * 5}px)`);
    case 'whipdown': return slide(0, 1, `blur(${up * 5}px)`);
    case 'slideleft': return slide(-1, 0);
    case 'slideright': return slide(1, 0);
    case 'slideup': return slide(0, -1);
    case 'slidedown': return slide(0, 1);
    case 'smoothleft': return edge('to left');
    case 'smoothright': return edge('to right');
    case 'smoothup': return edge('to top');
    case 'smoothdown': return edge('to bottom');
    case 'wipeleft': return clip(`inset(0 0 0 ${pct(q)})`);
    case 'wiperight': return clip(`inset(0 ${pct(q)} 0 0)`);
    case 'wipeup': return clip(`inset(${pct(q)} 0 0 0)`);
    case 'wipedown': return clip(`inset(0 0 ${pct(q)} 0)`);
    case 'wipetl': return { a: { ...top, clipPath: `inset(0 ${pct(p)} ${pct(p)} 0)` }, b: {} };
    case 'wipetr': return { a: { ...top, clipPath: `inset(0 0 ${pct(p)} ${pct(p)})` }, b: {} };
    case 'wipebl': return { a: { ...top, clipPath: `inset(${pct(p)} ${pct(p)} 0 0)` }, b: {} };
    case 'wipebr': return { a: { ...top, clipPath: `inset(${pct(p)} 0 0 ${pct(p)})` }, b: {} };
    case 'diagtl': return edge('to top left');
    case 'diagtr': return edge('to top right');
    case 'diagbl': return edge('to bottom left');
    case 'diagbr': return edge('to bottom right');
    case 'radial': return mask(`conic-gradient(#000 ${(p * 360).toFixed(1)}deg, transparent ${(p * 360 + 8).toFixed(1)}deg)`);
    case 'circleopen': return clip(`circle(${pct(p * 0.78)} at 50% 50%)`);
    case 'circleclose': return { a: { ...top, clipPath: `circle(${pct(q * 0.78)} at 50% 50%)` }, b: {} };
    case 'circlecrop': return p < 0.5 ? { a: { clipPath: `circle(${pct((1 - p * 2) * 0.78)} at 50% 50%)` }, b: { opacity: 0 } } : { a: { opacity: 0 }, b: { clipPath: `circle(${pct((p * 2 - 1) * 0.78)} at 50% 50%)` } };
    case 'rectcrop': return p < 0.5 ? { a: { clipPath: `inset(${pct(p)})` }, b: { opacity: 0 } } : { a: { opacity: 0 }, b: { clipPath: `inset(${pct(q)})` } };
    case 'vertopen': return clip(`inset(0 ${pct(q / 2)})`);
    case 'vertclose': return { a: { ...top, clipPath: `inset(0 ${pct(p / 2)})` }, b: {} };
    case 'horzopen': return clip(`inset(${pct(q / 2)} 0)`);
    case 'horzclose': return { a: { ...top, clipPath: `inset(${pct(p / 2)} 0)` }, b: {} };
    case 'hlslice': case 'hrslice': return mask(`repeating-linear-gradient(to ${type === 'hlslice' ? 'left' : 'right'}, #000 0 ${(p * 10).toFixed(2)}%, transparent 0 10%)`);
    case 'glitch': return both(mask(`repeating-linear-gradient(to left, #000 0 ${(p * 10).toFixed(2)}%, transparent 0 10%)`), { filter: `drop-shadow(${-12 * up}px 0 0 rgba(255,0,60,.7)) drop-shadow(${12 * up}px 0 0 rgba(0,220,255,.7))` });
    case 'vuslice': case 'vdslice': return mask(`repeating-linear-gradient(to ${type === 'vuslice' ? 'top' : 'bottom'}, #000 0 ${(p * 10).toFixed(2)}%, transparent 0 10%)`);
    case 'squeezeh': return { a: { ...top, transform: `scaleY(${q})` }, b: {} };
    case 'squeezev': return { a: { ...top, transform: `scaleX(${q})` }, b: {} };
    default: return fade;
  }
}

/** A transition playing in a small tile (over and over while you point at it). */
export function TransitionTile({ type, a, b }: { type: string; a?: string; b?: string }) {
  const [on, setOn] = useState(false);
  const [p, setP] = useState(0.5);
  useEffect(() => {
    if (!on) return;
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => { const t = ((now - t0) / 900) % 1.5; setP(Math.min(1, t)); raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [on]);
  const v = transitionView(type, on ? p : 0.45);
  const pic = (src: string | undefined, c: string): React.CSSProperties => ({ position: 'absolute', inset: 0, background: src ? `center / cover url("${src}")` : c });
  return (
    <span onPointerEnter={() => setOn(true)} onPointerLeave={() => setOn(false)} className="relative block h-12 w-full overflow-hidden rounded-t bg-black">
      <span style={{ ...pic(a, 'linear-gradient(135deg,#334155,#64748b)'), ...v.a }} />
      <span style={{ ...pic(b, 'linear-gradient(135deg,#be185d,#f59e0b)'), ...v.b }} />
      {v.veil && <span style={{ position: 'absolute', inset: 0, background: v.veil.c, opacity: v.veil.o }} />}
    </span>
  );
}
