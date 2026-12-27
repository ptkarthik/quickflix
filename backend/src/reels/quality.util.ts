/** The check of a finished video, and saving it in another format. Pure: the commands and reading what ffmpeg says. */
export interface Fault { kind: 'black' | 'silent' | 'loud' | 'jump' | 'quiet' | 'clip' | 'sync'; at: number; len: number; text: string }

export const qualityArgs = (file: string) => ['-hide_banner', '-nostats', '-i', file, '-vf', 'scale=320:-2,blackdetect=d=0.06:pix_th=0.06:pic_th=0.98', '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-'];
export const soundArgs = (file: string) => ['-hide_banner', '-loglevel', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', 'pipe:1'];
/** loudness (dB) of every tenth of a second */
export function tenths(pcm: Buffer): number[] {
  const per = 800;
  return Array.from({ length: Math.floor(pcm.length / 2 / per) }, (_, i) => { let s = 0; for (let k = 0; k < per; k++) s += (pcm.readInt16LE((i * per + k) * 2) / 32768) ** 2; return Math.max(-90, 10 * Math.log10(s / per + 1e-9)); });
}
const r1 = (n: number) => Math.round(n * 10) / 10;
export function readQuality(log: string, level: number[], total: number): { loudness: number | null; peak: number | null; faults: Fault[] } {
  const faults: Fault[] = [];
  for (const m of log.matchAll(/black_start:([\d.]+) black_end:([\d.]+) black_duration:([\d.]+)/g)) {
    const at = Number(m[1]), len = Number(m[3]);
    if (at > 0.3 && at + len < total - 0.3) faults.push({ kind: 'black', at: r1(at), len: r1(len), text: `The picture is black for ${len.toFixed(1)} s` });
  }
  const sum = log.slice(log.lastIndexOf('Summary:'));
  const pick = (re: RegExp) => { const m = re.exec(sum); return m ? Number(m[1]) : null; };
  const loudness = log.includes('Summary:') ? pick(/I:\s+(-?[\d.]+) LUFS/) : null, peak = log.includes('Summary:') ? pick(/Peak:\s+(-?[\d.]+) dBFS/) : null;
  const on = level.map(v => v > -55);
  const first = on.indexOf(true), last = on.lastIndexOf(true);
  for (let i = first, q = -1; first >= 0 && i <= last; i++) {
    if (!on[i] && q < 0) q = i;
    if (on[i] && q >= 0) { if (i - q >= 12) faults.push({ kind: 'silent', at: q / 10, len: (i - q) / 10, text: `Nothing is heard for ${((i - q) / 10).toFixed(1)} s` }); q = -1; }
  }
  // two seconds of sound against the two before: a step nobody made on purpose
  const mean = (a: number, b: number) => { const v = level.slice(a, b).filter(x => x > -45); return v.length >= 8 ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  let until = -1;
  for (let i = 20; i + 20 <= level.length; i += 5) {
    const a = mean(i - 20, i), b = mean(i, i + 20);
    if (a === null || b === null || i < until || Math.abs(b - a) < 9) continue;
    faults.push({ kind: 'jump', at: i / 10, len: 0, text: `The sound gets much ${b > a ? 'louder' : 'quieter'} here (${Math.abs(b - a).toFixed(0)} dB)` });
    until = i + 30;
  }
  if (peak !== null && peak > -0.1) faults.push({ kind: 'clip', at: 0, len: 0, text: `The loudest moment touches the limit (${peak.toFixed(1)} dB): it may crackle` });
  if (loudness !== null && loudness > -70) {
    if (loudness < -20) faults.push({ kind: 'quiet', at: 0, len: 0, text: `Quieter than other videos: ${loudness.toFixed(0)} LUFS, about -14 is usual on YouTube and Instagram` });
    if (loudness > -9) faults.push({ kind: 'loud', at: 0, len: 0, text: `Very loud: ${loudness.toFixed(0)} LUFS. YouTube and Instagram will turn it down` });
  }
  return { loudness, peak, faults: faults.sort((a, b) => a.at - b.at) };
}

export interface SaveAs { kind: 'video' | 'mp3' | 'm4a' | 'wav'; codec: 'h264' | 'h265'; fps: number; /** 0 = as it is */ w: number; h: number; /** Mbit a second, 0 = by quality */ mbit: number }
const FPS = [24, 25, 30, 50, 60];
const even = (n: number) => Math.round(n / 2) * 2;
export function readSaveAs(raw: unknown): SaveAs {
  const x = (raw || {}) as Record<string, unknown>, n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const w = n(x.w), h = n(x.h), sized = w >= 240 && h >= 240;
  return { kind: (['mp3', 'm4a', 'wav'] as const).find(k => k === x.kind) || 'video', codec: x.codec === 'h265' ? 'h265' : 'h264', fps: FPS.includes(n(x.fps)) ? n(x.fps) : 0, w: sized ? even(Math.min(3840, w)) : 0, h: sized ? even(Math.min(3840, h)) : 0, mbit: n(x.mbit) > 0 ? Math.min(80, Math.max(1, n(x.mbit))) : 0 };
}
/** The commands to try, the quickest first. */
export function saveArgs(file: string, o: SaveAs, out: string, nvidia: boolean): string[][] {
  const head = ['-hide_banner', '-loglevel', 'error', '-y', '-i', file];
  if (o.kind !== 'video') return [[...head, '-vn', ...(o.kind === 'mp3' ? ['-c:a', 'libmp3lame', '-b:a', '320k'] : o.kind === 'm4a' ? ['-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart'] : ['-c:a', 'pcm_s16le']), out]];
  // another shape: the whole picture stays, with black at the sides
  const vf = [...(o.w ? [`scale=${o.w}:${o.h}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos,pad=${o.w}:${o.h}:(ow-iw)/2:(oh-ih)/2,setsar=1`] : []), ...(o.fps ? [`fps=${o.fps}`] : [])];
  const rate = (max: number) => (o.mbit ? ['-b:v', `${o.mbit}M`, '-maxrate', `${Math.ceil(o.mbit * 1.4)}M`, '-bufsize', `${Math.ceil(o.mbit * 2)}M`] : ['-maxrate', `${max}M`, '-bufsize', `${max * 2}M`]);
  const tail = ['-pix_fmt', 'yuv420p', ...(o.codec === 'h265' ? ['-tag:v', 'hvc1'] : ['-profile:v', 'high']), '-c:a', 'copy', '-movflags', '+faststart', out];
  const most = (o.codec === 'h265' ? 14 : 24) * (o.w * o.h > 2.2e6 ? 2.5 : 1);
  const make = (codec: string[]) => [...head, ...(vf.length ? ['-vf', vf.join(',')] : []), '-c:v', ...codec, ...tail];
  const cpu = o.codec === 'h265' ? make(['libx265', '-preset', 'fast', '-x265-params', 'log-level=error', ...(o.mbit ? [] : ['-crf', '20']), ...rate(most)]) : make(['libx264', '-preset', 'fast', ...(o.mbit ? [] : ['-crf', '17']), ...rate(most)]);
  return nvidia ? [make([o.codec === 'h265' ? 'hevc_nvenc' : 'h264_nvenc', '-preset', 'p5', '-tune', 'hq', '-rc', 'vbr', ...(o.mbit ? [] : ['-cq', '21', '-b:v', '0']), ...rate(most)]), cpu] : [cpu];
}
