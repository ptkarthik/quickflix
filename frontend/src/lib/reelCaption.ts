/**
 * The Reel's caption: related hashtags (from the film's title, genres, language, platform, director — plus
 * discovery tags and your own), the hashtag block, and the app's own phrases in other languages (no AI).
 * No imports: checked on its own.
 */

export interface TagFilm { title: string; year?: string; genres?: string | null; platform?: string | null; kind?: 'ott' | 'cinema' | 'world'; date?: string | null }
/** not out yet (an OTT / cinema date still to come) */
const ahead = (f: TagFilm) => f.kind !== 'world' && !!f.date && f.date.slice(0, 10) > new Date().toISOString().slice(0, 10);
export interface TagGroup { label: string; tags: string[] }

/** Instagram now reportedly allows 5 hashtags a post (it was 30) — more may be cut or refused. */
export const TAG_LIMIT = 5;

export const hashtag = (s: string) => {
  const t = s.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, 'And').split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join('');
  return t ? `#${t}` : '';
};

const GENRE_TAGS: Array<[RegExp, string[]]> = [
  [/horror/i, ['#HorrorMovies', '#HorrorFans', '#ScaryMovies']],
  [/thriller/i, ['#ThrillerMovies', '#Suspense']],
  [/crime/i, ['#CrimeThriller', '#CrimeMovies']],
  [/mystery/i, ['#MysteryMovies']],
  [/action/i, ['#ActionMovies', '#MassMovies']],
  [/adventure/i, ['#AdventureMovies']],
  [/comedy/i, ['#ComedyMovies', '#FeelGoodMovies']],
  [/romance/i, ['#RomanticMovies', '#LoveStory']],
  [/science|sci-fi/i, ['#SciFi', '#SciFiMovies']],
  [/fantasy/i, ['#FantasyMovies']],
  [/drama/i, ['#DramaMovies', '#MustWatchDrama']],
  [/documentary/i, ['#Documentary', '#TrueStory']],
  [/history|biography/i, ['#TrueStory', '#BasedOnATrueStory']],
  [/animation/i, ['#AnimatedMovies', '#Animation']],
  [/family/i, ['#FamilyMovies']],
  [/war/i, ['#WarMovies']],
  [/music/i, ['#MusicalMovies']],
];
const LANG_TAGS: Array<[RegExp, string[]]> = [
  [/\btamil\b/i, ['#TamilMovies', '#Kollywood', '#TamilCinema']],
  [/\bhindi\b/i, ['#Bollywood', '#HindiMovies']],
  [/\btelugu\b/i, ['#Tollywood', '#TeluguMovies']],
  [/\bmalayalam\b/i, ['#MalayalamMovies', '#Mollywood']],
  [/\bkannada\b/i, ['#KannadaMovies', '#Sandalwood']],
  [/\bkorean\b/i, ['#KoreanMovies', '#KDrama']],
  [/\bjapanese\b/i, ['#JapaneseCinema', '#JapaneseMovies']],
  [/\bfrench\b/i, ['#FrenchCinema', '#FrenchFilm']],
  [/\bspanish\b/i, ['#SpanishCinema', '#SpanishMovies']],
  [/\bitalian\b/i, ['#ItalianCinema']],
  [/\bgerman\b/i, ['#GermanCinema']],
  [/\bchinese|mandarin|cantonese\b/i, ['#ChineseCinema']],
  [/\bthai\b/i, ['#ThaiMovies']],
  [/\bturkish\b/i, ['#TurkishSeries', '#TurkishMovies']],
  [/\benglish\b/i, ['#Hollywood', '#HollywoodMovies']],
];
const DISCOVERY = ['#MovieRecommendations', '#HiddenGem', '#MustWatch', '#WhatToWatch', '#MoviesToWatch', '#MovieReview', '#CinemaLovers', '#FilmLovers', '#WeekendWatch', '#MovieReels', '#Reels', '#ReelsIndia'];
const AUDIENCE = ['#TamilMovieReview', '#TamilReview', '#TamilCinemaLovers', '#TamilReels'];

