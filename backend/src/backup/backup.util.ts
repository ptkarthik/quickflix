/** "posts-2026-12-29-1830.db.gz" */
const NAME = /^posts-(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})\.db\.gz$/;
const two = (n: number) => String(n).padStart(2, '0');

export const backupName = (d: Date) => `posts-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}.db.gz`;
export const isBackup = (name: string) => NAME.test(name);
export function madeAt(name: string): number {
  const m = NAME.exec(name);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime() : 0;
}

const day = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };

/** Which old copies go: the newest of each of the last `days` days stays, and one a week for `weeks` weeks before that. */
export function tooMany(names: string[], days = 7, weeks = 4): string[] {
  const list = names.filter(isBackup).sort((a, b) => madeAt(b) - madeAt(a));
  const keep = new Set<string>(), seen = new Set<string>();
  for (const n of list) {
    const d = day(madeAt(n));
    if (seen.has(d)) continue;
    if (seen.size >= days) break;
    seen.add(d); keep.add(n);
  }
  const older = list.filter(n => !keep.has(n) && !seen.has(day(madeAt(n))));
  let last = Math.min(...[...keep].map(madeAt)), left = weeks;
  for (const n of older) {
    if (!left) break;
    if (last - madeAt(n) < 6.5 * 86400000) continue;
    keep.add(n); last = madeAt(n); left--;
  }
  return list.filter(n => !keep.has(n));
}

/** The app fetches or makes these again by itself, or they are links and copies that only live for a day or two. */
const FETCHED = ['backups', 'imdb', 'models', 'handoff', 'handoff-formats', 'phone-inbox', 'phone-camera', 'reel-queue', 'library/trailers', 'library/thumbs', 'characters/wiki', 'fun/tmp'];
/** `rel` = the path inside data/, with "/" */
export const isOwnWork = (rel: string) => !FETCHED.some(f => rel === f || rel.startsWith(`${f}/`)) && !/(^|\/)[^/]*token[^/]*\.json$|\.tmp$/i.test(rel);

/** where the database file is, from DATABASE_URL (a relative path counts from backend/prisma) */
export function dbFile(url: string | undefined, prismaDir: string, join: (...p: string[]) => string, isAbsolute: (p: string) => boolean): string | null {
  const m = /^file:([^?]+)/.exec(url || '');
  return !m ? null : isAbsolute(m[1]) ? m[1] : join(prismaDir, m[1]);
}
