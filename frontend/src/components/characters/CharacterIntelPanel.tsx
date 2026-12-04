'use client';
import React, { useMemo, useState } from 'react';
import { Brain, Check, ExternalLink, FileText, HelpCircle, Library, Loader2, MessageSquareQuote, Plus, RefreshCw, Sparkles } from 'lucide-react';
import { CharacterIntel, GROUP_LABEL, Insight, LENSES, LensGroup, Quiz, Take, insightKey } from '@/lib/characters';

export type DeckMode = 'research' | 'engage' | 'mix' | 'story';
export const DECK_LABEL: Record<DeckMode, { label: string; hint: string }> = {
  research: { label: 'Research', hint: 'A deep dive across the dimensions — mind, symbolism, craft, performance, the creator’s intent, moral questions, archetype, legacy — plus hidden details, an open question, a quiz and your take' },
  engage: { label: 'Quiz & questions', hint: 'For comments: quiz questions with answers, debate questions, this-or-that polls and your take' },
  mix: { label: 'Arc + insights', hint: 'The key arc beats with the best facts' },
  story: { label: 'Story arc', hint: 'The scene-by-scene arc and supremacy only — no research' },
};

const GROUP_STYLE: Record<LensGroup, string> = {
  dimensions: 'bg-sky-500/15 text-sky-300 border-sky-700/60',
  discoveries: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-700/60',
  audience: 'bg-amber-500/15 text-amber-300 border-amber-700/60',
};
type Section = string; // a lens id, 'group:facts' …, 'quiz', 'takes', 'excerpts', 'sources'

/**
 * The brain: everything worth knowing about a character, through a researcher's lenses — facts (each stated in a
 * source, checked word for word), analysis (interpretations built on a real sentence, labelled as analysis) and
 * ideas for your audience (questions, polls, a quiz). You choose what goes in the post.
 */
