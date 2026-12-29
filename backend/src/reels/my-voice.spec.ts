import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { runFfmpeg } from './colour.util';
import { cleanVoice, wavSecs } from './my-voice.util';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const FF: string = require('ffmpeg-static');
/** Windows' own voice stands in for a person: 1.5 s of quiet, the words, 2 s of quiet */
const say = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SetOutputToWaveFile('OUT'); $s.Speak('Clint Eastwood made this film when he was seventy eight'); $s.Dispose()`;

(process.platform === 'win32' ? describe : describe.skip)('your own voice', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'myvoice-spec-'));
  const rec = path.join(dir, 'rec.webm');
  let words = 0;
  beforeAll(async () => {
    const w = path.join(dir, 'say.wav');
    await runFfmpeg('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', say.replace('OUT', w)], dir, true);
    await runFfmpeg(FF, ['-y', '-i', w, '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', path.join(dir, 'w.wav')], dir);
    words = wavSecs(path.join(dir, 'w.wav'));
    await runFfmpeg(FF, ['-y', '-i', w, '-f', 'lavfi', '-i', 'anoisesrc=a=0.002:c=pink:r=48000', '-filter_complex', '[0:a]aresample=48000,adelay=1500,apad=pad_dur=2[a];[a][1:a]amix=inputs=2:duration=first:normalize=0', '-c:a', 'libopus', rec], dir);
  }, 60000);
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
  it('takes the quiet around the words away', async () => {
    const v = await cleanVoice(FF, rec, fs.mkdtempSync(path.join(dir, 'a-')));
    expect(words).toBeGreaterThan(2);
    expect(v!.secs).toBeGreaterThan(words - 1); expect(v!.secs).toBeLessThan(words + 0.6);
  }, 60000);
  it('keeps the quiet at the start of one long take, so it stays in time', async () => {
    const v = await cleanVoice(FF, rec, fs.mkdtempSync(path.join(dir, 'b-')), true);
    expect(v!.secs).toBeGreaterThan(words + 0.7); expect(v!.secs).toBeLessThan(words + 2.2);
  }, 60000);
  it('says so when nothing was spoken', async () => {
    const q = path.join(dir, 'q.wav');
    await runFfmpeg(FF, ['-y', '-f', 'lavfi', '-i', 'anoisesrc=a=0.002:c=pink:r=48000:d=3', q], dir);
    expect(await cleanVoice(FF, q, fs.mkdtempSync(path.join(dir, 'c-')))).toBeNull();
  }, 60000);
});
