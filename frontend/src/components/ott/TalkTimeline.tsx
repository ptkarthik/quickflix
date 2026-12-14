'use client';
import React, { useMemo, useState } from 'react';
import { Minus, Plus } from 'lucide-react';

/** A kept part of your recording (source times). */
export interface TLClip { i: number; start: number; end: number; text: string; broll: 'none' | 'slide' | 'trailer'; film?: string }
/** Anything placed over the video (source times). */
export interface TLItem { id: string; row: 'caption' | 'text' | 'fx'; start: number; end: number; label: string; tone?: string; locked?: boolean }

const ROWS: Array<{ id: 'film' | 'you' | 'caption' | 'text' | 'fx' | 'music'; label: string }> = [
  { id: 'film', label: '🎬 Film' },
  { id: 'you', label: '🎥 You' },
  { id: 'caption', label: '📝 Captions' },
  { id: 'text', label: '🔤 Texts' },
  { id: 'fx', label: '😂 Effects' },
  { id: 'music', label: '🎵 Music' },
];
const ROW_H = 30;
const HEAD_W = 92;
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/**
 * The editor's timeline, in Reel time (the parts you cut are gone). Drag a block to move it, drag its edges to trim,
 * click the ruler to move the playhead. All times are stored in your recording's time, so cuts never lose anything.
 */
