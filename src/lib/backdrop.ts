/**
 * 背景亮度采样：把当前背景帧缩到 48×27 的小画布，按卡片所在的视口矩形求平均亮度，
 * 用来决定这张卡上的字该用浅色还是深色。
 * 只做「够用」的精度：不追求色彩科学，只要能分清深底 / 浅底。
 */

export interface BackdropSource {
  /** 把当前背景帧按 cover 语义画满目标画布；没有可用帧时返回 false */
  paint: (ctx: CanvasRenderingContext2D, width: number, height: number) => boolean;
  /** W4：视频 500ms 采样；图片沿用默认 150ms */
  intervalMs?: number;
}

const SAMPLE_W = 48;
const SAMPLE_H = 27;
/** 视频帧刷新间隔：太快没意义，太慢会跟不上画面切换 */
const FRAME_MS = 150;

let source: BackdropSource | null = null;
let canvas: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let pixels: Uint8ClampedArray | null = null;
let paintedAt = 0;

export function setBackdropSource(next: BackdropSource | null): void {
  source = next;
  pixels = null;
  paintedAt = 0;
}

/** 按 object-fit: cover 的规则把媒体画满目标画布 */
export function paintCover(
  context: CanvasRenderingContext2D,
  media: CanvasImageSource,
  sourceW: number,
  sourceH: number,
  width: number,
  height: number,
): void {
  if (!sourceW || !sourceH) return;
  const scale = Math.max(width / sourceW, height / sourceH);
  const drawW = sourceW * scale;
  const drawH = sourceH * scale;
  context.drawImage(media, (width - drawW) / 2, (height - drawH) / 2, drawW, drawH);
}

function ensurePixels(): boolean {
  if (!source) return false;
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return false;
  const now = performance.now();
  const interval = source.intervalMs ?? FRAME_MS;
  if (pixels && now - paintedAt < interval) return true;
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = SAMPLE_W;
    canvas.height = SAMPLE_H;
    ctx = canvas.getContext('2d', { willReadFrequently: true });
  }
  if (!ctx) return false;
  ctx.clearRect(0, 0, SAMPLE_W, SAMPLE_H);
  if (!source.paint(ctx, SAMPLE_W, SAMPLE_H)) return false;
  try {
    pixels = ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H).data;
  } catch {
    // 画布被跨域素材污染时退回「没有采样结果」，由全局字体色兜底
    pixels = null;
    return false;
  }
  paintedAt = now;
  return true;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/**
 * 返回这张卡背后 0–1 的感知亮度；当前背景没有可用帧（例如纯渐变）时返回 null。
 * dim 是全局暗化系数，采样时要一并算进去，否则亮壁纸下调暗后仍会被判成亮底。
 */
export function sampleBackdrop(
  rect: { left: number; top: number; width: number; height: number },
  viewport: { w: number; h: number },
  dim = 0,
): number | null {
  if (!ensurePixels() || !pixels || viewport.w < 1 || viewport.h < 1) return null;
  const x0 = Math.max(0, Math.min(SAMPLE_W - 1, Math.floor((rect.left / viewport.w) * SAMPLE_W)));
  const x1 = Math.max(x0 + 1, Math.min(SAMPLE_W, Math.ceil(((rect.left + rect.width) / viewport.w) * SAMPLE_W)));
  const y0 = Math.max(0, Math.min(SAMPLE_H - 1, Math.floor((rect.top / viewport.h) * SAMPLE_H)));
  const y1 = Math.max(y0 + 1, Math.min(SAMPLE_H, Math.ceil(((rect.top + rect.height) / viewport.h) * SAMPLE_H)));

  let total = 0;
  let count = 0;
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const index = (y * SAMPLE_W + x) * 4;
      const alpha = pixels[index + 3] / 255;
      if (alpha < 0.06) continue;
      // 未预乘的 sRGB 近似；这里只需要相对明暗
      total += (0.2126 * pixels[index] + 0.7152 * pixels[index + 1] + 0.0722 * pixels[index + 2]) / 255;
      count += 1;
    }
  }
  if (count === 0) return null;
  const scrim = clamp01(dim);
  // 暗化层是深墨色，按不透明度把亮度压低
  return (total / count) * (1 - scrim) + 0.02 * scrim;
}