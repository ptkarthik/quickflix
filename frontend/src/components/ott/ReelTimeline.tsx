'use client';
/* eslint-disable @next/next/no-img-element -- local pictures */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowLeftRight, Blend, Bookmark, Check, ClipboardCopy, ClipboardPaste, Copy, Eye, EyeOff, Film, Layers2, Lock, LockOpen, Magnet, Maximize, Minus, Music, Pause, Play, Plus, Redo2, ScanLine, Scissors, SkipBack, Sparkles, Trash2, Type, Undo2, User, Volume2, VolumeX, WandSparkles } from 'lucide-react';
import { Scaled, type FrameSize } from './ReelPreview';
import type { Over, Placed } from './ReelStage';
import { transitionDef, type Fx } from '@/lib/pro-core';
import { TOOL, adjustName, partsOf, type FxPart, type Tool, type ToolKind } from '@/lib/reelTools';
import { itemThumb, refOfSrc, unitOf, useClock, type Clock, type Layer, type MediaItem, type RowName } from '@/lib/reelTimeline';
import { Wave } from './ReelWave';

/** what the tray hands over when something is dragged onto the timeline */
export const DRAG = 'application/x-cineai-media';
export interface Dropped { item: MediaItem; part?: { start: number; end: number } }

const HEAD = 112;
const MAIN_H = 74;
/** the name on top of each block of the main track */
const NAME_H = 18;
/** room for the cover and the ending above the blocks they lie on */
const OVER_H = 18;
const ROW_H = 28;
/** pixels per second at which a usual slide can be read and grabbed */
const EASY = 46;
const time = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;
/** under a second: with hundredths */
const short = (s: number) => s.toFixed(s < 1 ? 2 : 1);
type Grab = 'move' | 'l' | 'r';
/** One look, effect, move … on the Effects row: on a block (it goes along with it), or alone over any part of the Reel. */
interface FxBlock { key: string; label: string; title: string; at: number; len: number; owner?: string; part?: FxPart; layer?: Layer; /** it can be taken off its block by dragging */ free: boolean }
/** where a tool would land */
interface Aim { owner?: string; join?: string; row?: 'fx' | 'text'; at: number }

/**
 * The Reel's timeline: the main track (slides, story slides, trailer shots, your videos) and, over it, your face, texts and
 * sounds, each where you want it. Drag to move, drag an edge to trim, drop things from the tray on any row.
 */
