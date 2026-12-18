import * as fs from 'node:fs';
import * as zlib from 'node:zlib';

/**
 * A plain ZIP (files stored as they are — MP4 / MP3 are already compressed) written straight to disk, no extra package.
 * Names are UTF-8 (Tamil / emoji names survive). Each file must be under 4 GB, the whole ZIP too.
 */
export async function writeZip(out: string, files: Array<{ src: string; name: string }>): Promise<number> {
  const fd = fs.openSync(out, 'w');
  const central: Buffer[] = [];
  let offset = 0;
  const write = (b: Buffer) => { fs.writeSync(fd, b); offset += b.length; };
  const { time, date } = dosTime(new Date());
  try {
    for (const f of files) {
      const data = fs.readFileSync(f.src);
      const name = Buffer.from(f.name, 'utf8');
      const crc = zlib.crc32(data) >>> 0;
      const at = offset;
      const local = Buffer.alloc(30);
      local.writeUInt32LE(0x04034b50, 0);
      local.writeUInt16LE(20, 4); // version needed
      local.writeUInt16LE(0x0800, 6); // UTF-8 names
      local.writeUInt16LE(0, 8); // stored
      local.writeUInt16LE(time, 10);
      local.writeUInt16LE(date, 12);
      local.writeUInt32LE(crc, 14);
      local.writeUInt32LE(data.length, 18);
      local.writeUInt32LE(data.length, 22);
      local.writeUInt16LE(name.length, 26);
      local.writeUInt16LE(0, 28);
      write(local);
      write(name);
      write(data);
      const c = Buffer.alloc(46);
      c.writeUInt32LE(0x02014b50, 0);
      c.writeUInt16LE(20, 4); // made by
      c.writeUInt16LE(20, 6);
      c.writeUInt16LE(0x0800, 8);
      c.writeUInt16LE(0, 10);
      c.writeUInt16LE(time, 12);
      c.writeUInt16LE(date, 14);
      c.writeUInt32LE(crc, 16);
      c.writeUInt32LE(data.length, 20);
      c.writeUInt32LE(data.length, 24);
      c.writeUInt16LE(name.length, 28);
      c.writeUInt32LE(at, 42);
      central.push(c, name);
    }
    const cdStart = offset;
    for (const b of central) write(b);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(files.length, 8);
    end.writeUInt16LE(files.length, 10);
    end.writeUInt32LE(offset - cdStart, 12);
    end.writeUInt32LE(cdStart, 16);
    write(end);
    return offset;
  } finally {
    fs.closeSync(fd);
  }
}

function dosTime(d: Date) {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

/** A file name that works on Windows, Android and iPhone: "07 - Vadivelu shock.mp4". */
export function exportName(n: number, name: string, ext: string, width = 2): string {
  const clean = (name || 'clip').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).replace(/[. ]+$/, '') || 'clip';
  return `${String(n).padStart(width, '0')} - ${clean}.${ext}`;
}

/**
 * Upload file names arrive read as Latin-1, so "🔥 15+ Trending" shows as "ðŸ”¥ 15+ Trending" (and Tamil breaks too).
 * Read them again as UTF-8 when that's what they were; anything else is left as it is.
 */
export function fixName(s: string): string {
  if (!s || !/[\u0080-ÿ]/.test(s) || /[^\u0000-ÿ]/.test(s)) return s;
  const u = Buffer.from(s, 'latin1').toString('utf8');
  return u.includes('�') ? s : u;
}

export interface ExportFile { src: string; folder: string; name: string; /** folder/name inside the ZIP */ path: string; type: string; label: string }

/** A folder name that works everywhere (no slashes, no trailing dots). */
export function exportFolder(name: string): string {
  return (name || 'Files').normalize('NFC').replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).replace(/[. ]+$/, '') || 'Files';
}

/** Inside an exported library ZIP: what each file is, so importing it again keeps names, groups, moods and licences. */
export const PACK_MANIFEST = 'library.json';
export interface PackEntry { path: string; id: string; kind: 'clip' | 'sound' | 'sticker'; name: string; cat: string; tags: string[]; license: string; source: string; credit?: string; secs?: number }
/** The list in a library ZIP (null when the ZIP isn't one of ours). Every field is checked — the file could come from anywhere. */
export function readManifest(data?: Uint8Array): PackEntry[] | null {
  if (!data?.length) return null;
  try {
    const j = JSON.parse(Buffer.from(data).toString('utf8')) as { app?: unknown; items?: unknown };
    if (j.app !== 'cineai-library' || !Array.isArray(j.items)) return null;
    const str = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
    return (j.items as Array<Record<string, unknown>>).slice(0, 5000).flatMap(x => {
      const kind = x?.kind;
      if ((kind !== 'clip' && kind !== 'sound' && kind !== 'sticker') || typeof x.path !== 'string' || !/^[\w-]{3,90}$/.test(str(x.id, 100))) return [];
      return [{
        path: x.path, id: str(x.id, 90), kind, name: str(x.name, 60) || 'Imported', cat: str(x.cat, 80) || 'Imported', tags: Array.isArray(x.tags) ? x.tags.filter((t): t is string => typeof t === 'string').slice(0, 30) : [],
        license: str(x.license, 300) || 'Your own file — make sure you have the rights', source: str(x.source, 20), credit: str(x.credit, 300) || undefined, secs: Number.isFinite(Number(x.secs)) && Number(x.secs) > 0 ? Number(x.secs) : undefined,
      }];
    });
  } catch { return null; }
}
