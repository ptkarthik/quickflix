/**
 * "Fun library" for Reels: sound effects + animated stickers that can be dropped onto a Reel by hand or by the AI.
 * Everything here is free to use in your videos:
 *  - Comedy classics (boing, sad trombone, ba-dum-tss, air horn…) are synthesised here with ffmpeg — our own sounds.
 *  - Kenney audio packs (kenney.nl) — CC0 / public domain.
 *  - Google Noto animated emoji (googlefonts.github.io/noto-emoji-animation) — CC BY 4.0, credit "Animated emoji by Google".
 * No meme clips cut from films / TV and nothing from YouTube or GIPHY (those are someone else's copyright).
 */

/** clip = a meme video clip WITH its own sound (cut in full-screen, between your sentences) */
export type FunKind = 'sound' | 'sticker' | 'clip';
export interface FunItem {
  id: string;
  kind: FunKind;
  name: string;
  cat: string;
  tags: string[];
  /** file name inside the library folder */
  file: string;
  /** free = found with the free media finder (Library → Find free media) */
  source: 'synth' | 'kenney' | 'noto' | 'mine' | 'giphy' | 'freesound' | 'free';
  license: string;
  /** the line that must go into the caption when this is used (CC BY / CC BY-SA items) */
  credit?: string;
  /** length in seconds (clips) */
  secs?: number;
}

/** Items you added yourself (uploads, cuts, GIPHY picks, free finds): yours to rename, sort and delete, and used before the built-in ones. */
export const isOwn = (x: { source: string }) => x.source === 'mine' || x.source === 'giphy' || x.source === 'free';

export const MOOD_IDS = ['laugh', 'shock', 'cringe', 'sad', 'hype', 'love', 'thinking', 'annoyed', 'scary', 'win', 'fail', 'boring', 'money', 'angry'] as const;
export type Mood = (typeof MOOD_IDS)[number];

/* ───────────────────────── synthesised comedy sounds ───────────────────────── */

const HARM = (f: string) => `(sin(2*PI*${f}*t)+0.5*sin(4*PI*${f}*t)+0.3*sin(6*PI*${f}*t)+0.18*sin(8*PI*${f}*t))`;
const SQ = (f: string) => `sgn(sin(2*PI*${f}*t))`;
/** notes: [freq, start, length] → expression with soft attack/release per note */
const notes = (list: Array<[number, number, number]>, wave: (f: string) => string, gain: number, opts: { vibrato?: boolean; decay?: number } = {}) =>
  list.map(([f, s, l], i) => {
    const last = i === list.length - 1;
    const fq = opts.vibrato && last ? `(${f}*(1+0.018*sin(2*PI*5.5*t)))` : String(f);
    const env = `min(1,(t-${s})*40)*min(1,(${s + l}-t)*${last ? 3 : 12})${opts.decay ? `*exp(-${opts.decay}*(t-${s}))` : ''}`;
    return `between(t,${s},${s + l})*${gain}*${env}*${wave(fq)}`;
  }).join('+');
/** white noise without state: a hash of the sample time */
const NOISE = '(2*mod(abs(sin(t*622317.13))*43758.5453,1)-1)';
const ev = (expr: string, d: number) => `aevalsrc=exprs='${expr.replace(/NZ/g, NOISE)}':s=48000:d=${d}`;

