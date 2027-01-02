import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { storageGet, storageRemove, zustandStorage } from '../lib/storage';
import { hostOf, normalizeUrl } from '../lib/format';
import { normalizeHex } from '../lib/color';
import { deleteBackgroundVideo } from '../lib/videoStore';
import { resolveBackground, type Schedule, type WallpaperAsset } from '../lib/wallpaper';
import type { CustomEngineInput } from '../lib/searchEngines';
import {
  CUSTOM_ENGINE_LIMIT,
  hasKnownEngine,
  sanitizeCustomEngine,
  sanitizeCustomEngines,
} from '../lib/searchEngines';
import { BYOK_DEFAULT_ENDPOINT, validateByokEndpoint } from '../lib/byok';
import { DEFAULT_DEEPSEEK_BASE_URL, normalizeDeepSeekBaseUrl } from '../lib/deepseek';
import { isDuplicateWidget, nextInstanceId, widgetKind } from '../lib/widgets';
import type { SpaceExport } from '../lib/spaceIO';
import { presetById } from '../lib/backgroundPresets';

/** Toast 自动关闭定时器：合并同错误时重置倒计时，手动关闭时清理 */
const toastTimers = new Map<string, number>();

export type WidgetId =
  | 'clock'
  | 'weather'
  | 'deepseek'
  | 'quicklaunch'
  | 'notes'
  | 'bilibili'
  | 'downloads'
  | 'todo'
  | 'calendar'
  | 'focus'
  | 'worldclock'
  | 'countdown'
  | 'progress'
  | 'breathe'
  | 'habit'
  | 'quote'
  | 'moon'
  | 'sun'
  | 'water'
  | 'mood'
  | 'word'
  | 'anniversary'
  | 'calc'
  | 'password'
  | 'ambient'
  | 'frame'
  | 'folder'
  | 'action'
  | 'topsites'
  | 'bookmarks'
  | 'recent'
  | 'music';

export type NoteKind = 'note' | 'task';

export type MotionSpeed = 'slow' | 'normal' | 'fast';
export type BackgroundMode = 'mesh' | 'image' | 'video';
export type WallpaperPhase = 'day' | 'night';
export type SpaceId = 'work' | 'study' | 'night';
export type ThemeId = 'default' | 'gold-noir' | 'paper' | 'graphite' | 'frost';
export type LayoutMode = 'desktop' | 'narrow';

export interface LayoutSnapshot {
  widgets: WidgetPrefs;
  pages: Record<string, number>;
  activePage: number;
}

export interface SpaceBackground {
  mode: BackgroundMode;
  imageId: string | null;
  videoId: string | null;
  luminance: number;
  videoName: string | null;
  videoPoster: string | null;
  videoLuminance: number;
  dim: number;
  grain: number;
  autoAdapt: boolean;
  blurOverride: number | null;
}

export interface SpaceData extends LayoutSnapshot {
  accent: string;
  bg: SpaceBackground;
  layouts: Partial<Record<LayoutMode, LayoutSnapshot>>;
}

export interface CarouselSettings {
  enabled: boolean;
  order: 'seq' | 'random';
  intervalMin: 5 | 15 | 30 | 60;
}

export interface WidgetPref {
  enabled: boolean;
  /** 相对画布的中心坐标，0–1，随窗口尺寸缩放 */
  x: number;
  y: number;
  /** 用户手动调整后的像素尺寸；缺省用组件注册表里的默认值 */
  w?: number;
  h?: number;
  /** W3 span 模型：跨 2/3/4/6 列；缺省时首次 reflow 用 spanForSize 从像素反推 */
  span?: number;
  /** W3：手动拖拽缩放过（含极限紧凑）；resize reflow 不覆盖，手动路径与自动路径互不污染 */
  manualSize?: boolean;
}

/** 内置 + 自定义卡片的布局表；自定义 id 也在同一张表里 */
export type WidgetPrefs = Record<string, WidgetPref>;

/**
 * 单张卡片自己的设置，按实例 id 存。
 * 外形项（圆角 / 玻璃浓度 / 边框）对所有卡片生效；内容项只给需要的那几张卡读。
 */
export interface CardOptions {
  /** 卡片圆角，px；不填跟随主题 */
  radius?: number;
  /** 玻璃底色浓度倍率，0.35–1.6；1 为主题默认 */
  glass?: number;
  /** 是否保留 1px 玻璃边框 */
  border?: boolean;
  /** 时钟：24 小时制 */
  clock24?: boolean;
  /** 时钟：显示秒标 */
  clockSeconds?: boolean;
  /** 日历：每周从周一还是周日开始 */
  weekStart?: 'mon' | 'sun';
}

export type CardOptionsMap = Record<string, CardOptions>;

export interface QuickFolder {
  id: string;
  title: string;
}

export interface QuickItem {
  id: string;
  title: string;
  url: string;
  /** 随包 SVG 的相对路径；缺省时由域名映射补上 */
  icon?: string;
  /** 彩色图标（抓取的 favicon / 上传图 / SVG）按原样显示，不再当遮罩染成单色 */
  iconColor?: boolean;
  /** 所属文件夹；缺省是未分组的散装入口 */
  folder?: string;
  /** url=网页；file/dir=本地文件或文件夹（句柄存在 IndexedDB） */
  kind?: 'url' | 'file' | 'dir';
  /** 本地条目在 IndexedDB 里的键 */
  localKey?: string;
}

export interface Note {
  id: string;
  text: string;
  updatedAt: number;
  /** note=随手记；task=可以打勾的一条任务 */
  kind: NoteKind;
  done?: boolean;
}

export interface CountdownItem {
  id: string;
  title: string;
  /** 目标时刻（毫秒时间戳） */
  at: number;
  createdAt: number;
}

export interface HabitItem {
  id: string;
  title: string;
  /** 已打卡的日期，YYYY-MM-DD */
  days: string[];
}

export interface TodoItem {
  id: string;
  text: string;
  done: boolean;
  createdAt: number;
}

export interface Toast {
  id: string;
  title: string;
  detail?: string;
  tone: 'ok' | 'info' | 'error';
  /** 可选操作按钮（如「去看看」切页） */
  actionLabel?: string;
  action?: () => void;
  /** 相同错误在 5 秒内合并计数 */
  createdAt?: number;
  count?: number;
}

export interface AppSettings {
  bg: {
    mode: BackgroundMode;
    /** 已解析的当前图片（渲染用），由 syncBackground 从资源库里选出 */
    image: string | null;
    /** 已解析的当前视频（渲染用） */
    videoName: string | null;
    videoPoster: string | null;
    videoLuminance: number;
    /** 视频是否播放声音；浏览器允许自动播放静音视频，有声需要站点互动 */
    videoSound: boolean;
    /** 音乐卡片播放时自动静音视频壁纸，避免和音乐同时出声 */
    muteWallpaperOnMusic: boolean;
    /** 性能模式：启动时先显示静态启动图，延迟后再加载播放视频 */
    videoDeferred: boolean;
    videoDeferredDelay: number;
    /** 自定义启动图；为空时使用当前视频首帧 */
    videoDeferredImage: string | null;
    /** 背景图平均亮度 0–1，用于自动适配玻璃强度 */
    luminance: number;
    dim: number;
    grain: number;
    autoAdapt: boolean;
    blurOverride: number | null;
    /** 壁纸库：最多 3 张图、3 段视频 */
    images: WallpaperAsset[];
    videos: WallpaperAsset[];
    imageId: string | null;
    videoId: string | null;
    schedule: Schedule;
    /** W4：主色 / 上下区域亮度（图片、视频通用） */
    accent: string | null;
    topLuminance: number;
    bottomLuminance: number;
    /** W4：壁纸轮播（顺序/随机，5/15/30/60 分钟） */
    carousel: CarouselSettings;
    /** W5 M4：本地程序化预设背景 id（仅 mesh 模式生效） */
    preset?: string | null;
  };
  text: {
    /** 用户选择的字体色；默认藏青 */
    color: string;
    /** 暗底自动提亮 / 亮底自动压暗，避免字直接消失 */
    autoContrast: boolean;
  };
  /** 单张卡片的字体色覆盖：实例 id → hex；没有键就跟随全局 / 自动对比 */
  widgetText: Record<string, string>;
  /** 单张卡片自己的设置：实例 id → 外形与内容选项 */
  cardOptions: CardOptionsMap;
  widgets: WidgetPrefs;
  /** 分页：实例 id → 页码（0 起）；缺省落在第 0 页 */
  pages: Record<string, number>;
  /** 当前页（0 起） */
  activePage: number;
  /** W4：三空间与各自的背景/强调色/卡片集；桌面与窄屏布局分开保存 */
  spaceId: SpaceId;
  spaces: Record<SpaceId, SpaceData>;
  accent: string;
  layoutMode: LayoutMode;
  /** W4：主题预设与令牌覆盖（不刷新即时生效） */
  theme: ThemeId;
  themeTokens: { ink: string; inkDeep: string; accent: string; accentBright: string } | null;
  /** W4：Zen 专注视图（持久化，刷新恢复；不另存布局） */
  zen: boolean;
  search: {
    engineId: string;
    customEngines: CustomEngineInput[];
    /** 鼠标悬停胶囊即展开 */
    hoverExpand: boolean;
    /** 多站同搜：一次输入分发给多个搜索 / AI 站点 */
    multi: boolean;
    /** 多站同搜勾选的引擎 id，按选择顺序；最多 4 个 */
    multiEngineIds: string[];
    /** 点击搜索历史后自动提交；默认关（只填入输入框），多站点模式也只走默认单站点 */
    historyAutoSearch: boolean;
    /** W5 §4.2：按住说话的 Web Speech 语音输入；默认关闭 */
    voiceEnabled: boolean;
    /** W5 §4.1：BYOK 文本端点与模型（密钥默认只在 sessionStorage；导出永远剔除） */
    byokEndpoint: string;
    byokModel: string;
    byokRemember: boolean;
  };
  effects: {
    /** 小组件朝向跟随鼠标 */
    tilt: boolean;
    /** 0–100，映射到最大约 8° */
    tiltStrength: number;
    /** 光标作为光源打在卡片边缘 */
    edgeLight: boolean;
    /** 卡片材质：玻璃容器 / 完全无容器（文字直接叠在背景上） */
    cardFrame: 'glass' | 'bare';
  };
  /** 卡片工具：复制按钮默认关闭，打开后卡片右下角出现「复制一张」 */
  cardTools: {
    duplicate: boolean;
  };
  /** 编辑模式：关闭时卡片锁定，不会误拖、误缩放 */
  editMode: boolean;
  weather: {
    useGeo: boolean;
    city: string;
    lat: number | null;
    lon: number | null;
    label: string;
  };
  deepseek: {
    mode: 'live' | 'demo';
    apiKey: string;
    baseUrl: string;
  };
  bilibili: {
    view: 'popular' | 'later' | 'history' | 'fav';
    /** 收藏夹 media_id；留空则用账号里第一个收藏夹 */
    favId: string;
  };
  quick: QuickItem[];
  quickFolders: QuickFolder[];
  notes: Note[];
  todo: TodoItem[];
  countdowns: CountdownItem[];
  habits: HabitItem[];
  /** 专注计时：一轮的长度（分钟），预设 25 / 40，也可自定义 */
  focus: {
    minutes: number;
    /** 运行中的目标时间戳（持久化，刷新后继续倒数） */
    deadline?: number | null;
    running?: boolean;
    /** 暂停时保留的剩余秒数 */
    left?: number;
    rounds?: number;
    /** 上次完成的时刻；用于刷新后不重复庆祝 */
    finishedAt?: number;
  };
  motion: 'system' | 'reduced';
  /** 动效速度偏好：只影响弹簧刚度与补间时长，不改变动效路径 */
  motionSpeed: MotionSpeed;
  /** 界面语言：auto 跟随浏览器，或固定简体中文 / 英文；切换时写入 <html lang> */
  locale: 'auto' | 'zh-CN' | 'en-US';
  seenWelcome: boolean;
  /** W5 N2：三步引导完成版本；0 未完成，1 已完成/跳过；旧持久化数据自动视作已完成 */
  onboardingVersion: number;
  /** W5-0：右下浮动 Dock 与底部页码胶囊（默认隐藏）；窗口变化自动适配（默认开） */
  showDock: boolean;
  showPager: boolean;
  autoFit: boolean;
  /** W5 N8：左上角品牌图标与 LIQUIDGLASS 字标 */
  showBrand: boolean;
}

interface HistoryState {
  canUndo: boolean;
  canRedo: boolean;
  undoCount: number;
  redoCount: number;
}

interface UiState {
  settingsOpen: boolean;
  /** 编辑卡片时当前选中的卡片实例 id；退出编辑自动清空 */
  selectedCardId: string | null;
  /** W5-0 R2：多选（Shift/Ctrl 点选）集合 */
  selectedCardIds: string[];
  /** 卡片详细设置抽屉；和选中状态分开，关闭后仍保留选中 */
  cardSettingsOpen: boolean;
  dragging: string | null;
  toasts: Toast[];
  hydrated: boolean;
  history: HistoryState;
}

