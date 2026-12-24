import { Seg, joinArgs, joinFor, multiSeconds, planJoins, segArgs } from './multi-trailer.util';
import { cleanFilter } from './voice-clean';

const clip = (film: number, len = 2.5): Seg => ({ kind: 'clip', file: 't.mp4', start: 10, len, hasAudio: true, film });
const card = (film: number): Seg => ({ kind: 'card', file: 'c.jpg', len: 1.6, film });

describe('trailer of each film', () => {
  it('uses bigger transitions between films than between shots of one film', () => {
    expect(joinFor('punchy', false, 0)).toEqual({ type: 'cut', d: 0 });
    expect(joinFor('punchy', true, 0)).toEqual({ type: 'fadewhite', d: 0.25 });
    expect(joinFor('cinematic', true, 0).d).toBeGreaterThan(joinFor('cinematic', false, 0).d);
    expect(new Set([0, 1, 2, 3].map(n => joinFor('dynamic', false, n).type)).size).toBe(4);
  });

  it('plans joins: card → its shots → next film', () => {
    const segs = [card(0), clip(0), clip(0), card(1), clip(1)];
    const j = planJoins(segs, 'smooth');
    expect(j.map(x => x.d)).toEqual([0.5, 0.3, 0.5, 0.5]);
    expect(multiSeconds(segs.map(s => s.len), j)).toBeCloseTo(8.9, 3);
  });

  it('never makes a transition longer than 40 % of a short shot', () => {
    expect(planJoins([clip(0, 0.8), clip(1, 3)], 'cinematic')[0].d).toBe(0.32);
  });

  it('cuts a shot with the sound faded in / out and a card with a push-in', () => {
    const a = segArgs(clip(0), 'fit', 0.8, 'o.mp4');
    expect(a.slice(a.indexOf('-ss'), a.indexOf('-ss') + 4)).toEqual(['-ss', '10', '-t', '2.5']);
    expect(a.join(' ')).toContain('volume=0.80');
    expect(segArgs(card(0), 'fit', 0.8, 'o.mp4').join(' ')).toContain("eval=frame");
  });

  it('joins with xfade at the right offsets, hard cuts with concat', () => {
    const a = joinArgs(['a', 'b', 'c'], [2, 2, 2], [{ type: 'fade', d: 0.5 }, { type: 'cut', d: 0 }], null, 'o.mp4');
    const fc = a[a.indexOf('-filter_complex') + 1];
    expect(fc).toContain('[s0][s1]xfade=transition=fade:duration=0.5:offset=1.5[v1]');
    expect(fc).toContain('[n0][n1]acrossfade=d=0.5[a1]');
    expect(fc).toContain('[v1][a1][s2][n2]concat=n=2:v=1:a=1');
    expect(a[a.indexOf('-t') + 1]).toBe('5.5');
  });

  it('cleans the voice: neural model when available, FFT otherwise', () => {
    expect(cleanFilter('strong', 'data/models/sh.rnnn')).toContain('arnndn=m=data/models/sh.rnnn');
    expect(cleanFilter('strong', null)).toContain('afftdn');
    expect(cleanFilter('off', 'x')).toBe('');
  });
});

