/**
 * The AI as a second editor on the timeline: it gets a plain list of what's there and answers with small steps from our
 * own lists ("glitch after piece 3", "teal look on everything"). Nothing it says is used unchecked, and you tick what you want.
 */
import { EFFECT_LIST, ENTERS, LOOKS, MOVES, RAMPS, TRANSITION_LIST, VOICES } from './pro-core';

/** length / subtitles / beats / fillers / reframe: whole-Reel jobs the app does itself (the AI only asks for them) */
export type StepDo = 'transition' | 'look' | 'effect' | 'speed' | 'move' | 'text' | 'voice' | 'trim' | 'order' | 'remove' | 'add' | 'music' | 'length' | 'subtitles' | 'beats' | 'fillers' | 'reframe';
export interface EditStep {
  do: StepDo;
  /** the piece (its id), or 'all' */
  on?: string;
  value?: string;
  /** strength 1–100, a speed, or seconds */
  amount?: number;
  whoosh?: boolean;
  text?: string; at?: number; len?: number;
  order?: string[];
  /** which of the offered videos, and the part of it */
  item?: number; start?: number; end?: number;
  why: string;
}
export interface EditAsk {
  mode: 'first' | 'enhance';
  /** what you want, in your words */
  wish: string;
  title: string;
  total: number;
  pieces: Array<{ id: string; label: string; secs: number; kind: string; hasSound?: boolean; now?: string }>;
  texts: Array<{ at: number; len: number; text: string }>;
  offers: Array<{ name: string; secs: number; best?: Array<{ start: number; end: number }> }>;
  moods: string[];
  beats?: number[];
}

const str = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const list = (v: unknown, n: number) => (Array.isArray(v) ? (v as Array<Record<string, unknown>>).slice(0, n).filter(x => x && typeof x === 'object') : []);

export function readAsk(raw: unknown): EditAsk {
  const x = (raw || {}) as Record<string, unknown>;
  return {
    mode: x.mode === 'first' ? 'first' : 'enhance', wish: str(x.wish, 500), title: str(x.title, 120), total: num(x.total, 0, 600, 0),
    pieces: list(x.pieces, 60).map(p => ({ id: str(p.id, 40), label: str(p.label, 80), secs: num(p.secs, 0, 600, 0), kind: str(p.kind, 20), hasSound: p.hasSound === true, now: str(p.now, 120) || undefined })).filter(p => p.id),
    texts: list(x.texts, 30).map(t => ({ at: num(t.at, 0, 600, 0), len: num(t.len, 0, 600, 2), text: str(t.text, 100) })),
    offers: list(x.offers, 30).map(o => ({ name: str(o.name, 80), secs: num(o.secs, 0, 36000, 0), best: list(o.best, 8).map(b => ({ start: num(b.start, 0, 36000, 0), end: num(b.end, 0, 36000, 0) })) })),
    moods: (Array.isArray(x.moods) ? x.moods : []).map(m => str(m, 40)).filter(Boolean).slice(0, 12),
  };
}

const ids = (l: Array<{ id: string }>) => l.map(x => x.id).join(', ');
export function editPrompt(a: EditAsk): string {
  return `You are a senior video editor of viral Indian film Reels (vertical, ${a.title || 'a film post'}). ${a.mode === 'first' ? 'Make the FIRST CUT: choose and order the footage, then style it.' : 'IMPROVE the edit below. Keep the editor’s own work: add to it, do not rebuild it.'}
${a.wish ? `The editor asks (most important, follow it): "${a.wish}"` : 'No special wish: make it feel professional, with a strong first 2 seconds.'}

Main track now (${a.total.toFixed(1)} s):
${a.pieces.map((p, i) => `${i + 1}. id=${p.id} | ${p.kind} | ${p.secs.toFixed(1)} s | ${p.label}${p.hasSound ? ' | has sound' : ''}${p.now ? ` | already: ${p.now}` : ''}`).join('\n') || '(empty)'}
${a.texts.length ? `Texts now: ${a.texts.map(t => `${t.at.toFixed(1)}s "${t.text}"`).join('; ')}` : 'No texts yet.'}
${a.offers.length ? `Videos you may add (item number):\n${a.offers.map((o, i) => `${i}. ${o.name} (${o.secs.toFixed(0)} s)${o.best?.length ? ` good parts: ${o.best.map(b => `${b.start.toFixed(1)}-${b.end.toFixed(1)}`).join(', ')}` : ''}`).join('\n')}` : ''}

Answer ONLY with JSON: {"idea":"one short sentence about the edit","steps":[...]} with 5 to 16 steps.${a.mode === 'first' && a.offers.length ? ' 3 to 8 of them MUST be "add" steps (use the good parts, 1.5 to 5 s each, the strongest first).' : ''} Each step has "why" (max 12 words) and is one of:
{"do":"transition","on":"<id of the piece BEFORE it>","value":"<transition>","amount":0.2-1.0,"whoosh":true|false,"why":"..."}
{"do":"look","on":"all"|"<id>","value":"<look>","amount":40-100}
{"do":"effect","on":"all"|"<id>","value":"<effect>","amount":10-80}
{"do":"speed","on":"<id of a video>","value":"<ramp>"} or {"do":"speed","on":"<id>","amount":0.4-3}
{"do":"move","on":"<id>","value":"<camera move>","amount":30-100}
{"do":"voice","on":"<id of a video with sound>","value":"<voice>"}
{"do":"text","at":<seconds>,"len":1.5-4,"text":"max 7 words, no facts that are not given here","value":"<entrance>"}
{"do":"trim","on":"<id>","amount":<new seconds>}
${a.mode === 'first' ? '{"do":"add","item":<number>,"start":<s>,"end":<s>,"on":"<id it goes after, or start>"}\n' : ''}{"do":"order","order":["<every id, new order>"]}
{"do":"music","value":"<one of: ${a.moods.join(' | ')}>"}
Jobs the app does itself (use them when the editor asks for it, once each):
{"do":"length","amount":<seconds the whole Reel should be, 5-90>} (e.g. "make it 60 seconds", "shorter")
{"do":"subtitles","value":"<language, e.g. Tamil, English, Hindi>"} (subtitles from what is said, in that language)
{"do":"beats"} (cuts land on the music's beats)
{"do":"fillers"} (removes "um", "ah" and the like from what people say)
{"do":"reframe"} (wide videos fill the tall frame, following the person's face)
To remove background noise use {"do":"voice","on":"<id with sound>","value":"clean"} for each piece with sound.

transitions: ${ids(TRANSITION_LIST)}
looks: ${ids(LOOKS)}
effects: ${ids(EFFECT_LIST)}
ramps: ${ids(RAMPS)}
camera moves: ${ids(MOVES)}
voices: ${ids(VOICES)}
entrances: ${ids(ENTERS)}

Rules: use only ids and names listed. One look for the whole Reel (on "all"). At most 3 strong transitions, the rest simple or none. Effects only where they mean something. Pieces of kind picture carry text: only gentle moves there. Never invent release dates, ratings or quotes.`;
}

