'use client';
/* eslint-disable @next/next/no-img-element -- local pictures */
import React, { useRef, useState } from 'react';
import { Captions, ClipboardPaste, Copy, Diamond, Layers, Loader2, Play, RotateCcw, Search, Trash2, Upload } from 'lucide-react';
import { BANDS, BLENDS, CUT, EASES, EFFECT_LIST, ENTERS, GRADE_KEYS, LOOKS, LOOPS, MOVES, RAMPS, SHAPES, TRANSITION_LIST, VOICES, playLen, poseAt, transitionDef, type Fx, type Grade, type Join, type Key } from '@/lib/pro-core';
import { API_BASE, apiFetch } from '@/lib/api';
import { errorText } from '@/lib/library';
import { useClock, type Clock, type Layer, type TextStyle, type WordMode } from '@/lib/reelTimeline';
import { LookDefs, TransitionTile } from './ProView';
import { CINE, cineOf } from '@/lib/cine';
import { FONTS } from './ReelStage';
import { ToolBtn } from './ReelTool';
import type { TextDesign, Tool } from '@/lib/reelTools';
import { placeOf, placed } from '@/lib/slideArt';

export type ProTab = 'parts' | 'place' | 'transition' | 'looks' | 'colour' | 'effects' | 'speed' | 'animate' | 'cutout' | 'sound' | 'text';
export interface Lut { id: string; name: string; matrix: number[] }
/** What the panel changes: a transition, a piece of the main track, something on top, or the whole Reel. */
export interface ProTarget {
  /** card = a cover or ending lying over the Reel */
  kind: 'join' | 'piece' | 'layer' | 'card' | 'reel';
  name: string;
  fx?: Fx;
  /** where it is in the Reel */
  at: number; len: number;
  layer?: Layer;
  isVideo?: boolean; hasAudio?: boolean;
  /** its file and the part of it (to listen to it, to write its captions) */
  src?: { ref: string; start: number; end: number };
  join?: Join; maxJoin?: number; afterId?: string;
  /** a slide: its texts and pictures can be changed one by one */
  opens?: boolean;
  /** pictures of the two pieces around a transition / of the piece */
  a?: string; b?: string;
}

const TAB_NAMES: Record<ProTab, string> = { parts: 'Words & pictures', place: 'Place & size', transition: 'Transitions', looks: 'Looks', colour: 'Colour', effects: 'Effects', speed: 'Speed', animate: 'Move', cutout: 'Cut-out & blend', sound: 'Sound', text: 'Text' };
export function proTabs(t: ProTarget): ProTab[] {
  if (t.kind === 'join') return ['transition'];
  if (t.kind === 'reel') return [...(t.afterId ? ['transition' as const] : []), 'looks', 'colour', 'effects', 'animate', 'text'];
  if (t.kind === 'piece') return [...(t.opens ? ['parts' as const] : []), 'place', 'looks', 'colour', 'effects', ...(t.isVideo ? ['speed' as const] : []), 'animate', ...(t.hasAudio ? ['sound' as const] : []), ...(t.afterId ? ['transition' as const] : [])];
  if (t.kind === 'card') return [...(t.opens ? ['parts' as const, 'place' as const] : []), 'looks', 'colour', 'effects', 'animate'];
  const l = t.layer!;
  if (l.kind === 'sound') return ['sound'];
  if (l.kind === 'text') return ['text', 'place', 'animate', 'cutout'];
  if (l.kind === 'adjust') return ['looks', 'colour', 'effects', 'animate'];
  return ['place', 'looks', 'colour', 'effects', ...(l.kind === 'video' ? ['speed' as const] : []), 'animate', 'cutout', ...(l.hasAudio ? ['sound' as const] : [])];
}

export const head = 'text-[11px] font-semibold text-slate-400';
export const sel = 'h-7 rounded-md border border-slate-700 bg-slate-950 px-1.5 text-xs text-slate-100';
export const btn = 'flex h-7 items-center gap-1 rounded-md bg-slate-800 px-2 font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40';
const tile = (on: boolean) => `overflow-hidden rounded-md border text-left text-[11px] ${on ? 'border-pink-500 bg-pink-600/20 text-white' : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'}`;
export const pill = (on: boolean) => `h-7 rounded-md px-2.5 text-xs ${on ? 'bg-pink-600 font-semibold text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`;
const groups = <T extends { group: string }>(l: T[]) => [...new Set(l.map(x => x.group))].map(g => ({ g, items: l.filter(x => x.group === g) }));

export function Slide({ label, value, min, max, step = 1, unit = '', zero, onStart, onChange }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; /** double click puts this back */ zero?: number; onStart: () => void; onChange: (v: number) => void }) {
  const shown = step < 1 ? value.toFixed(step < 0.1 ? 2 : 1) : String(Math.round(value));
  return (
    <label className="grid grid-cols-[84px_1fr_48px] items-center gap-2" onDoubleClick={() => { if (zero !== undefined) { onStart(); onChange(zero); } }} title={zero !== undefined ? 'Double-click to reset' : undefined}>
      <span className="truncate">{label}</span>
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value} onPointerDown={onStart} onKeyDown={e => { if (/^Arrow/.test(e.key) && !e.repeat) onStart(); }} onChange={e => onChange(Number(e.target.value))} className="w-full accent-pink-500" />
      <span className="text-right tabular-nums text-slate-400">{shown}{unit}</span>
    </label>
  );
}
export function Colour({ label, value, onStart, onChange }: { label: string; value: string; onStart: () => void; onChange: (v: string) => void }) {
  return <label className="flex items-center gap-1.5"><input type="color" aria-label={label} value={value} onPointerDown={onStart} onChange={e => onChange(e.target.value)} className="h-7 w-8 cursor-pointer rounded border border-slate-700 bg-transparent" /> {label}</label>;
}

/** Ready-made text designs (a click, then change anything). */
const TEXT_STYLES: Array<{ id: string; label: string; s: TextStyle; enter?: string; words?: WordMode }> = [
  { id: 'box', label: 'Boxed', s: {} },
  { id: 'trailer', label: 'Trailer', s: { font: 'cinzel', bg: '', color: '#f8e7c0', to: '#b8860b', caps: true, spacing: 12 }, enter: 'zoom' },
  { id: 'mass', label: 'Mass', s: { font: 'anton', bg: '', color: '#ffd400', strokeW: 12, stroke: '#000000', caps: true }, enter: 'stamp' },
  { id: 'neon', label: 'Neon', s: { font: 'monoton', bg: '', color: '#ffffff', glow: '#ff2bd6' }, enter: 'fade' },
  { id: 'comic', label: 'Comic', s: { font: 'bungee', bg: '', color: '#ffffff', strokeW: 14, stroke: '#1d4ed8' }, enter: 'elastic' },
  { id: 'horror', label: 'Horror', s: { font: 'creepster', bg: '', color: '#d11a2a', glow: '#5c0010' }, enter: 'fade' },
  { id: 'love', label: 'Romance', s: { font: 'pacifico', bg: '', color: '#ffd1dc', glow: '#b83260' }, enter: 'rise' },
  { id: 'type', label: 'Typed', s: { font: 'typewriter', bg: '#111111', color: '#f5f5f5' }, words: 'type' },
  { id: 'news', label: 'Headline', s: { font: 'oswald', bg: '#c1121f', color: '#ffffff', caps: true }, enter: 'left' },
  { id: 'minimal', label: 'Minimal', s: { font: 'poppins', bg: '', color: '#ffffff', spacing: 4 }, enter: 'fade' },
  { id: 'caption', label: 'Captions', s: { font: 'poppins', bg: '', color: '#ffffff', strokeW: 12, stroke: '#000000', caps: true, hi: '#facc15' }, words: 'karaoke' },
  { id: 'retro', label: 'Retro', s: { font: 'righteous', bg: '', color: '#ffe66d', to: '#ff6b6b', strokeW: 0 }, enter: 'bounce' },
];
const GRADE_LABEL: Record<(typeof GRADE_KEYS)[number], string> = { exposure: 'Exposure', contrast: 'Contrast', saturation: 'Saturation', temp: 'Warmth', tint: 'Tint', hue: 'Hue', blacks: 'Blacks', shadows: 'Shadows', mids: 'Midtones', highlights: 'Highlights', whites: 'Whites', fade: 'Faded film' };

