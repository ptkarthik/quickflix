'use client';
import React, { useState } from 'react';
import { ArrowLeft, Check, Trash2, Wand2 } from 'lucide-react';
import { PeekHover, type Peek } from './Peek';

/** One thing that can go in the Reel. */
export interface AddItem {
  id: string;
  Icon: React.ElementType;
  name: string;
  hint: string;
  /** what's in the Reel now ("8 slides"); empty = not in it */
  now?: string;
  /** put it in (when it isn't yet) and open its settings */
  onOpen: () => void;
  /** what's inside, shown when you point at it */
  peek?: Peek[];
  /** take it out again */
  onRemove?: () => void;
  /** one click: filled in for every film on the timeline */
  onAuto?: () => void;
}

/** "Add": everything a Reel can be made of, in one menu. Whatever you pick lands on the same timeline. */
export function ReelAdd({ groups }: { groups: Array<{ name: string; items: AddItem[]; /** fills everything in this group */ onAuto?: () => void }> }) {
  const [over, setOver] = useState<{ id: string; at: DOMRect } | null>(null);
  const shown = over && groups.flatMap(g => g.items).find(x => x.id === over.id);
  return (
    <div className="space-y-4">
      {groups.filter(g => g.items.length).map(g => (
        <section key={g.name}>
          <div className="mb-1.5 flex items-center gap-2">
            <h4 className="font-semibold text-slate-400">{g.name}</h4>
            {g.onAuto && <button onClick={g.onAuto} className="flex items-center gap-1.5 rounded-md bg-pink-600 px-2.5 py-1 font-semibold text-white hover:bg-pink-500"><Wand2 className="h-3.5 w-3.5" /> Fill all extras</button>}
          </div>
          <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))' }}>
            {g.items.map(({ id, Icon, name, hint, now, onOpen, onRemove, onAuto }) => (
              <div key={id} data-add={id} onPointerEnter={e => setOver({ id, at: e.currentTarget.getBoundingClientRect() })} onPointerLeave={() => setOver(null)} className={`flex items-stretch rounded-lg border ${now ? 'border-pink-600/70 bg-pink-950/20' : 'border-slate-700 bg-slate-950/40'}`}>
                <button onClick={onOpen} className="flex min-w-0 flex-1 items-start gap-2.5 rounded-lg p-2.5 text-left hover:bg-slate-800/70">
                  <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${now ? 'text-pink-400' : 'text-slate-400'}`} />
                  <span className="min-w-0">
                    <span className="block font-semibold text-white">{name}</span>
                    {now ? <span className="flex items-center gap-1 text-[11px] text-pink-300"><Check className="h-3 w-3 shrink-0" /> {now}</span> : <span className="block text-[11px] text-slate-400">{hint}</span>}
                  </span>
                </button>
                {onAuto && <button onClick={onAuto} aria-label={`Auto-fill: ${name}`} title="Fill it in for every film on the timeline" className="flex shrink-0 items-center gap-1 self-center rounded-md bg-slate-800 px-2 py-1 mr-1.5 text-[11px] font-semibold text-pink-300 hover:bg-slate-700"><Wand2 className="h-3 w-3" /> Auto</button>}
                {now && onRemove && <button onClick={onRemove} aria-label={`Take out: ${name}`} title="Take it out of the Reel" className="px-2 text-slate-500 hover:text-rose-400"><Trash2 className="h-3.5 w-3.5" /></button>}
              </div>
            ))}
          </div>
        </section>
      ))}
      {over && shown?.peek?.length ? <PeekHover items={shown.peek} at={over.at} note={shown.now ? 'Click to see and change each one.' : 'Not in the Reel yet. Click to add.'} /> : null}
    </div>
  );
}

/** Back from one thing's settings to the menu. */
export const BackToAdd = ({ onBack }: { onBack: () => void }) => (
  <button onClick={onBack} className="mr-2 flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 font-semibold text-slate-200 hover:bg-slate-700"><ArrowLeft className="h-3 w-3" /> Add</button>
);
