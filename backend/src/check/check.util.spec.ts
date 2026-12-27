import { Facts, about, delayed, judge, readPage } from './check.util';
import { detectDate } from '../ott/ott-text.util';
import { videoMatchesTitle, videoSegments } from '../ott/official-youtube.collector';

const base: Facts = { domain: 'ott', title: 'Tony', today: '2026-12-24', now: '2026-12-24T08:00:00.000Z', platform: 'Netflix', date: '2026-12-24', laterSeason: false, listings: [], pages: [], dateBacked: null, news: [], official: [], comments: [] };
const on = (platform: string, since: string, audio: string[] = []) => ({ platform, how: 'stream' as const, url: 'https://x', since, audio });
const says = (text: string, at = '2026-12-24T05:00:00.000Z') => ({ source: 'Paper', text, url: null, at });
const page = (playable: boolean, from: string) => ({ platform: 'Netflix', url: 'https://x', playable, from, says: 'page' });
const v = (f: Partial<Facts>) => judge({ ...base, ...f });

describe('check: OTT', () => {
  it('the platform page that plays it is proof', () => expect(v({ pages: [page(true, '2026-12-23T18:30:00.000Z')] }).verdict).toBe('OUT'));
  it('listed early but starting tomorrow is not out', () => {
    const r = v({ date: '2026-12-25', listings: [on('Netflix', '2026-12-18')], pages: [page(false, '2026-12-24T18:30:00.000Z')] });
    expect(r.verdict).toBe('COMING');
  });
  it('the page has another date than the card', () => expect(v({ date: '2026-12-25', pages: [page(false, '2027-01-06T08:00:00.000Z')] })).toMatchObject({ verdict: 'WRONG', date: '2027-01-06' }));
  it('due today, listed nowhere: only the official word confirms it', () => {
    expect(v({ platform: 'ZEE5', agreed: '2 sources agree.', news: [says('Tony now streaming on ZEE5')] }).verdict).toBe('UNSURE');
    expect(v({ platform: 'ZEE5', dateBacked: 'official' })).toMatchObject({ verdict: 'COMING', headline: 'Officially announced: out today, on ZEE5' });
    expect(v({ platform: 'ZEE5', dateBacked: 'official', news: [says('Tony OTT release postponed')] }).verdict).toBe('UNSURE');
    expect(v({ platform: 'ZEE5', dateBacked: 'official', date: '2026-12-15' }).verdict).toBe('UNSURE');
  });
  it('tomorrow: official yes, others agreeing no', () => {
    expect(v({ date: '2026-12-25', dateBacked: 'official' }).headline).toBe('Officially announced: tomorrow, Fri, 25 Dec, on Netflix');
    expect(v({ date: '2026-12-25', agreed: '2 sources agree.' }).verdict).toBe('UNSURE');
  });
  it('a listing alone is not proof', () => expect(v({ platform: 'ZEE5', listings: [on('ZEE5', '2026-12-22')] }).verdict).toBe('UNSURE'));
  it('listed and reported as out', () => expect(v({ platform: 'ZEE5', listings: [on('ZEE5', '2026-12-24')], news: [says('Tony now streaming on ZEE5')] }).verdict).toBe('OUT'));
  it('listed for days after its date', () => expect(v({ platform: 'ZEE5', date: '2026-12-10', listings: [on('ZEE5', '2026-12-10')] }).verdict).toBe('OUT'));
  it('a delay in the news stops a green light', () => {
    expect(v({ platform: 'ZEE5', date: '2026-12-10', listings: [on('ZEE5', '2026-12-10')], news: [says('Tony OTT release postponed')] }).verdict).toBe('UNSURE');
    expect(v({ date: '2026-12-31', dateBacked: 'official', news: [says('Tony OTT release postponed')] }).verdict).toBe('UNSURE');
  });
  it('a delay from before the announcement is settled, and the page playing on the day is proof', () => {
    const old = says('Tony gets a new release date', '2026-12-18T05:00:00.000Z');
    expect(v({ date: '2026-12-25', dateBacked: 'official', saidAt: '2026-12-20T05:00:00.000Z', news: [old] }).verdict).toBe('COMING');
    expect(v({ pages: [page(true, '2026-12-24T08:00:00.000Z')], news: [old] }).verdict).toBe('OUT');
  });
  it('another platform', () => expect(v({ listings: [on('ZEE5', '2026-12-24')] }).verdict).toBe('WRONG'));
  it('on two platforms: the card may name either', () =>
    expect(v({ platform: 'Sun NXT', date: '2026-11-26', listings: [on('Prime Video', '2026-12-03'), on('Sun NXT', '2026-11-26')], pages: [{ ...page(true, '2026-12-03T00:00:00.000Z'), platform: 'Prime Video' }] }).verdict).toBe('OUT'));
  it('there for years is not a new arrival', () => expect(v({ platform: 'ZEE5', date: '2026-12-10', listings: [on('ZEE5', '2024-01-01')] }).verdict).toBe('UNSURE'));
  it('a source that could not be read never gives a green light', () => {
    expect(v({ listings: null }).verdict).toBe('UNSURE');
    expect(v({ platform: 'ZEE5', date: '2026-12-10', listings: [on('ZEE5', '2026-12-10')], news: null }).verdict).toBe('UNSURE');
    expect(v({ date: '2026-12-31', dateBacked: 'official', news: null }).verdict).toBe('UNSURE');
  });
  it('a new season is not proven by the old one', () => expect(v({ laterSeason: true, listings: [on('Netflix', '2024-01-01')], pages: [page(true, '2024-01-01T00:00:00.000Z')], date: '2026-12-20' }).verdict).toBe('UNSURE'));
  it('a dub needs its audio listed', () => {
    const f = { platform: 'ZEE5', date: '2026-12-10', dub: 'ta' };
    expect(v({ ...f, listings: [on('ZEE5', '2026-12-10', ['hi'])] }).verdict).toBe('UNSURE');
    expect(v({ ...f, listings: [on('ZEE5', '2026-12-10', ['hi', 'ta'])] }).verdict).toBe('OUT');
  });
});

