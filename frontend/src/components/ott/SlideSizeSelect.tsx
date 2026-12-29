'use client';
import { DESIGNED, SLIDE_SIZES, SlideSize, instagramTakes, soundSize } from '@/lib/slideSize';

/** The shape of the saved slides: the usual ones or your own width and height. */
export function SlideSizeSelect({ size, onSize }: { size: SlideSize; onSize: (s: SlideSize) => void }) {
  const known = SLIDE_SIZES.some(s => s.w === size.w && s.h === size.h);
  const box = 'w-16 rounded-md border border-slate-700 bg-slate-950 px-1.5 py-1 text-xs text-slate-200';
  const type = (k: 'w' | 'h') => (
    <input key={`${k}${size[k]}`} type="number" min={320} max={4096} defaultValue={size[k]} aria-label={k === 'w' ? 'Slide width' : 'Slide height'}
      onBlur={e => onSize(soundSize({ ...size, [k]: +e.target.value }))} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} className={box} />
  );
  return (
    <span className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
      <label className="flex items-center gap-1.5">Size
        <select value={known ? `${size.w}x${size.h}` : 'own'} onChange={e => { const s = SLIDE_SIZES.find(x => `${x.w}x${x.h}` === e.target.value); onSize(s ? { w: s.w, h: s.h } : { w: DESIGNED.w, h: 1440 }); }}
          className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200">
          {SLIDE_SIZES.map(s => <option key={s.name} value={`${s.w}x${s.h}`}>{s.name}</option>)}
          <option value="own">Own size…</option>
        </select>
      </label>
      {!known && <>{type('w')}×{type('h')}</>}
      {!instagramTakes(size) && <span className="text-amber-300">For downloads. Instagram doesn’t take this shape in a carousel, so posting uses 4:5.</span>}
    </span>
  );
}
