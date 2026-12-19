import { AnimatePresence, motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { useDeskStore, waterToday } from '../store/useDeskStore';
import { spring, useMotionOK, useTransition } from '../hooks/useMotion';
import { cx } from '../lib/format';

const DROP = 'M6 1.4c0 0 4.2 4.5 4.2 7.1A4.2 4.2 0 0 1 1.8 8.5C1.8 5.9 6 1.4 6 1.4Z';

/** 喝水：一天 8 杯，点一下就加一杯；满了给一点小庆祝，不说教 */
export function WaterWidget() {
  const water = useDeskStore((state) => state.water);
  const addWater = useDeskStore((state) => state.addWater);
  const reset = useDeskStore((state) => state.resetWater);
  const ok = useMotionOK();
  const t = useTransition(spring);
  const cups = waterToday(water);
  const ratio = cups / Math.max(1, water.goal);
  const done = cups >= water.goal;

  return (
    <GlassCard className="group flex h-full w-full flex-col overflow-hidden p-3.5">
      <div className="flex shrink-0 items-center justify-between">
        <p className="text-[9.5px] font-medium uppercase tracking-[0.2em] text-[rgb(var(--lg-fg-rgb)/0.55)]">Water</p>
        <button
          type="button"
          onClick={reset}
          aria-label="重置今天的喝水记录"
          title="重置"
          className="text-[8.5px] text-[rgb(var(--lg-fg-rgb)/0.35)] opacity-0 transition-opacity duration-300 hover:text-[rgb(var(--lg-fg-rgb)/0.7)] group-hover:opacity-100 focus-visible:opacity-100"
        >
          重置
        </button>
      </div>

      <div className="mt-1 flex min-h-0 flex-1 items-center gap-3">
        <div className="relative grid shrink-0 place-items-center" style={{ width: 60, height: 60 }}>
          <svg width="60" height="60" viewBox="0 0 60 60" className="-rotate-90" aria-hidden="true">
            <circle cx="30" cy="30" r="24" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="3" />
            <motion.circle
              cx="30"
              cy="30"
              r="24"
              fill="none"
              stroke={done ? '#A8D8B9' : 'rgba(143,199,180,0.95)'}
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray={2 * Math.PI * 24}
              animate={{ strokeDashoffset: 2 * Math.PI * 24 * (1 - Math.min(1, ratio)) }}
              transition={t}
            />
          </svg>
          <div className="absolute text-center leading-none">
            <p className="tnum text-[15px] font-medium text-[rgb(var(--lg-fg-rgb)/0.92)]">{cups}</p>
            <p className="mt-[2px] text-[7.5px] text-[rgb(var(--lg-fg-rgb)/0.42)]">/ {water.goal} 杯</p>
          </div>
          <AnimatePresence>
            {done && (
              <motion.span
                key="done"
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-[#A8D8B9] text-[8px] text-[#0B1322]"
              >
                ✓
              </motion.span>
            )}
          </AnimatePresence>
        </div>

        <div className="min-w-0 flex-1">
          <div className="grid grid-cols-4 gap-[3px]">
            {Array.from({ length: water.goal }).map((_, index) => {
              const filled = index < cups;
              return (
                <motion.button
                  key={index}
                  type="button"
                  onClick={addWater}
                  aria-label={`喝一杯水（第 ${index + 1} 杯）`}
                  aria-pressed={filled}
                  whileTap={ok ? { scale: 0.86 } : undefined}
                  transition={t}
                  className={cx(
                    'grid aspect-square place-items-center rounded-[6px] transition-colors duration-500',
                    filled ? 'bg-[#8FC7B4]/[0.26]' : 'bg-white/[0.06] hover:bg-white/[0.1]',
                  )}
                >
                  <svg width="10" height="12" viewBox="0 0 12 14" aria-hidden="true">
                    <path
                      d={DROP}
                      fill={filled ? 'rgba(168,216,185,0.95)' : 'transparent'}
                      stroke={filled ? 'rgba(168,216,185,0.9)' : 'rgb(var(--lg-fg-rgb) / 0.3)'}
                      strokeWidth="0.9"
                    />
                  </svg>
                </motion.button>
              );
            })}
          </div>
          <p className="mt-1.5 text-[8.5px] leading-snug text-[rgb(var(--lg-fg-rgb)/0.4)]">
            {done ? '今天的水够了，剩下的交给身体。' : cups === 0 ? '点一片水滴，开始今天的第一杯。' : '小口喝，别一次灌完。'}
          </p>
        </div>
      </div>
    </GlassCard>
  );
}