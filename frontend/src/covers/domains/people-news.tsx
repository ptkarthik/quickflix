/**
 * Character, Trending-news and On-this-day covers — each with its own props, never a movie / series cover.
 */
import React from 'react';
import { CoverContent, Domain, Look, Motif, abs, looksFrom } from '../engine';

const up = (s?: string | null) => (s || '').toUpperCase();
const TYPE = 'var(--font-typewriter), "Courier New", monospace';

// ───────── characters ─────────
const caseFile: Motif = {
  id: 'case', name: 'Case file',
  wrap: (img, c, L) => (<div style={{ position: 'relative', width: '100%', height: '100%', background: '#e9dfc7', padding: 26 }}><div style={{ width: '100%', height: '100%', overflow: 'hidden', filter: 'sepia(0.3)' }}>{img}</div>
    <div style={abs({ top: -6, left: 60, width: 220, height: 50, background: '#cdbf9e', borderRadius: '12px 12px 0 0', fontFamily: TYPE, fontSize: 24, color: '#2b2118', display: 'flex', alignItems: 'center', justifyContent: 'center' })}>CASE FILE</div></div>),
  badge: () => <div style={{ transform: 'rotate(-10deg)', border: '6px solid #b3261e', color: '#b3261e', fontFamily: TYPE, fontSize: 40, padding: '4px 18px', background: 'rgba(255,255,255,0.75)' }}>CLASSIFIED</div>,
};
const mugshot: Motif = {
  id: 'mugshot', name: 'Mugshot board',
  wrap: (img, c, L) => (<div style={{ position: 'relative', width: '100%', height: '100%' }}>
    <div style={abs({ inset: 0, background: 'repeating-linear-gradient(180deg, #d9d9d9 0 2px, #8b8b8b 2px 70px)' })} />
    <div style={abs({ inset: 0 })}>{img}</div>
    <div style={abs({ left: '18%', right: '18%', bottom: 30, background: '#111', color: '#fff', fontFamily: TYPE, fontSize: 32, textAlign: 'center', padding: '10px 0', border: '4px solid #fff' })}>{up(c.name || c.title) || 'SUSPECT'}</div></div>),
};
const wanted: Motif = {
  id: 'wanted', name: 'Wanted poster',
  band: (c, L) => <div style={abs({ left: 0, right: 0, top: 30, textAlign: 'center', fontFamily: TYPE, fontSize: 110, fontWeight: 900, color: L.accent, letterSpacing: 14, textShadow: '0 4px 20px #000', zIndex: 3 })}>WANTED</div>,
  badge: () => null,
};
const tarot: Motif = {
  id: 'tarot', name: 'Tarot card',
  wrap: (img, c, L) => (<div style={{ position: 'relative', width: '100%', height: '100%', padding: 22, background: `linear-gradient(135deg, ${L.accent}, #6b4f1d)`, borderRadius: 26 }}>
    <div style={{ width: '100%', height: '100%', borderRadius: 16, overflow: 'hidden', border: '4px solid #fff3c4', position: 'relative' }}>{img}
      <div style={abs({ left: 0, right: 0, bottom: 0, padding: '10px 0', background: 'rgba(0,0,0,0.75)', textAlign: 'center', fontFamily: L.body, fontSize: 30, letterSpacing: 8, color: '#fff3c4', fontWeight: 800 })}>{up(c.role) || 'THE ONE'}</div></div></div>),
};
const comic: Motif = {
  id: 'comic', name: 'Comic panel',
  backdrop: (c, L) => <div style={abs({ inset: 0, background: `radial-gradient(circle, ${L.accent}55 3px, transparent 4px) 0 0 / 22px 22px`, zIndex: 1 })} />,
  badge: (c, L) => <div style={{ position: 'relative', background: '#fff', color: '#000', fontFamily: L.body, fontWeight: 900, fontSize: 34, padding: '18px 28px', borderRadius: 40, border: '5px solid #000', maxWidth: 420 }}>WHO IS {up(c.name || 'THIS') }?<div style={abs({ left: 60, bottom: -34, width: 0, height: 0, borderLeft: '20px solid transparent', borderRight: '20px solid transparent', borderTop: '34px solid #000' })} /></div>,
};
const evidence: Motif = {
  id: 'evidence', name: 'Evidence board',
  backdrop: (c, L) => (<div style={abs({ inset: 0, zIndex: 2, pointerEvents: 'none' })}>
    <svg width="1080" height="1350" style={{ position: 'absolute', inset: 0 }}><path d="M120 160 L520 420 L940 220 M520 420 L300 760" stroke="#c0392b" strokeWidth="6" fill="none" /></svg>
    {[[120, 160], [520, 420], [940, 220], [300, 760]].map(([x, y], i) => <div key={i} style={abs({ left: x - 16, top: y - 16, width: 32, height: 32, borderRadius: 99, background: '#c0392b', boxShadow: '0 4px 10px #000' })} />)}</div>),
};

