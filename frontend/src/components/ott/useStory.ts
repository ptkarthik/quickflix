'use client';
import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { call, errorText } from '@/lib/library';
import { proxied } from '@/lib/ott';
import { SOUNDS } from '@/lib/feel';
import { useStored } from '@/lib/useStored';
import { stillFrom, type MediaClip } from '@/lib/reelTimeline';
import type { Scene } from '@/lib/autoEdit';
import { buildStory, newSeg, segLen, shotAssets, storyLayers, type Asset, type Seg, type Story } from '@/lib/director';
import type { PictureSource } from './FilmTrailersReel';
import { fromLibrary, settle, tickedModels, type AutoEdit, type EditorHost } from './useAutoEdit';

export interface StorySources { pictures: boolean; trailer: boolean; slides: boolean }
export interface StorySet { src: StorySources; secs: number; style: string; wish: string; points: string; texts: boolean; voice: boolean; voiceId: string; sounds: boolean; music: boolean; noSpoilers: boolean; letters: string }
interface Kept { set: StorySet; assets: Asset[]; off: number[]; draft: Story | null }
/** music is asked for in words */
export const asksForMusic = (s: { points: string; wish: string }) => (/\b(music|bgm|song)\b/i.test(s.wish) || /\b(create|add|put|use|play)\b[^.\n]*\b(music|bgm|song)\b/i.test(s.points)) && !/\b(no|without|don.t)\b[^.]*\b(music|bgm|song)\b/i.test(s.wish);
export const STORY_STYLES = ['', 'Fast and energetic', 'Cinematic and slow', 'Emotional', 'Mysterious', 'Funny', 'Informative'];
const START: Kept = { set: { src: { pictures: true, trailer: false, slides: false }, secs: 30, style: '', wish: '', points: '', texts: true, voice: false, voiceId: 'warm', sounds: true, music: false, noSpoilers: true, letters: 'tanglish' }, assets: [], off: [], draft: null };

/** What the plan needs besides the editor's own things. */
export interface StoryInput {
  pictureSources: PictureSource[]; films: Array<{ title: string; facts: string }>; /** your thoughts and your own rating */ points: string[]; noSpoilers: boolean;
  /** the post's slides as they look now */ slides: () => Promise<Blob[]>; insertStills: (clips: MediaClip[]) => void;
}
async function keepPicture(b: Blob, name: string, credit?: string): Promise<{ ref: string; name: string }> {
  const fd = new FormData();
  fd.append('picture', b, 'picture');
  fd.append('name', name);
  if (credit) fd.append('credit', credit);
  const r = await apiFetch('/reel-media/picture', { method: 'POST', body: fd }, 0), j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { message?: string }).message || `Failed (${r.status})`);
  return j as { ref: string; name: string };
}

