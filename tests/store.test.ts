import test from 'node:test';
import assert from 'node:assert/strict';

test('store guards imported space settings, clears all background metadata, and undoes background changes', async () => {
  const g = globalThis as unknown as Record<string, unknown>;
  const previousWindow = g.window;
  const storage = new Map<string, string>();
  g.window = {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
    clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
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
    const store = useAppStore.getState();
    store.toasts.forEach((toast) => store.dismissToast(toast.id));
    storageFlush();
    await new Promise((resolve) => setTimeout(resolve, 0));
  } finally {
    if (previousWindow === undefined) delete g.window;
    else g.window = previousWindow;
  }
});
