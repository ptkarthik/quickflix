import { coverCards, formatsPage } from './formats.page';
import type { HandoffMeta } from './handoff.service';

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** The page your phone opens (plain HTML, no app needed): share to Instagram, or save the pictures + copy the caption. */
export function handoffPage(m: HandoffMeta): string {
  if (m.kind === 'pack') return packPage(m);
  if (m.kind === 'formats') return formatsPage(m);
  const video = m.kind === 'video';
  const n = m.files.length;
  // YouTube: its own steps, title and description copied separately
  const yt = (m.target || '').startsWith('youtube');
  const app = yt ? 'YouTube' : 'Instagram';
  const what = m.target === 'youtube-short' ? 'Short' : m.target === 'youtube-video' ? 'video' : m.target === 'instagram-story' ? 'Story' : video ? 'Reel' : 'post';
  const ytTitle = m.ytTitle ?? (yt ? m.caption.split('\n')[0] : '');
  const ytDesc = m.ytDescription ?? (yt ? m.caption.split('\n').slice(2).join('\n') : '');
  const data = JSON.stringify({ token: m.token, files: m.files, caption: yt ? ytTitle : m.caption, desc: ytDesc, video }).replace(/</g, '\\u003c');
  const notes = (m.notes || []).length ? `<div class="card"><b>Before you post — rules check</b><ul style="margin:6px 0;padding-left:18px">${(m.notes || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '';
  const items = m.files.map((f, i) => video
    ? `<video src="f/${encodeURIComponent(f.name)}" controls playsinline preload="metadata"></video>`
    : `<figure><span>${i + 1}</span><img src="f/${encodeURIComponent(f.name)}" alt="Slide ${i + 1}" loading="lazy"></figure>`).join('');
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex">
<title>${esc(m.title || 'Your post')} · Send to ${app}</title>
<style>
:root{color-scheme:dark;--bg:#0b0b10;--card:#16161f;--line:#2a2a38;--text:#f2f2f7;--muted:#9a9aae;--pink:#e1306c;--amber:#f5b301;--green:#22c55e}
[hidden]{display:none!important}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:15px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:16px 16px 40px}
h1{font-size:19px;margin:4px 0 2px}p{margin:6px 0}.muted{color:var(--muted);font-size:13px}
.btn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;border:0;border-radius:12px;padding:14px;font-weight:700;font-size:16px;color:#fff;margin:10px 0;text-decoration:none;cursor:pointer}
.ig{background:linear-gradient(45deg,#f9ce34,#ee2a7b,#6228d7)}.save{background:#4f46e5}.copy{background:#059669}.ghost{background:var(--card);border:1px solid var(--line);color:var(--text);font-weight:600}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:12px 0}
figure{position:relative;margin:0}figure img{width:100%;aspect-ratio:4/5;object-fit:cover;border-radius:8px;display:block;-webkit-touch-callout:default}
figure span{position:absolute;top:4px;left:4px;background:rgba(0,0,0,.75);border-radius:6px;padding:0 6px;font-size:12px;font-weight:700}
video{width:100%;max-height:70vh;border-radius:12px;background:#000;margin:12px 0}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px;margin:12px 0}
ol{margin:6px 0;padding-left:20px}li{margin:4px 0}
textarea{width:100%;min-height:120px;background:#0f0f16;color:var(--text);border:1px solid var(--line);border-radius:8px;padding:8px;font:13px/1.4 ui-monospace,monospace}
.ok{color:var(--green);font-weight:600}.warn{color:var(--amber)}
details summary{cursor:pointer;color:var(--muted);font-size:13px}code{background:#0f0f16;padding:1px 5px;border-radius:5px}
</style></head><body>
<h1>${video ? '🎬' : '🖼'} ${esc(m.title || 'Your post')}</h1>
<p class="muted">${video ? `${app} ${what}` : `${n} slide${n === 1 ? '' : 's'}, in order`} · link works until ${esc(new Date(m.expiresAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }))}</p>

<button id="share" class="btn ig" hidden>📲 Share to ${app}</button>
<p id="shareNote" class="muted" hidden>${yt ? 'The title is copied first — pick YouTube in the share menu, then paste it.' : `Caption is copied first — in Instagram choose <b>${m.target === 'instagram-story' ? 'Story' : video ? 'Reels' : 'Feed'}</b>, add 🎵 music, then paste the caption.`}</p>

<div id="fallback" hidden>
  <a id="saveAll" class="btn save">⬇️ Save ${video ? 'the Reel' : `all ${n} pictures`} to this phone</a>
  <p id="iosTip" class="muted" hidden>On iPhone: <b>tap and hold</b> ${video ? 'the video → Save to Photos' : 'each picture below → <b>Save to Photos</b> (1 → ' + n + ' in order)'}. Saving from the button goes to the Files app.</p>
</div>

${coverCards(m)}
${notes}
<button id="copy" class="btn copy">📋 Copy ${yt ? 'title' : 'caption'}</button>
${yt ? '<button id="copyDesc" class="btn copy">📋 Copy description</button>' : ''}
<a class="btn ghost" href="${yt ? 'https://www.youtube.com/' : 'https://www.instagram.com/'}">Open ${app}</a>

${yt ? `<div class="card">
  <b>In YouTube</b>
  <ol>
    <li>Tap <b>+</b> → ${m.target === 'youtube-short' ? '<b>Create a Short</b> → pick the video from your gallery' : '<b>Upload a video</b> → pick it'}.</li>
    <li>Paste the <b>title</b>, then the <b>description</b>.</li>
    <li>Answer <b>Altered content</b> honestly (Yes if it has realistic AI-made faces, voices or scenes) → Upload.</li>
  </ol>
</div>` : `<div class="card">
  <b>In Instagram</b>
  <ol>
    <li>Tap <b>+</b> → <b>${video ? 'Reel' : 'Post'}</b>${video ? '' : ` → tap “Select multiple” and pick the ${n} pictures <b>in order 1 → ${n}</b>`}.</li>
    <li>Tap 🎵 <b>Add music</b> and choose your song (film songs are fine here — Instagram licenses them).</li>
    <li>Next → long-press the caption box → <b>Paste</b> → Share.</li>
  </ol>
</div>`}

${video ? items : `<div class="grid">${items}</div>`}

${yt ? `<div class="card"><b>Title</b><textarea id="cap" readonly style="min-height:60px">${esc(ytTitle)}</textarea></div><div class="card"><b>Description</b><textarea id="desc" readonly>${esc(ytDesc)}</textarea></div>` : `<div class="card"><b>Caption</b><textarea id="cap" readonly>${esc(m.caption)}</textarea></div>`}

<details id="flagHelp" hidden><summary>Want the one-tap “Share to Instagram” button on Android?</summary>
<p class="muted">Your phone hides it on a home-network (http) link. One-time fix in Chrome: open <code>chrome://flags</code>, search <b>“Insecure origins treated as secure”</b>, add <code id="origin"></code>, set it to Enabled and restart Chrome. (When the app is hosted online with https this isn't needed.)</p></details>

<button id="done" class="btn ghost">✅ Posted — delete these files from the computer</button>
<p id="msg" class="muted"></p>

<script>
const D = ${data};
const $ = id => document.getElementById(id);
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const msg = (t, cls) => { $('msg').className = cls || 'muted'; $('msg').textContent = t; };
async function copyCaption() {
  try { await navigator.clipboard.writeText(D.caption); return true; } catch (e) {}
  const t = $('cap'); t.removeAttribute('readonly'); t.focus(); t.select(); t.setSelectionRange(0, 1e6);
  let ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
  t.setAttribute('readonly', ''); t.blur(); return ok;
}
$('copy').onclick = async () => { msg((await copyCaption()) ? 'Copied ✓' : 'Select the text below and copy it.', 'ok'); };
if ($('copyDesc')) $('copyDesc').onclick = async () => {
  let ok = false; try { await navigator.clipboard.writeText(D.desc); ok = true; } catch (e) {}
  if (!ok) { const t = $('desc'); t.removeAttribute('readonly'); t.select(); t.setSelectionRange(0, 1e6); try { ok = document.execCommand('copy'); } catch (e) {} t.setAttribute('readonly', ''); }
  msg(ok ? 'Description copied ✓' : 'Select the description below and copy it.', 'ok');
};
let files = null;
async function loadFiles() {
  if (files) return files;
  files = await Promise.all(D.files.map(async f => new File([await (await fetch('f/' + encodeURIComponent(f.name))).blob()], f.name, { type: f.type })));
  return files;
}
const canShare = !!(navigator.canShare && window.isSecureContext && navigator.canShare({ files: [new File(['x'], D.video ? 'a.mp4' : 'a.jpg', { type: D.video ? 'video/mp4' : 'image/jpeg' })] }));
if (canShare) {
  $('share').hidden = false; $('shareNote').hidden = false;
  loadFiles().catch(() => null);
  $('share').onclick = async () => {
    await copyCaption();
    try { await navigator.share({ files: await loadFiles() }); msg('Sent to the share menu ✓ — pick ' + (${JSON.stringify(app)}) + '.', 'ok'); }
    catch (e) { if (e && e.name !== 'AbortError') msg('Couldn’t share: ' + e.message + ' — use Save instead.', 'warn'); $('fallback').hidden = false; }
  };
} else {
  $('fallback').hidden = false;
  if (isIOS) $('iosTip').hidden = false;
  else { $('flagHelp').hidden = false; $('origin').textContent = location.origin; }
}
$('saveAll').onclick = async e => {
  e.preventDefault();
  for (const f of D.files) {
    const a = document.createElement('a'); a.href = 'f/' + encodeURIComponent(f.name) + '?dl=1'; a.download = f.name;
    document.body.appendChild(a); a.click(); a.remove();
    await new Promise(r => setTimeout(r, 700));
  }
  msg(isIOS ? 'Saved to Files. For Photos, tap and hold each picture → Save to Photos.' : 'Saved ✓ — they’re in your gallery / Downloads, in order.', 'ok');
};
$('done').onclick = async () => {
  if (!confirm('Delete these files from the computer? The link stops working.')) return;
  const r = await fetch(location.pathname.replace(/\\/$/, ''), { method: 'DELETE' });
  msg(r.ok ? 'Deleted ✓' : 'Couldn’t delete (it expires by itself in 24 h).', r.ok ? 'ok' : 'warn');
};
</script>
</body></html>`;
}