interface Actions {
  setBackground: (patch: Partial<AppSettings['bg']>) => void;
  clearBackground: () => void;
  /** 按资源库与昼夜计划重算渲染字段；纯派生，不改用户选择 */
  syncBackground: (at?: Date) => WallpaperPhase | null;
  addWallpaper: (kind: 'image' | 'video', asset: WallpaperAsset) => boolean;
  removeWallpaper: (kind: 'image' | 'video', id: string) => string | null;
  selectWallpaper: (kind: 'image' | 'video', id: string | null) => void;
  setSchedule: (patch: Partial<Schedule>) => void;
  setText: (patch: Partial<AppSettings['text']>) => void;
  /** 设置单卡字体色；传 null 清掉，回到全局 */
  setWidgetText: (id: string, color: string | null) => void;
  /** 合并单卡设置；patch 为 null 时清空这张卡的所有自定义 */
  setCardOptions: (id: string, patch: Partial<CardOptions> | null) => void;
  /** 编辑态点选卡片；additive 为 Shift/Ctrl 多选；传 null 取消选中 */
  selectCard: (id: string | null, additive?: boolean) => void;
  /** 打开某张卡的详细设置；不传 id 时用当前选中卡 */
  openCardSettings: (id?: string | null) => void;
  closeCardSettings: () => void;
  moveWidget: (id: string, x: number, y: number) => void;
  nudgeWidget: (id: string, dx: number, dy: number) => void;
  setWidgetSize: (id: string, w: number, h: number) => void;
  /** 一次写入多张卡的位置与尺寸（自动整理用），只触发一次持久化 */
  applyLayout: (
    entries: Array<{ id: string; x: number; y: number; w: number; h: number; span?: number; page?: number }>,
  ) => void;
  /** W3 resize 自动重排：静默写入自动卡的坐标/尺寸/页码，不进入撤销栈；手动卡不传 entry */
  applyReflow: (
    entries: Array<{ id: string; x: number; y: number; w: number; h: number; span: number; page: number }>,
    activePage?: number,
  ) => void;
  setActivePage: (page: number) => void;
  moveWidgetToPage: (id: string, page: number) => void;
  moveWidgetToSpace: (id: string, spaceId: SpaceId, page?: number) => void;
  /** W4：切换空间（保存当前空间，载入目标空间的背景/强调色/卡片集） */
  setSpace: (space: SpaceId) => void;
  setSpaceAccent: (accent: string) => void;
  setLayoutMode: (mode: LayoutMode) => void;
  setTheme: (theme: ThemeId) => void;
  setThemeTokens: (tokens: AppSettings['themeTokens']) => void;
  setZen: (zen: boolean) => void;
  toggleZen: () => void;
  setCarousel: (patch: Partial<CarouselSettings>) => void;
  /** W4：整体替换当前空间的布局（配方应用 / 导入走同一入口） */
  applySpaceSnapshot: (payload: Partial<SpaceData> & { widgets?: WidgetPrefs; pages?: Record<string, number>; activePage?: number }) => void;
  /** W4：导入单空间 JSON（不含资产/API Key），覆盖当前空间与设置 */
  importSpace: (payload: SpaceExport) => void;
  restoreDataSettings: (raw: Record<string, unknown>, mode: 'merge' | 'replace') => void;
  toggleWidget: (
    id: string,
    placement?: { page: number; x: number; y: number; w: number; h: number },
  ) => { enabled: boolean; page: number; moved: boolean };
  /** 复制一张同类型卡片，返回新实例 id；失败返回 null */
  duplicateWidget: (id: string) => string | null;
  /** 删除复制出来的卡片（原卡不能删，只能关掉） */
  removeWidgetInstance: (id: string) => void;
  setCardTools: (patch: Partial<AppSettings['cardTools']>) => void;
  /** W5-0：界面开关（Dock / 页码 / 自动适配） */
  setUiPreferences: (patch: Partial<Pick<AppSettings, 'showDock' | 'showPager' | 'autoFit' | 'showBrand'>>) => void;
  /** W5-0：对齐当前页卡片（只改坐标，不改尺寸，进 30 步历史栈） */
  alignWidgets: (ids: string[], mode: 'left' | 'right' | 'top' | 'bottom' | 'centerH' | 'centerV' | 'grid', canvas: { w: number; h: number }) => void;
  resetLayout: () => void;
  /** W5 N2：引导里的起始布局（极简/Study/Developer）；与重置默认共用同一份极简配置 */
  applyStarterLayout: (kind: 'minimal' | 'study' | 'developer') => void;
  setEditMode: (value: boolean) => void;
  setEngine: (id: string) => void;
  addCustomEngine: (input: CustomEngineInput) => void;
  removeCustomEngine: (id: string) => void;
  setSearch: (patch: Partial<AppSettings['search']>) => void;
  setEffects: (patch: Partial<AppSettings['effects']>) => void;
  setWeather: (patch: Partial<AppSettings['weather']>) => void;
  setDeepSeek: (patch: Partial<AppSettings['deepseek']>) => void;
  setBilibili: (patch: Partial<AppSettings['bilibili']>) => void;
  addQuick: (item: QuickItem) => void;
  updateQuick: (id: string, patch: Partial<Omit<QuickItem, 'id'>>) => void;
  removeQuick: (id: string) => void;
  addQuickFolder: (title: string) => string | null;
  removeQuickFolder: (id: string) => void;
  moveQuickToFolder: (itemId: string, folderId: string | null) => void;
  /** 把旧版本 / 旧键里的快捷入口并进当前列表，返回新增数量 */
  mergeLegacyQuick: () => Promise<number>;
  /** 清掉旧版本迁移留下的重复 URL */
  dedupeQuick: () => void;
  addNote: (text: string, kind?: NoteKind) => Note | null;
  updateNote: (id: string, text: string) => void;
  toggleNote: (id: string) => void;
  removeNote: (id: string) => void;
  addCountdown: (title: string, at: number) => boolean;
  updateCountdown: (id: string, patch: Partial<Omit<CountdownItem, 'id'>>) => void;
  removeCountdown: (id: string) => void;
  addHabit: (title: string) => boolean;
  toggleHabit: (id: string) => void;
  removeHabit: (id: string) => void;
  setFocus: (patch: Partial<AppSettings['focus']>) => void;
  addTodo: (text: string) => boolean;
  toggleTodo: (id: string) => void;
  removeTodo: (id: string) => void;
  clearDoneTodo: () => void;
  setMotion: (value: AppSettings['motion']) => void;
  setMotionSpeed: (value: MotionSpeed) => void;
  setLocale: (value: AppSettings['locale']) => void;
  dismissWelcome: () => void;
  reopenWelcome: () => void;
  /** 撤销上一次可记录的改动；连续滑块/拖动会合并成一步 */
  undo: () => void;
  /** 重做被撤销的改动；新的改动会清空重做栈 */
  redo: () => void;

  openSettings: (open: boolean) => void;
  setDragging: (id: string | null) => void;
  pushToast: (toast: Omit<Toast, 'id'>) => void;
  dismissToast: (id: string) => void;
  markHydrated: () => void;
}

export const NOTE_LIMIT = 60;
export const TODO_LIMIT = 40;
export const NOTE_CHARS = 240;

const DEFAULT_SCHEDULE: Schedule = {
  enabled: false,
  dayStart: 7,
  nightStart: 19,
  dayImageId: null,
  nightImageId: null,
  dayVideoId: null,
  nightVideoId: null,
};

/** W5 N9：全新安装 / 恢复默认 / 引导极简统一为「顶部搜索框 + 下方居中宽幅时间卡」；其余 31 卡默认隐藏进卡片库 */
const DEFAULT_WIDGETS: Record<WidgetId, WidgetPref> = {
  clock: { enabled: true, x: 0.5, y: 0.56, w: 560, h: 184, manualSize: true },
  weather: { enabled: false, x: 0.24, y: 0.2 },
  deepseek: { enabled: false, x: 0.12, y: 0.84 },
  countdown: { enabled: false, x: 0.7, y: 0.16 },
  todo: { enabled: false, x: 0.89, y: 0.5 },
  bilibili: { enabled: false, x: 0.32, y: 0.84 },
  notes: { enabled: false, x: 0.51, y: 0.84 },
  calendar: { enabled: false, x: 0.69, y: 0.84 },
  downloads: { enabled: false, x: 0.41, y: 0.5 },
  quicklaunch: { enabled: false, x: 0.21, y: 0.16 },
  focus: { enabled: false, x: 0.73, y: 0.5 },
  progress: { enabled: false, x: 0.88, y: 0.84 },
  breathe: { enabled: false, x: 0.56, y: 0.5 },
  habit: { enabled: false, x: 0.88, y: 0.16 },
  worldclock: { enabled: false, x: 0.94, y: 0.5 },

  // 卡片库：默认关闭。位置给一组错开的落点，用户打开后不至于完全叠在一起。
  quote: { enabled: false, x: 0.2, y: 0.3 },
  moon: { enabled: false, x: 0.38, y: 0.3 },
  sun: { enabled: false, x: 0.56, y: 0.3 },
  water: { enabled: false, x: 0.74, y: 0.3 },
  mood: { enabled: false, x: 0.88, y: 0.3 },
  word: { enabled: false, x: 0.22, y: 0.6 },
  anniversary: { enabled: false, x: 0.42, y: 0.6 },
  calc: { enabled: false, x: 0.62, y: 0.6 },
  password: { enabled: false, x: 0.8, y: 0.6 },
  ambient: { enabled: false, x: 0.16, y: 0.9 },
  frame: { enabled: false, x: 0.34, y: 0.9 },
  folder: { enabled: false, x: 0.52, y: 0.9 },
  action: { enabled: false, x: 0.72, y: 0.9 },
  topsites: { enabled: false, x: 0.12, y: 0.42 },
  bookmarks: { enabled: false, x: 0.32, y: 0.42 },
  recent: { enabled: false, x: 0.52, y: 0.42 },
  music: { enabled: false, x: 0.72, y: 0.42 },
};

const DEFAULT_SPACE_ACCENTS: Record<SpaceId, string> = {
  work: '#E4B863',
  study: '#7E9CD8',
  night: '#A78BFA',
};

const EMPTY_WIDGETS = (): WidgetPrefs =>
  Object.fromEntries(
    (Object.keys(DEFAULT_WIDGETS) as WidgetId[]).map((id) => [id, { enabled: false, x: 0.5, y: 0.5 }]),
  );

function defaultSpaceBackground(bg: AppSettings['bg']): SpaceBackground {
  return {
    mode: bg.mode,
    imageId: bg.imageId,
    videoId: bg.videoId,
    luminance: bg.luminance,
    videoName: bg.videoName,
    videoPoster: bg.videoPoster,
    videoLuminance: bg.videoLuminance,
    dim: bg.dim,
    grain: bg.grain,
    autoAdapt: bg.autoAdapt,
    blurOverride: bg.blurOverride,
  };
}

function emptySpace(id: SpaceId, bg: AppSettings['bg']): SpaceData {
  return {
    widgets: EMPTY_WIDGETS(),
    pages: {},
    activePage: 0,
    accent: DEFAULT_SPACE_ACCENTS[id],
    bg: defaultSpaceBackground(bg),
    layouts: {},
  };
}

const DEFAULT_QUICK: QuickItem[] = [];

/** 旧版本可能把快捷入口存在这些键下：迁移时逐个读取并去重 */
const LEGACY_QUICK_KEYS = [
  'lg.quick',
  'lg.quick.v1',
  'quick',
  'quickLinks',
  'quicklinks',
  'shortcuts',
  'quickLaunch',
];

export const QUICK_LIMIT = 40;

function coerceQuickList(value: unknown, tag: string): QuickItem[] {
  if (!Array.isArray(value)) return [];
  const out: QuickItem[] = [];
  value.forEach((entry, index) => {
    if (typeof entry === 'string') {
      const url = normalizeUrl(entry);
      if (url) out.push({ id: `lg-${tag}-${index}`, title: hostOf(url), url });
      return;
    }
    if (entry && typeof entry === 'object') {
      const record = entry as Record<string, unknown>;
      const rawUrl = String(record.url ?? record.href ?? record.link ?? '');
      const url = normalizeUrl(rawUrl);
      if (!url) return;
      const title = String(record.title ?? record.name ?? '').trim() || hostOf(url);
      const icon = String(record.icon ?? '').trim();
      out.push({
        id: `lg-${tag}-${index}`,
        title,
        url,
        ...(icon ? { icon } : {}),
        ...(record.iconColor === true ? { iconColor: true } : {}),
      });
    }
  });
  return out;
}

/** 快捷入口去重：本地条目按句柄键，网页忽略 www.、末尾斜杠与协议 */
function quickIdentity(item: QuickItem): string {
  if (item.kind === 'file' || item.kind === 'dir') return `local:${item.localKey ?? item.id}`;
  const raw = item.url;
  try {
    const url = new URL(raw);
    const host = url.host.toLowerCase().replace(/^www\./, '');
    const path = url.pathname.replace(/\/+$/, '') || '/';
    return `${host}${path}${url.search}`;
  } catch {
    return raw;
  }
}

function mergeQuick(base: QuickItem[], extra: QuickItem[]): QuickItem[] {
  const seen = new Set<string>();
  const merged: QuickItem[] = [];
  const append = (item: QuickItem) => {
    if (merged.length >= QUICK_LIMIT) return;
    const identity = quickIdentity(item);
    if (seen.has(identity)) return;
    seen.add(identity);
    merged.push(item);
  };
  base.forEach(append);
  for (const item of extra) {
    if (merged.length >= QUICK_LIMIT) break;
    append({ ...item, id: `q-${Date.now().toString(36)}-${merged.length}` });
  }
  return merged;
}

function dedupeQuickList(list: QuickItem[]): QuickItem[] {
  const seen = new Set<string>();
  const out: QuickItem[] = [];
  for (const item of list) {
    if (out.length >= QUICK_LIMIT) break;
    const identity = quickIdentity(item);
    if (seen.has(identity)) continue;
    seen.add(identity);
    out.push(item);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* 读档修复：本地配置被改坏、写到一半或来自未知版本时，尽量保住可用部分  */
/* ------------------------------------------------------------------ */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const UNSAFE_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const safeEntries = (value: Record<string, unknown>): Array<[string, unknown]> =>
  Object.entries(value).filter(([key]) => !UNSAFE_KEYS.has(key));

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
/** 快捷入口允许作为 <a href> 的协议；脚本协议（javascript: / data: / vbscript:）一律拒绝 */
const SAFE_LINK = /^(https?:|file:|chrome-extension:|chrome:|edge:|about:)/i;

function repairQuickList(value: unknown): QuickItem[] {
  if (!Array.isArray(value)) return DEFAULT_QUICK;
  const seen = new Set<string>();
  const out: QuickItem[] = [];
  for (const entry of value) {
    if (out.length >= QUICK_LIMIT) break;
    if (!isRecord(entry)) continue;
    const id = typeof entry.id === 'string' ? entry.id.trim() : '';
    const title = typeof entry.title === 'string' ? entry.title.trim() : '';
    if (!id || !title || seen.has(id)) continue;
    const kind = entry.kind === 'file' || entry.kind === 'dir' ? entry.kind : undefined;
    const url = typeof entry.url === 'string' ? entry.url : '';
    const localKey = typeof entry.localKey === 'string' ? entry.localKey : '';
    if (kind ? !localKey : !url) continue;
    if (!kind && !SAFE_LINK.test(url)) continue;
    seen.add(id);
    out.push({
      id,
      title: title.slice(0, 80),
      url,
      ...(kind ? { kind, localKey } : {}),
      ...(typeof entry.icon === 'string' && entry.icon ? { icon: entry.icon } : {}),
      ...(entry.iconColor === true ? { iconColor: true } : {}),
      ...(typeof entry.folder === 'string' && entry.folder ? { folder: entry.folder } : {}),
    });
  }
  return out;
}

function repairCardOptions(value: unknown): CardOptionsMap {
  const out: CardOptionsMap = {};
  if (!isRecord(value)) return out;
  safeEntries(value).forEach(([key, raw]) => {
    if (!key || UNSAFE_KEYS.has(key) || !isRecord(raw)) return;
    const next: CardOptions = {};
    if (isFiniteNumber(raw.radius)) next.radius = Math.min(32, Math.max(0, Math.round(raw.radius)));
    if (isFiniteNumber(raw.glass)) next.glass = Math.min(1.6, Math.max(0.35, Math.round(raw.glass * 100) / 100));
    if (typeof raw.border === 'boolean') next.border = raw.border;
    if (typeof raw.clock24 === 'boolean') next.clock24 = raw.clock24;
    if (typeof raw.clockSeconds === 'boolean') next.clockSeconds = raw.clockSeconds;
    if (raw.weekStart === 'mon' || raw.weekStart === 'sun') next.weekStart = raw.weekStart;
    if (Object.keys(next).length) out[key] = next;
  });
  return out;
}

function repairWidgets(value: unknown, base: WidgetPrefs): WidgetPrefs {
  const source = isRecord(value) ? value : {};
  const out: WidgetPrefs = {};
  const ids = new Set([...Object.keys(base), ...Object.keys(source)]);
  ids.forEach((id) => {
    // id 只可能是内置卡片 id 或「kind#2」形式的副本；其它脏键直接丢掉
    if (!id || id.length > 64 || !/^[a-z0-9]+(#[0-9]+)?$/i.test(id)) return;
    const fallback = base[id] ?? { enabled: false, x: 0.5, y: 0.5 };
    const pref = isRecord(source[id]) ? source[id] : isRecord(base[id]) ? base[id] : null;
    if (!pref) {
      if (id in base) out[id] = { ...fallback };
      return;
    }
    const x = isFiniteNumber(pref.x) ? Math.min(0.98, Math.max(0.02, pref.x)) : fallback.x;
    const y = isFiniteNumber(pref.y) ? Math.min(0.96, Math.max(0.04, pref.y)) : fallback.y;
    out[id] = {
      enabled: typeof pref.enabled === 'boolean' ? pref.enabled : fallback.enabled,
      x,
      y,
      ...(isFiniteNumber(pref.w) && pref.w > 0 ? { w: Math.min(4096, Math.max(64, Math.round(pref.w))) } : {}),
      ...(isFiniteNumber(pref.h) && pref.h > 0 ? { h: Math.min(3072, Math.max(48, Math.round(pref.h))) } : {}),
      ...(isFiniteNumber(pref.span) && [2, 3, 4, 6].includes(Math.round(pref.span)) ? { span: Math.round(pref.span) } : {}),
      ...(pref.manualSize === true ? { manualSize: true } : {}),
    };
  });
  return out;
}

function repairStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item): item is string => typeof item === 'string' && item.length > 0))];
}

