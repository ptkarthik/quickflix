import { levelOf, peopleLove } from '../moods/moods.util';
import { articleText, balanced, complains, judging, merged, plainInsight, readInsight, usefulComment } from './insights.util';

const film = { title: 'Night Road', year: 2024, kind: 'movie' as const, genres: 'Thriller', overview: 'A driver has one night to bring his passengers home.', people: ['Asha Rao as Meera'], makers: ['N. Kumar'] };
const voices = [
  { who: 'Paper A', critic: true, text: 'Asha Rao is brilliant as the tired nurse, and her silence says more than the dialogue.' },
  { who: 'Paper B', critic: true, text: 'The truck scenes are gripping, shot with only the headlights as light.' },
  { who: 'viewer', critic: false, text: 'Loved the truck scenes but the second half is too long and drags a lot.' },
  { who: 'viewer', critic: false, text: 'The villain is weak and his gang is never explained, very predictable.' },
  { who: 'viewer', critic: false, text: 'Too slow after the interval, it drags. The music is great though.' },
];
const l = (text: string, ...from: number[]) => ({ text, from });
const answer = {
  tag: 'A one-night truck thriller',
  strengths: [l('Asha Rao says more with a look than others with a speech', 1), l('Truck scenes lit only by headlights keep you close to the danger', 2, 3), l('A must watch for everyone who likes films', 2), l('Nobody said this at all, it is invented here', 99)],
  weaknesses: [l('After the interval the story takes far too long to move', 3, 5), l('The gang leader never feels like a real threat', 4), l('The nurse is hard to understand at times', 1)],
  lookfor: [l('How the light changes each time the truck stops', 2), l('In the end, the driver dies saving the nurse', 2)],
  why: [l('One vehicle, one night, and no way to call for help', 0)], fit: [l('Friends who like long night drives with loud music', 5)], skip: [l('Anyone who loses patience with long second halves', 3)], takeaway: [l('You will look twice at the next truck on the highway', 2)], feel: ['😰 Tension'],
};

describe('what people think of a title', () => {
  it('keeps only lines that come from a comment, say something, and give nothing away', () => {
    const r = readInsight(answer, voices, film)!;
    expect(r.strengths).toHaveLength(2); // no "must watch", nothing without a source
    expect(r.weaknesses).toEqual(['After the interval the story takes far too long to move', 'The gang leader never feels like a real threat']); // comment 1 only praises
    expect(r.lookfor).toHaveLength(1); // no spoiler
    expect(r.tag).toBe('A one-night truck thriller');
  });
  it('never copies a sentence and never names where it comes from', () => {
    const r = readInsight({ ...answer, strengths: [...answer.strengths, l('her silence says more than the dialogue in every scene', 1), l('Critics call the camera work a small wonder of light', 2), l('It holds 95% with everyone who has seen it', 2)] }, voices, film)!;
    expect(r.strengths).toHaveLength(2);
  });
  it('an answer with too little in it is not used', () => { expect(readInsight({ strengths: [] }, voices, film)).toBeNull(); expect(readInsight('x', voices, film)).toBeNull(); });
  it('without AI: complaints are counted, one person alone is not enough', () => {
    const r = plainInsight(film, voices)!;
    expect(r.weaknesses.some(w => /pace/i.test(w))).toBe(true); expect(r.weaknesses.some(w => /characters/i.test(w))).toBe(false);
  });
  it('reads those who complain as well as those who praise', () => {
    const many = [...Array.from({ length: 60 }, (_, i) => ({ who: 'viewer', critic: false, text: `Brilliant film number ${i}, I loved every single minute of it.` })), ...voices];
    expect(balanced(many).filter(v => /drags/.test(v.text)).length).toBe(2); expect(balanced(many).length).toBeLessThanOrEqual(44);
  });
  it('leaves out comments that say nothing', () => {
    expect(usefulComment('Who is here watching this in 2026? Great film, like if you agree')).toBe(false); expect(usefulComment('first')).toBe(false);
    expect(usefulComment('The second half drags but the climax is superb and worth the wait')).toBe(true); expect(complains('It drags')).toBe(true);
  });
  it('takes the review out of a page, and the judging sentences out of the review', () => {
    const body = `${'The story follows a driver through the night in a small town. '.repeat(9)}The acting is superb and quietly moving throughout. The pacing is slow in the second half.`;
    const t = articleText(`<script type="application/ld+json">{"articleBody":${JSON.stringify(body)}}</script><p>Subscribe to our newsletter for more of these stories, every single day, for free, forever!</p>`);
    expect(t).toContain('acting is superb'); expect(judging(t)).toBe('The acting is superb and quietly moving throughout. The pacing is slow in the second half.');
  });
  it('reading again adds lines and keeps the earlier ones once', () => {
    const a = readInsight(answer, voices, film)!; const b = merged({ ...a, strengths: ['The songs arrive exactly when you need a breath'] }, a);
    expect(b.strengths).toHaveLength(3); expect(b.weaknesses).toHaveLength(2);
  });
});
describe('what people love', () => {
  it('a series that is only fine is not recommended, one people love is', () => {
    expect(peopleLove({ kind: 'tv', language: 'en', imdb: 7.6 })).toBe(false); expect(peopleLove({ kind: 'tv', language: 'en', imdb: 8.6 })).toBe(true); expect(peopleLove({ kind: 'movie', language: 'ta', imdb: 7.6 })).toBe(true);
    expect(peopleLove({ kind: 'tv', language: 'en', imdb: 7.6 }, true)).toBe(false); expect(peopleLove({ kind: 'tv', language: 'en', imdb: 7.8 }, true)).toBe(true);
    expect(levelOf('tv', 'en', 7.6, 159000)).toBe('liked'); expect(levelOf('tv', 'en', 9.2, 2600000)).toBe('loved'); expect(levelOf('movie', 'ta', 5.4, 9000)).toBe('mixed'); expect(levelOf('movie', 'ta', 9.4, 200)).toBeNull();
  });
});
