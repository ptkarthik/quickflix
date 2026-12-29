'use client';
import { useEffect, useRef, useState } from 'react';
import { call, errorText } from '@/lib/library';
import { newKey, thumbUrl, type Tracks } from '@/lib/reelTimeline';
import { carry, panTo, plain, type HeardClip, type Line, type Visual } from '@/lib/autoEdit';
import { VOICE, keepScenes, lineSpan, sceneOf, opText, planOps, type EditOp, type Said } from '@/lib/editOps';
import { NO_SHEET, isKept, keepSheet, mustLines, orderMoves, readSheet, type Compared, type Review, type Sheet } from '@/lib/review';
import { audit, type Issue } from '@/lib/reelAudit';
import { bigText, print, settle, shotLayer, tickedModels, type AutoEdit, type Brief, type BriefOf, type EditorHost } from './useAutoEdit';

export interface ChatMsg { id: number; who: 'you' | 'editor'; text: string; ops: EditOp[]; /** each in plain words */ says: string[]; off: number[]; state: 'open' | 'done' | 'no'; notes: string[]; by?: string }
interface Talk { key: string; said: Said[] }
const short = (t: string, n = 60) => (t.length > n ? `${t.slice(0, n)}…` : t);

/** “My review” and “Ask the editor”: your thoughts, the words of your recordings, and changes you say in your own words. */
export function useReview(host: EditorHost, auto: AutoEdit) {
  const [state, setState] = useState<{ post: string; sheet: Sheet }>(() => ({ post: host.post, sheet: readSheet(host.post) }));
  const sheet = state.post === host.post ? state.sheet : NO_SHEET;
  const setSheet = (f: (s: Sheet) => Sheet) => setState(v => { const sheet = f(v.post === host.post ? v.sheet : readSheet(host.post)); keepSheet(host.post, sheet); return { post: host.post, sheet }; });
  const [talk, setTalk] = useState<Talk | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  /** your review next to the critics' */
  const [versus, setVersus] = useState<Compared | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const [lost, setLost] = useState<string[]>([]);
  /** the timeline before and after the last change here */
  const [compare, setCompare] = useState<{ before: () => void; after: () => void; print: string; showing: 'before' | 'after' } | null>(null);
  const now = useRef(host);
  useEffect(() => { now.current = host; });
  const nr = useRef(1);

  const base = (ref: string) => [...auto.copies.current].find(([, c]) => c === ref)?.[0] || ref;
  /** the recordings you talk in, cut or whole, also those only heard under a slide */
  const recordings = () => {
    const h = now.current, films = h.shots.map(s => s.ref), out = new Map<string, { ref: string; dur: number }>();
    for (const p of h.pieces) if (p.clip && !p.clip.title && p.clip.hasAudio && p.clip.volume > 0 && !films.includes(p.clip.ref) && plain(p.fx)) out.set(base(p.clip.ref), { ref: p.clip.ref, dur: p.clip.dur });
    for (const l of h.tl.layers) if (l.id.startsWith(VOICE) && l.ref && !out.has(base(l.ref))) out.set(base(l.ref), { ref: l.ref, dur: l.dur });
    return [...out].slice(0, 6).map(([id, x]) => ({ id, ...x }));
  };
  /** every word of your recordings, also of the parts that are cut out */
  const listen = async (): Promise<Said[]> => {
    const all = recordings(), key = all.map(r => r.id).sort().join('|');
    const refs = (id: string) => [...new Set([id, ...[...auto.copies.current].filter(([k]) => k === id).map(([, c]) => c), ...all.filter(r => r.id === id).map(r => r.ref)])];
    if (talk?.key === key) return talk.said.map(s => ({ ...s, refs: refs(s.clip) }));
    if (!all.length) return [];
    setBusy('Listening to your recording');
    const h = now.current;
    const r = await call<{ clips: HeardClip[] }>('/reel-editor/understand', { body: { names: [h.title, ...h.films], clips: all.map(x => ({ id: x.id, ref: x.ref, start: 0, end: x.dur, sound: true })) } });
    const said = r.clips.flatMap(c => c.lines).map(l => ({ ...l, refs: refs(l.clip) }));
    if (!said.length) throw new Error(r.clips.every(c => c.heard) ? 'Nobody talks in this recording.' : 'The words couldn’t be read just now. Try again in a minute.');
    setTalk({ key, said }); setReview(null);
    return said;
  };
  const models = async () => { const l = auto.models?.length ? auto.models : await auto.load().catch(() => []); const ids = tickedModels(auto.prefs, l); return ids.length ? ids : ['none']; };
  const asked = (lines: Line[], s: Sheet) => ({ title: now.current.title, films: now.current.films, how: s.how, thoughts: s.thoughts, lines: lines.map(l => ({ n: l.n, text: l.text, secs: l.end - l.start })) });
  const guard = async (f: () => Promise<void>) => { if (busy || auto.step) return; setErr(null); try { await f(); } catch (e) { setErr(errorText(e)); } finally { setBusy(null); } };

  /** what critics wrote online against what you said; your opinion stays yours */
  const against = async (lines: Line[], s: Sheet): Promise<Compared | null> => {
    const critics = (await now.current.critics()).slice(0, 30);
    if (!critics.length) return null;
    const r = await call<Omit<Compared, 'read'>>('/reel-editor/compare', { body: { models: await models(), title: now.current.title, lines: lines.map(l => ({ n: l.n, text: l.text })), thoughts: s.thoughts.map(t => t.text), critics } });
    const text = (ns: number[]) => ns.flatMap(n => lines.find(l => l.n === n)?.text || []);
    const got: Compared = { ...r, agree: r.agree.map(a => ({ ...a, said: text(a.lines) })), differ: r.differ.map(a => ({ ...a, said: text(a.lines) })), read: critics };
    setVersus(got);
    return got;
  };
  const critics = () => guard(async () => {
    const said = await listen();
    if (!said.length && !sheet.thoughts.length) throw new Error('Put your recording on the timeline, or write a point first.');
    setBusy('Reading online reviews');
    if (!await against(said, sheet)) throw new Error('No online reviews of this film were found yet.');
  });
  /** your thoughts against what you said */
  const match = () => guard(async () => {
    const said = await listen();
    if (!said.length) throw new Error('Put your recording on the timeline first: Add to the Reel, then My videos.');
    setBusy('Matching your thoughts to what you say');
    setReview(await call<Review>('/reel-editor/review', { body: { models: await models(), ...asked(said, sheet) } }));
  });
  const hear = () => guard(async () => { if (!(await listen()).length) throw new Error('Put your recording on the timeline first: Add to the Reel, then My videos.'); });
  /** for “Edit it for me”: the same, about the lines it works with */
  const brief: BriefOf = async (lines, refOf): Promise<Brief> => {
    const s = sheet;
    // reviews of a film nobody looked up yet can take long: the edit doesn't wait forever
    const online = Promise.race([against(lines, s).catch(() => null), settle(60000).then(() => null)]);
    const [r, v] = await Promise.all([s.thoughts.length || s.noSpoilers ? call<Review>('/reel-editor/review', { body: { models: await models(), ...asked(lines, s) } }).catch(() => null) : null, online]);
    void refOf;
    return { review: r, must: mustLines(s, r, lines), how: s.how, noSpoilers: s.noSpoilers, points: s.thoughts.map(t => ({ text: t.text, section: t.section || r?.points.find(p => p.id === t.id)?.section || '', lines: r?.points.find(p => p.id === t.id)?.lines || [] })), shared: v ? v.agree.map(a => `${a.topic} (lines ${a.lines.join(', ')})`) : [] };
  };

  /** trailer shots that can be shown while you talk */
  const shots = (): Visual[] => { const all = now.current.shots; return all.flatMap(f => f.clips.slice(0, Math.max(6, Math.floor(40 / all.length))).map((c, i) => ({ v: 0, kind: 'shot' as const, label: `${f.title}, trailer shot ${i + 1} (${Math.round(c.start)} s)`, lay: { ref: f.ref, name: f.title, start: c.start, end: c.end, dur: f.secs, zoom: f.zoom } }))).map((x, i) => { const what = sceneOf(x.lay); return { ...x, v: i + 1, what, label: what ? `${x.label.replace(/ \(\d+ s\)$/, '')}: ${what}` : x.label }; }).concat((now.current.pictures?.() || []).slice(0, 40).map((p, i) => ({ v: 50 + i, kind: 'picture' as const, label: p.label, what: p.what, lay: { ref: p.ref, name: p.label, start: 0, end: 15, dur: 15, zoom: 1 } })) as never); };
  /** does the changes; one Undo takes them back */
  const run = async (ops: EditOp[], what: string, by = 'You'): Promise<{ done: number; notes: string[] }> => {
    const h = now.current, said = talk ? await listen() : [];
    const visuals = await Promise.all(shots().map(async v => {
      if (!ops.some(o => ['show', 'swap', 'add'].includes(o.do) && o.v === v.v) || !v.lay || v.kind === 'picture') return v;
      const f = await call<{ face: number | null; size: { w: number; h: number } | null }>('/reel-pro/follow', { body: { ref: v.lay.ref, start: v.lay.start, end: Math.min(v.lay.end, v.lay.start + 4) } }).catch(() => null);
      return f?.size ? { ...v, lay: { ...v.lay, pan: panTo(f.face ?? 0.5, f.size, h.size.w / h.size.h) } } : v;
    }));
    const p = planOps({ tl: h.tl, pieces: h.pieces, said, visuals, ops, key: newKey, must: mustLines(sheet, review, said) });
    if (!p.done) return { done: 0, notes: p.notes.length ? p.notes : ['There was nothing to change'] };
    const before = h.keep();
    const subtitled = h.tl.layers.some(l => l.kind === 'text' && l.words === 'karaoke');
    const words = ops.map(o => opText(o, said, h.pieces, h.tl.layers, visuals));
    h.begin();
    try {
      h.put({ ...p.tl, log: [...(p.tl.log || []), { at: Date.now(), by, text: what, ops: words }].slice(-40) }, p.order, p.secs, p.gone);
      if (p.musicVolume !== undefined) h.setMusicVolume(p.musicVolume);
      if (p.mood) h.addMusic(p.mood);
      await settle(250);
      const layers = p.layers(now.current.pieces, {
        key: newKey, shot: (v, at, len) => (!v.lay ? null : v.kind === 'picture' ? { ...shotLayer(v.lay, at, len), kind: 'image' as const, dur: 0, fill: true } : shotLayer(v.lay, at, len)), text: bigText,
        subs: (l, at) => (subtitled ? now.current.captions(l.words.flatMap(w => { const t = at(w.start); return t === null ? [] : [{ word: w.word, start: t, end: t + w.end - w.start }]; })) : []),
      });
      now.current.setTl(t => ({ ...t, layers }));
      await settle(300);
    } finally { now.current.end(); }
    setCompare({ before, after: now.current.keep(), print: print(now.current.tl), showing: 'after' });
    return { done: p.done, notes: p.notes };
  };
  /** before ↔ after */
  const flip = () => { if (!compare) return; const to = compare.showing === 'after' ? 'before' : 'after'; compare[to](); setCompare({ ...compare, showing: to }); };

  const send = (text: string) => guard(async () => {
    const say = text.trim();
    if (!say) return;
    setChat(c => [...c, { id: nr.current++, who: 'you', text: say, ops: [], says: [], off: [], state: 'done', notes: [] }]);
    const said = await listen();
    // what is in the shots: looked at once
    const blind = shots().filter(v => v.kind === 'shot' && !v.what).slice(0, 24);
    if (blind.length && said.length) {
      setBusy('Looking at the trailer shots');
      const m = await call<{ sees?: Array<{ v: number; what: string }> }>('/reel-editor/match', { body: { models: await models(), title: now.current.title, films: now.current.films.map(title => ({ title })), lines: said.map(l => ({ n: l.n, text: l.text, secs: l.end - l.start, pause: 0 })), visuals: blind.map(v => ({ v: v.v, kind: v.kind, label: v.label })), look: blind.map(v => ({ ref: v.lay!.ref, t: (v.lay!.start + v.lay!.end) / 2, at: `v${v.v}` })) } }).catch(() => null);
      if (m?.sees) keepScenes(blind, m.sees);
    }
    setBusy('Thinking');
    const h = now.current, visuals = shots(), must = mustLines(sheet, review, said);
    const over = (at: [number, number] | null) => (at ? h.tl.layers.find(l => !l.off && l.row === 'over' && l.box.w * l.box.h > 0.5 && Math.min(at[1], l.at + l.len) - Math.max(at[0], l.at) > 0.3)?.name || h.pieces.find(p => !p.clip && at[0] >= p.at - 0.05 && at[0] < p.at + p.secs)?.label || '' : '');
    const mine = (ref?: string) => !!ref && said.some(s => s.refs.includes(ref));
    const r = await call<{ say: string; ops: EditOp[]; refused?: string[]; by: string }>('/reel-editor/chat', { body: {
      models: await models(), say, title: h.title, total: h.total, limit: h.limit, how: sheet.how, thoughts: sheet.thoughts, moods: h.moods, music: h.music,
      history: chat.slice(-8).map(m => ({ who: m.who, text: m.state === 'no' ? `${m.text} (the creator said no)` : m.text })),
      lines: said.map(l => { const at = lineSpan(l, h.pieces, h.tl.layers); return { n: l.n, text: l.text, secs: l.end - l.start, at: at ? at[0] : -1, section: review?.lines.find(x => x.n === l.n)?.section || '', must: must.includes(l.n), over: over(at) }; }),
      blocks: h.pieces.map(p => ({ id: p.id, kind: p.clip?.title ? 'title' : mine(p.clip?.ref) ? 'talk' : p.clip ? 'clip' : p.kind || 'picture', label: p.label, at: p.at, secs: p.secs, now: [p.fx?.look && `look ${p.fx.look}`, p.fx?.move, h.tl.joins?.[p.id]?.d ? `then ${h.tl.joins[p.id].type}` : ''].filter(Boolean).join(', ') })),
      tops: h.tl.layers.filter(l => !l.off && !(l.kind === 'text' && l.words === 'karaoke') && l.kind !== 'adjust').map(l => ({ id: l.id, kind: l.kind, label: l.text || l.name, at: l.at, secs: l.len, volume: l.hasAudio ? l.volume : 0 })),
      visuals: visuals.filter(v => !/^title card/i.test(v.what || '') && !(sheet.noSpoilers && /^spoiler/i.test(v.what || ''))).map(v => ({ v: v.v, label: v.label.split(': ')[0], what: `${v.kind === 'picture' ? 'picture ' : ''}${v.what || ''}${h.tl.layers.some(l => !l.off && l.ref === v.lay!.ref && Math.min(l.start + l.len, v.lay!.end) - Math.max(l.start, v.lay!.start) > 0.5) ? ' (already in the video: take another one if you can)' : ''}` })),
    } });
    setChat(c => [...c, { id: nr.current++, who: 'editor', text: r.say, ops: r.ops, says: r.ops.map(o => opText(o, said, h.pieces, h.tl.layers, visuals)), off: [], state: r.ops.length ? 'open' : 'done', notes: r.refused || [], by: r.by }]);
  });
  const put = (id: number, p: Partial<ChatMsg>) => setChat(c => c.map(m => (m.id === id ? { ...m, ...p } : m)));
  const accept = (id: number) => guard(async () => {
    const m = chat.find(x => x.id === id);
    if (!m) return;
    setBusy('Changing the timeline');
    const r = await run(m.ops.filter((_, i) => !m.off.includes(i)), m.text, m.by || 'Editor');
    put(id, { state: r.done ? 'done' : 'open', notes: r.notes });
  });
  /** buttons in “My review” */
  const doNow = (ops: Array<Partial<EditOp> & { do: EditOp['do'] }>, what: string) => guard(async () => {
    setBusy('Changing the timeline');
    const r = await run(ops.map(o => ({ lines: [], on: '', v: 0, after: 0, value: '', amount: 0, why: '', sure: 100, ...o })), what);
    if (!r.done || r.notes.length) throw new Error(r.notes.join('. '));
  });
  /** are the files still there? */
  const find = () => guard(async () => {
    const h = now.current;
    const refs = [...new Set([...h.pieces.flatMap(p => (p.clip ? [p.clip.ref] : [])), ...h.tl.layers.filter(l => l.kind === 'video').flatMap(l => l.ref || [])])];
    setBusy('Checking');
    let unread = false;
    if (recordings().length) await listen().catch(() => { unread = true; });
    setLost((await Promise.all(refs.map(async ref => [ref, await fetch(thumbUrl(ref)).then(r => r.status === 404 || r.status === 400, () => false)] as const))).filter(([, gone]) => gone).map(([ref]) => ref));
    if (unread) throw new Error('Everything else is checked, but your words couldn’t be read just now, so cut-off words weren’t looked for. Press “Check everything” again in a minute.');
  });
  /** what the check found, put right: a clip that gets longer or shorter takes everything after it along */
  const fix = (list: Issue[]) => guard(async () => {
    const h = now.current, before = h.pieces;
    h.begin();
    try {
      h.setTl(t => ({ ...list.reduce((a, i) => i.fix!.run(a), t), log: [...(t.log || []), { at: Date.now(), by: 'Check', text: 'Put right after the check', ops: list.map(i => i.text) }].slice(-40) }));
      await settle(250);
      const after = now.current.pieces;
      now.current.setTl(t => ({ ...t, layers: carry(t.layers, before, after) }));
      await settle();
      // a clip that got shorter may have pushed one subtitle onto the next
      const n = now.current, over = audit({ tl: n.tl, pieces: n.pieces, total: n.total, limit: n.limit, size: n.size, said: [], must: [], lost: [], music: null }).find(i => i.id === 'subs-over');
      if (over) { n.setTl(over.fix!.run); await settle(); }
    } finally { now.current.end(); }
  });
  const said = talk?.said || [];
  return {
    sheet, setSheet, said, review, busy, err, setErr, match, critics, versus, hear, brief, chat, send, accept, fix, reject: (id: number) => put(id, { state: 'no' }), tick: (id: number, i: number) => { const m = chat.find(x => x.id === id); if (m) put(id, { off: m.off.includes(i) ? m.off.filter(x => x !== i) : [...m.off, i] }); },
    must: mustLines(sheet, review, said), lost, find, doNow, short,
    cut: (l: Said) => doNow([{ do: 'cut', lines: [l.n] }], `Cut “${short(l.text)}”`), back: (l: Said) => doNow([{ do: 'keep', lines: [l.n] }], `Brought back “${short(l.text)}”`),
    reorder: () => doNow(review ? orderMoves(review).map(m => ({ do: 'move' as const, ...m })) : [], 'Put your thoughts in the suggested order'),
    canReorder: !!review && orderMoves(review).length > 0 && review.order.some((id, i, a) => i > 0 && Math.min(...(review.points.find(p => p.id === id)?.lines || [Infinity])) < Math.min(...(review.points.find(p => p.id === a[i - 1])?.lines || [0]))),
    at: (l: Said) => lineSpan(l, host.pieces, host.tl.layers), kept: (l: Said) => isKept(sheet, l),
    compare: compare && (print(host.tl) === compare.print || compare.showing === 'before') ? { showing: compare.showing, flip } : null,
    log: (host.tl as Tracks).log || [],
  };
}
export type ReviewDesk = ReturnType<typeof useReview>;
