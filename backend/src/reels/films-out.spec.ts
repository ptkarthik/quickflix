import { captionWithout } from '../../../frontend/src/lib/reelCaption';
import { filmsOut } from '../../../frontend/src/lib/reelPlan';

describe('films left out of the Reel', () => {
  const labels = ['', 'Hail Mary', '', 'Tony', 'Tony 2', ''];
  it('a film is out when its slide is unticked', () => {
    expect(filmsOut(labels, new Set([0, 3]))).toEqual(['Tony']);
    expect(filmsOut(labels, new Set())).toEqual([]);
  });
  it('a film with one of its slides still in stays', () => expect(filmsOut(['A', 'A', 'B'], new Set([0]))).toEqual([]));
  it('all slides unticked: the Reel is about their stories, nothing leaves', () => expect(filmsOut(labels, new Set([1, 3, 4]))).toEqual([]));
  it('a slide shown as a story instead doesn’t count', () => expect(filmsOut(['A', 'A', 'B'], new Set([0]), new Set([1]))).toEqual(['A']));

  it('takes only that film’s lines out of the caption', () => {
    const c = '🍿 This week\n\n🎬 Hail Mary (Malayalam) — Netflix • 24 Dec\n   A fun one\n🎬 Tony (English) — ZEE5 • 24 Dec\n   Kitchen drama\n🎬 Tony 2 — ZEE5\n\nWhich one first?\n\n📺 Where to watch (India)\n• Tony — ZEE5\n• Hail Mary — Netflix\n\n#OTT';
    expect(captionWithout(c, ['Tony'])).toBe('🍿 This week\n\n🎬 Hail Mary (Malayalam) — Netflix • 24 Dec\n   A fun one\n🎬 Tony 2 — ZEE5\n\nWhich one first?\n\n📺 Where to watch (India)\n• Hail Mary — Netflix\n\n#OTT');
    expect(captionWithout(c, [])).toBe(c);
  });
  it('numbered lists count on, in every list', () => {
    expect(captionWithout('1. A — x\n2. B — y\n   note\n3. C — z\n\nWhere\n1. A — x\n2. B — y\n3. C — z', ['B'])).toBe('1. A — x\n2. C — z\n\nWhere\n1. A — x\n2. C — z');
  });
  it('the first of a numbered list out', () => expect(captionWithout('1. A — x\n2. B — y\n\n1. A — x\n2. B — y', ['A'])).toBe('1. B — y\n\n1. B — y'));
});
