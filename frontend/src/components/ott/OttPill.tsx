'use client';
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { GridWhere, OttLabelState, TamilLabel, checkedLabel, whereApi } from '@/lib/where';

type Domain = 'ott' | 'cinema' | 'world';

/**
 * India OTT + Tamil labels for the titles on screen: what JustWatch India lists (checked in the last 3 days) and what
 * is known about Tamil. Titles not checked yet are checked in the background — asked again until they're in.
 */
export function useIndiaOtt(domain: Domain, ids: string[]) {
  const [map, setMap] = useState<Record<string, GridWhere>>({});
  const key = useMemo(() => [...new Set(ids)].sort().join(','), [ids]);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    let tries = 0;
    let waiting = key.split(',');
    const load = async () => {
      try {
        // in chunks (the server takes 100 at a time); afterwards only the ones still being checked
        const got: Record<string, GridWhere> = {};
        for (let i = 0; i < waiting.length; i += 100) Object.assign(got, await whereApi.batch(domain, waiting.slice(i, i + 100)));
        if (!alive) return;
        setMap(m => ({ ...m, ...got }));
        waiting = Object.entries(got).filter(([, v]) => v.where === 'pending').map(([k]) => k);
        // the background check does ~3 a second — keep asking until all are in (up to ~5 minutes)
        if (waiting.length && ++tries < 50) setTimeout(load, 6000);
      } catch { /* labels are a nice-to-have — the grid works without them */ }
    };
    load();
    return () => { alive = false; };
  }, [domain, key]);
  /** after you mark Tamil on a tile */
  const refresh = useCallback(async (id: string) => {
    try { const got = await whereApi.batch(domain, [id]); setMap(m => ({ ...m, ...got })); } catch { /* keep */ }
  }, [domain]);
  return { map, refresh };
}

const pill = (compact?: boolean) => `inline-flex max-w-full items-center gap-1 truncate rounded px-1.5 py-0.5 ${compact ? 'text-[10px]' : 'text-[11px]'} font-semibold`;

/**
 * The OTT label on a grid tile — only what is verified for India: "IN Prime Video ✓" (subscription), "IN Free · …",
 * a paid add-on channel apart, "Rent · …" (grey, not an OTT release). `reported` = a platform from the news that
 * India's listing doesn't show yet.
 */
export function OttPill({ state, reported, compact }: { state?: OttLabelState; reported?: string | null; compact?: boolean }) {
  const base = pill(compact);
  if (!state || state === 'pending') return <span className={`${base} bg-black/70 text-slate-400`} title="Checking where it streams in India…">🇮🇳 checking…</span>;
  if (state === 'unlinked') return reported ? <span className={`${base} bg-amber-500/90 text-black`} title="From the news — not checked (not linked to TMDB)">{reported}</span> : null;
  const when = `Checked on JustWatch India ${checkedLabel(state.checkedAt)}`;
  // only on a paid add-on channel (bought on top of Prime / Apple TV) — never shown as the main service
  const addOn = state.stream[0] && /\((Prime|Apple TV) add-on\)$/.exec(state.stream[0]);
  if (addOn) {
    return <span className={`${base} bg-violet-600 text-white`} title={`Only on an add-on channel you pay for on top of ${addOn[1]}: ${state.stream.join(', ')} — ${when}`}>{state.stream[0].replace(/ \((Prime|Apple TV) add-on\)$/, '')} · add-on</span>;
  }
  if (state.stream.length) {
    return <span className={`${base} bg-emerald-600 text-white`} title={`Streaming in India: ${state.stream.join(', ')}${state.free.length ? ` · free: ${state.free.join(', ')}` : ''} — ${when}`}>🇮🇳 {state.stream[0]} ✓{state.stream.length > 1 ? ` +${state.stream.length - 1}` : ''}</span>;
  }
  if (state.free.length) return <span className={`${base} bg-sky-600 text-white`} title={`Free (legal) in India: ${state.free.join(', ')} — ${when}`}>🇮🇳 Free · {state.free[0]}</span>;
  if (reported) return <span className={`${base} bg-amber-500/90 text-black`} title={`${reported} — JustWatch India doesn’t list it yet (${when})`}>{reported}</span>;
  if (state.rent.length) return <span className={`${base} bg-slate-700 text-slate-200`} title={`Not on a subscription in India — rent / buy: ${state.rent.join(', ')} — ${when}`}>Rent · {state.rent[0]}</span>;
  return <span className={`${base} bg-black/70 text-slate-400`} title={`Not streaming in India — ${when}`}>Not on OTT in India</span>;
}

/**
 * Tamil on a title: "தமிழ் Original", "தமிழ் Tamil audio ✓ Netflix" (you checked), "தமிழ் Tamil dub" (evidence in the
 * tooltip) or "No Tamil" (you checked). Click it to record your own check of the app's audio menu.
 */
