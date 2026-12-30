'use client';
import { useEffect, useRef, useState } from 'react';
import { call, errorText } from '@/lib/library';
import { cleanClip, cleanVideo, type Cleaned } from '@/lib/cleanVideo';
import { useStored } from '@/lib/useStored';
import { withoutFillers } from '@/lib/reelAi';
import { newKey, textLayer, type Layer, type MediaItem, type Tracks } from '@/lib/reelTimeline';
import { approved, decisions, type Decision } from '@/lib/edl';
import { keepTogether, type Review } from '@/lib/review';
import { SHOWN, VOICE, keepScenes } from '@/lib/editOps';
import { BLIP, SOUNDS, STICK, STICKERS, blipLayer, stickerLayer, textStyles } from '@/lib/feel';
import { ALL_WANTS, arrange, bringForward, carry, editTimeline, fitPlan, hushed, leadLayer, onTop, panTo, plain, subLen, visualsOf, type FilmShots, type Pair, type EditorPlan, type HeardClip, type Line, type Piece, type Scene, type Visual, type Wants, type Word } from '@/lib/autoEdit';

export interface EditorModel { id: string; name: string; paid: boolean; note: string; env: string[]; signup: string; ready: boolean; via: string; price: [number, number] | null }
export type Letters = 'tanglish' | 'native' | 'english';
/** full = the whole screen, half = the lower half, window = a small picture; you stay in view in the last two. mix = they take turns */
export type ShotLayout = 'full' | 'half' | 'window' | 'mix';
export const LAYOUTS: Array<{ id: ShotLayout; label: string }> = [{ id: 'full', label: 'Full screen, you are heard' }, { id: 'half', label: 'Split: you above, the film below' }, { id: 'window', label: 'In a window, you stay full screen' }, { id: 'mix', label: 'Take turns' }];
export interface EditorPrefs { /** the ticked AIs (null = the free ones that are set up, and Claude) */ models: string[] | null; want: Wants; letters: Letters; /** the list of decisions first, nothing is changed before you say so */ listFirst: boolean; /** how much of the talk is covered by trailer shots, 0–1 */ away: number; /** how a shot is shown while you talk */ layout: ShotLayout }
const PREFS: EditorPrefs = { models: null, want: ALL_WANTS, letters: 'tanglish', listFirst: false, away: 0.5, layout: 'full' };
export const tickedModels = (p: EditorPrefs, list: EditorModel[] | null) => p.models || (list || []).filter(m => (m.ready && !m.paid) || m.id === 'claude-opus').map(m => m.id);

export interface EditReport {
  idea: string; by: string; dollars: number | null; tried: string[]; did: string[];
  /** every decision, with its part of the file, reason and how sure the AI is */ list: Decision[]; /** the ones you rejected */ off: string[];
  /** nothing is changed yet: it waits for your yes */ waiting: boolean;
}
/** What your thoughts say about these lines: what must stay, what to bring across. */
export interface Brief { review: Review | null; must: number[]; how: string; noSpoilers: boolean; points: Array<{ text: string; section: string; lines: number[] }>; /** what you and the critics both say */ shared: string[] }
export type BriefOf = (lines: Line[], refOf: (clip: string) => string) => Promise<Brief>;
const NO_BRIEF: Brief = { review: null, must: [], how: '', noSpoilers: false, points: [], shared: [] };
/** What the Reel maker gives the editor to work with. */
export interface EditorHost {
  /** the Reel's frame */ size: { w: number; h: number };
  tl: Tracks; pieces: Piece[]; title: string; total: number; moods: string[];
  /** which post this is */ post: string; /** the longest this shape may be (seconds) */ limit: number;
  music: { name: string; volume: number } | null; setMusicVolume: (v: number) => void;
  /** pictures you collected, for the chat */ pictures?: () => Array<{ ref: string; label: string; what: string }>;
  films: string[]; /** the trailers that are loaded: their best moments */ shots: FilmShots[]; /** the films' saved trailers are put in, when they aren't yet */ needTrailers: () => Promise<void>;
  /** what critics and viewers wrote about the films */ critics: () => Promise<Array<{ by: string; text: string; rating?: string }>>;
  hasMusic: boolean;
  /** a new main track */ put: (tl: Tracks, order: string[], secs: Record<string, number>, /** pieces that go */ gone?: string[]) => void;
  /** seconds of covers and endings that aren't pieces */ extra: number;
  setTl: (f: (t: Tracks) => Tracks) => void;
  addMusic: (mood: string) => string | null;
  /** one Undo for the whole edit */ begin: () => void; end: () => void;
  /** the Reel as it is now; the function puts it back */ keep: () => () => void;
  undo: (() => void) | null;
  captions: (words: Word[]) => Layer[];
}
export const settle = (ms = 150) => new Promise(r => setTimeout(r, ms));
const tidy = (x: Line): Array<[number, number]> => withoutFillers(x.start, x.end, x.words) || [[x.start, x.end]];
/** did you change the Reel after the edit? */
export const print = (t: Tracks) => JSON.stringify([t.media, t.fx, t.joins, t.layers.map(l => [l.id, l.text, l.at, l.len, l.box])]);
const big = (text: string, at: number, len: number, cine: string, y: number, size: number): Layer => ({ ...textLayer(at, text), len, look: 'plain', textSize: size, cine, box: { x: 0.06, y, w: 0.88, h: Math.min(0.24, (Math.ceil((text.length * size * 0.72) / 900) * size * 1.76 + 40) / 1920) } });

