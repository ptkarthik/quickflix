'use client';
import React, { useEffect, useRef, useState } from 'react';
import { Check, Loader2, Mic, Play, Sparkles, Square, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { errorText } from '@/lib/library';
import { WHOLE, sayTime, type VoicePart } from '@/lib/myVoice';
import { LANGS, writeScript, type ReelScript, type ScriptLang, type ScriptSubject } from '@/lib/reelScript';
import { room, type Clock, type Layer, type MediaItem } from '@/lib/reelTimeline';
import { useStored } from '@/lib/useStored';

const grey = 'flex items-center gap-1.5 rounded-md bg-slate-800 px-2.5 py-1.5 font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-50';
const red = 'flex items-center gap-1.5 rounded-md bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-500 disabled:opacity-50';
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Your own voice in the Reel: read (or just tell) your line for each part while its picture plays; it goes on the timeline there. */
export function MyVoice({ parts, layers, lines, clock, total, ai, subject, onLine, onLines, onTake, onRemove }: {
  parts: VoicePart[];
  layers: Layer[];
  lines: Record<string, string>;
  clock: Clock;
  total: number;
  /** AI voices that are on the timeline now */
  ai: number;
  subject: ScriptSubject;
  onLine: (id: string, text: string) => void;
  onLines: (s: ReelScript) => number;
  /** part null = the whole Reel in one go. Gives back what to know about it */
  onTake: (part: VoicePart | null, x: MediaItem) => string | null;
  onRemove: (id: string) => void;
}) {
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [mic, setMic] = useStored('voicecam.micPick', '');
  const [hear, setHear] = useStored('myvoice.hear', false);
  const [lang, setLang] = useStored<ScriptLang>('script.lang', 'tanglish');
  /** which part is recorded, and how far it is */
  const [on, setOn] = useState<{ id: string; step: 'count' | 'rec' | 'saving' } | null>(null);
  const [n, setN] = useState(0);
  const [writing, setWriting] = useState(false);
  const [note, setNote] = useState<{ id: string; text: string; bad?: boolean } | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const alive = useRef(true);
  // the timeline may change while you talk (a cover that finishes loading): the take goes on the one that's there at the end
  const give = useRef(onTake);
  useEffect(() => { give.current = onTake; });
  const free = () => { stream.current?.getTracks().forEach(t => t.stop()); stream.current = null; room.quiet = false; };
  // left while recording: nothing is kept
  useEffect(() => { alive.current = true; return () => { alive.current = false; const r = rec.current; if (r && r.state !== 'inactive') { r.onstop = null; r.stop(); clock.pause(); } free(); }; }, [clock]);
  const step = on?.step;
  useEffect(() => { if (step !== 'rec') return; const t = setInterval(() => setN(s => s + 1), 1000); return () => clearInterval(t); }, [step]);

  const start = async (part: VoicePart | null) => {
    const id = part?.id || WHOLE;
    setNote(null); clock.pause(); setOn({ id, step: 'count' }); setN(3);
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { ...(mic ? { deviceId: { ideal: mic } } : {}), echoCancellation: hear, noiseSuppression: false, autoGainControl: true } });
      if (!alive.current) { s.getTracks().forEach(t => t.stop()); return; }
      stream.current = s;
      void navigator.mediaDevices.enumerateDevices().then(all => setMics(all.filter(d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'communications')));
      clock.seek(part ? part.at + 0.05 : 0);
      for (const k of [3, 2, 1]) { setN(k); await new Promise(r => setTimeout(r, 700)); if (!alive.current || !stream.current) return; }
      const parts2: Blob[] = [];
      const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find(t => MediaRecorder.isTypeSupported(t));
      const r = new MediaRecorder(s, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 192000 });
      let watch = () => {};
      r.ondataavailable = e => { if (e.data.size) parts2.push(e.data); };
      r.onstop = async () => {
        watch(); clock.pause(); free(); setOn({ id, step: 'saving' });
        try {
          const fd = new FormData();
          fd.append('sound', new Blob(parts2, { type: r.mimeType }), r.mimeType.includes('mp4') ? 'me.m4a' : 'me.webm');
          fd.append('name', part?.label || 'the whole Reel'); if (!part) fd.append('whole', '1');
          const res = await apiFetch('/reel-pro/my-voice', { method: 'POST', body: fd }, 0);
          const j = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(j.message || `Failed (${res.status})`);
          if (alive.current) { const t = give.current(part, j as MediaItem); if (t) setNote({ id, text: t }); }
        } catch (e) { setNote({ id, text: errorText(e), bad: true }); }
        setOn(null);
      };
      rec.current = r;
      r.onstart = () => {
        room.quiet = !hear; clock.play();
        // the picture waits at the end of its part, you may finish your sentence; one take ends with the Reel
        watch = clock.subscribe(() => { if (part) { if (clock.playing && clock.t >= part.at + part.secs - 0.08) clock.pause(); } else if (!clock.playing && r.state !== 'inactive') r.stop(); });
      };
      setN(0); setOn({ id, step: 'rec' });
      r.start(500);
    } catch (e) {
      free(); setOn(null);
      setNote({ id, bad: true, text: (e as Error).name === 'NotAllowedError' ? 'The browser blocked the microphone. Allow it in the address bar, then try again.' : 'No microphone could be opened. Is another app using it?' });
    }
  };
  const cancel = () => { free(); setOn(null); };
  const button = (part: VoicePart | null, again: boolean) => {
    const me = on?.id === (part?.id || WHOLE);
    if (me && on!.step === 'count') return <button onClick={cancel} className={grey}>Starts in {n}… (cancel)</button>;
    if (me && on!.step === 'rec') return <button onClick={() => rec.current?.stop()} className="flex items-center gap-1.5 rounded-md bg-white px-3 py-1.5 font-semibold text-slate-900"><Square className="h-3.5 w-3.5 fill-rose-600 text-rose-600" /> Stop ({mmss(n)})</button>;
    if (me) return <button disabled className={grey}><Loader2 className="h-3.5 w-3.5 animate-spin" /> Cleaning your voice</button>;
    return <button onClick={() => void start(part)} disabled={!!on || !total} className={again || !part ? grey : red}><Mic className="h-3.5 w-3.5" /> {part ? (again ? 'Record again' : 'Record') : again ? 'Record the whole Reel again' : 'Record the whole Reel in one go'}</button>;
  };
  const say = (id: string) => note?.id === id && <p role={note.bad ? 'alert' : 'status'} className={note.bad ? 'text-amber-300' : 'text-emerald-300'}>{note.text}</p>;
  const play = (l: Layer) => { clock.pause(); clock.seek(Math.max(0, l.at - 0.2)); clock.play(); };
  const write = async () => {
    setWriting(true); setNote(null);
    try {
      const put = onLines(await writeScript(subject, { secs: total > 75 ? 90 : total > 45 ? 60 : 30, lang, vibe: 'story', characters: false }));
      setNote({ id: 'write', text: put ? 'Your lines are below. Change them until they sound like you.' : 'It wrote nothing that fits these films. Type your own lines.', bad: !put });
    } catch (e) { setNote({ id: 'write', text: errorText(e), bad: true }); }
    setWriting(false);
  };
  const whole = layers.find(l => l.mine?.part === WHOLE);
  const done = parts.filter(p => layers.some(l => l.mine?.part === p.id)).length;
  if (!parts.length) return <p className="text-slate-300">Put something on the timeline first. Then you can talk over it here, part by part.</p>;
  return (
    <div className="space-y-4">
      <div>
        <h4 className="text-sm font-bold text-white">Tell it in your own voice</h4>
        <p className="text-slate-300">Press Record on a part and talk while its picture shows. The room noise is taken out, the music gets quieter while you talk, and the picture stays as long as you need.</p>
        {ai > 0 && <p className="mt-1 text-amber-200">{ai === 1 ? 'An AI voice is' : `${ai} AI voices are`} in this Reel. Its words are below as a start: change them so they sound like you. Your recording takes its place.</p>}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {button(null, !!whole)}
        {whole && <><button onClick={() => play(whole)} disabled={!!on} className={grey}><Play className="h-3.5 w-3.5" /> Listen</button><button onClick={() => onRemove(whole.id)} disabled={!!on} aria-label="Remove the recording of the whole Reel" className="p-1.5 text-slate-400 hover:text-rose-300"><Trash2 className="h-3.5 w-3.5" /></button></>}
        {mics.length > 1 && <select value={mic} onChange={e => setMic(e.target.value)} disabled={!!on} aria-label="Microphone" className="max-w-52 rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5"><option value="">Default microphone</option>{mics.map(d => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Microphone'}</option>)}</select>}
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={hear} disabled={!!on} onChange={e => setHear(e.target.checked)} /> Let me hear the Reel (wear headphones)</label>
      </div>
      {say(WHOLE)}
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3">
        <b className="text-slate-100">Part by part</b><span className="text-slate-400">{done} of {parts.length} recorded</span>
        <span className="ml-auto flex items-center gap-1.5">
          <select value={lang} onChange={e => setLang(e.target.value as ScriptLang)} aria-label="Language of the lines" className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5">{LANGS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <button onClick={() => void write()} disabled={writing || !!on || !subject.films.length} title="Only fills parts where you wrote nothing" className={grey}>{writing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} {writing ? 'Writing, about 40 s' : 'Suggest lines to read'}</button>
        </span>
      </div>
      {say('write')}
      <ol className="divide-y divide-slate-800 rounded-md border border-slate-800">
        {parts.map(p => {
          const take = layers.find(l => l.mine?.part === p.id), text = lines[p.id] || '', need = sayTime(text), live = on?.id === p.id && on.step !== 'saving';
          return (
            <li key={p.id} className={`space-y-2 px-3 py-2.5 ${live ? 'bg-rose-950/30' : ''}`}>
              <div className="flex flex-wrap items-center gap-2">
                <button onClick={() => { clock.pause(); clock.seek(p.at + 0.3); }} disabled={!!on} className="text-left font-semibold text-white hover:underline" title="Show this part">{p.label}</button>
                <span className="tabular-nums text-slate-400">{mmss(p.at)} · {p.secs.toFixed(1)} s</span>
                {take && <span className="flex items-center gap-1 text-emerald-300"><Check className="h-3.5 w-3.5" /> your voice, {take.len.toFixed(1)} s</span>}
                <span className="ml-auto flex items-center gap-1.5">
                  {take && <button onClick={() => play(take)} disabled={!!on} className={grey}><Play className="h-3.5 w-3.5" /> Listen</button>}
                  {button(p, !!take)}
                  {take && <button onClick={() => onRemove(take.id)} disabled={!!on} aria-label={`Remove your voice from ${p.label}`} className="p-1.5 text-slate-400 hover:text-rose-300"><Trash2 className="h-3.5 w-3.5" /></button>}
                </span>
              </div>
              {live ? <p className="whitespace-pre-wrap text-xl font-semibold leading-relaxed text-white">{text || 'Say it in your own words.'}</p>
                : <textarea value={text} onChange={e => onLine(p.id, e.target.value)} rows={Math.min(5, Math.max(1, Math.ceil(text.length / 90)))} maxLength={1200} aria-label={`What you say about ${p.label}`} placeholder="What you want to say here (or leave it empty and just talk)" className="w-full resize-none rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-slate-100 placeholder:text-slate-500" />}
              {!live && !take && need > p.secs && <p className="text-slate-400">About {need} s to say. The picture will stay longer.</p>}
              {say(p.id)}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
