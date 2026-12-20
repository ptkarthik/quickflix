'use client';
/* eslint-disable @next/next/no-img-element -- local pictures */
import React, { useEffect, useRef, useState } from 'react';
import { Blend, Check, Copy, Film, Layers2, Magnet, Maximize, Minus, Music, Pause, Play, Plus, Redo2, Scissors, SkipBack, Sparkles, Trash2, Type, Undo2, User, Volume2, WandSparkles } from 'lucide-react';
import { Scaled, type FrameSize } from './ReelPreview';
import type { Over, Placed } from './ReelStage';
import { transitionDef } from '@/lib/pro-core';
import { itemThumb, useClock, type Clock, type Layer, type MediaItem } from '@/lib/reelTimeline';

/** what the tray hands over when something is dragged onto the timeline */
export const DRAG = 'application/x-cineai-media';
export interface Dropped { item: MediaItem; part?: { start: number; end: number } }

const HEAD = 92;
const MAIN_H = 54;
const ROW_H = 26;
const time = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
type Grab = 'move' | 'l' | 'r';

/**
 * The Reel's timeline: the main track (slides, story slides, trailer shots, your videos) and, over it, your face, texts and
 * sounds, each where you want it. Drag to move, drag an edge to trim, drop things from the tray on any row.
 */
