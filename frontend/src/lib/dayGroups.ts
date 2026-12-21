import type { DayFilm, DayPerson } from './onthisday';

/** Several people or films of one day in one post (a carousel / Reel), made from what you filtered. */
export interface DayGroup {
  type: 'group';
  event: 'birth' | 'death' | 'film';
  /** what makes this group, e.g. "same-year", for its key */
  id: string;
  kicker: string;
  heading: string;
  sub: string;
  films: DayFilm[];
  people: DayPerson[];
}
const MAX = 10;
const roleOf = (p: DayPerson, re: RegExp) => p.occupations.some(o => re.test(o));

/** The ready-made posts for the list on screen: the whole list, then sharper angles when there's enough to choose from. */
export function groupIdeas(tab: 'birthdays' | 'remembering' | 'films', films: DayFilm[], people: DayPerson[], label: string, dayLabel: string): DayGroup[] {
  const lang = label && label !== 'All' ? `${label} ` : '';
  const out: DayGroup[] = [];
  const add = (g: Omit<DayGroup, 'type'>) => { if (g.films.length + g.people.length >= 2 && !out.some(x => x.films.map(f => f.id).join() === g.films.map(f => f.id).join() && x.people.map(p => p.wikidataId).join() === g.people.map(p => p.wikidataId).join())) out.push({ type: 'group', ...g }); };
  if (tab === 'films') {
    const all = films.slice(0, MAX);
    const kind = (l: DayFilm[]) => (l.every(f => f.kind === 'tv') ? 'series' : l.some(f => f.kind === 'tv') ? 'titles' : 'films');
    add({ event: 'film', id: 'all', kicker: 'ON THIS DAY', heading: `${all.length} ${lang}${kind(all)} released on ${dayLabel}`, sub: 'Which one is your favourite?', films: all, people: [] });
    // the same year, the same day: a clash worth a post
    const byYear = new Map<number, DayFilm[]>();
    for (const f of films) if (f.year) byYear.set(f.year, [...(byYear.get(f.year) || []), f]);
    for (const [y, l] of [...byYear].filter(([, l]) => l.length >= 2).sort((a, b) => b[1].length - a[1].length).slice(0, 2)) {
      const years = l[0].years;
      add({ event: 'film', id: `year-${y}`, kicker: years ? `${years} YEARS AGO TODAY` : 'ON THIS DAY', heading: `${dayLabel} ${y}: ${l.length} ${lang}${kind(l)} on one day`, sub: 'The clash we still talk about', films: l.slice(0, MAX), people: [] });
    }
    const big = films.filter(f => f.milestone);
    if (big.length && big.length < films.length) add({ event: 'film', id: 'milestones', kicker: 'MILESTONE ANNIVERSARIES', heading: `${big.length} ${lang}${kind(big)} hit a milestone today`, sub: big.map(f => `${f.years} years`).filter((x, i, a) => a.indexOf(x) === i).join(' · '), films: big.slice(0, MAX), people: [] });
    if (films.length > 5) {
      add({ event: 'film', id: 'top', kicker: 'ON THIS DAY', heading: `Top rated ${lang}${kind(films)} released on ${dayLabel}`, sub: 'The best-rated of the day', films: [...films].filter(f => f.score).sort((a, b) => (b.score || 0) - (a.score || 0)).slice(0, 5), people: [] });
      add({ event: 'film', id: 'oldest', kicker: 'THROWBACK', heading: `Old is gold: ${lang}${kind(films)} from ${dayLabel} long ago`, sub: 'How many have you seen?', films: [...films].filter(f => f.year).sort((a, b) => (a.year || 0) - (b.year || 0)).slice(0, 5), people: [] });
    }
    return out;
  }
  const event = tab === 'birthdays' ? 'birth' : 'death';
  const top = [...people].sort((a, b) => b.sitelinks - a.sitelinks);
  const word = tab === 'birthdays' ? 'born today' : 'we remember today';
  add({ event, id: 'all', kicker: tab === 'birthdays' ? 'BORN ON THIS DAY' : 'REMEMBERING', heading: `${Math.min(MAX, top.length)} ${lang}${tab === 'birthdays' ? 'stars born on' : 'legends we lost on'} ${dayLabel}`, sub: tab === 'birthdays' ? 'Wish them in the comments' : 'Their work lives on', films: [], people: top.slice(0, MAX) });
  const groups: Array<[string, string, RegExp]> = [['actors', 'Actors', /actor|actress/i], ['directors', 'Directors', /director|filmmaker/i], ['music', 'Music makers', /composer|singer|musician|lyricist/i]];
  for (const [id, name, re] of groups) {
    const l = top.filter(p => roleOf(p, re));
    if (l.length >= 2 && l.length < top.length) add({ event, id, kicker: tab === 'birthdays' ? 'BORN ON THIS DAY' : 'REMEMBERING', heading: `${lang}${name.toLowerCase()} ${word}`.replace(/^./, c => c.toUpperCase()), sub: name, films: [], people: l.slice(0, MAX) });
  }
  if (tab === 'birthdays') {
    const late = top.filter(p => p.death);
    if (late.length >= 2 && late.length < top.length) add({ event, id: 'late', kicker: 'BIRTH ANNIVERSARY', heading: `${lang}legends born on ${dayLabel}`.replace(/^./, c => c.toUpperCase()), sub: 'Gone, never forgotten', films: [], people: late.slice(0, MAX) });
  }
  return out;
}
