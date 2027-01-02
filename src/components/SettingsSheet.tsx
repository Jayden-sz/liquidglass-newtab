import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { dayKey, useAppStore, type MotionSpeed } from '../store/useAppStore';
import { useHistoryStore } from '../store/useHistoryStore';
import { REMINDER_LIMIT, clampTime, useDeskStore } from '../store/useDeskStore';
import {
  AI_TARGET_ICONS,
  AI_TARGET_LABELS,
  BUILTIN_ENGINES,
  CUSTOM_ENGINE_LIMIT,
  GENERIC_ENGINE_ICON,
  customEngineFrom,
  validateTemplate,
  type AiTarget,
} from '../lib/searchEngines';
import { glassForLuminance, prepareBackground, formatBytes } from '../lib/image';
import { captureVideoFrame, prepareVideo } from '../lib/video';
import { deleteBackgroundVideo, getBackgroundVideo, putBackgroundVideo } from '../lib/videoStore';
import { MAX_WALLPAPERS, nextAssetId, phaseOf } from '../lib/wallpaper';
import { BACKGROUND_PRESETS } from '../lib/backgroundPresets';
import { readableTextColor } from '../lib/color';
import { isDuplicateWidget, widgetKind } from '../lib/widgets';
import { cx } from '../lib/format';
import { browserMajorVersion, detectCapabilities, type CapabilityId } from '../lib/compat';
import { resolveLocale, type LocalePref, type MessageKey } from '../i18n';
import { useT } from '../i18n/useT';
import { spring, useTransition } from '../hooks/useMotion';
import { WIDGETS, findWidget } from '../widgets/registry';
import { EngineIcon } from './EngineIcon';
import { GlassSelect } from './GlassSelect';
import { HistoryButtons } from './HistoryButtons';
import { useConfirm } from './ConfirmDialog';
import { FullPermissionList, OptionalPermissionList, PrivacySummary } from './PrivacyPanel';
import { CarouselSettingsPanel, RecipeSettings, SamplingSettings, SpaceIOSettings, SpaceSettings, ThemeSettings, ZenSettings } from './W4Settings';
import { ByokW5Panel, CardPlatformW5Panel, DataW5Panel, LocalSearchW5Panel } from './W5Settings';
import { UpdateChecker } from './UpdateChecker';

const COMPAT_LABEL_KEYS: Record<CapabilityId, MessageKey> = {
  storage: 'compat.storage',
  indexedDB: 'compat.indexedDB',
  clipboard: 'compat.clipboard',
  webgl: 'compat.webgl',
  codec: 'compat.codec',
  permission: 'compat.permission',
};

const LOCALE_LABEL_KEYS: Array<{ id: LocalePref; key: MessageKey }> = [
  { id: 'auto', key: 'locale.auto' },
  { id: 'zh-CN', key: 'locale.zh' },
  { id: 'en-US', key: 'locale.en' },
];

type SettingsGroupId = 'appearance' | 'search' | 'cards' | 'data' | 'reminders' | 'privacy';

const SETTINGS_GROUPS: Array<{ id: SettingsGroupId; key: MessageKey }> = [
  { id: 'appearance', key: 'settings.group.appearance' },
  { id: 'search', key: 'settings.group.search' },
  { id: 'cards', key: 'settings.group.cards' },
  { id: 'data', key: 'settings.group.data' },
  { id: 'reminders', key: 'settings.group.reminders' },
  { id: 'privacy', key: 'settings.group.privacy' },
];

