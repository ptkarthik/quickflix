'use client';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Headphones, Loader2, Mic, Pause, Play, RotateCcw, Square, Wand2, X } from 'lucide-react';
import { apiFetch } from '@/lib/api';

type Shape = 'circle' | 'box';
type Pos = 'tr' | 'tl' | 'br' | 'bl' | 'bc';
export interface ReelResult { blob: Blob; url: string; mb: number; seconds: string; credit: string; /** seconds into the Reel for its Instagram cover */ coverAt?: number | null }

// Same placement maths as the backend (1080×1920 Reel): keeps the webcam clear of Instagram's top bar & caption area.
const RW = 1080, RH = 1920, MX = 48, TOP = 170, BOTTOM = 330;
function pipBox(shape: Shape, pos: Pos, size: number) {
  const w = size;
  const h = shape === 'circle' ? w : Math.round((w * 4) / 3);
  const x = pos === 'bl' || pos === 'tl' ? MX : pos === 'bc' ? Math.round((RW - w) / 2) : RW - MX - w;
  const y = pos === 'tr' || pos === 'tl' ? TOP : RH - BOTTOM - h;
  return { w, h, x, y };
}
interface Hold { at: number; dur: number }
const POS_LABEL: Record<Pos, string> = { tr: 'Top right', tl: 'Top left', br: 'Bottom right', bl: 'Bottom left', bc: 'Bottom centre' };

/**
 * Record your voice (and webcam) while the finished Reel plays — exactly the preview you see — then the backend lays it
 * over the Reel: optional talk-to-camera intro, webcam bubble, voice cleaned up, music ducked under your voice.
 */
