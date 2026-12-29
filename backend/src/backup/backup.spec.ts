import * as path from 'node:path';
import { backupName, dbFile, isBackup, isOwnWork, madeAt, tooMany } from './backup.util';

const at = (daysAgo: number, h = 12) => new Date(2026, 11, 29 - daysAgo, h, 5);

describe('daily backups', () => {
  it('names say when', () => {
    const n = backupName(at(0));
    expect(n).toBe('posts-2026-12-29-1205.db.gz');
    expect(madeAt(n)).toBe(at(0).getTime());
    for (const x of ['../dev.db', 'posts-2026-12-29-1205.db', '.making-1.db.gz']) expect(isBackup(x)).toBe(false);
  });
  it('keeps a week of days and then one a week', () => {
    const all = Array.from({ length: 60 }, (_, i) => backupName(at(i)));
    const gone = tooMany(all), kept = all.filter(n => !gone.includes(n));
    expect(kept.slice(0, 7)).toEqual(all.slice(0, 7));
    expect(kept).toHaveLength(11);
    expect(tooMany(all.slice(0, 7))).toEqual([]);
  });
  it('several on one day count as one, the newest stays', () => {
    const day = [9, 12, 18].map(h => backupName(at(0, h)));
    expect(tooMany([...day, backupName(at(1))]).sort()).toEqual(day.slice(0, 2));
  });
  it('never deletes a file that is not its own', () => expect(tooMany(['notes.txt', 'dev.db'])).toEqual([]));
  it('takes own work, not downloads or secrets', () => {
    for (const x of ['signature/title.mp4', 'library/cuts/a/1.mp4', 'fun/sounds/a.mp3', 'growth/numbers.json']) expect([x, isOwnWork(x)]).toEqual([x, true]);
    for (const x of ['library/trailers/a/video.mp4', 'imdb/x.tsv', 'backups/a.gz', 'phone-inbox/token.json', 'instagram-token.json', '.instagram-token.json', 'specials/facts.json.tmp']) expect([x, isOwnWork(x)]).toEqual([x, false]);
  });
  it('finds the database', () => {
    expect(dbFile('file:./dev.db', '/app/prisma', path.posix.join, path.posix.isAbsolute)).toBe('/app/prisma/dev.db');
    expect(dbFile('file:/db/dev.db', '/app/prisma', path.posix.join, path.posix.isAbsolute)).toBe('/db/dev.db');
  });
});
