/**
 * 站点图标：Chrome/Edge 的 _favicon 接口读取当前站点图标（不需要 <all_urls> 权限），
 * 再用本地轮廓追踪把它变成真正的矢量 SVG。
 *
 * 输出目标不是“彩色像素块”，而是一张透明底的单色线稿：
 * 1. 先从四边泛洪去掉纯色/深色背景，避免把 favicon 的方块底一起描进去；
 * 2. 对前景做二值化和去噪，只保留图标轮廓；
 * 3. 用 marching squares 追踪闭合轮廓，Douglas-Peucker 简化，输出 <path>；
 * 4. 永远是透明底、灰白单色，可直接当遮罩染色，也可以单独保存成 SVG。
 */

export function siteFaviconUrl(pageUrl: string, size = 64): string | null {
  try {
    const url = new URL(pageUrl);
    if (!/^https?:$/.test(url.protocol)) return null;
    if (typeof chrome === 'undefined' || !chrome.runtime?.getURL) return null;
    return chrome.runtime.getURL(
      `/_favicon/?pageUrl=${encodeURIComponent(url.href)}&size=${Math.max(16, Math.min(128, size))}`,
    );
  } catch {
    return null;
  }
}

async function toDataUrl(source: string): Promise<string> {
  if (source.startsWith('data:')) return source;
  const response = await fetch(source, { cache: 'no-store' });
  if (!response.ok) throw new Error(`图标接口返回 ${response.status}`);
  const blob = await response.blob();
  return blobToDataUrl(blob);
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('读取图标失败'));
    reader.readAsDataURL(blob);
  });
}

export function fileToDataUrl(file: File): Promise<string> {
  return blobToDataUrl(file);
}

/** 把 _favicon 返回的位图真正存下来，避免换浏览器/清缓存后图标丢失 */
export function iconUrlToDataUrl(url: string): Promise<string> {
  return toDataUrl(url);
}

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('图标解码失败'));
    image.src = source;
  });
}

interface Point {
  x: number;
  y: number;
}

interface Raster {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface DominantColor {
  r: number;
  g: number;
  b: number;
  coverage: number;
}

const colorDistance = (r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number => {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db);
};

const pixelIndex = (width: number, x: number, y: number): number => (y * width + x) * 4;

function opaqueBounds(data: Uint8ClampedArray, width: number, height: number): Bounds | null {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[pixelIndex(width, x, y) + 3] <= 16) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  return maxX >= minX && maxY >= minY ? { minX, minY, maxX, maxY } : null;
}

function dominantOpaqueColor(raster: Raster, bounds: Bounds): DominantColor | null {
  const { width, data } = raster;
  const buckets = new Map<number, { r: number; g: number; b: number; n: number }>();
  let total = 0;
  for (let y = bounds.minY; y <= bounds.maxY; y += 1) {
    for (let x = bounds.minX; x <= bounds.maxX; x += 1) {
      const offset = pixelIndex(width, x, y);
      if (data[offset + 3] <= 24) continue;
      const r = data[offset];
      const g = data[offset + 1];
      const b = data[offset + 2];
      const bucket = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      const entry = buckets.get(bucket);
      if (entry) {
        entry.r += r;
        entry.g += g;
        entry.b += b;
        entry.n += 1;
      } else {
        buckets.set(bucket, { r, g, b, n: 1 });
      }
      total += 1;
    }
  }
  let best: { r: number; g: number; b: number; n: number } | null = null;
  buckets.forEach((entry) => {
    if (!best || entry.n > best.n) best = entry;
  });
  if (!best || total === 0) return null;
  const winner: { r: number; g: number; b: number; n: number } = best;
  return {
    r: winner.r / winner.n,
    g: winner.g / winner.n,
    b: winner.b / winner.n,
    coverage: winner.n / total,
  };
}

