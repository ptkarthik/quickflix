'use client';
/* eslint-disable @next/next/no-img-element -- rasterised by html-to-image; pictures come in already proxied */
import React, { CSSProperties, useLayoutEffect, useRef } from 'react';
import { CoverData, SIZES, SizeId } from '@/lib/personalCover';

export interface Palette { id: string; name: string; bg: string; bg2: string; ac: string; ink: string; /** text on the accent colour */ on: string }
export const PALETTES: Palette[] = [
  { id: 'night', name: 'Night & yellow', bg: '#0b0d17', bg2: '#27306b', ac: '#ffd21f', ink: '#ffffff', on: '#111111' },
  { id: 'red', name: 'Red alert', bg: '#16040a', bg2: '#a30d24', ac: '#ff3b3b', ink: '#ffffff', on: '#ffffff' },
  { id: 'teal', name: 'Teal & orange', bg: '#04191d', bg2: '#0c6d72', ac: '#ff8a1f', ink: '#ffffff', on: '#141414' },
  { id: 'magenta', name: 'Neon pink', bg: '#12051f', bg2: '#6a1b9a', ac: '#ff2fa0', ink: '#ffffff', on: '#ffffff' },
  { id: 'lime', name: 'Black & lime', bg: '#070a06', bg2: '#25401a', ac: '#b8ff2c', ink: '#ffffff', on: '#0c1405' },
  { id: 'sky', name: 'Blue sky', bg: '#041430', bg2: '#1565d8', ac: '#39d0ff', ink: '#ffffff', on: '#04162b' },
  { id: 'cream', name: 'Cream paper', bg: '#f4ead6', bg2: '#e3cfa6', ac: '#c8201f', ink: '#1b1410', on: '#ffffff' },
  { id: 'mono', name: 'Black & white', bg: '#0c0c0c', bg2: '#4a4a4a', ac: '#f2f2f2', ink: '#ffffff', on: '#111111' },
];
const TAMIL = 'var(--font-tamil), sans-serif';
export const FONTS = [
  { id: 'anton', name: 'Tall', css: `var(--font-anton), ${TAMIL}`, upper: true },
  { id: 'archivo', name: 'Bold', css: `var(--font-archivo), ${TAMIL}`, upper: false },
  { id: 'bungee', name: 'Comic', css: `var(--font-bungee), ${TAMIL}`, upper: true },
  { id: 'alfaslab', name: 'Slab', css: `var(--font-alfaslab), ${TAMIL}`, upper: false },
  { id: 'playfair', name: 'Classy', css: `var(--font-playfair), ${TAMIL}`, upper: false },
  { id: 'marker', name: 'Marker', css: `var(--font-marker), ${TAMIL}`, upper: false },
];

interface D extends CoverData {
  W: number; H: number; tall: boolean;
  /** the part nothing crops: Instagram's grid shows only the middle of a 9:16 cover */
  t: number; b: number;
  p: Palette; f: string; upper: boolean;
}
const abs = (s: CSSProperties): CSSProperties => ({ position: 'absolute', ...s });

/** Text made as big as its box allows — measured, so no word is ever cut off, whatever the font or language. */
function Fit({ x, y, w, h, max, text, align = 'center', v = 'center', style }: { x?: number; y?: number; w: number; h: number; max: number; text: string; align?: 'left' | 'center' | 'right'; v?: 'flex-start' | 'center' | 'flex-end'; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      let lo = 10;
      let hi = max;
      while (hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2);
        el.style.fontSize = `${mid}px`;
        if (el.scrollWidth <= w && el.offsetHeight <= h) lo = mid; else hi = mid;
      }
      el.style.fontSize = `${lo}px`;
    };
    measure();
    document.fonts?.addEventListener?.('loadingdone', measure);
    return () => document.fonts?.removeEventListener?.('loadingdone', measure);
  });
  if (!text) return null;
  return (
    <div style={{ ...(x !== undefined ? abs({ left: x, top: y }) : {}), width: w, height: h, display: 'flex', flexDirection: 'column', justifyContent: v, flexShrink: 0 }}>
      <div ref={ref} style={{ width: w, textAlign: align, lineHeight: /[\u0B80-\u0BFF]/.test(text) ? 1.3 : 1.06, overflowWrap: 'normal', fontSynthesis: 'none', ...style }}>{text}</div>
    </div>
  );
}

