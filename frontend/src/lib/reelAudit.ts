import type { Layer, Tracks } from './reelTimeline';
import { plain, type Piece } from './autoEdit';
import { VOICE, heardAt, lineSpan, type Said } from './editOps';

/** The check of the timeline before it is made: what a careful editor would still notice. Pure, tested in backend/src/reels/reel-audit.spec.ts. */
export interface Issue { id: string; level: 'stop' | 'fix' | 'look'; at: number; text: string; /** one click puts it right */ fix?: { label: string; run: (t: Tracks) => Tracks } }
export interface AuditIn { tl: Tracks; pieces: Piece[]; total: number; limit: number; size: { w: number; h: number }; said: Said[]; must: number[]; /** refs that aren't on this computer any more */ lost: string[]; music: number | null }

const short = (t = '', n = 40) => (t.length > n ? `${t.slice(0, n)}…` : t);
const patch = (ids: Map<string, Partial<Layer>>) => (t: Tracks): Tracks => ({ ...t, layers: t.layers.map(l => (ids.has(l.id) ? { ...l, ...ids.get(l.id) } : l)) });
const without = (ids: string[]) => (t: Tracks): Tracks => ({ ...t, layers: t.layers.filter(l => !ids.includes(l.id)) });
const r2 = (n: number) => Math.round(n * 100) / 100;

