import { createContext, useContext } from 'react';

/**
 * 卡片实例 id 的轻量上下文。
 * 组件注册表里的卡片本身不知道被放在哪，单卡设置需要靠这一层把 id 传下去；
 * 卡片库预览、欢迎页之类没有实例的地方拿到 null，读默认值即可。
 */
const WidgetInstanceContext = createContext<string | null>(null);

export const WidgetInstanceProvider = WidgetInstanceContext.Provider;

export function useWidgetInstanceId(): string | null {
  return useContext(WidgetInstanceContext);
}