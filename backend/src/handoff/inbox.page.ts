/** The page your phone opens: record a video with the phone's camera (or pick one) → it uploads to the laptop over Wi-Fi. */
export function inboxPage(): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0b0b10"><meta name="mobile-web-app-capable" content="yes">
<title>CineAI Studio — send video</title>
<style>
  body{margin:0;font:16px/1.4 system-ui,sans-serif;background:#0b0b10;color:#eee;padding:20px 16px 40px}
  h1{font-size:20px;margin:0 0 4px} p{color:#9aa;margin:6px 0 16px;font-size:14px}
  label.btn{display:flex;align-items:center;justify-content:center;gap:10px;border-radius:14px;padding:20px;font-weight:700;font-size:18px;margin:12px 0;cursor:pointer}
  .rec{background:#db2777;color:#fff}.pick{background:#1e293b;color:#e2e8f0;border:1px solid #334155}
  input[type=file]{display:none}
  .item{background:#111827;border:1px solid #1f2937;border-radius:12px;padding:12px;margin:10px 0;font-size:14px}
  .bar{height:8px;background:#1f2937;border-radius:8px;overflow:hidden;margin-top:8px}.bar i{display:block;height:100%;width:0;background:#22c55e;transition:width .2s}
  .ok{color:#4ade80}.bad{color:#fbbf24} small{color:#64748b}
</style></head><body>
<h1>📲 Send a video to CineAI Studio</h1>
<p>Record with your phone camera or pick a video — it appears in the editor on your laptop in a few seconds. Keep this page open while it uploads. Tip: add this page to your home screen.</p>
<label class="btn rec">🎥 Record a video<input id="rec" type="file" accept="video/*" capture="user"></label>
<label class="btn pick">🖼️ Choose from gallery<input id="pick" type="file" accept="video/*" multiple></label>
<div id="list"></div>
<small>Stays on your Wi-Fi — nothing goes to the internet. Videos are deleted from the laptop after 48 hours.</small>
<script>
  const list = document.getElementById('list');
  function send(file) {
    const el = document.createElement('div'); el.className = 'item';
    const mb = (file.size / 1e6).toFixed(0);
    el.innerHTML = '<b></b> · ' + mb + ' MB<div class="st">Starting…</div><div class="bar"><i></i></div>';
    el.querySelector('b').textContent = file.name || 'video';
    list.prepend(el);
    const st = el.querySelector('.st'), bar = el.querySelector('i');
    const fd = new FormData(); fd.append('video', file, file.name || 'video.mp4');
    const x = new XMLHttpRequest(); x.open('POST', 'upload');
    x.upload.onprogress = e => { if (e.lengthComputable) { const p = Math.round(e.loaded / e.total * 100); bar.style.width = p + '%'; st.textContent = 'Uploading ' + p + ' %'; } };
    x.onload = () => { if (x.status < 300) { bar.style.width = '100%'; st.innerHTML = '<span class="ok">✓ Sent — open the editor on your laptop</span>'; } else { st.innerHTML = '<span class="bad">Failed (' + x.status + ') — try again</span>'; } };
    x.onerror = () => { st.innerHTML = '<span class="bad">Connection lost — is the laptop on and on the same Wi-Fi? Try again.</span>'; };
    x.send(fd);
  }
  for (const id of ['rec', 'pick']) document.getElementById(id).addEventListener('change', e => { for (const f of e.target.files) send(f); e.target.value = ''; });
</script>
</body></html>`;
}
