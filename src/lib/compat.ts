/**
 * 能力检测：不假设任何可选 API 一定存在。
 * 设置页的「能力检测」区块与权限/卡片降级逻辑都走这里。
 */

const hasChrome = (): boolean => typeof chrome !== 'undefined';

export const supports = {
  /** 扩展 storage.local（纯浏览器调试时退回 localStorage） */
  storage(): boolean {
    if (hasChrome() && chrome.storage?.local && typeof chrome.storage.local.get === 'function') return true;
    try {
      return typeof window !== 'undefined' && !!window.localStorage;
    } catch {
      return false;
    }
  },
  extensionStorage(): boolean {
    return hasChrome() && !!chrome.storage?.local && typeof chrome.storage.local.get === 'function';
  },
  indexedDB(): boolean {
    try {
      return typeof indexedDB !== 'undefined' && typeof indexedDB.open === 'function';
    } catch {
      return false;
    }
  },
  clipboard(): boolean {
    try {
      return typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function';
    } catch {
      return false;
    }
  },
  webgl(): boolean {
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      if (!gl) return false;
      // 主动释放探测用的上下文，避免占用有限的 WebGL 槽位
      const lose = (gl as WebGLRenderingContext).getExtension?.('WEBGL_lose_context');
      lose?.loseContext();
      return true;
    } catch {
      return false;
    }
  },
  /** 某个 MIME / codec 是否能被 <video>/<audio> 播放 */
  codec(mime: string): boolean {
    try {
      if (typeof document === 'undefined') return false;
      const media = document.createElement('video');
      return media.canPlayType(mime) !== '';
    } catch {
      return false;
    }
  },
  /** chrome.permissions（可选权限申请 / 查询）是否可用 */
  permissions(): boolean {
    return hasChrome() && typeof chrome.permissions?.contains === 'function' && typeof chrome.permissions?.request === 'function';
  },
  /** chrome.scripting 动态注册内容脚本是否可用（仍需 scripting 权限已授予） */
  scripting(): boolean {
    return hasChrome() && typeof chrome.scripting?.registerContentScripts === 'function';
  },
  bookmarks(): boolean {
    return hasChrome() && typeof chrome.bookmarks?.getTree === 'function';
  },
  topSites(): boolean {
    return hasChrome() && typeof chrome.topSites?.get === 'function';
  },
  downloads(): boolean {
    return hasChrome() && typeof chrome.downloads?.search === 'function';
  },
  tabsQuery(): boolean {
    return hasChrome() && typeof chrome.tabs?.query === 'function';
  },
  /** W4：系统高对比度偏好 */
  prefersContrast(): boolean {
    try {
      return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-contrast: more)').matches;
    } catch {
      return false;
    }
  },
  /** W4：Battery Status API 是否可用（不假设存在，缺失时按正常电量处理） */
  battery(): boolean {
    try {
      const nav = navigator as Navigator & { getBattery?: () => Promise<unknown> };
      return typeof nav.getBattery === 'function';
    } catch {
      return false;
    }
  },
};

/** W4：低电检测（电池 ≤20% 且未充电时降低采样频率；不支持时返回 false） */
export async function isLowBattery(): Promise<boolean> {
  try {
    const nav = navigator as Navigator & { getBattery?: () => Promise<{ level: number; charging: boolean }> };
    if (typeof nav.getBattery !== 'function') return false;
    const battery = await nav.getBattery();
    return battery.level <= 0.2 && !battery.charging;
  } catch {
    return false;
  }
}

export type CapabilityId = 'storage' | 'indexedDB' | 'clipboard' | 'webgl' | 'codec' | 'permission';

export interface CapabilityReport {
  id: CapabilityId;
  ok: boolean;
  detail: string;
}

/** 收集设置页展示的能力报告；codec 以本机能否解 mp4(h264) / webm(vp9) / mp3 为参考 */
export function detectCapabilities(): CapabilityReport[] {
  const mp4 = supports.codec('video/mp4; codecs="avc1.42E01E"');
  const webm = supports.codec('video/webm; codecs="vp9"');
  const mp3 = supports.codec('audio/mpeg');
  return [
    { id: 'storage', ok: supports.storage(), detail: supports.extensionStorage() ? 'chrome.storage.local' : 'localStorage' },
    { id: 'indexedDB', ok: supports.indexedDB(), detail: 'blob' },
    { id: 'clipboard', ok: supports.clipboard(), detail: 'navigator.clipboard' },
    { id: 'webgl', ok: supports.webgl(), detail: 'webgl' },
    {
      id: 'codec',
      ok: mp4 || webm || mp3,
      detail: [mp4 && 'mp4', webm && 'webm', mp3 && 'mp3'].filter(Boolean).join(' / ') || '—',
    },
    { id: 'permission', ok: supports.permissions(), detail: 'chrome.permissions' },
  ];
}

/** 当前 Chromium 主版本号；取不到返回 null（用于兼容性提示，不做硬门槛） */
export function browserMajorVersion(): number | null {
  try {
    const ua = navigator.userAgent || '';
    const match = /(?:Edg|Chrome|Chromium)\/(\d+)/.exec(ua);
    return match ? Number(match[1]) : null;
  } catch {
    return null;
  }
}