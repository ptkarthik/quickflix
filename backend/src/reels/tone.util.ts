/**
 * The "director" of a smart-edit Reel: decides the TONE of what the creator is saying about the film(s) — a heartfelt
 * recommendation of an emotional classic must not get comedy GIFs and cartoon sounds — and keeps every reaction
 * (GIF, sound, emoji, word) inside that tone. A second AI pass proposes; these rules (plain code) have the last word.
 */
import { MOOD_IDS, Mood } from './fun.util';
import type { TalkFun, TalkSentence } from './talk-reel.util';

export const TONES = ['emotional', 'serious', 'comedy', 'mass', 'thriller', 'horror', 'romantic', 'feelgood'] as const;
export type Tone = (typeof TONES)[number];
export const isTone = (v: unknown): v is Tone => (TONES as readonly string[]).includes(String(v));

interface ToneRule {
  /** moods that fit; anything else is dropped (or replaced, see `swap`) */
  moods: Mood[];
  /** a mood that doesn't fit → the nearest one that does */
  swap: Partial<Record<Mood, Mood>>;
  /** at most one reaction every N seconds of the Reel */
  every: number;
  /** only reactions at least this strong get a sound (quiet tones stay quiet) */
  soundFrom: number;
  /** sound per mood ('' = none) — soft for emotional films, big for mass films */
  sounds: Partial<Record<Mood, string[]>>;
  /** GIPHY searches per mood for this tone (Indian first); comedy phrases from the AI are refused unless `comedyOk` */
  gifs: Partial<Record<Mood, string[]>>;
  comedyOk: boolean;
}

const SOFT = { love: ['syn-in-veena', 'syn-soft-piano', 'syn-sparkle'], sad: ['syn-in-veena-sad', 'syn-soft-swell'], win: ['syn-in-bell', 'syn-soft-piano'], hype: ['syn-soft-swell', 'syn-in-tanpura'], thinking: ['syn-in-tanpura'], shock: ['syn-soft-swell'] };
const BIG = { hype: ['syn-in-kuthu', 'syn-in-whistle', 'syn-in-dhol', 'syn-thump'], win: ['syn-in-whistle', 'syn-in-dhol', 'syn-tada'], shock: ['syn-in-dhol', 'syn-boom', 'syn-braam'], laugh: ['syn-in-tabla-roll', 'syn-rimshot'], love: ['syn-in-bell', 'syn-sparkle'], money: ['syn-kaching'] };

