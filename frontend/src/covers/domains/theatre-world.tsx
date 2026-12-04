/**
 * Cinema (in theatres) covers, and World cinema covers — movies and series kept apart.
 */
import React from 'react';
import { CoverContent, Domain, Look, Motif, abs, looksFrom } from '../engine';

const up = (s?: string | null) => (s || '').toUpperCase();
const stamp = (L: Look, rot = -8): React.CSSProperties => ({ transform: `rotate(${rot}deg)`, border: `6px solid ${L.accent}`, color: L.accent, background: 'rgba(0,0,0,0.55)', padding: '10px 22px', fontFamily: L.body, fontSize: 34, fontWeight: 900, letterSpacing: 6, borderRadius: 8 });

// ───────── in theatres ─────────
const ticket: Motif = {
  id: 'ticket', name: 'Ticket stub',
  badge: (c, L) => (<div style={{ display: 'flex', borderRadius: 14, overflow: 'hidden', boxShadow: '0 16px 40px rgba(0,0,0,0.5)', fontFamily: L.body, transform: 'rotate(-5deg)' }}>
    <div style={{ background: L.accent, color: '#000', padding: '14px 22px', fontSize: 30, fontWeight: 900, letterSpacing: 4 }}>ADMIT ONE</div>
    <div style={{ background: '#fff', color: '#000', padding: '14px 20px', fontSize: 26, fontWeight: 900, borderLeft: '4px dashed #333' }}>{c.date ? up(c.date) : 'IN CINEMAS'}</div></div>),
};
const marquee: Motif = {
  id: 'marquee', name: 'Marquee lights',
  backdrop: (c, L) => <div style={abs({ inset: 18, border: `4px solid ${L.accent}`, borderRadius: 30, boxShadow: `0 0 40px ${L.accent}55`, zIndex: 3, pointerEvents: 'none', backgroundImage: 'radial-gradient(circle, #fff7cc 5px, transparent 6px)', backgroundSize: '46px 46px', opacity: 0.6, mixBlendMode: 'screen' })} />,
  badge: (c, L) => <span style={stamp(L, 0)}>NOW SHOWING</span>,
};
const seatMap: Motif = {
  id: 'seats', name: 'Seat map',
  band: (c, L) => (<div style={abs({ left: 0, right: 0, top: 36, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, zIndex: 3 })}>
    <div style={{ width: 600, height: 10, borderRadius: 99, background: '#fff', boxShadow: '0 0 30px #fff' }} />
    {[0, 1].map(r => <div key={r} style={{ display: 'flex', gap: 8 }}>{Array.from({ length: 14 }, (_, i) => <div key={i} style={{ width: 34, height: 28, borderRadius: '8px 8px 4px 4px', background: (r === 1 && (i === 6 || i === 7)) ? L.accent : 'rgba(255,255,255,0.35)' }} />)}</div>)}</div>),
};
const filmStrip: Motif = {
  id: 'strip', name: 'Film strip',
  wrap: (img) => (<div style={{ position: 'relative', width: '100%', height: '100%', padding: '0 56px', background: '#0b0b0b' }}>
    {['left', 'right'].map(side => <div key={side} style={abs({ [side]: 12, top: 0, bottom: 0, width: 32, background: 'repeating-linear-gradient(180deg, #f5f5f5 0 22px, transparent 22px 46px)', opacity: 0.9 })} />)}
    <div style={{ width: '100%', height: '100%', overflow: 'hidden' }}>{img}</div></div>),
};
const projector: Motif = {
  id: 'beam', name: 'Projector beam',
  backdrop: (c, L) => <div style={abs({ inset: 0, background: `conic-gradient(from 200deg at 15% 0%, transparent 0deg, ${L.accent}33 12deg, transparent 28deg)`, zIndex: 2, pointerEvents: 'none' })} />,
  badge: (c, L) => <span style={stamp(L)}>IN THEATRES</span>,
};
const countdown: Motif = {
  id: 'countdown', name: 'Release day',
  badge: (c, L) => (c.day ? <div style={{ width: 200, height: 200, borderRadius: 999, border: `8px solid ${L.accent}`, background: 'rgba(0,0,0,0.7)', color: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', fontFamily: L.body, fontWeight: 900 }}><span style={{ fontSize: 26, letterSpacing: 4, color: L.accent }}>{up(c.month) || 'RELEASE'}</span><span style={{ fontSize: 90, lineHeight: 1 }}>{c.day}</span></div> : <span style={stamp(L)}>THIS FRIDAY</span>),
};

// ───────── world ─────────
const passport: Motif = {
  id: 'passport', name: 'Passport stamp',
  badge: (c, L) => <div style={{ transform: 'rotate(-12deg)', width: 230, height: 150, borderRadius: 18, border: `5px double ${L.accent}`, color: L.accent, background: 'rgba(0,0,0,0.5)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', fontFamily: L.body, fontWeight: 900 }}><span style={{ fontSize: 22, letterSpacing: 4 }}>ENTRY · CINEMA</span><span style={{ fontSize: 40 }}>{up(c.language) || 'WORLD'}</span></div>,
};
const subtitles: Motif = {
  id: 'subs', name: 'Subtitles',
  wrap: (img, c, L) => (<div style={{ position: 'relative', width: '100%', height: '100%' }}>{img}
    <div style={abs({ left: '8%', right: '8%', bottom: '10%', textAlign: 'center' })}><span style={{ background: 'rgba(0,0,0,0.7)', color: '#ffe766', fontFamily: L.body, fontSize: 34, fontWeight: 700, padding: '6px 16px', lineHeight: 1.6 }}>[ subtitles on — you’ll forget you’re reading ]</span></div></div>),
  badge: (c, L) => <span style={{ fontFamily: L.body, fontSize: 30, fontWeight: 900, padding: '8px 16px', borderRadius: 8, background: '#fff', color: '#000' }}>CC</span>,
};
const laurels: Motif = {
  id: 'laurels', name: 'Festival laurels',
  backdrop: (c, L) => <div style={abs({ left: 0, right: 0, top: 40, textAlign: 'center', fontSize: 150, color: L.accent, opacity: 0.9, zIndex: 3, letterSpacing: 220 })}>❦❦</div>,
  badge: (c, L) => (c.rating ? <span style={stamp(L, 0)}>★ {c.rating}</span> : null),
};
const boardingPass: Motif = {
  id: 'boarding', name: 'Boarding pass',
  band: (c, L) => (<div style={abs({ left: 50, right: 50, top: 50, height: 150, borderRadius: 18, background: '#fff', color: '#111', display: 'flex', zIndex: 3, fontFamily: L.body, boxShadow: '0 16px 40px rgba(0,0,0,0.5)' })}>
    <div style={{ flex: 1, padding: '18px 26px' }}><div style={{ fontSize: 20, letterSpacing: 4, color: '#666', fontWeight: 800 }}>BOARDING PASS · CINEMA</div><div style={{ fontSize: 40, fontWeight: 900, marginTop: 6 }}>CHENNAI → {up(c.language) || 'THE WORLD'}</div></div>
    <div style={{ width: 200, borderLeft: '4px dashed #999', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 34, fontWeight: 900, color: L.accent === '#ffffff' ? '#000' : '#111' }}>{c.season ? `S${c.season}` : 'SEAT 1A'}</div></div>),
};
const mapPin: Motif = {
  id: 'pin', name: 'Map pin',
  backdrop: (c, L) => <div style={abs({ inset: 0, opacity: 0.12, background: 'repeating-linear-gradient(0deg, #fff 0 1px, transparent 1px 60px), repeating-linear-gradient(90deg, #fff 0 1px, transparent 1px 60px)', zIndex: 1 })} />,
  badge: (c, L) => <span style={{ fontFamily: L.body, fontSize: 30, fontWeight: 900, padding: '10px 20px', borderRadius: 999, background: L.accent, color: '#000' }}>📍 {up(c.language) || 'WORLD CINEMA'}</span>,
};
const globe: Motif = {
  id: 'globe', name: 'Globe',
  backdrop: (c, L) => <div style={abs({ right: -160, bottom: 120, width: 640, height: 640, borderRadius: 999, border: `4px solid ${L.accent}55`, background: `repeating-radial-gradient(circle, transparent 0 60px, ${L.accent}22 60px 62px)`, zIndex: 1 })} />,
  badge: (c, L) => <span style={stamp(L, 0)}>🌍 AROUND THE WORLD</span>,
};

export const CINEMA: Domain = {
  id: 'cinema', label: 'Cinema — in theatres',
  motifs: [ticket, marquee, seatMap, filmStrip, projector, countdown],
  looks: looksFrom(['lib:blockbuster:mass', 'lib:oscar-night:elegant', 'lib:technicolor:retro-pop', 'mass', 'drama']),
  hooks: (c: CoverContent) => [
    c.count && c.count > 1 ? `${c.count} films in theatres this week` : '',
    c.title && c.date ? `${c.title} — in cinemas ${c.date}` : '',
    c.title ? `Book or wait for OTT? ${c.title}` : '',
    'Your Friday plan is sorted',
    'Big screen or skip?',
    'Grab the popcorn — here’s what’s showing',
    c.language ? `New ${c.language} releases in theatres` : '',
  ].filter(Boolean),
  stickers: c => [c.date ? 'IN THEATRES' : '', c.language ? up(c.language) : '', c.rating ? `★ ${c.rating}` : ''].filter(Boolean),
  ctas: ['Save this for your Friday plan 🔖', 'Tag who you’re going with 🎟️', 'Which one are you booking? Comment 👇', 'Share with your movie gang 📲'],
};

export const WORLD_MOVIE: Domain = {
  id: 'world-movie', label: 'World cinema — movies',
  motifs: [passport, subtitles, laurels, boardingPass, mapPin, globe],
  looks: looksFrom(['lib:sepia:typewriter', 'lib:ink-blue:elegant', 'lib:arctic:tall', 'documentary', 'drama']),
  hooks: (c: CoverContent) => [
    c.count && c.count > 1 ? `${c.count} world films worth the subtitles` : '',
    c.title && c.language ? `${c.title}: a ${c.language} gem` : '',
    'One-inch subtitle barrier? Jump it',
    'Your passport to great cinema',
    'Films the world is talking about',
    c.language ? `Best of ${c.language} cinema` : '',
  ].filter(Boolean),
  stickers: c => [c.language ? up(c.language) : '', 'SUBTITLES', c.rating ? `★ ${c.rating}` : ''].filter(Boolean),
  ctas: ['Save this for a world-cinema night 🔖', 'Tag someone who loves subtitles 👇', 'Which country should we cover next? 👇', 'Share with a film buff 📲'],
};

export const WORLD_SERIES: Domain = {
  id: 'world-series', label: 'World — series',
  motifs: [boardingPass, passport, subtitles, mapPin, globe, laurels],
  looks: looksFrom(['lib:ocean-deep:tall', 'lib:polaroid:slab', 'lib:indigo-night:elegant', 'scifi', 'documentary']),
  hooks: (c: CoverContent) => [
    c.count && c.count > 1 ? `${c.count} world series to binge` : '',
    c.title && c.season ? `${c.title} Season ${c.season}` : '',
    c.title && c.language ? `Binge this ${c.language} series` : '',
    'Binge your way around the world',
    'Subtitles on. Weekend gone.',
  ].filter(Boolean),
  stickers: c => [c.season ? `SEASON ${c.season}` : 'SERIES', c.language ? up(c.language) : '', c.episodes ? `${c.episodes} EPISODES` : ''].filter(Boolean),
  ctas: ['Save for your next binge 🔖', 'Tag your binge partner 👇', 'Which country’s shows do you love? 👇', 'Share with a series addict 📲'],
};
