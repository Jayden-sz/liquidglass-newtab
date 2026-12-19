import { enUS } from './en-US';
import { zhCN, type MessageKey, type MessageVars } from './zh-CN';

export type { MessageKey, MessageVars };

export const LOCALES = ['zh-CN', 'en-US'] as const;
export type AppLocale = (typeof LOCALES)[number];
export type LocalePref = 'auto' | AppLocale;

export const LOCALE_PREFS: readonly LocalePref[] = ['auto', 'zh-CN', 'en-US'];

const DICTIONARIES: Record<AppLocale, Record<MessageKey, string>> = {
  'zh-CN': zhCN,
  'en-US': enUS,
};

/** 把设置里的 locale 偏好解析成实际语言；auto 跟随浏览器语言 */
export function resolveLocale(pref: LocalePref, navigatorLanguage?: string): AppLocale {
  if (pref === 'zh-CN' || pref === 'en-US') return pref;
  const lang = (navigatorLanguage ?? (typeof navigator !== 'undefined' ? navigator.language : 'zh-CN') ?? 'zh-CN').toLowerCase();
  return lang.startsWith('zh') ? 'zh-CN' : 'en-US';
}

export function translate(locale: AppLocale, key: MessageKey, vars?: MessageVars): string {
  const dictionary = DICTIONARIES[locale] ?? DICTIONARIES['zh-CN'];
  const template = dictionary[key] ?? zhCN[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match,
  );
}

let activeLocale: AppLocale = 'zh-CN';

/** 更新模块级当前语言并写入 <html lang>；返回实际生效的语言 */
export function setActiveLocale(locale: AppLocale): AppLocale {
  activeLocale = locale;
  if (typeof document !== 'undefined' && document.documentElement.lang !== locale) {
    document.documentElement.lang = locale;
  }
  return locale;
}

export function getActiveLocale(): AppLocale {
  return activeLocale;
}

/** 非组件代码（工具函数、提示文案）使用的 t()；组件里请用 useT() 以便切换语言时重渲染 */
export function t(key: MessageKey, vars?: MessageVars): string {
  return translate(activeLocale, key, vars);
}

export type { LocalePref as AppLocalePref };