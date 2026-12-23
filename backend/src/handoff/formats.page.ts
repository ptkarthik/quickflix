import type { HandoffMeta } from './handoff.service';

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** The separate cover pictures, each with what to do with it. (Inline styles: two pages with their own CSS use it.) */
export function coverCards(m: HandoffMeta): string {
  if (!m.covers?.length) return '';
  const how: Record<string, [string, string]> = {
    reel: ['Cover for the Reel (9:16)', 'In Instagram, on the last screen before you share: tap <b>Edit cover</b> → <b>Add from camera roll</b> → pick this picture. Also good as a Story.'],
    post: ['Cover for the post (4:5)', 'Use it as the first picture, or share it on its own to tell people about the post.'],
    wide: ['YouTube thumbnail (16:9)', 'In YouTube, while uploading: tap the <b>pencil on the thumbnail</b> → <b>Custom thumbnail</b>. YouTube asks for a verified channel. Shorts don’t take one.'],
  };
  return m.covers.map(c => {
    const u = `f/${encodeURIComponent(c.name)}`;
    const [title, text] = how[c.label] || ['Cover picture', ''];
    return `<div class="card" style="border-top:4px solid #f5b301"><b style="font-size:17px">🖼 ${title}</b>
<img src="${u}" alt="Cover picture" style="display:block;width:100%;max-height:60vh;object-fit:contain;border-radius:10px;background:#000;margin:10px 0">
<a class="btn" href="${u}?dl=1" download="${esc(c.name)}" style="background:#b45309">⬇️ Save the cover</a>
<p class="muted">${text} On iPhone: tap and hold the picture → <b>Save to Photos</b>.</p></div>`;
  }).join('');
}

