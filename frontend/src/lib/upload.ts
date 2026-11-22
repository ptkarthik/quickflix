import { API_BASE } from './api';

/**
 * POST a FormData with upload progress (fetch can't report it) — for big phone videos and trailers.
 * Resolves to a normal Response, so callers use .ok / .json() / .blob() / .headers as usual.
 */
export function uploadWithProgress(path: string, body: FormData, onProgress?: (fraction: number, loadedMB: number, totalMB: number) => void): Promise<Response> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', path.startsWith('http') ? path : `${API_BASE}${path}`);
    xhr.responseType = 'blob';
    xhr.upload.onprogress = e => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total, e.loaded / 1e6, e.total / 1e6); };
    xhr.onload = () => {
      const headers = new Headers();
      xhr.getAllResponseHeaders().trim().split(/[\r\n]+/).forEach(line => {
        const i = line.indexOf(':');
        if (i > 0) headers.append(line.slice(0, i).trim(), line.slice(i + 1).trim());
      });
      resolve(new Response(xhr.response, { status: xhr.status, headers }));
    };
    xhr.onerror = () => reject(new TypeError('Failed to fetch'));
    xhr.ontimeout = () => reject(new TypeError('Failed to fetch'));
    xhr.send(body);
  });
}

/** "Uploading 412 / 1,830 MB (23 %)" */
export const uploadLabel = (f: number, loaded: number, total: number) =>
  f >= 1 ? 'Uploaded — working on it…' : `Uploading ${loaded.toFixed(0)} / ${total.toFixed(0)} MB (${Math.round(f * 100)} %)`;
