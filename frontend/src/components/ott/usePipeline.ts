'use client';
import { useEffect, useRef, useState } from 'react';
import { errorText } from '@/lib/library';
import { useStored } from '@/lib/useStored';
import type { Issue } from '@/lib/reelAudit';
import type { AutoSection } from './AutoFill';
import { settle, type AutoEdit, type EditorHost } from './useAutoEdit';
import type { ReviewDesk } from './useReview';
import type { StoryDesk } from './useStory';

export type PipeId = 'pictures' | 'plan' | 'voice' | 'polish' | 'music' | 'extras' | 'check' | 'export';
export const PIPE: PipeId[] = ['pictures', 'plan', 'voice', 'polish', 'music', 'extras', 'check', 'export'];
export interface PipePrefs {
  on: Record<PipeId, boolean>;
  /** stop after the plan until you say yes */ look: boolean;
  voice: 'ai' | 'mine'; extras: AutoSection[]; /** put right what can be put right */ fix: boolean; to: 'phone' | 'file';
}
const none: Record<PipeId, boolean> = { pictures: false, plan: false, voice: false, polish: false, music: false, extras: false, check: false, export: false };
const START: PipePrefs = { on: { ...none, pictures: true, plan: true, check: true }, look: true, voice: 'ai', extras: ['text', 'cover'], fix: true, to: 'phone' };
/** ready sets of ticks */
export const PRESETS: Array<{ id: string; label: string; hint: string; on: PipeId[] }> = [
  { id: 'quick', label: 'Quick video', hint: 'Pictures, plan and check', on: ['pictures', 'plan', 'check'] },
  { id: 'all', label: 'Everything', hint: 'With voice, music, extras and export', on: PIPE.filter(x => x !== 'polish') },
  { id: 'end', label: 'Only check and export', hint: 'The timeline stays as you made it', on: ['check', 'export'] },
];

/** What the steps work with, as it is on the screen now. */
export interface PipeWorld {
  host: EditorHost; story: StoryDesk; auto: AutoEdit; review: ReviewDesk; issues: Issue[];
  /** you talk in a video on the timeline: the edit goes around you, there is no plan */ recorded: boolean;
  showSlides: () => void; fillAuto: (s: AutoSection[]) => Promise<void>; exportTo: (to: 'phone' | 'file') => Promise<boolean>;
  /** it starts */ begin: () => void;
  open: (tab: 'pipe' | 'plan' | 'ai' | 'voice' | 'check') => void;
}
export interface Mark { state: 'run' | 'wait' | 'done' | 'fail' | 'skip'; text?: string }
/** wait = it stops here until you press Continue */
type Done = { note?: string; wait?: string };
interface At { queue: PipeId[]; i: number }

/** With your own recording some steps have nothing to do: you are the voice, and the edit already does the polishing. */
export const applies = (id: PipeId, recorded: boolean) => !(recorded && (id === 'voice' || id === 'polish'));

