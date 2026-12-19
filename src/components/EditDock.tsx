import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useAppStore } from '../store/useAppStore';
import { WIDGETS, findWidget } from '../widgets/registry';
import { isDuplicateWidget, widgetKind } from '../lib/widgets';
import { PAGE_LIMIT, arrangeGrid, autoCardSize, findEmptySlot, rectsOverlap, spanWidth } from '../lib/layout';
import { useT } from '../i18n/useT';
import { cx } from '../lib/format';
import { spring, useMotionOK, useTransition } from '../hooks/useMotion';
import { HistoryButtons } from './HistoryButtons';
import { useConfirm } from './ConfirmDialog';

const PRESETS = [
  { color: '#16233F', label: '藏青' },
  { color: '#0E1626', label: '墨黑' },
  { color: '#3D4A63', label: '石板' },
  { color: '#F5EFE2', label: '月白' },
  { color: '#F3DCA8', label: '暖金' },
  { color: '#8FC7B4', label: '竹青' },
];

type Tab = 'move' | 'visibility' | 'color';

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'move', label: '位置' },
  { id: 'visibility', label: '显隐' },
  { id: 'color', label: '文字色' },
];

const NEW_IDS = new Set(WIDGETS.filter((meta) => meta.defaultEnabled === false).map((meta) => meta.id));

/**
 * 进入编辑卡片后浮在底部的小工具条：位置 / 显隐 / 文字色。
 * 选中某张卡后，上方出现「更多详细设置」，单卡设置从那里进。
 */
