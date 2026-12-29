/**
 * Where a pick came from is never said on a post. New texts don't; posts made earlier still hold the app's old wordings,
 * so those (and only those, word for word) are read as the new ones.
 */
const OLD: Array<[RegExp, string]> = [
  [/^(Ranked from many sources)$/, 'Worth your time'], [/^By critics’ ratings$/, 'Highly acclaimed'], [/^By audience ratings$/, 'Easy to love'], [/^From channels, viewers, papers and polls$/, 'Everyone is naming these'],
  [/^(Rotten Tomatoes|Rated on IMDb)$/, 'Top rated'], [/^IMDb \+ Rotten Tomatoes$/, 'Loved by all'], [/^Critics’ choice$/, 'Highly acclaimed'], [/^On a famous list$/, 'All-time greats'], [/^Critics vs audience$/, 'Worth a debate'],
  [/^films to remember, picked by critics and audiences$/, 'films to remember'], [/^picked by critics and audiences$/, 'handpicked, all worth your time'], [/^each on three or more of the world’s lists and awards$/, 'loved all over the world'],
  [/^(\d+) critic favourites most people missed$/, '$1 brilliant films most people missed'],
  [/^(.*)Gems Critics Loved \(90%\+ on Rotten Tomatoes\)$/, '$1Brilliant Gems Few People Know'], [/^(.*)Horror Movies Critics Loved \(Rotten Tomatoes\)$/, '$1Brilliant Horror Movies'],
  [/^(\d+ (?:More )?)(.*)with 95%\+ on Rotten Tomatoes$/, '$1Nearly Perfect $2'], [/^(.*)Loved by Audiences & Critics$/, '$1Everyone Loves'], [/^(.*) with a Perfect 100% on Rotten Tomatoes$/, '$1 With a Perfect Score'],
  [/^(.*Highest-Rated .*) on IMDb$/, '$1'], [/^(.*) Reviewers Are Praising$/, '$1 Worth All the Praise'], [/^(.*) Reviewers Say Are Worth It$/, '$1 That Are Worth It'],
  [/^(.*) Critics Won’t Stop Praising$/, '$1 Worth Every Bit of the Praise'], [/^(.*) Critics Agree On$/, '$1 That Earned Every Bit of the Praise'],
  [/^(.*) Critics Loved More Than We Did$/, '$1 to Argue About'], [/^(.*) the Crowd Loved and Critics Didn’t$/, '$1 to Argue About'],
  [/^(.*) Critics Love\b(.*)$/, '$1 Worth the Praise$2'], [/^(.*) the Audience Loves\b(.*)$/, '$1 You’ll Love$2'],
  [/^(.*) Critics Really Like$/, '$1 That Are Really Good'], [/^(.*) Critics Fell For Too$/, '$1 Worth Falling For'], [/^(.*) Critics Really Respect$/, '$1 That Are Real Cinema'],
];
export const noSource = (s: string): string => { const hit = OLD.find(([re]) => re.test(s)); return hit ? s.replace(hit[0], hit[1]).trim() : s; };
/** a post (or an idea for one) with its three texts read that way */
export function cleanTexts<T extends { kicker?: string | null; heading?: string | null; subheading?: string | null; sub?: string | null }>(p: T): T {
  const out = { ...p };
  for (const k of ['kicker', 'heading', 'subheading', 'sub'] as const) if (typeof out[k] === 'string') (out as Record<string, unknown>)[k] = noSource(out[k] as string);
  // a special made from a famous list said which one ("From …")
  const id = String((p as { templateId?: string }).templateId || (p as { id?: string }).id || '');
  for (const k of ['subheading', 'sub'] as const) if (/^(special-)?list-/.test(id) && /^From /.test(out[k] || '')) (out as Record<string, unknown>)[k] = 'every one of them worth it';
  return out;
}
