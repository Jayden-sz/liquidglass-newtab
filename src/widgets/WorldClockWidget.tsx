import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { useNow } from '../hooks/useEnvironment';
import { cx } from '../lib/format';
import { spring, useTransition } from '../hooks/useMotion';

interface Zone {
  id: string;
  city: string;
  tz: string;
}

/** 常用时区：点第一行可在几个城市间循环，避免为了换城市再开一个设置面板 */
const ZONES: Zone[] = [
  { id: 'la', city: '洛杉矶', tz: 'America/Los_Angeles' },
  { id: 'ny', city: '纽约', tz: 'America/New_York' },
  { id: 'lon', city: '伦敦', tz: 'Europe/London' },
  { id: 'tyo', city: '东京', tz: 'Asia/Tokyo' },
  { id: 'syd', city: '悉尼', tz: 'Australia/Sydney' },
  { id: 'dxb', city: '迪拜', tz: 'Asia/Dubai' },
];

const fmt = (date: Date, tz: string) => {
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return '--:--';
  }
};

const dayLabel = (date: Date, tz: string, local: Date) => {
  try {
    const day = (d: Date, zone?: string) =>
      Number(new Intl.DateTimeFormat('en-US', { timeZone: zone, day: '2-digit' }).format(d));
    const diff = day(date, tz) - day(local);
    if (diff === 0) return '同日';
    return diff > 0 ? '明天' : '昨天';
  } catch {
    return '';
  }
};

/** 世界时钟：本机 + 四个可切换城市；只用 Intl，不额外依赖时区库 */
export function WorldClockWidget() {
  const now = useNow(15_000);
  const [picked, setPicked] = useState<Zone[]>(() => [ZONES[2], ZONES[1], ZONES[3], ZONES[4]]);
  const [cursor, setCursor] = useState(0);
  const t = useTransition(spring);

  const local = useMemo(
    () => new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' }).formatToParts(now).find((p) => p.type === 'timeZoneName')?.value ?? '本地',
    [now],
  );

  const rotate = (index: number) => {
    setCursor(index);
    const used = new Set(picked.map((zone) => zone.id));
    const next = ZONES.find((zone) => !used.has(zone.id));
    if (!next) return;
    setPicked((list) => list.map((zone, i) => (i === index ? next : zone)));
  };

  const rows = [{ id: 'local', city: '本机', tz: '', time: fmt(now, Intl.DateTimeFormat().resolvedOptions().timeZone) }, ...picked.map((zone) => ({ ...zone, time: fmt(now, zone.tz) }))];

  return (
    <GlassCard className="flex h-full w-full flex-col overflow-hidden p-4">
      <div className="flex shrink-0 items-center justify-between">
        <p className="text-[10.5px] font-medium uppercase tracking-[0.22em] text-[rgb(var(--lg-fg-rgb)/0.55)]">World Clock</p>
        <span className="text-[9px] uppercase tracking-[0.16em] text-[rgb(var(--lg-fg-rgb)/0.4)]">{local}</span>
      </div>

      <ul className="mt-2 min-h-0 flex-1 space-y-[3px] overflow-y-auto no-scrollbar">
        {rows.map((row, index) => (
          <motion.li
            key={row.id}
            layout
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            whileHover={{ x: 2 }}
            transition={t}
            className={cx(
              'flex items-center justify-between rounded-lg px-1.5 py-[3px]',
              index === 0 ? 'bg-white/[0.05]' : 'hover:bg-white/[0.06]',
            )}
          >
            <button
              type="button"
              onClick={() => index > 0 && rotate(index - 1)}
              aria-label={index === 0 ? '本机时间' : `切换${row.city}的城市`}
              className="flex min-w-0 items-center gap-1.5 text-left"
              title={index === 0 ? '本机时间' : '点击换一个城市'}
            >
              <span className={cx('truncate text-[11px]', index === 0 ? 'text-[rgb(var(--lg-fg-rgb)/0.72)]' : 'text-[rgb(var(--lg-fg-rgb)/0.85)]')}>
                {row.city}
              </span>
              {index > 0 && 'tz' in row && (
                <span className="shrink-0 text-[8.5px] text-[rgb(var(--lg-fg-rgb)/0.36)]">{dayLabel(now, row.tz, now)}</span>
              )}
            </button>
            <span
              className={cx(
                'tnum text-[12px] tabular-nums transition-opacity duration-300',
                index === 0 ? 'text-[rgb(var(--lg-fg-rgb)/0.62)]' : 'text-[rgb(var(--lg-fg-rgb)/0.9)]',
              )}
              aria-current={cursor === index - 1 ? 'time' : undefined}
            >
              {row.time}
            </span>
          </motion.li>
        ))}
      </ul>
    </GlassCard>
  );
}