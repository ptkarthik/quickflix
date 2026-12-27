'use client';
import React, { useEffect, useRef, useState } from 'react';
import { Circle, Loader2, Maximize2, RefreshCw, Square } from 'lucide-react';
import { call } from '@/lib/library';

interface Status { rec: boolean; secs: number; side: 'user' | 'environment'; msg: string; q?: string; size?: string; sending: boolean }

/** What the phone's camera sees, live on this screen, with record and stop. Shows nothing until a phone opens its camera page. */
export function PhoneLive({ onLive, away: covered = false }: { /** a recording plays in its place; the line to the phone stays */ away?: boolean; /** a phone camera came on or went off */ onLive: (on: boolean) => void }) {
  const [phone, setPhone] = useState(false);
  const [state, setState] = useState<'joining' | 'live' | 'lost' | 'elsewhere'>('joining');
  const [st, setSt] = useState<Status | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const chan = useRef<RTCDataChannel | null>(null);
  /** “Watch here”: take the picture from another open window */
  const take = useRef(false);
  const tell = useRef(onLive);
  useEffect(() => { tell.current = onLive; });

  useEffect(() => {
    let stop = false, pc: RTCPeerConnection | null = null, had = '', on = false, viewer = crypto.randomUUID(), since = 0, seen = 0, seenAt = 0;
    let t: ReturnType<typeof setTimeout>, away = false;
    const screen = crypto.randomUUID();
    const post = (b: object) => call<{ phone: string | null; offer: string | null; elsewhere?: boolean }>('/phone-inbox/live', { body: { viewer, screen, ...b } });
    const hangUp = () => { pc?.close(); pc = null; had = ''; chan.current = null; };
    const join = async (offer: string) => {
      hangUp();
      had = offer;
      since = Date.now();
      const p = pc = new RTCPeerConnection();
      p.ontrack = e => { try { (e.receiver as RTCRtpReceiver & { jitterBufferTarget?: number }).jitterBufferTarget = 0; } catch { /* the browser's own delay */ } if (video.current) video.current.srcObject = e.streams[0]; };
      p.ondatachannel = e => { chan.current = e.channel; e.channel.onmessage = m => { try { setSt(JSON.parse(m.data as string) as Status); } catch { /* not ours */ } }; };
      p.onconnectionstatechange = () => { if (p !== pc) return; if (p.connectionState === 'connected') setState('live'); else if (['failed', 'disconnected'].includes(p.connectionState)) { setState('lost'); since = Math.min(since, Date.now() - 8000); } };
      await p.setRemoteDescription({ type: 'offer', sdp: offer });
      await p.setLocalDescription(await p.createAnswer());
      await new Promise<void>(r => { if (p.iceGatheringState === 'complete') return r(); p.onicegatheringstatechange = () => { if (p.iceGatheringState === 'complete') r(); }; p.onicecandidate = e => { if (e.candidate) setTimeout(r, 250); }; setTimeout(r, 2000); });
      await post({ answer: p.localDescription!.sdp });
    };
    const tick = async () => {
      try {
        // it didn't connect, or the phone was away: ask for a new line
        if (pc && pc.connectionState !== 'connected' && Date.now() - since > 12000) { hangUp(); viewer = crypto.randomUUID(); }
        // connected but the picture stands still: a new line (the recording on the phone isn't touched)
        const got = video.current?.getVideoPlaybackQuality().totalVideoFrames || 0;
        if (pc?.connectionState !== 'connected' || got !== seen || document.hidden) { seen = got; seenAt = Date.now(); }
        else if (Date.now() - seenAt > 3000) { seenAt = Date.now(); hangUp(); viewer = crypto.randomUUID(); setState('lost'); }
        const a = await post(take.current ? { take: true } : {});
        take.current = false;
        if (stop) return;
        if (!!a.elsewhere !== away) { away = !!a.elsewhere; if (away) { hangUp(); setSt(null); setState('elsewhere'); } else { viewer = crypto.randomUUID(); setState('joining'); } }
        if (!!a.phone !== on) { on = !!a.phone; setPhone(on); tell.current(on); if (!on) { hangUp(); setSt(null); setState('joining'); } }
        if (a.offer && a.offer !== had) await join(a.offer);
      } catch { /* the app is restarting: tried again */ }
      if (!stop) t = setTimeout(tick, pc?.connectionState === 'connected' ? 1500 : 500);
    };
    void tick();
    return () => { stop = true; clearTimeout(t); hangUp(); void post({ bye: true }).catch(() => null); };
  }, []);

  const send = (x: string) => { if (chan.current?.readyState === 'open') chan.current.send(x); };
  const live = state === 'live';
  return (
    <div hidden={!phone || covered} aria-label="Live from the phone" role="group" className="space-y-2">
      <div className="relative flex h-[56vh] items-center justify-center overflow-hidden rounded-lg bg-black">
        <video ref={video} autoPlay playsInline muted className={`h-full w-full object-contain ${st?.side === 'user' ? '-scale-x-100' : ''}`} />
        {state === 'elsewhere' && <div className="absolute space-y-3 text-center text-sm text-slate-200"><p>The phone’s picture is showing in another window of this app.</p><button onClick={() => { take.current = true; }} className="rounded-lg bg-pink-600 px-4 py-2 font-semibold text-white hover:bg-pink-500">Watch here</button></div>}
        {!live && state !== 'elsewhere' && <p className="absolute flex items-center gap-2 rounded-full bg-black/70 px-4 py-2 text-xs text-slate-200"><Loader2 className="h-4 w-4 animate-spin" /> {state === 'lost' ? 'The picture stopped. Connecting again…' : 'The phone’s camera is on. Connecting…'}</p>}
        {st?.rec && <span className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-red-600 px-3 py-1 text-xs font-bold text-white"><Circle className="h-2.5 w-2.5 fill-current" /> {Math.floor(st.secs / 60)}:{String(st.secs % 60).padStart(2, '0')}</span>}
        <button onClick={() => void video.current?.requestFullscreen().catch(() => null)} disabled={!live} aria-label="Full screen" title="Full screen" className="absolute right-2 top-2 rounded-md bg-black/60 p-2 text-white hover:bg-black disabled:opacity-40"><Maximize2 className="h-4 w-4" /></button>
      </div>
      <div className="flex items-center justify-center gap-2">
        <button onClick={() => send('rec')} disabled={!live} className={`flex items-center gap-2 rounded-lg px-5 py-2 font-semibold text-white disabled:opacity-40 ${st?.rec ? 'bg-slate-700 hover:bg-slate-600' : 'bg-red-600 hover:bg-red-500'}`}>{st?.rec ? <><Square className="h-4 w-4 fill-current" /> Stop</> : <><Circle className="h-4 w-4 fill-current" /> Record</>}</button>
        <button onClick={() => send('flip')} disabled={!live || !!st?.rec} title="Front or back camera" className="flex items-center gap-2 rounded-lg bg-slate-800 px-4 py-2 font-semibold text-white hover:bg-slate-700 disabled:opacity-40"><RefreshCw className="h-4 w-4" /> Flip</button>
        <select value={st?.q || 'best'} onChange={e => send(`q:${e.target.value}`)} disabled={!live || !!st?.rec} aria-label="Recording quality" title="Recording quality" className="rounded-lg border-0 bg-slate-800 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40">
          <option value="best">Best, up to 4K</option><option value="2k">2K</option><option value="full">Full HD</option>
        </select>
      </div>
      {st?.size && <p className="text-center text-xs text-slate-400">Records in <b className="text-slate-200">{st.size}</b>{st.q === 'best' && !/4K/.test(st.size) ? `, the most this phone gives here${st.side === 'user' ? '. The back camera may give more: press Flip.' : '.'}` : '.'} The picture above is a smaller live copy.</p>}
      {st?.msg && <p className="text-center text-xs text-slate-300">{st.msg}</p>}
    </div>
  );
}