export function ReelTimeline({ clock, frames, overs, layers, total, size, music, selected, canSplit, undo, redo, onSelect, onStart, onMoveMain, onTrimMain, onMoveLayer, onDrop, onTrimCard, onMusic, musicOn, onSplit, onDelete, onText, onAdjust, onDuplicate, beats, inspector, rows: rowsView = 'open', tools, children }: {
  /** a cover, ending or finale title: its length by an edge (secs = its length when the drag began) */
  onTrimCard: (sel: string, secs: number, how: 'l' | 'r', dx: number) => void;
  /** the music row was clicked */
  onMusic: () => void;
  musicOn: boolean;
  /** min = the toolbar only; fill = as high as there is room */
  rows?: 'open' | 'min' | 'fill';
  /** minimise / maximise buttons */
  tools?: React.ReactNode;
  clock: Clock;
  frames: Placed[];
  overs: Over[];
  layers: Layer[];
  total: number;
  size: FrameSize;
  /** the music's name ('' = none) */
  music: string;
  selected: string | null;
  canSplit: boolean;
  undo: (() => void) | null;
  redo: (() => void) | null;
  onSelect: (id: string | null) => void;
  /** a drag begins: remember how it was (for Undo) */
  onStart: () => void;
  onMoveMain: (id: string, to: number) => void;
  /** `dx` seconds from where the drag began */
  onTrimMain: (f: Placed, how: 'l' | 'r', dx: number) => void;
  onMoveLayer: (from: Layer, how: Grab, dx: number) => void;
  /** to = the place on the main track, or a time for the other rows */
  onDrop: (d: Dropped, row: 'main' | 'over' | 'sound', to: number) => void;
  onSplit: () => void;
  onDelete: () => void;
  onText: () => void;
  /** a layer of looks and effects over everything, at the white line */
  onAdjust: () => void;
  onDuplicate: (() => void) | null;
  /** beats of the music (seconds) */
  beats: number[];
  /** settings of the selected block */
  inspector: React.ReactNode;
  /** right side of the toolbar (the Make button) */
  children?: React.ReactNode;
}) {
  const [view, setView] = useState<HTMLDivElement | null>(null);
  const [room, setRoom] = useState(800);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const el = view;
    if (!el) return;
    const ro = new ResizeObserver(() => setRoom(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [view]);
  const pps = Math.max(4, ((room - 24) / Math.max(5, total)) * zoom);
  const width = Math.max(room, total * pps + 24);
  const playing = useClock(clock, c => c.playing);

  /* dragging */
  const grab = useRef<{ how: Grab; x: number; frame?: Placed; layer?: Layer; card?: { sel: string; secs: number }; started: boolean } | null>(null);
  /** where a dragged piece would land (place on the main track) */
  const [land, setLand] = useState<number | null>(null);
  const movable = frames.filter(f => f.id);
  const timeAt = (clientX: number) => (view ? Math.max(0, (clientX - view.getBoundingClientRect().left + view.scrollLeft) / pps) : 0);
  const placeAt = (clientX: number) => {
    const t = timeAt(clientX);
    const k = movable.findIndex(f => t < f.at + f.secs / 2);
    return k < 0 ? movable.length : k;
  };
  const down = (e: React.PointerEvent, how: Grab, what: { frame?: Placed; layer?: Layer; card?: { sel: string; secs: number } }) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    grab.current = { how, x: e.clientX, ...what, started: false };
    onSelect(what.layer?.id || what.card?.sel || what.frame?.sel || null);
  };
  /** near the white line, an edge of a piece or another block, or a beat: exactly there */
  const [magnet, setMagnet] = useState(true);
  const snap = (l: Layer, how: Grab, dx: number) => {
    if (!magnet) return dx;
    const to = [0, total, clock.t, ...frames.flatMap(f => [f.at, f.at + f.secs]), ...layers.filter(x => x.id !== l.id).flatMap(x => [x.at, x.at + x.len]), ...beats];
    const mine = how === 'r' ? [l.at + l.len] : how === 'l' ? [l.at] : [l.at, l.at + l.len];
    let best = 8 / pps;
    let by = 0;
    for (const m of mine) for (const t of to) { const d = t - (m + dx); if (Math.abs(d) < Math.abs(best)) { best = Math.abs(d); by = d; } }
    return dx + by;
  };
  const move = (e: React.PointerEvent) => {
    const g = grab.current;
    if (!g) return;
    const px = e.clientX - g.x;
    if (!g.started) { if (Math.abs(px) < 4 || (g.how === 'move' && !g.layer && !g.frame?.id)) return; g.started = true; onStart(); }
    if (g.card) { if (g.how !== 'move') onTrimCard(g.card.sel, g.card.secs, g.how, px / pps); }
    else if (g.layer) onMoveLayer(g.layer, g.how, snap(g.layer, g.how, px / pps));
    else if (g.frame && g.how !== 'move') onTrimMain(g.frame, g.how, px / pps);
    else if (g.frame?.id) setLand(placeAt(e.clientX));
  };
  const up = (e: React.PointerEvent) => {
    const g = grab.current;
    grab.current = null;
    if (g?.started && g.frame?.id && g.how === 'move') {
      const from = movable.findIndex(f => f.id === g.frame!.id);
      const to = placeAt(e.clientX);
      const at = to > from ? to - 1 : to;
      if (at !== from) onMoveMain(g.frame.id, at);
    } else if (g && !g.started && g.frame && !g.card) clock.seek(Math.max(g.frame.at, Math.min(g.frame.at + g.frame.secs - 0.02, timeAt(e.clientX))));
    setLand(null);
  };
  const edges = (what: { frame?: Placed; layer?: Layer; card?: { sel: string; secs: number } }, left = true, right = true) => (
    <>
      {left && <span onPointerDown={e => down(e, 'l', what)} onPointerMove={move} onPointerUp={up} className="absolute inset-y-0 left-0 z-10 w-2 cursor-ew-resize rounded-l bg-white/0 hover:bg-white/60" />}
      {right && <span onPointerDown={e => down(e, 'r', what)} onPointerMove={move} onPointerUp={up} className="absolute inset-y-0 right-0 z-10 w-2 cursor-ew-resize rounded-r bg-white/0 hover:bg-white/60" />}
    </>
  );

  /* dropping from the tray */
  const [over, setOver] = useState<string | null>(null);
  const drop = (row: 'main' | 'over' | 'sound') => ({
    onDragOver: (e: React.DragEvent) => { if (!e.dataTransfer.types.includes(DRAG)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(row); if (row === 'main') setLand(placeAt(e.clientX)); },
    onDragLeave: () => { setOver(null); setLand(null); },
    onDrop: (e: React.DragEvent) => {
      const raw = e.dataTransfer.getData(DRAG);
      setOver(null); setLand(null);
      if (!raw) return;
      e.preventDefault();
      onDrop(JSON.parse(raw) as Dropped, row, row === 'main' ? placeAt(e.clientX) : timeAt(e.clientX));
    },
  });

  const step = [0.5, 1, 2, 5, 10, 15, 30].find(s => s * pps >= 46) || 60;
  const landX = land === null ? null : land >= movable.length ? (movable.length ? movable[movable.length - 1].at + movable[movable.length - 1].secs : 0) : movable[land].at;
  const tool = 'flex h-7 items-center gap-1 rounded-md bg-slate-800 px-2 text-slate-200 hover:bg-slate-700 disabled:opacity-35 disabled:hover:bg-slate-800';
  /** blocks at the same time lie under each other */
  const lanes = (row: Layer['row']) => {
    const ends: number[] = [];
    const of: Record<string, number> = {};
    layers.filter(l => l.row === row).sort((a, b) => a.at - b.at).forEach(l => { let k = ends.findIndex(e => e <= l.at + 0.01); if (k < 0) k = ends.length; ends[k] = l.at + l.len; of[l.id] = k; });
    return { of, n: Math.max(1, ends.length) };
  };
  const lane = { fx: lanes('fx'), over: lanes('over'), text: lanes('text'), sound: lanes('sound') };
  const layerRow = (row: Layer['row'], tone: string, hint: string) => (
    <div {...(row === 'text' || row === 'fx' ? {} : drop(row))} style={{ height: ROW_H * lane[row].n }} className={`relative overflow-x-clip border-t border-slate-800/80 ${over === row ? 'bg-pink-500/15' : ''}`}>
      {!layers.some(l => l.row === row) && <span className="pointer-events-none absolute left-2 top-1.5 text-[10px] text-slate-600">{hint}</span>}
      {layers.filter(l => l.row === row).map(l => (
        <div key={l.id} style={{ left: l.at * pps, width: Math.max(10, l.len * pps), top: lane[row].of[l.id] * ROW_H + 3, height: ROW_H - 6 }} title={`${l.name} · ${l.len.toFixed(1)} s`}
          className={`absolute flex items-center overflow-hidden rounded text-[10px] font-medium text-white ${tone} ${l.off ? 'opacity-35' : ''} ${selected === l.id ? 'ring-2 ring-white' : ''}`}>
          <span onPointerDown={e => down(e, 'move', { layer: l })} onPointerMove={move} onPointerUp={up} className="flex h-full min-w-0 flex-1 cursor-grab touch-none items-center gap-1 px-2">
            {l.kind === 'video' || l.kind === 'gif' ? <img src={itemThumb({ ref: l.ref!, kind: l.kind, secs: l.dur })} alt="" draggable={false} className="-ml-2 h-full w-7 shrink-0 object-cover" /> : null}
            <span className="truncate">{l.kind === 'text' ? l.text : l.name}</span>{l.fx && l.kind !== 'adjust' && <WandSparkles aria-label="has effects" className="h-2.5 w-2.5 shrink-0 text-white/70" />}
          </span>
          {edges({ layer: l })}
        </div>
      ))}
    </div>
  );

  return (
    <div className={`select-none text-[11px] text-slate-300 ${rowsView === 'fill' ? 'flex h-full min-h-0 flex-col' : ''}`}>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 px-3 py-1.5">
        <button onClick={clock.toggle} disabled={!total} className="flex h-7 w-[72px] items-center justify-center gap-1 rounded-md bg-pink-600 font-semibold text-white hover:bg-pink-500 disabled:opacity-40">{playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}{playing ? 'Pause' : 'Play'}</button>
        <button onClick={() => clock.seek(0)} aria-label="Back to the start" title="Back to the start" className={tool}><SkipBack className="h-3.5 w-3.5" /></button>
        <Now clock={clock} total={total} />
        <span className="mx-1 h-4 w-px bg-slate-700" />
        <button onClick={onSplit} disabled={!canSplit} title="Cut the selected video in two at the white line (S)" className={tool}><Scissors className="h-3.5 w-3.5" /> Split</button>
        <button onClick={onDelete} disabled={!selected} title="Remove the selected block (Delete)" className={tool}><Trash2 className="h-3.5 w-3.5" /> Remove</button>
        <button onClick={onText} title="A text at the white line" className={tool}><Type className="h-3.5 w-3.5" /> Text</button>
        <button onClick={onAdjust} title="Looks and effects over everything, from the white line on" className={tool}><Layers2 className="h-3.5 w-3.5" /> Adjustment</button>
        <button onClick={onDuplicate || undefined} disabled={!onDuplicate} aria-label="Duplicate" title="The selected block once more (Ctrl+D)" className={tool}><Copy className="h-3.5 w-3.5" /></button>
        <button onClick={() => setMagnet(m => !m)} aria-pressed={magnet} aria-label="Snap to edges and beats" title="Snap to edges and beats" className={`${tool} ${magnet ? '!bg-sky-700 text-white' : ''}`}><Magnet className="h-3.5 w-3.5" /></button>
        <span className="mx-1 h-4 w-px bg-slate-700" />
        <button onClick={undo || undefined} disabled={!undo} aria-label="Undo" title="Undo (Ctrl+Z)" className={tool}><Undo2 className="h-3.5 w-3.5" /></button>
        <button onClick={redo || undefined} disabled={!redo} aria-label="Redo" title="Redo (Ctrl+Y)" className={tool}><Redo2 className="h-3.5 w-3.5" /></button>
        <button onClick={() => setZoom(z => Math.max(1, z / 1.5))} disabled={zoom <= 1} aria-label="Zoom out" title="Zoom out" className={tool}><Minus className="h-3.5 w-3.5" /></button>
        <button onClick={() => setZoom(z => Math.min(24, z * 1.5))} aria-label="Zoom in" title="Zoom in" className={tool}><Plus className="h-3.5 w-3.5" /></button>
        <button onClick={() => setZoom(1)} disabled={zoom === 1} aria-label="Show everything" title="Show everything" className={tool}><Maximize className="h-3.5 w-3.5" /></button>
        <div className="ml-auto flex items-center gap-2">{children}{tools}</div>
      </div>
      <div className="flex h-9 shrink-0 items-center gap-2 overflow-x-auto whitespace-nowrap border-y border-slate-800 bg-slate-950/50 px-3">
        {inspector ? <>{inspector}<button onClick={() => onSelect(null)} title="Finished with this block (Esc)" className="sticky right-0 ml-auto flex h-6 shrink-0 items-center gap-1 rounded bg-slate-700 px-2 font-semibold text-white shadow-[-12px_0_12px_#0b1220] hover:bg-slate-600"><Check className="h-3 w-3" /> Done</button></> : <span className="text-slate-500">Click a block to change it. Drag to move, drag its edge to trim. Drop clips from the left onto any row.</span>}
      </div>
      <div className={`flex overflow-y-auto bg-slate-950 ${rowsView === 'min' ? 'hidden' : rowsView === 'fill' ? 'min-h-0 flex-1' : 'max-h-[34vh]'}`}>
        <div style={{ width: HEAD }} className="shrink-0 border-r border-slate-800 text-[10px] font-semibold text-slate-400">
          <div className="h-5" />
          {([[Film, 'Main', MAIN_H], [Layers2, 'Adjust', ROW_H * lane.fx.n], [User, 'On top', ROW_H * lane.over.n], [Type, 'Text', ROW_H * lane.text.n], [Volume2, 'Sounds', ROW_H * lane.sound.n], [Music, 'Music', ROW_H]] as const).map(([Icon, l, h]) => <div key={l} style={{ height: h }} className="flex items-center gap-1.5 border-t border-slate-800/80 px-3"><Icon className="h-3 w-3" /> {l}</div>)}
        </div>
        <div ref={setView} data-scroll className="relative min-w-0 flex-1 overflow-x-auto overflow-y-hidden">
          <div style={{ width }} className="relative" onPointerDown={() => onSelect(null)}>
            <Ruler clock={clock} total={total} pps={pps} step={step} timeAt={timeAt} />
            <div {...drop('main')} style={{ height: MAIN_H }} className={`relative border-t border-slate-800/80 ${over === 'main' ? 'bg-pink-500/15' : ''}`}>
              {!frames.length && <span className="pointer-events-none absolute left-2 top-4 text-slate-600">Drop a clip here, or tick what goes in above</span>}
              {frames.map(f => {
                const px = f.secs * pps;
                const tone = f.mediaKey ? 'bg-emerald-800' : f.video ? 'bg-sky-800' : f.id ? 'bg-indigo-800' : 'bg-slate-700';
                return (
                  <div key={f.key} style={{ left: f.at * pps, width: Math.max(6, px - 1) }} title={`${f.label} · ${f.secs.toFixed(1)} s`}
                    className={`absolute inset-y-1 flex overflow-hidden rounded text-white ${tone} ${selected && selected === f.sel ? 'ring-2 ring-white' : ''}`}>
                    <div onPointerDown={e => down(e, 'move', { frame: f })} onPointerMove={move} onPointerUp={up} className={`flex h-full min-w-0 flex-1 touch-none items-center ${f.id ? 'cursor-grab' : 'cursor-pointer'}`}>
                      {px > 18 && (f.video
                        ? f.thumb && <img src={f.thumb} alt="" draggable={false} className="h-full w-auto max-w-[70%] shrink-0 object-cover" />
                        : <div className="pointer-events-none shrink-0"><Scaled width={Math.round(((MAIN_H - 8) * size.w) / size.h)} size={size}>{f.node}</Scaled></div>)}
                      {px > 74 && <span className="min-w-0 px-1.5 text-[10px] leading-tight"><span className="line-clamp-2">{f.label}</span><span className="flex items-center gap-1 text-white/70">{f.secs.toFixed(1)} s{f.fx && <WandSparkles aria-label="has effects" className="h-2.5 w-2.5" />}</span></span>}
                    </div>
                    {f.id ? edges({ frame: f }, !!f.video) : f.sel && /^[ic]-/.test(f.sel) ? edges({ card: { sel: f.sel, secs: f.secs } }, false) : null}
                  </div>
                );
              })}
              {frames.slice(0, -1).map((f, k) => {
                const b = frames[k + 1];
                if (!f.pid || !b.pid) return null;
                const id = `join:${f.pid}`;
                const d = f.join?.d || 0;
                return (
                  <button key={id} onPointerDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); onSelect(id); clock.pause(); clock.seek(Math.max(0, b.at - 0.3)); }} title={d ? `Transition: ${transitionDef(f.join!.type)?.label || f.join!.type}, ${d.toFixed(2)} s. Click to change it.` : 'A plain cut. Click to add a transition.'} aria-label={`Transition after ${f.label}`}
                    style={{ left: (b.at + d / 2) * pps }} className={`absolute top-1/2 z-20 flex h-[18px] w-[18px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-[4px] border ${selected === id ? 'border-white bg-pink-600 text-white' : d ? 'border-slate-900 bg-white text-slate-900' : 'border-slate-600 bg-slate-800 text-slate-400 hover:text-white'}`}><Blend className="h-3 w-3" /></button>
                );
              })}
              {overs.map(o => <div key={o.key} title={`${o.label} · ${o.secs.toFixed(1)} s`} style={{ left: o.at * pps, width: Math.max(6, o.secs * pps - 1) }} className={`absolute top-0 z-10 flex h-4 overflow-hidden whitespace-nowrap rounded-sm bg-amber-500 text-[9px] font-semibold text-black ${selected === o.sel ? 'ring-2 ring-white' : ''}`}>
                <span onPointerDown={e => { down(e, 'move', { card: o }); clock.seek(Math.max(o.at, Math.min(o.at + o.secs - 0.02, timeAt(e.clientX)))); }} onPointerUp={up} className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-0.5 px-1"><Sparkles className="h-2.5 w-2.5 shrink-0" /><span className="truncate">{o.label}</span>{o.fx && <WandSparkles aria-label="has effects" className="h-2.5 w-2.5 shrink-0" />}</span>
                {edges({ card: o }, o.key === 'end', o.key === 'cover')}
              </div>)}
              {landX !== null && <div style={{ left: landX * pps }} className="pointer-events-none absolute inset-y-0 z-20 w-1 -translate-x-1/2 rounded bg-pink-400" />}
            </div>
            {layerRow('fx', 'bg-violet-700', 'Looks and effects over everything: press Adjustment')}
            {layerRow('over', 'bg-fuchsia-800', 'Your video, GIFs and pictures over the main track')}
            {layerRow('text', 'bg-amber-700', 'Texts')}
            {layerRow('sound', 'bg-teal-800', 'Sound effects')}
            <div style={{ height: ROW_H }} className="relative border-t border-slate-800/80">
              {music ? <div style={{ width: Math.max(0, total * pps - 1) }} onPointerDown={e => { e.stopPropagation(); onMusic(); }} title="Click to change the music" className={`absolute inset-y-[3px] flex cursor-pointer items-center truncate rounded bg-slate-700 px-2 text-[10px] text-slate-200 hover:bg-slate-600 ${musicOn ? 'ring-2 ring-white' : ''}`}>{music}</div>
                : <button onPointerDown={e => { e.stopPropagation(); onMusic(); }} className="absolute left-2 top-1 text-[10px] text-slate-400 underline underline-offset-2 hover:text-white">No music. Choose it.</button>}
            </div>
            {beats.length > 0 && <div className="pointer-events-none absolute bottom-0 left-0 h-[10px]">{beats.map(b => <span key={b} style={{ left: b * pps }} className="absolute bottom-1 h-1.5 w-px bg-amber-300" />)}</div>}
            <Line clock={clock} pps={pps} />
          </div>
        </div>
      </div>
    </div>
  );
}

