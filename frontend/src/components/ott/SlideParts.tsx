'use client';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Eye, EyeOff, FlipHorizontal2, ImageIcon, Loader2, RotateCcw, Shapes, Square, Type, Upload } from 'lucide-react';
import { BLENDS } from '@/lib/pro-core';
import { designOf, type Design } from '@/lib/snapshot';
import { OpenSlide, isEdited, opened, smallPicture, type Art, type Part, type PartEdit } from '@/lib/slideArt';
import { errorText } from '@/lib/library';
import { FONTS } from './ReelStage';
import { Colour, Slide, btn, head, pill, sel } from './ReelPro';

/** A slide shown from its design, with your changes. `back` = its picture, for the blurred sides of a 4:5 slide. */
export function ArtCard({ design, art, back, middle = false, onParts }: { design: Design; art?: Art; back?: string; /** only the middle 1080×1350 of a tall slide */ middle?: boolean; onParts?: (p: Part[]) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const slide = useRef<OpenSlide | null>(null);
  useLayoutEffect(() => {
    const el = host.current!;
    const o = new OpenSlide(el, design);
    slide.current = o;
    opened.set(el, o);
    return () => { opened.delete(el); };
  }, [design]);
  useLayoutEffect(() => { slide.current?.apply(art); }, [design, art]);
  useEffect(() => { if (slide.current) onParts?.(slide.current.parts); }, [design, onParts]);
  return (
    <div style={{ width: 1080, height: 1920, position: 'relative', overflow: 'hidden', background: '#000' }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a local picture */}
      {back && <img src={back} alt="" style={{ position: 'absolute', inset: -40, width: 1160, height: 2000, objectFit: 'cover', filter: 'blur(30px) brightness(0.8)', maxWidth: 'none' }} />}
      <div ref={host} data-slide style={{ position: 'absolute', left: 0, top: (1920 - design.h) / 2, width: design.w, height: design.h, overflow: 'hidden', clipPath: middle && design.h > 1350 ? `inset(${(design.h - 1350) / 2}px 0)` : undefined }} />
    </div>
  );
}

/** Draws a piece out of sight once, to read its design. */
export function ReadDesign({ children, onDone }: { children: React.ReactNode; onDone: (d: Design | null) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  useEffect(() => {
    let live = true;
    (async () => {
      await document.fonts.ready;
      const el = ref.current?.firstElementChild as HTMLElement | null;
      if (!el) return;
      await Promise.all([...el.querySelectorAll('img')].map(i => i.decode().catch(() => null)));
      const d = await designOf(el, 1080, 1920).catch(() => null);
      if (live) done.current(d);
    })();
    return () => { live = false; };
  }, []);
  return <div aria-hidden style={{ position: 'fixed', left: -36000, top: 0, width: 1080, height: 1920, pointerEvents: 'none' }}><div ref={ref}>{children}</div></div>;
}

const ICON = { text: Type, picture: ImageIcon, box: Square, icon: Shapes };

/** Everything on the clicked slide: pick a part in the list or in the preview and change it. */
export function PartsPanel({ parts, art, picked, onPick, onStart, onPart, onResetAll, state }: {
  parts: Part[] | null;
  art?: Art;
  picked: string | null;
  onPick: (key: string | null) => void;
  /** a change begins (for Undo) */
  onStart: () => void;
  /** null = as it was */
  onPart: (p: Part, change: PartEdit | null) => void;
  onResetAll: () => void;
  state: 'loading' | 'ready' | 'none';
}) {
  if (state === 'none') return <p className="text-slate-400">This picture has no separate parts. Use Place, Looks, Colour, Effects and Move for the whole picture.</p>;
  if (!parts) return <p role="status" className="flex items-center gap-2 text-slate-300"><Loader2 className="h-4 w-4 animate-spin" /> Opening the slide…</p>;
  const p = parts.find(x => x.key === picked);
  return (
    <div className="grid items-start gap-5 md:grid-cols-[minmax(180px,260px)_1fr]">
      <section>
        <div className="mb-1.5 flex items-center justify-between"><span className={head}>On this slide</span>{isEdited(art) && <button onClick={() => { onStart(); onResetAll(); }} className="text-[11px] text-slate-400 underline underline-offset-2 hover:text-white">Undo all changes here</button>}</div>
        <ul className="space-y-0.5">
          {parts.map(x => {
            const Icon = ICON[x.kind];
            const e = art?.[x.key];
            return (
              <li key={x.key} className={`flex items-center rounded-md ${x.key === picked ? 'bg-pink-600 text-white' : 'text-slate-200 hover:bg-slate-800'}`}>
                <button onClick={() => onPick(x.key)} aria-pressed={x.key === picked} className={`flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left ${e?.hidden ? 'opacity-40' : ''}`}><Icon className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{e?.text ?? x.name}</span>{e && isEdited({ a: e }) && <span title="Changed" className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />}</button>
                <button onClick={() => { onStart(); onPart(x, { hidden: e?.hidden ? undefined : true }); }} aria-label={`${e?.hidden ? 'Show' : 'Hide'} ${x.name}`} title={e?.hidden ? 'Show it' : 'Hide it'} className="p-1.5 opacity-70 hover:opacity-100">{e?.hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}</button>
              </li>
            );
          })}
        </ul>
      </section>
      {p ? <PartTools key={p.key} p={p} e={art?.[p.key] || {}} onStart={onStart} on={c => onPart(p, c)} />
        : <p className="rounded-md border border-dashed border-slate-700 p-4 text-slate-300">Click any text, picture or box in the preview (or in the list) to change it. Drag it to move it, drag its corner to resize it, drag the round handle to turn it.</p>}
    </div>
  );
}

function PartTools({ p, e, onStart, on }: { p: Part; e: PartEdit; onStart: () => void; on: (c: PartEdit | null) => void }) {
  const [err, setErr] = useState<string | null>(null);
  const click = (c: PartEdit) => { onStart(); on(c); };
  const slide = (label: string, k: keyof PartEdit, now: number, min: number, max: number, unit = '', zero?: number, step = 1) => <Slide label={label} value={now} min={min} max={max} step={step} unit={unit} zero={zero} onStart={onStart} onChange={v => on({ [k]: v })} />;
  const replace = async (f?: File) => { if (!f) return; setErr(null); try { const src = await smallPicture(f); onStart(); on({ src }); } catch (x) { setErr(errorText(x)); } };
  return (
    <div className="space-y-4">
      {p.kind === 'text' && (
        <section className="space-y-2">
          <textarea aria-label="Words" value={e.text ?? p.text ?? ''} onFocus={onStart} onChange={x => on({ text: x.target.value })} rows={3} className="w-full rounded-md border border-slate-700 bg-slate-950 p-2 text-sm text-slate-100" />
          <div className="flex flex-wrap items-center gap-1.5">
            <select aria-label="Font" value={e.font || ''} onChange={x => click({ font: x.target.value || undefined })} className={sel}><option value="">The slide’s font</option>{FONTS.map(f => <option key={f.id} value={f.id} style={{ fontFamily: f.css }}>{f.label}</option>)}</select>
            <button onClick={() => click({ bold: !(e.bold ?? p.bold) })} className={pill(e.bold ?? !!p.bold)}><b>Bold</b></button>
            <button onClick={() => click({ italic: !(e.italic ?? p.italic) })} className={pill(e.italic ?? !!p.italic)}><i>Italic</i></button>
            <button onClick={() => click({ caps: !(e.caps ?? p.caps) })} className={pill(e.caps ?? !!p.caps)}>CAPS</button>
            {(['left', 'center', 'right'] as const).map(a => <button key={a} onClick={() => click({ align: a })} className={pill((e.align || p.align) === a)}>{a === 'center' ? 'Middle' : a === 'left' ? 'Left' : 'Right'}</button>)}
          </div>
          <div className="flex flex-wrap items-center gap-4"><Colour label="Letters" value={e.color || p.color || '#ffffff'} onStart={onStart} onChange={v => on({ color: v })} />
            <Colour label="Outline" value={e.stroke || '#000000'} onStart={onStart} onChange={v => on({ stroke: v, strokeW: e.strokeW || 8 })} />
            <Colour label="Glow" value={e.glow || '#ff2bd6'} onStart={onStart} onChange={v => on({ glow: v })} />{e.glow && <button onClick={() => click({ glow: undefined })} className={btn}>No glow</button>}</div>
          <div className="grid gap-x-8 gap-y-1.5 lg:grid-cols-2">
            {slide('Letter size', 'size', e.size ?? p.size ?? 50, 12, 300, '', p.size)}
            {slide('Spacing', 'spacing', e.spacing ?? 0, -8, 60, '', 0)}
            {slide('Line height', 'line', e.line ?? 125, 70, 220, '%', 125)}
            {slide('Outline', 'strokeW', e.strokeW ?? 0, 0, 40, '', 0)}
            {slide('Shadow', 'shadow', e.shadow ?? 0, 0, 60, '', 0)}
          </div>
        </section>
      )}
      {p.kind === 'picture' && (
        <section className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <label className={`${btn} cursor-pointer !bg-pink-600 hover:!bg-pink-500`}><Upload className="h-3.5 w-3.5" /> Use another picture<input type="file" accept="image/*" className="hidden" onChange={x => { void replace(x.target.files?.[0]); x.target.value = ''; }} /></label>
            {e.src && <button onClick={() => click({ src: undefined })} className={btn}>The first picture</button>}
            <button onClick={() => click({ flip: !e.flip || undefined })} className={pill(!!e.flip)}><span className="flex items-center gap-1"><FlipHorizontal2 className="h-3.5 w-3.5" /> Flip</span></button>
          </div>
          {err && <p role="alert" className="text-amber-300">{err}</p>}
          <div className="grid gap-x-8 gap-y-1.5 lg:grid-cols-2">
            {slide('Brightness', 'bright', e.bright ?? 100, 0, 250, '%', 100)}
            {slide('Contrast', 'contrast', e.contrast ?? 100, 0, 250, '%', 100)}
            {slide('Colour', 'sat', e.sat ?? 100, 0, 250, '%', 100)}
            {slide('Blur', 'blur', e.blur ?? 0, 0, 60, '', 0)}
          </div>
        </section>
      )}
      <section className="space-y-2 border-t border-slate-800 pt-3">
        <div className={head}>Place and size</div>
        <div className="grid gap-x-8 gap-y-1.5 lg:grid-cols-2">
          {slide('Left / right', 'x', e.x ?? 0, -1080, 1080, '', 0)}
          {slide('Up / down', 'y', e.y ?? 0, -1920, 1920, '', 0)}
          <Slide label="Size" value={(e.s ?? 1) * 100} min={5} max={500} unit="%" zero={100} onStart={onStart} onChange={v => on({ s: v / 100 })} />
          {slide('Turn', 'r', e.r ?? 0, -180, 180, '°', 0)}
          <Slide label="Visible" value={(e.o ?? 1) * 100} min={0} max={100} unit="%" zero={100} onStart={onStart} onChange={v => on({ o: v / 100 })} />
          {p.kind !== 'icon' && !p.whole && slide('Round corners', 'radius', e.radius ?? p.radius ?? 0, 0, 200, '', p.radius)}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {p.kind !== 'picture' && p.kind !== 'icon' && <><Colour label={p.kind === 'text' ? 'Box behind it' : 'Fill'} value={e.bg || p.bg || '#000000'} onStart={onStart} onChange={v => on({ bg: v })} />{(e.bg ?? p.bg) && <button onClick={() => click({ bg: '' })} className={btn}>No fill</button>}</>}
          <label className="flex items-center gap-2">Blend <select value={e.blend || ''} onChange={x => click({ blend: x.target.value || undefined })} className={sel}><option value="">Normal</option>{BLENDS.map(b => <option key={b.id} value={b.css}>{b.label}</option>)}</select></label>
          <button onClick={() => { onStart(); on(null); }} disabled={!isEdited({ a: e })} className={btn}><RotateCcw className="h-3.5 w-3.5" /> As it was</button>
        </div>
      </section>
    </div>
  );
}
