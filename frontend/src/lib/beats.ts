/** The beats of a piece of music (seconds into the file): sudden rises of its low sounds. No AI, worked out in the browser. */
export async function findBeats(src: string, from: number, len: number): Promise<number[]> {
  const buf = await (await fetch(src)).arrayBuffer();
  const ctx = new OfflineAudioContext(1, 44100, 44100);
  const audio = await ctx.decodeAudioData(buf);
  const start = Math.min(from, Math.max(0, audio.duration - 1));
  const secs = Math.min(len + 1, audio.duration - start);
  const low = new OfflineAudioContext(1, Math.ceil(secs * 22050), 22050);
  const node = low.createBufferSource();
  const filter = low.createBiquadFilter();
  node.buffer = audio; filter.type = 'lowpass'; filter.frequency.value = 160;
  node.connect(filter).connect(low.destination);
  node.start(0, start);
  const x = (await low.startRendering()).getChannelData(0);
  return beatsOf(x, 22050);
}
/** Peaks of the loudness rise, at most one every 0.28 s. */
export function beatsOf(x: Float32Array, rate: number): number[] {
  const hop = Math.round(rate * 0.0116);
  const loud: number[] = [];
  for (let i = 0; i + hop <= x.length; i += hop) { let s = 0; for (let j = 0; j < hop; j++) s += x[i + j] * x[i + j]; loud.push(Math.sqrt(s / hop)); }
  const rise = loud.map((v, i) => Math.max(0, v - (loud[i - 2] ?? v)));
  const out: number[] = [];
  const win = 43;
  for (let i = 2; i < rise.length - 2; i++) {
    const a = rise.slice(Math.max(0, i - win), i + win);
    const mean = a.reduce((p, v) => p + v, 0) / a.length;
    if (rise[i] > mean * 2.2 && rise[i] > 0.004 && rise[i] >= rise[i - 1] && rise[i] >= rise[i + 1]) {
      const t = (i * hop) / rate;
      if (!out.length || t - out[out.length - 1] >= 0.28) out.push(Math.round(t * 100) / 100);
    }
  }
  return out;
}
