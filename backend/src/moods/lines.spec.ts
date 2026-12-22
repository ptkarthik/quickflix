import { abroadVoices, alike, commentsOf, isCopied, plainLines, readLines } from './lines.util';

const c = (who: string, text: string, critic = true) => ({ who, critic, text });
const wailing = { title: 'The Wailing', voices: [
  c('Paper A', 'The film is a deeply unsettling and atmospheric horror that never lets go of its dread.'),
  c('Paper B', 'Kwak Do-won gives a superb performance as the bumbling officer.'),
  c('Paper C', 'It was ranked 5th on a list of the greatest films of the decade.'),
  c('viewer 1', 'Creepy and atmospheric from the start, I loved it so much.', false),
] };
const drama = { title: 'Other', voices: [c('Paper A', 'A brilliant performance by the lead actress anchors it.'), c('Paper B', 'Moving and tender, with superb acting.')] };

describe('lines from critics', () => {
  it('leaves out polls and lists, critics first', () => {
    expect(commentsOf(wailing.voices).map(v => v.who)).toEqual(['Paper A', 'Paper B', 'viewer 1']);
  });
  it('refuses copied sentences, lines without a source and lines another film has', () => {
    const film = (lines: unknown[]) => ({ why: lines, audience: [{ text: 'People who like slow village mysteries', from: [1] }], feel: [], highlights: [] });
    const [a, b] = readLines({ films: [
      film([{ text: 'A deeply unsettling and atmospheric horror that never lets go', from: [1] }, { text: 'No source here at all', from: [9] }, { text: 'A clumsy cop you end up fearing for', from: [2] }]),
      { ...film([{ text: 'A clumsy cop you end up fearing for!', from: [1] }, { text: 'One actress holds it all together', from: [1] }]), audience: [{ text: 'Viewers who like quiet dramas', from: [2] }] },
    ] }, [wailing, drama]);
    expect(a?.why).toEqual(['A clumsy cop you end up fearing for']);
    expect(b?.why).toEqual(['One actress holds it all together']);
    expect(isCopied('short line', wailing.voices)).toBe(false);
    expect(alike('Watch it for the cast', 'watch it for the cast!')).toBe(true);
  });
  it('works without AI: from what critics praise, never the same line twice', () => {
    const [a, b] = plainLines([wailing, drama]);
    expect(a?.highlights).toEqual(expect.arrayContaining(['The dread', 'The atmosphere']));
    expect(b?.highlights).toContain('The acting');
    expect(a!.why.filter(x => b!.why.includes(x))).toEqual([]);
    expect(plainLines([{ title: 'X', voices: [c('P', 'The acting is not good and it is not scary.')] }])).toEqual([null]);
  });
});

describe('critics in other languages', () => {
  it('finds quoted critics under any language’s heading, not scores', () => {
    const w = "== Synopsis ==\nUn homme arrive « seul » dans un village perdu de la montagne coréenne.\n\n== Accueil critique ==\nPour ''Le Monde'', le film est « un cauchemar d'une ampleur peu commune » du début à la fin.\n\nLe film est présenté au Festival de Cannes dans la catégorie « Hors compétition » cette année-là.\n\nIl obtient 92 % d'avis « positifs » sur un agrégateur de critiques bien connu.\n\n== Notes ==\nx";
    expect(abroadVoices(w, 'fr')).toEqual([{ who: 'fr critic 1', critic: true, text: "Pour Le Monde, le film est « un cauchemar d'une ampleur peu commune » du début à la fin." }]);
  });
});
