'use client';
import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Hash, Languages, Loader2, Plus, RotateCcw, Sparkles, X } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { AI_TONES } from '@/lib/ott';
import { CAPTION_LANGS, TAG_LIMIT, defaultTags, hashtag, suggestTags, tagsIn, captionWithout, translatePhrases, withTags, withoutTags, type TagFilm } from '@/lib/reelCaption';

const read = (k: string, d: string) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* only this time */ } };

const NONE: string[] = [];
/**
 * The Reel's caption, yours to change: edit it, rewrite its words in another language / tone (AI — facts and
 * hashtags are never touched; or the app's own phrases, no AI), and pick related hashtags.
 */
export function ReelCaption({ caption: whole, out = NONE, films, handle, credit, onCaption }: {
  /** the post's caption (the starting point) */
  caption: string;
  /** films you left out of the Reel */
  out?: string[];
  films: TagFilm[];
  handle?: string;
  /** music / emoji credits added at the end */
  credit?: string;
  onCaption: (c: string) => void;
}) {
  const caption = useMemo(() => captionWithout(whole, out), [whole, out]);
  const groups = useMemo(() => suggestTags(films, caption, handle), [films, caption, handle]);
  const [text, setText] = useState(() => withoutTags(caption));
  const [tags, setTags] = useState<string[]>(() => { const t = tagsIn(caption); return t.length ? t : defaultTags(suggestTags(films, caption, handle)); });
  // a film left out or back in: the caption follows; in one you changed yourself, only that film's lines go
  const [from, setFrom] = useState(caption);
  if (from !== caption) {
    setFrom(caption);
    setText(t => (t === withoutTags(from) ? withoutTags(caption) : captionWithout(t, out)));
  }
  const [lang, setLang] = useState(() => read('reelCaption.lang', 'tanglish'));
  const [tone, setTone] = useState(() => read('reelCaption.tone', 'friendly'));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ t: string; err?: boolean } | null>(null);
  const [custom, setCustom] = useState('');
  const [copied, setCopied] = useState(false);

  const final = useMemo(() => {
    const c = withTags(text, tags);
    return credit ? `${c}\n\n${/Animated emoji/.test(credit) ? 'Credits:' : '🎵'} ${credit}` : c;
  }, [text, tags, credit]);
  useEffect(() => { onCaption(final); }, [final, onCaption]);

  const rewrite = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await apiFetch('/reels/caption', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ caption: text, language: lang, tone, films: films.map(f => f.title) }) }, 0);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.message || `Failed (${r.status})`);
      if (j.ai) {
        setText(j.caption);
        setMsg({ t: `Rewritten${j.model ? ` (${String(j.model).replace(/^groq:/, 'backup: ')})` : ''} — ${j.kept ?? 0} fact line(s) kept exactly as they were. Edit freely.` });
      } else setMsg({ t: j.message || 'The AI had nothing to change.', err: true });
    } catch (e) {
      setMsg({ t: (e as Error).message === 'Failed to fetch' ? 'The app isn’t running. Open start.bat, wait until it says it’s running, then try again.' : (e as Error).message, err: true });
    } finally {
      setBusy(false);
    }
  };
  const phrases = () => {
    const r = translatePhrases(text, lang);
    setText(r.caption);
    setMsg(r.changed ? { t: `${r.changed} common line(s) changed to ${CAPTION_LANGS.find(l => l.code === lang)?.label} (no AI). Other lines stay — edit them, or use the AI.` } : { t: lang === 'en' ? 'Pick a language first.' : 'No common lines found to change — edit by hand, or use the AI.', err: true });
  };
  const toggle = (t: string) => setTags(v => (v.includes(t) ? v.filter(x => x !== t) : [...v, t]));
  const addCustom = () => {
    const t = custom.trim().split(/[\s,]+/).map(x => hashtag(x.replace(/^#/, ''))).filter(Boolean);
    if (t.length) setTags(v => [...new Set([...v, ...t])]);
    setCustom('');
  };
  const sel = 'rounded-md bg-slate-950 border border-slate-700 px-2 py-1 text-xs';
  const over = tags.length > TAG_LIMIT;

  return (
    <section className="space-y-2 text-xs text-slate-300">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-slate-200">Caption</span>
        <span className="text-[11px] text-slate-500">{final.length}/2200</span>
        <button onClick={() => { setText(withoutTags(caption)); setTags(tagsIn(caption).length ? tagsIn(caption) : defaultTags(groups)); setMsg(null); }} title="Back to the post's caption" className="ml-auto flex items-center gap-1 rounded-md bg-slate-800 px-2 py-1 hover:bg-slate-700"><RotateCcw className="h-3 w-3" /> Reset</button>
        <button onClick={async () => { await navigator.clipboard.writeText(final); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
          className="flex items-center gap-1.5 rounded-md bg-emerald-600 px-2.5 py-1 font-semibold text-white hover:bg-emerald-700">
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <textarea value={text} onChange={e => setText(e.target.value)} rows={8} className="w-full rounded-md border border-slate-700 bg-slate-950 p-2 font-mono text-[11px]" />

      <div className="flex flex-wrap items-center gap-1.5">
        <Languages className="h-3.5 w-3.5 text-slate-400" />
        <select value={lang} onChange={e => { setLang(e.target.value); write('reelCaption.lang', e.target.value); }} className={sel} title="Language">{CAPTION_LANGS.map(l => <option key={l.code} value={l.code}>{l.label}</option>)}</select>
        <select value={tone} onChange={e => { setTone(e.target.value); write('reelCaption.tone', e.target.value); }} className={sel} title="Tone">{AI_TONES.map(t => <option key={t.code} value={t.code}>{t.label}</option>)}</select>
        <button onClick={rewrite} disabled={busy || !text.trim()} title="The words are rewritten; title, ratings, languages, runtime, director, dates and hashtags stay exactly as they are"
          className="flex items-center gap-1 rounded-md bg-violet-600 px-2.5 py-1 font-semibold text-white hover:bg-violet-700 disabled:opacity-50">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} {busy ? 'Writing…' : 'Rewrite with AI'}
        </button>
        <button onClick={phrases} title="The app's own translations of the common lines (the closing question, “save this”…) — no AI" className="rounded-md bg-slate-800 px-2.5 py-1 hover:bg-slate-700">Common lines (no AI)</button>
      </div>
      {msg && <p className={`text-[11px] ${msg.err ? 'text-amber-300' : 'text-emerald-300'}`}>{msg.t}</p>}

      <div className="space-y-1.5 rounded-md border border-slate-800 bg-slate-950/50 p-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Hash className="h-3.5 w-3.5 text-slate-400" />
          <span className="font-semibold text-slate-200">Hashtags</span>
          <span className={over ? 'text-amber-300' : 'text-slate-500'}>{tags.length} picked{over ? ` — Instagram now reportedly allows ${TAG_LIMIT} (it was 30); more may be cut` : ` · up to ${TAG_LIMIT} work best`}</span>
          {tags.length > 0 && <button onClick={() => setTags([])} className="ml-auto text-[11px] text-slate-500 hover:text-white">Clear</button>}
        </div>
        {tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {tags.map(t => <button key={t} onClick={() => toggle(t)} className="flex items-center gap-1 rounded-full bg-pink-600 px-2 py-0.5 text-[11px] text-white">{t} <X className="h-3 w-3" /></button>)}
          </div>
        )}
        {groups.map(g => (
          <div key={g.label} className="flex flex-wrap items-center gap-1">
            <span className="w-24 shrink-0 text-[10px] uppercase tracking-wide text-slate-500">{g.label}</span>
            {g.tags.filter(t => !tags.includes(t)).map(t => <button key={t} onClick={() => toggle(t)} className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200 hover:bg-slate-700">{t}</button>)}
          </div>
        ))}
        <div className="flex items-center gap-1">
          <input value={custom} onChange={e => setCustom(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') addCustom(); }} placeholder="Your own (e.g. KarthikPicks)" className={`${sel} flex-1`} />
          <button onClick={addCustom} className="flex items-center gap-1 rounded-md bg-slate-800 px-2 py-1 hover:bg-slate-700"><Plus className="h-3 w-3" /> Add</button>
        </div>
      </div>
    </section>
  );
}
