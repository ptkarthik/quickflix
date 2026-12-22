'use client';
/* eslint-disable @next/next/no-img-element -- local photos and proxied pictures */
import React, { useEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { Check, Download, ImagePlus, Loader2, Pencil, Smartphone, Trash2, Upload, X } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { PhonePack, errorText } from '@/lib/library';
import { toJpeg } from '@/lib/snapshot';
import {
  Choice, CoverData, CoverFile, CoverMode, MyPhoto, PersonalCtx, SIZES, SizeId, brandIdeas, coverData, cutOut, grabOnce, headIdeas, headOf, offerCovers, picturesOf, readPrefs, setPrefs, shrinkPhoto, useChoice, useMe,
} from '@/lib/personalCover';
import { ScanDialog } from '@/components/library/ScanDialog';
import { Overlay } from '@/components/ott/Overlay';
import { PhotoPicker } from '@/components/ott/PhotoPicker';
import { FONTS, PALETTES, PERSONAL_DESIGNS, PersonalArt } from './PersonalArt';

const box = 'w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-slate-100';
const soft = 'flex items-center justify-center gap-1.5 rounded-md bg-slate-800 px-3 py-1.5 font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-50';
const pause = (ms: number) => new Promise(r => setTimeout(r, ms));
const savedHandle = () => { try { return (JSON.parse(localStorage.getItem('ott.brand') || '{}') as { handle?: string }).handle || ''; } catch { return ''; } };

function Mini({ design, size, data, width }: { design: string; size: SizeId; data: CoverData; width: number }) {
  const { w, h } = SIZES[size];
  const k = width / w;
  return <div className="overflow-hidden rounded" style={{ width, height: h * k }}><div style={{ width: w, height: h, transform: `scale(${k})`, transformOrigin: 'top left' }}><PersonalArt design={design} size={size} data={data} /></div></div>;
}

/**
 * "Your own cover picture": a separate picture of this post with your photo and your line. It travels with Send to phone
 * (the same QR code), or on its own. `compact` = one button, for places with little room — nothing is added until you open it.
 */
export function PersonalCover({ ctx, mode = 'carousel', compact = false }: { ctx: PersonalCtx; mode?: CoverMode; compact?: boolean }) {
  const [choice, set] = useChoice(ctx);
  const [me] = useMe();
  const [sizes, setSizesState] = useState<SizeId[]>(() => readPrefs().sizes[mode]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<'scan' | 'save' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pack, setPack] = useState<PhonePack | null>(null);
  const [stage, setStage] = useState<SizeId | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const made = useRef<{ sig: string; files: Promise<CoverFile[]> } | null>(null);

  const data = coverData(ctx, choice, me, savedHandle());
  /** news is often serious, and so is a death: your photo goes along only when you tick it for that post */
  const ask = compact || ctx.solemn || ctx.section === 'news';
  const on = choice.on ?? (!ask && readPrefs().on);
  const sig = JSON.stringify([sizes, choice.design, { ...data, me: data.me && [data.me.id, data.me.cut] }]);

  const setSizes = (l: SizeId[]) => { if (!l.length) return; setSizesState(l); setPrefs({ sizes: { ...readPrefs().sizes, [mode]: l } }); };
  const setOn = (v: boolean) => { set({ on: v }); if (!ask) setPrefs({ on: v }); };

  const draw = async (): Promise<CoverFile[]> => {
    const out: CoverFile[] = [];
    try {
      for (const size of sizes) {
        flushSync(() => setStage(size));
        const node = stageRef.current;
        if (!node) throw new Error('The cover couldn’t be drawn. Try again.');
        await Promise.race([Promise.all([...node.querySelectorAll('img')].map(i => i.decode().catch(() => null))), pause(15000)]);
        await document.fonts.ready;
        await pause(120);
        const o = { width: SIZES[size].w, height: SIZES[size].h, pixelRatio: 1, quality: 0.93 };
        await toJpeg(node, o).catch(() => null); // the first pass loads fonts and pictures
        out.push({ size, blob: await (await fetch(await toJpeg(node, o))).blob() });
      }
    } finally { setStage(null); }
    return out;
  };
  /** drawn once; again only when something on it changes */
  const make = () => {
    if (made.current?.sig !== sig) {
      const files = draw();
      made.current = { sig, files };
      files.catch(() => { made.current = null; });
    }
    return made.current!.files;
  };
  const shown = open || !compact;
  useEffect(() => { if (shown) void grabOnce(ctx); }, [shown, ctx]);
  // Send to phone asks for the covers of this post when it's pressed
  useEffect(() => offerCovers(ctx.key, mode, { sig: on ? sig : '', make: async () => (on ? make() : []) }));

  const act = async (what: 'scan' | 'save') => {
    setBusy(what); setErr(null);
    try {
      const files = await make();
      if (what === 'scan') {
        const fd = new FormData();
        files.forEach(f => fd.append('covers', f.blob, `${f.size}.jpg`));
        fd.append('title', data.head || ctx.title);
        const res = await apiFetch('/handoff', { method: 'POST', body: fd }, 0);
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error((body as { message?: string }).message || `Failed (${res.status})`);
        setPack(body as PhonePack);
        return;
      }
      for (const [i, f] of files.entries()) {
        if (i) await pause(500);
        const a = document.createElement('a');
        a.href = URL.createObjectURL(f.blob);
        a.download = `${(data.head || 'cover').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60)} - cover ${f.size}.jpg`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      }
    } catch (e) { setErr(errorText(e)); } finally { setBusy(null); }
  };

  const buttons = (
    <div className="flex flex-wrap gap-2">
      <button onClick={() => act('scan')} disabled={!!busy} className={soft}>{busy === 'scan' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Smartphone className="h-3.5 w-3.5" />} Scan only the cover</button>
      <button onClick={() => act('save')} disabled={!!busy} className={soft}>{busy === 'save' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} Download</button>
    </div>
  );
  const sizePicks = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-300">
      {(Object.keys(SIZES) as SizeId[]).map(s => (
        <label key={s} className="flex items-center gap-1.5"><input type="checkbox" checked={sizes.includes(s)} onChange={e => setSizes(e.target.checked ? [...sizes, s] : sizes.filter(x => x !== s))} /> {SIZES[s].name}</label>
      ))}
    </div>
  );

  return (
    <div className="text-xs text-slate-200">
      {compact ? (
        <button onClick={() => { setOpen(true); if (choice.on === null) set({ on: true }); }} className={soft}><ImagePlus className="h-3.5 w-3.5 text-amber-300" /> {choice.on ? 'Change my cover' : 'Cover with my photo'}</button>
      ) : (
        <section aria-label="Your own cover picture" className="flex gap-3 rounded-lg border border-amber-700/60 bg-amber-950/20 p-3">
          <button onClick={() => setOpen(true)} aria-label="Change the cover" className="shrink-0 self-start rounded ring-1 ring-slate-700 hover:ring-amber-400"><Mini design={choice.design} size="post" data={data} width={104} /></button>
          <div className="min-w-0 flex-1 space-y-2">
            <p className="text-sm font-semibold text-white">Your own cover picture</p>
            <label className="flex items-start gap-1.5"><input type="checkbox" checked={on} onChange={e => setOn(e.target.checked)} className="mt-0.5" /> Send it with the {mode === 'reel' ? 'Reel' : 'post'}, as a separate picture on the same QR code</label>
            {sizePicks}
            <div className="flex flex-wrap gap-2">
              <button onClick={() => setOpen(true)} className="flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-1.5 font-semibold text-black hover:bg-amber-400"><Pencil className="h-3.5 w-3.5" /> Choose design{me.photos.length ? '' : ' and add your photo'}</button>
              {buttons}
            </div>
          </div>
        </section>
      )}
      {err && !open && <p className="mt-1 text-amber-400">{err}</p>}
      {open && (
        <Editor ctx={ctx} choice={choice} set={set} data={data} first={sizes[0]} onClose={() => setOpen(false)}>
          <p className="font-semibold text-slate-100">Sizes you get</p>
          {sizePicks}
          {compact && <label className="flex items-center gap-1.5"><input type="checkbox" checked={on} onChange={e => setOn(e.target.checked)} /> Also send it when I press Send to phone</label>}
          {buttons}
          {err && <p className="text-amber-400">{err}</p>}
        </Editor>
      )}
      {stage && createPortal(<div aria-hidden style={{ position: 'fixed', left: -30000, top: 0, pointerEvents: 'none' }}><PersonalArt ref={stageRef} design={choice.design} size={stage} data={data} /></div>, document.body)}
      {pack && <ScanDialog pack={pack} onClose={() => setPack(null)} note="The page has your cover, with what to do with each size." />}
    </div>
  );
}

