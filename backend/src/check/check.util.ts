import { detectDate, normalizePlatform } from '../ott/ott-text.util';

/**
 * "Check" on an OTT / Cinema card: is it really out, right now? Pure rules, no network.
 * Green is given on proof only; whatever is missing or can't be read makes it "not confirmed", never the other way round.
 */
export type Verdict = 'OUT' | 'COMING' | 'UNSURE' | 'WRONG';

export interface Listing { platform: string; how: 'stream' | 'free' | 'rent' | 'buy' | 'cinema'; url: string | null; since: string | null; audio: string[] }
/** what the platform's own page says */
export interface Page { platform: string; url: string; playable: boolean | null; from: string | null; says: string }
export interface Item { source: string; text: string; url: string | null; at: string }

export interface Facts {
  domain: 'ott' | 'cinema';
  title: string;
  today: string;
  now: string;
  platform: string | null;
  /** the date on the card, YYYY-MM-DD */
  date: string | null;
  laterSeason: boolean;
  /** the card is about a dubbed version: its language code */
  dub?: string | null;
  /** null = the India listings couldn't be read */
  listings: Listing[] | null;
  pages: Page[];
  /** the platform's (cinema: the makers') OWN channel announced this date: that is what counts as confirmed */
  dateBacked: string | null;
  /** others agree on the date (news, TMDB…), nothing official */
  agreed?: string | null;
  /** when the platform last said it: reports of a delay from before that are settled */
  saidAt?: string | null;
  news: Item[] | null;
  /** the platform's own recent videos about it */
  official: Item[];
  comments: Item[];
}
export interface Finding { ok: boolean | null; text: string; url?: string | null }
export interface Result { verdict: Verdict; headline: string; why: string; findings: Finding[]; date: string | null }