export interface SynthDef { id: string; name: string; tags: string[]; graph: string; cat?: string }
/** a struck drum skin: pitch glides (bend > 0 = up, like the tabla's bass drum) and dies away; start time s */
const drum = (s: number, f: number, bend: number, decay: number, gain: number) => `gte(t,${s})*${gain}*sin(2*PI*(${f + bend}*(t-${s})-${(bend / 10).toFixed(2)}*(1-exp(-10*(t-${s})))))*exp(-${decay}*(t-${s}))`;
/** a sharp treble stroke (tabla 'na', thavil, stick) */
const tap = (s: number, f: number, gain = 0.5) => `gte(t,${s})*(${gain}*sin(2*PI*${f}*(t-${s}))*exp(-26*(t-${s}))+${(gain * 0.45).toFixed(2)}*sin(2*PI*${f * 2}*(t-${s}))*exp(-34*(t-${s}))+${(gain * 0.3).toFixed(2)}*NZ*exp(-95*(t-${s})))`;
const SINE2 = (f: string) => `(sin(2*PI*${f}*t)+0.3*sin(4*PI*${f}*t))`;
/** Each `graph` is an ffmpeg lavfi graph whose output is [out0] (or a single source). */
export const SYNTH: SynthDef[] = [
  { id: 'syn-boing', name: 'Boing', tags: ['laugh', 'silly', 'cartoon', 'jump'], graph: ev('0.8*sin(2*PI*t*(170+95*sin(2*PI*12*t)*exp(-2.5*t)))*exp(-2.8*t)', 1.1) },
  { id: 'syn-slide-up', name: 'Slide whistle up', tags: ['cartoon', 'silly', 'rise', 'hype'], graph: ev('0.55*sin(2*PI*(500*t+800*t*t)+4*sin(2*PI*7*t))*min(1,t*20)*min(1,(1-t)*10)', 1) },
  { id: 'syn-slide-down', name: 'Slide whistle down', tags: ['cartoon', 'fail', 'fall', 'sad'], graph: ev('0.55*sin(2*PI*(2100*t-800*t*t)+4*sin(2*PI*7*t))*min(1,t*20)*min(1,(1-t)*10)', 1) },
  { id: 'syn-pop', name: 'Pop', tags: ['pop', 'appear', 'cartoon'], graph: ev('0.9*sin(2*PI*(1200*t-3000*t*t))*exp(-30*t)', 0.16) },
  { id: 'syn-bubbles', name: 'Bubble pops', tags: ['pop', 'cute', 'silly'], graph: ev([0, 0.13, 0.24, 0.41].map(s => `gte(t,${s})*0.8*sin(2*PI*(1100*(t-${s})-2600*(t-${s})*(t-${s})+${s * 900}*(t-${s})))*exp(-32*(t-${s}))`).join('+'), 0.6) },
  { id: 'syn-boom', name: 'Deep bass boom', tags: ['shock', 'drama', 'reveal', 'boom'], graph: `${ev('0.95*sin(2*PI*46*t+9*(1-exp(-12*t)))*exp(-1.6*t)+0.35*NZ*exp(-70*t)', 2.2)},lowpass=f=900,aecho=0.8:0.55:70|140:0.35|0.2` },
  { id: 'syn-sad-trombone', name: 'Sad trombone (wah wah waaah)', tags: ['sad', 'fail', 'cringe', 'flop'], graph: `${ev(notes([[293.66, 0, 0.42], [277.18, 0.45, 0.42], [261.63, 0.9, 0.42], [246.94, 1.35, 1.35]], HARM, 0.32, { vibrato: true }), 2.75)},lowpass=f=2200` },
  { id: 'syn-rimshot', name: 'Ba-dum-tss (joke drum)', tags: ['laugh', 'joke', 'pun'], graph: `${ev('between(t,0,0.25)*0.9*sin(2*PI*190*t)*exp(-16*t)+between(t,0.2,0.45)*0.9*sin(2*PI*145*(t-0.2))*exp(-16*(t-0.2))', 1.6)}[a];${ev('gte(t,0.42)*0.6*NZ*exp(-3.2*(t-0.42))', 1.6)},highpass=f=5500[b];[a][b]amix=inputs=2:normalize=0[out0]` },
  { id: 'syn-ding', name: 'Ding', tags: ['correct', 'idea', 'love', 'appear'], graph: ev('0.6*sin(2*PI*1568*t)*exp(-3*t)+0.25*sin(2*PI*3136*t)*exp(-5*t)+0.1*sin(2*PI*4704*t)*exp(-8*t)', 1.5) },
  { id: 'syn-correct', name: 'Correct!', tags: ['win', 'correct', 'yes'], graph: ev(notes([[1046.5, 0, 0.12], [1568, 0.12, 0.6]], f => `sin(2*PI*${f}*t)`, 0.6, { decay: 4 }), 0.75) },
  { id: 'syn-wrong', name: 'Wrong buzzer', tags: ['fail', 'wrong', 'no', 'annoyed'], graph: `${ev('0.3*(sgn(sin(2*PI*110*t))+0.6*sgn(sin(2*PI*116*t)))*lt(mod(t,0.35),0.28)', 0.7)},lowpass=f=2500` },
  { id: 'syn-airhorn', name: 'Air horn', tags: ['hype', 'win', 'mass', 'party'], graph: `${ev('0.22*(2*(t*415-floor(t*415+0.5))+2*(t*420-floor(t*420+0.5))+2*(t*523-floor(t*523+0.5)))*(between(t,0,0.18)+between(t,0.25,0.43)+between(t,0.5,1.35))', 1.4)},highpass=f=250,lowpass=f=5000,aecho=0.8:0.4:40:0.3` },
  { id: 'syn-drumroll', name: 'Drum roll + crash', tags: ['reveal', 'suspense', 'hype', 'countdown'], graph: `${ev('0.7*NZ*(lt(t,1.5)*(0.25+0.5*t)*pow(0.5+0.5*sin(2*PI*19*t),3)+gte(t,1.5)*exp(-2.5*(t-1.5)))', 3)},highpass=f=250` },
  { id: 'syn-scratch', name: 'Record scratch', tags: ['stop', 'wait', 'shock', 'plot twist'], graph: `${ev('0.6*NZ*abs(sin(2*PI*4*t))+0.35*sin(2*PI*(600+450*sin(2*PI*4*t))*t)', 0.55)},bandpass=f=1500:t=h:w=1800` },
  { id: 'syn-sub-drop', name: 'Sub drop (beat drop)', tags: ['drop', 'beat', 'hype', 'transition', 'boom'], graph: `${ev('0.95*sin(2*PI*(90*t-28*t*t))*exp(-1.3*t)', 1.6)},lowpass=f=300` },
  { id: 'syn-uplifter', name: 'Uplifter (build-up)', tags: ['build-up', 'rise', 'transition', 'hype', 'reveal'], graph: `${ev('(0.35*NZ*pow(t/3,2.5)+0.25*sin(2*PI*(300*t+260*t*t))*pow(t/3,2))*lt(t,3)', 3)},highpass=f=300` },
  { id: 'syn-impact', name: 'Cinematic impact', tags: ['hit', 'impact', 'trailer', 'shock', 'transition'], graph: `${ev('0.9*sin(2*PI*(55*t+12*(1-exp(-18*t))))*exp(-2.2*t)+0.55*NZ*exp(-28*t)', 2)},lowpass=f=2200,aecho=0.8:0.5:60|120:0.3|0.2` },
  { id: 'syn-reverse-swell', name: 'Reverse swell (into a cut)', tags: ['build-up', 'transition', 'rise', 'suspense'], graph: `${ev('0.7*NZ*pow(t/1.5,3)*lt(t,1.5)', 1.5)},bandpass=f=2500:t=h:w=4000` },
  { id: 'syn-whoosh', name: 'Whoosh', tags: ['transition', 'fast', 'swipe'], graph: `${ev('0.9*NZ*pow(sin(PI*t/0.7),2)', 0.7)},bandpass=f=1100:t=h:w=1400` },
  { id: 'syn-ticktock', name: 'Clock tick-tock', tags: ['thinking', 'waiting', 'boring', 'suspense'], graph: ev('0.8*lt(mod(t,0.5),0.012)*sin(2*PI*if(lt(mod(t,1),0.5),2200,1600)*t)', 3) },
  { id: 'syn-heartbeat', name: 'Heartbeat', tags: ['scary', 'suspense', 'love', 'nervous'], graph: `${ev('0.9*sin(2*PI*55*t)*(exp(-22*mod(t,0.8))+0.75*gte(mod(t,0.8),0.22)*exp(-22*(mod(t,0.8)-0.22)))', 2.4)},lowpass=f=220` },
  { id: 'syn-dun-dun', name: 'Dun dun duuun', tags: ['shock', 'drama', 'scary', 'plot twist'], graph: `${ev(notes([[146.83, 0, 0.3], [155.56, 0.4, 0.3], [130.81, 0.85, 1.6]], HARM, 0.32, { vibrato: true }), 2.5)},lowpass=f=1400,aecho=0.8:0.5:90:0.3` },
  { id: 'syn-crickets', name: 'Crickets (awkward silence)', tags: ['cringe', 'boring', 'awkward', 'silence'], graph: ev('0.3*sin(2*PI*4600*t)*lt(mod(t,0.9),0.24)*lt(mod(t,0.05),0.026)', 3) },
  { id: 'syn-laser', name: 'Laser pew', tags: ['game', 'shoot', 'fast'], graph: ev('0.6*sin(2*PI*(1800*t-5000*t*t))*exp(-6*t)', 0.17) },
  { id: 'syn-powerup', name: 'Power-up', tags: ['win', 'hype', 'level up', 'game'], graph: ev(notes([[523, 0, 0.08], [659, 0.08, 0.08], [784, 0.16, 0.08], [1047, 0.24, 0.08], [1319, 0.32, 0.35]], SQ, 0.18), 0.68) },
  { id: 'syn-gameover', name: '8-bit game over', tags: ['fail', 'sad', 'game', 'flop'], graph: ev(notes([[784, 0, 0.22], [740, 0.25, 0.22], [698, 0.5, 0.22], [659, 0.75, 0.8]], SQ, 0.16, { vibrato: true }), 1.56) },
  { id: 'syn-tada', name: 'Ta-da!', tags: ['win', 'reveal', 'party', 'must watch'], graph: `${ev(`${notes([[523, 0, 0.1], [659, 0.1, 0.1], [784, 0.2, 0.1]], HARM, 0.25)}+between(t,0.3,1.6)*0.13*min(1,(t-0.3)*30)*exp(-1.4*(t-0.3))*(${HARM('523')}+${HARM('659')}+${HARM('784')}+${HARM('1047')})`, 1.6)},lowpass=f=4000` },
  { id: 'syn-zip', name: 'Cartoon zip / run', tags: ['fast', 'run', 'cartoon', 'escape'], graph: ev('0.5*sin(2*PI*(300*mod(t,0.12)+9000*mod(t,0.12)*mod(t,0.12)))*lt(t,0.6)', 0.62) },
  { id: 'syn-glitch', name: 'Glitch', tags: ['error', 'glitch', 'weird', 'plot twist'], graph: ev('0.45*sgn(sin(2*PI*(300+1700*abs(sin(37*floor(t*28))))*t))*gt(sin(91*floor(t*28)),-0.3)', 0.6) },
  { id: 'syn-kaching', name: 'Ka-ching (cash)', tags: ['money', 'box office', 'win'], graph: ev('0.5*NZ*exp(-80*t)+gte(t,0.07)*(0.4*sin(2*PI*2637*t)+0.3*sin(2*PI*3951*t))*exp(-4*(t-0.07))', 1.3) },
  { id: 'syn-bonk', name: 'Bonk', tags: ['hit', 'fail', 'silly', 'cartoon'], graph: ev('0.9*sin(2*PI*(420*t-500*t*t))*exp(-22*t)+0.4*sin(2*PI*1260*t)*exp(-45*t)', 0.35) },
  { id: 'syn-woodblock', name: 'Wood block', tags: ['beat', 'tick', 'joke'], graph: ev('0.8*sin(2*PI*820*t)*exp(-40*t)+0.4*sin(2*PI*1640*t)*exp(-60*t)', 0.25) },
  { id: 'syn-riser', name: 'Tension riser', tags: ['suspense', 'reveal', 'build-up', 'scary'], graph: `${ev('(0.25*NZ+0.3*sin(2*PI*(200*t+200*t*t)))*pow(t/2.5,2)', 2.5)},highpass=f=150` },
  { id: 'syn-braam', name: 'Braam (movie trailer hit)', tags: ['drama', 'epic', 'trailer', 'shock'], graph: `${ev('0.18*min(1,t*25)*exp(-0.9*t)*(2*(t*55-floor(t*55+0.5))+2*(t*55.6-floor(t*55.6+0.5))+2*(t*82.4-floor(t*82.4+0.5))+2*(t*110.3-floor(t*110.3+0.5)))', 3)},lowpass=f=900,aecho=0.8:0.6:120:0.35` },
  { id: 'syn-slap', name: 'Slap', tags: ['hit', 'angry', 'reality check'], graph: `${ev('0.95*NZ*exp(-45*t)', 0.2)},bandpass=f=2200:t=h:w=2500` },
  { id: 'syn-squeak', name: 'Toy squeak', tags: ['cute', 'silly', 'cartoon'], graph: ev('0.5*sin(2*PI*(1800+600*sin(2*PI*9*t))*t)*sin(PI*t/0.35)', 0.35) },
  { id: 'syn-shutter', name: 'Camera shutter', tags: ['photo', 'screenshot', 'snap'], graph: `${ev('0.9*NZ*(exp(-90*t)+gte(t,0.09)*exp(-70*(t-0.09)))', 0.3)},highpass=f=1200` },
  { id: 'syn-thump', name: 'Mass thump (dhoom)', tags: ['mass', 'hype', 'hero', 'boom'], graph: `${ev('0.95*sin(2*PI*(62*t+20*(1-exp(-25*t))))*exp(-3*t)+0.4*NZ*exp(-120*t)', 1.2)},lowpass=f=600` },
  { id: 'syn-sparkle', name: 'Sparkle', tags: ['love', 'magic', 'beautiful', 'appear'], graph: ev([2093, 2637, 3136, 4186, 3520].map((f, i) => `gte(t,${i * 0.07})*0.22*sin(2*PI*${f}*t)*exp(-6*(t-${i * 0.07}))`).join('+'), 1.2) },
  { id: 'syn-fall-boom', name: 'Cartoon fall + boom', tags: ['fail', 'flop', 'cartoon', 'fall'], graph: `${ev('0.5*lt(t,1.1)*sin(2*PI*(2100*t-850*t*t))*min(1,t*20)', 1.1)},apad=pad_dur=1.4[a];${ev('0.95*sin(2*PI*46*t+9*(1-exp(-12*t)))*exp(-2*t)+0.4*NZ*exp(-60*t)', 1.4)},lowpass=f=800,adelay=1100:all=1[b];[a][b]amix=inputs=2:normalize=0:duration=longest[out0]` },
  // ── Indian flavour ──
  { id: 'syn-in-tabla', cat: 'Indian flavour', name: 'Tabla “dha”', tags: ['tabla', 'indian', 'beat', 'accent'], graph: ev(`${drum(0, 70, 40, 6, 0.8)}+${tap(0, 400)}`, 0.8) },
  { id: 'syn-in-tabla-roll', cat: 'Indian flavour', name: 'Tabla roll (tirakita dha)', tags: ['tabla', 'indian', 'laugh', 'joke', 'punchline'], graph: ev(`${[0, 0.09, 0.18, 0.27, 0.36, 0.45].map((s, i) => tap(s, [420, 520, 380][i % 3], 0.45)).join('+')}+${drum(0.56, 70, 40, 5, 0.85)}+${tap(0.56, 400)}`, 1.4) },
  { id: 'syn-in-dhol', cat: 'Indian flavour', name: 'Dhol hit (dhoom dhoom taka dhoom)', tags: ['dhol', 'indian', 'mass', 'shock', 'hype'], graph: `${ev(`${[0, 0.28, 0.75].map(s => drum(s, 95, -30, 7, 0.9)).join('+')}+${[0.5, 0.62].map(s => tap(s, 300, 0.55)).join('+')}`, 1.5)},alimiter=limit=0.9` },
  { id: 'syn-in-kuthu', cat: 'Indian flavour', name: 'Kuthu beat', tags: ['kuthu', 'tamil', 'mass', 'hype', 'dance', 'party'], graph: `${ev(`${[0, 0.3, 0.45, 0.75, 1.05, 1.2].map(s => drum(s, 100, -35, 9, 0.85)).join('+')}+${[0.15, 0.6, 0.9, 1.35, 1.42].map(s => tap(s, 520, 0.5)).join('+')}`, 1.75)},alimiter=limit=0.9` },
  { id: 'syn-in-whistle', cat: 'Indian flavour', name: 'Theatre whistle', tags: ['whistle', 'tamil', 'mass', 'hype', 'win', 'hero'], graph: ev("between(t,0,0.6)*0.5*sin(2*PI*(2600*t+450*t*t)+3*sin(2*PI*28*t))*min(1,t*30)*min(1,(0.6-t)*14)+between(t,0.75,1.6)*0.5*sin(2*PI*(2500*(t-0.75)+520*(t-0.75)*(t-0.75))+3*sin(2*PI*30*t))*min(1,(t-0.75)*30)*min(1,(1.6-t)*10)", 1.65) },
  { id: 'syn-in-bell', cat: 'Indian flavour', name: 'Temple bell', tags: ['bell', 'temple', 'indian', 'love', 'respect', 'win'], graph: ev('0.45*sin(2*PI*520*t)*exp(-1.2*t)+0.3*sin(2*PI*1310*t)*exp(-1.8*t)+0.18*sin(2*PI*2150*t)*exp(-2.5*t)+0.1*sin(2*PI*3070*t)*exp(-3.5*t)', 3) },
  { id: 'syn-in-tanpura', cat: 'Indian flavour', name: 'Tanpura drone', tags: ['tanpura', 'indian', 'thinking', 'calm', 'classic'], graph: `${ev(`0.11*(${HARM('130.81')}+0.7*${HARM('196')}+0.6*${HARM('261.63')}+0.5*${HARM('131.5')})*min(1,t/0.8)*min(1,(3-t)/0.8)`, 3)},lowpass=f=3000` },
  { id: 'syn-in-veena', cat: 'Indian flavour', name: 'Veena phrase (rising)', tags: ['veena', 'indian', 'love', 'beautiful', 'classic'], graph: `${ev(notes([[261.63, 0, 0.35], [329.63, 0.3, 0.35], [392, 0.6, 1.3]], HARM, 0.3, { vibrato: true, decay: 2.2 }), 1.95)},lowpass=f=4500` },
  { id: 'syn-in-veena-sad', cat: 'Indian flavour', name: 'Veena phrase (sad, falling)', tags: ['veena', 'indian', 'sad', 'emotional'], graph: `${ev(notes([[392, 0, 0.45], [311.13, 0.45, 0.45], [277.18, 0.9, 0.45], [261.63, 1.35, 1.5]], HARM, 0.3, { vibrato: true, decay: 1.6 }), 2.9)},lowpass=f=3800` },
  // ── soft, for emotional films ──
  { id: 'syn-soft-piano', cat: 'Soft & emotional', name: 'Soft piano notes', tags: ['piano', 'soft', 'emotional', 'love', 'gentle'], graph: ev(notes([[523.25, 0, 1.0], [783.99, 0.25, 1.6]], SINE2, 0.34, { decay: 2.6 }), 1.9) },
  { id: 'syn-soft-swell', cat: 'Soft & emotional', name: 'Warm swell', tags: ['pad', 'soft', 'emotional', 'goosebumps', 'sad'], graph: ev('0.12*(sin(2*PI*196*t)+sin(2*PI*246.94*t)+sin(2*PI*293.66*t)+0.5*sin(2*PI*392*t))*pow(sin(PI*t/2.6),2)', 2.6) },
  { id: 'syn-cuckoo', name: 'Cuckoo (crazy)', tags: ['silly', 'crazy', 'mad'], graph: ev(notes([[784, 0, 0.18], [622, 0.22, 0.3], [784, 0.62, 0.18], [622, 0.84, 0.3]], f => `sin(2*PI*${f}*t)`, 0.5, { decay: 3 }), 1.2) },
];

