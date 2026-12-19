import { motion } from 'framer-motion';
import type { WeatherKind } from '../lib/weather';
import { useMotionOK } from '../hooks/useMotion';

interface Props {
  kind: WeatherKind;
  isDay: boolean;
  size?: number;
}

const stroke = 'rgba(255,255,255,0.86)';
const accent = 'rgba(228,184,99,0.9)';

/** 天气图标：云漂移、雨滴下落、太阳自转，全部是 transform 动画 */
export function WeatherIcon({ kind, isDay, size = 64 }: Props) {
  const ok = useMotionOK();
  const drift = ok
    ? { animate: { x: [0, 3, 0, -3, 0] }, transition: { duration: 9, repeat: Infinity, ease: 'easeInOut' } }
    : {};
  const spin = ok
    ? { animate: { rotate: 360 }, transition: { duration: 26, repeat: Infinity, ease: 'linear' } }
    : {};

  const sun = (
    <motion.g {...spin} style={{ originX: 0.5, originY: 0.5 }}>
      <circle cx="32" cy="26" r="9.2" fill={isDay ? '#F3DCA8' : 'rgba(243,220,168,0.55)'} opacity={isDay ? 0.95 : 0.55} />
      {Array.from({ length: 8 }).map((_, index) => {
        const angle = (index * Math.PI) / 4;
        const x1 = 32 + Math.cos(angle) * 13.4;
        const y1 = 26 + Math.sin(angle) * 13.4;
        const x2 = 32 + Math.cos(angle) * 19.2;
        const y2 = 26 + Math.sin(angle) * 19.2;
        return (
          <line
            key={index}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke="#E4B863"
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity={isDay ? 0.85 : 0.4}
          />
        );
      })}
    </motion.g>
  );

  const cloud = (
    <motion.g {...drift}>
      <path
        d="M20 44c-4.4 0-8-3.4-8-7.6 0-4.1 3.4-7.5 7.6-7.6 1.4-4.6 5.6-7.8 10.6-7.8 5.8 0 10.5 4.3 11.2 9.8 4.3.2 7.6 3.7 7.6 8 0 4.5-3.7 8.2-8.2 8.2z"
        fill="rgba(255,255,255,0.16)"
        stroke={stroke}
        strokeWidth="1.3"
      />
    </motion.g>
  );

  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-hidden="true">
      {kind === 'clear' && sun}
      {kind === 'cloud' && (
        <>
          <g transform="translate(4 -6)" opacity="0.55">
            {sun}
          </g>
          {cloud}
        </>
      )}
      {kind === 'fog' && (
        <>
          {cloud}
          {[0, 1, 2].map((row) => (
            <line
              key={row}
              x1={14 + row * 3}
              y1={50 + row * 4}
              x2={50 - row * 2}
              y2={50 + row * 4}
              stroke={stroke}
              strokeWidth="1.4"
              strokeLinecap="round"
              opacity={0.55}
            />
          ))}
        </>
      )}
      {(kind === 'rain' || kind === 'storm') && (
        <>
          {cloud}
          {kind === 'storm' && (
            <path d="M30 46l-5 9h5l-3 7 9-11h-5l3-5z" fill={accent} opacity="0.9" />
          )}
          {[0, 1, 2, 3].map((i) => (
            <motion.line
              key={i}
              x1={18 + i * 9}
              y1={46}
              x2={16 + i * 9}
              y2={53}
              stroke={stroke}
              strokeWidth="1.3"
              strokeLinecap="round"
              opacity={0.7}
              animate={ok ? { y: [0, 6, 0], opacity: [0.25, 0.8, 0.25] } : {}}
              transition={ok ? { duration: 1.5, repeat: Infinity, delay: i * 0.22, ease: 'easeIn' } : {}}
            />
          ))}
        </>
      )}
      {kind === 'snow' && (
        <>
          {cloud}
          {[0, 1, 2, 3].map((i) => (
            <motion.circle
              key={i}
              cx={18 + i * 9}
              cy={50 + (i % 2) * 4}
              r="1.8"
              fill={stroke}
              opacity={0.75}
              animate={ok ? { y: [0, 4, 0], opacity: [0.35, 0.9, 0.35] } : {}}
              transition={ok ? { duration: 2.4, repeat: Infinity, delay: i * 0.3, ease: 'easeInOut' } : {}}
            />
          ))}
        </>
      )}
    </svg>
  );
}
