'use client';
import React, { useMemo } from 'react';
import { TAG_LIMIT, suggestTags, tagsIn, type TagFilm } from '@/lib/reelCaption';

/**
 * One-tap related hashtags for any caption (the same suggestions the Reel caption uses): tap to add, tap a pink one to
 * remove. The caption stays yours — tags are only appended / taken out.
 */
export function HashtagChips({ caption, onChange, films, handle }: { caption: string; onChange: (c: string) => void; films: TagFilm[]; handle?: string }) {
  const groups = useMemo(() => suggestTags(films, caption, handle), [films, caption, handle]);
  const have = tagsIn(caption);
  const lower = new Set(have.map(t => t.toLowerCase()));
  const toggle = (t: string) => {
    if (lower.has(t.toLowerCase())) {
      const re = new RegExp(`\\s*${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_])`, 'giu');
      onChange(caption.replace(re, '').replace(/[ \t]+\n/g, '\n').trimEnd());
    } else {
      const lines = caption.trimEnd().split('\n');
      const last = lines[lines.length - 1] || '';
      onChange(/^(\s*#\S+\s*)+$/.test(last) ? `${caption.trimEnd()} ${t}` : `${caption.trimEnd()}\n\n${t}`);
    }
  };
  const over = have.length > TAG_LIMIT;
  return (
    <div className="space-y-1 rounded-md border border-slate-800 bg-slate-950/50 p-2 text-xs">
      <div className="flex items-center gap-2">
        <span className="font-semibold text-slate-200">Hashtags</span>
        <span className={over ? 'text-amber-300' : 'text-slate-500'}>{have.length} in the caption{over ? ` — Instagram reportedly allows ${TAG_LIMIT} now; more may be cut` : ` · up to ${TAG_LIMIT} work best`}</span>
      </div>
      {have.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {have.map(t => <button key={t} onClick={() => toggle(t)} title="Remove from the caption" className="rounded-full bg-pink-600 px-2 py-0.5 text-[11px] text-white">{t} ✕</button>)}
        </div>
      )}
      {groups.map(g => {
        const rest = g.tags.filter(t => !lower.has(t.toLowerCase()));
        return rest.length ? (
          <div key={g.label} className="flex flex-wrap items-center gap-1">
            <span className="w-24 shrink-0 text-[11px] text-slate-500">{g.label}</span>
            {rest.slice(0, 8).map(t => <button key={t} onClick={() => toggle(t)} className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200 hover:bg-slate-700">{t}</button>)}
          </div>
        ) : null;
      })}
    </div>
  );
}
