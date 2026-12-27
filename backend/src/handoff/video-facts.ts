import { execFile } from 'node:child_process';
import { FFMPEG } from './formats';

export interface VideoFacts { width: number; height: number; fps: number; secs: number }

/** What ffmpeg says about a file, as numbers (turned to how it's watched). */
export function readFacts(text: string): VideoFacts {
  const v = /Video:.*?\b(\d{2,5})x(\d{2,5})\b/.exec(text), d = /Duration: (\d+):(\d+):([\d.]+)/.exec(text);
  const turned = /rotation of -?(90|270)(\.0+)? degrees/.test(text);
  const [w, h] = [Number(v?.[1] || 0), Number(v?.[2] || 0)];
  return { width: turned ? h : w, height: turned ? w : h, fps: Number(/([\d.]+) fps/.exec(text)?.[1] || 0), secs: d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0 };
}
export const videoFacts = (file: string): Promise<VideoFacts> => new Promise(done => {
  if (!FFMPEG) return done(readFacts(''));
  // without an output ffmpeg only describes the file (and calls that an error)
  execFile(FFMPEG, ['-hide_banner', '-i', file], { timeout: 15000, windowsHide: true }, (_e, _o, err) => done(readFacts(String(err))));
});