const Head = ({ d, color, ...r }: { d: D; color?: string } & Omit<Parameters<typeof Fit>[0], 'text' | 'style'>) =>
  <Fit {...r} text={d.upper ? d.head.toUpperCase() : d.head} style={{ fontFamily: d.f, fontWeight: 900, color: color || d.p.ink }} />;
const Kick = ({ d, color, ...r }: { d: D; color?: string } & Omit<Parameters<typeof Fit>[0], 'text' | 'style'>) =>
  <Fit {...r} text={d.kick.toUpperCase()} style={{ fontFamily: `var(--font-poppins), ${TAMIL}`, fontWeight: 800, letterSpacing: 3, color: color || d.p.ac }} />;

/** "Karthik's OTT" on a strip */
function Brand({ d, x, y, w, h, bg, color, tilt = 0 }: { d: D; x: number; y: number; w: number; h: number; bg?: string; color?: string; tilt?: number }) {
  if (!d.brand) return null;
  return (
    <div style={abs({ left: x, top: y, width: w, height: h, background: bg || d.p.ac, transform: `rotate(${tilt}deg)`, borderRadius: 12, boxShadow: '0 14px 40px rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center' })}>
      <Fit w={w - 50} h={h - 14} max={Math.round(h * 0.72)} text={d.brand} style={{ fontFamily: d.f, fontWeight: 900, color: color || d.p.on }} />
    </div>
  );
}
const Handle = ({ d, x, y, w, color }: { d: D; x: number; y: number; w: number; color?: string }) => (d.handle ? <Fit x={x} y={y} w={w} h={44} max={30} text={d.handle} style={{ fontFamily: 'var(--font-poppins), sans-serif', fontWeight: 800, color: color || d.p.ink, opacity: 0.85 }} /> : null);

const Card = ({ src, x, y, w, h = w * 1.5, rot = 0, border = 8 }: { src: string; x: number; y: number; w: number; h?: number; rot?: number; border?: number }) =>
  <img src={src} alt="" style={abs({ left: x, top: y, width: w, height: h, objectFit: 'cover', objectPosition: '50% 25%', transform: `rotate(${rot}deg)`, border: `${border}px solid #fff`, borderRadius: 16, boxShadow: '0 24px 60px rgba(0,0,0,0.55)' })} />;
const Full = ({ src, style }: { src?: string; style?: CSSProperties }) => (src ? <img src={src} alt="" style={abs({ inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: '50% 25%', ...style })} /> : null);

/** You, standing on the bottom edge of a box — or, with the background still there, in a frame. */
function You({ d, x, w, h, bottom = 0, side = 'center' }: { d: D; x: number; w: number; h: number; bottom?: number; side?: 'left' | 'center' | 'right' }) {
  if (!d.me) return null;
  if (d.me.cut) {
    // a light edge around you, like a sticker: you stand out on any picture
    return <img src={d.me.src} alt="" style={abs({ left: x, bottom, width: w, height: h, objectFit: 'contain', objectPosition: `${side} bottom`, filter: 'drop-shadow(3px 0 0 #fff) drop-shadow(-3px 0 0 #fff) drop-shadow(0 -3px 0 #fff) drop-shadow(0 12px 30px rgba(0,0,0,0.6))' })} />;
  }
  const s = Math.min(w * 0.86, h * 0.74);
  const left = side === 'left' ? x : side === 'right' ? x + w - s : x + (w - s) / 2;
  return <img src={d.me.src} alt="" style={abs({ left, bottom: bottom || (d.tall ? d.H - d.b + 60 : 60), width: s, height: s * 1.12, objectFit: 'cover', objectPosition: '50% 20%', border: `12px solid ${d.p.ac}`, borderRadius: 36, transform: 'rotate(-3deg)', boxShadow: '0 24px 60px rgba(0,0,0,0.55)' })} />;
}
const Avatar = ({ d, x, y, s }: { d: D; x: number; y: number; s: number }) => (d.me
  ? <div style={abs({ left: x, top: y, width: s, height: s, borderRadius: '50%', overflow: 'hidden', border: `9px solid ${d.p.ac}`, background: d.p.bg2, boxShadow: '0 18px 44px rgba(0,0,0,0.5)' })}><img src={d.me.src} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: '50% 12%' }} /></div>
  : null);

