import { getActiveLocale, t } from '../i18n';

export const pad2 = (value: number): string => String(value).padStart(2, '0');

/** W5-0：日期行走 Intl，中文「2026 年 12 月 17 日 · 周四」，英文「Dec 17, 2026 · Thu」 */
export function dateLine(now: Date, locale = getActiveLocale()): string {
  if (locale === 'en-US') {
    const date = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: 'numeric' }).format(now);
    const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(now);
    return `${date} · ${weekday}`;
  }
  return `${now.getFullYear()} 年 ${now.getMonth() + 1} 月 ${now.getDate()} 日 · ${new Intl.DateTimeFormat('zh-CN', { weekday: 'short' }).format(now)}`;
}

export function timeParts(now: Date): { hour: string; minute: string; second: string } {
  return { hour: pad2(now.getHours()), minute: pad2(now.getMinutes()), second: pad2(now.getSeconds()) };
}

export function relativeMinutes(timestamp: number): string {
  const minutes = Math.floor((Date.now() - timestamp) / 60000);
  if (minutes < 1) return t('time.justNow');
  if (minutes < 60) return t('time.minutesAgo', { count: minutes });
  const hours = Math.floor(minutes / 60);
  return t('time.hoursAgo', { count: hours });
}

/** W5-0：紧凑数字（DeepSeek 用量等），中文「1.2万」、英文「12K」 */
export function formatCompactNumber(value: number, locale = getActiveLocale()): string {
  return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(value);
}

/** 从 hostname 派生稳定色相：同一站点永远同一色，不依赖外链 favicon */
export function hostHue(host: string): number {
  let hash = 0;
  for (let i = 0; i < host.length; i += 1) {
    hash = (hash * 31 + host.charCodeAt(i)) % 360;
  }
  return hash;
}

export function normalizeUrl(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  const withScheme = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withScheme);
    const host = url.hostname;
    // 允许 localhost 与本机 IP：旧版 Edge 快捷方式里有 127.0.0.1 / localhost 的本地服务
    if (!(host.includes('.') || host === 'localhost' || /^127\./.test(host))) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** 常见顶级域白名单：避免把 “node.js”“v1.2” 这类搜索词误当成网址 */
const WEB_TLDS = new Set(
  (
    'com cn org net io gov edu top xyz dev app ai me tv cc link site shop cloud tech co uk us jp hk tw mo fr de ' +
    'info biz online store design blog wiki news media live video music game games art space world life'
  ).split(' '),
);

/** 只识别真正像网址的输入；普通搜索词（含空格、非白名单 TLD）返回 null */
export function directUrl(input: string): string | null {
  const value = input.trim();
  if (!value || value.length > 2048 || /\s/.test(value)) return null;

  if (/^https?:\/\//i.test(value)) {
    const normalized = normalizeUrl(value);
    return normalized && new URL(normalized).protocol.match(/^https?:/) ? normalized : null;
  }
  if (/^www\./i.test(value)) return normalizeUrl(value);
  if (/^(localhost|127\.0\.0\.1)(?::\d+)?(?:\/|$)/i.test(value)) return normalizeUrl(value);
  if (!/^([a-z0-9-]+\.)+[a-z0-9-]+(?::\d+)?(?:[/?#][^\s]*)?$/i.test(value)) return null;

  const normalized = normalizeUrl(value);
  if (!normalized) return null;
  const tld = new URL(normalized).hostname.split('.').pop()?.toLowerCase() ?? '';
  return WEB_TLDS.has(tld) ? normalized : null;
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export const cx = (...parts: Array<string | false | null | undefined>): string =>
  parts.filter(Boolean).join(' ');
