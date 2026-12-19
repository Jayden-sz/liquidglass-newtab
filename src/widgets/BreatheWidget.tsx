import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { useAppStore } from '../store/useAppStore';
import { spring, useMotionOK, useTransition } from '../hooks/useMotion';

/** 4-7-8 呼吸：吸气 4 秒、屏住 7 秒、呼气 8 秒 */
const PHASES = [
  { id: 'inhale', label: '吸气', seconds: 4, hint: '用鼻子慢慢吸满' },
  { id: 'hold', label: '屏住', seconds: 7, hint: '轻轻憋住，肩膀放松' },
  { id: 'exhale', label: '呼气', seconds: 8, hint: '用嘴缓缓吐尽' },
] as const;

const SCALE: Record<string, number> = { inhale: 1.12, hold: 1.12, exhale: 0.82 };

export function BreatheWidget() {
  const pushToast = useAppStore((state) => state.pushToast);
  // 三段呼吸的状态放在一起，保证每次推进都是一次纯更新
  const [session, setSession] = useState<{ phase: number; remain: number; cycles: number }>({
    phase: 0,
    remain: PHASES[0].seconds,
    cycles: 0,
  });
  const [running, setRunning] = useState(false);
  const ok = useMotionOK();
  const t = useTransition(spring);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      setSession((prev) => {
        const next = Math.round((prev.remain - 0.2) * 10) / 10;
        if (next > 0) return { ...prev, remain: next };
        const upcoming = (prev.phase + 1) % PHASES.length;
        return {
          phase: upcoming,
          remain: PHASES[upcoming].seconds,
          cycles: prev.cycles + (upcoming === 0 ? 1 : 0),
        };
      });
    }, 200);
    return () => window.clearInterval(timer);
  }, [running]);

  const current = PHASES[session.phase];
  const seconds = Math.max(1, Math.ceil(session.remain));

  const toggle = () => setRunning((value) => !value);

  const reset = () => {
    setRunning(false);
    setSession({ phase: 0, remain: PHASES[0].seconds, cycles: 0 });
    pushToast({ title: '呼吸练习已归位', tone: 'info' });
  };

  return (
    <GlassCard className="flex h-full w-full items-center gap-2.5 overflow-hidden p-3.5">
      <button
        type="button"
        onClick={toggle}
        aria-label={running ? '暂停呼吸练习' : '开始呼吸练习'}
        aria-pressed={running}
        className="relative grid h-[62px] w-[62px] shrink-0 place-items-center rounded-full"
      >
        {/* 呼吸光晕：跟着圆环一起缩放，停下来就慢慢消散 */}
        <motion.span
          aria-hidden="true"
          className="absolute inset-0 rounded-full"
          animate={{
            scale: running ? SCALE[current.id] * 1.12 : 0.94,
            opacity: running ? 0.5 : 0.22,
          }}
          transition={{ duration: running ? current.seconds : 0.8, ease: 'easeInOut' }}
          style={{
            background:
              'radial-gradient(circle at 50% 50%, rgba(228,184,99,0.35) 0%, rgba(228,184,99,0.08) 58%, transparent 74%)',
          }}
        />
        <motion.span
          aria-hidden="true"
          className="absolute inset-[3px] rounded-full border border-[#E4B863]/[0.42]"
          animate={{ scale: running ? SCALE[current.id] : 0.88, opacity: running ? 1 : 0.6 }}
          transition={{ duration: running ? current.seconds : 0.8, ease: 'easeInOut', type: 'tween' }}
        />
        <motion.span
          className="tnum relative text-[13px] font-medium text-[rgb(var(--lg-fg-rgb)/0.9)]"
          animate={{ opacity: running ? 1 : 0.75 }}
          transition={t}
        >
          {running ? seconds : '▶'}
        </motion.span>
      </button>

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-1">
          <p className="truncate text-[9.5px] font-medium uppercase leading-none tracking-[0.16em] text-[rgb(var(--lg-fg-rgb)/0.55)]">Breathe</p>
          <span className="tnum shrink-0 text-[8.5px] text-[rgb(var(--lg-fg-rgb)/0.38)]">{session.cycles} 轮</span>
        </div>
        <div className="relative mt-[2px] h-[15px] overflow-hidden">
          <AnimatePresence initial={false} mode="wait">
            <motion.p
              key={current.id}
              initial={ok ? { opacity: 0, y: -8 } : { opacity: 1 }}
              animate={{ opacity: 1, y: 0 }}
              exit={ok ? { opacity: 0, y: 8 } : { opacity: 0 }}
              transition={t}
              className="absolute inset-0 text-[12px] text-[rgb(var(--lg-fg-rgb)/0.9)]"
            >
              {current.label}
              <span className="ml-1 text-[9px] text-[rgb(var(--lg-fg-rgb)/0.42)]">{current.seconds}s</span>
            </motion.p>
          </AnimatePresence>
        </div>
        <p className="mt-[2px] line-clamp-2 text-[9px] leading-[1.35] text-[rgb(var(--lg-fg-rgb)/0.45)]">{current.hint}</p>
        <div className="mt-1 flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggle}
            className="rounded-full bg-[#E4B863]/[0.18] px-2 py-[2px] text-[9.5px] text-[#F3DCA8] transition-colors duration-300 hover:bg-[#E4B863]/[0.28]"
          >
            {running ? '暂停' : session.cycles > 0 || session.phase > 0 ? '继续' : '开始'}
          </button>
          <button
            type="button"
            onClick={reset}
            className="rounded-full px-1.5 py-[2px] text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.45)] transition-colors duration-300 hover:bg-white/[0.1] hover:text-[rgb(var(--lg-fg-rgb))]"
          >
            归位
          </button>
        </div>
      </div>
    </GlassCard>
  );
}
