'use client';
import React, { createContext, useContext, useEffect, useRef } from 'react';
import { TOOL, kindOf, type Tool } from '@/lib/reelTools';

export interface ToolActs {
  /** show it in the preview (null = back to the Reel as it is) */
  onTry: (t: Tool | null) => void;
  /** it was clicked: the white line goes where it shows */
  onUsed: () => void;
}
export const ToolCtx = createContext<ToolActs>({ onTry: () => undefined, onUsed: () => undefined });

/** A button for one tool: point at it to see it in the preview, click to use it, drag it onto the timeline. */
export function ToolBtn({ tool, onClick, still, children, ...rest }: { tool: Tool; onClick: () => void; /** can't be dragged */ still?: boolean; children: React.ReactNode } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'>) {
  const { onTry, onUsed } = useContext(ToolCtx);
  const wait = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const on = useRef(false);
  const stop = () => { clearTimeout(wait.current); if (on.current) { on.current = false; onTry(null); } };
  // gone while the mouse was on it (another section opened)
  useEffect(() => () => { clearTimeout(wait.current); if (on.current) { on.current = false; onTry(null); } }, [onTry]);
  return (
    <button {...rest} draggable={!still}
      onPointerEnter={() => { clearTimeout(wait.current); wait.current = setTimeout(() => { on.current = true; onTry(tool); }, 110); }}
      onPointerLeave={stop}
      onDragStart={e => { stop(); e.dataTransfer.effectAllowed = 'copy'; e.dataTransfer.setData(TOOL + kindOf(tool), JSON.stringify(tool)); }}
      onClick={() => { onClick(); onUsed(); }}>
      {children}
    </button>
  );
}
