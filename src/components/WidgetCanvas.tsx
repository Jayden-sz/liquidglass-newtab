import { Suspense, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { motion, useDragControls, useMotionValue, useSpring } from 'framer-motion';
import { useAppStore } from '../store/useAppStore';
import { useMotionOK } from '../hooks/useMotion';
import { useWindowFocus } from '../hooks/useWindowFocus';
import { WIDGETS, findWidget, type WidgetMeta } from '../widgets/registry';
import { WidgetErrorBoundary } from './WidgetErrorBoundary';
import { WidgetInstanceProvider } from '../widgets/instance';
import {
  MIN_CARD_H,
  MIN_CARD_W,
  contentScale,
  isDuplicateWidget,
  widgetKind,
} from '../lib/widgets';
import { storageFlush } from '../lib/storage';
import { cx } from '../lib/format';
import { rgbTriplet } from '../lib/color';
import {
  CORE_NARROW_IDS,
  PAGE_LIMIT,
  autoCardSize,
  centerToRect,
  rectsOverlap,
  spanForSize,
  spanWidth,
} from '../lib/layout';
import { useT } from '../i18n/useT';
import type { MessageKey } from '../i18n';
import { useViewportWidth } from '../hooks/useEnvironment';

interface CanvasSize {
  w: number;
  h: number;
}

interface Instance {
  id: string;
  meta: WidgetMeta;
  duplicate: boolean;
}

interface DragProps {
  instance: Instance;
  size: CanvasSize;
  focused: boolean;
  editMode: boolean;
  announce: (message: string) => void;
  highlighted?: boolean;
}

type Dir = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

/** 拖拽与缩放的网格步长：8px 吸附点，缩放取 2px 的细网格 */
const SNAP = 8;
const SIZE_SNAP = 2;
const EDGE_PAD = 8;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const snapTo = (value: number, step: number) => Math.round(value / step) * step;

const HANDLES: Array<{ dir: Dir; className: string; cursor: string; corner: boolean }> = [
  { dir: 'nw', className: 'left-0 top-0 h-3 w-3', cursor: 'nwse-resize', corner: true },
  { dir: 'n', className: 'left-3 right-3 top-0 h-1.5', cursor: 'ns-resize', corner: false },
  { dir: 'ne', className: 'right-0 top-0 h-3 w-3', cursor: 'nesw-resize', corner: true },
  { dir: 'e', className: 'bottom-3 right-0 top-3 w-1.5', cursor: 'ew-resize', corner: false },
  { dir: 'se', className: 'bottom-0 right-0 h-3.5 w-3.5', cursor: 'nwse-resize', corner: true },
  { dir: 's', className: 'bottom-0 left-3 right-3 h-1.5', cursor: 'ns-resize', corner: false },
  { dir: 'sw', className: 'bottom-0 left-0 h-3 w-3', cursor: 'nesw-resize', corner: true },
  { dir: 'w', className: 'bottom-3 left-0 top-3 w-1.5', cursor: 'ew-resize', corner: false },
];

/** 单张可拖拽卡片：中心坐标 + 像素偏移，窗口缩放时按比例自然回位；边角可拉伸；朝向跟随鼠标 */
function DraggableWidget({ instance, size, focused, editMode, announce, highlighted }: DragProps) {
  const { id, meta, duplicate } = instance;
  const prefs = useAppStore((state) => state.widgets[id]);
  const posPage = useAppStore((state) => Math.max(0, Math.floor(state.pages[id] ?? 0)));
  const pos = prefs ?? {
    enabled: true,
    x: 0.5,
    y: 0.5,
  };
  const move = useAppStore((state) => state.moveWidget);
  const nudge = useAppStore((state) => state.nudgeWidget);
  const setDragging = useAppStore((state) => state.setDragging);
  const dragging = useAppStore((state) => state.dragging === id);
  const effects = useAppStore((state) => state.effects);
  const setWidgetSize = useAppStore((state) => state.setWidgetSize);
  const duplicateWidget = useAppStore((state) => state.duplicateWidget);
  const removeInstance = useAppStore((state) => state.removeWidgetInstance);
  const tools = useAppStore((state) => state.cardTools);
  const pushToast = useAppStore((state) => state.pushToast);
  const manualColor = useAppStore((state) => state.widgetText[id]);
  const options = useAppStore((state) => state.cardOptions[id]);
  const selected = useAppStore((state) => state.selectedCardId === id || state.selectedCardIds.includes(id));
  const selectCard = useAppStore((state) => state.selectCard);
  /** 区分「点一下选中」和「按住拖走」：位移小于阈值才算点击 */
  const pressOrigin = useRef<{ x: number; y: number } | null>(null);
  const pressMoved = useRef(false);
  const selectHandled = useRef(false);
  const pressAdditive = useRef(false);
  const motionOK = useMotionOK();

  const controls = useDragControls();
  const x = useMotionValue((pos.x - 0.5) * size.w);
  const y = useMotionValue((pos.y - 0.5) * size.h);
  const rotateX = useSpring(0, { stiffness: 210, damping: 24, mass: 0.6 });
  const rotateY = useSpring(0, { stiffness: 210, damping: 24, mass: 0.6 });
  const bounds = useRef({ x: 1, y: 1 });
  const cardRef = useRef<HTMLDivElement>(null);
  const [resizing, setResizing] = useState(false);
  const raf = useRef<number | null>(null);
  /** 缩放过程中的临时尺寸：同步到外层 motion.div，把手与内容才会跟着手指走 */
  const [draftSize, setDraftSize] = useState<CanvasSize | null>(null);
  const width = pos.w ?? meta.defaultW;
  const height = pos.h ?? meta.defaultH;
  const renderW = draftSize?.w ?? width;
  const renderH = draftSize?.h ?? height;
  const frameHeight = renderH;
  // 极窄 / 极扁时内容整体等比缩小，保证文字与图标不被裁掉
  const fit = contentScale(renderW, renderH, meta.defaultW, meta.defaultH);
  // 手动 resize 的下限：始终允许拉到 128×80（极限紧凑由 contentScale 兜底），
  // 自动路径的 minW/minH 在 layout.ts 里单独执行，两条路径互不污染。
  const minW = MIN_CARD_W;
  const minH = MIN_CARD_H;
  const denseHandles = renderW < 148 || renderH < 98;
  const tr = useT();

  useEffect(() => {
    x.set((pos.x - 0.5) * size.w);
    y.set((pos.y - 0.5) * size.h);
  }, [pos.x, pos.y, size.w, size.h, x, y]);

  /** 外部尺寸变化（重置布局、键盘微调）时清掉临时值；缩放中不打断 */
  useEffect(() => {
    if (!resizing) setDraftSize(null);
  }, [width, height, resizing]);

  useEffect(
    () => () => {
      if (raf.current != null) window.cancelAnimationFrame(raf.current);
    },
    [],
  );

  // 朝向跟随：鼠标相对卡片中心的归一化位置 → 小角度倾斜，移开回正
  useEffect(() => {
    if (!effects.tilt || !motionOK || !focused || editMode) {
      rotateX.set(0);
      rotateY.set(0);
      return;
    }
    const maxDeg = effects.tiltStrength / 10;
    const onMove = (event: PointerEvent | globalThis.PointerEvent) => {
      if (resizing || dragging) return;
      const rect = cardRef.current?.getBoundingClientRect();
      if (!rect) return;
      const nx = clamp(((event.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
      const ny = clamp(((event.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
      rotateY.set(nx * maxDeg);
      rotateX.set(-ny * maxDeg * 0.55);
    };
    const reset = () => {
      rotateX.set(0);
      rotateY.set(0);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerleave', reset);
    window.addEventListener('blur', reset);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerleave', reset);
      window.removeEventListener('blur', reset);
    };
  }, [effects.tilt, effects.tiltStrength, focused, editMode, resizing, dragging, motionOK, rotateX, rotateY]);

  /** 卡片整体必须留在画布内：拖拽边界按实际尺寸算，比注册表上限更准 */
  const measureBounds = () => {
    const el = cardRef.current;
    const w = el?.offsetWidth ?? width;
    const h = el?.offsetHeight ?? height;
    bounds.current = {
      x: Math.max(0, (size.w - w) / 2 - EDGE_PAD),
      y: Math.max(0, (size.h - h) / 2 - EDGE_PAD),
    };
  };

  const startDrag = (event: PointerEvent<HTMLElement>) => {
    if (!editMode) return;
    measureBounds();
    setDragging(id);
    controls.start(event);
  };

  const startResize = (dir: Dir) => (event: PointerEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!editMode) return;
    const rect = cardRef.current?.getBoundingClientRect();
    if (!rect) return;

    const startW = rect.width;
    const startH = rect.height;
    const ratio = startW / Math.max(1, startH);
    const startX = x.get();
    const startY = y.get();
    const originX = event.clientX;
    const originY = event.clientY;
    const dirW = dir.includes('e') ? 1 : dir.includes('w') ? -1 : 0;
    const dirH = dir.includes('s') ? 1 : dir.includes('n') ? -1 : 0;
    const canvasW = Math.max(120, size.w - EDGE_PAD * 2);
    const canvasH = Math.max(90, size.h - EDGE_PAD * 2);
    const maxW = Math.max(minW, Math.min(meta.maxWidth, canvasW));
    const maxH = Math.max(minH, Math.min(meta.maxH, canvasH));
    let nextW = startW;
    let nextH = startH;

    setResizing(true);
    document.body.dataset.resizing = 'true';
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // 合成事件或指针已释放时 setPointerCapture 会抛错，监听 window 就够了
    }

    /** 中心被画布夹住以后，宽度上限还要跟着中心位置收回，否则会把对边顶出画布 */
    const fitToCanvas = (w: number, h: number, cx: number, cy: number) => {
      const limitW = Math.max(minW, Math.min(maxW, 2 * (size.w / 2 - EDGE_PAD - Math.abs(cx))));
      const limitH = Math.max(minH, Math.min(maxH, 2 * (size.h / 2 - EDGE_PAD - Math.abs(cy))));
      return { w: clamp(w, minW, limitW), h: clamp(h, minH, limitH) };
    };

    const onMove = (moveEvent: globalThis.PointerEvent) => {
      const dx = moveEvent.clientX - originX;
      const dy = moveEvent.clientY - originY;
      let w = clamp(startW + dx * dirW, minW, maxW);
      let h = clamp(startH + dy * dirH, minH, maxH);
      // Shift：保持原始宽高比，适合把卡片拉成同一节奏的方块
      if (moveEvent.shiftKey && dirW !== 0 && dirH !== 0) {
        const byWidth = clamp(w, Math.max(minW, minH * ratio), Math.min(maxW, maxH * ratio));
        if (Math.abs(dx) >= Math.abs(dy)) {
          w = byWidth;
          h = clamp(w / ratio, minH, maxH);
        } else {
          h = clamp(h, Math.max(minH, minW / ratio), Math.min(maxH, maxW / ratio));
          w = clamp(h * ratio, minW, maxW);
        }
      }
      w = snapTo(w, SIZE_SNAP);
      h = snapTo(h, SIZE_SNAP);
      // 左/上边拉伸时反向移动中心，保证对边钉住不动，跟 Windows 窗口一致
      let cx = startX + ((w - startW) * dirW) / 2;
      let cy = startY + ((h - startH) * dirH) / 2;
      const maxCx = Math.max(0, size.w / 2 - EDGE_PAD - w / 2);
      const maxCy = Math.max(0, size.h / 2 - EDGE_PAD - h / 2);
      cx = clamp(cx, -maxCx, maxCx);
      cy = clamp(cy, -maxCy, maxCy);
      const fitted = fitToCanvas(w, h, cx, cy);
      w = fitted.w;
      h = fitted.h;
      cx = clamp(startX + ((w - startW) * dirW) / 2, -Math.max(0, size.w / 2 - EDGE_PAD - w / 2), Math.max(0, size.w / 2 - EDGE_PAD - w / 2));
      cy = clamp(startY + ((h - startH) * dirH) / 2, -Math.max(0, size.h / 2 - EDGE_PAD - h / 2), Math.max(0, size.h / 2 - EDGE_PAD - h / 2));

      nextW = w;
      nextH = h;
      x.set(cx);
      y.set(cy);
      // 关键：尺寸走 React 状态，外层容器与 8 个把手一起重排；
      // 只改内层 style 会让把手停在旧尺寸上，越拉越对不上。
      if (raf.current == null) {
        raf.current = window.requestAnimationFrame(() => {
          raf.current = null;
          setDraftSize({ w: nextW, h: nextH });
        });
      }
    };

    const finish = () => {
      if (raf.current != null) {
        window.cancelAnimationFrame(raf.current);
        raf.current = null;
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      delete document.body.dataset.resizing;
      setResizing(false);
      setWidgetSize(id, Math.round(nextW), Math.round(nextH));
      move(
        id,
        0.5 + clamp(x.get(), -size.w / 2, size.w / 2) / Math.max(1, size.w),
        0.5 + clamp(y.get(), -size.h / 2, size.h / 2) / Math.max(1, size.h),
      );
      // 等 store 里的新尺寸生效后再撤掉临时值，避免一帧回跳
      window.requestAnimationFrame(() => setDraftSize(null));
      // N5：尺寸/位置落盘立即 flush（zustand persist 先同步入队，下一拍冲刷）
      window.setTimeout(storageFlush, 0);
      announce(`${meta.label} 尺寸已调整`);
    };

    measureBounds();
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };

  const edgeRef = useRef<{ key: string; since: number; fired: boolean } | null>(null);
  const handleEdgeDwell = (clientX: number, clientY: number) => {
    if (!editMode) return;
    const vw = window.innerWidth;
    const edge = clientX <= 40 ? 'left' : clientX >= vw - 40 ? 'right' : clientY <= 24 ? 'top' : null;
    if (!edge) {
      edgeRef.current = null;
      return;
    }
    const state = useAppStore.getState();
    const visiblePages = Object.keys(state.widgets).filter((key) => state.widgets[key]?.enabled).map((key) => Math.max(0, state.pages[key] ?? 0));
    const maxPage = Math.max(0, ...visiblePages, state.activePage);
    const spacesOrder: Array<'work' | 'study' | 'night'> = ['work', 'study', 'night'];
    const pendingAction =
      edge === 'left' || edge === 'right'
        ? (() => {
            const dir = edge === 'right' ? 1 : -1;
            const targetPage = state.activePage + dir;
            if (targetPage >= 0 && targetPage <= maxPage) return `page:${targetPage}`;
            const spaceIndex = spacesOrder.indexOf(state.spaceId) + dir;
            if (spaceIndex >= 0 && spaceIndex < spacesOrder.length) return `space:${spacesOrder[spaceIndex]}:${dir > 0 ? 0 : maxPage}`;
            return null;
          })()
        : (() => {
            const spaceIndex = spacesOrder.indexOf(state.spaceId) + 1;
            return spaceIndex < spacesOrder.length ? `space:${spacesOrder[spaceIndex]}:${state.activePage}` : null;
          })();
    if (!pendingAction) {
      edgeRef.current = null;
      return;
    }
    const now = performance.now();
    if (!edgeRef.current || edgeRef.current.key !== pendingAction) {
      edgeRef.current = { key: pendingAction, since: now, fired: false };
      return;
    }
    if (edgeRef.current.fired) return;
    const dwell = pendingAction.startsWith('space:') ? 650 : 420;
    if (now - edgeRef.current.since < dwell) return;
    edgeRef.current.fired = true;
    setDragging(null);
    if (pendingAction.startsWith('page:')) {
      const targetPage = Number(pendingAction.slice(5));
      state.moveWidgetToPage(id, targetPage);
      pushToast({ title: tr('pager.moved', { page: targetPage + 1 }), tone: 'info' });
    } else {
      const [, targetSpace, targetPageRaw] = pendingAction.split(':');
      const targetPage = Math.max(0, Number(targetPageRaw) || 0);
      state.moveWidgetToSpace(id, targetSpace as 'work' | 'study' | 'night', targetPage);
      pushToast({ title: tr('space.movedCard', { space: tr(`space.${targetSpace}` as MessageKey) }), tone: 'info' });
    }
  };

  const clampToCanvas = () => {
    const bx = bounds.current.x;
    const by = bounds.current.y;
    const nx = Math.min(bx, Math.max(-bx, x.get()));
    const ny = Math.min(by, Math.max(-by, y.get()));
    if (nx !== x.get()) x.set(nx);
    if (ny !== y.get()) y.set(ny);
  };

  const endDrag = () => {
    edgeRef.current = null;
    setDragging(null);
    const sx = Math.round(x.get() / SNAP) * SNAP;
    const sy = Math.round(y.get() / SNAP) * SNAP;
    // 8px 网格：肉眼不可见的对齐，避免为了 1px 精度再跑一段弹簧
    x.set(sx);
    y.set(sy);
    move(id, 0.5 + sx / Math.max(1, size.w), 0.5 + sy / Math.max(1, size.h));
    // N5：拖动结束后立即落盘，避免刷新/关页丢掉 320ms 防抖窗口内的新布局
    window.setTimeout(storageFlush, 0);
    announce(`${meta.label} 卡片已移动`);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!editMode) return;
    const step = event.shiftKey ? 0.006 : 0.015;
    let dx = 0;
    let dy = 0;
    if (event.key === 'ArrowLeft') dx = -step;
    else if (event.key === 'ArrowRight') dx = step;
    else if (event.key === 'ArrowUp') dy = -step;
    else if (event.key === 'ArrowDown') dy = step;
    if (!dx && !dy) return;
    event.preventDefault();
    nudge(id, dx, dy);
    announce(`${meta.label} 卡片已移动`);
  };

  const onResizeKey = (event: KeyboardEvent<HTMLElement>) => {
    const step = event.shiftKey ? 24 : 8;
    let dw = 0;
    let dh = 0;
    if (event.key === 'ArrowLeft') dw = -step;
    else if (event.key === 'ArrowRight') dw = step;
    else if (event.key === 'ArrowUp') dh = -step;
    else if (event.key === 'ArrowDown') dh = step;
    if (!dw && !dh) return;
    event.preventDefault();
    event.stopPropagation();
    const maxW = Math.min(meta.maxWidth, Math.max(minW, size.w - EDGE_PAD * 2));
    const maxH = Math.min(meta.maxH, Math.max(minH, size.h - EDGE_PAD * 2));
    setWidgetSize(id, clamp(width + dw, minW, maxW), clamp(height + dh, minH, maxH));
    announce(`${meta.label} 尺寸已调整`);
  };

  const duplicateCard = () => {
    const next = duplicateWidget(id);
    if (!next) {
      pushToast({ title: '这张卡片暂时不能复制', tone: 'info' });
      return;
    }
    pushToast({ title: `已复制${meta.label}`, detail: '新卡片挪到了右下方，可以拖动到任意位置', tone: 'ok' });
    announce(`${meta.label} 已复制一张`);
  };

  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center" data-widget={id} data-zen-core={id === 'clock' || id === 'focus' || id === 'todo' ? 'true' : 'false'}>
      <motion.div
        style={{
          x,
          y,
          width: renderW,
          height: frameHeight,
          rotateX: effects.tilt && motionOK && focused && !editMode ? rotateX : 0,
          rotateY: effects.tilt && motionOK && focused && !editMode ? rotateY : 0,
          // 失焦时连透视也退出，只保留 2D 位移，避免 backdrop-filter 再进入 3D 合成路径
          transformPerspective: effects.tilt && motionOK && focused && !editMode ? 1100 : undefined,
          // 不用 preserve-3d：backdrop-filter 的玻璃卡片在 3D 上下文里失焦后
          // 会被 Chromium 降级合成层，出现彩虹斜带和重影。flat 仍然保留透视倾斜。
          transformStyle: 'flat',
          backfaceVisibility: 'hidden',
        }}
        drag={editMode}
        dragListener={false}
        dragControls={controls}
        dragMomentum={false}
        dragElastic={0}
        initial={{ opacity: 0, scale: 0.965 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.965, transition: { duration: 0.18 } }}
        transition={{ type: 'spring', stiffness: 260, damping: 26, mass: 0.7 }}
        onDrag={(_event, info) => {
          clampToCanvas();
          handleEdgeDwell(info.point.x, info.point.y);
        }}
        onDragStart={() => {
          edgeRef.current = null;
          rotateX.set(0);
          rotateY.set(0);
        }}
        onDragEnd={endDrag}
        className={cx('pointer-events-auto relative', highlighted && 'rounded-glass ring-2 ring-[#E4B863]/[0.9]')}
        data-resizing={resizing ? 'true' : 'false'}
        data-editing={editMode ? 'true' : 'false'}
      >
        <div
          className={cx('widget-frame relative h-full w-full', editMode && 'widget-frame--edit')}
          ref={cardRef}
          data-dragging={dragging ? 'true' : 'false'}
          data-contrast-card="true"
          data-manual-color={manualColor ? 'true' : undefined}
          data-card-id={id}
          data-min-w={meta.minW}
          data-min-h={meta.minH}
          data-default-w={meta.defaultW}
          data-default-h={meta.defaultH}
          data-page={posPage}
          data-card-radius={options?.radius != null ? 'custom' : undefined}
          data-card-border={options?.border === true ? 'on' : options?.border === false ? 'off' : undefined}
          style={{
            width: renderW,
            height: frameHeight,
            transform: dragging ? 'scale(1.018)' : 'scale(1)',
            transition: 'transform 0.35s cubic-bezier(0.16,1,0.3,1)',
            willChange: 'transform',
            // 单卡颜色先写一份，采样跟上之后再按对比度微调
            ...(manualColor ? { '--lg-fg-rgb': rgbTriplet(manualColor) } : {}),
            // 单卡外形：圆角、玻璃浓度由 CSS 变量下沉到内部的 .glass
            ...(options?.radius != null ? { '--lg-card-radius': `${options.radius}px` } : {}),
            ...(options?.glass != null ? { '--lg-card-glass': String(options.glass) } : {}),
          }}
        >
          {/* 手动极限缩小时的内容兜底：低于 0.80 只可能来自手动 resize，给一个「紧凑」角标 */}
          {fit < 0.8 && (
            <span
              data-compact-badge="true"
              title={tr('layout.compactHint')}
              aria-label={tr('layout.compact')}
              className="pointer-events-none absolute right-1 top-1 z-30 rounded-full border border-white/[0.18] bg-[#0B1322]/[0.62] px-1.5 py-[1px] text-[8px] leading-none text-[rgb(var(--lg-fg-rgb)/0.72)]"
            >
              {tr('layout.compact')}
            </span>
          )}

          {/* 内容层：卡片被拉到很小或很扁时整体等比缩小，避免文字被裁掉 */}
          <div className="h-full w-full">
            <div
              style={{
                width: `${100 / fit}%`,
                height: `${100 / fit}%`,
                transform: `scale(${fit})`,
                transformOrigin: 'top left',
              }}
              data-content-scale={fit.toFixed(2)}
            >
              <WidgetInstanceProvider value={id}>
                <WidgetErrorBoundary cardId={id}>
                  <Suspense fallback={null}>
                    <meta.component />
                  </Suspense>
                </WidgetErrorBoundary>
              </WidgetInstanceProvider>
            </div>
          </div>

          {/* 编辑模式：整张卡片变成抓手，点击任意位置即可拖动 */}
          {editMode && (
            <div
              onPointerDown={(event) => {
                pressOrigin.current = { x: event.clientX, y: event.clientY };
                pressMoved.current = false;
                selectHandled.current = false;
                pressAdditive.current = event.shiftKey || event.ctrlKey || event.metaKey;
                startDrag(event);
              }}
              onPointerUp={(event) => {
                const origin = pressOrigin.current;
                pressOrigin.current = null;
                if (!origin) return;
                const moved = Math.hypot(event.clientX - origin.x, event.clientY - origin.y);
                pressMoved.current = moved > 6;
                if (!pressMoved.current) {
                  const additive = event.shiftKey || event.ctrlKey || event.metaKey || pressAdditive.current;
                  selectCard(id, additive);
                  selectHandled.current = true;
                }
              }}
              onPointerCancel={() => {
                pressOrigin.current = null;
              }}
              onClick={(event) => {
                // 触控板轻点不一定走 pointerup；补一个 click 兜底。
                // 刚刚拖动过就不选，避免拖完每张卡都顺手弹一次设置入口。
                event.stopPropagation();
                if (pressMoved.current) return;
                if (selectHandled.current) {
                  selectHandled.current = false;
                  return;
                }
                selectCard(id, event.shiftKey || event.ctrlKey || event.metaKey);
              }}
              onDoubleClick={() => {
                setWidgetSize(id, meta.defaultW, meta.defaultH);
                announce(`${meta.label} 已恢复默认尺寸`);
              }}
              role="presentation"
              className="absolute inset-0 z-10 cursor-grab rounded-glass active:cursor-grabbing"
              style={{ touchAction: 'none' }}
            >
              <div
                className={cx(
                  'pointer-events-none absolute inset-0 rounded-glass transition-shadow duration-300',
                  selected
                    ? 'ring-2 ring-[#E4B863]/[0.85] shadow-[0_0_0_1px_rgba(243,220,168,0.28),0_0_28px_rgba(228,184,99,0.22)]'
                    : 'ring-1 ring-[#E4B863]/[0.3]',
                )}
                style={options?.radius != null ? { borderRadius: `${options.radius}px` } : undefined}
              />
              {selected && (
                <span className="pointer-events-none absolute -top-2.5 left-3 rounded-full border border-[#E4B863]/[0.55] bg-[#0A111F]/[0.9] px-2 py-[2px] text-[8.5px] tracking-[0.12em] text-[#F3DCA8] shadow-[0_4px_14px_rgba(3,7,18,0.35)] backdrop-blur-md">
                  已选中
                </span>
              )}
            </div>
          )}

          {dragging && (
            <div
              className="pointer-events-none absolute -inset-1 rounded-[30px]"
              style={{ boxShadow: '0 0 0 1px rgba(228,184,99,0.35), 0 28px 70px rgba(3,7,18,0.55)' }}
              aria-hidden="true"
            />
          )}

          {/* 8 向拉伸把手：只在编辑模式显形；卡片很小时只留四角，避免把手互相压住 */}
          {editMode &&
            HANDLES.filter((handle) => !denseHandles || handle.corner).map((handle) => (
              <button
                key={handle.dir}
                type="button"
                tabIndex={handle.dir === 'se' ? 0 : -1}
                aria-label={`调整${meta.label}尺寸（${handle.dir} 方向，方向键可微调）`}
                onPointerDown={startResize(handle.dir)}
                onKeyDown={handle.dir === 'se' ? onResizeKey : undefined}
                className={`absolute z-40 touch-none opacity-70 transition-opacity duration-200 hover:opacity-100 focus-visible:opacity-100 ${
                  handle.dir === 'se' ? 'rounded-br-[20px] bg-white/[0.22]' : ''
                } ${handle.className}`}
                style={{ cursor: handle.cursor }}
              >
                {handle.dir === 'se' && (
                  <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true" className="m-auto text-[rgb(var(--lg-fg-rgb)/0.65)]">
                    <path d="M7 1v6H1" stroke="currentColor" strokeWidth="1.2" fill="none" />
                    <path d="M7 4v3H4" stroke="currentColor" strokeWidth="1.2" fill="none" />
                  </svg>
                )}
              </button>
            ))}

          {/* 复制：常态与悬停都不出现；打开开关后只在「编辑卡片」里露出一颗，避免误触 */}
          {tools.duplicate && editMode && (
            <div className="absolute bottom-3 left-1/2 z-40 -translate-x-1/2">
              <motion.button
                type="button"
                data-copy-card={id}
                onClick={duplicateCard}
                onPointerDown={(event) => event.stopPropagation()}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                whileHover={{ scale: 1.06 }}
                whileTap={{ scale: 0.94 }}
                aria-label={`复制${meta.label}卡片`}
                title="再放一张同样的卡片"
                className="grid h-[26px] w-[26px] place-items-center rounded-full border border-white/[0.28] bg-[#0B1322]/[0.72] text-[rgb(var(--lg-fg-rgb)/0.82)] shadow-[0_6px_18px_-6px_rgba(8,14,28,0.55)] backdrop-blur-md transition-colors duration-300 hover:border-[#E4B863]/[0.5] hover:text-[#F3DCA8]"
              >
                <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                  <rect x="1.4" y="1.4" width="7" height="7" rx="1.8" stroke="currentColor" strokeWidth="1.1" />
                  <path d="M4.2 10.6h4.2A2 2 0 0 0 10.6 8.4V4.2" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
                </svg>
              </motion.button>
            </div>
          )}

          {/* 复制出来的卡片：编辑模式里给一个删除入口 */}
          {editMode && duplicate && (
            <button
              type="button"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => {
                removeInstance(id);
                pushToast({ title: `已删除${meta.label}副本`, tone: 'info' });
              }}
              aria-label={`删除${meta.label}副本`}
              title="删除这张副本"
              className="absolute -top-2 right-8 z-50 grid h-7 w-7 place-items-center rounded-full border border-[#FFB4A8]/[0.4] bg-[#0B1322]/[0.8] text-[#FFB4A8] backdrop-blur-md transition-colors duration-300 hover:bg-[#0B1322]/[0.96]"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                <path d="M1.8 1.8 8.2 8.2M8.2 1.8 1.8 8.2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
            </button>
          )}
        </div>

        {editMode && (
          <button
            type="button"
            onPointerDown={startDrag}
            onKeyDown={onKeyDown}
            aria-label={`拖动${meta.label}卡片，或用方向键微调`}
            title="按住拖动，或用方向键微调"
            className="absolute -right-2 -top-2 z-50 grid h-7 w-7 touch-none place-items-center rounded-full border border-[#E4B863]/[0.4] bg-[#0B1322]/[0.8] text-[rgb(var(--lg-fg-rgb)/0.7)] backdrop-blur-md transition-[transform,background-color,color] duration-300 hover:bg-[#0B1322]/[0.96] hover:text-[rgb(var(--lg-fg-rgb))] focus-visible:opacity-100 active:scale-95"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              {[2, 5, 8].map((dotX) =>
                [2, 5, 8].map((dotY) => <circle key={`${dotX}-${dotY}`} cx={dotX} cy={dotY} r="0.9" fill="currentColor" />),
              )}
            </svg>
          </button>
        )}
      </motion.div>
    </div>
  );
}


export function WidgetCanvas({ stacked }: { stacked: boolean }) {
  const widgets = useAppStore((state) => state.widgets);
  const pages = useAppStore((state) => state.pages);
  const activePage = useAppStore((state) => state.activePage);
  const setActivePage = useAppStore((state) => state.setActivePage);
  const widgetText = useAppStore((state) => state.widgetText);
  const cardOptions = useAppStore((state) => state.cardOptions);
  const effects = useAppStore((state) => state.effects);
  const editMode = useAppStore((state) => state.editMode);
  const autoFit = useAppStore((state) => state.autoFit);
  const showPager = useAppStore((state) => state.showPager);
  const selectedCardId = useAppStore((state) => state.selectedCardId);
  const selectCard = useAppStore((state) => state.selectCard);
  const spaceId = useAppStore((state) => state.spaceId);
  const focused = useWindowFocus();
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<CanvasSize>({ w: 0, h: 0 });
  const [avail, setAvail] = useState<CanvasSize>({ w: 0, h: 0 });
  const [hint, setHint] = useState('');
  const [showMore, setShowMore] = useState(false);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const tr = useT();
  const trRef = useRef(tr);
  trRef.current = tr;
  const viewportW = useViewportWidth();

  /** 观察父容器（flex-1 可用区域），canvas 自身高度可因内容变高，不反过来影响测量 */
  useEffect(() => {
    if (stacked) return;
    const el = ref.current;
    const host = el?.parentElement;
    if (!host) return;
    const measure = () => {
      const rect = host.getBoundingClientRect();
      setAvail((prev) =>
        Math.abs(prev.w - rect.width) < 0.5 && Math.abs(prev.h - rect.height) < 0.5
          ? prev
          : { w: Math.round(rect.width), h: Math.round(rect.height) },
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    measure();
    return () => observer.disconnect();
  }, [stacked]);

  /**
   * W3 resize 管线：window.resize / visualViewport / orientationchange →
   * rAF 合批 + 150ms 防抖 → 幂等 reflow；页面隐藏跳过，拖动/缩放中挂起，松手补一次。
   * resize 重排走 applyReflow（静默），不进入 30 步撤销栈。
   */
  useEffect(() => {
    if (stacked || avail.w <= 0 || avail.h <= 0) return;
    let raf = 0;
    let timer = 0;
    let pending = false;

    const runReflow = () => {
      if (document.visibilityState === 'hidden') return;
      const state = useAppStore.getState();
      // W5-0 R5：关闭自动适配后不再 reflow，保持当前像素/span 布局，窄窗允许横向滚动
      if (!state.autoFit) return;
      // W5-0 P0-1：以只读基准布局为输入做派生；窗口往返时重新计算得到同一结果
      const baseSnap = state.spaces[state.spaceId]?.baseLayouts?.[state.layoutMode];
      const sourceWidgets: typeof state.widgets = { ...state.widgets };
      if (baseSnap) {
        Object.keys(baseSnap.widgets).forEach((id) => {
          const basePref = baseSnap.widgets[id];
          const live = state.widgets[id];
          sourceWidgets[id] = live ? { ...live, ...basePref, enabled: live.enabled } : basePref;
        });
      }
      const sourcePages = baseSnap ? baseSnap.pages : state.pages;
      const canvasW = Math.max(320, Math.round(avail.w));
      const availH = Math.max(240, Math.round(avail.h));
      type FlowItem = {
        id: string;
        page: number;
        span: number;
        w: number;
        h: number;
        x: number;
        y: number;
        meta: WidgetMeta;
        pref: NonNullable<(typeof state.widgets)[string]>;
      };
      const enabled: Instance[] = [];
      WIDGETS.forEach((meta) => {
        const pref = sourceWidgets[meta.id];
        const on = pref?.enabled ?? meta.defaultEnabled !== false;
        if (on) enabled.push({ id: meta.id, meta, duplicate: false });
      });
      Object.keys(sourceWidgets).forEach((id) => {
        if (!isDuplicateWidget(id)) return;
        const pref = sourceWidgets[id];
        if (!pref?.enabled) return;
        const meta = findWidget(widgetKind(id));
        if (meta) enabled.push({ id, meta, duplicate: true });
      });

      const grouped = new Map<number, FlowItem[]>();
      enabled.forEach((item) => {
        const pref = sourceWidgets[item.id] ?? { enabled: true, x: 0.5, y: 0.5 };
        // 默认 14 卡还没被整理/手动改过尺寸：保留 W2 的三行相对坐标，不强行改成 span
        if (pref.span == null && (pref.w == null || pref.manualSize === true)) {
          return;
        }
        // 已是紧凑/极限手动尺寸（contentScale < 0.80）：沿用像素路径，不抬到自动下限
        if (pref.span == null && pref.w != null && pref.h != null && contentScale(pref.w, pref.h, item.meta.defaultW, item.meta.defaultH) < 0.8) {
          return;
        }
        const span = pref.span && [2, 3, 4, 6].includes(pref.span)
          ? pref.span
          : spanForSize(pref.w ?? item.meta.defaultW, canvasW);
        const page = Math.max(0, Math.floor(sourcePages[item.id] ?? 0));
        const list = grouped.get(page) ?? [];
        list.push({
          id: item.id,
          page,
          span,
          w: pref.w ?? item.meta.defaultW,
          h: pref.h ?? item.meta.defaultH,
          x: pref.x,
          y: pref.y,
          meta: item.meta,
          pref,
        });
        grouped.set(page, list);
      });

      // 默认卡的最低桌面高度：1410×771 下画布约 547px，矮窗时保持该逻辑高度并允许外层滚动
      let virtualH = Math.max(availH, 547);
      let maxPage = Math.max(0, ...Object.keys(sourcePages).map((id) => Math.floor(sourcePages[id] ?? 0)), state.activePage);
      let spilled = 0;
      let spillTarget: number | null = null;
      const pxRects: Array<{ id: string; page: number; x: number; y: number; w: number; h: number; span: number }> = [];

      [...grouped.entries()]
        .sort((a, b) => a[0] - b[0])
        .forEach(([page, list]) => {
          const ordered = [...list].sort((a, b) => a.y - b.y || a.x - b.x);
          let queue = ordered;
          let currentPage = page;
          while (queue.length > 0) {
            const chunk = queue.slice(0, PAGE_LIMIT);
            const overflow = queue.slice(PAGE_LIMIT);
            if (overflow.length > 0) {
              maxPage += 1;
              spillTarget = spillTarget == null ? maxPage : spillTarget;
              spilled += overflow.length;
            }
            let cx = 32;
            let cy = 16;
            let rowH = 0;
            const usableRight = canvasW - 32;
            chunk.forEach((item) => {
              const meta = item.meta;
              const maxW = Math.max(meta.minW, meta.maxWidth);
              const maxH = Math.max(meta.minH, meta.maxH);
              let w = Math.min(maxW, Math.max(meta.minW, spanWidth(item.span, canvasW)));
              let h = Math.min(maxH, Math.max(meta.minH, item.pref.h ?? autoCardSize(meta).h));
              // 自动路径 contentScale 不低于 0.80：不够就抬到 0.80 对应的尺寸（不靠缩字）
              if (contentScale(w, h, meta.defaultW, meta.defaultH) < 0.8) {
                w = Math.min(maxW, Math.max(w, Math.ceil(meta.defaultW * 0.8)));
                h = Math.min(maxH, Math.max(h, Math.ceil(meta.defaultH * 0.8)));
              }
              if (w > usableRight - 32) {
                // 极窄桌面放不下：顺移下一页
                maxPage += 1;
                spillTarget = spillTarget == null ? maxPage : spillTarget;
                spilled += 1;
                pxRects.push({ id: item.id, page: maxPage, x: 32, y: 16, w: Math.floor(usableRight - 32), h, span: item.span });
                return;
              }
              if (cx + w > usableRight && cx > 32) {
                cx = 32;
                cy += rowH + 16;
                rowH = 0;
              }
              pxRects.push({ id: item.id, page: currentPage, x: cx, y: cy, w: Math.floor(w), h: Math.ceil(h), span: item.span });
              cx += Math.floor(w) + 16;
              rowH = Math.max(rowH, Math.ceil(h));
            });
            if (chunk.length > 0) {
              virtualH = Math.max(virtualH, cy + rowH + 16);
            }
            if (overflow.length === 0) break;
            queue = overflow;
            currentPage = maxPage;
            // 后续 chunk 若仍超容量，再继续顺延
          }
        });

      const entries = pxRects.map((rect) => ({
        id: rect.id,
        page: rect.page,
        span: rect.span,
        x: Math.min(0.98, Math.max(0.02, (rect.x + rect.w / 2) / canvasW)),
        y: Math.min(0.97, Math.max(0.03, (rect.y + rect.h / 2) / virtualH)),
        w: rect.w,
        h: rect.h,
      }));

      setSize((prev) =>
        Math.abs(prev.w - canvasW) < 0.5 && Math.abs(prev.h - virtualH) < 0.5 ? prev : { w: canvasW, h: virtualH },
      );

      if (entries.length > 0) {
        const changed = entries.some((entry) => {
          // 与当前已渲染的 live 状态比较：即使派生结果回到基准值，也要写回 live，
          // 否则上一个视口尺寸的派生坐标会残留（往返漂移根因）。
          const pref = state.widgets[entry.id];
          const oldPage = Math.floor(state.pages[entry.id] ?? 0);
          if (!pref) return true;
          return (
            pref.span !== entry.span ||
            pref.w !== entry.w ||
            pref.h !== entry.h ||
            oldPage !== entry.page ||
            Math.abs(pref.x - entry.x) > 0.00005 ||
            Math.abs(pref.y - entry.y) > 0.00005
          );
        });
        if (changed) {
          state.applyReflow(entries);
          // 自动重排立即落盘，避免页面卸载时把旧布局再冲回存储
          storageFlush();
        }
      }
      if (spilled > 0 && spillTarget != null) {
        const target = spillTarget;
        state.pushToast({
          title: trRef.current('layout.movedPage', { page: target + 1 }),
          detail: trRef.current('layout.reflowSpill', { count: spilled }),
          tone: 'info',
          actionLabel: trRef.current('layout.goSee'),
          action: () => state.setActivePage(target),
        });
      }
    };

    const busy = () =>
      Boolean(useAppStore.getState().dragging) || document.body.dataset.resizing === 'true';

    const schedule = () => {
      if (document.visibilityState === 'hidden') return;
      if (busy()) {
        pending = true;
        return;
      }
      window.clearTimeout(timer);
      window.cancelAnimationFrame(raf);
      raf = window.requestAnimationFrame(() => {
        timer = window.setTimeout(() => {
          if (busy()) {
            pending = true;
            return;
          }
          runReflow();
        }, 150);
      });
    };
    const onPointerUp = () => {
      if (!pending) return;
      pending = false;
      schedule();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') schedule();
    };

    window.addEventListener('resize', schedule);
    window.visualViewport?.addEventListener('resize', schedule);
    window.addEventListener('orientationchange', schedule);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    document.addEventListener('visibilitychange', onVisibility);
    const onReflowNow = () => schedule();
    window.addEventListener('lg:reflow-now', onReflowNow);
    schedule();
    return () => {
      window.clearTimeout(timer);
      window.cancelAnimationFrame(raf);
      window.removeEventListener('lg:reflow-now', onReflowNow);
      window.removeEventListener('resize', schedule);
      window.visualViewport?.removeEventListener('resize', schedule);
      window.removeEventListener('orientationchange', schedule);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [stacked, avail.w, avail.h, spaceId, autoFit]);

  /** 开卡后「去看看」：切到目标页并高亮新卡一小会儿 */
  useEffect(() => {
    let timer = 0;
    const onHighlight = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      if (!id) return;
      setHighlightId(id);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setHighlightId(null), 2800);
    };
    window.addEventListener('lg:highlight-card', onHighlight);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('lg:highlight-card', onHighlight);
    };
  }, []);

  /** 内置卡按注册表顺序，复制出来的副本排在后面；未知 id（旧版本遗留）直接忽略 */
  const instances = useMemo<Instance[]>(() => {
    const base = WIDGETS.map((meta) => ({ meta, id: meta.id, duplicate: false }));
    const extras: Instance[] = [];
    Object.keys(widgets).forEach((id) => {
      if (!isDuplicateWidget(id)) return;
      const meta = findWidget(widgetKind(id));
      if (meta) extras.push({ meta, id, duplicate: true });
    });
    return [...base, ...extras];
  }, [widgets]);

  const visible = instances.filter(
    (item) => widgets[item.id]?.enabled ?? (!item.duplicate && item.meta.defaultEnabled !== false),
  );

  const pageOf = (id: string) => Math.max(0, Math.floor(pages[id] ?? 0));
  const pageCount = Math.max(1, ...visible.map((item) => pageOf(item.id) + 1), activePage + 1);
  const pageItems = visible.filter((item) => pageOf(item.id) === activePage);

  /** W5-0 P0-2：首屏把卡片挂载切成小批（每帧 4 张），避免 33 卡同帧挂载造成长任务；最终视觉不变 */
  const [mountedCount, setMountedCount] = useState(0);
  useEffect(() => {
    setMountedCount(0);
    let cancelled = false;
    let timer = 0;
    const total = pageItems.length;
    let done = 0;
    const step = () => {
      if (cancelled) return;
      done = Math.min(total, done + 2);
      setMountedCount(done);
      if (done < total) timer = window.setTimeout(step, 16);
    };
    timer = window.setTimeout(step, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // 只跟随页/空间/卡片数量变化重新分批，不因坐标微调重挂
  }, [activePage, spaceId, pageItems.length]);
  const shownItems = mountedCount >= pageItems.length ? pageItems : pageItems.slice(0, mountedCount);

  /** 编辑模式重叠检测：按当前页可见卡片的实际中心与尺寸算 */
  const overlapIds = useMemo(() => {
    if (!editMode || size.w <= 0 || size.h <= 0) return [] as string[];
    const rects = pageItems.map((item) => {
      const pref = widgets[item.id];
      const meta = item.meta;
      const w = pref?.w ?? meta.defaultW;
      const h = pref?.h ?? meta.defaultH;
      const rect = centerToRect({ x: pref?.x ?? 0.5, y: pref?.y ?? 0.5, w, h }, size);
      return { ...rect, id: item.id };
    });
    const ids = new Set<string>();
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        if (rectsOverlap(rects[i], rects[j], 4)) {
          ids.add(rects[i].id);
          ids.add(rects[j].id);
        }
      }
    }
    return [...ids];
  }, [editMode, pageItems, widgets, size]);

  const renderStackedCard = (item: Instance) => {
    const options = cardOptions[item.id];
    const minHeight = Math.max(item.meta.id === 'frame' ? 120 : 0, item.meta.minH);
    const highlight = highlightId === item.id;
    return (
      <div
        key={item.id}
        className="flex justify-center"
        data-widget={item.id}
        data-zen-core={item.id === 'clock' || item.id === 'focus' || item.id === 'todo' ? 'true' : 'false'}
        data-contrast-card="true"
        data-card-id={item.id}
        data-min-h={item.meta.minH}
        data-card-radius={options?.radius != null ? 'custom' : undefined}
        data-card-border={options?.border === true ? 'on' : options?.border === false ? 'off' : undefined}
        style={{
          minHeight,
          ...(item.meta.id === 'frame' && minHeight < 120 ? { aspectRatio: '16 / 9' } : {}),
          ...(widgetText[item.id] ? { ['--lg-fg-rgb' as string]: rgbTriplet(widgetText[item.id]) } : {}),
          ...(options?.radius != null ? { ['--lg-card-radius' as string]: `${options.radius}px` } : {}),
          ...(options?.glass != null ? { ['--lg-card-glass' as string]: String(options.glass) } : {}),
        }}
      >
        <div
          className={cx('relative w-full max-w-full', highlight && 'rounded-glass ring-2 ring-[#E4B863]/[0.9]')}
          style={{ minHeight, height: minHeight }}
        >
          <WidgetInstanceProvider value={item.id}>
            <WidgetErrorBoundary cardId={item.id}>
              <Suspense fallback={null}>
                <item.meta.component />
              </Suspense>
            </WidgetErrorBoundary>
          </WidgetInstanceProvider>
          {editMode && (
            <button
              type="button"
              onClick={() => selectCard(item.id)}
              aria-label={`选中${item.meta.label}`}
              aria-pressed={selectedCardId === item.id}
              className={cx(
                'absolute inset-0 z-10 rounded-glass bg-transparent p-0 focus:outline-none',
                selectedCardId === item.id
                  ? 'cursor-pointer ring-2 ring-[#E4B863]/[0.85] shadow-[0_0_0_1px_rgba(243,220,168,0.28),0_0_28px_rgba(228,184,99,0.22)]'
                  : 'cursor-pointer ring-1 ring-[#E4B863]/[0.3]',
              )}
              style={options?.radius != null ? { borderRadius: `${options.radius}px` } : undefined}
            />
          )}
        </div>
      </div>
    );
  };

  if (stacked) {
    /** 窄屏核心 8 卡（顺序固定）；其余折叠到「更多卡片」，折叠状态只在本组件里，不写回桌面布局 */
    const CORE = CORE_NARROW_IDS;
    const byId = new Map(visible.map((item) => [item.id, item]));
    const core: Instance[] = [];
    CORE.forEach((id) => {
      const item = byId.get(id);
      if (item) {
        core.push(item);
        byId.delete(id);
      }
    });
    const rest = [...byId.values()];
    // 核心卡被用户关掉时用其它卡补足 8 张，保证首屏不会空半屏
    for (const item of rest) {
      if (core.length >= 8) break;
      core.push(item);
      byId.delete(item.id);
    }
    const folded = [...byId.values()];
    const columns = viewportW < 600 ? 1 : viewportW < 900 ? 2 : viewportW < 1200 ? 3 : 4;
    return (
      <div className="mt-2 pb-8" data-stacked="true" data-stacked-columns={columns}>
        <p className="mb-2 px-1 text-[9.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.45)]">{tr('narrow.coreHint')}</p>
        <div className="grid items-stretch gap-2.5" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
          {core.map(renderStackedCard)}
          {showMore && folded.map(renderStackedCard)}
        </div>
        {folded.length > 0 && (
          <div className="mt-3 flex justify-center">
            <button
              type="button"
              onClick={() => setShowMore((value) => !value)}
              aria-expanded={showMore}
              className="rounded-full border border-white/[0.14] bg-white/[0.06] px-3 py-1.5 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.72)] hover:bg-white/[0.12]"
            >
              {showMore ? tr('narrow.hideMore') : tr('narrow.more', { count: folded.length })}
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <div
        ref={ref}
        className="widget-canvas relative z-20 w-full"
        style={{ height: size.h > 0 ? size.h : undefined, minHeight: size.h > 0 ? undefined : '100%' }}
        data-edge-light={effects.edgeLight ? 'true' : 'false'}
        data-window-focus={focused ? 'on' : 'off'}
        data-edit-mode={editMode ? 'on' : 'off'}
        data-page={activePage + 1}
        data-page-count={pageCount}
      >
        {editMode && (
          <div
            aria-hidden="true"
            data-edit-guides="true"
            className="pointer-events-none absolute inset-0 rounded-[26px]"
            style={{
              backgroundImage:
                'repeating-linear-gradient(to right, rgba(228,184,99,0.13) 0, rgba(228,184,99,0.13) 1px, transparent 1px, transparent calc(100% / 12)), linear-gradient(to bottom, rgba(228,184,99,0.06) 1px, transparent 1px)',
              backgroundSize: '100% 100%, 32px 32px',
              maskImage: 'linear-gradient(90deg, transparent 0, #000 2%, #000 98%, transparent 100%)',
              opacity: 0.85,
            }}
          />
        )}
        {editMode && overlapIds.length > 0 && (
          <button
            type="button"
            data-overlap-banner="true"
            aria-label={tr('layout.overlapLabel')}
            onClick={() => window.dispatchEvent(new CustomEvent('lg:arrange-now'))}
            className="pointer-events-auto absolute left-1/2 top-0 z-40 -translate-x-1/2 rounded-full border border-[#FFB4A8]/[0.5] bg-[#0A111F]/[0.9] px-3 py-1.5 text-[11px] text-[#FFB4A8] shadow-[0_10px_30px_rgba(3,7,18,0.45)] backdrop-blur-md hover:bg-[#0A111F]"
          >
            {tr('layout.overlap', { count: overlapIds.length })}
          </button>
        )}
        {size.w > 0 && (
          shownItems.map((item) => (
            <DraggableWidget
              key={item.id}
              instance={item}
              size={size}
              focused={focused}
              editMode={editMode}
              announce={setHint}
              highlighted={highlightId === item.id}
            />
          ))
        )}
        {size.w > 0 && pageItems.length === 0 && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center px-6 text-center" data-page-empty="true">
            <div>
              <p className="text-[13px] text-[rgb(var(--lg-fg-rgb)/0.68)]">{tr('pager.empty')}</p>
              <p className="mt-1 text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.42)]">{tr('pager.emptyHint')}</p>
            </div>
          </div>
        )}
        <div className="sr-only" role="status" aria-live="polite">
          {hint}
        </div>
      </div>
      {showPager && (
      <nav
        aria-label={tr('pager.label')}
        data-pager="true"
        data-zen-hide="true"
        className={cx(
          'pointer-events-auto absolute left-1/2 z-30 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/[0.12] bg-[#0A111F]/[0.62] px-2 py-1 text-[10px] text-white/65 backdrop-blur-[18px]',
          editMode ? 'bottom-[66px]' : 'bottom-1',
        )}
      >
        <button
          type="button"
          aria-label={tr('pager.prev')}
          disabled={activePage <= 0}
          onClick={() => setActivePage(activePage - 1)}
          className="grid h-5 w-5 place-items-center rounded-full hover:bg-white/[0.12] disabled:opacity-30"
        >
          ‹
        </button>
        {Array.from({ length: pageCount }, (_, index) => (
          <button
            key={index}
            type="button"
            data-page-btn={index + 1}
            aria-label={tr('pager.page', { n: index + 1 })}
            aria-current={index === activePage ? 'page' : undefined}
            onClick={() => setActivePage(index)}
            className={cx(
              'grid h-5 min-w-5 place-items-center rounded-full px-1.5 tnum transition-colors',
              index === activePage ? 'bg-[#E4B863]/[0.28] text-[#F3DCA8]' : 'hover:bg-white/[0.12]',
            )}
          >
            {index + 1}
          </button>
        ))}
        <button
          type="button"
          aria-label={tr('pager.next')}
          disabled={activePage >= pageCount - 1}
          onClick={() => setActivePage(activePage + 1)}
          className="grid h-5 w-5 place-items-center rounded-full hover:bg-white/[0.12] disabled:opacity-30"
        >
          ›
        </button>
      </nav>
      )}
    </>
  );
}