export function synthArgs(def: SynthDef, out: string): string[] {
  return ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', def.graph, '-af', 'alimiter=limit=0.89,aresample=48000', '-ac', '2', '-b:a', '160k', out];
}

/* ───────────────────────── Kenney CC0 packs ───────────────────────── */

export const KENNEY_PACKS: Array<{ slug: string; cat: string; tags: string[] }> = [
  { slug: 'interface-sounds', cat: 'Pops & clicks', tags: ['pop', 'click', 'ui'] },
  { slug: 'ui-audio', cat: 'Pops & clicks', tags: ['click', 'ui'] },
  { slug: 'impact-sounds', cat: 'Hits & bonks', tags: ['hit', 'impact'] },
  { slug: 'digital-audio', cat: 'Arcade & sci-fi', tags: ['game', 'digital', 'arcade'] },
  { slug: 'sci-fi-sounds', cat: 'Arcade & sci-fi', tags: ['sci-fi', 'space'] },
  { slug: 'music-jingles', cat: 'Jingles', tags: ['jingle', 'music', 'sting'] },
  { slug: 'voiceover-pack', cat: 'Voice lines', tags: ['voice', 'announcer'] },
  { slug: 'voiceover-pack-fighter', cat: 'Voice lines', tags: ['voice', 'announcer', 'fight'] },
  { slug: 'casino-audio', cat: 'Cards, dice & coins', tags: ['casino', 'cards', 'money'] },
  { slug: 'rpg-audio', cat: 'Cards, dice & coins', tags: ['rpg', 'foley'] },
];