/** The steps you ticked, one after the other. Each one does what its own page does, so all of it stays yours to change. */
export function usePipeline(world: PipeWorld) {
  const [saved, setSaved] = useStored<PipePrefs>('reelPipeline.v1', START);
  const prefs: PipePrefs = { ...START, ...saved, on: { ...none, ...saved.on } };
  const [marks, setMarks] = useState<Partial<Record<PipeId, Mark>>>({});
  const [at, setAt] = useState<(At & { state: 'run' | 'wait' | 'fail' }) | null>(null);
  const [stopping, setStopping] = useState(false);
  const now = useRef({ ...world, prefs }), stop = useRef(false), alive = useRef(true), going = useRef(false);
  useEffect(() => { now.current = { ...world, prefs }; });
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  /** pictures it put beside your recording: the edit leaves out what fits nothing you say */
  const loose = useRef<string[]>([]);
  const mark = (id: PipeId, m: Mark) => setMarks(v => ({ ...v, [id]: m }));
  const fail = (e?: string | null) => { if (e) throw new Error(e); };

  const talkEdit = async (): Promise<Done> => {
    await now.current.auto.start(now.current.story.set.wish, now.current.review.brief, loose.current);
    await settle(300);
    const a = now.current.auto;
    fail(a.err);
    loose.current = [];
    if (a.report?.waiting) { now.current.open('ai'); return { wait: 'Look through the list of changes and untick what you don’t want.' }; }
    return { note: [a.report?.idea, a.report && !a.report.by && 'No ticked AI answered, so simple rules were used.'].filter(Boolean).join(' ') };
  };
  const build = async (): Promise<Done> => {
    const s = now.current.story;
    // you may have pressed the button on the Plan page yourself
    if (!s.built || s.changed) { await s.build(); await settle(400); }
    const n = now.current.story;
    fail(n.err);
    if (!n.built) throw new Error('The plan didn’t reach the timeline. Try again.');
    return { note: [`${n.draft?.segs.length || 0} parts are on the timeline. The video is ${now.current.host.total.toFixed(0)} s long.`, n.draft && !n.draft.by && 'No ticked AI answered, so simple rules were used.', ...n.notes].filter(Boolean).join(' ') };
  };
  const jobs: Record<PipeId, { run: () => Promise<Done>; /** after your Continue */ then?: () => Promise<Done> }> = {
    pictures: { run: async () => {
      const src = now.current.story.set.src, talk = now.current.recorded;
      if (!src.slides && !src.pictures && !src.trailer) throw new Error('Tick at least one place the pictures come from.');
      if (src.slides) {
        now.current.showSlides();
        for (let k = 0; k < 40 && !now.current.host.pieces.some(p => p.kind === 'slide'); k++) await settle(200);
      }
      const has = (k: string) => now.current.story.assets.some(a => a.kind === k);
      // what is there already isn't looked for again; with your recording the edit itself goes through the trailers
      const need = { slides: src.slides && !talk && !has('slide'), pictures: src.pictures && !has('picture'), trailer: src.trailer && !talk && !has('shot') };
      if (need.slides || need.pictures || need.trailer) { await now.current.story.collect(need); await settle(300); }
      const s = now.current.story;
      fail(s.err);
      const n = s.assets.filter(a => !s.off.includes(a.v)).length;
      if (!talk && !n) throw new Error(s.notes[0] || 'No pictures were found. Add your own on the Plan page.');
      if (talk) { const was = new Set(now.current.host.pieces.map(p => p.id)); s.forTalk(); await settle(300); loose.current = now.current.host.pieces.filter(p => !was.has(p.id)).map(p => p.id); }
      return { note: [n ? `${n} ready.` : '', ...s.notes].filter(Boolean).join(' ') };
    } },
    plan: {
      run: async () => {
        if (now.current.recorded) return talkEdit();
        const s = now.current.story;
        if (!s.assets.some(a => !s.off.includes(a.v))) throw new Error('There are no pictures to plan with. Tick “Get the pictures” too.');
        const old = s.draft;
        await s.plan(); await settle(300);
        fail(now.current.story.err);
        if (!now.current.story.draft || now.current.story.draft === old) throw new Error('No plan was made. Try again in a minute.');
        if (now.current.prefs.look) { now.current.open('plan'); return { wait: 'Look at the plan and change what you like. Continue puts it on the timeline.' }; }
        return build();
      },
      then: async () => {
        if (!now.current.recorded) return build();
        const r = now.current.auto.report;
        if (r?.waiting) { await now.current.auto.choose(r.off); await settle(300); fail(now.current.auto.err); }
        return {};
      },
    },
    voice: {
      run: async () => {
        if (now.current.prefs.voice === 'mine') { now.current.open('voice'); return { wait: 'Record your voice, part by part.' }; }
        const s = now.current.story;
        if (!s.draft?.segs.some(g => g.say)) throw new Error('The plan has no words for a voice. Run “Plan and edit” again with the voice ticked, or record your own.');
        if (s.draft.segs.some(g => g.say && g.voice?.of !== g.say)) { await s.build(); await settle(400); }
        const n = now.current.story;
        fail(n.err);
        const spoken = n.draft?.segs.filter(g => g.voice).length || 0;
        if (!spoken) throw new Error(n.notes[0] || 'The voice couldn’t be made just now.');
        return { note: `The AI voice speaks in ${spoken} ${spoken === 1 ? 'part' : 'parts'}.` };
      },
    },
    polish: { run: talkEdit, then: async () => jobs.plan.then!() },
    music: { run: async () => {
      const h = now.current.host;
      if (h.hasMusic) return { note: `${h.music?.name || 'Music'} is on.` };
      const name = h.addMusic(now.current.story.draft?.mood || '');
      if (!name) throw new Error('No free track was found. Pick one under Voice & sound, Sound.');
      await settle(300);
      return { note: `Added ${name}.` };
    } },
    extras: { run: async () => {
      const list = now.current.prefs.extras;
      if (!list.length) throw new Error('Tick at least one extra.');
      const before = now.current.host.tl.layers.length;
      await now.current.fillAuto(list); await settle(400);
      const n = now.current.host.tl.layers.length - before, blocks = list.some(x => x !== 'cover' && x !== 'sig');
      return { note: [n > 0 ? `${n} ${n === 1 ? 'extra' : 'extras'} added.` : blocks ? 'No new texts or GIFs: they are on already, or none fit these films.' : '', list.includes('cover') && 'Cover and ending are on.', list.includes('sig') && 'Your signature is on.'].filter(Boolean).join(' ') };
    } },
    check: { run: async () => {
      if (!now.current.host.pieces.length) throw new Error('The timeline is empty, so there is nothing to check.');
      await now.current.review.find(); await settle(300);
      const missed = now.current.review.err;
      let fixed = 0;
      if (now.current.prefs.fix) for (let k = 0; k < 2; k++) {
        const list = now.current.issues.filter(i => i.fix);
        if (!list.length) break;
        await now.current.review.fix(list); await settle(300);
        fixed += Math.max(0, list.length - now.current.issues.filter(i => i.fix).length);
      }
      const left = now.current.issues, text = [fixed ? `Fixed ${fixed}.` : '', left.length ? `${left.length} left for you to look at.` : 'Nothing left to fix.', missed || ''].filter(Boolean).join(' ');
      if (left.some(i => i.level === 'stop')) { now.current.open('check'); return { note: text, wait: `${left.length} ${left.length === 1 ? 'thing needs' : 'things need'} your eye before the video is made.` }; }
      return { note: text };
    } },
    export: { run: async () => {
      if (!now.current.host.pieces.length) throw new Error('The timeline is empty, so there is no video to make.');
      if (!(await now.current.exportTo(now.current.prefs.to))) throw new Error('The video wasn’t made. The reason is shown above.');
      return { note: now.current.prefs.to === 'phone' ? 'The video is made. Scan the code to get it on your phone.' : 'The video is made and is being saved.' };
    } },
  };
  // the loop outlives many screens: it always takes the newest functions
  const fresh = useRef(jobs);
  useEffect(() => { fresh.current = jobs; });

  const loop = async (queue: PipeId[], from: number, then = false) => {
    if (going.current) return;
    going.current = true; stop.current = false; setStopping(false);
    try {
      for (let i = from; i < queue.length; i++) {
        const id = queue[i];
        if (!alive.current) return;
        if (stop.current) { setAt(null); return; }
        setAt({ queue, i, state: 'run' }); mark(id, { state: 'run' });
        try {
          const job = fresh.current[id], r = then && i === from ? await (job.then ? job.then() : Promise.resolve<Done>({})) : await job.run();
          if (r.wait) { mark(id, { state: 'wait', text: r.wait }); setAt({ queue, i, state: 'wait' }); return; }
          mark(id, { state: 'done', text: r.note });
        } catch (e) { mark(id, { state: 'fail', text: errorText(e) }); setAt({ queue, i, state: 'fail' }); now.current.open('pipe'); return; }
        await settle(200);
      }
      setAt(null);
    } finally { going.current = false; setStopping(false); }
  };
  /** everything that is ticked, or only this one */
  const run = async (only?: PipeId) => {
    if (going.current) return;
    const p = now.current.prefs, queue = only ? [only] : PIPE.filter(id => p.on[id] && applies(id, now.current.recorded));
    if (!queue.length) return;
    loose.current = [];
    now.current.begin();
    setMarks(only ? v => ({ ...v, [only]: undefined }) : {});
    // the plan has to know about the voice and the music
    if (queue.includes('plan') && !now.current.recorded) { now.current.story.change({ voice: queue.includes('voice') && p.voice === 'ai', music: queue.includes('music') }); await settle(200); }
    if (only === 'voice' && p.voice === 'ai') { now.current.story.change({ voice: true }); await settle(200); }
    await loop(queue, 0);
  };
  return {
    prefs, set: (p: Partial<PipePrefs>) => setSaved(v => ({ ...START, ...v, ...p })),
    tick: (id: PipeId, on: boolean) => setSaved(v => ({ ...START, ...v, on: { ...none, ...v.on, [id]: on } })),
    preset: (on: PipeId[]) => setSaved(v => ({ ...START, ...v, on: { ...none, ...Object.fromEntries(on.map(x => [x, true])) } })),
    marks, at, stopping, run,
    /** your yes to what it waits for */ next: () => { if (at?.state === 'wait') { now.current.open('pipe'); void loop(at.queue, at.i, true); } },
    again: () => { if (at) void loop(at.queue, at.i); },
    skip: () => { if (!at) return; mark(at.queue[at.i], { state: 'skip', text: 'Skipped' }); if (at.i + 1 < at.queue.length) void loop(at.queue, at.i + 1); else setAt(null); },
    /** the step that is running finishes first */ stop: () => { if (at?.state === 'run') { stop.current = true; setStopping(true); } else { if (at) mark(at.queue[at.i], { state: 'skip', text: 'Stopped here' }); setAt(null); } },
  };
}
export type Pipeline = ReturnType<typeof usePipeline>;
