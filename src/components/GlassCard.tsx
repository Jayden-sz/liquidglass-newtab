import { forwardRef, useRef, type HTMLAttributes, type ReactNode } from 'react';
import { cx } from '../lib/format';
import { useAppStore } from '../store/useAppStore';

interface Props extends HTMLAttributes<HTMLDivElement> {
  hover?: boolean;
  /** 小组件默认无边框；需要明确边界时用 framed */
  variant?: 'borderless' | 'framed';
  /** 光标作为光源点亮 1px 边缘 */
  edgeLight?: boolean;
  children?: ReactNode;
}

/**
 * 玻璃卡片：材质统一入口，动效留给外层 motion 包装，避免样式与动画互相打架。
 * 鼠标位置只写 CSS 变量，不触发 React 重渲染。
 * 复制/删除这类卡片级操作由画布层的工具按钮负责，卡片本身不放常驻控件。
 */
export const GlassCard = forwardRef<HTMLDivElement, Props>(function GlassCard(
  {
    className,
    hover = true,
    variant = 'borderless',
    edgeLight = true,
    children,
    onPointerMove,
    ...rest
  },
  ref,
) {
  const localRef = useRef<HTMLDivElement | null>(null);
  const edgeLightPref = useAppStore((state) => state.effects.edgeLight);
  const cardFrame = useAppStore((state) => state.effects.cardFrame);
  const bare = cardFrame === 'bare';
  const lit = edgeLight && edgeLightPref && !bare;

  return (
    <div
      ref={(node) => {
        localRef.current = node;
        if (typeof ref === 'function') ref(node);
        else if (ref) ref.current = node;
      }}
      onPointerMove={(event) => {
        onPointerMove?.(event);
        const node = localRef.current;
        if (!lit || !node) return;
        const rect = node.getBoundingClientRect();
        node.style.setProperty('--mx', `${((event.clientX - rect.left) / rect.width) * 100}%`);
        node.style.setProperty('--my', `${((event.clientY - rect.top) / rect.height) * 100}%`);
      }}
      {...rest}
      className={cx(
        'glass relative rounded-glass',
        variant === 'borderless' ? 'glass-borderless' : null,
        bare && 'glass-bare',
        hover && 'glass-hover',
        lit && 'glass-lit',
        className,
      )}
    >
      {children}
      {lit && <span className="glass-lens" aria-hidden="true" />}
    </div>
  );
});