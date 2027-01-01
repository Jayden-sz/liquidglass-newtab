import { contentScale } from './widgets';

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

export interface FlowWidgetMeta {
  id: string;
  minW: number;
  minH: number;
  maxW: number;
  maxH: number;
  defaultW: number;
  defaultH: number;
  defaultEnabled?: boolean;
}

export interface FlowWidgetPref {
  enabled?: boolean;
  x: number;
  y: number;
  w?: number;
  h?: number;
  span?: number;
  manualSize?: boolean;
}

export interface FlowEntry {
  id: string;
  page: number;
  span: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FlowLayoutInput {
  /** 内置卡在前、副本在后，保证同坐标时的排序稳定 */
  ids: string[];
  widgets: Record<string, FlowWidgetPref | undefined>;
  pages: Record<string, number>;
  metas: Record<string, FlowWidgetMeta>;
  canvasW: number;
  canvasH: number;
  activePage: number;
  pageLimit?: number;
}

export interface FlowLayoutResult {
  entries: FlowEntry[];
  width: number;
  height: number;
  spilled: number;
  spillTarget: number | null;
  activePage: number;
}

const VALID_SPANS = new Set([2, 3, 4, 6]);
export const MAX_LAYOUT_PAGE = 63;
const MIN_CANVAS_W = 320;
const MIN_CANVAS_H = 547;

/** 画布可用尺寸兜底：无论是否启用自动适配，卡片渲染都需要一个有效的像素画布 */
export function canvasSizeForViewport(width: number, height: number): { w: number; h: number } {
  const safeWidth = Number.isFinite(width) ? width : 0;
  const safeHeight = Number.isFinite(height) ? height : 0;
  return {
    w: Math.max(MIN_CANVAS_W, Math.round(safeWidth)),
    h: Math.max(MIN_CANVAS_H, Math.round(safeHeight)),
  };
}

function safePage(value: unknown): number {
  const page = Number(value);
  return Number.isFinite(page) ? Math.min(MAX_LAYOUT_PAGE, Math.max(0, Math.floor(page))) : 0;
}

/** 当前页已经没有可见卡片时，落到最近的可见页，避免用户被困在空白页 */
export function clampActivePage(activePage: number, occupiedPages: number[]): number {
  const pages = [...new Set(occupiedPages.filter((page) => Number.isFinite(page)))].sort((a, b) => a - b);
  if (pages.length === 0) return 0;
  const current = safePage(activePage);
  if (pages.includes(current)) return current;
  let nearest = -1;
  pages.forEach((page) => {
    if (page < current && page > nearest) nearest = page;
  });
  return nearest >= 0 ? nearest : pages[0];
}

/** 判断一张卡是否由自动流式布局托管；手动摆放/手动缩放/紧凑尺寸的卡永远不参与重排 */
export function isManualFlowCard(pref: FlowWidgetPref | undefined, meta: FlowWidgetMeta): boolean {
  if (!pref) return meta.defaultEnabled === false;
  if (pref.manualSize === true) return true;
  const hasSpan = pref.span != null && VALID_SPANS.has(pref.span);
  if (hasSpan) return false;
  if (pref.w == null) return true;
  if (pref.h != null && contentScale(pref.w, pref.h, meta.defaultW, meta.defaultH) < AUTO_MIN_SCALE) return true;
  return false;
}

/**
 * 桌面画布流式重排（纯函数）。
 * - 只重排自动托管的卡片，手动卡片的位置/尺寸/页码原样保留；
 * - 溢出页分配是幂等的：16 张卡第一次落到下一页后，再次重排仍停在同一页，不会逐次往后漂；
 * - 当前页被掏空时自动落到最近的可见页。
 */
export function computeFlowLayout(input: FlowLayoutInput): FlowLayoutResult {
  const { w: canvasW, h: baseCanvasH } = canvasSizeForViewport(input.canvasW, input.canvasH);
  const pageLimit = Math.max(1, Math.min(PAGE_LIMIT, Math.floor(input.pageLimit ?? PAGE_LIMIT)));

  type FlowItem = {
    id: string;
    page: number;
    span: number;
    w: number;
    h: number;
    x: number;
    y: number;
    meta: FlowWidgetMeta;
    pref: FlowWidgetPref;
  };

  const grouped = new Map<number, FlowItem[]>();
  const occupiedPages = new Set<number>();
  const orderIndex = new Map<string, number>();
  input.ids.forEach((id, index) => {
    if (!orderIndex.has(id)) orderIndex.set(id, index);
  });

  input.ids.forEach((id) => {
    const meta = input.metas[id];
    if (!meta) return;
    const pref = input.widgets[id];
    const enabled = pref?.enabled ?? meta.defaultEnabled !== false;
    if (!enabled) return;
    const page = safePage(input.pages[id]);
    occupiedPages.add(page);
    if (isManualFlowCard(pref, meta)) return;
    const effective = pref ?? { enabled: true, x: 0.5, y: 0.5 };
    const span = effective.span != null && VALID_SPANS.has(effective.span)
      ? effective.span
      : spanForSize(effective.w ?? meta.defaultW, canvasW);
    const list = grouped.get(page) ?? [];
    list.push({
      id,
      page,
      span,
      w: effective.w ?? meta.defaultW,
      h: effective.h ?? meta.defaultH,
      x: effective.x,
      y: effective.y,
      meta,
      pref: effective,
    });
    grouped.set(page, list);
  });

  let virtualH = baseCanvasH;
  let spilled = 0;
  let spillTarget: number | null = null;
  const pxRects: Array<{ id: string; page: number; x: number; y: number; w: number; h: number; span: number }> = [];

  const allocatePage = (from: number): number => {
    let page = Math.max(0, Math.min(MAX_LAYOUT_PAGE, Math.floor(from)));
    while (occupiedPages.has(page) && page < MAX_LAYOUT_PAGE) page += 1;
    occupiedPages.add(page);
    return page;
  };

  [...grouped.entries()]
    .sort((a, b) => a[0] - b[0])
    .forEach(([sourcePage, list]) => {
      const ordered = [...list].sort(
        (a, b) =>
          a.y - b.y ||
          a.x - b.x ||
          (orderIndex.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (orderIndex.get(b.id) ?? Number.MAX_SAFE_INTEGER),
      );
      let queue = ordered;
      let currentPage = sourcePage;
      while (queue.length > 0) {
        const chunk = queue.slice(0, pageLimit);
        const overflow = queue.slice(pageLimit);
        let overflowPage: number | null = null;
        if (overflow.length > 0) {
          overflowPage = allocatePage(currentPage + 1);
          if (spillTarget == null) spillTarget = overflowPage;
          spilled += overflow.length;
        }
        let cx = GRID_PAD_X;
        let cy = GRID_GAP;
        let rowH = 0;
        const usableRight = canvasW - GRID_PAD_X;
        chunk.forEach((item) => {
          const meta = item.meta;
          const maxW = Math.max(meta.minW, meta.maxW);
          const maxH = Math.max(meta.minH, meta.maxH);
          let w = Math.min(maxW, Math.max(meta.minW, spanWidth(item.span, canvasW)));
          let h = Math.min(maxH, Math.max(meta.minH, item.pref.h ?? autoCardSize(meta).h));
          if (contentScale(w, h, meta.defaultW, meta.defaultH) < AUTO_MIN_SCALE) {
            w = Math.min(maxW, Math.max(w, Math.ceil(meta.defaultW * AUTO_MIN_SCALE)));
            h = Math.min(maxH, Math.max(h, Math.ceil(meta.defaultH * AUTO_MIN_SCALE)));
          }
          if (w > usableRight - GRID_PAD_X) {
            const targetPage = allocatePage(currentPage + 1);
            if (spillTarget == null) spillTarget = targetPage;
            spilled += 1;
            pxRects.push({
              id: item.id,
              page: targetPage,
              x: GRID_PAD_X,
              y: GRID_GAP,
              w: Math.floor(usableRight - GRID_PAD_X),
              h: Math.ceil(h),
              span: item.span,
            });
            return;
          }
          if (cx + w > usableRight && cx > GRID_PAD_X) {
            cx = GRID_PAD_X;
            cy += rowH + GRID_GAP;
            rowH = 0;
          }
          pxRects.push({
            id: item.id,
            page: currentPage,
            x: cx,
            y: cy,
            w: Math.floor(w),
            h: Math.ceil(h),
            span: item.span,
          });
          cx += Math.floor(w) + GRID_GAP;
          rowH = Math.max(rowH, Math.ceil(h));
        });
        if (chunk.length > 0) virtualH = Math.max(virtualH, cy + rowH + GRID_GAP);
        if (overflowPage == null) break;
        queue = overflow;
        currentPage = overflowPage;
      }
    });

  const entries: FlowEntry[] = pxRects.map((rect) => ({
    id: rect.id,
    page: rect.page,
    span: rect.span,
    x: clamp((rect.x + rect.w / 2) / canvasW, 0.02, 0.98),
    y: clamp((rect.y + rect.h / 2) / virtualH, 0.03, 0.97),
    w: rect.w,
    h: rect.h,
  }));

  return {
    entries,
    width: canvasW,
    height: virtualH,
    spilled,
    spillTarget,
    activePage: clampActivePage(input.activePage, [...occupiedPages]),
  };
}