export function ReelTimeline({ onClean, cleaning, clock, frames, overs, layers, total, size, music, selected, canSplit, undo, redo, onSelect, onStart, onMoveMain, onSwap, onTrimMain, onMoveLayer, onDrop, onTrimCard, onMusic, musicOn, master, part, onPart, onFreePart, onPartSecs, onJoinLen, onTool, onSplit, onFrame, fps, onDelete, onText, onAdjust, onDuplicate, beats, inspector, rows: rowsView = 'open', tools, children, also = [], marks = [], onMarks, rowState = {}, onRow, musicWave, onCopy, onPaste }: {
  /** more blocks selected with Ctrl / Shift + click */
  also?: string[];
  marks?: number[];
  onMarks: (m: number[]) => void;
  rowState?: { lock?: RowName[]; off?: RowName[] };
  onRow: (row: RowName, what: 'lock' | 'off') => void;
  /** the music's file and where it starts in it (for its sound wave) */
  musicWave?: { ref: string; start: number; volume: number } | null;
  onCopy: (() => void) | null;
  onPaste: (() => void) | null;
  /** a cover, ending or finale title: its length by an edge (secs = its length when the drag began) */
  onTrimCard: (sel: string, secs: number, how: 'l' | 'r', dx: number) => void;
  /** looks and effects of the whole Reel */
  master?: Fx;
  /** the selected effect: `owner|key` */
  part: string | null;
  /** owner = the block it's on, 'reel' = the whole Reel */
  onPart: (owner: string, p: FxPart) => void;
  /** dragged off its block: alone, from `at`, for `len` seconds */
  onFreePart: (owner: string, p: FxPart, at: number, len: number) => void;
  onPartSecs: (owner: string, p: FxPart, secs: number) => void;
  onJoinLen: (pid: string, d: number) => void;
  /** a tool from the Edit panel was dropped */
  onTool: (t: Tool, to: { owner?: string; join?: string; at: number }) => void;
  /** the music row was clicked */
  onMusic: () => void;
  musicOn: boolean;
  /** fill = as high as there is room */
  rows?: 'open' | 'low' | 'fill';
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
  /** add = Ctrl / Shift was held: one more selected (or one less) */
  onSelect: (id: string | null, add?: boolean) => void;
  /** a drag begins: remember how it was (for Undo) */
  onStart: () => void;
  onMoveMain: (id: string, to: number) => void;
  /** two blocks of the main track change places */
  onSwap: (a: string, b: string) => void;
  /** `dx` seconds from where the drag began */
  onTrimMain: (f: Placed, how: 'l' | 'r', dx: number) => void;
  onMoveLayer: (from: Layer, how: Grab, dx: number) => void;
  /** to = the place on the main track, or a time for the other rows */
  onDrop: (d: Dropped, row: 'main' | 'over' | 'sound', to: number) => void;
  onSplit: () => void;
  /** the one frame under the white line as a block of its own */
  onFrame: () => void;
  /** frames per second of the video */
  fps: number;
  onDelete: () => void;
  onText: () => void;
  /** a layer of looks and effects over everything, at the white line */
  onAdjust: () => void;
  onDuplicate: (() => void) | null; /** a video of yours is selected: closer, no grain, only your voice */ onClean: (() => void) | null; cleaning: string | null;
  /** beats of the music (seconds) */
  beats: number[];
  /** settings of the selected block */
  inspector: React.ReactNode;
  /** right side of the toolbar (the Make button) */
  children?: React.ReactNode;
}) {
  const [view, setView] = useState<HTMLDivElement | null>(null);
  const [room, setRoom] = useState(800);
  /** null = wide enough to read and grab each block */
  const [ownZoom, setZoom] = useState<number | null>(null);
  useEffect(() => {
    const el = view;
    if (!el) return;
    const ro = new ResizeObserver(() => setRoom(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [view]);
  /** seconds → pixels when everything is shown, and the zoom where each frame can be clicked (40 px wide) */
  const fitted = (room - 24) / Math.max(5, total);
  const frameZoom = Math.max(1, (40 * fps) / fitted);
  const zoom = ownZoom ?? Math.max(1, EASY / fitted);
  const pps = Math.max(4, fitted * zoom);
  /** frames wide enough to see */
  const cells = pps / fps >= 8;
  // zooming keeps the white line in the middle
  useLayoutEffect(() => { if (view && ownZoom && ownZoom > 1) view.scrollTo({ left: clock.t * pps - view.clientWidth / 2 }); }, [ownZoom]); // eslint-disable-line react-hooks/exhaustive-deps -- only when you zoom
  const width = Math.max(room, total * pps + 24);
  const playing = useClock(clock, c => c.playing);

  /* dragging */
  const grab = useRef<{ how: Grab; x: number; fx?: FxBlock; join?: { pid: string; d: number; cap: number }; frame?: Placed; layer?: Layer; card?: { sel: string; secs: number }; started: boolean } | null>(null);
  /** an effect while it's dragged or stretched */
  const [ghost, setGhost] = useState<{ key: string; at: number; len: number } | null>(null);
  const [aim, setAim] = useState<Aim | null>(null);
  /** where a dragged piece would land (place on the main track) */
  const [land, setLand] = useState<number | null>(null);
  /** a block of the main track in your hand: how far it went (pixels) and the place it would take */
  const [drag, setDrag] = useState<{ id: string; dx: number; to: number } | null>(null);
  const lastX = useRef(0);
  const movable = frames.filter(f => f.id);
  const timeAt = (clientX: number) => (view ? Math.max(0, (clientX - view.getBoundingClientRect().left + view.scrollLeft) / pps) : 0);
  const placeAt = (clientX: number) => {
    const t = timeAt(clientX);
    const k = movable.findIndex(f => t < f.at + f.secs / 2);
    return k < 0 ? movable.length : k;
  };
  /** its front edge past the middle of a neighbour: it takes that place */
  const dropAt = (f: Placed, px: number) => {
    const from = movable.findIndex(x => x.id === f.id);
    let to = from;
    const mid = (k: number) => movable[k].at + movable[k].secs / 2;
    if (px > 0) while (to + 1 < movable.length && f.at + f.secs + px / pps > mid(to + 1)) to++;
    else while (to > 0 && f.at + px / pps < mid(to - 1)) to--;
    return { from, to };
  };
  const down = (e: React.PointerEvent, how: Grab, what: { fx?: FxBlock; join?: { pid: string; d: number; cap: number }; frame?: Placed; layer?: Layer; card?: { sel: string; secs: number } }) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    lastX.current = e.clientX;
    grab.current = { how, x: e.clientX + (view?.scrollLeft || 0), ...what, started: false };
    if (what.fx) { onPart(what.fx.owner!, what.fx.part!); return; }
    const id = (what.join && `join:${what.join.pid}`) || what.layer?.id || what.card?.sel || what.frame?.sel || null;
    const add = (e.ctrlKey || e.metaKey || e.shiftKey) && !!id && !what.join;
    // a block already in the group: dragging it moves them all (the selection stays)
    if (!add && id && also.includes(id)) return;
    onSelect(id, add);
  };
  /** near the white line, an edge of a piece or another block, or a beat: exactly there */
  const [magnet, setMagnet] = useState(true);
  const snap = (l: { id: string; at: number; len: number }, how: Grab, dx: number) => {
    if (!magnet) return dx;
    const to = [0, total, clock.t, ...marks, ...frames.flatMap(f => [f.at, f.at + f.secs]), ...layers.filter(x => x.id !== l.id).flatMap(x => [x.at, x.at + x.len]), ...beats];
    const mine = how === 'r' ? [l.at + l.len] : how === 'l' ? [l.at] : [l.at, l.at + l.len];
    let best = 8 / pps;
    let by = 0;
    for (const m of mine) for (const t of to) { const d = t - (m + dx); if (Math.abs(d) < Math.abs(best)) { best = Math.abs(d); by = d; } }
    return dx + by;
  };
  const move = (e: React.PointerEvent) => { lastX.current = e.clientX; follow(); };
  const follow = () => {
    const g = grab.current;
    if (!g) return;
    const px = lastX.current + (view?.scrollLeft || 0) - g.x;
    if (!g.started) { if (Math.abs(px) < 4 || (g.how === 'move' && !g.layer && !g.frame?.id && !g.fx?.free)) return; g.started = true; onStart(); }
    if (g.join) onJoinLen(g.join.pid, Math.round(Math.max(0.1, Math.min(g.join.cap, 2, g.join.d + (g.how === 'l' ? -px : px) / pps)) * 100) / 100);
    else if (g.fx) {
      const b = g.fx;
      const side = b.part!.side;
      const dx = side ? px / pps : snap({ id: b.key, at: b.at, len: b.len }, g.how, px / pps);
      const end = b.at + b.len;
      if (g.how === 'move') setGhost({ key: b.key, at: Math.max(0, Math.min(total - 0.2, b.at + dx)), len: b.len });
      else if (g.how === 'r') setGhost({ key: b.key, at: b.at, len: Math.max(side ? 0.1 : 0.2, Math.min(side ? 2 : total - b.at, b.len + dx)) });
      else { const at = Math.max(side ? end - 2 : 0, Math.min(end - (side ? 0.1 : 0.2), b.at + dx)); setGhost({ key: b.key, at, len: end - at }); }
    } else if (g.card) { if (g.how !== 'move') onTrimCard(g.card.sel, g.card.secs, g.how, px / pps); }
    else if (g.layer) onMoveLayer(g.layer, g.how, snap(g.layer, g.how, px / pps));
    else if (g.frame && g.how !== 'move') onTrimMain(g.frame, g.how, px / pps);
    else if (g.frame?.id) setDrag({ id: g.frame.id, dx: px, to: dropAt(g.frame, px).to });
  };
  const up = (e: React.PointerEvent) => {
    const g = grab.current;
    grab.current = null;
    if (g?.started && g.fx && ghost) {
      const r2 = (n: number) => Math.round(n * 100) / 100;
      if (g.fx.part!.side) onPartSecs(g.fx.owner!, g.fx.part!, r2(ghost.len)); else onFreePart(g.fx.owner!, g.fx.part!, r2(ghost.at), r2(ghost.len));
    }
    setGhost(null);
    if (g?.started && g.frame?.id && g.how === 'move') {
      const { from, to } = dropAt(g.frame, e.clientX + (view?.scrollLeft || 0) - g.x);
      if (to !== from) onMoveMain(g.frame.id, to);
    } else if (g && !g.started && g.frame && !g.card) clock.seek(Math.max(g.frame.at, Math.min(g.frame.at + g.frame.secs - 0.02, timeAt(e.clientX))));
    setLand(null); setDrag(null);
  };
  // held at the side of the timeline: it scrolls on
  const latest = useRef(follow);
  useEffect(() => { latest.current = follow; });
  useEffect(() => {
    if (!view) return;
    const id = window.setInterval(() => {
      const g = grab.current;
      if (!g?.started || g.how !== 'move') return;
      const b = view.getBoundingClientRect();
      const by = lastX.current > b.right - 36 ? 14 : lastX.current < b.left + 36 ? -14 : 0;
      const was = view.scrollLeft;
      if (by) view.scrollLeft = was + by;
      if (view.scrollLeft !== was) latest.current();
    }, 30);
    return () => window.clearInterval(id);
  }, [view]);
  // the selected block stays in sight when it changes its place
  const mine = frames.find(f => f.id && f.sel === selected);
  const mineAt = mine?.at;
  useEffect(() => {
    if (!view || mineAt === undefined || grab.current) return;
    const x = mineAt * pps;
    if (x < view.scrollLeft || x > view.scrollLeft + view.clientWidth - 60) view.scrollTo({ left: Math.max(0, x - 80), behavior: 'smooth' });
  }, [mineAt]); // eslint-disable-line react-hooks/exhaustive-deps -- only when it moved
  /** the frame under the white line on its own, shown wide enough to click */
  const frame = () => { if (pps / fps < 30) setZoom(frameZoom); onFrame(); };
  const dbl = (e: React.MouseEvent) => { e.stopPropagation(); clock.pause(); clock.seek(timeAt(e.clientX)); frame(); };
  const edges = (what: { fx?: FxBlock; join?: { pid: string; d: number; cap: number }; frame?: Placed; layer?: Layer; card?: { sel: string; secs: number } }, left = true, right = true, lit = false) => (
    <>
      {left && <span onPointerDown={e => down(e, 'l', what)} onPointerMove={move} onPointerUp={up} title="Drag to make it shorter or longer" className={`absolute inset-y-0 left-0 z-10 flex cursor-ew-resize touch-none items-center justify-center rounded-l ${lit ? 'w-2.5 bg-white' : 'w-2 bg-white/0 hover:bg-white/70'}`}>{lit && <i className="h-4 w-0.5 rounded bg-slate-500" />}</span>}
      {right && <span onPointerDown={e => down(e, 'r', what)} onPointerMove={move} onPointerUp={up} title="Drag to make it shorter or longer" className={`absolute inset-y-0 right-0 z-10 flex cursor-ew-resize touch-none items-center justify-center rounded-r ${lit ? 'w-2.5 bg-white' : 'w-2 bg-white/0 hover:bg-white/70'}`}>{lit && <i className="h-4 w-0.5 rounded bg-slate-500" />}</span>}
    </>
  );

  /* dropping from the tray */
  const [over, setOver] = useState<string | null>(null);
  const drop = (row: 'main' | 'over' | 'sound') => ({
    onDragOver: (e: React.DragEvent) => { if (!e.dataTransfer.types.includes(DRAG) || locked(row)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(row); if (row === 'main') setLand(placeAt(e.clientX)); },
    onDragLeave: () => { setOver(null); setLand(null); },
    onDrop: (e: React.DragEvent) => {
      const raw = e.dataTransfer.getData(DRAG);
      setOver(null); setLand(null);
      if (!raw || locked(row)) return;
      e.preventDefault();
      onDrop(JSON.parse(raw) as Dropped, row, row === 'main' ? placeAt(e.clientX) : timeAt(e.clientX));
    },
  });

  const slot = (() => {
    if (!drag) return null;
    const from = movable.findIndex(f => f.id === drag.id), to = drag.to, f = movable[from], t = movable[to];
    if (!f || !t) return null;
    const seen = (x: Placed) => x.secs - (frames[frames.indexOf(x) + 1] && x.join?.d || 0);
    return { from, to, secs: seen(f), at: to > from ? t.at + seen(t) - seen(f) : t.at };
  })();
  const above = overs.length ? OVER_H : 0;
  const mainH = MAIN_H + above;
  const step = [0.5, 1, 2, 5, 10, 15, 30].find(s => s * pps >= 46) || 60;
  const landX = land === null ? null : land >= movable.length ? (movable.length ? movable[movable.length - 1].at + movable[movable.length - 1].secs : 0) : movable[land].at;
  const tool = 'flex h-7 items-center gap-1 rounded-md bg-slate-800 px-2 text-slate-200 hover:bg-slate-700 disabled:opacity-35 disabled:hover:bg-slate-800';
  /** blocks at the same time lie under each other */
  const lanes = (list: Array<{ id: string; at: number; len: number }>) => {
    const ends: number[] = [];
    const of: Record<string, number> = {};
    [...list].sort((a, b) => a.at - b.at || b.len - a.len).forEach(l => { let k = ends.findIndex(e => e <= l.at + 0.01); if (k < 0) k = ends.length; ends[k] = l.at + l.len; of[l.id] = k; });
    return { of, n: Math.max(1, ends.length) };
  };
  const ofRow = (row: Layer['row']) => layers.filter(l => l.row === row);
  const locked = (row: RowName) => !!rowState.lock?.includes(row);
  const isOff = (row: RowName) => !!rowState.off?.includes(row);
  const on = (id: string | null | undefined) => !!id && (selected === id || also.includes(id));
  /** a locked row: shown, but nothing in it reacts */
  const shut = (row: RowName) => (locked(row) ? 'pointer-events-none opacity-60' : '');
  const fxBlocks: FxBlock[] = [
    ...blocksOf('reel', 'the whole Reel', 0, total, master, true),
    ...frames.filter(f => f.fx && f.sel).flatMap((f, i, l) => (l.findIndex(x => x.sel === f.sel) === i ? blocksOf(f.sel!, f.label, f.at, f.secs - (f.join?.d || 0), f.fx, true) : [])),
    ...overs.flatMap(o => blocksOf(o.sel, o.label, o.at, o.secs, o.fx, false)),
    // what auto-fill put on has its own movement: shown when you click it, or the row would be full of them
    ...layers.filter(l => l.row !== 'fx' && (!l.auto || on(l.id))).flatMap(l => blocksOf(l.id, l.kind === 'text' ? `“${l.text}”` : l.name, l.at, l.len, l.fx, false)),
    ...ofRow('fx').map(l => ({ key: l.id, label: adjustName(l), title: 'over everything here', at: l.at, len: l.len, layer: l, free: true })),
  ];
  const lane = { fx: lanes(fxBlocks.map(b => ({ id: b.key, at: b.at, len: b.len }))), over: lanes(ofRow('over')), text: lanes(ofRow('text')), sound: lanes(ofRow('sound')) };
  /** a tool from the Edit panel over the timeline: what it would change */
  const aimAt = (e: React.DragEvent, kind: ToolKind): Aim => {
    const at = timeAt(e.clientX);
    const owner = (e.target as HTMLElement).closest<HTMLElement>('[data-owner]')?.dataset.owner;
    if (kind === 'join') {
      const spots = frames.slice(0, -1).flatMap((f, k) => (f.pid && frames[k + 1].pid ? [{ pid: f.pid, d: Math.abs(frames[k + 1].at + (f.join?.d || 0) / 2 - at) }] : []));
      return { at, join: spots.sort((a, b) => a.d - b.d)[0]?.pid };
    }
    if (kind === 'text') return owner && layers.some(l => l.id === owner && l.kind === 'text') ? { at, owner } : { at, row: 'text' };
    const on = layers.find(l => l.id === owner);
    if (kind === 'fx') return owner && on?.kind !== 'text' && on?.kind !== 'sound' ? { at, owner } : { at, row: 'fx' };
    return { at, owner };
  };
  const toolOf = (e: React.DragEvent) => e.dataTransfer.types.find(x => x.startsWith(TOOL));
  const dropTool = {
    onDragOver: (e: React.DragEvent) => {
      const k = toolOf(e);
      if (!k) return;
      e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
      const a = aimAt(e, k.slice(TOOL.length) as ToolKind);
      setAim(o => (o && o.owner === a.owner && o.join === a.join && o.row === a.row && Math.abs(o.at - a.at) < 0.02 ? o : a));
    },
    onDragLeave: (e: React.DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setAim(null); },
    onDrop: (e: React.DragEvent) => {
      const k = toolOf(e);
      setAim(null);
      if (!k) return;
      e.preventDefault();
      const a = aimAt(e, k.slice(TOOL.length) as ToolKind);
      onTool(JSON.parse(e.dataTransfer.getData(k)) as Tool, { owner: a.owner, join: a.join, at: a.at });
    },
  };
  const landing = (row: 'fx' | 'text', len: number) => aim?.row === row && <div style={{ left: aim.at * pps, width: Math.max(12, Math.min(len, Math.max(0.3, total - aim.at)) * pps), height: ROW_H - 6 }} className="pointer-events-none absolute top-[3px] z-20 rounded border-2 border-dashed border-pink-400 bg-pink-500/30" />;
  const layerRow = (row: 'over' | 'text' | 'sound', tone: string, hint: string) => (
    <div {...(row === 'text' ? {} : drop(row))} style={{ height: ROW_H * lane[row].n }} className={`relative overflow-x-clip border-t border-slate-800/80 ${over === row ? 'bg-pink-500/15' : ''} ${shut(row)} ${isOff(row) ? 'opacity-40' : ''}`}>
      {!layers.some(l => l.row === row) && <span className="pointer-events-none absolute left-2 top-1.5 text-[10px] text-slate-600">{hint}</span>}
      {layers.filter(l => l.row === row).map(l => (
        <div key={l.id} data-owner={l.id} style={{ left: l.at * pps, width: Math.max(10, l.len * pps), top: lane[row].of[l.id] * ROW_H + 3, height: ROW_H - 6 }} title={`${l.name} · ${short(l.len)} s`}
          className={`absolute flex items-center overflow-hidden rounded text-[10px] font-medium text-white ${tone} ${l.off ? 'opacity-35' : ''} ${on(l.id) ? 'ring-2 ring-white' : aim?.owner === l.id ? 'ring-2 ring-pink-400' : ''}`}>
          <span onPointerDown={e => down(e, 'move', { layer: l })} onPointerMove={move} onPointerUp={up} onDoubleClick={dbl} className="flex h-full min-w-0 flex-1 cursor-grab touch-none items-center gap-1 px-2">
            {l.kind === 'video' || l.kind === 'gif' ? <img src={itemThumb({ ref: l.ref!, kind: l.kind, secs: l.dur })} alt="" draggable={false} className="-ml-2 h-full w-7 shrink-0 object-cover" /> : null}
            <span className="relative truncate">{l.kind === 'text' ? l.text : l.name}</span>{l.fx && <WandSparkles aria-label="has effects" className="h-2.5 w-2.5 shrink-0 text-white/70" />}
          </span>
          {(l.kind === 'sound' || (l.kind === 'video' && l.hasAudio)) && l.ref && l.volume > 0 && <Wave refId={l.ref} start={l.start} end={l.start + l.len * unitOf(l.fx)} width={l.len * pps} volume={l.volume} className="text-white/35" />}
          {edges({ layer: l }, true, true, on(l.id) && l.len * pps > 40)}
        </div>
      ))}
      {row === 'text' && landing('text', 2.5)}
    </div>
  );
  const fxRow = (
    <div style={{ height: ROW_H * lane.fx.n }} className={`relative overflow-x-clip border-t border-slate-800/80 ${shut('fx')} ${isOff('fx') ? 'opacity-40' : ''}`}>
      {!fxBlocks.length && <span className="pointer-events-none absolute left-2 top-1.5 text-[10px] text-slate-600">Looks, effects and moves: drag them here from Edit, or click one</span>}
      {fxBlocks.map(b => {
        const g = ghost?.key === b.key ? ghost : b;
        const lit = b.layer ? on(b.layer.id) : part === b.key;
        const what = b.layer ? { layer: b.layer } : { fx: b };
        const side = b.part?.side;
        return (
          <div key={b.key} style={{ left: g.at * pps, width: Math.max(10, g.len * pps - 1), top: lane.fx.of[b.key] * ROW_H + 3, height: ROW_H - 6 }}
            title={`${b.label} · ${b.title} · ${b.len.toFixed(1)} s${b.layer || side ? '' : b.free ? '. Drag it or its edge to put it anywhere.' : ''}`}
            className={`absolute flex items-center overflow-hidden rounded text-[10px] font-medium text-white ${b.layer ? 'bg-violet-700' : b.owner === 'reel' ? 'bg-violet-900' : 'bg-indigo-700'} ${b.layer?.off ? 'opacity-35' : ''} ${lit ? 'z-10 ring-2 ring-white' : ''}`}>
            <span onPointerDown={e => down(e, 'move', what)} onPointerMove={move} onPointerUp={up} className={`flex h-full min-w-0 flex-1 touch-none items-center gap-1 px-2 ${b.free ? 'cursor-grab' : 'cursor-pointer'}`}><WandSparkles className="h-2.5 w-2.5 shrink-0 text-white/70" /><span className="truncate">{b.label}</span></span>
            {b.free ? edges(what) : side ? edges(what, side === 'leave', side === 'enter') : null}
          </div>
        );
      })}
      {landing('fx', 2)}
    </div>
  );

  return (
    <div className={`select-none text-[11px] text-slate-300 ${rowsView === 'fill' ? 'flex h-full min-h-0 flex-col' : ''}`}>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 px-3 py-1.5">
        <button onClick={clock.toggle} disabled={!total} className="flex h-7 w-[72px] items-center justify-center gap-1 rounded-md bg-pink-600 font-semibold text-white hover:bg-pink-500 disabled:opacity-40">{playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}{playing ? 'Pause' : 'Play'}</button>
        <button onClick={() => clock.seek(0)} aria-label="Back to the start" title="Back to the start" className={tool}><SkipBack className="h-3.5 w-3.5" /></button>
        <Now clock={clock} total={total} />
        <span className="mx-1 h-4 w-px bg-slate-700" />
        <button onClick={frame} disabled={!canSplit} title="Edit only the frame at the white line (F). Double-clicking a frame on the timeline does the same." className={tool}><ScanLine className="h-3.5 w-3.5" /> Edit this frame</button>
        <button onClick={onText} title="A text at the white line" className={tool}><Type className="h-3.5 w-3.5" /> Text</button>
        <button onClick={onAdjust} title="Looks and effects over everything, from the white line on" className={tool}><Layers2 className="h-3.5 w-3.5" /> Adjustment</button>
        <button onClick={onCopy || undefined} disabled={!onCopy} aria-label="Copy" title="Copy the selected blocks (Ctrl+C)" className={tool}><ClipboardCopy className="h-3.5 w-3.5" /></button>
        <button onClick={onPaste || undefined} disabled={!onPaste} aria-label="Paste" title="Paste at the white line (Ctrl+V)" className={tool}><ClipboardPaste className="h-3.5 w-3.5" /></button>
        <button onClick={() => onMarks([...marks.filter(m => Math.abs(m - clock.t) > 0.05), Math.round(clock.t * 100) / 100].sort((a, b) => a - b))} title="A marker at the white line (M). Blocks snap to it; click it to jump there, double-click to remove it." className={tool}><Bookmark className="h-3.5 w-3.5" /> Marker</button>
        <button onClick={() => setMagnet(m => !m)} aria-pressed={magnet} aria-label="Snap to edges and beats" title="Snap to edges and beats" className={`${tool} ${magnet ? '!bg-sky-700 text-white' : ''}`}><Magnet className="h-3.5 w-3.5" /></button>
        <span className="mx-1 h-4 w-px bg-slate-700" />
        <button onClick={undo || undefined} disabled={!undo} aria-label="Undo" title="Undo (Ctrl+Z)" className={tool}><Undo2 className="h-3.5 w-3.5" /></button>
        <button onClick={redo || undefined} disabled={!redo} aria-label="Redo" title="Redo (Ctrl+Y)" className={tool}><Redo2 className="h-3.5 w-3.5" /></button>
        <button onClick={() => setZoom(Math.max(1, zoom / 1.5))} disabled={zoom <= 1} aria-label="Zoom out" title="Zoom out" className={tool}><Minus className="h-3.5 w-3.5" /></button>
        <button onClick={() => setZoom(Math.min(Math.max(24, frameZoom), zoom * 1.5))} aria-label="Zoom in" title="Zoom in" className={tool}><Plus className="h-3.5 w-3.5" /></button>
        <button onClick={() => { clock.pause(); setZoom(cells ? null : frameZoom); }} aria-pressed={cells} title={cells ? 'Back to the blocks' : 'Zoom in until you see every single frame'} className={`${tool} ${cells ? '!bg-sky-700 text-white' : ''}`}><Film className="h-3.5 w-3.5" /> Frames</button>
        <button onClick={() => setZoom(zoom === 1 ? null : 1)} aria-pressed={zoom === 1} title={zoom === 1 ? 'Blocks wide enough to read and grab' : 'The whole Reel at once, without scrolling'} className={`${tool} ${zoom === 1 ? '!bg-sky-700 text-white' : ''}`}><Maximize className="h-3.5 w-3.5" /> Whole Reel</button>
        <div className="ml-auto flex items-center gap-2">{children}{tools}</div>
      </div>
      <div className="flex h-9 shrink-0 items-center gap-2 overflow-x-auto whitespace-nowrap border-y border-slate-800 bg-slate-950/50 px-3">
        {inspector ? <>{inspector}<button onClick={() => onSelect(null)} title="Finished with this block (Esc)" className="sticky right-0 ml-auto flex h-6 shrink-0 items-center gap-1 rounded bg-slate-700 px-2 font-semibold text-white shadow-[-12px_0_12px_#0b1220] hover:bg-slate-600"><Check className="h-3 w-3" /> Done</button></> : <span className="text-slate-500">{cells ? 'Click a frame, then “Edit this frame” (or double-click it) to change only that one.' : 'Click a block to change it. Drag it to another place, or drag its edge to make it shorter or longer.'}</span>}
      </div>
      <BlockBar clock={clock} frames={frames} movable={movable} layers={layers} selected={selected} also={also} hasPart={!!part} canSplit={canSplit} lock={locked}
        onStart={onStart} onSelect={onSelect} onMoveMain={onMoveMain} onSwap={onSwap} onTrimMain={onTrimMain} onMoveLayer={onMoveLayer} onJoinLen={onJoinLen} onSplit={onSplit} onDelete={onDelete} onDuplicate={onDuplicate} onClean={onClean} cleaning={cleaning} />
      <div className={`flex overflow-y-auto bg-slate-950 ${rowsView === 'fill' ? 'min-h-0 flex-1' : rowsView === 'low' ? 'max-h-[20vh]' : 'max-h-[34vh]'}`}>
        <div style={{ width: HEAD }} className="shrink-0 border-r border-slate-800 text-[10px] font-semibold text-slate-400">
          <div className="h-5" />
          {([[Film, 'Main', mainH, 'main'], [Layers2, 'Effects', ROW_H * lane.fx.n, 'fx'], [User, 'On top', ROW_H * lane.over.n, 'over'], [Type, 'Text', ROW_H * lane.text.n, 'text'], [Volume2, 'Sounds', ROW_H * lane.sound.n, 'sound'], [Music, 'Music', ROW_H, 'music']] as const).map(([Icon, l, h, row]) => (
            <div key={l} style={{ height: h }} className={`group flex items-center gap-1 border-t border-slate-800/80 pl-3 pr-1 ${isOff(row) ? 'text-slate-600' : ''}`}><Icon className="h-3 w-3 shrink-0" /> <span className="min-w-0 flex-1 truncate">{l}</span>
              {row !== 'main' && <button onClick={() => onRow(row, 'off')} aria-pressed={isOff(row)} aria-label={`${isOff(row) ? 'Turn on' : 'Turn off'}: ${l}`} title={isOff(row) ? 'Turned off: not seen or heard, also not in the made Reel. Click to turn it on.' : 'Turn this row off (hide / mute it, also in the made Reel)'} className={`rounded p-0.5 hover:bg-slate-800 hover:text-white ${isOff(row) ? 'text-amber-400' : 'text-slate-500 opacity-0 group-hover:opacity-100'}`}>{row === 'sound' || row === 'music' ? (isOff(row) ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />) : isOff(row) ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}</button>}
              <button onClick={() => onRow(row, 'lock')} aria-pressed={locked(row)} aria-label={`${locked(row) ? 'Unlock' : 'Lock'}: ${l}`} title={locked(row) ? 'Locked: nothing here moves by mistake. Click to unlock.' : 'Lock this row'} className={`rounded p-0.5 hover:bg-slate-800 hover:text-white ${locked(row) ? 'text-sky-400' : 'text-slate-500 opacity-0 group-hover:opacity-100'}`}>{locked(row) ? <Lock className="h-3 w-3" /> : <LockOpen className="h-3 w-3" />}</button>
            </div>
          ))}
        </div>
        <div ref={setView} data-scroll className="relative min-w-0 flex-1 overflow-x-auto overflow-y-hidden">
          <div {...dropTool} style={{ width }} className="relative" onPointerDown={() => onSelect(null)} onPointerCancel={() => { grab.current = null; setGhost(null); setLand(null); setDrag(null); }}>
            <Ruler clock={clock} total={total} pps={pps} step={step} timeAt={timeAt} marks={marks} onMarks={onMarks} />
            <div {...drop('main')} style={{ height: mainH }} className={`relative border-t border-slate-800/80 ${over === 'main' ? 'bg-pink-500/15' : ''} ${shut('main')}`}>
              {!frames.length && <span className="pointer-events-none absolute left-2 top-4 text-slate-600">Drop a clip here, or tick what goes in above</span>}
              <div style={{ height: MAIN_H }} className="absolute inset-x-0 bottom-0">
              {drag && slot && <div style={{ left: slot.at * pps, width: Math.max(12, slot.secs * pps - 3) }} className="pointer-events-none absolute inset-y-1 rounded-md border-2 border-dashed border-pink-400 bg-pink-500/20" />}
              {frames.map((f, i) => {
                // it ends where the next one starts: a transition's overlap is shown by its button
                const px = (f.secs - (frames[i + 1] && f.join?.d || 0)) * pps;
                const [, kind, name] = /^(Slide \d+|Story) · (.+)$/.exec(f.label) || ['', '', f.label];
                const tone = f.mediaKey ? 'bg-emerald-800 border-emerald-500' : f.video ? 'bg-sky-800 border-sky-500' : kind === 'Story' ? 'bg-purple-900 border-purple-400' : f.id ? 'bg-indigo-800 border-indigo-400' : 'bg-slate-700 border-slate-500';
                const no = f.id ? movable.indexOf(f) : -1;
                const held = !!drag && drag.id === f.id;
                // the others make room for the one in your hand
                const shift = held ? drag.dx : slot && no >= 0 ? (no > slot.from && no <= slot.to ? -slot.secs * pps : no < slot.from && no >= slot.to ? slot.secs * pps : 0) : 0;
                const lit = on(f.sel);
                return (
                  <div key={f.key} data-owner={f.pid && f.sel} data-block={no >= 0 ? no + 1 : undefined} style={{ left: f.at * pps, width: Math.max(6, px - 3), transform: shift ? `translateX(${shift}px)` : undefined }} title={`${f.label} · ${short(f.secs)} s${f.id ? '. Drag it to another place.' : ''}`}
                    className={`absolute inset-y-1 flex overflow-hidden rounded-md border text-white ${tone} ${held ? 'z-30 opacity-90 shadow-2xl shadow-black ring-2 ring-pink-400' : drag ? 'transition-transform duration-150' : ''} ${lit && !held ? 'ring-2 ring-white' : aim?.owner && aim.owner === f.sel ? 'ring-2 ring-pink-400' : ''}`}>
                    <div onPointerDown={e => down(e, 'move', { frame: f })} onPointerMove={move} onPointerUp={up} onDoubleClick={f.id ? dbl : undefined} className={`flex h-full min-w-0 flex-1 touch-none flex-col ${f.id ? (held ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-pointer'}`}>
                      <span style={{ height: NAME_H }} className={`relative flex w-full shrink-0 items-center gap-1 overflow-hidden whitespace-nowrap bg-black/35 text-[10px] font-semibold ${lit ? 'px-3.5' : 'px-1.5'}`}>
                        {no >= 0 && px > 16 && <b className="text-white/70">{no + 1}</b>}
                        {px > 56 && <span className="min-w-0 flex-1 truncate">{name}</span>}
                        {partsOf(f.fx).length > 0 && px > 90 && <WandSparkles aria-label="has effects" className="h-2.5 w-2.5 shrink-0" />}
                        {px > 38 && <span className="shrink-0 tabular-nums text-white/80">{short(f.secs)} s</span>}
                      </span>
                      <span className={`relative flex min-h-0 w-full flex-1 overflow-hidden ${i && px > 70 ? 'pl-4' : ''}`}>
                        {px > 18 && (f.video || f.pic
                          ? f.thumb && <img src={f.thumb} alt="" draggable={false} className="h-full w-auto max-w-[70%] object-cover" />
                          : <span className="pointer-events-none block w-max"><Scaled width={Math.round(((MAIN_H - 10 - NAME_H) * size.w) / size.h)} size={size}>{f.node}</Scaled></span>)}
                        {kind && px > 90 && <span className="self-center pl-1.5 text-[10px] text-white/70">{kind.split(' ')[0]}</span>}
                        {f.video && (f.video.volume ?? 1) > 0 && !f.video.still && (() => { const r = refOfSrc(f.video.src); return r && <Wave refId={r} start={f.video.start} end={f.video.end} width={px} volume={f.video.volume ?? 1} className="text-white/30" />; })()}
                      </span>
                    </div>
                    {f.id ? edges({ frame: f }, !!f.video, true, lit && px > 40) : f.sel && /^[ic]-/.test(f.sel) ? edges({ card: { sel: f.sel, secs: f.secs } }, false, true, lit && px > 40) : null}
                  </div>
                );
              })}
              {!drag && frames.slice(0, -1).map((f, k) => {
                const b = frames[k + 1];
                if (!f.pid || !b.pid) return null;
                const id = `join:${f.pid}`;
                const d = f.join?.d || 0;
                // next to a single frame the button would cover the frame itself
                if (cells && !d && selected !== id && Math.min(f.secs, b.secs) * pps < 60) return null;
                const name = transitionDef(f.join?.type || '')?.label || f.join?.type || '';
                const near = Math.min(f.secs, b.secs) * pps;
                const w = Math.max(near < 60 ? 20 : 26, d * pps, d && near > 150 ? 84 : 0);
                const hot = aim?.join === f.pid;
                return (
                  <div key={id} style={{ left: b.at * pps - 1, width: w }} className={`absolute bottom-[14px] z-20 h-[26px] -translate-x-1/2 overflow-hidden rounded-md border-2 shadow shadow-black/60 ${hot ? 'border-pink-300 bg-pink-500 text-white ring-2 ring-pink-400' : selected === id ? 'border-white bg-pink-600 text-white' : d ? 'border-slate-900 bg-white text-slate-900 hover:bg-pink-100' : 'border-slate-500 bg-slate-900 text-slate-200 hover:border-pink-400 hover:bg-pink-600 hover:text-white'}`}>
                    <button onPointerDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); onSelect(id); clock.pause(); clock.seek(Math.max(0, b.at - 0.3)); }} title={d ? `Transition: ${name}, ${d.toFixed(2)} s. Click to change it, drag an edge to make it longer.` : 'A plain cut. Click to add a transition.'} aria-label={`Transition after ${f.label}`}
                      className="flex h-full w-full items-center justify-center gap-1 px-1 text-[10px] font-semibold">{d ? <Blend className="h-3.5 w-3.5 shrink-0" /> : <Plus className="h-3.5 w-3.5 shrink-0" />}{w > 58 && <span className="truncate">{name}</span>}</button>
                    {d > 0 && w >= 26 && edges({ join: { pid: f.pid, d, cap: Math.min(f.secs, b.secs) * 0.45 } })}
                  </div>
                );
              })}
              {cells && <FrameCells clock={clock} frames={frames} fps={fps} pps={pps} />}
              {landX !== null && <div style={{ left: landX * pps }} className="pointer-events-none absolute inset-y-0 z-20 w-1 -translate-x-1/2 rounded bg-pink-400" />}
              </div>
              {overs.map(o => <div key={o.key} data-owner={o.sel} title={`${o.label} · ${o.secs.toFixed(1)} s`} style={{ left: o.at * pps, width: Math.max(6, o.secs * pps - 1) }} className={`absolute top-0 z-10 flex h-4 overflow-hidden whitespace-nowrap rounded-sm bg-amber-500 text-[9px] font-semibold text-black ${selected === o.sel ? 'ring-2 ring-white' : aim?.owner === o.sel ? 'ring-2 ring-pink-400' : ''}`}>
                <span onPointerDown={e => { down(e, 'move', { card: o }); clock.seek(Math.max(o.at, Math.min(o.at + o.secs - 0.02, timeAt(e.clientX)))); }} onPointerUp={up} className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-0.5 px-1"><Sparkles className="h-2.5 w-2.5 shrink-0" /><span className="truncate">{o.label}</span>{o.fx && <WandSparkles aria-label="has effects" className="h-2.5 w-2.5 shrink-0" />}</span>
                {edges({ card: o }, o.key === 'end', o.key === 'cover')}
              </div>)}
            </div>
            {fxRow}
            {layerRow('over', 'bg-fuchsia-800', 'Your video, GIFs and pictures over the main track')}
            {layerRow('text', 'bg-amber-700', 'Texts')}
            {layerRow('sound', 'bg-teal-800', 'Sound effects')}
            <div style={{ height: ROW_H }} className={`relative border-t border-slate-800/80 ${shut('music')} ${isOff('music') ? 'opacity-40' : ''}`}>
              {music ? <div style={{ width: Math.max(0, total * pps - 1) }} onPointerDown={e => { e.stopPropagation(); onMusic(); }} title="Click to change the music" className={`absolute inset-y-[3px] flex cursor-pointer items-center truncate rounded bg-slate-700 px-2 text-[10px] text-slate-200 hover:bg-slate-600 ${musicOn ? 'ring-2 ring-white' : ''}`}>{musicWave && total > 0 && <Wave refId={musicWave.ref} start={musicWave.start} end={musicWave.start + total} width={total * pps} volume={musicWave.volume} className="text-white/25" />}<span className="relative truncate">{music}</span></div>
                : <button onPointerDown={e => { e.stopPropagation(); onMusic(); }} className="absolute left-2 top-1 text-[10px] text-slate-400 underline underline-offset-2 hover:text-white">No music. Choose it.</button>}
            </div>
            {beats.length > 0 && <div className="pointer-events-none absolute bottom-0 left-0 h-[10px]">{beats.map(b => <span key={b} style={{ left: b * pps }} className="absolute bottom-1 h-1.5 w-px bg-amber-300" />)}</div>}
            {marks.map(m => <span key={m} style={{ left: m * pps }} className="pointer-events-none absolute inset-y-0 z-10 w-px bg-amber-400/50" />)}
            <Line clock={clock} pps={pps} />
          </div>
        </div>
      </div>
    </div>
  );
}