/** Film-title effects: a click, and the text is drawn like a film's title. */
function CineDesigns({ now, onPick }: { now?: string; onPick: (d: TextDesign, name: string) => void }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-1.5">
      {CINE.filter(c => c.for === 'text' || c.for === 'name').map(c => {
        const d: TextDesign = { style: {}, look: 'plain', cine: c.id };
        return (
          <ToolBtn key={c.id} tool={{ name: c.label, text: d } satisfies Tool} aria-pressed={now === c.id} onClick={() => onPick(d, c.label)} className={`${tile(now === c.id)} flex h-12 items-center justify-center px-1`} >
            <span style={{ fontFamily: FONTS.find(f => f.id === c.mat.font)?.css, background: `linear-gradient(${c.mat.face[0]}, ${c.mat.face[1]} 40%, ${c.mat.face[2]} 55%, ${c.mat.face[4]} 65%, ${c.mat.face[5]})`, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent', filter: `drop-shadow(0 0 5px ${c.mat.glow}88)`, textTransform: c.mat.caps ? 'uppercase' : undefined, fontSize: 14 }}>{c.label}</span>
          </ToolBtn>
        );
      })}
    </div>
  );
}
const designOf = (x: (typeof TEXT_STYLES)[number]): TextDesign => ({ style: x.s, look: x.id === 'box' ? 'box' : 'plain', words: x.words, enter: x.enter });
function Designs({ onPick }: { onPick: (d: TextDesign, name: string) => void }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-1.5">
      {TEXT_STYLES.map(x => (
        <ToolBtn key={x.id} tool={{ name: `${x.label} text`, text: designOf(x) } satisfies Tool} onClick={() => onPick(designOf(x), x.label)} className={`${tile(false)} flex h-12 items-center justify-center bg-slate-800 px-1`}>
          <span style={{ fontFamily: FONTS.find(f => f.id === x.s.font)?.css, color: x.s.color || '#000', background: x.s.bg || (x.id === 'box' ? '#facc15' : undefined), padding: '1px 6px', borderRadius: 4, textTransform: x.s.caps ? 'uppercase' : undefined, textShadow: x.s.glow ? `0 0 6px ${x.s.glow}` : x.s.strokeW ? `0 0 2px ${x.s.stroke}, 0 0 2px ${x.s.stroke}` : undefined, fontSize: 14 }}>{x.label}</span>
        </ToolBtn>
      ))}
    </div>
  );
}
/** Everything an editing program has for one block, next to the timeline. */
export function ReelPro({ fit, target, tab, onTab, clock, luts, onLut, beatsState, onStart, onFx, onLayer, onJoin, onJoinAll, onCopy, onPaste, onAll, onFreeze, onDetach, onTrimTo, onWhole, onCaptions, onPasteCaptions, onBeats, onCutToBeats, onAddText, onFollow, partsView, onSecs }: {
  /** fill the screen or fit whole (slides, pictures, clips, shots) */
  fit?: PieceFit | null;
  /** the parts of the clicked slide */
  partsView?: React.ReactNode;
  /** how long a picture shows */
  onSecs?: ((v: number) => void) | null;
  /** text: it moves along with the person in the video under it */
  onFollow?: (() => Promise<string>) | null;
  target: ProTarget;
  tab: ProTab;
  onTab: (t: ProTab) => void;
  clock: Clock;
  luts: Lut[];
  onLut: (l: Lut) => void;
  beatsState: string | null;
  onStart: () => void;
  onFx: (p: Partial<Fx>) => void;
  onLayer: (p: Partial<Layer>) => void;
  onJoin: (j: Join) => void;
  onJoinAll: (j: Join) => void;
  onCopy: () => void;
  onPaste: (() => void) | null;
  /** this piece's looks on every piece of the main track */
  onAll: (() => void) | null;
  onFreeze: (() => void) | null;
  onDetach: (() => void) | null;
  onTrimTo: ((how: 'l' | 'r') => void) | null;
  onWhole: () => void;
  onCaptions: (() => Promise<void>) | null;
  onPasteCaptions: (text: string) => void;
  onBeats: (() => void) | null;
  onCutToBeats: (() => void) | null;
  /** a new text with this design at the white line */
  onAddText: (d: TextDesign, name: string) => void;
}) {
  const tabs = proTabs(target);
  const now = tabs.includes(tab) ? tab : tabs[0];
  const fx = target.fx || {};
  /** one click = one step to undo */
  const set = (p: Partial<Fx>) => { onStart(); onFx(p); };
  return (
    <div className="flex h-full min-h-0 flex-col text-xs text-slate-300">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="max-w-64 truncate text-sm font-semibold text-white" title={target.name}>{target.name}</span>
        {target.kind !== 'reel' && <button onClick={onWhole} className={btn}><Layers className="h-3.5 w-3.5" /> Whole Reel</button>}
        {target.kind !== 'join' && target.layer?.kind !== 'sound' && (
          <span className="ml-auto flex items-center gap-1.5">
            <button onClick={onCopy} className={btn} title="Copy its look, effects and movement"><Copy className="h-3.5 w-3.5" /> Copy look</button>
            <button onClick={onPaste || undefined} disabled={!onPaste} className={btn}><ClipboardPaste className="h-3.5 w-3.5" /> Paste</button>
            {onAll && <button onClick={onAll} className={btn} title="Give every piece of the main track this look">On every piece</button>}
          </span>
        )}
      </div>
      {tabs.length > 1 && (
        <div role="tablist" aria-label="Tools" className="mb-3 flex flex-wrap gap-1 border-b border-slate-800 pb-2">
          {tabs.map(t => <button key={t} role="tab" aria-selected={now === t} onClick={() => onTab(t)} className={pill(now === t)}>{t === 'transition' && target.kind === 'piece' ? 'Transition after' : TAB_NAMES[t]}</button>)}
        </div>
      )}
      {now === 'parts' && partsView}
      {now === 'place' && <Place fit={fit} t={target} clock={clock} set={set} onStart={onStart} onFx={onFx} onLayer={onLayer} onSecs={onSecs} />}
      {now !== 'parts' && now !== 'place' && <p className="mb-2 text-slate-400">{now === 'colour' ? 'Move a slider: the preview follows.' : <>Point at anything to see it in the preview. Click to use it {now === 'transition' ? (target.kind === 'reel' ? 'where the white line is nearest' : 'here') : target.kind === 'reel' ? 'on the whole Reel' : 'on this block'}, or drag it onto the timeline.</>}</p>}
      {now === 'transition' && <Transitions t={target} onStart={onStart} onJoin={onJoin} onJoinAll={onJoinAll} />}
      {now === 'looks' && <Looks t={target} luts={luts} onLut={onLut} set={set} onStart={onStart} onFx={onFx} />}
      {now === 'colour' && <ColourTools fx={fx} set={set} onStart={onStart} onFx={onFx} target={target} clock={clock} />}
      {now === 'effects' && <Effects t={target} set={set} onStart={onStart} onFx={onFx} />}
      {now === 'speed' && <Speed t={target} set={set} onStart={onStart} onFx={onFx} onFreeze={onFreeze} onTrimTo={onTrimTo} />}
      {now === 'animate' && <Animate t={target} clock={clock} onLayer={onLayer} set={set} onStart={onStart} onFx={onFx} onFollow={onFollow} />}
      {now === 'cutout' && <Cutout t={target} set={set} onStart={onStart} onFx={onFx} />}
      {now === 'sound' && <Sound key={`${target.src?.ref}${target.src?.start}`} t={target} set={set} onStart={onStart} onFx={onFx} onDetach={onDetach} onTrimTo={target.kind === 'layer' ? onTrimTo : null} onCaptions={onCaptions} />}
      {now === 'text' && (target.layer?.kind === 'text'
        ? <TextTools l={target.layer} onStart={onStart} onLayer={onLayer} onFx={onFx} fx={fx} />
        : <div className="grid gap-5 lg:grid-cols-2">
          <section className="lg:col-span-2"><div className={`${head} mb-1`}>Add a text with a film-title effect</div><CineDesigns onPick={onAddText} /><div className={`${head} mb-1 mt-3`}>Add a simple text</div><Designs onPick={onAddText} /></section>
          <PasteCaptions onPaste={onPasteCaptions} />
          <section className="space-y-2">
            <div className={head}>Beats of the music</div>
            <p className="text-slate-400">Finds the beats, marks them under the music, and moves your cuts onto them.</p>
            <div className="flex flex-wrap gap-1.5"><button onClick={onBeats || undefined} disabled={!onBeats} className={btn}>Find the beats</button><button onClick={onCutToBeats || undefined} disabled={!onCutToBeats} className={btn}>Cut to the beat</button></div>
            <p role="status" className="text-slate-400">{beatsState || (onBeats ? '' : 'Choose music under Sound first.')}</p>
            <div className={`${head} pt-2`}>Progress bar</div>
            <div className="flex items-center gap-3"><label className="flex items-center gap-1.5"><input type="checkbox" checked={!!fx.progress} onChange={e => set({ progress: e.target.checked ? '#facc15' : undefined })} /> A bar that fills as the Reel plays</label>{fx.progress && <Colour label="Colour" value={fx.progress} onStart={onStart} onChange={v => onFx({ progress: v })} />}</div>
          </section>
        </div>)}
    </div>
  );
}

