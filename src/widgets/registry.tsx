import { lazy, type ComponentType } from 'react';
import { ClockWidget } from './ClockWidget';
import { WeatherWidget } from './WeatherWidget';
import { DeepSeekWidget } from './DeepSeekWidget';
import { QuickLaunchWidget } from './QuickLaunchWidget';
import { NotesWidget } from './NotesWidget';
import { BilibiliWidget } from './BilibiliWidget';
import { DownloadsWidget } from './DownloadsWidget';
import { TodoWidget } from './TodoWidget';
import { CalendarWidget } from './CalendarWidget';
import { FocusWidget } from './FocusWidget';
const WorldClockWidget = lazy(() => import('./WorldClockWidget').then((m) => ({ default: m.WorldClockWidget })));
import { CountdownWidget } from './CountdownWidget';
import { ProgressWidget } from './ProgressWidget';
import { BreatheWidget } from './BreatheWidget';
import { HabitWidget } from './HabitWidget';
const TopSitesWidget = lazy(() => import('./TopSitesWidget').then((m) => ({ default: m.TopSitesWidget })));
const BookmarksWidget = lazy(() => import('./BookmarksWidget').then((m) => ({ default: m.BookmarksWidget })));
const RecentTabsWidget = lazy(() => import('./RecentTabsWidget').then((m) => ({ default: m.RecentTabsWidget })));
const QuoteWidget = lazy(() => import('./QuoteWidget').then((m) => ({ default: m.QuoteWidget })));
const MoonWidget = lazy(() => import('./MoonWidget').then((m) => ({ default: m.MoonWidget })));
const SunWidget = lazy(() => import('./SunWidget').then((m) => ({ default: m.SunWidget })));
const WaterWidget = lazy(() => import('./WaterWidget').then((m) => ({ default: m.WaterWidget })));
const MoodWidget = lazy(() => import('./MoodWidget').then((m) => ({ default: m.MoodWidget })));
const WordWidget = lazy(() => import('./WordWidget').then((m) => ({ default: m.WordWidget })));
const AnniversaryWidget = lazy(() => import('./AnniversaryWidget').then((m) => ({ default: m.AnniversaryWidget })));
const CalcWidget = lazy(() => import('./CalcWidget').then((m) => ({ default: m.CalcWidget })));
const PasswordWidget = lazy(() => import('./PasswordWidget').then((m) => ({ default: m.PasswordWidget })));
const AmbientWidget = lazy(() => import('./AmbientWidget').then((m) => ({ default: m.AmbientWidget })));
const FrameWidget = lazy(() => import('./FrameWidget').then((m) => ({ default: m.FrameWidget })));
const FolderWidget = lazy(() => import('./FolderWidget').then((m) => ({ default: m.FolderWidget })));
const ActionWidget = lazy(() => import('./ActionWidget').then((m) => ({ default: m.ActionWidget })));
const MusicWidget = lazy(() => import('./MusicWidget').then((m) => ({ default: m.MusicWidget })));
import { CUSTOM_WIDGETS } from './custom';

export interface WidgetMeta {
  id: string;
  label: string;
  component: ComponentType;
  /** 默认尺寸与缩放上下限（px）；边角拉伸时按此夹取 */
  defaultW: number;
  defaultH: number;
  minW: number;
  minH: number;
  maxWidth: number;
  maxH: number;
  /** 自定义卡片的初始中心坐标；内置卡片用 store 里的默认布局 */
  defaultX?: number;
  defaultY?: number;
  /** 默认是否启用；缺省为启用（自定义卡片可设为 false，让用户自行打开） */
  defaultEnabled?: boolean;
}

/**
 * 组件注册表：新增小组件只改这里 + 组件文件。
 * enabled/x/y 由 store 的 widgets 字段管理，缺省即自动补位。
 * 三方/自定义卡片放到 widgets/custom，见 docs/custom-widgets.md。
 *
 * 前 15 张是默认布局里的卡；后 16 张放进「卡片库」，默认关闭，
 * 避免 1410×805 的首屏被塞满。打开后可用编辑模式里的「自动整理」排开。
 */
