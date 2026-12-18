'use client';
/* eslint-disable @next/next/no-img-element -- your own photo, exported with html-to-image */
import type { PersonalCtx } from '@/lib/personalCover';
import { PlatformBar, type ReelTarget } from '@/components/share/PlatformBar';
import { pictureStatus } from '@/lib/youtube';
import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Check, Copy, Download, ImagePlus, Loader2, Plus, X } from 'lucide-react';
import { toJpeg } from '@/lib/snapshot';
import { CoverArt, DOMAINS, dateParts, specById, type CoverContent } from '@/covers';
import { CoverPicker, type CoverChoice } from '@/covers/CoverPicker';
import { Story, trendsApi } from '@/lib/trends';
import { THEME_PRESETS, frameBackground, presetById, textureLayers, titleStyle } from '@/lib/themes';
import { THEME_CATEGORIES, THEME_LIBRARY, freshEveryPost, rememberTheme, surpriseTheme } from '@/lib/themeLibrary';
import { InstagramPublish } from '@/components/ott/InstagramPublish';
import { ReelMaker } from '@/components/ott/ReelMaker';
import { ExtraSlide, ExtraSlidesEditor, ExtraSlidesPreview, Pic, filledSlides, slideOf } from '@/components/share/ExtraSlides';
import { PhotoPicker } from '@/components/ott/PhotoPicker';
import type { ImageResults } from '@/lib/postDomain';
import { proxied } from '@/lib/ott';

const W = 1080;
const H = 1350;
const SCALE = 0.42;
const EMOJI: Record<string, string> = {
  Weather: '🌧️', 'Cricket & sports': '🏏', Politics: '🏛️', 'Money & prices': '💰', 'Jobs & education': '🎓', Tech: '📱', 'Travel & transport': '🚇', 'Cinema & OTT': '🎬', 'Crime & law': '⚖️', General: '📰',
};
const TAGS: Record<string, string> = {
  Weather: '#ChennaiRains #Weather', 'Cricket & sports': '#Cricket #Sports', Politics: '#TNPolitics #Politics', 'Money & prices': '#Money #PriceUpdate', 'Jobs & education': '#Jobs #Exams',
  Tech: '#Tech #TechNews', 'Travel & transport': '#ChennaiMetro #Travel', 'Cinema & OTT': '#Kollywood #Cinema', 'Crime & law': '#Law #News', General: '#News',
};
const LABELS = ['TRENDING IN TAMIL NADU', 'TRENDING IN INDIA', 'JUST IN', 'BREAKING', 'NEWS UPDATE', 'DID YOU KNOW?', 'CHENNAI UPDATE', 'தமிழ்நாடு செய்தி'];
const QUESTIONS = ['What do you think? Comment below 👇', 'Good move or bad move? 👇', 'Share this with someone who needs to know 📤', 'Your city affected? Tell us 👇', 'Agree or disagree? 👇', 'உங்கள் கருத்து என்ன? 👇'];
const withTamil = (font: string) => `${font}, var(--font-tamil), "Nirmala UI", sans-serif`;