export function TalkTimeline({ clips, items, music, playhead, selected, onSeek, onSelect, onMove, onTrimClip }: {
  clips: TLClip[];
  items: TLItem[];
  /** music track name ('' = none) */
  music: string;
  /** playhead in recording time */
  playhead: number;
  selected: string | null;
  onSeek: (src: number) => void;
  onSelect: (id: string | null) => void;
  onMove: (id: string, start: number, end: number) => void;
  onTrimClip: (i: number, start: number, end: number) => void;
}) {
  /** where each clip starts in the Reel */
  const offs = useMemo(() => {
    const out: number[] = [];
    for (let k = 0, o = 0; k < clips.length; k++) { out.push(o); o += clips[k].end - clips[k].start; }
    return out;
  }, [clips]);
  const total = clips.reduce((a, c) => a + (c.end - c.start), 0);
  /** zoom: 1 = the whole Reel fits the timeline's width */
  const [zoom, setZoom] = useState(1);
  const pps = Math.min(400, Math.max(6, (680 / Math.max(1, total)) * zoom)); // pixels per second
  /** recording time → Reel time (a time inside a cut part goes to the next kept part) */
  const toEdit = (t: number) => {
    for (let k = 0; k < clips.length; k++) {
      if (t < clips[k].start) return offs[k];
      if (t <= clips[k].end) return offs[k] + (t - clips[k].start);
    }
    return total;
  };
  /** Reel time → recording time */
  const toSrc = (e: number) => {
    for (let k = 0; k < clips.length; k++) if (e <= offs[k] + (clips[k].end - clips[k].start)) return clips[k].start + Math.max(0, e - offs[k]);
    return clips.length ? clips[clips.length - 1].end : 0;
  };
  /** the block being dragged (kept in a box, not state: it changes on every pointer move) */
  /** the block being dragged (set when you press on it) */
  const [drag, setDrag] = useState<{ id: string; mode: 'move' | 'l' | 'r'; x: number; s: number; e: number; clip?: number } | null>(null);
  const width = Math.max(600, Math.ceil(total * pps) + 40);

  const down = (ev: React.PointerEvent, d: NonNullable<typeof drag>) => {
    ev.stopPropagation();
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    setDrag(d);
    onSelect(d.id);
  };
  const move = (ev: React.PointerEvent) => {
    const d = drag;
    if (!d) return;
    const dx = (ev.clientX - d.x) / pps;
    if (d.clip != null) {
      // trimming your clip: the edge moves in recording time
      if (d.mode === 'l') onTrimClip(d.clip, Math.min(d.e - 0.3, Math.max(0, d.s + dx)), d.e);
      else onTrimClip(d.clip, d.s, Math.max(d.s + 0.3, d.e + dx));
      return;
    }
    const e0 = toEdit(d.s);
    const e1 = toEdit(d.e);
    if (d.mode === 'move') {
      const ns = toSrc(Math.max(0, Math.min(total - 0.2, e0 + dx)));
      onMove(d.id, ns, ns + (d.e - d.s));
    } else if (d.mode === 'l') onMove(d.id, toSrc(Math.max(0, Math.min(e1 - 0.3, e0 + dx))), d.e);
    else onMove(d.id, d.s, toSrc(Math.max(e0 + 0.3, Math.min(total, e1 + dx))));
  };
  const up = () => setDrag(null);
  const seekAt = (ev: React.MouseEvent<HTMLDivElement>) => {
    const r = ev.currentTarget.getBoundingClientRect();
    onSeek(toSrc(Math.max(0, (ev.clientX - r.left) / pps)));
  };

  const block = (key: string, s: number, e: number, cls: string, body: React.ReactNode, opts: { sel: boolean; onDown?: (m: 'move' | 'l' | 'r', ev: React.PointerEvent) => void; title?: string }) => (
    <Block key={key} left={toEdit(s) * pps} width={Math.max(6, (toEdit(e) - toEdit(s)) * pps)} cls={cls} body={body} sel={opts.sel} title={opts.title} onDown={opts.onDown} onMove={move} onUp={up} />
  );

  const ph = toEdit(playhead) * pps;
  const step = pps >= 60 ? 1 : pps >= 25 ? 2 : pps >= 10 ? 5 : 10;
  return (
    <div className="rounded-lg border border-slate-700 bg-slate-950 text-slate-200 select-none">
      <div className="flex items-center gap-2 border-b border-slate-800 px-2 py-1 text-[11px]">
        <span className="font-semibold">Timeline</span>
        <span className="text-slate-500">{fmt(toEdit(playhead))} / {fmt(total)} · drag to move · drag the edges to trim · click the ruler to jump</span>
        <span className="ml-auto flex items-center gap-1">
          <button onClick={() => setZoom(z => Math.max(0.25, z / 1.5))} className="rounded bg-slate-800 p-1 hover:bg-slate-700" title="Zoom out"><Minus className="h-3 w-3" /></button>
          <button onClick={() => setZoom(z => Math.min(20, z * 1.5))} className="rounded bg-slate-800 p-1 hover:bg-slate-700" title="Zoom in"><Plus className="h-3 w-3" /></button>
        </span>
      </div>
      <div className="flex">
        <div style={{ width: HEAD_W }} className="shrink-0 border-r border-slate-800">
          <div className="h-5" />
          {ROWS.map(r => <div key={r.id} style={{ height: ROW_H }} className="flex items-center px-2 text-[10px] text-slate-400">{r.label}</div>)}
        </div>
        <div className="relative overflow-x-auto" onClick={() => onSelect(null)}>
          <div style={{ width }} className="relative">
            {/* ruler */}
            <div className="relative h-5 cursor-pointer border-b border-slate-800" onClick={ev => { ev.stopPropagation(); seekAt(ev); }}>
              {Array.from({ length: Math.floor(total / step) + 1 }, (_, k) => (
                <span key={k} style={{ left: k * step * pps }} className="absolute top-0 h-full border-l border-slate-700 pl-0.5 text-[9px] text-slate-500">{fmt(k * step)}</span>
              ))}
            </div>
            {ROWS.map(r => (
              <div key={r.id} style={{ height: ROW_H }} className="relative border-b border-slate-900" onDoubleClick={ev => { const b = ev.currentTarget.getBoundingClientRect(); onSeek(toSrc((ev.clientX - b.left) / pps)); }}>
                {r.id === 'film' && clips.filter(c => c.broll !== 'none').map(c => block(`f${c.i}`, c.start, c.end,
                  c.broll === 'trailer' ? 'bg-sky-700 text-white' : 'bg-indigo-700 text-white',
                  `${c.broll === 'trailer' ? '🎞' : '🖼'} ${c.film || (c.broll === 'trailer' ? 'trailer' : 'slide')}`,
                  { sel: selected === `c${c.i}`, onDown: (m, ev) => m === 'move' && down(ev, { id: `c${c.i}`, mode: 'move', x: ev.clientX, s: c.start, e: c.end }), title: 'Film picture while you talk — select to change' }))}
                {r.id === 'you' && clips.map(c => block(`c${c.i}`, c.start, c.end, 'bg-emerald-700 text-white', c.text || 'clip',
                  { sel: selected === `c${c.i}`, title: c.text, onDown: (m, ev) => (m === 'move' ? down(ev, { id: `c${c.i}`, mode: 'move', x: ev.clientX, s: c.start, e: c.end }) : down(ev, { id: `c${c.i}`, mode: m, x: ev.clientX, s: c.start, e: c.end, clip: c.i })) }))}
                {(r.id === 'caption' || r.id === 'text' || r.id === 'fx') && items.filter(it => it.row === r.id).map(it => block(it.id, it.start, it.end, it.tone || 'bg-slate-600 text-white', it.label,
                  { sel: selected === it.id, title: it.label, onDown: it.locked ? (m, ev) => { ev.stopPropagation(); onSelect(it.id); } : (m, ev) => down(ev, { id: it.id, mode: m, x: ev.clientX, s: it.start, e: it.end }) }))}
                {r.id === 'music' && (music
                  ? <div style={{ left: 0, width: total * pps, top: 3, height: ROW_H - 6 }} className="absolute flex items-center rounded bg-amber-800/70 px-2 text-[10px] text-amber-100">🎵 {music}</div>
                  : <span className="absolute left-2 top-2 text-[10px] text-slate-600">no music — choose one below the timeline</span>)}
              </div>
            ))}
            <div style={{ left: ph }} className="pointer-events-none absolute bottom-0 top-0 w-0.5 bg-rose-500"><span className="absolute -left-1 top-0 h-2.5 w-2.5 rounded-full bg-rose-500" /></div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** One block on the timeline: drag the middle to move it, the edges to trim. */
function Block({ left, width, cls, body, sel, title, onDown, onMove, onUp }: {
  left: number; width: number; cls: string; body: React.ReactNode; sel: boolean; title?: string;
  onDown?: (m: 'move' | 'l' | 'r', ev: React.PointerEvent) => void; onMove: (ev: React.PointerEvent) => void; onUp: () => void;
}) {
  return (
    <div title={title} onPointerDown={ev => onDown?.('move', ev)} onPointerMove={onMove} onPointerUp={onUp} onClick={ev => ev.stopPropagation()}
      style={{ left, width, top: 3, height: ROW_H - 6 }}
      className={`absolute flex cursor-grab items-center overflow-hidden whitespace-nowrap rounded px-1.5 text-[10px] font-semibold active:cursor-grabbing ${cls} ${sel ? 'ring-2 ring-white' : ''}`}>
      {onDown && <span onPointerDown={ev => onDown('l', ev)} className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize bg-white/30 hover:bg-white/70" />}
      <span className="truncate px-1">{body}</span>
      {onDown && <span onPointerDown={ev => onDown('r', ev)} className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize bg-white/30 hover:bg-white/70" />}
    </div>
  );
}