export const DELAY = /\b(postpone[ds]?|postponement|delay(?:ed|s)?|deferred|pushed(?: back)?|put on hold|stalled|new release date|gets? a new date|release (?:date )?(?:changed|shifted)|removed from|taken down|pulled from|won['’]t (?:release|stream|premiere)|not (?:releasing|streaming) (?:on|today|this))\b/i;
export const NOW_OUT = /\b(now streaming|streaming now|is streaming on|now available|out now|now on (?:netflix|prime|zee|sony|jio|aha|sun|manorama|hoichoi)|now live on|finally streaming)\b/i;
const GUESS = /\b(prediction|predicted|advance booking|advance sales|pre-?release|closing collections?|final collections?|wraps up)\b/i;
const IN_CINEMAS = /\b(box office|collections?|review|day \d+|first day|opening day|in (?:cinemas|theatres|theaters) now|running successfully|housefull|audience (?:response|reaction)|twitter review)\b/i;
const CANT_FIND = /\b(not (?:available|showing|there|streaming|released|uploaded)|can'?t find|cannot find|where is (?:it|the movie|this)|when (?:will|is) .{0,30}(?:release|come|coming|stream|upload)|postponed)\b/i;
const SAW_IT = /\b(?:watched|watching|just (?:saw|finished|watched)|saw it|seen it)\b.{0,40}\b(?:netflix|prime|zee ?5?|sony ?liv|hotstar|aha|sun ?nxt|manorama|hoichoi|ott)\b/i;

const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC', ...(Math.abs(Date.parse(d) - Date.now()) > 200 * 86400000 ? { year: 'numeric' as const } : {}) });
/** "today" · "tomorrow" · "Fri, 25 Dec" */
const dayWord = (d: string, today: string) => {
  const n = days(today, d);
  const full = new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  return n === 0 ? 'today' : n === 1 ? `tomorrow, ${full}` : full;
};
const clock = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
export const istDay = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
const days = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

const words = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/['’‘]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
/** words a headline puts before a title without being part of it */
const BEFORE = /^(watch|film|movie|movies|series|show|ott|is|in|on|of|to|the|and|for|with|when|where|why|how|as|at|after|before|review|starrer|starring|update|exclusive|malayalam|tamil|telugu|hindi|kannada|bengali|marathi|punjabi|thriller|drama|comedy|makers|team|director|actor|actress|new|latest|now|streaming|trailer|vs|or|amid|from|by)$/i;
/** Is this headline about this title? "Project Hail Mary" is not "Hail Mary"; a one-word title needs a second sign (platform, cast). */
export function about(text: string, title: string, hints: string[]): boolean {
  const t = words(title);
  if (t.length < 2) return false;
  const w = ` ${words(text)} `;
  const at = w.indexOf(` ${t} `);
  if (at < 0) return false;
  // the word right before it, as written: a capitalised one that isn't a usual lead-in belongs to a longer name
  const re = new RegExp(`(\\S+)\\s+["'‘“]?${title.split(/\s+/).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+')}`, 'i');
  const before = text.match(re)?.[1];
  if (before && /^[A-Z][A-Za-z]*$/.test(before) && !BEFORE.test(before) && !hints.some(h => words(h).split(' ').includes(words(before)))) return false;
  const single = !t.includes(' ');
  return !single || new RegExp(`["'‘“]${title.trim()}["'’”]`, 'i').test(text) || hints.some(h => words(h).length > 2 && w.includes(` ${words(h)} `));
}

/** Is it THIS title that was delayed? Not its trailer, and not another film that made way for it. */
export function delayed(headline: string, title: string): boolean {
  // "the much-delayed film is finally out" is old news, not a new delay
  const text = headline.replace(/\b(?:much|long|oft|repeatedly)[- ](?:delayed|postponed)\b/gi, '').replace(/\bafter (?:\w+ ){0,3}(?:delays?|postponements?)\b/gi, '').replace(/\b(?:hours?|minutes?|mins?|hrs?)[- ](?:long )?delay(?:ed|s)?\b/gi, '');
  const w = words(text);
  const m = DELAY.exec(text);
  if (!m) return false;
  if (/\b(trailer|teaser|songs?|audio launch|first look|promo|glimpse|event)(\s+\S+){0,3}\s*$/i.test(text.slice(0, m.index))) return false;
  const t = words(title);
  const before = ` ${words(text.slice(0, m.index))} `.includes(` ${t} `);
  return before || !new RegExp(`\\b(clash(?:es|ing)? with|versus|vs|against|due to|because of|to avoid|avoids|make way for|makes way for)( \\S+){0,3} ${t}\\b`).test(w);
}

/** What a platform's public page states. Only platforms that state it are believed; others return playable: null. */
export function readPage(platform: string, url: string, html: string): Page {
  const none: Page = { platform, url, playable: null, from: null, says: `${platform}'s page doesn't say publicly whether it plays yet` };
  if (platform === 'Netflix') {
    const av = html.match(/"isAvailable":(true|false)/)?.[1];
    // the last one is the title itself (an earlier one is its trailer page)
    const from = [...html.matchAll(/"availabilityStartTime":"([^"]+)"/g)].map(m => m[1]).pop() || null;
    if (!av) return none;
    return { platform, url, playable: av === 'true', from, says: av === 'true' ? `Netflix India's own page: available${from ? ` since ${clock(from)}` : ''}` : `Netflix India's own page: NOT available yet${from ? `, starts ${clock(from)}` : ''}` };
  }
  if (platform === 'Aha') {
    const from = html.match(/"availabilityStarts":\s*"([^"]+)"/)?.[1] || null;
    return from ? { platform, url, playable: Date.parse(from) <= Date.now(), from, says: `Aha's own page: available from ${day(istDay(from))}` } : none;
  }
  if (platform === 'Prime Video') {
    const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    if (/currently unavailable|isn['’]t available/i.test(text)) return { platform, url, playable: false, from: null, says: 'Prime Video India\'s own page: not available now' };
    if (/watch with (?:a )?prime(?: membership)?|included with prime|watch (?:for )?free with ads/i.test(text) && !/coming soon to prime|available (?:from|on) \w+ \d/i.test(text)) return { platform, url, playable: true, from: null, says: 'Prime Video India\'s own page offers it to watch with Prime' };
    return none;
  }
  return none;
}

const HOW: Record<string, Listing['how']> = { FLATRATE: 'stream', FLATRATE_AND_BUY: 'stream', FREE: 'free', ADS: 'free', RENT: 'rent', BUY: 'buy', CINEMA: 'cinema' };
/** India listings → one line per platform and way to watch */
export function listingsOf(offers: any[]): Listing[] {
  const out: Listing[] = [];
  for (const o of offers || []) {
    const how = HOW[o?.monetizationType];
    const raw = o?.package?.clearName;
    if (!how || !raw) continue;
    const platform = how === 'cinema' ? String(raw).trim() : normalizePlatform(raw)!;
    const old = out.find(x => x.platform === platform && x.how === how);
    const since = /^\d{4}-\d{2}-\d{2}/.test(o.dateCreated || '') ? o.dateCreated.slice(0, 10) : null;
    if (old) { if (since && (!old.since || since < old.since)) old.since = since; continue; }
    out.push({ platform, how, url: o.standardWebURL || null, since, audio: Array.isArray(o.audioLanguages) ? o.audioLanguages : [] });
  }
  return out;
}

export function judge(f: Facts): Result {
  if (f.domain !== 'ott') return judgeCinema(f);
  const r = judgeOtt(f);
  if (r.verdict !== 'OUT') return r;
  // it plays, but it was there long before the card's date: an old title (or a namesake), not a new arrival
  const page = f.pages.find(p => p.from && (!f.platform || p.platform === f.platform));
  const since = page ? istDay(page.from!) : (f.listings || []).find(l => l.how !== 'cinema' && (!f.platform || l.platform === f.platform))?.since;
  if (!f.dub && f.date && since && days(since, f.date) > 60) return { ...r, verdict: 'UNSURE', headline: `It plays, but it has been there since ${day(since)}`, why: `Your card says ${day(f.date)}. It isn't a new arrival, or it is another film with the same name. Don't post it as “new” before you look.` };
  if (!f.dub) return r;
  // the film being there doesn't mean this dub is
  const audio = (f.listings || []).filter(l => !f.platform || l.platform === f.platform).flatMap(l => l.audio);
  return audio.includes(f.dub) ? r : { ...r, verdict: 'UNSURE', headline: 'The film is out, but this dub isn’t proven', why: 'The listing doesn’t name this audio language. Open the app and look at the audio list.' };
}

function talk(f: Facts, from: string | null) {
  const news = f.news || [];
  const delay = news.filter(n => delayed(n.text, f.title) && !(f.saidAt && n.at < f.saidAt) && days(istDay(n.at), f.today) <= 14 && !(f.date && detectDate(n.text, new Date(n.at)) === f.date));
  const after = (i: Item) => !from || istDay(i.at) >= from;
  const out = [...f.official, ...news].filter(i => NOW_OUT.test(i.text) && after(i) && !DELAY.test(i.text));
  const cant = f.comments.filter(c => after(c) && CANT_FIND.test(c.text));
  const saw = f.comments.filter(c => after(c) && SAW_IT.test(c.text) && !CANT_FIND.test(c.text));
  return { delay, out, cant, saw };
}

function judgeOtt(f: Facts): Result {
  const findings: Finding[] = [];
  const P = f.platform;
  const on = (f.listings || []).filter(l => l.how === 'stream' || l.how === 'free');
  const mine = P ? on.find(l => l.platform === P) : on[0];
  const paid = (f.listings || []).filter(l => l.how === 'rent' || l.how === 'buy');
  // a film can be on two platforms: another one's page only counts when the card's own isn't listed
  const page = f.pages.find(p => p.playable !== null && (!P || p.platform === P)) || (P && mine ? undefined : f.pages.find(p => p.playable !== null));
  const where = mine?.platform || page?.platform || P;
  const { delay, out, cant, saw } = talk(f, f.date && f.date <= f.today ? f.date : null);

  for (const p of f.pages) findings.push({ ok: p.playable, text: p.says, url: p.url });
  if (f.listings === null) findings.push({ ok: null, text: 'India streaming listings (JustWatch) could not be read just now' });
  else if (on.length) for (const l of on) findings.push({ ok: !P || l.platform === P ? true : null, text: `Listed in India on ${l.platform}${l.since ? ` since ${day(l.since)}` : ''}${l.audio.length ? ` · audio: ${l.audio.join(', ')}` : ''}`, url: l.url });
  else findings.push({ ok: false, text: 'Not in the India streaming listings yet' });
  if (paid.length && !mine) findings.push({ ok: false, text: `Only to rent or buy: ${[...new Set(paid.map(l => l.platform))].join(', ')}`, url: paid[0].url });
  if (f.dateBacked) findings.push({ ok: true, text: f.dateBacked });
  else if (f.agreed) findings.push({ ok: null, text: `${f.agreed} Nothing official yet.` });
  for (const n of delay.slice(0, 3)) findings.push({ ok: false, text: `${n.source}, ${day(istDay(n.at))}: ${n.text}`, url: n.url });
  for (const n of out.slice(0, 3)) findings.push({ ok: true, text: `${n.source}, ${day(istDay(n.at))}: ${n.text}`, url: n.url });
  if (f.news === null) findings.push({ ok: null, text: 'Latest news could not be read just now' });
  else if (!delay.length) findings.push(f.news.length ? { ok: true, text: `No delay or change in the latest news (${f.news.length} recent ${f.news.length === 1 ? 'headline' : 'headlines'} about it)` } : { ok: null, text: 'No recent news about it at all, so a late change could go unnoticed' });
  if (saw.length) findings.push({ ok: true, text: `Viewers say they watched it (${saw.length}): “${saw[0].text.slice(0, 90)}”`, url: saw[0].url });
  if (cant.length) findings.push({ ok: false, text: `Viewers asking where it is (${cant.length}): “${cant[0].text.slice(0, 90)}”`, url: cant[0].url });

  const done = (verdict: Verdict, headline: string, why: string, date = f.date): Result => ({ verdict, headline, why, findings, date });
  const pageDay = page?.from ? istDay(page.from) : null;

  // 1) the platform's own page is the last word — for the title itself; a new season can't be told from an old one there
  if (page && !f.laterSeason) {
    if (P && page.platform !== P) return done('WRONG', `It's on ${page.platform}, not ${P}`, `${page.says}. Your card says ${P}.`);
    if (page.playable === false) {
      const start = page.from && page.from > f.now ? page.from : null;
      if (!start) return done('WRONG', `Not available on ${page.platform} now`, page.says + '.');
      if (f.date && pageDay !== f.date) return done('WRONG', `The date is ${day(pageDay!)}, not ${day(f.date)}`, page.says + '.', pageDay);
      return done('COMING', `Officially ${dayWord(pageDay!, f.today)} on ${page.platform}, from ${clock(start).split(', ').pop()}`, `${page.platform}'s own page gives this start time. Post it as “releasing ${dayWord(pageDay!, f.today)}”.`, pageDay);
    }
    if (f.date && f.date > f.today && f.dateBacked && !delay.length) return done('COMING', `Officially announced: ${dayWord(f.date, f.today)}, on ${page.platform}`, `${page.platform} announced this day itself. Part of it already plays there, so say what is new (like new episodes).`);
    if (f.date && f.date > f.today) return done('UNSURE', `Already on ${page.platform}, but your card says ${day(f.date)}`, `${page.says}. Check the date before you post (a series may add episodes on ${day(f.date)}).`, pageDay);
    if (delay.length && !mine && pageDay !== f.date) return done('UNSURE', 'Mixed signs', `${page.platform}'s page offers it, but there is recent news of a delay.`);
    return done('OUT', `Confirmed — streaming now on ${page.platform}`, `${page.says}.`, pageDay || f.date);
  }

  // 2) still to come
  if (f.date && f.date > f.today) {
    if (delay.length) return done('UNSURE', 'There is news of a delay or change', 'Read it below before you post.');
    if (f.news === null) return done('UNSURE', 'Could not check the latest news', 'Try again in a minute.');
    if (f.dateBacked) return done('COMING', `Officially announced: ${dayWord(f.date, f.today)}${where ? `, on ${where}` : ''}`, `${where || 'The platform'} announced it itself and nothing says it moved. You can post it as “releasing ${dayWord(f.date, f.today)}”.`);
    return done('UNSURE', `${day(f.date)} is not officially announced`, f.agreed ? `Others say this date, but ${where || 'the platform'} hasn't announced it where I can see.` : 'No official word, and fewer than two independent sources for this date.');
  }

  // the platform announced this very day and nothing says otherwise: good to post while the listings catch up
  const late0 = f.date ? days(f.date, f.today) : null;
  const official = (): Result | null => (f.dateBacked && late0 !== null && late0 <= 2 && !delay.length && f.news !== null && !(cant.length > saw.length && cant.length >= 2)
    ? done('COMING', `Officially announced: ${late0 === 0 ? 'out today' : `out since ${day(f.date!)}`}${where ? `, on ${where}` : ''}`, `${where || 'The platform'} announced this day itself and nothing says it moved. India's listings don't prove yet that it plays${mine ? '' : ' (they often come later)'}.`)
    : null);

  // 3) should be out: a listing alone is not proof (platforms list films days before they start)
  if (!mine && official()) return official()!;
  if (f.listings === null) return done('UNSURE', 'Could not read the India listings', 'Try again in a minute, or open the platform app.');
  if (!mine && on.length) return done('WRONG', `Streaming on ${on.map(l => l.platform).join(', ')}, not ${P}`, 'Change the platform before you post.');
  if (!mine && paid.length) return done('UNSURE', 'Only to rent or buy, not in a subscription', 'If you post it, say it is on rent.');
  if (!mine) {
    const late = f.date && days(f.date, f.today) >= 1;
    return done('UNSURE', `Not found streaming in India${late ? `, though ${day(f.date!)} has passed` : ' yet'}`, out.length ? `The news says it is out, but no listing shows it. Open the ${P || 'platform'} app to be sure.` : `Nothing proves it is out. Open the ${P || 'platform'} app to be sure.`);
  }
  if (delay.length) return done('UNSURE', 'There is news of a delay or change', 'It is listed, but read the news below before you post.');
  if (f.news === null) return done('UNSURE', 'Listed, but the latest news could not be read', 'Try again in a minute.');
  if (f.laterSeason && official()) return official()!;
  if (f.laterSeason) return done('UNSURE', 'The show is there, but the new season can’t be proven', `Open ${mine.platform} and see that this season plays.`);
  if (cant.length > saw.length && cant.length >= 2) return done('UNSURE', 'Listed, but viewers say they can’t find it', `Open the ${mine.platform} app to be sure.`);
  // listed on or after the announced day and still there some days later, or fresh word that it plays
  const settled = mine.since ? days(mine.since, f.today) >= (f.date ? 3 : 10) && (!f.date || days(f.date, f.today) >= 3) : false;
  if (out.length || saw.length >= 2 || settled) {
    const proof = out.length ? `${out[0].source} says it is out` : settled ? `it has been listed for ${days(mine.since!, f.today)} days with no change` : `${saw.length} viewers say they watched it`;
    return done('OUT', `Confirmed — streaming now on ${mine.platform}`, `Listed in India, ${proof}, and there is no news of a delay.`, f.date || null);
  }
  if (official()) return official()!;
  return done('UNSURE', `Listed on ${mine.platform}, but nothing proves it plays yet`, `${mine.platform} lists films before they start. Open the app: if it plays, you can post.`);
}

function judgeCinema(f: Facts): Result {
  const findings: Finding[] = [];
  const tickets = (f.listings || []).filter(l => l.how === 'cinema');
  const online = (f.listings || []).filter(l => l.how === 'stream' || l.how === 'free');
  const news = f.news || [];
  const { delay } = talk(f, null);
  const age = f.date ? days(f.date, f.today) : null;
  // word from the release day on (an older film: from the last week, it may be gone since): box office, reviews, audience reaction
  const running = news.filter(n => IN_CINEMAS.test(n.text) && f.date && istDay(n.at) >= f.date && (age! <= 14 || days(istDay(n.at), f.today) <= 7) && !GUESS.test(n.text) && !delay.includes(n));

  if (f.listings === null) findings.push({ ok: null, text: 'Ticket listings could not be read just now' });
  else if (tickets.length) for (const l of tickets.slice(0, 4)) findings.push({ ok: true, text: `Tickets listed on ${l.platform}${l.since ? ` since ${day(l.since)}` : ''}`, url: l.url });
  else findings.push({ ok: false, text: 'No tickets listed (BookMyShow, District, TicketNew…)' });
  if (f.dateBacked) findings.push({ ok: true, text: f.dateBacked });
  else if (f.agreed) findings.push({ ok: null, text: `${f.agreed} Nothing official yet.` });
  for (const n of delay.slice(0, 3)) findings.push({ ok: false, text: `${n.source}, ${day(istDay(n.at))}: ${n.text}`, url: n.url });
  for (const n of running.slice(0, 3)) findings.push({ ok: true, text: `${n.source}, ${day(istDay(n.at))}: ${n.text}`, url: n.url });
  if (f.news === null) findings.push({ ok: null, text: 'Latest news could not be read just now' });
  else if (!delay.length) findings.push(f.news.length ? { ok: true, text: `No postponement in the latest news (${news.length} recent ${news.length === 1 ? 'headline' : 'headlines'} about it)` } : { ok: null, text: 'No recent news about it at all, so a late change could go unnoticed' });
  for (const l of online) findings.push({ ok: null, text: `Listed on ${l.platform}${l.since ? ` since ${day(l.since)}` : ''}`, url: l.url });

  const done = (verdict: Verdict, headline: string, why: string): Result => ({ verdict, headline, why, findings, date: f.date });
  if (!f.date) return done('UNSURE', 'No release date known', 'Nothing announces a cinema date for it yet.');
  if (f.news === null) return done('UNSURE', 'Could not check the latest news', 'Try again in a minute.');
  if (age! < 0) {
    if (delay.length) return done('UNSURE', 'There is news of a postponement or change', 'Read it below before you post.');
    if (!f.dateBacked) return done('UNSURE', `${day(f.date)} is not officially announced`, f.agreed ? 'Others say this date, but I found no word from the makers.' : 'No official word, and fewer than two independent sources for this date.');
    return done('COMING', `Officially announced: ${dayWord(f.date, f.today)}, in cinemas`, `The makers announced it and nothing says it moved.${tickets.length ? ' Tickets are already listed.' : age! >= -2 ? ' No tickets are listed yet, so look at BookMyShow too.' : ''}`);
  }
  // platforms list films days before they start: only a listing that has stood a while means it is streaming
  const streams = online.find(l => l.since && days(l.since, f.today) >= 10);
  if (streams && age! >= 14) return done('WRONG', `Already streaming on ${streams.platform}`, 'Post it as an OTT title instead of “in cinemas”.');
  if (online.length && age! >= 14) return done('UNSURE', `It may be moving to ${online[0].platform}`, `${online[0].platform} already lists it${online[0].since ? ` (since ${day(online[0].since)})` : ''}. Look at the app and at today's shows before you post.`);
  if (age! > 42 || (age! > 10 && !running.length)) return done('UNSURE', 'Released, but it may have left cinemas', `It came out on ${day(f.date)}. Old ticket pages stay online, so look at today's shows on BookMyShow.`);
  if (delay.length && !running.length) return done('UNSURE', 'There is news of a postponement or change', 'Read it below before you post.');
  if (tickets.length && running.length) return done('OUT', 'Confirmed — in cinemas now', `Tickets are listed and ${running[0].source} reports on it since the release.`);
  if (age === 0 && f.dateBacked && !delay.length) return done('COMING', 'Officially announced: in cinemas today', `The makers announced this day and nothing says it moved.${tickets.length ? ' Tickets are listed.' : ' No tickets found, so look at BookMyShow too.'}`);
  return done('UNSURE', running.length ? 'Reported as released, but no tickets found' : 'Nothing proves it is running yet', 'Look at today\'s shows on BookMyShow before you post.');
}
