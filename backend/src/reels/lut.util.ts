/** Your own colour tables (.cube files, as every pro video program uses them), kept in data/library/luts. */
import { createHash } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

const DIR = path.join(process.cwd(), 'data', 'library', 'luts');
export interface LutInfo { id: string; name: string; /** the nearest simple colour change (3 rows of r, g, b, offset) for the live preview */ matrix: number[] }
export const lutFile = (id: string): string | null => { const f = path.join(DIR, `${id}.cube`); return /^[0-9a-f]{16}$/.test(id) && fs.existsSync(f) ? f : null; };

/** Checks a .cube and works out the nearest matrix (least squares over its points). null = not a 3D colour table. */
export function readCube(text: string): { title: string; matrix: number[] } | null {
  const n = Number(/^\s*LUT_3D_SIZE\s+(\d+)/m.exec(text)?.[1]);
  if (!(n >= 2 && n <= 128)) return null;
  const rows = text.split(/\r?\n/).filter(l => /^\s*-?[\d.]/.test(l)).map(l => l.trim().split(/\s+/).map(Number));
  if (rows.length !== n * n * n || rows.some(r => r.length < 3 || r.some(v => !Number.isFinite(v)))) return null;
  // normal equations for out = M · [r g b 1]
  const A = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
  const B = Array.from({ length: 4 }, () => [0, 0, 0]);
  rows.forEach((o, i) => {
    const x = [(i % n) / (n - 1), (Math.floor(i / n) % n) / (n - 1), Math.floor(i / (n * n)) / (n - 1), 1];
    for (let a = 0; a < 4; a++) { for (let b = 0; b < 4; b++) A[a][b] += x[a] * x[b]; for (let c = 0; c < 3; c++) B[a][c] += x[a] * o[c]; }
  });
  for (let i = 0; i < 4; i++) {
    const p = A[i][i];
    for (let j = 0; j < 4; j++) A[i][j] /= p;
    for (let c = 0; c < 3; c++) B[i][c] /= p;
    for (let k = 0; k < 4; k++) if (k !== i) { const m = A[k][i]; for (let j = 0; j < 4; j++) A[k][j] -= m * A[i][j]; for (let c = 0; c < 3; c++) B[k][c] -= m * B[i][c]; }
  }
  const matrix = [0, 1, 2].flatMap(c => [0, 1, 2, 3].map(a => Math.round(B[a][c] * 1e4) / 1e4));
  return { title: /^\s*TITLE\s+"([^"]*)"/m.exec(text)?.[1] || '', matrix };
}

export function saveLut(buf: Buffer, fileName: string): LutInfo | null {
  const text = buf.toString('utf8');
  const c = readCube(text);
  if (!c) return null;
  const id = createHash('sha256').update(text).digest('hex').slice(0, 16);
  fs.mkdirSync(DIR, { recursive: true });
  const info: LutInfo = { id, name: (c.title || path.basename(fileName).replace(/\.cube$/i, '')).slice(0, 60), matrix: c.matrix };
  fs.writeFileSync(path.join(DIR, `${id}.cube`), text);
  fs.writeFileSync(path.join(DIR, `${id}.json`), JSON.stringify(info));
  return info;
}
export function listLuts(): LutInfo[] {
  if (!fs.existsSync(DIR)) return [];
  return fs.readdirSync(DIR).filter(f => f.endsWith('.json')).flatMap(f => { try { return [JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')) as LutInfo]; } catch { return []; } });
}
