'use client';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';

/**
 * One Back button at the top, shown only while something is open inside a section (a post editor, a film, a tab).
 * One click closes all of it and shows the section's main page, the same as choosing it in the menu on the left.
 */
type Close = () => void;
let open: Close[] = [];
const listeners = new Set<() => void>();
const set = (next: Close[]) => { open = next; listeners.forEach(l => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** While `on`, the Back button is shown and `close` is run by it. */
export function useBack(on: boolean, close: Close) {
  const fn = useRef(close);
  useEffect(() => { fn.current = close; });
  useEffect(() => {
    if (!on) return;
    const me: Close = () => fn.current();
    set([...open, me]);
    return () => set(open.filter(x => x !== me));
  }, [on]);
}

const NAMES: Record<string, string> = {
  '/ott': 'OTT Desk', '/cinema': 'Cinema Desk', '/world': 'World Movies & Series', '/top-lists': 'Top Lists', '/specials': 'Specials',
  '/moods': 'Moods', '/characters': 'Characters', '/library': 'Library',
};

export function BackBar() {
  const pathname = usePathname();
  const any = useSyncExternalStore(subscribe, () => open.length > 0, () => false);
  if (!any) return null;
  return (
    <div className="flex shrink-0 items-center border-b border-slate-800 bg-slate-950 px-6 py-2">
      <button onClick={() => [...open].forEach(close => close())}
        className="flex items-center gap-2 rounded-md bg-slate-800 px-3 py-1.5 text-sm font-semibold text-white hover:bg-slate-700">
        <ArrowLeft className="h-4 w-4" /> Back to {NAMES[pathname] || 'the section'}
      </button>
    </div>
  );
}