/** 看主色是否像“包围盒的底色”，而不是图标本身的笔画 */
function backgroundSides(raster: Raster, bounds: Bounds, color: DominantColor): number {
  const { width, height, data } = raster;
  const boxWidth = bounds.maxX - bounds.minX + 1;
  const boxHeight = bounds.maxY - bounds.minY + 1;
  const band = Math.max(1, Math.round(Math.min(boxWidth, boxHeight) * 0.04));
  const tolerance = 34;
  const matches = (x: number, y: number): boolean => {
    const offset = pixelIndex(width, x, y);
    if (data[offset + 3] <= 16) return false;
    return colorDistance(data[offset], data[offset + 1], data[offset + 2], color.r, color.g, color.b) <= tolerance;
  };
  const ratio = (side: 'top' | 'bottom' | 'left' | 'right'): number => {
    let hit = 0;
    let total = 0;
    if (side === 'top' || side === 'bottom') {
      const yStart = side === 'top' ? bounds.minY : Math.max(bounds.minY, bounds.maxY - band + 1);
      for (let y = yStart; y < Math.min(height, yStart + band); y += 1) {
        for (let x = bounds.minX; x <= bounds.maxX; x += 1) {
          total += 1;
          if (matches(x, y)) hit += 1;
        }
      }
    } else {
      const xStart = side === 'left' ? bounds.minX : Math.max(bounds.minX, bounds.maxX - band + 1);
      for (let x = xStart; x < Math.min(width, xStart + band); x += 1) {
        for (let y = bounds.minY; y <= bounds.maxY; y += 1) {
          total += 1;
          if (matches(x, y)) hit += 1;
        }
      }
    }
    return total > 0 ? hit / total : 0;
  };
  return (['top', 'bottom', 'left', 'right'] as const).filter((side) => ratio(side) >= 0.1).length;
}

function cornerMatches(raster: Raster, bounds: Bounds, color: DominantColor): number {
  const { width, data } = raster;
  const corners: Array<[number, number]> = [
    [bounds.minX, bounds.minY],
    [bounds.maxX, bounds.minY],
    [bounds.minX, bounds.maxY],
    [bounds.maxX, bounds.maxY],
  ];
  return corners.filter(([x, y]) => {
    const offset = pixelIndex(width, x, y);
    return (
      data[offset + 3] > 24 &&
      colorDistance(data[offset], data[offset + 1], data[offset + 2], color.r, color.g, color.b) <= 48
    );
  }).length;
}

/** 从包围盒四边泛洪，只吃掉与主色相近、且和边缘连通的像素 */
function floodBackground(raster: Raster, bounds: Bounds, color: DominantColor): Uint8Array {
  const { width, height, data } = raster;
  const mask = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;
  const tolerance = 42;
  const trySeed = (x: number, y: number): void => {
    if (x < bounds.minX || x > bounds.maxX || y < bounds.minY || y > bounds.maxY) return;
    const index = y * width + x;
    if (mask[index]) return;
    const offset = index * 4;
    if (data[offset + 3] <= 8) return;
    if (colorDistance(data[offset], data[offset + 1], data[offset + 2], color.r, color.g, color.b) > tolerance) return;
    mask[index] = 1;
    queue[tail] = index;
    tail += 1;
  };

  const ring = Math.max(1, Math.round(Math.min(bounds.maxX - bounds.minX + 1, bounds.maxY - bounds.minY + 1) * 0.02));
  for (let y = bounds.minY; y <= bounds.maxY; y += 1) {
    for (let dx = 0; dx < ring; dx += 1) {
      trySeed(bounds.minX + dx, y);
      trySeed(bounds.maxX - dx, y);
    }
  }
  for (let x = bounds.minX; x <= bounds.maxX; x += 1) {
    for (let dy = 0; dy < ring; dy += 1) {
      trySeed(x, bounds.minY + dy);
      trySeed(x, bounds.maxY - dy);
    }
  }

  while (head < tail) {
    const index = queue[head];
    head += 1;
    const x = index % width;
    const y = Math.floor(index / width);
    const neighbors: Array<[number, number]> = [
      [x - 1, y],
      [x + 1, y],
      [x, y - 1],
      [x, y + 1],
    ];
    for (const [nx, ny] of neighbors) {
      if (nx < bounds.minX || nx > bounds.maxX || ny < bounds.minY || ny > bounds.maxY) continue;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      const nextIndex = ny * width + nx;
      if (mask[nextIndex]) continue;
      const offset = nextIndex * 4;
      if (data[offset + 3] <= 8) continue;
      if (colorDistance(data[offset], data[offset + 1], data[offset + 2], color.r, color.g, color.b) > tolerance) continue;
      mask[nextIndex] = 1;
      queue[tail] = nextIndex;
      tail += 1;
    }
  }
  return mask;
}

