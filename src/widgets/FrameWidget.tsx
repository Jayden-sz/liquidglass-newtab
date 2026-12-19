import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { useNow } from '../hooks/useEnvironment';
import { useAppStore } from '../store/useAppStore';
import { spring, useMotionOK, useTransition } from '../hooks/useMotion';

const pad = (value: number) => String(value).padStart(2, '0');

/** 相框：从壁纸库里挑一张当画，慢速推拉；点一下换下一张 */
export function FrameWidget() {
  const images = useAppStore((state) => state.bg.images);
  const openSettings = useAppStore((state) => state.openSettings);
  const now = useNow(30_000);
  const [index, setIndex] = useState(0);
  const ok = useMotionOK();
  const t = useTransition(spring);

  const list = images.filter((asset) => asset.thumb);
  const active = list.length > 0 ? list[index % list.length] : null;

  return (
    <GlassCard className="relative h-full w-full overflow-hidden p-0">
      <AnimatePresence initial={false} mode="sync">
        {active ? (
          <motion.div
            key={active.id}
            initial={ok ? { opacity: 0, scale: 1.06 } : { opacity: 1 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={ok ? { opacity: 0 } : { opacity: 0 }}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
            className="absolute inset-0"
          >
            <div
              className="absolute inset-0 bg-cover bg-center"
              style={{
                backgroundImage: `url("${active.thumb}")`,
                animation: ok ? 'lg-kenburns 26s ease-in-out infinite alternate' : undefined,
              }}
              aria-hidden="true"
            />
            <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, rgba(6,10,19,0.05) 30%, rgba(6,10,19,0.62) 100%)' }} aria-hidden="true" />
          </motion.div>
        ) : (
          <motion.button
            key="empty"
            type="button"
            onClick={() => openSettings(true)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="absolute inset-0 grid place-items-center px-4 text-center"
            aria-label="去设置里添加壁纸"
          >
            <span className="text-[10.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.6)]">
              相框会从壁纸库里取图
              <br />
              <span className="text-[#F3DCA8]/80">去设置加一张 →</span>
            </span>
          </motion.button>
        )}
      </AnimatePresence>

      <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-3.5">
        <div className="flex items-start justify-between">
          <p className="text-[8.5px] uppercase tracking-[0.24em] text-white/60">{active ? active.name.slice(0, 14) : 'Frame'}</p>
          <p className="tnum text-[8px] text-white/45">{list.length > 0 ? `${(index % list.length) + 1} / ${list.length}` : ''}</p>
        </div>
        <div className="flex items-end justify-between gap-2">
          <p className="tnum text-[20px] font-light leading-none text-white/90">
            {pad(now.getHours())}:{pad(now.getMinutes())}
          </p>
          {list.length > 1 && (
            <button
              type="button"
              onClick={() => setIndex((value) => (value + 1) % list.length)}
              aria-label="下一张照片"
              className="pointer-events-auto grid h-6 w-6 place-items-center rounded-full border border-white/[0.22] bg-black/[0.24] text-white/75 backdrop-blur-md transition-colors duration-300 hover:bg-black/[0.4] hover:text-white"
            >
              <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                <path d="M4 2.4 7.6 6 4 9.6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          )}
        </div>
      </div>
      {active && (
        <button
          type="button"
          onClick={() => setIndex((value) => value + 1)}
          aria-label="换一张照片"
          className="absolute inset-0 z-0"
        />
      )}
      <motion.span aria-hidden="true" className="pointer-events-none absolute inset-0 z-20 rounded-glass" initial={false} animate={{ boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.14)' }} transition={t} />
    </GlassCard>
  );
}