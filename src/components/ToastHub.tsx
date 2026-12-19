import { AnimatePresence, motion } from 'framer-motion';
import { useAppStore } from '../store/useAppStore';
import { spring, useTransition } from '../hooks/useMotion';
import { cx } from '../lib/format';
import { useT } from '../i18n/useT';

const toneDot: Record<string, string> = {
  ok: 'bg-[#30D158]',
  info: 'bg-[#7C9CC4]',
  error: 'bg-[#FF6B5E]',
};

export function ToastHub() {
  const toasts = useAppStore((state) => state.toasts);
  const dismiss = useAppStore((state) => state.dismissToast);
  const editMode = useAppStore((state) => state.editMode);
  const tr = useT();
  const t = useTransition(spring);

  return (
    <div
      data-toast-hub="true"
      className={cx(
        // 浮层安全区：右上角，避开居中的搜索栏与右下 Dock；编辑模式下仍不压 Dock
        'pointer-events-none fixed right-4 z-[70] flex w-[min(340px,calc(100vw-32px))] flex-col items-end gap-2 transition-[top] duration-300 ease-out',
        editMode ? 'top-[74px]' : 'top-4',
      )}
      role="status"
      aria-live="polite"
    >
      <AnimatePresence initial={false}>
        {toasts.slice(-2).map((toast) => (
          <motion.div
            key={toast.id}
            layout
            data-toast-id={toast.id}
            data-toast-tone={toast.tone}
            initial={{ opacity: 0, x: 18, scale: 0.96 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 10, scale: 0.96 }}
            transition={t}
            className="glass lg-panel pointer-events-auto flex w-full items-start gap-2.5 rounded-2xl px-3.5 py-2.5"
          >
            <span className={`mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full ${toneDot[toast.tone]}`} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] text-[rgb(var(--lg-fg-rgb)/0.9)]">
                {toast.title}
                {(toast.count ?? 1) > 1 && (
                  <span
                    data-toast-count={toast.count}
                    className="ml-1.5 rounded-full border border-white/[0.16] bg-white/[0.08] px-1.5 py-[1px] text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.7)]"
                  >
                    ×{toast.count}
                  </span>
                )}
              </p>
              {toast.detail && <p className="mt-0.5 break-words text-[11px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.55)]">{toast.detail}</p>}
            </div>
            {toast.actionLabel && toast.action && (
              <button
                type="button"
                data-toast-action="true"
                onClick={() => {
                  const run = toast.action;
                  dismiss(toast.id);
                  run?.();
                }}
                className="shrink-0 rounded-full border border-[#E4B863]/[0.45] bg-[#E4B863]/[0.16] px-2.5 py-1 text-[11px] text-[#F3DCA8] transition-colors hover:bg-[#E4B863]/[0.28]"
              >
                {toast.actionLabel}
              </button>
            )}
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              aria-label={tr('common.closeTip')}
              className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] text-[rgb(var(--lg-fg-rgb)/0.6)] hover:bg-white/[0.1] hover:text-[rgb(var(--lg-fg-rgb))]"
            >
              ×
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
