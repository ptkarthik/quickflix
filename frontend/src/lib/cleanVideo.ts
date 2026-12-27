import { call } from './library';
import type { MediaClip, Tracks } from './reelTimeline';

export interface CleanWants { zoom: boolean; blur: boolean; grain: boolean; voice: boolean }
export interface Cleaned { ref: string; name: string; did: string[] }
interface Job { id: string; pct: number; step: string; done?: Cleaned; error?: string }

/** Your recording, cleaned: a new video as long as the old one, so cuts and words stay where they are. */
export async function cleanVideo(ref: string, want: CleanWants, onStep: (step: string, pct: number) => void): Promise<Cleaned> {
  let j = await call<Job>('/reel-editor/clean', { body: { ref, ...want } });
  let lost = 0;
  while (!j.done) {
    if (j.error) throw new Error(j.error);
    onStep(j.step, j.pct);
    await new Promise(r => setTimeout(r, 1500));
    // one missed answer is not the end
    try { j = await call<Job>(`/reel-editor/clean/${j.id}`); lost = 0; } catch (e) { if (++lost > 4) throw e; }
  }
  return j.done;
}
/** The cleaned copy in place of a clip: it's framed already, so a frame that followed the face is no longer needed. */
export const cleanClip = (c: MediaClip, by: Map<string, Cleaned>): MediaClip => { const d = by.get(c.ref); return d && !c.title ? { ...c, ref: d.ref, follow: undefined } : c; };
/** Everywhere on the timeline where that video is used. */
export const cleanTracks = (t: Tracks, by: Map<string, Cleaned>): Tracks => ({ ...t, media: t.media.map(c => cleanClip(c, by)), layers: t.layers.map(l => (l.ref && by.has(l.ref) ? { ...l, ref: by.get(l.ref)!.ref } : l)) });
