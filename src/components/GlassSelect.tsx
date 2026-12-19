import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { cx } from '../lib/format';
import { spring, useMotionOK, useTransition } from '../hooks/useMotion';

export interface GlassSelectOption<T extends string> {
  value: T;
  label: string;
  hint?: string;
}

interface Props<T extends string> {
  value: T;
  options: Array<GlassSelectOption<T>>;
  onChange: (value: T) => void;
  label: string;
  /** 按钮左侧的小标题，例如“重复” */
  caption?: string;
  className?: string;
  menuWidth?: number;
}

interface Anchor {
  left: number;
  top: number;
  width: number;
  below: boolean;
}

/**
 * 圆角玻璃下拉：不用原生 select，避免 Windows 白底下拉把整页质感打断。
 * 菜单挂到 body，设置面板滚到哪儿都不会被裁切；空间不够自动向上翻。
 */
export function GlassSelect<T extends string>({
  value,
  options,
  onChange,
  label,
  caption,
  className,
  menuWidth = 168,
}: Props<T>) {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const ok = useMotionOK();
  const t = useTransition(spring);
  const current = options.find((option) => option.value === value) ?? options[0];

  useLayoutEffect(() => {
    if (!open) return;
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.max(menuWidth, rect.width);
    const height = options.length * 34 + 12;
    const below = window.innerHeight - rect.bottom > height + 10;
    setAnchor({
      left: Math.min(Math.max(8, rect.left), window.innerWidth - width - 8),
      top: below ? rect.bottom + 6 : rect.top - height - 6,
      width,
      below,
    });
  }, [open, menuWidth, options.length]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (buttonRef.current?.contains(target)) return;
      if (document.getElementById(listId)?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const onMove = () => setOpen(false);
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [open, listId]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`${label}，当前 ${current?.label ?? ''}`}
        onClick={() => setOpen((next) => !next)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className={cx(
          'group flex h-7 min-w-0 items-center gap-1.5 rounded-[10px] border px-2 text-[10.5px] transition-[background-color,border-color,box-shadow] duration-300',
          open
            ? 'border-[#E4B863]/[0.5] bg-[#E4B863]/[0.14] shadow-[0_0_0_1px_rgba(228,184,99,0.12),0_6px_18px_-10px_rgba(228,184,99,0.5)]'
            : 'border-white/[0.12] bg-white/[0.06] hover:border-white/[0.24] hover:bg-white/[0.1]',
          className,
        )}
      >
        {caption && <span className="shrink-0 text-[9.5px] tracking-[0.04em] text-[rgb(var(--lg-fg-rgb)/0.42)]">{caption}</span>}
        <span className="min-w-0 truncate text-[rgb(var(--lg-fg-rgb)/0.82)]">{current?.label ?? '—'}</span>
        <motion.svg
          width="8"
          height="8"
          viewBox="0 0 8 8"
          fill="none"
          aria-hidden="true"
          animate={{ rotate: open ? 180 : 0 }}
          transition={t}
          className="text-[rgb(var(--lg-fg-rgb)/0.45)]"
        >
          <path d="M1.4 2.8 4 5.4l2.6-2.6" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
        </motion.svg>
      </button>

      {open &&
        anchor &&
        createPortal(
          <AnimatePresence>
            <motion.div
              id={listId}
              role="listbox"
              aria-label={label}
              initial={ok ? { opacity: 0, y: anchor.below ? -6 : 6, scale: 0.97 } : { opacity: 1 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={ok ? { opacity: 0, scale: 0.98 } : { opacity: 0 }}
              transition={ok ? { type: 'spring', stiffness: 460, damping: 34, mass: 0.6 } : { duration: 0 }}
              className="glass glass-pop fixed z-[130] overflow-hidden rounded-2xl p-1.5"
              style={{
                left: anchor.left,
                top: anchor.top,
                width: anchor.width,
                transformOrigin: anchor.below ? 'top center' : 'bottom center',
                position: 'fixed',
              }}
            >
              {options.map((option) => {
                const active = option.value === value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => {
                      onChange(option.value);
                      setOpen(false);
                    }}
                    className={cx(
                      'flex w-full items-center gap-2 rounded-xl px-2.5 py-[7px] text-left text-[11.5px] transition-colors duration-200',
                      active
                        ? 'bg-[#E4B863]/[0.16] text-[#F3DCA8]'
                        : 'text-[rgb(var(--lg-fg-rgb)/0.76)] hover:bg-white/[0.1] hover:text-[rgb(var(--lg-fg-rgb))]',
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{option.label}</span>
                      {option.hint && (
                        <span className="mt-[1px] block truncate text-[9px] text-[rgb(var(--lg-fg-rgb)/0.4)]">{option.hint}</span>
                      )}
                    </span>
                    {active && (
                      <motion.svg
                        width="11"
                        height="11"
                        viewBox="0 0 12 12"
                        fill="none"
                        aria-hidden="true"
                        initial={{ scale: 0.5, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={t}
                      >
                        <path d="M2.2 6.2 4.8 8.8 9.8 3.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                      </motion.svg>
                    )}
                  </button>
                );
              })}
            </motion.div>
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}