/** Related hashtags, grouped — from the films, what the caption says (language, director), and your handle. */
export function suggestTags(films: TagFilm[], caption: string, handle?: string): TagGroup[] {
  const groups: TagGroup[] = [];
  const add = (label: string, tags: string[]) => {
    const seen = new Set(groups.flatMap(g => g.tags.map(t => t.toLowerCase())));
    const list = [...new Set(tags.filter(t => t && t.length > 2 && t.length <= 40))].filter(t => !seen.has(t.toLowerCase()));
    if (list.length) groups.push({ label, tags: list });
  };
  add('The film', films.slice(0, 6).flatMap(f => [hashtag(f.title), films.length === 1 ? hashtag(`${f.title} movie`) : '']));
  const genres = films.map(f => f.genres || '').join(',');
  add('Genre', GENRE_TAGS.filter(([re]) => re.test(genres)).flatMap(([, t]) => t));
  const langText = caption + ' ' + films.map(f => f.title).join(' ');
  add('Language', LANG_TAGS.filter(([re]) => re.test(langText)).flatMap(([, t]) => t));
  const dir = /director[s]?:\s*([^\n•|]+)/i.exec(caption)?.[1]?.split(/,| & | and /).map(s => hashtag(s.trim())) || [];
  const where = films.flatMap(f => (f.kind === 'cinema' ? (ahead(f) ? ['#ComingSoon', '#InCinemas'] : ['#InCinemas', '#NowShowing']) : f.platform ? [hashtag(f.platform), ahead(f) ? '#ComingSoon' : '#NowStreaming'] : []));
  add('Where & who', [...where, ...dir]);
  // each desk its own discovery tags: theatres, OTT news, or recommendations
  const cinema = films.length > 0 && films.every(f => f.kind === 'cinema');
  const upcoming = films.length > 0 && films.every(ahead);
  const desk = upcoming ? ['#ComingSoon', '#UpcomingMovies', '#MovieUpdates'] : cinema ? ['#NowShowing', '#BoxOffice', '#MovieReview', '#FDFS'] : films.some(f => f.kind === 'ott') ? ['#OTTReleases', '#NewOnOTT', '#WhatToWatch'] : ['#MovieRecommendations', '#HiddenGem'];
  add('Discovery', [...desk, ...DISCOVERY.filter(t => !(cinema || upcoming) || !['#HiddenGem', '#WeekendWatch'].includes(t))]);
  add('Your audience', [...AUDIENCE, ...(handle ? [hashtag(handle.replace(/^@/, ''))] : [])]);
  return groups;
}

/** The best few to start with: the film, its genre, its language, two discovery tags. */
export function defaultTags(groups: TagGroup[]): string[] {
  const first = (label: string) => groups.find(g => g.label === label)?.tags[0];
  const disc = groups.find(g => g.label === 'Discovery')?.tags || ['#MovieRecommendations'];
  return [first('The film'), first('Genre'), first('Language'), disc[0], disc[1]].filter((t): t is string => !!t).slice(0, TAG_LIMIT);
}