function blocksOf(owner: string, name: string, at: number, len: number, fx: Fx | undefined, loose: boolean): FxBlock[] {
  return partsOf(fx).map(p => {
    const n = p.side ? Math.min(len, p.secs || 0.4) : len;
    return { key: `${owner}|${p.key}`, label: p.label, title: `on ${name}`, at: p.side === 'leave' ? at + len - n : at, len: n, owner, part: p, free: loose && !!p.free };
  });
}

/** What can be done with the selected block, in words, right above the timeline. */
function BlockBar({ clock, frames, movable, layers, selected, also, hasPart, canSplit, lock, onStart, onSelect, onMoveMain, onSwap, onTrimMain, onMoveLayer, onJoinLen, onSplit, onDelete, onDuplicate, onClean, cleaning }: {
  clock: Clock; frames: Placed[]; movable: Placed[]; layers: Layer[]; selected: string | null; also: string[]; hasPart: boolean; canSplit: boolean; lock: (row: RowName) => boolean;
  onStart: () => void; onSelect: (id: string | null) => void; onMoveMain: (id: string, to: number) => void; onSwap: (a: string, b: string) => void;
  onTrimMain: (f: Placed, how: 'l' | 'r', dx: number) => void; onMoveLayer: (from: Layer, how: Grab, dx: number) => void; onJoinLen: (pid: string, d: number) => void;
  onSplit: () => void; onDelete: () => void; onDuplicate: (() => void) | null; onClean: (() => void) | null; cleaning: string | null;
}) {
  const layer = layers.find(l => l.id === selected);
  const no = movable.findIndex(f => f.sel === selected);
  const f = no >= 0 ? movable[no] : undefined;
  const b = layer ? { at: layer.at, len: layer.len } : f ? { at: f.at, len: f.secs } : null;
  const inside = useClock(clock, c => !!b && c.t > b.at + 0.05 && c.t < b.at + b.len - 0.05);
  const j = selected?.startsWith('join:') ? frames.findIndex(x => `join:${x.pid}` === selected) : -1;
  const other = also.length === 1 ? movable.find(x => x.sel === also[0]) : undefined;
  const shut = layer ? lock(layer.row) : lock('main');
  // a transition after it; the last block: the one before it
  const k = f ? frames.indexOf(f) : -1;
  const joinAt = k < 0 ? undefined : f!.pid && frames[k + 1]?.pid ? f!.pid : frames[k - 1]?.pid && f!.pid ? frames[k - 1].pid : undefined;
  const c = 'flex h-7 shrink-0 items-center gap-1 rounded-md bg-slate-700 px-2 font-semibold text-white hover:bg-slate-600 disabled:opacity-35 disabled:hover:bg-slate-700';
  /** cut off what lies before / after the white line */
  const cut = (how: 'l' | 'r') => { onStart(); const dx = how === 'l' ? clock.t - b!.at : clock.t - (b!.at + b!.len); if (layer) onMoveLayer(layer, how, dx); else onTrimMain(f!, how, dx); };
  const remove = (label: string) => <button onClick={onDelete} disabled={shut} title="Remove it (Delete)" className={`${c} !bg-rose-800 hover:!bg-rose-700`}><Trash2 className="h-3.5 w-3.5" /> {label}</button>;
  const splitIt = <button onClick={onSplit} disabled={!canSplit || shut || (!!b && !inside)} title="Two blocks out of one, at the white line (S)" className={c}><Scissors className="h-3.5 w-3.5" /> Split at the white line</button>;
  return (
    <div role="toolbar" aria-label="Selected block" className="flex h-10 shrink-0 items-center gap-1.5 overflow-x-auto whitespace-nowrap border-b border-slate-800 bg-slate-900 px-3">
      {j >= 0 ? <>
        <span className="text-slate-300">Between <b className="text-white">{frames[j].label}</b> and <b className="text-white">{frames[j + 1]?.label}</b></span>
        {frames[j].join?.d ? <>
          <button onClick={() => { onStart(); onJoinLen(frames[j].pid!, Math.max(0.1, Math.round((frames[j].join!.d - 0.1) * 100) / 100)); }} className={c}><Minus className="h-3.5 w-3.5" /> Shorter</button>
          <button onClick={() => { onStart(); onJoinLen(frames[j].pid!, Math.round(Math.min(2, Math.min(frames[j].secs, frames[j + 1]?.secs ?? 2) * 0.45, frames[j].join!.d + 0.1) * 100) / 100); }} className={c}><Plus className="h-3.5 w-3.5" /> Longer</button>
          {remove('Remove transition')}
        </> : <span className="text-pink-300">Pick a transition in the panel above.</span>}
      </> : also.length ? <>
        <span className="text-slate-300">{also.length + 1} blocks selected</span>
        {f?.id && other?.id && <button onClick={() => onSwap(f.id!, other.id!)} disabled={shut} className={`${c} !bg-pink-600 hover:!bg-pink-500`}><ArrowLeftRight className="h-3.5 w-3.5" /> Swap these two</button>}
        {remove('Remove all')}
      </> : <>
        {f?.id && <>
          <button onClick={() => onMoveMain(f.id!, no - 1)} disabled={no === 0 || shut} title="Changes places with the block before it" className={c}><ArrowLeft className="h-3.5 w-3.5" /> Move left</button>
          <button onClick={() => onMoveMain(f.id!, no + 1)} disabled={no === movable.length - 1 || shut} title="Changes places with the block after it" className={c}>Move right <ArrowRight className="h-3.5 w-3.5" /></button>
        </>}
        {layer && <button onClick={() => { onStart(); onMoveLayer(layer, 'move', clock.t - layer.at); }} disabled={shut} title="It starts at the white line" className={c}><ArrowLeftRight className="h-3.5 w-3.5" /> Move to the white line</button>}
        {splitIt}
        {b && <>
          {(layer || f?.video) && <button onClick={() => cut('l')} disabled={!inside || shut} title="Removes the part of this block before the white line" className={c}>Cut the start off</button>}
          <button onClick={() => cut('r')} disabled={!inside || shut} title="Removes the part of this block after the white line" className={c}>Cut the end off</button>
        </>}
        {joinAt && <button onClick={() => onSelect(`join:${joinAt}`)} disabled={shut} title="How it changes to the next block" className={c}><Blend className="h-3.5 w-3.5" /> Transition</button>}
        {onDuplicate && <button onClick={onDuplicate} title="The same block once more (Ctrl+D)" className={c}><Copy className="h-3.5 w-3.5" /> Duplicate</button>}
        {(onClean || cleaning) && <button onClick={() => onClean?.()} disabled={!!cleaning || !onClean} title="Zooms in on you, blurs who’s behind you, removes grain and background sounds. Your recording itself stays as it is." className={c}><WandSparkles className="h-3.5 w-3.5" /> {cleaning || 'Clean my video'}</button>}
        {(selected || hasPart) && remove('Remove')}
        {!selected && !hasPart && <span className="text-slate-400">Click a block to move, cut or remove it. Ctrl+click a second one to swap the two.</span>}
        {b && !inside && <span className="text-slate-400">To split or cut, put the white line inside this block.</span>}
      </>}
    </div>
  );
}

