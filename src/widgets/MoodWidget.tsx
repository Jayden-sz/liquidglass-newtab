import { motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { dayKey } from '../store/useAppStore';
import { MOOD_DAYS, useDeskStore, type MoodScore } from '../store/useDeskStore';
import { spring, useMotionOK, useTransition } from '../hooks/useMotion';
import { cx } from '../lib/format';

const FACES: Array<{ score: MoodScore; label: string; color: string; mouth: string }> = [
  { score: 1, label: '有点累', color: 'rgba(150,168,196,0.9)', mouth: 'M4.4 8.4c1 0.9 2.2 0.9 3.2 0' },
  { score: 2, label: '一般', color: 'rgba(146,186,186,0.9)', mouth: 'M4.6 8.2h2.8' },
  { score: 3, label: '还行', color: 'rgba(196,196,168,0.92)', mouth: 'M4.4 7.9c1 1.1 2.2 1.1 3.2 0' },
  { score: 4, label: '不错', color: 'rgba(228,184,99,0.92)', mouth: 'M4.2 7.6c1.2 1.7 2.5 1.7 3.6 0' },
  { score: 5, label: '很好', color: 'rgba(243,220,168,0.98)', mouth: 'M4 7.3c1.4 2.3 2.9 2.3 4.2 0' },
];

const today = () => dayKey(Date.now());

/** 心情：一天一个颜色，一个月连成一条有呼吸感的色带 */
export function MoodWidget() {
  const moods = useDeskStore((state) => state.moods);
  const setMood = useDeskStore((state) => state.setMood);
  const ok = useMotionOK();
  const t = useTransition(spring);
  const current = moods.find((item) => item.day === today());

  const days = Array.from({ length: MOOD_DAYS }).map((_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - (MOOD_DAYS - 1 - index));
    const key = dayKey(date);
    return { key, score: moods.find((item) => item.day === key)?.score ?? null, date };
  });

  return (
    <GlassCard className="flex h-full w-full flex-col overflow-hidden p-3.5">
      <div className="flex shrink-0 items-baseline justify-between">
        <p className="text-[9.5px] font-medium uppercase tracking-[0.2em] text-[rgb(var(--lg-fg-rgb)/0.55)]">Mood</p>
        <p className="text-[8.5px] text-[rgb(var(--lg-fg-rgb)/0.4)]">{current ? FACES[current.score - 1].label : '今天还没记'}</p>
      </div>

      <div className="mt-2 flex items-center justify-between gap-1">
        {FACES.map((face, index) => {
          const active = current?.score === face.score;
          return (
            <motion.button
              key={face.score}
              type="button"
              onClick={() => setMood(face.score)}
              aria-label={`今天心情：${face.label}`}
              aria-pressed={active}
              whileHover={ok ? { y: -2 } : undefined}
              whileTap={ok ? { scale: 0.9 } : undefined}
              transition={{ ...t, delay: index * 0.01 }}
              className={cx(
                'relative grid h-9 w-9 place-items-center rounded-full transition-colors duration-300',
                active ? 'bg-white/[0.16]' : 'hover:bg-white/[0.08]',
              )}
            >
              {active && (
                <motion.span
                  layoutId="lg-mood-halo"
                  transition={t}
                  className="absolute inset-[-2px] rounded-full"
                  style={{ boxShadow: `0 0 0 1px ${face.color}, 0 0 16px ${face.color}` }}
                  aria-hidden="true"
                />
              )}
              <svg width="20" height="20" viewBox="0 0 12 12" aria-hidden="true" className="relative">
                <circle cx="6" cy="6" r="5" fill={active ? face.color : 'transparent'} stroke={face.color} strokeWidth="0.9" opacity={active ? 0.9 : 0.65} />
                <circle cx="4.3" cy="4.8" r="0.6" fill={active ? '#0B1322' : 'rgb(var(--lg-fg-rgb) / 0.6)'} />
                <circle cx="7.7" cy="4.8" r="0.6" fill={active ? '#0B1322' : 'rgb(var(--lg-fg-rgb) / 0.6)'} />
                <path d={face.mouth} stroke={active ? '#0B1322' : 'rgb(var(--lg-fg-rgb) / 0.6)'} strokeWidth="0.8" fill="none" strokeLinecap="round" />
              </svg>
            </motion.button>
          );
        })}
      </div>

      <div className="mt-2 flex min-h-0 flex-1 flex-col justify-end">
        <div className="flex items-end gap-[2px]">
          {days.map((day, index) => {
            const color = day.score ? FACES[day.score - 1].color : 'rgba(255,255,255,0.08)';
            return (
              <motion.span
                key={day.key}
                title={`${day.date.getMonth() + 1}/${day.date.getDate()} · ${day.score ? FACES[day.score - 1].label : '未记录'}`}
                initial={ok ? { height: 3, opacity: 0 } : false}
                animate={{ height: day.score ? 8 + day.score * 3 : 4, opacity: 1 }}
                transition={{ ...t, delay: index * 0.008 }}
                className="flex-1 rounded-full"
                style={{ backgroundColor: color, minWidth: 2 }}
              />
            );
          })}
        </div>
        <div className="mt-1 flex justify-between text-[7.5px] text-[rgb(var(--lg-fg-rgb)/0.32)]">
          <span>30 天前</span>
          <span>今天</span>
        </div>
      </div>
    </GlassCard>
  );
}