function countMask(mask: Uint8Array): number {
  let count = 0;
  for (let index = 0; index < mask.length; index += 1) if (mask[index]) count += 1;
  return count;
}

function luminance(data: Uint8ClampedArray, offset: number): number {
  return 0.2126 * data[offset] + 0.7152 * data[offset + 1] + 0.0722 * data[offset + 2];
}

/** 没有可识别的纯色底时，用 Otsu 把图分成明暗两类，取面积小的一类当图标 */
function otsuMask(raster: Raster): Uint8Array {
  const { width, height, data } = raster;
  const histogram = new Uint32Array(256);
  let total = 0;
  for (let index = 0; index < width * height; index += 1) {
    const offset = index * 4;
    if (data[offset + 3] <= 24) continue;
    histogram[Math.round(luminance(data, offset))] += 1;
    total += 1;
  }
  const mask = new Uint8Array(width * height);
  if (total === 0) return mask;
  let sum = 0;
  for (let value = 0; value < 256; value += 1) sum += value * histogram[value];
  let sumB = 0;
  let weightB = 0;
  let bestVariance = -1;
  let threshold = 127;
  for (let value = 0; value < 256; value += 1) {
    weightB += histogram[value];
    if (weightB === 0) continue;
    const weightF = total - weightB;
    if (weightF === 0) break;
    sumB += value * histogram[value];
    const meanB = sumB / weightB;
    const meanF = (sum - sumB) / weightF;
    const variance = weightB * weightF * (meanB - meanF) * (meanB - meanF);
    if (variance > bestVariance) {
      bestVariance = variance;
      threshold = value;
    }
  }
  let darkCount = 0;
  for (let value = 0; value <= threshold; value += 1) darkCount += histogram[value];
  const darkIsForeground = darkCount <= total - darkCount;
  for (let index = 0; index < width * height; index += 1) {
    const offset = index * 4;
    if (data[offset + 3] <= 24) continue;
    const value = luminance(data, offset);
    mask[index] = darkIsForeground ? (value <= threshold ? 1 : 0) : value > threshold ? 1 : 0;
  }
  return mask;
}

/** 照片型图标没有纯色底时，退化成边缘线稿，至少不会把整张方图描出来 */
function edgeMask(raster: Raster): Uint8Array {
  const { width, height, data } = raster;
  const gray = new Float32Array(width * height);
  for (let index = 0; index < width * height; index += 1) {
    const offset = index * 4;
    gray[index] = data[offset + 3] <= 24 ? 0 : luminance(data, offset);
  }
  const gradients = new Float32Array(width * height);
  let sum = 0;
  let sumSq = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const at = (dx: number, dy: number): number => gray[(y + dy) * width + x + dx];
      const gx =
        -at(-1, -1) - 2 * at(-1, 0) - at(-1, 1) + at(1, -1) + 2 * at(1, 0) + at(1, 1);
      const gy =
        -at(-1, -1) - 2 * at(0, -1) - at(1, -1) + at(-1, 1) + 2 * at(0, 1) + at(1, 1);
      const magnitude = Math.sqrt(gx * gx + gy * gy);
      gradients[y * width + x] = magnitude;
      sum += magnitude;
      sumSq += magnitude * magnitude;
    }
  }
  const cells = Math.max(1, (width - 2) * (height - 2));
  const mean = sum / cells;
  const deviation = Math.sqrt(Math.max(0, sumSq / cells - mean * mean));
  const threshold = Math.max(24, Math.min(110, mean + deviation * 0.85));
  const mask = new Uint8Array(width * height);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      if (gradients[index] < threshold) continue;
      mask[index] = 1;
      const neighbors: Array<[number, number]> = [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
        [x - 1, y - 1],
        [x + 1, y - 1],
        [x - 1, y + 1],
        [x + 1, y + 1],
      ];
      for (const [nx, ny] of neighbors) mask[ny * width + nx] = 1;
    }
  }
  return mask;
}

/** 去掉孤立噪点，并清掉最外圈可能来自原图边框的像素 */
function cleanMask(mask: Uint8Array, width: number, height: number): void {
  const copy = mask.slice();
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      if (!copy[index]) continue;
      let neighbors = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          if (copy[(y + dy) * width + x + dx]) neighbors += 1;
        }
      }
      if (neighbors <= 1) mask[index] = 0;
    }
  }
  for (let x = 0; x < width; x += 1) {
    mask[x] = 0;
    mask[(height - 1) * width + x] = 0;
  }
  for (let y = 0; y < height; y += 1) {
    mask[y * width] = 0;
    mask[y * width + width - 1] = 0;
  }
}

