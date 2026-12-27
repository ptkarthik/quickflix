/** The recorder on your phone: its camera shows here and, at the same time, on the computer's screen. */
export function cameraPage(): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,user-scalable=no">
<meta name="theme-color" content="#000000"><title>CineAI Studio — camera</title>
<style>
  *{box-sizing:border-box} body{margin:0;font:15px/1.4 system-ui,sans-serif;background:#000;color:#fff;height:100dvh;overflow:hidden}
  video{position:fixed;inset:0;width:100%;height:100%;object-fit:contain;background:#000} video.me{transform:scaleX(-1)}
  .top{position:fixed;top:0;left:0;right:0;display:flex;gap:8px;align-items:center;padding:12px;background:linear-gradient(#000a,#0000)}
  .pill{border-radius:99px;background:#0009;padding:6px 12px;font-size:13px} .on{color:#4ade80} #time{color:#fff;background:#dc2626;font-weight:700;margin-left:auto}
  .bot{position:fixed;bottom:0;left:0;right:0;padding:14px 16px calc(20px + env(safe-area-inset-bottom));background:linear-gradient(#0000,#000c);text-align:center}
  .row{display:flex;align-items:center;justify-content:space-between;max-width:420px;margin:auto}
  button,a.b{font:inherit;color:#fff;background:#1e293bcc;border:0;border-radius:12px;padding:12px 14px;min-width:86px;text-decoration:none;text-align:center} button:disabled{opacity:.35}
  #go{width:78px;height:78px;min-width:0;border-radius:50%;background:#dc2626;border:5px solid #fff;padding:0} #go.stop{background:#111}#go.stop::after{content:"";display:block;width:26px;height:26px;border-radius:5px;background:#dc2626;margin:auto}
  #msg{min-height:22px;margin:0 0 10px;font-size:14px} #start{position:fixed;inset:0;background:#0b0b10;display:flex;flex-direction:column;justify-content:center;gap:14px;padding:24px;text-align:center} #start button{background:#db2777;font-weight:700;font-size:18px;padding:18px} [hidden]{display:none!important}
</style></head><body>
<video id="v" autoplay playsinline muted></video>
<div class="top"><span class="pill" id="seen">○ Not on the computer yet</span><button class="pill" id="qual" style="min-width:0;padding:6px 12px">Quality</button><span class="pill" id="time" hidden>0:00</span></div>
<div class="bot"><p id="msg"></p><div class="row"><a class="b" id="back" href="./">← Files</a><button id="go" aria-label="Record"></button><button id="flip">🔄 Flip</button></div></div>
<div id="start"><b style="font-size:20px">🎥 Record, seen on the computer</b><span id="why">Allow the camera and the microphone when the phone asks. The picture stays on your Wi-Fi.</span><button id="open">Open the camera</button><a class="b" href="./">← Back</a></div>
<script>
  const $ = id => document.getElementById(id), v = $('v'), me = Math.random().toString(36).slice(2) + Date.now().toString(36);
  let cam = null, side = 'user', rec = null, parts = [], t0 = 0, pc = null, chan = null, watching = null, answered = false, live = false, lock = null, busy = false, sending = 0, failed = null;
  // quality: the most the camera gives, up to 4K; one step down when the phone can't record that
  const Q = { best: ['Best (up to 4K)', 3840, 2160], '2k': ['2K', 2560, 1440], full: ['Full HD', 1920, 1080] }, KEY = 'cam.quality';
  let qual = 'best'; try { qual = Q[localStorage.getItem(KEY)] ? localStorage.getItem(KEY) : 'best'; } catch (e) {}
  const size = () => { const s = cam ? cam.getVideoTracks()[0].getSettings() : {}; return { short: Math.min(s.width || 1080, s.height || 1080), long: Math.max(s.width || 1920, s.height || 1920) }; };
  const nameOf = () => { const n = size().short; return n >= 2100 ? '4K' : n >= 1400 ? '2K' : n >= 1050 ? 'Full HD' : n + 'p'; };
  const rate = () => { const n = size().short; return n >= 2100 ? 45e6 : n >= 1400 ? 26e6 : n >= 1050 ? 16e6 : 8e6; };
  const kinds = () => { const n = size().short, l = n >= 2100 ? '33' : n >= 1400 ? '32' : '28'; return ['video/mp4;codecs=avc1.6400' + l + ',mp4a.40.2', 'video/mp4', 'video/webm;codecs=h264,opus', 'video/webm']; };
  const kind = () => kinds().find(t => MediaRecorder.isTypeSupported(t)) || '';
  async function canRecord() {
    try { const s = size(), r = await navigator.mediaCapabilities.encodingInfo({ type: 'record', video: { contentType: kind().replace(/,mp4a.*|,opus/, ''), width: s.long, height: s.short, bitrate: rate(), framerate: 30 } }); return r.supported; } catch (e) { return true; }
  }
  const lower = () => (qual === 'best' ? '2k' : 'full');
  async function quality(q) { if (!Q[q] || recording() || busy) return; busy = true; qual = q; try { localStorage.setItem(KEY, q); } catch (e) {} say(''); await open(side); busy = false; }
  const say = (t, bad) => { $('msg').textContent = t || ''; $('msg').style.color = bad ? '#fbbf24' : '#fff'; };
  const recording = () => !!rec && rec.state !== 'inactive';
  const secs = () => Math.floor((Date.now() - t0) / 1000);
  const tell = () => { if (chan && chan.readyState === 'open') chan.send(JSON.stringify({ rec: recording(), secs: recording() ? secs() : 0, side, q: qual, size: cam ? nameOf() : '', msg: $('msg').textContent, sending: sending > 0 })); };

  async function open(which) {
    if (!navigator.mediaDevices) { $('start').hidden = false; $('why').textContent = 'This browser gives no camera here. Go back and use “Record with the camera app”.'; return false; }
    if (cam) cam.getTracks().forEach(t => t.stop());
    try {
      cam = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: which }, width: { ideal: Q[qual][1] }, height: { ideal: Q[qual][2] }, frameRate: { ideal: 30 }, resizeMode: 'none' }, audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      cam = null; $('start').hidden = false;
      $('why').textContent = e.name === 'NotAllowedError' ? 'The camera is blocked. Allow the camera and the microphone for this page in the browser’s site settings, then try again.' : 'The camera didn’t open. Close other apps that use it, then try again.';
      return false;
    }
    side = which; v.srcObject = cam; v.className = side === 'user' ? 'me' : ''; $('start').hidden = true;
    if (qual !== 'full' && size().short > 1100 && !(await canRecord())) { qual = lower(); return open(which); }
    $('qual').textContent = nameOf() + ' ▾';
    try { lock = await navigator.wakeLock.request('screen'); } catch (e) {}
    if (pc) for (const s of pc.getSenders()) if (s.track && s.track.kind === 'video') s.replaceTrack(cam.getVideoTracks()[0]).then(tune).catch(() => {});
    tell();
    return true;
  }

  const seen = on => { live = on; $('seen').textContent = on ? '● Seen on the computer' : '○ Not on the computer yet'; $('seen').className = 'pill' + (on ? ' on' : ''); };
  // the live picture: straight to the computer's browser, smaller than the recording so the phone keeps up
  async function call(who) {
    if (pc) pc.close();
    watching = who; answered = false; seen(false);
    const p = pc = new RTCPeerConnection();
    chan = p.createDataChannel('ctl');
    chan.onopen = tell;
    // the window on the computer was closed
    chan.onclose = () => { if (p === pc) { seen(false); watching = null; } };
    chan.onmessage = e => { if (e.data === 'rec') go(); else if (e.data === 'flip') flip(); else if (e.data.slice(0, 2) === 'q:') quality(e.data.slice(2)); };
    const s = p.addTrack(cam.getVideoTracks()[0], cam);
    // the recorder has the phone's video chip; the live copy uses the light codec that doesn't need it
    try { const c = RTCRtpSender.getCapabilities('video').codecs, vp8 = c.filter(x => /vp8/i.test(x.mimeType)); if (vp8.length) p.getTransceivers()[0].setCodecPreferences([...vp8, ...c.filter(x => !/vp8/i.test(x.mimeType))]); } catch (e) {}
    p.onconnectionstatechange = () => {
      if (p !== pc) return;
      seen(p.connectionState === 'connected');
      if (p.connectionState === 'failed') watching = null;
    };
    await p.setLocalDescription(await p.createOffer());
    await new Promise(r => { if (p.iceGatheringState === 'complete') return r(); p.onicegatheringstatechange = () => p.iceGatheringState === 'complete' && r(); p.onicecandidate = e => { if (e.candidate) setTimeout(r, 250); }; setTimeout(r, 2000); });
    await tune();
    return p.localDescription.sdp;
  }
  // a small, steady picture: smooth matters more than sharp, and the recording always comes first
  async function tune() {
    const s = pc && pc.getSenders().find(x => x.track && x.track.kind === 'video');
    if (!s) return;
    try {
      const q = s.getParameters(), e = q.encodings && q.encodings[0];
      if (!e) return;
      const t = s.track.getSettings(), short = Math.min(t.width || 1080, t.height || 1080);
      e.scaleResolutionDownBy = Math.max(1, short / (recording() ? 360 : 540)); e.maxBitrate = recording() ? 900000 : 1800000; e.maxFramerate = 24; e.networkPriority = 'high';
      q.degradationPreference = 'maintain-framerate';
      await s.setParameters(q);
    } catch (e) {}
  }
  async function post(b) { const r = await fetch('live', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: me, ...b }) }); if (!r.ok) throw new Error(r.status); return r.json(); }
  async function meet() {
    try {
      if (cam) {
        let a = await post({});
        if (a.viewer && a.viewer !== watching) a = await post({ offer: await call(a.viewer), for: a.viewer });
        if (a.answer && !answered && pc && pc.signalingState === 'have-local-offer') { answered = true; await pc.setRemoteDescription({ type: 'answer', sdp: a.answer }); }
      }
    } catch (e) { /* the computer is busy or away: tried again */ }
    setTimeout(meet, live ? 1500 : 400);
  }

  async function flip() { if (recording() || busy) return; busy = true; await open(side === 'user' ? 'environment' : 'user'); busy = false; }
  function go() {
    if (!cam) return;
    if (recording()) { rec.stop(); return; }
    const type = kind();
    parts = [];
    try { rec = new MediaRecorder(cam, { mimeType: type, videoBitsPerSecond: rate(), audioBitsPerSecond: 192000 }); } catch (e) { say('This browser can’t record. Go back and use the camera app.', 1); tell(); return; }
    rec.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
    let broke = false;
    rec.onerror = () => { broke = true; };
    rec.onstop = () => {
      const kind = (rec.mimeType || type).split(';')[0] || 'video/mp4', d = new Date(), z = n => String(n).padStart(2, '0');
      const file = new File(parts, 'Phone ' + d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + ' ' + z(d.getHours()) + '.' + z(d.getMinutes()) + '.' + z(d.getSeconds()) + (kind.includes('webm') ? '.webm' : '.mp4'), { type: kind });
      parts = []; show(); tune(); if (file.size) send(file); else say('Nothing was recorded. Try again.', 1);
      // the phone gave up at this quality: the next one is a step lower
      if ((broke || !file.size) && qual !== 'full') { const was = nameOf(); quality(lower()).then(() => { if (!sending) say(was + ' didn’t work on this phone, now it’s ' + nameOf() + '. Record again.', 1); tell(); }); }
    };
    t0 = Date.now(); try { rec.start(1000); } catch (e) { rec = null; if (qual !== 'full') quality(lower()); say('That quality didn’t start. Try again.', 1); tell(); return; } say(''); show(); tune();
  }
  function show() { const r = recording(); $('go').className = r ? 'stop' : ''; $('go').setAttribute('aria-label', r ? 'Stop' : 'Record'); $('time').hidden = !r; $('flip').disabled = r; $('qual').disabled = r; $('back').style.visibility = r ? 'hidden' : ''; if (r) { const s = secs(); $('time').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); } tell(); }
  setInterval(() => { if (recording()) show(); }, 500);
  function send(file) {
    sending++; failed = null;
    const fd = new FormData(); fd.append('video', file, file.name);
    const x = new XMLHttpRequest(); x.open('POST', 'upload');
    let last = -1;
    x.upload.onprogress = e => { if (!e.lengthComputable) return; const p = Math.round(e.loaded / e.total * 100); if (p !== last) { last = p; say('Sending to the computer… ' + p + ' %'); tell(); } };
    const bad = () => { sending--; failed = file; say('Not sent. Tap here to try again.', 1); tell(); };
    x.onload = () => { if (x.status < 300) { sending--; say('✓ Sent. It’s on your computer now.'); tell(); } else bad(); };
    x.onerror = bad; x.send(fd);
  }
  $('msg').onclick = () => { if (failed) send(failed); };
  $('open').onclick = () => open(side); $('go').onclick = go; $('flip').onclick = flip;
  $('qual').onclick = () => quality(qual === 'best' ? '2k' : qual === '2k' ? 'full' : 'best');
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) { if (recording()) rec.stop(); return; }
    // the phone switches the camera off while another app is in front
    if (cam && cam.getVideoTracks()[0].readyState === 'ended') await open(side); else if (cam) try { lock = await navigator.wakeLock.request('screen'); } catch (e) {}
  });
  addEventListener('beforeunload', e => { if (recording() || sending || failed) { e.preventDefault(); e.returnValue = ''; } });
  addEventListener('pagehide', () => navigator.sendBeacon('live', new Blob([JSON.stringify({ phone: me, bye: true })], { type: 'application/json' })));
  meet();
</script></body></html>`;
}
