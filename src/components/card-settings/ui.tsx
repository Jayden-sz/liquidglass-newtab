import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { cx } from '../../lib/format';
import { spring, useTransition } from '../../hooks/useMotion';

/** 卡片详情里的小节：和全局设置同一种排版，但更紧凑 */
export function CardSection({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section className="border-t border-white/[0.1] px-5 py-4 first:border-t-0">
      <h3 className="text-[11px] font-semibold tracking-[0.16em] text-[rgb(var(--lg-fg-rgb)/0.72)]">{title}</h3>
      {hint && <p className="mt-1.5 text-[11px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.5)]">{hint}</p>}
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}

export function CardRow({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[12px] text-[rgb(var(--lg-fg-rgb)/0.82)]">{label}</p>
        {hint && <p className="mt-0.5 text-[10px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.45)]">{hint}</p>}
      </div>
      <div className="shrink-0 pt-0.5">{children}</div>
    </div>
  );
}

export function CardToggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
}) {
  const t = useTransition(spring);
  return (
    <motion.button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      whileTap={{ scale: 0.93 }}
      animate={{
        borderColor: checked ? 'rgba(228,184,99,0.55)' : 'rgba(255,255,255,0.15)',
        boxShadow: checked
          ? '0 0 0 1px rgba(228,184,99,0.14), 0 6px 18px -10px rgba(228,184,99,0.65), inset 0 1px 0 rgba(255,255,255,0.24)'
          : 'inset 0 1px 0 rgba(255,255,255,0.08)',
      }}
      transition={t}
      className="relative h-[24px] w-[42px] shrink-0 overflow-hidden rounded-full border bg-[#0B1322]/[0.38]"
    >
      <motion.span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-full"
        initial={false}
        animate={{ opacity: checked ? 1 : 0, scale: checked ? 1 : 0.6 }}
        transition={t}
        style={{
          background:
            'radial-gradient(120% 140% at 30% 20%, rgba(243,220,168,0.45), rgba(228,184,99,0.2) 58%, rgba(228,184,99,0.12))',
        }}
      />
      <motion.span
        aria-hidden="true"
        className="absolute left-[3px] top-[3px] grid h-[16px] w-[16px] place-items-center rounded-full border border-white/[0.24] shadow-[0_2px_6px_rgba(3,7,18,0.35)]"
        initial={false}
        animate={{
          x: checked ? 20 : 0,
          backgroundColor: checked ? 'rgba(243,220,168,1)' : 'rgba(255,255,255,0.72)',
        }}
        transition={t}
      />
    </motion.button>
  );
}

export function CardSegment<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
  label: string;
}) {
  const t = useTransition(spring);
  return (
    <div
      role="group"
      aria-label={label}
      className="flex items-center gap-0.5 rounded-full border border-white/[0.1] bg-white/[0.05] p-0.5"
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cx(
              'relative rounded-full px-2.5 py-1 text-[10.5px] transition-colors duration-300',
              active ? 'text-[#1B2434]' : 'text-[rgb(var(--lg-fg-rgb)/0.55)] hover:text-[rgb(var(--lg-fg-rgb)/0.85)]',
            )}
          >
            {active && (
              <motion.span
                layoutId={`card-segment-${label}`}
                transition={t}
                className="absolute inset-0 rounded-full bg-[#F3DCA8]"
                aria-hidden="true"
              />
            )}
            <span className="relative">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** 小号说明卡，用来解释“这类设置是共享的” */
export function CardNote({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-xl border border-white/[0.08] bg-white/[0.04] px-2.5 py-2 text-[10px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.45)]">
      {children}
    </p>
  );
}