/** A video without you on camera: materials, a plan you approve, and the timeline made from it. */
export function useStory(host: EditorHost, auto: AutoEdit, input: StoryInput) {
  const [kept, setKept] = useStored<Kept>(`reelStory.v1|${host.post}`, START);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  /** picked at Start, not collected yet */
  const [due, setDue] = useState<StorySources | null>(null);
  const now = useRef(host), more = useRef(input);
  useEffect(() => { now.current = host; more.current = input; });
  const { set, assets, off, draft } = kept;
  // the chat gave a part another picture: the plan shows it too, unless you are changing the plan just now
  const last = useRef(host.tl.story);
  const theirs = host.tl.story;
  useEffect(() => {
    const was = last.current;
    last.current = theirs;
    if (theirs && was && theirs !== was && !busy) setKept(k => (k.draft && JSON.stringify(k.draft.segs) === JSON.stringify(was.segs) ? { ...k, draft: theirs } : k));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the timeline's plan changes
  }, [theirs]);
  const built = host.tl.story || null;
  const change = (p: Partial<StorySet>) => setKept(k => ({ ...k, set: { ...k.set, ...p } }));
  const guard = async (f: () => Promise<void>) => { if (busy || auto.step) return; setErr(null); setNotes([]); try { await f(); } catch (e) { setErr(errorText(e)); } finally { setBusy(null); } };
  const models = async () => { const l = auto.models?.length ? auto.models : await auto.load().catch(() => []); const ids = tickedModels(auto.prefs, l); return ids.length ? ids : ['none']; };
  const add = (list: Array<Omit<Asset, 'v'>>) => setKept(k => { let v = Math.max(0, ...k.assets.map(a => a.v), ...(k.draft?.assets || []).map(a => a.v)); const fresh = list.filter(a => a.piece ? !k.assets.some(o => o.piece === a.piece) : !k.assets.some(o => o.ref === a.ref && o.start === a.start)); return { ...k, assets: [...k.assets, ...fresh.map(a => ({ ...a, v: ++v }))] }; });
  const picture = (p: { ref: string; name: string }, from: string, what = ''): Omit<Asset, 'v'> => ({ kind: 'picture', label: p.name, what, max: 15, ref: p.ref, from });

  /** official pictures of every film (TMDB and the official trailers), not from the open web */
  const findPictures = async () => {
    const all = more.current.pictureSources, each = Math.max(3, Math.floor(16 / Math.max(1, all.length)));
    const missed: string[] = [];
    for (const s of all) {
      setBusy(`Looking for official pictures of ${s.label}`);
      const r = await s.load().catch(() => null);
      const wide = r?.tmdb.filter(i => i.kind === 'backdrop') || [], tall = r?.tmdb.filter(i => i.kind === 'poster') || [];
      const list = [...tall.slice(0, Math.ceil(each / 3)), ...wide, ...tall.slice(Math.ceil(each / 3)), ...(r?.official || [])].slice(0, each);
      if (!r) missed.push(`The picture search for ${s.label} didn’t answer. Try again in a minute.`);
      else if (!r.tmdb.length) missed.push(`TMDB gave no pictures of ${s.label} (it has none, or can’t be reached just now)${list.length ? ', so only stills of the official trailers are here' : ''}. Add your own or search the web for more.`);
      let got = 0;
      for (let i = 0; i < list.length; i += 4) {
        const some = await Promise.all(list.slice(i, i + 4).map(async (o, k) => {
          try {
            const res = await fetch(proxied(o.url) || o.url);
            if (!res.ok) return null;
            const from = o.source === 'TMDB' ? 'TMDB' : 'Official trailer still';
            return picture(await keepPicture(await res.blob(), `${s.label}, ${o.kind === 'poster' ? 'poster' : 'still'} ${i + k + 1}`, from), from, o.source === 'TMDB' ? o.label || '' : '');
          } catch { return null; }
        }));
        const ok = some.filter((a): a is Omit<Asset, 'v'> => !!a);
        got += ok.length; add(ok);
      }
      if (!got && list.length) missed.push(`No official pictures of ${s.label} were found. Add your own, or search the web.`);
    }
    return missed;
  };
  const studyTrailers = async () => {
    await now.current.needTrailers(); await settle(300);
    const h = now.current, missed = h.films.filter(f => !h.shots.some(s => s.title === f)).map(f => `There is no trailer of ${f} here, so none of its shots can be used. Add the file under Trailer shots, then press “Get them again”.`);
    if (h.shots.length) setBusy('Going through the trailer, scene by scene');
    const asks = await models();
    const films = await Promise.all(h.shots.map(async f => ({ ...f, scenes: (await call<{ scenes: Scene[] }>('/reel-editor/scenes', { body: { ref: f.ref, film: f.title, models: asks } }).catch(() => null))?.scenes })));
    add(shotAssets(films, 1, set.noSpoilers));
    return missed;
  };
  const addSlides = () => { const list = now.current.pieces.filter(p => p.kind === 'slide'); if (!list.length) return ['The carousel’s slides aren’t on the timeline yet. Wait a moment, then press the button again.']; add(list.map(p => ({ kind: 'slide' as const, label: p.label, what: '', max: 15, piece: p.id, from: 'Your carousel' }))); return []; };
  const collect = (src = set.src) => guard(async () => {
    setBusy('Collecting');
    const out: string[] = [];
    if (src.slides) out.push(...addSlides());
    if (src.pictures) out.push(...await findPictures());
    if (src.trailer) out.push(...await studyTrailers());
    setNotes(out);
  });
  /** the sources ticked at the start: only these are used */
  const begin = (src: StorySources, p: Partial<StorySet>) => { setKept(k => ({ ...k, set: { ...k.set, ...p, src }, assets: k.assets.filter(a => (a.kind === 'slide' ? src.slides : a.kind === 'shot' ? src.trailer : true)), draft: null })); setDue(src); };
  // after Start the materials come by themselves, as soon as the slides are on the timeline
  const slidesIn = host.pieces.some(p => p.kind === 'slide');
  useEffect(() => {
    if (!due || busy || (due.slides && !slidesIn)) return;
    const t = setTimeout(() => { setDue(null); void collect(due); }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per Start
  }, [due, busy, slidesIn]);
  /** other sources: what came from an unticked one goes off the list */
  const sources = (src: StorySources) => setKept(k => ({ ...k, set: { ...k.set, src }, assets: k.assets.filter(a => (a.kind === 'slide' ? src.slides : a.kind === 'shot' ? src.trailer : src.pictures || (a.from !== 'TMDB' && a.from !== 'Official trailer still'))) }));
  const upload = (files: File[]) => guard(async () => { setBusy('Saving your pictures'); for (const f of files.slice(0, 30)) add([picture(await keepPicture(f, f.name.replace(/\.\w+$/, '')), 'Your picture')]); });
  /** picked in the picture search; `instead` = the material it replaces */
  const pick = (picks: Array<{ url: string; label: string }>, instead?: number) => guard(async () => {
    setBusy('Getting the pictures');
    const out: string[] = [];
    for (const [i, p] of picks.entries()) {
      const r = await fetch(proxied(p.url) || p.url).catch(() => null);
      if (!r?.ok) { out.push(`“${p.label}” couldn’t be downloaded. Try another one.`); continue; }
      const a = picture(await keepPicture(await r.blob(), p.label || 'Picture', p.url.startsWith('data:') || p.url.startsWith('blob:') ? undefined : p.url.slice(0, 200)), 'Picked by you');
      if (instead && !i) swapAsset(instead, a); else add([a]);
    }
    setNotes(out);
  });
  const inBoth = (k: Kept, f: (a: Asset) => Asset): Kept => ({ ...k, assets: k.assets.map(f), draft: k.draft && { ...k.draft, assets: k.draft.assets.map(f) } });
  const swapAsset = (v: number, a: Partial<Asset>) => setKept(k => inBoth(k, o => (o.v === v ? { ...o, pan: undefined, ...a } : o)));
  const toggle = (v: number) => setKept(k => ({ ...k, off: k.off.includes(v) ? k.off.filter(x => x !== v) : [...k.off, v] }));
  const drop = (v: number) => setKept(k => ({ ...k, assets: k.assets.filter(a => a.v !== v), off: k.off.filter(x => x !== v) }));

  const ask = async (use: Asset[], extra: Record<string, unknown> = {}) => {
    const i = more.current, h = now.current, look: Array<{ ref: string; t: number; at: string }> = [];
    if (use.some(a => a.kind === 'slide')) {
      setBusy('Reading your slides');
      const pics = await i.slides().catch(() => [] as Blob[]);
      for (const a of use.filter(q => q.kind === 'slide').slice(0, 12)) { const b = pics[Number(/^p(\d+)/.exec(a.piece || '')?.[1] ?? -1)]; const k = b && await keepPicture(b, a.label).catch(() => null); if (k) look.push({ ref: k.ref, t: 0, at: `v${a.v}` }); }
    }
    for (const a of use) if (a.ref && look.length < 24 && !(a.kind === 'shot' && a.what)) look.push({ ref: a.ref, t: a.kind === 'shot' ? (a.start! + a.end!) / 2 : 0, at: `v${a.v}` });
    setBusy(extra.redo ? 'Thinking of something else for this part' : 'Planning the video. This can take a minute');
    return { models: await models(), title: h.title, films: i.films, points: [...i.points, ...set.points.split('\n').map(p => p.trim()).filter(Boolean)], wish: set.wish, style: set.style, secs: set.secs, wide: h.size.w > h.size.h, texts: set.texts, voice: set.voice, sounds: set.sounds, carousel: set.src.slides, noSpoilers: set.noSpoilers || i.noSpoilers, letters: set.letters, moods: h.moods, assets: use.map(({ v, kind, label, what, max }) => ({ v, kind, label, what, max })), look, ...extra };
  };
  const plan = () => guard(async () => {
    const use = assets.filter(a => !off.includes(a.v));
    if (!use.length) throw new Error('Tick at least one picture, slide or trailer shot first.');
    const r = await call<{ plan: Omit<Story, 'segs' | 'by' | 'assets'> & { segs: Array<Omit<Seg, 'id'>> }; by: string; tried: string[] }>('/reel-editor/story', { body: await ask(use) });
    setKept(k => ({ ...k, draft: { ...r.plan, by: r.by, segs: r.plan.segs.map(s => ({ ...s, id: newSeg(0).id })), assets: use } }));
    if (!r.by) setNotes(['No ticked AI answered, so this plan was made by simple rules. You can change every part, or try again.', ...r.tried.slice(0, 3)]);
  });
  const edit = (f: (s: Story) => Story) => setKept(k => (k.draft ? { ...k, draft: f(k.draft) } : k));
  const seg = (id: string, p: Partial<Seg>) => edit(s => ({ ...s, segs: s.segs.map(x => (x.id === id ? { ...x, ...p } : x)) }));
  const move = (from: number, to: number) => edit(s => { const l = [...s.segs], [x] = l.splice(from, 1); l.splice(to, 0, x); return { ...s, segs: l }; });
  const drop1 = (id: string) => edit(s => ({ ...s, segs: s.segs.filter(x => x.id !== id) }));
  const addSeg = (v: number) => edit(s => { const a = assets.find(q => q.v === v); if (!a) return s; const n = newSeg(v, Math.min(3, a.max)); return { ...s, assets: s.assets.some(q => q.v === v) ? s.assets : [...s.assets, a], segs: [...s.segs, a.kind === 'shot' ? { ...n, move: '' } : n] }; });
  /** another picture or shot in this part */
  const give = (id: string, v: number) => edit(s => { const a = assets.find(q => q.v === v) || s.assets.find(q => q.v === v); return a ? { ...s, assets: s.assets.some(q => q.v === v) ? s.assets : [...s.assets, a], segs: s.segs.map(x => (x.id === id ? { ...x, v, secs: Math.min(x.secs, a.kind === 'shot' ? a.max : 15), move: a.kind === 'shot' ? '' : x.move || 'pushin' } : x)) } : s; });
  /** only this part again; the others stay exactly as they are */
  const redo = (id: string, wish = '') => guard(async () => {
    if (!draft) return;
    const k = draft.segs.findIndex(s => s.id === id), use = assets.filter(a => !off.includes(a.v) || draft.segs.some(s => s.v === a.v));
    if (k < 0) return;
    const body = await ask(use, { wish, redo: { k, segs: draft.segs } });
    const r = await call<{ seg: Omit<Seg, 'id'> }>('/reel-editor/story', { body }).catch(() => null);
    // no AI: a material that isn't used yet
    const free = use.find(a => a.kind !== 'slide' && !draft.segs.some(s => s.v === a.v));
    if (r) edit(s => ({ ...s, assets: use.concat(s.assets.filter(a => !use.some(u => u.v === a.v))), segs: s.segs.map(x => (x.id === id ? { ...r.seg, id } : x)) }));
    else if (free && !wish) { give(id, free.v); setNotes(['No ticked AI answered, so this part got the next free picture instead.']); }
    else throw new Error('No ticked AI answered just now, so this part is unchanged. Change it by hand, or try again.');
  });

  /** the plan becomes normal blocks. Only parts that changed are made again; one Undo takes it all back */
  const build = () => guard(async () => {
    let story = kept.draft;
    if (!story?.segs.length) return;
    const need = set.voice ? story.segs.filter(s => s.say && s.voice?.of !== s.say) : [];
    const made = new Map<string, Seg['voice']>(), out: string[] = [];
    for (let i = 0; i < need.length; i += 2) {
      setBusy(`Making the voice (${Math.min(i + 2, need.length)} of ${need.length})`);
      await Promise.all(need.slice(i, i + 2).map(async s => { try { const v = await call<{ ref: string; secs: number; by: string }>('/reel-pro/speak', { body: { text: s.say, voice: set.voiceId } }); made.set(s.id, { ref: v.ref, secs: v.secs, of: s.say }); if (v.by !== 'Gemini') out.push('The AI voice didn’t answer, so the computer’s own voice was used'); } catch (e) { out.push(`No voice for “${s.say.slice(0, 40)}”: ${errorText(e)}`); } }));
    }
    story = { ...story, segs: story.segs.map(s => (made.has(s.id) ? { ...s, voice: made.get(s.id) } : set.voice ? s : { ...s, say: '', voice: undefined })) };
    if (made.size) setKept(k => ({ ...k, draft: story }));
    setBusy('Putting it on the timeline');
    const lib = set.sounds ? await fromLibrary(story.segs.map(s => SOUNDS[s.sound])) : new Map();
    const blips = new Map(Object.entries(SOUNDS).flatMap(([k, id]) => { const x = lib.get(id); return x ? [[k, x] as const] : []; }));
    const h = now.current, before = h.pieces, music = set.music || h.hasMusic;
    const b = buildStory({ tl: h.tl, pieces: before, story, was: h.tl.story, sounds: { voice: story.segs.some(s => s.voice), music } });
    h.begin();
    try {
      h.put({ ...b.tl, log: [...(b.tl.log || []), { at: Date.now(), by: story.by || 'Plan', text: h.tl.story ? 'Updated from the plan' : 'Built from the plan', ops: story.segs.filter(s => b.fresh.includes(s.id)).map(s => `${segName(s, story!)}`) }].slice(-40) }, b.order, b.secs, b.gone);
      await settle(300);
      const after = now.current.pieces;
      now.current.setTl(t => ({ ...t, layers: storyLayers({ layers: t.layers, before, now: after, story: b.story, fresh: b.fresh, blips }) }));
      if (set.music && !h.hasMusic && !h.addMusic(story.mood)) out.push('No free track was found for this mood. Pick one under Sound.');
      await settle(200);
      setKept(k => ({ ...k, draft: b.story }));
    } finally { now.current.end(); }
    setNotes([...new Set(out)]);
  });
  /** with your own recording: the ticked pictures go on the timeline, and “Edit it for me” shows them where you talk about them */
  const forTalk = () => { const there = new Set(now.current.tl.media.map(m => m.ref)), list = assets.filter(a => a.kind === 'picture' && !off.includes(a.v) && !there.has(a.ref!)); if (list.length) more.current.insertStills(list.map(a => ({ ...stillFrom({ ref: a.ref!, name: a.label }, 3) }))); };
  const total = draft ? draft.segs.reduce((t, s) => t + segLen(s, draft.assets.find(a => a.v === s.v)), 0) : 0;
  const onTimeline = !!built && host.tl.media.length + host.pieces.length > 0;
  const changed = draft ? draft.segs.filter((s, i) => { const o = built?.segs.find(q => q.id === s.id); return !o || JSON.stringify(o) !== JSON.stringify(s) || built!.segs[i]?.id !== s.id || built!.assets.find(a => a.v === s.v)?.ref !== draft.assets.find(a => a.v === s.v)?.ref; }).length + (built?.segs.filter(o => !draft.segs.some(s => s.id === o.id)).length || 0) : 0;
  return { set, change, begin, sourcesOn: sources,  assets, off, toggle, drop, upload, pick, collect, plan, draft, seg, move, drop1, addSeg, give, redo, build, forTalk, setDraft: (s: Story | null) => setKept(k => ({ ...k, draft: s })), total, built: onTimeline ? built : null, changed, busy, err, notes, sources: input.pictureSources };
}
export const segName = (s: Seg, story: Story) => `${s.text || s.role}: ${story.assets.find(a => a.v === s.v)?.label || ''}, ${s.secs} s`;
export type StoryDesk = ReturnType<typeof useStory>;