export function EditDock() {
  const widgets = useAppStore((state) => state.widgets);
  const widgetText = useAppStore((state) => state.widgetText);
  const text = useAppStore((state) => state.text);
  const setEditMode = useAppStore((state) => state.setEditMode);
  const toggleWidget = useAppStore((state) => state.toggleWidget);
  const removeWidgetInstance = useAppStore((state) => state.removeWidgetInstance);
  const setWidgetText = useAppStore((state) => state.setWidgetText);
  const applyLayout = useAppStore((state) => state.applyLayout);
  const resetLayout = useAppStore((state) => state.resetLayout);
  const pushToast = useAppStore((state) => state.pushToast);
  const setActivePage = useAppStore((state) => state.setActivePage);
  const pages = useAppStore((state) => state.pages);
  const activePage = useAppStore((state) => state.activePage);
  const tr = useT();
  const openCardSettings = useAppStore((state) => state.openCardSettings);
  const [tab, setTab] = useState<Tab | null>(null);
  const [query, setQuery] = useState('');
  const [alignOpen, setAlignOpen] = useState(false);
  const [sizeOpen, setSizeOpen] = useState(false);
  const [overlapCount, setOverlapCount] = useState(0);
  const [avoidPointer, setAvoidPointer] = useState(false);
  const dockRootRef = useRef<HTMLDivElement>(null);
  const selectedCardId = useAppStore((state) => state.selectedCardId);
  const selectedCardIds = useAppStore((state) => state.selectedCardIds);
  const alignWidgets = useAppStore((state) => state.alignWidgets);
  const editMode = useAppStore((state) => state.editMode);
  const dragging = useAppStore((state) => state.dragging);
  const { ask, dialog: confirmDialog } = useConfirm();
  const t = useTransition(spring);
  const ok = useMotionOK();

  /** 设置页里的「管理显隐 / 调文字色」直接跳到对应页签 */
  useEffect(() => {
    const onTab = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (detail === 'visibility' || detail === 'color' || detail === 'move') setTab(detail);
    };
    window.addEventListener('lg:edit-tab', onTab);
    return () => window.removeEventListener('lg:edit-tab', onTab);
  }, []);

  const rows = useMemo(() => {
    const base = WIDGETS.map((meta) => ({ id: meta.id, label: meta.label }));
    const copies = Object.keys(widgets)
      .filter(isDuplicateWidget)
      .map((id) => ({ id, label: `${findWidget(widgetKind(id))?.label ?? widgetKind(id)} · 副本` }));
    return [...base, ...copies];
  }, [widgets]);

  /**
   * 和画布用同一套「是否显示」的判断：
   * 没有偏好记录时看卡片元数据的 defaultEnabled，不能一律当作已开启，
   * 否则「自动整理」会把示例卡这类默认关闭的卡顺手打开并写进存储。
   */
  const isOn = (id: string) => widgets[id]?.enabled ?? (findWidget(widgetKind(id))?.defaultEnabled !== false);

  const enabledRows = rows.filter((row) => isOn(row.id));
  const selectedRow = rows.find((row) => row.id === selectedCardId) ?? null;
  const visibleRows = rows
    .filter((row) => row.label.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => Number(isOn(b.id)) - Number(isOn(a.id)));

  const finish = () => {
    setEditMode(false);
    setTab(null);
    pushToast({ title: '卡片已保存', detail: '布局与单卡设置都已写入本机', tone: 'ok' });
  };

  const pageOf = (id: string) => Math.max(0, Math.floor(pages[id] ?? 0));

  /** W5-0 P1-3：重叠检测直接读真实卡片 DOM 矩形，与 span/reflow 模型保持一致 */
  useEffect(() => {
    if (!editMode) {
      setOverlapCount(0);
      return;
    }
    let raf = 0;
    let highlighted: HTMLElement[] = [];
    const clearHighlight = () => {
      highlighted.forEach((el) => delete el.dataset.overlap);
      highlighted = [];
    };
    const measure = () => {
      raf = 0;
      const all = Array.from(document.querySelectorAll<HTMLElement>('[data-card-id]'));
      const frames = all.filter((el) => {
        if (el.dataset.cardId == null) return false;
        if (Number(el.dataset.page ?? -1) !== activePage) return false;
        const rect = el.getBoundingClientRect();
        return rect.width > 1 && rect.height > 1;
      });
      const rects = frames
        .map((el) => ({ id: el.dataset.cardId ?? '', el, rect: el.getBoundingClientRect() }))
        .filter((item) => item.id && item.rect.width > 0 && item.rect.height > 0)
        .map((item) => ({ id: item.id, el: item.el, x: item.rect.left, y: item.rect.top, w: item.rect.width, h: item.rect.height }));
      const ids = new Set<string>();
      for (let i = 0; i < rects.length; i += 1) {
        for (let j = i + 1; j < rects.length; j += 1) {
          if (rectsOverlap(rects[i], rects[j], 2)) {
            ids.add(rects[i].id);
            ids.add(rects[j].id);
          }
        }
      }
      clearHighlight();
      rects.forEach((item) => {
        if (ids.has(item.id)) {
          item.el.dataset.overlap = 'true';
          highlighted.push(item.el);
        }
      });
      setOverlapCount(ids.size);
    };
    const schedule = () => {
      if (raf) return;
      raf = requestAnimationFrame(measure);
    };
    schedule();
    const onPointerMove = () => {
      if (useAppStore.getState().dragging || document.body.dataset.resizing === 'true') schedule();
    };
    const onResize = () => schedule();
    window.addEventListener('resize', onResize);
    window.addEventListener('lg:reflow-now', onResize);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onResize, { passive: true });
    return () => {
      if (raf) cancelAnimationFrame(raf);
      clearHighlight();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('lg:reflow-now', onResize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onResize);
    };
  }, [activePage, editMode, widgets, pages, dragging]);

  /** W5 N3：单一状态机 derive：仅 dragging 且指针真正命中任一编辑浮层（外扩 0px）时隐藏；非 dragging 永远可见 */
  useEffect(() => {
    if (!editMode) {
      setAvoidPointer(false);
      return undefined;
    }
    let raf = 0;
    let px = -9999;
    let py = -9999;
    let focusInside = false;
    const derive = () => {
      raf = 0;
      const s = useAppStore.getState();
      if (!s.dragging || !s.editMode || document.hidden) {
        setAvoidPointer(false);
        return;
      }
      if (focusInside || dockRootRef.current?.contains(document.activeElement)) {
        setAvoidPointer(false);
        return;
      }
      if (px < -1000 || py < -1000) {
        setAvoidPointer(false);
        return;
      }
      const hit = Array.from(document.querySelectorAll<HTMLElement>('[data-edit-overlay]')).some((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return false;
        return px >= rect.left && px <= rect.right && py >= rect.top && py <= rect.bottom;
      });
      setAvoidPointer(hit);
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(derive);
    };
    const onMove = (event: PointerEvent) => {
      px = event.clientX;
      py = event.clientY;
      schedule();
    };
    const onPointerLeave = () => {
      px = -9999;
      py = -9999;
      schedule();
    };
    const onFocusIn = () => {
      focusInside = Boolean(dockRootRef.current?.contains(document.activeElement));
      schedule();
    };
    const onFocusOut = () => {
      focusInside = Boolean(dockRootRef.current?.contains(document.activeElement));
      schedule();
    };
    const forceVisible = () => {
      focusInside = false;
      px = -9999;
      py = -9999;
      schedule();
    };
    const onVis = () => {
      if (document.hidden) forceVisible();
      else schedule();
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', schedule, { passive: true });
    window.addEventListener('pointercancel', schedule, { passive: true });
    window.addEventListener('blur', forceVisible);
    window.addEventListener('focusin', onFocusIn);
    window.addEventListener('focusout', onFocusOut);
    document.addEventListener('pointerleave', onPointerLeave);
    document.addEventListener('visibilitychange', onVis);
    schedule();
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', schedule);
      window.removeEventListener('pointercancel', schedule);
      window.removeEventListener('blur', forceVisible);
      window.removeEventListener('focusin', onFocusIn);
      window.removeEventListener('focusout', onFocusOut);
      document.removeEventListener('pointerleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [editMode, dragging]);

  const getCanvasSize = () => {
    const rect = document.querySelector('.widget-canvas')?.getBoundingClientRect();
    return {
      w: Math.round(rect?.width ?? Math.max(320, window.innerWidth - 64)),
      h: Math.round(rect?.height ?? Math.max(240, window.innerHeight - 176)),
    };
  };

  const targetIds = () => {
    const selected = selectedCardIds.length > 0
      ? selectedCardIds
      : (selectedCardId ? [selectedCardId] : []);
    const onPage = new Set(rows.filter((row) => isOn(row.id) && pageOf(row.id) === activePage).map((row) => row.id));
    const picked = selected.filter((id) => onPage.has(id));
    if (picked.length > 0) return picked;
    return enabledRows.filter((row) => pageOf(row.id) === activePage).map((row) => row.id);
  };

  const applyAlign = (mode: 'left' | 'right' | 'top' | 'bottom' | 'centerH' | 'centerV' | 'grid') => {
    const ids = targetIds();
    if (ids.length === 0) return;
    alignWidgets(ids, mode, getCanvasSize());
    setAlignOpen(false);
    pushToast({ title: tr('align.done', { count: ids.length }), tone: 'ok' });
  };

  const applyUniform = (mode: 'w' | 'h' | '2' | '3' | '4') => {
    const ids = targetIds().filter((id) => widgetKind(id) !== 'quicklaunch');
    const exemptCount = targetIds().length - ids.length;
    if (ids.length === 0) {
      pushToast({ title: tr('align.quickExempt'), tone: 'info' });
      return;
    }
    const canvas = getCanvasSize();
    const selectedPref = selectedCardId ? widgets[selectedCardId] : undefined;
    const widths = ids.map((id) => widgets[id]?.w ?? findWidget(widgetKind(id))?.defaultW ?? 200);
    const heights = ids.map((id) => widgets[id]?.h ?? findWidget(widgetKind(id))?.defaultH ?? 140);
    const targetW = selectedPref?.w ?? Math.max(...widths);
    const targetH = selectedPref?.h ?? Math.max(...heights);
    const entries = ids.map((id) => {
      const pref = widgets[id] ?? { enabled: true, x: 0.5, y: 0.5 };
      const meta = findWidget(widgetKind(id));
      let w = pref.w ?? meta?.defaultW ?? 200;
      let h = pref.h ?? meta?.defaultH ?? 140;
      let span: number | undefined = pref.span;
      if (mode === 'w') w = Math.max(meta?.minW ?? 0, Math.min(meta?.maxWidth ?? 9999, targetW));
      else if (mode === 'h') h = Math.max(meta?.minH ?? 0, Math.min(meta?.maxH ?? 9999, targetH));
      else {
        const n = Number(mode) as 2 | 3 | 4;
        span = n;
        w = Math.max(meta?.minW ?? 0, Math.min(meta?.maxWidth ?? 9999, spanWidth(n, canvas.w)));
      }
      return {
        id,
        x: pref.x,
        y: pref.y,
        w,
        h,
        span,
        page: pageOf(id),
      };
    });
    applyLayout(entries);
    setSizeOpen(false);
    pushToast({
      title: tr('align.resized', { count: ids.length }),
      detail: exemptCount > 0 ? tr('align.quickExemptCount', { count: exemptCount }) : undefined,
      tone: 'ok',
    });
  };

  const arrange = () => {
    // 用真正承载卡片的画布尺寸，而不是窗口：画布上下有搜索栏和内边距，
    // 混用窗口尺寸会让整排卡片在换算中心点时整体偏移，边缘互相压住。
    const canvasEl = document.querySelector('.widget-canvas');
    const canvasRect = canvasEl?.getBoundingClientRect();
    const canvas = {
      w: Math.round(canvasRect?.width ?? Math.max(320, window.innerWidth - 64)),
      h: Math.round(canvasRect?.height ?? Math.max(240, window.innerHeight - 176)),
    };
    const grouped = new Map<number, Array<{ id: string; x: number; y: number; w: number; h: number; minW: number; minH: number; maxW: number; maxH: number; defaultW: number; defaultH: number }>>();
    enabledRows
      .map((row) => {
        const pref = widgets[row.id];
        const meta = findWidget(widgetKind(row.id));
        if (!meta) return null;
        return {
          id: row.id,
          page: pageOf(row.id),
          x: pref?.x ?? 0.5,
          y: pref?.y ?? 0.5,
          w: pref?.w ?? meta.defaultW,
          h: pref?.h ?? meta.defaultH,
          minW: meta.minW,
          minH: meta.minH,
          maxW: meta.maxWidth,
          maxH: meta.maxH,
          defaultW: meta.defaultW,
          defaultH: meta.defaultH,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .forEach((item) => {
        const bucket = grouped.get(item.page) ?? [];
        bucket.push(item);
        grouped.set(item.page, bucket);
      });

    let maxPage = Math.max(activePage, ...Object.keys(pages).map((id) => pages[id] ?? 0));
    const entries: Array<{ id: string; x: number; y: number; w: number; h: number; span?: number; page: number }> = [];
    [...grouped.entries()]
      .sort((a, b) => a[0] - b[0])
      .forEach(([page, list]) => {
        const ordered = [...list].sort((a, b) => a.y - b.y || a.x - b.x);
        // 单页超过 15 张时把多出来的顺延到新页，保证每页上限
        for (let start = 0; start < ordered.length; start += PAGE_LIMIT) {
          const chunk = ordered.slice(start, start + PAGE_LIMIT);
          const targetPage = start === 0 ? page : (maxPage += 1);
          const rects = arrangeGrid(chunk, canvas);
          rects.forEach((rect) => {
            entries.push({
              id: rect.id,
              x: Math.min(0.98, Math.max(0.02, (rect.x + rect.w / 2) / Math.max(1, canvas.w))),
              y: Math.min(0.97, Math.max(0.03, (rect.y + rect.h / 2) / Math.max(1, canvas.h))),
              w: rect.w,
              h: rect.h,
              span: rect.span,
              page: targetPage,
            });
          });
        }
      });
    applyLayout(entries);
    pushToast({ title: tr('layout.arranged'), detail: tr('layout.arrangedDetail', { count: entries.length }), tone: 'ok' });
  };

  const arrangeRef = useRef(arrange);
  arrangeRef.current = arrange;
  useEffect(() => {
    const onArrange = () => arrangeRef.current();
    window.addEventListener('lg:arrange-now', onArrange);
    return () => window.removeEventListener('lg:arrange-now', onArrange);
  }, []);

  /** 开启隐藏卡：先找当前页空位，放不下进下一页；被放到其它页时 Toast 提供「去看看」 */
  const toggleRow = (id: string) => {
    const wasOn = isOn(id);
    if (wasOn) {
      toggleWidget(id);
      return;
    }
    const meta = findWidget(widgetKind(id));
    const canvasEl = document.querySelector('.widget-canvas');
    const canvasRect = canvasEl?.getBoundingClientRect();
    const canvas = {
      w: Math.round(canvasRect?.width ?? Math.max(320, window.innerWidth - 64)),
      h: Math.round(canvasRect?.height ?? Math.max(240, window.innerHeight - 176)),
    };
    const state = useAppStore.getState();
    const enabledOn = (page: number) =>
      Object.keys(state.widgets).filter((key) => {
        if (key === id) return false;
        const pref = state.widgets[key];
        const m = findWidget(widgetKind(key));
        const enabled = pref?.enabled ?? (m?.defaultEnabled !== false);
        return enabled && Math.max(0, Math.floor(state.pages[key] ?? 0)) === page;
      });
    const occupiedOn = (page: number) =>
      enabledOn(page).map((key) => {
        const pref = state.widgets[key];
        const m = findWidget(widgetKind(key));
        const w = pref?.w ?? m?.defaultW ?? 200;
        const h = pref?.h ?? m?.defaultH ?? 140;
        return {
          x: (pref?.x ?? 0.5) * canvas.w - w / 2,
          y: (pref?.y ?? 0.5) * canvas.h - h / 2,
          w,
          h,
        };
      });
    const size = meta ? autoCardSize(meta) : { w: 200, h: 140 };
    let page = activePage;
    let slot: { x: number; y: number } | null = null;
    for (let guard = 0; guard < 64; guard += 1) {
      if (enabledOn(page).length < PAGE_LIMIT) {
        const occupied = occupiedOn(page);
        const candidate = {
          x: 32,
          y: 16,
          w: Math.max(meta?.minW ?? 0, size.w),
          h: Math.max(meta?.minH ?? 0, size.h),
        };
        // 当前页从最近空位开始找；后续页从左上角开始
        const slotRect = findEmptySlot(occupied, candidate, canvas);
        if (slotRect && !occupied.some((rect) => rectsOverlap(slotRect, rect, 6))) {
          slot = { x: slotRect.x + slotRect.w / 2, y: slotRect.y + slotRect.h / 2 };
          break;
        }
      }
      page += 1;
    }
    if (page > 63) page = activePage;
    if (!slot) {
      // 极端情况下找不到空位：仍落在目标页中心，至少不会叠进别的页
      slot = { x: canvas.w / 2, y: canvas.h / 2 };
    }
    const result = toggleWidget(id, {
      page,
      x: slot.x / Math.max(1, canvas.w),
      y: slot.y / Math.max(1, canvas.h),
      w: size.w,
      h: size.h,
    });
    if (result.enabled && result.moved) {
      const target = result.page;
      pushToast({
        title: tr('layout.movedPage', { page: target + 1 }),
        detail: page > activePage + 1 ? tr('layout.pageCap', { count: PAGE_LIMIT }) : undefined,
        tone: 'info',
        actionLabel: tr('layout.goSee'),
        action: () => {
          setActivePage(target);
          window.setTimeout(() => window.dispatchEvent(new CustomEvent('lg:highlight-card', { detail: id })), 80);
        },
      });
    }
  };

  return (
    <div ref={dockRootRef} data-edit-dock="true" className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex flex-col items-center gap-2 px-4">
      <AnimatePresence mode="popLayout">
        {selectedRow ? (
          <motion.div
            key="selected-card"
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.98 }}
            transition={t}
            data-edit-overlay="true"
            data-avoid={avoidPointer ? 'true' : 'false'}
            className="glass lg-panel lg-panel-dark pointer-events-auto flex max-w-[calc(100vw-32px)] items-center gap-2 rounded-full border border-[#E4B863]/[0.3] py-1 pl-3 pr-1 text-[10.5px] text-white/60 shadow-[0_12px_34px_rgba(3,7,18,0.45)]"
          >
            <span className="max-w-[150px] truncate">
              已选中 <span className="text-[#F3DCA8]">{selectedRow.label}</span>
            </span>
            <button
              type="button"
              onClick={() => openCardSettings(selectedRow.id)}
              className="flex shrink-0 items-center gap-1 rounded-full border border-[#E4B863]/[0.4] bg-[#E4B863]/[0.15] px-3 py-1.5 text-[10.5px] text-[#F3DCA8] transition-colors duration-300 hover:bg-[#E4B863]/[0.26]"
            >
              更多详细设置
              <svg width="9" height="9" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                <path d="M3.2 1.8 6.6 5l-3.4 3.2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </motion.div>
        ) : (
          <motion.p
            key="selected-hint"
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={t}
            data-edit-overlay="true"
            data-avoid={avoidPointer ? 'true' : 'false'}
            className="glass lg-panel lg-panel-dark pointer-events-none rounded-full border border-white/[0.1] px-3 py-1 text-[9.5px] text-white/55"
          >
            点一张卡片选中，再点「更多详细设置」
          </motion.p>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {tab && (
          <motion.div
            key={tab}
            initial={ok ? { opacity: 0, y: 12, scale: 0.98 } : { opacity: 1 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={t}
            role="dialog"
            aria-label={tab === 'visibility' ? '卡片显隐' : tab === 'color' ? '卡片文字颜色' : '布局提示'}
            data-edit-overlay="true"
            data-avoid={avoidPointer ? 'true' : 'false'}
            className="glass lg-panel lg-panel-dark pointer-events-auto flex max-h-[min(48vh,420px)] w-[352px] max-w-[calc(100vw-32px)] flex-col overflow-hidden rounded-[20px] border border-white/[0.14] p-3 text-white shadow-[0_20px_60px_rgba(2,6,16,0.55)]"
          >
            {tab === 'move' && (
              <div className="space-y-2.5">
                <p className="text-[10px] uppercase tracking-[0.2em] text-white/40">布局</p>
                <span className="text-[11px] leading-relaxed text-white/65">{tr('layout.editHint')}</span>
                <div className="flex gap-2 pt-0.5" data-align-actions="true">
                  <button
                    type="button"
                    data-align-btn="true"
                    aria-expanded={alignOpen}
                    onClick={() => {
                      setAlignOpen((value) => !value);
                      setSizeOpen(false);
                    }}
                    className="flex h-8 flex-1 items-center justify-center rounded-lg border border-[#E4B863]/[0.4] bg-[#E4B863]/[0.16] text-[10.5px] text-[#F3DCA8] transition-colors duration-300 hover:bg-[#E4B863]/[0.26]"
                  >
                    {tr('align.title')}
                  </button>
                  <button
                    type="button"
                    data-uniform-btn="true"
                    aria-expanded={sizeOpen}
                    onClick={() => {
                      setSizeOpen((value) => !value);
                      setAlignOpen(false);
                    }}
                    className="flex h-8 flex-1 items-center justify-center rounded-lg border border-[#E4B863]/[0.4] bg-[#E4B863]/[0.16] text-[10.5px] text-[#F3DCA8] transition-colors duration-300 hover:bg-[#E4B863]/[0.26]"
                  >
                    {tr('uniform.title')}
                  </button>
                </div>
                {alignOpen && (
                  <div data-align-panel="true" className="grid grid-cols-3 gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.04] p-2">
                    {([
                      ['left', tr('align.left')],
                      ['centerH', tr('align.centerH')],
                      ['right', tr('align.right')],
                      ['top', tr('align.top')],
                      ['centerV', tr('align.centerV')],
                      ['bottom', tr('align.bottom')],
                      ['grid', tr('align.grid')],
                    ] as const).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        data-align-option={mode}
                        onClick={() => applyAlign(mode)}
                        className="rounded-lg border border-white/[0.12] bg-white/[0.05] px-1.5 py-1.5 text-[10px] text-white/80 hover:bg-white/[0.12]"
                      >
                        {label}
                      </button>
                    ))}
                    <button
                      type="button"
                      data-align-option="arrange"
                      onClick={() => {
                        setAlignOpen(false);
                        arrange();
                      }}
                      className="rounded-lg border border-[#E4B863]/[0.3] bg-[#E4B863]/[0.12] px-1.5 py-1.5 text-[10px] text-[#F3DCA8] hover:bg-[#E4B863]/[0.22]"
                    >
                      {tr('layout.autoArrange')}
                    </button>
                    <p className="col-span-3 text-[9.5px] leading-relaxed text-white/45">{tr('align.hint')}</p>
                  </div>
                )}
                {sizeOpen && (
                  <div data-uniform-panel="true" className="space-y-1.5 rounded-xl border border-white/[0.1] bg-white/[0.04] p-2">
                    <div className="grid grid-cols-3 gap-1.5">
                      {([
                        ['w', tr('uniform.w')],
                        ['h', tr('uniform.h')],
                        ['2', tr('uniform.span2')],
                        ['3', tr('uniform.span3')],
                        ['4', tr('uniform.span4')],
                      ] as const).map(([mode, label]) => (
                        <button
                          key={mode}
                          type="button"
                          data-uniform-option={mode}
                          onClick={() => applyUniform(mode)}
                          className="rounded-lg border border-white/[0.12] bg-white/[0.05] px-1.5 py-1.5 text-[10px] text-white/80 hover:bg-white/[0.12]"
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <p className="text-[9.5px] leading-relaxed text-white/45">{tr('uniform.hint')}</p>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setAlignOpen(false);
                    setSizeOpen(false);
                    arrange();
                  }}
                  className="w-full rounded-lg border border-white/[0.14] py-1.5 text-[10.5px] text-white/65 transition-colors duration-300 hover:bg-white/[0.1] hover:text-white/90"
                >
                  {tr('layout.autoArrange')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void ask({
                        title: '恢复默认布局？',
                        description:
                          '所有卡片会回到默认位置和尺寸，隐藏的卡片会重新显示，复制出来的副本会被清除。恢复后可以用撤销找回来。',
                        confirmLabel: '恢复默认',
                        tone: 'danger',
                      }).then((confirmed) => {
                        if (!confirmed) return;
                        resetLayout();
                        pushToast({ title: '已恢复默认布局', detail: '如果不小心点了，按 Ctrl+Z 可以撤销', tone: 'info' });
                      });
                    }}
                  className="w-full rounded-lg border border-white/[0.12] px-2.5 py-1.5 text-[10px] text-white/50 transition-colors duration-300 hover:bg-white/[0.1] hover:text-white/80"
                >
                  恢复默认
                </button>
              </div>
            )}

            {tab === 'visibility' && (
              <>
                <div className="flex shrink-0 items-center justify-between gap-2">
                  <p className="text-[10px] uppercase tracking-[0.2em] text-white/40">卡片显隐</p>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={arrange}
                      className="h-6 shrink-0 rounded-full border border-[#E4B863]/[0.4] bg-[#E4B863]/[0.15] px-2 text-[10px] text-[#F3DCA8] hover:bg-[#E4B863]/[0.26]"
                    >
                      {tr('layout.autoArrange')}
                    </button>
                    <input
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder="搜索卡片"
                      aria-label="搜索卡片"
                      className="h-6 w-24 rounded-full border border-white/[0.12] bg-white/[0.06] px-2 text-[10px] text-white/80 placeholder:text-white/30 focus:border-white/[0.3] focus:outline-none"
                    />
                  </div>
                </div>
                <div
                  className="mt-2 min-h-0 flex-1 space-y-[2px] overflow-y-auto no-scrollbar"
                  style={{ maskImage: 'linear-gradient(to bottom, #000 calc(100% - 18px), transparent)' }}
                >
                  {visibleRows.map((row) => {
                    const on = isOn(row.id);
                    return (
                      <div key={row.id} className="group flex items-center gap-2 rounded-lg px-1.5 py-[5px] hover:bg-white/[0.06]">
                        <span className={cx('min-w-0 flex-1 truncate text-[11px]', on ? 'text-white/85' : 'text-white/45')}>
                          {row.label}
                          {NEW_IDS.has(row.id) && !on && (
                            <span className="ml-1 rounded-full bg-[#E4B863]/[0.18] px-1 py-[1px] text-[7.5px] text-[#F3DCA8]">新</span>
                          )}
                        </span>
                        <motion.button
                          type="button"
                          role="switch"
                          aria-checked={on}
                          aria-label={`${on ? '隐藏' : '显示'}${row.label}`}
                          onClick={() => toggleRow(row.id)}
                          whileTap={{ scale: 0.9 }}
                          animate={{
                            backgroundColor: on ? 'rgba(228,184,99,0.58)' : 'rgba(255,255,255,0.14)',
                            boxShadow: on
                              ? '0 0 0 1px rgba(228,184,99,0.18), inset 0 1px 0 rgba(255,255,255,0.25)'
                              : 'inset 0 1px 0 rgba(255,255,255,0.08)',
                          }}
                          transition={t}
                          className="relative h-[16px] w-[28px] shrink-0 rounded-full"
                        >
                          <motion.span
                            initial={false}
                            animate={{ x: on ? 12 : 0, backgroundColor: on ? 'rgba(243,220,168,1)' : 'rgba(255,255,255,0.92)' }}
                            transition={t}
                            className="absolute left-[2px] top-[2px] h-3 w-3 rounded-full shadow-[0_1px_3px_rgba(0,0,0,0.35)]"
                          />
                        </motion.button>
                        {isDuplicateWidget(row.id) && (
                          <button
                            type="button"
                            onClick={() => {
                              void ask({
                                title: `删除「${row.label}」？`,
                                description: '只会移除这张复制卡片；这张卡的专属设置也会一起移除。删除后可以用撤销找回。',
                                confirmLabel: '删除副本',
                                tone: 'danger',
                              }).then((confirmed) => {
                                if (!confirmed) return;
                                removeWidgetInstance(row.id);
                                pushToast({ title: '副本已删除', detail: '按 Ctrl+Z 可以撤销', tone: 'info' });
                              });
                            }}
                            aria-label={`删除${row.label}`}
                            className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-white/25 opacity-0 transition-opacity duration-200 hover:bg-white/[0.1] hover:text-[#FFB4A8] group-hover:opacity-100"
                          >
                            ×
                          </button>
                        )}
                      </div>
                    );
                  })}
                  {visibleRows.length === 0 && <p className="px-1 py-3 text-[10.5px] text-white/40">没有匹配的卡片。</p>}
                </div>
              </>
            )}

            {tab === 'color' && (
              <>
                <div className="flex shrink-0 items-center justify-between">
                  <p className="text-[10px] uppercase tracking-[0.2em] text-white/40">单卡文字色</p>
                  <span className="text-[8.5px] text-white/30">默认跟随全局</span>
                </div>
                <div
                  className="mt-2 min-h-0 flex-1 space-y-[3px] overflow-y-auto no-scrollbar"
                  style={{ maskImage: 'linear-gradient(to bottom, #000 calc(100% - 18px), transparent)' }}
                >
                  {enabledRows.map((row) => {
                    const current = widgetText[row.id];
                    return (
                      <div key={row.id} className="flex items-center justify-between gap-2 rounded-lg px-1 py-[3px] hover:bg-white/[0.06]">
                        <span className="min-w-0 flex-1 truncate text-[10.5px] text-white/75">{row.label}</span>
                        <div className="flex shrink-0 items-center gap-[3px]">
                          {PRESETS.map((preset) => {
                            const active = current?.toUpperCase() === preset.color;
                            return (
                              <button
                                key={preset.color}
                                type="button"
                                aria-label={`${row.label} 文字用${preset.label}`}
                                aria-pressed={active}
                                title={preset.label}
                                onClick={() => setWidgetText(row.id, active ? null : preset.color)}
                                className={cx(
                                  'h-[13px] w-[13px] rounded-full border transition-transform duration-200 hover:scale-110',
                                  active ? 'border-white/[0.9] ring-1 ring-[#E4B863]/[0.7]' : 'border-white/[0.2]',
                                )}
                                style={{ backgroundColor: preset.color }}
                              />
                            );
                          })}
                          <label
                            className="grid h-[13px] w-[13px] cursor-pointer place-items-center rounded-full border border-dashed border-white/[0.35] text-[7px] text-white/50"
                            title="自定义颜色"
                          >
                            +
                            <input
                              type="color"
                              value={current ?? text.color}
                              onChange={(event) => setWidgetText(row.id, event.target.value)}
                              aria-label={`${row.label} 自定义文字颜色`}
                              className="sr-only"
                            />
                          </label>
                          {current && (
                            <button
                              type="button"
                              onClick={() => setWidgetText(row.id, null)}
                              aria-label={`${row.label} 恢复自动颜色`}
                              className="rounded-full border border-white/[0.14] px-1 py-[0px] text-[8px] leading-[12px] text-white/55 hover:bg-white/[0.1] hover:text-white"
                            >
                              自动
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <div data-edit-overlay="true" data-avoid={avoidPointer ? 'true' : 'false'} className="glass lg-panel lg-panel-dark pointer-events-auto flex items-center gap-1 rounded-full border border-[#E4B863]/[0.32] p-1 pl-3.5 text-[11.5px] text-[#F3DCA8] shadow-[0_16px_44px_rgba(3,7,18,0.5)]">
        <span className="mr-1 hidden whitespace-nowrap sm:inline">编辑卡片</span>
        {overlapCount > 0 && (
          <button
            type="button"
            data-edit-overlap="true"
            onClick={arrange}
            className="mr-1 shrink-0 rounded-full border border-[#FF6B5E]/[0.45] bg-[#FF6B5E]/[0.16] px-2.5 py-[5px] text-[10.5px] text-[#FFB4A8] transition-colors duration-300 hover:bg-[#FF6B5E]/[0.26]"
          >
            {tr('layout.overlap', { count: overlapCount })}
          </button>
        )}
        <div className="flex items-center gap-0.5 rounded-full bg-white/[0.05] p-0.5">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab((value) => (value === item.id ? null : item.id))}
              aria-pressed={tab === item.id}
              aria-label={`编辑${item.label}`}
              className={cx(
                'relative rounded-full px-2.5 py-[5px] text-[10.5px] transition-colors duration-300',
                tab === item.id ? 'text-[#1B2434]' : 'text-white/60 hover:text-white/90',
              )}
            >
              {tab === item.id && <motion.span layoutId="lg-dock-tab" transition={t} className="absolute inset-0 rounded-full bg-[#F3DCA8]" aria-hidden="true" />}
              <span className="relative">{item.label}</span>
            </button>
          ))}
        </div>
        <HistoryButtons className="mr-0.5" />
        <button
          type="button"
          onClick={finish}
          className="ml-1 rounded-full border border-white/[0.16] bg-white/[0.1] px-2.5 py-[5px] text-[11px] text-white/85 transition-colors duration-300 hover:bg-white/[0.18]"
        >
          完成
        </button>
      </div>
      {confirmDialog}
    </div>
  );
}