function Find({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <label className="relative block w-44"><Search className="pointer-events-none absolute left-2 top-2 h-3 w-3 text-slate-500" /><input value={value} onChange={e => onChange(e.target.value)} placeholder="Find" aria-label="Find" className={`${sel} w-full pl-7`} /></label>;
}

function Transitions({ t, onStart, onJoin, onJoinAll }: { t: ProTarget; onStart: () => void; onJoin: (j: Join) => void; onJoinAll: (j: Join) => void }) {
  const [q, setQ] = useState('');
  const j = t.join || CUT;
  const on = j.d > 0;
  const max = Math.max(0.1, Math.min(2, t.maxJoin || 1));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Find value={q} onChange={setQ} />
        <button onClick={() => { onStart(); onJoin(CUT); }} className={pill(!on)}>Plain cut</button>
        {on && <div className="w-72"><Slide label="Length" value={Math.min(max, j.d)} min={0.1} max={Math.round(max * 100) / 100} step={0.05} unit=" s" onStart={onStart} onChange={d => onJoin({ ...j, d })} /></div>}
        {on && <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!j.whoosh} onChange={e => { onStart(); onJoin({ ...j, whoosh: e.target.checked }); }} /> Swish sound</label>}
        <button onClick={() => { onStart(); onJoinAll(j); }} className={btn}>Use everywhere</button>
      </div>
      {groups(TRANSITION_LIST.filter(x => x.label.toLowerCase().includes(q.toLowerCase()) || x.group.toLowerCase().includes(q.toLowerCase()))).map(({ g, items }) => (
        <section key={g}>
          <div className={`${head} mb-1`}>{g}</div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(86px,1fr))] gap-1.5">
            {items.map(x => { const join = { type: x.id, d: Math.min(max, on ? j.d : transitionDef(x.id)!.d), whoosh: j.whoosh }; return <ToolBtn key={x.id} tool={{ name: x.label, join }} aria-pressed={on && j.type === x.id} onClick={() => { onStart(); onJoin(join); }} className={tile(on && j.type === x.id)}><TransitionTile type={x.id} a={t.a} b={t.b} /><span className="block truncate px-1.5 py-1">{x.label}</span></ToolBtn>; })}
          </div>
        </section>
      ))}
    </div>
  );
}