const isTagLine = (l: string) => {
  const w = l.trim().split(/\s+/).filter(Boolean);
  return w.length > 0 && w.every(x => /^#[\p{L}\p{N}_]+$/u.test(x));
};
/** The caption's hashtags (from its hashtag-only lines). */
export function tagsIn(caption: string): string[] {
  return [...new Set(caption.split('\n').filter(isTagLine).flatMap(l => l.trim().split(/\s+/)))];
}
/** The caption without its hashtag-only lines (and no trailing blank lines). */
export function withoutTags(caption: string): string {
  return caption.split('\n').filter(l => !isTagLine(l)).join('\n').replace(/\n{3,}/g, '\n\n').trimEnd();
}
/** The caption with your hashtags as one block at the end. */
export function withTags(text: string, tags: string[]): string {
  const body = withoutTags(text);
  return tags.length ? `${body}\n\n${tags.join(' ')}` : body;
}

/* ───────────── the app's own phrases in other languages (no AI) ───────────── */

export const CAPTION_LANGS = [
  { code: 'en', label: 'English' }, { code: 'tanglish', label: 'Tanglish' }, { code: 'ta', label: 'தமிழ் Tamil' }, { code: 'hi', label: 'हिन्दी Hindi' },
  { code: 'te', label: 'తెలుగు Telugu' }, { code: 'ml', label: 'മലയാളം Malayalam' }, { code: 'kn', label: 'ಕನ್ನಡ Kannada' },
];
type Langs = Record<'tanglish' | 'ta' | 'hi' | 'te' | 'ml' | 'kn', string>;
const PHRASES: Array<[string, Langs]> = [
  ['Have you watched it? Tell us below 👇', { tanglish: 'Neenga paatheengala? Keezha sollunga 👇', ta: 'நீங்கள் பார்த்தீர்களா? கீழே சொல்லுங்கள் 👇', hi: 'क्या आपने इसे देखा है? नीचे बताइए 👇', te: 'మీరు ఇది చూశారా? కింద చెప్పండి 👇', ml: 'നിങ്ങൾ ഇത് കണ്ടോ? താഴെ പറയൂ 👇', kn: 'ನೀವು ಇದನ್ನು ನೋಡಿದ್ದೀರಾ? ಕೆಳಗೆ ಹೇಳಿ 👇' }],
  ['Are you watching this one? Tell me below 👇', { tanglish: 'Indha padam paakka poreengala? Keezha sollunga 👇', ta: 'இந்த படத்தைப் பார்க்கப் போகிறீர்களா? கீழே சொல்லுங்கள் 👇', hi: 'क्या आप इसे देखने वाले हैं? नीचे बताइए 👇', te: 'మీరు ఇది చూడబోతున్నారా? కింద చెప్పండి 👇', ml: 'നിങ്ങൾ ഇത് കാണാൻ പോകുന്നുണ്ടോ? താഴെ പറയൂ 👇', kn: 'ನೀವು ಇದನ್ನು ನೋಡುತ್ತೀರಾ? ಕೆಳಗೆ ಹೇಳಿ 👇' }],
  ['Watched it? Drop your rating below 👇', { tanglish: 'Paathuteengala? Unga rating-a keezha podunga 👇', ta: 'பார்த்துவிட்டீர்களா? உங்கள் மதிப்பீட்டை கீழே பதிவிடுங்கள் 👇', hi: 'देख ली? अपनी रेटिंग नीचे दीजिए 👇', te: 'చూశారా? మీ రేటింగ్ కింద ఇవ్వండి 👇', ml: 'കണ്ടോ? നിങ്ങളുടെ റേറ്റിംഗ് താഴെ ഇടൂ 👇', kn: 'ನೋಡಿದ್ದೀರಾ? ನಿಮ್ಮ ರೇಟಿಂಗ್ ಕೆಳಗೆ ಹಾಕಿ 👇' }],
  ['Save this for your weekend watchlist 📌', { tanglish: 'Weekend watchlist-ku save pannikonga 📌', ta: 'வார இறுதியில் பார்க்க இதைச் சேமித்துக்கொள்ளுங்கள் 📌', hi: 'वीकेंड वॉचलिस्ट के लिए इसे सेव कर लीजिए 📌', te: 'వీకెండ్ వాచ్‌లిస్ట్ కోసం దీన్ని సేవ్ చేసుకోండి 📌', ml: 'വീക്കെൻഡ് വാച്ച്‌ലിസ്റ്റിനായി ഇത് സേവ് ചെയ്യൂ 📌', kn: 'ವೀಕೆಂಡ್ ವಾಚ್‌ಲಿಸ್ಟ್‌ಗಾಗಿ ಇದನ್ನು ಸೇವ್ ಮಾಡಿ 📌' }],
  ['Tag the friend you’re watching this with 🏷', { tanglish: 'Yaar kooda paakka poreengalo avangala tag pannunga 🏷', ta: 'யாருடன் பார்க்கப் போகிறீர்களோ அவர்களை டேக் செய்யுங்கள் 🏷', hi: 'जिसके साथ देखेंगे, उस दोस्त को टैग कीजिए 🏷', te: 'ఎవరితో చూస్తారో ఆ ఫ్రెండ్‌ని ట్యాగ్ చేయండి 🏷', ml: 'ആരുടെ കൂടെ കാണുമോ ആ സുഹൃത്തിനെ ടാഗ് ചെയ്യൂ 🏷', kn: 'ಯಾರ ಜೊತೆ ನೋಡುತ್ತೀರೋ ಆ ಸ್ನೇಹಿತರನ್ನು ಟ್ಯಾಗ್ ಮಾಡಿ 🏷' }],
  ['Seen something like it? Recommend below 👇', { tanglish: 'Idhu maadhiri padam paathirukeengala? Keezha sollunga 👇', ta: 'இது போன்ற படம் பார்த்திருக்கிறீர்களா? கீழே பரிந்துரையுங்கள் 👇', hi: 'ऐसी कोई फिल्म देखी है? नीचे सुझाइए 👇', te: 'ఇలాంటి సినిమా చూశారా? కింద సూచించండి 👇', ml: 'ഇതുപോലൊരു സിനിമ കണ്ടിട്ടുണ്ടോ? താഴെ പറയൂ 👇', kn: 'ಇಂಥ ಸಿನಿಮಾ ನೋಡಿದ್ದೀರಾ? ಕೆಳಗೆ ಸೂಚಿಸಿ 👇' }],
  ['Not streaming in India right now', { tanglish: 'Ippo India-la stream aagala', ta: 'தற்போது இந்தியாவில் ஸ்ட்ரீமிங்கில் இல்லை', hi: 'अभी भारत में स्ट्रीम नहीं हो रही', te: 'ప్రస్తుతం భారత్‌లో స్ట్రీమింగ్‌లో లేదు', ml: 'ഇപ്പോൾ ഇന്ത്യയിൽ സ്ട്രീമിംഗിൽ ഇല്ല', kn: 'ಈಗ ಭಾರತದಲ್ಲಿ ಸ್ಟ್ರೀಮ್ ಆಗುತ್ತಿಲ್ಲ' }],
  ['Which one are you watching first? Tell us in the comments 👇', { tanglish: 'Edhai mudhalla paakka poreenga? Comment-la sollunga 👇', ta: 'எதை முதலில் பார்க்கப் போகிறீர்கள்? கமெண்டில் சொல்லுங்கள் 👇', hi: 'आप सबसे पहले कौन-सी देखेंगे? कमेंट में बताइए 👇', te: 'మొదట ఏది చూస్తారు? కామెంట్‌లో చెప్పండి 👇', ml: 'ആദ്യം ഏതാണ് കാണുന്നത്? കമന്റിൽ പറയൂ 👇', kn: 'ಮೊದಲು ಯಾವುದನ್ನು ನೋಡುತ್ತೀರಿ? ಕಾಮೆಂಟ್‌ನಲ್ಲಿ ಹೇಳಿ 👇' }],
  ['Save this post for your weekend watchlist 📌', { tanglish: 'Indha post-a weekend watchlist-ku save pannunga 📌', ta: 'வார இறுதி பட்டியலுக்கு இந்த பதிவைச் சேமியுங்கள் 📌', hi: 'वीकेंड वॉचलिस्ट के लिए यह पोस्ट सेव कीजिए 📌', te: 'వీకెండ్ కోసం ఈ పోస్ట్ సేవ్ చేసుకోండి 📌', ml: 'വീക്കെൻഡിനായി ഈ പോസ്റ്റ് സേവ് ചെയ്യൂ 📌', kn: 'ವೀಕೆಂಡ್‌ಗಾಗಿ ಈ ಪೋಸ್ಟ್ ಸೇವ್ ಮಾಡಿ 📌' }],
];
const key = (s: string) => s.toLowerCase().replace(/[’']/g, "'").replace(/[^\p{L}\p{N}']+/gu, ' ').trim();
const BY_KEY = new Map(PHRASES.map(([en, t]) => [key(en), t]));

/** The caption's common lines in another language (the app's own translations — no AI); how many were changed. */
export function translatePhrases(caption: string, lang: string): { caption: string; changed: number } {
  if (lang === 'en' || !['tanglish', 'ta', 'hi', 'te', 'ml', 'kn'].includes(lang)) return { caption, changed: 0 };
  let changed = 0;
  const out = caption.split('\n').map(line => {
    const m = /^(\P{L}*?)(\p{L}.*)$/u.exec(line);
    if (!m) return line;
    const t = BY_KEY.get(key(m[2]));
    if (!t) return line;
    changed++;
    return m[1] + t[lang as keyof Langs];
  });
  return { caption: out.join('\n'), changed };
}

/** The caption without these films: their lines (and the notes under them) go, numbered lists count on. */
export function captionWithout(caption: string, titles: string[]): string {
  if (!titles.length) return caption;
  const head = /^(🎬|•|\d+\.) (.+)$/u;
  const theirs = (row: string) => titles.some(t => row.startsWith(t) && /^($| \(| —| ·)/.test(row.slice(t.length)));
  const out: string[] = [];
  let dropping = false, n = 0;
  for (const l of caption.split('\n')) {
    const m = head.exec(l);
    if (m) {
      if (m[1] === '1.') n = 0;
      dropping = theirs(m[2]);
      if (!dropping) out.push(/^\d/.test(m[1]) ? `${++n}. ${m[2]}` : l);
    } else if (dropping && /^(\s+\S|📖|💬)/u.test(l)) continue;
    else { dropping = false; if (l !== '' || out[out.length - 1] !== '') out.push(l); }
  }
  return out.join('\n');
}