/** a trailer shot over you, a little slow push on it */
export const shotLayer = (lay: NonNullable<Visual['lay']>, at: number, len: number): Layer => ({ ...textLayer(at), id: `${SHOWN}${newKey()}`, row: 'over', kind: 'video', name: lay.name, text: undefined, look: undefined, textSize: undefined, ref: lay.ref, start: lay.start, dur: lay.dur, pan: lay.pan, len, volume: 0, box: { x: 0, y: 0, w: 1, h: 1 }, fx: { keys: [{ t: 0, x: 0, y: 0, s: lay.zoom, r: 0, o: 1 }, { t: len, x: 0, y: 0, s: Math.round(lay.zoom * 106) / 100, r: 0, o: 1 }] } });
/** the same shot in the lower half or in a window: your face stays in view */
export function placedShot(lay: NonNullable<Visual['lay']>, at: number, len: number, how: ShotLayout, i: number, wide: boolean): Layer {
  const l = shotLayer(lay, at, len), as = how === 'mix' ? (['full', 'window', 'half'] as const)[i % 3] : how;
  if (as === 'full') return l;
  const box = as === 'half' ? (wide ? { x: 0.5, y: 0, w: 0.5, h: 1 } : { x: 0, y: 0.5, w: 1, h: 0.5 }) : wide ? { x: 0.62, y: 0.08, w: 0.34, h: 0.34 } : { x: 0.06, y: 0.55, w: 0.88, h: 0.28 };
  return { ...l, box, near: lay.zoom > 1.01 ? lay.zoom : undefined, fx: { enter: 'fade', leave: 'fade' } };
}
/** library things by their id; what isn't there is left out */
export async function fromLibrary(ids: string[]): Promise<Map<string, MediaItem>> {
  const all = await Promise.all([...new Set(ids.filter(Boolean))].map(async id => [id, await call<MediaItem>('/reel-media/use', { body: { ref: `lib:${id}` } }).catch(() => null)] as const));
  return new Map(all.filter((x): x is readonly [string, MediaItem] => !!x[1]));
}
export const bigText = (text: string, at: number, len: number) => big(text, at, len, 'sweep', 0.1, 76);
interface Last { /** pieces that were only brought in for this edit: what fits nothing you say goes again */ loose: string[]; /** upright recordings in a wide video: filling the frame would cut your head off */ tall: string[]; off: string[]; must: number[]; names: Map<string, string>; hasTitle: boolean; /** your recordings → their cleaned copies */ clean: Map<string, Cleaned>; visuals: Visual[]; pairs: Pair[]; /** your video from the corner, that becomes the main one */ lead: ReturnType<typeof bringForward> | null; back0: () => void; heard: HeardClip[]; plan: EditorPlan; want: Wants; refs: Map<string, string>; back: number[]; after: string; by: string; dollars: number | null; tried: string[]; hadMusic: boolean; /** trailer scenes that were looked at */ studied: number }