function Looks({ t, luts, onLut, set, onStart, onFx }: { t: ProTarget; luts: Lut[]; onLut: (l: Lut) => void; set: (p: Partial<Fx>) => void; onStart: () => void; onFx: (p: Partial<Fx>) => void }) {
  const fx = t.fx || {};
  const [err, setErr] = useState<string | null>(null);
  const pic = t.a;
  const upload = async (f?: File) => {
    if (!f) return;
    setErr(null);
    try {
      const fd = new FormData();
      fd.append('file', f, f.name);
      const r = await apiFetch('/reel-pro/luts', { method: 'POST', body: fd }, 0);
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error((b as { message?: string }).message || 'That file couldn’t be read.');
      onLut(b as Lut);
      set({ lut: (b as Lut).id });
    } catch (e) { setErr(errorText(e)); }
  };
  return (
    <div className="space-y-3">
      <LookDefs />
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={() => set({ look: undefined, lookAmt: undefined, lut: undefined })} className={pill(!fx.look && !fx.lut)}>No look</button>
        {fx.look && <div className="w-72"><Slide label="Strength" value={fx.lookAmt ?? 100} min={0} max={150} unit="%" zero={100} onStart={onStart} onChange={v => onFx({ lookAmt: v })} /></div>}
        <label className={`${btn} cursor-pointer`} title="A .cube file from any editing program"><Upload className="h-3.5 w-3.5" /> My LUT (.cube)<input type="file" accept=".cube" className="hidden" onChange={e => { void upload(e.target.files?.[0]); e.target.value = ''; }} /></label>
        {luts.length > 0 && <select aria-label="My LUTs" value={fx.lut || ''} onChange={e => set({ lut: e.target.value || undefined })} className={sel}><option value="">My LUTs…</option>{luts.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select>}
      </div>
      {err && <p role="alert" className="text-amber-300">{err}</p>}
      {fx.lut && <p className="text-slate-400">Your LUT is close in the preview and exact in the Reel.</p>}
      {groups(LOOKS).map(({ g, items }) => (
        <section key={g}>
          <div className={`${head} mb-1`}>{g}</div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(78px,1fr))] gap-1.5">
            {items.map(x => (
              <ToolBtn key={x.id} tool={{ name: x.label, fx: { look: x.id, lookAmt: fx.lookAmt } }} aria-pressed={fx.look === x.id} onClick={() => set({ look: x.id })} className={tile(fx.look === x.id)}>
                {pic ? <img src={pic} alt="" style={{ filter: `url(#look-${x.id})` }} className="h-14 w-full object-cover" /> : <span style={{ filter: `url(#look-${x.id})`, background: 'linear-gradient(160deg,#89b4d8 0 35%,#d8a27a 35% 60%,#3f6b46 60% 80%,#2b2320 80%)' }} className="block h-14 w-full" />}
                <span className="block truncate px-1.5 py-1">{x.label}</span>
              </ToolBtn>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/** your own colour looks, kept in this browser */
const MY_LOOKS = 'reelMyLooks.v1';
interface MyLook { name: string; fx: Pick<Fx, 'look' | 'lookAmt' | 'grade' | 'lut'> }
const readMyLooks = (): MyLook[] => { try { const v = JSON.parse(localStorage.getItem(MY_LOOKS) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };

/** Colour checks of the moment under the white line, coloured as the finished Reel will be. */
function Scopes({ src, at, fx }: { src: { ref: string; start: number; end: number }; at: number; fx: Fx }) {
  const [kind, setKind] = useState<'wave' | 'vector' | null>(null);
  const t = Math.round(Math.min(src.end, src.start + at) * 10) / 10;
  const look = JSON.stringify({ look: fx.look, lookAmt: fx.lookAmt, grade: fx.grade, lut: fx.lut });
  // ask again only when you stop changing things
  const [url, setUrl] = useState('');
  React.useEffect(() => {
    if (!kind) return;
    const id = setTimeout(() => setUrl(`${API_BASE}/reel-pro/scope?ref=${encodeURIComponent(src.ref)}&t=${t}&kind=${kind}&fx=${encodeURIComponent(look)}`), 350);
    return () => clearTimeout(id);
  }, [kind, src.ref, t, look]);
  return (
    <section className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5"><span className={head}>Colour checks</span>
        {([['wave', 'Brightness (waveform)'], ['vector', 'Colours (vectorscope)']] as const).map(([k, label]) => <button key={k} onClick={() => setKind(kind === k ? null : k)} aria-pressed={kind === k} className={`${btn} ${kind === k ? 'bg-pink-700 hover:bg-pink-600' : ''}`}>{label}</button>)}
      </div>
      {kind && url && (
        <div className="space-y-1">
          <img src={url} alt={kind === 'wave' ? 'Waveform of this moment' : 'Vectorscope of this moment'} className={`rounded-md border border-slate-800 bg-black ${kind === 'wave' ? 'w-full max-w-md' : 'w-56'}`} />
          <p className="text-slate-500">{kind === 'wave' ? 'Left to right as in the picture; high = bright. Above 100 or flat at 0 loses detail.' : 'Further out = stronger colour. Faces sit on the line between R and Yl.'} At {t.toFixed(1)} s of the video.</p>
        </div>
      )}
    </section>
  );
}

function ColourTools({ fx, set, onStart, onFx, target, clock }: { fx: Fx; set: (p: Partial<Fx>) => void; onStart: () => void; onFx: (p: Partial<Fx>) => void; target: ProTarget; clock: Clock }) {
  const g = fx.grade || {};
  const [band, setBand] = useState<(typeof BANDS)[number]['id']>('red');
  const [mine, setMine] = useState<MyLook[]>(() => (typeof window === 'undefined' ? [] : readMyLooks()));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const at = useClock(clock, c => Math.round(Math.max(0, Math.min(target.len, c.t - target.at)) * 10) / 10);
  const pic = useRef<HTMLInputElement>(null);
  const bs = g.bands?.[band] || {};
  const putBand = (p: { h?: number; s?: number; l?: number }) => onFx({ grade: { ...g, bands: { ...g.bands, [band]: { ...bs, ...p } } } });
  const keepMine = (l: MyLook[]) => { setMine(l); localStorage.setItem(MY_LOOKS, JSON.stringify(l.slice(0, 40))); };
  const saveMine = () => {
    const name = prompt('A name for this look', `My look ${mine.length + 1}`)?.trim();
    if (!name) return;
    keepMine([{ name: name.slice(0, 40), fx: { look: fx.look, lookAmt: fx.lookAmt, grade: fx.grade, lut: fx.lut } }, ...mine.filter(m => m.name !== name)]);
  };
  const match = async (f: File) => {
    if (!target.src) return;
    setBusy(true); setErr(null);
    try {
      const fd = new FormData();
      fd.append('file', f, f.name);
      fd.append('ref', target.src.ref);
      fd.append('t', String(target.src.start + at));
      const r = await apiFetch('/reel-pro/match', { method: 'POST', body: fd }, 0);
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error((b as { message?: string }).message || 'That picture couldn’t be read.');

      set({ grade: { ...g, ...(b as { grade: Grade }).grade } });
    } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  };
  const put = (p: Partial<Grade>) => onFx({ grade: { ...g, ...p } });
  const keys = (l: Array<(typeof GRADE_KEYS)[number]>) => l.map(k => <Slide key={k} label={GRADE_LABEL[k]} value={g[k] || 0} min={k === 'fade' ? 0 : -100} max={100} zero={0} onStart={onStart} onChange={v => put({ [k]: v })} />);
  return (
    <div className="space-y-4">
      <div className="grid gap-x-8 gap-y-4 lg:grid-cols-2">
        <section className="space-y-1.5"><div className={head}>Basics</div>{keys(['exposure', 'contrast', 'saturation', 'temp', 'tint', 'hue'])}</section>
        <section className="space-y-1.5"><div className={head}>Tone curve</div>{keys(['blacks', 'shadows', 'mids', 'highlights', 'whites', 'fade'])}</section>
      </div>
      <section>
        <div className={`${head} mb-1.5`}>Colour wheels</div>
        <div className="grid gap-x-8 gap-y-2 lg:grid-cols-3">
          {([['lo', 'Shadows', '#007a8a'], ['mid', 'Midtones', '#8a6d3b'], ['hi', 'Highlights', '#ff9a3c']] as const).map(([k, label, d]) => {
            const amt = `${k}Amt` as 'loAmt';
            return <div key={k} className="space-y-1"><Colour label={label} value={g[k] || d} onStart={onStart} onChange={v => put({ [k]: v, [amt]: g[amt] || 40 })} /><Slide label="Amount" value={g[amt] || 0} min={0} max={100} zero={0} onStart={onStart} onChange={v => put({ [amt]: v, [k]: g[k] || d })} /></div>;
          })}
        </div>
      </section>
      <section className="space-y-1.5">
        <div className={head}>One colour only</div>
        <div className="flex flex-wrap gap-1">
          {BANDS.map(b => <button key={b.id} onClick={() => setBand(b.id)} aria-pressed={band === b.id} title={b.label} className={`flex items-center gap-1 rounded-md px-1.5 py-1 ${band === b.id ? 'bg-slate-700 text-white' : 'text-slate-300 hover:bg-slate-800'}`}><span className="h-3 w-3 rounded-full" style={{ background: b.sw, boxShadow: g.bands?.[b.id] ? '0 0 0 2px #fff' : undefined }} />{b.label}</button>)}
        </div>
        <div className="grid gap-x-8 gap-y-1.5 lg:grid-cols-3">
          <Slide label="Hue" value={bs.h || 0} min={-100} max={100} zero={0} onStart={onStart} onChange={v => putBand({ h: v })} />
          <Slide label="Strength" value={bs.s || 0} min={-100} max={100} zero={0} onStart={onStart} onChange={v => putBand({ s: v })} />
          <Slide label="Brightness" value={bs.l || 0} min={-100} max={100} zero={0} onStart={onStart} onChange={v => putBand({ l: v })} />
        </div>
        <p className="text-slate-500">Only that colour changes: e.g. Green strength down for a gritty look, Orange left alone for natural skin, Blue hue for a teal sky.</p>
      </section>
      {target.src && <Scopes src={target.src} at={at} fx={fx} />}
      <section className="space-y-1.5">
        <div className={head}>Match and keep</div>
        <div className="flex flex-wrap items-center gap-1.5">
          {target.src && <button onClick={() => pic.current?.click()} disabled={busy} className={btn}>{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />} Match a picture you like</button>}
          <input ref={pic} type="file" accept="image/*" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void match(f); }} />
          <button onClick={saveMine} disabled={!fx.grade && !fx.look && !fx.lut} className={btn}>Save as my look</button>
          <button onClick={() => set({ grade: undefined })} disabled={!fx.grade} className={btn}><RotateCcw className="h-3.5 w-3.5" /> Reset colour</button>
        </div>
        {err && <p role="alert" className="text-amber-300">{err}</p>}
        {mine.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {mine.map(m => (
              <span key={m.name} className="flex items-center rounded-md bg-slate-800">
                <button onClick={() => set({ look: m.fx.look, lookAmt: m.fx.lookAmt, grade: m.fx.grade, lut: m.fx.lut })} className="px-2 py-1 font-semibold text-slate-200 hover:text-white">{m.name}</button>
                <button onClick={() => keepMine(mine.filter(x => x.name !== m.name))} aria-label={`Delete my look ${m.name}`} className="px-1.5 text-slate-500 hover:text-white"><Trash2 className="h-3 w-3" /></button>
              </span>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function Effects({ t, set, onStart, onFx }: { t: ProTarget; set: (p: Partial<Fx>) => void; onStart: () => void; onFx: (p: Partial<Fx>) => void }) {
  const list = t.fx?.effects || [];
  const def = (id: string) => EFFECT_LIST.find(e => e.id === id)!;
  return (
    <div className="space-y-3">
      {list.length > 0 && (
        <section className="space-y-1.5 rounded-md border border-slate-700 p-2.5">
          {list.map(e => (
            <div key={e.id} className="flex items-center gap-2"><div className="flex-1"><Slide label={def(e.id).label} value={e.k} min={1} max={100} unit="%" onStart={onStart} onChange={k => onFx({ effects: list.map(x => (x.id === e.id ? { ...x, k } : x)) })} /></div>
              <button onClick={() => set({ effects: list.filter(x => x.id !== e.id) })} aria-label={`Remove ${def(e.id).label}`} className="p-1 text-slate-400 hover:text-white"><Trash2 className="h-3.5 w-3.5" /></button></div>
          ))}
          {list.some(e => def(e.id).rough) && <p className="text-slate-400">{list.filter(e => def(e.id).rough).map(e => def(e.id).label).join(', ')}: the preview only hints at it. The finished Reel has the real effect.</p>}
        </section>
      )}
      {groups(EFFECT_LIST).map(({ g, items }) => (
        <section key={g} className="flex flex-wrap items-center gap-1.5">
          <span className={`${head} w-14`}>{g}</span>
          {items.map(x => { const on = list.some(e => e.id === x.id); return <ToolBtn key={x.id} tool={{ name: x.label, fx: { effects: [{ id: x.id, k: list.find(e => e.id === x.id)?.k ?? x.k }] } }} aria-pressed={on} disabled={!on && list.length >= 6} title={!on && list.length >= 6 ? 'Six effects at most on one block' : undefined} onClick={() => set({ effects: on ? list.filter(e => e.id !== x.id) : [...list, { id: x.id, k: x.k }] })} className={`${pill(on)} disabled:opacity-40`}>{x.label}</ToolBtn>; })}
        </section>
      ))}
    </div>
  );
}

function Speed({ t, set, onStart, onFx, onFreeze, onTrimTo }: { t: ProTarget; set: (p: Partial<Fx>) => void; onStart: () => void; onFx: (p: Partial<Fx>) => void; onFreeze: (() => void) | null; onTrimTo: ((how: 'l' | 'r') => void) | null }) {
  const fx = t.fx || {};
  const slow = (fx.speed || 1) < 1 || !!fx.ramp;
  // even steps feel the same when halving and doubling
  const pos = Math.log2(fx.speed || 1);
  return (
    <div className="space-y-4">
      {fx.still ? (
        <section className="space-y-2"><Slide label="Frozen for" value={fx.still} min={0.2} max={10} step={0.1} unit=" s" onStart={onStart} onChange={v => onFx({ still: v })} /><button onClick={() => set({ still: undefined })} className={btn}>Let it play</button></section>
      ) : <>
        <section className="space-y-2">
          <div className={head}>Speed: {(fx.speed || 1).toFixed(2)}×{t.src ? ` · ${playLen(t.src.start, t.src.end, fx).toFixed(1)} s in the Reel` : ''}</div>
          <input type="range" aria-label="Speed" min={-3.3} max={3.3} step={0.05} value={pos} onPointerDown={onStart} onChange={e => { const v = 2 ** Number(e.target.value); onFx({ speed: Math.abs(v - 1) < 0.03 ? undefined : Math.round(v * 100) / 100 }); }} className="w-full max-w-md accent-pink-500" />
          <div className="flex flex-wrap gap-1.5">{[0.25, 0.5, 0.75, 1, 1.5, 2, 4].map(v => <ToolBtn key={v} still={v === 1} tool={{ name: `${v}× speed`, fx: { speed: v === 1 ? undefined : v, ramp: undefined } }} onClick={() => set({ speed: v === 1 ? undefined : v })} className={pill((fx.speed || 1) === v)}>{v}×</ToolBtn>)}</div>
        </section>
        <section className="space-y-1.5">
          <div className={head}>Speed ramps</div>
          <div className="flex flex-wrap gap-1.5">
            <button onClick={() => set({ ramp: undefined })} className={pill(!fx.ramp)}>Even</button>
            {RAMPS.map(r => (
              <ToolBtn key={r.id} tool={{ name: r.label, fx: { ramp: r.id } }} aria-pressed={fx.ramp === r.id} onClick={() => set({ ramp: r.id })} className={`${tile(fx.ramp === r.id)} w-28 p-1.5`}>
                <svg viewBox="0 0 100 24" className="h-6 w-full" aria-hidden><polyline fill="none" stroke="currentColor" strokeWidth="2" points={r.s.map((s, i) => `${(i / (r.s.length - 1)) * 100},${22 - (Math.log2(s) + 2) * 5}`).join(' ')} /></svg>{r.label}
              </ToolBtn>
            ))}
          </div>
        </section>
        <section className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!fx.reverse} onChange={e => set({ reverse: e.target.checked || undefined })} /> Play backwards</label>
          {slow && <label className="flex items-center gap-1.5">Slow motion <select value={fx.smooth || ''} onChange={e => set({ smooth: (e.target.value || undefined) as Fx['smooth'] })} className={sel}><option value="">As filmed</option><option value="blend">Smoother (blended)</option><option value="flow">Smoothest (new frames, slow to make)</option></select></label>}
        </section>
      </>}
      <section className="flex flex-wrap gap-1.5 border-t border-slate-800 pt-3">
        {onFreeze && <button onClick={onFreeze} className={btn} title="The picture under the white line stands still for a second">Freeze frame at the line</button>}
        {onTrimTo && <><button onClick={() => onTrimTo('l')} className={btn}>Start at the line</button><button onClick={() => onTrimTo('r')} className={btn}>End at the line</button></>}
        <button onClick={() => set({ flipH: !fx.flipH || undefined })} className={pill(!!fx.flipH)}>Flip sideways</button>
        <button onClick={() => set({ flipV: !fx.flipV || undefined })} className={pill(!!fx.flipV)}>Upside down</button>
      </section>
    </div>
  );
}

const REST = { x: 0, y: 0, s: 1, r: 0, o: 1 };
/** Where a block sits in the picture. Also by dragging it in the preview. */
/** the picture fills the screen, or lies whole on a blurred copy of itself ('' = another size) */
export interface PieceFit { now: 'fill' | 'whole' | ''; set: (v: 'fill' | 'whole', all: boolean) => void }
function Place({ fit, t, clock, set, onStart, onFx, onLayer, onSecs }: { fit?: PieceFit | null; t: ProTarget; clock: Clock; set: (p: Partial<Fx>) => void; onStart: () => void; onFx: (p: Partial<Fx>) => void; onLayer: (p: Partial<Layer>) => void; onSecs?: ((v: number) => void) | null }) {
  const fx = t.fx || {};
  const at = useClock(clock, c => Math.round(Math.max(0, Math.min(t.len, c.t - t.at)) * 20) / 20);
  const p = placeOf(fx, at, t.len);
  const put = (c: Partial<typeof REST>) => onFx(placed(fx, at, t.len, c));
  const box = t.layer && t.layer.kind !== 'text' ? t.layer.box : null;
  return (
    <div className="space-y-4">
      {fit && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 font-semibold text-slate-200">Picture</span>
          <button aria-pressed={fit.now === 'fill'} onClick={() => fit.set('fill', false)} className={pill(fit.now === 'fill')}>Fill the screen</button>
          <button aria-pressed={fit.now === 'whole'} onClick={() => fit.set('whole', false)} className={pill(fit.now === 'whole')} title="Nothing cut off, on a blurred copy of itself">Fit whole</button>
          {fit.now && <button onClick={() => fit.set(fit.now as 'fill' | 'whole', true)} className={btn} title="Slides, your pictures, clips and trailer shots">Same for the whole Reel</button>}
        </div>
      )}
      <p className="text-slate-400">Or do it in the preview: drag it to move it, drag the corner to resize it, drag the round handle to turn it.{(fx.keys?.length || 0) > 1 && ' It moves between keyframes, so this changes it at the white line.'}</p>
      <div className="grid gap-x-8 gap-y-1.5 lg:grid-cols-2">
        <Slide label="Left / right" value={p.x * 100} min={-100} max={100} unit="%" zero={0} onStart={onStart} onChange={v => put({ x: v / 100 })} />
        <Slide label="Up / down" value={p.y * 100} min={-100} max={100} unit="%" zero={0} onStart={onStart} onChange={v => put({ y: v / 100 })} />
        <Slide label="Size" value={p.s * 100} min={10} max={400} unit="%" zero={100} onStart={onStart} onChange={v => put({ s: v / 100 })} />
        <Slide label="Turn" value={p.r} min={-180} max={180} unit="°" zero={0} onStart={onStart} onChange={v => put({ r: v })} />
        <Slide label="Visible" value={p.o * 100} min={0} max={100} unit="%" zero={100} onStart={onStart} onChange={v => put({ o: v / 100 })} />
        {onSecs && <Slide label="On screen" value={t.len} min={0.1} max={15} step={0.1} unit=" s" onStart={onStart} onChange={onSecs} />}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <button onClick={() => { onStart(); put({ x: 0, y: 0 }); if (box) onLayer({ box: { ...box, x: (1 - box.w) / 2, y: (1 - box.h) / 2 } }); }} className={btn}>In the middle</button>
        {([['Left', { x: -0.25 }], ['Right', { x: 0.25 }], ['Top', { y: -0.25 }], ['Bottom', { y: 0.25 }]] as const).map(([l, c]) => <button key={l} onClick={() => { onStart(); put(c); }} className={btn}>{l}</button>)}
        <button onClick={() => set({ flipH: !fx.flipH || undefined })} className={pill(!!fx.flipH)}>Flip sideways</button>
        <button onClick={() => set({ flipV: !fx.flipV || undefined })} className={pill(!!fx.flipV)}>Upside down</button>
        <button onClick={() => set({ keys: undefined, flipH: undefined, flipV: undefined })} className={btn}><RotateCcw className="h-3.5 w-3.5" /> As it was</button>
      </div>
    </div>
  );
}
function Animate({ t, clock, set, onStart, onFx, onLayer, onFollow }: { onLayer: (p: Partial<Layer>) => void; t: ProTarget; clock: Clock; set: (p: Partial<Fx>) => void; onStart: () => void; onFx: (p: Partial<Fx>) => void; onFollow?: (() => Promise<string>) | null }) {
  const [follow, setFollow] = useState<{ busy: boolean; msg: string }>({ busy: false, msg: '' });
  const fx = t.fx || {};
  const onTop = t.kind === 'card' || (t.kind === 'layer' && t.layer?.kind !== 'adjust');
  const at = useClock(clock, c => Math.round(Math.max(0, Math.min(t.len, c.t - t.at)) * 20) / 20);
  const keys = fx.keys || [];
  const here = keys.find(k => Math.abs(k.t - at) < 0.06);
  const p = keys.length ? poseAt({ keys }, at, t.len) : REST;
  const round = (n: number) => Math.round(n * 1000) / 1000;
  const write = (c: Partial<Key>) => onFx({ keys: [...keys.filter(k => k !== here), { x: round(p.x), y: round(p.y), s: round(p.s), r: round(p.r), o: round(p.o), ease: here?.ease, ...c, t: here?.t ?? at }].sort((a, b) => a.t - b.t) });
  return (
    <div className="grid gap-x-8 gap-y-4 lg:grid-cols-2">
      {onFollow && (
        <section className="flex flex-wrap items-center gap-2 lg:col-span-2">
          <button disabled={follow.busy} onClick={async () => { setFollow({ busy: true, msg: '' }); try { setFollow({ busy: false, msg: await onFollow() }); } catch (e) { setFollow({ busy: false, msg: errorText(e) }); } }} className={btn}>{follow.busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Follow the person</button>
          <span className="text-slate-400">{follow.msg || 'The text moves along with the face in the video under it (as moves you can change below).'}</span>
        </section>
      )}
      <section className="space-y-2">
        {onTop && <>
          {([['enter', 'Comes in', 'enterLen'], ['leave', 'Goes out', 'leaveLen']] as const).map(([k, label, lk]) => (
            <div key={k} className="space-y-1"><div className={head}>{label}</div>
              <div className="flex flex-wrap gap-1"><button onClick={() => set({ [k]: undefined })} className={pill(!fx[k])}>None</button>{ENTERS.map(e => <ToolBtn key={e.id} tool={{ name: `${label}: ${e.label}`, fx: { [k]: e.id } }} aria-pressed={fx[k] === e.id} onClick={() => set({ [k]: e.id })} className={pill(fx[k] === e.id)}>{e.label}</ToolBtn>)}</div>
              {fx[k] && <Slide label="Takes" value={fx[lk] ?? (k === 'enter' ? 0.45 : 0.35)} min={0.1} max={2} step={0.05} unit=" s" onStart={onStart} onChange={v => onFx({ [lk]: v })} />}
            </div>
          ))}
          {t.layer?.row === 'over' && <div className="flex flex-wrap items-center gap-2"><button aria-pressed={!!t.layer.cine} onClick={() => { onStart(); onLayer({ cine: t.layer!.cine ? undefined : 'burst' }); }} className={pill(!!t.layer.cine)}>Light, shock wave and sparks behind it</button></div>}
          {t.layer?.cine && t.layer.kind === 'text' && <p className="text-slate-400">This text has a film-title effect: it comes and goes by itself. Change it under Text.</p>}
          <div className={head}>All the time</div>
          <div className="flex flex-wrap gap-1"><button onClick={() => set({ loop: undefined })} className={pill(!fx.loop)}>Still</button>{LOOPS.map(l => <ToolBtn key={l.id} tool={{ name: l.label, fx: { loop: l.id } }} aria-pressed={fx.loop === l.id} onClick={() => set({ loop: l.id })} className={pill(fx.loop === l.id)}>{l.label}</ToolBtn>)}</div>
          <Slide label="Turned" value={fx.rotate || 0} min={-180} max={180} unit="°" zero={0} onStart={onStart} onChange={v => onFx({ rotate: v || undefined })} />
        </>}
        {!onTop && <>
          <div className={head}>Camera move</div>
          <div className="flex flex-wrap gap-1"><button onClick={() => set({ move: undefined })} className={pill(!fx.move)}>None</button>{MOVES.map(m => <ToolBtn key={m.id} tool={{ name: m.label, fx: { move: m.id, moveAmt: fx.moveAmt } }} aria-pressed={fx.move === m.id} onClick={() => set({ move: m.id })} className={pill(fx.move === m.id)}>{m.label}</ToolBtn>)}</div>
          {fx.move && <Slide label="Strength" value={fx.moveAmt ?? 60} min={10} max={200} unit="%" zero={60} onStart={onStart} onChange={v => onFx({ moveAmt: v })} />}
        </>}
      </section>
      <section className="space-y-2">
        <div className="flex items-center gap-2"><span className={head}>Keyframes at {at.toFixed(2)} s</span>
          <button onClick={() => { onStart(); if (here) onFx({ keys: keys.filter(k => k !== here) }); else write({}); }} className={btn}><Diamond className={`h-3 w-3 ${here ? 'fill-amber-400 text-amber-400' : ''}`} /> {here ? 'Remove' : 'Add'}</button></div>
        <p className="text-slate-400">Put the white line somewhere, move a slider, go on and move it again. It glides between them.</p>
        <Slide label="Left / right" value={p.x * 100} min={-100} max={100} unit="%" zero={0} onStart={onStart} onChange={v => write({ x: v / 100 })} />
        <Slide label="Up / down" value={p.y * 100} min={-100} max={100} unit="%" zero={0} onStart={onStart} onChange={v => write({ y: v / 100 })} />
        <Slide label="Size" value={p.s * 100} min={10} max={400} unit="%" zero={100} onStart={onStart} onChange={v => write({ s: v / 100 })} />
        <Slide label="Turn" value={p.r} min={-360} max={360} unit="°" zero={0} onStart={onStart} onChange={v => write({ r: v })} />
        <Slide label="See-through" value={(1 - p.o) * 100} min={0} max={100} unit="%" zero={0} onStart={onStart} onChange={v => write({ o: 1 - v / 100 })} />
        {here && keys.indexOf(here) > 0 && <label className="flex items-center gap-2">Gets here <select value={here.ease || 'inout'} onChange={e => { onStart(); write({ ease: e.target.value }); }} className={sel}>{Object.keys(EASES).map(e => <option key={e} value={e}>{({ linear: 'evenly', in: 'speeding up', out: 'slowing down', inout: 'softly', back: 'a little too far', hold: 'in one jump', bounce: 'bouncing', elastic: 'like elastic' } as Record<string, string>)[e] || e}</option>)}</select></label>}
        {keys.length > 0 && <div className="flex flex-wrap items-center gap-1">{keys.filter(k => k.t >= -0.001 && k.t <= t.len + 0.001).map(k => <button key={k.t} onClick={() => { clock.pause(); clock.seek(t.at + k.t); }} className={pill(k === here)}>{k.t.toFixed(2)} s</button>)}<button onClick={() => set({ keys: undefined })} className={btn}><Trash2 className="h-3 w-3" /> All</button></div>}
      </section>
    </div>
  );
}

function Cutout({ t, set, onStart, onFx }: { t: ProTarget; set: (p: Partial<Fx>) => void; onStart: () => void; onFx: (p: Partial<Fx>) => void }) {
  const fx = t.fx || {};
  const video = t.layer?.kind === 'video';
  return (
    <div className="grid gap-x-8 gap-y-4 lg:grid-cols-2">
      <section className="space-y-2">
        <div className={head}>Blend with what’s below</div>
        <div className="flex flex-wrap gap-1"><button onClick={() => set({ blend: undefined })} className={pill(!fx.blend)}>Normal</button>{BLENDS.map(b => <ToolBtn key={b.id} tool={{ name: b.label, fx: { blend: b.id } }} aria-pressed={fx.blend === b.id} onClick={() => set({ blend: b.id })} className={pill(fx.blend === b.id)}>{b.label}</ToolBtn>)}</div>
        <Slide label="Visible" value={(fx.opacity ?? 1) * 100} min={0} max={100} unit="%" zero={100} onStart={onStart} onChange={v => onFx({ opacity: v >= 100 ? undefined : v / 100 })} />
      </section>
      {t.layer?.kind !== 'text' && <section className="space-y-2">
        <div className={head}>Shape</div>
        <div className="flex flex-wrap gap-1.5"><button onClick={() => set({ shape: undefined })} className={pill(!fx.shape)}>Whole</button>{SHAPES.map(s => <ToolBtn key={s.id} tool={{ name: s.label, fx: { shape: s.id } }} aria-pressed={fx.shape === s.id} aria-label={s.label} title={s.label} onClick={() => set(s.id === 'drawn' && !fx.draw ? { shape: s.id, draw: [[0.5, 0.05], [0.95, 0.5], [0.5, 0.95], [0.05, 0.5]] } : { shape: s.id })} className={`flex h-9 w-9 items-center justify-center rounded-md border ${fx.shape === s.id ? 'border-pink-500 bg-pink-600/30' : 'border-slate-700 bg-slate-900'}`}><span style={{ clipPath: s.css }} className="block h-6 w-6 bg-slate-300" /></ToolBtn>)}</div>
        {fx.shape === 'drawn' && <DrawPad pic={t.a} points={fx.draw} onChange={draw => set({ draw })} onStart={onStart} onMove={draw => onFx({ draw })} />}
        {video && !fx.chroma && <div className="flex items-center gap-3"><div className="flex-1"><Slide label="Frame" value={fx.border || 0} min={0} max={60} zero={0} onStart={onStart} onChange={v => onFx({ border: v || undefined, borderColor: fx.borderColor || '#ffffff' })} /></div>{fx.border ? <Colour label="Colour" value={fx.borderColor || '#ffffff'} onStart={onStart} onChange={v => onFx({ borderColor: v })} /> : null}</div>}
      </section>}
      {video && <section className="space-y-2 lg:col-span-2">
        <label className="flex items-center gap-1.5 font-semibold text-slate-200"><input type="checkbox" checked={!!fx.chroma} onChange={e => set({ chroma: e.target.checked ? '#00d000' : undefined, chromaSim: undefined, chromaSoft: undefined })} /> Green screen: take one colour out</label>
        {fx.chroma && <div className="grid max-w-xl gap-1.5"><div className="flex items-center gap-2"><Colour label="Colour" value={fx.chroma} onStart={onStart} onChange={v => onFx({ chroma: v })} /><button onClick={() => set({ chroma: '#00d000' })} className={btn}>Green</button><button onClick={() => set({ chroma: '#0047ff' })} className={btn}>Blue</button></div>
          <Slide label="How much" value={fx.chromaSim ?? 16} min={1} max={60} onStart={onStart} onChange={v => onFx({ chromaSim: v })} /><Slide label="Soft edge" value={fx.chromaSoft ?? 8} min={0} max={50} onStart={onStart} onChange={v => onFx({ chromaSoft: v })} /></div>}
      </section>}
    </div>
  );
}

function Sound({ t, set, onStart, onFx, onDetach, onTrimTo, onCaptions }: { t: ProTarget; set: (p: Partial<Fx>) => void; onStart: () => void; onFx: (p: Partial<Fx>) => void; onDetach: (() => void) | null; onTrimTo: ((how: 'l' | 'r') => void) | null; onCaptions: (() => Promise<void>) | null }) {
  const fx = t.fx || {};
  const audio = useRef<HTMLAudioElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const listen = async (voice = fx.voice) => {
    const a = audio.current;
    if (!a || !t.src) return;
    setBusy('listen'); setMsg(null);
    a.src = `${API_BASE}/reel-pro/listen?${new URLSearchParams({ ref: t.src.ref, start: String(t.src.start), len: String(Math.min(8, Math.max(0.5, t.src.end - t.src.start))), ...(voice ? { voice } : {}), ...(fx.pan ? { pan: String(fx.pan) } : {}), ...(fx.eq || fx.comp || fx.reverb || fx.pitch ? { fx: JSON.stringify({ eq: fx.eq, comp: fx.comp, reverb: fx.reverb, pitch: fx.pitch }) } : {}) })}`;
    try { await a.play(); } catch { setMsg('There’s no sound in that part.'); } finally { setBusy(null); }
  };
  return (
    <div className="grid gap-x-8 gap-y-4 lg:grid-cols-2">
      <section className="space-y-2">
        {groups(VOICES).map(({ g, items }) => <div key={g} className="flex flex-wrap items-center gap-1"><span className={`${head} w-12`}>{g}</span>{items.map(v => <ToolBtn key={v.id} tool={{ name: v.label, fx: { voice: v.id } }} aria-pressed={fx.voice === v.id} onClick={() => { const off = fx.voice === v.id; set({ voice: off ? undefined : v.id }); if (!off) void listen(v.id); }} className={pill(fx.voice === v.id)}>{v.label}</ToolBtn>)}</div>)}
        <div className="flex items-center gap-2"><button onClick={() => listen()} disabled={!t.src || !!busy} className={btn}>{busy === 'listen' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />} Hear it</button><span className="text-slate-400">A click plays the sound with its effect. The preview on the right plays the plain sound.</span></div>
        <audio ref={audio} />
      </section>
      <section className="space-y-2">
        <Slide label="Fade in" value={fx.fadeIn || 0} min={0} max={5} step={0.1} unit=" s" zero={0} onStart={onStart} onChange={v => onFx({ fadeIn: v || undefined })} />
        <Slide label="Fade out" value={fx.fadeOut || 0} min={0} max={5} step={0.1} unit=" s" zero={0} onStart={onStart} onChange={v => onFx({ fadeOut: v || undefined })} />
        <Slide label="Left / right" value={(fx.pan || 0) * 100} min={-100} max={100} zero={0} onStart={onStart} onChange={v => onFx({ pan: v ? v / 100 : undefined })} />
        <div className={`${head} pt-1`}>Studio</div>
        {(['Bass', 'Middle', 'Treble'] as const).map((label, i) => <Slide key={label} label={label} value={fx.eq?.[i] || 0} min={-12} max={12} step={0.5} unit=" dB" zero={0} onStart={onStart} onChange={v => { const e = [...(fx.eq || [0, 0, 0])] as [number, number, number]; e[i] = v; onFx({ eq: e.some(Boolean) ? e : undefined }); }} />)}
        <Slide label="Even out (compressor)" value={fx.comp || 0} min={0} max={100} unit="%" zero={0} onStart={onStart} onChange={v => onFx({ comp: v || undefined })} />
        <Slide label="Room (reverb)" value={fx.reverb || 0} min={0} max={100} unit="%" zero={0} onStart={onStart} onChange={v => onFx({ reverb: v || undefined })} />
        <Slide label="Pitch" value={fx.pitch || 0} min={-12} max={12} step={0.5} unit=" st" zero={0} onStart={onStart} onChange={v => onFx({ pitch: v || undefined })} />
        <div className="flex flex-wrap gap-1">
          {([['Clear voice', { eq: [-3, 2, 3] as [number, number, number], comp: 45 }], ['Radio host', { eq: [3, 1, 2] as [number, number, number], comp: 70 }], ['Big hall', { reverb: 60 }], ['Deep voice', { pitch: -3, eq: [3, 0, 0] as [number, number, number] }]] as const).map(([name, p]) => <button key={name} onClick={() => set({ eq: undefined, comp: undefined, reverb: undefined, pitch: undefined, ...p })} className={btn}>{name}</button>)}
          {(fx.eq || fx.comp || fx.reverb || fx.pitch) && <button onClick={() => set({ eq: undefined, comp: undefined, reverb: undefined, pitch: undefined })} className={btn}><RotateCcw className="h-3.5 w-3.5" /> Reset</button>}
        </div>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {onDetach && <button onClick={onDetach} className={btn} title="Its sound becomes a block of its own on the Sounds row">Take the sound off</button>}
          {onTrimTo && <><button onClick={() => onTrimTo('l')} className={btn}>Start at the line</button><button onClick={() => onTrimTo('r')} className={btn}>End at the line</button></>}
          {onCaptions && <button disabled={!!busy} onClick={async () => { setBusy('captions'); setMsg(null); try { await onCaptions(); } catch (e) { setMsg(errorText(e)); } finally { setBusy(null); } }} className={btn}>{busy === 'captions' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Captions className="h-3.5 w-3.5" />} Captions from the speech</button>}
        </div>
        {msg && <p role="alert" className="text-amber-300">{msg}</p>}
      </section>
    </div>
  );
}

/** Draw a mask: click to add a point, drag a point to move it, double-click a point to take it away. */
function DrawPad({ pic, points, onChange, onStart, onMove }: { pic?: string; points?: Array<[number, number]>; onChange: (p: Array<[number, number]>) => void; onStart: () => void; onMove: (p: Array<[number, number]>) => void }) {
  const p = points || [];
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<number | null>(null);
  const where = (e: React.PointerEvent | React.MouseEvent): [number, number] => { const r = box.current!.getBoundingClientRect(); return [Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * 1000) / 1000, Math.round(Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) * 1000) / 1000]; };
  return (
    <div className="space-y-1">
      <div ref={box} role="application" aria-label="Draw the mask" className="relative aspect-square w-48 cursor-crosshair touch-none select-none overflow-hidden rounded-md border border-slate-700 bg-slate-800 bg-cover bg-center" style={pic ? { backgroundImage: `url(${pic})` } : undefined}
        onPointerDown={e => { if ((e.target as Element).tagName === 'circle') return; if (p.length < 32) onChange([...p, where(e)]); }}
        onPointerMove={e => { if (drag.current === null) return; const k = drag.current; onMove(p.map((q, i) => (i === k ? where(e) : q))); }}
        onPointerUp={() => (drag.current = null)} onPointerLeave={() => (drag.current = null)}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          {p.length >= 3 && <path d={`M${p.map(([x, y]) => `${x * 100},${y * 100}`).join('L')}Z`} fill="rgba(236,72,153,.25)" stroke="#ec4899" strokeWidth="0.8" vectorEffect="non-scaling-stroke" />}
          {p.map(([x, y], i) => <circle key={i} cx={x * 100} cy={y * 100} r="2.6" fill="#fff" stroke="#ec4899" strokeWidth="1" className="cursor-move" onPointerDown={e => { e.stopPropagation(); onStart(); drag.current = i; (e.target as Element).setPointerCapture?.(e.pointerId); }} onDoubleClick={() => onChange(p.filter((_, j) => j !== i))} />)}
        </svg>
      </div>
      <div className="flex gap-1.5"><button onClick={() => onChange(p.slice(0, -1))} disabled={p.length <= 3} className={btn}>Take the last point away</button><button onClick={() => onChange([])} className={btn}>Start again</button></div>
      <p className="text-slate-500">{p.length < 3 ? 'Click at least 3 points around what should show.' : 'Click to add a point; drag one to move it; double-click one to take it away.'}</p>
    </div>
  );
}

function PasteCaptions({ onPaste }: { onPaste: (text: string) => void }) {
  const [text, setText] = useState('');
  return (
    <section className="space-y-2">
      <div className={head}>Captions from your words (no AI)</div>
      <textarea value={text} onChange={e => setText(e.target.value)} rows={4} aria-label="Words for captions" placeholder="Paste or type what is said. It’s split into short captions, timed from the white line on." className="w-full rounded-md border border-slate-700 bg-slate-950 p-2 text-xs" />
      <button onClick={() => { onPaste(text); setText(''); }} disabled={!text.trim()} className={btn}><Captions className="h-3.5 w-3.5" /> Put them on the timeline</button>
      <p className="text-slate-400">For captions written by themselves: click a video with speech, then Sound.</p>
    </section>
  );
}

function TextTools({ l, fx, onStart, onLayer, onFx }: { l: Layer; fx: Fx; onStart: () => void; onLayer: (p: Partial<Layer>) => void; onFx: (p: Partial<Fx>) => void }) {
  const s = l.style || {};
  const put = (p: Partial<TextStyle>) => onLayer({ style: { ...s, ...p } });
  const click = (p: Partial<TextStyle>) => { onStart(); put(p); };
  const cine = cineOf(l.cine), caps = s.caps ?? cine?.mat.caps ?? false;
  const boxed = s.bg !== undefined ? !!s.bg : l.look === 'box' || !l.look;
  return (
    <div className="space-y-4">
      <textarea value={l.text} onFocus={onStart} onChange={e => onLayer({ text: e.target.value, timing: undefined })} rows={2} aria-label="Text" className="w-full rounded-md border border-slate-700 bg-slate-950 p-2 text-sm" />
      <section>
        <div className={`${head} mb-1`}>Film-title effects</div>
        <CineDesigns now={l.cine} onPick={d => { onStart(); onLayer({ cine: d.cine, words: undefined, timing: undefined, look: 'plain', style: l.cine ? s : {} }); onFx({ enter: undefined, leave: undefined }); }} />
        <div className={`${head} mb-1 mt-3`}>Simple designs</div>
        <Designs onPick={d => { onStart(); onLayer({ cine: undefined, style: d.style, look: d.look, words: d.words, timing: d.words === 'type' ? undefined : l.timing }); onFx({ enter: d.enter }); }} />
      </section>
      <div className="grid gap-x-8 gap-y-3 lg:grid-cols-2">
        <section className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Font" value={s.font || cine?.mat.font || 'poppins'} onChange={e => click({ font: e.target.value })} className={sel}>{FONTS.map(f => <option key={f.id} value={f.id} style={{ fontFamily: f.css }}>{f.label}</option>)}</select>
            {(['left', 'center', 'right'] as const).map(a => <button key={a} onClick={() => click({ align: a })} className={pill((s.align || 'center') === a)}>{a === 'center' ? 'Middle' : a === 'left' ? 'Left' : 'Right'}</button>)}
            <button onClick={() => click({ caps: !caps })} className={pill(caps)}>CAPS</button>
            {!cine && <button onClick={() => click({ italic: !s.italic })} className={`${pill(!!s.italic)} italic`}>Italic</button>}
          </div>
          <Slide label="Size" value={l.textSize || 84} min={30} max={300} onStart={onStart} onChange={v => onLayer({ textSize: v })} />
          {!cine && <Slide label="Spacing" value={s.spacing || 0} min={-8} max={60} zero={0} onStart={onStart} onChange={v => put({ spacing: v || undefined })} />}
          <Slide label="Height" value={l.box.y * 100} min={0} max={100 - l.box.h * 100} unit="%" onStart={onStart} onChange={v => onLayer({ box: { ...l.box, y: v / 100 } })} />
          <div className={head}>How the words come</div>
          <div className="flex flex-wrap gap-1">{([[undefined, 'All at once'], ['type', 'Typed'], ['words', 'Word by word'], ['karaoke', 'Spoken word lit']] as Array<[WordMode | undefined, string]>).map(([id, label]) => <button key={label} onClick={() => { onStart(); onLayer({ words: id, ...(id ? { cine: undefined } : {}) }); }} className={pill(l.words === id)}>{label}</button>)}</div>
        </section>
        {cine ? <section className="space-y-2">
          <div className="flex flex-wrap items-center gap-3"><Colour label="Colour" value={s.color || cine.mat.face[2]} onStart={onStart} onChange={v => put({ color: v })} />{s.color && <button onClick={() => click({ color: undefined })} className={pill(false)}>Its own colour</button>}</div>
          <p className="text-slate-400">Drawn letter by letter, in the preview and in the video. It comes in, shines once in the middle and goes out by itself.</p>
        </section> : <section className="space-y-2">
          <div className="flex flex-wrap items-center gap-4">
            <Colour label="Letters" value={s.color || (boxed ? '#000000' : '#ffffff')} onStart={onStart} onChange={v => put({ color: v })} />
            {l.words === 'karaoke' && <Colour label="Spoken word" value={s.hi || '#facc15'} onStart={onStart} onChange={v => put({ hi: v })} />}
          </div>
          {([['bg', 'Box', '#facc15', boxed], ['to', 'Fade to a second colour', '#ff9a3c', !!s.to], ['glow', 'Glow', '#ff2bd6', !!s.glow]] as const).map(([k, label, d, on]) => (
            <div key={k} className="flex h-7 items-center gap-3"><label className="flex items-center gap-1.5"><input type="checkbox" checked={on} onChange={e => click({ [k]: e.target.checked ? d : k === 'bg' ? '' : undefined })} /> {label}</label>{on && <Colour label="" value={s[k] || d} onStart={onStart} onChange={v => put({ [k]: v })} />}</div>
          ))}
          <div className="flex items-center gap-3"><div className="flex-1"><Slide label="Outline" value={s.strokeW ?? (l.look === 'outline' ? 10 : 0)} min={0} max={40} zero={0} onStart={onStart} onChange={v => put({ strokeW: v })} /></div><Colour label="" value={s.stroke || '#000000'} onStart={onStart} onChange={v => put({ stroke: v, strokeW: s.strokeW || 10 })} /></div>
          {fx.enter && <p className="text-slate-400">Comes in with “{ENTERS.find(e => e.id === fx.enter)?.label}”. Change it under Move.</p>}
        </section>}
      </div>
    </div>
  );
}
