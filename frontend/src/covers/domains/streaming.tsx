/**
 * OTT covers — two separate functionalities: movies streaming now / soon, and SERIES (seasons, episodes, binge).
 * A series never gets a movie cover and vice versa.
 */
import React from 'react';
import { CoverContent, Domain, Look, Motif, abs, looksFrom } from '../engine';

const chip = (L: Look, text: string, solid = true): React.CSSProperties => ({ fontFamily: L.body, fontSize: 28, fontWeight: 900, letterSpacing: 3, padding: '10px 20px', borderRadius: 12, background: solid ? L.accent : 'rgba(0,0,0,0.65)', color: solid ? '#000' : '#fff', display: 'inline-block' });
const up = (s?: string | null) => (s || '').toUpperCase();

// ───────── shared screen props ─────────
const playBar: Motif = {
  id: 'play', name: 'Play bar',
  wrap: (img, c, L) => (<div style={{ position: 'relative', width: '100%', height: '100%' }}>{img}
    <div style={abs({ left: '50%', top: '42%', width: 150, height: 150, marginLeft: -75, marginTop: -75, borderRadius: 999, background: 'rgba(0,0,0,0.55)', border: '6px solid #fff', display: 'flex', alignItems: 'center', justifyContent: 'center' })}><div style={{ width: 0, height: 0, borderTop: '34px solid transparent', borderBottom: '34px solid transparent', borderLeft: `56px solid #fff`, marginLeft: 12 }} /></div>
    <div style={abs({ left: 40, right: 40, bottom: 40, height: 10, background: 'rgba(255,255,255,0.3)', borderRadius: 9 })}><div style={{ width: '38%', height: '100%', background: L.accent, borderRadius: 9 }} /></div>
  </div>),
  badge: (c, L) => <span style={chip(L, '')}>▶ {c.platform ? `ON ${up(c.platform)}` : 'STREAMING'}</span>,
};
const tvFrame: Motif = {
  id: 'tv', name: 'TV screen',
  wrap: (img, c, L) => (<div style={{ position: 'relative', width: '100%', height: '100%', padding: 26, background: '#0d0d0f', borderRadius: 36, boxShadow: `inset 0 0 0 4px #222, 0 0 60px ${L.accent}55` }}><div style={{ width: '100%', height: '100%', borderRadius: 18, overflow: 'hidden' }}>{img}</div>
    <div style={abs({ right: 44, bottom: 40, width: 18, height: 18, borderRadius: 99, background: '#e11' })} /></div>),
  badge: (c, L) => c.date ? <span style={chip(L, '')}>📺 {up(c.date)}</span> : null,
};
const phone: Motif = {
  id: 'phone', name: 'Phone screen',
  wrap: (img) => (<div style={{ position: 'relative', width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
    <div style={{ position: 'relative', height: '96%', aspectRatio: '9 / 17', borderRadius: 60, padding: 16, background: '#111', boxShadow: '0 30px 80px rgba(0,0,0,0.6)' }}><div style={{ width: '100%', height: '100%', borderRadius: 46, overflow: 'hidden' }}>{img}</div>
      <div style={abs({ top: 30, left: '50%', marginLeft: -60, width: 120, height: 30, borderRadius: 99, background: '#111' })} /></div></div>),
  badge: (c, L) => <span style={chip(L, '', false)}>📱 WATCH ON YOUR PHONE</span>,
};
const platformBand: Motif = {
  id: 'band', name: 'Platform band',
  band: (c, L) => (c.platform ? <div style={abs({ left: 0, right: 0, top: 0, height: 92, background: L.accent, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: L.body, fontSize: 40, fontWeight: 900, letterSpacing: 10, color: '#000', zIndex: 3 })}>{up(c.platform)}</div> : null),
};
const dateTile: Motif = {
  id: 'date', name: 'Date tile',
  badge: (c, L) => (c.day ? <div style={{ width: 170, borderRadius: 20, overflow: 'hidden', boxShadow: '0 16px 40px rgba(0,0,0,0.5)', textAlign: 'center', fontFamily: L.body }}>
    <div style={{ background: L.accent, color: '#000', fontSize: 28, fontWeight: 900, padding: '8px 0', letterSpacing: 4 }}>{up(c.month)}</div>
    <div style={{ background: '#fff', color: '#111', fontSize: 92, fontWeight: 900, lineHeight: 1.15 }}>{c.day}</div></div> : null),
};
const popcorn: Motif = {
  id: 'popcorn', name: 'Weekend watch',
  backdrop: (c, L) => <div style={abs({ right: -60, top: -40, fontSize: 420, opacity: 0.12, transform: 'rotate(12deg)' })}>🍿</div>,
  badge: (c, L) => <span style={{ ...chip(L, ''), transform: 'rotate(-4deg)' }}>🍿 WATCHLIST</span>,
};

// ───────── series props ─────────
const episodeGrid: Motif = {
  id: 'episodes', name: 'Episode grid',
  band: (c, L) => {
    const n = Math.max(4, Math.min(10, c.episodes || 8));
    return <div style={abs({ left: 40, right: 40, top: 40, display: 'flex', gap: 8, zIndex: 3 })}>{Array.from({ length: n }, (_, i) => <div key={i} style={{ flex: 1, height: 64, borderRadius: 10, background: i === 0 ? L.accent : 'rgba(0,0,0,0.6)', color: i === 0 ? '#000' : '#fff', fontFamily: L.body, fontSize: 22, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid rgba(255,255,255,0.25)' }}>E{i + 1}</div>)}</div>;
  },
};
const seasonBadge: Motif = {
  id: 'season', name: 'Season badge',
  badge: (c, L) => (c.season ? <div style={{ width: 190, height: 190, borderRadius: 999, background: L.accent, color: '#000', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', fontFamily: L.body, fontWeight: 900, boxShadow: '0 16px 40px rgba(0,0,0,0.5)' }}><span style={{ fontSize: 26, letterSpacing: 4 }}>SEASON</span><span style={{ fontSize: 96, lineHeight: 1 }}>{c.season}</span></div> : <span style={chip(L, '')}>NEW SERIES</span>),
};
const bingeMeter: Motif = {
  id: 'binge', name: 'Binge meter',
  band: (c, L) => (<div style={abs({ left: 60, right: 60, top: 60, zIndex: 3, fontFamily: L.body })}>
    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#fff', fontSize: 26, fontWeight: 900, letterSpacing: 4, textShadow: '0 2px 8px #000' }}><span>BINGE METER</span><span>{c.episodes ? `${c.episodes} EPISODES` : 'ONE WEEKEND'}</span></div>
    <div style={{ marginTop: 10, height: 22, borderRadius: 99, background: 'rgba(255,255,255,0.25)' }}><div style={{ width: '82%', height: '100%', borderRadius: 99, background: `linear-gradient(90deg, ${L.accent}, #ff3b3b)` }} /></div></div>),
};
const boxSet: Motif = {
  id: 'boxset', name: 'Box-set spines',
  backdrop: (c, L) => <div style={abs({ right: 30, top: 120, display: 'flex', gap: 10, opacity: 0.9, zIndex: 2 })}>{['S1', 'S2', 'S3'].slice(0, Math.max(1, Math.min(3, c.season || 2))).map((s, i) => <div key={s} style={{ width: 70, height: 420, borderRadius: 8, background: i % 2 ? L.accent : '#f2f2f2', color: '#000', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', paddingBottom: 20, fontFamily: L.body, fontWeight: 900, fontSize: 30, writingMode: 'vertical-rl' }}>{s}</div>)}</div>,
};
const nextEpisode: Motif = {
  id: 'next', name: 'Next episode',
  band: (c, L) => (<div style={abs({ right: 50, top: 60, width: 420, padding: 20, borderRadius: 18, background: 'rgba(15,15,18,0.92)', border: '2px solid rgba(255,255,255,0.18)', zIndex: 3, fontFamily: L.body, color: '#fff' })}>
    <div style={{ fontSize: 22, letterSpacing: 4, color: '#bbb', fontWeight: 800 }}>NEXT EPISODE</div>
    <div style={{ fontSize: 32, fontWeight: 900, marginTop: 6 }}>{c.season ? `S${c.season} · ` : ''}E1 starts in 5…</div>
    <div style={{ marginTop: 12, height: 8, borderRadius: 9, background: '#444' }}><div style={{ width: '70%', height: '100%', background: L.accent, borderRadius: 9 }} /></div></div>),
};
const toBeContinued: Motif = {
  id: 'tbc', name: 'To be continued',
  badge: (c, L) => <div style={{ transform: 'rotate(-6deg)', border: `6px solid ${L.accent}`, color: L.accent, background: 'rgba(0,0,0,0.6)', padding: '8px 20px', fontFamily: L.body, fontSize: 36, fontWeight: 900, letterSpacing: 6 }}>TO BE CONTINUED…</div>,
};

const ctasWatch = ['Save this for your weekend watchlist 🔖', 'Tag the friend you’ll watch this with 👇', 'Which one are you starting first? Comment 👇', 'Share this with your movie group 📲'];

export const OTT_MOVIE: Domain = {
  id: 'ott-movie', label: 'OTT — movies',
  motifs: [playBar, tvFrame, phone, platformBand, dateTile, popcorn],
  looks: looksFrom(['lib:cyber-pink:neon-sign', 'lib:midnight-gold:epic', 'lib:aqua-neon:techno', 'thriller', 'mass']),
  hooks: (c: CoverContent) => [
    c.count && c.count > 1 ? `${c.count} new films to stream this week` : '',
    c.count && c.count > 1 ? `${c.count} films. One weekend. Pick yours.` : '',
    c.title && c.platform ? `${c.title} is now on ${c.platform}` : '',
    c.title && c.date ? `${c.title} — streaming from ${c.date}` : '',
    c.platform ? `New on ${c.platform} this week` : '',
    'Stream it or skip it?',
    'Your watchlist just got longer',
    'Don’t scroll past your next favourite film',
    c.language ? `New ${c.language} films to stream` : '',
  ].filter(Boolean),
  stickers: c => [c.platform ? up(c.platform) : '', c.date ? 'NEW ON OTT' : '', /tamil/i.test(c.language || '') ? 'TAMIL' : '', c.rating ? `★ ${c.rating}` : ''].filter(Boolean),
  ctas: ctasWatch,
};

export const OTT_SERIES: Domain = {
  id: 'ott-series', label: 'OTT — series',
  motifs: [episodeGrid, seasonBadge, bingeMeter, boxSet, nextEpisode, toBeContinued],
  looks: looksFrom(['lib:ultraviolet:techno', 'lib:teal-noir:tall', 'lib:teal-orange:tall', 'scifi', 'drama']),
  hooks: (c: CoverContent) => [
    c.count && c.count > 1 ? `${c.count} series to binge this week` : '',
    c.title && c.season ? `${c.title} Season ${c.season} is here` : '',
    c.title && c.episodes ? `${c.title}: ${c.episodes} episodes to binge` : '',
    c.title && c.platform ? `Binge ${c.title} on ${c.platform}` : '',
    'Your next binge starts here',
    'One more episode? Famous last words',
    'Cancel your weekend plans',
    c.platform ? `New series on ${c.platform}` : '',
  ].filter(Boolean),
  stickers: c => [c.season ? `SEASON ${c.season}` : 'NEW SERIES', c.episodes ? `${c.episodes} EPISODES` : '', c.platform ? up(c.platform) : '', /tamil/i.test(c.language || '') ? 'TAMIL' : ''].filter(Boolean),
  ctas: ['Save this for your next binge 🔖', 'Tag your binge partner 👇', 'Which episode got you hooked? Comment 👇', 'Share with someone who needs a new series 📲'],
};