/** Name-based moods for Kenney files (so the AI's "fail" moment can also use a "game over" voice line). */
const KENNEY_MOODS: Array<[RegExp, string[]]> = [
  [/game_over|mission_failed|loser|error|lowDown|zapThreeToneDown|time_over/i, ['fail']],
  [/congratulations|mission_completed|winner|flawless|new_highscore|objective_achieved|level_up|confirmation|powerUp|correct/i, ['win']],
  [/combo|multi|fight|begin|go_go|ready|power_up|phaserUp|zapThreeToneUp|highUp/i, ['hype']],
  [/question|hurry_up|tick/i, ['thinking']],
  [/glitch|scratch|computerNoise/i, ['shock']],
  [/explosion|impactPunch|impactMetal_heavy|impactBell|lowFrequency/i, ['shock', 'boom']],
  [/coins|chip|handleCoins/i, ['money']],
  [/sudden_death|prepare_yourself|final_round|forceField/i, ['scary']],
  [/its_a_tie|it's_a_tie|tie/i, ['annoyed']],
  [/jingles_SAX/i, ['laugh']],
  [/jingles_PIZZI/i, ['silly']],
];

const human = (s: string) => s.replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\s+/g, ' ').trim().replace(/^./, c => c.toUpperCase());

/** A sound file inside a Kenney zip → library entry (or null when it isn't a usable sound). */
export function kenneyEntry(pack: (typeof KENNEY_PACKS)[number], zipPath: string): Omit<FunItem, 'file'> | null {
  if (!/\.(ogg|wav|mp3)$/i.test(zipPath)) return null;
  const base = zipPath.split('/').pop()!.replace(/\.(ogg|wav|mp3)$/i, '');
  if (/^preview$/i.test(base) || /footstep/i.test(base) || /kill/i.test(base)) return null; // no footsteps / violent lines
  const folder = zipPath.split('/').slice(-2, -1)[0] || '';
  const voice = /^(male|female)$/i.test(folder) ? ` (${folder.toLowerCase()})` : '';
  const slugName = `${folder}-${base}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const moods = KENNEY_MOODS.filter(([re]) => re.test(base)).flatMap(([, m]) => m);
  return {
    id: `k-${pack.slug}-${slugName}`.slice(0, 90),
    kind: 'sound',
    name: human(base.replace(/^jingles_/, 'Jingle ')) + voice,
    cat: pack.cat,
    tags: [...new Set([...pack.tags, ...moods])],
    source: 'kenney',
    license: 'CC0 (Kenney.nl)',
  };
}

/* ───────────────────────── Noto animated emoji (CC BY 4.0) ───────────────────────── */

export const NOTO_API = 'https://googlefonts.github.io/noto-emoji-animation/data/api.json';
export const notoGifUrl = (cp: string) => `https://fonts.gstatic.com/s/e/notoemoji/latest/${cp}/512.gif`;
export interface NotoIcon { codepoint: string; tags?: string[]; categories?: string[]; popularity?: number }

export function notoEntry(icon: NotoIcon): Omit<FunItem, 'file'> | null {
  if (!icon?.codepoint || /1f3f[b-f]/.test(icon.codepoint)) return null; // skip skin-tone copies
  const tags = (icon.tags || []).map(t => t.replace(/:/g, '').trim()).filter(Boolean);
  const moods = MOOD_IDS.filter(m => (STICKER_MOODS[m] || []).includes(icon.codepoint));
  return {
    id: `e-${icon.codepoint}`,
    kind: 'sticker',
    name: human(tags[0] || icon.codepoint),
    cat: icon.categories?.[0] || 'Emoji',
    tags: [...new Set([...tags.flatMap(t => t.split('-')), ...moods])],
    source: 'noto',
    license: 'CC BY 4.0 — Animated emoji by Google (Noto)',
  };
}

/** GIF → small VP9 WebM with transparency (≈60 KB instead of 1 MB) + a still PNG for the picker grid. */
export function stickerArgs(gif: string, webm: string, png: string, width = 360): string[] {
  return ['-hide_banner', '-loglevel', 'error', '-y', '-i', gif,
    '-filter_complex', `[0:v]fps=24,scale=${width}:-2:flags=lanczos,format=yuva420p,split[a][b];` + '[b]select=eq(n\\,12),scale=128:-2[p]',
    '-map', '[a]', '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '36', '-deadline', 'good', '-cpu-used', '4', '-an', webm,
    '-map', '[p]', '-frames:v', '1', png];
}

/* ───────────────────────── moods: what the AI's "funny moment" turns into ───────────────────────── */

export const STICKER_MOODS: Record<Mood, string[]> = {
  laugh: ['1f602', '1f923', '1f606', '1f605', '1f639'],
  shock: ['1f631', '1f92f', '1f633', '1f62e', '1f640', '1f62f'],
  cringe: ['1f62c', '1f648', '1fae3', '1f974', '1f605'],
  sad: ['1f62d', '1f622', '1f97a', '1f494', '1f972'],
  hype: ['1f525', '1f4af', '1f389', '1f929', '1f4a5', '26a1'],
  love: ['1f60d', '1f970', '2764_fe0f', '1f496', '1f498', '1f63b'],
  thinking: ['1f914', '1f9d0', '1f928', '1fae1'],
  annoyed: ['1f644', '1f612', '1f611', '1f629', '1f926'],
  scary: ['1f47b', '1f480', '1f628', '1f631', '1f630'],
  win: ['1f3c6', '1f38a', '1f389', '1f44f', '1f64c', '1f60e'],
  fail: ['1f480', '1f921', '1f4a9', '1f44e', '1f62b'],
  boring: ['1f634', '1f971', '1f62a', '1f610'],
  money: ['1f911', '1f4b8', '1f4b0', '1f4b5'],
  angry: ['1f621', '1f92c', '1f624', '1f620'],
};

export const SOUND_MOODS: Record<Mood, string[]> = {
  laugh: ['syn-in-tabla-roll', 'syn-rimshot', 'syn-boing', 'syn-cuckoo'],
  shock: ['syn-in-dhol', 'syn-boom', 'syn-dun-dun', 'syn-scratch'],
  cringe: ['syn-crickets', 'syn-sad-trombone', 'syn-glitch'],
  sad: ['syn-in-veena-sad', 'syn-soft-swell', 'syn-sad-trombone'],
  hype: ['syn-in-kuthu', 'syn-in-whistle', 'syn-in-dhol', 'syn-thump'],
  love: ['syn-in-veena', 'syn-in-bell', 'syn-soft-piano', 'syn-sparkle'],
  thinking: ['syn-in-tanpura', 'syn-ticktock'],
  annoyed: ['syn-wrong', 'syn-bonk', 'syn-crickets'],
  scary: ['syn-dun-dun', 'syn-heartbeat', 'syn-riser', 'syn-braam'],
  win: ['syn-in-whistle', 'syn-in-bell', 'syn-tada', 'syn-correct'],
  fail: ['syn-sad-trombone', 'syn-fall-boom', 'syn-wrong', 'syn-gameover'],
  boring: ['syn-crickets', 'syn-ticktock'],
  money: ['syn-kaching'],
  angry: ['syn-slap', 'syn-thump', 'syn-bonk'],
};

/* ───────────────────────── GIPHY (reaction GIFs, with your own free API key) ───────────────────────── */

export interface GiphyHit { id: string; title: string; preview: string; kind: 'gifs' | 'stickers'; /** direct file (MP4, or GIF for transparent stickers) */ file?: string }
/** GIPHY search answer → what the picker shows. */
export function giphyHits(body: unknown, kind: 'gifs' | 'stickers'): GiphyHit[] {
  const data = (body as { data?: unknown[] })?.data;
  return (Array.isArray(data) ? data : [])
    .map((d: any) => ({ id: String(d?.id || ''), title: String(d?.title || '').slice(0, 80), preview: String(d?.images?.fixed_width_small?.url || d?.images?.fixed_width?.url || ''), kind, file: String((kind === 'stickers' ? d?.images?.original?.url : d?.images?.original?.mp4 || d?.images?.original?.url) || '') || undefined }))
    .filter(h => /^[A-Za-z0-9]{6,40}$/.test(h.id) && h.preview.startsWith('https://'));
}

const GENERIC = new Set(['indian', 'india', 'tamil', 'bollywood', 'kollywood', 'reaction', 'reactions', 'gif', 'scene', 'look', 'face', 'the', 'a', 'of', 'and', 'style', 'serious', 'happy']);
/**
 * GIPHY answers every search with something. Keep only results whose title really mentions the actor or the feeling
 * that was asked for ("rajinikanth salute" → a title with "rajinikanth" or "salute"), best matches first.
 */
export function matchingHits(query: string, hits: GiphyHit[]): GiphyHit[] {
  const want = query.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2 && !GENERIC.has(w));
  if (!want.length) return hits;
  const score = (h: GiphyHit) => { const t = h.title.toLowerCase(); return want.filter(w => t.includes(w)).length; };
  return hits.map((h, i) => ({ h, s: score(h), i })).filter(x => x.s > 0).sort((a, b) => b.s - a.s || a.i - b.i).map(x => x.h);
}