// ───────── trending news ─────────
const ticker: Motif = {
  id: 'ticker', name: 'Breaking ticker',
  band: (c, L) => (<div style={abs({ left: 0, right: 0, top: 70, height: 84, display: 'flex', zIndex: 3, fontFamily: L.body })}>
    <div style={{ background: '#d7191c', color: '#fff', fontWeight: 900, fontSize: 36, letterSpacing: 4, display: 'flex', alignItems: 'center', padding: '0 26px' }}>BREAKING</div>
    <div style={{ flex: 1, background: 'rgba(0,0,0,0.8)', color: '#fff', fontWeight: 700, fontSize: 30, display: 'flex', alignItems: 'center', padding: '0 24px', whiteSpace: 'nowrap', overflow: 'hidden' }}>{c.outlet ? `via ${c.outlet}` : 'Developing story'} · {c.date || 'today'}</div></div>),
};
const alertCard: Motif = {
  id: 'alert', name: 'Alert card',
  band: (c, L) => (<div style={abs({ left: 60, right: 60, top: 60, borderRadius: 26, background: 'rgba(250,250,250,0.95)', color: '#111', padding: '20px 26px', zIndex: 3, fontFamily: L.body, boxShadow: '0 20px 50px rgba(0,0,0,0.5)' })}>
    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 22, color: '#666', fontWeight: 700 }}><span>🔔 NEWS ALERT</span><span>now</span></div>
    <div style={{ fontSize: 32, fontWeight: 800, marginTop: 8, lineHeight: 1.25 }}>{(c.title || c.headline).slice(0, 90)}</div></div>),
};
const lowerThird: Motif = {
  id: 'lower', name: 'Lower third',
  wrap: (img, c, L) => (<div style={{ position: 'relative', width: '100%', height: '100%' }}>{img}
    <div style={abs({ left: 0, bottom: '12%', display: 'flex', fontFamily: L.body })}><span style={{ background: L.accent, color: '#000', fontWeight: 900, fontSize: 30, padding: '10px 20px' }}>LIVE</span><span style={{ background: 'rgba(0,0,0,0.85)', color: '#fff', fontWeight: 700, fontSize: 28, padding: '10px 20px' }}>{up(c.outlet) || 'TODAY'}</span></div></div>),
};
const masthead: Motif = {
  id: 'masthead', name: 'Newspaper',
  band: (c, L) => (<div style={abs({ left: 40, right: 40, top: 40, borderTop: '6px solid #fff', borderBottom: '2px solid #fff', padding: '10px 0', textAlign: 'center', zIndex: 3 })}>
    <div style={{ fontFamily: 'Georgia, serif', fontSize: 76, fontWeight: 900, color: '#fff', textShadow: '0 4px 14px #000' }}>The Daily Reel</div>
    <div style={{ fontFamily: L.body, fontSize: 22, letterSpacing: 6, color: '#ddd' }}>{up(c.date) || 'TODAY'} · FILM & CULTURE</div></div>),
};
const factStamp: Motif = {
  id: 'fact', name: 'Sourced stamp',
  badge: (c, L) => <div style={{ transform: 'rotate(-8deg)', border: '6px solid #2ecc71', color: '#2ecc71', background: 'rgba(0,0,0,0.6)', fontFamily: L.body, fontSize: 32, fontWeight: 900, padding: '8px 18px', letterSpacing: 4 }}>✔ {c.outlet ? `SOURCE: ${up(c.outlet)}` : 'SOURCED'}</div>,
};
const liveDot: Motif = {
  id: 'live', name: 'Live dot',
  badge: (c, L) => <span style={{ display: 'inline-flex', alignItems: 'center', gap: 12, fontFamily: L.body, fontSize: 32, fontWeight: 900, color: '#fff', background: 'rgba(0,0,0,0.7)', padding: '10px 20px', borderRadius: 999 }}><span style={{ width: 22, height: 22, borderRadius: 99, background: '#ff2d2d', boxShadow: '0 0 18px #ff2d2d' }} />TRENDING NOW</span>,
};