/** Your thoughts have the last word: slips and (when you want it) spoilers go, what you marked stays, no sentence loses the one it needs. */
function withBrief(plan: EditorPlan, b: Brief, lines: Line[]): EditorPlan {
  if (!b.review) return plan;
  const WHY = { repeat: 'You say it again, better', mistake: 'A slip', unfinished: 'The sentence breaks off', 'off topic': 'Not about the film', keep: '' };
  const secs = (ns: number[]) => lines.filter(l => ns.includes(l.n)).reduce((a, l) => a + l.end - l.start, 0), all = secs(lines.map(l => l.n));
  let cut = plan.cut.filter(c => !b.must.includes(c.n));
  for (const l of b.review.lines) {
    const why = b.noSpoilers && l.spoiler ? 'Gives the film away' : WHY[l.kind];
    if (why && !b.must.includes(l.n) && l.n !== plan.titleAfter && !cut.some(c => c.n === l.n) && secs([...cut.map(c => c.n), l.n]) < all * 0.6) cut = [...cut, { n: l.n, why, sure: 65 }];
  }
  cut = keepTogether(cut.sort((p, q) => p.n - q.n), b.review);
  const gone = new Set(cut.map(c => c.n));
  return { ...plan, cut, texts: plan.texts.filter(t => !gone.has(t.n)), zooms: plan.zooms.filter(t => !gone.has(t.n)) };
}

