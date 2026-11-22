import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { unzipSync } from 'fflate';
import { exportName, writeZip } from './zip.util';

describe('clip export ZIP', () => {
  it('writes a ZIP any unzipper can read (UTF-8 names, exact bytes)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zip-'));
    const a = path.join(dir, 'a.bin');
    const b = path.join(dir, 'b.bin');
    fs.writeFileSync(a, Buffer.from('hello clip'));
    fs.writeFileSync(b, Buffer.alloc(70000, 7));
    const out = path.join(dir, 'x.zip');
    await writeZip(out, [{ src: a, name: '01 - வடிவேலு.mp4' }, { src: b, name: '02 - shock.mp3' }]);
    const files = unzipSync(fs.readFileSync(out));
    expect(Object.keys(files)).toEqual(['01 - வடிவேலு.mp4', '02 - shock.mp3']);
    expect(Buffer.from(files['01 - வடிவேலு.mp4']).toString()).toBe('hello clip');
    expect(files['02 - shock.mp3'].length).toBe(70000);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('names files safely and in order', () => {
    expect(exportName(7, 'Why? / "Shock"', 'mp4')).toBe('07 - Why Shock.mp4');
    expect(exportName(3, '', 'mp3', 3)).toBe('003 - clip.mp3');
  });
});

describe('export folders & names', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { exportFolder, fixName } = require('./zip.util');
  it('repairs upload names read as Latin-1, leaves good names alone', () => {
    const garbled = Buffer.from('🔥 15+ Trending வடிவேலு', 'utf8').toString('latin1');
    expect(fixName(garbled)).toBe('🔥 15+ Trending வடிவேலு');
    expect(fixName('Café')).toBe('Café');
    expect(fixName('🔥 already fine')).toBe('🔥 already fine');
  });
  it('makes safe folder names', () => {
    expect(exportFolder('Top 10: viral / sounds?')).toBe('Top 10 viral sounds');
    expect(exportFolder('')).toBe('Files');
  });
});
