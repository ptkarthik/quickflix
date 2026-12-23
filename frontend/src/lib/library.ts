import { API_BASE, apiFetch } from './api';

/** A link + QR code the phone opens (same Wi-Fi, 24 hours). */
export interface PhonePack { urls: string[]; qr: string | null; expiresAt: string; count: number }

const said = (e: unknown) => ((e as Error)?.message === 'Failed to fetch' ? 'The app isn’t running. Open start.bat, wait until it says it’s running, then try again.' : (e as Error)?.message || 'Something went wrong.');
export { said as errorText };

/** JSON call to the backend; throws its own message. */
export async function call<T>(path: string, o: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = o.method || (o.body !== undefined ? 'POST' : 'GET');
  const r = await apiFetch(path, { method, ...(o.body !== undefined ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o.body) } : {}) }, method === 'GET' ? 2 : 0);
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((b as { message?: string }).message || `Failed (${r.status})`);
  return b as T;
}

const saveLink = (href: string, name = '') => {
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
};
/** A file the backend sends as a download. */
export const downloadUrl = (path: string) => saveLink(`${API_BASE}${path}`);

/** A download that needs a list of items sent along (ZIPs). */
export async function downloadPost(path: string, body: unknown, fallback: string) {
  const r = await fetch(`${API_BASE}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { message?: string }).message || `Failed (${r.status})`);
  const name = decodeURIComponent((r.headers.get('Content-Disposition') || '').match(/filename\*=UTF-8''([^;]+)/)?.[1] || fallback);
  const url = URL.createObjectURL(await r.blob());
  saveLink(url, name);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/* ───────────── cutting ───────────── */

export type CutMethod = 'people' | 'smart' | 'scenes' | 'silence' | 'best' | 'every' | 'parts';
export type OutKind = 'video' | 'sound' | 'gif';
export type OutShape = 'original' | 'vertical-fit' | 'vertical-fill' | 'square';
export interface CutResult { name: string; label: string; type: string; kind: OutKind; secs: number; size: number; start: number; end: number; group?: string; /** pictures of who is in it */ faces?: string[]; /** changes when a joined file is made anew */ sig?: string; saved?: string }
export interface CutPerson { id: string; name: string; secs: number; moments: number }
export interface CutView {
  id: string;
  name: string;
  state: 'preparing' | 'ready' | 'cutting' | 'error';
  step: string;
  progress: number;
  error?: string;
  previewType: string;
  width: number;
  height: number;
  duration: number;
  hasVideo: boolean;
  hasAudio: boolean;
  shots: number;
  /** loudness in dB (about −90 … 0), evenly spread over the file */
  wave: number[];
  results: CutResult[];
  credit?: string;
  /** who is in the video (null = not looked for yet) */
  faces: { state: 'running' | 'ready' | 'error'; progress: number; step: string; error?: string; people: CutPerson[] } | null;
}
export const cutUrl = (id: string, rest: string) => `${API_BASE}/library/cut/${id}/${rest}`;

/** 75.4 → "1:15.4" */
export const clock = (s: number, tenths = true) => {
  const t = Math.max(0, s);
  const m = Math.floor(t / 60);
  const sec = t - m * 60;
  return `${m}:${tenths ? sec.toFixed(1).padStart(4, '0') : String(Math.floor(sec)).padStart(2, '0')}`;
};
export const fileSize = (b: number) => (b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);

/* ───────────── free media ───────────── */

export type FindKind = 'sound' | 'gif' | 'video';
export interface FreeItem {
  key: string; kind: FindKind; source: string; title: string; creator: string; license: string; licenseUrl?: string;
  use: 'free' | 'credit' | 'share'; page: string; preview: string; thumb?: string; secs: number; size?: number; indian: boolean;
  credit: string; have: boolean;
  /** short enough to take whole (longer videos go to the cutter) */
  whole: boolean;
}
export interface FreeSource { id: string; name: string; kinds: FindKind[]; about: string; env: string[]; signup?: string; on: boolean; resting: { until: number; why: string } | null; count: number }
export interface FreeStatus {
  collecting: { running: boolean; done: number; total: number; step: string; added: number };
  left: number;
  total: number;
  counts: Record<FindKind, number>;
  topics: Array<{ id: string; kind: FindKind; label: string; indian: boolean; count: number }>;
  sources: FreeSource[];
}
export interface GetJob { id: string; to: 'library' | 'phone' | 'zip'; state: 'running' | 'done' | 'error'; step: string; done: number; total: number; failed: string[]; error?: string; result?: Record<string, unknown> }
