import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Background } from './components/Background';
import { CardContrast } from './components/CardContrast';
import { TopBar } from './components/TopBar';
const SearchHero = lazy(() => import('./components/SearchHero').then((m) => ({ default: m.SearchHero })));
const WidgetCanvas = lazy(() => import('./components/WidgetCanvas').then((m) => ({ default: m.WidgetCanvas })));
const SettingsSheet = lazy(() => import('./components/SettingsSheet').then((m) => ({ default: m.SettingsSheet })));
const CardSettingsSheet = lazy(() => import('./components/CardSettingsSheet').then((m) => ({ default: m.CardSettingsSheet })));
const CommandPalette = lazy(() => import('./components/CommandPalette').then((m) => ({ default: m.CommandPalette })));
const TabStashPanel = lazy(() => import('./components/TabStashPanel').then((m) => ({ default: m.TabStashPanel })));
import { ToastHub } from './components/ToastHub';
import { WelcomeDialog } from './components/WelcomeDialog';
import { ReminderLayer } from './components/ReminderLayer';
import { FocusCelebration } from './components/FocusCelebration';
import { useAppStore } from './store/useAppStore';
import { useMusicStore } from './store/useMusicStore';
import { useHistoryStore } from './store/useHistoryStore';
import { useConfirm } from './components/ConfirmDialog';
import { glassForLuminance } from './lib/image';
import { readableTextColor, relativeLuminance, rgbTriplet } from './lib/color';
import { storageFlush } from './lib/storage';
import { syncAiBridgeScripts, watchPermissions } from './lib/permissions';
import { installActionBridge } from './lib/actions';
import { resolveLocale, setActiveLocale } from './i18n';
import { useMediaQuery } from './hooks/useEnvironment';
import { useWindowFocus } from './hooks/useWindowFocus';
import { useWallpaperCarousel } from './hooks/useWallpaperCarousel';
import { themeById } from './lib/themes';
import { useT } from './i18n/useT';
import { cx } from './lib/format';