/** What to search GIPHY for when the AI gave no phrase (or it found nothing) — Indian reactions first. */
export const GIF_QUERIES: Record<Mood, string[]> = {
  laugh: ['indian laugh reaction', 'tamil comedy laugh', 'bollywood laughing'],
  shock: ['indian shocked reaction', 'tamil shock reaction', 'bollywood shocked'],
  cringe: ['indian cringe reaction', 'indian awkward'],
  sad: ['indian crying reaction', 'bollywood crying'],
  hype: ['tamil mass', 'indian celebration dance', 'rajinikanth style'],
  love: ['bollywood love reaction', 'indian blushing'],
  thinking: ['indian thinking reaction', 'indian confused'],
  annoyed: ['indian facepalm', 'indian annoyed reaction'],
  scary: ['indian scared reaction', 'bollywood scared'],
  win: ['indian clapping', 'indian whistle celebration'],
  fail: ['indian disappointed reaction', 'indian facepalm'],
  boring: ['indian bored reaction', 'indian yawn'],
  money: ['bollywood money', 'indian money rain'],
  angry: ['indian angry reaction', 'tamil angry'],
};

/* ───────────────────────── Freesound: real recorded Indian instruments + crowd reactions (CC0 only) ───────────────────────── */

/** [search, moods it suits, group] — only public-domain (CC0) results are taken. */
export const FREESOUND_QUERIES: Array<[string, Mood[], string]> = [
  ['tabla', ['laugh'], 'Indian instruments'], ['tabla tihai', ['win'], 'Indian instruments'], ['dhol', ['hype'], 'Indian instruments'], ['dholak', ['hype', 'laugh'], 'Indian instruments'],
  ['mridangam', ['hype'], 'Indian instruments'], ['thavil', ['hype', 'win'], 'Indian instruments'], ['nadaswaram', ['win'], 'Indian instruments'], ['shehnai', ['win', 'love'], 'Indian instruments'],
  ['sitar', ['love'], 'Indian instruments'], ['veena', ['love'], 'Indian instruments'], ['sarangi', ['sad'], 'Indian instruments'], ['bansuri flute', ['sad', 'love'], 'Indian instruments'],
  ['tanpura', ['thinking'], 'Indian instruments'], ['harmonium', ['love'], 'Indian instruments'], ['ghungroo', ['love'], 'Indian instruments'], ['temple bell', ['win', 'love'], 'Indian instruments'],
  ['conch shankh', ['hype', 'win'], 'Indian instruments'], ['indian drums', ['hype', 'shock'], 'Indian instruments'],
  ['crowd cheer', ['win', 'hype'], 'Crowd & reactions'], ['crowd whistle', ['hype'], 'Crowd & reactions'], ['audience laugh', ['laugh'], 'Crowd & reactions'], ['audience gasp', ['shock'], 'Crowd & reactions'],
  ['applause', ['win'], 'Crowd & reactions'], ['crowd aww', ['sad', 'love'], 'Crowd & reactions'], ['crowd boo', ['fail', 'annoyed'], 'Crowd & reactions'], ['kids laughing', ['laugh'], 'Crowd & reactions'],
  ['dramatic hit', ['shock'], 'Crowd & reactions'], ['suspense sting', ['scary', 'thinking'], 'Crowd & reactions'],
];
export interface FreesoundHit { id: number; name: string; duration: number; username: string; mp3: string }
export function freesoundHits(body: unknown): FreesoundHit[] {
  const results = (body as { results?: unknown[] })?.results;
  return (Array.isArray(results) ? results : [])
    .map((r: any) => ({ id: Number(r?.id), name: String(r?.name || '').replace(/\.(wav|mp3|ogg|aiff?|flac)$/i, '').replace(/[_-]+/g, ' ').slice(0, 60), duration: Number(r?.duration) || 0, username: String(r?.username || ''), mp3: String(r?.previews?.['preview-hq-mp3'] || '') }))
    .filter(h => Number.isInteger(h.id) && h.id > 0 && h.duration >= 0.25 && h.duration <= 9 && /^https:\/\/[a-z0-9.-]*freesound\.org\//.test(h.mp3));
}

/* ───────────────────────── one file with many sounds (a "sound pack") ───────────────────────── */

/** ffmpeg silencedetect log → silent stretches [start, end] (a silence still open at the end runs to `duration`). */
export function parseSilences(log: string, duration: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let open: number | null = null;
  for (const line of log.split(/\r?\n/)) {
    const s = /silence_start:\s*(-?[\d.]+)/.exec(line);
    if (s) { open = Math.max(0, Number(s[1])); continue; }
    const e = /silence_end:\s*([\d.]+)/.exec(line);
    if (e && open !== null) { out.push([open, Number(e[1])]); open = null; }
  }
  if (open !== null && open < duration) out.push([open, duration]);
  return out;
}

/** The sounds between the silences: each at least `min` s long, at most `max` s (longer stretches are cut short), with a little air around it. */
export function packPieces(silences: Array<[number, number]>, duration: number, o: { min?: number; max?: number; pad?: number; limit?: number } = {}) {
  const { min = 0.2, max = 15, pad = 0.05, limit = 200 } = o;
  const regions: Array<[number, number]> = [];
  let cursor = 0;
  for (const [s, e] of [...silences].sort((a, b) => a[0] - b[0])) {
    if (s > cursor) regions.push([cursor, s]);
    cursor = Math.max(cursor, e);
  }
  if (duration > cursor) regions.push([cursor, duration]);
  return regions
    .filter(([s, e]) => e - s >= min)
    .slice(0, limit)
    .map(([s, e]) => {
      const start = Math.max(0, s - pad);
      const end = Math.min(duration, e + pad, start + max);
      return { start: +start.toFixed(3), end: +end.toFixed(3) };
    });
}

/** Prompt for naming + sorting a batch of sounds (or meme video clips) cut from one file. */
export const PACK_PROMPT = (n: number, fileName: string, kind: 'sound' | 'clip' = 'sound') => kind === 'clip'
  ? `Below are ${n} short meme VIDEO clips, cut one by one from a compilation ("${fileName}") that an Indian (Tamil) film-review creator cuts into Instagram Reels as reactions (comedy actors' reactions, film dialogue moments, viral meme clips).
You get (1) ONE audio track with all ${n} clips' sound one after another and a time list, and (2) ONE picture: a grid with a frame from the middle of each clip, in order left→right, then top→bottom, 5 per row.
For EACH clip give a short clear name (max 6 words; if you recognise the actor, film, dialogue or meme, say it — e.g. "Vadivelu 'ennada idhu' reaction") and the ONE moment it fits best: ${MOOD_IDS.join(', ')} — or "" if none (a title card, blank or unclear clip).
Return ONLY JSON: {"sounds": [{"n": 1, "name": "…", "mood": "…"}, …]} with one entry per clip, n = its number.`
  : `Below are ${n} short sounds, cut one by one from a sound pack ("${fileName}") that an Indian (Tamil) film-review creator uses in Instagram Reels — meme sounds, dialogue bits, BGM stings, reactions, effects.
For EACH sound give a short clear name (max 5 words; if it is a known film dialogue, meme or tune, say which — e.g. the actor / film / meme name) and the ONE moment it fits best: ${MOOD_IDS.join(', ')} — or "" if none (e.g. it is silence, noise or speech that is not a reaction).
Return ONLY JSON: {"sounds": [{"n": 1, "name": "…", "mood": "…"}, …]} with one entry per sound, n = its number.`;

/** The AI's answer for a batch → name + mood per sound number (1-based); anything missing or unknown is left empty. */
export function readPackTags(raw: unknown, n: number): Array<{ name: string; mood: Mood | '' }> {
  const list = (raw as { sounds?: unknown[] })?.sounds;
  const out = Array.from({ length: n }, () => ({ name: '', mood: '' as Mood | '' }));
  for (const x of Array.isArray(list) ? list : []) {
    const k = Number((x as any)?.n) - 1;
    if (!Number.isInteger(k) || k < 0 || k >= n) continue;
    const name = String((x as any)?.name ?? '').trim().slice(0, 60);
    const mood = String((x as any)?.mood ?? '');
    out[k] = { name, mood: (MOOD_IDS as readonly string[]).includes(mood) ? (mood as Mood) : '' };
  }
  return out;
}

/** ffmpeg blackdetect log → black stretches [start, end] (a black gap between clips counts like a silence). */
export function parseBlacks(log: string): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const m of log.matchAll(/black_start:\s*([\d.]+)\s+black_end:\s*([\d.]+)/g)) out.push([Number(m[1]), Number(m[2])]);
  return out;
}
/** ffmpeg showinfo log (after a scene-change select) → times of hard cuts. */
export function parseScenes(log: string): number[] {
  return [...log.matchAll(/\[Parsed_showinfo[^\]]*\][^\n]*?pts_time:\s*([\d.]+)/g)].map(m => Number(m[1])).filter(Number.isFinite).sort((a, b) => a - b);
}

