'use client';
/* eslint-disable @next/next/no-img-element -- local pictures */
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BLENDS, shapeCss, sourceAt, type Fx, type Join } from '@/lib/pro-core';
import { boxOf, itemThumb, layerSource, mediaUrl, textStates, useClock, type Clock, type Layer, type TextState, room } from '@/lib/reelTimeline';
import { busyParts, cineArea, cineBounds, cineFonts, cineReady, drawCine, isLight } from '@/lib/cine';
import { FxWrap, transitionView } from './ProView';
import { opened, partAt, type Art, type OpenSlide, type Part } from '@/lib/slideArt';
import { Scaled, Shot, StillPicture, type FrameSize, type PreviewFrame } from './ReelPreview';

/** A piece of the main track with the time it starts, its looks and the transition after it. */
/** sel = what a click selects (slides, shots, your clips, covers, the finale's title) */
export type Placed = PreviewFrame & { at: number; fx?: Fx; join?: Join; sel?: string };
/** A picture over the main track that isn't yours to move (the cover over the first seconds, the ending over the last). */
export interface Over { sel: string; /** its design, when it can be opened into parts */ ak?: string; fx?: Fx; key: string; label: string; at: number; secs: number; node: React.ReactNode }

export const FONTS: Array<{ id: string; label: string; css: string }> = [
  ['poppins', 'Poppins'], ['anton', 'Anton'], ['bebas', 'Bebas'], ['oswald', 'Oswald'], ['teko', 'Teko'], ['archivo', 'Archivo'], ['russo', 'Russo'], ['righteous', 'Righteous'], ['alfaslab', 'Alfa Slab'], ['bungee', 'Bungee'], ['blackops', 'Black Ops'], ['orbitron', 'Orbitron'],
  ['playfair', 'Playfair'], ['abril', 'Abril'], ['cinzel', 'Cinzel'], ['pacifico', 'Pacifico'], ['dancing', 'Dancing'], ['marker', 'Marker'], ['typewriter', 'Typewriter'], ['creepster', 'Creepster'], ['monoton', 'Monoton'], ['tamil', 'Tamil'],
].map(([id, label]) => ({ id, label, css: `var(--font-${id})` }));