/**
 * 把 archive 出来的配置修成 AppSettings 的形状。
 * merge 阶段每次读档都会跑一遍：损坏的字段退回默认值，合法字段原样保留。
 */
function repairAppSettings(raw: unknown, base: AppSettings): AppSettings {
  const source = isRecord(raw) ? raw : {};
  const num = (value: unknown, fallback: number, min: number, max: number): number =>
    isFiniteNumber(value) ? Math.min(max, Math.max(min, value)) : fallback;
  const bool = (value: unknown, fallback: boolean): boolean =>
    typeof value === 'boolean' ? value : fallback;
  const str = (value: unknown, fallback: string): string => (typeof value === 'string' ? value : fallback);
  const rec = (value: unknown): Record<string, unknown> => (isRecord(value) ? value : {});

  const bgRaw = rec(source.bg);
  const modes = ['mesh', 'image', 'video'] as const;
  const mode = modes.includes(bgRaw.mode as (typeof modes)[number]) ? (bgRaw.mode as AppSettings['bg']['mode']) : base.bg.mode;
  const assets = (value: unknown, fallback: AppSettings['bg']['images']): AppSettings['bg']['images'] =>
    Array.isArray(value)
      ? (value.filter(
          (item): item is AppSettings['bg']['images'][number] =>
            isRecord(item) && typeof item.id === 'string' && typeof item.name === 'string' && typeof item.thumb === 'string',
        ) as AppSettings['bg']['images'])
      : fallback;
  const scheduleRaw = rec(bgRaw.schedule);
  const schedule: Schedule = {
    enabled: bool(scheduleRaw.enabled, base.bg.schedule.enabled),
    dayStart: Math.round(num(scheduleRaw.dayStart, base.bg.schedule.dayStart, 0, 23)),
    nightStart: Math.round(num(scheduleRaw.nightStart, base.bg.schedule.nightStart, 0, 23)),
    dayImageId: typeof scheduleRaw.dayImageId === 'string' ? scheduleRaw.dayImageId : null,
    nightImageId: typeof scheduleRaw.nightImageId === 'string' ? scheduleRaw.nightImageId : null,
    dayVideoId: typeof scheduleRaw.dayVideoId === 'string' ? scheduleRaw.dayVideoId : null,
    nightVideoId: typeof scheduleRaw.nightVideoId === 'string' ? scheduleRaw.nightVideoId : null,
  };
  const carouselRaw = rec(bgRaw.carousel);
  const bg: AppSettings['bg'] = {
    ...base.bg,
    mode,
    image: typeof bgRaw.image === 'string' ? bgRaw.image : null,
    videoName: typeof bgRaw.videoName === 'string' ? bgRaw.videoName : null,
    videoPoster: typeof bgRaw.videoPoster === 'string' ? bgRaw.videoPoster : null,
    videoLuminance: num(bgRaw.videoLuminance, base.bg.videoLuminance, 0, 1),
    videoSound: bool(bgRaw.videoSound, base.bg.videoSound),
    muteWallpaperOnMusic: bool(bgRaw.muteWallpaperOnMusic, base.bg.muteWallpaperOnMusic),
    videoDeferred: bool(bgRaw.videoDeferred, base.bg.videoDeferred),
    videoDeferredDelay: Math.round(num(bgRaw.videoDeferredDelay, base.bg.videoDeferredDelay, 1, 60)),
    videoDeferredImage: typeof bgRaw.videoDeferredImage === 'string' && bgRaw.videoDeferredImage ? bgRaw.videoDeferredImage : null,
    luminance: num(bgRaw.luminance, base.bg.luminance, 0, 1),
    dim: num(bgRaw.dim, base.bg.dim, 0, 1),
    grain: num(bgRaw.grain, base.bg.grain, 0, 1),
    autoAdapt: bool(bgRaw.autoAdapt, base.bg.autoAdapt),
    blurOverride: isFiniteNumber(bgRaw.blurOverride) ? num(bgRaw.blurOverride, 6, 0, 60) : null,
    images: assets(bgRaw.images, base.bg.images),
    videos: assets(bgRaw.videos, base.bg.videos),
    imageId: typeof bgRaw.imageId === 'string' ? bgRaw.imageId : null,
    videoId: typeof bgRaw.videoId === 'string' ? bgRaw.videoId : null,
    schedule,
    accent: typeof bgRaw.accent === 'string' && HEX_COLOR.test(bgRaw.accent) ? bgRaw.accent : null,
    topLuminance: num(bgRaw.topLuminance, base.bg.topLuminance, 0, 1),
    bottomLuminance: num(bgRaw.bottomLuminance, base.bg.bottomLuminance, 0, 1),
    carousel: {
      enabled: bool(carouselRaw.enabled, base.bg.carousel.enabled),
      order: carouselRaw.order === 'random' ? 'random' : 'seq',
      intervalMin: [5, 15, 30, 60].includes(Number(carouselRaw.intervalMin))
        ? (Number(carouselRaw.intervalMin) as CarouselSettings['intervalMin'])
        : base.bg.carousel.intervalMin,
    },
    preset: typeof bgRaw.preset === 'string' && presetById(bgRaw.preset) ? bgRaw.preset : null,
  };
  // 旧存档里的线场字段已废弃，读入时清掉，避免继续写回存储
  delete (bg as unknown as Record<string, unknown>).flowImage;
  delete (bg as unknown as Record<string, unknown>).flowLuminance;

  const textRaw = rec(source.text);
  const text: AppSettings['text'] = {
    color: typeof textRaw.color === 'string' && HEX_COLOR.test(textRaw.color) ? textRaw.color : base.text.color,
    autoContrast: bool(textRaw.autoContrast, base.text.autoContrast),
  };

  const widgetText: Record<string, string> = {};
  if (isRecord(source.widgetText)) {
    safeEntries(source.widgetText).forEach(([key, value]) => {
      const id = key.slice(0, 64);
      if (id && !UNSAFE_KEYS.has(id) && typeof value === 'string' && HEX_COLOR.test(value)) widgetText[id] = value;
    });
  }

  const searchRaw = rec(source.search);
  const engines = Array.isArray(searchRaw.customEngines)
    ? sanitizeCustomEngines(searchRaw.customEngines)
    : base.search.customEngines;
  const engineIdRaw = str(searchRaw.engineId, base.search.engineId).slice(0, 64);
  const engineId = hasKnownEngine(engineIdRaw, engines) ? engineIdRaw : 'bing';
  const multiEngineIds = repairStringList(searchRaw.multiEngineIds)
    .filter((id) => hasKnownEngine(id, engines))
    .slice(0, 4);
  const fallbackMulti = base.search.multiEngineIds.filter((id) => hasKnownEngine(id, engines)).slice(0, 4);
  const byokEndpointRaw = str(searchRaw.byokEndpoint, BYOK_DEFAULT_ENDPOINT).trim().slice(0, 300);
  const search: AppSettings['search'] = {
    engineId,
    customEngines: engines,
    hoverExpand: bool(searchRaw.hoverExpand, base.search.hoverExpand),
    multi: bool(searchRaw.multi, base.search.multi),
    multiEngineIds: multiEngineIds.length ? multiEngineIds : fallbackMulti,
    historyAutoSearch: bool(searchRaw.historyAutoSearch, false),
    voiceEnabled: bool(searchRaw.voiceEnabled, false),
    byokEndpoint:
      validateByokEndpoint(byokEndpointRaw) === null ? byokEndpointRaw : BYOK_DEFAULT_ENDPOINT,
    byokModel: str(searchRaw.byokModel, 'deepseek-chat').slice(0, 80),
    byokRemember: bool(searchRaw.byokRemember, false),
  };

  const effectsRaw = rec(source.effects);
  const effects: AppSettings['effects'] = {
    tilt: bool(effectsRaw.tilt, base.effects.tilt),
    tiltStrength: num(effectsRaw.tiltStrength, base.effects.tiltStrength, 0, 100),
    edgeLight: bool(effectsRaw.edgeLight, base.effects.edgeLight),
    cardFrame: effectsRaw.cardFrame === 'bare' ? 'bare' : 'glass',
  };

  const weatherRaw = rec(source.weather);
  const weather: AppSettings['weather'] = {
    useGeo: bool(weatherRaw.useGeo, base.weather.useGeo),
    city: str(weatherRaw.city, base.weather.city).slice(0, 24),
    lat: isFiniteNumber(weatherRaw.lat) ? Math.min(90, Math.max(-90, weatherRaw.lat)) : null,
    lon: isFiniteNumber(weatherRaw.lon) ? Math.min(180, Math.max(-180, weatherRaw.lon)) : null,
    label: str(weatherRaw.label, base.weather.label).slice(0, 40),
  };

  const dsRaw = rec(source.deepseek);
  const deepseek: AppSettings['deepseek'] = {
    mode: 'live',
    apiKey: str(dsRaw.apiKey, base.deepseek.apiKey),
    baseUrl:
      normalizeDeepSeekBaseUrl(dsRaw.baseUrl) ??
      normalizeDeepSeekBaseUrl(base.deepseek.baseUrl) ??
      DEFAULT_DEEPSEEK_BASE_URL,
  };

  const biliRaw = rec(source.bilibili);
  const views = ['popular', 'later', 'history', 'fav'] as const;
  const bilibili: AppSettings['bilibili'] = {
    view: views.includes(biliRaw.view as (typeof views)[number]) ? (biliRaw.view as AppSettings['bilibili']['view']) : base.bilibili.view,
    favId: str(biliRaw.favId, base.bilibili.favId),
  };

  const quickFolders = Array.isArray(source.quickFolders)
    ? source.quickFolders
        .filter((folder): folder is QuickFolder => isRecord(folder) && typeof folder.id === 'string' && typeof folder.title === 'string')
        .slice(0, 8)
    : base.quickFolders;
  const folderIds = new Set(quickFolders.map((folder) => folder.id));
  const quick = repairQuickList(source.quick).map((item) =>
    item.folder && !folderIds.has(item.folder) ? { ...item, folder: undefined } : item,
  );

  const notes: Note[] = Array.isArray(source.notes)
    ? source.notes
        .filter((note): note is Note => isRecord(note) && typeof note.id === 'string' && typeof note.text === 'string')
        .map((note) => ({
          ...note,
          updatedAt: isFiniteNumber(note.updatedAt) ? note.updatedAt : 0,
          kind: note.kind === 'task' ? 'task' : 'note',
        }))
    : base.notes;
  const todo: TodoItem[] = Array.isArray(source.todo)
    ? source.todo
        .filter((item): item is TodoItem => isRecord(item) && typeof item.id === 'string' && typeof item.text === 'string')
        .map((item) => ({ ...item, done: item.done === true, createdAt: isFiniteNumber(item.createdAt) ? item.createdAt : 0 }))
    : base.todo;
  const countdowns: CountdownItem[] = Array.isArray(source.countdowns)
    ? source.countdowns.filter(
        (item): item is CountdownItem =>
          isRecord(item) && typeof item.id === 'string' && typeof item.title === 'string' && isFiniteNumber(item.at),
      )
    : base.countdowns;
  const habits: HabitItem[] = Array.isArray(source.habits)
    ? source.habits
        .filter((item): item is HabitItem => isRecord(item) && typeof item.id === 'string' && typeof item.title === 'string')
        .map((item) => ({ ...item, days: repairStringList(item.days) }))
    : base.habits;

  const focusRaw = rec(source.focus);
  const motionSpeed = source.motionSpeed === 'slow' || source.motionSpeed === 'fast' ? source.motionSpeed : 'normal';
  const minutes = clampMinutes(focusRaw.minutes);
  const focus: AppSettings['focus'] = {
    minutes,
    deadline: isFiniteNumber(focusRaw.deadline) ? focusRaw.deadline : null,
    running: bool(focusRaw.running, false),
    left: isFiniteNumber(focusRaw.left) ? Math.max(0, Math.min(minutes * 60, Math.round(focusRaw.left))) : minutes * 60,
    rounds: isFiniteNumber(focusRaw.rounds) ? Math.max(0, Math.round(focusRaw.rounds)) : 0,
    finishedAt: isFiniteNumber(focusRaw.finishedAt) ? focusRaw.finishedAt : 0,
  };
  if (focus.running && !isFiniteNumber(focus.deadline)) focus.running = false;

  const pages: Record<string, number> = {};
  if (isRecord(source.pages)) {
    safeEntries(source.pages).forEach(([key, value]) => {
      if (key && !UNSAFE_KEYS.has(key) && isFiniteNumber(value)) pages[key.slice(0, 64)] = Math.max(0, Math.floor(value));
    });
  }
  const activePage = num(source.activePage, base.activePage, 0, 63);
  const widgets = repairWidgets(source.widgets, base.widgets);

  const repairLayout = (raw: unknown, fallback: LayoutSnapshot): LayoutSnapshot => {
    const item = rec(raw);
    const pagesRaw = rec(item.pages);
    const p: Record<string, number> = {};
    safeEntries(pagesRaw).forEach(([key, value]) => {
      if (key && !UNSAFE_KEYS.has(key) && isFiniteNumber(value)) p[key.slice(0, 64)] = Math.max(0, Math.floor(value));
    });
    return {
      widgets: repairWidgets(item.widgets, fallback.widgets),
      pages: p,
      activePage: num(item.activePage, fallback.activePage, 0, 63),
    };
  };
  const repairSpaceBg = (raw: unknown, fallback: SpaceBackground): SpaceBackground => {
    const item = rec(raw);
    const bgMode = ['mesh', 'image', 'video'].includes(String(item.mode)) ? (item.mode as BackgroundMode) : fallback.mode;
    return {
      mode: bgMode,
      imageId: typeof item.imageId === 'string' ? item.imageId : fallback.imageId,
      videoId: typeof item.videoId === 'string' ? item.videoId : fallback.videoId,
      luminance: num(item.luminance, fallback.luminance, 0, 1),
      videoName: typeof item.videoName === 'string' ? item.videoName : fallback.videoName,
      videoPoster: typeof item.videoPoster === 'string' ? item.videoPoster : fallback.videoPoster,
      videoLuminance: num(item.videoLuminance, fallback.videoLuminance, 0, 1),
      dim: num(item.dim, fallback.dim, 0, 1),
      grain: num(item.grain, fallback.grain, 0, 1),
      autoAdapt: bool(item.autoAdapt, fallback.autoAdapt),
      blurOverride: isFiniteNumber(item.blurOverride) ? num(item.blurOverride, 6, 0, 60) : null,
    };
  };
  const spaceIds: SpaceId[] = ['work', 'study', 'night'];
  const rawSpaces = rec(source.spaces);
  const spaces = {} as Record<SpaceId, SpaceData>;
  const workFallback: SpaceData = {
    widgets,
    pages,
    activePage,
    accent: typeof source.accent === 'string' && HEX_COLOR.test(source.accent) ? source.accent : DEFAULT_SPACE_ACCENTS.work,
    bg: defaultSpaceBackground(bg),
    layouts: {},
  };
  spaceIds.forEach((id) => {
    const fallback = id === 'work' ? workFallback : emptySpace(id, bg);
    const item = rec(rawSpaces[id]);
    if (!isRecord(rawSpaces[id])) {
      spaces[id] = { ...fallback, widgets: { ...fallback.widgets }, pages: { ...fallback.pages }, layouts: {} };
      return;
    }
    if (id === 'work' && !isRecord(item.widgets)) {
      spaces.work = { ...workFallback };
      return;
    }
    const layout = repairLayout(item, fallback);
    const layoutsRaw = rec(item.layouts);
    spaces[id] = {
      widgets: layout.widgets,
      pages: layout.pages,
      activePage: layout.activePage,
      accent: typeof item.accent === 'string' && HEX_COLOR.test(item.accent) ? item.accent : fallback.accent,
      bg: repairSpaceBg(item.bg, fallback.bg),
      layouts: {
        ...(isRecord(layoutsRaw.desktop) ? { desktop: repairLayout(layoutsRaw.desktop, layout) } : {}),
        ...(isRecord(layoutsRaw.narrow) ? { narrow: repairLayout(layoutsRaw.narrow, layout) } : {}),
      },
    };
  });
  const spaceId: SpaceId = spaceIds.includes(source.spaceId as SpaceId) ? (source.spaceId as SpaceId) : 'work';
  const layoutMode: LayoutMode = source.layoutMode === 'narrow' ? 'narrow' : 'desktop';
  const safeActivePage = clampActivePageFor(widgets, pages, activePage);
  // 顶层实时布局是唯一权威；旧的 spaces[当前空间] 可能停留在更早的快照，读档时用实时布局覆盖它
  const liveSnapshot: LayoutSnapshot = { widgets, pages, activePage: safeActivePage };
  const activeSpace = spaces[spaceId];
  if (activeSpace) {
    spaces[spaceId] = {
      ...activeSpace,
      widgets,
      pages,
      activePage: safeActivePage,
      layouts: { ...activeSpace.layouts, [layoutMode]: liveSnapshot },
    };
  }
  const accent = typeof source.accent === 'string' && HEX_COLOR.test(source.accent) ? source.accent : spaces[spaceId].accent;
  const themes: ThemeId[] = ['default', 'gold-noir', 'paper', 'graphite', 'frost'];
  const theme: ThemeId = themes.includes(source.theme as ThemeId) ? (source.theme as ThemeId) : 'default';
  const tokensRaw = rec(source.themeTokens);
  const themeTokens =
    tokensRaw && typeof tokensRaw.ink === 'string' && HEX_COLOR.test(tokensRaw.ink)
      ? {
          ink: tokensRaw.ink,
          inkDeep: typeof tokensRaw.inkDeep === 'string' && HEX_COLOR.test(tokensRaw.inkDeep) ? tokensRaw.inkDeep : tokensRaw.ink,
          accent: typeof tokensRaw.accent === 'string' && HEX_COLOR.test(tokensRaw.accent) ? tokensRaw.accent : DEFAULT_SPACE_ACCENTS.work,
          accentBright:
            typeof tokensRaw.accentBright === 'string' && HEX_COLOR.test(tokensRaw.accentBright)
              ? tokensRaw.accentBright
              : typeof tokensRaw.accent === 'string' && HEX_COLOR.test(tokensRaw.accent)
                ? tokensRaw.accent
                : DEFAULT_SPACE_ACCENTS.work,
        }
      : null;

  // 老用户已有持久化配置但没有引导版本：视为 v1 老用户，只升级版本号不强制重走三步向导
  const hasLegacyConfig = Object.keys(source).length > 0 && !isFiniteNumber(source.onboardingVersion);
  return {
    bg,
    text,
    widgetText,
    cardOptions: repairCardOptions(source.cardOptions),
    widgets,
    pages,
    activePage: safeActivePage,
    spaceId,
    spaces,
    accent,
    layoutMode,
    theme,
    themeTokens,
    zen: bool(source.zen, false),
    search,
    effects,
    cardTools: { duplicate: bool(rec(source.cardTools).duplicate, base.cardTools.duplicate) },
    editMode: bool(source.editMode, false),
    weather,
    deepseek,
    bilibili,
    quick,
    quickFolders,
    notes,
    todo,
    countdowns,
    habits,
    focus,
    motion: source.motion === 'reduced' ? 'reduced' : 'system',
    motionSpeed,
    locale: source.locale === 'zh-CN' || source.locale === 'en-US' ? source.locale : 'auto',
    seenWelcome: hasLegacyConfig ? true : bool(source.seenWelcome, false),
    onboardingVersion: isFiniteNumber(source.onboardingVersion)
      ? Math.max(0, Math.round(source.onboardingVersion))
      : hasLegacyConfig
        ? 1
        : 0,
    showDock: bool(source.showDock, false),
    showPager: bool(source.showPager, false),
    autoFit: bool(source.autoFit, true),
    showBrand: bool(source.showBrand, true),
  };
}