function Section({
  title,
  hint,
  group,
  hidden,
  children,
}: {
  title: string;
  hint?: string;
  group?: SettingsGroupId;
  hidden?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      data-settings-section-group={group}
      hidden={hidden}
      className="border-t border-white/[0.1] px-5 py-4 first:border-t-0"
    >
      <h3 className="lg-section-title sticky top-0 z-10 -mx-5 mb-2 px-5 py-2 text-[12px] font-semibold tracking-[0.16em] text-[rgb(var(--lg-fg-rgb)/0.85)]">
        {title}
      </h3>
      {hint && <p className="mt-1.5 text-[11.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.6)]">{hint}</p>}
      <div className="mt-3.5 space-y-3">{children}</div>
    </section>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-[12.5px] text-[rgb(var(--lg-fg-rgb)/0.85)]">{label}</p>
        {hint && <p className="mt-0 text-[10.5px] leading-snug text-[rgb(var(--lg-fg-rgb)/0.6)]">{hint}</p>}
      </div>
      <div className="shrink-0 pt-0.5">{children}</div>
    </div>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  const t = useTransition(spring);
  return (
    <motion.button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      whileTap={{ scale: 0.93 }}
      animate={{
        borderColor: checked ? 'rgba(228,184,99,0.55)' : 'rgba(255,255,255,0.15)',
        boxShadow: checked
          ? '0 0 0 1px rgba(228,184,99,0.14), 0 6px 18px -10px rgba(228,184,99,0.65), inset 0 1px 0 rgba(255,255,255,0.24)'
          : 'inset 0 1px 0 rgba(255,255,255,0.08)',
      }}
      transition={t}
      className="relative h-[26px] w-[46px] shrink-0 overflow-hidden rounded-full border bg-[#0B1322]/[0.38]"
    >
      {/* 打开时从中间铺开的暖金底，比直接换背景色更有“接通”的感觉 */}
      <motion.span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-full"
        initial={false}
        animate={{ opacity: checked ? 1 : 0, scale: checked ? 1 : 0.6 }}
        transition={t}
        style={{
          background:
            'radial-gradient(120% 140% at 30% 20%, rgba(243,220,168,0.45), rgba(228,184,99,0.2) 58%, rgba(228,184,99,0.12))',
        }}
      />
      <motion.span
        aria-hidden="true"
        className="absolute left-[3px] top-[3px] grid h-[18px] w-[18px] place-items-center rounded-full border border-white/[0.24] shadow-[0_2px_6px_rgba(3,7,18,0.35)]"
        initial={false}
        animate={{
          x: checked ? 22 : 0,
          backgroundColor: checked ? 'rgba(243,220,168,1)' : 'rgba(255,255,255,0.72)',
        }}
        transition={t}
      >
        <motion.svg
          width="9"
          height="9"
          viewBox="0 0 10 10"
          fill="none"
          aria-hidden="true"
          initial={false}
          animate={{ opacity: checked ? 1 : 0, scale: checked ? 1 : 0.6 }}
          transition={t}
          className="text-[#1B2434]"
        >
          <path d="M2 5.2 4.1 7.3 8 2.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </motion.svg>
      </motion.span>
    </motion.button>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
  disabled = false,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  format: (value: number) => string;
  disabled?: boolean;
}) {
  return (
    <div className={cx(disabled && 'pointer-events-none opacity-40')}>
      <div className="flex items-center justify-between text-[12px]">
        <span className="text-[rgb(var(--lg-fg-rgb)/0.8)]">{label}</span>
        <span className="tnum text-[rgb(var(--lg-fg-rgb)/0.6)]">{format(value)}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={label}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-1.5"
      />
    </div>
  );
}

export function SettingsSheet() {
  const open = useAppStore((state) => state.settingsOpen);
  const openSettings = useAppStore((state) => state.openSettings);
  const bg = useAppStore((state) => state.bg);
  const setBackground = useAppStore((state) => state.setBackground);
  const clearBackground = useAppStore((state) => state.clearBackground);
  const addWallpaper = useAppStore((state) => state.addWallpaper);
  const removeWallpaper = useAppStore((state) => state.removeWallpaper);
  const selectWallpaper = useAppStore((state) => state.selectWallpaper);
  const setSchedule = useAppStore((state) => state.setSchedule);
  const text = useAppStore((state) => state.text);
  const setText = useAppStore((state) => state.setText);
  const widgets = useAppStore((state) => state.widgets);
  const resetLayout = useAppStore((state) => state.resetLayout);
  const editMode = useAppStore((state) => state.editMode);
  const setEditMode = useAppStore((state) => state.setEditMode);
  const cardTools = useAppStore((state) => state.cardTools);
  const setCardTools = useAppStore((state) => state.setCardTools);
  const removeWidgetInstance = useAppStore((state) => state.removeWidgetInstance);
  const search = useAppStore((state) => state.search);
  const setSearch = useAppStore((state) => state.setSearch);
  const effects = useAppStore((state) => state.effects);
  const setEffects = useAppStore((state) => state.setEffects);
  const setEngine = useAppStore((state) => state.setEngine);
  const addCustomEngine = useAppStore((state) => state.addCustomEngine);
  const removeCustomEngine = useAppStore((state) => state.removeCustomEngine);
  const motionPref = useAppStore((state) => state.motion);
  const setMotion = useAppStore((state) => state.setMotion);
  const motionSpeed = useAppStore((state) => state.motionSpeed);
  const setMotionSpeed = useAppStore((state) => state.setMotionSpeed);
  const reminders = useDeskStore((state) => state.reminders);
  const addReminder = useDeskStore((state) => state.addReminder);
  const updateReminder = useDeskStore((state) => state.updateReminder);
  const removeReminder = useDeskStore((state) => state.removeReminder);
  const pushToast = useAppStore((state) => state.pushToast);
  const showDock = useAppStore((state) => state.showDock);
  const showPager = useAppStore((state) => state.showPager);
  const autoFit = useAppStore((state) => state.autoFit);
  const showBrand = useAppStore((state) => state.showBrand);
  const reopenWelcome = useAppStore((state) => state.reopenWelcome);
  const setUiPreferences = useAppStore((state) => state.setUiPreferences);

  const clearHistory = useHistoryStore((state) => state.clear);
  const removeHistory = useHistoryStore((state) => state.remove);
  const historyItems = useHistoryStore((state) => state.items);
  const localePref = useAppStore((state) => state.locale);
  const setLocale = useAppStore((state) => state.setLocale);
  const t = useTransition(spring);
  const tr = useT();
  const [capabilities] = useState(detectCapabilities);
  const [browserMajor] = useState(browserMajorVersion);
  const [fullPermsOpen, setFullPermsOpen] = useState(false);
  const [activeGroup, setActiveGroup] = useState<SettingsGroupId>('appearance');
  const [settingsQuery, setSettingsQuery] = useState('');
  const [searchHits, setSearchHits] = useState(0);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryQuery, setLibraryQuery] = useState('');
  const [libraryCategory, setLibraryCategory] = useState<'all' | 'time' | 'focus' | 'life' | 'tools' | 'content' | 'connect'>('all');
  const scrollRef = useRef<HTMLDivElement>(null);
  const toggleWidget = useAppStore((state) => state.toggleWidget);
  const activePage = useAppStore((state) => state.activePage);

  const [engTarget, setEngTarget] = useState<'web' | AiTarget>('web');
  const [historyQuery, setHistoryQuery] = useState('');
  const [reminderLabel, setReminderLabel] = useState('');
  const [reminderTime, setReminderTime] = useState('11:50');
  const [reminderDays, setReminderDays] = useState<'daily' | 'workday' | 'once'>('daily');
  const [reminderDate, setReminderDate] = useState(() => dayKey(Date.now()));

  const speedOptions: Array<{ id: MotionSpeed; label: string; hint: string }> = [
    { id: 'slow', label: '舒缓', hint: '更慢、更舒展，适合大屏展示' },
    { id: 'normal', label: '标准', hint: '平衡的过渡节奏' },
    { id: 'fast', label: '迅捷', hint: '响应干脆，适合高频操作' },
  ];

  const textPresets = [
    { color: '#16233F', label: '藏青' },
    { color: '#F5EFE2', label: '月白' },
    { color: '#111820', label: '墨黑' },
    { color: '#F3DCA8', label: '暖金' },
  ];
  /** 单卡可选的颜色：偏冷的深色系 + 两个柔和的亮色，够用又不花 */
  const bgLuminance =
    bg.mode === 'image'
      ? bg.luminance
      : bg.mode === 'video'
        ? bg.videoLuminance
        : 0.12;
  const autoGlass =
    bg.mode !== 'mesh' && bg.autoAdapt ? glassForLuminance(bgLuminance) : null;
  const effectiveBlur = autoGlass ? autoGlass.blur : (bg.blurOverride ?? 6);
  const effectiveText = readableTextColor(text.color, bgLuminance, text.autoContrast);
  const targetOptions: Array<{ id: 'web' | AiTarget; label: string; icon: string }> = [
    { id: 'web', label: '网页搜索', icon: GENERIC_ENGINE_ICON },
    { id: 'deepseek', label: 'DeepSeek', icon: AI_TARGET_ICONS.deepseek },
    { id: 'doubao', label: '豆包', icon: AI_TARGET_ICONS.doubao },
    { id: 'doubao-work', label: '豆包工作', icon: AI_TARGET_ICONS['doubao-work'] },
    { id: 'wenxin', label: '文心一言', icon: AI_TARGET_ICONS.wenxin },
    { id: 'yuanbao', label: '腾讯元宝', icon: AI_TARGET_ICONS.yuanbao },
    { id: 'kimi', label: 'Kimi', icon: AI_TARGET_ICONS.kimi },
    { id: 'qianwen', label: '千问', icon: AI_TARGET_ICONS.qianwen },
  ];

  const [uploading, setUploading] = useState(false);
  const [videoUploading, setVideoUploading] = useState(false);
  const [startupUploading, setStartupUploading] = useState(false);
  const [frameBusy, setFrameBusy] = useState(false);
  const [engName, setEngName] = useState('');
  const [engTemplate, setEngTemplate] = useState('');
  const [engError, setEngError] = useState('');
  const { ask, dialog: confirmDialog } = useConfirm();
  const fileRef = useRef<HTMLInputElement>(null);
  const videoFileRef = useRef<HTMLInputElement>(null);
  const startupFileRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<Element | null>(null);

  const engineDraft = Boolean(engName.trim() || engTemplate.trim());
  const requestClose = useCallback(() => {
    if (!engineDraft) {
      openSettings(false);
      return;
    }
    void ask({
      title: '放弃还没添加的搜索引擎？',
      description: '你填的名称或查询模板还没保存，关闭设置就会丢掉。',
      confirmLabel: '放弃并关闭',
      cancelLabel: '继续编辑',
      tone: 'caution',
    }).then((confirmed) => {
      if (confirmed) openSettings(false);
    });
  }, [ask, engineDraft, openSettings]);

  // 打开/关闭时保存和归还焦点；只在 open 变化时跑，免得输入草稿触发重渲染时把焦点抢回面板
  useEffect(() => {
    if (!open) return;
    openerRef.current = document.activeElement;
    const timer = window.setTimeout(() => panelRef.current?.focus(), 60);
    return () => {
      window.clearTimeout(timer);
      if (openerRef.current instanceof HTMLElement) openerRef.current.focus();
    };
  }, [open]);

  // Esc 关闭走最新的 requestClose（含未保存草稿确认）
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') requestClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, requestClose]);

  // 命令面板跳转设置组
  useEffect(() => {
    const onGroup = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (SETTINGS_GROUPS.some((group) => group.id === detail)) {
        setActiveGroup(detail as SettingsGroupId);
        scrollRef.current?.scrollTo({ top: 0 });
      }
    };
    window.addEventListener('lg:settings-group', onGroup);
    return () => window.removeEventListener('lg:settings-group', onGroup);
  }, []);

  useEffect(() => {
    if (!open) {
      setEngName('');
      setEngTemplate('');
      setEngError('');
      setSettingsQuery('');
      setSearchHits(0);
    }
  }, [open]);

  // 设置搜索：直接高亮控件，并自动切到它所在的组
  useEffect(() => {
    if (!open) return;
    const root = scrollRef.current;
    if (!root) return;
    root.querySelectorAll('[data-settings-hit]').forEach((el) => el.removeAttribute('data-settings-hit'));
    const q = settingsQuery.trim().toLowerCase();
    if (!q) {
      setSearchHits(0);
      return;
    }
    const controls = Array.from(
      root.querySelectorAll<HTMLElement>('button, input, select, textarea, [role="switch"], [role="radio"]'),
    ).filter((el) => !el.closest('nav'));
    const matched = controls.filter((el) => {
      const own = [
        el.textContent ?? '',
        el.getAttribute('aria-label') ?? '',
        el.getAttribute('title') ?? '',
        el.getAttribute('placeholder') ?? '',
      ]
        .join(' ')
        .toLowerCase();
      const context = (el.closest('div')?.parentElement?.textContent ?? '').slice(0, 240).toLowerCase();
      return own.includes(q) || context.includes(q);
    });
    matched.forEach((el) => el.setAttribute('data-settings-hit', 'true'));
    setSearchHits(matched.length);
    const first = matched[0];
    const section = first?.closest<HTMLElement>('[data-settings-section-group]');
    const group = section?.dataset.settingsSectionGroup as SettingsGroupId | undefined;
    if (group) setActiveGroup(group);
    if (first) {
      window.setTimeout(() => first.scrollIntoView({ block: 'center', behavior: 'smooth' }), 80);
    }
  }, [settingsQuery, open]);

  const handleUpload = async (file: File | undefined) => {
    if (!file) return;
    if (bg.images.length >= MAX_WALLPAPERS) {
      pushToast({ title: `最多 ${MAX_WALLPAPERS} 张图片壁纸`, detail: '先删掉一张再加新的', tone: 'info' });
      return;
    }
    setUploading(true);
    try {
      const prepared = await prepareBackground(file);
      // 先切模式再入库：syncBackground 只解析当前模式的字段，顺序反了会读不到新图
      setBackground({ mode: 'image', autoAdapt: true });
      const added = addWallpaper('image', {
        id: nextAssetId('i', bg.images),
        name: file.name.replace(/\.[^.]+$/, '') || '新背景',
        thumb: prepared.dataUrl,
        luminance: prepared.luminance,
        accent: prepared.accent,
        topLuminance: prepared.topLuminance,
        bottomLuminance: prepared.bottomLuminance,
      });
      if (!added) throw new Error('壁纸库已满');
      pushToast({
        title: '背景已加入壁纸库',
        detail: `${prepared.width}×${prepared.height} · ${formatBytes(prepared.bytes)} · 亮度 ${(
          prepared.luminance * 100
        ).toFixed(0)}%`,
        tone: 'ok',
      });
    } catch (error) {
      pushToast({
        title: '背景处理失败',
        detail: error instanceof Error ? error.message : String(error),
        tone: 'error',
      });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleVideoUpload = async (file: File | undefined) => {
    if (!file) return;
    if (bg.videos.length >= MAX_WALLPAPERS) {
      pushToast({ title: `最多 ${MAX_WALLPAPERS} 段视频壁纸`, detail: '先删掉一段再加新的', tone: 'info' });
      return;
    }
    setVideoUploading(true);
    const id = nextAssetId('v', bg.videos);
    try {
      const prepared = await prepareVideo(file);
      const stored = await putBackgroundVideo(file, id);
      if (!stored) throw new Error('浏览器本地存储不可用，无法保存视频');
      // 同图片：先把模式切到 video，syncBackground 才会解析出名字与首帧
      setBackground({ mode: 'video', autoAdapt: true });
      const added = addWallpaper('video', {
        id,
        name: prepared.name,
        thumb: prepared.poster ?? '',
        luminance: prepared.luminance,
      });
      if (!added) {
        await deleteBackgroundVideo(id);
        throw new Error('壁纸库已满');
      }
      pushToast({
        title: '动态壁纸已加入库',
        detail: `${prepared.width}×${prepared.height} · ${formatBytes(prepared.bytes)} · ${prepared.duration.toFixed(1)} 秒`,
        tone: 'ok',
      });
    } catch (error) {
      pushToast({
        title: '视频壁纸处理失败',
        detail: error instanceof Error ? error.message : String(error),
        tone: 'error',
      });
    } finally {
      setVideoUploading(false);
      if (videoFileRef.current) videoFileRef.current.value = '';
    }
  };

  const handleStartupImageUpload = async (file: File | undefined) => {
    if (!file) return;
    setStartupUploading(true);
    try {
      const prepared = await prepareBackground(file);
      setBackground({ videoDeferredImage: prepared.dataUrl });
      pushToast({
        title: '启动图已更新',
        detail: `${prepared.width}×${prepared.height} · ${formatBytes(prepared.bytes)}`,
        tone: 'ok',
      });
    } catch (error) {
      pushToast({
        title: '启动图处理失败',
        detail: error instanceof Error ? error.message : String(error),
        tone: 'error',
      });
    } finally {
      setStartupUploading(false);
      if (startupFileRef.current) startupFileRef.current.value = '';
    }
  };

  const handlePickVideoFrame = async (ratio: number, label: string) => {
    setFrameBusy(true);
    try {
      const blob = await getBackgroundVideo(bg.videoId ?? 'v1');
      if (!blob) throw new Error('找不到当前视频，请重新选择或上传视频');
      const frame = await captureVideoFrame(blob, ratio);
      setBackground({ videoDeferredImage: frame.dataUrl });
      pushToast({
        title: `已选用视频${label}画面`,
        detail: `${frame.width}×${frame.height} · 作为启动时的静态图`,
        tone: 'ok',
      });
    } catch (error) {
      pushToast({
        title: '截取视频画面失败',
        detail: error instanceof Error ? error.message : String(error),
        tone: 'error',
      });
    } finally {
      setFrameBusy(false);
    }
  };

  const addEngine = () => {
    if (search.customEngines.length >= CUSTOM_ENGINE_LIMIT) {
      setEngError(`最多添加 ${CUSTOM_ENGINE_LIMIT} 个自定义搜索引擎`);
      return;
    }
    if (engTarget === 'web') {
      const problem = validateTemplate(engTemplate);
      if (problem) {
        setEngError(problem);
        return;
      }
    }
    const target = engTarget === 'web' ? undefined : engTarget;
    const name = engName.trim() || (target ? AI_TARGET_LABELS[target] : '自定义');
    addCustomEngine({
      id: `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      template: engTarget === 'web' ? engTemplate : '',
      ...(target ? { target } : {}),
    });
    setEngName('');
    setEngTemplate('');
    setEngError('');
    setEngTarget('web');
    pushToast({ title: '自定义引擎已添加', tone: 'ok' });
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.28 }}
            onClick={requestClose}
            className="fixed inset-0 z-50 bg-[#04070E]/[0.55] backdrop-blur-[6px]"
            style={{ position: 'fixed' }}
            aria-hidden="true"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="lg-settings-title"
            tabIndex={-1}
            ref={panelRef}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={t}
            className="glass lg-panel fixed right-0 top-0 z-[60] flex h-full w-[min(460px,96vw)] flex-col rounded-l-[26px] rounded-r-none border-y-0 border-r-0 focus:outline-none"
            style={{ position: 'fixed' }}
            data-settings-panel="true"
          >
            <header className="flex shrink-0 items-center justify-between px-5 pb-3 pt-5">
              <div>
                <h2 id="lg-settings-title" className="text-[15px] font-semibold text-[rgb(var(--lg-fg-rgb))]">
                  {tr('settings.title')}
                </h2>
                <p className="mt-0.5 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.6)]">{tr('settings.storageLine')}</p>
              </div>
              <div className="flex items-center gap-1">
                <HistoryButtons />
                <button
                  type="button"
                  onClick={requestClose}
                  aria-label={tr('settings.close')}
                  className="grid h-8 w-8 place-items-center rounded-full border border-white/[0.12] bg-white/[0.08] text-[13px] text-[rgb(var(--lg-fg-rgb)/0.7)] transition-colors duration-300 hover:bg-white/[0.16] hover:text-[rgb(var(--lg-fg-rgb))]"
                >
                  ×
                </button>
              </div>
            </header>

            {/* 顶部固定搜索：跨 6 组搜索控件并高亮命中 */}
            <div className="shrink-0 px-5 pb-3">
              <div className="flex items-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.06] px-3 py-1.5">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0 opacity-55">
                  <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.6" />
                  <path d="m16 16 4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
                <input
                  value={settingsQuery}
                  onChange={(event) => setSettingsQuery(event.target.value)}
                  placeholder={tr('settings.searchPlaceholder')}
                  aria-label={tr('settings.searchLabel')}
                  data-settings-search="true"
                  className="min-w-0 flex-1 bg-transparent text-[12px] text-[rgb(var(--lg-fg-rgb))] placeholder:text-[rgb(var(--lg-fg-rgb)/0.45)] focus:outline-none"
                />
                {settingsQuery && (
                  <>
                    <span data-settings-hits={searchHits} className="shrink-0 text-[10px] text-[rgb(var(--lg-fg-rgb)/0.5)]">
                      {tr('settings.searchHits', { count: searchHits })}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSettingsQuery('')}
                      aria-label={tr('settings.clearSearch')}
                      className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] text-[rgb(var(--lg-fg-rgb)/0.6)] hover:bg-white/[0.1]"
                    >
                      ×
                    </button>
                  </>
                )}
              </div>
            </div>
            <style>{`[data-settings-hit="true"]{outline:2px solid #E4B863 !important;outline-offset:2px;border-radius:8px}`}</style>

            <div className="flex min-h-0 flex-1">
              {/* 左侧 6 组导航，当前组高亮 */}
              <nav aria-label={tr('settings.navLabel')} className="flex w-[104px] shrink-0 flex-col gap-1 overflow-y-auto border-r border-white/[0.08] px-2 pb-4 no-scrollbar">
                {SETTINGS_GROUPS.map((group) => {
                  const active = activeGroup === group.id;
                  return (
                    <button
                      key={group.id}
                      type="button"
                      data-settings-nav={group.id}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => {
                        setActiveGroup(group.id);
                        scrollRef.current?.scrollTo({ top: 0 });
                      }}
                      className={cx(
                        'rounded-xl px-2 py-2 text-left text-[11.5px] leading-tight transition-colors duration-200',
                        active
                          ? 'bg-[#E4B863]/[0.18] text-[#F3DCA8] shadow-[inset_0_0_0_1px_rgba(228,184,99,0.28)]'
                          : 'text-[rgb(var(--lg-fg-rgb)/0.58)] hover:bg-white/[0.06] hover:text-[rgb(var(--lg-fg-rgb)/0.85)]',
                      )}
                    >
                      {tr(group.key)}
                    </button>
                  );
                })}
              </nav>

              <div ref={scrollRef} data-settings-scroll="true" className="min-h-0 flex-1 overflow-y-auto pb-8">
              <Section title="背景" group="appearance" hidden={activeGroup !== 'appearance'} hint="换图后会自动计算平均亮度，并按亮度调整玻璃厚度与暗化；模糊越低越像透镜。">
                <div className="grid grid-cols-3 gap-1 rounded-full border border-white/[0.12] bg-white/[0.05] p-0.5">
                  {[
                    { id: 'mesh' as const, label: '夜景' },
                    { id: 'image' as const, label: '图片' },
                    { id: 'video' as const, label: '视频' },
                  ].map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={bg.mode === option.id}
                      onClick={() => {
                        if (option.id === 'image' && !bg.image) {
                          fileRef.current?.click();
                          return;
                        }
                        if (option.id === 'video' && !bg.videoName) {
                          videoFileRef.current?.click();
                          return;
                        }
                        setBackground({ mode: option.id });
                      }}
                      className={cx(
                        'rounded-full px-1.5 py-1.5 text-[10.5px] transition-colors duration-300',
                        bg.mode === option.id ? 'bg-white/[0.18] text-[rgb(var(--lg-fg-rgb))]' : 'text-[rgb(var(--lg-fg-rgb)/0.55)] hover:text-[rgb(var(--lg-fg-rgb)/0.8)]',
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>

                {/* W5 M4：程序化预设背景（纯本地渐变与光斑，0 外部请求） */}
                <div className="space-y-1" data-bg-presets="true">
                  <div className="grid grid-cols-6 gap-1">
                    {BACKGROUND_PRESETS.map((preset) => {
                      const active = bg.mode === 'mesh' && bg.preset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          data-bg-preset-option={preset.id}
                          aria-pressed={active}
                          title={preset.name[document.documentElement.lang === 'en-US' ? 'en-US' : 'zh-CN']}
                          onClick={() => setBackground({ mode: 'mesh', preset: preset.id, luminance: preset.luminance, accent: preset.accent })}
                          className={cx(
                            'group relative h-7 overflow-hidden rounded-lg border transition-all duration-300',
                            active ? 'border-[#F3DCA8] shadow-[0_0_0_2px_rgba(243,220,168,0.22)]' : 'border-white/[0.14] opacity-80 hover:opacity-100',
                          )}
                          style={{ background: preset.base }}
                        >
                          <span className="absolute inset-0" style={{ background: preset.wells[0] }} aria-hidden="true" />
                          <span className="absolute inset-x-1 bottom-1 truncate text-[8.5px] text-white/85">
                            {tr(`preset.${preset.id}` as 'preset.gilded-night')}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 壁纸库：图片与视频各最多 3 个；点缩略图切换，角标删除 */}
                                {(['image', 'video'] as const).map((kind) => {
                                  const list = kind === 'image' ? bg.images : bg.videos;
                                  const activeId = kind === 'image' ? bg.imageId : bg.videoId;
                                  const busy = kind === 'image' ? uploading : videoUploading;
                                  return (
                                    <div key={kind} className="space-y-1">
                                      <div className="flex items-center justify-between">
                                        <p className="text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.6)]">
                                          {kind === 'image' ? '图片壁纸' : '视频壁纸'}
                                          <span className="ml-1 tnum text-[rgb(var(--lg-fg-rgb)/0.38)]">
                                            {list.length}/{MAX_WALLPAPERS}
                                          </span>
                                        </p>
                                        <button
                                          type="button"
                                          onClick={() => (kind === 'image' ? fileRef : videoFileRef).current?.click()}
                                          disabled={busy || list.length >= MAX_WALLPAPERS}
                                          className="rounded-full border border-white/[0.15] bg-white/[0.08] px-2 py-[2px] text-[10px] text-[rgb(var(--lg-fg-rgb)/0.75)] transition-colors duration-300 hover:bg-white/[0.15] disabled:opacity-40"
                                        >
                                          {busy ? '处理中…' : list.length >= MAX_WALLPAPERS ? '已满' : '+ 添加'}
                                        </button>
                                      </div>
                                      <div className="flex flex-wrap gap-1.5">
                                        {list.map((asset) => (
                                          <div key={asset.id} className="group/wp relative h-12 w-[68px]">
                                            <button
                                              type="button"
                                              onClick={() => {
                                                selectWallpaper(kind, asset.id);
                                                setBackground({ mode: kind });
                                              }}
                                              aria-label={`使用壁纸 ${asset.name}`}
                                              aria-pressed={activeId === asset.id && bg.mode === kind}
                                              title={asset.name}
                                              className="h-full w-full overflow-hidden rounded-[10px] border border-white/[0.14] transition-transform duration-300 hover:scale-[1.03]"
                                            >
                                              <img src={asset.thumb} alt="" className="h-full w-full object-cover" />
                                            </button>
                                            {activeId === asset.id && bg.mode === kind && (
                                              <span
                                                aria-hidden="true"
                                                className="pointer-events-none absolute inset-0 rounded-[10px] ring-2 ring-inset ring-[#E4B863]/[0.75]"
                                              />
                                            )}
                                            <button
                                              type="button"
                                              onClick={() => {
                                                void ask({
                                                  title: `删除壁纸「${asset.name}」？`,
                                                  description:
                                                    kind === 'video'
                                                      ? '这张视频壁纸会从壁纸库和本机扩展存储里一起删掉，删除后不能撤销。'
                                                      : '这张图片壁纸会从壁纸库里删掉，删除后不能撤销。',
                                                  confirmLabel: '删除壁纸',
                                                  tone: 'danger',
                                                }).then((confirmed) => {
                                                  if (!confirmed) return;
                                                  const next = removeWallpaper(kind, asset.id);
                                                  if (!next && (kind === 'image' ? bg.images.length : bg.videos.length) <= 1) {
                                                    setBackground({ mode: 'mesh' });
                                                  }
                                                  pushToast({ title: '已从壁纸库移除', detail: asset.name, tone: 'info' });
                                                });
                                              }}
                                              aria-label={`删除壁纸 ${asset.name}`}
                                              className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full border border-white/[0.2] bg-[#0B1322]/[0.9] text-[9px] leading-none text-[rgb(var(--lg-fg-rgb)/0.7)] opacity-0 transition-opacity duration-200 hover:text-[#F4A3A3] group-hover/wp:opacity-100 focus-visible:opacity-100"
                                            >
                                              ×
                                            </button>
                                          </div>
                                        ))}
                                        {list.length === 0 && (
                                          <p className="py-3 text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.42)]">
                                            {kind === 'image' ? '还没有图片壁纸' : '还没有视频壁纸，上传一段试试动态效果'}
                                          </p>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}

                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    onClick={() => fileRef.current?.click()}
                                    disabled={uploading}
                                    className="rounded-full border border-white/[0.15] bg-white/[0.1] px-3 py-1.5 text-[12px] text-[rgb(var(--lg-fg-rgb)/0.85)] transition-colors duration-300 hover:bg-white/[0.16] disabled:opacity-50"
                                  >
                                    {uploading ? '处理中…' : '上传图片'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void ask({
                                        title: '清空所有壁纸？',
                                        description:
                                          '图片和视频壁纸库都会清空，背景回到夜景；视频文件也会从本机扩展存储删除，删除后不能撤销。',
                                        confirmLabel: '清空壁纸',
                                        tone: 'danger',
                                      }).then((confirmed) => {
                                        if (!confirmed) return;
                                        clearBackground();
                                        pushToast({ title: '已恢复默认背景', detail: '壁纸库已清空', tone: 'info' });
                                      });
                                    }}
                                    className="rounded-full border border-white/[0.12] px-3 py-1.5 text-[12px] text-[rgb(var(--lg-fg-rgb)/0.6)] transition-colors duration-300 hover:bg-white/[0.1] hover:text-[rgb(var(--lg-fg-rgb))]"
                                  >
                                    清空壁纸
                                  </button>
                                  <input
                                    ref={fileRef}
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={(event) => void handleUpload(event.target.files?.[0])}
                                  />
                                  <input
                                    ref={videoFileRef}
                                    type="file"
                                    accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v"
                                    className="hidden"
                                    onChange={(event) => void handleVideoUpload(event.target.files?.[0])}
                                  />
                                </div>

                                {bg.mode === 'video' && (
                                  <p className="text-[10.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.55)]">
                                    {bg.videoName
                                      ? `正在播放 ${bg.videoName} · 循环 · ${bg.videoSound ? (bg.muteWallpaperOnMusic ? '有声（音乐播放时自动静音）' : '有声') : '静音'} · 只存本机 IndexedDB；亮度 ${(bg.videoLuminance * 100).toFixed(0)}%`
                                      : '选择 MP4 / WebM / MOV 视频（最大 120MB），会自动抽首帧并循环播放。'}
                                  </p>
                                )}

                                <Row label="视频播放声音" hint="默认静音。浏览器会拦截未互动页面的有声自动播放，第一次点一下页面即可恢复。">
                                  <Toggle
                                    checked={bg.videoSound}
                                    onChange={(value) => setBackground({ videoSound: value })}
                                    label="视频壁纸播放声音"
                                  />
                                </Row>
                                <Row label="播放音乐时静音壁纸" hint="音乐卡片正在播放时，自动静音动态壁纸，避免两路声音叠在一起；关闭后壁纸按上面的开关原样播放。">
                                  <Toggle
                                    checked={bg.muteWallpaperOnMusic}
                                    onChange={(value) => setBackground({ muteWallpaperOnMusic: value })}
                                    label="播放音乐时自动静音动态壁纸"
                                  />
                                </Row>

                                {bg.mode === 'video' && (
                                  <div className="space-y-2.5 rounded-2xl border border-white/[0.1] bg-white/[0.035] p-2.5">
                                    <Row label="图片启动 · 视频续接" hint="启动时先显示静态图片，延迟几秒再加载并播放视频，减少浏览器启动时的开销。">
                                      <Toggle
                                        checked={bg.videoDeferred}
                                        onChange={(value) => setBackground({ videoDeferred: value })}
                                        label="启用图片启动视频续接模式"
                                      />
                                    </Row>
                                    {bg.videoDeferred && (
                                      <>
                                        <div className="flex items-center justify-between gap-3 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.68)]">
                                          <span>启动后等待</span>
                                          <select
                                            value={bg.videoDeferredDelay}
                                            onChange={(event) => setBackground({ videoDeferredDelay: Math.min(60, Math.max(1, Number(event.target.value) || 10)) })}
                                            aria-label="视频启动延迟时间"
                                            className="rounded-lg border border-white/[0.14] bg-[#0B1322]/[0.7] px-2 py-1 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.9)]"
                                          >
                                            {[5, 10, 15, 30].map((seconds) => (
                                              <option key={seconds} value={seconds}>
                                                {seconds} 秒
                                              </option>
                                            ))}
                                          </select>
                                        </div>
                                        <div className="flex items-center gap-3">
                                          <div className="h-14 w-24 shrink-0 overflow-hidden rounded-lg border border-white/[0.12] bg-black/30">
                                            {(bg.videoDeferredImage || bg.videoPoster) && (
                                              <div
                                                className="h-full w-full bg-cover bg-center"
                                                style={{ backgroundImage: `url("${bg.videoDeferredImage || bg.videoPoster}")` }}
                                              />
                                            )}
                                          </div>
                                          <div className="min-w-0 flex-1 space-y-1.5">
                                            <p className="text-[10.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.55)]">
                                              {bg.videoDeferredImage ? '当前使用自定义启动图' : '当前使用视频首帧，也可以换成自定义图片'}
                                            </p>
                                            <div className="flex flex-wrap gap-1.5">
                                              <button
                                                type="button"
                                                disabled={startupUploading}
                                                onClick={() => startupFileRef.current?.click()}
                                                className="rounded-lg border border-white/[0.14] bg-white/[0.06] px-2 py-1 text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.85)] transition hover:bg-white/[0.1] disabled:opacity-50"
                                              >
                                                {startupUploading ? '处理中…' : '上传自定义图片'}
                                              </button>
                                              {bg.videoDeferredImage && (
                                                <button
                                                  type="button"
                                                  onClick={() => setBackground({ videoDeferredImage: null })}
                                                  className="rounded-lg border border-white/[0.14] bg-white/[0.06] px-2 py-1 text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.85)] transition hover:bg-white/[0.1]"
                                                >
                                                  恢复视频首帧
                                                </button>
                                              )}
                                            </div>
                                          </div>
                                        </div>
                                        <div className="space-y-1.5">
                                          <p className="text-[10.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.55)]">
                                            快捷选帧：从当前视频里抽一帧作为启动图
                                          </p>
                                          <div className="flex flex-wrap gap-1.5">
                                            {[
                                              { label: '开头', ratio: 0 },
                                              { label: '25%', ratio: 0.25 },
                                              { label: '中间', ratio: 0.5 },
                                              { label: '75%', ratio: 0.75 },
                                              { label: '结尾', ratio: 0.95 },
                                            ].map((item) => (
                                              <button
                                                key={item.label}
                                                type="button"
                                                disabled={frameBusy}
                                                onClick={() => void handlePickVideoFrame(item.ratio, item.label)}
                                                className="rounded-lg border border-white/[0.14] bg-white/[0.06] px-2 py-1 text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.85)] transition hover:bg-white/[0.1] disabled:opacity-50"
                                              >
                                                {item.label}
                                              </button>
                                            ))}
                                          </div>
                                        </div>
                                        <input
                                          ref={startupFileRef}
                                          type="file"
                                          accept="image/*"
                                          className="hidden"
                                          onChange={(event) => void handleStartupImageUpload(event.target.files?.[0])}
                                        />
                                      </>
                                    )}
                                  </div>
                                )}

                                <div className="space-y-2 rounded-2xl border border-white/[0.1] bg-white/[0.035] p-2.5">
                                  <Row label="昼夜自动切换" hint="按下面的时间在白天/夜间壁纸之间自动切换，也可以两边选同一张。">
                                    <Toggle
                                      checked={bg.schedule.enabled}
                                      onChange={(value) => setSchedule({ enabled: value })}
                                      label="昼夜自动切换背景"
                                    />
                                  </Row>
                                  {bg.schedule.enabled && (
                                    <>
                                      <div className="flex items-center gap-2 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.68)]">
                                        <label className="flex items-center gap-1.5">
                                          白天从
                                          <select
                                            value={bg.schedule.dayStart}
                                            onChange={(event) => setSchedule({ dayStart: Number(event.target.value) })}
                                            aria-label="白天开始时间"
                                            className="rounded-lg border border-white/[0.14] bg-[#0B1322]/[0.7] px-1.5 py-1 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.9)]"
                                          >
                                            {Array.from({ length: 24 }, (_, hour) => (
                                              <option key={hour} value={hour}>
                                                {String(hour).padStart(2, '0')}:00
                                              </option>
                                            ))}
                                          </select>
                                        </label>
                                        <label className="flex items-center gap-1.5">
                                          夜间从
                                          <select
                                            value={bg.schedule.nightStart}
                                            onChange={(event) => setSchedule({ nightStart: Number(event.target.value) })}
                                            aria-label="夜间开始时间"
                                            className="rounded-lg border border-white/[0.14] bg-[#0B1322]/[0.7] px-1.5 py-1 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.9)]"
                                          >
                                            {Array.from({ length: 24 }, (_, hour) => (
                                              <option key={hour} value={hour}>
                                                {String(hour).padStart(2, '0')}:00
                                              </option>
                                            ))}
                                          </select>
                                        </label>
                                      </div>
                                      {(['day', 'night'] as const).map((phase) => {
                                        const list = bg.mode === 'video' ? bg.videos : bg.images;
                                        const value =
                                          bg.mode === 'video'
                                            ? phase === 'day'
                                              ? bg.schedule.dayVideoId
                                              : bg.schedule.nightVideoId
                                            : phase === 'day'
                                              ? bg.schedule.dayImageId
                                              : bg.schedule.nightImageId;
                                        const setValue = (id: string | null) =>
                                          setSchedule(
                                            bg.mode === 'video'
                                              ? phase === 'day'
                                                ? { dayVideoId: id }
                                                : { nightVideoId: id }
                                              : phase === 'day'
                                                ? { dayImageId: id }
                                                : { nightImageId: id },
                                          );
                                        return (
                                          <label key={phase} className="flex items-center justify-between gap-2 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.68)]">
                                            {phase === 'day' ? '白天用' : '夜间用'}
                                            <select
                                              value={value ?? ''}
                                              onChange={(event) => setValue(event.target.value || null)}
                                              aria-label={phase === 'day' ? '白天壁纸' : '夜间壁纸'}
                                              className="max-w-[150px] flex-1 rounded-lg border border-white/[0.14] bg-[#0B1322]/[0.7] px-1.5 py-1 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.9)]"
                                            >
                                              <option value="">跟随当前壁纸</option>
                                              {list.map((asset) => (
                                                <option key={asset.id} value={asset.id}>
                                                  {asset.name}
                                                </option>
                                              ))}
                                            </select>
                                          </label>
                                        );
                                      })}
                                      <p className="text-[10px] text-[rgb(var(--lg-fg-rgb)/0.45)]">
                                        现在处于{phaseOf(new Date(), bg.schedule.dayStart, bg.schedule.nightStart) === 'day' ? '白天' : '夜间'}
                                        · 昼夜按本机时间判断，每分钟自动对表
                                      </p>
                                    </>
                                  )}
                                </div>

                <Row
                  label="自动适配玻璃强度"
                  hint={
                    bg.mode === 'image'
                      ? `当前背景亮度 ${(bg.luminance * 100).toFixed(0)}%`
                      : bg.mode === 'video'
                        ? `当前视频首帧亮度 ${(bg.videoLuminance * 100).toFixed(0)}%`
                        : '默认夜景无需适配'
                  }
                >
                  <Toggle
                    checked={bg.autoAdapt}
                    onChange={(value) => setBackground({ autoAdapt: value })}
                    label="自动适配玻璃强度"
                  />
                </Row>

                <Slider
                  label="暗化"
                  value={bg.dim}
                  min={0}
                  max={0.5}
                  step={0.01}
                  onChange={(value) => setBackground({ dim: value })}
                  format={(value) => `${Math.round(value * 100)}%`}
                />
                <Slider
                  label="颗粒"
                  value={bg.grain}
                  min={0}
                  max={0.12}
                  step={0.005}
                  onChange={(value) => setBackground({ grain: value })}
                  format={(value) => `${(value * 100).toFixed(1)}%`}
                />
                <Slider
                  label="玻璃模糊"
                  value={Math.round(effectiveBlur)}
                  min={0}
                  max={32}
                  step={1}
                  onChange={(value) => setBackground({ blurOverride: value, autoAdapt: false })}
                  format={(value) => `${value}px${autoGlass ? ' · 自动' : ''}`}
                />

                <Row label="悬停搜索栏即展开" hint="不想让它自动张开时关掉，仍然可以点击或按 /">
                  <Toggle
                    checked={search.hoverExpand}
                    onChange={(value) => setSearch({ hoverExpand: value })}
                    label="鼠标悬停展开搜索栏"
                  />
                </Row>
                <Row label={tr('ui.showBrand')} hint={tr('ui.showBrandHint')}>
                  <div className="flex items-center gap-2">
                    <Toggle
                      checked={showBrand}
                      onChange={(value) => setUiPreferences({ showBrand: value })}
                      label={tr('ui.showBrand')}
                    />
                    <Toggle
                      checked={showDock}
                      onChange={(value) => setUiPreferences({ showDock: value })}
                      label={tr('ui.showDock')}
                    />
                    <Toggle
                      checked={showPager}
                      onChange={(value) => setUiPreferences({ showPager: value })}
                      label={tr('ui.showPager')}
                    />
                  </div>
                </Row>
              </Section>

              <Section title={tr('theme.title')} group="appearance" hidden={activeGroup !== 'appearance'} hint={tr('theme.hint')}>
                <ThemeSettings />
              </Section>

              <Section title="文字颜色" group="appearance" hidden={activeGroup !== 'appearance'} hint="默认藏青。暗底会自动提成同色相的浅色，亮底会压深；关掉保护后严格使用你选的颜色。">
                <div className="flex flex-wrap items-center gap-2">
                  {textPresets.map((preset) => (
                    <button
                      key={preset.color}
                      type="button"
                      onClick={() => setText({ color: preset.color })}
                      aria-pressed={text.color.toUpperCase() === preset.color.toUpperCase()}
                      aria-label={`字体颜色 ${preset.label}`}
                      className={cx(
                        'flex items-center gap-1.5 rounded-full border px-2 py-1 text-[11px] transition-colors duration-300',
                        text.color.toUpperCase() === preset.color.toUpperCase()
                          ? 'border-[#E4B863]/[0.45] bg-[#E4B863]/[0.15]'
                          : 'border-white/[0.12] bg-white/[0.05] hover:bg-white/[0.1]',
                      )}
                    >
                      <span
                        className="h-3.5 w-3.5 rounded-full border border-white/[0.2]"
                        style={{ backgroundColor: preset.color }}
                        aria-hidden="true"
                      />
                      {preset.label}
                    </button>
                  ))}
                  <label className="flex cursor-pointer items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.05] px-2 py-1 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.7)] hover:bg-white/[0.1]">
                    自定义
                    <input
                      type="color"
                      value={text.color}
                      onChange={(event) => setText({ color: event.target.value })}
                      aria-label="自定义字体颜色"
                      className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                    />
                  </label>
                </div>
                <Row label="自动对比保护" hint="保留色相、只调整明度；夜景里藏青会变成同色相的浅蓝，不会看不见">
                  <Toggle
                    checked={text.autoContrast}
                    onChange={(value) => setText({ autoContrast: value })}
                    label="字体颜色自动对比保护"
                  />
                </Row>
                <p className="flex items-center gap-2 text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.55)]">
                  当前生效
                  <span className="h-3 w-3 rounded-full border border-white/[0.16]" style={{ backgroundColor: effectiveText }} />
                  <span className="tnum">{effectiveText}</span>
                </p>
              </Section>

              <Section title="搜索" group="search" hidden={activeGroup !== 'search'} hint="历史用 AES-GCM 加密存在本机；联想只查本地，不请求任何服务端。">
                <div className="grid grid-cols-2 gap-2">
                  {BUILTIN_ENGINES.map((engine) => (
                    <button
                      key={engine.id}
                      type="button"
                      onClick={() => setEngine(engine.id)}
                      aria-pressed={search.engineId === engine.id}
                      className={cx(
                        'flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-[12px] transition-colors duration-300',
                        search.engineId === engine.id
                          ? 'border-[#E4B863]/[0.45] bg-[#E4B863]/[0.15] text-[#F3DCA8]'
                          : 'border-white/[0.1] bg-white/[0.05] text-[rgb(var(--lg-fg-rgb)/0.7)] hover:bg-white/[0.1]',
                      )}
                    >
                      <span className="grid h-6 w-6 place-items-center rounded-full border border-white/[0.12]">
                        <EngineIcon engine={engine} size={15} />
                      </span>
                      {engine.name}
                    </button>
                  ))}
                </div>

                <Row label={tr('search.historyAutoSearch')} hint={tr('search.historyAutoSearchHint')}>
                  <Toggle
                    checked={search.historyAutoSearch}
                    onChange={(value) => setSearch({ historyAutoSearch: value })}
                    label={tr('search.historyAutoSearch')}
                  />
                </Row>

                {search.customEngines.length > 0 && (
                  <ul className="space-y-1.5">
                    {search.customEngines.map((item) => {
                      const itemEngine = customEngineFrom(item);
                      return (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.1] bg-white/[0.05] px-2.5 py-1.5"
                      >
                        <button
                          type="button"
                          onClick={() => setEngine(item.id)}
                          className="flex min-w-0 flex-1 items-center gap-2 truncate text-left text-[12px] text-[rgb(var(--lg-fg-rgb)/0.8)]"
                        >
                          <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-white/[0.12]">
                            <EngineIcon engine={itemEngine} size={13} />
                          </span>
                          <span className="truncate">{item.name}</span>
                          <span className={cx('shrink-0 text-[10px]', search.engineId === item.id ? 'text-[#F3DCA8]' : 'text-[rgb(var(--lg-fg-rgb)/0.6)]')}>
                          {search.engineId === item.id ? '使用中' : '点击启用'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void ask({
                              title: `删除搜索引擎「${item.name}」？`,
                              description: '这个自定义引擎会从列表里移除；如果正在使用，会回到默认搜索。删除后可以用撤销找回。',
                              confirmLabel: '删除引擎',
                              tone: 'danger',
                            }).then((confirmed) => {
                              if (!confirmed) return;
                              removeCustomEngine(item.id);
                            });
                          }}
                          aria-label={`删除自定义引擎 ${item.name}`}
                          className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.6)] hover:bg-white/[0.1] hover:text-[rgb(var(--lg-fg-rgb))]"
                        >
                          ×
                        </button>
                      </li>
                      );
                    })}
                  </ul>
                )}

                <div className="rounded-2xl border border-white/[0.1] bg-white/[0.05] p-2.5">
                  <p className="text-[11.5px] text-[rgb(var(--lg-fg-rgb)/0.6)]">添加自定义引擎</p>
                  <div className="mt-2 space-y-2">
                    <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="自定义引擎类型">
                      {targetOptions.map((option) => (
                        <button
                          key={option.id}
                          type="button"
                          role="radio"
                          aria-checked={engTarget === option.id}
                          onClick={() => {
                            setEngTarget(option.id);
                            setEngError('');
                          }}
                          className={cx(
                            'flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-[11px] transition-colors duration-300',
                            engTarget === option.id
                              ? 'border-[#E4B863]/[0.45] bg-[#E4B863]/[0.15] text-[#F3DCA8]'
                              : 'border-white/[0.1] bg-white/[0.05] text-[rgb(var(--lg-fg-rgb)/0.7)] hover:bg-white/[0.1]',
                          )}
                        >
                          <EngineIcon
                            engine={{ name: option.label, glyph: '', icon: option.icon }}
                            size={14}
                          />
                          {option.label}
                        </button>
                      ))}
                    </div>
                    <input
                      value={engName}
                      onChange={(event) => setEngName(event.target.value)}
                      placeholder={engTarget === 'web' ? '名称，如 站内搜索' : `名称，如 ${AI_TARGET_LABELS[engTarget]}`}
                      aria-label="自定义引擎名称"
                      className="h-8 w-full rounded-lg border border-white/[0.12] bg-white/[0.08] px-2.5 text-[12px] text-[rgb(var(--lg-fg-rgb))] placeholder:text-[rgb(var(--lg-fg-rgb)/0.6)] focus:border-white/[0.3] focus:outline-none"
                    />
                    {engTarget === 'web' ? (
                      <input
                        value={engTemplate}
                        onChange={(event) => {
                          setEngTemplate(event.target.value);
                          setEngError('');
                        }}
                        placeholder="https://example.com/s?q=%s"
                        aria-label="自定义引擎地址模板"
                        className="h-8 w-full rounded-lg border border-white/[0.12] bg-white/[0.08] px-2.5 text-[12px] text-[rgb(var(--lg-fg-rgb))] placeholder:text-[rgb(var(--lg-fg-rgb)/0.6)] focus:border-white/[0.3] focus:outline-none"
                      />
                    ) : (
                      <p className="rounded-lg border border-[#E4B863]/[0.2] bg-[#E4B863]/[0.08] px-2.5 py-2 text-[10.5px] leading-relaxed text-[#F3DCA8]/[0.85]">
                        输入内容会作为提示词直接发给 {AI_TARGET_LABELS[engTarget]}；有图片时自动带图开新会话，发送后清空输入栏。
                      </p>
                    )}
                    {engError && <p className="text-[11px] text-[#FFB4A8]">{engError}</p>}
                    <button
                      type="button"
                      onClick={addEngine}
                      className="rounded-full border border-white/[0.15] bg-white/[0.1] px-3 py-1.5 text-[11.5px] text-[rgb(var(--lg-fg-rgb)/0.85)] hover:bg-white/[0.16]"
                    >
                      添加并启用
                    </button>
                  </div>
                </div>
              </Section>

              <Section
                title="历史记录"
                group="data"
                hidden={activeGroup !== 'data'}
                hint="主界面的历史只能归档；这里可以搜索、查看图片快照、彻底删除。归档记录仍保留在这里。"
              >
                <button
                  type="button"
                  data-open-tabstash="true"
                  onClick={() => {
                    openSettings(false);
                    window.setTimeout(() => window.dispatchEvent(new CustomEvent('lg:open-tabstash')), 40);
                  }}
                  className="w-full rounded-full border border-white/[0.14] bg-white/[0.06] px-3 py-2 text-[11.5px] text-[rgb(var(--lg-fg-rgb)/0.78)] transition-colors duration-300 hover:bg-white/[0.12] hover:text-[rgb(var(--lg-fg-rgb))]"
                >
                  {tr('tabstash.title')} · {tr('tabstash.save')}
                </button>
                <div className="flex items-center gap-2">
                  <input
                    value={historyQuery}
                    onChange={(event) => setHistoryQuery(event.target.value)}
                    placeholder="搜索历史记录"
                    aria-label="搜索历史记录"
                    className="h-8 min-w-0 flex-1 rounded-lg border border-white/[0.12] bg-white/[0.08] px-2.5 text-[12px] text-[rgb(var(--lg-fg-rgb))] placeholder:text-[rgb(var(--lg-fg-rgb)/0.6)] focus:border-white/[0.3] focus:outline-none"
                  />
                  <span className="tnum shrink-0 text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.55)]">{historyItems.length} 条</span>
                </div>

                {(() => {
                  const keyword = historyQuery.trim().toLowerCase();
                  const rows = historyItems
                    .filter((entry) => !keyword || entry.text.toLowerCase().includes(keyword))
                    .sort((a, b) => b.at - a.at);
                  const labelOf = (entry: (typeof historyItems)[number]) => {
                    if (entry.target) return AI_TARGET_LABELS[entry.target];
                    if (!entry.engineId) return '';
                    return (
                      BUILTIN_ENGINES.find((engine) => engine.id === entry.engineId)?.name ??
                      search.customEngines.find((engine) => engine.id === entry.engineId)?.name ??
                      entry.engineId
                    );
                  };
                  return rows.length > 0 ? (
                    <ul className="no-scrollbar max-h-[290px] space-y-1.5 overflow-y-auto pr-0.5">
                      {rows.map((entry) => (
                        <li
                          key={entry.id}
                          className="flex items-center gap-2.5 rounded-xl border border-white/[0.1] bg-white/[0.05] px-2.5 py-1.5"
                        >
                          {entry.image ? (
                            <img
                              src={entry.image.dataUrl}
                              alt=""
                              className="h-8 w-8 shrink-0 rounded-lg border border-white/[0.16] object-cover"
                            />
                          ) : (
                            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/[0.12] text-[rgb(var(--lg-fg-rgb)/0.55)]">
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                <circle cx="12" cy="12" r="8.4" stroke="currentColor" strokeWidth="1.4" />
                                <path d="M12 7.6v4.8l3.2 2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                              </svg>
                            </span>
                          )}
                          <div className="min-w-0 flex-1 leading-tight">
                            <p className="truncate text-[12px] text-[rgb(var(--lg-fg-rgb)/0.85)]">{entry.text}</p>
                            <p className="mt-0.5 truncate text-[10px] text-[rgb(var(--lg-fg-rgb)/0.5)]">
                              {labelOf(entry)}
                              {labelOf(entry) && ' · '}
                              {entry.at ? new Date(entry.at).toLocaleString(resolveLocale(localePref), { hour12: false }) : tr('common.oldRecord')}
                              {entry.archived && <span className="ml-1.5 rounded-full border border-white/[0.14] px-1.5 py-0.5 text-[9px]">已归档</span>}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              void removeHistory(entry.id);
                              pushToast({ title: '历史记录已删除', tone: 'info' });
                            }}
                            aria-label={`删除历史记录 ${entry.text}`}
                            className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.6)] transition-colors duration-300 hover:bg-white/[0.1] hover:text-[rgb(var(--lg-fg-rgb))]"
                          >
                            ×
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="rounded-xl border border-dashed border-white/[0.12] px-3 py-3 text-[12px] text-[rgb(var(--lg-fg-rgb)/0.55)]">
                      {keyword ? '没有匹配的历史记录' : '还没有历史记录'}
                    </p>
                  );
                })()}

                {historyItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      void ask({
                        title: '清空全部历史？',
                        description: '搜索过的关键词和打开过的页面都会从本机删掉，清空后不能恢复。',
                        confirmLabel: '清空历史',
                        tone: 'danger',
                      }).then((confirmed) => {
                        if (!confirmed) return;
                        void clearHistory();
                        setHistoryQuery('');
                        pushToast({ title: '历史记录已全部删除', tone: 'info' });
                      });
                    }}
                    className="rounded-full border border-white/[0.12] px-3 py-1.5 text-[12px] text-[rgb(var(--lg-fg-rgb)/0.6)] transition-colors duration-300 hover:bg-white/[0.1] hover:text-[rgb(var(--lg-fg-rgb))]"
                  >
                    清空全部历史
                  </button>
                )}
              </Section>

              <Section
                title={tr('spaceIO.title')}
                group="data"
                hidden={activeGroup !== 'data'}
                hint={tr('spaceIO.hint')}
              >
                <SpaceIOSettings />
              </Section>

              <Section title={tr('w5.sectionLocal')} group="search" hidden={activeGroup !== 'search'} hint={tr('w5.sectionLocalHint')}>
                <LocalSearchW5Panel />
              </Section>

              <Section title={tr('w5.sectionByok')} group="search" hidden={activeGroup !== 'search'} hint={tr('w5.sectionByokHint')}>
                <ByokW5Panel />
              </Section>

              <Section title={tr('w5.sectionData')} group="data" hidden={activeGroup !== 'data'} hint={tr('w5.sectionDataHint')}>
                <DataW5Panel />
              </Section>

              <Section title={tr('w5.sectionCard')} group="cards" hidden={activeGroup !== 'cards'} hint={tr('w5.sectionCardHint')}>
                <CardPlatformW5Panel />
              </Section>

              <Section
                title="卡片与布局"
                group="cards"
                hidden={activeGroup !== 'cards'}
                hint="显隐、单卡文字颜色，以及天气城市、DeepSeek Key、B 站收藏夹、快捷启动这些单卡设置，都收进了「编辑卡片」。进入后点一张卡选中，底部会出现「更多详细设置」。"
              >
                <Row label="编辑卡片" hint="拖动卡片移动、拖边角改大小；点一下卡片会选中，再点底部的「更多详细设置」改这张卡自己的内容与外形">
                  <button
                    type="button"
                    aria-pressed={editMode}
                    onClick={() => {
                      const next = !editMode;
                      setEditMode(next);
                      pushToast({
                        title: next ? '编辑卡片已开启' : '编辑卡片已结束',
                        detail: next ? '点卡片选中，底部可进「更多详细设置」' : '卡片已锁定，不会误拖',
                        tone: 'info',
                      });
                      if (next) openSettings(false);
                    }}
                    className={cx(
                      'rounded-full border px-3 py-1.5 text-[11.5px] transition-colors duration-300',
                      editMode
                        ? 'border-[#E4B863]/[0.5] bg-[#E4B863]/[0.2] text-[#F3DCA8]'
                        : 'border-white/[0.14] bg-white/[0.08] text-[rgb(var(--lg-fg-rgb)/0.8)] hover:bg-white/[0.14]',
                    )}
                  >
                    {editMode ? '正在编辑 · 点此结束' : '开始编辑卡片'}
                  </button>
                </Row>
                <Row label={tr('onboarding.replay')} hint={tr('onboarding.finishHint')}>
                  <button
                    type="button"
                    data-onboarding-replay="true"
                    onClick={reopenWelcome}
                    className="rounded-full border border-[#E4B863]/[0.45] bg-[#E4B863]/[0.16] px-3 py-1.5 text-[11.5px] text-[#F3DCA8] transition-colors duration-300 hover:bg-[#E4B863]/[0.26]"
                  >
                    {tr('onboarding.replay')}
                  </button>
                </Row>
                <Row label={tr('ui.autoFit')} hint={tr('ui.autoFitHint')}>
                  <Toggle
                    checked={autoFit}
                    onChange={(value) => setUiPreferences({ autoFit: value })}
                    label={tr('ui.autoFit')}
                  />
                </Row>
                <div className="flex flex-wrap gap-2">
                  {[
                    { tab: 'visibility', label: '管理卡片显隐' },
                    { tab: 'color', label: '调整单卡文字色' },
                  ].map((entry) => (
                    <button
                      key={entry.tab}
                      type="button"
                      onClick={() => {
                        setEditMode(true);
                        openSettings(false);
                        window.setTimeout(() => {
                          window.dispatchEvent(new CustomEvent('lg:edit-tab', { detail: entry.tab }));
                        }, 80);
                      }}
                      className="rounded-full border border-white/[0.12] bg-white/[0.05] px-2.5 py-1 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.7)] transition-colors duration-300 hover:bg-white/[0.11] hover:text-[rgb(var(--lg-fg-rgb))]"
                    >
                      {entry.label}
                    </button>
                  ))}
                </div>
                <Row
                  label="卡片边框"
                  hint={
                    effects.cardFrame === 'bare'
                      ? '当前无容器：没有玻璃、边框和阴影，文字直接叠在背景上'
                      : '当前液态玻璃容器；关掉后卡片只剩内容，适合本来就干净的壁纸'
                  }
                >
                  <Toggle
                    checked={effects.cardFrame === 'glass'}
                    onChange={(value) => setEffects({ cardFrame: value ? 'glass' : 'bare' })}
                    label="卡片玻璃容器"
                  />
                </Row>
                <Row label="允许复制卡片" hint="常态和鼠标悬停都不显示复制键；打开后进入「编辑卡片」，卡片底部才会出现一枚复制按钮">
                  <Toggle
                    checked={cardTools.duplicate}
                    onChange={(value) => setCardTools({ duplicate: value })}
                    label="允许复制卡片"
                  />
                </Row>
                {(() => {
                  const copies = Object.keys(widgets).filter(isDuplicateWidget);
                  if (copies.length === 0) return null;
                  return (
                    <div className="rounded-2xl border border-white/[0.1] bg-white/[0.05] p-2.5">
                      <p className="text-[11px] text-[rgb(var(--lg-fg-rgb)/0.55)]">复制出来的卡片</p>
                      <ul className="mt-1.5 space-y-1.5">
                        {copies.map((id) => {
                          const meta = findWidget(widgetKind(id));
                          return (
                            <li key={id} className="flex items-center gap-2 text-[12px] text-[rgb(var(--lg-fg-rgb)/0.85)]">
                              <span className="min-w-0 flex-1 truncate">
                                {meta?.label ?? widgetKind(id)} · 副本
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  void ask({
                                    title: `删除「${meta?.label ?? widgetKind(id)}」副本？`,
                                    description: '只会移除这张复制卡片和它的专属设置，原卡不受影响；删除后可以用撤销找回。',
                                    confirmLabel: '删除副本',
                                    tone: 'danger',
                                  }).then((confirmed) => {
                                    if (!confirmed) return;
                                    removeWidgetInstance(id);
                                    pushToast({ title: '已删除这张副本', detail: '按 Ctrl+Z 可以撤销', tone: 'info' });
                                  });
                                }}
                                aria-label={`删除${meta?.label ?? ''}副本`}
                                className="rounded-full border border-white/[0.12] px-2 py-0.5 text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.6)] transition-colors duration-300 hover:bg-white/[0.1] hover:text-[rgb(var(--lg-fg-rgb))]"
                              >
                                删除
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })()}
                <button
                  type="button"
                  data-open-card-library="true"
                  onClick={() => setLibraryOpen(true)}
                  className="w-full rounded-full border border-[#E4B863]/[0.4] bg-[#E4B863]/[0.14] px-3 py-2 text-[12px] text-[#F3DCA8] transition-colors duration-300 hover:bg-[#E4B863]/[0.24]"
                >
                  {tr('library.open')}
                </button>
                <p className="text-[10px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.42)]">
                  {tr('library.subtitle', { page: activePage + 1 })}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    void ask({
                      title: '重置布局？',
                      description:
                        '所有卡片会回到默认位置和尺寸，隐藏的组件会重新显示，复制出来的卡片会被清除。重置后可以用撤销恢复。',
                      confirmLabel: '重置布局',
                      tone: 'danger',
                    }).then((confirmed) => {
                      if (!confirmed) return;
                      resetLayout();
                      pushToast({ title: '布局已重置', detail: '如果不小心点了，按 Ctrl+Z 可以撤销', tone: 'info' });
                    });
                  }}
                  className="rounded-full border border-white/[0.12] px-3 py-1.5 text-[12px] text-[rgb(var(--lg-fg-rgb)/0.6)] transition-colors duration-300 hover:bg-white/[0.1] hover:text-[rgb(var(--lg-fg-rgb))]"
                >
                  重置布局
                </button>
              </Section>

              <Section title={tr('space.title')} group="cards" hidden={activeGroup !== 'cards'} hint={tr('space.hint')}>
                <SpaceSettings />
              </Section>

              <Section title={tr('recipe.title')} group="cards" hidden={activeGroup !== 'cards'} hint={tr('recipe.hint')}>
                <RecipeSettings />
              </Section>

              <Section title={tr('carousel.title')} group="cards" hidden={activeGroup !== 'cards'} hint={tr('carousel.hint')}>
                <CarouselSettingsPanel />
              </Section>

              <Section
                title="提醒"
                group="reminders"
                hidden={activeGroup !== 'reminders'}
                hint="到点只在页面浮出一张 420px 宽的提醒卡，不压暗全屏。可以设每天、工作日，或只提醒一次；工作日会自动跳过法定节假日，并把调休补班的周末算进来。"
              >
                {reminders.length === 0 && (
                  <p className="text-[11.5px] text-[rgb(var(--lg-fg-rgb)/0.55)]">还没有提醒。加一条，比如「11:50 起来走两步」。</p>
                )}
                <ul className="space-y-2">
                  {reminders.map((item) => (
                    <li key={item.id} className="rounded-2xl border border-white/[0.1] bg-white/[0.05] p-2.5">
                      <div className="flex items-center gap-2">
                        <input
                          type="time"
                          value={item.time}
                          onChange={(event) => updateReminder(item.id, { time: clampTime(event.target.value) })}
                          aria-label={`${item.label} 提醒时间`}
                          className="tnum h-7 w-[76px] shrink-0 rounded-lg border border-white/[0.14] bg-[#0B1322]/[0.6] px-1 text-[11.5px] text-[rgb(var(--lg-fg-rgb)/0.9)] focus:border-white/[0.3] focus:outline-none"
                        />
                        <input
                          value={item.label}
                          onChange={(event) => updateReminder(item.id, { label: event.target.value.slice(0, 28) })}
                          aria-label="提醒文案"
                          className="h-7 min-w-0 flex-1 rounded-lg border border-white/[0.12] bg-white/[0.07] px-2 text-[11.5px] text-[rgb(var(--lg-fg-rgb))] focus:border-white/[0.3] focus:outline-none"
                        />
                        <Toggle
                          checked={item.enabled}
                          onChange={(value) => updateReminder(item.id, { enabled: value })}
                          label={`启用提醒 ${item.label}`}
                        />
                        <button
                          type="button"
                          onClick={() => {
                          void ask({
                            title: `删除提醒「${item.label || '未命名'}」？`,
                            description: '删除后不会再在设定时间提醒，也不能通过撤销找回。',
                            confirmLabel: '删除提醒',
                            tone: 'danger',
                          }).then((confirmed) => {
                            if (confirmed) removeReminder(item.id);
                          });
                        }}
                          aria-label={`删除提醒 ${item.label}`}
                          className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.35)] hover:bg-white/[0.1] hover:text-[#FFB4A8]"
                        >
                          ×
                        </button>
                      </div>
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <GlassSelect
                          value={item.days}
                          options={[
                            { value: 'daily', label: '每天' },
                            { value: 'workday', label: '工作日', hint: '跳过法定假日，含调休补班' },
                            { value: 'once', label: '只一次' },
                          ]}
                          onChange={(next) => updateReminder(item.id, { days: next })}
                          label={`${item.label} 重复方式`}
                          caption="重复"
                        />
                        {item.days === 'once' && (
                          <input
                            type="date"
                            value={item.date ?? new Date().toISOString().slice(0, 10)}
                            onChange={(event) => updateReminder(item.id, { date: event.target.value })}
                            aria-label={`${item.label} 提醒日期`}
                            className="h-6 rounded-md border border-white/[0.12] bg-[#0B1322]/[0.6] px-1 text-[10px] text-[rgb(var(--lg-fg-rgb)/0.7)] focus:outline-none"
                          />
                        )}
                        <span className="ml-auto text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.35)]">
                          {item.enabled ? (item.lastFired ? `今天已提醒 · ${item.lastFired}` : '等待中') : '已关闭'}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="rounded-2xl border border-white/[0.1] bg-white/[0.04] p-2.5">
                  <p className="text-[11px] text-[rgb(var(--lg-fg-rgb)/0.55)]">新增提醒</p>
                  <div className="mt-2 flex items-center gap-1.5">
                    <input
                      type="time"
                      value={reminderTime}
                      onChange={(event) => setReminderTime(clampTime(event.target.value))}
                      aria-label="新提醒时间"
                      className="tnum h-7 w-[76px] shrink-0 rounded-lg border border-white/[0.14] bg-[#0B1322]/[0.6] px-1 text-[11.5px] text-[rgb(var(--lg-fg-rgb)/0.9)] focus:outline-none"
                    />
                    <input
                      value={reminderLabel}
                      onChange={(event) => setReminderLabel(event.target.value.slice(0, 28))}
                      onKeyDown={(event) => {
                        if (event.key !== 'Enter') return;
                        const okAdd = addReminder({ label: reminderLabel, time: reminderTime, days: reminderDays, date: reminderDate, enabled: true, tone: 'gold' });
                        if (okAdd) {
                          setReminderLabel('');
                          pushToast({ title: '提醒已添加', tone: 'ok' });
                        } else {
                          pushToast({ title: `最多 ${REMINDER_LIMIT} 条提醒，或文案为空`, tone: 'info' });
                        }
                      }}
                      placeholder="提醒我起来走两步"
                      aria-label="新提醒文案"
                      className="h-7 min-w-0 flex-1 rounded-lg border border-white/[0.12] bg-white/[0.07] px-2 text-[11.5px] text-[rgb(var(--lg-fg-rgb))] placeholder:text-[rgb(var(--lg-fg-rgb)/0.4)] focus:border-white/[0.3] focus:outline-none"
                    />
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <GlassSelect
                      value={reminderDays}
                      options={[
                        { value: 'daily', label: '每天' },
                        { value: 'workday', label: '工作日', hint: '自动跳过法定假日与调休' },
                        { value: 'once', label: '只一次' },
                      ]}
                      onChange={setReminderDays}
                      label="新提醒重复方式"
                      caption="重复"
                    />
                    {reminderDays === 'once' && (
                      <input
                        type="date"
                        value={reminderDate}
                        onChange={(event) => setReminderDate(event.target.value)}
                        aria-label="新提醒日期"
                        className="h-7 rounded-lg border border-white/[0.12] bg-[#0B1322]/[0.6] px-1.5 text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.7)] focus:outline-none"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const okAdd = addReminder({
                          label: reminderLabel || '该歇一会儿了',
                          time: reminderTime,
                          days: reminderDays,
                          date: reminderDate,
                          enabled: true,
                          tone: 'gold',
                        });
                        if (okAdd) {
                          setReminderLabel('');
                          pushToast({ title: '提醒已添加', tone: 'ok' });
                        } else {
                          pushToast({ title: `最多 ${REMINDER_LIMIT} 条提醒`, tone: 'info' });
                        }
                      }}
                      className="ml-auto rounded-full border border-[#E4B863]/[0.4] bg-[#E4B863]/[0.16] px-3 py-1 text-[10.5px] text-[#F3DCA8] transition-colors duration-300 hover:bg-[#E4B863]/[0.26]"
                    >
                      添加提醒
                    </button>
                  </div>
                  <p className="mt-1.5 text-[9.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.35)]">
                    11:50 的「午饭前提醒」已经预置好，打开开关即可；提醒只在打开新标签页时出现。
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5 border-t border-white/[0.08] pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        openSettings(false);
                        window.setTimeout(() => window.dispatchEvent(new Event('lg:reminder-preview')), 120);
                      }}
                      className="rounded-full border border-white/[0.14] bg-white/[0.05] px-2.5 py-1 text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.7)] transition-colors duration-300 hover:bg-white/[0.11]"
                    >
                      预览提醒效果
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        openSettings(false);
                        window.setTimeout(() => window.dispatchEvent(new Event('lg:celebrate-preview')), 120);
                      }}
                      className="rounded-full border border-white/[0.14] bg-white/[0.05] px-2.5 py-1 text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.7)] transition-colors duration-300 hover:bg-white/[0.11]"
                    >
                      预览专注完成
                    </button>
                  </div>
                </div>
              </Section>

              <Section title={tr('zen.title')} group="reminders" hidden={activeGroup !== 'reminders'} hint={tr('zen.sectionHint')}>
                <ZenSettings />
              </Section>

              <Section title="交互效果" group="appearance" hidden={activeGroup !== 'appearance'} hint="倾斜与边缘反光都以鼠标位置为输入；关掉后回到纯平面玻璃。">
                <Row label="朝向跟随鼠标" hint="卡片朝光标方向轻微倾斜，移开自动回正">
                  <Toggle checked={effects.tilt} onChange={(value) => setEffects({ tilt: value })} label="朝向跟随鼠标" />
                </Row>
                <Slider
                  label="倾斜强度"
                  value={effects.tiltStrength}
                  min={10}
                  max={100}
                  step={5}
                  onChange={(value) => setEffects({ tiltStrength: value })}
                  format={(value) => `${(value / 10).toFixed(0)}°`}
                  disabled={!effects.tilt}
                />
                <Row label="鼠标光源边缘反光" hint="光标经过时，只点亮朝向光标的那一段 1px 边框">
                  <Toggle
                    checked={effects.edgeLight}
                    onChange={(value) => setEffects({ edgeLight: value })}
                    label="鼠标光源边缘反光"
                  />
                </Row>
              </Section>

              <Section title="动效与无障碍" group="appearance" hidden={activeGroup !== 'appearance'} hint="减弱动效会保留状态反馈，但去掉装饰性位移与循环动画；速度只改变手感，不改变动效路径。">
                <Row label="减弱动效">
                  <Toggle
                    checked={motionPref === 'reduced'}
                    onChange={(value) => setMotion(value ? 'reduced' : 'system')}
                    label="减弱动效"
                  />
                </Row>
                <div>
                  <p className="text-[12.5px] text-[rgb(var(--lg-fg-rgb)/0.85)]">动画速度</p>
                  <div className="mt-2 grid grid-cols-3 gap-1 rounded-full border border-white/[0.12] bg-white/[0.05] p-0.5">
                    {speedOptions.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setMotionSpeed(option.id)}
                        aria-pressed={motionSpeed === option.id}
                        title={option.hint}
                        className={cx(
                          'rounded-full px-2 py-1.5 text-[11.5px] transition-colors duration-300',
                          motionSpeed === option.id ? 'bg-white/[0.18] text-[rgb(var(--lg-fg-rgb))]' : 'text-[rgb(var(--lg-fg-rgb)/0.55)] hover:text-[rgb(var(--lg-fg-rgb)/0.8)]',
                        )}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1.5 text-[10px] text-[rgb(var(--lg-fg-rgb)/0.45)]">
                    {speedOptions.find((option) => option.id === motionSpeed)?.hint}
                  </p>
                </div>
              </Section>

              <Section title={tr('locale.sectionTitle')} group="appearance" hidden={activeGroup !== 'appearance'} hint={tr('locale.sectionHint')}>
                <div>
                  <p className="text-[12.5px] text-[rgb(var(--lg-fg-rgb)/0.85)]">{tr('locale.label')}</p>
                  <div className="mt-2 grid grid-cols-3 gap-1 rounded-full border border-white/[0.12] bg-white/[0.05] p-0.5" role="group" aria-label={tr('locale.label')}>
                    {LOCALE_LABEL_KEYS.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setLocale(option.id)}
                        aria-pressed={localePref === option.id}
                        data-locale-option={option.id}
                        className={cx(
                          'rounded-full px-2 py-1.5 text-[11.5px] transition-colors duration-300',
                          localePref === option.id ? 'bg-white/[0.18] text-[rgb(var(--lg-fg-rgb))]' : 'text-[rgb(var(--lg-fg-rgb)/0.55)] hover:text-[rgb(var(--lg-fg-rgb)/0.8)]',
                        )}
                      >
                        {tr(option.key)}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1.5 text-[10px] text-[rgb(var(--lg-fg-rgb)/0.5)]" data-locale-active={resolveLocale(localePref)}>
                    {tr('locale.current', {
                      locale: resolveLocale(localePref) === 'zh-CN' ? '简体中文 (zh-CN)' : 'English (en-US)',
                    })}
                  </p>
                </div>
                <div data-compat-report="true">
                  <p className="text-[12.5px] text-[rgb(var(--lg-fg-rgb)/0.85)]">{tr('compat.title')}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {capabilities.map((cap) => (
                      <span
                        key={cap.id}
                        data-compat={cap.id}
                        data-compat-ok={cap.ok ? 'true' : 'false'}
                        title={cap.detail}
                        className={cx(
                          'rounded-full border px-2 py-0.5 text-[10.5px]',
                          cap.ok
                            ? 'border-emerald-300/[0.28] bg-emerald-300/[0.1] text-emerald-100/85'
                            : 'border-rose-300/[0.3] bg-rose-300/[0.1] text-rose-100/85',
                        )}
                      >
                        {tr(COMPAT_LABEL_KEYS[cap.id])} · {cap.ok ? tr('compat.ok') : tr('compat.missing')}
                      </span>
                    ))}
                  </div>
                  <p className="mt-1.5 text-[10px] text-[rgb(var(--lg-fg-rgb)/0.45)]">
                    Chromium {browserMajor ? `${browserMajor} · ` : ''}120+ · Chrome / Edge 桌面版（Windows / macOS / Linux）
                  </p>
                </div>
              </Section>

              <Section title={tr('privacy.title')} group="privacy" hidden={activeGroup !== 'privacy'} hint={tr('privacy.hint')}>
                <PrivacySummary />
                <div data-sampling-section="true">
                  <p className="text-[12.5px] text-[rgb(var(--lg-fg-rgb)/0.85)]">{tr('sampling.title')}</p>
                  <div className="mt-2">
                    <SamplingSettings />
                  </div>
                </div>
                <div>
                  <p className="text-[12.5px] text-[rgb(var(--lg-fg-rgb)/0.85)]">{tr('privacy.optional')}</p>
                  <div className="mt-2">
                    <OptionalPermissionList />
                  </div>
                </div>
                <button
                  type="button"
                  aria-expanded={fullPermsOpen}
                  onClick={() => setFullPermsOpen((value) => !value)}
                  className="w-full rounded-full border border-white/[0.14] bg-white/[0.06] px-3 py-2 text-[11.5px] text-[rgb(var(--lg-fg-rgb)/0.78)] transition-colors duration-300 hover:bg-white/[0.12] hover:text-[rgb(var(--lg-fg-rgb))]"
                >
                  {fullPermsOpen ? tr('privacy.hideList') : tr('privacy.fullList')}
                </button>
                <FullPermissionList open={fullPermsOpen} />
                <div className="border-t border-white/[0.08] pt-3.5" data-settings-about="true">
                  <UpdateChecker />
                </div>
              </Section>
              </div>
            </div>
            {libraryOpen && (() => {
              const CATEGORY_OF: Record<string, typeof libraryCategory> = {
                clock: 'time', worldclock: 'time', calendar: 'time', countdown: 'time', anniversary: 'time', sun: 'time', moon: 'time',
                todo: 'focus', focus: 'focus', progress: 'focus', habit: 'focus', breathe: 'focus', notes: 'focus',
                weather: 'life', water: 'life', mood: 'life', quote: 'life', word: 'life', ambient: 'life',
                calc: 'tools', password: 'tools', quicklaunch: 'tools', folder: 'tools', action: 'tools', downloads: 'tools', frame: 'tools',
                deepseek: 'content', bilibili: 'content', music: 'content', top_sites: 'content',
                bookmarks: 'connect', recent_tabs: 'connect',
              };
              const categories: Array<{ id: typeof libraryCategory; key: MessageKey }> = [
                { id: 'all', key: 'library.cat.all' },
                { id: 'time', key: 'library.cat.time' },
                { id: 'focus', key: 'library.cat.focus' },
                { id: 'life', key: 'library.cat.life' },
                { id: 'tools', key: 'library.cat.tools' },
                { id: 'content', key: 'library.cat.content' },
                { id: 'connect', key: 'library.cat.connect' },
              ];
              const q = libraryQuery.trim().toLowerCase();
              const list = WIDGETS.filter((meta) => {
                const cat = CATEGORY_OF[meta.id] ?? 'tools';
                if (libraryCategory !== 'all' && cat !== libraryCategory) return false;
                if (!q) return true;
                return meta.label.toLowerCase().includes(q) || meta.id.toLowerCase().includes(q);
              });
              return (
                <div className="lg-backdrop-in fixed inset-0 z-[85] flex items-center justify-center bg-black/50 p-4" data-card-library="true">
                  <div role="dialog" aria-modal="true" aria-label={tr('library.title')} className="lg-pop-in glass lg-panel flex max-h-[82vh] w-[min(680px,94vw)] flex-col overflow-hidden rounded-3xl p-4">
                    <div className="flex shrink-0 items-center justify-between gap-2">
                      <div>
                        <h3 className="text-[14px] font-semibold text-[rgb(var(--lg-fg-rgb))]">{tr('library.title')}</h3>
                        <p className="mt-0.5 text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.55)]">{tr('library.currentPage', { page: activePage + 1 })}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setLibraryOpen(false)}
                        aria-label={tr('library.close')}
                        className="grid h-8 w-8 place-items-center rounded-full border border-white/[0.12] bg-white/[0.08] text-[13px] text-[rgb(var(--lg-fg-rgb)/0.75)] hover:bg-white/[0.16]"
                      >
                        ×
                      </button>
                    </div>
                    <div className="mt-3 flex shrink-0 flex-wrap items-center gap-2">
                      <input
                        value={libraryQuery}
                        onChange={(event) => setLibraryQuery(event.target.value)}
                        placeholder={tr('library.search')}
                        aria-label={tr('library.search')}
                        className="h-8 min-w-[140px] flex-1 rounded-full border border-white/[0.12] bg-white/[0.07] px-3 text-[12px] text-[rgb(var(--lg-fg-rgb))] placeholder:text-[rgb(var(--lg-fg-rgb)/0.45)] focus:outline-none"
                      />
                      <div className="flex flex-wrap gap-1" role="group" aria-label={tr('library.category')}>
                        {categories.map((cat) => (
                          <button
                            key={cat.id}
                            type="button"
                            data-library-cat={cat.id}
                            aria-pressed={libraryCategory === cat.id}
                            onClick={() => setLibraryCategory(cat.id)}
                            className={cx(
                              'rounded-full px-2.5 py-1 text-[10.5px] transition-colors duration-200',
                              libraryCategory === cat.id
                                ? 'bg-[#E4B863]/[0.22] text-[#F3DCA8]'
                                : 'bg-white/[0.06] text-[rgb(var(--lg-fg-rgb)/0.6)] hover:bg-white/[0.12]',
                            )}
                          >
                            {tr(cat.key)}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="mt-3 grid min-h-0 flex-1 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
                      {list.map((meta) => {
                        const on = widgets[meta.id]?.enabled ?? meta.defaultEnabled !== false;
                        return (
                          <div key={meta.id} data-library-card={meta.id} className="flex flex-col rounded-2xl border border-white/[0.1] bg-white/[0.05] p-2.5">
                            <p className="truncate text-[12px] text-[rgb(var(--lg-fg-rgb)/0.88)]">{meta.label}</p>
                            <p className="mt-0.5 text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.45)]">{meta.defaultW}×{meta.defaultH} · {meta.id}</p>
                            <button
                              type="button"
                              disabled={on}
                              onClick={() => {
                                const result = toggleWidget(meta.id, { page: activePage, x: 0.5, y: 0.5, w: meta.defaultW, h: meta.defaultH });
                                if (result.enabled) {
                                  pushToast({ title: tr('library.added', { label: meta.label, page: activePage + 1 }), tone: 'ok' });
                                }
                              }}
                              className="mt-2 rounded-full border border-[#E4B863]/[0.35] bg-[#E4B863]/[0.12] px-2 py-1 text-[10.5px] text-[#F3DCA8] transition-colors hover:bg-[#E4B863]/[0.22] disabled:cursor-default disabled:border-white/[0.1] disabled:bg-white/[0.04] disabled:text-[rgb(var(--lg-fg-rgb)/0.4)]"
                            >
                              {on ? tr('library.onDesktop') : tr('library.addToPage', { page: activePage + 1 })}
                            </button>
                          </div>
                        );
                      })}
                      {list.length === 0 && (
                        <p className="col-span-full py-8 text-center text-[12px] text-[rgb(var(--lg-fg-rgb)/0.5)]">{tr('library.empty')}</p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}
            {confirmDialog}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}


