import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { zustandStorage } from '../lib/storage';
import { dayKey } from './useAppStore';

/**
 * 桌面小数据：喝水、心情、纪念日、动作按钮、提醒。
 * 和 useAppStore（外观 / 布局 / 便签）分开存，主配置不会被高频打卡数据反复重写。
 */

export type MoodScore = 1 | 2 | 3 | 4 | 5;

export interface MoodEntry {
  day: string;
  score: MoodScore;
}

export interface AnniversaryItem {
  id: string;
  title: string;
  /** YYYY-MM-DD；按年重复时只取月日 */
  date: string;
  yearly: boolean;
}

export type ActionKind = 'wallpaper' | 'url' | 'builtin' | 'protocol' | 'copy';

export type BuiltinAction =
  | 'focus-start'
  | 'focus-reset'
  | 'settings'
  | 'edit'
  | 'quote'
  | 'ambient'
  | 'day-night'
  | 'reload'
  | 'breathe';

export interface ActionItem {
  id: string;
  label: string;
  kind: ActionKind;
  /** URL / 协议 / 文本；wallpaper 与 builtin 使用固定值 */
  value: string;
  builtin?: BuiltinAction;
  /** 图标键，见 ActionWidget 的 ICONS */
  icon: string;
  tone?: 'gold' | 'mint' | 'rose' | 'ice';
}

export interface ReminderItem {
  id: string;
  label: string;
  /** HH:mm，24 小时制 */
  time: string;
  days: 'daily' | 'workday' | 'once';
  /** days=once 时的日期 YYYY-MM-DD */
  date?: string;
  enabled: boolean;
  /** 已经提醒过的日期，避免同一分钟重复弹 */
  lastFired?: string;
  tone?: 'gold' | 'mint' | 'rose' | 'ice';
}

interface WaterState {
  day: string;
  cups: number;
  goal: number;
}

interface DeskState {
  water: WaterState;
  moods: MoodEntry[];
  anniversaries: AnniversaryItem[];
  actions: ActionItem[];
  reminders: ReminderItem[];
  /** 每日一言的手动偏移，0 表示按日期取 */
  quoteShift: number;
  /** 每日一词的手动偏移 */
  wordShift: number;
  /** 完成的专注轮次时间戳，用于本周统计 */
  focusLog: number[];
  /** 文件夹卡片当前浏览的本地目录 */
  folder: { key: string; name: string } | null;
}

interface DeskActions {
  addWater: () => void;
  resetWater: () => void;
  setWaterGoal: (goal: number) => void;
  setMood: (score: MoodScore) => void;
  addAnniversary: (title: string, date: string, yearly: boolean) => boolean;
  removeAnniversary: (id: string) => void;
  addAction: (input: Omit<ActionItem, 'id'>) => boolean;
  updateAction: (id: string, patch: Partial<Omit<ActionItem, 'id'>>) => void;
  removeAction: (id: string) => void;
  addReminder: (input: Omit<ReminderItem, 'id'>) => boolean;
  updateReminder: (id: string, patch: Partial<Omit<ReminderItem, 'id'>>) => void;
  removeReminder: (id: string) => void;
  markReminderFired: (id: string, day: string) => void;
  shuffleQuote: () => void;
  nextWord: () => void;
  logFocus: () => void;
  setFolder: (folder: { key: string; name: string } | null) => void;
}

export const ACTION_LIMIT = 6;
export const REMINDER_LIMIT = 8;
export const ANNIVERSARY_LIMIT = 8;
export const MOOD_DAYS = 30;
export const FOCUS_LOG_LIMIT = 400;

const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;

/** 时间字符串校验：非法值一律回到 09:00，防止 UI 出现 NaN */
export const clampTime = (value: string): string => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return '09:00';
  const hour = Math.min(23, Math.max(0, Number(match[1])));
  const minute = Math.min(59, Math.max(0, Number(match[2])));
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
};