function buildForegroundMask(raster: Raster): Uint8Array | null {
  const { width, height, data } = raster;
  const bounds = opaqueBounds(data, width, height);
  if (!bounds) return null;
  const opaqueCount = (() => {
    let count = 0;
    for (let y = bounds.minY; y <= bounds.maxY; y += 1) {
      for (let x = bounds.minX; x <= bounds.maxX; x += 1) {
        if (data[pixelIndex(width, x, y) + 3] > 24) count += 1;
      }
    }
    return count;
  })();
  if (opaqueCount < 2) return null;

  const dominant = dominantOpaqueColor(raster, bounds);
  let background: Uint8Array | null = null;
  if (dominant) {
    const sides = backgroundSides(raster, bounds, dominant);
    const corners = cornerMatches(raster, bounds, dominant);
    if ((dominant.coverage >= 0.55 && sides >= 3) || (dominant.coverage >= 0.4 && corners >= 3)) {
      const candidate = floodBackground(raster, bounds, dominant);
      const removed = countMask(candidate);
      if (removed / opaqueCount <= 0.985) background = candidate;
    }
  }

  let mask: Uint8Array | null = null;
  if (background) {
    mask = new Uint8Array(width * height);
    let foreground = 0;
    for (let index = 0; index < width * height; index += 1) {
      if (data[index * 4 + 3] > 24 && !background[index]) {
        mask[index] = 1;
        foreground += 1;
      }
    }
    if (foreground < Math.max(2, opaqueCount * 0.015)) mask = null;
  }

  if (!mask) {
    let transparent = 0;
    for (let index = 0; index < width * height; index += 1) {
      if (data[index * 4 + 3] < 250) transparent += 1;
    }
    if (transparent > width * height * 0.015) {
      mask = new Uint8Array(width * height);
      for (let index = 0; index < width * height; index += 1) {
        if (data[index * 4 + 3] > 32) mask[index] = 1;
      }
    } else {
      mask = edgeMask(raster);
      if (countMask(mask) < width * height * 0.004) mask = otsuMask(raster);
    }
  }

  const coverage = countMask(mask) / (width * height);
  if (coverage > 0.94) {
    const fallback = edgeMask(raster);
    if (countMask(fallback) > 4) mask = fallback;
  }
  cleanMask(mask, width, height);
  return countMask(mask) >= 2 ? mask : null;
}

interface Segment {
  a: number;
  b: number;
  aX: number;
  aY: number;
  bX: number;
  bY: number;
}

interface Contour {
  points: Point[];
  area: number;
}

const pointKey = (x: number, y: number, stride: number): number => y * stride + x;