/**
 * Where the meme clips are in a compilation video: between the silent / black gaps. A stretch longer than `max` is split
 * at a hard cut (scene change) so each clip stays short; with no cut nearby it is cut at `max`.
 */
export function clipPieces(gaps: Array<[number, number]>, scenes: number[], duration: number, o: { min?: number; max?: number; limit?: number } = {}) {
  const { min = 0.8, max = 20, limit = 200 } = o;
  let regions = packPieces(gaps, duration, { min, max: Number.POSITIVE_INFINITY, pad: 0.04, limit: 10000 }).map(p => [p.start, p.end] as [number, number]);
  if (!regions.length) regions = [[0, duration]];
  const out: Array<{ start: number; end: number }> = [];
  for (const [s, e] of regions) {
    let cur = s;
    while (e - cur > max) {
      const cands = scenes.filter(t => t > cur + min && t <= cur + max && e - t >= min);
      const cut = cands.length ? cands[cands.length - 1] : cur + max;
      out.push({ start: +cur.toFixed(3), end: +cut.toFixed(3) });
      cur = cut;
    }
    if (e - cur >= min) out.push({ start: +cur.toFixed(3), end: +e.toFixed(3) });
  }
  return out.slice(0, limit);
}

/** Store one meme clip: at most 720 px, 30 fps, H.264 + AAC, sound levelled (silent track added if it has none). */
export function clipStoreArgs(src: string, start: number, len: number, out: string, hasAudio: boolean): string[] {
  const t = len.toFixed(3);
  return ['-hide_banner', '-loglevel', 'error', '-y', '-ss', start.toFixed(3), '-t', t, '-i', src,
    ...(hasAudio ? [] : ['-f', 'lavfi', '-t', t, '-i', 'anullsrc=r=48000:cl=stereo']),
    '-map', '0:v:0', '-map', hasAudio ? '0:a:0' : '1:a:0',
    '-vf', "scale='min(720,iw)':'min(720,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,fps=30,format=yuv420p,setsar=1",
    '-af', hasAudio ? `loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,afade=t=in:d=0.02,afade=t=out:st=${Math.max(0, len - 0.05).toFixed(3)}:d=0.05` : 'anull',
    '-t', t, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', out];
}

/** What a dropped file is, from its extension + what ffmpeg sees in it. */
export type DropRoute = 'zip' | 'sticker' | 'sound' | 'sound-pack' | 'clip' | 'clip-pack' | 'reject';
export function dropRoute(ext: string, probe: { duration: number | null; hasAudio: boolean; hasVideo: boolean } | null): { route: DropRoute; why?: string } {
  if (ext === '.zip') return { route: 'zip' };
  if (['.gif', '.png', '.jpg', '.jpeg', '.webp'].includes(ext)) return { route: 'sticker' };
  if (!probe || !probe.duration) return { route: 'reject', why: 'couldn’t be read (not a sound, video, GIF, picture or ZIP?)' };
  const d = probe.duration;
  if (!probe.hasVideo) {
    if (!probe.hasAudio) return { route: 'reject', why: 'has no sound or picture' };
    return { route: d <= 12 ? 'sound' : 'sound-pack' };
  }
  if (!probe.hasAudio) return d <= 10 ? { route: 'sticker' } : { route: 'reject', why: 'is a long video with no sound — meme clips need their sound (silent GIF-like videos must be under 10 s)' };
  return { route: d <= 20 ? 'clip' : 'clip-pack' };
}

/** Effects after an inserted clip move later by the clip's length; one that would run into the clip is cut short. */
export function shiftForInserts<T extends { at: number; dur?: number }>(fun: T[], inserts: Array<{ t: number; dur: number }>): T[] {
  const ins = [...inserts].sort((a, b) => a.t - b.t);
  return fun.map(x => {
    const shift = ins.filter(i => i.t <= x.at + 1e-6).reduce((a, i) => a + i.dur, 0);
    const next = ins.find(i => i.t > x.at + 1e-6);
    const y = { ...x, at: x.at + shift };
    if (next && x.dur != null && x.at + x.dur > next.t) y.dur = Math.max(0.3, next.t - x.at);
    return y;
  });
}

/** Prompt for sorting your own uploads: what mood is this sound / picture for? */
export const TAG_PROMPT = (kind: 'sound' | 'picture', fileName: string) => `This ${kind === 'sound' ? 'is a short sound effect / meme sound' : 'picture is one frame of a reaction GIF'} that an Indian film-review creator wants to use in Instagram Reels (file name: "${fileName}").
Return ONLY JSON: {"name": "a short clear name, max 5 words${kind === 'sound' ? ' (if it is a known dialogue or tune, say which)' : ''}", "mood": "the ONE moment it fits best: ${MOOD_IDS.join(', ')} — or \"\" if none"}`;

/* ───────────────────────── timing + ffmpeg ───────────────────────── */

/**
 * A time in the ORIGINAL recording → the time in the finished Reel (pieces are joined back to back).
 * A moment that falls in a cut-out part moves to the start of the next kept piece; after the last piece → null.
 */
export function mapTime(t: number, pieces: Array<{ start: number; end: number }>): number | null {
  let off = 0;
  for (const p of pieces) {
    if (t < p.start) return Math.round(off * 100) / 100;
    if (t <= p.end) return Math.round((off + t - p.start) * 100) / 100;
    off += p.end - p.start;
  }
  return null;
}

/** One effect in the finished Reel (times already mapped to the Reel's timeline). */
export type FunRender =
  | { kind: 'sound'; file: string; at: number; volume: number }
  /** a reaction GIF shown as its own picture: fills a rectangle (the whole screen, or the film half) — never floats over you */
  | { kind: 'panel'; file: string; at: number; dur: number; x: number; y: number; w: number; h: number; video: boolean }
  | { kind: 'sticker'; file: string; at: number; dur: number; x: number; y: number; size: number; video: boolean };

/**
 * Inputs + filters for the effects, appended to the final pass.
 * Stickers pop in (grow from 50 % in 0.15 s); sounds are delayed to their moment and mixed over the voice.
 */
export function funGraph(fun: FunRender[], firstInput: number, video: string, voice: string) {
  const args: string[] = [];
  const f: string[] = [];
  let n = firstInput;
  let v = video;
  const sounds: string[] = [];
  fun.forEach((x, i) => {
    const at = Math.max(0, x.at).toFixed(2);
    if (x.kind === 'panel') {
      if (x.video) args.push('-c:v', 'libvpx-vp9', '-stream_loop', '-1', '-t', x.dur.toFixed(2), '-i', x.file);
      else args.push('-loop', '1', '-framerate', '30', '-t', x.dur.toFixed(2), '-i', x.file);
      const w = Math.round(x.w / 2) * 2;
      const h = Math.round(x.h / 2) * 2;
      // the GIF whole, on a blurred darker copy of itself that fills the rectangle
      f.push(`[${n}:v]fps=30,format=yuv420p,setpts=PTS-STARTPTS+${at}/TB,split[ga${i}][gb${i}]`,
        `[ga${i}]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},boxblur=20:2,eq=brightness=-0.2[gg${i}]`,
        `[gb${i}]scale=${w}:${h}:force_original_aspect_ratio=decrease[gf${i}]`,
        `[gg${i}][gf${i}]overlay=(W-w)/2:(H-h)/2[fx${i}]`);
      f.push(`${v}[fx${i}]overlay=x=${Math.round(x.x)}:y=${Math.round(x.y)}:enable='between(t,${at},${(x.at + x.dur).toFixed(2)})':eof_action=pass[fv${i}]`);
      v = `[fv${i}]`;
    } else if (x.kind === 'sticker') {
      if (x.video) args.push('-c:v', 'libvpx-vp9', '-stream_loop', '-1', '-t', x.dur.toFixed(2), '-i', x.file);
      else args.push('-loop', '1', '-framerate', '30', '-t', x.dur.toFixed(2), '-i', x.file);
      const size = Math.round(x.size / 2) * 2;
      f.push(`[${n}:v]format=rgba,setpts=PTS-STARTPTS+${at}/TB,scale=w='trunc(${size}*min(1,0.5+3.3*(t-${at}))/2)*2':h=-2:eval=frame[fx${i}]`);
      const end = (x.at + x.dur).toFixed(2);
      f.push(`${v}[fx${i}]overlay=x='${Math.round(x.x * 1080)}-w/2':y='${Math.round(x.y * 1920)}-h/2':enable='between(t,${at},${end})':eof_action=pass[fv${i}]`);
      v = `[fv${i}]`;
    } else {
      args.push('-i', x.file);
      const ms = Math.round(x.at * 1000);
      f.push(`[${n}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${x.volume.toFixed(2)},adelay=${ms}|${ms}[fs${i}]`);
      sounds.push(`[fs${i}]`);
    }
    n++;
  });
  let a = voice;
  if (sounds.length) {
    f.push(`${voice}${sounds.join('')}amix=inputs=${sounds.length + 1}:duration=first:normalize=0[fxa]`);
    a = '[fxa]';
  }
  return { args, filters: f, video: v, audio: a, next: n };
}
