import { IntelSource, numbersIn, outletName, paragraphs, pickLinks, quoteIn, readIntel, relevant, unArchive } from './intel.util';

describe('Character intelligence', () => {
  const src: IntelSource[] = [
    { n: 1, outlet: 'The Hindu', url: 'https://thehindu.com/a', kind: 'review', text: 'In the interval block, Rocky lights his cigarette with the burning car — a callback to the first film. Yash plays him with a stillness that makes the violence louder.' },
    { n: 2, outlet: 'TMDB review by sam', url: 'https://tmdb/r', kind: 'audience', text: 'I noticed that Rocky never once raises his voice when he is truly angry, which is the scariest thing about him.' },
  ];

  it('keeps an insight only when its quote is word for word in the source it names', () => {
    const r = readIntel({
      insights: [
        { kind: 'noticed', title: 'The burning car', text: 'Rocky lights his cigarette from a burning car — a nod to the first film.', scene: 'Interval', source: 1, quote: 'In the interval block, Rocky lights his cigarette with the burning car — a callback to the first film.' },
        { kind: 'why', title: 'Made up', text: 'Neel shot it in one take.', scene: '', source: 1, quote: 'Neel shot the interval in a single take.' },
        { kind: 'noticed', title: 'Wrong source', text: 'x', scene: '', source: 2, quote: 'In the interval block, Rocky lights his cigarette with the burning car.' },
        { kind: 'critics', title: 'A viewer as a critic', text: 'Critics said he never raises his voice.', scene: '', source: 2, quote: 'I noticed that Rocky never once raises his voice when he is truly angry' },
        { kind: 'noticed', title: 'Quiet anger', text: 'One viewer noticed he never raises his voice when truly angry.', scene: '', source: 2, quote: '“I noticed that Rocky never once raises his voice when he is truly angry, which is the scariest thing about him.”' },
      ],
      takes: [{ title: 'Calm is power', text: 'In my opinion his calm is the real weapon.' }],
    }, src)!;
    expect(r.insights.map(i => i.title)).toEqual(['The burning car', 'Quiet anger']);
    expect(r.insights[0].outlet).toBe('The Hindu');
    expect(r.dropped).toBe(3);
    expect(r.takes).toHaveLength(1);
  });

  it('drops an insight whose numbers are not in the source', () => {
    expect(numbersIn('It took 214 days to shoot.', 'The film took 214 days to shoot.')).toBe(true);
    expect(numbersIn('It took 300 days to shoot.', 'The film took 214 days to shoot.')).toBe(false);
    expect(numbersIn('It grossed ₹1,200 crore.', 'It grossed ₹1200 crore worldwide.')).toBe(true);
  });

  it('compares quotes ignoring curly quotes, dashes and spacing — but not words', () => {
    expect(quoteIn('Rocky’s “mother” scene — the core of the film', 'Rocky\'s "mother" scene - the core of the film, said Neel.')).toBe(true);
    expect(quoteIn('Rocky’s father scene — the core of the film', 'Rocky\'s "mother" scene - the core of the film, said Neel.')).toBe(false);
    expect(quoteIn('too short', 'too short')).toBe(false);
  });

  it('picks reviews & interviews about this film, best first, with their archive copies', () => {
    const links = [
      'https://www.thehindu.com/entertainment/movies/kgf-chapter-2-movie-review-yash/article1.ece',
      'https://web.archive.org/web/20220414/https://www.thehindu.com/entertainment/movies/kgf-chapter-2-movie-review-yash/article1.ece',
      'https://www.news18.com/kgf-chapter-2-box-office-collection-day-5.html',
      'https://twitter.com/hombalefilms/status/1',
      'https://www.indiatoday.in/prashanth-neel-reveals-why-rocky-scene-kgf-chapter-2-was-shot.html',
      'https://www.example.com/some-other-film-review.html',
    ];
    const r = pickLinks(links, { title: 'K.G.F: Chapter 2', year: '2022', director: 'Prashanth Neel' }, ["Raja Krishnappa Bairya 'Rocky'", 'Yash']);
    expect(r.map(x => x.url)).toEqual([
      'https://www.indiatoday.in/prashanth-neel-reveals-why-rocky-scene-kgf-chapter-2-was-shot.html',
      'https://www.thehindu.com/entertainment/movies/kgf-chapter-2-movie-review-yash/article1.ece',
    ]);
    expect(r[1].archive).toContain('web.archive.org');
    expect(r[0].kind).toBe('interview');
    expect(unArchive('https://web.archive.org/web/2022id_/https://x.com/a')).toBe('https://x.com/a');
    expect(outletName('https://m.thehindu.com/x')).toBe('The Hindu');
  });

  it('reads an article’s paragraphs and keeps the ones about the character', () => {
    const html = '<html><script>var x="<p>no</p>"</script><nav><p>Menu menu menu menu menu menu menu menu menu menu menu menu</p></nav><p>Also read: something else entirely that is long enough to count here</p><p>The film opens in Bombay with a long establishing shot of the docks and the sea.</p><p>Yash&#8217;s Rocky gets the best scene: the &quot;mother&quot; flashback, played without a single word.</p></html>';
    const ps = paragraphs(html);
    expect(ps).toEqual(['The film opens in Bombay with a long establishing shot of the docks and the sea.', 'Yash’s Rocky gets the best scene: the "mother" flashback, played without a single word.']);
    expect(relevant(ps, ['Rocky'])).toBe('The film opens in Bombay with a long establishing shot of the docks and the sea.\nYash’s Rocky gets the best scene: the "mother" flashback, played without a single word.');
  });

  it('keeps a quiz question only when the answer is an option and is proven by its source', () => {
    const plot: IntelSource = { n: 3, outlet: 'Wikipedia (plot)', url: 'w', kind: 'plot', text: 'Rocky storms the Parliament of India and kills Guru Pandian. He later sinks into the Indian Ocean with his gold.' };
    const r = readIntel({
      insights: [{ kind: 'noticed', title: 'From the plot', text: 'Rocky storms the Parliament.', scene: '', source: 3, quote: 'Rocky storms the Parliament of India and kills Guru Pandian.' }],
      quiz: [
        { question: 'Where does Rocky end up?', options: ['Dubai', 'The Indian Ocean', 'Bombay'], answer: 'The Indian Ocean', why: 'He sinks with his gold.', source: 3, quote: 'He later sinks into the Indian Ocean with his gold.' },
        { question: 'Who does Rocky kill in Parliament?', options: ['Adheera', 'Ramika Sen', 'Andrews'], answer: 'Guru Pandian', why: '', source: 3, quote: 'Rocky storms the Parliament of India and kills Guru Pandian.' },
        { question: 'Made-up', options: ['A', 'B', 'C'], answer: 'B', why: '', source: 3, quote: 'Rocky flies to Dubai on a private jet in 1979.' },
      ],
    }, [...src, plot])!;
    expect(r.insights).toEqual([]); // a plot sentence is not an insight
    expect(r.quiz.map(q => q.answer)).toEqual(['The Indian Ocean']);
    expect(r.dropped).toBe(3);
  });

  it('lets analysis lenses read the plot, labels them analysis, and needs two options for a poll', () => {
    const plot: IntelSource = { n: 3, outlet: 'Wikipedia (plot)', url: 'w', kind: 'plot', text: 'Rocky storms the Parliament of India and kills Guru Pandian. He later sinks into the Indian Ocean with his gold.' };
    const r = readIntel({
      insights: [
        { kind: 'openq', title: 'Is Rocky really gone?', text: 'The film never shows a body — did Rocky really die?', source: 3, quote: 'He later sinks into the Indian Ocean with his gold.' },
        { kind: 'poll', title: 'Hero or villain?', text: 'Rocky storms Parliament — hero or villain?', source: 3, quote: 'Rocky storms the Parliament of India and kills Guru Pandian.', options: ['Hero', 'Villain'] },
        { kind: 'poll', title: 'One option only', text: 'x x x', source: 3, quote: 'Rocky storms the Parliament of India and kills Guru Pandian.', options: ['Hero'] },
        { kind: 'vision', title: 'From the plot', text: 'Neel wanted Rocky to sink.', source: 3, quote: 'He later sinks into the Indian Ocean with his gold.' },
        { kind: 'nonsense', title: 'Unknown lens', text: 'x', source: 3, quote: 'He later sinks into the Indian Ocean with his gold.' },
      ],
    }, [...src, plot])!;
    expect(r.insights.map(i => [i.kind, i.group, i.basis])).toEqual([['openq', 'discoveries', 'analysis'], ['poll', 'audience', 'analysis']]);
    expect(r.insights[1].options).toEqual(['Hero', 'Villain']);
    expect(r.dropped).toBe(3);
  });

  it('keeps a framework term only from the library, and never lets the plot or a viewer state a "fact"', () => {
    const plot: IntelSource = { n: 3, outlet: 'Wikipedia (plot)', url: 'w', kind: 'plot', text: 'Rocky storms the Parliament of India and kills Guru Pandian. He later sinks into the Indian Ocean with his gold.' };
    const r = readIntel({
      insights: [
        { kind: 'arc', basis: 'fact', term: 'tragic arc', title: 'A tragic arc', text: 'Rocky ends sinking with the gold he lived for.', source: 3, quote: 'He later sinks into the Indian Ocean with his gold.' },
        { kind: 'psychology', basis: 'fact', term: 'Quantum Ego Matrix', title: 'Quiet anger', text: 'One viewer saw his calm as his scariest weapon.', source: 2, quote: 'I noticed that Rocky never once raises his voice when he is truly angry' },
        { kind: 'performance', basis: 'fact', term: 'Close-up', title: 'Stillness', text: 'Yash plays him with a stillness that makes the violence louder.', source: 1, quote: 'Yash plays him with a stillness that makes the violence louder.' },
        { kind: 'performance', basis: 'fact', title: 'From the plot', text: 'x', source: 3, quote: 'He later sinks into the Indian Ocean with his gold.' },
      ],
    }, [...src, plot])!;
    expect(r.insights.map(i => [i.kind, i.basis, i.term])).toEqual([['arc', 'analysis', 'Tragic Arc'], ['psychology', 'analysis', null], ['performance', 'fact', 'Close-up']]);
    expect(r.dropped).toBe(1);
  });
});
