import test from 'node:test';
import assert from 'node:assert/strict';

test('store guards imported space settings, clears all background metadata, and undoes background changes', async () => {
  const g = globalThis as unknown as Record<string, unknown>;
  const previousWindow = g.window;
  const storage = new Map<string, string>();
  const windowTimers = new Set<ReturnType<typeof setTimeout>>();
  g.window = {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
    setTimeout: (fn: () => void, ms: number) => {
      const id = setTimeout(fn, ms);
      windowTimers.add(id);
      return id;
    },
    clearTimeout: (id: ReturnType<typeof setTimeout>) => {
      windowTimers.delete(id);
      clearTimeout(id);
    },
    dispatchEvent: () => true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  };
  try {
    const { useAppStore } = await import('../src/store/useAppStore');
    const { storageFlush } = await import('../src/lib/storage');
    // 让 persist 的异步读档在 window 仍存在时完成
    await new Promise((resolve) => setTimeout(resolve, 0));
    const initial = useAppStore.getState();
    assert.equal(initial.bg.muteWallpaperOnMusic, true);
    useAppStore.setState({
      hydrated: true,
      deepseek: { ...initial.deepseek, apiKey: 'sk-local', baseUrl: 'https://api.deepseek.com' },
      weather: { useGeo: false, city: '深圳', lat: 22.5, lon: 114.0, label: '深圳' },
    });

    const payload = {
      schema: 'lg-space-v1',
      spaceId: 'work',
      name: 'work',
      exportedAt: 0,
      layout: {
        widgets: { clock: { enabled: true, x: 0.5, y: 0.5 } },
        pages: {},
        activePage: 0,
        accent: '#E4B863',
        bg: {
          mode: 'mesh',
          imageId: null,
          videoId: null,
          luminance: 0.16,
          videoName: null,
          videoPoster: null,
          videoLuminance: 0.16,
          dim: 0.12,
          grain: 0.025,
          autoAdapt: true,
          blurOverride: null,
        },
      },
      settings: {
        quick: [{ id: 'evil', title: 'evil', url: 'javascript:alert(1)' }],
        weather: { useGeo: false, city: '广州', label: '旧标签' },
        deepseek: { mode: 'live', baseUrl: 'https://evil.example.com' },
      },
    };
    useAppStore.getState().importSpace(payload as never);
    const imported = useAppStore.getState();
    assert.deepEqual(imported.quick, []);
    assert.equal(imported.weather.city, '广州');
    assert.equal(imported.weather.lat, null);
    assert.equal(imported.weather.lon, null);
    assert.equal(imported.deepseek.baseUrl, 'https://api.deepseek.com');
    assert.equal(imported.deepseek.apiKey, 'sk-local');
    // 旧空间数据没有这个字段时按默认开启补齐
    assert.equal(imported.bg.muteWallpaperOnMusic, true);

    const beforeClear = useAppStore.getState();
    const image = { id: 'i1', name: 'wall.png', thumb: 'data:image/png;base64,AA==', luminance: 0.3, accent: '#112233' };
    const video = { id: 'v1', name: 'clip.mp4', thumb: 'data:image/png;base64,AA==', luminance: 0.2 };
    useAppStore.setState({
      bg: {
        ...beforeClear.bg,
        mode: 'video',
        images: [image],
        videos: [video],
        imageId: 'i1',
        videoId: 'v1',
        schedule: {
          enabled: true,
          dayStart: 6,
          nightStart: 18,
          dayImageId: 'i1',
          nightImageId: 'i1',
          dayVideoId: 'v1',
          nightVideoId: 'v1',
        },
        carousel: { enabled: true, order: 'random', intervalMin: 15 },
      },
      spaces: {
        ...beforeClear.spaces,
        study: {
          ...beforeClear.spaces.study,
          bg: { ...beforeClear.spaces.study.bg, mode: 'video', videoId: 'v1', videoName: 'clip.mp4' },
        },
      },
    });
    useAppStore.getState().clearBackground();
    const cleared = useAppStore.getState();
    assert.equal(cleared.bg.mode, 'mesh');
    assert.equal(cleared.bg.image, null);
    assert.equal(cleared.bg.imageId, null);
    assert.equal(cleared.bg.videoId, null);
    assert.deepEqual(cleared.bg.images, []);
    assert.deepEqual(cleared.bg.videos, []);
    assert.equal(cleared.bg.schedule.enabled, false);
    assert.equal(cleared.bg.carousel.enabled, false);
    assert.equal(cleared.spaces.study.bg.mode, 'mesh');
    assert.equal(cleared.spaces.study.bg.videoId, null);

    // 背景修改进入历史，撤销/重做能恢复模式而不是只还原卡片布局
    useAppStore.setState({
      bg: { ...useAppStore.getState().bg, mode: 'mesh', preset: null },
    });
    useAppStore.getState().setBackground({ mode: 'image' });
    assert.equal(useAppStore.getState().bg.mode, 'image');
    useAppStore.getState().undo();
    assert.equal(useAppStore.getState().bg.mode, 'mesh');
    useAppStore.getState().redo();
    assert.equal(useAppStore.getState().bg.mode, 'image');
    // 静音壁纸开关同样可撤销，且不会被旧数据里的非法值破坏
    useAppStore.getState().setBackground({ muteWallpaperOnMusic: false });
    assert.equal(useAppStore.getState().bg.muteWallpaperOnMusic, false);
    useAppStore.getState().undo();
    assert.equal(useAppStore.getState().bg.muteWallpaperOnMusic, true);

    // 音乐运行时状态不进持久化，清空曲库会同时停掉播放状态
    const { useMusicStore } = await import('../src/store/useMusicStore');
    assert.equal(useMusicStore.getState().playing, false);
    useMusicStore.getState().setPlaying(true);
    assert.equal(useMusicStore.getState().playing, true);
    const partial = useMusicStore.persist.getOptions().partialize?.(useMusicStore.getState()) as
      | Record<string, unknown>
      | undefined;
    assert.equal(Boolean(partial && 'playing' in partial), false);
    await useMusicStore.getState().clear();
    assert.equal(useMusicStore.getState().playing, false);
    const store = useAppStore.getState();
    store.toasts.forEach((toast) => store.dismissToast(toast.id));
    // 历史记录有 520ms 的合并提交定时器；等它落完再把 persist 写入 flush 掉，避免测试结束后碰已恢复的 window
    await new Promise((resolve) => setTimeout(resolve, 620));
    const late = useAppStore.getState();
    late.toasts.forEach((toast) => late.dismissToast(toast.id));
    storageFlush();
    await new Promise((resolve) => setTimeout(resolve, 0));
    storageFlush();
  } finally {
    // 测试替身恢复前清掉所有仍由假 window 排队的定时器，避免回调在无 window 环境下触发
    windowTimers.forEach((id) => clearTimeout(id));
    windowTimers.clear();
    if (previousWindow === undefined) delete g.window;
    else g.window = previousWindow;
  }
});
