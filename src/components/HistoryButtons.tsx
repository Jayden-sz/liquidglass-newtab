import { motion } from 'framer-motion';
import { useAppStore } from '../store/useAppStore';
import { cx } from '../lib/format';
import { spring, useTransition } from '../hooks/useMotion';

/**
 * 撤销 / 重做按钮。
 * 只负责显示与触发；历史栈在 store 里，键盘 Ctrl+Z / Ctrl+Shift+Z 也能用。
 */
export function HistoryButtons({ className }: { className?: string }) {
  const canUndo = useAppStore((state) => state.history.canUndo);
  const canRedo = useAppStore((state) => state.history.canRedo);
  const undoCount = useAppStore((state) => state.history.undoCount);
  const redoCount = useAppStore((state) => state.history.redoCount);
  const undo = useAppStore((state) => state.undo);
  const redo = useAppStore((state) => state.redo);
  const t = useTransition(spring);

  return (
    <div role="group" aria-label="撤销与重做" className={cx('flex items-center gap-0.5', className)}>
      <motion.button
        type="button"
        onClick={undo}
        disabled={!canUndo}
        aria-label={`撤销${undoCount ? `，还有 ${undoCount} 步` : ''}`}
        title={canUndo ? `撤销上一步（Ctrl+Z）· 还有 ${undoCount} 步` : '没有可撤销的操作'}
        whileTap={canUndo ? { scale: 0.9 } : undefined}
        transition={t}
        className="grid h-7 w-7 place-items-center rounded-full border border-transparent text-[rgb(var(--lg-fg-rgb)/0.62)] transition-colors duration-300 hover:border-white/[0.12] hover:bg-white/[0.1] hover:text-[rgb(var(--lg-fg-rgb))] disabled:pointer-events-none disabled:opacity-25"
      >
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M6.2 3.4 2.6 6.8l3.6 3.4" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M3 6.8h4.7c3 0 5.2 1.6 5.2 4.1 0 1-.4 1.9-1.1 2.5" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
        </svg>
      </motion.button>
      <motion.button
        type="button"
        onClick={redo}
        disabled={!canRedo}
        aria-label={`重做${redoCount ? `，还有 ${redoCount} 步` : ''}`}
        title={canRedo ? `重做（Ctrl+Shift+Z）· 还有 ${redoCount} 步` : '没有可重做的操作'}
        whileTap={canRedo ? { scale: 0.9 } : undefined}
        transition={t}
        className="grid h-7 w-7 place-items-center rounded-full border border-transparent text-[rgb(var(--lg-fg-rgb)/0.62)] transition-colors duration-300 hover:border-white/[0.12] hover:bg-white/[0.1] hover:text-[rgb(var(--lg-fg-rgb))] disabled:pointer-events-none disabled:opacity-25"
      >
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="m9.8 3.4 3.6 3.4-3.6 3.4" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M13 6.8H8.3c-3 0-5.2 1.6-5.2 4.1 0 1 .4 1.9 1.1 2.5" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
        </svg>
      </motion.button>
    </div>
  );
}