function traceContours(mask: Uint8Array, width: number, height: number): Contour[] {
  const stride = width * 2 + 1;
  const segments: Segment[] = [];
  const add = (ax: number, ay: number, bx: number, by: number): void => {
    segments.push({
      a: pointKey(ax, ay, stride),
      b: pointKey(bx, by, stride),
      aX: ax,
      aY: ay,
      bX: bx,
      bY: by,
    });
  };

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const tl = mask[y * width + x] ? 1 : 0;
      const tr = x + 1 < width && mask[y * width + x + 1] ? 2 : 0;
      const br = x + 1 < width && y + 1 < height && mask[(y + 1) * width + x + 1] ? 4 : 0;
      const bl = y + 1 < height && mask[(y + 1) * width + x] ? 8 : 0;
      const code = tl | tr | br | bl;
      const topX = x * 2 + 1;
      const topY = y * 2;
      const rightX = x * 2 + 2;
      const rightY = y * 2 + 1;
      const bottomX = topX;
      const bottomY = y * 2 + 2;
      const leftX = x * 2;
      const leftY = rightY;
      switch (code) {
        case 1:
        case 14:
          add(leftX, leftY, topX, topY);
          break;
        case 2:
        case 13:
          add(topX, topY, rightX, rightY);
          break;
        case 3:
        case 12:
          add(leftX, leftY, rightX, rightY);
          break;
        case 4:
        case 11:
          add(rightX, rightY, bottomX, bottomY);
          break;
        case 6:
        case 9:
          add(topX, topY, bottomX, bottomY);
          break;
        case 7:
        case 8:
          add(leftX, leftY, bottomX, bottomY);
          break;
        case 5:
          add(leftX, leftY, topX, topY);
          add(rightX, rightY, bottomX, bottomY);
          break;
        case 10:
          add(topX, topY, rightX, rightY);
          add(bottomX, bottomY, leftX, leftY);
          break;
        default:
          break;
      }
    }
  }

  const adjacency = new Map<number, number[]>();
  segments.forEach((segment, index) => {
    for (const key of [segment.a, segment.b]) {
      const list = adjacency.get(key);
      if (list) list.push(index);
      else adjacency.set(key, [index]);
    }
  });

  const used = new Uint8Array(segments.length);
  const rawContours: Point[][] = [];
  for (let startIndex = 0; startIndex < segments.length; startIndex += 1) {
    if (used[startIndex]) continue;
    const startSegment = segments[startIndex];
    used[startIndex] = 1;
    const points: Point[] = [
      { x: startSegment.aX, y: startSegment.aY },
      { x: startSegment.bX, y: startSegment.bY },
    ];
    let currentKey = startSegment.b;
    let directionX = startSegment.bX - startSegment.aX;
    let directionY = startSegment.bY - startSegment.aY;
    let guard = 0;
    while (currentKey !== startSegment.a && guard < segments.length + 4) {
      guard += 1;
      const candidates = (adjacency.get(currentKey) ?? []).filter((index) => !used[index]);
      if (candidates.length === 0) break;
      let best = -1;
      let bestDot = -Infinity;
      for (const candidate of candidates) {
        const segment = segments[candidate];
        const otherX = segment.a === currentKey ? segment.bX : segment.aX;
        const otherY = segment.a === currentKey ? segment.bY : segment.aY;
        const vx = otherX - points[points.length - 1].x;
        const vy = otherY - points[points.length - 1].y;
        const length = Math.hypot(vx, vy) || 1;
        const dot = (vx / length) * directionX + (vy / length) * directionY;
        if (dot > bestDot) {
          bestDot = dot;
          best = candidate;
        }
      }
      if (best < 0) break;
      used[best] = 1;
      const segment = segments[best];
      const nextX = segment.a === currentKey ? segment.bX : segment.aX;
      const nextY = segment.a === currentKey ? segment.bY : segment.aY;
      points.push({ x: nextX, y: nextY });
      directionX = nextX - points[points.length - 2].x;
      directionY = nextY - points[points.length - 2].y;
      const length = Math.hypot(directionX, directionY) || 1;
      directionX /= length;
      directionY /= length;
      currentKey = segment.a === currentKey ? segment.b : segment.a;
    }
    if (currentKey === startSegment.a && points.length >= 4) rawContours.push(points);
  }

  const contours: Contour[] = [];
  for (const raw of rawContours) {
    const scaled = raw.map((point) => ({ x: point.x / 2, y: point.y / 2 }));
    const simplified = simplifyClosed(scaled, 0.55);
    if (simplified.length < 3) continue;
    const area = polygonArea(simplified);
    if (Math.abs(area) < 0.7) continue;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const point of simplified) {
      if (point.x < minX) minX = point.x;
      if (point.y < minY) minY = point.y;
      if (point.x > maxX) maxX = point.x;
      if (point.y > maxY) maxY = point.y;
    }
    if (
      Math.abs(area) > width * height * 0.9 &&
      maxX - minX > width * 0.94 &&
      maxY - minY > height * 0.94
    ) {
      continue;
    }
    contours.push({ points: simplified, area });
  }
  return contours.sort((a, b) => Math.abs(b.area) - Math.abs(a.area));
}

function polygonArea(points: Point[]): number {
  let area = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % points.length];
    area += current.x * next.y - next.x * current.y;
  }
  return area / 2;
}

