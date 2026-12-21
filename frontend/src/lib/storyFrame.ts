/**
 * Instagram Story versions (1080×1920) of any post picture (1080×1350 slides, 1080×1080 squares …):
 * the picture is centred on a blurred, darkened copy of itself, with an optional line on top
 * ("New post 👇 tap to see") and your handle at the bottom. Pure canvas — no server, no AI.
 */
import { JPEG_QUALITY } from './snapshot';

export const STORY_W = 1080;
export const STORY_H = 1920;

export interface StoryFrameOpts {
  /** line above the picture (empty = none) */
  top?: string;
  /** line below the picture, e.g. your handle (empty = none) */
  bottom?: string;
  /** accent colour for the top pill */
  accent?: string;
}

const loadImage = (blob: Blob) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read the picture')); };
    img.src = url;
  });

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** One picture → one 1080×1920 Story JPEG. */
export async function storyFrame(blob: Blob, opts: StoryFrameOpts = {}): Promise<Blob> {
  const img = await loadImage(blob);
  const c = document.createElement('canvas');
  c.width = STORY_W;
  c.height = STORY_H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, STORY_W, STORY_H);

  // blurred backdrop (cover)
  const cover = Math.max(STORY_W / img.width, STORY_H / img.height) * 1.15;
  ctx.save();
  ctx.filter = 'blur(48px) brightness(0.45) saturate(1.2)';
  ctx.drawImage(img, (STORY_W - img.width * cover) / 2, (STORY_H - img.height * cover) / 2, img.width * cover, img.height * cover);
  ctx.restore();

  // the picture itself at its own size (1080 wide posts fit as they are): shrinking it by even a little re-draws every
  // letter between pixels, and that is what made Story text soft. Only a picture too big for the Story is shrunk.
  const w = Math.min(img.width, STORY_W);
  const h = Math.round((img.height / img.width) * w);
  const maxH = STORY_H - 420;
  const k = h > maxH ? maxH / h : 1;
  const pw = Math.round(w * k);
  const ph = Math.round(h * k);
  const x = Math.round((STORY_W - pw) / 2);
  const y = Math.round((STORY_H - ph) / 2);
  // edge to edge: square corners (rounded ones would cut the picture's own corners off)
  const r = pw >= STORY_W ? 0 : 28;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 60;
  ctx.shadowOffsetY = 20;
  roundRect(ctx, x, y, pw, ph, r);
  ctx.fillStyle = '#000';
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, x, y, pw, ph, r);
  ctx.clip();
  ctx.drawImage(img, x, y, pw, ph);
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const font = (size: number) => `800 ${size}px Poppins, "Segoe UI", "Noto Sans Tamil", sans-serif`;
  if (opts.top?.trim()) {
    ctx.font = font(46);
    const text = opts.top.trim();
    const tw = Math.min(STORY_W - 120, ctx.measureText(text).width + 80);
    const ty = Math.max(70, y - 110);
    roundRect(ctx, (STORY_W - tw) / 2, ty - 42, tw, 84, 42);
    ctx.fillStyle = opts.accent || '#e11d74';
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(text, STORY_W / 2, ty, STORY_W - 160);
  }
  if (opts.bottom?.trim()) {
    ctx.font = font(40);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillText(opts.bottom.trim(), STORY_W / 2, Math.min(STORY_H - 90, y + ph + 100), STORY_W - 160);
  }
  URL.revokeObjectURL(img.src);
  return await new Promise<Blob>((resolve, reject) => c.toBlob(b => (b ? resolve(b) : reject(new Error('Could not make the Story picture'))), 'image/jpeg', JPEG_QUALITY));
}

/** Every picture of a post → Story frames (same order). */
export async function storyFrames(blobs: Blob[], opts: StoryFrameOpts = {}): Promise<Blob[]> {
  const out: Blob[] = [];
  for (const b of blobs) out.push(await storyFrame(b, opts));
  return out;
}