/** One Reel for every place: Instagram, YouTube Short and (when made) a wide YouTube video — each with its own file and text. */
export function formatsPage(m: HandoffMeta): string {
  const tall = m.files.find(f => f.label === 'tall');
  const ig = m.places !== 'youtube', yt = m.places !== 'instagram';
  const feeds = m.files.filter(f => f.label === 'square' || f.label === 'feed');
  const wide = m.files.find(f => f.label === 'wide');
  const desc = m.ytDescription || '';
  const shortTitle = m.ytTitle || m.title;
  const wideTitle = shortTitle.replace(/\s*#shorts\b/gi, '').trim() || m.title;
  const url = (f: HandoffMeta['files'][number]) => `f/${encodeURIComponent(f.name)}`;
  const save = (f: HandoffMeta['files'][number], text: string) => `<a class="btn save" href="${url(f)}?dl=1" download="${esc(f.name)}">⬇️ ${text}</a><button class="btn ghost share" data-f="${esc(f.name)}" hidden>📲 Share</button>`;
  const copy = (id: string, label: string, text: string) => `<button class="btn copy" data-c="${id}">📋 Copy ${label}</button><details><summary>See the ${label}</summary><textarea id="${id}" readonly>${esc(text)}</textarea></details>`;
  const until = new Date(m.expiresAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex">
<title>${esc(m.title || 'Your Reel')}</title>
<style>
:root{color-scheme:dark;--bg:#0b0b10;--card:#16161f;--line:#2a2a38;--text:#f2f2f7;--muted:#9a9aae}
[hidden]{display:none!important}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:15px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:16px 16px 40px}
h1{font-size:19px;margin:4px 0 2px}h2{font-size:17px;margin:0 0 4px}p{margin:6px 0}.muted{color:var(--muted);font-size:13px}
.btn{display:flex;align-items:center;justify-content:center;width:100%;border:0;border-radius:12px;padding:13px;font-weight:700;font-size:16px;color:#fff;margin:8px 0;text-decoration:none;cursor:pointer}
.save{background:#4f46e5}.copy{background:#059669}.ghost{background:var(--card);border:1px solid var(--line);color:var(--text);font-weight:600}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px;margin:14px 0}.ig{border-top:4px solid #e1306c}.yt{border-top:4px solid #ff0033}
video{width:100%;max-height:56vh;border-radius:12px;background:#000;margin:12px 0 4px}
textarea{width:100%;min-height:110px;background:#0f0f16;color:var(--text);border:1px solid var(--line);border-radius:8px;padding:8px;font:13px/1.4 ui-monospace,monospace}
summary{cursor:pointer;color:var(--muted);font-size:13px}ul{margin:6px 0;padding-left:18px}
#msg{position:fixed;left:16px;right:16px;bottom:16px;background:#22c55e;color:#04120a;font-weight:700;border-radius:10px;padding:10px;text-align:center}#msg.warn{background:#f5b301}
</style></head><body>
<h1>🎬 ${esc(m.title || 'Your Reel')}</h1>
<p class="muted">Link works until ${esc(until)}</p>
${!m.files.length ? coverCards(m) : ''}
${m.files.length > 1 ? `<button id="all" class="btn save">⬇️ Save all ${m.files.length} videos</button>` : ''}
<p id="ios" class="muted" hidden>On iPhone, saved videos go to the <b>Files</b> app. To put one in <b>Photos</b>: open it there → Share → <b>Save Video</b>.</p>
${tall ? `<video src="${url(tall)}#t=0.1" controls playsinline preload="metadata"></video>
${ig ? `<div class="card ig"><h2>Instagram Reel or Story</h2>
${save(tall, 'Save the 9:16 video')}
${copy('cap', 'caption', m.caption)}
<p class="muted">In Instagram: <b>+</b> → <b>Reel</b> → pick the video → add 🎵 music → paste the caption.</p></div>` : ''}
${yt ? `<div class="card yt"><h2>YouTube Short</h2>
${ig ? '<p class="muted">Uses the <b>same 9:16 video</b>. No need to save it twice.</p>' : save(tall, 'Save the 9:16 video')}
${copy('st', 'Short title', shortTitle)}
${copy('sd', 'description', desc)}
<p class="muted">In YouTube: <b>+</b> → <b>Create a Short</b> → pick the video → paste the title.</p></div>` : ''}` : ''}
${feeds.length ? `<div class="card ig"><h2>Instagram feed</h2>
${feeds.map(f => save(f, `Save the ${f.label === 'square' ? '1:1' : '4:5'} video`)).join('\n')}${tall && ig ? '' : `\n${copy('fc', 'caption', m.caption)}`}</div>` : ''}
${wide ? `<video src="${url(wide)}#t=0.1" controls playsinline preload="metadata"></video>
<div class="card yt"><h2>YouTube video (wide 16:9)</h2>
${save(wide, 'Save the 16:9 video')}
${copy('vt', 'video title', wideTitle)}
${copy('vd', 'video description', desc.replace(/[ \t]*#shorts\b/gi, ''))}
<p class="muted">In YouTube: <b>+</b> → <b>Upload a video</b> → pick it.</p></div>` : ''}
${m.files.length ? coverCards(m) : ''}
${(m.notes || []).length ? `<div class="card"><b>Before you post</b><ul>${m.notes!.map(n => `<li>${esc(n)}</li>`).join('')}</ul></div>` : ''}
<button id="done" class="btn ghost">✅ Done — delete these copies from the computer</button>
<p id="msg" hidden></p>
<script>
const FILES = ${JSON.stringify(m.files.map(f => ({ name: f.name, type: f.type }))).replace(/</g, '\\u003c')};
const $ = id => document.getElementById(id);
let timer; const msg = (t, bad) => { $('msg').hidden = false; $('msg').className = bad ? 'warn' : ''; $('msg').textContent = t; clearTimeout(timer); timer = setTimeout(() => { $('msg').hidden = true; }, 3500); };
if (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) $('ios').hidden = false;
const link = n => 'f/' + encodeURIComponent(n);
document.querySelectorAll('[data-c]').forEach(b => { b.onclick = async () => {
  const t = $(b.dataset.c); let ok = false;
  try { await navigator.clipboard.writeText(t.value); ok = true; } catch (e) {}
  if (!ok) { const d = t.closest('details'); const was = d.open; d.open = true; t.removeAttribute('readonly'); t.focus(); t.select(); t.setSelectionRange(0, 1e6); try { ok = document.execCommand('copy'); } catch (e) {} t.setAttribute('readonly', ''); if (ok) { t.blur(); d.open = was; } }
  msg(ok ? 'Copied ✓' : 'Select the text and copy it.', !ok);
}; });
if (navigator.canShare && window.isSecureContext && navigator.canShare({ files: [new File(['x'], 'a.mp4', { type: 'video/mp4' })] })) document.querySelectorAll('.share').forEach(b => { b.hidden = false; b.onclick = async () => {
  try { const blob = await (await fetch(link(b.dataset.f))).blob(); await navigator.share({ files: [new File([blob], b.dataset.f, { type: 'video/mp4' })] }); } catch (e) { if (e && e.name !== 'AbortError') msg('Couldn’t share. Use Save.', true); }
}; });
if ($('all')) $('all').onclick = async () => {
  for (const f of FILES) { const a = document.createElement('a'); a.href = link(f.name) + '?dl=1'; a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); await new Promise(r => setTimeout(r, 1200)); }
  msg('Saving all ✓');
};
$('done').onclick = async () => {
  if (!confirm('Delete these copies from the computer? This link stops working.')) return;
  const r = await fetch(location.pathname.replace(/\\/$/, ''), { method: 'DELETE' });
  msg(r.ok ? 'Deleted ✓' : 'Couldn’t delete (it expires by itself in 24 h).', !r.ok);
};
</script>
</body></html>`;
}