export const TONE_RULES: Record<Tone, ToneRule> = {
  emotional: {
    moods: ['love', 'sad', 'win', 'hype', 'thinking'], swap: { shock: 'hype', scary: 'sad' }, every: 9, soundFrom: 2, comedyOk: false, sounds: SOFT,
    gifs: { love: ['indian heart touching', 'bollywood emotional hug', 'tears of joy indian', 'heart touching', 'tears of joy'], sad: ['indian emotional tears', 'bollywood emotional crying', 'emotional tears'], win: ['indian standing ovation', 'indian salute', 'bollywood slow clap', 'standing ovation', 'hats off'], hype: ['indian goosebumps', 'indian salute', 'goosebumps', 'chills'], thinking: ['indian thinking', 'bollywood thinking', 'deep thinking'] },
  },
  serious: {
    moods: ['win', 'hype', 'thinking', 'shock', 'love', 'sad', 'scary'], swap: { laugh: 'win', fail: 'thinking', annoyed: 'thinking' }, every: 8, soundFrom: 2, comedyOk: false,
    sounds: { ...SOFT, shock: ['syn-boom', 'syn-in-dhol'], hype: ['syn-braam', 'syn-in-dhol'], win: ['syn-in-bell'], scary: ['syn-riser'] },
    gifs: { win: ['indian standing ovation', 'rajinikanth salute', 'indian salute', 'bollywood slow clap', 'standing ovation', 'hats off'], hype: ['indian goosebumps', 'rajinikanth mass', 'goosebumps', 'chills'], thinking: ['indian thinking', 'bollywood thinking', 'deep thinking'], shock: ['indian shocked', 'bollywood shocked', 'mind blown'], love: ['indian respect', 'indian heart touching', 'respect'], sad: ['indian emotional tears', 'emotional tears'], scary: ['indian tense', 'tense nervous'] },
  },
  comedy: { moods: [...MOOD_IDS], swap: {}, every: 4, soundFrom: 1, comedyOk: true, sounds: { ...BIG, laugh: ['syn-in-tabla-roll', 'syn-rimshot', 'syn-boing', 'syn-cuckoo'] }, gifs: {} },
  mass: {
    moods: ['hype', 'win', 'shock', 'laugh', 'love', 'money', 'angry'], swap: { sad: 'love', scary: 'shock', thinking: 'hype' }, every: 4, soundFrom: 1, comedyOk: true, sounds: BIG,
    gifs: { hype: ['tamil mass', 'rajinikanth style', 'vijay mass entry', 'indian whistle celebration'], win: ['indian whistle celebration', 'tamil theatre celebration', 'rajinikanth victory'], shock: ['tamil shock reaction', 'indian shocked reaction'] },
  },
  thriller: {
    moods: ['shock', 'scary', 'thinking', 'hype', 'win'], swap: { laugh: 'shock', love: 'win', sad: 'thinking' }, every: 6, soundFrom: 1, comedyOk: false,
    sounds: { shock: ['syn-dun-dun', 'syn-boom', 'syn-in-dhol'], scary: ['syn-riser', 'syn-heartbeat'], thinking: ['syn-ticktock', 'syn-in-tanpura'], hype: ['syn-braam'], win: ['syn-in-bell'] },
    gifs: { shock: ['indian shocked serious', 'tamil shock reaction', 'mind blown indian'], scary: ['indian tense reaction', 'indian scared reaction'], thinking: ['indian suspicious', 'indian deep thinking'], hype: ['goosebumps indian'], win: ['standing ovation indian'] },
  },
  horror: {
    moods: ['scary', 'shock', 'thinking', 'hype'], swap: { laugh: 'scary', love: 'hype', win: 'hype', sad: 'scary' }, every: 6, soundFrom: 1, comedyOk: false,
    sounds: { scary: ['syn-riser', 'syn-heartbeat', 'syn-dun-dun'], shock: ['syn-boom', 'syn-braam'], thinking: ['syn-ticktock'], hype: ['syn-braam'] },
    gifs: { scary: ['indian scared reaction', 'bollywood horror scared', 'indian hiding scared'], shock: ['indian shocked reaction'], thinking: ['indian suspicious'], hype: ['goosebumps indian'] },
  },
  romantic: {
    moods: ['love', 'sad', 'win', 'laugh', 'hype'], swap: { shock: 'love', scary: 'sad' }, every: 7, soundFrom: 2, comedyOk: false,
    sounds: { ...SOFT, laugh: ['syn-sparkle'] },
    gifs: { love: ['bollywood love reaction', 'indian blushing', 'tamil romantic'], sad: ['bollywood heartbreak', 'indian emotional tears'], win: ['indian heart hands'], laugh: ['indian blushing smile'], hype: ['bollywood love reaction'] },
  },
  feelgood: {
    moods: ['love', 'laugh', 'win', 'hype', 'sad', 'thinking'], swap: { shock: 'hype', scary: 'hype' }, every: 5, soundFrom: 1, comedyOk: true,
    sounds: { love: ['syn-in-bell', 'syn-sparkle', 'syn-in-veena'], laugh: ['syn-in-tabla-roll', 'syn-pop'], win: ['syn-in-bell', 'syn-tada'], hype: ['syn-in-whistle'], sad: ['syn-in-veena-sad'], thinking: ['syn-in-tanpura'] },
    gifs: { love: ['indian happy smile', 'heart touching indian'], laugh: ['indian happy laugh', 'indian kids laughing'], win: ['indian clapping happy'], hype: ['indian happy dance'] },
  },
};

const COMEDY_WORDS = /\b(comedy|funny|laugh|lol|meme|troll|vadivelu|santhanam|goundamani|senthil|yogi ?babu|brahmanandam|soori|vivek|johnny lever|rajpal|facepalm)\b/i;

/** Keep the reactions that fit the tone: swap / drop moods, thin them out, attach a fitting sound and GIF searches. */
export function applyTone(fun: TalkFun[], tone: Tone): TalkFun[] {
  const r = TONE_RULES[tone];
  const out: TalkFun[] = [];
  for (const f of [...fun].sort((a, b) => a.at - b.at)) {
    const mood = r.moods.includes(f.mood) ? f.mood : r.swap[f.mood];
    if (!mood) continue;
    const prev = out[out.length - 1];
    if (prev && f.at - prev.at < r.every) {
      // too close: keep the stronger one
      if (f.strength > prev.strength) out.pop(); else continue;
    }
    const n = out.length;
    const sounds = r.sounds[mood] || [];
    const gifQuery = f.gifQuery && (r.comedyOk || !COMEDY_WORDS.test(f.gifQuery)) && mood === f.mood ? f.gifQuery : undefined;
    out.push({
      ...f, mood, gifQuery,
      // a word written for another mood ("LOL") doesn't fit any more
      text: mood === f.mood ? f.text : '',
      sound: f.strength >= r.soundFrom && sounds.length ? sounds[n % sounds.length] : '',
      gifQueries: r.gifs[mood],
    });
  }
  return out;
}