const initialSettings: AppSettings = {
  bg: {
    mode: 'mesh',
    image: null,
    videoName: null,
    videoPoster: null,
    videoLuminance: 0.16,
    videoSound: false,
    muteWallpaperOnMusic: true,
    videoDeferred: false,
    videoDeferredDelay: 10,
    videoDeferredImage: null,
    luminance: 0.16,
    dim: 0.12,
    grain: 0.025,
    autoAdapt: true,
    blurOverride: null,
    images: [],
    videos: [],
    imageId: null,
    videoId: null,
    schedule: DEFAULT_SCHEDULE,
    accent: null,
    topLuminance: 0.16,
    bottomLuminance: 0.16,
    carousel: { enabled: false, order: 'seq', intervalMin: 30 },
    preset: null,
  },
  text: { color: '#16233F', autoContrast: true },
  widgetText: {},
  cardOptions: {},
  widgets: DEFAULT_WIDGETS,
  pages: {},
  activePage: 0,
  spaceId: 'work',
  spaces: {
    work: {
      widgets: DEFAULT_WIDGETS,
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
      layouts: {},
    },
    study: {
      widgets: EMPTY_WIDGETS(),
      pages: {},
      activePage: 0,
      accent: '#7E9CD8',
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
      layouts: {},
    },
    night: {
      widgets: EMPTY_WIDGETS(),
      pages: {},
      activePage: 0,
      accent: '#A78BFA',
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
      layouts: {},
    },
  },
  accent: '#E4B863',
  layoutMode: 'desktop',
  theme: 'default',
  themeTokens: null,
  zen: false,
  search: {
    engineId: 'bing',
    customEngines: [],
    hoverExpand: true,
    multi: false,
    multiEngineIds: ['deepseek', 'doubao', 'yuanbao'],
    historyAutoSearch: false,
    voiceEnabled: false,
    byokEndpoint: 'https://api.deepseek.com/v1/chat/completions',
    byokModel: 'deepseek-chat',
    byokRemember: false,
  },
  effects: { tilt: true, tiltStrength: 55, edgeLight: true, cardFrame: 'glass' },
  cardTools: { duplicate: false },
  editMode: false,
  weather: { useGeo: true, city: '深圳', lat: null, lon: null, label: '' },
  deepseek: { mode: 'live', apiKey: '', baseUrl: 'https://api.deepseek.com' },
  bilibili: { view: 'popular', favId: '' },
  quick: DEFAULT_QUICK,
  quickFolders: [],
  notes: [],
  todo: [],
  countdowns: [],
  habits: [],
  focus: { minutes: 25 },
  motion: 'system',
  motionSpeed: 'normal',
  locale: 'auto',
  seenWelcome: false,
  onboardingVersion: 0,
  showDock: false,
  showPager: false,
  autoFit: true,
  showBrand: true,
};

const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

