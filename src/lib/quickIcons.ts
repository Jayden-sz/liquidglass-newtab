/** 快捷入口图标：优先用条目自带的 icon，其次按域名映射到随包的 SVG。 */
export const QUICK_ICON_FALLBACK = 'icons/quick/skills.svg';

const HOST_ICONS: Record<string, string> = {
  'bilibili.com': 'icons/quick/bilibili.svg',
  'platform.deepseek.com': 'icons/quick/deepseek.svg',
  'chat.deepseek.com': 'icons/quick/deepseek.svg',
  'deepseek.com': 'icons/quick/deepseek.svg',
  'github.com': 'icons/quick/github.svg',
  'zhihu.com': 'icons/quick/zhihu.svg',
  'douban.com': 'icons/quick/douban.svg',
  'music.163.com': 'icons/quick/neteasecloudmusic.svg',
  'mail.qq.com': 'icons/quick/qqmail.svg',
  'pan.baidu.com': 'icons/quick/baidupan.svg',
};

export function quickIconPath(item: { url: string; icon?: string }): string | null {
  if (item.icon) return item.icon;
  try {
    const url = new URL(item.url);
    const host = `${url.hostname.replace(/^www\./, '').toLowerCase()}${url.port ? `:${url.port}` : ''}`;
    return HOST_ICONS[host] ?? null;
  } catch {
    return null;
  }
}

export function iconAssetUrl(path: string): string {
  if (/^(data:|https?:|chrome-extension:)/i.test(path)) return path;
  const clean = path.replace(/^\/+/, '');
  if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
    return chrome.runtime.getURL(clean);
  }
  return `/${clean}`;
}