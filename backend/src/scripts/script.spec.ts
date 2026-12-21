import { plainScript, readScript, readScriptAsk, scriptPrompt } from './script.util';

const ask = readScriptAsk({ topic: 'anniversary', heading: '3 Tamil films turn 8 today', secs: 60, lang: 'tanglish', vibe: 'nostalgia',
  films: [{ title: 'Maari 2', year: 2018, years: 8, cast: [{ name: 'Dhanush', character: 'Maari' }, { name: 'Sai Pallavi', character: 'Araathu Aanandhi' }] }, { title: 'Kanaa', year: 2018, years: 8 }] });

describe('reel scripts', () => {
  it('reads the request safely', () => {
    expect(readScriptAsk({ secs: 45, lang: 'xx', films: [{ title: '' }, { title: 'A' }] })).toMatchObject({ secs: 60, lang: 'tanglish', vibe: 'story', films: [{ title: 'A' }] });
  });
  it('tells the AI the facts, the language and the rules', () => {
    const p = scriptPrompt(ask);
    expect(p).toContain('Dhanush as Maari');
    expect(p).toContain('TANGLISH');
    expect(p).toContain('OPEN LOOP');
    expect(p).toContain('8 years since release');
  });
  it('keeps only characters from the cast lists', () => {
    const s = readScript({ title: 'T', hooks: [{ line: 'Maari 2 ku 8 varusham!', how: 'shock' }], loop: 'q', beats: [1, 2, 3].map(i => ({ at: `${i}s`, say: `line ${i}`, show: 's', text: 't' })),
      characters: [{ film: 'Maari 2', character: 'Aanandhi', actor: 'Sai Pallavi', take: 'Rowdy Baby!' }, { film: 'Kanaa', character: 'Made Up', take: 'x' }, { film: 'Maari 2', character: 'Villain X', take: 'y' }] }, ask, 'm')!;
    expect(s.characters).toEqual([{ film: 'Maari 2', character: 'Araathu Aanandhi', actor: 'Sai Pallavi', take: 'Rowdy Baby!' }]);
    expect(readScript({ hooks: [], beats: [] }, ask, 'm')).toBeNull();
  });
  it('has a script without any AI', () => {
    const s = plainScript(ask);
    expect(s.beats.length).toBeGreaterThanOrEqual(4);
    expect(s.beats[1].say).toContain('8 varusham');
    expect(s.characters[0]).toMatchObject({ character: 'Maari' });
  });
});

describe('character matching', () => {
  it('never moves a take to another actor', () => {
    const a = readScriptAsk({ films: [{ title: 'Kanaa', cast: [{ name: 'Aishwarya Rajesh', character: 'Kousalya Murugesan' }, { name: 'Sathyaraj', character: 'Murugesan' }] }] });
    const s = readScript({ hooks: [{ line: 'h' }], beats: [1, 2, 3].map(i => ({ say: `l${i}` })), characters: [{ film: 'Kanaa', character: 'Murugesan', actor: 'Sathyaraj', take: 'dad' }] }, a, 'm')!;
    expect(s.characters[0]).toMatchObject({ actor: 'Sathyaraj', character: 'Murugesan' });
    const b = readScriptAsk({ films: [{ title: 'Kanaa', cast: [{ name: 'Aishwarya Rajesh', character: 'Kousalya Murugesan' }] }] });
    expect(readScript({ hooks: [{ line: 'h' }], beats: [1, 2, 3].map(i => ({ say: `l${i}` })), characters: [{ film: 'Kanaa', character: 'Murugesan', actor: 'Sathyaraj', take: 'dad' }] }, b, 'm')!.characters).toEqual([]);
  });
});