function Editor({ ctx, choice, set, data, first, onClose, children }: { ctx: PersonalCtx; choice: Choice; set: (p: Partial<Choice>) => void; data: CoverData; first: SizeId; onClose: () => void; children: React.ReactNode }) {
  const [size, setSize] = useState<SizeId>(first);
  const [source, setSource] = useState<number | null>(null);
  const picFile = useRef<HTMLInputElement>(null);
  const [me] = useMe();
  const pics = picturesOf(ctx, choice);
  const on = data.pics;
  const toggle = (p: string) => set({ pics: on.includes(p) ? on.filter(x => x !== p) : [...on, p].slice(-5) });
  const addPics = (l: string[]) => { if (l.length) set({ added: [...l, ...choice.added], pics: null }); };
  const onPics = async (files: FileList | null) => addPics(await Promise.all([...(files || [])].filter(f => f.type.startsWith('image/')).slice(0, 5).map(f => shrinkPhoto(f, 1400, 'image/jpeg'))));
  const ideas = (list: string[], current: string, pick: (v: string) => void) => (
    <div className="flex flex-wrap gap-1.5">{list.map(t => <button key={t} onClick={() => pick(t)} className={`rounded-full px-2.5 py-1 ${current === t ? 'bg-amber-500 font-semibold text-black' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'}`}>{t}</button>)}</div>
  );
  const width = size === 'wide' ? 440 : size === 'post' ? 300 : 260;

  return (
    <Overlay onEscape={onClose}>
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-3" onClick={onClose}>
        <div role="dialog" aria-label="Your own cover picture" className="flex max-h-[94vh] w-full max-w-6xl flex-col rounded-xl border border-slate-700 bg-slate-900 text-xs text-slate-200" onClick={e => e.stopPropagation()}>
          <div className="flex items-center gap-2 border-b border-slate-800 px-4 py-3">
            <h3 className="text-base font-semibold text-white">Your own cover picture</h3>
            <button onClick={onClose} className="ml-auto rounded-md bg-amber-500 px-4 py-1.5 text-sm font-semibold text-black hover:bg-amber-400">Done</button>
            <button onClick={onClose} aria-label="Close" className="p-1 text-slate-400 hover:text-white"><X className="h-5 w-5" /></button>
          </div>
          <div className="grid min-h-0 gap-5 overflow-y-auto p-4 lg:grid-cols-[440px_1fr]">
            <div className="space-y-3">
              <div className="flex rounded-lg border border-slate-700 bg-slate-950 p-1">
                {(Object.keys(SIZES) as SizeId[]).map(s => <button key={s} onClick={() => setSize(s)} className={`flex-1 rounded-md px-2 py-1.5 ${size === s ? 'bg-slate-700 font-semibold text-white' : 'text-slate-400 hover:text-white'}`}>{SIZES[s].name}</button>)}
              </div>
              <div className="flex justify-center"><Mini design={choice.design} size={size} data={data} width={width} /></div>
              {size === 'reel' && <p className="text-slate-400">Instagram’s profile grid shows only the middle of a Reel cover, so your text stays there.</p>}
              <div className="space-y-2 rounded-lg border border-slate-800 p-3">{children}</div>
            </div>

            <div className="min-w-0 space-y-5">
              <section className="space-y-2">
                <h4 className="text-sm font-semibold text-white">Design</h4>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {PERSONAL_DESIGNS.map(d => (
                    <button key={d.id} onClick={() => set({ design: d.id })} aria-pressed={choice.design === d.id} className={`flex flex-col items-center gap-1 rounded-lg border-2 p-1.5 ${choice.design === d.id ? 'border-amber-400 bg-slate-800' : 'border-slate-800 hover:border-slate-600'}`}>
                      <Mini design={d.id} size={size} data={data} width={size === 'wide' ? 136 : 104} /><span>{d.name}</span>
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {PALETTES.map(p => (
                    <button key={p.id} onClick={() => set({ palette: p.id })} title={p.name} aria-label={p.name} aria-pressed={choice.palette === p.id} className={`h-8 w-8 rounded-full border-2 ${choice.palette === p.id ? 'border-white' : 'border-slate-700'}`} style={{ background: `linear-gradient(135deg, ${p.bg} 50%, ${p.ac} 50%)` }} />
                  ))}
                  <select aria-label="Letters" value={choice.font} onChange={e => set({ font: e.target.value })} className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5">{FONTS.map(f => <option key={f.id} value={f.id}>{f.name} letters</option>)}</select>
                </div>
              </section>

              <MyPhotos value={choice.photo} onPick={photo => set({ photo })} />

              <section className="space-y-2">
                <h4 className="text-sm font-semibold text-white">Your line</h4>
                <input aria-label="Your line" value={choice.brand} maxLength={40} onChange={e => set({ brand: e.target.value })} className={box} placeholder="Leave empty for no line" />
                {ideas(brandIdeas(ctx.section, me.name), choice.brand, brand => set({ brand }))}
              </section>

              <section className="space-y-2">
                <h4 className="text-sm font-semibold text-white">What’s inside</h4>
                <input aria-label="What’s inside" value={choice.head} maxLength={90} onChange={e => set({ head: e.target.value })} className={box} placeholder={headOf(ctx)} />
                {ideas(headIdeas(ctx), choice.head || headOf(ctx), head => set({ head: head === headOf(ctx) ? '' : head }))}
                <input aria-label="Small line above" value={choice.kick} maxLength={50} onChange={e => set({ kick: e.target.value })} className={box} placeholder={ctx.kicker || 'Small line above (optional)'} />
                {ctx.titles.length > 0 && <label className="flex items-center gap-1.5"><input type="checkbox" checked={choice.showNames} onChange={e => set({ showNames: e.target.checked })} /> Show the names (Magazine and The list)</label>}
              </section>

              <section className="space-y-2">
                <h4 className="text-sm font-semibold text-white">Pictures <span className="font-normal text-slate-400">· up to 5, number 1 is the main one</span></h4>
                <div className="flex max-h-60 flex-wrap gap-2 overflow-y-auto">
                  {pics.map(p => (
                    <button key={p} onClick={() => toggle(p)} aria-pressed={on.includes(p)} className={`relative h-24 w-16 overflow-hidden rounded border-2 ${on.includes(p) ? 'border-amber-400' : 'border-transparent opacity-60 hover:opacity-100'}`}>
                      <img src={p} alt="" className="h-full w-full object-cover" />
                      {on.includes(p) && <span className="absolute left-0 top-0 rounded-br bg-amber-400 px-1.5 font-bold text-black">{on.indexOf(p) + 1}</span>}
                    </button>
                  ))}
                  <button onClick={() => picFile.current?.click()} className="flex h-24 w-16 flex-col items-center justify-center gap-1 rounded border border-dashed border-slate-600 text-slate-300 hover:border-slate-400"><Upload className="h-4 w-4" /> Upload</button>
                </div>
                <input ref={picFile} type="file" accept="image/*" multiple hidden onChange={e => { void onPics(e.target.files); e.target.value = ''; }} />
                {!!ctx.sources?.length && (
                  <select aria-label="Find more pictures" value="" onChange={e => setSource(Number(e.target.value))} className="max-w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5">
                    <option value="">Find more pictures of…</option>{ctx.sources.map((s, i) => <option key={i} value={i}>{s.label}</option>)}
                  </select>
                )}
              </section>
            </div>
          </div>
        </div>
      </div>
      {source !== null && ctx.sources?.[source] && <PhotoPicker above heading="Pictures for your cover" title={ctx.sources[source].label} load={ctx.sources[source].load} onAdd={p => addPics(p.map(x => x.url))} onClose={() => setSource(null)} />}
    </Overlay>
  );
}

/** Your name and photos — saved in this browser, used on every section's covers. */
function MyPhotos({ value, onPick }: { value: string | null; onPick: (id: string) => void }) {
  const [me, save] = useMe();
  const file = useRef<HTMLInputElement>(null);
  const [noBg, setNoBg] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const current = value === 'none' ? null : me.photos.find(p => p.id === value) || me.photos[0] || null;

  const store = (photos: MyPhoto[], note: string | null) => setMsg(save({ photos }) ? note : 'This browser’s storage is full, so the photo is kept only until you close the page. Remove an older photo to save it.');
  const add = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true); setMsg(null);
    try {
      const whole = await shrinkPhoto(f, 1000, 'image/webp');
      let src = whole;
      let cut = false;
      let note: string | null = null;
      if (noBg) {
        try { src = await cutOut(whole); cut = true; } catch (e) { note = `Added with its background. ${errorText(e)}`; }
      }
      const p: MyPhoto = { id: `p${Date.now()}`, src, cut };
      store([p, ...me.photos].slice(0, 8), note);
      onPick(p.id);
    } catch (e) { setMsg(errorText(e)); } finally { setBusy(false); }
  };
  const cutCurrent = async () => {
    if (!current) return;
    setBusy(true); setMsg(null);
    try {
      const src = await cutOut(current.src);
      store(me.photos.map(p => (p.id === current.id ? { ...p, src, cut: true } : p)), null);
    } catch (e) { setMsg(errorText(e)); } finally { setBusy(false); }
  };

  return (
    <section className="space-y-2">
      <h4 className="text-sm font-semibold text-white">You</h4>
      <label className="flex items-center gap-2">Your name <input value={me.name} maxLength={24} onChange={e => save({ name: e.target.value })} className={`${box} max-w-48`} placeholder="Your name" /></label>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => file.current?.click()} disabled={busy} className="flex h-24 w-20 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-amber-500/70 text-amber-200 hover:border-amber-300 disabled:opacity-60">{busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />} {busy ? 'Working…' : 'Add photo'}</button>
        {me.photos.map(p => (
          <div key={p.id} className="relative">
            <button onClick={() => onPick(p.id)} aria-label="Use this photo" aria-pressed={current?.id === p.id} className={`h-24 w-20 overflow-hidden rounded-lg border-2 bg-slate-700 ${current?.id === p.id ? 'border-amber-400' : 'border-transparent'}`}><img src={p.src} alt="" className="h-full w-full object-cover object-top" /></button>
            {current?.id === p.id && <Check className="absolute left-1 top-1 h-4 w-4 rounded-full bg-amber-400 text-black" />}
            <button onClick={() => save({ photos: me.photos.filter(x => x.id !== p.id) })} aria-label="Remove this photo" className="absolute right-1 top-1 rounded bg-black/70 p-0.5 text-slate-200 hover:text-rose-300"><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        ))}
        {me.photos.length > 0 && <button onClick={() => onPick('none')} aria-pressed={!current} className={`h-24 w-20 rounded-lg border-2 ${!current ? 'border-amber-400 text-white' : 'border-slate-700 text-slate-400 hover:text-white'}`}>Without me</button>}
      </div>
      <input ref={file} type="file" accept="image/*" hidden onChange={e => { void add(e.target.files?.[0]); e.target.value = ''; }} />
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={noBg} onChange={e => setNoBg(e.target.checked)} /> Remove the background of new photos</label>
        {current && !current.cut && <button onClick={cutCurrent} disabled={busy} className={soft}>Remove the background of this photo</button>}
      </div>
      {!me.photos.length && <p className="text-slate-400">A photo from the waist up works best. It stays on this computer.</p>}
      {msg && <p role="status" className="text-amber-300">{msg}</p>}
    </section>
  );
}
