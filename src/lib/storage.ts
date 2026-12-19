/**
 * 存储层：chrome.storage.local 优先，纯浏览器调试环境退回 localStorage。
 * 写入做 320ms 合并，避免拖拽 / 滑杆把存储写爆（chrome.storage 有写入速率限制）。
 */

const hasChromeStorage = (): boolean =>
  typeof chrome !== 'undefined' && !!chrome.storage && !!chrome.storage.local;

export const storageBackend: 'chrome.storage.local' | 'localStorage' = hasChromeStorage()
  ? 'chrome.storage.local'
  : 'localStorage';

export const isExtensionContext = hasChromeStorage();

export function storageGet(keys: string[]): Promise<Record<string, unknown>> {
  if (hasChromeStorage()) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(keys, (res) => {
          // 读一下 lastError，避免扩展上下文失效时在控制台留下未检查错误的告警
          void chrome.runtime?.lastError;
          resolve((res ?? {}) as Record<string, unknown>);
        });
      } catch {
        resolve({});
      }
    });
  }
  const out: Record<string, unknown> = {};
  for (const key of keys) {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw == null) continue;
      try {
        out[key] = JSON.parse(raw) as unknown;
      } catch {
        out[key] = raw;
      }
    } catch {
      // 隐私模式或存储被禁用：当作没有旧数据
    }
  }
  return Promise.resolve(out);
}

export function storageSet(items: Record<string, unknown>): Promise<void> {
  if (hasChromeStorage()) {
    return new Promise((resolve) => {
      try {
        for (const [key, value] of Object.entries(items)) selfWrites.set(key, JSON.stringify(value));
        chrome.storage.local.set(items, () => {
          const err = chrome.runtime?.lastError;
          if (err) {
            window.dispatchEvent(
              new CustomEvent('lg:storage-error', { detail: { message: err.message } }),
            );
          }
          resolve();
        });
      } catch (error) {
        window.dispatchEvent(
          new CustomEvent('lg:storage-error', {
            detail: { message: error instanceof Error ? error.message : String(error) },
          }),
        );
        resolve();
      }
    });
  }
  for (const [key, value] of Object.entries(items)) {
    try {
      window.localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    } catch (error) {
      window.dispatchEvent(
        new CustomEvent('lg:storage-error', {
          detail: { message: error instanceof Error ? error.message : String(error) },
        }),
      );
    }
  }
  return Promise.resolve();
}

export function storageRemove(keys: string[]): Promise<void> {
  if (hasChromeStorage()) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.remove(keys, () => {
          void chrome.runtime?.lastError;
          resolve();
        });
      } catch {
        resolve();
      }
    });
  }
  keys.forEach((key) => {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // 存储不可用时没有东西可删
    }
  });
  return Promise.resolve();
}

const pending = new Map<string, unknown>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
/** 记录本页最近一次主动写出的值，用于区分「自己的写入」与「外部/导入直接改存储」 */
const selfWrites = new Map<string, string>();

function clearTimer(key: string): void {
  const timer = timers.get(key);
  if (timer !== undefined) {
    clearTimeout(timer);
    timers.delete(key);
  }
}

if (hasChromeStorage() && chrome.storage.onChanged) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    Object.entries(changes).forEach(([key, change]) => {
      const serialized = JSON.stringify(change.newValue);
      if (selfWrites.get(key) === serialized) {
        selfWrites.delete(key);
        return;
      }
      // 外部直接写入了更新的值（导入、快照恢复、测试注入）：丢弃本页旧 pending，防止卸载时反覆盖
      if (pending.has(key)) {
        clearTimer(key);
        pending.delete(key);
      }
    });
  });
}

/** 合并写入：同一 key 320ms 内只落盘一次 */
export function storageSetDebounced(items: Record<string, unknown>, delay = 320): void {
  for (const [key, value] of Object.entries(items)) {
    pending.set(key, value);
    clearTimer(key);
    timers.set(
      key,
      setTimeout(() => {
        timers.delete(key);
        const payload = pending.get(key);
        pending.delete(key);
        if (payload !== undefined) void storageSet({ [key]: payload });
      }, delay),
    );
  }
}

/** 页面隐藏时把未落盘的改动冲掉，避免关标签页丢配置 */
export function storageFlush(): void {
  if (pending.size === 0) return;
  const payload: Record<string, unknown> = {};
  for (const [key, value] of pending) {
    // 必须真正取消定时器，否则旧定时器会在之后触发并把新排队的写入提前落盘
    clearTimer(key);
    payload[key] = value;
  }
  pending.clear();
  void storageSet(payload);
}

/** zustand persist 适配器 */
export const zustandStorage = {
  getItem: async (name: string): Promise<string | null> => {
    const res = await storageGet([name]);
    const value = res[name];
    if (value == null) return null;
    return typeof value === 'string' ? value : JSON.stringify(value);
  },
  setItem: async (name: string, value: string): Promise<void> => {
    storageSetDebounced({ [name]: value });
  },
  removeItem: async (name: string): Promise<void> => {
    await storageRemove([name]);
  },
};