/** 本地日期键 YYYY-MM-DD：打卡按这台电脑的时区记账，跨时区不会错一天 */
export function dayKey(input: number | Date): string {
  const d = typeof input === 'number' ? new Date(input) : input;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 一轮专注的合法区间：1 分钟到 3 小时，超出就夹回来 */
export const clampMinutes = (value: unknown): number => {
  const n = Number(value);
  if (!Number.isFinite(n)) return 25;
  return Math.min(180, Math.max(1, Math.round(n)));
};

/** W5-0 P1-5：历史快照深拷贝（structuredClone 不可用时回退 JSON） */
export function structuredCloneSafe<T>(value: T): T {
  try {
    if (typeof structuredClone === 'function') return structuredClone(value);
  } catch {
    // 含函数/不可序列化字段时走 JSON 回退
  }
  try {
    return JSON.parse(JSON.stringify(value)) as T;
  } catch {
    return value;
  }
}

/** 把当前空间的实时布局同步回空间快照与对应布局档，单一数据源避免刷新/切空间时读到旧坐标 */
function syncCurrentSpace(
  state: Pick<AppSettings, 'spaces' | 'spaceId' | 'layoutMode' | 'bg'>,
  widgets: WidgetPrefs,
  pages: Record<string, number>,
  activePage: number,
): Record<SpaceId, SpaceData> {
  const current = state.spaces[state.spaceId] ?? emptySpace(state.spaceId, state.bg);
  const snapshot: LayoutSnapshot = { widgets, pages, activePage };
  return {
    ...state.spaces,
    [state.spaceId]: {
      ...current,
      widgets,
      pages,
      activePage,
      layouts: { ...current.layouts, [state.layoutMode]: snapshot },
    },
  };
}

/** 页内没有可见卡片时自动落到最近的可见页，防止隐藏/移动最后一张卡后落在空白页出不来 */
function clampActivePageFor(widgets: WidgetPrefs, pages: Record<string, number>, activePage: number): number {
  const used: number[] = [];
  const visit = (id: string, pref: WidgetPref | undefined, defaultEnabled: boolean) => {
    const enabled = pref?.enabled ?? defaultEnabled;
    if (!enabled) return;
    const page = pages[id] ?? 0;
    if (Number.isFinite(page)) used.push(Math.max(0, Math.floor(page)));
  };
  Object.entries(widgets).forEach(([id, pref]) => {
    if (isDuplicateWidget(id)) visit(id, pref, false);
    else if (id in DEFAULT_WIDGETS) visit(id, pref, DEFAULT_WIDGETS[id as WidgetId].enabled !== false);
  });
  if (used.length === 0) return 0;
  const current = Math.max(0, Math.floor(Number.isFinite(activePage) ? activePage : 0));
  if (used.includes(current)) return current;
  const below = used.filter((page) => page < current);
  return below.length > 0 ? Math.max(...below) : Math.min(...used);
}

/** 用户手动摆位/缩放后移除自动 span，之后重排不再接管这张卡 */
function asManualWidget(pref: WidgetPref): WidgetPref {
  const { span: _span, ...rest } = pref;
  void _span;
  return { ...rest, manualSize: true };
}

/** 组合布局补丁：顶层实时布局 + 空间快照 + 当前布局档一次性更新 */
function layoutPatch(
  state: Pick<AppSettings, 'spaces' | 'spaceId' | 'layoutMode' | 'bg'>,
  widgets: WidgetPrefs,
  pages: Record<string, number>,
  activePage: number,
): Pick<AppSettings, 'widgets' | 'pages' | 'activePage' | 'spaces'> {
  return {
    widgets,
    pages,
    activePage,
    spaces: syncCurrentSpace(state, widgets, pages, activePage),
  };
}

export const useAppStore = create<AppSettings & UiState & Actions>()(
  persist(
    (set, get) => ({
      ...initialSettings,
      settingsOpen: false,
      selectedCardId: null,
      selectedCardIds: [],
      cardSettingsOpen: false,
      dragging: null,
      toasts: [],
      hydrated: false,
      history: { canUndo: false, canRedo: false, undoCount: 0, redoCount: 0 },

      setBackground: (patch) => set((state) => ({ bg: { ...state.bg, ...patch } })),

      clearBackground: () => {
        const bg = get().bg;
        void Promise.all(bg.videos.map((asset) => deleteBackgroundVideo(asset.id).catch(() => undefined)));
        const nextBg: AppSettings['bg'] = {
          ...bg,
          mode: 'mesh',
          image: null,
          imageId: null,
          images: [],
          videos: [],
          videoId: null,
          videoName: null,
          videoPoster: null,
          videoDeferredImage: null,
          luminance: 0.16,
          videoLuminance: 0.16,
          topLuminance: 0.16,
          bottomLuminance: 0.16,
          dim: 0.12,
          accent: null,
          schedule: { ...DEFAULT_SCHEDULE },
          carousel: { ...bg.carousel, enabled: false },
          preset: null,
        };
        set((state) => {
          const nextSpaces: Record<SpaceId, SpaceData> = { ...state.spaces };
          (Object.keys(nextSpaces) as SpaceId[]).forEach((id) => {
            const space = nextSpaces[id];
            if (!space) return;
            if (id === state.spaceId) {
              nextSpaces[id] = { ...space, bg: defaultSpaceBackground(nextBg) };
            } else if (space.bg.videoId || space.bg.mode === 'video') {
              // 视频库已整体清空，其余空间里引用视频的背景一并退回动态网格
              nextSpaces[id] = {
                ...space,
                bg: { ...space.bg, mode: 'mesh', videoId: null, videoName: null, videoPoster: null },
              };
            }
          });
          return { bg: nextBg, spaces: nextSpaces };
        });
        get().syncBackground();
      },

      syncBackground: (at = new Date()) => {
        const bg = get().bg;
        const resolved = resolveBackground(bg, at);
        const changed =
          resolved.image !== bg.image ||
          Math.abs(resolved.luminance - bg.luminance) > 0.0005 ||
          resolved.videoName !== bg.videoName ||
          resolved.videoPoster !== bg.videoPoster ||
          Math.abs(resolved.videoLuminance - bg.videoLuminance) > 0.0005 ||
          resolved.videoId !== bg.videoId ||
          resolved.accent !== bg.accent ||
          Math.abs(resolved.topLuminance - bg.topLuminance) > 0.0005 ||
          Math.abs(resolved.bottomLuminance - bg.bottomLuminance) > 0.0005;
        if (changed) {
          set((state) => ({
            bg: {
              ...state.bg,
              image: resolved.image,
              luminance: resolved.luminance,
              videoId: resolved.videoId,
              videoName: resolved.videoName,
              videoPoster: resolved.videoPoster,
              videoLuminance: resolved.videoLuminance,
              accent: resolved.accent,
              topLuminance: resolved.topLuminance,
              bottomLuminance: resolved.bottomLuminance,
            },
          }));
        }
        return resolved.phase;
      },

      addWallpaper: (kind, asset) => {
        const bg = get().bg;
        const list = kind === 'image' ? bg.images : bg.videos;
        if (list.length >= 3) return false;
        if (kind === 'image') {
          set((state) => ({
            bg: { ...state.bg, images: [...state.bg.images, asset], imageId: asset.id },
          }));
        } else {
          set((state) => ({
            bg: { ...state.bg, videos: [...state.bg.videos, asset], videoId: asset.id },
          }));
        }
        get().syncBackground();
        return true;
      },

      removeWallpaper: (kind, id) => {
        const bg = get().bg;
        const list = kind === 'image' ? bg.images : bg.videos;
        if (!list.some((item) => item.id === id)) return null;
        const remaining = list.filter((item) => item.id !== id);
        const wasActive = kind === 'image' ? bg.imageId === id : bg.videoId === id;
        const nextActive = wasActive ? (remaining[0]?.id ?? null) : kind === 'image' ? bg.imageId : bg.videoId;
        const clearSchedule = kind === 'image'
          ? {
              dayImageId: bg.schedule.dayImageId === id ? null : bg.schedule.dayImageId,
              nightImageId: bg.schedule.nightImageId === id ? null : bg.schedule.nightImageId,
            }
          : {
              dayVideoId: bg.schedule.dayVideoId === id ? null : bg.schedule.dayVideoId,
              nightVideoId: bg.schedule.nightVideoId === id ? null : bg.schedule.nightVideoId,
            };
        if (kind === 'image') {
          set((state) => ({
            bg: {
              ...state.bg,
              images: remaining,
              imageId: nextActive,
              schedule: { ...state.bg.schedule, ...clearSchedule },
            },
          }));
        } else {
          void deleteBackgroundVideo(id);
          set((state) => ({
            bg: {
              ...state.bg,
              videos: remaining,
              videoId: nextActive,
              schedule: { ...state.bg.schedule, ...clearSchedule },
            },
          }));
        }
        get().syncBackground();
        return nextActive;
      },

      selectWallpaper: (kind, id) => {
        if (kind === 'image') set((state) => ({ bg: { ...state.bg, imageId: id } }));
        else set((state) => ({ bg: { ...state.bg, videoId: id } }));
        get().syncBackground();
      },

      setSchedule: (patch) => {
        set((state) => ({ bg: { ...state.bg, schedule: { ...state.bg.schedule, ...patch } } }));
        get().syncBackground();
      },

      setText: (patch) =>
        set((state) => ({
          text: {
            ...state.text,
            ...patch,
            ...(patch.color ? { color: normalizeHex(patch.color) } : {}),
          },
        })),

      setWidgetText: (id, color) =>
        set((state) => {
          const next = { ...state.widgetText };
          if (!color) delete next[id];
          else next[id] = normalizeHex(color);
          return { widgetText: next };
        }),

      setCardOptions: (id, patch) =>
        set((state) => {
          const next = { ...state.cardOptions };
          if (patch === null) {
            delete next[id];
            return { cardOptions: next };
          }
          const merged = { ...(next[id] ?? {}) };
          Object.entries(patch).forEach(([key, value]) => {
            if (UNSAFE_KEYS.has(key)) return;
            if (value === undefined) delete merged[key as keyof CardOptions];
            else (merged as Record<string, unknown>)[key] = value;
          });
          // 清掉空对象，避免存储里堆一层无用键
          if (Object.keys(merged).length === 0) delete next[id];
          else next[id] = merged;
          return { cardOptions: next };
        }),

      selectCard: (id, additive) =>
        set((state) => {
          if (id === null) return { selectedCardId: null, selectedCardIds: [] };
          if (additive) {
            const current = state.selectedCardIds.length > 0
              ? state.selectedCardIds
              : (state.selectedCardId ? [state.selectedCardId] : []);
            const exists = current.includes(id);
            const next = exists ? current.filter((item) => item !== id) : [...current, id];
            return { selectedCardIds: next, selectedCardId: exists ? (next[next.length - 1] ?? null) : id };
          }
          return { selectedCardId: id, selectedCardIds: [id] };
        }),
      openCardSettings: (id) =>
        set((state) => {
          const target = id === undefined ? state.selectedCardId : id;
          return target ? { selectedCardId: target, cardSettingsOpen: true } : {};
        }),
      closeCardSettings: () => set({ cardSettingsOpen: false }),

      moveWidget: (id, x, y) =>
        set((state) => {
          if (!Number.isFinite(x) || !Number.isFinite(y)) return {};
          const previous = state.widgets[id] ?? { enabled: true, x: 0.5, y: 0.5 };
          const widgets = {
            ...state.widgets,
            [id]: {
              ...asManualWidget(previous),
              x: Math.min(0.98, Math.max(0.02, x)),
              y: Math.min(0.96, Math.max(0.04, y)),
            },
          };
          return layoutPatch(state, widgets, state.pages, state.activePage);
        }),

      nudgeWidget: (id, dx, dy) => {
        const current = get().widgets[id] ?? { enabled: true, x: 0.5, y: 0.5 };
        get().moveWidget(id, current.x + dx, current.y + dy);
      },

      setWidgetSize: (id, w, h) =>
        set((state) => {
          if (!Number.isFinite(w) || !Number.isFinite(h)) return {};
          const previous = state.widgets[id] ?? { enabled: true, x: 0.5, y: 0.5 };
          const widgets = {
            ...state.widgets,
            [id]: {
              ...asManualWidget(previous),
              w: Math.min(4096, Math.max(64, Math.round(w))),
              h: Math.min(3072, Math.max(48, Math.round(h))),
            },
          };
          return layoutPatch(state, widgets, state.pages, state.activePage);
        }),

      applyLayout: (entries) =>
        set((state) => {
          const next: WidgetPrefs = { ...state.widgets };
          const pages = { ...state.pages };
          entries.forEach((entry) => {
            if (
              !Number.isFinite(entry.x) ||
              !Number.isFinite(entry.y) ||
              !Number.isFinite(entry.w) ||
              !Number.isFinite(entry.h)
            ) {
              return;
            }
            const previous = next[entry.id] ?? { enabled: true, x: 0.5, y: 0.5 };
            next[entry.id] = {
              ...previous,
              x: Math.min(0.98, Math.max(0.02, entry.x)),
              y: Math.min(0.97, Math.max(0.03, entry.y)),
              w: Math.min(4096, Math.max(64, Math.round(entry.w))),
              h: Math.min(3072, Math.max(48, Math.round(entry.h))),
              ...(entry.span ? { span: entry.span } : {}),
              manualSize: false,
            };
            if (typeof entry.page === 'number' && Number.isFinite(entry.page)) {
              pages[entry.id] = Math.max(0, Math.floor(entry.page));
            }
          });
          return layoutPatch(state, next, pages, state.activePage);
        }),

      applyReflow: (entries, targetActivePage) => {
        silentLayout = true;
        try {
          set((state) => {
            const next: WidgetPrefs = { ...state.widgets };
            const pages = { ...state.pages };
            entries.forEach((entry) => {
              if (
                !Number.isFinite(entry.x) ||
                !Number.isFinite(entry.y) ||
                !Number.isFinite(entry.page)
              ) {
                return;
              }
              const previous = next[entry.id] ?? { enabled: true, x: entry.x, y: entry.y };
              next[entry.id] = {
                ...previous,
                x: entry.x,
                y: entry.y,
                w: entry.w,
                h: entry.h,
                span: entry.span,
                manualSize: false,
              };
              pages[entry.id] = Math.max(0, Math.floor(entry.page));
            });
            const wantedPage = targetActivePage ?? state.activePage;
            const activePage = clampActivePageFor(next, pages, wantedPage);
            return layoutPatch(state, next, pages, activePage);
          });
        } finally {
          silentLayout = false;
        }
      },

      setActivePage: (page) =>
        set((state) => {
          const safe = clampActivePageFor(state.widgets, state.pages, page);
          if (state.activePage === safe) return {};
          const current = state.spaces[state.spaceId] ?? emptySpace(state.spaceId, state.bg);
          return {
            activePage: safe,
            spaces: {
              ...state.spaces,
              [state.spaceId]: {
                ...current,
                activePage: safe,
                layouts: {
                  ...current.layouts,
                  [state.layoutMode]: {
                    widgets: state.widgets,
                    pages: state.pages,
                    activePage: safe,
                  },
                },
              },
            },
          };
        }),

      moveWidgetToPage: (id, page) =>
        set((state) => {
          if (!state.widgets[id]) return {};
          const safe = Math.max(0, Math.floor(Number.isFinite(page) ? page : 0));
          const pages = { ...state.pages, [id]: safe };
          return layoutPatch(state, state.widgets, pages, safe);
        }),

      moveWidgetToSpace: (id, spaceId, page = 0) => {
        const state = get();
        if (!state.widgets[id] || state.spaceId === spaceId) return;
        const safePage = Math.max(0, Math.floor(Number.isFinite(page) ? page : 0));
        const currentPrefs = { ...state.widgets, [id]: { ...state.widgets[id], enabled: false } };
        const currentActivePage = clampActivePageFor(currentPrefs, state.pages, state.activePage);
        const currentSpace = state.spaces[state.spaceId] ?? emptySpace(state.spaceId, state.bg);
        const currentSnapshot: SpaceData = {
          ...currentSpace,
          widgets: currentPrefs,
          pages: state.pages,
          activePage: currentActivePage,
          accent: state.accent,
          bg: defaultSpaceBackground(state.bg),
          layouts: {
            ...currentSpace.layouts,
            [state.layoutMode]: { widgets: currentPrefs, pages: state.pages, activePage: currentActivePage },
          },
        };
        const target = state.spaces[spaceId] ?? emptySpace(spaceId, state.bg);
        const targetSnap = target.layouts[state.layoutMode] ?? {
          widgets: target.widgets,
          pages: target.pages,
          activePage: target.activePage,
        };
        const prevTarget = targetSnap.widgets[id];
        const enabledPref: WidgetPref = {
          ...(prevTarget ?? { x: 0.5, y: 0.5 }),
          enabled: true,
        };
        const targetWidgets = { ...targetSnap.widgets, [id]: enabledPref };
        const targetPages = { ...targetSnap.pages, [id]: safePage };
        const targetLayouts = {
          ...target.layouts,
          [state.layoutMode]: { widgets: targetWidgets, pages: targetPages, activePage: safePage },
        };
        const nextBg: AppSettings['bg'] = {
          ...state.bg,
          ...target.bg,
          images: state.bg.images,
          videos: state.bg.videos,
          schedule: state.bg.schedule,
          carousel: state.bg.carousel,
          accent: state.bg.accent,
          topLuminance: state.bg.topLuminance,
          bottomLuminance: state.bg.bottomLuminance,
        };
        silentLayout = true;
        try {
          set({
            spaceId,
            spaces: {
              ...state.spaces,
              [state.spaceId]: currentSnapshot,
              [spaceId]: {
                ...target,
                widgets: targetWidgets,
                pages: targetPages,
                activePage: safePage,
                layouts: targetLayouts,
              },
            },
            widgets: targetWidgets,
            pages: targetPages,
            activePage: safePage,
            accent: target.accent,
            bg: nextBg,
            selectedCardId: null,
            cardSettingsOpen: false,
          });
        } finally {
          silentLayout = false;
        }
        get().syncBackground();
        window.setTimeout(() => window.dispatchEvent(new Event('lg:reflow-now')), 60);
      },

      setSpace: (nextId) => {
        const state = get();
        if (state.spaceId === nextId) return;
        const current = state.spaces[state.spaceId] ?? emptySpace(state.spaceId, state.bg);
        const currentActivePage = clampActivePageFor(state.widgets, state.pages, state.activePage);
        const currentSnapshot: SpaceData = {
          ...current,
          widgets: state.widgets,
          pages: state.pages,
          activePage: currentActivePage,
          accent: state.accent,
          bg: defaultSpaceBackground(state.bg),
          layouts: {
            ...current.layouts,
            [state.layoutMode]: { widgets: state.widgets, pages: state.pages, activePage: currentActivePage },
          },
        };
        const targetRaw = state.spaces[nextId] ?? emptySpace(nextId, state.bg);
        const targetSnap = targetRaw.layouts[state.layoutMode] ?? {
          widgets: targetRaw.widgets,
          pages: targetRaw.pages,
          activePage: targetRaw.activePage,
        };
        const targetActivePage = clampActivePageFor(targetSnap.widgets, targetSnap.pages, targetSnap.activePage);
        const targetLayouts = {
          ...targetRaw.layouts,
          [state.layoutMode]: {
            widgets: targetSnap.widgets,
            pages: targetSnap.pages,
            activePage: targetActivePage,
          },
        };
        const spaces: Record<SpaceId, SpaceData> = {
          ...state.spaces,
          [state.spaceId]: currentSnapshot,
          [nextId]: {
            ...targetRaw,
            widgets: targetSnap.widgets,
            pages: targetSnap.pages,
            activePage: targetActivePage,
            layouts: targetLayouts,
          },
        };
        const nextBg: AppSettings['bg'] = {
          ...state.bg,
          ...targetRaw.bg,
          images: state.bg.images,
          videos: state.bg.videos,
          schedule: state.bg.schedule,
          carousel: state.bg.carousel,
          accent: state.bg.accent,
          topLuminance: state.bg.topLuminance,
          bottomLuminance: state.bg.bottomLuminance,
        };
        silentLayout = true;
        try {
          set({
            spaceId: nextId,
            spaces,
            widgets: targetSnap.widgets,
            pages: targetSnap.pages,
            activePage: targetActivePage,
            accent: targetRaw.accent,
            bg: nextBg,
            selectedCardId: null,
            cardSettingsOpen: false,
          });
        } finally {
          silentLayout = false;
        }
        get().syncBackground();
      },

      setSpaceAccent: (accent) =>
        set((state) => {
          const safe = HEX_COLOR.test(accent) ? normalizeHex(accent) : state.accent;
          return {
            accent: safe,
            spaces: {
              ...state.spaces,
              [state.spaceId]: {
                ...(state.spaces[state.spaceId] ?? emptySpace(state.spaceId, state.bg)),
                accent: safe,
              },
            },
          };
        }),

      setLayoutMode: (mode) => {
        const state = get();
        if (state.layoutMode === mode) return;
        const current: SpaceData = state.spaces[state.spaceId] ?? emptySpace(state.spaceId, state.bg);
        const live: LayoutSnapshot = {
          widgets: state.widgets,
          pages: state.pages,
          activePage: state.activePage,
        };
        const layouts: Partial<Record<LayoutMode, LayoutSnapshot>> = {
          ...current.layouts,
          [state.layoutMode]: live,
        };
        const target = layouts[mode] ?? live;
        const activePage = clampActivePageFor(target.widgets, target.pages, target.activePage);
        silentLayout = true;
        try {
          set({
            layoutMode: mode,
            widgets: target.widgets,
            pages: target.pages,
            activePage,
            spaces: {
              ...state.spaces,
              [state.spaceId]: {
                ...current,
                widgets: target.widgets,
                pages: target.pages,
                activePage,
                layouts: {
                  ...layouts,
                  [mode]: { widgets: target.widgets, pages: target.pages, activePage },
                },
              },
            },
          });
        } finally {
          silentLayout = false;
        }
      },

      setTheme: (theme) => set({ theme }),
      setThemeTokens: (themeTokens) => set({ themeTokens }),
      setZen: (zen) => set({ zen }),
      toggleZen: () => set((state) => ({ zen: !state.zen })),
      setCarousel: (patch) =>
        set((state) => ({ bg: { ...state.bg, carousel: { ...state.bg.carousel, ...patch } } })),

      applySpaceSnapshot: (payload) =>
        set((state) => {
          const widgets = payload.widgets ?? state.widgets;
          const pages = payload.pages ?? state.pages;
          const activePage = clampActivePageFor(widgets, pages, payload.activePage ?? state.activePage);
          const accent = payload.accent ?? state.accent;
          const nextBg =
            payload.bg != null
              ? {
                  ...state.bg,
                  ...payload.bg,
                  images: state.bg.images,
                  videos: state.bg.videos,
                  schedule: state.bg.schedule,
                  carousel: state.bg.carousel,
                }
              : state.bg;
          const current = state.spaces[state.spaceId] ?? emptySpace(state.spaceId, state.bg);
          const spaces: Record<SpaceId, SpaceData> = {
            ...state.spaces,
            [state.spaceId]: {
              ...current,
              widgets,
              pages,
              activePage,
              accent,
              bg: defaultSpaceBackground(nextBg),
              layouts: {
                ...(payload.layouts ?? current.layouts),
                [state.layoutMode]: { widgets, pages, activePage },
              },
            },
          };
          window.setTimeout(() => get().syncBackground(), 0);
          return {
            widgets,
            pages,
            activePage,
            accent,
            bg: nextBg,
            spaces,
            selectedCardId: null,
            cardSettingsOpen: false,
          };
        }),

      restoreDataSettings: (raw, mode) =>
        set((state) => {
          const base = mode === 'replace' ? initialSettings : (state as unknown as AppSettings);
          const repaired = repairAppSettings(raw, base);
          window.setTimeout(() => get().syncBackground(), 0);
          return {
            ...repaired,
            // 导入/恢复永不覆盖本机 API Key 与余额接口地址，避免被外部 JSON 引导把密钥发往别的服务器
            deepseek: { ...repaired.deepseek, apiKey: state.deepseek.apiKey, baseUrl: state.deepseek.baseUrl },
            editMode: false,
            selectedCardId: null,
            selectedCardIds: [],
            cardSettingsOpen: false,
            settingsOpen: false,
          };
        }),
      setSearch: (patch) => set((state) => ({ search: { ...state.search, ...patch } })),
      importSpace: (payload) =>
        set((state) => {
          const incoming: Record<string, unknown> = isRecord(payload.settings) ? payload.settings : {};
          const widgets = payload.layout.widgets;
          const pages = payload.layout.pages;
          const activePage = clampActivePageFor(widgets, pages, payload.layout.activePage);
          const accent = payload.layout.accent;
          const nextBg: AppSettings['bg'] = {
            ...state.bg,
            ...payload.layout.bg,
            images: state.bg.images,
            videos: state.bg.videos,
            schedule: state.bg.schedule,
            carousel: state.bg.carousel,
            accent: state.bg.accent,
            topLuminance: state.bg.topLuminance,
            bottomLuminance: state.bg.bottomLuminance,
          };
          // 只取允许导入的字段交给读档修复器深校验：坏 JSON 不会带进非法 URL、缺字段数据或伪造端点；
          // 天气坐标清空，让组件按导入的城市重新地理编码，避免显示旧城市坐标的天气。
          const weatherCandidate = isRecord(incoming.weather)
            ? { ...incoming.weather, lat: null, lon: null, label: '' }
            : undefined;
          const cleaned = repairAppSettings(
            {
              text: incoming.text,
              effects: incoming.effects,
              cardTools: incoming.cardTools,
              widgetText: incoming.widgetText,
              cardOptions: incoming.cardOptions,
              quick: incoming.quick,
              quickFolders: incoming.quickFolders,
              notes: incoming.notes,
              todo: incoming.todo,
              countdowns: incoming.countdowns,
              habits: incoming.habits,
              focus: incoming.focus,
              weather: weatherCandidate,
              deepseek: incoming.deepseek,
            },
            state as unknown as AppSettings,
          );
          const current = state.spaces[state.spaceId] ?? emptySpace(state.spaceId, state.bg);
          const spaces: Record<SpaceId, SpaceData> = {
            ...state.spaces,
            [state.spaceId]: {
              ...current,
              widgets,
              pages,
              activePage,
              accent,
              bg: defaultSpaceBackground(nextBg),
              layouts: {
                ...current.layouts,
                [state.layoutMode]: { widgets, pages, activePage },
              },
            },
          };
          window.setTimeout(() => get().syncBackground(), 0);
          return {
            widgets,
            pages,
            activePage,
            accent,
            bg: nextBg,
            spaces,
            text: cleaned.text,
            effects: cleaned.effects,
            cardTools: cleaned.cardTools,
            widgetText: cleaned.widgetText,
            cardOptions: cleaned.cardOptions,
            quick: cleaned.quick,
            quickFolders: cleaned.quickFolders,
            notes: cleaned.notes,
            todo: cleaned.todo,
            countdowns: cleaned.countdowns,
            habits: cleaned.habits,
            focus: cleaned.focus,
            weather: cleaned.weather,
            // 导入永不覆盖本机 API Key 与余额接口地址，防止被构造的空间文件外泄密钥
            deepseek: { ...cleaned.deepseek, apiKey: state.deepseek.apiKey, baseUrl: state.deepseek.baseUrl },
            selectedCardId: null,
            cardSettingsOpen: false,
          };
        }),
      setEffects: (patch) => set((state) => ({ effects: { ...state.effects, ...patch } })),
      setEditMode: (value) =>
        set(
          value
            ? { editMode: true }
            : { editMode: false, selectedCardId: null, selectedCardIds: [], cardSettingsOpen: false },
        ),

      toggleWidget: (id, placement) => {
        const state = get();
        const fallbackEnabled = id in DEFAULT_WIDGETS ? DEFAULT_WIDGETS[id as WidgetId]?.enabled !== false : true;
        const nextEnabled = !(state.widgets[id]?.enabled ?? fallbackEnabled);
        const currentPage = state.pages[id] ?? 0;
        const placementPage = placement && Number.isFinite(placement.page) ? Math.max(0, Math.floor(placement.page)) : currentPage;
        const targetPage = placement ? placementPage : Math.max(0, Math.floor(Number.isFinite(currentPage) ? currentPage : 0));
        const base = state.widgets[id] ?? {
          enabled: fallbackEnabled,
          x: 0.5,
          y: 0.5,
        };
        const placementValid = !!placement &&
          Number.isFinite(placement.x) &&
          Number.isFinite(placement.y) &&
          Number.isFinite(placement.w) &&
          Number.isFinite(placement.h);
        const nextPref: WidgetPref = {
          ...(nextEnabled && placementValid ? asManualWidget(base) : base),
          enabled: nextEnabled,
          ...(nextEnabled && placementValid
            ? {
                x: Math.min(0.98, Math.max(0.02, placement!.x)),
                y: Math.min(0.97, Math.max(0.03, placement!.y)),
                w: Math.min(4096, Math.max(64, Math.round(placement!.w))),
                h: Math.min(3072, Math.max(48, Math.round(placement!.h))),
              }
            : {}),
        };
        const widgets = { ...state.widgets, [id]: nextPref };
        const pages = nextEnabled ? { ...state.pages, [id]: targetPage } : { ...state.pages };
        const activePage = nextEnabled
          ? state.activePage
          : clampActivePageFor(widgets, pages, state.activePage);
        set({
          ...layoutPatch(state, widgets, pages, activePage),
          // 隐藏当前选中的卡时顺手取消选中，避免「更多详细设置」指向一张看不见的卡
          ...(nextEnabled
            ? {}
            : {
                selectedCardId: state.selectedCardId === id ? null : state.selectedCardId,
                cardSettingsOpen:
                  state.cardSettingsOpen && state.selectedCardId === id ? false : state.cardSettingsOpen,
              }),
        });
        return { enabled: nextEnabled, page: targetPage, moved: nextEnabled && targetPage !== state.activePage };
      },

      duplicateWidget: (id) => {
        const state = get();
        const kind = widgetKind(id);
        const source = state.widgets[id];
        if (!source) return null;
        // 只复制「卡片」，数据（便签、待办）仍共用一份：两张卡看到的是同一批内容
        const nextId = nextInstanceId(kind, state.widgets);
        const offset = 0.028;
        // 每页最多 15 张：当前页满了就落到下一页
        const onPage = (page: number) =>
          Object.keys(state.widgets).filter((key) => {
            if (key === id) return false;
            const pref = state.widgets[key];
            const enabled = pref?.enabled ?? (key in DEFAULT_WIDGETS ? DEFAULT_WIDGETS[key as WidgetId]?.enabled !== false : false);
            return enabled && (state.pages[key] ?? 0) === page;
          }).length;
        let targetPage = state.pages[id] ?? state.activePage;
        for (let guard = 0; guard < 64 && onPage(targetPage) >= 15; guard += 1) targetPage += 1;
        const manualSource = asManualWidget(source);
        const widgets = {
          ...state.widgets,
          [nextId]: {
            ...manualSource,
            enabled: true,
            x: Math.min(0.94, Math.max(0.06, (Number.isFinite(source.x) ? source.x : 0.5) + offset)),
            y: Math.min(0.92, Math.max(0.08, (Number.isFinite(source.y) ? source.y : 0.5) + offset)),
            ...(source.w ? { w: source.w } : {}),
            ...(source.h ? { h: source.h } : {}),
          },
        };
        const pages = { ...state.pages, [nextId]: targetPage };
        set(layoutPatch(state, widgets, pages, state.activePage));
        return nextId;
      },

      removeWidgetInstance: (id) => {
        if (!isDuplicateWidget(id)) return;
        set((state) => {
          const next = { ...state.widgets };
          delete next[id];
          const options = { ...state.cardOptions };
          delete options[id];
          const textOverrides = { ...state.widgetText };
          delete textOverrides[id];
          const pages = { ...state.pages };
          delete pages[id];
          const activePage = clampActivePageFor(next, pages, state.activePage);
          return {
            ...layoutPatch(state, next, pages, activePage),
            cardOptions: options,
            widgetText: textOverrides,
            selectedCardId: state.selectedCardId === id ? null : state.selectedCardId,
            cardSettingsOpen: state.cardSettingsOpen && state.selectedCardId === id ? false : state.cardSettingsOpen,
          };
        });
      },

      setCardTools: (patch) => set((state) => ({ cardTools: { ...state.cardTools, ...patch } })),
      setUiPreferences: (patch) => set(patch),
      alignWidgets: (ids, mode, canvas) =>
        set((state) => {
          if (ids.length === 0 || !Number.isFinite(canvas.w) || !Number.isFinite(canvas.h) || canvas.w <= 0 || canvas.h <= 0) return {};
          const next: WidgetPrefs = { ...state.widgets };
          ids.forEach((id) => {
            const pref = next[id];
            if (!pref) return;
            const w = pref.w ?? 200;
            const h = pref.h ?? 140;
            let cx = (pref.x ?? 0.5) * canvas.w;
            let cy = (pref.y ?? 0.5) * canvas.h;
            const cell = canvas.w / 12;
            if (mode === 'left') cx = w / 2 + 8;
            else if (mode === 'right') cx = canvas.w - w / 2 - 8;
            else if (mode === 'top') cy = h / 2 + 8;
            else if (mode === 'bottom') cy = canvas.h - h / 2 - 8;
            else if (mode === 'centerH') cx = canvas.w / 2;
            else if (mode === 'centerV') cy = canvas.h / 2;
            else if (mode === 'grid') {
              const col = Math.round(cx / cell);
              cx = Math.min(canvas.w - 8, Math.max(8, col * cell));
            }
            next[id] = {
              ...asManualWidget(pref),
              x: Math.min(0.98, Math.max(0.02, cx / canvas.w)),
              y: Math.min(0.97, Math.max(0.03, cy / canvas.h)),
            };
          });
          return layoutPatch(state, next, state.pages, state.activePage);
        }),

      resetLayout: () =>
        set((state) => {
          const widgets = Object.fromEntries(
            (Object.keys(DEFAULT_WIDGETS) as WidgetId[]).map((id) => [id, { ...DEFAULT_WIDGETS[id] }]),
          ) as WidgetPrefs;
          const current = state.spaces[state.spaceId] ?? emptySpace(state.spaceId, state.bg);
          return {
            ...layoutPatch(state, widgets, {}, 0),
            // 恢复默认布局同时回到第一页；副本的页码也一起清掉
            // 各布局档都清空，避免从窄屏切回桌面时又恢复旧桌面布局
            spaces: {
              ...state.spaces,
              [state.spaceId]: {
                ...current,
                widgets,
                pages: {},
                activePage: 0,
                layouts: {
                  [state.layoutMode]: { widgets, pages: {}, activePage: 0 },
                },
              },
            },
            // 被重置掉的副本可能正被选中 / 开着设置面板，顺手收起来
            selectedCardId: null,
            cardSettingsOpen: false,
          };
        }),

      applyStarterLayout: (kind) =>
        set((state) => {
          const widgets = Object.fromEntries(
            (Object.keys(DEFAULT_WIDGETS) as WidgetId[]).map((id) => [id, { ...DEFAULT_WIDGETS[id] }]),
          ) as WidgetPrefs;
          if (kind === 'study') {
            widgets.todo = { enabled: true, x: 0.5, y: 0.84, w: 320, h: 150, manualSize: true };
            widgets.notes = { enabled: true, x: 0.24, y: 0.84, w: 280, h: 150, manualSize: true };
            widgets.countdown = { enabled: true, x: 0.76, y: 0.84, w: 260, h: 150, manualSize: true };
          } else if (kind === 'developer') {
            widgets.notes = { enabled: true, x: 0.24, y: 0.84, w: 300, h: 160, manualSize: true };
            widgets.quicklaunch = { enabled: true, x: 0.5, y: 0.84, w: 440, h: 160, manualSize: true };
            widgets.deepseek = { enabled: true, x: 0.78, y: 0.84, w: 250, h: 160, manualSize: true };
          }
          const current = state.spaces[state.spaceId] ?? emptySpace(state.spaceId, state.bg);
          return {
            ...layoutPatch(state, widgets, {}, 0),
            selectedCardId: null,
            cardSettingsOpen: false,
            spaces: {
              ...state.spaces,
              [state.spaceId]: {
                ...current,
                widgets,
                pages: {},
                activePage: 0,
                layouts: {
                  [state.layoutMode]: { widgets, pages: {}, activePage: 0 },
                },
              },
            },
          };
        }),

      setEngine: (id) => set((state) => ({ search: { ...state.search, engineId: id } })),
      addCustomEngine: (input) =>
        set((state) => {
          const clean = sanitizeCustomEngine(input);
          if (!clean) return {};
          const exists = state.search.customEngines.some((item) => item.id === clean.id);
          if (!exists && state.search.customEngines.length >= CUSTOM_ENGINE_LIMIT) return {};
          return {
            search: {
              ...state.search,
              customEngines: [...state.search.customEngines.filter((item) => item.id !== clean.id), clean],
              engineId: clean.id,
            },
          };
        }),
      removeCustomEngine: (id) =>
        set((state) => {
          const remaining = state.search.customEngines.filter((item) => item.id !== id);
          return {
            search: {
              ...state.search,
              customEngines: remaining,
              engineId:
                state.search.engineId === id || !hasKnownEngine(state.search.engineId, remaining)
                  ? 'bing'
                  : state.search.engineId,
              multiEngineIds: state.search.multiEngineIds.filter(
                (item) => item !== id && hasKnownEngine(item, remaining),
              ),
            },
          };
        }),

      setWeather: (patch) => set((state) => ({ weather: { ...state.weather, ...patch } })),
      setDeepSeek: (patch) =>
        set((state) => ({
          deepseek: {
            ...state.deepseek,
            ...patch,
            baseUrl:
              patch.baseUrl !== undefined
                ? normalizeDeepSeekBaseUrl(patch.baseUrl) ?? state.deepseek.baseUrl
                : state.deepseek.baseUrl,
          },
        })),
      setBilibili: (patch) => set((state) => ({ bilibili: { ...state.bilibili, ...patch } })),

      addQuick: (item) => set((state) => ({ quick: mergeQuick(state.quick, [item]) })),
      updateQuick: (id, patch) =>
        set((state) => ({
          quick: state.quick.map((item) => (item.id === id ? { ...item, ...patch } : item)),
        })),
      removeQuick: (id) =>
        set((state) => ({
          quick: state.quick.filter((item) => item.id !== id),
        })),

      addQuickFolder: (title) => {
        const clean = title.trim().slice(0, 24);
        if (!clean) return null;
        if (get().quickFolders.length >= 8) return null;
        const folder: QuickFolder = { id: uid('f'), title: clean };
        set((state) => ({ quickFolders: [...state.quickFolders, folder] }));
        return folder.id;
      },

      removeQuickFolder: (id) =>
        set((state) => ({
          quickFolders: state.quickFolders.filter((folder) => folder.id !== id),
          // 解散文件夹时里面的入口回到散装区，不会一起被删掉
          quick: state.quick.map((item) => (item.folder === id ? { ...item, folder: undefined } : item)),
        })),

      moveQuickToFolder: (itemId, folderId) =>
        set((state) => ({
          quick: state.quick.map((item) =>
            item.id === itemId ? { ...item, folder: folderId ?? undefined } : item,
          ),
        })),
      mergeLegacyQuick: async () => {
        const stored = await storageGet(LEGACY_QUICK_KEYS);
        const extra = LEGACY_QUICK_KEYS.flatMap((key, index) => coerceQuickList(stored[key], `k${index}`));
        if (extra.length === 0) return 0;
        const before = get().quick.length;
        const merged = mergeQuick(get().quick, extra);
        if (merged.length !== before) set({ quick: merged });
        // 迁移完就删旧键，否则用户删掉的入口下次启动会被重新灌回来
        await storageRemove(LEGACY_QUICK_KEYS);
        return merged.length - before;
      },

      dedupeQuick: () => {
        const current = get().quick;
        const next = dedupeQuickList(current);
        if (next.length !== current.length) set({ quick: next });
      },

      addNote: (text, kind = 'note') => {
        const clean = text.replace(/\r/g, '').trim().slice(0, NOTE_CHARS);
        if (!clean) return null;
        const note: Note = { id: uid('n'), text: clean, updatedAt: Date.now(), kind };
        set((state) => ({ notes: [note, ...state.notes].slice(0, NOTE_LIMIT) }));
        return note;
      },
      updateNote: (id, text) =>
        set((state) => ({
          notes: state.notes.map((note) =>
            note.id === id
              ? { ...note, text: text.slice(0, NOTE_CHARS), updatedAt: Date.now() }
              : note,
          ),
        })),
      toggleNote: (id) =>
        set((state) => ({
          notes: state.notes.map((note) =>
            note.id === id ? { ...note, done: !note.done, updatedAt: Date.now() } : note,
          ),
        })),
      removeNote: (id) => set((state) => ({ notes: state.notes.filter((note) => note.id !== id) })),

      addCountdown: (title, at) => {
        const clean = title.replace(/\r/g, '').trim().slice(0, 32);
        if (!clean || !Number.isFinite(at)) return false;
        if (get().countdowns.length >= 6) return false;
        const item: CountdownItem = { id: uid('c'), title: clean, at, createdAt: Date.now() };
        set((state) => ({ countdowns: [...state.countdowns, item] }));
        return true;
      },
      updateCountdown: (id, patch) =>
        set((state) => ({
          countdowns: state.countdowns.map((item) => {
            if (item.id !== id) return item;
            // 目标时间必须是合法时间戳，标题空着时沿用旧标题
            if (patch.at !== undefined && !Number.isFinite(patch.at)) return item;
            const title = patch.title !== undefined ? patch.title.trim().slice(0, 32) : item.title;
            return { ...item, ...patch, title: title || item.title };
          }),
        })),
      removeCountdown: (id) =>
        set((state) => ({ countdowns: state.countdowns.filter((item) => item.id !== id) })),

      addHabit: (title) => {
        const clean = title.replace(/\r/g, '').trim().slice(0, 20);
        if (!clean) return false;
        if (get().habits.length >= 6) return false;
        set((state) => ({ habits: [...state.habits, { id: uid('h'), title: clean, days: [] }] }));
        return true;
      },
      toggleHabit: (id) => {
        const today = dayKey(Date.now());
        set((state) => ({
          habits: state.habits.map((habit) => {
            if (habit.id !== id) return habit;
            const has = habit.days.includes(today);
            return { ...habit, days: has ? habit.days.filter((day) => day !== today) : [...habit.days, today] };
          }),
        }));
      },
      removeHabit: (id) => set((state) => ({ habits: state.habits.filter((habit) => habit.id !== id) })),

      setFocus: (patch) =>
        set((state) => {
          const minutes = Math.min(180, Math.max(1, Math.round(patch.minutes ?? state.focus.minutes)));
          const nextFocus: AppSettings['focus'] = {
            ...state.focus,
            minutes,
            ...(patch.deadline !== undefined ? { deadline: patch.deadline } : {}),
            ...(patch.running !== undefined ? { running: patch.running } : {}),
            ...(patch.left !== undefined ? { left: Math.max(0, Math.round(patch.left)) } : {}),
            ...(patch.rounds !== undefined ? { rounds: Math.max(0, Math.round(patch.rounds)) } : {}),
            ...(patch.finishedAt !== undefined ? { finishedAt: patch.finishedAt } : {}),
          };
          // 时长改了而调用方没有单独重置计时态时，剩余时间回到新时长
          if (patch.minutes !== undefined && patch.left === undefined && patch.running === undefined) {
            nextFocus.left = minutes * 60;
            nextFocus.deadline = null;
            nextFocus.running = false;
          }
          return { focus: nextFocus };
        }),

      addTodo: (text) => {
        const clean = text.replace(/\r/g, '').trim().slice(0, 120);
        if (!clean) return false;
        if (get().todo.length >= TODO_LIMIT) return false;
        const item: TodoItem = { id: uid('t'), text: clean, done: false, createdAt: Date.now() };
        set((state) => ({ todo: [item, ...state.todo] }));
        return true;
      },
      toggleTodo: (id) =>
        set((state) => ({
          todo: state.todo.map((item) => (item.id === id ? { ...item, done: !item.done } : item)),
        })),
      removeTodo: (id) => set((state) => ({ todo: state.todo.filter((item) => item.id !== id) })),
      clearDoneTodo: () => set((state) => ({ todo: state.todo.filter((item) => !item.done) })),

      setMotion: (value) => set({ motion: value }),
      setMotionSpeed: (value) => set({ motionSpeed: value }),
      setLocale: (value) => set({ locale: value }),
      dismissWelcome: () => set({ seenWelcome: true, onboardingVersion: Math.max(1, get().onboardingVersion) }),
      reopenWelcome: () => set({ seenWelcome: false, settingsOpen: false }),
      undo: () => undoHistory(),
      redo: () => redoHistory(),

      openSettings: (open) => set({ settingsOpen: open }),
      setDragging: (id) => set({ dragging: id }),

      pushToast: (toast) => {
        const now = Date.now();
        const duration = toast.tone === 'error' ? 6000 : 2400;
        const existing = toast.tone === 'error'
          ? get().toasts.find((item) => item.tone === 'error' && item.title === toast.title && now - (item.createdAt ?? 0) < 5000)
          : undefined;
        if (existing) {
          set((state) => ({
            toasts: state.toasts.map((item) =>
              item.id === existing.id ? { ...item, count: (item.count ?? 1) + 1, detail: toast.detail ?? item.detail } : item,
            ),
          }));
          const prevTimer = toastTimers.get(existing.id);
          if (prevTimer !== undefined) window.clearTimeout(prevTimer);
          toastTimers.set(existing.id, window.setTimeout(() => {
            toastTimers.delete(existing.id);
            set((state) => ({ toasts: state.toasts.filter((item) => item.id !== existing.id) }));
          }, duration));
          return;
        }
        const id = `${now}-${Math.random().toString(36).slice(2, 7)}`;
        set((state) => ({ toasts: [...state.toasts.slice(-1), { ...toast, id, createdAt: now, count: 1 }] }));
        toastTimers.set(id, window.setTimeout(() => {
          toastTimers.delete(id);
          set((state) => ({ toasts: state.toasts.filter((item) => item.id !== id) }));
        }, duration));
      },
      dismissToast: (id) => {
        const timer = toastTimers.get(id);
        if (timer !== undefined) {
          window.clearTimeout(timer);
          toastTimers.delete(id);
        }
        set((state) => ({ toasts: state.toasts.filter((item) => item.id !== id) }));
      },
      markHydrated: () =>
        set((state) => {
          const activePage = clampActivePageFor(state.widgets, state.pages, state.activePage);
          return {
            hydrated: true,
            ...layoutPatch(state, state.widgets, state.pages, activePage),
          };
        }),
    }),
    {
      name: 'lg.settings.v1',
      version: 12,
      storage: createJSONStorage(() => zustandStorage),
      // 版本没变时 zustand 不会走 migrate，这里再修一遍形状，坏数据不至于把首屏带崩
      merge: (persisted, current) => ({
        ...current,
        ...repairAppSettings(persisted, current),
      }),
      migrate: (persisted, version) => {
        const state = (persisted ?? {}) as Partial<AppSettings> & { notes?: unknown };
        const widgets = { ...DEFAULT_WIDGETS, ...(state.widgets ?? {}) };
        // v1.1 的默认布局在快捷入口变多后会互相压住；只挪动仍停在旧默认位、没被用户拖过的卡片
        if (version < 4) {
          const oldDefaults: Partial<Record<WidgetId, { x: number; y: number }>> = {
            clock: { x: 0.5, y: 0.25 },
            weather: { x: 0.16, y: 0.25 },
            deepseek: { x: 0.84, y: 0.25 },
            quicklaunch: { x: 0.5, y: 0.73 },
            notes: { x: 0.84, y: 0.62 },
          };
          (Object.keys(oldDefaults) as WidgetId[]).forEach((id) => {
            const current = widgets[id];
            const old = oldDefaults[id];
            if (!old || !current) return;
            if (Math.abs(current.x - old.x) < 0.002 && Math.abs(current.y - old.y) < 0.002) {
              widgets[id] = { ...current, x: DEFAULT_WIDGETS[id].x, y: DEFAULT_WIDGETS[id].y };
            }
          });
        }
        // v9：卡片从 5 张扩到 11 张，旧的散落坐标会和新卡重叠，统一按三行网格重排一次；
        // 只保留用户对各卡的显隐选择，尺寸回到新默认值。
        if (version < 9) {
          (Object.keys(DEFAULT_WIDGETS) as WidgetId[]).forEach((id) => {
            const previous = state.widgets?.[id];
            widgets[id] = {
              ...DEFAULT_WIDGETS[id],
              enabled: previous?.enabled ?? DEFAULT_WIDGETS[id].enabled,
            };
          });
        }
        // v10：再加 4 张卡（倒计时 / 进度 / 呼吸 / 打卡），整张网重排一次；
        // 同样只保留显隐，尺寸与坐标回到新默认，避免和旧卡互相压住。
        if (version < 10) {
          (Object.keys(DEFAULT_WIDGETS) as WidgetId[]).forEach((id) => {
            const previous = state.widgets?.[id];
            widgets[id] = {
              ...DEFAULT_WIDGETS[id],
              enabled: previous?.enabled ?? DEFAULT_WIDGETS[id].enabled,
            };
          });
          // 复制出来的副本不在默认清单里，别让升级把它们清掉
          Object.entries(state.widgets ?? {}).forEach(([id, pref]) => {
            if (!pref || id in DEFAULT_WIDGETS) return;
            (widgets as Record<string, WidgetPref>)[id] = { ...(pref as WidgetPref) };
          });
        }
        const quick = Array.isArray(state.quick) ? state.quick : DEFAULT_QUICK;
        const bg = { ...initialSettings.bg, ...(state.bg ?? {}) };
        // 量化线场已下线：旧存档切回夜景并清掉遗留字段
        if ((bg.mode as string) === 'flow') bg.mode = 'mesh';
        delete (bg as unknown as Record<string, unknown>).flowImage;
        delete (bg as unknown as Record<string, unknown>).flowLuminance;
        // 旧版默认手动模糊常见值为 19px，升级到 1.5 时收敛回自动透镜区间，避免继续像毛玻璃
        if (version < 7) {
          bg.blurOverride = null;
          bg.autoAdapt = true;
        }
        // v7 之前只有单张图片 / 单段视频：把它们收进资源库，渲染字段保持不变
        if (!Array.isArray(bg.images)) bg.images = [];
        if (!Array.isArray(bg.videos)) bg.videos = [];
        if (bg.images.length === 0 && bg.image) {
          bg.images = [{ id: 'i1', name: '原有背景', thumb: bg.image, luminance: bg.luminance }];
          bg.imageId = 'i1';
        }
        if (bg.videos.length === 0 && bg.videoName) {
          bg.videos = [
            { id: 'v1', name: bg.videoName, thumb: bg.videoPoster ?? '', luminance: bg.videoLuminance },
          ];
          bg.videoId = 'v1';
        }
        bg.schedule = { ...DEFAULT_SCHEDULE, ...(bg.schedule ?? {}) };
        if (typeof bg.videoSound !== 'boolean') bg.videoSound = false;
        if (typeof bg.muteWallpaperOnMusic !== 'boolean') bg.muteWallpaperOnMusic = true;
        if (typeof bg.videoDeferred !== 'boolean') bg.videoDeferred = false;
        if (!Number.isFinite(Number(bg.videoDeferredDelay))) bg.videoDeferredDelay = 10;
        bg.videoDeferredDelay = Math.min(60, Math.max(1, Math.round(Number(bg.videoDeferredDelay))));
        if (typeof bg.videoDeferredImage !== 'string' || !bg.videoDeferredImage) bg.videoDeferredImage = null;

        // v7 的便签是单个字符串；迁移成列表，第一段就是原来那段话
        // 先抹成 unknown：老版本存的是字符串，新类型是数组，只有运行时才能判断
        const notesValue: unknown = state.notes;
        let notes: Note[] = [];
        if (Array.isArray(notesValue)) {
          notes = (notesValue as Note[])
            .filter((note) => note && typeof note.text === 'string' && typeof note.id === 'string')
            // v10 起便签带形态：旧数据没有 kind，一律按「随手记」处理
            .map((note) => ({ ...note, kind: note.kind === 'task' ? 'task' : 'note' }));
        } else if (typeof notesValue === 'string' && notesValue.trim()) {
          notes = [{ id: uid('n'), text: notesValue.slice(0, NOTE_CHARS), updatedAt: Date.now(), kind: 'note' }];
        }

        const countdowns = Array.isArray(state.countdowns)
          ? (state.countdowns as CountdownItem[]).filter(
              (item) => item && typeof item.id === 'string' && typeof item.title === 'string' && Number.isFinite(item.at),
            )
          : [];
        const habits = Array.isArray(state.habits)
          ? (state.habits as HabitItem[]).filter(
              (item) => item && typeof item.id === 'string' && typeof item.title === 'string',
            ).map((item) => ({ ...item, days: Array.isArray(item.days) ? item.days.filter((d) => typeof d === 'string') : [] }))
          : [];
        const quickFolders = Array.isArray(state.quickFolders)
          ? (state.quickFolders as QuickFolder[]).filter((folder) => folder && typeof folder.id === 'string')
          : [];
        const widgetText =
          state.widgetText && typeof state.widgetText === 'object'
            ? Object.fromEntries(
                Object.entries(state.widgetText).filter(
                  ([key, value]) => key && typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value),
                ),
              )
            : {};

        // 单卡设置是后加的：老存档没有这个键；坏值直接丢掉，别让一条脏数据拖垮整张卡
        const cardOptions: CardOptionsMap = {};
        if (state.cardOptions && typeof state.cardOptions === 'object') {
          Object.entries(state.cardOptions).forEach(([key, value]) => {
            if (!key || !value || typeof value !== 'object') return;
            const raw = value as Record<string, unknown>;
            const next: CardOptions = {};
            if (typeof raw.radius === 'number' && Number.isFinite(raw.radius)) {
              next.radius = Math.min(32, Math.max(0, Math.round(raw.radius)));
            }
            if (typeof raw.glass === 'number' && Number.isFinite(raw.glass)) {
              next.glass = Math.min(1.6, Math.max(0.35, Math.round(raw.glass * 100) / 100));
            }
            if (typeof raw.border === 'boolean') next.border = raw.border;
            if (typeof raw.clock24 === 'boolean') next.clock24 = raw.clock24;
            if (typeof raw.clockSeconds === 'boolean') next.clockSeconds = raw.clockSeconds;
            if (raw.weekStart === 'mon' || raw.weekStart === 'sun') next.weekStart = raw.weekStart;
            if (Object.keys(next).length) cardOptions[key] = next;
          });
        }

        const search = { ...initialSettings.search, ...(state.search ?? {}) };
        search.multi = state.search?.multi === true;
        search.multiEngineIds = Array.isArray(state.search?.multiEngineIds)
          ? [...new Set(state.search.multiEngineIds.filter((id): id is string => typeof id === 'string' && !!id))].slice(0, 4)
          : [...initialSettings.search.multiEngineIds];
        if (search.multiEngineIds.length === 0) search.multiEngineIds = [...initialSettings.search.multiEngineIds];

        const migrated: AppSettings = {
          ...initialSettings,
          ...state,
          bg,
          text: { ...initialSettings.text, ...(state.text ?? {}) },
          widgetText,
          cardOptions,
          widgets,
          search,
          effects: {
            ...initialSettings.effects,
            ...(state.effects ?? {}),
            // v11 新增：旧数据没有这个键，统一回到玻璃容器
            cardFrame: state.effects?.cardFrame === 'bare' ? 'bare' : 'glass',
          },
          cardTools: { ...initialSettings.cardTools, ...(state.cardTools ?? {}) },
          editMode: state.editMode ?? false,
          weather: { ...initialSettings.weather, ...(state.weather ?? {}) },
          deepseek: { ...initialSettings.deepseek, ...(state.deepseek ?? {}) },
          bilibili: { ...initialSettings.bilibili, ...(state.bilibili ?? {}) },
          quick,
          quickFolders,
          notes,
          todo: Array.isArray(state.todo) ? state.todo : [],
          countdowns,
          habits,
          focus: {
            minutes: clampMinutes(state.focus?.minutes),
            deadline: Number.isFinite(state.focus?.deadline) ? (state.focus?.deadline as number) : null,
            running: state.focus?.running === true,
            left: Number.isFinite(state.focus?.left) ? Math.max(0, Math.round(state.focus?.left as number)) : clampMinutes(state.focus?.minutes) * 60,
            rounds: Number.isFinite(state.focus?.rounds) ? Math.max(0, Math.round(state.focus?.rounds as number)) : 0,
            finishedAt: Number.isFinite(state.focus?.finishedAt) ? (state.focus?.finishedAt as number) : 0,
          },
          pages:
            state.pages && typeof state.pages === 'object'
              ? Object.fromEntries(
                  Object.entries(state.pages).filter(
                    (entry): entry is [string, number] => !!entry[0] && typeof entry[1] === 'number' && Number.isFinite(entry[1]),
                  ),
                )
              : {},
          activePage: typeof state.activePage === 'number' && Number.isFinite(state.activePage) ? Math.max(0, Math.floor(state.activePage)) : 0,
          motion: state.motion ?? 'system',
          motionSpeed: state.motionSpeed ?? 'normal',
          locale: state.locale ?? 'auto',
          seenWelcome: state.seenWelcome ?? false,
          onboardingVersion: isFiniteNumber((state as { onboardingVersion?: unknown }).onboardingVersion)
            ? Math.max(0, Math.round(Number((state as { onboardingVersion?: unknown }).onboardingVersion)))
            : 1,
          showDock: state.showDock === true,
          showPager: state.showPager === true,
          autoFit: state.autoFit !== false,
          showBrand: state.showBrand !== false,
        };
        void version;
        return migrated;
      },
      partialize: (state) => {
        const liveSpaces = syncCurrentSpace(state, state.widgets, state.pages, state.activePage);
        const settings: AppSettings = {
          bg: state.bg,
          text: state.text,
          widgetText: state.widgetText,
          cardOptions: state.cardOptions,
          widgets: state.widgets,
          pages: state.pages,
          activePage: state.activePage,
          spaceId: state.spaceId,
          spaces: Object.fromEntries(
            (Object.entries(liveSpaces) as Array<[SpaceId, SpaceData]>).map(([id, space]) => [id, space]),
          ) as Record<SpaceId, SpaceData>,
          accent: state.accent,
          layoutMode: state.layoutMode,
          theme: state.theme,
          themeTokens: state.themeTokens,
          zen: state.zen,
          search: state.search,
          effects: state.effects,
          cardTools: state.cardTools,
          editMode: state.editMode,
          weather: state.weather,
          deepseek: state.deepseek,
          bilibili: state.bilibili,
          quick: state.quick,
          quickFolders: state.quickFolders,
          notes: state.notes,
          todo: state.todo,
          countdowns: state.countdowns,
          habits: state.habits,
          focus: state.focus,
          motion: state.motion,
          motionSpeed: state.motionSpeed,
          locale: state.locale,
          seenWelcome: state.seenWelcome,
          onboardingVersion: state.onboardingVersion,
          showDock: state.showDock,
          showPager: state.showPager,
          autoFit: state.autoFit,
          showBrand: state.showBrand,
        };
        return settings;
      },
      onRehydrateStorage: () => (state, error) => {
        if (error) {
          // 存档整体损坏（比如 JSON 被截断）：别让首屏一直停在加载态，用默认设置先亮起来
          console.warn('[lg] 读取本地配置失败，已回退到默认设置', error);
          queueMicrotask(() => useAppStore.setState({ hydrated: true }));
          return;
        }
        state?.markHydrated();
      },
    },
  ),
);