const Rays = ({ d, at }: { d: D; at: string }) => <div style={abs({ inset: 0, background: `repeating-conic-gradient(from 0deg at ${at}, ${d.p.ac}26 0deg 7deg, transparent 7deg 20deg)` })} />;
const glow = (d: D, at: string) => `radial-gradient(circle at ${at}, ${d.p.bg2} 0%, ${d.p.bg} 72%)`;

/** posters side by side, opened like a hand of cards */
function Fan({ d, cx, y, w, spread, max = 5 }: { d: D; cx: number; y: number; w: number; spread: number; max?: number }) {
  const l = d.pics.slice(0, max);
  const mid = (l.length - 1) / 2;
  // the middle one on top
  return <>{l.map((src, i) => ({ src, o: i - mid })).sort((a, b) => Math.abs(b.o) - Math.abs(a.o)).map(({ src, o }) => <Card key={src} src={src} w={w} x={cx - w / 2 + o * spread} y={y + Math.abs(o) * 34} rot={o * 7} />)}</>;
}

export interface PersonalDesign { id: string; name: string; draw: (d: D) => React.ReactNode }
export const PERSONAL_DESIGNS: PersonalDesign[] = [
  { id: 'fan', name: 'Me & the posters', draw: d => {
    const n = Math.min(5, d.pics.length);
    if (d.tall) return (<>
      <div style={abs({ inset: 0, background: glow(d, '50% 45%') })} /><Rays d={d} at="50% 48%" />
      <Kick d={d} x={60} y={d.t} w={960} h={60} max={40} />
      <Head d={d} x={60} y={d.t + (d.kick ? 70 : 10)} w={960} h={d.kick ? 250 : 310} max={210} />
      {d.me ? <Fan d={d} cx={540} y={d.t + 370} w={n > 3 ? 330 : 380} spread={n > 1 ? Math.min(250, 720 / n) : 0} /> : <Fan d={d} cx={540} y={d.t + 360} w={n > 3 ? 400 : 470} spread={n > 1 ? Math.min(230, 640 / n) : 0} />}
      <You d={d} x={110} w={860} h={d.b - d.t - 610} bottom={d.H - d.b + 100} />
      <div style={abs({ left: 0, right: 0, bottom: 0, height: d.H - d.b + 330, background: `linear-gradient(180deg, transparent, ${d.p.bg} 78%)` })} />
      <Brand d={d} x={150} y={d.b - 190} w={780} h={130} tilt={-2} />
      <Handle d={d} x={150} y={d.b - 40} w={780} />
    </>);
    return (<>
      <div style={abs({ inset: 0, background: glow(d, '72% 50%') })} /><Rays d={d} at="72% 50%" />
      <Fan d={d} cx={1400} y={n > 1 ? 110 : 90} w={d.me ? 400 : 480} spread={n > 1 ? Math.min(250, 660 / n) : 0} />
      <You d={d} x={930} w={900} h={860} />
      <Kick d={d} x={80} y={110} w={860} h={70} max={50} align="left" />
      <Head d={d} x={80} y={190} w={740} h={560} max={250} align="left" />
      <Brand d={d} x={80} y={800} w={720} h={140} tilt={-2} />
    </>);
  } },
  { id: 'split', name: 'Face to face', draw: d => {
    const [a, b] = d.pics;
    const cutL = d.tall ? 'polygon(0 0, 60% 0, 26% 100%, 0 100%)' : 'polygon(0 0, 60% 0, 46% 100%, 0 100%)';
    const line = d.tall ? 'polygon(60% 0, 63% 0, 29% 100%, 26% 100%)' : 'polygon(60% 0, 61.4% 0, 47.4% 100%, 46% 100%)';
    return (<>
      <div style={abs({ inset: 0, background: glow(d, '75% 40%') })} />
      {!d.me && b && <Full src={b} style={{ left: '35%', width: '65%' }} />}
      <You d={d} x={d.tall ? 400 : 960} w={d.tall ? 680 : 960} h={d.tall ? d.b - d.t - 400 : 1000} bottom={d.tall ? d.H - d.b + 290 : 0} side={d.tall ? 'center' : 'right'} />
      <div style={abs({ inset: 0, clipPath: cutL, overflow: 'hidden', background: d.p.bg2 })}><Full src={a} style={d.tall ? { width: '68%' } : { width: '62%' }} /></div>
      <div style={abs({ inset: 0, clipPath: line, background: d.p.ac })} />
      <div style={abs({ left: 0, right: 0, bottom: 0, height: d.tall ? d.H - d.b + 560 : 560, background: `linear-gradient(180deg, transparent, ${d.p.bg}ee ${d.tall ? 28 : 45}%, ${d.p.bg} 100%)` })} />
      {d.tall ? <>
        <Brand d={d} x={60} y={d.b - 450} w={560} h={100} tilt={-2} />
        <Head d={d} x={60} y={d.b - 330} w={960} h={270} max={210} align="left" />
        <Kick d={d} x={60} y={d.b - 50} w={960} h={50} max={36} align="left" />
      </> : <>
        <Brand d={d} x={80} y={590} w={620} h={110} tilt={-2} />
        <Head d={d} x={80} y={720} w={1500} h={230} max={210} align="left" />
        <Kick d={d} x={80} y={960} w={1500} h={56} max={42} align="left" />
      </>}
    </>);
  } },
  { id: 'wall', name: 'Poster wall', draw: d => {
    const cols = d.tall ? 4 : 7;
    const cells = cols * (d.tall ? 6 : 4);
    const cw = (d.W * 1.35) / cols;
    const l = d.pics.length ? Array.from({ length: cells }, (_, i) => d.pics[(i + Math.floor(i / cols) * 2) % d.pics.length]) : [];
    const mid = (d.t + d.b) / 2;
    const w = d.tall ? 920 : 1400;
    const x = (d.W - w) / 2;
    const top = d.tall ? mid - (d.me ? 540 : 375) : d.me ? 60 : 150;
    const av = d.me ? (d.tall ? 330 : 300) : 0;
    return (<>
      <div style={abs({ inset: 0, background: d.p.bg })} />
      <div style={abs({ left: -d.W * 0.17, top: -d.H * 0.15, width: d.W * 1.35, display: 'flex', flexWrap: 'wrap', transform: 'rotate(-8deg)' })}>
        {l.map((s, i) => <div key={i} style={{ width: cw, height: cw * 1.5, padding: 8 }}><img src={s} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 12 }} /></div>)}
      </div>
      <div style={abs({ inset: 0, background: `radial-gradient(ellipse at 50% 50%, ${d.p.bg}f2 25%, ${d.p.bg}b0 75%, ${d.p.bg}80 100%)` })} />
      <Avatar d={d} x={(d.W - av) / 2} y={top} s={av} />
      <Brand d={d} x={(d.W - 720) / 2} y={top + av - (av ? 30 : 0)} w={720} h={120} />
      <Head d={d} x={x} y={top + av + 130} w={w} h={d.tall ? 440 : 400} max={d.tall ? 220 : 240} />
      <Kick d={d} x={x} y={top + av + (d.tall ? 600 : 545)} w={w} h={60} max={42} />
      {d.tall && <Handle d={d} x={x} y={top + av + 690} w={w} />}
    </>);
  } },
  { id: 'hero', name: 'One big picture', draw: d => (<>
    <div style={abs({ inset: 0, background: glow(d, '50% 30%') })} />
    {d.tall ? <Full src={d.pics[0]} /> : <div style={abs({ right: 0, top: 0, bottom: 0, width: '62%', overflow: 'hidden' })}><Full src={d.pics[0]} /></div>}
    <div style={abs({ inset: 0, background: d.tall ? `linear-gradient(180deg, ${d.p.bg}33 0%, transparent 25%, transparent 42%, ${d.p.bg}e6 68%, ${d.p.bg} 88%)` : `linear-gradient(90deg, ${d.p.bg} 38%, ${d.p.bg}d9 50%, transparent 72%)` })} />
    {d.tall ? <>
      <Kick d={d} x={60} y={d.b - 580} w={960} h={54} max={40} align="left" />
      <Head d={d} x={60} y={d.b - 520} w={960} h={310} max={220} align="left" v="flex-end" />
      <Avatar d={d} x={60} y={d.b - 180} s={180} />
      <Brand d={d} x={d.me ? 220 : 60} y={d.b - 145} w={d.me ? 640 : 700} h={110} />
    </> : <>
      <Kick d={d} x={80} y={110} w={960} h={60} max={46} align="left" />
      <Head d={d} x={80} y={180} w={960} h={540} max={240} align="left" />
      <Avatar d={d} x={80} y={770} s={230} />
      <Brand d={d} x={d.me ? 290 : 80} y={820} w={680} h={130} />
    </>}
  </>) },
  { id: 'magazine', name: 'Magazine', draw: d => {
    const ink = { textShadow: '0 4px 24px rgba(0,0,0,0.7)' };
    const names = d.names.slice(0, 4);
    return (<>
      <div style={abs({ inset: 0, background: glow(d, '50% 40%') })} />
      <Full src={d.pics[0]} />
      <div style={abs({ inset: 0, background: `linear-gradient(180deg, ${d.p.bg}e6 ${d.tall ? Math.round((d.t / d.H) * 60) : 0}%, transparent ${d.tall ? 38 : 45}%, transparent 50%, ${d.p.bg}e6 85%)` })} />
      {d.tall ? <>
        <Fit x={50} y={d.t - 10} w={980} h={200} max={230} text={d.brand.toUpperCase()} style={{ fontFamily: d.f, fontWeight: 900, color: d.p.ac, ...ink }} />
        <div style={abs({ left: 60, right: 60, top: d.t + 200, height: 5, background: d.p.ink, opacity: 0.8 })} />
        <Kick d={d} x={60} y={d.t + 216} w={960} h={44} max={30} color={d.p.ink} />
        <You d={d} x={430} w={650} h={d.b - d.t - 420} bottom={d.H - d.b + 110} side="right" />
        <div style={abs({ left: 0, right: 0, bottom: 0, height: d.H - d.b + 330, background: `linear-gradient(180deg, transparent, ${d.p.bg}f2 60%)` })} />
        {names.map((n, i) => <Fit key={n} x={60} y={d.b - 720 + i * 92} w={d.me ? 430 : 700} h={80} max={46} text={n} align="left" style={{ fontFamily: `var(--font-poppins), ${TAMIL}`, fontWeight: 800, color: '#fff', ...ink }} />)}
        <Head d={d} x={60} y={d.b - 290} w={960} h={290} max={220} align="left" v="flex-end" />
      </> : <>
        <Fit x={70} y={40} w={1780} h={230} max={260} text={d.brand.toUpperCase()} style={{ fontFamily: d.f, fontWeight: 900, color: d.p.ac, ...ink }} />
        <You d={d} x={1080} w={800} h={780} side="right" />
        {names.map((n, i) => <Fit key={n} x={80} y={320 + i * 78} w={760} h={68} max={46} text={n} align="left" style={{ fontFamily: `var(--font-poppins), ${TAMIL}`, fontWeight: 800, color: '#fff', ...ink }} />)}
        <Head d={d} x={80} y={700} w={d.me ? 1060 : 1500} h={310} max={210} align="left" v="flex-end" />
      </>}
    </>);
  } },
  { id: 'tv', name: 'On my TV', draw: d => {
    const l = d.pics.slice(0, 4);
    const tv = (x: number, y: number, w: number, h: number) => (<>
      <div style={abs({ left: x + w / 2 - 110, top: y + h + 10, width: 220, height: 34, background: '#1b1b20', borderRadius: 8 })} />
      <div style={abs({ left: x, top: y, width: w, height: h, background: '#050507', border: '18px solid #1d1d23', borderRadius: 30, overflow: 'hidden', display: 'flex', boxShadow: `0 0 120px ${d.p.ac}66, 0 30px 70px rgba(0,0,0,0.6)` })}>
        {l.map(s => <img key={s} src={s} alt="" style={{ flex: 1, minWidth: 0, height: '100%', objectFit: 'cover', objectPosition: '50% 25%' }} />)}
        {d.kick && <div style={abs({ left: 18, top: 18, background: d.p.ac, borderRadius: 8, padding: '0 14px' })}><Fit w={380} h={52} max={32} text={d.kick.toUpperCase()} style={{ fontFamily: `var(--font-poppins), ${TAMIL}`, fontWeight: 800, color: d.p.on }} /></div>}
      </div>
    </>);
    return (<>
      <div style={abs({ inset: 0, background: glow(d, d.tall ? '50% 35%' : '35% 45%') })} />
      <div style={abs({ left: 0, right: 0, bottom: 0, height: '34%', background: `linear-gradient(180deg, ${d.p.bg}00, ${d.p.bg})` })} />
      {d.tall ? <>
        {tv(70, d.t + 10, 940, 560)}
        <Head d={d} x={60} y={d.t + 630} w={960} h={240} max={200} />
        <You d={d} x={430} w={650} h={d.H - (d.t + 880)} side="right" />
        <Brand d={d} x={60} y={d.b - 230} w={d.me ? 540 : 960} h={120} tilt={-2} />
        <Handle d={d} x={60} y={d.b - 70} w={d.me ? 540 : 960} />
      </> : <>
        {tv(80, 60, 1080, 600)}
        <Head d={d} x={80} y={725} w={1120} h={280} max={210} align="left" />
        <You d={d} x={1130} w={760} h={960} side="right" />
        <Brand d={d} x={1260} y={890} w={590} h={120} tilt={-2} />
      </>}
    </>);
  } },
  { id: 'list', name: 'The list', draw: d => {
    const rows = d.names.slice(0, 5);
    const rh = d.tall ? 146 : 100;
    const y0 = d.tall ? d.t + 370 : 325;
    const w = d.me ? (d.tall ? 620 : 1000) : d.tall ? 960 : 1200;
    return (<>
      <div style={abs({ inset: 0, background: glow(d, '85% 70%') })} />
      <You d={d} x={d.tall ? 520 : 1080} w={d.tall ? 600 : 820} h={d.tall ? d.H - y0 - 60 : 980} side="right" />
      {!d.me && !d.tall && d.pics[0] && <Card src={d.pics[0]} x={1400} y={220} w={440} rot={4} />}
      <Kick d={d} x={60} y={d.tall ? d.t : 60} w={d.tall ? 960 : 1100} h={56} max={40} align="left" />
      <Head d={d} x={60} y={d.tall ? d.t + 70 : 120} w={d.tall ? 960 : 1100} h={d.tall ? 265 : 190} max={210} align="left" />
      {rows.map((n, i) => (
        <div key={n} style={abs({ left: 60, top: y0 + i * (rh + 14), width: w, height: rh, display: 'flex', alignItems: 'center', gap: 22, background: `${d.p.bg}d9`, border: `3px solid ${d.p.ac}66`, borderRadius: 20, paddingRight: 20, overflow: 'hidden' })}>
          <div style={{ width: 84, height: '100%', background: d.p.ac, color: d.p.on, fontFamily: d.f, fontSynthesis: 'none', fontSize: 62, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{i + 1}</div>
          <Fit w={w - 84 - 48} h={rh - 24} max={d.tall ? 54 : 48} text={n} align="left" style={{ fontFamily: `var(--font-poppins), ${TAMIL}`, fontWeight: 800, color: d.p.ink }} />
        </div>
      ))}
      {d.tall && !d.me && rows.length > 0 && rows.length < 4 && <Fan d={d} cx={540} y={y0 + rows.length * (rh + 14) + 40} w={Math.min(400, (d.b - 170 - y0 - rows.length * (rh + 14)) / 1.6)} spread={190} max={3} />}
      {!rows.length && <Fan d={d} cx={d.tall ? (d.me ? 360 : 540) : 520} y={y0} w={330} spread={130} max={3} />}
      <Brand d={d} x={60} y={d.tall ? d.b - 130 : 1080 - 40 - 110} w={d.tall ? 640 : 620} h={110} tilt={d.tall ? -2 : 0} />
    </>);
  } },
  { id: 'pop', name: 'Pop colour', draw: d => {
    const n = Math.min(3, d.pics.length);
    const dots = <div style={abs({ inset: 0, backgroundImage: `radial-gradient(${d.p.on}22 26%, transparent 28%)`, backgroundSize: '46px 46px' })} />;
    const cards = (cx: number, y: number, w: number) => d.pics.slice(0, 3).map((s, i) => <Card key={s} src={s} w={w} x={cx - w / 2 + (i - (n - 1) / 2) * w * 0.82} y={y + (i % 2) * 40} rot={(i - (n - 1) / 2) * 6} border={12} />);
    return (<>
      <div style={abs({ inset: 0, background: d.p.ac })} />{dots}
      {d.tall ? <>
        <Kick d={d} x={60} y={d.t} w={960} h={56} max={40} color={d.p.on} />
        <Head d={d} x={60} y={d.t + 60} w={960} h={320} max={240} color={d.p.on} />
        {cards(540, d.t + 420, d.me ? 340 : 400)}
        <You d={d} x={130} w={820} h={d.b - d.t - 640} bottom={d.H - d.b + 40} />
        <Brand d={d} x={130} y={d.b - 170} w={820} h={130} bg={d.p.bg} color={d.p.ink} tilt={2} />
      </> : <>
        {cards(d.me ? 1360 : 1390, 170, d.me ? 340 : 390)}
        <You d={d} x={1130} w={780} h={900} side="right" />
        <Kick d={d} x={80} y={90} w={860} h={64} max={46} align="left" color={d.p.on} />
        <Head d={d} x={80} y={165} w={760} h={590} max={260} align="left" color={d.p.on} />
        <Brand d={d} x={80} y={830} w={720} h={140} bg={d.p.bg} color={d.p.ink} tilt={-2} />
      </>}
    </>);
  } },
];

/** One cover picture at full size. */
export const PersonalArt = React.forwardRef<HTMLDivElement, { design: string; size: SizeId; data: CoverData }>(function PersonalArt({ design, size, data }, ref) {
  const { w, h } = SIZES[size];
  const f = FONTS.find(x => x.id === data.font) || FONTS[0];
  const d: D = { ...data, W: w, H: h, tall: h > w, t: size === 'reel' ? 285 : 60, b: size === 'reel' ? 1635 : h - 60, p: PALETTES.find(p => p.id === data.palette) || PALETTES[0], f: f.css, upper: f.upper };
  const art = PERSONAL_DESIGNS.find(x => x.id === design) || PERSONAL_DESIGNS[0];
  return <div ref={ref} style={{ width: w, height: h, position: 'relative', overflow: 'hidden', background: d.p.bg, color: d.p.ink, fontFamily: `var(--font-poppins), ${TAMIL}` }}>{art.draw(d)}</div>;
});
