import { motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { useNow } from '../hooks/useEnvironment';
import { useAppStore } from '../store/useAppStore';
import { clockLabel, durationLabel, sunAt } from '../lib/sky';
import { spring, useTransition } from '../hooks/useMotion';

const W = 100;
const H = 64;
const ARC_Y = 52;
const ARC_H = 40;

/** 把 0–1 的进度换算成弧线上的点：左端日出、顶端正午、右端日落 */
function pointAt(progress: number): { x: number; y: number } {
  const angle = Math.PI * (1 - progress);
  return { x: W / 2 + Math.cos(angle) * (W / 2 - 6), y: ARC_Y - Math.sin(angle) * ARC_H };
}

/** 日出日落：用当地经纬度算今天的日照弧线，太阳按现在的时间停在弧上 */
export function SunWidget() {
  const now = useNow(30_000);
  const weather = useAppStore((state) => state.weather);
  const lat = weather.lat ?? 22.54;
  const lon = weather.lon ?? 114.06;
  const sun = sunAt(now, lat, lon);
  const t = useTransition(spring);
  const dot = pointAt(sun.progress);

  return (
    <GlassCard className="flex h-full w-full flex-col overflow-hidden p-3.5">
      <div className="flex shrink-0 items-baseline justify-between">
        <p className="text-[9.5px] font-medium uppercase tracking-[0.2em] text-[rgb(var(--lg-fg-rgb)/0.55)]">Sun</p>
        <p className="text-[8.5px] text-[rgb(var(--lg-fg-rgb)/0.4)]">{weather.label || weather.city}</p>
      </div>

      <div className="relative mt-0.5 min-h-0 flex-1">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" aria-hidden="true">
          <defs>
            <linearGradient id="lg-sun-arc" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="rgba(228,184,99,0.18)" />
              <stop offset="50%" stopColor="rgba(243,220,168,0.72)" />
              <stop offset="100%" stopColor="rgba(228,184,99,0.18)" />
            </linearGradient>
            <radialGradient id="lg-sun-glow">
              <stop offset="0%" stopColor="rgba(255,236,190,0.95)" />
              <stop offset="60%" stopColor="rgba(243,220,168,0.35)" />
              <stop offset="100%" stopColor="rgba(243,220,168,0)" />
            </radialGradient>
          </defs>
          <path d={`M 6 ${ARC_Y} A ${W / 2 - 6} ${ARC_H} 0 0 1 ${W - 6} ${ARC_Y}`} fill="none" stroke="url(#lg-sun-arc)" strokeWidth="1.1" />
          <line x1="4" y1={ARC_Y} x2={W - 4} y2={ARC_Y} stroke="rgba(255,255,255,0.14)" strokeWidth="0.6" strokeDasharray="2 3" />
          {sun.progress > 0 && sun.progress < 1 && (
            <motion.circle
              cx={dot.x}
              cy={dot.y}
              r="10"
              fill="url(#lg-sun-glow)"
              initial={false}
              animate={{ cx: dot.x, cy: dot.y, opacity: [0.7, 1, 0.7] }}
              transition={{ ...t, opacity: { duration: 4, repeat: Infinity, ease: 'easeInOut' } }}
            />
          )}
          <motion.circle
            cx={dot.x}
            cy={dot.y}
            r="2.6"
            fill="#FBE7B4"
            initial={false}
            animate={{ cx: dot.x, cy: dot.y }}
            transition={t}
          />
        </svg>

        {sun.polar && (
          <p className="absolute inset-x-0 top-2 text-center text-[10px] text-[rgb(var(--lg-fg-rgb)/0.6)]">
            {sun.polar === 'day' ? '极昼 · 今天太阳不落' : '极夜 · 今天太阳不升'}
          </p>
        )}
      </div>

      <div className="mt-0.5 flex shrink-0 items-end justify-between gap-2">
        <div>
          <p className="text-[8px] uppercase tracking-[0.16em] text-[rgb(var(--lg-fg-rgb)/0.38)]">日出</p>
          <p className="tnum text-[11px] leading-tight text-[rgb(var(--lg-fg-rgb)/0.82)]">{clockLabel(sun.sunrise)}</p>
        </div>
        <p className="tnum text-[8.5px] text-[rgb(var(--lg-fg-rgb)/0.42)]">白昼 {durationLabel(sun.daylight)}</p>
        <div className="text-right">
          <p className="text-[8px] uppercase tracking-[0.16em] text-[rgb(var(--lg-fg-rgb)/0.38)]">日落</p>
          <p className="tnum text-[11px] leading-tight text-[rgb(var(--lg-fg-rgb)/0.82)]">{clockLabel(sun.sunset)}</p>
        </div>
      </div>
    </GlassCard>
  );
}