/* ------------------------------------------------------------------ */
/* 撤销 / 重做                                                         */
/* ------------------------------------------------------------------ */

export const HISTORY_LIMIT = 30;
/** 连续拖动、滑杆、输入合并成一笔的静默窗口 */
const HISTORY_IDLE_MS = 520;

/**
 * 只记录用户可感知、可安全回放的设置。
 * 壁纸资源的删除会同步删 IndexedDB 里的视频，单靠快照回不来，所以不放进历史；
 * 这类不可逆操作走确认弹窗。
 */
const HISTORY_KEYS = [
  'widgets',
  'pages',
  'activePage',
  'spaceId',
  'spaces',
  'accent',
  'layoutMode',
  'theme',
  'themeTokens',
  'widgetText',
  'cardOptions',
  'text',
  'search',
  'effects',
  'cardTools',
  'weather',
  'deepseek',
  'bilibili',
  'quick',
  'quickFolders',
  'notes',
  'todo',
  'countdowns',
  'habits',
  'focus',
  'motion',
  'motionSpeed',
] as const;

type HistoryKey = (typeof HISTORY_KEYS)[number];

/** 背景只记录用户可控字段；图片/视频资源列表与解析后的亮度、poster 不进快照，避免历史里重复存大图 */
const HISTORY_BG_KEYS = [
  'mode',
  'imageId',
  'videoId',
  'dim',
  'grain',
  'autoAdapt',
  'blurOverride',
  'schedule',
  'carousel',
  'preset',
  'videoSound',
  'muteWallpaperOnMusic',
  'videoDeferred',
  'videoDeferredDelay',
  'videoDeferredImage',
] as const;

