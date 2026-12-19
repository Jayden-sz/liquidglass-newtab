import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { useDeskStore } from '../store/useDeskStore';
import { spring, useMotionOK, useTransition } from '../hooks/useMotion';
import { cx } from '../lib/format';

const DAY = 86_400_000;

interface Computed {
  id: string;
  title: string;
  days: number;
  /** 今天正好是纪念日 */
  today: boolean;
  dateText: string;
}

/** 计算距离下一次纪念日还有几天（按年重复时只取月日） */
function compute(date: string, yearly: boolean, now = new Date()): { days: number; today: boolean; dateText: string } {
  const parsed = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return { days: 0, today: false, dateText: '--' };
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (!yearly) {
    const target = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()).getTime();
    return {
      days: Math.round((target - startOfToday) / DAY),
      today: target === startOfToday,
      dateText: `${parsed.getFullYear()}.${parsed.getMonth() + 1}.${parsed.getDate()}`,
    };
  }
  let target = new Date(now.getFullYear(), parsed.getMonth(), parsed.getDate()).getTime();
  if (target < startOfToday) target = new Date(now.getFullYear() + 1, parsed.getMonth(), parsed.getDate()).getTime();
  return {
    days: Math.round((target - startOfToday) / DAY),
    today: target === startOfToday,
    dateText: `每年 ${parsed.getMonth() + 1}.${parsed.getDate()}`,
  };
}

/** 纪念日：最近的一个排在最前面，今天到了会有一次柔和的高亮 */
export function AnniversaryWidget() {
  const items = useDeskStore((state) => state.anniversaries);
  const add = useDeskStore((state) => state.addAnniversary);
  const remove = useDeskStore((state) => state.removeAnniversary);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [yearly, setYearly] = useState(true);
  const ok = useMotionOK();
  const t = useTransition(spring);

  const computed: Computed[] = items
    .map((item) => {
      const info = compute(item.date, item.yearly);
      return { id: item.id, title: item.title, days: info.days, today: info.today, dateText: info.dateText };
    })
    .sort((a, b) => (a.today ? -1 : b.today ? 1 : a.days - b.days));

  const submit = () => {
    if (add(title, date, yearly)) {
      setTitle('');
      setAdding(false);
    }
  };

  return (
    <GlassCard className="group flex h-full w-full flex-col overflow-hidden p-3.5">
      <div className="flex shrink-0 items-center justify-between">
        <p className="text-[9.5px] font-medium uppercase tracking-[0.2em] text-[rgb(var(--lg-fg-rgb)/0.55)]">Days</p>
        <button
          type="button"
          onClick={() => setAdding((value) => !value)}
          aria-label={adding ? '收起新建纪念日' : '新建纪念日'}
          className="grid h-5 w-5 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.5)] transition-colors duration-200 hover:bg-white/[0.12] hover:text-[rgb(var(--lg-fg-rgb))]"
        >
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <path d={adding ? 'M2 2l6 6M8 2 2 8' : 'M5 1.6v6.8M1.6 5h6.8'} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      <AnimatePresence initial={false} mode="wait">
        {adding ? (
          <motion.div
            key="form"
            initial={ok ? { opacity: 0, y: -6 } : { opacity: 1 }}
            animate={{ opacity: 1, y: 0 }}
            exit={ok ? { opacity: 0, y: -6 } : { opacity: 0 }}
            transition={t}
            className="mt-2 space-y-1.5"
          >
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value.slice(0, 24))}
              onKeyDown={(event) => event.key === 'Enter' && submit()}
              placeholder="名字，如 生日"
              aria-label="纪念日名称"
              className="h-7 w-full rounded-lg border border-white/[0.14] bg-white/[0.07] px-2 text-[10.5px] text-[rgb(var(--lg-fg-rgb))] placeholder:text-[rgb(var(--lg-fg-rgb)/0.45)] focus:border-white/[0.3] focus:outline-none"
            />
            <div className="flex items-center gap-1">
              <input
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                aria-label="纪念日日期"
                className="h-7 min-w-0 flex-1 rounded-lg border border-white/[0.14] bg-white/[0.07] px-1.5 text-[10px] text-[rgb(var(--lg-fg-rgb))] focus:border-white/[0.3] focus:outline-none"
              />
              <button
                type="button"
                aria-pressed={yearly}
                onClick={() => setYearly((value) => !value)}
                className={cx(
                  'h-7 shrink-0 rounded-lg border px-2 text-[9.5px] transition-colors duration-300',
                  yearly ? 'border-[#E4B863]/[0.45] bg-[#E4B863]/[0.18] text-[#F3DCA8]' : 'border-white/[0.14] text-[rgb(var(--lg-fg-rgb)/0.55)]',
                )}
              >
                每年
              </button>
              <button
                type="button"
                onClick={submit}
                className="h-7 shrink-0 rounded-lg bg-[#E4B863]/[0.22] px-2 text-[10px] text-[#F3DCA8] hover:bg-[#E4B863]/[0.3]"
              >
                添加
              </button>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="list"
            initial={ok ? { opacity: 0 } : { opacity: 1 }}
            animate={{ opacity: 1 }}
            exit={ok ? { opacity: 0 } : { opacity: 0 }}
            transition={t}
            className="mt-2 min-h-0 flex-1 overflow-y-auto no-scrollbar"
          >
            {computed.length === 0 && (
              <p className="px-0.5 py-3 text-[10.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.45)]">
                记一个重要的日子，它会替你数着。
              </p>
            )}
            <ul className="space-y-1">
              {computed.slice(0, 6).map((item, index) => (
                <motion.li
                  key={item.id}
                  initial={ok ? { opacity: 0, x: -5 } : { opacity: 1 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ ...t, delay: index * 0.03 }}
                  className="group/row flex items-center gap-1.5 rounded-lg px-1 py-[3px] transition-colors duration-200 hover:bg-white/[0.07]"
                >
                  <span
                    aria-hidden="true"
                    className={cx('h-1.5 w-1.5 shrink-0 rounded-full', item.today ? 'bg-[#E4B863]' : 'bg-white/[0.22]')}
                    style={item.today ? { boxShadow: '0 0 8px rgba(228,184,99,0.8)' } : undefined}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[10.5px] leading-4 text-[rgb(var(--lg-fg-rgb)/0.84)]">{item.title}</span>
                    <span className="block truncate text-[7.5px] text-[rgb(var(--lg-fg-rgb)/0.34)]">{item.dateText}</span>
                  </span>
                  <span className="tnum shrink-0 text-right text-[11px] leading-none text-[rgb(var(--lg-fg-rgb)/0.9)]">
                    {item.today ? '今天' : item.days >= 0 ? item.days : Math.abs(item.days)}
                    <span className="ml-[1px] text-[7px] text-[rgb(var(--lg-fg-rgb)/0.35)]">
                      {item.today ? '' : item.days >= 0 ? ' 天' : ' 天前'}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => remove(item.id)}
                    aria-label={`删除纪念日 ${item.title}`}
                    className="grid h-4 w-4 shrink-0 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.3)] opacity-0 transition-opacity duration-200 hover:text-[rgb(var(--lg-fg-rgb)/0.7)] group-hover/row:opacity-100"
                  >
                    ×
                  </button>
                </motion.li>
              ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </GlassCard>
  );
}