describe('mix engine: the one Reel maker\'s options', () => {
  const clip = (film: number, len = 3): Seg => ({ kind: 'clip', file: 't.mp4', start: 1, len, hasAudio: true, film });
  const card = (film: number, len = 3): Seg => ({ kind: 'card', file: 'c.jpg', len, film });
  it('takes the slide Reel\'s transitions too (one type, mixed, or plain cuts)', () => {
    expect(planJoins([card(-1), clip(0), clip(0)], 'slideleft').map(j => j.type)).toEqual(['slideleft', 'slideleft']);
    expect(planJoins([card(-1), clip(0)], 'none')[0]).toEqual({ type: 'cut', d: 0 });
    // your own clips side by side: a plain cut, unless you want transitions there too
    const own = { ...clip(0), own: 1 } as unknown as Seg;
    expect(planJoins([card(-1), own, own], 'fade').map(j => j.type)).toEqual(['fade', 'cut']);
    expect(planJoins([own, own], 'fade', false)[0].type).toBe('fade');
    expect(new Set(planJoins([clip(0), clip(0), clip(0), clip(0)], 'mixed').map(j => j.type)).size).toBeGreaterThan(1);
  });
  it('cards move as chosen; the title overlay goes on shots only', () => {
    expect(segArgs(card(0), 'fit', 1, 'o.mp4', { motion: 'none' }).join(' ')).not.toContain('eval=frame');
    expect(segArgs(card(0), 'fit', 1, 'o.mp4', { motion: 'pan' }).join(' ')).toContain("x='(iw-ow)*t/3'");
    const a = segArgs(clip(0), 'fill', 1, 'o.mp4', { overlay: 'ov.png' }).join(' ');
    expect(a).toContain('-i ov.png');
    expect(a).toContain('[v0][ov]overlay=0:0');
  });
  it('effect on the whole Reel; music fade length; no fade when 0', () => {
    const a = joinArgs(['a', 'b'], [2, 2], [{ type: 'fade', d: 0.5 }], { path: 'm.mp3', start: 0, volume: 0.5, fadeOut: 3 }, 'o.mp4', { effect: 'hue=s=0' }).join(' ');
    expect(a).toContain('hue=s=0,format=yuv420p[vout]');
    expect(a).toContain('afade=t=out:st=0.50:d=3');
    expect(joinArgs(['a'], [2], [], null, 'o.mp4', { fadeOut: 0 }).join(' ')).toContain('[n0]anull[aout]');
    // quieter under you talking, silent under your title video
    const m = joinArgs(['a', 'b'], [9, 2], [{ type: 'cut', d: 0 }], { path: 'm.mp3', start: 0, volume: 0.5, duck: [[2, 9.2, 0], [9.2, 11]] }, 'o.mp4').join(' ');
    expect(m).toContain("volume=0:enable='between(t,2,9.2)',volume=0.3:enable='between(t,9.2,11)'");
  });
});

describe('soundBeds — slides between shots keep the trailer sound', () => {
  const { soundBeds, segArgs: seg } = jest.requireActual('./multi-trailer.util') as typeof import('./multi-trailer.util');
  const clip = (start: number, len: number, hasAudio = true) => ({ kind: 'clip' as const, file: 't.mp4', start, len, hasAudio, film: 0 });
  const card = (len: number) => ({ kind: 'card' as const, file: '', len, film: -1 });

  it('a slide after a shot carries on from where the shot ended; slides in a row continue', () => {
    expect(soundBeds([clip(10, 3), card(3.5), card(2), clip(40, 2)])).toEqual([null, { file: 't.mp4', start: 13 }, { file: 't.mp4', start: 16.5 }, null]);
  });
  it('slides before the first shot get the seconds leading into it', () => {
    expect(soundBeds([card(3), card(2), clip(30, 4)])).toEqual([{ file: 't.mp4', start: 25 }, { file: 't.mp4', start: 28 }, null]);
    expect(soundBeds([card(5), clip(2, 4)])[0]).toEqual({ file: 't.mp4', start: 0 });
  });
  it('shots without sound (film stills) give no sound', () => {
    expect(soundBeds([clip(0, 3, false), card(3)])).toEqual([null, null]);
    expect(soundBeds([card(3)])).toEqual([null]);
  });
  it('a slide with a sound bed reads the trailer from there, quieter', () => {
    const a = seg(card(3), 'fit', 0.8, 'o.mp4', { bed: { file: 't.mp4', start: 13 } }).join(' ');
    expect(a).toContain('-ss 13 -t 3 -i t.mp4');
    expect(a).toContain('[1:a]aresample=48000');
    expect(a).toContain('volume=0.60');
    expect(seg(card(3), 'fit', 0, 'o.mp4', { bed: { file: 't.mp4', start: 13 } }).join(' ')).toContain('anullsrc');
  });
});