// ───────── on this day ─────────
const calendarPage: Motif = {
  id: 'calendar', name: 'Calendar page',
  badge: (c, L) => (<div style={{ width: 230, borderRadius: 18, overflow: 'hidden', textAlign: 'center', boxShadow: '0 18px 40px rgba(0,0,0,0.5)', fontFamily: L.body }}>
    <div style={{ background: '#d7191c', color: '#fff', fontSize: 30, fontWeight: 900, padding: '8px 0', letterSpacing: 5 }}>{up(c.month) || 'TODAY'}</div>
    <div style={{ background: '#fff', color: '#111', fontSize: 120, fontWeight: 900, lineHeight: 1.1 }}>{c.day || '★'}</div></div>),
};
const candles: Motif = {
  id: 'candles', name: 'Birthday candles',
  band: (c, L) => (<div style={abs({ left: 0, right: 0, top: 40, display: 'flex', justifyContent: 'center', gap: 40, zIndex: 3 })}>{[0, 1, 2, 3, 4].map(i => <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}><div style={{ width: 22, height: 34, borderRadius: '50% 50% 50% 50% / 70% 70% 30% 30%', background: 'radial-gradient(circle at 50% 70%, #fff6b0, #ffb300 60%, transparent 70%)', boxShadow: '0 0 30px #ffb300' }} /><div style={{ width: 18, height: 90, borderRadius: 6, background: i % 2 ? L.accent : '#fff' }} /></div>)}</div>),
  badge: (c, L) => <span style={{ fontFamily: L.body, fontSize: 32, fontWeight: 900, background: L.accent, color: '#000', padding: '10px 20px', borderRadius: 12 }}>🎂 HAPPY BIRTHDAY</span>,
};
const remembrance: Motif = {
  id: 'remember', name: 'Remembrance',
  backdrop: (c, L) => <div style={abs({ inset: 0, background: 'radial-gradient(ellipse at 50% 30%, rgba(255,220,150,0.18), transparent 60%)', zIndex: 1 })} />,
  badge: (c, L) => <span style={{ fontFamily: L.body, fontSize: 30, fontWeight: 800, color: '#fff', background: 'rgba(0,0,0,0.6)', padding: '10px 20px', borderRadius: 999, letterSpacing: 3 }}>🕯️ IN MEMORY</span>,
};
const polaroid: Motif = {
  id: 'polaroid', name: 'Polaroid',
  wrap: (img, c, L) => (<div style={{ position: 'relative', width: '100%', height: '100%', background: '#fafafa', padding: '24px 24px 110px', boxShadow: '0 20px 50px rgba(0,0,0,0.5)' }}><div style={{ width: '100%', height: '100%', overflow: 'hidden' }}>{img}</div>
    <div style={abs({ left: 0, right: 0, bottom: 26, textAlign: 'center', fontFamily: 'var(--font-marker), "Comic Sans MS", cursive', fontSize: 44, color: '#222' })}>{c.date || (c.years ? `${c.years} years ago` : 'on this day')}</div></div>),
};
const timeline: Motif = {
  id: 'timeline', name: 'Timeline',
  band: (c, L) => (<div style={abs({ left: 60, right: 60, top: 60, height: 90, zIndex: 3, fontFamily: L.body })}>
    <div style={abs({ left: 0, right: 0, top: 40, height: 6, background: '#fff', opacity: 0.7 })} />
    {[0, 0.35, 0.7, 1].map((x, i) => <div key={i} style={abs({ left: `calc(${x * 100}% - 14px)`, top: 28, width: 30, height: 30, borderRadius: 99, background: i === 3 ? L.accent : '#fff' })} />)}
    <div style={abs({ right: 0, top: -2, fontSize: 26, fontWeight: 900, color: L.accent })}>TODAY</div>
    {c.years ? <div style={abs({ left: 0, top: -2, fontSize: 26, fontWeight: 900, color: '#fff' })}>{c.years} YEARS AGO</div> : null}</div>),
};
const vintage: Motif = {
  id: 'vintage', name: 'Vintage paper',
  backdrop: () => <div style={abs({ inset: 0, background: 'radial-gradient(ellipse at center, rgba(255,240,200,0.12), rgba(60,40,10,0.45))', zIndex: 2, pointerEvents: 'none' })} />,
  badge: (c, L) => <div style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: 40, color: '#f5e6c8', borderBottom: '3px solid #f5e6c8' }}>On this day…</div>,
};

