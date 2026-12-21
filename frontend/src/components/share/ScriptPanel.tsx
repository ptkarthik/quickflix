'use client';
import React, { useState } from 'react';
import { Check, Copy, FileText, Loader2, RefreshCw, Sparkles, Type } from 'lucide-react';
import { useStored } from '@/lib/useStored';
import { errorText } from '@/lib/library';
import { LANGS, VIBES, scriptText, writeScript, type ReelScript, type ScriptLang, type ScriptSubject, type ScriptVibe } from '@/lib/reelScript';

const btn = 'flex items-center gap-1.5 rounded-md bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40';
const pill = (on: boolean) => `rounded-md px-2 py-1 text-xs ${on ? 'bg-rose-600 text-white' : 'bg-slate-950 text-slate-300 hover:bg-slate-800'}`;

/**
 * What to say in your Reel, written by the AI like a top Tamil film creator: hooks for the first 3 seconds, timed
 * lines with what to show, a character spotlight per film, an ending that gets comments. On or off per post.
 */
export function ScriptPanel({ subject, handle, onCaption, onHook, compact }: {
  subject: ScriptSubject;
  handle?: string;
  /** use its caption as the post's caption */
  onCaption?: (c: string) => void;
  /** put the hook (and the on-screen texts) on the Reel */
  onHook?: (hook: string, texts: Array<{ at: string; text: string }>) => void;
  compact?: boolean;
}) {
  const [on, setOn] = useStored('script.on', true);
  const [secs, setSecs] = useStored<30 | 60 | 90>('script.secs', 60);
  const [lang, setLang] = useStored<ScriptLang>('script.lang', 'tanglish');
  const [vibe, setVibe] = useStored<ScriptVibe>('script.vibe', 'story');
  const [chars, setChars] = useStored('script.characters', true);
  const [wish, setWish] = useState('');
  const [script, setScript] = useState<ReelScript | null>(null);
  const [hook, setHook] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const has = subject.films.length + subject.people.length > 0;

  const write = async (fresh = false) => {
    setBusy(true); setErr(null);
    try { setScript(await writeScript(subject, { secs, lang, vibe, characters: chars, wish: wish.trim() || undefined, handle, fresh })); setHook(0); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  };
  const copy = async (text: string, k: string) => { try { await navigator.clipboard.writeText(text); setCopied(k); setTimeout(() => setCopied(c => (c === k ? null : c)), 1400); } catch { /* blocked */ } };
  const done = (k: string) => (copied === k ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />);

  return (
    <section aria-label="Script" className="space-y-2 rounded-lg border border-slate-700 bg-slate-950/50 p-3 text-xs text-slate-300">
      <label className="flex items-center gap-2 text-sm font-semibold text-white">
        <input type="checkbox" checked={on} onChange={e => setOn(e.target.checked)} /> <FileText className="h-4 w-4 text-rose-400" /> Script — what to say in the Reel
        <span className="font-normal text-slate-500">{on ? '' : '(off: untick when this Reel needs no talking)'}</span>
      </label>
      {on && (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            {([30, 60, 90] as const).map(s => <button key={s} onClick={() => setSecs(s)} className={pill(secs === s)}>{s} s</button>)}
            <span className="mx-1 text-slate-600">|</span>
            {LANGS.map(([v, l]) => <button key={v} onClick={() => setLang(v)} className={pill(lang === v)}>{l}</button>)}
            <span className="mx-1 text-slate-600">|</span>
            <select value={vibe} onChange={e => setVibe(e.target.value as ScriptVibe)} aria-label="Vibe" className="rounded-md border border-slate-700 bg-slate-950 px-1.5 py-1">{VIBES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            <label className="flex items-center gap-1"><input type="checkbox" checked={chars} onChange={e => setChars(e.target.checked)} /> Character spotlight</label>
          </div>
          {!compact && <input value={wish} onChange={e => setWish(e.target.value)} placeholder="Anything special? e.g. “compare with today’s films”, “start with the climax”" aria-label="Your wish for the script" className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5" />}
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => write(!!script)} disabled={busy || !has} className="flex items-center gap-1.5 rounded-md bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-40">{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : script ? <RefreshCw className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />} {script ? 'Another version' : 'Write the script'}</button>
            {busy && <span className="text-slate-400">Reading the films’ facts and writing… about 40 s</span>}
            {script && !busy && <>
              <button onClick={() => copy(scriptText(script, hook), 'all')} className={btn}>{done('all')} Copy all</button>
              {onCaption && script.caption && <button onClick={() => onCaption(script.caption)} className={btn}>Use its caption</button>}
              {onHook && <button onClick={() => onHook(script.hooks[hook]?.line || '', script.beats.map(b => ({ at: b.at, text: b.text })))} className={btn} title="The hook as a big text at the start, and each beat’s on-screen text at its time"><Type className="h-3.5 w-3.5" /> Put the texts on the Reel</button>}
              <span className="text-slate-500">by {script.by}</span>
            </>}
          </div>
          {err && <p role="alert" className="text-amber-300">{err}</p>}
          {script && (
            <div className="space-y-2.5">
              <div className="text-sm font-bold text-white">{script.title}</div>
              <div className="space-y-1">
                <div className="font-semibold text-slate-200">Hook — first 3 seconds (pick one)</div>
                {script.hooks.map((h, i) => (
                  <label key={i} className="flex items-start gap-2"><input type="radio" name="hook" checked={hook === i} onChange={() => setHook(i)} className="mt-0.5" />
                    <span><span className="text-sm text-white">{h.line}</span> <span className="text-slate-500">· {h.how}</span></span></label>
                ))}
              </div>
              {script.loop && <p><span className="font-semibold text-amber-300">Keep them watching:</span> {script.loop}</p>}
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead><tr className="text-slate-500"><th className="w-16 py-1 pr-2 font-normal">When</th><th className="py-1 pr-2 font-normal">Say</th><th className="w-40 py-1 pr-2 font-normal">On screen</th><th className="w-44 py-1 font-normal">Show</th><th /></tr></thead>
                  <tbody>{script.beats.map((b, i) => (
                    <tr key={i} className="border-t border-slate-800 align-top">
                      <td className="py-1.5 pr-2 tabular-nums text-slate-500">{b.at}</td>
                      <td className="py-1.5 pr-2 text-sm text-slate-100">{b.say}</td>
                      <td className="py-1.5 pr-2 font-semibold text-amber-200">{b.text}</td>
                      <td className="py-1.5 pr-2 text-slate-400">{b.show}</td>
                      <td className="py-1.5"><button onClick={() => copy(b.say, `b${i}`)} aria-label="Copy this line" className="p-1 text-slate-500 hover:text-white">{done(`b${i}`)}</button></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
              {script.characters.length > 0 && (
                <div className="space-y-1">
                  <div className="font-semibold text-slate-200">Character spotlight</div>
                  {script.characters.map(c => <p key={c.film + c.character}><span className="font-semibold text-rose-300">{c.character}</span> <span className="text-slate-500">({c.actor}, {c.film})</span> — <span className="text-slate-100">{c.take}</span></p>)}
                </div>
              )}
              {script.cta && <p><span className="font-semibold text-emerald-300">Ending:</span> <span className="text-slate-100">{script.cta}</span></p>}
              <p className="text-[11px] text-slate-500">Facts come from TMDB, Wikidata and Wikipedia; the AI is told to state nothing else. Check names and numbers before you post.</p>
            </div>
          )}
        </>
      )}
    </section>
  );
}
