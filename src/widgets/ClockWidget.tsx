import { motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { dateLine, timeParts } from '../lib/format';
import { useNow } from '../hooks/useEnvironment';
import { spring, useMotionOK, useTransition } from '../hooks/useMotion';
import { useAppStore } from '../store/useAppStore';
import { useWidgetInstanceId } from './instance';

/**
 * 时间日期：大字号 + 逐秒跳动的秒标。
 * 秒标用 AnimatePresence popLayout，只做 transform/opacity，不触发重排。
 */
export function ClockWidget() {
  const instanceId = useWidgetInstanceId();
  const options = useAppStore((state) => (instanceId ? state.cardOptions[instanceId] : undefined));
  const use24h = options?.clock24 !== false;
  const showSeconds = options?.clockSeconds !== false;
  // 秒标关掉后没必要每秒重渲染，30 秒对分钟显示足够
  const now = useNow(showSeconds ? 1000 : 30_000);
  const { hour, minute, second } = timeParts(now);
  const hourNumber = Number(hour);
  const displayHour = use24h ? hour : String(hourNumber % 12 || 12).padStart(2, '0');
  const ok = useMotionOK();
  const t = useTransition(spring);

  return (
    <GlassCard
      hover={false}
      className="h-full w-full px-5 py-4 md:px-7 md:py-5"
    >
      <div className="flex items-end justify-center gap-1">
        {!use24h && (
          <span className="mb-[0.28em] mr-0.5 text-[9px] font-medium tracking-[0.12em] text-[rgb(var(--lg-fg-rgb)/0.5)]">
            {hourNumber < 12 ? '上午' : '下午'}
          </span>
        )}
        <span className="tnum font-display text-[clamp(2.4rem,5.1vw,5.9rem)] font-semibold leading-[0.86] tracking-[-0.055em] text-[rgb(var(--lg-fg-rgb))]">
          {displayHour}
        </span>
        <motion.span
          aria-hidden="true"
          className="tnum font-display pb-[0.1em] text-[clamp(2rem,4.2vw,4.8rem)] font-semibold leading-[0.86] text-[rgb(var(--lg-fg-rgb)/0.7)]"
          animate={ok ? { opacity: [1, 0.28, 1] } : { opacity: 1 }}
          transition={ok ? { duration: 1.8, repeat: Infinity, ease: 'easeInOut' } : { duration: 0 }}
        >
          :
        </motion.span>
        <span className="tnum font-display text-[clamp(2.4rem,5.1vw,5.9rem)] font-semibold leading-[0.86] tracking-[-0.055em] text-[rgb(var(--lg-fg-rgb))]">
          {minute}
        </span>

        <div className="relative mb-[clamp(0.32rem,1vw,0.8rem)] ml-2 h-[1.75em] w-[2.5em] shrink-0">
          {showSeconds ? (
            <motion.span
              key={second}
              initial={ok ? { y: -14, opacity: 0, scale: 0.86 } : false}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              transition={t}
              className="tnum absolute inset-0 flex items-center justify-center rounded-full border border-white/[0.15] bg-white/[0.1] text-[clamp(0.72rem,1.15vw,0.95rem)] font-medium text-[rgb(var(--lg-fg-rgb)/0.85)] backdrop-blur-[18px]"
              aria-label={`${second} 秒`}
            >
              {second}
            </motion.span>
          ) : (
            <motion.span
              className="absolute inset-0 flex items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.05]"
              animate={ok ? { opacity: [0.5, 0.9, 0.5] } : { opacity: 0.7 }}
              transition={ok ? { duration: 3.2, repeat: Infinity, ease: 'easeInOut' } : { duration: 0 }}
              aria-hidden="true"
            >
              <span className="h-1 w-1 rounded-full bg-[rgb(var(--lg-fg-rgb)/0.45)]" />
            </motion.span>
          )}
        </div>
      </div>

      <p className="mt-2 text-center text-[10.5px] uppercase tracking-[0.24em] text-secondary md:text-[12px]">
        {dateLine(now)}
      </p>
    </GlassCard>
  );
}
