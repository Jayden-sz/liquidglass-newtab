/**
 * 布局算法（W2）：
 * - 自动路径（自动整理 / 一键整理 / 开卡落位）只使用 registry 的 minW/minH，不向下越过最小尺寸；
 * - 12 列栅格：S/M/L/XL = 2/3/4/6 列，间距 16px，左右留白 32px；
 * - 手动 resize 的下限仍在 WidgetCanvas 里用 MIN_CARD_W/H，与这里互不污染。
 */

export interface ArrangeInput {
  id: string;
  w: number;
  h: number;
  minW: number;
  minH: number;
  maxW: number;
  maxH: number;
  defaultW?: number;
  defaultH?: number;
}

export interface ArrangeRect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  span?: number;
}

/** 窄屏首屏固定的核心 8 卡（按此顺序，不足时用其它可见卡补足） */
export const CORE_NARROW_IDS = ['weather', 'clock', 'countdown', 'todo', 'focus', 'breathe', 'habit', 'progress'] as const;

export const GRID_COLS = 12;
export const GRID_GAP = 16;
export const GRID_PAD_X = 32;
export const PAGE_LIMIT = 15;
/** 自动路径允许的最小内容缩放；低于它的紧凑尺寸只能手动拉出来 */
export const AUTO_MIN_SCALE = 0.8;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export interface AutoSize {
  w: number;
  h: number;
  span: number;
}

/** 自动路径的卡片尺寸：默认尺寸的 85%，同时不低于 registry 的 minW/minH，保证 contentScale ≥ 0.80 */
export function autoCardSize(
  item: Pick<ArrangeInput, 'defaultW' | 'defaultH' | 'minW' | 'minH'> & { maxW?: number; maxH?: number; w?: number; h?: number },
): { w: number; h: number } {
  const baseW = item.defaultW ?? item.w ?? item.minW;
  const baseH = item.defaultH ?? item.h ?? item.minH;
  const maxW = Math.max(item.minW, item.maxW ?? 9999);
  const maxH = Math.max(item.minH, item.maxH ?? 9999);
  const w = clamp(Math.max(item.minW, Math.round(baseW * 0.85)), item.minW, maxW);
  const h = clamp(Math.max(item.minH, Math.round(baseH * 0.85)), item.minH, maxH);
  return { w, h };
}

/** 12 列栅格：单列宽度 */
export function gridColumnWidth(canvasW: number): number {
  const usableW = Math.max(240, canvasW - GRID_PAD_X * 2);
  return Math.max(24, (usableW - GRID_GAP * (GRID_COLS - 1)) / GRID_COLS);
}

/** S/M/L/XL = 2/3/4/6 列 */
export function spanForSize(w: number, canvasW: number): number {
  const col = gridColumnWidth(canvasW);
  const span = clamp(Math.ceil((w + GRID_GAP) / (col + GRID_GAP)), 2, 6);
  if (span <= 2) return 2;
  if (span === 3) return 3;
  if (span === 4) return 4;
  return 6;
}

/** span 对应的像素宽度：向下取整，保证末列不会越过左右 32px 安全边距 */
export function spanWidth(span: number, canvasW: number): number {
  const col = gridColumnWidth(canvasW);
  return Math.floor(span * col + (span - 1) * GRID_GAP);
}

export interface ArrangeOptions {
  /** 自动路径用 false（不产生 Rects 里的中心缩放） */
  canvas: { w: number; h: number };
}

/**
 * 自动整理一页卡片：按阅读顺序流式排进 12 列栅格，超出 12 列换行。
 * 卡片按 2/3/4/6 列取整，尺寸用 autoCardSize（≥ registry minW/minH），不做 cell 覆盖。
 */
export function arrangeGrid(items: ArrangeInput[], canvas: { w: number; h: number }): ArrangeRect[] {
  if (items.length === 0) return [];
  const canvasW = Math.max(320, canvas.w);
  const out: ArrangeRect[] = [];
  let cursorX = GRID_PAD_X;
  let cursorY = GRID_GAP;
  let rowHeight = 0;

  items.forEach((item) => {
    const size = autoCardSize(item);
    const span = spanForSize(size.w, canvasW);
    const maxSpanWidth = spanWidth(span, canvasW);
    const maxW = Math.max(item.minW, item.maxW ?? 9999);
    // span 是几何主模型：宽度直接由列宽推导，并向下取整到整像素，末列不越界
    const w = clamp(maxSpanWidth, item.minW, maxW);
    const h = clamp(size.h, item.minH, Math.max(item.minH, item.maxH));
    const usableRight = canvasW - GRID_PAD_X;
    if (cursorX + w > usableRight && cursorX > GRID_PAD_X) {
      cursorX = GRID_PAD_X;
      cursorY += rowHeight + GRID_GAP;
      rowHeight = 0;
    }
    out.push({
      id: item.id,
      x: Math.round(cursorX),
      y: Math.round(cursorY),
      w: Math.round(w),
      h: Math.round(h),
      span,
    });
    cursorX += w + GRID_GAP;
    rowHeight = Math.max(rowHeight, h);
  });
  return out;
}

/** 像素矩形 → 卡片中心比例（store 里的 x / y） */
export function rectToCenter(rect: ArrangeRect, canvas: { w: number; h: number }): { x: number; y: number } {
  return {
    x: clamp((rect.x + rect.w / 2) / Math.max(1, canvas.w), 0.02, 0.98),
    y: clamp((rect.y + rect.h / 2) / Math.max(1, canvas.h), 0.03, 0.97),
  };
}

/** 中心比例 + 尺寸 → 像素矩形 */
export function centerToRect(pref: { x: number; y: number; w: number; h: number }, canvas: { w: number; h: number }): ArrangeRect {
  return {
    id: '',
    x: pref.x * canvas.w - pref.w / 2,
    y: pref.y * canvas.h - pref.h / 2,
    w: pref.w,
    h: pref.h,
  };
}

export function rectsOverlap(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }, tolerance = 4): boolean {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return ox > tolerance && oy > tolerance;
}

/**
 * 开卡落位：在当前页找最近（从上到下、从左到右）的空位。
 * 放不下返回 null，由调用方翻到下一页。
 */
export function findEmptySlot(
  occupied: Array<{ x: number; y: number; w: number; h: number }>,
  size: { w: number; h: number },
  canvas: { w: number; h: number },
): { x: number; y: number; w: number; h: number } | null {
  const canvasW = Math.max(320, canvas.w);
  const canvasH = Math.max(240, canvas.h);
  const w = Math.max(1, size.w);
  const h = Math.max(1, size.h);
  const maxX = canvasW - GRID_PAD_X - w;
  const rowStep = Math.max(24, Math.round(h * 0.5));
  for (let y = GRID_GAP; y <= canvasH - h - GRID_GAP; y += rowStep) {
    for (let x = GRID_PAD_X; x <= maxX; x += 24) {
      const candidate = { x, y, w, h };
      if (!occupied.some((rect) => rectsOverlap(candidate, rect, 6))) {
        return candidate;
      }
    }
  }
  return null;
}