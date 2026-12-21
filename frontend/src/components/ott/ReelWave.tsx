'use client';
import React, { useEffect, useState } from 'react';
import { API_BASE } from '@/lib/api';

const known = new Map<string, number[]>();
const asked = new Map<string, Promise<number[]>>();
/** how loud a piece of a file is, step by step (0–1), asked once per piece */
function peaks(ref: string, start: number, end: number, n: number): Promise<number[]> {
  const key = `${ref}|${start.toFixed(1)}|${end.toFixed(1)}|${n}`;
  const got = known.get(key);
  if (got) return Promise.resolve(got);
  if (!asked.has(key)) {
    asked.set(key, fetch(`${API_BASE}/reel-media/wave?${new URLSearchParams({ ref, start: start.toFixed(1), end: end.toFixed(1), n: String(n) })}`)
      .then(r => (r.ok ? r.json() : []))
      .then((p: number[]) => { known.set(key, p); return p; }, () => [])
      .finally(() => asked.delete(key)));
  }
  return asked.get(key)!;
}

/** The sound wave of a block on the timeline (drawn under its name). */
export function Wave({ refId, start, end, width, volume = 1, className = '' }: { refId: string; start: number; end: number; width: number; volume?: number; className?: string }) {
  // one step about every 3 pixels; rounded so zooming doesn't ask again for every tiny change
  const n = Math.max(8, Math.min(600, Math.round(width / 24) * 8));
  const key = `${refId}|${start.toFixed(1)}|${end.toFixed(1)}|${n}`;
  const [got, setGot] = useState<{ key: string; p: number[] } | null>(null);
  useEffect(() => {
    let live = true;
    void peaks(refId, start, end, n).then(p => { if (live) setGot({ key, p }); });
    return () => { live = false; };
  }, [key, refId, start, end, n]);
  const p = got?.key === key ? got.p : known.get(key);
  if (!p?.length || end - start < 0.05) return null;
  const k = Math.min(1.6, Math.max(0.15, volume));
  return (
    <svg viewBox={`0 0 ${p.length} 100`} preserveAspectRatio="none" aria-hidden className={`pointer-events-none absolute inset-x-0 bottom-0 h-1/2 ${className}`}>
      {p.map((v, i) => { const h = Math.max(2, Math.min(100, v * k * 100)); return <rect key={i} x={i + 0.15} y={100 - h} width={0.7} height={h} fill="currentColor" />; })}
    </svg>
  );
}