describe('the trailer finale', () => {
  const u = jest.requireActual('./multi-trailer.util') as typeof import('./multi-trailer.util');
  const clip = (len: number, x: Record<string, unknown> = {}) => ({ kind: 'clip' as const, file: 't.mp4', start: 10, len, hasAudio: true, film: 0, ...x });
  it('hard cuts into build-up shots and the freeze, a fade through black into the title', () => {
    const segs = [clip(3), clip(0.8, { cutIn: true }), clip(3, { cutIn: true }), { kind: 'card' as const, file: '', len: 1.4, film: 0, freezeOf: 2 }, { kind: 'card' as const, file: '', len: 2.2, film: -1, finale: true }];
    const j = u.finaleJoins(segs, u.planJoins(segs, 'dynamic'));
    expect(j.slice(0, 3).map(x => x.d)).toEqual([0, 0, 0]);
    expect(j[3].type).toBe('fadeblack');
  });
  it('slow motion reads less of the trailer and slows its sound', () => {
    const a = u.segArgs(clip(3, { speed: 0.6 }), 'fit', 0.8, 'o.mp4').join(' ');
    expect(a).toContain('-t 1.8');
    expect(a).toContain('setpts=(PTS-STARTPTS)/0.6[sv]');
    expect(a).toContain('[sv]split=2');
    expect(a).toContain('atempo=0.6');
  });
  it('the freeze frame: push in, flash, a generated hit', () => {
    const a = u.freezeArgs('f.jpg', 1.4, { w: 1080, h: 1920 }, 'o.mp4', 0.7).join(' ');
    expect(a).toContain('zoompan');
    expect(a).toContain('color=white');
    expect(a).toContain('aevalsrc');
    expect(u.freezeArgs('f.jpg', 1.4, { w: 1080, h: 1920 }, 'o.mp4', 0).join(' ')).not.toContain('aevalsrc');
  });
  it('the sound after a slow shot carries on from the right place; none under the freeze', () => {
    expect(u.soundBeds([clip(3, { speed: 0.5 }), { kind: 'card', file: '', len: 1.4, freezeOf: 0 }, { kind: 'card', file: '', len: 2 }])).toEqual([null, null, { file: 't.mp4', start: 12.9 }]);
  });
});

describe('cleaning up trailer shots', () => {
  const u = jest.requireActual('./multi-trailer.util') as typeof import('./multi-trailer.util');
  it('finds real black bars only', () => {
    const log = '[Parsed_cropdetect_1] x1:0 crop=1920:808:0:136\n[Parsed_cropdetect_1] crop=1920:800:0:140';
    expect(u.parseBars(log, { w: 1920, h: 1080 })).toEqual({ w: 1920, h: 800, x: 0, y: 140 });
    expect(u.parseBars('crop=1920:1072:0:4', { w: 1920, h: 1080 })).toBeNull();
    expect(u.parseBars('crop=640:300:600:380', { w: 1920, h: 1080 })).toBeNull();
  });
  it('trims bars, cuts the subtitle strip, denoises — never on film stills', () => {
    const s = { bars: { w: 1920, h: 800, x: 0, y: 140 } };
    expect(u.cleanPre(s, { subs: 0.18, clarity: 'natural' })).toEqual(['crop=1920:800:0:140', "crop=iw:'trunc(ih*0.820/2)*2':0:0", 'hqdn3d=1.5:1.5:4:4']);
    expect(u.cleanPre(s, { trimBars: false })).toEqual([]);
    expect(u.cleanPre({ ...s, stills: true }, { subs: 0.2 })).toEqual([]);
  });
  it('sharpens after framing', () => {
    const a = u.segArgs({ kind: 'clip', file: 't.mp4', start: 1, len: 3, hasAudio: false, film: 0, bars: { w: 1920, h: 800, x: 0, y: 140 } }, 'fit', 0.8, 'o.mp4', { subs: 0.12, clarity: 'strong' }).join(' ');
    expect(a).toContain('[0:v]crop=1920:800:0:140,crop=iw');
    expect(a).toContain('cas=0.8');
    expect(a).toContain('flags=lanczos');
  });
});

describe('full screen after the clean-up cut', () => {
  const u = jest.requireActual('./multi-trailer.util') as typeof import('./multi-trailer.util');
  const shot = { kind: 'clip' as const, file: 't.mp4', start: 1, len: 3, hasAudio: false, film: 0, bars: { w: 1920, h: 800, x: 0, y: 140 }, src: { w: 1920, h: 1080 } };
  it('stays as big as the whole frame covering the Reel (not zoomed further), blurred where it was cut', () => {
    const a = u.segArgs(shot, 'fill', 0.8, 'o.mp4', { subs: 0.1 }).join(' ');
    expect(a).toContain('scale=3414:1280:flags=lanczos');
    expect(a).toContain('gblur');
    expect(u.segArgs(shot, 'fill', 0.8, 'o.mp4', { trimBars: false }).join(' ')).toContain('force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920');
  });
  it('zoomed shots: the better scaler goes on the scale, never on the crop', () => {
    const a = u.segArgs(shot, 'fit', 0.8, 'o.mp4', { zoom: 1.6, clarity: 'natural' }).join(' ');
    expect(a).toContain(":force_divisible_by=2:flags=lanczos,crop='min(iw,1080)'");
    expect(a).not.toContain("'min(ih,1920)':flags");
  });
});