type HistoryBg = Pick<AppSettings['bg'], (typeof HISTORY_BG_KEYS)[number]>;
type HistorySnapshot = Pick<AppSettings, HistoryKey> & { bg: HistoryBg };

function bgSnapshotOf(bg: AppSettings['bg']): HistoryBg {
  const out = {} as HistoryBg;
  for (const key of HISTORY_BG_KEYS) {
    (out as unknown as Record<string, unknown>)[key] = key === 'preset' ? (bg.preset ?? null) : bg[key];
  }
  return out;
}

function snapshotOf(state: AppSettings): HistorySnapshot {
  const snapshot = {} as HistorySnapshot;
  for (const key of HISTORY_KEYS) {
    (snapshot as unknown as Record<string, unknown>)[key] = structuredCloneSafe(state[key]);
  }
  snapshot.bg = structuredCloneSafe(bgSnapshotOf(state.bg));
  return snapshot;
}

/** 天气每次刷新都会换 label（定位/地名回填），专注计时 tick 也不是用户操作，这些字段按语义比较 */
function sameHistoryValue(key: HistoryKey, previous: unknown, current: unknown): boolean {
  if (previous === current) return true;
  if (key === 'weather') {
    const a = previous as AppSettings['weather'];
    const b = current as AppSettings['weather'];
    return a.useGeo === b.useGeo && a.city === b.city && a.lat === b.lat && a.lon === b.lon;
  }
  if (key === 'focus') {
    const a = previous as AppSettings['focus'];
    const b = current as AppSettings['focus'];
    return a.minutes === b.minutes && a.running === b.running && a.rounds === b.rounds;
  }
  try {
    return JSON.stringify(previous) === JSON.stringify(current);
  } catch {
    return false;
  }
}

