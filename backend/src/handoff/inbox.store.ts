import { NotFoundException } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * What arrived from the phone (kept 48 hours). Videos are "v-…" (the video editors list those), everything else —
 * sounds, GIFs, pictures, ZIPs — is "a-…". The file's own name sits next to it in "<file>.label".
 */
export const INBOX_DIR = path.join(process.cwd(), 'data', 'phone-inbox');
const KEEP_MS = 48 * 3600 * 1000;
export const VIDEO_EXT = ['.mp4', '.mov', '.m4v', '.webm', '.mkv', '.3gp'];
export const OTHER_EXT = ['.mp3', '.m4a', '.aac', '.wav', '.ogg', '.opus', '.flac', '.gif', '.png', '.jpg', '.jpeg', '.webp', '.zip', '.avi'];

export interface InboxEntry { name: string; label: string; at: number; size: number; video: boolean }

export function inboxList(): InboxEntry[] {
  fs.mkdirSync(INBOX_DIR, { recursive: true });
  const now = Date.now();
  return fs.readdirSync(INBOX_DIR).filter(n => /^[va]-\d+-[0-9a-f]+\.\w+$/.test(n)).flatMap(n => {
    const p = path.join(INBOX_DIR, n);
    const at = Number(n.split('-')[1]);
    if (now - at > KEEP_MS) { inboxDelete(n); return []; }
    let label = n;
    try { label = fs.readFileSync(`${p}.label`, 'utf8').slice(0, 120) || n; } catch { return []; /* still arriving: its name is written when all of it is here */ }
    try { return [{ name: n, label, at, size: fs.statSync(p).size, video: n.startsWith('v-') }]; } catch { return []; }
  }).sort((a, b) => b.at - a.at);
}

export function inboxDelete(name: string) {
  const p = path.join(INBOX_DIR, path.basename(name));
  fs.rmSync(p, { force: true });
  fs.rmSync(`${p}.label`, { force: true });
}

export function inboxFile(name: string): InboxEntry & { path: string } {
  const f = inboxList().find(x => x.name === name);
  if (!f) throw new NotFoundException('That file is gone (kept 48 hours).');
  return { ...f, path: path.join(INBOX_DIR, f.name) };
}