function Now({ clock, total }: { clock: Clock; total: number }) {
  const t = useClock(clock, c => time(c.t));
  return <span className="px-1 font-mono tabular-nums text-slate-400"><span className="text-white">{t}</span> / {time(total)}</span>;
}
function Ruler({ clock, total, pps, step, timeAt }: { clock: Clock; total: number; pps: number; step: number; timeAt: (x: number) => number }) {
  return (
    <div role="slider" aria-label="Position in the Reel" aria-valuemin={0} aria-valuemax={Math.round(total)} aria-valuenow={0} tabIndex={0}
      onKeyDown={e => { const s = e.shiftKey ? 1 : 0.1; if (e.key === 'ArrowRight') { e.preventDefault(); clock.seek(clock.t + s); } if (e.key === 'ArrowLeft') { e.preventDefault(); clock.seek(clock.t - s); } }}
      onPointerDown={e => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); clock.pause(); clock.seek(timeAt(e.clientX)); }}
      onPointerMove={e => { if (e.buttons === 1) clock.seek(timeAt(e.clientX)); }}
      className="relative h-5 cursor-pointer touch-none">
      {Array.from({ length: Math.floor(total / step) + 1 }, (_, k) => <span key={k} style={{ left: k * step * pps }} className="pointer-events-none absolute inset-y-0 border-l border-slate-700 pl-1 text-[9px] leading-5 text-slate-500">{step < 1 ? (k * step).toFixed(1) : `${Math.floor((k * step) / 60)}:${String((k * step) % 60).padStart(2, '0')}`}</span>)}
    </div>
  );
}
/** The white line; the timeline scrolls along with it while playing. */
function Line({ clock, pps }: { clock: Clock; pps: number }) {
  const me = useRef<HTMLDivElement>(null);
  const x = useClock(clock, c => Math.round(c.t * pps));
  useEffect(() => {
    const el = me.current?.closest('[data-scroll]');
    if (el && clock.playing && (x > el.scrollLeft + el.clientWidth - 30 || x < el.scrollLeft)) el.scrollLeft = Math.max(0, x - 60);
  }, [x, clock]);
  return <div ref={me} style={{ transform: `translateX(${x}px)` }} className="pointer-events-none absolute inset-y-0 left-0 z-30 w-0.5 bg-white"><span className="absolute -left-[5px] top-0 h-3 w-3 rounded-full bg-white" /></div>;
}
