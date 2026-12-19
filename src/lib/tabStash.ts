/**
 * Tab Stash：只把当前窗口的网页标签存到本机 localStorage。
 * 不新增权限：读取标签复用已有可选「tabs」权限；未授权时由 UI 用 GrantButton 引导。
 */
export interface StashTab {
  url: string;
  title: string;
}

export interface Stash {
  id: string;
  name: string;
  createdAt: number;
  tabs: StashTab[];
}

const STORAGE_KEY = 'lg-tab-stashes-v1';
const MAX_TABS = 200;

export function loadStashes(): Stash[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Stash => Boolean(item && typeof item === 'object'))
      .map((item) => ({
        id: String(item.id ?? ''),
        name: String(item.name ?? ''),
        createdAt: Number(item.createdAt) || Date.now(),
        tabs: Array.isArray(item.tabs)
          ? item.tabs
              .filter((tab): tab is StashTab => Boolean(tab && typeof tab.url === 'string'))
              .map((tab) => ({ url: tab.url, title: String(tab.title ?? tab.url) }))
          : [],
      }))
      .filter((item) => item.id && item.tabs.length > 0);
  } catch {
    return [];
  }
}

export function saveStashes(stashes: Stash[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stashes));
  } catch {
    // 存储满或被禁用时保持内存状态可用
  }
}

export function uniqueTabs(tabs: StashTab[]): StashTab[] {
  const seen = new Set<string>();
  const out: StashTab[] = [];
  for (const tab of tabs) {
    if (!tab.url || seen.has(tab.url)) continue;
    seen.add(tab.url);
    out.push(tab);
  }
  return out;
}

function isWebUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

export async function captureCurrentWindow(): Promise<Stash | null> {
  if (typeof chrome === 'undefined' || !chrome.tabs?.query) return null;
  try {
    const tabs = await chrome.tabs.query({ currentWindow: true });
    const captured = uniqueTabs(
      tabs
        .filter((tab) => typeof tab.url === 'string' && isWebUrl(tab.url))
        .map((tab) => ({ url: tab.url as string, title: tab.title ?? (tab.url as string) })),
    ).slice(0, MAX_TABS);
    if (captured.length === 0) return null;
    return {
      id: `stash-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: '',
      createdAt: Date.now(),
      tabs: captured,
    };
  } catch {
    return null;
  }
}

export async function restoreStash(stash: Stash, mode: 'replace' | 'merge'): Promise<{ opened: number; skipped: number }> {
  const desired = uniqueTabs(stash.tabs).filter((tab) => isWebUrl(tab.url));
  if (typeof chrome === 'undefined' || !chrome.tabs?.query || !chrome.tabs?.create) {
    return { opened: 0, skipped: desired.length };
  }
  let existing: chrome.tabs.Tab[] = [];
  try {
    existing = await chrome.tabs.query({ currentWindow: true });
  } catch {
    existing = [];
  }
  const existingUrls = new Set(existing.map((tab) => tab.url).filter((url): url is string => Boolean(url)));
  let targets = desired;
  if (mode === 'merge') {
    targets = desired.filter((tab) => !existingUrls.has(tab.url));
  }
  const skipped = desired.length - targets.length;
  // 替换恢复：先关闭当前窗口其它标签，再按原顺序重建
  if (mode === 'replace') {
    const removable = existing.filter((tab) => tab.id != null && !tab.active);
    if (removable.length > 0 && chrome.tabs.remove) {
      try {
        await chrome.tabs.remove(removable.map((tab) => tab.id as number));
      } catch {
        // 无法关闭时继续打开目标标签，避免丢 stash
      }
    }
  }
  let opened = 0;
  for (const tab of targets) {
    try {
      await chrome.tabs.create({ url: tab.url, active: opened === 0 });
      opened += 1;
    } catch {
      break;
    }
  }
  return { opened, skipped };
}