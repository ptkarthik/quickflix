import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

/** The voices for a voice-over: a name you see → Gemini's voice, and the Windows voice when no AI answers. */
export const SPEAK_VOICES: Record<string, { gemini: string; label: string }> = {
  warm: { gemini: 'Kore', label: 'Warm' },
  deep: { gemini: 'Charon', label: 'Deep' },
  bright: { gemini: 'Puck', label: 'Bright' },
  hype: { gemini: 'Fenrir', label: 'Hype' },
  calm: { gemini: 'Aoede', label: 'Calm' },
};
const MODELS = ['gemini-2.5-flash-preview-tts', 'gemini-2.5-flash-tts', 'gemini-2.5-pro-preview-tts'];

/** Speech from Gemini (free key): 24 kHz mono 16-bit PCM, or null. Any language it can read. */
export async function geminiSpeak(text: string, voice: string, style: string, fetchImpl: typeof fetch = fetch): Promise<{ pcm: Buffer; model: string } | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const say = style ? `Say it ${style}: ${text}` : text;
  for (const model of MODELS) {
    try {
      const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(90000),
        body: JSON.stringify({ contents: [{ parts: [{ text: say }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } } }),
      });
      if (!res.ok) continue;
      const body = (await res.json().catch(() => ({}))) as { candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { data?: string } }> } }> };
      const data = body.candidates?.[0]?.content?.parts?.find(p => p.inlineData?.data)?.inlineData?.data;
      if (data) return { pcm: Buffer.from(data, 'base64'), model };
    } catch { /* next */ }
  }
  return null;
}

/** Windows' own voice (no internet, English): a WAV, or null elsewhere. */
export function windowsSpeak(text: string, out: string): Promise<boolean> {
  if (process.platform !== 'win32') return Promise.resolve(false);
  const file = path.join(os.tmpdir(), `cineai-say-${process.pid}-${Date.now()}.txt`);
  fs.writeFileSync(file, text, 'utf8');
  const ps = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.Rate = 0; $s.SetOutputToWaveFile('${out.replace(/'/g, "''")}'); $s.Speak([IO.File]::ReadAllText('${file.replace(/'/g, "''")}')); $s.Dispose()`;
  return new Promise(resolve => {
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true });
    const timer = setTimeout(() => p.kill(), 60000);
    p.on('error', () => resolve(false));
    p.on('close', c => { clearTimeout(timer); fs.rm(file, { force: true }, () => null); resolve(c === 0 && fs.existsSync(out) && fs.statSync(out).size > 1000); });
  });
}
