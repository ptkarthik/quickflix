'use client';
import { useEffect, useRef } from 'react';

/**
 * While a full-screen window is open, the browser's Back button acts on that window instead of leaving the page.
 * One spare history entry is kept while any such window is open; it is taken out again when the last one closes.
 */
const open: Array<() => boolean | void> = [];
let leaving: ReturnType<typeof setTimeout> | undefined;
const marked = () => !!(window.history.state as { win?: boolean } | null)?.win;
const mark = () => { if (!marked()) window.history.pushState({ ...(window.history.state || {}), win: true }, '', window.location.href); };
const onPop = () => { if (open.length && !marked() && open[open.length - 1]() === false) mark(); };

/** `back` returns false when the window stays open (you said no to closing it) */
export function useBrowserBack(back: () => boolean | void) {
  const fn = useRef(back);
  useEffect(() => { fn.current = back; });
  useEffect(() => {
    const me = () => fn.current();
    clearTimeout(leaving);
    if (!open.length) window.addEventListener('popstate', onPop);
    open.push(me);
    mark();
    return () => {
      open.splice(open.indexOf(me), 1);
      if (open.length) return;
      window.removeEventListener('popstate', onPop);
      // a window that opens right after this one (or React's double run in development) keeps the entry
      leaving = setTimeout(() => { if (marked()) window.history.back(); }, 50);
    };
  }, []);
}