export function TamilBadge({ domain, id, tamil, platforms, onChanged, compact }: { domain: Domain; id: string; tamil: TamilLabel | null | undefined; platforms: string[]; onChanged: () => void; compact?: boolean }) {
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const me = useRef(`${domain}:${id}:${useId()}`);
  const base = pill(compact);
  const open = !!pos;

  /** the card floats over the page (never clipped by the tile), above or below the badge — whichever fits */
  const show = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    const r = anchor.current?.getBoundingClientRect();
    if (!r) return;
    window.dispatchEvent(new CustomEvent('tamil-card-open', { detail: me.current }));
    const W = 280;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - W - 8));
    setPos(r.top > window.innerHeight / 2 ? { left, bottom: window.innerHeight - r.top + 6 } : { left, top: r.bottom + 6 });
  };
  const hideSoon = () => { if (closeTimer.current) clearTimeout(closeTimer.current); closeTimer.current = setTimeout(() => setPos(null), 220); };
  const keep = () => { if (closeTimer.current) clearTimeout(closeTimer.current); };
  // only one card open; Esc, scrolling or clicking elsewhere closes it
  useEffect(() => {
    if (!open) return;
    const other = (e: Event) => { if ((e as CustomEvent).detail !== me.current) setPos(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setPos(null); };
    const away = () => setPos(null);
    window.addEventListener('tamil-card-open', other);
    window.addEventListener('keydown', esc);
    window.addEventListener('scroll', away, true);
    window.addEventListener('mousedown', away);
    return () => { window.removeEventListener('tamil-card-open', other); window.removeEventListener('keydown', esc); window.removeEventListener('scroll', away, true); window.removeEventListener('mousedown', away); };
  }, [open]);
  useEffect(() => () => { if (closeTimer.current) clearTimeout(closeTimer.current); }, []);

  const set = async (body: { platform?: string; none?: boolean }) => {
    setBusy(true);
    try { await whereApi.setTamil(domain, id, body); onChanged(); setPos(null); } catch (e) { window.alert((e as Error).message); } finally { setBusy(false); }
  };
  const label = !tamil ? null
    : tamil.kind === 'original' ? { cls: 'bg-orange-600 text-white', text: 'தமிழ் Original' }
      : tamil.kind === 'verified' ? { cls: 'bg-orange-500 text-black', text: `தமிழ் ✓ ${tamil.platform || ''}`.trim() }
        : tamil.kind === 'dub' ? { cls: 'border border-orange-400 bg-black/70 text-orange-300', text: 'தமிழ் dub' }
          : { cls: 'bg-black/70 text-slate-500 line-through', text: 'தமிழ்' };
  const choices = [...new Set(platforms.filter(p => !/^Rent|^YouTube \(/.test(p)))].slice(0, 6);
  const card = open && typeof document !== 'undefined' && createPortal(
    <div role="dialog" onMouseEnter={keep} onMouseLeave={hideSoon} onMouseDown={e => e.stopPropagation()}
      style={{ position: 'fixed', left: pos!.left, top: pos!.top, bottom: pos!.bottom, width: 280, zIndex: 200 }}
      className="space-y-1.5 rounded-lg border border-slate-600 bg-slate-950/98 p-2.5 text-[12px] leading-snug text-slate-200 shadow-2xl">
      <div className="font-semibold text-orange-300">தமிழ் · Tamil</div>
      <p className="text-slate-300">{tamil ? tamil.why : 'Not known yet — no Tamil trailer or dub announcement found.'}</p>
      {tamil?.url && <a href={tamil.url} target="_blank" rel="noreferrer" className="block text-sky-400 hover:underline">▶ Watch the official Tamil trailer</a>}
      {tamil?.kind !== 'original' && (
        <>
          <div className="border-t border-slate-800 pt-1.5 text-[11px] text-slate-400">Checked the app’s audio menu yourself? Record it:</div>
          {choices.length ? choices.map(p => (
            <button key={p} type="button" disabled={busy} onClick={() => set({ platform: p })}
              className={`block w-full rounded px-2 py-1 text-left disabled:opacity-50 ${tamil?.kind === 'verified' && tamil.platform === p ? 'bg-orange-500 text-black' : 'bg-orange-800/70 text-white hover:bg-orange-600'}`}>
              {tamil?.kind === 'verified' && tamil.platform === p ? '✓ ' : ''}Tamil audio on {p}
            </button>
          )) : <p className="text-[11px] text-slate-500">Not streaming in India — nothing to check yet.</p>}
          <button type="button" disabled={busy} onClick={() => set({ none: true })} className={`block w-full rounded px-2 py-1 text-left disabled:opacity-50 ${tamil?.kind === 'none' ? 'bg-slate-600 text-white' : 'bg-slate-800 hover:bg-slate-700'}`}>{tamil?.kind === 'none' ? '✓ ' : ''}No Tamil audio</button>
          {(tamil?.kind === 'verified' || tamil?.kind === 'none') && <button type="button" disabled={busy} onClick={() => set({})} className="block w-full rounded px-2 py-1 text-left text-[11px] text-slate-400 hover:text-white">Clear my check</button>}
        </>
      )}
    </div>,
    document.body,
  );
  return (
    <span className="inline-flex" onMouseEnter={show} onMouseLeave={hideSoon}>
      {label ? (
        <button ref={anchor} type="button" onClick={() => (open ? setPos(null) : show())} className={`${base} ${label.cls}`}>{label.text}</button>
      ) : (
        <button ref={anchor} type="button" onClick={() => (open ? setPos(null) : show())} className={`${base} bg-black/50 text-slate-500 opacity-0 group-hover:opacity-100 hover:text-orange-300 ${open ? 'opacity-100' : ''}`}>+ தமிழ்?</button>
      )}
      {card}
    </span>
  );
}

/** Both labels for a tile (OTT in India + Tamil), side by side. */
export function TileLabels({ domain, id, entry, reported, onRefresh }: { domain: Domain; id: string; entry?: GridWhere; reported?: string | null; onRefresh: (id: string) => void }) {
  const w = entry?.where;
  const platforms = w && typeof w === 'object' ? [...w.stream, ...w.free] : [];
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1">
      <OttPill state={w} reported={reported} />
      <TamilBadge domain={domain} id={id} tamil={entry?.tamil} platforms={platforms} onChanged={() => onRefresh(id)} />
    </div>
  );
}
