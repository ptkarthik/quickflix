import { CutAnalysis, LevelMeter, parseSceneScores, pieceArgs, planCuts, quietGaps, readCutOptions, readPieces, readRenderOptions } from './cut.util';
import { allowedUrl, commonsHits, creditLine, openverseHits, pexelsHits, readLicense, sameFile, usableTitle } from './finder.util';
import { disposition } from '../handoff/send-file';
import { readManifest } from '../reels/zip.util';

/** 0–4 s loud, 4–5 quiet, 5–9 loud, 9–10 quiet, 10–20 loud */
const levels = Array.from({ length: 400 }, (_, i) => { const t = i * 0.05; return (t >= 4 && t < 5) || (t >= 9 && t < 10) ? -70 : -15; });
const a: CutAnalysis = { duration: 20, hasVideo: true, hasAudio: true, scenes: [{ t: 3, s: 0.6 }, { t: 3.4, s: 0.3 }, { t: 12, s: 0.45 }, { t: 15, s: 0.2 }], blacks: [], levels, step: 0.05 };
const opt = (o: object) => readCutOptions(o);

describe('cutting a file into pieces', () => {
  it('cuts at scene changes; higher sensitivity finds more', () => {
    expect(planCuts(a, opt({ method: 'scenes', sensitivity: 1 }))).toEqual([{ start: 0, end: 3 }, { start: 3, end: 20 }]);
    expect(planCuts(a, opt({ method: 'scenes', sensitivity: 4, min: 0.3 })).map(p => p.start)).toEqual([0, 3, 3.4, 12, 15]);
  });
  it('joins shots shorter than the minimum instead of losing them', () => {
    const p = planCuts(a, opt({ method: 'scenes', sensitivity: 4, min: 1 }));
    expect(p[0].start).toBe(0);
    expect(p[p.length - 1].end).toBe(20);
    p.slice(1).forEach((x, i) => expect(x.start).toBe(p[i].end));
    expect(p.every(x => x.end - x.start >= 1)).toBe(true);
  });
  it('cuts out the silence between sounds', () => {
    const p = planCuts(a, opt({ method: 'silence' }));
    expect(p).toHaveLength(3);
    expect(p[1].start).toBeCloseTo(4.96, 1);
    expect(p[1].end).toBeCloseTo(9.04, 1);
  });
  it('judges silence against the file itself, so a quiet recording works too', () => {
    expect(quietGaps({ ...a, levels: levels.map(x => Math.max(-90, x - 25)) }, 3)).toEqual(quietGaps(a, 3));
    expect(quietGaps({ ...a, levels: levels.map(() => -20) }, 5)).toEqual([]);
  });
  it('keeps every piece under the longest length', () => {
    const p = planCuts(a, opt({ method: 'silence', max: 4, min: 1 }));
    expect(p.every(x => x.end - x.start <= 4.1)).toBe(true);
  });
  it('makes equal parts, fixed lengths and best moments', () => {
    expect(planCuts(a, opt({ method: 'parts', parts: 4 })).map(p => p.end)).toEqual([5, 10, 15, 20]);
    expect(planCuts(a, opt({ method: 'every', every: 8 }))).toEqual([{ start: 0, end: 8 }, { start: 8, end: 16 }, { start: 16, end: 20 }]);
    const best = planCuts(a, opt({ method: 'best', count: 3, length: 4 }));
    expect(best).toHaveLength(3);
    best.slice(1).forEach((x, i) => expect(x.start).toBeGreaterThanOrEqual(best[i].end));
  });
  it('falls back to scene changes when there is no silence', () => {
    expect(planCuts({ ...a, levels: [] }, opt({ method: 'smart', sensitivity: 2 })).map(p => p.start)).toEqual([0, 3, 12]);
  });
  it('refuses nonsense from the screen', () => {
    expect(readPieces([{ start: 5, end: 3 }, { start: 'x', end: 2 }, { start: 1, end: 99, name: ' A ' }, null], 20)).toEqual([{ start: 1, end: 20, name: 'A' }]);
    expect(opt({ method: 'rm -rf', sensitivity: 99 })).toMatchObject({ method: 'smart', sensitivity: 5 });
  });
  it('never asks for a picture from a sound, or a sound from a silent video', () => {
    expect(readRenderOptions({ kind: 'gif' }, false, true).kind).toBe('sound');
    expect(readRenderOptions({ kind: 'sound' }, true, false).kind).toBe('video');
  });
  it('gives a silent video a silent track and keeps GIFs short', () => {
    expect(pieceArgs('a', { start: 0, end: 5 }, 'o.mp4', { kind: 'video', shape: 'original', level: true }, false)).toContain('anullsrc=r=48000:cl=stereo');
    const g = pieceArgs('a', { start: 0, end: 60 }, 'o.gif', { kind: 'gif', shape: 'original', level: true }, true);
    expect(g[g.indexOf('-t') + 1]).toBe('10.000');
  });
  it('reads ffmpeg’s scene scores and measures loudness across split chunks', () => {
    expect(parseSceneScores('[Parsed_metadata_3 @ 0x1] frame:0    pts:60      pts_time:2.4\n[Parsed_metadata_3 @ 0x1] lavfi.scene_score=0.512000\n')).toEqual([{ t: 2.4, s: 0.512 }]);
    const b = Buffer.alloc(16);
    for (let i = 0; i < 8; i++) b.writeInt16LE(16384, i * 2);
    const m = new LevelMeter(4);
    m.push(b.subarray(0, 5)); m.push(b.subarray(5, 6)); m.push(b.subarray(6));
    expect(m.end()).toEqual([-6, -6]);
  });
});

