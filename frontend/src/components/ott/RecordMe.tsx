'use client';
import React, { useEffect, useRef, useState } from 'react';
import { Circle, Loader2, Square, X } from 'lucide-react';
import { errorText } from '@/lib/library';
import type { Clock, MediaItem } from '@/lib/reelTimeline';
import { uploadLabel, uploadWithProgress } from '@/lib/upload';

// the same choice as in "Add your voice & face"
const saved = (k: string) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const keep = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* only this time */ } };

/** Record yourself (webcam, or a phone connected as a webcam), if you like while the timeline plays — then it goes on the timeline. */
export function RecordMe({ clock, onClose, onDone }: { clock: Clock; onClose: () => void; /** at = where on the timeline it belongs (null = just keep it) */ onDone: (x: MediaItem, at: number | null) => void }) {
  const [cams, setCams] = useState<MediaDeviceInfo[]>([]);
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [cam, setCam] = useState(() => saved('voicecam.cam'));
  const [mic, setMic] = useState(() => saved('voicecam.mic'));
  const [along, setAlong] = useState(true);
  const [state, setState] = useState<'ready' | 'recording' | 'saving'>('ready');
  const [secs, setSecs] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const from = useRef(0);

  useEffect(() => {
    let gone = false;
    const open = async () => {
      try {
        const voice = { ...(mic ? { deviceId: { ideal: mic } } : {}), echoCancellation: true, noiseSuppression: true };
        let s: MediaStream;
        if (cam === 'screen') {
          // your screen (a window or a tab), with its sound and your voice mixed together
          const shown = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 30 } }, audio: true });
          const said = await navigator.mediaDevices.getUserMedia({ audio: voice }).catch(() => null);
          const sounds = [shown, said].filter((x): x is MediaStream => !!x && x.getAudioTracks().length > 0);
          let track: MediaStreamTrack | undefined;
          if (sounds.length > 1) { const ctx = new AudioContext(); const out = ctx.createMediaStreamDestination(); for (const x of sounds) ctx.createMediaStreamSource(x).connect(out); track = out.stream.getAudioTracks()[0]; } else track = sounds[0]?.getAudioTracks()[0];
          s = new MediaStream([...shown.getVideoTracks(), ...(track ? [track] : [])]);
          // sharing stopped from the browser's own bar: the recording ends there
          shown.getVideoTracks()[0]?.addEventListener('ended', () => { const r = rec.current; if (r && r.state !== 'inactive') r.stop(); });
          const all = [shown, said];
          const stop = s.getTracks.bind(s);
          s.getTracks = () => [...stop(), ...all.flatMap(x => x?.getTracks() || [])];
        } else s = await navigator.mediaDevices.getUserMedia({
          video: { ...(cam ? { deviceId: { ideal: cam } } : {}), width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: voice,
        });
        if (gone) { s.getTracks().forEach(t => t.stop()); return; }
        stream.current = s;
        if (video.current) video.current.srcObject = s;
        setErr(null);
        const all = await navigator.mediaDevices.enumerateDevices();
        if (!gone) { setCams(all.filter(d => d.kind === 'videoinput' && d.deviceId)); setMics(all.filter(d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'communications')); }
      } catch (e) { if (!gone) setErr((e as Error).name === 'NotAllowedError' ? 'The browser blocked the camera. Allow the camera and microphone for this page, then open this again.' : 'No camera or microphone could be opened. Is another app using it?'); }
    };
    void open();
    return () => { gone = true; stream.current?.getTracks().forEach(t => t.stop()); stream.current = null; };
  }, [cam, mic]);
  // closed while recording: nothing is kept
  useEffect(() => () => { const r = rec.current; if (r && r.state !== 'inactive') { r.onstop = null; r.stop(); } }, []);
  useEffect(() => { if (state !== 'recording') return; const t = setInterval(() => setSecs(s => s + 1), 1000); return () => clearInterval(t); }, [state]);

  const start = () => {
    if (!stream.current) return;
    const type = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
    const r = new MediaRecorder(stream.current, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 8_000_000 });
    const parts: Blob[] = [];
    r.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
    r.onstop = async () => {
      clock.pause();
      setState('saving');
      try {
        const blob = new Blob(parts, { type: r.mimeType });
        const fd = new FormData();
        fd.append('video', blob, `me.${r.mimeType.includes('mp4') ? 'mp4' : 'webm'}`);
        fd.append('name', `${cam === 'screen' ? 'Screen' : 'Me'}, ${new Date().toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`);
        const res = await uploadWithProgress('/reel-media/mine', fd, (p, l, t) => setNote(p >= 1 ? 'Getting it ready…' : uploadLabel(p, l, t)));
        const b = (await res.json().catch(() => ({}))) as MediaItem & { message?: string };
        if (!res.ok) throw new Error(b.message || `Failed (${res.status})`);
        onDone(b, from.current);
      } catch (e) { setErr(errorText(e)); setState('ready'); } finally { setNote(null); }
    };
    rec.current = r;
    r.onstart = () => { from.current = clock.t; if (along && clock.total) { if (clock.t >= clock.total - 0.5) clock.seek(0); from.current = clock.t; clock.play(); } };
    r.start(1000);
    setSecs(0);
    setState('recording');
  };
  const sel = 'max-w-44 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 disabled:opacity-50';
  const busy = state !== 'ready';
  return (
    <section aria-label="Record me" className="flex flex-wrap gap-3 rounded-lg border border-rose-900/70 bg-rose-950/20 p-3">
      <video ref={video} autoPlay muted playsInline className="aspect-video w-56 rounded bg-black object-cover" style={{ transform: 'scaleX(-1)' }} />
      <div className="min-w-48 flex-1 space-y-2">
        <div className="flex items-center"><b className="text-white">Record me</b><button onClick={onClose} disabled={state === 'saving'} aria-label="Close" className="ml-auto text-slate-400 hover:text-white"><X className="h-4 w-4" /></button></div>
        <div className="flex flex-wrap gap-1.5">
          <select value={cam} disabled={busy} onChange={e => { setCam(e.target.value); keep('voicecam.cam', e.target.value === 'screen' ? '' : e.target.value); }} aria-label="Camera" className={sel}><option value="">Default camera</option><option value="screen">My screen (a window or tab)</option>{cams.map(d => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Camera'}</option>)}</select>
          <select value={mic} disabled={busy} onChange={e => { setMic(e.target.value); keep('voicecam.mic', e.target.value); }} aria-label="Microphone" className={sel}><option value="">Default microphone</option>{mics.map(d => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Microphone'}</option>)}</select>
        </div>
        <label className="flex items-center gap-1.5 text-slate-300"><input type="checkbox" checked={along} disabled={busy} onChange={e => setAlong(e.target.checked)} /> Play the timeline while I talk</label>
        {along && <p className="text-slate-400">Use headphones, or the Reel’s sound is recorded too.</p>}
        {state === 'recording'
          ? <button onClick={() => rec.current?.stop()} className="flex items-center gap-1.5 rounded-md bg-slate-100 px-3 py-1.5 font-semibold text-slate-900"><Square className="h-3.5 w-3.5 fill-current" /> Stop ({secs} s)</button>
          : <button onClick={start} disabled={busy || !!err || !cams.length} className="flex items-center gap-1.5 rounded-md bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-500 disabled:opacity-40">{state === 'saving' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Circle className="h-3.5 w-3.5 fill-current" />} {state === 'saving' ? note || 'Saving…' : 'Record'}</button>}
        {err && <p className="text-amber-400">{err}</p>}
      </div>
    </section>
  );
}