/** A text as it's put in the Reel: the whole frame, see-through, the text at its height. `state` = how far its words are. */
export function TextCard({ l, size, accent, state }: { l: Layer; size: FrameSize; accent: string; state?: TextState }) {
  const s = l.style || {};
  const boxed = s.bg !== undefined ? !!s.bg : l.look === 'box' || !l.look;
  const stroke = s.strokeW ?? (l.look === 'outline' ? 10 : 0);
  const look: React.CSSProperties = {
    color: s.color || (boxed && !s.bg ? '#000' : '#fff'),
    ...(boxed ? { background: s.bg || accent, padding: '0.18em 0.45em', borderRadius: 22, boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone' } : {}),
    ...(stroke ? { WebkitTextStroke: `${stroke}px ${s.stroke || '#000'}`, paintOrder: 'stroke fill' } : {}),
    ...(s.glow ? { textShadow: `0 0 18px ${s.glow}, 0 0 44px ${s.glow}` } : !boxed && !stroke ? { textShadow: '0 4px 18px rgba(0,0,0,0.85)' } : {}),
    ...(s.to && !boxed ? { backgroundImage: `linear-gradient(180deg, ${s.color || '#fff'}, ${s.to})`, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' } : {}),
  };
  const align = s.align || 'center';
  const text = l.text || '';
  let body: React.ReactNode = <span style={look}>{l.words === 'type' && state && Number.isFinite(state.shown) ? [...text].slice(0, state.shown).join('') : text}</span>;
  if (l.words === 'words' || l.words === 'karaoke') {
    const tokens = text.split(/(\s+)/);
    body = tokens.map((t, i) => {
      if (!t.trim()) return <span key={i}>{t}</span>;
      const n = tokens.slice(0, i).filter(x => x.trim()).length;
      const lit = state?.lit === n;
      return <span key={i} style={{ ...look, display: 'inline-block', margin: '0 0.05em', opacity: state && n >= state.shown ? 0 : 1, ...(lit ? { color: s.hi || '#facc15', WebkitTextFillColor: s.hi || '#facc15', transform: 'scale(1.06)' } : {}) }}>{t}</span>;
    });
  }
  return (
    <div style={{ width: size.w, height: size.h, position: 'relative', background: 'transparent' }}>
      <div style={{ position: 'absolute', left: size.w * 0.06, right: size.w * 0.06, top: `${l.box.y * 100}%`, height: `${l.box.h * 100}%`, display: 'flex', alignItems: 'center', justifyContent: align === 'center' ? 'center' : align === 'left' ? 'flex-start' : 'flex-end', textAlign: align }}>
        <div data-text style={{ fontFamily: `${FONTS.find(f => f.id === s.font)?.css || 'var(--font-poppins)'}, "Nirmala UI", "Segoe UI", sans-serif`, fontWeight: s.font && s.font !== 'poppins' && s.font !== 'tamil' ? 400 : 800, fontStyle: s.italic ? 'italic' : undefined, textTransform: s.caps ? 'uppercase' : undefined, letterSpacing: s.spacing ? `${s.spacing / 100}em` : undefined, fontSize: l.textSize || 84, lineHeight: 1.35, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{body}</div>
      </div>
    </div>
  );
}

/** What is dragged in the preview: a part of the slide, the whole block, or something on top. */
export type Hold = 'part' | 'piece' | 'layer';
export type Pull = { how: 'move'; /** of the picture's width and height */ x: number; y: number } | { how: 'size'; k: number } | { how: 'turn'; deg: number };

function Knob({ how, onHold, onPull }: { how: 'size' | 'turn'; onHold: () => void; onPull: (p: Pull) => void }) {
  const from = useRef<{ x: number; y: number; d: number; a: number } | null>(null);
  return (
    <span role="button" aria-label={how === 'size' ? 'Resize' : 'Turn'} title={how === 'size' ? 'Drag to resize' : 'Drag to turn'}
      className={`pointer-events-auto absolute h-4 w-4 touch-none border-2 border-pink-500 bg-white ${how === 'size' ? '-bottom-0.5 -right-0.5 group-data-[small]/h:-bottom-3 group-data-[small]/h:-right-3 cursor-nwse-resize rounded-sm' : 'left-1/2 top-1 -translate-x-1/2 group-data-[small]/h:-top-6 cursor-grab rounded-full'}`}
      onPointerDown={e => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        const r = e.currentTarget.parentElement!.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        from.current = { x, y, d: Math.max(6, Math.hypot(e.clientX - x, e.clientY - y)), a: Math.atan2(e.clientY - y, e.clientX - x) };
        onHold();
      }}
      onPointerMove={e => {
        const f = from.current;
        if (!f) return;
        if (how === 'size') { onPull({ how, k: Math.hypot(e.clientX - f.x, e.clientY - f.y) / f.d }); return; }
        let g = ((Math.atan2(e.clientY - f.y, e.clientX - f.x) - f.a) * 180) / Math.PI;
        if (g > 180) g -= 360;
        if (g < -180) g += 360;
        onPull({ how, deg: g });
      }}
      onPointerUp={() => { from.current = null; }} />
  );
}

/** The frame around what is selected, with a corner to resize it and a round handle to turn it. */
function Handles({ find, box, onPull, onHold }: { find: () => Element | null | undefined; box: React.RefObject<HTMLDivElement | null>; onHold: () => void; onPull: (p: Pull) => void }) {
  const me = useRef<HTMLDivElement>(null);
  const look = useRef(find);
  useEffect(() => { look.current = find; });
  useEffect(() => {
    let id = 0;
    const go = () => {
      id = requestAnimationFrame(go);
      const el = look.current(), b = box.current, m = me.current;
      if (!m || !b) return;
      if (!el) { m.style.display = 'none'; return; }
      const r = el.getBoundingClientRect(), o = b.getBoundingClientRect();
      const l = Math.max(1, r.left - o.left), t = Math.max(1, r.top - o.top), x = Math.min(o.width - 1, r.right - o.left), y = Math.min(o.height - 1, r.bottom - o.top);
      m.toggleAttribute('data-small', y - t < 90 && t > 26 && x < o.width - 14);
      Object.assign(m.style, { display: 'block', left: `${l}px`, top: `${t}px`, width: `${Math.max(8, x - l)}px`, height: `${Math.max(8, y - t)}px` });
    };
    go();
    return () => cancelAnimationFrame(id);
  }, [box]);
  return (
    <div ref={me} data-handles style={{ position: 'absolute', display: 'none' }} className="group/h pointer-events-none z-[8] rounded-sm ring-2 ring-pink-500">
      <Knob how="size" onHold={onHold} onPull={onPull} />
      <Knob how="turn" onHold={onHold} onPull={onPull} />
    </div>
  );
}

const activeLayers = (layers: Layer[], t: number) => layers.filter(l => !l.off && t >= l.at - 0.01 && t < l.at + l.len);

/** The Reel as it will play, at the white line: the main track, what lies on top, the sounds and the music. */
export function ReelStage({ clock, frames, overs, layers, master, luts, size, accent, music, guide, selected, onSelect, onBox, onBoxStart, empty, part, art, onPick, onHold, onPull }: {
  /** the chosen part of the selected slide, and that slide's changes */
  part: string | null;
  art?: Art;
  onPick: (p: Part | null) => void;
  /** a drag begins / goes on */
  onHold: (w: Hold, key?: string) => void;
  onPull: (p: Pull) => void;
  clock: Clock;
  frames: Placed[];
  overs: Over[];
  layers: Layer[];
  /** look and effects of the whole Reel */
  master?: Fx;
  /** your colour tables: their nearest matrix, by id */
  luts: Record<string, number[]>;
  size: FrameSize;
  accent: string;
  /** at = when it starts in the Reel (after a cover put in front) */
  music: { src: string; start: number; volume: number; at: number; /** silent between these seconds: a list of [from, to] as text */ hush?: string } | null;
  /** show what Instagram / YouTube buttons cover */
  guide: boolean;
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** a layer moved with the mouse */
  onBox: (id: string, x: number, y: number) => void;
  onBoxStart: () => void;
  empty: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(240);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setW(Math.max(80, Math.floor(Math.min(el.clientWidth, (el.clientHeight * size.w) / size.h))));
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    fit();
    return () => ro.disconnect();
  }, [size.w, size.h]);
  const h = Math.round((w * size.h) / size.w);
  const stage = { w, h };

  const playing = useClock(clock, c => c.playing);
  const n = useClock(clock, c => c.n);
  const i = useClock(clock, c => { let k = -1; for (let j = 0; j < frames.length; j++) if (c.t >= frames[j].at - 0.001) k = j; return k; });
  /** while you work on the slide under a cover, the cover steps aside (it's back when the Reel plays) */
  const aside = useClock(clock, c => !c.playing) && !!selected && !/^[ic]-/.test(selected) && frames.some(f => f.sel === selected);
  const onTop = useClock(clock, c => (aside ? [] : overs).filter(o => c.t >= o.at && c.t < o.at + o.secs).map(o => o.key).join(' '));
  const live = useClock(clock, c => activeLayers(layers, c.t).map(l => l.id).join(' ')).split(' ');
  /** the piece before is still leaving */
  const leaving = useClock(clock, c => i > 0 && !!frames[i - 1] && c.t < frames[i - 1].at + frames[i - 1].secs);

  const musicOn = useClock(clock, c => c.t >= (music?.at || 0) - 0.02);

  const drag = useRef<{ id: string; x: number; y: number; bx: number; by: number } | null>(null);
  const total = frames.length ? frames[frames.length - 1].at + frames[frames.length - 1].secs : 0;
  const lutOf = (fx?: Fx) => (fx?.lut ? luts[fx.lut] : null);

  /** something on top: it can be dragged; cut to its shape, with its frame, looks and movement */
  const item = (l: Layer) => {
    const b = boxOf(l, size);
    const whole = l.kind === 'text';
    const clip = shapeCss(l.round ? 'circle' : l.fx?.shape, l.fx?.draw);
    const bd = l.fx?.border && !l.fx.chroma && l.kind === 'video' ? (l.fx.border * w) / 1080 : 0;
    return (
      <div key={l.id} onClick={e => e.stopPropagation()}
        onPointerDown={e => { e.stopPropagation(); onSelect(l.id); if (whole) onHold('layer', l.id); else onBoxStart(); e.currentTarget.setPointerCapture(e.pointerId); drag.current = { id: l.id, x: e.clientX, y: e.clientY, bx: l.box.x, by: l.box.y }; }}
        onPointerMove={e => { const d = drag.current; if (d?.id !== l.id) return; if (whole) { if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 2) onPull({ how: 'move', x: (e.clientX - d.x) / w, y: (e.clientY - d.y) / h }); } else onBox(l.id, d.bx + (e.clientX - d.x) / w, d.by + (e.clientY - d.y) / h); }}
        onPointerUp={() => { drag.current = null; }}
        title="Drag to move it" data-layer={l.id}
        style={{ position: 'absolute', left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%`, mixBlendMode: BLENDS.find(x => x.id === l.fx?.blend)?.css as React.CSSProperties['mixBlendMode'] }}
        className={`cursor-move touch-none `}>
        <FxWrap fx={l.fx} clock={clock} at={l.at} len={l.len} stage={stage} uid={l.id} lut={lutOf(l.fx)} style={whole ? undefined : { clipPath: clip, overflow: 'hidden', background: bd ? l.fx?.borderColor : undefined }}>
          {l.cine && whole ? <div style={{ position: 'absolute', left: -b.x * w, top: -b.y * h, width: w, height: h, pointerEvents: 'none' }}><CineLive l={l} clock={clock} size={size} w={w} edit={!playing && selected === l.id} /></div> : whole
            ? <div style={{ position: 'absolute', left: -b.x * w, top: -b.y * h, width: w, height: h, pointerEvents: 'none' }}><div style={{ transform: `scale(${w / size.w})`, transformOrigin: 'top left', width: size.w, height: size.h }}><TextLive l={l} clock={clock} size={size} accent={accent} /></div></div>
            : (
              <div style={{ position: 'absolute', inset: bd, clipPath: bd ? clip : undefined, overflow: 'hidden' }}>
                {l.kind === 'video' ? <LayerVideo l={l} clock={clock} n={n} playing={playing} />
                  : l.kind === 'gif' ? <Gif l={l} /> : <img src={mediaUrl(l.ref!)} alt="" draggable={false} className={`h-full w-full ${l.fill ? 'object-cover' : 'object-contain'}`} />}
              </div>
            )}
        </FxWrap>
      </div>
    );
  };

  // the piece that leaves, the one on now and the next one already loading behind it
  let picture: React.ReactNode[] = [i - 1, i, i + 1].map(k => {
    const f = frames[k];
    if (!f || (k === i - 1 && !leaving)) return null;
    const now = k <= i;
    const v = f.video;
    const timed = v && f.fx && (f.fx.speed || f.fx.ramp || f.fx.reverse || f.fx.still);
    const at = () => sourceAt(v!.start, v!.end, f.fx, Math.max(0, clock.t - f.at));
    return (
      <Joining key={f.key} cur={k === i} clock={clock} f={f} before={frames[k - 1]} next={frames[k + 1]} shown={now}>
        <FxWrap fx={f.fx} clock={clock} at={f.at} len={f.secs} stage={stage} uid={`p${f.key.replace(/[^\w-]/g, '')}`} lut={lutOf(f.fx)}>
          {v
            ? <Shot v={f.fx?.still ? { ...v, still: true } : v} width={w} size={size} blurred playing={now && playing} sync={timed
              ? { n: now ? n + 1 : 0, pos: () => (now ? at().pos : f.fx!.reverse ? v.end : v.start), speed: () => at().speed || 1, back: !!f.fx!.reverse }
              : { n: now ? n + 1 : 0, pos: () => (now ? v.start + Math.max(0, clock.t - f.at) * (v.rate || 1) : v.start) }} />
            : f.pic ? <div style={{ width: w, height: (w * size.h) / size.w }}><StillPicture pic={f.pic} /></div> : <Scaled width={w} size={size}>{f.node}</Scaled>}
        </FxWrap>
      </Joining>
    );
  });
  // what lies on top, in order; an adjustment changes everything below it
  for (const l of layers) {
    if (isLight(l) && !l.off && live.includes(l.id)) { picture.push(<CineLive key={l.id} l={l} clock={clock} size={size} w={w} />); continue; }
    if (l.kind === 'sound' || l.kind === 'text' || l.off) continue;
    const on = live.includes(l.id);
    if (l.kind === 'adjust') picture = [<FxWrap key={l.id} fx={on ? l.fx : undefined} clock={clock} at={l.at} len={l.len} stage={stage} uid={l.id} lut={lutOf(l.fx)} style={{ overflow: 'hidden' }}>{picture}</FxWrap>];
    else if (on) picture.push(item(l));
  }

  const screen = useRef<HTMLDivElement>(null);
  const overNow = overs.find(o => o.sel === selected && onTop.split(' ').includes(o.key));
  const overEl = () => (overNow ? screen.current?.querySelector(`[data-over="${overNow.sel}"]`) : null) || null;
  const nowEl = () => overEl() || screen.current?.querySelector('[data-now]') || null;
  const slideNow = (): OpenSlide | null => { const el = nowEl()?.querySelector('[data-slide]'); return (el && opened.get(el)) || null; };
  const hold = useRef<{ x: number; y: number; id: number; what: Hold; part: Part | null; moving: boolean } | null>(null);
  /** a press on the picture: the block under it, or (once it's selected) the part of the slide there; dragging moves it */
  const press = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    clock.pause();
    const o = (aside ? [] : overs).filter(x => clock.t >= x.at && clock.t < x.at + x.secs).pop();
    const f = frames[i];
    const id = o?.sel || f?.sel || null;
    if (!id) { onSelect(null); return; }
    const slide = o && o.sel !== selected ? null : slideNow();
    const hit = slide ? partAt(slide, e.clientX, e.clientY, art) : null;
    if (id !== selected) { onSelect(id); if (!hit) return; }
    if (o ? !o.ak : !f?.pid) return;
    onPick(hit);
    hold.current = { x: e.clientX, y: e.clientY, id: e.pointerId, what: hit ? 'part' : 'piece', part: hit, moving: false };
  };
  const pull = (e: React.PointerEvent) => {
    const g = hold.current;
    if (!g) return;
    const x = e.clientX - g.x, y = e.clientY - g.y;
    if (!g.moving) { if (Math.hypot(x, y) < 4) return; g.moving = true; e.currentTarget.setPointerCapture(g.id); onHold(g.what, g.part?.key); }
    onPull({ how: 'move', x: x / w, y: y / h });
  };
  const ring = !!selected && !!overNow;
  const layerOn = layers.find(l => l.id === selected && l.kind !== 'sound' && l.kind !== 'adjust' && live.includes(l.id));
  const pieceOn = !playing && (overNow ? !!overNow.ak : !onTop && !!frames[i]?.pid && frames[i].sel === selected);

  return (
    <div ref={box} className="flex h-full min-h-0 w-full items-center justify-center">
      <div ref={screen} style={{ width: w, height: h }} className="relative isolate touch-none overflow-hidden rounded-lg border border-slate-800 bg-black" onPointerDown={press} onPointerMove={pull} onPointerUp={() => { hold.current = null; }} title="Click anything to change it, drag to move it">
        {!frames.length && !layers.length && <div className="flex h-full items-center justify-center px-5 text-center text-xs text-slate-500">{empty}</div>}
        <FxWrap fx={master} clock={clock} at={0} len={Math.max(0.1, total)} stage={stage} uid="master" lut={lutOf(master)}>{picture}</FxWrap>
        {layers.filter(l => l.kind === 'text' && !isLight(l) && live.includes(l.id)).map(item)}
        {master?.progress && <Progress clock={clock} total={total} color={master.progress} />}
        {overs.filter(o => onTop.split(' ').includes(o.key)).map(o => <div key={o.key} data-over={o.sel} className="pointer-events-none absolute inset-0"><FxWrap fx={o.fx} clock={clock} at={o.at} len={o.secs} stage={stage} uid={o.sel} lut={lutOf(o.fx)}><Scaled width={w} size={size}>{o.node}</Scaled></FxWrap></div>)}
        {!playing && layerOn && <Handles key={layerOn.id} box={screen} find={() => { const l = screen.current?.querySelector(`[data-layer="${layerOn.id}"]`); return l?.querySelector('[data-text]') || l; }} onHold={() => onHold('layer', layerOn.id)} onPull={onPull} />}
        {pieceOn && <Handles key={part || 'piece'} box={screen} find={() => (part ? slideNow()?.el(part) : nowEl()?.firstElementChild)} onHold={() => onHold(part ? 'part' : 'piece', part || undefined)} onPull={onPull} />}
        {ring && <div className="pointer-events-none absolute inset-0 z-[5] rounded-lg ring-2 ring-inset ring-pink-500" />}
        {layers.filter(l => live.includes(l.id) && l.kind === 'sound').map(l => <LayerSound key={l.id} l={l} clock={clock} n={n} playing={playing} />)}
        {music && musicOn && <MusicSound {...music} low={JSON.stringify(layers.filter(l => l.duck && !l.off && l.hasAudio && l.volume > 0).map(l => [l.at, l.at + l.len]))} clock={clock} n={n} playing={playing} />}
        {guide && size.h > size.w && (
          <div className="pointer-events-none absolute inset-0 text-[9px] text-white/80">
            <div className="absolute inset-x-0 top-0 border-b border-dashed border-amber-300/80 bg-amber-500/20" style={{ height: '11%' }} />
            <div className="absolute inset-x-0 bottom-0 flex items-end justify-center border-t border-dashed border-amber-300/80 bg-amber-500/20 pb-1" style={{ height: '17%' }}>covered by the app</div>
            <div className="absolute right-0 border-l border-dashed border-amber-300/80 bg-amber-500/20" style={{ top: '48%', bottom: '17%', width: '13%' }} />
          </div>
        )}
      </div>
    </div>
  );
}

/** One piece while it comes in over the one before, and while the next one comes in over it. */
function Joining({ clock, f, before, next, shown, cur, children }: { cur: boolean; clock: Clock; f: Placed; before?: Placed; next?: Placed; shown: boolean; children: React.ReactNode }) {
  const look = useClock(clock, c => {
    const p1 = before?.join?.d ? (c.t - f.at) / before.join.d : 1;
    if (p1 >= 0 && p1 < 1) { const v = transitionView(before!.join!.type, p1); return JSON.stringify([v.b, v.veil]); }
    const p2 = f.join?.d && next ? (c.t - next.at) / f.join.d : -1;
    return p2 >= 0 && p2 <= 1 ? JSON.stringify([transitionView(f.join!.type, p2).a]) : '';
  });
  const [css, veil] = look ? (JSON.parse(look) as [React.CSSProperties, { c: string; o: number } | undefined]) : [{}, undefined];
  return (
    <>
      <div data-now={cur || undefined} className="absolute inset-0 overflow-hidden" style={{ visibility: shown ? 'visible' : 'hidden', ...css }} aria-hidden={!shown}>{children}</div>
      {veil && shown && <div className="pointer-events-none absolute inset-0 z-[3]" style={{ background: veil.c, opacity: veil.o }} />}
    </>
  );
}
function Progress({ clock, total, color }: { clock: Clock; total: number; color: string }) {
  const p = useClock(clock, c => Math.round((c.t / Math.max(0.1, total)) * 400) / 4);
  return <div className="pointer-events-none absolute bottom-0 left-0" style={{ width: `${p}%`, height: '0.7%', background: color }} />;
}
/** A film-title effect, drawn at the clock's time with the same code as the made video. `edit` = selected and still: its words can be seen from its very start. */
function CineLive({ l, clock, size, w, edit = false }: { l: Layer; clock: Clock; size: FrameSize; w: number; edit?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [, fontsIn] = useState(0);
  const area = cineArea(l, size), words = !isLight(l), k = Math.min(1, (w * Math.min(2, window.devicePixelRatio || 1)) / size.w);
  const top = area.top * size.h, high = (area.bottom - area.top) * size.h, cw = Math.max(2, Math.round(size.w * k)), ch = Math.max(2, Math.round(high * k));
  useEffect(() => { if (cineReady(l)) return; let on = true; void cineFonts(l).then(() => { if (on) fontsIn(x => x + 1); }); return () => { on = false; }; });
  useEffect(() => {
    const [before, after] = l.fx?.part || [0, 0], whole = before + l.len + after, busy = busyParts(l.cine!, whole);
    let last = -1;
    const draw = () => {
      const c = ref.current;
      if (!c) return;
      let t = Math.max(0, Math.min(whole - 0.001, before + clock.t - l.at));
      if (edit && t < 0.06) t = busy[0]?.[1] ?? 0;
      // standing still: once is enough
      const now = busy.some(([a, b]) => t >= a && t <= b) ? t : -2 - busy.filter(([, b]) => t > b).length;
      if (now === last) return;
      last = now;
      drawCine(c, l, size, t, whole, k, top);
    };
    draw();
    return clock.subscribe(draw);
  });
  const b = words && l.cine ? cineBounds(l, size) : null;
  return (
    <>
      <canvas ref={ref} width={cw} height={ch} className="pointer-events-none absolute left-0 w-full" style={{ top: `${area.top * 100}%`, height: `${(area.bottom - area.top) * 100}%` }} />
      {b && <div data-text className="pointer-events-none absolute" style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }} />}
    </>
  );
}
function TextLive({ l, clock, size, accent }: { l: Layer; clock: Clock; size: FrameSize; accent: string }) {
  const states = textStates(l);
  const k = useClock(clock, c => { let j = 0; states.forEach((s, i) => { if (c.t - l.at >= s.from) j = i; }); return j; });
  return <TextCard l={l} size={size} accent={accent} state={states[k]} />;
}

/** A player that follows the clock (`at` = the second of its file and the speed, now). */
function useSynced<T extends HTMLMediaElement>(n: number, playing: boolean, at: () => { pos: number; speed: number }, volume: number, o: { varies?: boolean; back?: boolean } = {}) {
  const el = useRef<T>(null);
  useEffect(() => {
    const m = el.current;
    if (!m) return;
    const go = () => {
      const a = at();
      m.currentTime = Math.max(0, a.pos);
      m.volume = room.quiet ? 0 : Math.min(1, Math.max(0, volume));
      if (a.speed) m.playbackRate = Math.min(16, Math.max(0.0625, a.speed));
      if (playing && a.speed && !o.back) m.play().catch(() => null); else m.pause();
    };
    if (m.readyState >= 1) { go(); return; }
    m.addEventListener('loadedmetadata', go, { once: true });
    return () => m.removeEventListener('loadedmetadata', go);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `n` says when to jump; the place is read at that moment
  }, [n, playing, volume]);
  useEffect(() => {
    if (!playing || (!o.varies && !o.back)) return;
    const id = setInterval(() => {
      const m = el.current;
      if (!m) return;
      const a = at();
      if (o.back) m.currentTime = Math.max(0, a.pos); else if (a.speed) m.playbackRate = Math.min(16, Math.max(0.0625, a.speed));
    }, 80);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `at` reads the clock itself
  }, [playing, n, o.varies, o.back]);
  return el;
}
function LayerVideo({ l, clock, n, playing }: { l: Layer; clock: Clock; n: number; playing: boolean }) {
  const ref = useSynced<HTMLVideoElement>(n, playing, () => layerSource(l, clock.t - l.at), l.volume, { varies: !!l.fx?.ramp, back: !!l.fx?.reverse });
  const key = l.fx?.chroma;
  return (
    <>
      <video key={key ? 'key' : 'plain'} ref={ref} src={mediaUrl(l.ref!)} crossOrigin={key ? 'anonymous' : undefined} playsInline preload="auto" muted={!playing || !l.volume} className="pointer-events-none h-full w-full object-cover" style={{ objectPosition: l.pan === undefined ? undefined : `${l.pan * 100}% 50%`, transform: `${l.mirror ? 'scaleX(-1)' : ''}${l.near ? ` scale(${l.near})` : ''}`.trim() || undefined, transformOrigin: l.near ? `${(l.pan ?? 0.5) * 100}% 50%` : undefined, opacity: key ? 0 : 1 }} />
      {key && <KeyCanvas video={ref} color={key} sim={(l.fx?.chromaSim ?? 16) / 100} soft={(l.fx?.chromaSoft ?? 8) / 100} mirror={l.mirror} />}
    </>
  );
}
/** The green screen taken out, with the same sum as the finished video. */
function KeyCanvas({ video, color, sim, soft, mirror }: { video: React.RefObject<HTMLVideoElement | null>; color: string; sim: number; soft: number; mirror: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let raf = 0;
    const uv = (r: number, g: number, b: number) => [-0.169 * r - 0.331 * g + 0.5 * b, 0.5 * r - 0.419 * g - 0.081 * b];
    const [ku, kv] = uv(parseInt(color.slice(1, 3), 16), parseInt(color.slice(3, 5), 16), parseInt(color.slice(5, 7), 16));
    const [kr, kg, kb] = [1, 3, 5].map(k => parseInt(color.slice(k, k + 2), 16));
    const tint = Math.max(kg, kb) > kr ? (kg >= kb ? 1 : 2) : 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const c = ref.current;
      const v = video.current;
      if (!c || !v || v.readyState < 2) return;
      const w = Math.max(16, Math.min(320, c.clientWidth));
      const h = Math.max(16, Math.round((w * c.clientHeight) / Math.max(1, c.clientWidth)));
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      const g = c.getContext('2d', { willReadFrequently: true });
      if (!g) return;
      const s = Math.max(w / v.videoWidth, h / v.videoHeight);
      g.clearRect(0, 0, w, h);
      g.drawImage(v, (w - v.videoWidth * s) / 2, (h - v.videoHeight * s) / 2, v.videoWidth * s, v.videoHeight * s);
      try {
        const d = g.getImageData(0, 0, w, h);
        for (let i = 0; i < d.data.length; i += 4) {
          const [u, q] = uv(d.data[i], d.data[i + 1], d.data[i + 2]);
          const diff = Math.sqrt(((u - ku) ** 2 + (q - kv) ** 2) / (255 * 255 * 2));
          // the tint the screen throws on what stays, taken off (as ffmpeg's despill does)
          if (tint) { const o = tint === 1 ? 2 : 1; d.data[i + tint] -= Math.max(0, d.data[i + tint] - (d.data[i] + d.data[i + o]) / 2); }
          d.data[i + 3] = 255 * (soft > 0.0001 ? Math.min(1, Math.max(0, (diff - sim) / soft)) : diff > sim ? 1 : 0);
        }
        g.putImageData(d, 0, 0);
      } catch { /* not readable here: shown as it is */ }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [video, color, sim, soft]);
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full" style={{ transform: mirror ? 'scaleX(-1)' : undefined }} />;
}
/** A moving sticker is a WebM, some are still pictures: whichever it turns out to be. */
function Gif({ l }: { l: Layer }) {
  const [still, setStill] = useState(false);
  if (still) return <img src={mediaUrl(l.ref!)} alt="" draggable={false} onError={e => { e.currentTarget.src = itemThumb({ ref: l.ref!, kind: 'gif', secs: 0 }); }} className="h-full w-full object-contain" />;
  return <video src={mediaUrl(l.ref!)} autoPlay loop muted playsInline onError={() => setStill(true)} className="pointer-events-none h-full w-full object-contain" style={{ transform: l.mirror ? 'scaleX(-1)' : undefined }} />;
}
function LayerSound({ l, clock, n, playing }: { l: Layer; clock: Clock; n: number; playing: boolean }) {
  const ref = useSynced<HTMLAudioElement>(n, playing, () => ({ pos: l.start + clock.t - l.at, speed: 1 }), l.volume);
  return <audio ref={ref} src={mediaUrl(l.ref!)} preload="auto" />;
}
function MusicSound({ src, start, volume, at, hush, low, clock, n, playing }: { src: string; start: number; volume: number; at: number; hush?: string; /** quieter between these seconds, as in the finished Reel */ low: string; clock: Clock; n: number; playing: boolean }) {
  const quiet = useMemo(() => JSON.parse(hush || '[]') as Array<[number, number]>, [hush]);
  const silent = useClock(clock, c => quiet.some(([a, b]) => c.t >= a && c.t < b));
  const lows = useMemo(() => JSON.parse(low) as Array<[number, number]>, [low]);
  const under = useClock(clock, c => lows.some(([a, b]) => c.t >= a && c.t < b));
  const ref = useSynced<HTMLAudioElement>(n, playing, () => ({ pos: start + clock.t - at, speed: 1 }), silent ? 0 : under ? volume * 0.3 : volume);
  return <audio ref={ref} src={src} preload="metadata" loop />;
}
