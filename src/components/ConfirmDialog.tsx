import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { cx } from '../lib/format';
import { spring, useTransition } from '../hooks/useMotion';

export type ConfirmTone = 'caution' | 'danger';

export interface ConfirmOptions {
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (value: boolean) => void;
}

export interface ConfirmDialogProps extends ConfirmOptions {
  open: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * 全站统一的确认弹窗。
 * 破坏性操作默认把焦点放在「取消」上，Esc、点背景都只取消，不会误确认。
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = '确认',
  cancelLabel = '取消',
  tone = 'caution',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const t = useTransition(spring);
  const panelRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<Element | null>(null);

  useEffect(() => {
    if (!open) return;
    openerRef.current = document.activeElement;
    const timer = window.setTimeout(() => cancelRef.current?.focus(), 50);
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      onCancel();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey, true);
      if (openerRef.current instanceof HTMLElement) openerRef.current.focus();
    };
  }, [open, onCancel]);

  const danger = tone === 'danger';

  return createPortal(
    <AnimatePresence>
      {open && (
          <motion.div
            data-confirm-dialog
            data-tone={tone}
            className="fixed inset-0 z-[110] flex items-center justify-center bg-[#04070E]/[0.62] px-4 backdrop-blur-[6px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            onClick={onCancel}
          >
            <motion.div
              ref={panelRef}
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="lg-confirm-title"
              aria-describedby={description ? 'lg-confirm-desc' : undefined}
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              transition={t}
              onClick={(event) => event.stopPropagation()}
              className="glass lg-panel w-full max-w-[380px] rounded-[24px] p-5"
            >
              <div className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className={cx(
                    'grid h-10 w-10 shrink-0 place-items-center rounded-2xl border',
                    danger
                      ? 'border-[#FFB4A8]/[0.35] bg-[#FFB4A8]/[0.12] text-[#FFB4A8]'
                      : 'border-[#E4B863]/[0.35] bg-[#E4B863]/[0.12] text-[#F3DCA8]',
                  )}
                >
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M12 3.6 21 19.5H3L12 3.6Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                    <path d="M12 9v4.4M12 16.7v.1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                </span>
                <div className="min-w-0 flex-1">
                  <h3 id="lg-confirm-title" className="text-[14px] font-semibold text-[rgb(var(--lg-fg-rgb))]">
                    {title}
                  </h3>
                  {description && (
                    <div id="lg-confirm-desc" className="mt-1.5 text-[11.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.65)]">
                      {description}
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-5 flex justify-end gap-2">
                <button
                  ref={cancelRef}
                  type="button"
                  onClick={onCancel}
                  className="rounded-full border border-white/[0.14] px-3.5 py-1.5 text-[12px] text-[rgb(var(--lg-fg-rgb)/0.7)] transition-colors duration-300 hover:bg-white/[0.1] hover:text-[rgb(var(--lg-fg-rgb))]"
                >
                  {cancelLabel}
                </button>
                <button
                  type="button"
                  onClick={onConfirm}
                  className={cx(
                    'rounded-full border px-3.5 py-1.5 text-[12px] transition-colors duration-300',
                    danger
                      ? 'border-[#FFB4A8]/[0.45] bg-[#FFB4A8]/[0.14] text-[#FFD1C8] hover:bg-[#FFB4A8]/[0.24]'
                      : 'border-[#E4B863]/[0.45] bg-[#E4B863]/[0.16] text-[#F3DCA8] hover:bg-[#E4B863]/[0.26]',
                  )}
                >
                  {confirmLabel}
                </button>
              </div>
            </motion.div>
          </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** 用 Promise 调用确认框：const ok = await ask({ ... }) */
export function useConfirm() {
  const [request, setRequest] = useState<PendingConfirm | null>(null);
  const [open, setOpen] = useState(false);
  const currentRef = useRef<PendingConfirm | null>(null);

  const ask = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        currentRef.current?.resolve(false);
        const next = { ...options, resolve };
        currentRef.current = next;
        setRequest(next);
        setOpen(true);
      }),
    [],
  );

  const finish = useCallback((value: boolean) => {
    const current = currentRef.current;
    if (!current) return;
    currentRef.current = null;
    setOpen(false);
    current.resolve(value);
    window.setTimeout(() => setRequest((item) => (item === current ? null : item)), 260);
  }, []);
  const cancel = useCallback(() => finish(false), [finish]);
  const confirm = useCallback(() => finish(true), [finish]);

  const dialog = (
    <ConfirmDialog
      open={open}
      title={request?.title ?? ''}
      description={request?.description}
      confirmLabel={request?.confirmLabel}
      cancelLabel={request?.cancelLabel}
      tone={request?.tone}
      onCancel={cancel}
      onConfirm={confirm}
    />
  );

  return { ask, dialog, isOpen: open };
}