export const clampDate = (value: string): string => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return dayKey(Date.now());
  const parsed = new Date(`${value}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dayKey(Date.now());
  // 2026-02-31 这类不存在的日期会被 Date 悄悄滚到下个月，回读年月日确认一下
  const sameDay =
    parsed.getFullYear() === Number(value.slice(0, 4)) &&
    parsed.getMonth() === Number(value.slice(5, 7)) - 1 &&
    parsed.getDate() === Number(value.slice(8, 10));
  return sameDay ? value : dayKey(Date.now());
};

const DEFAULT_ACTIONS: ActionItem[] = [
  { id: 'a1', label: '换一张壁纸', kind: 'wallpaper', value: 'next', icon: 'sparkle', tone: 'gold' },
  { id: 'a2', label: '开始专注', kind: 'builtin', value: 'focus-start', builtin: 'focus-start', icon: 'timer', tone: 'mint' },
  { id: 'a3', label: '系统显示设置', kind: 'protocol', value: 'ms-settings:display', icon: 'sliders', tone: 'ice' },
];

const DEFAULT_REMINDERS: ReminderItem[] = [
  { id: 'r1', label: '快到 12 点了，起来走两步', time: '11:50', days: 'daily', enabled: false, tone: 'gold' },
];

const initial: DeskState = {
  water: { day: dayKey(Date.now()), cups: 0, goal: 8 },
  moods: [],
  anniversaries: [],
  actions: DEFAULT_ACTIONS,
  reminders: DEFAULT_REMINDERS,
  quoteShift: 0,
  wordShift: 0,
  focusLog: [],
  folder: null,
};

/** 跨天自动归零：只读不写，写回交给 addWater / resetWater */
export function waterToday(water: WaterState): number {
  return water.day === dayKey(Date.now()) ? water.cups : 0;
}

export const useDeskStore = create<DeskState & DeskActions>()(
  persist(
    (set, get) => ({
      ...initial,

      addWater: () =>
        set((state) => {
          const today = dayKey(Date.now());
          const cups = state.water.day === today ? state.water.cups : 0;
          return { water: { ...state.water, day: today, cups: Math.min(state.water.goal, cups + 1) } };
        }),

      resetWater: () => set((state) => ({ water: { ...state.water, day: dayKey(Date.now()), cups: 0 } })),

      setWaterGoal: (goal) =>
        set((state) => ({ water: { ...state.water, goal: Math.min(16, Math.max(4, Math.round(goal))) } })),

      setMood: (score) =>
        set((state) => {
          const today = dayKey(Date.now());
          const rest = state.moods.filter((item) => item.day !== today);
          return { moods: [...rest, { day: today, score }].slice(-MOOD_DAYS) };
        }),

      addAnniversary: (title, date, yearly) => {
        const clean = title.replace(/\r/g, '').trim().slice(0, 24);
        if (!clean) return false;
        if (get().anniversaries.length >= ANNIVERSARY_LIMIT) return false;
        set((state) => ({
          anniversaries: [...state.anniversaries, { id: uid('an'), title: clean, date: clampDate(date), yearly }],
        }));
        return true;
      },

      removeAnniversary: (id) =>
        set((state) => ({ anniversaries: state.anniversaries.filter((item) => item.id !== id) })),

      addAction: (input) => {
        const label = input.label.trim().slice(0, 18);
        if (!label) return false;
        if (get().actions.length >= ACTION_LIMIT) return false;
        set((state) => ({ actions: [...state.actions, { ...input, id: uid('ac'), label }] }));
        return true;
      },

      updateAction: (id, patch) =>
        set((state) => ({
          actions: state.actions.map((item) => (item.id === id ? { ...item, ...patch } : item)),
        })),

      removeAction: (id) => set((state) => ({ actions: state.actions.filter((item) => item.id !== id) })),

      addReminder: (input) => {
        const label = input.label.trim().slice(0, 28);
        if (!label) return false;
        if (get().reminders.length >= REMINDER_LIMIT) return false;
        set((state) => ({
          reminders: [
            ...state.reminders,
            { ...input, id: uid('rm'), label, time: clampTime(input.time), lastFired: undefined },
          ],
        }));
        return true;
      },

      updateReminder: (id, patch) =>
        set((state) => ({
          reminders: state.reminders.map((item) =>
            item.id === id
              ? {
                  ...item,
                  ...patch,
                  ...(patch.time ? { time: clampTime(patch.time) } : {}),
                  ...(patch.date ? { date: clampDate(patch.date) } : {}),
                  // 改时间后清掉「今天已提醒」，否则当天不会响
                  ...(patch.time || patch.enabled ? { lastFired: undefined } : {}),
                }
              : item,
          ),
        })),

      removeReminder: (id) => set((state) => ({ reminders: state.reminders.filter((item) => item.id !== id) })),

      markReminderFired: (id, day) =>
        set((state) => ({
          reminders: state.reminders.map((item) => (item.id === id ? { ...item, lastFired: day } : item)),
        })),

      shuffleQuote: () => set((state) => ({ quoteShift: (state.quoteShift + 1) % 997 })),

      nextWord: () => set((state) => ({ wordShift: (state.wordShift + 1) % 997 })),

      logFocus: () =>
        set((state) => ({ focusLog: [...state.focusLog, Date.now()].slice(-FOCUS_LOG_LIMIT) })),

      setFolder: (folder) => set({ folder }),
    }),
    {
      name: 'lg.desk.v1',
      version: 1,
      storage: createJSONStorage(() => zustandStorage),
      migrate: (persisted) => {
        const raw = (persisted ?? {}) as Partial<DeskState>;
        const water = raw.water && typeof raw.water === 'object' ? raw.water : initial.water;
        return {
          ...initial,
          ...raw,
          water: {
            day: typeof water.day === 'string' ? water.day : dayKey(Date.now()),
            cups: Number.isFinite(water.cups) ? Math.max(0, Math.min(16, Number(water.cups))) : 0,
            goal: Number.isFinite(water.goal) ? Math.max(4, Math.min(16, Number(water.goal))) : 8,
          },
          moods: Array.isArray(raw.moods)
            ? raw.moods.filter(
                (item): item is MoodEntry =>
                  !!item && typeof item.day === 'string' && [1, 2, 3, 4, 5].includes(Number(item.score)),
              )
            : [],
          anniversaries: Array.isArray(raw.anniversaries) ? raw.anniversaries : [],
          actions: Array.isArray(raw.actions) && raw.actions.length > 0 ? raw.actions : DEFAULT_ACTIONS,
          reminders: Array.isArray(raw.reminders) ? raw.reminders : DEFAULT_REMINDERS,
          focusLog: Array.isArray(raw.focusLog)
            ? raw.focusLog.filter((value): value is number => typeof value === 'number')
            : [],
          folder:
            raw.folder && typeof raw.folder.key === 'string'
              ? { key: raw.folder.key, name: String(raw.folder.name ?? '文件夹') }
              : null,
        } as DeskState;
      },
      partialize: (state) => ({
        water: state.water,
        moods: state.moods,
        anniversaries: state.anniversaries,
        actions: state.actions,
        reminders: state.reminders,
        quoteShift: state.quoteShift,
        wordShift: state.wordShift,
        focusLog: state.focusLog,
        folder: state.folder,
      }),
    },
  ),
);