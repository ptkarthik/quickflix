'use client';
import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Maximize2, Minimize2, Minus, PanelLeftOpen, X } from 'lucide-react';

/** The Reel maker's panels: tools (left), stage (the preview), rows (the timeline). */
export interface ReelView { tools: 'open' | 'min'; stage: 'open' | 'min'; rows: 'open' | 'min'; big: null | 'tools' | 'stage' | 'rows'; full: boolean; /** sizes you dragged (pixels) */ stageW?: number; rowsH?: number }
const KEY = 'reelView.v1';
const START: ReelView = { tools: 'open', stage: 'open', rows: 'open', big: null, full: false };

export function useReelView() {
  const [view, set] = useState<ReelView>(() => { try { return { ...START, ...JSON.parse(localStorage.getItem(KEY) || '{}'), tools: 'open', big: null }; } catch { return START; } });
  const setView = (f: (v: ReelView) => ReelView) => set(v => { const n = f(v); try { localStorage.setItem(KEY, JSON.stringify(n)); } catch { /* this time only */ } return n; });
  return { view, setView, toolsOn: view.big === 'tools' || (view.tools === 'open' && view.big !== 'stage'), stageOn: view.big === 'stage' || (view.stage === 'open' && view.big !== 'tools') };
}

const b = 'rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white';
/** Minimise, maximise and close, the same on every panel. */
export function PanelButtons({ name, big, small, onMin, onBig, onClose }: { name: string; big: boolean; /** it is minimised now (the same button opens it) */ small?: boolean; onMin: () => void; onBig: () => void; onClose?: () => void }) {
  const min = small ? `Open ${name}` : `Minimise ${name}`;
  const max = big ? `${name[0].toUpperCase()}${name.slice(1)} back to normal` : `Maximise ${name}`;
  return (
    <span className="ml-auto flex shrink-0 items-center">
      <button onClick={onMin} aria-label={min} title={min} className={b}>{small ? <ChevronUp className="h-3.5 w-3.5" /> : name === 'the timeline' ? <ChevronDown className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}</button>
      <button onClick={onBig} aria-label={max} title={max} aria-pressed={big} className={b}>{big ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}</button>
      {onClose && <button onClick={onClose} aria-label={`Close ${name}`} title="Finished here: close it (Esc)" className={b}><X className="h-4 w-4" /></button>}
    </span>
  );
}
/** What is left of a minimised panel: click to open it. */
export function Strip({ label, wide, onOpen }: { label: string; wide: boolean; onOpen: () => void }) {
  return (
    <button onClick={onOpen} title={`Open ${label}`} className={`flex items-center gap-2 border-r border-slate-800 bg-slate-950/50 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white ${wide ? 'h-9 flex-1 justify-center' : 'w-9 shrink-0 flex-col py-3'}`}>
      <PanelLeftOpen className="h-4 w-4 shrink-0" /><span style={wide ? undefined : { writingMode: 'vertical-rl' }}>{label}</span>
    </button>
  );
}
/** Drag to share the room between two panels; double-click for the usual sizes. */
export function Divider({ dir, onMove, onReset }: { dir: 'x' | 'y'; /** d = pixels since the drag began, from = size of the panel after it then */ onMove: (d: number, from: number) => void; onReset: () => void }) {
  const [grab, setGrab] = useState<{ at: number; from: number } | null>(null);
  const x = dir === 'x';
  return (
    <div role="separator" aria-orientation={x ? 'vertical' : 'horizontal'} aria-label="Drag to resize" title="Drag to resize, double-click to reset" onDoubleClick={onReset}
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); const next = e.currentTarget.nextElementSibling!.getBoundingClientRect(); setGrab({ at: x ? e.clientX : e.clientY, from: x ? next.width : next.height }); }}
      onPointerMove={e => { if (grab) onMove((x ? e.clientX : e.clientY) - grab.at, grab.from); }} onPointerUp={() => setGrab(null)}
      className={`shrink-0 touch-none bg-slate-800 hover:bg-pink-500 ${grab ? 'bg-pink-500' : ''} ${x ? 'w-1 cursor-col-resize' : 'h-1 cursor-row-resize'}`} />
  );
}
