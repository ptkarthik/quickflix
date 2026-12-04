import { Insight } from './intel.util';
import { EssayWho, chapterTimes, cleanWikiValue, fullDescription, infoboxMoney, moneySentences, plainEssay, readEssay, readKit, speakSeconds } from './youtube.util';

const w: EssayWho = { character: "Raja Krishnappa Bairya 'Rocky'", name: 'Rocky', actor: 'Yash', film: 'K.G.F: Chapter 2', year: '2022', director: 'Prashanth Neel', handle: '@me' };
const item = (o: Partial<Insight>): Insight => ({ kind: 'psychology', group: 'dimensions', basis: 'analysis', term: null, title: 'T', text: 'Rocky never raises his voice.', scene: null, quote: 'Rocky never raises his voice when angry.', outlet: 'The Hindu', url: 'u', sourceKind: 'review', ...o });

describe('YouTube — the video essay', () => {
  const items = [item({}), item({ kind: 'creator', basis: 'fact', text: 'Neel shot the climax over 30 days.', quote: 'The climax was shot over 30 days.', outlet: 'India Today' }), item({ kind: 'noticed', text: 'He wears suits among mud-brown extras.', quote: 'Rocky appears in sharp suits among extras in mud-brown clothes.' })];
  it('keeps only points tied to a real item, with only that item’s numbers, each item once', () => {
    const r = readEssay({
      title: 'Rocky decoded', hook: 'Why does Rocky never shout?',
      chapters: [
        { title: 'Inside his mind', points: [
          { item: 1, narration: 'Rocky never raises his voice. Think about that.', onScreen: 'He never shouts' },
          { item: 2, narration: 'The climax took 30 days to shoot, as India Today reported.', onScreen: '30 days' },
          { item: 2, narration: 'Again the climax.', onScreen: 'dup' },
          { item: 3, narration: 'He wears 12 different suits.', onScreen: 'Suits' },
          { item: 9, narration: 'An item that does not exist.', onScreen: 'x' },
        ] },
        { title: 'Empty', points: [] },
      ],
      question: 'Is Rocky a hero?', outro: 'Subscribe for more.',
    }, items, w)!;
    expect(r.chapters).toHaveLength(1);
    expect(r.chapters[0].points.map(p => p.item)).toEqual([1, 2]);
    expect(r.chapters[0].points[1].credit).toBe('Source: India Today');
    expect(r.chapters[0].points[0].credit).toBe('Analysis · based on The Hindu');
    expect(r.dropped).toBe(3);
  });
  it('replaces a hook with a made-up number, keeps the year', () => {
    const r = readEssay({ hook: 'Rocky killed 500 men.', title: 'Rocky in 2022', chapters: [{ title: 'A', points: [{ item: 1, narration: 'Rocky never raises his voice.', onScreen: 'x' }] }] }, items, w)!;
    expect(r.hook).not.toContain('500');
    expect(r.title).toBe('Rocky in 2022');
  });
  it('no AI: the research items grouped into chapters', () => {
    const r = plainEssay(items, w, k => ({ psychology: 'Psychological architecture', creator: 'Creator intent', noticed: 'Hidden details' } as Record<string, string>)[k]);
    expect(r.chapters.map(c => c.title)).toEqual(['Psychological architecture', 'Creator intent', 'Hidden details']);
    expect(r.chapters[1].points[0].narration).toBe('Neel shot the climax over 30 days.');
  });
  it('times a spoken line and writes YouTube chapters (first at 0:00)', () => {
    expect(speakSeconds('one two three four five six seven eight nine ten eleven twelve')).toBe(6.2);
    expect(chapterTimes([{ title: 'Intro', seconds: 42 }, { title: 'Inside his mind', seconds: 95 }, { title: 'Outro', seconds: 20 }])).toBe('0:00 Intro\n0:42 Inside his mind\n2:17 Outro');
  });
});

describe('YouTube — money & kit', () => {
  it('cleans the infobox budget / gross', () => {
    const wt = "{{Infobox film\n| name = KGF\n| budget = {{INR|100 crore}}<ref name=\"a\">{{cite web|x}}</ref>\n| gross = {{INR|1,200 crore}}<ref>x</ref><br />{{efn|note}}\n| runtime = 168 minutes\n}}";
    expect(infoboxMoney(wt)).toEqual({ budget: '₹100 crore', gross: '₹1,200 crore' });
    expect(cleanWikiValue('[[Indian rupee|₹]]125–150 crore<ref>x</ref>')).toBe('₹125–150 crore');
    expect(infoboxMoney('| budget = unknown\n}}').budget).toBeNull();
  });
  it('finds money sentences and sorts them', () => {
    const r = moneySentences('The film grossed ₹1,200 crore worldwide, the highest for a Kannada film. The satellite rights were sold to Zee for ₹100 crore. The film was shot in Mysore.', 'release');
    expect(r.map(x => x.label)).toEqual(['Records', 'Rights & deals']);
  });
  it('keeps titles without made-up numbers, tags under 500 characters', () => {
    const k = readKit({ titles: ['Rocky decoded | KGF 2', '7 secrets of Rocky', 'Rocky earned 900 crore'], description: 'A deep dive.', tags: Array(40).fill('kgf chapter 2 rocky character analysis'), hashtags: ['KGF2'], thumbnails: ['WHO IS ROCKY?'], pinned: 'Hero or villain?' }, w, '7 ideas');
    expect(k!.titles).toEqual(['Rocky decoded | KGF 2', '7 secrets of Rocky']);
    expect(k!.tags.join(',').length).toBeLessThanOrEqual(480);
    expect(k!.hashtags).toEqual(['#KGF2']);
  });
  it('builds the full description with chapters, sources and credits', () => {
    const d = fullDescription('A deep dive.', '0:00 Intro\n0:42 Mind', ['The Hindu', 'The Hindu', 'Scroll'], w, ['#KGF2']);
    expect(d).toContain('Chapters\n0:00 Intro');
    expect(d).toContain('Sources (credited on screen): The Hindu, Scroll');
    expect(d).toContain('Yash as Raja Krishnappa Bairya');
  });
});