/** “Edit it for me”: it hears and sees the timeline, a ticked AI plans, and the edit lands as normal blocks. */
export function useAutoEdit(host: EditorHost) {
  const [saved, setPrefs] = useStored<EditorPrefs>('reelEditor.v1', PREFS);
  const prefs: EditorPrefs = { ...PREFS, ...saved, want: { ...ALL_WANTS, ...saved.want } };
  const [models, setModels] = useState<EditorModel[] | null>(null);
  const [step, setStep] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [report, setReport] = useState<EditReport | null>(null);
  const last = useRef<Last | null>(null);
  /** recordings → their cleaned copies, of every edit since this was opened: the words are at the same seconds in both */
  const copies = useRef(new Map<string, string>());
  // the steps wait for the screen: they always read the newest timeline
  const now = useRef(host);
  useEffect(() => { now.current = host; });
  const load = () => call<EditorModel[]>('/reel-editor/models').then(l => { setModels(l); return l; });
  useEffect(() => { load().catch(() => setModels([])); }, []);

  const listOf = (l: Last) => decisions({ plan: l.plan, want: l.want, heard: l.heard, visuals: l.visuals, pairs: l.pairs, names: l.names, cleaned: [...new Set([...l.clean.values()].flatMap(c => c.did))], hasTitle: l.hasTitle, must: l.must });
  const apply = async (full: Last) => {
    // only what you didn't reject
    const ok = approved(full.plan, full.want, new Set(full.off));
    const l: Last = { ...full, plan: ok.plan, want: ok.want, clean: ok.clean ? full.clean : new Map() };
    l.clean.forEach((c, ref) => copies.current.set(ref, c.ref));
    if (l.lead) { now.current.put(l.lead.tl, l.lead.order, {}); await settle(250); }
    const h = now.current;
    const before = h.pieces, old = h.tl.layers;
    const talks = l.heard.some(x => x.lines.length);
    const placed = new Set(l.want.show && talks ? l.plan.show.map(q => q.v) : []);
    // what lies over you now isn't also on the main track
    const loose = l.loose.filter(id => before.some(p => p.id === id));
    const goes = l.want.show && talks ? [...loose, ...before.filter(p => p.kind === 'shot').map(p => p.id), ...l.visuals.flatMap(v => (v.piece && placed.has(v.v) ? [v.piece] : []))] : [];
    const r = editTimeline({ visuals: l.visuals, tl: h.tl, pieces: before, heard: l.heard, plan: l.plan, want: l.want, back: l.back, limit: h.limit - 1 - h.extra, key: newKey, clean: tidy });
    for (const k of Object.keys(r.under)) r.under[k] = cleanClip(r.under[k], l.clean);
    /** which file a clip plays now */
    const refNow = (id: string) => { const f = l.refs.get(id) || ''; return l.clean.get(f)?.ref || f; };
    h.put({ ...r.tl, media: r.tl.media.filter(m => !goes.includes(`m-${m.key}`)).map(m => (l.tall.includes(m.ref) && m.size === 'fill' ? { ...m, size: 'fit' } : m)).map(m => cleanClip(m, l.clean)) }, r.order.filter(id => !goes.includes(id)), r.secs, goes.filter(id => !id.startsWith('m-')));
    const track = l.want.addMusic && !l.hadMusic ? h.addMusic(l.plan.mood) : null;
    await settle();
    const p = now.current.pieces;
    const top = onTop({ visuals: l.visuals, pairs: l.pairs, under: r.under, now: p, heard: l.heard, refOf: refNow, plan: l.plan, want: l.want, back: l.back });
    // line by line: a subtitle never mixes two sentences, and it's gone when the next one starts
    const subs = top.words.flatMap((line, i) => { const next = top.words[i + 1]?.[0].start ?? Infinity; return h.captions(line).map(c => ({ ...c, len: Math.min(c.len, subLen(c.at, c.at + c.len, next)) })); });
    const styles = textStyles(l.plan.tone);
    const lib = await fromLibrary([...top.stickers.map(q => STICKERS[q.feel]), ...top.sounds.map(q => SOUNDS[q.kind])]);
    const stickers = top.stickers.flatMap((q, i) => { const x = lib.get(STICKERS[q.feel]); return x ? [stickerLayer(x, q.at, q.len, i)] : []; });
    const blips = top.sounds.flatMap(q => { const x = lib.get(SOUNDS[q.kind]); return x ? [blipLayer(x, q.at)] : []; });
    const made: Layer[] = [
      ...stickers, ...blips,
      ...subs,
      ...(top.hook ? [big(top.hook.text, top.hook.at, top.hook.len, styles.hook, 0.09, 92)] : []),
      ...top.texts.map((t, i) => big(t.text, t.at, t.len, styles.texts[i % 2], 0.1, 76)),
      ...top.show.flatMap((q, i): Layer[] => {
        const v = l.visuals.find(w => w.v === q.v);
        if (!v?.lay) return [];
        return [placedShot(v.lay, q.at, q.len, prefs.layout || 'full', i, h.size.w > h.size.h)];
      }),
      // your voice goes on under the slides
      ...p.flatMap((x): Layer[] => { const c = r.under[x.id]; return c ? [{ ...textLayer(x.at), id: `${VOICE}${newKey()}`, row: 'sound', kind: 'sound', name: 'Your voice', text: undefined, look: undefined, textSize: undefined, ref: c.ref, start: c.start, dur: c.dur, len: Math.round((c.end - c.start) * 100) / 100, hasAudio: true, volume: c.volume, duck: true, fx: { part: [1, 1], ...(l.want.voice ? { voice: 'studio' } : {}) } }] : []; }),
    ];
    // your own blocks go along; earlier subtitles give way to the new ones
    const gone = new Set(r.doubled.map(x => x.id));
    const spots = new Map(top.show.flatMap(q => { const id = l.visuals.find(v => v.v === q.v)?.layer; return id ? [[id, q] as const] : []; }));
    const mine = carry(old.filter(x => !gone.has(x.id) && !x.id.startsWith(SHOWN) && !x.id.startsWith(VOICE) && !x.id.startsWith(STICK) && !x.id.startsWith(BLIP) && !(subs.length && x.kind === 'text' && x.words === 'karaoke')), before, p).map(x => { const q = spots.get(x.id); return q ? { ...x, at: q.at, len: q.len } : x; });
    // only you are heard while you talk
    const talk = p.flatMap((x): Array<[number, number]> => (r.under[x.id] || (x.clip && l.heard.some(q => q.lines.length && refNow(q.id) === x.clip!.ref) && !x.clip.title) ? [[x.at, x.at + x.secs]] : []));
    const quiet = l.want.quiet && talks ? hushed([...mine, ...made], talk, x => x.id.startsWith(VOICE) || x.id.startsWith(BLIP)) : { layers: [...mine, ...made], n: 0 };
    const list = listOf(full);
    now.current.setTl(t => ({ ...t, layers: quiet.layers, log: [...(t.log || []), { at: Date.now(), by: l.by || 'Simple rules', text: l.plan.idea || 'Edited for you', ops: list.filter(d => !full.off.includes(d.id)).map(d => `${d.type}: ${d.text}`.slice(0, 160)) }].slice(-40) }));
    await settle(500);
    last.current = { ...full, after: print(now.current.tl) };
    const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
    const placedLoose = goes.length ? l.visuals.filter(v => v.piece && placed.has(v.v) && loose.includes(v.piece)).length : loose.length;
    const lines = l.heard.flatMap(x => x.lines);
    const cutLines = l.want.cut ? l.plan.cut.filter(c => !l.back.includes(c.n)).length : 0;
    setReport({
      idea: l.plan.idea, by: l.by, dollars: l.dollars, tried: [...l.tried, ...(now.current.total > now.current.limit ? [`The video is still ${now.current.total.toFixed(0)} s and ${now.current.limit} s is the limit: take out some slides, or ask for “shorter” above and edit again`] : [])],
      did: [
        l.tall.length ? 'Your upright video is shown whole in the wide frame, with a soft background (its size can be changed on each clip)' : '',
        l.lead ? 'Made your video the main one: it was small in the corner' : '',
        Object.keys(r.under).length ? `${n(Object.keys(r.under).length, 'slide or story', 'slides and stories')} shown where you talk about it, your voice goes on` : '',
        loose.length > placedLoose ? `Left out ${n(loose.length - placedLoose, 'picture')} that fit nothing you say` : '',
        r.doubled.length ? 'Took out the second copy of your video that lay on top (it doubled your voice)' : '',
        r.saved > 0.3 ? `Cut ${r.saved.toFixed(0)} s: pauses${cutLines ? ` and ${n(cutLines, 'line')}` : ''}` : '',
        r.brightened ? r.brightened === 1 ? 'Brightened your video and gave it colour' : `Brightened ${r.brightened} clips and gave them colour` : '',
        Object.keys(r.secs).length ? 'Slides shown a little shorter, so it fits' : '',
        r.moved ? 'Zooms and slow camera moves' : '',
        r.joined ? n(r.joined, 'transition') : '',
        r.titleAt > 0 ? 'Your title animation comes after your greeting' : '',
        subs.length ? n(subs.length, 'subtitle') : '',
        top.hook ? `Hook on screen: “${top.hook.text}”` : '',
        top.texts.length ? n(top.texts.length, 'key text') : '',
        stickers.length ? n(stickers.length, 'sticker') : '',
        blips.length ? n(blips.length, 'soft sound') : '',
        l.studied ? `Went through the trailer: ${n(l.studied, 'scene')}${top.show.length ? '' : ', none fits what you say, so you stay on screen'}` : '',
        top.show.length ? `${n(top.show.length, 'shot or picture', 'shots and pictures')} over your voice, where they fit what you say` : '',
        quiet.n ? `${n(quiet.n, 'other sound')} switched off while you talk` : '',
        ...new Set([...l.clean.values()].flatMap(c => c.did)),
        l.want.voice && lines.length && !l.clean.size ? 'Cleaned your voice' : '',
        track ? `Music: ${track}` : '',
      ].filter(Boolean),
      list, off: full.off, waiting: false,
    });
  };

  /** one click */
  const start = async (wish = '', briefOf?: BriefOf, loose: string[] = []) => {
    if (step) return;
    setErr(null); setReport(null);
    // edited already and not touched since: the new edit starts from your Reel as it was
    if (last.current && !report?.waiting && print(now.current.tl) === last.current.after) {
      now.current.begin();
      try { last.current.back0(); await settle(250); } finally { now.current.end(); }
    }
    last.current = null;
    let first = print(now.current.tl);
    try {
      if (prefs.want.show && now.current.films.length) { await now.current.needTrailers().catch(() => null); await settle(200); }
      const real = now.current;
      first = print(real.tl);
      const trailers = real.shots.map(f => f.ref);
      const inFront = prefs.want.cut ? leadLayer(real.tl.layers, real.pieces, trailers) : null;
      const lead = inFront && bringForward(real.tl, real.pieces, inFront, newKey());
      const h: EditorHost = lead ? { ...real, tl: lead.tl, pieces: lead.pieces, total: real.extra + lead.pieces.reduce((a, p) => a + p.secs, 0) } : real;
      // a copy lying on top is not heard twice; your title video stays as it is
      const clips = h.pieces.filter(p => p.clip && !p.clip.title && !trailers.includes(p.clip.ref));
      if (!h.pieces.length) throw new Error('Put something on the timeline first.');
      setStep('Listening to what you say and looking at your video');
      const list = models?.length ? models : await load().catch(() => []);
      const ids = tickedModels(prefs, list), asks = ids.length ? ids : ['none'];
      /** meanwhile every trailer is gone through, scene by scene (once: it is kept beside the trailer). A long list of films keeps its best moments. */
      const missed: string[] = [];
      const study = prefs.want.show && clips.length && h.shots.length <= 4 ? Promise.all(h.shots.map(async f => {
        const r = await call<{ scenes: Scene[]; tried: string[] }>('/reel-editor/scenes', { body: { ref: f.ref, film: f.title, models: asks } }).catch(() => null);
        if (!r?.scenes.some(s => s.what)) { missed.push(`The trailer of ${f.title} couldn’t be studied just now, so only its best moments were used`); return f; }
        return { ...f, scenes: r.scenes };
      })) : Promise.resolve(h.shots);
      const heard = clips.length ? (await call<{ clips: HeardClip[] }>('/reel-editor/understand', { body: { names: [h.title, ...h.films], clips: clips.map(p => ({ id: p.id, ref: p.clip!.ref, start: p.clip!.start, end: p.clip!.end, sound: p.clip!.hasAudio && p.clip!.volume > 0 && plain(p.fx) })) } })).clips : [];
      const lines = heard.flatMap(c => c.lines);
      const refs = new Map(clips.map(p => [p.id, p.clip!.ref]));
      // your thoughts first: the plan has to bring them across
      const briefing = lines.length && briefOf ? briefOf(lines, id => refs.get(id) || '').catch(() => NO_BRIEF) : Promise.resolve(NO_BRIEF);
      if (lines.length && h.shots.length) setStep('Going through the trailer, scene by scene');
      const films0 = lines.length ? await study : h.shots;
      if (lines.length) setStep('Comparing with your thoughts and with online reviews');
      const brief = await briefing;
      const visuals = lines.length ? visualsOf(h.pieces, heard, h.tl.layers, films0, 14, brief.noSpoilers) : [];
      if (prefs.want.show && lines.length) for (const f of h.films) if (!h.shots.some(s => s.title === f) && h.films.length <= 4) missed.push(`There is no trailer of ${f} here, so none of its shots are shown: add the file under Trailer shots and edit again`);
      setStep(visuals.length ? 'Matching stories, pictures and shots to what you say' : 'Planning the edit');
      const talk = clips.filter(p => heard.find(x => x.id === p.id)?.lines.length);
      const w = prefs.want;
      /** at the same time as the thinking: your recordings cleaned (a copy, kept: the next edit has it at once) */
      const say = { plan: visuals.length ? 'Matching stories, pictures and shots to what you say' : 'Planning the edit', done: false };
      const clean = new Map<string, Cleaned>();
      let unclean = '';
      const cleaning = (async () => {
        if (!w.zoom && !w.grain && !w.voice) return;
        for (const ref of [...new Set(talk.map(p => p.clip!.ref))].slice(0, 3)) {
          try {
            const c = await cleanVideo(ref, { zoom: w.zoom, blur: w.zoom, grain: w.grain, voice: w.voice }, (s, pct) => { if (say.done) setStep(`${s} (${pct} %)`); });
            clean.set(ref, { ...c, did: c.did.length ? c.did : [w.zoom && 'Closer to you, people behind you out of focus', w.grain && 'Grain removed', w.voice && 'Only your voice: room and background sounds removed'].filter((x): x is string => !!x) });
          } catch (e) { unclean = `Your video couldn’t be cleaned: ${errorText(e)}`; }
        }
      })();
      const said = lines.map((x, i) => ({ n: x.n, text: x.text, secs: x.end - x.start, pause: lines[i + 1]?.clip === x.clip ? lines[i + 1].start - x.end : 0 }));
      const films = h.films.map(title => ({ title })), shown = visuals.map(v => ({ v: v.v, kind: v.kind, label: v.label, what: v.what, seen: v.seen, mine: v.mine }));
      /** at the same time as the plan: which picture goes with which sentence */
      const matching = prefs.want.show && visuals.length ? call<{ pairs: Pair[]; skip: number[]; spots: Array<{ v: number; x: number }>; sees?: Array<{ v: number; what: string }>; by: string; dollars: number | null }>('/reel-editor/match', { body: { models: ids.length ? ids : ['none'], title: h.title, films, lines: said, visuals: shown, noSpoilers: brief.noSpoilers, look: visuals.filter(v => v.lay && !v.seen).map(v => ({ ref: v.lay!.ref, t: (v.lay!.start + v.lay!.end) / 2, at: `v${v.v}` })) } }).catch(() => null) : null;
      /** meanwhile: where the face is in each wide shot, so a tall frame shows the person and not the wall beside them */
      const looking = matching ? (async () => {
        const found = new Map<number, { x: number | null; size: { w: number; h: number } }>();
        const todo = visuals.filter(v => v.lay && !v.seen);
        const one = async (): Promise<void> => {
          for (let v = todo.shift(); v; v = todo.shift()) {
            const f = await call<{ face: number | null; size: { w: number; h: number } | null }>('/reel-pro/follow', { body: { ref: v.lay!.ref, start: v.lay!.start, end: Math.min(v.lay!.end, v.lay!.start + 4) } }).catch(() => null);
            if (!f?.size) continue;
            found.set(v.v, { x: f.face, size: f.size });
          }
        };
        await Promise.all([one(), one()]);
        return found;
      })() : null;
      const r = await call<{ plan: EditorPlan; by: string; dollars: number | null; tried: string[] }>('/reel-editor/plan', { body: {
        models: ids.length ? ids : ['none'], wish: [wish, brief.how].filter(Boolean).join('. '), limit: h.limit, must: brief.must, points: brief.points, shared: brief.shared, noSpoilers: brief.noSpoilers, title: h.title, total: h.total, letters: prefs.letters, subtitles: prefs.want.subs, moods: h.moods, hasTitle: prefs.want.title && h.pieces.some(p => p.clip?.title),
        lines: said,
        pieces: h.pieces.map(p => ({ label: p.label, kind: p.clip?.title ? 'title video' : talk.includes(p) ? 'talking video' : p.clip ? 'video' : 'picture', secs: p.secs })),
        films, visuals: prefs.want.show ? shown.slice(0, 20) : [],
        look: [...(talk.length ? talk : clips).slice(0, 2).flatMap(p => [0.15, 0.6].map(k => ({ ref: p.clip!.ref, t: p.clip!.start + (p.clip!.end - p.clip!.start) * k, at: p.label })))],
      } });
      const matched = await matching, faces = await looking;
      say.done = true;
      await cleaning;
      if (print(now.current.tl) !== first) throw new Error('You changed the timeline while it was thinking, so nothing was edited. Press the button again.');
      setStep('Cutting, colouring and putting it together');
      if (matched?.sees) keepScenes(visuals, matched.sees);
      const pairs = matched?.pairs || [];
      const seen = visuals.filter(v => !matched?.skip.includes(v.v)).map(v => {
        const f = faces?.get(v.v);
        const sees = matched?.sees?.find(q => q.v === v.v)?.what;
        if (sees && v.lay) v = { ...v, what: sees };
        return v.lay && f ? { ...v, lay: { ...v.lay, pan: panTo(f.x ?? matched?.spots.find(q => q.v === v.v)?.x ?? 0.5, f.size, h.size.w / h.size.h) } } : v;
      });
      const planned = withBrief(r.plan, brief, lines);
      const thought = prefs.want.show ? arrange(planned, lines, seen, pairs, prefs.away) : { ...planned, show: [] };
      const shotIds = new Set(prefs.want.show && lines.length ? [...loose, ...h.pieces.filter(p => p.kind === 'shot').map(p => p.id)] : []);
      const fitted = fitPlan({ visuals: seen, tl: h.tl, pieces: h.pieces.filter(p => !shotIds.has(p.id)), heard, plan: thought, want: prefs.want, back: [], must: brief.must, limit: h.limit - 1 - h.extra, key: newKey, clean: tidy });
      // lines that went to make it fit took their pictures with them: those find another line
      const plan = prefs.want.show ? arrange(fitted, lines, seen, pairs, prefs.away) : fitted;
      // the studied shots that are used: the person in them has to be in a tall frame
      const sizes = new Map<string, { w: number; h: number }>();
      const inPlan = seen.filter(v => v.seen && v.lay && plan.show.some(s => s.v === v.v));
      for (let i = 0; i < inPlan.length; i += 2) await Promise.all(inPlan.slice(i, i + 2).map(async v => {
        const f = await call<{ face: number | null; size: { w: number; h: number } | null }>('/reel-pro/follow', { body: { ref: v.lay!.ref, start: v.lay!.start, end: Math.min(v.lay!.end, v.lay!.start + 4) } }).catch(() => null);
        if (f?.size) { sizes.set(v.lay!.ref, f.size); v.x = f.face ?? v.x; }
      }));
      for (const v of seen) { const size = v.seen && v.lay && sizes.get(v.lay.ref); if (size) v.lay = { ...v.lay!, pan: panTo(v.x ?? 0.5, size, h.size.w / h.size.h) }; }
      const tall: string[] = [];
      if (h.size.w > h.size.h) for (const ref of new Set(talk.map(p => p.clip!.ref))) {
        const f = await call<{ size: { w: number; h: number } | null }>('/reel-pro/follow', { body: { ref, start: 0, end: 1 } }).catch(() => null);
        if (f?.size && f.size.h > f.size.w) tall.push(ref);
      }
      const back0 = now.current.keep();
      const edit: Last = { loose, tall, off: [], must: brief.must, names: new Map(clips.map(p => [p.id, p.label])), hasTitle: h.pieces.some(p => p.clip?.title), clean, pairs, lead: lines.length ? lead : null, visuals: seen, back0, heard, plan, want: prefs.want, refs, back: [], after: first, by: r.by, dollars: r.dollars, studied: films0.reduce((a, f) => a + (f.scenes?.length || 0), 0), tried: [...missed, ...(unclean ? [unclean] : []), ...(lines.length && !heard.every(x => x.heard) ? ['The words couldn’t be read just now, so there are no subtitles: try again later'] : []), ...r.tried], hadMusic: h.hasMusic };
      if (prefs.listFirst) {
        last.current = edit;
        setReport({ idea: plan.idea, by: r.by, dollars: r.dollars, tried: edit.tried, did: [], list: listOf(edit), off: [], waiting: true });
        return;
      }
      now.current.begin();
      try { await apply(edit); } finally { now.current.end(); }
    } catch (e) { setErr(errorText(e)); }
    finally { setStep(null); }
  };
  /** you ticked or unticked decisions: the edit once more without the rejected ones, from the Reel as it was */
  const choose = async (off: string[]) => {
    const l = last.current;
    if (!l || step) return;
    const waiting = !!report?.waiting;
    if (print(now.current.tl) !== l.after) { setErr(waiting ? 'You changed the timeline since this list was made. Press “Edit it again” for a new list.' : 'You changed the Reel after the edit, so this can’t be swapped without losing your changes. Tell the editor under “Ask the editor” what should come back.'); return; }
    setErr(null); setStep(waiting ? 'Cutting, colouring and putting it together' : 'Changing it');
    now.current.begin();
    try { if (!waiting) { l.back0(); await settle(); } await apply({ ...l, off }); }
    catch (e) { setErr(errorText(e)); }
    finally { now.current.end(); setStep(null); }
  };
  const undoAll = () => { if (report?.waiting) { setReport(null); last.current = null; } else if (last.current && print(now.current.tl) === last.current.after) { now.current.undo?.(); setReport(null); last.current = null; } else setErr('You changed the Reel after the edit: press Undo above the timeline until it’s back.'); };
  return { prefs, setPrefs: (p: Partial<EditorPrefs>) => setPrefs(v => ({ ...PREFS, ...v, ...p })), models, load, step, err, report, start, choose, undoAll, copies };
}
export type AutoEdit = ReturnType<typeof useAutoEdit>;
