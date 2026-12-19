import { useEffect } from 'react';
import { useAppStore } from '../store/useAppStore';

/** 顺序/随机选择下一张壁纸；当前壁纸作为序列的起点，不新增图源 */
export function nextCarouselId(
  ids: string[],
  currentId: string | null,
  order: 'seq' | 'random',
  random: () => number = Math.random,
): string | null {
  if (ids.length === 0) return null;
  const currentIndex = Math.max(0, ids.indexOf(currentId ?? ''));
  if (ids.length === 1) return ids[0];
  if (order === 'seq') return ids[(currentIndex + 1) % ids.length];
  const candidates = ids.filter((id) => id !== currentId);
  const pick = Math.min(candidates.length - 1, Math.max(0, Math.floor(random() * candidates.length)));
  return candidates[pick];
}

const MINUTE_MS = 60_000;

/** W4 C3-4：壁纸轮播（5/15/30/60 分钟，顺序/随机）；页面隐藏暂停，回来按剩余间隔继续 */
export function useWallpaperCarousel() {
  const mode = useAppStore((state) => state.bg.mode);
  const carousel = useAppStore((state) => state.bg.carousel);
  const images = useAppStore((state) => state.bg.images);
  const videos = useAppStore((state) => state.bg.videos);
  const selectWallpaper = useAppStore((state) => state.selectWallpaper);

  const activeIds = mode === 'image' ? images.map((item) => item.id) : mode === 'video' ? videos.map((item) => item.id) : [];
  const activeKey = activeIds.join('|');

  useEffect(() => {
    if (!carousel.enabled || activeKey.split('|').filter(Boolean).length < 2) return;
    if (mode !== 'image' && mode !== 'video') return;
    let timer = 0;
    let alive = true;
    let lastAdvance = Date.now();
    let remainingAtHide = 0;
    const interval = carousel.intervalMin * MINUTE_MS;

    const advance = () => {
      const state = useAppStore.getState();
      const ids = state.bg.mode === 'image' ? state.bg.images.map((item) => item.id) : state.bg.videos.map((item) => item.id);
      const current = state.bg.mode === 'image' ? state.bg.imageId : state.bg.videoId;
      const next = nextCarouselId(ids, current, state.bg.carousel.order);
      if (!next) return;
      state.selectWallpaper(state.bg.mode === 'image' ? 'image' : 'video', next);
      lastAdvance = Date.now();
    };

    const clear = () => {
      if (timer) window.clearTimeout(timer);
      timer = 0;
    };
    const schedule = () => {
      clear();
      if (!alive || document.visibilityState === 'hidden') return;
      const elapsed = Date.now() - lastAdvance;
      const wait = Math.max(500, interval - elapsed);
      timer = window.setTimeout(() => {
        if (document.visibilityState === 'hidden') return;
        advance();
        schedule();
      }, wait);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        remainingAtHide = Math.max(500, interval - (Date.now() - lastAdvance));
        clear();
      } else {
        if (remainingAtHide > 0) {
          // 按隐藏时剩余间隔续计，而不是把 lastAdvance 归零/立即切图
          lastAdvance = Date.now() - (interval - remainingAtHide);
          remainingAtHide = 0;
        }
        schedule();
      }
    };
    /** e2e/audit 用的可注入时钟入口：不真等 30 分钟 */
    const onTick = () => {
      if (document.visibilityState === 'hidden') return;
      advance();
      schedule();
    };

    schedule();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('lg:carousel-tick', onTick);
    return () => {
      alive = false;
      clear();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('lg:carousel-tick', onTick);
    };
  }, [carousel.enabled, carousel.order, carousel.intervalMin, mode, activeKey, selectWallpaper]);
}