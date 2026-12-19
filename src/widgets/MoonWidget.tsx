import { motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { useNow } from '../hooks/useEnvironment';
import { moonAt } from '../lib/sky';
import { spring, useTransition } from '../hooks/useMotion';

const R = 33;
const C = 50;

/** 月相：本地算月龄与照亮比例，用两段圆弧画出真实的明暗界线 */
export function MoonWidget() {
  const now = useNow(60_000);
  const moon = moonAt(now.getTime());
  const t = useTransition(spring);

  // 盈亏用同一套形状，亏月时整体镜像；p 落在 0–0.5，0 朔、0.5 望
  const p = moon.phase <= 0.5 ? moon.phase : 1 - moon.phase;
  const rx = Math.abs(Math.cos(p * Math.PI * 2)) * R;
  const sweep = p < 0.25 ? 0 : 1;
  const mirrored = moon.phase > 0.5;
  const lit = `M ${C} ${C - R} A ${R} ${R} 0 0 1 ${C} ${C + R} A ${Math.max(0.2, rx)} ${R} 0 0 ${sweep} ${C} ${C - R} Z`;

  return (
    <GlassCard className="flex h-full w-full flex-col overflow-hidden p-3.5">
      <div className="flex shrink-0 items-baseline justify-between">
        <p className="text-[9.5px] font-medium uppercase tracking-[0.2em] text-[rgb(var(--lg-fg-rgb)/0.55)]">Moon</p>
        <p className="tnum text-[9px] text-[rgb(var(--lg-fg-rgb)/0.4)]">{moon.age.toFixed(1)} 天</p>
      </div>

      <div className="mt-1 flex min-h-0 flex-1 items-center gap-2.5">
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={t}
          className="relative grid shrink-0 place-items-center"
          style={{ width: 76, height: 76 }}
        >
          <div
            aria-hidden="true"
            className="absolute inset-0 rounded-full"
            style={{ background: `radial-gradient(circle, rgba(243,220,168,${0.08 + moon.illumination * 0.2}) 0%, transparent 66%)` }}
          />
          <svg width="76" height="76" viewBox="0 0 100 100" aria-hidden="true">
            <defs>
              <radialGradient id="lg-moon-lit" cx="38%" cy="32%" r="72%">
                <stop offset="0%" stopColor="#FFF7E4" />
                <stop offset="62%" stopColor="#F0E3C4" />
                <stop offset="100%" stopColor="#C9B893" />
              </radialGradient>
              <radialGradient id="lg-moon-dark" cx="40%" cy="34%" r="74%">
                <stop offset="0%" stopColor="#2A3550" />
                <stop offset="100%" stopColor="#141C2E" />
              </radialGradient>
            </defs>
            <circle cx={C} cy={C} r={R} fill="url(#lg-moon-dark)" />
            <g transform={mirrored ? `translate(${C * 2} 0) scale(-1 1)` : undefined}>
              <motion.path
                d={lit}
                fill="url(#lg-moon-lit)"
                initial={{ opacity: 0.4 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.8 }}
              />
              {/* 两三个淡淡的小坑，别让月亮像贴纸 */}
              <circle cx="44" cy="41" r="3.4" fill="rgba(120,104,74,0.18)" />
              <circle cx="56" cy="57" r="2.2" fill="rgba(120,104,74,0.14)" />
              <circle cx="40" cy="63" r="1.6" fill="rgba(120,104,74,0.12)" />
            </g>
          </svg>
        </motion.div>

        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-medium leading-tight text-[rgb(var(--lg-fg-rgb)/0.92)]">{moon.name}</p>
          <p className="mt-0.5 text-[9px] text-[rgb(var(--lg-fg-rgb)/0.45)]">
            照亮 <span className="tnum">{Math.round(moon.illumination * 100)}%</span>
          </p>
          <div className="mt-1.5 h-[3px] w-full overflow-hidden rounded-full bg-white/[0.1]">
            <motion.div
              className="h-full rounded-full"
              animate={{ width: `${Math.max(2, moon.illumination * 100)}%` }}
              transition={t}
              style={{ background: 'linear-gradient(90deg, rgba(228,184,99,0.5), rgba(243,220,168,0.95))' }}
            />
          </div>
          <p className="mt-1.5 text-[8.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.4)]">
            距满月还有 <span className="tnum text-[rgb(var(--lg-fg-rgb)/0.62)]">{moon.toFull.toFixed(1)}</span> 天
          </p>
        </div>
      </div>
    </GlassCard>
  );
}