export default function App() {
  const hydrated = useAppStore((state) => state.hydrated);
  const bg = useAppStore((state) => state.bg);
  const text = useAppStore((state) => state.text);
  const mergeLegacyQuick = useAppStore((state) => state.mergeLegacyQuick);
  const dedupeQuick = useAppStore((state) => state.dedupeQuick);
  const syncBackground = useAppStore((state) => state.syncBackground);
  const setEditMode = useAppStore((state) => state.setEditMode);
  const pushToast = useAppStore((state) => state.pushToast);
  const loadHistory = useHistoryStore((state) => state.load);
  const setLayoutMode = useAppStore((state) => state.setLayoutMode);
  const theme = useAppStore((state) => state.theme);
  const themeTokens = useAppStore((state) => state.themeTokens);
  const accent = useAppStore((state) => state.accent);
  const effects = useAppStore((state) => state.effects);
  const zen = useAppStore((state) => state.zen);
  const spaceId = useAppStore((state) => state.spaceId);
  const layoutMode = useAppStore((state) => state.layoutMode);
  useWallpaperCarousel();
  const autoFit = useAppStore((state) => state.autoFit);
  const settingsSheetOpen = useAppStore((state) => state.settingsOpen);
  const cardSettingsSheetOpen = useAppStore((state) => state.cardSettingsOpen);
  // 断点：<600 1 列 / 600–899 2 列 / 900–1199 3 列 / ≥1200 桌面 12 列画布
  const stackedQuery = useMediaQuery('(max-width: 1199px)');
  // W5-0 R5：关闭自动适配时不再进入窄屏堆叠/重排，保持桌面像素布局并允许横向滚动
  const stacked = stackedQuery && autoFit;
  const windowFocused = useWindowFocus();
  const { ask, dialog: confirmDialog } = useConfirm();
  const tr = useT();
  const [tabStashOpen, setTabStashOpen] = useState(false);
  /** W5-0 P0-2：首屏分阶段挂载（底色 → 顶栏/搜索 → 画布 → 对比采样），拆开冷启主线程长任务 */
  const [stage, setStage] = useState(0);
  useEffect(() => {
    if (!hydrated) return undefined;
    setStage(0);
    const t1 = window.setTimeout(() => setStage(1), 0);
    const t2 = window.setTimeout(() => setStage(2), 48);
    const t3 = window.setTimeout(() => setStage(3), 96);
    const t4 = window.setTimeout(() => setStage(4), 144);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
    };
  }, [hydrated]);

  useEffect(() => {
    const onOpen = () => setTabStashOpen(true);
    window.addEventListener('lg:open-tabstash', onOpen);
    return () => window.removeEventListener('lg:open-tabstash', onOpen);
  }, []);

  useEffect(() => {
    document.body.dataset.windowFocus = windowFocused ? 'on' : 'off';
  }, [windowFocused]);

  /** 语言：auto 跟随浏览器语言，固定语言直接生效；写入 <html lang>，系统语言变化时同步 */
  const localePref = useAppStore((state) => state.locale);
  useEffect(() => {
    const apply = () => {
      const active = setActiveLocale(resolveLocale(localePref));
      document.title = active === 'en-US' ? 'New Tab' : '新标签页';
    };
    apply();
    if (localePref !== 'auto') return undefined;
    window.addEventListener('languagechange', apply);
    return () => window.removeEventListener('languagechange', apply);
  }, [localePref]);

  /** 可选权限：启动时按已授权的 AI 站点同步动态脚本，浏览器里增减权限时自动跟随 */
  useEffect(() => {
    void syncAiBridgeScripts();
    return watchPermissions(() => undefined);
  }, []);

  /** 统一动作桥：命令面板（W3）与快捷操作通过 lg:run-action 调用同一份注册表 */
  useEffect(() => installActionBridge(), []);

  /** W4：空间/窄屏布局分别保存；断点变化时静默切换（不进撤销栈） */
  useEffect(() => {
    const want = stacked ? 'narrow' : 'desktop';
    if (layoutMode !== want) setLayoutMode(want);
  }, [stacked, layoutMode, setLayoutMode]);

  /** W4：主题预设/令牌与空间强调色；即时写 CSS 变量，不刷新；M1：切换时给 --lg-* 颜色变化加 300ms 过渡 */
  const prevThemeRef = useRef(theme);
  useEffect(() => {
    const changed = prevThemeRef.current !== theme;
    prevThemeRef.current = theme;
    let timer = 0;
    if (changed) {
      document.documentElement.classList.add('theme-switching');
      timer = window.setTimeout(() => document.documentElement.classList.remove('theme-switching'), 320);
    }
    const preset = themeById(theme);
    const tokens = themeTokens ?? preset.tokens;
    const useThemeAccent = theme !== 'default' || themeTokens != null;
    const effectiveAccent = useThemeAccent ? tokens.accent : accent;
    const effectiveBright = useThemeAccent ? tokens.accentBright : preset.tokens.accentBright;
    const root = document.documentElement.style;
    root.setProperty('--lg-ink', tokens.ink);
    root.setProperty('--lg-ink-deep', tokens.inkDeep);
    root.setProperty('--lg-accent', effectiveAccent);
    root.setProperty('--lg-accent-bright', effectiveBright);
    root.setProperty('--lg-space-accent', accent);
    // W5-0 R4：浮层统一高不透明度底色 + 主题前景，面板内部 --lg-fg-rgb 切到面板专用值
    const lightPanel = theme === 'paper';
    root.setProperty('--lg-panel-bg', lightPanel ? 'rgba(247,242,232,0.92)' : 'rgba(10,15,26,0.86)');
    root.setProperty('--lg-panel-solid', lightPanel ? '#F7F2E8' : '#0A0F1A');
    root.setProperty('--lg-panel-fg-rgb', lightPanel ? '33 27 20' : '245 239 226');
    root.setProperty('--lg-panel-border', lightPanel ? 'rgba(33,27,20,0.18)' : 'rgba(255,255,255,0.16)');
    root.setProperty('--lg-panel-soft', lightPanel ? 'rgba(33,27,20,0.07)' : 'rgba(255,255,255,0.07)');
    document.body.dataset.theme = theme;
    document.body.dataset.space = spaceId;
    document.body.dataset.accent = accent;
    return () => window.clearTimeout(timer);
  }, [theme, themeTokens, accent, spaceId]);

  /** W5-0 R3：外观中所有玻璃/反光参数写入 store 后当帧同步到 root 的 --lg-* 令牌 */
  useEffect(() => {
    const modeLum = bg.mode === 'video' ? bg.videoLuminance : bg.luminance;
    const auto = bg.mode !== 'mesh' && bg.autoAdapt ? glassForLuminance(modeLum) : null;
    const blur = auto ? auto.blur : (bg.blurOverride ?? 6);
    const alpha = auto ? auto.alpha : 0.052;
    const border = auto ? auto.border : 0.15;
    const shade = auto ? auto.shade : 0;
    const root = document.documentElement.style;
    root.setProperty('--lg-glass-blur', `${blur}px`);
    root.setProperty('--lg-glass-alpha', alpha.toFixed(4));
    root.setProperty('--lg-glass-border', border.toFixed(4));
    root.setProperty('--lg-glass-shade', shade.toFixed(4));
    root.setProperty('--lg-panel-blur', `${Math.min(24, Math.max(18, blur + 12))}px`);
    root.setProperty('--lg-tilt', effects.tilt ? '1' : '0');
    root.setProperty('--lg-tilt-strength', `${effects.tiltStrength / 10}deg`);
    root.setProperty('--lg-edge-light', effects.edgeLight ? '1' : '0');
    root.setProperty('--lg-card-frame', effects.cardFrame);
    root.setProperty('--lg-text-color', text.color);
    root.setProperty('--lg-text-auto-contrast', text.autoContrast ? '1' : '0');
  }, [
    bg.mode,
    bg.luminance,
    bg.videoLuminance,
    bg.autoAdapt,
    bg.blurOverride,
    effects.tilt,
    effects.tiltStrength,
    effects.edgeLight,
    effects.cardFrame,
    text.color,
    text.autoContrast,
  ]);

  /** W4/W5-0 R4：低电时给浮层切到高不透明度纯色回退 */
  useEffect(() => {
    let alive = true;
    let battery: { level: number; charging: boolean; addEventListener: (t: string, fn: () => void) => void; removeEventListener: (t: string, fn: () => void) => void } | null = null;
    const sync = () => {
      if (!alive) return;
      const low = Boolean(battery && !battery.charging && battery.level <= 0.2);
      document.body.dataset.lowBattery = low ? 'true' : 'false';
    };
    const nav = navigator as Navigator & { getBattery?: () => Promise<NonNullable<typeof battery>> };
    if (typeof nav.getBattery === 'function') {
      void nav.getBattery().then((api) => {
        if (!alive) return;
        battery = api;
        sync();
        api.addEventListener('levelchange', sync);
        api.addEventListener('chargingchange', sync);
      }).catch(() => undefined);
    }
    return () => {
      alive = false;
      if (battery) {
        battery.removeEventListener('levelchange', sync);
        battery.removeEventListener('chargingchange', sync);
      }
      delete document.body.dataset.lowBattery;
    };
  }, []);

  /** W4：背景主色与上下区域亮度写进 CSS 变量（图片/视频共用；无采样时回退） */
  useEffect(() => {
    const root = document.documentElement.style;
    const top = bg.topLuminance ?? bg.luminance;
    const bottom = bg.bottomLuminance ?? bg.luminance;
    root.setProperty('--lg-luma-top', top.toFixed(3));
    root.setProperty('--lg-luma-bottom', bottom.toFixed(3));
    root.setProperty('--lg-bg-accent', bg.accent ?? accent);
    document.body.dataset.lumaTop = top.toFixed(2);
    document.body.dataset.lumaBottom = bottom.toFixed(2);
  }, [bg.topLuminance, bg.bottomLuminance, bg.luminance, bg.accent, accent]);

  /** W4：Zen 持久化状态同步到 DOM；F 切换 / Esc 退出，不拦截网站 */
  useEffect(() => {
    document.body.dataset.zen = zen ? 'true' : 'false';
  }, [zen]);

  /** W5-0 P1-4/P2-9：App 内所有全局快捷键收敛到一个入口，统一守卫模态/输入/IME/repeat */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.isComposing) return;
      const target = event.target as HTMLElement | null;
      const editable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      const modalOpen = Boolean(
        document.querySelector(
          '[aria-modal="true"], [data-command-palette], [data-confirm-dialog], [data-tabstash-panel], [data-reminder-card], [data-edit-tab-panel]',
        ),
      );
      const state = useAppStore.getState();
      const hasMod = event.ctrlKey || event.metaKey;

      // Ctrl/Cmd+Z 撤销，Ctrl/Cmd+Shift+Z 或 Ctrl+Y 重做；输入框里交给系统原生撤销
      if (hasMod && !event.altKey) {
        const key = event.key.toLowerCase();
        if (key === 'z' || key === 'y') {
          if (editable) return;
          if (document.querySelector('[data-confirm-dialog]')) return;
          event.preventDefault();
          if (key === 'y' || event.shiftKey) state.redo();
          else state.undo();
          return;
        }
      }

      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (editable) return;
      if (modalOpen || state.settingsOpen || state.cardSettingsOpen) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;

      // 主界面空格：只有音乐卡在场且曲库不为空时接管为播放/暂停；其余情况保留页面原本的空格行为
      if (event.code === 'Space' || event.key === ' ') {
        if (state.editMode) return;
        if (typeof target?.closest === 'function' && target.closest('button, a, [role="button"], [role="switch"], [role="slider"], summary')) return;
        const music = useMusicStore.getState();
        const hasMusicCard = Boolean(document.querySelector('[data-widget="music"]'));
        if (hasMusicCard && music.tracks.length > 0) {
          event.preventDefault();
          window.dispatchEvent(new CustomEvent('lg:music-toggle'));
        }
        return;
      }

      if (event.key === 'Escape') {
        if (state.zen) {
          event.preventDefault();
          state.setZen(false);
          return;
        }
        if (!state.editMode) return;
        // 没有改过东西就直接退出，改过才拦一下，避免每次 Esc 都弹窗
        if (!state.history.canUndo) {
          setEditMode(false);
          return;
        }
        void ask({
          title: tr('edit.exitTitle'),
          description: tr('edit.exitDescription'),
          confirmLabel: tr('edit.exitConfirm'),
          cancelLabel: tr('edit.exitCancel'),
          tone: 'caution',
        }).then((confirmed) => {
          if (confirmed) setEditMode(false);
        });
        return;
      }

      if (event.key === ']' || event.key === '[') {
        // 切空间：与顶部 tab 顺序一致（work → study → night）
        const order = ['work', 'study', 'night'] as const;
        const idx = Math.max(0, order.indexOf(state.spaceId));
        const next = event.key === ']' ? order[(idx + 1) % order.length] : order[(idx + order.length - 1) % order.length];
        if (next && next !== state.spaceId) {
          event.preventDefault();
          state.setSpace(next);
        }
        return;
      }

      if (event.key.toLowerCase() === 'f') {
        event.preventDefault();
        state.toggleZen();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ask, setEditMode, tr]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        window.dispatchEvent(new Event('lg:sampling-refresh'));
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  /** 卡片材质开关：无容器时文字直接落在背景上，全局用 CSS 变量控制 */
  const cardFrame = useAppStore((state) => state.effects.cardFrame);
  useEffect(() => {
    document.body.dataset.cardFrame = cardFrame;
  }, [cardFrame]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  /** 昼夜切换：每分钟对一次表，切日/切夜时只写变化字段，不重建背景组件 */
  useEffect(() => {
    syncBackground();
    const timer = window.setInterval(() => syncBackground(), 60_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') syncBackground();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [syncBackground]);

  
  /** 旧版本的快捷入口并进当前列表：一次性、按 URL 去重，不阻塞首屏 */
  useEffect(() => {
    void (async () => {
      // 串行执行，避免两个导入同时读到同一份旧 quick 而互相覆盖
      const migrated = await mergeLegacyQuick();
      if (migrated > 0) pushToast({ title: `已迁移 ${migrated} 个快捷入口`, tone: 'ok' });
      dedupeQuick();
    })().catch((error) => {
      // 旧数据导入失败不该影响首屏使用
      console.warn('[lg] 导入旧快捷入口失败', error);
    });
  }, [mergeLegacyQuick, dedupeQuick, pushToast]);

  useEffect(() => {
    if (!hydrated) return;
    document.body.classList.add('lg-ready');
    const scrim = document.getElementById('boot-scrim');
    const timer = window.setTimeout(() => scrim?.remove(), 600);
    return () => window.clearTimeout(timer);
  }, [hydrated]);

  /** 兼容旧 --glass-* 令牌与 body 状态：只保留一份最终口径，避免两处 effect 互相覆盖 */
  useEffect(() => {
    const root = document.documentElement.style;
    const luminance = bg.mode === 'video' ? bg.videoLuminance : bg.luminance;
    const auto =
      (bg.mode === 'image' || bg.mode === 'video') && bg.autoAdapt
        ? glassForLuminance(luminance)
        : null;
    const blur = auto ? auto.blur : (bg.blurOverride ?? 6);
    root.setProperty('--glass-alpha', String(auto ? auto.alpha : 0.042));
    root.setProperty('--glass-border', String(auto ? auto.border : 0.12));
    root.setProperty('--glass-blur', `${blur}px`);
    document.body.dataset.bg = bg.mode;
    document.documentElement.dataset.glassBlur = String(blur);
    // 亮背景时自动加大暗化，保证白字对比度不会掉到边界以下
    root.setProperty('--glass-scrim', String(auto ? Math.max(bg.dim, auto.scrim) : bg.dim));
    // 玻璃内部的冷灰垫层：暗背景接近 0，亮背景最高 0.26
    const base = glassForLuminance(luminance);
    root.setProperty('--glass-shade', String(auto ? auto.shade : bg.mode === 'image' ? base.shade * 0.6 : 0));
  }, [bg.autoAdapt, bg.blurOverride, bg.dim, bg.luminance, bg.mode, bg.videoLuminance]);

  /** 字体颜色：用户选色 + 对比度保护；全站文字走同一个 CSS 变量 */
  useEffect(() => {
    const bgLuminance =
      bg.mode === 'video'
        ? bg.videoLuminance
        : bg.mode === 'image' && bg.image
          ? bg.luminance
          : 0.12;
    const effective = readableTextColor(text.color, bgLuminance, text.autoContrast);
    const root = document.documentElement.style;
    root.setProperty('--lg-fg-rgb', rgbTriplet(effective));
    root.setProperty('--lg-fg', effective);
    document.body.dataset.fg = relativeLuminance(effective) > 0.5 ? 'light' : 'dark';
  }, [bg.image, bg.luminance, bg.mode, bg.videoLuminance, text.autoContrast, text.color]);

  useEffect(() => {
    const onStorageError = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      pushToast({
        title: '存储写入失败',
        detail: detail?.message ?? '可能是配额不足，试试换一张更小的背景图',
        tone: 'error',
      });
    };
    const onHide = () => storageFlush();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') storageFlush();
    };
    window.addEventListener('lg:storage-error', onStorageError);
    window.addEventListener('pagehide', onHide);
    window.addEventListener('beforeunload', onHide);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('lg:storage-error', onStorageError);
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('beforeunload', onHide);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [pushToast]);

  if (!hydrated) return null;

  return (
    <div
      className={cx('relative h-full w-full overflow-y-auto', autoFit ? 'overflow-x-hidden' : 'overflow-x-auto', zen && 'zen-mode')}
      data-zen-view={zen ? 'true' : 'false'}
      data-autofit={autoFit ? 'on' : 'off'}
    >
      <Background />
      {stage >= 4 && <CardContrast />}
      {!zen && stage >= 1 && <TopBar />}

      <main
        className={cx(
          'relative z-10 flex h-full flex-col',
          stacked ? 'overflow-y-auto overflow-x-hidden px-4 pb-10 pt-[72px]' : autoFit ? 'px-8 pb-14 pt-[104px] overflow-x-hidden' : 'min-w-[1240px] px-8 pb-14 pt-[104px] overflow-x-visible',
          zen && 'pt-[72px]',
        )}
      >
        {/* 搜索栏固定在顶部，下面的画布独立滚动/拖拽 */}
        <div className="relative shrink-0" data-dim-group="chrome">
          {!stacked && (
            <div
              className="pointer-events-none absolute left-1/2 top-[-56px] -z-10 h-[240px] w-[min(820px,94vw)] -translate-x-1/2"
              style={{
                background:
                  'radial-gradient(50% 50% at 50% 50%, rgba(124,156,196,0.16) 0%, rgba(124,156,196,0.04) 48%, transparent 72%)',
              }}
              aria-hidden="true"
            />
          )}
          {stage >= 2 ? (
            <Suspense fallback={<div className="h-14" aria-hidden="true" />}>
              <SearchHero />
            </Suspense>
          ) : (
            <div className="h-14" aria-hidden="true" />
          )}
        </div>

        <div className={cx('relative min-h-0 flex-1', stacked ? 'mt-4' : 'mt-2')}>
          {stage >= 3 ? (
            <Suspense fallback={<div className="min-h-[240px]" aria-hidden="true" />}>
              <WidgetCanvas stacked={stacked} />
            </Suspense>
          ) : (
            <div className="min-h-[240px]" aria-hidden="true" />
          )}
        </div>
        {zen && (
          <p data-zen-hint="true" className="pointer-events-none fixed bottom-3 left-1/2 z-40 -translate-x-1/2 text-[10px] tracking-[0.12em] text-[rgb(var(--lg-fg-rgb)/0.45)]">
            {tr('zen.hint')}
          </p>
        )}
      </main>

      <ToastHub />
      <Suspense fallback={null}>
        {cardSettingsSheetOpen && <CardSettingsSheet />}
        {settingsSheetOpen && <SettingsSheet />}
        <CommandPalette />
        {tabStashOpen && <TabStashPanel onClose={() => setTabStashOpen(false)} />}
      </Suspense>
      <WelcomeDialog />
      <ReminderLayer />
      <FocusCelebration />
      {confirmDialog}
    </div>
  );
}