const mb = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/** A pack of clips / sounds (e.g. everything cut from one video): play, save or share each one, or save them all. */
function packPage(m: HandoffMeta): string {
  const n = m.files.length;
  const total = m.files.reduce((a, f) => a + f.size, 0);
  const data = JSON.stringify({ files: m.files }).replace(/</g, '\\u003c');
  const item = (f: HandoffMeta['files'][number], i: number) => {
    const src = `f/${encodeURIComponent(f.name)}`;
    const media = f.type.startsWith('video/')
      ? `<video src="${src}#t=0.1" controls playsinline preload="metadata"></video>`
      : f.type.startsWith('image/') ? `<img src="${src}" alt="" loading="lazy">`
        : f.type.startsWith('text/') ? `<a href="${src}" style="color:#a5b4fc">📝 Read</a>`
        : `<audio src="${src}" controls preload="none"></audio>`;
    return `<div class="item">${media}<div class="row"><span class="nm">${esc(f.name)}</span><span class="muted">${mb(f.size)}</span></div>
<div class="row"><a class="mini save" href="${src}?dl=1" download="${esc(f.name)}">⬇️ Save</a><button class="mini share" data-i="${i}" hidden>📲 Share</button></div></div>`;
  };
  // one section per folder (the video / pack each item came from)
  const folders = [...new Set(m.files.map(f => f.folder || ''))];
  const items = folders.map(fo => {
    const inIt = m.files.map((f, i) => ({ f, i })).filter(x => (x.f.folder || '') === fo);
    const size = inIt.reduce((a, x) => a + x.f.size, 0);
    const head = fo ? `<div class="folder"><div><b>📁 ${esc(fo)}</b><div class="muted">${inIt.length} file${inIt.length === 1 ? '' : 's'} · ${mb(size)}</div></div><a class="mini save fz" href="zip?folder=${encodeURIComponent(fo)}" download="${esc(fo)}.zip">⬇️ Save this folder (ZIP)</a></div>` : '';
    return `${head}<div class="grid">${inIt.map(x => item(x.f, x.i)).join('')}</div>`;
  }).join('');
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex">
<title>${esc(m.title || 'Your clips')}</title>
<style>
:root{color-scheme:dark;--bg:#0b0b10;--card:#16161f;--line:#2a2a38;--text:#f2f2f7;--muted:#9a9aae;--green:#22c55e;--amber:#f5b301}
[hidden]{display:none!important}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:15px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:16px 16px 40px}
h1{font-size:19px;margin:4px 0 2px}.muted{color:var(--muted);font-size:13px}
.btn{display:flex;align-items:center;justify-content:center;width:100%;border:0;border-radius:12px;padding:14px;font-weight:700;font-size:16px;color:#fff;margin:10px 0;cursor:pointer;background:#4f46e5;text-decoration:none}
.ghost{background:var(--card);border:1px solid var(--line);font-weight:600}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin:12px 0}
.item{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:8px}
video{width:100%;aspect-ratio:9/16;object-fit:contain;background:#000;border-radius:8px;display:block}audio{width:100%}
.row{display:flex;gap:6px;align-items:center;justify-content:space-between;margin-top:6px}.nm{font-size:12px;word-break:break-word}
.mini{flex:1;text-align:center;border:0;border-radius:8px;padding:8px 4px;font-weight:700;font-size:13px;color:#fff;text-decoration:none;cursor:pointer}
.mini.save{background:#4f46e5}.mini.share{background:linear-gradient(45deg,#f9ce34,#ee2a7b,#6228d7)}
.folder{display:flex;gap:10px;align-items:center;justify-content:space-between;margin:18px 0 4px;padding-top:12px;border-top:1px solid var(--line)}.folder .fz{flex:0 0 auto;padding:8px 10px}
.item img{width:100%;aspect-ratio:1;object-fit:contain;background:#000;border-radius:8px;display:block}
.ok{color:var(--green);font-weight:600}.warn{color:var(--amber)}
</style></head><body>
<h1>🎬 ${esc(m.title || 'Your clips')}</h1>
<p class="muted">${n} file${n === 1 ? '' : 's'} · ${mb(total)} · numbered in order · link works until ${esc(new Date(m.expiresAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }))}</p>
${folders.length > 1 || folders[0] ? `<a class="btn" href="zip" download="${esc(m.title || 'export')}.zip">🗂️ Save everything (ZIP — keeps the ${folders.length} folder${folders.length === 1 ? '' : 's'})</a>` : ''}
<button id="saveAll" class="btn ghost">⬇️ Save all ${n} files one by one</button>
<p class="muted">Phones can’t make folders from single downloads — the <b>ZIP</b> keeps them: open it in the <b>Files</b> app (Android: Files by Google → tap the ZIP → Extract · iPhone: Files → tap the ZIP) and you get the same folders.</p>
<p id="iosTip" class="muted" hidden>On iPhone, saved files go to the <b>Files</b> app (Downloads). To put a clip in <b>Photos</b>, play it → Share → <b>Save Video</b>${''}, or use 📲 Share when it shows.</p>
${items}
<button id="done" class="btn ghost">✅ Done — delete these copies from the computer</button>
<p id="msg" class="muted"></p>
<script>
const D = ${data};
const $ = id => document.getElementById(id);
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const msg = (t, cls) => { $('msg').className = cls || 'muted'; $('msg').textContent = t; };
if (isIOS) $('iosTip').hidden = false;
const url = f => 'f/' + encodeURIComponent(f.name);
const canShare = !!(navigator.canShare && window.isSecureContext && navigator.canShare({ files: [new File(['x'], 'a.mp4', { type: 'video/mp4' })] }));
if (canShare) document.querySelectorAll('.share').forEach(b => {
  b.hidden = false;
  b.onclick = async () => {
    const f = D.files[+b.dataset.i];
    try { const blob = await (await fetch(url(f))).blob(); await navigator.share({ files: [new File([blob], f.name, { type: f.type })] }); }
    catch (e) { if (e && e.name !== 'AbortError') msg('Couldn’t share: ' + e.message + ' — use Save.', 'warn'); }
  };
});
$('saveAll').onclick = async () => {
  for (let i = 0; i < D.files.length; i++) {
    const f = D.files[i];
    msg('Saving ' + (i + 1) + ' of ' + D.files.length + '…');
    const a = document.createElement('a'); a.href = url(f) + '?dl=1'; a.download = f.name;
    document.body.appendChild(a); a.click(); a.remove();
    await new Promise(r => setTimeout(r, 900));
  }
  msg(isIOS ? 'Saved to Files → Downloads.' : 'Saved ✓ — in your Downloads / gallery, numbered in order.', 'ok');
};
$('done').onclick = async () => {
  if (!confirm('Delete these copies from the computer? Your library keeps its clips; this link stops working.')) return;
  const r = await fetch(location.pathname.replace(/\\/$/, ''), { method: 'DELETE' });
  msg(r.ok ? 'Deleted ✓' : 'Couldn’t delete (it expires by itself in 24 h).', r.ok ? 'ok' : 'warn');
};
</script>
</body></html>`;
}
