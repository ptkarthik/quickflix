/**
 * The slides after the post's titles changed (one added, taken out or moved): each title keeps the slides about it right
 * behind it, a new title lands where it stands in the list, your other slides stay behind the slide they followed.
 * `order` = the slides as they were, `titles` = the titles' new order, `ownerOf` = the title a slide is about.
 */
export function followTitles(order: string[], titles: string[], ownerOf: (key: string) => string | undefined): string[] {
  const start: string[] = [];
  const groups = new Map<string, string[]>();
  let now = start;
  for (const k of order) {
    if (k === 'outro') continue;
    if (k.startsWith('t:')) { now = [k]; groups.set(k.slice(2), now); } else {
      const owner = ownerOf(k);
      // a slide about another title goes along with that title
      (owner && groups.get(owner) ? groups.get(owner)! : now).push(k);
    }
  }
  // your own slides behind a title that's gone stay, behind the title before it
  const keep = new Set(titles);
  let last = start;
  for (const [id, g] of groups) {
    if (keep.has(id)) last = g;
    else last.push(...g.slice(1).filter(k => ownerOf(k) !== id));
  }
  return [...start, ...titles.flatMap(id => groups.get(id) || [`t:${id}`]), ...(order.includes('outro') ? ['outro'] : [])];
}
export const movedTo = <T,>(list: T[], from: number, to: number): T[] => {
  const n = [...list];
  const [x] = n.splice(from, 1);
  n.splice(to, 0, x);
  return n;
};
