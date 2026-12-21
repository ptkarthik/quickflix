import { atRate, forSize, inParallel, onNvidia } from './encode.util';

describe('encode', () => {
  it('turns a 30 fps command into 60 fps, moves counted in pictures included', () => {
    const a = atRate(['-r', '30', '-framerate', '30', '-filter_complex', "[0:v]zoompan=z='1+0.1*on/90':d=90:s=1080x1920:fps=30,fps=30,settb=1/30[v];color=black:s=9x9:r=30,setpts=N/30/TB"], 60);
    expect(a.slice(0, 4)).toEqual(['-r', '60', '-framerate', '60']);
    expect(a[5]).toBe("[0:v]zoompan=z='1+0.1*on/180':d=180:s=1080x1920:fps=60,fps=60,settb=1/60[v];color=black:s=9x9:r=60,setpts=N/60/TB");
    // one picture in, one out: stays 1
    expect(atRate(["zoompan=z='1':d=1:s=9x9:fps=30"], 60)[0]).toBe("zoompan=z='1':d=1:s=9x9:fps=60");
    expect(atRate(['-crf', '30'], 60)).toEqual(['-crf', '30']);
  });
  it('gives 60 fps a higher bitrate, and leaves 30 fps alone', () => {
    const a = ['-maxrate', '16M', '-bufsize', '32M', '-level', '4.2'];
    expect(forSize(a, { w: 1080, h: 1920 }, 60)).toEqual(['-maxrate', '27M', '-bufsize', '54M', '-level', '5.2']);
    expect(forSize(a, { w: 1080, h: 1920 }, 30)).toBe(a);
  });
  it('uses the NVIDIA encoder with matching quality', () => {
    const final = onNvidia(['-i', 'x', '-c:v', 'libx264', '-preset', 'fast', '-crf', '17', '-profile:v', 'high', '-level', '4.2', '-r', '30', 'out.mp4']);
    expect(final).toEqual(['-i', 'x', '-c:v', 'h264_nvenc', '-preset', 'p5', '-tune', 'hq', '-rc', 'vbr', '-cq', '21', '-b:v', '0', '-spatial-aq', '1', '-temporal-aq', '1', '-profile:v', 'high', '-r', '30', 'out.mp4']);
    expect(onNvidia(['-c:v', 'libx264', '-crf', '12'])).toContain('p1');
    expect(onNvidia(['-c:v', 'libvpx-vp9'])).toEqual(['-c:v', 'libvpx-vp9']);
  });
  it('runs a few at a time, results in order', async () => {
    let now = 0, most = 0;
    const r = await inParallel([5, 1, 3, 2, 4], 2, async x => { now++; most = Math.max(most, now); await new Promise(ok => setTimeout(ok, x * 3)); now--; return x * 10; });
    expect(r).toEqual([50, 10, 30, 20, 40]);
    expect(most).toBe(2);
  });
});