export function VoiceCamStudio({ base, onDone }: { base: ReelResult; onDone: (r: ReelResult) => void }) {
  const [cam, setCam] = useState(true);
  const [shape, setShape] = useState<Shape>('circle');
  const [pos, setPos] = useState<Pos>('tr');
  const [size, setSize] = useState(340);
  const [intro, setIntro] = useState(3);
  const [mirror, setMirror] = useState(true);
  const [playSound, setPlaySound] = useState(false);
  const [voiceVolume, setVoiceVolume] = useState(1);
  const [bgVolume, setBgVolume] = useState(0.5);
  const [clean, setClean] = useState<'strong' | 'light' | 'off'>('strong');
  const [phase, setPhase] = useState<'idle' | 'ready' | 'countdown' | 'intro' | 'reel'>('idle');
  const [count, setCount] = useState(0);
  const [rec, setRec] = useState<{ blob: Blob; url: string; split: number; hasCam: boolean; seconds: number; holds: Hold[] } | null>(null);
  // "Hold & talk": the Reel pauses on the current slide while you keep talking; that moment is held longer in the final video.
  const [holding, setHolding] = useState(false);
  const [holdSecs, setHoldSecs] = useState(0);
  const holdsRef = useRef<Hold[]>([]);
  const holdStart = useRef<{ t: number; at: number } | null>(null);
  const holdTick = useRef<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [liveCam, setLiveCam] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const tRec = useRef(0);
  const tPlay = useRef<number | null>(null);
  const camEl = useRef<HTMLVideoElement | null>(null);
  const reelEl = useRef<HTMLVideoElement | null>(null);
  const timers = useRef<number[]>([]);
  const discard = useRef(false);

  // Camera / mic choice — e.g. a phone used as a webcam (Windows "connected camera", DroidCam, Camo, Iriun…)
  const [cams, setCams] = useState<MediaDeviceInfo[]>([]);
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [camId, setCamId] = useState(() => { try { return localStorage.getItem('voicecam.cam') || ''; } catch { return ''; } });
  const [micId, setMicId] = useState(() => { try { return localStorage.getItem('voicecam.mic') || ''; } catch { return ''; } });
  const refreshDevices = async () => {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      setCams(all.filter(d => d.kind === 'videoinput' && d.deviceId));
      setMics(all.filter(d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'communications'));
    } catch { /* no devices API */ }
  };
  useEffect(() => {
    const first = window.setTimeout(refreshDevices, 0);
    const md = navigator.mediaDevices;
    md?.addEventListener?.('devicechange', refreshDevices);
    return () => { clearTimeout(first); md?.removeEventListener?.('devicechange', refreshDevices); };
  }, []);
  const pickCam = (id: string) => { setCamId(id); try { localStorage.setItem('voicecam.cam', id); } catch { /* ignore */ } };
  const pickMic = (id: string) => { setMicId(id); try { localStorage.setItem('voicecam.mic', id); } catch { /* ignore */ } };

  const stopTracks = () => { stream.current?.getTracks().forEach(t => t.stop()); stream.current = null; };
  const clearTimers = () => { timers.current.forEach(t => clearTimeout(t)); timers.current = []; if (holdTick.current) { clearInterval(holdTick.current); holdTick.current = null; } };
  useEffect(() => () => { clearTimers(); stopTracks(); }, []);
  useEffect(() => () => { if (rec) URL.revokeObjectURL(rec.url); }, [rec]);

  const attachCam = (el: HTMLVideoElement | null) => {
    camEl.current = el;
    if (el && stream.current && el.srcObject !== stream.current) {
      el.srcObject = stream.current;
      el.play().catch(() => null);
    }
  };

  const open = async () => {
    setErr(null);
    try {
      const want = (useIds: boolean): MediaStreamConstraints => ({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(useIds && micId ? { deviceId: { exact: micId } } : {}) },
        video: cam ? { ...(useIds && camId ? { deviceId: { exact: camId } } : { facingMode: 'user' }), width: { ideal: 1920 }, height: { ideal: 1080 } } : false,
      });
      try {
        stream.current = await navigator.mediaDevices.getUserMedia(want(true));
      } catch (e) {
        // the chosen phone / mic isn't connected right now → fall back to the default devices
        if ((e as Error).name !== 'OverconstrainedError' && (e as Error).name !== 'NotFoundError') throw e;
        stream.current = await navigator.mediaDevices.getUserMedia(want(false));
        setErr('The chosen camera / mic isn’t connected — using the default one. Connect your phone and press Record again.');
      }
      setLiveCam(stream.current.getVideoTracks().length > 0);
      refreshDevices(); // names show up only after the browser allows access
      setPhase('ready');
    } catch (e) {
      setErr((e as Error).name === 'NotAllowedError' ? 'The browser blocked the microphone / camera — allow it (the icon in the address bar) and try again.' : `Couldn’t start the ${cam ? 'camera / microphone' : 'microphone'}: ${(e as Error).message}`);
    }
  };
  const close = () => { clearTimers(); if (recorder.current?.state === 'recording') recorder.current.stop(); stopTracks(); setPhase('idle'); };

  const endHold = () => {
    if (!holdStart.current) return;
    holdsRef.current.push({ at: holdStart.current.at, dur: (performance.now() - holdStart.current.t) / 1000 });
    holdStart.current = null;
    if (holdTick.current) { clearInterval(holdTick.current); holdTick.current = null; }
    setHolding(false);
  };
  /** Pause the Reel on this moment and keep talking — or carry on. */
  const toggleHold = () => {
    const v = reelEl.current;
    if (!v || phase !== 'reel') return;
    if (holdStart.current) {
      endHold();
      v.play().catch(() => null);
      return;
    }
    if (v.ended) return;
    v.pause();
    holdStart.current = { t: performance.now(), at: v.currentTime };
    setHolding(true);
    setHoldSecs(0);
    holdTick.current = window.setInterval(() => setHoldSecs(holdStart.current ? (performance.now() - holdStart.current.t) / 1000 : 0), 200);
  };
  const finish = () => { endHold(); if (recorder.current?.state === 'recording') recorder.current.stop(); };
  // Space bar = hold / continue while recording
  useEffect(() => {
    if (phase !== 'reel') return;
    const onKey = (e: KeyboardEvent) => { if (e.code === 'Space') { e.preventDefault(); toggleHold(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const start = () => {
    if (!stream.current) return;
    setCount(3);
    setPhase('countdown');
    const tick = (n: number) => {
      if (n === 0) return begin();
      setCount(n);
      timers.current.push(window.setTimeout(() => tick(n - 1), 1000));
    };
    tick(3);
  };

  const begin = () => {
    const s = stream.current!;
    const hasCam = s.getVideoTracks().length > 0;
    const mime = (hasCam ? ['video/webm;codecs=vp8,opus', 'video/webm'] : ['audio/webm;codecs=opus', 'audio/webm']).find(m => MediaRecorder.isTypeSupported(m)) || '';
    chunks.current = [];
    tPlay.current = null;
    holdsRef.current = [];
    holdStart.current = null;
    const r = new MediaRecorder(s, mime ? { mimeType: mime, videoBitsPerSecond: 6_000_000 } : undefined);
    recorder.current = r;
    r.ondataavailable = e => { if (e.data.size) chunks.current.push(e.data); };
    r.onstart = () => {
      tRec.current = performance.now();
      if (intro > 0) {
        setPhase('intro');
        setCount(intro);
        for (let i = 1; i <= intro; i++) timers.current.push(window.setTimeout(() => setCount(intro - i), i * 1000));
        timers.current.push(window.setTimeout(playReel, intro * 1000));
      } else playReel();
    };
    r.onstop = () => {
      clearTimers();
      if (discard.current) { discard.current = false; reelEl.current?.pause(); stopTracks(); setPhase('idle'); return; }
      const blob = new Blob(chunks.current, { type: mime || 'video/webm' });
      const split = Math.max(0, ((tPlay.current ?? tRec.current) - tRec.current) / 1000);
      const holds = holdsRef.current.filter(h => h.dur >= 0.3);
      setRec(prev => { if (prev) URL.revokeObjectURL(prev.url); return { blob, url: URL.createObjectURL(blob), split, hasCam, seconds: (performance.now() - tRec.current) / 1000, holds }; });
      reelEl.current?.pause();
      stopTracks();
      setPhase('idle');
    };
    r.start(500);
  };

  const playReel = () => {
    setPhase('reel');
    const v = reelEl.current;
    if (!v) return;
    v.currentTime = 0;
    v.onplaying = () => { if (tPlay.current == null) tPlay.current = performance.now(); };
    v.onended = () => timers.current.push(window.setTimeout(finish, 250));
    v.play().catch(() => setErr('The Reel couldn’t play — click Stop and try again.'));
  };

  const make = async () => {
    if (!rec) return;
    setBusy('Adding your voice' + (rec.hasCam ? ' and webcam' : '') + ' to the Reel…');
    setErr(null);
    try {
      const fd = new FormData();
      fd.append('reel', base.blob, 'reel.mp4');
      fd.append('rec', rec.blob, rec.blob.type.includes('audio') ? 'rec.webm' : 'rec.webm');
      fd.append('options', JSON.stringify({ split: rec.split, intro: intro > 0, pip: rec.hasCam, shape, pos, size, mirror, voiceVolume, bgVolume, clean, holds: rec.holds }));
      const res = await apiFetch('/reels/voiceover', { method: 'POST', body: fd }, 0);
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Failed (${res.status})`);
      const blob = await res.blob();
      onDone({ blob, url: URL.createObjectURL(blob), mb: blob.size / 1e6, seconds: res.headers.get('X-Reel-Seconds') || '', credit: base.credit,
        // the cover frame moves later by your talk-to-camera intro
        coverAt: base.coverAt != null ? Math.round((base.coverAt + (intro > 0 ? rec.split : 0)) * 100) / 100 : null });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const sel = 'rounded-md bg-slate-950 border border-slate-700 px-2 py-1 text-xs';
  const live = phase !== 'idle';
  const b = pipBox(shape, pos, size);
  const STAGE_H = typeof window !== 'undefined' ? Math.min(window.innerHeight - 140, 760) : 700;
  const k = STAGE_H / RH;

  return (
    <section className="space-y-2 rounded-lg border border-fuchsia-900/60 bg-fuchsia-950/20 p-3">
      <div className="flex items-center gap-2 font-semibold text-slate-100"><Mic className="w-4 h-4 text-fuchsia-400" /> Add your voice &amp; face</div>
      <p className="text-[11px] text-slate-400">The Reel plays while you talk — your timing matches what you see. Need more time on a slide? Press <b className="text-slate-200">Hold &amp; talk</b> (or the space bar): the Reel waits on that slide while you keep talking, then press it again to carry on — the final video holds that slide exactly as long. Your own voice / face makes the post original (Instagram recommends original content far more).</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-300">
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={cam} onChange={e => { setCam(e.target.checked); if (!e.target.checked) setIntro(0); }} /> <Camera className="w-3.5 h-3.5" /> Webcam</label>
        <label className="flex items-center gap-1.5">Talk-to-camera intro
          <select value={intro} onChange={e => setIntro(Number(e.target.value))} className={sel}>
            <option value={0}>None</option>{[3, 5, 8].map(s => <option key={s} value={s}>{s} s{cam ? '' : ' (voice only)'}</option>)}
          </select>
        </label>
        {cam && (
          <>
            <select value={shape} onChange={e => setShape(e.target.value as Shape)} className={sel}><option value="circle">Circle</option><option value="box">Box</option></select>
            <select value={pos} onChange={e => setPos(e.target.value as Pos)} className={sel}>{(Object.keys(POS_LABEL) as Pos[]).map(p => <option key={p} value={p}>{POS_LABEL[p]}</option>)}</select>
            <label className="flex items-center gap-1.5">Size <input type="range" min={220} max={520} step={20} value={size} onChange={e => setSize(Number(e.target.value))} /></label>
            <label className="flex items-center gap-1.5" title="Like a selfie camera"><input type="checkbox" checked={mirror} onChange={e => setMirror(e.target.checked)} /> Mirror</label>
          </>
        )}
        {cam && (
          <label className="flex items-center gap-1.5" title="Using your phone as a webcam? Pick it here">Camera
            <select value={camId} onChange={e => pickCam(e.target.value)} disabled={live} className={`${sel} max-w-[210px]`}>
              <option value="">Default</option>
              {cams.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Camera ${i + 1}`}</option>)}
            </select>
          </label>
        )}
        <label className="flex items-center gap-1.5">Mic
          <select value={micId} onChange={e => pickMic(e.target.value)} disabled={live} className={`${sel} max-w-[210px]`}>
            <option value="">Default</option>
            {mics.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Microphone ${i + 1}`}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1.5" title="Use headphones, or the speaker sound gets into your mic"><input type="checkbox" checked={playSound} onChange={e => setPlaySound(e.target.checked)} /> <Headphones className="w-3.5 h-3.5" /> Hear the Reel while recording</label>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <button onClick={open} disabled={live || !!busy} className="flex items-center gap-1.5 rounded-md bg-fuchsia-600 hover:bg-fuchsia-700 disabled:opacity-50 px-3 py-1.5 font-semibold text-white">
          <Mic className="w-3.5 h-3.5" /> {rec ? 'Record again' : 'Record'}
        </button>
        {rec && !busy && (
          <>
            <span className="text-emerald-300">Recorded {rec.seconds.toFixed(1)} s{rec.hasCam ? ' with webcam' : ''}{rec.holds.length ? ` · ${rec.holds.length} hold${rec.holds.length > 1 ? 's' : ''} (Reel +${rec.holds.reduce((a, h) => a + h.dur, 0).toFixed(1)} s)` : ''}</span>
            <audio src={rec.url} controls className="h-7" />
          </>
        )}
      </div>
      {rec && (
        <div className="space-y-2 rounded-md border border-slate-800 bg-slate-950/50 p-2 text-xs text-slate-300">
          <label className="flex items-center gap-2" title="Removes fan / traffic / room noise from your recording">Clean my voice
            <select value={clean} onChange={e => setClean(e.target.value as typeof clean)} className="rounded-md bg-slate-950 border border-slate-700 px-2 py-1 text-xs">
              <option value="strong">Strong (AI noise removal)</option>
              <option value="light">Light</option>
              <option value="off">Off</option>
            </select>
          </label>
          <label className="flex items-center gap-2">Your voice <input type="range" min={0.4} max={2} step={0.1} value={voiceVolume} onChange={e => setVoiceVolume(Number(e.target.value))} /> {Math.round(voiceVolume * 100)}%</label>
          <label className="flex items-center gap-2">Music / trailer sound <input type="range" min={0} max={1.2} step={0.05} value={bgVolume} onChange={e => setBgVolume(Number(e.target.value))} /> {Math.round(bgVolume * 100)}% <span className="text-slate-500">(also dips automatically when you talk)</span></label>
          <button onClick={make} disabled={!!busy} className="flex items-center gap-1.5 rounded-md bg-pink-600 hover:bg-pink-700 disabled:opacity-50 px-3 py-1.5 font-semibold text-white">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />} {busy || 'Make Reel with my voice'}
          </button>
        </div>
      )}
      {err && <p className="text-xs text-amber-400">{err}</p>}

      {live && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[120] flex flex-col items-center justify-center gap-3 bg-black/90 p-4">
          <div className="relative overflow-hidden rounded-xl border border-slate-700 bg-black" style={{ width: (RW * STAGE_H) / RH, height: STAGE_H }}>
            <video ref={reelEl} src={base.url} muted={!playSound} playsInline className="absolute inset-0 h-full w-full object-cover" />
            {liveCam ? (
              <video ref={attachCam} muted playsInline autoPlay
                className={`absolute object-cover ${shape === 'circle' && phase !== 'intro' ? 'rounded-full' : ''} ${phase === 'intro' ? '' : 'border-4 border-white/90'}`}
                style={phase === 'intro' || (phase !== 'reel' && intro > 0)
                  ? { inset: 0, width: '100%', height: '100%', transform: mirror ? 'scaleX(-1)' : undefined }
                  : { left: b.x * k, top: b.y * k, width: b.w * k, height: b.h * k, transform: mirror ? 'scaleX(-1)' : undefined }} />
            ) : null}
            {phase === 'ready' && <div className="absolute inset-x-0 bottom-6 text-center text-sm text-white/90">{intro > 0 ? `First ${intro} s: talk to the camera. Then the Reel plays — keep talking.` : 'The Reel will play — talk over it.'}</div>}
            {phase === 'countdown' && <div className="absolute inset-0 flex items-center justify-center bg-black/40 text-8xl font-black text-white">{count}</div>}
            {phase === 'intro' && <div className="absolute left-4 top-4 rounded-full bg-red-600 px-3 py-1 text-sm font-bold text-white">● INTRO {count}s</div>}
            {phase === 'reel' && <div className="absolute left-4 top-4 rounded-full bg-red-600 px-3 py-1 text-sm font-bold text-white">● REC</div>}
            {phase === 'reel' && holding && (
              <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-1 bg-gradient-to-t from-black/80 to-transparent pb-5 pt-10 text-white">
                <div className="rounded-full bg-amber-500 px-4 py-1 text-sm font-black text-black">⏸ HOLDING · {holdSecs.toFixed(1)} s</div>
                <div className="text-xs text-white/85">Keep talking — this slide stays on screen. Space / Continue when done.</div>
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            {phase === 'ready' && <button onClick={start} className="flex items-center gap-1.5 rounded-full bg-red-600 hover:bg-red-700 px-5 py-2 font-semibold text-white"><Play className="w-4 h-4" /> Start recording</button>}
            {phase === 'reel' && (
              <button onClick={toggleHold} title="Space bar"
                className={`flex items-center gap-1.5 rounded-full px-5 py-2 font-semibold ${holding ? 'bg-emerald-500 text-black' : 'bg-amber-500 text-black hover:bg-amber-400'}`}>
                {holding ? <><Play className="w-4 h-4" /> Continue</> : <><Pause className="w-4 h-4" /> Hold &amp; talk</>}
              </button>
            )}
            {(phase === 'intro' || phase === 'reel') && <button onClick={finish} className="flex items-center gap-1.5 rounded-full bg-slate-200 px-5 py-2 font-semibold text-slate-900"><Square className="w-4 h-4" /> Stop</button>}
            {phase !== 'reel' && phase !== 'intro' && <button onClick={close} className="flex items-center gap-1.5 rounded-full bg-slate-800 px-4 py-2 text-slate-200"><X className="w-4 h-4" /> Cancel</button>}
            {(phase === 'intro' || phase === 'reel') && <button onClick={() => { discard.current = true; clearTimers(); close(); }} className="flex items-center gap-1.5 rounded-full bg-slate-800 px-4 py-2 text-slate-200"><RotateCcw className="w-4 h-4" /> Discard</button>}
          </div>
          {playSound && <p className="text-xs text-amber-300">Wear headphones — otherwise the Reel’s sound is recorded through your mic.</p>}
        </div>,
        document.body,
      )}
    </section>
  );
}
