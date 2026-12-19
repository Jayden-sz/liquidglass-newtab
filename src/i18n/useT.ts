import { useCallback } from 'react';
import { useAppStore } from '../store/useAppStore';
import { resolveLocale, translate, type MessageKey, type MessageVars } from './index';

/**
 * 组件内使用的翻译函数：订阅 store 的 locale 设置，切换语言时立即重渲染。
 * 用法：const t = useT(); t('welcome.title')
 */
export function useT(): (key: MessageKey, vars?: MessageVars) => string {
  const pref = useAppStore((state) => state.locale);
  return useCallback(
    (key: MessageKey, vars?: MessageVars) => translate(resolveLocale(pref), key, vars),
    [pref],
  );
}