/** Lines between the frames of each piece, and a box around the one under the white line. */
function FrameCells({ clock, frames, fps, pps }: { clock: Clock; frames: Placed[]; fps: number; pps: number }) {
  const w = pps / fps;
  /** where the frame under the white line starts (counted from its piece, like "Edit this frame" does) */
  const at = useClock(clock, c => {
    const f = frames.filter(x => c.t >= x.at - 0.001 && c.t <= x.at + x.secs + 0.001).pop();
    return f ? f.at + Math.max(0, Math.min(Math.round(f.secs * fps) - 1, Math.floor((c.t - f.at) * fps + 0.1))) / fps : -1;
  });
  return (
    <div aria-hidden className="pointer-events-none absolute inset-y-1 left-0 z-10">
      {frames.map(f => <span key={f.key} style={{ left: f.at * pps, width: f.secs * pps, backgroundImage: `repeating-linear-gradient(to right, rgb(255 255 255 / 0.28) 0 1px, transparent 1px ${w}px)` }} className="absolute inset-y-0" />)}
      {at >= 0 && <span style={{ left: at * pps, width: w }} className="absolute inset-y-0 border-2 border-pink-400 bg-pink-400/15" />}
    </div>
  );
}

function Now({ clock, total }: { clock: Clock; total: number }) {
  const t = useClock(clock, c => time(c.t));
  return <span className="px-1 font-mono tabular-nums text-slate-400"><span className="text-white">{t}</span> / {time(total)}</span>;
}
function Ruler({ clock, total, pps, step, timeAt, marks, onMarks }: { clock: Clock; total: number; pps: number; step: number; timeAt: (x: number) => number; marks: number[]; onMarks: (m: number[]) => void }) {
  return (
    <div role="slider" aria-label="Position in the Reel" aria-valuemin={0} aria-valuemax={Math.round(total)} aria-valuenow={0} tabIndex={0}
      onKeyDown={e => { const s = e.shiftKey ? 1 : 0.1; if (e.key === 'ArrowRight') { e.preventDefault(); clock.seek(clock.t + s); } if (e.key === 'ArrowLeft') { e.preventDefault(); clock.seek(clock.t - s); } }}
      onPointerDown={e => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); clock.pause(); clock.seek(timeAt(e.clientX)); }}
      onPointerMove={e => { if (e.buttons === 1) clock.seek(timeAt(e.clientX)); }}
      className="relative h-5 cursor-pointer touch-none">
      {marks.map(m => (
        <button key={m} style={{ left: m * pps }} onPointerDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); clock.pause(); clock.seek(m); }} onDoubleClick={e => { e.stopPropagation(); onMarks(marks.filter(x => x !== m)); }}
          title={`Marker at ${m.toFixed(1)} s. Click to jump there, double-click to remove it.`} aria-label={`Marker at ${m.toFixed(1)} seconds`} className="absolute top-0 z-20 -translate-x-1/2"><Bookmark className="h-3.5 w-3.5 fill-amber-400 text-amber-400" /></button>
      ))}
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
