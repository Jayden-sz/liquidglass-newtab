import { motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { useNow } from '../hooks/useEnvironment';
import { spring, useTransition } from '../hooks/useMotion';
import { useT } from '../i18n/useT';

interface Row {
  label: string;
  percent: number;
  hint: string;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** 当月天数（含闰年 2 月）；用下个月第 0 天，避免跨月时把月份算成下个月 */
export function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

/** 本月剩余天数：始终用当月最后一天减今天，绝不跨到下个月 */
export function monthDaysLeft(date: Date): number {
  const last = daysInMonth(date.getFullYear(), date.getMonth());
  return Math.max(0, last - date.getDate());
}

/** 今天 / 本月 / 今年 的时间进度：只读取当前时间，不存任何状态 */
export function ProgressWidget() {
  const now = useNow(30_000);
  const t = useTransition(spring);
  const tr = useT();

  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const yearStart = new Date(now.getFullYear(), 0, 1).getTime();
  const dayEnd = dayStart + 86_400_000;
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
  const yearEnd = new Date(now.getFullYear() + 1, 0, 1).getTime();

  const ratio = (from: number, to: number) => Math.min(1, Math.max(0, (now.getTime() - from) / (to - from)));
  const daysLeft = monthDaysLeft(now);
  const rows: Row[] = [
    { label: tr('progress.today'), percent: ratio(dayStart, dayEnd), hint: tr('progress.todayLeft', { hours: Math.max(1, Math.round((dayEnd - now.getTime()) / 3_600_000)) }) },
    { label: tr('progress.month'), percent: ratio(monthStart, monthEnd), hint: tr('progress.monthLeft', { month: now.getMonth() + 1, days: daysLeft }) },
    { label: tr('progress.year'), percent: ratio(yearStart, yearEnd), hint: tr('progress.yearPassed', { year: now.getFullYear(), months: pad(now.getMonth() + 1) }) },
  ];

  return (
    <GlassCard className="flex h-full w-full flex-col overflow-hidden p-3.5" data-progress-month={now.getMonth() + 1} data-progress-days-left={daysLeft}>
      <div className="flex shrink-0 items-baseline justify-between gap-2">
        <p className="text-[9.5px] font-medium uppercase leading-none tracking-[0.2em] text-[rgb(var(--lg-fg-rgb)/0.55)]">Progress</p>
        <p className="tnum text-[9px] leading-none text-[rgb(var(--lg-fg-rgb)/0.4)]">
          {now.getMonth() + 1} / {now.getDate()}
        </p>
      </div>

      <div className="mt-2 flex min-h-0 flex-1 flex-col justify-between gap-[3px]">
        {rows.map((row, index) => {
          const percent = Math.round(row.percent * 1000) / 10;
          return (
            <div key={row.label} className="min-w-0">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[10px] leading-none text-[rgb(var(--lg-fg-rgb)/0.72)]">{row.label}</span>
                <motion.span
                  key={`${row.label}-${percent}`}
                  initial={{ opacity: 0.4, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={t}
                  className="tnum text-[10.5px] font-medium leading-none text-[rgb(var(--lg-fg-rgb)/0.9)]"
                >
                  {percent.toFixed(1)}
                  <span className="ml-[1px] text-[8px] text-[rgb(var(--lg-fg-rgb)/0.45)]">%</span>
                </motion.span>
              </div>
              <div className="relative mt-[3px] h-[3px] w-full overflow-hidden rounded-full bg-white/[0.1]">
                <motion.div
                  className="h-full rounded-full"
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.max(1.5, percent)}%` }}
                  transition={{ ...t, delay: index * 0.06 }}
                  style={{
                    background:
                      index === 0
                        ? 'linear-gradient(90deg, rgba(228,184,99,0.95), rgba(247,192,138,0.85))'
                        : 'linear-gradient(90deg, rgba(228,184,99,0.7), rgba(255,255,255,0.35))',
                  }}
                />
              </div>
              <p className="mt-[2px] truncate text-[8px] leading-[1.1] text-[rgb(var(--lg-fg-rgb)/0.36)]">{row.hint}</p>
            </div>
          );
        })}
      </div>
    </GlassCard>
  );
}