export const BUILTIN_WIDGETS: WidgetMeta[] = [
  { id: 'weather', label: '实时天气', component: WeatherWidget, defaultW: 250, defaultH: 150, minW: 210, minH: 128, maxWidth: 460, maxH: 900 },
  { id: 'clock', label: '时间日期', component: ClockWidget, defaultW: 360, defaultH: 115, minW: 230, minH: 96, maxWidth: 900, maxH: 320 },
  { id: 'deepseek', label: 'DeepSeek 状态', component: DeepSeekWidget, defaultW: 225, defaultH: 164, minW: 198, minH: 140, maxWidth: 420, maxH: 900 },
  { id: 'countdown', label: '倒计时', component: CountdownWidget, defaultW: 200, defaultH: 135, minW: 168, minH: 120, maxWidth: 420, maxH: 900 },
  { id: 'todo', label: '待办清单', component: TodoWidget, defaultW: 185, defaultH: 135, minW: 160, minH: 116, maxWidth: 380, maxH: 900 },
  { id: 'bilibili', label: '哔哩哔哩', component: BilibiliWidget, defaultW: 235, defaultH: 148, minW: 205, minH: 132, maxWidth: 460, maxH: 900 },
  { id: 'notes', label: '便签', component: NotesWidget, defaultW: 200, defaultH: 130, minW: 172, minH: 116, maxWidth: 480, maxH: 900 },
  { id: 'calendar', label: '日历', component: CalendarWidget, defaultW: 210, defaultH: 140, minW: 190, minH: 132, maxWidth: 400, maxH: 900 },
  { id: 'downloads', label: '最近下载', component: DownloadsWidget, defaultW: 175, defaultH: 125, minW: 150, minH: 110, maxWidth: 400, maxH: 900 },
  { id: 'quicklaunch', label: '快捷启动', component: QuickLaunchWidget, defaultW: 440, defaultH: 165, minW: 300, minH: 150, maxWidth: 980, maxH: 900 },
  { id: 'focus', label: '专注计时', component: FocusWidget, defaultW: 185, defaultH: 120, minW: 162, minH: 108, maxWidth: 340, maxH: 900 },
  { id: 'progress', label: '今日进度', component: ProgressWidget, defaultW: 200, defaultH: 150, minW: 174, minH: 128, maxWidth: 420, maxH: 900 },
  { id: 'breathe', label: '呼吸引导', component: BreatheWidget, defaultW: 175, defaultH: 130, minW: 152, minH: 116, maxWidth: 320, maxH: 900 },
  { id: 'habit', label: '习惯打卡', component: HabitWidget, defaultW: 210, defaultH: 140, minW: 184, minH: 126, maxWidth: 420, maxH: 900 },
  { id: 'worldclock', label: '世界时钟', component: WorldClockWidget, defaultW: 230, defaultH: 170, minW: 200, minH: 150, maxWidth: 380, maxH: 900 },

  /* ---- 卡片库：默认关闭 ---- */
  { id: 'quote', label: '每日一言', component: QuoteWidget, defaultW: 250, defaultH: 145, minW: 208, minH: 120, maxWidth: 460, maxH: 900 },
  { id: 'moon', label: '月相', component: MoonWidget, defaultW: 210, defaultH: 140, minW: 182, minH: 124, maxWidth: 380, maxH: 900 },
  { id: 'sun', label: '日出日落', component: SunWidget, defaultW: 220, defaultH: 160, minW: 190, minH: 140, maxWidth: 400, maxH: 900 },
  { id: 'water', label: '喝水', component: WaterWidget, defaultW: 205, defaultH: 140, minW: 178, minH: 124, maxWidth: 380, maxH: 900 },
  { id: 'mood', label: '心情', component: MoodWidget, defaultW: 230, defaultH: 150, minW: 198, minH: 132, maxWidth: 400, maxH: 900 },
  { id: 'word', label: '每日一词', component: WordWidget, defaultW: 225, defaultH: 155, minW: 192, minH: 132, maxWidth: 420, maxH: 900 },
  { id: 'anniversary', label: '纪念日', component: AnniversaryWidget, defaultW: 235, defaultH: 168, minW: 200, minH: 146, maxWidth: 420, maxH: 900 },
  { id: 'calc', label: '计算器', component: CalcWidget, defaultW: 200, defaultH: 235, minW: 172, minH: 200, maxWidth: 340, maxH: 460 },
  { id: 'password', label: '密码生成', component: PasswordWidget, defaultW: 235, defaultH: 172, minW: 200, minH: 150, maxWidth: 400, maxH: 320 },
  { id: 'ambient', label: '氛围声', component: AmbientWidget, defaultW: 245, defaultH: 152, minW: 210, minH: 132, maxWidth: 420, maxH: 300 },
  { id: 'frame', label: '相框', component: FrameWidget, defaultW: 240, defaultH: 170, minW: 170, minH: 120, maxWidth: 900, maxH: 900 },
  { id: 'folder', label: '文件夹', component: FolderWidget, defaultW: 245, defaultH: 180, minW: 205, minH: 150, maxWidth: 460, maxH: 900 },
  { id: 'action', label: '动作按钮', component: ActionWidget, defaultW: 300, defaultH: 190, minW: 240, minH: 158, maxWidth: 560, maxH: 900 },
  { id: 'topsites', label: '常去网站', component: TopSitesWidget, defaultW: 225, defaultH: 160, minW: 192, minH: 138, maxWidth: 420, maxH: 900 },
  { id: 'bookmarks', label: '书签', component: BookmarksWidget, defaultW: 235, defaultH: 175, minW: 200, minH: 148, maxWidth: 440, maxH: 900 },
  { id: 'recent', label: '最近标签', component: RecentTabsWidget, defaultW: 245, defaultH: 178, minW: 205, minH: 150, maxWidth: 460, maxH: 900 },
  { id: 'music', label: '音乐', component: MusicWidget, defaultW: 312, defaultH: 190, minW: 220, minH: 96, maxWidth: 640, maxH: 460 },
];

/** 内置 + 自定义：顺序决定 DOM 顺序，不影响绝对定位布局 */
export const WIDGETS: WidgetMeta[] = [...BUILTIN_WIDGETS, ...CUSTOM_WIDGETS];

export function findWidget(id: string): WidgetMeta | undefined {
  return WIDGETS.find((item) => item.id === id);
}
