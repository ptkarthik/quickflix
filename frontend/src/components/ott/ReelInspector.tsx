'use client';
import React, { useState } from 'react';
import { WandSparkles } from 'lucide-react';
import type { Placed } from './ReelStage';
import { CINE, cineOf } from '@/lib/cine';
import { PLACES, type Layer, type MediaClip, type TextLook } from '@/lib/reelTimeline';

const sel = 'h-6 rounded border border-slate-700 bg-slate-900 px-1 text-[11px] text-slate-100';
const lab = 'flex shrink-0 items-center gap-1.5 text-slate-300';

/** A cover, the slides around it, or the ending. `lines` = its words, when they can be typed here. */
export interface CardInfo { name: string; secs: number; lines: Array<{ label: string; value: string; max: number }> }
/** Settings of the block you clicked, in one line above the rows. */
export function ReelInspector({ layer, clip, frame, sizes, sizeDefault, card, onCardLine, onCardSecs, onCardOff, onStart, onLayer, onClip, onSecs, onShotSize, onMore, onWords }: {
  card?: CardInfo | null;
  onCardLine: (line: number, v: string) => void;
  onCardSecs: (v: number) => void;
  onCardOff: () => void;
  /** where its words and design are changed */
  onWords?: () => void;
  layer?: Layer;
  clip?: MediaClip;
  frame?: Placed;
  sizes: Array<{ id: string; short: string }>;
  sizeDefault: string;
  /** a change begins: remember how it was (for Undo) */
  onStart: () => void;
  onLayer: (p: Partial<Layer>) => void;
  onClip: (p: Partial<MediaClip>) => void;
  onSecs: (v: number) => void;
  onShotSize: (v: string) => void;
  /** open the Edit section for this block */
  onMore: () => void;
}) {
  const slider = (label: string, value: number, min: number, max: number, step: number, show: string, on: (v: number) => void) => (
    <label className={lab}>{label} <input type="range" min={min} max={max} step={step} value={value} onPointerDown={onStart} onChange={e => on(Number(e.target.value))} className="w-24 accent-pink-500" /> <span className="w-9 tabular-nums">{show}</span></label>
  );
  const more = <button onClick={onMore} className="flex h-6 shrink-0 items-center gap-1 rounded bg-pink-600 px-2 font-semibold text-white hover:bg-pink-500"><WandSparkles className="h-3 w-3" /> Edit</button>;
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const name = (t: string) => <b className="max-w-48 shrink-0 truncate text-white" title={t}>{t}</b>;
  const tick = (label: string, on: boolean, set: (v: boolean) => void, tip?: string) => <label className={lab} title={tip}><input type="checkbox" checked={on} onChange={e => { onStart(); set(e.target.checked); }} /> {label}</label>;

  if (layer) {
    const where = PLACES.find(p => !!p.round === layer.round && Math.abs(p.box.w - layer.box.w) < 0.005 && Math.abs(p.box.h - layer.box.h) < 0.005 && Math.abs(p.box.x - layer.box.x) < 0.005 && Math.abs(p.box.y - layer.box.y) < 0.005)?.id || '';
    const grow = (w: number) => { const k = w / layer.box.w; const h = Math.min(1, layer.box.h * k); onLayer({ box: { w, h, x: Math.max(0, Math.min(1 - w, layer.box.x)), y: Math.max(0, Math.min(1 - h, layer.box.y)) } }); };
    return (
      <>
        {more}
        {layer.kind === 'text' ? <>
          <input value={layer.text} onFocus={onStart} onChange={e => onLayer({ text: e.target.value })} aria-label="Text" className={`${sel} w-64`} />
          <select value={layer.cine ? `cine:${layer.cine}` : layer.style ? 'own' : layer.look} onChange={e => { onStart(); const v = e.target.value; onLayer(v.startsWith('cine:') ? { cine: v.slice(5), words: undefined, timing: undefined, style: layer.cine ? layer.style : undefined, fx: { ...layer.fx, enter: undefined, leave: undefined } } : { look: v as TextLook, style: undefined, cine: undefined }); }} aria-label="Style" className={sel}><optgroup label="Film-title effects">{CINE.filter(c => c.for === (cineOf(layer.cine)?.for === 'credits' ? 'credits' : c.for === 'name' ? 'name' : 'text')).map(c => <option key={c.id} value={`cine:${c.id}`}>{c.label}</option>)}</optgroup><option value="box">In a box</option><option value="plain">Plain</option><option value="outline">Outlined</option>{layer.style && <option value="own" disabled>My design</option>}</select>
          {slider('Size', layer.textSize || 84, 36, 200, 2, String(layer.textSize || 84), v => onLayer({ textSize: v }))}
          {slider('Height', layer.box.y, 0, 0.8, 0.01, pct(layer.box.y), v => onLayer({ box: { ...layer.box, y: v } }))}
        </> : <>
          {name(layer.name)}
          {layer.row === 'over' && <>
            {layer.kind === 'video' && <label className={lab}>Place <select value={where} onChange={e => { const p = PLACES.find(x => x.id === e.target.value); if (p) { onStart(); onLayer({ box: p.box, round: !!p.round }); } }} className={sel}><option value="" disabled>My own</option>{PLACES.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>}
            {slider('Size', layer.box.w, 0.1, 1, 0.01, pct(layer.box.w), grow)}
            {tick('Mirror', layer.mirror, v => onLayer({ mirror: v }), 'Flip left and right')}
          </>}
          {layer.hasAudio && slider('Volume', layer.volume, 0, 1.5, 0.05, pct(layer.volume), v => onLayer({ volume: v }))}
          {layer.hasAudio && tick('Quieten the rest', layer.duck, v => onLayer({ duck: v }), 'Trailer sound and music get lower while this plays')}
        </>}
        {tick('In the Reel', !layer.off, v => onLayer({ off: !v }), 'Untick to leave it out without removing it')}
      </>
    );
  }
  const words = onWords && <button onClick={onWords} className="flex h-6 shrink-0 items-center gap-1 rounded bg-slate-700 px-2 font-semibold text-white hover:bg-slate-600">{card ? 'Design and words' : 'Its words'}</button>;
  if (card) return (
    <>
      {more}
      {words}
      {name(card.name)}
      {card.lines.map((l, n) => <input key={l.label} aria-label={l.label} placeholder={l.label} value={l.value} maxLength={l.max} onFocus={onStart} onChange={e => onCardLine(n, e.target.value)} className={`${sel} w-56`} />)}
      <label className={lab}>On screen <input type="number" min={1} max={8} step={0.5} value={Number(card.secs.toFixed(1))} onFocus={onStart} onChange={e => { const v = Number(e.target.value); if (v >= 1) onCardSecs(v); }} className={`${sel} w-14`} /> s</label>
      {tick('In the Reel', true, onCardOff, 'Untick to leave it out')}
    </>
  );
  if (clip) return (
    <>
      {more}
      {name(clip.name)}
      <span className="shrink-0 tabular-nums text-slate-400">{(v => v.toFixed(v < 1 ? 2 : 1))(frame?.secs ?? clip.end - clip.start)} s</span>
      <label className={lab}>Picture <select value={clip.size} onChange={e => { onStart(); onClip({ size: e.target.value }); }} className={sel}>{sizes.map(x => <option key={x.id} value={x.id === 'fit' ? '1' : x.id}>{x.short}</option>)}</select></label>
      {clip.hasAudio ? <>{slider('Volume', clip.volume, 0, 1.5, 0.05, pct(clip.volume), v => onClip({ volume: v }))}{tick('Quieter music', clip.duck, v => onClip({ duck: v }), 'The music gets lower while this plays')}</> : <span className="text-slate-500">no sound</span>}
    </>
  );
  if (frame) return (
    <>
      {more}
      {name(frame.label)}
      {frame.video
        ? <label className={lab}>Picture <select value={frame.video.size || ''} onChange={e => { onStart(); onShotSize(e.target.value); }} className={sel}><option value="">Same as all ({sizeDefault})</option>{sizes.map(x => <option key={x.id} value={x.id}>{x.short}</option>)}</select></label>
        : frame.id && <label className={lab}>On screen <SecsInput value={frame.secs} onStart={onStart} onChange={onSecs} className={`${sel} w-16`} /> s</label>}
      {words}
    </>
  );
  return null;
}

/** Seconds you can type freely ("0.", "0.05"): what you type stays while you type. */
function SecsInput({ value, onStart, onChange, className }: { value: number; onStart: () => void; onChange: (v: number) => void; className: string }) {
  const [text, setText] = useState<string | null>(null);
  return <input type="number" min={0.1} max={15} step={0.1} value={text ?? String(Number(value.toFixed(value < 1 ? 2 : 1)))} onFocus={onStart} onBlur={() => setText(null)}
    onChange={e => { setText(e.target.value); const v = Number(e.target.value); if (v >= 0.1) onChange(v); }} className={className} />;
}
