/** The page your phone opens: record a video with the phone's camera (or pick one) → it uploads to the laptop over Wi-Fi. */
export function inboxPage(cameraPort: number | null = null): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0b0b10"><meta name="mobile-web-app-capable" content="yes">
<title>CineAI Studio — send files</title>
<style>
  body{margin:0;font:16px/1.4 system-ui,sans-serif;background:#0b0b10;color:#eee;padding:20px 16px 40px}
  h1{font-size:20px;margin:0 0 4px} p{color:#9aa;margin:6px 0 16px;font-size:14px}
  label.btn{display:flex;align-items:center;justify-content:center;gap:10px;border-radius:14px;padding:20px;font-weight:700;font-size:18px;margin:12px 0;cursor:pointer}
  .rec{background:#db2777;color:#fff}.pick{background:#1e293b;color:#e2e8f0;border:1px solid #334155}
  a.btn{display:block;text-align:center;border-radius:14px;padding:20px;font-weight:700;font-size:18px;margin:12px 0;text-decoration:none} .tip{margin:-4px 4px 14px;font-size:13px}
  input[type=file]{display:none}
  .item{background:#111827;border:1px solid #1f2937;border-radius:12px;padding:12px;margin:10px 0;font-size:14px}
  .bar{height:8px;background:#1f2937;border-radius:8px;overflow:hidden;margin-top:8px}.bar i{display:block;height:100%;width:0;background:#22c55e;transition:width .2s}
  .ok{color:#4ade80}.bad{color:#fbbf24} small{color:#64748b}
</style></head><body>
<h1>📲 Send to CineAI Studio</h1>
<p>Record or pick a video, or send sounds, GIFs, pictures and ZIP files — they appear on your laptop in a few seconds. Keep this page open while it uploads. Tip: add this page to your home screen.</p>
${cameraPort ? `<a class="btn rec" id="live" href="camera">🎥 Record, seen on the computer</a>
<p class="tip">You see yourself on the computer’s screen while you record. <span id="warn">The first time, the phone warns “Your connection is not private”: that’s because this page comes from your own computer. Tap <b>Advanced</b>, then <b>Proceed</b>.</span></p>` : ''}
<label class="btn ${cameraPort ? 'pick' : 'rec'}">📷 Record with the camera app<input id="rec" type="file" accept="video/*" capture="user"></label>
<label class="btn pick">🖼️ Choose videos<input id="pick" type="file" accept="video/*" multiple></label>
<label class="btn pick">🎵 Sounds, GIFs, pictures, ZIPs<input id="any" type="file" multiple></label>
<div id="list"></div>
<small>Stays on your Wi-Fi — nothing goes to the internet. These copies are deleted from the laptop after 48 hours.</small>
<script>
  const live = document.getElementById('live');
  if (live && location.protocol === 'http:') live.href = 'https://' + location.hostname + ':${cameraPort}' + location.pathname + 'camera'; else if (live) document.getElementById('warn').remove();
  const list = document.getElementById('list');
  function send(file) {
    const el = document.createElement('div'); el.className = 'item';
    const mb = (file.size / 1e6).toFixed(file.size < 1e7 ? 1 : 0);
    el.innerHTML = '<b></b> · ' + mb + ' MB<div class="st">Starting…</div><div class="bar"><i></i></div>';
    el.querySelector('b').textContent = file.name || 'video';
    list.prepend(el);
    const st = el.querySelector('.st'), bar = el.querySelector('i');
    const fd = new FormData(); fd.append('video', file, file.name || 'video.mp4');
    const x = new XMLHttpRequest(); x.open('POST', 'upload');
    x.upload.onprogress = e => { if (e.lengthComputable) { const p = Math.round(e.loaded / e.total * 100); bar.style.width = p + '%'; st.textContent = 'Uploading ' + p + ' %'; } };
    x.onload = () => { if (x.status < 300) { bar.style.width = '100%'; st.innerHTML = '<span class="ok">✓ Sent — it’s on your laptop now</span>'; } else { let m = ''; try { m = JSON.parse(x.responseText).message; } catch (e) {} st.innerHTML = '<span class="bad"></span>'; st.firstChild.textContent = m || 'Failed (' + x.status + ') — try again'; } };
    x.onerror = () => { st.innerHTML = '<span class="bad">Connection lost — is the laptop on and on the same Wi-Fi? Try again.</span>'; };
    x.send(fd);
  }
  for (const id of ['rec', 'pick', 'any']) document.getElementById(id).addEventListener('change', e => { for (const f of e.target.files) send(f); e.target.value = ''; });
</script>
</body></html>`;
}