function sameHistoryBg(a: HistoryBg, b: HistoryBg): boolean {
  for (const key of HISTORY_BG_KEYS) {
    if (a[key] === b[key]) continue;
    if (key === 'schedule' || key === 'carousel') {
      try {
        if (JSON.stringify(a[key]) === JSON.stringify(b[key])) continue;
      } catch {
        // 无法序列化时按变化处理
      }
    }
    return false;
  }
  return true;
}

const undoStack: HistorySnapshot[] = [];
const redoStack: HistorySnapshot[] = [];
let pendingBefore: HistorySnapshot | null = null;
let pendingTimer: number | null = null;
let applyingHistory = false;
let silentLayout = false;
let historyReady = useAppStore.getState().hydrated;
let lastSnapshot = snapshotOf(useAppStore.getState());
/** 上一次见到的原始 state 引用；只有引用变化的键才重新克隆/比较 */
const lastRefs = new Map<HistoryKey, unknown>();
let lastBgRef: AppSettings['bg'] | null = null;

function resetHistoryBaseline(state: AppSettings): void {
  lastSnapshot = snapshotOf(state);
  for (const key of HISTORY_KEYS) lastRefs.set(key, state[key]);
  lastBgRef = state.bg;
}
resetHistoryBaseline(useAppStore.getState());

/** 增量生成下一份历史快照：未变化的键直接复用旧快照的对象引用 */
function advanceHistorySnapshot(state: AppSettings): HistorySnapshot {
  let next: HistorySnapshot | null = null;
  const editable = (): HistorySnapshot => {
    if (!next) next = { ...lastSnapshot };
    return next;
  };
  for (const key of HISTORY_KEYS) {
    const raw = state[key];
    if (raw === lastRefs.get(key)) continue;
    lastRefs.set(key, raw);
    if (sameHistoryValue(key, lastSnapshot[key], raw)) continue;
    (editable() as unknown as Record<string, unknown>)[key] = structuredCloneSafe(raw);
  }
  if (state.bg !== lastBgRef) {
    lastBgRef = state.bg;
    const candidate = bgSnapshotOf(state.bg);
    if (!sameHistoryBg(lastSnapshot.bg, candidate)) {
      editable().bg = structuredCloneSafe(candidate);
    }
  }
  return next ?? lastSnapshot;
}

function syncHistoryFlags() {
  const next = {
    canUndo: historyReady && (pendingBefore !== null || undoStack.length > 0),
    canRedo: historyReady && redoStack.length > 0,
    undoCount: undoStack.length + (pendingBefore ? 1 : 0),
    redoCount: redoStack.length,
  };
  const current = useAppStore.getState().history;
  if (
    current.canUndo === next.canUndo &&
    current.canRedo === next.canRedo &&
    current.undoCount === next.undoCount &&
    current.redoCount === next.redoCount
  ) {
    return;
  }
  useAppStore.setState({ history: next });
}

function clearPendingTimer() {
  if (pendingTimer === null) return;
  window.clearTimeout(pendingTimer);
  pendingTimer = null;
}

function commitPending() {
  clearPendingTimer();
  if (!pendingBefore) return;
  undoStack.push(pendingBefore);
  pendingBefore = null;
  if (undoStack.length > HISTORY_LIMIT) undoStack.splice(0, undoStack.length - HISTORY_LIMIT);
  syncHistoryFlags();
}

function scheduleHistoryCommit() {
  clearPendingTimer();
  pendingTimer = window.setTimeout(() => {
    pendingTimer = null;
    commitPending();
  }, HISTORY_IDLE_MS);
}

function applyHistorySnapshot(snapshot: HistorySnapshot) {
  applyingHistory = true;
  try {
    const current = useAppStore.getState();
    const { bg: bgSnapshot, ...historyFields } = snapshot;
    const restoredBg: AppSettings['bg'] = {
      ...current.bg,
      ...structuredCloneSafe(bgSnapshot),
    };
    useAppStore.setState({
      ...historyFields,
      bg: restoredBg,
      // 撤销可能把当前选中的副本删掉，先收起单卡设置，避免面板指向不存在的卡
      selectedCardId: null,
      cardSettingsOpen: false,
    });
    // 按恢复后的模式/选中资源重新解析当前图片、视频与亮度
    useAppStore.getState().syncBackground();
  } finally {
    applyingHistory = false;
    resetHistoryBaseline(useAppStore.getState());
  }
}

function flushHistory() {
  clearPendingTimer();
  commitPending();
}

function undoHistory() {
  if (!historyReady) return;
  flushHistory();
  if (undoStack.length === 0) {
    useAppStore.getState().pushToast({ title: '没有可撤销的操作', tone: 'info' });
    syncHistoryFlags();
    return;
  }
  const current = snapshotOf(useAppStore.getState());
  const previous = undoStack.pop();
  if (!previous) return;
  redoStack.push(current);
  if (redoStack.length > HISTORY_LIMIT) redoStack.splice(0, redoStack.length - HISTORY_LIMIT);
  applyHistorySnapshot(previous);
  syncHistoryFlags();
  useAppStore.getState().pushToast({
    title: '已撤销',
    detail: undoStack.length > 0 ? `还可以再撤销 ${undoStack.length} 步` : '回到最初的设置',
    tone: 'info',
  });
}

function redoHistory() {
  if (!historyReady) return;
  flushHistory();
  if (redoStack.length === 0) {
    useAppStore.getState().pushToast({ title: '没有可重做的操作', tone: 'info' });
    syncHistoryFlags();
    return;
  }
  const current = snapshotOf(useAppStore.getState());
  const next = redoStack.pop();
  if (!next) return;
  undoStack.push(current);
  if (undoStack.length > HISTORY_LIMIT) undoStack.splice(0, undoStack.length - HISTORY_LIMIT);
  applyHistorySnapshot(next);
  syncHistoryFlags();
  useAppStore.getState().pushToast({
    title: '已重做',
    detail: redoStack.length > 0 ? `还可以再重做 ${redoStack.length} 步` : '已经回到最新状态',
    tone: 'info',
  });
}

/** 只记录真正改变历史字段的那一笔；打开设置、选中卡片、Toast 不会进历史 */
const unsubscribeHistory = useAppStore.subscribe((state) => {
  if (!historyReady) {
    if (state.hydrated) {
      historyReady = true;
      resetHistoryBaseline(state);
      syncHistoryFlags();
    }
    return;
  }
  if (applyingHistory) return;
  if (silentLayout) {
    // resize 自动重排只更新基线，不写入撤销栈，也不干扰用户后续 Ctrl+Z
    resetHistoryBaseline(state);
    return;
  }
  const next = advanceHistorySnapshot(state);
  if (next === lastSnapshot) return;
  const previous = lastSnapshot;
  lastSnapshot = next;
  if (!pendingBefore) pendingBefore = previous;
  // 新改动一旦发生，旧的重做分支就失效
  redoStack.length = 0;
  scheduleHistoryCommit();
  syncHistoryFlags();
});

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    unsubscribeHistory();
    clearPendingTimer();
  });
}

