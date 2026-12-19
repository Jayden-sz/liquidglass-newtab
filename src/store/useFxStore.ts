import { create } from 'zustand';

/**
 * 一次性视觉事件（不进持久化）：专注完成的全屏庆祝。
 * 单独放一个 store，避免往主配置里塞临时状态。
 */
interface FxState {
  focusCelebration: { id: number; minutes: number } | null;
  celebrateFocus: (minutes: number) => void;
  clearFocus: () => void;
}

export const useFxStore = create<FxState>((set) => ({
  focusCelebration: null,
  celebrateFocus: (minutes) => set({ focusCelebration: { id: Date.now(), minutes } }),
  clearFocus: () => set({ focusCelebration: null }),
}));