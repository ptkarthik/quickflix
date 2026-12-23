import { modelSize } from '../library/cutout.service';
import { coverCards } from './formats.page';
import { fits, formatArgs, wantedFormats } from './formats';
import { formatsPage } from './formats.page';
import type { HandoffMeta } from './handoff.service';

const meta = (files: HandoffMeta['files']): HandoffMeta => ({ token: 't'.repeat(24), createdAt: '2026-12-18T00:00:00Z', expiresAt: '2026-12-19T00:00:00Z', kind: 'formats', title: 'காதல் <b>', caption: 'Cap </textarea><script>x</script>', ytTitle: 'Film #Shorts', ytDescription: 'About it', files });
const tall = { name: 'A - Instagram Reel + YouTube Short.mp4', type: 'video/mp4', size: 1, label: 'tall' };
const wide = { name: 'A - YouTube video 16x9.mp4', type: 'video/mp4', size: 1, label: 'wide' };

describe('one Reel for Instagram and YouTube', () => {
  it('knows which videos already fit', () => {
    expect([fits(1080, 1920, 'tall'), fits(720, 1280, 'tall'), fits(1080, 1350, 'tall'), fits(1920, 1080, 'wide')]).toEqual([true, true, false, true]);
  });
  it('keeps the whole picture', () => {
    const a = formatArgs('a', 'b', 'wide').join(' ');
    expect(a).toContain('scale=1920:1080:force_original_aspect_ratio=decrease');
    expect(a).toContain('0:a:0?');
  });
  it('shows each place with its own text, safely', () => {
    const p = formatsPage(meta([tall, wide]));
    for (const t of ['Instagram Reel or Story', 'YouTube Short', 'wide 16:9', 'Save all 2 videos', 'Film #Shorts</textarea>', '>Film</textarea>']) expect(p).toContain(t);
    expect(p).not.toContain('<script>x');
    expect(p).not.toContain('காதல் <b>');
  });
  it('leaves the wide part out when it wasn’t asked for', () => {
    const p = formatsPage(meta([tall]));
    expect(p).not.toContain('wide 16:9');
    expect(p).not.toContain('Save all');
  });
  it('shows only the place you picked', () => {
    const ig = formatsPage({ ...meta([tall]), places: 'instagram' });
    expect(ig).toContain('Instagram Reel or Story');
    expect(ig).not.toContain('<h2>YouTube Short</h2>');
    const yt = formatsPage({ ...meta([tall, wide]), places: 'youtube' });
    expect(yt).not.toContain('Instagram Reel or Story');
    expect(yt).not.toContain('same 9:16 video');
    for (const t of ['YouTube Short', 'Save the 9:16 video', 'wide 16:9']) expect(yt).toContain(t);
  });
  it('makes only the sizes asked for', () => {
    expect(wantedFormats({})).toEqual(['tall', 'wide']);
    expect(wantedFormats({ wide: '0' })).toEqual(['tall']);
    expect(wantedFormats({ sizes: 'wide' })).toEqual(['tall', 'wide']);
    expect(wantedFormats({ sizes: 'wide', places: 'youtube' })).toEqual(['wide']);
    expect(wantedFormats({ sizes: 'nope', places: 'instagram' })).toEqual(['tall']);
  });
  it('keeps the caption when there is only a feed video', () => {
    expect(formatsPage({ ...meta([{ ...tall, label: 'feed' }]), places: 'instagram' })).toContain('Copy caption');
  });
  it('lists the Instagram feed sizes', () => {
    expect(formatsPage(meta([tall, { ...tall, name: 'sq.mp4', label: 'square' }]))).toContain('Save the 1:1 video');
  });
});

describe('your own cover picture', () => {
  const meta = (files: object[], covers?: object[]) => ({ title: 'T', caption: '', files, covers, notes: [], createdAt: '', expiresAt: '' }) as never;
  it('is its own card, with what to do with each size', () => {
    const html = coverCards(meta([], [{ name: 'A - Cover 9x16.jpg', label: 'reel', type: 'image/jpeg', size: 1 }, { name: '<b>.jpg', label: 'wide', type: 'image/jpeg', size: 1 }]));
    expect(html).toContain('Add from camera roll');
    expect(html).toContain('f/A%20-%20Cover%209x16.jpg?dl=1');
    expect(html).not.toContain('download="<b>.jpg"');
    expect(coverCards(meta([]))).toBe('');
  });
  it('gives the background remover a size it takes', () => {
    for (const [w, h] of [[800, 1000], [4000, 300], [333, 777]]) for (const n of modelSize(w, h)) { expect(n % 32).toBe(0); expect(n).toBeLessThanOrEqual(1024); }
  });
});
