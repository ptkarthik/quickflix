import { BadRequestException, Injectable, Logger, NotFoundException, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { pipeline } from 'node:stream/promises';
import * as zlib from 'node:zlib';
import { PrismaService } from '../prisma/prisma.service';
import { writeZip } from '../reels/zip.util';
import { backupName, dbFile, isBackup, isOwnWork, madeAt, tooMany } from './backup.util';

const DATA = path.join(process.cwd(), 'data');
const DIR = path.join(DATA, 'backups');
const DAY = 24 * 3600 * 1000;
const SPARE = 1e9;

/** A copy of the posts every day, checked before it counts. It holds no keys: those are only in backend/.env. */
@Injectable()
export class BackupService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(BackupService.name);
  private timers: NodeJS.Timeout[] = [];
  private busy: Promise<unknown> | null = null;
  private problem: string | null = null;
  constructor(private readonly prisma: PrismaService) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test') return;
    // leftovers of a copy that was interrupted
    try { for (const f of fs.readdirSync(DIR)) if (f.startsWith('.making-')) fs.rmSync(path.join(DIR, f), { force: true }); } catch { /* no copies yet */ }
    const check = () => { if (Date.now() - (this.list()[0]?.at || 0) >= DAY && !this.busy) this.make().catch(() => undefined); };
    this.timers = [setTimeout(check, 3 * 60000), setInterval(check, 30 * 60000)] as NodeJS.Timeout[];
  }
  onModuleDestroy() { this.timers.forEach(t => clearTimeout(t)); }

  list() {
    let names: string[] = [];
    try { names = fs.readdirSync(DIR).filter(isBackup); } catch { /* none yet */ }
    return names.map(name => ({ name, at: madeAt(name), size: fs.statSync(path.join(DIR, name)).size })).sort((a, b) => b.at - a.at);
  }
  state() { return { copies: this.list(), busy: !!this.busy, problem: this.problem }; }

  private one<T>(job: () => Promise<T>): Promise<T> {
    if (this.busy) throw new BadRequestException('A backup is being made right now. Try again in a minute.');
    const p = job();
    this.busy = p;
    return p.finally(() => { this.busy = null; });
  }

  private room(need: number) {
    const s = fs.statfsSync(DATA), free = s.bavail * s.bsize;
    if (free < need + SPARE) throw new BadRequestException(`There isn’t enough room for a backup: ${(free / 1e9).toFixed(1)} GB is free and ${((need + SPARE) / 1e9).toFixed(1)} GB is needed.`);
  }
  private dbSize(): number {
    const f = dbFile(process.env.DATABASE_URL, path.join(process.cwd(), 'prisma'), path.join, path.isAbsolute);
    try { return f ? fs.statSync(f).size : 0; } catch { return 0; }
  }

  /** a whole, consistent copy while the app goes on working; opened and checked before it is used */
  private async copyDb(to: string) {
    fs.mkdirSync(DIR, { recursive: true });
    fs.rmSync(to, { force: true });
    await this.prisma.$executeRawUnsafe(`VACUUM INTO '${to.replace(/\\/g, '/').replace(/'/g, "''")}'`);
    const db = new PrismaClient({ datasources: { db: { url: `file:${to.replace(/\\/g, '/')}` } } });
    try {
      const [r] = await db.$queryRawUnsafe<Array<{ quick_check: string }>>('PRAGMA quick_check');
      if (r?.quick_check !== 'ok') throw new Error('the copy is damaged');
      await db.readyPost.count();
    } finally { await db.$disconnect(); }
  }

  make() {
    return this.one(async () => {
      const raw = path.join(DIR, `.making-${process.pid}.db`), gz = `${raw}.gz`;
      try {
        this.room(this.dbSize() * 1.5);
        await this.copyDb(raw);
        await pipeline(fs.createReadStream(raw), zlib.createGzip({ level: 6 }), fs.createWriteStream(gz));
        const name = backupName(new Date());
        fs.renameSync(gz, path.join(DIR, name));
        for (const old of tooMany(this.list().map(x => x.name))) fs.rmSync(path.join(DIR, old), { force: true });
        this.problem = null;
        this.logger.log(`[Backup] ${name} (${(fs.statSync(path.join(DIR, name)).size / 1e6).toFixed(0)} MB)`);
        return { name };
      } catch (e) {
        this.problem = (e as Error).message;
        this.logger.warn(`[Backup] not made: ${this.problem}`);
        throw e;
      } finally { for (const f of [raw, gz]) fs.rmSync(f, { force: true }); }
    });
  }

  /** Everything of your own in one ZIP. Unpacked into the backend folder of another computer, all of it is in its place. */
  whole() {
    return this.one(async () => {
      const id = `${process.pid}-${Date.now()}`, raw = path.join(DIR, `.making-${id}.db`), out = path.join(DIR, `.making-${id}.zip`);
      const own = fs.readdirSync(DATA, { recursive: true, withFileTypes: true }).filter(e => e.isFile())
        .map(e => path.join(e.parentPath, e.name)).map(src => ({ src, rel: path.relative(DATA, src).split(path.sep).join('/') })).filter(f => isOwnWork(f.rel));
      const uploads = path.join(process.cwd(), 'uploads');
      const pictures = !fs.existsSync(uploads) ? [] : fs.readdirSync(uploads, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.join(e.parentPath, e.name));
      try {
        const files = [...own.map(f => ({ src: f.src, name: `data/${f.rel}` })), ...pictures.map(src => ({ src, name: `uploads/${path.relative(uploads, src).split(path.sep).join('/')}` }))];
        const size = files.reduce((n, f) => n + fs.statSync(f.src).size, 0) + this.dbSize();
        if (size > 3.9e9) throw new BadRequestException('Your own files are over 4 GB, too much for one ZIP. Copy the data folder by hand instead.');
        this.room(size + this.dbSize());
        await this.copyDb(raw);
        await writeZip(out, [{ src: raw, name: 'prisma/dev.db' }, ...files]);
        return { path: out, name: `cineai-backup-${backupName(new Date()).slice(6, 16)}.zip` };
      } catch (e) { fs.rmSync(out, { force: true }); throw e; } finally { fs.rmSync(raw, { force: true }); }
    });
  }

  file(name: string) {
    if (!isBackup(name) || !fs.existsSync(path.join(DIR, name))) throw new NotFoundException('That backup is gone.');
    return path.join(DIR, name);
  }
}
