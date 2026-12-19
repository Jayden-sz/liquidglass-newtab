import { useEffect, useState } from 'react';

/**
 * 窗口焦点状态：失焦时 Chromium 会回收 backdrop-filter 的合成层，
 * 玻璃卡片容易出现色块、条带与文字重影。用这个状态在失焦期间关掉
 * 模糊/高光/漂移动画，只保留低成本的玻璃底色。
 */
export function useWindowFocus(): boolean {
  const [focused, setFocused] = useState(() => (typeof document === 'undefined' ? true : !document.hidden));

  useEffect(() => {
    const update = () => setFocused(document.hasFocus() && document.visibilityState === 'visible');
    const onBlur = () => setFocused(false);
    const onFocus = () => update();
    const onVisibility = () => update();

    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    update();
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return focused;
}