export const CHARACTER: Domain = {
  id: 'character', label: 'Characters',
  motifs: [caseFile, mugshot, wanted, tarot, comic, evidence],
  looks: looksFrom(['lib:noir:stencil', 'lib:charcoal-red:heavy', 'lib:emerald-noir:epic', 'thriller', 'drama']),
  hooks: (c: CoverContent) => [
    c.name ? `Who is ${c.name}, really?` : '',
    c.name ? `${c.name}: the details you missed` : '',
    c.name && c.title ? `Why ${c.name} owns ${c.title}` : '',
    c.name ? `Hero or villain? ${c.name}` : '',
    c.name ? `Everything about ${c.name} — explained` : '',
    'The character everyone gets wrong',
    'Read this before your rewatch',
  ].filter(Boolean),
  stickers: c => ['SPOILERS', c.title ? up(c.title) : '', 'DEEP DIVE'].filter(Boolean),
  ctas: ['Save this for your rewatch 🔖', 'Tag a fan of this character 👇', 'Hero or villain? Comment 👇', 'Share with someone who loves this film 📲'],
};

export const NEWS: Domain = {
  id: 'news', label: 'Trending news',
  motifs: [ticker, alertCard, lowerThird, masthead, factStamp, liveDot],
  looks: looksFrom(['lib:laser-red:techno', 'lib:ink-blue:heavy', 'lib:silver-screen:tall', 'documentary', 'thriller']),
  hooks: (c: CoverContent) => [
    c.title ? c.title : '',
    'Here’s what happened — in 30 seconds',
    'Everyone’s talking about this',
    c.outlet ? `What ${c.outlet} is reporting` : '',
    'The story behind today’s headlines',
  ].filter(Boolean),
  stickers: c => [c.outlet ? `VIA ${up(c.outlet)}` : '', 'TRENDING', c.date ? up(c.date) : ''].filter(Boolean),
  ctas: ['What’s your take? Comment 👇', 'Share to keep your friends updated 📲', 'Follow for daily film & culture news 🔔', 'Save for later 🔖'],
};

export const ON_THIS_DAY: Domain = {
  id: 'onthisday', label: 'On this day',
  motifs: [calendarPage, candles, remembrance, polaroid, timeline, vintage],
  looks: looksFrom(['lib:old-bollywood:script', 'lib:marigold:slab', 'lib:sepia:typewriter', 'family', 'documentary']),
  hooks: (c: CoverContent) => [
    c.name && c.years ? `${c.name} — ${c.years} years` : '',
    c.name ? `Celebrating ${c.name} today` : '',
    c.title && c.years ? `${c.title}: ${c.years} years since release` : '',
    c.date ? `On this day — ${c.date}` : '',
    'A day cinema will never forget',
  ].filter(Boolean),
  stickers: c => [c.date ? up(c.date) : 'TODAY', c.years ? `${c.years} YEARS` : ''].filter(Boolean),
  ctas: ['Share your favourite memory 👇', 'Tag a fan 👇', 'Which film of theirs is your favourite? 👇', 'Save to remember 🔖'],
};