export function audit(x: AuditIn): Issue[] {
  const out: Issue[] = [];
  const { pieces } = x, end = pieces.reduce((a, p) => Math.max(a, p.at + p.secs), 0);
  const layers = x.tl.layers.filter(l => !l.off);
  const talk = pieces.filter(p => p.clip && !p.clip.title && p.clip.hasAudio && p.clip.volume > 0 && x.said.some(s => s.refs.includes(p.clip!.ref)));
  if (x.total > x.limit) out.push({ id: 'long', level: 'stop', at: x.limit, text: `${Math.round(x.total)} s long, ${x.limit} s is the limit for this shape` });
  const lost = [...pieces.filter(p => p.clip && x.lost.includes(p.clip.ref)).map(p => ({ at: p.at, name: p.label })), ...layers.filter(l => l.ref && x.lost.includes(l.ref)).map(l => ({ at: l.at, name: l.name }))];
  for (const l of lost) out.push({ id: `lost-${l.at}`, level: 'stop', at: l.at, text: `The file of “${short(l.name)}” isn’t on this computer any more` });
  // what you marked is really in it
  for (const n of x.must) { const s = x.said.find(q => q.n === n); if (s && !lineSpan(s, pieces, layers)) out.push({ id: `must-${n}`, level: 'stop', at: 0, text: `Missing, and you marked it as must stay: “${short(s.text, 60)}”` }); }
  // texts
  const subs = layers.filter(l => l.kind === 'text' && l.words === 'karaoke').sort((a, b) => a.at - b.at);
  const over = new Map<string, Partial<Layer>>();
  subs.forEach((l, i) => { const n = subs[i + 1]; if (n && l.at + l.len > n.at + 0.03) over.set(l.id, { len: Math.max(0.05, r2(n.at - l.at - 0.02)) }); });
  if (over.size) out.push({ id: 'subs-over', level: 'fix', at: subs.find(l => over.has(l.id))!.at, text: `${over.size} subtitle${over.size > 1 ? 's lie' : ' lies'} on the next one`, fix: { label: 'End them in time', run: patch(over) } });
  const quick = subs.filter(l => (l.text || '').length / Math.max(0.1, l.len) > 28 && (l.text || '').length > 14);
  if (quick.length) out.push({ id: 'subs-quick', level: 'look', at: quick[0].at, text: `${quick.length} subtitle${quick.length > 1 ? 's are' : ' is'} too quick to read, first “${short(quick[0].text)}”` });
  // a subtitle whose words are said somewhere else
  const off = subs.filter(l => { const h = heardAt(pieces, layers, l.at + Math.min(0.2, l.len / 2)); return talk.length > 0 && !h; });
  if (off.length) out.push({ id: 'subs-off', level: 'fix', at: off[0].at, text: `${off.length} subtitle${off.length > 1 ? 's show' : ' shows'} where you don’t talk`, fix: { label: 'Take them out', run: without(off.map(l => l.id)) } });
  const past = layers.filter(l => l.kind !== 'adjust' && l.at + l.len > end + 0.3 && !l.auto);
  if (past.length) out.push({ id: 'past', level: 'fix', at: past[0].at, text: `${past.length} block${past.length > 1 ? 's go' : ' goes'} on after the end`, fix: { label: 'End with the video', run: t => ({ ...t, layers: t.layers.flatMap(l => (!past.some(p => p.id === l.id) ? [l] : l.at >= end - 0.1 ? [] : [{ ...l, len: r2(end - l.at) }])) }) } });
  const outside = layers.filter(l => l.kind === 'text' && (l.box.x < -0.01 || l.box.y < -0.01 || l.box.x + l.box.w > 1.01 || l.box.y + l.box.h > 1.01));
  if (outside.length) out.push({ id: 'outside', level: 'fix', at: outside[0].at, text: `“${short(outside[0].text)}” reaches out of the picture`, fix: { label: 'Move it in', run: patch(new Map(outside.map(l => { const w = Math.min(1, l.box.w), h = Math.min(1, l.box.h); return [l.id, { box: { w, h, x: Math.min(1 - w, Math.max(0, l.box.x)), y: Math.min(1 - h, Math.max(0, l.box.y)) } }]; }))) } });
  // sound
  const loud = layers.filter(l => l.hasAudio && l.volume > 0.05 && (l.kind === 'video' || l.kind === 'sound') && !l.id.startsWith(VOICE) && !l.id.startsWith('blip-') && !x.said.some(s => !!l.ref && s.refs.includes(l.ref)) && l.len > 1 && talk.some(p => Math.min(p.at + p.secs, l.at + l.len) - Math.max(p.at, l.at) > 0.5));
  if (loud.length) out.push({ id: 'loud', level: 'fix', at: loud[0].at, text: `“${short(loud[0].name)}” is heard while you talk${loud.length > 1 ? ` (and ${loud.length - 1} more)` : ''}`, fix: { label: 'Only my voice', run: patch(new Map(loud.map(l => [l.id, { volume: 0 }]))) } });
  if (x.music !== null && x.music > 0.6 && talk.length) out.push({ id: 'music', level: 'look', at: 0, text: `The music is at ${Math.round(x.music * 100)} %: that can cover your voice` });
  for (const l of layers.filter(q => q.id.startsWith(VOICE))) { const p = pieces.find(q => Math.abs(q.at - l.at) < 0.4 && !q.clip); if (!p || Math.abs(p.at - l.at) > 0.06 || Math.abs(p.secs - l.len) > 0.25) out.push({ id: `sync-${l.id}`, level: 'fix', at: l.at, text: 'Your voice and the slide over it don’t start or end together', ...(p ? { fix: { label: 'Line them up', run: patch(new Map([[l.id, { at: p.at }]])) } } : {}) }); }
  const vols = [...new Set(talk.map(p => p.clip!.volume))];
  if (vols.length > 1 && Math.max(...vols) / Math.min(...vols) > 1.4) out.push({ id: 'uneven', level: 'fix', at: talk.find(p => p.clip!.volume !== talk[0].clip!.volume)!.at, text: 'Your voice is louder in some clips than in others', fix: { label: 'Same everywhere', run: t => ({ ...t, media: t.media.map(m => (talk.some(p => p.clip!.key === m.key) ? { ...m, volume: talk[0].clip!.volume } : m)) }) } });
  // picture
  for (const p of pieces) if (p.secs < 0.35 && !p.fx?.still) out.push({ id: `flash-${p.id}`, level: 'look', at: p.at, text: `“${short(p.label)}” is only ${p.secs.toFixed(2)} s: it will look like a mistake` });
  const files = [...pieces.filter(p => p.clip && plain(p.fx)).map(p => ({ ref: p.clip!.ref, a: p.clip!.start, b: p.clip!.end, at: p.at, name: p.label })), ...layers.filter(l => l.kind === 'video' && l.ref && plain(l.fx)).map(l => ({ ref: l.ref!, a: l.start, b: l.start + l.len, at: l.at, name: l.name }))];
  files.forEach((f, i) => { const d = files.slice(0, i).find(g => g.ref === f.ref && Math.min(f.b, g.b) - Math.max(f.a, g.a) > 0.5); if (d) out.push({ id: `twice-${i}`, level: 'look', at: Math.max(f.at, d.at), text: `The same moment of “${short(f.name)}” is shown twice (also at ${Math.min(f.at, d.at).toFixed(1)} s)` }); });
  // words cut in half, sentences torn apart
  for (const p of talk) {
    if (!plain(p.fx)) continue;
    const c = p.clip!, w = (t: number) => x.said.filter(s => s.refs.includes(c.ref)).flatMap(s => s.words).find(q => t > q.start + 0.09 && t < q.end - 0.09);
    const next = pieces[pieces.indexOf(p) + 1], goes = (next?.clip && next.clip.ref === c.ref && Math.abs(next.clip.start - c.end) < 0.05) || layers.some(l => l.id.startsWith(VOICE) && Math.abs(l.at - (p.at + p.secs)) < 0.1 && Math.abs(l.start - c.end) < 0.05);
    const last = !goes && w(c.end);
    // the first word of a sentence that was cut out: it goes too
    if (last && x.said.some(s => s.refs.includes(c.ref) && s.words[0] === last && s.end - c.end > 0.5) && last.start - c.start > 0.4) {
      out.push({ id: `word-${p.id}`, level: 'fix', at: Math.max(0, p.at + p.secs - 0.5), text: `A bit of “${last.word}” from the next sentence is still heard`, fix: { label: 'Cut it off', run: t => ({ ...t, media: t.media.map(m => (m.key === c.key ? { ...m, end: r2(last.start - 0.02) } : m)) }) } });
      continue;
    }
    if (last) out.push({ id: `word-${p.id}`, level: 'fix', at: Math.max(0, p.at + p.secs - 0.5), text: `The word “${last.word}” is cut off`, fix: { label: 'Let it finish', run: t => ({ ...t, media: t.media.map(m => (m.key === c.key ? { ...m, end: r2(Math.min(m.dur, last.end + 0.06)) } : m)) }) } });
  }
  talk.forEach((p, i) => { const q = talk[i + 1], j = x.tl.joins?.[p.id]; if (q && pieces[pieces.indexOf(p) + 1] === q && q.clip!.ref === p.clip!.ref && j?.d && j.d > 0.15) out.push({ id: `join-${p.id}`, level: 'look', at: p.at + p.secs - 0.3, text: 'A transition between two parts of your own talk: a plain cut looks calmer', fix: { label: 'Plain cut', run: t => ({ ...t, joins: { ...t.joins, [p.id]: { type: 'cut', d: 0 } } }) } }); });
  const looks = new Set(talk.map(p => JSON.stringify([p.fx?.grade || null, p.fx?.look || null])));
  if (looks.size > 1) out.push({ id: 'colour', level: 'fix', at: talk[0].at, text: 'Your clips don’t all have the same colours', fix: { label: 'Same colours', run: t => ({ ...t, fx: { ...t.fx, ...Object.fromEntries(talk.map(p => { const f = { ...t.fx?.[p.id] }, a = t.fx?.[talk[0].id]; delete f.grade; delete f.look; delete f.lookAmt; return [p.id, { ...f, ...(a?.grade ? { grade: a.grade } : {}), ...(a?.look ? { look: a.look, lookAmt: a.lookAmt } : {}) }]; })) } }) } });
  // a long stretch of the same picture
  let from = 0;
  const cuts = [...pieces.map(p => p.at), ...layers.filter(l => l.row === 'over' && l.box.w * l.box.h > 0.5).flatMap(l => [l.at, l.at + l.len]), end].sort((a, b) => a - b);
  for (const c of cuts) { if (c - from > 14) out.push({ id: `still-${from}`, level: 'look', at: from, text: `${Math.round(c - from)} s without anything new to look at` }); from = Math.max(from, c); }
  const rank = { stop: 0, fix: 1, look: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level] || a.at - b.at);
}
