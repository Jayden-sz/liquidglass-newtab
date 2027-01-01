/**
 * 背景图预处理：
 * 1. 缩到最长边 2560px —— 4K 原图直接塞进 chrome.storage 会撞 10MB 配额；
 * 2. 转 JPEG 0.86，超过 3MB 逐级降质量；
 * 3. 顺手算平均亮度，供「自动适配玻璃强度」用。
 */

export interface PreparedBackground {
  dataUrl: string;
  luminance: number;
  /** W4：主色 / 上区域 / 下区域亮度，供主题与自适应玻璃使用 */
  accent: string;
  topLuminance: number;
  bottomLuminance: number;
  width: number;
  height: number;
  bytes: number;
}

const MAX_EDGE = 2560;
const SOFT_LIMIT = 3 * 1024 * 1024;

function sourceSize(bitmap: ImageBitmap | HTMLImageElement): { w: number; h: number } {
  if (typeof HTMLImageElement !== 'undefined' && bitmap instanceof HTMLImageElement) {
    return { w: bitmap.naturalWidth || 0, h: bitmap.naturalHeight || 0 };
  }
  const candidate = bitmap as Partial<ImageBitmap>;
  return { w: candidate.width ?? 0, h: candidate.height ?? 0 };
}

function drawScaled(bitmap: ImageBitmap | HTMLImageElement, maxEdge: number) {
  const { w, h } = sourceSize(bitmap);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    throw new Error('图片尺寸无效');
  }
  const scale = Math.min(1, maxEdge / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建画布上下文');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap as CanvasImageSource, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function estimateBytes(dataUrl: string): number {
  const payload = dataUrl.split(',')[1] ?? '';
  return Math.round((payload.length * 3) / 4);
}

export interface CanvasStats {
  luminance: number;
  accent: string;
  topLuminance: number;
  bottomLuminance: number;
}

/** 采样平均亮度、上下区域亮度与主色；图片/视频统一走这一套统计 */
export function analyzeCanvas(canvas: HTMLCanvasElement): CanvasStats {
  const fallback: CanvasStats = { luminance: 0.18, accent: '#E4B863', topLuminance: 0.18, bottomLuminance: 0.18 };
  if (!canvas || !Number.isFinite(canvas.width) || !Number.isFinite(canvas.height) || canvas.width <= 0 || canvas.height <= 0) {
    return fallback;
  }
  const sampleW = 64;
  const sampleH = Math.max(1, Math.min(64, Math.round((canvas.height / canvas.width) * sampleW)));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return fallback;
  const tmp = document.createElement('canvas');
  tmp.width = sampleW;
  tmp.height = sampleH;
  const tctx = tmp.getContext('2d', { willReadFrequently: true });
  if (!tctx) return fallback;
  let pixels: Uint8ClampedArray;
  try {
    tctx.drawImage(canvas, 0, 0, sampleW, sampleH);
    pixels = tctx.getImageData(0, 0, sampleW, sampleH).data;
  } catch {
    return fallback;
  }
  let sum = 0;
  let weight = 0;
  let topSum = 0;
  let topWeight = 0;
  let bottomSum = 0;
  let bottomWeight = 0;
  const buckets = new Map<number, { r: number; g: number; b: number; w: number }>();
  const half = sampleH / 2;
  for (let y = 0; y < sampleH; y += 1) {
    for (let x = 0; x < sampleW; x += 1) {
      const i = (y * sampleW + x) * 4;
      const r = pixels[i] / 255;
      const g = pixels[i + 1] / 255;
      const b = pixels[i + 2] / 255;
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      sum += luma;
      weight += 1;
      if (y < half) {
        topSum += luma;
        topWeight += 1;
      } else {
        bottomSum += luma;
        bottomWeight += 1;
      }
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const sat = max - min;
      const w = 0.15 + sat * 2 + luma * 0.4;
      const key = ((pixels[i] >> 5) << 6) | ((pixels[i + 1] >> 5) << 3) | (pixels[i + 2] >> 5);
      const bucket = buckets.get(key) ?? { r: 0, g: 0, b: 0, w: 0 };
      bucket.r += pixels[i] * w;
      bucket.g += pixels[i + 1] * w;
      bucket.b += pixels[i + 2] * w;
      bucket.w += w;
      buckets.set(key, bucket);
    }
  }
  let best: { r: number; g: number; b: number; w: number } | null = null;
  for (const bucket of buckets.values()) {
    if (!best || bucket.w > best.w) best = bucket;
  }
  const chosen = best;
  const accent = chosen
    ? `#${[chosen.r / chosen.w, chosen.g / chosen.w, chosen.b / chosen.w]
        .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
        .join('')}`
    : '#E4B863';
  return {
    luminance: weight > 0 ? sum / weight : 0.18,
    accent,
    topLuminance: topWeight > 0 ? topSum / topWeight : 0.18,
    bottomLuminance: bottomWeight > 0 ? bottomSum / bottomWeight : 0.18,
  };
}

export function luminanceOf(canvas: HTMLCanvasElement): number {
  return analyzeCanvas(canvas).luminance;
}

export async function prepareBackground(file: File): Promise<PreparedBackground> {
  if (!file.type.startsWith('image/')) throw new Error('请选择图片文件');
  if (file.size > 30 * 1024 * 1024) throw new Error('图片超过 30MB，请先压缩');

  let bitmap: ImageBitmap | null = null;
  if (typeof createImageBitmap === 'function') {
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      bitmap = null;
    }
  }
  let source: ImageBitmap | HTMLImageElement;
  if (bitmap) {
    source = bitmap;
  } else {
    const url = URL.createObjectURL(file);
    const img = new Image();
    try {
      img.src = url;
      await img.decode();
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
    URL.revokeObjectURL(url);
    source = img;
  }

  try {
    const canvas = drawScaled(source, MAX_EDGE);
    let quality = 0.86;
    let dataUrl = canvas.toDataURL('image/jpeg', quality);
    while (estimateBytes(dataUrl) > SOFT_LIMIT && quality > 0.55) {
      quality -= 0.08;
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }

    const stats = analyzeCanvas(canvas);
    return {
      dataUrl,
      luminance: stats.luminance,
      accent: stats.accent,
      topLuminance: stats.topLuminance,
      bottomLuminance: stats.bottomLuminance,
      width: canvas.width,
      height: canvas.height,
      bytes: estimateBytes(dataUrl),
    };
  } finally {
    if ('close' in source && typeof source.close === 'function') source.close();
  }
}

/** 亮度 → 玻璃参数：亮图需要更强的暗降与更厚的白玻璃，否则字压不住 */
export function glassForLuminance(luminance: number): {
  alpha: number;
  blur: number;
  border: number;
  scrim: number;
  shade: number;
} {
  const t = Math.min(1, Math.max(0, luminance));
  return {
    alpha: 0.025 + t * 0.03,
    // 透镜感优先：模糊上限压到 4.2px，避免再把背景洗成毛玻璃
    blur: 1.2 + t * 3,
    border: 0.07 + t * 0.05,
    scrim: 0.02 + t * 0.06,
    // 只在玻璃内侧压一层很淡的冷灰，保证白字不飘；通透优先
    shade: Math.min(0.14, Math.max(0, (t - 0.2) * 0.3)),
  };
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}