describe('check: cinema', () => {
  const c = { domain: 'cinema' as const, platform: null };
  const tickets = [{ platform: 'Bookmyshow', how: 'cinema' as const, url: null, since: '2026-12-15', audio: [] }];
  it('tickets and word since release', () => expect(v({ ...c, date: '2026-12-23', listings: tickets, news: [says('Film box office day 1')] }).verdict).toBe('OUT'));
  it('a platform listing it early does not mean it streams', () => {
    const f = { ...c, date: '2026-12-04', news: [says('Tony box office day 20')] };
    expect(v({ ...f, listings: [...tickets, on('ZEE5', '2026-12-22')] }).verdict).toBe('UNSURE');
    expect(v({ ...f, listings: [...tickets, on('ZEE5', '2026-12-05')] }).verdict).toBe('WRONG');
  });
  it('an older film needs word from this week', () => expect(v({ ...c, date: '2026-11-28', listings: tickets, news: [says('Tony box office day 5', '2026-12-03T05:00:00.000Z')] }).verdict).toBe('UNSURE'));
  it('tickets only is not proof', () => expect(v({ ...c, listings: tickets }).verdict).toBe('UNSURE'));
  it('coming with a backed date', () => expect(v({ ...c, date: '2027-01-10', dateBacked: 'official' }).verdict).toBe('COMING'));
  it('tomorrow, announced by the makers', () => {
    expect(v({ ...c, date: '2026-12-25', dateBacked: 'official' }).verdict).toBe('COMING');
    expect(v({ ...c, date: '2026-12-25', agreed: 'TMDB, Wikipedia agree.' }).verdict).toBe('UNSURE');
  });
  it('postponed', () => expect(v({ ...c, date: '2027-01-10', dateBacked: 'official', news: [says('Tony postponed again')] }).verdict).toBe('UNSURE'));
});

describe('about', () => {
  it('keeps longer names out', () => {
    expect(about('Project Hail Mary now streaming on Prime Video', 'Hail Mary', [])).toBe(false);
    expect(about('Watch Hail Mary on Netflix', 'Hail Mary', [])).toBe(true);
  });
  it('a one-word title needs a second sign', () => {
    expect(about('Tony Stark returns in new trailer', 'Tony', ['ZEE5'])).toBe(false);
    expect(about('Tony OTT release: when to watch on ZEE5', 'Tony', ['ZEE5'])).toBe(true);
  });
});

it('a delay counts only when it is this title that moved', () => {
  expect(delayed("Mahakali postponed, will not clash with Ajay Devgn's Golmaal 5", 'Golmaal 5')).toBe(false);
  expect(delayed('Mahakali Postponed: Film Moves To Summer 2027, Avoids Box Office Clash With Golmaal 5', 'Golmaal 5')).toBe(false);
  expect(delayed("Mahakali postponed, will not clash with Golmaal 5", 'Mahakali')).toBe(true);
  expect(delayed('Shah Rukh Khan Reveals Why King Trailer Was Delayed', 'King')).toBe(false);
  expect(delayed("Release of 'Raawadi' postponed; new date awaited", 'Raawadi')).toBe(true);
  expect(delayed("Titanic on OTT: when to watch the much-delayed film", 'Titanic')).toBe(false);
  expect(delayed('Postponed! Raawadi will not arrive this week', 'Raawadi')).toBe(true);
});

it('a postponement to the date already on the card is not a warning', () =>
  expect(v({ date: '2027-01-08', dateBacked: 'official', news: [says('Tony postponed, to stream on January 8, 2027')] }).verdict).toBe('COMING'));

it('reads Netflix: available or starting later', () => {
  const html = (a: boolean, d: string) => `{"isAvailable":${a},"x":{"availabilityStartTime":"2026-11-26T18:30:00.000Z"},"availabilityStartTime":"${d}"}`;
  expect(readPage('Netflix', 'u', html(false, '2026-12-24T18:30:00.000Z'))).toMatchObject({ playable: false, from: '2026-12-24T18:30:00.000Z' });
  expect(readPage('Netflix', 'u', html(true, '2026-12-23T18:30:00.000Z')).playable).toBe(true);
  expect(readPage('ZEE5', 'u', html(true, '2026-12-23T18:30:00.000Z')).playable).toBeNull();
});

it('reads "24-12-2026" and a title behind dots, as ManoramaMAX writes them', () => {
  const at = new Date('2026-12-21T00:00:00Z');
  expect(detectDate('Merikutty Joseph Case | premiering on 24-12-2026', at)).toBe('2026-12-24');
  expect(videoMatchesTitle(videoSegments('Meet Merikutty ...........Merikutty Joseph Case | premiering on 24-12-2026', at), 'Merikutty Joseph Case')).toBe(true);
});
