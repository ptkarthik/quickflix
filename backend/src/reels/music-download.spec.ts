import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { MUSIC_LIBRARY } from './reels.util';

describe('music from the library', () => {
  const home = process.cwd();
  const real = global.fetch;
  let dir = '';
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-')); process.chdir(dir); jest.resetModules(); });
  afterEach(() => { process.chdir(home); global.fetch = real; fs.rmSync(dir, { recursive: true, force: true }); });

  it('is downloaded once when the timeline and the Reel ask together', async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { ReelsService } = require('./reels.service');
    const get = jest.fn(async () => { await new Promise(r => setTimeout(r, 50)); return new Response(Buffer.alloc(60000, 1)); });
    global.fetch = get as unknown as typeof fetch;
    const s = new ReelsService();
    const id = MUSIC_LIBRARY[0].id;
    const [a, b] = await Promise.all([s.trackFile(id), s.trackFile(id)]);
    expect(a).toBe(b);
    expect(get).toHaveBeenCalledTimes(1);
    expect(fs.readdirSync(path.dirname(a))).toEqual([`${id}.mp3`]);
  });

  it('a file that can’t be replaced because it is being played is used as it is', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { keepFile } = require('./keep-file.util');
    fs.writeFileSync('song.mp3', 'song');
    fs.writeFileSync('song.part', 'song');
    const open = fs.openSync('song.mp3', 'r');
    try { keepFile('song.part', 'song.mp3'); } finally { fs.closeSync(open); }
    expect(fs.readFileSync('song.mp3', 'utf8')).toBe('song');
    expect(fs.existsSync('song.part')).toBe(false);
  });
});
