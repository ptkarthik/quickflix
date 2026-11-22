'use client';
import React, { useState } from 'react';
import { Dices, X } from 'lucide-react';
import { Overlay } from './Overlay';
import { BACKDROPS, COVER_DESIGNS, CoverReveal, OUTRO_DESIGNS, OUTRO_SUBS, REVEAL_LABEL, SlideDesignChoice, randomOf, shuffleCover, shuffleOutro } from './SlideDesigns';
import { SLIDE_H, SLIDE_W } from './OttSlides';

const sel = 'w-full rounded bg-slate-950 border border-slate-700 px-1.5 py-1 text-[11px]';

/** Under the cover / end slide in the strip: design, background, 🎲, browse all. */
export function DesignControls({ part, value, onChange, resolved, width, onBrowse }: {
  part: 'cover' | 'outro';
  value: SlideDesignChoice;
  onChange: (v: SlideDesignChoice) => void;
  /** the design actually shown (what 'auto' picked) */
  resolved: { design: string; backdrop: string };
  width: number;
  onBrowse: () => void;
}) {
  const isCover = part === 'cover';
  const dKey = isCover ? 'cover' : 'outro';
  const bKey = isCover ? 'coverBg' : 'outroBg';
  const list = isCover ? COVER_DESIGNS : OUTRO_DESIGNS;
  const name = list.find(d => d.id === resolved.design)?.name || '';
  const shuffle = () => onChange({
    ...value,
    [dKey]: isCover ? shuffleCover(resolved.design, (COVER_DESIGNS.find(d => d.id === resolved.design)?.reveal === 'show' ? undefined : randomOf(['hidden', 'tease'] as CoverReveal[]))) : shuffleOutro(resolved.design),
    [bKey]: randomOf(BACKDROPS).id,
    ...(isCover ? {} : { outroSub: randomOf(OUTRO_SUBS) }),
  });
  return (
    <div className="space-y-1" style={{ width }}>
      <div className="flex gap-1">
        <select value={value[dKey]} onChange={e => onChange({ ...value, [dKey]: e.target.value })} title={isCover ? 'Cover design' : 'End slide design'} className={sel}>
          <option value="auto">✨ Auto ({name}){isCover ? ' — varies per post' : ''}</option>
          {isCover
            ? (['hidden', 'tease', 'show'] as CoverReveal[]).map(r => (
              <optgroup key={r} label={REVEAL_LABEL[r]}>{COVER_DESIGNS.filter(d => d.reveal === r).map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</optgroup>
            ))
            : OUTRO_DESIGNS.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <button onClick={shuffle} title="Shuffle — a different design" className="rounded bg-slate-800 hover:bg-slate-700 px-1.5 text-slate-200"><Dices className="w-3.5 h-3.5" /></button>
      </div>
      <div className="flex gap-1">
        <select value={value[bKey]} onChange={e => onChange({ ...value, [bKey]: e.target.value })} title="Background pattern" className={sel}>
          <option value="auto">Pattern: auto ({BACKDROPS.find(b => b.id === resolved.backdrop)?.name})</option>
          {BACKDROPS.map(b => <option key={b.id} value={b.id}>Pattern: {b.name}</option>)}
        </select>
        <button onClick={onBrowse} className="whitespace-nowrap rounded bg-indigo-700 hover:bg-indigo-600 px-1.5 text-[11px] text-white">Browse</button>
      </div>
      {!isCover && (
        <select value={value.outroSub} onChange={e => onChange({ ...value, outroSub: e.target.value })} title="Second line (shown by some end designs)" className={sel}>
          <option value="auto">Second line: auto</option>
          <option value="none">Second line: none</option>
          {OUTRO_SUBS.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      )}
    </div>
  );
}

/** Every design, drawn with this post's own text and pictures — click one to use it. */
export function DesignGallery({ part, render, current, onPick, onClose }: {
  part: 'cover' | 'outro';
  /** draws the slide with a given design id */
  render: (id: string) => React.ReactNode;
  current: string;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState<'all' | CoverReveal>('all');
  const S = 0.2;
  const list = part === 'cover' ? COVER_DESIGNS.filter(d => filter === 'all' || d.reveal === filter) : OUTRO_DESIGNS;
  return (
    <Overlay onEscape={onClose}>
      <div className="fixed inset-0 z-[80] bg-black/70 flex items-center justify-center p-4" onClick={onClose}>
        <div className="w-full max-w-6xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-4 space-y-3" onClick={e => e.stopPropagation()}>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex-1 font-semibold text-slate-100">{part === 'cover' ? `Cover designs (${COVER_DESIGNS.length})` : `End slide designs (${OUTRO_DESIGNS.length})`}</div>
            {part === 'cover' && (['all', 'hidden', 'tease', 'show'] as const).map(f => (
              <button key={f} onClick={() => setFilter(f)} className={`rounded-full px-3 py-1 text-xs ${filter === f ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>
                {f === 'all' ? 'All' : REVEAL_LABEL[f].split(' — ')[0]}
              </button>
            ))}
            <button onClick={onClose} className="rounded p-1 text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
          </div>
          {part === 'cover' && <p className="text-xs text-slate-400">Mystery and Teaser covers don’t give away the films — people swipe to find out. Showcase covers show them (good for Reels). Every design also takes any theme and 5 patterns.</p>}
          <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${SLIDE_W * S}px, 1fr))` }}>
            {list.map(d => (
              <button key={d.id} onClick={() => { onPick(d.id); onClose(); }} className={`text-left rounded-lg p-1 ${current === d.id ? 'ring-2 ring-indigo-500 bg-slate-800' : 'hover:bg-slate-800'}`}>
                <div style={{ width: SLIDE_W * S, height: SLIDE_H * S, overflow: 'hidden', borderRadius: 6 }}>
                  <div style={{ width: SLIDE_W, height: SLIDE_H, transform: `scale(${S})`, transformOrigin: 'top left', pointerEvents: 'none' }}>{render(d.id)}</div>
                </div>
                <div className="mt-1 text-[11px] text-slate-300">{d.name}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </Overlay>
  );
}