/** Only steps that make sense for this timeline survive. */
export function readSteps(raw: unknown, a: EditAsk): { idea: string; steps: EditStep[] } {
  const x = (raw || {}) as Record<string, unknown>;
  const has = new Set(a.pieces.map(p => p.id));
  const known = (l: Array<{ id: string }>, v: unknown) => l.some(i => i.id === v);
  const steps = list(x.steps, 40).flatMap((s): EditStep[] => {
    const why = str(s.why, 90);
    const on = s.on === 'all' ? 'all' : has.has(String(s.on)) ? String(s.on) : undefined;
    const value = str(s.value, 40);
    switch (s.do) {
      case 'transition': return on && on !== 'all' && a.pieces[a.pieces.length - 1]?.id !== on && (known(TRANSITION_LIST, value) || value === 'cut') ? [{ do: 'transition', on, value, amount: num(s.amount, 0.1, 2, 0.4), whoosh: s.whoosh === true, why }] : [];
      case 'look': return on && known(LOOKS, value) ? [{ do: 'look', on, value, amount: num(s.amount, 10, 100, 80), why }] : [];
      case 'effect': return on && known(EFFECT_LIST, value) ? [{ do: 'effect', on, value, amount: num(s.amount, 5, 100, 40), why }] : [];
      case 'move': return on && on !== 'all' && known(MOVES, value) ? [{ do: 'move', on, value, amount: num(s.amount, 10, a.pieces.find(p => p.id === on)?.kind === 'picture' ? 30 : 100, 30), why }] : []; // slides carry text: a strong move would push it off the edge
      case 'voice': return on && on !== 'all' && known(VOICES, value) ? [{ do: 'voice', on, value, why }] : [];
      case 'speed': {
        const p = a.pieces.find(q => q.id === on);
        if (!p || !/video|clip|shot/.test(p.kind)) return [];
        if (known(RAMPS, value)) return [{ do: 'speed', on, value, why }];
        const n = num(s.amount, 0.2, 5, 0);
        return n && n !== 1 ? [{ do: 'speed', on, amount: n, why }] : [];
      }
      case 'text': { const text = str(s.text, 70); return text ? [{ do: 'text', text, at: num(s.at, 0, Math.max(0, a.total - 0.5), 0), len: num(s.len, 0.6, 8, 2.5), value: known(ENTERS, value) ? value : 'pop', why }] : []; }
      case 'trim': { const n = num(s.amount, 0.5, 30, 0); return on && on !== 'all' && n ? [{ do: 'trim', on, amount: n, why }] : []; }
      case 'remove': return on && on !== 'all' ? [{ do: 'remove', on, why }] : [];
      case 'order': { const o = Array.isArray(s.order) ? [...new Set((s.order as unknown[]).map(String).filter(i => has.has(i)))] : []; return o.length === has.size && o.some((v, i) => v !== a.pieces[i].id) ? [{ do: 'order', order: o, why }] : []; }
      case 'add': {
        const item = typeof s.item === 'number' && a.offers[s.item] ? s.item : -1;
        if (item < 0) return [];
        const start = num(s.start, 0, Math.max(0, a.offers[item].secs - 0.5), 0);
        const end = num(s.end, start + 0.5, Math.max(start + 0.5, Math.min(a.offers[item].secs || 3600, start + 15)), start + 3);
        return [{ do: 'add', item, start, end, on, why }];
      }
      case 'music': return a.moods.includes(value) ? [{ do: 'music', value, why }] : [];
      case 'length': { const n = num(s.amount, 5, 90, 0); return n ? [{ do: 'length', amount: Math.round(n), why }] : []; }
      case 'subtitles': { const lang = str(s.value, 30).replace(/[^\p{L} ()-]/gu, ''); return [{ do: 'subtitles', value: lang || 'English', why }]; }
      case 'beats': case 'fillers': case 'reframe': return [{ do: s.do, why }];
      default: return [];
    }
  });
  // each job once
  const once = steps.filter((s, i) => !['length', 'subtitles', 'beats', 'fillers', 'reframe'].includes(s.do) || steps.findIndex(t => t.do === s.do) === i);
  return { idea: str(x.idea, 200), steps: once.slice(0, 24) };
}