export interface FilmFacts { title: string; year?: string; genres: string[]; tagline?: string; overview?: string }

export const DIRECTOR_PROMPT = (o: { films: FilmFacts[]; sentences: TalkSentence[]; language: string; script: 'latin' | 'native'; forceTone?: Tone; note?: string }) => `You are the senior editor of an Indian (mostly Tamil) film-review Instagram channel. A junior editor transcribed the creator's talk. You decide the TONE of the Reel and where reactions go. Your reputation depends on taste: a reaction that doesn't match the feeling of the film ruins the Reel.

${o.films.length ? `Films talked about:\n${o.films.map(f => `- ${f.title}${f.year ? ` (${f.year})` : ''} — ${f.genres.join(', ') || 'genre unknown'}${f.tagline ? ` — "${f.tagline}"` : ''}${f.overview ? ` — ${f.overview}` : ''}`).join('\n')}` : 'No film information was found.'}

What the creator says (${o.language}; [seconds] text):
${o.sentences.filter(s => s.keep).map(s => `[${s.start}–${s.end}] ${s.text}`).join('\n')}

Return ONLY JSON, no markdown:
{
  "tone": "one of: ${TONES.join(', ')}",
  "why": "one sentence: why this tone (the film's nature + how the creator talks about it)",
  "moments": [{"at": 12.4, "mood": "love", "strength": 3, "text": "1-3 words", "gif": "2-4 word GIF search", "why": "what is being felt here"}]
}
${o.forceTone ? `The creator has chosen the tone: "${o.forceTone}". Use exactly that tone.\n` : ''}How to decide the tone:
- emotional = moving drama / classic / a heartfelt recommendation; serious = crime, history, a respected masterpiece discussed with respect; comedy = a funny film or the creator is clearly joking / roasting; mass = star vehicle, hero-worship, hype; thriller / horror / romantic / feelgood as usual.
- The FILM's nature and the creator's INTENT decide — not a single funny word. A creator teasing the audience ("still you haven't watched it?!") while recommending The Godfather is still "serious". Recommending a tear-jerker with a smile is still "emotional".
Rules for moments:
- "mood" is one of: ${MOOD_IDS.join(', ')}. It is the feeling the VIEWER should share at that second.
- For emotional / serious / romantic tones: NO comedy reactions, no mockery, no comedians. Use moved, respectful reactions — goosebumps, tears of joy, a salute, a standing ovation, a hand on the heart. Fewer reactions (one every 8–10 seconds); silence is fine.
- For comedy / mass tones reactions can be frequent and loud (one every 3–5 seconds).
- "gif" must show THAT feeling with Indian (Tamil first) faces — e.g. emotional: "kamal haasan emotional", "indian emotional tears", "sivaji ganesan proud"; respect: "rajinikanth salute", "standing ovation indian"; comedy only when the tone is comedy: "vadivelu laugh", "santhanam comedy".
- "at" = the second right after the key word is said (use the times above). "strength" 3 = the peak of the Reel, 1 = a light accent.
- "text" = a 1–3 word on-screen reaction in the creator's own style${o.script === 'latin' ? ' (Tanglish in English letters is fine: "Vera level", "Manasu kashtam", "Goosebumps!")' : ''} that fits the tone.${o.note || ''}`;

/** The director's JSON → tone + clean moments (null when it can't be used). */
export function readDirector(raw: unknown, duration: number): { tone: Tone; why: string; moments: TalkFun[] } | null {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (!isTone(o.tone)) return null;
  const num = (v: unknown, d: number) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  const moments: TalkFun[] = (Array.isArray(o.moments) ? o.moments : [])
    .map((x: Record<string, unknown>) => ({
      at: Math.round(Math.min(duration, Math.max(0, num(x?.at, -1))) * 100) / 100,
      mood: ((MOOD_IDS as readonly string[]).includes(String(x?.mood)) ? x.mood : 'love') as Mood,
      text: str(x?.text, 24),
      why: str(x?.why, 80),
      strength: Math.min(3, Math.max(1, Math.round(num(x?.strength, 2)))),
      gifQuery: str(x?.gif, 40) || undefined,
      valid: Number.isFinite(Number(x?.at)) && (MOOD_IDS as readonly string[]).includes(String(x?.mood)),
    }))
    .filter(x => x.valid)
    .map(({ valid: _v, ...x }) => x)
    .slice(0, 40);
  return { tone: o.tone, why: str(o.why, 200), moments };
}