export function NewsPostMaker({ story, handle, onClose }: { story: Story; handle: string; onClose: () => void }) {
  const sensitive = !!story.sensitive;
  const outlets = useMemo(() => [...new Set(story.headlines.map(h => h.outlet))], [story]);
  const [label, setLabel] = useState(sensitive ? 'NEWS UPDATE' : story.tamilNadu ? 'TRENDING IN TAMIL NADU' : 'TRENDING IN INDIA');
  const [headline, setHeadline] = useState(story.title);
  const [points, setPoints] = useState<string[]>([]);
  const [source, setSource] = useState(`Source: ${outlets.slice(0, 3).join(', ')}`);
  const [question, setQuestion] = useState(sensitive ? '' : QUESTIONS[0]);
  /** one picture, or a carousel: headline → what happened → why it matters → what's next → how it was reported → your question */
  const [format, setFormat] = useState<'single' | 'carousel'>('carousel');
  const carousel = format === 'carousel';
  const [photo, setPhoto] = useState<string | null>(null);
  const when = (d: string | null) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '');
  const [slides, setSlides] = useState<ExtraSlide[]>(() => [
    slideOf({ label: 'Hook', heading: sensitive ? 'NEWS UPDATE' : 'TRENDING NOW', big: true,
      body: sensitive ? 'What we know so far' : 'Here’s what happened 👇',
      bodyIdeas: sensitive ? ['What we know so far', 'The facts, in 60 seconds'] : ['Here’s what happened 👇', story.outlets > 1 ? `${story.outlets} outlets are reporting this` : '', 'Everything you need to know in 60 seconds', story.tamilNadu ? 'Tamil Nadu is talking about this 👀' : 'India is talking about this 👀', 'Did you hear about this? 👀'] }),
    slideOf({ label: 'What happened', heading: 'WHAT HAPPENED', ask: 'pick 3–5 key points (from the outlets below or your own words)', ideas: story.headlines.map(h => h.text.slice(0, 110)) }),
    slideOf({ label: 'How it unfolded (you pick)', heading: 'HOW IT UNFOLDED', ask: 'pick the updates in order — or untick', on: story.headlines.length > 2,
      ideas: [...story.headlines].filter(h => h.date).sort((a, b) => (a.date || '').localeCompare(b.date || '')).map(h => `${when(h.date)} · ${h.text}`.slice(0, 118)) }),
    slideOf({ label: 'In pictures', heading: 'IN PICTURES', gallery: [], ask: 'find pictures or upload yours, then add them with the picture icon' }),
    slideOf({ label: 'Why it matters', heading: 'WHY IT MATTERS', ask: 'write who it affects and how — or untick' }),
    slideOf({ label: 'What happens next', heading: 'WHAT HAPPENS NEXT', ask: 'only what the sources say is next — or untick' }),
    slideOf({ label: 'How it was reported', heading: 'HOW IT WAS REPORTED', body: `Reported by ${outlets.slice(0, 5).join(', ')}`, ideas: story.headlines.map(h => `${h.outlet}: ${h.text}`.slice(0, 118)) }),
    slideOf({ label: 'Your question', heading: sensitive ? 'STAY INFORMED' : 'YOUR TAKE?', big: true, on: !sensitive, body: sensitive ? '' : QUESTIONS[0], bodyIdeas: QUESTIONS }),
    slideOf({ label: 'End slide', heading: 'FOLLOW FOR MORE', big: true, body: `Follow ${handle} for news that matters`, bodyIdeas: [`Follow ${handle} for news that matters`, 'Save this post 📌 Share it with someone 📤', `Daily updates — ${handle}`] }),
  ]);
  /** pictures for this post: ones you found (web / TMDB) and your uploads */
  const [pics, setPics] = useState<Pic[]>([]);
  const [finding, setFinding] = useState(false);
  /** found pictures: the first becomes the cover photo (if none), the rest go behind slides that have none */
  const applyPics = (picks: Pic[]) => {
    if (!picks.length) return;
    setPics(ps => [...ps, ...picks.filter(p => !ps.some(x => x.url === p.url))]);
    let rest = picks;
    if (!photo) { setPhoto(picks[0].url); rest = picks.slice(1); }
    setSlides(ss => {
      let k = 0;
      return ss.map(x => (x.big || x.gallery || x.image || x.bg || k >= rest.length ? (x.gallery && !x.gallery.length && rest.length ? { ...x, gallery: rest.slice(0, 4) } : x) : { ...x, bg: rest[k++].url }));
    });
  };
  const extraRender = useRef<(() => Promise<Blob[]>) | null>(null);
  const shownSlides = carousel ? filledSlides(slides) : [];
  const slideOfKind = (h: string) => shownSlides.find(x => x.heading === h);
  const [show, setShow] = useState({ label: true, source: true, date: true, question: !sensitive, emoji: !sensitive, handle: true });
  const [themeId, setThemeId] = useState(() => (sensitive ? 'documentary' : freshEveryPost() ? surpriseTheme().id : 'brand'));
  const theme = presetById(themeId) || THEME_PRESETS[0];
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  /** the Reel maker, opened for Instagram / YouTube Short / YouTube video (auto = one click with music) */
  const [reel, setReel] = useState<false | { target: ReelTarget; auto: boolean }>(false);
  // ── this section's own cover library (~100 covers) — the post becomes that cover when you pick one ──
  const [lib, setLib] = useState<CoverChoice | null>(null);
  const [libOpen, setLibOpen] = useState(false);
  const libSpec = specById('news', lib?.spec);
  const coverContent: CoverContent = {
    kicker: show.label ? label : '', headline: lib?.headline || headline, sub: points[0] || '',
    images: photo ? [photo] : [], outlet: show.source ? outlets[0] || null : null, ...dateParts(show.date ? story.latest : null),
    handle: show.handle ? handle : '', stickers: lib?.stickers,
  };
  const ref = useRef<HTMLDivElement>(null);
  /** your own separate cover picture */
  const ownCover: PersonalCtx = {
    key: `news:${story.id}`, section: 'news', title: headline, kicker: label, titles: [], images: [photo, ...pics.map(p => p.url)], solemn: !!sensitive,
    sources: [{ label: story.trend?.term || headline.slice(0, 60), load: (q?: string) => trendsApi.pictures(q || story.trend?.term || story.title) as Promise<ImageResults> }],
  };
  const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

  const caption = useMemo(() => [
    `${sensitive ? '' : `${EMOJI[story.category] || '📰'} `}${headline}`,
    ...(carousel ? slideOfKind('WHAT HAPPENED')?.bullets.filter(b => b.trim()) || [] : points.filter(Boolean)).map(p => `• ${p}`),
    ...(carousel && slideOfKind('WHY IT MATTERS') ? ['', `Why it matters: ${[slideOfKind('WHY IT MATTERS')!.body, ...slideOfKind('WHY IT MATTERS')!.bullets].filter(x => x.trim()).join(' ')}`] : []),
    ...(carousel && slideOfKind('WHAT HAPPENS NEXT') ? [`What’s next: ${[slideOfKind('WHAT HAPPENS NEXT')!.body, ...slideOfKind('WHAT HAPPENS NEXT')!.bullets].filter(x => x.trim()).join(' ')}`] : []),
    carousel ? '👉 Swipe for the full story' : '',
    '',
    show.source ? source : '',
    carousel ? (slides.find(x => x.label === 'Your question' && x.on)?.body || '') : question,
    '',
    `Follow ${handle} for more`,
    `${story.tamilNadu ? '#TamilNadu #Chennai #TamilNews ' : '#India #IndiaNews '}${TAGS[story.category] || '#News'}${sensitive ? '' : ' #Trending'}`,
  ].filter((l, i, a) => l !== '' || (a[i - 1] !== '' && i > 0)).join('\n').trim(),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [headline, points, source, question, show.source, handle, story, sensitive, carousel, slides]);

  const render = async (): Promise<Blob> => {
    if (!ref.current) throw new Error('Preview not ready');
    const o = { width: W, height: H, pixelRatio: 1, includeQueryParams: true, quality: 0.95 };
    await toJpeg(ref.current, o).catch(() => null);
    return (await fetch(await toJpeg(ref.current, o))).blob();
  };
  /** every picture of the post: the cover, then the filled slides (carousel) */
  const renderAll = async (): Promise<Blob[]> => [await render(), ...(carousel && extraRender.current ? await extraRender.current() : [])];
  const total = 1 + shownSlides.length;
  const download = async () => {
    setBusy(true);
    setErr(null);
    try {
      const bs = await renderAll();
      bs.forEach((b, i) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(b);
        a.download = `news-${story.id}${bs.length > 1 ? `-${i + 1}` : ''}.jpg`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      });
    } catch (e) {
      setErr((e as Error).message || 'Couldn’t make the picture.');
    } finally {
      setBusy(false);
    }
  };

  const hl = headline.length;
  const hSize = hl > 120 ? 58 : hl > 90 ? 66 : hl > 60 ? 78 : 92;
  const sel = 'rounded-md bg-slate-950 border border-slate-700 px-2 py-1 text-xs';
  const disabledReason = checked ? null : 'Tick “I’ve checked the facts” first.';

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-black/75 p-4">
      <div className="w-full max-w-6xl rounded-xl border border-slate-700 bg-slate-900 p-4 space-y-3">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold text-white">News post</h2>
          <span className="text-xs text-slate-500">{story.category} · {story.outlets} outlet{story.outlets === 1 ? '' : 's'}</span>
          <button onClick={onClose} className="ml-auto p-1 text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>
        {sensitive && (
          <p className="flex items-start gap-2 rounded-md border border-amber-800/60 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0" /> Sensitive story ({story.sensitive}). Real people are affected — keep it factual and respectful: no “viral”/🔥 styling, no jokes, no speculation. Instagram may also limit reach on graphic or tragic content.
          </p>
        )}
        <div className="grid gap-4 lg:grid-cols-[1fr_auto]">
          <div className="space-y-3 text-sm">
            <div className="flex rounded-lg border border-slate-700 bg-slate-950 p-1 text-xs w-fit">
              {(['carousel', 'single'] as const).map(f => (
                <button key={f} onClick={() => setFormat(f)} className={`rounded-md px-3 py-1.5 font-semibold ${format === f ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}>{f === 'carousel' ? '🎠 Carousel (full story)' : '🖼 One picture'}</button>
              ))}
            </div>
            <section className="space-y-1.5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">{carousel ? 'Cover (slide 1)' : 'On the picture'}</h3>
              <div className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={show.label} onChange={e => setShow(s => ({ ...s, label: e.target.checked }))} />
                <input value={label} onChange={e => setLabel(e.target.value)} className={`${sel} flex-1`} maxLength={40} />
                <select value="" onChange={e => e.target.value && setLabel(e.target.value)} className={sel}><option value="">Labels…</option>{LABELS.map(l => <option key={l} value={l}>{l}</option>)}</select>
              </div>
              <textarea value={headline} onChange={e => setHeadline(e.target.value)} rows={3} maxLength={160} className="w-full rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-sm" placeholder="Headline — write it in your own words" />
              <p className="text-[10px] text-slate-500">{hl}/160 · rewriting the headline in your own words (or in Tamil) keeps the post original.</p>
              {!carousel && points.map((p, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="text-slate-500">•</span>
                  <input value={p} onChange={e => setPoints(ps => ps.map((x, k) => (k === i ? e.target.value : x)))} maxLength={110} className={`${sel} flex-1 text-sm`} placeholder="A key fact" />
                  <button onClick={() => setPoints(ps => ps.filter((_, k) => k !== i))} className="p-1 text-slate-500 hover:text-red-400"><X className="w-3.5 h-3.5" /></button>
                </div>
              ))}
              {!carousel && points.length < 3 && <button onClick={() => setPoints(ps => [...ps, ''])} className="flex items-center gap-1 text-xs text-indigo-300 hover:text-white"><Plus className="w-3 h-3" /> Add a key point</button>}
              <div className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={show.source} onChange={e => setShow(s => ({ ...s, source: e.target.checked }))} />
                <input value={source} onChange={e => setSource(e.target.value)} className={`${sel} flex-1`} maxLength={80} />
              </div>
              {!carousel && <div className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={show.question} onChange={e => setShow(s => ({ ...s, question: e.target.checked }))} />
                <input value={question} onChange={e => setQuestion(e.target.value)} className={`${sel} flex-1`} maxLength={70} placeholder="A question for comments" />
                <select value="" onChange={e => e.target.value && setQuestion(e.target.value)} className={sel}><option value="">Questions…</option>{QUESTIONS.map(q => <option key={q} value={q}>{q}</option>)}</select>
              </div>}
              <div className="flex flex-wrap gap-4 pl-1 text-xs text-slate-300">
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={show.date} onChange={e => setShow(s => ({ ...s, date: e.target.checked }))} /> Date</label>
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={show.emoji} onChange={e => setShow(s => ({ ...s, emoji: e.target.checked }))} /> Big {EMOJI[story.category] || '📰'}</label>
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={show.handle} onChange={e => setShow(s => ({ ...s, handle: e.target.checked }))} /> Handle</label>
              </div>
            </section>
            {carousel && (
              <section className="space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Slides 2+ — tick, write, or click an idea in (empty slides are left out)</h3>
                <ExtraSlidesEditor slides={slides} onChange={setSlides} pictures={pics} onFind={() => setFinding(true)} photoHint="Your own photo or screenshot (news photos belong to their agencies)" />
              </section>
            )}
            {!carousel && <section className="space-y-1.5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">How other outlets put it — click to add as a key point</h3>
              <ul className="max-h-40 overflow-y-auto space-y-0.5 pr-1">
                {story.headlines.map(h => (
                  <li key={h.url + h.text} className="flex items-start gap-2 text-xs">
                    <button disabled={points.length >= 3} onClick={() => setPoints(ps => [...ps, h.text.slice(0, 110)])} className="shrink-0 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-30 px-1.5 py-0.5 text-[10px]">+ point</button>
                    <span className="flex-1 text-slate-300">{h.text} <a href={h.url} target="_blank" rel="noreferrer" className="text-slate-500 hover:text-sky-300">— {h.outlet} ↗</a></span>
                  </li>
                ))}
              </ul>
            </section>}
            <section className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
              <select value={themeId} onChange={e => { setThemeId(e.target.value); rememberTheme(e.target.value); }} className={sel}>
                <optgroup label="Classic">{THEME_PRESETS.map(t => <option key={t.id} value={t.id}>{t.emoji} {t.name}</option>)}</optgroup>
                {THEME_CATEGORIES.map(c => <optgroup key={c} label={c}>{THEME_LIBRARY.filter(t => t.category === c).map(t => <option key={t.id} value={t.id}>{t.emoji} {t.name}</option>)}</optgroup>)}
              </select>
              {!sensitive && <button onClick={() => { const t = surpriseTheme(); setThemeId(t.id); rememberTheme(t.id); }} className="rounded-md bg-gradient-to-r from-fuchsia-600 to-indigo-600 px-2 py-1 text-white">🎲 Surprise</button>}
              <label className="flex cursor-pointer items-center gap-1 rounded-md bg-slate-800 hover:bg-slate-700 px-2 py-1" title="Your own photo (news photos belong to their agencies)">
                <ImagePlus className="w-3.5 h-3.5" /> {photo ? 'Change photo' : 'Your photo'}
                <input type="file" accept="image/*" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) { const u = URL.createObjectURL(f); setPhoto(u); setPics(ps => [...ps, { url: u, label: 'Your photo' }]); } }} />
              </label>
              {photo && <button onClick={() => setPhoto(null)} className="text-slate-500 hover:text-white">Remove photo</button>}
              <button onClick={() => setFinding(true)} className="rounded-md bg-gradient-to-r from-sky-700 to-indigo-700 px-2 py-1 text-white">🔎 Find pictures</button>
              {pics.length > 0 && <span className="flex items-center gap-1">Cover: {pics.slice(0, 8).map(p => <button key={p.url} onClick={() => setPhoto(p.url)} className={`rounded overflow-hidden border-2 ${photo === p.url ? 'border-indigo-500' : 'border-transparent'}`}><img src={/^(blob|data):/.test(p.url) ? p.url : proxied(p.url)!} alt="" className="h-8 w-auto" /></button>)}</span>}
            </section>
            <section className="space-y-1.5">
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Caption</h3>
                <button onClick={() => { navigator.clipboard.writeText(caption); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="ml-auto flex items-center gap-1 text-xs text-slate-300 hover:text-white">{copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} Copy</button>
              </div>
              <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-md bg-slate-950 border border-slate-700 p-2 text-xs text-slate-200 font-sans">{caption}</pre>
            </section>
            <section className="rounded-lg border border-slate-700 bg-slate-950/60 p-2.5 space-y-1">
              {story.outlets < 2 && <p className="flex items-center gap-1.5 text-xs text-amber-400"><AlertTriangle className="w-3.5 h-3.5" /> Only one outlet reports this so far — open it and check before posting.</p>}
              <label className="flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={checked} onChange={e => setChecked(e.target.checked)} /> I’ve checked the facts (opened the sources)</label>
            </section>
            <div className="flex flex-wrap items-center gap-2">
              <button onClick={() => setLibOpen(true)} className="flex items-center gap-1.5 rounded-md bg-gradient-to-r from-fuchsia-600 to-indigo-600 px-3 py-2 font-semibold text-white" title="Covers made for this section only">🎨 Cover library{libSpec ? ` · ${libSpec.name}` : ''}</button>
              {libSpec && <button onClick={() => setLib(null)} className="text-xs text-slate-400 underline hover:text-white">my own design</button>}
              <button onClick={download} disabled={busy} className="flex items-center gap-1.5 rounded-md bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 px-3 py-2 text-white">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Download JPEG</button>
              <PlatformBar onVideo={(t, auto) => setReel({ target: t, auto: !!auto })} carouselAnchor="ig-share-news" carouselLabel="Post" disabledReason={checked ? null : disabledReason || 'Tick the check above first'} />
              <div id="ig-share-news"><InstagramPublish cover={ownCover} renderImages={renderAll} caption={caption} kind={carousel ? 'news-carousel' : 'news'} releaseId={`news:${story.id}`} disabledReason={disabledReason} /></div>
            </div>
            {err && <p className="text-xs text-amber-400">{err}</p>}
          </div>

          <div className="lg:sticky lg:top-4 self-start space-y-2" style={{ width: W * SCALE }}>
            <div style={{ width: W * SCALE, height: H * SCALE }}>
            <div style={{ transform: `scale(${SCALE})`, transformOrigin: 'top left', width: W, height: H }}>
              <div ref={ref} style={{ width: W, height: H, position: 'relative', overflow: 'hidden', background: frameBackground(theme), color: theme.text, fontFamily: withTamil(theme.bodyFont) }}>
                {libSpec && <div style={{ position: 'absolute', inset: 0, zIndex: 50 }}><CoverArt spec={libSpec} domain={DOMAINS.news} c={coverContent} /></div>}
                {photo && (
                  <>
                    <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 700, overflow: 'hidden' }}><img src={/^(blob|data):/.test(photo) ? photo : proxied(photo)!} alt="" crossOrigin={/^(blob|data):/.test(photo) ? undefined : 'anonymous'} style={{ width: '100%', height: '100%', objectFit: 'cover', filter: theme.imageFilter }} /></div>
                    <div style={{ position: 'absolute', left: 0, right: 0, top: 420, height: 300, background: `linear-gradient(180deg, transparent, ${theme.bg[0]})` }} />
                  </>
                )}
                {textureLayers(theme).map((s, i) => <div key={i} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', ...s }} />)}
                {show.emoji && !photo && <div style={{ position: 'absolute', right: -40, top: -30, fontSize: 420, opacity: 0.12, lineHeight: 1 }}>{EMOJI[story.category] || '📰'}</div>}
                <div style={{ position: 'absolute', left: 72, right: 72, top: photo ? 700 : 150, bottom: 170, display: 'flex', flexDirection: 'column', justifyContent: photo ? 'flex-start' : 'center', gap: 30 }}>
                  {show.label && label && <div style={{ alignSelf: 'flex-start', background: theme.accent, color: '#000', fontWeight: 900, fontSize: 32, letterSpacing: 3, padding: '10px 22px', borderRadius: 10, fontFamily: withTamil(theme.bodyFont) }}>{label}</div>}
                  <div style={{ ...titleStyle(theme, hSize), textTransform: 'none', lineHeight: 1.12, fontFamily: withTamil(theme.titleFont) }}>{headline}</div>
                  {!carousel && points.filter(Boolean).length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                      {points.filter(Boolean).map((p, i) => (
                        <div key={i} style={{ display: 'flex', gap: 18, fontSize: 36, lineHeight: 1.3, color: theme.text, opacity: 0.92 }}>
                          <span style={{ color: theme.accent, fontWeight: 900 }}>▸</span><span>{p}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {!carousel && show.question && question && <div style={{ fontSize: 36, fontWeight: 700, color: theme.accent }}>{question}</div>}
                </div>
                <div style={{ position: 'absolute', left: 72, right: 72, bottom: 56, display: 'flex', flexDirection: 'column', gap: 10, fontSize: 26, color: theme.text }}>
                  {show.source && source && <div style={{ opacity: 0.7 }}>{source}</div>}
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                    <span style={{ color: theme.accent }}>{show.handle ? handle : ''}</span>
                    <span style={{ opacity: 0.85 }}>{carousel && total > 1 ? `${show.date ? `${today} · ` : ''}Swipe →` : show.date ? today : ''}</span>
                  </div>
                </div>
              </div>
            </div>
            </div>
            {carousel && <ExtraSlidesPreview slides={slides} theme={theme} handle={show.handle ? handle : ''} renderRef={extraRender} total={total} />}
            {carousel && <p className="text-[11px] text-slate-500">{total} slide{total === 1 ? '' : 's'} · empty slides are left out</p>}
          </div>
        </div>
      </div>
      {finding && (
        <PhotoPicker title={story.trend?.term || headline.slice(0, 60)} slotsLeft={10}
          load={q => trendsApi.pictures(q || story.trend?.term || story.title) as Promise<ImageResults>}
          onAdd={picks => { applyPics(picks); setFinding(false); }} onClose={() => setFinding(false)} />
      )}
      {libOpen && <CoverPicker domain="news" content={coverContent} current={lib?.spec || null} onPick={c => setLib(c.spec ? c : null)} onClose={() => setLibOpen(false)} />}
      {reel && <ReelMaker ownCover={ownCover} target={reel ? reel.target : undefined} autoMake={!!reel && reel.auto} renderImages={renderAll} caption={caption} slideCount={total} title={headline.slice(0, 90)} handle={handle} accent={theme.accent} kind="news-reel" releaseId={`news:${story.id}`} slug={`news-${story.id}`} films={[]} youtube={{ kind: 'news', slideTexts: carousel ? [headline, ...shownSlides.map(x => [x.heading, x.body, ...x.bullets].filter(Boolean).join(' — '))] : [headline, ...points], facts: story.headlines.map(h => ({ text: h.text, source: h.outlet, url: h.url })), pictures: [{ slide: 1, status: pictureStatus(photo) }, ...shownSlides.map((x, i) => ({ slide: i + 2, status: pictureStatus(x.image || null) }))] }} onClose={() => setReel(false)} />}
    </div>,
    document.body,
  );
}