describe('free media finder', () => {
  it('only lets reusable licences through', () => {
    expect(readLicense('CC0')?.use).toBe('free');
    expect(readLicense('Public domain')?.use).toBe('free');
    expect(readLicense('CC BY 4.0')?.use).toBe('credit');
    expect(readLicense('CC BY-SA 3.0')?.use).toBe('share');
    for (const bad of ['CC BY-NC 4.0', 'CC BY-NC-SA 3.0', 'CC BY-ND 2.0', 'GFDL', 'Fair use', 'All rights reserved', '']) expect(readLicense(bad)).toBeNull();
  });
  const page = (title: string, lic: string, over: object = {}, meta: object = {}) => ({ pageid: 7, index: 1, title, videoinfo: [{ url: 'https://upload.wikimedia.org/a/Dance.webm?utm_source=x', descriptionurl: 'https://commons.wikimedia.org/wiki/x', duration: 20, size: 1000, extmetadata: { LicenseShortName: { value: lic }, Artist: { value: '<a href="x">Asha</a>' }, ...meta }, ...over }] });
  const hits = (...p: object[]) => commonsHits({ query: { pages: Object.fromEntries(p.map((x, i) => [i, x])) } }, 'video');
  it('reads Wikimedia Commons files with author, licence and proof page', () => {
    expect(hits(page('File:Holi dance.webm', 'CC BY 4.0'))[0]).toMatchObject({ title: 'Holi dance', creator: 'Asha', use: 'credit', indian: true, url: 'https://upload.wikimedia.org/a/Dance.webm' });
  });
  it('skips stills, films, adult, trademarked and useless files', () => {
    expect(hits(page('File:Holi.webm', 'CC0', { duration: 0 }), page('File:Film.webm', 'CC0', { duration: 8000 }), page('File:Nude dance.webm', 'CC0'),
      page('File:Logo.webm', 'CC0', {}, { Restrictions: { value: 'trademarked' } }), page('File:Dance.webm', 'CC BY-NC 2.0'), page('File:Dance.webm', 'CC0', { url: 'https://evil.example/a.webm' }))).toEqual([]);
    expect(usableTitle('LL-Q150 (fra)-hindi')).toBe(false);
    expect(usableTitle('En-us-laugh')).toBe(false);
    expect(usableTitle('ଉଦିତ୍ ଭାନୁ', 'Lingua Libre pronunciation-ori')).toBe(false);
    expect(usableTitle('Funny goat')).toBe(true);
  });
  it('reads Openverse (length in ms) and Pexels', () => {
    const r = { id: 'x1', title: 'Funny Goat.wav', license: 'by', license_version: '3.0', creator: 'Bob', url: 'https://cdn.freesound.org/previews/161/161194_2905564-hq.mp3', duration: 6182, foreign_landing_url: 'https://freesound.org/1' };
    expect(openverseHits({ results: [r, { ...r, license: 'by-nc' }, { ...r, url: 'http://127.0.0.1/a.mp3' }] })).toMatchObject([{ title: 'Funny Goat', license: 'CC BY 3.0', use: 'credit', secs: 6.2 }]);
    expect(pexelsHits({ videos: [{ id: 5, url: 'https://www.pexels.com/video/indian-man-laughing-5/', duration: 9, user: { name: 'Z' }, video_files: [{ file_type: 'video/mp4', width: 3840, height: 2160, link: 'https://videos.pexels.com/4k.mp4' }, { file_type: 'video/mp4', width: 1920, height: 1080, link: 'https://videos.pexels.com/hd.mp4' }] }] }, 'video')[0])
      .toMatchObject({ title: 'Indian man laughing', url: 'https://videos.pexels.com/hd.mp4', use: 'free', indian: true });
  });
  it('knows the same Freesound file from two sites, and only downloads from the sites themselves', () => {
    expect(sameFile('https://cdn.freesound.org/previews/161/161194_2905564-hq.mp3')).toBe(sameFile('https://freesound.org/data/previews/161/161194_2905564-hq.mp3'));
    expect(allowedUrl('commons', 'https://upload.wikimedia.org.evil.com/a')).toBe(false);
    expect(allowedUrl('commons', 'http://upload.wikimedia.org/a')).toBe(false);
  });
  it('writes a credit only when the licence asks for one', () => {
    expect(creditLine({ title: 'T', creator: 'C', license: 'CC BY 4.0', source: 'commons', use: 'credit' })).toBe('“T” by C (Wikimedia Commons, CC BY 4.0)');
    expect(creditLine({ title: 'T', creator: 'C', license: 'CC0', source: 'commons', use: 'free' })).toBe('');
  });
});

describe('saving a file on the phone', () => {
  it('keeps Tamil names, in a header every browser accepts', () => {
    const h = disposition('01 - வடிவேலு "shock".mp4');
    expect(/^[\x20-\x7e]+$/.test(h)).toBe(true);
    expect(decodeURIComponent(h.split("UTF-8''")[1])).toBe('01 - வடிவேலு "shock".mp4');
  });
});

describe('library ZIP', () => {
  const enc = (x: unknown) => new TextEncoder().encode(JSON.stringify(x));
  it('reads its own list and refuses anything else', () => {
    expect(readManifest(enc({ app: 'cineai-library', items: [{ path: 'A/01.mp3', id: 'm-1234', kind: 'sound', name: 'Boing', cat: 'Mine', tags: ['laugh', 5] }, { path: 'x', id: '../../evil', kind: 'sound' }, { path: 'x', id: 'm-1', kind: 'exe' }] })))
      .toMatchObject([{ id: 'm-1234', name: 'Boing', tags: ['laugh'] }]);
    expect(readManifest(enc({ app: 'other', items: [] }))).toBeNull();
    expect(readManifest(new TextEncoder().encode('{'))).toBeNull();
    expect(readManifest(undefined)).toBeNull();
  });
});