function simplifyOpen(points: Point[], tolerance: number): Point[] {
  if (points.length <= 2) return points;
  const first = points[0];
  const last = points[points.length - 1];
  let maxDistance = -1;
  let maxIndex = 0;
  for (let index = 1; index < points.length - 1; index += 1) {
    const distance = pointLineDistance(points[index], first, last);
    if (distance > maxDistance) {
      maxDistance = distance;
      maxIndex = index;
    }
  }
  if (maxDistance <= tolerance) return [first, last];
  const left = simplifyOpen(points.slice(0, maxIndex + 1), tolerance);
  const right = simplifyOpen(points.slice(maxIndex), tolerance);
  return left.slice(0, -1).concat(right);
}

function simplifyClosed(points: Point[], tolerance: number): Point[] {
  if (points.length <= 3) return points;
  const ring =
    points.length > 1 && points[0].x === points[points.length - 1].x && points[0].y === points[points.length - 1].y
      ? points.slice(0, -1)
      : points.slice();
  if (ring.length <= 3) return ring;
  let farIndex = 0;
  let maxDistance = -1;
  for (let index = 1; index < ring.length; index += 1) {
    const dx = ring[index].x - ring[0].x;
    const dy = ring[index].y - ring[0].y;
    const distance = dx * dx + dy * dy;
    if (distance > maxDistance) {
      maxDistance = distance;
      farIndex = index;
    }
  }
  const first = simplifyOpen(ring.slice(0, farIndex + 1), tolerance);
  const second = simplifyOpen(ring.slice(farIndex).concat([ring[0]]), tolerance);
  return first.concat(second.slice(1, -1));
}

function pointLineDistance(point: Point, start: Point, end: Point): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (dx === 0 && dy === 0) return Math.hypot(point.x - start.x, point.y - start.y);
  const t = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(point.x - (start.x + t * dx), point.y - (start.y + t * dy));
}

function toPath(contours: Contour[]): string {
  const format = (value: number): string => {
    const rounded = Math.round(value * 100) / 100;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  };
  const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  return contours
    .map((contour) => {
      const points = contour.points;
      const [first] = points;
      if (points.length < 8) {
        const [, ...rest] = points;
        return `M${format(first.x)} ${format(first.y)}${rest
          .map((point) => `L${format(point.x)} ${format(point.y)}`)
          .join('')}Z`;
      }
      // 点足够多时用二次曲线穿过每条边的中点，把像素台阶磨成顺滑的线稿
      const start = midpoint(points[points.length - 1], points[0]);
      let path = `M${format(start.x)} ${format(start.y)}`;
      for (let index = 0; index < points.length; index += 1) {
        const current = points[index];
        const next = points[(index + 1) % points.length];
        const end = midpoint(current, next);
        path += `Q${format(current.x)} ${format(current.y)} ${format(end.x)} ${format(end.y)}`;
      }
      return `${path}Z`;
    })
    .join('');
}

/** 把位图转成透明底、灰白单色的矢量线稿 */
export async function rasterToSvg(source: string, maxSize = 96): Promise<string> {
  const dataUrl = await toDataUrl(source);
  const image = await loadImage(dataUrl);
  const naturalWidth = image.naturalWidth || image.width;
  const naturalHeight = image.naturalHeight || image.height;
  if (!naturalWidth || !naturalHeight) throw new Error('图标尺寸无效');

  const longest = Math.max(naturalWidth, naturalHeight);
  const scale = Math.min(maxSize / longest, Math.max(1, 64 / longest));
  const width = Math.max(1, Math.round(naturalWidth * scale));
  const height = Math.max(1, Math.round(naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('画布不可用');
  context.clearRect(0, 0, width, height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, width, height);

  const raster: Raster = {
    width,
    height,
    data: context.getImageData(0, 0, width, height).data,
  };
  const mask = buildForegroundMask(raster);
  if (!mask) throw new Error('没有提取到图标轮廓，换一张对比更清楚的图试试');
  const contours = traceContours(mask, width, height);
  if (contours.length === 0) throw new Error('没有提取到可用的矢量轮廓');

  const path = toPath(contours);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" color="#DDE4EC" shape-rendering="geometricPrecision"><path d="${path}" fill="currentColor" fill-opacity="0.18" fill-rule="evenodd" stroke="currentColor" stroke-opacity="0.95" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function downloadSvg(icon: string, name: string): void {
  const href = icon.startsWith('data:image/svg+xml')
    ? icon
    : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(icon)}`;
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = `${name.replace(/[\\/:*?"<>|]+/g, '-').slice(0, 40) || 'icon'}.svg`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}