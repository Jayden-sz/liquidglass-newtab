import { useEffect } from 'react';
import { useAppStore } from '../store/useAppStore';
import { sampleBackdrop } from '../lib/backdrop';
import { readableTextColor, rgbTriplet } from '../lib/color';
import { isLowBattery, supports } from '../lib/compat';

/** W4：250ms 节流；高对比度/低电/200% 缩放进一步降低频率与范围 */
const BASE_TICK_MS = 250;
/** 迟滞区间：亮度落在中间带时保持上一次判断，避免文字来回闪 */
const DARK_MAX = 0.42;
const LIGHT_MIN = 0.6;

/**
 * 逐卡文字对比：每张卡按自己所在位置的背景亮度，单独决定用浅字还是深字。
 * 单卡自定义颜色优先：仍然做一次明度保护（自动对比开着时），但不会被全局色覆盖。
 * 只写 CSS 变量（不触发 React 重渲染）；关掉自动对比时回到各自选定的颜色。
 * W4：IntersectionObserver 只采样视口内卡片；页面隐藏停止采样；200% 缩放/低电降级；
 * prefers-contrast 走 compat.ts 检测并写入 body 数据集。
 */
export function CardContrast() {
  const autoContrast = useAppStore((state) => state.text.autoContrast);
  const color = useAppStore((state) => state.text.color);
  const widgetText = useAppStore((state) => state.widgetText);
  const dim = useAppStore((state) => state.bg.dim);
  const mode = useAppStore((state) => state.bg.mode);

  useEffect(() => {
    const cards = () => Array.from(document.querySelectorAll<HTMLElement>('[data-contrast-card]'));

    const clear = (card: HTMLElement) => {
      card.style.removeProperty('--lg-fg-rgb');
      delete card.dataset.contrast;
      delete card.dataset.fgApplied;
    };

    /** 写入一次；值没变就不碰 DOM，避免每帧都触发样式失效 */
    const apply = (card: HTMLElement, hex: string | null, tone?: string) => {
      if (!hex) {
        if (card.dataset.fgApplied) clear(card);
        return;
      }
      const rgb = rgbTriplet(hex);
      if (card.dataset.fgApplied !== rgb) {
        card.style.setProperty('--lg-fg-rgb', rgb);
        card.dataset.fgApplied = rgb;
      }
      if (tone && card.dataset.contrast !== tone) card.dataset.contrast = tone;
    };

    if (!autoContrast && Object.keys(widgetText).length === 0) {
      cards().forEach(clear);
      return;
    }

    // 亮底用用户选的颜色（会压到足够深），暗底用同色相的浅色
    const lightHex = readableTextColor(color, 0.08, true);
    const darkHex = readableTextColor(color, 0.86, true);

    const visibleIds = new Set<string>();
    let hasObserver = false;
    let observer: IntersectionObserver | null = null;

    const observeCards = () => {
      const list = cards();
      if (!observer) return;
      observer.disconnect();
      visibleIds.clear();
      list.forEach((card) => {
        observer?.observe(card);
        // 首帧先按可见处理，IntersectionObserver 回调随后收敛
        const id = card.dataset.cardId;
        if (id) visibleIds.add(id);
      });
    };

    if (typeof IntersectionObserver !== 'undefined') {
      hasObserver = true;
      observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            const el = entry.target as HTMLElement;
            const id = el.dataset.cardId;
            if (!id) return;
            if (entry.isIntersecting) visibleIds.add(id);
            else visibleIds.delete(id);
          });
        },
        { root: null, rootMargin: '80px', threshold: 0.01 },
      );
    }

    let lowPower = false;
    let zoomed = false;
    let prefersContrast = supports.prefersContrast();
    const syncEnv = () => {
      prefersContrast = supports.prefersContrast();
      const vvScale = window.visualViewport?.scale ?? 1;
      const outerRatio = window.innerWidth > 0 ? window.outerWidth / window.innerWidth : 1;
      zoomed = vvScale >= 1.8 || outerRatio >= 1.8;
      document.body.dataset.prefersContrast = prefersContrast ? 'more' : 'no-preference';
      document.body.dataset.zoomLevel = zoomed ? '200' : '100';
      document.body.dataset.lowBattery = lowPower ? 'true' : 'false';
    };
    syncEnv();

    if (supports.battery()) {
      void isLowBattery().then((value) => {
        lowPower = value;
        syncEnv();
      });
    }

    let raf = 0;
    let last = 0;
    let alive = true;
    let wasHidden = document.visibilityState === 'hidden';

    const paint = () => {
      if (document.visibilityState === 'hidden') return;
      const viewport = { w: window.innerWidth, h: window.innerHeight };
      cards().forEach((card) => {
        const id = card.dataset.cardId ?? '';
        if (hasObserver && !visibleIds.has(id)) return;
        const rect = card.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) return;
        const manual = widgetText[id];
        let luma: number | null = null;
        try {
          luma = sampleBackdrop(rect, viewport, dim);
        } catch {
          // 视频尚未出帧或画布读取被浏览器拒绝时退回全局字体色，不能让一次采样打断整个 rAF 循环
          luma = null;
        }

        if (manual) {
          // 单选了颜色：亮背景压深、暗背景提亮，但保留用户挑的色相
          apply(card, luma == null ? manual : readableTextColor(manual, luma, autoContrast), 'manual');
          return;
        }

        if (!autoContrast) {
          clear(card);
          return;
        }

        if (luma == null) {
          // 当前背景没有可采样的帧（纯渐变）：交回全局字体色
          clear(card);
          return;
        }
        const previous = card.dataset.contrast as 'light' | 'dark' | undefined;
        let next: 'light' | 'dark';
        if (prefersContrast) next = luma <= 0.5 ? 'light' : 'dark';
        else if (luma <= DARK_MAX) next = 'light';
        else if (luma >= LIGHT_MIN) next = 'dark';
        else next = previous ?? (luma > 0.5 ? 'dark' : 'light');
        apply(card, next === 'light' ? lightHex : darkHex, next);
      });
    };

    const currentInterval = () => {
      if (lowPower) return 1000;
      if (zoomed) return 600;
      return BASE_TICK_MS;
    };

    const step = (now: number) => {
      if (!alive) return;
      if (document.visibilityState === 'hidden') {
        wasHidden = true;
        return;
      }
      const interval = currentInterval();
      document.body.dataset.samplingMs = String(interval);
      if (now - last >= interval) {
        last = now;
        paint();
      }
      raf = requestAnimationFrame(step);
    };

    const start = () => {
      if (!alive || raf) return;
      if (document.visibilityState === 'hidden') return;
      raf = requestAnimationFrame(step);
    };
    const stop = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        stop();
        wasHidden = true;
      } else {
        wasHidden = false;
        syncEnv();
        paint();
        start();
      }
    };
    const onEnvChange = () => {
      syncEnv();
    };

    let mutationTimer = 0;
    let mutation: MutationObserver | null = null;
    if (hasObserver) {
      // 重扫：分页/显隐/切换空间后卡片节点变化，重新绑定观察目标
      mutation = new MutationObserver(() => {
        window.clearTimeout(mutationTimer);
        mutationTimer = window.setTimeout(observeCards, 80);
      });
      mutation.observe(document.body, { childList: true, subtree: true });
      observeCards();
    }

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('resize', onEnvChange);
    window.visualViewport?.addEventListener('resize', onEnvChange);
    document.addEventListener('lg:sampling-refresh', onEnvChange);
    if (!wasHidden) {
      paint();
      start();
    }

    return () => {
      alive = false;
      stop();
      observer?.disconnect();
      mutation?.disconnect();
      window.clearTimeout(mutationTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', onEnvChange);
      window.visualViewport?.removeEventListener('resize', onEnvChange);
      document.removeEventListener('lg:sampling-refresh', onEnvChange);
    };
  }, [autoContrast, color, dim, mode, widgetText]);

  return null;
}