export function CharacterIntelPanel({ intel, busy, error, name, inDeck, onAddInsight, onAddQuiz, onAddTake, onUse, onRefresh, deck, onDeck }: {
  intel: CharacterIntel | null;
  busy: boolean;
  error: string | null;
  name: string;
  /** is this insight / quiz / take already a slide? */
  inDeck: (kind: 'insight' | 'quiz' | 'take', key: string) => boolean;
  onAddInsight: (i: Insight) => void;
  onAddQuiz: (q: Quiz) => void;
  onAddTake: (t: Take) => void;
  /** put a review sentence on the open slide */
  onUse: (text: string) => void;
  onRefresh: () => void;
  deck: DeckMode | null;
  onDeck: (m: DeckMode) => void;
}) {
  const ins = useMemo(() => intel?.insights || [], [intel]);
  const count = (id: string) => ins.filter(i => i.kind === id).length;
  const firstWith = LENSES.find(l => count(l.id))?.id || 'group:dimensions';
  const [sel, setSel] = useState<Section | null>(null);
  const section = sel || firstWith;
  const [proof, setProof] = useState<string | null>(null);
  const shown = section.startsWith('group:') ? ins.filter(i => i.group === section.slice(6)) : ins.filter(i => i.kind === section);

  const AddBtn = ({ on, onClick, label = 'Add slide' }: { on: boolean; onClick: () => void; label?: string }) => (
    <button onClick={onClick} disabled={on} className={`flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold ${on ? 'bg-emerald-900/50 text-emerald-300' : 'bg-indigo-600 text-white hover:bg-indigo-700'}`}>
      {on ? <><Check className="h-3 w-3" /> In the deck</> : <><Plus className="h-3 w-3" /> {label}</>}
    </button>
  );
  const navBtn = (id: Section, label: string, n: number, cls = '') => (
    <button key={id} onClick={() => setSel(id)} className={`flex w-full items-center justify-between rounded-md px-2 py-1 text-left ${section === id ? 'bg-slate-700 text-white' : n ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-600 hover:bg-slate-800/60'} ${cls}`}>
      <span className="truncate">{label}</span><span className={n ? 'text-slate-400' : 'text-slate-700'}>{n}</span>
    </button>
  );
  const addAll = () => {
    if (section === 'quiz') intel?.quiz.forEach(q => !inDeck('quiz', q.question) && onAddQuiz(q));
    else if (section === 'takes') intel?.takes.forEach(t => !inDeck('take', t.text) && onAddTake(t));
    else shown.forEach(i => !inDeck('insight', insightKey(i)) && onAddInsight(i));
  };
  const card = (i: Insight) => {
    const key = insightKey(i);
    const lens = LENSES.find(l => l.id === i.kind);
    return (
      <div key={key} className="flex flex-col gap-1.5 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
        <div className="flex items-start gap-2">
          <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${GROUP_STYLE[i.group]}`}>{lens?.label || i.kind}</span>
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${i.basis === 'fact' ? 'bg-emerald-900/50 text-emerald-300' : 'bg-fuchsia-900/40 text-fuchsia-200'}`} title={i.basis === 'fact' ? 'Stated in the source' : 'An interpretation built on the source sentence — labelled Analysis on the slide'}>{i.basis === 'fact' ? 'Fact' : 'Analysis'}</span>
          {i.term && <span className="rounded border border-slate-600 px-1.5 py-0.5 text-[10px] text-slate-300" title="Framework term">{i.term}</span>}
          <span className="ml-auto"><AddBtn on={inDeck('insight', key)} onClick={() => onAddInsight(i)} /></span>
        </div>
        <div className="text-[13px] font-semibold text-white">{i.title}</div>
        <div className="text-slate-300">{i.text}</div>
        {i.options?.length === 2 && <div className="flex gap-1.5"><span className="rounded bg-slate-800 px-1.5 py-0.5">A. {i.options[0]}</span><span className="text-slate-500">vs</span><span className="rounded bg-slate-800 px-1.5 py-0.5">B. {i.options[1]}</span></div>}
        {i.scene && <div className="text-[11px] text-slate-500">Scene (AI’s label): {i.scene}</div>}
        <div className="mt-auto flex items-center gap-2 text-[11px]">
          <span className="text-slate-500">{i.basis === 'fact' ? 'Source' : 'Based on'}:</span>
          <a href={i.url} target="_blank" rel="noreferrer" className="flex items-center gap-0.5 text-indigo-300 hover:text-white">{i.sourceKind === 'audience' ? 'Viewer · ' : ''}{i.outlet} <ExternalLink className="h-2.5 w-2.5" /></a>
          <button onClick={() => setProof(p => (p === key ? null : key))} className="text-slate-500 hover:text-white">{proof === key ? 'hide proof' : 'proof'}</button>
        </div>
        {proof === key && <blockquote className="border-l-2 border-fuchsia-500 pl-2 text-[11px] italic text-slate-400">“{i.quote}” — checked word for word in {i.outlet}</blockquote>}
      </div>
    );
  };

  return (
    <section className="rounded-xl border border-fuchsia-900/60 bg-gradient-to-b from-fuchsia-950/30 to-slate-900 p-3 text-xs space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <Brain className="h-4 w-4 text-fuchsia-300" />
        <span className="text-sm font-semibold text-white">Character intelligence</span>
        <span className="text-slate-400">— {name} through a researcher’s eyes: 12 research dimensions, discoveries and ideas for your audience</span>
        <button onClick={onRefresh} disabled={busy} title="Read the reviews again and look for more" className="ml-auto flex items-center gap-1 rounded-md bg-slate-800 px-2 py-1 text-slate-300 hover:bg-slate-700 disabled:opacity-40"><RefreshCw className="h-3 w-3" /> Dig again</button>
      </div>

      {busy && <p className="flex items-center gap-2 rounded-md bg-slate-950/60 p-2 text-slate-300"><Loader2 className="h-3.5 w-3.5 animate-spin text-fuchsia-300" /> Reading up to 12 reviews & interviews and Wikipedia’s notes, then two research passes (12 dimensions · discoveries & audience) and a word-for-word check of every item… the first time takes 3–4 minutes (then it’s saved).</p>}
      {error && <p className="text-amber-300">{error}</p>}
      {intel && (
        <>
          <p className={`text-[11px] ${intel.ai ? 'text-emerald-300' : 'text-amber-300'}`}>{intel.note}</p>
          {/* deck presets */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/50 p-2">
            <span className="font-semibold text-slate-200">Deck</span>
            {(Object.keys(DECK_LABEL) as DeckMode[]).map(m => (
              <button key={m} onClick={() => onDeck(m)} title={DECK_LABEL[m].hint} disabled={m !== 'story' && !ins.length && !intel.quiz.length}
                className={`rounded-md px-2.5 py-1 ${deck === m ? 'bg-fuchsia-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'} disabled:opacity-40`}>{DECK_LABEL[m].label}</button>
            ))}
            <span className="w-full text-[10px] text-slate-500">{deck ? DECK_LABEL[deck].hint : 'pick a ready mix — then add or remove anything below or in the slide strip'}</span>
          </div>

          <div className="grid gap-3 md:grid-cols-[190px_minmax(0,1fr)]">
            {/* the sections */}
            <nav className="space-y-2 md:max-h-[560px] md:overflow-y-auto md:pr-1">
              {(['dimensions', 'discoveries', 'audience'] as LensGroup[]).map(g => (
                <div key={g} className="space-y-0.5">
                  <button onClick={() => setSel(`group:${g}`)} className={`flex w-full items-center justify-between rounded-md border px-2 py-1 font-semibold ${GROUP_STYLE[g]} ${section === `group:${g}` ? 'ring-1 ring-white/40' : ''}`}>
                    {GROUP_LABEL[g]}<span>{ins.filter(i => i.group === g).length + (g === 'audience' ? intel.quiz.length + intel.takes.length : 0)}</span>
                  </button>
                  {LENSES.filter(l => l.group === g).map(l => navBtn(l.id, l.label, count(l.id), 'pl-3'))}
                  {g === 'audience' && <>{navBtn('quiz', 'Quiz', intel.quiz.length, 'pl-3')}{navBtn('takes', 'My takes', intel.takes.length, 'pl-3')}</>}
                </div>
              ))}
              <div className="space-y-0.5 border-t border-slate-800 pt-2">
                {navBtn('excerpts', 'Review excerpts', intel.excerpts.length)}
                {navBtn('sources', 'Sources read', intel.sources.filter(s => s.kind !== 'plot').length)}
              </div>
            </nav>

            {/* the section */}
            <div className="min-w-0 space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-[13px] font-semibold text-white">
                  {section.startsWith('group:') ? GROUP_LABEL[section.slice(6) as LensGroup] : section === 'quiz' ? 'Quiz' : section === 'takes' ? 'My takes' : section === 'excerpts' ? 'Review excerpts' : section === 'sources' ? 'Sources read' : LENSES.find(l => l.id === section)?.label}
                </span>
                <span className="text-[11px] text-slate-500">{LENSES.find(l => l.id === section)?.hint}</span>
                {!['excerpts', 'sources'].includes(section) && <button onClick={addAll} className="ml-auto flex items-center gap-1 rounded-md bg-slate-800 px-2 py-1 text-slate-300 hover:bg-slate-700"><Plus className="h-3 w-3" /> Add all here</button>}
              </div>

              {section === 'quiz' ? (
                <div className="grid gap-2 lg:grid-cols-2">
                  {!intel.quiz.length && <p className="text-slate-500">No quiz question could be proven by a source this time.</p>}
                  {intel.quiz.map(q => (
                    <div key={q.question} className="space-y-1.5 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
                      <div className="flex items-start gap-2"><HelpCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-300" /><span className="flex-1 text-[13px] font-semibold text-white">{q.question}</span><AddBtn on={inDeck('quiz', q.question)} onClick={() => onAddQuiz(q)} label="Add (2 slides)" /></div>
                      <div className="flex flex-wrap gap-1">{q.options.map((o, k) => <span key={o} className={`rounded px-1.5 py-0.5 ${o === q.answer ? 'bg-emerald-900/60 text-emerald-200' : 'bg-slate-800 text-slate-300'}`}>{'ABCD'[k]}. {o}</span>)}</div>
                      {q.why && <div className="text-slate-400">{q.why}</div>}
                      <div className="text-[11px] text-slate-500">Proof: “{q.quote.slice(0, 160)}{q.quote.length > 160 ? '…' : ''}” — <a href={q.url} target="_blank" rel="noreferrer" className="text-indigo-300 hover:text-white">{q.outlet}</a></div>
                    </div>
                  ))}
                </div>
              ) : section === 'takes' ? (
                <div className="space-y-2">
                  <p className="text-[11px] text-slate-500">Suggestions for <b>your</b> opinion, built on the research — marked “My opinion” on the slide. Rewrite them in your own voice.</p>
                  {intel.takes.map(t => (
                    <div key={t.text} className="flex items-start gap-2 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
                      <MessageSquareQuote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-fuchsia-300" />
                      <div className="flex-1"><div className="font-semibold text-white">{t.title}</div><div className="text-slate-300">{t.text}</div></div>
                      <AddBtn on={inDeck('take', t.text)} onClick={() => onAddTake(t)} />
                    </div>
                  ))}
                </div>
              ) : section === 'excerpts' ? (
                <div className="space-y-1.5">
                  <p className="text-[11px] text-slate-500">Sentences about {name} from the reviews, as written — hover one and press “Use →” to put it on the open slide (credit the outlet).</p>
                  {intel.excerpts.map((x, k) => (
                    <div key={k} className="group flex gap-2 rounded bg-slate-950/60 p-1.5 text-[11px] text-slate-300">
                      <span className="flex-1">{x.text} <a href={x.url} target="_blank" rel="noreferrer" className="text-slate-500 hover:text-white">— {x.outlet} ↗</a></span>
                      <button onClick={() => onUse(x.text)} className="shrink-0 self-start rounded bg-slate-800 px-1.5 py-0.5 text-[10px] opacity-0 group-hover:opacity-100 hover:bg-indigo-600">Use →</button>
                    </div>
                  ))}
                </div>
              ) : section === 'sources' ? (
                <div className="space-y-1">
                  {intel.sources.filter(s => s.kind !== 'plot').map(s => (
                    <a key={s.n} href={s.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded bg-slate-950/60 px-2 py-1.5 text-slate-300 hover:text-white">
                      {s.kind === 'wikipedia' ? <Library className="h-3.5 w-3.5 text-slate-500" /> : <FileText className="h-3.5 w-3.5 text-slate-500" />}
                      <span className="font-semibold">{s.outlet}</span><span className="text-slate-500">{s.kind === 'audience' ? 'viewer review' : s.kind}</span>
                      <span className="ml-auto truncate text-[10px] text-slate-600">{s.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 70)}</span>
                    </a>
                  ))}
                </div>
              ) : (
                <div className="grid gap-2 lg:grid-cols-2">
                  {!shown.length && <p className="text-slate-500">{busy ? '…' : 'Nothing the sources could back for this one — try “Dig again”, or another section.'}</p>}
                  {shown.map(card)}
                </div>
              )}
            </div>
          </div>
          <p className="flex items-center gap-1 text-[10px] text-slate-500"><Sparkles className="h-3 w-3" /> Every item is kept only if its sentence is found word for word in the article it names. Fact = the source states it; Analysis = an interpretation built on that sentence, labelled on the slide. Framework terms come only from your terminology library. Takes are your opinion. Still read the slides before posting.</p>
        </>
      )}
    </section>
  );
}
